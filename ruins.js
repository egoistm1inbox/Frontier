import { serpents, lairs, reserved } from "./serpent.js";
import { relief, parcel, surface } from "./relief.js";
import { driver } from "./drive.js";
import { worldSeed } from "./world-seed.js";
import * as T from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import "@fontsource/barlow-condensed/700.css";
const scene = new T.Scene(),
  camera = new T.PerspectiveCamera(53, 1, 0.15, 2200),
  renderer = new T.WebGLRenderer({ antialias: true });
document.body.append(renderer.domElement);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.maxPolarAngle = 1.54;
controls.minDistance = 2;
controls.maxDistance = 1800;
scene.background = new T.Color(0xffebbc);
scene.fog = new T.FogExp2(0xe2d9aa, 0.018);
const sun = new T.DirectionalLight(0xffe3b3, 3.1);
sun.position.set(-54, 68, 32);
scene.add(sun, new T.HemisphereLight(0xe7f2ff, 0x9e8455, 1.34));
sun.castShadow = true;
Object.assign(sun.shadow.camera, {
  left: -63,
  right: 63,
  top: 63,
  bottom: -63,
  far: 195,
});
sun.shadow.camera.updateProjectionMatrix();
sun.shadow.normalBias = 0.026;
sun.shadow.mapSize.set(2048, 2048);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false;
renderer.shadowMap.needsUpdate = true;
const V = T.Vector3,
  pi = Math.PI,
  tau = pi * 2;
let seed = worldSeed(753);
const hills = relief(seed);
const r = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296,
  pick = (a) => a[Math.floor(r() * a.length)];
const ivory = 0xe3d5b7,
  limestone = 0xbfad8c,
  trav = 0xd5c2a1,
  earth = 0x776248,
  bronze = 0x49685b,
  leaf = [0x476329, 0x6d812e, 0x284824, 0x879b39],
  stone = [ivory, limestone, trav, 0xb9a381];
const cube = new T.BoxGeometry(),
  block = new RoundedBoxGeometry(1, 1, 1, 1, 0.036),
  ball = new T.SphereGeometry(0.5, 14, 10),
  rock = new T.DodecahedronGeometry(0.5),
  stem = new T.CylinderGeometry(0.36, 0.5, 1, 7),
  ring = new T.TorusGeometry(0.42, 0.08, 6, 18),
  reed = new T.ConeGeometry(0.5, 1, 4);
const batches = new Map();
let frame = new T.Matrix4();
function group(x, y, z, yaw, fn, roll = 0) {
  const old = frame;
  frame = frame
    .clone()
    .multiply(
      new T.Matrix4()
        .makeRotationFromEuler(new T.Euler(0, yaw, roll, "YXZ"))
        .setPosition(x, y, z),
    );
  fn();
  frame = old;
}
function emit(g, m, c) {
  if (!batches.has(g)) batches.set(g, []);
  batches
    .get(g)
    .push([
      m.premultiply(frame),
      new T.Color(c).multiplyScalar(0.78 + r() * 0.37),
    ]);
}
function part(x, y, z, w, h, d, c, g = block, a = 0, b = 0, f = 0) {
  emit(
    g,
    new T.Matrix4()
      .makeRotationFromEuler(new T.Euler(a, b, f))
      .scale(new V(w, h, d))
      .setPosition(x, y, z),
    c,
  );
}
function link(a, b, w, c, g = stem) {
  const start = new V(...a),
    end = new V(...b),
    v = end.clone().sub(start);
  emit(
    g,
    new T.Matrix4().compose(
      start.lerp(end, 0.5),
      new T.Quaternion().setFromUnitVectors(
        new V(0, 1, 0),
        v.clone().normalize(),
      ),
      new V(w, v.length(), w),
    ),
    c,
  );
}
function lathe(profile, n = 32) {
  return new T.LatheGeometry(
    profile.map((p) => new T.Vector2(...p)),
    n,
  );
}
const base = lathe([
  [0, 0],
  [0.76, 0],
  [0.76, 0.11],
  [0.67, 0.16],
  [0.71, 0.22],
  [0.66, 0.3],
  [0.57, 0.34],
  [0.62, 0.41],
  [0.56, 0.49],
  [0, 0.49],
]);
const cap = lathe([
  [0, 0],
  [0.49, 0],
  [0.55, 0.09],
  [0.51, 0.17],
  [0.61, 0.44],
  [0.74, 0.57],
  [0.72, 0.65],
  [0, 0.65],
]);
// True concave flutes and entasis; weld the last seam normals.
const shaft = new T.CylinderGeometry(0.46, 0.56, 1, 120, 6, true);
const sp = shaft.attributes.position;
for (let i = 0; i < sp.count; i++) {
  const x = sp.getX(i),
    y = sp.getY(i),
    z = sp.getZ(i),
    k =
      1 -
      0.083 * Math.abs(Math.sin(10 * Math.atan2(x, z))) +
      0.042 * Math.cos(y * pi);
  sp.setXYZ(i, x * k, y, z * k);
}
shaft.computeVertexNormals();
function column(h = 8, broken = false) {
  part(0, 0.14, 0, 1.65, 0.28, 1.65, trav);
  part(0, 0.28, 0, 1, 1, 1, ivory, base);
  const len = h - 1.62;
  part(0, 0.77 + len / 2, 0, 1, len, 1, trav, shaft);
  if (broken) {
    part(0, h - 0.86, 0, 1.05, 0.33, 1, limestone, rock, 0.15);
    return;
  }
  part(0, h - 0.85, 0, 1, 1, 1, ivory, cap);
  part(0, h - 0.1, 0, 1.6, 0.2, 1.6, ivory);
  for (let j = 0; j < 12; j++)
    group(0, h - 0.85, 0, (j * tau) / 12, () => {
      part(0, 0.31, 0.55, 0.21, 0.55, 0.15, trav, ball, 0.34);
      if (j % 3 === 0)
        for (const t of [-1, 1])
          part(t * 0.54, 0.51, 0.64, 0.37, 0.37, 0.35, ivory, ring);
    });
}
function ivy(x, y, z, len) {
  let a = [x, y, z];
  for (let i = 0; i < len; i++) {
    const b = [
      a[0] + (r() - 0.5) * 0.29,
      a[1] - 0.24,
      a[2] + (r() - 0.5) * 0.09,
    ];
    link(a, b, 0.045, 0x44522a);
    for (const t of [-1, 1])
      part(
        b[0] + t * 0.1,
        b[1],
        b[2],
        0.26,
        0.36,
        0.09,
        pick(leaf),
        rock,
        0.3,
        r(),
        t * 0.65,
      );
    a = b;
  }
}
// Keystone sections share radial faces, with a small mortar joint.
const wedgeCache = new Map(),
  spandrels = new Map();
