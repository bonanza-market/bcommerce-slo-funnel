import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { db, calls, stripeState, reset, ghlState } from './mock.mjs';

const { POST: checkout } = await import('../api/checkout.js');
const { POST: complete } = await import('../api/checkout-complete.js');
const { POST: upsell } = await import('../api/upsell.js');
const { POST: webhook } = await import('../api/stripe-webhook.js');
const { POST: track } = await import('../api/track.js');
const { GET: metrics, POST: metricsAction, zonedMidnight } = await import('../api/admin/metrics.js');
const { signToken } = await import('../api/_lib/token.js');
const { POST: resend } = await import('../api/admin/resend.js');
const { POST: addChange, PATCH: editChange } = await import('../api/admin/changes.js');

const req = (body, headers = {}) => new Request('https://x.test/api', { method: 'POST', body: JSON.stringify(body),
  headers: { 'content-type': 'application/json', 'user-agent': 'test', 'x-forwarded-for': '1.2.3.4',
    'x-vercel-ip-city': 'San%20Francisco', 'x-vercel-ip-country-region': 'CA', 'x-vercel-ip-postal-code': '94107-1234', 'x-vercel-ip-country': 'US', ...headers } });
const call = async (fn, body, headers) => { const r = await fn(req(body, headers)); return { status: r.status, body: await r.json() }; };

// Simulates the browser: checkout, Stripe.js confirming the card, then checkout-complete.
async function buyBlueprint(pm = 'pm_card', session = 's1', variant) {
  const c = await call(checkout, { session, variant, name: 'Ada Lovelace', email: 'ADA@example.com', phone: '+1 555 0100',
    attribution: { utm_campaign: '120255994876900583', utm_source: 'facebook' }, fbp: 'fb.1.1.1', eventId: 'ic-' + session });
  assert.equal(c.status, 200, JSON.stringify(c.body));
  const pi = stripeState.pis[c.body.paymentIntentId];
  pi.status = 'succeeded'; pi.amount_received = pi.amount; pi.payment_method = pm;
  const done = await call(complete, { paymentIntentId: pi.id });
  assert.equal(done.status, 200, JSON.stringify(done.body));
  return { pi, token: done.body.token, customerId: pi.customer };
}

function signed(event) {
  const raw = JSON.stringify(event), t = Math.floor(Date.now() / 1000);
  const v1 = createHmac('sha256', 'whsec_test').update(`${t}.${raw}`).digest('hex');
  return new Request('https://x.test/api/stripe-webhook', { method: 'POST', body: raw, headers: { 'stripe-signature': `t=${t},v1=${v1}` } });
}

beforeEach(reset);

test('the Bonanza seller page charges $47 and tags the variant; unknown variants fall back to standard', async () => {
  const { pi, token } = await buyBlueprint('pm_card', 'sb', 'bonanza');
  assert.equal(pi.amount, 4700);
  assert.equal(pi.metadata.variant, 'bonanza');
  assert.deepEqual(db.orders.map((o) => [o.product, o.amount_cents]), [['blueprint', 4700]]);
  assert.equal(calls.capi.find((c) => c.data[0].event_name === 'Purchase').data[0].custom_data.value, 47);
  assert.deepEqual(calls.ghl.map((g) => [g.event, g.offer_variant, g.amount]), [['checkout_started', 'bonanza', 47], ['purchase', 'bonanza', 47]]);
  assert.ok(token);   // same one-click upsells afterwards

  reset();
  const { pi: pi2 } = await buyBlueprint('pm_card', 'sx', 'free');
  assert.equal(pi2.amount, 4700);
  assert.equal(pi2.metadata.variant, 'standard');
});

