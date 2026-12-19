import * as THREE from 'three';
import { Rng } from '../core/rng.js';
import { shelfRun, shelfIsland } from './shelves.js';
import { readingTable, plant, ceilingLights, sofa, rug, floorLamp } from './furniture.js';

const R = (x0, z0, x1, z1) => ({
  x0: Math.min(x0, x1),
  x1: Math.max(x0, x1),
  z0: Math.min(z0, z1),
  z1: Math.max(z0, z1),
});
const expand = (r, p) => R(r.x0 - p, r.z0 - p, r.x1 + p, r.z1 + p);
const cx = (r) => (r.x0 + r.x1) / 2;
const cz = (r) => (r.z0 + r.z1) / 2;
const wOf = (r) => r.x1 - r.x0;
const dOf = (r) => r.z1 - r.z0;

class Plan {
  constructor() {
    this.rects = [];
  }
  add(r) {
    if (r) this.rects.push(r);
  }
  blocked(r, pad = 0) {
    for (const o of this.rects) {
      if (r.x0 - pad < o.x1 && r.x1 + pad > o.x0 && r.z0 - pad < o.z1 && r.z1 + pad > o.z0) return true;
    }
    return false;
  }
  place(r, pad = 0.6) {
    if (this.blocked(r, pad)) return false;
    this.rects.push(r);
    return true;
  }
}

export function levelsFor(spec) {
  const levels = [];
  let base = spec.groundBase;
  for (let i = 0; i < spec.floors; i++) {
    const height = i === 0 ? spec.groundHeight : spec.floorHeight;
    levels.push({ index: i, base, height, ceiling: base + height - 0.44, top: base + height });
    base += height;
  }
  return levels;
}

function angleNear(a, target, tol) {
  const d = Math.abs(((a - target + Math.PI) % (Math.PI * 2)) - Math.PI);
  return d <= tol;
}

/* ================================================================== */
/*  Rectangular envelope                                              */
/* ================================================================== */

function sideGeometry(side, r) {
  if (side === 'N') return { isNS: true, fixed: r.z0, axis0: r.x0, len: wOf(r), out: -1 };
  if (side === 'S') return { isNS: true, fixed: r.z1, axis0: r.x0, len: wOf(r), out: 1 };
  if (side === 'W') return { isNS: false, fixed: r.x0, axis0: r.z0, len: dOf(r), out: -1 };
  return { isNS: false, fixed: r.x1, axis0: r.z0, len: dOf(r), out: 1 };
}

function rectFacade(b, spec, level, r, opts = {}) {
  const sides = opts.sides ?? ['N', 'S', 'W', 'E'];
  const solid = opts.solid ?? [];
  const openings = opts.openings ?? {};
  const fins = opts.fins ?? [];
  const bandBottom = level.base + 0.05;
  const bandTop = level.base + level.height - 0.44;
  const bandH = bandTop - bandBottom;
  const midY = (bandTop + bandBottom) / 2;
  const bay = spec.mullionSpacing;

  for (const side of sides) {
    const { isNS, fixed, axis0, len, out } = sideGeometry(side, r);
    const bandY = level.base - 0.24;

    if (solid.includes(side)) {
      // Opaque flank: a solid wall instead of glass.
      if (isNS) b.envBox('concrete', cx(r), midY, fixed, wOf(r) + 0.02, bandH, 0.3);
      else b.envBox('concrete', fixed, midY, cz(r), 0.3, bandH, dOf(r) + 0.02);
      if (isNS) b.envBox('concrete', cx(r), bandY, fixed + out * 0.09, wOf(r) + 0.5, 0.58, 0.26);
      else b.envBox('concrete', fixed + out * 0.09, bandY, cz(r), 0.26, 0.58, dOf(r) + 0.5);
      continue;
    }

    const pane = (a0, a1, y0, y1) => {
      const L = a1 - a0;
      if (L < 0.03 || y1 - y0 < 0.03) return;
      const c = (a0 + a1) / 2;
      if (isNS) b.envBox('glass', c, (y0 + y1) / 2, fixed + out * 0.02, L, y1 - y0, 0.035);
      else b.envBox('glass', fixed + out * 0.02, (y0 + y1) / 2, c, 0.035, y1 - y0, L);
    };

    const op = openings[side];
    if (op) {
      pane(axis0, op.center - op.width / 2, bandBottom, bandTop);
      pane(op.center + op.width / 2, axis0 + len, bandBottom, bandTop);
      pane(op.center - op.width / 2, op.center + op.width / 2, op.height, bandTop);
    } else {
      pane(axis0, axis0 + len, bandBottom, bandTop);
    }

    const count = Math.max(2, Math.round(len / bay));
    for (let i = 0; i <= count; i++) {
      const p = axis0 + (i / count) * len;
      if (isNS) b.envBox('metal', p, midY, fixed, 0.085, bandH, 0.19);
      else b.envBox('metal', fixed, midY, p, 0.19, bandH, 0.085);
    }
    if (isNS) b.envBox('metal', cx(r), bandBottom + bandH * 0.66, fixed, len, 0.06, 0.16);
    else b.envBox('metal', fixed, bandBottom + bandH * 0.66, cz(r), 0.16, 0.06, len);

    if (fins.includes(side)) {
      const step = spec.fins.spacing;
      const n = Math.max(2, Math.floor(len / step));
      const depth = spec.fins.depth;
      for (let i = 0; i <= n; i++) {
        const p = axis0 + (i / n) * len;
        if (isNS) b.envBox('wood', p, midY, fixed + out * (depth / 2 + 0.06), 0.09, bandH + 0.12, depth);
        else b.envBox('wood', fixed + out * (depth / 2 + 0.06), midY, p, depth, bandH + 0.12, 0.09);
      }
    }

    if (isNS) b.envBox('concrete', cx(r), bandY, fixed + out * 0.09, wOf(r) + 0.5, 0.58, 0.26);
    else b.envBox('concrete', fixed + out * 0.09, bandY, cz(r), 0.26, 0.58, dOf(r) + 0.5);
  }
}