function arch(radius, height, depth, broken = 0) {
  const n = 17,
    thick = 0.68;
  if (!wedgeCache.has(radius)) {
    const shape = new T.Shape();
    const angle = (pi / n) * 0.49;
    for (const [rad, a] of [
      [radius, -angle],
      [radius + thick, -angle],
      [radius + thick, angle],
      [radius, angle],
    ])
      shape.lineTo(Math.sin(a) * rad, Math.cos(a) * rad);
    shape.closePath();
    const pts = shape.getPoints().slice(1, -1);
    wedgeCache.set(
      radius,
      new T.ExtrudeGeometry(new T.Shape(pts), {
        depth: 1,
        bevelSegments: 1,
        bevelSize: 0.009,
        bevelThickness: 0.01,
      }).translate(0, 0, -0.5),
    );
  }
  for (let i = 0; i < n; i++) {
    if (broken && i > broken && i < n - 1 - broken) continue;
    part(
      0,
      height,
      0,
      1,
      1,
      depth * (i === 8 ? 1.12 : 1),
      pick(stone),
      wedgeCache.get(radius),
      0,
      0,
      ((i - 8) * pi) / n,
    );
  }
  for (const t of [-1, 1]) {
    const x = t * (radius + 0.48);
    for (let i = 0; i < 6; i++)
      part(
        x,
        (height * (i + 0.5)) / 6,
        0,
        0.95,
        height / 6 - 0.015,
        depth,
        pick(stone),
        cube,
      );
    part(x, height, 0, 1.24, 0.24, depth + 0.26, trav);
  }
  if (!broken) {
    if (!spandrels.has(radius)) {
      const path = new T.Shape();
      const R = radius + 0.68;
      path.moveTo(-R, 0);
      path.absarc(0, 0, R, pi, 0, true);
      path.lineTo(R + 0.27, 0);
      path.lineTo(R + 0.27, R);
      path.lineTo(-R - 0.27, R);
      path.lineTo(-R - 0.27, 0);
      path.closePath();
      spandrels.set(
        radius,
        new T.ExtrudeGeometry(path, {
          depth: 1,
          bevelEnabled: false,
        }).translate(0, 0, -0.5),
      );
    }
    part(0, height, 0, 1, 1, depth * 0.92, limestone, spandrels.get(radius));
    part(
      0,
      height + radius + 0.85,
      0,
      2 * radius + 1.9,
      0.42,
      depth + 0.36,
      trav,
    );
    if (r() < 0.6)
      ivy(radius * 0.83, height + radius + 1, depth * 0.5 + 0.18, 8 + r() * 15);
  }
}
function temple() {
  for (let i = 0; i < 7; i++)
    for (let j = -4; j <= 4; j++)
      part(
        j * 2.7,
        0.13 + i * 0.26,
        -i * 0.37,
        2.695,
        0.26,
        18 - i * 0.74,
        pick(stone),
      );
  for (let i = -4; i <= 4; i++)
    group(i * 2.65, 1.82, 1.8, 0, () =>
      i === -4 ? column(3, true) : column(9),
    );
  for (const t of [-1, 1])
    for (let i = 1; i <= 5; i++)
      group(t * 10.6, 1.82, 1.8 - i * 2.65, 0, () =>
        i % 3 ? column(9) : column(4, true),
      );
  for (const t of [-1, 1])
    for (let j = 0; j < 9; j++)
      part(t * 5.8, 2.25 + j * 0.88, -6, 1.25, 0.86, 10, limestone, cube);
  for (let i = -3; i <= 4; i++) {
    part(i * 2.65, 11.43, 1.8, 2.64, 1.22, 1.98, pick(stone));
    for (let j = -2; j <= 2; j++)
      part(i * 2.65 + j * 0.49, 11.88, 2.85, 0.27, 0.32, 0.25, ivory, cube);
    if (i % 2) ivy(i * 2.65, 12.24, 3.04, 9 + r() * 17);
  }
  part(1.3, 12.28, 1.8, 22, 0.48, 2.5, ivory);
  for (let i = -10; i <= 10; i++) {
    const h = 3.95 - Math.abs(i) * 0.36;
    part(1.3 + i, 12.5 + h / 2, 1.8, 0.995, h, 1.42, trav, cube);
  }
  for (const t of [-1, 1])
    link([1.3, 16.78, 2.41], [1.3 + t * 11.5, 12.5, 2.41], 0.59, ivory, block);
  part(1.3, 14.1, 2.66, 2.45, 2.45, 0.98, ivory, ring);
  for (const t of [-1, 1])
    for (let j = 0; j < 7; j++)
      part(
        1.3 + t * (1.1 + j * 0.54),
        14.19 - j * 0.12,
        2.75,
        0.38,
        1.52 - j * 0.12,
        0.39,
        ivory,
        ball,
        0,
        0,
        -t * 0.76,
      );
}
group(0, 0, -18, 0, temple);
// Dressed figures: rippled marble mantle and individually modelled features.
const robe = lathe(
  [
    [0.5, 0],
    [0.52, 0.08],
    [0.42, 0.75],
    [0.37, 1.34],
    [0.43, 1.72],
    [0.31, 2.03],
    [0.49, 2.46],
    [0.27, 2.62],
    [0, 2.64],
  ],
  96,
);
const rp = robe.attributes.position;
for (let i = 0; i < rp.count; i++) {
  const x = rp.getX(i),
    z = rp.getZ(i),
    y = rp.getY(i),
    s = 1 + 0.09 * Math.cos(17 * Math.atan2(z, x) + y * 2.1);
  rp.setXYZ(i, x * s * 1.45 + 0.08 * Math.sin(y * 3), y, z * s);
}
robe.computeVertexNormals();
function statue() {
  for (let j = 0; j < 3; j++)
    part(0, 0.16 + j * 0.32, 0, 2.6 - j * 0.25, 0.32, 2.5 - j * 0.25, trav);
  part(0, 1.65, 0, 1.72, 1.4, 1.68, limestone);
  part(0, 2.5, 0, 2.23, 0.31, 2.23, ivory);
  group(0, 2.66, 0, 0, () => {
    part(0, 0, 0, 1, 1, 1, ivory, robe);
    part(0, 2.7, 0, 0.38, 0.51, 0.4, ivory, ball);
    part(0, 3.05, 0.04, 0.66, 0.87, 0.71, ivory, ball);
    part(0, 2.9, 0.13, 0.51, 0.51, 0.49, ivory, ball);
    part(0, 3, 0.395, 0.105, 0.22, 0.145, trav, ball);
    part(0, 2.86, 0.366, 0.2, 0.04, 0.05, limestone, ball);
    for (const t of [-1, 1]) {
      part(t * 0.135, 3.09, 0.36, 0.17, 0.067, 0.05, earth, ball);
      part(
        t * 0.135,
        3.15,
        0.36,
        0.25,
        0.076,
        0.1,
        ivory,
        ball,
        0,
        0,
        t * 0.11,
      );
      part(t * 0.32, 3, 0, 0.12, 0.21, 0.15, trav, ball);
      for (let j = 0; j < 13; j++)
        part(
          t * 0.29 * Math.sin(j * 0.25),
          3.33 + r() * 0.08,
          0.31 * Math.cos(j * 0.25),
          0.19,
          0.22,
          0.18,
          trav,
          rock,
        );
      part(t * 0.56, 2.34, 0, 0.54, 0.65, 0.69, ivory, ball);
    }
    for (let j = 0; j < 5; j++)
      part(0, 1.53 + j * 0.15, 0.39, 1.45, 0.16, 0.22, trav, ball, 0, 0, 0.51);
    link([-0.58, 2.39, 0], [-0.86, 1.78, 0.19], 0.4, ivory);
    link([-0.86, 1.78, 0.19], [-0.3, 1.88, 0.56], 0.32, ivory);
    link([0.57, 2.35, 0], [1.09, 2.58, 0.14], 0.38, ivory);
    link([1.09, 2.58, 0.14], [1.37, 3.12, 0.29], 0.31, ivory);
    part(1.4, 3.21, 0.3, 0.25, 0.33, 0.22, ivory, ball);
    for (let j = 0; j < 4; j++)
      part(
        1.39 + j * 0.048,
        3.39,
        0.31,
        0.049,
        0.24,
        0.056,
        ivory,
        ball,
        0,
        0,
        -0.3,
      );
  });
}
for (const t of [-1, 1]) group(t * 6.6, 0, 1, -t * 0.47, statue);
for (let j = 0; j < 19; j++)
  group((j - 9) * 6.36, 0, -43, 0, () => {
    arch(2.23, 8, 2, j === 5 ? 3 : 0);
    if (j !== 5)
      group(0, 11.4, 0, 0, () => arch(2.23, 3, 1.58, j === 6 ? 4 : 0));
  });
