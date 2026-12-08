// One buyer's whole journey for the dashboard's click-to-open panel. Password protected.
import { env, json, handler, HttpError } from '../_lib/util.js';
import { requireAdmin } from '../_lib/admin.js';
import { rpc } from '../_lib/db.js';
import { adNames } from '../_lib/meta.js';

const liveMode = () => String(env('STRIPE_SECRET_KEY', { required: false }) || '').startsWith('sk_live_');

export const GET = handler(async (request) => {
  requireAdmin(request);
  const id = new URL(request.url).searchParams.get('id') || '';
  if (!/^[A-Za-z0-9_-]{3,80}$/.test(id)) throw new HttpError(400, 'Bad customer id');
  const j = await rpc('customer_journey', { p_customer: id, p_live: liveMode() });
  if (!j) throw new HttpError(404, 'That person was not found');
  const adId = j.first_touch?.utm_content || j.customer?.utm_content;
  j.ad = await adNames(adId);
  return json(j, 200, { 'cache-control': 'no-store' });
});
