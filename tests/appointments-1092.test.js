import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { monthReport } from '../src/month-report.js';

// 1.0.92 (Henry, 2026-12-21): no show, cancel, reschedule, undo; and the figures the review found wrong.
const PORT = 3592;
const base = `http://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let dir, proc, artist, n = 0;
const call = async (method, p, body) => {
  const res = await fetch(base + p, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, body: await res.json().catch(() => null) };
};
beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'crm-1092-'));
  proc = spawn(process.execPath, ['server.js'], { cwd: path.resolve(__dirname, '..'), stdio: 'ignore',
    env: { ...process.env, PORT: String(PORT), HTTPS_PORT: '0', STUDIO_CRM_TRIAL: '', STUDIO_CRM_OPEN: '', STUDIO_CRM_UPDATE_FEED: 'http://127.0.0.1:9/no-feed',
      SQLITE_DB_PATH: path.join(dir, 'studio.sqlite'), STUDIO_CRM_STORAGE: path.join(dir, 'storage') } });
  for (let i = 0; !(await fetch(base).then(() => true, () => false)); i++) { if (i > 80) throw new Error('The CRM did not start'); await sleep(300); }
  await call('POST', '/api/access/skip');
  artist = (await call('POST', '/api/staff', { name: 'Ninety Two', role: 'artist' })).body;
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

describe('no show, cancel, reschedule, undo', () => {
  it('a no-show or a cancelled appointment owes nothing; undone, it does again', async () => {
    const a = await book('2031-04-01T10:00:00.000Z', { deposit_paid: 20 });
    await call('POST', '/api/financial', { client_id: a.client_id, amount: 30, method: 'Cash', appointment_id: a.id });
    const owed = async () => (await call('GET', `/api/balances?client_id=${a.client_id}`)).body.map((b) => b.owed);
    expect(await owed()).toEqual([50]);
    for (const s of ['no-show', 'cancelled']) {
      await status(a.id, s);
      expect(await owed(), s).toEqual([]);
      expect((await get(a.id)).to_pay, s).toBe(0);
    }
    await status(a.id, 'scheduled');
    expect(await owed()).toEqual([50]);
  });

  it('the Auto Scheduler offers the time of a no-show again', async () => {
    const at = new Date(2031, 3, 2, 10, 0).toISOString();
    const a = await book(at);
    const first = async () => (await call('POST', '/api/appointments/propose-slots', { staff_id: artist.id, date: '2031-04-02', duration_minutes: 60 })).body.artists[0].available_slots[0].time;
    expect(await first()).not.toBe('10:00');
    await status(a.id, 'no-show');
    expect(await first()).toBe('10:00');
  });

  it('a new date: booked again, not arrived, deposit kept; the same date changes nothing', async () => {
    const a = await book('2031-04-03T10:00:00.000Z', { deposit_paid: 40 });
    await call('POST', `/api/appointments/${a.id}/arrived`);
    await status(a.id, 'no-show');
    await call('PATCH', `/api/appointments/${a.id}`, { datetime: '2031-04-03T10:00:00.000Z', notes: 'called' });
    expect(await get(a.id)).toMatchObject({ status: 'no-show', notes: 'called' });
    await call('PATCH', `/api/appointments/${a.id}`, { datetime: '2031-04-10T10:00:00.000Z', deposit_paid: 40 });
    const b = await get(a.id);
    expect(b).toMatchObject({ status: 'scheduled', deposit_paid: 40 });
    expect(b.arrived_at).toBeUndefined();
    expect((await call('GET', '/api/financial')).body.filter((f) => f.appointment_id === a.id)).toHaveLength(1);
  });

  it('a new date lets the reminder go out again', async () => {
    await call('PUT', '/api/email/settings', { reminder: { on: true, hours: 48 } });
    const soon = (h) => new Date(Date.now() + h * 3600e3).toISOString();
    const c = (await call('POST', '/api/clients', { name: 'Reminder Person', phone: '555-0192' })).body;
    const a = (await call('POST', '/api/appointments', { client_id: c.id, datetime: soon(20), service_type: 'Tattoo' })).body;
    expect((await call('POST', '/api/client-messages/done', { appointment_id: a.id, kind: 'reminder' })).status).toBe(200);
    expect((await get(a.id)).sent.reminder).toBeTruthy();
    await call('PATCH', `/api/appointments/${a.id}`, { datetime: soon(30) });
    expect(((await get(a.id)).sent || {}).reminder).toBeUndefined();
  });

  it('a cancelled appointment can be edited when someone else has its time', async () => {
    const a = await book('2031-04-05T10:00:00.000Z');
    await status(a.id, 'cancelled');
    await book('2031-04-05T10:00:00.000Z');
    expect((await call('PATCH', `/api/appointments/${a.id}`, { datetime: '2031-04-05T10:00:00.000Z', deposit_paid: 0 })).status).toBe(200);
    expect((await status(a.id, 'scheduled')).status).toBe(409);
  });
});

describe('figures', () => {
  it('a visit paid in full has nothing to pay; an old one with no linked payment is not judged', async () => {
    const a = await book('2031-04-06T10:00:00.000Z', { deposit_paid: 20 });
    expect((await get(a.id)).to_pay).toBe(80);
    await status(a.id, 'completed');
    expect((await get(a.id)).to_pay).toBe(null);
    await call('POST', '/api/financial', { client_id: a.client_id, amount: 80, method: 'Cash', appointment_id: a.id });
    expect((await get(a.id)).to_pay).toBe(0);
    expect((await call('GET', `/api/clients/${a.client_id}/profile`)).body.appointments[0].to_pay).toBe(0);
  });

  it('a deleted deposit payment is off the appointment', async () => {
    const a = await book('2031-04-07T10:00:00.000Z', { deposit_paid: 40 });
    const line = (await call('GET', '/api/financial')).body.find((f) => f.appointment_id === a.id);
    await call('DELETE', `/api/financial/${line.id}`);
    expect((await get(a.id)).deposit_paid).toBe(0);
  });

  it('a purchase order is saved as shown, with no invented price', async () => {
    await call('POST', '/api/inventory', { name: 'No Price Cartridge', sku: 'NPC', quantity: 0, reorder_point: 5 });
    const { po } = (await call('POST', '/api/inventory/send-po-email', { po_number: 'PO-20310401-1234', items: [{ name: 'No Price Cartridge', sku: 'NPC', qty: 10 }, { name: 'Not in stock', qty: 3 }] })).body;
    expect(po).toMatchObject({ po_number: 'PO-20310401-1234', totalCost: 0, items: [{ name: 'No Price Cartridge', orderQty: 10, estCost: 0 }] });
  });

  it('the Auto Scheduler uses a station the studio has, or none', async () => {
    const names = (await call('GET', '/api/stations')).body.map((s) => s.name);
    const ask = async (id) => (await call('POST', '/api/appointments/propose-slots', { staff_id: id, date: '2031-05-01', duration_minutes: 60 })).body.artists[0].available_slots[0].station;
    expect(await ask(artist.id)).toBe('');
    await call('POST', '/api/stations', { name: 'Room 92', assignedStaff: 'Ninety Two' });
    expect(names).not.toContain('Room 92');
    expect(await ask(artist.id)).toBe('Room 92');
  });

  it('a client list imported twice adds nobody the second time; the same name with another phone is somebody else', async () => {
    const rows = [{ name: 'Import Ninety', email: 'i92@example.com' }, { name: 'Bare Name' }];
    expect((await call('POST', '/api/clients/import-csv', { rows })).body).toMatchObject({ count: 2, skipped: 0 });
    expect((await call('POST', '/api/clients/import-csv', { rows: [...rows, { name: 'Bare Name', phone: '555-0100' }] })).body).toMatchObject({ count: 1, skipped: 2 });
  });

  it("the month report uses the studio's month, not the UTC one", () => {
    const at = new Date(2030, 0, 31, 23, 30).toISOString(), early = new Date(2030, 1, 1, 0, 30).toISOString();
    const r = monthReport('2030-01', { appointments: [{ datetime: at, status: 'completed' }, { datetime: early, status: 'completed' }] });
    expect(r.completed).toBe(1);
  });
});
