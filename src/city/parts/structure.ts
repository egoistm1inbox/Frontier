import { clamp } from '../../core/rng';
import type { BuildCtx } from './ctx';
import { C, jitter } from './ctx';

/** Excavation support, raft, pile caps and piles. */
export function buildFoundation(ctx: BuildCtx) {
  const { b, plan, rng } = ctx;
  const v0 = plan.volumes[0];
  const w = v0.w + 2.2;
  const d = v0.d + 2.2;

  // raft / mat foundation
  b.box('concrete', 0, -0.75, 0, w, 1.5, d, 0, {
    cut: 0.012,
    color: jitter(C.found, rng),
    pivot: 'center',
    seed: rng.next(),
  });
  // core mat (deeper)
  b.box('concrete', plan.spec.core.ox, -1.9, plan.spec.core.oz, plan.spec.core.w + 1.8, 0.9, plan.spec.core.d + 1.8, 0, {
    cut: 0.02,
    color: jitter(C.found, rng),
    seed: rng.next(),
  });

  // perimeter retaining wall of the basement
  const t = 0.55;
  const wallH = 4.6;
  const cut = 0.026;
  for (const [x, z, sx, sz] of [
    [0, -d / 2, w, t],
    [0, d / 2, w, t],
    [-w / 2, 0, t, d],
    [w / 2, 0, t, d],
  ] as const) {
    b.box('concrete', x, -0.1 - wallH / 2, z, sx, wallH, sz, 0, {
      cut,
      color: jitter(C.found, rng, 0.06),
      seed: rng.next(),
    });
  }

  // pile caps + bored piles on the column grid
  const grid = plan.columnGrid(v0);
  for (const x of grid.xs) {
    for (const z of grid.zs) {
      if (plan.isInsideCore(x, z, 0.5)) continue;
      b.box('concrete', x, -1.75, z, 1.9, 0.75, 1.9, 0, {
        cut: 0.038,
        color: jitter(C.found, rng, 0.05),
        seed: rng.next(),
      });
      b.cyl('concrete', x, -3.4, z, 0.44, 0.44, 3.0, 6, {
        cut: 0.046,
        color: jitter(C.found, rng, 0.05),
        seed: rng.next(),
      });
    }
  }
}

/** One floor slab, built as four plates around the core void. */
function buildSlab(ctx: BuildCtx, w: number, d: number, y: number, cut: number, seedBase: number) {
  const { b, plan, rng } = ctx;
  const c = plan.core;
  const t = plan.slab;
  const top = y;
  const cy = top - t / 2;
  const m = -0.1; // slab sits just behind the facade skin
  const color = jitter(C.slab, rng, 0.02);

  const westW = c.x0 + w / 2;
  const eastW = w / 2 - c.x1;
  const northD = c.z0 + d / 2;
  const southD = d / 2 - c.z1;

  const emit = (x: number, z: number, sx: number, sz: number, s: number) => {
    if (sx < 0.2 || sz < 0.2) return;
    b.box('concrete', x, cy, z, sx, t, sz, 0, {
      cut,
      color,
      seed: s,
    });
  };

  if (westW > 0.2) emit(-w / 2 - m + westW / 2, 0, westW + m, d + m * 2, seedBase + 0.05);
  if (eastW > 0.2) emit(w / 2 + m - eastW / 2, 0, eastW + m, d + m * 2, seedBase + 0.1);
  if (northD > 0.2) emit(plan.spec.core.ox, -d / 2 - m + northD / 2, c.x1 - c.x0, northD + m, seedBase + 0.15);
  if (southD > 0.2) emit(plan.spec.core.ox, d / 2 + m - southD / 2, c.x1 - c.x0, southD + m, seedBase + 0.2);

  // slab edge fascia — reads as a crisp band in the ruined shell
  const fasciaH = 0.22;
  const edges: [number, number, number, number][] = [
    [0, -d / 2 - m + 0.08, w + m * 2, 0.16],
    [0, d / 2 + m - 0.08, w + m * 2, 0.16],
    [-w / 2 - m + 0.08, 0, 0.16, d + m * 2],
    [w / 2 + m - 0.08, 0, 0.16, d + m * 2],
  ];
  for (const [x, z, sx, sz] of edges) {
    b.box('concrete', x, cy - t / 2 + fasciaH / 2, z, sx, fasciaH, sz, 0, {
      cut,
      color: jitter(C.slabEdge, rng, 0.03),
      seed: seedBase + rng.next(),
    });
  }
}

/** Perimeter beams under a slab. */
function buildBeams(ctx: BuildCtx, w: number, d: number, ySlab: number, cut: number) {
  const { b, rng, plan } = ctx;
  const bottom = ySlab - plan.slab;
  const bh = 0.62;
  const bw = 0.42;
  const inset = 0.3;
  const color = jitter(C.beam, rng, 0.02);
  const s = rng.next();
  b.box('concrete', 0, bottom - bh / 2, -d / 2 + inset, w - inset * 2, bh, bw, 0, { cut, color, seed: s });
  b.box('concrete', 0, bottom - bh / 2, d / 2 - inset, w - inset * 2, bh, bw, 0, { cut, color, seed: s });
  b.box('concrete', -w / 2 + inset, bottom - bh / 2, 0, bw, bh, d - inset * 2, 0, { cut, color, seed: s });
  b.box('concrete', w / 2 - inset, bottom - bh / 2, 0, bw, bh, d - inset * 2, 0, { cut, color, seed: s });
}

