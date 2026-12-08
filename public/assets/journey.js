/* Buyer journey panel for /admin: click anyone in Signups to see every step they took, in order.
   Data: /api/admin/journey?id=<customer id> (customer_journey() in the database). */
(function () {
  'use strict';
  var C = window.CC, esc = C.esc, TZ = C.TZ;
  var PAGE = { blueprint: '$47 Blueprint page', bcommerce: '$1 bCommerce offer', setup: '$297 Setup offer', design: '$199 Design offer', 'thank-you': 'thank-you page' };
  var PRODUCT = { blueprint: '$47 Blueprint', bcommerce: '$1 bCommerce', setup: '$297 Setup', design: '$199 Design' };
  var GHL = { checkout_started: 'Checkout', purchase: 'Purchase', renewal: 'Renewal', refund: 'Refund', subscription_canceled: 'Canceled' };
  var SCROLL = { 25: 'Read a quarter of the way down', 50: 'Read halfway down', 75: 'Read three-quarters down', 100: 'Read to the bottom' };
  // Scroll depth, typed email and Pay clicks are tracked from this date; earlier visitors have no such rows.
  var DEEP_SINCE = '2026-12-09T00:00:00Z';
  var VISIT_GAP = 30 * 60 * 1000;

  var dlg = document.getElementById('jr'), body = document.getElementById('jrBody');
  var fmt = new Intl.DateTimeFormat('en-US', { timeZone: TZ, month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', second: '2-digit' });
  var money = function (c) { return '$' + (c / 100).toFixed(2); };
  function dur(ms) {
    var s = Math.max(0, Math.round(ms / 1000));
    if (s < 60) return s + 's';
    var m = Math.floor(s / 60); if (m < 60) return m + 'm ' + (s % 60) + 's';
    var h = Math.floor(m / 60); if (h < 48) return h + 'h ' + (m % 60) + 'm';
    return Math.floor(h / 24) + 'd ' + (h % 24) + 'h';
  }
  function chip(t, kind) { return '<span class="jr-chip' + (kind ? ' ' + kind : '') + '">' + esc(t) + '</span>'; }

  // Where an order was bought: the main checkout, the order bump box at checkout, or the offer's own next page.
  // Saw that offer's own page before paying = next page; paid without ever seeing it = order bump. Works for old orders too.
  var HOW = { main: 'Main offer at checkout', bump: 'Order bump: ticked the box at checkout', page: 'On the next page (one-click upsell)', unknown: null };
  function where(j, o) {
    if (o.product === 'blueprint') return 'main';
    var t = new Date(o.at).getTime(), ev = j.events || [], before = function (e) { return new Date(e.at).getTime() <= t; };
    if (ev.some(function (e) { return e.name === 'bump_purchase' && (e.meta || {}).offer === o.product; })) return 'bump';
    if (ev.some(function (e) { return e.name === 'page_view' && e.step === o.product && before(e); })) return 'page';
    if (ev.some(function (e) { return e.name === 'page_view' && e.step === 'blueprint' && before(e); })) return 'bump';
    return 'unknown';
  }

  // One timeline row per tracked event, order, GHL signal and booking.
  function rows(j) {
    var out = [], first = true, adLabel = j.ad && j.ad.ad;
    (j.events || []).forEach(function (e) {
      var m = e.meta || {}, page = PAGE[e.step] || e.step, t = null, sub = null;
      switch (e.name) {
        case 'page_view':
          t = e.step === 'blueprint' ? 'Opened the $47 Blueprint page' : e.step === 'thank-you' ? 'Reached the thank-you page' : 'Saw the ' + page;
          if (first) { sub = 'From: ' + (adLabel || (m.ref ? m.ref.replace(/^https?:\/\//, '').replace(/\/$/, '') : 'no tag (direct)')); first = false; }
          break;
        case 'checkout_start': t = 'Opened checkout'; break;
        case 'checkout_close': t = 'Closed checkout'; break;
        case 'email_typed': t = 'Typed their email'; break;
        case 'pay_click': t = 'Pressed Pay'; break;
        case 'payment_error': t = 'Payment failed'; sub = m.message || null; break;
        case 'upsell_error': t = 'One-click payment failed'; sub = (PRODUCT[m.offer] || m.offer || '') + (m.message ? ': ' + m.message : ''); break;
        case 'decline': t = 'Said No to the ' + (PAGE[m.offer] || m.offer || page); break;
        case 'bump_on': t = 'Ticked the ' + (PRODUCT[m.offer] || m.offer) + ' add-on'; break;
        case 'bump_off': t = 'Unticked the ' + (PRODUCT[m.offer] || m.offer) + ' add-on'; break;
        case 'bump_purchase': return;                       // the order row shows it
        case 'video_play': t = 'Played the video'; sub = 'On the ' + page; break;
        case 'video_25': case 'video_50': case 'video_75': case 'video_95': t = 'Watched ' + e.name.slice(6) + '% of the video'; break;
        case 'scroll': t = SCROLL[m.pct] || 'Scrolled ' + m.pct + '%'; if (e.step !== 'blueprint') sub = 'On the ' + page; break;
        case 'cta_click': t = 'Clicked a button'; break;
        default: t = e.name;
      }
      out.push({ at: e.at, t: t, sub: sub });
    });
    (j.orders || []).forEach(function (o) {
      var how = o.kind === 'renewal' ? 'Monthly renewal' : HOW[where(j, o)];
      out.push({ at: o.at, paid: true, t: (o.kind === 'renewal' ? 'Renewed ' : 'Paid ') + money(o.amount_cents) + ': ' + (PRODUCT[o.product] || o.product),
        sub: [how, o.refunded_cents ? 'Refunded ' + money(o.refunded_cents) : null].filter(Boolean).join(' · ') || null });
    });
    (j.ghl || []).forEach(function (g) {
      out.push({ at: g.at, t: (g.ok ? 'Sent to GHL: ' : 'GHL failed: ') + (GHL[g.event] || g.event), bad: !g.ok, sub: g.ok ? null : 'HTTP ' + (g.status || '?') });
    });
    (j.bookings || []).forEach(function (b) { out.push({ at: b.at, t: 'Booked a call', paid: true }); });
    return out.sort(function (a, b) { return new Date(a.at) - new Date(b.at); });
  }

  function summary(j) {
    var c = j.customer || {}, ev = j.events || [], orders = j.orders || [], chips = [];
    var loc = [c.city, c.region, c.country].filter(Boolean).join(', ');
    if (loc) chips.push(chip(loc));
    var dev = (j.first_touch && j.first_touch.device) || (/mobi|android|iphone|ipad/i.test(c.user_agent || '') ? 'mobile' : c.user_agent ? 'desktop' : null);
    if (dev) chips.push(chip(dev === 'mobile' ? 'Phone' : 'Computer'));
    if (j.ad && j.ad.campaign) chips.push(chip('Campaign: ' + j.ad.campaign));
    if (j.ad && j.ad.adset) chips.push(chip('Ad set: ' + j.ad.adset));
    if (j.ad && j.ad.ad) chips.push(chip('Ad: ' + j.ad.ad));
    if (!j.ad) chips.push(chip('Source: ' + (C.SOURCE_LABEL[c.source] || c.utm_source || 'Direct / no tag')));

    var flags = [], ghl = j.ghl || [];
    if (ghl.length) flags.push(ghl.some(function (g) { return g.ok; }) ? chip('✓ Sent to GHL', 'ok') : chip('✕ GHL failed', 'bad'));
    if (ghl.some(function (g) { return !g.ok; }) && ghl.some(function (g) { return g.ok; })) flags.push(chip('Some GHL signals failed', 'bad'));
    if (j.subscription) flags.push(chip('bCommerce: ' + j.subscription.status, j.subscription.status === 'active' ? 'ok' : ''));
    if ((j.bookings || []).length) flags.push(chip('✓ Booked a call', 'ok'));

    var how = [], start = ev.length ? new Date(ev[0].at) : null, buy = orders.filter(function (o) { return o.kind === 'initial'; })[0];
    if (start && buy) how.push(chip('Bought ' + dur(new Date(buy.at) - start) + ' after first landing'));
    else if (!buy) how.push(chip('Has not paid', 'bad'));
    var visits = 0, last = 0;
    ev.forEach(function (e) { var t = new Date(e.at).getTime(); if (e.name === 'page_view' && (!last || t - last > VISIT_GAP)) visits++; last = t; });
    if (visits) how.push(chip(visits + (visits === 1 ? ' visit' : ' visits')));
    var bp = ev.filter(function (e) { return e.step === 'blueprint'; });
    if (bp.length) how.push(chip(bp.some(function (e) { return e.name === 'video_play'; }) ? 'Played the video' : 'Did not choose to watch the video'));
    var deep = start && start.toISOString() >= DEEP_SINCE;
    var maxScroll = bp.reduce(function (a, e) { return e.name === 'scroll' ? Math.max(a, Number(e.meta && e.meta.pct) || 0) : a; }, 0);
    if (maxScroll) how.push(chip(maxScroll >= 100 ? 'Read to the bottom' : 'Read ' + maxScroll + '% of the page'));
    else if (deep && bp.length) how.push(chip('Stayed near the top'));
    orders.forEach(function (o) {
      if (o.kind !== 'initial' || o.product === 'blueprint') return;
      var w = where(j, o);
      if (w === 'bump') how.push(chip((PRODUCT[o.product] || o.product) + ': order bump', 'ok'));
      if (w === 'page') how.push(chip((PRODUCT[o.product] || o.product) + ': next page', 'ok'));
    });
    var declines = ev.filter(function (e) { return e.name === 'decline'; }).length;
    if (declines) how.push(chip('Said No ' + declines + (declines === 1 ? ' time' : ' times')));
    return '<div class="jr-chips">' + chips.join('') + '</div>' + (flags.length ? '<div class="jr-chips">' + flags.join('') + '</div>' : '') +
      '<div class="jr-chips">' + how.join('') + '</div>' +
      (!deep && start ? '<p class="jr-note">Scroll depth, typed email and Pay clicks are tracked from Dec 9, so this earlier visit shows fewer steps.</p>' : '');
  }

  function render(j) {
    var c = j.customer || {}, paid = (j.orders || []).reduce(function (a, o) { return a + o.amount_cents - (o.refunded_cents || 0); }, 0);
    var list = rows(j), prev = null;
    body.innerHTML = '<h2 id="jrName">' + esc(c.name || 'No name') + '</h2>' +
      '<p class="jr-sub">' + (c.email ? '<a href="mailto:' + esc(c.email) + '">' + esc(c.email) + '</a>' : '–') + (c.phone ? ' · ' + esc(c.phone) : '') + ' · ' + money(paid) + ' paid</p>' +
      summary(j) +
      (list.length ? '<ol class="jr-tl">' + list.map(function (r) {
        var t = new Date(r.at), d = prev ? '+' + dur(t - prev) : 'start'; prev = t;
        return '<li class="' + (r.paid ? 'paid' : r.bad ? 'bad' : '') + '"><span class="jr-when">' + esc(fmt.format(t)) + '</span>' +
          '<span class="jr-what"><b>' + esc(r.t) + '</b>' + (r.sub ? '<small>' + esc(r.sub) + '</small>' : '') + '</span><span class="jr-d">' + d + '</span></li>';
      }).join('') + '</ol>' : '<p class="empty">No page activity was recorded for this person.</p>');
  }

  function open(id, app) {
    body.innerHTML = '<p class="empty">Loading journey…</p>';
    if (!dlg.open) dlg.showModal();
    fetch('/api/admin/journey?id=' + encodeURIComponent(id), { headers: { 'x-admin-key': app.key() } })
      .then(function (r) { return r.json().then(function (d) { if (!r.ok) throw new Error(d.error || 'Failed'); return d; }); })
      .then(render)
      .catch(function (e) { body.innerHTML = '<p class="empty">Could not load this journey: ' + esc(e.message) + '</p>'; });
  }
  dlg.addEventListener('click', function (e) {
    if (e.target.closest('[data-jr-close]') || e.target === dlg) dlg.close();
  });
  window.Journey = { open: open, _rows: rows, _summary: summary, _where: where };
})();
