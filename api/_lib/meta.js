// Meta Conversions API. Same event_id as the browser Pixel, so Meta deduplicates the pair.
import { createHash } from 'node:crypto';
import { env, withTimeout } from './util.js';

const GRAPH = 'https://graph.facebook.com/v21.0';
const h = (v) => (v ? createHash('sha256').update(String(v).trim().toLowerCase()).digest('hex') : undefined);
const digits = (v) => (v ? String(v).replace(/\D/g, '') : undefined);

export async function sendCapi({ eventName, eventId, customer = {}, value, contentName, sourceUrl, ip, userAgent }) {
  const token = env('META_CAPI_TOKEN', { required: false });
  const pixel = env('META_PIXEL_ID', { required: false });
  if (!token || !pixel) return { skipped: true };
  const [fn, ...rest] = String(customer.name || '').trim().split(/\s+/);
  const user_data = Object.fromEntries(Object.entries({
    em: h(customer.email) && [h(customer.email)],
    ph: digits(customer.phone) && [h(digits(customer.phone))],
    fn: fn ? [h(fn)] : undefined,
    ln: rest.length ? [h(rest.join(' '))] : undefined,
    external_id: customer.id ? [h(customer.id)] : undefined,
    client_ip_address: ip || customer.client_ip || undefined,
    client_user_agent: userAgent || customer.user_agent || undefined,
    fbc: customer.fbc || undefined,
    fbp: customer.fbp || undefined,
  }).filter(([, v]) => v !== undefined));
  const event = {
    event_name: eventName, event_time: Math.floor(Date.now() / 1000), event_id: eventId,
    action_source: 'website', event_source_url: sourceUrl || customer.landing_url || undefined, user_data,
    custom_data: value !== undefined ? { currency: 'USD', value, content_name: contentName } : { content_name: contentName },
  };
  const body = { data: [event], access_token: token };
  const test = env('META_TEST_EVENT_CODE', { required: false });
  if (test) body.test_event_code = test;
  try {
    const res = await withTimeout(fetch(`${GRAPH}/${pixel}/events`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
    }));
    if (!res.ok) console.error('CAPI', res.status, (await res.text()).slice(0, 300));
    return { ok: res.ok };
  } catch (e) { console.error('CAPI failed', e.message); return { ok: false }; }
}

// Ad spend for the dashboard. Campaigns are included when their name contains META_CAMPAIGN_MATCH
// (case-insensitive), or every campaign in the account when it is unset.
export async function metaInsights(since, until) {
  const token = env('META_CAPI_TOKEN', { required: false });
  const account = env('META_AD_ACCOUNT_ID', { required: false });
  if (!token || !account) return { error: 'Meta is not configured', campaigns: [], daily: [] };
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
    const [camps, daily] = await Promise.all([
      get(q({ level: 'campaign', fields })),
      get(q({ level: 'campaign', fields: 'campaign_id,campaign_name,spend', time_increment: '1' })),
    ]);
    const keep = (r) => !match || String(r.campaign_name).toLowerCase().includes(match);
    const byDay = {};
    daily.filter(keep).forEach((r) => { byDay[r.date_start] = (byDay[r.date_start] || 0) + Number(r.spend); });
    return {
      match: match || null,
      campaigns: camps.map((r) => ({
        id: r.campaign_id, name: r.campaign_name, included: keep(r), spend: Number(r.spend),
        impressions: Number(r.impressions), clicks: Number(r.clicks), ctr: Number(r.ctr), cpc: Number(r.cpc || 0),
      })),
      daily: Object.entries(byDay).map(([day, spend]) => ({ day, spend })),
    };
  } catch (e) { return { error: e.message, campaigns: [], daily: [] }; }
}
