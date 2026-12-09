// Mechanical hyena: procedural hard-surface model (rigid-skinned to 40 bones) + procedural rig
// (gait cycles with ground-planted feet, two-bone leg IK, spine flex, chain tail, bristling dorsal blades, and
// keyframed one-shot actions: bite, bark, laugh, eat, sniff). Authored in body units, 1 unit ≈ shoulder height.
import { Kit, sell, loft, cyl, torus, extrude } from './kit.js';
import { I4, M, T, S, Rx, Ry, Rz, R, frame, pt, pos, segFrame, ik2, V, wrapA } from './xf.js';

export const K = 4.3;           // metres per body unit → shoulder ≈ 4.3 m, nose-to-rump ≈ 9.5 m (≈ 2× a car)
export const MAT = { armor: 0, blade: 1, leg: 2, rib: 3, frame: 4, steel: 5, cyan: 6, red: 7, paint: 8, eye: 9, maw: 10 };
export const B = { root: 0, chest: 1, hips: 2, neck: 3, head: 4, jaw: 5, leg: 6, tail: 22, tip: 30, blade: 31 };
export const NB = 40, TAIL_N = 8, TAIL_L = 0.075;
// legs: 0 FL, 1 FR, 2 HL, 3 HR → bones B.leg + i*4 + (0 upper, 1 lower, 2 third, 3 paw)
const LEG = [
  { front: true, side: 1, joint: [0.23, -0.16, 0.33], home: [0.25, 0.6], len: [0.31, 0.33, 0.1] },
  { front: true, side: -1, joint: [-0.23, -0.16, 0.33], home: [-0.25, 0.6], len: [0.31, 0.33, 0.1] },
  { front: false, side: 1, joint: [0.215, -0.08, -0.33], home: [0.24, -0.5], len: [0.28, 0.29, 0.21] },
  { front: false, side: -1, joint: [-0.215, -0.08, -0.33], home: [-0.24, -0.5], len: [0.28, 0.29, 0.21] },
];
// dorsal blades: parent bone, attach point, size, variant
const BLADES = [
  [B.neck, [0, 0.125, 0.05], 0.85, 1], [B.neck, [0, 0.12, 0.2], 0.95, 0],
  [B.chest, [0, 0.29, 0.4], 1.3, 2], [B.chest, [0, 0.31, 0.25], 1.38, 0], [B.chest, [0, 0.31, 0.1], 1.25, 1],
  [B.root, [0, 0.28, -0.02], 1.05, 0], [B.root, [0, 0.27, -0.16], 0.9, 2],
  [B.hips, [0, 0.235, -0.14], 0.7, 0], [B.hips, [0, 0.21, -0.28], 0.52, 1],
];

// ---------------------------------------------------------------------------------------------------------------
// model
// ---------------------------------------------------------------------------------------------------------------
const fin = (k, variant) => {
  // hooked, back-swept fin in (z, y); variant 1 = double tip, 2 = notched leading edge
  const p = variant === 1
    ? [[0.12, 0], [0.06, 0.15], [0.02, 0.25], [-0.02, 0.21], [-0.06, 0.37], [-0.15, 0.45], [-0.11, 0.31], [-0.1, 0.15], [-0.11, 0]]
    : variant === 2
      ? [[0.12, 0], [0.08, 0.1], [0.1, 0.15], [0.02, 0.22], [-0.06, 0.36], [-0.16, 0.44], [-0.11, 0.3], [-0.1, 0.15], [-0.11, 0]]
      : [[0.12, 0], [0.05, 0.17], [-0.04, 0.34], [-0.15, 0.44], [-0.11, 0.3], [-0.1, 0.14], [-0.11, 0]];
  return p.map(([z, y]) => [z * k, y * k]);
};

