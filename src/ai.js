// AI with the studio's own key (BYOK, 1.0.70). Asleep until a key is saved in Settings, AI.
// - The key is sealed in the database (src/email.js seal, the same as the email password) and never sent to a
//   browser: every call goes browser -> this computer (/api/ai/...) -> the provider.
// - Two connectors: Anthropic (its own SDK) and the "OpenAI-style" format (OpenAI, Gemini, OpenRouter, DeepSeek,
//   Mistral, Ollama and LM Studio on this computer).
// - Every answer is JSON checked against the feature's schema before anyone sees it; a person accepts it.
// - The AI log keeps the feature, the model, the tokens and the cost of each call, never its content.
// - A monthly spending cap: at the cap the AI stops and says why.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import Anthropic from '@anthropic-ai/sdk';
import { seal, unseal } from './email.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PROMPTS = path.join(HERE, 'ai-prompts');

// The providers offered in Settings. kind = the connector. A model and an address can always be changed.
export const PROVIDERS = {
  anthropic: { kind: 'anthropic', label: 'Anthropic (Claude)', base: '', model: 'claude-haiku-5-5' },
  gemini: { kind: 'openai', label: 'Google Gemini', base: 'https://generativelanguage.googleapis.com/v1beta/openai', model: '' },
  openai: { kind: 'openai', label: 'OpenAI', base: 'https://api.openai.com/v1', model: '' },
  openrouter: { kind: 'openai', label: 'OpenRouter', base: 'https://openrouter.ai/api/v1', model: '' },
  deepseek: { kind: 'openai', label: 'DeepSeek', base: 'https://api.deepseek.com/v1', model: '' },
  mistral: { kind: 'openai', label: 'Mistral', base: 'https://api.mistral.ai/v1', model: '' },
  local: { kind: 'openai', label: 'On this computer (Ollama)', base: 'http://localhost:11434/v1', model: '', keyless: true },
  lmstudio: { kind: 'openai', label: 'On this computer (LM Studio)', base: 'http://localhost:1234/v1', model: '', keyless: true },
  custom: { kind: 'openai', label: 'Other (OpenAI-style address)', base: '', model: '' },
};

// US dollars per million tokens, in and out, for the models whose price is known here (Anthropic, Dec 2026).
// Any other model: the studio enters its provider's prices, so the cap can count.
export const KNOWN_PRICES = {
  'claude-haiku-5-5': [0.10, 0.50],
  'claude-sonnet-5-5': [2, 10],
  'claude-opus-5-5': [4, 20],
};

