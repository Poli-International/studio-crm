import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// 1.0.90: the findings of the lifecycle pass of 2026-12-21, replayed against a real server.
const PORT = 3523;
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
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'crm-1090-'));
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


const login = (password, cf) => fetch(base + '/api/access/login', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Cf-Connecting-Ip': cf },
  body: JSON.stringify({ password }) }).then((r) => r.status);

describe('lifecycle pass 2026-12-21', () => {
  it('a claimed loopback Cf-Connecting-Ip does not skip the lock of the studio login (X-0c28f4d500)', async () => {
    expect((await call('POST', '/api/access/password', { next: 'studio-pass-10' })).status).toBe(200);
    for (let n = 2; n <= 7; n++) expect([401, 429]).toContain(await login('wrong-' + n, '127.0.0.' + n));
    expect(await login('studio-pass-10', '127.0.0.99')).toBe(429);   // before 1.0.90: 200, the guesses were unlimited
  });

  it('a staff login without Clients cannot file a form through the kiosk route; a sign-in attempt deletes no login (X-64f854e7f4, X-17934f511b)', async () => {
    await sleep(31000);   // the lock of the test above
    const admin = (await call('POST', '/api/access/login', { password: 'studio-pass-10' })).cookie;
    expect(admin).toBeTruthy();
    const roles = (await call('GET', '/api/access', null, admin)).body.roles;
    const put = await call('PUT', '/api/access/roles', { roles: roles.concat([{ name: 'Cleaner', perms: ['stock'] }]) }, admin);
    expect(put.status).toBe(200);
    const cleanerRole = put.body.roles.find((r) => r.name === 'Cleaner').id;
    expect((await call('POST', '/api/access/staff-login', { staff_id: 3, level: cleanerRole, password: 'cleaner-pass-1' }, admin)).status).toBe(200);
    const cleaner = (await call('POST', '/api/access/login', { staff_id: 3, password: 'cleaner-pass-1' })).cookie;
    expect((await call('POST', '/api/kiosk/submit', { kiosk: 'Front', responses: {} }, cleaner)).status).toBe(403);
    // inactive: the sign-in is refused, and the login stays for when the person comes back
    expect((await call('PATCH', '/api/staff/3', { active: false }, admin)).status).toBe(200);
    expect((await call('POST', '/api/access/login', { staff_id: 3, password: 'cleaner-pass-1' })).status).toBe(401);
    expect((await call('PATCH', '/api/staff/3', { active: true }, admin)).status).toBe(200);
    expect((await call('POST', '/api/access/login', { staff_id: 3, password: 'cleaner-pass-1' })).status).toBe(200);
  }, 60000);
});