export function buildHyena(gl) {
  const kit = new Kit(1), A = (g, xf, mat, bone, ex = 0) => kit.add(g, xf, mat, bone, ex);
  const both = (g, x, rest, mat, bone, ex) => { A(g, M(T(x, 0, 0), rest), mat, bone, ex); A(g, M(S(-1, 1, 1), T(x, 0, 0), rest), mat, bone, ex); };
  const along = (rings, seg = 14) => loft(rings, seg);     // loft runs +Z
  const down = Rx(Math.PI / 2);                             // +Z → −Y (limb geometry hangs from the joint)

  // ---- root: belly cage of cream ribs around a dark core, a spine beam and a back plate --------------------
  A(sell(0.18, 0.18, 0.3, 0.6, 0.7), T(0, -0.02, 0), MAT.frame, B.root);
  A(along([{ z: -0.32, w: 0.05, h: 0.04, e: 0.5 }, { z: 0.32, w: 0.05, h: 0.04, e: 0.5 }]), T(0, 0.17, 0), MAT.frame, B.root);
  for (let i = 0; i < 5; i++) {
    const z = -0.2 + i * 0.1, w = 0.225 - Math.abs(i - 2) * 0.006;
    A(along([{ z: -0.028, w: w * 0.94, h: 0.21, e: 0.75, hb: 1.12 }, { z: -0.013, w, h: 0.225, e: 0.75, hb: 1.15 }, { z: 0.013, w, h: 0.225, e: 0.75, hb: 1.15 }, { z: 0.028, w: w * 0.94, h: 0.21, e: 0.75, hb: 1.12 }], 22), T(0, -0.03, z), MAT.rib, B.root);
  }
  A(sell(0.15, 0.055, 0.27, 0.35, 0.5), T(0, 0.23, 0), MAT.armor, B.root, 0.3);
  both(sell(0.035, 0.1, 0.13, 0.35, 0.5), 0.185, M(T(0, 0.12, 0.02), Rz(-0.3)), MAT.armor, B.root, 0.6);

  // ---- chest: deep armoured torso, shoulder pauldrons with cyan slots, keel -------------------------------
  A(sell(0.2, 0.26, 0.28, 0.5, 0.6), T(0, -0.02, 0.2), MAT.frame, B.chest);
  A(sell(0.17, 0.08, 0.26, 0.35, 0.5), M(T(0, 0.235, 0.21), Rx(-0.08)), MAT.armor, B.chest, 0.1);
  both(sell(0.06, 0.21, 0.22, 0.3, 0.5), 0.19, M(T(0, 0.03, 0.14), Rz(-0.12)), MAT.armor, B.chest, 0.2);
  A(sell(0.14, 0.13, 0.19, 0.5, 0.6), T(0, -0.22, 0.31), MAT.armor, B.chest, 0.4);
  both(sell(0.095, 0.2, 0.17, 0.4, 0.6), 0.25, M(T(0, -0.02, 0.33), Rz(-0.18), Rx(0.12)), MAT.armor, B.chest, 0.5);
  both(sell(0.016, 0.13, 0.022, 0.3, 0.3), 0.335, M(T(0, 0.0, 0.25), Rz(-0.18), Rx(0.35)), MAT.cyan, B.chest, 1);
  for (let i = 0; i < 4; i++) both(sell(0.012, 0.024, 0.032, 0.3, 0.3), 0.245, M(T(0, 0.15 - i * 0.004, 0.06 - i * 0.07), Rz(-0.12)), MAT.cyan, B.chest, 0.8);
  A(cyl(0.11, 0.1, 0.06, 18), M(T(0, 0.1, 0.46), Rx(Math.PI / 2 - 0.3)), MAT.frame, B.chest);

  // ---- hips: rounded rump armour, motor discs, scooter tail-light band, cyan slots ---------------------------
  A(sell(0.18, 0.2, 0.24, 0.5, 0.6), T(0, -0.02, -0.22), MAT.frame, B.hips);
  A(sell(0.195, 0.18, 0.21, 0.4, 0.5), T(0, 0.05, -0.34), MAT.armor, B.hips, 0.7);
  A(sell(0.15, 0.055, 0.19, 0.35, 0.5), M(T(0, 0.2, -0.16), Rx(0.1)), MAT.armor, B.hips, 0.9);
  const disc = M(Rz(Math.PI / 2));
  both(cyl(0.14, 0.14, 0.05, 28), 0.21, M(T(0, -0.08, -0.33), disc), MAT.armor, B.hips, 0.15);
  both(cyl(0.098, 0.098, 0.06, 24), 0.215, M(T(0, -0.08, -0.33), disc), MAT.frame, B.hips);
  A(sell(0.13, 0.036, 0.025, 0.25, 0.3), M(T(0, 0.1, -0.545), Rx(-0.2)), MAT.red, B.hips, 1);
  both(sell(0.03, 0.022, 0.02, 0.3, 0.3), 0.115, M(T(0, 0.02, -0.53), Rx(-0.1)), MAT.steel, B.hips);
  both(sell(0.009, 0.05, 0.016, 0.3, 0.3), 0.198, M(T(0, 0.03, -0.42), Rx(0.3)), MAT.cyan, B.hips, 1);
  both(sell(0.009, 0.03, 0.012, 0.3, 0.3), 0.196, M(T(0, 0.04, -0.47), Rx(0.3)), MAT.cyan, B.hips, 0.7);
  A(cyl(0.04, 0.035, 0.05, 14), M(T(0, 0.04, -0.54), Rx(Math.PI / 2)), MAT.frame, B.hips);

  // ---- neck: collar plates over a hydraulic core ------------------------------------------------------------
  A(along([{ z: -0.02, w: 0.1, h: 0.11, e: 0.7 }, { z: 0.32, w: 0.085, h: 0.095, e: 0.7 }]), I4(), MAT.frame, B.neck);
  for (let i = 0; i < 3; i++) A(sell(0.15 - i * 0.014, 0.145 - i * 0.012, 0.08, 0.45, 0.7), M(T(0, 0.018, 0.04 + i * 0.1), Rx(-0.12)), MAT.armor, B.neck, 1.1 + i * 0.3);
  both(cyl(0.012, 0.012, 0.3, 8), 0.05, M(T(0, -0.085, 0.15), Rx(Math.PI / 2)), MAT.steel, B.neck);

  // ---- head: armoured wolf skull, long snout, red visor stripe, slanted cyan eyes, ears, fangs ---------------
  A(along([{ z: -0.05, w: 0.1, h: 0.09, e: 0.6 }, { z: 0.04, w: 0.135, h: 0.115, e: 0.6, hb: 0.9 }, { z: 0.15, w: 0.12, h: 0.095, e: 0.6, hb: 0.8 }], 20), T(0, 0.02, 0), MAT.armor, B.head, 2.1);
  A(along([{ z: 0.13, y: 0.0, w: 0.098, h: 0.08, e: 0.55, hb: 0.7 }, { z: 0.26, y: -0.016, w: 0.078, h: 0.064, e: 0.55, hb: 0.7 }, { z: 0.37, y: -0.03, w: 0.058, h: 0.05, e: 0.55, hb: 0.7 }, { z: 0.415, y: -0.036, w: 0.042, h: 0.036, e: 0.6, hb: 0.7 }], 18), I4(), MAT.armor, B.head, 2.6);
  A(sell(0.04, 0.028, 0.026, 0.4, 0.5), T(0, -0.02, 0.42), MAT.frame, B.head);
  A(along([{ z: 0.165, y: -0.005, w: 0.1, h: 0.084, e: 0.55, hb: 0.72 }, { z: 0.2, y: -0.008, w: 0.096, h: 0.081, e: 0.55, hb: 0.72 }], 18), I4(), MAT.paint, B.head, 0.4);
  both(sell(0.045, 0.012, 0.022, 0.3, 0.5), 0.07, M(T(0, 0.05, 0.15), Ry(0.6), Rz(-0.5)), MAT.paint, B.head, 0.4);
  both(sell(0.065, 0.02, 0.075, 0.3, 0.5), 0.062, M(T(0, 0.078, 0.12), Ry(0.35), Rz(-0.38), Rx(-0.05)), MAT.armor, B.head, 2.9);
  both(sell(0.04, 0.02, 0.05, 0.5, 0.5), 0.073, M(T(0, 0.033, 0.165), Ry(0.5), Rz(-0.42)), MAT.frame, B.head);
  both(sell(0.03, 0.011, 0.042, 0.5, 0.5), 0.08, M(T(0, 0.036, 0.172), Ry(0.5), Rz(-0.42)), MAT.eye, B.head, 1);
  both(sell(0.035, 0.06, 0.085, 0.35, 0.5), 0.098, M(T(0, -0.02, 0.05), Ry(0.1)), MAT.armor, B.head, 3.3);
  const ear = extrude([[-0.065, 0], [0.06, 0], [0.0, 0.12], [-0.045, 0.25]], 0.026, 0.1);
  both(ear, 0.07, M(T(0, 0.09, -0.01), Rz(-0.38), Rx(-0.3)), MAT.blade, B.head);
  both(extrude([[-0.035, 0.01], [0.03, 0.01], [-0.022, 0.15]], 0.03, 0), 0.074, M(T(0.006, 0.095, 0.0), Rz(-0.38), Rx(-0.3)), MAT.frame, B.head);
  A(sell(0.04, 0.02, 0.13, 0.3, 0.5), T(0, 0.12, 0.04), MAT.blade, B.head);
  for (let i = 0; i < 6; i++) {
    const z = 0.18 + i * 0.04, w = 0.094 - (z - 0.13) * 0.17, big = i === 5;
    both(cyl(big ? 0.016 : 0.011, 0.001, big ? 0.06 : 0.032, 6), w - 0.012, M(T(0, -0.035 - z * 0.06 - (big ? 0.022 : 0.012), z), Rx(Math.PI)), MAT.steel, B.head);
  }
  A(sell(0.06, 0.012, 0.13, 0.6, 0.6), T(0, -0.05, 0.27), MAT.maw, B.head, 1);

  // ---- jaw ----------------------------------------------------------------------------------------------------
  A(along([{ z: -0.02, y: -0.01, w: 0.085, h: 0.034, e: 0.55 }, { z: 0.18, y: -0.02, w: 0.07, h: 0.033, e: 0.55 }, { z: 0.34, y: -0.02, w: 0.048, h: 0.026, e: 0.55 }]), I4(), MAT.armor, B.jaw, 3.7);
  A(sell(0.06, 0.012, 0.1, 0.4, 0.5), T(0, -0.045, 0.12), MAT.frame, B.jaw);
  for (let i = 0; i < 5; i++) {
    const z = 0.11 + i * 0.05, w = 0.08 - z * 0.1, big = i === 4;
    both(cyl(big ? 0.014 : 0.01, 0.001, big ? 0.05 : 0.03, 6), w - 0.012, T(0, 0.005 + (big ? 0.025 : 0.014), z), MAT.steel, B.jaw);
  }
  A(sell(0.035, 0.008, 0.12, 0.6, 0.6), T(0, 0.012, 0.2), MAT.maw, B.jaw, 0.6);
  both(cyl(0.022, 0.022, 0.03, 12), 0.075, Rz(Math.PI / 2), MAT.frame, B.jaw);

  // ---- legs (authored for the left side, +X outward; right side is mirrored by its bone matrix) ---------------
  const strut = (len, w0, h0, w1, h1) => loft([{ z: 0, w: w0, h: h0, e: 0.5 }, { z: len, w: w1, h: h1, e: 0.5 }], 12);
  const joint = (r, w) => cyl(r, r, w, 16);
  const paw = (b) => {
    A(sell(0.072, 0.036, 0.085, 0.4, 0.5), T(0, 0.038, 0.015), MAT.leg, b);
    A(sell(0.055, 0.024, 0.06, 0.4, 0.5), T(0, 0.074, -0.02), MAT.frame, b);
    for (const x of [-0.044, 0, 0.044]) {
      A(sell(0.02, 0.022, 0.048, 0.5, 0.6), T(x, 0.023, 0.095), MAT.steel, b);
      A(cyl(0.015, 0.002, 0.065, 6), M(T(x, 0.017, 0.15), Rx(Math.PI / 2 + 0.5)), MAT.steel, b);
    }
    A(cyl(0.01, 0.002, 0.04, 6), M(T(0.05, 0.06, -0.02), Rx(Math.PI / 2 + 0.9)), MAT.steel, b);
  };
  for (const front of [true, false]) {
    const b0 = B.leg + (front ? 0 : 8), L = LEG[front ? 0 : 2].len;
    // upper
    A(strut(L[0], 0.06, 0.065, 0.05, 0.055), down, MAT.frame, b0);
    if (front) A(sell(0.085, 0.17, 0.11, 0.4, 0.6), T(0.03, -0.12, 0.0), MAT.armor, b0, 4.1);
    else {
      A(sell(0.085, 0.17, 0.14, 0.4, 0.6), T(0.035, -0.11, 0.03), MAT.armor, b0, 4.4);
      A(cyl(0.05, 0.05, 0.03, 20), M(T(0.135, 0, 0), Rz(Math.PI / 2)), MAT.red, b0, 1);
      A(cyl(0.072, 0.072, 0.02, 20), M(T(0.13, 0, 0), Rz(Math.PI / 2)), MAT.frame, b0);
      for (let k = 0; k < 4; k++) A(sell(0.008, 0.03, 0.008, 0.4, 0.4), M(T(0.147, 0, 0), Rx(k * Math.PI / 2), T(0, 0.045, 0)), MAT.steel, b0);
    }
    A(joint(0.062, 0.14), M(T(0, -L[0], 0), Rz(Math.PI / 2)), MAT.frame, b0);
    A(cyl(0.011, 0.011, L[0] * 0.75, 8), M(T(-0.03, -L[0] * 0.5, front ? -0.065 : 0.07), Rx(front ? 0.08 : -0.1)), MAT.steel, b0);
    // lower
    A(strut(L[1], 0.055, 0.065, 0.04, 0.05), down, MAT.leg, b0 + 1);
    A(sell(0.058, L[1] * 0.4, 0.05, 0.4, 0.5), T(0, -L[1] * 0.42, front ? 0.035 : -0.035), MAT.leg, b0 + 1, 0.5);
    A(cyl(0.01, 0.01, L[1] * 0.7, 8), T(0, -L[1] * 0.48, front ? -0.045 : 0.045), MAT.steel, b0 + 1);
    A(joint(0.048, 0.12), M(T(0, -L[1], 0), Rz(Math.PI / 2)), MAT.frame, b0 + 1);
    // third (pastern / metatarsus)
    A(strut(L[2], 0.042, 0.046, 0.038, 0.04), down, MAT.leg, b0 + 2);
    if (!front) A(cyl(0.009, 0.009, L[2] * 0.75, 8), T(0, -L[2] * 0.5, -0.04), MAT.steel, b0 + 2);
    A(sell(0.044, 0.034, 0.044, 0.5, 0.5), T(0, -L[2], 0), MAT.frame, b0 + 2);
    paw(b0 + 3);
    // copy the left leg to the right-hand bones (mirror happens in the bone matrix)
  }
  // duplicate left-leg geometry onto right-leg bones
  {
    const src = kit.g, add = [];
    for (let j = 0; j < src.n; j++) {
      const b = src.v[j * 9 + 8];
      if ((b >= B.leg && b < B.leg + 4) || (b >= B.leg + 8 && b < B.leg + 12)) add.push(j);
    }
    const map = new Map(); for (const j of add) { map.set(j, src.n); const o = j * 9; src.v.push(...src.v.slice(o, o + 8), src.v[o + 8] + 4); }
    const I = src.i.slice();
    for (let t = 0; t < I.length; t += 3) if (map.has(I[t]) && map.has(I[t + 1]) && map.has(I[t + 2])) src.i.push(map.get(I[t]), map.get(I[t + 1]), map.get(I[t + 2]));
  }

  // ---- tail: chain links + forked claw ---------------------------------------------------------------------
  for (let i = 0; i < TAIL_N; i++) A(torus(0.02, 0.0075, 1.7, 14, 6), M(T(0, 0, TAIL_L * 0.5), Rz(i % 2 ? Math.PI / 2 : 0)), MAT.frame, B.tail + i);
  A(cyl(0.022, 0.016, 0.06, 12), M(T(0, 0, 0.02), Rx(Math.PI / 2)), MAT.frame, B.tip);
  const prong = extrude([[0, -0.012], [0.07, -0.01], [0.115, 0.012], [0.15, 0.05], [0.1, 0.022], [0.05, 0.012], [0, 0.012]], 0.016, 0.1);
  for (let k = 0; k < 3; k++) A(prong, M(Rz(k * 2.094 + 0.3), T(0, 0.012, 0.035), Rx(-0.25)), MAT.blade, B.tip);

  // ---- dorsal blades ------------------------------------------------------------------------------------
  BLADES.forEach(([, , size, variant], i) => {
    const b = B.blade + i;
    A(extrude(fin(size, variant), 0.032, 0.1), I4(), MAT.blade, b, i * 0.37);
    A(sell(0.026, 0.025, 0.085 * size, 0.4, 0.5), T(0, 0.0, -0.005), MAT.frame, b);
    if (size > 0.6) A(extrude([[-0.0, 0.1 * size], [-0.05 * size, 0.1 * size], [-0.04 * size, 0.2 * size]], 0.03, 0), I4(), MAT.frame, b);
    if (size > 0.9) A(extrude([[-0.06 * size, 0.25 * size], [-0.09 * size, 0.27 * size], [-0.085 * size, 0.33 * size]], 0.03, 0), I4(), MAT.frame, b);
  });
  return kit.build(gl);
}

