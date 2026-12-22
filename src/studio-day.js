// The day on the clock of the computer the CRM runs on, as YYYY-MM-DD. Not the UTC day: after midnight
// in Bangkok the UTC day is still yesterday.
export const studioDay = (d = new Date()) => d.toLocaleDateString('sv');

// A date or a timestamp as the studio's day (YYYY-MM-DD): the day on the studio's clock, not the UTC day. A bare day stays as it is.
export const dayOf = (v) => {
  const s = String(v || '');
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? s.slice(0, 10) : studioDay(d);
};
