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
