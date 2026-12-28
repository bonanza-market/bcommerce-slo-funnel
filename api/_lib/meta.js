// Meta Conversions API. Same event_id as the browser Pixel, so Meta deduplicates the pair.
import { createHash } from 'node:crypto';
import { env, withTimeout } from './util.js';

const GRAPH = 'https://graph.facebook.com/v21.0';
const sha = (v) => createHash('sha256').update(v).digest('hex');
const norm = (v) => (v === undefined || v === null ? '' : String(v).trim().toLowerCase());
const h = (v) => (norm(v) ? sha(norm(v)) : undefined);
// Meta's normalisation rules: phone = digits incl. country code; city = letters only; state/country = 2 letters; zip = US 5 digits.
// Calling codes for countries likely to buy; a local number (leading 0, or 10-digit NANP) gets its code added.
const CALLING = { us: '1', ca: '1', pk: '92', in: '91', gb: '44', au: '61', nz: '64', ae: '971', sa: '966', qa: '974',
  de: '49', fr: '33', es: '34', it: '39', nl: '31', ie: '353', za: '27', ng: '234', ph: '63', mx: '52', br: '55' };
const phoneDigits = (v, country) => {
  const raw = String(v || '').trim();
  let d = raw.replace(/\D/g, '');
  if (!d) return undefined;
  if (raw.startsWith('+') || d.startsWith('00')) return d.replace(/^00/, '');
  const cc = CALLING[country || 'us'];
  if ((!country || cc === '1') && d.length === 10) return '1' + d;
  if (cc && cc !== '1' && d.startsWith('0')) return cc + d.replace(/^0+/, '');
  if (cc && cc !== '1' && !d.startsWith(cc) && d.length <= 10) return cc + d;
  return d;
};
const cityNorm = (v) => norm(v).replace(/[^a-z]/g, '') || undefined;
const regionNorm = (v) => { const r = norm(v).replace(/[^a-z]/g, ''); return r.length === 2 ? r : undefined; };
const zipNorm = (v, country) => { const z = norm(v).replace(/\s/g, ''); return !z ? undefined : (country === 'us' ? z.slice(0, 5) : z); };
const countryNorm = (v) => { const c = norm(v); return c.length === 2 ? c : undefined; };

// Geo from Vercel's edge headers (present on every request in production).
export function geoFromRequest(request) {
  const g = (k) => { const v = request?.headers?.get(k); try { return v ? decodeURIComponent(v) : null; } catch { return v; } };
  return { geo_city: g('x-vercel-ip-city'), geo_region: g('x-vercel-ip-country-region'),
    geo_zip: g('x-vercel-ip-postal-code'), geo_country: g('x-vercel-ip-country') };
}

// Every identifier we have, hashed the way Meta expects. Used by CAPI and (hashed) by the browser Pixel.
export function userData(c = {}) {
  const country = countryNorm(c.geo_country);
  const [fn, ...rest] = String(c.name || '').trim().split(/\s+/);
  const ph = phoneDigits(c.phone, country);
  const ids = [c.session_id, c.id].filter(Boolean).map((x) => sha(String(x)));
  return Object.fromEntries(Object.entries({
    em: h(c.email) && [h(c.email)],
    ph: ph && [sha(ph)],
    fn: fn ? [h(fn)] : undefined,
    ln: rest.length ? [h(rest.join(' '))] : undefined,
    ct: cityNorm(c.geo_city) && [sha(cityNorm(c.geo_city))],
    st: regionNorm(c.geo_region) && [sha(regionNorm(c.geo_region))],
    zp: zipNorm(c.geo_zip, country) && [sha(zipNorm(c.geo_zip, country))],
    country: country && [sha(country)],
    external_id: ids.length ? ids : undefined,
  }).filter(([, v]) => v !== undefined));
}

// Flat, hashed values for fbq('init', pixel, advancedMatching) on the pages after checkout.
export function pixelMatching(c = {}) {
  const u = userData(c);
  const out = {};
  for (const k of ['em', 'ph', 'fn', 'ln', 'ct', 'st', 'zp', 'country']) if (u[k]) out[k] = u[k][0];
  return out;
}

