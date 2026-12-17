import { Geo } from '../core/geo';
import { HERO, cutStruct } from '../hero';

const PIPE = 0xb8b0a4;
const PIPE_D = 0xa39b8f;
const ORANGE = 0xd0601f;
const ORANGE_D = 0xb04f16;
const PUMP_RED = 0xa8342a;
const PUMP_RED_D = 0x8c2a22;

export interface PumpCfg {
  /** trailer pump position on the ground */
  pump: [number, number];
  /** placing-boom base on the roof */
  boom: [number, number, number];
  /** heading of the boom in plan, radians */
  boomYaw?: number;
  /** progress at which the roof plant exists */
  cut?: number;
}

/**
 * Concrete placing plant: trailer pump at ground, DN125 riser climbing the
 * facade (inside the scaffold below, on the bare elevation above), and an
 * articulated placing boom on the roof. This is the "piping system" of a pour.
 */
export function buildConcretePump(g: Geo, c: PumpCfg) {
  const [px, pz] = c.pump;
  const cut = 0.1;

  // ---- trailer pump: chassis, body, hopper, panel, wheels, outriggers
  g.box('steel', px, 0.85, pz, 5.6, 0.28, 2.3, 0, { cut, color: 0x4a4d50, pivot: 'bottom' });
  for (const sx of [-1, 1]) {
    for (const dz of [-1, 1]) {
      g.cyl('steel', px + sx * 1.7, 0.52, pz + dz * 1.05, 0.5, 0.34, 12, { cut, color: 0x2c2f32, caps: true });
    }
  }
  g.box('site', px - 0.4, 1.12, pz, 3.4, 1.5, 2.0, 0, { cut, color: PUMP_RED, pivot: 'bottom' });
  g.box('site', px - 0.4, 2.6, pz, 3.2, 0.16, 1.9, 0, { cut, color: PUMP_RED_D });
  g.box('steel', px + 1.9, 1.3, pz, 1.1, 0.9, 1.2, 0, { cut, color: 0x8d6a3a, pivot: 'bottom' });
  g.cyl('steel', px + 1.9, 2.2, pz, 0.34, 0.6, 10, { cut, color: 0x8d6a3a });
  g.box('steel', px - 2.0, 1.6, pz + 0.7, 0.9, 0.7, 0.4, 0, { cut, color: 0xd8d5cc, pivot: 'bottom' });
  for (const sx of [-1, 1]) {
    for (const dz of [-1, 1]) {
      g.beam('steel', [px + sx * 1.4, 0.9, pz + dz * 1.0], [px + sx * 2.9, 0.22, pz + dz * 1.0], 0.14, {
        cut,
        color: 0x5d6165,
      });
      g.box('steel', px + sx * 2.9, 0.06, pz + dz * 1.0, 0.5, 0.12, 0.5, 0, { cut, color: 0x3d4145 });
    }
  }
  // delivery hose off the hopper, dropping to the ground line
  g.beam('site', [px + 1.9, 2.5, pz], [px + 1.9, 3.4, pz - 1.6], 0.16, { cut, color: PIPE_D });
  g.beam('site', [px + 1.9, 3.4, pz - 1.6], [px + 2.2, 1.4, pz - 2.6], 0.16, { cut, color: PIPE });

  // ---- placing boom: slewing column, three box sections, pipeline alongside
  const [bx, by, bz] = c.boom;
  const cb = c.cut ?? 0.55;
  const th = c.boomYaw ?? 0.35;
  const dir: [number, number] = [Math.cos(th), Math.sin(th)];
  const at = (from: [number, number, number], len: number, dy: number): [number, number, number] => [
    from[0] + dir[0] * len,
    from[1] + dy,
    from[2] + dir[1] * len,
  ];
  g.box('site', bx, by, bz, 1.8, 1.0, 1.8, th, { cut: cb + 0.0, color: PUMP_RED, pivot: 'bottom' });
  g.box('steel', bx, by + 1.0, bz, 1.3, 0.16, 1.3, th, { cut: cb + 0.0, color: 0x7d8286 });
  g.box('site', bx, by + 1.16, bz, 0.9, 1.6, 0.9, th, { cut: cb + 0.01, color: PUMP_RED, pivot: 'bottom' });
  const p0: [number, number, number] = [bx, by + 2.76, bz];
  const s1 = at(p0, 5.2, 6.6);
  const s2 = at(s1, 6.4, -2.1);
  const s3 = at(s2, 4.6, -1.1);
  // section 1 (root, deepest box) + its pipe
  g.beam('site', p0, s1, 0.62, { cut: cb + 0.01, color: PUMP_RED, pivot: 'bottom' });
  g.beam('site', [p0[0], p0[1] + 0.45, p0[2]], [s1[0], s1[1] + 0.45, s1[2]], 0.17, { cut: cb + 0.01, color: PIPE });
  // luffing ram
  g.beam('steel', [bx + dir[0] * 0.9, by + 2.0, bz + dir[1] * 0.9], [s1[0] - dir[0] * 2.4, s1[1] - 3.0, s1[2] - dir[1] * 2.4], 0.16, {
    cut: cb + 0.01,
    color: 0x9aa1a6,
  });
  // knuckle
  g.box('site', s1[0], s1[1], s1[2], 1.0, 0.9, 1.0, th, { cut: cb + 0.02, color: PUMP_RED_D });
  g.beam('site', s1, s2, 0.5, { cut: cb + 0.02, color: PUMP_RED, pivot: 'bottom' });
  g.beam('site', [s1[0], s1[1] + 0.4, s1[2]], [s2[0], s2[1] + 0.4, s2[2]], 0.15, { cut: cb + 0.02, color: PIPE });
  g.box('site', s2[0], s2[1], s2[2], 0.8, 0.7, 0.8, th, { cut: cb + 0.02, color: PUMP_RED_D });
  g.beam('site', s2, s3, 0.4, { cut: cb + 0.03, color: PUMP_RED, pivot: 'bottom' });
  g.beam('site', [s2[0], s2[1] + 0.32, s2[2]], [s3[0], s3[1] + 0.32, s3[2]], 0.14, { cut: cb + 0.03, color: PIPE });
  // end hose hanging over the deck edge
  g.beam('site', s3, [s3[0] + dir[0] * 0.4, s3[1] - 2.6, s3[2] + dir[1] * 0.4], 0.13, { cut: cb + 0.03, color: 0x3d4145 });
  g.box('site', s3[0] + dir[0] * 0.4, s3[1] - 2.7, s3[2] + dir[1] * 0.4, 0.3, 0.3, 0.3, th, {
    cut: cb + 0.03,
    color: 0x2f3336,
  });
}

