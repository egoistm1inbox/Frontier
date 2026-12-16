import { fitStorey } from "./stacking.js";
import { sheet, foil, landscape } from "./forms.js";
import { machinery, pads } from "./machines.js";
import * as T from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import "@fontsource/barlow-condensed/700.css";
const scene = new T.Scene(),
  camera = new T.PerspectiveCamera(47, 1, 0.15, 600),
  renderer = new T.WebGLRenderer({ antialias: true });
document.body.append(renderer.domElement);
const gl = renderer.getContext();
const info = gl.getExtension("WEBGL_debug_renderer_info");
const lite =
  !info ||
  /swiftshader|llvmpipe/i.test(gl.getParameter(info.UNMASKED_RENDERER_WEBGL));
renderer.shadowMap.enabled = !lite;
renderer.shadowMap.type = T.PCFSoftShadowMap;
const sky = landscape(scene);
renderer.toneMapping = T.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
scene.background = new T.Color(0xffe1b8);
scene.fog = new T.FogExp2(0xffddb2, 0.0055);
const controls = new OrbitControls(camera, renderer.domElement);
controls.maxPolarAngle = 1.51;
controls.maxDistance = 430;
controls.minDistance = 4;
controls.enableDamping = true;
const sun = new T.DirectionalLight(0xffe1b0, 3.1);
sun.position.set(-245, 110, 130);
sun.target.position.x = -30;
scene.add(sun.target);
renderer.shadowMap.autoUpdate = false;
sun.castShadow = true;
Object.assign(sun.shadow.camera, {
  left: -235,
  right: 235,
  top: 235,
  bottom: -235,
  near: 0.1,
  far: 490,
});
sun.shadow.camera.updateProjectionMatrix();
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.normalBias = 0.035;
scene.add(sun, new T.HemisphereLight(0xc9dcff, 0xa47556, 1.04));
const distantSheet = new T.BoxGeometry(1, 0.052, 1);
const shapes = [
    new T.BoxGeometry(),
    new T.CylinderGeometry(0.5, 0.5, 1, 16),
    new T.ConeGeometry(0.5, 1, 16),
    new T.DodecahedronGeometry(0.5),
    new T.SphereGeometry(0.5, 16, 10),
    new T.TorusGeometry(0.37, 0.13, 5, 12),
    sheet(),
    foil([
      [0, -2],
      [1, -3],
      [1.15, -2.9],
      [4, -3.7],
      [4.1, -3.2],
      [7, -4],
      [8, -4],
      [8, -2.9],
      [0, 2],
    ]),
    foil([
      [-2, 0],
      [2, 0],
      [-0.7, 4],
      [-1.9, 4.1],
    ]),
    // Right triangular prism: x in [0,1], rising from zero to unit height.
    new T.ExtrudeGeometry(
      new T.Shape([
        new T.Vector2(0, 0),
        new T.Vector2(1, 0),
        new T.Vector2(1, 1),
      ]),
      { depth: 1, bevelEnabled: false },
    ).translate(0, 0, -0.5),
  ],
  mat = new T.MeshStandardMaterial({ roughness: 0.76, metalness: 0.16 }),
  world = new T.Group();
scene.add(world);
let s, base, batches;
const r = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296,
  pick = (a) => a[Math.floor(r() * a.length)];
const rust = 0xa64726,
  iron = 0x423835,
  black = 0x201f20,
  white = 0xe3d6b7,
  teal = 0x387478,
  gold = 0xe69227,
  metal = [rust, iron, 0x895340, 0x635952, 0x95705a, teal, 0xb58966];
