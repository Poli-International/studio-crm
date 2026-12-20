import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn } from 'node:child_process';
import net from 'node:net';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { due, windowOf, messageFor, sentKey, BALANCE_TIMES, nextSettings, publicSettings, seal, unseal, sheetFinder, TEXTS, LANGS, DEFAULTS, plainError } from '../src/email.js';
import { needOf } from '../src/access.js';

// Reminders, aftercare and healing check-ins that go out by themselves (1.0.59), from the studio's own
// email account. Clients without email are on the To send today list.
const H = 3600e3, D = 24 * H;
const on = { ...DEFAULTS, host: 'smtp.example.com', from_email: 'studio@example.com', pass_sealed: 'x', user: 'u',
  reminder: { on: true, hours: 24 }, aftercare: { on: true, hours: 2 }, checkin: { on: true, days: 7 } };
const now = Date.parse('2026-12-20T10:00:00Z');

describe('what is due, and when', () => {
  const ann = { id: 1, name: 'Ann Lee', email: 'ann@example.com', phone: '+66 81 000 0001' };
  const bob = { id: 2, name: 'Bob Kim', phone: '+66 81 000 0002' };              // no email
  const cat = { id: 3, name: 'Cat Ng', email: 'cat@example.com', email_ok: false }; // said no to emails, no phone
  const people = { 1: ann, 2: bob, 3: cat };
  const of = (a) => people[a.client_id];
  const at = (offset, extra) => ({ id: Math.random(), client_id: 1, datetime: new Date(now + offset).toISOString(), status: 'scheduled', duration_minutes: 60, ...extra });

  it('a reminder inside its hours before, not earlier, not after the start', () => {
    expect(due(on, [at(10 * H)], of, now).map((d) => d.kind)).toEqual(['reminder']);
    expect(due(on, [at(30 * H)], of, now)).toEqual([]);
    expect(due(on, [at(-1 * H)], of, now)).toEqual([]);
  });

  it('once: an appointment that remembers it was sent gets nothing more', () => {
    expect(due(on, [at(10 * H, { sent: { reminder: '2026-12-20T09:00:00Z' } })], of, now)).toEqual([]);
  });

  it('aftercare and the check-in only after a completed session, inside their windows', () => {
    expect(due(on, [at(-4 * H, { status: 'completed' })], of, now).map((d) => d.kind)).toEqual(['aftercare']);
    expect(due(on, [at(-4 * H)], of, now)).toEqual([]);                              // not completed
    expect(due(on, [at(-8 * D, { status: 'completed' })], of, now).map((d) => d.kind)).toEqual(['checkin']);
    expect(due(on, [at(-40 * D, { status: 'completed' })], of, now)).toEqual([]);   // last month's clients get nothing
  });

  it('a switch off sends nothing of that kind', () => {
    expect(due({ ...on, reminder: { on: false, hours: 24 } }, [at(10 * H)], of, now)).toEqual([]);
  });

  it('by email when the client has one and agrees; by hand otherwise; nobody without a way to reach them', () => {
    const list = due(on, [at(10 * H), at(10 * H, { client_id: 2 }), at(10 * H, { client_id: 3 })], of, now);
    expect(list.map((d) => [d.client.name, d.by])).toEqual([['Ann Lee', 'email'], ['Bob Kim', 'hand'], ['Cat Ng', 'hand']]);
    expect(due({ ...on, host: '' }, [at(10 * H)], of, now)[0].by).toBe('hand');      // no account set up yet
  });

  it('an email that failed goes to the hand list with the reason', () => {
    const [d] = due(on, [at(10 * H, { sent_error: { reminder: 'The email server refused the address.' } })], of, now);
    expect(d.by).toBe('hand');
    expect(d.error).toBe('The email server refused the address.');
  });

  it('archived appointments and clients get nothing', () => {
    expect(due(on, [at(10 * H, { archived: true })], of, now)).toEqual([]);
    expect(due(on, [at(10 * H)], () => ({ ...ann, archived: true }), now)).toEqual([]);
  });

  it('windows', () => {
    expect(windowOf('reminder', at(0, { status: 'cancelled' }), on)).toBeNull();
    expect(windowOf('aftercare', { datetime: 'not a date', status: 'completed' }, on)).toBeNull();
  });
});

