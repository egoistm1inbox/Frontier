import { Geo } from '../core/geo';
import { HERO, TOP_Y, cutFacade, cutStruct, levelY, volumeAt } from '../hero';

const TUBE = 0.048;
const STEEL = 0xb4b9bd;
const STEEL_D = 0x9aa0a5;
const BOARD = 0x8e7452;

interface Face {
  /** outward normal axis */
  ax: 'x' | 'z';
  sign: 1 | -1;
  /** half extent of the facade plane on the normal axis */
  half: number;
  /** half extent along the face */
  halfAlong: number;
  len: number;
}

function faces(hw: number, hd: number): Face[] {
  return [
    { ax: 'z', sign: 1, half: hd, halfAlong: hw, len: hw * 2 },
    { ax: 'z', sign: -1, half: hd, halfAlong: hw, len: hw * 2 },
    { ax: 'x', sign: 1, half: hw, halfAlong: hd, len: hd * 2 },
    { ax: 'x', sign: -1, half: hw, halfAlong: hd, len: hd * 2 },
  ];
}

/** point on a face: t along the face (-1..1 by halfAlong), d out from facade */
function pt(f: Face, t: number, y: number, d: number): [number, number, number] {
  if (f.ax === 'z') return [t * f.halfAlong, y, f.sign * (f.half + d)];
  return [f.sign * (f.half + d), y, t * f.halfAlong];
}

export interface RingCfg {
  hw: number;
  hd: number;
  y0: number;
  y1: number;
  bay?: number;
  lift?: number;
  dInner?: number;
  dOuter?: number;
  topCut?: number;
  net?: boolean;
  /** wrap only these face indices */
  only?: number[];
}

/** progress at which a scaffold lift at height y exists */
export function cutLift(y: number) {
  return 0.09 + (y / TOP_Y) * 0.63;
}

/**
 * One stepped band of independent tied scaffold: two rows of standards,
 * ledgers at every lift, transoms on every standard, guard rails, toe boards,
 * deck boards, face bracing and pull-out ties into the slab edge.
 */
