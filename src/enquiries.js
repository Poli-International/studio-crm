// Enquiries (1.0.66, plan F): a person who asked about a tattoo or a piercing, before they are a client.
// Stages: enquiry -> consultation -> quote -> deposit -> booked, or lost (with why). An enquiry needs only a
// name and a way to reach them. The consultation's price estimate becomes the quote. When the booking is saved
// the person becomes a client (the same client when the email or phone is already on file) and the enquiry
// keeps the link. Each stage has a message in the 8 languages (src/email.js TEXTS e_*); the CRM prepares it,
// the studio sends it from its own email, WhatsApp or LINE (public/js/compose-message.js).
import { TEXTS, LANGS, fill } from './email.js';

export const STAGES = ['enquiry', 'consultation', 'quote', 'deposit', 'booked', 'lost'];

export const ENQUIRY_TABLE = `CREATE TABLE IF NOT EXISTS enquiries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT,
  phone TEXT,
  language TEXT,
  wants TEXT,                 -- what they asked for, in their words
  source TEXT,                -- where they found the studio
  stage TEXT DEFAULT 'enquiry',
  consultation_at TEXT,
  estimate REAL,              -- the price estimate at the consultation
  quote REAL,                 -- the price given; the estimate when not changed
  deposit REAL,               -- the deposit asked
  deposit_paid REAL,          -- what was paid
  lost_reason TEXT,
  client_id INTEGER,
  appointment_id INTEGER,
  notes TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
)`;

const FIELDS = ['name', 'email', 'phone', 'language', 'wants', 'source', 'stage', 'consultation_at', 'estimate', 'quote', 'deposit',
  'deposit_paid', 'lost_reason', 'notes'];
const AMOUNTS = new Set(['estimate', 'quote', 'deposit', 'deposit_paid']);
const text = (v) => String(v == null ? '' : v).trim();

// The checked changes, or { error }. `old` is the enquiry before (null for a new one).
export function cleanEnquiry(body, old = null) {
  const out = {};
  for (const k of FIELDS) {
    if (body[k] === undefined) continue;
    if (AMOUNTS.has(k)) {
      if (body[k] === null || body[k] === '') { out[k] = null; continue; }
      const n = Number(body[k]);
      if (!Number.isFinite(n) || n < 0) return { error: 'An amount must be a number of 0 or more.' };
      out[k] = Math.round(n * 100) / 100;
    } else out[k] = text(body[k]).slice(0, k === 'notes' || k === 'wants' ? 4000 : 300) || null;
  }
  const next = { ...(old || {}), ...out };
  if (!next.name) return { error: 'Give the name of the person.' };
  if (!next.email && !next.phone) return { error: 'Give an email or a phone number to reach them.' };
  if (next.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(next.email)) return { error: 'The email address is not valid.' };
  if (!STAGES.includes(next.stage || 'enquiry')) return { error: 'The stage must be one of: ' + STAGES.join(', ') };
  if (out.stage === 'booked' && !(old && old.appointment_id)) return { error: 'Book the appointment to move it to Booked.' };
  if (out.stage === 'lost' && !next.lost_reason) return { error: 'Say why it was lost.' };
  if (next.language && !LANGS.includes(next.language)) out.language = null;
  if (next.consultation_at && Number.isNaN(Date.parse(next.consultation_at))) return { error: 'The consultation date is not a valid date.' };
  // the estimate becomes the quote, until the quote is changed by hand
  if (out.estimate !== undefined && (!old || old.quote == null || old.quote === old.estimate) && out.quote === undefined) out.quote = out.estimate;
  return { changes: out };
}


// The message for the enquiry's stage, in their language (or the studio's). Lost: none.
export function stageMessage(e, ctx, appointment = null) {
  const kind = { enquiry: 'e_enquiry', consultation: 'e_consultation', quote: 'e_quote', deposit: 'e_deposit', booked: 'e_booked' }[e.stage || 'enquiry'];
  if (!kind) return null;
  const lang = LANGS.includes(e.language) ? e.language : (LANGS.includes(ctx.lang) ? ctx.lang : 'en');
  const T = TEXTS[lang] || TEXTS.en;
  const loc = lang === 'en' ? 'en-GB' : lang;
  const when = new Date((appointment && appointment.datetime) || e.consultation_at || '');
  const ok = !Number.isNaN(when.getTime());
  const amount = kind === 'e_deposit' ? e.deposit : e.quote;
  const v = {
    client: text(e.name).split(/\s+/)[0] || text(e.name), studio: ctx.studio || 'the studio', phone: ctx.phone || '',
    wants: text(e.wants) || T.e_your_project,
    amount: amount == null ? '' : ctx.money(amount),
    date: ok ? when.toLocaleDateString(loc, { weekday: 'long', day: 'numeric', month: 'long' }) : '',
    time: ok ? when.toLocaleTimeString(loc, { hour: '2-digit', minute: '2-digit' }) : '',
    linkline: ctx.link ? '\n' + ctx.link : '',
  };
  const [subject, body] = T[kind];
  return { subject: fill(subject, v), body: fill(body, v), to_email: e.email || '', to_phone: e.phone || '', channel: e.email ? 'email' : 'phone' };
}

