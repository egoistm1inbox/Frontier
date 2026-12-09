// Mech-hyena schematic — the single source of truth for the modelling contract.
// Units: metres. glTF axes: +Y up, +Z forward (nose), +X = the hyena's LEFT. (Blender: faces −Y, Z up, left = +X.)
// Every joint has an identity rest rotation, so each pivot is a pure translation. Model in this neutral stance.
import { Kit, sell, loft, cyl, torus, extrude } from '../../levels/serpent/kit.js';
import { M, T, S, Rx, Ry, Rz, segFrame } from '../../levels/serpent/xf.js';

export const MATS = {
  armor_white: { color: [0.9, 0.88, 0.84], note: 'Off-white painted armour with brown hyena spots (texture or decals), satin' },
  armor_brown: { color: [0.55, 0.36, 0.25], note: 'Brown painted armour: dorsal fins, ears, brow mask, forearm guards' },
  frame_dark: { color: [0.24, 0.19, 0.17], note: 'Dark brown/graphite structural frame: limbs, jaw, spine' },
  rib_tan: { color: [0.89, 0.77, 0.55], note: 'Cream/tan exposed ribcage bars' },
  steel: { color: [0.62, 0.65, 0.69], note: 'Bare machined steel: joints, pistons, claws, teeth' },
  glow_cyan: { color: [0.37, 0.94, 1.0], note: 'Emissive cyan: eye lenses (scooter indicators), flank strips, hip-drum ring' },
  glow_red: { color: [1.0, 0.23, 0.2], note: 'Emissive red: forehead V band (scooter tail-light), shoulder-hub lens' },
};