/**
 * Orange edge protection round the open slab edges: posts, two rails and a
 * plastic mesh panel, exactly as it looks on a live deck.
 */
export function buildEdgeProtection(
  g: Geo,
  opts: { hw: number; hd: number; y0: number; y1: number; spacing?: number },
) {
  const { hw, hd, y0, y1 } = opts;
  const sp = opts.spacing ?? 2.1;
  const faces: { ax: 'x' | 'z'; sign: 1 | -1; half: number; len: number }[] = [
    { ax: 'z', sign: 1, half: hd, len: hw * 2 },
    { ax: 'z', sign: -1, half: hd, len: hw * 2 },
    { ax: 'x', sign: 1, half: hw, len: hd * 2 },
    { ax: 'x', sign: -1, half: hw, len: hd * 2 },
  ];
  const pt = (f: (typeof faces)[number], t: number): [number, number] =>
    f.ax === 'z' ? [t, f.sign * f.half] : [f.sign * f.half, t];
  for (let y = y0; y <= y1 + 1e-6; y += HERO.floorH) {
    const cut = cutStruct(Math.max(1, Math.round((y - HERO.lobbyH) / HERO.floorH) + 2));
    for (const f of faces) {
      const n = Math.max(2, Math.round(f.len / sp));
      const step = f.len / n;
      for (let k = 0; k <= n; k++) {
        const [x, z] = pt(f, -f.len / 2 + k * step);
        g.beam('steel', [x, y, z], [x, y + 1.15, z], 0.055, {
          cut,
          color: k % 2 === 0 ? ORANGE : ORANGE_D,
          pivot: 'bottom',
        });
        g.box('steel', x, y + 0.02, z, 0.2, 0.04, 0.2, 0, { cut, color: 0x3d4145 });
      }
      const [ax, az] = pt(f, -f.len / 2);
      const [bx, bz] = pt(f, f.len / 2);
      for (const hh of [0.55, 1.1]) {
        g.beam('steel', [ax, y + hh, az], [bx, y + hh, bz], 0.05, { cut, color: ORANGE });
      }
      // orange safety mesh wrapping the whole edge
      const [mx, mz] = pt(f, 0);
      const facing = f.ax === 'z' ? (f.sign > 0 ? 'pz' : 'nz') : f.sign > 0 ? 'px' : 'nx';
      g.panel('net', mx, y + 0.6, mz, f.len - 0.12, 1.2, facing, { cut, color: 0xd2691e });
    }
  }
}