// The features, each with its own switch, and what each one sends (shown beside the switch).
export const FEATURES = {
  message: { name: 'Write a message', claims: true,
    sends: "What you paste, the language, the service and date of the booking or enquiry, your prices and hours from the box below, and the times already booked in the next two weeks. The CRM never adds the client's name, email, phone or health notes (only what you paste goes as it is): it puts the first name back in on this computer." },
  help: { name: 'How do I...?', claims: true, sends: 'Your question and the user guide. Nothing about your clients.' },
  // 1.0.71: reading paperwork (reads: the model for documents, when one is chosen)
  invoice: { name: 'Read an invoice', reads: true, sends: 'The photo or PDF of the supplier invoice or delivery note. An invoice holds no client data.' },
  certificate: { name: 'Read a certificate', reads: true, sends: "The photo or PDF of the certificate. It holds the team member's name." },
  autoclave: { name: 'Read an autoclave printout', reads: true, sends: 'The photo of the printout. It holds no client data.' },
  // 1.0.72: into a tool's own box or form; the tool's code gives the verdict or keeps the expense
  inklabel: { name: 'Read an ink label', reads: true, sends: 'The photo of the ink bottle label or of the safety data sheet. It holds no client data.' },
  receipt: { name: 'Read a receipt', reads: true, sends: 'The photo or PDF of the receipt: the shop, what was bought and the amount. It holds no client data.' },
  // 1.0.76: into the Material Certification Checker, the Sharps Disposal Tracker and the Machine Maintenance Logbook
  packet: { name: 'Read a jewellery packet', reads: true, sends: 'The photo or PDF of the jewellery packet, label or supplier certificate. It holds no client data.' },
  collection: { name: 'Read a sharps collection note', reads: true, sends: 'The photo or PDF of the collection or consignment note. It holds no client data.' },
  service: { name: 'Read a repair invoice', reads: true, sends: 'The photo or PDF of the repair invoice or service sheet. It holds no client data.' },
  // 1.0.74: the AI chooses the question, the CRM answers; the month report's figures in words
  ask: { name: 'Ask the records', sends: "Your question and today's date, nothing else: the AI never sees a record. A client's name you type in the question goes with it." },
  month: { name: 'The month in plain words', sends: "The month report's figures for this month and the month before, with the team's first names. No client." },
  // 1.0.76: a tool's settings from a sentence; the tool calculates
  words: { name: 'Say it in words', sends: "What you type, and the names of the tool's settings and choices. Nothing from your records." },
  // 1.0.75: a note made clean; an aftercare sheet translated; a pasted message into a new enquiry
  tidy: { name: 'Tidy a note', sends: 'The note you dictated or typed, which can hold health details. Nothing else from the record.' },
  translate: { name: 'Translate a sheet', claims: true, sends: "The aftercare sheet's text, to translate. No client." },
  intake: { name: 'Message to enquiry', sends: "The message you paste: the person's name, contact details and what they would like." },
};

// Promises the CRM never lets a draft make (audit 7.8), in the 8 languages. "Medical-grade" is not here: the rules
// call BioFlex a medical-grade PP-R plastic.
const BANNED = [/hypo-?allerg|hipo-?alerg|ipoallerg|ไฮโปอัลเลอร์เจนิก/i, /guarantee|garanti|gegarandeerd|รับประกัน/i, /100\s*%\s*(safe|s[uû]r|sicur|sicher|segur|veilig)|ปลอดภัย\s*100/i, /risk-?free|sans risque|senza rischi|risikofrei|sin riesgo|sem risco|zonder risico|ไม่มีความเสี่ยง/i];
export function bannedIn(data) {
  const text = JSON.stringify(data);
  const hit = BANNED.map((r) => text.match(r)).find(Boolean);
  return hit ? hit[0] : '';
}

const DEFAULTS = { provider: 'anthropic', base_url: '', model: 'claude-haiku-5-5', price_in: null, price_out: null, cap: 5, features: {}, studio_facts: '',
  doc_model: '', doc_price_in: null, doc_price_out: null };   // doc_model empty: documents use the model above
const round = (n, d = 6) => Math.round(n * 10 ** d) / 10 ** d;

export const priceOf = (s) => KNOWN_PRICES[s.model] || [Number(s.price_in) || 0, Number(s.price_out) || 0];
export const costOf = (s, tin, tout) => { const [pi, po] = priceOf(s); return round((tin * pi + tout * po) / 1e6); };
// The settings a feature's call runs with: a reading feature takes the model for documents, when one is chosen.
export const modelFor = (s, feature) => ((FEATURES[feature] || {}).reads && s.doc_model
  ? { ...s, model: s.doc_model, price_in: s.doc_price_in, price_out: s.doc_price_out } : s);

// What a browser may see: everything but the key.
export const publicSettings = (s) => {
  const { key_sealed, ...rest } = { ...DEFAULTS, ...s };
  return { ...rest, key_set: !!key_sealed, price_known: !!KNOWN_PRICES[rest.model], doc_price_known: !rest.doc_model || !!KNOWN_PRICES[rest.doc_model] };
};

// An address the key may be sent to: https, or plain http to this computer only (Ollama, LM Studio, a test).
export function addressError(url) {
  let u;
  try { u = new URL(url); } catch (e) { return 'The address is not a web address.'; }
  if (u.protocol === 'https:') return '';
  if (u.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname)) return '';
  return 'The address must start with https:// (plain http only for a program on this computer).';
}

