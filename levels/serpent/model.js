// Geometry for the mechanical serpent:
//  • scaleMesh(): one faceted armour shard (flat-shaded, ridge-keeled, chamfered) instanced ~3,500× along the spine
//  • coreMesh():  the glowing inner tube that shows between the scales
//  • buildHead(): the mechanical head — eye pods with ring lenses, layered carapace, ribbed hoses, collar plates,
//                 mandibles and six jointed claw arms, rigid-skinned to HB.count bones
import { Geo } from '../undersea/gl.js';
import { Kit, sell, loft, cyl, torus, extrude, disc, tube } from './kit.js';
import { I4, M, T, S, Rx, Ry, Rz, frame } from './xf.js';

export const MAT = { armor: 0, hose: 1, steel: 2, hot: 3, eye: 4, glass: 5, core: 6, frame: 7 };
export const HB = { head: 0, mandL: 1, mandR: 2, arm: 3, count: 21 };
export const ARMS = [
  { phi: -0.2, z: 0.6, len: [9.0, 10.5, 6.4] }, { phi: Math.PI + 0.2, z: 0.6, len: [9.0, 10.5, 6.4] },
  { phi: -0.7, z: -1.4, len: [10.0, 11.5, 7.0] }, { phi: Math.PI + 0.7, z: -1.4, len: [10.0, 11.5, 7.0] },
  { phi: -1.2, z: 1.6, len: [7.5, 8.5, 5.6] }, { phi: Math.PI + 1.2, z: 1.6, len: [7.5, 8.5, 5.6] },
];

// ------------------------------------------------------------------------------------------------------------
/** Armour shard in plate space: x across, y outward, z toward the tail. aUv = plate (x, z); aSway = facet class
 *  (0 top, 1 chamfer edge, 2 side wall, 3 underside). Flat normals, unshared vertices. */
export function scaleMesh() {
  const g = new Geo(), e = 0.09, ch = 0.075, C = [0, 0.12, 0.12];
  const O = [[-0.5, -0.5], [0.5, -0.5], [0.6, 0.06], [0.4, 0.62], [0, 0.86], [-0.4, 0.62], [-0.6, 0.06]];
  const ctr = [0, 0.1];
  const I = O.map(([x, z]) => [ctr[0] + (x - ctr[0]) * 0.8, ctr[1] + (z - ctr[1]) * 0.8]);
  const P = (xz, y) => [xz[0], y, xz[1]];
  const tri = (a, b, c, cls) => {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const m = [(a[0] + b[0] + c[0]) / 3 - C[0], (a[1] + b[1] + c[1]) / 3 - C[1], (a[2] + b[2] + c[2]) / 3 - C[2]];
    if (n[0] * m[0] + n[1] * m[1] + n[2] * m[2] < 0) { n = n.map((x) => -x); [b, c] = [c, b]; }
    const l = Math.hypot(...n) || 1; n = n.map((x) => x / l);
    const o = g.n; for (const p of [a, b, c]) g.vert(p, n, [p[0], p[2]], cls); g.tri(o, o + 1, o + 2);
  };
  const yt = e + ch, R0 = [0, 0.27, -0.28], R1 = [0, 0.36, 0.52], F = [0, yt, I[0][1]];
  const Iy = I.map((p) => P(p, yt));
  // top facets (two-sided roof around the keel)
  tri(F, Iy[1], R0, 0); tri(Iy[1], Iy[2], R0, 0); tri(Iy[2], R1, R0, 0); tri(Iy[2], Iy[3], R1, 0); tri(Iy[3], Iy[4], R1, 0);
  tri(F, Iy[0], R0, 0); tri(Iy[0], Iy[6], R0, 0); tri(Iy[6], R1, R0, 0); tri(Iy[6], Iy[5], R1, 0); tri(Iy[5], Iy[4], R1, 0);
  // chamfer ring, side walls, underside
  for (let k = 0; k < O.length; k++) {
    const j = (k + 1) % O.length, a = P(O[k], e), b = P(O[j], e), a0 = P(O[k], 0), b0 = P(O[j], 0);
    tri(a, b, Iy[j], 1); tri(a, Iy[j], Iy[k], 1);
    tri(a0, b0, b, 2); tri(a0, b, a, 2);
    tri([0, 0, 0.1], b0, a0, 3);
  }
  return g;
}

