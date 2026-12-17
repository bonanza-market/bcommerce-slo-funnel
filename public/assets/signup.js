/* /start: the team's outreach page. $1/month bCommerce signup, separate from the ad funnels.
   1. /api/checkout (mode 'signup') creates the customer and a SetupIntent.
   2. Stripe.js confirms the card (and 3-D Secure if the bank asks).
   3. /api/checkout-complete makes it the default card and hands back the funnel token.
   4. /api/upsell starts the $1 subscription (12 months, then the renewal price) on that card.
   No Meta Pixel or CAPI here: this traffic is not from ads. */
(function () {
  if (!window.Funnel) return;
  var F = window.Funnel, form = document.getElementById('signup'), btn = document.getElementById('pay');
  if (!form) return;
  var statusEl = form.querySelector('[data-buy] .status'), stripe, elements, started = false;
  var EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

  F.config.then(function (c) {
    if (c.renewalCents) document.querySelectorAll('[data-renewal]').forEach(function (el) { el.textContent = '$' + (c.renewalCents / 100).toFixed(2); });
  });

  function fail(msg) { F.busy(btn, false); F.showStatus(statusEl, 'bad', msg || 'Something went wrong. Please try again.'); }

  var mounting = null;
  function mountStripe() {
    if (mounting) return mounting;
    mounting = F.loadStripe().then(function (s) {
      stripe = s;
      elements = stripe.elements({
        mode: 'setup', currency: 'usd', paymentMethodTypes: ['card'],
        fonts: [{ cssSrc: 'https://fonts.googleapis.com/css2?family=Montserrat:wght@500;600&display=swap' }],
        appearance: { theme: 'stripe', variables: { colorPrimary: '#167A45', colorText: '#0E0E0E', colorDanger: '#8A1C1C',
          fontFamily: 'Montserrat, system-ui, sans-serif', borderRadius: '10px', fontSizeBase: '16px' } }
      });
      var pe = elements.create('payment', { layout: 'tabs', wallets: { applePay: 'never', googlePay: 'never' },
        fields: { billingDetails: { name: 'never', email: 'never', phone: 'never' } } });
      document.getElementById('payment-element').innerHTML = '';
      pe.mount('#payment-element');
    }).catch(function (e) { document.getElementById('payment-element').innerHTML = ''; F.showStatus(statusEl, 'bad', e.message); btn.disabled = true; });
    return mounting;
  }
  // Load the card form as soon as someone shows interest, and in any case after a moment.
  ['focusin', 'pointerdown'].forEach(function (ev) { form.addEventListener(ev, mountStripe, { once: true }); });
  setTimeout(mountStripe, 1500);

  function startTrack() { if (!started) { started = true; F.track('checkout_start'); } }
  form.addEventListener('focusin', startTrack, { once: true });

  // Typed a valid email: lets GHL follow up if they do not finish.
  var emailSent = false, emailEl = document.getElementById('f-email');
  emailEl.addEventListener('change', function () {
    var em = emailEl.value.trim();
    if (!emailSent && EMAIL.test(em)) {
      emailSent = true;
      F.track('email_typed', {}, { lead: { email: em, name: document.getElementById('f-name').value.trim(), phone: document.getElementById('f-phone').value.trim() } });
    }
  });

  // Card saved: make it the default, then start the $1 subscription and go to the welcome page.
  function finish(setupIntentId) {
    F.showStatus(statusEl, 'info', 'Card confirmed. Starting your bCommerce account…');
    return F.post('/api/checkout-complete', { setupIntentId: setupIntentId }).then(function (r) {
      F.setState({ token: r.token, contact: F.state().contact, purchases: {}, declined: {}, funnel: 'outreach' });
      return F.charge('bcommerce', 'bCommerce Platform');
    }).then(function () {
      F.showStatus(statusEl, 'good', 'You\u2019re in! Taking you to your next steps…');
      setTimeout(function () { location.href = '/start-welcome'; }, 400);
    });
  }

  // Back from a bank check that needed a redirect (rare).
  var q = new URLSearchParams(location.search);
  if (q.get('setup_intent') && q.get('redirect_status') === 'succeeded') {
    F.busy(btn, true, 'Confirming your card');
    finish(q.get('setup_intent')).catch(function (e) { fail(e.message); });
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    if (btn.getAttribute('aria-busy') === 'true') return;
    startTrack();
    var name = document.getElementById('f-name').value.trim(), email = emailEl.value.trim().toLowerCase(),
      phone = document.getElementById('f-phone').value.trim();
    document.getElementById('f-name').setAttribute('aria-invalid', String(!name));
    emailEl.setAttribute('aria-invalid', String(!EMAIL.test(email)));
    if (!name) return fail('Please enter your name.');
    if (!EMAIL.test(email)) return fail('Please enter a valid email address.');
    statusEl.hidden = true; F.busy(btn, true, 'Processing securely');
    F.track('pay_click');
    F.setState({ contact: { name: name, email: email, phone: phone } });
    mountStripe().then(function () {
      if (!elements) throw new Error('The payment form did not load. Please refresh and try again.');
      return elements.submit();
    }).then(function (r) {
      if (r && r.error) throw new Error(r.error.message);
      return F.post('/api/checkout', { mode: 'signup', session: F.session, name: name, email: email, phone: phone,
        attribution: F.attribution, sourceUrl: location.href, fbp: null, fbc: null });
    }).then(function (r) {
      return stripe.confirmSetup({ elements: elements, clientSecret: r.clientSecret, redirect: 'if_required',
        confirmParams: { return_url: location.origin + '/start',
          payment_method_data: { billing_details: { name: name, email: email, phone: phone || null } } } })
        .then(function (res) {
          if (res.error) throw new Error(res.error.message);
          if (res.setupIntent.status !== 'succeeded') throw new Error('Your card is still being confirmed. Please wait a moment and refresh.');
          return finish(res.setupIntent.id);
        });
    }).catch(function (err) {
      F.track('payment_error', { message: String(err.message).slice(0, 200) });
      fail(err.message);
    });
  });
})();
