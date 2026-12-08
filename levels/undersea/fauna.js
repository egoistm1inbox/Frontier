// Marine life: schooling fish (boids), sharks that hunt the bait balls, humpback whales cruising under the water,
// manta rays, drifting jellyfish and electric eels that discharge arcs of lightning across the seabed.
import { Geo, LOC, STRIDE } from './gl.js';
import { rng, simplex } from './noise.js';
import { v3, clamp } from './math.js';
import { heightAt, CEIL, inBasin, reefAt, rockAt, kelpAt, trenchZ, SITES, ARCH, archPoint } from './world.js';

const TAU = Math.PI * 2;

// ---------------------------------------------------------------------------------------------- creature meshes
// Body of revolution along +z (t: 0 tail -> 1 snout, z = t - 0.5) with a laterally compressed, slightly
// squared-off cross-section. Fins are added separately as finely subdivided membranes (uv.y = 2 + root->edge,
// aSway = position along the fin, which the shader turns into fin rays) so they bend smoothly with the body wave.
function creature({ S = 24, A = 12, profile, fins = [], sq = 2.4 }) {
  const g = new Geo();
  for (let i = 0; i <= S; i++) {
    const t = Math.pow(i / S, 0.9), { w, ht, hb, yc } = profile(t);
    for (let a = 0; a <= A; a++) {
      const ang = (a / A) * TAU, s = Math.sin(ang), c = Math.cos(ang);
      // superellipse: flatter flanks than a plain ellipse
      const cs = Math.sign(c) * Math.pow(Math.abs(c), 2 / sq), ss = Math.sign(s) * Math.pow(Math.abs(s), 2 / sq) * 0.35 + s * 0.65;
      g.vert([cs * w, yc + ss * (s > 0 ? ht : hb), t - 0.5], [c, s, 0], [t, 0], 0);
    }
  }
  for (let i = 0; i < S; i++) for (let a = 0; a < A; a++) { const p = i * (A + 1) + a; g.quad(p, p + A + 1, p + A + 2, p + 1); }
  g.normals();
  for (const f of fins) {
    if (!Array.isArray(f)) { fin(g, f); continue; }
    const e1 = v3.sub(f[1], f[0]), e2 = v3.sub(f[2], f[0]), n = v3.norm(v3.cross(e1, e2)), b = g.n;   // legacy polygon fin
    for (const p of f) g.vert([p[0], p[1], p[2]], n, [clamp(p[2] + 0.5, 0, 1), 2 + (p[3] || 0)], 0);
    for (let k = 1; k < f.length - 1; k++) g.tri(b, b + k, b + k + 1);
  }
  return g;
}
// root(u), edge(u): points along the fin base and its free edge, u in 0..1; cols x rows grid
function fin(g, { root, edge, cols = 10, rows = 4, mirrorX = false }) {
  for (const sx of mirrorX ? [1, -1] : [1]) {
    const b = g.n, P = (u, v) => { const a = root(u), e = edge(u); return [(a[0] + (e[0] - a[0]) * v) * sx, a[1] + (e[1] - a[1]) * v, a[2] + (e[2] - a[2]) * v]; };
    const n = v3.norm(v3.cross(v3.sub(P(1, 0.5), P(0, 0.5)), v3.sub(P(0.5, 1), P(0.5, 0))));
    for (let r = 0; r <= rows; r++) for (let c = 0; c <= cols; c++) {
      const u = c / cols, v = r / rows, p = P(u, v);
      g.vert(p, n, [clamp(p[2] + 0.5, 0, 1), 2 + v], u);
    }
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const a = b + r * (cols + 1) + c; g.quad(a, a + 1, a + cols + 2, a + cols + 1); }
  }
}
const L = (a, b) => (u) => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
const smooth01 = (x) => x * x * (3 - 2 * x);
const mirror = (poly) => poly.map(([x, y, z, k]) => [-x, y, z, k]).reverse();

