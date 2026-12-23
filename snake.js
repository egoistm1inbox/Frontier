import { skin } from "./viperSkin.js";
import {
  T,
  V,
  scene,
  node,
  part,
  box,
  grid,
  r,
  camera,
  controls,
} from "./stage.js?v=42";
const { sin, cos, PI } = Math,
  up = new V(0, 1, 0),
  dark = 0x15252c,
  jade = 0x128076,
  brass = 0xe6a34b,
  ivory = 0xffe8b3;
scene.fog.density = 0.045;
const head = node(scene),
  jaw = node(head, 0, -0.038, 0.01),
  tongue = node(head, 0, -0.055, 0.292);
function oval(parent, x, y, z, w, h, l, color) {
  const m = part(parent, x, y, z, new T.SphereGeometry(1, 12, 8), color);
  m.scale.set(w, h, l);
  return m;
}
const skull = [
  [-0.125, 0.094, 0.081, 0.012],
  [-0.055, 0.175, 0.091, 0.022],
  [0.025, 0.212, 0.093, 0.025],
  [0.105, 0.184, 0.088, 0.026],
  [0.19, 0.14, 0.074, 0.02],
  [0.275, 0.11, 0.057, 0.009],
  [0.337, 0.087, 0.047, 0.003],
  [0.356, 0.01, 0.017, 0.003],
];
skin(head, skull.length - 1, 17, skull);
oval(jaw, 0, -0.035, 0.133, 0.157, 0.043, 0.205, 0xddce89);
oval(jaw, 0, -0.008, 0.152, 0.143, 0.032, 0.183, 0x642332);
const fangs = [];
for (const s of [-1, 1]) {
  oval(head, s * 0.144, 0.052, 0.179, 0.041, 0.044, 0.045, 0x273020);
  oval(head, s * 0.151, 0.056, 0.184, 0.037, 0.038, 0.039, 0xe8ad3e);
  oval(head, s * 0.181, 0.058, 0.203, 0.008, 0.032, 0.008, 0x100d11);
  oval(head, s * 0.18, 0.074, 0.207, 0.005, 0.005, 0.005, 0xffffff);
  oval(head, s * 0.145, 0.09, 0.151, 0.041, 0.018, 0.078, 0x6f9237).rotation.y =
    -s * 0.45;
  oval(head, s * 0.083, 0.022, 0.304, 0.009, 0.009, 0.014, dark);
  oval(head, s * 0.119, 0.005, 0.245, 0.009, 0.012, 0.014, dark);
  const fang = part(
    head,
    s * 0.092,
    -0.08,
    0.267,
    new T.ConeGeometry(0.024, 0.134, 9),
    ivory,
  );
  fangs.push(fang);
  box(tongue, s * 0.022, 0, 0.214, 0.011, 0.009, 0.098, 0xbc2541).rotation.y =
    s * 0.44;
}
box(tongue, 0, 0, 0.09, 0.019, 0.009, 0.18, 0xe02342);
const n = 92,
  ds = 0.088;
const updateSkin = skin(scene, n, 170);
const target = node(scene);
for (const s of [-1, 1])
  for (const z of [-0.105, 0.105])
    oval(target, s * 0.105, 0.045, z, 0.033, 0.045, 0.045, dark);
box(target, 0, 0.085, 0, 0.213, 0.094, 0.32, 0xf39625);
box(target, 0, 0.158, -0.018, 0.178, 0.071, 0.17, dark);
box(target, 0, 0.2, -0.018, 0.18, 0.02, 0.17, 0xf39625);
const names = ["Slither", "Coil", "Threat", "Strike", "Ambush"];
let mode = 4,
  t = 0,
  run = true,
  rate = 1,
  last = performance.now();