function part(x, y, z, w, h, d, c, a = 0, b = 0, f = 0, k = 0) {
  const m = new T.Matrix4()
    .makeRotationFromEuler(new T.Euler(a, b, f))
    .scale(new T.Vector3(w, h, d))
    .setPosition(x, y, z);
  batches[k].push([
    m.premultiply(base),
    new T.Color(c).multiplyScalar(0.74 + r() * 0.36),
  ]);
}
function group(x, y, z, angle, fn, tilt = 0, roll = 0) {
  const old = base;
  base = old
    .clone()
    .multiply(
      new T.Matrix4()
        .makeRotationFromEuler(new T.Euler(tilt, angle, roll, "YXZ"))
        .setPosition(x, y, z),
    );
  fn();
  base = old;
}
const cyl = (x, y, z, w, h, c, a = 0) => part(x, y, z, w, h, w, c, a, 0, 0, 1);
function dish() {
  cyl(-1, 0.82, 1.35, 0.12, 1.6, iron);
  group(
    -1,
    1.59,
    1.35,
    r() * 6.28,
    () => {
      part(0, 0, 0, 1.95, 1.95, 0.28, white, 0, 0, 0, 4);
      part(0, 0, 0.14, 1.65, 1.65, 0.05, 0x929697, 0, 0, 0, 4);
      for (const t of [-1, 1])
        part(0.38 * t, 0, 0.53, 0.045, 0.045, 1.1, iron, 0, -t * 0.76);
      cyl(0, 0, 0.94, 0.21, 0.36, black, Math.PI / 2);
    },
    -0.57,
  );
}
function aircon(w) {
  const t = pick([-1, 1]);
  group(t * (w / 2 + 0.45), 1.96, 1.46, (t * Math.PI) / 2, () => {
    part(0, 0, 0, 1.58, 0.95, 0.6, white);
    cyl(-0.27, 0, 0.32, 0.79, 0.07, black, Math.PI / 2);
    for (let j = -3; j <= 3; j++)
      part(-0.27, j * 0.1, 0.37, 0.81, 0.032, 0.04, 0x99968a);
    for (let j = 0; j < 5; j++)
      part(0.26 + j * 0.09, 0, 0.31, 0.035, 0.63, 0.04, iron);
    part(0.88, -0.58, -0.21, 0.08, 1.35, 0.09, black);
    part(0.89, -1.23, -0.4, 0.09, 0.09, 0.49, black);
  });
}
function wires(lots) {
  for (const [i, a] of lots.entries()) {
    if (r() > 0.66) continue;
    const b = lots
      .slice(i + 1)
      .find(
        (b) =>
          b.row !== a.row &&
          Math.hypot(a.x - b.x, a.z - b.z) < 16 &&
          Math.abs(a.floors - b.floors) <= 1,
      );
    if (!b) continue;
    const h = (o) => o.lift + 3.28 * o.floors + 3.5;
    for (const o of [a, b])
      if (!o.pole) {
        o.pole = true;
        cyl(o.x, h(o) - 2, o.z, 0.12, 4.5, iron);
        part(o.x, h(o), o.z, 1.5, 0.12, 0.14, 0x603e2a);
      }
    const d = Math.hypot(b.x - a.x, b.z - a.z);
    for (const offset of [-0.53, 0.53])
      group(a.x + offset, h(a), a.z, Math.atan2(a.z - b.z, b.x - a.x), () => {
        const sag = 0.8 + r() * 1.5;
        const y = (t) => t * (h(b) - h(a)) - 4 * sag * t * (1 - t);
        for (let j = 0; j < 12; j++) {
          const lo = y(j / 12),
            hi = y((j + 1) / 12);
          part(
            ((j + 0.5) * d) / 12,
            (lo + hi) / 2,
            0,
            Math.hypot(d / 12, hi - lo) + 0.02,
            0.055,
            0.055,
            black,
            0,
            0,
            Math.atan2(hi - lo, d / 12),
          );
        }
      });
  }
}
// Project both full footprints (including the porch and ladder) onto each local axis.
function conflicts(a, b) {
  const dx = b.cx - a.cx,
    dz = b.cz - a.cz;
  if (dx * dx + dz * dz > 160) return false;
  const extent = (o, x, z) =>
    3.64 * Math.abs(o.cos * x - o.sin * z) +
    4.68 * Math.abs(o.sin * x + o.cos * z);
  return [
    [a.cos, -a.sin],
    [a.sin, a.cos],
    [b.cos, -b.sin],
    [b.sin, b.cos],
  ].every(
    ([x, z]) => Math.abs(dx * x + dz * z) < extent(a, x, z) + extent(b, x, z),
  );
}
function city() {
  const lots = [];
  // Pack strings of adjoining bays first, then infill the gaps with singles.
  for (let attempt = 0; attempt < 13500; attempt++) {
    const count = attempt < 350 ? pick([2, 2, 3]) : 1;
    const x = -12 - r() * 140,
      z = r() * 302 - 151,
      angle = 1.57 + r() * 1.2 - 0.6 + (r() < 0.4 ? Math.PI : 0);
    const bays = Array.from({ length: count }, (_, i) => {
      const d = (i - (count - 1) / 2) * 7.16;
      const cos = Math.cos(angle),
        sin = Math.sin(angle),
        bx = x + d * cos,
        bz = z - d * sin;
      return {
        x: bx,
        z: bz,
        angle,
        cos,
        sin,
        cx: bx + 1.4 * sin,
        cz: bz + 1.4 * cos,
      };
    });
    if (
      bays.some(
        (b) =>
          b.x > -11 ||
          b.x < -153 ||
          Math.abs(b.z) > 152 ||
          lots.some((a) => conflicts(a, b)),
      )
    )
      continue;
    const stilts = r() < 0.5,
      courses = 4 + Math.floor(r() * 4),
      lift = stilts ? 2.7 + r() * 1.45 : courses * 0.21;
    const tower = Math.floor(r() * count);
    bays.forEach((b, i) => {
      const depth = Math.floor((-b.x - 9) / 29);
      b.floors =
        i === tower || r() < 0.24 ? 1 + depth + Math.floor(r() * 1.7) : 1;
      b.lift = lift;
      b.links = 0;
      b.row = attempt;
      group(b.x, 0, b.z, angle, () =>
        shack(b.floors, stilts, courses, lift, count > 1),
      );
      lots.push(b);
    });
  }
  wires(lots);
  // Only link facing porches, never run walkways through a building centre.
  const sockets = lots.map((o) => ({
    ...o,
    x: o.x + 4.25 * o.sin,
    z: o.z + 4.25 * o.cos,
  }));
  for (const a of sockets) {
    if (a.links) continue;
    const dist = (b) => Math.hypot(b.x - a.x, b.z - a.z);
    const b = sockets
      .filter((b) => {
        const d = dist(b),
          dx = b.x - a.x,
          dz = b.z - a.z;
        if (b.links || d < 2 || d > 10 || Math.abs(a.lift - b.lift) > d * 0.32)
          return false;
        if (
          dx * a.sin + dz * a.cos < d * 0.91 ||
          dx * b.sin + dz * b.cos > -d * 0.91
        )
          return false;
        return !lots.some((o) => {
          const u = ((o.cx - a.x) * dx + (o.cz - a.z) * dz) / (d * d);
          return (
            u > 0 &&
            u < 1 &&
            Math.hypot(o.cx - a.x - u * dx, o.cz - a.z - u * dz) < 5.8
          );
        });
      })
      .sort((b, c) => dist(b) - dist(c))[0];
    if (!b) continue;
    const dy = b.lift - a.lift,
      len = Math.hypot(dist(b), dy);
    group(
      (a.x + b.x) / 2,
      a.lift + dy / 2 + 0.02,
      (a.z + b.z) / 2,
      Math.atan2(a.z - b.z, b.x - a.x),
      () => {
        const n = Math.ceil(len / 0.38);
        for (let j = 0; j < n; j++)
          part(
            ((j + 0.5) / n - 0.5) * len,
            0,
            0,
            len / n - 0.02,
            0.13,
            1.65 + r() * 0.2,
            pick([0x805539, 0xa37851, 0x694632]),
          );
        for (const t of [-1, 1]) {
          for (const h of [-0.14, 0.98])
            part(0, h, t * 0.74, len, 0.1, 0.1, iron);
          for (let j = 0; j <= 4; j++)
            part((j / 4 - 0.5) * len, 0.46, t * 0.74, 0.09, 1.15, 0.09, rust);
        }
      },
      0,
      Math.atan2(dy, dist(b)),
    );
    a.links++;
    b.links++;
  }
}
const paint = [
  ...metal,
  0x256696,
  0x519baa,
  0xb53e38,
  0xe7b235,
  0x74994d,
  0x277361,
  0xdacda9,
  0x744964,
  0x465484,
];
function shack(floors, stilts, courses, lift, row) {
  const timber = 0x603e2a;
  for (const z of [-2.2, 0.7, 3.65]) {
    part(0, lift - 0.12, z, 7, 0.3, 0.28, iron);
    for (const t of [-1, 1]) {
      const x = t * 2.68;
      if (stilts) {
        part(
          x,
          lift / 2,
          z,
          0.26,
          lift + 0.02,
          0.28,
          timber,
          0,
          0,
          (r() - 0.5) * 0.17,
        );
        part(x, 0.22, z, 0.61, 0.5, 0.62, 0x887363);
        part(x, lift - 0.52, z, 0.32, 0.18, 0.34, rust);
        part(
          0,
          lift / 2,
          z + t * 0.16,
          0.14,
          Math.hypot(5.36, lift),
          0.13,
          pick([iron, timber]),
          0,
          0,
          t * Math.atan2(5.36, lift),
        );
      } else
        for (let j = 0; j < courses; j++)
          for (const side of [-1, 1]) {
            const offset = side * 0.23;
            part(
              x + (j % 2 ? offset : 0),
              0.105 + j * 0.21,
              z + (j % 2 ? 0 : offset),
              0.44,
              0.2,
              0.91,
              pick([0x97432b, 0xbe6340, 0x794132]),
              0,
              (j % 2 ? 0 : Math.PI / 2) + r() * 0.08,
            );
          }
    }
  }
  for (let j = -8; j <= 8; j++)
    part(j * 0.42, lift, 0.75, 0.42, 0.17, 7, timber);
  // A steep salvaged ladder keeps the flood decks accessible.
  for (const t of [-1, 1])
    part(
      -1.3 + t * 0.48,
      lift / 2,
      4.25 + lift * 0.165,
      0.1,
      Math.hypot(lift, lift * 0.33),
      0.12,
      iron,
      -0.32,
    );
  for (let h = 0.22; h < lift; h += 0.31)
    part(-1.3, h, 4.25 + (lift - h) * 0.33, 1, 0.09, 0.18, timber);
  const lean =
    floors > 1 && r() < 0.36 ? pick([-1, 1]) * (0.06 + r() * 0.075) : 0;
  group(
    0,
    lift,
    0,
    0,
    () => {
      for (let i = 0; i < floors; i++) {
        const top = i === floors - 1,
          roll = top ? lean : 0;
        const w =
          !i && row
            ? 6.52
            : i
              ? 4.7 + r() * (roll ? 0.75 : 1.45)
              : 4.85 + r() * 1.05;
        const { x, z, yaw } = i
          ? fitStorey(w, roll, (r() - 0.5) * 0.38, (r() - 0.5) * 1.9, r() - 0.4)
          : { x: 0, z: 0, yaw: 0 };
        const floorY = i * 3.28 + 0.085 - (i ? 0.08 : 0);
        // Deck stays in bay coordinates, not in the rotating room's coordinates.
        if (!top) part(0, floorY + (i ? 3.18 : 3.1), 0.75, 7.14, 0.2, 7, iron);
        const rise = w * Math.abs(Math.sin(roll));
        if (roll)
          group(x, floorY, z, yaw, () => {
            const run = w * Math.cos(roll),
              dir = Math.sign(roll);

            part(
              (-dir * run) / 2,
              0,
              0.8,
              run,
              rise,
              7,
              iron,
              0,
              dir < 0 ? Math.PI : 0,
              0,
              9,
            );
          });
        group(
          x,
          floorY + rise / 2,
          z,
          yaw,
          () => {
            const c = pick(paint),
              roof = pick(paint),
              store = !i && r() < 0.26;
            if (i) part(0, 0.04, 0.8, w, 0.08, 7, timber);
            if (i) base.multiply(new T.Matrix4().makeTranslation(0, 0.08, 0));
            // Shell with a recessed entry, glazed reveal and independently framed cladding.
            part(0, 1.5, -0.13, w - 0.15, 3, 4.7, pick(metal));
            for (const [left, right, bottom, top] of [
              [-w / 2, -1.92, 0, 3],
              [-1.92, -0.82, 2.26, 3],
              [-0.82, 0.1, 0, 3],
              [0.1, 1.9, 0, 1.13],
              [0.1, 1.9, 2.25, 3],
              [1.9, w / 2, 0, 3],
            ]) {
              part(
                (left + right) / 2,
                (bottom + top) / 2,
                2.36,
                right - left,
                top - bottom,
                0.28,
                c,
              );
              part(
                left,
                (bottom + top) / 2,
                2.52,
                0.065,
                top - bottom,
                0.08,
                iron,
              );
            }
            part(-1.37, 1.13, 2.23, 1.1, 2.26, 0.06, black);
            part(-1.37, 1.09, 2.31, 1.01, 2.18, 0.09, pick(metal));
            part(-1.02, 1, 2.4, 0.17, 0.046, 0.1, white);
            part(-1.37, 0.06, 2.54, 1.24, 0.12, 0.48, iron);
            part(1, 1.69, 2.32, 1.8, 1.12, 0.08, r() < 0.17 ? gold : 0x233340);
            for (const x of [0.12, 0.7, 1.29, 1.88])
              part(x, 1.69, 2.4, 0.048, 1.11, 0.12, iron);
            part(1, 1.92, 2.41, 1.8, 0.054, 0.11, iron);
            part(1, 1.13, 2.48, 2, 0.08, 0.48, 0xa48a68);
            for (const t of [-1, 1]) {
              const end = (t * w) / 2;
              part(end, 1.5, 0, 0.15, 3, 5, c);
              for (const z of [-2.47, 2.47])
                part(end, 1.5, z, 0.18, 3, 0.18, iron);
              part(end + t * 0.09, 1.83, 0, 0.08, 0.94, 1.76, 0x273538);
              for (const z of [-0.87, 0, 0.87])
                part(end + t * 0.16, 1.83, z, 0.14, 1, 0.058, iron);
              part(
                end + t * 0.22,
                2.4,
                0,
                0.18,
                0.07,
                2,
                iron,
                0,
                0,
                -t * 0.24,
              );
              part(end + t * 0.15, 1.48, -1.98, 0.12, 3, 0.12, rust);
              part(end + t * 0.14, 0.28, 0, 0.17, 0.19, 5.2, iron);
            }
            const pitch = 0.05 + r() * 0.075;
            const roofY = 3.09 + 2.6 * Math.tan(pitch);
            if (top) {
              const width = Math.min(7.1, w + 0.74);
              // Fill the rake exactly; one shared pitch keeps the seven seams closed.
              part(
                0,
                3,
                2.6,
                5.2,
                5.2 * Math.tan(pitch),
                w,
                c,
                0,
                Math.PI / 2,
                0,
                9,
              );
              group(
                0,
                roofY,
                0,
                0,
                () => {
                  part(0, -0.045, 0, width, 0.08, 5.84, iron);
                  for (let j = -3; j <= 3; j++)
                    part(
                      (j * width) / 7,
                      0.009,
                      0,
                      width / 7,
                      1,
                      5.85,
                      r() < 0.84 ? roof : pick(metal),
                      0,
                      0,
                      0,
                      6,
                    );
                  for (const t of [-1, 1])
                    part(0, -0.046, t * 2.95, width, 0.13, 0.06, roof);
                  if (r() < 0.53) dish();
                  cyl(1, 0.8, -1, 1.6, 1.5, pick(metal));
                  cyl(-2, 0.67, 0, 0.34, 1.34, iron);
                },
                pitch,
              );
            }
            if (!store) {
              part(0, 2.68, 3.42, w, 0.085, 1.8, pick(metal), 0.16);
              for (const t of [-1, 1])
                cyl(t * (w / 2 - 0.15), 1.27, 4, 0.09, 2.54, iron);
            }
            for (const t of [-1, 1]) {
              for (let j = -2; j <= 2; j++)
                part(
                  t * (w / 2 + 0.12),
                  0.72,
                  j,
                  0.09,
                  0.98 + r() * 0.2,
                  0.99,
                  pick(metal),
                );
              // Frame the rear elevation instead of crossing the windows with braces.
              part(t * (w / 2 - 0.16), 1.5, -2.54, 0.12, 3, 0.14, timber);
              part(
                t * w * 0.22,
                1.5,
                -2.54,
                0.12,
                Math.hypot(2.7, w * 0.39),
                0.12,
                timber,
                0,
                0,
                t * Math.atan2(w * 0.39, 2.7),
              );
              part(0, 1.5 + t * 1.39, -2.54, w - 0.46, 0.15, 0.14, iron);
            }
            if (i) {
              for (let j = -2; j <= 2; j++)
                part(
                  (j * w) / 5,
                  0.55,
                  4.16,
                  0.08,
                  1.15,
                  0.08,
                  iron,
                  0,
                  0,
                  r() * 0.3 - 0.15,
                );
              part(0, 1, 4.16, w, 0.1, 0.1, timber, 0, 0, r() * 0.09 - 0.045);
            }
            if (store) shop();
            if (!store && (i || r() < 0.35)) porch();
            if (!roll && w < 5.3 && r() < 0.6) aircon(w);
          },
          0,
          roll,
        );
      }
    },
    0,
    0,
  );
  for (let j = 0; j < 7; j++)
    part(r() * 3, 0.45, 4 + r(), 1, 0.9, 1, pick(metal), 0, r(), 0, j % 2);
}
function plane(jet) {
  let l = jet ? 11 : 19,
    w = jet ? 2 : 3.7,
    c = jet ? 0x858780 : white;
  cyl(0, 0, 0, w, l, c, Math.PI / 2);
  part(0, 0, l / 2, w, w, 5, c, 0, 0, 0, 4);
  part(0, (0.66 * w) / 2, l / 2, w * 0.83, w * 0.48, 4, black, 0, 0, 0, 4);
  for (let i = 0; i < l - 2; i++)
    for (let t of [-1, 1])
      part(t * w * 0.49, 0.3, i - l / 2 + 1, 0.12, 0.49, 0.54, black);
  for (let t of [-1, 1]) {
    let span = t === 1 ? 8 : 4 + r() * 5;
    part(
      0,
      -0.3,
      0,
      span / 8,
      1,
      1,
      c,
      Math.PI / 2,
      t === 1 ? 0 : Math.PI,
      0,
      7,
    );
    for (let j = 0; j < 14; j++) {
      const a = (j * Math.PI) / 7;
      part(
        t * 3 + 0.36 * Math.cos(a),
        -0.85 + 0.36 * Math.sin(a),
        2,
        0.58,
        0.07,
        0.1,
        0x716a60,
        0.28,
        0,
        a,
      );
    }
    part(t * 3, -0.85, 2, 2, 2, 0.8, 0x948474, 0, 0, 0, 5);
    cyl(t * 3, -0.85, 2.04, 0.41, 0.34, iron, Math.PI / 2);
    cyl(t * 3, -0.85, 0.4, 1.5, 3, iron, Math.PI / 2);
    cyl(t * 3, -0.85, 1.93, 1.24, 0.1, black, Math.PI / 2);
  }
  cyl(0, 0, -l / 2 + 2, w + 0.06, 1.3, rust, Math.PI / 2);
  part(0, 0.6, -l / 2, 1, 1, 1, rust, 0, -Math.PI / 2, 0, 8);
  for (let j = 0; j < 19; j++) {
    const a = (j * 2 * Math.PI) / 19;
    part(
      w * 0.45 * Math.cos(a),
      w * 0.45 * Math.sin(a),
      -l / 2 - 0.4,
      0.09,
      0.14,
      0.8 + r() * 1.4,
      iron,
      0,
      0,
      a,
    );
  }
  for (let j = 0; j < 4; j++)
    part(0, 0, -l / 2 - j * 0.43, w * 1.24, w * 1.24, 0.23, iron, 0, 0, 0, 5);
  part(0, 1, -l / 2, 7, 0.2, 2, c);
  cyl(0, 0, -l / 2, w * 0.88, 0.1, black, Math.PI / 2);
}
function rocket() {
  cyl(0, 0, 0, 3, 15, white);
  for (let y of [-6, -4, 5]) cyl(0, y, 0, 3.1, 1, rust);
  part(0, 10, 0, 3, 5, 3, rust, 0, 0, 0, 2);
  part(0, -6, 0, 6, 4, 0.3, iron);
}
function ship() {
  for (let i = -6; i <= 6; i++) {
    let w = 8 - Math.max(i - 2, 0) * 1.7;
    part(0, 1, i * 2, w, 4, 2.1, rust);
    part(0, 3, i * 2, w + 0.2, 0.3, 2.1, iron);
  }
  part(0, 5, -6, 6, 4, 6, white);
  part(0, 7, -6, 7, 1, 5, black);
  part(0, 7.7, -6, 7, 0.5, 5, white);
  cyl(0, 9, -10, 2, 6, rust);
  cyl(0, 8, 1, 0.2, 10, iron);
}
const signs = new Map(),
  panel = new T.PlaneGeometry(1, 1);
