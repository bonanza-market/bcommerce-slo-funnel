// Fake raw rows for the "More analysis" section, shaped exactly like /api/admin/raw.
// Three cases: empty (nothing yet), few (under 30 people per step) and big (enough traffic, some steps over
// target and some leaking). Run `node tests/sample-analysis.mjs` to rewrite tests/fixtures/analysis-*.json.
// Every name, place and id here is made up.
import { writeFileSync, mkdirSync } from 'node:fs';

function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32); }
const addDays = (d, n) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
// 10:00 in Los Angeles (UTC-8 in winter) plus some minutes.
const at = (day, min) => new Date(Date.parse(`${day}T18:00:00Z`) + min * 60000).toISOString();

const ADS = [
  { campaign_id: '900001', campaign_name: 'SLO | Blueprint 47 | Purchase', adset_id: '910001', ad_id: '920001', ad_name: 'Video 1 | Store in 1 day' },
  { campaign_id: '900001', campaign_name: 'SLO | Blueprint 47 | Purchase', adset_id: '910001', ad_id: '920002', ad_name: 'Image 2 | Shopify fees' },
  { campaign_id: '900001', campaign_name: 'SLO | Blueprint 47 | Purchase', adset_id: '910002', ad_id: '920003', ad_name: 'Video 3 | AI does the work' },
  { campaign_id: '900002', campaign_name: 'SLO | Blueprint 47 | Retarget', adset_id: '910003', ad_id: '920004', ad_name: 'Carousel 4 | Reviews' },
];
const NAMES = ['Ava', 'Ben', 'Cara', 'Dev', 'Eli', 'Fay', 'Gus', 'Hana', 'Ivo', 'Jo', 'Kai', 'Lena', 'Max', 'Nia', 'Omar', 'Pia'];
const PLACES = [['Austin', 'TX'], ['Denver', 'CO'], ['Tampa', 'FL'], ['Columbus', 'OH'], ['Fresno', 'CA'], ['Boise', 'ID'], ['Reno', 'NV']];