// ---------------------------------------------------------------------------------------------------------------
// rig
// ---------------------------------------------------------------------------------------------------------------
// gait library — S: stride (body units per cycle), duty: stance fraction, off: phase per leg [FL, FR, HL, HR]
const GAITS = {
  walk: { S: 0.8, duty: 0.66, off: [0.25, 0.75, 0.0, 0.5], lift: 0.09, bob: 0.012, flex: 0.02 },
  trot: { S: 1.25, duty: 0.46, off: [0.0, 0.5, 0.5, 0.0], lift: 0.13, bob: 0.022, flex: 0.04 },
  gallop: { S: 2.5, duty: 0.3, off: [0.52, 0.62, 0.0, 0.1], lift: 0.19, bob: 0.05, flex: 0.16 },
};
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** keyframes [[t, v], …] with smoothstep easing between keys */
const kf = (t, keys) => {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) if (t <= keys[i][0]) { const [t0, v0] = keys[i - 1], [t1, v1] = keys[i]; return v0 + (v1 - v0) * ss(0, 1, (t - t0) / (t1 - t0)); }
  return keys[keys.length - 1][1];
};
export const ACTIONS = { bite: 0.85, bark: 0.62, laugh: 2.6, eat: 1.9, sniff: 2.6, snarl: 1.2 };

