// Compliance records (1.0.62): the records the compliance tools keep on the CRM computer since 1.0.58 (sterilisation
// cycles and spore tests from the Autoclave tool, sharps containers, staff training, machine services), read together
// with the CRM's own (its autoclave log, lots, incidents): what falls due, and the inspector pack for a date range.
import { studioDay } from './studio-day.js';

const list = (appData, key) => { try { const v = JSON.parse(appData[key] || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; } };
const day = (v) => String(v || '').slice(0, 10);
const inRange = (d, from, to) => !!d && (!from || d >= from) && (!to || d <= to);
const addDays = (d, n) => { const x = new Date(d + 'T12:00:00'); x.setDate(x.getDate() + n); return studioDay(x); };
export const SPORE_EVERY_DAYS = 7;   // a biological indicator once a week, the usual rule; the tool's own alert says the same
export const CYCLES = 'autoclave_sterilization_cycle_logs';
export const SPORES = 'autoclave_spore_history_records';
// The fire safety log (1.0.82, Henry: Canada's rules for personal service settings, January 2026): the monthly checks of
// the smoke and CO detectors and of the extinguishers, and the yearly inspection by a qualified inspector.
export const FIRE = 'studio-fire-log';
export const FIRE_KINDS = {
  detectors: { label: 'Smoke and CO detectors: monthly check', months: 1, soon: 5 },
  extinguisher: { label: 'Fire extinguisher: monthly check', months: 1, soon: 5 },
  inspection: { label: 'Fire extinguisher: yearly inspection', months: 12, soon: 30 },
};
// The studio's own recurring checks (1.0.84): first-aid kit, eyewash station, emergency lighting, whatever its rules
// ask for. They live in the fire log beside the three fire checks, kind 'custom:<id>'. A stopped check keeps its history.
export const CHECK_TYPES = 'studio-check-types';
export const EVERY = { week: { days: 7, soon: 2 }, month: { months: 1, soon: 5 }, quarter: { months: 3, soon: 10 }, half: { months: 6, soon: 14 }, year: { months: 12, soon: 30 } };
export function checkKinds(types = [], { active = false } = {}) {
  const out = { ...FIRE_KINDS };
  for (const t of types) if (EVERY[t.every] && !(active && t.stopped)) out['custom:' + t.id] = { label: t.name, ...EVERY[t.every], custom: true, stopped: !!t.stopped };
  return out;
}
export function checkType(b, now = Date.now()) {
  const name = String((b && b.name) || '').trim().slice(0, 120);
  if (!name) return { error: 'Enter the name of the check' };
  if (!EVERY[b.every]) return { error: 'Choose how often' };
  return { type: { id: 'chk_' + now, name, every: b.every, created_at: new Date(now).toISOString() } };
}

// Licences and documents (1.0.83): what a studio must hold and keep valid, each with its expiry, number and a copy.
// The Hepatitis B line is a staff member's vaccination, or their signed refusal (bloodborne pathogen rules).
export const DOCS = 'studio-documents';
export const DOC_KINDS = {
  studio_licence: 'Studio licence or health permit', artist_licence: 'Artist licence', business_licence: 'Business licence',
  insurance: 'Insurance policy', waste: 'Clinical waste contract', renter: 'Booth renter agreement',
  hepb: 'Hepatitis B vaccination', other: 'Other document',
};
export const HEPB = { vaccinated: 'Vaccinated', in_progress: 'Vaccination in progress', declined: 'Declined (signed refusal)' };
const addMonths = (d, n) => { const x = new Date(d + 'T12:00:00'); const dd = x.getDate(); x.setDate(1); x.setMonth(x.getMonth() + n);
  x.setDate(Math.min(dd, new Date(x.getFullYear(), x.getMonth() + 1, 0).getDate())); return studioDay(x); };

// The Autoclave tool filled an empty log with invented cycles and spore tests (sample operators, serial numbers that
// are nobody's). Since 1.0.58 these reach the CRM computer: they are taken out, once, and never shown.
export const invented = {
  cycle: (l) => l && l.serialNumber === 'TUTT-EZ10-98442' && /^log_\d{8}_\d$/.test(String(l.id || '')),
  spore: (s) => s && s.autoclaveSerial === 'MD-M11-8841' && s.operator === 'Lead Sterilization Tech',
};
export function removeInvented(appData) {
  let removed = 0;
  for (const [key, isFake] of [[CYCLES, invented.cycle], [SPORES, invented.spore]]) {
    if (!appData[key]) continue;
    const all = list(appData, key);
    const kept = all.filter((r) => !isFake(r));
    if (kept.length < all.length) { appData[key] = JSON.stringify(kept); removed += all.length - kept.length; }
  }
  return removed;
}

// Everything, in one shape per kind (dates as YYYY-MM-DD)
export function records(appData, { autoclaveLogs = [] } = {}) {
  const training = Object.keys(appData).filter((k) => /^poli-bbp-tracker(_[A-Za-z0-9_-]+)?$/.test(k)).flatMap((k) => list(appData, k));
  const crmCycles = autoclaveLogs.map((l) => ({ date: day(l.date_run), time: String(l.date_run || '').slice(11, 16), batch: l.cycle_number == null ? '' : String(l.cycle_number),
    autoclave: l.autoclave_id || '', operator: l.technician || '', temperature: l.temperature_c, minutes: l.duration_minutes, result: '', status: l.status || '', source: 'CRM' }));
  return {
    cycles: list(appData, CYCLES).filter((l) => !invented.cycle(l)).map((l) => ({
      date: day(l.date), time: l.time || '', batch: l.batchNumber || '', autoclave: l.autoclaveName || l.serialNumber || '', operator: l.operator || '',
      temperature: l.temperature && l.temperature.c, minutes: l.totalCycle, result: l.integratorPassed === true ? 'pass' : l.integratorPassed === false ? 'fail' : '',
      status: l.signOffStatus || '', source: 'Autoclave tool' })).concat(crmCycles).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)),
    spores: list(appData, SPORES).filter((s) => !invented.spore(s)).map((s) => ({ date: day(s.date), result: s.result || '', lot: s.lotNumber || '', operator: s.operator || '', autoclave: s.autoclaveSerial || '' }))
      .concat(autoclaveLogs.filter((l) => l.spore_test_result).map((l) => ({ date: day(l.date_run), result: String(l.spore_test_result).toLowerCase(), lot: '', operator: l.technician || '', autoclave: l.autoclave_id || '' })))
      .sort((a, b) => a.date.localeCompare(b.date)),
    sharps: list(appData, 'poli-sharps-disposal-v2').map((c) => ({ ref: c.containerRef || c.id || '', station: c.station || '', size: c.size || '', status: c.status || '',
      opened: day(c.dateOpened), sealed: day(c.dateSealed), collected: day(c.dateCollected), carrier: c.carrier || '', consignment: c.consignmentRef || '' })),
    training: training.map((r) => ({ name: r.name || '', role: r.role || '', completed: day(r.completed || r.trainingDate), provider: r.provider || r.cert || '', expiry: day(r.expiry) })),
    machines: list(appData, 'poli-maint-machines').filter((m) => m.status !== 'retired'),
    services: list(appData, 'poli-maint-log').map((e) => ({ date: day(e.date), machineId: e.machineId, machine: e.machineName || e.machine || '', type: e.type || '', notes: e.notes || '', technician: e.technician || '' })),
    checkTypes: list(appData, CHECK_TYPES),
    fire: list(appData, FIRE).filter((e) => checkKinds(list(appData, CHECK_TYPES))[e.kind]).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)),
    documents: list(appData, DOCS).filter((d) => DOC_KINDS[d.kind]),
  };
}

