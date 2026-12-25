import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { todayList, unlinkOldAftercare } from '../src/today.js';
import { utcTime } from '../src/studio-day.js';

// 1.0.97 (Henry, 2026-12-24): a number once given is not given again, times are the studio's, a form is used once.
const PORT = 3597;
const base = `http://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let dir, proc;
const call = async (method, p, body) => {
  const res = await fetch(base + p, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, body: await res.json().catch(() => null) };
};
const start = async () => {
  proc = spawn(process.execPath, ['server.js'], { cwd: path.resolve(__dirname, '..'), stdio: 'ignore',
    env: { ...process.env, TZ: 'America/New_York', PORT: String(PORT), HTTPS_PORT: '0', STUDIO_CRM_TRIAL: '', STUDIO_CRM_OPEN: '', STUDIO_CRM_UPDATE_FEED: 'http://127.0.0.1:9/no-feed',
      SQLITE_DB_PATH: path.join(dir, 'studio.sqlite'), STUDIO_CRM_STORAGE: path.join(dir, 'storage') } });
  for (let i = 0; !(await fetch(base).then(() => true, () => false)); i++) { if (i > 80) throw new Error('The CRM did not start'); await sleep(300); }
};
const stop = async () => { const gone = new Promise((r) => proc.on('exit', r)); proc.kill('SIGTERM'); await gone; await sleep(300); };
beforeAll(async () => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'crm-1097-')); await start(); await call('POST', '/api/access/skip'); }, 60000);
afterAll(async () => { if (proc) await stop(); try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { /* Windows */ } });

const at = (day, hh) => new Date(`${day}T${hh}:00:00`).toISOString();

describe('1.0.97', () => {
  it('a new appointment and a new artist never get the number of a deleted one, also after a restart', async () => {
    const client = (await call('POST', '/api/clients', { name: 'Number Client' })).body;
    const id = (client.client || client).id;
    const book = async (h) => (await call('POST', '/api/appointments', { client_id: id, datetime: `2027-03-02T${h}:00`, service_type: 'Tattoo', force: true })).body;
    const a = await book('21');
    const tpl = (await call('GET', '/api/aftercare/templates')).body[0].id;
    expect((await call('POST', `/api/clients/${id}/aftercare`, { template_id: tpl, appointment_id: a.id })).status).toBe(201);
    await call('DELETE', `/api/appointments/${a.id}`);
    const b = await book('19');
    expect(b.id).toBe(a.id + 1);
    await call('DELETE', `/api/appointments/${b.id}`);
    const s = (await call('POST', '/api/staff', { name: 'Gone Artist' })).body;
    await call('DELETE', `/api/staff/${s.id}`);
    // Windows ends a stopped program at once: give the save its time
    await sleep(1500);
    await stop(); await start(); await call('POST', '/api/access/skip');
    expect((await book('18')).id).toBe(b.id + 1);
    expect((await call('POST', '/api/staff', { name: 'New Artist' })).body.id).toBe(s.id + 1);
  }, 90000);

  it('the day of an evening visit is the studio\'s day in the inspector pack and the lots', async () => {
    const client = (await call('POST', '/api/clients', { name: 'Evening Client' })).body;
    const a = (await call('POST', '/api/appointments', { client_id: (client.client || client).id, datetime: '2027-04-05T01:00:00.000Z', force: true })).body;   // 9 pm on the 4th in New York
    const item = (await call('GET', '/api/inventory')).body[0];
    expect((await call('POST', `/api/appointments/${a.id}/used`, { item_id: item.id, qty: 1 })).status).toBeLessThan(300);
    const used = async (from, to) => (await call('GET', `/api/compliance/pack?from=${from}&to=${to}`)).body.lotsUsed;
    expect((await used('2027-04-04', '2027-04-04')).map((u) => u.date)).toEqual(['2027-04-04']);
    expect(await used('2027-04-05', '2027-04-05')).toEqual([]);
  });

  it('SQLite times say they are UTC; other times are left alone', () => {
    expect(utcTime('2026-12-24 07:34:10')).toBe('2026-12-24T07:34:10Z');
    expect(utcTime('2026-12-24T07:34:10.000Z')).toBe('2026-12-24T07:34:10.000Z');
    expect(utcTime('2025-01-10')).toBe('2025-01-10');
    expect(utcTime(null)).toBe(null);
  });

  it('a form counts for one visit; one signed for a cancelled appointment still counts', () => {
    const day = '2026-12-20', c = { id: 1, name: 'Ann' };
    const visit = (id, d, status) => ({ id, client_id: 1, datetime: at(d, '14'), status });
    const form = (appointments, d) => todayList({ appointments, clientOf: () => c, financial: [], day, forms: [{ client_id: 1, signed: true, at: at(d, '10') }] }).find((t) => t.id === 9).steps.form;
    const now = visit(9, day, 'scheduled');
    expect(form([now], '2026-12-10')).toBe(true);                                              // signed ahead
    expect(form([visit(1, '2026-12-10', 'completed'), now], '2026-12-10')).toBe(false);        // used by the visit of the 10th
    expect(form([visit(1, '2026-12-10', 'completed'), now], '2026-12-12')).toBe(true);         // signed since
    expect(form([visit(1, '2026-12-10', 'cancelled'), now], '2026-12-10')).toBe(true);         // that visit never took place
    expect(form([visit(1, day, 'completed'), now], day)).toBe(true);                           // two visits on one day
  });

  it('a payment for one visit does not mark the client\'s other visit that day as paid (1.0.98)', () => {
    const day = '2026-12-20', visit = (id, hh) => ({ id, client_id: 1, datetime: at(day, hh), status: 'scheduled', estimated_price: 180 });
    const paid = (appointment_id) => todayList({ appointments: [visit(1, '09'), visit(2, '14')], clientOf: () => ({ id: 1 }), forms: [], day, financial: [{ client_id: 1, appointment_id, transaction_date: day, type: 'payment' }] }).map((t) => t.steps.paid);
    expect(paid(1)).toEqual([true, false]);
    expect(paid(null)).toEqual([true, true]);   // not linked to a visit: as before
  });

  it('aftercare inherited from a deleted appointment is unlinked, a real one is not', () => {
    const appts = [{ id: 6, client_id: 1, datetime: at('2026-12-24', '19') }, { id: 7, client_id: 1, datetime: at('2026-12-20', '12') }];
    const g = (appointment_id, d, named) => ({ appointment_id, given_at: at(d, '15'), procedure: 'Custom Tattoo, ' + named });
    const c = { id: 1, aftercare_given: [g(6, '2026-12-18', '2026-12-18'), g(6, '2026-12-24', '2026-12-24'), g(7, '2026-12-20', '2026-12-20'), g(7, '2026-12-19', '2026-12-20')] };
    expect(unlinkOldAftercare([c], appts)).toBe(1);
    expect(c.aftercare_given.map((x) => x.appointment_id)).toEqual([null, 6, 7, 7]);
    expect(c.aftercare_given[0].procedure).toBe('Custom Tattoo, 2026-12-18');                  // the record itself is kept
  });
});
