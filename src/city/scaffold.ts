import { Geo } from '../core/geo';
import { HERO, TOP_Y, cutFacade, cutStruct, levelY, volumeAt } from '../hero';

const TUBE = 0.048;

/** Every scaffold on the site is one of these families. */
export type ScaffoldKind = 'tube' | 'system' | 'frame';

export interface ScaffoldStyle {
  kind: ScaffoldKind;
  /** standard / frame colour */
  frame: number;
  /** darker tone for secondary members */
  frameDark: number;
  /** timber board colour (ignored for steel decks) */
  board: number;
  deck: 'timber' | 'steel';
  /** steel deck / guard plate colour */
  steelDeck?: number;
  /** a braced bay every n bays */
  braceEvery?: number;
  /** debris net colour; omit for an open elevation */
  net?: number;
  /** node collars on the standards (system scaffolds) */
  collars?: boolean;
}

export const STYLES: Record<string, ScaffoldStyle> = {
  /** galvanised tube and fitting, timber boards, netted */
  tube: {
    kind: 'tube',
    frame: 0xa8aeb3,
    frameDark: 0x8f969b,
    board: 0x8e7452,
    deck: 'timber',
    braceEvery: 3,
    net: 0xb9c2c4,
  },
  /** painted blue cuplok system scaffold with steel decks */
  blue: {
    kind: 'system',
    frame: 0x5c7f9c,
    frameDark: 0x46647c,
    board: 0x6d7780,
    deck: 'steel',
    steelDeck: 0x7d8891,
    braceEvery: 4,
    collars: true,
  },
  /** green painted frame scaffold, X braced, timber boards */
  green: {
    kind: 'frame',
    frame: 0x39634d,
    frameDark: 0x2c4d3c,
    board: 0x93764f,
    deck: 'timber',
    braceEvery: 1,
  },
  /** red-oxide primed tube, open elevation, no netting */
  oxide: {
    kind: 'tube',
    frame: 0x8f5236,
    frameDark: 0x74412a,
    board: 0x9a7c52,
    deck: 'timber',
    braceEvery: 2,
  },
  /** galvanised SGB cuplok with red steel decks and red collars */
  silver: {
    kind: 'system',
    frame: 0xb6bbbe,
    frameDark: 0x9aa0a4,
    board: 0x8a3a2c,
    deck: 'steel',
    steelDeck: 0x9c3b2c,
    braceEvery: 4,
    collars: true,
    net: 0xc9cdca,
  },
  /** tube and fitting under a deep orange debris screen */
  screened: {
    kind: 'tube',
    frame: 0xa4aaae,
    frameDark: 0x8b9195,
    board: 0x8e7452,
    deck: 'timber',
    braceEvery: 3,
    net: 0xcf6b34,
  },
  /** yellow system scaffold, steel decks, netted */
  yellow: {
    kind: 'system',
    frame: 0xc2a03c,
    frameDark: 0x9d7f22,
    board: 0x6d7780,
    deck: 'steel',
    steelDeck: 0x7a848c,
    braceEvery: 3,
    collars: true,
    net: 0xc2c6bd,
  },
};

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

/** horizontal slab between two points on a face, `width` across the face */
function deckSlab(
  g: Geo,
  bucket: Parameters<Geo['plate3']>[0],
  a: [number, number, number],
  b: [number, number, number],
  width: number,
  thick: number,
  y: number,
  o: Parameters<Geo['plate3']>[5],
  f: Face,
) {
  const perp: [number, number, number] = f.ax === 'z' ? [0, 0, f.sign] : [f.sign, 0, 0];
  const cx = (a[0] + b[0]) / 2;
  const cz = (a[2] + b[2]) / 2;
  const u: [number, number, number] = [(b[0] - a[0]) / 2, 0, (b[2] - a[2]) / 2];
  const v: [number, number, number] = [perp[0] * (width / 2), 0, perp[2] * (width / 2)];
  g.plate3(bucket, [cx, y + thick / 2, cz], u, v, thick, o);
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
  style?: ScaffoldStyle;
  /** wrap only these face indices (0..3) */
  only?: number[];
}

