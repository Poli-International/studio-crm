/**
 * Loaded first by every tool page (1.0.58). The tools were built for the website, each with its own
 * way of choosing a language: some read a saved key (each tool its own name), some the browser's
 * language. Inside the CRM they follow the CRM's language: every one of those keys is set to it, and
 * the browser language the page sees is the CRM's.
 * The Tattoo Ink Ingredient Decoder keeps a second copy of its records in IndexedDB and prefers it; here
 * it uses only the copy in browser storage, which the CRM saves on the CRM computer (app-data-sync.js).
 */
(function () {
  'use strict';
  try {
    var lang = localStorage.getItem('studio_crm_lang');
    if (lang && /^[a-z]{2}$/.test(lang)) {
      ['poli_tools_language', 'poli-language', 'poli_language', 'poli_bbp_lang', 'autoclave_app_language',
        'poli-tax-lang', 'poli_reach_decoder_locale', 'poli_ink_mixer_lang', 'coverage-app-lang', 'ui_lang_v1', 'language',
        'preferred_language',
        'lang', 'locale'].forEach(function (k) { localStorage.setItem(k, lang); });
      Object.defineProperty(navigator, 'language', { get: function () { return lang; }, configurable: true });
      Object.defineProperty(navigator, 'languages', { get: function () { return [lang]; }, configurable: true });
    }
  } catch (e) { /* storage closed (private window): the tool picks its own language, as before */ }
  if (/^\/tools\/ink-ingredient-decoder\//.test(location.pathname)) {
    try { Object.defineProperty(window, 'indexedDB', { value: undefined, configurable: true }); } catch (e) {}
  }
})();

