import { Geo } from '../core/geo';

/**
 * Facade system. Each volume of the tower gets its own elevation family, all of
 * them generated from the same frame so the corners are handled in one place:
 *
 *   1. every elevation's field stops a fixed distance short of the volume
 *      corner, never reaching it;
 *   2. one solid corner pier per corner covers that gap, sitting proud of both
 *      facade planes, so the two elevations meet in a mitre with no notch, no
 *      coplanar overlap and no hole;
 *   3. a coping band closes the top of every volume at a setback.
 *
 * Facade families (all built from flat quads so the detail is cheap):
 *   brickTeal  dark brick, punched windows, teal anodised reveal frames
 *   copperFin  bronze curtain wall behind vertical copper fins
 *   facetPier  white faceted piers, deep angled reveals, chevron floor bands
 */

export interface Vol {
  w: number;
  d: number;
  floors: number;
}

export interface TowerCtx {
  volumes: Vol[];
  floors: number;
  lobbyH: number;
  floorH: number;
  levelY(i: number): number;
  cutFacade(i: number): number;
  cutStruct(i: number): number;
  damageAt(i: number): number;
}

type Bucket = Parameters<Geo['box']>[0];

interface Face {
  axis: 'x' | 'z';
  sign: 1 | -1;
  /** half extent of the facade plane on the normal axis */
  half: number;
  /** length of the elevation */
  len: number;
}

const C = {
  brick: 0x4c453e,
  brickAlt: 0x433c36,
  brickDark: 0x38322d,
  teal: 0x2f97ab,
  tealDark: 0x1d7383,
  copper: 0x9d6f4e,
  copperDark: 0x74523a,
  bronze: 0x53402f,
  bronzeDark: 0x32261c,
  white: 0xe7e5de,
  whiteShade: 0xd5d3ca,
  stone: 0xcbc4b5,
  dark: 0x1e2226,
  glass: 0x76949f,
  glassDark: 0x2b3a42,
};

function facesOf(v: Vol): Face[] {
  return [
    { axis: 'z', sign: 1, half: v.d / 2, len: v.w },
    { axis: 'z', sign: -1, half: v.d / 2, len: v.w },
    { axis: 'x', sign: 1, half: v.w / 2, len: v.d },
    { axis: 'x', sign: -1, half: v.w / 2, len: v.d },
  ];
}

/** point on an elevation: `s` along it, `d` out from the facade plane */
const at = (f: Face, s: number, d: number): [number, number] =>
  f.axis === 'z' ? [s, f.sign * (f.half + d)] : [f.sign * (f.half + d), s];

const facingOut = (f: Face): 'px' | 'nx' | 'pz' | 'nz' =>
  f.axis === 'z' ? (f.sign > 0 ? 'pz' : 'nz') : f.sign > 0 ? 'px' : 'nx';

/** normal of a return (side of a reveal) pointing along the elevation */
const facingAlong = (f: Face, dir: 1 | -1): 'px' | 'nx' | 'pz' | 'nz' =>
  f.axis === 'z' ? (dir > 0 ? 'px' : 'nx') : dir > 0 ? 'pz' : 'nz';

type Opt = { cut: number; fall?: number };

/** per-element scatter so a facade comes off in patches, not whole storeys */
const rj = (f: number | undefined) => (f === undefined ? undefined : f * (0.35 + Math.random() * 1.5));

/**
 * Quad on the facade plane: `s0..s1` along the elevation, `y0..y1` up,
 * `d` out from the plane.
 */
function fq(
  g: Geo,
  b: Bucket,
  f: Face,
  s0: number,
  s1: number,
  y0: number,
  y1: number,
  d: number,
  color: number,
  o: Opt,
) {
  const [x, z] = at(f, (s0 + s1) / 2, d);
  g.panel(b, x, (y0 + y1) / 2, z, Math.abs(s1 - s0), y1 - y0, facingOut(f), {
    cut: o.cut,
    color,
    fall: rj(o.fall),
  });
}

/** Quad perpendicular to the elevation (the return inside a reveal). */
function rq(
  g: Geo,
  b: Bucket,
  f: Face,
  s: number,
  y0: number,
  y1: number,
  d0: number,
  d1: number,
  dir: 1 | -1,
  color: number,
  o: Opt,
) {
  const [xa, za] = at(f, s, d0);
  const [xb, zb] = at(f, s, d1);
  g.panel(b, (xa + xb) / 2, (y0 + y1) / 2, (za + zb) / 2, Math.abs(d1 - d0), y1 - y0, facingAlong(f, dir), {
    cut: o.cut,
    color,
    fall: rj(o.fall),
  });
}

