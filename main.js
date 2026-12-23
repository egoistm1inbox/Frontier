import { cable } from "./cable.js?v=12";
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
  sandCutout,
  data,
  palette,
} from "./stage.js?v=27";
const gold = new T.Color(...(palette["Material.023"] ?? [0.8, 0.55, 0.17]));
const body = node(scene),
  tail = node(body, -0.85, 0.46),
  legs = [],
  arms = [];
for (const [name, [v, faces, mats]] of Object.entries(data)) {
  if (
    [
      "Cube",

      "Cube.020",
      "Cube.003",
      "Cylinder",
      "Cylinder.007",
      "Cylinder.009",
      "Cylinder.014",
      "Cylinder.018",
      "Cube.019",
      "Cube.017",
      "Cube.015",
      "Cube.001",
    ].includes(name)
  )
    continue;
  const linkage = ["Cylinder.004", "Cube.008", "Cylinder.002"].includes(name);
  let i = ["Cube.018", "Cube.007", "Cube.014", "Cube.016"].indexOf(name);
  for (let s of i < 0 && !linkage && name !== "Cube.006" ? [0] : [-1, 1]) {
    let p = name === "Plane.002" || name === "Plane.004" ? tail : body;
    if (name === "Cube.006") {
      p = node(body, 0.283, 0.28, s * 0.59);
    } else if (s && !linkage) {
      p = node(
        body,
        [-0.1, -0.29, -0.54, -0.8][i],
        i === 3 ? 0.39 : 0.34,
        s * 0.31,
      );
      legs.push({ p, i, s });
    }
    const jaws = [[], []];
    let pos = [],
      col = [];
    for (let [a, b, c, k] of faces) {
      if (s && (-v[a][1] - 0.133) * s < 0) continue;
      for (let j of [a, b, c]) {
        let [x, y, z] = v[j];
        jaws[k === 2 ? 1 : 0].push(pos.length / 3);
        pos.push(x - p.position.x, z - p.position.y, -y - 0.133 - p.position.z);
        col.push(...(palette[mats[k]] || [0.04, 0.04, 0.04]));
      }
    }
    let g = new T.BufferGeometry();
    for (let [key, arr] of [
      ["position", pos],
      ["color", col],
    ])
      g.setAttribute(key, new T.Float32BufferAttribute(arr, 3));
    g.computeVertexNormals();
    g.computeBoundingBox();
    let mesh = new T.Mesh(
      g,
      new T.MeshStandardMaterial({
        vertexColors: true,
        side: T.DoubleSide,
        flatShading: true,
      }),
    );
    mesh.castShadow = true;
    p.add(mesh);
    if (linkage) mesh.userData.link = s;
    if (name === "Cube.006") {
      const rack = node(p),
        fingers = [];
      mesh.removeFromParent();
      box(p, 0, 0.04, 0, 0.095, 0.38, 0.095, dark);
      // Preserve both disconnected shells of Cube.006, each with its own pivot.
      const shells = jaws.map((indices, j) => {
        const pivot = new V(
          j ? 0.38 : 0.025,
          j ? -0.014 : 0,
          s * (j ? 0.086 : 0),
        );
        const geo = g.clone();
        geo.setIndex(indices);
        geo.translate(...pivot.clone().negate());
        return { pivot, geo };
      });
      for (let k = 0; k < 4; k++) {
        const digit = node(rack);
        for (const { pivot, geo } of shells)
          node(digit, ...pivot, new T.Mesh(geo, mesh.material)).castShadow =
            true;
        digit.scale.set(0.91, 0.42, 0.62);
        fingers.push(digit);
      }
      arms.push({
        p,
        s,
        fingers,
        support: p.children[1],
        hose: cable(scene, 0.014, 0xd91920),
      });
    }
  }
}
// Use the original vertical spindle for shoulder yaw; the wrist spins
// about its own longitudinal axis after the linkage has turned.
for (const arm of arms) {
  const joint = node(body, 0.095, 0.28, arm.s * 0.61);
  for (const mesh of [...body.children])
    if (mesh.userData.link === arm.s) joint.attach(mesh);
  joint.attach(arm.p);
  arm.joint = joint;
}
function wheel(p, x, y, z, a, w, c) {
  let o = part(p, x, y, z, new T.CylinderGeometry(a, a, w, 16), c);
  o.rotation.x = Math.PI / 2;
  return o;
}
let drum = node(tail, 0.18, 0.94);
wheel(drum, 0, 0, 0, 0.076, 0.24, dark);
for (let s of [-1, 1]) {
  wheel(drum, 0, 0, s * 0.12, 0.13, 0.035, gold);
  wheel(drum, 0, 0, s * 0.145, 0.066, 0.024, dark);
  box(drum, 0, 0, s * 0.16, 0.09, 0.023, 0.01, 0xff9121);
}
// A displaced sand surface occludes the folded chassis during burial.
const dune = part(
  scene,
  -0.14,
  -0.01,
  0,
  new T.PlaneGeometry(4.6, 3.6, 92, 72).rotateX(-Math.PI / 2),
  0xdab98d,
);
dune.receiveShadow = true;
const surface = dune.geometry.attributes.position;
const profile = Array.from({ length: surface.count }, (_, i) => {
  const x = surface.getX(i),
    z = surface.getZ(i),
    r = Math.hypot(x / 1.48, z / 0.93);
  return [
    r,
    0.8 + 0.14 * Math.sin(13 * x + 6 * z) + 0.06 * Math.cos(32 * z - x * 4),
  ];
});
let car = node(scene, 0.82),
  block = node(scene),
  rope = cable(scene, 0.009, 0x38393b),
  hook = node(scene);
