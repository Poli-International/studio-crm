import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import express from 'express';
import Database from 'better-sqlite3';
import http from 'node:http';
import { installAccess, visitorAddress } from '../src/access.js';

// The CRM behind a Cloudflare Tunnel (test of 2026-12-12, plan in the vault: "Cloudflare tunnel test plan").
// cloudflared runs on the CRM computer, so every visitor arrives from 127.0.0.1. Three things went wrong:
// one stranger's wrong passwords locked out every phone and the studio PC itself; the sign-in cookie was never
// Secure; the idle lock lived only in the open page, so a phone whose browser was closed stayed signed in.
describe('the visitor behind a tunnel', () => {
  it("Cloudflare's visitor address counts only when the request came from this computer (cloudflared)", () => {
    expect(visitorAddress({ remoteAddress: '127.0.0.1', ip: '127.0.0.1', cfConnectingIp: '203.0.113.7' })).toBe('203.0.113.7');
    expect(visitorAddress({ remoteAddress: '::ffff:127.0.0.1', ip: '::ffff:127.0.0.1', cfConnectingIp: '2001:db8::1' })).toBe('2001:db8::1');
    expect(visitorAddress({ remoteAddress: '192.168.1.20', ip: '192.168.1.20', cfConnectingIp: '203.0.113.7' })).toBe('192.168.1.20');   // a tablet cannot pick its address
    expect(visitorAddress({ remoteAddress: '127.0.0.1', ip: '127.0.0.1' })).toBe('127.0.0.1');
  });
});