// Broken elliptical amphitheatre, its open side facing the forum.
group(36, 0, 4, 0, () => {
  for (let i = 0; i < 26; i++) {
    const a = (i * tau) / 26,
      x = 21 * Math.sin(a),
      z = 21 * Math.cos(a);
    const tiers = [0, 13, 19, 20].includes(i)
      ? 0
      : i > 15 && i < 22
        ? 1
        : i % 7 === 0
          ? 2
          : 3;
    for (let j = 0; j < tiers; j++)
      group(x, j * 6.08, z, a, () => {
        arch(1.58, 3.44, 2);
        group(2.46, 0, 1.14, 0, () => column(6.04));
      });
    if (!tiers) continue;
    for (let j = 0; j < 6; j++)
      group(
        Math.sin(a) * (10 + j),
        0.4 + j * 0.61,
        Math.cos(a) * (10 + j),
        a,
        () => part(0, 0, 0, (10 + j) * 0.242, 0.73, 1.02, limestone, cube),
      );
  }
});
for (let i = 0; i < 9; i++)
  group(-12, 0, 20 - i * 3.8, 0, () => column(i % 4 ? 7 : 2.8, i % 4 === 0));
for (let j = 0; j < 4; j++)
  group(-9, 0.67, 12 - j * 6, r(), () => column(4.8, true), -1.48);
