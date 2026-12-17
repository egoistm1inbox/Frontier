/**
 * Offline software rasteriser + sun shadow map. No GL in this environment, so
 * this reproduces the vertex construction rules and shades the scene on the
 * CPU at 2x supersampling. Used for QA stills of both states.
 */
import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import type { BufferGeometry } from 'three';
import { Geo } from '../src/core/geo';
import { buildTower, TOP_Y } from '../src/hero';
import {
  buildBirdcage,
  buildCantileverScaffold,
  buildMastClimber,
  buildMobileTower,
  buildScaffold,
  buildScreens,
  buildSiteScaffold,
} from '../src/city/scaffold';
import { buildCrane } from '../src/city/crane';
import { buildGroundworks, buildRubble, buildSite } from '../src/city/site';
import {
  buildConcretePump,
  buildDeckStores,
  buildEdgeProtection,
  buildCornerRiser,
  buildGroundPipeRun,
  buildRebarCages,
  buildRingMain,
  buildServicesRiser,
} from '../src/city/plant';

const argv = process.argv.slice(2);
const mode = (argv[0] ?? 'complete') as 'build' | 'complete' | 'ruined';
const preset = argv[1] ?? 'overview';
const out = argv[2] ?? 'shots/out.png';
const progress = mode === 'complete' || mode === 'ruined' ? 1 : Number(argv[3] ?? 0.66);
const ruin = argv[4] !== undefined ? Number(argv[4]) : mode === 'ruined' ? 1 : 0;
const night = Number(argv[5] ?? 0);

const SS = 2;
const W = Number(process.env.W ?? 1200);
const H = Number(process.env.H ?? 800);
const RW = W * SS;
const RH = H * SS;

// ---------------------------------------------------------------- geometry
const g = new Geo();
buildTower(g);
buildScaffold(g);
buildScreens(g);
buildSiteScaffold(g);
buildBirdcage(g);
buildCantileverScaffold(g);
buildMobileTower(g);
buildMastClimber(g);
buildCrane(g, { x: -40, z: 27, yaw: 0.58, mastTop: 158, jibLen: 58, cjLen: 20, head: 10 });
buildCrane(g, {
  x: 52,
  z: -40,
  yaw: -2.35,
  mastTop: 124,
  jibLen: 46,
  cjLen: 16,
  head: 9,
  cut: 0.16,
  frame: 0xb0392c,
  frameDark: 0x8c2b21,
  accent: 0xd9d6cc,
  cab: 0xe9e6dd,
});
buildCrane(g, {
  x: -74,
  z: -48,
  yaw: 1.15,
  mastTop: 92,
  jibLen: 34,
  cjLen: 13,
  head: 7,
  cut: 0.24,
  frame: 0x3f6f96,
  frameDark: 0x2f5675,
  accent: 0xd9d6cc,
  cab: 0xe9e6dd,
});
buildEdgeProtection(g, { hw: 13, hd: 11, y0: 100, y1: 100 });
buildEdgeProtection(g, { hw: 11, hd: 9, y0: TOP_Y, y1: TOP_Y });
buildRebarCages(g, { hw: 11, hd: 9, y: TOP_Y, cut: 0.66 });
buildDeckStores(g, { x: -7.4, y: TOP_Y, z: -6.3, cut: 0.58 });
buildConcretePump(g, { pump: [10, 24], boom: [6.0, TOP_Y, 1.6], boomYaw: 0.95, cut: 0.56 });
buildGroundPipeRun(g, {
  pts: [
    [12.6, 24],
    [19.6, 24],
    [19.6, 17.6],
    [16.95, 17.6],
    [16.95, 15.6],
  ],
});
buildCornerRiser(g, {
  foot: [16.95, 14.95],
  top: [11.6, 9.6],
  yJog: 99.6,
  yTop: TOP_Y,
  boom: [6.0, TOP_Y, 1.6],
});
buildRingMain(g, { hw: 15, hd: 13, d: 1.85, y: 2.3 });
buildServicesRiser(g, { face: 'x', sign: 1, half: 11, at: -1, y0: 112, y1: 127.6, cut: 0.5 });
buildSite(g);
buildGroundworks(g);
buildRubble(g);
const geos = g.build();

