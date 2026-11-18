// Called by the browser once Stripe confirms the Blueprint payment ($47 or $7). Saves the card as the default for
// the upsells, records the order and hands back the signed funnel token.
import { json, handler, readJson, str, HttpError } from './_lib/util.js';
import { stripe } from './_lib/stripe.js';
import { recordOrder, ensureCustomer } from './_lib/record.js';
import { pixelMatching } from './_lib/meta.js';
import { signToken } from './_lib/token.js';

export const POST = handler(async (request) => {
  const b = await readJson(request);
  const id = str(b.paymentIntentId, 100);
  if (!id || !id.startsWith('pi_')) throw new HttpError(400, 'Missing payment');
  const pi = await stripe('GET', `/payment_intents/${id}`);
  if (pi.metadata?.product !== 'blueprint') throw new HttpError(400, 'Unknown payment');
  if (pi.status !== 'succeeded') throw new HttpError(402, 'Your payment has not completed yet.');

  if (pi.payment_method) {
    await stripe('POST', `/customers/${pi.customer}`, { invoice_settings: { default_payment_method: pi.payment_method } });
  }
  await recordOrder({ id: pi.id, customerId: pi.customer, product: 'blueprint', amountCents: pi.amount_received,
    livemode: pi.livemode, sourceUrl: str(b.sourceUrl, 1000), variant: pi.metadata.variant });

  const customer = await ensureCustomer(pi.customer);
  return json({ token: signToken({ customerId: pi.customer, sessionId: pi.metadata.session }), orderId: pi.id,
    value: pi.amount_received / 100, am: pixelMatching(customer) });
});
