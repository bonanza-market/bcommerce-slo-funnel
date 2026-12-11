// Sample data for local screenshots only (DEMO=1 MOCK=1 node tests/dev-server.mjs).
// Shaped like the real funnel since launch; every name, email and phone here is made up.
const days = [];
for (let d = new Date('2026-11-18T00:00:00Z'); d <= new Date('2026-12-08T00:00:00Z'); d.setUTCDate(d.getUTCDate() + 1)) days.push(d.toISOString().slice(0, 10));
const visitors = [53, 28, 23, 14, 19, 20, 45, 46, 25, 18, 19, 24, 9, 20, 10, 5, 8, 9, 6, 12, 1];
const spend = [0, 9.8, 14.2, 17.5, 21.3, 18.9, 40.1, 41.7, 39.6, 30.2, 8.1, 4.4, 2.9, 0, 0, 0, 0, 0, 0, 0, 0];
const sales = { '2026-11-19': 4800, '2026-11-27': 4700, '2026-12-02': 4700, '2026-12-04': 4800 };

export function funnel() {
  return {
    steps: {
      blueprint: { visitors: 387, checkout_starts: 30, declines: 0, video_plays: 53 },
      bcommerce: { visitors: 4, checkout_starts: 0, declines: 2, video_plays: 1 },
      setup: { visitors: 2, checkout_starts: 0, declines: 2, video_plays: 0 },
      design: { visitors: 0, checkout_starts: 0, declines: 0, video_plays: 0 },
      'thank-you': { visitors: 4, checkout_starts: 0, declines: 0, video_plays: 0 },
      shopify: { visitors: 64, checkout_starts: 9, declines: 0, video_plays: 12 },
      'shopify-bcommerce': { visitors: 2, checkout_starts: 0, declines: 1, video_plays: 0 },
      'shopify-setup': { visitors: 3, checkout_starts: 0, declines: 2, video_plays: 0 },
      'shopify-setup-plan': { visitors: 2, checkout_starts: 0, declines: 1, video_plays: 0 },
      'shopify-design': { visitors: 3, checkout_starts: 0, declines: 2, video_plays: 0 },
      'shopify-refresh': { visitors: 2, checkout_starts: 0, declines: 1, video_plays: 0 },
    },
    shopify_products: {
      blueprint: { buyers: 3, initial_cents: 29100, renewal_cents: 0, refunded_cents: 0, refunds: 0 },
      mapping: { buyers: 1, initial_cents: 3700, renewal_cents: 0, refunded_cents: 0, refunds: 0 },
      bcommerce: { buyers: 2, initial_cents: 200, renewal_cents: 0, refunded_cents: 0, refunds: 0 },
      setup_plan: { buyers: 1, initial_cents: 9900, renewal_cents: 0, refunded_cents: 0, refunds: 0 },
      premium_design: { buyers: 1, initial_cents: 19700, renewal_cents: 0, refunded_cents: 0, refunds: 0 },
    },
    products: {
      blueprint: { buyers: 4, initial_cents: 18800, renewal_cents: 0, refunded_cents: 0, refunds: 0 },
      bcommerce: { buyers: 2, initial_cents: 200, renewal_cents: 0, refunded_cents: 0, refunds: 0 },
    },
    bookings: 0,
    daily: days.map((day, i) => ({ day, visitors: visitors[i], buyers: sales[day] ? 1 : 0, net_cents: sales[day] || 0 })),
    campaigns: [
      { campaign: '120257237990040583', visitors: 117, buyers: 0, bcommerce: 0, setup: 0, design: 0, net_cents: 0 },
      { campaign: 'growth_blueprint_47', visitors: 160, buyers: 4, bcommerce: 2, setup: 0, design: 0, net_cents: 19000 },
      { campaign: '(none)', visitors: 110, buyers: 0, bcommerce: 0, setup: 0, design: 0, net_cents: 0 },
    ],
    sources: [
      { source: 'bonanza', visitors: 167, checkout_starts: 20, buyers: 4, bcommerce: 2, setup: 0, design: 0, net_cents: 19000 },
      { source: 'meta', visitors: 140, checkout_starts: 3, buyers: 0, bcommerce: 0, setup: 0, design: 0, net_cents: 0 },
      { source: 'direct', visitors: 79, checkout_starts: 7, buyers: 0, bcommerce: 0, setup: 0, design: 0, net_cents: 0 },
      { source: 'email', visitors: 1, checkout_starts: 0, buyers: 0, bcommerce: 0, setup: 0, design: 0, net_cents: 0 },
    ],
    subscriptions: { active: 2, mrr_cents: 200, canceled_in_range: 0 },
  };
}

