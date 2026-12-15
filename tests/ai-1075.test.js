import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promptOf, sentSchema } from '../src/ai.js';
import { needOf } from '../src/access.js';
import { cleanIntake } from '../src/ai-features.js';
import { aftercareText } from '../src/aftercare-texts.js';
import { sheetFinder } from '../src/email.js';

// 1.0.75, BYOK C part 2: Tidy a note, Translate a sheet (marked until checked), Message to enquiry.
describe('1.0.75, by themselves', () => {
  it('the three schemas go to a provider without limits, every field required', () => {
    for (const k of ['tidy', 'translate', 'intake']) {
      const { schema } = promptOf(k);
      expect(JSON.stringify(sentSchema(schema))).not.toMatch(/"(maxLength|minimum|maxItems)"/);
      expect(schema.required.sort()).toEqual(Object.keys(schema.properties).sort());
    }
  });
  it('a message to an enquiry: a name, e-mail or phone not in the message is dropped; the language is one of the CRM\'s', () => {
    const msg = 'Hi! Mali here, I want a small lotus on my wrist. mail me: mali.s@example.com or +66 81 234 5678';
    expect(cleanIntake({ name: 'Mali', email: 'mali.s@example.com', phone: '+66 81 234 5678', language: 'en', wants: 'lotus' }, msg))
      .toMatchObject({ name: 'Mali', email: 'mali.s@example.com', phone: '+66 81 234 5678', language: 'en' });
    expect(cleanIntake({ name: 'Mali Srisuk', email: 'mali@gmail.com', phone: '+66 99 999 9999', language: 'jp' }, msg))
      .toMatchObject({ name: '', email: '', phone: '', language: '' });
    expect(cleanIntake({ phone: '0812345678' }, 'call 081-234-5678').phone).toBe('0812345678');
  });
  it('a translation nobody has checked is marked, in the printed and e-mailed sheet', () => {
    const t = { id: 'tattoo', title: 'Care', description: '', steps: ['Wash 2 times a day.'], translations: { fr: { title: 'Soins', steps: ['Laver 2 fois par jour.'], unchecked: true } } };
    expect(aftercareText(t, 'fr').unchecked).toBe(true);
    expect(aftercareText(t, 'en').unchecked).toBe(false);
    expect(sheetFinder([t])({ service_type: 'Tattoo' }, 'fr').unchecked).toBe(true);
  });
  it('who may: a note and a message as for clients, a sheet as for forms', () => {
    expect(needOf('POST', '/api/ai/tidy')).toEqual(needOf('POST', '/api/enquiries'));
    expect(needOf('POST', '/api/ai/intake')).toEqual(needOf('POST', '/api/enquiries'));
    expect(needOf('POST', '/api/ai/translate')).toEqual(needOf('PATCH', '/api/aftercare/templates/:id'));
  });
});

const FAKE = 3501;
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
const PORT = 3500;
const base = `http://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let dir, proc;
const call = async (method, p, body) => {
  const res = await fetch(base + p, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, body: await res.json().catch(() => null) };
};
beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'crm-1075-'));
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

describe('1.0.75 on the running CRM, with a pretend provider', () => {
  it('off until switched on, each with its own message', async () => {
    expect((await call('POST', '/api/ai/tidy', { text: 'x' })).body.error).toBe('Switch on Tidy a note in Settings, AI first.');
    expect((await call('POST', '/api/ai/translate', { template_id: 'tattoo', lang: 'fr' })).body.error).toBe('Switch on Translate a sheet in Settings, AI first.');
    expect((await call('POST', '/api/ai/intake', { text: 'x' })).body.error).toBe('Switch on Message to enquiry in Settings, AI first.');
    await call('PUT', '/api/ai/settings', { features: { tidy: true, translate: true, intake: true } });
  });
  it('Tidy: only the note is sent; a number that was not in it is refused', async () => {
    const note = 'so um 3RL on the wrist, lot 2311-B, ehm gave aftercare sheet, come back in 6 weeks';
    reply = { text: '3RL on the wrist, lot 2311-B.\nAftercare sheet given.\nBack in 6 weeks.' };
    const ok = await call('POST', '/api/ai/tidy', { text: note });
    expect(ok.status).toBe(200);
    expect(ok.body.text).toBe(reply.text);
    expect(last.messages).toEqual([{ role: 'user', content: note }]);
    reply = { text: '3RL on the wrist, lot 2311-B. Back in 8 weeks.' };
    const bad = await call('POST', '/api/ai/tidy', { text: note });
    expect(bad.status).toBe(502);
    expect(bad.body.error).toBe('The tidied note had a number that was not in yours. Press Tidy with AI again.');
  });
  it('Translate: the English sheet goes; a missing step is refused; saved, it is marked until someone ticks Checked', async () => {
    const tpl = (await call('GET', '/api/aftercare/templates')).body.find((t) => t.id === 'tattoo');
    expect((await call('POST', '/api/ai/translate', { template_id: 'tattoo', lang: 'en' })).body.error).toBe('Choose the language to translate into first.');
    reply = { title: 'Soins', description: 'Desc', steps: tpl.steps.slice(1) };
    expect((await call('POST', '/api/ai/translate', { template_id: 'tattoo', lang: 'fr' })).body.error).toBe('The translation changed a step or a number. Press Translate with AI again.');
    reply = { title: 'Soins', description: tpl.description, steps: tpl.steps };
    const ok = await call('POST', '/api/ai/translate', { template_id: 'tattoo', lang: 'fr' });
    expect(ok.status).toBe(200);
    expect(last.messages[0].content).toMatch(/^Into: French\n/);
    expect(last.messages[0].content).toContain(tpl.steps[0]);
    let saved = await call('PATCH', '/api/aftercare/templates/tattoo', { lang: 'fr', title: 'Soins', steps: tpl.steps, checked: false });
    expect(saved.body.find((t) => t.id === 'tattoo').translations.fr.unchecked).toBe(true);
    saved = await call('PATCH', '/api/aftercare/templates/tattoo', { lang: 'fr', checked: true });
    expect(saved.body.find((t) => t.id === 'tattoo').translations.fr.unchecked).toBeUndefined();
  });
  it('Message to enquiry: the fields come back cleaned, nothing is saved', async () => {
    const before = (await call('GET', '/api/enquiries')).body.length;
    reply = { name: 'Tom', email: 'tom@invented.example', phone: '', language: 'fr', wants: 'Un petit lotus au poignet', source: 'Instagram', notes: 'Budget 150' };
    const r = await call('POST', '/api/ai/intake', { text: "Bonjour, c'est Tom, je vous ai vu sur Instagram. Un petit lotus au poignet ? Budget 150" });
    expect(r.status).toBe(200);
    expect(r.body.fields).toMatchObject({ name: 'Tom', email: '', language: 'fr', wants: 'Un petit lotus au poignet' });
    expect((await call('GET', '/api/enquiries')).body.length).toBe(before);
  });
});
