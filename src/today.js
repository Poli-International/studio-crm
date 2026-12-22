// Today (1.0.60): the day's appointments in time order, each with its next step.
// The steps of a visit, in order: arrived, form signed, lots used (1.0.61), session done, paid, aftercare given,
// follow-up booked (or not needed: `no_followup`, 1.0.94). A studio that keeps no lots has nothing to record there: that step counts as done.
import { studioDay } from './studio-day.js';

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
      const price = Number(a.estimated_price || a.price || 0);
      const paidToday = financial.some((f) => Number(f.client_id) === cid && f.transaction_date === day && f.type !== 'refund' && f.status !== 'refunded' && f.source !== 'deposit');   // a deposit taken today is not the session paid
      const steps = {
        arrived: !!a.arrived_at || a.status === 'completed',
        // ponytail: a form signed in the 30 days before the visit counts for it; a per-visit form link comes with the visit (1.0.61)
        form: forms.some((f) => Number(f.client_id) === cid && f.signed && new Date(f.at).getTime() >= start - 30 * DAY),
        lots: !lotsKept || (a.used || []).length > 0,
        done: a.status === 'completed',
        paid: paidToday || (price > 0 && Number(a.deposit_paid || 0) >= price),
        aftercare: (client.aftercare_given || []).some((g) => String(g.appointment_id) === String(a.id)),
        followup: !!a.no_followup || appointments.some((b) => b !== a && Number(b.client_id) === cid && t(b) > start && !OFF.includes(b.status) && !b.archived),
      };
      const off = OFF.includes(a.status);
      return {
        id: a.id, datetime: a.datetime, duration_minutes: a.duration_minutes || 60, status: a.status || 'scheduled',
        client_id: a.client_id, client_name: client.name || a.client_name || '', staff_id: a.staff_id || null, staff_name: a.staff_name || '', station: a.station || '',
        service_type: a.service_type || '', price, deposit_paid: Number(a.deposit_paid || 0), no_followup: !!a.no_followup,
        steps, next: off ? null : (STEPS.find((s) => !steps[s]) || null),
      };
    });
}

export function installToday(app, { appointments, clientOf, forms, financial, lotsKept, log, save }) {
  app.get('/api/today', (req, res) => res.json(todayList({ appointments: appointments(), clientOf, forms: forms(), financial: financial(), lotsKept: lotsKept() })));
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