const RULES: Record<string, string> = {
  concrete: 'DAMAGE',
  clad: 'DAMAGE',
  glass: 'DAMAGE',
  steel: 'SITE',
  timber: 'SITE',
  net: 'SITE',
  crane: 'SITE',
  ground: 'NONE',
  asphalt: 'NONE',
  site: 'SITE',
  rubble: 'RUBBLE',
  light: 'SITE',
};

const ORDER = ['ground', 'asphalt', 'concrete', 'clad', 'rubble', 'steel', 'timber', 'crane', 'site', 'light'];
const ORDER2 = ['glass', 'net'];
const ALPHA: Record<string, number> = { glass: 0.58, net: 0.13 };

type V3 = [number, number, number];
const PRESETS: Record<string, { pos: V3; target: V3; fov: number }> = {
  overview: { pos: [232, 112, 214], target: [0, 66, 0], fov: 36 },
  app: { pos: [152, 76, 144], target: [0, 58, 0], fov: 40 },
  app2: { pos: [162, 84, 154], target: [0, 66, 0], fov: 42 },
  scaffold: { pos: [46, 17, 40], target: [0, 15, 13], fov: 46 },
  facade: { pos: [20, 42, 22], target: [0, 40, 13], fov: 46 },
  crane: { pos: [44, 150, 66], target: [-14, 149, 12], fov: 52 },
  ground: { pos: [42, 8, 46], target: [0, 5, 10], fov: 48 },
  wide: { pos: [300, 150, 270], target: [0, 60, 0], fov: 34 },
  ruin: { pos: [150, 62, 146], target: [0, 62, 0], fov: 44 },
  top: { pos: [122, 176, 116], target: [0, 122, 0], fov: 40 },
  corner: { pos: [64, 34, 66], target: [0, 28, 0], fov: 42 },
  underside: { pos: [30, 6, 44], target: [-6, 14, 12], fov: 50 },
  cornerclose: { pos: [30, 33, 28], target: [14, 30, 12], fov: 46 },
  pump: { pos: [40, 17, 52], target: [10, 6, 20], fov: 42 },
  pour: { pos: [46, 152, 42], target: [0, 128, 2], fov: 40 },
  roof: { pos: [30, 143, 24], target: [3, 128, 1], fov: 40 },
  roofclose: { pos: [17, 133, 16], target: [-1.5, 128.5, -1], fov: 48 },
  pipe: { pos: [36, 22, 36], target: [16.4, 14, 14.4], fov: 46 },
  west: { pos: [-46, 20, -34], target: [-15, 16, -8], fov: 46 },
  mid: { pos: [40, 84, 40], target: [0, 86, 0], fov: 46 },
  high: { pos: [34, 128, 34], target: [0, 118, 0], fov: 46 },
};
const cam = PRESETS[preset] ?? PRESETS.overview;

const norm = (v: V3): V3 => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

const eye = cam.pos;
const fwd = norm(sub(cam.target, eye));
const right = norm(cross(fwd, [0, 1, 0]));
const upv = cross(right, fwd);
const toView = (p: V3): V3 => {
  const d = sub(p, eye);
  return [dot(d, right), dot(d, upv), dot(d, fwd)];
};

const fovRad = (cam.fov * Math.PI) / 180;
const focal = 1 / Math.tan(fovRad / 2);
const aspect = RW / RH;
const NEAR = 0.5;

// ---------------------------------------------------------------- sun
const SUN = norm([0.60, 0.47, 0.33]);
const sR = norm(cross(SUN, [0, 1, 0]));
const sU = cross(sR, SUN);
const SC = [0, 66, 0] as V3;
const SB = 132;
const SZ = 4096;
const SDEPTH = new Float32Array(SZ * SZ).fill(-1e9);
const sunBias = 0.22;

function sunU(p: V3) {
  return ((dot(sub(p, SC), sR) / SB) * 0.5 + 0.5) * SZ;
}
function sunV(p: V3) {
  return (0.5 - (dot(sub(p, SC), sU) / SB) * 0.5) * SZ;
}
function sunD(p: V3) {
  return dot(p, SUN);
}

