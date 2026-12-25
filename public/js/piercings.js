// Piercing record (1.0.64, src/piercings.js): the piercings done at a visit, in the visit window (from Today or the
// Calendar list), and all of a client's piercings in the client record's Piercings tab.
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var tr = function (s) { return (window.pdfLabel ? window.pdfLabel(s) : s); };
  var esc = function (s) { var d = document.createElement('div'); d.textContent = s == null ? '' : String(s); return d.innerHTML; };
  var toast = function (m) { if (window.showStudioToast) window.showStudioToast(tr(m)); };
  var send = function (method, u, body) {
    return fetch(u, { method: method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error(j.error || 'Could not save'); return j; }); });
  };
  var THREAD = { internal: 'Internally threaded', external: 'Externally threaded', threadless: 'Threadless (push-pin)', none: 'No threading (ring)' };
  var visit = null;
  var day = function (d) { return d ? new Date(d + 'T12:00:00').toLocaleDateString() : ''; };
  var jewellery = function (p) { return [p.material, p.gauge, p.length, p.threading ? tr(THREAD[p.threading]) : ''].filter(Boolean).join(' · '); };

  function line(p, n, removable) {
    return '<div style="display:flex;flex-wrap:wrap;align-items:center;gap:6px 12px;padding:6px 0;border-bottom:1px solid var(--ti-line, #374151);font-size:0.88rem;">'
      + '<strong>' + esc(p.placement) + '</strong><span>' + esc(jewellery(p)) + '</span>'
      + (p.lot_number ? '<span style="color:var(--ti-muted, #94A3B8);">' + esc(tr('Lot')) + ' ' + esc(p.lot_number) + '</span>' : '')
      + (p.downsize_date ? '<span style="color:var(--ti-gold, #FBBF24);">' + esc(tr('Downsize')) + ' ' + esc(day(p.downsize_date)) + '</span>' : '')
      + (p.checkup_date ? '<span style="color:var(--ti-blue-ink, #67E8F9);">' + esc(tr('Check-up')) + ' ' + esc(day(p.checkup_date)) + '</span>' : '')
      + (p.notes ? '<span style="flex-basis:100%;color:var(--ti-text2, #D1D5DB);">' + esc(p.notes) + '</span>' : '')
      + (removable ? '<button type="button" onclick="removePiercing(' + n + ')" aria-label="' + esc(tr('Remove')) + '" style="margin-left:auto;background:none;border:1px solid rgba(239,68,68,0.5);color:var(--ti-alert-ink, #FCA5A5);border-radius:6px;padding:2px 8px;cursor:pointer;">&times;</button>' : '')
      + '</div>';
  }

  // the visit window (js/lots.js calls this when it opens)
  window.renderVisitPiercings = function (v) {
    visit = v;
    var list = visit.piercings || [];
    $('visit-piercings').innerHTML = list.length ? list.map(function (p, n) { return line(p, n, true); }).join('')
      : '<p style="margin:0;font-size:0.85rem;color:var(--ti-muted, #94A3B8);">' + esc(tr('No piercing recorded at this visit.')) + '</p>';
    $('piercing-lot').innerHTML = '<option value="">' + esc(tr('No lot')) + '</option>' + (visit.used || []).filter(function (u) { return u.lot_id; })
      .map(function (u) { return '<option value="' + Number(u.lot_id) + '">' + esc(u.item_name + ' · ' + u.lot_number) + '</option>'; }).join('');
    // a visit that is a piercing opens the section
    $('visit-piercings-box').open = list.length > 0 || /pierc/i.test(visit.service_type || '');
  };
  window.addPiercing = function (e) {
    e.preventDefault();
    var f = ['placement', 'material', 'gauge', 'length', 'threading', 'lot', 'downsize', 'checkup', 'notes'].reduce(function (o, k) { o[k] = $('piercing-' + k).value; return o; }, {});
    send('POST', '/api/appointments/' + visit.id + '/piercings', { placement: f.placement, material: f.material, gauge: f.gauge, length: f.length, threading: f.threading,
      lot_id: f.lot || null, downsize_date: f.downsize, checkup_date: f.checkup, notes: f.notes })
      .then(function (j) { visit.piercings = j.piercings; $('piercing-form').reset(); window.renderVisitPiercings(visit); toast('Piercing recorded'); }, function (err) { toast(err.message); });
  };
  window.removePiercing = function (n) {
    send('DELETE', '/api/appointments/' + visit.id + '/piercings/' + n + '?of=' + (visit.piercings || []).length).then(function (j) { visit.piercings = j.piercings; window.renderVisitPiercings(visit); }, function (err) { toast(err.message); });
  };

  // the client record's Piercings tab (app-features.js switchClientProfileTab)
  window.renderClientPiercings = function (body, appointments) {
    var rows = (appointments || []).filter(function (a) { return (a.piercings || []).length; })
      .sort(function (x, y) { return String(y.datetime || '').localeCompare(String(x.datetime || '')); });
    body.innerHTML = rows.length ? rows.map(function (a) {
      return '<div style="margin-bottom:14px;"><div style="font-size:0.8rem;font-weight:800;color:var(--ti-muted, #94A3B8);">' + esc(new Date(a.datetime).toLocaleDateString())
        + (a.service_type ? ' · ' + esc(a.service_type) : '') + (a.staff_name ? ' · ' + esc(a.staff_name) : '')
        + ' <button type="button" onclick="openVisit(' + Number(a.id) + ')" style="margin-left:6px;padding:2px 8px;background:transparent;color:var(--ti-text, #F8FAFC);border:1px solid var(--ti-line2, #475569);border-radius:6px;font-size:0.75rem;cursor:pointer;">' + esc(tr('Open the visit')) + '</button></div>'
        + a.piercings.map(function (p) { return line(p, 0, false); }).join('') + '</div>';
    }).join('') : '<p style="color:var(--ti-muted, #94A3B8);">' + esc(tr('No piercing recorded yet. Record one from the visit: Today, or Lots used in the Calendar list.')) + '</p>';
  };
})();
