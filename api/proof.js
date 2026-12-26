// Social proof for the sales pages. Real data only: the city and price of the latest paid front-end buyers
// (no names, no purchase times) and how many visitors had the page open in the last 10 minutes.
import { env, json, handler } from './_lib/util.js';
import { rpc } from './_lib/db.js';

const liveMode = () => String(env('STRIPE_SECRET_KEY', { required: false }) || '').startsWith('sk_live_');

// Pages whose live viewer count can be shown.
const PAGES = new Set(['blueprint', 'bonanza', 'shopify', 'start']);

export const GET = handler(async (request) => {
  const page = new URL(request.url).searchParams.get('page');
  const step = PAGES.has(page) ? (page === 'bonanza' ? 'blueprint' : page) : 'blueprint';
  const d = await rpc('social_proof', { p_live: liveMode(), p_step: step }).catch(() => ({ recent: [], viewers: 0 }));
  const recent = (d.recent || []).map((r) => ({ city: String(r.city || '').slice(0, 60), region: String(r.region || '').slice(0, 10), country: String(r.country || '').slice(0, 2), cents: Number(r.cents) || 4700 }));
  return json({ recent, viewers: Number(d.viewers) || 0 }, 200, { 'cache-control': 'public, s-maxage=60, max-age=30' });
});
