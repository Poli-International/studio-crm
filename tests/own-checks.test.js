import { describe, it, expect } from 'vitest';
import { records, checkKinds, checkType, nextFire, fireEntry, firePack, dueList, readiness, FIRE, CHECK_TYPES, DOCS } from '../src/compliance.js';
import { needOf } from '../src/access.js';

// 1.0.84: the studio's own recurring checks, and Inspection day
const types = [{ id: 'kit', name: 'First-aid kit', every: 'month' }, { id: 'eye', name: 'Eyewash station', every: 'week' }, { id: 'old', name: 'Old check', every: 'year', stopped: true }];
const log = [{ id: 'a', kind: 'custom:kit', date: '2027-01-31', time: '', by: 'Henry', result: 'ok' }, { id: 'b', kind: 'custom:old', date: '2026-05-01', time: '', by: 'Henry', result: 'ok' }];
const r = records({ [CHECK_TYPES]: JSON.stringify(types), [FIRE]: JSON.stringify(log) });

describe('your own checks', () => {
  it('a check needs a name and how often', () => {
    expect(checkType({ every: 'month' }).error).toMatch(/name/);
    expect(checkType({ name: 'Kit', every: 'daily' }).error).toMatch(/often/);
    expect(checkType({ name: ' First-aid kit ', every: 'month' }, 5).type).toMatchObject({ id: 'chk_5', name: 'First-aid kit', every: 'month' });
  });
  it('next date by its own interval; a stopped check keeps its history but gets no reminder and takes no new entry', () => {
    const k = checkKinds(types);
    expect(nextFire('custom:kit', r.fire, '2027-02-01', k)).toBe('2027-02-28');
    expect(nextFire('custom:eye', r.fire, '2027-02-01', k)).toBe('2027-02-01');
    expect(r.fire.map((e) => e.id)).toEqual(['b', 'a']);
    const due = dueList(r, '2027-02-01').filter((d) => d.kind === 'check').map((d) => d.title);
    expect(due).toEqual(['Eyewash station']);
    expect(fireEntry({ kind: 'custom:old', date: '2027-01-01', by: 'H' }, 1, k).error).toBeTruthy();
    expect(fireEntry({ kind: 'custom:kit', date: '2027-01-01', by: 'H' }, 1, k).entry.kind).toBe('custom:kit');
  });
  it('the pack names each check; a stopped one is not in the next checks', () => {
    const p = firePack(r, { from: '2026-01-01', to: '2027-12-31' }, '2027-02-01');
    expect(p.kinds['custom:kit']).toEqual({ label: 'First-aid kit', custom: true, stopped: false });
    expect(p.next.map((n) => n.kind)).not.toContain('custom:old');
  });
});

describe('Inspection day', () => {
  it('red when the licence is missing or something is overdue; amber for advice; ready once only amber is left', () => {
    const empty = readiness(records({}), { staff: [{ name: 'Maya' }] }, '2027-02-01');
    expect(empty.ready).toBe(false);
    expect(empty.items[0]).toEqual({ level: 'red', text: 'No studio licence or health permit in Licences and documents' });
    const docs = [{ id: 'l', kind: 'studio_licence', title: 'City', holder: '', expiry: '2028-01-01', recorded_at: 'a' },
      { id: 'h', kind: 'hepb', title: '', holder: 'maya', status: 'vaccinated', expiry: '', recorded_at: 'b' }];
    const ok = readiness(records({ [DOCS]: JSON.stringify(docs) }), { staff: [{ name: 'Maya' }] }, '2027-02-01');
    expect(ok.ready).toBe(true);
    expect(ok.items).toEqual([{ level: 'amber', text: 'No insurance policy in Licences and documents' }]);
  });
  it('everyone may look; adding or stopping a check needs compliance', () => {
    expect(needOf('GET', '/api/compliance/readiness')).toEqual(['any']);
    expect(needOf('POST', '/api/compliance/check-types')).toEqual(['compliance']);
    expect(needOf('POST', '/api/compliance/check-types/:id/stop')).toEqual(['compliance']);
  });
});