/** Core tube: a (s, θ) grid; the vertex shader wraps it around the spine. */
export function coreMesh(ns = 220, nt = 28) {
  const g = new Geo();
  for (let i = 0; i <= ns; i++) for (let k = 0; k <= nt; k++) g.vert([i / ns, k / nt, 0], [0, 0, 0], [0, 0], 0);
  for (let i = 0; i < ns; i++) for (let k = 0; k < nt; k++) { const a = i * (nt + 1) + k; g.quad(a, a + 1, a + nt + 2, a + nt + 1); }
  return g;
}

/** Scale instance table: rows along the body, staggered rings around it. */
export function scaleInstances(rows = 150, ring = 22, s0 = 0.035) {
  const out = [];
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < rows; i++) {
    const s = s0 + (1 - s0) * Math.pow(i / (rows - 1), 1.0) * 0.985;
    const n = Math.max(8, Math.round(ring * (1 - 0.45 * Math.max(0, (s - 0.55) / 0.45))));
    for (let j = 0; j < n; j++) {
      const th = (2 * Math.PI * (j + (i % 2) * 0.5 + (rnd() - 0.5) * 0.18)) / n;
      out.push(s, th, 0.85 + rnd() * 0.3, rnd(), (rnd() - 0.5) * 0.25, (rnd() - 0.5) * 0.22, 0.9 + rnd() * 0.25, n, 0, 0, 0, 0);
    }
  }
  return new Float32Array(out);
}

// ------------------------------------------------------------------------------------------------------------
const bez = (p0, p1, p2, p3, n) => Array.from({ length: n }, (_, i) => {
  const t = i / (n - 1), u = 1 - t;
  return [0, 1, 2].map((k) => u * u * u * p0[k] + 3 * u * u * t * p1[k] + 3 * u * t * t * p2[k] + t * t * t * p3[k]);
});

