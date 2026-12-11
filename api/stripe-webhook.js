// Stripe is the source of truth. Every handler below is idempotent, so retries and the
// browser-side recording of the same order never double count.
import { env, json, HttpError } from './_lib/util.js';
import { stripe, verifyWebhook } from './_lib/stripe.js';
import { insert, select, update } from './_lib/db.js';
import { recordOrder, ensureCustomer } from './_lib/record.js';
import { ensureRenewalSchedule, saveSubscription } from './_lib/subscription.js';
import { notifyGhl } from './_lib/ghl.js';
import { OFFERS, ONE_TIME, MONTHLY } from './_lib/offers.js';

const customerFields = (c) => ({ email: c.email, name: c.name, phone: c.phone, stripe_customer_id: c.id,
  utm_campaign: c.utm_campaign, utm_content: c.utm_content });

const handlers = {
  async 'payment_intent.succeeded'(pi) {
    const product = pi.metadata?.product;
    if (!(product === 'blueprint' || ONE_TIME.includes(product)) || !pi.customer) return;
    if (product === 'blueprint' && pi.payment_method) {
      const c = await stripe('GET', `/customers/${pi.customer}`);
      if (!c.invoice_settings?.default_payment_method) {
        await stripe('POST', `/customers/${pi.customer}`, { invoice_settings: { default_payment_method: pi.payment_method } });
      }
    }
    await recordOrder({ id: pi.id, customerId: pi.customer, product, amountCents: pi.amount_received, livemode: pi.livemode,
      variant: pi.metadata?.variant });
  },

  // Webhook payloads arrive in the endpoint's API version (newer versions moved invoice.subscription and
  // charge.invoice), so invoices and charges are re-read with the pinned version before use.
  async 'invoice.paid'(evInv) {
    const inv = await stripe('GET', `/invoices/${evInv.id}`);
    if (!inv.subscription || !inv.amount_paid) return;
    const sub = await stripe('GET', `/subscriptions/${inv.subscription}`);
    const product = sub.metadata?.product;
    if (!MONTHLY.includes(product)) return;
    const initial = inv.billing_reason === 'subscription_create';
    if (initial) await ensureRenewalSchedule(sub);
    if (product === 'bcommerce') await saveSubscription(sub);
    await recordOrder({ id: inv.id, customerId: inv.customer, product, kind: initial ? 'initial' : 'renewal',
      amountCents: inv.amount_paid, subscriptionId: sub.id, livemode: inv.livemode });
  },

  async 'charge.refunded'(evCharge) {
    const charge = await stripe('GET', `/charges/${evCharge.id}`);
    const orderId = charge.invoice || charge.payment_intent;
    if (!orderId) return;
    const rows = await update('orders', `id=eq.${encodeURIComponent(orderId)}`, { refunded_cents: charge.amount_refunded });
    if (!rows.length) return;
    const c = await ensureCustomer(rows[0].customer_id);
    await notifyGhl('refund', { ...customerFields(c), product: rows[0].product, product_name: OFFERS[rows[0].product].name,
      order_id: orderId, amount: charge.amount_refunded / 100, fully_refunded: charge.refunded, currency: 'usd' });
  },

  async 'customer.subscription.updated'(sub) {
    if (sub.metadata?.product === 'bcommerce') await saveSubscription(sub);
  },

  async 'customer.subscription.deleted'(sub) {
    if (sub.metadata?.product !== 'bcommerce') return;
    await saveSubscription(sub);
    const c = await ensureCustomer(sub.customer);
    await notifyGhl('subscription_canceled', { ...customerFields(c), product: 'bcommerce', product_name: OFFERS.bcommerce.name,
      subscription_id: sub.id });
  },
};

export async function POST(request) {
  const raw = await request.text();
  const ok = await verifyWebhook(raw, request.headers.get('stripe-signature'), env('STRIPE_WEBHOOK_SECRET'));
  if (!ok) return json({ error: 'Bad signature' }, 400);
  const event = JSON.parse(raw);
  const fn = handlers[event.type];
  if (!fn) return json({ ignored: event.type });

  const seen = await select('webhook_events', `id=eq.${event.id}&select=id`);
  if (seen.length) return json({ duplicate: true });
  try {
    await fn(event.data.object);
  } catch (e) {
    console.error('webhook', event.type, event.id, e);
    return json({ error: e instanceof HttpError ? e.message : 'Handler failed' }, 500); // Stripe retries
  }
  await insert('webhook_events', [{ id: event.id, type: event.type }], { ignoreDuplicates: true });
  return json({ ok: true });
}
