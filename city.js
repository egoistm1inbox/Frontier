import {worldSeed} from "./world-seed.js";
import * as T from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import "@fontsource/barlow-condensed/700.css";
const scene = new T.Scene(),
  camera = new T.PerspectiveCamera(56, 1, 0.12, 500),
  renderer = new T.WebGLRenderer({ antialias: true });
document.body.append(renderer.domElement);
const gl=renderer.getContext(),ext=gl.getExtension("WEBGL_debug_renderer_info"),lite=!ext||/swiftshader|llvmpipe/i.test(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL));
const controls = new OrbitControls(camera, renderer.domElement);
controls.maxPolarAngle = 1.55;
controls.maxDistance = 170;
controls.enableDamping = true;
scene.background = new T.Color(0xc5d1da);
scene.fog = new T.FogExp2(0xabbcca, 0.018);
scene.add(new T.HemisphereLight(0xe5f2ff, 0x85818b, 1.75));
const light = new T.DirectionalLight(0xffefd7, 2.35);
light.position.set(-25, 72, -48);
scene.add(light);
light.castShadow = true;
Object.assign(light.shadow.camera, {
  left: -55,
  right: 55,
  top: 55,
  bottom: -55,
  far: 180,
});
light.shadow.camera.updateProjectionMatrix();
light.shadow.mapSize.set(2048, 2048);
light.shadow.normalBias = 0.035;
renderer.shadowMap.enabled = !lite;
renderer.shadowMap.autoUpdate = false;
renderer.shadowMap.needsUpdate = true;
renderer.shadowMap.type = T.PCFSoftShadowMap;
let seed = worldSeed(142);
const r = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296,
  pick = (a) => a[Math.floor(r() * a.length)],
  V = T.Vector3,
  pi = Math.PI;
const dark = 0x151c22,
  steel = 0x39454b,
  wall = 0x737676,
  amber = 0xe79836,
  army = 0x44514c,
  red = 0x9d3624,
  glass = 0x1f303a;
