import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// 1.0.80 (Henry, 2026-12-17): the Auto Scheduler follows the Shift Rota, a shift to midnight included.
const PORT = 3505;
const base = `http://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let dir, proc;
const call = async (method, p, body) => {
  const res = await fetch(base + p, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, body: await res.json().catch(() => null) };
};
beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'crm-1080-'));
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

describe('Auto Scheduler and the Shift Rota', () => {
  it('a shift to midnight gives evening slots; a rota artist off that day gets none', async () => {
    const artist = (await call('GET', '/api/staff')).body.find((p) => p.role !== 'manager');
    await call('POST', '/api/staff/assign-shift', { staff_id: artist.id, date: '2031-03-03', start_time: '16:00', end_time: '00:00' });
    const on = (await call('POST', '/api/appointments/propose-slots', { staff_id: artist.id, date: '2031-03-03', duration_minutes: 60 })).body.artists[0];
    expect(on.available_slots.map((x) => x.time)).toEqual(['16:00', '17:30', '19:00', '20:30', '22:00']);
    const off = (await call('POST', '/api/appointments/propose-slots', { staff_id: artist.id, date: '2031-03-04', duration_minutes: 60 })).body.artists[0];
    expect(off.available_slots).toEqual([]);
    expect(off.shift_details).toMatch(/Not on shift/);
  });
});