// Leave the arena entrances and the western portico open at vehicle height.
const gateX = pick([-352, -176, 0, 176, 352]);
function rotunda() {
  for (let j = 0; j < 12; j++) {
    const a = (j * tau) / 12;
    group(6 * Math.sin(a), 0, 6 * Math.cos(a), a, () => {
      column(7);
      part(0, 7.36, 0, 3.32, 0.72, 1.8, trav);
      if (j % 3 === 0) ivy(0, 7.7, 1, 15);
    });
  }
  for (let j = 0; j < 9; j++) {
    const radius = Math.sqrt(42 - (j * 0.65) ** 2);
    for (let i = 0; i < 24; i++) {
      if (i > 11 && i < 15 + j * 0.4) continue;
      const a = (i * tau) / 24;
      part(
        radius * Math.sin(a),
        8 + j * 0.47,
        radius * Math.cos(a),
        radius * 0.264,
        0.5,
        1.12,
        pick(stone),
        cube,
        0,
        a,
      );
    }
  }
}
group(-37, 0, -19, 0, rotunda);
// Basilica nave, twin arcades and broken apse.
group(-24, 0, 6, 0, () => {
  for (const t of [-1, 1])
    for (let j = -2; j <= 2; j++)
      group(t * 5, 0, j * 5.9, pi / 2, () => {
        arch(2, 5, 1.35, j === 1 && t === 1 ? 4 : 0);
        if (j !== 1) part(0, 9, 0, 5.89, 1.7, 1.25, limestone);
      });
  for (const i of [0, 1, 5, 6])
    group(
      5 * Math.cos((i * pi) / 6),
      0,
      -15 - 5 * Math.sin((i * pi) / 6),
      0,
      () => column(5 + r() * 3, i % 3 === 0),
    );
});
// Courtyard houses with tiled porticoes and fragmented plaster walls.
for (const x of [-43, 25, 48])
  for (const z of x < 0 ? [4, 23] : [-27])
    group(x, 0, z, r() * 0.42, () => {
      for (const t of [-1, 1]) {
        for (let j = -2; j <= 2; j++)
          group(t * 5, 0, j * 2.8, 0, () => column(4, j === -1 && t === 1));
        for (let j = -6; j <= 6; j++) {
          const h = 1 + r() * 3;
          part(t * 7, h / 2, j, 0.58, h, 0.99, pick(stone));
          if (j > 0)
            part(t * 6, 4.14, j, 3, 0.29, 0.99, 0xa84d31, cube, 0, 0, t * 0.21);
        }
      }
    });
// One breached city gate; all other sides of the old city are enclosed.
const north = -528,
  south = 528,
  west = -528,
  east = 528;
// Keep the original world's random stream independent of fortification detail.
const wallSeed = seed;
const masonry = 0x998369,
  brick = 0x985c43;
function tower(height, royal = false) {
  const w = royal ? 14 : 11;
  part(0, height / 2 - 0.2, 0, w, height + 0.4, w, masonry, cube);
  for (const y of [1, 8, 15, height - 6, height - 0.6])
    part(0, y, 0, w + 0.74, 0.67, w + 0.74, trav, cube);
  for (let side = 0; side < 4; side++)
    group(0, 0, 0, (side * pi) / 2, () => {
      const front = w / 2;
      for (const t of [-1, 1])
        part(
          t * (front - 0.52),
          height / 2,
          front + 0.12,
          1,
          height,
          0.38,
          limestone,
          cube,
        );
      for (const x of [-3, 0, 3]) {
        part(x, height - 3.35, front + 0.03, 1.44, 3.25, 0.1, 0x292521, cube);
        for (const t of [-1, 1])
          part(
            x + t * 0.88,
            height - 3.35,
            front + 0.24,
            0.31,
            3.3,
            0.4,
            trav,
            cube,
          );
        for (let k = -3; k <= 3; k++) {
          const a = (k * pi) / 7;
          part(
            x + 0.88 * Math.sin(a),
            height - 1.72 + 0.88 * Math.cos(a),
            front + 0.24,
            0.39,
            0.38,
            0.4,
            ivory,
            cube,
            0,
            0,
            -a,
          );
        }
      }
      for (let i = -2; i <= 2; i++)
        part(
          (i * w) / 5,
          height + 0.88,
          front - 0.12,
          w / 8,
          1.8,
          1.08,
          trav,
          cube,
        );
      for (const y of [5, 11.5, 18]) {
        part(0, y, front + 0.07, w - 0.9, 0.47, 0.18, brick, cube);
        for (const t of [-1, 1])
          part(t * 2, y + 1.3, front + 0.05, 0.35, 1.74, 0.14, 0x362e29, cube);
      }
    });
  if (royal) {
    part(0, height + 0.3, 0, 7, 0.6, 7, ivory);
    group(0, height + 0.6, 0, 0, statue);
  }
}
function rampart(a, b, z) {
  const count = Math.ceil((b - a) / 8),
    w = (b - a) / count;
  for (let j = 0; j < count; j++) {
    const x = a + (j + 0.5) * w;
    part(x, 9.8, z, w, 20.4, 5.5, pick([masonry, limestone, 0xa28c72]), cube);
    part(x, 1, z, w, 2, 6.8, limestone, cube);
    for (const y of [5, 12, 17]) part(x, y, z, w, 0.48, 5.79, brick, cube);
    part(x, 20, z, w, 0.65, 6.4, trav, cube);
    for (const t of [-1, 1]) {
      part(x, 9.5, z + t * 2.96, 1.04, 19, 1.06, masonry, cube);
      part(x, 20.78, z + t * 2.6, w, 0.92, 0.9, limestone, cube);
      for (let k = -1; k <= 1; k++) {
        const h = r() < 0.13 ? 0.46 : 1.54;
        part(
          x + (k * w) / 3,
          21.24 + h / 2,
          z + t * 2.6,
          1.52,
          h,
          1,
          pick(stone),
          cube,
        );
      }
    }
    if (j % 6 === 3 && x > a + 20 && x < b - 20)
      group(x, 0, z, 0, () => tower(28 + r() * 5));
    else if (r() < 0.18) ivy(x, 21, z + 3.55, 26 + r() * 32);
  }
}
rampart(west, gateX - 5.6, north);
rampart(gateX + 5.6, east, north);
rampart(west, east, south);
for (const x of [west, east]) {
  group(x, 0, 0, pi / 2, () => rampart(-south, -north, 0));
  for (const z of [north, south]) group(x, 0, z, 0, () => tower(37, true));
}
group(gateX, 0, north, 0, () => {
  arch(4.65, 10, 7);
  for (const t of [-1, 1]) group(t * 12.55, 0, 0, 0, () => tower(35, true));
  part(0, 19.83, 0, 11.3, 8.14, 7, limestone, cube);
  part(0, 24, 0, 12, 0.65, 8, trav);
  for (let i = -2; i <= 2; i++)
    part(i * 2.35, 25.25, 3, 1.44, 1.93, 1.5, ivory, cube);
  group(0, 7, 0, 0, () => {
    part(0, 12.52, 3.57, 10, 2, 0.26, bronze, cube);
    group(0, 0, 0.36, 0, inscription);
  });
});
seed = wallSeed;
function elevation(x, z) {
  const d = Math.max(
    west - x - 4,
    x - east - 4,
    z - south - 4,
    north - z - 8,
    0,
  );
  return (
    hills.sample(x, z) -
    0.09 +
    0.08 * Math.sin(x * 0.6) * Math.cos(z * 0.7) +
    Math.min(d * 0.2, 12) * (1 + 0.48 * Math.sin(x * 0.13 + z * 0.11))
  );
}
const ground = new T.PlaneGeometry(1300, 1300, 650, 650).rotateX(-pi / 2),
  pos = ground.attributes.position,
  colors = [];