/** progress at which a scaffold lift at height y exists */
export function cutLift(y: number) {
  return 0.09 + (y / TOP_Y) * 0.63;
}

/**
 * One band of independent tied scaffold: two rows of standards, ledgers at
 * every lift, transoms on every standard, guard rails, toe boards, decking,
 * face bracing, ties into the slab edge, access ladders and netting.
 *
 * The same generator drives the three families — tube and fitting, cuplok
 * system and X-braced frames — through ScaffoldStyle.
 */
export function scaffoldRing(g: Geo, c: RingCfg) {
  const st = c.style ?? STYLES.tube;
  const bay = c.bay ?? (st.kind === 'frame' ? 1.83 : 2.45);
  const lift = c.lift ?? 2.0;
  const dI = c.dInner ?? 0.85;
  const dO = c.dOuter ?? 1.75;
  const fs = faces(c.hw, c.hd);
  const braceEvery = st.braceEvery ?? 3;
  const tube = st.kind === 'system' ? 0.052 : TUBE;
  const rnd = (a: number, b: number) => a + Math.random() * (b - a);

  for (let fi = 0; fi < 4; fi++) {
    if (c.only && !c.only.includes(fi)) continue;
    const f = fs[fi];
    const n = Math.max(1, Math.round(f.len / bay));
    const ts: number[] = [];
    for (let k = 0; k <= n; k++) ts.push(-1 + (k / n) * 2);
    const cut0 = cutLift(c.y0);

    // ---- standards, both rows, erected first
    for (const t of ts) {
      for (const d of [dI, dO]) {
        const a = pt(f, t, c.y0, d);
        g.beam('steel', [a[0], c.y0, a[2]], [a[0], c.y1, a[2]], tube, {
          cut: cut0,
          color: rnd(0, 1) > 0.65 ? st.frame : st.frameDark,
          pivot: 'bottom',
        });
      }
      const b = pt(f, t, c.y0, dI);
      g.box('steel', b[0], c.y0 - 0.12, b[2], 0.14, 0.12, 0.14, 0, { cut: cut0, color: st.frameDark });
      const b2 = pt(f, t, c.y0, dO);
      g.box('steel', b2[0], c.y0 - 0.12, b2[2], 0.14, 0.12, 0.14, 0, { cut: cut0, color: st.frameDark });
      g.box('timber', b[0], c.y0 - 0.16, b[2], 0.26, 0.06, 0.7, 0, { cut: cut0, color: 0x6d5539 });
      g.box('timber', b2[0], c.y0 - 0.16, b2[2], 0.26, 0.06, 0.7, 0, { cut: cut0, color: 0x6d5539 });
    }

    // ---- per lift
    for (let y = c.y0 + lift; y <= c.y1 + 1e-6; y += lift) {
      const cut = cutLift(y - lift);
      const li = Math.round((y - c.y0) / lift);

      // ledgers, both rows
      for (const d of [dI, dO]) {
        const a = pt(f, -1, y, d);
        const b = pt(f, 1, y, d);
        g.beam('steel', [a[0], y, a[2]], [b[0], y, b[2]], tube, { cut, color: st.frame });
      }
      // guard rails on the outside
      const guards = st.kind === 'frame' ? [0.55, 1.05] : [0.52, 1.02];
      for (const hgt of guards) {
        const a = pt(f, -1, y + hgt, dO);
        const b = pt(f, 1, y + hgt, dO);
        g.beam('steel', [a[0], y + hgt, a[2]], [b[0], y + hgt, b[2]], tube, {
          cut,
          color: st.frameDark,
        });
      }
      // transoms on every standard
      for (const t of ts) {
        const a = pt(f, t, y, dI);
        const b = pt(f, t, y, dO);
        g.beam('steel', [a[0], y - tube / 2, a[2]], [b[0], y - tube / 2, b[2]], tube, {
          cut,
          color: st.frame,
        });
      }
      // node collars where ledger meets standard
      if (st.collars) {
        for (const t of ts) {
          for (const d of [dI, dO]) {
            const p = pt(f, t, y, d);
            g.box('steel', p[0], y, p[2], 0.1, 0.1, 0.1, 0, { cut, color: st.frameDark });
          }
        }
      }

      // ---- decking
      const nSeg = Math.max(2, Math.round(f.len / 4.6));
      if (st.deck === 'timber') {
        for (let k = 0; k < nSeg; k++) {
          const t0 = -1 + (k / nSeg) * 2;
          const t1 = -1 + ((k + 1) / nSeg) * 2;
          for (let bd = 0; bd < 4; bd++) {
            const dd = dI + 0.11 + bd * 0.22;
            const p0 = pt(f, t0 + 0.008, y, dd);
            const p1 = pt(f, t1 - 0.008, y, dd);
            deckSlab(g, 'timber', p0, p1, 0.2, 0.042, y, {
              cut,
              color: st.board + ((k * 4 + bd) % 5) * 0x070605,
            }, f);
          }
          if ((k + Math.round(y)) % 7 === 3) {
            const dd = dO - 0.2;
            const p0 = pt(f, t0 + 0.008, y, dd);
            const p1 = pt(f, (t0 + t1) / 2, y, dd);
            deckSlab(g, 'timber', p0, p1, 0.2, 0.042, y, { cut, color: st.board - 0x0a0806, fall: 0.4 }, f);
          }
        }
      } else {
        // steel system deck: battened platform plus a kick plate
        for (let k = 0; k < nSeg; k++) {
          const t0 = -1 + (k / nSeg) * 2;
          const t1 = -1 + ((k + 1) / nSeg) * 2;
          const p0 = pt(f, t0 + 0.012, y, (dI + dO) / 2);
          const p1 = pt(f, t1 - 0.012, y, (dI + dO) / 2);
          deckSlab(g, 'steel', p0, p1, dO - dI - 0.06, 0.05, y, {
            cut,
            color: (st.steelDeck ?? 0x6f7a84) + (k % 3) * 0x060606,
          }, f);
          // mesh pattern ribs across the platform
          for (let r = 0; r < 4; r++) {
            const dd = dI + 0.16 + r * 0.24;
            const r0 = pt(f, t0 + 0.06, y, dd);
            const r1 = pt(f, t1 - 0.06, y, dd);
            deckSlab(g, 'steel', r0, r1, 0.035, 0.018, y + 0.05, { cut, color: st.frameDark }, f);
          }
        }
      }
      // toe board
      {
        const p0 = pt(f, -1, y, dO - 0.06);
        const p1 = pt(f, 1, y, dO - 0.06);
        const perp: [number, number, number] = f.ax === 'z' ? [0, 0, f.sign] : [f.sign, 0, 0];
        g.plate3(
          'timber',
          [(p0[0] + p1[0]) / 2, y + 0.17, (p0[2] + p1[2]) / 2],
          [(p1[0] - p0[0]) / 2, 0, (p1[2] - p0[2]) / 2],
          [0, 0.15, 0],
          0.03,
          { cut, color: st.kind === 'frame' ? st.frameDark : 0xa8865a },
        );
        void perp;
      }

      // ---- face bracing
      const flip = li % 2 === 0 ? 1 : -1;
      if (st.kind === 'frame') {
        // X bracing across every frame bay
        for (let k = 0; k + 1 < ts.length; k += 1) {
          const t0 = ts[k];
          const t1 = ts[k + 1];
          const a = pt(f, t0, y - lift, dO);
          const b = pt(f, t1, y, dO);
          g.beam('steel', [a[0], a[1], a[2]], [b[0], b[1], b[2]], tube * 0.95, {
            cut,
            color: st.frameDark,
          });
          g.beam('steel', [b[0], y - lift, b[2]], [a[0], y, a[2]], tube * 0.95, {
            cut,
            color: st.frameDark,
          });
        }
      } else {
        for (let k = 0; k + 1 < ts.length; k += braceEvery) {
          const t0 = ts[k];
          const t1 = ts[Math.min(ts.length - 1, k + 1)];
          const a = pt(f, t0, y - lift, dO);
          const b = pt(f, t1, y, dO);
          const s = flip > 0 ? a : b;
          const e = flip > 0 ? b : a;
          g.beam('steel', [s[0], s[1], s[2]], [e[0], e[1], e[2]], tube * 1.05, {
            cut,
            color: st.frameDark,
          });
        }
      }

      // ---- wall ties into the slab edge
      if (li % 2 === 0) {
        for (let k = 0; k < ts.length; k += 2) {
          const a = pt(f, ts[k], y - 0.6, dI);
          const b = pt(f, ts[k], y - 0.6, -0.12);
          g.beam('steel', [a[0], y - 0.6, a[2]], [b[0], y - 0.6, b[2]], tube * 0.85, {
            cut,
            color: st.frameDark,
          });
        }
      }

      // ---- materials landed on the working deck
      if ((li * 7 + fi * 3) % 9 === 2) {
        const t = ts[Math.min(ts.length - 1, 3 + (fi % 3))];
        const p = pt(f, t, y, (dI + dO) / 2);
        const kind = (li + fi) % 3;
        if (kind === 0) {
          g.box('site', p[0], y + 0.12, p[2], 1.15, 0.16, 0.95, 0, { cut, color: 0x8a6a44 });
          g.box('site', p[0], y + 0.28, p[2], 1.05, 0.5, 0.85, 0, {
            cut,
            color: 0x9aa0a2,
            pivot: 'bottom',
          });
        } else if (kind === 1) {
          g.box('timber', p[0], y + 0.09, p[2], 1.2, 0.18, 0.9, 0, { cut, color: 0x9d7b4b });
        } else {
          g.box('site', p[0], y + 0.1, p[2], 0.55, 0.5, 0.55, 0, {
            cut,
            color: 0x2f4d63,
            pivot: 'bottom',
          });
        }
      }
    }

    // ---- access ladder
    if (fi === 0 || fi === 2) {
      for (let y = c.y0 + lift; y < c.y1; y += lift) {
        const a = pt(f, -0.55, y, dI + 0.35);
        g.beam('steel', [a[0], y, a[2]], [a[0], y + lift, a[2]], 0.04, {
          cut: cutLift(y),
          color: st.frameDark,
        });
        for (let r = 0; r < 5; r++) {
          const yy = y + 0.18 + r * 0.38;
          const p0 = pt(f, -0.58, yy, dI + 0.18);
          const p1 = pt(f, -0.58, yy, dI + 0.52);
          g.beam('steel', [p0[0], yy, p0[2]], [p1[0], yy, p1[2]], 0.032, {
            cut: cutLift(y),
            color: st.frameDark,
          });
        }
      }
    }

    // ---- debris netting
    if (st.net !== undefined) {
      for (let y = c.y0 + lift * 2; y < c.y1; y += lift) {
        const cut = cutLift(y);
        const dd = dO + 0.1;
        const p0 = pt(f, -1, y, dd);
        const p1 = pt(f, 1, y, dd);
        const facing = f.ax === 'z' ? (f.sign > 0 ? 'pz' : 'nz') : f.sign > 0 ? 'px' : 'nx';
        const mx = (p0[0] + p1[0]) / 2;
        const mz = (p0[2] + p1[2]) / 2;
        g.panel('net', mx, y + lift / 2, mz, f.len - 0.2, lift - 0.02, facing as 'pz', {
          cut,
          color: st.net,
        });
      }
    }
  }
}

