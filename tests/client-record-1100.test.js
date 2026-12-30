// 1.1.0, Henry's ideas of 2026-12-29: photos edited and hidden, scans hidden, notes marked important, a signed form
// deleted. On the real server.js, and read again after a restart.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { needOf } from '../src/access.js';

const root = path.resolve(__dirname, '..');
const base = 'http://127.0.0.1:3507';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const PNG1 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const PNG2 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
let proc, dir;
const call = async (method, p, body) => {
  const res = await fetch(base + p, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, body: await res.json().catch(() => null) };
};
async function start() {
  proc = spawn(process.execPath, ['server.js'], { cwd: root, stdio: 'ignore',
    env: { ...process.env, PORT: '3507', HTTPS_PORT: '0', STUDIO_CRM_TRIAL: '1', STUDIO_CRM_OPEN: '', STUDIO_CRM_UPDATE_FEED: 'http://127.0.0.1:9/no-feed',
      SQLITE_DB_PATH: path.join(dir, 'studio.sqlite'), STUDIO_CRM_STORAGE: path.join(dir, 'storage') } });
  for (let i = 0; !(await fetch(base).then(() => true, () => false)); i++) { if (i > 80) throw new Error('The CRM did not start'); await sleep(500); }
}
beforeAll(async () => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'crm-1100-')); await start(); await call('POST', '/api/access/skip'); }, 90000);
afterAll(() => { if (proc) proc.kill(); try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { /* Windows may still hold the file */ } });