export function scaffoldRing(g: Geo, c: RingCfg) {
  const bay = c.bay ?? 2.45;
  const lift = c.lift ?? 2.0;
  const dI = c.dInner ?? 0.85;
  const dO = c.dOuter ?? 1.75;
  const fs = faces(c.hw, c.hd);
  const rnd = (a: number, b: number) => a + Math.random() * (b - a);

  for (let fi = 0; fi < 4; fi++) {
    if (c.only && !c.only.includes(fi)) continue;
    const f = fs[fi];
    const n = Math.max(1, Math.round(f.len / bay));
    const step = f.len / n;
    const ts: number[] = [];
    for (let k = 0; k <= n; k++) ts.push(-1 + (k / n) * 2);

    const cut0 = cutLift(c.y0);

    // ---- standards, two rows, full height (they are erected first)
    for (const t of ts) {
      const yTop = c.y1;
      for (const d of [dI, dO]) {
        const a = pt(f, t, c.y0, d);
        const b = pt(f, t, yTop, d);
        g.beam('steel', [a[0], c.y0, a[2]], [b[0], yTop, b[2]], TUBE, {
          cut: cut0,
          color: rnd(0.0, 1) > 0.6 ? STEEL : STEEL_D,
          pivot: 'bottom',
        });
      }
      // base jack + sole board
      const b = pt(f, t, c.y0, dI);
      g.box('steel', b[0], c.y0 - 0.12, b[2], 0.14, 0.12, 0.14, 0, { cut: cut0, color: 0x8d9398 });
      g.box('timber', b[0], c.y0 - 0.16, b[2], 0.26, 0.06, 0.7, 0, { cut: cut0, color: 0x6d5539 });
    }

    // ---- per lift
    const y1 = Math.min(c.y1, c.topCut ?? c.y1);
    for (let y = c.y0 + lift; y <= y1 + 1e-6; y += lift) {
      const cut = cutLift(y - lift);
      const dents = ts.map((t) => pt(f, t, y, 0));

      // ledgers (deck level), both rows
      if (c.only) {
        // still full width of the face
      }
      for (const d of [dI, dO]) {
        const a = pt(f, -1, y, d);
        const b = pt(f, 1, y, d);
        g.beam('steel', [a[0], y, a[2]], [b[0], y, b[2]], TUBE, { cut, color: STEEL });
      }
      // guardrails
      for (const d of [dO]) {
        for (const hgt of [0.52, 1.02]) {
          const a = pt(f, -1, y + hgt, d);
          const b = pt(f, 1, y + hgt, d);
          g.beam('steel', [a[0], y + hgt, a[2]], [b[0], y + hgt, b[2]], TUBE, { cut, color: STEEL_D });
        }
      }
      // transoms on every standard
      for (const t of ts) {
        const a = pt(f, t, y, dI);
        const b = pt(f, t, y, dO);
        g.beam('steel', [a[0], y - TUBE / 2, a[2]], [b[0], y - TUBE / 2, b[2]], TUBE, { cut, color: STEEL });
      }
      // course of deck boards: 3 boards wide, each split at a joint every
      // couple of bays, with the odd board missing on the working edge
      const nSeg = Math.max(2, Math.round(f.len / 4.6));
      for (let k = 0; k < nSeg; k++) {
        const t0 = -1 + (k / nSeg) * 2;
        const t1 = -1 + ((k + 1) / nSeg) * 2;
        for (let bd = 0; bd < 3; bd++) {
          const dd = dI + 0.13 + bd * 0.26;
          const tone = BOARD + ((k * 3 + bd) % 4) * 0x080605;
          const p0 = pt(f, t0 + 0.006, y, dd);
          const p1 = pt(f, t1 - 0.006, y, dd);
          g.beam('timber', [p0[0], y + 0.02, p0[2]], [p1[0], y + 0.02, p1[2]], 0.235, {
            cut,
            color: tone,
          });
        }
        // half boards lifted / missing on some courses
        if ((k + Math.round(y)) % 7 === 3) {
          const dd = dO - 0.18;
          const p0 = pt(f, t0 + 0.006, y, dd);
          const p1 = pt(f, (t0 + t1) / 2, y, dd);
          g.beam('timber', [p0[0], y + 0.02, p0[2]], [p1[0], y + 0.02, p1[2]], 0.235, {
            cut,
            color: BOARD - 0x0a0806,
            fall: 0.4,
          });
        }
      }
      // materials landed on the working deck: pallets of cladding, board
      // bundles, buckets — they read as a site rather than an empty cage
      if (fi < 4 && (Math.round((y - c.y0) / lift) * 7 + fi * 3) % 9 === 2) {
        const t = ts[Math.min(ts.length - 1, 3 + (fi % 3))];
        const p = pt(f, t, y, (dI + dO) / 2);
        const kind = (Math.round(y / lift) + fi) % 3;
        if (kind === 0) {
          g.box('site', p[0], y + 0.12, p[2], 1.15, 0.16, 0.95, 0, { cut, color: 0x8a6a44 });
          g.box('site', p[0], y + 0.2, p[2], 1.05, 0.5, 0.85, 0, {
            cut,
            color: 0x9aa0a2,
            pivot: 'bottom',
          });
        } else if (kind === 1) {
          g.box('timber', p[0], y + 0.16, p[2], 1.2, 0.22, 0.9, 0, { cut, color: 0x9d7b4b });
        } else {
          g.box('site', p[0], y + 0.1, p[2], 0.55, 0.5, 0.55, 0, {
            cut,
            color: 0x2f4d63,
            pivot: 'bottom',
          });
        }
      }
      // toe board
      {
        const p0 = pt(f, -1, y, dO - 0.05);
        const p1 = pt(f, 1, y, dO - 0.05);
        g.beam('timber', [p0[0], y + 0.1, p0[2]], [p1[0], y + 0.1, p1[2]], 0.2, {
          cut,
          color: 0x8d6c43,
        });
      }
      // face bracing, every third bay, alternating direction per lift
      const flip = Math.round(y / lift) % 2 === 0 ? 1 : -1;
      for (let k = 0; k + 1 < ts.length; k += 3) {
        const t0 = ts[k];
        const t1 = ts[Math.min(ts.length - 1, k + 1)];
        const a = pt(f, t0, y - lift, dO);
        const b = pt(f, t1, y, dO);
        const s = flip > 0 ? a : b;
        const e = flip > 0 ? b : a;
        g.beam('steel', [s[0], s[1], s[2]], [e[0], e[1], e[2]], TUBE * 1.05, {
          cut,
          color: 0x9fa6ab,
        });
      }
      void dents;
      // wall tie every second standard, every second lift
      if (Math.round((y - c.y0) / lift) % 2 === 0) {
        for (let k = 0; k < ts.length; k += 2) {
          const a = pt(f, ts[k], y - 0.6, dI);
          const b = pt(f, ts[k], y - 0.6, -0.12);
          g.beam('steel', [a[0], y - 0.6, a[2]], [b[0], y - 0.6, b[2]], TUBE * 0.8, {
            cut,
            color: 0x8f9599,
          });
        }
      }
    }

    // ---- access ladder in one bay
    if (fi === 0) {
      for (let y = c.y0 + lift; y < y1; y += lift) {
        const a = pt(f, -0.55, y, dI + 0.35);
        g.beam('steel', [a[0], y, a[2]], [a[0], y + lift, a[2]], 0.04, { cut: cutLift(y), color: 0x8b9195 });
        for (let r = 0; r < 5; r++) {
          const yy = y + 0.18 + r * 0.38;
          const p0 = pt(f, -0.58, yy, dI + 0.18);
          const p1 = pt(f, -0.58, yy, dI + 0.52);
          g.beam('steel', [p0[0], yy, p0[2]], [p1[0], yy, p1[2]], 0.032, { cut: cutLift(y), color: 0x9aa0a4 });
        }
      }
    }

    // ---- debris netting outside the outer row
    if (c.net) {
      const netFrom = c.y0 + lift * 2;
      for (let y = netFrom; y < y1; y += lift) {
        const cut = cutLift(y);
        const dd = dO + 0.1;
        const p0 = pt(f, -1, y, dd);
        const p1 = pt(f, 1, y, dd);
        const facing = f.ax === 'z' ? (f.sign > 0 ? 'pz' : 'nz') : f.sign > 0 ? 'px' : 'nx';
        const mx = (p0[0] + p1[0]) / 2;
        const mz = (p0[2] + p1[2]) / 2;
        if (f.ax === 'z')
          g.panel('net', mx, y + lift / 2, mz, f.len - 0.2, lift - 0.02, facing as 'pz', {
            cut,
            color: 0xd9dee1,
          });
        else
          g.panel('net', mx, y + lift / 2, mz, f.len - 0.2, lift - 0.02, facing as 'px', {
            cut,
            color: 0xd9dee1,
          });
      }
    }
  }
}