function rectRoof(b, top, r, hole) {
  const th = 0.5;
  const parts = [];
  if (hole) {
    if (hole.z0 > r.z0) parts.push(R(r.x0, r.z0, r.x1, hole.z0));
    if (r.z1 > hole.z1) parts.push(R(r.x0, hole.z1, r.x1, r.z1));
    if (hole.x0 > r.x0) parts.push(R(r.x0, hole.z0, hole.x0, hole.z1));
    if (r.x1 > hole.x1) parts.push(R(hole.x1, hole.z0, r.x1, hole.z1));
  } else {
    parts.push(r);
  }
  for (const p of parts) b.roofBox('concrete', cx(p), top - th / 2, cz(p), wOf(p), th, dOf(p));

  if (hole) {
    const hw = wOf(hole) + 1.1;
    const hd = dOf(hole) + 1.1;
    b.roofBox('metal', cx(hole), top + 0.07, hole.z0 - 0.45, hw, 0.18, 0.18);
    b.roofBox('metal', cx(hole), top + 0.07, hole.z1 + 0.45, hw, 0.18, 0.18);
    b.roofBox('metal', hole.x0 - 0.45, top + 0.07, cz(hole), 0.18, 0.18, hd);
    b.roofBox('metal', hole.x1 + 0.45, top + 0.07, cz(hole), 0.18, 0.18, hd);
    b.roofBox('glass', cx(hole), top + 0.19, cz(hole), hw, 0.05, hd);
    b.roofBox('metal', cx(hole) + hw * 0.2, top + 0.14, cz(hole), 0.07, 0.09, hd);
    b.roofBox('metal', cx(hole) - hw * 0.2, top + 0.14, cz(hole), 0.07, 0.09, hd);
  }

  const ph = 0.9;
  const rr = expand(r, 0.12);
  b.envBox('concrete', cx(rr), top + ph / 2, rr.z0, wOf(rr), ph, 0.28);
  b.envBox('concrete', cx(rr), top + ph / 2, rr.z1, wOf(rr), ph, 0.28);
  b.envBox('concrete', rr.x0, top + ph / 2, cz(rr), 0.28, ph, dOf(rr));
  b.envBox('concrete', rr.x1, top + ph / 2, cz(rr), 0.28, ph, dOf(rr));
  b.roofBox('concreteDark', cx(r), top + 0.05, r.z0 + 0.9, wOf(r) * 0.5, 0.1, 1.5);
}

function rectEntrance(b, level, r, centerX, doorW) {
  const zF = r.z1;
  const base = level.base;
  const ew = doorW;

  b.envBox('concrete', centerX - ew / 2 - 0.24, base + 1.85, zF + 0.3, 0.46, 3.7, 0.62);
  b.envBox('concrete', centerX + ew / 2 + 0.24, base + 1.85, zF + 0.3, 0.46, 3.7, 0.62);
  b.envBox('concrete', centerX, base + 3.82, zF + 0.3, ew + 0.96, 0.4, 0.62);

  const leaves = Math.max(2, Math.round(ew / 1.9));
  const leafW = (ew - 0.12) / leaves;
  for (let i = 0; i < leaves; i++) {
    const x = centerX - ew / 2 + 0.06 + leafW * (i + 0.5);
    b.envBox('glass', x, base + 1.6, zF - 0.06, leafW - 0.05, 3.1, 0.05);
    b.envBox('metal', x - leafW / 2, base + 1.6, zF - 0.04, 0.06, 3.15, 0.13);
  }
  b.envBox('metal', centerX + ew / 2, base + 1.6, zF - 0.04, 0.06, 3.15, 0.13);
  b.envBox('metal', centerX, base + 3.18, zF - 0.04, ew, 0.09, 0.13);

  const canopyW = ew + 2.0;
  b.envBox('concrete', centerX, base + 4.02, zF + 1.6, canopyW, 0.3, 3.2);
  b.envBox('metal', centerX, base + 3.86, zF + 3.16, canopyW, 0.08, 0.12);
  for (let i = 0; i < 4; i++) {
    b.envBox('metal', centerX - canopyW * 0.33 + (i / 3) * canopyW * 0.66, base + 3.85, zF + 2.3, 0.17, 0.05, 0.17);
  }

  const signW = Math.min(6.4, canopyW * 0.92);
  const signGeo = new THREE.PlaneGeometry(signW, signW * 0.25);
  const sign = new THREE.Mesh(signGeo, b.mats.sign);
  sign.position.set(centerX, base + 4.02, zF + 3.21);
  b.addMesh(sign, 'front');

  b.entrySteps(centerX, zF, ew + 1.3, 0, base);
}