/** orange shoring props under a struck slab */
export function buildShoring(
  g: Geo,
  opts: { x0: number; x1: number; z0: number; z1: number; y0: number; y1: number },
) {
  const { x0, x1, z0, z1, y0, y1 } = opts;
  const step = 1.75;
  for (let x = x0; x <= x1 + 0.01; x += step) {
    for (let z = z0; z <= z1 + 0.01; z += step) {
      g.beam('steel', [x, y0, z], [x, y1 - 0.22, z], 0.075, { cut: 0.2, color: ORANGE, pivot: 'bottom' });
      g.box('steel', x, y0, z, 0.22, 0.05, 0.22, 0, { cut: 0.2, color: 0x6d7276 });
      g.box('steel', x, y1 - 0.3, z, 0.2, 0.12, 0.2, 0, { cut: 0.2, color: 0x8d9398 });
      g.box('steel', x, (y0 + y1) / 2, z, 0.11, 0.14, 0.11, 0, { cut: 0.2, color: ORANGE_D });
    }
  }
  for (let z = z0; z <= z1 + 0.01; z += step) {
    g.box('timber', (x0 + x1) / 2, y1 - 0.4, z, x1 - x0 + 0.4, 0.12, 0.16, 0, { cut: 0.2, color: 0x9a7a4c });
  }
  for (let x = x0; x <= x1 + 0.01; x += step) {
    g.box('timber', x, y1 - 0.26, (z0 + z1) / 2, 0.16, 0.12, z1 - z0 + 0.4, 0, { cut: 0.2, color: 0x8f7148 });
  }
}

/** blue water tanks and a site store standing on a working deck */
export function buildDeckStores(g: Geo, opts: { y: number; x: number; z: number; cut?: number }) {
  const { y, x, z } = opts;
  const cut = opts.cut ?? 0.55;
  g.box('site', x, y, z, 1.5, 1.2, 1.5, 0, { cut, color: 0x2f6f86, pivot: 'bottom' });
  g.box('site', x + 1.7, y, z, 1.5, 1.2, 1.5, 0, { cut, color: 0x2f6f86, pivot: 'bottom' });
  g.box('steel', x + 0.85, y + 1.22, z, 3.3, 0.1, 1.6, 0, { cut, color: 0x8b9195 });
  g.box('steel', x + 0.85, y + 0.5, z - 0.78, 3.3, 0.08, 0.08, 0, { cut, color: 0x6d7276 });
  g.box('steel', x + 0.85, y + 0.02, z, 3.5, 0.06, 1.8, 0, { cut, color: 0x4b5054 });
}

const REBAR = 0x6e4a33;
const REBAR_D = 0x573a28;