/**
 * The wrap as erected: each elevation is a different scaffold family, so the
 * tower reads as a real site where several subcontractors are working.
 */
export function buildScaffold(g: Geo) {
  const v0 = HERO.volumes[0];
  const v1 = HERO.volumes[1];
  const yb = levelY(v0.floors);

  // podium band, elevation by elevation
  scaffoldRing(g, { hw: v0.w / 2, hd: v0.d / 2, y0: 0, y1: yb, style: STYLES.tube, only: [0] });
  scaffoldRing(g, { hw: v0.w / 2, hd: v0.d / 2, y0: 0, y1: yb, style: STYLES.blue, only: [2] });
  scaffoldRing(g, { hw: v0.w / 2, hd: v0.d / 2, y0: 0, y1: yb, style: STYLES.green, only: [1] });
  scaffoldRing(g, { hw: v0.w / 2, hd: v0.d / 2, y0: 0, y1: yb, style: STYLES.silver, only: [3] });

  // upper band wraps the whole setback with the yellow system scaffold and
  // stops at that volume's roof
  const yTop = levelY(HERO.volumes[0].floors + HERO.volumes[1].floors) - 0.4;
  scaffoldRing(g, { hw: v1.w / 2, hd: v1.d / 2, y0: yb, y1: yTop, style: STYLES.yellow });

  // the top volume is where the pour is happening: a shorter orange-screen
  // band on its lower floors, open slab and rebar above
  const v2 = HERO.volumes[2];
  const yo = levelY(v0.floors + v1.floors);
  scaffoldRing(g, {
    hw: v2.w / 2,
    hd: v2.d / 2,
    y0: yo,
    y1: yo + 12,
    style: STYLES.screened,
    dInner: 0.8,
    dOuter: 1.5,
  });
}

