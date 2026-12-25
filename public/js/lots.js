// Lots and recall (1.0.61, src/lots.js): the lots of each stock item, a lot received, a recall list; and the visit
// window where the lots used on an appointment are recorded (from Today, or Lots used in the Calendar list).
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var tr = function (s) { return (window.pdfLabel ? window.pdfLabel(s) : s); };
  var esc = function (s) { var d = document.createElement('div'); d.textContent = s == null ? '' : String(s); return d.innerHTML; };
  var getJSON = function (u) { return fetch(u).then(function (r) { return r.ok ? r.json() : []; }, function () { return []; }); };
  var send = function (method, u, body) {
    return fetch(u, { method: method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error(j.error || 'Could not save'); return j; }); });
  };
  var toast = function (m) { if (window.showStudioToast) window.showStudioToast(tr(m)); };
  var items = [], lots = [], recall = null;
  var cell = function (v) { return '<td style="padding:6px 8px;">' + esc(v) + '</td>'; };
  var day = function (iso) { var d = new Date(iso); return isNaN(d) ? '' : d.toLocaleDateString(); };

  function fillItems(sel) {
    sel.innerHTML = items.map(function (i) { return '<option value="' + Number(i.id) + '">' + esc(i.name) + '</option>'; }).join('');
  }

  function load() {
    return Promise.all([getJSON('/api/inventory'), getJSON('/api/stock/lots')]).then(function (r) {
      items = (Array.isArray(r[0]) ? r[0] : []).filter(function (i) { return !i.archived; });
      lots = Array.isArray(r[1]) ? r[1] : [];
      render();
    });
  }

  function render() {
    var body = $('lots-tbody');
    if (!body) return;
    if ($('lot-item')) fillItems($('lot-item'));
    body.innerHTML = lots.length ? lots.map(function (l) {
      return '<tr data-lot="' + Number(l.id) + '" style="border-bottom:1px solid var(--ti-panel2, #1E293B);">' + cell(l.item_name) + '<td style="padding:6px 8px;font-weight:700;">' + esc(l.lot_number) + '</td>'
        + cell(l.exp_date) + cell(l.received_at) + cell(l.visits)
        + '<td style="padding:6px 8px;text-align:right;"><button type="button" onclick="showRecall(' + Number(l.id) + ')" style="padding:4px 10px;background:transparent;color:var(--ti-alert-ink, #FCA5A5);border:1px solid rgba(239,68,68,0.5);border-radius:6px;font-size:0.75rem;font-weight:700;cursor:pointer;">' + esc(tr('Recall')) + '</button></td></tr>';
    }).join('') : '<tr><td colspan="6" style="padding:8px;color:var(--ti-muted, #94A3B8);">' + esc(tr('No lots yet. Receive a lot when a delivery comes in.')) + '</td></tr>';
  }

  window.toggleLotForm = function () {
    var f = $('lot-form');
    f.style.display = f.style.display === 'none' ? 'grid' : 'none';
  };
  window.reloadLots = function () { load(); };   // after a delivery read with AI (js/ai-read.js)
  window.saveLot = function (e) {
    e.preventDefault();
    send('POST', '/api/stock/lots', { item_id: $('lot-item').value, lot_number: $('lot-number').value, exp_date: $('lot-exp').value, quantity: $('lot-qty').value })
      .then(function () { $('lot-form').reset(); $('lot-form').style.display = 'none'; toast('Lot saved'); load(); if (window.renderInventoryItems) window.renderInventoryItems(); },
        function (err) { toast(err.message); });
  };

  // ---- Recall ------------------------------------------------------------------------------------
  window.showRecall = function (id) {
    getJSON('/api/stock/lots/' + id + '/recall').then(function (r) {
      recall = r;
      $('recall-box').style.display = 'block';
      $('recall-title').textContent = tr('Recall: lot {0} of {1}, used on {2} visit(s)').replace('{0}', r.lot.lot_number).replace('{1}', r.lot.item_name).replace('{2}', r.visits.length);
      $('recall-tbody').innerHTML = r.visits.length ? r.visits.map(function (v) {
        return '<tr style="border-bottom:1px solid var(--ti-panel2, #1E293B);">' + cell(day(v.datetime)) + '<td style="padding:6px 8px;font-weight:700;">' + esc(v.client_name) + '</td>'
          + cell(v.phone) + cell(v.email) + cell(v.staff_name) + cell(v.service_type) + cell(v.qty) + '</tr>';
      }).join('') : '<tr><td colspan="7" style="padding:8px;color:var(--ti-muted, #94A3B8);">' + esc(tr('This lot was not recorded on any visit.')) + '</td></tr>';
      $('recall-box').scrollIntoView({ block: 'nearest' });
    });
  };
  var rows = function () {
    return [['Date', 'Client', 'Phone', 'Email', 'Artist', 'Service', 'Quantity'].map(tr)]
      .concat(recall.visits.map(function (v) { return [day(v.datetime), v.client_name, v.phone, v.email, v.staff_name, v.service_type, v.qty]; }));
  };
  window.exportRecall = function () {
    if (!recall) return;
    var csv = rows().map(function (r) { return r.map(csvCell).join(','); }).join('\r\n');   // csvCell (app-features.js): a client field starting '=' stays text (security audit 2026-12-20)
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv' }));
    a.download = 'recall-' + recall.lot.lot_number.replace(/[^\w-]+/g, '_') + '.csv';
    document.body.appendChild(a); a.click(); a.remove();
  };
  window.printRecall = function () {
    if (!recall) return;
    var w = window.open('', '_blank');
    if (!w) { toast('Allow pop-ups to print'); return; }
    var r = rows();
    w.document.write('<!DOCTYPE html><meta charset="utf-8"><title>' + esc($('recall-title').textContent) + '</title><style>body{font-family:sans-serif;font-size:12px}table{border-collapse:collapse;width:100%}td,th{border:1px solid #999;padding:4px;text-align:left}</style>'
      + '<h2>' + esc($('recall-title').textContent) + '</h2><p>' + esc(tr('Expiry date')) + ': ' + esc(recall.lot.exp_date || '-') + '</p><table><tr>' + r[0].map(function (h) { return '<th>' + esc(h) + '</th>'; }).join('') + '</tr>'
      + r.slice(1).map(function (x) { return '<tr>' + x.map(function (v) { return '<td>' + esc(v) + '</td>'; }).join('') + '</tr>'; }).join('') + '</table>');
    w.document.close(); w.focus(); w.print();
  };

  // ---- The visit: lots used on an appointment ------------------------------------------------------
  var visit = null;
  function visitLots() {
    var item = Number($('visit-item').value);
    $('visit-lot').innerHTML = lots.filter(function (l) { return Number(l.item_id) === item; })
      .map(function (l) { return '<option value="' + Number(l.id) + '">' + esc(l.lot_number + (l.exp_date ? ' (' + l.exp_date + ')' : '')) + '</option>'; }).join('')
      + '<option value="">' + esc(tr('No lot number')) + '</option>';
  }
  function renderVisit() {
    var used = visit.used || [];
    $('visit-used').innerHTML = used.length ? used.map(function (u, n) {
      return '<div style="display:flex;align-items:center;gap:10px;padding:6px 0;border-bottom:1px solid var(--ti-line, #374151);font-size:0.88rem;"><strong>' + esc(u.item_name) + '</strong><span>' + esc(u.lot_number || tr('No lot number')) + '</span><span>x ' + esc(u.qty) + '</span>'
        + '<button type="button" onclick="removeLotUsed(' + n + ')" aria-label="' + esc(tr('Remove')) + '" style="margin-left:auto;background:none;border:1px solid rgba(239,68,68,0.5);color:var(--ti-alert-ink, #FCA5A5);border-radius:6px;padding:2px 8px;cursor:pointer;">' + esc(tr('Remove')) + '</button></div>';
    }).join('') : '<p style="margin:0;font-size:0.85rem;color:var(--ti-muted, #94A3B8);">' + esc(tr('Nothing recorded yet.')) + '</p>';
  }
  window.openVisit = function (id) {
    Promise.all([getJSON('/api/appointments'), load()]).then(function (r) {
      visit = (Array.isArray(r[0]) ? r[0] : []).find(function (a) { return Number(a.id) === Number(id); });
      if (!visit) { toast('This appointment could not be loaded'); return; }
      $('visit-who').textContent = [visit.client_name, new Date(visit.datetime).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }), visit.service_type, visit.staff_name].filter(Boolean).join(' · ');
      fillItems($('visit-item'));
      visitLots();
      renderVisit();
      if (window.renderVisitPiercings) window.renderVisitPiercings(visit);
      window.forceShowModal('visit-modal-overlay');
    });
  };
  window.addLotUsed = function (e) {
    e.preventDefault();
    send('POST', '/api/appointments/' + visit.id + '/used', { item_id: $('visit-item').value, lot_id: $('visit-lot').value || null, qty: $('visit-qty').value })
      .then(function (j) { visit.used = j.used; $('visit-qty').value = 1; renderVisit(); if (window.renderVisitPiercings) window.renderVisitPiercings(visit); load(); }, function (err) { toast(err.message); });
  };
  window.removeLotUsed = function (n) {
    send('DELETE', '/api/appointments/' + visit.id + '/used/' + n + '?of=' + (visit.used || []).length).then(function (j) { visit.used = j.used; renderVisit(); if (window.renderVisitPiercings) window.renderVisitPiercings(visit); load(); }, function (err) { toast(err.message); });
  };

  document.addEventListener('DOMContentLoaded', function () {
    load();
    var sel = $('visit-item');
    if (sel) sel.addEventListener('change', visitLots);
    var nav = $('nav-dest-inventory');
    if (nav) nav.addEventListener('click', load);   // visits recorded elsewhere since
  });
})();
