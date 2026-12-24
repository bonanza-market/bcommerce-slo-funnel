/* $47 Blueprint checkout dialog: Stripe Payment Element, card saved for the one-click upsells. */
(function () {
  if (!window.Funnel) return;
  var F = window.Funnel, form = document.getElementById('checkout'), btn = document.getElementById('pay');
  if (!form) return;
  // Price and offer variant come from the page: <body data-price-cents="4700" data-variant="standard">.
  var CENTS = Number(document.body.dataset.priceCents || 4700), VARIANT = document.body.dataset.variant || 'standard';
  // What the main item is called: <body data-product-name="..." data-product-short="...">.
  var PRODUCT = document.body.dataset.productName || 'Personalized Growth Blueprint', SHORT = document.body.dataset.productShort || 'Blueprint';
  var HOME = location.pathname;
  var statusEl = form.querySelector('[data-buy] .status'), stripe, elements;

  // ---- checkout dialog: the form only appears once someone chooses to buy ----
  var co = document.getElementById('co'), lastFocus = null, opened = false;
  var IC_ID = 'ic-' + F.session;
  function openCheckout(e) {
    if (e) e.preventDefault();
    lastFocus = document.activeElement;
    co.hidden = false; document.body.classList.add('co-open');
    requestAnimationFrame(function () { co.classList.add('in'); });
    if (!opened) {
      opened = true;
      F.track('checkout_start');
      F.pixel('track', 'InitiateCheckout', { value: CENTS / 100, currency: 'USD', content_name: PRODUCT, content_ids: ['blueprint'], content_type: 'product', num_items: 1 }, { eventID: IC_ID });
    }
    mountStripe();
    // On phones, don't pop the keyboard: it would cover the one-tap Apple Pay / Google Pay button.
    if (!matchMedia('(pointer: coarse)').matches) setTimeout(function () { document.getElementById('f-name').focus(); }, 60);
  }
  function closeCheckout() {
    if (btn.getAttribute('aria-busy') === 'true') return;      // never close mid-payment
    co.classList.remove('in'); document.body.classList.remove('co-open');
    setTimeout(function () { co.hidden = true; }, 180);
    if (lastFocus && lastFocus.focus) lastFocus.focus();
    F.track('checkout_close');
  }
  // Typed a valid email (once): shows in the buyer journey as "Typed their email".
  var emailSent = false, emailEl = document.getElementById('f-email');
  if (emailEl) emailEl.addEventListener('change', function () {
    var em = emailEl.value.trim();
    if (!emailSent && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(em)) {
      // The contact rides along (not stored with the event) so GHL can email them later if they do not finish paying.
      emailSent = true;
      F.track('email_typed', {}, { lead: { email: em, name: document.getElementById('f-name').value.trim(),
        phone: document.getElementById('f-phone').value.trim() } });
    }
  });
  // Which fields people actually tap, once each, so we can see where they stop.
  var seen = {};
  function focused(f) { if (seen[f]) return; seen[f] = 1; F.track('field_focus', { field: f }); }
  ['f-name', 'f-email', 'f-phone'].forEach(function (id) {
    var el = document.getElementById(id); if (el) el.addEventListener('focus', function () { focused(id.slice(2)); });
  });
  // A direct link to checkout (e.g. /shopify#checkout, for emails and DMs) opens it straight away.
  if (location.hash === '#checkout') setTimeout(function () { openCheckout(); }, 250);
  document.addEventListener('click', function (e) {
    if (e.target.closest('[data-open-checkout]')) openCheckout(e);
    else if (e.target.closest('[data-close-checkout]')) closeCheckout();
  });
  document.addEventListener('keydown', function (e) {
    if (co.hidden) return;
    if (e.key === 'Escape') closeCheckout();
    if (e.key === 'Tab') {                                       // keep focus inside the dialog
      var f = co.querySelectorAll('button, input, [tabindex]:not([tabindex="-1"]), iframe');
      if (!f.length) return;
      var first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  });

  function fail(msg) { F.busy(btn, false); F.showStatus(statusEl, 'bad', msg); F.track('payment_error', { message: String(msg).slice(0, 200) }); }

  // ---- order bumps: live total + button label ----
  var bumpBoxes = Array.prototype.slice.call(form.querySelectorAll('[data-bump]'));
  var payLbl = btn.querySelector('.lbl'), PAY_TEXT = payLbl.textContent;
  var totalEl = document.getElementById('co-total'), noteEl = document.getElementById('co-note'), NOTE_TEXT = noteEl ? noteEl.textContent : '';
  function chosenBumps() { return bumpBoxes.filter(function (b) { return b.checked; }).map(function (b) { return b.dataset.bump; }); }
  function money(c) { return '$' + (c % 100 ? (c / 100).toFixed(2) : String(c / 100)); }
  function refreshTotal() {
    var picked = bumpBoxes.filter(function (b) { return b.checked; });
    var total = CENTS + picked.reduce(function (t, b) { return t + Number(b.dataset.cents); }, 0);
    if (totalEl) totalEl.textContent = money(total);
    if (noteEl) noteEl.textContent = picked.length
      ? 'Today: ' + SHORT + ' ' + money(CENTS) + picked.map(function (b) { return ' + ' + b.dataset.label; }).join('') +
        (picked.some(function (b) { return b.dataset.bump === 'bcommerce'; }) ? ' · bCommerce is then $39.99/mo after 12 months, cancel any time' : '')
      : NOTE_TEXT;
    if (btn.getAttribute('aria-busy') !== 'true') payLbl.textContent = picked.length ? 'Complete My Order: ' + money(total) + ' today' : PAY_TEXT;
  }
  bumpBoxes.forEach(function (b) {
    b.addEventListener('change', function () { refreshTotal(); F.track(b.checked ? 'bump_on' : 'bump_off', { offer: b.dataset.bump }); });
  });

  // Finish the order: save the card for one-click upsells, record it, fire Purchase, charge any ticked bumps,
  // then go to the next offer they have not bought yet.
  var contact = {};
  function complete(paymentIntentId, bumps) {
    return F.post('/api/checkout-complete', { paymentIntentId: paymentIntentId, sourceUrl: location.href }).then(function (r) {
      F.setState({ token: r.token, am: r.am || {}, contact: { name: contact.name, email: contact.email, phone: contact.phone }, purchases: {}, declined: {}, pendingBumps: null,
        funnel: document.body.dataset.funnel || 'blueprint' });
      F.purchased('blueprint', r.orderId, r.value, PRODUCT);
      var failed = [];
      var chain = Promise.resolve();
      (bumps || []).forEach(function (offer) {
        var box = form.querySelector('[data-bump="' + offer + '"]');
        chain = chain.then(function () {
          F.showStatus(statusEl, 'info', SHORT + ' paid. Adding ' + (box ? box.dataset.label : offer) + '…');
          return F.charge(offer, box ? box.dataset.name : offer).then(function () { F.track('bump_purchase', { offer: offer }); })
            .catch(function (e) { failed.push(offer); F.track('upsell_error', { offer: offer, bump: true, message: String(e.message).slice(0, 200) }); });
        });
      });
      return chain.then(function () {
        F.showStatus(statusEl, failed.length ? 'info' : 'good', failed.length
          ? (document.body.dataset.funnel === 'shopify'
            ? 'Your ' + SHORT + ' is paid. We could not add one extra item. Email us and we will add it for you.'
            : 'Your Blueprint is paid. We could not add one extra item, so you can try it again on the next page.')
          : 'Payment received. Taking you to your next step…');
        setTimeout(function () { location.href = F.nextPage(); }, failed.length ? 1800 : 300);
      });
    });
  }

  // Coming back from a bank redirect (rare for cards).
  var q = new URLSearchParams(location.search);
  if (q.get('payment_intent') && q.get('redirect_status') === 'succeeded') {
    openCheckout(); F.busy(btn, true, 'Confirming your payment');
    complete(q.get('payment_intent'), (F.state().pendingBumps || [])).catch(function (e) { fail(e.message); });
  }

  // Create the order on our server, then confirm the payment with Stripe. Used by the card form and by Apple Pay / Google Pay.
  function pay(who, bumps, confirmExtra) {
    contact = who;
    F.setState({ pendingBumps: bumps });
    return F.post('/api/checkout', { session: F.session, name: who.name, email: who.email, phone: who.phone, attribution: F.attribution,
      variant: VARIANT, fbp: F.cookie('_fbp'), fbc: F.fbc(), landingUrl: F.attribution.landing || location.href, sourceUrl: location.href, eventId: IC_ID
    }).then(function (r) {
      return stripe.confirmPayment({ elements: elements, clientSecret: r.clientSecret, redirect: 'if_required',
        confirmParams: Object.assign({ return_url: location.origin + HOME }, confirmExtra || {}) });
    }).then(function (r) {
      if (r.error) throw new Error(r.error.message);
      if (r.paymentIntent.status !== 'succeeded') throw new Error('Your payment is still processing. Please wait a moment and refresh.');
      return complete(r.paymentIntent.id, bumps);
    });
  }

  // Apple Pay / Google Pay: one tap, no typing. Shown only on devices that have a wallet set up.
  function mountWallets() {
    var box = document.getElementById('wallets');
    if (!box) return;
    // Facebook and Instagram's in-app browsers report Apple Pay as available, but the Apple Pay sheet never opens there:
    // buyers tapped the button again and again and gave up. In those browsers we show only the card form.
    if (/FBAN|FBAV|FB_IAB|FBIOS|Instagram/i.test(navigator.userAgent)) {
      box.parentNode && box.parentNode.removeChild(box);
      F.track('wallet_none', { reason: 'in_app_browser', ua: navigator.userAgent.slice(0, 160) });
      return;
    }
    var ece = elements.create('expressCheckout', {
      paymentMethods: { applePay: 'always', googlePay: 'always', link: 'never', paypal: 'never', amazonPay: 'never' },
      buttonType: { applePay: 'buy', googlePay: 'buy' }, buttonHeight: 48, layout: { maxColumns: 1, maxRows: 2 }
    });
    // Stripe's pattern: keep the buttons invisible (not display:none, which can stop them loading) until it says a wallet is available.
    // If Stripe never answers (a silent error), record it so it shows up in the data instead of failing quietly.
    var answered = false;
    setTimeout(function () { if (!answered) F.track('wallet_error', { message: 'no ready event after 10s' }); }, 10000);
    ece.on('ready', function (ev) {
      answered = true;
      var m = ev.availablePaymentMethods;
      if (m && (m.applePay || m.googlePay)) { box.classList.remove('pending'); F.track('wallet_shown', { apple: !!m.applePay, google: !!m.googlePay }); }
      else { box.parentNode && box.parentNode.removeChild(box); F.track('wallet_none', { ua: navigator.userAgent.slice(0, 160) }); }
    });
    ece.on('loaderror', function (ev) {
      answered = true;
      if (box.parentNode) box.parentNode.removeChild(box);
      F.track('wallet_error', { message: String((ev && ev.error && ev.error.message) || 'loaderror').slice(0, 200) });
    });
    ece.on('click', function (ev) {
      F.track('wallet_click', { type: ev.expressPaymentType, ua: navigator.userAgent.slice(0, 160) });
      ev.resolve({ emailRequired: true, phoneNumberRequired: false, billingAddressRequired: false,
        lineItems: [{ name: PRODUCT, amount: CENTS }] });
    });
    ece.on('cancel', function () { F.track('wallet_cancel', {}); });
    ece.on('confirm', function (ev) {
      var bd = ev.billingDetails || {};
      var email = (bd.email || '').trim();
      var name = (bd.name || document.getElementById('f-name').value || email.split('@')[0] || '').trim();
      F.track('pay_click', { wallet: ev.expressPaymentType });
      statusEl.hidden = true; F.busy(btn, true, 'Processing securely');
      elements.submit().then(function (r) {
        if (r.error) throw new Error(r.error.message);
        return pay({ name: name, email: email, phone: (bd.phone || '').trim() }, chosenBumps());
      }).catch(function (err) {
        ev.paymentFailed && ev.paymentFailed({ reason: 'fail' });
        fail(err.message);
      });
    });
    ece.mount('#wallet-buttons');
  }

  var mounting = null;
  function mountStripe() {
    if (mounting) return mounting;
    mounting = F.loadStripe().then(function (s) {
      stripe = s;
      elements = stripe.elements({
        mode: 'payment', amount: CENTS, currency: 'usd', setupFutureUsage: 'off_session', paymentMethodTypes: ['card'],
        fonts: [{ cssSrc: 'https://fonts.googleapis.com/css2?family=Montserrat:wght@500;600&display=swap' }],
        appearance: { theme: 'stripe', variables: { colorPrimary: '#167A45', colorText: '#0E0E0E', colorDanger: '#8A1C1C',
          fontFamily: 'Montserrat, system-ui, sans-serif', borderRadius: '10px', fontSizeBase: '16px' } }
      });
      // Wallets get their own one-tap buttons above the form, so the card form shows only the card fields.
      // Card fields only: no Link sign-up box (it asked for email and phone a second time), no "Bank" tab,
      // and no Stripe "future payments" wording under a one-time price (our own line below the button says why the card is saved).
      var pe = elements.create('payment', { layout: 'tabs', wallets: { applePay: 'never', googlePay: 'never', link: 'never' },
        terms: { card: 'never' },
        fields: { billingDetails: { name: 'never', email: 'never', phone: 'never' } } });
      pe.on('ready', function () { F.track('card_ready'); });
      pe.on('focus', function () { focused('card'); });
      pe.on('loaderror', function (ev) { F.track('payment_error', { message: 'card form failed to load: ' + String((ev && ev.error && ev.error.message) || '').slice(0, 150) }); });
      document.getElementById('payment-element').innerHTML = '';
      pe.mount('#payment-element');
      try { mountWallets(); } catch (e) { F.track('wallet_error', { message: String(e.message).slice(0, 200) }); }  // card form still works
    }).catch(function (e) { document.getElementById('payment-element').innerHTML = ''; F.showStatus(statusEl, 'bad', e.message); btn.disabled = true; });
    return mounting;
  }
  // Fetch Stripe's script once the page has settled, so the dialog opens instantly.
  window.addEventListener('load', function () { setTimeout(function () { F.loadStripe().catch(function () {}); }, 1200); });

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    if (btn.getAttribute('aria-busy') === 'true') return;
    var fName = document.getElementById('f-name'), fEmail = document.getElementById('f-email');
    var name = fName.value.trim(), email = fEmail.value.trim(), phone = document.getElementById('f-phone').value.trim();
    fName.setAttribute('aria-invalid', String(!name));
    fEmail.setAttribute('aria-invalid', String(!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)));
    if (!name) return F.showStatus(statusEl, 'bad', 'Please enter your name.');
    if (fEmail.getAttribute('aria-invalid') === 'true') return F.showStatus(statusEl, 'bad', 'Please enter a valid email address.');
    if (!stripe || !elements) return F.showStatus(statusEl, 'bad', 'The payment form is still loading.');

    F.track('pay_click');
    statusEl.hidden = true; F.busy(btn, true, 'Processing securely');
    elements.submit().then(function (r) {
      if (r.error) throw new Error(r.error.message);
      return pay({ name: name, email: email, phone: phone }, chosenBumps(),
        { payment_method_data: { billing_details: { name: name, email: email, phone: phone || null } } });
    }).catch(function (err) { fail(err.message); });
  });
})();
