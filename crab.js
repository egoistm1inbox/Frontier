import {
  T,
  scene,
  camera,
  r,
  V,
  controls,
  node,
  part,
  box,
  dark,
  grid,
  data,
  palette,
} from "./stage.js?v=27";
import { cable } from "./cable.js";
const body = node(scene),
  legs = [],
  arms = [],
  meshes = {};
controls.target.set(0, 0.32, 0.32);
camera.position.set(2.45, 2.12, 4.75);
// Blender Y is forward; centre on the shell's mirror plane.
for (const [name, [vertices, faces, materials]] of Object.entries(data)) {
  const pos = [],
    colors = [];
  for (const [a, b, c, m] of faces)
    for (const i of [a, c, b]) {
      const [x, y, z] = vertices[i];
      pos.push(x + 0.071, z, y - 0.43);
      colors.push(...(palette[materials[m]] || [0.1, 0.105, 0.12]));
    }
  const g = new T.BufferGeometry();
  for (const [key, arr] of [
    ["position", pos],
    ["color", colors],
  ])
    g.setAttribute(key, new T.Float32BufferAttribute(arr, 3));
  g.computeVertexNormals();
  meshes[name] = new T.Mesh(
    g,
    new T.MeshStandardMaterial({
      flatShading: true,
      vertexColors: true,
      side: T.DoubleSide,
    }),
  );
  meshes[name].castShadow = true;
}
function mount(group, origin, names) {
  for (const name of names) {
    const m = meshes[name].clone();
    m.position.copy(origin).negate();
    group.add(m);
  }
}
mount(body, new V(), [
  "Plane",
  "Plane.001",
  "Plane.003",
  "Plane.005",
  "Plane.007",
  "Cylinder.015",
  "Cylinder.016",
  "Cylinder",
]);
for (const s of [-1, 1]) {
  const side = node(body);
  side.scale.x = s;
  // Replicate the single authored leg chain into four mirrored pairs.
  for (let i = 0; i < 4; i++) {
    const hip = node(side, 0.425, 0.31, 0.125 - i * 0.178);
    // Keep the front legs behind the shoulder sweep, including at full stride.
    const yaw = [-0.10, 0.14, 0.4, 0.68][i];
    const knee = node(hip, 0.64, 0.195, 0),
      ankle = node(knee, 0.09, -0.325, 0);
    mount(hip, new V(0.49, 0.31, 0), [
      "Cylinder.011",
      "Cylinder.007",
      "Cylinder.006",
    ]);
    mount(knee, new V(1.13, 0.505, 0), ["Cylinder.017", "Cylinder.004"]);
    mount(ankle, new V(1.22, 0.18, 0), ["Cylinder.018", "Cylinder.005"]);
    legs.push({ hip, knee, ankle, yaw, i, s });
  }
  const shoulder = node(side, 0.69, 0.29, 0.51),
    wrist = node(shoulder, 0.105, 0, 0.255),
    jaw = node(wrist, -0.55, 0, 0.24);
  mount(shoulder, new V(0.69, 0.29, 0.51), [
    "Tee Joint.001",
    "Tee Joint.002",
    "Tee Joint",
  ]);
  mount(wrist, new V(0.795, 0.29, 0.765), [
    "Cube.001",
    "Cube.003",
    "Cube.005",
    "Cylinder.012",
    "Cylinder.001",
  ]);
  mount(jaw, new V(0.245, 0.29, 1.005), ["Cube.006"]);
  arms.push({ shoulder, wrist, jaw, s, hose: cable(scene, 0.012, 0xf3bf17) });
}
const crate = node(scene, 0, 0, 1.04);
box(crate, 0, 0.2, 0, 0.39, 0.39, 0.39, 0x357284);
for (const s of [-1, 1]) {
  box(crate, s * 0.133, 0.2, 0, 0.044, 0.409, 0.409, dark);
  box(crate, 0, 0.2 + s * 0.125, 0, 0.41, 0.02, 0.41, 0xffaf24);
}
const bits = Array.from({ length: 125 }, (_, i) =>
  box(scene, 0, 0, 0, 0.074, 0.074, 0.074, i % 4 ? 0x357284 : dark),
);
const mound = part(
  scene,
  0,
  -0.02,
  0.2,
  new T.SphereGeometry(1, 32, 12),
  0xdab98d,
);
const modes = [
  "Idle",
  "Strafe",
  "Walk",
  "Rotate",
  "Pincers",
  "Lift + carry",
  "Crush",
  "Sand hide",
];
let mode = 0,
  t = 0,
  last = performance.now(),
  run = true,
  rate = 1;