test('blueprint checkout saves the card, records one order, fires CAPI + GHL once', async () => {
  const { pi, customerId } = await buyBlueprint();
  const piCall = calls.stripe.find((c) => c.path === '/payment_intents');
  assert.equal(piCall.p.amount, '4700');
  assert.equal(piCall.p.setup_future_usage, 'off_session');
  assert.equal(piCall.p.statement_descriptor_suffix, 'BCOMMERCE360');
  assert.equal(stripeState.customers[customerId].invoice_settings.default_payment_method, 'pm_card');
  assert.equal(db.customers[0].email, 'ada@example.com');
  assert.equal(db.customers[0].utm_campaign, '120255994876900583');
  assert.deepEqual(db.orders.map((o) => [o.product, o.amount_cents]), [['blueprint', 4700]]);
  assert.deepEqual(calls.capi.map((c) => c.data[0].event_name), ['InitiateCheckout', 'Purchase']);
  assert.equal(calls.capi[1].data[0].event_id, pi.id);
  assert.match(calls.capi[1].data[0].user_data.em[0], /^[a-f0-9]{64}$/);
  assert.deepEqual(calls.ghl.map((g) => g.event), ['checkout_started', 'purchase']);

  // The webhook for the same payment must not double count.
  const r = await webhook(signed({ id: 'evt_1', type: 'payment_intent.succeeded', data: { object: pi } }));
  assert.equal(r.status, 200);
  assert.equal(db.orders.length, 1);
  assert.equal(calls.ghl.filter((g) => g.event === 'purchase').length, 1);
});

test('checkout validates input', async () => {
  assert.equal((await call(checkout, { session: 's', name: 'A', email: 'nope' })).status, 400);
  assert.equal((await call(checkout, { session: 's', name: '', email: 'a@b.co' })).status, 400);
});

test('checkout-complete refuses unpaid or foreign payments', async () => {
  const c = await call(checkout, { session: 's2', name: 'B', email: 'b@example.com' });
  assert.equal((await call(complete, { paymentIntentId: c.body.paymentIntentId })).status, 402);
  assert.equal((await call(complete, { paymentIntentId: 'cus_1' })).status, 400);
});

