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

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LANG_NAMES = { en: 'English', fr: 'French', it: 'Italian', de: 'German', es: 'Spanish', nl: 'Dutch', pt: 'Portuguese', th: 'Thai' };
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

export const READ_KINDS = ['invoice', 'certificate', 'autoclave', 'inklabel', 'receipt'];
const MIMES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf'];
const norm = (s) => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
// An invoice line's item in stock: the same code, else the same name; none means a new item.
export function matchItem(line, items) {
  const code = norm(line.code), name = norm(line.name);
  return (code && items.find((i) => norm(i.sku) === code)) || (name && items.find((i) => norm(i.name) === name)) || null;
}

// deps: { ai (installAi's), sqlite, inventory (), appointments (), clients (), staff (), studio () -> { name, phone } }
export function installAiFeatures(app, deps) {
  const { ai } = deps;
  const off = (feature, res) => {
    if (ai.on(feature)) return false;
    res.status(400).json({ error: {
      message: 'Switch on Write a message in Settings, AI first.', help: 'Switch on How do I...? in Settings, AI first.',
      invoice: 'Switch on Read an invoice in Settings, AI first.', certificate: 'Switch on Read a certificate in Settings, AI first.',
      autoclave: 'Switch on Read an autoclave printout in Settings, AI first.', inklabel: 'Switch on Read an ink label in Settings, AI first.',
      receipt: 'Switch on Read a receipt in Settings, AI first.' }[feature] });
    return true;
  };
  const fail = (res, e) => res.status(e.status || 502).json({ error: e.message });

  // which features are on, for the screens (no settings, no key)
  app.get('/api/ai/features', (req, res) => res.json(Object.fromEntries(['message', 'help', ...READ_KINDS].map((k) => [k, ai.on(k)]))));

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
    const apptFacts = (a) => [`Appointment: ${localTime(a.datetime)}, ${Number(a.duration_minutes) || 60} min`, a.service_type && `Service: ${a.service_type}`,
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

  // A person used the draft: their name goes on its line of the AI log.
  app.post('/api/ai/accepted', (req, res) => {
    const b = req.body || {};
    if (!Number(b.log_id)) return res.status(400).json({ error: 'Which draft?' });
    ai.accepted(b.log_id, String(b.who || 'Someone at the studio'));
    res.json({ ok: true });
  });
}