describe('the balance reminder (1.0.87, Henry)', () => {
  const s = { ...DEFAULTS, host: 'smtp.example.com', from_email: 'studio@example.com', balance: { on: true, days: 7 } };
  const ann = { id: 1, name: 'Ann Lee', email: 'ann@example.com', language: 'fr' };
  const due9 = Date.parse('2026-12-25T09:00:00');
  const appt = (extra) => ({ id: 7, client_id: 1, datetime: '2026-12-01T10:00:00Z', status: 'completed', balance_due: '2026-12-25', ...extra });
  const owes = (n) => () => n;
  it('from the day the rest is due, not before; nothing when nothing is owed, no due day, or the debt is cancelled', () => {
    expect(due(s, [appt()], () => ann, due9 - 3600e3, owes(30))).toEqual([]);
    expect(due(s, [appt()], () => ann, due9 + 3600e3, owes(30))).toMatchObject([{ kind: 'balance', by: 'email', owed: 30 }]);
    expect(due(s, [appt()], () => ann, due9 + 3600e3, owes(0))).toEqual([]);
    expect(due(s, [appt({ balance_due: null })], () => ann, due9 + 3600e3, owes(30))).toEqual([]);
    expect(due(s, [appt({ balance_cleared: true })], () => ann, due9 + 3600e3, owes(30))).toEqual([]);
    expect(due({ ...s, balance: { on: false, days: 7 } }, [appt()], () => ann, due9 + 3600e3, owes(30))).toEqual([]);
  });
  it('again every N days, three times at most, each remembered on its own', () => {
    const a = appt();
    const at = (day) => due(s, [a], () => ann, due9 + day * 864e5 + 3600e3, owes(30)).length;
    expect(at(0)).toBe(1); a.sent = { [sentKey('balance', a)]: 'x' };
    expect(at(1)).toBe(0); expect(at(7)).toBe(1); a.sent[sentKey('balance', a)] = 'x';
    expect(at(14)).toBe(1); a.sent[sentKey('balance', a)] = 'x';
    expect(Object.keys(a.sent)).toEqual(['balance', 'balance2', 'balance3']);
    expect(BALANCE_TIMES).toBe(3); expect(at(21)).toBe(0); expect(at(60)).toBe(0);
  });
  it('says what is owed and for which visit, in the client language', () => {
    const [d] = due(s, [appt()], () => ann, due9 + 3600e3, owes(30));
    const m = messageFor(d, { lang: 'en', studio: 'Ink Lab', phone: '555', money: (n) => n.toFixed(2) + ' €', sheetFor: () => null });
    expect(m.lang).toBe('fr');
    expect(m.body).toContain('30.00 €'); expect(m.body).toContain('Ink Lab'); expect(m.body).not.toMatch(/\{\w+\}/);
  });
  it('the setting: every 1 to 60 days, off by default', () => {
    expect(DEFAULTS.balance).toEqual({ on: false, days: 7 });
    expect(nextSettings({}, { balance: { on: true, days: '0' } }, os.tmpdir()).settings.balance).toEqual({ on: true, days: 1 });
    expect(nextSettings({}, { balance: { on: true, days: '999' } }, os.tmpdir()).settings.balance).toEqual({ on: true, days: 60 });
  });
});

describe('the message', () => {
  const ctx = { lang: 'en', studio: 'Ink House', phone: '02 123 4567', days: 7, sheetFor: () => ({ title: 'Tattoo care', description: 'Two weeks.', steps: ['Wash gently.', 'No swimming.'] }) };
  const a = { datetime: '2026-12-21T07:30:00Z', staff_name: 'Mia', service_type: 'Tattoo', status: 'scheduled' };

  it('in the client language, with the studio, the date, the artist and the phone', () => {
    const m = messageFor({ kind: 'reminder', appointment: a, client: { name: 'Ann Lee', language: 'fr' } }, ctx);
    expect(m.lang).toBe('fr');
    expect(m.subject).toContain('Ink House');
    expect(m.body).toMatch(/^Bonjour Ann,/);
    expect(m.body).toContain('avec Mia');
    expect(m.body).toContain('02 123 4567');
    expect(m.body).not.toMatch(/\{\w+\}/);
  });

  it('the studio language when the client has none; the aftercare sheet written in', () => {
    const m = messageFor({ kind: 'aftercare', appointment: a, client: { name: 'Bob' } }, { ...ctx, lang: 'th' });
    expect(m.lang).toBe('th');
    expect(m.body).toContain('1. Wash gently.');
  });

  it('every language has the three messages and no placeholder left unfilled', () => {
    for (const l of LANGS) for (const kind of ['reminder', 'aftercare', 'checkin', 'balance']) {
      const m = messageFor({ kind, appointment: a, client: { name: 'Ann', language: l } }, ctx);
      expect(m.subject + m.body, `${l} ${kind}`).not.toMatch(/\{\w+\}/);
    }
    expect(Object.keys(TEXTS).sort()).toEqual([...LANGS].sort());
  });

  it('picks the piercing sheet for a piercing', () => {
    const find = sheetFinder([{ id: 'tattoo', title: 'Tattoo', steps: [] }, { id: 'piercing', title: 'Piercing', steps: [] }]);
    expect(find({ service_type: 'Piercing - Helix' }, 'en').title).toBe('Piercing');
    expect(find({ service_type: 'Sleeve' }, 'en').title).toBe('Tattoo');
  });
});

