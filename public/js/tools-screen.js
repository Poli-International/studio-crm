// Tools screen (1.0.63): a search box, and up to 5 pinned tools at the top (kept in this browser).
(function () {
  var KEY = 'studio_crm_pinned_tools', MAX = 5;
  var tr = function (s) { return window.pdfLabel ? window.pdfLabel(s) : s; };
  var pinned = function () { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch (e) { return []; } };
  var cards = function () { return [].slice.call(document.querySelectorAll('#dest-tools [data-family]:not([data-pin-copy])')); };
  var idOf = function (card) { var b = card.querySelector('button[onclick]'); return b ? b.getAttribute('onclick').replace(/\(.*$/, '') : ''; };

  // a pinned tool shows a copy of its card under "Pinned" at the top (a card inside the ink checkers group
  // cannot move there), its own card stays in its family
  function arrange() {
    var pins = pinned(), head = document.getElementById('tools-pinned-heading');
    [].forEach.call(document.querySelectorAll('#dest-tools [data-pin-copy]'), function (c) { c.remove(); });
    var at = head;
    pins.forEach(function (id) {
      var card = cards().filter(function (c) { return idOf(c) === id; })[0];
      if (!card) return;
      var copy = card.cloneNode(true);
      copy.setAttribute('data-pin-copy', id);
      copy.style.display = '';
      copy.querySelector('.tool-pin').addEventListener('click', function () { toggle(card); });
      at.parentNode.insertBefore(copy, at.nextSibling);
      at = copy;
    });
    cards().concat([].slice.call(document.querySelectorAll('#dest-tools [data-pin-copy]'))).forEach(function (card) {
      var on = pins.indexOf(card.getAttribute('data-pin-copy') || idOf(card)) >= 0, pin = card.querySelector('.tool-pin');
      if (pin) { pin.setAttribute('aria-pressed', on); pin.textContent = on ? '★ ' + tr('Pinned') : '☆ ' + tr('Pin'); }
    });
    if (head) head.style.display = pins.length ? '' : 'none';
    var q = document.getElementById('tools-search');
    if (q && q.value) search();
  }

  function toggle(card) {
    var id = idOf(card), pins = pinned(), at = pins.indexOf(id);
    if (at >= 0) pins.splice(at, 1);
    else if (pins.length >= MAX) { if (window.showStudioToast) window.showStudioToast(tr('Up to 5 tools can be pinned. Unpin one first.')); return; }
    else pins.push(id);
    try { localStorage.setItem(KEY, JSON.stringify(pins)); } catch (e) { /* storage closed: the pin lasts until the page reloads */ }
    arrange();
  }

  function search() {
    var q = (document.getElementById('tools-search').value || '').trim().toLowerCase();
    cards().forEach(function (card) { card.style.display = !q || card.innerText.toLowerCase().indexOf(q) >= 0 ? '' : 'none'; });
    // a family heading with nothing under it goes too; the pinned heading only while not searching
    [].forEach.call(document.querySelectorAll('#dest-tools .tools-group-heading'), function (h) {
      if (h.id === 'tools-pinned-heading') return;
      var n = h.nextElementSibling, seen = false;
      while (n && !n.classList.contains('tools-group-heading')) { if (n.hasAttribute('data-family') && n.style.display !== 'none') seen = true; n = n.nextElementSibling; }
      h.style.display = seen ? '' : 'none';
    });
    [].forEach.call(document.querySelectorAll('#dest-tools [data-pin-copy]'), function (c) { c.style.display = q ? 'none' : ''; });
    var pinHead = document.getElementById('tools-pinned-heading');
    if (pinHead) pinHead.style.display = !q && pinned().length ? '' : 'none';
    var ink = document.getElementById('ink-regulation-checkers');
    if (ink) ink.style.display = [].some.call(ink.querySelectorAll('[data-family]:not([data-pin-copy])'), function (c) { return c.style.display !== 'none'; }) ? '' : 'none';
    var none = document.getElementById('tools-search-none');
    if (none) none.style.display = q && !cards().some(function (c) { return c.style.display !== 'none'; }) ? '' : 'none';
  }

  function start() {
    var list = cards();
    if (!list.length) return;
    var grid = list[0].parentNode;
    var head = document.createElement('h3');
    head.id = 'tools-pinned-heading';
    head.className = 'tools-group-heading';
    head.textContent = 'Pinned';
    head.style.cssText = 'grid-column:1/-1;margin:0.75rem 0 -0.25rem 0;font-size:0.95rem;font-weight:900;letter-spacing:0.04em;text-transform:uppercase;color:var(--ti-gold, #FBBF24);';
    grid.insertBefore(head, grid.firstChild);
    list.forEach(function (card) {
      card.style.position = 'relative';
      var pin = document.createElement('button');
      pin.type = 'button';
      pin.className = 'tool-pin';
      pin.style.cssText = 'position:absolute;top:10px;right:10px;padding:3px 8px;background:transparent;color:var(--ti-gold, #FBBF24);border:1px solid var(--ti-line, #374151);border-radius:6px;font-size:0.75rem;font-weight:700;cursor:pointer;';
      pin.addEventListener('click', function () { toggle(card); });
      card.appendChild(pin);
    });
    document.getElementById('tools-search').addEventListener('input', search);
    arrange();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
