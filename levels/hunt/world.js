// Gilded basin: a dusty canyon floor ringed by terraced mesas, crossed by a looping two-lane road.
// heightAt() is the single source of truth for terrain, feet, wheels and cameras.
import { fbm, ridged, simplex, rng } from '../undersea/noise.js';
import { Geo } from '../undersea/gl.js';
import { sell, cyl, Kit } from './kit.js';
import { M, T, S, R, Rx, Ry, Rz } from './xf.js';

export const ROAD = { R: 235, a: 34, b: 20, ph: 0.7, half: 7 };
export const ARENA = 400;          // prey keep inside this radius
export const HALF = 900;           // terrain half-extent

export const roadR = (th) => ROAD.R + ROAD.a * Math.sin(2 * th) + ROAD.b * Math.cos(3 * th + ROAD.ph);
const roadDR = (th) => 2 * ROAD.a * Math.cos(2 * th) - 3 * ROAD.b * Math.sin(3 * th + ROAD.ph);
export const roadPt = (th) => { const r = roadR(th); return [Math.cos(th) * r, Math.sin(th) * r]; };
/** signed distance to the road centreline (+ outside the loop) */
export function roadDist(x, z) {
  const th = Math.atan2(z, x), r = Math.hypot(x, z), rr = roadR(th), k = 1 / Math.sqrt(1 + (roadDR(th) / rr) ** 2);
  return (r - rr) * k;
}
/** road tangent (direction of increasing angle) at angle th */
export function roadTan(th) { const r = roadR(th), dr = roadDR(th); const t = [dr * Math.cos(th) - r * Math.sin(th), dr * Math.sin(th) + r * Math.cos(th)]; const l = Math.hypot(t[0], t[1]); return [t[0] / l, t[1] / l]; }

const wallR = (th) => 470 + 70 * fbm(Math.cos(th) * 1.6 + 9, Math.sin(th) * 1.6 + 3, 3) + 25 * simplex(Math.cos(th) * 6, Math.sin(th) * 6);
export function rimAt(x, z) { const th = Math.atan2(z, x); return (Math.hypot(x, z) - wallR(th)); }

export function heightAt(x, z) {
  // floor: long gentle swells + small dunes, smoothed along the road
  const base = 2.2 * fbm(x / 210, z / 210, 3);
  let h = base + 0.9 * fbm(x / 48 + 20, z / 48, 3) * (0.4 + 0.6 * Math.max(0, simplex(x / 160, z / 160)));
  const rd = Math.abs(roadDist(x, z));
  h += (base - h) * Math.exp(-((rd / 20) ** 2));
  // terraced mesa walls
  const r = rimAt(x, z);
  if (r > -60) {
    const w = smooth(-60, 70, r), hh = (80 + 70 * ridged(x / 240, z / 240, 4)) * w;
    const st = 13, q = hh / st, f = q - Math.floor(q);
    h += (Math.floor(q) + smooth(0.62, 1, f)) * st + 4 * fbm(x / 30, z / 30, 2) * w;
  }
  return h;
}
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export function normalAt(x, z, e = 1.5) {
  const hx = heightAt(x + e, z) - heightAt(x - e, z), hz = heightAt(x, z + e) - heightAt(x, z - e);
  const n = [-hx, 2 * e, -hz], l = Math.hypot(...n); return [n[0] / l, n[1] / l, n[2] / l];
}

export function buildTerrain(gl, n = 300) {
  const g = new Geo(), w = n + 1;
  // denser in the middle (power warp), coarse toward the far walls
  const warp = (u) => Math.sign(u) * Math.pow(Math.abs(u), 1.45) * HALF;
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
    const x = warp((i / n) * 2 - 1), z = warp((j / n) * 2 - 1);
    g.vert([x, heightAt(x, z), z], normalAt(x, z, 2.5), [0, 0], 0);
  }
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * w + i; g.quad(a, a + w, a + w + 1, a + 1); }
  return g.build(gl);
}

/** Static props in one rigid stream (bone 0): boulders, scrub, telegraph poles along the road. Returns mesh + colliders. */
export function buildProps(gl) {
  const R0 = rng(41), kit = new Kit(1), rocks = [];
  const rockGeo = (r, seed) => {
    const g = sell(r, r * 0.7, r * 0.9, 0.7, 0.8, 14, 9), Rn = rng(seed);
    for (let k = 0; k < g.n; k++) { const o = k * 9, d = 1 + (Rn() - 0.5) * 0.28 + 0.25 * simplex(g.v[o] / r * 1.3 + seed, g.v[o + 2] / r * 1.3); g.v[o] *= d; g.v[o + 1] *= d * (g.v[o + 1] < 0 ? 0.6 : 1); g.v[o + 2] *= d; }
    return g.normals();
  };
  for (let k = 0; k < 170; k++) {
    const a = R0() * Math.PI * 2, rr = 30 + Math.sqrt(R0()) * 430, x = Math.cos(a) * rr, z = Math.sin(a) * rr;
    if (Math.abs(roadDist(x, z)) < 16 || rimAt(x, z) > -10) continue;
    const big = R0() < 0.12, r = big ? 4 + R0() * 6 : 0.6 + R0() * 1.8;
    kit.add(rockGeo(r, k), M(T(x, heightAt(x, z) - r * 0.25, z), R(0, R0() * 6, (R0() - 0.5) * 0.3)), 16, 0, R0());
    if (big) rocks.push([x, z, r]);
  }
  // dry scrub tufts
  for (let k = 0; k < 420; k++) {
    const a = R0() * Math.PI * 2, rr = 20 + Math.sqrt(R0()) * 460, x = Math.cos(a) * rr, z = Math.sin(a) * rr;
    if (Math.abs(roadDist(x, z)) < 11 || rimAt(x, z) > -20) continue;
    const s = 0.6 + R0() * 1.2;
    for (let q = 0; q < 5; q++) kit.add(cyl(0.05, 0.005, 1.2, 4, false), M(T(x + (R0() - 0.5) * s, heightAt(x, z) + 0.45 * s, z + (R0() - 0.5) * s), R((R0() - 0.5) * 1.1, R0() * 6, (R0() - 0.5) * 1.1), S(s)), 17, 0, R0());
  }
  // telegraph poles along the outer verge (scale reference for the giants)
  const poles = [];
  for (let th = 0; th < Math.PI * 2; th += 0.19) {
    const r = roadR(th) + 13, x = Math.cos(th) * r, z = Math.sin(th) * r, y = heightAt(x, z);
    kit.add(cyl(0.16, 0.12, 9, 8), T(x, y + 4.5, z), 18, 0, 0);
    kit.add(sell(1.1, 0.09, 0.09, 0.3, 0.3), M(T(x, y + 8.4, z), Ry(-th)), 18, 0, 0);
    poles.push([x, y + 8.4, z]);
  }
  return { mesh: kit.build(gl), rocks, poles };
}