// Curved, tapered sting with its eye at the cable termination.
const path = new T.CatmullRomCurve3(
  [
    [0, 0, 0],
    [0.105, 0.012, 0],
    [0.158, -0.032, 0],
    [0.147, -0.099, 0],
    [0.085, -0.13, 0],
  ].map((x) => new V(...x)),
);
const barb = new T.TubeGeometry(path, 24, 0.028, 9, false);
for (let j = 0; j < 25; j++) {
  const center = path.getPointAt(j / 24);
  for (let k = 0; k < 10; k++) {
    const i = j * 10 + k,
      v = new V()
        .fromBufferAttribute(barb.attributes.position, i)
        .lerp(center, (j / 24) ** 3);
    barb.attributes.position.setXYZ(i, ...v);
  }
}
part(hook, 0, 0, 0, barb, gold);
wheel(hook, 0, 0, 0, 0.035, 0.07, dark);
// The rotating spool carries one continuous helix, not stacked rings.
const radius = 0.086,
  pitchPerTurn = 0.019,
  wraps = 10,
  samples = 960;
const turnLength = Math.hypot(2 * Math.PI * radius, pitchPerTurn);
function coilPoint(turn) {
  return new V(
    radius * Math.cos(turn * 2 * Math.PI),
    radius * Math.sin(turn * 2 * Math.PI),
    0.095 - pitchPerTurn * turn,
  );
}
const helix = new T.CatmullRomCurve3(
  Array.from({ length: samples + 1 }, (_, i) =>
    coilPoint((wraps * i) / samples),
  ),
);
helix.arcLengthDivisions = samples;
const winding = new T.TubeGeometry(helix, samples, 0.009, 10, false);
part(drum, 0, 0, 0, winding, 0x78858e);
const closeup = new T.PerspectiveCamera(31, 1, 0.01, 30);
const massInput = document.querySelector("#mass");
const loadPanel = document.querySelector("#loadPanel");
const winchCam = document.querySelector("#zoomDrum");
const readout = document.querySelector("#reelInfo");
const weight = document.querySelector("#weight");
let previous = -1,
  priorMode = -1;
// Deform the shell in rest coordinates. Axles and wheels stay rigid.
const panels = [],
  tires = [];
function panel(x, y, z, w, h, d, color) {
  const g = new T.BoxGeometry(w, h, d, 18, 4, 8).translate(x, y, z);
  const m = part(car, 0, 0, 0, g, color);
  panels.push([g, g.attributes.position.clone()]);
}
panel(0, 0.16, 0, 0.72, 0.16, 0.4, 0x446076);
panel(-0.025, 0.296, 0, 0.39, 0.13, 0.345, 0x1b303c);
panel(-0.025, 0.37, 0, 0.41, 0.025, 0.355, 0x6894ac);
for (let s of [-1, 1]) {
  panel(0, 0.21, s * 0.2, 0.69, 0.019, 0.012, 0xf5c562);
  panel(0.36, 0.19, s * 0.13, 0.01, 0.046, 0.09, 0xffefbf);
  for (let h of [-1, 1]) {
    panel(h * 0.18 - 0.025, 0.3, s * 0.17, 0.024, 0.14, 0.02, 0x446076);
    const tire = node(car, h * 0.245, 0.094, s * 0.198);
    tires.push({ tire, h, s });
    wheel(tire, 0, 0, 0, 0.094, 0.064, dark);
    wheel(tire, 0, 0, s * 0.034, 0.054, 0.012, 0x87939c);
  }
}
// Reinforced cargo block, origin at ground contact.
box(block, 0, 0.21, 0, 0.42, 0.42, 0.42, 0x38788a);
for (const sign of [-1, 1]) {
  box(block, sign * 0.145, 0.21, 0, 0.045, 0.435, 0.435, 0x213342);
  box(block, 0, 0.21 + sign * 0.15, 0, 0.435, 0.025, 0.435, 0xf2b54d);
}
const fragments = [];
for (let i = -4; i <= 4; i++)
  for (let j = 0; j < 9; j++)
    for (let k = -4; k <= 4; k++) {
      fragments.push({
        x: i * 0.047,
        y: (j + 0.5) * 0.047,
        z: k * 0.047,
        color:
          Math.abs(j - 4) === 3
            ? 0xf2b54d
            : Math.abs(i) === 3
              ? 0x213342
              : 0x38788a,
      });
    }