modes.forEach((label, i) => {
  const b = document.createElement("button");
  b.textContent = label;
  buttons.append(b);
  b.onclick = () => {
    mode = i;
    t = 0;
    run = true;
    play.textContent = "Ⅱ Pause";
    for (const el of buttons.children) el.classList.toggle("on", el === b);
  };
});
buttons.children[5].click();
play.onclick = () => {
  run = !run;
  play.textContent = run ? "Ⅱ Pause" : "▶ Play";
};
speed.onclick = () => {
  rate = rate === 1 ? 0.25 : 1;
  speed.textContent = rate + "×";
};
seek.oninput = () => {
  t = seek.value / 100;
  if (run) play.click();
};
const ease = (a, b) => T.MathUtils.smoothstep(t, a, b);
r.setAnimationLoop((now) => {
  if (run) t = (t + Math.min(0.06, (now - last) / 1000) * rate) % 6;
  last = now;
  seek.value = t * 100;
  const carry = mode === 5,
    crush = mode === 6,
    burrow = mode === 7 ? ease(0.4, 2.4) - ease(3.9, 5.4) : 0;
  const grip = carry || crush ? ease(0.35, 1.15) - ease(4.65, 5.38) : 0,
    lift = carry ? ease(1.15, 2) - ease(3.7, 4.6) : 0;
  const slide = carry ? ease(2, 3.7) - ease(4.9, 6) : 0;
  body.position.set(
    carry ? slide - 0.5 : mode === 1 ? 0.8 * Math.sin((t * Math.PI) / 3) : 0,
    0.05 - 0.92 * burrow,
    0,
  );
  body.rotation.y = mode === 3 ? (t * Math.PI) / 3 : 0;
  grid.position.z = mode === 2 ? -((t * 0.8) % 0.4) : 0;
  const speedX = carry
    ? t > 2 && t < 3.7
      ? Math.sin(((t - 2) * Math.PI) / 1.7)
      : t > 4.9
        ? -Math.sin(((t - 4.9) * Math.PI) / 1.1)
        : 0
    : mode === 1
      ? Math.cos((t * Math.PI) / 3)
      : 0;
  for (const { hip, knee, ankle, yaw, i, s } of legs) {
    const phase = 4 * Math.PI * t + i * Math.PI + s * 1.57,
      step = Math.sin(phase),
      forward = mode === 2 ? 1 : mode === 3 ? -s : 0;
    const up =
      Math.max(0, Math.cos(phase)) ** 2 *
      (Math.abs(speedX) + Math.abs(forward) + Math.sin(burrow * Math.PI));
    hip.rotation.y = yaw + (i === 0 ? 0.08 : 0.115) * step * forward;
    hip.position.x = 0.425 + s * speedX * 0.106 * step;
    hip.rotation.z = 0.14 * up;
    knee.rotation.z = -0.32 * up;
    ankle.rotation.z = 0.19 * up;
  }
  for (const { shoulder, wrist, jaw, s, hose } of arms) {
    const flex = mode === 4 ? Math.sin(t * Math.PI * 2 + s) * 0.5 + 0.5 : 0;
    shoulder.rotation.x = -0.72 * lift + 0.56 * burrow;
    wrist.rotation.z =
      -0.25 * lift + 0.16 * burrow + 0.04 * Math.sin(t * 3 + s) * (1 - grip);
    wrist.rotation.y =
      0.5 * (1 - grip) +
      0.15 * flex -
      (crush ? 0.48 * ease(1.22, 2.32) * (1 - ease(3.3, 4.5)) : 0);
    jaw.rotation.z = -0.26 * (1 - grip) - 0.56 * flex;
    const guides = new T.CatmullRomCurve3([
      body.localToWorld(new V(s * 0.5, 0.39, 0.43)),
      body.localToWorld(new V(s * 0.94, 0.39, 0.56)),
      wrist.localToWorld(new V(0.1, 0.12, 0.1)),
      wrist.localToWorld(new V(-0.14, 0.05, 0.17)),
    ]).getPoints(20);
    hose(guides[0], guides[20], 0, run ? 0.016 : 0, guides, !run || t < 0.08);
  }
  crate.visible = carry || (crush && t < 2.32);
  crate.position.set(
    carry ? -0.5 + ease(2, 3.7) : 0,
    0.435 * lift,
    1.04 - 0.14 * lift,
  );
  mound.visible = burrow > 0;
  mound.scale.set(1.54, 0.29 * burrow, 1.28);
  bits.forEach((bit, i) => {
    const u = t - 2.32;
    bit.visible = crush && u >= 0 && u < 2;
    if (!bit.visible) return;
    bit.position.set(
      ((i % 5) - 2) * 0.078 + Math.sin(i * 5) * u * 0.5,
      Math.max(
        0.04,
        0.04 + Math.floor(i / 25) * 0.08 + u * (i % 11) * 0.15 - u * u * 2,
      ),
      1.04 + ((Math.floor(i / 5) % 5) - 2) * 0.078 + Math.cos(i) * u * 0.4,
    );
    bit.rotation.set(u * i, 0, u * 3);
    bit.scale.setScalar(1 - ease(3.2, 4.32));
  });
  state.textContent =
    burrow === 1
      ? "CONCEALED"
      : modes[mode].toUpperCase() + " / " + t.toFixed(2) + " S";
  controls.update();
  r.render(scene, camera);
});
