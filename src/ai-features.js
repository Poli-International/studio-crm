// The AI features (1.0.70, BYOK A), on top of src/ai.js. Each is off until its switch is on in Settings, AI.
// - Write a message: a draft in the client's language, for a booking or an enquiry, or a reply to a message the
//   studio pastes in. The client's name, email and phone never go to the provider: the AI writes {client} and the
//   first name is put back here. A person reads and changes the draft, then sends it from their own app.
// - How do I...?: an answer from the user guide only, in the CRM's language, with the section it comes from.
// - Read a document (1.0.71): an invoice, a certificate or an autoclave printout, photo or PDF. The fields come back
//   to a check screen; nothing is saved until a person presses Save (src/lots.js, src/compliance.js, server.js).
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { withoutMoney } from './bookings.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LANG_NAMES = { en: 'English', fr: 'French', it: 'Italian', de: 'German', es: 'Spanish', nl: 'Dutch', pt: 'Brazilian Portuguese', th: 'Thai' };
export const KINDS = {
  reply: 'A reply to the message they sent (pasted below).',
  reminder: 'A reminder of their next appointment.',
  deposit: 'A request for the deposit that books their appointment.',
  aftercare: 'A short, kind message after their visit, pointing to the aftercare instructions they were given.',
  reschedule: 'A message to change the date or time of their appointment, offering free times.',
  other: 'A message about what the studio describes below.',
};
const firstName = (n) => String(n || '').trim().split(/\s+/)[0] || '';
const localTime = (iso) => { const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleDateString('sv') + ' ' + d.toTimeString().slice(0, 5); };

// The times already booked from today, for the next two weeks: no names, only when and how long.
export function bookedTimes(appointments, now = new Date()) {
  const end = new Date(now.getTime() + 14 * 864e5);
  return appointments
    .filter((a) => !a.archived && !['cancelled', 'no-show'].includes(a.status) && new Date(a.datetime) >= now && new Date(a.datetime) < end)
    .sort((a, b) => new Date(a.datetime) - new Date(b.datetime))
    .map((a) => `${localTime(a.datetime)}, ${Number(a.duration_minutes) || 60} min`);
}