// rotation limits are in degrees about the joint's local axes (X = pitch, Y = yaw, Z = roll), for the range test & animation
const L = [], tail = [];
const J = (name, parent, pos, rot = {}, note = '') => L.push({ name, parent, pos, rot, note });
J('root', null, [0, 0, 0], {}, 'Ground origin between the four paws. No geometry.');
J('body', 'root', [0, 1.18, 0.0], { x: [-12, 12], y: [-10, 10], z: [-10, 10] }, 'Centre of gravity. Ribcage, spine beam, back plate.');
J('pelvis', 'body', [0, 1.17, -0.45], { x: [-20, 15], y: [-15, 15], z: [-10, 10] }, 'Hindquarters: pelvis shell, hip drums.');
J('chest', 'body', [0, 1.24, 0.28], { x: [-15, 20], y: [-15, 15], z: [-10, 10] }, 'Shoulder mass: chest shell, brisket, flank lights.');
J('neck_01', 'chest', [0, 1.40, 0.74], { x: [-25, 30], y: [-25, 25], z: [-10, 10] });
J('neck_02', 'neck_01', [0, 1.42, 0.94], { x: [-25, 30], y: [-25, 25], z: [-10, 10] });
J('head', 'neck_02', [0, 1.42, 1.12], { x: [-35, 35], y: [-35, 35], z: [-20, 20] }, 'Skull pivot (occipital). Helmet, snout, eyes, V band, upper teeth.');
J('jaw', 'head', [0, 1.31, 1.22], { x: [0, 42] }, 'Hinge axis = X. +X rotation opens the mouth.');
for (const [s, k] of [['L', 1], ['R', -1]]) {
  J(`ear_${s}`, 'head', [0.11 * k, 1.58, 1.20], { x: [-40, 15], z: [-25, 25] }, 'Swivel at the ear root.');
}
for (const [s, k] of [['L', 1], ['R', -1]]) {
  J(`scapula_${s}`, 'chest', [0.24 * k, 1.50, 0.50], { x: [-25, 25], z: [-8, 8] }, 'Top of the shoulder blade; the blade swings fore/aft.');
  J(`front_upper_${s}`, `scapula_${s}`, [0.27 * k, 1.12, 0.62], { x: [-60, 50], z: [-15, 25] }, 'Shoulder joint (under the round shoulder hub).');
  J(`front_fore_${s}`, `front_upper_${s}`, [0.26 * k, 0.80, 0.44], { x: [-10, 110] }, 'Elbow.');
  J(`front_meta_${s}`, `front_fore_${s}`, [0.25 * k, 0.27, 0.54], { x: [-90, 20] }, 'Wrist (carpus).');
  J(`front_paw_${s}`, `front_meta_${s}`, [0.25 * k, 0.08, 0.64], { x: [-40, 60] }, 'Toe joint; paw + claws.');
  J(`hind_thigh_${s}`, 'pelvis', [0.22 * k, 1.07, -0.72], { x: [-60, 45], z: [-12, 20] }, 'Hip joint (centre of the hip drum).');
  J(`hind_shin_${s}`, `hind_thigh_${s}`, [0.23 * k, 0.68, -0.50], { x: [-110, 10] }, 'Knee (stifle).');
  J(`hind_meta_${s}`, `hind_shin_${s}`, [0.22 * k, 0.35, -0.86], { x: [-10, 110] }, 'Hock.');
  J(`hind_paw_${s}`, `hind_meta_${s}`, [0.22 * k, 0.08, -0.80], { x: [-40, 60] }, 'Toe joint; paw + claws.');
}
// tail: chain of 6 links hanging back and down
{
  let p = [0, 1.12, -1.02], parent = 'pelvis';
  for (let i = 1; i <= 6; i++) {
    const name = `tail_0${i}`;
    J(name, parent, p.map((v) => +v.toFixed(3)), { x: [-35, 35], y: [-35, 35] }, i === 1 ? 'Tail root on the pelvis. Links are a real chain.' : i === 6 ? 'Last link + 3-prong spike tip.' : '');
    tail.push(name);
    const a = (-38 - i * 6) * Math.PI / 180;
    p = [0, p[1] + Math.sin(a) * 0.105, p[2] - Math.cos(a) * 0.105];
    parent = name;
  }
}
// dorsal fins (blades), base on the top line, sized small → big over the shoulders → small at the rump
export const FINS = [
  { z: 1.04, h: 0.20, parent: 'neck_02' }, { z: 0.86, h: 0.28, parent: 'neck_01' }, { z: 0.64, h: 0.40, parent: 'chest' },
  { z: 0.42, h: 0.46, parent: 'chest' }, { z: 0.18, h: 0.40, parent: 'chest' }, { z: -0.08, h: 0.30, parent: 'body' },
  { z: -0.36, h: 0.22, parent: 'pelvis' }, { z: -0.62, h: 0.15, parent: 'pelvis' },
];
const TOP = [[1.2, 1.55], [0.9, 1.57], [0.5, 1.63], [0.0, 1.52], [-0.45, 1.45], [-0.8, 1.40]];
export const topY = (z) => {
  for (let i = 0; i < TOP.length - 1; i++) { const [z0, y0] = TOP[i], [z1, y1] = TOP[i + 1]; if (z <= z0 && z >= z1) return y0 + (y1 - y0) * (z - z0) / (z1 - z0); }
  return z > TOP[0][0] ? TOP[0][1] : TOP[TOP.length - 1][1];
};
FINS.forEach((f, i) => { f.name = `fin_0${i + 1}`; J(f.name, f.parent, [0, +(topY(f.z) - 0.03).toFixed(3), f.z], { x: [-15, 35] }, i === 0 ? 'Dorsal blade. +X rotation = hackles raise (fins tip forward/up).' : ''); });

export const JOINTS = L;
export const JMAP = Object.fromEntries(L.map((j) => [j.name, j]));

