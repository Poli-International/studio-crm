// Booth rent ledger (1.0.68, plan H). How each team member is paid: a commission (their percent) or a booth rent
// (an amount every week or month, from a date). Rent is due at the start of each period: the charge is written
// when its date comes, with the terms of that day, so a new rent changes the periods after it, never the past.
// Payments are set against the oldest charges first; what is unpaid from an earlier date is late. A rent payment
// is studio income: it also goes into the money ledger (source 'booth_rent', no artist on it, so it never counts
// as the artist's own takings). Pay terms are money: Finance reads and changes them (src/access.js).

export const RENT_TABLES = [
  `CREATE TABLE IF NOT EXISTS pay_terms (
    staff_id INTEGER PRIMARY KEY,
    pay_type TEXT NOT NULL,           -- commission | booth_rent
    commission_percent REAL,          -- the artist's share, commission only
    rent_amount REAL,
    rent_period TEXT,                 -- week | month
    rent_start TEXT,                  -- YYYY-MM-DD, the first rent is due that day
    updated_at TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS rent_ledger (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    staff_id INTEGER NOT NULL,
    kind TEXT NOT NULL,               -- charge | payment
    on_date TEXT NOT NULL,
    amount REAL NOT NULL,
    period TEXT,                      -- a charge: week | month
    method TEXT,                      -- a payment: how
    note TEXT,
    payment_id INTEGER                -- a payment: its line in the money ledger
  )`,
];

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const round = (n) => Math.round(n * 100) / 100;
const iso = (y, m, d) => new Date(Date.UTC(y, m, d)).toISOString().slice(0, 10);

// The next due date after `date`: a week later, or the same day next month (the 31st becomes the month's last day).
export function nextDue(date, period, anchorDay) {
  const [y, m, d] = date.split('-').map(Number);
  if (period === 'week') return iso(y, m - 1, d + 7);
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();   // days in the next month
  return iso(y, m, Math.min(anchorDay || d, last));
}

// The checked terms, or { error }.
export function cleanTerms(b) {
  if (b.pay_type === 'commission') {
    const p = Number(b.commission_percent);
    if (!(Number.isFinite(p) && p >= 0 && p <= 100)) return { error: "The artist's share must be from 0 to 100 percent." };
    return { terms: { pay_type: 'commission', commission_percent: round(p), rent_amount: null, rent_period: null, rent_start: null } };
  }
  if (b.pay_type === 'booth_rent') {
    const a = Number(b.rent_amount);
    if (!(Number.isFinite(a) && a > 0)) return { error: 'Enter the rent, above 0.' };
    if (!['week', 'month'].includes(b.rent_period)) return { error: 'Choose every week or every month.' };
    if (!DAY.test(String(b.rent_start || '')) || Number.isNaN(Date.parse(b.rent_start))) return { error: 'Choose the date the first rent is due.' };
    return { terms: { pay_type: 'booth_rent', commission_percent: null, rent_amount: round(a), rent_period: b.rent_period, rent_start: b.rent_start } };
  }
  return { error: 'Choose commission or booth rent.' };
}

// The charges still to write up to `today`, after the last one (or from the start).
export function chargesDue(terms, lastCharge, today) {
  const out = [];
  if (!terms || terms.pay_type !== 'booth_rent') return out;
  const anchor = Number(terms.rent_start.slice(8, 10));
  let d = lastCharge && lastCharge >= terms.rent_start ? nextDue(lastCharge, terms.rent_period, anchor) : terms.rent_start;
  while (d <= today && out.length < 600) { out.push({ on_date: d, amount: terms.rent_amount, period: terms.rent_period }); d = nextDue(d, terms.rent_period, anchor); }
  return out;
}

// Rent, paid, balance, late: payments go to the oldest charges first.
export function standing(rows, today) {
  const charges = rows.filter((r) => r.kind === 'charge').sort((a, b) => a.on_date.localeCompare(b.on_date) || a.id - b.id);
  let paid = round(rows.filter((r) => r.kind === 'payment').reduce((s, r) => s + r.amount, 0));
  const charged = round(charges.reduce((s, r) => s + r.amount, 0));
  let left = paid, late = 0, lateSince = null, dueToday = 0;
  for (const c of charges) {
    const unpaid = round(Math.max(0, c.amount - left));
    left = Math.max(0, round(left - c.amount));
    if (!unpaid) continue;
    if (c.on_date < today) { late = round(late + unpaid); lateSince = lateSince || c.on_date; } else dueToday = round(dueToday + unpaid);
  }
  return { charged, paid, balance: round(charged - paid), late, late_since: lateSince, due_today: dueToday };
}