/** birdcage inside the double-height lobby, holding up the podium slab */
export function buildBirdcage(g: Geo) {
  const v0 = HERO.volumes[0];
  const hw = v0.w / 2 - 1.6;
  const hd = v0.d / 2 - 1.6;
  const y1 = levelY(1);
  const grid = 1.9;
  const st = STYLES.blue;
  for (let x = -hw; x <= hw + 0.01; x += grid) {
    for (let z = -hd; z <= hd + 0.01; z += grid) {
      // leave the central circulation route clear
      if (Math.abs(x) < 3.2 && Math.abs(z) < HERO.core.d / 2 + 0.8) continue;
      g.beam('steel', [x, 0, z], [x, y1, z], 0.05, { cut: 0.16, color: st.frame, pivot: 'bottom' });
    }
  }
  for (let y = 2; y <= y1; y += 2) {
    const cut = 0.16 + (y / y1) * 0.1;
    for (let z = -hd; z <= hd + 0.01; z += grid) {
      g.beam('steel', [-hw, y, z], [hw, y, z], 0.048, { cut, color: st.frameDark });
    }
    for (let x = -hw; x <= hw + 0.01; x += grid) {
      g.beam('steel', [x, y, -hd], [x, y, hd], 0.048, { cut, color: st.frameDark });
    }
  }
  // head plates on the slab underside
  for (let x = -hw; x <= hw + 0.01; x += grid * 2) {
    for (let z = -hd; z <= hd + 0.01; z += grid * 2) {
      g.box('steel', x, y1 - 0.1, z, 0.22, 0.12, 0.22, 0, { cut: 0.27, color: st.frameDark });
    }
  }
}

