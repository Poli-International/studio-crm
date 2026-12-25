/**
 * Keeps the CRM's browser-side datasets (studio settings and prices, tips, closing
 * checklists, aftercare dispatches, macros, before/after pairs, the consent
 * forms edited in the form builder...) in the
 * studio database via /api/app-data, so they survive a cleared browser and are shared
 * by every computer in the studio.
 *
 * Loaded first, before any app script: it copies the server's values into localStorage
 * (synchronously, so the app reads them on start-up), then mirrors every later write back.
 * Values that exist only in this browser (from before this sync existed) are uploaded once.
 * Each save also says what this page last knew the CRM had (base): the server adds only the difference, so two
 * computers keep each other's records (src/merge-lists.js, 1.0.99).
 */
(function () {
  'use strict';
  if (window.__studioCrmSync) return;   // a tool page that names this script twice
  window.__studioCrmSync = true;

  // The records the tools keep (1.0.58): sharps, training, machine services, autoclave cycles, expenses, ink
  // lots, stock register, certificates, healing logs, caliper readings, stretching plans, ink formulas, the
  // inspection checklist. The same list is in src/tool-data.js (tests/tool-data.test.js keeps them equal).
  var TOOL_DATA = /^(poli-sharps-(disposal|studios)-v2|poli-active-studio-v2|poli-bbp-(tracker|profiles|active-profile|studio-name)(_[A-Za-z0-9_-]{1,60})?|poli-maint-(log|machines)|autoclave_(?!app_language$|google_|firestore_|custom_chime_data$)[a-z_]{3,60}|poli-tax-(tracker|categories|currency)|poli_(audits|coas|inventory|mixtures|profile|sessions)|poli_svhc_(custom_watchlist|register_log)|cert_checker_studio_records_v2|cert_decoder_history_v1|poli_healing_(pieces_v1|hydration_v1|active_piece_id)|poli_touchup_reminder|poli_migration_measurements|poli_piercing_profiles|poli_active_profile_id|ear_stretching_planner_v2|ink_mixer_formulas|tattoo_saved_formulas|tattoo_ink_inventory|tattoo_inventory|poli_ink_mixer_drop_calibration|studio_inspection_readiness_(status|region|studioname))$/;
  var SCREENS = /^(studio_(ba_pairs|scheduled_reports|portal_pinned_notes|tip_records|sanitization_logs|aftercare_dispatches|messenger_macros|before_after_gallery|vat_config|remote_sync_config)|poli_(studio_profile|studio_logo|benchmark_studio_rates_v1|tattoo_estimate_draft|form_builder_autosave(:[A-Za-z0-9_-]+)?|pdf_generator_settings|builder_theme_customization|kiosk_exit_pin))$/;
  var SYNCED = { test: function (k) { return SCREENS.test(k) || TOOL_DATA.test(k); } };
  var proto = Storage.prototype;
  var setItem = proto.setItem, removeItem = proto.removeItem;

  // keepalive lets a save finish while the page closes, but the browser allows only 64 KB of
  // keepalive requests in flight in total, and refuses the rest (the error is swallowed below).
  // A form design is saved under two keys at once; with a logo or a long form they pass that
  // limit together. Use keepalive only while the page is closing.
  var leaving = false;
  addEventListener('pagehide', function () { leaving = true; Object.keys(waiting).forEach(pump); });
  addEventListener('pageshow', function () { leaving = false; });

  var known = {};     // what the CRM has, as far as this page knows
  var waiting = {};   // key -> the newest value not sent yet (null: removed)
  var busy = {};      // one save at a time per key, in order

  function send(method, key, value) {
    waiting[key] = method === 'PUT' ? value : null;
    pump(key);
  }
  function pump(key) {
    if (!(key in waiting) || (busy[key] && !leaving)) return;
    var value = waiting[key];
    delete waiting[key];
    busy[key] = true;
    var body = value === null ? undefined : JSON.stringify({ value: value, base: known[key] || '' });
    // too long for a closing page with its base: the value alone, as before 1.0.99
    if (leaving && body && body.length >= 60000 && value.length < 50000) body = JSON.stringify({ value: value });
    function done(sent) {
      busy[key] = false;
      if (sent) { if (value === null) delete known[key]; else known[key] = value; pump(key); return; }
      // the CRM did not answer: tried again while the page is open, unless something newer waits
      if (!(key in waiting)) waiting[key] = value;
      setTimeout(function () { pump(key); }, 5000);
    }
    try {
      fetch('/api/app-data/' + encodeURIComponent(key), {
        method: value === null ? 'DELETE' : 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: body,
        keepalive: leaving && (!body || body.length < 60000)
      }).then(function (res) { if (res.ok) done(true); else { busy[key] = false; pump(key); } }, function () { done(false); });
    } catch (e) { busy[key] = false; }
  }

  // Two lists of records as one: the first one's record wins when both have it (same id, or the same record).
  function joined(first, second) {
    var a, b;
    try { a = JSON.parse(first); b = JSON.parse(second); } catch (e) { return null; }
    if (!Array.isArray(a) || !Array.isArray(b)) return null;
    var have = {}, out = [];
    a.concat(b).forEach(function (r) {
      var id = r && typeof r === 'object' && r.id != null ? 'id:' + r.id : JSON.stringify(r);
      if (!have[id]) { have[id] = 1; out.push(r); }
    });
    return JSON.stringify(out);
  }

  // 1. Pull the studio's saved values before the app starts reading them.
  var server = null;
  try {
    var xhr = new XMLHttpRequest();
    xhr.open('GET', '/api/app-data', false);
    xhr.send();
    if (xhr.status === 200) server = JSON.parse(xhr.responseText);
  } catch (e) {}

  if (server && typeof server === 'object') {
    Object.keys(server).forEach(function (k) { known[k] = server[k]; });
    // A tool's records saved in this browser before 1.0.58 were never on the CRM computer. The first time
    // the CRM computer already has that tool's records from another device, the two are put together (a
    // list: every record of both, the CRM computer's copy when both have it) or, if they cannot be, this
    // browser's copy is kept on the CRM computer beside it (<key>:this-browser-<date>). Nothing is lost.
    var seen = {};
    try { seen = JSON.parse(localStorage.getItem('studio_crm_tool_data_seen') || '{}') || {}; } catch (e) {}
    Object.keys(server).forEach(function (k) {
      if (!TOOL_DATA.test(k) || seen[k]) return;
      seen[k] = 1;
      var mine = localStorage.getItem(k);
      if (mine === null || mine === server[k]) return;
      var both = joined(server[k], mine);
      if (both !== null) { server[k] = both; send('PUT', k, both); }
      else send('PUT', k + ':this-browser-' + new Date().toISOString().slice(0, 10), mine);
    });
    for (var t = 0; t < localStorage.length; t++) if (TOOL_DATA.test(localStorage.key(t))) seen[localStorage.key(t)] = 1;
    try { setItem.call(localStorage, 'studio_crm_tool_data_seen', JSON.stringify(seen)); } catch (e) {}

    Object.keys(server).forEach(function (k) {
      if (SYNCED.test(k)) { try { setItem.call(localStorage, k, server[k]); } catch (e) {} }
    });
    // Profile photos lived in this storage until 1.0.47 and filled it. They are files on the CRM computer now:
    // a photo only this browser has is sent to its client once, then all of them leave this storage.
    for (var j = localStorage.length - 1; j >= 0; j--) {
      var pk = localStorage.key(j);
      if (!/^client_photo_\d+$/.test(pk)) continue;
      send('PUT', pk, localStorage.getItem(pk));
      removeItem.call(localStorage, pk);
    }
    // Upload anything only this browser has.
    for (var i = 0; i < localStorage.length; i++) {
      var k = localStorage.key(i);
      if (SYNCED.test(k) && !(k in server)) send('PUT', k, localStorage.getItem(k));
    }
  }

  // 2. Mirror every later change.
  proto.setItem = function (key, value) {
    setItem.call(this, key, value);
    if (this === localStorage && SYNCED.test(key)) send('PUT', key, String(value));
  };
  proto.removeItem = function (key) {
    removeItem.call(this, key);
    if (this === localStorage && SYNCED.test(key)) send('DELETE', key);
  };
})();