// One document as typed. The copy (a photo or a PDF) is stored as a file by the route, like a photo.
export function documentEntry(b, now = Date.now()) {
  const t = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
  const isDay = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d);
  const d = { kind: t(b.kind, 20), title: t(b.title, 160), holder: t(b.holder, 120), number: t(b.number, 80),
    issued: t(b.issued, 10), expiry: t(b.expiry, 10), status: t(b.status, 20), notes: t(b.notes, 1000) };
  if (!DOC_KINDS[d.kind]) return { error: 'Choose the kind of document' };
  if (d.kind === 'hepb') {
    if (!d.holder) return { error: 'Enter the staff member' };
    if (!HEPB[d.status]) return { error: 'Choose the vaccination status' };
  } else d.status = '';
  if (d.kind === 'other' && !d.title) return { error: 'Enter what the document is' };
  if (d.issued && !isDay(d.issued)) d.issued = '';
  if (d.expiry && !isDay(d.expiry)) return { error: 'Enter the expiry date as a date' };
  if (d.issued && d.expiry && d.expiry < d.issued) return { error: 'The expiry date is before the date issued' };
  const file = typeof b.file === 'string' && /^data:(image\/(jpeg|png|webp)|application\/pdf);base64,/.test(b.file) ? b.file : '';
  return { entry: { id: `doc_${now}`, ...d, file, recorded_at: new Date(now).toISOString() } };
}

