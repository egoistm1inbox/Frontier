// The seabed: a basin of dunes, reef plateaus, rock ridges and a winding trench, ringed by cliffs that climb
// up into the ocean overhead. Heights are baked to a grid so terrain, flora placement and the boids agree.
import { simplex, fbm, ridged } from './noise.js';
import { smooth, clamp } from './math.js';

export const CEIL = 86;          // altitude of the water's underside (the "sky")
export const HALF = 380;         // half extent of the terrain
export const N = 600;            // grid cells per side
const CELL = (2 * HALF) / N;

export function trenchZ(x) { return 70 * Math.sin(x * 0.0062) + 26 * Math.sin(x * 0.017 + 1.3) - 40; }

// Hero sites the cinematic tour frames: a coral garden of bommies, a great rock arch on open sand, and a
// terraced mesa with overhanging shelves.
export const SITES = { reef: [40, -110], arch: [-20, 70], mesa: [-112, 104] };
export const ARCH = { x: -20, z: 70, span: 46, height: 30, yaw: 0.25 };
const T = (h, L, sharp = 0.24) => { const k = Math.floor(h / L), f = h / L - k; return (k + smooth(1 - sharp, 1, f)) * L; };

/** 0..1 mask of rock country (terraced formations) */
export function formAt(x, z) {
  let m = smooth(0.14, 0.42, simplex(x * 0.0062 + 11, z * 0.0062 - 7));
  m = Math.max(m, smooth(64, 26, Math.hypot(x - SITES.mesa[0], z - SITES.mesa[1])));
  m *= smooth(45, 95, Math.hypot(x - SITES.reef[0], z - SITES.reef[1]));   // the reef garden is living reef, not terraced rock
  m *= smooth(32, 60, Math.hypot(x - ARCH.x, z - ARCH.z));            // the arch stands on open sand
  m *= smooth(16, 42, Math.abs(z - trenchZ(x)));                        // and the trench stays open
  return m;
}

export function rawHeight(x, z) {
  const r = Math.hypot(x * 0.92, z);
  // pale sand floor with dunes and ripples
  let h = fbm(x * 0.0032, z * 0.0032, 4) * 7 + fbm(x * 0.011 + 40, z * 0.011, 3) * 1.6;
  h += Math.sin(x * 0.045 + fbm(x * 0.008, z * 0.008, 2) * 7) * 0.5 + Math.sin(z * 0.11 + x * 0.03) * 0.15;
  // terraced rock formations: stacked ledges with steep risers (irregular outlines come from the noise)
  const m = formAt(x, z);
  if (m > 0) {
    const reefK = smooth(85, 45, Math.hypot(x - SITES.reef[0], z - SITES.reef[1]));
    const tall = 12 + 24 * (0.5 + 0.5 * fbm(x * 0.011, z * 0.011, 3)) - reefK * 6;
    let f = m * tall + fbm(x * 0.045, z * 0.045, 2) * 3 * m;
    h += T(f, 4.4, 0.4) + fbm(x * 0.2, z * 0.2, 2) * 0.35 * m;
  }
  // reef framework: centuries of fused coral heads build lumpy mounds (bommies), cut by white sand channels
  const mk = moundAt(x, z);
  if (mk > 0) h += mk * (1.4 + 3.6 * (0.5 + 0.5 * fbm(x * 0.07 + 3, z * 0.07, 3)) + 0.9 * Math.max(0, simplex(x * 0.1, z * 0.1)));
  // the trench
  const d = Math.abs(z - trenchZ(x)) + simplex(x * 0.03, z * 0.03) * 6;
  h -= (1 - smooth(9, 40, d)) * (17 + 6 * simplex(x * 0.01, 3));
  // basin rim: banded cliffs that climb into the water overhead
  const rim = smooth(205, 345, r + fbm(x * 0.006, z * 0.006, 4) * 45);
  h += T(Math.pow(rim, 1.6) * 130 + rim * ridged(x * 0.02, z * 0.02, 3) * 10, 7.5, 0.3);
  return h;
}

export const H = new Float32Array((N + 1) * (N + 1));
export function bake() {
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) H[j * (N + 1) + i] = rawHeight(-HALF + i * CELL, -HALF + j * CELL);
}
export function heightAt(x, z) {
  const fx = clamp((x + HALF) / CELL, 0, N - 0.001), fz = clamp((z + HALF) / CELL, 0, N - 0.001);
  const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, w = N + 1;
  const a = H[j * w + i], b = H[j * w + i + 1], c = H[(j + 1) * w + i], d = H[(j + 1) * w + i + 1];
  return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
}
export function normalAt(x, z) {
  const e = CELL, hx = heightAt(x + e, z) - heightAt(x - e, z), hz = heightAt(x, z + e) - heightAt(x, z - e);
  const l = Math.hypot(hx, 2 * e, hz); return [-hx / l, (2 * e) / l, -hz / l];
}
// habitat masks (0..1)
export const reefAt = (x, z) => smooth(0.05, 0.45, simplex(x * 0.007 + 3, z * 0.007 + 5)) * smooth(110, 35, Math.hypot(x - 40, z + 110)) + smooth(0.35, 0.7, simplex(x * 0.009 - 9, z * 0.009 + 2)) * 0.8;
/** 0..1 reef framework (mound) strength; 0 in the sand channels that wind between the bommies */
export function moundAt(x, z) {
  const r = reefAt(x, z); if (r < 0.12) return 0;
  const ch = Math.abs(simplex(x * 0.021 + 7, z * 0.021 - 3)) + 0.05 * simplex(x * 0.09, z * 0.09);
  const keep = smooth(0.05, 0.17, ch) * smooth(30, 52, Math.hypot(x - ARCH.x, z - ARCH.z)) * smooth(18, 40, Math.abs(z - trenchZ(x))) * (1 - smooth(0.25, 0.5, formAt(x, z)));
  return smooth(0.12, 0.5, r) * keep;
}
export const inBasin = (x, z, pad = 0) => Math.hypot(x * 0.92, z) < 215 - pad;
export const kelpAt = (x, z) => smooth(0.1, 0.5, simplex(x * 0.006 - 20, z * 0.006 + 9)) * smooth(150, 190, Math.hypot(x * 0.92, z));
export const grassAt = (x, z) => smooth(0.15, 0.55, simplex(x * 0.012 + 50, z * 0.012 - 30));
export const rockAt = (x, z) => formAt(x, z);
/** centre-line of the arch (s in 0..1, legs at the ends) in world space */
export function archPoint(s) {
  const a = Math.PI * s, lx = -Math.cos(a) * ARCH.span * 0.5, ly = Math.pow(Math.max(0, Math.sin(a)), 0.75) * ARCH.height;
  const c = Math.cos(ARCH.yaw), sn = Math.sin(ARCH.yaw), lz = Math.sin(a * 2) * 3;
  return [ARCH.x + lx * c - lz * sn, ly, ARCH.z + lx * sn + lz * c];
}