const grains = Array.from({ length: 240 }, () =>
  part(
    scene,
    0,
    0,
    0,
    new T.TetrahedronGeometry(0.01 + Math.random() * 0.026),
    0xc89359,
  ),
);
// Sample the vehicle silhouette on a cubic lattice. Deterministic release
// times let the timeline reverse the breakup without replaying physics.
const cells = [];
for (let ix = -7; ix <= 7; ix++)
  for (let iz = -4; iz <= 4; iz++)
    for (let iy = 0; iy < 8; iy++) {
      const x = ix * 0.047,
        z = iz * 0.047,
        y = iy * 0.047 + 0.024;
      const tire =
        Math.abs(iz) >= 3 && Math.hypot(Math.abs(x) - 0.245, y - 0.094) < 0.096;
      const cab = Math.abs(x + 0.025) < 0.2 && Math.abs(iz) < 4 && iy >= 5;
      if (!tire && !cab && (iy < 2 || iy > 4)) continue;
      cells.push({
        x,
        y,
        z,
        color: tire
          ? dark
          : cab
            ? iy === 7
              ? 0x6894ac
              : 0x1b303c
            : iy === 4
              ? 0x6487a1
              : 0x446076,
      });
    }
const debris = new T.InstancedMesh(
    new T.BoxGeometry(0.046, 0.046, 0.046),
    new T.MeshStandardMaterial(),
    Math.max(cells.length, fragments.length),
  ),
  piece = new T.Object3D();
scene.add(debris);
debris.castShadow = true;
debris.frustumCulled = false;
cells.forEach((c, i) => debris.setColorAt(i, new T.Color(c.color)));
let mode = 0,
  t = 0,
  run = true,
  rate = 1,
  last = performance.now();
// Pointer spring opposing the winch on the horizontal contact plane.
const ray = new T.Raycaster(),
  plane = new T.Plane(new V(0, 1, 0), -0.21);
const cursor = new V(),
  offset = new V(),
  velocity = new V(),
  grab = new V(),
  goal = new V();
let pointer = null,
  tension = 0,
  waiting = false;
const canvas = r.domElement;
function pick(e) {
  const rect = canvas.getBoundingClientRect();
  ray.setFromCamera(
    new T.Vector2(
      (2 * (e.clientX - rect.left)) / rect.width - 1,
      1 - (2 * (e.clientY - rect.top)) / rect.height,
    ),
    camera,
  );
  return ray.ray.intersectPlane(plane, cursor);
}
function release() {
  pointer = null;
  controls.enabled = true;
  canvas.style.cursor = "";
}
const skid = new V(),
  skidSpeed = new V();
let gait = 0,
  facing = 0,
  effort = 0;
let broken = -1,
  overload = 0,
  forceRatio = 0,
  braceAge = 0;
const loose = cable(scene, 0.009, 0x38393b),
  breakPoint = new V();
function clearPull() {
  broken = -1;
  overload = forceRatio = braceAge = 0;
  skid.setScalar(0);
  skidSpeed.setScalar(0);
  gait = 0;
  effort = 0;
  facing = 0;
  release();
  offset.setScalar(0);
  velocity.setScalar(0);
  tension = 0;
  waiting = false;
}
canvas.addEventListener(
  "pointerdown",
  (e) => {
    if (
      broken >= 0 ||
      pointer !== null ||
      mode !== 3 ||
      t >= 8.25 ||
      !pick(e) ||
      !ray.intersectObject(block, true).length
    )
      return;
    e.stopImmediatePropagation();
    pointer = e.pointerId;
    canvas.setPointerCapture(pointer);
    controls.enabled = false;
    grab.copy(block.position).sub(cursor);
    goal.copy(block.position);
    canvas.style.cursor = "grabbing";
    if (!run) play.click();
  },
  true,
);
canvas.addEventListener("pointermove", (e) => {
  if (!pick(e)) return;
  if (pointer === e.pointerId) {
    goal.copy(cursor).add(grab);
    goal.x = T.MathUtils.clamp(goal.x, 0.45, 3.35);
    goal.z = T.MathUtils.clamp(goal.z, -1.45, 1.45);
  } else if (pointer === null)
    canvas.style.cursor =
      mode === 3 && t < 8.25 && ray.intersectObject(block, true).length
        ? "grab"
        : "";
});
for (const event of ["pointerup", "pointercancel", "lostpointercapture"])
  canvas.addEventListener(event, (e) => {
    if (pointer === e.pointerId) release();
  });