/** one column cage: 4 vertical bars, stirrups, a starter lap */
function columnCage(g: Geo, x: number, z: number, y0: number, h: number, cut: number, size = 0.8) {
  const h2 = size / 2;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      g.beam('site', [x + sx * h2, y0, z + sz * h2], [x + sx * h2, y0 + h, z + sz * h2], 0.05, {
        cut,
        color: sx * sz > 0 ? REBAR : REBAR_D,
        pivot: 'bottom',
      });
    }
  }
  const n = Math.max(3, Math.round(h / 0.24));
  for (let k = 0; k <= n; k++) {
    const y = y0 + (k / n) * h;
    const c = cut + (k / n) * 0.02;
    g.box('site', x, y, z, size + 0.14, 0.05, 0.045, 0, { cut: c, color: REBAR_D });
    g.box('site', x, y, z, 0.045, 0.05, size + 0.14, 0, { cut: c, color: REBAR_D });
    void c;
  }
}

/**
 * The unfinished top: columns with starter cages poking through the last
 * struck slab, a two-layer rebar mat over the edge strips, and bar bundles
 * waiting on the deck.
 */
export function buildRebarCages(g: Geo, opts: { hw: number; hd: number; y: number; cut: number }) {
  const { hw, hd, y, cut } = opts;
  // column grid of the top volume
  const xs = [-hw + 3.2, -1.5, 2.2, hw - 3.2];
  const zs = [-hd + 3.0, hd - 3.0];
  for (const x of xs) {
    for (const z of zs) {
      columnCage(g, x, z, y, 4.2, cut + 0.02, 0.85);
    }
  }
  // edge strip mats: two layers of bars running both ways, tied to the slab
  const mat = (ax: 'x' | 'z') => {
    const len = ax === 'x' ? hw * 2 - 1.2 : hd * 2 - 1.2;
    const half = ax === 'x' ? hd : hw;
    for (let k = 0; k < 7; k++) {
      const off = half - 0.3 - k * 0.17;
      for (const s of [-1, 1]) {
        const p = off * s;
        for (const up of [0.06, 0.2]) {
          if (ax === 'x') {
            g.beam('site', [-len / 2, y + up, p], [len / 2, y + up, p], 0.045, {
              cut: cut + 0.04,
              color: up > 0.1 ? REBAR : REBAR_D,
            });
          } else {
            g.beam('site', [p, y + up, -len / 2], [p, y + up, len / 2], 0.045, {
              cut: cut + 0.04,
              color: up > 0.1 ? REBAR : REBAR_D,
            });
          }
        }
      }
    }
  };
  mat('x');
  mat('z');
  // bundles of bar stock on the deck
  for (let k = 0; k < 4; k++) {
    const bx = -hw + 4.5 + k * 1.6;
    const bz = -hd + 6.5;
    g.box('site', bx, y + 0.16, bz, 5.6, 0.32, 0.4, 0.04 * k, { cut: cut + 0.05, color: REBAR_D, pivot: 'bottom' });
    for (let i = 0; i < 3; i++) {
      g.beam('site', [bx - 2.9, y + 0.05 + i * 0.03, bz + 0.3], [bx + 2.9, y + 0.05 + i * 0.03, bz + 0.3], 0.02, {
        cut: cut + 0.05,
        color: REBAR,
      });
    }
  }
}

const PIPE_BLUE = 0x4a6b7c;
const VALVE_RED = 0xb33a2a;

/**
 * Delivery pipeline on the ground: cradled steel pipe from the pump round to
 * the building foot, with couplings, elbows, sleepers and a stack of spare
 * pipe on trestles.
 */
