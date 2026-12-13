// Booth rent and pay terms (1.0.68), at the end of Finance: how each team member is paid, where each renter stands,
// a rent payment, the statement to print (src/rent.js).
(function () {
  'use strict';
  var data = { team: [] }, open = null;   // open: { kind: 'terms' | 'payment', id }
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); };
  var money = function (n) { return window.StudioSettings ? window.StudioSettings.format(Number(n) || 0) : (Number(n) || 0).toFixed(2); };
  var tr = function (en, a, b, c) {
    var t = (window.i18nPhrases && window.i18nPhrases.translate(en)) || en;
    return t.replace('{0}', a == null ? '' : a).replace('{1}', b == null ? '' : b).replace('{2}', c == null ? '' : c);
  };
  var day = function (d) { var x = new Date(d + 'T12:00:00'); return isNaN(x) ? d : x.toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' }); };
  var say = function (m) { if (typeof showStudioToast === 'function') showStudioToast(m); };
  async function api(url, method, body) {
    var r = await fetch(url, { method: method || 'GET', headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    var j = {};
    try { j = await r.json(); } catch (e) { /* no body */ }
    if (!r.ok) throw new Error(j.error || ('HTTP ' + r.status));
    return j;
  }

  function termsText(t) {
    if (!t) return tr("Not set: the role's usual split");
    if (t.pay_type === 'commission') return tr('Commission: {0}% to the artist', t.commission_percent);
    return tr(t.rent_period === 'week' ? 'Booth rent: {0} a week from {1}' : 'Booth rent: {0} a month from {1}', money(t.rent_amount), day(t.rent_start));
  }
  function standingText(p) {
    if (!p.terms || p.terms.pay_type !== 'booth_rent') return '';
    if (p.late) return tr('Late: {0} since {1}', money(p.late), day(p.late_since)) + (p.due_today ? ' · ' + tr('due today: {0}', money(p.due_today)) : '');
    if (p.balance > 0) return tr('Due: {0}', money(p.balance));
    return p.balance < 0 ? tr('Paid ahead: {0}', money(-p.balance)) : tr('Paid up');
  }

  async function loadRent() {
    if (!$('rent-rows')) return;
    try { data = await api('/api/rent'); } catch (e) { $('rent-rows').innerHTML = '<tr><td>' + esc(e.message) + '</td></tr>'; return; }
    draw();
  }

  function draw() {
    $('rent-rows').innerHTML = data.team.map(function (p) {
      var renter = p.terms && p.terms.pay_type === 'booth_rent';
      var row = '<tr data-id="' + p.staff_id + '"><td data-no-phrase><strong>' + esc(p.name) + '</strong></td><td data-no-phrase>' + esc(termsText(p.terms)) + '</td>' +
        '<td data-no-phrase class="' + (p.late ? 'rent-late' : '') + '">' + esc(standingText(p)) + '</td><td style="white-space:nowrap;">' +
        '<button type="button" class="rent-btn" data-do="terms" data-id="' + p.staff_id + '">' + esc(tr('Terms')) + '</button>' +
        (renter ? ' <button type="button" class="rent-btn" data-do="payment" data-id="' + p.staff_id + '">' + esc(tr('Rent paid')) + '</button>' +
          ' <button type="button" class="rent-btn" data-do="statement" data-id="' + p.staff_id + '">' + esc(tr('Statement')) + '</button>' : '') + '</td></tr>';
      if (open && open.id === p.staff_id) row += '<tr class="rent-edit-row"><td colspan="4">' + (open.kind === 'terms' ? termsForm(p) : paymentForm(p)) + '</td></tr>';
      return row;
    }).join('') || '<tr><td>' + esc(tr('Add the team first, in Team.')) + '</td></tr>';
    if (open) { var first = document.querySelector('.rent-edit-row input, .rent-edit-row select'); if (first) first.focus(); }
  }

  var field = 'class="rent-field"';
  function termsForm(p) {
    var t = p.terms || {};
    return '<form class="rent-form" data-kind="terms" data-id="' + p.staff_id + '">' +
      '<label>' + esc(tr('How they are paid')) + '<select name="pay_type" ' + field + '><option value="commission"' + (t.pay_type !== 'booth_rent' ? ' selected' : '') + '>' + esc(tr('Commission')) +
      '</option><option value="booth_rent"' + (t.pay_type === 'booth_rent' ? ' selected' : '') + '>' + esc(tr('Booth rent')) + '</option></select></label>' +
      '<label data-for="commission">' + esc(tr("Artist's share, percent")) + '<input name="commission_percent" type="number" min="0" max="100" step="0.5" value="' + esc(t.commission_percent != null ? t.commission_percent : '') + '" ' + field + '></label>' +
      '<label data-for="booth_rent">' + esc(tr('Rent')) + '<input name="rent_amount" type="number" min="0" step="0.01" value="' + esc(t.rent_amount != null ? t.rent_amount : '') + '" ' + field + '></label>' +
      '<label data-for="booth_rent">' + esc(tr('Every')) + '<select name="rent_period" ' + field + '><option value="week"' + (t.rent_period === 'week' ? ' selected' : '') + '>' + esc(tr('week')) +
      '</option><option value="month"' + (t.rent_period !== 'week' ? ' selected' : '') + '>' + esc(tr('month')) + '</option></select></label>' +
      '<label data-for="booth_rent">' + esc(tr('First rent due on')) + '<input name="rent_start" type="date" value="' + esc(t.rent_start || data.today) + '" ' + field + '></label>' +
      '<button type="submit" class="rent-btn rent-save">' + esc(tr('Save')) + '</button> <button type="button" class="rent-btn" data-do="close">' + esc(tr('Cancel')) + '</button>' +
      '<p class="rent-hint" data-for="booth_rent">' + esc(tr('A new rent counts from the next period; what is already due stays as it was.')) + '</p></form>';
  }
  function paymentForm(p) {
    return '<form class="rent-form" data-kind="payment" data-id="' + p.staff_id + '">' +
      '<label>' + esc(tr('Amount')) + '<input name="amount" type="number" min="0.01" step="0.01" required value="' + esc(p.balance > 0 ? p.balance : (p.terms.rent_amount || '')) + '" ' + field + '></label>' +
      '<label>' + esc(tr('Paid by')) + '<select name="method" ' + field + '><option>Cash</option><option>Card</option><option>Bank transfer</option><option>Other</option></select></label>' +
      '<label>' + esc(tr('Date')) + '<input name="on_date" type="date" value="' + esc(data.today) + '" ' + field + '></label>' +
      '<button type="submit" class="rent-btn rent-save">' + esc(tr('Record the payment')) + '</button> <button type="button" class="rent-btn" data-do="close">' + esc(tr('Cancel')) + '</button></form>';
  }
  function showFor(form) {
    var type = form.querySelector('[name="pay_type"]');
    if (!type) return;
    form.querySelectorAll('[data-for]').forEach(function (el) { el.style.display = el.getAttribute('data-for') === type.value ? '' : 'none'; });
  }

  async function statement(id) {
    var s;
    try { s = await api('/api/rent/' + id + '/statement'); } catch (e) { say(e.message); return; }
    var studio = typeof studioIdentity === 'function' ? studioIdentity() : {};
    var rows = s.lines.map(function (l) {
      var what = l.kind === 'charge' ? tr(l.period === 'week' ? 'Rent for the week from {0}' : 'Rent for the month from {0}', day(l.on_date)) : tr('Payment, {0}', tr(l.method || ''));
      return '<tr><td>' + esc(day(l.on_date)) + '</td><td>' + esc(what) + '</td><td class="n">' + (l.kind === 'charge' ? esc(money(l.amount)) : '') + '</td><td class="n">' +
        (l.kind === 'payment' ? esc(money(l.amount)) : '') + '</td><td class="n">' + esc(money(l.balance)) + '</td></tr>';
    }).join('');
    var html = '<!DOCTYPE html><html><head><meta charset="utf-8"><title>' + esc(tr('Booth rent statement')) + '</title><style>body{font-family:sans-serif;font-size:12px;margin:24px}' +
      'table{width:100%;border-collapse:collapse}th,td{padding:4px 6px;border-bottom:1px solid #ccc;text-align:left}.n{text-align:right}</style></head><body>' +
      '<h2 style="margin:0">' + esc(studio.name || '') + '</h2><div>' + esc(studio.address || '') + '</div><h3>' + esc(tr('Booth rent statement')) + ': ' + esc(s.name) + '</h3>' +
      '<p>' + esc(termsText(s.terms)) + '<br>' + esc(tr('On {0}', day(data.today))) + ': ' + esc(standingText(s)) + '</p>' +
      '<table><thead><tr><th>' + esc(tr('Date')) + '</th><th></th><th class="n">' + esc(tr('Rent')) + '</th><th class="n">' + esc(tr('Paid')) + '</th><th class="n">' + esc(tr('Balance')) + '</th></tr></thead><tbody>' +
      rows + '</tbody></table></body></html>';
    if (typeof printAftercareSheet === 'function') printAftercareSheet(html);
  }

  document.addEventListener('click', function (ev) {
    var b = ev.target.closest && ev.target.closest('.rent-btn[data-do]');
    if (!b) return;
    var what = b.getAttribute('data-do'), id = Number(b.getAttribute('data-id'));
    if (what === 'close') { open = null; draw(); return; }
    if (what === 'statement') { statement(id); return; }
    open = open && open.id === id && open.kind === what ? null : { kind: what, id: id };
    draw();
    var f = document.querySelector('.rent-form');
    if (f) showFor(f);
  });
  document.addEventListener('change', function (ev) { var f = ev.target.closest && ev.target.closest('.rent-form'); if (f && ev.target.name === 'pay_type') showFor(f); });
  document.addEventListener('submit', async function (ev) {
    var f = ev.target;
    if (!f.classList || !f.classList.contains('rent-form')) return;
    ev.preventDefault();
    var body = {};
    [].forEach.call(f.elements, function (el) { if (el.name) body[el.name] = el.value; });
    var id = f.getAttribute('data-id');
    try {
      if (f.getAttribute('data-kind') === 'terms') { await api('/api/rent/terms/' + id, 'PUT', body); say(tr('Pay terms saved')); }
      else { await api('/api/rent/' + id + '/payments', 'POST', body); say(tr('Rent payment recorded')); }
      open = null;
      loadRent();
    } catch (e) { say(e.message); }
  });

  window.loadRent = loadRent;
})();
