// Lots and the visit (1.0.61): each stock item has its lots (number, expiry, quantity received); a visit (an
// appointment) records the lots used on it, which takes them out of stock; a recall lists every visit a lot was
// used on. The item keeps the newest lot's number and expiry, so the expiry warnings read it as before.
// ponytail: the quantity in stock is per item, not per lot; per-lot stock counts when a studio asks for them.
import { dayOf } from './studio-day.js';

const text = (v, n) => String(v == null ? '' : v).trim().slice(0, n);

// The lot an item names is one of its lots: at each start, and when an item is added or edited. It ran once per studio, so a
// lot typed on a stock item later was never offered on a visit (Henry, 2026-12-22). Returns how many were made.
export function lotsFromItems(inventory, lots) {
  let made = 0;
  for (const item of inventory) {
    const lot = text(item.lot_number, 60);
    if (!lot || lot === 'LOT-UNASSIGNED' || lots.some((l) => l.item_id === item.id && l.lot_number === lot)) continue;
    lots.push({ id: nextId(lots), item_id: item.id, lot_number: lot, exp_date: item.exp_date || '', quantity: Number(item.quantity) || 0,
      supplier: item.supplier || '', received_at: '', from_item: true });
    made++;
  }
  return made;
}
// after an item is added or edited: its lot is in the lots, with the expiry date typed on the item
export function keepItemLot(item, lots) {
  lotsFromItems([item], lots);
  const lot = lots.find((l) => l.item_id === item.id && l.lot_number === text(item.lot_number, 60));
  if (lot && item.exp_date) lot.exp_date = item.exp_date;
}
// a new item never takes the id of a removed one that still has lots: it would get its lots and their recall
export const nextItemId = (inventory, lots) => Math.max(nextId(inventory), ...lots.map((l) => (Number(l.item_id) || 0) + 1));
const nextId = (list) => list.reduce((m, r) => Math.max(m, Number(r.id) || 0), 0) + 1;

// every visit a lot was used on, oldest first
export function recallOf(lot, { appointments, clientOf }) {
  const out = [];
  for (const a of appointments) {
    for (const u of a.used || []) {
      if (Number(u.lot_id) !== Number(lot.id)) continue;
      const c = clientOf(a) || {};
      out.push({ appointment_id: a.id, datetime: a.datetime, client_id: a.client_id, client_name: c.name || a.client_name || '',
        phone: c.phone || '', email: c.email || '', staff_name: a.staff_name || '', service_type: a.service_type || '', qty: u.qty });
    }
  }
  return out.sort((x, y) => String(x.datetime).localeCompare(String(y.datetime)));
}

