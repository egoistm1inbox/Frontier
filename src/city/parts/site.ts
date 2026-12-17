import { clamp } from '../../core/rng';
import type { BuildCtx } from './ctx';
import { C, jitter } from './ctx';

/**
 * Construction site: excavation, shoring, hoarding, crane base, laydown,
 * plant and site lighting. All of it is on the SITE rule, so it evaporates as
 * the build finishes (and is long gone in the ruined state).
 */
export function buildSite(ctx: BuildCtx) {
  const { b, plan, rng, spec } = ctx;
  const lot = spec.lot;
  const ox = lot.ox;
  const oz = lot.oz;
  const w0 = plan.volumes[0].w;
  const d0 = plan.volumes[0].d;

  // lot plate (paving) — part of the building, appears once foundations are in
  b.box('plate', ox, 0.03, oz, lot.w, 0.1, lot.d, 0, {
    cut: -0.05,
    fall: 0.078,
    color: 0xa8a49b,
    seed: rng.next(),
  });
  // paving joints and a darker kerb band so the apron is not a blank slab
  const joints = Math.round((lot.w - 2) / 5.5);
  for (let k = 1; k < joints; k++) {
    const t = -lot.w / 2 + (lot.w / joints) * k;
    b.box('plate', ox + t, 0.082, oz, 0.07, 0.012, lot.d - 1.2, 0, {
      cut: -0.05,
      fall: 0.078,
      color: 0x928d84,
      seed: rng.next(),
    });
    b.box('plate', ox, 0.082, oz + t, lot.w - 1.2, 0.012, 0.07, 0, {
      cut: -0.05,
      fall: 0.078,
      color: 0x928d84,
      seed: rng.next(),
    });
  }
  for (const [x, z, sx, sz] of [
    [ox, oz - lot.d / 2 + 0.35, lot.w, 0.7],
    [ox, oz + lot.d / 2 - 0.35, lot.w, 0.7],
    [ox - lot.w / 2 + 0.35, oz, 0.7, lot.d],
    [ox + lot.w / 2 - 0.35, oz, 0.7, lot.d],
  ] as const) {
    b.box('plate', x, 0.09, z, sx, 0.02, sz, 0, {
      cut: -0.05,
      fall: 0.078,
      color: 0xb9b3a8,
      seed: rng.next(),
    });
  }

  // ---- excavation ----
  const pw = w0 + 4;
  const pd = d0 + 4;
  const pdepth = 5.2;
  b.box('site', 0, -pdepth, 0, pw, 0.4, pd, 0, {
    cut: -0.05,
    fall: 0.086,
    color: C.pit,
    seed: rng.next(),
  });
  const wallH = pdepth;
  for (const [x, z, sx, sz] of [
    [0, -pd / 2, pw, 0.35],
    [0, pd / 2, pw, 0.35],
    [-pw / 2, 0, 0.35, pd],
    [pw / 2, 0, 0.35, pd],
  ] as const) {
    b.box('site', x, -wallH / 2, z, sx, wallH, sz, 0, {
      cut: -0.05,
      fall: 0.086,
      color: jitter(0x6a6257, rng, 0.04),
      seed: rng.next(),
    });
  }
  // spoil heap
  b.box('site', pw / 2 + 3, 0.35, -pd / 2 - 1.5, 6, 1.2, 4, 0.3, {
    cut: -0.05,
    fall: 0.2,
    color: 0x6d6154,
    seed: rng.next(),
  });

  // ---- hoarding ----
  const hw = lot.w / 2 - 0.6;
  const hd = lot.d / 2 - 0.6;
  const hoardH = 2.5;
  for (const [x, z, sx, sz] of [
    [ox, oz - hd, hw * 2, 0.18],
    [ox, oz + hd, hw * 2, 0.18],
    [ox - hw, oz, 0.18, hd * 2],
    [ox + hw, oz, 0.18, hd * 2],
  ] as const) {
    b.box('site', x, 0.09, z, sx, hoardH, sz, 0, {
      cut: -0.05,
      fall: 0.9,
      color: jitter(0x8d9297, rng, 0.03),
      seed: rng.next(),
      pivot: 'bottom',
    });
    b.box('site', x, 0.09 + hoardH, z, sx, 0.12, sz + 0.06, 0, {
      cut: -0.05,
      fall: 0.9,
      color: jitter(C.siteLine, rng, 0.03),
      seed: rng.next(),
    });
  }
  // hoarding posts, ribs, gate, sign and posters
  for (let k = -3; k <= 3; k++) {
    b.box('site', ox + (k * hw) / 3.4, 0.1, oz + hd, 0.16, hoardH + 0.2, 0.24, 0, {
      cut: -0.05,
      fall: 0.9,
      color: 0x6a7178,
      seed: rng.next(),
    });
  }
  for (const fy of [0.72, 1.45, 2.12]) {
    b.box('site', ox, fy, oz + hd + 0.11, hw * 2 - 0.2, 0.06, 0.05, 0, {
      cut: -0.05,
      fall: 0.9,
      color: 0x7b8288,
      seed: rng.next(),
    });
  }
  // site sign
  b.box('site', ox - hw * 0.42, 1.65, oz + hd + 0.2, 3.8, 1.5, 0.1, 0, {
    cut: 0.0,
    fall: 0.9,
    color: 0xe9e6df,
    seed: rng.next(),
  });
  b.box('site', ox - hw * 0.42, 2.28, oz + hd + 0.26, 3.8, 0.28, 0.04, 0, {
    cut: 0.0,
    fall: 0.9,
    color: 0xc8443a,
    seed: rng.next(),
  });
  // posters
  for (let k = 0; k < 3; k++) {
    b.box('site', ox + hw * (0.15 + k * 0.22), 1.45, oz + hd + 0.2, 0.9, 1.2, 0.06, 0, {
      cut: 0.0,
      fall: 0.9,
      color: [0x2f7fb5, 0xd9862c, 0x4a8f5a][k],
      seed: rng.next(),
    });
  }

  // ---- site accommodation ----
  for (let k = 0; k < 2; k++) {
    const cx = ox - hw + 4.6;
    const cz = oz - hd + 3.4 + k * 3.4;
    b.box('site', cx, 0.2, cz, 6.2, 2.7, 2.7, 0, {
      cut: -0.05,
      fall: 0.86,
      color: k === 0 ? 0x5b7f9b : 0xb8b6ae,
      seed: rng.next(),
      pivot: 'bottom',
    });
    b.box('site', cx, 1.85, cz + 1.36, 1.4, 0.9, 0.06, 0, {
      cut: -0.05,
      fall: 0.86,
      color: 0x35424c,
      seed: rng.next(),
    });
    b.box('site', cx, 2.55, cz + 1.4, 6.0, 0.14, 2.6, 0, {
      cut: -0.05,
      fall: 0.86,
      color: 0x8d9297,
      seed: rng.next(),
    });
  }

  // ---- laydown: rebar bundles, formwork, blocks ----
  const ly = oz + hd - 5;
  for (let k = 0; k < 4; k++) {
    const bx = ox + 5 + k * 2.4;
    for (let j = 0; j < 3; j++) {
      b.box('site', bx, 0.18 + j * 0.16, ly, 0.55, 0.12, 7.5, 0, {
        cut: -0.05,
        fall: 0.72,
        color: jitter(C.rebar, rng, 0.08),
        seed: rng.next(),
      });
    }
  }
  for (let k = 0; k < 3; k++) {
    b.box('site', ox + 4.5 + k * 1.5, 0.5, ly + 5.5, 1.3, 0.9, 2.4, 0, {
      cut: -0.05,
      fall: 0.7,
      color: jitter(C.wood, rng, 0.05),
      seed: rng.next(),
      pivot: 'bottom',
    });
  }
  // concrete blocks
  for (let k = 0; k < 6; k++) {
    b.box('site', ox + 12 + (k % 3) * 1.4, 0.4, ly + 6 + Math.floor(k / 3) * 1.5, 1.2, 0.8, 1.2, 0, {
      cut: -0.05,
      fall: 0.62,
      color: jitter(0xbdb8ae, rng, 0.04),
      seed: rng.next(),
    });
  }

  // ---- concrete pump truck ----
  const pumpZ = oz + hd + 3.2;
  b.box('site', ox + 8, 1.25, pumpZ, 8.5, 1.1, 2.5, 0, {
    cut: -0.05,
    fall: 0.5,
    color: 0xb8433a,
    seed: rng.next(),
  });
  b.box('site', ox + 3.2, 1.4, pumpZ, 2.4, 2.0, 2.4, 0, {
    cut: -0.05,
    fall: 0.5,
    color: 0xd8d5cd,
    seed: rng.next(),
  });
  b.box('site', ox + 4.6, 2.3, pumpZ - 1.2, 9.0, 0.35, 0.35, 0.7, {
    cut: -0.05,
    fall: 0.5,
    color: 0xd0cec6,
    seed: rng.next(),
  });
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      b.box('site', ox + 8 + sx * 3, 0.22, pumpZ + sz * 1.5, 1.0, 0.45, 0.5, 0, {
        cut: -0.05,
        fall: 0.5,
        color: 0x3d4247,
        seed: rng.next(),
      });
    }
  }

  // ---- excavator ----
  const ex = ox + 3.5;
  const ez = oz - hd + 2.0;
  b.box('site', ex, 0.5, ez, 3.4, 0.7, 1.4, 0, { cut: -0.05, fall: 0.15, color: 0x40464b, seed: rng.next() });
  b.box('site', ex - 0.4, 1.35, ez, 2.0, 1.1, 1.6, 0, { cut: -0.05, fall: 0.15, color: 0xd6a017, seed: rng.next() });
  b.box('site', ex + 0.9, 1.7, ez + 0.9, 1.1, 0.9, 0.9, 0, { cut: -0.05, fall: 0.15, color: 0x2f363b, seed: rng.next() });
  b.box('site', ex - 2.2, 1.2, ez + 1.2, 3.4, 0.28, 0.28, 0.5, { cut: -0.05, fall: 0.15, color: 0xd6a017, seed: rng.next() });
  b.box('site', ex - 3.6, 0.75, ez + 1.9, 1.0, 0.7, 0.9, 0.3, { cut: -0.05, fall: 0.15, color: 0x565c61, seed: rng.next() });

  // ---- portaloos + cones ----
  for (let k = 0; k < 2; k++) {
    b.box('site', ox - hw + 1.4, 0.2, oz + hd - 2 - k * 1.4, 1.1, 2.2, 1.1, 0, {
      cut: -0.05,
      fall: 0.88,
      color: k === 0 ? 0x3f7fa8 : 0x5f7f6a,
      seed: rng.next(),
      pivot: 'bottom',
    });
  }
  for (let k = 0; k < 6; k++) {
    b.cyl('site', ox - 6 + k * 4.2, 0.3, oz + hd - 1.2, 0.22, 0.12, 0.6, 5, {
      cut: -0.05,
      fall: 0.9,
      color: C.cone,
      seed: rng.next(),
      pivot: 'bottom',
    });
  }

  // ---- site lighting towers ----
  for (let k = 0; k < 2; k++) {
    const lx = ox + (k === 0 ? -hw + 8 : hw - 8);
    const lz = oz + (k === 0 ? hd - 6 : -hd + 6);
    b.box('site', lx, 0.1, lz, 0.18, 5.5, 0.18, 0, {
      cut: -0.05,
      fall: 0.9,
      color: 0x6c7378,
      seed: rng.next(),
      pivot: 'bottom',
    });
    b.box('light', lx, 5.4, lz, 1.2, 0.3, 0.4, 0, {
      cut: -0.05,
      fall: 0.1,
      color: 0xfff2d0,
      seed: rng.next(),
    });
  }

  // ---- crane base ----
  const craneX = Math.min(hw - 3.5, w0 / 2 + 6.5);
  b.box('site', craneX, 0.45, oz, 3.2, 0.9, 3.2, 0, {
    cut: -0.05,
    fall: 0.9,
    color: jitter(C.found, rng, 0.03),
    seed: rng.next(),
  });
  b.box('site', craneX, 1.6, oz, 1.8, 1.4, 1.8, 0, {
    cut: -0.05,
    fall: 0.9,
    color: 0xd6a017,
    seed: rng.next(),
  });
  void clamp;
}
