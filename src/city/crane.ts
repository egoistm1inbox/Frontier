import { Geo } from '../core/geo';

const STEEL = 0xb6bcbf;
const STEEL_D = 0x9ba2a6;

export interface CraneCfg {
  x: number;
  z: number;
  yaw: number;
  mastTop: number;
  jibLen: number;
  cjLen: number;
  head: number;
  cut?: number;
}

/** local (x along jib, z across) -> world */
function mk(c: CraneCfg) {
  const cs = Math.cos(c.yaw);
  const sn = Math.sin(c.yaw);
  const P = (lx: number, y: number, lz: number): [number, number, number] => [
    c.x + lx * cs + lz * sn,
    y,
    c.z - lx * sn + lz * cs,
  ];
  return P;
}

/**
 * Hammerhead tower crane: lattice mast with real chords and lacing, slewing
 * ring, A-frame head, pendant bars, lattice jib, counter jib with slab
 * counterweights, trolley, fall rope, hook block and hook.
 */
export function buildCrane(g: Geo, c: CraneCfg) {
  const P = mk(c);
  const half = 1.15;
  const panel = 2.35;
  const nPanel = Math.round(c.mastTop / panel);
  const lift = c.mastTop / nPanel;
  const base = c.cut ?? 0.06;
  const rnd = (a: number, b: number) => a + Math.random() * (b - a);

  // ---- concrete footing
  g.box('concrete', c.x, 0, c.z, 6.4, 1.5, 6.4, c.yaw, { cut: base, color: 0xbdb8ad, pivot: 'bottom' });

  // ---- mast
  for (let i = 0; i < nPanel; i++) {
    const y0 = 1.5 + i * lift;
    const y1 = y0 + lift;
    const cut = base + (i / nPanel) * 0.5;
    const corners: [number, number][] = [
      [half, half],
      [-half, half],
      [-half, -half],
      [half, -half],
    ];
    // chords
    for (const [cx, cz] of corners) {
      const a = P(cx, y0, cz);
      const b = P(cx, y1, cz);
      g.beam('crane', [a[0], y0, a[2]], [b[0], y1, b[2]], 0.24, {
        cut,
        color: rnd(0, 1) > 0.5 ? STEEL : STEEL_D,
        pivot: 'bottom',
      });
    }
    // horizontal lacing + diagonal per side
    for (let s = 0; s < 4; s++) {
      const [ax, az] = corners[s];
      const [bx, bz] = corners[(s + 1) % 4];
      const p0 = P(ax, y1, az);
      const p1 = P(bx, y1, bz);
      g.beam('crane', [p0[0], y1, p0[2]], [p1[0], y1, p1[2]], 0.1, { cut, color: STEEL_D });
      // zig zag
      const flipSign = (i + s) % 2 === 0;
      const d0 = P(flipSign ? ax : bx, y0, flipSign ? az : bz);
      const d1 = P(flipSign ? bx : ax, y1, flipSign ? bz : az);
      g.beam('crane', [d0[0], d0[1], d0[2]], [d1[0], d1[1], d1[2]], 0.09, { cut, color: STEEL });
    }
  }

  // ---- slew ring + machinery deck
  const yS = c.mastTop;
  g.box('crane', ...P(0, 0, 0).map((v, i) => (i === 1 ? yS + 0.2 : v)) as [number, number, number], 2.5, 0.4, 2.5, c.yaw, {
    cut: base + 0.52,
    color: 0x7f868a,
  });
  g.box('crane', ...P(0, 0, 0).map((v, i) => (i === 1 ? yS + 0.9 : v)) as [number, number, number], 2.2, 1.4, 2.2, c.yaw, {
    cut: base + 0.52,
    color: 0xd9b23c,
  });

  // ---- cab
  {
    const p = P(2.1, 0, 0.4);
    g.box('crane', p[0], yS + 0.4, p[2], 1.5, 1.9, 1.7, c.yaw, {
      cut: base + 0.54,
      color: 0xe3ddd0,
      pivot: 'bottom',
    });
    const q = P(2.9, 0, 0.4);
    g.box('glass', q[0], yS + 0.85, q[2], 0.08, 1.25, 1.35, c.yaw, {
      cut: base + 0.55,
      color: 0x8fb3bd,
      pivot: 'bottom',
    });
  }

  // ---- A-frame head
  const yH = yS + c.head;
  {
    const top = P(0, 0, 0);
    for (const [lx, lz] of [
      [1.5, 0],
      [-1.5, 0],
      [0, 1.5],
      [0, -1.5],
    ] as [number, number][]) {
      const a = P(lx, yS + 1.6, lz);
      g.beam('crane', [a[0], yS + 1.6, a[2]], [top[0], yH, top[2]], 0.2, { cut: base + 0.56, color: 0xd9b23c });
    }
    // pendant bars
    const jb = P(c.jibLen * 0.72, 0, 0);
    const cb = P(-c.cjLen * 0.9, 0, 0);
    for (const s of [-1, 1]) {
      const sb = P(c.jibLen * 0.72, 0, s * 0.7);
      g.beam('crane', [top[0], yH, top[2]], [sb[0], yS + 1.5, sb[2]], 0.1, { cut: base + 0.58, color: STEEL });
      const cbs = P(-c.cjLen * 0.9, 0, s * 0.55);
      g.beam('crane', [top[0], yH, top[2]], [cbs[0], yS + 1.5, cbs[2]], 0.1, { cut: base + 0.58, color: STEEL });
    }
    void jb;
    void cb;
    g.box('light', top[0], yH + 0.1, top[2], 0.3, 0.3, 0.3, c.yaw, { cut: base + 0.6, color: 0xff4b2a });
  }

  // ---- jib: triangular lattice, two bottom chords + one top chord
  {
    const nb = Math.round(c.jibLen / 1.55);
    const st = c.jibLen / nb;
    const halfW = 0.62;
    const topH = 1.35;
    for (let i = 0; i < nb; i++) {
      const x0 = i * st;
      const x1 = (i + 1) * st;
      for (const s of [-1, 1]) {
        const a = P(x0, yS + 1.5, s * halfW);
        const b = P(x1, yS + 1.5, s * halfW);
        g.beam('crane', [a[0], yS + 1.5, a[2]], [b[0], yS + 1.5, b[2]], 0.14, { cut: base + 0.58, color: STEEL });
        // top chord taper
        const ta = P(x0, yS + 1.5 + topH * (1 - x0 / c.jibLen / 1.6), 0);
        const tb = P(x1, yS + 1.5 + topH * (1 - x1 / c.jibLen / 1.6), 0);
        if (i === 0)
          g.beam('crane', [a[0], yS + 1.5, a[2]], [ta[0], ta[1], ta[2]], 0.1, { cut: base + 0.58, color: STEEL });
        g.beam('crane', [ta[0], ta[1], ta[2]], [tb[0], tb[1], tb[2]], 0.12, { cut: base + 0.58, color: STEEL });
        g.beam('crane', [tb[0], tb[1], tb[2]], [b[0], yS + 1.5, b[2]], 0.09, { cut: base + 0.58, color: STEEL_D });
        // verticals
        g.beam('crane', [b[0], yS + 1.5, b[2]], [tb[0], tb[1], tb[2]], 0.07, { cut: base + 0.58, color: STEEL_D });
      }
      // cross bracing between bottom chords
      const f0 = P(x0, yS + 1.5, -halfW);
      const f1 = P(x0, yS + 1.5, halfW);
      g.beam('crane', [f0[0], yS + 1.5, f0[2]], [f1[0], yS + 1.5, f1[2]], 0.07, { cut: base + 0.58, color: STEEL_D });
    }
  }

  // ---- counter jib + counterweights
  {
    const nb = Math.round(c.cjLen / 1.8);
    const st = c.cjLen / nb;
    for (let i = 0; i < nb; i++) {
      const x0 = -i * st;
      const x1 = -(i + 1) * st;
      for (const s of [-1, 1]) {
        const a = P(x0, yS + 1.5, s * 0.72);
        const b = P(x1, yS + 1.5, s * 0.72);
        g.beam('crane', [a[0], yS + 1.5, a[2]], [b[0], yS + 1.5, b[2]], 0.13, { cut: base + 0.58, color: STEEL });
        g.beam('crane', [b[0], yS + 1.5, b[2]], [b[0], yS + 0.55, b[2]], 0.08, { cut: base + 0.58, color: STEEL_D });
      }
      const c0 = P(x0, yS + 0.55, 0);
      const c1 = P(x1, yS + 0.55, 0);
      g.beam('crane', [c0[0], yS + 0.55, c0[2]], [c1[0], yS + 0.55, c1[2]], 0.1, { cut: base + 0.58, color: STEEL_D });
      // deck plate
      const pm = P((x0 + x1) / 2, yS + 0.58, 0);
      g.box('crane', pm[0], yS + 0.58, pm[2], st * 0.95, 0.06, 1.6, c.yaw, { cut: base + 0.58, color: 0x7d8286 });
    }
    // counterweight slabs
    for (let k = 0; k < 4; k++) {
      const p = P(-c.cjLen * 0.86 + k * 0.02, 0, 0);
      g.box('concrete', p[0], yS + 0.2, p[2], 1.1, 1.25, 2.5, c.yaw, {
        cut: base + 0.6,
        color: 0xa8a49a + k * 0x040404,
        pivot: 'bottom',
      });
    }
    // hoist winch housing
    const w = P(-c.cjLen * 0.55, 0, 0);
    g.box('crane', w[0], yS + 0.65, w[2], 2.2, 1.2, 1.8, c.yaw, {
      cut: base + 0.6,
      color: 0xcfd2ce,
      pivot: 'bottom',
    });
  }

  // ---- trolley, rope, hook block
  {
    const tx = c.jibLen * 0.46;
    const tp = P(tx, yS + 1.5, 0);
    g.box('crane', tp[0], yS + 1.42, tp[2], 1.15, 0.34, 1.1, c.yaw, { cut: base + 0.62, color: 0x8b9195 });
    const hy = 34;
    const hp = P(tx, 0, 0);
    g.beam('crane', [tp[0], yS + 1.3, tp[2]], [hp[0], hy + 1.2, hp[2]], 0.055, {
      cut: base + 0.63,
      color: 0x3d4145,
    });
    // hook block
    g.box('crane', hp[0], hy, hp[2], 0.52, 0.9, 0.52, c.yaw, {
      cut: base + 0.64,
      color: 0xe0b53c,
      pivot: 'bottom',
    });
    g.box('crane', hp[0], hy - 0.32, hp[2], 0.16, 0.36, 0.16, c.yaw, {
      cut: base + 0.64,
      color: 0x9aa0a4,
    });
    // load: bundle of rebar slung under the hook
    g.box('site', hp[0], hy - 2.6, hp[2], 5.2, 0.5, 0.9, c.yaw + 0.12, {
      cut: base + 0.65,
      color: 0x8a5a45,
    });
    for (const s of [-1, 1]) {
      g.beam('site', [hp[0] + s * 0.2, hy - 0.4, hp[2]], [hp[0] + s * 1.6, hy - 2.5, hp[2]], 0.04, {
        cut: base + 0.65,
        color: 0x4a4d50,
      });
    }
  }
}
