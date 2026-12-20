import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// 1.0.88: the high and medium findings of the final report of the security audit of 2026-12-20 that 1.0.86 did not fix.
const PORT = 3521;
const base = `http://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let dir, proc;
const call = async (method, p, body, cookie) => {
  const headers = { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}) };
  const res = await fetch(base + p, { method, headers, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(8000) });
  return { status: res.status, body: await res.json().catch(() => null), cookie: (res.headers.get('set-cookie') || '').split(';')[0] };
};
const alive = () => fetch(base).then(() => true, () => false);
beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'crm-1088-'));
  proc = spawn(process.execPath, ['server.js'], { cwd: path.resolve(__dirname, '..'), stdio: 'ignore',
    env: { ...process.env, PORT: String(PORT), HTTPS_PORT: '0', STUDIO_CRM_TRIAL: '', STUDIO_CRM_OPEN: '', STUDIO_CRM_UPDATE_FEED: 'http://127.0.0.1:9/no-feed',
      SQLITE_DB_PATH: path.join(dir, 'studio.sqlite'), STUDIO_CRM_STORAGE: path.join(dir, 'storage') } });
  for (let i = 0; !(await alive()); i++) { if (i > 80) throw new Error('The CRM did not start'); await sleep(300); }
  await call('POST', '/api/access/skip');
}, 60000);
afterAll(async () => {
  if (proc) { proc.kill('SIGTERM'); await new Promise((r) => proc.on('exit', r)); await sleep(300); }
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { /* Windows */ }
});


describe('security audit 2026-12-20, the rest of the final report', () => {
  it('a route that fails on a value that is not text answers an error at once, and the server stays up (X-793680e14d, X-8b1bdaeec0)', async () => {
    const r = await call('POST', '/api/clients/1/consent-forms', { formName: { toString: 1 }, schema: { sections: [] }, responses: { a: { toString: 1 } } });
    expect(r.status).toBeGreaterThanOrEqual(400);   // before 1.0.88 the request never got an answer
    expect(await alive()).toBe(true);
  });

  it('the lists with their own routes cannot be wiped through /api/app-data (X-d8b613f561)', async () => {
    expect((await call('POST', '/api/compliance/fire', { kind: 'detectors', date: '2026-12-21', by: 'Henry' })).status).toBe(201);
    expect((await call('DELETE', '/api/app-data/studio-fire-log')).status).toBe(400);
    expect((await call('GET', '/api/compliance/fire')).body.length).toBe(1);
  });

  it('compliance records and a deactivated person: the permission and the sign-in follow the rules (X-1bab86113d, X-65bc559e01)', async () => {
    const admin = (await call('POST', '/api/access/password', { next: 'studio-pass-8' })).cookie;
    expect((await call('POST', '/api/access/staff-login', { staff_id: 3, level: 'front_desk', password: 'front-desk-8' }, admin)).status).toBe(200);
    const desk = (await call('POST', '/api/access/login', { staff_id: 3, password: 'front-desk-8' })).cookie;
    expect((await call('PUT', '/api/app-data/autoclave_sterilization_cycle_logs', { value: '[]' }, desk)).status).toBe(403);
    expect((await call('PUT', '/api/app-data/studio_sanitization_logs', { value: '[]' }, desk)).status).toBe(403);
    // set inactive (a stopped trial does the same): the open session ends and the login no longer works
    expect((await call('PATCH', '/api/staff/3', { active: false }, admin)).status).toBe(200);
    expect((await call('GET', '/api/clients', null, desk)).status).toBe(401);
    expect((await call('POST', '/api/access/login', { staff_id: 3, password: 'front-desk-8' })).status).toBe(401);
    expect((await call('GET', '/api/access/people')).body.some((p) => p.id === 3)).toBe(false);
  });
});
