// "Erase this person's data" (1.0.50): the parts that need none of the server's lists. The route is in server.js
// (POST /api/clients/:id/erase), what happens to each kind of record is written there.
import fs from 'node:fs';
import path from 'node:path';

export const ERASED = 'Erased client';

// The person's name or email in a text, as whole words in any case: "Ann" is not found inside "Anna".
// Answers has(text) and swap(text) (each mention becomes "Erased client"). Activity lines carry no client
// number, so the name is all there is to find them by: a client with the very same name loses it there too.
export function mentions(words) {
  const parts = words.map((w) => String(w || '').trim()).filter((w) => w.length > 1)
    .map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+'));
  const src = parts.length ? `(?<![\\p{L}\\p{N}])(?:${parts.join('|')})(?![\\p{L}\\p{N}])` : '(?!)';
  return {
    has: (s) => new RegExp(src, 'iu').test(String(s || '')),
    swap: (s) => String(s || '').replace(new RegExp(src, 'giu'), ERASED)
  };
}

// A record kept for the studio's own history (a past appointment, a payment, a stock use): every field that
// can say who the person was goes, by its name; the rest (date, artist, service, amount) stays.
const PERSONAL = /client|note|email|phone|description|comment|placement|medical|allerg|signature/i;
export function scrubRecord(r) {
  for (const k of Object.keys(r)) if (PERSONAL.test(k)) delete r[k];
  // and in the lists the record holds (the piercings of a visit, 1.0.64): the placement and notes go, the lot stays
  for (const v of Object.values(r)) if (Array.isArray(v)) for (const x of v) if (x && typeof x === 'object') for (const k of Object.keys(x)) if (PERSONAL.test(k)) delete x[k];
  r.client_name = ERASED;
  r.erased = true;
  return r;
}

// The photo files a record points at (/api/photos/<name>, src/photo-files.js)
const PHOTO_URL = /\/api\/photos\/([a-f0-9]{32}\.(?:jpg|png|webp))/g;
export const photosIn = (node) => new Set([...JSON.stringify(node).matchAll(PHOTO_URL)].map((m) => m[1]));

export function removeFiles(dir, names) {
  for (const n of names) {
    try { fs.rmSync(path.join(dir, n), { force: true }); } catch (e) { console.warn('[erase] could not remove ' + n + ': ' + e.message); }
  }
}

// The copies of the scanned pages of these forms in storage/scans (src/scan-files.js names them by DOC ID)
export function scanFilesOf(dir, docIds) {
  let names = [];
  try { names = fs.readdirSync(dir); } catch (e) { return []; }
  return names.filter((n) => docIds.some((id) => n.includes(`_${id}_`)));
}

// Signed forms and waivers of an erased client are kept until the date the studio chose, then removed: at the
// Erase itself (a date of today) and by the daily check. Answers how many were removed.
export function removeExpiredForms(sqlite, waivers, today) {
  let n = 0;
  try { n = sqlite.prepare("DELETE FROM documents WHERE entity_type = 'erased_client' AND keep_until <= ?").run(today).changes; }
  catch (e) { console.warn('[erase] kept forms not checked: ' + e.message); }
  for (let i = waivers.length - 1; i >= 0; i--) {
    if (waivers[i].keep_until && waivers[i].keep_until <= today) { waivers.splice(i, 1); n++; }
  }
  return n;
}