function sign(text, x, y, z, w, h) {
  if (!signs.has(text)) {
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 112;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = text === "FUEL" ? "#b03820" : "#192927";
    ctx.fillRect(0, 0, 512, 112);
    ctx.strokeStyle = ctx.fillStyle = "#ffcb56";
    ctx.lineWidth = 6;
    ctx.strokeRect(4, 4, 504, 104);
    ctx.font = "900 83px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(text, 256, 86, 490);
    const map = new T.CanvasTexture(canvas);
    map.colorSpace = T.SRGBColorSpace;
    signs.set(text, new T.MeshBasicMaterial({ map, side: T.DoubleSide }));
  }
  const label = new T.Mesh(panel, signs.get(text));
  label.position.set(x, y, z);
  label.scale.set(w, h, 1);
  label.applyMatrix4(base);
  world.add(label);
}
function shop() {
  sign(
    pick(["BAR", "PARTS", "FUEL", "MARKET", "REPAIRS"]),
    0,
    2.83,
    4.62,
    4.6,
    1,
  );
  part(0, 1.55, 2.73, 4.3, 1.8, 0.12, black);
  part(0, 0.88, 3.15, 4.7, 0.16, 1, 0x895340);
  const color = pick([teal, rust, gold]);
  for (let i = -5; i <= 5; i++) {
    part(i * 0.44, 2.62, 3.62, 0.44, 0.12, 1.95, i % 2 ? white : color, 0.19);
    cyl(i * 0.38, 1.16, 3, 0.17, 0.41, pick(paint));
  }
  for (let i = -1; i <= 1; i++) {
    cyl(i * 1.3, 0.42, 3.97, 0.11, 0.82, iron);
    cyl(i * 1.3, 0.83, 3.97, 0.64, 0.13, color);
  }
}
function water() {
  for (let z = -90; z <= 90; z += 6) {
    cyl(0, 5, z, 1, 6.05, rust, Math.PI / 2);
    cyl(0, 5, z, 1.25, 0.22, iron, Math.PI / 2);
    cyl(0, 2.4, z, 0.32, 4.8, iron);
    if (z % 60 === 0) {
      for (const a of [-2, 2])
        for (const b of [-2, 2]) {
          part(3 + a, 5, z + b, 0.35, 10, 0.35, iron);
          part(3, 5, z + b, 0.17, 10.65, 0.18, rust, 0, 0, a * 0.19);
        }
      cyl(3, 12, z, 6, 5, 0x975035);
      for (let j = 0; j < 9; j++) cyl(3, 9.6 + j * 0.6, z, 6.12, 0.11, iron);
      part(3, 15, z, 6.6, 1.3, 6.6, teal, 0, 0, 0, 2);
      cyl(0, 7.6, z, 0.84, 5.3, rust);
      sign("WATER", 3, 12, z + 3.05, 4, 1);
    }
  }
}
function porch() {
  if (r() < 0.52) {
    for (const t of [-1, 1]) cyl(t * 2, 1.13, 4.22, 0.055, 2.3, iron);
    for (let j = -2; j <= 2; j++) {
      const x = j * 0.8,
        y = 2.04 + 0.046 * j * j,
        c = pick([white, teal, gold, 0xbf4535, 0x5373ad]);
      part(x, y, 4.22, 0.83, 0.026, 0.026, black, 0, 0, j * 0.115);
      const shirt = r() < 0.6;
      part(
        x,
        y - 0.37,
        4.24,
        0.51,
        shirt ? 0.72 : 0.88,
        0.05,
        c,
        0.08,
        0,
        j * 0.07,
      );
      for (const t of [-1, 1]) {
        if (shirt)
          part(
            x + t * 0.31,
            y - 0.14,
            4.24,
            0.22,
            0.31,
            0.06,
            c,
            0,
            0,
            t * 0.47,
          );
        part(x + t * 0.18, y, 4.24, 0.045, 0.13, 0.07, 0xaf8655);
      }
    }
  }
  if (r() < 0.48) {
    const c = pick(paint);
    part(0.65, 0.46, 3.33, 1.94, 0.35, 0.85, c);
    part(0.65, 0.81, 2.94, 2, 0.86, 0.21, c);
    for (const t of [-1, 1]) {
      part(0.65 + t * 0.92, 0.61, 3.33, 0.21, 0.61, 0.91, c);
      part(0.65 + t * 0.76, 0.22, 3.33, 0.12, 0.35, 0.64, iron);
    }
    cyl(-0.96, 0.39, 3.46, 0.11, 0.74, iron);
    cyl(-0.96, 0.8, 3.46, 0.81, 0.09, 0xa37045);
  }
  if (r() < 0.72) {
    cyl(-1.91, 0.32, 3.63, 0.55, 0.5, rust);
    cyl(-1.91, 0.56, 3.63, 0.64, 0.11, 0xba6741);
    for (let j = 0; j < 7; j++)
      part(
        -1.91,
        0.79,
        3.63,
        0.14,
        0.62 + r() * 0.45,
        0.11,
        pick([0x668343, 0x34724a, 0x9ca94c]),
        r() - 0.5,
        j,
        r() * 1.9 - 0.95,
        2,
      );
  }
}
function scrub() {
  for (let j = 0; j < 2400; j++) {
    const x = r() * 280 - 152,
      z = r() * 310 - 155,
      c = pick([0xa8974e, 0x908344, 0xd2ae59, 0x817b3d]);
    for (let i = 0; i < 6; i++)
      part(
        x + r() * 0.66,
        0.19,
        z + r() * 0.53,
        0.06,
        0.35 + r() * 0.68,
        0.055,
        c,
        r() - 0.5,
        i,
        r() * 1.55 - 0.78,
      );
  }
}
function junk() {
  const plastic = [0x2887c4, 0xf0b429, 0xc63325, 0x389566, white];
  for (let i = 0; i < 260; i++) {
    const x = 10 + r() * 116,
      z = r() * 304 - 152;

    for (let j = 0; j < 22; j++) {
      const a = x + r() * 6 - 3,
        b = z + r() * 6 - 3;
      switch (j % 6) {
        case 0:
          part(a, 0.4, b, 1, 0.8, 0.76, pick(plastic), 0, r(), 0);
          part(a, 0.82, b, 0.93, 0.12, 0.7, iron);
          break;
        case 1:
          cyl(a, 0.68, b, 1, 1.36, pick(metal));
          for (const h of [0.25, 1.1]) cyl(a, h, b, 1.06, 0.08, iron);
          break;
        case 2:
          part(a, 0.22, b, 1.18, 1.18, 1.5, black, Math.PI / 2, 0, 0, 5);
          break;
        case 3:
          part(
            a,
            0.36,
            b,
            1,
            0.84,
            0.92,
            pick([black, white, iron]),
            r(),
            r(),
            0,
            3,
          );
          break;
        case 4:
          cyl(a, 0.19, b, 0.32, 0.77, pick(plastic), 1.56);
          cyl(a, 0.19, b + 0.43, 0.14, 0.17, white, 1.56);
          break;
        default:
          part(a, 0.25, b, 0.41, 0.42, 3, rust, 0, r(), 0.12);
      }
    }
  }
  for (const z of [-100, -60, 0, 60, 100]) {
    group(68, 1, z, r() * 3, () => plane(r() < 0.5));
    group(105, 1, z, r() * 3, z === 0 ? rocket : ship, 1.3 * (z === 0));
  }
}
function generate(n) {
  s = n;
  seed.textContent = n;
  location.hash = n;
  world.children.forEach((o) => o.dispose?.());
  world.clear();
  renderer.shadowMap.needsUpdate = true;
  base = new T.Matrix4();
  batches = shapes.map(() => []);

  for (let i = 0; i < 240; i++) {
    let a = r() * 6.28,
      d = 258 + r() * 55;
    part(
      Math.cos(a) * d,
      0,
      Math.sin(a) * d,
      25 + r() * 50,
      20 + r() * 84,
      42,
      0x99634a,
      r(),
      r(),
      r(),
      3,
    );
  }
  for (let i = 0; i < 4500; i++) {
    let x = r() * 170 - 85,
      z = r() * 160 - 80,
      w = r() ** 4 * 2 + 0.08;
    part(
      x,
      0,
      z,
      w,
      Math.abs(x) < 6 ? 0.025 : w * 0.33,
      w * 0.68,
      pick([0xbd8558, 0xaf7950, 0xe0af79]),
      0,
      r(),
      0,
      3,
    );
  }
  scrub();
  city();

  junk();
  group(30, 0, 0, 0, water);
  for (let i = 0; i < 205; i++) {
    let x = pick([9, 35, 55, 85, 115]) + r() * 6,
      z = r() * 284 - 142;

    if (pads.some(([a, b]) => Math.hypot(x - a, z - b) < 16)) continue;
    for (let j = 0; j < 75; j++)
      part(
        x + r() * 3,
        r() ** 3 * 3,
        z + r() * 8 - 4,
        r() * 3,
        0.2 + r(),
        r() * 2,
        pick(metal),
        r() * 3,
        r() * 3,
        r(),
        j % 4 === 0 ? 1 : 0,
      );
  }
  group(20, 1, 26, -0.64, () => plane(false), 0.07);
  group(20, 0.8, -19, 0.5, () => plane(true));
  group(21, 1, -34, -0.5, ship, 0.14);
  group(43, 1, 6, 0.35, rocket, 1.21);
  group(43, 1, 32, -0.4, () => plane(true));
  group(44, 1, -24, 1, () => plane(false));
  group(18, 2, 38, 1, rocket, 1.63);
  for (let i = 0; i < 7; i++) {
    let z = 35 - i * 13;
    cyl(-6, 5, z, 0.18, 10, iron);
    part(-6, 9.5, z, 2, 0.15, 0.15, iron);
    if (i < 6)
      for (let j = 0; j < 10; j++)
        part(
          -6,
          9.5 - Math.sin((j + 0.5) * 0.314) * 1.4,
          z - (j + 0.5) * 1.3,
          0.06,
          0.06,
          1.4,
          black,
          -0.33 * Math.cos((j + 0.5) * 0.314),
        );
  }
  batches.forEach((items, k) => {
    const chunks = new Map();
    for (const item of items) {
      const e = item[0].elements,
        key = Math.floor(e[12] / 40) + "," + Math.floor(e[14] / 40);
      if (!chunks.has(key)) chunks.set(key, []);
      chunks.get(key).push(item);
    }
    for (const items of chunks.values()) {
      let mesh = new T.InstancedMesh(shapes[k], mat, items.length);
      items.forEach(([m, c], i) => {
        mesh.setMatrixAt(i, m);
        mesh.setColorAt(i, c);
      });
      mesh.castShadow = mesh.receiveShadow = true;
      if (k === 6) {
        mesh.computeBoundingSphere();
        mesh.userData.roof = mesh.boundingSphere.center.clone();
      }
      world.add(mesh);
    }
  });
}
function view(x, y, z, a, b) {
  camera.position.set(x, y, z);
  controls.target.set(a, 2, b);
  controls.update();
}
home.onclick = () => view(1, 4.7, 37, -2, 3);
town.onclick = () => view(12, 25, 39, -45, 0);
yard.onclick = () => view(-2, 10, 31, 17, 3);
next.onclick = () => generate(Math.floor(Math.random() * 90000) + 10000);
generate(+location.hash.slice(1) || 47291);
const entry = new URLSearchParams(location.search).get("view");
if (entry === "water") view(17, 14, 23, 33, 0);
else (entry === "town" ? town : entry === "yard" ? yard : home).onclick();
onresize = () => {
  renderer.setSize(innerWidth, innerHeight);
  renderer.setPixelRatio(lite ? 0.65 : Math.min(devicePixelRatio, 1.25));
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
};
onresize();
let keys = {};
onkeydown = (e) => (keys[e.code] = 1);
onkeyup = (e) => (keys[e.code] = 0);
onblur = () => (keys = {});
const animate = machinery(scene);
renderer.setAnimationLoop((time) => {
  sky.position.copy(camera.position);
  animate(time / 1000);
  let v = new T.Vector3(
    (keys.KeyD || 0) - (keys.KeyA || 0),
    0,
    (keys.KeyS || 0) - (keys.KeyW || 0),
  )
    .applyAxisAngle(new T.Vector3(0, 1, 0), controls.getAzimuthalAngle())
    .multiplyScalar(0.28);
  camera.position.add(v);
  controls.target.add(v);
  controls.update();
  for (const mesh of world.children) {
    const center = mesh.userData.roof;
    if (center)
      mesh.geometry =
        center.distanceTo(camera.position) < (lite ? 26 : 72)
          ? shapes[6]
          : distantSheet;
  }
  renderer.render(scene, camera);
});
