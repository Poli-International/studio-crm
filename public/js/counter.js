// Counter sales (1.0.67): pick items (or scan their code), take the payment, print or email the receipt; the
// day's sales and the end-of-day cash count below (src/sales.js).
(function () {
  'use strict';
  var items = [], clients = [], lines = [], last = null, day = null;
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); };
  var money = function (n) { return window.StudioSettings ? window.StudioSettings.format(Number(n) || 0) : (Number(n) || 0).toFixed(2); };
  var tr = function (en, a) { var t = (window.i18nPhrases && window.i18nPhrases.translate(en)) || en; return t.replace('{0}', a == null ? '' : a); };
  var say = function (m) { if (typeof showStudioToast === 'function') showStudioToast(m); };
  async function api(url, method, body) {
    var r = await fetch(url, { method: method || 'GET', headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    var j = {};
    try { j = await r.json(); } catch (e) { /* no body */ }
    if (!r.ok) throw new Error(j.error || ('HTTP ' + r.status));
    return j;
  }

  async function loadCounter() {
    try { items = await api('/api/inventory'); } catch (e) { items = []; }
    try { clients = (await api('/api/clients')).filter(function (c) { return !c.archived; }); } catch (e) { clients = []; }
    $('counter-items').innerHTML = items.map(function (i) { return '<option value="' + esc(i.name) + '">' + esc(i.sku || '') + '</option>'; }).join('');
    var pick = $('counter-client'), was = pick.value;
    pick.innerHTML = '<option value="">' + esc(tr('Walk-in, not on file')) + '</option>' +
      clients.map(function (c) { return '<option value="' + c.id + '" data-no-phrase>' + esc(c.name) + '</option>'; }).join('');
    pick.value = was;
    drawLines();
    loadDay();
  }

  // a scanned code (the scanner types it and presses Enter) or a name
  function addItem() {
    var q = $('counter-find').value.trim().toLowerCase();
    if (!q) { say(tr('Scan the item or type its name first.')); $('counter-find').focus(); return; }
    var hit = items.filter(function (i) { return [i.sku, i.barcode].some(function (c) { return c && String(c).toLowerCase() === q; }); });
    if (!hit.length) hit = items.filter(function (i) { return String(i.name).toLowerCase() === q; });
    if (!hit.length) hit = items.filter(function (i) { return String(i.name).toLowerCase().indexOf(q) !== -1; });
    if (hit.length !== 1) { say(hit.length ? tr('Several items match: type more of the name.') : tr('No item with this code or name.')); return; }
    var it = hit[0], line = lines.find(function (l) { return l.item_id === it.id; });
    if (line) line.qty++;
    else lines.push({ item_id: it.id, name: it.name, qty: 1, price: it.sale_price != null ? it.sale_price : (it.price != null ? it.price : ''), stock: it.quantity });
    $('counter-find').value = '';
    drawLines();
    $('counter-find').focus();
  }

  function total() { return lines.reduce(function (s, l) { return s + (Number(l.qty) || 0) * (Number(l.price) || 0); }, 0); }

  function drawLines() {
    var body = $('counter-lines');
    body.innerHTML = lines.length ? lines.map(function (l, n) {
      return '<tr><td data-no-phrase>' + esc(l.name) + (l.qty > (l.stock || 0) ? ' <span class="counter-low">' + esc(tr('{0} in stock', l.stock || 0)) + '</span>' : '') + '</td>' +
        '<td><input type="number" min="1" step="1" value="' + esc(l.qty) + '" data-n="' + n + '" data-k="qty" aria-label="' + esc(tr('How many')) + '" class="counter-num"></td>' +
        '<td><input type="number" min="0" step="0.01" value="' + esc(l.price) + '" data-n="' + n + '" data-k="price" aria-label="' + esc(tr('Price')) + '" class="counter-num"></td>' +
        '<td data-no-phrase>' + esc(money((Number(l.qty) || 0) * (Number(l.price) || 0))) + '</td>' +
        '<td><button type="button" class="counter-remove" data-n="' + n + '">' + esc(tr('Remove')) + '</button></td></tr>';
    }).join('') : '<tr><td colspan="5" style="color:var(--ti-muted, #9CA3AF);">' + esc(tr('Scan an item, or type its name and press Enter.')) + '</td></tr>';
    $('counter-total').textContent = money(total());
    $('counter-pay-btn').disabled = !lines.length;
  }

  async function takePayment() {
    if (!lines.length) return;
    try {
      last = await api('/api/sales', 'POST', { lines: lines.map(function (l) { return { item_id: l.item_id, qty: l.qty, price: l.price }; }),
        method: $('counter-method').value, client_id: $('counter-client').value || null });
      lines = [];
      drawLines();
      var c = clients.find(function (x) { return String(x.id) === String(last.client_id); });
      $('counter-receipt-email').value = (c && c.email) || '';
      $('counter-done-text').textContent = tr('Sale recorded: {0}', money(last.total) + ', ' + tr(last.method));
      $('counter-done').style.display = '';
      say(tr('Sale recorded: {0}', money(last.total)));
      items = await api('/api/inventory');
      loadDay();
    } catch (e) { say(e.message); }
  }

  function receiptHtml(sale) {
    var id = typeof studioIdentity === 'function' ? studioIdentity() : {};
    var rows = sale.lines.map(function (l) { return '<tr><td>' + l.qty + ' &times; ' + esc(l.name) + '</td><td style="text-align:right">' + esc(money(l.qty * l.price)) + '</td></tr>'; }).join('');
    return '<!DOCTYPE html><html><head><meta charset="utf-8"><title>' + esc(tr('Receipt')) + ' ' + sale.id + '</title><style>body{font-family:sans-serif;max-width:320px;margin:20px auto;font-size:13px}' +
      'table{width:100%;border-collapse:collapse}td{padding:3px 0}.t td{border-top:1px solid #000;font-weight:bold}</style></head><body>' +
      '<h3 style="margin:0">' + esc(id.name || '') + '</h3><div>' + esc(id.address || '') + '</div><div>' + esc(id.phone || '') + '</div><hr>' +
      '<div>' + esc(tr('Receipt')) + ' ' + sale.id + ', ' + esc(new Date(sale.at).toLocaleString()) + '</div><table>' + rows +
      '<tr class="t"><td>' + esc(tr('Total')) + '</td><td style="text-align:right">' + esc(money(sale.total)) + '</td></tr></table>' +
      '<p>' + esc(tr('Paid by')) + ' ' + esc(tr(sale.method)) + '</p><p>' + esc(tr('Thank you.')) + '</p></body></html>';
  }
  function printReceipt(sale) { if (sale && typeof printAftercareSheet === 'function') printAftercareSheet(receiptHtml(sale)); }
  async function emailReceipt() {
    if (!last) return;
    try { await api('/api/sales/' + last.id + '/receipt', 'POST', { email: $('counter-receipt-email').value }); } catch (e) { say(e.message); }
  }

  var daySales = [];
  async function loadDay() {
    var d;
    try { d = await api('/api/sales'); } catch (e) { return; }
    day = d.day; daySales = d.sales;
    $('counter-day-rows').innerHTML = d.sales.length ? d.sales.map(function (s) {
      return '<tr><td>' + esc(new Date(s.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })) + '</td><td data-no-phrase>' +
        esc(s.lines.map(function (l) { return l.qty + ' × ' + l.name; }).join(', ')) + (s.client_name ? ' · ' + esc(s.client_name) : '') + '</td><td data-no-phrase>' +
        esc(money(s.total)) + '</td><td>' + esc(tr(s.method)) + '</td><td><button type="button" class="counter-reprint" data-id="' + s.id + '">' + esc(tr('Receipt')) + '</button></td></tr>';
    }).join('') : '<tr><td colspan="5" style="color:var(--ti-muted, #9CA3AF);">' + esc(tr('No counter sales today.')) + '</td></tr>';
    var c = d.cash;
    // no amounts come to a role without Money (1.1.1)
    $('counter-cash-taken').textContent = c.taken === undefined ? '' : tr('Cash payments today: {0}', money(c.taken)) + (c.refunded ? ' · ' + tr('cash refunds: {0}', money(c.refunded)) : '');
    if (c.count) {
      $('counter-float').value = c.count.float || 0;
      $('counter-counted').value = c.count.counted;
      showCount(c.taken === undefined ? c.difference : c.count.counted - c.count.expected, c.count.expected);
    } else $('counter-count-result').textContent = '';
  }

  function showCount(diff, expected) {
    diff = Math.round(diff * 100) / 100;
    $('counter-count-result').textContent = (expected === undefined ? '' : tr('Expected in the drawer: {0}', money(expected)) + '. ') +
      (diff === 0 ? tr('It matches.') : diff > 0 ? tr('Over by {0}.', money(diff)) : tr('Short by {0}.', money(-diff)));
  }
  async function saveCount(ev) {
    if (ev) ev.preventDefault();
    try {
      var r = await api('/api/sales/cash-count', 'POST', { day: day, float: $('counter-float').value || 0, counted: $('counter-counted').value });
      showCount(r.difference, r.expected);
      say(tr('Cash count saved'));
    } catch (e) { say(e.message); }
  }

  document.addEventListener('input', function (ev) {
    var t = ev.target;
    if (!t.classList || !t.classList.contains('counter-num')) return;
    var l = lines[Number(t.getAttribute('data-n'))];
    l[t.getAttribute('data-k')] = t.value;
    t.closest('tr').children[3].textContent = money((Number(l.qty) || 0) * (Number(l.price) || 0));   // in place: a redraw would remove the field being typed in
    $('counter-total').textContent = money(total());
  });
  document.addEventListener('click', function (ev) {
    var t = ev.target.closest && ev.target.closest('.counter-remove, .counter-reprint');
    if (!t) return;
    if (t.classList.contains('counter-remove')) { lines.splice(Number(t.getAttribute('data-n')), 1); drawLines(); return; }
    printReceipt(daySales.find(function (s) { return String(s.id) === t.getAttribute('data-id'); }));
  });
  document.addEventListener('DOMContentLoaded', function () {
    if (!$('counter-find')) return;
    $('counter-find').addEventListener('keydown', function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); addItem(); } });
    $('counter-count-form').addEventListener('submit', saveCount);
  });

  window.loadCounter = loadCounter;
  window.counterAddItem = addItem;
  window.counterTakePayment = takePayment;
  window.counterPrintReceipt = function () { printReceipt(last); };
  window.counterEmailReceipt = emailReceipt;
})();