function rasterSun(pts: number[], depths: number[]) {
  const [x0, y0] = [pts[0], pts[1]];
  const [x1, y1] = [pts[2], pts[3]];
  const [x2, y2] = [pts[4], pts[5]];
  const minX = Math.max(0, Math.floor(Math.min(x0, x1, x2)));
  const maxX = Math.min(SZ - 1, Math.ceil(Math.max(x0, x1, x2)));
  const minY = Math.max(0, Math.floor(Math.min(y0, y1, y2)));
  const maxY = Math.min(SZ - 1, Math.ceil(Math.max(y0, y1, y2)));
  if (minX > maxX || minY > maxY) return;
  const area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
  if (Math.abs(area) < 1e-9) return;
  const inv = 1 / area;
  for (let y = minY; y <= maxY; y++) {
    const py = y + 0.5;
    for (let x = minX; x <= maxX; x++) {
      const px = x + 0.5;
      const w0 = ((x1 - px) * (y2 - py) - (x2 - px) * (y1 - py)) * inv;
      const w1 = ((x2 - px) * (y0 - py) - (x0 - px) * (y2 - py)) * inv;
      const w2 = 1 - w0 - w1;
      if (w0 < 0 || w1 < 0 || w2 < 0) continue;
      const d = w0 * depths[0] + w1 * depths[1] + w2 * depths[2];
      const i = y * SZ + x;
      if (d > SDEPTH[i]) SDEPTH[i] = d;
    }
  }
}

function occluded(p: V3) {
  const u = sunU(p);
  const v = sunV(p);
  if (u < 2 || v < 2 || u > SZ - 3 || v > SZ - 3) return false;
  const d = sunD(p) + sunBias;
  const iu = u | 0;
  const iv = v | 0;
  const i0 = iv * SZ + iu;
  const i1 = i0 + 1;
  const i2 = i0 + SZ;
  const i3 = i2 + 1;
  return d > SDEPTH[i0] && d > SDEPTH[i1] && d > SDEPTH[i2] && d > SDEPTH[i3];
}

// ---------------------------------------------------------------- rules
const tmp: V3 = [0, 0, 0];

function applyRule(
  rule: string,
  pos: Float32Array,
  ctr: Float32Array,
  cut: Float32Array,
  fall: Float32Array,
  i: number,
): boolean {
  const k = i * 3;
  let vis = 1;
  if (rule === 'BUILD' || rule === 'DAMAGE') {
    const c = cut[i];
    const s = Math.max(0, Math.min(1, (progress - c) / 0.012));
    vis = s * s * (3 - 2 * s);
    if (rule === 'DAMAGE' && fall[i] <= ruin) vis = 0;
  } else if (rule === 'SITE') {
    vis = progress >= cut[i] ? 1 : 0;
    if (ruin > 0.002) vis = 0;
  } else if (rule === 'RUBBLE') {
    const c = fall[i];
    const s = Math.max(0, Math.min(1, (ruin - c) / 0.08));
    vis = s * s * (3 - 2 * s);
  }
  if (vis <= 0.0001) return false;
  tmp[0] = ctr[k] + (pos[k] - ctr[k]) * vis;
  tmp[1] = ctr[k + 1] + (pos[k + 1] - ctr[k + 1]) * vis;
  tmp[2] = ctr[k + 2] + (pos[k + 2] - ctr[k + 2]) * vis;
  return true;
}

function eachTriangle(
  bucket: string,
  geo: BufferGeometry,
  fn: (view: number[], i0: number) => void,
) {
  const rule = RULES[bucket] ?? 'NONE';
  const pos = geo.getAttribute('position').array as Float32Array;
  const ctr = geo.getAttribute('aCenter').array as Float32Array;
  const cut = geo.getAttribute('aCut').array as Float32Array;
  const fall = geo.getAttribute('aFall').array as Float32Array;
  const n = pos.length / 9;
  const view: number[] = [];
  for (let t = 0; t < n; t++) {
    view.length = 0;
    let ok = true;
    for (let vi = 0; vi < 3; vi++) {
      const i = t * 3 + vi;
      if (!applyRule(rule, pos, ctr, cut, fall, i)) {
        ok = false;
        break;
      }
      const v = toView([tmp[0], tmp[1], tmp[2]]);
      view.push(v[0], v[1], v[2]);
    }
    if (ok) fn(view, t * 3);
  }
}