export function build(kind, { since = '2026-11-09', until = '2026-12-08' } = {}) {
  const r = rng(kind === 'big' ? 7 : 3);
  const out = { since, until, events: [], sessions: [], orders: [], subscriptions: [], meta: { connected: true, match: 'slo', ads: [], history: [] } };
  if (kind === 'empty') { out.meta = { connected: false, ads: [], history: [] }; return out; }
  const big = kind === 'big';
  let sid = 0, oid = 0;
  for (let day = since; day <= until; day = addDays(day, 1)) {
    const i = Math.round((Date.parse(day) - Date.parse(since)) / 864e5);
    // Ads: spend grows over the month in the big case; the image ad stops after 2 weeks.
    const perAd = big ? [38 + i, i < 14 ? 22 : 0, 16, 9] : [i % 4 === 0 ? 4 : 0, 0, 0, 0];
    const clicksByAd = [0, 0, 0, 0];
    ADS.forEach((a, k) => {
      const spend = perAd[k]; if (!spend) return;
      const ctr = [0.019, 0.008, 0.013, 0.024][k], cpm = big ? [27, 24, 30, 34][k] : 18;
      const impressions = Math.round(spend / cpm * 1000), clicks = Math.round(impressions * ctr);
      clicksByAd[k] = clicks;
      out.meta.ads.push({ day, ...a, spend: +spend.toFixed(2), impressions, link_clicks: clicks, landing_page_views: Math.round(clicks * 0.82) });
    });
    // Visitors per day by where they came from.
    // Meta visitors: about 3 in 4 link clicks load the tagged page.
    const fromAd = (k) => Math.round(clicksByAd[k] * 0.76);
    const mix = big ? [['meta', 'fb', 0, fromAd(0)], ['meta', 'fb', 1, fromAd(1)], ['meta', 'ig', 2, fromAd(2)], ['meta', 'fb', 3, fromAd(3)], ['bonanza', 'bonanza', -1, 9], ['email', 'email', -1, 3], ['direct', null, -1, 5]]
      : [['meta', 'fb', 0, i % 4 === 0 ? 2 : 0], ['bonanza', 'bonanza', -1, i % 3 === 0 ? 1 : 0], ['direct', null, -1, i % 5 === 0 ? 1 : 0]];
    for (const [source, utm, adIdx, n] of mix) {
      for (let v = 0; v < n; v++) {
        const s = `s${++sid}`, ad = ADS[adIdx], device = r() < 0.78 ? 'mobile' : 'desktop', t0 = Math.floor(r() * 600);
        // Device tracking started on 2026-12-01 in the big case, so older visits have no device.
        const dev = big && day >= '2026-12-01' ? device : null;
        out.sessions.push([s, source, utm, ad ? ad.campaign_id : (utm === 'bonanza' ? 'growth_blueprint_47' : null), ad ? ad.adset_id : null, ad ? ad.ad_id : null, dev]);
        const ev = (min, name, step, extra = null) => out.events.push([at(day, t0 + min), s, name, step, extra, dev]);
        ev(0, 'page_view', 'blueprint');
        const adBoost = adIdx === 3 ? 1.6 : adIdx === 1 ? 0.15 : adIdx === 2 ? 0.55 : source === 'bonanza' ? 2.2 : 0.95;
        if (r() < 0.32) ev(1, 'video_play', 'blueprint', 'vsl');
        if (r() < 0.08 * adBoost) {
          ev(3, 'checkout_start', 'blueprint');
          if (r() < (big ? 0.55 : 0.5)) {
            const cus = `cus_${sid}`, name = NAMES[sid % NAMES.length], [city, region] = PLACES[sid % PLACES.length];
            const o = (min, product, cents, extra = {}) => out.orders.push({ id: `pi_${++oid}`, created_at: at(day, t0 + min), customer_id: cus, product, kind: 'initial',
              amount_cents: cents, refunded_cents: 0, subscription_id: null, session_id: s, utm_source: utm, utm_campaign: ad ? ad.campaign_id : (utm === 'bonanza' ? 'growth_blueprint_47' : null),
              utm_term: ad ? ad.adset_id : null, utm_content: ad ? ad.ad_id : null, source, first_name: name, city, region, ...extra });
            o(5, 'blueprint', 4700, r() < 0.04 ? { refunded_cents: 4700 } : {});
            const bumpBc = r() < 0.34, bumpSetup = r() < 0.03;
            const subscribe = (min) => { const id = `sub_${oid + 1}`; o(min, 'bcommerce', 100, { subscription_id: id });
              out.subscriptions.push({ id, created_at: at(day, t0 + min), status: r() < 0.06 ? 'canceled' : r() < 0.05 ? 'past_due' : 'active', price_cents: 100, canceled_at: null, customer_id: cus }); };
            if (bumpBc) subscribe(5.2);
            if (bumpSetup) o(5.3, 'setup', 29700);
            // Then the upsell pages (skipping anything already bought).
            let has = { bcommerce: bumpBc, setup: bumpSetup };
            if (!has.bcommerce) { ev(6, 'page_view', 'bcommerce'); if (r() < 0.12) { subscribe(7); has.bcommerce = true; } else ev(7, 'decline', 'bcommerce', 'bcommerce'); }
            if (has.bcommerce && !has.setup) { ev(8, 'page_view', 'setup'); if (r() < 0.06) { o(9, 'setup', 29700); has.setup = true; } else ev(9, 'decline', 'setup', 'setup'); }
            if (has.setup) { ev(10, 'page_view', 'design'); if (r() < 0.3) o(11, 'design', 19900); else ev(11, 'decline', 'design', 'design'); }
            ev(12, 'page_view', 'thank-you');
          }
        }
      }
    }
  }
  // A cancelled subscription gets a cancel date; monthly renewals for members older than 30 days.
  out.subscriptions.filter((s) => s.status === 'canceled').forEach((s) => { s.canceled_at = new Date(Date.parse(s.created_at) + 9 * 864e5).toISOString(); });
  out.subscriptions.filter((s) => s.status === 'active' && Date.parse(s.created_at) < Date.parse(`${until}T00:00:00Z`) - 30 * 864e5).forEach((s) => {
    const first = out.orders.find((o) => o.subscription_id === s.id);
    out.orders.push({ ...first, id: `in_${++oid}`, kind: 'renewal', created_at: new Date(Date.parse(s.created_at) + 30 * 864e5).toISOString() });
  });
  out.orders.sort((a, b) => (a.created_at < b.created_at ? -1 : 1));
  out.events.sort((a, b) => (a[0] < b[0] ? -1 : 1));
  out.meta.history = [
    { id: '900001', name: 'SLO | Blueprint 47 | Purchase', objective: 'OUTCOME_SALES', start: '2026-11-09T08:00:00Z', stop: null, status: 'ACTIVE', included: true, ...hist(out.meta.ads, '900001'), actions: { 'offsite_conversion.fb_pixel_purchase': big ? 61 : 1, landing_page_view: big ? 2400 : 30, link_click: big ? 2900 : 36 } },
    { id: '900002', name: 'SLO | Blueprint 47 | Retarget', objective: 'OUTCOME_SALES', start: '2026-11-09T08:00:00Z', stop: null, status: 'ACTIVE', included: true, ...hist(out.meta.ads, '900002'), actions: { 'offsite_conversion.fb_pixel_purchase': big ? 14 : 0 } },
    { id: '800001', name: 'Bonanza spring sale traffic', objective: 'OUTCOME_TRAFFIC', start: '2026-03-02T08:00:00Z', stop: '2026-04-15T07:00:00Z', status: 'PAUSED', included: false, spend: 1840.55, impressions: 212000, link_clicks: 3900, actions: { landing_page_view: 3100, link_click: 3900 } },
    { id: '800002', name: 'Seller webinar leads', objective: 'OUTCOME_LEADS', start: '2026-06-10T07:00:00Z', stop: '2026-07-01T07:00:00Z', status: 'PAUSED', included: false, spend: 960.2, impressions: 80400, link_clicks: 1210, actions: { lead: 88, landing_page_view: 990 } },
    { id: '800003', name: 'Brand awareness test', objective: 'OUTCOME_AWARENESS', start: '2026-08-01T07:00:00Z', stop: '2026-08-08T07:00:00Z', status: 'PAUSED', included: false, spend: 120, impressions: 61000, link_clicks: 140, actions: {} },
  ].filter((c) => big || c.id !== '900002');
  return out;
}
function hist(ads, id) {
  const rows = ads.filter((a) => a.campaign_id === id);
  return { spend: +rows.reduce((a, x) => a + x.spend, 0).toFixed(2), impressions: rows.reduce((a, x) => a + x.impressions, 0), link_clicks: rows.reduce((a, x) => a + x.link_clicks, 0) };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const dir = new URL('./fixtures/', import.meta.url).pathname;
  mkdirSync(dir, { recursive: true });
  for (const k of ['empty', 'few', 'big']) writeFileSync(`${dir}analysis-${k}.json`, JSON.stringify(build(k), null, 0) + '\n');
  console.log('wrote', dir);
}