/** Switchback stair core, 5 boxes per storey. */
function buildStair(ctx: BuildCtx, y0: number, y1: number, cut: number) {
  const { b, plan, rng } = ctx;
  const c = plan.core;
  const sw = clamp(c.x1 - c.x0 - 2.4, 1.1, 1.9);
  const bx = c.x0 + 1.1 + sw / 2;
  const bz = (c.z0 + c.z1) / 2;
  const depth = clamp((c.z1 - c.z0) / 2 - 0.5, 1.4, 3.4);
  const yTop = y1 - plan.slab - 0.25;
  const color = jitter(C.stair, rng, 0.03);
  const steps = 3;
  for (let i = 0; i < steps; i++) {
    const t = i / steps;
    b.box('concrete', bx, y0 + 0.25 + t * (yTop - y0 - 0.5), bz - depth / 2 + (i * depth) / steps / 2, sw, 0.2, depth / steps, 0, {
      cut,
      color,
      seed: rng.next(),
    });
    b.box('concrete', bx, y0 + 0.25 + (t + 1 / steps) * (yTop - y0 - 0.5), bz + depth / 2 - (i * depth) / steps / 2, sw, 0.2, depth / steps, 0, {
      cut,
      color,
      seed: rng.next(),
    });
  }
  b.box('concrete', bx, yTop - 0.1, bz + depth / 2 + 0.35, sw + 0.2, 0.2, 0.9, 0, {
    cut,
    color,
    seed: rng.next(),
  });
}

/** Shear-wall core, elevator shafts and stairs for one storey. */
function buildCore(ctx: BuildCtx, y0: number, y1: number, cut: number) {
  const { b, plan, rng } = ctx;
  const c = plan.core;
  const t = 0.42;
  const top = y1 - plan.slab;
  const h = Math.max(0.5, top - y0);
  const cy = y0 + h / 2;
  const color = jitter(C.core, rng, 0.02);

  const walls: [number, number, number, number][] = [
    [c.x0 + t / 2, (c.z0 + c.z1) / 2, t, c.z1 - c.z0],
    [c.x1 - t / 2, (c.z0 + c.z1) / 2, t, c.z1 - c.z0],
    [(c.x0 + c.x1) / 2, c.z0 + t / 2, c.x1 - c.x0, t],
  ];
  for (const [x, z, sx, sz] of walls) {
    b.box('concrete', x, cy, z, sx, h, sz, 0, { cut, color, seed: rng.next() });
  }
  // south wall with a door opening
  const doorW = 2.2;
  const half = (c.x1 - c.x0 - doorW) / 2;
  if (half > 0.3) {
    b.box('concrete', c.x0 + half / 2, cy, c.z1 - t / 2, half, h, t, 0, { cut, color, seed: rng.next() });
    b.box('concrete', c.x1 - half / 2, cy, c.z1 - t / 2, half, h, t, 0, { cut, color, seed: rng.next() });
    // door header
    b.box('concrete', (c.x0 + c.x1) / 2, top - 0.45, c.z1 - t / 2, doorW, 0.7, t, 0, {
      cut,
      color,
      seed: rng.next(),
    });
  }

  // elevator shaft divider walls
  const shaftX = c.x1 - t - 1.6;
  if (shaftX > c.x0 + 2.5) {
    b.box('concrete', shaftX, cy, (c.z0 + c.z1) / 2, 0.16, h, c.z1 - c.z0 - t * 2, 0, {
      cut,
      color,
      seed: rng.next(),
    });
  }

  buildStair(ctx, y0, y1, cut);
}

export function buildStructure(ctx: BuildCtx) {
  const { b, plan, rng } = ctx;
  buildFoundation(ctx);

  for (let i = 0; i < plan.floors; i++) {
    const vol = plan.vol(i);
    const y0 = plan.levels[i];
    const y1 = plan.levels[i + 1];
    const cut = plan.struct(i);
    const colTop = y1 - plan.slab;
    const colH = colTop - y0;

    // ---- columns ----
    const grid = plan.columnGrid(vol);
    const taper = 0.62 + 0.2 * clamp(1 - i / Math.max(plan.floors, 1), 0, 1);
    const colW = i === 0 ? taper * 1.25 : taper;
    for (const x of grid.xs) {
      for (const z of grid.zs) {
        if (plan.isInsideCore(x, z, 0.55)) continue;
        b.box('concrete', x, y0, z, colW, colH, colW, 0, {
          cut,
          color: jitter(C.col, rng, 0.03),
          seed: rng.next(),
          pivot: 'bottom',
        });
      }
    }

    // ---- core ----
    buildCore(ctx, y0, y1, cut);

    // ---- slab & beams at the top of this storey ----
    buildSlab(ctx, vol.w, vol.d, y1, cut, rng.next());
    buildBeams(ctx, vol.w, vol.d, y1, cut);
  }
}
