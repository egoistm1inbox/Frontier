import type { BuildCtx } from './ctx';
import { C, jitter } from './ctx';

/**
 * The debris field. Every element has a "fall" value: the amount of
 * devastation needed before it appears, so the rubble creeps outward as the
 * damage slider rises. Torn reinforcement is drawn in the rubble bucket with
 * rust colours so it reads as exposed steel.
 */
export function buildRubble(ctx: BuildCtx) {
  const { b, plan, rng, spec } = ctx;
  const lot = spec.lot;
  const w0 = plan.volumes[0].w;
  const d0 = plan.volumes[0].d;
  const hw = lot.w / 2;
  const hd = lot.d / 2;

  // pancaked floors: big slab plates lying around the base
  const bigChunks = Math.min(26, 8 + Math.floor(plan.floors / 2));
  for (let k = 0; k < bigChunks; k++) {
    const ang = rng.range(0, Math.PI * 2);
    const rad = rng.range(0.3, 1.0) * Math.max(w0, d0) * 0.75;
    const x = Math.cos(ang) * rad * 1.1 + lot.ox;
    const z = Math.sin(ang) * rad + lot.oz;
    const sx = rng.range(2.5, 7.5);
    const sz = rng.range(1.6, 4.5);
    const hy = rng.range(0.2, 0.9);
    b.box('rubble', x, hy / 2, z, sx, hy, sz, rng.range(0, Math.PI), {
      cut: 0,
      fall: rng.range(0.12, 0.55),
      color: jitter(0xb2ada4, rng, 0.06),
      seed: rng.next(),
    });
  }

  // concrete rubble + broken masonry
  const chunks = 50 + Math.min(70, plan.floors * 3);
  for (let k = 0; k < chunks; k++) {
    const ang = rng.range(0, Math.PI * 2);
    const rad = Math.pow(rng.next(), 0.6) * Math.max(hw, hd) * 1.12;
    const x = Math.cos(ang) * rad + lot.ox;
    const z = Math.sin(ang) * rad + lot.oz;
    const s = rng.range(0.4, 2.7);
    b.box('rubble', x, s * 0.35 + 0.08, z, s, s * rng.range(0.3, 0.8), s * rng.range(0.5, 1.1), rng.range(0, 3), {
      cut: 0,
      fall: rng.range(0.06, 0.5),
      color: jitter(rng.chance(0.25) ? 0x8f8a82 : 0xb7b1a7, rng, 0.08),
      seed: rng.next(),
    });
  }

  // collapse mounds hugging the stump
  const mounds = 5;
  for (let m = 0; m < mounds; m++) {
    const ang = (m / mounds) * Math.PI * 2 + rng.range(0, 1.2);
    const rad = Math.max(w0, d0) * rng.range(0.42, 0.8);
    const mx = Math.cos(ang) * rad + lot.ox;
    const mz = Math.sin(ang) * rad + lot.oz;
    for (let k = 0; k < 14; k++) {
      const s2 = rng.range(1.6, 6.5);
      const yy = rng.range(0, 5.2) + s2 * 0.35;
      b.box('rubble', mx + rng.range(-4, 4), yy, mz + rng.range(-4, 4), s2, s2 * rng.range(0.4, 1.0), s2 * rng.range(0.6, 1.2), rng.range(0, 3), {
        cut: 0,
        fall: rng.range(0.12, 0.45),
        color: jitter(rng.chance(0.4) ? 0x7a746c : 0x9e988f, rng, 0.1),
        seed: rng.next(),
      });
    }
  }

  // pancaked floors piled inside the stump footprint
  for (let k = 0; k < 16; k++) {
    const sx2 = rng.range(2.5, w0 * 0.5);
    const sz2 = rng.range(2.0, d0 * 0.5);
    b.box('rubble', rng.range(-w0 / 3, w0 / 3), rng.range(0.2, 2.4), rng.range(-d0 / 3, d0 / 3), sx2, rng.range(0.25, 0.7), sz2, rng.range(0, 3), {
      cut: 0,
      fall: rng.range(0.2, 0.6),
      color: jitter(rng.chance(0.4) ? 0x7d776f : 0xa39d94, rng, 0.08),
      seed: rng.next(),
    });
  }

  // fallen facade panels / cladding sheets
  const sheets = 14;
  for (let k = 0; k < sheets; k++) {
    const ang = rng.range(0, Math.PI * 2);
    const rad = rng.range(w0 * 0.3, Math.max(hw, hd) * 0.9);
    b.box('rubble', Math.cos(ang) * rad + lot.ox, 0.1, Math.sin(ang) * rad + lot.oz, rng.range(1.4, 3.2), 0.06, rng.range(0.9, 1.9), rng.range(0, 3), {
      cut: 0,
      fall: rng.range(0.05, 0.4),
      color: jitter(rng.chance(0.5) ? 0x9aa4ab : 0xd0cbc1, rng, 0.06),
      seed: rng.next(),
    });
  }

  // torn reinforcement in the debris
  for (let k = 0; k < 20; k++) {
    const ang = rng.range(0, Math.PI * 2);
    const rad = Math.pow(rng.next(), 0.6) * Math.max(hw, hd) * 0.85;
    const x = Math.cos(ang) * rad + lot.ox;
    const z = Math.sin(ang) * rad + lot.oz;
    const len = rng.range(1.0, 4.5);
    b.box('rubble', x, rng.range(0.2, 1.1), z, 0.07, 0.07, len, rng.range(0, 3), {
      cut: 0,
      fall: rng.range(0.08, 0.55),
      color: jitter(C.rust, rng, 0.12),
      seed: rng.next(),
    });
    if (rng.chance(0.5)) {
      b.box('rubble', x + 0.3, rng.range(0.2, 0.8), z, 0.07, 0.07, len * 0.6, rng.range(0, 3), {
        cut: 0,
        fall: rng.range(0.1, 0.6),
        color: jitter(C.rebar, rng, 0.1),
        seed: rng.next(),
      });
    }
  }

  // ash / dust drifts
  for (let k = 0; k < 10; k++) {
    const ang = rng.range(0, Math.PI * 2);
    const rad = rng.range(2, Math.max(hw, hd) * 0.95);
    b.disc('rubble', Math.cos(ang) * rad + lot.ox, 0.045, Math.sin(ang) * rad + lot.oz, rng.range(2, 7), 9, {
      cut: 0,
      fall: rng.range(0.2, 0.7),
      color: 0x5f5b57,
      seed: rng.next(),
    });
  }

  // collapsed wall leaning against the stump
  for (let k = 0; k < 3; k++) {
    const side = k % 2 === 0 ? 1 : -1;
    b.box('rubble', -w0 * 0.15 + k * 2.2, 1.2, side * (d0 / 2 + 2.6), rng.range(3, 6), 2.4, 0.5, rng.range(-0.4, 0.4), {
      cut: 0,
      fall: rng.range(0.25, 0.6),
      color: jitter(0xa9a399, rng, 0.05),
      seed: rng.next(),
    });
  }
}