export async function sendCapi({ eventName, eventId, customer = {}, value, contentName, contentIds, sourceUrl, ip, userAgent, fbp, fbc, orderId, extra }) {
  const token = env('META_CAPI_TOKEN', { required: false });
  const pixel = env('META_PIXEL_ID', { required: false });
  if (!token || !pixel) return { skipped: true };
  const user_data = {
    ...userData(customer),
    client_ip_address: ip || customer.client_ip || undefined,
    client_user_agent: userAgent || customer.user_agent || undefined,
    fbc: fbc || customer.fbc || undefined,
    fbp: fbp || customer.fbp || undefined,
  };
  Object.keys(user_data).forEach((k) => user_data[k] === undefined && delete user_data[k]);
  const custom_data = { content_name: contentName, content_type: contentIds ? 'product' : undefined, content_ids: contentIds,
    ...(value !== undefined ? { currency: 'USD', value } : {}), order_id: orderId, ...(extra || {}) };
  Object.keys(custom_data).forEach((k) => custom_data[k] === undefined && delete custom_data[k]);
  const event = {
    event_name: eventName, event_time: Math.floor(Date.now() / 1000), event_id: eventId,
    action_source: 'website', event_source_url: sourceUrl || customer.landing_url || undefined, user_data, custom_data,
  };
  const body = { data: [event], access_token: token };
  const test = env('META_TEST_EVENT_CODE', { required: false });
  if (test) body.test_event_code = test;
  try {
    const res = await withTimeout(fetch(`${GRAPH}/${pixel}/events`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
    }));
    if (!res.ok) console.error('CAPI', eventName, res.status, (await res.text()).slice(0, 300));
    return { ok: res.ok };
  } catch (e) { console.error('CAPI failed', e.message); return { ok: false }; }
}

// Ad spend for the dashboard. Campaigns are included when their name contains META_CAMPAIGN_MATCH
// (case-insensitive), or every campaign in the account when it is unset.
export async function metaInsights(since, until) {
  const token = env('META_ADS_TOKEN', { required: false });
  const account = env('META_AD_ACCOUNT_ID', { required: false });
  if (!token || !account) return { error: 'Ad spend needs META_ADS_TOKEN (a token with ads_read) in Vercel', campaigns: [], adsets: [], ads: [], daily: [] };
  const match = (env('META_CAMPAIGN_MATCH', { required: false }) || '').toLowerCase();
  const q = (params) => {
    const u = new URL(`${GRAPH}/${account}/insights`);
    Object.entries({ ...params, access_token: token, time_range: JSON.stringify({ since, until }), limit: '500' })
      .forEach(([k, v]) => u.searchParams.set(k, v));
    return u;
  };
  const get = async (url) => {
    const rows = [];
    for (let next = url.toString(), guard = 0; next && guard < 10; guard++) {
      const res = await withTimeout(fetch(next), 10_000);
      const data = await res.json();
      if (data.error) throw new Error(data.error.message);
      rows.push(...data.data);
      next = data.paging?.next;
    }
    return rows;
  };
  try {
    const fields = 'campaign_id,campaign_name,spend,impressions,clicks,ctr,cpc';
    const deep = 'campaign_id,campaign_name,adset_id,adset_name,spend,impressions,inline_link_clicks,actions';
    const [camps, daily, adsets, ads, statuses] = await Promise.all([
      get(q({ level: 'campaign', fields })),
      get(q({ level: 'campaign', fields: 'campaign_id,campaign_name,spend', time_increment: '1' })),
      get(q({ level: 'adset', fields: deep })),
      get(q({ level: 'ad', fields: `${deep},ad_id,ad_name` })),
      adStatuses(account, token, get).catch(() => ({})),
    ]);
    const keep = (r) => !match || String(r.campaign_name).toLowerCase().includes(match);
    const byDay = {};
    daily.filter(keep).forEach((r) => { byDay[r.date_start] = (byDay[r.date_start] || 0) + Number(r.spend); });
    const lpv = (r) => Number((r.actions || []).find((a) => a.action_type === 'landing_page_view')?.value || 0);
    const row = (r) => ({ campaign_id: r.campaign_id, campaign_name: r.campaign_name, adset_id: r.adset_id, adset_name: r.adset_name,
      spend: Number(r.spend), impressions: Number(r.impressions), link_clicks: Number(r.inline_link_clicks || 0), landing_page_views: lpv(r) });
    return {
      match: match || null,
      campaigns: camps.map((r) => ({
        id: r.campaign_id, name: r.campaign_name, included: keep(r), spend: Number(r.spend),
        impressions: Number(r.impressions), clicks: Number(r.clicks), ctr: Number(r.ctr), cpc: Number(r.cpc || 0),
        status: statuses.campaigns?.[r.campaign_id] || null,
      })),
      adsets: adsets.filter(keep).map((r) => ({ ...row(r), id: r.adset_id, name: r.adset_name, status: statuses.adsets?.[r.adset_id] || null })),
      ads: ads.filter(keep).map((r) => ({ ...row(r), id: r.ad_id, name: r.ad_name, status: statuses.ads?.[r.ad_id] || null })),
      daily: Object.entries(byDay).map(([day, spend]) => ({ day, spend })),
    };
  } catch (e) { return { error: e.message, campaigns: [], adsets: [], ads: [], daily: [] }; }
}