const shapes = [
  new T.BoxGeometry(),
  new T.CylinderGeometry(0.5, 0.5, 1, 12),
  new RoundedBoxGeometry(1, 1, 1, 1, 0.13),
  new T.DodecahedronGeometry(0.5),
  new T.ConeGeometry(0.5, 1, 10),
  new T.BoxGeometry(),
];
const batches = shapes.map(() => []);
let frame = new T.Matrix4();
function group(x, y, z, angle, fn) {
  const old = frame;
  frame = frame
    .clone()
    .multiply(new T.Matrix4().makeRotationY(angle).setPosition(x, y, z));
  fn();
  frame = old;
}
function part(x, y, z, w, h, d, c, k = 0, a = 0, b = 0, f = 0) {
  const m = new T.Matrix4()
    .makeRotationFromEuler(new T.Euler(a, b, f))
    .scale(new V(w, h, d))
    .setPosition(x, y, z);
  batches[k].push([
    m.premultiply(frame),
    new T.Color(c).multiplyScalar(0.74 + r() * 0.42),
  ]);
}
function beam(a, b, width, c = steel) {
  const u = new V(...a),
    v = new V(...b),
    delta = v.clone().sub(u);
  const m = new T.Matrix4().compose(
    u.lerp(v, 0.5),
    new T.Quaternion().setFromUnitVectors(
      new V(0, 1, 0),
      delta.clone().normalize(),
    ),
    new V(width, delta.length(), width),
  );
  batches[0].push([m.premultiply(frame), new T.Color(c)]);
}
function wire(a, b, sag) {
  let p = a;
  for (let j = 1; j <= 18; j++) {
    const t = j / 18,
      q = a.map(
        (v, k) => v + (b[k] - v) * t - (k === 1 ? 4 * t * (1 - t) * sag : 0),
      );
    beam(p, q, 0.042, dark);
    p = q;
  }
}
function map(size, paint) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  paint(canvas.getContext("2d"), size);
  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  return tex;
}
function label(text, x, y, z, w, h) {
  const tex = map(512, (g) => {
    g.fillStyle = "#d99b44";
    g.fillRect(0, 0, 512, 512);
    g.strokeStyle = g.fillStyle = "#151b1b";
    g.lineWidth = 9;
    g.strokeRect(7, 16, 498, 480);
    g.scale(1, 5);
    g.textAlign = "center";
    g.font = "900 65px sans-serif";
    g.fillText(text, 256, 74, 465);
  });
  const mesh = new T.Mesh(
    new T.PlaneGeometry(w, h),
    new T.MeshBasicMaterial({ map: tex }),
  );
  mesh.position.set(x, y, z);
  mesh.applyMatrix4(frame);
  scene.add(mesh);
}
// Fractured wet asphalt, with branching seams and aggregate.
const asphalt = map(1024, (g, n) => {
  g.fillStyle = "#353d43";
  g.fillRect(0, 0, n, n);
  for (let i = 0; i < 78000; i++) {
    g.fillStyle = r() < 0.5 ? "#0b12153a" : "#acbec323";
    g.fillRect(r() * n, r() * n, r() * 4, r() * 3);
  }
  for (let i = 0; i < 55; i++) {
    let x = r() * n,
      y = r() * n;
    g.beginPath();
    g.moveTo(x, y);
    for (let j = 0; j < 18; j++)
      g.lineTo((x += r() * 26 - 9), (y += r() * 30 - 12));
    g.strokeStyle = "#10171e";
    g.lineWidth = r() * 3;
    g.stroke();
  }
});
asphalt.wrapS = asphalt.wrapT = T.RepeatWrapping;
asphalt.repeat.set(16, 16);
const road = new T.Mesh(
  new T.PlaneGeometry(240, 240),
  new T.MeshStandardMaterial({
    map: asphalt,
    bumpMap: asphalt,
    bumpScale: 0.11,
    roughness: 0.32,
  }),
);
road.rotation.x = -pi / 2;
road.receiveShadow = true;
scene.add(road);
for (let i = -20; i < 20; i++) {
  for (const t of [-1, 1]) {
    part(t * 0.14, 0.012, i * 5, 0.09, 0.012, 4.95, 0x907747);
    part(t * 5, 0.014, i * 5, 0.15, 0.01, 2, 0x959388);
  }
}
function tower() {
  const floors = 7 + Math.floor(r() * 16),
    height = floors * 3.4,
    w = 15 + r() * 4,
    ruin = Math.floor(r() * floors);
  part(
    0,
    height / 2,
    -8,
    w,
    height,
    15,
    pick([wall, 0x625e59, 0x48535a, 0x8a8378]),
  );
  for (let i = 0; i < floors; i++) {
    const y = 1.7 + i * 3.4;
    part(0, y - 1.55, -0.1, w + 0.46, 0.28, 1.55, wall);
    part(0, y, -0.46, w, 2.96, 0.17, dark);
    for (let j = -3; j <= 3; j++) {
      const x = (j * w) / 7;
      if (Math.abs(i - ruin) < 2 && j < 0 && r() < 0.74) {
        part(x, y - 1, -0.02, 1.8, 0.5, 1, wall, 3, r(), 0, r());
        continue;
      }
      part(
        x,
        y,
        -0.13,
        w / 7 - 0.18,
        2.85,
        0.42,
        pick([glass, steel, 0x273036, 0x495358]),
      );
      part(x, y - 0.98, 0.16, w / 7 - 0.15, 0.86, 0.42, wall);
      part(x, y + 0.47, 0.13, 0.07, 1.96, 0.14, dark);
      if (r() < 0.08) part(x, y, 0.33, 1.3, 2.4, 0.12, 0x55483e, 0, 0, 0, 0.16);
    }
  }
  for (let j = 0; j <= 7; j++)
    part((j / 7 - 0.5) * w, height / 2, 0.16, 0.22, height, 0.72, wall);
  for (let j = 0; j < 9; j++)
    part(r() * w - w / 2, height, -r() * 12, 0.09, r() * 7, 0.09, dark);
  for (const t of [-1, 1]) {
    part(t * w * 0.43, 6, 0.72, 0.29, 12, 0.29, steel, 1);
    part(t * w * 0.35, 2, 0.63, 3, 4, 0.44, dark);
  }
}
for (const t of [-1, 1])
  for (let j = -4; j <= 4; j++) {
    const z = j * 22;
    group(t * (14 + r() * 3), 0, z, (-t * pi) / 2, tower);
    part(t * 14, 0.14, z, 5, 0.28, 21.85, wall);
    for (let k = 0; k < 4; k++)
      part(t * (33 + r() * 35), 15, z + r() * 16, 12, 45 + r() * 88, 14, steel);
  }
for (let i = 0; i < 25; i++)
  part(r() * 110 - 55, 20, -95 - r() * 20, 14, 45 + r() * 96, 14, steel);
