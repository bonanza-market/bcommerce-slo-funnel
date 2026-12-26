/* Shared funnel runtime: session + attribution, Meta Pixel, event tracking, videos,
   sticky phone CTA, and the one-click upsell flow. Each page sets <body data-step="...">. */
(function () {
  'use strict';
  var STEP = document.body.dataset.step;
  var LS = {
    get: function (k, d) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode */ } }
  };
  var mem = {};
  function store(k, d) { var v = LS.get(k); return v === undefined || v === null ? (mem[k] !== undefined ? mem[k] : d) : v; }
  function save(k, v) { mem[k] = v; LS.set(k, v); }
  function uid() { return (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2)); }

  // ---- session + attribution (last non-empty campaign touch wins) ----
  var session = store('bf_session'); if (!session) { session = uid(); save('bf_session', session); }
  var q = new URLSearchParams(location.search);
  var attr = store('bf_attr', {});
  var KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'fbclid'];
  if (KEYS.some(function (k) { return q.get(k); })) {
    attr = {}; KEYS.forEach(function (k) { if (q.get(k)) attr[k] = q.get(k); });
    attr.landing = location.href; save('bf_attr', attr);
  }
  var state = store('bf_state', { purchases: {}, declined: {} });
  function setState(patch) { state = Object.assign({}, state, patch); save('bf_state', state); }

  function cookie(name) { var m = document.cookie.match('(?:^|; )' + name + '=([^;]*)'); return m ? decodeURIComponent(m[1]) : null; }
  function fbc() { return cookie('_fbc') || (attr.fbclid ? 'fb.1.' + Date.now() + '.' + attr.fbclid : null); }

  // ---- config ----
  var configP = fetch('/api/config').then(function (r) { return r.json(); }).catch(function () { return {}; });

  // ---- Meta Pixel ----
  var TEST_MODE = false, CONVERSIONS = { Purchase: 1, Subscribe: 1, InitiateCheckout: 1 };
  function pixel() {
    if (!window.fbq) return;
    if (TEST_MODE && arguments[0] === 'track' && CONVERSIONS[arguments[1]]) return;   // test payments never train the ads
    window.fbq.apply(null, arguments);
  }
  var PAGE_ID = uid();
  // Page step -> [offer name, price, offer key] for Meta's ViewContent and the "already bought" skip.
  var OFFER_INFO = { blueprint: ['Personalized Growth Blueprint', 47, 'blueprint'], bcommerce: ['bCommerce Platform', 1, 'bcommerce'],
    setup: ['bCommerce Professional Setup', 297, 'setup'], design: ['bCommerce Custom Design', 199, 'design'],
    shopify: ['Growth Plan + Expert Review', 97, 'blueprint'], 'shopify-bcommerce': ['bCommerce Platform', 1, 'bcommerce'], 'shopify-setup': ['bCommerce Professional Setup', 297, 'setup'],
    'shopify-setup-plan': ['bCommerce Professional Setup (3 payments)', 99, 'setup_plan'],
    'shopify-design': ['Premium Store Design', 197, 'premium_design'], 'shopify-refresh': ['Store Design Refresh', 97, 'refresh'],
    start: ['bCommerce Platform', 1, 'bcommerce'], 'start-setup': ['bCommerce Professional Setup', 297, 'setup'], 'start-design': ['bCommerce Custom Design', 199, 'design'] };
  // Which funnel this visitor is in: the page says so, or the checkout they paid at remembered it.
  var FUNNEL = document.body.dataset.funnel || state.funnel || 'blueprint';
  configP.then(function (cfg) {
    TEST_MODE = !!cfg.testMode;
    // Team outreach links (?utm_source=outreach) are kept out of Meta; /start from an ad is tracked like any ad funnel.
    if (!cfg.pixelId || document.body.dataset.noPixel === 'true' || (FUNNEL === 'outreach' && attr.utm_source === 'outreach')) return;
    /* eslint-disable */
    !function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');
    /* eslint-enable */
    // Advanced matching: a stable visitor id always, plus the buyer's hashed details once they have checked out.
    window.fbq('init', cfg.pixelId, Object.assign({ external_id: session }, state.am || {}));
    window.fbq('track', 'PageView', {}, { eventID: 'pv-' + PAGE_ID });
    var vc = OFFER_INFO[STEP];
    if (vc) window.fbq('track', 'ViewContent', { content_name: vc[0], content_ids: [vc[2]], content_type: 'product', value: vc[1], currency: 'USD' }, { eventID: 'vc-' + PAGE_ID });
  });

  // ---- first-party events ----
  function track(name, meta, extra) {
    var body = JSON.stringify(Object.assign({ session: session, step: STEP, name: name, attribution: attr, meta: meta || {} }, extra || {}));
    try {
      if (navigator.sendBeacon && navigator.sendBeacon('/api/track', new Blob([body], { type: 'application/json' }))) return;
    } catch (e) { /* fall through */ }
    fetch('/api/track', { method: 'POST', headers: { 'content-type': 'application/json' }, body: body, keepalive: true }).catch(function () {});
  }

  function post(url, body) {
    return fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { if (!r.ok) { var e = new Error(d.error || 'Something went wrong.'); e.status = r.status; throw e; } return d; }); });
  }

  var stripeP;
  function loadStripe() {
    if (stripeP) return stripeP;
    stripeP = configP.then(function (cfg) {
      if (!cfg.stripePublishableKey) throw new Error('Payments are not configured yet.');
      return new Promise(function (res, rej) {
        if (window.Stripe) return res(window.Stripe(cfg.stripePublishableKey));
        var s = document.createElement('script'); s.src = 'https://js.stripe.com/v3/';
        s.onload = function () { res(window.Stripe(cfg.stripePublishableKey)); };
        s.onerror = function () { rej(new Error('Could not load the secure payment form. Check your connection and refresh.')); };
        document.head.appendChild(s);
      });
    });
    return stripeP;
  }

  function purchased(product, orderId, value, name) {
    var p = Object.assign({}, state.purchases); p[product] = { orderId: orderId, value: value, at: Date.now() };
    setState({ purchases: p });
    var data = { value: value, currency: 'USD', content_name: name, content_ids: [product], content_type: 'product', num_items: 1, order_id: orderId };
    pixel('track', 'Purchase', data, { eventID: orderId });
    if (product === 'bcommerce') pixel('track', 'Subscribe', { value: value, currency: 'USD', content_name: name, content_ids: [product], content_type: 'product' }, { eventID: 'sub-' + orderId });
  }

  // ---- buttons: busy state + status messages ----
  function busy(btn, on, label) {
    var lbl = btn.querySelector('.lbl');
    if (on) {
      btn.dataset.was = lbl ? lbl.textContent : ''; btn.setAttribute('aria-busy', 'true'); btn.disabled = true;
      var sp = document.createElement('span'); sp.className = 'spin'; btn.insertBefore(sp, btn.firstChild);
      if (lbl && label) lbl.textContent = label;
    } else {
      btn.removeAttribute('aria-busy'); btn.disabled = false;
      var s = btn.querySelector('.spin'); if (s) s.remove();
      if (lbl && btn.dataset.was) lbl.textContent = btn.dataset.was;
    }
  }
  function showStatus(el, kind, text) { if (!el) return; el.className = 'status ' + kind; el.textContent = text; el.hidden = false; }

  // ---- one-click charges on the card saved at checkout (order bumps and upsell pages) ----
  var nonce = uid();
  function charge(offer, name) {
    if (!state.token) return Promise.reject(new Error('We could not find your order in this browser. Please contact support.'));
    var base = { token: state.token, offer: offer, nonce: nonce, sourceUrl: location.href };
    return post('/api/upsell', base).then(function (res) {
      if (!res.requiresAction) return res;
      return loadStripe().then(function (stripe) { return stripe.handleNextAction({ clientSecret: res.clientSecret }); })
        .then(function (r) { if (r.error) throw new Error(r.error.message); return post('/api/upsell', Object.assign({}, base, { confirm: res.confirm })); });
    }).then(function (res) {
      if (!res.already) purchased(offer, res.orderId, res.value, name);
      else { var p = Object.assign({}, state.purchases); p[offer] = p[offer] || { orderId: res.orderId, value: res.value, at: Date.now() }; setState({ purchases: p }); }
      return res;
    });
  }

  // Where a buyer goes next. Anything already bought (at checkout or on a page) is skipped; a "no thanks"
  // ends that branch, so only people who keep buying see the next offer.
  //   $1 bCommerce: every Blueprint buyer who has not bought or declined it
  //   $297 Setup:   bCommerce buyers only
  //   $199 Design:  Setup buyers only
  // Shopify operator funnel (/shopify):
  //   $1 bCommerce -> $297 Setup -> if declined, Setup in 3 x $99 -> $197 Premium Design -> if declined, $97 Refresh -> welcome
  function nextPage() {
    var p = state.purchases || {}, d = state.declined || {};
    if (FUNNEL === 'shopify') {
      var hasSetup = p.setup || p.setup_plan, hasDesign = p.premium_design || p.refresh;
      if (!p.bcommerce && !d.bcommerce) return '/shopify-bcommerce';
      if (!hasSetup && !d.setup) return '/shopify-setup';
      if (!hasSetup && !d.setup_plan) return '/shopify-setup-plan';
      if (!hasDesign && !d.premium_design) return '/shopify-design';
      if (!hasDesign && !d.refresh) return '/shopify-refresh';
      return '/shopify-welcome';
    }
    if (FUNNEL === 'outreach') {          // /start: $1 front end (+ $47 Blueprint bump), then Setup, then Design
      if (!p.setup && !d.setup) return '/start-setup';
      if (!p.design && !d.design) return '/start-design';
      return '/start-welcome';
    }
    if (!p.bcommerce && !d.bcommerce) return '/bcommerce';
    if (p.bcommerce && !p.setup && !d.setup) return '/setup';
    if (p.setup && !p.design && !d.design) return '/design';
    return '/thank-you';
  }

  function upsell(offer, opts) {
    var buttons = document.querySelectorAll('[data-act="accept"]');
    var statusEls = document.querySelectorAll('[data-buy] .status');
    buttons.forEach(function (b) { busy(b, true, 'Adding to your order'); });
    statusEls.forEach(function (s) { s.hidden = true; });
    charge(offer, opts.name).then(function () {
      statusEls.forEach(function (s) { showStatus(s, 'good', opts.success); });
      setTimeout(function () { location.href = nextPage(); }, 900);
    }).catch(function (e) {
      track('upsell_error', { offer: offer, message: String(e.message).slice(0, 200) });
      buttons.forEach(function (b) { busy(b, false); });
      statusEls.forEach(function (s) { showStatus(s, 'bad', e.message); });
    });
  }

  function wireUpsell(offer, opts) {
    document.addEventListener('click', function (e) {
      var b = e.target.closest('[data-act]'); if (!b) return;
      if (b.dataset.act === 'accept') { e.preventDefault(); if (b.getAttribute('aria-busy') !== 'true') upsell(offer, opts); }
      if (b.dataset.act === 'decline') {
        e.preventDefault(); track('decline', { offer: offer });
        var d = Object.assign({}, state.declined); d[offer] = true; setState({ declined: d });
        location.href = nextPage();
      }
    });
  }

  // ---- videos: set data-src to a YouTube/Vimeo/Wistia embed URL when ready ----
  // Drive's player needs its own click, so Drive videos are embedded straight away. A click into a
  // cross-origin player blurs this window with the iframe focused; that is counted as a play.
  var playTracked = {};
  window.addEventListener('blur', function () {
    var a = document.activeElement, box = a && a.tagName === 'IFRAME' && a.closest('[data-video]');
    if (box && !playTracked[box.dataset.video]) { playTracked[box.dataset.video] = true; track('video_play', { video: box.dataset.video }); }
  });
  document.querySelectorAll('[data-video]').forEach(function (v) {
    // Wistia web component: the player is already in the page; count its first play.
    var wp = v.querySelector('wistia-player');
    if (wp) {
      v.style.cursor = 'auto';
      wp.addEventListener('play', function () { if (!playTracked[v.dataset.video]) { playTracked[v.dataset.video] = true; track('video_play', { video: v.dataset.video }); } });
      return;
    }
    var src = v.dataset.src;
    if (src && /drive\.google\.com\/file\//.test(src)) {
      var fr = document.createElement('iframe');
      fr.src = src; fr.allow = 'autoplay; fullscreen'; fr.allowFullscreen = true; fr.loading = 'lazy';
      fr.title = v.getAttribute('aria-label') || 'Video';
      v.innerHTML = ''; v.classList.add('playing'); v.removeAttribute('role'); v.removeAttribute('tabindex'); v.appendChild(fr);
      return;
    }
    if (!src) {
      if (!v.querySelector('img')) { v.classList.add('soon'); v.innerHTML = '<span class="soon-label">Video coming soon</span>'; v.removeAttribute('role'); v.removeAttribute('tabindex'); return; }
      var cap = v.querySelector('.cap');
      v.addEventListener('click', function () { if (cap) cap.textContent = 'Video coming soon'; });
      return;
    }
    function play() {
      if (v.querySelector('iframe')) return;
      track('video_play', { video: v.dataset.video });
      var f = document.createElement('iframe');
      f.src = src + (src.indexOf('?') > -1 ? '&' : '?') + 'autoplay=1';
      f.allow = 'autoplay; fullscreen; picture-in-picture'; f.allowFullscreen = true; f.title = v.getAttribute('aria-label') || 'Video';
      v.innerHTML = ''; v.classList.add('playing'); v.appendChild(f);
    }
    v.addEventListener('click', play);
    v.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); play(); } });
  });

  // ---- how far down the page they read (25/50/75/100%), once each per page view ----
  var scrollMarks = [25, 50, 75, 100], scrollSent = {};
  function onScroll() {
    var h = document.documentElement.scrollHeight - window.innerHeight; if (h <= 0) return;
    var p = Math.min(100, Math.round((window.scrollY / h) * 100));
    scrollMarks.forEach(function (m) { if (p >= (m === 100 ? 95 : m) && !scrollSent[m]) { scrollSent[m] = true; track('scroll', { pct: m }); } });
  }
  var scrollT = null;
  window.addEventListener('scroll', function () { if (!scrollT) scrollT = setTimeout(function () { scrollT = null; onScroll(); }, 400); }, { passive: true });

  // ---- gentle fade-up of sections as they scroll in (skipped for reduced motion) ----
  if ('IntersectionObserver' in window && !(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches)) {
    var rvEls = document.querySelectorAll('.sec .h2, .sec .lead, .sec .eyebrow, .area, .stage, .box, .qlist li, .stepper li, .question, .bp, .lt, .mod, .card3, .faq details, .closer');
    if (rvEls.length) {
      document.documentElement.classList.add('reveal-on');
      var rvFired = false;
      var rvIo = new IntersectionObserver(function (es) {
        rvFired = true;
        es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); rvIo.unobserve(e.target); } });
      }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
      rvEls.forEach(function (el, i) {
        el.classList.add('rv');
        var sib = el.parentElement ? Array.prototype.indexOf.call(el.parentElement.children, el) : 0;
        el.style.transitionDelay = Math.min(sib, 6) * 60 + 'ms';
        rvIo.observe(el);
      });
      // Safety net: if the observer never reports (old or unusual browsers), show everything.
      setTimeout(function () { if (!rvFired) rvEls.forEach(function (el) { el.classList.add('in'); }); }, 2500);
    }
  }

  // ---- sticky phone CTA once the offer card scrolls away ----
  var sticky = document.getElementById('sticky'), offerCard = document.getElementById('offer');
  var heroCta = document.querySelector('.hero-cta');
  if (sticky && offerCard && 'IntersectionObserver' in window) {
    var seen = { hero: true, offer: false, heroPast: false };
    var paint = function () {
      var on = !seen.offer && (heroCta ? (!seen.hero && seen.heroPast) : seen.offerPast);
      sticky.classList.toggle('on', on); sticky.setAttribute('aria-hidden', String(!on));
    };
    new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        if (e.target === offerCard) { seen.offer = e.isIntersecting; seen.offerPast = !e.isIntersecting && e.boundingClientRect.top < 0; }
        else { seen.hero = e.isIntersecting; seen.heroPast = !e.isIntersecting && e.boundingClientRect.top < 0; }
      });
      paint();
    }).observe(offerCard);
    if (heroCta) new IntersectionObserver(function (es) { seen.hero = es[0].isIntersecting; seen.heroPast = !es[0].isIntersecting && es[0].boundingClientRect.top < 0; paint(); }).observe(heroCta);
  }

  // Upsell pages need the order from step 1; ?preview=1 lets you look at them without buying.
  var preview = q.get('preview') === '1';
  if (document.body.dataset.needsOrder === 'true' && !state.token && !preview) { location.replace(FUNNEL === 'shopify' ? '/shopify' : FUNNEL === 'outreach' ? '/start' : '/blueprint'); return; }
  // Already bought this offer (e.g. as an order bump at checkout): skip straight past it.
  var OFFER_KEY = OFFER_INFO[STEP] && OFFER_INFO[STEP][2];
  if (OFFER_KEY && OFFER_KEY !== 'blueprint' && (state.purchases || {})[OFFER_KEY] && !preview) { location.replace(nextPage()); return; }

  // Page view (first-party + server-side Meta copy). Waits briefly for the Pixel's _fbp cookie so the
  // server event carries it; sends immediately if the visitor leaves first.
  var pvSent = false;
  function sendPageView() {
    if (pvSent) return; pvSent = true;
    track('page_view', { path: location.pathname, ref: document.referrer ? document.referrer.slice(0, 200) : undefined },
      { pageId: PAGE_ID, fbp: cookie('_fbp'), fbc: fbc(), token: state.token || undefined, url: location.href });
  }
  (function waitFbp(tries) { if (cookie('_fbp') || tries <= 0) return sendPageView(); setTimeout(function () { waitFbp(tries - 1); }, 150); })(10);
  window.addEventListener('pagehide', sendPageView);

  window.Funnel = {
    step: STEP, funnel: FUNNEL, session: session, attribution: attr, preview: preview,
    state: function () { return state; }, setState: setState,
    track: track, post: post, pixel: pixel, loadStripe: loadStripe, purchased: purchased,
    busy: busy, showStatus: showStatus, wireUpsell: wireUpsell, charge: charge, nextPage: nextPage, fbc: fbc, cookie: cookie, uid: uid, config: configP
  };
})();