/** Horizontal quad (soffit / head / coping) between two depths. */
function hq(
  g: Geo,
  b: Bucket,
  f: Face,
  s0: number,
  s1: number,
  y: number,
  d0: number,
  d1: number,
  up: boolean,
  color: number,
  o: Opt,
) {
  const [cx, cz] = at(f, (s0 + s1) / 2, (d0 + d1) / 2);
  const hs = (s1 - s0) / 2;
  const hd = ((d1 - d0) / 2) * (up ? 1 : -1);
  const u: [number, number, number] = f.axis === 'z' ? [hs, 0, 0] : [0, 0, hs];
  const v: [number, number, number] = f.axis === 'z' ? [0, 0, hd * f.sign] : [hd * f.sign, 0, 0];
  g.plate3(b, [cx, y, cz], u, v, 0.02, { cut: o.cut, color, fall: rj(o.fall) });
}

/** A punched opening: four returns, a dark backdrop and the glazing. */
function opening(
  g: Geo,
  f: Face,
  s0: number,
  s1: number,
  y0: number,
  y1: number,
  dFace: number,
  dGlass: number,
  o: Opt,
) {
  rq(g, 'clad', f, s0, y0, y1, dFace, dGlass, 1, C.dark, o);
  rq(g, 'clad', f, s1, y0, y1, dFace, dGlass, -1, C.dark, o);
  hq(g, 'clad', f, s0, s1, y1, dFace, dGlass, false, C.dark, o);
  hq(g, 'clad', f, s0, s1, y0, dFace, dGlass, true, C.stone, o);
  fq(g, 'clad', f, s0, s1, y0, y1, dGlass + 0.02, C.glassDark, o);
  fq(g, 'glass', f, s0 + 0.04, s1 - 0.04, y0 + 0.04, y1 - 0.04, dGlass + 0.04, C.glass, o);
}

/**
 * One corner pier per corner of every volume: a solid shaft proud of both
 * elevations that closes the corner. The elevation fields stop at its inner
 * faces, so nothing pokes into it and nothing is left open.
 */
const PIER = 0.46;
/** where an elevation field stops: exactly on the corner pier's inner face */
const FIELD = 0.5;

function cornerPier(g: Geo, v: Vol, y0: number, y1: number, protrude: number, color: number, o: Opt, reveal: number) {
  for (const sx of [-1, 1] as const) {
    for (const sz of [-1, 1] as const) {
      const cx = sx * (v.w / 2 + protrude - PIER);
      const cz = sz * (v.d / 2 + protrude - PIER);
      g.box('clad', cx, y0, cz, PIER * 2, y1 - y0, PIER * 2, 0, {
        cut: o.cut,
        color,
        pivot: 'bottom',
        fall: o.fall,
      });
      // shadow reveal on the two outward faces of the pier
      const [px, pz] = at({ axis: 'z', sign: sz, half: v.d / 2, len: v.w }, 0, protrude);
      fq(g, 'clad', { axis: 'z', sign: sz, half: v.d / 2, len: v.w }, cx - sx * (PIER - 0.08), cx - sx * 0.02, y0, y1, protrude, reveal, o);
      fq(g, 'clad', { axis: 'x', sign: sx, half: v.w / 2, len: v.d }, cz - sz * (PIER - 0.08), cz - sz * 0.02, y0, y1, protrude, reveal, o);
      void px;
      void pz;
    }
  }
}

