// In-memory fakes for Stripe, Supabase PostgREST, Meta CAPI and the GHL webhook,
// installed by replacing globalThis.fetch. Only the calls the app makes are implemented.
export const calls = { stripe: [], capi: [], ghl: [], metaWrites: [] };
// Meta objects the Operator panel buttons can act on (id -> object as the Graph API returns it).
export const metaObjects = {};
export const ghlState = { fail: false };
export const db = { events: [], customers: [], orders: [], subscriptions: [], bookings: [], webhook_events: [], ghl_log: [], cro_changes: [] };
const demo = process.env.DEMO ? await import('./demo.mjs') : null;
// "More analysis" sample rows: ANALYSIS=empty|few|big (default big with DEMO=1, empty otherwise).
const { readFileSync } = await import('node:fs');
const analysis = JSON.parse(readFileSync(new URL(`./fixtures/analysis-${process.env.ANALYSIS || (process.env.DEMO ? 'big' : 'empty')}.json`, import.meta.url), 'utf8'));
const within = (t, from, to) => t >= new Date(from).toISOString() && t < new Date(to).toISOString();
export function analysisRows({ p_from, p_to }) {
  const ev = analysis.events.filter((e) => within(e[0], p_from, p_to));
  const ids = new Set(ev.map((e) => e[1]));
  return { events: ev, sessions: analysis.sessions.filter((s) => ids.has(s[0])), orders: analysis.orders.filter((o) => within(o.created_at, p_from, p_to)), subscriptions: analysis.subscriptions };
}
function graphAnalysis(url) {
  if (!analysis.meta.connected) return null;
  if (url.pathname.endsWith('/campaigns')) return analysis.meta.history.map((c) => ({ id: c.id, start_time: c.start, stop_time: c.stop, effective_status: c.status }));
  if (url.searchParams.get('date_preset') === 'maximum') return analysis.meta.history.map((c) => ({ campaign_id: c.id, campaign_name: c.name, objective: c.objective,
    spend: String(c.spend), impressions: String(c.impressions), inline_link_clicks: String(c.link_clicks), actions: Object.entries(c.actions).map(([action_type, value]) => ({ action_type, value: String(value) })) }));
  if (url.searchParams.get('level') === 'ad' && url.searchParams.get('time_increment')) {
    const { since, until } = JSON.parse(url.searchParams.get('time_range'));
    return analysis.meta.ads.filter((a) => a.day >= since && a.day <= until).map((a) => ({ date_start: a.day, campaign_id: a.campaign_id, campaign_name: a.campaign_name, adset_id: a.adset_id,
      ad_id: a.ad_id, ad_name: a.ad_name, spend: String(a.spend), impressions: String(a.impressions), inline_link_clicks: String(a.link_clicks), actions: [{ action_type: 'landing_page_view', value: String(a.landing_page_views) }] }));
  }
  return undefined;
}
export const stripeState = { customers: {}, pis: {}, sis: {}, prices: [], subs: {}, schedules: {}, n: 0 };
const id = (p) => `${p}_${++stripeState.n}`;
const idem = new Map();

process.env.STRIPE_SECRET_KEY = 'sk_test_x'; process.env.STRIPE_PUBLISHABLE_KEY = 'pk_test_x';
process.env.STRIPE_WEBHOOK_SECRET = 'whsec_test'; process.env.SUPABASE_URL = 'https://db.test';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'service'; process.env.FUNNEL_SECRET = 'secret-for-tests';
process.env.META_CAPI_TOKEN = 'meta'; process.env.META_PIXEL_ID = '2918238891901998';
process.env.META_AD_ACCOUNT_ID = 'act_1'; process.env.META_ADS_TOKEN = 'ads'; process.env.GHL_INBOUND_WEBHOOK_URL = 'https://ghl.test/hook';
process.env.ADMIN_PASSWORD = 'pw';

const res = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

