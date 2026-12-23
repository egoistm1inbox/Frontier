import {
  T,
  scene,
  camera,
  r,
  V,
  controls,
  node,
  part,
  grid,
  data,
} from "./stage.js?v=27";
let seed = 913;
function rand() {
  seed = (1664525 * seed + 1013904223) >>> 0;
  return seed / 4294967296;
}
// Draw individual barbs on both sides of the rachis. Small breaks in the
// vane survive the alpha test, even when a feather is seen edge-on.
function vane() {
  const c = document.createElement("canvas");
  c.width = 384;
  c.height = 1024;
  const g = c.getContext("2d");
  for (const s of [-1, 1]) {
    let split = 0;
    for (let i = 0; i < 410; i++) {
      const t = i / 410,
        y = 1022 - t * 1018,
        w =
          Math.sin(Math.PI * t) ** 0.63 * (s > 0 ? 182 : 159) * (1 - 0.17 * t),
        sweep = Math.min(t * 900, 160) * (1 - t ** 3);
      if (rand() < 0.019) split = 0.24 + rand() * 0.62;
      else split *= 0.69;
      const shade = Math.floor(72 + rand() * 182);
      g.strokeStyle = `rgb(${shade},${shade},${shade})`;
      g.lineWidth = 3.9;
      const end = 1 - split - rand() * 0.028;
      g.beginPath();
      for (let j = 0; j <= 12; j++) {
        const q = (end * j) / 12;
        g.lineTo(
          192 + s * w * q,
          y - sweep * q * (0.59 + 0.41 * q) + rand() * 1.3,
        );
      }
      g.stroke();
    }
  }
  for (let i = 0; i < 970; i++) {
    g.fillStyle = "#fff";
    g.fillRect(191, 1022 - i, 6 * (1 - i / 970) + 0.6, 2);
  }
  const map = new T.CanvasTexture(c);
  map.anisotropy = 2;
  return map;
}
const featherMat = new T.MeshStandardMaterial({
  map: vane(),
  vertexColors: true,
  alphaTest: 0.44,
  side: T.DoubleSide,
  roughness: 0.59,
});
scene.fog.density = 0.045;
document.querySelector("header").style.textShadow =
  "0 0 5px #ffebd4,0 0 12px #ffebd4";
const root = node(scene),
  torso = node(root),
  head = node(torso, 0, 4.94, 2.81),
  groups = new Map(),
  feet = [];
root.scale.setScalar(0.341);
root.position.set(0, 0.024, -0.53);
const vec = ([x, y, z]) => new V(x - 0.318, z, y);
const ink = new T.Color("#260d43"),
  violet = new T.Color("#7129df"),
  rose = new T.Color("#ff248a"),
  red = new T.Color("#ef123a");
