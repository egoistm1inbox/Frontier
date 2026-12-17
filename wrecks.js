import * as T from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { worldSeed } from "./world-seed.js";
import "@fontsource/barlow-condensed/700.css";
const seed = worldSeed(1624);
let state = seed;
const r = () =>
    (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296,
  pick = (a) => a[Math.floor(r() * a.length)],
  V = T.Vector3,
  pi = Math.PI;
const scene = new T.Scene(),
  camera = new T.PerspectiveCamera(52, 1, 0.22, 960),
  renderer = new T.WebGLRenderer({ antialias: true });
document.body.append(renderer.domElement);
renderer.toneMapping = T.ACESFilmicToneMapping;
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.maxPolarAngle = 1.56;
controls.maxDistance = 340;
controls.minDistance = 2;
const sun = new T.DirectionalLight(),
  sky = new T.HemisphereLight();
scene.add(sun, sky);
sun.position.set(-114, 128, -62);
sun.castShadow = true;
Object.assign(sun.shadow.camera, {
  left: -100,
  right: 100,
  top: 100,
  bottom: -100,
  far: 390,
});
sun.shadow.camera.updateProjectionMatrix();
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.normalBias = 0.036;
renderer.shadowMap.enabled = true;
renderer.shadowMap.autoUpdate = false;
renderer.shadowMap.type = T.PCFSoftShadowMap;
const wood = 0x633821,
  oak = 0x976340,
  coal = 0x241e1c,
  brass = 0xb48143,
  rust = 0x943a22,
  iron = 0x3a4344,
  bone = 0xddd1ae,
  glass = 0x182d33;
const shapes = [
  new T.BoxGeometry(),
  new T.CylinderGeometry(0.44, 0.5, 1, 12),
  new T.DodecahedronGeometry(0.5),
  new T.TorusGeometry(0.425, 0.075, 6, 20),
  new T.ConeGeometry(0.5, 1, 6),
  new T.SphereGeometry(0.5, 12, 6),
];
const mat = new T.MeshStandardMaterial({
  vertexColors: true,
  side: T.DoubleSide,
  roughness: 0.87,
});
// Geometry-space grain and salt weathering, independent of UV layout.
mat.onBeforeCompile = (s) => {
  s.vertexShader =
    "varying vec3 wp;\n" +
    s.vertexShader.replace(
      "#include <project_vertex>",
      `vec4 coord=vec4(transformed,1.);
#ifdef USE_INSTANCING
coord=instanceMatrix*coord;
#endif
wp=(modelMatrix*coord).xyz;
#include <project_vertex>`,
    );
  s.fragmentShader =
    `varying vec3 wp;
float hash(vec3 p){p=fract(p*.1031);p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);}
float noise3(vec3 p){vec3 i=floor(p),u=fract(p);u=u*u*(3.-2.*u);vec3 a=vec3(1,0,0),b=a.yxz,c=a.yzx;return mix(mix(mix(hash(i),hash(i+a),u.x),mix(hash(i+b),hash(i+a+b),u.x),u.y),mix(mix(hash(i+c),hash(i+a+c),u.x),mix(hash(i+b+c),hash(i+a+b+c),u.x),u.y),u.z);}
` +
    s.fragmentShader.replace(
      "#include <color_fragment>",
      `#include <color_fragment>
float patina=noise3(wp*vec3(2.,.4,2.))*.58+noise3(wp*6.)*.28+noise3(wp*29.)*.14;
diffuseColor.rgb*=.57+.75*patina;diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.12,.045,.016),smoothstep(.65,.79,patina)*.66);`,
    );
};
let batches, patches, root;
function begin(x, y, z, yaw, heel = 0, pitch = 0, scale = 1) {
  root = new T.Group();
  root.position.set(x, y, z);
  root.rotation.set(pitch, yaw, heel, "YXZ");
  root.scale.setScalar(scale);
  batches = shapes.map(() => []);
  patches = [];
  scene.add(root);
}
function put(k, m, c) {
  batches[k].push([m, new T.Color(c).multiplyScalar(0.73 + r() * 0.45)]);
}
function part(x, y, z, w, h, d, c, k = 0, a = 0, b = 0, f = 0) {
  put(
    k,
    new T.Matrix4()
      .makeRotationFromEuler(new T.Euler(a, b, f))
      .scale(new V(w, h, d))
      .setPosition(x, y, z),
    c,
  );
}
function beam(a, b, w, c, k = 0) {
  const p = new V(...a),
    v = new V(...b).sub(p);
  put(
    k,
    new T.Matrix4().compose(
      p.addScaledVector(v, 0.5),
      new T.Quaternion().setFromUnitVectors(
        new V(0, 1, 0),
        v.clone().normalize(),
      ),
      new V(w, v.length(), w),
    ),
    c,
  );
}
function line(a, b, sag, w = 0.042) {
  let p = a;
  for (let j = 1; j <= 12; j++) {
    const t = j / 12,
      q = a.map(
        (v, i) => v + (b[i] - v) * t - (i === 1 ? 4 * t * (1 - t) * sag : 0),
      );
    beam(p, q, w, coal);
    p = q;
  }
}
function patch(fn, n, m, c) {
  const xyz = [],
    rgb = [],
    idx = [];
  for (let j = 0; j <= m; j++)
    for (let i = 0; i <= n; i++) {
      const k = xyz.length / 3;
      xyz.push(...fn(i / n, j / m));
      rgb.push(...new T.Color(c).toArray());
      if (i * j) idx.push(k - n - 2, k - n - 1, k, k - n - 2, k, k - 1);
    }
  const g = new T.BufferGeometry();
  g.setIndex(idx);
  g.setAttribute("position", new T.Float32BufferAttribute(xyz, 3));
  g.setAttribute("color", new T.Float32BufferAttribute(rgb, 3));
  g.computeVertexNormals();
  patches.push(g);
}
function end() {
  batches.forEach((list, k) => {
    if (!list.length) return;
    const geo = shapes[k];
    if (!geo.hasAttribute("color"))
      geo.setAttribute(
        "color",
        new T.Float32BufferAttribute(
          new Float32Array(geo.attributes.position.count * 3).fill(1),
          3,
        ),
      );
    const mesh = new T.InstancedMesh(geo, mat, list.length);
    list.forEach(([m, c], j) => {
      mesh.setMatrixAt(j, m);
      mesh.setColorAt(j, c);
    });
    root.add(mesh);
  });
  if (patches.length) root.add(new T.Mesh(mergeGeometries(patches), mat));
  root.children.forEach((o) => (o.castShadow = o.receiveShadow = true));
}
function hull(old, cut) {
  const L = old ? 25 : 57,
    W = old ? 6.6 : 10,
    H = old ? 9 : 15;
  function point(u, v, t) {
    const bow = Math.max(0, u),
      stern = Math.max(0, -u),
      angle = v * 1.83;
    const width =
      W *
      Math.pow(Math.max(0.0001, 1 - bow ** (old ? 2 : 4)), 0.74) *
      (1 - stern ** 4 * 0.38);
    return [
      t * width * (old ? Math.sin(angle) : Math.pow(Math.sin(v * 1.59), 0.45)),
      v * H + v * (bow ** 4 * 3 + stern ** 5 * (old ? 4 : 1.2)),
      u * L - (1 - v) * bow ** 5 * 4,
    ];
  }
  const rows = old ? 20 : 10;
  for (const t of [-1, 1]) {
    for (let j = 0; j < rows; j++) {
      const end = cut ? 0.19 + r() * 0.14 : 1;
      // Split each strake at a torn edge, keeping a continuous void through both sides.
      const v = (j + 0.5) / rows;
      const gap = Math.sqrt(Math.max(0, 1 - ((v - 0.59) / 0.36) ** 2));
      const left = -0.1 - gap * (0.23 + r() * 0.09),
        right = -0.1 + gap * (0.2 + r() * 0.08);
      if (gap)
        for (const edge of [left, right]) {
          const tip = point(edge + (edge < -0.1 ? 1 : -1) * r() * 0.06, v, t);
          tip[0] += t * r() * (old ? 0.55 : 1.6);
          patch(
            (a, b) =>
              point(edge, (j + b) / rows, t).map(
                (x, k) => x + a * (tip[k] - x),
              ),
            1,
            1,
            old ? oak : rust,
          );
        }
      for (const [lo, hi] of gap
        ? [
            [-1, left],
            [right, end],
          ]
        : [[-1, end]])
        for (let u = lo; u < hi; u += 0.2) {
          const span = Math.min(0.2, hi - u);
          if (span < 0.001) continue;
          const color = old
            ? pick([wood, oak, wood, 0x70432e])
            : j < 4
              ? rust
              : j === 9
                ? bone
                : pick([iron, 0x345154, 0x475857]);
          patch((a, b) => point(u + a * span, (j + b) / rows, t), 8, 2, color);
        }
    }
    for (let j = 0; j <= (old ? 32 : 42); j++) {
      const u = -1 + (j * (cut ? 1.34 : 2)) / (old ? 32 : 42);
      let last = point(u, 0, t);
      for (let i = 1; i <= 12; i++) {
        const p = point(u, i / 12, t);
        if (Math.abs(u + 0.1) < 0.155 && i >= 4 && i <= 9 + (j % 3)) {
          last = p;
          continue;
        }
        p[0] *= 0.994;
        beam(last, p, old ? 0.25 : 0.42, old ? coal : 0x633e30);
        last = p;
      }
      if (cut && u > 0.18) {
        beam(point(u, 1, t), point(u, 1, -t), 0.4, rust);
        continue;
      }
      const [x, y, z] = point(u, 1, t);
      part(x, y + 0.61, z, 0.105, 1.24, 0.105, old ? wood : iron);
      if (j) {
        const [px, py, pz] = point(
          u - (cut ? 1.34 : 2) / (old ? 32 : 42),
          1,
          t,
        );
        for (const h of [0.57, 1.18])
          beam(
            [px, py + h, pz],
            [x, y + h, z],
            old ? 0.11 : 0.069,
            old ? oak : iron,
          );
      }
      if (Math.abs(u + 0.1) > 0.36 && old && j % 2 === 0 && u < 0.8) {
        const [x, y, z] = point(u, 0.8, t);
        part(x, y, z, 0.26, 0.93, 1.02, coal);
        part(x, y + 0.51, z, 0.44, 0.13, 1.24, oak);
      }
    }
    for (const v of old ? [0.42, 0.68, 0.91, 1] : [0.39, 0.97])
      for (let j = 0; j < (cut ? 38 : 60); j++) {
        const a = point(j / 30 - 1, v, t),
          b = point((j + 1) / 30 - 1, v, t);
        if (v < 0.9 && Math.abs(j / 30 - 0.9) < 0.24) continue;
        beam(a, b, 0.19, old ? (v === 0.91 ? brass : coal) : rust);
      }
  }
  const limit = cut ? 0.21 : 1;
  for (let i = 0; i < 48; i++) {
    const u = i / 48;
    patch(
      (a, b) => point(-1 + (u + a / 48) * (limit + 1), 1, 2 * b - 1),
      2,
      1,
      old ? pick([oak, wood]) : iron,
    );
  }
  patch((a, b) => point(-1, a, 2 * b - 1), 12, 1, old ? wood : rust);
  return point;
}
function galleon() {
  const point = hull(true, false);
  for (const t of [-1, 1]) {
    for (let j = 0; j < 8; j++) {
      const [x, y, z] = point(-0.95 + j * 0.036, 1, t);
      part(x, y + 0.82, z, 0.34, 2, 0.85, wood);
      part(x + t * 0.18, y + 1, z, 0.09, 1, 0.55, glass);
      part(x, y + 1.95, z, 0.57, 0.17, 0.93, brass);
    }
    for (let j = 0; j < 5; j++) {
      part(t * (0.4 + j * 0.72), 11.6, -25.13, 0.56, 1.06, 0.14, glass);
      part(t * (0.4 + j * 0.72), 12.24, -25.16, 0.72, 0.12, 0.2, brass);
    }
    line([0, 16.36, 35], [t * 4, 9, 12], 0.62);
  }
  beam([0, 9, 15], [0, 17, 37], 0.49, wood, 1);
  for (const [z, H, w] of [
    [-16, 26, 6],
    [-2, 37, 11],
    [12, 31, 8],
  ]) {
    const tip = [-1, H, z + 0.8];
    beam([0, 8, z], tip, 0.71, wood, 1);
    for (const t of [-1, 1]) {
      for (let j = 0; j < 4; j++) {
        const foot = [t * 5.3, 10, z - 3 + j * 1.32];
        beam(foot, point(foot[2] / 25, 1, t), 0.17, oak);
        line(
          [t * 5.3, 10, z - 3 + j * 1.32],
          [-0.63, H * 0.77, z + 0.55],
          0,
          0.065,
        );
      }
      for (let j = 0; j < 18; j++) {
        const f = j / 19;
        beam(
          [
            t * 5.3 * (1 - f) - 0.63 * f,
            10 + (H * 0.77 - 10) * f,
            z - 3 + 3.55 * f,
          ],
          [
            t * 5.3 * (1 - f) - 0.63 * f,
            10 + (H * 0.77 - 10) * f,
            z + 0.96 - 0.41 * f,
          ],
          0.043,
          coal,
        );
      }
    }
    part(-0.65, H * 0.77, z + 0.55, 3, 0.3, 3, oak, 1);
    for (let j = 0; j < 3; j++) {
      const y = H - 2 - (j * (H - 13)) / 3,
        span = w * (0.58 + j * 0.21),
        slope = r() * 0.25 - 0.12;
      beam(
        [-(y - 8) / (H - 8), y, z + (0.8 * (y - 8)) / (H - 8)],
        [-1, y, z],
        0.36,
        oak,
      );
      beam(
        [-span - 1, y - span * slope, z],
        [span - 1, y + span * slope, z],
        0.31,
        wood,
        1,
      );
      for (const t of [-1, 1])
        line([t * span - 1, y + t * span * slope, z], tip, 0.42);
      for (let k = 0; k < 18; k++) {
        if (r() < 0.26) continue;
        const len = ((H - 13) / 3) * (0.22 + r() * 0.81);
        patch(
          (a, b) => {
            const f = (k + a) / 9 - 1;
            return [
              f * span - 1 + b * b * 0.86,
              y + f * span * slope - b * (len + 0.26 * Math.sin(a * 7 + k)),
              z + Math.sin(b * pi) * 1.14 + b * 0.29 * Math.sin(f * 27),
            ];
          },
          3,
          6,
          pick([bone, 0xb29c78, 0xc8b38c]),
        );
      }
    }
    line(tip, point((z + 11) / 25, 1, 0), 1.4);
  }
  line([-1, 31, 12], [0, 17, 37], 1);
  line([-1, 37, -2], [-1, 31, 12], 2);
  line([-1, 37, -2], [-1, 26, -16], 1.4);
}
function container(x, y, z, c) {
  part(x, y, z, 3, 3, 9, c);
  for (const t of [-1, 1]) {
    for (let j = -9; j <= 9; j++)
      part(x + t * 1.53, y, z + j * 0.46, 0.076, 2.87, 0.17, c);
    for (const k of [-1, 1])
      part(x + k * 0.71, y, z + t * 4.53, 0.09, 2.9, 0.1, iron);
  }
}
function schooner() {
  hull(true, false);
  for (const z of [-9, 9]) {
    const head = [0, z < 0 ? 34 : 28, z];
    beam([0, 8, z], head, 0.56, oak, 1);
    const peak = [0, head[1] - 3, z - 12];
    beam([0, head[1] - 7, z], peak, 0.32, wood, 1);
    beam([0, 13, z], [0, 13, z - 12], 0.34, wood, 1);
    line(head, peak, 0.35);
    for (const t of [-1, 1])
      for (const dz of [-3, 0, 3]) line(head, [t * 4, 9, z + dz], 0.35, 0.07);
    for (let i = 0; i < 24; i++) {
      const len = i < 5 ? 1 : 0.44 + r() * 0.52;
      patch(
        (a, b) => {
          const f = (i + a) / 24,
            top = head[1] - 7 + 4 * f;
          return [
            1.5 * Math.sin(pi * b * len) * Math.sin(pi * f),
            top - (top - 13) * b * len,
            z - 12 * f,
          ];
        },
        2,
        10,
        i % 2 ? bone : 0xcbb497,
      );
    }
  }
  line([0, 34, -9], [0, 28, 9], 0.65);
  line([0, 28, 9], [0, 12, 25], 0.4);
}
function steamer() {
  hull(false, false);
  for (let i = 0; i < 3; i++) {
    const y = 16.5 + i * 3,
      d = 66 - i * 12,
      w = 15 - i * 2;
    part(0, y, 0, w, 3, d, bone);
    part(0, y + 1.5, 0, w + 2, 0.22, d + 1, oak);
    for (const t of [-1, 1])
      for (let z = -d / 2 + 1; z < d / 2; z += 2) {
        part((t * w) / 2, y, z, 0.15, 1.4, 1.25, glass);
        part(t * (w / 2 + 0.9), y + 2, z, 0.08, 1, 0.08, iron);
        beam(
          [t * (w / 2 + 0.9), y + 2.5, z - 1],
          [t * (w / 2 + 0.9), y + 2.5, z + 1],
          0.085,
          iron,
        );
      }
  }
  for (const z of [-14, 0, 14]) {
    part(0, 29, z, 5, 10, 5, 0xb07638, 1);
    part(0, 34, z, 5.12, 3, 5.12, coal, 1);
    for (const t of [-1, 1])
      for (const k of [-1, 1])
        line([0, 33, z], [6 * t, 24, z + k * 6], 0.18, 0.075);
  }
  for (const z of [-39, 39]) {
    beam([0, 15, z], [0, 36, z], 0.55, oak, 1);
    for (const t of [-1, 1]) line([0, 36, z], [6 * t, 15, z], 0.5, 0.09);
  }
}
function manifold() {
  for (let z = -27; z <= 10; z += 3) {
    part(0, 15.6, z, 16, 1.4, 0.32, iron);
    part(0, 18, z, 3, 4, 0.23, rust);
    part(0, 20, z, 3, 0.2, 3, iron);
  }
  for (const t of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const x = t * (2 + i * 1.6);
      beam([x, 16.8, -27], [x, 16.8, 10], 1.13, i % 2 ? iron : rust, 1);
      for (let z = -26; z < 10; z += 6)
        beam([x, 16.8, z], [x, 16.8, z + 0.18], 1.36, coal, 1);
    }
    for (let z = -24; z < 10; z += 6) {
      part(t * 1.4, 20.6, z, 0.1, 1.3, 0.1, rust);
      beam([t * 1.4, 21.2, z - 3], [t * 1.4, 21.2, z + 3], 0.1, rust);
    }
  }
}
function freighter(cut, tanker) {
  hull(false, cut);
  part(0, 15.3, -38, 15, 1, 13, iron);
  part(0, 16, -49, 6, 2, 6, iron);
  for (let i = 0; i < 5; i++) {
    const y = 16.96 + i * 3.07,
      w = i === 4 ? 20 : 15;
    part(0, y, -38, w, 3.05, 13, bone);
    part(0, y + 1.54, -38, w + 0.94, 0.18, 14, iron);
    for (const t of [-1, 1]) {
      for (let j = -4; j <= 4; j++)
        part((t * w) / 2, y, -38 + j * 1.37, 0.12, 1.19, 0.84, glass);
      for (let j = -5; j <= 5; j++)
        part(
          (j * w) / 12,
          y,
          -38 + t * 6.52,
          w / 14,
          i === 4 ? 1.93 : 1,
          0.18,
          glass,
        );
      if (i < 4) {
        const x = t * 7.85;
        beam([x, y - 1.55, -41], [x, y + 1.54, -35], 0.25, iron);
        beam([x, y - 0.55, -41], [x, y + 2.54, -35], 0.09, rust);
        for (let j = 0; j <= 8; j++) {
          const h = y - 1.55 + (j * 3.09) / 8,
            z = -41 + j * 0.75;
          part(x, h, z, 1, 0.15, 0.8, iron);
          part(x, h + 0.5, z, 0.08, 1, 0.08, rust);
        }
      }
    }
  }
  part(0, 25, -49, 6.4, 17, 6, rust);
  part(0, 33, -49, 6.6, 3.2, 6.21, coal);
  part(0, 35, -37, 0.41, 11, 0.41, iron, 1);
  part(0, 39, -37, 7, 0.42, 0.65, bone);
  if (tanker) {
    manifold();
    return;
  }
  for (let j = 0; j < (cut ? 3 : 7); j++)
    for (let k = -2; k <= 2; k++)
      for (let t = 0; t < 2; t++) {
        if (r() < 0.26) break;
        if (!t) part(k * 3.15, 15, -24 + j * 9.4, 3, 0.3, 9, iron);
        container(
          k * 3.15,
          16.64 + t * 3,
          -24 + j * 9.4,
          pick([rust, 0x285052, 0x705236, 0xb28b45]),
        );
      }
  for (const z of cut ? [6] : [9, 36]) {
    part(0, 21, z, 2, 13, 2, bone, 1);
    for (const t of [-1, 1]) {
      beam([0, 26, z], [t * 11, 32, z + 9], 0.71, rust);
      line([t * 11, 32, z + 9], [0, 29, z], 0.22);
      beam([t * 11, 32, z + 9], [t * 11, 18, z + 9], 0.09, coal);
    }
    part(0, 28, z, 0.7, 4, 0.7, rust, 1);
  }
}
const wet = new T.Group();
scene.add(wet);
function build(ocean) {
  state = seed;
  const start = scene.children.length;
  // Sand banks follow the local keel, with a sheltered drift and a scoured flank.
  const banks = [];
  function bank(x, z, yaw, length, width, height) {
    banks.push({
      x,
      z,
      c: Math.cos(yaw),
      s: Math.sin(yaw),
      length,
      width,
      height,
    });
  }
  function bed(x, z) {
    let h =
      0.78 * Math.sin(x * 0.13 + z * 0.092 + Math.sin(x * 0.09)) +
      0.32 * Math.sin(z * 0.31 + x * 0.09) +
      0.075 * Math.sin(z * 2.5 + x * 0.46);
    for (const b of banks) {
      const dx = x - b.x,
        dz = z - b.z,
        u = (dx * b.s + dz * b.c) / b.length;
      if (Math.abs(u) > 1.65) continue;
      const side = (dx * b.c - dz * b.s) / b.width;
      const ridge = side + 0.82 + 0.19 * Math.sin(6 * u);
      h +=
        (ocean ? 0.48 : 1) *
        b.height *
        Math.exp(-(u ** 4) / 1.4) *
        (Math.exp(-ridge * ridge * 0.56) *
          (0.73 + 0.26 * Math.sin(4 * u + 0.5)) +
          0.78 * Math.exp(-((u - 0.81) ** 2) * 9 - side * side * 0.42));
    }
    return h;
  }
  for (const [x, z, yaw, heel, pitch, s] of [
    [0, 0, 0.53, -0.22, 0.046, 1],
    [-67, -48, -0.77, 0.57, -0.11, 0.89],
    [94, 86, 2, 0.83, 0.06, 0.77],
  ]) {
    begin(x, ocean ? -2 : -4, z, yaw, heel + (ocean ? 0.17 : 0), pitch, s);
    bank(x, z, yaw, 25 * s, 7 * s, x === 0 ? 4 : 6);
    if (x < 0) schooner();
    else galleon();
    end();
  }
  for (const [x, z, yaw, heel, cut] of [
    [76, -55, -0.16, 0.31, false],
    [-57, 36, 1.27, -0.43, true],
    [6, -117, 1.58, -0.24, false],
  ]) {
    begin(x, ocean ? -5 : -6.8, z, yaw, heel, cut ? 0.12 : -0.04);
    bank(x, z, yaw, cut ? 35 : 57, 12, cut ? 9 : 6);
    if (z === -117) steamer();
    else freighter(cut, cut);
    end();
  }
  begin(0, 0, 0, 0);
  for (let i = 0; i < 2500; i++) {
    const x = r() * 260 - 130,
      z = r() * 260 - 130,
      size = r() ** 4 * 2 + 0.09;
    part(
      x,
      bed(x, z) - 0.06,
      z,
      size,
      size * 0.71,
      size * 0.82,
      pick([0x977155, 0x59493e, 0xa89677]),
      2,
      r(),
      r(),
      r(),
    );
  }
  for (let i = 0; i < 72; i++) {
    const a = r() * pi * 2;
    part(
      160 * Math.cos(a),
      0,
      160 * Math.sin(a),
      32 + r() * 52,
      20 + r() * 58,
      43,
      0x725648,
      2,
      r(),
      r(),
      r(),
    );
  }
  for (let i = 0; i < 130; i++) {
    const x = r() * 90 - 45,
      z = r() * 90 - 45;
    const half = 0.5 + r() * 3,
      angle = r() * pi,
      dx = half * Math.sin(angle),
      dz = half * Math.cos(angle);
    beam(
      [x - dx, bed(x - dx, z - dz) - 0.04, z - dz],
      [x + dx, bed(x + dx, z + dz) - 0.04, z + dz],
      0.36,
      wood,
    );
  }
  if (ocean)
    for (let i = 0; i < 840; i++) {
      const x = r() * 160 - 80,
        z = r() * 170 - 85;
      for (let k = 0; k < 7; k++)
        part(
          x + r(),
          bed(x, z) + 0.32,
          z + r(),
          0.18,
          1 + r() * 3,
          0.09,
          pick([0x1d7862, 0x6b904a]),
          4,
          r() - 0.5,
          r(),
          r() - 0.5,
        );
      if (i % 3 === 0) {
        const c = pick([0xdc6352, 0xe5933d, 0x96374c]);
        for (let j = 0; j < 7; j++) {
          const u = x + r() * 2,
            h = bed(x, z) + 1 + r() * 1.5;
          beam([x, bed(x, z), z], [u, h, z + 0.45], 0.14, c, 1);
          beam([u, h, z + 0.45], [u + 0.4, h + 0.55, z + 0.54], 0.09, c, 1);
        }
      }
    }
  end();
  const sand = new T.PlaneGeometry(440, 440, 480, 480).rotateX(-pi / 2),
    p = sand.attributes.position,
    col = [];
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      z = p.getZ(i),
      h = bed(x, z);
    p.setY(i, h);
    col.push(
      ...new T.Color(ocean ? 0x839a88 : 0xe2ae72)
        .multiplyScalar(0.83 + r() * 0.19 + h * 0.025)
        .toArray(),
    );
  }
  sand.setAttribute("color", new T.Float32BufferAttribute(col, 3));
  sand.computeVertexNormals();
  const terrain = new T.Mesh(
    sand,
    new T.MeshStandardMaterial({ vertexColors: true }),
  );
  terrain.receiveShadow = true;
  scene.add(terrain);
  return scene.children.slice(start);
}
const worlds = [build(false), build(true)];
const particles = [];
for (let i = 0; i < 3300; i++)
  particles.push(r() * 180 - 90, r() * 52, r() * 180 - 90);
