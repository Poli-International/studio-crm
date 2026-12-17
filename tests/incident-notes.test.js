import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { needOf } from '../src/access.js';
import { pack } from '../src/compliance.js';

// 1.0.77 (Patrick's phone test): later information goes in dated follow-up notes; the entry stays as written.
const PORT = 3504;
const base = `http://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let dir, proc;
const call = async (method, p, body) => {
  const res = await fetch(base + p, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, body: await res.json().catch(() => null) };
};
beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'crm-1077-'));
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

describe('incident follow-up notes', () => {
  it('anyone signed in may add one; the entry itself still cannot be changed', async () => {
    expect(needOf('POST', '/api/incidents/:id/notes')).toEqual(['any']);
    const before = (await call('GET', '/api/incidents')).body.find((i) => i.id === 1);
    expect((await call('POST', '/api/incidents/1/notes', { text: '  ' })).status).toBe(400);
    expect((await call('POST', '/api/incidents/999/notes', { text: 'x' })).status).toBe(404);
    const r = await call('POST', '/api/incidents/1/notes', { text: 'Samantha Chen called: fine, booking a short session.', by: 'Maya Lin' });
    expect(r.status).toBe(201);
    expect(r.body.notes).toHaveLength(1);
    expect(r.body.notes[0]).toMatchObject({ by: 'Maya Lin', text: 'Samantha Chen called: fine, booking a short session.' });
    const after = (await call('GET', '/api/incidents')).body.find((i) => i.id === 1);
    for (const k of ['what_happened', 'action_taken', 'follow_up', 'occurred_at', 'kind']) expect(after[k]).toBe(before[k]);
    expect((await call('PATCH', '/api/incidents/1', { what_happened: 'changed' })).status).toBeGreaterThanOrEqual(400);
    expect((await call('DELETE', '/api/incidents/1')).status).toBeGreaterThanOrEqual(400);
  });
  it('the inspector pack carries the notes, without the client name unless asked', () => {
    const incidents = [{ occurred_at: '2026-12-03T10:00', kind: 'reaction', client_name: 'Ann Lee', what_happened: 'x', action_taken: 'y', follow_up: '',
      notes: [{ at: '2026-12-05T09:00:00Z', text: 'Ann Lee is fine.' }] }];
    const p = pack({ cycles: [], spores: [], sharps: [], training: [], services: [], machines: [] }, { from: '2026-12-01', to: '2026-12-15', incidents, clientOf: () => null });
    expect(p.incidents[0].notes).toBe('2026-12-05: Client is fine.');
  });
});
