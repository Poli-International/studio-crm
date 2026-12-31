// The rules for a booking, with no Express in it: server.js calls these from the appointment routes.
export const STATUSES = ['scheduled', 'confirmed', 'completed', 'cancelled', 'no-show'];
const FREE = ['cancelled', 'no-show'];            // these do not block the time
export const blocksTime = (status) => !FREE.includes(status);
const NOBODY = 'unassigned professional';          // the name the server gives a booking with no artist
const DEFAULT_MINUTES = 60;                        // the length of a booking that has none

// The date as a full timestamp, or null when it is missing or not a date.
export function toTimestamp(x) {
  if (x === undefined || x === null || x === '') return null;
  const d = new Date(x);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

// A length or an amount that cannot be right: the message to show, or null. A slip of the finger in the length kept the
// artist busy for weeks (1.0.98). Left out or empty: the usual values are used.
export function badFigures(b) {
  const given = (v) => v !== undefined && v !== null && v !== '';
  const m = Number(b.duration_minutes);
  if (given(b.duration_minutes) && !(m >= 1 && m <= 24 * 60)) return 'The length must be between 1 minute and 24 hours';
  if (['estimated_price', 'deposit_paid'].some((f) => given(b[f]) && Number(b[f]) < 0)) return 'The price and the deposit cannot be below 0';
  return null;
}

// A talk only: no form to sign, no lots, no aftercare, nothing to heal (1.0.98). By the service's name, in the CRM's languages.
export const isConsultation = (a) => /consul|beratung|ปรึกษา/i.test(String((a && (a.service_type || a.service)) || ''));

const text = (s) => String(s || '').trim().toLowerCase();
const span = (a) => {
  const start = new Date(a.datetime).getTime();
  const minutes = Number(a.duration_minutes) > 0 ? Number(a.duration_minutes) : DEFAULT_MINUTES;
  return [start, start + minutes * 60000];
};
const sameArtist = (a, b) => (a.staff_id && b.staff_id) ? a.staff_id === b.staff_id : (!!text(a.staff_name) && text(a.staff_name) !== NOBODY && text(a.staff_name) === text(b.staff_name));
const sameStation = (a, b) => !!text(a.station) && text(a.station) === text(b.station);

// What is still to pay for a visit: the price, less the deposit, less what was paid for it. Cancelled or a no-show owes
// nothing (Patrick, 2026-12-22). null = not known: done, and no payment was ever linked to it (visits before 1.0.86).
export function toPay(a, paid) {
  if (!blocksTime(a.status) || a.balance_cleared) return 0;
  if (a.status === 'completed' && paid === undefined && !a.balance_tracked) return null;
  return Math.max(0, Math.round((Number(a.estimated_price || a.price || 0) - Number(a.deposit_paid || 0) - (paid || 0)) * 100) / 100);
}

// A role without Money sees and sets the figures of a visit that is still to come, and no longer sees them once it is
// completed, cancelled or missed (Henry, 2026-12-30). A deposit still to be settled, or held as a credit, stays: the desk
// has to do something with it. What a client still owes is told by /api/balances, to everyone, on purpose.
export const isClosed = (a) => a.status === 'completed' || !blocksTime(a.status);
export function withoutMoney(a) {
  if (!isClosed(a)) return a;
  const { estimated_price: _p, price: _q, amount: _m, deposit_paid, deposit: _d, deposit_from: _f, to_pay: _t, ...rest } = a;
  const held = !blocksTime(a.status) && Number(deposit_paid) > 0 && a.deposit_choice !== 'keep';
  return { ...rest, money_hidden: true, ...(held ? { deposit_paid } : {}) };
}

// The first appointment that is in the way of `cand`, as { same: 'artist' | 'station', with }, or null. The artist is checked first.
export function findClash(cand, appointments) {
  const [s, e] = span(cand);
  const busy = appointments.filter((a) => a.id !== cand.id && !FREE.includes(a.status) && span(a)[0] < e && s < span(a)[1]);
  for (const same of ['artist', 'station']) {
    const a = busy.find((x) => (same === 'artist' ? sameArtist : sameStation)(cand, x));
    if (a) return { same, with: { id: a.id, client_name: a.client_name, staff_name: a.staff_name, station: a.station, datetime: a.datetime, duration_minutes: a.duration_minutes } };
  }
  return null;
}
