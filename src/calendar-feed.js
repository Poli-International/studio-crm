// Calendar feed (1.0.64): a private address per artist that Google, Apple or Outlook calendar subscribes to.
// The address holds a long random token (staff.calendar_token); whoever has it sees that artist's bookings, so a new
// address replaces the old one. A calendar app cannot sign in, so this one address answers without the studio
// password: installCalendarFeed goes before the sign-in gate, installCalendarTokens after it (administrators only).
// What the feed shows: the service and the client's first name, nothing about health or money.
import crypto from 'node:crypto';

const PATH = (token) => `/calendar/${token}.ics`;
const esc = (s) => String(s == null ? '' : s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const stamp = (ms) => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
// lines longer than 75 octets are folded (RFC 5545 3.1)
const fold = (line) => {
  const out = [];
  let cur = '';
  for (const ch of line) {
    if (Buffer.byteLength(cur + ch) > 74) { out.push(cur); cur = ' '; }
    cur += ch;
  }
  return out.concat(cur).join('\r\n');
};
const SKIP = ['cancelled', 'canceled', 'no-show', 'no_show', 'noshow'];

export function icsFor(person, appointments, clientOf, { studio = 'Studio', now = Date.now() } = {}) {
  const from = now - 30 * 864e5, to = now + 366 * 864e5;
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Poli International//Studio CRM//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    `X-WR-CALNAME:${esc(studio + ': ' + (person.name || ''))}`, 'X-PUBLISHED-TTL:PT15M', 'REFRESH-INTERVAL;VALUE=DURATION:PT15M'];
  for (const a of appointments) {
    if (Number(a.staff_id) !== Number(person.id) || a.archived || SKIP.includes(String(a.status || '').toLowerCase())) continue;
    const start = Date.parse(a.datetime || '');
    if (!Number.isFinite(start) || start < from || start > to) continue;
    const end = start + (Number(a.duration_minutes) || 60) * 60000;
    const first = String((clientOf(a) || {}).name || a.client_name || '').trim().split(/\s+/)[0];
    lines.push('BEGIN:VEVENT', `UID:appointment-${a.id}@studio-crm`, `DTSTAMP:${stamp(now)}`, `DTSTART:${stamp(start)}`, `DTEND:${stamp(end)}`,
      `SUMMARY:${esc([a.service_type || a.service || 'Appointment', first].filter(Boolean).join(': '))}`, 'END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}

const same = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));

// deps: { staff, appointments, clientOf, studio }
export function installCalendarFeed(app, { staff, appointments, clientOf, studio }) {
  app.get('/calendar/:file', (req, res) => {
    const m = /^([a-f0-9]{40})\.ics$/.exec(req.params.file || '');
    const person = m && staff().find((p) => p.active !== false && p.calendar_token && same(String(p.calendar_token), m[1]));   // not for an inactive person (security audit 2026-12-20)
    res.set('Cache-Control', 'no-store');
    if (!person) return res.status(404).type('text/plain').send('This calendar address is not in use. Ask the studio for the new one.');
    res.type('text/calendar; charset=utf-8').send(icsFor(person, appointments(), clientOf, { studio: studio() }));
  });
}

export function installCalendarTokens(app, { staff }) {
  const person = (req, res) => {
    const p = staff().find((x) => String(x.id) === String(req.params.id));
    if (!p) res.status(404).json({ error: 'That team member was not found.' });
    return p;
  };
  app.get('/api/staff/:id/calendar-address', (req, res) => {
    const p = person(req, res);
    if (p) res.json({ path: p.calendar_token ? PATH(p.calendar_token) : null });
  });
  // a new address; the old one stops working
  app.post('/api/staff/:id/calendar-address', (req, res) => {
    const p = person(req, res);
    if (!p) return;
    p.calendar_token = crypto.randomBytes(20).toString('hex');
    res.json({ path: PATH(p.calendar_token) });
  });
  app.delete('/api/staff/:id/calendar-address', (req, res) => {
    const p = person(req, res);
    if (!p) return;
    delete p.calendar_token;
    res.json({ path: null });
  });
}
