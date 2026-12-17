import { clamp } from '../../core/rng';
import { PHASE } from '../plan';
import type { BuildCtx } from './ctx';
import { C, Face, jitter } from './ctx';

/**
 * Building-site kit: perimeter scaffolding (with a full-height clad version for
 * buildings under refurbishment), a rack-and-pinion construction hoist, and the
 * plant you would find in a live lot — pump truck, excavator, containers,
 * material stacks, lighting tower.
 *
 * Everything is on the SITE rule: it appears with the structure, climbs with
 * the build front and is struck before the building is handed over.
 */

const TUBE = 0.11;

/** Outer scaffolding on the street faces, one lift per storey. */
export function buildScaffold(ctx: BuildCtx) {
  const { plan, spec } = ctx;
  const vol = plan.volumes[0];
  const renewal = spec.id % 7 === 3; // a few lots stay wrapped for refurbishment
  const faces: Face[] = renewal
    ? [new Face('z', 1, vol.w, vol.d), new Face('x', 1, vol.w, vol.d), new Face('z', -1, vol.w, vol.d), new Face('x', -1, vol.w, vol.d)]
    : [new Face('z', 1, vol.w, vol.d), new Face('x', 1, vol.w, vol.d)];

  const out = 0.95;
  // screen treatment: 0 open, 1 netted, 2 louvred, 3 printed wrap
  const screen = spec.id % 4;
  const screenTone = [0, 0, 0xb4673c, 0xdfe3e6][screen];
  for (const face of faces) {
    const len = face.len;
    const bays = Math.max(3, Math.round(len / 2.45));
    const bayW = len / bays;
    const lifts = renewal
      ? clamp(Math.round(plan.topY / 2.0), 4, 26)
      : clamp(Math.round(plan.levels[Math.min(6, plan.floors)] / 2.0), 3, 6);
    const top = lifts * 2.0;

    for (let k = 0; k <= bays; k++) {
      const s = -len / 2 + k * bayW;
      face.boxAt(ctx.b, 'site', s, top / 2, TUBE, top, TUBE, out + 0.72, {
        cut: plan.struct(0) - 0.01,
        fall: renewal ? 2 : plan.struct(1) + 0.34,
        color: 0xc2c9ce,
        seed: ctx.rng.next(),
      });
      // base jack
      face.boxAt(ctx.b, 'site', s, 0.1, 0.22, 0.2, 0.22, out + 0.72, {
        cut: plan.struct(0) - 0.01,
        fall: renewal ? 2 : plan.struct(1) + 0.34,
        color: 0x6d757c,
        seed: ctx.rng.next(),
      });
    }

    for (let l = 0; l < lifts; l++) {
      const y = l * 2.0;
      const cut = renewal ? plan.struct(0) - 0.01 : plan.struct(Math.min(plan.floors - 1, l));
      const fall = renewal ? 2 : plan.struct(Math.min(plan.floors - 1, l + 1)) + 0.02;
      // ledger at the lift, guardrail and toe board
      face.boxAt(ctx.b, 'site', 0, y + 2.0, len, TUBE, TUBE, out + 0.72, { cut, fall, color: 0xc2c9ce, seed: ctx.rng.next() });
      face.boxAt(ctx.b, 'site', 0, y + 1.05, len, TUBE, TUBE, out + 0.72, {
        cut,
        fall,
        color: 0xb0b7bc,
        seed: ctx.rng.next(),
      });
      face.boxAt(ctx.b, 'site', 0, y + 0.62, len, TUBE, TUBE, out + 0.72, {
        cut,
        fall,
        color: 0xb0b7bc,
        seed: ctx.rng.next(),
      });
      face.boxAt(ctx.b, 'clad', 0, y + 0.12, len, 0.16, 0.03, out + 0.7, {
        cut,
        fall,
        color: 0x9c7c46,
        seed: ctx.rng.next(),
      });
      // deck boards
      face.boxAt(ctx.b, 'clad', 0, y + 2.06, len - 0.1, 0.05, 0.8, out + 0.06, {
        cut,
        fall,
        color: jitter(0xb59a6b, ctx.rng, 0.06),
        seed: ctx.rng.next(),
      });
      // diagonal brace across every other bay
      if (l % 2 === 0) {
        for (let k = 0; k < bays; k += 2) {
          const s = -len / 2 + k * bayW;
          face.boxAt(ctx.b, 'site', s + bayW * 0.35, y + 1.0, 0.08, 1.95, 0.08, out + 0.72, {
            cut,
            fall,
            color: 0xb0b7bc,
            seed: ctx.rng.next(),
          });
        }
      }
      // transoms tying the frame back to the facade
      for (let k = 0; k <= bays; k += 2) {
        const s = -len / 2 + k * bayW;
        face.boxAt(ctx.b, 'site', s, y + 1.0, 0.07, 0.07, 1.5, out + 0.34, {
          cut,
          fall,
          color: 0x8d949b,
          seed: ctx.rng.next(),
        });
      }
      // --- screen treatments over the working platform
      if (screen === 1 && l % 2 === 0) {
        face.panelOne(ctx.b, 'glass', 0, y + 1.05, len, 2.0, out + 0.74, {
          cut,
          fall,
          color: 0xdfe4e2,
          seed: ctx.rng.next(),
        });
      } else if (screen === 2) {
        // louvred screen: three slats per lift
        for (let sl = 0; sl < 3; sl++) {
          face.boxAt(ctx.b, 'site', 0, y + 0.72 + sl * 0.42, len - 0.1, 0.17, 0.09, out + 0.78, {
            cut,
            fall,
            color: jitter(screenTone, ctx.rng, 0.05),
            seed: ctx.rng.next(),
          });
        }
      } else if (screen === 3 && l % 2 === 0) {
        face.panelOne(ctx.b, 'clad', 0, y + 1.05, len - 0.1, 1.95, out + 0.76, {
          cut,
          fall,
          color: jitter(0xe4e7e8, ctx.rng, 0.02),
          seed: ctx.rng.next(),
        });
      }
      if (renewal && l % 2 === 0 && screen === 0) {
        face.panelOne(ctx.b, 'glass', 0, y + 1.05, len, 2.0, out + 0.74, {
          cut,
          fall,
          color: 0xd8dcd8,
          seed: ctx.rng.next(),
        });
      }
    }
  }
}