describe('the settings', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'crm-mail-'));
  it('the password is kept sealed and never shown', () => {
    const { settings } = nextSettings({}, { host: 'smtp.gmail.com', port: '465', secure: true, user: 'me@gmail.com', password: 'app pass word', from_email: 'me@gmail.com' }, dir);
    expect(settings.pass_sealed).not.toContain('app pass word');
    expect(unseal(dir, settings.pass_sealed)).toBe('app pass word');
    expect(publicSettings(settings).pass_sealed).toBeUndefined();
    expect(publicSettings(settings).password_set).toBe(true);
    // an empty password keeps the saved one
    expect(nextSettings(settings, { password: '' }, dir).settings.pass_sealed).toBe(settings.pass_sealed);
    expect(unseal(dir, seal(dir, 'é ไทย'))).toBe('é ไทย');
  });
  it('refuses a sender that is not an address, a server name with spaces; keeps numbers in range', () => {
    expect(nextSettings({}, { from_email: 'studio' }, dir).error).toMatch(/not an email address/);
    expect(nextSettings({}, { host: 'smtp gmail com' }, dir).error).toMatch(/server name/);
    expect(nextSettings({}, { reminder: { on: true, hours: 9999 } }, dir).settings.reminder).toEqual({ on: true, hours: 168 });
  });
  it('plain reasons', () => {
    expect(plainError({ code: 'EAUTH' })).toMatch(/app password/);
    expect(plainError({ code: 'ECONNREFUSED' })).toMatch(/could not be reached/);
  });
  it('the email account is for administrators; the hand list for anyone who works with clients', () => {
    expect(needOf('GET', '/api/email/settings')).toEqual(['admin']);
    expect(needOf('POST', '/api/email/test')).toEqual(['admin']);
    expect(needOf('GET', '/api/client-messages/today')).toEqual(['any']);
    expect(needOf('POST', '/api/client-messages/done')).toEqual(['clients']);
  });
});

