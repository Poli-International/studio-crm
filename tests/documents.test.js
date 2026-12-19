import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { records, documentEntry, currentDocuments, dueList, DOCS } from '../src/compliance.js';
import { needOf } from '../src/access.js';

// 1.0.83: Licences and documents: the latest of each counts, a reminder 30 days before expiry, a copy stored as a file
describe('licences and documents: the rules', () => {
  const r = records({ [DOCS]: JSON.stringify([
    { id: 'old', kind: 'insurance', title: 'Hiscox', holder: '', issued: '2025-01-01', expiry: '2026-01-10', recorded_at: 'a' },
    { id: 'new', kind: 'insurance', title: 'Hiscox', holder: '', issued: '2026-01-01', expiry: '2027-06-10', recorded_at: 'b' },
    { id: 'lic', kind: 'artist_licence', title: 'City', holder: 'Maya Lin', issued: '', expiry: '2026-12-25', recorded_at: 'c' },
    { id: 'hep', kind: 'hepb', title: '', holder: 'Jaxon', status: 'declined', issued: '', expiry: '', recorded_at: 'd' }]) });
  it('a renewal replaces the old one; each person keeps their own', () => {
    expect(currentDocuments(r.documents).map((d) => d.id).sort()).toEqual(['hep', 'lic', 'new']);
  });
  it('reminds 30 days before an expiry, overdue once expired, never for an expired copy already renewed', () => {
    const due = dueList(r, '2026-12-20').filter((d) => d.kind === 'document');
    expect(due).toEqual([{ kind: 'document', title: 'Artist licence: City', due: '2026-12-25', overdue: false }]);
    expect(dueList(r, '2026-12-26').find((d) => d.kind === 'document').overdue).toBe(true);
  });
  it('checks what is typed', () => {
    expect(documentEntry({ kind: 'x' }).error).toBeTruthy();
    expect(documentEntry({ kind: 'hepb', holder: 'Maya' }).error).toMatch(/status/);
    expect(documentEntry({ kind: 'other' }).error).toMatch(/what/);
    expect(documentEntry({ kind: 'insurance', issued: '2027-01-01', expiry: '2026-01-01' }).error).toMatch(/before/);
    expect(documentEntry({ kind: 'insurance', file: 'data:text/html;base64,PHA+' }).entry.file).toBe('');
  });
  it('everyone reads; adding needs compliance, removing also Delete records', () => {
    expect(needOf('GET', '/api/compliance/documents')).toEqual(['any']);
    expect(needOf('POST', '/api/compliance/documents')).toEqual(['compliance']);
    expect(needOf('DELETE', '/api/compliance/documents/:id')).toEqual(['compliance', 'delete']);   // removing anything also needs Delete records
  });
});

const PORT = 3506;
const base = `http://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let dir, proc;
const call = async (method, p, body) => {
  const res = await fetch(base + p, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, type: res.headers.get('content-type') || '', body: await res.json().catch(() => null) };
};
beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'crm-1083-'));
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

describe('licences and documents: a PDF copy', () => {
  it('is stored as a file and served as a PDF; removing takes the entry out', async () => {
    const pdf = 'data:application/pdf;base64,' + Buffer.from('%PDF-1.4\n% a licence\n'.repeat(8)).toString('base64');
    const r = await call('POST', '/api/compliance/documents', { kind: 'studio_licence', title: 'City health permit', number: 'HP-1', expiry: '2027-06-30', file: pdf });
    expect(r.status).toBe(201);
    expect(r.body.file).toMatch(/^\/api\/photos\/[a-f0-9]{32}\.pdf$/);
    const f = await fetch(base + r.body.file);
    expect(f.status).toBe(200);
    expect(f.headers.get('content-type')).toMatch(/pdf/);
    expect(fs.existsSync(path.join(dir, 'storage', 'photos', r.body.file.split('/').pop()))).toBe(true);
    expect((await call('GET', '/api/compliance/documents')).body[0].file).toBe(r.body.file);
    expect((await call('DELETE', '/api/compliance/documents/' + r.body.id)).status).toBe(200);
    expect((await call('GET', '/api/compliance/documents')).body).toEqual([]);
  });
});
