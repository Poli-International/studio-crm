import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promptOf, sentSchema } from '../src/ai.js';
import { needOf } from '../src/access.js';
import { cleanPick, strayNumbers } from '../src/ai-features.js';

// 1.0.74, BYOK C part 1: Ask the records (the AI only chooses the question; the CRM's lists answer) and the month
// report in plain words (every number checked against the report).
describe('1.0.74, by themselves', () => {
  it('the two schemas go to a provider without limits, every field required', () => {
    for (const k of ['ask', 'month']) {
      const { schema } = promptOf(k);
      expect(JSON.stringify(sentSchema(schema))).not.toMatch(/"(maxLength|minimum|maxItems)"/);
      expect(schema.required.sort()).toEqual(Object.keys(schema.properties).sort());
    }
    expect(promptOf('ask').system).toMatch(/never answer the question/);
  });
  it('a pick: unknown questions become none, bad dates are dropped, from and to in order, a lot question needs a lot', () => {
    expect(cleanPick({ question: 'delete_all', from: '', to: '' }).question).toBe('none');
    expect(cleanPick({ question: 'appointments', from: '2026-12-27', to: '2026-12-21' })).toMatchObject({ from: '2026-12-21', to: '2026-12-27' });
    expect(cleanPick({ question: 'appointments', from: 'tomorrow', to: '2026-13-45' })).toMatchObject({ from: '', to: '' });
    expect(cleanPick({ question: 'lot', lot: ' ' }).question).toBe('none');
    expect(cleanPick({ question: 'piercings_due', what: '' }).what).toBe('both');
  });
  it('the month in words: numbers from the report pass, in any way of writing them; a new one is caught', () => {
    const facts = { this_month: { takings: 52400.5, no_shows: 3, rebooking_rate: 33, month: '2026-11' }, month_before: { takings: 47100 } };
    expect(strayNumbers('Takings 52,400.50 (47 100 before), 3 no-shows, 33% booked again in November 2026.', facts)).toEqual([]);
    expect(strayNumbers('Chiffre 52.400,50 contre 47 100.', facts)).toEqual([]);
    expect(strayNumbers('ยอดรับ ๕๒,๔๐๐.๕๐', facts)).toEqual([]);
    expect(strayNumbers('Takings up 18% to 52,400.50', facts)).toEqual(['18']);
  });
  it('who may: anyone asks the records (each list keeps its own rule), the month in words is Money', () => {
    expect(needOf('POST', '/api/ai/ask')).toEqual(['any']);
    expect(needOf('POST', '/api/ai/month')).toEqual(['finance']);
    expect(needOf('GET', '/api/reports/month')).toEqual(['finance']);
  });
});

const FAKE = 3499;
let fake, last = null, reply = {};
const startFake = () => new Promise((resolve) => {
  fake = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      last = JSON.parse(raw || '{}');
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ id: 'm', type: 'message', role: 'assistant', model: 'x', content: [{ type: 'text', text: JSON.stringify(reply) }],
        stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 800, output_tokens: 100 } }));
    });
  }).listen(FAKE, '127.0.0.1', resolve);
});
const PORT = 3498;
const base = `http://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let dir, proc;
const call = async (method, p, body) => {
  const res = await fetch(base + p, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, body: await res.json().catch(() => null) };
};
beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'crm-1074-'));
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

describe('1.0.74 on the running CRM, with a pretend provider', () => {
  it('Ask the records: off until switched on; only the question and the date are sent; the pick comes back cleaned', async () => {
    await call('PUT', '/api/ai/settings', { key: 'sk-ant-test-1', base_url: `http://127.0.0.1:${FAKE}` });
    expect((await call('POST', '/api/ai/ask', { question: 'Who had lot 2311-B?' })).body.error).toBe('Switch on Ask the records in Settings, AI first.');
    await call('PUT', '/api/ai/settings', { features: { ask: true, month: true } });
    expect((await call('POST', '/api/ai/ask', { question: '  ' })).body.error).toBe('Type your question first.');
    reply = { question: 'lot', lot: '2311-B', what: '', from: '', to: '', name: '', service: '' };
    const r = await call('POST', '/api/ai/ask', { question: 'Who had lot 2311-B?' });
    expect(r.status).toBe(200);
    expect(r.body.pick).toMatchObject({ question: 'lot', lot: '2311-B' });
    expect(r.body.today).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(last.messages).toHaveLength(1);
    expect(last.messages[0].content).toMatch(/^Today: \d{4}-\d{2}-\d{2} \(\w+day\)\nQuestion: Who had lot 2311-B\?$/);
  });
  it('the month in words: the report and the month before, the team by first name; a made-up number is refused', async () => {
    const month = new Date().toISOString().slice(0, 7);
    const rep = (await call('GET', `/api/reports/month?month=${month}`)).body;
    reply = { text: `Takings were ${rep.takings} with ${rep.appointments} appointments.` };
    const ok = await call('POST', '/api/ai/month', { month, lang: 'fr' });
    expect(ok.status).toBe(200);
    expect(ok.body.text).toBe(reply.text);
    const sent = last.messages[0].content;
    expect(sent).toMatch(/^Language: French/);
    expect(sent).toMatch(/"this_month"/);
    expect(sent).toMatch(/"month_before"/);
    for (const a of rep.artists) if (a.artist.includes(' ')) expect(sent).not.toContain(a.artist);
    expect(sent).not.toMatch(/staff_id|client_id|client_name/);
    reply = { text: 'Takings went up 987654%.' };
    const bad = await call('POST', '/api/ai/month', { month });
    expect(bad.status).toBe(502);
    expect(bad.body.error).toBe('The summary had a number that is not in the report. Press In plain words again.');
    expect((await call('POST', '/api/ai/month', { month: 'soon' })).body.error).toBe('Choose a month.');
  });
});
