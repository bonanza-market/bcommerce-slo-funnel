/* "More analysis" section of the Command Center.
 * Raw rows come from /api/admin/raw (password protected). ALL maths is in metrics() below; the render
 * functions only format what metrics() returns. Prices and offer names live in CONFIG only, so the section
 * works for another offer ladder by editing CONFIG. Visible text never uses long dashes. */
(function () {
  'use strict';

  // ---------------------------------------------------------------- config
  var CONFIG = {
    tz: 'America/Los_Angeles',
    startDate: '2026-11-18',
    fee: { pct: 0.029, fixed: 0.30 },        // estimated Stripe fee; real fees are not stored, so every fee is marked *
    sameChargeBumps: false,                  // our bumps are charged as their own payments right after the front end
    front: { key: 'blueprint', name: 'Growth Blueprint', short: 'Blueprint', price: 47, page: 'blueprint' },
    // Add-ons. A product can be both a checkout bump and an upsell page; a bump buyer skips that page.
    // An add-on order counts as "upsell" when the buyer saw that upsell page before paying, otherwise "bump".
    bumps: [
      { key: 'bcommerce', name: 'bCommerce $1 a month (bump)', short: 'bCommerce bump', price: 1, bench: [0.30, 0.15] },
      { key: 'setup', name: 'Store setup $297 (bump)', short: 'Setup bump', price: 297, bench: [0.15, 0.08] }
    ],
    upsells: [
      { key: 'bcommerce', page: 'bcommerce', name: 'bCommerce $1 a month (upsell page)', short: 'bCommerce', price: 1, bench: [0.15, 0.08] },
      { key: 'setup', page: 'setup', name: 'Store setup $297 (upsell page)', short: 'Setup', price: 297, bench: [0.08, 0.04] },
      { key: 'design', page: 'design', name: 'Custom design $199 (upsell page)', short: 'Design', price: 199, bench: [0.08, 0.04] }
    ],
    // Subscription: no free trial. $1 a month for 12 months, then the full price.
    sub: { key: 'bcommerce', name: 'bCommerce', introPrice: 1, introMonths: 12, price: 39.99, trialDays: 0, page: null },
    thanksPage: 'thank-you',
    planDefaults: { budget: 50, cpc: 1.00, load: 0.80, front: 0.03, addon: [0.25, 0.10, 0.05], refund: 0.03, stay: 0.50, trial: 0.15, paying: 0.50 }
  };
  var MIN_N = 30;
  // [target, still ok]. Starting points for cold Meta traffic, not laws.
  var BENCH = { ctr: [0.015, 0.009], load: [0.80, 0.60], checkout: [0.10, 0.06], pay: [0.50, 0.35], front: [0.04, 0.02],
    trial: [0.20, 0.10], trialPay: [0.50, 0.30], refunds: [0.05, 0.10] };
  var ADVICE = {
    ctr: 'New hook in the first 3 seconds of the ad, and a thumbnail that shows the result, not the product.',
    load: 'Make the page load faster on phones (smaller images, fewer scripts) and check the ad link is correct.',
    checkout: 'Make the headline match the ad, and put the buy button on the first phone screen.',
    pay: 'Ask for email first, turn on Apple Pay and Google Pay, and send the abandoned checkout follow up.',
    front: 'Work on the two steps above: opening checkout and paying.',
    bump: 'Say in one line what they get today and why it is a gift; show the box right above the pay button.',
    upsell: 'First screen: what they get today and the price, in plain words. One button, no scrolling to find it.',
    trial: 'Show the result of the subscription and that they can cancel any time.',
    trialPay: 'Send a "here is what you did this week" email before the trial ends.',
    refunds: 'Read the refund reasons; fix the promise on the page that does not match what they got.'
  };
  var META_SOURCES = ['fb', 'ig', 'an', 'msg', 'th', 'facebook', 'instagram', 'meta', 'threads', 'messenger'];
  var RESULT_BY_OBJECTIVE = {
    OUTCOME_SALES: [['offsite_conversion.fb_pixel_purchase', 'purchases'], ['purchase', 'purchases']], CONVERSIONS: [['offsite_conversion.fb_pixel_purchase', 'purchases'], ['purchase', 'purchases']],
    OUTCOME_LEADS: [['lead', 'leads'], ['offsite_conversion.fb_pixel_lead', 'leads'], ['complete_registration', 'sign ups']], LEAD_GENERATION: [['lead', 'leads']],
    OUTCOME_TRAFFIC: [['landing_page_view', 'page views'], ['link_click', 'link clicks']], LINK_CLICKS: [['link_click', 'link clicks']],
    OUTCOME_ENGAGEMENT: [['post_engagement', 'engagements'], ['onsite_conversion.messaging_conversation_started_7d', 'chats']], POST_ENGAGEMENT: [['post_engagement', 'engagements']],
    VIDEO_VIEWS: [['video_view', 'video views']], OUTCOME_AWARENESS: []
  };

  // ---------------------------------------------------------------- small helpers
  var dayCache = {};
  var dayFmt = new Intl.DateTimeFormat('en-CA', { timeZone: CONFIG.tz });
  function dayOf(ts) { var k = String(ts).slice(0, 19); return dayCache[k] || (dayCache[k] = dayFmt.format(new Date(ts))); }
  function addDays(d, n) { var x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); }
  function nDays(a, b) { return Math.round((new Date(b + 'T00:00:00Z') - new Date(a + 'T00:00:00Z')) / 864e5) + 1; }
  function div(a, b) { return b > 0 ? a / b : NaN; }
  function fee(amount) { return amount > 0 ? amount * CONFIG.fee.pct + CONFIG.fee.fixed : 0; }
  function netOf(price) { return price - fee(price); }
  function sum(arr, f) { return arr.reduce(function (a, x, i) { return a + (f ? f(x, i) : x); }, 0); }
  function count(set) { return set ? set.size : 0; }
  function inSet(map, k) { return map[k] || (map[k] = new Set()); }
  function judge(n, base, rate, bench, lowerBetter) {
    if (!base) return 'none';
    if (base < MIN_N) return 'few';
    if (lowerBetter) return rate <= bench[0] ? 'good' : rate <= bench[1] ? 'watch' : 'leak';
    return rate >= bench[0] ? 'good' : rate >= bench[1] ? 'watch' : 'leak';
  }

  // ---------------------------------------------------------------- the maths
  // raw: response of /api/admin/raw. source: dashboard traffic filter ('all', 'meta', 'bonanza', ...).
  function metrics(raw, source, cfg) {
    cfg = cfg || CONFIG;
    source = source || 'all';
    var paid = source === 'all' || source === 'meta';
    var since = raw.since, until = raw.until, priorSince = raw.priorSince, days = nDays(since, until);
    var addonKeys = [];
    cfg.bumps.concat(cfg.upsells).forEach(function (o) { if (addonKeys.indexOf(o.key) < 0) addonKeys.push(o.key); });
    var upsellPage = {}; cfg.upsells.forEach(function (u) { upsellPage[u.key] = u.page; });
    var isBump = {}; cfg.bumps.forEach(function (b) { isBump[b.key] = true; });

    // Visitors: one row per person (browser), with the first page's tags and device.
    var sess = {};
    (raw.sessions || []).forEach(function (s) { sess[s[0]] = { source: s[1] || 'direct', utmSource: s[2] || '', campaign: s[3] || '', adset: s[4] || '', ad: s[5] || '', device: s[6] || null }; });
    var keepSession = function (id) { return source === 'all' || (sess[id] && sess[id].source === source); };
    var keepOrder = function (o) { return source === 'all' || (o.source || 'direct') === source; };

    var tracked = {};                  // event names ever seen in the rows (else "not tracked yet")
    var firstSeen = {};                // session -> step -> first time that page was opened (for bump vs upsell)
    var evs = (raw.events || []).map(function (e) {
      tracked[e[2]] = true;
      if (e[2] === 'page_view') { var f = firstSeen[e[1]] || (firstSeen[e[1]] = {}); if (!f[e[3]]) f[e[3]] = e[0]; }
      return { t: e[0], day: dayOf(e[0]), session: e[1], name: e[2], step: e[3], extra: e[4], device: e[5] || (sess[e[1]] && sess[e[1]].device) || null };
    }).filter(function (e) { return keepSession(e.session); });

    var orders = (raw.orders || []).filter(keepOrder).map(function (o) {
      var amount = o.amount_cents / 100, refunded = (o.refunded_cents || 0) / 100, f = fee(amount);
      var slot = o.product === cfg.front.key ? 'front' : null;
      if (o.kind === 'renewal') slot = 'renewal';
      else if (!slot) {
        var page = upsellPage[o.product], seen = page && firstSeen[o.session_id] && firstSeen[o.session_id][page];
        slot = seen && seen <= o.created_at ? 'upsell:' + o.product : isBump[o.product] ? 'bump:' + o.product : 'upsell:' + o.product;
      }
      return { id: o.id, t: o.created_at, day: dayOf(o.created_at), product: o.product, kind: o.kind, slot: slot, amount: amount, refunded: refunded,
        fee: f, net: amount - refunded - f, customer: o.customer_id, session: o.session_id, utmSource: o.utm_source || '',
        campaign: o.utm_campaign || '', adset: o.utm_term || '', ad: o.utm_content || '', firstName: o.first_name || '', city: o.city || '', region: o.region || '' };
    });
    var ads = paid ? (raw.meta && raw.meta.ads) || [] : [];

    // One window of days [a, b]: every count the panels need.
    function windowStats(a, b) {
      var inW = function (x) { return x.day >= a && x.day <= b; };
      var E = evs.filter(inW), O = orders.filter(inW), A = ads.filter(function (r) { return r.day >= a && r.day <= b; });
      var by = {};                                   // "name:step" -> Set of sessions
      var dev = {};                                  // "name:step" -> {mobile:Set, desktop:Set}
      var people = new Set();
      E.forEach(function (e) {
        people.add(e.session);
        var k = e.name + ':' + e.step; inSet(by, k).add(e.session);
        if (e.device) { var d = dev[k] || (dev[k] = { mobile: new Set(), desktop: new Set() }); (d[e.device] || d.desktop).add(e.session); }
      });
      var front = O.filter(function (o) { return o.slot === 'front'; });
      var newOrders = O.filter(function (o) { return o.slot !== 'renewal'; });
      var renewals = O.filter(function (o) { return o.slot === 'renewal'; });
      var slots = {};
      O.forEach(function (o) { var s = slots[o.slot] || (slots[o.slot] = { n: 0, gross: 0, net: 0, refunded: 0 }); s.n++; s.gross += o.amount; s.net += o.net; s.refunded += o.refunded; });
      var spend = sum(A, function (r) { return r.spend; });
      var frontVisitors = by['page_view:' + cfg.front.page] || new Set();
      var metaVisitors = 0; frontVisitors.forEach(function (s) { if (sess[s] && sess[s].source === 'meta') metaVisitors++; });
      var buyers = front.length, newNet = sum(newOrders, function (o) { return o.net; });
      return {
        a: a, b: b, by: by, dev: dev, people: people.size, orders: O, front: front, slots: slots,
        buyers: buyers, gross: sum(O, function (o) { return o.amount; }), refunded: sum(O, function (o) { return o.refunded; }),
        fees: sum(O, function (o) { return o.fee; }), newNet: newNet, renewalNet: sum(renewals, function (o) { return o.net; }),
        spend: spend, impressions: sum(A, function (r) { return r.impressions; }), clicks: sum(A, function (r) { return r.link_clicks; }),
        lpv: sum(A, function (r) { return r.landing_page_views; }), frontVisitors: frontVisitors.size, metaVisitors: metaVisitors,
        checkouts: count(by['checkout_start:' + cfg.front.page]),
        pageViews: function (step) { return count(by['page_view:' + step]); }
      };
    }
    var cur = windowStats(since, until), prior = windowStats(priorSince, addDays(since, -1));
    var slotN = function (w, s) { return (w.slots[s] && w.slots[s].n) || 0; };

    // Money per buyer. Before any buyers, break-even uses the "still ok" take rates.
    var frontNet = netOf(cfg.front.price);
    var addonNet = function (o) { return cfg.sameChargeBumps && isBump[o.key] ? o.price * (1 - cfg.fee.pct) : netOf(o.price); };
    var netPerBuyer = cur.buyers ? cur.newNet / cur.buyers : NaN;
    var breakEven = cur.buyers ? netPerBuyer
      : frontNet + sum(cfg.bumps, function (b) { return b.bench[1] * addonNet(b); }) + sum(cfg.upsells, function (u) { return u.bench[1] * addonNet(u); });
    var epv = cur.frontVisitors ? cur.newNet / cur.frontVisitors : NaN;
    var liquidation = div(cur.newNet, cur.spend), roas = div(cur.newNet + cur.renewalNet, cur.spend);

    // ---- 1. unique visitors by page
    var V = function (k, label, opt) {
      var set = cur.by[k], d = cur.dev[k], name = k.split(':')[0];
      return { key: k, label: label, n: count(set), mobile: d ? d.mobile.size : 0, desktop: d ? d.desktop.size : 0,
        share: div(count(set), cur.frontVisitors), tracked: !!tracked[name] || !!(opt && opt.always), hidden: opt && opt.hidden };
    };
    var fp = cfg.front.page;
    var visitorsRows = [
      V('page_view:' + fp, 'Front page (' + cfg.front.short + ')', { always: true }),
      V('video_play:' + fp, 'Chose to watch the video'),
      V('video_sound:' + fp, 'Tapped "Tap for sound"'),
      V('video_25:' + fp, 'Watched 25%'), V('video_50:' + fp, 'Watched 50%'), V('video_75:' + fp, 'Watched 75%'), V('video_95:' + fp, 'Watched to the end'),
      V('checkout_start:' + fp, 'Opened checkout', { always: true })
    ].concat(cfg.upsells.map(function (u, i) { return V('page_view:' + u.page, 'Upsell ' + (i + 1) + ' page (' + u.short + ')', { always: true }); }))
      .concat(cfg.sub.page ? [V('page_view:' + cfg.sub.page, 'Subscription page', { always: true })] : [])
      .concat([V('page_view:' + cfg.thanksPage, 'Thank you page', { always: true })]);
    var deviceKnown = sum(visitorsRows, function (r) { return r.mobile + r.desktop; }) > 0;

    // ---- 2. funnel steps
    var steps = [];
    var add = function (id, label, baseLabel, n, base, bench, value, opt) {
      var rate = div(n, base);
      steps.push({ id: id, label: label, baseLabel: baseLabel, n: n, base: base, rate: rate, bench: bench, value: value,
        status: judge(n, base, rate, bench, opt && opt.lowerBetter), lowerBetter: !!(opt && opt.lowerBetter), extra: opt && opt.extra,
        advice: (opt && opt.advice) || ADVICE[id], money: opt && opt.money });
    };
    var payRate = div(cur.buyers, cur.checkouts), loadRate = div(cur.metaVisitors, cur.clicks);
    if (paid) {
      add('ctr', 'Ad link click through', 'of impressions', cur.clicks, cur.impressions, BENCH.ctr, (isFinite(loadRate) ? loadRate : BENCH.load[1]) * (epv || 0));
      add('load', 'Click to page loaded', 'tagged Meta visitors of link clicks', cur.metaVisitors, cur.clicks, BENCH.load, epv || 0,
        { extra: 'Meta counted ' + cur.lpv.toLocaleString('en-US') + ' landing page views' });
    }
    add('checkout', 'Front page opened checkout', 'of front page visitors', cur.checkouts, cur.frontVisitors, BENCH.checkout,
      (cur.checkouts >= MIN_N && isFinite(payRate) ? payRate : BENCH.pay[1]) * breakEven);
    add('pay', 'Checkout paid', 'of people who opened checkout', cur.buyers, cur.checkouts, BENCH.pay, breakEven);
    add('front', 'Front page overall', 'buyers of front page visitors', cur.buyers, cur.frontVisitors, BENCH.front, 0);
    cfg.bumps.forEach(function (b, i) {
      add('bump' + i, 'Bump ' + (i + 1) + ': ' + b.short.replace(' bump', ''), 'of ' + cfg.front.short + ' buyers', slotN(cur, 'bump:' + b.key), cur.buyers, b.bench, addonNet(b), { advice: ADVICE.bump });
    });
    cfg.upsells.forEach(function (u, i) {
      add('upsell' + i, 'Upsell ' + (i + 1) + ': ' + u.short, 'of page views', slotN(cur, 'upsell:' + u.key), cur.pageViews(u.page), u.bench, addonNet(u), { advice: ADVICE.upsell });
    });
    var subs = (raw.subscriptions || []).filter(function (s) {
      if (source === 'all') return true;
      return (raw.orders || []).some(function (o) { return o.subscription_id === s.id && keepOrder(o); });
    });
    var trialEnded = [], trialPaying = 0;
    if (cfg.sub.trialDays > 0) {
      var trials = subs.filter(function (s) { var d = dayOf(s.created_at); return d >= since && d <= until; });
      var trialBase = cfg.sub.page ? cur.pageViews(cfg.sub.page) : cur.buyers;
      add('trial', 'Subscription trial', 'of page views', trials.length, trialBase, BENCH.trial, 0);
      trialEnded = subs.filter(function (s) { return new Date(s.created_at).getTime() + cfg.sub.trialDays * 864e5 < Date.now(); });
      trialPaying = trialEnded.filter(function (s) { return s.status === 'active' || s.status === 'past_due'; }).length;
      add('trialPay', 'Trial to paying', 'of trials that have ended', trialPaying, trialEnded.length, BENCH.trialPay, 0);
    }
    add('refunds', 'Refunds', 'money refunded of gross', cur.refunded, cur.gross, BENCH.refunds, 0, { lowerBetter: true, money: true });
    // Refunds are judged on buyers, not dollars, for the "too few" rule.
    var rf = steps[steps.length - 1]; if (cur.buyers < MIN_N && rf.base) rf.status = 'few';

    // ---- 3. fix first
    var fixes = [];
    var subMonthNet = netOf(cfg.sub.introPrice || cfg.sub.price);
    steps.forEach(function (s) {
      if (s.base < MIN_N || s.status === 'good' || !isFinite(s.rate)) return;
      if (s.id === 'refunds') {
        if (cur.buyers < 10) return;
        var over = cur.refunded - s.bench[0] * cur.gross;
        if (over > 0) fixes.push({ step: s, gain: over });
        return;
      }
      var value = s.value;
      if (s.id === 'trial') value = (trialEnded.length >= 5 ? div(trialPaying, trialEnded.length) : 0.5) * subMonthNet;
      if (s.id === 'trialPay') { if (trialEnded.length < MIN_N) return; value = subMonthNet; }
      var gain = s.base * (s.bench[0] - s.rate) * value;
      if (gain > 0) fixes.push({ step: s, gain: gain });
    });
    fixes.sort(function (x, y) { return y.gain - x.gain; });
    var judgeable = steps.some(function (s) { return s.base >= MIN_N; });

    // ---- 4. rolling 7 day liquidation (prior window supplies the first 6 days)
    var netByDay = {}, spendByDay = {};
    orders.forEach(function (o) { if (o.slot !== 'renewal') netByDay[o.day] = (netByDay[o.day] || 0) + o.net; });
    ads.forEach(function (r) { spendByDay[r.day] = (spendByDay[r.day] || 0) + r.spend; });
    var rolling = [];
    for (var d = since; d <= until; d = addDays(d, 1)) {
      var n7 = 0, s7 = 0;
      for (var k = 0; k < 7; k++) { var dd = addDays(d, -k); n7 += netByDay[dd] || 0; s7 += spendByDay[dd] || 0; }
      rolling.push({ day: d, net: n7, spend: s7, liq: s7 > 0 ? n7 / s7 : null });
    }

    // ---- 5. traffic cost
    var cost = {
      cpm: div(cur.spend, cur.impressions) * 1000, impressions: cur.impressions, ctr: div(cur.clicks, cur.impressions),
      cpc: div(cur.spend, cur.clicks), clicks: cur.clicks, maxCpc: div(cur.newNet, cur.clicks),
      perLoad: cur.lpv ? cur.spend / cur.lpv : div(cur.spend, cur.metaVisitors), loadBase: cur.lpv ? 'landing page views' : 'tagged visitors'
    };

    // ---- 6. subscription (counts of today use every subscription; started and cancelled use the range)
    var started = function (w) { return subs.filter(function (s) { var d = dayOf(s.created_at); return d >= w.a && d <= w.b; }).length; };
    var subBase = function (w) { return cfg.sub.page ? w.pageViews(cfg.sub.page) : w.buyers; };
    var active = subs.filter(function (s) { return s.status === 'active' || s.status === 'trialing' || s.status === 'past_due'; });
    var subscription = {
      started: started(cur), startedPrior: started(prior), take: div(started(cur), subBase(cur)), takePrior: div(started(prior), subBase(prior)),
      inTrial: subs.filter(function (s) { return s.status === 'trialing'; }).length,
      paying: subs.filter(function (s) { return s.status === 'active'; }).length,
      pastDue: subs.filter(function (s) { return s.status === 'past_due'; }).length,
      mrr: sum(active.filter(function (s) { return s.status !== 'trialing'; }), function (s) { return (s.price_cents || 0) / 100; }),
      mrrAfterIntro: active.length * cfg.sub.price,
      renewals: (cur.slots.renewal && cur.slots.renewal.n) || 0, renewalNet: cur.renewalNet,
      cancelled: subs.filter(function (s) { if (!s.canceled_at) return false; var d = dayOf(s.canceled_at); return d >= since && d <= until; }).length,
      trialPay: div(trialPaying, trialEnded.length), trialEnded: trialEnded.length
    };

    // ---- 7. ads: one row per campaign and ad, joined on the ad id in the link (utm_content)
    var adRows = {};
    ads.filter(function (r) { return r.day >= since && r.day <= until; }).forEach(function (r) {
      var x = adRows[r.ad_id] || (adRows[r.ad_id] = { id: r.ad_id, campaign: r.campaign_name, ad: r.ad_name, spend: 0, impressions: 0, clicks: 0, visitors: new Set(), buyers: 0, net: 0 });
      x.spend += r.spend; x.impressions += r.impressions; x.clicks += r.link_clicks;
    });
    var untagged = { id: null, campaign: 'Not from a tagged ad', ad: '', spend: 0, impressions: 0, clicks: 0, visitors: new Set(), buyers: 0, net: 0 };
    (cur.by['page_view:' + fp] || new Set()).forEach(function (s) { var a = sess[s] && sess[s].ad; (adRows[a] || untagged).visitors.add(s); });
    cur.orders.forEach(function (o) {
      if (o.slot === 'renewal') return;
      var row = adRows[o.ad] || untagged;
      row.net += o.net; if (o.slot === 'front') row.buyers++;
    });
    var ORDER = { Scale: 0, Keep: 1, 'Free sales': 2, Watch: 3, 'Too early': 4, Kill: 5, 'No spend': 6 };
    var be = breakEven;
    var adList = Object.keys(adRows).map(function (k) { return adRows[k]; }).concat(untagged.visitors.size || untagged.buyers ? [untagged] : []).map(function (r) {
      var liq = div(r.net, r.spend), dec, why;
      if (!r.spend) { dec = r.buyers ? 'Free sales' : 'No spend'; why = r.buyers ? 'Buyers without ad spend.' : ''; }
      else if (!r.buyers) {
        if (r.spend >= 2 * be) { dec = 'Kill'; why = fmt$(r.spend) + ' spent, no buyers (kill at 2 x break even, ' + fmt$(2 * be) + ').'; }
        else if (r.spend >= be) { dec = 'Watch'; why = 'No buyers yet; kill at 2 x break even (' + fmt$(2 * be) + ').'; }
        else { dec = 'Too early'; why = 'Needs ' + fmt$(be - r.spend) + ' more spend before judging.'; }
      } else if (liq >= 1 && r.buyers >= 3) { dec = 'Scale'; why = 'Pays for itself; raise budget about 20% every 2 to 3 days.'; }
      else if (liq >= 1) { dec = 'Keep'; why = 'Pays for itself; scale at 3 buyers.'; }
      else if (liq < 0.7 && r.spend >= 3 * be) { dec = 'Kill'; why = 'Liquidation ' + fmtX(liq) + ' after ' + fmt$(r.spend) + '.'; }
      else { dec = 'Watch'; why = 'Cost per buyer ' + fmt$(r.spend / r.buyers) + ' vs break even ' + fmt$(be) + '.'; }
      return { id: r.id, campaign: r.campaign, ad: r.ad, spend: r.spend, ctr: div(r.clicks, r.impressions), cpc: div(r.spend, r.clicks),
        visitors: r.visitors.size, buyers: r.buyers, conv: div(r.buyers, r.visitors.size), cpb: div(r.spend, r.buyers), net: r.net, liq: liq, decision: dec, why: why };
    }).sort(function (x, y) { return ORDER[x.decision] - ORDER[y.decision] || y.spend - x.spend; });

    // ---- 8. offer mix + traffic sources
    var mix = [{ slot: 'front', name: cfg.front.name, base: cur.frontVisitors }]
      .concat(cfg.bumps.map(function (b) { return { slot: 'bump:' + b.key, name: b.name, base: cur.buyers }; }))
      .concat(cfg.upsells.map(function (u) { return { slot: 'upsell:' + u.key, name: u.name, base: cur.pageViews(u.page) }; }))
      .concat([{ slot: 'renewal', name: cfg.sub.name + ' monthly renewals', base: 0 }])
      .map(function (x) { var s = cur.slots[x.slot] || { n: 0, net: 0 }; return { name: x.name, slot: x.slot, sold: s.n, net: s.net, take: div(s.n, x.base) }; });
    var addOnNet = sum(mix.filter(function (x) { return x.slot !== 'front' && x.slot !== 'renewal'; }), function (x) { return x.net; });
    var srcName = function (u) { u = String(u || '').toLowerCase(); return !u ? 'Untagged / direct' : META_SOURCES.indexOf(u) >= 0 ? 'Meta (facebook)' : u; };
    var src = {};
    (cur.by['page_view:' + fp] || new Set()).forEach(function (s) { var k = srcName(sess[s] && sess[s].utmSource); (src[k] || (src[k] = { name: k, visitors: 0, buyers: 0, net: 0 })).visitors++; });
    cur.orders.forEach(function (o) { if (o.slot === 'renewal') return; var k = srcName(o.utmSource); var x = src[k] || (src[k] = { name: k, visitors: 0, buyers: 0, net: 0 }); x.net += o.net; if (o.slot === 'front') x.buyers++; });
    var sources = Object.keys(src).map(function (k) { var x = src[k]; x.conv = div(x.buyers, x.visitors); x.npv = div(x.net, x.visitors); return x; })
      .sort(function (a, b) { return b.visitors - a.visitors; });

    // ---- 9. Meta ad history, whole account, all time
    var meta = raw.meta || {};
    var history = (meta.history || []).filter(function (c) { return c.spend > 0; }).map(function (c) {
      var types = RESULT_BY_OBJECTIVE[c.objective] || [], res = null;
      for (var i = 0; i < types.length && !res; i++) if (c.actions[types[i][0]]) res = { n: c.actions[types[i][0]], label: types[i][1] };
      return { id: c.id, name: c.name, objective: c.objective, start: c.start, stop: c.stop, status: c.status, included: c.included,
        spend: c.spend, impressions: c.impressions, clicks: c.link_clicks, ctr: div(c.link_clicks, c.impressions), cpc: div(c.spend, c.link_clicks),
        cpm: div(c.spend, c.impressions) * 1000, results: res, cpr: res ? c.spend / res.n : NaN, lpv: c.actions.landing_page_view || 0 };
    }).sort(function (a, b) { return b.spend - a.spend; });
    var hTot = { spend: sum(history, function (c) { return c.spend; }), impressions: sum(history, function (c) { return c.impressions; }),
      clicks: sum(history, function (c) { return c.clicks; }), lpv: sum(history, function (c) { return c.lpv; }) };
    hTot.ctr = div(hTot.clicks, hTot.impressions); hTot.cpc = div(hTot.spend, hTot.clicks); hTot.cpm = div(hTot.spend, hTot.impressions) * 1000;

    // ---- 10. planner starting values: own data at 30+ people, else account history, else typical figures
    var pd = cfg.planDefaults, plan = {};
    var mine = function (n, base) { return base >= MIN_N ? { v: n / base, n: n, base: base, from: 'mine' } : { n: n, base: base, from: 'few' }; };
    var dailySpend = cur.spend / days;
    plan.budget = dailySpend > 0 ? { v: Math.round(dailySpend), from: 'spend' } : { v: pd.budget, from: 'typical' };
    plan.cpc = cur.clicks >= MIN_N ? { v: cur.spend / cur.clicks, n: cur.clicks, from: 'mineMoney' }
      : hTot.clicks >= MIN_N ? { v: hTot.cpc, n: hTot.clicks, from: 'history' } : { n: cur.clicks, base: MIN_N, from: 'few' };
    plan.load = cur.clicks >= MIN_N ? mine(Math.min(cur.metaVisitors, cur.clicks), cur.clicks)
      : hTot.clicks >= MIN_N && hTot.lpv ? { v: Math.min(1, hTot.lpv / hTot.clicks), n: hTot.lpv, base: hTot.clicks, from: 'history' } : mine(cur.metaVisitors, cur.clicks);
    plan.front = mine(cur.buyers, cur.frontVisitors);
    plan.addon = addonKeys.map(function (k) {
      var n = cur.orders.filter(function (o) { return o.product === k && o.slot !== 'renewal' && o.slot !== 'front'; }).length;
      return mine(n, cur.buyers);
    });
    plan.refund = cur.buyers >= MIN_N ? { v: cur.refunded / cur.gross, n: cur.buyers, from: 'mineMoney' } : { n: cur.buyers, base: MIN_N, from: 'few' };
    var defaults = { budget: pd.budget, cpc: pd.cpc, load: pd.load, front: pd.front, refund: pd.refund };
    ['cpc', 'load', 'front', 'refund'].forEach(function (k) { if (plan[k].v === undefined) plan[k].v = defaults[k]; });
    plan.addon.forEach(function (x, i) { if (x.v === undefined) x.v = pd.addon[i] !== undefined ? pd.addon[i] : 0.05; });
    plan.stay = { v: pd.stay, from: 'typical-only' };
    plan.addonInfo = addonKeys.map(function (k) {
      var o = cfg.upsells.filter(function (u) { return u.key === k; })[0] || cfg.bumps.filter(function (b) { return b.key === k; })[0];
      return { key: k, short: o.short.replace(' bump', ''), net: addonNet(o) };
    });

    // ---- 11. latest orders: payments by the same buyer within 15 minutes are one checkout
    var groups = [];
    cur.orders.slice().sort(function (a, b) { return a.t < b.t ? -1 : 1; }).forEach(function (o) {
      var g = groups[groups.length - 1];
      if (g && g.customer === o.customer && new Date(o.t) - new Date(g.last) < 15 * 6e4) { g.items.push(o); g.last = o.t; }
      else groups.push({ customer: o.customer, first: o.t, last: o.t, items: [o] });
    });
    var adName = {}, campName = {};
    ((raw.meta && raw.meta.ads) || []).forEach(function (r) { adName[r.ad_id] = r.ad_name; campName[r.campaign_id] = r.campaign_name; });
    (meta.history || []).forEach(function (c) { campName[c.id] = c.name; });
    var shortName = function (o) {
      if (o.slot === 'renewal') return cfg.sub.name + ' renewal';
      if (o.slot === 'front') return cfg.front.short;
      return o.slot.indexOf('bump:') === 0 ? (cfg.bumps.filter(function (b) { return b.key === o.product; })[0] || {}).short || o.product
        : (cfg.upsells.filter(function (u) { return u.key === o.product; })[0] || {}).short || o.product;
    };
    var latest = groups.reverse().slice(0, 25).map(function (g) {
      var o = g.items[0];
      return { t: g.first, products: g.items.map(shortName).join(' + '), paid: sum(g.items, function (x) { return x.amount; }),
        fee: sum(g.items, function (x) { return x.fee; }), refunded: sum(g.items, function (x) { return x.refunded; }),
        ad: o.campaign || o.ad ? [campName[o.campaign] || o.campaign, adName[o.ad] || o.ad].filter(Boolean).join(' / ') : '',
        buyer: [o.firstName, [o.city, o.region].filter(Boolean).join(', ')].filter(Boolean).join(', ') };
    });

    return {
      source: source, paid: paid, since: since, until: until, days: days, cur: cur, prior: prior, minN: MIN_N,
      people: cur.people, peoplePrior: prior.people, visitorsRows: visitorsRows, deviceKnown: deviceKnown,
      steps: steps, fixes: fixes.slice(0, 4), judgeable: judgeable, rolling: rolling, cost: cost, subscription: subscription,
      ads: adList, mix: mix, addOnShare: div(addOnNet, cur.newNet), sources: sources,
      history: history, historyTotal: hTot, meta: meta, plan: plan,
      latest: latest, netPerBuyer: netPerBuyer, breakEven: breakEven, epv: epv, liquidation: liquidation, roas: roas,
      newNet: cur.newNet, spend: cur.spend, buyers: cur.buyers, hasOrders: orders.length > 0
    };
  }

  // Planner outputs from the planner inputs (pure, so it can be tested and re-run on every key press).
  function planOut(p, info, cfg) {
    cfg = cfg || CONFIG;
    var clicks = p.cpc > 0 ? p.budget / p.cpc : 0, visitors = clicks * p.load, buyers = visitors * p.front;
    var gross = netOf(cfg.front.price) + sum(info, function (x, i) { return (p.addon[i] || 0) * x.net; });
    var npb = gross * (1 - p.refund), cpb = buyers > 0 ? p.budget / buyers : NaN;
    var subIdx = -1; info.forEach(function (x, i) { if (x.key === cfg.sub.key) subIdx = i; });
    var members = subIdx >= 0 ? buyers * 30 * (p.addon[subIdx] || 0) : 0;
    return { buyers: buyers, cpb: cpb, npb: npb, liq: div(npb, cpb), maxCpc: npb * p.load * p.front,
      profitDay: buyers * npb - p.budget, profit30: (buyers * npb - p.budget) * 30,
      subIntro: members * cfg.sub.introPrice, subFull: members * p.stay * cfg.sub.price, members: members };
  }

  // ---------------------------------------------------------------- formatting
  function fmt$(v, d) {
    if (!isFinite(v)) return 'n/a';
    d = d === undefined ? (Math.abs(v) < 100 && v % 1 ? 2 : 0) : d;
    return (v < 0 ? '-$' : '$') + Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
  }
  function fmtP(x, d) { return isFinite(x) ? (x * 100).toFixed(d !== undefined ? d : x < 0.1 && x > 0 ? 1 : 0) + '%' : 'n/a'; }
  function fmtX(x) { return isFinite(x) ? x.toFixed(2) + 'x' : 'n/a'; }
  function fmtN(n) { return isFinite(n) ? Math.round(n).toLocaleString('en-US') : 'n/a'; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  var PILL = { good: ['good', 'Good'], watch: ['watch', 'Watch'], leak: ['leak', 'Leak'], few: ['few', 'Too few'], none: ['few', 'No data'] };
  function pill(st, label) { var p = PILL[st] || [st, label]; return '<span class="ma-pill ' + p[0] + '">' + esc(label || p[1]) + '</span>'; }
  var DEC = { Scale: 'good', Keep: 'good', 'Free sales': 'good', Watch: 'watch', 'Too early': 'few', Kill: 'leak', 'No spend': 'few' };
  function tile(k, v, d, tip) { return '<div class="stat"' + (tip ? ' data-tip="' + esc(tip) + '" tabindex="0"' : '') + '><div class="k">' + esc(k) + '</div><div class="v">' + v + '</div>' + (d ? '<div class="ma-d">' + d + '</div>' : '') + '</div>'; }
  function table(head, rows, foot) {
    return '<div class="tablewrap"><table><thead><tr>' + head.map(function (h) { return '<th' + (h[1] ? ' class="n"' : '') + '>' + esc(h[0]) + '</th>'; }).join('') + '</tr></thead><tbody>' +
      rows.join('') + '</tbody>' + (foot ? '<tfoot>' + foot + '</tfoot>' : '') + '</table></div>';
  }
  function whenLA(ts) { return new Date(ts).toLocaleString('en-US', { timeZone: CONFIG.tz, month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); }
  function monthLA(ts) { return ts ? new Date(ts).toLocaleDateString('en-US', { timeZone: CONFIG.tz, month: 'short', day: 'numeric', year: 'numeric' }) : ''; }

  // ---------------------------------------------------------------- render
  function render(m) {
    var h = {};
    var cur = m.cur;
    // 1
    var vRows = m.visitorsRows.map(function (r) {
      if (!r.tracked) return '<tr><td>' + esc(r.label) + '</td><td class="n" colspan="4"><span class="ma-muted">Not tracked yet</span></td></tr>';
      return '<tr><td>' + esc(r.label) + '</td><td class="n"><b>' + fmtN(r.n) + '</b></td><td class="n">' + (m.deviceKnown ? fmtN(r.mobile) : '') + '</td><td class="n">' + (m.deviceKnown ? fmtN(r.desktop) : '') +
        '</td><td class="n">' + fmtP(r.share) + '</td></tr>';
    });
    h.visitors = table([['Page or action'], ['Unique people', 1], ['Phone', 1], ['Desktop', 1], ['Share of front page', 1]], vRows) +
      '<p class="note">' + fmtN(m.people) + ' unique people touched the funnel in the last ' + m.days + ' day' + (m.days === 1 ? '' : 's') +
      ' (' + fmtN(m.peoplePrior) + ' in the ' + m.days + ' days before).' + (m.deviceKnown ? ' Phone and desktop only count visits since device tracking started.' : ' Phone and desktop split starts with new visits after this update.') + '</p>' +
      (m.people < 100 ? '<div class="warnbox">Under 100 people: every rate below can swing a lot from one person. Judge trends, not single days.</div>' : '');

    // 2
    h.steps = table([['Step'], ['People', 1], ['Rate', 1], ['Target', 1], ['Status']], m.steps.map(function (s) {
      var ab = s.money ? fmt$(s.n, 0) + ' / ' + fmt$(s.base, 0) : fmtN(s.n) + ' / ' + fmtN(s.base);
      var tgt = (s.lowerBetter ? 'under ' : '') + fmtP(s.bench[0]);
      return '<tr><td><b>' + esc(s.label) + '</b><span class="why">' + esc(s.baseLabel) + (s.extra ? '. ' + esc(s.extra) : '') + '</span></td><td class="n">' + ab +
        '</td><td class="n">' + (s.base ? fmtP(s.rate) : '') + '</td><td class="n" data-tip="Still ok: ' + (s.lowerBetter ? 'under ' : '') + fmtP(s.bench[1]) + '">' + tgt + '</td><td>' + pill(s.status) + '</td></tr>';
    })) + (m.paid ? '' : '<p class="note">Ad rows are hidden: this traffic has no ad spend.</p>');

    // 3
    h.fixes = !m.judgeable ? '<p class="empty">Not enough traffic yet. Each step needs ' + m.minN + ' people before it is judged.</p>'
      : !m.fixes.length ? '<p class="empty">No leaks against the targets.</p>'
      : m.fixes.map(function (f, i) {
        var s = f.step;
        return '<div class="fix"><div class="rank">' + (i + 1) + '</div><div><h3>' + esc(s.label) + ': ' + fmtP(s.rate) + ' now, target ' + (s.lowerBetter ? 'under ' : '') + fmtP(s.bench[0]) + '</h3><p>' + esc(s.advice || '') +
          '</p></div><div class="usd">+' + fmt$(f.gain, 0) + '<small>per ' + m.days + ' day' + (m.days === 1 ? '' : 's') + '</small></div></div>';
      }).join('');

    // 4
    h.rolling = rollingChart(m);

    // 5
    var c = m.cost;
    h.cost = !m.paid ? '<p class="empty">Hidden: ' + esc(sourceLabel(m.source)) + ' traffic has no ad cost.</p>'
      : !m.spend ? '<p class="empty">No ad spend in this period yet.</p>'
      : '<div class="statgrid">' +
        tile('Cost per 1,000 views (CPM)', fmt$(c.cpm, 2), fmtN(c.impressions) + ' impressions') +
        tile('Link click through', fmtP(c.ctr, 2), 'target ' + fmtP(BENCH.ctr[0]) + ', still ok ' + fmtP(BENCH.ctr[1])) +
        tile('Cost per click', fmt$(c.cpc, 2), fmtN(c.clicks) + ' link clicks') +
        tile('Max cost per click', fmt$(c.maxCpc, 2), m.buyers >= 5 ? (c.cpc <= c.maxCpc ? 'You pay less: room to scale' : 'You pay more: losing money') : 'Judged once there are 5 buyers', 'Net revenue divided by link clicks: the most a click can cost before ads lose money.') +
        tile('Cost per page load', fmt$(c.perLoad, 2), 'spend / ' + c.loadBase) +
        '</div>';

    // 6
    var sb = m.subscription, arrow = '';
    if (isFinite(sb.take) && isFinite(sb.takePrior)) arrow = sb.take > sb.takePrior ? ' <span class="ma-up">up</span> from ' + fmtP(sb.takePrior) : sb.take < sb.takePrior ? ' <span class="ma-down">down</span> from ' + fmtP(sb.takePrior) : ' same as before';
    h.sub = '<div class="statgrid">' +
      tile('Started in this period', fmtN(sb.started), (isFinite(sb.take) ? fmtP(sb.take) + ' of ' + (CONFIG.sub.page ? 'page views' : CONFIG.front.short + ' buyers') : 'no buyers yet') + arrow) +
      (CONFIG.sub.trialDays > 0 ? tile('In free trial now', fmtN(sb.inTrial), '') : '') +
      tile('Paying members now', fmtN(sb.paying), sb.pastDue ? fmtN(sb.pastDue) + ' with a failed payment' : 'no failed payments') +
      tile('Monthly recurring revenue', fmt$(sb.mrr, 2), fmt$(sb.mrr * 12, 0) + ' a year at today\'s prices') +
      (CONFIG.sub.introMonths ? tile('After the intro months', fmt$(sb.mrrAfterIntro, 2), 'a month if every member stays at ' + fmt$(CONFIG.sub.price, 2), 'Members pay ' + fmt$(CONFIG.sub.introPrice, 2) + ' a month for ' + CONFIG.sub.introMonths + ' months, then ' + fmt$(CONFIG.sub.price, 2) + '.') : '') +
      (CONFIG.sub.trialDays > 0 ? tile('Trial to paying', fmtP(sb.trialPay), 'of ' + fmtN(sb.trialEnded) + ' trials that ended') : tile('Monthly payments in period', fmtN(sb.renewals), fmt$(sb.renewalNet, 2) + ' net, counted in ROAS only')) +
      tile('Cancelled in this period', fmtN(sb.cancelled), '') + '</div>';

    // 7
    h.ads = !m.paid ? '<p class="empty">Hidden: ' + esc(sourceLabel(m.source)) + ' traffic is not from ads.</p>'
      : !m.ads.length ? '<p class="empty">No ads and no visitors in this period.</p>'
      : table([['Campaign · ad'], ['Decision'], ['Spend', 1], ['CTR', 1], ['Cost per click', 1], ['Visitors', 1], ['Buyers', 1], ['Conversion', 1], ['Cost per buyer', 1], ['Net revenue', 1], ['Liquidation', 1], ['Why']],
        m.ads.map(function (r) {
          return '<tr><td><b>' + esc(r.campaign) + '</b>' + (r.ad ? '<span class="why">' + esc(r.ad) + '</span>' : '') + '</td><td>' + pill(DEC[r.decision], r.decision) + '</td><td class="n">' + fmt$(r.spend, 2) +
            '</td><td class="n">' + (r.spend ? fmtP(r.ctr, 2) : '') + '</td><td class="n">' + (r.spend ? fmt$(r.cpc, 2) : '') + '</td><td class="n">' + fmtN(r.visitors) + '</td><td class="n">' + fmtN(r.buyers) +
            '</td><td class="n">' + fmtP(r.conv) + '</td><td class="n">' + (r.buyers && r.spend ? fmt$(r.cpb, 2) : '') + '</td><td class="n">' + fmt$(r.net, 2) + '</td><td class="n">' + (r.spend ? fmtX(r.liq) : '') +
            '</td><td class="ma-why">' + esc(r.why) + '</td></tr>';
        })) + '<p class="note">Break even cost per buyer: ' + fmt$(m.breakEven, 2) + (m.buyers ? ' (net per buyer).' : ' (estimate from the price ladder, no buyers yet).') + ' Ads are matched by the ad id in each link, so renaming an ad does not break it.</p>';

    // 8
    var maxNet = Math.max.apply(null, m.mix.map(function (x) { return x.net; }).concat([1]));
    h.mix = '<div class="ma-bars" role="list">' + m.mix.filter(function (x) { return x.sold || x.slot === 'front'; }).map(function (x) {
      return '<div class="ma-bar" role="listitem" tabindex="0" data-tip="' + esc(x.name + ': ' + x.sold + ' sold, ' + fmt$(x.net, 2) + ' net' + (isFinite(x.take) ? ', take rate ' + fmtP(x.take) : '')) + '">' +
        '<span class="lbl">' + esc(x.name) + '</span><span class="track"><span class="fill" style="width:' + Math.max(0.5, 100 * Math.max(0, x.net) / maxNet) + '%"></span></span><span class="val">' + fmt$(x.net, 0) + '</span></div>';
    }).join('') + '</div>' + (m.newNet > 0 ? '<p class="note">Bumps and upsells are ' + fmtP(m.addOnShare) + ' of net: that share is what lets a low priced offer pay for ads.</p>' : '<p class="empty">No sales in this period.</p>');
    h.sources = !m.sources.length ? '<p class="empty">No visitors in this period.</p>' : table([['Source (utm_source)'], ['Visitors', 1], ['Buyers', 1], ['Conversion', 1], ['Net', 1], ['Net per visitor', 1]],
      m.sources.map(function (s) { return '<tr><td>' + esc(s.name) + '</td><td class="n">' + fmtN(s.visitors) + '</td><td class="n">' + fmtN(s.buyers) + '</td><td class="n">' + fmtP(s.conv) + '</td><td class="n">' + fmt$(s.net, 2) + '</td><td class="n">' + fmt$(s.npv, 2) + '</td></tr>'; }));

    // 9
    var mt = m.meta;
    if (!mt.connected) h.history = '<p class="empty">Meta is not connected. Add META_ADS_TOKEN (a token with ads_read) in Vercel.</p>';
    else if (mt.error || mt.historyError) h.history = '<div class="warnbox">Meta did not answer: ' + esc(mt.error || mt.historyError) + '. If the token expired, make a new one with ads_read in Meta Business Settings and replace META_ADS_TOKEN in Vercel, then redeploy.</div>';
    else if (!m.history.length) h.history = '<p class="empty">No campaign in the ad account has spent money yet.</p>';
    else {
      var t = m.historyTotal;
      h.history = table([['Campaign'], ['Ran'], ['Spend', 1], ['Impressions', 1], ['Link clicks', 1], ['CTR', 1], ['Cost per click', 1], ['Cost per 1,000', 1], ['Results', 1], ['Cost per result', 1]],
        m.history.map(function (c) {
          return '<tr><td><b>' + esc(c.name) + '</b>' + (c.included ? ' <span class="pill paid">in this funnel</span>' : '') + '<span class="why">' + esc((c.objective || 'objective unknown').replace(/^OUTCOME_/, '').toLowerCase()) + ' · ' + esc(c.id) + '</span></td><td class="ma-nowrap">' +
            (c.start ? esc(monthLA(c.start)) + ' to ' + (c.stop ? esc(monthLA(c.stop)) : c.status === 'ACTIVE' ? 'now' : 'paused') : '<span class="ma-muted">dates unknown</span>') + '</td><td class="n">' + fmt$(c.spend, 2) + '</td><td class="n">' + fmtN(c.impressions) + '</td><td class="n">' + fmtN(c.clicks) +
            '</td><td class="n">' + fmtP(c.ctr, 2) + '</td><td class="n">' + fmt$(c.cpc, 2) + '</td><td class="n">' + fmt$(c.cpm, 2) + '</td><td class="n">' + (c.results ? fmtN(c.results.n) + ' <span class="ma-muted">' + esc(c.results.label) + '</span>' : '<span class="ma-muted">none</span>') +
            '</td><td class="n">' + (c.results ? fmt$(c.cpr, 2) : '') + '</td></tr>';
        }), '<tr><td><b>All campaigns</b></td><td></td><td class="n"><b>' + fmt$(t.spend, 2) + '</b></td><td class="n">' + fmtN(t.impressions) + '</td><td class="n">' + fmtN(t.clicks) + '</td><td class="n">' + fmtP(t.ctr, 2) + '</td><td class="n">' + fmt$(t.cpc, 2) + '</td><td class="n">' + fmt$(t.cpm, 2) + '</td><td></td><td></td></tr>');
    }

    // 11
    var anyFee = m.latest.length > 0;
    h.latest = !m.latest.length ? '<p class="empty">No orders in this period.</p>' : table([['When'], ['Products'], ['Paid', 1], ['Fee', 1], ['Refunded', 1], ['Ad'], ['Buyer']],
      m.latest.map(function (o) {
        return '<tr><td class="ma-nowrap">' + esc(whenLA(o.t)) + '</td><td>' + esc(o.products) + '</td><td class="n">' + fmt$(o.paid, 2) + '</td><td class="n">' + fmt$(o.fee, 2) + '*</td><td class="n">' + (o.refunded ? fmt$(o.refunded, 2) : '') +
          '</td><td>' + (o.ad ? esc(o.ad) : '<span class="ma-muted">untagged</span>') + '</td><td>' + esc(o.buyer) + '</td></tr>';
      })) + (anyFee ? '<p class="note">* Estimated Stripe fee: 2.9% + 30c per payment. Payments by the same buyer within 15 minutes are shown as one checkout.</p>' : '');
    return h;
  }

  function rollingChart(m) {
    if (!m.paid) return '<p class="empty">Hidden: ' + esc(sourceLabel(m.source)) + ' traffic has no ad spend.</p>';
    var pts = m.rolling.filter(function (p) { return p.liq !== null; });
    if (!pts.length) return '<p class="empty">No ad spend in this period yet.</p>';
    var W = 640, H = 220, L = 40, R = 60, T = 14, B = 26;
    var maxY = Math.max(1.5, Math.ceil(Math.max.apply(null, pts.map(function (p) { return p.liq; })) * 2) / 2);
    var stepY = maxY <= 2 ? 0.5 : maxY <= 5 ? 1 : Math.ceil(maxY / 5);
    var n = m.rolling.length, x = function (i) { return L + (n === 1 ? (W - L - R) / 2 : i * (W - L - R) / (n - 1)); }, y = function (v) { return T + (H - T - B) * (1 - v / maxY); };
    var s = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Rolling 7 day liquidation by day, latest ' + fmtX(pts[pts.length - 1].liq) + '">';
    for (var v = 0; v <= maxY + 1e-9; v += stepY) s += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y(v) + '" y2="' + y(v) + '" class="ma-grid"/><text x="' + (L - 6) + '" y="' + (y(v) + 4) + '" class="ma-axis" text-anchor="end">' + (+v.toFixed(1)) + 'x</text>';
    s += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y(1) + '" y2="' + y(1) + '" class="ma-be"/><text x="' + (W - R + 4) + '" y="' + (y(1) + 4) + '" class="ma-axis">break even</text>';
    var path = '', idx = {};
    m.rolling.forEach(function (p, i) { idx[p.day] = i; if (p.liq === null) return; path += (path && m.rolling[i - 1] && m.rolling[i - 1].liq !== null ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(Math.min(p.liq, maxY)).toFixed(1); });
    s += '<path d="' + path + '" class="ma-line"/>';
    m.rolling.forEach(function (p, i) {
      if (p.liq === null) return;
      s += '<circle cx="' + x(i) + '" cy="' + y(Math.min(p.liq, maxY)) + '" r="' + (n > 40 ? 2.5 : 3.5) + '" class="ma-dot" tabindex="0" data-tip="' + esc(p.day + ', 7 days: ' + fmtX(p.liq) + ' (' + fmt$(p.net, 0) + ' net / ' + fmt$(p.spend, 0) + ' spend)') + '"/>';
    });
    var last = pts[pts.length - 1], li = idx[last.day];
    s += '<text x="' + (x(li) + 7) + '" y="' + (y(Math.min(last.liq, maxY)) - 7) + '" class="ma-lastlbl">' + fmtX(last.liq) + '</text>';
    [0, Math.floor((n - 1) / 2), n - 1].filter(function (v, i, a) { return a.indexOf(v) === i; }).forEach(function (i) {
      s += '<text x="' + x(i) + '" y="' + (H - 6) + '" class="ma-axis" text-anchor="middle">' + m.rolling[i].day.slice(5).replace('-', '/') + '</text>';
    });
    s += '</svg>';
    var rows = m.rolling.map(function (p) { return '<tr><td>' + p.day + '</td><td class="n">' + fmt$(p.net, 2) + '</td><td class="n">' + fmt$(p.spend, 2) + '</td><td class="n">' + (p.liq === null ? '' : fmtX(p.liq)) + '</td></tr>'; });
    return '<div class="ma-chart">' + s + '</div><p class="note"><button class="linkbtn" type="button" data-ma-toggle>Show as table</button></p><div hidden data-ma-table>' +
      table([['Day'], ['Net, 7 days', 1], ['Spend, 7 days', 1], ['Liquidation', 1]], rows) + '</div>';
  }

  function sourceLabel(s) { return (window.CC && window.CC.SOURCE_LABEL && window.CC.SOURCE_LABEL[s]) || s; }

  // ---------------------------------------------------------------- planner (built once; refresh never touches typed numbers)
  var planner = { built: false, touched: {}, info: null };
  var PCT = { load: 1, front: 1, refund: 1, stay: 1 };
  function plannerFields(m) {
    var f = [['budget', 'Daily ad budget ($)'], ['cpc', 'Cost per link click ($)'], ['load', 'Clicks that load the page (%)'], ['front', 'Front page converts (%)']];
    m.plan.addonInfo.forEach(function (a, i) { f.push(['addon' + i, a.short + ' take, of buyers (%)']); });
    f.push(['refund', 'Refund rate (%)']);
    if (m.plan.addonInfo.some(function (a) { return a.key === CONFIG.sub.key; }) && CONFIG.sub.introMonths) f.push(['stay', CONFIG.sub.name + ' members still paying after ' + CONFIG.sub.introMonths + ' months (%)']);
    return f;
  }
  function startValue(m, k) { var p = m.plan; return k.indexOf('addon') === 0 ? p.addon[+k.slice(5)] : p[k]; }
  function noteFor(m, k) {
    var x = startValue(m, k);
    if (k === 'budget') return x.from === 'spend' ? 'Your data: average daily spend in this period, used' : 'No spend in this period, using a typical figure';
    if (k === 'stay') return 'Not measured yet (first members reach month ' + (CONFIG.sub.introMonths + 1) + ' later), using a typical figure';
    if (x.from === 'mine') return 'Your data: ' + fmtN(x.n) + ' of ' + fmtN(x.base) + ' (' + fmtP(x.v) + '), used';
    if (x.from === 'mineMoney') return k === 'cpc' ? 'Your data: ' + fmtN(x.n) + ' clicks, used' : 'Your data: ' + fmtN(x.n) + ' buyers, used';
    if (x.from === 'history') return 'From your whole ad account history (' + fmtN(x.n) + (k === 'cpc' ? ' clicks' : ' page views') + '), used';
    return 'Too few people (' + fmtN(x.n || 0) + ' of ' + MIN_N + ' needed), using a typical figure';
  }
  function shown(k, v) { return PCT[k] || k.indexOf('addon') === 0 ? +(v * 100).toFixed(1) : k === 'cpc' ? +v.toFixed(2) : Math.round(v); }
  function buildPlanner(host, m) {
    var f = plannerFields(m);
    host.innerHTML = '<p class="ma-bold">Nothing in this box is measured.</p><p class="sub">Change any number and the results update as you type. The 5 minute refresh never changes a number you typed.</p>' +
      '<div class="ma-plan"><div class="ma-inputs">' + f.map(function (x) {
        return '<label><span>' + esc(x[1]) + '</span><input type="number" inputmode="decimal" min="0" step="any" data-plan="' + x[0] + '"><small data-plan-note="' + x[0] + '"></small></label>';
      }).join('') + '</div><div class="ma-outputs" data-plan-out aria-live="polite"></div></div><p><button class="mini" type="button" data-plan-reset>Reset to my numbers</button></p>';
    host.addEventListener('input', function (e) { var k = e.target.getAttribute('data-plan'); if (k) { planner.touched[k] = true; calcPlanner(host); } });
    host.querySelector('[data-plan-reset]').addEventListener('click', function () { planner.touched = {}; fillPlanner(host, planner.m); });
    planner.built = true;
  }
  function fillPlanner(host, m) {
    planner.m = m; planner.info = m.plan.addonInfo;
    plannerFields(m).forEach(function (x) {
      var k = x[0], el = host.querySelector('[data-plan="' + k + '"]'), note = host.querySelector('[data-plan-note="' + k + '"]');
      if (!el) return;
      if (!planner.touched[k]) el.value = shown(k, startValue(m, k).v);
      note.textContent = planner.touched[k] ? 'Your own assumption' : noteFor(m, k);
    });
    calcPlanner(host);
  }
  function calcPlanner(host) {
    var val = function (k) { var el = host.querySelector('[data-plan="' + k + '"]'); var v = el ? parseFloat(el.value) : NaN; v = isFinite(v) && v >= 0 ? v : 0; return PCT[k] || k.indexOf('addon') === 0 ? v / 100 : v; };
    var p = { budget: val('budget'), cpc: val('cpc'), load: val('load'), front: val('front'), refund: val('refund'), stay: host.querySelector('[data-plan="stay"]') ? val('stay') : 0,
      addon: planner.info.map(function (a, i) { return val('addon' + i); }) };
    var o = planOut(p, planner.info);
    var cls = !isFinite(o.liq) ? 'few' : o.liq >= 1 ? 'good' : o.liq >= 0.7 ? 'watch' : 'leak';
    host.querySelector('[data-plan-out]').innerHTML =
      '<div class="ma-liq ' + cls + '"><span>Liquidation</span><b>' + fmtX(o.liq) + '</b></div>' +
      [['Buyers per day', isFinite(o.buyers) ? o.buyers.toFixed(1) : 'n/a'], ['Cost per buyer', fmt$(o.cpb, 2)], ['Net per buyer (after refunds)', fmt$(o.npb, 2)],
       ['Max cost per click', fmt$(o.maxCpc, 2)], ['Profit per day', fmt$(o.profitDay, 0)], ['Profit per 30 days', fmt$(o.profit30, 0)],
       [CONFIG.sub.name + ' revenue added every 30 days', fmt$(o.subIntro, 0) + ' a month now, ' + fmt$(o.subFull, 0) + ' a month after ' + CONFIG.sub.introMonths + ' months']]
        .map(function (r) { return '<div class="ma-out"><span>' + esc(r[0]) + '</span><b>' + r[1] + '</b></div>'; }).join('');
  }

  // ---------------------------------------------------------------- glossary
  var GLOSSARY = [
    ['Liquidation', 'Net revenue from new orders divided by ad spend. 1.00x means the funnel paid back every ad dollar the same day. Monthly payments are left out, so this is the safe number.'],
    ['ROAS', 'Same as liquidation but monthly subscription payments are included.'],
    ['Net revenue', 'Money paid minus refunds minus Stripe fees. Fees are estimated at 2.9% + 30c per payment and marked *.'],
    ['Cost per buyer', 'Ad spend divided by ' + CONFIG.front.short + ' buyers.'],
    ['Net per buyer', 'Net revenue from new orders divided by buyers. It is the most you can pay for a buyer and break even.'],
    ['Earnings per visitor', 'Net revenue divided by front page visitors.'],
    ['Max cost per click', 'Net revenue divided by link clicks. Pay less than this per click and the ads make money.'],
    ['Take rate', 'Share of people offered something who bought it. Bumps: of front end buyers. Upsells: of people who saw the page.'],
    ['Bump or upsell', 'A ' + CONFIG.bumps.map(function (b) { return b.short.replace(' bump', ''); }).join(' or ') + ' order counts as an upsell when the buyer saw that upsell page first, otherwise as a checkout bump.'],
    ['Scale, Keep, Watch, Kill', 'Scale: pays for itself with 3 or more buyers. Keep: pays for itself, fewer buyers. Watch: not paying back yet, still early. Kill: no buyers after 2 x break even, or under 0.7x after 3 x break even.'],
    ['Subscription maths', CONFIG.sub.name + ' is ' + fmt$(CONFIG.sub.introPrice, 2) + ' a month for ' + CONFIG.sub.introMonths + ' months, then ' + fmt$(CONFIG.sub.price, 2) + ' a month. Liquidation counts only the first payment, so the rest is profit on top.'],
    ['Too few', 'A rate based on fewer than ' + MIN_N + ' people is shown but never judged or used.'],
    ['Rules of thumb', 'Targets are starting targets, not laws. After 4 weeks your best week is the better target.'],
    ['Dates and time zone', 'Days are counted in ' + CONFIG.tz.replace('_', ' ') + ', the ad account time zone. Each range is compared with the same number of days just before it.'],
    ['Meta numbers', 'Meta can revise spend for up to 48 hours, so the last two days can still change.']
  ];

  // ---------------------------------------------------------------- wiring
  var state = { raw: null, key: null, loading: false, lastQuery: '' };
  function root() { return document.getElementById('more'); }
  function set(id, html, hide) { var el = document.getElementById(id); if (!el) return; el.innerHTML = html; var card = el.closest('[data-ma-card]'); if (card) card.hidden = !!hide; }

  function show(raw, source) {
    var m = metrics(raw, source);
    var h = render(m);
    set('ma-visitors', h.visitors); set('ma-steps', h.steps); set('ma-fixes', h.fixes); set('ma-rolling', h.rolling);
    set('ma-cost', h.cost); set('ma-sub', h.sub, !CONFIG.sub || !CONFIG.sub.key); set('ma-ads', h.ads); set('ma-mix', h.mix); set('ma-sources', h.sources);
    set('ma-history', h.history); set('ma-latest', h.latest);
    var ph = document.getElementById('ma-planner');
    if (ph) { if (!planner.built) buildPlanner(ph, m); fillPlanner(ph, m); }
    var st = document.getElementById('ma-status');
    if (st) st.textContent = (raw.testMode ? 'Test mode data. ' : '') + 'Showing ' + raw.since + ' to ' + raw.until + ', ' + sourceLabel(source) + '.';
    return m;
  }

  function fetchRaw(d, key) {
    var q = 'since=' + d.since + '&until=' + d.until;
    state.loading = true;
    var st = document.getElementById('ma-status'); if (st) st.textContent = 'Loading…';
    return fetch('/api/admin/raw?' + q, { headers: { 'x-admin-key': key } })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || 'Failed'); return j; }); })
      .then(function (raw) { state.raw = raw; state.lastQuery = q; show(raw, d.source || 'all'); })
      .catch(function (e) { if (st) st.textContent = 'Could not load: ' + e.message; })
      .then(function () { state.loading = false; });
  }

  // Called by the dashboard after every load (range change, traffic filter, manual or 5 minute refresh).
  function update(d, key) {
    state.d = d; state.key = key;
    var r = root(); if (!r || !r.open) return;   // closed: fetch when opened
    return fetchRaw(d, key);
  }

  function init() {
    var r = root(); if (!r) return;
    var g = document.getElementById('ma-glossary');
    if (g) g.innerHTML = '<dl class="ma-gloss">' + GLOSSARY.map(function (x) { return '<dt>' + esc(x[0]) + '</dt><dd>' + esc(x[1]) + '</dd>'; }).join('') + '</dl>';
    var hs = document.getElementById('ma-sub-title');
    if (hs) hs.textContent = 'Subscription: ' + CONFIG.sub.name + ' · ' + fmt$(CONFIG.sub.introPrice, 2) + ' a month for ' + CONFIG.sub.introMonths + ' months, then ' + fmt$(CONFIG.sub.price, 2);
    r.addEventListener('toggle', function () { if (r.open && state.d && state.key) fetchRaw(state.d, state.key); });
    r.addEventListener('click', function (e) {
      var b = e.target.closest('[data-ma-toggle]'); if (!b) return;
      var t = b.closest('.card').querySelector('[data-ma-table]'); t.hidden = !t.hidden; b.textContent = t.hidden ? 'Show as table' : 'Show as chart';
    });
    // One tooltip for every [data-tip] in the section (works for SVG points too).
    var tip = document.createElement('div'); tip.className = 'ma-tip'; tip.setAttribute('role', 'tooltip'); tip.hidden = true; document.body.appendChild(tip);
    var showTip = function (e) {
      var el = e.target.closest && e.target.closest('[data-tip]'); if (!el || !r.contains(el)) return;
      tip.textContent = el.getAttribute('data-tip'); tip.hidden = false;
      var b = el.getBoundingClientRect(), w = tip.offsetWidth;
      tip.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, b.left + b.width / 2 - w / 2)) + window.scrollX + 'px';
      tip.style.top = b.top + window.scrollY - tip.offsetHeight - 8 + 'px';
    };
    var hideTip = function () { tip.hidden = true; };
    r.addEventListener('mouseover', showTip); r.addEventListener('focusin', showTip);
    r.addEventListener('mouseout', hideTip); r.addEventListener('focusout', hideTip);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();

  window.MA = { CONFIG: CONFIG, BENCH: BENCH, MIN_N: MIN_N, metrics: metrics, planOut: planOut, update: update, show: show };
})();
