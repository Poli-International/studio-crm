import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import { removeExpiredForms } from '../src/erase.js';
import { needOf } from '../src/access.js';

// "Erase this person's data" (1.0.50), on the real server.js started on a throwaway database with the sample
// studio. A client is given every kind of record, archived, erased; then the database FILE is searched.
const root = path.resolve(__dirname, '..');
const PORT = 3481;
const base = `http://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const PNG1 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const PNG2 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
const NAME = 'Zoë Testperson';
const PNG3 = 'data:image/png;base64,' + Buffer.from('a healing photo of the forearm, day 3').toString('base64');
// written only on records that must go: none may be left anywhere in the database file
const GONE = ['healing-log-zoe-forearm', 'zoe.erase@example.com', '+66 81 999 1234', '1990-04-17', 'private-note-appt', 'private-note-pay', 'Sleeve-session-title', 'Call Zoë Testperson back'];

let proc, dir;
const call = async (method, p, body) => {
  const res = await fetch(base + p, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  let json = null;
  try { json = await res.json(); } catch (e) { /* not JSON */ }
  return { status: res.status, body: json };
};
const day = (offsetDays) => new Date(Date.now() + offsetDays * 864e5).toISOString();
const ymd = (offsetDays) => day(offsetDays).slice(0, 10);
const files = (sub) => { try { return fs.readdirSync(path.join(dir, 'storage', sub)); } catch (e) { return []; } };
const db = () => new Database(path.join(dir, 'studio.sqlite'), { readonly: true, fileMustExist: true });
const FORM = { formName: 'Tattoo consent', schema: { sections: [{ fields: [{ id: 'scan1', type: 'scanner', label: 'Passport' }, { id: 'sig', type: 'signature', label: 'Signature' }] }] },
  responses: { scan1: [{ dataUrl: PNG2 }], sig: PNG1 } };

// a client with a record of every kind; answers what the test needs to find them again
async function fullClient(name, extra = {}) {
  const c = (await call('POST', '/api/clients', { name, ...extra })).body;
  const form = (await call('POST', `/api/clients/${c.id}/consent-forms`, FORM)).body;
  await call('POST', '/api/waivers', { client_id: c.id, client_name: name, medical_disclosures: 'Latex allergy', signature: PNG1 });
  return { id: c.id, formId: form.id, docId: form.docId };
}

beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'crm-erase-'));
  proc = spawn(process.execPath, ['server.js'], { cwd: root, stdio: 'ignore',
    env: { ...process.env, PORT: String(PORT), HTTPS_PORT: '0', STUDIO_CRM_TRIAL: '1', STUDIO_CRM_OPEN: '', STUDIO_CRM_UPDATE_FEED: 'http://127.0.0.1:9/no-feed',
      SQLITE_DB_PATH: path.join(dir, 'studio.sqlite'), STUDIO_CRM_STORAGE: path.join(dir, 'storage') } });
  for (let i = 0; ; i++) {
    if (await fetch(base).then(() => true, () => false)) break;
    if (i > 80) throw new Error('The CRM did not start');
    await sleep(500);
  }
  await call('POST', '/api/access/skip');
}, 90000);
afterAll(() => { if (proc) proc.kill(); try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { /* Windows may still hold the file */ } });

describe('Erase this person\'s data', () => {
  let z, other, totalBefore, pastId, futureId, workPhoto, sharedPhoto, healingPhoto;

  it('a client with every kind of record', async () => {
    other = (await call('POST', '/api/clients', { name: 'Other Person' })).body;
    z = await fullClient(NAME, { email: 'zoe.erase@example.com', phone: '+66 81 999 1234', dob: '1990-04-17', staff_notes: [{ text: 'private-note-client' }] });
    expect(z.id).toBeGreaterThan(other.id);   // the highest number: the next new client gets the same one
    // the same profile photo on two clients (one file), a work photo only theirs
    expect((await call('POST', `/api/clients/${z.id}/photo`, { photo: PNG1 })).status).toBe(200);
    expect((await call('POST', `/api/clients/${other.id}/photo`, { photo: PNG1 })).status).toBe(200);
    expect((await call('POST', `/api/clients/${z.id}/tattoo-work`, { image_url: PNG2, title: 'Sleeve-session-title' })).status).toBe(201);
    expect((await call('POST', `/api/clients/${z.id}/id-check`, { type: 'Passport', last4: '7788', dob: '1990-04-17' })).status).toBe(200);
    const past = await call('POST', '/api/appointments', { client_id: z.id, staff_id: 2, datetime: day(-40), status: 'completed', service_type: 'Tattoo', notes: 'private-note-appt' });
    const future = await call('POST', '/api/appointments', { client_id: z.id, staff_id: 2, datetime: day(40), service_type: 'Tattoo', notes: 'private-note-appt' });
    expect([past.status, future.status]).toEqual([201, 201]);
    pastId = past.body.id; futureId = future.body.id;
    expect((await call('POST', '/api/financial', { client_id: z.id, amount: 123.45, method: 'Cash', notes: 'private-note-pay' })).status).toBe(201);
    expect((await call('POST', '/api/kiosk/send', { clientId: z.id, schema: { sections: [] }, formName: 'Tattoo consent' })).status).toBe(201);
    expect((await call('POST', '/api/messages', { text: 'Call Zoë Testperson back about the sleeve' })).status).toBe(201);
    // the tools' records (1.0.58): a healing log with a photo, a sharps container that names the client
    const healing = [{ id: 'h1', name: `${NAME} forearm`, notes: 'healing-log-zoe-forearm', entries: [{ day: 3, photo: PNG3 }] }, { id: 'h2', name: 'Other Person ear' }];
    const put = await call('PUT', '/api/app-data/poli_healing_pieces_v1', { value: JSON.stringify(healing) });
    expect(put.status).toBe(200);
    expect(put.body.value).toMatch(/"photo":"\/api\/photos\/[a-f0-9]{32}\.png"/);   // the photo is a file now
    healingPhoto = put.body.value.match(/[a-f0-9]{32}\.png/)[0];
    expect(files('photos')).toContain(healingPhoto);
    expect((await call('PUT', '/api/app-data/poli-sharps-disposal-v2', { value: JSON.stringify([{ id: 's1', note: `Needles from ${NAME}'s session` }]) })).status).toBe(200);
    totalBefore = (await call('GET', '/api/financial')).body.reduce((t, p) => t + Number(p.amount || 0), 0);
    await sleep(800);   // saved: the photos are files now
    const profile = (await call('GET', `/api/clients/${z.id}/profile`)).body;
    workPhoto = profile.tattoo_work[0].image_url.split('/').pop();
    sharedPhoto = profile.client.photo.split('/').pop();
    expect(files('photos')).toEqual(expect.arrayContaining([workPhoto, sharedPhoto]));
    expect(files('scans').some((f) => f.includes(`_${z.docId}_`))).toBe(true);
  });

  it('refuses a client who is not archived, a wrong name, a missing date', async () => {
    expect((await call('POST', `/api/clients/${z.id}/erase`, { name: NAME, keep_forms_until: ymd(1000) })).status).toBe(409);
    expect((await call('DELETE', `/api/clients/${z.id}`)).status).toBe(200);
    expect((await call('POST', `/api/clients/${z.id}/erase`, { name: 'Zoe Testperson', keep_forms_until: ymd(1000) })).status).toBe(400);
    expect((await call('POST', `/api/clients/${z.id}/erase`, { name: NAME, keep_forms_until: 'soon' })).status).toBe(400);
    expect((await call('POST', `/api/clients/${z.id}/erase`, { name: NAME })).status).toBe(400);
    expect((await call('GET', `/api/clients/${z.id}`)).status).toBe(200);   // nothing happened
  });

  it('erases: the name typed in any case, the forms kept until a date', async () => {
    const r = await call('POST', `/api/clients/${z.id}/erase`, { name: '  zoë TESTPERSON ', keep_forms_until: ymd(1000) });
    expect(r.status).toBe(200);
    expect((await call('GET', `/api/clients/${z.id}`)).status).toBe(404);
    expect((await call('GET', `/api/clients?archived=1`)).body.some((c) => c.name === NAME)).toBe(false);
  });

  it("the tools' records: their healing log and its photo gone, the sharps record kept without the name", async () => {
    const data = (await call('GET', '/api/app-data')).body;
    expect(JSON.parse(data.poli_healing_pieces_v1).map((p) => p.id)).toEqual(['h2']);
    expect(files('photos')).not.toContain(healingPhoto);
    const sharps = JSON.parse(data['poli-sharps-disposal-v2']);
    expect(sharps).toHaveLength(1);
    expect(sharps[0].note).toBe("Needles from Erased client's session");
  });

  it('photos: theirs removed, one another client still uses kept; scan copies removed', async () => {
    expect(files('photos')).not.toContain(workPhoto);
    expect(files('photos')).toContain(sharedPhoto);
    expect(files('scans').some((f) => f.includes(`_${z.docId}_`) || /Testperson/i.test(f))).toBe(false);
  });

  it('money and the past kept without the name, the future removed', async () => {
    const pays = (await call('GET', '/api/financial')).body;
    expect(pays.reduce((t, p) => t + Number(p.amount || 0), 0)).toBeCloseTo(totalBefore, 2);
    const pay = pays.find((p) => Number(p.amount) === 123.45);
    expect(pay.client_name).toBe('Erased client');
    expect(pay.client_id == null).toBe(true);
    const appts = (await call('GET', '/api/appointments')).body;
    const list = Array.isArray(appts) ? appts : appts.appointments || appts.data || [];
    expect(list.find((a) => a.id === futureId)).toBeUndefined();
    const past = list.find((a) => a.id === pastId);
    expect(past && past.client_name).toBe('Erased client');
    expect(past.client_id == null).toBe(true);
  });

  it('signed forms kept, unlinked, found by their number only', async () => {
    const form = await call('GET', `/api/consent-forms/${z.formId}`);
    expect(form.status).toBe(200);
    expect(form.body.client_id == null).toBe(true);
    expect((await call('GET', '/api/consent-forms')).body.some((f) => f.id === z.formId)).toBe(false);
    const w = (await call('GET', '/api/waivers')).body.find((x) => x.client_name === NAME);
    expect(w.keep_until).toBe(ymd(1000));
    expect(w.client_id == null).toBe(true);
  });

  it('the next new client gets a new number and none of the kept records', async () => {
    const n = (await call('POST', '/api/clients', { name: 'New Person' })).body;
    expect(n.id).toBeGreaterThan(z.id);   // a number is given once (1.0.99)
    const p = (await call('GET', `/api/clients/${n.id}/profile`)).body;
    expect([p.appointments.length, p.waivers.length, p.consent_forms.length, p.scans.length, p.tattoo_work.length, p.stats.totalSpend]).toEqual([0, 0, 0, 0, 0, 0]);
    // and a new client with their name does not get them either
    const same = (await call('POST', '/api/clients', { name: NAME })).body;
    const q = (await call('GET', `/api/clients/${same.id}/profile`)).body;
    expect([q.appointments.length, q.waivers.length, q.stats.totalSpend]).toEqual([0, 0, 0]);
    await call('DELETE', `/api/clients/${same.id}`);
    await call('POST', `/api/clients/${same.id}/erase`, { name: NAME, keep_forms_until: ymd(0) });
  });

  it('the feed: one line without the name; no line names them any more', async () => {
    const logs = JSON.stringify((await call('GET', '/api/activity-logs')).body);
    expect(logs).toContain('Client data erased');
    expect(logs).not.toMatch(/Testperson|7788/i);
    expect(JSON.stringify((await call('GET', '/api/kiosk/devices')).body)).not.toMatch(/Testperson/i);
    expect(JSON.stringify((await call('GET', '/api/messages')).body)).not.toMatch(/Testperson/i);
  });

  it('the database file: nothing of what was removed is left, not even in its free space', async () => {
    await sleep(800);
    const d = db();
    const tables = d.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((t) => t.name);
    for (const t of tables) {
      const rows = JSON.stringify(d.prepare(`SELECT * FROM "${t}"`).all().filter((r) => !(t === 'app_state' && r.key === 'waivers') && !(t === 'documents' && r.entity_type === 'erased_client')));
      for (const s of GONE) expect(rows.includes(s), `${s} in ${t}`).toBe(false);
      if (t !== 'documents') expect(/Testperson/i.test(rows), `the name in ${t}`).toBe(false);
    }
    d.close();
    const raw = ['studio.sqlite', 'studio.sqlite-wal'].map((f) => { try { return fs.readFileSync(path.join(dir, f)).toString('latin1'); } catch (e) { return ''; } }).join('');
    for (const s of GONE) expect(raw.includes(Buffer.from(s).toString('latin1')), `${s} in the file`).toBe(false);
  });

  it('a date of today: the signed forms go now', async () => {
    const a = await fullClient('Ann Today');
    await call('DELETE', `/api/clients/${a.id}`);
    expect((await call('POST', `/api/clients/${a.id}/erase`, { name: 'Ann Today', keep_forms_until: ymd(0) })).status).toBe(200);
    expect((await call('GET', `/api/consent-forms/${a.formId}`)).status).toBe(404);
    expect((await call('GET', '/api/waivers')).body.some((w) => w.client_name === 'Ann Today')).toBe(false);
  });
});

describe('the daily check: kept forms go on their date', () => {
  it('removes the forms and waivers whose date has come, keeps the others', () => {
    const d = new Database(':memory:');
    d.exec('CREATE TABLE documents (id INTEGER PRIMARY KEY, entity_type TEXT, entity_id INTEGER, type TEXT, content TEXT, keep_until TEXT)');
    d.prepare("INSERT INTO documents (entity_type, type, keep_until) VALUES ('erased_client', 'consent_form', ?), ('erased_client', 'consent_form', ?), ('client', 'consent_form', NULL)").run('2026-12-11', '2026-12-13');
    const waivers = [{ id: 1, keep_until: '2026-12-12' }, { id: 2, keep_until: '2026-12-13' }, { id: 3 }];
    expect(removeExpiredForms(d, waivers, '2026-12-12')).toBe(2);
    expect(d.prepare('SELECT keep_until FROM documents ORDER BY id').all().map((r) => r.keep_until)).toEqual(['2026-12-13', null]);
    expect(waivers.map((w) => w.id)).toEqual([2, 3]);
  });
});

describe('who can erase', () => {
  it('administrators only, whatever role a person has', () => {
    expect(needOf('POST', '/api/clients/:id/erase')).toEqual(['admin']);
  });
});