export function installLots(app, { inventory, lots, appointments, consumptions, clientOf, staffName, log, save, today }) {
  const itemOf = (id) => inventory().find((i) => Number(i.id) === Number(id));
  const lotOf = (id) => lots().find((l) => Number(l.id) === Number(id));
  const apptOf = (id) => appointments().find((a) => String(a.id) === String(id));
  const visits = (lot) => appointments().filter((a) => (a.used || []).some((u) => Number(u.lot_id) === Number(lot.id))).length;

  app.get('/api/stock/lots', (req, res) => res.json(lots().map((l) => ({ ...l, item_name: (itemOf(l.item_id) || {}).name || '', visits: visits(l) }))
    .sort((x, y) => String(y.received_at || y.exp_date).localeCompare(String(x.received_at || x.exp_date)))));

  // a lot received: the quantity goes into stock (without a lot number: the quantity only)
  const receive = (item, number, qty, exp, supplier) => {
    if (!number) { item.quantity = (Number(item.quantity) || 0) + qty; return null; }
    let lot = lots().find((l) => Number(l.item_id) === Number(item.id) && l.lot_number === number);
    if (lot) { lot.quantity = (Number(lot.quantity) || 0) + qty; if (exp) lot.exp_date = exp; }
    else {
      lot = { id: nextId(lots()), item_id: item.id, lot_number: number, exp_date: exp, quantity: qty, supplier: supplier || item.supplier || '', received_at: today() };
      lots().push(lot);
    }
    item.quantity = (Number(item.quantity) || 0) + qty;
    item.lot_number = lot.lot_number;
    item.exp_date = lot.exp_date || item.exp_date;
    log({ category: 'inventory', action: 'LOT_RECEIVED', title: `Lot received: ${item.name}`, details: `${number}, ${qty}${exp ? `, expires ${exp}` : ''}`, badgeColor: 'blue' });
    return lot;
  };
  const isDay = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d || '');

  app.post('/api/stock/lots', (req, res) => {
    const b = req.body || {};
    const item = itemOf(b.item_id);
    if (!item) return res.status(400).json({ error: 'Choose the item' });
    const number = text(b.lot_number, 60);
    if (!number) return res.status(400).json({ error: 'Enter the lot number' });
    const lot = receive(item, number, Math.max(0, Math.floor(Number(b.quantity) || 0)), isDay(b.exp_date) ? b.exp_date : '', text(b.supplier, 120));
    save();
    res.status(201).json(lot);
  });

  // a whole delivery (1.0.71, read from the invoice and checked by a person): every line is checked first, so
  // nothing goes into stock unless all of it can. A line without an item makes a new item.
  app.post('/api/stock/receive', (req, res) => {
    const b = req.body || {};
    const supplier = text(b.supplier, 120);
    const lines = Array.isArray(b.lines) ? b.lines.slice(0, 100) : [];
    if (!lines.length) return res.status(400).json({ error: 'There is no line to add' });
    const plan = [];
    for (const l of lines) {
      const item = l.item_id ? itemOf(l.item_id) : null;
      if (l.item_id && !item) return res.status(400).json({ error: 'An item of the list was not found' });
      const name = text(l.name, 160);
      if (!item && !name) return res.status(400).json({ error: 'Enter the name of each new item' });
      const qty = Number(l.quantity);
      if (!Number.isInteger(qty) || qty < 1 || qty > 100000) return res.status(400).json({ error: 'Enter how many of each were received' });
      if (l.exp_date && !isDay(l.exp_date)) return res.status(400).json({ error: 'An expiry date is not a date' });
      const price = l.unit_price === null || l.unit_price === '' || l.unit_price === undefined ? null : Number(l.unit_price);
      plan.push({ item, name, code: text(l.code, 60), qty, lot: text(l.lot_number, 60), exp: l.exp_date || '', price: Number.isFinite(price) && price >= 0 ? price : null });
    }
    let made = 0;
    for (const p of plan) {
      let item = p.item;
      if (!item) {
        item = { id: nextItemId(inventory(), lots()), name: p.name, sku: p.code, item_type: 'General', category: 'General', quantity: 0, supplier, lot_number: '', exp_date: '' };
        if (p.price !== null) item.price = item.unit_cost = p.price;
        inventory().push(item);
        made++;
      }
      receive(item, p.lot, p.qty, p.exp, supplier);
    }
    log({ category: 'inventory', action: 'DELIVERY_RECEIVED', title: `Delivery received${supplier ? `: ${supplier}` : ''}`, details: `${plan.length} line(s), ${made} new item(s)`, badgeColor: 'blue' });
    save();
    res.status(201).json({ lines: plan.length, new_items: made });
  });

  app.get('/api/stock/lots/:id/recall', (req, res) => {
    const lot = lotOf(req.params.id);
    if (!lot) return res.status(404).json({ error: 'That lot was not found' });
    res.json({ lot: { ...lot, item_name: (itemOf(lot.item_id) || {}).name || '' }, visits: recallOf(lot, { appointments: appointments(), clientOf }) });
  });

  // a lot used on a visit: out of stock, on the visit, and in the materials report
  app.post('/api/appointments/:id/used', (req, res) => {
    const a = apptOf(req.params.id);
    if (!a) return res.status(404).json({ error: 'That appointment was not found' });
    const b = req.body || {};
    const lot = lotOf(b.lot_id);
    const item = itemOf(lot ? lot.item_id : b.item_id);
    if (!item) return res.status(400).json({ error: 'Choose the item' });
    if (b.lot_id && !lot) return res.status(400).json({ error: 'That lot was not found' });
    const qty = Math.floor(Number(b.qty) || 0);
    if (qty < 1 || qty > 10000) return res.status(400).json({ error: 'Enter how many were used' });
    const c = clientOf(a) || {};
    const entry = { item_id: item.id, item_name: item.name, lot_id: lot ? lot.id : null, lot_number: lot ? lot.lot_number : '', qty, at: new Date().toISOString() };
    const use = { id: nextId(consumptions()), appointment_id: a.id, client_name: c.name || a.client_name || '', artist_name: staffName(a), procedure_type: a.service_type || '',
      date: dayOf(a.datetime), items: [{ id: item.id, name: item.name, qty, lot_number: entry.lot_number }] };
    entry.consumption_id = use.id;
    // what really left the stock: a later delete gives back only that (security audit 2026-12-20: it gave back the full qty)
    entry.taken = Math.min(qty, Math.max(0, Number(item.quantity) || 0));
    a.used = (a.used || []).concat(entry);
    item.quantity = Math.max(0, (Number(item.quantity) || 0) - qty);
    consumptions().push(use);
    save();
    res.status(201).json({ used: a.used, quantity: item.quantity });
  });

  // a mistake taken back: the quantity returns to stock
  app.delete('/api/appointments/:id/used/:n', (req, res) => {
    const a = apptOf(req.params.id);
    const n = Number(req.params.n);
    // of: how many lines the page showed. A double click, or another computer, took out the next line too (1.0.99)
    if (a && req.query.of !== undefined && Number(req.query.of) !== (a.used || []).length) return res.json({ used: a.used || [] });
    if (!a || !a.used || !a.used[n]) return res.status(404).json({ error: 'That line was not found' });
    const [entry] = a.used.splice(n, 1);
    const item = itemOf(entry.item_id);
    if (item) item.quantity = (Number(item.quantity) || 0) + (entry.taken != null ? entry.taken : entry.qty);   // older lines: as before
    const list = consumptions();
    const i = list.findIndex((u) => u.id === entry.consumption_id);
    if (i >= 0) list.splice(i, 1);
    save();
    res.json({ used: a.used });
  });
}