// ---------------------------------------------------------------------------------------------
// The real server, with a small mail server of our own that keeps what it receives
// ---------------------------------------------------------------------------------------------
const PORT = 3482, SMTP = 3483;
const base = `http://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const call = async (method, p, body) => {
  const res = await fetch(base + p, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  let json = null;
  try { json = await res.json(); } catch (e) { /* not JSON */ }
  return { status: res.status, body: json };
};
const received = [];
let proc, dir, smtp;

function fakeSmtp() {
  return net.createServer((sock) => {
    let data = false, buf = '';
    sock.write('220 fake ESMTP\r\n');
    sock.on('data', (chunk) => {
      buf += chunk.toString('utf8');
      let i;
      while ((i = data ? buf.indexOf('\r\n.\r\n') : buf.indexOf('\r\n')) !== -1) {
        if (data) { received.push(buf.slice(0, i)); buf = buf.slice(i + 5); data = false; sock.write('250 queued\r\n'); continue; }
        const line = buf.slice(0, i); buf = buf.slice(i + 2);
        if (/^EHLO/i.test(line)) sock.write('250-fake\r\n250 8BITMIME\r\n');
        else if (/^HELO/i.test(line)) sock.write('250 fake\r\n');
        else if (/^DATA/i.test(line)) { data = true; sock.write('354 go on\r\n'); }
        else if (/^QUIT/i.test(line)) { sock.end('221 bye\r\n'); }
        else sock.write('250 ok\r\n');
      }
    });
    sock.on('error', () => {});
  });
}

beforeAll(async () => {
  smtp = fakeSmtp();
  await new Promise((r) => smtp.listen(SMTP, '127.0.0.1', r));
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'crm-email-'));
  proc = spawn(process.execPath, ['server.js'], { cwd: path.resolve(__dirname, '..'), stdio: 'ignore',
    env: { ...process.env, PORT: String(PORT), HTTPS_PORT: '0', STUDIO_CRM_TRIAL: '', STUDIO_CRM_OPEN: '', STUDIO_CRM_UPDATE_FEED: 'http://127.0.0.1:9/no-feed',
      STUDIO_CRM_EMAIL_EVERY_MS: '700', SQLITE_DB_PATH: path.join(dir, 'studio.sqlite'), STUDIO_CRM_STORAGE: path.join(dir, 'storage') } });
  for (let i = 0; !(await fetch(base).then(() => true, () => false)); i++) { if (i > 80) throw new Error('The CRM did not start'); await sleep(300); }
  await call('POST', '/api/access/skip');
}, 60000);
afterAll(() => { if (proc) proc.kill(); if (smtp) smtp.close(); try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { /* Windows */ } });

describe('on the running CRM', () => {
  let ann, bob;
  const inHours = (h) => new Date(Date.now() + h * H).toISOString();

  it('nothing goes out while the demo studio is shown, even with an account set up', async () => {
    const s = await call('PUT', '/api/email/settings', { host: '127.0.0.1', port: SMTP, secure: false, from_email: 'studio@example.com', from_name: 'Ink House', lang: 'en',
      reminder: { on: true, hours: 24 }, aftercare: { on: false, hours: 2 }, checkin: { on: false, days: 7 } });
    expect(s.status).toBe(200);
    expect(s.body.password_set).toBe(false);
    await sleep(2000);
    expect(received).toEqual([]);                    // the demo has appointments tomorrow with sample emails
  });

  it('the test message reaches the studio address', async () => {
    const r = await call('POST', '/api/email/test');
    expect(r.status).toBe(200);
    expect(received.at(-1)).toContain('Studio CRM: test message');
    received.length = 0;
  });

  it('after Start with an empty studio: a reminder by email, once; a client without email on the hand list', async () => {
    expect((await call('POST', '/api/admin/start-empty')).status).toBe(200);
    ann = (await call('POST', '/api/clients', { name: 'Ann Lee', email: 'ann@example.com', language: 'fr' })).body;
    bob = (await call('POST', '/api/clients', { name: 'Bob Kim', phone: '+66 81 000 0002' })).body;
    const staffId = (await call('GET', '/api/staff')).body[0].id;
    for (const [c, h] of [[ann, 5], [bob, 8]]) expect((await call('POST', '/api/appointments', { client_id: c.id, staff_id: staffId, datetime: inHours(h), duration_minutes: 60, service_type: 'Tattoo' })).status).toBe(201);
    for (let i = 0; i < 30 && !received.length; i++) await sleep(300);
    expect(received).toHaveLength(1);
    expect(received[0]).toContain('ann@example.com');
    expect(received[0]).toMatch(/Subject: =\?UTF-8\?|Subject: Votre rendez-vous/);   // in French, as Ann asked
    await sleep(2000);
    expect(received).toHaveLength(1);                // not twice
    const today = (await call('GET', '/api/client-messages/today')).body;
    expect(today.map((m) => [m.client_name, m.kind])).toEqual([['Bob Kim', 'reminder']]);
    expect(today[0].body).toMatch(/^Hello Bob,/);
  });

  it('Sent takes it off the list', async () => {
    const [m] = (await call('GET', '/api/client-messages/today')).body;
    expect((await call('POST', '/api/client-messages/done', { appointment_id: m.appointment_id, kind: m.kind })).status).toBe(200);
    expect((await call('GET', '/api/client-messages/today')).body).toEqual([]);
  });

  it('a server that cannot be reached: the reason on the hand list, never the password in the answer', async () => {
    await call('PUT', '/api/email/settings', { host: '127.0.0.1', port: 9, user: 'me', password: 'secret-pass-1' });
    const s = (await call('GET', '/api/email/settings')).body;
    expect(JSON.stringify(s)).not.toContain('secret-pass-1');
    expect(s.password_set).toBe(true);
    const carl = (await call('POST', '/api/clients', { name: 'Carl Dee', email: 'carl@example.com' })).body;
    const staffId = (await call('GET', '/api/staff')).body[0].id;
    await call('POST', '/api/appointments', { client_id: carl.id, staff_id: staffId, datetime: inHours(11), duration_minutes: 60, service_type: 'Piercing' });
    let today = [];
    for (let i = 0; i < 40 && !today.length; i++) { await sleep(400); today = (await call('GET', '/api/client-messages/today')).body; }
    expect(today[0].client_name).toBe('Carl Dee');
    expect(today[0].error).toMatch(/could not be reached|did not answer in time/);   // Windows lets the connection hang, Linux refuses it
    expect(fs.readFileSync(path.join(dir, 'studio.sqlite')).includes(Buffer.from('secret-pass-1'))).toBe(false);
  }, 30000);
});