function batch(parent) {
  if (!groups.has(parent))
    groups.set(parent, { p: [], uv: [], col: [], idx: [] });
  return groups.get(parent);
}
function feather(
  parent,
  start,
  axis,
  normal,
  length,
  width,
  color,
  arch = 0.09,
) {
  const { p, uv, col, idx } = batch(parent),
    base = p.length / 3;
  const d = axis.clone().normalize(),
    across = new V().crossVectors(normal, d).normalize(),
    n = new V().crossVectors(d, across).normalize();
  const variation = 0.8 + 0.38 * rand(),
    bend = (rand() - 0.5) * 0.13;
  for (let j = 0; j <= 4; j++)
    for (let k = -2; k <= 2; k++) {
      const t = j / 4,
        u = k / 2;
      const point = start
        .clone()
        .addScaledVector(d, length * t)
        .addScaledVector(across, width * (0.5 * u + bend * t * t))
        .addScaledVector(
          n,
          length * arch * Math.sin(Math.PI * t * 0.92) - width * 0.12 * u * u,
        );
      p.push(...point);
      uv.push(0.5 + 0.5 * u, t);
      const shade = color
        .clone()
        .lerp(ink, 0.73 * (1 - t) ** 2 + 0.19 * Math.abs(u))
        .lerp(rose, 0.16 * t ** 4)
        .multiplyScalar(variation * (0.56 + 0.49 * t) * (k === 0 ? 1.16 : 1));
      col.push(...shade);
      if (k < 2 && j < 4) {
        const a = base + j * 5 + k + 2;
        idx.push(a, a + 1, a + 5, a + 5, a + 1, a + 6);
      }
    }
}
function shell(parent, verts, colors) {
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(verts, 3));
  g.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  g.computeVertexNormals();
  const m = new T.Mesh(
    g,
    new T.MeshStandardMaterial({ vertexColors: true, side: T.DoubleSide }),
  );
  m.castShadow = parent !== head;
  parent.add(m);
}
// Scatter by triangle area, using the imported body surface rather than a bounding volume.
const [points, faces] = data["Plane.007"];
for (const parent of [torso, head]) {
  const pos = [],
    colors = [];
  for (const [a, b, c, slot] of faces) {
    const tri = [a, b, c].map((i) => vec(points[i])),
      mid = tri.reduce((v, w) => v.add(w), new V()).multiplyScalar(1 / 3);
    if (mid.y > 4.94 !== (parent === head)) continue;
    const isBeak = mid.z > 3.785 && (slot !== 0 || mid.z > 4.05),
      tail = mid.z < -0.5 && mid.y < 2.7;
    if (tail) continue;
    const color = isBeak
      ? new T.Color(mid.y < 5.44 ? "#442039" : "#f39a24")
      : ink;
    for (const i of [0, 2, 1]) {
      pos.push(...tri[i].clone().sub(parent.position));
      colors.push(...color);
    }
    if (isBeak || tail || mid.y < 2.12) continue;
    const normal = new V().crossVectors(
      tri[1].clone().sub(tri[0]),
      tri[2].clone().sub(tri[0]),
    );
    const count = normal.length() * (parent === head ? 40 : 10);
    normal.normalize();
    if (
      normal.dot(
        mid
          .clone()
          .sub(
            new V(
              0,
              parent === head ? 5.64 : 3.2,
              parent === head ? 3.18 : 1.8,
            ),
          ),
      ) < 0
    )
      normal.negate();
    for (let i = 0; i < Math.floor(count + rand()); i++) {
      const v = tri[0]
        .clone()
        .lerp(tri[1], rand())
        .lerp(tri[2], 1 - Math.sqrt(rand()));
      if (v.z > 3.72 || v.y < 2.14) continue;
      const crown = v.y > 4.86,
        dir = new V(
          0.15 * (rand() - 0.5),
          v.y > 5.88 ? -0.17 : -1,
          crown ? -1.2 : -0.59,
        );
      dir.addScaledVector(normal, -dir.dot(normal) + 0.13);
      const size = (crown ? 0.34 : 0.69) * (0.75 + rand() * 0.5);
      const hue = crown
        ? red.clone().lerp(rose, rand() * 0.85)
        : violet
            .clone()
            .lerp(
              rose,
              T.MathUtils.clamp((v.y - 2) * 0.33 + rand() * 0.27, 0, 1),
            );
      feather(
        parent,
        v.sub(parent.position),
        dir,
        normal,
        size,
        size * 0.52,
        hue,
        0.053,
      );
    }
  }
  shell(parent, pos, colors);
}
for (const s of [-1, 1]) {
  const foot = node(root, s * 0.67, 2.48, 2.48);
  feet.push(foot);
  const [vs, fs] = data["Plane.008"],
    pos = [],
    col = [];
  for (const [a, b, c, k] of fs) {
    if ((vs[a][0] - 0.318) * s < 0) continue;
    for (const i of [a, c, b]) {
      const x = vec(vs[i]);
      pos.push(...x.sub(foot.position));
      col.push(...new T.Color(k === 1 ? "#291930" : "#d78123"));
    }
  }
  shell(foot, pos, col);
  foot.userData.rest = foot.children[0].geometry.attributes.position.clone();
  for (const [radius, color, depth] of [
    [0.138, 0x190922, 0],
    [0.098, 0xffa619, 0.064],
    [0.069, 0x100916, 0.126],
    [0.018, 0xfff4f7, 0.192],
  ]) {
    const eye = part(
      head,
      s * (0.417 + depth * 0.8),
      0.862 + (radius < 0.03 ? 0.032 : 0),
      0.91 + depth * 0.58,
      new T.SphereGeometry(radius, 24, 16),
      color,
    );
    eye.material.flatShading = false;
  }
  for (let j = 0; j < 8; j++) {
    feather(
      head,
      new V(s * (0.12 + 0.038 * j), 1.09 - 0.019 * j, 1.11 - 0.012 * j),
      new V(s * 0.38, 0.16, -1),
      new V(s * 0.7, 0.8, 0.14),
      0.56,
      0.16,
      rose.clone().lerp(red, j / 8),
      0.04,
    );
  }
  // Folded mantle: long primaries below overlapping rows of shorter coverts.
  for (let row = 0; row < 8; row++)
    for (let i = 0; i < 15; i++) {
      const u = i / 14,
        t = row / 7,
        angle = (u - 0.5) * 2.55;
      const start = new V(
        s * (0.78 + 0.61 * Math.cos(angle) - 0.35 * t),
        3.61 + Math.sin(angle) * 1.07 * (1 - 0.48 * t) - 1.02 * t,
        2.1 - t * 2.92 - 0.38 * Math.abs(angle),
      );
      const dir = new V(
          s * (-0.11 - 0.13 * t),
          -0.34 - 0.18 * Math.sin(angle),
          -1,
        ),
        normal = new V(s * Math.cos(angle), Math.sin(angle), 0);
      const hue = violet
        .clone()
        .lerp(ink, t * 0.47)
        .lerp(
          t < 0.27 ? red : rose,
          Math.max(0, 0.85 - t * 1.25) + rand() * 0.14,
        );
      feather(
        torso,
        start,
        dir,
        normal,
        (1.39 + t * 0.94) * (0.93 + rand() * 0.1),
        0.48 + 0.12 * t,
        hue,
        0.075,
      );
    }
}
for (let i = -10; i <= 10; i++) {
  const u = i / 10;
  feather(
    torso,
    new V(0.72 * u, 2.62, 0.45),
    new V(0.38 * u, -0.44, -1),
    new V(0, 1, -0.5),
    4.42,
    0.68,
    violet.clone().lerp(rose, 0.45 * (1 - Math.abs(u))),
    0.035,
  );
}
for (const [parent, { p, col, idx, uv }] of groups) {
  const g = new T.BufferGeometry();
  for (const [name, array, stride] of [
    ["position", p, 3],
    ["color", col, 3],
    ["uv", uv, 2],
  ])
    g.setAttribute(name, new T.Float32BufferAttribute(array, stride));
  g.setIndex(idx);
  g.computeVertexNormals();
  const m = new T.Mesh(g, featherMat);
  m.castShadow = parent !== head;
  parent.add(m);
}
let walk = false,
  run = true,
  t = 0,
  last = performance.now(),
  rate = 1;