// ---------------------------------------------------------------------------
// 1. dark brick with teal reveal frames
// ---------------------------------------------------------------------------
function brickFacade(g: Geo, v: Vol, t: TowerCtx, floor: number) {
  const y0 = t.levelY(floor);
  const y1 = y0 + t.floorH;
  const cut = t.cutFacade(floor);
  const fall = 0.34 + Math.random() * 1.05;
  const sill = y0 + 0.95;
  const head = y0 + 3.32;
  const dFace = 0.02;
  for (const f of facesOf(v)) {
    const s0 = -(f.len / 2 - FIELD);
    const s1 = f.len / 2 - FIELD;
    const n = Math.max(2, Math.round((s1 - s0) / 3.6));
    const bw = (s1 - s0) / n;
    const o = { cut, fall };
    // walls
    fq(g, 'clad', f, s0, s1, y0, sill, dFace, floor % 3 === 0 ? C.brickAlt : C.brick, o);
    fq(g, 'clad', f, s0, s1, head, y1, dFace, C.brick, o);
    // floor joint
    fq(g, 'clad', f, s0, s1, y1 - 0.05, y1, dFace + 0.01, C.brickDark, o);
    for (let k = 0; k < n; k++) {
      const a = s0 + k * bw;
      const b = a + bw;
      const w0 = a + bw * 0.24;
      const w1 = b - bw * 0.24;
      // brick pier between the openings
      if (k > 0) fq(g, 'clad', f, a, w0, sill, head, dFace, C.brick, o);
      // teal anodised reveal frame, proud of the brick
      const fr = 0.13;
      const dp = dFace + 0.05;
      fq(g, 'clad', f, w0 - 0.02, w0 + fr, sill - 0.02, head + 0.02, dp, C.teal, o);
      fq(g, 'clad', f, w1 - fr, w1 + 0.02, sill - 0.02, head + 0.02, dp, C.teal, o);
      fq(g, 'clad', f, w0, w1, head - fr + 0.02, head + 0.02, dp, C.teal, o);
      fq(g, 'clad', f, w0, w1, sill - 0.02, sill + fr - 0.02, dp, C.tealDark, o);
      opening(g, f, w0 + fr, w1 - fr, sill + fr - 0.02, head - fr + 0.02, dp, dp + 0.22, o);
      // projecting stone sill
      hq(g, 'clad', f, w0 - 0.04, w1 + 0.04, sill - 0.03, dp, dp + 0.16, true, C.stone, o);
    }
  }
}

// ---------------------------------------------------------------------------
// 2. bronze curtain wall behind vertical copper fins
// ---------------------------------------------------------------------------
function copperFacade(g: Geo, v: Vol, t: TowerCtx, floor: number) {
  const y0 = t.levelY(floor);
  const y1 = y0 + t.floorH;
  const cut = t.cutFacade(floor);
  const fall = 0.34 + Math.random() * 1.05;
  const o = { cut, fall };
  const glassY0 = y0 + 0.72;
  const glassY1 = y0 + 3.58;
  const dG = 0.1;
  for (const f of facesOf(v)) {
    const s0 = -(f.len / 2 - FIELD);
    const s1 = f.len / 2 - FIELD;
    const n = Math.max(2, Math.round((s1 - s0) / 3.2));
    const bw = (s1 - s0) / n;
    // spandrel and head in dark bronze
    fq(g, 'clad', f, s0, s1, y0, glassY0, dG - 0.02, C.bronzeDark, o);
    fq(g, 'clad', f, s0, s1, glassY1, y1, dG - 0.02, C.bronze, o);
    // glazing, bay by bay
    for (let k = 0; k < n; k++) {
      const a = s0 + k * bw;
      const b = a + bw;
      fq(g, 'clad', f, a, b, glassY0, glassY1, dG, C.glassDark, o);
      fq(g, 'glass', f, a + 0.02, b - 0.02, glassY0 + 0.02, glassY1 - 0.02, dG + 0.02, C.glass, o);
      // mullion
      fq(g, 'clad', f, a - 0.05, a + 0.05, glassY0, glassY1, dG + 0.06, C.bronzeDark, o);
    }
    // copper fins
    const pitch = 1.25;
    const fins = Math.max(2, Math.round((s1 - s0) / pitch));
    for (let k = 0; k <= fins; k++) {
      const s = s0 + (k / fins) * (s1 - s0);
      const heavy = k % 5 === 0;
      const w = heavy ? 0.16 : 0.055;
      const dp = heavy ? 0.46 : 0.33;
      const d0 = dG + 0.08;
      const yTop = y1 - 0.02;
      const yBot = y0 + 0.03;
      // fin: two side quads + a front quad, so it reads as a ribbed blade
      rq(g, 'clad', f, s - w / 2, yBot, yTop, d0, d0 + dp, 1, C.copperDark, o);
      rq(g, 'clad', f, s + w / 2, yBot, yTop, d0, d0 + dp, -1, C.copper, o);
      fq(g, 'clad', f, s - w / 2, s + w / 2, yBot, yTop, d0 + dp, C.copperDark, o);
      hq(g, 'clad', f, s - w / 2, s + w / 2, yTop, d0, d0 + dp, false, C.copperDark, o);
    }
    // horizontal shadow band under each slab
    hq(g, 'clad', f, s0, s1, y0 + 0.04, dG, dG + 0.34, true, C.bronzeDark, o);
  }
}

