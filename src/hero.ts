import { Geo } from './core/geo';

/**
 * The hero tower: a 128 m, 32 storey office building with a three step
 * massing, RC frame with shear core, unitised curtain wall, double height
 * lobby and a fully detailed plant roof.
 */
export const HERO = {
  name: 'Meridian Tower',
  floorH: 4.0,
  lobbyH: 8.0,
  volumes: [
    { w: 30, d: 26, floors: 10 },
    { w: 26, d: 22, floors: 14 },
    { w: 22, d: 18, floors: 8 },
  ],
  core: { w: 12, d: 9, oz: 1.5 },
};

export const FLOORS = HERO.volumes.reduce((a, v) => a + v.floors, 0);
export const TOP_Y = HERO.lobbyH + (FLOORS - 2) * HERO.floorH;

export function levelY(i: number) {
  return i === 0 ? 0 : HERO.lobbyH + (i - 1) * HERO.floorH;
}

/** which volume a storey belongs to */
export function volumeAt(i: number) {
  let acc = 0;
  for (const v of HERO.volumes) {
    if (i < acc + v.floors) return v;
    acc += v.floors;
  }
  return HERO.volumes[HERO.volumes.length - 1];
}

/** progress at which the frame of storey i is poured */
export function cutStruct(i: number) {
  return 0.06 + (i / FLOORS) * 0.46;
}
/** ruin threshold at which the structure of storey i is lost (top floors) */
export function damageAt(i: number) {
  // the tower comes apart from the top down; the podium largely survives
  return 0.22 + (1 - i / FLOORS) * 0.95 + Math.random() * 0.3;
}

/** progress at which the facade of storey i is hung */
export function cutFacade(i: number) {
  return 0.26 + (i / FLOORS) * 0.7;
}

const GLASS = 0x7b97a2;
const MULL = 0x3d444a;
const PANEL = 0x8d9296;
const CONC = 0xa19c91;
const CONC_DK = 0x8e897e;

