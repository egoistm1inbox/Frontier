import { convoy } from "./convoy.js?v=35";
import { traffic } from "./rexCars.js?v=34";
import { footPose, actionPose } from "./rexMotion.js?v=32";
import { T, V, node, scene, r, controls, camera, grid } from "./stage.js?v=27";
// Trex12.blend1 / Scene.003 / Trex final only. Blender Y points down the tail.
const [[model], [crest, palette]] = await Promise.all(
  ["trex.json", "crest.json?v=27"].map(async (path) =>
    (await fetch(path)).json(),
  ),
);
const body = node(scene),
  skull = node(body, 0, 0, 0);
body.scale.setScalar(1.43);
body.position.set(-1.26, 0.014, 0);
scene.fog.density = 0.052;
const smooth = T.MathUtils.smoothstep,
  parts = [];
for (const [name, [vertices, faces, mats]] of Object.entries({
  ...model,
  ...crest,
})) {
  const g = new T.BufferGeometry(),
    rest = [],
    indices = [],
    colors = [],
    refs = new Map(),
    weights = [];
  const spike = name.startsWith("Crest");
  for (const [a, b, c, k] of faces)
    for (const i of [a, b, c]) {
      const key = i + ":" + k;
      if (!refs.has(key)) {
        refs.set(key, refs.size);
        const [l, x, y] = vertices[i],
          z = l - 1.038;
        rest.push(x, y, z);
        colors.push(...(palette[mats[k]] || [0.09, 0.09, 0.09]));
        const leg =
          (name === "Plane" || name === "Plane.098" || name === "Plane.100") &&
          x > 0.46 &&
          x < 1.15
            ? y < 0.36
              ? 1
              : (1 - smooth(y, 0.48, 0.76)) *
                smooth(x, 0.46, 0.65) *
                smooth(Math.abs(z), 0.025, 0.086)
            : 0;
        const mandible =
          (name === "Plane.110"
            ? y < 0.805 + 0.16 * x
            : y < 0.816 + 0.24 * x) &&
          x < 0.012 &&
          y > 0.51;
        weights.push([
          leg,
          1 - smooth(x, 0.045, 0.41),
          mandible ? 1 : 0,
          smooth(x, 0.94, 2.36),
          z > 0 ? 1 : -1,
        ]);
      }
      indices.push(refs.get(key));
    }
  g.setIndex(indices);
  g.setAttribute("position", new T.Float32BufferAttribute(rest, 3));
  g.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  const mesh = new T.Mesh(
    g,
    new T.MeshStandardMaterial({
      vertexColors: true,
      side: T.DoubleSide,
      flatShading: true,
      roughness: 0.65,
    }),
  );
  mesh.name = name;
  mesh.castShadow = true;
  mesh.frustumCulled = false;
  body.add(mesh);
  parts.push({ mesh, rest, weights, spike });
}
loadPanel.innerHTML =
  '<label><input style="width:auto" id="spines" type="checkbox" checked> Dorsal spikes</label>';
document.querySelector("#spines").onchange = (e) =>
  parts.forEach(({ mesh, spike }) => {
    if (spike) mesh.visible = e.target.checked;
  });
const glow = node(skull, -0.31, 0.76, 0, new T.PointLight(0xff5809, 0, 1.1));
const cv = document.createElement("canvas");
cv.width = cv.height = 96;
const ctx = cv.getContext("2d"),
  grad = ctx.createRadialGradient(48, 48, 0, 48, 48, 48);
grad.addColorStop(0, "white");
grad.addColorStop(0.4, "#ffffff88");
grad.addColorStop(1, "#ffffff00");
ctx.fillStyle = grad;
ctx.fillRect(0, 0, 96, 96);
const texture = new T.CanvasTexture(cv),
  flames = Array.from({ length: 210 }, () =>
    node(
      skull,
      0,
      0,
      0,
      new T.Sprite(
        new T.SpriteMaterial({
          map: texture,
          transparent: true,
          depthWrite: false,
        }),
      ),
    ),
  );