function stripe(method, path, form, key) {
  if (key && idem.has(key)) return idem.get(key).clone();
  const p = Object.fromEntries(form);
  calls.stripe.push({ method, path, p });
  let out;
  const m = (re) => path.match(re);
  if (method === 'POST' && path === '/customers') {
    const c = { id: id('cus'), email: p.email, name: p.name, phone: p.phone || null, invoice_settings: {} };
    stripeState.customers[c.id] = c; out = res(200, c);
  } else if (m(/^\/customers\/(cus_\d+)$/)) {
    const c = stripeState.customers[m(/^\/customers\/(cus_\d+)$/)[1]];
    if (method === 'POST' && p['invoice_settings[default_payment_method]']) c.invoice_settings.default_payment_method = p['invoice_settings[default_payment_method]'];
    out = res(200, c);
  } else if (method === 'POST' && path === '/payment_intents') {
    const pi = { id: id('pi'), object: 'payment_intent', amount: +p.amount, amount_received: 0, customer: p.customer, status: 'requires_payment_method',
      client_secret: null, livemode: stripeState.livemode !== false, payment_method: p.payment_method || null,
      metadata: Object.fromEntries(Object.entries(p).filter(([k]) => k.startsWith('metadata[')).map(([k, v]) => [k.slice(9, -1), v])) };
    pi.client_secret = `${pi.id}_secret`; stripeState.pis[pi.id] = pi;
    if (p.confirm === 'true') {
      if (pi.payment_method === 'pm_decline') { pi.status = 'requires_payment_method'; out = res(402, { error: { type: 'card_error', code: 'card_declined', message: 'Your card was declined.', payment_intent: pi } }); }
      else if (pi.payment_method === 'pm_3ds') { pi.status = 'requires_action'; out = res(402, { error: { type: 'card_error', code: 'authentication_required', message: 'Auth required', payment_intent: pi } }); }
      else { pi.status = 'succeeded'; pi.amount_received = pi.amount; out = res(200, pi); }
    } else out = res(200, pi);
  } else if (method === 'POST' && path === '/setup_intents') {
    const si = { id: id('seti'), object: 'setup_intent', customer: p.customer, status: 'requires_payment_method', payment_method: null,
      livemode: stripeState.livemode !== false,
      metadata: Object.fromEntries(Object.entries(p).filter(([k]) => k.startsWith('metadata[')).map(([k, v]) => [k.slice(9, -1), v])) };
    si.client_secret = `${si.id}_secret`; stripeState.sis[si.id] = si; out = res(200, si);
  } else if (m(/^\/setup_intents\/(seti_\d+)$/)) {
    out = res(200, stripeState.sis[m(/^\/setup_intents\/(seti_\d+)$/)[1]]);
  } else if (m(/^\/payment_intents\/(pi_\d+)$/)) {
    out = res(200, stripeState.pis[m(/^\/payment_intents\/(pi_\d+)$/)[1]]);
  } else if (method === 'GET' && path === '/prices') {
    out = res(200, { data: stripeState.prices.filter((x) => x.lookup_key === p['lookup_keys[0]']) });
  } else if (method === 'POST' && path === '/products') { out = res(200, { id: id('prod') }); }
  else if (method === 'POST' && path === '/prices') {
    const pr = { id: id('price'), unit_amount: +p.unit_amount, lookup_key: p.lookup_key }; stripeState.prices.push(pr); out = res(200, pr);
  } else if (method === 'POST' && path === '/subscriptions') {
    const price = stripeState.prices.find((x) => x.id === p['items[0][price]']);
    const pm = p.default_payment_method;
    const inv = { id: id('in'), amount_paid: pm === 'pm_decline' || pm === 'pm_3ds' ? 0 : price.unit_amount,
      payment_intent: { id: id('pi'), status: pm === 'pm_3ds' ? 'requires_action' : pm === 'pm_decline' ? 'requires_payment_method' : 'succeeded',
        client_secret: 'sub_secret', last_payment_error: pm === 'pm_decline' ? { message: 'Your card was declined.' } : null } };
    const sub = { id: id('sub'), customer: p.customer, status: inv.payment_intent.status === 'succeeded' ? 'active' : 'incomplete', livemode: stripeState.livemode !== false,
      schedule: null, canceled_at: null, metadata: { product: p['metadata[product]'] }, items: { data: [{ price: { id: price.id, unit_amount: price.unit_amount } }] }, latest_invoice: inv };
    stripeState.subs[sub.id] = sub; out = res(200, sub);
  } else if (m(/^\/subscriptions\/(sub_\d+)$/)) {
    const sub = stripeState.subs[m(/^\/subscriptions\/(sub_\d+)$/)[1]];
    if (method === 'DELETE') sub.status = 'canceled';
    out = res(200, sub);
  } else if (method === 'POST' && path === '/subscription_schedules' && stripeState.failNextSchedule) {
    stripeState.failNextSchedule = false;
    return res(409, { error: { type: 'invalid_request_error', code: 'idempotency_key_in_use', message: 'in use' } });
  } else if (method === 'POST' && path === '/subscription_schedules') {
    const s = { id: id('sub_sched'), phases: [{ start_date: 1700000000 }] }; stripeState.schedules[s.id] = s;
    stripeState.subs[p.from_subscription].schedule = s.id; out = res(200, s);
  } else if (m(/^\/subscription_schedules\/(sub_sched_\d+)$/)) {
    stripeState.schedules[m(/^\/subscription_schedules\/(sub_sched_\d+)$/)[1]].update = p; out = res(200, {});
  } else if (m(/^\/invoices\/(\w+)$/)) {
    const iid = m(/^\/invoices\/(\w+)$/)[1];
    out = res(200, stripeState.invoices?.[iid] || { id: iid });
  } else if (m(/^\/charges\/(\w+)$/)) {
    out = res(200, stripeState.charges?.[m(/^\/charges\/(\w+)$/)[1]] || {});
  } else out = res(404, { error: { message: `mock: no route ${method} ${path}` } });
  if (key) idem.set(key, out.clone());
  return out;
}

