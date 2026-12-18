// Group trips, browser side. Static pages are built at deploy time, so this makes an old build safe:
// 1) anything past its expiry is hidden using the clock alone (works offline, no request needed);
// 2) the live endpoint then confirms expiry and seats; a failed call keeps what the page has and never reads as "sold out";
// 3) Book now asks the same-origin endpoint for a store cart and redirects to it.
(function () {
  var root = document.querySelector('[data-gt]');
  if (!root) return;
  var api = root.getAttribute('data-api') || '/api/';
  var BRAND = 'theyyamtrips';
  var cards = [].slice.call(document.querySelectorAll('[data-gt-card]'));
  var trip = document.querySelector('[data-gt-trip]');
  var items = cards.concat(trip ? [trip] : []);
  var live = {};

  function expiredEl(el) {
    var e = el.getAttribute('data-expires');
    var t = e ? Date.parse(e) : NaN;
    return !isNaN(t) && Date.now() >= t;
  }
  function isClosed(el) {
    var l = live[el.getAttribute('data-id')];
    return expiredEl(el) || (l && l.expired === true);
  }
  function seatsText(n) { return n === 1 ? '1 seat left' : n + ' seats left'; }

  function render() {
    var open = 0;
    cards.forEach(function (c) {
      var closed = isClosed(c);
      c.hidden = closed;
      if (!closed) open++;
      var l = live[c.getAttribute('data-id')];
      var s = c.querySelector('[data-gt-seats]');
      if (s && l && typeof l.available === 'number') {
        s.textContent = l.available > 0 ? seatsText(l.available) : 'Sold out';
        s.hidden = false;
      }
    });
    var empty = document.querySelector('[data-gt-empty]');
    if (empty && cards.length) empty.hidden = open > 0;
    if (trip) renderTrip();
  }

  // the booking box and the floating mobile bar each have a seat picker, book button and message line; they are kept in step
  var qtys = [].slice.call(document.querySelectorAll('[data-gt-qty]'));
  var btns = [].slice.call(document.querySelectorAll('[data-gt-book]'));
  var msgs = [].slice.call(document.querySelectorAll('[data-gt-msg]'));
  var bar = document.querySelector('[data-gt-bar]');
  var qty = qtys[0], btn = btns[0];
  function qtyValue() { return parseInt(qty && qty.value, 10) || 1; }
  function say(t, bad) { msgs.forEach(function (m) { m.textContent = t || ''; m.className = m.className.replace(/\s*bad/, '') + (bad ? ' bad' : ''); }); }
  function setDisabled(v) { btns.forEach(function (b) { b.disabled = v; }); }
  qtys.forEach(function (q) { q.addEventListener('change', function () { qtys.forEach(function (o) { o.value = q.value; }); }); });
  var boxOnScreen = false;
  function showBar(closed) { if (bar) bar.hidden = closed || boxOnScreen; }
  var boxEl = document.querySelector('[data-gt-box]');
  if (bar && boxEl && window.IntersectionObserver) {
    new IntersectionObserver(function (es) { boxOnScreen = es[0].isIntersecting; showBar(isClosed(trip)); }).observe(boxEl);
  }

  function renderTrip() {
    var l = live[trip.getAttribute('data-id')] || {};
    var closed = isClosed(trip);
    var box = document.querySelector('[data-gt-box]');
    var shut = document.querySelector('[data-gt-closed]');
    if (box) box.hidden = closed;
    if (shut) shut.hidden = !closed;
    var soldOut = !closed && (l.available === 0 || l.bookable === false);
    var seats = document.querySelector('[data-gt-seats]');
    if (seats) {
      if (typeof l.available === 'number') seats.textContent = l.available > 0 ? seatsText(l.available) : 'Sold out';
      seats.hidden = closed;
    }
    setDisabled(closed || soldOut);
    showBar(closed);
    if (qtys.length && typeof l.available === 'number' && l.available > 0) {
      var max = Math.min(5, l.available), cur = qtyValue();
      qtys.forEach(function (q) {
        q.innerHTML = '';
        for (var i = 1; i <= max; i++) { var o = document.createElement('option'); o.value = o.textContent = String(i); q.appendChild(o); }
        q.value = String(Math.min(cur, max));
      });
    }
    if (soldOut) say('This trip has no seats left. Ask us on WhatsApp about the next one.', true);
    if (closed && document.title.indexOf('Closed: ') !== 0) document.title = 'Closed: ' + document.title;
  }

  function fetchLive() {
    var ids = items.map(function (e) { return e.getAttribute('data-id'); }).filter(Boolean);
    if (!ids.length || !window.fetch) return;
    fetch(api + 'availability.php?ids=' + ids.join(','), { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) { if (d && d.items) { live = d.items; render(); } })
      .catch(function () {});
  }

  btns.forEach(function (b) { b.addEventListener('click', book); });
  function book() {
    var id = trip.getAttribute('data-id');
    if (isClosed(trip)) { renderTrip(); return; }
    setDisabled(true); say('Preparing secure checkout…');
    fetch(api + 'add-to-cart.php', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ product_id: id, quantity: qtyValue() }), cache: 'no-store' })
      .then(function (r) { return r.json().then(function (b) { return { ok: r.ok, b: b }; }); })
      .then(function (x) {
        if (!x.ok || !x.b.cart_url) throw new Error((x.b && x.b.error) || 'Could not start checkout. Please try again.');
        var u = new URL(x.b.cart_url);
        if (!/(^|\.)letsgoforacamp\.com$/.test(u.hostname)) throw new Error('Unexpected checkout address.');
        u.searchParams.set('brand', BRAND);
        say('Taking you to letsgoforacamp.com to complete your booking…');
        window.location.href = u.toString();
      })
      .catch(function (e) { say(e.message || 'Could not start checkout. Please try again.', true); setDisabled(false); });
  }

  render();
  fetchLive();
  setInterval(render, 30000); // a page left open past the expiry closes itself
})();