// Current delivery status (ACTIVE, PAUSED, ...) of every ad, ad set and campaign in the account.
async function adStatuses(account, token, get) {
  const u = new URL(`${GRAPH}/${account}/ads`);
  u.searchParams.set('fields', 'id,effective_status,adset{id,effective_status},campaign{id,effective_status}');
  u.searchParams.set('limit', '500'); u.searchParams.set('access_token', token);
  const out = { ads: {}, adsets: {}, campaigns: {} };
  (await get(u)).forEach((a) => {
    out.ads[a.id] = a.effective_status;
    if (a.adset) out.adsets[a.adset.id] = a.adset.effective_status;
    if (a.campaign) out.campaigns[a.campaign.id] = a.campaign.effective_status;
  });
  return out;
}

// Raw Meta rows for the "More analysis" section (the page does the maths):
//  - ads: one row per ad per day for the funnel's campaigns (same META_CAMPAIGN_MATCH filter as above);
//  - history: every campaign with spend in the whole ad account, all time (reference only).
const RESULT_TYPES = ['offsite_conversion.fb_pixel_purchase', 'purchase', 'lead', 'offsite_conversion.fb_pixel_lead',
  'complete_registration', 'landing_page_view', 'link_click', 'post_engagement', 'video_view', 'onsite_conversion.messaging_conversation_started_7d'];
export async function metaRaw(since, until) {
  const token = env('META_ADS_TOKEN', { required: false });
  const account = env('META_AD_ACCOUNT_ID', { required: false });
  if (!token || !account) return { connected: false, ads: [], history: [] };
  const match = (env('META_CAMPAIGN_MATCH', { required: false }) || '').toLowerCase();
  const url = (path, params) => {
    const u = new URL(`${GRAPH}/${account}/${path}`);
    Object.entries({ ...params, access_token: token, limit: '500' }).forEach(([k, v]) => u.searchParams.set(k, v));
    return u.toString();
  };
  const get = async (first) => {
    const rows = [];
    for (let next = first, guard = 0; next && guard < 20; guard++) {
      const data = await (await withTimeout(fetch(next), 10_000)).json();
      if (data.error) throw new Error(data.error.message);
      rows.push(...data.data);
      next = data.paging?.next;
    }
    return rows;
  };
  const num = (v) => Number(v || 0);
  const act = (r, type) => num((r.actions || []).find((a) => a.action_type === type)?.value);
  const out = { connected: true, match: match || null, ads: [], history: [] };
  const [ads, hist, camps] = await Promise.allSettled([
    get(url('insights', { level: 'ad', time_increment: '1', time_range: JSON.stringify({ since, until }),
      fields: 'campaign_id,campaign_name,adset_id,ad_id,ad_name,spend,impressions,inline_link_clicks,actions' })),
    get(url('insights', { level: 'campaign', date_preset: 'maximum',
      fields: 'campaign_id,campaign_name,objective,spend,impressions,inline_link_clicks,actions' })),
    get(url('campaigns', { fields: 'id,start_time,stop_time,effective_status' })),
  ]);
  if (ads.status === 'fulfilled') {
    out.ads = ads.value.filter((r) => !match || String(r.campaign_name).toLowerCase().includes(match)).map((r) => ({
      day: r.date_start, campaign_id: r.campaign_id, campaign_name: r.campaign_name, adset_id: r.adset_id, ad_id: r.ad_id, ad_name: r.ad_name,
      spend: num(r.spend), impressions: num(r.impressions), link_clicks: num(r.inline_link_clicks), landing_page_views: act(r, 'landing_page_view') }));
  } else out.adsError = ads.reason.message;
  if (hist.status === 'fulfilled') {
    const times = {};
    if (camps.status === 'fulfilled') camps.value.forEach((c) => { times[c.id] = c; });
    out.history = hist.value.map((r) => ({
      id: r.campaign_id, name: r.campaign_name, objective: r.objective || null, spend: num(r.spend), impressions: num(r.impressions),
      link_clicks: num(r.inline_link_clicks), start: times[r.campaign_id]?.start_time || null, stop: times[r.campaign_id]?.stop_time || null,
      status: times[r.campaign_id]?.effective_status || null, included: !match || String(r.campaign_name).toLowerCase().includes(match),
      actions: Object.fromEntries((r.actions || []).filter((a) => RESULT_TYPES.includes(a.action_type)).map((a) => [a.action_type, num(a.value)])) }));
  } else out.historyError = hist.reason.message;
  return out;
}