export function buildTower(g: Geo) {
  const rand = (a: number, b: number) => a + Math.random() * (b - a);
  void rand;

  // ---- ground plate
  g.box('ground', 0, -0.4, 0, 4000, 0.8, 4000, 0, { color: 0x8c887d });
  g.box('asphalt', 0, -0.3, 0, 150, 0.2, 150, 0, { color: 0x43464a });
  // kerbs and paving bands
  for (const s of [-1, 1]) {
    g.box('ground', s * 34, 0.08, 0, 3.2, 0.24, 120, 0, { color: 0xb6b0a6 });
    g.box('ground', 0, 0.08, s * 34, 120, 0.24, 3.2, 0, { color: 0xb6b0a6 });
  }

  // ---- excavation sides are hidden by the hoarding; shallow pit for realism
  g.box('rubble', 0, -1.2, 0, 40, 0.4, 36, 0, { color: 0x6d6459, fall: 0.02 });

  // ---- core with lift shafts, poured storey by storey
  const cx = 0;
  const cz = HERO.core.oz;
  const cw = HERO.core.w;
  const cd = HERO.core.d;
  const wallT = 0.45;
  for (let i = 0; i < FLOORS; i++) {
    const y0 = levelY(i);
    const y1 = i === 0 ? HERO.lobbyH : y0 + HERO.floorH;
    const hh = y1 - y0;
    const c = cutStruct(i);
    const f = damageAt(i);
    g.box('concrete', cx, y0, cz - cd / 2 + wallT / 2, cw, hh, wallT, 0, { cut: c, color: CONC, pivot: 'bottom', fall: f });
    g.box('concrete', cx, y0, cz + cd / 2 - wallT / 2, cw, hh, wallT, 0, { cut: c, color: CONC, pivot: 'bottom', fall: f });
    g.box('concrete', cx - cw / 2 + wallT / 2, y0, cz, wallT, hh, cd - wallT * 2, 0, { cut: c, color: CONC_DK, pivot: 'bottom', fall: f });
    g.box('concrete', cx + cw / 2 - wallT / 2, y0, cz, wallT, hh, cd - wallT * 2, 0, { cut: c, color: CONC_DK, pivot: 'bottom', fall: f });
  }

  // ---- storeys
  for (let i = 0; i < FLOORS; i++) {
    const v = volumeAt(i);
    const y0 = levelY(i);
    const y1 = i === 0 ? HERO.lobbyH : y0 + HERO.floorH;
    const h = y1 - y0;
    const cut = cutStruct(i);
    const fac = cutFacade(i);

    // slab + edge beam
    g.box('concrete', 0, y1 - 0.16, 0, v.w, 0.32, v.d, 0, { cut, color: CONC_DK, pivot: 'bottom', fall: damageAt(i) });
  }

  // ---- perimeter columns, per storey
  for (let i = 0; i < FLOORS; i++) {
    const v = volumeAt(i);
    const y0 = levelY(i);
    const y1 = i === 0 ? HERO.lobbyH : y0 + HERO.floorH;
    const cut = cutStruct(i);
    const inset = 0.55;
    const cols: [number, number][] = [];
    const nx = Math.max(3, Math.round(v.w / 7.4));
    const nz = Math.max(3, Math.round(v.d / 7.4));
    for (let k = 0; k <= nx; k++) {
      const x = -v.w / 2 + inset + ((v.w - inset * 2) / nx) * k;
      cols.push([x, -v.d / 2 + inset], [x, v.d / 2 - inset]);
    }
    for (let k = 1; k < nz; k++) {
      const z = -v.d / 2 + inset + ((v.d - inset * 2) / nz) * k;
      cols.push([-v.w / 2 + inset, z], [v.w / 2 - inset, z]);
    }
    for (const [x, z] of cols) {
      g.box('concrete', x, y0, z, 0.68, y1 - y0, 0.68, 0, {
        cut,
        color: CONC,
        pivot: 'bottom',
        fall: damageAt(i),
      });
    }
    // interior columns on the grid, either side of the core
    for (const sx of [-1, 1]) {
      for (let k = 0; k < 2; k++) {
        const x = sx * (HERO.core.w / 2 + 2.2 + k * 6.4);
        if (Math.abs(x) > v.w / 2 - 2) continue;
        for (const z of [-v.d / 4, v.d / 4]) {
          g.box('concrete', x, y0, z, 0.6, y1 - y0, 0.6, 0, { cut, color: CONC_DK, pivot: 'bottom', fall: damageAt(i) });
        }
      }
    }
  }

  // ---- curtain wall
  for (let i = 0; i < FLOORS; i++) {
    if (i === 0) continue; // lobby handled separately
    const v = volumeAt(i);
    const y0 = levelY(i);
    const y1 = y0 + HERO.floorH;
    const cut = cutFacade(i);
    const faces: { len: number; axis: 'x' | 'z'; sign: 1 | -1 }[] = [
      { len: v.w, axis: 'z', sign: 1 },
      { len: v.w, axis: 'z', sign: -1 },
      { len: v.d, axis: 'x', sign: 1 },
      { len: v.d, axis: 'x', sign: -1 },
    ];
    for (const f of faces) {
      const half = f.axis === 'z' ? v.d / 2 : v.w / 2;
      const out = 0.1;
      const along = f.len;
      const bays = Math.max(2, Math.round(along / 3.4));
      const bw = along / bays;
      const spandrel = 0.95;
      const glassY0 = y0 + 0.34;
      const glassY1 = y1 - spandrel;
      const put = (bucket: Parameters<Geo['box']>[0], s: number, y: number, sw: number, sh: number, depth: number, outOff: number, color: number, cutV: number) => {
        const px = f.axis === 'z' ? s : f.sign * (half + outOff);
        const pz = f.axis === 'z' ? f.sign * (half + outOff) : s;
        const sx = f.axis === 'z' ? sw : depth;
        const sz = f.axis === 'z' ? depth : sw;
        g.box(bucket, px, y, pz, sx, sh, sz, 0, {
          cut: cutV,
          color,
          pivot: 'bottom',
          fall: bucket === 'clad' ? 0.34 + Math.random() * 1.05 : 2,
        });
      };
      // spandrel band — tone shifts floor to floor as panels weather
      const sp = PANEL + ((i * 7) % 5) * 0x030303;
      put('clad', 0, y1 - spandrel, along - 0.05, spandrel, 0.22, out, sp, cut);
      // vertical fin every third bay, catching light down the elevation
      for (let k = 0; k <= bays; k += 3) {
        const s = -along / 2 + k * bw;
        put('clad', s, glassY0, 0.22, glassY1 - glassY0, 0.44, out + 0.12, 0x8a8f92, cut);
      }
      // sill shadow gap
      put('clad', 0, y1 - spandrel - 0.06, along - 0.02, 0.06, 0.3, out + 0.02, 0x8b9092, cut);
      // glazing
      for (let k = 0; k < bays; k++) {
        const s = -along / 2 + (k + 0.5) * bw;
        const px = f.axis === 'z' ? s : f.sign * (half + out - 0.02);
        const pz = f.axis === 'z' ? f.sign * (half + out - 0.02) : s;
        const facing = f.axis === 'z' ? (f.sign > 0 ? 'pz' : 'nz') : f.sign > 0 ? 'px' : 'nx';
        g.panel('clad', px, (glassY0 + glassY1) / 2, pz, bw - 0.12, glassY1 - glassY0, facing, {
          cut,
          color: 0x2b3134,
          fall: 0.55 + Math.random() * 0.45,
        });
        g.panel('glass', px, (glassY0 + glassY1) / 2, pz, bw - 0.12, glassY1 - glassY0, facing, {
          cut,
          color: GLASS,
          fall: 0.22 + Math.random() * 1.15,
        });
      }
      // mullions
      for (let k = 0; k <= bays; k++) {
        const s = -along / 2 + k * bw;
        put('clad', s, glassY0, 0.1, glassY1 - glassY0, 0.26, out + 0.06, MULL, cut);
      }
      // transom
      put('clad', 0, glassY0 + (glassY1 - glassY0) * 0.62, along - 0.1, 0.07, 0.2, out + 0.03, MULL, cut);
      // head trim
      put('clad', 0, y1 - 0.1, along - 0.04, 0.1, 0.3, out + 0.04, 0x9aa0a2, cut);
    }
  }

  // ---- corner posts: a solid clad column on each corner of every volume.
  // It laps 0.36 m past both facade planes so the two elevations mitre into
  // one another instead of leaving an open notch at the corner.
  for (let i = 0; i < FLOORS; i++) {
    if (i === 0) continue;
    const v = volumeAt(i);
    const y0 = levelY(i);
    const cut = cutFacade(i);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const cx = sx * (v.w / 2 + 0.1);
        const cz = sz * (v.d / 2 + 0.1);
        g.box('clad', cx, y0, cz, 0.52, HERO.floorH, 0.52, 0, {
          cut,
          color: ((Math.round(cx) + Math.round(cz)) % 2 === 0 ? 0xa9aeb0 : 0x9ea3a5),
          pivot: 'bottom',
          fall: 0.4 + Math.random() * 0.6,
        });
        // shadow reveal either side of the post
        g.box('clad', cx - sx * 0.3, y0, cz, 0.09, HERO.floorH, 0.5, 0, {
          cut,
          color: 0x6f7477,
          pivot: 'bottom',
          fall: 0.4 + Math.random() * 0.6,
        });
        g.box('clad', cx, y0, cz - sz * 0.3, 0.5, HERO.floorH, 0.09, 0, {
          cut,
          color: 0x777c7f,
          pivot: 'bottom',
          fall: 0.4 + Math.random() * 0.6,
        });
      }
    }
  }
  // corner posts carry down through the double-height base
  {
    const v = HERO.volumes[0];
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        g.box('clad', sx * (v.w / 2 + 0.1), 0, sz * (v.d / 2 + 0.1), 0.62, HERO.lobbyH, 0.62, 0, {
          cut: cutStruct(0),
          color: 0x9a9fa1,
          pivot: 'bottom',
        });
      }
    }
  }

  // ---- roof plant, parapet and mast
  const top = HERO.volumes[HERO.volumes.length - 1];
  const y = TOP_Y;
  const rCut = 0.86;
  for (const f of [
    { len: top.w, axis: 'z' as const, sign: 1 as const },
    { len: top.w, axis: 'z' as const, sign: -1 as const },
    { len: top.d, axis: 'x' as const, sign: 1 as const },
    { len: top.d, axis: 'x' as const, sign: -1 as const },
  ]) {
    const half = f.axis === 'z' ? top.d / 2 : top.w / 2;
    const px = f.axis === 'z' ? 0 : f.sign * (half - 0.15);
    const pz = f.axis === 'z' ? f.sign * (half - 0.15) : 0;
    g.box('concrete', px, y, pz, f.axis === 'z' ? f.len : 0.3, 1.25, f.axis === 'z' ? 0.3 : f.len, 0, {
      cut: rCut,
      color: 0xc4c0b6,
      pivot: 'bottom',
    });
  }
  g.box('concrete', 0, y + 0.12, 0, top.w, 0.24, top.d, 0, { cut: rCut, color: 0xb9b4aa });
  // plant room
  g.box('concrete', -4, y + 0.12, -3, 11, 4.2, 8, 0, { cut: rCut + 0.01, color: 0xcac5ba, pivot: 'bottom' });
  g.box('clad', -4, y + 4.32, -3, 11.4, 0.2, 8.4, 0, { cut: rCut + 0.02, color: 0x9aa0a2 });
  // lift overrun
  g.box('concrete', 4.5, y + 0.12, 4.5, 6, 5.4, 5, 0, { cut: rCut + 0.01, color: 0xc6c1b6, pivot: 'bottom' });
  // cooling units
  for (let k = 0; k < 4; k++) {
    g.box('steel', 6 + (k % 2) * 2.6, y + 0.6, -6 + Math.floor(k / 2) * 2.6, 2.2, 1.1, 2.2, 0, {
      cut: rCut + 0.03,
      color: 0xa9b0b4,
      pivot: 'bottom',
    });
  }
  // mast
  g.beam('steel', [0, y + 0.2, 0], [0, y + 16, 0], 0.24, { cut: rCut + 0.04, color: 0x9aa1a6 });
  for (let k = 0; k < 3; k++) {
    g.beam('steel', [0, y + 8 + k * 2.6, 0], [0.9, y + 9.4 + k * 2.6, 0], 0.12, { cut: rCut + 0.04, color: 0x9aa1a6 });
  }
  // aviation light
  g.box('light', 0, y + 16.2, 0, 0.3, 0.3, 0.3, 0, { cut: rCut + 0.05, color: 0xff5a3c });
}
