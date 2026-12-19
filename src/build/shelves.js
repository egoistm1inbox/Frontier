import * as THREE from 'three';

/**
 * A run of shelving: back panel, side panels, shelf boards and books.
 * Local frame: +X along the run, +Z into the room (the back sits at z = 0).
 */
export function shelfRun(b, opts) {
  const {
    x,
    z,
    ry = 0,
    length,
    height,
    depth,
    baseY,
    back = true,
    double = false,
    fill = 0.82,
  } = opts;
  if (length < 0.8) return;
  runOnce(b, x, z, ry, length, height, depth, baseY, back, fill);
  if (double) {
    // Back-to-back: the mirrored run starts at this run's far end so the two
    // panels share the same footprint and face opposite ways.
    const c = Math.cos(ry);
    const s = Math.sin(ry);
    const x2 = x + length * c;
    const z2 = z - length * s;
    runOnce(b, x2, z2, ry + Math.PI, length, height, depth, baseY, false, fill);
  }
  b.shelfRuns++;
}

function runOnce(b, x, z, ry, length, height, depth, baseY, withBack, fill) {
  const f = b.frame(x, z, ry, baseY);
  const panelT = 0.05;

  if (withBack) b.boxAt('woodDark', f, length / 2, height / 2, 0.035, length, height, 0.07);
  for (const lx of [panelT / 2, length - panelT / 2]) {
    b.boxAt('wood', f, lx, height / 2, depth / 2, panelT, height, depth);
  }
  // top cap
  b.boxAt('wood', f, length / 2, height - 0.02, depth / 2, length + 0.02, 0.04, depth + 0.02);

  const bottom = 0.11;
  const topInner = height - 0.09;
  const levels = Math.max(2, Math.round((topInner - bottom) / 0.42));
  const gap = (topInner - bottom) / levels;

  for (let k = 0; k <= levels; k++) {
    const ly = bottom + k * gap;
    b.boxAt('wood', f, length / 2, ly, depth / 2 + 0.005, length - 0.075, 0.032, depth - 0.02);
  }

  const colors = b.spec.palette.book;
  const scale = b.spec.bookScale;

  for (let k = 0; k < levels; k++) {
    const base = bottom + k * gap + 0.032;
    const top = bottom + (k + 1) * gap - 0.005;
    const avail = top - base;
    if (avail < 0.12) continue;
    let lx = 0.1;
    const end = length - 0.1;
    while (lx < end) {
      if (b.bookCount >= b.bookCap) return;
      if (b.rng.chance(0.05 + 0.2 * (1 - fill))) {
        lx += b.rng.float(0.07, 0.34);
        continue;
      }
      const bw = b.rng.float(0.027, 0.072) * scale;
      if (lx + bw > end) break;
      const bh = avail * b.rng.float(0.7, 0.96);
      const bd = Math.min(depth - 0.12, b.rng.float(0.13, 0.23) * scale);
      const lz = depth - 0.05 - bd / 2;
      let color = b.rng.chance(0.12) ? '#e9e1cf' : b.rng.pick(colors);
      if (b.rng.chance(0.04)) color = b.spec.palette.accent;
      b.b.books.add(
        f.x(lx + bw / 2, lz),
        baseY + base + bh / 2,
        f.z(lx + bw / 2, lz),
        bw * 0.92,
        bh,
        bd,
        ry + b.rng.float(-0.035, 0.035),
        color,
      );
      b.bookCount++;
      lx += bw + b.rng.float(0.001, 0.008);
    }
  }
}

/** A free-standing double-sided island of shelving. */
export function shelfIsland(b, opts) {
  const { x, z, ry, length, height = 1.95, depth = 0.42, baseY } = opts;
  shelfRun(b, { x, z, ry, length, height, depth, baseY, back: false, double: true, fill: opts.fill });
  // end panels closing both sides
  const f = b.frame(x, z, ry, baseY);
  for (const lx of [0.03, length - 0.03]) {
    b.boxAt('woodDark', f, lx, height / 2, depth, 0.06, height, depth * 2);
  }
  b.shelfCount = (b.shelfCount ?? 0) + 2;
}

/** Count a curious detail: the occasional book left face-out. */
export function decorativeBooks(b, x, y, z, ry) {
  const colors = b.spec.palette.book;
  let h = y;
  const n = b.rng.int(2, 4);
  for (let i = 0; i < n; i++) {
    const t = b.rng.float(0.035, 0.06);
    b.b.paper.add(x, h + t / 2, z, 0.27, t, 0.2, ry + b.rng.float(-0.16, 0.16), b.rng.pick(colors));
    h += t;
  }
  return h;
}

export function clothColor(b, i) {
  return new THREE.Color(b.spec.palette.book[i % b.spec.palette.book.length]);
}