export function buildGroundPipeRun(
  g: Geo,
  opts: { pts: [number, number][]; y?: number; dia?: number; color?: number },
) {
  const y = opts.y ?? 0.28;
  const r = (opts.dia ?? 0.26) / 2;
  const col = opts.color ?? PIPE;
  const pts = opts.pts;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    g.beam('site', [a[0], y, a[1]], [b[0], y, b[1]], r * 2, { cut: 0.12, color: col });
    // sleepers
    const n = Math.max(1, Math.round(len / 2.6));
    for (let k = 1; k < n; k++) {
      const t = k / n;
      const sx = a[0] + (b[0] - a[0]) * t;
      const sz = a[1] + (b[1] - a[1]) * t;
      g.box('timber', sx, 0.09, sz, 0.5, 0.18, 0.34, Math.atan2(b[1] - a[1], b[0] - a[0]), {
        cut: 0.12,
        color: 0x8f7148,
      });
    }
    // joint collars and the odd valve
    for (let k = 1; k <= n; k++) {
      const t = k / (n + 1);
      const jx = a[0] + (b[0] - a[0]) * t;
      const jz = a[1] + (b[1] - a[1]) * t;
      g.beam('site', [jx, y, jz], [jx, y + 0.02, jz], r * 2.6, { cut: 0.12, color: PIPE_D });
      if (k === 1 && i === 0) {
        g.box('steel', jx, y + 0.3, jz, 0.16, 0.28, 0.16, 0, { cut: 0.12, color: VALVE_RED, pivot: 'bottom' });
        g.box('steel', jx, y + 0.62, jz, 0.4, 0.05, 0.05, 0, { cut: 0.12, color: 0x3d4145 });
      }
    }
  }
  // elbow fittings at the corners
  for (let i = 1; i < pts.length - 1; i++) {
    g.box('site', pts[i][0], y, pts[i][1], 0.36, 0.34, 0.36, 0, { cut: 0.12, color: PIPE_D });
  }
  // spare pipe stack on trestles beside the run
  const mid = pts[Math.floor(pts.length / 2)];
  for (let k = 0; k < 2; k++) {
    const bx = mid[0] + 2.6 + k * 0.34;
    g.box('site', bx, 0.5, mid[1] + 1.4, 0.22, 0.5, 3.0, 0, { cut: 0.16, color: col, pivot: 'bottom' });
  }
  for (const dz of [-1.6, 1.6]) {
    g.box('steel', mid[0] + 2.75, 0.06, mid[1] + 1.4 + dz, 1.5, 0.12, 0.1, 0, { cut: 0.16, color: 0x6d7276 });
  }
}

/**
 * Services riser on a bare upper elevation: two pipes, clamps every storey,
 * coupling collars, a branch stub per floor and a valve manifold at the foot.
 */
export function buildServicesRiser(
  g: Geo,
  opts: {
    face: 'x' | 'z';
    sign: 1 | -1;
    half: number;
    at: number;
    y0: number;
    y1: number;
    cut: number;
  },
) {
  const { face, sign, half, at, y0, y1, cut } = opts;
  const off = half + 0.62 * sign;
  const P = (u: number, y: number): [number, number, number] =>
    face === 'x' ? [off, y, at + u] : [at + u, y, off];
  const pipes: { u: number; d: number; c: number }[] = [
    { u: -0.42, d: 0.2, c: 0x8d9498 },
    { u: 0, d: 0.14, c: 0xb0b6b8 },
    { u: 0.4, d: 0.1, c: PIPE_BLUE },
  ];
  for (const p of pipes) {
    const a = P(p.u, y0);
    const b = P(p.u, y1);
    g.beam('site', [a[0], y0, a[2]], [b[0], y1, b[2]], p.d, { cut, color: p.c, pivot: 'bottom' });
    for (let y = y0 + 2; y <= y1; y += 3) {
      const t = cut + ((y - y0) / Math.max(1, y1 - y0)) * 0.22;
      const q = P(p.u, y);
      // clamp collar + bracket back into the facade
      g.box('site', q[0], y, q[2], p.d + 0.07, 0.11, p.d + 0.07, 0, { cut: t, color: 0x6d7276 });
      const r = P(p.u, y);
      const wall: [number, number, number] =
        face === 'x' ? [half * sign, y, r[2]] : [r[0], y, half * sign];
      g.beam('site', [r[0], y, r[2]], wall, 0.06, { cut: t, color: 0x6d7276 });
    }
  }
  // branch stubs running along the elevation at each floor, into the building
  for (let y = y0 + 4; y <= y1 - 1; y += 8) {
    const a = P(-2.4, y);
    const b = P(2.4, y);
    g.beam('site', [a[0], y, a[2]], [b[0], y, b[2]], 0.09, { cut: cut + 0.16, color: 0x9aa0a4 });
    for (const u of [-1.3, 1.3]) {
      const s = P(u, y);
      g.beam('site', [s[0], y, s[2]], face === 'x' ? [half * sign, y, s[2]] : [s[0], y, half * sign], 0.07, {
        cut: cut + 0.16,
        color: 0x9aa0a4,
      });
    }
  }
  // top elbow turning over the parapet
  for (const p of pipes) {
    const a = P(p.u, y1);
    g.beam('site', [a[0], y1, a[2]], face === 'x' ? [half * sign, y1 + 0.5, a[2]] : [a[0], y1 + 0.5, half * sign], p.d, {
      cut: cut + 0.22,
      color: p.c,
    });
  }
  // foot manifold
  const f = P(0, y0);
  g.box('site', f[0], y0 - 0.6, f[2], 1.5, 1.2, 0.7, 0, { cut, color: 0x6d7377, pivot: 'bottom' });
  g.box('steel', f[0], y0 + 0.55, f[2], 1.3, 0.1, 0.5, 0, { cut, color: 0x8d9498 });
  g.box('steel', f[0] - 0.4, y0 + 0.1, f[2], 0.16, 0.3, 0.16, 0, { cut, color: VALVE_RED, pivot: 'bottom' });
}

