// Deterministic, seedable randomness. Every library is a pure function of its
// seed string: same seed -> same building, different seed -> different building.

export function hashString(str) {
  let h = 2166136261 >>> 0;
  const s = String(str);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export class RNG {
  constructor(seed) {
    this.seed = String(seed);
    this.state = hashString(this.seed) || 0x9e3779b9;
  }

  /** mulberry32 */
  next() {
    let t = (this.state = (this.state + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  float(min = 0, max = 1) {
    return min + this.next() * (max - min);
  }

  /** integer in [min, max] inclusive */
  int(min, max) {
    return Math.floor(min + this.next() * (max - min + 1));
  }

  bool(p = 0.5) {
    return this.next() < p;
  }

  pick(list) {
    return list[Math.floor(this.next() * list.length) % list.length];
  }

  pickMany(list, count) {
    const pool = list.slice();
    const out = [];
    while (out.length < count && pool.length) {
      out.push(pool.splice(Math.floor(this.next() * pool.length), 1)[0]);
    }
    return out;
  }

  shuffle(list) {
    const a = list.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(this.next() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  /** independent stream derived from this seed + a label */
  fork(label) {
    return new RNG(`${this.seed}::${label}`);
  }
}

export function round(value, step = 0.01) {
  return Math.round(value / step) * step;
}

export function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v));
}