test('bCommerce upsell: $1 subscription with a 12-month schedule then renewal price', async () => {
  const { token } = await buyBlueprint();
  const r = await call(upsell, { token, offer: 'bcommerce', nonce: 'n1' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.value, 1);
  const sched = Object.values(stripeState.schedules).at(-1);
  assert.equal(sched.update['phases[0][iterations]'], '12');
  const renewal = stripeState.prices.find((p) => p.id === sched.update['phases[1][items][0][price]']);
  assert.equal(renewal.unit_amount, 3999);
  assert.equal(db.subscriptions[0].status, 'active');
  assert.deepEqual(db.orders.map((o) => o.product), ['blueprint', 'bcommerce']);

  // Pressing again (or a page refresh) does not create a second subscription.
  const again = await call(upsell, { token, offer: 'bcommerce', nonce: 'n2' });
  assert.equal(again.body.already, true);
  assert.equal(Object.values(stripeState.subs).filter((x) => x.customer === db.customers[0].id).length, 1);

  // First-invoice webhook is a no-op; a renewal invoice is recorded as a renewal without CAPI.
  const sub = Object.values(stripeState.subs).at(-1);
  stripeState.invoices = {
    [sub.latest_invoice.id]: { id: sub.latest_invoice.id, subscription: sub.id, customer: sub.customer, amount_paid: 100, billing_reason: 'subscription_create' },
    in_renew: { id: 'in_renew', subscription: sub.id, customer: sub.customer, amount_paid: 100, billing_reason: 'subscription_cycle' } };
  const newShape = (id) => ({ id, parent: { subscription_details: { subscription: sub.id } }, customer: sub.customer, amount_paid: 100 });
  await webhook(signed({ id: 'evt_2', type: 'invoice.paid', data: { object: newShape(sub.latest_invoice.id) } }));
  const capiBefore = calls.capi.length;
  await webhook(signed({ id: 'evt_3', type: 'invoice.paid', data: { object: newShape('in_renew') } }));
  assert.deepEqual(db.orders.map((o) => o.kind), ['initial', 'initial', 'renewal']);
  assert.equal(calls.capi.length, capiBefore);
  assert.equal(calls.ghl.at(-1).event, 'renewal');
});

test('setup upsell charges $297 off-session once', async () => {
  const { token } = await buyBlueprint();
  const r = await call(upsell, { token, offer: 'setup', nonce: 'n1' });
  assert.equal(r.status, 200);
  assert.equal(r.body.value, 297);
  assert.equal((await call(upsell, { token, offer: 'setup', nonce: 'n2' })).body.already, true);
  assert.equal(db.orders.filter((o) => o.product === 'setup').length, 1);
});

test('declined upsell card returns 402 and leaves no order or live subscription', async () => {
  const { token } = await buyBlueprint('pm_decline');
  const s = await call(upsell, { token, offer: 'setup', nonce: 'n' });
  assert.equal(s.status, 402);
  const b = await call(upsell, { token, offer: 'bcommerce', nonce: 'n' });
  assert.equal(b.status, 402);
  assert.equal(Object.values(stripeState.subs).at(-1).status, 'canceled');
  assert.deepEqual(db.orders.map((o) => o.product), ['blueprint']);
});

test('3-D Secure: server hands back a client secret, then records after confirmation', async () => {
  const { token } = await buyBlueprint('pm_3ds');
  const first = await call(upsell, { token, offer: 'setup', nonce: 'n' });
  assert.equal(first.body.requiresAction, true);
  const pi = stripeState.pis[first.body.confirm];
  pi.status = 'succeeded'; pi.amount_received = pi.amount;      // the bank approved in the browser
  const second = await call(upsell, { token, offer: 'setup', confirm: first.body.confirm });
  assert.equal(second.status, 200);
  assert.ok(db.orders.find((o) => o.product === 'setup'));

  const sub1 = await call(upsell, { token, offer: 'bcommerce', nonce: 'n' });
  assert.equal(sub1.body.requiresAction, true);
  const sub = stripeState.subs[sub1.body.confirm];
  sub.status = 'active'; sub.latest_invoice.amount_paid = 100; sub.latest_invoice.payment_intent.status = 'succeeded';
  const sub2 = await call(upsell, { token, offer: 'bcommerce', confirm: sub.id });
  assert.equal(sub2.status, 200, JSON.stringify(sub2.body));
});

test('tokens: forged or someone else’s confirm id is rejected', async () => {
  const a = await buyBlueprint('pm_3ds', 'sa');
  const first = await call(upsell, { token: a.token, offer: 'setup', nonce: 'n' });
  const b = await buyBlueprint('pm_card', 'sb');
  assert.equal((await call(upsell, { token: b.token, offer: 'setup', confirm: first.body.confirm })).status, 400);
  assert.equal((await call(upsell, { token: a.token.slice(0, -2) + 'xx', offer: 'setup' })).status, 401);
  const expired = signToken({ customerId: a.customerId, sessionId: 'sa' }, -1);
  assert.equal((await call(upsell, { token: expired, offer: 'setup' })).status, 401);
});

test('webhook: bad signature rejected, duplicate event ignored, refund updates order + GHL', async () => {
  const bad = new Request('https://x.test', { method: 'POST', body: '{}', headers: { 'stripe-signature': 't=1,v1=00' } });
  assert.equal((await webhook(bad)).status, 400);
  const { pi } = await buyBlueprint();
  stripeState.charges = { ch_1: { id: 'ch_1', payment_intent: pi.id, invoice: null, amount_refunded: 4700, refunded: true } };
  const ev = { id: 'evt_r', type: 'charge.refunded', data: { object: { id: 'ch_1', payment_intent: pi.id, amount_refunded: 4700, refunded: true } } };
  assert.equal((await webhook(signed(ev))).status, 200);
  assert.equal(db.orders[0].refunded_cents, 4700);
  assert.equal(calls.ghl.at(-1).event, 'refund');
  const n = calls.ghl.length;
  assert.equal((await (await webhook(signed(ev))).json()).duplicate, true);
  assert.equal(calls.ghl.length, n);
});

test('subscription cancel signals GHL', async () => {
  const { token } = await buyBlueprint();
  await call(upsell, { token, offer: 'bcommerce', nonce: 'n' });
  const sub = { ...Object.values(stripeState.subs).at(-1), status: 'canceled', canceled_at: 1800000000 };
  await webhook(signed({ id: 'evt_c', type: 'customer.subscription.deleted', data: { object: sub } }));
  assert.equal(db.subscriptions[0].status, 'canceled');
  assert.equal(calls.ghl.at(-1).event, 'subscription_canceled');
});


test('track accepts known events only', async () => {
  assert.equal((await call(track, { session: 's', step: 'blueprint', name: 'page_view', attribution: { utm_campaign: 'x' } })).status, 200);
  assert.equal(db.events[0].utm_campaign, 'x');
  assert.equal((await call(track, { session: 's', step: 'evil', name: 'page_view' })).status, 400);
});

test('admin metrics needs the password and LA-midnight boundaries are right', async () => {
  const get = (h) => metrics(new Request('https://x.test/api/admin/metrics?since=2026-11-01&until=2026-11-03', { headers: h }));
  assert.equal((await get({ 'x-admin-key': 'nope' })).status, 401);
  assert.equal(zonedMidnight('2026-11-03').toISOString(), '2026-11-03T08:00:00.000Z'); // PST
  assert.equal(zonedMidnight('2026-07-01').toISOString(), '2026-07-01T07:00:00.000Z'); // PDT
  assert.equal(zonedMidnight('2026-11-01').toISOString(), '2026-11-01T07:00:00.000Z'); // DST ends that night
  assert.equal(zonedMidnight('2026-11-02').toISOString(), '2026-11-02T08:00:00.000Z');
  assert.equal(zonedMidnight('2026-03-08').toISOString(), '2026-03-08T08:00:00.000Z'); // DST starts that night
  assert.equal(zonedMidnight('2026-03-09').toISOString(), '2026-03-09T07:00:00.000Z');
});

test('Meta match data: normalised + hashed identifiers, geo, shared external_id, browser matching', async () => {
  const { createHash } = await import('node:crypto');
  const sha = (v) => createHash('sha256').update(v).digest('hex');
  const c = await call(checkout, { session: 'sess-x', name: 'Ada King Lovelace', email: ' ADA@Example.com ', phone: '(415) 555-0100' });
  const ic = calls.capi.find((e) => e.data[0].event_name === 'InitiateCheckout').data[0];
  const u = ic.user_data;
  assert.equal(u.em[0], sha('ada@example.com'));
  assert.equal(u.ph[0], sha('14155550100'));
  assert.equal(u.fn[0], sha('ada'));
  assert.equal(u.ln[0], sha('king lovelace'));
  assert.equal(u.ct[0], sha('sanfrancisco'));
  assert.equal(u.st[0], sha('ca'));
  assert.equal(u.zp[0], sha('94107'));
  assert.equal(u.country[0], sha('us'));
  assert.ok(u.external_id.includes(sha('sess-x')));
  assert.deepEqual(ic.custom_data.content_ids, ['blueprint']);

  const pi = stripeState.pis[c.body.paymentIntentId];
  pi.status = 'succeeded'; pi.amount_received = 4700; pi.payment_method = 'pm_card';
  const done = await call(complete, { paymentIntentId: pi.id });
  assert.equal(done.body.am.em, sha('ada@example.com'));
  assert.equal(done.body.am.zp, sha('94107'));
  const purchase = calls.capi.find((e) => e.data[0].event_name === 'Purchase').data[0];
  assert.equal(purchase.custom_data.order_id, pi.id);
  assert.equal(purchase.user_data.fbp, undefined);
});

test('page views go to CAPI with the browser event ids; offer pages also send ViewContent', async () => {
  await call(track, { session: 's9', step: 'blueprint', name: 'page_view', pageId: 'p1', fbp: 'fb.1.2.3', url: 'https://x/blueprint' });
  const names = calls.capi.map((e) => [e.data[0].event_name, e.data[0].event_id]);
  assert.deepEqual(names, [['PageView', 'pv-p1'], ['ViewContent', 'vc-p1']]);
  assert.equal(calls.capi[0].data[0].user_data.fbp, 'fb.1.2.3');
  calls.capi.splice(0);
  await call(track, { session: 's9', step: 'thank-you', name: 'page_view', pageId: 'p2' });
  assert.deepEqual(calls.capi.map((e) => e.data[0].event_name), ['PageView']);
});

test('bCommerce purchase also sends Subscribe', async () => {
  const { token } = await buyBlueprint();
  calls.capi.splice(0);
  const r = await call(upsell, { token, offer: 'bcommerce', nonce: 'z' });
  assert.deepEqual(calls.capi.map((e) => [e.data[0].event_name, e.data[0].event_id]), [['Purchase', r.body.orderId], ['Subscribe', 'sub-' + r.body.orderId]]);
});

test('renewal schedule race: the loser adopts the schedule the other request created', async () => {
  const { ensureRenewalSchedule } = await import('../api/_lib/subscription.js');
  const { token } = await buyBlueprint();
  await call(upsell, { token, offer: 'bcommerce', nonce: 'race' });
  const sub = Object.values(stripeState.subs).at(-1);
  const stale = { ...sub, schedule: null };                 // what the webhook saw before the schedule existed
  stripeState.failNextSchedule = true;                      // Stripe answers idempotency_key_in_use
  const id = await ensureRenewalSchedule(stale);
  assert.equal(id, sub.schedule);
});

test('phone numbers become international digits using the visitor country', async () => {
  const { createHash } = await import('node:crypto');
  const sha = (v) => createHash('sha256').update(v).digest('hex');
  const { userData } = await import('../api/_lib/meta.js');
  assert.equal(userData({ phone: '03224078237', geo_country: 'PK' }).ph[0], sha('923224078237'));
  assert.equal(userData({ phone: '+92 322 4078237', geo_country: 'US' }).ph[0], sha('923224078237'));
  assert.equal(userData({ phone: '(415) 555-0100', geo_country: 'US' }).ph[0], sha('14155550100'));
  assert.equal(userData({ phone: '07700 900123', geo_country: 'GB' }).ph[0], sha('447700900123'));
  assert.equal(userData({ phone: '0044 7700 900123' }).ph[0], sha('447700900123'));
});

test('custom design upsell charges $199 off-session once, recorded as design', async () => {
  const { token } = await buyBlueprint();
  calls.ghl.splice(0); calls.capi.splice(0);
  const r = await call(upsell, { token, offer: 'design', nonce: 'd1' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.value, 199);
  const pi = Object.values(stripeState.pis).at(-1);
  assert.equal(pi.amount, 19900); assert.equal(pi.metadata.product, 'design');
  assert.equal((await call(upsell, { token, offer: 'design', nonce: 'd2' })).body.already, true);
  assert.equal(db.orders.filter((o) => o.product === 'design').length, 1);
  assert.equal(calls.ghl.at(-1).product, 'design');
  assert.equal(calls.capi.at(-1).data[0].custom_data.content_ids[0], 'design');
  assert.equal((await call(upsell, { token, offer: 'nope' })).status, 400);
});

test('test-mode payments are recorded but never sent to Meta as conversions', async () => {
  stripeState.livemode = false;
  const { token } = await buyBlueprint('pm_card', 'tm1');
  await call(upsell, { token, offer: 'setup', nonce: 't' });
  assert.deepEqual(calls.capi.map((e) => e.data[0].event_name), []);
  assert.equal(db.orders.length, 2);
  assert.ok(db.orders.every((o) => o.livemode === false));
  assert.deepEqual(calls.ghl.map((g) => g.livemode).filter((x) => x !== undefined), [false, false]);
});

test('every GHL signal is logged with its delivery result, and a failed one can be resent from the dashboard', async () => {
  ghlState.fail = true;
  const { customerId } = await buyBlueprint();
  const failed = db.ghl_log.filter((g) => !g.ok);
  assert.deepEqual(db.ghl_log.map((g) => g.event).sort(), ['checkout_started', 'purchase']);
  assert.equal(failed.length, 2);
  assert.ok(db.ghl_log.every((g) => g.customer_id === customerId && g.status === 500 && g.payload.email));

  const purchase = db.ghl_log.find((g) => g.event === 'purchase');
  assert.equal((await call(resend, { id: purchase.id }, { 'x-admin-key': 'nope' })).status, 401);
  ghlState.fail = false;
  const sent = calls.ghl.length;
  const r = await call(resend, { id: purchase.id }, { 'x-admin-key': 'pw' });
  assert.equal(r.status, 200); assert.equal(r.body.ok, true);
  const again = calls.ghl[sent];
  assert.equal(again.event, 'purchase'); assert.equal(again.order_id, purchase.payload.order_id); assert.ok(again.resent_at);
  const log = db.ghl_log.at(-1);
  assert.equal(log.ok, true); assert.equal(log.resend_of, purchase.id);
  assert.equal((await call(resend, { id: 'missing' }, { 'x-admin-key': 'pw' })).status, 404);
});

test('CRO change log: password, required fields, add, then record the result', async () => {
  const H = { 'x-admin-key': 'pw' };
  assert.equal((await call(addChange, { live_on: '2026-12-08', page: '/blueprint', change: 'x' }, { 'x-admin-key': 'no' })).status, 401);
  assert.equal((await call(addChange, { live_on: 'today', page: '/blueprint', change: 'x' }, H)).status, 400);
  assert.equal((await call(addChange, { live_on: '2026-12-08', page: '/blueprint' }, H)).status, 400);
  const a = await call(addChange, { live_on: '2026-12-08', page: 'Checkout', change: 'Email first, then card', why: '80% leave checkout' }, H);
  assert.equal(a.status, 200);
  assert.equal(db.cro_changes[0].change, 'Email first, then card');
  const patch = (body, h) => editChange(new Request('https://x.test/api', { method: 'PATCH', body: JSON.stringify(body), headers: h }));
  assert.equal((await patch({ id: a.body.id, result: 'close rate 20% -> 31%' }, H)).status, 200);
  assert.equal(db.cro_changes[0].result, 'close rate 20% -> 31%');
  assert.equal((await patch({ id: 'nope', result: 'x' }, H)).status, 404);
});

test('admin metrics returns Command Center extras and Meta ad set / ad levels', async () => {
  await call(addChange, { live_on: '2026-12-08', page: '/blueprint', change: 'New headline' }, { 'x-admin-key': 'pw' });
  const r = await metrics(new Request('https://x.test/api/admin/metrics?since=2026-12-01&until=2026-12-08', { headers: { 'x-admin-key': 'pw' } }));
  const d = await r.json();
  assert.equal(r.status, 200, JSON.stringify(d));
  assert.deepEqual(d.meta.adsets, []); assert.deepEqual(d.meta.ads, []);
  assert.equal(d.cc.changes[0].change, 'New headline');
  assert.ok(d.cc.subscriptions && d.cc.ghl);
});

test('admin metrics filters every query by traffic source and rejects unknown sources', async () => {
  const get = (q) => metrics(new Request('https://x.test/api/admin/metrics?since=2026-12-01&until=2026-12-08' + q, { headers: { 'x-admin-key': 'pw' } }));
  calls.rpc = [];
  const r = await get('&source=bonanza');
  const d = await r.json();
  assert.equal(r.status, 200, JSON.stringify(d));
  assert.equal(d.source, 'bonanza');
  for (const fn of ['funnel_metrics', 'command_center', 'funnel_people']) {
    assert.equal(calls.rpc.find((c) => c.fn === fn)?.body.p_source, 'bonanza', fn);
  }
  calls.rpc = [];
  assert.equal((await (await get('')).json()).source, 'all');
  assert.equal(calls.rpc.find((c) => c.fn === 'funnel_metrics').body.p_source, null);
  assert.equal((await get('&source=tiktok')).status, 400);
});

test('admin raw rows need the password and cover the range plus the same number of days before it', async () => {
  const { GET: raw } = await import('../api/admin/raw.js');
  const get = (q, key = 'pw') => raw(new Request('https://x.test/api/admin/raw?' + q, { headers: { 'x-admin-key': key } }));
  assert.equal((await get('since=2026-12-01&until=2026-12-07', 'nope')).status, 401);
  assert.equal((await get('since=2026-12-07&until=2026-12-01')).status, 400);
  calls.rpc = [];
  const r = await get('since=2026-12-01&until=2026-12-07');
  const d = await r.json();
  assert.equal(r.status, 200, JSON.stringify(d));
  assert.equal(d.priorSince, '2026-11-24');
  const body = calls.rpc.find((c) => c.fn === 'analysis_rows').body;
  assert.equal(body.p_from, zonedMidnight('2026-11-24').toISOString());
  assert.equal(body.p_to, zonedMidnight('2026-12-08').toISOString());
  assert.ok(Array.isArray(d.events) && Array.isArray(d.orders) && d.meta);
});

test('robots are not counted and every event gets a device', async () => {
  const ev = { session: 'sbot', step: 'blueprint', name: 'page_view' };
  assert.equal((await call(track, ev, { 'user-agent': 'facebookexternalhit/1.1' })).body.ignored, 'robot');
  assert.equal(db.events.length, 0);
  await call(track, { ...ev, session: 'sphone' }, { 'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)' });
  await call(track, { ...ev, session: 'sdesk' }, { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' });
  assert.deepEqual(db.events.map((e) => e.meta.device), ['mobile', 'desktop']);
});

test('Shopify funnel: $97 Growth Plan, bumps, 3 x $99 setup plan that ends, $197 design, $97 refresh', async () => {
  const { pi, token } = await buyBlueprint('pm_card', 'ss', 'shopify');
  assert.equal(pi.amount, 9700);
  assert.equal(pi.metadata.variant, 'shopify');
  assert.equal(calls.ghl.find((g) => g.event === 'purchase').product_name, 'Growth Plan + Expert Review');
  assert.equal(calls.capi.find((c) => c.data[0].event_name === 'Purchase').data[0].custom_data.value, 97);

  for (const [offer, value] of [['mapping', 37], ['teardown', 47], ['premium_design', 197], ['refresh', 97]]) {
    const r = await call(upsell, { token, offer, nonce: 'n-' + offer });
    assert.equal(r.status, 200, offer + ' ' + JSON.stringify(r.body));
    assert.equal(r.body.value, value);
  }

  const plan = await call(upsell, { token, offer: 'setup_plan', nonce: 'np' });
  assert.equal(plan.status, 200, JSON.stringify(plan.body));
  assert.equal(plan.body.value, 99);
  const sched = Object.values(stripeState.schedules).at(-1);
  assert.equal(sched.update.end_behavior, 'cancel');
  assert.equal(sched.update['phases[0][iterations]'], '3');
  assert.equal(sched.update['phases[1][items][0][price]'], undefined);
  assert.equal(db.subscriptions.length, 0);   // the bCommerce subscription list stays bCommerce only

  // Installment 2 arrives by webhook and is recorded as a setup_plan renewal.
  const sub = Object.values(stripeState.subs).at(-1);
  stripeState.invoices = { in_p2: { id: 'in_p2', subscription: sub.id, customer: sub.customer, amount_paid: 9900, billing_reason: 'subscription_cycle' } };
  await webhook(signed({ id: 'evt_p2', type: 'invoice.paid', data: { object: { id: 'in_p2' } } }));
  assert.deepEqual(db.orders.map((o) => [o.product, o.kind, o.amount_cents]), [
    ['blueprint', 'initial', 9700], ['mapping', 'initial', 3700], ['teardown', 'initial', 4700], ['premium_design', 'initial', 19700],
    ['refresh', 'initial', 9700], ['setup_plan', 'initial', 9900], ['setup_plan', 'renewal', 9900]]);

  assert.equal((await call(upsell, { token, offer: 'nope', nonce: 'x' })).status, 400);
});

test('Shopify pages are tracked and send ViewContent with their own offer', async () => {
  for (const step of ['shopify', 'shopify-bcommerce', 'shopify-setup', 'shopify-setup-plan', 'shopify-design', 'shopify-refresh', 'shopify-welcome']) {
    const r = await call(track, { session: 'sv', step, name: 'page_view', pageId: 'pg-' + step, url: 'https://x.test/' + step });
    assert.equal(r.status, 200, step);
  }
  const vc = calls.capi.filter((c) => c.data[0].event_name === 'ViewContent').map((c) => [c.data[0].custom_data.content_ids[0], c.data[0].custom_data.value]);
  assert.deepEqual(vc, [['blueprint', 97], ['bcommerce', 1], ['setup', 297], ['setup_plan', 99], ['premium_design', 197], ['refresh', 97]]);
});

test('outreach signup (/start): card saved with a SetupIntent, then the $1 subscription; never sent to Meta', async () => {
  const c = await call(checkout, { mode: 'signup', session: 'out1', name: 'Grace Hopper', email: 'grace@example.com', phone: '+1 555 0101',
    sourceUrl: 'https://slo.bcommerce360.com/start?rep=ali', attribution: { utm_source: 'outreach' } });
  assert.equal(c.status, 200, JSON.stringify(c.body));
  assert.ok(c.body.setupIntentId.startsWith('seti_'));
  assert.ok(!calls.stripe.some((x) => x.path === '/payment_intents'), 'no Blueprint payment');
  const unconfirmed = await call(complete, { setupIntentId: c.body.setupIntentId });
  assert.equal(unconfirmed.status, 402);
  const si = stripeState.sis[c.body.setupIntentId]; si.status = 'succeeded'; si.payment_method = 'pm_card';
  const done = await call(complete, { setupIntentId: si.id });
  assert.equal(done.status, 200, JSON.stringify(done.body));
  assert.equal(stripeState.customers[si.customer].invoice_settings.default_payment_method, 'pm_card');
  const capiBefore = calls.capi.length;
  const sub = await call(upsell, { token: done.body.token, offer: 'bcommerce', nonce: 'n1' });
  assert.equal(sub.status, 200, JSON.stringify(sub.body));
  assert.equal(db.orders.length, 1); assert.equal(db.orders[0].product, 'bcommerce');
  assert.equal(calls.capi.length, capiBefore, 'no CAPI for outreach orders');
  assert.ok(calls.ghl.some((g) => g.event === 'purchase' && g.product === 'bcommerce' && g.funnel_source === 'outreach'));
  assert.ok(calls.ghl.some((g) => g.event === 'checkout_started' && g.offer_variant === 'outreach'));
  // A Blueprint payment id can't be passed off as a signup, and a signup id can't unlock anything else.
  const bad = await call(complete, { setupIntentId: 'pi_1' });
  assert.equal(bad.status, 400);
});

test('/start from an ad: $1 signup and the $47 Blueprint bump are sent to Meta; rep links are not', async () => {
  const c = await call(checkout, { mode: 'signup', session: 'ad1', name: 'Ada Lovelace', email: 'ada@example.com',
    sourceUrl: 'https://slo.bcommerce360.com/start?utm_source=facebook&utm_campaign=start', attribution: { utm_source: 'facebook', utm_campaign: 'start' } });
  assert.equal(c.status, 200, JSON.stringify(c.body));
  assert.ok(calls.ghl.some((g) => g.event === 'checkout_started' && g.offer_variant === 'start'));
  const si = stripeState.sis[c.body.setupIntentId]; si.status = 'succeeded'; si.payment_method = 'pm_card';
  const done = await call(complete, { setupIntentId: si.id });
  calls.capi.splice(0);
  const sub = await call(upsell, { token: done.body.token, offer: 'bcommerce', nonce: 'n1' });
  assert.equal(sub.status, 200, JSON.stringify(sub.body));
  assert.deepEqual(calls.capi.map((e) => e.data[0].event_name), ['Purchase', 'Subscribe']);
  const bp = await call(upsell, { token: done.body.token, offer: 'blueprint', nonce: 'n2' });
  assert.equal(bp.status, 200, JSON.stringify(bp.body));
  const order = db.orders.find((o) => o.product === 'blueprint');
  assert.equal(order.amount_cents, 4700);
  assert.equal(calls.capi.at(-1).data[0].event_name, 'Purchase');
  assert.equal(calls.capi.at(-1).data[0].custom_data.value, 47);
  assert.ok(calls.ghl.some((g) => g.event === 'purchase' && g.product === 'blueprint' && g.funnel_source === 'start'));
  const again = await call(upsell, { token: done.body.token, offer: 'blueprint', nonce: 'n3' });
  assert.equal(again.body.already, true, 'the bump is never charged twice');
});

test('Operator panel buttons pause ads and change budgets only inside $1 front end campaigns, and log each change', async () => {
  const { metaObjects, calls: c } = await import('./mock.mjs');
  metaObjects['1202578001'] = { id: '1202578001', name: 'NY09 New Year starters | US', effective_status: 'ACTIVE', campaign: { name: 'Bcommerce SLO | $1 front end | New Year 2027' } };
  metaObjects['1202578002'] = { id: '1202578002', name: 'Bcommerce SLO | $1 front end | New Year 2027', effective_status: 'ACTIVE', daily_budget: '10000' };
  metaObjects['1202578003'] = { id: '1202578003', name: 'Shopify set', effective_status: 'ACTIVE', campaign: { name: 'Bcommerce SLO | $97 Shopify Growth Plan' } };
  const act = (b, h = { 'x-admin-key': 'pw' }) => metricsAction(new Request('https://x.test/api/admin/metrics', { method: 'POST', headers: { 'content-type': 'application/json', ...h }, body: JSON.stringify(b) }));
  assert.equal((await act({ id: '1202578001', action: 'pause' }, {})).status, 401);
  let r = await act({ id: '1202578001', action: 'pause', why: '$6.19 a click' });
  assert.equal(r.status, 200, await r.clone().text());
  assert.deepEqual(c.metaWrites.at(-1), { id: '1202578001', status: 'PAUSED' });
  assert.match(db.cro_changes.at(-1).change, /Paused NY09/); assert.match(db.cro_changes.at(-1).why, /6\.19/);
  r = await act({ id: '1202578002', action: 'budget', percent: 20 });
  assert.equal(r.status, 200); assert.deepEqual(c.metaWrites.at(-1), { id: '1202578002', daily_budget: '12000' });
  assert.equal((await act({ id: '1202578002', action: 'budget', percent: 80 })).status, 400);
  assert.equal((await act({ id: '1202578003', action: 'pause' })).status, 400);
  assert.equal(c.metaWrites.length, 2);
});