/**
 * The concrete delivery line: a vertical riser clamped to the building corner,
 * jogging in at the setback, ending in a roof run to the placing boom. This is
 * the pipe you can follow from the trailer pump all the way to the pour.
 */
export function buildCornerRiser(
  g: Geo,
  o: {
    /** corner point at ground level, already offset outside the scaffold */
    foot: [number, number];
    /** the same corner above the setback, offset out from the upper volume */
    top: [number, number];
    yJog: number;
    yTop: number;
    /** where the roof run ends: the placing-boom pedestal */
    boom: [number, number, number];
    dia?: number;
    cut?: number;
  },
) {
  const d = o.dia ?? 0.26;
  const cut = o.cut ?? 0.12;
  const [fx, fz] = o.foot;
  const [tx, tz] = o.top;
  const seg = (a: [number, number, number], b: [number, number, number], c: number, col = PIPE) => {
    g.beam('site', a, b, d, { cut: c, color: col, pivot: 'bottom' });
  };
  const clamp = (p: [number, number, number], c: number) => {
    g.box('site', p[0], p[1], p[2], d + 0.1, 0.16, d + 0.1, 0.4, { cut: c, color: 0x2e3236 });
  };

  // ground elbow + foot valve
  g.box('site', fx, 0.42, fz, d + 0.14, 0.84, d + 0.14, 0, { cut, color: PIPE_D, pivot: 'bottom' });
  g.box('steel', fx + 0.34, 0.9, fz, 0.2, 0.4, 0.2, 0, { cut, color: VALVE_RED, pivot: 'bottom' });
  g.box('steel', fx + 0.34, 1.34, fz, 0.46, 0.06, 0.06, 0, { cut, color: 0x3d4145 });

  // long vertical run on the corner, clamped every lift
  seg([fx, 0.84, fz], [fx, o.yJog, fz], cut);
  for (let y = 3.2; y <= o.yJog - 1; y += 2.4) {
    clamp([fx, y, fz], cut + (y / o.yJog) * 0.4);
  }
  // jog in at the setback: two elbows and a short diagonal
  g.box('site', fx, o.yJog, fz, d + 0.16, d + 0.16, d + 0.16, 0.5, { cut: cut + 0.44, color: PIPE_D });
  seg([fx, o.yJog, fz], [tx, o.yJog + 0.5, tz], cut + 0.44, PIPE_D);
  g.box('site', tx, o.yJog + 0.5, tz, d + 0.16, d + 0.16, d + 0.16, 0.5, { cut: cut + 0.44, color: PIPE_D });
  seg([tx, o.yJog + 0.5, tz], [tx, o.yTop, tz], cut + 0.45);
  for (let y = o.yJog + 3; y <= o.yTop - 1; y += 2.4) {
    clamp([tx, y, tz], cut + 0.45);
  }
  // roof elbow and the run across to the boom pedestal
  g.box('site', tx, o.yTop, tz, d + 0.16, d + 0.16, d + 0.16, 0.5, { cut: cut + 0.5, color: PIPE_D });
  seg([tx, o.yTop + 0.4, tz], [tx, o.yTop + 0.4, tz - 0.01], 1, PIPE);
  g.beam('site', [tx, o.yTop + 0.4, tz], [o.boom[0], o.boom[1] + 0.5, o.boom[2]], d, {
    cut: cut + 0.5,
    color: PIPE,
  });
  for (let i = 1; i < 4; i++) {
    const t = i / 4;
    const px = tx + (o.boom[0] - tx) * t;
    const pz2 = tz + (o.boom[2] - tz) * t;
    g.box('timber', px, o.yTop + 0.1, pz2, 0.5, 0.16, 0.4, 0, { cut: cut + 0.5, color: 0x8f7148 });
  }
}

