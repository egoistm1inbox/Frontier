import { clamp } from '../../core/rng';
import type { BuildCtx } from './ctx';
import { C, jitter } from './ctx';

/** Fit-out: office plates, partitions, furniture, ceiling services and lights. */
export function buildInterior(ctx: BuildCtx) {
  const { b, plan, rng, spec } = ctx;
  const c = plan.core;

  for (let i = 1; i < plan.floors; i++) {
    const vol = plan.vol(i);
    const y0 = plan.levels[i];
    const y1 = plan.levels[i + 1];
    const cut = plan.fitout(i);
    const ceil = y1 - plan.slab;
    const w = vol.w;
    const d = vol.d;
    const residential = spec.program === 'residential' || (spec.program === 'mixed' && i % 5 === 0);

    // partition walls around the core
    const wallH = Math.min(2.75, y1 - y0 - 0.5);
    const fallBase = rng.range(0.05, 0.35);

    // suspended ceiling: keeps the plenum ductwork out of the street view but
    // tears open in the ruin so the services are exposed
    b.box('interior', c.ox, ceil - 0.62, c.oz, Math.max(3, w - 0.7), 0.08, Math.max(3, d - 0.7), 0, {
      cut: cut + 0.03,
      fall: fallBase + rng.range(0, 0.3),
      color: jitter(rng.chance(0.5) ? 0x9a958d : 0x8b8781, rng, 0.03),
      seed: rng.next(),
    });
    for (const s of [-1, 1]) {
      b.box('interior', s * (c.x1 + 1.6), y0 + wallH / 2, c.oz + d * 0.12, 0.16, wallH, clamp(d * 0.3, 3, 9), 0, {
        cut,
        fall: fallBase + rng.range(0, 0.2),
        color: jitter(0x8f8b84, rng, 0.03),
        seed: rng.next(),
      });
    }
    // corridor glass partition
    b.panel('glass', c.ox, y0 + 1.35, c.z1 + 3.2, clamp(w * 0.5, 4, 14), 2.7, 'pz', {
      cut: cut + 0.004,
      color: 0x93a5ab,
      seed: rng.next(),
    });

    if (!residential) {
      // open plan desks
      const desks = Math.min(4, Math.max(2, Math.round(w / 12)));
      for (let k = 0; k < desks; k++) {
        const x = -w / 2 + 3.5 + k * (w - 7) / Math.max(1, desks - 1);
        const z = c.oz + clamp(d * 0.2, 4, 9);
        b.box('interior', x, y0 + 0.72, z, 1.7, 0.07, 0.85, 0, {
          cut: cut + 0.006,
          fall: fallBase + rng.range(0, 0.3),
          color: 0xb9a488,
          seed: rng.next(),
        });
        b.box('interior', x, y0 + 0.4, z, 0.1, 0.7, 0.1, 0, {
          cut: cut + 0.006,
          color: 0x6d7378,
          seed: rng.next(),
        });
        b.box('interior', x, y0 + 0.48, z + 0.7, 0.5, 0.5, 0.5, 0, {
          cut: cut + 0.008,
          fall: fallBase + 0.2,
          color: 0x4e545a,
          seed: rng.next(),
        });
      }
      // meeting room table
      if (w > 22) {
        b.box('interior', -w * 0.22, y0 + 0.74, c.oz - clamp(d * 0.22, 3, 8), 2.6, 0.08, 1.2, 0, {
          cut: cut + 0.007,
          fall: fallBase + 0.15,
          color: 0xa89078,
          seed: rng.next(),
        });
      }
    } else {
      // residential units
      const units = Math.min(4, Math.max(2, Math.round(w / 11)));
      for (let k = 0; k < units; k++) {
        const x = -w / 2 + (w / units) * (k + 0.5);
        const z = c.oz + d * 0.2;
        b.box('interior', x, y0 + 0.28, z, 1.6, 0.45, 2.0, 0, {
          cut: cut + 0.006,
          fall: fallBase + rng.range(0, 0.3),
          color: 0x9c968a,
          seed: rng.next(),
        });
        b.box('interior', x - 0.9, y0 + 0.4, z, 0.35, 0.75, 1.4, 0, {
          cut: cut + 0.008,
          fall: fallBase + 0.2,
          color: 0x8d7c66,
          seed: rng.next(),
        });
        // divider wall between units
        b.box('interior', x + w / units / 2, y0 + wallH / 2, z + 1.5, 0.14, wallH, clamp(d * 0.25, 3, 6), 0, {
          cut: cut + 0.005,
          fall: fallBase + 0.05,
          color: jitter(0xa5a198, rng, 0.03),
          seed: rng.next(),
        });
      }
    }

    // ceiling light troughs
    for (const s of [-1, 1]) {
      b.box('light', s * (w * 0.22), ceil - 0.18, c.oz, clamp(w * 0.3, 3, 12), 0.1, 0.24, 0, {
        cut: cut + 0.012,
        fall: rng.range(0.12, 0.45),
        color: 0xffe9c4,
        seed: rng.next(),
      });
    }
    // ceiling grid / services shadow
    b.box('metal', c.ox, ceil - 0.04, c.oz, clamp(w * 0.45, 4, 16), 0.05, 0.05, 0, {
      cut: cut + 0.01,
      color: 0x7d8288,
      seed: rng.next(),
    });
    // floor finish
    b.box('interior', 0, y0 + 0.03, 0, w - 1.4, 0.06, d - 1.4, 0, {
      cut: cut - 0.02,
      fall: rng.range(0.1, 0.4),
      color: rng.chance(0.4) ? 0x767b80 : 0x777167,
      seed: rng.next(),
    });
  }

  // sky lounge fit-out on the top storey
  const top = plan.floors - 1;
  const ty = plan.levels[top];
  const vol = plan.vol(top);
  b.box('interior', 0, ty + 0.56, 0, clamp(vol.w * 0.4, 6, 18), 1.12, 0.9, 0, {
    cut: plan.fitout(top) + 0.01,
    fall: 0.15,
    color: 0x6d5540,
    seed: rng.next(),
  });
  for (let k = -2; k <= 2; k++) {
    b.box('interior', k * 2.4, ty + 0.32, 3.2, 1.1, 0.5, 1.1, 0, {
      cut: plan.fitout(top) + 0.012,
      fall: 0.18,
      color: 0x6b7076,
      seed: rng.next(),
    });
  }
  void C;
}
