import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';

// Ensure single local SQLite database file in ./data/
const defaultDataDir = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(defaultDataDir)) {
  try {
    fs.mkdirSync(defaultDataDir, { recursive: true });
  } catch (e) {
    console.warn('[SQLite] Notice creating data directory:', e?.message || e);
  }
}

const sqliteDbPath = process.env.SQLITE_DB_PATH || path.join(defaultDataDir, 'studio_crm.sqlite');

export const sqlite = new Database(sqliteDbPath);

// Enable WAL mode for high-concurrency reading/writing and durability
try {
  sqlite.pragma('journal_mode = WAL');
  sqlite.pragma('foreign_keys = ON');
} catch (e) {
  // Pragma settings applied where supported
}

// The tables the CRM writes with SQL. Clients, appointments and payments have their own (src/record-tables.js);
// everything else is in app_state (server.js). Older databases also hold empty tables Drizzle made before 1.0.49
// (users, staff, inventory...): nothing reads them, they are left as they are.
// Columns added after a database may already exist. CREATE TABLE IF NOT EXISTS will not add them, so each is
// applied here when missing.
// keep_until (1.0.50): the date the signed forms of an erased client are removed (src/erase.js)
const columnMigrations = [['documents', 'content', 'TEXT'], ['documents', 'keep_until', 'TEXT']];

const tableInitStatements = [
  `CREATE TABLE IF NOT EXISTS activity_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    category TEXT NOT NULL,
    action TEXT NOT NULL,
    title TEXT NOT NULL,
    details TEXT NOT NULL,
    user TEXT DEFAULT 'Admin Manager',
    badge_color TEXT DEFAULT 'blue',
    timestamp TEXT DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS inventory_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    item_name TEXT NOT NULL,
    item_id INTEGER,
    quantity INTEGER NOT NULL,
    change_type TEXT DEFAULT 'adjustment',
    logged_by TEXT DEFAULT 'Staff Lead',
    notes TEXT,
    timestamp TEXT DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS documents (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    entity_type TEXT,
    entity_id INTEGER,
    type TEXT NOT NULL,
    description TEXT,
    file_path TEXT,
    file_name TEXT,
    file_type TEXT,
    file_size INTEGER,
    content TEXT,
    keep_until TEXT,
    uploaded_at TEXT DEFAULT CURRENT_TIMESTAMP
  )`
];

tableInitStatements.forEach(stmt => {
  try {
    sqlite.exec(stmt);
  } catch (err) {
    console.warn('[SQLite] Table init warning:', err?.message || err);
  }
});

for (const [table, column, type] of columnMigrations) {
  try {
    const cols = sqlite.prepare(`PRAGMA table_info(${table})`).all().map(c => c.name);
    if (cols.length && !cols.includes(column)) {
      sqlite.prepare(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`).run();
      console.log(`[SQLite] Added missing column ${table}.${column}`);
    }
  } catch (e) {
    console.warn(`[SQLite] Could not add ${table}.${column}:`, e?.message || e);
  }
}