// deps: { staff (), financial (), today (), log, save, nextPaymentId () }
export function installRent(app, sqlite, deps) {
  for (const s of RENT_TABLES) sqlite.exec(s);
  const termsOf = (id) => sqlite.prepare('SELECT * FROM pay_terms WHERE staff_id = ?').get(Number(id)) || null;
  const rowsOf = (id) => sqlite.prepare('SELECT * FROM rent_ledger WHERE staff_id = ? ORDER BY on_date, id').all(Number(id));
  const nameOf = (id) => ((deps.staff().find((s) => Number(s.id) === Number(id)) || {}).name || '');
  // write the charges that came due since the last look
  const catchUp = () => {
    const ins = sqlite.prepare("INSERT INTO rent_ledger (staff_id, kind, on_date, amount, period) VALUES (?, 'charge', ?, ?, ?)");
    sqlite.transaction(() => {
      for (const t of sqlite.prepare("SELECT * FROM pay_terms WHERE pay_type = 'booth_rent'").all()) {
        if (!nameOf(t.staff_id)) continue;   // no longer in the team
        const last = sqlite.prepare("SELECT MAX(on_date) d FROM rent_ledger WHERE staff_id = ? AND kind = 'charge'").get(t.staff_id).d;
        for (const c of chargesDue(t, last, deps.today())) ins.run(t.staff_id, c.on_date, c.amount, c.period);
      }
    })();
  };
  const one = (s) => {
    const t = termsOf(s.id);
    return { staff_id: s.id, name: s.name, role: s.role || '', terms: t, ...(t && t.pay_type === 'booth_rent' ? standing(rowsOf(s.id), deps.today()) : {}) };
  };

  // every team member with their terms; the renters with where they stand
  app.get('/api/rent', (req, res) => { catchUp(); res.json({ today: deps.today(), team: deps.staff().map(one) }); });

  app.put('/api/rent/terms/:staffId', (req, res) => {
    const s = deps.staff().find((x) => Number(x.id) === Number(req.params.staffId));
    if (!s) return res.status(404).json({ error: 'Professional not found' });
    const c = cleanTerms(req.body || {});
    if (c.error) return res.status(400).json({ error: c.error });
    const t = c.terms;
    sqlite.prepare(`INSERT INTO pay_terms (staff_id, pay_type, commission_percent, rent_amount, rent_period, rent_start, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(staff_id) DO UPDATE SET pay_type = excluded.pay_type, commission_percent = excluded.commission_percent, rent_amount = excluded.rent_amount,
      rent_period = excluded.rent_period, rent_start = excluded.rent_start, updated_at = excluded.updated_at`)
      .run(s.id, t.pay_type, t.commission_percent, t.rent_amount, t.rent_period, t.rent_start, new Date().toISOString());
    // no amounts: the activity feed is read by every signed-in person, and pay terms are Money (security audit 2026-12-20)
    deps.log({ category: 'staff', action: 'PAY_TERMS', title: `Pay terms changed: ${s.name}`, details: t.pay_type === 'commission' ? 'Commission' : 'Booth rent', badgeColor: 'blue' });
    catchUp();
    res.json(one(s));
  });

  app.post('/api/rent/:staffId/payments', (req, res) => {
    const s = deps.staff().find((x) => Number(x.id) === Number(req.params.staffId));
    if (!s) return res.status(404).json({ error: 'Professional not found' });
    const b = req.body || {};
    const amount = Number(b.amount);
    if (!(Number.isFinite(amount) && amount > 0)) return res.status(400).json({ error: 'The amount must be a number above 0' });
    const method = String(b.method || '').trim().slice(0, 40);
    if (!method) return res.status(400).json({ error: 'Say how it was paid' });
    const on = DAY.test(String(b.on_date || '')) ? b.on_date : deps.today();
    const pay = { id: deps.nextPaymentId(), client_id: null, staff_id: null, amount: round(amount), method, type: 'payment', transaction_date: on,
      status: 'completed', source: 'booth_rent', client_name: 'Booth rent: ' + s.name };
    deps.financial().push(pay);
    sqlite.prepare("INSERT INTO rent_ledger (staff_id, kind, on_date, amount, method, note, payment_id) VALUES (?, 'payment', ?, ?, ?, ?, ?)")
      .run(s.id, on, pay.amount, method, String(b.note || '').slice(0, 300), pay.id);
    deps.log({ category: 'financial', action: 'RENT_PAID', title: `Booth rent paid: ${s.name}`, details: `${pay.amount} (${method})`, badgeColor: 'green' });
    deps.save();
    res.status(201).json(one(s));
  });

  // a payment entered by mistake: out of both ledgers
  app.delete('/api/rent/payments/:id', (req, res) => {
    const r = sqlite.prepare("SELECT * FROM rent_ledger WHERE id = ? AND kind = 'payment'").get(Number(req.params.id));
    if (!r) return res.status(404).json({ error: 'That payment was not found' });
    sqlite.prepare('DELETE FROM rent_ledger WHERE id = ?').run(r.id);
    const list = deps.financial(), i = list.findIndex((f) => f.id === r.payment_id);
    if (i >= 0) list.splice(i, 1);
    deps.save();
    res.json({ ok: true });
  });

  // the statement: every charge and payment with the balance after it
  app.get('/api/rent/:staffId/statement', (req, res) => {
    const s = deps.staff().find((x) => Number(x.id) === Number(req.params.staffId));
    if (!s) return res.status(404).json({ error: 'Professional not found' });
    catchUp();
    let bal = 0;
    const lines = rowsOf(s.id).map((r) => { bal = round(bal + (r.kind === 'charge' ? r.amount : -r.amount)); return { ...r, balance: bal }; });
    res.json({ ...one(s), lines });
  });

  // the commission report keeps the role's split unless the artist has their own; renters keep their takings
  // its payment was deleted in Finance: the rent is owed again
  const paymentRemoved = (paymentId) => sqlite.prepare("DELETE FROM rent_ledger WHERE payment_id = ? AND kind = 'payment'").run(Number(paymentId));
  return { termsOf, paymentRemoved };
}