function bridge(z, y) {
  part(0, y, z, 38, 1.1, 7, wall);
  for (const t of [-1, 1]) {
    part(t * 10, y / 2, z, 1.6, y, 5, wall);
    part(t * 10, y - 1, z, 3.2, 1.5, 6, steel);
    for (let j = 0; j < 4; j++)
      part(0, y + 0.5 + j * 0.36, z + t * 3.4, 36, 0.08, 0.1, steel);
    for (let j = -9; j <= 9; j++)
      part(j * 2, y + 1, z + t * 3.4, 0.09, 1.32, 0.12, steel);
    part(0, y - 0.65, z + t * 2.9, 37, 0.5, 0.45, dark);
  }
}
bridge(-10, 11);
bridge(-53, 23);
for (let i = 0; i < 6; i++)
  wire([-15, 14 + i * 0.55, -5], [15, 16 + i, -12], 3 + r() * 6);
function car() {
  const c = pick([army, red, steel, 0x959083]);
  part(0, 0.73, 0, 2.1, 0.88, 4.7, c, 2);
  part(0, 1.27, -0.25, 1.85, 0.86, 2.86, dark, 2);
  part(0, 1.72, -0.25, 1.81, 0.12, 2.4, c, 2);
  part(0, 0.6, 2.38, 2, 0.25, 0.18, steel);
  for (const t of [-1, 1]) {
    part(t * 0.71, 1, 2.36, 0.51, 0.24, 0.08, 0xa9a79b);
    for (const z of [-1.5, 1.5]) {
      part(t, 0.43, z, 0.87, 0.33, 0.87, dark, 1, 0, 0, pi / 2);
      part(t * 1.18, 0.43, z, 0.5, 0.07, 0.5, steel, 1, 0, 0, pi / 2);
    }
    part(t * 0.94, 1.38, -0.4, 0.07, 0.68, 0.13, c);
  }
}
for (const t of [-1, 1])
  for (let i = 0; i < 9; i++)
    group(t * (7 + r() * 3), 0, 24 - i * 10, r() * 3, car);