// The shadow pass needs world space, so re-walk with a dedicated transform.
function shadowPass() {
  for (const b of ORDER) {
    const geo = geos.get(b as never);
    if (!geo) continue;
    const rule = RULES[b] ?? 'NONE';
    const pos = geo.getAttribute('position').array as Float32Array;
    const ctr = geo.getAttribute('aCenter').array as Float32Array;
    const cut = geo.getAttribute('aCut').array as Float32Array;
    const fall = geo.getAttribute('aFall').array as Float32Array;
    const n = pos.length / 9;
    for (let t = 0; t < n; t++) {
      const pts: number[] = [];
      const d: number[] = [];
      let ok = true;
      for (let vi = 0; vi < 3; vi++) {
        const i = t * 3 + vi;
        if (!applyRule(rule, pos, ctr, cut, fall, i)) {
          ok = false;
          break;
        }
        const p: V3 = [tmp[0], tmp[1], tmp[2]];
        pts.push(sunU(p), sunV(p));
        d.push(sunD(p));
      }
      if (!ok) continue;
      rasterSun(pts, d);
    }
  }
}
shadowPass();
if (process.env.DEBUG) {
  let cov = 0;
  for (let i = 0; i < SZ * SZ; i++) if (SDEPTH[i] > -1e8) cov++;
  console.log('shadow texels', ((cov / (SZ * SZ)) * 100).toFixed(1) + '%');
  for (const p of [[40, 0.2, 40], [0, 0.2, 0], [-30, 0.2, -20], [0, 60, 20], [0, 130, 0]] as V3[]) {
    console.log('occ', p.join(','), 'u', sunU(p).toFixed(0), 'v', sunV(p).toFixed(0), 'd', sunD(p).toFixed(1), 'sd', SDEPTH[((sunV(p) | 0) * SZ + (sunU(p) | 0))].toFixed(1), occluded(p));
  }
}

// ---------------------------------------------------------------- main buffers
const COLOR = new Float32Array(RW * RH * 3);
const DEPTH = new Float32Array(RW * RH);

const SKY_TOP: V3 = [0.24 + ruin * 0.1, 0.34 + ruin * 0.06, 0.52 - ruin * 0.08];
const SKY_HOR: V3 = [0.66 - ruin * 0.04, 0.67 - ruin * 0.07, 0.66 - ruin * 0.09];
const FOG: V3 = [0.66 - ruin * 0.12, 0.66 - ruin * 0.13, 0.63 - ruin * 0.14];
const CLOUD: V3 = [0.86, 0.86, 0.84];

function skyColor(d: V3): V3 {
  const h = Math.max(0, Math.min(1, d[1] * 0.5 + 0.5));
  const t = Math.pow(h, 0.85);
  const c: V3 = [
    SKY_HOR[0] + (SKY_TOP[0] - SKY_HOR[0]) * t,
    SKY_HOR[1] + (SKY_TOP[1] - SKY_HOR[1]) * t,
    SKY_HOR[2] + (SKY_TOP[2] - SKY_HOR[2]) * t,
  ];
  const s = Math.max(0, dot(d, SUN));
  const glow = Math.pow(s, 8) * 0.12 + Math.pow(s, 220) * 2.2;
  c[0] += glow * (1.0 - night * 0.7);
  c[1] += glow * (0.82 - night * 0.7);
  c[2] += glow * (0.6 - night * 0.6);
  // cheap cloud banding so the sky is not a flat gradient
  const band = Math.sin(d[0] * 3.1 + 1.3) * Math.sin(d[2] * 2.6 - 0.4);
  const cl = Math.max(0, band - 0.35) * 0.5 * Math.max(0, 1 - Math.abs(d[1] - 0.25) * 2.2);
  c[0] += (CLOUD[0] - c[0]) * cl * 0.55;
  c[1] += (CLOUD[1] - c[1]) * cl * 0.55;
  c[2] += (CLOUD[2] - c[2]) * cl * 0.55;
  if (night > 0) {
    const n: V3 = [c[0] * 0.18 + 0.012, c[1] * 0.22 + 0.018, c[2] * 0.34 + 0.045];
    c[0] += (n[0] - c[0]) * night;
    c[1] += (n[1] - c[1]) * night;
    c[2] += (n[2] - c[2]) * night;
  }
  return c;
}

