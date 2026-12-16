// Every tool opens in the same window (1.0.63; it replaces 36 copied blocks in index.html). A tool opened from a
// client's record knows the client: the bar names them, and the tool page (js/tool-frame.js) shows "Save to client".
// Built in JS and appended to document.body: the page has a container short of its closing tags, so a window written
// into the markup before </body> lands inside a hidden screen.
(function () {
  // [key, the name in open<Name>Modal / close<Name>Modal, the tool's folder, its title]
  var TOOLS = [
    ['aftercare', 'Aftercare', 'aftercare-schedule-generator', 'Aftercare Schedule Generator'],
    ['coverage', 'CoverageCalculator', 'coverage-calculator', 'Ink Coverage Calculator'],
    ['medication', 'MedicationChecker', 'medication-interaction-checker', 'Medication Interaction Checker'],
    ['stencil', 'StencilCalculator', 'stencil-calculator', 'Tattoo Stencil Calculator'],
    ['autoclave', 'AutoclaveCalculator', 'autoclave-calculator', 'Tattoo Autoclave Calculator'],
    ['price-estimator', 'TattooPriceEstimator', 'tattoo-price-estimator', 'Tattoo Price Estimator'],
    ['taxtracker', 'TaxDeductionTracker', 'tax-deduction-tracker', 'Tax Deduction Tracker'],
    ['boothrent', 'BoothRentCalculator', 'booth-rent-calculator', 'Booth Rent vs Commission'],
    ['inkmixer', 'InkMixer', 'ink-mixer', 'Ink Mixer'],
    ['materialcert', 'MaterialCertificationChecker', 'material-certification-checker', 'Material Certification Checker'],
    ['pricingbench', 'StudioPricingBenchmark', 'studio-pricing-benchmark', 'Studio Pricing Benchmark'],
    ['healingtracker', 'HealingTracker', 'healing-tracker', 'Tattoo & Piercing Healing Tracker'],
    ['angleguide', 'PiercingAngleGuide', 'piercing-angle-guide', 'Piercing Angle & Depth Guide'],
    ['equipmentroi', 'EquipmentRoiCalculator', 'equipment-roi-calculator', 'Equipment ROI Calculator'],
    ['bbptraining', 'BbpTrainingTracker', 'bbp-training-tracker', 'BBP Training Tracker'],
    ['genitalsuit', 'GenitalPiercingSuitability', 'genital-piercing-suitability', 'Genital Piercing Anatomy Suitability'],
    ['sharpstracker', 'SharpsDisposalTracker', 'sharps-disposal-tracker', 'Sharps Disposal Tracker'],
    ['inkdecoder', 'InkIngredientDecoder', 'ink-ingredient-decoder', 'Tattoo Ink Ingredient Decoder'],
    ['nickelrelease', 'NickelReleaseCalculator', 'nickel-release-calculator', 'Nickel Release Calculator'],
    ['earstretch', 'EarStretchingTimeline', 'ear-stretching-timeline', 'Ear Stretching Timeline Planner'],
    ['needleselector', 'NeedleSelector', 'needle-selector', 'Tattoo Needle Selector'],
    ['fontpreview', 'TattooFontPreviewer', 'tattoo-font-previewer', 'Tattoo Font Previewer'],
    ['painguide', 'PiercingPainGuide', 'piercing-pain-guide', 'Tattoo & Piercing Pain Level Guide'],
    ['psutrouble', 'PowerSupplyTroubleshooter', 'power-supply-troubleshooter', 'Power Supply & Machine Troubleshooter'],
    ['patchtest', 'AllergyPatchTest', 'allergy-patch-test', 'Allergy Patch Test Protocol Generator'],
    ['svhccheck', 'ReachSvhcChecker', 'reach-svhc-checker', 'REACH SVHC Pigment Checker'],
    ['sizeviz', 'JewelrySizeVisualizer', 'jewelry-size-visualizer', 'Jewelry Size Visualizer'],
    ['maintlog', 'MachineMaintenanceLogbook', 'machine-maintenance-logbook', 'Machine Maintenance Logbook'],
    ['inspectready', 'InspectionReadinessChecklist', 'studio-compliance-checklist', 'Inspection Readiness Checklist'],
    ['gaugeconv', 'GaugeConverter', 'gauge-converter', 'Body Jewelry Gauge Converter'],
    ['usinkcheck', 'UsTattooInkChecker', 'us-tattoo-ink-checker', 'US Tattoo Ink Checker'],
    ['seainkcheck', 'SeaTattooInkChecker', 'sea-tattoo-ink-checker', 'Southeast Asia Tattoo Ink Checker'],
    ['skinmatch', 'SkinTonePigmentMatcher', 'skin-tone-pigment-matcher', 'Skin Tone & Pigment Matcher'],
    ['voltconf', 'MachineVoltageConfigurator', 'machine-voltage-configurator', 'Machine Voltage Configurator'],
    ['removalest', 'TattooRemovalEstimator', 'tattoo-removal-estimator', 'Tattoo Removal Estimator'],
    ['migrationrisk', 'PiercingMigrationRisk', 'piercing-migration-risk', 'Piercing Migration & Rejection Risk'],
  ];
  var tr = function (s) { return window.pdfLabel ? window.pdfLabel(s) : s; };
  var $ = function (id) { return document.getElementById(id); };
  var clientOf = {};   // key -> the client the window was opened for
  // Read with AI (1.0.72, js/ai-read.js): a photo read into the tool's own box or form; the tool then screens the ink
  // or adds the expense by its own button. Shown when the reading's switch is on in Settings, AI.
  var BOX = 'textarea';
  // [the reading, { checked field: where it goes in the tool }, what to do next, { before: a tab to open first,
  //  need: a box that must be open already, and what to say if it is not }]. 1.0.76 added the last five.
  var SCREEN = 'In the checker: press its screening button.';
  var READS = {
    inkdecoder: ['inklabel', { ingredients: '#ink_label_raw_input' }, SCREEN],
    usinkcheck: ['inklabel', { ingredients: '#sds-text-input' }, SCREEN],
    seainkcheck: ['inklabel', { ingredients: BOX }, SCREEN],
    taxtracker: ['receipt', { date: '#expense-date', total: '#expense-amount', supplier: '#expense-supplier', desc: '#expense-desc', ref: '#expense-receipt-ref' },
      'In the expense form: choose the category, then add it.'],
    svhccheck: ['inklabel', { ingredients: '#bulk-input' }, SCREEN, { before: '[data-tab="bulk"]' }],
    materialcert: ['packet', { text: '#product-claim' }, 'In the checker: press its button to analyse the wording.'],
    bbptraining: ['certificate', { person: '#staff-name', completed: '#training-date', provider: '#training-provider' }, 'In the form: check it, then save the record.'],
    maintlog: ['service', { date: '#entry-date', work: '#entry-notes', parts: '#entry-parts', cost: '#entry-cost' },
      'In the form: choose the machine and the type of service, then add it.', { before: '[data-tab="view-log"]' }],
    sharpstracker: ['collection', { date: '#modal-collect-date', carrier: '#modal-carrier', reference: '#modal-ref', weight: '#modal-weight', cost: '#modal-cost' },
      'In the collection window: check it, then confirm.', { need: '#modal-collect-date', needMsg: "First open the container's collection window in the tool (Record Collection), then press Read with AI." }],
  };
  // Say it in words (1.0.76, /api/ai/words): the settings this tool shows on screen (lists, number boxes, groups of
  // choice buttons) go with the sentence; the AI can only pick among them, and the tool does its own calculation.
  var WORDS = {
    'price-estimator': { selects: ['#region-select-input'], groups: '.grid' },
    coverage: { selects: ['#needle-config', '#technique', '#work-speed', '#secondary-needle-config', '#skin-elasticity'], numbers: ['#session-hours', '#passes'] },
    needleselector: { selects: ['#technique', '#style', '#skin-type'] },
    psutrouble: { groups: '#step-options' },
  };
  function wordSettings(doc, w) {
    var shown = function (el) { return el && el.getBoundingClientRect().width > 0; };
    var label = function (el) { return ((el.id && doc.querySelector('label[for="' + el.id + '"]')) || el.closest('label') || {}).textContent || el.getAttribute('aria-label') || ''; };
    var clean = function (x) { return String(x || '').trim().replace(/\s+/g, ' '); };
    var out = [];
    (w.selects || []).forEach(function (q) {
      var el = doc.querySelector(q);
      if (shown(el)) out.push({ el: el, label: clean(label(el)), options: [].filter.call(el.options, function (o) { return o.value; }).map(function (o) { return { v: o.value, t: clean(o.text) }; }) });
    });
    (w.numbers || []).forEach(function (q) {
      var el = doc.querySelector(q);
      if (shown(el)) out.push({ el: el, label: clean(label(el)), min: el.min, max: el.max });
    });
    if (w.groups) [].forEach.call(doc.querySelectorAll(w.groups), function (g) {
      var buttons = [].filter.call(g.querySelectorAll(':scope > button'), shown);
      if (buttons.length < 2) return;
      var head = g.previousElementSibling || (g.parentElement && g.parentElement.firstElementChild !== g ? g.parentElement.firstElementChild : null);
      out.push({ buttons: buttons, label: clean(head && head.textContent).slice(0, 120), options: buttons.map(function (bt, i) { return { v: String(i), t: clean(bt.textContent) }; }) });
    });
    return out;
  }
  function setValue(el, v) {
    var proto = el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, String(v));
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }
  function sayInWords(key, name) {
    var doc = ($('poli-' + key + '-frame') || {}).contentDocument, st = $('poli-' + key + '-words-status');
    var settings = doc ? wordSettings(doc, WORDS[key]) : [];
    st.textContent = tr('Asking the AI...');
    fetch('/api/ai/words', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tool: name, text: $('poli-' + key + '-words-text').value,
      fields: settings.map(function (f) { return { label: f.label, options: f.options, min: f.min, max: f.max }; }) }) })
      .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
      .then(function (x) {
        if (!x.ok) { st.textContent = tr(x.j.error || 'The AI did not answer'); return; }
        var n = 0;
        settings.forEach(function (f, i) {
          var v = x.j.set['f' + i];
          if (v == null) return;
          n++;
          if (f.buttons) f.buttons[Number(v)].click(); else setValue(f.el, v);
        });
        st.textContent = tr(n ? 'Set by the AI: check every setting, then use the tool.' : 'Nothing you said matched a setting of this tool.');
      }, function () { st.textContent = tr('The AI did not answer'); });
  }

  // the setter React watches, then the events both React and plain pages listen to
  function fillFrame(key, where, values) {
    var doc = ($('poli-' + key + '-frame') || {}).contentDocument;
    if (!doc) return READS[key][2];
    var tab = (READS[key][3] || {}).before && doc.querySelector(READS[key][3].before);
    if (tab) tab.click();
    Object.keys(where).forEach(function (k) {
      var el = doc.querySelector(where[k]);
      if (!el || values[k] == null || values[k] === '') return;
      var proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, values[k]);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    });
    var first = doc.querySelector(where[Object.keys(where)[0]]);
    if (first) first.scrollIntoView({ block: 'center' });
    return READS[key][2];
  }

  function build(t) {
    var key = t[0];
    if ($('poli-' + key + '-modal')) return;
    var modal = document.createElement('div');
    modal.id = 'poli-' + key + '-modal';
    modal.style.cssText = 'display:none;position:fixed;inset:0;z-index:2000060;background:rgba(0,0,0,0.75);';
    modal.addEventListener('click', function (e) { if (e.target === modal) close(key); });
    var shell = document.createElement('div');
    shell.style.cssText = 'position:absolute;inset:2vh 2vw;display:flex;flex-direction:column;' +
      'background:var(--ti-bg, #0d1117);border:1px solid var(--ti-panel3, #2a3441);border-radius:12px;overflow:hidden;';
    var bar = document.createElement('div');
    bar.style.cssText = 'display:flex;align-items:center;gap:0.75rem;padding:0.6rem 1rem;border-bottom:1px solid var(--ti-panel3, #2a3441);flex-shrink:0;';
    var name = document.createElement('strong');
    name.style.cssText = 'color:#fff;font-size:0.95rem;';
    name.textContent = t[3];
    var who = document.createElement('span');
    who.id = 'poli-' + key + '-client';
    who.style.cssText = 'color:var(--ti-muted, #8b98a9);font-size:0.85rem;';
    var status = document.createElement('span');
    status.id = 'poli-' + key + '-status';
    status.style.cssText = 'color:var(--ti-gold, #fbbf24);font-size:0.85rem;';
    var shut = document.createElement('button');
    shut.type = 'button';
    shut.textContent = 'Close';
    shut.style.cssText = 'margin-left:auto;padding:0.4rem 0.9rem;background:var(--ti-panel2, #1f2937);color:var(--ti-text, #e5e7eb);' +
      'border:1px solid var(--ti-line, #374151);border-radius:6px;cursor:pointer;font-weight:600;';
    shut.addEventListener('click', function () { close(key); });
    bar.append(name, who, status);
    if (READS[key]) {
      var read = document.createElement('button');
      read.type = 'button';
      read.id = 'poli-' + key + '-ai-read';
      read.setAttribute('data-ai', READS[key][0]);
      read.textContent = tr('Read with AI');
      read.style.cssText = 'display:none;margin-left:auto;padding:0.4rem 0.9rem;background:var(--ti-purple, #7C3AED);color:#FFF;border:none;border-radius:6px;cursor:pointer;font-weight:700;';
      read.addEventListener('click', function () {
        var r = READS[key], doc = ($('poli-' + key + '-frame') || {}).contentDocument;
        if (r[3] && r[3].need && !(doc && doc.querySelector(r[3].need))) { if (window.showStudioToast) window.showStudioToast(tr(r[3].needMsg)); return; }
        window.aiRead(r[0], function (v) { return fillFrame(key, r[1], v); });
      });
      bar.append(read);
      shut.style.marginLeft = '0';
    }
    var say = null;
    if (WORDS[key]) {
      var words = document.createElement('button');
      words.type = 'button';
      words.id = 'poli-' + key + '-ai-words';
      words.setAttribute('data-ai', 'words');
      words.textContent = tr('Say it in words');
      words.style.cssText = 'display:none;' + (READS[key] ? '' : 'margin-left:auto;') + 'padding:0.4rem 0.9rem;background:var(--ti-purple, #7C3AED);color:#FFF;border:none;border-radius:6px;cursor:pointer;font-weight:700;';
      say = document.createElement('div');
      say.id = 'poli-' + key + '-words';
      say.style.cssText = 'display:none;gap:0.5rem;align-items:center;flex-wrap:wrap;padding:0.5rem 1rem;border-bottom:1px solid var(--ti-panel3, #2a3441);flex-shrink:0;';
      var said = document.createElement('input');
      said.id = 'poli-' + key + '-words-text';
      said.type = 'text';
      said.setAttribute('aria-label', tr('Describe the job in your own words'));
      said.placeholder = tr('Describe the job in your own words');
      said.style.cssText = 'flex:1;min-width:14rem;padding:0.45rem 0.6rem;background:var(--ti-panel2, #1f2937);color:var(--ti-text, #e5e7eb);border:1px solid var(--ti-line, #374151);border-radius:6px;font:inherit;';
      var go = document.createElement('button');
      go.type = 'button';
      go.textContent = tr('Fill the tool');
      go.style.cssText = 'padding:0.4rem 0.9rem;background:var(--ti-purple, #7C3AED);color:#FFF;border:none;border-radius:6px;cursor:pointer;font-weight:700;';
      var wst = document.createElement('span');
      wst.id = 'poli-' + key + '-words-status';
      wst.setAttribute('role', 'status');
      wst.style.cssText = 'color:var(--ti-muted, #8b98a9);font-size:0.85rem;';
      go.addEventListener('click', function () { sayInWords(key, t[3]); });
      said.addEventListener('keydown', function (e) { if (e.key === 'Enter') sayInWords(key, t[3]); });
      say.append(said, go, wst);
      words.addEventListener('click', function () { say.style.display = say.style.display === 'none' ? 'flex' : 'none'; if (say.style.display === 'flex') said.focus(); });
      bar.append(words);
      shut.style.marginLeft = '0';
    }
    bar.append(shut);
    var frame = document.createElement('iframe');
    frame.id = 'poli-' + key + '-frame';
    frame.title = t[3];
    frame.style.cssText = 'flex:1;width:100%;border:0;background:var(--ti-bg, #0d1117);';
    shell.append(bar);
    if (say) shell.append(say);
    shell.append(frame);
    modal.appendChild(shell);
    document.body.appendChild(modal);
  }

  // what the tool page is told: it is in the CRM (the Price Estimator's bridge waits for this), and for which client
  function tell(t) {
    var frame = $('poli-' + t[0] + '-frame');
    if (!frame || !frame.contentWindow) return;
    var c = clientOf[t[0]] || null;
    try {
      frame.contentWindow.postMessage({ type: 'crm-host' }, window.location.origin);
      frame.contentWindow.postMessage({ type: 'crm-client', client: c, tool: t[3],
        user: ($('topbar-user-name') || {}).textContent || '',
        studio: { currency: ((window.StudioSettings && window.StudioSettings.get().currency) || {}).code || '' },
        labels: { client: tr('Client:'), save: tr('Save to client'), team: tr('Fill from the team:'), choose: tr('Choose an artist'), saved: tr('Saved on the client record, in Notes.'),
          empty: tr('Nothing to save yet: work out the result first.'), failed: tr('Could not save: the server did not answer'),
          savedWork: tr('Saved on the client record, in Work and photos.'), stencil: tr('Stencil'),
          stencilNote: tr('True size: print it {0} mm wide.') } }, window.location.origin);
    } catch (e) { /* the page is gone: nothing to tell */ }
  }

  function open(t, clientId, clientName, start) {
    build(t);
    var key = t[0], frame = $('poli-' + key + '-frame');
    clientOf[key] = clientId ? { id: clientId, name: clientName || '', start: start || '' } : null;
    $('poli-' + key + '-client').textContent = clientOf[key] ? tr('Client:') + ' ' + clientOf[key].name : '';
    if (!frame.getAttribute('src')) {
      var status = $('poli-' + key + '-status');
      status.textContent = 'Loading...';
      // the same address as on the website: the CRM serves public/ as its web root
      frame.setAttribute('src', '/tools/' + t[2] + '/index.html');
      frame.addEventListener('load', function () { status.textContent = ''; tell(t); }, { once: true });
    } else tell(t);
    $('poli-' + key + '-modal').style.display = 'block';
    if (READS[key] && window.refreshAiButtons) window.refreshAiButtons();
  }

  function close(key) {
    var m = $('poli-' + key + '-modal');
    if (m) m.style.display = 'none';
  }

  TOOLS.forEach(function (t) {
    window['open' + t[1] + 'Modal'] = function (clientId, clientName, start) { open(t, clientId, clientName, start); };
    window['close' + t[1] + 'Modal'] = function () { close(t[0]); };
  });
  // Tools screen and the client record find a tool by its folder
  window.studioTools = TOOLS.map(function (t) { return { key: t[0], folder: t[2], title: t[3], open: window['open' + t[1] + 'Modal'] }; });

  // the client record's "Tools for this client" list
  // start: where the tool opens ('converter': the stencil tool's photo-to-stencil tab, from "Make a stencil")
  window.openToolForActiveClient = function (select, start) {
    var folder = select.value, data = typeof currentActiveProfileClient !== 'undefined' ? currentActiveProfileClient : null;
    var c = data && (data.client || data);
    select.value = '';
    var tool = window.studioTools.find(function (t) { return t.folder === folder; });
    if (tool && c) tool.open(c.id, c.name, start);
  };

  function buildAll() { TOOLS.forEach(build); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', buildAll);
  else buildAll();
})();