/** cantilever scaffold lashed over the roof edge of the top volume */
export function buildCantileverScaffold(g: Geo) {
  const v2 = HERO.volumes[HERO.volumes.length - 1];
  const y = TOP_Y;
  const st: ScaffoldStyle = {
    kind: 'tube',
    frame: 0x8f5236,
    frameDark: 0x74412a,
    board: 0x9a7c52,
    deck: 'timber',
    braceEvery: 2,
  };
  for (const [hw, hd, ax] of [
    [v2.w / 2, v2.d / 2, 'z'],
    [v2.w / 2, v2.d / 2, 'x'],
  ] as [number, number, 'x' | 'z'][]) {
    const len = ax === 'z' ? hw : hd;
    for (let t = -len + 0.6; t <= len - 0.6; t += 2.4) {
      const px = ax === 'z' ? t : hw + 0.7;
      const pz = ax === 'z' ? hd + 0.7 : t;
      const bx = ax === 'z' ? t : hw - 1.1;
      const bz = ax === 'z' ? hd - 1.1 : t;
      // needle beam over the parapet
      g.beam('steel', [bx, y + 1.3, bz], [px, y + 1.3, pz], 0.1, { cut: 0.9, color: st.frame });
      // standards
      g.beam('steel', [px, y + 1.2, pz], [px, y + 5.4, pz], 0.05, {
        cut: 0.91,
        color: st.frame,
        pivot: 'bottom',
      });
      // counterweight inside
      g.box('concrete', bx, y + 1.0, bz, 0.6, 0.55, 0.6, 0, { cut: 0.9, color: 0x9c988e, pivot: 'bottom' });
    }
    // deck + guardrail
    for (const yy of [y + 3.4, y + 4.4]) {
      const a = ax === 'z' ? [-len + 0.4, yy, hd + 0.7] : [hw + 0.7, yy, -len + 0.4];
      const b = ax === 'z' ? [len - 0.4, yy, hd + 0.7] : [hw + 0.7, yy, len - 0.4];
      g.beam('steel', a as [number, number, number], b as [number, number, number], 0.05, {
        cut: 0.92,
        color: st.frameDark,
      });
    }
    for (let k = 0; k < 4; k++) {
      const t0 = -len + 0.4 + (k * (len * 2 - 0.8)) / 4;
      const t1 = -len + 0.4 + ((k + 1) * (len * 2 - 0.8)) / 4;
      const a = ax === 'z' ? [t0, y + 3.35, hd + 0.7] : [hw + 0.7, y + 3.35, t0];
      const b = ax === 'z' ? [t1, y + 3.35, hd + 0.7] : [hw + 0.7, y + 3.35, t1];
      g.beam('timber', a as [number, number, number], b as [number, number, number], 0.9, {
        cut: 0.92,
        color: st.board,
      });
    }
  }
}