function button(text, fn) {
  const b = document.createElement("button");
  b.textContent = text;
  b.onclick = fn;
  buttons.append(b);
  return b;
}
const idle = button("Idle", () => select(false)),
  stride = button("Walk", () => select(true));
function select(value) {
  walk = value;
  idle.classList.toggle("on", !walk);
  stride.classList.toggle("on", walk);
  t = 0;
  run = true;
  play.textContent = "Ⅱ Pause";
}
select(false);
function view(x, y, z, a, b, c) {
  controls.target.set(a, b, c);
  camera.position
    .set(x, y, z)
    .sub(controls.target)
    .multiplyScalar(Math.max(1, 1.15 / camera.aspect))
    .add(controls.target);
  controls.update();
}
button("Full body", () => view(4.65, 2.45, 4.1, 0, 0.97, 0)).click();
button("Plumage", () => view(1.75, 1.46, -0.43, 0.35, 1.08, -0.43));
button("Portrait", () => view(1.12, 2.1, 1.82, 0, 1.87, 0.68));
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
r.setAnimationLoop((now) => {
  if (run) t = (t + Math.min(0.06, (now - last) / 1000) * rate) % 6;
  last = now;
  seek.value = t * 100;
  const phase = t * 2 * Math.PI;
  head.rotation.y = 0.25 * Math.sin(phase / 3) + 0.12 * Math.sin(phase * 0.5);
  head.rotation.x =
    0.045 * Math.cos(phase / 3) + (walk ? 0.065 * Math.sin(phase * 2) : 0);
  torso.position.y =
    0.026 * Math.sin(phase / 2) +
    (walk ? 0.055 * Math.abs(Math.cos(phase)) : 0);
  torso.rotation.z = walk ? 0.028 * Math.sin(phase) : 0;
  feet.forEach((foot, i) => {
    const q = (t + i * 0.5) % 1,
      u = Math.max(0, 2 * q - 1),
      lift = walk ? Math.sin(Math.PI * u) ** 2 : 0;
    // Pin each hip while the lower leg and rigid talons follow the step.
    const step = walk
      ? 1.173 * (0.5 - Math.min(1, q * 2) + u * u * (3 - 2 * u))
      : 0;
    const rest = foot.userData.rest,
      pos = foot.children[0].geometry.attributes.position;
    for (let j = 0; j < pos.count; j++) {
      const w = 1 - T.MathUtils.smoothstep(rest.getY(j), -1.97, -0.08);
      pos.setXYZ(
        j,
        rest.getX(j),
        rest.getY(j) + w * 0.26 * lift,
        rest.getZ(j) + w * step,
      );
    }
    pos.needsUpdate = true;
  });
  grid.position.z = walk ? -((0.8 * t) % 0.4) : 0;
  state.textContent = (walk ? "WALK" : "IDLE") + " · " + t.toFixed(2) + " S";
  controls.update();
  r.render(scene, camera);
});