function rectShelfWalls(b, spec, level, r, plan, opts) {
  const rng = opts.rng;
  const inset = 0.95;
  const depth = spec.shelfDepth;
  const height = Math.min(spec.shelfHeight, level.height - 1.35);
  const walls = opts.walls ?? ['N', 'S', 'W', 'E'];
  const gap = opts.entranceGap;

  for (const side of walls) {
    const g = sideGeometry(side, r);
    const a0 = g.axis0 + 0.9;
    const a1 = g.axis0 + g.len - 0.9;
    if (a1 - a0 < 1.0) continue;

    let segs;
    if (gap && side === 'S') {
      const half = gap.width / 2 + 0.2;
      segs = [
        [a0, Math.min(gap.center - half, a1)],
        [Math.max(gap.center + half, a0), a1],
      ];
    } else if (rng.chance(0.45) && a1 - a0 > 5) {
      const mid = a0 + (a1 - a0) * rng.float(0.36, 0.64);
      const g2 = rng.float(1.5, 2.3);
      segs = [
        [a0, mid - g2 / 2],
        [mid + g2 / 2, a1],
      ];
    } else {
      segs = [[a0, a1]];
    }

    for (const [s0, s1] of segs) {
      const L = s1 - s0;
      if (L < 0.9) continue;
      // The glazed front stays low so the reading room reads from the street.
      const runHeight = side === 'S' ? Math.min(height, 1.12) : height;
      let x;
      let z;
      let ry;
      if (side === 'N') {
        x = s0;
        z = r.z0 + inset;
        ry = 0;
      } else if (side === 'S') {
        x = s1;
        z = r.z1 - inset;
        ry = Math.PI;
      } else if (side === 'W') {
        x = r.x0 + inset;
        z = s1;
        ry = Math.PI / 2;
      } else {
        x = r.x1 - inset;
        z = s0;
        ry = -Math.PI / 2;
      }
      shelfRun(b, { x, z, ry, length: L, height: runHeight, depth, baseY: level.base, fill: spec.density });
    }
  }
}

