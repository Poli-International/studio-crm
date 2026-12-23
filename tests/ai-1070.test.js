import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { schemaError, sentSchema, addressError, nextSettings, publicSettings, costOf, promptOf } from '../src/ai.js';
import { bookedTimes, guideSections } from '../src/ai-features.js';
import { needOf } from '../src/access.js';

// 1.0.70: AI with the studio's own key, the foundation (BYOK 0).
describe('1.0.70, by themselves', () => {
  const schema = promptOf('test').schema;
  it('an answer is checked against the schema of its feature', () => {
    expect(schemaError(schema, { ok: true, words: 'Hello' })).toBe('');
    expect(schemaError(schema, { ok: 'yes', words: 'Hello' })).toMatch(/ok is not boolean/);
    expect(schemaError(schema, { ok: true })).toMatch(/words is missing/);
    expect(schemaError(schema, { ok: true, words: 'x', extra: 1 })).toMatch(/extra is not expected/);
    expect(schemaError(schema, { ok: true, words: 'x'.repeat(201) })).toMatch(/too long/);
    expect(schemaError({ type: 'array', items: { enum: ['a', 'b'] } }, ['a', 'c'])).toMatch(/\[1\] is not one of/);
  });
  it('every prompt starts with the shared rules', () => {
    const p = promptOf('test');
    expect(p.system).toMatch(/describe, never diagnose/);
    expect(p.system).toMatch(/medical-grade PP-R plastic/);
    expect(p.system).toMatch(/connection test/);
  });
  it('the key goes only to https, or to plain http on this computer', () => {
    expect(addressError('https://api.openai.com/v1')).toBe('');
    expect(addressError('http://localhost:11434/v1')).toBe('');
    expect(addressError('http://127.0.0.1:1234/v1')).toBe('');
    expect(addressError('http://192.168.1.20:11434/v1')).toMatch(/https/);
    expect(addressError('ftp://x')).toMatch(/https/);
    expect(addressError('not an address')).toMatch(/not a web address/);
  });
  it('settings: the key is sealed and never in what a browser sees; a new provider brings its address and model', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'crm-ai-unit-'));
    const { settings } = nextSettings({}, { key: 'sk-secret-999', cap: 3 }, dir);
    expect(settings.key_sealed).toBeTruthy();
    expect(JSON.stringify(settings)).not.toContain('sk-secret-999');
    const pub = publicSettings(settings);
    expect(pub.key_set).toBe(true);
    expect(pub.key_sealed).toBeUndefined();
    expect(nextSettings(settings, { provider: 'gemini' }, dir).settings.model).toBe('');   // 1.0.73: saved without a model, to list the models
    const g = nextSettings(settings, { provider: 'gemini', model: 'gemini-test' }, dir).settings;
    expect(g.base_url).toBe('https://generativelanguage.googleapis.com/v1beta/openai');
    expect(g.key_sealed).toBe(settings.key_sealed);   // an empty key keeps the saved one
    expect(nextSettings(settings, { forget_key: true }, dir).settings.key_sealed).toBeUndefined();
    expect(nextSettings(settings, { provider: 'nobody' }, dir).error).toMatch(/provider/);
    expect(nextSettings(settings, { cap: -1 }, dir).error).toMatch(/cap/);
    expect(nextSettings(settings, { provider: 'custom', base_url: 'http://example.com/v1', model: 'm' }, dir).error).toMatch(/https/);
  });
  it('the cost: the known Claude prices, or the prices the studio entered', () => {
    expect(costOf({ model: 'claude-haiku-5-5' }, 1000, 200)).toBe(0.0002);
    expect(costOf({ model: 'other', price_in: 1, price_out: 2 }, 1e6, 1e6)).toBe(3);
    expect(costOf({ model: 'other' }, 1e6, 1e6)).toBe(0);
  });
  it('the schema sent to a provider has no length or number limits (Claude refuses them); they go in the description', () => {
    const sent = sentSchema(promptOf('help').schema);
    expect(JSON.stringify(sent)).not.toMatch(/"(maxLength|minimum)"/);
    expect(sent.properties.answer.description).toBe('{maxLength: 1500}');
    expect(sent.required).toEqual(['found', 'answer', 'section']);
    expect(schemaError(promptOf('help').schema, { found: true, answer: 'x', section: -1 })).toMatch(/out of range/);
  });
  it('the booked times sent: when and how long, never who; cancelled ones and past ones left out', () => {
    const now = new Date('2026-12-14T10:00:00');
    const t = bookedTimes([{ datetime: '2026-12-15T14:00:00', duration_minutes: 90, client_id: 1 }, { datetime: '2026-12-15T16:00:00', status: 'cancelled' },
      { datetime: '2026-12-13T14:00:00' }, { datetime: '2027-01-30T14:00:00' }], now);
    expect(t).toEqual(['2026-12-15 14:00, 90 min']);
    expect(guideSections('fr').length).toBe(guideSections('en').length);
  });
  it('Settings, AI is for administrators only', () => {
    expect(needOf('GET', '/api/ai/settings')).toEqual(['admin']);
    expect(needOf('PUT', '/api/ai/settings')).toEqual(['admin']);
    expect(needOf('POST', '/api/ai/test')).toEqual(['admin']);
    expect(needOf('GET', '/api/ai/usage')).toEqual(['admin']);
    expect(needOf('POST', '/api/ai/draft')).toEqual(['clients']);
    expect(needOf('POST', '/api/ai/accepted')).toEqual(['clients']);
    expect(needOf('POST', '/api/ai/help')).toEqual(['any']);
    expect(needOf('GET', '/api/ai/features')).toEqual(['any']);
  });
});

