// Page-level funnel events (views, video plays, declines). Purchases are recorded server-side, not here.
// Page views are also sent to Meta's Conversions API with the browser's event IDs, so Meta deduplicates them.
import { json, handler, readJson, str, attribution, clientIp, HttpError } from './_lib/util.js';
import { insert } from './_lib/db.js';
import { sendCapi, geoFromRequest } from './_lib/meta.js';
import { verifyToken } from './_lib/token.js';
import { ensureCustomer } from './_lib/record.js';
import { OFFERS, BLUEPRINT_VARIANTS } from './_lib/offers.js';
import { isMetaNetwork } from './_lib/robots.js';
import { notifyGhl } from './_lib/ghl.js';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const STEPS = new Set(['blueprint', 'bcommerce', 'setup', 'design', 'thank-you',
  'shopify', 'shopify-bcommerce', 'shopify-setup', 'shopify-setup-plan', 'shopify-design', 'shopify-refresh', 'shopify-welcome',
  'start', 'start-welcome', 'start-setup', 'start-design']);
// Which offer each page sells, for Meta's ViewContent: [offer key, price in cents, name].
const PAGE_OFFER = {
  blueprint: ['blueprint', OFFERS.blueprint.cents, OFFERS.blueprint.name],
  shopify: ['blueprint', BLUEPRINT_VARIANTS.shopify.cents, BLUEPRINT_VARIANTS.shopify.name],
  ...Object.fromEntries(['bcommerce', 'setup', 'design'].map((k) => [k, [k, OFFERS[k].cents, OFFERS[k].name]])),
  'shopify-bcommerce': ['bcommerce', OFFERS.bcommerce.cents, OFFERS.bcommerce.name],
  'shopify-setup': ['setup', OFFERS.setup.cents, OFFERS.setup.name],
  'shopify-setup-plan': ['setup_plan', OFFERS.setup_plan.cents, OFFERS.setup_plan.name],
  'shopify-design': ['premium_design', OFFERS.premium_design.cents, OFFERS.premium_design.name],
  'shopify-refresh': ['refresh', OFFERS.refresh.cents, OFFERS.refresh.name],
  start: ['bcommerce', OFFERS.bcommerce.cents, OFFERS.bcommerce.name],
  'start-setup': ['setup', OFFERS.setup.cents, OFFERS.setup.name],
  'start-design': ['design', OFFERS.design.cents, OFFERS.design.name],
};
const NAMES = new Set(['page_view', 'checkout_start', 'video_play', 'decline', 'cta_click', 'payment_error', 'upsell_error',
  'video_sound', 'video_25', 'video_50', 'video_75', 'video_95', 'scroll',
  'email_typed', 'pay_click', 'checkout_close', 'bump_on', 'bump_off', 'bump_purchase',
  'wallet_shown', 'wallet_click', 'wallet_none', 'wallet_error', 'wallet_cancel']);
// Meta's ad reviewers and other robots open the pages too; they are not people, so they are not counted.
const ROBOT = /facebookexternalhit|facebookcatalog|meta-externalagent|\bbot\b|bot\/|crawler|spider|headlesschrome|lighthouse|pingdom|preview/i;
const device = (ua) => (/mobi|android|iphone|ipod|ipad/i.test(ua) ? 'mobile' : 'desktop');

export const POST = handler(async (request) => {
  const b = await readJson(request, 8_000);
  const session = str(b.session, 64);
  if (!session || !STEPS.has(b.step) || !NAMES.has(b.name)) throw new HttpError(400, 'Bad event');
  const ua = request.headers.get('user-agent') || '';
  if (ROBOT.test(ua)) return json({ ok: true, ignored: 'robot' });
  // Meta's ad review and link checkers load the page with real-looking browsers from Meta's own network.
  if (isMetaNetwork(clientIp(request))) {
    console.log('track: ignored visit from Meta network', b.step, b.name);
    return json({ ok: true, ignored: 'meta-network' });
  }
  const attr = attribution(b.attribution);
  const rep = attr.utm_source === 'outreach';   // a team member's outreach link, kept out of Meta
  const tasks = [insert('events', [{
    session_id: session, step: b.step, name: b.name, ...attr,
    meta: { ...(b.meta && typeof b.meta === 'object' && !Array.isArray(b.meta) ? JSON.parse(JSON.stringify(b.meta).slice(0, 2000) || '{}') : {}), device: device(ua) },
  }])];

  // Typed a valid email in the checkout but has not paid yet: tell GHL once, so its workflow can send a
  // "your Blueprint is waiting" email if no purchase follows. Paying sends 'checkout_started', then 'purchase'.
  const leadEmail = b.name === 'email_typed' && b.lead && typeof b.lead === 'object' ? str(b.lead.email, 200)?.toLowerCase() : null;
  if (leadEmail && EMAIL.test(leadEmail)) tasks.push(notifyGhl('checkout_email', { email: leadEmail, name: str(b.lead.name, 120),
    phone: str(b.lead.phone, 40), session, product: b.step === 'start' ? 'bcommerce' : 'blueprint',
    product_name: b.step === 'start' ? OFFERS.bcommerce.name : PAGE_OFFER[b.step]?.[2] || OFFERS.blueprint.name,
    offer_variant: b.step === 'shopify' ? 'shopify' : b.step === 'start' ? (rep ? 'outreach' : 'start') : undefined,
    checkout_url: 'https://slo.bcommerce360.com/' + b.step, ...attr }));

  const pageId = str(b.pageId, 64);
  if (b.name === 'page_view' && pageId && !(b.step.startsWith('start') && rep)) {   // team outreach links are not ad traffic
    let customer = { session_id: session, ...geoFromRequest(request) };
    try {
      if (b.token) { const { customerId } = verifyToken(b.token); customer = { ...customer, ...(await ensureCustomer(customerId)), session_id: session }; }
    } catch { /* anonymous visitor */ }
    const common = { customer, sourceUrl: str(b.url, 1000), ip: clientIp(request), userAgent: request.headers.get('user-agent'),
      fbp: str(b.fbp, 300), fbc: str(b.fbc, 300) };
    tasks.push(sendCapi({ ...common, eventName: 'PageView', eventId: `pv-${pageId}` }));
    const offer = PAGE_OFFER[b.step];
    if (offer) tasks.push(sendCapi({ ...common, eventName: 'ViewContent', eventId: `vc-${pageId}`, value: offer[1] / 100,
      contentName: offer[2], contentIds: [offer[0]] }));
  }
  await Promise.all(tasks);
  return json({ ok: true });
});