function rectInterior(b, spec, level, r, hole, opts = {}) {
  const rng = opts.rng ?? b.rng;
  const base = level.base;
  const ceiling = level.ceiling;
  const plan = new Plan();
  if (hole) plan.add(expand(hole, 1.4));
  if (opts.entranceGap) {
    const g = opts.entranceGap;
    plan.add(R(g.center - g.width / 2, r.z1 - 3.4, g.center + g.width / 2, r.z1));
  }

  rectShelfWalls(b, spec, level, r, plan, opts);

  const inner = R(r.x0 + 2.5, r.z0 + 2.5, r.x1 - 2.5, r.z1 - 2.5);

  // Free-standing islands — more of them on the wide floors.
  const area = wOf(r) * dOf(r);
  const scale = Math.max(1, area / 250);
  const islands = Math.max(1, Math.round(rng.float(1.0, 2.0) * scale));
  for (let i = 0; i < islands; i++) {
    const len = rng.float(3.0, 4.8);
    const alongX = rng.chance(0.65);
    for (let attempt = 0; attempt < 14; attempt++) {
      const x = rng.float(inner.x0, inner.x1);
      const z = rng.float(inner.z0, inner.z1);
      const rect = alongX
        ? R(x - len / 2, z - 0.95, x + len / 2, z + 0.95)
        : R(x - 0.95, z - len / 2, x + 0.95, z + len / 2);
      if (!plan.place(rect, 0.8)) continue;
      shelfIsland(b, {
        x: alongX ? x - len / 2 : x,
        z: alongX ? z : z - len / 2,
        ry: alongX ? 0 : -Math.PI / 2,
        length: len,
        height: 1.95,
        depth: 0.4,
        baseY: base,
        fill: spec.density,
      });
      break;
    }
  }

  // Reading tables along the daylight
  const tables = Math.max(1, Math.round(rng.float(1.6, 2.8) * scale));
  const spots = [];
  for (const side of ['S', 'N', 'E', 'W']) {
    const g = sideGeometry(side, r);
    for (let k = 1; k <= 2; k++) {
      const t = (k / 3) * g.len + g.axis0;
      if (side === 'N') spots.push({ x: t, z: r.z0 + 3.0, ry: 0 });
      if (side === 'S') spots.push({ x: t, z: r.z1 - 3.0, ry: 0 });
      if (side === 'W') spots.push({ x: r.x0 + 3.0, z: t, ry: Math.PI / 2 });
      if (side === 'E') spots.push({ x: r.x1 - 3.0, z: t, ry: Math.PI / 2 });
    }
  }
  let placed = 0;
  for (const spot of rng.shuffle(spots)) {
    if (placed >= tables) break;
    const along = 2.4;
    const rect = spot.ry === 0
      ? R(spot.x - along / 2, spot.z - 1.15, spot.x + along / 2, spot.z + 1.15)
      : R(spot.x - 1.15, spot.z - along / 2, spot.x + 1.15, spot.z + along / 2);
    if (!plan.place(rect, 0.5)) continue;
    rug(b, { x: spot.x, z: spot.z, y: base, ry: spot.ry, w: along + 1.5, d: 2.7 });
    readingTable(b, { x: spot.x, z: spot.z, y: base, ry: spot.ry, len: along, wid: 0.95, ceilingY: ceiling });
    if (spot.ry === 0) floorLamp(b, { x: spot.x + along / 2 + 0.55, z: spot.z, y: base });
    else floorLamp(b, { x: spot.x, z: spot.z + along / 2 + 0.55, y: base });
    placed++;
  }

  if (level.index === 0) {
    for (const side of ['E', 'W']) {
      const g = sideGeometry(side, r);
      const pt = { x: side === 'E' ? r.x1 - 3.6 : r.x0 + 3.6, z: g.axis0 + g.len * 0.3 };
      if (!plan.place(R(pt.x - 1.3, pt.z - 1.3, pt.x + 1.3, pt.z + 1.3), 0.4)) continue;
      sofa(b, { x: pt.x, z: pt.z, y: base, ry: side === 'E' ? -Math.PI / 2 : Math.PI / 2, len: 2.0 });
      rug(b, { x: pt.x + (side === 'E' ? -1.7 : 1.7), z: pt.z, y: base, w: 3.2, d: 2.8 });
      break;
    }
  }

  const plants = rng.int(2, 4);
  for (let i = 0; i < plants; i++) {
    for (let attempt = 0; attempt < 8; attempt++) {
      const x = rng.float(inner.x0, inner.x1);
      const z = rng.float(inner.z0, inner.z1);
      if (!plan.place(R(x - 0.4, z - 0.4, x + 0.4, z + 0.4), 0.45)) continue;
      plant(b, { x, z, y: base, s: rng.float(0.85, 1.25) });
      break;
    }
  }

  ceilingLights(b, { rect: r, y: ceiling, spacing: 2.9, inset: 1.15, hole });
}

function rectStairs(b, levels, hole) {
  const flights = [];
  for (let i = 0; i < levels.length - 1; i++) {
    const rise = levels[i + 1].base - levels[i].base;
    const width = Math.min(1.75, dOf(hole) / 2 - 0.3);
    const run = wOf(hole) - 0.12;
    const even = i % 2 === 0;
    const z = even ? hole.z0 + width / 2 + 0.12 : hole.z1 - width / 2 - 0.12;
    const x = even ? hole.x0 + 0.06 : hole.x1 - 0.06;
    b.stairFlight(x, z, even ? 0 : Math.PI, levels[i].base, rise, run, width);
    flights.push({ i, even });
  }
  return flights;
}

function rectRailing(b, hole, y, arrive) {
  const gapW = Math.min(2.2, wOf(hole) * 0.45);
  const N = (a0, a1) => b.railing(a0, hole.z0, a1, hole.z0, y);
  const S = (a0, a1) => b.railing(a0, hole.z1, a1, hole.z1, y);
  const W = () => b.railing(hole.x0, hole.z0, hole.x0, hole.z1, y);
  const E = () => b.railing(hole.x1, hole.z0, hole.x1, hole.z1, y);
  if (!arrive) {
    N(hole.x0, hole.x1);
    S(hole.x0, hole.x1);
    W();
    E();
  } else if (arrive.even) {
    N(hole.x0, hole.x1 - gapW);
    S(hole.x0, hole.x1);
    W();
    E();
  } else {
    N(hole.x0, hole.x1);
    S(hole.x0 + gapW, hole.x1);
    W();
    E();
  }
}

function voidFascia(b, hole, y) {
  const fh = 0.44;
  b.box('wood', cx(hole), y - fh / 2, hole.z0 + 0.035, wOf(hole), fh, 0.06);
  b.box('wood', cx(hole), y - fh / 2, hole.z1 - 0.035, wOf(hole), fh, 0.06);
  b.box('wood', hole.x0 + 0.035, y - fh / 2, cz(hole), 0.06, fh, dOf(hole));
  b.box('wood', hole.x1 - 0.035, y - fh / 2, cz(hole), 0.06, fh, dOf(hole));
}

/* ================================================================== */
/*  Stacked atrium                                                    */
/* ================================================================== */