for (let i = 0; i < pos.count; i++) {
  const x = pos.getX(i),
    z = pos.getZ(i);
  pos.setY(i, elevation(x, z));
  colors.push(
    ...new T.Color(0x586329)
      .lerp(
        new T.Color(earth),
        0.5 + 0.35 * Math.sin(x * 0.54 + Math.sin(z * 0.29)),
      )
      .multiplyScalar(0.68 + r() * 0.5)
      .toArray(),
  );
}
ground.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
ground.computeVertexNormals();
const roadHeight = surface(pos, 650, 1300);
const terrain = new T.Mesh(
  ground,
  new T.MeshStandardMaterial({ vertexColors: true }),
);
terrain.receiveShadow = true;
scene.add(terrain);
for (let i = -5; i <= 5; i++)
  for (let j = -9; j <= 21; j++)
    if (r() > 0.14)
      part(
        i * 1.32,
        -0.12 + r() * 0.08,
        j * 1.12,
        1.29,
        0.2,
        1.08,
        pick(stone),
        block,
        r() * 0.04,
        r() * 0.06,
        r() * 0.03,
      );
// Branches terminate in irregular three-dimensional sprays of folded leaves.
const spray = new T.BufferGeometry(),
  vertices = [];
for (let j = 0; j < 54; j++) {
  const x = r() - 0.5,
    y = r() * 0.63 - 0.315,
    z = r() - 0.5,
    a = r() * tau;
  const dx = Math.cos(a) * 0.104,
    dz = Math.sin(a) * 0.104;
  vertices.push(
    x,
    y,
    z,
    x + dx * 0.54 - dz * 0.39,
    y + 0.028,
    z + dz * 0.54 + dx * 0.39,
    x + dx,
    y - 0.034,
    z + dz,
    x,
    y,
    z,
    x + dx,
    y - 0.034,
    z + dz,
    x + dx * 0.54 + dz * 0.39,
    y + 0.024,
    z + dz * 0.54 - dx * 0.39,
  );
}
spray.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
spray.computeVertexNormals();
function tree(h) {
  const bark = pick([0x56412d, 0x403328, 0x64513c]),
    x = r() * 1.7 - 1;
  link([0, -0.35, 0], [x, h * 0.56, 0], h * 0.069, bark);
  for (let i = 0; i < 6; i++) {
    const a = i * 2.4,
      dx = Math.cos(a),
      dz = Math.sin(a);
    link([0, 0.49, 0], [dx * 1.54, -0.21, dz * 1.54], 0.39, bark);
    const end = [x + dx * h * 0.21, h * (0.68 + i * 0.052), dz * h * 0.21];
    link([x * 0.8, h * (0.34 + i * 0.04), 0], end, h * 0.032, bark);
    const shade = pick(leaf);
    part(...end, h * 0.36, h * 0.29, h * 0.35, shade, rock, r(), a);
    if (Math.hypot(frame.elements[12], frame.elements[14]) < 33) {
      const saved = seed;
      for (let k = 0; k < 14; k++) {
        const angle = k * 2.4,
          radius = h * 0.165;
        const tip = [
          end[0] + Math.cos(angle) * radius,
          end[1] + Math.sin(k * 4) * radius * 0.67,
          end[2] + Math.sin(angle) * radius,
        ];
        part(...tip, h * 0.16, h * 0.12, h * 0.16, pick(leaf), spray, 0, angle);
      }
      seed = saved;
    }
    if (h > 9) {
      part(...end, h * 0.47, h * 0.41, h * 0.47, shade, spray, 0, a);
      const tip = [end[0] + dz * 2, end[1] + 1.3, end[2] - dx * 2];
      link(end, tip, 0.19, bark);
      part(...tip, 3, 2.8, 3, pick(leaf), spray);
    }
  }
}
for (let j = 0; j < 540; j++) {
  const x = r() * 1180 - 590,
    z = r() * 1180 - 590;
  if (Math.abs(x) < 538 && Math.abs(z) < 538) continue;
  group(x, elevation(x, z), z, r() * tau, () => tree(7 + r() * 17));
}
for (const [x, z] of [
  [-9, 15],
  [10, 16],
  [-10, -5],
  [11, -7],
  [8, 8],
  [13, -17],
  [-5, -24],
  [16, 0],
  [5, 24],
])
  group(x, 0, z, r(), () => tree(13 + r() * 5));
