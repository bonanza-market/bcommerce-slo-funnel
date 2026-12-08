// Someone typed a valid email in the checkout but has not paid yet. Tell GHL once, so its workflow can send
// a "your Blueprint is waiting" email if no purchase follows. Paying sends 'checkout_started' and then 'purchase'.
import { json, handler, readJson, str, attribution, clientIp, HttpError } from './_lib/util.js';
import { notifyGhl } from './_lib/ghl.js';
import { isMetaNetwork } from './_lib/robots.js';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const ROBOT = /facebookexternalhit|facebookcatalog|meta-externalagent|\bbot\b|bot\/|crawler|spider|headlesschrome|lighthouse|preview/i;

export const POST = handler(async (request) => {
  const b = await readJson(request, 8_000);
  const session = str(b.session, 64);
  const email = str(b.email, 200)?.toLowerCase();
  if (!session || !email || !EMAIL.test(email)) throw new HttpError(400, 'Bad lead');
  if (ROBOT.test(request.headers.get('user-agent') || '') || isMetaNetwork(clientIp(request))) return json({ ok: true, ignored: 'robot' });
  const attr = attribution(b.attribution);
  const r = await notifyGhl('checkout_email', { email, name: str(b.name, 120), phone: str(b.phone, 40), session,
    product: 'blueprint', product_name: 'Personalized Growth Blueprint', checkout_url: 'https://slo.bcommerce360.com/blueprint', ...attr });
  return json({ ok: true, sent: !r.skipped });
});
