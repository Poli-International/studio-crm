import { describe, it, expect } from 'vitest';
import { todayList, STEPS } from '../src/today.js';
import { needOf } from '../src/access.js';

// Today (1.0.60): the day's appointments in time order, each with its next step.
const day = '2026-12-20';
const at = (hh, mm, d = day) => new Date(`${d}T${hh}:${mm}:00`).toISOString();   // local time, as the studio sees it
const ann = { id: 1, name: 'Ann Lee', aftercare_given: [] };
const bob = { id: 2, name: 'Bob Kim' };
const clientOf = (a) => ({ 1: ann, 2: bob })[a.client_id];
const base = { clientOf, forms: [], financial: [], day };

describe('Today', () => {
  it('only today, in time order; yesterday, tomorrow and archived left out', () => {
    const appointments = [
      { id: 3, client_id: 2, datetime: at('15', '00'), status: 'scheduled' },
      { id: 1, client_id: 1, datetime: at('10', '30'), status: 'confirmed' },
      { id: 2, client_id: 1, datetime: at('10', '00', '2026-12-19'), status: 'completed' },
      { id: 4, client_id: 1, datetime: at('12', '00'), status: 'scheduled', archived: true },
    ];
    expect(todayList({ ...base, appointments }).map((t) => t.id)).toEqual([1, 3]);
  });

  it('the steps in order, each one done by what really happened', () => {
    const a = { id: 1, client_id: 1, datetime: at('10', '00'), status: 'scheduled', estimated_price: 200, deposit_paid: 50 };
    const appointments = [a];
    const next = () => todayList({ ...base, appointments }).at(0).next;
    expect(next()).toBe('arrived');
    a.arrived_at = new Date().toISOString();
    expect(next()).toBe('form');
    base.forms = [{ client_id: 1, signed: false, at: at('09', '00') }];
    expect(next()).toBe('form');                                   // a form not signed is not a signed form
    base.forms = [{ client_id: 1, signed: true, at: at('09', '00', '2026-10-01') }];
    expect(next()).toBe('form');                                   // signed long ago: sign again for this visit
    base.forms = [{ client_id: 1, signed: true, at: at('09', '00') }];
    expect(next()).toBe('done');
    a.status = 'completed';
    expect(next()).toBe('paid');
    base.financial = [{ client_id: 1, amount: 150, transaction_date: day, type: 'payment', status: 'completed' }];
    expect(next()).toBe('aftercare');
    ann.aftercare_given = [{ appointment_id: 99 }];
    expect(next()).toBe('aftercare');                              // for another visit
    ann.aftercare_given = [{ appointment_id: 1 }];
    expect(next()).toBe('followup');
    appointments.push({ id: 5, client_id: 1, datetime: at('10', '00', '2027-01-20'), status: 'cancelled' });
    expect(next()).toBe('followup');                               // a cancelled booking is not a follow-up
    appointments.push({ id: 6, client_id: 1, datetime: at('10', '00', '2027-01-21'), status: 'scheduled' });
    expect(next()).toBeNull();
    expect(Object.keys(todayList({ ...base, appointments }).at(0).steps)).toEqual(STEPS);
    base.forms = []; base.financial = [];
  });

  it('a deposit that covers the price counts as paid; a cancelled visit has no next step', () => {
    const appointments = [
      { id: 1, client_id: 2, datetime: at('10', '00'), status: 'completed', arrived_at: 'x', estimated_price: 80, deposit_paid: 80 },
      { id: 2, client_id: 2, datetime: at('11', '00'), status: 'cancelled' },
    ];
    const [one, two] = todayList({ ...base, forms: [{ client_id: 2, signed: true, at: at('09', '00') }], appointments });
    expect(one.steps.paid).toBe(true);
    expect(two.next).toBeNull();
  });

  it('a refund is not a payment', () => {
    const appointments = [{ id: 1, client_id: 2, datetime: at('10', '00'), status: 'completed', arrived_at: 'x', estimated_price: 80 }];
    const [t] = todayList({ ...base, appointments, financial: [{ client_id: 2, amount: -80, transaction_date: day, type: 'refund' }] });
    expect(t.steps.paid).toBe(false);
  });

  it('anyone who works with clients sees Today and marks an arrival', () => {
    expect(needOf('GET', '/api/today')).toEqual(['any']);
    expect(needOf('POST', '/api/appointments/:id/arrived')).toEqual(['clients']);
  });
});
