import { describe, it, expect } from 'vitest';
import { pastRetention, retentionYears, RETENTION } from '../src/compliance.js';
import { needOf } from '../src/access.js';

// 1.0.85: record keeping: the clients not seen for longer than the studio's chosen time, for review
describe('record keeping', () => {
  const clients = [{ id: 1, name: 'Old', created_at: '2018-01-01T10:00:00Z' }, { id: 2, name: 'Came back', created_at: '2018-01-01T10:00:00Z' },
    { id: 3, name: 'New', created_at: '2025-01-01T10:00:00Z' }, { id: 4, name: 'Gone', created_at: '2010-01-01T10:00:00Z', erased: true }];
  const appts = [{ client_id: 2, datetime: '2026-06-01T10:00' }, { client_id: 1, datetime: '2019-03-01T10:00' }];
  it('the last visit counts, else the day the client was added; erased clients are not listed', () => {
    expect(pastRetention(clients, appts, 5, '2026-12-20')).toEqual([{ id: 1, name: 'Old', archived: false, last: '2019-03-01' }]);
  });
  it('nothing when the studio has not chosen a time', () => {
    expect(pastRetention(clients, appts, 0, '2026-12-20')).toEqual([]);
    expect(retentionYears({})).toBe(0);
    expect(retentionYears({ [RETENTION]: '{"years":7}' })).toBe(7);
    expect(retentionYears({ [RETENTION]: '{"years":4}' })).toBe(0);
  });
  it('everyone may look; changing the time needs compliance', () => {
    expect(needOf('GET', '/api/compliance/retention')).toEqual(['any']);
    expect(needOf('POST', '/api/compliance/retention')).toEqual(['compliance']);
  });
});