function buildStack(spec, b) {
  const rng = new Rng(`frontier/stack/${spec.seed}`);
  const levels = levelsFor(spec);
  const rects = [];

  for (let i = 0; i < levels.length; i++) {
    const w = spec.w - spec.stepShrinkW * i;
    const d = spec.d - spec.stepShrinkD * i;
    const ox = spec.stepX * i;
    const oz = spec.stepZ * i;
    rects.push(R(ox - w / 2, oz - d / 2, ox + w / 2, oz + d / 2));
  }

  const hole = R(-spec.voidW / 2, -spec.voidD / 2, spec.voidW / 2, spec.voidD / 2);
  const entranceW = Math.min(7.2, wOf(rects[0]) * 0.32);
  const entranceCenter = cx(rects[0]);
  const flights = rectStairs(b, levels, hole);
  // One blind flank gives the stacked glass something to push against.
  const solidSide = rng.pick(['E', 'W']);

  for (let i = 0; i < levels.length; i++) {
    const level = levels[i];
    const r = rects[i];

    if (i === 0) {
      b.slab(r, level.base, 0.5, 'concrete');
    } else {
      b.slabRing(r, hole, level.base, 0.44, 'concrete');
      voidFascia(b, hole, level.base);
      rectRailing(b, hole, level.base, flights.find((f) => f.i === i - 1));
    }

    rectFacade(b, spec, level, r, {
      fins: spec.fins.sides.filter((f) => f !== solidSide),
      solid: i > 0 ? [solidSide] : [],
      openings: i === 0 ? { S: { center: entranceCenter, width: entranceW, height: level.base + 3.4 } } : {},
    });

    if (i === 0) rectEntrance(b, level, r, entranceCenter, entranceW);

    rectInterior(b, spec, level, r, hole, {
      rng,
      entranceGap: i === 0 ? { center: entranceCenter, width: entranceW + 1.2 } : null,
    });
  }

  rectRoof(b, levels[levels.length - 1].top, rects[rects.length - 1], hole);
  b.box('stone', cx(rects[0]), 0.1, cz(rects[0]), wOf(rects[0]) + 2.6, 0.22, dOf(rects[0]) + 2.6);

  return {
    levels,
    rects,
    hole,
    flights,
    entrance: { x: entranceCenter, z: rects[0].z1, width: entranceW },
    lights: lightSpotsRect(levels, rects, rng),
  };
}

/* ================================================================== */
/*  Terraced pavilion                                                 */
/* ================================================================== */

function buildTerrace(spec, b) {
  const rng = new Rng(`frontier/terrace/${spec.seed}`);
  const levels = levelsFor(spec);
  const side = spec.terraceSide;
  const rects = [];

  for (let i = 0; i < levels.length; i++) {
    const x0 = -spec.w / 2 + (side > 0 ? i * spec.terraceStep : 0);
    const x1 = spec.w / 2 - (side < 0 ? i * spec.terraceStep : 0);
    rects.push(R(x0, -spec.d / 2 + i * 0.7, x1, spec.d / 2 - i * 0.7));
  }

  const hole = R(spec.voidX - spec.voidW / 2, -spec.voidD / 2, spec.voidX + spec.voidW / 2, spec.voidD / 2);
  const entranceW = Math.min(8, wOf(rects[0]) * 0.28);
  const entranceCenter = cx(rects[0]) + wOf(rects[0]) * 0.14;
  const flights = rectStairs(b, levels, hole);

  for (let i = 0; i < levels.length; i++) {
    const level = levels[i];
    const r = rects[i];

    if (i === 0) {
      b.slab(r, level.base, 0.5, 'concrete');
    } else {
      b.slabRing(r, hole, level.base, 0.44, 'concrete');
      voidFascia(b, hole, level.base);
      rectRailing(b, hole, level.base, flights.find((f) => f.i === i - 1));
    }

    rectFacade(b, spec, level, r, {
      fins: spec.fins.sides,
      solid: i > 0 ? [side > 0 ? 'W' : 'E'] : [],
      openings: i === 0 ? { S: { center: entranceCenter, width: entranceW, height: level.base + 3.4 } } : {},
    });

    if (i === 0) rectEntrance(b, level, r, entranceCenter, entranceW);

    rectInterior(b, spec, level, r, hole, {
      rng,
      walls: ['N', 'S', 'W', 'E'],
      entranceGap: i === 0 ? { center: entranceCenter, width: entranceW + 1.2 } : null,
    });

    // Terraces step back on the quiet side.
    if (i > 0) {
      const below = rects[i - 1];
      const tx0 = side > 0 ? below.x0 : r.x1;
      const tx1 = side > 0 ? r.x0 : below.x1;
      b.slab(R(tx0, below.z0, tx1, below.z1), level.base, 0.44, 'concrete');
      b.slab(R(tx0 + 0.3, below.z0 + 0.3, tx1 - 0.3, below.z1 - 0.3), level.base + 0.06, 0.12, 'stone');
      const planterX = tx0 + (tx1 - tx0) * 0.7;
      for (let k = 0; k < 4; k++) {
        const tz = below.z0 + 1.5 + k * ((dOf(below) - 3.0) / 3);
        b.cyl('ceramic', planterX, level.base + 0.34, tz, 0.95, 0.56);
        plant(b, { x: planterX, z: tz, y: level.base + 0.6, s: 0.95 });
      }
      readingTable(b, {
        x: tx0 + (tx1 - tx0) * 0.32,
        z: below.z0 + dOf(below) * 0.32,
        y: level.base + 0.12,
        ry: 0,
        len: 2.1,
        wid: 0.9,
        chairs: true,
      });
      b.railing(tx0, below.z0, tx0, below.z1, level.base, { height: 1.0 });
      b.railing(tx0, below.z0, tx1, below.z0, level.base, { height: 1.0 });
      b.railing(tx0, below.z1, tx1, below.z1, level.base, { height: 1.0 });
    }
  }

  const top = levels[levels.length - 1].top;
  const topRect = rects[rects.length - 1];
  b.roofBox('concrete', cx(topRect), top - 0.25, cz(topRect), wOf(topRect) + 0.9, 0.5, dOf(topRect) + 0.9);
  b.roofBox('concreteDark', cx(topRect), top + 0.06, cz(topRect), wOf(topRect) * 0.55, 0.14, dOf(topRect) * 0.55);
  const ph = 0.85;
  const rr = expand(topRect, 0.4);
  b.envBox('concrete', cx(rr), top + ph / 2, rr.z0, wOf(rr), ph, 0.26);
  b.envBox('concrete', cx(rr), top + ph / 2, rr.z1, wOf(rr), ph, 0.26);
  b.envBox('concrete', rr.x0, top + ph / 2, cz(rr), 0.26, ph, dOf(rr));
  b.envBox('concrete', rr.x1, top + ph / 2, cz(rr), 0.26, ph, dOf(rr));

  b.box('stone', cx(rects[0]), 0.1, cz(rects[0]), wOf(rects[0]) + 2.6, 0.22, dOf(rects[0]) + 2.6);

  return {
    levels,
    rects,
    hole,
    entrance: { x: entranceCenter, z: rects[0].z1, width: entranceW },
    lights: lightSpotsRect(levels, rects, rng),
  };
}