// A pretend provider on this computer: Anthropic's /v1/messages and the OpenAI-style /v1/chat/completions.
const FAKE = 3489;
let fake, mode = 'ok', last = null;
const answerText = (body) => {
  const all = JSON.stringify(body);
  if (all.includes('Call the person {client}')) return JSON.stringify({ subject: 'Votre projet', body: 'Bonjour {client}, merci pour votre message.', missing: ['opening hours'] });
  if (all.includes('Answer from the user guide')) return JSON.stringify({ found: true, answer: 'Settings, Backup, Back up now.', section: 2 });
  return mode === 'badshape' ? '{"ok":"yes"}' : JSON.stringify({ ok: true, words: 'Bonjour à toute l\'équipe' });
};
const startFake = () => new Promise((resolve) => {
  fake = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      const body = raw ? JSON.parse(raw) : {};
      last = { url: req.url, headers: req.headers, body };
      const send = (status, j) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(j)); };
      if (req.url === '/v1/messages') {
        if (req.headers['x-api-key'] !== 'sk-ant-test-123' && req.headers.authorization !== 'Bearer sk-ant-test-123') return send(401, { type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } });
        // like the real API: limits in a structured-output schema are a 400
        if (/"(maxLength|minLength|minimum|maximum)"/.test(JSON.stringify(body.output_config || {}))) return send(400, { type: 'error', error: { type: 'invalid_request_error', message: 'unsupported schema' } });
        return send(200, { id: 'msg_1', type: 'message', role: 'assistant', model: body.model,
          content: mode === 'refusal' ? [] : [{ type: 'text', text: answerText(body) }],
          stop_reason: mode === 'refusal' ? 'refusal' : 'end_turn', stop_sequence: null, usage: { input_tokens: 1000, output_tokens: 200 } });
      }
      if (req.url === '/v1/chat/completions') {
        if (req.headers.authorization !== 'Bearer sk-oa-456') return send(401, { error: { message: 'bad key' } });
        if (mode === 'noschema' && body.response_format) return send(400, { error: { message: 'response_format not supported' } });
        return send(200, { choices: [{ index: 0, message: { role: 'assistant', content: answerText(body) }, finish_reason: 'stop' }], usage: { prompt_tokens: 500, completion_tokens: 100 } });
      }
      send(404, {});
    });
  }).listen(FAKE, '127.0.0.1', resolve);
});