// The guide in a language, cut into its ## sections (numbered from 1).
export function guideSections(lang) {
  const file = lang && lang !== 'en' ? path.join(ROOT, 'docs', 'user-guide', lang + '.md') : path.join(ROOT, 'docs', 'USER-GUIDE.md');
  const md = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : fs.readFileSync(path.join(ROOT, 'docs', 'USER-GUIDE.md'), 'utf8');
  return md.replace(/\r\n/g, '\n').split(/\n(?=## )/).filter((p) => p.startsWith('## '))
    .map((p, i) => ({ n: i + 1, title: p.split('\n')[0].slice(3).trim(), text: p }));
}

// a tool's settings as its page sends them, kept short: at most 20 settings of 60 choices. A setting keeps its place
// in the page's list as its key (f0, f1...), even when one before it is dropped: the page sets them back by place.
export function wordFields(raw) {
  const s = (x, n) => String(x == null ? '' : x).trim().slice(0, n);
  const num = (x) => (x === '' || x == null || !Number.isFinite(Number(x)) ? null : Number(x));
  return (Array.isArray(raw) ? raw : []).slice(0, 20).map((f, i) => {
    const out = { key: 'f' + i, label: s(f && f.label, 120) || 'Setting ' + (i + 1) };
    if (Array.isArray(f && f.options)) out.options = f.options.slice(0, 60).map((o) => ({ v: s(o && o.v, 80), t: s(o && o.t, 120) })).filter((o) => o.v);
    else { out.min = num(f && f.min); out.max = num(f && f.max); }
    return out;
  }).filter((f) => !f.options || f.options.length);
}

export const READ_KINDS = ['invoice', 'certificate', 'autoclave', 'inklabel', 'receipt', 'packet', 'collection', 'service'];
const MIMES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf'];
const norm = (s) => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
// An invoice line's item in stock: the same code, else the same name; none means a new item.
export function matchItem(line, items) {
  const code = norm(line.code), name = norm(line.name);
  return (code && items.find((i) => norm(i.sku) === code)) || (name && items.find((i) => norm(i.name) === name)) || null;
}

// 1.0.74, Ask the records: the AI only chooses which of these questions was asked and fills its blanks; the screen
// gets the answer from the CRM's own lists, with the person's own access (js/ai-ask.js). The AI never sees a record.
export const QUESTIONS = ['lot', 'piercings_due', 'appointments', 'lots_expiring', 'stock_low', 'compliance_due', 'enquiries_open', 'none'];
const isDay = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !isNaN(Date.parse(d));
export function cleanPick(p) {
  const out = { question: QUESTIONS.includes(p.question) ? p.question : 'none', lot: String(p.lot || '').trim(), what: p.what || 'both',
    from: isDay(p.from) ? p.from : '', to: isDay(p.to) ? p.to : '', name: String(p.name || '').trim(), service: String(p.service || '').trim() };
  if (out.from && out.to && out.from > out.to) [out.from, out.to] = [out.to, out.from];
  if (out.question === 'lot' && !out.lot) out.question = 'none';
  return out;
}

// 1.0.74, The month in plain words: every number in the text must be one of the report's (Thai digits counted too).
// ponytail: a number written in words ("twelve") is not checked, and a small made-up number can match a real one
// (a count, the month); the check stops invented totals and percentages, the person reads the rest.
const NUMBER = /\d+(?:[ \u00a0\u202f]\d{3})*(?:[.,']\d+)*/g;
export function strayNumbers(text, facts) {
  const known = new Set((JSON.stringify(facts).match(/\d+(?:\.\d+)?/g) || []).map((n) => Number(n)));
  const western = String(text).replace(/[๐-๙]/g, (d) => String(d.charCodeAt(0) - 0x0E50));
  return (western.match(NUMBER) || []).filter((raw) => {
    const s = raw.replace(/[ \u00a0\u202f']/g, '');
    const ways = [s.replace(/,/g, ''), s.replace(/\./g, '').replace(',', '.'), s.replace(/[.,]/g, '')];
    return !ways.some((w) => known.has(Number(w)) || known.has(Math.round(Number(w))));
  });
}

// deps: { ai (installAi's), sqlite, inventory (), appointments (), clients (), staff (), studio () -> { name, phone }, monthReport (month), today () }
// 1.0.75, Message to enquiry: a name, e-mail or phone the AI gives is kept only when it is in the message itself,
// so an invented contact can never reach the form. The language must be one of the CRM's.
export function cleanIntake(f, message) {
  const text = String(message || '').toLowerCase(), digits = (s) => String(s || '').replace(/\D/g, '');
  const inText = (v) => { v = String(v || '').trim(); return v && text.includes(v.toLowerCase()) ? v : ''; };
  const phone = String(f.phone || '').trim();
  return { name: inText(f.name), email: inText(f.email),
    phone: digits(phone).length >= 6 && digits(message).includes(digits(phone)) ? phone : '',
    language: ['en', 'fr', 'it', 'de', 'es', 'nl', 'pt', 'th'].includes(f.language) ? f.language : '',
    wants: String(f.wants || '').trim(), source: String(f.source || '').trim(), notes: String(f.notes || '').trim() };
}

export function installAiFeatures(app, deps) {
  const { ai } = deps;
  const off = (feature, res) => {
    if (ai.on(feature)) return false;
    res.status(400).json({ error: {
      message: 'Switch on Write a message in Settings, AI first.', help: 'Switch on How do I...? in Settings, AI first.',
      invoice: 'Switch on Read an invoice in Settings, AI first.', certificate: 'Switch on Read a certificate in Settings, AI first.',
      autoclave: 'Switch on Read an autoclave printout in Settings, AI first.', inklabel: 'Switch on Read an ink label in Settings, AI first.',
      receipt: 'Switch on Read a receipt in Settings, AI first.', ask: 'Switch on Ask the records in Settings, AI first.',
      month: 'Switch on The month in plain words in Settings, AI first.', tidy: 'Switch on Tidy a note in Settings, AI first.',
      translate: 'Switch on Translate a sheet in Settings, AI first.', intake: 'Switch on Message to enquiry in Settings, AI first.',
      packet: 'Switch on Read a jewellery packet in Settings, AI first.', collection: 'Switch on Read a sharps collection note in Settings, AI first.',
      service: 'Switch on Read a repair invoice in Settings, AI first.', words: 'Switch on Say it in words in Settings, AI first.' }[feature] });
    return true;
  };
  const fail = (res, e) => res.status(e.status || 502).json({ error: e.message });

  // which features are on, for the screens (no settings, no key)
  app.get('/api/ai/features', (req, res) => res.json(Object.fromEntries(['message', 'help', ...READ_KINDS, 'ask', 'month', 'tidy', 'translate', 'intake', 'words'].map((k) => [k, ai.on(k)]))));

  app.post('/api/ai/read', async (req, res) => {
    const b = req.body || {};
    if (!READ_KINDS.includes(b.kind)) return res.status(400).json({ error: 'Choose what to read.' });
    if (off(b.kind, res)) return;
    const f = b.file || {};
    if (!MIMES.includes(f.mime) || typeof f.data !== 'string' || !f.data) return res.status(400).json({ error: 'Choose a photo (JPEG, PNG or WebP) or a PDF.' });
    if (f.data.length > 14e6) return res.status(400).json({ error: 'The file is too big: 10 MB at most.' });
    try {
      const r = await ai.ask(b.kind, { ...ai.promptOf(b.kind), user: [{ mime: f.mime, data: f.data }, { text: 'Read this document.' }], maxTokens: 8000 });
      const fields = r.data;
      if (b.kind === 'invoice') {
        fields.lines = fields.lines.map((l) => { const m = matchItem(l, deps.inventory ? deps.inventory() : []); return { ...l, item_id: m ? m.id : null, item_name: m ? m.name : '' }; });
      }
      res.json({ fields, cost: r.cost, log_id: r.log_id });
    } catch (e) { fail(res, e); }
  });

  app.post('/api/ai/draft', async (req, res) => {
    if (off('message', res)) return;
    const b = req.body || {};
    if (!KINDS[b.kind]) return res.status(400).json({ error: 'Choose what to write.' });
    const pasted = String(b.pasted || '').trim().slice(0, 4000);
    const note = String(b.note || '').trim().slice(0, 1000);
    if (b.kind === 'reply' && !pasted) return res.status(400).json({ error: 'Paste the message they sent first.' });
    if (b.kind === 'other' && !note) return res.status(400).json({ error: 'Say what the message is about.' });

    // who it is for: an enquiry, or a client and their next (or last) appointment
    let person = null, facts = [];
    const staffName = (id) => firstName((deps.staff().find((s) => Number(s.id) === Number(id)) || {}).name);
    const apptFacts = (v, a = !req.may || req.may('finance') ? v : withoutMoney(v)) => [`Appointment: ${localTime(a.datetime)}, ${Number(a.duration_minutes) || 60} min`, a.service_type && `Service: ${a.service_type}`,
      a.staff_id && staffName(a.staff_id) && `With: ${staffName(a.staff_id)}`, Number(a.estimated_price || a.price) > 0 && `Price: ${Number(a.estimated_price || a.price)}`,
      Number(a.deposit_paid) > 0 && `Deposit paid: ${Number(a.deposit_paid)}`].filter(Boolean);
    if (b.enquiry_id) {
      const e = deps.sqlite.prepare('SELECT * FROM enquiries WHERE id = ?').get(Number(b.enquiry_id));
      if (!e) return res.status(404).json({ error: 'Enquiry not found' });
      person = { name: e.name, email: e.email, phone: e.phone, language: e.language };
      facts = [`An enquiry, at the stage: ${e.stage || 'enquiry'}`, e.wants && `What they want: ${e.wants}`, e.source && `They wrote through: ${e.source}`,
        e.consultation_at && `Consultation: ${localTime(e.consultation_at)}`, e.estimate != null && `Estimate: ${e.estimate}`, e.quote != null && `Quote: ${e.quote}`,
        e.deposit != null && `Deposit asked: ${e.deposit}`].filter(Boolean);
      const a = e.appointment_id && deps.appointments().find((x) => x.id === e.appointment_id);
      if (a) facts = facts.concat(apptFacts(a));
    } else if (b.client_id) {
      const c = deps.clients().find((x) => Number(x.id) === Number(b.client_id) && !x.archived);
      if (!c) return res.status(404).json({ error: 'Client not found' });
      person = { name: c.name, email: c.email, phone: c.phone, language: c.language };
      const mine = deps.appointments().filter((a) => Number(a.client_id) === c.id && !a.archived && !['cancelled', 'no-show'].includes(a.status));
      const next = mine.filter((a) => new Date(a.datetime) >= new Date()).sort((x, y) => new Date(x.datetime) - new Date(y.datetime))[0];
      const last = mine.filter((a) => new Date(a.datetime) < new Date()).sort((x, y) => new Date(y.datetime) - new Date(x.datetime))[0];
      if (next) facts = ['Their next appointment:'].concat(apptFacts(next));
      else if (last) facts = ['Their last visit:'].concat(apptFacts(last));
      else facts = ['No appointment on file.'];
    } else return res.status(400).json({ error: 'Choose a client or an enquiry.' });

    const lang = LANG_NAMES[b.lang] ? b.lang : (LANG_NAMES[person.language] ? person.language : 'en');
    const st = ai.settings(), studio = deps.studio();
    const user = [
      `Write: ${KINDS[b.kind]}`,
      `Language: ${LANG_NAMES[lang]}`,
      `Studio: ${studio.name || 'the studio'}${studio.phone ? ', phone ' + studio.phone : ''}`,
      studio.currency && `Money is in: ${studio.currency}`,
      '', 'About this person:', ...facts,
      '', "The studio's prices and hours (use only these):", st.studio_facts || '(none given)',
      '', 'Times already booked in the next two weeks:', ...(bookedTimes(deps.appointments()).length ? bookedTimes(deps.appointments()) : ['(none)']),
      ...(note ? ['', 'What the studio wants to add:', note] : []),
      ...(pasted ? ['', 'Their message:', pasted] : []),
    ].filter((l) => typeof l === 'string').join('\n');
    try {
      const r = await ai.ask('message', { ...ai.promptOf('message'), user, maxTokens: 3000 });
      const name = firstName(person.name);
      const put = (t) => String(t).split('{client}').join(name);
      res.json({ draft: { subject: put(r.data.subject), body: put(r.data.body), to_email: person.email || '', to_phone: person.phone || '', channel: person.email ? 'email' : 'phone' },
        missing: r.data.missing, lang, cost: r.cost, log_id: r.log_id });
    } catch (e) { fail(res, e); }
  });

  app.post('/api/ai/help', async (req, res) => {
    if (off('help', res)) return;
    const q = String((req.body || {}).question || '').trim().slice(0, 500);
    if (!q) return res.status(400).json({ error: 'Type your question first.' });
    const lang = LANG_NAMES[(req.body || {}).lang] ? req.body.lang : 'en';
    const sections = guideSections(lang);
    const user = [`Language: ${LANG_NAMES[lang]}`, `Question: ${q}`, '', 'The user guide, section by section:',
      ...sections.map((s) => `[${s.n}] ${s.text}`)].join('\n');
    try {
      const r = await ai.ask('help', { ...ai.promptOf('help'), user, maxTokens: 2000 });
      const sec = sections.find((s) => s.n === r.data.section);
      res.json({ found: r.data.found && !!sec, answer: r.data.answer, section: sec ? sec.n : 0, title: sec ? sec.title : '', cost: r.cost, log_id: r.log_id });
    } catch (e) { fail(res, e); }
  });

  app.post('/api/ai/ask', async (req, res) => {
    if (off('ask', res)) return;
    const q = String((req.body || {}).question || '').trim().slice(0, 300);
    if (!q) return res.status(400).json({ error: 'Type your question first.' });
    const today = deps.today ? deps.today() : new Date().toLocaleDateString('sv');
    const weekday = new Date(today + 'T12:00:00Z').toLocaleDateString('en', { weekday: 'long', timeZone: 'UTC' });
    try {
      const r = await ai.ask('ask', { ...ai.promptOf('ask'), user: `Today: ${today} (${weekday})\nQuestion: ${q}`, maxTokens: 1500 });
      res.json({ pick: cleanPick(r.data), today, cost: r.cost, log_id: r.log_id });
    } catch (e) { fail(res, e); }
  });

  // 1.0.75, Tidy a note: a dictated or typed note made clean; nothing saved here, the person saves it as usual
  app.post('/api/ai/tidy', async (req, res) => {
    if (off('tidy', res)) return;
    const text = String((req.body || {}).text || '').trim().slice(0, 4000);
    if (!text) return res.status(400).json({ error: 'Dictate or type the note first.' });
    try {
      const r = await ai.ask('tidy', { ...ai.promptOf('tidy'), user: text, maxTokens: 3000 });
      const stray = strayNumbers(r.data.text, { text });
      if (stray.length) {
        console.log(`[ai] a tidied note was blocked: numbers not in the note: ${stray.join(', ')}`);
        return res.status(502).json({ error: 'The tidied note had a number that was not in yours. Press Tidy with AI again.' });
      }
      res.json({ text: r.data.text, cost: r.cost, log_id: r.log_id });
    } catch (e) { fail(res, e); }
  });

  // 1.0.75, Translate a sheet: the English aftercare sheet into another of the CRM's languages, as a draft for the
  // editor; saved by the person, marked "not checked by a native speaker" until they tick it (server.js PATCH)
  app.post('/api/ai/translate', async (req, res) => {
    if (off('translate', res)) return;
    const b = req.body || {};
    const t = (deps.aftercareTemplates ? deps.aftercareTemplates() : []).find((x) => String(x.id) === String(b.template_id));
    if (!t) return res.status(400).json({ error: 'Choose an aftercare sheet' });
    if (!LANG_NAMES[b.lang] || b.lang === 'en') return res.status(400).json({ error: 'Choose the language to translate into first.' });
    const sheet = { title: t.title || '', description: t.description || '', steps: t.steps || [] };
    try {
      const r = await ai.ask('translate', { ...ai.promptOf('translate'), user: `Into: ${LANG_NAMES[b.lang]}\n\n${JSON.stringify(sheet, null, 1)}`, maxTokens: 6000 });
      const stray = strayNumbers(JSON.stringify(r.data), sheet);
      if (r.data.steps.length !== sheet.steps.length || stray.length) {
        console.log(`[ai] a translation was blocked: ${r.data.steps.length} steps for ${sheet.steps.length}; numbers not in the sheet: ${stray.join(', ')}`);
        return res.status(502).json({ error: 'The translation changed a step or a number. Press Translate with AI again.' });
      }
      res.json({ ...r.data, cost: r.cost, log_id: r.log_id });
    } catch (e) { fail(res, e); }
  });

  // 1.0.75, Message to enquiry: a pasted message fills the new-enquiry form, to check; nothing saved here
  app.post('/api/ai/intake', async (req, res) => {
    if (off('intake', res)) return;
    const text = String((req.body || {}).text || '').trim().slice(0, 6000);
    if (!text) return res.status(400).json({ error: 'Paste the message first.' });
    try {
      const r = await ai.ask('intake', { ...ai.promptOf('intake'), user: text, maxTokens: 3000 });
      res.json({ fields: cleanIntake(r.data, text), cost: r.cost, log_id: r.log_id });
    } catch (e) { fail(res, e); }
  });

  // 1.0.76, Say it in words: a tool's own settings, chosen from a sentence. The page sends the settings it shows
  // (lists, number boxes, groups of choice buttons); the answer can only be one of their choices, or nothing.
  app.post('/api/ai/words', async (req, res) => {
    if (off('words', res)) return;
    const b = req.body || {};
    const text = String(b.text || '').trim().slice(0, 1000);
    if (!text) return res.status(400).json({ error: 'Say what the job is first.' });
    const fields = wordFields(b.fields);
    if (!fields.length) return res.status(400).json({ error: 'This tool has no settings to fill.' });
    const schema = { type: 'object', additionalProperties: false, required: fields.map((f) => f.key),
      properties: Object.fromEntries(fields.map((f) => [f.key, f.options ? { type: 'string', enum: [...f.options.map((o) => o.v), ''] } : { type: ['number', 'null'] }])) };
    const list = fields.map((f) => `- ${f.key}: ${f.label}` + (f.options ? `. Choices: ${f.options.map((o) => `"${o.v}" = ${o.t}`).join('; ')}`
      : `. A number${f.min != null ? ` from ${f.min}` : ''}${f.max != null ? ` to ${f.max}` : ''}`)).join('\n');
    try {
      const r = await ai.ask('words', { ...ai.promptOf('words'), schema, user: `Tool: ${String(b.tool || '').slice(0, 80)}\nSettings:\n${list}\n\nDescription: ${text}`, maxTokens: 2000 });
      const set = {};
      for (const f of fields) {
        const v = r.data[f.key];
        if (f.options ? v !== '' && f.options.some((o) => o.v === v) : typeof v === 'number' && (f.min == null || v >= f.min) && (f.max == null || v <= f.max)) set[f.key] = v;
      }
      res.json({ set, cost: r.cost, log_id: r.log_id });
    } catch (e) { fail(res, e); }
  });

  app.post('/api/ai/month', async (req, res) => {
    if (off('month', res)) return;
    const b = req.body || {};
    const month = String(b.month || '');
    const now = deps.monthReport(month);
    if (now.error) return res.status(400).json({ error: now.error });
    if (!now.appointments && !now.takings && !now.orders) return res.status(400).json({ error: 'Nothing is recorded for this month yet.' });
    const [y, m] = month.split('-').map(Number);
    const before = deps.monthReport(new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7));
    // the team by first name only; no client in the report
    const named = (r) => ({ ...r, artists: r.artists.map(({ staff_id, ...a }) => ({ ...a, artist: firstName(a.artist) })) });
    const facts = { this_month: named(now), month_before: named(before) };
    const lang = LANG_NAMES[b.lang] ? b.lang : 'en';
    const studio = deps.studio();
    try {
      const r = await ai.ask('month', { ...ai.promptOf('month'), maxTokens: 2000,
        user: [`Language: ${LANG_NAMES[lang]}`, studio.currency && `Money is in: ${studio.currency}`, '', JSON.stringify(facts, null, 1)].filter(Boolean).join('\n') });
      const stray = strayNumbers(r.data.text, facts);
      if (stray.length) {
        console.log(`[ai] a month summary was blocked: numbers not in the report: ${stray.join(', ')}`);
        return res.status(502).json({ error: 'The summary had a number that is not in the report. Press In plain words again.' });
      }
      res.json({ text: r.data.text, cost: r.cost, log_id: r.log_id });
    } catch (e) { fail(res, e); }
  });

  // A person used the draft: their name goes on its line of the AI log.
  app.post('/api/ai/accepted', (req, res) => {
    const b = req.body || {};
    if (!Number(b.log_id)) return res.status(400).json({ error: 'Which draft?' });
    ai.accepted(b.log_id, (req.me && req.me.name) || String(b.who || 'Someone at the studio'));   // the person signed in (security audit 2026-12-20)
    res.json({ ok: true });
  });
}