// Schooling fish (sardines, grunts): fusiform body, deeply forked tail, small dorsal, anal, pelvic and pectoral fins.
function schoolMesh() {
  const H = (t) => Math.max(Math.pow(Math.sin(Math.PI * Math.pow(t, 0.8)), 0.7) * (1 - Math.pow(Math.max(0, t - 0.9) / 0.1, 2) * 0.55), 0.13 * (1 - t) + 0.05);
  const prof = (t) => { const s = H(t); return { w: 0.055 * s, ht: 0.12 * s, hb: 0.105 * s, yc: 0.004 }; };
  const top = (t) => prof(t).yc + prof(t).ht * 0.97, bot = (t) => prof(t).yc - prof(t).hb * 0.97;
  return creature({
    S: 26, A: 12, sq: 2.2, profile: prof,
    fins: [
      // forked caudal fin: two lobes meeting at the fork
      { root: L([0, 0.008, -0.49], [0, 0.03, -0.5]), edge: (u) => [0, 0.01 + 0.15 * u, -0.56 - 0.13 * smooth01(u) + 0.06 * (1 - u) * u], cols: 6, rows: 4 },
      { root: L([0, -0.008, -0.49], [0, -0.03, -0.5]), edge: (u) => [0, -0.01 - 0.14 * u, -0.56 - 0.12 * smooth01(u) + 0.06 * (1 - u) * u], cols: 6, rows: 4 },
      // dorsal: triangular, raked back
      { root: (u) => { const t = 0.42 + 0.18 * u; return [0, top(t), t - 0.5]; }, edge: (u) => { const t = 0.4 + 0.12 * u; return [0, top(0.5) + 0.09 * Math.sin(Math.PI * Math.pow(u, 0.6)) + 0.005, t - 0.53]; }, cols: 6, rows: 3 },
      { root: (u) => { const t = 0.22 + 0.12 * u; return [0, bot(t), t - 0.5]; }, edge: (u) => { const t = 0.2 + 0.1 * u; return [0, bot(0.28) - 0.05 * Math.sin(Math.PI * Math.pow(u, 0.6)), t - 0.53]; }, cols: 5, rows: 3 },
      { root: L([0.03, -0.06, -0.02], [0.026, -0.07, 0.06]), edge: L([0.06, -0.11, -0.08], [0.05, -0.1, -0.02]), cols: 3, rows: 3, mirrorX: true },
      { root: L([0.045, -0.02, 0.24], [0.04, -0.035, 0.29]), edge: L([0.12, -0.06, 0.12], [0.13, -0.075, 0.16]), cols: 3, rows: 3, mirrorX: true },
    ],
  });
}
// Reef fish (butterflyfish, tangs, clownfish): a deep, laterally flattened disc with a pointed snout, long
// continuous dorsal and anal fins sweeping back to a rounded tail.
function reefMesh() {
  const H = (t) => { const b = Math.pow(Math.sin(Math.PI * Math.pow(t, 0.92)), 0.62); const snout = 1 - smooth01(clamp((t - 0.8) / 0.2, 0, 1)) * 0.78; return Math.max(b * snout, 0.14 * (1 - t) + 0.04); };
  const prof = (t) => { const s = H(t); return { w: 0.05 * s + 0.004, ht: 0.2 * s, hb: 0.18 * s, yc: 0.01 * s }; };
  const top = (t) => prof(t).yc + prof(t).ht * 0.96, bot = (t) => prof(t).yc - prof(t).hb * 0.96;
  return creature({
    S: 34, A: 16, sq: 2.6, profile: prof,
    fins: [
      // rounded caudal fin
      { root: L([0, -0.05, -0.47], [0, 0.05, -0.47]), edge: (u) => { const a = (u - 0.5) * 2.2; return [0, Math.sin(a) * 0.12, -0.5 - 0.15 * Math.cos(a * 0.8)]; }, cols: 10, rows: 4 },
      // long dorsal: spiny front, soft rear lobe that overhangs the tail stalk
      { root: (u) => { const t = 0.16 + 0.6 * u; return [0, top(t) - 0.005, t - 0.5]; }, edge: (u) => { const t = 0.16 + 0.6 * u; const h = 0.03 + 0.09 * Math.pow(Math.sin(Math.PI * Math.min(1, (1 - u) * 1.15)), 0.8); return [0, top(t) + h, t - 0.5 - 0.1 * (1 - u) * (1 - u)]; }, cols: 16, rows: 4 },
      { root: (u) => { const t = 0.16 + 0.34 * u; return [0, bot(t) + 0.005, t - 0.5]; }, edge: (u) => { const t = 0.16 + 0.34 * u; const h = 0.025 + 0.08 * Math.pow(Math.sin(Math.PI * Math.min(1, (1 - u) * 1.2)), 0.8); return [0, bot(t) - h, t - 0.5 - 0.08 * (1 - u) * (1 - u)]; }, cols: 10, rows: 4 },
      // pectoral fins, translucent, behind the gill cover
      { root: L([0.04, -0.01, 0.17], [0.04, -0.05, 0.19]), edge: L([0.1, 0.02, 0.04], [0.11, -0.07, 0.06]), cols: 4, rows: 3, mirrorX: true },
      // pelvic fins
      { root: L([0.02, -0.15, 0.12], [0.015, -0.16, 0.17]), edge: L([0.045, -0.26, 0.04], [0.04, -0.24, 0.08]), cols: 3, rows: 3, mirrorX: true },
    ],
  });
}
function sharkMesh() {
  const prof = (t) => {
    const body = Math.pow(Math.sin(Math.PI * Math.pow(t, 0.75)), 0.7), snout = 1 - Math.pow(Math.max(0, (t - 0.82) / 0.18), 1.6);
    const s = Math.max(body * snout, 0.06 * (1 - t));
    return { w: 0.07 * s, ht: 0.075 * s, hb: 0.068 * s, yc: (t > 0.85 ? (t - 0.85) * 0.12 : 0) };
  };
  const top = (t) => prof(t).yc + prof(t).ht * 0.95;
  return creature({
    S: 40, A: 18, sq: 2.1, profile: prof,
    fins: [
      // first dorsal: tall, falcate (curved trailing edge)
      { root: (u) => { const t = 0.41 + 0.19 * u; return [0, top(t) - 0.004, t - 0.5]; }, edge: (u) => {
          // trailing tip -> apex along a concave trailing edge, then a convex leading edge down to the front root
          const T = [-0.075, top(0.42) + 0.012], A = [-0.13, top(0.5) + 0.15], F = [0.1, top(0.6) - 0.004];
          if (u < 0.3) { const k = u / 0.3, c = Math.sin(Math.PI * k) * 0.025; return [0, T[1] + (A[1] - T[1]) * k, T[0] + (A[0] - T[0]) * k + c]; }
          const k = (u - 0.3) / 0.7, c = Math.sin(Math.PI * k) * 0.035; return [0, A[1] + (F[1] - A[1]) * k + c, A[0] + (F[0] - A[0]) * k + c * 0.6];
        }, cols: 12, rows: 5 },
      { root: L([0, 0.035, -0.31], [0, 0.04, -0.26]), edge: L([0, 0.08, -0.34], [0, 0.045, -0.27]), cols: 3, rows: 2 },
      // heterocercal tail: long upper lobe
      { root: L([0, -0.015, -0.47], [0, 0.025, -0.41]), edge: (u) => {
          // lower lobe -> notch -> long, broad upper lobe
          if (u < 0.35) { const k = u / 0.35; return [0, -0.13 + 0.14 * k, -0.57 + 0.04 * k - 0.03 * Math.sin(Math.PI * k)]; }
          const k = (u - 0.35) / 0.65; return [0, 0.01 + 0.23 * k, -0.53 - 0.16 * k - 0.02 * Math.sin(Math.PI * k)];
        }, cols: 12, rows: 4 },
      // pectorals
      { root: L([0.05, -0.035, 0.2], [0.05, -0.04, 0.1]), edge: (u) => [0.06 + 0.22 * Math.sin(Math.PI * 0.5 * (1 - u * 0.15)), -0.045 - 0.075 * (1 - u * 0.1), 0.2 - 0.23 * Math.pow(1 - u, 0.7) - 0.11 * u], cols: 6, rows: 4, mirrorX: true },
      { root: L([0.03, -0.05, -0.18], [0.03, -0.05, -0.12]), edge: L([0.08, -0.08, -0.24], [0.06, -0.065, -0.18]), cols: 3, rows: 2, mirrorX: true },
      { root: L([0, -0.04, -0.33], [0, -0.04, -0.28]), edge: L([0, -0.08, -0.36], [0, -0.045, -0.29]), cols: 3, rows: 2 },
    ],
  });
}
function whaleMesh() {
  return creature({
    S: 34, A: 16, sq: 2,
    profile: (t) => {
      const body = Math.pow(Math.sin(Math.PI * Math.pow(t, 0.68)), 0.55), head = 1 - Math.pow(Math.max(0, (t - 0.88) / 0.12), 2.2) * 0.75;
      const s = Math.max(body * head, 0.05 * (1 - t));
      return { w: 0.1 * s, ht: 0.085 * s, hb: 0.12 * s, yc: -0.01 * s + (t > 0.8 ? -(t - 0.8) * 0.06 : 0) };
    },
    fins: [
      // long white pectoral flippers with a scalloped leading edge
      [[0.085, -0.06, 0.24, 0], [0.22, -0.11, 0.19, 0.5], [0.27, -0.13, 0.15, 0.6], [0.36, -0.16, 0.06, 0.85], [0.44, -0.18, -0.05, 1], [0.4, -0.17, -0.04, 1], [0.24, -0.12, 0.08, 0.5], [0.085, -0.06, 0.15, 0]],
      mirror([[0.085, -0.06, 0.24, 0], [0.22, -0.11, 0.19, 0.5], [0.27, -0.13, 0.15, 0.6], [0.36, -0.16, 0.06, 0.85], [0.44, -0.18, -0.05, 1], [0.4, -0.17, -0.04, 1], [0.24, -0.12, 0.08, 0.5], [0.085, -0.06, 0.15, 0]]),
      // horizontal flukes
      [[0, 0, -0.45, 0], [0.2, 0, -0.56, 1], [0.17, 0, -0.6, 1], [0, 0, -0.53, 0.3]],
      mirror([[0, 0, -0.45, 0], [0.2, 0, -0.56, 1], [0.17, 0, -0.6, 1], [0, 0, -0.53, 0.3]]),
      [[0, 0.06, -0.2, 0], [0, 0.1, -0.24, 1], [0, 0.065, -0.14, 0]],
    ],
  });
}
function mantaMesh() {
  const g = new Geo(), NX = 28, NZ = 10;
  const front = (x) => 0.38 - 0.62 * Math.pow(Math.abs(x), 1.15), back = (x) => -0.2 - 0.08 * Math.abs(x) + 0.05 * Math.abs(x) * Math.abs(x);
  for (const side of [1, -1]) {
    const b = g.n;
    for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) {
      const x = (i / NX) * 2 - 1, f = front(x), bk = Math.min(back(x), f - 0.001), z = bk + (f - bk) * (j / NZ);
      const th = Math.pow(1 - Math.abs(x), 1.4) * Math.sin(Math.PI * (j / NZ)) * (side > 0 ? 0.075 : 0.035);
      g.vert([x, th * side, z], [0, side, 0], [clamp(z + 0.5, 0, 1), 0], Math.abs(x));
    }
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const a = b + j * (NX + 1) + i; side > 0 ? g.quad(a, a + NX + 1, a + NX + 2, a + 1) : g.quad(a, a + 1, a + NX + 2, a + NX + 1); }
  }
  g.normals();
  // cephalic fins and tail
  for (const s of [1, -1]) { const b = g.n; [[0.08 * s, 0, 0.36], [0.16 * s, -0.01, 0.37], [0.13 * s, -0.04, 0.5]].forEach((p) => g.vert(p, [0, 1, 0], [0.9, 2.5], 0.1)); g.tri(b, b + 1, b + 2); }
  const tb = g.n; [[0.012, 0, -0.2], [-0.012, 0, -0.2], [0, 0, -0.95]].forEach((p) => g.vert(p, [0, 1, 0], [0, 2.2], 0)); g.tri(tb, tb + 1, tb + 2);
  return g;
}
function jellyMesh() {
  const g = new Geo(), SEG = 24, RING = 10;
  for (let j = 0; j <= RING; j++) {
    const v = j / RING, phi = v * 1.35;
    for (let i = 0; i <= SEG; i++) {
      const th = (i / SEG) * TAU, n = [Math.sin(phi) * Math.cos(th), Math.cos(phi), Math.sin(phi) * Math.sin(th)];
      g.vert([n[0], n[1] * 0.7, n[2]], n, [v, 0], 0);
    }
  }
  for (let j = 0; j < RING; j++) for (let i = 0; i < SEG; i++) { const a = j * (SEG + 1) + i; g.quad(a, a + SEG + 1, a + SEG + 2, a + 1); }
  const R = rng(3);
  const ribbon = (x, z, len, w, ruffle) => {
    const b = g.n, S = 12, d = v3.norm([-z, 0, x]);
    for (let k = 0; k <= S; k++) {
      const s = k / S, y = 0.15 - s * len, rr = 1 - s * 0.3, wv = w * (ruffle ? 1 + 0.5 * Math.sin(s * 20) : 1 - s * 0.6);
      const c = [x * rr, y, z * rr];
      g.vert(v3.add(c, v3.scale(d, -wv)), [x, 0, z], [s, 1], s); g.vert(v3.add(c, v3.scale(d, wv)), [x, 0, z], [s, 1], s);
    }
    for (let k = 0; k < S; k++) g.quad(b + k * 2, b + k * 2 + 1, b + k * 2 + 3, b + k * 2 + 2);
  };
  for (let k = 0; k < 16; k++) { const th = (k / 16) * TAU; ribbon(Math.cos(th) * 0.95, Math.sin(th) * 0.95, 2.6 + R() * 1.4, 0.015, false); }
  for (let k = 0; k < 4; k++) { const th = (k / 4) * TAU + 0.4; ribbon(Math.cos(th) * 0.18, Math.sin(th) * 0.18, 1.4 + R() * 0.4, 0.14, true); }
  return g;
}
function eelMesh() {
  const g = new Geo(), U = 64, A = 10;
  for (let i = 0; i <= U; i++) for (let a = 0; a <= A; a++) g.vert([0, 0, 0], [0, 1, 0], [i / U, a / A], 0);
  for (let i = 0; i < U; i++) for (let a = 0; a < A; a++) { const p = i * (A + 1) + a; g.quad(p, p + 1, p + A + 2, p + A + 1); }
  const b = g.n;
  for (let i = 0; i <= U; i++) { g.vert([0, 0, 0], [1, 0, 0], [i / U, 0.75], 0); g.vert([0, 0, 1], [1, 0, 0], [i / U, 0.75], 0); }
  for (let i = 0; i < U; i++) g.quad(b + i * 2, b + i * 2 + 1, b + i * 2 + 3, b + i * 2 + 2);
  return g;
}

