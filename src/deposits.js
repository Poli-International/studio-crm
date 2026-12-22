// What happens to the deposit of a cancelled or missed appointment (Henry, 2026-12-21), with no Express in it: server.js
// and the online demo call these. A credit is not new money: it stays on the appointment it was paid for
// (deposit_choice 'credit'), and using it takes it to the new one. The payments in Finance are never changed by that, so
// takings, the month report and what the accountant already has stay the same.
import { blocksTime, toPay } from './bookings.js';

const cents = (n) => Math.round(n * 100) / 100;
const paidOn = (a) => Math.max(0, Number(a.deposit_paid) || 0);

// the credit held on one appointment
export const creditOn = (a) => (a.deposit_choice === 'credit' && !blocksTime(a.status) ? paidOn(a) : 0);
export const creditOf = (appointments, clientId) => cents(appointments.filter((a) => a.client_id && Number(a.client_id) === Number(clientId)).reduce((t, a) => t + creditOn(a), 0));

// deposit_from says where a deposit came from: its payment is still linked to that first appointment
function move(from, to, amount) {
  from.deposit_paid = cents(paidOn(from) - amount);
  if (!from.deposit_paid) delete from.deposit_choice;
  to.deposit_paid = cents(paidOn(to) + amount);
  to.deposit_from = (to.deposit_from || []).concat({ appointment_id: from.id, amount });
}
// how much more an appointment can take: what is still to pay, or no limit when it has no price
const room = (a, paid) => (Number(a.estimated_price || a.price || 0) > 0 ? toPay(a, paid) || 0 : Infinity);

// The client's credit goes on their new appointment, the oldest first, up to its price. Returns what was used.
export function useCredit(to, appointments, paid) {
  if (!to.client_id) return 0;
  let used = 0;
  const held = appointments.filter((a) => a !== to && Number(a.client_id) === Number(to.client_id) && creditOn(a) > 0)
    .sort((a, b) => String(a.datetime || '').localeCompare(String(b.datetime || '')));
  for (const from of held) {
    const amount = cents(Math.min(creditOn(from), room(to, paid)));
    if (amount > 0) { move(from, to, amount); used = cents(used + amount); }
  }
  return used;
}

// The studio's choice: 'keep', 'credit', 'refund' or 'move' (to another appointment of the same client; what does not fit
// under its price stays as a credit). `refund(appointment, before)` records the money given back.
export function settleDeposit(a, { choice, to, paid, refund }) {
  const before = paidOn(a);
  if (blocksTime(a.status)) return { error: 'Only a cancelled or missed appointment can have its deposit settled' };
  if (!before) return { error: 'There is no deposit on this appointment' };
  if (choice === 'keep') a.deposit_choice = 'keep';
  else if (choice === 'credit') {
    if (!a.client_id) return { error: 'Choose a client for this appointment first' };
    a.deposit_choice = 'credit';
  } else if (choice === 'refund') {
    a.deposit_paid = 0;
    delete a.deposit_choice;
    refund(a, before);
  } else if (choice === 'move') {
    if (!to || to === a || !a.client_id || Number(to.client_id) !== Number(a.client_id) || !blocksTime(to.status) || to.status === 'completed') return { error: 'Choose a coming appointment of the same client' };
    const amount = cents(Math.min(before, room(to, paid)));
    if (!(amount > 0)) return { error: 'That appointment is already paid' };
    a.deposit_choice = 'credit';   // what is left over
    move(a, to, amount);
  } else return { error: 'Choose what happens to the deposit' };
  return { ok: true };
}

// A deposit's payment was deleted in Finance: off the appointment it was paid for, or off the one it has moved to since.
export function takeOffDeposit(appointments, id, amount) {
  const a = appointments.find((x) => x.id === id);
  let left = amount;
  if (a) {
    const here = Math.min(left, paidOn(a));
    a.deposit_paid = cents(paidOn(a) - here);
    left = cents(left - here);
  }
  for (const b of appointments) for (const f of b.deposit_from || []) {
    const part = Math.min(left, f.appointment_id === id ? f.amount : 0);
    if (!(part > 0)) continue;
    f.amount = cents(f.amount - part);
    left = cents(left - part);
    takeOffDeposit(appointments, b.id, part);
  }
}