function filterRows(rows, qs) {
  return rows.filter((r) => [...qs].every(([k, v]) => {
    if (['select', 'limit', 'order'].includes(k)) return true;
    const [op, val] = [v.slice(0, v.indexOf('.')), v.slice(v.indexOf('.') + 1)];
    return op === 'eq' ? String(r[k]) === val : true;
  }));
}

function postgrest(method, url, body, prefer = '') {
  const path = url.pathname.replace('/rest/v1/', '');
  if (path.startsWith('rpc/')) calls.rpc = [...(calls.rpc || []), { fn: path.slice(4), body }];
  if (path === 'rpc/analysis_rows') return res(200, analysisRows(body));
  if (path === 'rpc/funnel_people') return res(200, demo ? demo.people : db.customers.map((c) => ({ ...c, products: [], paid_cents: 0,
    ghl: db.ghl_log.filter((g) => g.customer_id === c.id).map((g) => ({ id: g.id, event: g.event, ok: g.ok, status: g.status, at: g.created_at })) })));
  if (path === 'rpc/social_proof') return res(200, { recent: [{ city: 'Austin', region: 'TX', country: 'US', cents: 4700 }, { city: 'Denver', region: 'CO', country: 'US', cents: 9700 }], viewers: body.p_step === 'shopify' ? 3 : 0 });
  if (path === 'rpc/funnel_metrics') return res(200, demo ? demo.funnel(body) : { steps: {}, products: {}, daily: [], campaigns: [], bookings: db.bookings.length, subscriptions: {} });
  if (path === 'rpc/start_metrics') return res(200, { lanes: {}, products: {}, keys: [], daily: [] });
  if (path === 'rpc/command_center') return res(200, demo ? { ...demo.cc, changes: [...db.cro_changes].reverse() } : { adsets: [], ads: [], payment_errors: 0,
    subscriptions: { by_status: {}, list: [], mrr_cents: 0, new_in_range: 0, canceled_in_range: 0 },
    ghl: { sent: db.ghl_log.filter((g) => g.ok).length, failed: db.ghl_log.filter((g) => !g.ok).length }, changes: [...db.cro_changes].reverse() });
  const table = db[path];
  if (!table) return res(404, { message: 'no table ' + path });
  if (method === 'GET') return res(200, filterRows(table, url.searchParams));
  if (method === 'POST') {
    const out = [];
    for (const row of body) {
      const pk = row.id;
      const existing = pk !== undefined && table.find((r) => r.id === pk);
      if (existing) {
        if (prefer.includes('merge-duplicates')) { Object.assign(existing, row); out.push(existing); }
        else if (prefer.includes('ignore-duplicates')) continue;
        else return res(409, { message: 'duplicate key' });
      } else { const r = { id: pk ?? table.length + 1, created_at: new Date().toISOString(), ...(path === 'orders' ? { refunded_cents: 0 } : {}), ...row }; table.push(r); out.push(r); }
    }
    return res(201, out);
  }
  if (method === 'PATCH') { const rows = filterRows(table, url.searchParams); rows.forEach((r) => Object.assign(r, body)); return res(200, rows); }
}

const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init = {}) => {
  const url = new URL(typeof input === 'string' ? input : input.url);
  const method = init.method || 'GET';
  if (url.host === 'api.stripe.com') {
    const form = method === 'GET' ? url.searchParams : new URLSearchParams(init.body || '');
    return stripe(method, url.pathname.replace('/v1', ''), form, init.headers?.['idempotency-key']);
  }
  if (url.host === 'db.test') return postgrest(method, url, init.body ? JSON.parse(init.body) : undefined, init.headers?.prefer);
  const objId = url.host === 'graph.facebook.com' && (url.pathname.match(/^\/v[\d.]+\/(\d+)$/) || [])[1];
  if (objId && method === 'GET') return metaObjects[objId] ? res(200, metaObjects[objId]) : res(400, { error: { message: 'Unknown object' } });
  if (objId && method === 'POST') { const f = Object.fromEntries(new URLSearchParams(init.body)); delete f.access_token; calls.metaWrites.push({ id: objId, ...f }); return res(200, { success: true }); }
  if (url.host === 'graph.facebook.com' && method === 'GET') {
    const a = graphAnalysis(url); if (a) return res(200, { data: a });
    if (url.pathname.endsWith('/ads')) return res(200, { data: demo ? demo.adStatuses : [] });
    const level = url.searchParams.get('level'), daily = url.searchParams.get('time_increment');
    return res(200, { data: demo ? demo.insights(level, !!daily, JSON.parse(url.searchParams.get('time_range'))) : [] });
  }
  if (url.host === 'graph.facebook.com') { calls.capi.push(JSON.parse(init.body)); return res(200, { events_received: 1 }); }
  if (url.host === 'ghl.test') { calls.ghl.push(JSON.parse(init.body)); return ghlState.fail ? res(500, {}) : res(200, {}); }
  return realFetch(input, init);
};

export function reset() {
  Object.values(db).forEach((t) => t.splice(0)); Object.values(calls).forEach((c) => c.splice(0)); idem.clear(); stripeState.livemode = true; stripeState.failNextSchedule = false; ghlState.fail = false;
}
