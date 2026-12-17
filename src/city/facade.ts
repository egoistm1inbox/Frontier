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
  // photo 1: charcoal brick with turquoise and pale-blue reveals
  brick: 0x3d4145,
  brickAlt: 0x373b3f,
  brickDark: 0x2c3033,
  cyan: 0x2fc9d8,
  paleBlue: 0x9db6c6,
  blackMetal: 0x23272a,
  // photo 2: rose-copper ribbed panels in a charcoal frame
  copper: 0xac6f61,
  copperDark: 0x824f44,
  copperRib: 0x7a463c,
  bronze: 0x3a3d40,
  bronzeDark: 0x2a2d30,
  // photo 3: white faceted piers, perforated dark reveals
  white: 0xe9e7e0,
  whiteShade: 0xd3d2c9,
  stone: 0xcbc4b5,
  dark: 0x2c3134,
  perf: 0x3a4147,
  glass: 0x6f8d9a,
  glassDeep: 0x455f6b,
  glassDark: 0x28343b,
  mural: [0x6b5fa8, 0x2fa8a0, 0xe0dcd2, 0xc2568f, 0x2b2f45, 0x8ec7bd],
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
// 1. photo 1 — charcoal brick, turquoise / pale-blue reveals, black brows,
//    two-pane windows with a centre mullion
// ---------------------------------------------------------------------------
function brickFacade(g: Geo, v: Vol, t: TowerCtx, floor: number) {
  const y0 = t.levelY(floor);
  const y1 = y0 + t.floorH;
  const cut = t.cutFacade(floor);
  const fall = 0.34 + Math.random() * 1.05;
  const sill = y0 + 0.86;
  const head = y0 + 3.3;
  const dWall = 0.02;
  for (const f of facesOf(v)) {
    const s0 = -(f.len / 2 - FIELD);
    const s1 = f.len / 2 - FIELD;
    const o = { cut, fall };
    const n = Math.max(2, Math.round((s1 - s0) / 3.45));
    const cell = (s1 - s0) / n;
    const winW = Math.min(1.75, cell * 0.5);
    // brick field: continuous wall behind everything, in two tones
    fq(g, 'clad', f, s0, s1, y0, head, dWall, floor % 4 === 0 ? C.brickAlt : C.brick, o);
    fq(g, 'clad', f, s0, s1, head, y1, dWall, C.brickAlt, o);
    for (let k = 0; k < n; k++) {
      const c = s0 + (k + 0.5) * cell;
      const a = c - winW / 2;
      const b = c + winW / 2;
      // black projecting brow and sill shelf
      const brow = 0.24;
      fq(g, 'clad', f, a - 0.14, b + 0.14, head, head + brow, 0.2, C.blackMetal, o);
      hq(g, 'clad', f, a - 0.14, b + 0.14, head, 0.02, 0.2, false, C.blackMetal, o);
      hq(g, 'clad', f, a - 0.14, b + 0.14, head + brow, 0.02, 0.2, true, C.blackMetal, o);
      fq(g, 'clad', f, a - 0.12, b + 0.12, sill - 0.14, sill, 0.16, C.blackMetal, o);
      hq(g, 'clad', f, a - 0.12, b + 0.12, sill, 0.02, 0.16, true, C.blackMetal, o);
      // reveal: turquoise one side, pale blue the other, alternating bay to bay
      const rev = 0.3;
      const rIn = dWall + 0.16;
      const left = k % 2 === 0 ? C.cyan : C.paleBlue;
      const right = k % 2 === 0 ? C.paleBlue : C.cyan;
      rq(g, 'clad', f, a, sill, head, dWall, rIn, 1, left, o);
      rq(g, 'clad', f, a + rev, sill, head, dWall, dWall + 0.02, 1, left, o);
      rq(g, 'clad', f, b, sill, head, dWall, rIn, -1, right, o);
      rq(g, 'clad', f, b - rev, sill, head, dWall, dWall + 0.02, -1, right, o);
      // window: dark surround, two panes with a centre mullion
      const gd = rIn + 0.06;
      fq(g, 'clad', f, a + rev, b - rev, sill, head, gd, C.blackMetal, o);
      fq(g, 'glass', f, a + rev + 0.04, c - 0.05, sill + 0.04, head - 0.04, gd + 0.03, C.glass, o);
      fq(g, 'glass', f, c + 0.05, b - rev - 0.04, sill + 0.04, head - 0.04, gd + 0.03, C.glass, o);
      fq(g, 'clad', f, c - 0.055, c + 0.055, sill, head, gd + 0.05, C.dark, o);
      // brick course shadow at the floor line
      fq(g, 'clad', f, s0, s1, y1 - 0.04, y1, dWall + 0.01, C.brickDark, o);
    }
  }
}

