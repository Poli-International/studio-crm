// 1.0.98: what a busy sample studio showed. See TECHNICAL_DOCUMENTATION.md.
import { describe, it, expect } from 'vitest';
import { safeIsoDate } from '../server.js';
import { badFigures, isConsultation } from '../src/bookings.js';
import { runningOut } from '../src/stock.js';
import { todayList } from '../src/today.js';
import { due, fill, TEXTS } from '../src/email.js';
import { paymentError } from '../src/payments.js';

describe('1.0.98', () => {
  it('reads a database time as UTC', () => {
    expect(safeIsoDate('2026-12-25 01:03:33')).toBe('2026-12-25T01:03:33.000Z');
    expect(safeIsoDate('2026-12-25T01:03:33.000Z')).toBe('2026-12-25T01:03:33.000Z');
  });
  it('refuses a length or an amount that cannot be right', () => {
    for (const m of [-30, 0, 1441, 99999, 'abc']) expect(badFigures({ duration_minutes: m })).toMatch(/length/);
    for (const m of [undefined, '', null, 15, '120', 1440]) expect(badFigures({ duration_minutes: m })).toBe(null);
    expect(badFigures({ estimated_price: -1 })).toMatch(/price/);
    expect(badFigures({ deposit_paid: '-5' })).toMatch(/deposit/);
    expect(badFigures({ estimated_price: 0, deposit_paid: '' })).toBe(null);
  });
  it('lists what runs out within 30 days', () => {
    const items = [{ id: 1, name: 'Gloves', quantity: 10 }, { id: 2, name: 'Ink', quantity: 500 }, { id: 3, name: 'Unused', quantity: 0 }, { id: 4, name: 'Gone', quantity: 0 }];
    expect(runningOut(items, { 1: 30, 2: 30, 4: 3 }).map((i) => [i.name, i.days])).toEqual([['Gone', 0], ['Gloves', 10]]);
  });
  it('a consultation needs no form, lots or aftercare, and sends no healing emails', () => {
    for (const s of ['Consultation', 'Free consultation', 'Beratung', 'Consulenza', 'ปรึกษา']) expect(isConsultation({ service_type: s })).toBe(true);
    for (const s of ['Custom Tattoo', 'Helix piercing', '', undefined]) expect(isConsultation({ service_type: s })).toBe(false);
    const at = new Date(Date.now() - 4 * 3600e3), client = { id: 1, name: 'A', email: 'a@example.com' };
    const visit = (service_type) => ({ id: 1, client_id: 1, service_type, status: 'completed', datetime: at.toISOString(), duration_minutes: 30, estimated_price: 0 });
    const steps = (s) => todayList({ appointments: [visit(s)], clientOf: () => client, forms: [], financial: [], lotsKept: true, day: at.toLocaleDateString('sv') })[0];
    expect(steps('Consultation').next).toBe('followup');
    expect(steps('Custom Tattoo').next).toBe('form');
    const on = { aftercare: { on: true, hours: 2 }, checkin: { on: false, days: 7 } };
    expect(due(on, [visit('Custom Tattoo')], () => client)).toHaveLength(1);
    expect(due(on, [visit('Consultation')], () => client)).toHaveLength(0);
  });
  it('refuses a payment day that is not a day', () => {
    expect(paymentError({ amount: 5, method: 'Cash', transaction_date: 'soon' })).toMatch(/date/);
    expect(paymentError({ amount: 5, method: 'Cash', transaction_date: '2026-12-25' })).toBe(null);
    expect(paymentError({ amount: 5, method: 'Cash' })).toBe(null);
  });
  it('without a studio phone no message says "call" with nothing after it, in any language', () => {
    for (const [lang, T] of Object.entries(TEXTS)) for (const [kind, t] of Object.entries(T)) {
      if (!Array.isArray(t) || !String(t[1]).includes('{phone}')) continue;
      const body = fill(t[1], {});
      expect(body, `${lang} ${kind}`).not.toContain('{phone}');
      expect(body, `${lang} ${kind}`).not.toMatch(/ \.|\ban\.|call|appele|rufen|llam|chiam|\bbel\b|bellen|ligar|ligue|โทร/);
      expect(fill(t[1], { phone: '123' })).toContain('123');
    }
  });
});