/**
 * The scaffold as erected: it follows the massing, stepping back at each
 * setback, and it runs to a working level a few floors above the facade.
 */
export function buildScaffold(g: Geo) {
  const v0 = HERO.volumes[0];
  const v1 = HERO.volumes[1];
  // base volume, full wrap, two rows
  scaffoldRing(g, { hw: v0.w / 2, hd: v0.d / 2, y0: 0, y1: levelY(v0.floors), net: true });
  // the wrap steps back with the massing and keeps climbing
  const yb = levelY(v0.floors);
  scaffoldRing(g, { hw: v1.w / 2, hd: v1.d / 2, y0: yb, y1: 102, net: true });
}

/**
 * Reference facade treatments. These are the finished facade installations
 * being hung behind the scaffold: orange GRC portal frames, terracotta
 * baguette screen, white render with terracotta reveals, and a run of timber
 * battens. Placed on the +Z elevation of the base volume.
 */
export function buildScreens(g: Geo) {
  const v0 = HERO.volumes[0];
  const zf = v0.d / 2;
  const out = 0.42;
  const ORANGE = 0xb96540;
  const TERRA = 0xa9502d;
  const RENDER = 0xe4dfd3;

  // ---- terracotta baguette screen: floors 3-4, right hand third
  for (let fl = 3; fl <= 4; fl++) {
    const y0 = levelY(fl) + 0.3;
    const cut = cutFacade(fl) + 0.02;
    const x0 = 3.5;
    const x1 = 12.5;
    for (let x = x0; x <= x1; x += 0.22) {
      g.box('clad', x, y0, zf + out - 0.06, 0.11, HERO.floorH - 0.55, 0.16, 0, {
        cut,
        color: TERRA + ((Math.round(x * 3) % 3) * 0x050201),
        fall: 0.25 + Math.random() * 0.5,
        pivot: 'bottom',
      });
    }
    // angled fluted returns at both ends
    for (const ex of [x0 - 0.22, x1 + 0.22]) {
      g.box('clad', ex, y0, zf + out - 0.1, 0.3, HERO.floorH - 0.55, 0.34, 0, {
        cut,
        color: 0x8d4426,
        pivot: 'bottom',
        fall: 0.3 + Math.random() * 0.5,
      });
    }
  }

  // ---- orange GRC portal frames: floors 5-7, left third
  for (let fl = 5; fl <= 7; fl++) {
    const yb = levelY(fl);
    const yt = yb + HERO.floorH;
    const cut = cutFacade(fl) + 0.02;
    for (let x = -12.6; x <= -2; x += 3.55) {
      // jamb
      g.box('clad', x - 0.26, yb, zf + out, 0.52, HERO.floorH, 0.5, 0, {
        cut,
        color: ORANGE,
        pivot: 'bottom',
        fall: 0.3 + Math.random() * 0.5,
      });
      // arched head, built from small voussoir blocks
      const segs = 13;
      for (let s2 = 0; s2 <= segs; s2++) {
        const a = (s2 / segs) * Math.PI;
        const yy = yt - 1.05 + Math.sin(a) * 0.85;
        const xx = x - 0.26 + Math.cos(a) * 0.9;
        g.box('clad', xx + 0.9, yy, zf + out, 0.26, 0.26, 0.5, 0, {
          cut,
          color: ORANGE,
          fall: 0.3 + Math.random() * 0.5,
        });
      }
      // sill
      g.box('clad', x + 0.9, yb + 0.04, zf + out + 0.04, 2.4, 0.16, 0.6, 0, { cut, color: 0xb45f34, fall: 0.35 + Math.random() * 0.4 });
    }
  }

  // ---- white render with terracotta reveals: floors 2-3, left of centre
  for (let fl = 2; fl <= 3; fl++) {
    const yb = levelY(fl);
    const cut = cutFacade(fl) + 0.015;
    for (let x = -13.4; x <= -6; x += 2.6) {
      g.box('clad', x, yb + 0.32, zf + out - 0.02, 2.6, HERO.floorH - 0.95, 0.18, 0, {
        cut,
        color: RENDER,
        pivot: 'bottom',
        fall: 0.3 + Math.random() * 0.45,
      });
    }
  }

  // ---- fluted terracotta fins with boxed reveals: floors 8-9, right
  for (let fl = 8; fl <= 9; fl++) {
    const yb = levelY(fl);
    const cut = cutFacade(fl) + 0.02;
    for (let x = 1.2; x <= 13.5; x += 0.31) {
      g.box('clad', x, yb + 0.28, zf + out + 0.1, 0.13, HERO.floorH - 0.75, 0.42, 0, {
        cut,
        color: x % 1.24 < 0.62 ? 0xb9603a : 0xa8542f,
        pivot: 'bottom',
        fall: 0.28 + Math.random() * 0.5,
      });
    }
  }

  // ---- timber batten screen, ground to first floor (hoarding-ish screen wall)
  for (let x = -14.5; x <= -8; x += 0.26) {
    g.box('timber', x, 0.1, zf + 1.05, 0.11, 3.6, 0.14, 0, {
      cut: 0.14,
      color: 0x9a7443 + ((Math.round(x * 5) % 3) * 0x080604),
      pivot: 'bottom',
    });
  }
}

