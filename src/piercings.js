// Piercing record (1.0.64): each piercing done at a visit, kept on that appointment (`appointment.piercings`):
// placement, the jewellery (material, gauge, length or diameter, threading), the lot it came from (1.0.61), the
// downsize date (its reminder is a message kind, src/email.js) and the check-up date. The client's record lists
// them all, newest first.
import { dayOf } from './studio-day.js';
const text = (v, max) => String(v == null ? '' : v).trim().slice(0, max);
const day = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) : '');
export const THREADING = ['internal', 'external', 'threadless', 'none'];

// a piercing from what the form sent, or { error }
export function piercingFrom(b, { lots = [] } = {}) {
  const p = {
    placement: text(b.placement, 80), material: text(b.material, 60), gauge: text(b.gauge, 20), length: text(b.length, 20),
    threading: THREADING.includes(b.threading) ? b.threading : '', downsize_date: day(b.downsize_date), checkup_date: day(b.checkup_date),
    notes: text(b.notes, 500), lot_id: null, lot_number: '',
  };
  if (!p.placement) return { error: 'Say where the piercing is (the placement).' };
  if (b.lot_id) {
    const lot = lots.find((l) => Number(l.id) === Number(b.lot_id));
    if (!lot) return { error: 'That lot was not found.' };
    p.lot_id = lot.id; p.lot_number = lot.lot_number;
  }
  return p;
}

// every piercing of a client, newest visit first, with the visit's date and artist
export function piercingsOf(clientId, appointments, staffName = () => '') {
  return appointments
    .filter((a) => Number(a.client_id) === Number(clientId) && (a.piercings || []).length)
    .sort((x, y) => String(y.datetime || '').localeCompare(String(x.datetime || '')))
    .flatMap((a) => a.piercings.map((p, n) => ({ ...p, n, appointment_id: a.id, date: dayOf(a.datetime), artist: staffName(a.staff_id) || a.staff_name || '' })));
}

// deps: { appointments, lots, staffName, log }
export function installPiercings(app, { appointments, lots, staffName, log }) {
  const visit = (req, res) => {
    const a = appointments().find((x) => String(x.id) === String(req.params.id));
    if (!a) res.status(404).json({ error: 'That appointment was not found.' });
    return a;
  };
  app.post('/api/appointments/:id/piercings', (req, res) => {
    const a = visit(req, res);
    if (!a) return;
    const p = piercingFrom(req.body || {}, { lots: lots() });
    if (p.error) return res.status(400).json(p);
    p.added_at = new Date().toISOString();
    a.piercings = (a.piercings || []).concat(p);
    if (a.sent && a.sent.downsize) delete a.sent.downsize;   // a new downsize date: its reminder may go again
    log({ category: 'client', action: 'PIERCING_RECORDED', title: `Piercing recorded: ${p.placement}`, details: [p.material, p.gauge, p.length].filter(Boolean).join(', '), badgeColor: 'purple' });
    res.status(201).json({ ok: true, piercings: a.piercings });
  });
  app.delete('/api/appointments/:id/piercings/:n', (req, res) => {
    const a = visit(req, res);
    if (!a) return;
    const n = Number(req.params.n);
    // as for the lots: a double click took out the next one too (1.0.99)
    if (req.query.of !== undefined && Number(req.query.of) !== (a.piercings || []).length) return res.json({ ok: true, piercings: a.piercings || [] });
    if (!Number.isInteger(n) || !(a.piercings || [])[n]) return res.status(404).json({ error: 'That piercing is not on this visit.' });
    const [gone] = a.piercings.splice(n, 1);
    // the removal is in the activity log like the recording (security audit 2026-12-20)
    log({ category: 'client', action: 'PIERCING_REMOVED', title: `Piercing removed: ${gone.placement || ''}`, details: [gone.material, gone.gauge, gone.lot_number].filter(Boolean).join(', ') });
    res.json({ ok: true, piercings: a.piercings });
  });
  app.get('/api/clients/:id/piercings', (req, res) => res.json(piercingsOf(req.params.id, appointments(), staffName)));
}
