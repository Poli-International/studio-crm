// Licences and documents (Compliance, 1.0.83): the studio's licence or health permit, the artists' licences, the
// business licence, insurance, the waste contract, booth renter agreements and each staff member's Hepatitis B
// vaccination (or signed refusal), with the number, dates and a copy (photo or PDF). A renewal is a new entry: the
// latest of each counts, the older ones stay as history. What expires shows under Today 30 days before (src/compliance.js).
(function () {
  var KINDS = { studio_licence: 'Studio licence or health permit', artist_licence: 'Artist licence', business_licence: 'Business licence',
    insurance: 'Insurance policy', waste: 'Clinical waste contract', renter: 'Booth renter agreement', hepb: 'Hepatitis B vaccination', other: 'Other document' };
  var HEPB = { vaccinated: 'Vaccinated', in_progress: 'Vaccination in progress', declined: 'Declined (signed refusal)' };
  var PERSON = { artist_licence: 1, renter: 1, hepb: 1 };
  var MAX = 10 * 1024 * 1024;
  var $ = function (id) { return document.getElementById(id); };
  var tr = function (s) { return (window.pdfLabel ? window.pdfLabel(s) : s); };
  var esc = function (s) { var d = document.createElement('div'); d.textContent = s == null ? '' : String(s); return d.innerHTML; };
  var say = function (m) { if (window.showStudioToast) window.showStudioToast(tr(m)); };
  var today = function () { return new Date().toLocaleDateString('sv'); };
  var field = 'width:100%;box-sizing:border-box;padding:8px 10px;background:var(--ti-panel2, #1E293B);border:1px solid var(--ti-line2, #475569);border-radius:8px;color:inherit;font-size:0.9rem;';
  var label = 'display:block;font-size:0.78rem;font-weight:700;color:var(--ti-muted, #9CA3AF);margin-bottom:4px;';
  var btn = function (bg, fg) { return 'padding:0.45rem 0.9rem;border-radius:8px;font-size:0.82rem;font-weight:800;cursor:pointer;border:none;background:' + bg + ';color:' + fg + ';'; };
  var fileData = '';

  function build() {
    if ($('documents-modal-overlay')) return;
    var o = document.createElement('div');
    o.id = 'documents-modal-overlay';
    o.setAttribute('role', 'dialog'); o.setAttribute('aria-modal', 'true'); o.setAttribute('aria-labelledby', 'documents-title');
    o.style.cssText = 'display:none;position:fixed;inset:0;background:rgba(15,23,42,0.88);z-index:2000008;align-items:center;justify-content:center;padding:1rem;';
    var opt = function (map) { return Object.keys(map).map(function (k) { return '<option value="' + k + '">' + esc(tr(map[k])) + '</option>'; }).join(''); };
    o.innerHTML = '<div style="background:var(--ti-panel, #111827);border:1px solid var(--ti-line, #374151);border-radius:16px;width:95%;max-width:760px;max-height:92vh;color:var(--ti-text, #F9FAFB);display:flex;flex-direction:column;overflow:hidden;">'
      + '<div style="padding:1.1rem 1.4rem;border-bottom:1px solid var(--ti-line, #374151);display:flex;justify-content:space-between;gap:1rem;">'
      + '<div><h3 id="documents-title" style="margin:0;font-size:1.2rem;font-weight:800;">' + esc(tr('Licences and documents')) + '</h3>'
      + '<p style="margin:4px 0 0;font-size:0.82rem;color:var(--ti-muted, #9CA3AF);">' + esc(tr('A renewal is a new entry: the latest counts, the older ones stay as history. You are reminded 30 days before an expiry.')) + '</p></div>'
      + '<button type="button" onclick="closeDocumentsModal()" aria-label="' + esc(tr('Close')) + '" style="background:none;border:none;color:var(--ti-muted, #9CA3AF);font-size:1.5rem;cursor:pointer;">&times;</button></div>'
      + '<div style="overflow-y:auto;padding:1rem 1.4rem;display:flex;flex-direction:column;gap:0.9rem;">'
      + '<div><button type="button" onclick="showDocumentForm()" style="' + btn('var(--ti-blue, #2563EB)', '#FFF') + '">+ ' + esc(tr('Add a document')) + '</button></div>'
      + '<form id="document-form" onsubmit="return saveDocument(event)" style="display:none;flex-direction:column;gap:0.7rem;border:1px solid var(--ti-blue, #2563EB);border-radius:12px;padding:1rem;">'
      + '<div><label for="doc-kind" style="' + label + '">' + esc(tr('Kind of document')) + '</label><select id="doc-kind" onchange="documentKindChanged()" style="' + field + '">' + opt(KINDS) + '</select></div>'
      + '<div style="display:grid;grid-template-columns:repeat(auto-fit, minmax(180px, 1fr));gap:0.7rem;">'
      + '<div id="doc-holder-row"><label for="doc-holder" id="doc-holder-label" style="' + label + '">' + esc(tr('Staff member')) + '</label><input id="doc-holder" list="doc-people" autocomplete="off" style="' + field + '"><datalist id="doc-people"></datalist></div>'
      + '<div><label for="doc-title" style="' + label + '">' + esc(tr('Issued by or name')) + '</label><input id="doc-title" style="' + field + '"></div>'
      + '<div><label for="doc-number" style="' + label + '">' + esc(tr('Number')) + '</label><input id="doc-number" style="' + field + '"></div>'
      + '<div id="doc-status-row" style="display:none;"><label for="doc-status" style="' + label + '">' + esc(tr('Status')) + '</label><select id="doc-status" style="' + field + '">' + opt(HEPB) + '</select></div>'
      + '<div><label for="doc-issued" style="' + label + '">' + esc(tr('Date issued')) + '</label><input type="date" id="doc-issued" style="' + field + '"></div>'
      + '<div><label for="doc-expiry" style="' + label + '">' + esc(tr('Expiry date')) + '</label><input type="date" id="doc-expiry" style="' + field + '"></div></div>'
      + '<div><label for="doc-file" style="' + label + '">' + esc(tr('A copy (photo or PDF)')) + '</label><input type="file" id="doc-file" accept="image/jpeg,image/png,image/webp,application/pdf" onchange="documentFileChosen(this)" style="' + field + '"></div>'
      + '<div><label for="doc-notes" style="' + label + '">' + esc(tr('Notes')) + '</label><textarea id="doc-notes" rows="2" style="' + field + '"></textarea></div>'
      + '<div style="display:flex;gap:8px;justify-content:flex-end;"><button type="button" onclick="hideDocumentForm()" style="' + btn('transparent', 'var(--ti-muted, #9CA3AF)') + 'border:1px solid var(--ti-line2, #475569);">' + esc(tr('Cancel')) + '</button>'
      + '<button type="submit" style="' + btn('var(--ti-blue, #2563EB)', '#FFF') + '">' + esc(tr('Save the document')) + '</button></div></form>'
      + '<div id="documents-list" style="display:flex;flex-direction:column;gap:0.5rem;"></div>'
      + '</div></div>';
    document.body.appendChild(o);
  }

  // the latest of each kind and holder counts (as src/compliance.js currentDocuments)
  function split(list) {
    var seen = {}, current = [], older = [];
    list.slice().sort(function (a, b) { return String(b.issued || b.recorded_at).localeCompare(String(a.issued || a.recorded_at)); }).forEach(function (d) {
      var k = d.kind + '|' + String(d.holder || '').toLowerCase() + '|' + (d.kind === 'other' ? String(d.title || '').toLowerCase() : '');
      (seen[k] ? older : current).push(d); seen[k] = 1;
    });
    return { current: current, older: older };
  }
  function state(d) {
    if (d.kind === 'hepb') return { text: tr(HEPB[d.status] || ''), color: d.status === 'declined' ? 'var(--ti-gold, #FBBF24)' : 'var(--ti-green, #34D399)' };
    if (!d.expiry) return { text: tr('No expiry'), color: 'var(--ti-muted, #9CA3AF)' };
    var days = Math.round((new Date(d.expiry + 'T12:00:00') - new Date(today() + 'T12:00:00')) / 864e5);
    if (days < 0) return { text: tr('Expired') + ' ' + d.expiry, color: 'var(--ti-alert-ink, #F87171)' };
    return { text: tr('Valid until') + ' ' + d.expiry, color: days <= 30 ? 'var(--ti-gold, #FBBF24)' : 'var(--ti-green, #34D399)' };
  }
  function row(d, old) {
    var s = state(d);
    return '<div data-document="' + esc(d.id) + '" style="border:1px solid var(--ti-line, #374151);border-radius:10px;padding:0.6rem 0.9rem;background:var(--ti-bg2, #0F172A);font-size:0.85rem;' + (old ? 'opacity:0.7;' : '') + '">'
      + '<div style="display:flex;flex-wrap:wrap;gap:4px 12px;align-items:baseline;"><strong>' + esc(tr(KINDS[d.kind])) + '</strong>'
      + [d.holder, d.title, d.number ? '#' + d.number : ''].filter(Boolean).map(function (x) { return '<span>' + esc(x) + '</span>'; }).join('')
      + '<span style="font-weight:800;color:' + s.color + ';">' + esc(s.text) + '</span></div>'
      + (d.notes ? '<div style="margin-top:2px;">' + esc(d.notes) + '</div>' : '')
      + '<div style="display:flex;gap:10px;margin-top:6px;">' + (d.file ? '<a href="' + esc(d.file) + '" target="_blank" rel="noopener" style="color:var(--ti-blue-ink, #93C5FD);font-weight:700;">' + esc(tr('Open the copy')) + '</a>' : '')
      + '<button type="button" onclick="removeDocument(' + esc(JSON.stringify(d.id)) + ')" style="background:none;border:none;color:var(--ti-muted, #9CA3AF);text-decoration:underline;cursor:pointer;font-size:0.8rem;">' + esc(tr('Remove (entered by mistake)')) + '</button></div></div>';
  }
  function render(list) {
    var p = split(list);
    $('documents-list').innerHTML = !list.length ? '<p style="margin:0;color:var(--ti-muted, #9CA3AF);font-size:0.9rem;">' + esc(tr('No licences or documents yet.')) + '</p>'
      : p.current.map(function (d) { return row(d, false); }).join('')
        + (p.older.length ? '<details style="margin-top:6px;"><summary style="cursor:pointer;font-size:0.85rem;color:var(--ti-muted, #9CA3AF);">' + esc(tr('Older versions')) + ' (' + p.older.length + ')</summary><div style="display:flex;flex-direction:column;gap:0.5rem;margin-top:6px;">'
          + p.older.map(function (d) { return row(d, true); }).join('') + '</div></details>' : '');
  }
  function load() {
    return fetch('/api/compliance/documents').then(function (r) { return r.ok ? r.json() : []; })
      .then(function (l) { render(Array.isArray(l) ? l : []); }, function () { say('Could not load the documents: the server did not answer'); });
  }

  window.openDocumentsModal = function () { build(); $('document-form').style.display = 'none'; forceShowModal('documents-modal-overlay'); return load(); };
  window.closeDocumentsModal = function () { forceHideModal('documents-modal-overlay'); };
  window.documentKindChanged = function () {
    var k = $('doc-kind').value;
    $('doc-holder-row').style.display = PERSON[k] ? '' : 'none';
    $('doc-status-row').style.display = k === 'hepb' ? '' : 'none';
  };
  window.showDocumentForm = function () {
    var f = $('document-form'); f.reset(); fileData = '';
    window.documentKindChanged();
    fetch('/api/staff').then(function (r) { return r.ok ? r.json() : []; }).then(function (team) {
      $('doc-people').innerHTML = (Array.isArray(team) ? team : []).map(function (p) { return '<option value="' + esc(p.name) + '"></option>'; }).join('');
    }, function () {});
    f.style.display = 'flex';
    $('doc-kind').focus();
  };
  window.hideDocumentForm = function () { $('document-form').style.display = 'none'; };
  window.documentFileChosen = function (input) {
    fileData = '';
    var f = input.files && input.files[0];
    if (!f) return;
    if (f.size > MAX) { input.value = ''; say('The file is larger than 10 MB: take a photo of it instead'); return; }
    var rd = new FileReader();
    rd.onload = function () { fileData = String(rd.result || ''); };
    rd.readAsDataURL(f);
  };
  window.saveDocument = function (e) {
    e.preventDefault();
    var k = $('doc-kind').value;
    var body = { kind: k, holder: PERSON[k] ? $('doc-holder').value : '', title: $('doc-title').value, number: $('doc-number').value,
      status: k === 'hepb' ? $('doc-status').value : '', issued: $('doc-issued').value, expiry: $('doc-expiry').value, notes: $('doc-notes').value, file: fileData };
    fetch('/api/compliance/documents', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || 'Not saved'); }); })
      .then(function () { $('document-form').style.display = 'none'; fileData = ''; say('Document saved'); return load(); })
      .catch(function (err) { say(err.message); });
    return false;
  };
  window.removeDocument = function (id) {
    if (!window.confirm(tr('Remove this document? Only for one entered by mistake: a renewal is a new entry.'))) return;
    fetch('/api/compliance/documents/' + encodeURIComponent(id), { method: 'DELETE' })
      .then(function (r) { if (!r.ok) throw new Error('Not removed'); return load(); })
      .catch(function (err) { say(err.message); });
  };
})();
