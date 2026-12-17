// City plan: street grid, blocks, lots, building specs, blast centers, trees.
// Pure data — no three.js — so it can be smoke-tested headless.

import { Rng, clamp } from './rng.js';

export const STAGES = [
  'Site & excavation',
  'Foundations & rebar',
  'Concrete frame',
  'Core & topping out',
  'MEP rough-in',
  'Facade glazing',
  'Lobby & fit-out',
  'Roof & commissioning',
  'City complete',
];

// Progress curve: maps a global integer stage (0..8) to the leading
// building's construction progress. Buildings lag behind by their offset.
const ANCHORS = [0, 0.1, 0.3, 0.5, 0.62, 0.78, 0.9, 0.97, 1];

export function stageToProgress(S, offset, spread = 0.35) {
  const i = clamp(Math.floor(S), 0, 7);
  const t = clamp(S - i, 0, 1);
  const f = ANCHORS[i] + (ANCHORS[i + 1] - ANCHORS[i]) * t;
  const denom = 1 - offset * spread;
  return clamp((f - offset * spread) / denom, 0, 1);
}

const GLASS_TINTS = ['#cfe3ef', '#bcd8e8', '#d9e9e2', '#cbd9ec', '#e3eaef'];
const SPANDREL_COLORS = ['#33383e', '#3d434b', '#2e343b', '#464c55', '#3a4149'];

