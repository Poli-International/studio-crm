// The incident log (Compliance, 1.0.57): a needlestick, a client's reaction, a complaint, with what was done.
// Entries are kept as written: the server has no way to change or remove one; a correction is a new entry.
(function () {
  var KINDS = { needlestick: 'Needlestick or sharps injury', reaction: 'Client reaction (allergy, fainting)', complaint: 'Complaint', other: 'Other' };
  var list = [];
  var $ = function (id) { return document.getElementById(id); };
  var tr = function (s) { return (window.pdfLabel ? window.pdfLabel(s) : s); };
  var esc = function (s) { var d = document.createElement('div'); d.textContent = s == null ? '' : String(s); return d.innerHTML; };
  var nowLocal = function () { var d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };
  var get = function (u) { return fetch(u).then(function (r) { return r.ok ? r.json() : []; }, function () { return []; }); };

  function render() {
    var box = $('incident-log-list');
    if (!list.length) { box.innerHTML = '<p style="margin:0;color:var(--ti-muted, #9CA3AF);font-size:0.9rem;">No incidents recorded.</p>'; return; }
    box.innerHTML = list.map(function (i) {
      var who = [i.client_name, i.staff_name].filter(Boolean).map(esc).join(' · ');
      return '<div data-incident="' + i.id + '" style="border:1px solid var(--ti-line, #374151);border-radius:10px;padding:0.8rem 1rem;background:var(--ti-bg2, #0F172A);">'
        + '<div style="display:flex;flex-wrap:wrap;gap:6px 12px;align-items:baseline;font-size:0.82rem;color:var(--ti-muted, #9CA3AF);">'
        + '<strong style="color:var(--ti-alert-ink, #F87171);font-size:0.9rem;">' + esc(KINDS[i.kind] || i.kind) + '</strong>'
        + '<span>' + esc(String(i.occurred_at).replace('T', ' ')) + '</span>' + (who ? '<span>' + who + '</span>' : '') + '</div>'
        + '<p style="margin:6px 0 0;font-size:0.88rem;"><strong>What happened</strong>: <span>' + esc(i.what_happened) + '</span></p>'
        + '<p style="margin:4px 0 0;font-size:0.88rem;"><strong>What was done</strong>: <span>' + esc(i.action_taken) + '</span></p>'
        + (i.follow_up ? '<p style="margin:4px 0 0;font-size:0.88rem;"><strong>Follow-up</strong>: <span>' + esc(i.follow_up) + '</span></p>' : '')
        + '</div>';
    }).join('');
  }
  function load() { return get('/api/incidents').then(function (l) { list = Array.isArray(l) ? l : []; render(); }); }

  window.openIncidentLogModal = function () {
    $('incident-form').style.display = 'none';
    $('incident-msg').textContent = '';
    forceShowModal('incident-log-modal-overlay');
    return load();
  };
  window.closeIncidentLogModal = function () { forceHideModal('incident-log-modal-overlay'); };
  window.showIncidentForm = function () {
    var f = $('incident-form');
    f.reset();
    $('incident-when').value = nowLocal();
    f.style.display = 'flex';
    Promise.all([get('/api/clients'), get('/api/staff')]).then(function (r) {
      $('incident-client').innerHTML = '<option value="">' + esc(tr('No client')) + '</option>'
        + r[0].map(function (c) { return '<option value="' + c.id + '">' + esc(c.name) + '</option>'; }).join('');
      $('incident-staff').innerHTML = '<option value="">' + esc(tr('Nobody from the team')) + '</option>'
        + r[1].filter(function (s) { return s.active !== false; }).map(function (s) { return '<option>' + esc(s.name) + '</option>'; }).join('');
    });
    $('incident-when').focus();
  };
  window.saveIncident = function (e) {
    e.preventDefault();
    var msg = $('incident-msg');
    var body = { occurred_at: $('incident-when').value, kind: $('incident-kind').value, client_id: $('incident-client').value || null,
      staff_name: $('incident-staff').value, what_happened: $('incident-what').value, action_taken: $('incident-done').value, follow_up: $('incident-follow').value };
    return fetch('/api/incidents', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || 'Not saved'); }); })
      .then(function () { $('incident-form').style.display = 'none'; msg.textContent = ''; return load(); })
      .catch(function (err) { msg.textContent = tr(err.message); });
  };
  var HEAD = ['Date and time', 'Kind', 'Client', 'Staff member', 'What happened', 'What was done', 'Follow-up'];
  var rows = function () { return list.map(function (i) { return [String(i.occurred_at).replace('T', ' '), tr(KINDS[i.kind] || i.kind), i.client_name || '', i.staff_name || '', i.what_happened, i.action_taken, i.follow_up || '']; }); };
  window.exportIncidents = function (format) {
    if (format === 'pdf') downloadPdfTable('incident_log.pdf', 'Incident log', HEAD, rows());
    else downloadCsv('incident_log.csv', HEAD.map(tr), rows());
  };
})();