window.addEventListener("blur", release);
const names = [
  "Idle",
  "Walk",
  "Vehicle crush",
  "Winch + crush",
  "Sand hide",
  "Strafe",
  "Rotate",
  "Pincers",
];
names.forEach((n, i) => {
  let b = document.createElement("button");
  buttons.append(b);
  b.textContent = n;
  b.onclick = () => {
    clearPull();
    mode = i;
    seek.max = i === 3 ? 1200 : 600;
    const pieces = i === 3 ? fragments : cells;
    debris.count = pieces.length;
    pieces.forEach((c, j) => debris.setColorAt(j, new T.Color(c.color)));
    debris.instanceColor.needsUpdate = true;
    t = 0;
    run = true;
    play.textContent = "Ⅱ Pause";
    for (let el of buttons.children) el.classList.toggle("on", el === b);
  };
});
buttons.children[3].click();
play.onclick = () => {
  run = !run;
  play.textContent = run ? "Ⅱ Pause" : "▶ Play";
};
speed.onclick = () => {
  rate = rate === 1 ? 0.25 : 1;
  speed.textContent = rate + "×";
};
seek.oninput = () => {
  clearPull();
  t = seek.value / 100;
  if (run) play.click();
};
const ease = (a, b) => T.MathUtils.smoothstep(t, a, b);
r.setAnimationLoop((now) => {
  const h = run ? Math.min(0.05, (now - last) / 1000) * rate : 0;
  const resisting = pointer !== null;
  const kg = Number(massInput.value);
  // Constant available work per stroke: speed varies inversely with sqrt(mass).
  const reelRate = Math.sqrt(100 / kg);
  loadPanel.hidden = mode !== 3;
  weight.textContent = `${kg} kg · ${(6.1 / reelRate).toFixed(1)} s`;
  waiting =
    mode === 3 && t >= 3.4 && t < 8.25 && (resisting || offset.length() > 0.02);
  if (broken >= 0) {
    broken += h;
    if (broken > 2.6) {
      clearPull();
      t = 0;
    }
  } else if (!waiting) {
    const winching = mode === 3 && t >= 2.15 && t < 8.25;
    t = (t + h * (winching ? reelRate : 1)) % (seek.max / 100);
  }
  last = now;
  seek.value = t * 100;
  let dig = mode === 4 ? ease(0.55, 2.75) - ease(3.95, 5.4) : 0,
    walk = mode === 1 || mode === 4,
    clamp = mode === 2 ? ease(1.14, 1.68) - ease(4, 5.4) : 0,
    hit = mode === 2 ? 0.28 * ease(1.68, 1.89) + 0.72 * ease(2.12, 2.36) : 0,
    pull = mode === 3 ? ease(2.15, 8.25) : 0;
  const aim = mode === 3 ? ease(0, 1.3) - ease(9.1, 10.5) : 0;
  const shot = mode === 3 ? ease(1.35, 1.87) - ease(8.48, 9.12) : 0;
  if (mode === 3) {
    // Only begin the squeeze once the block enters the jaw span.
    clamp = T.MathUtils.smoothstep(pull, 0.938, 0.983) * (1 - ease(9.45, 10.7));
    hit = ease(8.25, 8.52);
  }
  const baseZ =
    mode === 3
      ? 1.03 * Math.sin(1.55 * (Math.min(t, 1.87) - 0.42)) * (1 - pull)
      : 0;
  const baseX = 1.77 - 1.5 * pull;
  if (mode === 3 && h && broken < 0) {
    const wish = resisting ? goal.clone().sub(new V(baseX, 0, baseZ)) : new V();
    const distance = offset.length();
    const restoring = offset
      .clone()
      .multiplyScalar(-Math.min(12, 1.6 / Math.max(0.001, distance)));
    if (resisting) restoring.addScaledVector(wish.sub(offset), 48);
    velocity
      .addScaledVector(restoring, h)
      .multiplyScalar(Math.exp(-(resisting ? 10 : 4.5) * h));
    offset.addScaledVector(velocity, h);
    tension = T.MathUtils.damp(
      tension,
      resisting && t >= 2.15 ? Math.min(1, forceRatio * 1.6) : 0,
      7,
      h,
    );
  }
  const load = Math.min(1, Math.sin(pull * Math.PI) + tension * 0.75);
  // Keep footing and traction live even while the attack timeline is held.
  const seeking =
    priorMode !== mode || Math.abs(t - previous) > 0.12 || t < previous;
  if (seeking) {
    gait = 2 * t;
    skid.setScalar(0);
    skidSpeed.setScalar(0);
  }
  const cableAxis = new V(baseX + offset.x + 0.46 * pull, 0, baseZ + offset.z);
  const stretch = Math.max(
    0,
    cableAxis.length() - Math.hypot(baseX + 0.46 * pull, baseZ),
  );
  cableAxis.normalize();
  // Only the outward component of an opposing drag loads the attached line.
  const contest =
    resisting && mode === 3 && t >= 2.15 && t < 8.25 && broken < 0;
  const strain = Math.max(0, stretch - skid.dot(cableAxis));
  forceRatio = contest
    ? (strain + 0.12 * Math.max(0, velocity.dot(cableAxis))) / 0.71
    : 0;
  overload = forceRatio > 1 ? overload + h : 0;
  if (overload > 0.16) {
    broken = 0;
    release();
    velocity.setScalar(0);
    tension = 0;
    breakPoint.copy(drum.getWorldPosition(new V())).lerp(hook.position, 0.56);
  }
  const opposing = contest && forceRatio > 0.07;
  braceAge = opposing ? braceAge + h : 0;
  effort = T.MathUtils.damp(
    effort,
    opposing ? Math.min(1, forceRatio * 2) : 0,
    8,
    h,
  );
  const kick = broken < 0 ? 0 : Math.sin(13 * broken) * Math.exp(-4 * broken);
  const brace = effort * (1 - Math.exp(-5 * braceAge));
  const destination = cableAxis.multiplyScalar(
    (opposing ? Math.min(0.46, stretch * 0.52) : 0) -
      0.045 * brace -
      0.29 * kick,
  );
  skidSpeed
    .addScaledVector(destination.sub(skid), 32 * h)
    .multiplyScalar(Math.exp(-7 * h));
  skid.addScaledVector(skidSpeed, h);
  const side = mode === 5 ? Math.sin((t * Math.PI) / 3) : 0;
  const targetZ = baseZ + offset.z;
  const targetX = baseX + offset.x;
  if (mode === 3 && t < 8.25)
    clamp *= 1 - T.MathUtils.smoothstep(offset.length(), 0.02, 0.18);
  state.textContent =
    dig === 1
      ? "● CONCEALED"
      : names[mode].toUpperCase() + "   /   " + t.toFixed(2) + " S";
  if (mode === 3)
    state.textContent = [
      "TRACKING",
      "CAST",
      "ATTACHED",
      "REEL / BACKSTEP",
      "GRIP",
      "CRUSH",
      "RELEASE",
    ][
      t < 1.35
        ? 0
        : t < 1.87
          ? 1
          : t < 2.15
            ? 2
            : pull < 0.938
              ? 3
              : t < 8.25
                ? 4
                : t < 8.92
                  ? 5
                  : 6
    ];
  if (mode === 3 && t < 8.25)
    state.textContent += resisting
      ? " · PULLING BACK"
      : waiting
        ? " · REELING IN"
        : " · DRAG BLOCK";
  if (opposing)
    state.textContent = `BRACING · LINE LOAD ${Math.round(forceRatio * 100)}%`;
  if (broken >= 0) state.textContent = "CHAIN SNAPPED · RECOVERY";
  const tuck = mode === 4 ? ease(0, 1.65) - ease(4.4, 5.95) : 0;
  const rake = tuck * Math.sin(16 * t),
    burst = Math.sin(dig * Math.PI);
  const excavate = mode === 4 ? ease(0, 0.45) - ease(2, 2.75) : 0;
  const dive = mode === 4 ? ease(0.95, 2.65) - ease(4.05, 5.18) : 0;
  const pitch =
    mode === 4
      ? -0.45 * (ease(0.4, 1.45) - ease(1.6, 2.6)) +
        0.31 * (ease(3.95, 4.55) - ease(4.55, 5.35))
      : 0;
  // Measure actual angular velocity including user input, not just clip time.
  const desired =
    mode === 3
      ? -Math.atan2(targetZ - skid.z, targetX + 0.46 * pull - skid.x) *
        ease(0, 0.5)
      : mode === 6
        ? (t * Math.PI) / 3
        : 0;
  if (seeking) facing = desired;
  const error = desired - facing;
  const turn = T.MathUtils.clamp(error * 9, -1.55, 1.55);
  facing += turn * h;
  if (mode === 3 && !seeking)
    gait +=
      (Math.hypot(
        -0.46 * pull + skid.x - body.position.x,
        skid.z - body.position.z,
      ) +
        0.7 * Math.abs(turn * h)) /
      0.34;
  else gait = 2 * t;
  body.rotation.order = "YXZ";
  body.rotation.y = facing;
  body.rotation.z =
    pitch +
    0.102 * load +
    0.052 * effort +
    0.24 * kick +
    0.023 * brace +
    (mode === 1 ? 0.024 * Math.sin(4 * Math.PI * t) : 0);
  body.rotation.x = 0.065 * side + 0.045 * excavate * Math.sin(13 * t);
  body.position.set(
    0.59 * dig - 0.46 * pull + skid.x,
    -0.085 - 0.91 * dive - 0.085 * tuck,
    0.58 * side + skid.z,
  );
  dune.position.y = -0.002;
  dune.position.x = -0.14 + 0.5 * dig;
  dune.visible = mode === 4;
  // Cut the flat ground out beneath the moving sand sandCutout.
  sandCutout.value.set(dune.position.x, dune.visible ? 1 : 0);
  grid.visible = !dune.visible;
  if (dune.visible) {
    profile.forEach(([radius, noise], i) => {
      const x = surface.getX(i),
        z = surface.getZ(i);
      const ridge = Math.exp(-((radius - 0.69 - 0.36 * dig) ** 2) * 34);
      const spoil = Math.exp(
        -((Math.abs(z) - 0.72) ** 2) * 22 -
          (x - 0.65 + 0.3 * Math.sin(11 * t)) ** 2 * 4,
      );
      const wake = Math.exp(-((x + 1.12) ** 2) * 8 - z * z * 2);

      surface.setY(
        i,
        -0.37 * burst * Math.exp(-3 * radius ** 2) +
          0.09 *
            burst *
            Math.sin(19 * radius - 13 * t) *
            Math.exp(-radius * radius * 2) +
          0.32 * excavate * spoil * noise +
          0.28 * dig * wake * noise +
          0.17 * dig * Math.max(0, 1 - radius * radius) * noise +
          0.32 * burst * ridge * noise,
      );
    });
    surface.needsUpdate = true;
    dune.geometry.computeVertexNormals();
  }

  // Anchor the lowest vertex of each mirrored leg independently. The hip
  // stays fixed; stance travel matches the moving floor at 0.64 units/sec.
  grid.position.x = mode === 1 ? -((t * 0.64) % 0.4) : 0;
  for (const leg of legs) {
    const { p, i, s } = leg;
    const limb = p.children[0];
    const depth = -limb.geometry.boundingBox.min.y;
    const phase = (gait + 0.5 * ((i + (s > 0 ? 1 : 0)) % 2)) % 1;
    const swing = Math.max(0, (phase - 0.56) / 0.44);
    const stride =
      mode === 1
        ? 1
        : mode === 5
          ? 0.95 * Math.cos((t * Math.PI) / 3)
          : mode === 3
            ? 0
            : walk
              ? burst
              : 0;
    const travel = 0.64 * 0.5 * 0.56;
    const dx =
      stride *
      travel *
      (0.5 - Math.min(1, phase / 0.56) + swing * swing * (3 - 2 * swing));

    let lift =
      Math.min(1, Math.abs(stride) + Math.abs(turn)) *
      0.048 *
      Math.sin(Math.PI * swing) ** 2;
    // Burial moves the whole rig below the surface, not just its hips.
    const foot = limb.geometry.boundingBox;
    const contact = new V(
      foot.getCenter(new V()).x,
      -depth,
      s > 0 ? foot.max.z : foot.min.z,
    );
    const R = new T.Matrix4().makeRotationFromEuler(body.rotation).elements;
    const step =
      0.28 *
      (0.5 - Math.min(1, phase / 0.56) + swing * swing * (3 - 2 * swing));
    let shift =
        (mode === 5 ? 0 : dx) + turn * step * (p.position.z + contact.z),
      lateral =
        (mode === 5 ? dx : 0) +
        s * 0.075 * tension -
        turn * step * (p.position.x + contact.x);
    if (mode === 3) {
      // World-space foot locks. Step only after the hip actually travels
      // beyond its reach budget, including travel from chassis rotation.
      const yaw = new T.Quaternion().setFromAxisAngle(new V(0, 1, 0), facing);
      const home = contact
        .clone()
        .add(p.position)
        .applyQuaternion(yaw)
        .add(body.position);
      home.y = 0;
      if (seeking || !leg.anchor) {
        leg.anchor = home.clone();
        leg.step = null;
      }
      const distance = home.distanceTo(leg.anchor);
      if (!leg.step && distance > ((i + (s > 0 ? 1 : 0)) % 2 ? 0.131 : 0.092)) {
        const to = home
          .clone()
          .addScaledVector(
            home.clone().sub(leg.anchor).clampLength(0, 0.1),
            0.44,
          );
        leg.step = { start: leg.anchor.clone(), to, u: 0 };
      }
      lift = 0;
      if (leg.step) {
        const step = leg.step;
        step.u = Math.min(1, step.u + h / 0.19);
        leg.anchor.lerpVectors(
          step.start,
          step.to,
          T.MathUtils.smoothstep(step.u, 0, 1),
        );
        lift = 0.045 * Math.sin(Math.PI * step.u);
        if (step.u === 1) leg.step = null;
      }
      const local = leg.anchor
        .clone()
        .sub(home)
        .applyQuaternion(yaw.invert())
        .clampLength(0, 0.21);
      shift = local.x;
      lateral = local.z;
    }
    const reach =
      p.position.y +
      (-0.085 +
        0.002 -
        lift +
        R[1] * (p.position.x + contact.x + shift) +
        R[9] * (p.position.z + contact.z + lateral)) /
        R[5];
    limb.matrixAutoUpdate = false;
    limb.matrix.makeScale(1, reach / depth, 1);
    limb.matrix.elements[4] = -shift / depth;
    limb.matrix.elements[6] = -lateral / depth;
    limb.matrixWorldNeedsUpdate = true;
  }
  tail.rotation.x = tail.rotation.y = 0;
  tail.rotation.z =
    0.045 * Math.sin(t * 3.14) -
    0.62 * aim +
    0.43 * pull * aim +
    0.58 * effort +
    0.72 * kick +
    0.06 * brace -
    1.31 * tuck;

  const dt = Math.abs(t - previous),
    reset = priorMode !== mode || dt > 0.12 || t < previous;
  previous = t;
  priorMode = mode;
  const quad = document.querySelector("#quad").checked;
  const force = hit * clamp;
  for (const { p, s, fingers, hose, support, joint } of arms) {
    support.visible = quad;
    const flex = mode === 7 ? 0.5 - 0.5 * Math.cos(t * Math.PI * 4) : 0;
    joint.rotation.y =
      s *
      (0.02 +
        0.39 * clamp +
        0.122 * force +
        0.18 * tuck +
        0.32 * excavate * Math.sin(13 * t + s));
    p.rotation.set(
      s *
        (mode === 7
          ? 1.1 * Math.sin((t * Math.PI * 2) / 3)
          : 0.32 * clamp + 0.58 * excavate * Math.sin(t * 13 + s)),
      0,
      0,
    );
    fingers.forEach((digit, k) => {
      const open =
        mode === 7
          ? flex
          : mode === 2 || mode === 3
            ? 0.64 * (1 - hit)
            : mode === 4
              ? 0.5 + 0.5 * Math.sin(t * 13 + s)
              : 0.14 + 0.12 * Math.sin(3 * t + k);
      const [yellow, black] = digit.children;
      // Axial roll about each jaw’s local forward axis. Carry the black
      // hinge through the same transform before applying its own opening.
      yellow.rotation.set(
        s * (quad ? 0.16 : 1) * (0.31 * open - 0.36 * force),
        0,
        0,
      );
      black.quaternion.copy(yellow.quaternion);
      black.rotateY(-s * (0.58 * open - 0.17 * force));
      black.position
        .copy(
          new V(0.355, -0.014, s * 0.086).applyQuaternion(yellow.quaternion),
        )
        .add(yellow.position);
      digit.visible = quad || k === 1;
      if (!quad) {
        digit.scale.setScalar(1);
        digit.position.set(0, 0, 0);
        digit.rotation.set(0, 0, 0);
        return;
      }
      digit.scale.set(0.91, 0.42, 0.62);
      const rank = k - 1.5;
      digit.position.y = 0.048 + rank * (0.104 - 0.026 * force) - 0.032 * force;
      digit.rotation.z =
        rank * (0.081 * (1 - clamp) - 0.015 * force) +
        0.024 * Math.sin(t * 3 + k) * (1 - clamp) +
        0.045 * rake;
      digit.rotation.y =
        s * (0.04 * Math.cos(k * 2) * (1 - clamp) + 0.045 * force);
    });
    // Blender BézierCurve.002, mirrored about the chassis centre line.
    const end = fingers[quad ? 2 : 1].children[0].localToWorld(
      new V(0.204, -0.033, s * 0.183),
    );
    const guides = new T.CatmullRomCurve3([
      end,
      ...[
        [0.369, 0.3, 0.927],
        [0.178, 0.231, 0.944],
        [0.116, 0.391, 0.839],
        [0.213, 0.378, 0.657],
      ].map(([x, y, z], i) =>
        joint
          .localToWorld(new V(x - 0.095, y - 0.28, (z - 0.61) * s))
          .lerp(end, i === 0 ? 0.21 : 0),
      ),
    ]).getPoints(20);
    hose(end, guides[20], 0, Math.min(dt, 0.05), guides, reset);
  }
  car.visible = mode === 2 && t < 2.36;
  const breakup = mode === 3 ? 8.92 : 2.36;
  debris.visible =
    (mode === 2 || mode === 3) && t >= breakup && t < breakup + 2.84;
  if (debris.visible) {
    (mode === 3 ? fragments : cells).forEach(({ x, y, z }, i) => {
      const age = Math.max(
        0,
        t - breakup - Math.abs(x) * 1.35 - (0.14 * (i % 11)) / 11,
      );
      const radius = 1 - Math.exp(-age * 1.8);
      const squash = mode === 3 ? 0 : hit * Math.exp(-x * x * 16);
      piece.position.set(
        (mode === 3 ? 0.27 : car.position.x) +
          x +
          radius * (x * 1.45 + 0.21 * Math.sin(i * 17)),
        Math.max(
          0.024,
          y * (1 - 0.38 * squash) +
            age * (0.5 + (1.25 * (i % 17)) / 17) -
            2.6 * age * age,
        ),
        z * (1 - 0.55 * squash) + radius * (z * 2 + 0.19 * Math.cos(i * 7)),
      );
      piece.rotation.set(radius * (i % 5), radius * (i % 7), radius * 3);
      piece.scale.setScalar(
        1 - T.MathUtils.smoothstep(age, 0.61, 1.48 + (0.6 * (i % 13)) / 13),
      );
      piece.updateMatrix();
      debris.setMatrixAt(i, piece.matrix);
    });
    debris.instanceMatrix.needsUpdate = true;
  }
  block.visible = mode === 3 && t < breakup;
  block.position.set(targetX, 0, targetZ);
  block.rotation.y = body.rotation.y;
  const a = drum.getWorldPosition(new V()),
    target = block.localToWorld(new V(-0.21, 0.34, 0));

  const dir =
    mode === 3
      ? target.clone().sub(a).normalize()
      : new V(1, -0.24, 0).applyQuaternion(body.quaternion).normalize();
  hook.quaternion.setFromUnitVectors(new V(1, 0, 0), dir);
  const socket = a.clone().addScaledVector(dir, 0.14);
  hook.position
    .copy(socket)
    .lerp(target.clone().addScaledVector(dir, -0.1), shot);
  hook.position.y += 0.17 * Math.sin(shot * Math.PI);

  const end = hook.position.clone(),
    stub = end.clone();
  if (broken >= 0) {
    const retract = T.MathUtils.smoothstep(broken, 0, 0.46);
    end.lerpVectors(breakPoint, socket, retract);
    stub.lerp(breakPoint, 1 - retract * 0.72);
    stub.y = Math.max(0.015, stub.y - 4 * broken ** 2);
  }
  loose(
    stub,
    hook.position,
    stub.distanceTo(hook.position) + 0.02,
    h,
    null,
    broken < 0 || broken === 0,
    broken >= 0,
  );
  // Keep the last wrap tangent to the outgoing cable as it traverses the axle.
  const relative = tail.worldToLocal(end.clone()).sub(drum.position);
  const radial = Math.hypot(relative.x, relative.y);
  const tangent =
    Math.atan2(relative.y, relative.x) -
    Math.acos(Math.min(1, radius / Math.max(0.001, radial)));
  const slack = 0.09 * shot * (1 - load);
  const paid = Math.max(
    0,
    Math.sqrt(Math.max(0, radial ** 2 - radius ** 2) + relative.z ** 2) +
      slack -
      0.11,
  );
  const turns = T.MathUtils.clamp(wraps - paid / turnLength, 0.1, wraps);
  const count = Math.round((samples * turns) / wraps);
  winding.setDrawRange(0, count * 10 * 6);
  drum.rotation.z = tangent - 2 * Math.PI * turns;
  const exit = drum.localToWorld(coilPoint(turns));
  rope(exit, end, end.distanceTo(exit) + slack, h, null, reset);
  readout.textContent = `${paid.toFixed(2)} m OUT · ${turns.toFixed(1)} TURNS`;

  grains.forEach((g, i) => {
    const u = (t * 1.94 + i * 0.127) % 1,
      sign = i % 2 ? 1 : -1;
    if (mode === 3) {
      // Low sprays of sand at the dragging feet.
      const strength = Math.min(1, skidSpeed.length() * 2);
      g.visible = strength > 0.06 && i < 112;
      if (g.visible) {
        const age = (gait * 1.7 + i * 0.371) % 1;
        const leg = legs[i % legs.length];
        g.position.copy(leg.p.position);
        g.position.z = leg.s * (0.62 + (0.11 * (i % 5)) / 5);
        g.position.x -= age * 0.27;
        body.localToWorld(g.position);
        g.position.y = 0.008 + Math.sin(age * Math.PI) * 0.085 * strength;
        g.scale.setScalar(0.59 * strength * (1 - age));
      }
      return;
    }
    g.visible = mode === 4 && (excavate > 0.01 || burst > 0.01);
    const power = t < 3 ? excavate : burst;
    const theta = i * 2.4;
    g.position.set(
      t < 3
        ? 0.79 +
            0.24 * Math.sin(13 * t - 6 * u + sign) -
            u * (0.85 + (i % 7) * 0.12)
        : 0.38 + Math.cos(theta) * u * 1.63,
      power * Math.sin(u * Math.PI) * (0.22 + (i % 13) * 0.047),
      t < 3
        ? sign * (0.43 + u * (0.35 + (i % 9) * 0.081))
        : Math.sin(theta) * u * 1.22,
    );
    g.scale.setScalar(power * (1 - u * 0.6));
  });
  camera.fov = mode === 3 ? 47 : 36;
  camera.updateProjectionMatrix();
  controls.update();
  r.render(scene, camera);
  if (mode === 3 && winchCam.checked) {
    const w = Math.round(Math.min(innerWidth * 0.26, innerHeight * 0.34)),
      height = Math.round(w * 0.78);
    const x = Math.round(innerWidth * 0.96) - w,
      y = Math.round(innerHeight * 0.95) - height - 62;
    closeup.aspect = w / height;
    closeup.updateProjectionMatrix();
    closeup.position
      .copy(a)
      .add(new V(0.51, 0.36, 0.18).applyQuaternion(body.quaternion));
    closeup.lookAt(a);
    r.setScissor(x, y, w, height);
    r.setViewport(x, y, w, height);
    r.setScissorTest(true);
    r.render(scene, closeup);
    r.setScissorTest(false);
    r.setViewport(0, 0, innerWidth, innerHeight);
  }
});