const motes = new T.Points(
  new T.BufferGeometry().setAttribute(
    "position",
    new T.Float32BufferAttribute(particles, 3),
  ),
  new T.PointsMaterial({
    size: 0.078,
    transparent: true,
    opacity: 0.49,
    color: 0xbfffff,
  }),
);
wet.add(motes);
const water = new T.Mesh(
  new T.PlaneGeometry(500, 500),
  new T.ShaderMaterial({
    side: T.DoubleSide,
    uniforms: { time: { value: 0 } },
    vertexShader: `varying vec2 p;void main(){p=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec2 p;uniform float time;void main(){float w=sin(p.x*.62+time+sin(p.y))*.16+sin(p.y*1.6+sin(p.x)+time)*.1;gl_FragColor=vec4(mix(vec3(.014,.15,.21),vec3(.31,.93,.97),(.58+w)*exp(-length(p)*.013)),1.);}`,
  }),
);
water.rotation.x = pi / 2;
water.position.y = 49;
wet.add(water);
const views = [
  [49, 15, 17, 0, 13, 0],
  [139, 18, -17, 76, 8, -51],
  [23, 4, -11, 1, 2, -3],
  [-32, 12, -25, -67, 9, -48],
  [-65, 18, -8, -66, 7, 34],
  [29, 19, -48, 6, 10, -117],
  [119, 128, 140, 0, 0, -12],
];
let ocean = false,
  selected = 0,
  dirty = true;