describe('client record 1.1.0', () => {
  let c;
  const profile = async () => (await call('GET', `/api/clients/${c.id}/profile`)).body;
  beforeAll(async () => { c = (await call('POST', '/api/clients', { name: 'Record Person' })).body; });

  it('a photo is edited: only what is sent changes, on this client only', async () => {
    const w = (await call('POST', `/api/clients/${c.id}/tattoo-work`, { title: 'Tpyo', category: 'Reference', notes: 'first', image_url: PNG1 })).body.work;
    const at = `/api/clients/${c.id}/tattoo-work/${w.id}`;
    const r = (await call('PATCH', at, { title: 'Typo', category: 'Cover-ups' })).body.work;
    expect([r.title, r.category, r.notes, r.hidden, r.date]).toEqual(['Typo', 'Cover-ups', 'first', false, w.date]);
    expect((await call('PATCH', at, { title: ' ' })).status).toBe(400);
    expect((await call('PATCH', at, { image_url: 'https://example.com/x.png' })).status).toBe(400);
    expect((await call('PATCH', `/api/clients/1/tattoo-work/${w.id}`, { title: 'Not theirs' })).status).toBe(404);
    const before = (await profile()).tattoo_work[0].image_url;
    expect((await call('PATCH', at, { image_url: PNG2, notes: '' })).status).toBe(200);
    await sleep(700);
    const p = await profile();
    expect(p.tattoo_work[0].image_url).not.toBe(before);
    expect([p.tattoo_work[0].title, p.tattoo_work[0].notes]).toEqual(['Typo', '']);
    expect(p.work_categories).toContain('Cover-ups');
  });
  it('a hidden photo stays on the record and leaves the gallery and its pairs', async () => {
    const [a, b2] = await Promise.all(['A', 'B'].map(async (title) => (await call('POST', `/api/clients/${c.id}/tattoo-work`, { title, image_url: PNG1 })).body.work));
    const pair = (await call('POST', '/api/gallery-pairs', { before_id: a.id, after_id: b2.id, title: 'P' })).body;
    const ids = async (p) => (await call('GET', p)).body.map((x) => x.id);
    expect(await ids('/api/gallery')).toContain(a.id);
    await call('PATCH', `/api/clients/${c.id}/tattoo-work/${a.id}`, { hidden: true });
    expect(await ids('/api/gallery')).not.toContain(a.id);
    expect(await ids('/api/gallery-pairs')).not.toContain(pair.id);
    expect((await profile()).tattoo_work.find((w) => w.id === a.id).hidden).toBe(true);
    await call('PATCH', `/api/clients/${c.id}/tattoo-work/${a.id}`, { hidden: false });
    expect(await ids('/api/gallery-pairs')).toContain(pair.id);
  });
  it('a note is important from the start or later; the note itself does not change', async () => {
    const n = (await call('POST', `/api/clients/${c.id}/staff-notes`, { note: 'Faints', important: true })).body.note;
    expect(n.important).toBe(true);
    const back = (await call('PATCH', `/api/clients/${c.id}/staff-notes/${n.id}`, { important: false, note: 'changed' })).body.staff_notes.find((x) => x.id === n.id);
    expect([back.important, back.note]).toEqual([false, 'Faints']);
    await call('PATCH', `/api/clients/${c.id}/staff-notes/${n.id}`, { important: true });
    expect((await call('PATCH', `/api/clients/${c.id}/staff-notes/1`, { important: true })).status).toBe(404);
  });
  it('a scan is hidden without touching the signed form; both are there after a restart', async () => {
    const f = (await call('POST', `/api/clients/${c.id}/consent-forms`, { formName: 'Consent', responses: { scan1: [{ dataUrl: PNG2 }, { dataUrl: PNG1 }], sig: PNG1 },
      schema: { sections: [{ fields: [{ id: 'scan1', type: 'scanner', label: 'ID' }, { id: 'sig', type: 'signature', label: 'Signature' }] }] } })).body;
    const before = (await call('GET', `/api/consent-forms/${f.id}`)).body;
    const s = (await call('PATCH', `/api/consent-forms/${f.id}/scans/1`, { hidden: true })).body.scans;
    expect(s.map((x) => x.hidden)).toEqual([false, true]);
    expect((await call('PATCH', `/api/consent-forms/${f.id}/scans/7`, { hidden: true })).status).toBe(404);
    expect((await call('GET', `/api/consent-forms/${f.id}`)).body).toEqual(before);
    await sleep(1200);
    proc.kill(); await sleep(500); await start();
    const p = await profile();
    expect(p.scans.map((x) => x.hidden)).toEqual([false, true]);
    expect(p.staff_notes.find((n) => n.note === 'Faints').important).toBe(true);
    expect(p.tattoo_work.find((w) => w.title === 'Typo').category).toBe('Cover-ups');
  }, 60000);
  it('a signed form is deleted with its scan files; the activity log says which; its number is not given again', async () => {
    const files = () => { try { return fs.readdirSync(path.join(dir, 'storage', 'scans')); } catch (e) { return []; } };
    const [form] = (await profile()).consent_forms;
    const other = (await call('POST', `/api/clients/${c.id}/consent-forms`, { formName: 'Stays', schema: { sections: [] }, responses: { sig: PNG1 } })).body;
    expect(files().length).toBe(2);
    expect((await call('DELETE', `/api/consent-forms/${form.id}`)).status).toBe(200);
    expect((await call('DELETE', `/api/consent-forms/${form.id}`)).status).toBe(404);
    const p = await profile();
    expect([p.consent_forms.map((x) => x.id), p.scans, files(), p.client.hidden_scans]).toEqual([[other.id], [], [], []]);
    const w = (await call('POST', '/api/waivers', { client_id: c.id, client_name: c.name, signature: PNG1 })).body;
    expect((await call('DELETE', `/api/waivers/${w.id}`)).status).toBe(200);
    expect((await profile()).waivers).toEqual([]);
    expect((await call('POST', '/api/waivers', { client_id: c.id, client_name: c.name })).body.id).toBeGreaterThan(w.id);
    const log = (await call('GET', '/api/activity-logs')).body, lines = (Array.isArray(log) ? log : log.logs).filter((l) => /_DELETED$/.test(l.action));
    expect(lines.map((l) => l.action).sort()).toEqual(['CONSENT_FORM_DELETED', 'WAIVER_DELETED']);
    expect(lines.every((l) => l.title.includes('Record Person'))).toBe(true);
  });
  it('only an administrator deletes a signed form; reading and signing are as before', () => {
    for (const r of ['/api/consent-forms/:id', '/api/waivers/:id']) expect(needOf('DELETE', r)).toContain('admin');
    expect(needOf('GET', '/api/consent-forms/:id')).toEqual(['any']);
    expect(needOf('POST', '/api/waivers')).toEqual(['clients']);
  });
});
