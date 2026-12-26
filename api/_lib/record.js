// Recording a paid order is idempotent: the browser path and the Stripe webhook can both call it,
// and only the first one writes the row and fires Meta CAPI + the GHL signal.
import { insert, select } from './db.js';
import { stripe } from './stripe.js';
import { sendCapi } from './meta.js';
import { notifyGhl } from './ghl.js';
import { OFFERS, blueprintName } from './offers.js';

export async function ensureCustomer(customerId) {
  const rows = await select('customers', `id=eq.${encodeURIComponent(customerId)}&limit=1`);
  if (rows.length) return rows[0];
  const c = await stripe('GET', `/customers/${customerId}`);
  const [row] = await insert('customers', [{ id: c.id, email: c.email, name: c.name, phone: c.phone }], { upsert: true });
  return row;
}

const pick = (c) => ({
  email: c.email, name: c.name, phone: c.phone, stripe_customer_id: c.id,
  utm_source: c.utm_source, utm_medium: c.utm_medium, utm_campaign: c.utm_campaign,
  utm_content: c.utm_content, utm_term: c.utm_term,
});

// /start is the $1 front end. Ads send people there, and so do the team's outreach links (utm_source=outreach).
export const startFunnel = (c) => String(c.landing_url || '').includes('/start');
export const repTraffic = (c) => startFunnel(c) && (c.utm_source === 'outreach' || /[?&]utm_source=outreach\b/.test(String(c.landing_url || '')));

export async function recordOrder({ id, customerId, product, kind = 'initial', amountCents, subscriptionId, livemode, sourceUrl, variant }) {
  const customer = await ensureCustomer(customerId);
  const inserted = await insert('orders', [{
    id, customer_id: customerId, product, kind, amount_cents: amountCents,
    subscription_id: subscriptionId || null, livemode: !!livemode,
  }], { ignoreDuplicates: true });
  if (!inserted.length) return { inserted: false };

  const offer = product === 'blueprint' ? { ...OFFERS.blueprint, name: blueprintName(variant) } : OFFERS[product];
  const tasks = [notifyGhl(kind === 'renewal' ? 'renewal' : 'purchase', {
    ...pick(customer), product, product_name: offer.name, amount: amountCents / 100, currency: 'usd',
    order_id: id, subscription_id: subscriptionId || null, livemode: !!livemode,
    ...(product === 'blueprint' ? { offer_variant: variant || 'standard' } : {}),
    ...(startFunnel(customer) ? { funnel_source: repTraffic(customer) ? 'outreach' : 'start' } : {}),
  })];
  // Renewals and test-mode (sandbox) payments are not sent to Meta as conversions.
  // Team outreach links (/start?utm_source=outreach) are not ad traffic, so those orders never train the Meta ads.
  const outreach = repTraffic(customer);
  if (kind === 'initial' && livemode && !outreach) {
    const base = { customer, value: amountCents / 100, contentName: offer.name, contentIds: [product], sourceUrl, orderId: id };
    tasks.push(sendCapi({ ...base, eventName: 'Purchase', eventId: id, extra: { num_items: 1 } }));
    if (product === 'bcommerce') tasks.push(sendCapi({ ...base, eventName: 'Subscribe', eventId: `sub-${id}` }));
  }
  await Promise.all(tasks);
  return { inserted: true };
}
