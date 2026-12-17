import type { BuildCtx } from './ctx';
import { C, jitter } from './ctx';

/**
 * Reinforcement: column cages, slab mesh, beam bars, wall starters and the
 * starter bars that stand proud of the last poured slab. It is always built,
 * hidden inside the concrete when intact, and left standing when the shell is
 * stripped — which is the whole point for a post-blast city.
 */
export function buildRebar(ctx: BuildCtx) {
  const { b, plan, rng } = ctx;
  const gridCache = new Map<number, { xs: number[]; zs: number[] }>();

  for (let i = 0; i < plan.floors; i++) {
    const vol = plan.vol(i);
    const y0 = plan.levels[i];
    const y1 = plan.levels[i + 1];
    const cut = plan.struct(i) - 0.004;
    const fh = y1 - y0;
    let grid = gridCache.get(vol.index);
    if (!grid) {
      grid = plan.columnGrid(vol);
      gridCache.set(vol.index, grid);
    }
    const colW = 0.62 + 0.2 * Math.max(0, 1 - i / plan.floors);

    // ---- column cages ----
    for (let xi = 0; xi < grid.xs.length; xi++) {
      for (let zi = 0; zi < grid.zs.length; zi++) {
        const x = grid.xs[xi];
        const z = grid.zs[zi];
        if (plan.isInsideCore(x, z, 0.55)) continue;
        const perimeter =
          xi === 0 || zi === 0 || xi === grid.xs.length - 1 || zi === grid.zs.length - 1;
        const bars = perimeter ? 2 : 1;
        for (let k = 0; k < bars; k++) {
          const s = k === 0 ? -1 : 1;
          const stub = i === plan.floors - 1 || i === plan.vol(i).endFloor - 1 ? 0 : 1.15;
          b.bar('rebar', x + s * colW * 0.28, y0, z + s * colW * 0.28, 0.12, fh + stub, 0.6, {
            cut,
            color: jitter(k ? C.rebar : C.rust, rng, 0.08),
            seed: rng.next(),
          });
        }
      }
    }

    // ---- slab mesh ----
    const c = plan.core;
    const meshCut = plan.struct(i) - 0.002;
    const meshZ = [c.z0 - 2.2, c.z0 - 5.0];
    for (const mz of meshZ) {
      if (mz < -vol.d / 2 + 1) continue;
      for (let k = 0; k < 3; k++) {
        b.box('rebar', c.ox + (k - 1) * 3.6, y1 - plan.slab / 2, mz, 0.075, 0.075, c.x0 - c.ox + vol.d / 2, 0, {
          cut: meshCut,
          color: jitter(C.rebar, rng, 0.06),
          seed: rng.next(),
        });
      }
    }
    for (let k = 0; k < 3; k++) {
      b.box('rebar', -vol.w / 2 + 2 + k * 3.4, y1 - plan.slab * 0.4, c.z0 - 1.2, 0.07, 0.07, c.z0 + vol.d / 2, 0, {
        cut: meshCut,
        color: jitter(C.rust, rng, 0.06),
        seed: rng.next(),
      });
    }

    // ---- beam bars ----
    const by = y1 - plan.slab - 0.36;
    const bw = 0.42;
    const barsEdge = [
      [0, -vol.d / 2 + 0.3, vol.w - 0.8, bw],
      [0, vol.d / 2 - 0.3, vol.w - 0.8, bw],
      [-vol.w / 2 + 0.3, 0, bw, vol.d - 0.8],
      [vol.w / 2 - 0.3, 0, bw, vol.d - 0.8],
    ];
    for (const [x, z, sx, sz] of barsEdge) {
      b.box('rebar', x, by, z, sx, 0.07, sz, 0, {
        cut: plan.struct(i),
        color: jitter(C.rebar, rng, 0.06),
        seed: rng.next(),
      });
    }

    // ---- slab edge bars + torn starters ----
    const ey = y1 - plan.slab / 2;
    const edges: [number, number, number, number][] = [
      [0, -vol.d / 2, vol.w, 0.09],
      [0, vol.d / 2, vol.w, 0.09],
      [-vol.w / 2, 0, 0.09, vol.d],
      [vol.w / 2, 0, 0.09, vol.d],
    ];
    for (const [x, z, sx, sz] of edges) {
      const inset = 0.16;
      b.box('rebar', x * (1 - inset / (Math.abs(x) + 1e-3)), ey, z * (1 - inset / (Math.abs(z) + 1e-3)), sx, 0.09, sz, 0, {
        cut: meshCut,
        color: jitter(C.rebar, rng, 0.05),
        seed: rng.next(),
      });
      // bent starters poking out of the broken edge
      for (let k = 0; k < 2; k++) {
        const t = rng.range(-0.4, 0.4);
        const isZ = sz < sx;
        const bx = x + (isZ ? t * vol.w : 0);
        const bz = z + (isZ ? 0 : t * vol.d);
        b.box(
          'rebar',
          bx + (isZ ? 0 : Math.sign(x) * 0.45),
          ey + rng.range(-0.1, 0.1),
          bz + (isZ ? Math.sign(z) * 0.45 : 0),
          isZ ? 0.06 : 1.0,
          0.06,
          isZ ? 1.0 : 0.06,
          rng.range(-0.5, 0.5),
          { cut: meshCut, color: jitter(C.rust, rng, 0.08), seed: rng.next() },
        );
      }
    }

    // ---- shear wall verticals ----
    for (const [x, z] of [
      [c.x0, c.oz],
      [c.x1, c.oz],
      [c.ox, c.z0],
      [c.ox, c.z1],
    ] as const) {
      b.bar('rebar', x, y0, z, 0.1, fh, 0.25, {
        cut,
        color: jitter(C.rebar, rng, 0.06),
        seed: rng.next(),
      });
    }
  }
}