// ---------------------------------------------------------------------------
// 2. photo 2 — rose-copper ribbed panels between wide two-pane windows, all in
//    a charcoal frame with a dark band at every floor
// ---------------------------------------------------------------------------
function copperFacade(g: Geo, v: Vol, t: TowerCtx, floor: number) {
  const y0 = t.levelY(floor);
  const y1 = y0 + t.floorH;
  const cut = t.cutFacade(floor);
  const fall = 0.34 + Math.random() * 1.05;
  const o = { cut, fall };
  const band = 0.34;
  const glassY0 = y0 + band + 0.12;
  const glassY1 = y1 - 0.18;
  const dG = 0.1;
  for (const f of facesOf(v)) {
    const s0 = -(f.len / 2 - FIELD);
    const s1 = f.len / 2 - FIELD;
    const n = Math.max(2, Math.round((s1 - s0) / 3.3));
    const cell = (s1 - s0) / n;
    const copW = Math.min(0.92, cell * 0.3);
    // dark base band and head transom running the full elevation
    fq(g, 'clad', f, s0, s1, y0, glassY0, dG - 0.03, C.bronzeDark, o);
    fq(g, 'clad', f, s0, s1, glassY1, y1, dG - 0.03, C.bronze, o);
    for (let k = 0; k < n; k++) {
      const a = s0 + k * cell;
      // copper ribbed panel on the left of every cell
      const cp0 = a + 0.02;
      const cp1 = a + copW;
      fq(g, 'clad', f, cp0, cp1, glassY0, glassY1, 0.16, C.copper, o);
      rq(g, 'clad', f, cp0, glassY0, glassY1, dG - 0.02, 0.16, 1, C.copperDark, o);
      rq(g, 'clad', f, cp1, glassY0, glassY1, dG - 0.02, 0.16, -1, C.copperDark, o);
      hq(g, 'clad', f, cp0, cp1, glassY1, dG - 0.02, 0.16, false, C.copperDark, o);
      hq(g, 'clad', f, cp0, cp1, glassY0, dG - 0.02, 0.16, true, C.copperRib, o);
      // fine horizontal ribs
      for (let r = 1; r < 7; r++) {
        const ry = glassY0 + ((glassY1 - glassY0) * r) / 7;
        fq(g, 'clad', f, cp0, cp1, ry - 0.022, ry + 0.022, 0.165, C.copperRib, o);
      }
      // window: two panes in a charcoal frame
      const w0 = cp1 + 0.12;
      const w1 = a + cell - 0.02;
      fq(g, 'clad', f, w0, w1, glassY0, glassY1, dG, C.bronzeDark, o);
      const mid = (w0 + w1) / 2;
      for (const [p0, p1] of [
        [w0 + 0.05, mid - 0.05],
        [mid + 0.05, w1 - 0.05],
      ]) {
        fq(g, 'glass', f, p0, p1, glassY0 + 0.05, glassY1 - 0.05, dG + 0.02, C.glassDeep, o);
        // horizontal transom inside the glazing
        const ty = glassY0 + (glassY1 - glassY0) * 0.52;
        fq(g, 'clad', f, p0, p1, ty - 0.03, ty + 0.03, dG + 0.04, C.bronzeDark, o);
      }
      fq(g, 'clad', f, mid - 0.05, mid + 0.05, glassY0, glassY1, dG + 0.06, C.bronzeDark, o);
    }
  }
}

