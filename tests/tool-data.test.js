import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { TOOL_DATA, MONEY_DATA, isToolData, eraseFromToolData } from '../src/tool-data.js';
import { mentions } from '../src/erase.js';
import { needOf } from '../src/access.js';

// The tools' records are saved on the CRM computer since 1.0.58 (they lived in one browser only). The browser
// side is public/js/app-data-sync.js, loaded first by every tool page; the server side src/tool-data.js.
const sync = fs.readFileSync('public/js/app-data-sync.js', 'utf8');
const tools = fs.readdirSync('public/tools').filter((t) => fs.existsSync(`public/tools/${t}/index.html`));

describe("the tools' records", () => {
  it('the browser and the server know the same list', () => {
    expect(sync.match(/var TOOL_DATA = \/(.+)\/;/)[1]).toBe(TOOL_DATA.source);
  });

  it('covers the records of the thirteen tools, not their theme or language', () => {
    for (const k of ['poli-sharps-disposal-v2', 'poli-bbp-tracker', 'poli-bbp-tracker_profile-2', 'poli-maint-log', 'autoclave_sterilization_cycle_logs',
      'autoclave_spore_history_records', 'poli-tax-tracker', 'poli_sessions', 'poli_svhc_register_log', 'cert_checker_studio_records_v2', 'poli_healing_pieces_v1',
      'poli_migration_measurements', 'ear_stretching_planner_v2', 'tattoo_saved_formulas', 'studio_inspection_readiness_status']) expect(TOOL_DATA.test(k), k).toBe(true);
    for (const k of ['autoclave_app_language', 'autoclave_google_sheet_id', 'autoclave_custom_chime_data', 'poli_theme', 'poli-language', 'poli_tools_language',
      'autoclave-calculator-theme', 'studio_crm_lang']) expect(TOOL_DATA.test(k), k).toBe(false);
    expect(isToolData('poli-tax-tracker:this-browser-2026-12-13')).toBe(true);
  });

  it('the expenses need the Money permission to be changed', () => {
    expect(MONEY_DATA.test('poli-tax-tracker')).toBe(true);
    expect(needOf('PUT', '/api/app-data/:key', { params: { key: 'poli-tax-tracker' } })).toEqual(['finance']);
    // compliance records need the Compliance permission (security audit 2026-12-20); other tool data stays open
    expect(needOf('PUT', '/api/app-data/:key', { params: { key: 'poli-sharps-disposal-v2' } })).toEqual(['compliance']);
    expect(needOf('PUT', '/api/app-data/:key', { params: { key: 'autoclave_sterilization_cycle_logs' } })).toEqual(['compliance']);
    expect(needOf('PUT', '/api/app-data/:key', { params: { key: 'studio_sanitization_logs' } })).toEqual(['compliance']);
    expect(needOf('PUT', '/api/app-data/:key', { params: { key: 'poli-healing-tracker' } })).toEqual(['any']);
  });

  it('every tool page gets the language hand-over first, then the saving (server.js adds them to the page)', () => {
    expect(tools.length).toBe(37);
    const server = fs.readFileSync('server.js', 'utf8');
    expect(server).toContain("const TOOL_PAGE_SCRIPTS = ['tool-frame', 'app-data-sync', 'clipboard-fallback']");
    expect(server).toContain('head + TOOL_PAGE_SCRIPTS');
  });

  it('no tool page loads anything from outside the CRM computer', () => {
    for (const t of tools) {
      const html = fs.readFileSync(`public/tools/${t}/index.html`, 'utf8');
      expect(html.match(/<(script|link)\b[^>]*(src|href)=["']https?:\/\/(?![^"']*poliinternational\.com\/[^"']*["'][^>]*rel=["']canonical)[^"']+["'][^>]*>/gi)
        ?.filter((tag) => !/rel=["']canonical/.test(tag)) ?? [], t).toEqual([]);
    }
  });

  it('the website leftovers are not in the download', () => {
    const left = [];
    const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).forEach((e) => e.isDirectory() ? walk(`${d}/${e.name}`) : /^embed\.html$|\.md$/.test(e.name) && left.push(`${d}/${e.name}`));
    walk('public/tools');
    expect(left).toEqual([]);
  });
});

describe("Erase this person's data reaches the tools' records", () => {
  const named = mentions(['Ann Lee', 'ann@example.com']);

  it("removes the person's own records, keeps everyone else's", () => {
    const data = {
      poli_healing_pieces_v1: JSON.stringify([{ id: 1, name: 'Ann Lee forearm', entries: [{ photo: '/api/photos/' + 'a'.repeat(32) + '.jpg' }] }, { id: 2, name: 'Anna Smith ear' }]),
      ear_stretching_planner_v2: JSON.stringify({ client: 'Ann Lee', left: '6mm' }),
      poli_migration_measurements: JSON.stringify({ byPiercing: [{ id: 'x', client: 'ann@example.com' }, { id: 'y', client: 'Bob' }], owner: 'Ann Lee' }),
    };
    const removed = eraseFromToolData(data, named);
    expect(JSON.parse(data.poli_healing_pieces_v1).map((p) => p.id)).toEqual([2]);   // "Anna" is not "Ann"
    expect(data.ear_stretching_planner_v2).toBeUndefined();
    expect(JSON.parse(data.poli_migration_measurements)).toEqual({ byPiercing: [{ id: 'y', client: 'Bob' }], owner: 'Erased client' });
    expect(JSON.stringify(removed)).toContain('/api/photos/');   // so its photo file goes too
  });

  it("keeps the studio's evidence (sharps, sterilisation, training) and takes only the name out", () => {
    const data = { 'poli-sharps-disposal-v2': JSON.stringify([{ id: 1, note: 'Needles from Ann Lee' }]), autoclave_sterilization_cycle_logs: '[]', poli_profile: 'plain text by Ann Lee' };
    eraseFromToolData(data, named);
    expect(JSON.parse(data['poli-sharps-disposal-v2'])).toEqual([{ id: 1, note: 'Needles from Erased client' }]);
    expect(data.autoclave_sterilization_cycle_logs).toBe('[]');
    expect(data.poli_profile).toBe('plain text by Erased client');
  });
});