// The settings sent by Settings, AI: checked, then merged (an empty key keeps the saved one).
export function nextSettings(old, b, dataDir) {
  const n = { ...DEFAULTS, ...old, features: { ...((old || {}).features || {}) } };
  const str = (v, max) => String(v == null ? '' : v).trim().slice(0, max);
  if (b.provider !== undefined) {
    if (!PROVIDERS[b.provider]) return { error: 'Choose a provider from the list.' };
    if (b.provider !== n.provider) {   // a new provider starts from its own address and model
      n.provider = b.provider; n.base_url = PROVIDERS[b.provider].base; n.model = PROVIDERS[b.provider].model; n.doc_model = '';
    }
  }
  if (b.base_url !== undefined) n.base_url = str(b.base_url, 300).replace(/\/+$/, '');
  if (b.studio_facts !== undefined) n.studio_facts = str(b.studio_facts, 3000);
  if (b.model !== undefined) n.model = str(b.model, 120);
  if (b.doc_model !== undefined) n.doc_model = str(b.doc_model, 120);
  for (const k of ['price_in', 'price_out', 'doc_price_in', 'doc_price_out']) {
    if (b[k] === undefined) continue;
    if (b[k] === null || b[k] === '') { n[k] = null; continue; }
    const v = Number(b[k]);
    if (!(Number.isFinite(v) && v >= 0 && v < 10000)) return { error: 'A price must be a number of 0 or more.' };
    n[k] = v;
  }
  if (b.cap !== undefined) {
    const v = Number(b.cap);
    if (!(Number.isFinite(v) && v >= 0 && v < 100000)) return { error: 'The monthly cap must be a number of 0 or more.' };
    n.cap = v;
  }
  if (b.features && typeof b.features === 'object') {
    for (const [k, on] of Object.entries(b.features)) if (FEATURES[k]) n.features[k] = !!on;
  }
  if (b.forget_key) delete n.key_sealed;
  else if (typeof b.key === 'string' && b.key.trim()) n.key_sealed = seal(dataDir, b.key.trim().slice(0, 500));
  const kind = PROVIDERS[n.provider].kind;
  if (kind === 'openai' && !n.base_url) return { error: 'Enter the address of the provider.' };
  if (n.base_url) { const e = addressError(n.base_url); if (e) return { error: e }; }
  // no model yet is fine: List the models needs the key saved first; the model is asked for when the AI is used
  return { settings: n };
}

// A small JSON-schema check, for the parts the prompt schemas use: type, properties, required,
// additionalProperties false, enum, items, maxLength, minimum, maximum.
// The schema sent to a provider: Claude's structured output refuses (400) numeric and length limits, and so do
// some OpenAI-style services. They go into the field's description instead; schemaError still checks the answer
// against the full schema here.
const LIMITS = ['minimum', 'maximum', 'exclusiveMinimum', 'exclusiveMaximum', 'multipleOf', 'minLength', 'maxLength', 'maxItems'];
export function sentSchema(schema) {
  if (Array.isArray(schema)) return schema.map(sentSchema);
  if (!schema || typeof schema !== 'object') return schema;
  const out = {}, cut = [];
  for (const [k, v] of Object.entries(schema)) {
    if (LIMITS.includes(k) || (k === 'minItems' && v > 1)) cut.push(`${k}: ${v}`);
    else out[k] = k === 'properties' ? Object.fromEntries(Object.entries(v).map(([n, x]) => [n, sentSchema(x)])) : sentSchema(v);
  }
  if (cut.length) out.description = [schema.description, `{${cut.join(', ')}}`].filter(Boolean).join(' ');
  return out;
}