// Names of one ad, its ad set and campaign (buyer journey panel). Null when Meta isn't connected or the id is unknown.
export async function adNames(adId) {
  const token = env('META_ADS_TOKEN', { required: false });
  if (!token || !/^\d{6,30}$/.test(String(adId || ''))) return null;
  try {
    const u = new URL(`${GRAPH}/${adId}`);
    u.searchParams.set('fields', 'name,adset{name},campaign{name}'); u.searchParams.set('access_token', token);
    const d = await (await withTimeout(fetch(u), 6_000)).json();
    if (d.error) return null;
    return { ad: d.name || null, adset: d.adset?.name || null, campaign: d.campaign?.name || null };
  } catch { return null; }
}

// Owner-clicked actions from the dashboard's Operator panel: pause or resume an ad / ad set,
// or change a campaign's daily budget by a percentage. Only objects inside campaigns that match
// META_ACTION_MATCH (default "$1 front end") can be touched. Needs a token with ads_management.
export async function metaAction({ id, action, percent }) {
  const token = env('META_ADS_TOKEN', { required: false });
  if (!token) throw new Error('META_ADS_TOKEN is not set');
  const match = (env('META_ACTION_MATCH', { required: false }) || '$1 front end').toLowerCase();
  const call = async (path, params, method = 'GET') => {
    const u = new URL(`${GRAPH}/${path}`);
    const body = new URLSearchParams({ ...params, access_token: token });
    const res = await withTimeout(method === 'GET' ? fetch(`${u}?${body}`) : fetch(u.toString(), { method, body: body.toString(), headers: { "content-type": "application/x-www-form-urlencoded" } }), 10_000);
    const data = await res.json();
    if (data.error) throw new Error(data.error.message);
    return data;
  };
  const obj = await call(id, { fields: 'id,name,effective_status,daily_budget,campaign{name,daily_budget}' });
  const campaignName = obj.campaign?.name || obj.name || '';
  if (!campaignName.toLowerCase().includes(match)) throw new Error('That object is not in a "' + match + '" campaign');
  if (action === 'pause' || action === 'resume') {
    await call(id, { status: action === 'pause' ? 'PAUSED' : 'ACTIVE' }, 'POST');
    return { id, name: obj.name, change: (action === 'pause' ? 'Paused ' : 'Turned on ') + obj.name, before: obj.effective_status };
  }
  if (action === 'budget') {
    const p = Number(percent);
    if (!(p >= -50 && p <= 30 && p !== 0)) throw new Error('Budget change must be between -50% and +30%');
    if (obj.campaign) throw new Error('Budgets are changed on the campaign');
    const cur = Number(obj.daily_budget || 0);
    if (!cur) throw new Error('This campaign has no daily budget to change');
    const next = Math.round(cur * (1 + p / 100) / 100) * 100;
    await call(id, { daily_budget: String(next) }, 'POST');
    return { id, name: obj.name, change: `Daily budget ${obj.name}: $${cur / 100} → $${next / 100}`, before: cur, after: next };
  }
  throw new Error('Unknown action');
}
