// 1.0.71, BYOK B: "Read with AI" (src/ai-features.js /api/ai/read). A photo or PDF of an invoice (Stock), a
// certificate (Team) or an autoclave printout (Compliance) is read by the studio's AI; the fields come back beside
// the picture, a person checks and changes them, and only Save writes anything. Each button shows only when its
// switch is on in Settings, AI (js/ai-write.js refreshAiButtons).
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var tr = function (en, a) { var t = (window.i18nPhrases && window.i18nPhrases.translate(en)) || en; return t.replace('{0}', a == null ? '' : a); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); };
  var json = function (method, url, body) {
    return fetch(url, { method: method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { return { ok: r.ok, j: j }; }); });
  };
  var TITLES = { invoice: 'Read an invoice with AI', certificate: 'Read a certificate with AI', autoclave: 'Read an autoclave printout with AI',
    inklabel: 'Read an ink label with AI', receipt: 'Read a receipt with AI', packet: 'Read a jewellery packet with AI',
    collection: 'Read a sharps collection note with AI', service: 'Read a repair invoice with AI' };
  var SENDS = {
    invoice: 'The photo or PDF of the supplier invoice or delivery note. An invoice holds no client data.',
    certificate: "The photo or PDF of the certificate. It holds the team member's name.",
    autoclave: 'The photo of the printout. It holds no client data.',
    inklabel: 'The photo of the ink bottle label or of the safety data sheet. It holds no client data.',
    receipt: 'The photo or PDF of the receipt: the shop, what was bought and the amount. It holds no client data.',
    packet: 'The photo or PDF of the jewellery packet, label or supplier certificate. It holds no client data.',
    collection: 'The photo or PDF of the collection or consignment note. It holds no client data.',
    service: 'The photo or PDF of the repair invoice or service sheet. It holds no client data.',
  };
  // fill: for a tool's own box or form (1.0.72, js/tool-windows.js): the checked values go there, not to the server
  var kind = null, file = null, logId = null, items = [], fill = null;
  var box = 'width:100%;box-sizing:border-box;margin-top:3px;padding:7px 9px;background:var(--ti-panel2, #1E293B);border:1px solid var(--ti-line2, #475569);border-radius:6px;color:var(--ti-text, #F1F5F9);font:inherit;font-weight:400;';
  var btn = 'padding:8px 14px;border-radius:8px;font-weight:800;cursor:pointer;border:1px solid var(--ti-line2, #475569);background:transparent;color:inherit;';
  function field(id, label, value, type, extra) {
    return '<label style="display:block;margin-top:8px;font-size:0.8rem;font-weight:700;color:var(--ti-text2, #D1D5DB);">' + esc(tr(label)) +
      '<input id="' + id + '" type="' + (type || 'text') + '" value="' + esc(value == null ? '' : value) + '" style="' + box + '"' + (extra || '') + '></label>';
  }

  function build() {
    var m = document.createElement('div');
    m.id = 'ai-read-modal';
    m.setAttribute('role', 'dialog');
    m.setAttribute('aria-modal', 'true');
    m.setAttribute('aria-labelledby', 'ai-read-title');
    m.style.cssText = 'display:none;position:fixed;inset:0;z-index:2147482000;background:rgba(0,0,0,0.6);align-items:center;justify-content:center;padding:16px;';
    m.innerHTML = '<div style="background:var(--ti-bg2, #0F172A);border:1px solid var(--ti-line, #334155);border-radius:12px;padding:18px;width:980px;max-width:100%;max-height:94vh;overflow:auto;color:var(--ti-text, #F1F5F9);">' +
      '<div style="display:flex;justify-content:space-between;align-items:center;"><h3 id="ai-read-title" style="margin:0;font-size:1.1rem;"></h3>' +
      '<button type="button" id="ai-read-close" aria-label="' + esc(tr('Close')) + '" style="background:none;border:none;color:var(--ti-muted, #94A3B8);font-size:1.4rem;cursor:pointer;">×</button></div>' +
      '<label style="display:block;margin-top:10px;font-size:0.8rem;font-weight:700;color:var(--ti-text2, #D1D5DB);">' + esc(tr('A photo or a PDF of the document')) +
      '<input id="ai-read-file" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" style="' + box + '"></label>' +
      '<p id="ai-read-sends" style="margin:6px 0 0;font-size:0.75rem;color:var(--ti-muted, #9CA3AF);"></p>' +
      '<div style="margin-top:10px;"><button type="button" id="ai-read-go" style="' + btn + 'background:var(--ti-blue, #2563EB);color:#FFF;border:none;">' + esc(tr('Read it')) + '</button></div>' +
      '<p id="ai-read-status" role="status" style="margin:8px 0 0;font-size:0.85rem;"></p>' +
      '<div id="ai-read-result" style="display:none;margin-top:8px;">' +
        '<p style="margin:0 0 6px;font-size:0.8rem;color:var(--ti-warn-ink, #FBBF24);">' + esc(tr('Check every value against the document. Nothing is saved until you press Save.')) + '</p>' +
        '<div style="display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.4fr);gap:14px;">' +
          '<div id="ai-read-preview" style="border:1px solid var(--ti-line, #334155);border-radius:8px;overflow:auto;max-height:70vh;background:#000;"></div>' +
          '<div><div id="ai-read-fields"></div><p id="ai-read-unreadable" style="margin:8px 0 0;font-size:0.8rem;color:var(--ti-warn-ink, #FBBF24);"></p>' +
          '<div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap;"><button type="button" id="ai-read-save" style="' + btn + 'background:var(--ti-ok, #059669);color:#FFF;border:none;">' + esc(tr('Save')) + '</button></div></div>' +
        '</div>' +
      '</div></div>';
    document.body.appendChild(m);
    $('ai-read-close').onclick = close;
    m.addEventListener('click', function (e) { if (e.target === m) close(); });
    m.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });
    $('ai-read-go').onclick = read;
    $('ai-read-save').onclick = save;
    return m;
  }
  function close() { var m = $('ai-read-modal'); if (m) m.style.display = 'none'; }
  function status(t, bad) { var p = $('ai-read-status'); p.textContent = t; p.style.color = bad ? 'var(--ti-alert-ink, #F87171)' : 'var(--ti-text2, #D1D5DB)'; }

  window.aiRead = function (k, into) {
    var m = $('ai-read-modal') || build();
    kind = k; file = null; logId = null; fill = into || null;
    $('ai-read-save').textContent = tr(fill ? 'Put in the tool' : 'Save');
    $('ai-read-title').textContent = tr(TITLES[k]);
    $('ai-read-sends').textContent = tr('It sends: {0}', tr(SENDS[k]));
    $('ai-read-file').value = '';
    $('ai-read-result').style.display = 'none';
    status('');
    m.style.display = 'flex';
    $('ai-read-file').focus();
    if (k === 'invoice') json('GET', '/api/inventory').then(function (x) { items = x.ok && Array.isArray(x.j) ? x.j : []; });
  };

  // a photo is made smaller first (at most 2000 pixels on its long side): fewer tokens, and a quick upload from a phone
  function prepare(f) {
    return new Promise(function (resolve, reject) {
      if (f.size > 10 * 1024 * 1024 && f.type === 'application/pdf') return reject(new Error(tr('The file is too big: 10 MB at most.')));
      if (f.type === 'application/pdf') {
        var r = new FileReader();
        r.onload = function () { resolve({ mime: f.type, data: String(r.result).split(',')[1], url: URL.createObjectURL(f) }); };
        r.onerror = function () { reject(new Error(tr('The file could not be read.'))); };
        return r.readAsDataURL(f);
      }
      var img = new Image();
      img.onload = function () {
        var k = Math.min(1, 2000 / Math.max(img.naturalWidth, img.naturalHeight));
        var c = document.createElement('canvas');
        c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        var url = c.toDataURL('image/jpeg', 0.85);
        resolve({ mime: 'image/jpeg', data: url.split(',')[1], url: url });
      };
      img.onerror = function () { reject(new Error(tr('Choose a photo (JPEG, PNG or WebP) or a PDF.'))); };
      img.src = URL.createObjectURL(f);
    });
  }

  function read() {
    var f = $('ai-read-file').files[0];
    if (!f) { status(tr('Choose a photo or a PDF first.'), true); return; }
    $('ai-read-go').disabled = true;
    status(tr('Reading the document...'));
    prepare(f).then(function (p) {
      file = p;
      return json('POST', '/api/ai/read', { kind: kind, file: { mime: p.mime, data: p.data } });
    }).then(function (x) {
      $('ai-read-go').disabled = false;
      if (!x.ok) { status(tr(x.j.error || 'The AI did not answer'), true); return; }   // the screen stays as it was
      logId = x.j.log_id;
      show(x.j.fields);
      status(tr('Read. Cost: {0}.', '$' + Number(x.j.cost || 0).toFixed(4)));
    }, function (e) { $('ai-read-go').disabled = false; status(e.message || tr('The AI did not answer'), true); });
  }

  function show(f) {
    $('ai-read-preview').innerHTML = file.mime === 'application/pdf'
      ? '<iframe title="' + esc(tr('The document')) + '" src="' + esc(file.url) + '" style="width:100%;height:68vh;border:none;background:#FFF;"></iframe>'
      : '<img alt="' + esc(tr('The document')) + '" src="' + esc(file.url) + '" style="width:100%;display:block;">';
    var html = '';
    if (kind === 'invoice') {
      html = field('ai-read-supplier', 'Supplier', f.supplier) +
        '<p style="margin:8px 0 0;font-size:0.8rem;color:var(--ti-muted, #9CA3AF);">' + esc(tr('Each line goes into stock. "New item" makes a new item with that name.')) + '</p>' +
        '<div id="ai-read-lines">' + f.lines.map(line).join('') + '</div>';
    } else if (kind === 'certificate') {
      html = field('ai-read-person', 'Name of the person', f.person) + field('ai-read-ctitle', 'Training', f.title) + field('ai-read-provider', 'Issued by', f.provider) +
        field('ai-read-completed', 'Date of the training', f.completed, 'date') + field('ai-read-expiry', 'Expiry date (your renewal rule if none is printed)', f.expiry, 'date') +
        field('ai-read-reference', 'Certificate number', f.reference);
    } else if (kind === 'inklabel') {
      html = field('ai-read-product', 'Ink', f.product) +
        '<label style="display:block;margin-top:8px;font-size:0.8rem;font-weight:700;color:var(--ti-text2, #D1D5DB);">' + esc(tr('Ingredients, as printed')) +
        '<textarea id="ai-read-ingredients" rows="10" style="' + box + 'font-family:monospace;">' + esc(f.ingredients) + '</textarea></label>';
    } else if (kind === 'receipt') {
      html = field('ai-read-date', 'Date', f.date, 'date') + field('ai-read-total', f.currency ? tr('Amount paid ({0})', f.currency) : 'Amount paid', f.total, 'number', ' min="0" step="0.01"') +
        field('ai-read-supplier', 'Supplier', f.supplier) + field('ai-read-desc', 'What was bought', f.description) + field('ai-read-ref', 'Receipt number', f.receipt_ref);
    } else if (kind === 'packet') {
      html = '<label style="display:block;margin-top:8px;font-size:0.8rem;font-weight:700;color:var(--ti-text2, #D1D5DB);">' + esc(tr('What is printed about the material')) +
        '<textarea id="ai-read-text" rows="10" style="' + box + '">' + esc(f.text) + '</textarea></label>';
    } else if (kind === 'collection') {
      html = field('ai-read-date', 'Date of the collection', f.date, 'date') + field('ai-read-carrier', 'Collected by', f.carrier) +
        field('ai-read-reference', 'Consignment note number', f.reference) + field('ai-read-weight', 'Weight', f.weight) +
        field('ai-read-cost', 'Cost', f.cost, 'number', ' min="0" step="0.01"');
    } else if (kind === 'service') {
      html = field('ai-read-date', 'Date', f.date, 'date') + field('ai-read-machine', 'Machine', f.machine) + field('ai-read-work', 'Work done', f.work) +
        field('ai-read-parts', 'Parts replaced', f.parts) + field('ai-read-cost', 'Cost', f.cost, 'number', ' min="0" step="0.01"') + field('ai-read-supplier', 'Repaired by', f.supplier);
    } else {
      html = field('ai-read-date', 'Date', f.date, 'date') + field('ai-read-time', 'Time', f.time, 'time') + field('ai-read-cycle', 'Cycle number', f.cycle_number, 'number') +
        field('ai-read-autoclave', 'Autoclave', f.autoclave) + field('ai-read-temp', 'Temperature (°C)', f.temperature_c, 'number', ' step="any"') +
        field('ai-read-pressure', 'Pressure (bar)', f.pressure_bar, 'number', ' step="any"') + field('ai-read-minutes', 'Sterilising time (minutes)', f.minutes, 'number', ' step="any"') +
        '<label style="display:block;margin-top:8px;font-size:0.8rem;font-weight:700;color:var(--ti-text2, #D1D5DB);">' + esc(tr('The printout says')) +
        '<select id="ai-read-result-sel" style="' + box + '">' + [['pass', 'Cycle passed'], ['fail', 'Cycle failed'], ['not shown', 'Not shown']].map(function (o) {
          return '<option value="' + o[0] + '"' + (o[0] === f.result ? ' selected' : '') + '>' + esc(tr(o[1])) + '</option>'; }).join('') + '</select></label>';
    }
    $('ai-read-fields').innerHTML = html;
    $('ai-read-unreadable').textContent = (f.unreadable || []).length ? tr('Not read: {0}', f.unreadable.join('; ')) : '';
    $('ai-read-result').style.display = '';
    [].forEach.call(document.querySelectorAll('.ai-read-remove'), function (b) { b.onclick = function () { b.closest('.ai-read-line').remove(); }; });
  }

  function line(l, i) {
    var opts = '<option value="">' + esc(tr('New item')) + '</option>' + items.map(function (it) {
      return '<option value="' + esc(it.id) + '"' + (String(it.id) === String(l.item_id) ? ' selected' : '') + '>' + esc(it.name) + '</option>'; }).join('');
    var cell = function (cls, label, v, type, extra) {
      return '<label style="font-size:0.72rem;font-weight:700;color:var(--ti-text2, #D1D5DB);">' + esc(tr(label)) + '<input class="' + cls + '" type="' + (type || 'text') + '" value="' + esc(v == null ? '' : v) + '" style="' + box + '"' + (extra || '') + '></label>';
    };
    return '<div class="ai-read-line" style="border:1px solid var(--ti-line, #334155);border-radius:8px;padding:8px;margin-top:8px;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:4px 8px;">' +
      '<label style="grid-column:1 / 3;font-size:0.72rem;font-weight:700;color:var(--ti-text2, #D1D5DB);">' + esc(tr('Item in stock')) + '<select class="ai-l-item" style="' + box + '">' + opts + '</select></label>' +
      '<div style="text-align:right;"><button type="button" class="ai-read-remove" aria-label="' + esc(tr('Remove this line')) + '" style="' + btn + 'padding:4px 10px;">×</button></div>' +
      '<div style="grid-column:1 / -1;">' + cell('ai-l-name', 'Name on the invoice', l.name) + '</div>' +
      cell('ai-l-code', 'Code', l.code) + cell('ai-l-qty', 'Quantity', l.quantity, 'number', ' min="1" step="1"') + cell('ai-l-price', 'Unit price', l.unit_price, 'number', ' min="0" step="any"') +
      cell('ai-l-lot', 'Lot number', l.lot_number) + cell('ai-l-exp', 'Expiry date', l.exp_date, 'date') + '</div>';
  }

  function saved(msg) {
    json('POST', '/api/ai/accepted', { log_id: logId, who: (window.aiMe && window.aiMe()) || tr('Someone at the studio') });
    status(tr(msg));
    if (window.showStudioToast) window.showStudioToast(tr(msg));
    if (window.reloadLots) window.reloadLots();
    if (window.renderInventoryItems) window.renderInventoryItems();
    close();
  }
  function save() {
    var v = function (id) { return $(id) ? $(id).value.trim() : ''; };
    var num = function (s) { return s === '' ? null : Number(s); };
    if (fill) {   // every checked field, by its name (ai-read-<name>); the tool window says where each goes and what to do next
      var vals = {};
      [].forEach.call($('ai-read-fields').querySelectorAll('[id^="ai-read-"]'), function (el) { vals[el.id.slice(8)] = el.value.trim(); });
      saved(fill(vals));
      return;
    }
    if (kind === 'invoice') {
      var lines = [].map.call(document.querySelectorAll('.ai-read-line'), function (el) {
        var q = function (c) { return el.querySelector(c).value.trim(); };
        return { item_id: q('.ai-l-item') ? Number(q('.ai-l-item')) : null, name: q('.ai-l-name'), code: q('.ai-l-code'), quantity: num(q('.ai-l-qty')),
          lot_number: q('.ai-l-lot'), exp_date: q('.ai-l-exp'), unit_price: num(q('.ai-l-price')) };
      });
      json('POST', '/api/stock/receive', { supplier: v('ai-read-supplier'), lines: lines }).then(function (x) {
        if (!x.ok) { status(tr(x.j.error || 'Could not save'), true); return; }
        saved('Added to stock');
      });
    } else if (kind === 'certificate') {
      json('POST', '/api/team/training', { person: v('ai-read-person'), title: v('ai-read-ctitle'), provider: v('ai-read-provider'), completed: v('ai-read-completed'),
        expiry: v('ai-read-expiry'), reference: v('ai-read-reference') }).then(function (x) {
        if (!x.ok) { status(tr(x.j.error || 'Could not save'), true); return; }
        saved('Added to the training records');
      });
    } else {
      if (!v('ai-read-date')) { status(tr('Enter the date of the cycle'), true); return; }
      var result = v('ai-read-result-sel');
      json('POST', '/api/compliance/autoclave-logs', { date_run: v('ai-read-date') + ' ' + (v('ai-read-time') || '00:00'), cycle_number: v('ai-read-cycle'), autoclave_id: v('ai-read-autoclave'),
        temperature_c: v('ai-read-temp'), pressure_bar: v('ai-read-pressure'), duration_minutes: v('ai-read-minutes'),
        notes: result === 'pass' ? 'Printout: cycle passed' : result === 'fail' ? 'Printout: cycle FAILED' : 'Printout: no result shown' }).then(function (x) {
        if (!x.ok) { status(tr(x.j.error || 'Could not save'), true); return; }
        saved('Added to the sterilisation log');
      });
    }
  }
})();