group(-5, 11.56, -10, 1.3, car);
// Elevated quarantine crossing and shuttered inspection booths.
for (const t of [-1, 1]) {
  part(t * 10, 2, -31, 11, 4, 3, wall);
  part(t * 8, 5.5, -31, 5, 3, 4, army);
  part(t * 8, 5.91, -31, 5.13, 1.44, 4.12, glass);
  part(t * 8, 7.1, -31, 6, 0.27, 5, steel);
  for (let j = -2; j <= 2; j++)
    part(t * 8 + j, 5.9, -28.86, 0.11, 1.6, 0.17, steel);
  for (const z of [-25, 8]) {
    const x = t * (z === 8 ? 10 : 5);
    part(x, 5, z, 0.21, 10, 0.21, steel, 1);
    for (let j = -1; j <= 1; j++) {
      part(x + j * 0.65, 9, z, 0.64, 0.84, 0.46, dark);
      part(x + j * 0.65, 9, z + 0.24, 0.47, 0.63, 0.06, 0xe0f7ff, 5);
    }
  }
  for (let j = 0; j < 5; j++) {
    const x = t * (3.3 + j * 2.1),
      z = -22 + j * 0.21;
    part(x, 0.54, z, 2, 1.08, 0.72, wall, 2);
    for (let k = -1; k <= 1; k++)
      part(
        x + k * 0.58,
        0.63,
        z + 0.37,
        0.25,
        0.71,
        0.035,
        red,
        0,
        0,
        0,
        t * 0.44,
      );
  }
}
part(0, 4.35, -31, 30, 0.6, 4, steel);
part(0, 5.7, -31, 11, 2.4, 0.6, dark);
label("CHECKPOINT   /   05", 0, 5.7, -30.67, 10.62, 2.08);
for (let j = 0; j < 15; j++) part(j * 0.59 - 4.2, 2, -31, 0.54, 4, 0.3, steel);
for (let i = 0; i < 2200; i++) {
  const x = (r() < 0.5 ? -1 : 1) * (3 + r() * 12),
    size = 0.06 + r() ** 4 * (Math.abs(x) > 10 ? 1.75 : 0.39);
  part(
    x,
    size * 0.16,
    r() * 86 - 54,
    size,
    size * 0.68,
    size * 0.81,
    pick([steel, wall, dark, 0x584a42]),
    3,
    r(),
    r(),
    r(),
  );
}
// Salvage walker, with independent knee housings, paired pistons and load-bearing feet.
function walker() {
  for (const t of [-1, 1]) {
    const foot = [t * 2, 0.55, t * 0.91],
      knee = [t * 1.75, 2.52, -0.75],
      hip = [t * 1.18, 4.53, 0.21];
    part(foot[0], 0.34, foot[2], 1.67, 0.58, 2.31, dark, 2);
    part(foot[0], 0.67, foot[2], 1.28, 0.48, 1.63, army, 2);
    beam(foot, knee, 0.73, steel);
    beam(knee, hip, 1.06, army);
    for (const p of [knee, hip, foot]) {
      part(...p, 1.29, 1.37, 1.29, dark, 1, 0, 0, pi / 2);
      part(
        p[0] + t * 0.7,
        p[1],
        p[2],
        0.87,
        0.14,
        0.87,
        steel,
        1,
        0,
        0,
        pi / 2,
      );
    }
    for (const s of [-1, 1])
      beam(
        [foot[0] + s * 0.47, 0.7, foot[2] + 0.39],
        [knee[0] + s * 0.47, 2.58, -0.18],
        0.15,
        0x97998d,
      );
    part(t * 2.43, 6.35, -0.3, 1.5, 1.89, 3.4, army, 2);
    for (let j = 0; j < 6; j++)
      part(t * 2.43, 5.88 + j * 0.18, 1.42, 1.1, 0.09, 0.12, dark);
    part(t * 2.43, 7.32, -0.22, 1.4, 0.12, 2.9, steel);
    part(t * 2.43, 7, 1.44, 1, 0.14, 0.1, 0xffc875, 5);
    part(t * 1.08, 5.87, 1.75, 0.74, 0.21, 0.22, 0xc7efff, 5);
    part(t * 1.59, 7.57, -1, 0.06, 2, 0.06, dark);
  }
  part(0, 4.57, 0, 3.4, 1.1, 2.32, steel, 2);
  part(0, 5.29, 0, 2.52, 0.83, 2.52, dark, 1);
  part(0, 6.33, 0, 3.63, 1.95, 3.57, steel, 2);
  part(0, 6.87, 0.66, 3.24, 1, 3.03, army, 2, 0.21);
  part(0, 6.24, 1.88, 2.14, 0.36, 0.34, dark, 2);
  part(0, 6.23, 2.06, 0.47, 0.11, 0.08, amber, 5);
}
group(1, 0, 0, -0.26, walker);
const shade = new T.MeshStandardMaterial({ roughness: 0.68, metalness: 0.16 });
batches.forEach((list, i) => {
  const mesh = new T.InstancedMesh(
    shapes[i],
    i === 5 ? new T.MeshBasicMaterial() : shade,
    list.length,
  );
  list.forEach(([m, c], j) => {
    mesh.setMatrixAt(j, m);
    mesh.setColorAt(j, c);
  });
  mesh.castShadow = mesh.receiveShadow = true;
  scene.add(mesh);
});
const rain = new Float32Array(6000);
for (let i = 0; i < rain.length; i += 6) {
  const x = r() * 54 - 27,
    y = r() * 26,
    z = r() * 74 - 46;
  rain.set([x, y, z, x + 0.045, y - 0.52, z], i);
}
const geo = new T.BufferGeometry();
geo.setAttribute("position", new T.BufferAttribute(rain, 3));
const drops = new T.LineSegments(
  geo,
  new T.LineBasicMaterial({
    transparent: true,
    opacity: 0.21,
    color: 0xdbeaff,
  }),
);
scene.add(drops);
const views = [
  [-2, 2.1, 15, 1, 3.65, 0],
  [1, 2, -13, 0, 4, -31],
  [35, 83, 55, 0, 10, -18],
];
const buttons = [...document.querySelectorAll("footer button")];
buttons.forEach(
  (b, i) =>
    (b.onclick = () => {
      const v = views[i];
      camera.position.fromArray(v);
      controls.target.fromArray(v, 3);
      buttons.forEach((el) => el.classList.toggle("on", el === b));
      controls.update();
    }),
);
buttons[0].click();
const keys = new Set();
onkeydown = (e) => keys.add(e.code);
onkeyup = (e) => keys.delete(e.code);
onblur = () => keys.clear();
onresize = () => {
  renderer.setPixelRatio(lite ? .58 : Math.min(1.5, devicePixelRatio));
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
};
onresize();
let prev = 0;
renderer.setAnimationLoop((time) => {
  const dt = Math.min(0.08, (time - prev) / 1000);
  prev = time;
  const v = new V(
    keys.has("KeyD") - keys.has("KeyA"),
    0,
    keys.has("KeyS") - keys.has("KeyW"),
  )
    .applyAxisAngle(new V(0, 1, 0), controls.getAzimuthalAngle())
    .multiplyScalar(dt * 11);
  controls.target.add(v);
  camera.position.add(v);
  controls.update();
  for (let i = 1; i < rain.length; i += 6) {
    rain[i] -= dt * 15;
    if (rain[i] < 0) rain[i] += 26;
    rain[i + 3] = rain[i] - 0.52;
  }
  geo.attributes.position.needsUpdate = true;
  renderer.render(scene, camera);
});