const buttons = [...document.querySelectorAll("footer button")],
  modes = [...document.querySelectorAll("nav button")];
function view(i) {
  selected = i;
  camera.position.fromArray(views[i]);
  controls.target.fromArray(views[i], 3);
  buttons.forEach((o, j) => o.classList.toggle("on", i === j));
  controls.update();
  dirty = true;
}
function switchWorld(i) {
  ocean = !!i;
  wet.visible = ocean;
  worlds.forEach((list, j) => list.forEach((o) => (o.visible = i === j)));
  modes.forEach((o, j) => o.classList.toggle("on", i === j));
  const haze = ocean ? 0x09526a : 0xffdeb2;
  scene.fog = new T.FogExp2(haze, ocean ? 0.014 : 0.006);
  scene.background = new T.Color(haze);
  sky.color.set(ocean ? 0x7fefff : 0xcce3ff);
  sky.groundColor.set(ocean ? 0x126886 : 0xca845b);
  sky.intensity = ocean ? 1.8 : 1.22;
  sun.color.set(ocean ? 0x73faff : 0xffd2a2);
  sun.intensity = ocean ? 3.6 : 3.15;
  document.body.style.setProperty("--accent", ocean ? "#77f4e6" : "#ffc06f");
  document.querySelector("#location").textContent = ocean
    ? "02 / SUBMERGED · 49 M"
    : "01 / STRANDED · DRY BASIN";
  renderer.shadowMap.needsUpdate = true;
  view(selected);
}
buttons.forEach((o, j) => (o.onclick = () => view(j)));
modes.forEach((o, j) => (o.onclick = () => switchWorld(j)));
switchWorld(0);
controls.addEventListener("change", () => (dirty = true));
const keys = new Set();
onkeydown = (e) => keys.add(e.code);
onkeyup = (e) => keys.delete(e.code);
onblur = () => keys.clear();
onresize = () => {
  renderer.setSize(innerWidth, innerHeight);
  renderer.setPixelRatio(Math.min(1.5, devicePixelRatio));
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  dirty = true;
};
onresize();
let last = 0;
renderer.setAnimationLoop((t) => {
  const dt = Math.min(0.07, (t - last) * 0.001);
  last = t;
  const delta = new V(
    keys.has("KeyD") - keys.has("KeyA"),
    0,
    keys.has("KeyS") - keys.has("KeyW"),
  )
    .applyAxisAngle(new V(0, 1, 0), controls.getAzimuthalAngle())
    .multiplyScalar(dt * 19);
  controls.target.add(delta);
  camera.position.add(delta);
  controls.update();
  if (ocean) {
    camera.position.y = Math.min(46, camera.position.y);
    water.material.uniforms.time.value = t * 0.0006;
    motes.position.y = 2 * Math.sin(t * 0.0005);
  }
  scene.fog.density =
    (ocean ? 0.014 : 0.006) *
    Math.min(1, 70 / camera.position.distanceTo(controls.target));
  if (dirty || ocean) {
    renderer.render(scene, camera);
    dirty = false;
  }
});