// Preserve clearance in the forest gaps and arena without marking a course.
function passage(x, z) {
  return (
    Math.abs(x + 15) < 3 ||
    Math.abs(x + 24) < 3 ||
    Math.abs(x - 36) < 4 ||
    z < -34 ||
    (z < -17 && Math.abs(x - 12) < 5) ||
    (Math.abs(z - 4) < 4 && x > 10)
  );
}
for (let i = 0; i < 1900; i++) {
  const x = r() * 85 - 26,
    z = r() * 70 - 43;
  if (passage(x, z)) continue;
  if (Math.abs(x) < 4 && r() < 0.91) continue;
  const y = elevation(x, z),
    s = 0.1 + r() ** 4 * 1.1;
  part(x, y, z, s, s * 0.86, s * 0.92, pick(stone), rock, r(), r(), r());
  for (let j = 0; j < 5; j++)
    part(
      x + r() - 0.5,
      y + 0.26,
      z + r() - 0.5,
      0.12,
      0.43 + r() * 0.72,
      0.085,
      pick(leaf),
      reed,
      r() - 0.5,
      j,
      r() * 1.4 - 0.7,
    );
}
for (let i = 0; i < 140; i++) {
  const x = r() * 26 - 13,
    z = r() * 31 - 12;
  if (!passage(x, z) && Math.abs(x) > 4)
    part(
      x,
      0.28,
      z,
      1.24,
      0.63,
      0.89,
      pick(stone),
      block,
      r() * 0.53,
      r() * pi,
      r() * 0.65,
    );
}