/** freestanding birdcage scaffold in the site compound + loading tower */
export function buildSiteScaffold(g: Geo) {
  // materials hoist tower on the -Z elevation
  const hw = 0.9;
  const y1 = 60;
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      g.beam('steel', [sx * hw - 18, 0, -15 + sz * hw], [sx * hw - 18, y1, -15 + sz * hw], 0.09, {
        cut: 0.1,
        color: 0xb0b6ba,
        pivot: 'bottom',
      });
    }
  for (let y = 2; y <= y1; y += 2) {
    const c = cutLift(y);
    for (const sz of [-1, 1]) {
      g.beam('steel', [-19, y, -15 + sz * hw], [-17, y, -15 + sz * hw], 0.07, { cut: c, color: 0x9ea5a9 });
    }
    for (const sx of [-1, 1]) {
      g.beam('steel', [-18 + sx * hw, y, -16], [-18 + sx * hw, y, -14], 0.07, { cut: c, color: 0x9ea5a9 });
    }
    // diagonal lacing
    g.beam('steel', [-19, y - 2, -15 - hw], [-17, y, -15 - hw], 0.06, { cut: c, color: 0x9ea5a9 });
    g.beam('steel', [-17, y - 2, -15 + hw], [-19, y, -15 + hw], 0.06, { cut: c, color: 0x9ea5a9 });
    g.beam('steel', [-18 - hw, y - 2, -16], [-18 - hw, y, -14], 0.06, { cut: c, color: 0x9ea5a9 });
  }
  // car
  g.box('crane', -18, 4, -15, 1.7, 2.4, 1.7, 0, { cut: 0.3, color: 0xd8b23a, pivot: 'bottom' });
  g.box('crane', -18, 6.4, -15, 1.4, 0.18, 1.4, 0, { cut: 0.3, color: 0x6b6f72 });
}

export function buildVolumeBands(g: Geo) {
  void g;
  void volumeAt;
  void cutStruct;
}
