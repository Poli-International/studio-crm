import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import { fixIds } from '../src/record-tables.js';

// 1.0.49: clients, appointments and payments are kept one row per record in their own tables (clients,
// appointments, payments), with the fields a question needs as columns. A save writes only the records that
// changed. An older studio has them as one block of JSON each in app_state: the first start moves them, once,
// after a backup of the database as it was.
const root = path.resolve(__dirname, '..');
const PORT = 3480;   // 3477 clean-up, 3478 photo-files, 3479 foundations-1048
const base = `http://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const LISTS = [['clients', 'clients'], ['appointments', 'appointments'], ['financial', 'payments'], ['inventory', 'stock_items'], ['stockLots', 'stock_lots']];

let dir, db, proc;
const start = async () => {
  proc = spawn(process.execPath, ['server.js'], { cwd: root, stdio: 'ignore',
    env: { ...process.env, PORT: String(PORT), HTTPS_PORT: '0', STUDIO_CRM_OPEN: '', STUDIO_CRM_UPDATE_FEED: 'http://127.0.0.1:9/no-feed',
      SQLITE_DB_PATH: db, STUDIO_CRM_STORAGE: path.join(dir, 'storage') } });
  for (let i = 0; ; i++) {
    if (await fetch(base).then(() => true, () => false)) break;
    if (i > 80) throw new Error('The CRM did not start');
    await sleep(500);
  }
  await call('POST', '/api/access/skip');
};
const stop = async () => { proc.kill('SIGTERM'); await new Promise((r) => proc.on('exit', r)); await sleep(300); };
const call = async (method, p, body) => {
  const res = await fetch(base + p, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text();
  try { return { status: res.status, body: JSON.parse(text) }; } catch (e) { return { status: res.status, body: text }; }
};
const open = () => new Database(db);
const lists = async () => ({ clients: [...(await call('GET', '/api/clients')).body, ...(await call('GET', '/api/clients?archived=1')).body], appointments: (await call('GET', '/api/appointments')).body,
  financial: (await call('GET', '/api/financial')).body, inventory: (await call('GET', '/api/inventory')).body, stockLots: (await call('GET', '/api/stock/lots')).body });

beforeAll(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'crm-1049-')); db = path.join(dir, 'studio.sqlite'); });
afterAll(async () => { if (proc && proc.exitCode === null && proc.signalCode === null) await stop(); try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { /* Windows */ } });

describe('fixIds: one row per id', () => {
  it('a record without an id, or with an id an earlier record has, gets the next free one; the others keep theirs', () => {
    const list = [{ id: 3 }, { id: '5' }, { id: 3, name: 'second 3' }, { name: 'no id' }, { id: 0 }, { id: 7 }];
    expect(fixIds(list)).toBe(3);
    expect(list.map((r) => r.id)).toEqual([3, 5, 8, 9, 10, 7]);
    expect(list[2].name).toBe('second 3');
    expect(fixIds(list)).toBe(0);
  });
  it('a long list (100,000 records) does not overflow', () => {
    const list = Array.from({ length: 100000 }, (_, i) => ({ id: i + 1 }));
    list.push({ id: 1 });
    expect(fixIds(list)).toBe(1);
    expect(list[100000].id).toBe(100001);
  });
});

describe('a new studio: records are rows', () => {
  let before, ids;
  it('records saved through the CRM are rows in their tables, with their columns, and not in app_state', async () => {
    await start();
    const c = (await call('POST', '/api/clients', { name: 'Row Client', phone: '555-0199', email: 'row@example.com' })).body;
    const a = (await call('POST', '/api/appointments', { client_id: c.id, client_name: c.name, staff_id: 1, datetime: '2027-03-01T10:00:00.000Z', duration_minutes: 60, service_type: 'Tattoo' })).body;
    const p = (await call('POST', '/api/financial', { client_id: c.id, staff_id: 1, amount: 120, method: 'Card' })).body;
    ids = { c: c.id, a: a.id, p: p.id };
    await sleep(800);
    before = await lists();
    await stop();
    const sq = open();
    expect(sq.prepare('SELECT name, phone, email FROM clients WHERE id = ?').get(ids.c)).toEqual({ name: 'Row Client', phone: '555-0199', email: 'row@example.com' });
    expect(sq.prepare('SELECT client_id, staff_id, datetime, status FROM appointments WHERE id = ?').get(ids.a)).toEqual({ client_id: ids.c, staff_id: 1, datetime: '2027-03-01T10:00:00.000Z', status: 'scheduled' });
    expect(sq.prepare('SELECT client_id, amount, type, status FROM payments WHERE id = ?').get(ids.p)).toEqual({ client_id: ids.c, amount: 120, type: 'payment', status: 'completed' });
    for (const [key, table] of LISTS) {
      expect(sq.prepare('SELECT 1 FROM app_state WHERE key = ?').get(key), `app_state ${key}`).toBeUndefined();
      expect(sq.prepare(`SELECT count(*) n FROM ${table}`).get().n, table).toBe(before[key].length);
    }
    sq.close();
  }, 120000);

  it('after a restart the CRM shows exactly the same records', async () => {
    await start();
    expect(await lists()).toEqual(before);
  }, 120000);

  it('a change rewrites that record only; a removed record leaves its table', async () => {
    const sq = open();
    const other = sq.prepare('SELECT data FROM clients WHERE id != ? LIMIT 1').get(ids.c).data;
    expect((await call('PATCH', `/api/clients/${ids.c}`, { phone: '555-0200' })).status).toBe(200);
    expect((await call('DELETE', `/api/appointments/${ids.a}`)).status).toBe(200);
    await sleep(800);
    expect(sq.prepare('SELECT phone FROM clients WHERE id = ?').get(ids.c).phone).toBe('555-0200');
    expect(sq.prepare('SELECT data FROM clients WHERE id != ? LIMIT 1').get(ids.c).data).toBe(other);
    expect(sq.prepare('SELECT 1 FROM appointments WHERE id = ?').get(ids.a)).toBeUndefined();
    sq.close();
  }, 60000);

  it('a new client sent with an id of its own gets a new id: client 1 is not replaced', async () => {
    const one = (await call('GET', '/api/clients/1')).body;
    const made = (await call('POST', '/api/clients', { id: 1, name: 'Sent With Id 1' })).body;
    expect(made.id).not.toBe(1);
    expect((await call('GET', '/api/clients/1')).body.name).toBe(one.name);
    await stop();
  }, 60000);
});

describe('an older studio: the first start moves its records, after a backup', () => {
  let before;
  it('the records move from app_state into their tables, the same, and a backup of the database as it was is made first', async () => {
    // put this studio back the way 1.0.48 kept it: one JSON block per list in app_state, the old empty tables
    const sq = open();
    before = {};
    for (const [key, table] of LISTS) {
      before[key] = sq.prepare(`SELECT data FROM ${table} ORDER BY id`).all().map((r) => JSON.parse(r.data));
      sq.prepare('INSERT OR REPLACE INTO app_state (key, value, updated_at) VALUES (?, ?, ?)').run(key, JSON.stringify(before[key]), new Date().toISOString());
      sq.exec(`DROP TABLE ${table}`);
    }
    // a record with an id an earlier one already has (both must survive the move)
    const twin = { ...before.financial[0], amount: 777, method: 'Twin' };
    before.financial.push(twin);
    sq.prepare("UPDATE app_state SET value = ? WHERE key = 'financial'").run(JSON.stringify(before.financial));
    sq.exec('CREATE TABLE clients (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, email TEXT, phone TEXT, notes TEXT, status TEXT DEFAULT \'active\', medical_alerts TEXT, allergies TEXT, emergency_contact TEXT, avatar TEXT, created_at TEXT, updated_at TEXT)');
    sq.exec('CREATE TABLE appointments (id INTEGER PRIMARY KEY AUTOINCREMENT, client_id INTEGER, staff_id INTEGER, service_type TEXT, datetime TEXT, duration_minutes INTEGER, status TEXT, notes TEXT, created_at TEXT, updated_at TEXT, deposit_amount REAL, total_price REAL, user_id INTEGER)');
    sq.exec("INSERT INTO appointments (client_id, status) VALUES (99, 'a row nothing ever wrote')");   // never happened, but must not be lost
    sq.close();

    await start();
    const after = (await call('GET', '/api/financial')).body;
    expect(after.filter((f) => f.method === 'Twin')).toHaveLength(1);
    expect(after.find((f) => f.method === 'Twin').id).not.toBe(before.financial[0].id);
    await stop();

    const s2 = open();
    const rows = (table) => s2.prepare(`SELECT data FROM ${table} ORDER BY id`).all().map((r) => JSON.parse(r.data));
    expect(rows('clients')).toEqual(before.clients);
    expect(rows('appointments')).toEqual(before.appointments);
    expect(rows('payments').map(({ id, ...rest }) => rest)).toEqual(before.financial.map(({ id, ...rest }) => rest));
    for (const [key, table] of LISTS) {
      expect(s2.prepare('SELECT 1 FROM app_state WHERE key = ?').get(key), `app_state ${key}`).toBeUndefined();
      expect(s2.prepare(`SELECT count(*) n FROM ${table}`).get().n, table).toBe(before[key].length);
    }
    // the old tables: the empty one is gone, the one with a row is kept aside under another name
    const names = s2.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((r) => r.name);
    expect(names.filter((n) => n.startsWith('unused_clients'))).toEqual([]);
    const aside = names.filter((n) => n.startsWith('unused_appointments_before_1_0_49_'));
    expect(aside).toHaveLength(1);
    expect(s2.prepare(`SELECT status FROM ${aside[0]}`).get().status).toBe('a row nothing ever wrote');
    s2.close();
    const backups = fs.readdirSync(path.join(dir, 'storage', 'backups')).filter((f) => f.startsWith('before-tables_'));
    expect(backups).toHaveLength(1);
    const old = new Database(path.join(dir, 'storage', 'backups', backups[0]), { readonly: true });
    expect(JSON.parse(old.prepare("SELECT value FROM app_state WHERE key = 'clients'").get().value)).toEqual(before.clients);
    old.close();
  }, 180000);

  it('a block left in app_state next to a filled table (an older CRM started on this database) never replaces the table: it is kept aside', async () => {
    const sq = open();
    sq.prepare('INSERT OR REPLACE INTO app_state (key, value, updated_at) VALUES (?, ?, ?)').run('clients', JSON.stringify([{ id: 1, name: 'Sample from an older CRM' }]), new Date().toISOString());
    sq.close();
    await start();
    expect((await call('GET', '/api/clients/1')).body.name).toBe(before.clients.find((c) => c.id === 1).name);
    await stop();
    const s2 = open();
    expect(s2.prepare('SELECT data FROM clients ORDER BY id').all().map((r) => JSON.parse(r.data))).toEqual(before.clients);
    expect(s2.prepare("SELECT 1 FROM app_state WHERE key = 'clients'").get()).toBeUndefined();
    expect(JSON.parse(s2.prepare("SELECT value FROM app_state WHERE key = 'clients_before_tables'").get().value)[0].name).toBe('Sample from an older CRM');
    s2.close();
  }, 120000);
});
