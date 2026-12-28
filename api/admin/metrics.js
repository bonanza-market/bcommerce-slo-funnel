// CEO dashboard data: funnel numbers from Supabase + ad spend from Meta, for one date range
// (dates are America/Los_Angeles, the ad account's timezone).
import { env, json, handler, readJson, str, HttpError } from '../_lib/util.js';
import { requireAdmin } from '../_lib/admin.js';
import { rpc, insert } from '../_lib/db.js';
import { metaInsights, metaAction } from '../_lib/meta.js';
import { renewalCents } from '../_lib/offers.js';

const TZ = 'America/Los_Angeles';
const DATE = /^\d{4}-\d{2}-\d{2}$/;
// Traffic sources the dashboard can filter by (see traffic_source() in the database).
export const SOURCES = ['meta', 'bonanza', 'email', 'search', 'other', 'direct'];

// UTC instant of local midnight for a YYYY-MM-DD date in TZ (correct on DST change days).
function offsetAt(t) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: TZ, hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
    .formatToParts(new Date(t)).map((p) => [p.type, p.value]));
  return Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute, +parts.second) - t;
}
export function zonedMidnight(date) {
  const [y, m, d] = date.split('-').map(Number);
  const wall = Date.UTC(y, m - 1, d);
  let t = wall - offsetAt(wall);
  t = wall - offsetAt(t);
  return new Date(t);
}

const addDays = (date, n) => { const d = new Date(`${date}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

const liveMode = () => String(env('STRIPE_SECRET_KEY', { required: false }) || '').startsWith('sk_live_');

export const GET = handler(async (request) => {
  requireAdmin(request);
  const url = new URL(request.url);
  const since = url.searchParams.get('since'), until = url.searchParams.get('until');
  if (!DATE.test(since || '') || !DATE.test(until || '') || since > until) throw new HttpError(400, 'Bad date range');
  const src = url.searchParams.get('source') || 'all';
  if (src !== 'all' && !SOURCES.includes(src)) throw new HttpError(400, 'Unknown traffic source');
  const source = src === 'all' ? null : src;
  const range = { p_from: zonedMidnight(since).toISOString(), p_to: zonedMidnight(addDays(until, 1)).toISOString(), p_live: liveMode(), p_source: source };
  const [funnel, meta, cc, start] = await Promise.all([
    rpc('funnel_metrics', range),
    metaInsights(since, until),
    rpc('command_center', range).catch((e) => ({ error: e.message })),
    // $1 front end (/start) tab: ad traffic vs team outreach, by campaign / ad set / ad.
    rpc('start_metrics', { p_from: range.p_from, p_to: range.p_to, p_live: range.p_live }).catch((e) => ({ error: e.message })),
  ]);
  if (!funnel.people) funnel.people = await rpc('funnel_people', { p_from: range.p_from, p_to: range.p_to, p_limit: 500, p_live: range.p_live, p_source: source });
  return json({ since, until, source: src, timezone: TZ, funnel, meta, cc, start, renewalCents: renewalCents(), testMode: !liveMode() });
});

// Operator panel buttons: the owner clicks, this acts on Meta, and the change is written to the
// change log (cro_changes) with the reason shown on the panel, so every action can be reviewed later.
export const POST = handler(async (request) => {
  requireAdmin(request);
  const b = await readJson(request);
  const id = str(b.id, 40), action = str(b.action, 20), why = str(b.why, 1000) || '';
  if (!/^\d{6,25}$/.test(id || '')) throw new HttpError(400, 'Bad id');
  if (!['pause', 'resume', 'budget'].includes(action)) throw new HttpError(400, 'Unknown action');
  let done;
  try { done = await metaAction({ id, action, percent: b.percent }); }
  catch (e) { throw new HttpError(400, e.message); }
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());
  await insert('cro_changes', [{ live_on: today, page: 'Meta ads', change: done.change.slice(0, 1000), why: ('Operator panel: ' + why).slice(0, 1000) }]).catch(() => null);
  return json({ ok: true, ...done });
});