export function schemaError(schema, v, at = 'answer') {
  const t = schema.type;
  const is = { object: (x) => x && typeof x === 'object' && !Array.isArray(x), array: Array.isArray, string: (x) => typeof x === 'string',
    number: (x) => typeof x === 'number' && Number.isFinite(x), integer: Number.isInteger, boolean: (x) => typeof x === 'boolean', null: (x) => x === null };
  if (t && !(Array.isArray(t) ? t : [t]).some((k) => is[k] && is[k](v))) return `${at} is not ${Array.isArray(t) ? t.join(' or ') : t}`;
  if (schema.enum && !schema.enum.includes(v)) return `${at} is not one of ${schema.enum.join(', ')}`;
  if (typeof v === 'string' && schema.maxLength != null && v.length > schema.maxLength) return `${at} is too long`;
  if (typeof v === 'number' && ((schema.minimum != null && v < schema.minimum) || (schema.maximum != null && v > schema.maximum))) return `${at} is out of range`;
  if (is.array(v) && schema.items) {
    for (let i = 0; i < v.length; i++) { const e = schemaError(schema.items, v[i], `${at}[${i}]`); if (e) return e; }
  }
  if (is.object(v)) {
    for (const k of schema.required || []) if (!(k in v)) return `${at}.${k} is missing`;
    for (const [k, x] of Object.entries(v)) {
      const sub = (schema.properties || {})[k];
      if (!sub) { if (schema.additionalProperties === false) return `${at}.${k} is not expected`; continue; }
      const e = schemaError(sub, x, `${at}.${k}`); if (e) return e;
    }
  }
  return '';
}

// A feature's prompt: the shared rules first (src/ai-prompts/_rules.md), then its own text; its schema beside it.
export function promptOf(name) {
  const read = (f) => fs.readFileSync(path.join(PROMPTS, f), 'utf8').trim();
  return { system: read('_rules.md') + '\n\n' + read(name + '.md'), schema: JSON.parse(read(name + '.schema.json')) };
}

// A request's user message: a string, or parts { text } and { mime, data } (a photo or a PDF, base64).
const partsOf = (user) => (typeof user === 'string' ? [{ text: user }] : user);
const hasFile = (user) => partsOf(user).some((p) => p.data);
const NO_FILE = 'This model could not read the document. Try a photo, or a model that reads images (Settings, AI).';

class AiError extends Error { constructor(message, status = 502, outcome = 'error') { super(message); this.status = status; this.outcome = outcome; } }