/* ================================================================== */
/*  Rotunda                                                           */
/* ================================================================== */

function buildRotunda(spec, b) {
  const rng = new Rng(`frontier/rotunda/${spec.seed}`);
  const levels = levelsFor(spec);
  const R0 = spec.radius;
  const voidR = spec.voidR;
  const entranceAngle = Math.PI / 2 + spec.entranceAngle;

  b.disc(R0, 0.5, spec.groundBase - 0.25, 'concrete', 'interior');

  for (let i = 0; i < levels.length; i++) {
    const level = levels[i];
    const bandBottom = level.base + 0.05;
    const bandTop = level.base + level.height - 0.44;
    const bandH = bandTop - bandBottom;
    const midY = (bandBottom + bandTop) / 2;

    if (i > 0) {
      b.annulus(R0, voidR, level.base, 0.44, 'concrete', 96, 'interior');
      const ring = new THREE.Mesh(
        new THREE.CylinderGeometry(voidR + 0.03, voidR + 0.03, 0.44, 64, 1, true),
        b.mats.wood,
      );
      ring.position.y = level.base - 0.22;
      b.addMesh(ring, 'interior');
    }

    // Glass drum in two halves, so the cutaway opens the near side.
    b.cylinderShell(R0, bandH, midY, -Math.PI / 2, Math.PI, 'glassShell', 'front', 96);
    b.cylinderShell(R0, bandH, midY, Math.PI / 2, Math.PI, 'glassShell', 'back', 96);

    // Spandrel + floor band
    b.cylinderShell(R0 + 0.05, 0.62, level.base - 0.2, 0, Math.PI * 2, 'concreteShell', 'back', 96);
    b.cylinderShell(R0 + 0.14, 0.56, level.base - 0.24, 0, Math.PI * 2, 'concreteShell', 'back', 96);

    const mull = Math.max(18, Math.round((Math.PI * 2 * R0) / spec.mullionSpacing));
    for (let k = 0; k < mull; k++) {
      const a = (k / mull) * Math.PI * 2;
      b.envBox('metal', Math.cos(a) * R0, midY, Math.sin(a) * R0, 0.1, bandH, 0.2, Math.PI / 2 - a);
    }
    for (let k = 0; k < spec.finCount; k++) {
      const a = (k / spec.finCount) * Math.PI * 2;
      const rr = R0 + spec.fins.depth / 2 + 0.1;
      b.envBox('wood', Math.cos(a) * rr, midY, Math.sin(a) * rr, 0.09, bandH + 0.1, spec.fins.depth, Math.PI / 2 - a);
    }

    // Radial shelving against the glass
    const ringR = R0 - 1.18;
    const segs = 20;
    const delta = (Math.PI * 2) / segs;
    const chord = 2 * ringR * Math.sin(delta / 2) - 0.08;
    for (let k = 0; k < segs; k++) {
      const theta = k * delta + delta / 2;
      if (angleNear(theta, entranceAngle, 0.4)) continue;
      if (k % 7 === 3) continue;
      const px = Math.cos(theta) * ringR;
      const pz = Math.sin(theta) * ringR;
      const tx = -Math.sin(theta);
      const tz = Math.cos(theta);
      shelfRun(b, {
        x: px - tx * (chord / 2),
        z: pz - tz * (chord / 2),
        ry: Math.atan2(-Math.cos(theta), -Math.sin(theta)),
        length: chord,
        height: Math.min(spec.shelfHeight, level.height - 1.35),
        depth: spec.shelfDepth,
        baseY: level.base,
        fill: spec.density,
      });
    }

    // Free-standing inner ring upstairs; a reading room on the ground floor.
    if (i > 0) {
      const innerR = R0 * 0.58;
      const innerSegs = 12;
      const d2 = (Math.PI * 2) / innerSegs;
      const chord2 = 2 * innerR * Math.sin(d2 / 2) - 0.1;
      for (let k = 0; k < innerSegs; k++) {
        if (k % 4 === 2) continue;
        const theta = k * d2 + d2 / 2;
        const px = Math.cos(theta) * innerR;
        const pz = Math.sin(theta) * innerR;
        const tx = -Math.sin(theta);
        const tz = Math.cos(theta);
        shelfIsland(b, {
          x: px - tx * (chord2 / 2),
          z: pz - tz * (chord2 / 2),
          ry: Math.atan2(-Math.cos(theta), -Math.sin(theta)),
          length: chord2,
          height: 1.65,
          depth: 0.4,
          baseY: level.base,
          fill: spec.density,
        });
      }
    }

    // Ceiling fixtures
    const rings = [voidR + 1.3, (voidR + ringR) / 2, ringR - 0.85];
    for (const rr of rings) {
      const count = Math.max(6, Math.round((Math.PI * 2 * rr) / 3.4));
      for (let k = 0; k < count; k++) {
        const a = (k / count) * Math.PI * 2 + 0.11;
        if (angleNear(a, entranceAngle, 0.28)) continue;
        const x = Math.cos(a) * rr;
        const z = Math.sin(a) * rr;
        b.b.metal.add(x, level.ceiling - 0.03, z, 0.42, 0.05, 0.42, 0);
        b.cyl('emissive', x, level.ceiling - 0.07, z, 0.3, 0.035);
      }
    }

    if (i === 0) {
      const tableRing = R0 * 0.5;
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * Math.PI * 2 + 0.4;
        if (angleNear(a, entranceAngle, 0.45)) continue;
        readingTable(b, {
          x: Math.cos(a) * tableRing,
          z: Math.sin(a) * tableRing,
          y: level.base,
          ry: Math.PI / 2 - a,
          len: 1.85,
          wid: 0.85,
          chairs: true,
        });
      }
      for (let k = 0; k < 4; k++) {
        const a = (k / 4) * Math.PI * 2 + 1.1;
        floorLamp(b, { x: Math.cos(a) * (tableRing + 0.2), z: Math.sin(a) * (tableRing + 0.2), y: level.base });
      }
      for (let k = 0; k < 3; k++) {
        const a = (k / 3) * Math.PI * 2 + 0.2;
        if (angleNear(a, entranceAngle, 0.4)) continue;
        plant(b, { x: Math.cos(a) * (voidR + 1.15), z: Math.sin(a) * (voidR + 1.15), y: level.base, s: 1.1 });
      }
    }

    if (i >= 1) railingRing(b, voidR, level.base, i - 1);
  }

  // Stairs inside the void
  for (let i = 0; i < levels.length - 1; i++) {
    const rise = levels[i + 1].base - levels[i].base;
    const width = Math.min(1.7, voidR * 0.62);
    const zc = (i % 2 === 0 ? -1 : 1) * (voidR * 0.4);
    const run = 2 * Math.sqrt(Math.max(0.6, voidR * voidR - zc * zc)) - 0.15;
    const even = i % 2 === 0;
    b.stairFlight(even ? -run / 2 : run / 2, zc, even ? 0 : Math.PI, levels[i].base, rise, run, width);
  }

  // Roof ring with an oculus
  const top = levels[levels.length - 1].top;
  b.annulus(R0 + 0.5, spec.oculusR, top, 0.55, 'concrete', 96, 'roof');
  b.cylinderShell(spec.oculusR + 0.2, 0.42, top + 0.06, 0, Math.PI * 2, 'metal', 'roof', 64);
  const skylight = new THREE.Mesh(
    new THREE.CylinderGeometry(spec.oculusR + 0.1, spec.oculusR + 0.1, 0.05, 64),
    b.mats.glass,
  );
  skylight.position.y = top + 0.3;
  b.addMesh(skylight, 'roof');
  b.cylinderShell(R0 + 0.5, 1.0, top + 0.45, 0, Math.PI * 2, 'concreteShell', 'roof', 96);

  buildRotundaEntrance(b, levels[0], R0, entranceAngle);

  b.disc(R0 + 1.8, 0.16, 0.06, 'stone', 'interior', 72);

  return { levels, lights: lightSpotsRadial(levels, R0, rng) };
}

