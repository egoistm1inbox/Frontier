import { Geo } from '../core/geo';

const STEEL = 0xb6bcbf;
const STEEL_D = 0x9ba2a6;
const YELLOW = 0xd8a41c;
const YELLOW_D = 0xb98a12;
const DARK = 0x3d4145;

export interface CraneCfg {
  x: number;
  z: number;
  yaw: number;
  mastTop: number;
  jibLen: number;
  cjLen: number;
  head: number;
  cut?: number;
  /** painted structure colour (yellow, red, blue...) */
  frame?: number;
  frameDark?: number;
  /** jib walkway handrail / accent colour */
  accent?: number;
  cab?: number;
}

/** local (x along jib, z across) -> world */
function mk(c: CraneCfg) {
  const cs = Math.cos(c.yaw);
  const sn = Math.sin(c.yaw);
  return (lx: number, y: number, lz: number): [number, number, number] => [
    c.x + lx * cs + lz * sn,
    y,
    c.z - lx * sn + lz * cs,
  ];
}

/**
 * Hammerhead tower crane. Everything is square-section members so the lattice
 * reads as real steel: mast chords with bolt joints and a caged ladder, slew
 * ring, machinery deck with winch drums, glazed cab, A-frame head with
 * anemometer, double pendant bars, lattice jib with walkway and handrail,
 * trolley, fall rope, sheave block and safety hook.
 */
