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
  });
  function save() {
    var L = msg.labels || {}, say = bar.children[2], text = resultText();
    if (!text) { say.textContent = L.empty || 'Nothing to save yet'; return; }
    fetch('/api/clients/' + encodeURIComponent(msg.client.id) + '/staff-notes', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ note: msg.tool + '\n\n' + text, category: msg.tool, author: msg.user || undefined }) })
      .then(function (r) { say.textContent = r.ok ? (L.saved || 'Saved') : (L.failed || 'Could not save'); },
        function () { say.textContent = L.failed || 'Could not save'; });
  }
})();