/** Pose-space offsets of a one-shot action at time t (seconds since start). */
function actionPose(a, out) {
  const t = a.t, d = ACTIONS[a.type];
  const env = ss(0, 0.12, t) * (1 - ss(d - 0.18, d, t));
  switch (a.type) {
    case 'bite':
      out.neck += kf(t, [[0, 0], [0.28, -0.3], [0.42, 0.55], [0.6, 0.35], [0.85, 0]]);
      out.head += kf(t, [[0, 0], [0.28, -0.35], [0.42, 0.22], [0.85, 0]]);
      out.jaw = Math.max(out.jaw, kf(t, [[0, 0], [0.26, 0.95], [0.36, 0.95], [0.42, 0.0], [0.85, 0.04]]));
      out.roll += Math.sin(t * 28) * 0.3 * ss(0.42, 0.5, t) * (1 - ss(0.7, 0.85, t));
      out.pitch += kf(t, [[0, 0], [0.28, -0.04], [0.42, 0.07], [0.85, 0]]);
      out.lunge += kf(t, [[0, 0], [0.28, -0.04], [0.42, 0.08], [0.85, 0]]);
      out.hackles += env * 0.8; out.aim = 1; break;
    case 'bark':
      out.neck += kf(t, [[0, 0], [0.08, -0.36], [0.26, -0.2], [0.62, 0]]);
      out.head += kf(t, [[0, 0], [0.08, -0.32], [0.3, -0.1], [0.62, 0]]);
      out.jaw = Math.max(out.jaw, kf(t, [[0, 0], [0.06, 0.8], [0.18, 0.2], [0.3, 0.0]]));
      out.pitch += kf(t, [[0, 0], [0.08, -0.07], [0.3, 0], [0.62, 0]]);
      out.lift += kf(t, [[0, 0], [0.08, 0.03], [0.3, 0]]);
      out.hackles += env; out.aim = 0.6; break;
    case 'laugh': {
      const f = Math.sin(t * Math.PI * 2 * 6.5), g = Math.abs(f);
      out.neck += -0.38 * env + 0.05 * f * env;
      out.head += (-0.22 + 0.07 * f) * env;
      out.jaw = Math.max(out.jaw, (0.22 + 0.32 * g) * env);
      out.lift += 0.012 * Math.sin(t * Math.PI * 2 * 6.5 + 1) * env;
      out.pitch += -0.04 * env;
      out.roll += 0.06 * Math.sin(t * 3.1) * env;
      out.rattle += env; out.wag += env; out.aim = 0.2; break;
    }
    case 'eat':
      out.neck += kf(t, [[0, 0], [0.32, 0.8], [0.5, 0.92], [0.8, 0.45], [1.3, 0.55], [1.9, 0]]);
      out.head += kf(t, [[0, 0], [0.32, 0.5], [0.5, 0.55], [0.8, -0.25], [1.3, -0.1], [1.9, 0]]);
      out.jaw = Math.max(out.jaw, kf(t, [[0, 0], [0.3, 0.85], [0.5, 0.0], [1.9, 0.05]]));
      out.roll += Math.sin(t * 25) * 0.35 * ss(0.55, 0.7, t) * (1 - ss(1.1, 1.35, t));
      out.yaw += Math.sin(t * 25 + 1) * 0.18 * ss(0.55, 0.7, t) * (1 - ss(1.1, 1.35, t));
      out.pitch += kf(t, [[0, 0], [0.4, 0.06], [0.8, -0.02], [1.9, 0]]);
      out.crouch += 0.5 * env; out.aim = 0.9; break;
    case 'sniff':
      out.neck += 0.55 * env; out.head += 0.35 * env;
      out.yaw += Math.sin(t * 2.6) * 0.55 * env;
      out.jaw = Math.max(out.jaw, 0.04 * Math.abs(Math.sin(t * 22)) * env);
      out.crouch += 0.2 * env; out.aim = 0; break;
    case 'snarl':
      out.neck += 0.2 * env; out.head += -0.15 * env;
      out.jaw = Math.max(out.jaw, (0.3 + 0.06 * Math.sin(t * 40)) * env);
      out.crouch += 0.45 * env; out.hackles += env; out.aim = 1; break;
  }
}

