// bCommerce: $1/month for 12 months, then the renewal price, as one Stripe subscription schedule.
import { stripe, ensurePrice } from './stripe.js';
import { OFFERS, renewalCents } from './offers.js';
import { insert } from './db.js';
import { ensureCustomer } from './record.js';

export const introPrice = () => ensurePrice('bcommerce_intro_monthly_100', {
  productName: 'bCommerce Platform (first 12 months)', unitAmount: OFFERS.bcommerce.cents, interval: 'month' });
export const setupPlanPrice = () => ensurePrice(`setup_plan_monthly_${OFFERS.setup_plan.cents}`, {
  productName: 'bCommerce Professional Setup (3 monthly payments)', unitAmount: OFFERS.setup_plan.cents, interval: 'month' });
export const firstPrice = (product) => (product === 'setup_plan' ? setupPlanPrice() : introPrice());

export const renewalPrice = () => { const c = renewalCents(); return ensurePrice(`bcommerce_monthly_${c}`, {
  productName: 'bCommerce Platform', unitAmount: c, interval: 'month' }); };

// Idempotent: does nothing if the subscription is already on a schedule.
// The upsell request and the invoice.paid webhook can arrive together; whichever loses the race waits
// briefly and adopts the schedule the other one created.
export async function ensureRenewalSchedule(sub) {
  if (sub.schedule) return sub.schedule;
  const plan = sub.metadata?.product === 'setup_plan';
  let schedule;
  try {
    schedule = await stripe('POST', '/subscription_schedules', { from_subscription: sub.id },
      { idempotencyKey: `sched-${sub.id}` });
  } catch (e) {
    for (let i = 0; i < 4; i++) {
      await new Promise((r) => setTimeout(r, 1500));
      const fresh = await stripe('GET', `/subscriptions/${sub.id}`);
      if (fresh.schedule) return fresh.schedule;
    }
    throw e;
  }
  const intro = sub.items.data[0].price.id;
  // bCommerce: 12 intro months, then the renewal price for good. Setup plan: 3 payments, then it ends.
  await stripe('POST', `/subscription_schedules/${schedule.id}`, plan ? {
    end_behavior: 'cancel', proration_behavior: 'none',
    phases: [{ items: [{ price: intro }], start_date: schedule.phases[0].start_date, iterations: OFFERS.setup_plan.installments }],
  } : {
    end_behavior: 'release', proration_behavior: 'none',
    phases: [
      { items: [{ price: intro }], start_date: schedule.phases[0].start_date, iterations: OFFERS.bcommerce.introMonths },
      { items: [{ price: await renewalPrice() }] },
    ],
  }, { idempotencyKey: `sched-phases-${sub.id}` });
  return schedule.id;
}

export async function saveSubscription(sub) {
  await ensureCustomer(sub.customer);
  await insert('subscriptions', [{
    id: sub.id, customer_id: sub.customer, status: sub.status,
    price_cents: sub.items?.data?.[0]?.price?.unit_amount ?? null,
    canceled_at: sub.canceled_at ? new Date(sub.canceled_at * 1000).toISOString() : null,
  }], { upsert: true });
}
