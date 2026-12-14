import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { cleanEnquiry, stageMessage, STAGES } from '../src/enquiries.js';
import { TEXTS, LANGS } from '../src/email.js';
import { needOf } from '../src/access.js';

// 1.0.66: enquiries, from the first message to the booking.
describe('1.0.66, by themselves', () => {
  it('an enquiry needs a name and a way to reach them; nothing else', () => {
    expect(cleanEnquiry({}).error).toMatch(/name/);
    expect(cleanEnquiry({ name: 'Ann' }).error).toMatch(/email or a phone/);
    expect(cleanEnquiry({ name: 'Ann', email: 'not-an-email' }).error).toMatch(/email/);
    expect(cleanEnquiry({ name: ' Ann ', phone: '081 234 5678' }).changes).toMatchObject({ name: 'Ann', phone: '081 234 5678' });
  });
  it('the estimate becomes the quote, until the quote is changed by hand', () => {
    const e = { id: 1, name: 'Ann', phone: '1', stage: 'consultation', estimate: null, quote: null };
    const a = cleanEnquiry({ estimate: '250' }, e).changes;
    expect(a).toMatchObject({ estimate: 250, quote: 250 });
    const b = cleanEnquiry({ estimate: 300 }, { ...e, estimate: 250, quote: 250 }).changes;
    expect(b.quote).toBe(300);
    const c = cleanEnquiry({ estimate: 300 }, { ...e, estimate: 250, quote: 220 }).changes;   // a quote changed by hand stays
    expect(c.quote).toBeUndefined();
    expect(cleanEnquiry({ estimate: -1 }, e).error).toMatch(/amount/);
  });
  it('Booked only through a booking; Lost only with why', () => {
    const e = { id: 1, name: 'Ann', phone: '1', stage: 'deposit' };
    expect(cleanEnquiry({ stage: 'booked' }, e).error).toMatch(/Book the appointment/);
    expect(cleanEnquiry({ stage: 'lost' }, e).error).toMatch(/why/);
    expect(cleanEnquiry({ stage: 'lost', lost_reason: 'Went elsewhere' }, e).changes.stage).toBe('lost');
    expect(cleanEnquiry({ stage: 'maybe' }, e).error).toMatch(/stage/);
  });
  it('a message for every stage but Lost, in the 8 languages, with nothing left unfilled', () => {
    const ctx = { studio: 'Ink', phone: '555', lang: 'en', link: 'https://pay.example/x', money: (n) => '$' + n };
    for (const lang of LANGS) {
      for (const stage of STAGES.filter((s) => s !== 'lost')) {
        const m = stageMessage({ name: 'Ann Smith', email: 'a@b.co', language: lang, stage, wants: 'a rose', quote: 200, deposit: 50, consultation_at: '2027-02-03T10:00:00Z' },
          ctx, stage === 'booked' ? { datetime: '2027-02-10T14:00:00Z' } : null);
        expect(m.subject + m.body, lang + ' ' + stage).not.toMatch(/\{\w+\}/);
        expect(m.to_email).toBe('a@b.co');
      }
      expect(TEXTS[lang].e_your_project).toBeTruthy();
    }
    expect(stageMessage({ name: 'A', stage: 'quote', quote: 200, wants: 'a rose' }, ctx).body).toContain('$200');
    expect(stageMessage({ name: 'A', stage: 'deposit', deposit: 50 }, ctx).body).toContain('https://pay.example/x');
    expect(stageMessage({ name: 'A', stage: 'lost' }, ctx)).toBeNull();
  });
  it('anyone signed in reads the enquiries; the Clients permission changes them', () => {
    expect(needOf('GET', '/api/enquiries')).toEqual(['any']);
    expect(needOf('POST', '/api/enquiries')).toEqual(['clients']);
    expect(needOf('POST', '/api/enquiries/:id/client')).toEqual(['clients']);
    expect(needOf('DELETE', '/api/enquiries/:id')).toEqual(['clients', 'delete']);
  });
});

