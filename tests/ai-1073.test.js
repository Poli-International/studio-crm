import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { nextSettings } from '../src/ai.js';

// 1.0.73, from the test with the real providers: Gemini refused every PDF (it takes a PDF as an image_url, not as
// OpenAI's file part), and List the models could not be pressed before a model name was typed.
describe('1.0.73, by themselves', () => {
  it('a provider without a model name can be saved (to list its models)', () => {
    const r = nextSettings({}, { provider: 'gemini', key: 'k' }, os.tmpdir());
    expect(r.error).toBeUndefined();
    expect(r.settings.model).toBe('');
  });
});

const FAKE = 3497;
let fake, last = null;
const startFake = () => new Promise((resolve) => {
  fake = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      if (req.method === 'GET') return res.end(JSON.stringify({ data: [{ id: 'models/gemini-x-flash' }, { id: 'models/gemini-x-pro' }] }));
      last = JSON.parse(raw || '{}');
      const answer = { person: 'Mali Srisuk', title: 'Bloodborne Pathogens Training', provider: 'Safe Studio Training', completed: '2026-11-20', expiry: '2027-11-20', reference: 'BBP-1', unreadable: [] };
      res.end(JSON.stringify({ choices: [{ index: 0, finish_reason: 'stop', message: { role: 'assistant', content: JSON.stringify(answer) } }], usage: { prompt_tokens: 900, completion_tokens: 80 } }));
    });
  }).listen(FAKE, '127.0.0.1', resolve);
});
const PORT = 3496;
const base = `http://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let dir, proc;
const call = async (method, p, body) => {
  const res = await fetch(base + p, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, body: await res.json().catch(() => null) };
};
beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'crm-1073-'));
  await startFake();
  proc = spawn(process.execPath, ['server.js'], { cwd: path.resolve(__dirname, '..'), stdio: 'ignore',
    env: { ...process.env, PORT: String(PORT), HTTPS_PORT: '0', STUDIO_CRM_TRIAL: '', STUDIO_CRM_OPEN: '', STUDIO_CRM_UPDATE_FEED: 'http://127.0.0.1:9/no-feed',
      SQLITE_DB_PATH: path.join(dir, 'studio.sqlite'), STUDIO_CRM_STORAGE: path.join(dir, 'storage') } });
  for (let i = 0; !(await fetch(base).then(() => true, () => false)); i++) { if (i > 80) throw new Error('The CRM did not start'); await sleep(300); }
  await call('POST', '/api/access/skip');
}, 60000);
afterAll(async () => {
  if (proc) { proc.kill('SIGTERM'); await new Promise((r) => proc.on('exit', r)); await sleep(300); }
  fake.close();
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { /* Windows */ }
});

describe('1.0.73 on the running CRM, with a pretend provider', () => {
  const PDF = { mime: 'application/pdf', data: Buffer.from('%PDF-1.4 a pretend certificate').toString('base64') };
  it('Gemini: the key is saved without a model, the models are listed, then a PDF goes as an image_url', async () => {
    const saved = await call('PUT', '/api/ai/settings', { provider: 'gemini', key: 'AIza-test-1' });
    expect(saved.status).toBe(200);
    expect(saved.body.model).toBe('');
    await call('PUT', '/api/ai/settings', { base_url: `http://127.0.0.1:${FAKE}`, features: { certificate: true } });
    expect((await call('GET', '/api/ai/models')).body.models).toEqual(['gemini-x-flash', 'gemini-x-pro']);
    // used before a model is chosen: said plainly, no call made
    last = null;
    expect((await call('POST', '/api/ai/test', { lang: 'en' })).body.error).toBe('Enter the name of the model.');
    expect(last).toBe(null);
    await call('PUT', '/api/ai/settings', { model: 'gemini-x-flash' });
    const r = await call('POST', '/api/ai/read', { kind: 'certificate', file: PDF });
    expect(r.status).toBe(200);
    expect(r.body.fields.person).toBe('Mali Srisuk');
    const part = last.messages[1].content[0];
    expect(part.type).toBe('image_url');
    expect(part.image_url.url).toMatch(/^data:application\/pdf;base64,/);
  });
  it('OpenAI: a PDF still goes as a file part', async () => {
    await call('PUT', '/api/ai/settings', { provider: 'openai' });
    await call('PUT', '/api/ai/settings', { base_url: `http://127.0.0.1:${FAKE}`, model: 'gpt-x-mini' });
    const r = await call('POST', '/api/ai/read', { kind: 'certificate', file: PDF });
    expect(r.status).toBe(200);
    expect(last.messages[1].content[0].type).toBe('file');
  });
});
