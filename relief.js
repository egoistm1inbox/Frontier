// Separate seed stream: changes to terrain never reshuffle the original monuments.
export const parcel = 44;
export function relief(seed) {
  const heights = new Map(),
    burials = new Map();
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  for (let i = -11; i <= 11; i++)
    for (let j = -11; j <= 11; j++) {
      if (
        Math.max(Math.abs(i), Math.abs(j)) < 3 ||
        (Math.abs(i) <= 1 && j >= 10)
      )
        continue;
      const key = i * 100 + j,
        v = random();
      if (v < 0.24) heights.set(key, 3 + random() * 4.5);
      else if (v < 0.44) burials.set(key, 0.42 + 0.14 * random());
    }
  heights.set(-290, 10);
  burials.delete(-290);
  heights.delete(310);
  burials.set(310, 0.5);
  const level = (i, j) => heights.get(i * 100 + j) || 0;
  function sample(x, z) {
    const i = Math.floor(x / parcel),
      j = Math.floor(z / parcel);
    const a = Math.max(0, Math.min(1, (x - i * parcel - 17) / 10)),
      b = Math.max(0, Math.min(1, (z - j * parcel - 17) / 10));
    return (
      (level(i, j) * (1 - a) + level(i + 1, j) * a) * (1 - b) +
      (level(i, j + 1) * (1 - a) + level(i + 1, j + 1) * a) * b
    );
  }
  return { sample, level, buried: (i, j) => burials.get(i * 100 + j) || 0 };
}
// Sample the actual two triangles used by PlaneGeometry rather than a smooth approximation.
export function surface(position, segments, size) {
  return (x, z) => {
    const u = (x / size + 0.5) * segments,
      v = (z / size + 0.5) * segments,
      i = Math.floor(u),
      j = Math.floor(v),
      a = u - i,
      b = v - j,
      index = j * (segments + 1) + i;
    const left = position.getY(index + segments + 1),
      right = position.getY(index + 1);
    return a + b <= 1
      ? position.getY(index) * (1 - a - b) + left * b + right * a
      : position.getY(index + segments + 2) * (a + b - 1) +
          left * (1 - a) +
          right * (1 - b);
  };
}
