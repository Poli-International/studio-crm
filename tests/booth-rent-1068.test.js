import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { nextDue, cleanTerms, chargesDue, standing } from '../src/rent.js';
import { needOf } from '../src/access.js';

// 1.0.68: booth rent and pay terms.
describe('1.0.68, by themselves', () => {
  it('the next rent: a week later, or the same day next month (the 31st becomes the last day)', () => {
    expect(nextDue('2027-01-01', 'week')).toBe('2027-01-08');
    expect(nextDue('2027-12-28', 'week')).toBe('2028-01-04');
    expect(nextDue('2027-01-31', 'month', 31)).toBe('2027-02-28');
    expect(nextDue('2027-02-28', 'month', 31)).toBe('2027-03-31');
    expect(nextDue('2027-12-15', 'month', 15)).toBe('2028-01-15');
  });
  it('terms: a share from 0 to 100, or a rent above 0 every week or month from a date', () => {
    expect(cleanTerms({}).error).toMatch(/commission or booth rent/);
    expect(cleanTerms({ pay_type: 'commission', commission_percent: 120 }).error).toMatch(/0 to 100/);
    expect(cleanTerms({ pay_type: 'commission', commission_percent: '55' }).terms).toMatchObject({ commission_percent: 55, rent_amount: null });
    expect(cleanTerms({ pay_type: 'booth_rent', rent_amount: 0, rent_period: 'week', rent_start: '2027-01-01' }).error).toMatch(/above 0/);
    expect(cleanTerms({ pay_type: 'booth_rent', rent_amount: 200, rent_period: 'day', rent_start: '2027-01-01' }).error).toMatch(/week or every month/);
    expect(cleanTerms({ pay_type: 'booth_rent', rent_amount: 200, rent_period: 'week', rent_start: 'soon' }).error).toMatch(/date/);
  });
  it('charges come due on their dates, after the last one written, with the terms of the day', () => {
    const t = { pay_type: 'booth_rent', rent_amount: 100, rent_period: 'week', rent_start: '2027-01-01' };
    expect(chargesDue(t, null, '2026-12-31')).toEqual([]);
    expect(chargesDue(t, null, '2027-01-15').map((c) => c.on_date)).toEqual(['2027-01-01', '2027-01-08', '2027-01-15']);
    expect(chargesDue({ ...t, rent_amount: 120 }, '2027-01-15', '2027-01-29')).toEqual([{ on_date: '2027-01-22', amount: 120, period: 'week' }, { on_date: '2027-01-29', amount: 120, period: 'week' }]);
    expect(chargesDue({ pay_type: 'commission' }, null, '2027-05-01')).toEqual([]);
  });
  it('payments go to the oldest rent first; what is unpaid from before today is late', () => {
    const rows = [{ id: 1, kind: 'charge', on_date: '2027-01-01', amount: 100 }, { id: 2, kind: 'charge', on_date: '2027-01-08', amount: 100 },
      { id: 3, kind: 'charge', on_date: '2027-01-15', amount: 100 }, { id: 4, kind: 'payment', on_date: '2027-01-02', amount: 150 }];
    expect(standing(rows, '2027-01-15')).toEqual({ charged: 300, paid: 150, balance: 150, late: 50, late_since: '2027-01-08', due_today: 100 });
    expect(standing(rows.concat({ id: 5, kind: 'payment', on_date: '2027-01-15', amount: 200 }), '2027-01-15')).toMatchObject({ balance: -50, late: 0, due_today: 0 });
  });
  it('pay terms and rent are money: Finance only', () => {
    expect(needOf('GET', '/api/rent')).toEqual(['finance']);
    expect(needOf('PUT', '/api/rent/terms/:staffId')).toEqual(['finance']);
    expect(needOf('POST', '/api/rent/:staffId/payments')).toEqual(['finance']);
    expect(needOf('DELETE', '/api/rent/payments/:id')).toEqual(['finance', 'delete']);
  });
});

