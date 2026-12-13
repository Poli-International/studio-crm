// Lots and the visit (1.0.61): each stock item has its lots (number, expiry, quantity received); a visit (an
// appointment) records the lots used on it, which takes them out of stock; a recall lists every visit a lot was
// used on. The item keeps the newest lot's number and expiry, so the expiry warnings read it as before.
// ponytail: the quantity in stock is per item, not per lot; per-lot stock counts when a studio asks for them.

const text = (v, n) => String(v == null ? '' : v).trim().slice(0, n);

// Once, for a studio from before 1.0.61: the lot each item names becomes its first lot. Returns how many were made.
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

  // a lot received: the quantity goes into stock
  app.post('/api/stock/lots', (req, res) => {
    const b = req.body || {};
    const item = itemOf(b.item_id);
    if (!item) return res.status(400).json({ error: 'Choose the item' });
    const number = text(b.lot_number, 60);
    if (!number) return res.status(400).json({ error: 'Enter the lot number' });
    const qty = Math.max(0, Math.floor(Number(b.quantity) || 0));
    const exp = /^\d{4}-\d{2}-\d{2}$/.test(b.exp_date || '') ? b.exp_date : '';
    let lot = lots().find((l) => Number(l.item_id) === Number(item.id) && l.lot_number === number);
    if (lot) { lot.quantity = (Number(lot.quantity) || 0) + qty; if (exp) lot.exp_date = exp; }
    else {
      lot = { id: nextId(lots()), item_id: item.id, lot_number: number, exp_date: exp, quantity: qty, supplier: text(b.supplier, 120) || item.supplier || '', received_at: today() };
      lots().push(lot);
    }
    item.quantity = (Number(item.quantity) || 0) + qty;
    item.lot_number = lot.lot_number;
    item.exp_date = lot.exp_date || item.exp_date;
    log({ category: 'inventory', action: 'LOT_RECEIVED', title: `Lot received: ${item.name}`, details: `${number}, ${qty}${exp ? `, expires ${exp}` : ''}`, badgeColor: 'blue' });
    save();
    res.status(201).json(lot);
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
      date: String(a.datetime || '').slice(0, 10), items: [{ id: item.id, name: item.name, qty, lot_number: entry.lot_number }] };
    entry.consumption_id = use.id;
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
    if (!a || !a.used || !a.used[n]) return res.status(404).json({ error: 'That line was not found' });
    const [entry] = a.used.splice(n, 1);
    const item = itemOf(entry.item_id);
    if (item) item.quantity = (Number(item.quantity) || 0) + entry.qty;
    const list = consumptions();
    const i = list.findIndex((u) => u.id === entry.consumption_id);
    if (i >= 0) list.splice(i, 1);
    save();
    res.json({ used: a.used });
  });
}
