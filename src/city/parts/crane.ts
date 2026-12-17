import * as THREE from 'three';
import { GeoBuilder } from '../../core/builder';
import type { Rng } from '../../core/rng';
import type { BuildingPlan } from '../plan';

/**
 * Tower crane with a proper lattice: braced mast sections that climb with the
 * structure, a slewing unit, A-frame head with tie bars, counter-jib with
 * ballast and winch, a lattice jib with trolley and hook block, operator cab
 * and an aviation light.
 */
export interface CraneParts {
  mast: THREE.BufferGeometry;
  jib: THREE.BufferGeometry;
  offsetX: number;
  mastTop: number;
}

const YELLOW = 0xe3a91c;
const YELLOW_DK = 0xc08d12;
const STEEL = 0x8d949b;
const DARK = 0x3a4046;

export function buildCrane(plan: BuildingPlan, rng: Rng): CraneParts {
  const mastB = new GeoBuilder();
  mastB.rnd = () => rng.next();
  const jibB = new GeoBuilder();
  jibB.rnd = () => rng.next();

  const offsetX = plan.volumes[0].w / 2 + 8.5;
  const H = plan.topY + 15;
  const padH = 1.1;
  const legX = 0.75;
  const chord = 0.15;
  const secH = 6;

  // ---- foundation pad and anchor feet
  mastB.box('metal', offsetX, padH / 2, 0, 3.6, padH, 3.6, 0, {
    cut: -0.04,
    fall: 0.95,
    color: 0x9c968c,
    seed: rng.next(),
  });
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      mastB.box('metal', offsetX + sx * legX, padH + 0.3, sz * legX, 0.5, 0.6, 0.5, 0, {
        cut: 0.0,
        fall: 0.95,
        color: 0x6f767c,
        seed: rng.next(),
      });
    }
  }

  // ---- mast: chords + horizontal frames + X bracing
  const secs = Math.max(3, Math.round((H - padH) / secH));
  for (let s = 0; s < secs; s++) {
    const y = padH + s * secH;
    const cut = 0.03 + (s / secs) * 0.6;
    const col = s % 2 === 0 ? YELLOW : YELLOW_DK;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        mastB.box('metal', offsetX + sx * legX, y, sz * legX, chord, secH, chord, 0, {
          cut,
          fall: 0.95,
          color: col,
          seed: rng.next(),
          pivot: 'bottom',
        });
      }
    }
    // horizontal frames top and bottom of the section
    for (const fy of [0.12, secH - 0.12]) {
      for (const [sx, sz, hx, hz] of [
        [0, -1, legX * 2, 0.1],
        [0, 1, legX * 2, 0.1],
        [-1, 0, 0.1, legX * 2],
        [1, 0, 0.1, legX * 2],
      ] as const) {
        mastB.box('metal', offsetX + sx * legX, y + fy, sz * legX, hx, 0.1, hz, 0, {
          cut,
          fall: 0.95,
          color: col,
          seed: rng.next(),
        });
      }
    }
    // diagonal bracing on two faces (alternating direction per section)
    const dir = s % 2 === 0 ? 1 : -1;
    for (const [ax, az] of [
      [0, -1],
      [0, 1],
    ] as const) {
      const len = Math.hypot(legX * 2, secH);
      const ang = Math.atan2(secH, legX * 2) * dir;
      mastB.box('metal', offsetX + ax * legX, y + secH / 2, az * legX, 0.09, len, 0.09, 0, {
        cut,
        fall: 0.95,
        color: YELLOW_DK,
        seed: rng.next(),
      });
      void ang;
    }
  }

  // ---- slewing unit at the mast head
  mastB.box('metal', offsetX, H + 0.25, 0, 2.2, 0.5, 2.2, 0, {
    cut: 0.66,
    fall: 0.95,
    color: DARK,
    seed: rng.next(),
  });

  // ---- jib assembly, origin at the slewing centre
  const jibLen = Math.round(Math.min(46, 26 + plan.topY * 0.06));
  const jib = (x: number, y: number, z: number, sx: number, sy: number, sz: number, color = YELLOW, cut = 0.05) =>
    jibB.box('metal', x, y, z, sx, sy, sz, 0, { cut, fall: 0.95, color, seed: rng.next() });

  // bottom chords
  for (const z of [-0.85, 0.85]) {
    jib(jibLen / 2, 0.55, z, jibLen, 0.16, 0.16);
  }
  // top chord
  jib(jibLen / 2 - 0.4, 2.15, 0, jibLen - 0.8, 0.14, 0.14);
  // web members
  const webs = Math.round(jibLen / 3.2);
  for (let k = 0; k < webs; k++) {
    const x = 1.2 + (k * (jibLen - 2.4)) / (webs - 1);
    jib(x, 1.35, 0, 0.09, 1.9, 0.09, YELLOW_DK); // verticals between chords
    jib(x, 0.55, -0.85, 0.09, 0.09, 1.7, YELLOW_DK); // cross members
    if (k % 2 === 0) {
      jib(x + 0.8, 1.3, -0.85, 0.08, 1.8, 0.08, YELLOW_DK);
      jib(x + 0.8, 1.3, 0.85, 0.08, 1.8, 0.08, YELLOW_DK);
    }
  }
  // jib tip
  jib(jibLen + 0.3, 0.55, 0, 0.9, 1.7, 0.16);
  jib(jibLen - 0.2, 1.85, 0, 1.4, 0.14, 0.14);

  // counter-jib
  const cjLen = 15.5;
  for (const z of [-1.0, 1.0]) jib(-cjLen / 2, 0.55, z, cjLen, 0.16, 0.16);
  jib(-cjLen / 2, 0.1, 0, cjLen - 1, 0.08, 1.9, YELLOW_DK); // walkway
  // ballast stack
  for (let k = 0; k < 3; k++) {
    jib(-cjLen + 2.2 + k * 0.05, 0.05 - k * 0.62, 0, 1.5, 0.55, 2.9, 0x767d83);
  }
  jib(-cjLen + 2.2, 1.2, 0, 1.7, 1.1, 2.4, YELLOW_DK); // ballast frame
  // winch drum
  jib(-8.4, 1.05, 0, 1.2, 0.9, 1.5, STEEL);
  jib(-8.4, 1.6, 0, 1.4, 0.2, 1.7, DARK);

  // A-frame head + tie bars
  jib(0, 4.0, 0, 0.55, 7.0, 0.55, YELLOW);
  jib(0, 7.3, 0, 1.1, 0.35, 1.1, YELLOW_DK);
  for (const z of [-0.55, 0.55]) {
    jib(jibLen * 0.42, 4.3, z, 0.1, 0.1, 0.1, YELLOW_DK); // pendants anchorage
  }
  // pendant tie bars, stepped so they read as diagonals
  const apexY = 7.4;
  const pendant = (x0: number, y0: number, x1: number, y1: number, z: number, col = DARK) => {
    const n = 7;
    const stepX = (x1 - x0) / n;
    const stepY = (y1 - y0) / n;
    const segLen = Math.abs(stepX) * 1.25;
    for (let k = 0; k < n; k++) {
      jib(x0 + stepX * (k + 0.5), y0 + stepY * (k + 0.5), z, segLen, Math.abs(stepY) * 1.35, 0.08, col);
    }
  };
  for (const x of [jibLen * 0.34, jibLen * 0.68, jibLen * 0.95]) {
    pendant(0.3, apexY, x, 2.2, 0.45);
    pendant(0.3, apexY, x, 2.2, -0.45);
  }
  for (const x of [-cjLen * 0.5, -cjLen * 0.88]) {
    pendant(-0.3, apexY, x, 0.95, 0);
  }

  // operator cab
  jib(2.4, -1.35, 1.35, 1.9, 2.0, 1.7, 0xdfe3e5);
  jib(2.4, -1.0, 2.21, 1.4, 1.2, 0.04, 0x2f4854); // glazing
  jib(2.4, -1.0, 0.5, 1.4, 1.2, 0.04, 0x2f4854);
  jib(2.4, -2.4, 1.35, 2.1, 0.14, 1.9, DARK); // cab floor

  // trolley, hoist rope and hook block
  const trolleyX = jibLen * 0.42;
  jib(trolleyX, 0.32, 0, 1.0, 0.36, 1.9, STEEL);
  jib(trolleyX, -0.2, 0, 0.28, 0.5, 0.28, DARK);
  jib(trolleyX, -7.0, 0, 0.06, 13.0, 0.06, 0x2b3136);
  jib(trolleyX, -13.9, 0, 0.55, 0.85, 0.45, STEEL);
  jib(trolleyX, -14.6, 0, 0.22, 0.7, 0.22, DARK);
  jib(trolleyX, -15.15, 0, 0.16, 0.5, 0.5, STEEL);

  // aviation light at the apex
  jib(0, apexY + 0.25, 0, 0.18, 0.22, 0.18, 0xd8452f);

  return {
    mast: mastB.build().get('metal')!,
    jib: jibB.build().get('metal')!,
    offsetX,
    mastTop: H,
  };
}