// ---------------------------------------------------------------------------------------------- simulation
const SPECIES = [
  { count: 900, speed: [6.5, 10], radius: 4.2, band: [7, 60], homePull: 0.12, homeR: 28, scale: [0.7, 0.9] },   // sardines (bait balls)
  { count: 170, speed: [2.2, 4], radius: 4, band: [1.5, 12], homePull: 0.35, homeR: 16, scale: [0.8, 1.1] },     // butterflyfish
  { count: 60, speed: [1.6, 3], radius: 3, band: [1, 5], homePull: 0.8, homeR: 7, scale: [0.55, 0.7] },          // clownfish
  { count: 90, speed: [2.4, 4.2], radius: 4, band: [1.5, 12], homePull: 0.3, homeR: 18, scale: [0.85, 1.15] },   // blue tang
  { count: 120, speed: [2.5, 4.5], radius: 4.5, band: [2, 14], homePull: 0.25, homeR: 22, scale: [0.9, 1.3] },   // grunts
];

export class Fauna {
  constructor(gl, opts = {}) {
    this.gl = gl;
    const R = this.R = rng(99);
    const mul = opts.fishScale ?? 1;
    // reef homes
    const reefHomes = [];
    for (let n = 0; reefHomes.length < 24 && n < 5000; n++) { const x = (R() * 2 - 1) * 190, z = (R() * 2 - 1) * 190; if (inBasin(x, z, 20) && reefAt(x, z) > 0.5 && heightAt(x, z) < 26) reefHomes.push([x, z]); }
    if (!reefHomes.length) reefHomes.push([40, -110]);
    // the hero sites always have residents
    for (let k = 0; k < 6; k++) { reefHomes.push([SITES.reef[0] + (R() - 0.5) * 30, SITES.reef[1] + (R() - 0.5) * 30]); reefHomes.push([ARCH.x + (R() - 0.5) * 40, ARCH.z + (R() - 0.5) * 30]); }
    this.archObs = Array.from({ length: 14 }, (_, i) => { const s = i / 13, c = archPoint(s), legs = Math.pow(1 - Math.sin(Math.PI * s), 1.6); return [...c, (4.6 + 4.2 * legs) * 1.35]; });
    // open water for the bait balls (clear of the kelp canopy)
    const balls = [];
    for (let n = 0; balls.length < 3 && n < 20000; n++) {
      const x = (R() * 2 - 1) * 150, z = (R() * 2 - 1) * 150;
      if (inBasin(x, z, 60) && kelpAt(x, z) < 0.1 && heightAt(x, z) < 12 && balls.every((b) => Math.hypot(b[0] - x, b[1] - z) > 70)) balls.push([x, z]);
    }
    while (balls.length < 3) balls.push([balls.length * 60 - 60, 40]);
    this.balls = balls;
    // fish
    const list = [];
    SPECIES.forEach((sp, s) => {
      const n = Math.round(sp.count * mul);
      const homes = s === 0 ? balls : reefHomes;
      for (let i = 0; i < n; i++) {
        const hm = homes[s === 0 ? i % 3 : Math.floor(R() * homes.length)];
        const hy = s === 0 ? Math.max(heightAt(hm[0], hm[1]), 0) + 20 + (i % 3) * 5 : heightAt(hm[0], hm[1]) + 4;
        const a = R() * TAU, r = R() * (s ? sp.homeR : 12);
        list.push({ s, home: [hm[0], hy, hm[1]], p: [hm[0] + Math.cos(a) * r, hy + (R() - 0.5) * 6, hm[1] + Math.sin(a) * r], v: [Math.cos(a), 0, Math.sin(a)], scale: sp.scale[0] + R() * (sp.scale[1] - sp.scale[0]), phase: R() * TAU, bank: 0 });
      }
    });
    this.fish = list;
    const nReef = list.filter((f) => f.s >= 1 && f.s <= 3).length;
    this.fishMesh = { school: schoolMesh().build(gl, { instanced: list.length - nReef, dynamic: true }), reef: reefMesh().build(gl, { instanced: Math.max(1, nReef), dynamic: true }),
      draw() { this.school.draw(); this.reef.draw(); } };
    this.fishBuf = new Float32Array(list.length * 12); this.reefBuf = new Float32Array(Math.max(1, nReef) * 12);
    // spatial hash
    this.head = new Int32Array(4096); this.next = new Int32Array(list.length);
    // sharks
    // two hunters roam; the rest patrol above the mesa and the arch, like sentries over the reef
    const patrols = [null, null, SITES.mesa, SITES.mesa, SITES.mesa, [ARCH.x, ARCH.z], SITES.reef];
    this.sharks = patrols.map((pt) => { const c = pt || [(R() - 0.5) * 200, (R() - 0.5) * 200]; return { patrol: pt, p: [c[0] + (R() - 0.5) * 40, heightAt(c[0], c[1]) + 18 + R() * 12, c[1] + (R() - 0.5) * 40], v: [1, 0, 0], target: null, scale: 11 + R() * 6, phase: R() * TAU, bank: 0, speed: 5 + R() * 2 }; });
    this.sharkMesh = sharkMesh().build(gl, { instanced: 8, dynamic: true });
    // whales (a mother with her calf, and a lone bull)
    this.whales = [{ R: 150, c: [0, 0], h: 60, w: 0.026, ph: 0, scale: 40 }, { R: 150, c: [0, 0], h: 54, w: 0.026, ph: -0.28, scale: 17, off: [10, -4] }, { R: 115, c: [30, -20], h: 66, w: -0.034, ph: 2.4, scale: 44 }]
      .map((wh) => ({ ...wh, p: [0, 0, 0], f: [1, 0, 0], phase: R() * TAU }));
    this.whaleMesh = whaleMesh().build(gl, { instanced: 4, dynamic: true });
    // manta rays
    this.mantas = Array.from({ length: 4 }, (_, i) => ({ a: R() * TAU, k: 0.012 + R() * 0.01, c: [(R() - 0.5) * 120, (R() - 0.5) * 120], rx: 60 + R() * 60, rz: 50 + R() * 60, h: 22 + R() * 22, scale: 5 + R() * 2.5, phase: R() * TAU, p: [0, 0, 0], f: [1, 0, 0] }));
    this.mantaMesh = mantaMesh().build(gl, { instanced: 4, dynamic: true });
    // jellyfish
    const jcol = [[1.4, 0.55, 0.9], [0.5, 0.85, 1.4], [0.85, 0.6, 1.5], [1.4, 0.85, 0.45]];
    this.jellies = Array.from({ length: 70 }, () => { const a = R() * TAU, r = 40 + R() * 150; return { p: [Math.cos(a) * r, 30 + R() * 45, Math.sin(a) * r], scale: 0.8 + R() * 1.8, col: jcol[Math.floor(R() * 4)], phase: R() * TAU }; });
    this.jellyMesh = jellyMesh().build(gl, { instanced: 70, dynamic: true });
    // electric eels in the rocks along the trench
    // dens: flat, open sand near the trench lip (clear of boulders and coral heads)
    const dens = [];
    for (let n = 0; dens.length < 4 && n < 20000; n++) {
      const x = (R() * 2 - 1) * 170, z = trenchZ(x) + 18 + R() * 30;
      const ok = inBasin(x, z, 45) && rockAt(x, z) < 0.25 && reefAt(x, z) < 0.25 && heightAt(x, z) > -6 && heightAt(x, z) < 14 && Math.abs(heightAt(x + 6, z) - heightAt(x - 6, z)) + Math.abs(heightAt(x, z + 6) - heightAt(x, z - 6)) < 3.5;
      if (ok && dens.every((d) => Math.hypot(d[0] - x, d[1] - z) > 26 + (dens.length === 1 ? -14 : 0))) dens.push([x, z]);
    }
    while (dens.length < 4) dens.push([dens.length * 30 - 40, trenchZ(dens.length * 30 - 40) + 30]);
    this.eels = dens.map(([x, z], i) => {
      const head = R() * TAU, hist = [];
      for (let k = 160; k >= 0; k--) { const t = k * 0.08, hx = x - Math.cos(head) * t, hz = z - Math.sin(head) * t; hist.push([hx, heightAt(hx, hz) + 1.1, hz]); }   // start full length
      return { home: [x, z], p: [x, heightAt(x, z) + 1.1, z], head, hist, spine: new Float32Array(120), charge: 0, timer: 1 + R() * 4, fire: 0, bolts: [], boltT: 0, phase: R() * TAU };
    });
    this.eelMesh = eelMesh().build(gl);
    // bolt ribbons (dynamic)
    this.boltVao = gl.createVertexArray(); this.boltBuf = gl.createBuffer();
    gl.bindVertexArray(this.boltVao); gl.bindBuffer(gl.ARRAY_BUFFER, this.boltBuf);
    gl.enableVertexAttribArray(LOC.pos); gl.vertexAttribPointer(LOC.pos, 3, gl.FLOAT, false, 20, 0);
    gl.enableVertexAttribArray(LOC.uv); gl.vertexAttribPointer(LOC.uv, 2, gl.FLOAT, false, 20, 12);
    gl.bindVertexArray(null);
    this.boltCount = 0;
  }