export function generateCityPlan(seed, opts = {}) {
  const blocks = opts.blocks ?? 5;
  const B = 52;        // block size (m)
  const ROAD = 16;     // road corridor (m)
  const SIDE = 3.5;    // sidewalk width (m)
  const cell = B + ROAD;
  const total = blocks * cell;
  const origin = -total / 2;

  const rng = new Rng(seed);
  const buildings = [];
  const parks = [];
  const plazas = [];
  const trees = [];
  const blockCenters = [];
  let nextId = 0;

  const cityCx = 0, cityCz = 0;
  const maxDist = Math.hypot(total / 2, total / 2);

  for (let gz = 0; gz < blocks; gz++) {
    for (let gx = 0; gx < blocks; gx++) {
      const bx0 = origin + gx * cell + ROAD;
      const bz0 = origin + gz * cell + ROAD;
      const bx1 = bx0 + B, bz1 = bz0 + B;
      const cx = (bx0 + bx1) / 2, cz = (bz0 + bz1) / 2;
      blockCenters.push({ gx, gz, bx0, bz0, bx1, bz1, cx, cz });

      const roll = rng.float();

      if (roll < 0.12) {
        // Park
        parks.push({ x: cx, z: cz, w: B, d: B });
        const n = rng.int(7, 13);
        for (let i = 0; i < n; i++) {
          trees.push({
            x: cx + rng.range(-B / 2 + 5, B / 2 - 5),
            z: cz + rng.range(-B / 2 + 5, B / 2 - 5),
            s: rng.range(0.85, 1.5),
          });
        }
        continue;
      }

      if (roll < 0.19) {
        // Plaza / civic square
        plazas.push({ x: cx, z: cz, w: B, d: B });
        const planters = rng.int(2, 4);
        for (let i = 0; i < planters; i++) {
          trees.push({
            x: cx + rng.range(-B / 2 + 7, B / 2 - 7),
            z: cz + rng.range(-B / 2 + 7, B / 2 - 7),
            s: rng.range(0.7, 1.1),
          });
        }
        continue;
      }

      // Subdivide block into lots
      const mode = rng.pick([1, 1, 2, 2, 4]);
      const lots = [];
      if (mode === 1) {
        lots.push([bx0, bz0, bx1, bz1]);
      } else if (mode === 2) {
        const vertical = rng.chance(0.5);
        const t = rng.range(0.4, 0.6);
        if (vertical) {
          const xm = bx0 + B * t;
          lots.push([bx0, bz0, xm, bz1], [xm, bz0, bx1, bz1]);
        } else {
          const zm = bz0 + B * t;
          lots.push([bx0, bz0, bx1, zm], [bx0, zm, bx1, bz1]);
        }
      } else {
        const jx = bx0 + B * rng.range(0.44, 0.56);
        const jz = bz0 + B * rng.range(0.44, 0.56);
        lots.push(
          [bx0, bz0, jx, jz], [jx, bz0, bx1, jz],
          [bx0, jz, jx, bz1], [jx, jz, bx1, bz1],
        );
      }

      for (const [lx0, lz0, lx1, lz1] of lots) {
        const lw = lx1 - lx0, ld = lz1 - lz0;
        const m = 4; // setback inside lot
        const w = lw - 2 * m, d = ld - 2 * m;
        if (w < 11 || d < 11) {
          if (rng.chance(0.5)) {
            trees.push({
              x: (lx0 + lx1) / 2 + rng.range(-lw / 4, lw / 4),
              z: (lz0 + lz1) / 2 + rng.range(-ld / 4, ld / 4),
              s: rng.range(0.7, 1.1),
            });
          }
          continue;
        }
        if (rng.chance(0.12)) continue; // empty lot

        const lx = (lx0 + lx1) / 2, lz = (lz0 + lz1) / 2;
        const dc = Math.hypot(lx - cityCx, lz - cityCz) / maxDist; // 0 center → 1 corner
        const centrality = clamp(1 - dc * 1.15, 0, 1);
        let floors = Math.round(3 + Math.pow(centrality, 1.7) * 27 * rng.range(0.45, 1.15));
        floors = clamp(floors, 2, 32);

        const nx = (lx - origin) / total;
        const nz = (lz - origin) / total;
        const offset = clamp(nx * 0.55 + nz * 0.45 + rng.range(-0.08, 0.08), 0, 1);

        buildings.push({
          id: nextId++,
          x: lx, z: lz, w, d,
          floors,
          groundH: 4.6,
          floorH: rng.range(3.25, 3.6),
          mechH: 4.4,
          style: rng.int(0, 2),
          tint: rng.int(0, GLASS_TINTS.length - 1),
          offset,
          seed: (seed * 73856093 + nextId * 19349663) >>> 0,
        });
      }

      // Street trees on the sidewalk ring
      for (let side = 0; side < 4; side++) {
        const n = rng.int(2, 4);
        for (let i = 0; i < n; i++) {
          if (!rng.chance(0.62)) continue;
          const t = rng.range(0.14, 0.86);
          let x, z;
          if (side === 0) { x = bx0 + B * t; z = bz0 - SIDE / 2; }
          else if (side === 1) { x = bx0 + B * t; z = bz1 + SIDE / 2; }
          else if (side === 2) { x = bx0 - SIDE / 2; z = bz0 + B * t; }
          else { x = bx1 + SIDE / 2; z = bz0 + B * t; }
          trees.push({ x, z, s: rng.range(0.75, 1.15) });
        }
      }
    }
  }

  // Blast centers (nuclear ground zeros)
  const blastCount = blocks >= 5 ? 2 : 1;
  const blasts = [];
  const candidates = [...buildings];
  for (let i = candidates.length - 1; i > 0; i--) {
    const j = Math.floor(rng.float() * (i + 1));
    [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
  }
  const minSep = total * 0.34;
  for (const c of candidates) {
    if (blasts.length >= blastCount) break;
    if (blasts.every((b) => Math.hypot(b.x - c.x, b.z - c.z) > minSep)) {
      blasts.push({ x: c.x, z: c.z, R: cell * rng.range(1.5, 1.9) });
    }
  }
  if (blasts.length === 0 && buildings.length) {
    const b = buildings[0];
    blasts.push({ x: b.x, z: b.z, R: cell * 1.7 });
  }

  return {
    seed, blocks, B, ROAD, SIDE, cell, total, origin,
    buildings, parks, plazas, trees, blockCenters, blasts,
    glassTints: GLASS_TINTS,
    spandrelColors: SPANDREL_COLORS,
  };
}

// Proximity of a point to the nearest blast (0 far away → 1 at epicenter).
export function blastProximity(x, z, blasts) {
  let prox = 0;
  for (const b of blasts) {
    const d = Math.hypot(x - b.x, z - b.z);
    const p = clamp(1 - d / b.R, 0, 1);
    if (p > prox) prox = p;
  }
  return prox;
}