/** aluminium mobile tower parked outside the entrance */
export function buildMobileTower(g: Geo) {
  const x = 12.5;
  const z = 20;
  const st: ScaffoldStyle = {
    kind: 'frame',
    frame: 0x4f6f92,
    frameDark: 0x3c5570,
    board: 0x8d939a,
    deck: 'steel',
    steelDeck: 0x6b747b,
  };
  const w = 1.1;
  const d = 2.0;
  const h = 7.2;
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      g.beam('steel', [x + sx * w, 0.25, z + sz * d], [x + sx * w, h, z + sz * d], 0.055, {
        cut: 0.34,
        color: st.frame,
        pivot: 'bottom',
      });
      // castors
      g.box('steel', x + sx * w, 0.12, z + sz * d, 0.16, 0.16, 0.16, 0, { cut: 0.34, color: 0x2c2f32 });
    }
  for (let y = 2.1; y <= h; y += 2.1) {
    for (const sz of [-1, 1]) {
      g.beam('steel', [x - w, y, z + sz * d], [x + w, y, z + sz * d], 0.05, { cut: 0.35, color: st.frame });
    }
    for (const sx of [-1, 1]) {
      g.beam('steel', [x + sx * w, y, z - d], [x + sx * w, y, z + d], 0.05, { cut: 0.35, color: st.frame });
    }
    g.plate3(
      'steel',
      [x, y + 0.06, z],
      [w - 0.04, 0, 0],
      [0, 0, d - 0.04],
      0.05,
      { cut: 0.35, color: st.steelDeck },
    );
  }
  // diagonal bracing on the two long sides
  for (let y = 0.3; y < h - 0.1; y += 2.1) {
    g.beam('steel', [x - w, y, z - d], [x + w, y + 2.1, z - d], 0.045, { cut: 0.35, color: st.frameDark });
    g.beam('steel', [x + w, y, z + d], [x - w, y + 2.1, z + d], 0.045, { cut: 0.35, color: st.frameDark });
  }
  // guardrails at the top platform
  for (const hh of [0.5, 1.0]) {
    for (const sz of [-1, 1]) {
      g.beam('steel', [x - w, h + hh, z + sz * d], [x + w, h + hh, z + sz * d], 0.04, { cut: 0.36, color: st.frame });
    }
    for (const sx of [-1, 1]) {
      g.beam('steel', [x + sx * w, h + hh, z - d], [x + sx * w, h + hh, z + d], 0.04, { cut: 0.36, color: st.frame });
    }
  }
}

