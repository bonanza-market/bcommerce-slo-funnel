// Step 1: the Growth Blueprint ($47 on /blueprint and on /bonanza). Creates the customer and a PaymentIntent that saves the card
// for the one-click upsells that follow.
import { json, handler, readJson, str, attribution, clientIp, HttpError } from './_lib/util.js';
import { stripe } from './_lib/stripe.js';
import { insert } from './_lib/db.js';
import { STATEMENT_SUFFIX, BLUEPRINT_VARIANTS, blueprintVariant, blueprintName } from './_lib/offers.js';
import { sendCapi, geoFromRequest } from './_lib/meta.js';
import { notifyGhl } from './_lib/ghl.js';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export const POST = handler(async (request) => {
  const b = await readJson(request);
  const session = str(b.session, 64);
  const email = str(b.email, 200)?.toLowerCase();
  const name = str(b.name, 120);
  const phone = str(b.phone, 40);
  if (!session) throw new HttpError(400, 'Missing session');
  if (!name) throw new HttpError(400, 'Please enter your name.');
  if (!email || !EMAIL.test(email)) throw new HttpError(400, 'Please enter a valid email address.');

  const attr = attribution(b.attribution);
  const ip = clientIp(request), ua = str(request.headers.get('user-agent'), 400);
  const variant = blueprintVariant(b.variant);
  const cents = BLUEPRINT_VARIANTS[variant].cents;
  const offer = { name: blueprintName(variant) };

  const customer = await stripe('POST', '/customers', {
    email, name, phone: phone || undefined,
    metadata: { funnel: 'bcommerce-slo', session, utm_campaign: attr.utm_campaign || undefined, utm_content: attr.utm_content || undefined },
  }, { idempotencyKey: `cus-${session}-${email}` });

  const row = {
    id: customer.id, email, name, phone, session_id: session, ...attr,
    fbc: str(b.fbc, 300), fbp: str(b.fbp, 300), client_ip: ip, user_agent: ua, landing_url: str(b.landingUrl, 1000),
    ...geoFromRequest(request),
  };
  await insert('customers', [row], { upsert: true });

  const pi = await stripe('POST', '/payment_intents', {
    amount: cents, currency: 'usd', customer: customer.id,
    setup_future_usage: 'off_session', payment_method_types: ['card'],
    description: offer.name, receipt_email: email, statement_descriptor_suffix: STATEMENT_SUFFIX,
    metadata: { product: 'blueprint', variant, session, funnel: 'bcommerce-slo' },
  }, { idempotencyKey: `pi-blueprint-${variant}-${session}-${customer.id}` });

  await Promise.all([
    pi.livemode && sendCapi({ eventName: 'InitiateCheckout', eventId: str(b.eventId, 80) || `ic-${session}`, customer: row,
      value: cents / 100, contentName: offer.name, contentIds: ['blueprint'], sourceUrl: str(b.sourceUrl, 1000) || row.landing_url,
      ip, userAgent: ua, extra: { num_items: 1 } }),
    notifyGhl('checkout_started', { email, name, phone, stripe_customer_id: customer.id, product: 'blueprint',
      product_name: offer.name, offer_variant: variant, amount: cents / 100, ...attr }),
  ]);

  return json({ clientSecret: pi.client_secret, paymentIntentId: pi.id });
});
