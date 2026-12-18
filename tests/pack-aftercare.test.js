import { describe, it, expect } from 'vitest';
import { pack } from '../src/compliance.js';

// 1.0.81 (Henry, 2026-12-18): the aftercare sheets given, in the inspector pack only when ticked
const r = { cycles: [], spores: [], sharps: [], training: [], services: [], machines: [] };
const clients = [{ id: 1, name: 'Ana Ruiz', aftercare_given: [
  { title: 'Tattoo aftercare', procedure: 'Tattoo, 2026-12-10', given_by: 'Henry', given_at: '2026-12-10T15:00:00.000Z' },
  { title: 'Piercing aftercare', procedure: '', given_by: 'Front desk', given_at: '2026-11-02T10:00:00.000Z' }] }];
const opts = { from: '2026-12-01', to: '2026-12-31', clients };

describe('inspector pack: aftercare sheets given', () => {
  it('not in the pack unless ticked', () => {
    expect(pack(r, opts).aftercare).toEqual([]);
  });
  it('the sheets of those dates, without the client unless names are ticked', () => {
    expect(pack(r, { ...opts, aftercare: true }).aftercare).toEqual([{ date: '2026-12-10', sheet: 'Tattoo aftercare', procedure: 'Tattoo, 2026-12-10', by: 'Henry', client: '' }]);
    expect(pack(r, { ...opts, aftercare: true, names: true }).aftercare[0].client).toBe('Ana Ruiz');
  });
});