  // ---- update ------------------------------------------------------------------------------------------
  update(dt, time, cam) {
    dt = Math.min(dt, 0.05);
    this._sharks(dt, time); this._boids(dt, time); this._whales(dt, time); this._mantas(dt, time); this._jellies(dt, time); this._eels(dt, time, cam);
  }
  _boids(dt) {
    const F = this.fish, n = F.length, head = this.head, next = this.next, CS = 4.5;
    head.fill(-1);
    const key = (x, y, z) => ((Math.floor(x / CS) * 73856093) ^ (Math.floor(y / CS) * 19349663) ^ (Math.floor(z / CS) * 83492791)) & 4095;
    for (let i = 0; i < n; i++) { const k = key(F[i].p[0], F[i].p[1], F[i].p[2]); next[i] = head[k]; head[k] = i; }
    const sharks = this.sharks;
    for (let i = 0; i < n; i++) {
      const f = F[i], sp = SPECIES[f.s], p = f.p, v = f.v;
      let sx = 0, sy = 0, sz = 0, ax = 0, ay = 0, az = 0, cx = 0, cy = 0, cz = 0, cnt = 0, seen = 0;
      const r2 = sp.radius * sp.radius;
      const bx = Math.floor(p[0] / CS), by = Math.floor(p[1] / CS), bz = Math.floor(p[2] / CS);
      for (let dx = -1; dx <= 1 && seen < 20; dx++) for (let dy = -1; dy <= 1 && seen < 20; dy++) for (let dz = -1; dz <= 1 && seen < 20; dz++) {
        let j = head[(((bx + dx) * 73856093) ^ ((by + dy) * 19349663) ^ ((bz + dz) * 83492791)) & 4095];
        while (j !== -1 && seen < 20) {
          if (j !== i) {
            const o = F[j], ox = p[0] - o.p[0], oy = p[1] - o.p[1], oz = p[2] - o.p[2], d2 = ox * ox + oy * oy + oz * oz;
            if (d2 < r2) {
              seen++;
              const sep = (f.scale + o.scale) * 1.1;
              if (d2 < sep * sep) { const k = 1 / (d2 + 0.05); sx += ox * k; sy += oy * k; sz += oz * k; }
              if (o.s === f.s) { ax += o.v[0]; ay += o.v[1]; az += o.v[2]; cx += o.p[0]; cy += o.p[1]; cz += o.p[2]; cnt++; }
            }
          }
          j = next[j];
        }
      }
      let fx = sx * 1.4, fy = sy * 1.4, fz = sz * 1.4;
      if (cnt) {
        const sp2 = Math.hypot(v[0], v[1], v[2]) || 1;
        fx += (ax / cnt - v[0]) * 0.9 + (cx / cnt - p[0]) * 0.45; fy += (ay / cnt - v[1]) * 0.9 + (cy / cnt - p[1]) * 0.45; fz += (az / cnt - v[2]) * 0.9 + (cz / cnt - p[2]) * 0.45;
      }
      // home range
      const hx = f.home[0] - p[0], hy = f.home[1] - p[1], hz = f.home[2] - p[2], hd = Math.hypot(hx, hz);
      if (hd > sp.homeR) { const k = sp.homePull * (hd - sp.homeR) / hd; fx += hx * k; fz += hz * k; }
      fy += hy * sp.homePull * 0.15;
      // swim around the arch, not through it
      if (Math.abs(p[0] - ARCH.x) < 45 && Math.abs(p[2] - ARCH.z) < 45) for (const o of this.archObs) {
        const ox = p[0] - o[0], oy = p[1] - o[1], oz = p[2] - o[2], d = Math.hypot(ox, oy, oz), lim = o[3] + 2;
        if (d < lim) { const k = (lim - d) / (d + 0.01) * 6; fx += ox * k; fy += oy * k; fz += oz * k; }
      }
      // terrain / ceiling / basin
      const gh = heightAt(p[0], p[2]);
      if (p[1] < gh + sp.band[0] + 1) fy += (gh + sp.band[0] + 1 - p[1]) * 3;
      if (p[1] > Math.max(gh + sp.band[1], gh + sp.band[0] + 3)) fy -= (p[1] - gh - sp.band[1]) * 0.4;
      if (p[1] > CEIL - 6) fy -= (p[1] - CEIL + 6) * 2;
      const r = Math.hypot(p[0] * 0.92, p[2]);
      if (r > 195) { fx -= p[0] / r * (r - 195) * 0.3; fz -= p[2] / r * (r - 195) * 0.3; }
      // flee sharks
      let panic = 0;
      for (const s of sharks) {
        const ox = p[0] - s.p[0], oy = p[1] - s.p[1], oz = p[2] - s.p[2], d = Math.hypot(ox, oy, oz);
        if (d < 22) { const k = (22 - d) / (d + 0.1) * 1.6; fx += ox * k; fy += oy * k * 0.6; fz += oz * k; panic = Math.max(panic, 1 - d / 22); }
      }
      v[0] += fx * dt; v[1] += fy * dt; v[2] += fz * dt;
      let s = Math.hypot(v[0], v[1], v[2]);
      const lo = sp.speed[0], hi = sp.speed[1] * (1 + panic * 0.9);
      const ns = clamp(s, lo, hi); v[0] *= ns / s; v[1] *= ns / s * 0.97; v[2] *= ns / s;
      if (Math.abs(v[1]) > ns * 0.55) v[1] = Math.sign(v[1]) * ns * 0.55;
      // bank from turning
      const turn = (f.lv ? (f.lv[0] * v[2] - f.lv[2] * v[0]) / (ns * ns + 0.01) : 0);
      f.bank += (clamp(-turn * 12, -0.7, 0.7) - f.bank) * Math.min(1, dt * 4);
      f.lv = [v[0], v[1], v[2]];
      p[0] += v[0] * dt; p[1] += v[1] * dt; p[2] += v[2] * dt;
      const g2 = heightAt(p[0], p[2]) + 0.6 * f.scale + 0.3;
      if (p[1] < g2) { p[1] = g2; if (v[1] < 0) v[1] = -v[1] * 0.5; }
      f.speedK = ns / sp.speed[0];
    }
  }
  _sharks(dt, time) {
    const R = this.R;
    for (const s of this.sharks) {
      if (!s.target || v3.len(v3.sub(s.target, s.p)) < 15 || (s.retarget -= dt) < 0) {
        s.retarget = 12 + R() * 10;
        if (s.patrol) { const a = R() * TAU, r = 15 + R() * 40, x = s.patrol[0] + Math.cos(a) * r, z = s.patrol[1] + Math.sin(a) * r; s.target = [x, Math.min(CEIL - 14, Math.max(heightAt(x, z), heightAt(s.patrol[0], s.patrol[1])) + 12 + R() * 18), z]; }
        else if (R() < 0.55) { const f = this.fish[Math.floor(R() * Math.min(900, this.fish.length))]; s.target = [...f.p]; }
        else { let x, z; do { x = (R() * 2 - 1) * 190; z = (R() * 2 - 1) * 190; } while (!inBasin(x, z, 25)); s.target = [x, heightAt(x, z) + 12 + R() * 30, z]; }
      }
      const d = v3.norm(v3.sub(s.target, s.p)), want = v3.scale(d, s.speed);
      const gh = heightAt(s.p[0] + s.v[0] * 2, s.p[2] + s.v[2] * 2);
      if (s.p[1] < gh + 7) want[1] += (gh + 7 - s.p[1]) * 1.5;
      if (s.p[1] > CEIL - 10) want[1] -= 3;
      for (const o of this.archObs) { const d = v3.sub(s.p, o.slice(0, 3)), l = v3.len(d), lim = o[3] + s.scale * 0.6; if (l < lim) { const k = (lim - l) / (l + 0.01) * 4; want[0] += d[0] * k; want[1] += d[1] * k; want[2] += d[2] * k; } }
      const lv = [...s.v];
      s.v = v3.add(s.v, v3.scale(v3.sub(want, s.v), Math.min(1, dt * 0.45)));
      s.v[1] = clamp(s.v[1], -2, 2);
      const turn = (lv[0] * s.v[2] - lv[2] * s.v[0]) / (s.speed * s.speed);
      s.bank += (clamp(-turn * 30, -0.5, 0.5) - s.bank) * Math.min(1, dt * 2);
      s.p = v3.add(s.p, v3.scale(s.v, dt));
    }
  }
  _whales(dt, time) {
    for (const w of this.whales) {
      const a = time * w.w + w.ph, sx = Math.cos(a), sz = Math.sin(a);
      const off = w.off ? [w.off[0] * -sz, w.off[1], w.off[0] * sx] : [0, 0, 0];
      w.p = [w.c[0] + sx * w.R + off[0], w.h + Math.sin(time * 0.05 + w.ph) * 5 + off[1], w.c[1] + sz * w.R + off[2]];
      w.f = v3.norm([-sz * Math.sign(w.w), Math.cos(time * 0.05 + w.ph) * 0.05, sx * Math.sign(w.w)]);
    }
  }
  _mantas(dt, time) {
    for (const m of this.mantas) {
      m.a += m.k * dt * 2;
      const np = [m.c[0] + Math.cos(m.a) * m.rx, m.h + Math.sin(m.a * 2.3) * 6, m.c[1] + Math.sin(m.a * 1.6) * m.rz];
      const d = v3.sub(np, m.p); if (v3.len(d) > 1e-4) m.f = v3.norm(d);
      m.p = np;
    }
  }
  _jellies(dt, time) {
    for (const j of this.jellies) {
      const pulse = Math.max(0, Math.sin(time * 1.6 + j.phase));
      j.p[1] += (pulse * 0.9 - 0.25) * dt;
      j.p[0] += 0.5 * dt; j.p[2] += 0.28 * dt;
      if (j.p[1] > CEIL - 6) j.p[1] = 25; if (j.p[1] < heightAt(j.p[0], j.p[2]) + 6) j.p[1] += 0.5;
      if (!inBasin(j.p[0], j.p[2], 10)) { j.p[0] *= -0.95; j.p[2] *= -0.95; }
    }
  }
  _eels(dt, time, cam) {
    const R = this.R; let verts = [];
    const camP = cam;
    for (const e of this.eels) {
      // slithering head path hugging the seabed around its den
      const hx = e.home[0] - e.p[0], hz = e.home[1] - e.p[2], hd = Math.hypot(hx, hz);
      let want = e.head + simplex(time * 0.15, e.phase) * 1.2 * dt;
      if (hd > 10) want = Math.atan2(hz, hx);
      let dh = ((want - e.head + Math.PI * 3) % TAU) - Math.PI; e.head += clamp(dh, -1, 1) * dt * 1.5;
      const wig = e.head + Math.sin(time * 3 + e.phase) * 0.6, sp = 2.4;
      e.p[0] += Math.cos(wig) * sp * dt; e.p[2] += Math.sin(wig) * sp * dt;
      const gy = heightAt(e.p[0], e.p[2]) + 1.1 + Math.sin(time * 0.7 + e.phase) * 0.5;
      e.p[1] += (gy - e.p[1]) * Math.min(1, dt * 3);
      const last = e.hist[e.hist.length - 1];
      if (!last || v3.len(v3.sub(e.p, last)) > 0.08) e.hist.push([...e.p]);
      // resample the trail into a spine
      const L = 0.26; let k = e.hist.length - 1, cur = e.hist[k], acc = 0, idx = 0;
      e.spine.set(cur, 0); idx = 1;
      while (idx < 40 && k > 0) {
        const prev = e.hist[k - 1], seg = v3.len(v3.sub(cur, prev));
        if (acc + seg >= L) { const t = (L - acc) / seg; cur = v3.lerp(cur, prev, t); e.spine.set(cur, idx * 3); idx++; acc = 0; }
        else { acc += seg; cur = prev; k--; }
      }
      for (; idx < 40; idx++) { const p = [e.p[0] - Math.cos(e.head) * idx * L, e.p[1], e.p[2] - Math.sin(e.head) * idx * L]; if (e.hist.length < 3) e.spine.set(p, idx * 3); else e.spine.set(e.spine.subarray((idx - 1) * 3, idx * 3), idx * 3); }
      if (e.hist.length > 400) e.hist.splice(0, e.hist.length - 400);
      // discharges
      e.timer -= dt;
      if (e.timer < 0 && e.fire <= 0) { e.fire = 0.55 + R() * 0.5; e.timer = 2.5 + R() * 4.5; }
      if (e.fire > 0) {
        e.fire -= dt; e.boltT -= dt;
        if (e.boltT <= 0) { e.boltT = 0.06; e.charge = 0.5 + R() * 0.5; e.bolts = this._makeBolts(e); }
      } else { e.charge *= Math.exp(-dt * 10); e.bolts = []; }
      for (const b of e.bolts) verts = verts.concat(this._ribbon(b.pts, b.w, camP, e.charge * b.k));
    }
    const arr = new Float32Array(verts);
    const gl = this.gl; gl.bindBuffer(gl.ARRAY_BUFFER, this.boltBuf); gl.bufferData(gl.ARRAY_BUFFER, arr, gl.DYNAMIC_DRAW);
    this.boltCount = arr.length / 5;
  }
  _makeBolts(e) {
    const R = this.R, out = [];
    const sp = (i) => [e.spine[i * 3], e.spine[i * 3 + 1], e.spine[i * 3 + 2]];
    const n = 3 + Math.floor(R() * 3);
    for (let k = 0; k < n; k++) {
      const a = sp(3 + Math.floor(R() * 30));
      let b;
      const other = this.eels.find((o) => o !== e && v3.len(v3.sub(o.p, e.p)) < 16);
      if (other && R() < 0.4) b = [other.spine[30], other.spine[31], other.spine[32]];
      else { const ang = R() * TAU, r = 3 + R() * 6, x = a[0] + Math.cos(ang) * r, z = a[2] + Math.sin(ang) * r; b = [x, heightAt(x, z) + 0.1, z]; }
      const pts = this._jag(a, b, 5, v3.len(v3.sub(b, a)) * 0.22);
      out.push({ pts, w: 0.16, k: 1 });
      // a fork or two
      if (R() < 0.7) { const m = pts[Math.floor(pts.length * (0.3 + R() * 0.4))], ang = R() * TAU, r = 1.5 + R() * 2.5; out.push({ pts: this._jag(m, [m[0] + Math.cos(ang) * r, m[1] - R() * 1.5, m[2] + Math.sin(ang) * r], 3, 0.5), w: 0.08, k: 0.6 }); }
    }
    return out;
  }
  _jag(a, b, depth, disp) {
    let pts = [a, b];
    const R = this.R;
    for (let d = 0; d < depth; d++) {
      const np = [pts[0]];
      for (let i = 0; i < pts.length - 1; i++) {
        const m = v3.lerp(pts[i], pts[i + 1], 0.5);
        np.push([m[0] + (R() - 0.5) * disp, m[1] + (R() - 0.5) * disp, m[2] + (R() - 0.5) * disp], pts[i + 1]);
      }
      pts = np; disp *= 0.55;
    }
    return pts;
  }
  _ribbon(pts, w, cam, k) {
    const out = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1], d = v3.norm(v3.sub(b, a)), view = v3.norm(v3.sub(cam, a)), s = v3.scale(v3.norm(v3.cross(d, view)), w);
      const fa = k * (1 - (i / pts.length) * 0.3), fb = k * (1 - ((i + 1) / pts.length) * 0.3);
      const p0 = v3.sub(a, s), p1 = v3.add(a, s), p2 = v3.add(b, s), p3 = v3.sub(b, s);
      out.push(...p0, fa, 0, ...p1, fa, 1, ...p2, fb, 1, ...p0, fa, 0, ...p2, fb, 1, ...p3, fb, 0);
    }
    return out;
  }

  // ---- render data ---------------------------------------------------------------------------------------
  upload() {
    const F = this.fish; let ns = 0, nr = 0;
    for (let i = 0; i < F.length; i++) {
      const f = F[i], reef = f.s >= 1 && f.s <= 3, B = reef ? this.reefBuf : this.fishBuf, o = (reef ? nr++ : ns++) * 12, s = Math.hypot(f.v[0], f.v[1], f.v[2]) || 1;
      B[o] = f.p[0]; B[o + 1] = f.p[1]; B[o + 2] = f.p[2]; B[o + 3] = f.scale;
      B[o + 4] = f.v[0] / s; B[o + 5] = f.v[1] / s; B[o + 6] = f.v[2] / s; B[o + 7] = f.phase;
      B[o + 8] = f.s; B[o + 9] = 9 + (f.speedK || 1) * 5 - f.scale * 2; B[o + 10] = 0.07; B[o + 11] = f.bank;
    }
    this.fishMesh.school.setInstances(this.fishBuf, ns); this.fishMesh.reef.setInstances(this.reefBuf, nr);
    const pack = (list, fn) => { const a = new Float32Array(list.length * 12); list.forEach((x, i) => a.set(fn(x), i * 12)); return a; };
    this.sharkMesh.setInstances(pack(this.sharks, (s) => { const f = v3.norm(s.v); return [...s.p, s.scale, ...f, s.phase, 5, 2.4, 0.055, s.bank]; }), this.sharks.length);
    this.whaleMesh.setInstances(pack(this.whales, (w) => [...w.p, w.scale, ...w.f, w.phase, 6, w.scale < 25 ? 1.1 : 0.7, 0.035, -0.12 * Math.sign(w.w)]), this.whales.length);
    this.mantaMesh.setInstances(pack(this.mantas, (m) => [...m.p, m.scale, ...m.f, m.phase, 7, 1.3, 0.22, 0]), this.mantas.length);
    this.jellyMesh.setInstances(pack(this.jellies, (j) => [...j.p, j.scale, ...j.col, j.phase, 0, 0, 0, 0]), this.jellies.length);
  }
  /** shadow casters for the caustics / god rays: whales first, then the nearest sharks and rays */
  occluders(cam) {
    const occ = [], dir = [];
    const add = (p, f, half, ratio, alpha) => { const l = Math.hypot(f[0], f[2]) || 1; occ.push(p[0], p[1], p[2], half); dir.push(f[0] / l, f[2] / l, ratio, alpha); };
    for (const w of this.whales) add(w.p, w.f, w.scale * 0.5, 0.42, 0.7);
    const rest = [...this.sharks.map((s) => ({ p: s.p, f: v3.norm(s.v), h: s.scale * 0.45, r: 0.3, a: 0.45 })), ...this.mantas.map((m) => ({ p: m.p, f: m.f, h: m.scale * 0.55, r: 1.8, a: 0.55 }))];
    rest.sort((a, b) => v3.len(v3.sub(a.p, cam)) - v3.len(v3.sub(b.p, cam)));
    for (const r of rest.slice(0, 12 - this.whales.length)) add(r.p, r.f, r.h, r.r, r.a);
    return { occ: new Float32Array(occ), dir: new Float32Array(dir), n: occ.length / 4 };
  }
  eelLights() {
    const a = new Float32Array(16); let n = 0;
    for (const e of this.eels) { if (n >= 4) break; a.set([e.spine[45], e.spine[46] + 1.2, e.spine[47], e.charge * 9], n * 4); n++; }
    return { a, n };
  }
}