function railingRing(b, radius, y, levelIndex) {
  const segs = 40;
  const gapCenter = levelIndex % 2 === 0 ? 0 : Math.PI;
  for (let k = 0; k < segs; k++) {
    const a0 = (k / segs) * Math.PI * 2;
    const a1 = ((k + 1) / segs) * Math.PI * 2;
    if (angleNear((a0 + a1) / 2, gapCenter, 0.5)) continue;
    b.railing(Math.cos(a0) * radius, Math.sin(a0) * radius, Math.cos(a1) * radius, Math.sin(a1) * radius, y);
  }
}

function buildRotundaEntrance(b, level, radius, angle) {
  const x = Math.cos(angle);
  const z = Math.sin(angle);
  const tangentX = -Math.sin(angle);
  const tangentZ = Math.cos(angle);
  const ry = Math.PI / 2 - angle;
  const base = level.base;
  const R0 = radius;

  const at = (r, tx = 0) => ({ x: x * r + tangentX * tx, z: z * r + tangentZ * tx });

  // Portal: two piers and a beam
  for (const s of [-1, 1]) {
    const p = at(R0 + 0.4, s * 1.85);
    b.envBox('concrete', p.x, base + 1.9, p.z, 0.5, 3.8, 0.62, ry);
  }
  const beam = at(R0 + 0.4, 0);
  b.envBox('concrete', beam.x, base + 3.85, beam.z, 4.3, 0.42, 0.62, ry);

  for (const s of [-1, 1]) {
    const dpos = at(R0 + 0.16, s * 0.86);
    b.envBox('glass', dpos.x, base + 1.62, dpos.z, 1.58, 3.12, 0.06, ry);
    const frame = at(R0 + 0.16, s * 1.7);
    b.envBox('metal', frame.x, base + 1.62, frame.z, 0.09, 3.16, 0.14, ry);
  }
  const mid = at(R0 + 0.16, 0);
  b.envBox('metal', mid.x, base + 1.62, mid.z, 0.1, 3.16, 0.14, ry);
  const head = at(R0 + 0.16, 0);
  b.envBox('metal', head.x, base + 3.18, head.z, 4.3, 0.1, 0.14, ry);

  // Canopy
  const c = at(R0 + 2.0, 0);
  b.envBox('concrete', c.x, base + 4.05, c.z, 5.8, 0.3, 3.2, ry);
  const edge = at(R0 + 3.4, 0);
  b.envBox('metal', edge.x, base + 3.88, edge.z, 5.8, 0.08, 0.12, ry);

  const sign = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 1.1), b.mats.sign);
  const sp = at(R0 + 3.62, 0);
  sign.position.set(sp.x, base + 4.05, sp.z);
  sign.rotation.y = ry;
  b.addMesh(sign, 'front');

  // Steps
  const steps = 3;
  for (let i = 1; i <= steps; i++) {
    const rr = R0 + 1.0 + i * 0.42;
    const topY = (base * (steps - i + 1)) / (steps + 1);
    const q = at(rr, 0);
    b.box('stone', q.x, topY / 2, q.z, 4.8, topY, 0.44, ry);
  }
}

