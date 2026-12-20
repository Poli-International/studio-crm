import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// 1.0.89: the low findings of the security audit of 2026-12-20, replayed against a real server.
const PORT = 3522;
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
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'crm-1089-'));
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


describe('security audit 2026-12-20, the low findings', () => {
  it('before sign-in a large body is refused (F-5988c1d692)', async () => {
    const big = { password: 'x'.repeat(200 * 1024) };
    expect((await call('POST', '/api/access/login', big)).status).toBe(413);
  });

  it('a Front desk login: its own name in the log, its own clock only, no money, no ID check by edit, no past cash count (F-bf697f2d74, F-21fb12d109, F-620ec3f8f3, X-7af471a65d, F-be003e7c4c, F-ecae0ab73b)', async () => {
    const admin = (await call('POST', '/api/access/password', { next: 'studio-pass-9' })).cookie;
    expect((await call('POST', '/api/access/staff-login', { staff_id: 3, level: 'front_desk', password: 'front-desk-9' }, admin)).status).toBe(200);
    const desk = (await call('POST', '/api/access/login', { staff_id: 3, password: 'front-desk-9' })).cookie;
    const name = (await call('GET', '/api/staff', null, admin)).body.find((p) => p.id === 3).name;
    // the log names the person signed in, whatever the request says; removing a line needs an administrator
    const posted = await call('POST', '/api/activity-logs', { title: 'Forged line', user: 'Someone else', category: 'general' }, desk);
    const line = (await call('GET', '/api/activity-logs?limit=50', null, admin)).body.find((a) => a.title === 'Forged line');
    expect(posted.status).toBeLessThan(300);
    expect(line.user).toBe(name);
    expect((await call('DELETE', '/api/activity-logs/' + line.id, null, desk)).status).toBe(403);
    // clocking in someone else
    expect((await call('POST', '/api/staff/2/shift', {}, desk)).status).toBe(403);
    // the client's total spend is money
    expect((await call('GET', '/api/clients/1/profile', null, desk)).body.stats.totalSpend).toBe(null);
    expect(typeof (await call('GET', '/api/clients/1/profile', null, admin)).body.stats.totalSpend).toBe('number');
    // the ID check goes through its own route only
    await call('PATCH', '/api/clients/1', { id_check: { type: 'passport', last4: 'FAKE', checked_by: 'Nobody' } }, desk);
    expect(((await call('GET', '/api/clients/1', null, admin)).body.id_check || {}).last4).not.toBe('FAKE');
    // a past day's cash count needs Money
    expect((await call('POST', '/api/sales/cash-count', { day: '2026-01-02', counted: 10 }, desk)).status).toBe(403);
    // the CSV addresses: only whether they are set
    const sync = (await call('GET', '/api/sync/status', null, desk)).body;
    expect(['', 'set']).toContain(sync.clientsUrl);
  });
});