export class HyenaRig {
  constructor(scale = 1, seed = 0) {
    this.sc = K * scale;
    this.bones = new Float32Array(NB * 16);
    this.phase = seed * 0.37 % 1; this.w = { walk: 0, trot: 0, gallop: 0 }; this.amp = 0;
    this.feet = LEG.map(() => ({ world: [0, 0, 0], swing: 0, down: true }));
    this.smooth = { pitch: 0, roll: 0, groundY: null, look: [0, 0], hack: 0, tail: -0.4, crouch: 0 };
    this.events = [];
    this.mouth = [0, 0, 0]; this.jawM = I4();
  }
  /** a: agent {p:[x,y,z], h, v, turn, crouch, hackles, headLow, look:[x,y,z]|null, act:{type,t}|null, t, tailMood}
   *  ground(x, z) → height */
  update(a, dt, ground) {
    const sc = this.sc, su = a.v / sc, ev = this.events; ev.length = 0;
    // gait weights by body-unit speed (units / s)
    const tw = { walk: 1 - ss(0.9, 1.4, su), trot: ss(0.9, 1.4, su) * (1 - ss(2.8, 3.6, su)), gallop: ss(2.8, 3.6, su) };
    for (const k in tw) this.w[k] += (tw[k] - this.w[k]) * Math.min(1, dt * 4);
    let Sb = 0, wsum = 0; for (const k in GAITS) { Sb += GAITS[k].S * this.w[k]; wsum += this.w[k]; } Sb /= wsum || 1;
    const prev = this.phase;
    this.phase = (this.phase + (su / Sb) * dt) % 1;
    this.amp += (ss(0.02, 0.18, su) - this.amp) * Math.min(1, dt * 3);
    const amp = this.amp;

    // action layer
    const o = { neck: 0, head: 0, jaw: 0, roll: 0, yaw: 0, pitch: 0, lift: 0, lunge: 0, crouch: 0, hackles: 0, rattle: 0, wag: 0, aim: 1 };
    if (a.act) actionPose(a.act, o);

    // ---- feet (body-ground space → world) ----
    const ch = Math.cos(a.h), sh = Math.sin(a.h), X = [ch, 0, -sh], Z = [sh, 0, ch];
    const toW = (lx, lz) => [a.p[0] + (X[0] * lx + Z[0] * lz) * sc, a.p[2] + (X[2] * lx + Z[2] * lz) * sc];
    let lift = 0, flex = 0, gsum = [0, 0];
    const footL = LEG.map((L, i) => {
      let z = 0, y = 0, sw = 0;
      for (const k in GAITS) {
        const G = GAITS[k], w = this.w[k]; if (w < 1e-3) continue;
        const p = (this.phase + G.off[i]) % 1;
        let fz, fy, s = 0;
        if (p < G.duty) { fz = G.S * G.duty * (0.5 - p / G.duty); fy = 0; }
        else { s = (p - G.duty) / (1 - G.duty); fz = G.S * G.duty * (-0.5 + ss(0, 1, s)); fy = G.lift * Math.sin(Math.PI * s); }
        z += fz * w; y += fy * w; sw += s > 0 ? Math.sin(Math.PI * s) * w : 0;
      }
      return { z: z * amp, y: y * amp, sw: sw * amp };
    });
    // footfall events (stance starts) for dust + thuds
    for (let i = 0; i < 4; i++) {
      const f = this.feet[i], down = footL[i].y < 0.004 * (1 + amp);
      if (down && !f.down && amp > 0.3) ev.push({ type: 'step', leg: i });
      f.down = down;
    }
    for (const k in GAITS) { const G = GAITS[k], w = this.w[k]; lift += G.bob * w * (k === 'gallop' ? Math.sin(this.phase * 2 * Math.PI) : Math.abs(Math.sin(this.phase * 2 * Math.PI * 2 / 2 * 2))); flex += G.flex * w * Math.sin(this.phase * 2 * Math.PI + 0.6); }
    lift *= amp; flex *= amp;

    // ground under feet → body height and slope pitch/roll
    const gy = LEG.map((L) => { const w = toW(L.home[0], L.home[1]); return ground(w[0], w[1]); });
    const gF = (gy[0] + gy[1]) / 2, gH = (gy[2] + gy[3]) / 2, gL = (gy[0] + gy[2]) / 2, gR = (gy[1] + gy[3]) / 2;
    const gAvg = (gF + gH) / 2;
    const slope = Math.atan2(gH - gF, 1.1 * sc), slopeR = Math.atan2(gR - gL, 0.42 * sc) * 0.6;
    const sm = this.smooth;
    sm.groundY = sm.groundY === null ? gAvg : sm.groundY + (gAvg - sm.groundY) * Math.min(1, dt * 10);
    const crouch = Math.min(1, (a.crouch || 0) + o.crouch); sm.crouch += (crouch - sm.crouch) * Math.min(1, dt * 4);
    const bank = Math.max(-0.22, Math.min(0.22, -(a.turn || 0) * a.v * 0.012));
    sm.roll += (bank + slopeR - sm.roll) * Math.min(1, dt * 4);
    const pitchT = -0.12 + slope + sm.crouch * 0.1 + (a.headLow || 0) * 0.04 - this.w.gallop * amp * 0.04 + 0.05 * this.w.gallop * amp * Math.sin(this.phase * 2 * Math.PI - 0.8);
    sm.pitch += (pitchT - sm.pitch) * Math.min(1, dt * 8);
    sm.hack += (Math.min(1, (a.hackles || 0) + o.hackles) - sm.hack) * Math.min(1, dt * 3);

    const bones = this.bones, set = (i, m) => bones.set(m, i * 16), get = (i) => bones.subarray(i * 16, i * 16 + 16);
    const rootH = 0.78 - sm.crouch * 0.15 - lift + o.lift;
    const root = M(T(a.p[0], sm.groundY, a.p[2]), Ry(a.h), S(sc), T(0, rootH, o.lunge), Rz(sm.roll + o.roll * 0.15), Rx(sm.pitch + o.pitch));
    set(B.root, root);
    const chest = M(root, T(0, 0.04, 0.22), Rx(-flex), Rz(this.w.walk * amp * 0.03 * Math.sin(this.phase * 2 * Math.PI)));
    const hips = M(root, T(0, -0.04, -0.22), Rx(flex), Rz(-this.w.walk * amp * 0.03 * Math.sin(this.phase * 2 * Math.PI)));
    set(B.chest, chest); set(B.hips, hips);

    // ---- neck & head (look-at split between neck and head, plus action offsets) ----
    let ly = 0, lp = 0;
    if (a.look) {
      const cp = pt(chest, [0, 0.1, 0.46]), d = V.sub(a.look, cp);
      const fwd = [Math.sin(a.h), 0, Math.cos(a.h)], lat = X;
      ly = Math.atan2(V.dot(d, lat), V.dot(d, fwd)); lp = -Math.atan2(d[1], Math.hypot(d[0], d[2]));
      ly = Math.max(-1.0, Math.min(1.0, ly)); lp = Math.max(-0.5, Math.min(0.6, lp));
    }
    const lw = o.aim; sm.look[0] += (ly * lw - sm.look[0]) * Math.min(1, dt * 5); sm.look[1] += (lp * lw - sm.look[1]) * Math.min(1, dt * 5);
    const headLow = (a.headLow || 0) * 0.35 + sm.crouch * 0.3;
    const stab = -(sm.pitch + 0.12) * 0.6 - lift * 4;      // head stays level while the body pitches
    const neck = M(chest, T(0, 0.1, 0.46), Ry(sm.look[0] * 0.55 + o.yaw * 0.4), Rx(-0.2 + headLow + o.neck + sm.look[1] * 0.4 + stab * 0.5));
    const head = M(neck, T(0, 0.0, 0.3), Ry(sm.look[0] * 0.45 + o.yaw * 0.6), Rx(0.36 + o.head + sm.look[1] * 0.6 + stab * 0.5), Rz(o.roll));
    const jawOpen = Math.max(o.jaw, this.w.gallop * amp * 0.12 + this.w.trot * amp * 0.05);
    const jaw = M(head, T(0, -0.055, 0.05), Rx(jawOpen * 0.62));
    set(B.neck, neck); set(B.head, head); set(B.jaw, jaw);
    this.mouth = pt(head, [0, -0.06, 0.38]); this.jawM = M(jaw, T(0, 0.02, 0.28));
    this.headP = pt(head, [0, 0.03, 0.2]);

    // ---- legs: foot targets → IK ----
    const up = [0, 1, 0], fw = [Math.sin(a.h), 0, Math.cos(a.h)];
    LEG.forEach((L, i) => {
      const fl = footL[i], wxz = toW(L.home[0], L.home[1] + fl.z);
      const F = [wxz[0], ground(wxz[0], wxz[1]) + fl.y * sc, wxz[1]];
      this.feet[i].world = F;
      const parent = L.front ? chest : hips, J = pt(parent, L.joint);
      const fold = fl.sw, th = L.front ? 0.18 + fold * 1.3 : 0.42 + fold * 0.55;
      const l3 = L.len[2] * sc, pawH = 0.075 * sc;
      const W = [F[0] - fw[0] * l3 * Math.sin(th), F[1] + pawH + l3 * Math.cos(th), F[2] - fw[2] * l3 * Math.sin(th)];
      const pole = L.front ? V.add(V.sc(fw, -1), [0, -0.2, 0]) : V.add(fw, [0, -0.1, 0]);
      const E = ik2(J, W, L.len[0] * sc, L.len[1] * sc, pole);
      const mir = S(L.side * sc, sc, sc), lat = X;
      const b0 = B.leg + i * 4;
      set(b0, M(segFrame(J, E, lat), mir));
      set(b0 + 1, M(segFrame(E, W, lat), mir));
      const P0 = [F[0], F[1] + pawH, F[2]];
      set(b0 + 2, M(segFrame(W, P0, lat), mir));
      const pawPitch = L.front ? fold * 1.4 : fold * 0.7;
      set(b0 + 3, M(frame(X, up, fw, F), Rx(pawPitch), mir));
    });

    // ---- tail: chain with mood lift, sway and turn lag ----
    const tailT = a.tailMood ?? -0.4; sm.tail += (tailT - sm.tail) * Math.min(1, dt * 2);
    const tt = a.t;
    let tm = M(hips, T(0, 0.04, -0.54), Ry(Math.PI), Rx(-sm.tail * 0.5));
    for (let i = 0; i < TAIL_N; i++) {
      const sway = (0.12 + o.wag * 0.35) * Math.sin(tt * (2.4 + o.wag * 9) - i * 0.55) + (a.turn || 0) * 0.04;
      const droop = 0.06 + (sm.tail < 0 ? 0.04 : -0.03) - this.w.gallop * amp * 0.05 + 0.02 * Math.sin(tt * 1.7 - i * 0.4);
      tm = i === 0 ? tm : M(tm, T(0, 0, TAIL_L), Ry(sway * 0.4), Rx(droop));
      set(B.tail + i, tm);
    }
    set(B.tip, M(tm, T(0, 0, TAIL_L), Rx(0.2)));

    // ---- dorsal blades: lean back at rest, bristle up when aggressive, rattle when laughing ----
    BLADES.forEach(([pb, at], i) => {
      const lean = -0.22 + sm.hack * 0.36 + o.rattle * 0.05 * Math.sin(tt * 47 + i * 1.9) + this.w.gallop * amp * 0.03 * Math.sin(this.phase * 6.283 + i * 0.5);
      set(B.blade + i, M(get(pb), T(at[0], at[1], at[2]), Rx(lean)));
    });
    this.phaseWrapped = this.phase < prev;
    return this;
  }
}
export { wrapA };
