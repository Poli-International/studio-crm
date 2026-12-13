import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { lotsFromItems, recallOf } from '../src/lots.js';
import { needOf } from '../src/access.js';

// Lots and the visit (1.0.61): lots received into stock, lots used on a visit (out of stock), the recall list.
describe('lots, by themselves', () => {
  it("once: the lot each item names becomes its first lot; no lot, the placeholder or one already there makes none", () => {
    const items = [{ id: 1, lot_number: 'L-1', exp_date: '2027-01-01', quantity: 5 }, { id: 2, lot_number: '' }, { id: 3, lot_number: 'LOT-UNASSIGNED' }];
    const lots = [];
    expect(lotsFromItems(items, lots)).toBe(1);
    expect(lots[0]).toMatchObject({ item_id: 1, lot_number: 'L-1', exp_date: '2027-01-01', quantity: 5 });
    expect(lotsFromItems(items, lots)).toBe(0);
  });
  it('the recall: every visit with that lot, oldest first, with the way to reach the client', () => {
    const appointments = [
      { id: 2, client_id: 1, datetime: '2027-02-01T10:00:00Z', used: [{ lot_id: 7, qty: 1 }] },
      { id: 1, client_id: 2, datetime: '2027-01-01T10:00:00Z', used: [{ lot_id: 7, qty: 2 }, { lot_id: 8, qty: 1 }] },
      { id: 3, client_id: 1, datetime: '2027-03-01T10:00:00Z', used: [{ lot_id: 8, qty: 1 }] },
    ];
    const clientOf = (a) => ({ 1: { name: 'Ann', phone: '1' }, 2: { name: 'Bob', email: 'b@example.com' } })[a.client_id];
    expect(recallOf({ id: 7 }, { appointments, clientOf }).map((v) => [v.client_name, v.qty, v.phone, v.email])).toEqual([['Bob', 2, '', 'b@example.com'], ['Ann', 1, '1', '']]);
  });
  it('who may do what', () => {
    expect(needOf('GET', '/api/stock/lots')).toEqual(['any']);
    expect(needOf('POST', '/api/stock/lots')).toEqual(['stock']);
    expect(needOf('POST', '/api/appointments/:id/used')).toEqual(['clients']);
    expect(needOf('GET', '/api/stock/lots/:id/recall')).toEqual(['any']);
  });
});

