// Compliance records (1.0.62, src/compliance.js): a summary of the compliance tools' records, what falls due (also
// on the Dashboard, under Today), and the inspector pack: one PDF for a date range.
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var tr = function (s) { return (window.pdfLabel ? window.pdfLabel(s) : s); };
  var esc = function (s) { var d = document.createElement('div'); d.textContent = s == null ? '' : String(s); return d.innerHTML; };
  var getJSON = function (u) { return fetch(u).then(function (r) { return r.ok ? r.json() : null; }, function () { return null; }); };
  var today = function () { return new Date().toLocaleDateString('sv'); };
  var KINDS = { needlestick: 'Needlestick or sharps injury', reaction: 'Client reaction (allergy, fainting)', complaint: 'Complaint', other: 'Other' };
  var OPEN = { spore: 'openAutoclaveCalculatorModal', training: 'openBbpTrainingTrackerModal', service: 'openMachineMaintenanceLogbookModal', fire: 'openFireLogModal', document: 'openDocumentsModal', check: 'openFireLogModal', retention: 'openRetentionList' };

  function dueHtml(list) {
    if (!list || !list.length) return '';
    return list.map(function (d) {
      var rt = d.kind === 'retention' && d.title.match(/^Records to review: (\d+) client\(s\) not seen for over (\d+) years$/);
      var what = rt ? tr('Records to review') + ': ' + rt[1] + ' · ' + tr('not seen for over {0} years').replace('{0}', rt[2]) : d.kind === 'check' ? d.title : d.kind === 'fire' ? tr(d.title) : d.kind === 'document' ? d.title.replace(/^[^:]+/, function (m) { return tr(m); }) : d.title.replace(/^(Training certificate|Machine service|Spore test)/, function (m) { return tr(m); });
      return '<div data-due="' + esc(d.kind) + '" style="display:flex;flex-wrap:wrap;gap:6px 12px;align-items:center;font-size:0.85rem;padding:4px 0;">'
        + '<strong style="color:' + (d.overdue ? 'var(--ti-alert-ink, #F87171)' : 'var(--ti-gold, #FBBF24)') + ';">' + esc(tr(d.overdue ? 'Overdue' : 'Due soon')) + '</strong>'
        + '<span>' + esc(what) + '</span><span style="color:var(--ti-muted, #94A3B8);">' + esc(d.due) + '</span>'
        + (OPEN[d.kind] ? '<button type="button" onclick="' + OPEN[d.kind] + '()" style="margin-left:auto;padding:3px 10px;background:transparent;color:var(--ti-text, #F8FAFC);border:1px solid var(--ti-line2, #475569);border-radius:6px;font-size:0.78rem;font-weight:700;cursor:pointer;">' + esc(tr('Open the tool')) + '</button>' : '')
        + '</div>';
    }).join('');
  }

  function load() {
    loadRetention();
    getJSON('/api/compliance/due').then(function (due) {
      if ($('compliance-due')) $('compliance-due').innerHTML = dueHtml(due);
      if ($('today-due')) $('today-due').innerHTML = dueHtml(due);
    });
    var box = $('compliance-summary');
    if (!box) return;
    getJSON('/api/compliance/records').then(function (r) {
      if (!r) return;
      var open = r.sharps.filter(function (c) { return !c.collected; }).length;
      var lastSpore = r.spores.map(function (s) { return s.date; }).sort().pop();
      var tiles = [
        ['Sterilisation cycles', r.cycles.length, 'openAutoclaveCalculatorModal'],
        ['Last spore test', lastSpore || '-', 'openAutoclaveCalculatorModal'],
        ['Sharps containers not collected', open, 'openSharpsDisposalTrackerModal'],
        ['Training records', r.training.length, 'openBbpTrainingTrackerModal'],
        ['Machines', r.machines.length, 'openMachineMaintenanceLogbookModal'],
        ['Fire safety checks', (r.fire || []).length, 'openFireLogModal'],
        ['Licences and documents', (r.documents || []).length, 'openDocumentsModal'],
      ];
      box.innerHTML = tiles.map(function (t) {
        return '<button type="button" onclick="' + t[2] + '()" style="text-align:left;padding:10px 12px;background:var(--ti-panel, #111827);border:1px solid var(--ti-line, #374151);border-radius:10px;color:var(--ti-text, #F8FAFC);cursor:pointer;">'
          + '<span style="display:block;font-size:0.72rem;color:var(--ti-muted, #94A3B8);font-weight:700;">' + esc(tr(t[0])) + '</span><strong style="font-size:1.15rem;">' + esc(t[1]) + '</strong></button>';
      }).join('');
    });
  }

  // ---- Record keeping (1.0.85): the setting and the clients past it --------------------------------------------
  function loadRetention() {
    getJSON('/api/compliance/retention').then(function (r) { if (r && $('retention-years')) $('retention-years').value = String(r.years || 0); });
  }
  window.saveRetention = function (years) {
    fetch('/api/compliance/retention', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ years: Number(years) }) })
      .then(function (r) { if (!r.ok) throw new Error(); if (window.showStudioToast) window.showStudioToast(tr('Saved')); load(); })
      .catch(function () { if (window.showStudioToast) window.showStudioToast(tr('Not saved')); });
  };
  window.openRetentionList = function () {
    var o = $('retention-overlay');
    if (!o) {
      o = document.createElement('div');
      o.id = 'retention-overlay';
      o.setAttribute('role', 'dialog'); o.setAttribute('aria-modal', 'true'); o.setAttribute('aria-labelledby', 'retention-title');
      o.style.cssText = 'display:none;position:fixed;inset:0;background:rgba(15,23,42,0.88);z-index:2000008;align-items:center;justify-content:center;padding:1rem;';
      o.innerHTML = '<div style="background:var(--ti-panel, #111827);border:1px solid var(--ti-line, #374151);border-radius:16px;width:95%;max-width:560px;max-height:90vh;overflow-y:auto;color:var(--ti-text, #F9FAFB);padding:1.2rem 1.4rem;display:flex;flex-direction:column;gap:0.7rem;">'
        + '<div style="display:flex;justify-content:space-between;gap:1rem;"><h3 id="retention-title" style="margin:0;font-size:1.15rem;font-weight:800;">' + esc(tr('Clients to review')) + '</h3>'
        + '<button type="button" onclick="forceHideModal(\'retention-overlay\')" aria-label="' + esc(tr('Close')) + '" style="background:none;border:none;color:var(--ti-muted, #9CA3AF);font-size:1.5rem;cursor:pointer;">&times;</button></div>'
        + '<p style="margin:0;font-size:0.82rem;color:var(--ti-muted, #9CA3AF);">' + esc(tr('Not seen for longer than the time you chose. Open each one: archive the client, then use Erase data. Signed forms are kept for the time you choose there.')) + '</p>'
        + '<div id="retention-list" style="display:flex;flex-direction:column;gap:6px;font-size:0.88rem;"></div></div>';
      document.body.appendChild(o);
    }
    forceShowModal('retention-overlay');
    getJSON('/api/compliance/retention').then(function (r) {
      var box = $('retention-list');
      if (!r || !r.years) { box.innerHTML = '<p style="margin:0;">' + esc(tr('Choose first how long records are kept.')) + '</p>'; return; }
      box.innerHTML = !r.clients.length ? '<p style="margin:0;">' + esc(tr('No client is past that time.')) + '</p>' : r.clients.map(function (c) {
        return '<div data-retention="' + c.id + '" style="display:flex;justify-content:space-between;gap:8px;align-items:center;border:1px solid var(--ti-line, #374151);border-radius:8px;padding:6px 10px;">'
          + '<span><strong>' + esc(c.name) + '</strong> · ' + esc(tr('Last visit')) + ' ' + esc(c.last) + (c.archived ? ' · ' + esc(tr('Archived')) : '') + '</span>'
          + '<button type="button" onclick="forceHideModal(\'retention-overlay\');openClientProfileModal(' + Number(c.id) + ')" style="padding:3px 10px;background:transparent;color:inherit;border:1px solid var(--ti-line2, #475569);border-radius:6px;font-weight:700;cursor:pointer;">' + esc(tr('Open')) + '</button></div>';
      }).join('');
    });
  };

  // ---- Inspection day (1.0.84): ready or not, what to fix, and both packs in one place ---------------------------
  var dueText = function (t) {   // the server's sentence, in the CRM's language
    var m = t.match(/^(Overdue|Due soon): (.*) \((\d{4}-\d{2}-\d{2})\)$/);
    if (m) { var what = m[2].replace(/^(Training certificate|Machine service|Spore test|Smoke and CO detectors: monthly check|Fire extinguisher: monthly check|Fire extinguisher: yearly inspection)/, function (x) { return tr(x); })
      .replace(/^(Studio licence or health permit|Artist licence|Business licence|Insurance policy|Clinical waste contract|Booth renter agreement|Hepatitis B vaccination|Other document)/, function (x) { return tr(x); });
      return tr(m[1]) + ': ' + what + ' (' + m[3] + ')'; }
    var h = t.match(/^No Hepatitis B record for (.*)$/);
    return h ? tr('No Hepatitis B record for') + ' ' + h[1] : tr(t);
  };
  window.openInspectionDay = function () {
    var o = $('inspection-day-overlay');
    if (!o) {
      o = document.createElement('div');
      o.id = 'inspection-day-overlay';
      o.setAttribute('role', 'dialog'); o.setAttribute('aria-modal', 'true'); o.setAttribute('aria-labelledby', 'inspection-day-title');
      o.style.cssText = 'display:none;position:fixed;inset:0;background:rgba(15,23,42,0.88);z-index:2000008;align-items:center;justify-content:center;padding:1rem;';
      o.innerHTML = '<div style="background:var(--ti-panel, #111827);border:1px solid var(--ti-line, #374151);border-radius:16px;width:95%;max-width:640px;max-height:92vh;overflow-y:auto;color:var(--ti-text, #F9FAFB);padding:1.2rem 1.4rem;display:flex;flex-direction:column;gap:0.8rem;">'
        + '<div style="display:flex;justify-content:space-between;gap:1rem;"><h3 id="inspection-day-title" style="margin:0;font-size:1.2rem;font-weight:800;">' + esc(tr('Inspection day')) + '</h3>'
        + '<button type="button" onclick="forceHideModal(\'inspection-day-overlay\')" aria-label="' + esc(tr('Close')) + '" style="background:none;border:none;color:var(--ti-muted, #9CA3AF);font-size:1.5rem;cursor:pointer;">&times;</button></div>'
        + '<div id="inspection-day-verdict" style="padding:0.8rem 1rem;border-radius:10px;font-weight:800;"></div>'
        + '<div id="inspection-day-list" style="display:flex;flex-direction:column;gap:6px;font-size:0.88rem;"></div>'
        + '<p style="margin:0;font-size:0.82rem;color:var(--ti-muted, #9CA3AF);">' + esc(tr('The packs cover the dates chosen for the inspector pack on the Compliance screen.')) + '</p>'
        + '<div style="display:flex;flex-wrap:wrap;gap:8px;"><button type="button" onclick="inspectionDayPack()" style="padding:0.5rem 1rem;border-radius:8px;border:none;font-weight:800;cursor:pointer;background:var(--ti-blue-deep, #0D9488);color:#FFF;">' + esc(tr('Download the inspector pack')) + '</button>'
        + '<button type="button" onclick="inspectionDayFire()" style="padding:0.5rem 1rem;border-radius:8px;border:none;font-weight:800;cursor:pointer;background:var(--ti-alert, #DC2626);color:#FFF;">' + esc(tr('Download the fire safety PDF')) + '</button></div></div>';
      document.body.appendChild(o);
    }
    forceShowModal('inspection-day-overlay');
    getJSON('/api/compliance/readiness').then(function (r) {
      if (!r || !r.items) return;
      var v = $('inspection-day-verdict');
      v.textContent = tr(r.ready ? (r.items.length ? 'Ready, with a few things worth doing' : 'Ready: nothing missing, nothing overdue') : 'Not ready yet: fix the red lines first');
      v.style.background = r.ready ? 'rgba(16,185,129,0.15)' : 'rgba(239,68,68,0.15)';
      v.style.color = r.ready ? 'var(--ti-green, #34D399)' : 'var(--ti-alert-ink, #F87171)';
      $('inspection-day-list').innerHTML = r.items.map(function (i) {
        return '<div data-ready="' + i.level + '" style="display:flex;gap:8px;align-items:baseline;"><span style="width:10px;height:10px;border-radius:50%;flex:0 0 auto;background:' + (i.level === 'red' ? 'var(--ti-alert, #EF4444)' : 'var(--ti-gold, #F59E0B)') + ';"></span><span>' + esc(dueText(i.text)) + '</span></div>';
      }).join('');
    });
  };
  window.inspectionDayPack = function () { var f = $('inspector-pack-form'); if (f) f.requestSubmit(); };
  window.inspectionDayFire = function () { if (window.downloadFirePackFor) window.downloadFirePackFor($('pack-from').value, $('pack-to').value); };

  // ---- The inspector pack -------------------------------------------------------------------------
  window.downloadInspectorPack = function (e) {
    e.preventDefault();
    var from = $('pack-from').value, to = $('pack-to').value, names = $('pack-names').checked, aftercare = $('pack-aftercare') && $('pack-aftercare').checked;
    if (!(window.jspdf && window.jspdf.jsPDF)) { if (window.showStudioToast) window.showStudioToast(tr('The PDF library did not load')); return; }
    getJSON('/api/compliance/pack?from=' + from + '&to=' + to + (names ? '&names=1' : '') + (aftercare ? '&aftercare=1' : '')).then(function (p) {
      if (!p || !p.cycles) { if (window.showStudioToast) window.showStudioToast(tr('Choose the first and the last day')); return; }
      var doc = new window.jspdf.jsPDF();
      var id = window.studioIdentity ? window.studioIdentity() : {};
      var y = 18;
      doc.setFontSize(15); doc.text(tr('Inspector pack'), 14, y);
      doc.setFontSize(9); y += 7;
      [id.name, id.address, tr('From') + ' ' + from + ' ' + tr('To') + ' ' + to, tr('Printed') + ' ' + new Date().toLocaleString()].filter(Boolean).forEach(function (l) { doc.text(String(l), 14, y); y += 5; });
      var section = function (title, head, rows, empty) {
        if (y > 260) { doc.addPage(); y = 18; }
        doc.setFontSize(12); doc.text(tr(title), 14, y + 6); doc.setFontSize(9);
        if (!rows.length) { doc.text(tr(empty || 'Nothing recorded in these dates.'), 14, y + 12); y += 18; return; }
        doc.autoTable({ head: [head.map(tr)], body: rows, startY: y + 9, styles: { fontSize: 7.5 }, margin: { left: 14, right: 14 } });
        y = doc.lastAutoTable.finalY + 4;
      };
      var res = function (v) { return v ? tr(v === 'pass' ? 'Pass' : v === 'fail' ? 'Fail' : v) : ''; };
      section('Sterilisation cycles', ['Date', 'Time', 'Cycle or batch', 'Autoclave', 'Operator', 'Temperature (°C)', 'Minutes', 'Indicator', 'Status', 'Recorded in'],
        p.cycles.map(function (c) { return [c.date, c.time, c.batch, c.autoclave, c.operator, c.temperature == null ? '' : c.temperature, c.minutes == null ? '' : c.minutes, res(c.result), c.status, c.source]; }));
      section('Spore tests', ['Date', 'Result', 'Indicator lot', 'Operator', 'Autoclave'], p.spores.map(function (s) { return [s.date, res(s.result), s.lot, s.operator, s.autoclave]; }));
      section('Sharps containers', ['Container', 'Station', 'Size', 'Opened', 'Sealed', 'Collected', 'Carrier', 'Consignment'],
        p.sharps.map(function (c) { return [c.ref, c.station, c.size, c.opened, c.sealed, c.collected, c.carrier, c.consignment]; }));
      section('Training and certificates', ['Name', 'Role', 'Completed', 'Provider', 'Expires'], p.training.map(function (t) { return [t.name, t.role, t.completed, t.provider, t.expiry]; }), 'No training recorded.');
      section('Machine services', ['Date', 'Machine', 'Service', 'Technician', 'Notes'], p.services.map(function (s) { return [s.date, s.machine, s.type, s.technician, s.notes]; }));
      if (p.machines.length) section('Machines: next service', ['Machine', 'Serial number', 'Next service'], p.machines.map(function (m) { return [m.name, m.serial, m.next]; }));
      section('Lots received or expiring', ['Item', 'Lot number', 'Expiry date', 'Received', 'Quantity'], p.lots.map(function (l) { return [l.item, l.lot, l.expiry, l.received, l.quantity]; }));
      section('Lots used on visits', names ? ['Date', 'Item', 'Lot number', 'Quantity', 'Client'] : ['Date', 'Item', 'Lot number', 'Quantity'],
        p.lotsUsed.map(function (u) { var r = [u.date, u.item, u.lot, u.qty]; if (names) r.push(u.client); return r; }));
      section('Incidents', ['When', 'Kind', 'Client', 'Staff', 'What happened', 'What was done', 'Follow-up'],
        p.incidents.map(function (i) { return [i.when, tr(KINDS[i.kind] || i.kind), i.client === 'Client' ? tr('Client') : i.client, i.staff, i.what, i.done, [i.follow, i.notes].filter(Boolean).join(' | ')]; }));   // the follow-up notes (1.0.78) in the same column: a PDF page has no room for an eighth
      if (aftercare) section('Aftercare sheets given', names ? ['Date', 'Sheet', 'Procedure', 'Given by', 'Client'] : ['Date', 'Sheet', 'Procedure', 'Given by'],
        p.aftercare.map(function (a) { var r = [a.date, a.sheet, a.procedure, a.by]; if (names) r.push(a.client); return r; }));
      doc.save('inspector-pack-' + from + '-to-' + to + '.pdf');
    });
  };

  document.addEventListener('DOMContentLoaded', function () {
    var t = today(), d = new Date(); d.setMonth(d.getMonth() - 3);
    if ($('pack-to')) $('pack-to').value = t;
    if ($('pack-from')) $('pack-from').value = d.toLocaleDateString('sv');
    load();
    var nav = $('nav-dest-compliance');
    if (nav) nav.addEventListener('click', load);
    // a tool window closed: its records may have changed
    ['closeAutoclaveCalculatorModal', 'closeSharpsDisposalTrackerModal', 'closeBbpTrainingTrackerModal', 'closeMachineMaintenanceLogbookModal'].forEach(function (n) {
      var close = window[n];
      if (typeof close === 'function') window[n] = function () { var r = close.apply(this, arguments); load(); return r; };
    });
    document.addEventListener('visibilitychange', function () { if (!document.hidden) load(); });
    setInterval(load, 10 * 60 * 1000);
  });
  window.renderComplianceRecords = load;
})();
