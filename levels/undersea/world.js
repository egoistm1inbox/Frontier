// The seabed: a basin of dunes, reef plateaus, rock ridges and a winding trench, ringed by cliffs that climb
// up into the ocean overhead. Heights are baked to a grid so terrain, flora placement and the boids agree.
import { simplex, fbm, ridged } from './noise.js';
import { smooth, clamp } from './math.js';

export const CEIL = 86;          // altitude of the water's underside (the "sky")
export const HALF = 380;         // half extent of the terrain
export const N = 448;            // grid cells per side
const CELL = (2 * HALF) / N;

export function trenchZ(x) { return 70 * Math.sin(x * 0.0062) + 26 * Math.sin(x * 0.017 + 1.3) - 40; }

export function rawHeight(x, z) {
  const r = Math.hypot(x * 0.92, z);
  let h = fbm(x * 0.0032, z * 0.0032, 5) * 15 + fbm(x * 0.011 + 40, z * 0.011, 3) * 3.5;
  // rock country: ridged outcrops masked into patches
  const rock = smooth(0.08, 0.5, simplex(x * 0.0045 + 11, z * 0.0045 - 7));
  const rg = ridged(x * 0.011, z * 0.011, 4);
  h += rock * (rg * rg * 24 + Math.max(0, simplex(x * 0.04, z * 0.04)) * 3 * rg);
  // sand ripples / dunes in the flats
  const sand = 1 - rock;
  h += sand * (Math.sin(x * 0.045 + fbm(x * 0.008, z * 0.008, 2) * 7) * 0.9 + Math.sin(z * 0.11 + x * 0.03) * 0.25);
  // the trench
  const d = Math.abs(z - trenchZ(x)) + simplex(x * 0.03, z * 0.03) * 6;
  h -= (1 - smooth(9, 40, d)) * (17 + 6 * simplex(x * 0.01, 3));
  // central reef plateau
  h += smooth(120, 40, Math.hypot(x - 40, z + 110)) * 6;
  // basin rim: cliffs that climb into the water overhead
  const rim = smooth(215, 350, r + fbm(x * 0.006, z * 0.006, 4) * 45);
  h += Math.pow(rim, 1.7) * 120 + rim * ridged(x * 0.02, z * 0.02, 3) * 14;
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
export const kelpAt = (x, z) => smooth(0.15, 0.55, simplex(x * 0.006 - 20, z * 0.006 + 9));
export const grassAt = (x, z) => smooth(-0.05, 0.4, simplex(x * 0.012 + 50, z * 0.012 - 30));
export const rockAt = (x, z) => smooth(0.08, 0.5, simplex(x * 0.0045 + 11, z * 0.0045 - 7));
export const inBasin = (x, z, pad = 0) => Math.hypot(x * 0.92, z) < 215 - pad;
