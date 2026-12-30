// Today (1.0.60): the day's appointments in time order, each with its next step.
// The steps of a visit, in order: arrived, form signed, lots used (1.0.61), session done, paid, aftercare given,
// follow-up booked (or not needed: `no_followup`, 1.0.94). A studio that keeps no lots has nothing to record there: that step counts as done.
import { studioDay, dayOf } from './studio-day.js';
import { isConsultation, toPay, isClosed, withoutMoney } from './bookings.js';

export const STEPS = ['arrived', 'form', 'lots', 'done', 'paid', 'aftercare', 'followup'];
const OFF = ['cancelled', 'no-show'];
const DAY = 24 * 3600e3;

// forms: [{ client_id, signed, at }] (at: when the form was saved); financial: the payments
export function todayList({ appointments, clientOf, forms, financial, lotsKept = false, day = studioDay() }) {
  const t = (a) => new Date(a.datetime).getTime();
  return appointments
    .filter((a) => a && a.datetime && !a.archived && studioDay(new Date(a.datetime)) === day)
    .sort((x, y) => t(x) - t(y))
    .map((a) => {
      const client = clientOf(a) || {};
      const cid = Number(a.client_id);
      const start = t(a);
      // a form signed in the 30 days before the visit counts for it, unless a visit already done used it (1.0.97). One signed for
      // a cancelled or deleted appointment still counts: the client did sign.
      // ponytail: judged by the day, so two visits on one day share a form; a form linked to its visit would tell them apart
      const lastVisit = appointments.reduce((m, b) => (b !== a && Number(b.client_id) === cid && b.status === 'completed' && dayOf(b.datetime) < day && dayOf(b.datetime) > m ? dayOf(b.datetime) : m), '');
      const price = Number(a.estimated_price || a.price || 0);
      // a payment recorded for another of the client's visits is not this one's (1.0.98)
      const paidToday = financial.some((f) => Number(f.client_id) === cid && (!f.appointment_id || Number(f.appointment_id) === Number(a.id)) && f.transaction_date === day && f.type !== 'refund' && f.status !== 'refunded' && f.source !== 'deposit');   // a deposit taken today is not the session paid
      const talk = isConsultation(a);
      // what was paid for this visit on any day: paid ahead, it was asked again in full (1.0.99)
      const mine = financial.filter((f) => Number(f.appointment_id) === Number(a.id) && f.source !== 'deposit' && f.status !== 'pending');
      const left = toPay(a, mine.length ? mine.reduce((s, f) => s + (f.type === 'refund' ? -1 : 1) * Number(f.amount || 0), 0) : undefined);
      const steps = {
        arrived: !!a.arrived_at || a.status === 'completed',
        form: talk || forms.some((f) => Number(f.client_id) === cid && f.signed && new Date(f.at).getTime() >= start - 30 * DAY && dayOf(f.at) > lastVisit),
        lots: talk || !lotsKept || (a.used || []).length > 0,
        done: a.status === 'completed',
        paid: paidToday || (talk && !(price > 0)) || (price > 0 && (left === null ? Number(a.deposit_paid || 0) >= price : left === 0)),
        aftercare: talk || (client.aftercare_given || []).some((g) => String(g.appointment_id) === String(a.id)),
        followup: !!a.no_followup || appointments.some((b) => b !== a && Number(b.client_id) === cid && t(b) > start && !OFF.includes(b.status) && !b.archived),
      };
      const off = OFF.includes(a.status);
      return {
        id: a.id, datetime: a.datetime, duration_minutes: a.duration_minutes || 60, status: a.status || 'scheduled',
        client_id: a.client_id, client_name: client.name || a.client_name || '', staff_id: a.staff_id || null, staff_name: a.staff_name || '', station: a.station || '',
        service_type: a.service_type || '', price, deposit_paid: Number(a.deposit_paid || 0), to_pay: left, no_followup: !!a.no_followup,
        steps, next: off ? null : (STEPS.find((s) => !steps[s]) || null),
      };
    });
}

// Before 1.0.97 a new appointment could take a deleted one's number, and its aftercare with it. Such a sheet names another
// day than the appointment and was given before the appointment's day: it keeps its record, without the link.
export function unlinkOldAftercare(clients, appointments) {
  const byId = new Map(appointments.map((a) => [String(a.id), a]));
  let n = 0;
  for (const c of clients) for (const g of c.aftercare_given || []) {
    const a = g.appointment_id && byId.get(String(g.appointment_id));
    if (!a) continue;
    const day = dayOf(a.datetime || a.date), named = (/\d{4}-\d\d-\d\d$/.exec(g.procedure || '') || [])[0];
    if (Number(a.client_id) !== Number(c.id) || (named && named !== day && dayOf(g.given_at) < day)) { g.appointment_id = null; n++; }
  }
  return n;
}

export function installToday(app, { appointments, clientOf, forms, financial, lotsKept, log, save }) {
  app.get('/api/today', (req, res) => {
    const list = todayList({ appointments: appointments(), clientOf, forms: forms(), financial: financial(), lotsKept: lotsKept() });
    if (!req.may || req.may('finance')) return res.json(list);
    // without Money: of a finished visit only what is still to be paid, and a deposit still to be settled (1.1.1)
    res.json(list.map((t) => {
      if (!isClosed(t)) return t;
      const a = appointments().find((x) => x.id === t.id);
      return { ...t, price: 0, deposit_paid: withoutMoney(a).deposit_paid || 0, to_pay: t.steps.paid ? 0 : t.to_pay === null ? Math.max(0, t.price - t.deposit_paid) : t.to_pay };
    }));
  });
  app.post('/api/appointments/:id/arrived', (req, res) => {
    const a = appointments().find((x) => String(x.id) === String(req.params.id));
    if (!a) return res.status(404).json({ error: 'That appointment was not found' });
    if (!a.arrived_at) {
      a.arrived_at = new Date().toISOString();
      const c = clientOf(a);
      log({ category: 'client', action: 'ARRIVED', title: `Arrived: ${(c && c.name) || a.client_name || ''}`, details: a.service_type || '', badgeColor: 'blue' });
      save();
    }
    res.json({ ok: true, arrived_at: a.arrived_at });
  });
  // no next visit to book: Today asked for one before "All done" (Henry, 2026-12-22)
  app.post('/api/appointments/:id/no-followup', (req, res) => {
    const a = appointments().find((x) => String(x.id) === String(req.params.id));
    if (!a) return res.status(404).json({ error: 'That appointment was not found' });
    a.no_followup = true;
    save();
    res.json({ ok: true });
  });
}
