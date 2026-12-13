import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { piercingFrom, piercingsOf } from '../src/piercings.js';
import { icsFor } from '../src/calendar-feed.js';
import { monthReport } from '../src/month-report.js';
import { windowOf, nextSettings, DEFAULTS, TEXTS, LANGS, messageFor } from '../src/email.js';
import { scrubRecord } from '../src/erase.js';
import { needOf } from '../src/access.js';

// 1.0.64: the piercing record, the artist's calendar address, the deposit and downsize messages, one person's
// data in one file, the owner's month report.
describe('1.0.64, by themselves', () => {
  it('a piercing needs its placement; the threading is one of four; a lot must exist', () => {
    expect(piercingFrom({}).error).toMatch(/placement/);
    const p = piercingFrom({ placement: ' Helix ', gauge: '16g', threading: 'sideways', downsize_date: '2027-02-01', checkup_date: 'soon', lot_id: 4 },
      { lots: [{ id: 4, lot_number: 'L-4' }] });
    expect(p).toMatchObject({ placement: 'Helix', gauge: '16g', threading: '', downsize_date: '2027-02-01', checkup_date: '', lot_id: 4, lot_number: 'L-4' });
    expect(piercingFrom({ placement: 'Nose', lot_id: 9 }, { lots: [] }).error).toMatch(/lot/);
  });
  it("a client's piercings: newest visit first, with the visit's date and artist", () => {
    const appts = [{ id: 1, client_id: 5, datetime: '2027-01-01T10:00', staff_id: 2, piercings: [{ placement: 'Lobe' }] },
      { id: 2, client_id: 5, datetime: '2027-03-01T10:00', staff_id: 2, piercings: [{ placement: 'Helix' }, { placement: 'Tragus' }] },
      { id: 3, client_id: 6, datetime: '2027-04-01T10:00', piercings: [{ placement: 'Not hers' }] }];
    expect(piercingsOf(5, appts, () => 'Mia').map((p) => [p.placement, p.date, p.artist, p.n])).toEqual([['Helix', '2027-03-01', 'Mia', 0], ['Tragus', '2027-03-01', 'Mia', 1], ['Lobe', '2027-01-01', 'Mia', 0]]);
  });
  it("the calendar feed: this artist's bookings, the client's first name only, nothing cancelled, valid lines", () => {
    const now = Date.parse('2027-01-10T00:00:00Z');
    const appts = [{ id: 1, staff_id: 2, client_id: 1, datetime: '2027-01-12T10:00:00Z', duration_minutes: 90, service_type: 'Helix, with jewellery', status: 'scheduled' },
      { id: 2, staff_id: 2, client_id: 1, datetime: '2027-01-13T10:00:00Z', status: 'cancelled' },
      { id: 3, staff_id: 3, client_id: 1, datetime: '2027-01-14T10:00:00Z' },
      { id: 4, staff_id: 2, client_id: 1, datetime: '2025-01-01T10:00:00Z' }];
    const ics = icsFor({ id: 2, name: 'Mia' }, appts, () => ({ name: 'Ann Smith', medical_notes: 'asthma' }), { studio: 'Ink', now });
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(1);
    expect(ics).toContain('DTSTART:20270112T100000Z');
    expect(ics).toContain('DTEND:20270112T113000Z');
    expect(ics).toContain('SUMMARY:Helix\\, with jewellery: Ann');
    expect(ics).not.toMatch(/Smith|asthma/);
    expect(ics.split('\r\n').every((l) => Buffer.byteLength(l) <= 75)).toBe(true);
  });
  it('the month report: completed payments less refunds, per artist, no-shows, rebooking, top services, stock spend', () => {
    const r = monthReport('2027-02', {
      staff: [{ id: 1, name: 'Mia' }, { id: 2, name: 'Leo' }],
      appointments: [
        { client_id: 1, staff_id: 1, datetime: '2027-02-03T10:00', status: 'completed', service_type: 'Helix' },
        { client_id: 2, staff_id: 1, datetime: '2027-02-04T10:00', status: 'completed', service_type: 'Helix' },
        { client_id: 3, staff_id: 2, datetime: '2027-02-05T10:00', status: 'no-show' },
        { client_id: 4, staff_id: 2, datetime: '2027-02-06T10:00', status: 'cancelled' },
        { client_id: 1, staff_id: 1, datetime: '2027-03-10T10:00', status: 'scheduled' },
        { client_id: 2, staff_id: 1, datetime: '2027-03-11T10:00', status: 'cancelled' },
        { client_id: 9, staff_id: 1, datetime: '2027-01-30T10:00', status: 'completed' }],
      financial: [{ staff_id: 1, amount: 100, status: 'completed', transaction_date: '2027-02-03' }, { staff_id: 1, amount: 30, type: 'refund', status: 'completed', transaction_date: '2027-02-20' },
        { staff_id: 2, amount: 500, status: 'pending', transaction_date: '2027-02-05' }, { staff_id: 1, amount: 50, status: 'completed', transaction_date: '2027-03-01' }],
      purchaseOrders: [{ totalCost: 40, created_at: '2027-02-10' }, { totalCost: 99, created_at: '2027-02-11', status: 'cancelled' }, { totalCost: 7, payment_date: '2027-02-28', created_at: '2027-01-20' }],
    });
    expect(r).toMatchObject({ takings: 70, appointments: 4, completed: 2, no_shows: 1, cancelled: 1, clients_seen: 2, rebooked: 1, rebooking_rate: 50, stock_spend: 47, orders: 2 });
    expect(r.artists[0]).toMatchObject({ artist: 'Mia', takings: 70, appointments: 2, completed: 2 });
    expect(r.top_services).toEqual([{ service: 'Helix', count: 2 }]);
    expect(monthReport('2027-13', {}).error).toBeTruthy();
  });
  it('the deposit request: only with a link, a price and no deposit, up to 2 hours before', () => {
    const s = { ...DEFAULTS, deposit: { on: true, link: 'https://pay.example/x' } };
    const a = { datetime: '2027-02-10T10:00:00Z', status: 'scheduled', estimated_price: 200 };
    const [from, to] = windowOf('deposit', a, s);
    expect(to - from).toBe(30 * 864e5 - 2 * 3600e3);
    expect(windowOf('deposit', { ...a, deposit_paid: 50 }, s)).toBeNull();
    expect(windowOf('deposit', { ...a, estimated_price: 0 }, s)).toBeNull();
    expect(windowOf('deposit', a, { ...s, deposit: { on: true, link: '' } })).toBeNull();
    expect(nextSettings({}, { deposit: { on: true, link: 'javascript:alert(1)' } }, os.tmpdir()).error).toMatch(/https/);
  });
  it('the downsize reminder: from some days before the earliest downsize date', () => {
    const s = { ...DEFAULTS, downsize: { on: true, days: 2 } };
    const a = { datetime: '2027-01-01T10:00:00Z', status: 'completed', piercings: [{ downsize_date: '2027-02-20' }, { downsize_date: '2027-02-10' }] };
    const [from] = windowOf('downsize', a, s);
    expect(new Date(from + 2 * 864e5).toISOString().slice(0, 10)).toBe('2027-02-10');
    expect(windowOf('downsize', { ...a, piercings: [] }, s)).toBeNull();
    expect(nextSettings({}, { downsize: { on: true, days: 99 } }, os.tmpdir()).settings.downsize.days).toBe(30);
  });
  it('both messages exist in all 8 languages and fill in the link and the date', () => {
    for (const l of LANGS) for (const k of ['deposit', 'downsize']) expect(TEXTS[l][k]).toHaveLength(2);
    const ctx = { lang: 'fr', studio: 'Ink', link: 'https://pay.example/x', sheetFor: () => null };
    const m = messageFor({ kind: 'deposit', appointment: { datetime: '2027-02-10T10:00:00Z' }, client: { name: 'Ann Smith' } }, ctx);
    expect(m.body).toContain('https://pay.example/x');
    expect(m.body).not.toMatch(/\{\w+\}/);
    const d = messageFor({ kind: 'downsize', appointment: { datetime: '2027-01-01T10:00:00Z', piercings: [{ downsize_date: '2027-02-10' }] }, client: { name: 'Ann' } }, ctx);
    expect(d.body).toMatch(/10/);
    expect(d.body).not.toMatch(/\{\w+\}/);
  });
  it("erasing a client: a kept visit's piercings lose the placement and notes, keep the lot", () => {
    const v = scrubRecord({ id: 1, client_name: 'Ann', piercings: [{ placement: 'Nipple', notes: 'Ann is nervous', lot_id: 4, lot_number: 'L-4', material: 'Titanium' }] });
    expect(v.piercings[0]).toEqual({ lot_id: 4, lot_number: 'L-4', material: 'Titanium' });
  });
  it('who may do what', () => {
    expect(needOf('POST', '/api/appointments/:id/piercings')).toEqual(['clients']);
    expect(needOf('GET', '/api/clients/:id/piercings')).toEqual(needOf('GET', '/api/clients/:id'));   // as reading the client
    expect(needOf('DELETE', '/api/appointments/:id/piercings/:n')).toEqual(['clients', 'delete']);
    expect(needOf('GET', '/api/reports/month')).toEqual(['finance']);
    expect(needOf('POST', '/api/staff/:id/calendar-address')).toEqual(['admin']);
    expect(needOf('GET', '/api/clients/:id/export')).toEqual(['admin']);
  });
});