// ---------------------------------------------------------------------------
// 3. photo 3 — white diamond piers with perforated dark reveals and narrow
//    three-band window strips
// ---------------------------------------------------------------------------
function facetFacade(g: Geo, v: Vol, t: TowerCtx, floor: number) {
  const y0 = t.levelY(floor);
  const y1 = y0 + t.floorH;
  const cut = t.cutFacade(floor);
  const fall = 0.34 + Math.random() * 1.05;
  const o = { cut, fall };
  const yM = (y0 + y1) / 2;
  const dLow = 0.16;
  const dHigh = 0.54;
  const sill = y0 + 0.42;
  const head = y1 - 0.34;
  const dWall = 0.12;
  for (const f of facesOf(v)) {
    const s0 = -(f.len / 2 - FIELD);
    const s1 = f.len / 2 - FIELD;
    const n = Math.max(2, Math.round((s1 - s0) / 3.05));
    const cell = (s1 - s0) / n;
    // wall behind, in two tones
    fq(g, 'clad', f, s0, s1, y0, head, dWall, C.whiteShade, o);
    fq(g, 'clad', f, s0, s1, head, y1, dWall, C.white, o);
    // dark band at the floor line
    fq(g, 'clad', f, s0, s1, y0, y0 + 0.2, dWall + 0.02, C.dark, o);
    for (let k = 0; k <= n; k++) {
      const s = s0 + k * cell;
      const half = 0.36;
      const dMid = (dHigh + dLow) / 2;
      const uW: [number, number, number] = f.axis === 'z' ? [half, 0, 0] : [0, 0, half];
      // upper facet: from the mid ridge (proud) back to the floor line
      const cU = at(f, s, dMid);
      g.plate3(
        'clad',
        [cU[0], (yM + y1) / 2, cU[1]],
        uW,
        f.axis === 'z'
          ? [0, (y1 - yM) / 2, ((dLow - dHigh) / 2) * f.sign]
          : [((dLow - dHigh) / 2) * f.sign, (y1 - yM) / 2, 0],
        0.05,
        { cut, color: C.white, fall: rj(fall) },
      );
      // lower facet: from the floor line up to the mid ridge
      const cL = at(f, s, dMid);
      g.plate3(
        'clad',
        [cL[0], (y0 + yM) / 2, cL[1]],
        uW,
        f.axis === 'z'
          ? [0, (yM - y0) / 2, ((dHigh - dLow) / 2) * f.sign]
          : [((dHigh - dLow) / 2) * f.sign, (yM - y0) / 2, 0],
        0.05,
        { cut, color: C.whiteShade, fall: rj(fall) },
      );
      // side returns of the pier back to the wall
      rq(g, 'clad', f, s - half, y0, yM, dWall, dHigh, 1, C.whiteShade, o);
      rq(g, 'clad', f, s + half, y0, yM, dWall, dHigh, -1, C.white, o);
      rq(g, 'clad', f, s - half, yM, y1, dWall, dLow, 1, C.white, o);
      rq(g, 'clad', f, s + half, yM, y1, dWall, dLow, -1, C.whiteShade, o);
    }
    for (let k = 0; k < n; k++) {
      const a = s0 + k * cell + 0.36;
      const b = s0 + (k + 1) * cell - 0.36;
      // perforated dark reveal strips either side of the window strip
      const pr = 0.24;
      rq(g, 'clad', f, a, sill, head, dWall, 0.32, 1, C.perf, o);
      rq(g, 'clad', f, b, sill, head, dWall, 0.32, -1, C.perf, o);
      fq(g, 'clad', f, a + pr, b - pr, sill, head, 0.3, C.glassDark, o);
      fq(g, 'glass', f, a + pr, b - pr, sill + 0.03, head - 0.03, 0.33, C.glass, o);
      // dark slabs read through the glass as horizontal bands
      for (const t of [0.3, 0.62]) {
        const by = sill + (head - sill) * t;
        fq(g, 'clad', f, a + pr, b - pr, by - 0.13, by + 0.13, 0.34, C.dark, o);
      }
      // dark frame top and bottom of the strip
      fq(g, 'clad', f, a + pr, b - pr, sill, sill + 0.06, 0.35, C.dark, o);
      fq(g, 'clad', f, a + pr, b - pr, head - 0.06, head, 0.35, C.dark, o);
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
      // photo 1: the graffiti mural beside the shopfront
      if (f.axis === 'z' && f.sign === 1 && k === 1) {
        const mx0 = a + 0.1;
        const mx1 = b - 0.1;
        const my0 = y0 + 0.55;
        const my1 = y0 + 3.4;
        fq(g, 'clad', f, mx0, mx1, my0, my1, dG + 0.01, C.dark, o);
        const cols = 9;
        const rows = 6;
        for (let ix = 0; ix < cols; ix++) {
          for (let iy = 0; iy < rows; iy++) {
            const x0 = mx0 + ((mx1 - mx0) * ix) / cols;
            const x1 = mx0 + ((mx1 - mx0) * (ix + 1)) / cols;
            const yy0 = my0 + ((my1 - my0) * iy) / rows;
            const yy1 = my0 + ((my1 - my0) * (iy + 1)) / rows;
            const col = C.mural[(ix * 5 + iy * 3) % C.mural.length];
            fq(g, 'clad', f, x0, x1, yy0, yy1, dG + 0.03, col, o);
          }
        }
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
  cornerPier(g, v0, 0, t.lobbyH, 0.42, C.stone, { cut: t.cutFacade(0), fall: 0.6 }, C.blackMetal);
  floor = 1;

  // podium: dark brick with teal reveals
  for (let i = 1; i < v0.floors; i++, floor++) brickFacade(g, v0, t, floor);
  for (let i = 1; i < v0.floors; i++) {
    cornerPier(g, v0, t.levelY(i), t.levelY(i) + t.floorH, 0.42, C.brick, { cut: t.cutFacade(i), fall: 0.34 + Math.random() * 1.05 }, C.blackMetal);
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