// The documents still in force: for each kind and holder, the latest; the older ones are its history
export function currentDocuments(docs) {
  const latest = new Map();
  for (const d of docs) { const k = d.kind + '|' + d.holder.toLowerCase() + '|' + (d.kind === 'other' ? d.title.toLowerCase() : '');
    const was = latest.get(k); if (!was || (d.issued || d.recorded_at) >= (was.issued || was.recorded_at)) latest.set(k, d); }
  return [...latest.values()];
}

// A fire check's next date: the last one of its kind plus a month (the yearly inspection: a year); none yet: today
export function nextFire(kind, fire, today = studioDay(), kinds = FIRE_KINDS) {
  const k = kinds[kind];
  const last = (fire || []).filter((e) => e.kind === kind).map((e) => e.date).sort().at(-1);
  return !last ? today : k.days ? addDays(last, k.days) : addMonths(last, k.months);
}

// One fire check as typed: kept as written, like the incident log
export function fireEntry(b, now = Date.now(), kinds = FIRE_KINDS) {
  const t = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
  const e = { kind: t(b.kind, 40), date: t(b.date, 10), time: t(b.time, 5), by: t(b.by, 120), result: b.result === 'fault' ? 'fault' : 'ok',
    notes: t(b.notes, 1000), inspector: t(b.inspector, 160) };
  if (!kinds[e.kind] || kinds[e.kind].stopped) return { error: 'Choose what was checked' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(e.date)) return { error: 'Enter the date of the check' };
  if (e.time && !/^\d{2}:\d{2}$/.test(e.time)) e.time = '';
  if (!e.by) return { error: 'Enter who did the check' };
  if (e.result === 'fault' && !e.notes) return { error: 'Write what was wrong and what was done' };
  return { entry: { id: `fire_${now}`, ...e, recorded_at: new Date(now).toISOString() } };
}

// The fire safety pack: the checks in the dates, and when each check is next due
export function firePack(r, { from, to }, today = studioDay()) {
  const all = checkKinds(r.checkTypes), active = checkKinds(r.checkTypes, { active: true });
  return { from, to, checks: r.fire.filter((e) => inRange(e.date, from, to)),
    kinds: Object.fromEntries(Object.entries(all).map(([k, v]) => [k, { label: v.label, custom: !!v.custom, stopped: !!v.stopped }])),
    next: Object.keys(active).map((kind) => ({ kind, due: nextFire(kind, r.fire, today, active) })) };
}

// A machine's next service: the last one (or the purchase) plus its interval in days, as the logbook counts it
export function nextService(machine, services) {
  if (!(Number(machine.intervalDays) > 0)) return '';
  const mine = services.filter((s) => s.machineId === machine.id || s.machine === machine.name).map((s) => s.date).sort();
  const base = mine.at(-1) || day(machine.purchaseDate);
  return base ? addDays(base, Number(machine.intervalDays)) : '';
}