const RAY: Float32Array = new Float32Array(RW * RH * 3);
for (let y = 0; y < RH; y++) {
  const sy = (1 - (2 * (y + 0.5)) / RH) / focal;
  for (let x = 0; x < RW; x++) {
    const sx = ((2 * (x + 0.5)) / RW - 1) * (aspect / focal);
    const d = norm([
      right[0] * sx + upv[0] * sy + fwd[0],
      right[1] * sx + upv[1] * sy + fwd[1],
      right[2] * sx + upv[2] * sy + fwd[2],
    ]);
    const i = (y * RW + x) * 3;
    RAY[i] = d[0];
    RAY[i + 1] = d[1];
    RAY[i + 2] = d[2];
    const c = skyColor(d);
    COLOR[i] = c[0];
    COLOR[i + 1] = c[1];
    COLOR[i + 2] = c[2];
  }
}
DEPTH.fill(0);

const sunI = 0.95 * (1 - night * 0.92) * (1 - ruin * 0.18);
const SHADOWVIEW = !!process.env.SHADOWVIEW;
const skyI = 0.26;

function rasterTri(pts: number[], ds: number[], cc: V3, nn: V3, alpha: number, emissive: boolean, bucket = '') {
  const x0 = pts[0];
  const y0 = pts[1];
  const x1 = pts[2];
  const y1 = pts[3];
  const x2 = pts[4];
  const y2 = pts[5];
  const minX = Math.max(0, Math.floor(Math.min(x0, x1, x2)));
  const maxX = Math.min(RW - 1, Math.ceil(Math.max(x0, x1, x2)));
  const minY = Math.max(0, Math.floor(Math.min(y0, y1, y2)));
  const maxY = Math.min(RH - 1, Math.ceil(Math.max(y0, y1, y2)));
  if (minX > maxX || minY > maxY) return;
  const area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
  if (Math.abs(area) < 1e-9) return;
  const inv = 1 / area;
  const ndl = Math.max(0, dot(nn, SUN));
  const skyl = skyI * (0.52 + 0.48 * (nn[1] * 0.5 + 0.5));
  const bnc = 0.05 * Math.max(0, -nn[1]);
  for (let y = minY; y <= maxY; y++) {
    const py = y + 0.5;
    for (let x = minX; x <= maxX; x++) {
      const px = x + 0.5;
      const w0 = ((x1 - px) * (y2 - py) - (x2 - px) * (y1 - py)) * inv;
      const w1 = ((x2 - px) * (y0 - py) - (x0 - px) * (y2 - py)) * inv;
      const w2 = 1 - w0 - w1;
      if (w0 < 0 || w1 < 0 || w2 < 0) continue;
      const iw = w0 * ds[0] + w1 * ds[1] + w2 * ds[2];
      const idx = y * RW + x;
      if (iw <= DEPTH[idx]) continue;
      DEPTH[idx] = iw;
      const z = 1 / iw;

      let r: number;
      let gg: number;
      let b: number;
      let vis = 0;
      if (!emissive && ndl > 0) {
        const i3 = idx * 3;
        const dd = RAY[i3] * fwd[0] + RAY[i3 + 1] * fwd[1] + RAY[i3 + 2] * fwd[2];
        const s = z / Math.max(1e-4, dd);
        const p: V3 = [eye[0] + RAY[i3] * s, eye[1] + RAY[i3 + 1] * s, eye[2] + RAY[i3 + 2] * s];
        vis = occluded(p) ? 0 : 1;
      }
      if (SHADOWVIEW && !emissive) {
        r = vis ? 1 : 0.05;
        gg = vis ? 0.9 : 0.02;
        b = vis ? 0.8 : 0.1;
      } else if (emissive) {
        r = cc[0];
        gg = cc[1];
        b = cc[2];
      } else {
        const lit = process.env.FLAT ? 1 : skyl + bnc + ndl * sunI * (0.08 + 0.92 * vis);
        // ruin grime: soot streaks keyed off height
        const soot = ruin * (0.42 + 0.3 * Math.sin(cc[0] * 31 + z * 0.05));
        r = cc[0] * lit * (1 - soot);
        gg = cc[1] * lit * (1 - soot * 0.92);
        b = cc[2] * lit * (1 - soot * 0.85);
      }
      // aerial perspective
      const f = 1 - Math.exp(-z * (0.00055 + ruin * 0.0004));
      r += (FOG[0] - r) * f;
      gg += (FOG[1] - gg) * f;
      b += (FOG[2] - b) * f;

      const i3c = idx * 3;
      let a2 = alpha;
      if (alpha < 1 && bucket === 'net') {
        const w = ((x >> 1) + (y >> 1)) & 1;
        a2 = w ? 0.34 : 0.03;
      }
      if (a2 >= 1) {
        COLOR[i3c] = r;
        COLOR[i3c + 1] = gg;
        COLOR[i3c + 2] = b;
      } else {
        COLOR[i3c] += (r - COLOR[i3c]) * a2;
        COLOR[i3c + 1] += (gg - COLOR[i3c + 1]) * a2;
        COLOR[i3c + 2] += (b - COLOR[i3c + 2]) * a2;
      }
    }
  }
}