// ------------------------------------------------------------------------------------------------------------
// Parts. Geometry is authored in WORLD space (rest pose); exporters convert it to joint-local space.
const parts = [];
// consistent CCW winding (front face agrees with the vertex normals) — required by glTF/Blender and the outline pass
function fixWinding(g) {
  const V = g.v, I = g.i, S = 9;
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * S, b = I[t + 1] * S, c = I[t + 2] * S;
    const e1 = [V[b] - V[a], V[b + 1] - V[a + 1], V[b + 2] - V[a + 2]], e2 = [V[c] - V[a], V[c + 1] - V[a + 1], V[c + 2] - V[a + 2]];
    const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    const vn = [0, 1, 2].map((k) => V[a + 3 + k] + V[b + 3 + k] + V[c + 3 + k]);
    if (n[0] * vn[0] + n[1] * vn[1] + n[2] * vn[2] < 0) { const x = I[t + 1]; I[t + 1] = I[t + 2]; I[t + 2] = x; }
  }
  return g;
}
const P = (joint, name, mat, fn) => { const k = new Kit(1); fn((g, xf) => k.add(g, xf, 0, 0, 0)); parts.push({ joint, name, mat, geo: fixWinding(k.g) }); };
const seg = (a, b, lat = [1, 0, 0]) => segFrame(a, b, lat);                 // local −Y runs from a to b
const segLen = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
const along = (a, b, rx, rz, fill = 0.55, e = [0.6, 0.7]) => (A) => A(sell(rx, segLen(a, b) * fill, rz, e[0], e[1], 16, 10), M(seg(a, b), T(0, -segLen(a, b) / 2, 0)));
const jp = (n) => JMAP[n].pos;
const axisX = Rz(Math.PI / 2), axisZ = Rx(Math.PI / 2);