export function buildHead(gl) {
  const kit = new Kit(1), A = (g, xf, mat, bone = HB.head, ex = 0) => kit.add(g, xf, mat, bone, ex);
  const both = (g, x, rest, mat, bone = HB.head, ex = 0) => { A(g, M(T(x, 0, 0), rest), mat, bone, ex); A(g, M(S(-1, 1, 1), T(x, 0, 0), rest), mat, bone, ex); };
  const fwd = Rx(-Math.PI / 2);        // cylinder Y axis → +Z

  // ---- hub: armoured skull behind the eye cluster ----
  A(sell(5.2, 4.6, 5.4, 0.55, 0.6, 28, 18), T(0, 0, -1.0), MAT.frame);
  A(sell(4.6, 1.4, 5.2, 0.35, 0.45, 24, 12), M(T(0, 3.7, 0.4), Rx(-0.12)), MAT.armor, HB.head, 0.1);
  for (let k = 0; k < 4; k++) A(sell(5.4 - k * 0.2, 1.3, 2.4, 0.3, 0.4, 24, 10), M(T(0, 3.9 - k * 0.15, -2.2 - k * 2.0), Rx(0.22 + k * 0.05)), MAT.armor, HB.head, 0.3 + k * 0.2);
  both(sell(1.4, 3.8, 5.6, 0.3, 0.45, 18, 12), 4.6, M(T(0, -0.4, -1.2), Rz(-0.18), Ry(0.12)), MAT.armor, HB.head, 0.5);
  both(sell(1.0, 2.4, 3.6, 0.3, 0.45, 16, 10), 4.4, M(T(0, -3.2, 1.4), Rz(0.45), Ry(0.2)), MAT.armor, HB.head, 0.7);
  A(sell(3.4, 1.3, 4.2, 0.35, 0.45, 20, 10), M(T(0, -4.2, 0.6), Rx(0.15)), MAT.armor, HB.head, 0.9);
  // spine-like crest of small plates
  for (let k = 0; k < 6; k++) A(extrude([[-0.8, 0], [0.9, 0], [-0.4, 1.4 - k * 0.12]], 0.35, 0.12), M(T(0, 5.0 - k * 0.08, 2.5 - k * 1.6), Rx(0.1)), MAT.armor, HB.head, 1.1);
  // vents with hot glow
  for (const s of [1, -1]) for (let k = 0; k < 4; k++) {
    A(sell(0.16, 0.8, 0.5, 0.3, 0.3), M(T(s * 5.05, -0.2 - k * 0.0, -2.8 - k * 0.9), Rz(-s * 0.18)), MAT.hot, HB.head, 0.9);
    A(sell(0.25, 1.0, 0.18, 0.3, 0.3), M(T(s * 5.2, -0.2, -2.4 - k * 0.9), Rz(-s * 0.18)), MAT.steel, HB.head);
  }

  // ---- eye cluster: big twin ring-eyes, a top eye, two small lower eyes ----
  const eye = (x, y, z, r, yaw, pitch, power) => {
    const base = M(T(x, y, z), Ry(yaw), Rx(pitch));
    A(cyl(r * 1.22, r * 1.12, r * 1.5, 40, false), M(base, T(0, 0, -r * 0.72), fwd), MAT.frame);
    A(disc(r * 1.2, 40), M(base, T(0, 0, -r * 0.3)), MAT.frame);
    A(torus(r * 1.08, r * 0.17, 1, 40, 10), M(base, T(0, 0, r * 0.22), Ry(Math.PI / 2)), MAT.steel);
    A(cyl(r * 1.0, r * 1.0, r * 0.3, 40, false), M(base, T(0, 0, r * 0.05), fwd), MAT.frame);
    A(disc(r * 0.98, 48), M(base, T(0, 0, -r * 0.05)), MAT.eye, HB.head, null);
    // segmented iris ring + housing bolts
    for (let k = 0; k < 8; k++) A(sell(r * 0.09, r * 0.2, r * 0.12, 0.4, 0.4), M(base, Rz((k * Math.PI) / 4), T(0, r * 1.28, -r * 0.1)), MAT.steel);
    A(sell(r * 0.15, r * 0.15, r * 0.8, 0.5, 0.5), M(base, T(0, -r * 1.2, -r * 0.6)), MAT.frame);
    return base;
  };
  eye(2.75, 0.4, 5.2, 1.9, 0.22, 0.04);
  eye(-2.75, 0.4, 5.2, 1.9, -0.22, 0.04);
  eye(0, 3.2, 4.4, 1.1, 0, -0.28);
  eye(1.7, -2.6, 4.9, 0.75, 0.3, 0.25);
  eye(-1.7, -2.6, 4.9, 0.75, -0.3, 0.25);
  // bridge plate between twin eyes + brow armour
  A(sell(1.1, 1.8, 1.6, 0.35, 0.45), T(0, 0.9, 5.0), MAT.armor, HB.head, 1.3);
  both(sell(2.6, 0.55, 1.6, 0.3, 0.4), 2.7, M(T(0, 2.55, 4.6), Rz(-0.22), Rx(-0.2)), MAT.armor, HB.head, 1.5);
  // jaw block under the eyes
  A(sell(2.6, 1.3, 2.4, 0.35, 0.45), T(0, -3.9, 3.6), MAT.frame);
  for (let k = 0; k < 7; k++) A(cyl(0.12, 0.02, 0.9, 6), M(T(-1.8 + k * 0.6, -5.0, 4.8), Rx(Math.PI)), MAT.steel);

  // ---- ribbed hoses arching from the crown back over the collar ----
  for (const [x, h, back] of [[1.4, 8.8, -10], [-1.4, 8.8, -10], [3.3, 7.6, -9], [-3.3, 7.6, -9], [0, 10.2, -11.5]]) {
    const pts = bez([x * 0.8, 4.4, 3.0], [x * 1.0, h, 1.5], [x * 1.4, h, back * 0.55], [x * 1.25, 3.6, back], 360);
    A(tube(pts, (t) => 0.58 + 0.12 * Math.pow(Math.abs(Math.sin(t * Math.PI * 44)), 0.35), 16), I4(), MAT.hose);
    A(cyl(0.9, 0.9, 1.0, 16), M(T(pts[0][0], pts[0][1], pts[0][2]), Rx(0.6)), MAT.frame);
    A(cyl(0.9, 0.9, 1.0, 16), M(T(pts[359][0], pts[359][1], pts[359][2]), Rx(-0.4)), MAT.frame);
  }
  // fine cables along the cheeks
  for (const s of [1, -1]) for (let k = 0; k < 3; k++) {
    const pts = bez([s * 3.6, -1.8 + k * 0.6, 4.0], [s * 5.8, -1.2 + k * 0.5, 1.5], [s * 6.2, -0.8 + k * 0.4, -3], [s * 5.4, -1.4 + k * 0.7, -6.5], 40);
    A(tube(pts, () => 0.16, 8), I4(), k === 1 ? MAT.steel : MAT.hose);
  }

  // ---- collar: ring of overlapping blade plates that hands over to the body scales ----
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * Math.PI * 2;
    A(sell(1.9, 0.5, 3.4, 0.25, 0.35, 12, 8), M(T(0, 0, -6.2), Rz(a), T(0, 6.3, 0), Rx(-0.32)), MAT.armor, HB.head, 1.7 + k * 0.1);
    A(sell(1.5, 0.45, 2.8, 0.25, 0.35, 12, 8), M(T(0, 0, -8.6), Rz(a + 0.2), T(0, 6.9, 0), Rx(-0.28)), MAT.armor, HB.head, 2.4 + k * 0.1);
  }
  A(cyl(6.2, 5.6, 4.0, 32), M(T(0, 0, -7.2), fwd), MAT.frame);

  // ---- mandibles (hinged under the jaw block) ----
  const mand = extrude([[0, -0.6], [2.5, -0.9], [5.2, -0.6], [7.4, 0.6], [6.4, 0.45], [4.6, 0.1], [2.2, 0.6], [0, 0.7]], 0.7, 0.12);
  for (const [b, s] of [[HB.mandL, 1], [HB.mandR, -1]]) {
    A(mand, M(S(s, 1, 1), frame([0, 1, 0], [-1, 0, 0], [0, 0, 1], [0, 0, 0])), MAT.armor, b, 2.9);
    A(cyl(0.55, 0.55, 1.2, 16), Rz(Math.PI / 2), MAT.steel, b);
    for (let k = 0; k < 4; k++) A(cyl(0.18, 0.02, 0.7, 6), M(T(-s * 0.2, 0.5, 3.0 + k * 1.0), Rz(-s * 0.4)), MAT.steel, b);
  }

  // ---- arms: shoulder housing on the hub, then three jointed segments each (along local +X) ----
  // each segment = twin structural rods + top armour blade + hydraulic piston + cable, joints are dark clevis hubs
  const segment = (L, wR, b, k, glow) => {
    for (const z of [-0.32, 0.32]) A(loft([{ z: 0, w: wR, h: wR, e: 0.6 }, { z: L * 0.5, w: wR * 1.15, h: wR * 1.3, e: 0.6 }, { z: L, w: wR * 0.8, h: wR * 0.8, e: 0.6 }], 10), M(T(0, 0, z), Ry(Math.PI / 2)), MAT.frame, b);
    for (let q = 1; q < 4; q++) A(sell(0.12, wR * 1.1, 0.42, 0.3, 0.3, 8, 6), T(L * q / 4, 0, 0), MAT.frame, b);
    A(extrude([[0.6, 0], [L * 0.35, wR * 0.9], [L * 0.8, wR * 0.7], [L - 0.6, 0], [L * 0.5, -wR * 0.2]], 0.5, 0.2), M(T(0, wR * 1.05, 0), frame([0, 0, -1], [0, 1, 0], [1, 0, 0], [0, 0, 0])), MAT.armor, b, 3.1 + k);
    A(cyl(wR * 0.32, wR * 0.32, L * 0.62, 10), M(T(L * 0.55, -wR * 1.25, 0), Rz(Math.PI / 2)), MAT.steel, b);
    A(cyl(wR * 0.5, wR * 0.5, L * 0.3, 10), M(T(L * 0.22, -wR * 1.25, 0), Rz(Math.PI / 2)), MAT.frame, b);
    A(tube(bez([0.3, -wR * 0.4, 0.55], [L * 0.3, -wR * 1.6, 0.7], [L * 0.7, -wR * 1.6, 0.7], [L - 0.3, -wR * 0.4, 0.55], 24), () => 0.08, 6), I4(), MAT.hose, b);
    if (glow) for (let q = 0; q < 3; q++) A(sell(0.1, 0.32, 0.08, 0.3, 0.3, 6, 4), T(L * (0.55 + q * 0.09), 0, 0.42), MAT.hot, b, 0.5);
    // clevis joint at the far end
    A(cyl(wR * 1.25, wR * 1.25, 1.15, 18), M(T(L, 0, 0), Rx(Math.PI / 2)), MAT.frame, b);
    A(cyl(wR * 0.45, wR * 0.45, 1.35, 10), M(T(L, 0, 0), Rx(Math.PI / 2)), MAT.steel, b);
  };
  ARMS.forEach((arm, k) => {
    const b0 = HB.arm + k * 3, L = arm.len;
    const r = 4.6, base = M(T(Math.cos(arm.phi) * r, Math.sin(arm.phi) * r, arm.z), Rz(arm.phi));
    A(sell(1.5, 1.4, 1.7, 0.4, 0.45, 16, 10), base, MAT.frame);
    A(cyl(1.15, 1.15, 1.6, 20), M(base, Rx(Math.PI / 2)), MAT.frame);
    A(cyl(0.45, 0.45, 1.8, 10), M(base, Rx(Math.PI / 2)), MAT.steel);
    segment(L[0], 0.42, b0, k, false);
    segment(L[1], 0.34, b0 + 1, k, true);
    // segment 3: hooked claw with a second barb
    const claw = extrude([[0, -0.45], [L[2] * 0.5, -0.5], [L[2] * 0.85, -0.2], [L[2], 0.5], [L[2] * 0.8, 0.12], [L[2] * 0.55, 0.3], [L[2] * 0.62, 0.65], [L[2] * 0.4, 0.35], [0, 0.45]], 0.45, 0.15);
    A(claw, frame([0, 1, 0], [0, 0, 1], [1, 0, 0], [0, 0, 0]), MAT.armor, b0 + 2, 5.5 + k);
    A(sell(0.75, 0.55, 0.6, 0.4, 0.4), T(0.5, 0, 0), MAT.frame, b0 + 2);
    A(cyl(0.12, 0.12, L[2] * 0.6, 8), M(T(L[2] * 0.35, 0, -0.42), Rz(Math.PI / 2)), MAT.steel, b0 + 2);
  });
  // ---- greebles: bolts, access panels and small vents scattered over the skull and cheek armour ----
  let seed = 11; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let k = 0; k < 220; k++) {
    const u = rnd() * Math.PI * 2, v = (rnd() - 0.5) * 2.4, cv = Math.cos(v), sv = Math.sin(v);
    const p = [5.25 * cv * Math.cos(u), 4.65 * sv, -1.0 + 5.45 * cv * Math.sin(u)];
    if (p[2] > 2.6 || p[1] > 3.2) continue;               // keep the face and crown clear
    const n = [p[0] / 27.6, p[1] / 21.6, (p[2] + 1.0) / 29.7], nl = Math.hypot(...n), N = n.map((x) => x / nl);
    const tA = Math.abs(N[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    let X = [tA[1] * N[2] - tA[2] * N[1], tA[2] * N[0] - tA[0] * N[2], tA[0] * N[1] - tA[1] * N[0]]; const xl = Math.hypot(...X); X = X.map((x) => x / xl);
    const Z = [X[1] * N[2] - X[2] * N[1], X[2] * N[0] - X[0] * N[2], X[0] * N[1] - X[1] * N[0]];
    const f = frame(X, N, Z, p), kind = rnd();
    if (kind < 0.45) A(cyl(0.16, 0.13, 0.25, 6), f, MAT.steel);
    else if (kind < 0.8) A(sell(0.3 + rnd() * 0.6, 0.12, 0.25 + rnd() * 0.5, 0.2, 0.25, 8, 4), f, MAT.armor, HB.head, 6 + k * 0.1);
    else { A(sell(0.55, 0.14, 0.32, 0.2, 0.25, 8, 4), f, MAT.frame); for (let q = 0; q < 3; q++) A(sell(0.42, 0.06, 0.04, 0.3, 0.3, 6, 3), M(f, T(0, 0.14, -0.16 + q * 0.16)), MAT.hot, HB.head, 0.3); }
  }
  function b1(b0) { return b0 + 1; }
  return kit.build(gl);
}