// What falls due: overdue first, then within 14 days (a certificate: 30)
export function dueList(r, today = studioDay()) {
  const out = [];
  const push = (kind, title, date, soon) => {
    if (!date) return;
    if (date <= today) out.push({ kind, title, due: date, overdue: true });
    else if (date <= addDays(today, soon)) out.push({ kind, title, due: date, overdue: false });
  };
  if (r.spores.length || r.cycles.length) {
    const last = r.spores.map((s) => s.date).filter(Boolean).sort().at(-1);
    push('spore', 'Spore test', last ? addDays(last, SPORE_EVERY_DAYS) : today, 2);
  }
  for (const t of r.training) push('training', `Training certificate: ${t.name}${t.provider ? ` (${t.provider})` : ''}`, t.expiry, 30);
  for (const m of r.machines) push('service', `Machine service: ${m.name || m.serialNumber || ''}`, nextService(m, r.services), 14);
  // a licence, a policy or a contract: in the 30 days before it expires (a refusal or a vaccination without a booster date: never)
  for (const d of currentDocuments(r.documents || [])) push('document', `${DOC_KINDS[d.kind]}: ${d.title || d.holder || ''}`.replace(/: $/, ''), d.expiry, 30);
  // once a studio has started its fire log, each of its three checks falls due
  if ((r.fire || []).length) for (const [kind, k] of Object.entries(FIRE_KINDS)) push('fire', k.label, nextFire(kind, r.fire, today), k.soon);
  // the studio's own checks: from the day they are added (never done = due today), until stopped
  for (const [kind, k] of Object.entries(checkKinds(r.checkTypes || [], { active: true }))) if (k.custom) push('check', k.label, nextFire(kind, r.fire, today, { [kind]: k }), k.soon);
  return out.sort((a, b) => (b.overdue - a.overdue) || a.due.localeCompare(b.due));
}

// Record keeping (1.0.85): privacy rules (GDPR and others) ask that a client's records are not kept for ever. The
// studio chooses how many years after the last visit; the clients past it are listed for review (archive, then Erase).
export const RETENTION = 'studio-retention';
export const RETENTION_YEARS = [2, 3, 5, 6, 7, 10];
export function retentionYears(appData) { try { const y = Number(JSON.parse(appData[RETENTION] || '{}').years); return RETENTION_YEARS.includes(y) ? y : 0; } catch (e) { return 0; } }
export function pastRetention(clients, appointments, years, today = studioDay()) {
  if (!years) return [];
  const limit = addMonths(today, -12 * years);
  const last = new Map();
  for (const a of appointments) { const d = day(a.datetime || a.date); const k = Number(a.client_id); if (d && (!last.has(k) || d > last.get(k))) last.set(k, d); }
  return clients.filter((c) => !c.erased).map((c) => ({ id: c.id, name: c.name || '', archived: !!c.archived, last: last.get(Number(c.id)) || day(c.created_at) }))
    .filter((c) => c.last && c.last < limit).sort((a, b) => a.last.localeCompare(b.last));
}

// Inspection day (1.0.84): what an inspector would find, before they come. Red: missing or overdue. Amber: worth doing.
// Counting only, no AI: it must be right every time.
export function readiness(r, { staff = [] } = {}, today = studioDay()) {
  const items = [];
  const add = (level, text) => items.push({ level, text });
  const cur = currentDocuments(r.documents || []);
  const has = (kind) => cur.filter((d) => d.kind === kind);
  if (!has('studio_licence').length) add('red', 'No studio licence or health permit in Licences and documents');
  if (!has('insurance').length) add('amber', 'No insurance policy in Licences and documents');
  for (const d of dueList(r, today)) add(d.overdue ? 'red' : 'amber', (d.overdue ? 'Overdue: ' : 'Due soon: ') + d.title + ' (' + d.due + ')');
  const vaccinated = new Set(has('hepb').map((d) => d.holder.toLowerCase()));
  for (const p of staff.filter((p) => p.active !== false && p.name)) if (!vaccinated.has(p.name.toLowerCase())) add('amber', 'No Hepatitis B record for ' + p.name);
  return { ready: !items.some((i) => i.level === 'red'), items: items.sort((a, b) => (a.level === 'red' ? 0 : 1) - (b.level === 'red' ? 0 : 1)) };
}

