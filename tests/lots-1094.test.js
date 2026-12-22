import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { nextItemId } from '../src/lots.js';
import { needOf } from '../src/access.js';

// 1.0.94 (Henry, 2026-12-22): a lot number typed on a stock item can be chosen on a visit; no follow-up needed.
const PORT = 3596;
const base = `http://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let dir, proc;
const call = async (method, p, body) => {
  const res = await fetch(base + p, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, body: await res.json().catch(() => null) };
};
const start = async () => {
  proc = spawn(process.execPath, ['server.js'], { cwd: path.resolve(__dirname, '..'), stdio: 'ignore',
    env: { ...process.env, PORT: String(PORT), HTTPS_PORT: '0', STUDIO_CRM_TRIAL: '', STUDIO_CRM_OPEN: '', STUDIO_CRM_UPDATE_FEED: 'http://127.0.0.1:9/no-feed',
      SQLITE_DB_PATH: path.join(dir, 'studio.sqlite'), STUDIO_CRM_STORAGE: path.join(dir, 'storage') } });
  for (let i = 0; !(await fetch(base).then(() => true, () => false)); i++) { if (i > 80) throw new Error('The CRM did not start'); await sleep(300); }
};
const stop = async () => { const gone = new Promise((r) => proc.on('exit', r)); proc.kill('SIGTERM'); await gone; await sleep(300); };
beforeAll(async () => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'crm-1094-')); await start(); await call('POST', '/api/access/skip'); }, 60000);
afterAll(async () => { if (proc) await stop(); try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { /* Windows */ } });

const lotsOf = async (id) => (await call('GET', '/api/stock/lots')).body.filter((l) => l.item_id === id).map((l) => [l.lot_number, l.exp_date]);
const add = async (item) => (await call('POST', '/api/inventory', { quantity: 5, ...item })).body;

describe('a lot number typed on a stock item', () => {
  it('is a lot of that item, with / and - in it; the stock does not change', async () => {
    const item = await add({ name: 'Ink A', lot_number: 'AB/12-3', exp_date: '2030-01-31' });
    expect(await lotsOf(item.id)).toEqual([['AB/12-3', '2030-01-31']]);
    expect((await call('GET', '/api/inventory')).body.find((i) => i.id === item.id).quantity).toBe(5);
  });
  it('added or changed later: the new lot is there, the old one stays, an expiry corrected follows, nothing is doubled', async () => {
    const item = await add({ name: 'Ink B' });
    expect(await lotsOf(item.id)).toEqual([]);
    const edit = (b) => call('PATCH', '/api/inventory/' + item.id, b);
    await edit({ lot_number: 'B1', exp_date: '2030-01-01' });
    await edit({ quantity: 9 });
    await edit({ lot_number: 'B1', exp_date: '2030-02-02' });
    expect(await lotsOf(item.id)).toEqual([['B1', '2030-02-02']]);
    await edit({ lot_number: 'B2', exp_date: '2031-01-01' });
    expect((await lotsOf(item.id)).sort()).toEqual([['B1', '2030-02-02'], ['B2', '2031-01-01']]);
  });
  it('a studio saved with the fault is repaired at the next start, and only once', async () => {
    const { default: Database } = await import('better-sqlite3');
    const item = await add({ name: 'Ink C', lot_number: 'C1' });
    await sleep(1200);
    await stop();
    const db = new Database(path.join(dir, 'studio.sqlite'));
    expect(db.prepare("DELETE FROM stock_lots WHERE lot_number = 'C1'").run().changes).toBe(1);   // as 1.0.93 left it
    db.close();
    await start();
    expect(await lotsOf(item.id)).toEqual([['C1', '']]);
    await sleep(1200); await stop(); await start();
    expect(await lotsOf(item.id)).toEqual([['C1', '']]);
  }, 60000);
  it('a new item never gets the lots of a removed one', async () => {
    expect(nextItemId([{ id: 2 }], [{ item_id: 7 }])).toBe(8);
    expect(nextItemId([], [])).toBe(1);
    const gone = await add({ name: 'Ink D', lot_number: 'D1' });
    await call('DELETE', '/api/inventory/' + gone.id);
    expect(await lotsOf((await add({ name: 'Ink E' })).id)).toEqual([]);
  });
});

describe('no follow-up needed', () => {
  it('Today counts the step as done, for that visit only', async () => {
    expect(needOf('POST', '/api/appointments/:id/no-followup')).toEqual(['clients']);
    const client = (await call('POST', '/api/clients', { name: 'No Follow' })).body;
    const now = new Date(); now.setHours(12, 0, 0, 0);
    const a = (await call('POST', '/api/appointments', { client_id: client.id, service_type: 'Tattoo', datetime: now.toISOString(), duration_minutes: 30, force: true })).body;
    const step = async () => (await call('GET', '/api/today')).body.find((t) => t.id === a.id).steps.followup;
    expect(await step()).toBe(false);
    expect((await call('POST', `/api/appointments/${a.id}/no-followup`)).status).toBe(200);
    expect(await step()).toBe(true);
    expect((await call('POST', '/api/appointments/999999/no-followup')).status).toBe(404);
  });
});
