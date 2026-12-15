// 1.0.74, BYOK C: "Ask the records" on the Dashboard and "In plain words" on the Month report (src/ai-features.js).
// Ask the records: the AI only says which question it is and fills its blanks (dates, a lot, a name); the answer
// comes from the CRM's own lists, fetched here with the person's own access, so nobody sees more than before.
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var tr = function (en, a, b) { var t = (window.i18nPhrases && window.i18nPhrases.translate(en)) || en; return t.replace('{0}', a == null ? '' : a).replace('{1}', b == null ? '' : b); };
  var lang = function () { return (window.i18n && window.i18n.getLanguage && window.i18n.getLanguage()) || 'en'; };
  var esc = function (s) { var d = document.createElement('div'); d.textContent = s == null ? '' : String(s); return d.innerHTML; };
  var post = function (url, body) {
    return fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { return { ok: r.ok, j: j }; }); });
  };
  var get = function (url) {
    return fetch(url).then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error(j.error || 'The CRM did not answer'); return j; }); });
  };
  var low = function (s) { return String(s || '').toLowerCase(); };
  var word = function (s) { s = String(s || ''); return tr(s.charAt(0).toUpperCase() + s.slice(1)); };   // a status or stage, as the screens name it
  var day = function (d) { return String(d || '').slice(0, 10); };
  var addDays = function (d, n) { var x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  var between = function (d, from, to) { d = day(d); return !!d && (!from || d >= from) && (!to || d <= to); };
  var client = function (id, name) {
    return id ? '<button type="button" class="ai-ask-client" data-id="' + esc(id) + '" style="background:none;border:none;padding:0;color:var(--ti-blue, #38BDF8);text-decoration:underline;cursor:pointer;font:inherit;">' + esc(name || '?') + '</button>' : esc(name || '');
  };

  // each question: what the CRM understood (shown first, so a wrong pick is plain to see), and its answer
  var ANSWER = {
    lot: function (p) {
      return { said: tr('Who had lot {0}', p.lot), rows: get('/api/stock/lots').then(function (lots) {
        var mine = lots.filter(function (l) { return low(l.lot_number).replace(/\s/g, '') === low(p.lot).replace(/\s/g, ''); });
        return Promise.all(mine.map(function (l) { return get('/api/stock/lots/' + l.id + '/recall'); })).then(function (all) {
          return [].concat.apply([], all.map(function (r) { return r.visits.map(function (v) { return [day(v.datetime), client(v.client_id, v.client_name), esc(v.staff_name), esc(v.service_type), esc(r.lot.item_name)]; }); }));
        });
      }), head: ['Date', 'Client', 'Artist', 'Service', 'Item'] };
    },
    piercings_due: function (p, today) {
      var from = p.from || today, to = p.to || addDays(today, 30);
      var what = p.what === 'downsize' ? ['downsize'] : p.what === 'checkup' ? ['checkup'] : ['downsize', 'checkup'];
      return { said: tr(p.what === 'downsize' ? 'Downsizes due from {0} to {1}' : p.what === 'checkup' ? 'Check-ups due from {0} to {1}' : 'Downsizes and check-ups due from {0} to {1}', from, to),
        rows: get('/api/appointments').then(function (list) {
          var out = [];
          list.forEach(function (a) {
            if (a.archived) return;
            (a.piercings || []).forEach(function (pc) {
              what.forEach(function (w) { var d = pc[w + '_date']; if (between(d, from, to)) out.push([d, tr(w === 'downsize' ? 'Downsize' : 'Check-up'), client(a.client_id, a.client_name), esc(pc.placement)]); });
            });
          });
          return out.sort(function (x, y) { return x[0].localeCompare(y[0]); });
        }), head: ['Date', 'What', 'Client', 'Placement'] };
    },
    appointments: function (p, today) {
      var from = p.from || today, to = p.to || addDays(from, 7);
      var said = tr('Appointments from {0} to {1}', from, to) + (p.name ? ', ' + p.name : '') + (p.service ? ', ' + p.service : '');
      return { said: said, rows: get('/api/appointments').then(function (list) {
        return list.filter(function (a) {
          return !a.archived && between(a.datetime, from, to)
            && (!p.name || low(a.client_name).indexOf(low(p.name)) >= 0 || low(a.staff_name).indexOf(low(p.name)) >= 0)
            && (!p.service || low(a.service_type).indexOf(low(p.service)) >= 0);
        }).sort(function (x, y) { return String(x.datetime).localeCompare(String(y.datetime)); })
          .map(function (a) { return [String(a.datetime || '').slice(0, 16).replace('T', ' '), client(a.client_id, a.client_name), esc(a.staff_name), esc(a.service_type), esc(word(a.status))]; });
      }), head: ['When', 'Client', 'Artist', 'Service', 'Status'] };
    },
    lots_expiring: function (p, today) {
      var to = p.to || addDays(today, 30);
      return { said: tr('Lots out of date by {0}', to), rows: get('/api/stock/lots').then(function (lots) {
        return lots.filter(function (l) { return l.exp_date && day(l.exp_date) <= to; }).sort(function (x, y) { return x.exp_date.localeCompare(y.exp_date); })
          .map(function (l) { return [esc(l.exp_date), esc(l.item_name), esc(l.lot_number), day(l.exp_date) < today ? tr('Out of date') : '']; });
      }), head: ['Expires', 'Item', 'Lot', ''] };
    },
    stock_low: function () {
      return { said: tr('Stock at or below its reorder level'), rows: window.lowStockRows().then(function (rows) {
        return rows.map(function (r) { return [esc(r[1]), esc(r[3]), esc(r[4]), esc(r[5])]; });
      }), head: ['Item', 'In stock', 'Reorder at', 'Supplier'] };
    },
    compliance_due: function () {
      return { said: tr('Compliance due or overdue'), rows: get('/api/compliance/due').then(function (list) {
        return list.map(function (d) { return [esc(d.due), esc(d.title), d.overdue ? tr('Overdue') : '']; });
      }), head: ['Due', 'What', ''] };
    },
    enquiries_open: function () {
      return { said: tr('Enquiries still waiting'), rows: get('/api/enquiries').then(function (list) {
        return list.filter(function (e) { return ['booked', 'lost'].indexOf(e.stage) < 0; })
          .map(function (e) { return [day(e.updated_at || e.created_at), esc(e.name), esc(word(e.stage || 'enquiry')), esc(e.wants)]; });
      }), head: ['Last change', 'Name', 'Stage', 'What they want'] };
    },
  };
  var CAN = ['Who had lot 2311-B?', 'Downsizes due this month', "Mali's appointments next week", 'Lots out of date soon', 'Stock running low', 'What compliance is due?', 'Enquiries still waiting'];

  function table(head, rows) {
    if (!rows.length) return '<p style="margin:6px 0 0;color:var(--ti-muted, #94A3B8);">' + esc(tr('Nothing found.')) + '</p>';
    return '<table style="width:100%;border-collapse:collapse;font-size:0.85rem;margin-top:6px;"><thead><tr>' + head.map(function (h) { return '<th style="text-align:left;padding:5px 8px;border-bottom:1px solid var(--ti-line, #334155);">' + esc(h && tr(h)) + '</th>'; }).join('')
      + '</tr></thead><tbody>' + rows.map(function (r) { return '<tr>' + r.map(function (c) { return '<td style="padding:5px 8px;border-bottom:1px solid var(--ti-panel2, #1E293B);">' + c + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table>';
  }

  window.askTheRecords = function (e) {
    if (e) e.preventDefault();
    var out = $('ai-ask-answer');
    out.textContent = tr('Asking the AI...');
    post('/api/ai/ask', { question: $('ai-ask-q').value, lang: lang() }).then(function (x) {
      if (!x.ok) { out.textContent = tr(x.j.error || 'The AI did not answer'); return; }
      var p = x.j.pick, q = ANSWER[p.question];
      if (!q) { out.innerHTML = '<p style="margin:0;">' + esc(tr('The CRM cannot answer that from its records. It can answer, for example:')) + '</p><ul style="margin:4px 0 0;padding-left:18px;">' + CAN.map(function (c) { return '<li>' + esc(tr(c)) + '</li>'; }).join('') + '</ul>'; return; }
      var a = q(p, x.j.today);
      out.innerHTML = '<p style="margin:0;font-weight:700;">' + esc(a.said) + '</p><p style="margin:2px 0 0;font-size:0.75rem;color:var(--ti-muted, #94A3B8);">' + esc(tr('The AI chose the question; the answer comes from your records.')) + '</p><div id="ai-ask-rows">' + esc(tr('Looking...')) + '</div>';
      a.rows.then(function (rows) { $('ai-ask-rows').innerHTML = table(a.head, rows); }, function (err) { $('ai-ask-rows').textContent = tr(err.message); });
    }, function () { out.textContent = tr('The AI did not answer'); });
  };
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('.ai-ask-client');
    if (b && window.openClientProfileModal) window.openClientProfileModal(Number(b.getAttribute('data-id')));
  });

  // The month in plain words, under the Month report
  window.monthInWords = function () {
    var out = $('month-report-words');
    out.style.display = '';
    out.textContent = tr('Asking the AI...');
    post('/api/ai/month', { month: $('month-report-month').value, lang: lang() }).then(function (x) {
      if (!x.ok) { out.textContent = tr(x.j.error || 'The AI did not answer'); return; }
      out.innerHTML = '<p style="margin:0;white-space:pre-wrap;">' + esc(x.j.text) + '</p><p style="margin:4px 0 0;font-size:0.75rem;color:var(--ti-muted, #94A3B8);">' + esc(tr('Written by AI from the figures of the report. Check it against them.')) + '</p>';
    }, function () { out.textContent = tr('The AI did not answer'); });
  };
})();