const PORT = 3485;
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
beforeAll(async () => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'crm-1066-')); await start(); }, 60000);
afterAll(async () => { if (proc) await stop(); try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { /* Windows */ } });

describe('1.0.66 on the running CRM', () => {
  let e, client;
  it('an enquiry goes through its stages; the estimate becomes the quote', async () => {
    expect((await call('POST', '/api/enquiries', { name: 'Zoë Enquiry' })).status).toBe(400);
    const r = await call('POST', '/api/enquiries', { name: 'Zoë Enquiry', email: 'zoe.enquiry@example.com', wants: 'a small rose', stage: 'booked' });
    expect(r.status).toBe(201);
    e = r.body;
    expect(e.stage).toBe('enquiry');   // a new one starts at the start, whatever is sent
    e = (await call('PATCH', `/api/enquiries/${e.id}`, { stage: 'consultation', consultation_at: '2099-02-03T10:00:00Z', estimate: 180 })).body;
    expect(e).toMatchObject({ stage: 'consultation', estimate: 180, quote: 180 });
    e = (await call('PATCH', `/api/enquiries/${e.id}`, { stage: 'deposit', deposit: 50, deposit_paid: 50 })).body;
    expect((await call('PATCH', `/api/enquiries/${e.id}`, { stage: 'booked' })).status).toBe(400);
    const m = await call('POST', `/api/enquiries/${e.id}/message`);
    expect(m.body.compose).toMatchObject({ to_email: 'zoe.enquiry@example.com' });
    expect(m.body.compose.body).toMatch(/50/);
  });
  it('booking it makes them a client (once) and moves it to Booked', async () => {
    const before = (await call('GET', '/api/clients')).body.length;
    client = (await call('POST', `/api/enquiries/${e.id}/client`)).body.client;
    expect(client).toMatchObject({ name: 'Zoë Enquiry', email: 'zoe.enquiry@example.com' });
    expect((await call('POST', `/api/enquiries/${e.id}/client`)).body.client.id).toBe(client.id);
    expect((await call('GET', '/api/clients')).body.length).toBe(before + 1);
    const a = await call('POST', '/api/appointments', { client_id: client.id, datetime: '2099-03-01T10:00:00Z', estimated_price: 180, deposit_paid: 50, enquiry_id: e.id, force: true });
    expect(a.status).toBe(201);
    const now = (await call('GET', '/api/enquiries')).body.find((x) => x.id === e.id);
    expect(now).toMatchObject({ stage: 'booked', client_id: client.id, appointment_id: a.body.id });
  });
  it('an enquiry from someone already on file finds them instead of making a second client', async () => {
    const other = (await call('POST', '/api/enquiries', { name: 'Zoë E.', email: 'ZOE.enquiry@example.com' })).body;
    expect((await call('POST', `/api/enquiries/${other.id}/client`)).body.client.id).toBe(client.id);
    expect((await call('DELETE', `/api/enquiries/${other.id}`)).status).toBe(200);
  });
  it("the person's data file holds their enquiry; erasing them takes it away", async () => {
    expect((await call('GET', `/api/clients/${client.id}/export`)).body.enquiries.map((x) => x.id)).toEqual([e.id]);
    expect((await call('DELETE', `/api/clients/${client.id}`)).status).toBe(200);   // archived first
    const r = await call('POST', `/api/clients/${client.id}/erase`, { name: 'Zoë Enquiry', keep_forms_until: '2099-01-01' });
    expect(r.status).toBe(200);
    expect((await call('GET', '/api/enquiries')).body.find((x) => x.id === e.id)).toBeUndefined();
  });
  it('enquiries are kept across a restart', async () => {
    const kept = (await call('POST', '/api/enquiries', { name: 'Kept', phone: '0812345678' })).body;
    await stop(); await start();
    expect((await call('GET', '/api/enquiries')).body.find((x) => x.id === kept.id)).toMatchObject({ name: 'Kept' });
  }, 60000);
});