// ---------------------------------------------------------------------------
// 3. white faceted piers with deep angled reveals
// ---------------------------------------------------------------------------
function facetFacade(g: Geo, v: Vol, t: TowerCtx, floor: number) {
  const y0 = t.levelY(floor);
  const y1 = y0 + t.floorH;
  const cut = t.cutFacade(floor);
  const fall = 0.34 + Math.random() * 1.05;
  const o = { cut, fall };
  const sill = y0 + 0.78;
  const head = y0 + 3.42;
  const dGlass = 0.06;
  for (const f of facesOf(v)) {
    const s0 = -(f.len / 2 - FIELD);
    const s1 = f.len / 2 - FIELD;
    const n = Math.max(2, Math.round((s1 - s0) / 3.3));
    const bw = (s1 - s0) / n;
    // apron under the windows and the head band
    fq(g, 'clad', f, s0, s1, y0, sill, 0.14, C.whiteShade, o);
    fq(g, 'clad', f, s0, s1, head, y1, 0.1, C.white, o);
    for (let k = 0; k <= n; k++) {
      const s = s0 + k * bw;
      const a = Math.max(s0, s - 0.3);
      const b = Math.min(s1, s + 0.3);
      // faceted pier: front face plus two raking side faces
      const dp = 0.46;
      fq(g, 'clad', f, a + 0.1, b - 0.1, y0, y1, dp, C.white, o);
      rq(g, 'clad', f, a, y0, y1, 0.16, dp, 1, C.whiteShade, o);
      rq(g, 'clad', f, b, y0, y1, 0.16, dp, -1, C.whiteShade, o);
      // the raking return into the wall
      rq(g, 'clad', f, a + 0.1, y0, y1, dp, dp + 0.02, 1, C.whiteShade, o);
      rq(g, 'clad', f, b - 0.1, y0, y1, dp, dp + 0.02, -1, C.whiteShade, o);
      // pier shade at the very top and bottom
      hq(g, 'clad', f, a, b, y1 - 0.02, 0.16, dp, false, C.whiteShade, o);
    }
    for (let k = 0; k < n; k++) {
      const a = s0 + k * bw + 0.32;
      const b = s0 + (k + 1) * bw - 0.32;
      opening(g, f, a, b, sill, head, 0.16, dGlass + 0.12, o);
      // chevron: a raking band that steps out from the pier to mid-bay under
      // every slab, which is what reads as the diamond pattern in elevation
      const mid = (a + b) / 2;
      const halfSpan = (b - a) / 2;
      const yBand = y1 - 0.3;
      for (const side of [-1, 1] as const) {
        const sIn = mid;
        const sOut = mid + side * halfSpan;
        const [cx, cz] = at(f, (sIn + sOut) / 2, 0.24);
        const u: [number, number, number] = f.axis === 'z' ? [(sOut - sIn) / 2, 0, 0] : [0, 0, (sOut - sIn) / 2];
        const v: [number, number, number] = f.axis === 'z' ? [0, 0, 0.16 * f.sign] : [0.16 * f.sign, 0, 0];
        g.plate3('clad', [cx, yBand, cz], u, v, 0.03, {
          cut,
          color: side > 0 ? C.white : C.whiteShade,
          fall: rj(fall),
        });
        // the dark slot that the band shades
        fq(g, 'clad', f, Math.min(sIn, sOut), Math.max(sIn, sOut), yBand - 0.22, yBand - 0.04, 0.2, C.dark, o);
      }
    }
  }
}

