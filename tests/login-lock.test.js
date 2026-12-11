import { describe, it, expect } from 'vitest';
import { makeLock, LOCK } from '../src/access.js';

// B14 of the 2026-11-14 audit: the lock counted wrong passwords per network address only, and always
// for 30 seconds. Behind a proxy everyone shares one address, and someone guessing from several devices
// was never slowed down. Now a login is locked as well as an address, and each new lock lasts longer.
describe('the login lock', () => {
  const clock = () => { let t = 1_000_000; return { now: () => t, wait: (ms) => { t += ms; } }; };
  const fails = (lock, keys, n) => { for (let i = 0; i < n; i++) lock.fail(keys); };

  it('five wrong passwords lock for half a minute; four do not', () => {
    const c = clock(); const lock = makeLock(c.now);
    fails(lock, ['ip:a', 'login:3'], 4);
    expect(lock.waitFor(['ip:a', 'login:3'])).toBe(0);
    lock.fail(['ip:a', 'login:3']);
    expect(lock.waitFor(['ip:a', 'login:3'])).toBe(LOCK.first);
    c.wait(LOCK.first);
    expect(lock.waitFor(['ip:a', 'login:3'])).toBe(0);
  });

  it('the same login guessed from several devices is locked (per login, not only per address)', () => {
    const c = clock(); const lock = makeLock(c.now);
    fails(lock, ['ip:a', 'login:3'], 2);
    fails(lock, ['ip:b', 'login:3'], 2);
    fails(lock, ['ip:c', 'login:3'], 1);
    expect(lock.waitFor(['ip:d', 'login:3'])).toBeGreaterThan(0);   // a fourth device, the right password: still locked
    expect(lock.waitFor(['ip:d', 'login:5'])).toBe(0);              // another person signs in from that device
  });

  it('one device guessing several logins is locked (per address, as before)', () => {
    const c = clock(); const lock = makeLock(c.now);
    for (const who of ['login:1', 'login:2', 'login:3', 'login:4', 'studio']) lock.fail(['ip:a', who]);
    expect(lock.waitFor(['ip:a', 'login:9'])).toBeGreaterThan(0);
    expect(lock.waitFor(['ip:b', 'login:9'])).toBe(0);
  });

  it('each new lock lasts twice as long, up to a quarter of an hour', () => {
    const c = clock(); const lock = makeLock(c.now);
    const seen = [];
    for (let round = 0; round < 8; round++) {
      fails(lock, ['ip:a', 'login:3'], 5);
      const wait = lock.waitFor(['ip:a', 'login:3']);
      seen.push(wait);
      c.wait(wait);
    }
    expect(seen.slice(0, 4)).toEqual([LOCK.first, LOCK.first * 2, LOCK.first * 4, LOCK.first * 8]);
    expect(Math.max(...seen)).toBe(LOCK.longest);
    expect(LOCK.longest).toBe(15 * 60000);
  });

  it('the right password clears the count and the longer locks', () => {
    const c = clock(); const lock = makeLock(c.now);
    fails(lock, ['ip:a', 'login:3'], 5);
    c.wait(LOCK.first);
    fails(lock, ['ip:a', 'login:3'], 4);
    lock.succeed(['ip:a', 'login:3']);
    fails(lock, ['ip:a', 'login:3'], 4);
    expect(lock.waitFor(['ip:a', 'login:3'])).toBe(0);
    lock.fail(['ip:a', 'login:3']);
    expect(lock.waitFor(['ip:a', 'login:3'])).toBe(LOCK.first);      // back to the first, short lock
  });

  it('a day without a wrong password forgets the longer locks', () => {
    const c = clock(); const lock = makeLock(c.now);
    for (let round = 0; round < 3; round++) { fails(lock, ['login:3'], 5); c.wait(lock.waitFor(['login:3'])); }
    c.wait(24 * 3600000);
    fails(lock, ['login:3'], 5);
    expect(lock.waitFor(['login:3'])).toBe(LOCK.first);
  });
});
