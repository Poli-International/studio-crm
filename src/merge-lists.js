// Two computers changed the same shared list or settings (1.0.99): the last one to save erased the other's records.
// base: what this computer last knew the CRM had; mine: what it saves now; theirs: what the CRM has.
// Only the difference between base and mine is applied to theirs.
const plain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const records = (v) => v === undefined || (Array.isArray(v) && v.every(plain));

// a record is known by its id, or else by all it holds; the same one twice counts twice
function keyed(list = []) {
  const seen = new Map(), out = new Map();
  for (const r of list) {
    const k = r.id != null ? 'id:' + r.id : JSON.stringify(r);
    const n = (seen.get(k) || 0) + 1;
    seen.set(k, n);
    out.set(k + '#' + n, r);
  }
  return out;
}

export function merge3(base, mine, theirs) {
  if (same(mine, theirs) || same(base, theirs)) return mine;
  if (same(base, mine)) return theirs;
  if (Array.isArray(mine) && records(mine) && records(theirs) && records(base)) {
    const b = keyed(base), m = keyed(mine), t = keyed(theirs), out = [], first = [];
    for (const [k, r] of m) {
      if (t.has(k)) out.push(merge3(b.get(k), r, t.get(k)));
      else if (!b.has(k) || !same(b.get(k), r)) out.push(r);   // new here, or changed here and removed there: kept
    }
    let start = true;   // newest-first lists stay so
    for (const [k, r] of t) {
      if (m.has(k)) { start = false; continue; }
      if (b.has(k) && same(b.get(k), r)) continue;   // removed here
      (start ? first : out).push(r);
    }
    return [...first, ...out];
  }
  if (plain(mine) && plain(theirs) && (base === undefined || plain(base))) {
    const out = {};
    for (const k of new Set([...Object.keys(theirs), ...Object.keys(mine)])) {
      const v = merge3((base || {})[k], mine[k], theirs[k]);
      if (v !== undefined) out[k] = v;
    }
    return out;
  }
  return mine;
}

// the same on the texts the browsers keep; a text that is not JSON is saved as it comes
export function mergeText(base, mine, theirs) {
  if (theirs === undefined && !base) return mine;
  try {
    const v = merge3(base ? JSON.parse(base) : undefined, JSON.parse(mine), theirs === undefined ? (Array.isArray(JSON.parse(mine)) ? [] : {}) : JSON.parse(theirs));
    return v === undefined ? mine : JSON.stringify(v);
  } catch (e) { return mine; }
}