// ---------------------------------------------------------------------------
// ground floor: stone piers and shopfront glazing
// ---------------------------------------------------------------------------
function lobbyFacade(g: Geo, v: Vol, t: TowerCtx) {
  const cut = t.cutFacade(0);
  const o = { cut, fall: 0.5 };
  const y0 = 0;
  const y1 = t.lobbyH;
  const dG = 0.04;
  for (const f of facesOf(v)) {
    const s0 = -(f.len / 2 - FIELD);
    const s1 = f.len / 2 - FIELD;
    const n = Math.max(2, Math.round((s1 - s0) / 6.2));
    const bw = (s1 - s0) / n;
    // stone base, glazing above, dark head band
    fq(g, 'clad', f, s0, s1, y1 - 1.1, y1, dG, C.dark, o);
    for (let k = 0; k <= n; k++) {
      const s = s0 + k * bw;
      fq(g, 'clad', f, s - 0.36, s + 0.36, y0, y1 - 1.05, 0.42, C.stone, o);
      rq(g, 'clad', f, s - 0.36, y0, y1 - 1.05, dG, 0.42, 1, C.stone, o);
      rq(g, 'clad', f, s + 0.36, y0, y1 - 1.05, dG, 0.42, -1, C.stone, o);
    }
    for (let k = 0; k < n; k++) {
      const a = s0 + k * bw + 0.4;
      const b = s0 + (k + 1) * bw - 0.4;
      fq(g, 'clad', f, a, b, y0, y0 + 0.42, dG, C.stone, o);
      fq(g, 'clad', f, a, b, y0 + 0.42, y1 - 1.05, dG, C.glassDark, o);
      fq(g, 'glass', f, a + 0.03, b - 0.03, y0 + 0.45, y1 - 1.08, dG + 0.02, C.glass, o);
      const m = Math.round((b - a) / 1.9);
      for (let j = 1; j < m; j++) {
        const s = a + ((b - a) / m) * j;
        fq(g, 'clad', f, s - 0.04, s + 0.04, y0 + 0.42, y1 - 1.05, dG + 0.05, C.dark, o);
      }
      // door in the middle bay
      if (k === Math.floor(n / 2)) {
        fq(g, 'clad', f, a + (b - a) / 2 - 0.05, a + (b - a) / 2 + 0.05, y0 + 0.1, y1 - 1.05, dG + 0.06, C.stone, o);
        fq(g, 'clad', f, a - 0.05, b + 0.05, y1 - 1.2, y1 - 1.05, dG + 0.08, C.dark, o);
      }
    }
  }
}

/** coping band closing the top of a volume at a setback */
function coping(g: Geo, v: Vol, y: number, t: TowerCtx, depth: number, color: number) {
  const cut = t.cutFacade(t.floors - 1);
  const o = { cut, fall: 2 };
  const h = 0.62;
  for (const f of facesOf(v)) {
    const s0 = -(f.len / 2 - FIELD);
    const s1 = f.len / 2 - FIELD;
    // three faces of a solid band: front, top, underside
    fq(g, 'clad', f, s0, s1, y, y + h, depth, color, o);
    hq(g, 'clad', f, s0, s1, y + h, -0.1, depth, true, color, o);
    hq(g, 'clad', f, s0, s1, y, -0.1, depth, false, color, o);
  }
  for (const sx of [-1, 1] as const) {
    for (const sz of [-1, 1] as const) {
      const cx = sx * (v.w / 2 + depth - PIER);
      const cz = sz * (v.d / 2 + depth - PIER);
      g.box('clad', cx, y, cz, PIER * 2, h, PIER * 2, 0, { cut, color, pivot: 'bottom', fall: 2 });
    }
  }
}

export function buildFacades(g: Geo, t: TowerCtx) {
  const v0 = t.volumes[0];
  const v1 = t.volumes[1];
  const v2 = t.volumes[2];
  let floor = 0;

  lobbyFacade(g, v0, t);
  cornerPier(g, v0, 0, t.lobbyH, 0.42, C.stone, { cut: t.cutFacade(0), fall: 0.6 }, C.brickDark);
  floor = 1;

  // podium: dark brick with teal reveals
  for (let i = 1; i < v0.floors; i++, floor++) brickFacade(g, v0, t, floor);
  for (let i = 1; i < v0.floors; i++) {
    cornerPier(g, v0, t.levelY(i), t.levelY(i) + t.floorH, 0.42, C.brick, { cut: t.cutFacade(i), fall: 0.34 + Math.random() * 1.05 }, C.tealDark);
  }
  coping(g, v0, t.levelY(v0.floors) - 0.62, t, 0.34, C.stone);

  // middle volume: bronze curtain wall behind copper fins
  for (let i = 0; i < v1.floors; i++, floor++) copperFacade(g, v1, t, floor);
  for (let i = 0; i < v1.floors; i++) {
    const fi = v0.floors + i;
    cornerPier(g, v1, t.levelY(fi), t.levelY(fi) + t.floorH, 0.5, C.copper, { cut: t.cutFacade(fi), fall: 0.34 + Math.random() * 1.05 }, C.copperDark);
  }
  coping(g, v1, t.levelY(v0.floors + v1.floors) - 0.62, t, 0.4, C.bronzeDark);

  // top volume: white faceted piers
  for (let i = 0; i < v2.floors; i++, floor++) facetFacade(g, v2, t, floor);
  for (let i = 0; i < v2.floors; i++) {
    const fi = v0.floors + v1.floors + i;
    cornerPier(g, v2, t.levelY(fi), t.levelY(fi) + t.floorH, 0.48, C.white, { cut: t.cutFacade(fi), fall: 0.34 + Math.random() * 1.05 }, C.whiteShade);
  }
}