// deps: { clients (the array), newClientId (), appointments (), ctx () for the messages, log, save () }
export function installEnquiries(app, sqlite, deps) {
  sqlite.exec(ENQUIRY_TABLE);
  const get = (id) => sqlite.prepare('SELECT * FROM enquiries WHERE id = ?').get(Number(id));
  const apptOf = (e) => (e && e.appointment_id ? deps.appointments().find((a) => a.id === e.appointment_id) || null : null);
  const write = (id, changes) => {
    const keys = Object.keys(changes);
    if (keys.length) sqlite.prepare(`UPDATE enquiries SET ${keys.map((k) => k + ' = ?').join(', ')}, updated_at = CURRENT_TIMESTAMP WHERE id = ?`)
      .run(...keys.map((k) => changes[k]), Number(id));
  };

  app.get('/api/enquiries', (req, res) => res.json(sqlite.prepare('SELECT * FROM enquiries ORDER BY updated_at DESC, id DESC').all()));

  app.post('/api/enquiries', (req, res) => {
    const c = cleanEnquiry({ ...(req.body || {}), stage: undefined });
    if (c.error) return res.status(400).json({ error: c.error });
    const keys = Object.keys(c.changes);
    const r = sqlite.prepare(`INSERT INTO enquiries (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`).run(...keys.map((k) => c.changes[k]));
    deps.log({ category: 'client', action: 'ENQUIRY', title: `New enquiry: ${c.changes.name}`, details: c.changes.wants || '', badgeColor: 'purple' });
    res.status(201).json(get(r.lastInsertRowid));
  });

  app.patch('/api/enquiries/:id', (req, res) => {
    const old = get(req.params.id);
    if (!old) return res.status(404).json({ error: 'Enquiry not found' });
    const c = cleanEnquiry(req.body || {}, old);
    if (c.error) return res.status(400).json({ error: c.error });
    write(old.id, c.changes);
    res.json(get(old.id));
  });

  app.delete('/api/enquiries/:id', (req, res) => {
    const old = get(req.params.id);
    if (!old) return res.status(404).json({ error: 'Enquiry not found' });
    sqlite.prepare('DELETE FROM enquiries WHERE id = ?').run(old.id);
    res.json({ ok: true });
  });

  // The message of its stage, ready to send from the studio's own app.
  app.post('/api/enquiries/:id/message', (req, res) => {
    const e = get(req.params.id);
    if (!e) return res.status(404).json({ error: 'Enquiry not found' });
    // a message with a hole in it: say what is missing (1.0.98)
    if (e.stage === 'consultation' && !e.consultation_at) return res.status(400).json({ error: 'Choose the consultation date and time first.' });
    if ({ quote: e.quote, deposit: e.deposit }[e.stage] === null) return res.status(400).json({ error: 'Enter the amount first.' });
    const m = stageMessage(e, deps.ctx(), apptOf(e));
    if (!m) return res.status(400).json({ error: 'There is no message for a lost enquiry.' });
    res.json({ compose: m });
  });

  // Before the booking form opens: the person becomes a client (the one on file with the same email or phone).
  app.post('/api/enquiries/:id/client', (req, res) => {
    const e = get(req.params.id);
    if (!e) return res.status(404).json({ error: 'Enquiry not found' });
    const clients = deps.clients();
    const digits = (p) => String(p || '').replace(/\D/g, '');
    let c = e.client_id && clients.find((x) => x.id === e.client_id && !x.archived);
    if (!c) c = clients.find((x) => !x.archived && ((e.email && text(x.email).toLowerCase() === e.email.toLowerCase())
      || (digits(e.phone).length >= 6 && digits(x.phone) === digits(e.phone))));
    if (!c) {
      c = { id: deps.newClientId(), name: e.name, email: e.email || '', phone: e.phone || '', language: e.language || '',
        notes: e.wants ? 'Enquiry: ' + e.wants : '', created_at: new Date().toISOString() };
      clients.push(c);
      deps.log({ category: 'client', action: 'CREATED', title: `New Client: ${c.name}`, details: 'From an enquiry', badgeColor: 'purple' });
    }
    write(e.id, { client_id: c.id });
    deps.save();
    res.json({ client: c, enquiry: get(e.id) });
  });

  // A client's enquiries: the linked ones, and those never booked, with their email, or their name and phone. These stayed
  // after the client was erased, and were not in the file of what the studio holds on them (1.0.99).
  const ofClient = (client) => {
    const low = (v) => text(v).trim().toLowerCase(), digits = (v) => String(v || '').replace(/\D/g, '');
    return sqlite.prepare('SELECT * FROM enquiries').all().filter((e) => (e.client_id ? Number(e.client_id) === Number(client.id)
      : (low(e.email) && low(e.email) === low(client.email)) || (low(e.name) === low(client.name) && digits(e.phone).length >= 6 && digits(e.phone) === digits(client.phone))));
  };

  // Called by POST /api/appointments when the booking came from an enquiry.
  return {
    booked(id, appt) {
      const e = get(id);
      if (!e) return;
      write(e.id, { stage: 'booked', appointment_id: appt.id, client_id: appt.client_id || e.client_id });
    },
    ofClient,
    eraseClient: (client) => { const del = sqlite.prepare('DELETE FROM enquiries WHERE id = ?'); ofClient(client).forEach((e) => del.run(e.id)); },
  };
}
