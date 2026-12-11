// Shared by /admin (Command Center) and /admin/cro (Funnel flow and fixes):
// sign-in, date ranges in the ad account's time zone, theme, number formats, verdict rules, benchmarks.
(function () {
  'use strict';
  var TZ = 'America/Los_Angeles';

  // Decision rules. Prices are the funnel's own; the rest are our thresholds.
  var RULES = {
    frontEndPrice: 47,        // a $47 buyer should cost no more than $47 to acquire
    killDays: 3,              // ...measured over this many most recent days
    upsellMinViews: 100,      // don't judge an upsell before this many viewers
    upsellKillTake: 0.05,     // take rate below this = kill / rework
    scaleLiquidation: 1.0,    // funnel revenue covers ad spend
    watchLiquidation: 0.7,
    killSpend: { campaign: 141, adset: 141, ad: 94 }, // 3x / 3x / 2x the $47 price with zero buyers
    minDays: 7                // judge ads after about a week
  };

  // Rule-of-thumb targets for a low-ticket tripwire funnel. They are starting points, not
  // industry facts: replace them with your own numbers once you have a few hundred buyers.
  var BENCH = [
    { id: 'land', label: 'Page → opened checkout', target: 0.10, floor: 0.05, fix: 'Make the headline speak to this traffic, and put the buy button on the phone\'s first screen.' },
    { id: 'close', label: 'Opened checkout → paid', target: 0.40, floor: 0.25, fix: 'Ask for email first and save it before the card, send the abandoned-checkout follow-up, and turn on Apple Pay and Google Pay.' },
    { id: 'bc', label: '$47 buyer → took $1 bCommerce', target: 0.30, floor: 0.15, fix: 'Say in the first screen what they get today for $1, and show the price after 12 months plainly.' },
    { id: 'su', label: '$1 buyer → took $297 Setup', target: 0.10, floor: 0.05, fix: 'Show what a finished store looks like and exactly what the setup team does.' },
    { id: 'dz', label: 'Setup buyer → took $199 Design', target: 0.20, floor: 0.10, fix: 'Show real design examples and how long it takes.' }
  ];

  // Traffic sources (same names as traffic_source() in the database). Only Meta traffic has ad spend.
  var SOURCES = [['all', 'All traffic'], ['meta', 'Meta ads'], ['bonanza', 'Bonanza'], ['email', 'Email'], ['search', 'Google / search'], ['other', 'Other sites'], ['direct', 'Direct / no tag']];
  var SOURCE_LABEL = {}; SOURCES.forEach(function (x) { SOURCE_LABEL[x[0]] = x[1]; });
  var paidSource = function (src) { return !src || src === 'all' || src === 'meta'; };

  var $ = function (id) { return document.getElementById(id); };
  var money = function (c, d) { var v = c / 100; return (v < 0 ? '-$' : '$') + Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: d === undefined ? 0 : d, maximumFractionDigits: d === undefined ? 0 : d }); };
  var usd = function (v, d) { return money(Math.round(v * 100), d); };
  var pct = function (x) { return isFinite(x) ? (x * 100).toFixed(x < 0.1 ? 1 : 0) + '%' : '–'; };
  var ratio = function (a, b) { return b > 0 ? a / b : NaN; };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  function badge(kind, label, why) {
    var icon = { good: '▲', warning: '!', serious: '!', critical: '✕', neutral: '…' }[kind];
    return '<span class="badge ' + kind + '"><i aria-hidden="true">' + icon + '</i>' + esc(label) + '</span>' + (why ? '<span class="why">' + esc(why) + '</span>' : '');
  }

  function today() { return new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date()); }
  function addDays(d, n) { var x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); }
  function days(since, until) { return Math.round((new Date(until + 'T00:00:00Z') - new Date(since + 'T00:00:00Z')) / 864e5) + 1; }
  function rangeFor(r) {
    var t = today();
    if (r === 'today') return [t, t];
    if (r === 'yesterday') return [addDays(t, -1), addDays(t, -1)];
    if (r === 'month') return [t.slice(0, 8) + '01', t];
    if (r === 'all') return ['2026-11-18', t];
    return [addDays(t, -(Number(r) - 1)), t];
  }

  // ---------- every number, derived once ----------
  function derive(d) {
    var f = d.funnel || {}, s = f.steps || {}, p = f.products || {}, meta = d.meta || {}, cc = d.cc || {};
    var step = function (k, f2) { return (s[k] && s[k][f2]) || 0; };
    var prod = function (k, f2) { return (p[k] && p[k][f2]) || 0; };
    var included = (meta.campaigns || []).filter(function (c) { return c.included; });
    var source = d.source || 'all', paid = paidSource(source);
    var spend = paid ? included.reduce(function (a, c) { return a + c.spend; }, 0) : 0;
    var keys = ['blueprint', 'bcommerce', 'setup', 'design'];
    var initial = keys.reduce(function (a, k) { return a + prod(k, 'initial_cents'); }, 0);
    var renewal = prod('bcommerce', 'renewal_cents');
    var refunded = keys.reduce(function (a, k) { return a + prod(k, 'refunded_cents'); }, 0);
    var spendByDay = {}; if (paid) (meta.daily || []).forEach(function (r) { spendByDay[r.day] = r.spend; });
    var m = {
      spend: spend, initial: initial / 100, renewal: renewal / 100, refunded: refunded / 100, net: (initial + renewal - refunded) / 100,
      buyers: prod('blueprint', 'buyers'),
      visitors: step('blueprint', 'visitors'), checkouts: step('blueprint', 'checkout_starts'), paymentErrors: cc.payment_errors || 0,
      bcViews: step('bcommerce', 'visitors'), bcBuyers: prod('bcommerce', 'buyers'),
      suViews: step('setup', 'visitors'), suBuyers: prod('setup', 'buyers'),
      dzViews: step('design', 'visitors'), dzBuyers: prod('design', 'buyers'),
      tyViews: step('thank-you', 'visitors'),
      subs: f.subscriptions || {}, cc: cc, products: p, meta: meta, campaigns: f.campaigns || [],
      source: source, sourceLabel: SOURCE_LABEL[source] || source, paidSource: paid, sources: f.sources || [],
      metaSpend: included.reduce(function (a, c) { return a + c.spend; }, 0),
      days: days(d.since, d.until),
      daily: (f.daily || []).map(function (r) { return { day: r.day, visitors: r.visitors, buyers: r.buyers, net: r.net_cents / 100, spend: spendByDay[r.day] || 0 }; })
    };
    m.rev = function (k) { return prod(k, 'initial_cents') / 100; };
    // Shopify operator funnel (/shopify): its own steps and its own buyers, kept out of the Blueprint numbers above.
    var sp = f.shopify_products || {};
    var sprod = function (k, f2) { return (sp[k] && sp[k][f2]) || 0; };
    var skeys = Object.keys(sp);
    m.shop = {
      visitors: step('shopify', 'visitors'), checkouts: step('shopify', 'checkout_starts'),
      views: function (k) { return step(k, 'visitors'); }, buyers: function (k) { return sprod(k, 'buyers'); },
      rev: function (k) { return sprod(k, 'initial_cents') / 100; },
      initial: skeys.reduce(function (a, k) { return a + sprod(k, 'initial_cents'); }, 0) / 100,
      renewal: skeys.reduce(function (a, k) { return a + sprod(k, 'renewal_cents'); }, 0) / 100,
      refunded: skeys.reduce(function (a, k) { return a + sprod(k, 'refunded_cents'); }, 0) / 100
    };
    m.shop.net = m.shop.initial + m.shop.renewal - m.shop.refunded;
    m.valuePerBuyer = m.buyers ? m.initial / m.buyers : RULES.frontEndPrice;
    return m;
  }

  // Each step's rate against its rule-of-thumb target, plus what closing the gap is worth a month.
  function steps(m) {
    var per = { land: [m.checkouts, m.visitors], close: [m.buyers, m.checkouts], bc: [m.bcBuyers, m.buyers], su: [m.suBuyers, m.bcBuyers], dz: [m.dzBuyers, m.suBuyers] };
    var month = 30 / Math.max(1, m.days);
    var closeRate = m.checkouts ? m.buyers / m.checkouts : 0;
    var value = {
      land: (closeRate || BENCH[1].target) * m.valuePerBuyer,
      close: m.valuePerBuyer,
      bc: 1 + ratio(m.suBuyers, m.bcBuyers || 1) * 297, su: 297 + (ratio(m.dzBuyers, m.suBuyers) || 0) * 199, dz: 199
    };
    return BENCH.map(function (b) {
      var n = per[b.id][0], base = per[b.id][1], rate = ratio(n, base);
      var status = base < 20 ? 'neutral' : rate >= b.target ? 'good' : rate >= b.floor ? 'warning' : 'critical';
      var gap = isFinite(rate) && rate < b.target ? (b.target - rate) * base * month : 0;
      return { id: b.id, label: b.label, target: b.target, floor: b.floor, fix: b.fix, n: n, base: base, rate: rate, status: status,
        extraPerMonth: gap, dollarsPerMonth: gap * (value[b.id] || 0) };
    });
  }

  function funnelVerdict(m) {
    if (!m.paidSource) return ['neutral', m.sourceLabel + ' traffic only', 'This traffic has no ad spend, so there is no Scale or Kill verdict. Revenue, buyers and conversion below are for ' + m.sourceLabel + ' visitors only.'];
    if (!m.spend) return ['neutral', 'No paid traffic in this range', 'Turn on a campaign whose name matches the dashboard filter to get a verdict.'];
    var liq = (m.initial - m.refunded) / m.spend;
    if (liq >= RULES.scaleLiquidation) return ['good', 'SCALE: the funnel pays for its ads', 'Liquidation ' + pct(liq) + '. Raise budget about 20% every 3 days while liquidation holds at 100% or more.'];
    if (liq >= RULES.watchLiquidation) return ['warning', 'OPTIMIZE: close to break-even', 'Liquidation ' + pct(liq) + '. Hold budget and fix the weakest step on the Funnel flow page.'];
    return ['critical', 'FIX OR PAUSE: losing money on ads', 'Liquidation ' + pct(liq) + '. Cut spend marked Kill and fix the front-end conversion first.'];
  }

  // Scale / Keep / Watch / Kill for one campaign, ad set or ad.
  function adVerdict(level, r) {
    var kill = RULES.killSpend[level], liq = ratio(r.net, r.spend);
    if (!r.spend) return ['neutral', 'No spend', ''];
    if (r.spend >= kill && !r.buyers) return ['critical', 'Kill', usd(r.spend) + ' spent, no buyers.'];
    if (liq >= RULES.scaleLiquidation && r.buyers >= 2) return ['good', 'Scale', 'Pays for itself at ' + pct(liq) + '.'];
    if (liq >= RULES.watchLiquidation) return ['good', 'Keep', 'Liquidation ' + pct(liq) + '.'];
    if (r.spend < kill) return ['neutral', 'Watch', 'Under $' + kill + ' spent; too early to judge.'];
    return ['warning', 'Watch', 'Liquidation ' + pct(liq) + '; below ' + pct(RULES.watchLiquidation) + '.'];
  }

  // ---------- theme ----------
  function applyTheme(t) {
    if (t === 'light' || t === 'dark') document.documentElement.setAttribute('data-theme', t); else document.documentElement.removeAttribute('data-theme');
    var b = $('theme'); if (b) b.textContent = 'Theme: ' + (t === 'dark' ? 'Dark' : t === 'light' ? 'Light' : 'Auto');
  }
  var theme = 'auto'; try { theme = localStorage.getItem('bf_theme') || 'auto'; } catch (e) {}
  applyTheme(theme);

  // ---------- sign-in, ranges, loading ----------
  function boot(onData) {
    var key = null, lastRange = '7', source = 'all';
    try { key = sessionStorage.getItem('bf_admin'); lastRange = sessionStorage.getItem('bf_range') || '7'; source = sessionStorage.getItem('bf_source') || 'all'; } catch (e) {}
    var srcSel = $('source');
    if (!SOURCE_LABEL[source]) source = 'all';
    if (srcSel) srcSel.innerHTML = SOURCES.map(function (x) { return '<option value="' + x[0] + '">' + esc(x[1]) + '</option>'; }).join('');
    var api = { key: function () { return key; }, current: null };

    function load(since, until) {
      $('since').value = since; $('until').value = until;
      document.querySelectorAll('[data-range]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.range === lastRange)); });
      try { sessionStorage.setItem('bf_range', lastRange); sessionStorage.setItem('bf_source', source); } catch (e) {}
      if (srcSel) { srcSel.value = source; srcSel.classList.toggle('on', source !== 'all'); }
      return fetch('/api/admin/metrics?since=' + since + '&until=' + until + (source !== 'all' ? '&source=' + source : ''), { headers: { 'x-admin-key': key } })
        .then(function (r) { return r.json().then(function (d) { if (r.status === 401) throw Object.assign(new Error(d.error), { auth: true }); if (!r.ok) throw new Error(d.error || 'Failed'); return d; }); })
        .then(function (d) { api.current = d; onData(d); $('updated').textContent = 'Updated ' + new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); });
    }
    function onErr(e) {
      if (e.auth) { key = null; try { sessionStorage.removeItem('bf_admin'); } catch (x) {} $('app').hidden = true; $('filters').hidden = true; $('login').hidden = false; $('loginErr').textContent = e.message; return; }
      $('warnings').innerHTML = '<div class="warnbox">' + esc(e.message) + '</div>';
    }
    function start() {
      $('login').hidden = true; $('app').hidden = false; $('filters').hidden = false;
      var r = lastRange === 'custom' ? [$('since').value || rangeFor('7')[0], $('until').value || today()] : rangeFor(lastRange);
      load(r[0], r[1]).catch(onErr);
    }
    api.reload = function () { return load($('since').value, $('until').value).catch(onErr); };
    api.post = function (path, body, method) {
      return fetch(path, { method: method || 'POST', headers: { 'x-admin-key': key, 'content-type': 'application/json' }, body: JSON.stringify(body) })
        .then(function (r) { return r.json().then(function (d) { if (!r.ok) throw new Error(d.error || 'Failed'); return d; }); });
    };

    $('login').addEventListener('submit', function (e) {
      e.preventDefault(); key = $('pw').value; $('loginErr').textContent = '';
      try { sessionStorage.setItem('bf_admin', key); } catch (x) {}
      start();
    });
    document.querySelectorAll('[data-range]').forEach(function (b) {
      b.addEventListener('click', function () { lastRange = b.dataset.range; var r = rangeFor(lastRange); load(r[0], r[1]).catch(onErr); });
    });
    api.setSource = function (v) { source = SOURCE_LABEL[v] ? v : 'all'; return api.reload(); };
    if (srcSel) srcSel.addEventListener('change', function () { api.setSource(srcSel.value); });
    $('apply').addEventListener('click', function () { lastRange = 'custom'; load($('since').value, $('until').value).catch(onErr); });
    $('refresh').addEventListener('click', function () {
      var b = $('refresh'); b.disabled = true; b.textContent = '↻ Refreshing…';
      api.reload().then(function () { b.disabled = false; b.textContent = '↻ Refresh'; });
    });
    $('theme').addEventListener('click', function () {
      theme = theme === 'auto' ? 'light' : theme === 'light' ? 'dark' : 'auto';
      try { localStorage.setItem('bf_theme', theme); } catch (e) {}
      applyTheme(theme);
    });
    setInterval(function () { if (key && !document.hidden) api.reload(); }, 5 * 60 * 1000);
    if (key) start();
    return api;
  }

  window.CC = { TZ: TZ, RULES: RULES, BENCH: BENCH, SOURCES: SOURCES, SOURCE_LABEL: SOURCE_LABEL, $: $, money: money, usd: usd, pct: pct, ratio: ratio, esc: esc, badge: badge,
    today: today, addDays: addDays, derive: derive, steps: steps, funnelVerdict: funnelVerdict, adVerdict: adVerdict, boot: boot };
})();
