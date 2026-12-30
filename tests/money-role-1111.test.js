// 1.1.1, Henry's ideas of 2026-12-30: a role without Money and reports does its work and does not see the money of
// finished visits. On the real server.js, signed in as Front desk. And the page's version is the program's.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { withoutMoney } from '../src/bookings.js';

const root = path.resolve(__dirname, '..');
const PORT = 3508;
let proc, dir, admin, desk;
const call = (cookie, method, p, body) => new Promise((resolve, reject) => {
  const data = body ? JSON.stringify(body) : null;
  const req = http.request({ host: '127.0.0.1', port: PORT, method, path: p, headers: { ...(data ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } : {}), ...(cookie ? { cookie } : {}) } }, (res) => {
    let t = '';
    res.on('data', (d) => { t += d; });
    res.on('end', () => { let j = null; try { j = JSON.parse(t); } catch (e) { /* a page */ } resolve({ status: res.statusCode, body: j, cookie: (res.headers['set-cookie'] || [''])[0].split(';')[0] }); });
  });
  req.on('error', reject);
  req.end(data);
});
const day = (n) => new Date(Date.now() + n * 864e5).toISOString();
const MONEY = ['estimated_price', 'deposit_paid', 'to_pay'];

beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'crm-1111-'));
  proc = spawn(process.execPath, ['server.js'], { cwd: root, stdio: 'ignore',
    env: { ...process.env, PORT: String(PORT), HTTPS_PORT: '0', STUDIO_CRM_TRIAL: '1', STUDIO_CRM_OPEN: '', STUDIO_CRM_UPDATE_FEED: 'http://127.0.0.1:9/no-feed',
      SQLITE_DB_PATH: path.join(dir, 'studio.sqlite'), STUDIO_CRM_STORAGE: path.join(dir, 'storage') } });
  for (let i = 0; !(await call('', 'GET', '/').then(() => true, () => false)); i++) { if (i > 80) throw new Error('The CRM did not start'); await new Promise((r) => setTimeout(r, 500)); }
  admin = (await call('', 'POST', '/api/access/password', { next: 'studio-pass-1' })).cookie;
  const id = (await call(admin, 'GET', '/api/staff')).body[0].id;
  expect((await call(admin, 'POST', '/api/access/staff-login', { staff_id: id, level: 'front_desk', password: 'desk-pass-123' })).status).toBe(200);
  desk = (await call('', 'POST', '/api/access/login', { staff_id: id, password: 'desk-pass-123' })).cookie;
}, 90000);
afterAll(() => { if (proc) proc.kill(); try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { /* Windows may still hold the file */ } });

describe('without Money and reports', () => {
  let c;
  const book = async (when, extra) => (await call(desk, 'POST', '/api/appointments', { client_id: c.id, client_name: c.name, service_type: 'Tattoo', datetime: when, estimated_price: 200, deposit_paid: 50, force: true, ...extra })).body;
  const seen = async (who, id) => (await call(who, 'GET', '/api/appointments')).body.find((a) => a.id === id);
  beforeAll(async () => { c = (await call(desk, 'POST', '/api/clients', { name: 'Money Person' })).body; });

  it('a coming visit is quoted, changed and finished as before; then its figures are gone, for this role only', async () => {
    const a = await book(day(0));
    expect((await seen(desk, a.id)).to_pay).toBe(150);
    expect((await call(desk, 'PATCH', '/api/appointments/' + a.id, { estimated_price: 220 })).status).toBe(200);
    const done = (await call(desk, 'PATCH', `/api/appointments/${a.id}/status`, { status: 'completed' })).body;
    expect([done.estimated_price, done.to_pay]).toEqual([220, null]);   // the payment window needs them, once (null: no payment is linked to it yet)
    expect((await call(desk, 'PATCH', `/api/appointments/${a.id}/status`, { status: 'completed' })).body.money_hidden).toBe(true);
    const mine = await seen(desk, a.id);
    const inProfile = (await call(desk, 'GET', `/api/clients/${c.id}/profile`)).body;
    for (const x of [mine, inProfile.appointments.find((v) => v.id === a.id)]) { expect(x.money_hidden).toBe(true); for (const f of MONEY) expect(x[f]).toBeUndefined(); }
    expect(inProfile.stats.totalSpend).toBe(null);
    const t = (await call(desk, 'GET', '/api/today')).body.find((v) => v.id === a.id);
    expect([t.price, t.deposit_paid, t.to_pay]).toEqual([0, 0, 170]);   // what is still owed is told: the desk asks for it
    const owner = await seen(admin, a.id);
    expect([owner.estimated_price, owner.deposit_paid, owner.to_pay]).toEqual([220, 50, null]);
    // its notes can be changed, its money not
    expect((await call(desk, 'PATCH', '/api/appointments/' + a.id, { deposit_paid: 0 })).status).toBe(403);
    const note = await call(desk, 'PATCH', '/api/appointments/' + a.id, { notes: 'Healed well' });
    expect([note.status, note.body.notes, note.body.estimated_price]).toEqual([200, 'Healed well', undefined]);
    expect((await seen(admin, a.id)).estimated_price).toBe(220);
    // a slip of today is undone
    expect((await call(desk, 'PATCH', `/api/appointments/${a.id}/status`, { status: 'scheduled' })).body.estimated_price).toBe(220);
  });
  it('a visit completed on an earlier day is not opened again to see its price; an administrator may', async () => {
    const a = await book(day(-3));
    await call(desk, 'PATCH', `/api/appointments/${a.id}/status`, { status: 'completed' });
    expect((await call(desk, 'PATCH', `/api/appointments/${a.id}/status`, { status: 'scheduled' })).status).toBe(403);
    expect((await call(admin, 'PATCH', `/api/appointments/${a.id}/status`, { status: 'scheduled' })).status).toBe(200);
  });
  it('the deposit of a cancelled visit stays in sight until it is settled, and as a credit', () => {
    const a = { status: 'cancelled', estimated_price: 100, deposit_paid: 40 };
    expect(withoutMoney(a)).toEqual({ status: 'cancelled', money_hidden: true, deposit_paid: 40 });
    expect(withoutMoney({ ...a, deposit_choice: 'credit' }).deposit_paid).toBe(40);
    expect(withoutMoney({ ...a, deposit_choice: 'keep' }).deposit_paid).toBeUndefined();
    expect(withoutMoney({ ...a, status: 'completed' }).deposit_paid).toBeUndefined();
  });
  it('the cash count: no takings, only whether the drawer matches', async () => {
    await call(desk, 'POST', '/api/financial', { client_id: c.id, amount: 80, method: 'Cash', type: 'payment' });
    expect((await call(desk, 'GET', '/api/sales')).body.cash).toEqual({ count: null, difference: null });
    const taken = (await call(admin, 'GET', '/api/sales')).body.cash.taken;
    expect(taken).toBeGreaterThanOrEqual(80);
    expect((await call(desk, 'POST', '/api/sales/cash-count', { float: 100, counted: 100 + taken - 5 })).body).toEqual({ counted: 95 + taken, difference: -5 });
    expect((await call(desk, 'GET', '/api/sales')).body.cash).toEqual({ count: { float: 100, counted: 95 + taken }, difference: -5 });
  });
});

it('the page says the version of the program it belongs to', () => {
  const page = fs.readFileSync(path.join(root, 'public', 'index.html'), 'utf8').match(/<meta name="crm-version" content="([^"]+)">/)[1];
  expect(page).toBe(JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version);
});