// "Save to client" (1.0.63): opened from a client's record, the tool shows who it is for and saves its result, as
// text, in the client's Notes. The CRM window (js/tool-windows.js) sends the client and the words in its language.
// The stencil tool (1.0.77): a converted stencil is saved as a picture in Work and photos, with its true print width;
// with no stencil on screen it saves the calculator's result in Notes like the others.
(function () {
  'use strict';
  if (window.self === window.top) return;
  var RESULT = {   // where each client tool shows its result; another tool saves its whole page
    'aftercare-schedule-generator': '#result', 'healing-tracker': '#resultsSection', 'allergy-patch-test': '#result',
    'piercing-migration-risk': '#studio-consultation-summary', 'tattoo-price-estimator': '#crm-studio-quote, main',
  };
  var folder = (/^\/tools\/([^/]+)\//.exec(location.pathname) || [])[1] || '';
  var bar, msg;
  // the studio's settings, once per page, so the tool does not ask again (audit group 3): its currency in the
  // Equipment ROI Calculator, the market region it implies in the Studio Pricing Benchmark
  var REGION = { GBP: 'uk', USD: 'us', EUR: 'eu', AUD: 'au', NZD: 'au', CAD: 'ca', ZAR: 'sa', THB: 'sea', SGD: 'sea', MYR: 'sea',
    IDR: 'sea', PHP: 'sea', VND: 'sea', PLN: 'cee', CZK: 'cee', HUF: 'cee', RON: 'cee', BGN: 'cee' };
  var PREFILL = { 'equipment-roi-calculator': ['#currency-select', function (c) { return c; }], 'studio-pricing-benchmark': ['#region-select', function (c) { return REGION[c]; }] };
  var prefilled = false;
  function prefill(studio) {
    var p = PREFILL[folder], want = p && studio.currency && p[1](studio.currency);
    if (prefilled || !want) return;
    prefilled = true;
    var tries = 0;
    (function set() {
      var sel = document.querySelector(p[0]);
      if (!sel) { if (++tries < 40) setTimeout(set, 250); return; }
      if (![].some.call(sel.options, function (o) { return o.value === want; })) return;   // the tool has no such choice
      // the setter React watches, so a React tool sees the change too
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(sel, want);
      sel.dispatchEvent(new Event('change', { bubbles: true }));
    })();
  }
  function resultText() {
    var el = null;
    String(RESULT[folder] || '').split(', ').some(function (sel) { el = sel && document.querySelector(sel); return el && el.innerText.trim(); });
    if (RESULT[folder] && (!el || !el.innerText.trim())) return '';   // its result is not worked out yet
    if (!el) el = document.querySelector('main') || document.getElementById('app-root') || document.body;
    if (bar) bar.style.display = 'none';            // the bar's own words stay out of the note
    var text = (el.innerText || '').replace(/\n{3,}/g, '\n\n').trim();
    if (bar) bar.style.display = 'flex';
    return text.slice(0, 8000);
  }
  window.addEventListener('message', function (e) {
    if (e.origin !== location.origin || !e.data || e.data.type !== 'crm-client') return;
    msg = e.data;
    prefill(msg.studio || {});
    if (folder === 'booth-rent-calculator') teamTerms(msg.labels || {});
    if (!msg.client) { if (bar) bar.style.display = 'none'; return; }
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'crm-client-bar';
      bar.style.cssText = 'position:fixed;right:12px;bottom:12px;z-index:2147483000;display:flex;gap:10px;align-items:center;padding:8px 12px;' +
        'background:#111827;color:#F8FAFC;border:1px solid #374151;border-radius:10px;font:600 13px system-ui,sans-serif;box-shadow:0 6px 20px rgba(0,0,0,0.4);';
      bar.innerHTML = '<span></span><button type="button" style="padding:6px 12px;background:#0D9488;color:#fff;border:0;border-radius:6px;font:700 13px system-ui,sans-serif;cursor:pointer;"></button><span role="status" style="color:#FBBF24;"></span>';
      bar.querySelector('button').addEventListener('click', save);
      document.body.appendChild(bar);
    }
    var L = msg.labels || {};
    bar.children[0].textContent = (L.client || 'Client:') + ' ' + msg.client.name;
    bar.children[1].textContent = L.save || 'Save to client';
    bar.children[2].textContent = '';
    bar.style.display = 'flex';
    if (folder === 'stencil-calculator' && msg.client.start === 'converter') openConverter();
  });
  // the stencil tool's tabs: curvature, placement, converter, templates (the tool shows one at a time)
  function openConverter() {
    var tries = 0;
    (function go() {
      var tab = document.querySelectorAll('.no-scrollbar > button')[2];
      if (!tab) { if (++tries < 40) setTimeout(go, 250); return; }
      tab.click();
    })();
  }
  // the converted stencil and the print width typed next to the paper choice; null when there is none on screen
  function stencilShown() {
    var c = document.querySelector('canvas');
    if (!c || !c.width) return null;
    var paper = [].find.call(document.querySelectorAll('select'), function (s) { return s.querySelector('option[value="letter"]'); });
    var box = paper && paper.closest('.grid'), w = box && parseFloat((box.querySelector('input[type=number]') || {}).value);
    return { canvas: c, widthMm: w > 0 ? Math.round(w) : 0, paper: paper ? paper.value : '' };
  }
  function saveStencil(L, say) {
    var s = stencilShown();
    if (!s) return false;
    var h = s.widthMm ? Math.round(s.widthMm * s.canvas.height / s.canvas.width) : 0;
    var body = {
      title: (L.stencil || 'Stencil') + (s.widthMm ? ' ' + s.widthMm + ' x ' + h + ' mm' : ''),
      category: 'Stencil Design',
      image_url: s.canvas.toDataURL('image/png'),
      notes: s.widthMm ? (L.stencilNote || 'True size: print it {0} mm wide.').replace('{0}', s.widthMm) + (s.paper ? ' (' + s.paper.toUpperCase() + ')' : '') : '',
      artist: msg.user || undefined,
    };
    say.textContent = '...';
    fetch('/api/clients/' + encodeURIComponent(msg.client.id) + '/tattoo-work', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then(function (r) { say.textContent = r.ok ? (L.savedWork || 'Saved') : (L.failed || 'Could not save'); },
        function () { say.textContent = L.failed || 'Could not save'; });
    return true;
  }
  // Booth Rent vs Commission (1.0.68): the real terms of an artist from Finance, Booth rent and pay terms. Only
  // someone who may see money gets them (/api/rent answers Finance only); the tool's own figures stay otherwise.
  var teamDone = false;
  function teamTerms(L) {
    if (teamDone) return;
    teamDone = true;
    fetch('/api/rent').then(function (r) { return r.ok ? r.json() : null; }).then(function (d) {
      var people = ((d && d.team) || []).filter(function (p) { return p.terms; });
      if (!people.length) return;
      var box = document.createElement('div');
      box.id = 'crm-team-terms';
      box.style.cssText = 'display:flex;gap:8px;align-items:center;justify-content:center;padding:8px 12px;background:#111827;color:#F8FAFC;font:600 13px system-ui,sans-serif;';
      var sel = document.createElement('select');
      sel.setAttribute('aria-label', L.team || 'Fill from the team:');
      sel.style.cssText = 'padding:5px 8px;border-radius:6px;font:inherit;';
      sel.innerHTML = '<option value="">' + (L.choose || 'Choose an artist') + '</option>';
      people.forEach(function (p, i) { var o = document.createElement('option'); o.value = String(i); o.textContent = p.name; sel.appendChild(o); });
      var span = document.createElement('span');
      span.textContent = L.team || 'Fill from the team:';
      box.appendChild(span); box.appendChild(sel);
      document.body.insertBefore(box, document.body.firstChild);
      sel.addEventListener('change', function () { var p = people[Number(sel.value)]; if (p) fillTerms(p.terms); });
    }, function () {});
  }
  // the tool's weekly rent (no upper limit) and the studio's commission (0 to 100); the setter React watches
  function fillTerms(t) {
    var nums = [].slice.call(document.querySelectorAll('input[type=number]'));
    var rentEl = nums.find(function (e) { return e.min === '0' && !e.max; }), commEl = nums.find(function (e) { return e.max === '100'; });
    var set = function (el, v) { if (!el) return; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, String(v)); el.dispatchEvent(new Event('input', { bubbles: true })); };
    if (t.pay_type === 'booth_rent') set(rentEl, t.rent_period === 'week' ? t.rent_amount : Math.round(t.rent_amount * 12 / 52 * 100) / 100);
    else set(commEl, Math.round((100 - t.commission_percent) * 100) / 100);   // the tool asks for the studio's share
  }
  function save() {
    var L = msg.labels || {}, say = bar.children[2];
    if (folder === 'stencil-calculator' && saveStencil(L, say)) return;
    var text = resultText();
    if (!text) { say.textContent = L.empty || 'Nothing to save yet'; return; }
    fetch('/api/clients/' + encodeURIComponent(msg.client.id) + '/staff-notes', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ note: msg.tool + '\n\n' + text, category: msg.tool, author: msg.user || undefined }) })
      .then(function (r) { say.textContent = r.ok ? (L.saved || 'Saved') : (L.failed || 'Could not save'); },
        function () { say.textContent = L.failed || 'Could not save'; });
  }
})();