/** Twin-mast rack and pinion hoist hanging off one corner. */
export function buildHoist(ctx: BuildCtx) {
  const { plan, spec, b, rng } = ctx;
  const vol = plan.volumes[0];
  const side = 1;
  const ox = side * (vol.w / 2 + 1.5);
  const oz = -vol.d / 2 + 3.0;
  const top = plan.topY - 2;
  const segs = Math.max(2, Math.round(top / 4));

  for (let s = 0; s < segs; s++) {
    const y = s * 4;
    const cut = plan.struct(Math.min(plan.floors - 1, Math.floor((s * 4) / spec.floorH)));
    const fall = PHASE.roofStart - 0.02;
    // mast chords
    for (const dx of [-0.45, 0.45]) {
      for (const dz of [-0.45, 0.45]) {
        b.box('site', ox + dx, y, oz + dz, 0.1, 4, 0.1, 0, { cut, fall, color: 0xd8b21c, seed: rng.next(), pivot: 'bottom' });
      }
    }
    // rack + braces
    b.box('site', ox, y + 2, oz, 0.9, 0.08, 0.9, 0, { cut, fall, color: 0x9aa2a8, seed: rng.next() });
    b.box('site', ox, y, oz, 1.0, 0.14, 1.0, 0, { cut, fall, color: 0x6d757c, seed: rng.next(), pivot: 'bottom' });
    // landing gate every 2 storeys
    if (s % 2 === 0) {
      b.box('site', ox - 0.55, y + 1.05, oz, 0.08, 2.0, 1.5, 0, { cut, fall, color: 0xb0b7bc, seed: rng.next() });
      b.box('site', ox - 1.2, y + 2.0, oz, 1.4, 0.1, 1.6, 0, { cut, fall, color: 0x8d949b, seed: rng.next() });
    }
  }

  // cage riding at a third of the height
  const cageY = Math.max(3, top * 0.35);
  const cageCut = plan.struct(1);
  b.box('site', ox - 0.1, cageY, oz, 1.9, 2.4, 1.5, 0, { cut: cageCut, fall: PHASE.roofStart - 0.03, color: 0xe0e4e6, seed: rng.next(), pivot: 'bottom' });
  b.box('site', ox - 1.08, cageY + 1.2, oz, 0.05, 1.6, 1.3, 0, { cut: cageCut, fall: PHASE.roofStart - 0.03, color: 0x2f4854, seed: rng.next(), pivot: 'bottom' });
  b.box('site', ox - 0.1, cageY - 0.1, oz, 2.0, 0.12, 1.6, 0, { cut: cageCut, fall: PHASE.roofStart - 0.03, color: 0x6d757c, seed: rng.next() });
}

