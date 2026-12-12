import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { signedAmount } from '../src/payments.js';

// 1.0.48 leftovers, checked on the real server.js started on a throwaway database with the sample studio.
const root = path.resolve(__dirname, '..');
const PORT = 3479;   // 3477: clean-up, 3478: photo-files
const base = `http://127.0.0.1:${PORT}`;
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let proc, dir;
const call = async (method, p, body) => {
  const res = await fetch(base + p, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch (e) { /* not JSON */ }
  return { status: res.status, body: json, text };
};

beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'crm-1048-'));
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

describe('a refund is taken off the totals, not left out of them', () => {
  let client, artist;
  beforeAll(async () => {
    client = (await call('POST', '/api/clients', { name: 'Refund Test Client', phone: '555-0101' })).body;
    artist = (await call('GET', '/api/staff')).body.find((s) => s.role === 'artist');
  });

  it('signedAmount: a payment counts up, a refund counts down', () => {
    expect(signedAmount({ amount: 100, type: 'payment' })).toBe(100);
    expect(signedAmount({ amount: 30, type: 'refund' })).toBe(-30);
    expect(signedAmount({ amount: '12.5' })).toBe(12.5);
    expect(signedAmount({ amount: 'abc' })).toBe(0);
  });

  it('the client\'s total spent, the margin and the commissions', async () => {
    const margin0 = (await call('GET', '/api/financials/margin-calculator')).body.payments_recorded;
    const gross0 = (await call('GET', '/api/staff/commissions')).body;
    const grossOf = (list) => (Array.isArray(list) ? list : list.report || list.commissions || []).find((r) => r.staff_id === artist.id).grossRevenue;
    expect((await call('POST', '/api/financial', { client_id: client.id, staff_id: artist.id, amount: 100, method: 'Card' })).status).toBe(201);
    expect((await call('POST', '/api/financial', { client_id: client.id, staff_id: artist.id, amount: 30, method: 'Card', type: 'refund' })).status).toBe(201);
    expect((await call('GET', `/api/clients/${client.id}/profile`)).body.stats.totalSpend).toBe(70);
    expect((await call('GET', '/api/financials/margin-calculator')).body.payments_recorded).toBeCloseTo(margin0 + 70, 2);
    expect(grossOf((await call('GET', '/api/staff/commissions')).body)).toBeCloseTo(grossOf(gross0) + 70, 2);
  });

  it('the accounting exports book a refund the other way round', async () => {
    const qb = (await call('GET', '/api/accounting/export/quickbooks')).text.split('\n').filter((l) => l.includes('Refund Test Client') || l.includes('Refund'));
    expect(qb.some((l) => /^TRNS,.*,1000 - Primary Studio Operating Cash,-30\.00,/.test(l))).toBe(true);
    expect(qb.some((l) => /^TRNS,.*,1000 - Primary Studio Operating Cash,100\.00,/.test(l))).toBe(true);
    const sage = (await call('GET', '/api/accounting/export/sage')).text.split('\n').filter((l) => l.includes('Refund Test Client'));
    // a payment: cash debit 100, revenue credit 100. A refund: cash credit 30, revenue debit 30.
    expect(sage.some((l) => l.includes('"1000"') && l.includes(',0.00,30.00,'))).toBe(true);
    expect(sage.some((l) => l.includes('"4000"') && l.includes(',30.00,0.00,'))).toBe(true);
    expect(sage.some((l) => l.includes('"1000"') && l.includes(',100.00,0.00,'))).toBe(true);
  });

  it('no total anywhere drops refunds instead of subtracting them (server and screens)', () => {
    for (const f of ['server.js', 'public/app-features.js']) expect(read(f), f).not.toMatch(/type\s*!==\s*['"]refund['"]/);
  });
});

describe('an appointment set back from cancelled is checked for a clash', () => {
  const slot = (h) => { const d = new Date(); d.setUTCDate(d.getUTCDate() + 30); d.setUTCHours(h, 0, 0, 0); return d.toISOString(); };
  let artist;
  beforeAll(async () => { artist = (await call('GET', '/api/staff')).body.find((s) => s.role === 'artist'); });
  const book = (h) => call('POST', '/api/appointments', { client_name: 'Clash Test', staff_id: artist.id, staff_name: artist.name, datetime: slot(h), duration_minutes: 60, service_type: 'Tattoo' });

  it('back to scheduled on a time taken since: refused, and says who is in the way; "book anyway" saves it', async () => {
    const a = (await book(9)).body;
    expect((await call('PATCH', `/api/appointments/${a.id}/status`, { status: 'cancelled' })).status).toBe(200);
    const b = await book(9);
    expect(b.status).toBe(201);
    const back = await call('PATCH', `/api/appointments/${a.id}/status`, { status: 'scheduled' });
    expect(back.status).toBe(409);
    expect(back.body.conflict.with.id).toBe(b.body.id);
    expect((await call('GET', '/api/appointments')).body.find((x) => x.id === a.id).status).toBe('cancelled');
    expect((await call('PATCH', `/api/appointments/${a.id}/status`, { status: 'confirmed', force: true })).status).toBe(200);
  });

  it('a free time, or a change between two busy statuses, is not asked about', async () => {
    const a = (await book(13)).body;
    expect((await call('PATCH', `/api/appointments/${a.id}/status`, { status: 'no-show' })).status).toBe(200);
    expect((await call('PATCH', `/api/appointments/${a.id}/status`, { status: 'scheduled' })).status).toBe(200);
    expect((await call('PATCH', `/api/appointments/${a.id}/status`, { status: 'completed' })).status).toBe(200);
  });

  it('the screen asks "Book anyway?" when the status change is refused', () => {
    const src = read('public/app-features.js');
    const fn = src.slice(src.indexOf('async function setAppointmentStatus'), src.indexOf('window.setAppointmentStatus'));
    expect(fn).toMatch(/409/);
    expect(fn).toMatch(/force: true/);
  });
});

describe('settings nothing reads are not offered', () => {
  const files = ['.env.example', 'README.md', 'TECHNICAL_DOCUMENTATION.md', 'SEO_CONTENT.md', 'docs/USER-GUIDE.md',
    ...fs.readdirSync(path.join(root, 'docs/user-guide')).map((f) => 'docs/user-guide/' + f),
    ...fs.readdirSync(path.join(root, 'public/guide')).map((f) => 'public/guide/' + f)];
  it('STUDIO_MANAGER_EMAIL (read by nothing since 1.0.46) is in no guide, README or example file', () => {
    // the technical note's version history says it was removed: only the text above it counts
    expect(files.filter((f) => read(f).split('## Version History')[0].includes('STUDIO_MANAGER_EMAIL'))).toEqual([]);
  });
  it('.env.example lists only settings the CRM reads', () => {
    const names = [...read('.env.example').matchAll(/^#?\s*([A-Z][A-Z0-9_]+)=/gm)].map((m) => m[1]);
    const code = ['server.js', ...fs.readdirSync(path.join(root, 'src')).filter((f) => f.endsWith('.js')).map((f) => 'src/' + f)].map(read).join('\n');
    expect(names.filter((n) => n !== 'NODE_ENV' && !code.includes('process.env.' + n))).toEqual([]);
  });
});

describe('the lock message in every language', () => {
  const LOCKS = ['Too many wrong passwords. Wait half a minute and try again.', 'Too many wrong passwords. Wait a few minutes and try again.'];
  it('the kiosk tablet page still runs, and shows both lock messages in its 7 other languages', () => {
    const html = read('public/kiosk.html');
    const script = html.match(/<script[^>]*>([\s\S]*?)<\/script>/)[1];
    expect(() => new Function(script)).not.toThrow();
    for (const lang of ['fr', 'it', 'de', 'es', 'nl', 'pt', 'th']) {
      const line = html.split(/\r?\n/).find((l) => l.startsWith(`    ${lang}: {`));
      for (const en of LOCKS) expect(line, `${lang}: ${en}`).toContain(JSON.stringify(en) + ':');
    }
    expect(html).toContain("err.textContent = w(res.b.error || '');");
  });
  it('the sign-in page knows both in its 7 other languages', () => {
    const src = read('src/access.js');
    for (const lang of ['fr', 'de', 'es', 'it', 'nl', 'pt', 'th']) {
      const words = JSON.parse(src.split(new RegExp(`\\n  ${lang}: `))[1].split(/,\r?\n/)[0]);
      for (const en of LOCKS) expect(words[en], `${lang}: ${en}`).toBeTruthy();
    }
  });
});