let mode = 0,
  t = 0,
  run = true,
  rate = 1,
  last = performance.now();
const cars = traffic(body);
const hunt = convoy(body, parts);
const names = [
  "Idle",
  "Walk",
  "Run",
  "Roar",
  "Bite",
  "Fire sweep",
  "Fire roar",
  "Low burn",
  "Burst fire",
  "Chase car",
  "Tail strike",
  "Stomp",
  "Solo hunt",
  "Pack ambush",
];
function btn(text, action) {
  const b = document.createElement("button");
  buttons.append(b);
  b.textContent = text;
  b.onclick = action;
  return b;
}
function view(detail = false) {
  if (!detail && (mode >= 9 || mode === 5 || mode === 8)) {
    const [x, y, z, cx, cy] = [
      [-3.42, 1.13, 6.48, -1.02, 0.36],
      [3.8, 2.86, 4.25, 1.03, 0.12],
      [-1.37, 0.9, 3.08, -0.43, 0.19],
      [-2.34, 1.48, 5.62, -1.12, 0.69],
      [-2.35, 3.68, 6.8, -1.08, 0.66],
    ][Math.max(0, mode - 9)];
    controls.target.set(cx, cy, 0);
    camera.position
      .set(x, y, z)
      .sub(controls.target)
      .multiplyScalar(Math.max(1, 1.4 / camera.aspect))
      .add(controls.target);
    controls.update();
    return;
  }
  const fire = mode >= 5;
  controls.target.set(
    detail ? -1.46 : fire ? -0.72 : 0,
    detail ? 1.19 : mode === 6 ? 1.23 : 0.82,
    0,
  );
  camera.position
    .set(
      detail ? -2.33 : fire ? -2.95 : -3.34,
      detail ? 1.52 : 1.96,
      detail ? 1.58 : fire ? 6.85 : 5.36,
    )
    .sub(controls.target)
    .multiplyScalar(Math.max(1, 1.48 / camera.aspect))
    .add(controls.target);
  controls.update();
}
names.forEach((name, i) =>
  btn(name, () => {
    mode = i;
    seek.hidden = i >= 12;
    t = 0;
    run = true;
    play.textContent = "Ⅱ Pause";
    Array.from(buttons.children).forEach((b, j) =>
      b.classList.toggle("on", i === j),
    );
    view();
  }),
);
btn("Skull", () => view(true));
btn("Full body", () => view());
btn("Side", () => {
  controls.target.set(0, 0.8, 0);
  camera.position.set(0, 0.89, 5.5);
  controls.update();
});
btn("Footwork", () => {
  if (mode !== 1 && mode !== 2) buttons.children[1].click();
  controls.target.set(-0.16, 0.22, 0);
  camera.position.set(-0.35, 0.56, 2.65);
  controls.update();
});
buttons.children[13].click();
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
// Build a rolling-contact table from the actual plantar outline. At each
// angle the lowest vertex is the instantaneous pivot. Integrate its height
// to obtain no-slip fore/aft movement as support shifts onto the claws.
const sole = model.Plane[0]
  .filter(([l, x, y]) => l > 1.038 && y < 0.085)
  .map(([, x, y]) => [x - 0.87, y - 0.06]);
const support = [],
  roll = [];
for (let i = -200; i <= 1500; i++) {
  const a = i * 0.001;
  support[i + 200] = -Math.min(
    ...sole.map(([x, y]) => x * Math.sin(a) + y * Math.cos(a)),
  );
}
roll[200] = 0;
for (const sign of [-1, 1])
  for (let i = 200 + sign; i >= 0 && i < support.length; i += sign)
    roll[i] = roll[i - sign] - sign * 0.0005 * (support[i] + support[i - sign]);
