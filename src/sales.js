// Counter sales (1.0.67, plan J): aftercare and jewellery sold at the desk. Each sale takes its items out of
// stock, records one payment in the money ledger (source 'counter', so Finance, For your accountant and the month
// report count it), and keeps its lines for the receipt. The end-of-day cash count compares the cash in the
// drawer with the float plus the day's cash payments less cash refunds (every cash payment, not only the counter's).
import { formatMoney } from './money.js';
import { TEXTS, LANGS } from './email.js';

export const SALES_TABLES = [
  `CREATE TABLE IF NOT EXISTS sales (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    day TEXT NOT NULL,              -- the studio's day (YYYY-MM-DD)
    at TEXT NOT NULL,               -- when, ISO
    client_id INTEGER,
    client_name TEXT,
    lines TEXT NOT NULL,            -- JSON [{ item_id, name, sku, qty, price, lot_number }]
    total REAL NOT NULL,
    method TEXT NOT NULL,
    payment_id INTEGER              -- the line in the money ledger
  )`,
  `CREATE TABLE IF NOT EXISTS cash_counts (
    day TEXT PRIMARY KEY,
    float REAL DEFAULT 0,
    counted REAL,
    expected REAL,
    note TEXT,
    counted_at TEXT
  )`,
];

const round = (n) => Math.round(n * 100) / 100;

// The checked lines, or { error }. items: the inventory; lots: the stock lots.
export function saleLines(lines, items, lots = []) {
  if (!Array.isArray(lines) || !lines.length) return { error: 'Add at least one item.' };
  const out = [];
  for (const l of lines) {
    const item = items.find((i) => Number(i.id) === Number(l.item_id));
    if (!item) return { error: 'An item of the sale is no longer in the stock list.' };
    const qty = Math.floor(Number(l.qty));
    if (!(qty >= 1 && qty <= 1000)) return { error: 'Enter how many of each item, from 1.' };
    const price = Number(l.price);
    if (!(Number.isFinite(price) && price >= 0 && price < 1e7)) return { error: 'Enter the price of each item.' };
    const lot = l.lot_id ? lots.find((x) => Number(x.id) === Number(l.lot_id) && Number(x.item_id) === Number(item.id)) : null;
    if (l.lot_id && !lot) return { error: 'That lot was not found' };
    out.push({ item_id: item.id, name: item.name, sku: item.sku || '', qty, price: round(price), lot_number: lot ? lot.lot_number : '' });
  }
  const total = round(out.reduce((s, l) => s + l.qty * l.price, 0));
  if (!(total > 0)) return { error: 'The total must be above 0.' };
  return { lines: out, total };
}

// The cash the drawer should hold at the end of `day`.
export function cashExpected(day, financial, float = 0) {
  let taken = 0, refunded = 0, n = 0;
  for (const f of financial) {
    if (f.transaction_date !== day || f.status === 'pending' || f.status === 'cancelled' || !/^cash$/i.test(String(f.method || '').trim())) continue;
    if (f.type === 'refund') refunded += Number(f.amount) || 0; else { taken += Number(f.amount) || 0; n++; }
  }
  return { taken: round(taken), refunded: round(refunded), payments: n, expected: round((Number(float) || 0) + taken - refunded) };
}

// The receipt as text, for an email or a message, in `lang` (the client's, else the studio's).
export function receiptText(sale, studio, currency, lang = 'en') {
  const T = TEXTS[LANGS.includes(lang) ? lang : 'en'];
  const m = (n) => formatMoney(n, currency);
  const head = [studio.name, studio.address, studio.phone].filter(Boolean).join('\n');
  const when = new Date(sale.at).toLocaleString(lang === 'en' || !LANGS.includes(lang) ? 'en-GB' : lang, { dateStyle: 'medium', timeStyle: 'short' });
  return [head, '', `${T.r_receipt} ${sale.id}, ${when}`, '', ...sale.lines.map((l) => `${l.qty} x ${l.name}${l.lot_number ? ` (${T.r_lot} ${l.lot_number})` : ''}  ${m(l.qty * l.price)}`),
    '', `${T.r_total} ${m(sale.total)}`, `${T.r_paid_by} ${T.r_methods[sale.method] || sale.method}`, '', T.r_thanks].join('\n').replace(/^\n+/, '');
}

