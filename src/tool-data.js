// The records the tools keep (1.0.58). The tools save in the browser; public/js/app-data-sync.js, loaded first
// by every tool page, copies these keys to the CRM computer like the screens' own (/api/app-data). The same
// list is in that file (tests/tool-data.test.js keeps the two equal).
export const TOOL_DATA = /^(poli-sharps-(disposal|studios)-v2|poli-active-studio-v2|poli-bbp-(tracker|profiles|active-profile|studio-name)(_[A-Za-z0-9_-]{1,60})?|poli-maint-(log|machines)|autoclave_(?!app_language$|google_|firestore_|custom_chime_data$)[a-z_]{3,60}|poli-tax-(tracker|categories|currency)|poli_(audits|coas|inventory|mixtures|profile|sessions)|poli_svhc_(custom_watchlist|register_log)|cert_checker_studio_records_v2|cert_decoder_history_v1|poli_healing_(pieces_v1|hydration_v1|active_piece_id)|poli_touchup_reminder|poli_migration_measurements|poli_piercing_profiles|poli_active_profile_id|ear_stretching_planner_v2|ink_mixer_formulas|tattoo_saved_formulas|tattoo_ink_inventory|tattoo_inventory|poli_ink_mixer_drop_calibration|studio_inspection_readiness_(status|region|studioname))$/;

// money: the Tax Deduction Tracker's expenses. Read and written only with the Money permission.
export const MONEY_DATA = /^poli-tax-/;

// records about one client: "Erase this person's data" removes the ones that name the person. In the others
// (sharps, sterilisation, training...) the record is the studio's evidence and stays, the name goes.
const PERSON_DATA = /^(poli_healing_|poli_touchup_reminder|poli_migration_measurements|poli_piercing_profiles|ear_stretching_planner_v2|poli_sessions)/;

const baseOf = (key) => String(key).split(':')[0];
export const isToolData = (key) => TOOL_DATA.test(baseOf(key));

// named: mentions() from src/erase.js. Changes appData in place; answers what was removed (for its photos).
// the screens' own lists that name clients (aftercare sheets sent, tips): erased like the tools' lists (lifecycle pass 2026-12-21)
const SCREEN_LISTS = /^(studio_aftercare_dispatches|studio_tip_records)$/;
export function eraseFromToolData(appData, named) {
  const removed = [];
  const swap = (node) => {
    if (Array.isArray(node)) node.forEach((v, i) => { if (typeof v === 'string') node[i] = named.swap(v); else swap(v); });
    else if (node && typeof node === 'object') for (const k of Object.keys(node)) { if (typeof node[k] === 'string') node[k] = named.swap(node[k]); else swap(node[k]); }
  };
  const drop = (node) => {
    if (Array.isArray(node)) {
      for (let i = node.length - 1; i >= 0; i--) {
        if (named.has(JSON.stringify(node[i]))) removed.push(...node.splice(i, 1)); else drop(node[i]);
      }
    } else if (node && typeof node === 'object') for (const k of Object.keys(node)) drop(node[k]);
  };
  for (const key of Object.keys(appData)) {
    if (!(isToolData(key) || SCREEN_LISTS.test(key)) || !named.has(appData[key])) continue;
    let value;
    try { value = JSON.parse(appData[key]); } catch (e) { appData[key] = named.swap(appData[key]); continue; }
    if (PERSON_DATA.test(baseOf(key)) || SCREEN_LISTS.test(key)) {
      if (!value || typeof value !== 'object' || (!Array.isArray(value) && !Object.values(value).some(Array.isArray))) { removed.push(value); delete appData[key]; continue; }
      drop(value);
      swap(value);   // a mention outside the lists
    } else swap(value);
    appData[key] = JSON.stringify(value);
  }
  return removed;
}