const ghl = (id, event, ok = true) => ({ id, event, ok, status: ok ? 200 : 500, at: '2026-12-04T16:05:00Z' });
export const people = [
  { id: 'cus_s1', created_at: '2026-12-07T03:23:00Z', name: 'Sample Seller', email: 'seller1@example.com', phone: '555-0101', source: 'bonanza', utm_source: 'bonanza', products: [], paid_cents: 0, ghl: [ghl('g1', 'checkout_started', false)], city: 'Austin', region: 'TX', country: 'US' },
  { id: 'cus_s2', created_at: '2026-12-04T16:04:00Z', name: 'Sample Buyer', email: 'buyer2@example.com', phone: '555-0102', source: 'bonanza', utm_source: 'bonanza', products: ['blueprint', 'bcommerce'], paid_cents: 4800, subscription: 'active', ghl: [ghl('g2', 'checkout_started'), ghl('g3', 'purchase')], city: 'Denver', region: 'CO', country: 'US' },
  { id: 'cus_s3', created_at: '2026-12-02T02:59:00Z', name: 'Sample Shop Owner', email: 'buyer3@example.com', phone: '555-0103', source: 'bonanza', utm_source: 'bonanza', products: ['blueprint'], paid_cents: 4700, ghl: [ghl('g4', 'checkout_started'), ghl('g5', 'purchase')], city: 'Tampa', region: 'FL', country: 'US' },
  { id: 'cus_s4', created_at: '2026-11-29T02:04:00Z', name: 'Sample Visitor', email: 'lead4@example.com', phone: null, source: 'meta', utm_source: 'fb', products: [], paid_cents: 0, ghl: [ghl('g6', 'checkout_started')], city: 'Columbus', region: 'OH', country: 'US' },
];

export const cc = {
  adsets: [
    { key: '120257237991830583', visitors: 82, checkout_starts: 1, buyers: 0, bcommerce: 0, setup: 0, design: 0, net_cents: 0 },
    { key: '120257343230300583', visitors: 15, checkout_starts: 0, buyers: 0, bcommerce: 0, setup: 0, design: 0, net_cents: 0 },
    { key: '120257343232030583', visitors: 8, checkout_starts: 1, buyers: 0, bcommerce: 0, setup: 0, design: 0, net_cents: 0 },
    { key: '120257343233260583', visitors: 12, checkout_starts: 0, buyers: 0, bcommerce: 0, setup: 0, design: 0, net_cents: 0 },
  ],
  ads: [],
  payment_errors: 6,
  subscriptions: { by_status: { active: 2 }, new_in_range: 2, canceled_in_range: 0, mrr_cents: 200,
    list: [{ name: 'Sample Buyer', email: 'buyer2@example.com', status: 'active', price_cents: 100, created_at: '2026-12-04T16:06:00Z', canceled_at: null },
           { name: 'Sample Early Buyer', email: 'buyer0@example.com', status: 'active', price_cents: 100, created_at: '2026-11-19T01:56:00Z', canceled_at: null }] },
  ghl: { sent: 12, failed: 1 },
};
cc.ads = cc.adsets.map((a, i) => ({ ...a, key: ['120257238513140583', '120257343231330583', '120257343233000583', '120257343233730583'][i] }));

const SETS = [
  ['120257237991830583', 'US | 25-65 | Advantage+ | Purchase', '120257238513140583', 217.83, 4198, 104, 73],
  ['120257343230300583', 'Test A | eCom platform users | US 25-65', '120257343231330583', 54.41, 464, 13, 12],
  ['120257343232030583', 'Test B | Marketplace sellers | US 25-65', '120257343233000583', 53.40, 459, 7, 6],
  ['120257343233260583', 'Test C | Business owners x eCommerce | US 25-65', '120257343233730583', 53.98, 503, 8, 8],
];
const CAMP = { campaign_id: '120257237990040583', campaign_name: 'Bcommerce SLO | $47 Blueprint | US | Purchase' };
export function insights(level, daily) {
  if (level === 'campaign' && daily) return days.map((d, i) => ({ ...CAMP, spend: String(spend[i]), date_start: d })).filter((r) => +r.spend > 0);
  if (level === 'campaign') return [{ ...CAMP, spend: '379.62', impressions: '5624', clicks: '184', ctr: '3.27', cpc: '2.06' }];
  return SETS.map(([id, name, adId, sp, imp, lc, lpv]) => ({ ...CAMP, adset_id: id, adset_name: name, ...(level === 'ad' ? { ad_id: adId, ad_name: 'ad 1 | ' + name.split(' | ')[0] } : {}),
    spend: String(sp), impressions: String(imp), inline_link_clicks: String(lc), actions: [{ action_type: 'landing_page_view', value: String(lpv) }] }));
}
export const adStatuses = SETS.map(([id, , adId]) => ({ id: adId, effective_status: 'ADSET_PAUSED', adset: { id, effective_status: 'PAUSED' }, campaign: { id: CAMP.campaign_id, effective_status: 'PAUSED' } }));
