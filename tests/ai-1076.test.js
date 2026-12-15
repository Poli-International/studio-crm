import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promptOf, sentSchema } from '../src/ai.js';
import { needOf } from '../src/access.js';
import { wordFields } from '../src/ai-features.js';

// 1.0.76: Read with AI into five more tools (three new readings), and Say it in words in four tools.
describe('1.0.76, by themselves', () => {
  it('the new schemas go to a provider without limits, every field required', () => {
    for (const k of ['packet', 'collection', 'service']) {
      const { schema } = promptOf(k);
      expect(JSON.stringify(sentSchema(schema))).not.toMatch(/"(maxLength|minimum|maxItems)"/);
      expect(schema.required.sort()).toEqual(Object.keys(schema.properties).sort());
    }
  });
  it("a tool's settings are kept short: 20 settings, 60 choices, a list with no choice dropped", () => {
    const many = Array.from({ length: 30 }, (_, i) => ({ label: 'S' + i, options: Array.from({ length: 80 }, (__, j) => ({ v: 'v' + j, t: 'x'.repeat(300) })) }));
    const f = wordFields(many);
    expect(f.length).toBe(20);
    expect(f[0].options.length).toBe(60);
    expect(f[0].options[0].t.length).toBe(120);
    expect(wordFields([{ label: 'Empty', options: [{ v: '' }] }, { label: 'Hours', min: '0.5', max: '12' }])).toEqual([{ key: 'f1', label: 'Hours', min: 0.5, max: 12 }]);
    expect(wordFields('nonsense')).toEqual([]);
  });
  it('who may: a jewellery packet as for stock, a collection note and a repair invoice as for compliance, words for anyone', () => {
    expect(needOf('POST', '/api/ai/read', { body: { kind: 'packet' } })).toEqual(['stock']);
    expect(needOf('POST', '/api/ai/read', { body: { kind: 'collection' } })).toEqual(['compliance']);
    expect(needOf('POST', '/api/ai/read', { body: { kind: 'service' } })).toEqual(['compliance']);
    expect(needOf('POST', '/api/ai/words')).toEqual(['any']);
  });
});

const FAKE = 3503;
let fake, last = null, reply = {};
const startFake = () => new Promise((resolve) => {
  fake = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      last = JSON.parse(raw || '{}');
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ id: 'm', type: 'message', role: 'assistant', model: 'x', content: [{ type: 'text', text: JSON.stringify(reply) }],
        stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 800, output_tokens: 200 } }));
    });
  }).listen(FAKE, '127.0.0.1', resolve);
});
const PORT = 3502;
const base = `http://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let dir, proc;
const call = async (method, p, body) => {
  const res = await fetch(base + p, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, body: await res.json().catch(() => null) };
};
beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'crm-1076-'));
  await startFake();
  proc = spawn(process.execPath, ['server.js'], { cwd: path.resolve(__dirname, '..'), stdio: 'ignore',
    env: { ...process.env, PORT: String(PORT), HTTPS_PORT: '0', STUDIO_CRM_TRIAL: '', STUDIO_CRM_OPEN: '', STUDIO_CRM_UPDATE_FEED: 'http://127.0.0.1:9/no-feed',
      SQLITE_DB_PATH: path.join(dir, 'studio.sqlite'), STUDIO_CRM_STORAGE: path.join(dir, 'storage') } });
  for (let i = 0; !(await fetch(base).then(() => true, () => false)); i++) { if (i > 80) throw new Error('The CRM did not start'); await sleep(300); }
  await call('POST', '/api/access/skip');
  await call('PUT', '/api/ai/settings', { key: 'sk-ant-test-1', base_url: `http://127.0.0.1:${FAKE}` });
}, 60000);
afterAll(async () => {
  if (proc) { proc.kill('SIGTERM'); await new Promise((r) => proc.on('exit', r)); await sleep(300); }
  fake.close();
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { /* Windows */ }
});

describe('1.0.76 on the running CRM, with a pretend provider', () => {
  const FIELDS = [{ label: 'Technique', options: [{ v: 'lining', t: 'Lining' }, { v: 'shading', t: 'Shading' }] }, { label: 'Session hours', min: '0.5', max: '12' }, { label: 'Size', options: [{ v: '0', t: 'Small' }, { v: '1', t: 'Large' }] }];
  it('off until switched on', async () => {
    expect((await call('POST', '/api/ai/words', { text: 'x', fields: FIELDS })).body.error).toBe('Switch on Say it in words in Settings, AI first.');
    expect((await call('POST', '/api/ai/read', { kind: 'packet', file: { mime: 'image/png', data: 'AAAA' } })).body.error).toBe('Switch on Read a jewellery packet in Settings, AI first.');
    await call('PUT', '/api/ai/settings', { features: { words: true, packet: true } });
  });
  it("Say it in words: the tool's choices go with the sentence; only those choices come back, a number out of range is dropped", async () => {
    reply = { f0: 'shading', f1: 40, f2: '' };
    const r = await call('POST', '/api/ai/words', { tool: 'Coverage', text: 'shading, about forty hours', fields: FIELDS });
    expect(r.status).toBe(200);
    expect(r.body.set).toEqual({ f0: 'shading' });
    expect(last.messages[0].content).toContain('- f0: Technique. Choices: "lining" = Lining; "shading" = Shading');
    expect(last.messages[0].content).toContain('- f1: Session hours. A number from 0.5 to 12');
    expect(last.output_config.format.schema.properties.f0.enum).toEqual(['lining', 'shading', '']);
    reply = { f0: 'packing', f1: null, f2: '' };
    expect((await call('POST', '/api/ai/words', { text: 'packing', fields: FIELDS })).status).toBe(502);
    expect((await call('POST', '/api/ai/words', { text: 'x', fields: [] })).body.error).toBe('This tool has no settings to fill.');
    expect((await call('POST', '/api/ai/words', { text: ' ', fields: FIELDS })).body.error).toBe('Say what the job is first.');
  });
  it('Read a jewellery packet: the printed words come back, nothing saved', async () => {
    reply = { text: 'ASTM F136\nImplant grade', unreadable: [] };
    const r = await call('POST', '/api/ai/read', { kind: 'packet', file: { mime: 'image/png', data: 'iVBORw0KGgo=' } });
    expect(r.status).toBe(200);
    expect(r.body.fields.text).toBe('ASTM F136\nImplant grade');
  });
});
