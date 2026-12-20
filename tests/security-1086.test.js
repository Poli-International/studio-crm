import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// 1.0.86: the high and medium findings of the security audit of 2026-12-20, each replayed against a real server.
const PORT = 3506;
const base = `http://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let dir, proc;
const call = async (method, p, body, cookie) => {
  const headers = { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}) };
  const res = await fetch(base + p, { method, headers, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, body: await res.json().catch(() => null), cookie: (res.headers.get('set-cookie') || '').split(';')[0] };
};
const alive = () => fetch(base).then(() => true, () => false);
beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'crm-1086-'));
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

describe('security audit 2026-12-20', () => {
  it('a repeated search, or an activity title that is not text, does not stop the server (F-355d16f323)', async () => {
    expect((await call('GET', '/api/activity-logs?search=a&search=b')).status).toBe(200);
    await call('POST', '/api/activity-logs', { title: {}, details: { x: 1 }, user: [] });
    expect((await call('GET', '/api/activity-logs?search=x')).status).toBe(200);
    await sleep(300);
    expect(await alive()).toBe(true);
  });

  it('a waiver signature must be a picture (F-b09d3c0fb4)', async () => {
    expect((await call('POST', '/api/waivers', { client_id: 1, signature: 'data:image/x" onerror="alert(1)' })).status).toBe(400);
    expect((await call('POST', '/api/waivers', { client_id: 1, signature: 'data:image/png;base64,iVBORw0KGgo=' })).status).not.toBe(400);
  });

  it('payments stay out of the activity feed of a login without Money (F-d2c1c415f8)', async () => {
    const admin = (await call('POST', '/api/access/password', { next: 'studio-pass-1' })).cookie;
    expect(admin).toBeTruthy();
    expect((await call('POST', '/api/access/staff-login', { staff_id: 3, level: 'front_desk', password: 'front-desk-1' }, admin)).status).toBe(200);
    const desk = (await call('POST', '/api/access/login', { staff_id: 3, password: 'front-desk-1' })).cookie;
    expect((await call('POST', '/api/financial', { amount: 12, method: 'cash', client_name: 'Walk-in' }, admin)).status).toBeLessThan(300);
    const seen = async (cookie) => (await call('GET', '/api/activity-logs?limit=200', null, cookie)).body.some((a) => a.category === 'financial');
    expect(await seen(admin)).toBe(true);
    expect(await seen(desk)).toBe(false);
  });

  it('a removed staff member is signed out and cannot sign in again (F-6a0f3f7ddf)', async () => {
    const admin = (await call('POST', '/api/access/login', { password: 'studio-pass-1' })).cookie;
    const desk = (await call('POST', '/api/access/login', { staff_id: 3, password: 'front-desk-1' })).cookie;
    expect((await call('GET', '/api/clients', null, desk)).status).toBe(200);
    expect((await call('DELETE', '/api/staff/3', null, admin)).status).toBe(200);
    expect((await call('GET', '/api/clients', null, desk)).status).toBe(401);
    expect((await call('POST', '/api/access/login', { staff_id: 3, password: 'front-desk-1' })).status).toBe(401);
  });
});