const sxs: number[] = [];
const dsArr: number[] = [];
let triCount = 0;

function drawBucket(bucket: string, geo: BufferGeometry, alpha: number) {
  const nrm = geo.getAttribute('normal').array as Float32Array;
  const col = geo.getAttribute('color').array as Float32Array;
  const emissive = bucket === 'light';
  eachTriangle(bucket, geo, (view, i0) => {
    triCount++;
    // near-plane clip
    const poly: number[] = [];
    for (let k = 0; k < 3; k++) {
      const ax = view[k * 3];
      const ay = view[k * 3 + 1];
      const az = view[k * 3 + 2];
      const bx = view[((k + 1) % 3) * 3];
      const by = view[((k + 1) % 3) * 3 + 1];
      const bz = view[((k + 1) % 3) * 3 + 2];
      const ain = az >= NEAR;
      const bin = bz >= NEAR;
      if (ain) poly.push(ax, ay, az);
      if (ain !== bin) {
        const tt = (NEAR - az) / (bz - az);
        poly.push(ax + (bx - ax) * tt, ay + (by - ay) * tt, NEAR);
      }
    }
    const nv = poly.length / 3;
    if (nv < 3) return;
    const nn = norm([nrm[i0 * 3], nrm[i0 * 3 + 1], nrm[i0 * 3 + 2]]);
    const TINT: Record<string, V3> = { ground: [0.6, 0.6, 0.55], asphalt: [0.1, 0.1, 0.12], concrete: [0.8, 0.8, 0.8], clad: [0.9, 0.2, 0.2], glass: [0.2, 0.5, 0.9], steel: [0.2, 0.9, 0.3], timber: [0.9, 0.7, 0.2], net: [0.7, 0.3, 0.9], crane: [0.95, 0.95, 0.2], site: [0.2, 0.9, 0.9], rubble: [0.5, 0.3, 0.2], light: [1, 1, 1] };
    const cc: V3 = process.env.TINT ? TINT[bucket] : [col[i0 * 3], col[i0 * 3 + 1], col[i0 * 3 + 2]];
    for (let k = 1; k + 1 < nv; k++) {
      sxs.length = 0;
      dsArr.length = 0;
      const tri = [poly[0], poly[1], poly[2], poly[k * 3], poly[k * 3 + 1], poly[k * 3 + 2], poly[(k + 1) * 3], poly[(k + 1) * 3 + 1], poly[(k + 1) * 3 + 2]];
      for (let q = 0; q < 3; q++) {
        const iw = 1 / tri[q * 3 + 2];
        sxs.push((((tri[q * 3] * iw * focal) / aspect) * 0.5 + 0.5) * RW, (0.5 - tri[q * 3 + 1] * iw * focal * 0.5) * RH);
        dsArr.push(iw);
      }
      rasterTri(sxs, dsArr, cc, nn, alpha, emissive, bucket);
    }
  });
}