const PORT = 3483;
const base = `http://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let dir, proc;
const start = async () => {
  proc = spawn(process.execPath, ['server.js'], { cwd: path.resolve(__dirname, '..'), stdio: 'ignore',
    env: { ...process.env, PORT: String(PORT), HTTPS_PORT: '0', STUDIO_CRM_TRIAL: '', STUDIO_CRM_OPEN: '', STUDIO_CRM_UPDATE_FEED: 'http://127.0.0.1:9/no-feed',
      SQLITE_DB_PATH: path.join(dir, 'studio.sqlite'), STUDIO_CRM_STORAGE: path.join(dir, 'storage') } });
  for (let i = 0; !(await fetch(base).then(() => true, () => false)); i++) { if (i > 80) throw new Error('The CRM did not start'); await sleep(300); }
  await call('POST', '/api/access/skip');
};
const stop = async () => { proc.kill('SIGTERM'); await new Promise((r) => proc.on('exit', r)); await sleep(300); };
const call = async (method, p, body) => {
  const res = await fetch(base + p, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  let json = null;
  try { json = await res.json(); } catch (e) { /* not JSON */ }
  return { status: res.status, body: json };
};
beforeAll(async () => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'crm-lots-')); await start(); }, 60000);
afterAll(async () => { if (proc) await stop(); try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { /* Windows */ } });

describe('on the running CRM', () => {
  let item, lot, appt, client;
  it('the sample stock items have their lots from the first start', async () => {
    const lots = (await call('GET', '/api/stock/lots')).body;
    const items = (await call('GET', '/api/inventory')).body;
    expect(lots.length).toBeGreaterThan(0);
    for (const l of lots) expect(items.find((i) => i.id === l.item_id).lot_number).toBe(l.lot_number);
  });

  it('a lot received goes into stock and becomes the item\'s lot; the same lot number again adds to it', async () => {
    item = (await call('GET', '/api/inventory')).body[0];
    expect((await call('POST', '/api/stock/lots', { item_id: item.id, lot_number: '' })).status).toBe(400);
    expect((await call('POST', '/api/stock/lots', { item_id: 99999, lot_number: 'X' })).status).toBe(400);
    const r = await call('POST', '/api/stock/lots', { item_id: item.id, lot_number: 'NEW-LOT-1', exp_date: '2028-06-30', quantity: 20 });
    expect(r.status).toBe(201);
    lot = r.body;
    const after = (await call('GET', '/api/inventory')).body.find((i) => i.id === item.id);
    expect(after.quantity).toBe(item.quantity + 20);
    expect([after.lot_number, after.exp_date]).toEqual(['NEW-LOT-1', '2028-06-30']);
    await call('POST', '/api/stock/lots', { item_id: item.id, lot_number: 'NEW-LOT-1', quantity: 5 });
    const lots = (await call('GET', '/api/stock/lots')).body.filter((l) => l.lot_number === 'NEW-LOT-1');
    expect(lots.map((l) => l.quantity)).toEqual([25]);
    item = (await call('GET', '/api/inventory')).body.find((i) => i.id === item.id);
  });

  it('a lot used on a visit: out of stock, on the visit, in the materials report; Remove puts it back', async () => {
    client = (await call('POST', '/api/clients', { name: 'Recall Person', phone: '+66 81 999 0000' })).body;
    const staffId = (await call('GET', '/api/staff')).body[0].id;
    appt = (await call('POST', '/api/appointments', { client_id: client.id, staff_id: staffId, datetime: '2027-05-01T10:00:00.000Z', duration_minutes: 60, service_type: 'Tattoo', force: true })).body;
    expect((await call('POST', `/api/appointments/${appt.id}/used`, { lot_id: lot.id, qty: 0 })).status).toBe(400);
    const r = await call('POST', `/api/appointments/${appt.id}/used`, { lot_id: lot.id, qty: 3 });
    expect(r.status).toBe(201);
    expect(r.body.used[0]).toMatchObject({ item_id: item.id, lot_number: 'NEW-LOT-1', qty: 3 });
    expect(r.body.quantity).toBe(item.quantity - 3);
    const recall = (await call('GET', `/api/stock/lots/${lot.id}/recall`)).body;
    expect(recall.visits.map((v) => [v.client_name, v.phone, v.qty])).toEqual([['Recall Person', '+66 81 999 0000', 3]]);
    expect((await call('GET', '/api/stock/lots')).body.find((l) => l.id === lot.id).visits).toBe(1);
    // a second line, then the first taken back
    await call('POST', `/api/appointments/${appt.id}/used`, { lot_id: lot.id, qty: 1 });
    const back = await call('DELETE', `/api/appointments/${appt.id}/used/0`);
    expect(back.body.used.map((u) => u.qty)).toEqual([1]);
    expect((await call('GET', '/api/inventory')).body.find((i) => i.id === item.id).quantity).toBe(item.quantity - 1);
  });

  it('after a restart everything is still there (stock items and lots are rows of their tables)', async () => {
    await sleep(800);
    await stop();
    await start();
    const lots = (await call('GET', '/api/stock/lots')).body;
    expect(lots.find((l) => l.id === lot.id)).toMatchObject({ lot_number: 'NEW-LOT-1', quantity: 25, visits: 1 });
    expect((await call('GET', '/api/inventory')).body.find((i) => i.id === item.id).quantity).toBe(item.quantity - 1);
    expect((await call('GET', `/api/stock/lots/${lot.id}/recall`)).body.visits[0].client_name).toBe('Recall Person');
  }, 60000);

  it('Erase this person: the visit stays for the recall, without the name', async () => {
    await call('DELETE', `/api/clients/${client.id}`);
    expect((await call('POST', `/api/clients/${client.id}/erase`, { name: 'Recall Person', keep_forms_until: '2026-01-01' })).status).toBe(200);
    const visits = (await call('GET', `/api/stock/lots/${lot.id}/recall`)).body.visits;
    expect(JSON.stringify(visits)).not.toContain('Recall Person');
    expect(JSON.stringify(visits)).not.toContain('+66 81 999 0000');
  });
});