// --- body / spine ---
P('body', 'spine_beam', 'frame_dark', (A) => A(sell(0.07, 0.06, 0.44, 0.5, 0.5), T(0, 1.40, -0.08)));
P('body', 'back_plate', 'armor_white', (A) => A(sell(0.22, 0.08, 0.26, 0.45, 0.6), T(0, 1.45, -0.06)));
P('body', 'belly_frame', 'frame_dark', (A) => A(sell(0.11, 0.05, 0.36, 0.5, 0.5), T(0, 0.93, -0.08)));
P('body', 'ribcage', 'rib_tan', (A) => { [0.12, 0.02, -0.08, -0.18, -0.28].forEach((z, i) => A(torus(0.25 - i * 0.012, 0.028, 1, 28, 8), M(T(0, 1.17, z), S(1.08, 1.14, 1), Ry(Math.PI / 2)))); });
// --- chest ---
P('chest', 'chest_shell', 'armor_white', (A) => A(sell(0.30, 0.34, 0.36, 0.55, 0.65, 28, 16), T(0, 1.28, 0.40)));
P('chest', 'brisket', 'armor_white', (A) => A(sell(0.20, 0.22, 0.12, 0.5, 0.6), T(0, 1.0, 0.66)));
P('chest', 'flank_lights', 'glow_cyan', (A) => { for (const k of [1, -1]) { A(sell(0.012, 0.022, 0.05, 0.3, 0.3), T(0.292 * k, 1.36, 0.22)); A(sell(0.012, 0.022, 0.05, 0.3, 0.3), T(0.296 * k, 1.36, 0.36)); A(sell(0.012, 0.018, 0.14, 0.3, 0.3), M(T(0.288 * k, 1.24, 0.27), Rx(0.35))); } });
// --- neck ---
P('neck_01', 'neck_plate_01', 'armor_white', (A) => A(sell(0.16, 0.18, 0.15, 0.6, 0.7), T(0, 1.41, 0.80)));
P('neck_01', 'neck_collar_01', 'frame_dark', (A) => A(sell(0.12, 0.12, 0.12, 0.7, 0.7), T(0, 1.30, 0.80)));
P('neck_02', 'neck_plate_02', 'armor_white', (A) => A(sell(0.14, 0.16, 0.13, 0.6, 0.7), T(0, 1.43, 0.99)));
// --- head ---
P('head', 'helmet', 'armor_white', (A) => A(sell(0.16, 0.14, 0.19, 0.6, 0.7, 24, 14), T(0, 1.45, 1.27)));
P('head', 'snout', 'armor_white', (A) => A(loft([{ z: 1.34, y: 1.41, w: 0.12, h: 0.10, e: 0.7 }, { z: 1.56, y: 1.37, w: 0.085, h: 0.075, e: 0.7 }, { z: 1.74, y: 1.34, w: 0.055, h: 0.05, e: 0.7 }, { z: 1.80, y: 1.335, w: 0.03, h: 0.035, e: 0.7 }], 18), T(0, 0, 0)));
P('head', 'nose', 'frame_dark', (A) => A(sell(0.035, 0.03, 0.025, 0.6, 0.6), T(0, 1.345, 1.795)));
P('head', 'brow_mask', 'armor_brown', (A) => { for (const k of [1, -1]) A(sell(0.09, 0.022, 0.11, 0.4, 0.5), M(T(0.065 * k, 1.535, 1.37), Rz(-0.38 * k), Rx(0.22))); });
P('head', 'cheek_guards', 'armor_brown', (A) => { for (const k of [1, -1]) A(sell(0.035, 0.075, 0.12, 0.5, 0.6), M(T(0.145 * k, 1.36, 1.31), Ry(0.25 * k))); });
P('head', 'eyes', 'glow_cyan', (A) => { for (const k of [1, -1]) A(sell(0.042, 0.017, 0.03, 0.4, 0.5), M(T(0.088 * k, 1.462, 1.425), Ry(0.5 * k), Rz(-0.35 * k))); });
P('head', 'v_band', 'glow_red', (A) => { for (const k of [1, -1]) A(sell(0.058, 0.012, 0.022, 0.4, 0.5), M(T(0.04 * k, 1.49, 1.452), Rz(0.5 * k), Rx(0.3))); });
P('head', 'teeth_upper', 'steel', (A) => { for (const k of [1, -1]) for (let i = 0; i < 6; i++) { const z = 1.42 + i * 0.06; A(cyl(0.012, 0.001, 0.045, 6), M(T((0.075 - i * 0.007) * k, 1.30, z), Rx(Math.PI))); } });
for (const [s, k] of [['L', 1], ['R', -1]]) {
  P(`ear_${s}`, `ear_${s}`, 'armor_brown', (A) => A(extrude([[0.07, 0], [-0.065, 0], [-0.085, 0.29], [-0.035, 0.31]], 0.03, 0.15), M(T(...jp(`ear_${s}`)), Rz(-0.22 * k))));
  P(`ear_${s}`, `ear_inner_${s}`, 'armor_white', (A) => A(extrude([[0.04, 0.03], [-0.04, 0.03], [-0.055, 0.22]], 0.012, 0.1), M(T(...jp(`ear_${s}`)), Rz(-0.22 * k), T(0.0, 0, 0.012))));
}
// --- jaw ---
P('jaw', 'jaw', 'frame_dark', (A) => A(loft([{ z: 1.22, y: 1.28, w: 0.11, h: 0.05, e: 0.7 }, { z: 1.45, y: 1.27, w: 0.09, h: 0.04, e: 0.7 }, { z: 1.72, y: 1.29, w: 0.045, h: 0.03, e: 0.7 }], 16), T(0, 0, 0)));
P('jaw', 'teeth_lower', 'steel', (A) => { for (const k of [1, -1]) for (let i = 0; i < 5; i++) { const z = 1.46 + i * 0.06; A(cyl(0.011, 0.001, 0.04, 6), T((0.07 - i * 0.008) * k, 1.315, z)); } });
// --- pelvis / tail mount ---
P('pelvis', 'pelvis_shell', 'armor_white', (A) => A(sell(0.24, 0.24, 0.29, 0.55, 0.65, 24, 14), T(0, 1.20, -0.78)));
P('pelvis', 'hip_drums', 'armor_white', (A) => { for (const k of [1, -1]) A(cyl(0.19, 0.19, 0.09, 32), M(T(0.27 * k, 1.06, -0.73), axisX)); });
P('pelvis', 'hip_drum_rings', 'glow_cyan', (A) => { for (const k of [1, -1]) A(torus(0.145, 0.011, 1, 36, 6), T(0.318 * k, 1.06, -0.73)); });
P('pelvis', 'tail_mount', 'frame_dark', (A) => A(cyl(0.05, 0.04, 0.10, 12), M(T(0, 1.13, -0.99), axisZ)));
// --- legs ---
for (const [s, k] of [['L', 1], ['R', -1]]) {
  const sc = jp(`scapula_${s}`), sh = jp(`front_upper_${s}`), el = jp(`front_fore_${s}`), wr = jp(`front_meta_${s}`), pw = jp(`front_paw_${s}`);
  P(`scapula_${s}`, `scapula_plate_${s}`, 'armor_white', along(sc, sh, 0.035, 0.13, 0.6));
  P(`front_upper_${s}`, `shoulder_hub_${s}`, 'armor_white', (A) => A(cyl(0.15, 0.15, 0.05, 32), M(T(0.315 * k, 1.12, 0.62), axisX)));
  P(`front_upper_${s}`, `shoulder_lens_${s}`, 'glow_red', (A) => A(cyl(0.05, 0.05, 0.02, 20), M(T(0.345 * k, 1.12, 0.62), axisX)));
  P(`front_upper_${s}`, `upper_arm_${s}`, 'frame_dark', along(sh, el, 0.085, 0.10));
  P(`front_fore_${s}`, `elbow_${s}`, 'steel', (A) => A(cyl(0.06, 0.06, 0.13, 16), M(T(...el), axisX)));
  P(`front_fore_${s}`, `forearm_${s}`, 'frame_dark', along(el, wr, 0.06, 0.07));
  P(`front_fore_${s}`, `forearm_guard_${s}`, 'armor_brown', (A) => A(sell(0.066, segLen(el, wr) * 0.38, 0.03, 0.4, 0.5), M(seg(el, wr), T(0, -segLen(el, wr) * 0.45, 0.06))));
  P(`front_meta_${s}`, `wrist_${s}`, 'steel', (A) => A(cyl(0.045, 0.045, 0.11, 14), M(T(...wr), axisX)));
  P(`front_meta_${s}`, `front_meta_${s}`, 'frame_dark', along(wr, pw, 0.045, 0.05));
  P(`front_paw_${s}`, `front_paw_${s}`, 'armor_white', (A) => A(sell(0.075, 0.04, 0.09, 0.5, 0.6), T(pw[0], 0.05, pw[2] + 0.04)));
  P(`front_paw_${s}`, `front_claws_${s}`, 'steel', (A) => { for (const dx of [-0.05, -0.017, 0.017, 0.05]) A(extrude([[0, 0.03], [0.06, 0.012], [0.09, -0.04], [0.05, -0.005], [0, -0.0]], 0.018, 0.2), T(pw[0] + dx, 0.04, pw[2] + 0.11)); });
  const hp = jp(`hind_thigh_${s}`), kn = jp(`hind_shin_${s}`), hk = jp(`hind_meta_${s}`), hw = jp(`hind_paw_${s}`);
  P(`hind_thigh_${s}`, `thigh_${s}`, 'armor_white', along(hp, kn, 0.10, 0.13, 0.6));
  P(`hind_shin_${s}`, `knee_${s}`, 'steel', (A) => A(cyl(0.06, 0.06, 0.14, 16), M(T(...kn), axisX)));
  P(`hind_shin_${s}`, `shin_${s}`, 'frame_dark', along(kn, hk, 0.055, 0.065));
  P(`hind_shin_${s}`, `shin_piston_${s}`, 'steel', (A) => A(cyl(0.014, 0.014, segLen(kn, hk) * 0.8, 8), M(seg(kn, hk), T(0, -segLen(kn, hk) / 2, -0.07))));
  P(`hind_meta_${s}`, `hock_${s}`, 'steel', (A) => A(cyl(0.045, 0.045, 0.11, 14), M(T(...hk), axisX)));
  P(`hind_meta_${s}`, `hind_meta_${s}`, 'frame_dark', along(hk, hw, 0.045, 0.05));
  P(`hind_paw_${s}`, `hind_paw_${s}`, 'armor_white', (A) => A(sell(0.07, 0.04, 0.085, 0.5, 0.6), T(hw[0], 0.05, hw[2] + 0.04)));
  P(`hind_paw_${s}`, `hind_claws_${s}`, 'steel', (A) => { for (const dx of [-0.045, -0.015, 0.015, 0.045]) A(extrude([[0, 0.03], [0.055, 0.012], [0.08, -0.04], [0.045, -0.005], [0, 0]], 0.016, 0.2), T(hw[0] + dx, 0.04, hw[2] + 0.10)); });
}
// --- tail links (alternate 90° like a real chain) ---
tail.forEach((n, i) => {
  const a = jp(n), b = i < 5 ? jp(tail[i + 1]) : [a[0], a[1] - 0.06, a[2] - 0.08];
  P(n, `${n}_link`, 'steel', (A) => A(torus(0.042, 0.012, 1.4, 20, 8), M(seg(a, b), T(0, -segLen(a, b) / 2, 0), Rz(Math.PI / 2), Ry(i % 2 ? Math.PI / 2 : 0))));
  if (i === 5) P(n, 'tail_spikes', 'armor_brown', (A) => { for (const r of [-0.45, 0, 0.45]) A(extrude([[0.02, 0], [-0.02, 0], [-0.03, 0.17]], 0.02, 0.2), M(T(...b), Rx(Math.PI * 0.62), Ry(r), Rz(r * 0.4))); });
});
// --- dorsal fins: scythe blades swept back ---
FINS.forEach((f) => {
  const h = f.h, bw = 0.09 + h * 0.25;
  const poly = [[bw * 0.5, 0], [bw * 0.42, 0.35 * h], [bw * 0.05, 0.72 * h], [-0.42 * h, h], [-0.3 * h, 0.78 * h], [-0.22 * h, 0.42 * h], [-bw * 0.5, 0]];
  P(f.name, f.name, 'armor_brown', (A) => A(extrude(poly, 0.028, 0.18), T(...JMAP[f.name].pos)));
});

