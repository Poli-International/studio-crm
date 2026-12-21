// The fire safety log (Compliance, 1.0.82; Henry, 2026-12-18): the monthly checks of the smoke and CO detectors and
// of the fire extinguishers, and the yearly extinguisher inspection by a qualified inspector. Checks are kept as
// written (like the incident log); what falls due shows under Today and on Compliance (src/compliance.js).
// The fire safety pack is its own PDF, apart from the health inspector pack.
(function () {
  var KINDS = { detectors: 'Smoke and CO detectors: monthly check', extinguisher: 'Fire extinguisher: monthly check', inspection: 'Fire extinguisher: yearly inspection' };
  // the studio's own checks (1.0.84): 'custom:<id>', named by the studio (never translated), from the server
  var kinds = {};   // kind -> { label, custom, stopped }
  var EVERY = { week: 'Every week', month: 'Every month', quarter: 'Every 3 months', half: 'Every 6 months', year: 'Every year' };
  var nameOf = function (k) { var x = kinds[k]; return x ? (x.custom ? x.label : tr(x.label)) : tr(KINDS[k] || k); };
  var $ = function (id) { return document.getElementById(id); };
  var tr = function (s) { return (window.pdfLabel ? window.pdfLabel(s) : s); };
  var esc = function (s) { var d = document.createElement('div'); d.textContent = s == null ? '' : String(s); return d.innerHTML; };
  var say = function (m) { if (window.showStudioToast) window.showStudioToast(tr(m)); };
  var localDay = function (d) { return (d || new Date()).toLocaleDateString('sv'); };
  var field = 'width:100%;box-sizing:border-box;padding:8px 10px;background:var(--ti-panel2, #1E293B);border:1px solid var(--ti-line2, #475569);border-radius:8px;color:inherit;font-size:0.9rem;';
  var label = 'display:block;font-size:0.78rem;font-weight:700;color:var(--ti-muted, #9CA3AF);margin-bottom:4px;';
  var btn = function (bg, fg) { return 'padding:0.45rem 0.9rem;border-radius:8px;font-size:0.82rem;font-weight:800;cursor:pointer;border:none;background:' + bg + ';color:' + fg + ';'; };

  function build() {
    if ($('fire-log-modal-overlay')) return;
    var o = document.createElement('div');
    o.id = 'fire-log-modal-overlay';
    o.setAttribute('role', 'dialog'); o.setAttribute('aria-modal', 'true'); o.setAttribute('aria-labelledby', 'fire-log-title');
    o.style.cssText = 'display:none;position:fixed;inset:0;background:rgba(15,23,42,0.88);z-index:2000008;align-items:center;justify-content:center;padding:1rem;';
    o.innerHTML = '<div style="background:var(--ti-panel, #111827);border:1px solid var(--ti-line, #374151);border-radius:16px;width:95%;max-width:720px;max-height:92vh;color:var(--ti-text, #F9FAFB);display:flex;flex-direction:column;overflow:hidden;">'
      + '<div style="padding:1.1rem 1.4rem;border-bottom:1px solid var(--ti-line, #374151);display:flex;justify-content:space-between;gap:1rem;">'
      + '<div><h3 id="fire-log-title" style="margin:0;font-size:1.2rem;font-weight:800;">' + esc(tr('Fire safety log')) + '</h3>'
      + '<p style="margin:4px 0 0;font-size:0.82rem;color:var(--ti-muted, #9CA3AF);">' + esc(tr('Checks are kept as written. To correct one, record a new check.')) + '</p></div>'
      + '<button type="button" onclick="closeFireLogModal()" aria-label="' + esc(tr('Close')) + '" style="background:none;border:none;color:var(--ti-muted, #9CA3AF);font-size:1.5rem;cursor:pointer;">&times;</button></div>'
      + '<div style="overflow-y:auto;padding:1rem 1.4rem;display:flex;flex-direction:column;gap:0.9rem;">'
      + '<div id="fire-next" style="font-size:0.85rem;"></div>'
      + '<div style="display:flex;flex-wrap:wrap;gap:8px;"><button type="button" id="fire-new" onclick="showFireForm()" style="' + btn('var(--ti-alert, #DC2626)', '#FFF') + '">+ ' + esc(tr('Record a check')) + '</button></div>'
      + '<form id="fire-form" onsubmit="return saveFireCheck(event)" style="display:none;flex-direction:column;gap:0.7rem;border:1px solid var(--ti-alert, #DC2626);border-radius:12px;padding:1rem;">'
      // Say it (1.0.85, optional AI, the 'words' feature of 1.0.76): one sentence, typed or dictated with the phone's microphone, fills
      // what was checked and the result, for the person to check before saving
      + '<div data-ai="words" style="display:none;"><label for="fire-words" style="' + label + '">' + esc(tr('Say it in words (or use the microphone of your keyboard)')) + '</label>'
      + '<div style="display:flex;gap:6px;flex-wrap:wrap;"><input id="fire-words" placeholder="' + esc(tr('Extinguisher checked, pin missing, replaced it')) + '" style="' + field + 'flex:1;min-width:200px;">'
      + '<button type="button" id="fire-words-btn" onclick="fireFromWords()" style="' + btn('var(--ti-panel2, #1E293B)', 'var(--ti-text2, #D1D5DB)') + 'border:1px solid var(--ti-line2, #475569);">' + esc(tr('Fill in with AI')) + '</button></div></div>'
      + '<div><label for="fire-kind" style="' + label + '">' + esc(tr('What was checked')) + '</label><select id="fire-kind" onchange="fireKindChanged()" style="' + field + '">'
      + '</select></div>'
      + '<div style="display:grid;grid-template-columns:repeat(auto-fit, minmax(150px, 1fr));gap:0.7rem;">'
      + '<div><label for="fire-date" style="' + label + '">' + esc(tr('Date')) + '</label><input type="date" id="fire-date" required style="' + field + '"></div>'
      + '<div><label for="fire-time" style="' + label + '">' + esc(tr('Time')) + '</label><input type="time" id="fire-time" style="' + field + '"></div>'
      + '<div><label for="fire-by" style="' + label + '">' + esc(tr('Checked by')) + '</label><input id="fire-by" required autocomplete="off" style="' + field + '"></div></div>'
      + '<div id="fire-inspector-row" style="display:none;"><label for="fire-inspector" style="' + label + '">' + esc(tr('Inspector or company, certificate number')) + '</label><input id="fire-inspector" style="' + field + '"></div>'
      + '<fieldset style="border:none;padding:0;margin:0;display:flex;gap:16px;flex-wrap:wrap;font-size:0.88rem;"><legend style="' + label + '">' + esc(tr('Result')) + '</legend>'
      + '<label class="choice-row"><input type="radio" name="fire-result" value="ok" checked> ' + esc(tr('All working')) + '</label>'
      + '<label class="choice-row"><input type="radio" name="fire-result" value="fault"> ' + esc(tr('A problem was found')) + '</label></fieldset>'
      + '<div><label for="fire-notes" style="' + label + '">' + esc(tr('Notes (what was wrong and what was done)')) + '</label><textarea id="fire-notes" rows="2" style="' + field + '"></textarea></div>'
      + '<div style="display:flex;gap:8px;justify-content:flex-end;"><button type="button" onclick="hideFireForm()" style="' + btn('transparent', 'var(--ti-muted, #9CA3AF)') + 'border:1px solid var(--ti-line2, #475569);">' + esc(tr('Cancel')) + '</button>'
      + '<button type="submit" style="' + btn('var(--ti-alert, #DC2626)', '#FFF') + '">' + esc(tr('Save the check')) + '</button></div></form>'
      + '<div id="fire-list" style="display:flex;flex-direction:column;gap:0.5rem;"></div>'
      + '<details id="own-checks" style="border-top:1px solid var(--ti-line, #374151);padding-top:10px;"><summary style="cursor:pointer;font-weight:800;font-size:0.95rem;">' + esc(tr('Your own checks')) + '</summary>'
      + '<p style="margin:6px 0;font-size:0.82rem;color:var(--ti-muted, #9CA3AF);">' + esc(tr('Add any check your rules ask for, such as the first-aid kit or the eyewash station: it is due from today, then as often as you choose.')) + '</p>'
      + '<form onsubmit="return addOwnCheck(event)" style="display:flex;flex-wrap:wrap;gap:8px;align-items:end;">'
      + '<div style="flex:1;min-width:180px;"><label for="own-name" style="' + label + '">' + esc(tr('Name of the check')) + '</label><input id="own-name" required style="' + field + '"></div>'
      + '<div><label for="own-every" style="' + label + '">' + esc(tr('How often')) + '</label><select id="own-every" style="' + field + '">'
      + Object.keys(EVERY).map(function (k) { return '<option value="' + k + '"' + (k === 'month' ? ' selected' : '') + '>' + esc(tr(EVERY[k])) + '</option>'; }).join('') + '</select></div>'
      + '<button type="submit" style="' + btn('var(--ti-blue, #2563EB)', '#FFF') + '">' + esc(tr('Add the check')) + '</button></form>'
      + '<div id="own-list" style="display:flex;flex-direction:column;gap:4px;margin-top:8px;font-size:0.85rem;"></div></details>'
      + '<form onsubmit="return downloadFirePack(event)" style="display:flex;flex-wrap:wrap;gap:8px 12px;align-items:end;border-top:1px solid var(--ti-line, #374151);padding-top:12px;">'
      + '<strong style="width:100%;font-size:0.95rem;">' + esc(tr('Fire safety pack')) + '</strong>'
      + '<div><label for="fire-from" style="' + label + '">' + esc(tr('From')) + '</label><input type="date" id="fire-from" required style="' + field + '"></div>'
      + '<div><label for="fire-to" style="' + label + '">' + esc(tr('To')) + '</label><input type="date" id="fire-to" required style="' + field + '"></div>'
      + '<button type="submit" style="' + btn('var(--ti-blue-deep, #0D9488)', '#FFF') + '">' + esc(tr('Download the fire safety PDF')) + '</button></form>'
      + '</div></div>';
    document.body.appendChild(o);
  }

  function render(list, next) {
    $('fire-next').innerHTML = next.map(function (n) {
      var late = n.due <= localDay();
      return '<div style="display:flex;justify-content:space-between;gap:8px;padding:2px 0;"><span>' + esc(nameOf(n.kind)) + '</span><strong style="color:'
        + (late ? 'var(--ti-alert-ink, #F87171)' : 'var(--ti-text2, #D1D5DB)') + ';white-space:nowrap;">' + esc(tr(late ? 'Due' : 'Next')) + ' ' + esc(n.due) + '</strong></div>';
    }).join('');
    $('fire-list').innerHTML = list.length ? list.map(function (e) {
      return '<div data-fire="' + esc(e.id) + '" style="border:1px solid var(--ti-line, #374151);border-radius:10px;padding:0.6rem 0.9rem;background:var(--ti-bg2, #0F172A);font-size:0.85rem;">'
        + '<div style="display:flex;flex-wrap:wrap;gap:4px 12px;"><strong>' + esc(nameOf(e.kind)) + '</strong><span>' + esc(e.date + (e.time ? ' ' + e.time : '')) + '</span><span>' + esc(e.by) + '</span>'
        + '<span style="font-weight:800;color:' + (e.result === 'fault' ? 'var(--ti-alert-ink, #F87171)' : 'var(--ti-green, #34D399)') + ';">' + esc(tr(e.result === 'fault' ? 'A problem was found' : 'All working')) + '</span></div>'
        + (e.inspector ? '<div style="color:var(--ti-muted, #9CA3AF);">' + esc(e.inspector) + '</div>' : '')
        + (e.notes ? '<div style="margin-top:2px;">' + esc(e.notes) + '</div>' : '') + '</div>';
    }).join('') : '<p style="margin:0;color:var(--ti-muted, #9CA3AF);font-size:0.9rem;">' + esc(tr('No fire safety checks recorded yet.')) + '</p>';
  }
  function load() {
    var t = localDay();
    return Promise.all([fetch('/api/compliance/fire').then(function (r) { return r.ok ? r.json() : []; }),
      fetch('/api/compliance/fire-pack?from=' + t + '&to=' + t).then(function (r) { return r.ok ? r.json() : { next: [] }; })])
      .then(function (r) {
        kinds = r[1].kinds || {};
        var sel = $('fire-kind'), was = sel.value;
        sel.innerHTML = Object.keys(kinds).filter(function (k) { return !kinds[k].stopped; }).map(function (k) { return '<option value="' + esc(k) + '">' + esc(nameOf(k)) + '</option>'; }).join('');
        if (was && kinds[was] && !kinds[was].stopped) sel.value = was;
        var own = Object.keys(kinds).filter(function (k) { return kinds[k].custom && !kinds[k].stopped; });
        $('own-list').innerHTML = own.map(function (k) { return '<div style="display:flex;justify-content:space-between;gap:8px;"><span>' + esc(kinds[k].label) + '</span><button type="button" onclick="stopOwnCheck(' + esc(JSON.stringify(k.slice(7))) + ')" style="background:none;border:none;color:var(--ti-muted, #9CA3AF);text-decoration:underline;cursor:pointer;">' + esc(tr('Stop this check')) + '</button></div>'; }).join('');
        render(Array.isArray(r[0]) ? r[0] : [], r[1].next || []);
      }, function () { say('Could not load the fire safety log: the server did not answer'); });
  }

  window.openFireLogModal = function () {
    build();
    $('fire-form').style.display = 'none';
    var d = new Date(); $('fire-to').value = localDay(d); d.setFullYear(d.getFullYear() - 1); $('fire-from').value = localDay(d);
    forceShowModal('fire-log-modal-overlay');
    return load();
  };
  window.closeFireLogModal = function () { forceHideModal('fire-log-modal-overlay'); };
  window.addOwnCheck = function (e) {
    e.preventDefault();
    fetch('/api/compliance/check-types', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: $('own-name').value, every: $('own-every').value }) })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || 'Not saved'); }); })
      .then(function () { $('own-name').value = ''; say('Check added'); return load(); })
      .catch(function (err) { say(err.message); });
    return false;
  };
  window.stopOwnCheck = function (id) {
    if (!window.confirm(tr('Stop this check? No more reminders; what was recorded stays in the log.'))) return;
    fetch('/api/compliance/check-types/' + encodeURIComponent(id) + '/stop', { method: 'POST' })
      .then(function (r) { if (!r.ok) throw new Error('Not saved'); return load(); }).catch(function (err) { say(err.message); });
  };
  window.fireKindChanged = function () { $('fire-inspector-row').style.display = $('fire-kind').value === 'inspection' ? '' : 'none'; };
  window.showFireForm = function () {
    var f = $('fire-form'); f.reset();
    var now = new Date(); $('fire-date').value = localDay(now); $('fire-time').value = now.toTimeString().slice(0, 5);
    // the person signed in, when the studio uses personal logins
    fetch('/api/access').then(function (r) { return r.ok ? r.json() : {}; }, function () { return {}; }).then(function (a) { if (a.me && !$('fire-by').value) $('fire-by').value = a.me; });
    window.fireKindChanged();
    f.style.display = 'flex';
    if (window.refreshAiButtons) window.refreshAiButtons();   // the Say it row, when the AI is switched on
    $('fire-kind').focus();
  };
  window.hideFireForm = function () { $('fire-form').style.display = 'none'; };
  window.fireFromWords = function () {
    var text = $('fire-words').value.trim();
    if (!text) { say('Say what was checked first'); return; }
    var sel = $('fire-kind');
    var fields = [{ label: 'What was checked', options: [].map.call(sel.options, function (o) { return { v: o.value, t: o.text }; }) },
      { label: 'Result', options: [{ v: 'ok', t: 'All working' }, { v: 'fault', t: 'A problem was found' }] }];
    $('fire-words-btn').disabled = true;
    say('Asking the AI...');
    fetch('/api/ai/words', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tool: 'Fire and safety checks', text: text, fields: fields }) })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || 'The AI did not answer'); return j; }); })
      .then(function (j) {
        var set = j.set || {};
        if (set.f0) { sel.value = set.f0; window.fireKindChanged(); }
        if (set.f1) { var radio = document.querySelector('input[name="fire-result"][value="' + set.f1 + '"]'); if (radio) radio.checked = true; }
        if (!$('fire-notes').value.trim()) $('fire-notes').value = text;
        say('Check what the AI filled in, then save.');
      })
      .catch(function (err) { say(err.message); })
      .then(function () { $('fire-words-btn').disabled = false; });
  };
  window.saveFireCheck = function (e) {
    e.preventDefault();
    var body = { kind: $('fire-kind').value, date: $('fire-date').value, time: $('fire-time').value, by: $('fire-by').value,
      result: (document.querySelector('input[name="fire-result"]:checked') || {}).value, notes: $('fire-notes').value,
      inspector: $('fire-kind').value === 'inspection' ? $('fire-inspector').value : '' };
    fetch('/api/compliance/fire', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || 'Not saved'); }); })
      .then(function () { $('fire-form').style.display = 'none'; say('Fire safety check saved'); return load(); })
      .catch(function (err) { say(err.message); });
    return false;
  };
  window.downloadFirePack = function (e) {
    e.preventDefault();
    window.downloadFirePackFor($('fire-from').value, $('fire-to').value);
    return false;
  };
  // also from Inspection day (1.0.84), with its dates
  window.downloadFirePackFor = function (from, to) {
    if (!(window.jspdf && window.jspdf.jsPDF)) { say('The PDF library did not load'); return false; }
    fetch('/api/compliance/fire-pack?from=' + from + '&to=' + to).then(function (r) { return r.json(); }).then(function (p) {
      if (!p || !p.checks) { say('Choose the first and the last day'); return; }
      var doc = new window.jspdf.jsPDF(), id = window.studioIdentity ? window.studioIdentity() : {}, y = 18;
      doc.setFontSize(15); doc.text(tr('Fire safety pack'), 14, y); doc.setFontSize(9); y += 7;
      [id.name, id.address, tr('From') + ' ' + from + ' ' + tr('To') + ' ' + to, tr('Printed') + ' ' + new Date().toLocaleString()].filter(Boolean).forEach(function (l) { doc.text(String(l), 14, y); y += 5; });
      kinds = p.kinds || kinds;
      Object.keys(kinds).forEach(function (k) {
        var rows = p.checks.filter(function (c) { return c.kind === k; });
        if (kinds[k].custom && !rows.length) return;   // an own check appears once it has been recorded
        if (y > 250) { doc.addPage(); y = 18; }
        doc.setFontSize(12); doc.text(nameOf(k), 14, y + 6); doc.setFontSize(9);
        if (!rows.length) { doc.text(tr('Nothing recorded in these dates.'), 14, y + 12); y += 18; return; }
        doc.autoTable({ head: [(k === 'inspection' ? ['Date', 'Time', 'Checked by', 'Inspector or company', 'Result', 'Notes'] : ['Date', 'Time', 'Checked by', 'Result', 'Notes']).map(tr)],
          body: rows.map(function (c) { var r = [c.date, c.time, c.by]; if (k === 'inspection') r.push(c.inspector); return r.concat([tr(c.result === 'fault' ? 'A problem was found' : 'All working'), c.notes]); }),
          startY: y + 9, styles: { fontSize: 8 }, margin: { left: 14, right: 14 } });
        y = doc.lastAutoTable.finalY + 4;
      });
      if (y > 250) { doc.addPage(); y = 18; }
      doc.setFontSize(12); doc.text(tr('Next checks'), 14, y + 6);
      doc.autoTable({ head: [[tr('Check'), tr('Next')]], body: (p.next || []).map(function (n) { return [nameOf(n.kind), n.due]; }), startY: y + 9, styles: { fontSize: 8 }, margin: { left: 14, right: 14 } });
      doc.save('fire-safety-pack-' + from + '-to-' + to + '.pdf');
    }, function () { say('Could not make the PDF: the server did not answer'); });
    return false;
  };
})();
