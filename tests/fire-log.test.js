import { describe, it, expect } from 'vitest';
import { records, nextFire, fireEntry, firePack, dueList, FIRE } from '../src/compliance.js';
import { needOf } from '../src/access.js';

// 1.0.82 (Henry, 2026-12-18): the fire safety log, its reminders and its own pack
const log = [
  { id: 'a', kind: 'detectors', date: '2027-01-31', time: '09:00', by: 'Henry', result: 'ok' },
  { id: 'b', kind: 'extinguisher', date: '2027-02-05', time: '', by: 'Henry', result: 'fault', notes: 'Pin missing, replaced' },
  { id: 'c', kind: 'inspection', date: '2026-03-10', time: '', by: 'Henry', result: 'ok', inspector: 'Fire Safe Ltd, cert 123' },
];
const r = records({ [FIRE]: JSON.stringify(log) });

describe('fire safety log', () => {
  it('next check: a month after the last (end of month kept), a year for the inspection, today when never done', () => {
    expect(nextFire('detectors', r.fire)).toBe('2027-02-28');
    expect(nextFire('inspection', r.fire)).toBe('2027-03-10');
    expect(nextFire('detectors', [], '2027-01-01')).toBe('2027-01-01');
  });
  it('falls due under Today once the log is used; not for a studio without a fire log', () => {
    const due = dueList(r, '2027-03-01').filter((d) => d.kind === 'fire');
    expect(due.map((d) => [d.title, d.due, d.overdue])).toEqual([
      ['Smoke and CO detectors: monthly check', '2027-02-28', true],
      ['Fire extinguisher: yearly inspection', '2027-03-10', false],
      ['Fire extinguisher: monthly check', '2027-03-05', false],
    ].sort((a, b) => (b[2] - a[2]) || a[1].localeCompare(b[1])));
    expect(dueList(records({}), '2027-03-01').some((d) => d.kind === 'fire')).toBe(false);
  });
  it('a check needs what, when and who; a problem needs a note', () => {
    expect(fireEntry({ kind: 'nope' }).error).toBeTruthy();
    expect(fireEntry({ kind: 'detectors', date: '2027-01-01' }).error).toMatch(/who/);
    expect(fireEntry({ kind: 'detectors', date: '2027-01-01', by: 'Henry', result: 'fault' }).error).toMatch(/wrong/);
    expect(fireEntry({ kind: 'detectors', date: '2027-01-01', by: 'Henry' }, 1).entry).toMatchObject({ id: 'fire_1', result: 'ok' });
  });
  it('the pack: the checks of the dates and the next checks', () => {
    const p = firePack(r, { from: '2027-01-01', to: '2027-12-31' }, '2027-03-01');
    expect(p.checks.map((c) => c.id)).toEqual(['a', 'b']);
    expect(p.next.map((n) => n.kind)).toEqual(['detectors', 'extinguisher', 'inspection']);
  });
  it('everyone reads it; recording needs the compliance permission', () => {
    expect(needOf('GET', '/api/compliance/fire')).toEqual(['any']);
    expect(needOf('POST', '/api/compliance/fire')).toEqual(['compliance']);
  });
});
