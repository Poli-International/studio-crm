import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { needOf, pageNeed, ROUTE_RULES, PERMISSIONS, BUILT_IN_ROLES } from '../src/access.js';

// Who may use each route is declared in one table in src/access.js (ROUTE_RULES): per group of routes,
// who may read it and who may change it. The check sits on the route itself, so Express decides which
// route an address reaches and the check can never judge a different address than the one served.
// A route missing from the table is for administrators only.

// every route the CRM declares, as Express sees it: 'GET /api/clients/:id'
const SOURCES = ['server.js', ...fs.readdirSync('src').filter((f) => f.endsWith('.js')).map((f) => 'src/' + f)];
const declared = new Set();
for (const f of SOURCES) {
  for (const m of fs.readFileSync(f, 'utf8').matchAll(/app\.(get|post|put|patch|delete)\(\s*'(\/api[^']*)'/g)) declared.add(`${m[1].toUpperCase()} ${m[2]}`);
}

describe('the table covers every route, and only routes that exist', () => {
  it('finds the routes', () => expect(declared.size).toBeGreaterThan(140));

  it('every /api route of the CRM has a line in the table', () => {
    const missing = [...declared].filter((r) => { const [method, route] = r.split(' '); return !ROUTE_RULES.some((g) => g.routes.includes(route)) || !needOf(method, route); });
    expect(missing).toEqual([]);
  });

  it('every route in the table is one the CRM declares (no rule left for a deleted route)', () => {
    const paths = new Set([...declared].map((r) => r.split(' ')[1]));
    expect(ROUTE_RULES.flatMap((g) => g.routes).filter((r) => !paths.has(r))).toEqual([]);
  });

  it('a route is in one group only', () => {
    const all = ROUTE_RULES.flatMap((g) => g.routes);
    expect(all.filter((r, i) => all.indexOf(r) !== i)).toEqual([]);
  });

  it('a route that is not in the table is for administrators only', () => {
    expect(needOf('GET', '/api/something-new')).toEqual(['admin']);
    expect(needOf('POST', '/api/something-new/:id')).toEqual(['admin']);
  });

  it('every area a route can need is one a role can be given', () => {
    const levels = new Set(ROUTE_RULES.flatMap((g) => [g.read, g.write, g.remove].filter((x) => typeof x === 'string')));
    for (const n of levels) if (!['any', 'admin', 'kiosk'].includes(n)) expect(PERMISSIONS).toContain(n);
  });
});

describe('what a request needs', () => {
  const cases = [
    // anyone signed in: reading clients with their medical answers and waivers (Patrick, 2026-12-12: Front desk
    // keeps them), clocking in, station status, the scanner, client photos, the activity feed
    ['GET', '/api/clients', ['any']],
    ['GET', '/api/clients/:id/profile', ['any']],
    ['GET', '/api/waivers', ['any']],
    ['GET', '/api/consent-forms/:id', ['any']],
    ['POST', '/api/staff/:id/shift', ['any']],
    ['POST', '/api/stations/:id/status', ['any']],
    ['GET', '/api/scanner/devices', ['any']],
    ['GET', '/api/photos/:name', ['any']],
    ['GET', '/api/kiosk/devices', ['any']],
    ['POST', '/api/activity-logs', ['any']],
    // clients and bookings: clients, appointments, waivers, payments taken, aftercare given, sending a form to a tablet
    ['POST', '/api/clients', ['clients']],
    ['PATCH', '/api/clients/:id', ['clients']],
    ['POST', '/api/appointments', ['clients']],
    ['PATCH', '/api/appointments/:id/status', ['clients']],
    ['POST', '/api/waivers', ['clients']],
    ['POST', '/api/financial', ['clients']],
    ['POST', '/api/clients/:id/aftercare', ['clients']],
    ['POST', '/api/clients/:id/id-check', ['clients']],
    ['POST', '/api/kiosk/send', ['clients']],
    ['POST', '/api/flash/:id/claim', ['clients']],
    // stock and suppliers
    ['POST', '/api/inventory', ['stock']],
    ['PUT', '/api/inventory/suppliers/:id', ['stock']],
    ['POST', '/api/inventory/send-po-email', ['stock']],
    // sterilization and compliance
    ['POST', '/api/compliance/autoclave-logs', ['compliance']],
    // the shift rota
    ['POST', '/api/staff/assign-shift', ['rota']],
    // consent form designs and aftercare sheets
    ['PATCH', '/api/aftercare/templates/:id', ['forms']],
    // money: the ledger, the margin, the commissions, the accounting exports
    ['GET', '/api/financial', ['finance']],
    ['GET', '/api/financials/margin-calculator', ['finance']],
    ['GET', '/api/staff/commissions', ['finance']],
    ['GET', '/api/accounting/export/quickbooks', ['finance']],
    ['GET', '/api/accounting/export/sage', ['finance']],
    // deleting needs the area AND the right to delete; a payment is money
    ['DELETE', '/api/clients/:id', ['clients', 'delete']],
    ['DELETE', '/api/appointments/:id', ['clients', 'delete']],
    ['DELETE', '/api/clients/:id/tattoo-work/:workId', ['clients', 'delete']],
    ['DELETE', '/api/consent-forms/:id', ['admin', 'delete']],
    ['DELETE', '/api/waivers/:id', ['admin', 'delete']],
    ['DELETE', '/api/inventory/:id', ['stock', 'delete']],
    ['DELETE', '/api/staff/monthly-schedule/:id', ['rota', 'delete']],
    ['DELETE', '/api/financial/:id', ['finance', 'delete']],
    ['DELETE', '/api/messages/:id', ['any', 'delete']],
    // administrator only: settings, the team, logins, roles, backups, imports, stations, CSV sync, updates, new artists
    ['DELETE', '/api/staff/:id', ['admin']],
    ['DELETE', '/api/stations/:id', ['admin']],
    ['POST', '/api/staff', ['admin']],
    ['PATCH', '/api/staff/:id', ['admin']],
    ['POST', '/api/access/staff-login', ['admin']],
    ['PUT', '/api/access/roles', ['admin']],
    ['POST', '/api/access/idle', ['admin']],
    ['POST', '/api/access/kiosk-password', ['admin']],
    ['POST', '/api/database/create-snapshot', ['admin']],
    ['GET', '/api/database/snapshot-status', ['admin']],
    ['POST', '/api/admin/start-empty', ['admin']],
    ['GET', '/api/admin/update', ['admin']],
    ['POST', '/api/clients/import-csv', ['admin']],
    ['POST', '/api/inventory/import-csv', ['admin']],
    ['POST', '/api/sync/config', ['admin']],
    ['POST', '/api/sync/trigger', ['admin']],
    ['POST', '/api/stations', ['admin']],
    ['PATCH', '/api/stations/:id', ['admin']],
    ['GET', '/api/assessment/candidates', ['admin']],
    // signing in is for everyone
    ['POST', '/api/access/login', ['any']],
    ['GET', '/api/access/people', ['any']],
    ['POST', '/api/kiosk/login', ['any']],
    // a kiosk tablet: waits for a form, scans a page into it, sends it back signed; nothing else
    ['GET', '/api/kiosk/next', ['kiosk']],
    ['POST', '/api/kiosk/submit', ['kiosk']],
    ['POST', '/api/scanner/scan', ['kiosk']],
    ['GET', '/api/access', ['kiosk']],
    ['POST', '/api/access/logout', ['kiosk']],
  ];
  for (const [method, route, need] of cases) {
    it(`${method} ${route} needs ${need.join(' + ')}`, () => expect(needOf(method, route)).toEqual(need));
  }

  it('the shared data: studio settings are an administrator\'s, form designs need Forms, the rest anyone', () => {
    const key = (k) => ({ params: { key: k } });
    expect(needOf('PUT', '/api/app-data/:key', key('poli_studio_profile'))).toEqual(['admin']);
    expect(needOf('PUT', '/api/app-data/:key', key('poli_kiosk_exit_pin'))).toEqual(['admin']);
    expect(needOf('DELETE', '/api/app-data/:key', key('poli_studio_profile'))).toEqual(['admin']);
    expect(needOf('PUT', '/api/app-data/:key', key('poli_form_builder_autosave:tattoo_consent'))).toEqual(['forms']);
    expect(needOf('PUT', '/api/app-data/:key', key('client_photo_12'))).toEqual(['any']);
    expect(needOf('DELETE', '/api/app-data/:key', key('studio_messenger_macros'))).toEqual(['any', 'delete']);
    expect(needOf('GET', '/api/app-data')).toEqual(['any']);
  });

  it('pages: the CRM itself needs a signed-in person; the files and the tools a kiosk tablet may load', () => {
    expect(pageNeed('/')).toBe('any');
    expect(pageNeed('/index.html')).toBe('any');
    expect(pageNeed('/tools/form-builder/index.html')).toBe('kiosk');
    expect(pageNeed('/kiosk')).toBe('kiosk');
  });

  it('Front desk and Staff start with what they could do before roles', () => {
    expect(BUILT_IN_ROLES.find((r) => r.id === 'front_desk').perms).toEqual(['clients']);
    expect(BUILT_IN_ROLES.find((r) => r.id === 'staff').perms).toEqual(['clients', 'stock', 'compliance', 'rota', 'forms']);
  });
});
