// Clients, appointments and payments: one row per record (1.0.49); stock items and lots too (1.0.61). The CRM keeps working on its lists in memory;
// a save writes only the records whose JSON changed since the last save, and removes the rows of records that
// left the list. The fields a question needs are columns computed from the record (SQLite generated columns),
// with an index: "the appointments of client 12", "the payments of March" are one query.
// ponytail: the record itself stays JSON in `data`; real typed columns per field only if a route ever reads SQL directly.
export const RECORD_TABLES = {
  clients: { table: 'clients', columns: { name: 'TEXT', phone: 'TEXT', email: 'TEXT', archived: 'INTEGER' }, index: ['name'] },
  appointments: { table: 'appointments', columns: { client_id: 'INTEGER', staff_id: 'INTEGER', datetime: 'TEXT', status: 'TEXT' }, index: ['client_id', 'staff_id', 'datetime'] },
  // 1.0.61: stock and its lots
  inventory: { table: 'stock_items', columns: { name: 'TEXT', sku: 'TEXT', lot_number: 'TEXT', exp_date: 'TEXT' }, index: ['name', 'sku'] },
  stockLots: { table: 'stock_lots', columns: { item_id: 'INTEGER', lot_number: 'TEXT', exp_date: 'TEXT' }, index: ['item_id', 'lot_number'] },
  financial: { table: 'payments', columns: { client_id: 'INTEGER', staff_id: 'INTEGER', amount: 'REAL', type: 'TEXT', status: 'TEXT', transaction_date: 'TEXT' }, index: ['client_id', 'transaction_date'] },
};

// A record without a whole-number id, or with an id an earlier record of the list already has, gets the next
// free id: a table keeps one row per id, so two records with one id would become one. Returns how many changed.
export function fixIds(list) {
  let next = list.reduce((m, r) => Math.max(m, Number.isInteger(Number(r.id)) ? Number(r.id) : 0), 0) + 1;
  const seen = new Set();
  let fixed = 0;
  for (const r of list) {
    const n = Number(r.id);
    if (!Number.isInteger(n) || n < 1 || seen.has(n)) { r.id = next++; fixed++; } else if (r.id !== n) r.id = n;
    seen.add(r.id);
  }
  return fixed;
}

// The tables for one database. A table of the same name made by a CRM before 1.0.49 (Drizzle's, never written to)
// is dropped when empty, and renamed when it holds rows: nothing in it is lost.
export function recordTables(sqlite) {
  const out = {};
  for (const [key, { table, columns, index }] of Object.entries(RECORD_TABLES)) {
    const cols = sqlite.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
    if (cols.length && !cols.includes('data')) {
      if (sqlite.prepare(`SELECT count(*) n FROM ${table}`).get().n) sqlite.exec(`ALTER TABLE ${table} RENAME TO unused_${table}_before_1_0_49_${Date.now()}`);
      else sqlite.exec(`DROP TABLE ${table}`);
    }
    const generated = Object.entries(columns).map(([c, type]) => `, ${c} ${type} GENERATED ALWAYS AS (json_extract(data, '$.${c}')) VIRTUAL`).join('');
    sqlite.exec(`CREATE TABLE IF NOT EXISTS ${table} (id INTEGER PRIMARY KEY, data TEXT NOT NULL${generated})`);
    for (const c of index) sqlite.exec(`CREATE INDEX IF NOT EXISTS ${table}_${c} ON ${table} (${c})`);

    const put = sqlite.prepare(`INSERT INTO ${table} (id, data) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data`);
    const remove = sqlite.prepare(`DELETE FROM ${table} WHERE id = ?`);
    const saved = new Map();   // id -> the JSON in the table
    out[key] = {
      count: () => sqlite.prepare(`SELECT count(*) n FROM ${table}`).get().n,
      // the rows into the list (the list is emptied first)
      load(list) {
        const rows = sqlite.prepare(`SELECT id, data FROM ${table} ORDER BY id`).all();
        saved.clear();
        list.splice(0, list.length, ...rows.map((r) => { saved.set(r.id, r.data); return JSON.parse(r.data); }));
      },
      // the list into the rows: changed records written, records gone removed. Call inside a transaction.
      save(list) {
        const fixed = fixIds(list);
        if (fixed) console.warn(`[tables] ${fixed} record(s) of ${table} had no id of their own and got a new one`);
        const now = new Set();
        for (const r of list) {
          const json = JSON.stringify(r);
          now.add(r.id);
          if (saved.get(r.id) !== json) { put.run(r.id, json); saved.set(r.id, json); }
        }
        for (const id of [...saved.keys()]) if (!now.has(id)) { remove.run(id); saved.delete(id); }
      },
    };
  }
  return out;
}
