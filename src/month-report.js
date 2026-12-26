// The owner's month report (1.0.64): takings per artist, no-shows, rebooking, top services, stock spend.
// A pure function of the lists, so the same figures go to the screen, the PDF and the CSV.
import { signedAmount } from './payments.js';
import { dayOf } from './studio-day.js';

const NO_SHOW = ['no-show', 'no_show', 'noshow'];
const CANCELLED = ['cancelled', 'canceled'];
const st = (a) => String(a.status || '').toLowerCase();

// month: 'YYYY-MM'. Completed payments and refunds by their transaction day, appointments by their day, purchase orders by the day the
// order was paid (else made).
export function monthReport(month, { appointments = [], financial = [], staff = [], purchaseOrders = [] }) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(String(month || ''))) return { error: 'Choose a month.' };
  const inMonth = (d) => dayOf(d).slice(0, 7) === month;   // the studio's month, not the UTC one (1.0.92)
  const nameOf = (id) => (staff.find((p) => Number(p.id) === Number(id)) || {}).name
    || (appointments.find((a) => Number(a.staff_id) === Number(id) && a.staff_name) || {}).staff_name || 'No artist';   // someone who left keeps their name (1.0.99)
  const appts = appointments.filter((a) => !a.archived && inMonth(a.datetime || a.date));
  const pays = financial.filter((f) => f.status === 'completed' && inMonth(f.transaction_date));   // as For your accountant counts them

  const artists = new Map();
  const row = (id) => {
    const k = id == null || id === '' ? '' : String(Number(id));
    if (!artists.has(k)) artists.set(k, { staff_id: k ? Number(k) : null, artist: k ? nameOf(k) : 'No artist', takings: 0, appointments: 0, completed: 0, no_shows: 0 });
    return artists.get(k);
  };
  for (const f of pays) row(f.staff_id).takings += signedAmount(f);
  for (const a of appts) {
    const r = row(a.staff_id);
    r.appointments++;
    if (st(a) === 'completed') r.completed++;
    if (NO_SHOW.includes(st(a))) r.no_shows++;
  }

  // rebooking: of the clients seen this month, how many have a later booking that was not cancelled
  const seen = new Map();
  for (const a of appts) if (st(a) === 'completed' && a.client_id) {
    const t = Date.parse(a.datetime || '');
    if (Number.isFinite(t) && (!seen.has(a.client_id) || t > seen.get(a.client_id))) seen.set(a.client_id, t);
  }
  let rebooked = 0;
  for (const [cid, t] of seen) {
    if (appointments.some((b) => Number(b.client_id) === Number(cid) && Date.parse(b.datetime || '') > t && !CANCELLED.includes(st(b)) && !NO_SHOW.includes(st(b)))) rebooked++;
  }

  const services = new Map();
  for (const a of appts) if (st(a) === 'completed') {
    const k = String(a.service_type || a.service || 'Other').trim() || 'Other';
    services.set(k, (services.get(k) || 0) + 1);
  }
  const orders = purchaseOrders.filter((o) => inMonth(o.payment_date || o.created_at) && !CANCELLED.includes(String(o.status || '').toLowerCase()));
  const round = (n) => Math.round(n * 100) / 100;

  return {
    month,
    takings: round(pays.reduce((s, f) => s + signedAmount(f), 0)),
    appointments: appts.length,
    completed: appts.filter((a) => st(a) === 'completed').length,
    no_shows: appts.filter((a) => NO_SHOW.includes(st(a))).length,
    cancelled: appts.filter((a) => CANCELLED.includes(st(a))).length,
    clients_seen: seen.size, rebooked, rebooking_rate: seen.size ? Math.round((rebooked / seen.size) * 100) : null,
    artists: [...artists.values()].map((r) => ({ ...r, takings: round(r.takings) })).sort((x, y) => y.takings - x.takings),
    top_services: [...services.entries()].map(([service, count]) => ({ service, count })).sort((x, y) => y.count - x.count).slice(0, 10),
    stock_spend: round(orders.reduce((s, o) => s + (Number(o.totalCost) || 0), 0)), orders: orders.length,
  };
}