export const PARTS = parts;

/** Concept-art pose (the crouched stalk from the sheet), as local Euler degrees per joint — used by the viewer. */
export const POSES = {
  neutral: {},
  concept: {
    body: { x: 6 }, chest: { x: 10 }, pelvis: { x: -6 },
    neck_01: { x: 18 }, neck_02: { x: 12 }, head: { x: -8, y: -10 }, jaw: { x: 10 },
    ear_L: { x: -20 }, ear_R: { x: -20 },
    scapula_L: { x: -18 }, front_upper_L: { x: -35, z: 10 }, front_fore_L: { x: 55 }, front_meta_L: { x: -45 }, front_paw_L: { x: 20 },
    scapula_R: { x: 10 }, front_upper_R: { x: 5, z: -10 }, front_fore_R: { x: 35 }, front_meta_R: { x: -30 }, front_paw_R: { x: 10 },
    hind_thigh_L: { x: 20 }, hind_shin_L: { x: -35 }, hind_meta_L: { x: 25 }, hind_thigh_R: { x: -5 }, hind_shin_R: { x: -20 }, hind_meta_R: { x: 15 },
    tail_01: { x: -30 }, tail_02: { x: -12 }, tail_03: { x: -10 }, tail_04: { x: -10 }, tail_05: { x: -8 },
    fin_01: { x: 12 }, fin_02: { x: 16 }, fin_03: { x: 20 }, fin_04: { x: 20 }, fin_05: { x: 16 }, fin_06: { x: 12 },
  },
};