const PORT = 3488;
const base = `http://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let dir, proc;
const call = async (method, p, body) => {
  const res = await fetch(base + p, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch (e) { /* not JSON */ }
  return { status: res.status, body: json, text };
};
const start = async () => {
  proc = spawn(process.execPath, ['server.js'], { cwd: path.resolve(__dirname, '..'), stdio: 'ignore',
    env: { ...process.env, PORT: String(PORT), HTTPS_PORT: '0', STUDIO_CRM_TRIAL: '', STUDIO_CRM_OPEN: '', STUDIO_CRM_UPDATE_FEED: 'http://127.0.0.1:9/no-feed',
      SQLITE_DB_PATH: path.join(dir, 'studio.sqlite'), STUDIO_CRM_STORAGE: path.join(dir, 'storage') } });
  for (let i = 0; !(await fetch(base).then(() => true, () => false)); i++) { if (i > 80) throw new Error('The CRM did not start'); await sleep(300); }
  await call('POST', '/api/access/skip');
};
const stop = async () => { proc.kill('SIGTERM'); await new Promise((r) => proc.on('exit', r)); await sleep(300); };
beforeAll(async () => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'crm-1070-')); await startFake(); await start(); }, 60000);
afterAll(async () => { if (proc) await stop(); fake.close(); try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { /* Windows */ } });

describe('1.0.70 on the running CRM, with a pretend provider', () => {
  const KEY = 'sk-ant-test-123';
  it('asleep with no key: the test call says to enter a key', async () => {
    const s = (await call('GET', '/api/ai/settings')).body;
    expect(s).toMatchObject({ provider: 'anthropic', model: 'claude-haiku-5-5', key_set: false, cap: 5, month_cost: 0 });
    const t = await call('POST', '/api/ai/test', { lang: 'fr' });
    expect(t.status).toBe(400);
    expect(t.body.error).toMatch(/Enter the key/);
  });
  it('Anthropic: the key is saved, the test answers in the language asked, with the rules and the schema sent', async () => {
    const s = await call('PUT', '/api/ai/settings', { key: KEY, base_url: `http://127.0.0.1:${FAKE}` });
    expect(s.status).toBe(200);
    expect(s.body.key_set).toBe(true);
    const t = await call('POST', '/api/ai/test', { lang: 'fr' });
    expect(t.status).toBe(200);
    expect(t.body).toMatchObject({ ok: true, words: 'Bonjour à toute l\'équipe', cost: 0.0002 });
    expect(last.url).toBe('/v1/messages');
    expect(last.body.model).toBe('claude-haiku-5-5');
    expect(last.body.output_config.format.type).toBe('json_schema');
    expect(last.body.system).toMatch(/describe, never diagnose/);
    expect(last.body.messages[0].content).toMatch(/French/);
  });
  it('the key never reaches a browser, and is not in the database file as it is', async () => {
    for (const p of ['/api/ai/settings', '/api/ai/usage']) expect((await call('GET', p)).text).not.toContain(KEY);
    await sleep(500);
    for (const f of fs.readdirSync(dir).filter((x) => x.startsWith('studio.sqlite'))) {
      expect(fs.readFileSync(path.join(dir, f)).includes(Buffer.from(KEY))).toBe(false);
    }
  });
  it('a refusal, a wrong shape and a wrong key each say so plainly, and never show the key', async () => {
    mode = 'refusal';
    let t = await call('POST', '/api/ai/test', {});
    expect(t.status).toBe(502);
    expect(t.body.error).toMatch(/declined/);
    mode = 'badshape';
    t = await call('POST', '/api/ai/test', {});
    expect(t.body.error).toMatch(/wrong shape \(answer\.words is missing\)/);
    mode = 'ok';
    await call('PUT', '/api/ai/settings', { key: 'sk-ant-wrong-000' });
    t = await call('POST', '/api/ai/test', {});
    expect(t.body.error).toMatch(/refused the key/);
    expect(t.text).not.toContain('sk-ant-wrong-000');
    await call('PUT', '/api/ai/settings', { key: KEY });
  });
  it('the AI log: each call with its tokens and cost, never its content; the month total adds up', async () => {
    const u = (await call('GET', '/api/ai/usage')).body;
    expect(u.calls.map((c) => c.outcome)).toEqual(['error', 'error', 'refused', 'ok']);
    expect(u.calls[3]).toMatchObject({ feature: 'test', provider: 'anthropic', model: 'claude-haiku-5-5', tokens_in: 1000, tokens_out: 200, cost: 0.0002 });
    expect(JSON.stringify(u)).not.toContain('Bonjour');
    expect(u.month_cost).toBe(0.0006);   // the refusal and the wrong shape were billed too
  });
  it('at the monthly cap the AI stops and says why', async () => {
    await call('PUT', '/api/ai/settings', { cap: 0.0005 });
    const t = await call('POST', '/api/ai/test', {});
    expect(t.status).toBe(409);
    expect(t.body.error).toMatch(/spending cap is reached/);
    await call('PUT', '/api/ai/settings', { cap: 0 });
    expect((await call('POST', '/api/ai/test', {})).body.error).toMatch(/Set a monthly spending cap/);
    await call('PUT', '/api/ai/settings', { cap: 5 });
  });
  it('an OpenAI-style provider: its address, its model, its prices; a provider without a schema still works', async () => {
    const s = await call('PUT', '/api/ai/settings', { provider: 'custom', base_url: `http://127.0.0.1:${FAKE}/v1`, model: 'test-model', price_in: 1, price_out: 2, key: 'sk-oa-456' });
    expect(s.status).toBe(200);
    let t = await call('POST', '/api/ai/test', { lang: 'th' });
    expect(t.status).toBe(200);
    expect(t.body.cost).toBe(0.0007);
    expect(last.url).toBe('/v1/chat/completions');
    expect(last.headers.authorization).toBe('Bearer sk-oa-456');
    expect(last.body.response_format.type).toBe('json_schema');
    mode = 'noschema';
    t = await call('POST', '/api/ai/test', {});
    expect(t.status).toBe(200);
    expect(last.body.response_format).toBeUndefined();
    mode = 'ok';
  });
  it('a plain http address elsewhere is refused; Forget the key puts the AI back to sleep', async () => {
    expect((await call('PUT', '/api/ai/settings', { base_url: 'http://example.com/v1' })).status).toBe(400);
    const s = (await call('PUT', '/api/ai/settings', { forget_key: true })).body;
    expect(s.key_set).toBe(false);
    expect((await call('POST', '/api/ai/test', {})).body.error).toMatch(/Enter the key/);
  });
  it('the settings and the log are kept across a restart', async () => {
    await stop(); await start();
    expect((await call('GET', '/api/ai/settings')).body).toMatchObject({ provider: 'custom', model: 'test-model', key_set: false });
    expect((await call('GET', '/api/ai/usage')).body.calls.length).toBe(6);
  }, 60000);
});

