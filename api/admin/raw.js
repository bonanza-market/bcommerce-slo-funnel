// Raw rows for the "More analysis" section: events, orders, subscriptions and Meta ad rows for the chosen
// range plus the same number of days just before it (for "vs prior period"). No maths here; the page's
// metrics() function does it all. Password protected like every /api/admin/* function.
import { env, json, handler, HttpError } from '../_lib/util.js';
import { requireAdmin } from '../_lib/admin.js';
import { rpc } from '../_lib/db.js';
import { metaRaw } from '../_lib/meta.js';
import { zonedMidnight } from './metrics.js';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const addDays = (date, n) => { const d = new Date(`${date}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const liveMode = () => String(env('STRIPE_SECRET_KEY', { required: false }) || '').startsWith('sk_live_');

export const GET = handler(async (request) => {
  requireAdmin(request);
  const url = new URL(request.url);
  const since = url.searchParams.get('since'), until = url.searchParams.get('until');
  if (!DATE.test(since || '') || !DATE.test(until || '') || since > until) throw new HttpError(400, 'Bad date range');
  const n = Math.round((new Date(`${until}T00:00:00Z`) - new Date(`${since}T00:00:00Z`)) / 864e5) + 1;
  if (n > 400) throw new HttpError(400, 'Pick a range of 400 days or less');
  const from = addDays(since, -n);
  const [rows, meta] = await Promise.all([
    rpc('analysis_rows', { p_from: zonedMidnight(from).toISOString(), p_to: zonedMidnight(addDays(until, 1)).toISOString(), p_live: liveMode() }),
    metaRaw(from, until).catch((e) => ({ connected: true, error: e.message, ads: [], history: [] })),
  ]);
  return json({ since, until, priorSince: from, timezone: 'America/Los_Angeles', ...rows, meta, testMode: !liveMode() },
    200, { 'cache-control': 'no-store' });
});