// The inspector pack's content for a date range. Client names only when asked: the incident part says "Client" and
// takes the name out of its text; the lot part leaves the client out.
export function pack(r, { from, to, names = false, aftercare = false, incidents = [], lots = [], items = [], appointments = [], clients = [], clientOf = () => null }) {
  const nameless = (text, name) => (!name || names ? text : String(text || '').split(name).join('Client'));
  const itemName = (id) => (items.find((i) => Number(i.id) === Number(id)) || {}).name || '';
  return {
    from, to, names,
    cycles: r.cycles.filter((c) => inRange(c.date, from, to)),
    spores: r.spores.filter((s) => inRange(s.date, from, to)),
    sharps: r.sharps.filter((c) => [c.opened, c.sealed, c.collected].some((d) => inRange(d, from, to)) || (c.opened && c.opened <= to && !c.collected)),
    training: r.training,
    services: r.services.filter((s) => inRange(s.date, from, to)),
    machines: r.machines.map((m) => ({ name: m.name || '', serial: m.serialNumber || '', next: nextService(m, r.services) })),
    lots: lots.filter((l) => inRange(l.received_at, from, to) || inRange(l.exp_date, from, to))
      .map((l) => ({ item: itemName(l.item_id), lot: l.lot_number, expiry: l.exp_date || '', received: l.received_at || '', quantity: l.quantity })),
    lotsUsed: appointments.flatMap((a) => (a.used || []).filter(() => inRange(day(a.datetime), from, to)).map((u) => ({
      date: day(a.datetime), item: u.item_name, lot: u.lot_number || '', qty: u.qty, client: names ? ((clientOf(a) || {}).name || a.client_name || '') : '' })))
      .sort((a, b) => a.date.localeCompare(b.date)),
    incidents: incidents.filter((i) => inRange(day(i.occurred_at), from, to)).map((i) => ({
      when: String(i.occurred_at || '').replace('T', ' '), kind: i.kind, client: names ? i.client_name || '' : (i.client_name ? 'Client' : ''), staff: i.staff_name || '',
      what: nameless(i.what_happened, i.client_name), done: nameless(i.action_taken, i.client_name), follow: nameless(i.follow_up, i.client_name),
      notes: (i.notes || []).map((n) => String(n.at).slice(0, 10) + ': ' + nameless(n.text, i.client_name)).join(' | ') })),
    // the aftercare sheets given (1.0.81, Henry): only when ticked; a client's name only with names
    // ponytail: the day of given_at is its UTC day, as the other ISO dates here
    aftercare: !aftercare ? [] : clients.flatMap((c) => (c.aftercare_given || []).filter((e) => inRange(day(e.given_at), from, to)).map((e) => ({
      date: day(e.given_at), sheet: e.title || '', procedure: e.procedure || '', by: e.given_by || '', client: names ? c.name || '' : '' })))
      .sort((a, b) => a.date.localeCompare(b.date)),
  };
}

// A certificate read by the AI (1.0.71) and checked by a person: one record in the Training Tracker's list (the default
// profile's), in the tool's own shape, so the tool, Compliance and the reminders all see it.
export function trainingRecord(b, now = Date.now()) {
  const t = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
  const isDay = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d);
  const r = { name: t(b.person, 120), completed: t(b.completed, 10), expiry: t(b.expiry, 10) };
  if (!r.name) return { error: 'Enter the name of the person' };
  if (!isDay(r.completed)) return { error: 'Enter the date of the training' };
  if (!isDay(r.expiry) || r.expiry <= r.completed) return { error: 'Enter the expiry date, after the date of the training' };
  const [y1, m1] = r.completed.split('-').map(Number), [y2, m2] = r.expiry.split('-').map(Number);
  return { record: { id: `rec_${now}_ai`, name: r.name, role: t(b.role, 80), completed: r.completed, provider: t(b.provider, 160),
    renewalMonths: (y2 - y1) * 12 + (m2 - m1), expiry: r.expiry, filingRef: t(b.reference, 80), notes: t(b.title, 160) } };
}

