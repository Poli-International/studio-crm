import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { saleLines, cashExpected, receiptText } from '../src/sales.js';
import { TEXTS, LANGS } from '../src/email.js';
import { needOf } from '../src/access.js';

// 1.0.67: counter sales, the receipt, the cash count.
describe('1.0.67, by themselves', () => {
  const items = [{ id: 1, name: 'Aftercare spray', sku: 'AFT-1', quantity: 5 }, { id: 2, name: 'Titanium labret', quantity: 0 }];
  it('a sale needs items that exist, how many and a price; the total is worked out here', () => {
    expect(saleLines([], items).error).toMatch(/at least one/);
    expect(saleLines([{ item_id: 9, qty: 1, price: 5 }], items).error).toMatch(/no longer/);
    expect(saleLines([{ item_id: 1, qty: 0, price: 5 }], items).error).toMatch(/how many/);
    expect(saleLines([{ item_id: 1, qty: 1, price: 'x' }], items).error).toMatch(/price/);
    expect(saleLines([{ item_id: 1, qty: 1, price: 0 }], items).error).toMatch(/above 0/);
    const r = saleLines([{ item_id: 1, qty: 2, price: 9.99 }, { item_id: 2, qty: 1, price: 30, lot_id: 4 }], items, [{ id: 4, item_id: 2, lot_number: 'TI-77' }]);
    expect(r.total).toBe(49.98);
    expect(r.lines[1]).toMatchObject({ name: 'Titanium labret', lot_number: 'TI-77' });
    expect(saleLines([{ item_id: 1, qty: 1, price: 5, lot_id: 4 }], items, [{ id: 4, item_id: 2 }]).error).toMatch(/lot/);
  });
  it("the drawer: the float plus the day's cash payments less cash refunds; card, pending and other days left out", () => {
    const f = [{ transaction_date: '2027-01-05', method: 'Cash', amount: 50 }, { transaction_date: '2027-01-05', method: 'cash ', amount: 20, type: 'payment' },
      { transaction_date: '2027-01-05', method: 'Cash', amount: 10, type: 'refund' }, { transaction_date: '2027-01-05', method: 'Card', amount: 99 },
      { transaction_date: '2027-01-05', method: 'Cash', amount: 500, status: 'pending' }, { transaction_date: '2027-01-04', method: 'Cash', amount: 7 }];
    expect(cashExpected('2027-01-05', f, 100)).toEqual({ taken: 70, refunded: 10, payments: 2, expected: 160 });
  });
  it('the receipt, in the 8 languages', () => {
    for (const l of LANGS) {
      const t = receiptText({ id: 3, at: '2027-01-02T10:00:00Z', lines: [{ qty: 2, name: 'Spray', price: 9.5, lot_number: 'L1' }], total: 19, method: 'Card' }, { name: 'Ink' }, { code: 'EUR' }, l);
      expect(t).toContain(TEXTS[l].r_receipt + ' 3');
      expect(t).toContain(TEXTS[l].r_methods.Card);
      expect(t).toMatch(/19/);
    }
  });
  it('those who take payments sell, see the day and count the drawer', () => {
    expect(needOf('GET', '/api/sales')).toEqual(['clients']);
    expect(needOf('POST', '/api/sales')).toEqual(['clients']);
    expect(needOf('POST', '/api/sales/cash-count')).toEqual(['clients']);
  });
});

const PORT = 3486;
const base = `http://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let dir, proc;
const call = async (method, p, body) => {
  const res = await fetch(base + p, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch (e) { /* not JSON */ }
  return { status: res.status, body: json, text };
};
const start = async () => {
  proc = spawn(process.execPath, ['server.js'], { cwd: path.resolve(__dirname, '..'), stdio: 'ignore',
    env: { ...process.env, PORT: String(PORT), HTTPS_PORT: '0', STUDIO_CRM_TRIAL: '', STUDIO_CRM_OPEN: '', STUDIO_CRM_UPDATE_FEED: 'http://127.0.0.1:9/no-feed',
      SQLITE_DB_PATH: path.join(dir, 'studio.sqlite'), STUDIO_CRM_STORAGE: path.join(dir, 'storage') } });
  for (let i = 0; !(await fetch(base).then(() => true, () => false)); i++) { if (i > 80) throw new Error('The CRM did not start'); await sleep(300); }
  await call('POST', '/api/access/skip');
};
const stop = async () => { proc.kill('SIGTERM'); await new Promise((r) => proc.on('exit', r)); await sleep(300); };
beforeAll(async () => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'crm-1067-')); await start(); }, 60000);
afterAll(async () => { if (proc) await stop(); try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { /* Windows */ } });

describe('1.0.67 on the running CRM', () => {
  let item, sale;
  it('a sale takes the items out of stock and records the payment in the money ledger', async () => {
    item = (await call('GET', '/api/inventory')).body.find((i) => i.quantity >= 3);
    const before = item.quantity;
    expect((await call('POST', '/api/sales', { lines: [{ item_id: item.id, qty: 2, price: 12.5 }] })).status).toBe(400);   // how it was paid
    const r = await call('POST', '/api/sales', { lines: [{ item_id: item.id, qty: 2, price: 12.5 }], method: 'Cash' });
    expect(r.status).toBe(201);
    sale = r.body;
    expect(sale).toMatchObject({ total: 25, method: 'Cash' });
    const now = (await call('GET', '/api/inventory')).body.find((i) => i.id === item.id);
    expect(now.quantity).toBe(before - 2);
    expect(now.sale_price).toBe(12.5);
    const pay = (await call('GET', '/api/financial')).body.find((f) => f.id === sale.payment_id);
    expect(pay).toMatchObject({ amount: 25, method: 'Cash', source: 'counter', status: 'completed' });
  });
  it('the receipt goes to the address given; a wrong address is refused', async () => {
    expect((await call('POST', `/api/sales/${sale.id}/receipt`, { email: 'nope' })).status).toBe(400);
    const r = await call('POST', `/api/sales/${sale.id}/receipt`, { email: 'buyer@example.com' });
    expect(r.body.compose).toMatchObject({ to_email: 'buyer@example.com' });
    expect(r.body.compose.body).toContain(item.name);
  });
  it('the cash count: the day lists the sale; the difference is worked out', async () => {
    const d = (await call('GET', '/api/sales')).body;
    expect(d.sales.map((s) => s.id)).toContain(sale.id);
    const r = await call('POST', '/api/sales/cash-count', { float: 100, counted: d.cash.taken + 100 - 5 });
    expect(r.body.difference).toBe(-5);
    expect((await call('GET', '/api/sales')).body.cash.count).toMatchObject({ float: 100 });
    expect((await call('POST', '/api/sales/cash-count', { counted: -1 })).status).toBe(400);
  });
  it('sales and the count are kept across a restart', async () => {
    await stop(); await start();
    const d = (await call('GET', '/api/sales')).body;
    expect(d.sales.map((s) => s.id)).toContain(sale.id);
    expect(d.cash.count).toBeTruthy();
    expect((await call('GET', '/api/financial')).body.some((f) => f.id === sale.payment_id)).toBe(true);
  }, 60000);
});