function view(top = false) {
  const wide = mode === 0 || mode === 1;
  controls.target.set(wide ? 0 : -0.54, wide ? 0.04 : 0.35, 0);
  camera.position
    .copy(controls.target)
    .add(
      (top ? new V(0.01, 6, 0.01) : new V(-2.3, 2.25, 4.4)).multiplyScalar(
        (wide ? 1.65 : mode === 2 ? 0.75 : 1) *
          Math.max(1, 1.6 / camera.aspect),
      ),
    );
  controls.update();
}
function button(label, fn) {
  const b = document.createElement("button");
  b.textContent = label;
  b.onclick = fn;
  buttons.append(b);
}
names.forEach((name, i) =>
  button(name, () => {
    mode = i;
    t = 0;
    run = true;
    play.textContent = "Ⅱ Pause";
    [...buttons.children].forEach((b, j) => b.classList.toggle("on", i === j));
    view();
  }),
);
button("Overhead", () => view(true));
button("Perspective", () => view());
button("Scales", () => {
  if (run) play.click();
  controls.target.copy(head.position);
  camera.position.copy(head.position).add(new V(-0.81, 0.55, 1.09));
  controls.update();
});
buttons.children[2].click();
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
const smooth = T.MathUtils.smoothstep;
function radius(i) {
  return (0.096 + 0.055 * smooth(i, 2, 25)) * (1 - 0.94 * smooth(i, 55, n));
}
// Arc-length lookup keeps the travelling bends planted in grid coordinates.
const wave = [],
  period = 2.4;