function sample(table, a) {
  const f = 200 + 1000 * a,
    i = Math.floor(f);
  return T.MathUtils.lerp(table[i], table[i + 1], f - i);
}
r.setAnimationLoop((now) => {
  if (run) {
    t += Math.min(0.1, (now - last) / 1000) * rate;
    if (mode < 12) t %= 6;
  }
  last = now;
  seek.value = t * 100;
  const pulse = (a, b, c, d) => ease(a, b) - ease(c, d);
  const low = mode === 7 ? pulse(0.28, 1.44, 4.53, 5.68) : 0;
  const lock = mode === 5 || mode === 8 || mode === 9;
  const burst =
    mode === 8
      ? pulse(0.36, 0.99, 1.97, 2.63) + pulse(3.08, 3.75, 4.92, 5.69)
      : 0;
  const fire =
    mode === 9
      ? pulse(1.21, 1.96, 4.35, 5.09)
      : mode === 5
        ? pulse(0.54, 1.42, 4.63, 5.51)
        : mode === 6
          ? pulse(1.12, 1.54, 2.59, 3.28) + 0.65 * pulse(3.65, 3.96, 4.14, 4.67)
          : mode === 7
            ? pulse(1.33, 1.84, 4.11, 4.64)
            : burst;
  const calling = mode === 3 || mode === 6;
  const biting = mode === 4;
  const windup = mode === 5 ? pulse(0.14, 0.87, 0.93, 1.42) : 0;
  const { target, roadX, roadZ } = cars(mode, t, ease, lock, fire);
  // Reserve screen space below the contact plane for the wrapping controls.
  const inset =
    mode >= 9 || lock
      ? Math.max(0, buttons.parentElement.getBoundingClientRect().height * 0.5)
      : 0;
  if (inset)
    camera.setViewOffset(
      innerWidth,
      innerHeight,
      0,
      inset,
      innerWidth,
      innerHeight,
    );
  else if (camera.view?.enabled) camera.clearViewOffset();
  const striking = mode === 10,
    stomp = mode === 11;
  const sweep = striking
    ? -0.95 * pulse(0.12, 1.24, 1.38, 1.89) +
      1.05 * pulse(1.38, 1.89, 2.04, 3.32)
    : 0;
  const drop = striking ? 0.55 * pulse(0.83, 1.48, 1.85, 2.65) : 0;
  const lift = stomp
    ? pulse(0.46, 1.22, 1.42, 1.65) + 0.74 * pulse(2.36, 2.87, 3.05, 3.8)
    : 0;
  const plant = stomp ? pulse(0.74, 1.33, 2.71, 3.54) : 0;
  // Every actor solves its own joints into separate position buffers.
  function pose(parts, skull, mode, goal, agent) {
    const local = agent?.action ? agent.age : 0;
    const envelope = (a, b, c, d) => smooth(local, a, b) - smooth(local, c, d);
    const walking = mode === 1;
    const moving = mode >= 12 || mode === 1 || mode === 2 || mode === 9,
      fast = mode >= 12 || mode === 2 || mode === 9,
      cycle = agent ? agent.cycle : t * (fast ? 7 / 6 : walking ? 0.5 : 2 / 3),
      phase = cycle * Math.PI * 2,
      clock = (t * Math.PI) / 3;
    const stance = fast ? 0.34 : 0.59,
      distance = fast ? 15.2 / (7 * 1.43) : 3.6 / (3 * 1.43);
    const sway = moving ? Math.sin(phase - (walking ? 0.31 : 0.35)) : 0;
    // Minimum hip height just after contact, highest over the planted foot.
    const transfer = phase * 2 - 0.61;
    let bob =
      (moving
        ? fast
          ? -0.045 - 0.054 * Math.cos(phase * 2 - 2.02)
          : -0.009 - 0.016 * Math.cos(transfer) - 0.003 * Math.cos(2 * transfer)
        : 0.008 * Math.sin(clock * 2)) -
      0.066 * windup -
      0.029 * fire -
      0.097 * low;
    let heave =
      (fast ? -0.044 : 0) +
      0.069 * windup -
      0.033 * fire +
      0.047 * burst -
      0.054 * low +
      (walking ? 0.006 * Math.sin(transfer) : 0.012 * sway);
    let lean =
      -(fast ? 0.045 : 0.021) * sway + 0.017 * Math.sin(clock) * !moving;
    let pitch = walking
      ? 0.049 + 0.013 * Math.sin(transfer - 0.5)
      : 0.047 * Math.sin(clock * 2) +
        0.18 * windup -
        0.121 * fire +
        0.49 * low +
        0.047 * burst +
        (moving ? 0.052 * Math.cos(phase * 2 - 0.94) : 0);
    let yaw = walking
      ? 0.019 * Math.sin(phase - 0.82) + 0.012 * Math.sin(clock)
      : (moving ? 0.062 * sway : 0.17 * Math.sin(clock)) +
        (mode === 5 ? 0.46 : 0.17) * fire * Math.sin(clock * 2);
    let gape = walking
      ? -0.237 + 0.009 * Math.sin(clock * 2)
      : -0.174 + 0.105 * windup + 0.331 * fire + 0.032 * Math.sin(clock * 4);
    let drive = 0.234 * low,
      neck = 0;
    if (calling || biting) {
      ({
        bob,
        heave,
        pitch,
        yaw,
        gape,
        neck,
        chest: drive,
      } = actionPose(biting ? (t * 2) % 6 : t, biting));
      if (biting) {
        const u = t % 3;
        yaw +=
          (t < 3 ? 1 : -1) *
          (0.51 * smooth(u, 0.12, 0.62) -
            0.84 * smooth(u, 0.69, 0.96) +
            0.33 * smooth(u, 1.25, 2.15));
        bob -= 0.034;
      }
      if (calling) {
        const strain = pulse(1.42, 1.77, 3.46, 4.01);
        gape += strain * 0.018 * Math.sin(22 * t);
        pitch += strain * 0.013 * Math.sin(12 * t);
        gape = Math.max(gape, -0.27 + 0.59 * fire);
      }
    } else if (fast) {
      // Compression before extension. The neck stabilises while the pelvis drops.
      bob = -0.049 - 0.048 * Math.cos(phase * 2 - 1.92);
      drive = 0.115 + 0.03 * Math.sin(phase * 2 - 0.72);
      pitch = 0.024 + 0.032 * Math.sin(phase * 2 - 1.2);
      yaw = 0.024 * sway;
      gape = -0.196 + 0.018 * Math.cos(phase * 2);
    } else if (walking) {
      drive = 0.018 * Math.sin(phase * 2 - 0.7);
    }
    if (stomp) {
      lean = -0.108 * lift;
      bob = 0.032 * lift - 0.089 * pulse(1.44, 1.7, 1.93, 2.75);
      pitch = 0.25 * plant;
      yaw = 0.21 * plant;
    }
    if (striking) {
      yaw = -0.44 * sweep;
      bob = -0.062 * pulse(0.21, 1.22, 1.9, 3);
      pitch = -0.11 * sweep;
    }
    if (lock) {
      const forward = 0.16 + heave - target.x,
        side = target.z - lean;
      yaw = Math.atan2(side, forward);
      drive = 0.095 + 0.054 * fire;
      pitch =
        Math.atan2(
          0.84 + bob - 0.71 * drive - 0.058,
          Math.hypot(forward, side),
        ) - 0.092;
      gape = -0.16 + 0.44 * Math.min(1, fire * 1.7);
    }
    const reach = mode === 13 ? envelope(0.04, 0.39, 0.63, 0.93) : 0;
    if (agent) {
      const spin = agent.action === "spin";
      const dive = mode === 12 ? envelope(0, 0.41, 0.51, 0.93) : 0;
      const side = T.MathUtils.clamp(goal.z, -0.55, 0.55);
      yaw =
        Math.atan2(side, Math.max(0.36, 0.18 - goal.x)) *
        (1 - smooth(local, 0.5, 0.92));
      if (spin)
        yaw =
          agent.sign *
          (-0.48 * envelope(0.02, 0.26, 0.28, 0.46) +
            1.06 * envelope(0.28, 0.52, 0.58, 1.12));
      pitch = 0.18 + 0.69 * dive + 0.2 * reach;
      drive = 0.11 + 0.39 * dive + 0.09 * reach;
      if (agent.action === "bite")
        gape = -0.2 + 0.69 * envelope(0.02, 0.3, 0.37, 0.47);
      const centre =
        0.84 - 0.71 * drive - 0.358 * Math.sin(pitch) - 0.095 * Math.cos(pitch);
      bob += (0.075 - centre - bob) * dive;
      heave +=
        T.MathUtils.clamp(
          goal.x -
            0.16 +
            (0.358 * Math.cos(pitch) - 0.095 * Math.sin(pitch)) *
              Math.cos(yaw) -
            heave,
          -0.16,
          0.15,
        ) * dive;
      lean -= 0.08 * reach;
      bob +=
        0.047 * envelope(0.01, 0.26, 0.34, 0.46) -
        0.064 * envelope(0.34, 0.49, 0.57, 0.81);
    }
    const cg = Math.cos(gape),
      sg = Math.sin(gape);
    // The mouth emitter shares the head transform, including lateral sweeps.
    skull.rotation.set(0, yaw, pitch, "YXZ");
    const pivot = new V(0.16, 0.84, 0);
    skull.position
      .copy(pivot)
      .sub(pivot.clone().applyQuaternion(skull.quaternion));
    skull.position.x += heave;
    skull.position.y += bob;
    skull.position.z += lean;
    const R = skull.matrix.makeRotationFromQuaternion(
      skull.quaternion,
    ).elements;
    // Solve the knee from the hip and hock, then blend rigid segment transforms
    // across each joint. Toe travel cancels ground travel throughout stance.
    const steps = [0, 0.5].map((offset) => {
      const q = (cycle + offset) % 1;
      let { ankleAngle, toe, clearance, progress } = moving
        ? footPose(q, fast)
        : { ankleAngle: 0.507, toe: 0, clearance: 0, progress: 0 };
      const sideSign = offset ? 1 : -1;
      if (biting || striking) ankleAngle += sideSign * 0.21;
      if (stomp && offset) {
        ankleAngle += 0.37 * plant;
        toe = 0.24 * lift;
        clearance = 0.23 * lift + 0.019 * plant;
      }
      if (mode === 13 && offset) {
        toe *= 1 - reach;
        ankleAngle += 0.22 * reach;
        clearance =
          clearance * (1 - reach) +
          0.225 * envelope(0.01, 0.27, 0.36, 0.48) +
          0.021 * reach;
      }
      const travel = moving ? distance * (q - stance / 2 - progress) : 0;
      // Roll about the claw during contact only, then let the ankle continue
      // travelling back as the toes fold underneath it.
      const pivotRoll = sample(roll, Math.min(toe, fast ? 0.576 : 0.367));
      let fx = moving
        ? (fast ? 0.796 : 0.806) + travel + pivotRoll
        : 0.87 -
          (biting || striking
            ? 0.146 * sideSign
            : stomp && offset
              ? (0.79 - target.x) * plant
              : 0);
      if (mode === 13 && offset)
        fx += reach * (T.MathUtils.clamp(goal.x + 0.08, 0.32, 1.1) - fx);
      const fy = sample(support, toe) - 0.010244 + clearance;
      const ax = fx + Math.hypot(0.1, 0.18) * Math.sin(ankleAngle),
        ay = fy + Math.hypot(0.1, 0.18) * Math.cos(ankleAngle);
      const hx = 0.82 + heave,
        hy = 0.73 + bob,
        dx = ax - hx,
        dy = ay - hy,
        L = Math.hypot(dx, dy);
      const along = (L * L + 0.287 ** 2 - 0.376 ** 2) / (2 * L),
        side = Math.sqrt(Math.max(0, 0.287 ** 2 - along ** 2));
      const kx = hx + (dx * along + dy * side) / L,
        ky = hy + (dy * along - dx * side) / L;
      function segment(x, y, X, Y, a) {
        const c = Math.cos(a),
          s = Math.sin(a);
        return [c, s, X - c * x + s * y, Y - s * x - c * y];
      }
      return [
        segment(0.87, 0.06, fx, fy, toe),
        segment(0.87, 0.06, fx, fy, Math.atan2(0.1, 0.18) - ankleAngle),
        segment(
          0.97,
          0.24,
          ax,
          ay,
          Math.atan2(ay - ky, ax - kx) - Math.atan2(-0.24, 0.29),
        ),
        segment(
          0.82,
          0.73,
          hx,
          hy,
          Math.atan2(ky - hy, kx - hx) - Math.atan2(-0.25, -0.14),
        ),
      ];
    });
    // Rotate hip-to-shoulder and shoulder-to-skull links in sequence.
    const reachX =
      0.4 * (1 - Math.cos(drive)) -
      0.11 * Math.sin(drive) +
      0.26 * (1 - Math.cos(drive + neck));
    const reachY =
      -0.4 * Math.sin(drive) +
      0.11 * (Math.cos(drive) - 1) -
      0.26 * Math.sin(drive + neck);
    const articulated = calling || biting;
    if (articulated) {
      skull.position.x += reachX;
      skull.position.y += reachY;
    }
    const stabilise =
      mode === 12 ? 0 : moving ? -0.58 * (bob + (fast ? 0.049 : 0.009)) : 0;
    if (!articulated) skull.position.y += stabilise - drive * 0.71;
    for (const { mesh, rest, weights } of parts) {
      const pos = mesh.geometry.attributes.position;
      for (let i = 0; i < weights.length; i++) {
        const [leg, head, lower, tail, s] = weights[i];
        let x = rest[i * 3],
          y = rest[i * 3 + 1],
          z = rest[i * 3 + 2];
        if (lower) {
          const dx = x - 0.005,
            dy = y - 0.8;
          x = 0.005 + cg * dx - sg * dy;
          y = 0.8 + sg * dx + cg * dy;
        }
        const dx = x - 0.16,
          dy = y - 0.84;
        let X = x + heave + head * ((R[0] - 1) * dx + R[4] * dy + R[8] * z);
        let Y = y + bob + head * (R[1] * dx + (R[5] - 1) * dy);
        let Z = z + lean + head * (R[2] * dx + R[6] * dy + (R[10] - 1) * z);
        const chestWeight = 1 - leg;
        const lever = T.MathUtils.clamp(x - 0.82, -0.71, 0.92);
        if (articulated) {
          X +=
            head * reachX -
            (1 - head) *
              Math.sin(drive) *
              (y - 0.73) *
              chestWeight *
              (1 - tail);
          Y +=
            head * reachY + (1 - head) * Math.sin(drive) * lever * chestWeight;
        } else {
          Y +=
            drive * lever * chestWeight + stabilise * smooth(0.65 - x, 0, 0.49);
          X -= drive * (y - 0.73) * chestWeight * (1 - head) * (1 - tail);
        }
        if (moving) {
          const lag = phase - tail * 1.65;
          Z +=
            tail * (fast ? 0.13 : 0.082) * Math.sin(lag + 0.42) -
            lean * 0.62 * head;
          Y += tail * (fast ? 0.049 : 0.026) * Math.cos(2 * phase - tail * 2.1);
          // Opposing pelvic and shoulder rotation around the vertical axis.
          X +=
            sway * z * (0.18 * smooth(y, 0.34, 0.65) - 0.3 * head) * (1 - tail);
        } else {
          const wave = clock * 2 - tail * 2.6;
          Z += tail * (0.095 * Math.sin(wave) - yaw * 0.63);
          Y += tail * (0.052 * Math.cos(wave) - 0.36 * drive + 0.07 * windup);
        }
        if (striking && x > 1) {
          const dx = x - 1,
            dy = y - 0.76;
          const reach = dx * Math.cos(drop) + dy * Math.sin(drop);
          const w = smooth(x, 1, 1.25);
          X +=
            w * (1 + heave + reach * Math.cos(sweep) - z * Math.sin(sweep) - X);
          Y += w * (0.76 + bob + dy * Math.cos(drop) - dx * Math.sin(drop) - Y);
          Z += w * (lean + reach * Math.sin(sweep) + z * Math.cos(sweep) - Z);
        }
        if (leg) {
          const chain = steps[s > 0 ? 1 : 0];
          const j = y < 0.15 ? 0 : y < 0.36 ? 1 : 2;
          const h = [0.074, 0.24, 0.48][j],
            blend = j === 0 ? 0.021 : 0.039,
            w = smooth(y, h - blend, h + blend);
          const A = chain[j],
            B = chain[j + 1];
          const tx =
            (1 - w) * (A[0] * x - A[1] * y + A[2]) +
            w * (B[0] * x - B[1] * y + B[2]);
          const ty =
            (1 - w) * (A[1] * x + A[0] * y + A[3]) +
            w * (B[1] * x + B[0] * y + B[3]);
          X += (tx - X) * leg;
          Y += (ty - Y) * leg;
          Z -= lean * leg;
          if (biting || striking)
            Z += s * 0.055 * leg * (1 - smooth(y, 0.16, 0.62));
          if (stomp && s > 0)
            Z += plant * (target.z - 0.158) * leg * (1 - smooth(y, 0.15, 0.59));
          if (mode === 13 && s > 0)
            Z += reach * (goal.z - 0.158) * leg * (1 - smooth(y, 0.15, 0.59));
          if (walking) Z -= s * 0.012 * leg * (1 - smooth(y, 0.17, 0.48));
        }
        pos.setXYZ(i, X, Y, Z);
      }
      pos.needsUpdate = true;
    }
    return moving ? (cycle * distance * 1.43) % 0.4 : 0;
  }
  const activity = hunt(mode, t, skull, pose);
  grid.position.x =
    mode >= 12 ? ((t * 15.2) / 6) % 0.4 : pose(parts, skull, mode);
  grid.position.z = mode === 9 ? roadZ % 0.4 : 0;
  if (mode === 9) grid.position.x = roadX % 0.4;
  const aim = lock
    ? target
        .clone()
        .setY(0.066)
        .sub(skull.position)
        .applyQuaternion(skull.quaternion.clone().invert())
    : null;
  glow.intensity = fire * 0.7;
  flames.forEach((p, i) => {
    p.visible = fire > 0.01;
    if (!p.visible) return;
    const u = (t * (lock ? 1 : 1.84) + i * 0.618) % 1,
      a = i * 31 + t * 4,
      d = (0.07 + 0.74 * u) * Math.sin(i * 73),
      spark = i % 6 === 0;
    p.position.set(
      -0.21 - u * 1.53 * fire,
      0.77 - u * 0.25 * fire + Math.sin(a) * d * 0.26 + u * u * 0.115,
      Math.cos(a) * d * 0.26,
    );
    if (aim) {
      const along = Math.min(1, u * 1.09) * Math.min(1, fire * 1.55);
      p.position.set(-0.21, 0.77, 0).lerp(aim, along);
      p.position.y += Math.sin(a) * d * 0.105;
      p.position.z += Math.cos(a) * d * 0.17;
    }
    if (low > 0) {
      const ground = skull.localToWorld(p.position.clone());
      if (ground.y < 0.05) {
        ground.x -= (0.05 - ground.y) * 0.75;
        ground.y = 0.05 + 0.105 * Math.abs(Math.sin(a));
        ground.z += d * 0.36;
        p.position.copy(skull.worldToLocal(ground));
      }
    }
    p.scale.setScalar((spark ? 0.018 : 0.088 + u * 0.21) * fire);
    p.material.color.setHSL(
      spark ? 0.11 : 0.158 - 0.15 * u,
      1,
      0.72 - 0.31 * u,
    );
    p.material.opacity = (1 - u ** 3) * fire * (spark ? 1 : 0.62);
  });
  state.textContent =
    names[mode].toUpperCase() +
    (activity ? " · " + activity + " / " : lock ? " · TARGET LOCK / " : " / ") +
    t.toFixed(2) +
    " S";
  controls.update();
  r.render(scene, camera);
});