const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null;
for (const b of ORDER) {
  if (ONLY && !ONLY.includes(b)) continue;
  const geo = geos.get(b as never);
  if (geo) drawBucket(b, geo, 1);
}
for (const b of ORDER2) {
  if (ONLY && !ONLY.includes(b)) continue;
  const geo = geos.get(b as never);
  if (geo) drawBucket(b, geo, ALPHA[b] ?? 1);
}

if (process.env.DEBUG) {
  let mx = 0;
  let nz = 0;
  for (let i = 0; i < RW * RH; i++) {
    mx = Math.max(mx, COLOR[i * 3], COLOR[i * 3 + 1], COLOR[i * 3 + 2]);
    if (DEPTH[i] > 0) nz++;
  }
  console.log('maxColor', mx.toFixed(3), 'covered', ((nz / (RW * RH)) * 100).toFixed(1) + '%');
  for (const [px, py] of [[RW / 2, RH / 2], [RW * 0.5, RH * 0.75], [RW * 0.2, RH * 0.85]]) {
    const i = ((py | 0) * RW + (px | 0)) * 3;
    const d = DEPTH[(py | 0) * RW + (px | 0)];
    console.log('px', px | 0, py | 0, 'col', COLOR[i].toFixed(3), COLOR[i + 1].toFixed(3), COLOR[i + 2].toFixed(3), 'iw', d.toFixed(4), 'z', d > 0 ? (1 / d).toFixed(1) : 'inf');
  }
}

// ---------------------------------------------------------------- resolve
const aces = (x: number) => {
  const a = 2.51;
  const b = 0.03;
  const c = 2.43;
  const d = 0.59;
  const e = 0.14;
  return Math.max(0, Math.min(1, (x * (a * x + b)) / (x * (c * x + d) + e)));
};
const srgb = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055);

const outBuf = Buffer.alloc(W * H * 3);
for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) {
    let r = 0;
    let gg = 0;
    let b = 0;
    for (let sy = 0; sy < SS; sy++) {
      for (let sx2 = 0; sx2 < SS; sx2++) {
        const i = ((y * SS + sy) * RW + x * SS + sx2) * 3;
        r += COLOR[i];
        gg += COLOR[i + 1];
        b += COLOR[i + 2];
      }
    }
    const inv = 1 / (SS * SS);
    const k = (y * W + x) * 3;
    outBuf[k] = Math.round(srgb(aces(r * inv * 1.0)) * 255);
    outBuf[k + 1] = Math.round(srgb(aces(gg * inv * 1.0)) * 255);
    outBuf[k + 2] = Math.round(srgb(aces(b * inv * 1.0)) * 255);
  }
}

// ---------------------------------------------------------------- png
const crcTable = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();
const crc32 = (buf: Buffer) => {
  let c = -1;
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
};
const chunk = (type: string, data: Buffer) => {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
};
const raw = Buffer.alloc((W * 3 + 1) * H);
for (let y = 0; y < H; y++) {
  raw[y * (W * 3 + 1)] = 0;
  outBuf.copy(raw, y * (W * 3 + 1) + 1, y * W * 3, (y + 1) * W * 3);
}
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(W, 0);
ihdr.writeUInt32BE(H, 4);
ihdr[8] = 8;
ihdr[9] = 2;
writeFileSync(
  out,
  Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 6 })),
    chunk('IEND', Buffer.alloc(0)),
  ]),
);
console.log(`${out}  ${W}x${H}  mode=${mode} preset=${preset} tris=${triCount} progress=${progress} ruin=${ruin}`);