const PORT = 3487;
const base = `http://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let dir, proc;
const call = async (method, p, body) => {
  const res = await fetch(base + p, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch (e) { /* not JSON */ }
  return { status: res.status, body: json, text };
};
const start = async () => {
  proc = spawn(process.execPath, ['server.js'], { cwd: path.resolve(__dirname, '..'), stdio: 'ignore',
    env: { ...process.env, PORT: String(PORT), HTTPS_PORT: '0', STUDIO_CRM_TRIAL: '', STUDIO_CRM_OPEN: '', STUDIO_CRM_UPDATE_FEED: 'http://127.0.0.1:9/no-feed',
      SQLITE_DB_PATH: path.join(dir, 'studio.sqlite'), STUDIO_CRM_STORAGE: path.join(dir, 'storage') } });
  for (let i = 0; !(await fetch(base).then(() => true, () => false)); i++) { if (i > 80) throw new Error('The CRM did not start'); await sleep(300); }
  await call('POST', '/api/access/skip');
};
const stop = async () => { proc.kill('SIGTERM'); await new Promise((r) => proc.on('exit', r)); await sleep(300); };
beforeAll(async () => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'crm-1068-')); await start(); }, 60000);
afterAll(async () => { if (proc) await stop(); try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { /* Windows */ } });

describe('1.0.68 on the running CRM', () => {
  let renter, artist, today;
  const iso = (d) => d.toISOString().slice(0, 10);
  it('a booth renter: the rents since the start are due; a commission artist keeps a share', async () => {
    const team = (await call('GET', '/api/rent')).body;
    today = team.today;
    [renter, artist] = team.team;
    const start = new Date(today + 'T12:00:00Z'); start.setUTCDate(start.getUTCDate() - 14);
    expect((await call('PUT', `/api/rent/terms/${renter.staff_id}`, { pay_type: 'booth_rent', rent_amount: 0, rent_period: 'week', rent_start: iso(start) })).status).toBe(400);
    const r = (await call('PUT', `/api/rent/terms/${renter.staff_id}`, { pay_type: 'booth_rent', rent_amount: 100, rent_period: 'week', rent_start: iso(start) })).body;
    expect(r).toMatchObject({ charged: 300, paid: 0, balance: 300, late: 200, due_today: 100 });
    expect((await call('PUT', `/api/rent/terms/${artist.staff_id}`, { pay_type: 'commission', commission_percent: 45 })).status).toBe(200);
  });
  it('the commission report: the renter is not in it; the artist has their own share', async () => {
    const rep = (await call('GET', '/api/staff/commissions')).body;
    expect(rep.find((x) => x.staff_id === renter.staff_id)).toBeUndefined();
    expect(rep.find((x) => x.staff_id === artist.staff_id).splitPercent).toBe(45);
  });
  let pay;
  it('a rent payment: off the balance, into the money ledger as studio income, not the artist takings', async () => {
    const r = await call('POST', `/api/rent/${renter.staff_id}/payments`, { amount: 250, method: 'Cash' });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ paid: 250, balance: 50, late: 0, due_today: 50 });
    pay = (await call('GET', '/api/financial')).body.find((f) => f.source === 'booth_rent');
    expect(pay).toMatchObject({ amount: 250, method: 'Cash', staff_id: null, status: 'completed' });
    const st = (await call('GET', `/api/rent/${renter.staff_id}/statement`)).body;
    expect(st.lines.map((l) => l.kind)).toEqual(['charge', 'charge', 'charge', 'payment']);   // by date; today's rent was written before the payment
    expect(st.lines[st.lines.length - 1].balance).toBe(50);
  });
  it('a payment entered by mistake comes out of both ledgers', async () => {
    const st = (await call('GET', `/api/rent/${renter.staff_id}/statement`)).body;
    const line = st.lines.find((l) => l.kind === 'payment');
    expect((await call('DELETE', `/api/rent/payments/${line.id}`)).status).toBe(200);
    expect((await call('GET', '/api/financial')).body.some((f) => f.id === pay.id)).toBe(false);
    expect((await call('GET', '/api/rent')).body.team.find((p) => p.staff_id === renter.staff_id).balance).toBe(300);
  });
  it('terms, rent and payments are kept across a restart, and no rent is written twice', async () => {
    await call('POST', `/api/rent/${renter.staff_id}/payments`, { amount: 100, method: 'Card' });
    await stop(); await start();
    const p = (await call('GET', '/api/rent')).body.team.find((x) => x.staff_id === renter.staff_id);
    expect(p).toMatchObject({ charged: 300, paid: 100, balance: 200 });
    expect((await call('GET', '/api/financial')).body.some((f) => f.source === 'booth_rent' && f.amount === 100)).toBe(true);
  }, 60000);
});