// 1.0.70, BYOK A: Write a message, and How do I...?
describe('1.0.70, the AI features', () => {
  const KEY = 'sk-ant-test-123';
  let enq;
  it('off until switched on, even with a key', async () => {
    await call('PUT', '/api/ai/settings', { provider: 'anthropic', key: KEY, base_url: `http://127.0.0.1:${FAKE}` });
    expect((await call('GET', '/api/ai/features')).body).toEqual({ message: false, help: false, invoice: false, certificate: false, autoclave: false, inklabel: false, receipt: false, ask: false, month: false, tidy: false, translate: false, intake: false, packet: false, collection: false, service: false, words: false });
    enq = (await call('POST', '/api/enquiries', { name: 'Marie Dupont', email: 'marie@example.com', phone: '0811111111', language: 'fr', wants: 'Small rose on the wrist', source: 'Instagram' })).body;
    const d = await call('POST', '/api/ai/draft', { kind: 'reply', enquiry_id: enq.id, pasted: 'How much?' });
    expect(d.status).toBe(400);
    expect(d.body.error).toMatch(/Switch on Write a message/);
    const s = (await call('PUT', '/api/ai/settings', { features: { message: true, help: true, nothing: true }, studio_facts: 'Small tattoo from 3000 THB.' })).body;
    expect(s.features).toEqual({ message: true, help: true });
    expect(s.studio_facts).toBe('Small tattoo from 3000 THB.');
    expect((await call('GET', '/api/ai/features')).body).toEqual({ message: true, help: true, invoice: false, certificate: false, autoclave: false, inklabel: false, receipt: false, ask: false, month: false, tidy: false, translate: false, intake: false, packet: false, collection: false, service: false, words: false });
  });
  it('a reply to an enquiry: in their language, with the prices, never their name, email or phone; the first name put back here', async () => {
    const d = await call('POST', '/api/ai/draft', { kind: 'reply', enquiry_id: enq.id, pasted: 'Hi, how much for a small rose?' });
    expect(d.status).toBe(200);
    expect(d.body.draft).toMatchObject({ subject: 'Votre projet', body: 'Bonjour Marie, merci pour votre message.', to_email: 'marie@example.com', to_phone: '0811111111' });
    expect(d.body.missing).toEqual(['opening hours']);
    expect(d.body.lang).toBe('fr');
    const sent = last.body.messages[0].content;
    expect(sent).toMatch(/Language: French/);
    expect(sent).toMatch(/Small tattoo from 3000 THB/);
    expect(sent).toMatch(/Hi, how much for a small rose\?/);
    expect(sent).toMatch(/Small rose on the wrist/);
    for (const secret of ['Marie', 'Dupont', 'marie@example.com', '0811111111']) expect(JSON.stringify(last.body)).not.toContain(secret);
    expect(JSON.stringify(last.body.output_config)).not.toMatch(/"maxLength"/);
    // a person used it: their name on its line of the log
    expect((await call('POST', '/api/ai/accepted', { log_id: d.body.log_id, who: 'Anna' })).status).toBe(200);
    expect((await call('GET', '/api/ai/usage')).body.calls[0]).toMatchObject({ feature: 'message', outcome: 'ok', accepted_by: 'Anna' });
  });
  it('a draft needs what it is about, and someone it is for', async () => {
    expect((await call('POST', '/api/ai/draft', { kind: 'reply', enquiry_id: enq.id })).body.error).toMatch(/Paste the message/);
    expect((await call('POST', '/api/ai/draft', { kind: 'nonsense', enquiry_id: enq.id })).body.error).toMatch(/Choose what to write/);
    expect((await call('POST', '/api/ai/draft', { kind: 'reminder' })).body.error).toMatch(/Choose a client or an enquiry/);
    expect((await call('POST', '/api/ai/draft', { kind: 'reminder', client_id: 99999 })).status).toBe(404);
  });
  it('How do I...?: an answer from the user guide, with the section it comes from, in the language asked', async () => {
    const h = await call('POST', '/api/ai/help', { question: 'How do I make a backup?', lang: 'de' });
    expect(h.status).toBe(200);
    expect(h.body).toMatchObject({ found: true, answer: 'Settings, Backup, Back up now.', section: 2, title: guideSections('de')[1].title });
    const sent = last.body.messages[0].content;
    expect(sent).toMatch(/Language: German/);
    expect(sent).toMatch(/\[1\] ## /);
    expect(sent).not.toMatch(/Marie/);
    expect((await call('POST', '/api/ai/help', { question: '  ' })).body.error).toMatch(/Type your question/);
  });
});
