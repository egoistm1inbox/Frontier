// Deterministic seeded RNG utilities.
// A seed string is hashed (xmur3), then fed into mulberry32.

export function hashSeed(str) {
  let h = 1779033703 ^ str.length;
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return () => {
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return (h ^= h >>> 16) >>> 0;
  };
}

function mulberry32(a) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Create a deterministic RNG stream from a seed string.
 * Use a salt suffix (e.g. "seed::build") to get independent parallel streams.
 */
export function makeRng(seedString) {
  const h = hashSeed(String(seedString));
  h(); // warm-up
  const next = mulberry32(h());

  const rng = {
    next,
    range: (a, b) => a + next() * (b - a),
    int: (a, b) => Math.floor(a + next() * (b - a + 1)),
    pick: (arr) => arr[Math.floor(next() * arr.length) % arr.length],
    chance: (p) => next() < p,
    shuffle(arr) {
      const a = arr.slice();
      for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1));
        const t = a[i];
        a[i] = a[j];
        a[j] = t;
      }
      return a;
    },
    // pick n distinct items
    sample(arr, n) {
      return rng.shuffle(arr).slice(0, Math.min(n, arr.length));
    },
  };

  next();
  next();
  return rng;
}

/** Human-friendly random seed, e.g. "MERIDIAN-4821" */
export function randomSeedString() {
  const words = [
    'MERIDIAN', 'AURORA', 'SOLSTICE', 'QUARRY', 'LATTICE', 'HALCYON',
    'ZENITH', 'KESTREL', 'SONORA', 'VERDANT', 'LUMEN', 'CASCADE',
    'EMBER', 'SABLE', 'DRIFT', 'FOLIO',
  ];
  const w = words[Math.floor(Math.random() * words.length)];
  const n = Math.floor(1000 + Math.random() * 9000);
  return `${w}-${n}`;
}
