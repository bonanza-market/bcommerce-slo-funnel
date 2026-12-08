/* $47 Blueprint checkout dialog: Stripe Payment Element, card saved for the one-click upsells. */
(function () {
  if (!window.Funnel) return;
  var F = window.Funnel, form = document.getElementById('checkout'), btn = document.getElementById('pay');
  if (!form) return;
  // Price and offer variant come from the page: <body data-price-cents="4700" data-variant="standard">.
  var CENTS = Number(document.body.dataset.priceCents || 4700), VARIANT = document.body.dataset.variant || 'standard';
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
      F.pixel('track', 'InitiateCheckout', { value: CENTS / 100, currency: 'USD', content_name: 'Personalized Growth Blueprint', content_ids: ['blueprint'], content_type: 'product', num_items: 1 }, { eventID: IC_ID });
    }
    mountStripe();
    setTimeout(function () { document.getElementById('f-name').focus(); }, 60);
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
    if (!emailSent && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(emailEl.value.trim())) { emailSent = true; F.track('email_typed'); }
  });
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
      ? 'Today: Blueprint ' + money(CENTS) + picked.map(function (b) { return ' + ' + b.dataset.label; }).join('') +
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
      F.setState({ token: r.token, am: r.am || {}, contact: { name: contact.name, email: contact.email, phone: contact.phone }, purchases: {}, declined: {}, pendingBumps: null });
      F.purchased('blueprint', r.orderId, r.value, 'Personalized Growth Blueprint');
      var failed = [];
      var chain = Promise.resolve();
      (bumps || []).forEach(function (offer) {
        var box = form.querySelector('[data-bump="' + offer + '"]');
        chain = chain.then(function () {
          F.showStatus(statusEl, 'info', 'Blueprint paid. Adding ' + (box ? box.dataset.label : offer) + '…');
          return F.charge(offer, box ? box.dataset.name : offer).then(function () { F.track('bump_purchase', { offer: offer }); })
            .catch(function (e) { failed.push(offer); F.track('upsell_error', { offer: offer, bump: true, message: String(e.message).slice(0, 200) }); });
        });
      });
      return chain.then(function () {
        F.showStatus(statusEl, failed.length ? 'info' : 'good', failed.length
          ? 'Your Blueprint is paid. We could not add one extra item, so you can try it again on the next page.'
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
      var pe = elements.create('payment', { layout: 'tabs', fields: { billingDetails: { name: 'never', email: 'never', phone: 'never' } } });
      document.getElementById('payment-element').innerHTML = '';
      pe.mount('#payment-element');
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

    contact = { name: name, email: email, phone: phone };
    F.track('pay_click');
    var bumps = chosenBumps(); F.setState({ pendingBumps: bumps });
    statusEl.hidden = true; F.busy(btn, true, 'Processing securely');
    var eventId = IC_ID;

    elements.submit().then(function (r) {
      if (r.error) throw new Error(r.error.message);
      return F.post('/api/checkout', { session: F.session, name: name, email: email, phone: phone, attribution: F.attribution,
        variant: VARIANT, fbp: F.cookie('_fbp'), fbc: F.fbc(), landingUrl: F.attribution.landing || location.href, sourceUrl: location.href, eventId: eventId });
    }).then(function (r) {
      return stripe.confirmPayment({ elements: elements, clientSecret: r.clientSecret, redirect: 'if_required',
        confirmParams: { return_url: location.origin + HOME,
          payment_method_data: { billing_details: { name: name, email: email, phone: phone || null } } } });
    }).then(function (r) {
      if (r.error) throw new Error(r.error.message);
      if (r.paymentIntent.status !== 'succeeded') throw new Error('Your payment is still processing. Please wait a moment and refresh.');
      return complete(r.paymentIntent.id, bumps);
    }).catch(function (err) { fail(err.message); });
  });
})();
