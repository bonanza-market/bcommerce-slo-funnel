// Page-level funnel events (views, video plays, declines). Purchases are recorded server-side, not here.
import { json, handler, readJson, str, attribution, HttpError } from './_lib/util.js';
import { insert } from './_lib/db.js';

const STEPS = new Set(['blueprint', 'bcommerce', 'setup', 'book', 'thank-you']);
const NAMES = new Set(['page_view', 'checkout_start', 'video_play', 'decline', 'cta_click', 'payment_error', 'upsell_error', 'calendar_message']);

export const POST = handler(async (request) => {
  const b = await readJson(request, 8_000);
  const session = str(b.session, 64);
  if (!session || !STEPS.has(b.step) || !NAMES.has(b.name)) throw new HttpError(400, 'Bad event');
  await insert('events', [{
    session_id: session, step: b.step, name: b.name, ...attribution(b.attribution),
    meta: b.meta && typeof b.meta === 'object' ? JSON.parse(JSON.stringify(b.meta).slice(0, 2000) || '{}') : {},
  }]);
  return json({ ok: true });
});