// Annular stone courses, with cut ends and a continuous curved front.
function course(inner, outer, height, angle, steps = 24) {
  const path = new T.Shape();
  path.absarc(0, 0, outer, 0, angle, false);
  path.absarc(0, 0, inner, angle, 0, true);
  path.closePath();
  return new T.ExtrudeGeometry(path, {
    depth: height,
    bevelEnabled: false,
    curveSegments: steps,
  }).rotateX(-pi / 2);
}
const seats = Array.from({ length: 11 }, (_, i) =>
  course(5 + i, 5.97 + i, 0.52, pi / 4 - 0.055, 6),
);
function theatre() {
  const broken = Math.floor(r() * 4);
  for (let i = 0; i < 4; i++)
    for (let j = 0; j < 11; j++) {
      if (i === broken && j > 6) continue;
      part(
        0,
        0,
        0,
        1,
        j + 1,
        1,
        pick(stone),
        seats[j],
        0,
        (i * pi) / 4 + 0.027,
      );
    }
  for (let j = 0; j < 13; j++) {
    const a = ((j + 0.5) * pi) / 13;
    group(15.6 * Math.cos(a), 0, -15.6 * Math.sin(a), pi / 2 + a, () => {
      part(0, 2.94, 0, 3.78, 5.88, 1.25, limestone, cube);
      if (Math.abs(j - 3 * broken - 1) > 1)
        group(0, 5.88, 0, 0, () => arch(0.93, 2.72, 1.25));
    });
  }
  for (let j = -2; j <= 2; j++) part(0, 0.18, 5 + j, 18, 0.36, 1, trav, cube);
  for (const t of [-1, 1])
    for (let j = 0; j < 3; j++)
      group(t * (3.8 + j * 3), 0, 8, 0, () => column(7, j === 2 && t < 0));
}
const drum = course(9.4, 10.8, 8, pi / 8 - 0.012, 5);
const dome = Array.from({ length: 7 }, (_, i) => {
  const a = i * 0.19,
    b = a + 0.19;
  const points = [
    [9, a],
    [9, b],
    [10, b],
    [10, a],
    [9, a],
  ].map(([rad, u]) => new T.Vector2(rad * Math.cos(u), rad * Math.sin(u)));
  return new T.LatheGeometry(points, 5, 0, pi / 8 - 0.006);
});
function sanctuary() {
  const gap = 4 + Math.floor(r() * 8);
  for (let j = 0; j < 16; j++) {
    const a = (j * pi) / 8;
    if (![3, 4, 11, 12].includes(j))
      part(0, 0, 0, 1, 1, 1, pick(stone), drum, 0, a);
    if (![3, 11].includes(j))
      group(10.94 * Math.cos(a), 0, -10.94 * Math.sin(a), a, () => column(8));
    for (let k = 0; k < 7; k++)
      if (j !== gap || k < 2)
        part(0, 8, 0, 1, 1, 1, k % 2 ? trav : limestone, dome[k], 0, a);
  }
  for (const t of [-1, 1])
    group(0, 0, t * 9.93, 0, () => arch(3.55, 4.2, 1.62));
  for (const t of [-1, 1])
    for (const i of [4, 7]) group(i * t, 0, 14, 0, () => column(8.8));
  part(0, 9.26, 14, 16, 0.92, 2.1, trav);
  for (const t of [-1, 1])
    link([0, 12, 14], [8 * t, 9.85, 14], 0.52, ivory, block);
}
const plinth = lathe([
  [0, 0],
  [2, 0],
  [2, 0.33],
  [1.6, 0.53],
  [1.6, 0.74],
  [1.4, 0.89],
  [0, 0.89],
]);
function victory() {
  const h = 12 + r() * 9;
  for (let j = 0; j < 4; j++)
    part(0, 0.25 + j * 0.5, 0, 8 - j, 0.5, 8 - j, trav);
  part(0, 3.7, 0, 4.6, 3.4, 4.6, limestone);
  part(0, 5.52, 0, 5.2, 0.33, 5.2, ivory);
  part(0, 5.68, 0, 1, 1, 1, trav, plinth);
  part(0, 6.56 + h / 2, 0, 2.45, h, 2.45, ivory, shaft);
  for (let i = 0; i < 9; i++)
    part(
      0,
      6.6 + (h * i) / 9,
      0,
      2.84 - i * 0.055,
      2.84 - i * 0.055,
      0.98,
      trav,
      ring,
      pi / 2,
    );
  part(0, h + 6.55, 0, 2.6, 2.1, 2.6, trav, cap);
  part(0, h + 8.08, 0, 4, 0.4, 4, ivory);
  group(0, h + 8.28, 0, 0, statue);
  for (const t of [-1, 1])
    for (let j = -2; j <= 2; j++)
      group(t * 10, 0, j * 4, 0, () => column(5.5, r() < 0.35));
}
// Relief inscription: four raised glyphs, no image or text texture.
function inscription() {
  const glyphs = [
    ["87 78 28 17 15 24 74 83 81 70 20 11"],
    ["10 18 68 87 85 64 14"],
    ["28 68 87 81 70 20 11 17 28", "53 90"],
    ["10 18 68 87 85 64 14", "54 80"],
  ];
  glyphs.forEach((paths, i) =>
    paths.forEach((path) => {
      const p = path
        .split(" ")
        .map(([x, y]) => [
          (i - 1.5) * 1.66 + (x - 4.5) * 0.126,
          12.52 + (y - 4) * 0.127,
          3.39,
        ]);
      for (let j = 1; j < p.length; j++)
        link(p[j - 1], p[j], 0.094, ivory, cube);
    }),
  );
}
function triumph() {
  inscription();
  arch(3.8, 6, 5);
  for (const t of [-1, 1]) {
    group(t * 7.55, 0, 0, 0, () => arch(1.8, 4.5, 5));
    part(t * 7.55, 9.01, 0, 5.5, 3.32, 5, limestone, cube);
    for (const side of [-1, 1])
      for (const x of [4.9, 10])
        group(t * x, 0, side * 3, 0, () => column(10.67));
    for (const x of [4.9, 10]) part(t * x, 5.32, 0, 1.45, 10.64, 5, trav, cube);
    part(t * 7.55, 9, 2.55, 2.4, 2.4, 1.25, ivory, ring);
    group(t * 7, 14.2, 0, 0, statue);
  }
  for (const [y, w, h, d] of [
    [11, 22.5, 0.68, 7.7],
    [12.38, 21.4, 2.08, 6.5],
    [13.5, 22, 0.22, 7],
    [13.94, 22.8, 0.57, 7.6],
  ])
    part(0, y, 0, w, h, d, trav);
  for (let i = -17; i <= 17; i++)
    part(0.61 * i, 11.55, 3.36, 0.28, 0.38, 0.32, ivory, cube);
  part(0, 12.52, 3.28, 9, 1.46, 0.14, bronze, cube);
  for (const t of [-1, 1]) ivy(t * 9, 14.19, 3.86, 22);
}
function baths() {
  for (const t of [-1, 1])
    for (let j = -1; j <= 1; j++)
      group(j * 8, 0, t * 9, 0, () => arch(3.05, 6, 2.5, r() < 0.2 ? 4 : 0));
  for (const t of [-1, 1])
    for (const u of [-1, 1]) part(t * 11, 5, u * 6, 2, 10, 5, limestone, cube);
  for (let j = 0; j < 16; j++) {
    if (j > 9 && j < 14) continue;
    const a = ((j + 0.5) * pi) / 16;
    part(
      0,
      10 + 9 * Math.sin(a),
      9 * Math.cos(a),
      24,
      0.6,
      1.82,
      pick(stone),
      cube,
      pi / 2 - a,
    );
  }
}
function precinct(fraction) {
  const kind = r();
  const height =
    kind < 0.08
      ? 16
      : kind < 0.15
        ? 12
        : kind < 0.26
          ? 19
          : kind < 0.39
            ? 8
            : kind < 0.47
              ? 0
              : kind < 0.6
                ? 10
                : kind < 0.72
                  ? 18
                  : kind < 0.85
                    ? 26
                    : kind < 0.94
                      ? 19
                      : 17;
  group(0, -height * fraction, 0, 0, () => {
    if (kind < 0.08) temple();
    else if (kind < 0.15) rotunda();
    else if (kind < 0.26) baths();
    else if (kind < 0.39) {
      for (const t of [-1, 1])
        for (let j = -2; j <= 2; j++)
          group(t * 8, 0, j * 5.5, pi / 2, () =>
            arch(1.8, 5, 1.7, r() < 0.2 ? 4 : 0),
          );
      if (r() < 0.6) statue();
    } else if (kind < 0.47) {
      for (let j = 0; j < 6; j++)
        group(r() * 24 - 12, 0, r() * 24 - 12, r() * tau, () =>
          tree(7 + r() * 8),
        );
    } else if (kind < 0.6) theatre();
    else if (kind < 0.72) sanctuary();
    else if (kind < 0.85) victory();
    else if (kind < 0.94) triumph();
    else
      for (let j = -2; j <= 2; j++)
        group(j * 6.24, 0, 0, 0, () => {
          arch(2.17, 8, 2);
          group(0, 11.23, 0, 0, () => arch(2.17, 4, 2));
        });
  });
  for (let j = 0; j < 12; j++) {
    const x = r() * 26 - 13,
      z = r() * 26 - 13;
    part(
      x,
      0.12,
      z,
      1.7 * r(),
      0.28 + r() * 0.87,
      1.4,
      pick(stone),
      rock,
      r(),
      r(),
      r(),
    );
  }
  group(pick([-14, 14]), 0, r() * 24 - 12, r() * tau, () => tree(8 + r() * 8));
}
for (let i = -11; i <= 11; i++)
  for (let j = -11; j <= 11; j++) {
    if (reserved(i * parcel, j * parcel)) continue;
    if (Math.abs(i) <= 1 && Math.abs(j) <= 1) continue;
    if (j === 10 && Math.abs(i) <= 1) {
      group(i * parcel, 0, j * parcel, 0, [theatre, triumph, sanctuary][i + 1]);
      continue;
    }
    const rise = hills.level(i, j),
      fraction = hills.buried(i, j);
    if (j === 10 && Math.abs(i) === 3) {
      group(
        i * parcel,
        i < 0 ? rise : -9,
        j * parcel,
        0,
        i < 0 ? temple : sanctuary,
      );
      continue;
    }
    group(
      i * parcel + (r() - 0.5) * (rise ? 0 : 3),
      rise,
      j * parcel + (r() - 0.5) * (rise ? 0 : 3),
      pick([0, pi / 2, pi, pi * 1.5]) + (r() - 0.5) * 0.23,
      () => precinct(fraction),
    );
  }