export function buildCrane(g: Geo, c: CraneCfg) {
  const P = mk(c);
  const half = 1.15;
  const panel = 2.35;
  const nPanel = Math.round(c.mastTop / panel);
  const lift = c.mastTop / nPanel;
  const base = c.cut ?? 0.06;
  const rnd = (a: number, b: number) => a + Math.random() * (b - a);
  const YEL = c.frame ?? YELLOW;
  const YEL_D = c.frameDark ?? YELLOW_D;
  const ACC = c.accent ?? YEL;
  const CAB = c.cab ?? 0xe3ddd0;
  const yS = c.mastTop;
  const corners: [number, number][] = [
    [half, half],
    [-half, half],
    [-half, -half],
    [half, -half],
  ];

  // ---- footing: pad, plinth, holding-down bolts
  g.box('concrete', c.x, 0, c.z, 7.2, 1.4, 7.2, c.yaw, { cut: base, color: 0xb6b1a6, pivot: 'bottom' });
  g.box('concrete', c.x, 1.4, c.z, 2.9, 0.35, 2.9, c.yaw, { cut: base, color: 0xa9a49a, pivot: 'bottom' });
  for (let k = 0; k < 4; k++) {
    const p = P(k < 2 ? 0.75 : -0.75, 1.75, k % 2 === 0 ? 0.75 : -0.75);
    g.box('steel', p[0], 1.75, p[2], 0.16, 0.3, 0.16, c.yaw, { cut: base, color: 0x6f7377, pivot: 'bottom' });
  }

  // ---- mast
  for (let i = 0; i < nPanel; i++) {
    const y0 = 1.6 + i * lift;
    const y1 = y0 + lift;
    const cut = base + (i / nPanel) * 0.5;
    for (const [cx, cz] of corners) {
      const a = P(cx, y0, cz);
      g.beam('crane', [a[0], y0, a[2]], [a[0], y1, a[2]], 0.24, {
        cut,
        color: rnd(0, 1) > 0.55 ? YEL : YEL_D,
        pivot: 'bottom',
      });
    }
    // splice plates at every joint
    if (i % 2 === 0) {
      for (const [cx, cz] of corners) {
        const p = P(cx, y1, cz);
        g.box('crane', p[0], y1, p[2], 0.34, 0.22, 0.34, c.yaw, { cut, color: 0x7d8286 });
      }
    }
    for (let s = 0; s < 4; s++) {
      const [ax, az] = corners[s];
      const [bx, bz] = corners[(s + 1) % 4];
      const p0 = P(ax, y1, az);
      const p1 = P(bx, y1, bz);
      g.beam('crane', [p0[0], y1, p0[2]], [p1[0], y1, p1[2]], 0.1, { cut, color: YEL_D });
      const flipSign = (i + s) % 2 === 0;
      const d0 = P(flipSign ? ax : bx, y0, flipSign ? az : bz);
      const d1 = P(flipSign ? bx : ax, y1, flipSign ? bz : az);
      g.beam('crane', [d0[0], d0[1], d0[2]], [d1[0], d1[1], d1[2]], 0.09, { cut, color: YEL });
    }
    // caged ladder on the -Z face
    {
      const lz = -half - 0.22;
      const a = P(0.32, 0, lz);
      const b = P(0.32, 0, lz);
      g.beam('crane', [a[0], y0, a[2]], [b[0], y1, b[2]], 0.05, { cut, color: DARK });
      for (let r = 0; r < 5; r++) {
        const yy = y0 + 0.22 + r * 0.44;
        const r0 = P(0.2, 0, lz);
        const r1 = P(0.62, 0, lz);
        g.beam('crane', [r0[0], yy, r0[2]], [r1[0], yy, r1[2]], 0.035, { cut, color: DARK });
      }
      // safety hoops
      for (const yy of [y0 + 0.7, y0 + lift - 0.5]) {
        const h0 = P(0.05, 0, lz - 0.24);
        const h1 = P(0.75, 0, lz - 0.24);
        g.beam('crane', [h0[0], yy, h0[2]], [h1[0], yy, h1[2]], 0.03, { cut, color: STEEL_D });
      }
    }
  }

  // ---- slew ring + machinery deck
  {
    const p = P(0, 0, 0);
    g.box('crane', p[0], yS + 0.25, p[2], 2.9, 0.5, 2.9, c.yaw, { cut: base + 0.52, color: 0x777d81 });
    g.box('crane', p[0], yS + 0.55, p[2], 2.4, 0.16, 2.4, c.yaw, { cut: base + 0.52, color: YEL });
  }

  // ---- machinery deck: winch drums, guards, railing
  {
    for (let k = 0; k < 2; k++) {
      const p = P(-1.6 - k * 1.5, 0, 0);
      g.box('crane', p[0], yS + 0.72, p[2], 1.1, 0.7, 1.3, c.yaw, {
        cut: base + 0.54,
        color: 0xcfd2ce,
        pivot: 'bottom',
      });
      const q = P(-1.6 - k * 1.5, 0, 0);
      g.box('steel', q[0], yS + 1.4, q[2], 0.5, 0.5, 0.5, c.yaw, { cut: base + 0.54, color: DARK });
    }
    // engine hood
    const e = P(-0.4, 0, 1.5);
    g.box('crane', e[0], yS + 0.7, e[2], 1.8, 1.1, 1.1, c.yaw, {
      cut: base + 0.55,
      color: YEL_D,
      pivot: 'bottom',
    });
    // railing round the deck
    for (const [ax, az] of [
      [-3.4, 1.9],
      [-3.4, -1.9],
      [1.9, -1.9],
    ] as [number, number][]) {
      for (const hh of [0.5, 1.0]) {
        const a = P(ax, yS + 0.6 + hh, az);
        g.beam('steel', [a[0], a[1], a[2]], [a[0], a[1], a[2]], 0.04, { cut: base + 0.55, color: STEEL_D });
      }
    }
    for (let k = 0; k < 7; k++) {
      for (const hh of [0.5, 1.0]) {
        const a = P(-3.4 + k * 0.55, yS + 0.6 + hh, 1.9);
        const b = P(-3.4 + (k + 1) * 0.55, yS + 0.6 + hh, 1.9);
        g.beam('steel', [a[0], a[1], a[2]], [b[0], b[1], b[2]], 0.04, { cut: base + 0.55, color: STEEL_D });
      }
      const pa = P(-3.4 + k * 0.55, yS + 0.6, 1.9);
      g.beam('steel', [pa[0], yS + 0.6, pa[2]], [pa[0], yS + 1.6, pa[2]], 0.045, {
        cut: base + 0.55,
        color: YEL,
      });
    }
  }

  // ---- cab
  {
    const p = P(2.15, 0, 0.55);
    g.box('crane', p[0], yS + 1.1, p[2], 1.6, 1.9, 1.8, c.yaw, {
      cut: base + 0.54,
      color: CAB,
      pivot: 'bottom',
    });
    // glazed band, door and a grab rail
    const q = P(2.98, 0, 0.55);
    g.box('crane', q[0], yS + 1.5, q[2], 0.09, 1.2, 1.5, c.yaw, {
      cut: base + 0.55,
      color: 0x8fb3bd,
      pivot: 'bottom',
    });
    const r = P(2.15, 0, 1.47);
    g.box('crane', r[0], yS + 1.5, r[2], 1.35, 1.05, 0.09, c.yaw, {
      cut: base + 0.55,
      color: 0x8fb3bd,
      pivot: 'bottom',
    });
    const d = P(1.35, 0, 0.55);
    g.box('crane', d[0], yS + 1.18, d[2], 0.1, 1.7, 0.9, c.yaw, {
      cut: base + 0.55,
      color: 0xcfcabf,
      pivot: 'bottom',
    });
    g.box('crane', p[0], yS + 3.05, p[2], 1.7, 0.12, 1.9, c.yaw, { cut: base + 0.55, color: YEL });
  }

  // ---- A-frame head + pendants + sensors
  const yH = yS + c.head;
  {
    const top = P(0, 0, 0);
    for (const [lx, lz] of [
      [1.55, 0],
      [-1.55, 0],
      [0, 1.55],
      [0, -1.55],
    ] as [number, number][]) {
      const a = P(lx, yS + 1.6, lz);
      g.beam('crane', [a[0], yS + 1.6, a[2]], [top[0], yH, top[2]], 0.22, { cut: base + 0.56, color: YEL });
      // mid bracing
      const m = P(lx * 0.55, yS + (c.head * 0.55) + 1.6, lz * 0.55);
      const a2 = P(lx * 0.55, yS + 1.6 + c.head * 0.45, lz * 0.55);
      void m;
      g.beam('crane', [a2[0], a2[1], a2[2]], [a2[0], a2[1] + 0.9, a2[2]], 0.08, {
        cut: base + 0.57,
        color: YEL_D,
      });
    }
    // pendant bars, doubled
    for (const s of [-1, 1]) {
      const sb = P(c.jibLen * 0.74, 0, s * 0.75);
      g.beam('crane', [top[0], yH, top[2]], [sb[0], yS + 1.5, sb[2]], 0.11, { cut: base + 0.58, color: STEEL });
      const sb2 = P(c.jibLen * 0.46, 0, s * 0.75);
      g.beam('crane', [top[0], yH - 0.6, top[2]], [sb2[0], yS + 1.5, sb2[2]], 0.08, {
        cut: base + 0.58,
        color: STEEL_D,
      });
      const cbs = P(-c.cjLen * 0.88, 0, s * 0.6);
      g.beam('crane', [top[0], yH, top[2]], [cbs[0], yS + 1.5, cbs[2]], 0.11, { cut: base + 0.58, color: STEEL });
    }
    // head platform, anemometer and aviation light
    g.box('crane', top[0], yH - 0.05, top[2], 0.7, 0.1, 0.7, c.yaw, { cut: base + 0.59, color: 0x8b9195 });
    g.beam('steel', [top[0], yH, top[2]], [top[0], yH + 1.4, top[2]], 0.05, { cut: base + 0.6, color: STEEL_D });
    for (let k = 0; k < 3; k++) {
      const a = k * 2.1;
      g.beam('steel', [top[0], yH + 1.4, top[2]], [top[0] + Math.cos(a) * 0.3, yH + 1.42, top[2] + Math.sin(a) * 0.3], 0.03, {
        cut: base + 0.6,
        color: STEEL_D,
      });
    }
    g.box('light', top[0], yH + 0.2, top[2], 0.3, 0.3, 0.3, c.yaw, { cut: base + 0.6, color: 0xff4b2a });
  }

  // ---- jib: triangular lattice with walkway, handrail and tie bars
  {
    const nb = Math.round(c.jibLen / 1.55);
    const st = c.jibLen / nb;
    const halfW = 0.62;
    const topH = 1.35;
    const taper = (x: number) => yS + 1.5 + topH * (1 - x / c.jibLen / 1.7);
    for (let i = 0; i < nb; i++) {
      const x0 = i * st;
      const x1 = (i + 1) * st;
      for (const s of [-1, 1]) {
        const a = P(x0, yS + 1.5, s * halfW);
        const b = P(x1, yS + 1.5, s * halfW);
        g.beam('crane', [a[0], yS + 1.5, a[2]], [b[0], yS + 1.5, b[2]], 0.14, { cut: base + 0.58, color: YEL });
        const ta = P(x0, taper(x0), 0);
        const tb = P(x1, taper(x1), 0);
        if (i === 0) g.beam('crane', [a[0], yS + 1.5, a[2]], [ta[0], ta[1], ta[2]], 0.1, { cut: base + 0.58, color: STEEL });
        g.beam('crane', [ta[0], ta[1], ta[2]], [tb[0], tb[1], tb[2]], 0.12, { cut: base + 0.58, color: YEL });
        g.beam('crane', [tb[0], tb[1], tb[2]], [b[0], yS + 1.5, b[2]], 0.09, { cut: base + 0.58, color: YEL_D });
        g.beam('crane', [b[0], yS + 1.5, b[2]], [tb[0], tb[1], tb[2]], 0.07, { cut: base + 0.58, color: YEL_D });
        // walkway handrail on the outer side
        const hr0 = P(x0, yS + 2.55, s * halfW);
        const hr1 = P(x1, yS + 2.55, s * halfW);
        g.beam('steel', [hr0[0], hr0[1], hr0[2]], [hr1[0], hr1[1], hr1[2]], 0.05, { cut: base + 0.59, color: ACC });
        if (i % 2 === 0) {
          const pr = P(x0, yS + 1.5, s * halfW);
          g.beam('steel', [pr[0], yS + 1.5, pr[2]], [hr0[0], yS + 2.55, hr0[2]], 0.045, {
            cut: base + 0.59,
            color: YEL,
          });
        }
      }
      const f0 = P(x0, yS + 1.5, -halfW);
      const f1 = P(x0, yS + 1.5, halfW);
      g.beam('crane', [f0[0], yS + 1.5, f0[2]], [f1[0], yS + 1.5, f1[2]], 0.07, { cut: base + 0.58, color: YEL_D });
      // walkway grating between the chords
      if (i % 2 === 0) {
        const w0 = P(x0, yS + 1.58, -halfW + 0.1);
        const w1 = P(x1, yS + 1.58, halfW - 0.1);
        g.box('crane', (w0[0] + w1[0]) / 2, yS + 1.58, (w0[2] + w1[2]) / 2, st * 0.95, 0.05, halfW * 1.7, c.yaw, {
          cut: base + 0.59,
          color: 0x6f757a,
        });
      }
    }
    // jib tip: end stop, sheave and obstruction light
    {
      const tip = P(c.jibLen, 0, 0);
      const t0 = P(c.jibLen - 0.5, yS + 1.5, 0);
      g.beam('steel', [tip[0], yS + 1.2, tip[2]], [tip[0], yS + 2.2, tip[2]], 0.1, {
        cut: base + 0.6,
        color: YEL,
      });
      g.box('steel', t0[0], yS + 1.8, t0[2], 0.5, 0.5, 0.3, c.yaw, { cut: base + 0.6, color: DARK });
      g.box('light', tip[0], yS + 2.3, tip[2], 0.26, 0.26, 0.26, c.yaw, { cut: base + 0.6, color: 0xff4b2a });
    }
  }

  // ---- counter jib + counterweights + hoist winch platform
  {
    const nb = Math.round(c.cjLen / 1.8);
    const st = c.cjLen / nb;
    for (let i = 0; i < nb; i++) {
      const x0 = -i * st;
      const x1 = -(i + 1) * st;
      for (const s of [-1, 1]) {
        const a = P(x0, yS + 1.5, s * 0.72);
        const b = P(x1, yS + 1.5, s * 0.72);
        g.beam('crane', [a[0], yS + 1.5, a[2]], [b[0], yS + 1.5, b[2]], 0.13, { cut: base + 0.58, color: YEL });
        g.beam('crane', [b[0], yS + 1.5, b[2]], [b[0], yS + 0.55, b[2]], 0.08, { cut: base + 0.58, color: YEL_D });
        // handrail
        const hr0 = P(x0, yS + 2.4, s * 0.72);
        const hr1 = P(x1, yS + 2.4, s * 0.72);
        g.beam('steel', [hr0[0], hr0[1], hr0[2]], [hr1[0], hr1[1], hr1[2]], 0.045, { cut: base + 0.59, color: YEL });
        if (i % 2 === 0) {
          const pr = P(x0, yS + 1.5, s * 0.72);
          g.beam('steel', [pr[0], yS + 1.5, pr[2]], [hr0[0], yS + 2.4, hr0[2]], 0.04, { cut: base + 0.59, color: YEL });
        }
      }
      const c0 = P(x0, yS + 0.55, 0);
      const c1 = P(x1, yS + 0.55, 0);
      g.beam('crane', [c0[0], yS + 0.55, c0[2]], [c1[0], yS + 0.55, c1[2]], 0.1, { cut: base + 0.58, color: STEEL_D });
      const pm = P((x0 + x1) / 2, yS + 0.58, 0);
      g.box('crane', pm[0], yS + 0.58, pm[2], st * 0.95, 0.06, 1.6, c.yaw, { cut: base + 0.58, color: 0x7d8286 });
    }
    // counterweight slabs with visible joints and a retaining rail
    for (let k = 0; k < 5; k++) {
      const p = P(-c.cjLen * 0.84 + k * 0.02, 0, 0);
      g.box('crane', p[0], yS + 0.2, p[2], 1.05, 1.3, 2.45, c.yaw, {
        cut: base + 0.6,
        color: 0xa8a49a + k * 0x040404,
        pivot: 'bottom',
      });
    }
    for (const s of [-1, 1]) {
      const g0 = P(-c.cjLen * 0.9, 0, s * 1.25);
      const g1 = P(-c.cjLen * 0.3, 0, s * 1.25);
      g.beam('steel', [g0[0], yS + 1.7, g0[2]], [g1[0], yS + 1.7, g1[2]], 0.05, { cut: base + 0.6, color: ACC });
    }
    // hoist winch housing
    const w = P(-c.cjLen * 0.5, 0, 0);
    g.box('crane', w[0], yS + 0.75, w[2], 2.3, 1.3, 1.9, c.yaw, {
      cut: base + 0.6,
      color: 0xcfd2ce,
      pivot: 'bottom',
    });
    g.box('steel', w[0], yS + 1.4, w[2], 1.2, 0.45, 0.9, c.yaw, { cut: base + 0.6, color: DARK });
  }

  // ---- trolley, fall rope, sheave block, hook
  {
    const tx = c.jibLen * 0.46;
    const tp = P(tx, yS + 1.5, 0);
    g.box('crane', tp[0], yS + 1.86, tp[2], 1.15, 0.32, 1.15, c.yaw, { cut: base + 0.62, color: 0x8b9195 });
    // trolley wheels
    for (const s of [-1, 1]) {
      for (const dx of [-0.35, 0.35]) {
        const wpos = P(tx + dx, yS + 1.62, s * 0.62);
        g.box('steel', wpos[0], yS + 1.62, wpos[2], 0.2, 0.2, 0.12, c.yaw, { cut: base + 0.62, color: DARK });
      }
    }
    const hy = 34;
    const hp = P(tx, 0, 0);
    // two falls
    for (const s of [-0.08, 0.08]) {
      const a = P(tx + s, 0, 0);
      const b = P(tx + s, 0, 0);
      g.beam('crane', [a[0], yS + 1.7, a[2]], [b[0], hy + 1.1, b[2]], 0.05, {
        cut: base + 0.63,
        color: 0x3d4145,
      });
    }
    // head sheave + block
    g.box('crane', hp[0], hy, hp[2], 0.62, 0.95, 0.62, c.yaw, {
      cut: base + 0.64,
      color: YEL,
      pivot: 'bottom',
    });
    g.box('steel', hp[0], hy + 0.5, hp[2], 0.66, 0.16, 0.66, c.yaw, { cut: base + 0.64, color: DARK });
    g.box('steel', hp[0], hy - 0.5, hp[2], 0.14, 0.3, 0.14, c.yaw, { cut: base + 0.64, color: 0x9aa0a4 });
    // hook
    g.beam('steel', [hp[0], hy - 0.6, hp[2]], [hp[0], hy - 1.1, hp[2]], 0.12, { cut: base + 0.64, color: 0xb0b6ba });
    g.box('steel', hp[0], hy - 1.25, hp[2], 0.3, 0.22, 0.1, c.yaw, { cut: base + 0.64, color: 0xb0b6ba });
    // slung rebar bundle
    g.box('site', hp[0], hy - 2.9, hp[2], 5.2, 0.5, 0.9, c.yaw + 0.12, { cut: base + 0.65, color: 0x8a5a45 });
    for (const s of [-1, 1]) {
      const s0 = P(tx + s * 0.2, 0, 0);
      const s1 = P(tx + s * 1.6, 0, 0);
      g.beam('site', [s0[0], hy - 1.2, s0[2]], [s1[0], hy - 2.7, s1[2]], 0.04, {
        cut: base + 0.65,
        color: 0x4a4d50,
      });
    }
  }
}