/* ================================================================== */
/*  Interior light spots                                              */
/* ================================================================== */

function lightSpotsRect(levels, rects, rng) {
  const spots = [];
  for (let i = 0; i < levels.length; i++) {
    const r = rects[i];
    for (let k = 0; k < 2; k++) {
      const x = cx(r) + rng.float(-wOf(r) * 0.18, wOf(r) * 0.18);
      const z = cz(r) + rng.float(-dOf(r) * 0.18, dOf(r) * 0.18);
      spots.push({
        x,
        y: levels[i].base + levels[i].height - 1.0,
        z,
        base: 8,
        distance: Math.max(wOf(r), dOf(r)) * 0.85,
      });
    }
  }
  return spots;
}

function lightSpotsRadial(levels, radius, rng) {
  const spots = [];
  for (let i = 0; i < levels.length; i++) {
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI * 2 + rng.float(0, 1);
      const rr = radius * rng.float(0.35, 0.7);
      spots.push({
        x: Math.cos(a) * rr,
        y: levels[i].base + levels[i].height - 1.0,
        z: Math.sin(a) * rr,
        base: 8,
        distance: radius * 2.2,
      });
    }
  }
  return spots;
}

export function buildArchitecture(spec, b) {
  if (spec.archetype === 'terrace') return buildTerrace(spec, b);
  if (spec.archetype === 'rotunda') return buildRotunda(spec, b);
  return buildStack(spec, b);
}
