// The owner's month report (1.0.64, src/month-report.js): on the Finance screen, as a PDF and as a CSV.
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var tr = function (s) { return (window.pdfLabel ? window.pdfLabel(s) : s); };
  var esc = function (s) { var d = document.createElement('div'); d.textContent = s == null ? '' : String(s); return d.innerHTML; };
  var money = function (n) { return window.StudioSettings ? window.StudioSettings.format(n) : Number(n).toFixed(2); };
  var report = null;

  function rows(r) {   // the same lines for the screen, the PDF and the CSV
    return {
      summary: [['Takings', money(r.takings)], ['Appointments', r.appointments], ['Completed', r.completed], ['No-shows', r.no_shows], ['Cancelled', r.cancelled],
        ['Clients seen', r.clients_seen], ['Booked again', r.rebooking_rate == null ? '-' : r.rebooked + ' (' + r.rebooking_rate + '%)'],
        ['Stock spend (purchase orders)', money(r.stock_spend) + ' (' + r.orders + ')']],
      artists: r.artists.map(function (a) { return [a.artist, money(a.takings), a.appointments, a.completed, a.no_shows]; }),
      services: r.top_services.map(function (s) { return [s.service, s.count]; }),
    };
  }
  var table = function (head, body) {
    return '<table style="width:100%;border-collapse:collapse;font-size:0.85rem;margin-top:8px;"><thead><tr>' + head.map(function (h) { return '<th style="text-align:left;padding:6px 8px;border-bottom:1px solid var(--ti-line, #374151);color:var(--ti-muted, #94A3B8);">' + esc(tr(h)) + '</th>'; }).join('')
      + '</tr></thead><tbody>' + body.map(function (r) { return '<tr>' + r.map(function (c) { return '<td style="padding:6px 8px;border-bottom:1px solid var(--ti-panel2, #1E293B);">' + esc(c) + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table>';
  };
  var ARTIST_HEAD = ['Artist', 'Takings', 'Appointments', 'Completed', 'No-shows'];

  window.loadMonthReport = function () {
    var m = $('month-report-month').value;
    return fetch('/api/reports/month?month=' + encodeURIComponent(m)).then(function (r) { return r.json(); }).then(function (r) {
      if (r.error) { $('month-report-body').textContent = tr(r.error); report = null; return null; }
      report = r;
      var x = rows(r);
      $('month-report-body').innerHTML = '<div style="display:grid;grid-template-columns:repeat(auto-fit, minmax(150px, 1fr));gap:8px;">'
        + x.summary.map(function (s) { return '<div style="padding:8px 10px;background:var(--ti-bg2, #0F172A);border:1px solid var(--ti-panel2, #1E293B);border-radius:10px;"><span style="display:block;font-size:0.72rem;color:var(--ti-muted, #94A3B8);font-weight:700;">' + esc(tr(s[0])) + '</span><strong>' + esc(s[1]) + '</strong></div>'; }).join('') + '</div>'
        + (x.artists.length ? table(ARTIST_HEAD, x.artists) : '')
        + (x.services.length ? table(['Top services', 'Completed'], x.services) : '');
      return r;
    });
  };

  window.exportMonthReport = function (kind) {
    (report && report.month === $('month-report-month').value ? Promise.resolve(report) : window.loadMonthReport()).then(function (r) {
      if (!r) return;
      var x = rows(r), name = 'month-report-' + r.month;
      if (kind === 'csv') {
        var q = function (v) { v = String(v == null ? '' : v); return /[",\n]/.test(v) || /^[=+\-@]/.test(v) ? '"' + (/^[=+\-@]/.test(v) ? "'" : '') + v.replace(/"/g, '""') + '"' : v; };
        var lines = [[tr('Month report'), r.month]].concat(x.summary.map(function (s) { return [tr(s[0]), s[1]]; }), [[]], [ARTIST_HEAD.map(tr)], x.artists, [[]], [[tr('Top services'), tr('Completed')]], x.services);
        var blob = new Blob(['﻿' + lines.map(function (l) { return l.map(q).join(','); }).join('\r\n')], { type: 'text/csv;charset=utf-8' });
        var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name + '.csv'; document.body.appendChild(a); a.click(); a.remove();
        return;
      }
      var doc = new window.jspdf.jsPDF();
      var id = window.studioIdentity ? window.studioIdentity() : {};
      doc.setFontSize(15); doc.text(tr('Month report') + ': ' + r.month, 14, 18);
      doc.setFontSize(9); if (id.name) doc.text(String(id.name), 14, 25);
      doc.autoTable({ body: x.summary.map(function (s) { return [tr(s[0]), s[1]]; }), startY: 30, styles: { fontSize: 9 }, margin: { left: 14, right: 14 } });
      if (x.artists.length) doc.autoTable({ head: [ARTIST_HEAD.map(tr)], body: x.artists, startY: doc.lastAutoTable.finalY + 6, styles: { fontSize: 9 }, margin: { left: 14, right: 14 } });
      if (x.services.length) doc.autoTable({ head: [[tr('Top services'), tr('Completed')]], body: x.services, startY: doc.lastAutoTable.finalY + 6, styles: { fontSize: 9 }, margin: { left: 14, right: 14 } });
      doc.save(name + '.pdf');
    });
  };

  document.addEventListener('DOMContentLoaded', function () {
    var d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1);   // last month: the one the owner closes
    if ($('month-report-month')) $('month-report-month').value = d.toLocaleDateString('sv').slice(0, 7);   // local: in UTC+7 the 1st is still last month in UTC
  });
})();
