import * as THREE from 'three';
import { GeoBuilder } from '../../core/builder';
import type { Rng } from '../../core/rng';
import type { BuildingPlan } from '../plan';

/**
 * Tower crane. The mast is split into segments whose install progress is tied
 * to the structure, so the crane climbs the building floor by floor. The jib
 * lives in its own group and is re-positioned to the current mast top, which
 * lets it slew independently.
 */
export interface CraneParts {
  mast: THREE.BufferGeometry;
  jib: THREE.BufferGeometry;
  offsetX: number;
  mastTop: number;
}

export function buildCrane(plan: BuildingPlan, rng: Rng): CraneParts {
  const mastB = new GeoBuilder();
  mastB.rnd = () => rng.next();
  const jibB = new GeoBuilder();
  jibB.rnd = () => rng.next();

  const offsetX = Math.min(plan.volumes[0].w / 2 + 6.5, plan.volumes[0].w / 2 + 10);
  const H = plan.topY + 14;
  const base = 1.6;
  const segs = 10;
  const segH = (H - base) / segs;
  const legX = 0.95;
  const yellow = 0xe0a91d;

  for (let s = 0; s < segs; s++) {
    const y = base + s * segH;
    const cut = 0.04 + (s / segs) * 0.56;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        mastB.box('metal', offsetX + sx * legX, y, sz * legX, 0.16, segH, 0.16, 0, {
          cut,
          fall: 0.9,
          color: yellow,
          seed: rng.next(),
          pivot: 'bottom',
        });
      }
    }
    for (const [sx, sz, hx, hz] of [
      [0, -1, legX * 2, 0.1],
      [0, 1, legX * 2, 0.1],
      [-1, 0, 0.1, legX * 2],
      [1, 0, 0.1, legX * 2],
    ] as const) {
      mastB.box('metal', offsetX + sx * legX, y + segH - 0.12, sz * legX, hx, 0.1, hz, 0, {
        cut,
        fall: 0.9,
        color: yellow,
        seed: rng.next(),
      });
    }
  }

  // jib assembly, origin at mast top
  const dark = 0xd8a017;
  jibB.box('metal', 14, 0.35, 0, 28, 0.2, 0.16, 0, { cut: 0.05, fall: 0.9, color: yellow, seed: rng.next() });
  jibB.box('metal', 14, 0.35, -0.9, 28, 0.2, 0.16, 0, { cut: 0.05, fall: 0.9, color: yellow, seed: rng.next() });
  for (let k = 0; k < 9; k++) {
    jibB.box('metal', 2 + k * 3, 0.3, -0.45, 0.12, 0.12, 1.1, 0, {
      cut: 0.05,
      fall: 0.9,
      color: dark,
      seed: rng.next(),
    });
  }
  // counter jib + weights
  jibB.box('metal', -5.2, 0.35, 0, 10.4, 0.24, 1.8, 0, { cut: 0.05, fall: 0.9, color: yellow, seed: rng.next() });
  for (let k = 0; k < 3; k++) {
    jibB.box('metal', -3.4 - k * 1.1, -0.5, 0, 0.85, 1.3, 2.3, 0, {
      cut: 0.05,
      fall: 0.9,
      color: 0x767d83,
      seed: rng.next(),
    });
  }
  // tower head
  jibB.box('metal', 0, 2.4, 0, 0.5, 4.2, 0.5, 0, { cut: 0.05, fall: 0.9, color: yellow, seed: rng.next() });
  jibB.box('metal', 6.5, 4.35, 0, 13, 0.16, 0.16, 0, { cut: 0.05, fall: 0.9, color: yellow, seed: rng.next() });
  jibB.box('metal', -3.6, 4.35, 0, 7.2, 0.16, 0.16, 0, { cut: 0.05, fall: 0.9, color: yellow, seed: rng.next() });
  // cab
  jibB.box('metal', 2.2, -1.0, 0, 1.7, 1.9, 1.9, 0, { cut: 0.05, fall: 0.9, color: 0xdfe3e5, seed: rng.next() });
  jibB.box('metal', 2.2, -0.75, 0.96, 1.3, 1.1, 0.04, 0, { cut: 0.06, fall: 0.9, color: 0x3d5c66, seed: rng.next() });
  // trolley + hook block
  const hookR = 16;
  jibB.box('metal', hookR, 0.05, 0, 0.9, 0.35, 0.8, 0, { cut: 0.05, fall: 0.9, color: 0x8d949b, seed: rng.next() });
  jibB.box('metal', hookR, -6.5, 0, 0.05, 13, 0.05, 0, { cut: 0.05, fall: 0.9, color: 0x3a4046, seed: rng.next() });
  jibB.box('metal', hookR, -13.2, 0, 0.7, 0.9, 0.5, 0, { cut: 0.05, fall: 0.9, color: 0x6d757c, seed: rng.next() });

  return {
    mast: mastB.build().get('metal')!,
    jib: jibB.build().get('metal')!,
    offsetX,
    mastTop: H,
  };
}