let length = 0;
for (let i = 0; i <= 600; i++) {
  const x = (i * period) / 600,
    z =
      0.41 * sin((x * 2 * PI) / period) +
      0.053 * sin((x * 4 * PI) / period + 0.4);
  if (i) length += Math.hypot(period / 600, z - wave[i - 1].z);
  wave.push({ x, z, length });
}
function track(s) {
  const k = Math.floor(s / length),
    a = s - k * length;
  let j = 1;
  while (wave[j].length < a && j < 600) j++;
  const p = wave[j - 1],
    q = wave[j],
    u = (a - p.length) / (q.length - p.length);
  return new V(k * period + p.x + (q.x - p.x) * u, 0, p.z + (q.z - p.z) * u);
}
function animate() {
  const ease = (a, b) => smooth(t, a, b),
    pulse = (a, b, c, d) => ease(a, b) - ease(c, d);
  const strike = mode >= 3,
    lunge = strike ? pulse(2.34, 2.45, 2.54, 3.14) : 0;
  const coil = mode === 0 ? 0 : mode === 1 ? pulse(0.18, 2.74, 3.61, 5.94) : 1;
  const raise =
    coil * (mode === 4 ? 0.34 + 0.66 * pulse(0.4, 1.85, 3.27, 4.94) : 1);
  const sway = 0.24 * sin((t * PI * 2) / 3) * (1 - lunge);
  const pts = [],
    base = 24,
    origin = track((-t * length) / 3);
  for (let i = 0; i <= n; i++) {
    const v = track(i * ds - (t * length) / 3);
    v.x -= origin.x + 3.25;
    v.y = radius(i) * 0.91 + 0.012;
    pts.push(v);
  }
  grid.position.x = mode === 0 ? -origin.x % 0.4 : 0;
  if (coil) {
    const curled = [];
    for (let i = base; i <= n; i++) {
      const s = (i - base) * ds,
        angle = (Math.sqrt(0.46 ** 2 + 0.11 * s) - 0.46) / 0.055,
        R = 0.46 + 0.055 * angle;
      curled[i] = new V(
        R * sin(angle),
        radius(i) * 0.91 + 0.012,
        R * cos(angle),
      );
    }
    // Integrate pitch from a grounded anchor. A folded neck stores the reach
    // for the strike, leaving the spiral behind it undisturbed.
    for (let j = 1; j <= base; j++) {
      const u = (j - 0.5) / base;
      // The anchored mid-body unwinds after the leading neck starts to extend.
      const extension = strike
        ? pulse(2.34 - 0.029 * u, 2.46 - 0.019 * u, 2.56, 3.13 + 0.16 * u)
        : 0;
      const fold = (1 - extension) * (0.81 + 0.19 * raise);
      const pitch =
        (0.13 + 0.57 * sin(PI * u) - 0.41 * smooth(u, 0.67, 1)) * raise * fold +
        0.031 * extension;
      const yaw =
        fold *
        (1.73 * sin(2 * PI * u - 0.23) +
          0.21 * sin(4 * PI * u) +
          sway * smooth(u, 0.34, 0.88));
      const v = curled[base - j + 1]
        .clone()
        .add(
          new V(
            -cos(pitch) * cos(yaw),
            sin(pitch),
            cos(pitch) * sin(yaw),
          ).multiplyScalar(ds),
        );
      v.y = Math.max(v.y, radius(base - j) * 0.91 + 0.025);
      curled[base - j] = v;
    }
    // Blend unwrapped headings, not positions: the tail winds around the
    // anchor without shortening the spine or being pulled off the floor.
    const moving = pts.map((v) => v.clone());
    pts[base].lerp(curled[base], coil);
    for (let i = base - 1; i >= 0; i--) {
      const d = moving[i]
        .clone()
        .sub(moving[i + 1])
        .lerp(curled[i].clone().sub(curled[i + 1]), coil);
      pts[i].copy(pts[i + 1]).add(d.setLength(ds));
    }
    for (let i = base + 1; i <= n; i++) {
      const d = moving[i].clone().sub(moving[i - 1]);
      const s = (i - base - 0.5) * ds,
        R = Math.sqrt(0.46 ** 2 + 0.11 * s);
      const angle =
        (1 - coil) * Math.atan2(d.z, d.x) +
        coil * (Math.atan(0.055 / R) - (R - 0.46) / 0.055);
      pts[i].set(
        pts[i - 1].x + ds * cos(angle),
        curled[i].y,
        pts[i - 1].z + ds * sin(angle),
      );
    }
  }
  head.position.copy(pts[0]);
  head.lookAt(pts[0].clone().multiplyScalar(2).sub(pts[1]));
  const open = strike
    ? pulse(2.31, 2.414, 2.45, 2.525) + 0.48 * pulse(2.8, 3, 3.14, 3.37)
    : mode === 2
      ? 0.45 * pulse(1, 2, 3, 4)
      : 0;
  head.rotateX(-open * 0.36);
  jaw.rotation.x = -.052 + open * 1.28;
  tongue.scale.z = Math.max(
    0.001,
    (1 - open) * Math.max(0, sin(t * PI * 2)) ** 3,
  );
  tongue.rotation.x = 0.1 * sin(t * 42);
  target.visible = strike;
  target.position.set(-2.39 + 0.24 * pulse(2.5, 2.91, 3.11, 3.83), 0, 0.46);
  if (mode === 4) {
    const grip = pulse(2.46, 2.54, 2.94, 3.53);
    target.position.lerp(head.localToWorld(new V(0, -0.17, 0.27)), grip);
    target.position.y = Math.max(0, target.position.y);
  }
  target.scale.y = 1 - 0.48 * pulse(2.48, 2.58, 3.22, 4.12);
  updateSkin(pts, radius);
  for (const fang of fangs) {
    fang.visible = open > 0.07;
    fang.scale.y = open;
    fang.position.y = -0.023 - 0.064 * open;
    fang.rotation.x = PI + 0.24 + (1 - open) * 1.05;
  }
  state.textContent = names[mode].toUpperCase() + " / " + t.toFixed(2) + " S";
}
r.setAnimationLoop((now) => {
  if (run) t = (t + Math.min(0.065, (now - last) / 1000) * rate) % 6;
  last = now;
  seek.value = t * 100;
  animate();
  controls.update();
  r.render(scene, camera);
});
