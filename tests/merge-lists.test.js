import { describe, it, expect } from 'vitest';
import { merge3, mergeText } from '../src/merge-lists.js';
const r = (id, v = 0) => ({ id, v });
describe('two computers save the same list (1.0.99)', () => {
  it('keeps the records of both, newest first or last', () => {
    expect(merge3([r(1)], [r(1), r(3)], [r(1), r(2)])).toEqual([r(1), r(3), r(2)]);
    expect(merge3([r(1)], [r(3), r(1)], [r(2), r(1)])).toEqual([r(2), r(3), r(1)]);
    expect(merge3([{ a: 1 }], [{ a: 1 }, { a: 3 }], [{ a: 1 }, { a: 2 }])).toEqual([{ a: 1 }, { a: 3 }, { a: 2 }]);
  });
  it('a removal and a change stay, from either side', () => {
    expect(merge3([r(1), r(2)], [r(2)], [r(1), r(2), r(3)])).toEqual([r(2), r(3)]);
    expect(merge3([r(1), r(2)], [r(1), r(2), r(4)], [r(2, 9)])).toEqual([r(2, 9), r(4)]);
    expect(merge3([{ id: 1, a: 1, b: 1 }], [{ id: 1, a: 2, b: 1 }], [{ id: 1, a: 1, b: 2 }])).toEqual([{ id: 1, a: 2, b: 2 }]);
  });
  it('identical records without an id are counted; settings merge by field', () => {
    expect(merge3([{ a: 1 }], [{ a: 1 }, { a: 1 }], [{ a: 1 }, { b: 1 }])).toEqual([{ a: 1 }, { a: 1 }, { b: 1 }]);
    expect(merge3({ phone: '1', city: 'x' }, { phone: '2', city: 'x' }, { phone: '1', city: 'y' })).toEqual({ phone: '2', city: 'y' });
    expect(merge3([1, 2], [1, 2, 3], [1])).toEqual([1, 2, 3]);
  });
  it('a list emptied on the CRM does not come back from a page left open', () => {
    expect(mergeText('[{"id":1}]', '[{"id":1},{"id":2}]', undefined)).toBe('[{"id":2}]');
    expect(mergeText('', '[{"id":1}]', undefined)).toBe('[{"id":1}]');
    expect(mergeText('a', 'b', 'c')).toBe('b');
  });
});
