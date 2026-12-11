/* Social proof pop-ups on the sales pages. Real data only (from /api/proof):
   - "Someone in Austin, TX got the Growth Blueprint": the latest real buyers, city only, no names, no times.
   - "N people are looking at this page": real visitors in the last 10 minutes, shown only when 2 or more.
   First pop-up 10 seconds after landing, then one every 25 seconds, each buyer once, then it stops. */
(function () {
  'use strict';
  var FIRST = 10000, GAP = 25000, SHOW = 6500;
  document.documentElement.style.setProperty('--proof-ms', SHOW + 'ms');
  if (new URLSearchParams(location.search).get('proof') === 'off') return;
  var names; try { names = new Intl.DisplayNames(['en'], { type: 'region' }); } catch (e) { names = null; }
  function place(r) {
    if (!r.city) return null;
    if (r.country === 'US' || r.country === 'CA') return r.city + (/^[A-Z]{2}$/.test(r.region) ? ', ' + r.region : '');
    var c = r.country && names ? names.of(r.country) : r.country;
    return r.city + (c ? ', ' + c : '');
  }
  var box = document.createElement('div');
  box.className = 'proof'; box.setAttribute('role', 'status'); box.setAttribute('aria-live', 'polite'); box.hidden = true;
  box.innerHTML = '<span class="proof-ic" aria-hidden="true"></span><div class="proof-body"><span class="proof-k"></span><p class="proof-t"></p><span class="proof-s"></span></div>' +
    '<button type="button" class="proof-x" aria-label="Hide these notes">×</button><i class="proof-bar" aria-hidden="true"></i>';
  document.body.appendChild(box);
  var stopped = false, hideT = null;
  box.querySelector('.proof-x').addEventListener('click', function () { stopped = true; clearTimeout(hideT); box.classList.remove('on'); setTimeout(function () { box.hidden = true; }, 350); });

  function show(n) {
    if (stopped || document.body.classList.contains('co-open') || document.hidden) return false;
    box.dataset.kind = n.kind;
    box.querySelector('.proof-ic').innerHTML = n.icon;
    box.querySelector('.proof-k').innerHTML = n.kicker;
    box.querySelector('.proof-t').innerHTML = n.title;
    box.querySelector('.proof-s').textContent = n.sub;
    var st = document.getElementById('sticky'); box.classList.toggle('lift', !!(st && st.classList.contains('on')));
    box.classList.remove('on'); box.hidden = false; void box.offsetWidth;
    requestAnimationFrame(function () { box.classList.add('on'); });
    clearTimeout(hideT); hideT = setTimeout(function () { box.classList.remove('on'); setTimeout(function () { box.hidden = true; }, 350); }, SHOW);
    return true;
  }
  // Country flag from the 2-letter code (regional indicator letters); a pin if there is none.
  function flag(cc) { return /^[A-Z]{2}$/.test(cc || '') ? String.fromCodePoint.apply(null, cc.split('').map(function (c) { return 127397 + c.charCodeAt(0); })) : '📍'; }
  var esc = function (s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };

  fetch('/api/proof?page=' + encodeURIComponent(document.body.dataset.step || 'blueprint')).then(function (r) { return r.ok ? r.json() : null; }).then(function (d) {
    if (!d) return;
    var queue = [];
    if (d.viewers >= 2) queue.push({ kind: 'view', icon: '<span class="proof-live"></span>', kicker: '<span class="proof-dot"></span>Live',
      title: '<b>' + d.viewers + ' people</b> are viewing this page', sub: 'Right now' });
    (d.recent || []).forEach(function (r) {
      var p = place(r); if (!p) return;
      queue.push({ kind: 'buy', icon: '<span class="proof-flag">' + flag(r.country) + '</span><span class="proof-ok"></span>',
        kicker: 'Verified purchase', title: 'Someone in <b>' + esc(p) + '</b>', sub: r.cents === 9700 ? 'Got the Growth Plan + Expert Review · $97' : 'Got the Growth Blueprint · $47' });
    });
    // Lead with a buyer, then the viewer count, then the other buyers.
    if (queue.length > 1 && queue[0].kind === 'view') queue.splice(1, 0, queue.shift());
    var i = 0;
    (function next(delay) {
      if (i >= queue.length || stopped) return;
      setTimeout(function () { if (show(queue[i])) i++; next(GAP); }, delay);
    })(FIRST);
  }).catch(function () {});
})();