// Fortified cylindrical mausoleums carry the climbing loops.
for (const { side, z } of lairs)
  group(side * 396, 0, z, 0, () => {
    for (let i = 0; i < 24; i++)
      group(0, 0, 0, (i * tau) / 24, () => {
        part(0, 32, 13.7, 3.67, 65, 2.9, pick(stone), cube);
        for (let j = 0; j < 6; j++) {
          part(0, 10 * j + 6, 15.19, 1.3, 4.7, 0.18, earth, cube);
          part(0, 10 * j + 10, 15, 4.2, 0.65, 1.67, ivory, cube);
        }
        part(0, 65.5, 14.3, 2, 2.7, 2.5, trav, cube);
      });
  });
const sectors = [];
const skyline = new Set([
  cube,
  stem,
  rock,
  drum,
  ...dome,
  ...seats,
  ...spandrels.values(),
]);
const stoneMat = new T.MeshStandardMaterial({ roughness: 0.94 }),
  greenMat = new T.MeshStandardMaterial({
    side: T.DoubleSide,
    roughness: 0.91,
  });
for (const [g, items] of batches) {
  const chunks = new Map();
  for (const item of items) {
    const e = item[0].elements,
      k = Math.floor(e[12] / 55) + "," + Math.floor(e[14] / 55);
    if (!chunks.has(k)) chunks.set(k, []);
    chunks.get(k).push(item);
  }
  for (const list of chunks.values()) {
    const mesh = new T.InstancedMesh(
      g,
      g === spray ? greenMat : stoneMat,
      list.length,
    );
    list.forEach(([m, c], i) => {
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, c);
    });
    mesh.castShadow = g !== spray;
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    sectors.push(mesh);
    scene.add(mesh);
  }
}
let dirty = true;
controls.addEventListener("change", () => (dirty = true));
const views = [
  [-1, 3, 10, -6.6, 3, 1],
  [1.8, 3.1, 14, 0, 5.8, -16],
  [37, 5, 6, 53, 7, -6],
  [-7, 4, -27, 1, 8, -43],
  [0, 215, 395, 0, 0, 80],
  [gateX + 3, 8, north + 51, gateX, 17, north],
  [6, 4, 471, 0, 9, 440],
  [-44, 7, 441, -44, 4, 429],
  [46, 4, 461, 44, 8, 440],
  [-125, 7, 473, -132, 14, 440],
  [136, 4, 461, 132, 3, 440],
  [gateX - 46, 32, north + 62, gateX, 14, north],
];
const keys = new Set();
const drive = driver(
  scene,
  camera,
  controls,
  keys,
  batches,
  gateX,
  north,
  south,
  roadHeight,
);
batches.clear();
const snake = serpents(scene, roadHeight);
let following = false;
const snakeButton = document.querySelector("#snake");
function unfollow() {
  following = false;
  snakeButton.classList.remove("on");
}
document.querySelector("#drive").addEventListener("click", unfollow);
snakeButton.onclick = () => {
  drive.stop();
  if (following) snake.next();
  snakeButton.textContent = `SERPENT ${snake.number}/8`;
  following = true;
  snake.update(0, camera.position, true);
  controls.target.copy(snake.focus);
  camera.position.copy(snake.focus).add(new V(-92, 32, 86));
  controls.update();
  buttons.forEach((b) => b.classList.remove("on"));
  snakeButton.classList.add("on");
  dirty = true;
};
document.querySelector("#strike").onclick = () => {
  if (!following) snakeButton.click();
  snake.strike();
};
const buttons = [...document.querySelectorAll("footer button:not([id])")];
buttons.forEach(
  (b, i) =>
    (b.onclick = () => {
      unfollow();
      drive.stop();
      camera.position.fromArray(views[i]);
      controls.target.fromArray(views[i], 3);
      buttons.forEach((o) => o.classList.toggle("on", o === b));
      controls.update();
    }),
);
buttons[1].click();
onkeydown = (e) => {
  if (["KeyW", "KeyA", "KeyS", "KeyD"].includes(e.code)) unfollow();
  keys.add(e.code);
};
onkeyup = (e) => keys.delete(e.code);
onblur = () => keys.clear();
onresize = () => {
  dirty = true;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.3));
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
};
onresize();
let shadowX = 0,
  shadowZ = 0;
function draw() {
  const { x, y, z } = camera.position;
  const high = y > 68;
  scene.fog.density = following ? 0.004 : high ? 0.54 / y : 0.011;
  const range = high ? y * 3.8 : 210;
  for (const mesh of sectors) {
    const { center, radius } = mesh.boundingSphere;
    mesh.visible =
      center.distanceToSquared(camera.position) < (range + radius) ** 2 &&
      (!high || skyline.has(mesh.geometry));
  }
  if (!high && Math.hypot(x - shadowX, z - shadowZ) > 29) {
    shadowX = x;
    shadowZ = z;
    sun.target.position.set(x, 0, z);
    sun.target.updateMatrixWorld();
    sun.position.set(x - 54, 68, z + 32);
    renderer.shadowMap.needsUpdate = true;
  }
  renderer.render(scene, camera);
}
let prev = 0;
renderer.setAnimationLoop((time) => {
  const dt = Math.min(0.07, (time - prev) / 1000);
  prev = time;
  if (snake.update(dt, camera.position, following, drive.position))
    dirty = true;
  if (following) {
    camera.position.add(snake.focus.clone().sub(controls.target));
    controls.target.copy(snake.focus);
  }
  if (drive.update(dt)) {
    draw();
    return;
  }
  const v = new V(
    keys.has("KeyD") - keys.has("KeyA"),
    0,
    keys.has("KeyS") - keys.has("KeyW"),
  )
    .applyAxisAngle(new V(0, 1, 0), controls.getAzimuthalAngle())
    .multiplyScalar(dt * (keys.has("ShiftLeft") ? 100 : 19));
  controls.target.add(v);
  camera.position.add(v);
  controls.update();
  if (dirty) {
    draw();
    dirty = false;
  }
});