export function installCompliance(app, { appData, autoclaveLogs, incidents, lots, items, appointments, clients = () => [], staff = () => [], clientOf, storeFiles = () => {}, save = () => {} }) {
  const all = () => records(appData(), { autoclaveLogs: autoclaveLogs() });
  app.get('/api/compliance/due', (req, res) => {
    const years = retentionYears(appData()), past = pastRetention(clients(), appointments(), years);
    res.json(dueList(all()).concat(past.length ? [{ kind: 'retention', title: `Records to review: ${past.length} client(s) not seen for over ${years} years`, due: studioDay(), overdue: false }] : []));
  });
  app.get('/api/compliance/retention', (req, res) => {
    const years = retentionYears(appData());
    res.json({ years, choices: RETENTION_YEARS, clients: pastRetention(clients(), appointments(), years) });
  });
  app.post('/api/compliance/retention', (req, res) => {
    const y = Number((req.body || {}).years);
    if (y && !RETENTION_YEARS.includes(y)) return res.status(400).json({ error: 'Choose how many years' });
    appData()[RETENTION] = JSON.stringify({ years: y || 0 });
    save();
    res.json({ years: y || 0 });
  });
  app.get('/api/compliance/records', (req, res) => {
    const r = all();
    res.json({ ...r, machines: r.machines.map((m) => ({ ...m, next: nextService(m, r.services) })) });
  });
  app.post('/api/team/training', (req, res) => {
    const { record, error } = trainingRecord(req.body || {});
    if (error) return res.status(400).json({ error });
    const data = appData();
    data['poli-bbp-tracker'] = JSON.stringify(list(data, 'poli-bbp-tracker').concat(record));
    save();
    res.status(201).json(record);
  });
  app.get('/api/compliance/pack', (req, res) => {
    const ok = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d || '');
    const { from, to } = req.query;
    if (!ok(from) || !ok(to) || from > to) return res.status(400).json({ error: 'Choose the first and the last day' });
    res.json(pack(all(), { from, to, names: req.query.names === '1', aftercare: req.query.aftercare === '1', incidents: incidents(), lots: lots(), items: items(), appointments: appointments(), clients: clients(), clientOf }));
  });
  app.get('/api/compliance/documents', (req, res) => res.json(all().documents.slice().reverse()));
  app.post('/api/compliance/documents', (req, res) => {
    const { entry, error } = documentEntry(req.body || {});
    if (error) return res.status(400).json({ error });
    if (entry.file) { const box = { file: entry.file }; storeFiles(box); entry.file = box.file.startsWith('/api/photos/') ? box.file : ''; }
    const data = appData();
    data[DOCS] = JSON.stringify(list(data, DOCS).concat(entry));
    save();
    res.status(201).json(entry);
  });
  // a document entered by mistake; its renewals are new entries, the old ones stay as history
  app.delete('/api/compliance/documents/:id', (req, res) => {
    const data = appData(), docs = list(data, DOCS);
    if (!docs.some((d) => d.id === req.params.id)) return res.status(404).json({ error: 'This document is not in the list' });
    data[DOCS] = JSON.stringify(docs.filter((d) => d.id !== req.params.id));
    save();
    res.json({ ok: true });
  });
  app.get('/api/compliance/fire', (req, res) => res.json(all().fire.slice().reverse()));
  app.get('/api/compliance/readiness', (req, res) => res.json(readiness(all(), { staff: staff() })));
  app.get('/api/compliance/check-types', (req, res) => res.json(all().checkTypes));
  app.post('/api/compliance/check-types', (req, res) => {
    const { type, error } = checkType(req.body || {});
    if (error) return res.status(400).json({ error });
    const data = appData();
    data[CHECK_TYPES] = JSON.stringify(list(data, CHECK_TYPES).concat(type));
    save();
    res.status(201).json(type);
  });
  // stopping a check: no more reminders; what was recorded stays in the log and the pack
  app.post('/api/compliance/check-types/:id/stop', (req, res) => {
    const data = appData(), types = list(data, CHECK_TYPES), t = types.find((x) => x.id === req.params.id);
    if (!t) return res.status(404).json({ error: 'This check is not in the list' });
    t.stopped = true;
    data[CHECK_TYPES] = JSON.stringify(types);
    save();
    res.json(t);
  });
  app.post('/api/compliance/fire', (req, res) => {
    const { entry, error } = fireEntry(req.body || {}, Date.now(), checkKinds(all().checkTypes));
    if (error) return res.status(400).json({ error });
    const data = appData();
    data[FIRE] = JSON.stringify(list(data, FIRE).concat(entry));
    save();
    res.status(201).json(entry);
  });
  app.get('/api/compliance/fire-pack', (req, res) => {
    const ok = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d || '');
    const { from, to } = req.query;
    if (!ok(from) || !ok(to) || from > to) return res.status(400).json({ error: 'Choose the first and the last day' });
    res.json(firePack(all(), { from, to }));
  });
}
