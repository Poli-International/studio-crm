import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { reorderAt } from '../src/stock.js';

const root = path.resolve(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const sources = () => ['server.js', ...fs.readdirSync(path.join(root, 'src'), { recursive: true }).filter((f) => f.endsWith('.js')).map((f) => 'src/' + f.replace(/\\/g, '/'))];

// B17: Settings, Stock has a reorder threshold for the studio and one per category. Nothing followed them: the
// screens used only each item's own "Reorder at" (an item without one was low only at 0), and the server used
// numbers of its own the studio could not change. Now one rule, on the server and on the screens.
const CASES = [
  // [item, settings, low at or below]
  [{ reorder_point: 25, category: 'Inks' }, { reorderThreshold: 8, categoryThresholds: { Inks: 3 } }, 25],   // the item's own number first
  [{ reorder_point: 0, category: 'Inks' }, { reorderThreshold: 8 }, 0],                                       // 0 is a number
  [{ category: 'Inks' }, { reorderThreshold: 8, categoryThresholds: { inks: 3 } }, 3],                        // then its category
  [{ item_type: 'Needles', reorder_point: '' }, { reorderThreshold: 8, categoryThresholds: { Inks: 3 } }, 8],  // then the studio's number
  [{ category: 'Inks', reorder_point: null }, {}, 10],                                                         // then 10
  [{ category: 'Inks' }, { reorderThreshold: '', categoryThresholds: { Inks: 'x' } }, 10],
];

describe('B17: when an item is low', () => {
  it('on the server: the item\'s own number, its category\'s, the studio\'s, then 10', () => {
    for (const [item, settings, n] of CASES) expect(reorderAt(item, settings), JSON.stringify([item, settings])).toBe(n);
  });

  it('on the screens: the same rule, with the studio settings the screens keep', () => {
    const src = read('public/app-features.js');
    const fn = src.slice(src.indexOf('function reorderAt('), src.indexOf('window.reorderAt'));
    for (const [item, settings, n] of CASES) {
      const screen = new Function('window', fn + '; return reorderAt;')({ StudioSettings: { get: () => ({ inventory: settings }) } });
      expect(screen(item), JSON.stringify([item, settings])).toBe(n);
    }
  });

  it('every low-stock check uses it: no screen or server line reads "Reorder at" alone', () => {
    for (const f of ['server.js', 'public/app-features.js']) {
      const lines = read(f).split('\n').filter((l) => /quantity\)?\s*<=.*reorder_point/.test(l));
      expect(lines, f).toEqual([]);
    }
  });

  it('the server\'s own settings nobody could edit are gone', () => {
    expect(read('server.js')).not.toMatch(/studioGeneralSettings|supplierConfig|getItemEffectiveThreshold/);
  });
});

describe('B18: unused parts are gone', () => {
  it('no Drizzle, no fullcalendar', () => {
    const pkg = JSON.parse(read('package.json'));
    const deps = { ...pkg.dependencies, ...pkg.devDependencies };
    for (const name of ['drizzle-orm', 'drizzle-kit', 'fullcalendar']) expect(deps[name], name).toBeUndefined();
    for (const f of ['src/db/schema.js', 'src/db/drizzle.config.js']) expect(fs.existsSync(path.join(root, f)), f).toBe(false);
    for (const f of sources()) expect(read(f), f).not.toMatch(/from ['"]drizzle|require\(['"]drizzle/);   // no import (comments may name it)
    expect(JSON.stringify(JSON.parse(read('package-lock.json')).packages['']), 'package-lock.json').not.toMatch(/drizzle|fullcalendar/);
  });

  it('a new database gets only the tables the CRM uses', () => {
    const idx = read('src/db/index.js');
    for (const t of ['users', 'staff', 'certifications', 'compliance_records', 'inventory', 'client_tattoo_work', 'team_messages', 'financial_transactions'])
      expect(idx, t).not.toMatch(new RegExp(`CREATE TABLE IF NOT EXISTS ${t} \\(`));
  });
});