/** climbing work platform hanging on the west elevation */
export function buildMastClimber(g: Geo) {
  const v1 = HERO.volumes[2];
  const x = -(v1.w / 2 + 0.75);
  const y0 = 104;
  const y1 = 126;
  const frame = 0xb8942f;
  const dark = 0x8a6d1c;
  // guide masts
  for (const sz of [-1, 1]) {
    const z = sz * 5.4;
    g.beam('steel', [x, y0 - 10, z], [x, y1, z], 0.34, { cut: 0.62, color: frame, pivot: 'bottom' });
    for (let y = y0 - 8; y < y1; y += 1.2) {
      g.box('steel', x, y, z, 0.4, 0.12, 0.42, 0, { cut: 0.62, color: dark });
    }
  }
  // the platform, moved up the masts
  for (let k = 0; k < 3; k++) {
    const y = 106 + k * 7;
    const w = 6.4;
    // deck
    g.box('steel', x, y, 0, 1.5, 0.14, w, 0, { cut: 0.63, color: 0x6d757c });
    // rails
    for (const hh of [0.55, 1.1]) {
      for (const sz of [-1, 1]) {
        g.beam('steel', [x - 0.7, y + hh, sz * w / 2], [x + 0.7, y + hh, sz * w / 2], 0.04, {
          cut: 0.63,
          color: frame,
        });
      }
      g.beam('steel', [x - 0.7, y + hh, -w / 2], [x - 0.7, y + hh, w / 2], 0.04, { cut: 0.63, color: frame });
      g.beam('steel', [x + 0.7, y + hh, -w / 2], [x + 0.7, y + hh, w / 2], 0.04, { cut: 0.63, color: frame });
    }
    // posts
    for (const sz of [-1, 1]) {
      for (const sx of [-1, 1]) {
        g.beam('steel', [x + sx * 0.7, y, sz * w / 2], [x + sx * 0.7, y + 1.1, sz * w / 2], 0.045, {
          cut: 0.63,
          color: frame,
        });
      }
    }
    // net skirt
    g.panel('net', x - 0.75, y + 0.55, 0, w - 0.2, 1.0, 'nx', { cut: 0.64, color: 0xb9c2c4 });
  }
}

/** the completed-wrap hoist tower on the -Z elevation */
export function buildSiteScaffold(g: Geo) {
  const hw = 0.9;
  const y1 = 60;
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      g.beam('steel', [sx * hw - 18, 0, -15 + sz * hw], [sx * hw - 18, y1, -15 + sz * hw], 0.09, {
        cut: 0.1,
        color: 0x7f8890,
        pivot: 'bottom',
      });
    }
  for (let y = 2; y <= y1; y += 2) {
    const c = cutLift(y);
    for (const sz of [-1, 1]) {
      g.beam('steel', [-19, y, -15 + sz * hw], [-17, y, -15 + sz * hw], 0.07, { cut: c, color: 0x6c757d });
    }
    for (const sx of [-1, 1]) {
      g.beam('steel', [-18 + sx * hw, y, -16], [-18 + sx * hw, y, -14], 0.07, { cut: c, color: 0x6c757d });
    }
    g.beam('steel', [-19, y - 2, -15 - hw], [-17, y, -15 - hw], 0.06, { cut: c, color: 0x6c757d });
    g.beam('steel', [-17, y - 2, -15 + hw], [-19, y, -15 + hw], 0.06, { cut: c, color: 0x6c757d });
    g.beam('steel', [-18 - hw, y - 2, -16], [-18 - hw, y, -14], 0.06, { cut: c, color: 0x6c757d });
  }
  // car
  g.box('crane', -18, 4, -15, 1.7, 2.4, 1.7, 0, { cut: 0.3, color: 0xd8b23a, pivot: 'bottom' });
  g.box('crane', -18, 6.4, -15, 1.4, 0.18, 1.4, 0, { cut: 0.3, color: 0x6b6f72 });
  g.box('glass', -18, 4.3, -14.15, 1.3, 1.0, 0.06, 0, { cut: 0.31, color: 0x8fb3bd, pivot: 'bottom' });
}

