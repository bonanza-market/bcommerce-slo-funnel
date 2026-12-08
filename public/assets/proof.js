/* Social proof pop-ups on the sales pages. Real data only (from /api/proof):
   - "Someone in Austin, TX got the Growth Blueprint": the latest real buyers, city only, no names, no times.
   - "N people are looking at this page": real visitors in the last 10 minutes, shown only when 2 or more.
   First pop-up 10 seconds after landing, then one every 25 seconds, each buyer once, then it stops. */
(function () {
  'use strict';
  var FIRST = 10000, GAP = 25000, SHOW = 6500;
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
  box.innerHTML = '<span class="proof-ic" aria-hidden="true"></span><p class="proof-t"></p><button type="button" class="proof-x" aria-label="Hide these notes">×</button>';
  document.body.appendChild(box);
  var stopped = false, hideT = null;
  box.querySelector('.proof-x').addEventListener('click', function () { stopped = true; box.classList.remove('on'); setTimeout(function () { box.hidden = true; }, 250); });

  function show(kind, html) {
    if (stopped || document.body.classList.contains('co-open') || document.hidden) return false;
    box.dataset.kind = kind; box.querySelector('.proof-t').innerHTML = html;
    var st = document.getElementById('sticky'); box.classList.toggle('lift', !!(st && st.classList.contains('on')));
    box.hidden = false; requestAnimationFrame(function () { box.classList.add('on'); });
    clearTimeout(hideT); hideT = setTimeout(function () { box.classList.remove('on'); setTimeout(function () { box.hidden = true; }, 250); }, SHOW);
    return true;
  }
  var esc = function (s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };

  fetch('/api/proof').then(function (r) { return r.ok ? r.json() : null; }).then(function (d) {
    if (!d) return;
    var queue = [];
    if (d.viewers >= 2) queue.push(['view', '<b>' + d.viewers + ' people</b> are looking at this page right now']);
    (d.recent || []).forEach(function (r) { var p = place(r); if (p) queue.push(['buy', 'Someone in <b>' + esc(p) + '</b> got the Growth Blueprint']); });
    // Lead with a buyer, then the viewer count, then the other buyers.
    if (queue.length > 1 && queue[0][0] === 'view') queue.splice(1, 0, queue.shift());
    var i = 0;
    (function next(delay) {
      if (i >= queue.length || stopped) return;
      setTimeout(function () { if (show(queue[i][0], queue[i][1])) i++; next(GAP); }, delay);
    })(FIRST);
  }).catch(function () {});
})();