/** Ground level plant scattered around the lot. */
export function buildSitePlant(ctx: BuildCtx) {
  const { b, plan, rng, spec } = ctx;
  const w0 = plan.volumes[0].w;
  const d0 = plan.volumes[0].d;
  const lot = spec.lot;
  const fx = (lot.w / 2 - 3.5) * 0.92;
  const fz = (lot.d / 2 - 3.5) * 0.92;

  // concrete pump truck at the kerb
  const px = -fx + 1.5;
  const pz = fz - 2.2;
  const truck = (x: number, y: number, z: number, sx: number, sy: number, sz: number, color: number, cut = 0.02) =>
    b.box('site', x, y, z, sx, sy, sz, 0, { cut, fall: 0.42, color, seed: rng.next() });
  truck(px, 1.05, pz, 8.2, 1.5, 2.5, 0xdfe1e2);
  truck(px - 2.6, 2.25, pz, 2.6, 1.5, 2.3, 0xe8eaeb); // cab
  truck(px - 2.6, 2.5, pz + 1.16, 1.6, 0.8, 0.05, 0x2f4854);
  truck(px + 1.0, 2.15, pz, 5.0, 1.1, 2.2, 0xb8452f); // pump body
  for (const ox2 of [-3.0, -1.6, 1.6, 3.0]) {
    for (const oz2 of [-1.2, 1.2]) {
      b.cyl('site', px + ox2, 0.55, pz + oz2, 0.55, 0.55, 0.35, 8, {
        cut: 0.02,
        fall: 0.42,
        color: 0x24282c,
        seed: rng.next(),
      });
    }
  }
  // folded boom
  for (let k = 0; k < 3; k++) {
    truck(px + 2.6 + k * 2.3, 2.9 + k * 0.55, pz, 4.2, 0.42, 0.42, 0xb8452f, 0.03);
  }
  // outriggers
  for (const oz2 of [-1, 1]) {
    truck(px + 2.0, 0.35, pz + oz2 * 2.4, 0.5, 0.35, 3.0, 0x6d757c);
  }

  // excavator inside the pit
  const ex = w0 / 2 + 3.0;
  const ez = -d0 / 2 - 2.0;
  if (plan.floors > 3) {
    b.box('site', ex, 0.55, ez, 4.2, 0.7, 1.9, 0, { cut: -0.02, fall: 0.16, color: 0x3d4146, seed: rng.next() });
    b.box('site', ex, 0.55, ez - 1.3, 4.2, 0.7, 0.9, 0, { cut: -0.02, fall: 0.16, color: 0x2f3438, seed: rng.next() });
    b.box('site', ex, 1.5, ez, 2.6, 1.2, 2.0, 0, { cut: -0.02, fall: 0.16, color: 0xc9962a, seed: rng.next() });
    b.box('site', ex + 0.9, 2.35, ez, 1.5, 1.2, 1.6, 0, { cut: -0.02, fall: 0.16, color: 0xd8a53a, seed: rng.next() });
    b.box('site', ex + 1.6, 3.15, ez - 2.6, 0.45, 3.4, 0.45, 0, { cut: -0.02, fall: 0.16, color: 0xc9962a, seed: rng.next() });
    b.box('site', ex + 3.4, 4.4, ez - 2.6, 3.2, 0.42, 0.42, 0, { cut: -0.02, fall: 0.16, color: 0xc9962a, seed: rng.next() });
    b.box('site', ex + 5.0, 3.2, ez - 2.6, 0.4, 2.6, 0.4, 0, { cut: -0.02, fall: 0.16, color: 0xc9962a, seed: rng.next() });
    b.box('site', ex + 5.1, 1.9, ez - 2.6, 1.4, 1.3, 1.3, 0, { cut: -0.02, fall: 0.16, color: 0x7d8388, seed: rng.next() });
  }

  // site cabins, one used as the office, one as the canteen
  for (let k = 0; k < 2; k++) {
    const cx = fx - 1.2;
    const cz = -fz + 1.4 + k * 2.45;
    b.box('site', cx, 1.32, cz, 6.0, 2.6, 2.35, 0, { cut: 0.0, fall: 0.5, color: k === 0 ? 0xdfe1e0 : 0xd6d8d4, seed: rng.next() });
    b.box('site', cx, 2.72, cz, 6.2, 0.16, 2.55, 0, { cut: 0.0, fall: 0.5, color: 0x8d949b, seed: rng.next() });
    b.box('site', cx - 1.6, 1.6, cz + 1.19, 1.2, 1.0, 0.05, 0, { cut: 0.0, fall: 0.5, color: 0x37505c, seed: rng.next() });
    b.box('site', cx + 1.0, 1.6, cz + 1.19, 2.2, 0.9, 0.05, 0, { cut: 0.0, fall: 0.5, color: 0x37505c, seed: rng.next() });
    b.box('site', cx + 2.9, 1.05, cz + 1.25, 0.1, 2.1, 0.06, 0, { cut: 0.0, fall: 0.5, color: 0x4b5157, seed: rng.next() });
  }

  // rebar bundles and block pallets on the laydown
  for (let k = 0; k < 4; k++) {
    const bx = -fx + 8.5 + k * 1.1;
    const bz = -fz + 6.5;
    b.box('site', bx, 0.34, bz, 9.0, 0.62, 0.85, 0, {
      cut: 0.02,
      fall: 0.46,
      color: jitter(0x8a5a3c, rng, 0.06),
      seed: rng.next(),
    });
  }
  for (let k = 0; k < 3; k++) {
    b.box('site', -fx + 6.0 + k * 1.3, 0.42, -fz + 3.2, 1.2, 0.8, 1.2, 0, {
      cut: 0.02,
      fall: 0.46,
      color: jitter(0xb9b2a4, rng, 0.05),
      seed: rng.next(),
    });
  }
  // lighting tower
  const lx = fx - 1.0;
  const lz = fz - 6.0;
  b.box('site', lx, 3.0, lz, 0.16, 6.0, 0.16, 0, { cut: 0.03, fall: 0.44, color: 0x6d757c, seed: rng.next() });
  b.box('site', lx, 6.1, lz, 1.5, 0.14, 0.4, 0, { cut: 0.03, fall: 0.44, color: 0x4b5157, seed: rng.next() });
  b.box('site', lx, 0.2, lz, 1.6, 0.4, 0.7, 0, { cut: 0.03, fall: 0.44, color: 0xd8a53a, seed: rng.next() });
  // portable toilet
  b.box('site', -fx + 3.0, 1.1, fz - 5.0, 1.1, 2.2, 1.1, 0, { cut: 0.0, fall: 0.5, color: 0x2f6ea8, seed: rng.next() });
  // wheelbarrow
  b.box('site', px + 6.0, 0.5, pz - 3.0, 1.2, 0.5, 0.6, 0, { cut: 0.02, fall: 0.44, color: C.cone, seed: rng.next() });
}
