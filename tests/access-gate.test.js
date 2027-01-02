import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import express from 'express';
import Database from 'better-sqlite3';
import http from 'node:http';
import fs from 'node:fs';
import { installAccess, cleanPath, isLocalRequest } from '../src/access.js';

// Express answers /API/Clients and /api/clients/ like /api/clients. The level check once judged the
// address as typed, so capitals or a final slash passed for a page. Since 1.0.48 the check sits on the
// route Express chose, so it cannot judge another address than the one served (tested on a running
// server below). cleanPath is still what the gate in front of every route looks at.
describe('the address the gate looks at', () => {
  it('cleanPath', () => {
    expect(cleanPath('/API/Clients/')).toBe('/api/clients');
    expect(cleanPath('/api/staff//')).toBe('/api/staff');
    expect(cleanPath('/')).toBe('/');
    expect(cleanPath('')).toBe('/');
  });
});

describe('this computer, or another device', () => {
  const local = { remoteAddress: '127.0.0.1', host: 'localhost:3000' };
  it('the CRM computer itself', () => {
    expect(isLocalRequest(local)).toBe(true);
    expect(isLocalRequest({ remoteAddress: '::1', host: '[::1]:3000' })).toBe(true);
    expect(isLocalRequest({ remoteAddress: '::ffff:127.0.0.1', host: '127.0.0.1:3443', origin: 'https://127.0.0.1:3443' })).toBe(true);
  });
  it('a tablet or another PC on the network', () => expect(isLocalRequest({ remoteAddress: '192.168.1.20', host: '192.168.1.5:3000' })).toBe(false));
  it('the CRM computer through its network address', () => expect(isLocalRequest({ remoteAddress: '192.168.1.5', host: '192.168.1.5:3000' })).toBe(false));
  it('the name of another website pointed at this computer', () => expect(isLocalRequest({ ...local, host: 'attacker.example:3000' })).toBe(false));
  it('a page of another website sending the request', () => {
    expect(isLocalRequest({ ...local, origin: 'https://evil.example' })).toBe(false);
    expect(isLocalRequest({ ...local, origin: 'http://localhost:8080' })).toBe(false);
    expect(isLocalRequest({ ...local, origin: 'null' })).toBe(false);
  });
  it('a proxy in front', () => expect(isLocalRequest({ ...local, forwarded: '203.0.113.9' })).toBe(false));
  it('nothing known', () => expect(isLocalRequest()).toBe(false));
});