describe('a studio reached through a tunnel', () => {
  let server, port;
  const staff = [{ id: 3, name: 'Desk' }, { id: 4, name: 'Artist' }];
  // a visitor through the tunnel: what cloudflared sends (seen at the origin, 2026-12-12)
  const tunnel = (ip) => ({ host: 'crm.example.com', 'cf-connecting-ip': ip, 'x-forwarded-for': ip, 'x-forwarded-host': 'crm.example.com', 'x-forwarded-proto': 'https', 'cf-visitor': '{"scheme":"https"}' });
  const call = (method, path, { body, cookie, headers = {} } = {}) => new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : null;
    const req = http.request({ host: '127.0.0.1', port, method, path, headers: { host: `127.0.0.1:${port}`, ...(data ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } : {}), ...(cookie ? { cookie } : {}), ...headers } }, (res) => {
      let text = '';
      res.on('data', (d) => { text += d; });
      res.on('end', () => resolve({ status: res.statusCode, text, setCookie: (res.headers['set-cookie'] || [''])[0], cookie: (res.headers['set-cookie'] || [''])[0].split(';')[0], headers: res.headers }));
    });
    req.on('error', reject);
    req.end(data);
  });

  let admin;
  beforeAll(async () => {
    const app = express();
    app.use(express.json());
    installAccess(app, new Database(':memory:'), () => staff);
    app.get('/api/clients', (req, res) => res.json([]));
    app.get('/', (req, res) => res.send('the CRM'));
    await new Promise((r) => { server = app.listen(0, '127.0.0.1', r); });
    port = server.address().port;
    admin = (await call('POST', '/api/access/password', { body: { next: 'studio-pass-1' } })).cookie;
    expect((await call('POST', '/api/access/staff-login', { cookie: admin, body: { staff_id: 3, level: 'front_desk', password: 'front-desk-1' } })).status).toBe(200);
    expect((await call('POST', '/api/access/staff-login', { cookie: admin, body: { staff_id: 4, level: 'staff', password: 'artist-pass-1' } })).status).toBe(200);
    expect((await call('POST', '/api/access/kiosk-password', { cookie: admin, body: { password: 'kiosk-pass-1' } })).status).toBe(200);
  });
  afterAll(() => { vi.useRealTimers(); server.close(); });

  it('the sign-in cookie is Secure when the visitor came over https through the tunnel, and only then', async () => {
    const out = await call('POST', '/api/access/login', { body: { staff_id: 3, password: 'front-desk-1' }, headers: tunnel('203.0.113.30') });
    expect(out.setCookie).toMatch(/; Secure/);
    expect(out.setCookie).toMatch(/HttpOnly/);
    const kiosk = await call('POST', '/api/kiosk/login', { body: { password: 'kiosk-pass-1', name: 'Stand' }, headers: tunnel('203.0.113.31') });
    expect(kiosk.setCookie).toMatch(/; Secure/);
    expect((await call('POST', '/api/access/login', { body: { staff_id: 3, password: 'front-desk-1' } })).setCookie).not.toMatch(/Secure/);   // plain http in the studio: a Secure cookie would never come back
  });

  it('data answers are never stored by a cache on the way (Cloudflare "Cache Everything") or the browser', async () => {
    expect((await call('GET', '/api/clients', { cookie: admin, headers: tunnel('203.0.113.40') })).headers['cache-control']).toBe('no-store');
    expect((await call('GET', '/api/clients', { headers: tunnel('203.0.113.40') })).headers['cache-control']).toBe('no-store');   // the refusal too
    expect((await call('GET', '/api/access', { cookie: admin })).headers['cache-control']).toBe('no-store');
  });

  it('the idle lock holds on the server: a device unused for longer is signed out, one in use is not, a kiosk tablet is not', async () => {
    expect((await call('POST', '/api/access/idle', { cookie: admin, body: { minutes: 5 } })).status).toBe(200);
    const phone = (await call('POST', '/api/access/login', { body: { staff_id: 3, password: 'front-desk-1' }, headers: tunnel('203.0.113.50') })).cookie;
    const busy = (await call('POST', '/api/access/login', { body: { staff_id: 4, password: 'artist-pass-1' } })).cookie;
    const kiosk = (await call('POST', '/api/kiosk/login', { body: { password: 'kiosk-pass-1', name: 'Stand' } })).cookie;
    vi.useFakeTimers({ toFake: ['Date'] });
    const t0 = Date.now();
    vi.setSystemTime(t0 + 4 * 60000);
    expect((await call('GET', '/api/clients', { cookie: busy })).status).toBe(200);
    vi.setSystemTime(t0 + 6 * 60000);
    expect((await call('GET', '/api/clients', { cookie: phone, headers: tunnel('203.0.113.50') })).status).toBe(401);
    expect((await call('GET', '/api/clients', { cookie: phone, headers: tunnel('203.0.113.50') })).status).toBe(401);   // and stays out
    expect((await call('GET', '/api/clients', { cookie: busy })).status).toBe(200);   // used 2 minutes ago
    expect((await call('GET', '/api/access', { cookie: kiosk })).text).toContain('"signedIn":true');
    vi.setSystemTime(t0 + 12 * 60000);
    const keep = (await call('GET', '/api/clients', { cookie: admin })).status;   // the administrator was idle too
    vi.useRealTimers();
    expect(keep).toBe(401);
    // idle lock off: nobody is signed out for waiting
    admin = (await call('POST', '/api/access/login', { body: { password: 'studio-pass-1' } })).cookie;
    expect((await call('POST', '/api/access/idle', { cookie: admin, body: { minutes: 0 } })).status).toBe(200);
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.now() + 60 * 60000);
    const still = (await call('GET', '/api/clients', { cookie: admin })).status;
    vi.useRealTimers();
    expect(still).toBe(200);
  });
  // last: the logins it guesses stay locked for half a minute (per login, as designed)
  it("a stranger's wrong passwords lock the stranger, not the staff's phones or the studio PC", async () => {
    for (let i = 0; i < 5; i++) expect((await call('POST', '/api/access/login', { body: { staff_id: 4, password: 'guess-' + i }, headers: tunnel('198.51.100.66') })).status).toBe(401);
    expect((await call('POST', '/api/access/login', { body: { staff_id: 4, password: 'guess-x' }, headers: tunnel('198.51.100.66') })).status).toBe(429);
    expect((await call('POST', '/api/access/login', { body: { staff_id: 3, password: 'guess-y' }, headers: tunnel('198.51.100.66') })).status).toBe(429);   // the stranger, another login
    expect((await call('POST', '/api/access/login', { body: { staff_id: 3, password: 'front-desk-1' }, headers: tunnel('203.0.113.20') })).status).toBe(200);   // a phone on 4G
    expect((await call('POST', '/api/access/login', { body: { staff_id: 3, password: 'front-desk-1' } })).status).toBe(200);   // the studio PC
    for (let i = 0; i < 5; i++) await call('POST', '/api/kiosk/login', { body: { password: 'guess-' + i }, headers: tunnel('198.51.100.67') });
    expect((await call('POST', '/api/access/login', { body: { staff_id: 3, password: 'front-desk-1' }, headers: tunnel('203.0.113.21') })).status).toBe(200);
  });
});
