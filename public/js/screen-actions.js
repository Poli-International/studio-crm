// One main button per screen (1.0.65): in the header of Clients, Calendar, Inventory and Finance the main
// button stays and the others go under More; colour is kept for state, not for every button. Also the Settings list.
(function () {
  var MAIN = ['openQuickAddClientModal()', 'openQuickNewAppointmentModal()', 'openInventoryCameraScannerModal()', 'openQuickRecordPaymentModal()'];
  function fold(row) {
    var rest = Array.prototype.filter.call(row.children, function (e) { return (e.tagName === 'BUTTON' || e.tagName === 'A') && !MAIN.includes(e.getAttribute('onclick')); });
    if (rest.length < 2) return;
    var d = document.createElement('details');
    d.className = 'more-menu';
    d.innerHTML = '<summary role="button">More</summary><div class="more-list" role="menu"></div>';
    rest.forEach(function (b) { b.setAttribute('role', 'menuitem'); d.lastChild.appendChild(b); });
    row.appendChild(d);
  }
  document.addEventListener('DOMContentLoaded', function () {
    MAIN.forEach(function (on) {
      var b = document.querySelector('.destination-view button[onclick="' + on + '"]');
      if (b) fold(b.parentElement);
    });
    // Settings: the list on the left goes to its group and marks it
    var list = document.getElementById('settings-list');
    if (list) list.addEventListener('click', function (e) {
      var b = e.target.closest('button[data-goto]');
      if (!b) return;
      var g = document.getElementById(b.getAttribute('data-goto'));
      if (!g) return;
      g.scrollIntoView({ behavior: 'smooth', block: 'start' });
      list.querySelectorAll('button').forEach(function (x) { x.removeAttribute('aria-current'); });
      b.setAttribute('aria-current', 'true');
      var f = g.querySelector('input, select, textarea, button');
      if (f) setTimeout(function () { f.focus({ preventScroll: true }); }, 400);
    });
    // a choice closes the menu, and so does a click elsewhere or Escape
    document.addEventListener('click', function (e) {
      document.querySelectorAll('details.more-menu[open]').forEach(function (d) { if (!d.contains(e.target) || e.target.closest('.more-list')) d.open = false; });
    });
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      document.querySelectorAll('details.more-menu[open]').forEach(function (d) { d.open = false; d.querySelector('summary').focus(); });
    });
  });

  // Labels and keyboard (1.0.65, audit N7): a label right before its field is linked to it (a screen reader names
  // the field, a tap on the label focuses it); a clickable box that is not a button is reached with Tab and
  // pressed with Enter or Space. Screens drawn later by scripts are done as they appear.
  var CTL = 'input:not([type=hidden]):not([type=submit]):not([type=button]), select, textarea';
  var NATIVE = ['BUTTON', 'A', 'INPUT', 'SELECT', 'TEXTAREA', 'SUMMARY', 'LABEL', 'OPTION'];
  var n = 0;
  function fix(root) {
    if (!root.querySelectorAll) return;
    root.querySelectorAll('label:not([for])').forEach(function (l) {
      var f = l.nextElementSibling;
      if (!f || !f.matches(CTL) || l.querySelector(CTL)) return;
      if (!f.id) f.id = 'field-' + (++n);
      l.htmlFor = f.id;
    });
    var boxes = Array.prototype.slice.call(root.querySelectorAll('[onclick]'));
    if (root.matches && root.matches('[onclick]')) boxes.push(root);
    boxes.forEach(function (e) {
      if (NATIVE.includes(e.tagName) || e.hasAttribute('tabindex')) return;
      e.tabIndex = 0;
      if (!e.getAttribute('role')) e.setAttribute('role', 'button');
    });
  }
  document.addEventListener('keydown', function (e) {
    var t = e.target;
    if ((e.key === 'Enter' || e.key === ' ') && t && t.getAttribute && t.getAttribute('role') === 'button' && t.hasAttribute('onclick') && !NATIVE.includes(t.tagName)) {
      e.preventDefault();
      t.click();
    }
  });
  document.addEventListener('DOMContentLoaded', function () {
    fix(document);
    new MutationObserver(function (list) {
      // once per box that changed, not once per added row: 3,003 client rows each re-scanned the whole list
      // (18 million steps, 90 s on a phone; Patrick's phone test 2026-12-17)
      var roots = new Set();
      list.forEach(function (m) { m.addedNodes.forEach(function (x) { if (x.nodeType === 1) roots.add(x.parentElement || x); }); });
      roots.forEach(function (r) { if (r.isConnected) fix(r); });
    }).observe(document.body, { childList: true, subtree: true });
  });
})();