// The real gate, on a small app with a few routes named like the CRM's.
describe('the gate and the level check on a running server', () => {
  let server;
  let port;
  const staff = [{ id: 1, name: 'Owner' }, { id: 3, name: 'Desk' }];
  const call = (method, path, { body, cookie, headers = {} } = {}) => new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : null;
    const req = http.request({ host: '127.0.0.1', port, method, path, headers: { host: `127.0.0.1:${port}`, ...(data ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } : {}), ...(cookie ? { cookie } : {}), ...headers } }, (res) => {
      let text = '';
      res.on('data', (d) => { text += d; });
      res.on('end', () => resolve({ status: res.statusCode, text, cookie: (res.headers['set-cookie'] || [''])[0].split(';')[0], acao: res.headers['access-control-allow-origin'], headers: res.headers }));
    });
    req.on('error', reject);
    req.end(data);
  });

  beforeAll(async () => {
    const app = express();
    app.use(express.json());
    installAccess(app, new Database(':memory:'), () => staff);
    const ok = (req, res) => res.status(req.method === 'GET' ? 200 : 201).json({ ok: true });
    app.get('/api/clients', ok);
    app.post('/api/clients', ok);
    app.get('/api/financial', ok);
    app.post(['/api/staff', '/api/professionals'], ok);
    app.patch('/api/staff/:id', ok);
    app.post('/api/admin/start-empty', ok);
    app.get('/api/clients/:id/profile', ok);
    app.delete('/api/clients/:id', ok);
    app.get('/api/staff/commissions', ok);
    app.get('/api/financials/margin-calculator', ok);
    app.get('/api/accounting/export/sage', ok);
    app.get('/api/app-data', (req, res) => res.json({ money: req.may('finance') }));   // shows the expenses only with Money
    app.put('/api/app-data/:key', ok);
    app.get('/api/something-new', ok);            // a route someone adds and forgets to put in the table
    app.post('/api/something-new', ok);
    app.get('/', (req, res) => res.send('the CRM'));
    await new Promise((r) => { server = app.listen(0, '127.0.0.1', r); });
    port = server.address().port;
  });
  afterAll(() => server.close());

  it('another website\'s page may not send anything (1.1.2); the CRM\'s own page and a plain link may', async () => {
    const cross = { 'sec-fetch-site': 'cross-site' };
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) expect((await call(method, '/api/staff/1', { headers: cross })).text).toContain('another website');
    expect((await call('GET', '/', { headers: cross })).text).not.toContain('another website');
    expect((await call('POST', '/api/clients', { headers: { 'sec-fetch-site': 'same-origin' } })).text).not.toContain('another website');
  });

  it('first start: only the CRM computer may go on without a password, and not for another website', async () => {
    expect((await call('GET', '/api/clients')).status).toBe(401);
    expect((await call('POST', '/api/access/skip', { headers: { host: 'attacker.example' } })).status).toBe(401);
    expect((await call('POST', '/api/access/skip', { headers: { origin: 'https://evil.example' } })).status).toBe(401);
    expect((await call('GET', '/', { headers: { 'x-forwarded-for': '203.0.113.9' } })).text).toContain('id="setup-skip" style="display:none"');
    expect((await call('GET', '/')).text).not.toContain('id="setup-skip" style="display:none"');
    expect((await call('POST', '/api/access/skip')).status).toBe(200);
  });

  it('no password: open on the CRM computer, closed to every other way in', async () => {
    const mine = await call('GET', '/api/clients');
    expect(mine.status).toBe(200);
    expect(mine.acao).toBeUndefined();   // no "any website may read this" header
    expect((await call('GET', '/api/clients', { headers: { origin: `http://127.0.0.1:${port}` } })).status).toBe(200);   // the CRM's own page
    expect((await call('GET', '/api/clients', { headers: { host: 'attacker.example' } })).status).toBe(401);
    expect((await call('POST', '/api/admin/start-empty', { headers: { origin: 'https://evil.example' } })).status).toBe(401);
    expect((await call('POST', '/api/admin/start-empty', { headers: { origin: 'null' } })).status).toBe(401);
    expect((await call('GET', '/api/clients', { headers: { 'x-forwarded-for': '203.0.113.9' } })).status).toBe(401);
    expect((await call('POST', '/api/access/password', { body: { next: 'taken-over-1' }, headers: { host: 'attacker.example' } })).status).toBe(401);
    const page = await call('GET', '/', { headers: { host: '192.168.1.5:3000' } });
    expect(page.status).toBe(401);
    expect(page.text).toContain('This studio has no password yet');
  });

  let admin, desk, kiosk;
  it('with logins: a limited login and a kiosk tablet stay limited, however the address is written', async () => {
    admin = (await call('POST', '/api/access/password', { body: { next: 'studio-pass-1' } })).cookie;
    expect(admin).toMatch(/^studio_session=/);
    // not signed in: the sign-in answers, nothing else does (also not the routes under /api/access)
    expect((await call('GET', '/api/clients')).status).toBe(401);
    expect((await call('POST', '/api/access/staff-login', { body: { staff_id: 3, level: 'admin', password: 'intruder-1' } })).status).toBe(401);
    expect((await call('POST', '/API/access/staff-login', { body: { staff_id: 3, level: 'admin', password: 'intruder-1' } })).status).toBe(401);
    expect(JSON.parse((await call('GET', '/api/access')).text)).toEqual({ passwordSet: true, signedIn: false, chosen: true, staffLogins: false, kioskPasswordSet: false });

    expect((await call('POST', '/api/access/staff-login', { cookie: admin, body: { staff_id: 3, level: 'front_desk', password: 'front-desk-1' } })).status).toBe(200);
    expect((await call('POST', '/api/access/kiosk-password', { cookie: admin, body: { password: 'kiosk-1' } })).status).toBe(200);
    desk = (await call('POST', '/api/access/login', { body: { staff_id: 3, password: 'front-desk-1' } })).cookie;
    kiosk = (await call('POST', '/api/kiosk/login', { body: { password: 'kiosk-1', name: 'Stand' } })).cookie;

    expect((await call('GET', '/api/clients', { cookie: desk })).status).toBe(200);
    expect((await call('POST', '/api/clients', { cookie: desk, body: {} })).status).toBe(201);
    for (const [method, path] of [['GET', '/api/financial'], ['GET', '/API/financial'], ['GET', '/Api/Financial/'], ['POST', '/api/staff'], ['POST', '/api/staff/'], ['POST', '/API/professionals'],
      ['PATCH', '/api/staff/3'], ['PATCH', '/api/staff/3abc'], ['POST', '/API/admin/start-empty'], ['POST', '/API/access/staff-login'], ['POST', '/api/access/staff-login/']]) {
      expect((await call(method, path, { cookie: desk, body: { staff_id: 3, level: 'admin' } })).status, `Front desk ${method} ${path}`).toBe(403);
    }
    for (const [method, path] of [['POST', '/api/clients'], ['POST', '/API/clients'], ['POST', '/API/access/staff-login'], ['POST', '/API/admin/start-empty'], ['GET', '/api/clients']]) {
      expect((await call(method, path, { cookie: kiosk, body: { staff_id: 1, level: 'admin', password: 'kiosk-owned-1' } })).status, `Kiosk ${method} ${path}`).toBe(403);
    }
    // the Front desk login is still a Front desk login
    expect(JSON.parse((await call('GET', '/api/access', { cookie: desk })).text).level).toBe('front_desk');
  });

  it('Front desk reads clients with their medical answers, never the money reports, however the address is written', async () => {
    for (const path of ['/api/clients/4/profile', '/API/Clients/4/Profile/', '/api/clients/']) expect((await call('GET', path, { cookie: desk })).status, `Front desk GET ${path}`).toBe(200);
    for (const path of ['/api/staff/commissions', '/API/staff/commissions/', '/api/financials/margin-calculator', '/Api/Financials/Margin-Calculator',
      '/api/accounting/export/sage', '/API/ACCOUNTING/EXPORT/SAGE/']) expect((await call('GET', path, { cookie: desk })).status, `Front desk GET ${path}`).toBe(403);
    expect((await call('GET', '/api/staff/commissions', { cookie: admin })).status).toBe(200);
  });

  it("the tools' saved records: the Tax Deduction Tracker's expenses only with the Money permission (1.0.58)", async () => {
    expect(JSON.parse((await call('GET', '/api/app-data', { cookie: desk })).text).money).toBe(false);
    expect(JSON.parse((await call('GET', '/api/app-data', { cookie: admin })).text).money).toBe(true);
    expect((await call('PUT', '/api/app-data/poli-tax-tracker', { cookie: desk, body: { value: '[]' } })).status).toBe(403);
    expect((await call('PUT', '/api/app-data/poli-sharps-disposal-v2', { cookie: desk, body: { value: '[]' } })).status).toBe(403);   // Compliance (audit 2026-12-20)
    expect((await call('PUT', '/api/app-data/poli-tax-tracker', { cookie: admin, body: { value: '[]' } })).status).toBe(201);
  });

  it('deleting needs the right to delete as well as the area', async () => {
    expect((await call('DELETE', '/api/clients/4', { cookie: desk })).status).toBe(403);
    expect((await call('DELETE', '/API/clients/4/', { cookie: desk })).status).toBe(403);
    expect((await call('DELETE', '/api/clients/4', { cookie: admin })).status).toBe(201);   // the stand-in route answers 201 to a change
  });

  it('a route nobody put in the table is refused to everyone but an administrator', async () => {
    for (const [method, path] of [['GET', '/api/something-new'], ['GET', '/API/Something-New/'], ['POST', '/api/something-new']]) {
      expect((await call(method, path, { cookie: desk, body: {} })).status, `Front desk ${method} ${path}`).toBe(403);
      expect((await call(method, path, { cookie: kiosk, body: {} })).status, `Kiosk ${method} ${path}`).toBe(403);
    }
    expect((await call('GET', '/api/something-new', { cookie: admin })).status).toBe(200);
    expect((await call('POST', '/api/something-new', { cookie: admin, body: {} })).status).toBe(201);
  });

  it('every answer carries the security headers: pages, sign-in page, data', async () => {
    for (const r of [await call('GET', '/', { cookie: admin }), await call('GET', '/'), await call('GET', '/api/clients', { cookie: admin }), await call('GET', '/api/financial', { cookie: desk })]) {
      expect(r.headers['x-content-type-options']).toBe('nosniff');
      expect(r.headers['x-frame-options']).toBe('SAMEORIGIN');
      expect(r.headers['referrer-policy']).toBe('same-origin');
      expect(r.headers['content-security-policy']).toContain("frame-ancestors 'self'");
      expect(r.headers['content-security-policy']).toContain("object-src 'none'");
      expect(r.headers['content-security-policy']).toContain("base-uri 'self'");
      // no font and no connection from outside the CRM computer (1.0.58: the form builder's Google font)
      expect(r.headers['content-security-policy']).toContain("font-src 'self' data:");
      expect(r.headers['content-security-policy']).toContain("connect-src 'self' data: blob:");
      expect(r.headers['x-powered-by']).toBeUndefined();
    }
  });

  // last: it locks this test's address
  it('wrong passwords lock that login, even with the right password afterwards', async () => {
    for (let i = 0; i < 5; i++) expect((await call('POST', '/api/access/login', { body: { staff_id: 3, password: 'guess-' + i } })).status).toBe(401);
    expect((await call('POST', '/api/access/login', { body: { staff_id: 3, password: 'front-desk-1' } })).status).toBe(429);
    expect((await call('POST', '/API/access/login/', { body: { staff_id: 3, password: 'front-desk-1' } })).status).toBe(429);
  });
});