// deps: { inventory (), lots (), financial (), clients (), today (), studio (), currency (), lang (), log, save, nextPaymentId () }
export function installSales(app, sqlite, deps) {
  for (const s of SALES_TABLES) sqlite.exec(s);
  const row = (r) => (r ? { ...r, lines: JSON.parse(r.lines) } : null);
  const get = (id) => row(sqlite.prepare('SELECT * FROM sales WHERE id = ?').get(Number(id)));
  const dayOk = (d) => /^\d{4}-\d{2}-\d{2}$/.test(String(d || ''));

  // the day's sales and the cash count
  app.get('/api/sales', (req, res) => {
    const day = dayOk(req.query.day) ? req.query.day : deps.today();
    const count = sqlite.prepare('SELECT * FROM cash_counts WHERE day = ?').get(day) || null;
    // without Money: not the takings of the day, only the count someone made (Henry, 2026-12-30)
    const cash = !req.may || req.may('finance') ? { ...cashExpected(day, deps.financial(), count ? count.float : 0), count }
      : { count: count && { float: count.float, counted: count.counted }, difference: count ? round(count.counted - count.expected) : null };
    res.json({ day, sales: sqlite.prepare('SELECT * FROM sales WHERE day = ? ORDER BY id DESC').all(day).map(row), cash });
  });

  app.post('/api/sales', (req, res) => {
    const b = req.body || {};
    const method = String(b.method || '').trim().slice(0, 40);
    if (!method) return res.status(400).json({ error: 'Say how it was paid' });
    const checked = saleLines(b.lines, deps.inventory(), deps.lots());
    if (checked.error) return res.status(400).json({ error: checked.error });
    const client = b.client_id ? deps.clients().find((c) => c.id === Number(b.client_id) && !c.archived) : null;
    const day = deps.today();
    const at = new Date().toISOString();
    for (const l of checked.lines) {
      const item = deps.inventory().find((i) => Number(i.id) === l.item_id);
      item.quantity = Math.max(0, (Number(item.quantity) || 0) - l.qty);
      if (!req.may || req.may('stock')) item.sale_price = l.price;   // offered next time; only with Stock (security audit 2026-12-20)
    }
    const pay = { id: deps.nextPaymentId(), client_id: client ? client.id : null, staff_id: null, amount: checked.total, method, type: 'payment',
      transaction_date: day, status: 'completed', source: 'counter', client_name: client ? client.name : '' };
    deps.financial().push(pay);
    const r = sqlite.prepare('INSERT INTO sales (day, at, client_id, client_name, lines, total, method, payment_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(day, at, pay.client_id, pay.client_name, JSON.stringify(checked.lines), checked.total, method, pay.id);
    pay.sale_id = Number(r.lastInsertRowid);
    deps.log({ category: 'financial', action: 'COUNTER_SALE', title: `Counter sale: ${formatMoney(checked.total, deps.currency())}`,
      details: checked.lines.map((l) => `${l.qty} x ${l.name}`).join(', ') + ` (${method})`, badgeColor: 'green' });
    deps.save();
    res.status(201).json(get(r.lastInsertRowid));
  });

  // the receipt, ready to send from the studio's own email (or WhatsApp, LINE)
  app.post('/api/sales/:id/receipt', (req, res) => {
    const sale = get(req.params.id);
    if (!sale) return res.status(404).json({ error: 'That sale was not found' });
    const client = sale.client_id ? deps.clients().find((c) => c.id === sale.client_id) : null;
    const email = String((req.body || {}).email || (client && client.email) || '').trim();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: 'The email address is not valid.' });
    const studio = deps.studio();
    const lang = (client && LANGS.includes(client.language) && client.language) || deps.lang() || 'en';
    const T = TEXTS[LANGS.includes(lang) ? lang : 'en'];
    res.json({ compose: { to_email: email, to_phone: (client && client.phone) || '', subject: `${studio.name ? studio.name + ': ' : ''}${T.r_receipt} ${sale.id}`,
      body: receiptText(sale, studio, deps.currency(), lang), channel: 'email' } });
  });

  // the end-of-day count: the float, the cash counted; the difference is worked out here
  app.post('/api/sales/cash-count', (req, res) => {
    const b = req.body || {};
    const day = dayOk(b.day) ? b.day : deps.today();
    // without Money: today's count, once (security audit 2026-12-20: any day could be rewritten later)
    const money = !req.may || req.may('finance');
    if (!money && day !== deps.today()) return res.status(403).json({ error: 'Only today can be counted. A past day needs the Money permission.' });
    if (!money && sqlite.prepare('SELECT 1 FROM cash_counts WHERE day = ?').get(day)) return res.status(403).json({ error: 'Today is already counted. A change needs the Money permission.' });
    const float = Number(b.float || 0), counted = Number(b.counted);
    if (!(Number.isFinite(float) && float >= 0) || !(Number.isFinite(counted) && counted >= 0)) return res.status(400).json({ error: 'Enter the amounts in the drawer, 0 or more.' });
    const exp = cashExpected(day, deps.financial(), float);
    sqlite.prepare(`INSERT INTO cash_counts (day, float, counted, expected, note, counted_at) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(day) DO UPDATE SET float = excluded.float, counted = excluded.counted, expected = excluded.expected, note = excluded.note, counted_at = excluded.counted_at`)
      .run(day, round(float), round(counted), exp.expected, String(b.note || '').slice(0, 500), new Date().toISOString());
    const diff = round(counted - exp.expected);
    deps.log({ category: 'financial', action: 'CASH_COUNT', title: `Cash counted: ${formatMoney(counted, deps.currency())}`,
      details: diff ? `${diff > 0 ? 'Over' : 'Short'} by ${formatMoney(Math.abs(diff), deps.currency())}` : 'Matches the cash taken', badgeColor: diff ? 'amber' : 'green' });
    res.json({ ...(money ? exp : {}), counted: round(counted), difference: diff });
  });

  return {
    // its payment was deleted in Finance: the sale goes, and its items are back in stock
    paymentRemoved: (paymentId) => {
      const s = row(sqlite.prepare('SELECT * FROM sales WHERE payment_id = ?').get(Number(paymentId)));
      if (!s) return;
      sqlite.prepare('DELETE FROM sales WHERE id = ?').run(s.id);
      for (const l of s.lines) {
        const item = deps.inventory().find((i) => Number(i.id) === l.item_id);
        if (item) item.quantity = (Number(item.quantity) || 0) + l.qty;
      }
    },
    ofClient: (clientId) => sqlite.prepare('SELECT * FROM sales WHERE client_id = ?').all(Number(clientId)).map(row),
    eraseClient: (clientId) => sqlite.prepare("UPDATE sales SET client_id = NULL, client_name = 'Erased client' WHERE client_id = ?").run(Number(clientId)),
  };
}
