// One-click upsells, charged to the card saved at checkout.
//   offer=bcommerce  -> subscription ($1/mo x 12, then renewal)
//   offer=setup_plan -> subscription ($99/mo x 3, then it ends)
//   anything in ONE_TIME (blueprint $47 as the /start order bump, setup $297, design $199, mapping, teardown, premium_design, refresh) -> one-time charge
// If the bank asks for 3-D Secure, the browser finishes it and calls back with `confirm`.
import { json, handler, readJson, str, HttpError } from './_lib/util.js';
import { stripe, StripeError } from './_lib/stripe.js';
import { verifyToken } from './_lib/token.js';
import { select } from './_lib/db.js';
import { recordOrder } from './_lib/record.js';
import { OFFERS, ONE_TIME, MONTHLY, STATEMENT_SUFFIX } from './_lib/offers.js';
import { firstPrice, ensureRenewalSchedule, saveSubscription } from './_lib/subscription.js';

const declined = (msg) => new HttpError(402, msg || 'Your card was declined. You can continue without this offer.');

async function alreadyBought(customerId, product) {
  const rows = await select('orders', `customer_id=eq.${encodeURIComponent(customerId)}&product=eq.${product}&kind=eq.initial&select=id,amount_cents&limit=1`);
  return rows[0];
}

async function oneTime(product, customerId, pm, nonce, confirm, sourceUrl) {
  const offer = OFFERS[product];
  let pi;
  if (confirm) {
    pi = await stripe('GET', `/payment_intents/${confirm}`);
    if (pi.customer !== customerId || pi.metadata?.product !== product) throw new HttpError(400, 'Unknown payment');
  } else {
    try {
      pi = await stripe('POST', '/payment_intents', {
        amount: offer.cents, currency: 'usd', customer: customerId, payment_method: pm,
        off_session: 'true', confirm: 'true', description: offer.name, statement_descriptor_suffix: STATEMENT_SUFFIX,
        metadata: { product, funnel: 'bcommerce-slo' },
      }, { idempotencyKey: `pi-${product}-${customerId}-${nonce}` });
    } catch (e) {
      if (e instanceof StripeError && e.code === 'authentication_required' && e.paymentIntent) {
        return { requiresAction: true, clientSecret: e.paymentIntent.client_secret, confirm: e.paymentIntent.id };
      }
      if (e instanceof StripeError && e.type === 'card_error') throw declined(e.message);
      throw e;
    }
  }
  if (pi.status === 'requires_action') return { requiresAction: true, clientSecret: pi.client_secret, confirm: pi.id };
  if (pi.status !== 'succeeded') throw declined();
  await recordOrder({ id: pi.id, customerId, product, amountCents: pi.amount_received, livemode: pi.livemode, sourceUrl });
  return { orderId: pi.id, value: pi.amount_received / 100 };
}

async function monthly(product, customerId, pm, nonce, confirm, sourceUrl) {
  let sub;
  if (confirm) {
    sub = await stripe('GET', `/subscriptions/${confirm}`, { expand: ['latest_invoice.payment_intent'] });
    if (sub.customer !== customerId || sub.metadata?.product !== product) throw new HttpError(400, 'Unknown subscription');
  } else {
    sub = await stripe('POST', '/subscriptions', {
      customer: customerId, items: [{ price: await firstPrice(product) }], default_payment_method: pm,
      off_session: 'true', payment_behavior: 'allow_incomplete',
      metadata: { product, funnel: 'bcommerce-slo' },
      expand: ['latest_invoice.payment_intent'],
    }, { idempotencyKey: `sub-${product}-${customerId}-${nonce}` });
  }
  const pi = sub.latest_invoice?.payment_intent;
  if (sub.status === 'incomplete' && pi?.status === 'requires_action') {
    return { requiresAction: true, clientSecret: pi.client_secret, confirm: sub.id };
  }
  if (sub.status === 'incomplete' && confirm && pi?.status === 'processing') {
    sub = await stripe('GET', `/subscriptions/${sub.id}`, { expand: ['latest_invoice.payment_intent'] });
  }
  if (!['active', 'trialing'].includes(sub.status)) {
    if (sub.status === 'incomplete') await stripe('DELETE', `/subscriptions/${sub.id}`).catch(() => {});
    throw declined(pi?.last_payment_error?.message);
  }
  await ensureRenewalSchedule(sub);
  if (product === 'bcommerce') await saveSubscription(sub);
  await recordOrder({ id: sub.latest_invoice.id, customerId, product, amountCents: sub.latest_invoice.amount_paid,
    subscriptionId: sub.id, livemode: sub.livemode, sourceUrl });
  return { orderId: sub.latest_invoice.id, value: sub.latest_invoice.amount_paid / 100 };
}

export const POST = handler(async (request) => {
  const b = await readJson(request);
  const { customerId } = verifyToken(b.token);
  const offer = b.offer;
  if (!ONE_TIME.includes(offer) && !MONTHLY.includes(offer)) throw new HttpError(400, 'Unknown offer');

  const existing = await alreadyBought(customerId, offer);
  if (existing) return json({ orderId: existing.id, value: existing.amount_cents / 100, already: true });

  const customer = await stripe('GET', `/customers/${customerId}`);
  const pm = customer.invoice_settings?.default_payment_method;
  if (!pm) throw new HttpError(409, 'We could not find the card from your order. Please contact support.');

  const nonce = str(b.nonce, 40) || Date.now().toString(36);
  const confirm = str(b.confirm, 100);
  const sourceUrl = str(b.sourceUrl, 1000);
  const result = MONTHLY.includes(offer)
    ? await monthly(offer, customerId, pm, nonce, confirm, sourceUrl)
    : await oneTime(offer, customerId, pm, nonce, confirm, sourceUrl);
  return json(result);
});