/**
 * Reference facade treatments hung behind the scaffold: orange GRC portal
 * frames, terracotta baguette screen, white render with terracotta reveals,
 * fluted terracotta fins and a run of timber battens.
 */
export function buildScreens(g: Geo) {
  const v0 = HERO.volumes[0];
  const zf = v0.d / 2;
  const out = 0.42;
  const ORANGE = 0xb96540;
  const TERRA = 0xa9502d;
  const RENDER = 0xe4dfd3;

  // terracotta baguette screen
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
    for (const ex of [x0 - 0.22, x1 + 0.22]) {
      g.box('clad', ex, y0, zf + out - 0.1, 0.3, HERO.floorH - 0.55, 0.34, 0, {
        cut,
        color: 0x8d4426,
        fall: 0.3 + Math.random() * 0.5,
        pivot: 'bottom',
      });
    }
  }

  // orange GRC portals
  for (let fl = 5; fl <= 7; fl++) {
    const yb = levelY(fl);
    const yt = yb + HERO.floorH;
    const cut = cutFacade(fl) + 0.02;
    for (let x = -12.6; x <= -2; x += 3.55) {
      g.box('clad', x - 0.26, yb, zf + out, 0.52, HERO.floorH, 0.5, 0, {
        cut,
        color: ORANGE,
        fall: 0.3 + Math.random() * 0.5,
        pivot: 'bottom',
      });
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
      g.box('clad', x + 0.9, yb + 0.04, zf + out + 0.04, 2.4, 0.16, 0.6, 0, {
        cut,
        color: 0xb45f34,
        fall: 0.35 + Math.random() * 0.4,
      });
    }
  }

  // white render with terracotta reveals
  for (let fl = 2; fl <= 3; fl++) {
    const yb = levelY(fl);
    const cut = cutFacade(fl) + 0.015;
    for (let x = -13.4; x <= -6; x += 2.6) {
      g.box('clad', x, yb + 0.32, zf + out - 0.02, 2.6, HERO.floorH - 0.95, 0.18, 0, {
        cut,
        color: RENDER,
        fall: 0.3 + Math.random() * 0.45,
        pivot: 'bottom',
      });
    }
  }

  // fluted terracotta fins with boxed reveals
  for (let fl = 8; fl <= 9; fl++) {
    const yb = levelY(fl);
    const cut = cutFacade(fl) + 0.02;
    for (let x = 1.2; x <= 13.5; x += 0.31) {
      g.box('clad', x, yb + 0.28, zf + out + 0.1, 0.13, HERO.floorH - 0.75, 0.42, 0, {
        cut,
        color: x % 1.24 < 0.62 ? 0xb9603a : 0xa8542f,
        fall: 0.28 + Math.random() * 0.5,
        pivot: 'bottom',
      });
    }
  }

  // timber batten screen at ground level
  for (let x = -14.5; x <= -8; x += 0.26) {
    g.box('timber', x, 0.1, zf + 1.05, 0.11, 3.6, 0.14, 0, {
      cut: 0.14,
      color: 0x9a7443 + ((Math.round(x * 5) % 3) * 0x080604),
      pivot: 'bottom',
    });
  }
}

export function buildVolumeBands(g: Geo) {
  void g;
  void volumeAt;
  void cutStruct;
}
