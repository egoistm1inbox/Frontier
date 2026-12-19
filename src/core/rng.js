/**
 * Deterministic pseudo-random numbers.
 * Every library is generated from a single seed string, so the same seed
 * always grows the same building, book by book.
 */

export function hashString(str) {
  let h1 = 0xdeadbeef ^ str.length;
  let h2 = 0x41c6ce57 ^ str.length;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return 4294967296 * (2097151 & h2) + (h1 >>> 0);
}

export class Rng {
  constructor(seed) {
    this.origin = String(seed);
    let state = hashString(this.origin) % 4294967296;
    if (state === 0) state = 0x9e3779b9;
    this.state = state;
    // Warm up so neighbouring seeds diverge immediately.
    this.next();
    this.next();
    this.next();
  }

  /** mulberry32 */
  next() {
    let a = (this.state = (this.state + 0x6d2b79f5) | 0);
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  float(min = 0, max = 1) {
    return min + (max - min) * this.next();
  }

  /** inclusive integer range */
  int(min, max) {
    if (max < min) [min, max] = [max, min];
    return Math.floor(this.float(min, max + 1));
  }

  chance(p) {
    return this.next() < p;
  }

  sign() {
    return this.next() < 0.5 ? -1 : 1;
  }

  pick(list) {
    if (!list.length) return undefined;
    return list[Math.min(list.length - 1, Math.floor(this.next() * list.length))];
  }

  weighted(entries) {
    // entries: [[value, weight], ...]
    const total = entries.reduce((sum, e) => sum + e[1], 0);
    let r = this.next() * total;
    for (const [value, weight] of entries) {
      r -= weight;
      if (r <= 0) return value;
    }
    return entries[entries.length - 1][0];
  }

  shuffle(list) {
    const out = list.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(this.next() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }

  /** A child generator — deterministic, independent of how much the parent was used. */
  fork(tag) {
    const salt = Math.floor(this.next() * 4294967296);
    return new Rng(`${this.origin}/${tag}/${salt}`);
  }
}
