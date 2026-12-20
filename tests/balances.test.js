import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { needOf } from '../src/access.js';

// 1.0.86 (Henry, 2026-12-20): a $50 tattoo, $20 paid, $30 owed until Friday.
const PORT = 3520;
const base = `http://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let dir, proc;
const call = async (method, p, body) => {
  const res = await fetch(base + p, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, body: await res.json().catch(() => null) };
};
beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'crm-bal-'));
  proc = spawn(process.execPath, ['server.js'], { cwd: path.resolve(__dirname, '..'), stdio: 'ignore',
    env: { ...process.env, PORT: String(PORT), HTTPS_PORT: '0', STUDIO_CRM_TRIAL: '', STUDIO_CRM_OPEN: '', STUDIO_CRM_UPDATE_FEED: 'http://127.0.0.1:9/no-feed',
      SQLITE_DB_PATH: path.join(dir, 'studio.sqlite'), STUDIO_CRM_STORAGE: path.join(dir, 'storage') } });
  for (let i = 0; !(await fetch(base).then(() => true, () => false)); i++) { if (i > 80) throw new Error('The CRM did not start'); await sleep(300); }
  await call('POST', '/api/access/skip');
}, 60000);
afterAll(async () => {
  if (proc) { proc.kill('SIGTERM'); await new Promise((r) => proc.on('exit', r)); await sleep(300); }
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { /* Windows */ }
});

describe('balance still owed after a visit', () => {
  it('the desk may read balances; only Money may cancel one', () => {
    expect(needOf('GET', '/api/balances')).toEqual(['any']);
    expect(needOf('POST', '/api/balances/:appointmentId/clear')).toEqual(['finance']);
  });

  it('paid in part, then the rest; a deleted payment; a cancelled debt', async () => {
    const c = (await call('POST', '/api/clients', { name: 'Balance Person', phone: '555-0199' })).body;
    const a = (await call('POST', '/api/appointments', { client_id: c.id, client_name: c.name, datetime: '2026-12-18T10:00:00.000Z', service_type: 'Tattoo', estimated_price: 50 })).body;
    const owed = async () => (await call('GET', `/api/balances?client_id=${c.id}`)).body;
    expect(await owed()).toEqual([]);   // nothing paid against it yet: not judged
    const p1 = (await call('POST', '/api/financial', { client_id: c.id, amount: 20, method: 'Cash', appointment_id: a.id, balance_due: '2026-12-25' })).body;
    expect(await owed()).toMatchObject([{ appointment_id: a.id, owed: 30, due: '2026-12-25' }]);
    expect((await call('POST', '/api/financial', { client_id: c.id, amount: 30, method: 'Card', appointment_id: a.id })).status).toBe(201);
    expect(await owed()).toEqual([]);
    // the first payment deleted: 20 is owed again
    expect((await call('DELETE', `/api/financial/${p1.id}`)).status).toBeLessThan(300);
    expect(await owed()).toMatchObject([{ owed: 20 }]);
    // the studio lets it go
    expect((await call('POST', `/api/balances/${a.id}/clear`)).status).toBe(200);
    expect(await owed()).toEqual([]);
  });
});
