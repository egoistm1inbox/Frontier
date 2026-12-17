import { clamp } from '../../core/rng';
import type { BuildCtx } from './ctx';
import { C, jitter } from './ctx';

/**
 * Building services: risers, HVAC, plumbing, sprinklers, power, lifts and the
 * incoming utility trenches. Everything runs vertically through the core so
 * that a section cut or a collapsed shell exposes the whole distribution.
 */
export function buildMEP(ctx: BuildCtx) {
  const { b, plan, rng, spec } = ctx;
  const floors = plan.floors;
  const c = plan.core;

  // ---- riser positions along the core's north wall -----------------------
  const risers = [
    { color: C.pipeWater, r: 0.11, x: c.x0 + 1.0, z: c.z0 + 0.9, label: 'water' },
    { color: C.pipeDrain, r: 0.15, x: c.x0 + 1.55, z: c.z0 + 0.9, label: 'drain' },
    { color: C.pipeGas, r: 0.06, x: c.x0 + 2.0, z: c.z0 + 0.9, label: 'gas' },
    { color: C.pipeSprinkler, r: 0.08, x: c.x0 + 2.4, z: c.z0 + 0.9, label: 'sprinkler' },
    { color: C.pipeConduit, r: 0.05, x: c.x0 + 2.75, z: c.z0 + 0.9, label: 'power' },
    { color: C.pipeConduit, r: 0.05, x: c.x0 + 3.0, z: c.z0 + 1.25, label: 'data' },
  ];

  const ductX = c.x1 - 1.6;
  const ductZ = c.z0 + 1.7;

  for (let i = 0; i < floors; i++) {
    const vol = plan.vol(i);
    const y0 = plan.levels[i];
    const y1 = plan.levels[i + 1];
    const cut = plan.struct(i) + 0.004; // rough-in follows the frame
    const fit = plan.fitout(i);
    const w = vol.w;
    const d = vol.d;

    // vertical risers through this storey
    for (const r of risers) {
      b.cyl('pipe', r.x, y0, r.z, r.r, r.r, y1 - y0, 6, {
        cut,
        color: jitter(r.color, rng, 0.03),
        seed: rng.next(),
        pivot: 'bottom',
      });
    }
    // vertical HVAC duct
    b.box('metal', ductX, y0, ductZ, 1.0, y1 - y0, 0.65, 0, {
      cut,
      color: jitter(C.pipeHVAC, rng, 0.02),
      seed: rng.next(),
      pivot: 'bottom',
    });

    // ---- horizontal distribution under the slab ----
    const ceil = y1 - plan.slab;
    const runLen = clamp(w * 0.42, 5, 16);
    const dx = c.ox > 0 ? -runLen / 2 - 2 : runLen / 2 + 2;
    // supply duct
    b.box('metal', dx, ceil - 0.42, c.oz, runLen, 0.5, 0.42, 0, {
      cut,
      color: jitter(C.pipeHVAC, rng, 0.03),
      seed: rng.next(),
    });
    // branch duct
    b.box('metal', c.ox, ceil - 0.42, c.oz + clamp(d * 0.22, 3, 8), 0.35, 0.42, clamp(d * 0.35, 4, 12), 0, {
      cut,
      color: jitter(C.pipeHVAC, rng, 0.03),
      seed: rng.next(),
    });
    if (i > 0) {
      // sprinkler main + branch
      b.box('pipe', dx, ceil - 0.22, c.oz - 1.2, runLen, 0.14, 0.14, 0, {
        cut,
        color: C.pipeSprinkler,
        seed: rng.next(),
      });
    }
    // horizontal cables trays
    b.box('metal', c.ox, ceil - 0.2, c.oz + 2.2, 0.3, 0.1, clamp(d * 0.4, 4, 14), 0, {
      cut,
      color: 0x9aa1a7,
      seed: rng.next(),
    });
    // ceiling diffusers
    for (let k = 0; k < 3; k++) {
      const ox = (k - 1) * (runLen / 3);
      b.box('metal', dx + ox, ceil - 0.7, c.oz, 0.55, 0.12, 0.55, 0, {
        cut: cut + 0.004,
        color: 0xb7bdc2,
        seed: rng.next(),
      });
    }
    // fan coil unit
    b.box('metal', dx + runLen * 0.3, ceil - 0.85, c.oz + 2.4, 1.5, 0.6, 0.8, 0, {
      cut: cut + 0.005,
      color: 0x8d949b,
      seed: rng.next(),
    });
    // electrical panel on the core wall
    b.box('metal', c.x0 + 0.1, y0 + 1.6, c.z1 - 1.6, 0.18, 1.1, 0.75, 0, {
      cut: fit,
      color: 0x6a7278,
      seed: rng.next(),
    });
    // wet core / restrooms
    if (i % 2 === 1) {
      b.box('interior', c.x1 - 1.1, y0 + 1.35, c.z1 - 1.4, 1.5, 2.7, 2.2, 0, {
        cut: fit,
        color: 0xdcd8cf,
        seed: rng.next(),
      });
      b.box('pipe', c.x1 - 1.1, y0 + plan.floorHeight(i) * 0.75, c.z1 - 1.4, 0.9, 0.1, 0.6, 0, {
        cut,
        color: 0xe8e8e4,
        seed: rng.next(),
      });
    }
  }

  // ---- lift cars in the shaft ----
  const shaftX = c.x1 - 0.8;
  const cars = Math.min(2, Math.max(1, Math.floor((c.z1 - c.z0) / 5)));
  for (let k = 0; k < cars; k++) {
    const z = c.z0 + (c.z1 - c.z0) * ((k + 0.5) / cars);
    const fy = Math.min(floors - 1, Math.floor(floors * (0.3 + k * 0.35)));
    const y = plan.levels[fy];
    b.box('metal', shaftX - 1.0, y + 1.35, z, 1.9, 2.4, 2.0, 0, {
      cut: plan.fitout(fy) + 0.01,
      color: 0xa9b0b6,
      seed: rng.next(),
    });
    b.box('interior', shaftX - 1.0, y + 1.3, z + 1.01, 1.5, 2.1, 0.06, 0, {
      cut: plan.fitout(fy) + 0.012,
      color: 0x8f979d,
      seed: rng.next(),
    });
    // guide rails (per storey so the collapse line cuts them properly)
    for (let fi = 0; fi < plan.floors; fi++) {
      const fy = plan.levels[fi];
      for (const s of [-1, 1]) {
        b.box('metal', shaftX - 1.0 + s * 1.0, fy, z, 0.1, plan.floorHeight(fi), 0.1, 0, {
          cut: plan.struct(fi),
          color: 0x7a828a,
          seed: rng.next(),
          pivot: 'bottom',
        });
      }
    }
  }
  // lift machine room
  b.box('metal', shaftX - 1.0, plan.topY + 0.4, (c.z0 + c.z1) / 2, 2.4, 1.4, clamp(c.z1 - c.z0 - 1, 2, 5), 0, {
    cut: 0.86,
    color: 0x596168,
    seed: rng.next(),
  });

  // ---- incoming utilities (trenches from the street) ----
  const outZ = plan.volumes[0].d / 2 + 16;
  const lines = [
    { color: C.pipeWater, r: 0.22, z: 0, y: -1.5 },
    { color: C.pipeDrain, r: 0.3, z: 1.2, y: -1.8 },
    { color: C.pipeGas, r: 0.13, z: -1.1, y: -1.2 },
    { color: C.pipeConduit, r: 0.1, z: -2.0, y: -1.0 },
    { color: C.pipeConduit, r: 0.1, z: -2.4, y: -1.0 },
  ];
  for (const l of lines) {
    b.box('pipe', l.z, l.y, (c.oz + outZ) / 2, l.r * 2, l.r * 2, outZ - c.oz, 0, {
      cut: 0.035,
      color: l.color,
      seed: rng.next(),
    });
  }
  // utility vault
  b.box('concrete', -3, -1.9, outZ - 3, 3.2, 1.8, 2.6, 0, {
    cut: 0.03,
    color: jitter(C.found, rng, 0.03),
    seed: rng.next(),
  });
  // riser sleeves at the core
  b.box('pipe', c.x0 + 2.0, 0.2, c.z0 + 1.0, 3.0, 0.12, 0.12, 0, {
    cut: 0.04,
    color: 0xd8d8d4,
    seed: rng.next(),
  });
  void spec;
}