// The two connectors. Each returns { text, tokens_in, tokens_out } or throws an AiError with a plain reason.
async function viaAnthropic(s, key, { system, user, schema, maxTokens }) {
  const client = new Anthropic({ apiKey: key, baseURL: s.base_url || undefined, timeout: 90000, maxRetries: 1 });
  let r;
  try {
    r = await client.messages.create({
      model: s.model, max_tokens: maxTokens, system,
      messages: [{ role: 'user', content: typeof user === 'string' ? user : partsOf(user).map((p) => (p.data == null ? { type: 'text', text: p.text }
        : { type: p.mime === 'application/pdf' ? 'document' : 'image', source: { type: 'base64', media_type: p.mime, data: p.data } })) }],
      output_config: { effort: 'low', format: { type: 'json_schema', schema: sentSchema(schema) } },
    });
  } catch (e) {
    if (e instanceof Anthropic.BadRequestError && hasFile(user)) throw new AiError(NO_FILE, 502);
    if (e instanceof Anthropic.AuthenticationError) throw new AiError('The provider refused the key: check it in Settings, AI.', 502);
    if (e instanceof Anthropic.PermissionDeniedError) throw new AiError('The key is not allowed to use this model.', 502);
    if (e instanceof Anthropic.NotFoundError) throw new AiError('The provider does not know this model: check its name.', 502);
    if (e instanceof Anthropic.RateLimitError) throw new AiError('The provider says too many requests: try again in a minute.', 502);
    if (e instanceof Anthropic.APIConnectionError) throw new AiError('The provider could not be reached: check the internet connection.', 502);
    if (e instanceof Anthropic.APIError) throw new AiError(`The provider answered with an error (${e.status || 'no status'}).`, 502);
    throw e;
  }
  const usage = { tokens_in: (r.usage && r.usage.input_tokens) || 0, tokens_out: (r.usage && r.usage.output_tokens) || 0 };
  if (r.stop_reason === 'refusal') throw Object.assign(new AiError('The provider declined this request.', 502, 'refused'), usage);
  if (r.stop_reason === 'max_tokens') throw Object.assign(new AiError('The answer was too long and was cut off.', 502), usage);
  const text = (r.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
  return { text, ...usage };
}

async function viaOpenAiStyle(s, key, { system, user, schema, maxTokens }) {
  const url = s.base_url + '/chat/completions';
  const headers = { 'Content-Type': 'application/json' };
  if (key) headers.Authorization = 'Bearer ' + key;
  const body = {
    model: s.model, max_tokens: maxTokens,
    messages: [{ role: 'system', content: system + '\n\nAnswer with JSON only, matching this JSON schema:\n' + JSON.stringify(schema) },
      { role: 'user', content: typeof user === 'string' ? user : partsOf(user).map((p) => (p.data == null ? { type: 'text', text: p.text }
        // a PDF: OpenAI takes a file part; Gemini refuses it ("Invalid content part type: file") and takes the PDF as an image_url
        : p.mime === 'application/pdf' && !(s.provider === 'gemini' || s.base_url.includes('generativelanguage.googleapis.com')) ? { type: 'file', file: { filename: 'document.pdf', file_data: `data:${p.mime};base64,${p.data}` } }
          : { type: 'image_url', image_url: { url: `data:${p.mime};base64,${p.data}` } })) }],
    response_format: { type: 'json_schema', json_schema: { name: 'answer', schema: sentSchema(schema), strict: true } },
  };
  const send = (b) => fetch(url, { method: 'POST', headers, body: JSON.stringify(b), signal: AbortSignal.timeout(90000) });
  let res;
  try {
    res = await send(body);
    // newer OpenAI models take max_completion_tokens only
    if (res.status === 400 && /max_tokens/.test(await res.clone().text())) { body.max_completion_tokens = body.max_tokens; delete body.max_tokens; res = await send(body); }
    // some providers do not take a schema: ask again with the schema in the instructions only
    if (res.status === 400 || res.status === 422) { delete body.response_format; res = await send(body); }
  } catch (e) {
    throw new AiError(s.base_url.includes('localhost') ? 'The AI program on this computer did not answer: is it running?' : 'The provider could not be reached: check the internet connection.', 502);
  }
  if (res.status === 401 || res.status === 403) throw new AiError('The provider refused the key: check it in Settings, AI.', 502);
  if (res.status === 404) throw new AiError('The provider does not know this model or address: check them.', 502);
  if (res.status === 429) throw new AiError('The provider says too many requests, or the account has no credit left.', 502);
  if ((res.status === 400 || res.status === 422) && hasFile(user)) throw new AiError(NO_FILE, 502);
  if (!res.ok) throw new AiError(`The provider answered with an error (${res.status}).`, 502);
  const j = await res.json().catch(() => ({}));
  const c = (j.choices || [])[0] || {};
  const usage = { tokens_in: (j.usage && j.usage.prompt_tokens) || 0, tokens_out: (j.usage && j.usage.completion_tokens) || 0 };
  if (c.message && c.message.refusal) throw Object.assign(new AiError('The provider declined this request.', 502, 'refused'), usage);
  if (c.finish_reason === 'length') throw Object.assign(new AiError('The answer was too long and was cut off.', 502), usage);
  return { text: (c.message && c.message.content) || '', ...usage };
}

const AI_TABLES = [
  `CREATE TABLE IF NOT EXISTS ai_settings (id INTEGER PRIMARY KEY CHECK (id = 1), data TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS ai_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    at TEXT NOT NULL, day TEXT NOT NULL,     -- when; the studio's day, for the month's total
    feature TEXT NOT NULL, provider TEXT, model TEXT,
    tokens_in INTEGER DEFAULT 0, tokens_out INTEGER DEFAULT 0, cost REAL DEFAULT 0,
    outcome TEXT NOT NULL,                   -- ok, refused, error
    accepted_by TEXT, accepted_at TEXT       -- the person who accepted the draft
  )`,
];

// deps: { dataDir, today () -> YYYY-MM-DD }
export function installAi(app, sqlite, deps) {
  for (const t of AI_TABLES) sqlite.exec(t);
  const getSettings = () => { const r = sqlite.prepare('SELECT data FROM ai_settings WHERE id = 1').get(); return r ? JSON.parse(r.data) : {}; };
  const setSettings = (s) => sqlite.prepare('INSERT INTO ai_settings (id, data) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data').run(JSON.stringify(s));
  const settings = () => ({ ...DEFAULTS, ...getSettings() });
  const monthCost = () => round(sqlite.prepare('SELECT COALESCE(SUM(cost), 0) AS c FROM ai_log WHERE substr(day, 1, 7) = ?').get(deps.today().slice(0, 7)).c);
  const keyOf = (s) => (s.key_sealed ? unseal(deps.dataDir, s.key_sealed) : '');
  const view = () => ({ ...publicSettings(settings()), month_cost: monthCost(), providers: PROVIDERS, features_list: FEATURES });

  // The one way any feature calls the AI. Returns { data, cost, log_id } or throws an AiError.
  // the worst case of the calls still running (security audit 2026-12-20: calls at the same moment passed the cap together)
  let reserved = 0;
  async function ask(feature, { system, user, schema, maxTokens = 4000 }) {
    const s = modelFor(settings(), feature);
    const p = PROVIDERS[s.provider] || PROVIDERS.anthropic;
    const key = keyOf(s);
    if (!key && !p.keyless) throw new AiError('Enter the key from your AI provider in Settings, AI first.', 400);
    if (!s.model) throw new AiError('Enter the name of the model.', 400);
    if (!(s.cap > 0)) throw new AiError('Set a monthly spending cap in Settings, AI first.', 400);
    const spent = monthCost() + reserved;
    const worst = costOf(s, Math.ceil((String(system || '').length + String(user || '').length) / 3) + 500, maxTokens);
    if (reserved > 0 && spent + worst > s.cap) throw new AiError(`This month's AI spending cap would be passed (${spent.toFixed(2)} of ${s.cap.toFixed(2)} US dollars, with the calls still running). Raise it in Settings, AI, or wait for next month.`, 409, 'capped');
    if (spent >= s.cap) throw new AiError(`This month's AI spending cap is reached (${spent.toFixed(2)} of ${s.cap.toFixed(2)} US dollars). Raise it in Settings, AI, or wait for next month.`, 409, 'capped');
    const logLine = (outcome, r = {}) => {
      const tin = r.tokens_in || 0, tout = r.tokens_out || 0;
      return Number(sqlite.prepare('INSERT INTO ai_log (at, day, feature, provider, model, tokens_in, tokens_out, cost, outcome) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .run(new Date().toISOString(), deps.today(), feature, s.provider, s.model, tin, tout, costOf(s, tin, tout), outcome).lastInsertRowid);
    };
    let r;
    reserved += worst;
    try {
      r = await (p.kind === 'anthropic' ? viaAnthropic : viaOpenAiStyle)(s, key, { system, user, schema, maxTokens });
    } catch (e) {
      logLine(e.outcome || 'error', e);
      // never the key in a message, whatever the provider sent back
      throw e instanceof AiError ? e : new AiError(key ? String(e.message || e).split(key).join('***') : String(e.message || e), 502);
    } finally { reserved -= worst; }
    let data;
    try { data = JSON.parse(String(r.text).trim().replace(/^```(?:json)?\s*|\s*```$/g, '')); } catch (e) { data = undefined; }
    const bad = data === undefined ? 'the answer is not JSON' : schemaError(schema, data);
    const id = logLine(bad ? 'error' : 'ok', r);
    if (bad) throw new AiError(`The AI answered in the wrong shape (${bad}). Try again, or another model.`, 502);
    const promise = (FEATURES[feature] || {}).claims ? bannedIn(data) : '';
    // the word found goes in the server's log only; the screen shows one sentence, translated
    if (promise) { console.log(`[ai] a draft was blocked: "${promise}"`); throw new AiError('The draft promised something the CRM never allows (a guarantee, "hypoallergenic", "100% safe"). Press Write the draft again.', 502); }
    return { data, cost: costOf(s, r.tokens_in, r.tokens_out), log_id: id };
  }

  app.get('/api/ai/settings', (req, res) => res.json(view()));
  app.put('/api/ai/settings', (req, res) => {
    const { settings: n, error } = nextSettings(getSettings(), req.body || {}, deps.dataDir);
    if (error) return res.status(400).json({ error });
    setSettings(n);
    res.json(view());
  });

  // A short call that shows the provider, the key, the model and the language all work.
  app.post('/api/ai/test', async (req, res) => {
    const langs = { en: 'English', fr: 'French', it: 'Italian', de: 'German', es: 'Spanish', nl: 'Dutch', pt: 'Brazilian Portuguese', th: 'Thai' };
    const lang = langs[(req.body || {}).lang] || 'English';
    try {
      const p = promptOf('test');
      const r = await ask('test', { ...p, user: `Language: ${lang}.`, maxTokens: 2000 });
      res.json({ ok: true, words: r.data.words, cost: r.cost });
    } catch (e) {
      res.status(e.status || 502).json({ error: e.message });
    }
  });

  // The models the studio's key can use, from the provider itself (no list is kept here: it changes every month).
  app.get('/api/ai/models', async (req, res) => {
    const s = settings();
    const p = PROVIDERS[s.provider] || PROVIDERS.anthropic;
    const key = keyOf(s);
    if (!key && !p.keyless) return res.status(400).json({ error: 'Enter the key from your AI provider in Settings, AI first.' });
    try {
      let ids = [];
      if (p.kind === 'anthropic') {
        const client = new Anthropic({ apiKey: key, baseURL: s.base_url || undefined, timeout: 30000, maxRetries: 1 });
        for await (const m of client.models.list({ limit: 100 })) ids.push(m.id);
      } else {
        const r = await fetch(s.base_url + '/models', { headers: key ? { Authorization: 'Bearer ' + key } : {}, signal: AbortSignal.timeout(30000) });
        if (r.status === 401 || r.status === 403) return res.status(502).json({ error: 'The provider refused the key: check it in Settings, AI.' });
        if (!r.ok) return res.status(502).json({ error: `The provider answered with an error (${r.status}).` });
        const j = await r.json().catch(() => ({}));
        ids = (j.data || j.models || []).map((m) => String(m.id || m.name || '').replace(/^models\//, '')).filter(Boolean);
      }
      res.json({ models: [...new Set(ids)].sort() });
    } catch (e) {
      res.status(502).json({ error: e instanceof Anthropic.AuthenticationError ? 'The provider refused the key: check it in Settings, AI.' : 'The provider could not be reached: check the internet connection.' });
    }
  });

  // This month's spending and the last calls (no content is ever kept).
  app.get('/api/ai/usage', (req, res) => {
    const s = settings();
    res.json({ month: deps.today().slice(0, 7), month_cost: monthCost(), cap: s.cap,
      calls: sqlite.prepare('SELECT id, at, feature, provider, model, tokens_in, tokens_out, cost, outcome, accepted_by, accepted_at FROM ai_log ORDER BY id DESC LIMIT 50').all() });
  });

  return {
    ask, promptOf, settings,
    on: (feature) => { const s = settings(); return !!s.features[feature] && (!!s.key_sealed || !!(PROVIDERS[s.provider] || {}).keyless); },
    accepted: (logId, who) => sqlite.prepare('UPDATE ai_log SET accepted_by = ?, accepted_at = ? WHERE id = ? AND accepted_by IS NULL').run(String(who || '').slice(0, 120), new Date().toISOString(), Number(logId)),
  };
}
