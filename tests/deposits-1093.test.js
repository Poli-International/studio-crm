import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// 1.0.93 (Henry, 2026-12-21): what happens to the deposit of a cancelled or missed appointment.
const PORT = 3594;
const base = `http://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let dir, proc, artist, n = 0;
const call = async (method, p, body) => {
  const res = await fetch(base + p, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, body: await res.json().catch(() => null) };
};
beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'crm-1093-'));
  proc = spawn(process.execPath, ['server.js'], { cwd: path.resolve(__dirname, '..'), stdio: 'ignore',
    env: { ...process.env, PORT: String(PORT), HTTPS_PORT: '0', STUDIO_CRM_TRIAL: '', STUDIO_CRM_OPEN: '', STUDIO_CRM_UPDATE_FEED: 'http://127.0.0.1:9/no-feed',
      SQLITE_DB_PATH: path.join(dir, 'studio.sqlite'), STUDIO_CRM_STORAGE: path.join(dir, 'storage') } });
  for (let i = 0; !(await fetch(base).then(() => true, () => false)); i++) { if (i > 80) throw new Error('The CRM did not start'); await sleep(300); }
  await call('POST', '/api/access/skip');
  artist = (await call('POST', '/api/staff', { name: 'Ninety Three', role: 'artist' })).body;
}, 60000);
afterAll(async () => {
  if (proc) { proc.kill('SIGTERM'); await new Promise((r) => proc.on('exit', r)); await sleep(300); }
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { /* Windows */ }
});

const book = async (datetime, more = {}) => {
  const c = (await call('POST', '/api/clients', { name: 'Visit Person ' + (++n) })).body;
  return (await call('POST', '/api/appointments', { client_id: c.id, staff_id: artist.id, service_type: 'Tattoo', datetime, duration_minutes: 60, estimated_price: 100, ...more })).body;
};
const get = async (id) => (await call('GET', '/api/appointments')).body.find((a) => a.id === id);
const status = (id, s) => call('PATCH', `/api/appointments/${id}/status`, { status: s });

const settle = (id, choice, to) => call('POST', `/api/appointments/${id}/deposit`, { choice, to });
const again = (a, datetime, more = {}) => call('POST', '/api/appointments', { client_id: a.client_id, staff_id: artist.id, service_type: 'Tattoo', datetime, duration_minutes: 60, estimated_price: 100, ...more }).then((r) => r.body);
const ledger = async (clientId) => (await call('GET', '/api/financial')).body.filter((f) => f.client_id === clientId).map((f) => [f.type, f.amount, f.appointment_id]);
let day = 0;
const at = () => new Date(2032, 0, ++day, 10).toISOString();
const missed = async (deposit, more) => { const a = await book(at(), { deposit_paid: deposit, ...more }); await status(a.id, 'no-show'); return a; };

describe('the deposit of a cancelled or missed appointment', () => {
  it('left as a credit, it pays the next booking up to its price; the rest stays; the payments never change', async () => {
    const a = await missed(150);
    expect((await settle(a.id, 'credit')).body).toMatchObject({ deposit_choice: 'credit', deposit_paid: 150 });
    const before = await ledger(a.client_id);
    const plain = await again(a, at());
    expect(plain.deposit_paid).toBe(0);                      // only when it is asked for
    const b = await again(a, at(), { use_credit: true, deposit_paid: 20 });
    expect(b.deposit_paid).toBe(100);                        // 20 paid now + 80 of the credit
    expect((await get(b.id)).to_pay).toBe(0);
    expect(await get(a.id)).toMatchObject({ deposit_paid: 70, deposit_choice: 'credit' });
    expect(await ledger(a.client_id)).toEqual([...before, ['payment', 20, b.id]]);
  });

  it("another client's credit is never used", async () => {
    const a = await missed(50); await settle(a.id, 'credit');
    const other = await book(at(), { use_credit: true });
    expect(other.deposit_paid).toBe(0);
    expect((await get(a.id)).deposit_paid).toBe(50);
  });

  it('moved to another appointment of the same client; what does not fit stays as a credit', async () => {
    const a = await missed(80), b = await again(a, at(), { estimated_price: 60 });
    expect((await settle(a.id, 'move', b.id)).body).toMatchObject({ deposit_paid: 20, deposit_choice: 'credit' });
    expect(await get(b.id)).toMatchObject({ deposit_paid: 60, to_pay: 0 });
    expect((await settle(a.id, 'move', b.id)).status).toBe(400);   // already paid
    const stranger = await book(at());
    expect((await settle(a.id, 'move', stranger.id)).status).toBe(400);
    expect((await settle(a.id, 'move', a.id)).status).toBe(400);
    expect((await ledger(a.client_id))).toEqual([['payment', 80, a.id]]);
  });

  it('refunded: one refund line, nothing left; kept: nothing changes', async () => {
    const a = await missed(40);
    expect((await settle(a.id, 'refund')).body.deposit_paid).toBe(0);
    expect(await ledger(a.client_id)).toEqual([['payment', 40, a.id], ['refund', 40, a.id]]);
    expect((await settle(a.id, 'refund')).status).toBe(400);
    const k = await missed(40);
    expect((await settle(k.id, 'keep')).body).toMatchObject({ deposit_paid: 40, deposit_choice: 'keep' });
    expect(await ledger(k.client_id)).toEqual([['payment', 40, k.id]]);
    expect((await again(k, at(), { use_credit: true })).deposit_paid).toBe(0);   // a kept deposit is not a credit
  });

  it('only once it is cancelled or missed; Undo and a new date make it a deposit again', async () => {
    const a = await book(at(), { deposit_paid: 30 });
    expect((await settle(a.id, 'credit')).status).toBe(400);
    expect((await settle(a.id, 'nonsense')).status).toBe(400);
    await status(a.id, 'cancelled'); await settle(a.id, 'credit');
    await status(a.id, 'scheduled');
    expect((await get(a.id)).deposit_choice).toBeUndefined();
    await status(a.id, 'cancelled');
    expect((await again(a, at(), { use_credit: true })).deposit_paid).toBe(0);
    await settle(a.id, 'credit');
    await call('PATCH', `/api/appointments/${a.id}`, { datetime: at() });
    const back = await get(a.id);
    expect(back).toMatchObject({ status: 'scheduled', deposit_paid: 30, to_pay: 70 });
    expect(back.deposit_choice).toBeUndefined();
  });

  it('an appointment that holds a credit cannot be removed; once used, it can', async () => {
    const a = await missed(30); await settle(a.id, 'credit');
    expect((await call('DELETE', `/api/appointments/${a.id}`)).status).toBe(409);
    await again(a, at(), { use_credit: true });
    expect((await call('DELETE', `/api/appointments/${a.id}`)).status).toBe(200);
  });

  it('its payment deleted in Finance: off the appointment it has moved to since, even twice; a refund deleted puts it back', async () => {
    const a = await missed(50); await settle(a.id, 'credit');
    const b = await again(a, at(), { use_credit: true });
    await status(b.id, 'cancelled'); await settle(b.id, 'credit');
    const c = await again(a, at(), { use_credit: true });
    expect((await get(c.id)).deposit_paid).toBe(50);
    const lines = (await call('GET', '/api/financial')).body.filter((f) => f.client_id === a.client_id);
    expect(lines).toHaveLength(1);
    await call('DELETE', `/api/financial/${lines[0].id}`);
    for (const x of [a, b, c]) expect((await get(x.id)).deposit_paid).toBe(0);
    const r = await missed(25); await settle(r.id, 'refund');
    const refund = (await call('GET', '/api/financial')).body.find((f) => f.type === 'refund' && f.appointment_id === r.id);
    await call('DELETE', `/api/financial/${refund.id}`);
    expect((await get(r.id)).deposit_paid).toBe(25);
  });

  it('takings are the same before and after a credit is left and used', async () => {
    const takings = async () => { const m = new Date().toLocaleDateString('sv').slice(0, 7); return (await call('GET', `/api/reports/month?month=${m}`)).body.takings; };
    const a = await missed(45), was = await takings();
    await settle(a.id, 'credit'); await again(a, at(), { use_credit: true });
    expect(await takings()).toBe(was);
  });
});