/**
 * Site ring main: a temporary water main bracketed round the base of the
 * scaffold, with valves, hydrant boxes and a riser stub at each corner.
 */
export function buildRingMain(g: Geo, o: { hw: number; hd: number; d: number; y: number; cut?: number }) {
  const cut = o.cut ?? 0.14;
  const y = o.y;
  const d = o.d;
  // corners just outside the scaffold's outer row
  const c: [number, number][] = [
    [o.hw + d, o.hd + d],
    [-o.hw - d, o.hd + d],
    [-o.hw - d, -o.hd - d],
    [o.hw + d, -o.hd - d],
  ];
  for (let i = 0; i < 4; i++) {
    const a = c[i];
    const b = c[(i + 1) % 4];
    g.beam('site', [a[0], y, a[1]], [b[0], y, b[1]], 0.14, { cut, color: 0x8d9498 });
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const n = Math.round(len / 6);
    for (let k = 1; k < n; k++) {
      const t = k / n;
      const x = a[0] + (b[0] - a[0]) * t;
      const z = a[1] + (b[1] - a[1]) * t;
      // bracket up to the scaffold
      g.beam('steel', [x, y, z], [x, y + 0.9, z], 0.05, { cut, color: 0x6d7276 });
      g.box('steel', x, y + 0.9, z, 0.3, 0.06, 0.3, 0, { cut, color: 0x6d7276 });
      if (k % 2 === 0) {
        // valve + tap
        g.box('site', x, y + 0.22, z, 0.24, 0.3, 0.24, 0, { cut, color: VALVE_RED, pivot: 'bottom' });
        g.box('steel', x, y + 0.56, z, 0.42, 0.05, 0.05, 0, { cut, color: 0x3d4145 });
      } else {
        g.box('site', x, y, z, 0.26, 0.26, 0.26, 0.4, { cut, color: PIPE_D });
      }
    }
    // corner riser stub with its own valve
    g.beam('site', [a[0], y - 0.4, a[1]], [a[0], y + 2.4, a[1]], 0.11, { cut, color: 0x9aa0a4 });
    g.box('site', a[0], y + 2.4, a[1], 0.22, 0.22, 0.22, 0, { cut, color: PIPE_D });
  }
  // hydrant cabinet on the +Z face
  const hx = o.hw * 0.55;
  const hz = o.hd + d;
  g.box('site', hx, 0.9, hz, 0.7, 1.1, 0.4, 0, { cut, color: VALVE_RED, pivot: 'bottom' });
  g.box('steel', hx, 1.45, hz + 0.22, 0.74, 0.06, 0.02, 0, { cut, color: 0xd8d5cc });
  g.beam('site', [hx, 1.1, hz], [hx, 1.1, hz - 0.5], 0.09, { cut, color: 0x9aa0a4 });
}