const PORT = 3484;
const base = `http://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let dir, proc;
const call = async (method, p, body) => {
  const res = await fetch(base + p, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch (e) { /* not JSON */ }
  return { status: res.status, body: json, text, type: res.headers.get('content-type') || '', disposition: res.headers.get('content-disposition') || '' };
};
const start = async () => {
  proc = spawn(process.execPath, ['server.js'], { cwd: path.resolve(__dirname, '..'), stdio: 'ignore',
    env: { ...process.env, PORT: String(PORT), HTTPS_PORT: '0', STUDIO_CRM_TRIAL: '', STUDIO_CRM_OPEN: '', STUDIO_CRM_UPDATE_FEED: 'http://127.0.0.1:9/no-feed',
      SQLITE_DB_PATH: path.join(dir, 'studio.sqlite'), STUDIO_CRM_STORAGE: path.join(dir, 'storage') } });
  for (let i = 0; !(await fetch(base).then(() => true, () => false)); i++) { if (i > 80) throw new Error('The CRM did not start'); await sleep(300); }
  await call('POST', '/api/access/skip');
};
const stop = async () => { proc.kill('SIGTERM'); await new Promise((r) => proc.on('exit', r)); await sleep(300); };
beforeAll(async () => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'crm-1064-')); await start(); }, 60000);
afterAll(async () => { if (proc) await stop(); try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { /* Windows */ } });

describe('1.0.64 on the running CRM', () => {
  let appt, person, feed;
  it('a piercing recorded on a visit shows on the client', async () => {
    appt = (await call('GET', '/api/appointments')).body[0];
    expect((await call('POST', `/api/appointments/${appt.id}/piercings`, { material: 'Titanium' })).status).toBe(400);
    const r = await call('POST', `/api/appointments/${appt.id}/piercings`, { placement: 'Helix', material: 'Titanium', gauge: '16g', downsize_date: '2099-01-01' });
    expect(r.status).toBe(201);
    expect((await call('GET', `/api/clients/${appt.client_id}/piercings`)).body[0]).toMatchObject({ placement: 'Helix', appointment_id: appt.id });
  });
  it("an artist's calendar address: the feed answers without signing in; a new address stops the old one", async () => {
    person = (await call('GET', '/api/staff')).body[0];
    expect(person.calendar_token).toBeUndefined();
    const first = (await call('POST', `/api/staff/${person.id}/calendar-address`)).body.path;
    expect(first).toMatch(/^\/calendar\/[a-f0-9]{40}\.ics$/);
    expect((await call('GET', '/api/staff')).body[0]).toMatchObject({ calendar: true });
    expect(JSON.stringify((await call('GET', '/api/staff')).body)).not.toContain(first.slice(10, 50));
    expect((await call('PATCH', `/api/staff/${person.id}`, { calendar_token: 'a'.repeat(40) })).status).toBe(200);
    const r = await call('GET', first);
    expect(r.status).toBe(200);
    expect(r.type).toMatch(/text\/calendar/);
    expect(r.text).toContain('BEGIN:VCALENDAR');
    feed = (await call('POST', `/api/staff/${person.id}/calendar-address`)).body.path;
    expect((await call('GET', first)).status).toBe(404);
    expect((await call('GET', '/calendar/' + 'a'.repeat(40) + '.ics')).status).toBe(404);
    expect((await call('GET', feed)).status).toBe(200);
  });
  it("one person's data in one file", async () => {
    const r = await call('GET', `/api/clients/${appt.client_id}/export`);
    expect(r.status).toBe(200);
    expect(r.disposition).toMatch(/attachment/);
    expect(r.body.client.id).toBe(appt.client_id);
    expect(r.body.piercings[0].placement).toBe('Helix');
    expect(r.body.appointments.some((a) => a.id === appt.id)).toBe(true);
  });
  it('the month report answers, and refuses a month that is not one', async () => {
    const m = new Date().toISOString().slice(0, 7);
    expect((await call('GET', `/api/reports/month?month=${m}`)).body).toMatchObject({ month: m });
    expect((await call('GET', '/api/reports/month?month=soon')).status).toBe(400);
  });
  it('after a restart the piercing and the calendar address are still there', async () => {
    await sleep(800);
    await stop();
    await start();
    expect((await call('GET', `/api/clients/${appt.client_id}/piercings`)).body[0]).toMatchObject({ placement: 'Helix' });
    expect((await call('GET', feed)).status).toBe(200);
    expect((await call('DELETE', `/api/staff/${person.id}/calendar-address`)).body.path).toBeNull();
    expect((await call('GET', feed)).status).toBe(404);
  }, 60000);
});
