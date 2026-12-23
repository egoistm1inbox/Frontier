import { T, V, node, scene, grid, r, controls, camera } from "./stage.js?v=49";
import { car } from "./rexCars.js?v=34";
import { refineHippoJaw, hippoLipKey, hippoMouthDrivers } from "./hippoJaw.js?v=70";
import { hippoDriveStep, hippoFootPose, hippoMouthStep, hippoContactStep, hippoBiteApproach, HIPPO_WALK_SPEED, HIPPO_CHARGE_SPEED } from "./hippoMotion.js?v=70";
// HIPOPOTAMO/model.dae: indexed position, UV, source geometry ID and jaw weight.
const [file, weights, map] = await Promise.all([
  fetch("hippo.bin?v=52").then((x) => x.arrayBuffer()),
  fetch("hippo.weights?v=52")
    .then((x) => x.arrayBuffer())
    .then((b) => new Uint8Array(b)),
  new T.TextureLoader().loadAsync("hippo.jpg"),
]);
const count = new Uint32Array(file, 0, 1)[0],
  rest = new Float32Array(file, 4, count * 7),
  indices = new Uint32Array(file, 4 + count * 28);
const geometry = new T.BufferGeometry(),
  pos = new T.BufferAttribute(new Float32Array(count * 3), 3),
  uv = new T.BufferAttribute(new Float32Array(count * 2), 2),
  color = new T.BufferAttribute(new Float32Array(count * 3), 3);
scene.fog.density = 0.037;
map.colorSpace = T.SRGBColorSpace;
geometry.setIndex(new T.BufferAttribute(indices, 1));
geometry.setAttribute("position", pos);
geometry.setAttribute("uv", uv);
geometry.setAttribute("color", color);
const mats = [
  new T.MeshStandardMaterial({ map, side: T.DoubleSide, roughness: 0.71 }),
  new T.MeshStandardMaterial({
    vertexColors: true,
    side: T.DoubleSide,
    roughness: 0.46,
  }),
];
for (let start = 0, i = 3; i <= indices.length; i += 3) {
  const mapped = rest[indices[start] * 7 + 5] === 9;
  if (i === indices.length || mapped !== (rest[indices[i] * 7 + 5] === 9)) {
    geometry.addGroup(start, i - start, mapped ? 0 : 1);
    start = i;
  }
}
const model = new T.Mesh(geometry, mats);
model.scale.setScalar(0.057);
model.frustumCulled = false;
model.castShadow = true;
scene.add(model);
const smooth = T.MathUtils.smoothstep,
  { sin, cos, PI } = Math;
const rig = [];
if (weights.length !== count * 10) throw Error("Hippo mask mismatch");
const jawWeights = refineHippoJaw(rest, indices, weights);
for (let i = 0; i < count; i++) {
  const [x, y, z, u, v, id] = rest.subarray(i * 7, i * 7 + 7);
  uv.setXY(i, u, v);
  const c = new T.Color(
    id <= 6
      ? 0x160f0d
      : id <= 8
        ? 0x734541
        : id === 10 || id >= 42
          ? 0x9f4647
          : 0xffebc6,
  );
  color.setXYZ(i, c.r, c.g, c.b);
  const [head, snout, lower, front, back, tail, corner, chin, joint, toe] =
    Array.from(weights.subarray(i * 10, i * 10 + 10), (v) => v / 255);
  const rear = back > 0,
    leg = front + back;
  rig.push({
    x,
    y,
    z,
    lower: jawWeights[i],
    head,
    snout,
    corner,
    chin,
    joint,
    toe,
    ear: id === 7 ? 1 : id === 8 ? -1 : 0,
    tongue: id === 10,
    leg,
    index: (rear ? 2 : 0) + (z > 0 ? 1 : 0),
    tail,
  });
}
// Measure the support points directly from the fully painted toe vertices.
const footCenters = Array.from({ length: 4 }, () => ({ x: 0, y: 0, z: 0, count: 0 }));
for (const v of rig) {
  if (v.leg < 0.99 || v.toe < 0.96 || v.y >= 1) continue;
  const c = footCenters[v.index]; c.x += v.x; c.y += v.y; c.z += v.z; c.count++;
}
for (const c of footCenters) {
  if (!c.count) throw Error("Hippo toe support mask is empty");
  c.x /= c.count; c.y /= c.count; c.z /= c.count;
}
const hoofPlants = Array(4).fill(null), hoofSwingOffsets = Array(4).fill(null);
// Relative shape keys in model space, evaluated by the CPU skinning pass.
const lipKey = rig.map(({ corner, chin, z }) => hippoLipKey(corner, chin, z));
const tongueKey = rig.map(({ tongue, x }) => (tongue ? -(x + 31.5) * 0.55 : 0));
const player = car(scene, 0xff9600);
player.scale.setScalar(1.44);
const water = new T.Mesh(
  new T.PlaneGeometry(38, 38, 110, 110).rotateX(-PI / 2),
  new T.MeshStandardMaterial({
    color: 0x359dab,
    transparent: true,
    opacity: 0.61,
    roughness: 0.26,
    side: T.DoubleSide,
    depthWrite: false,
    flatShading: true,
  }),
);
scene.add(water);
const waves = Array.from({ length: 13 }, () => {
  const ring = new T.Mesh(
    new T.RingGeometry(0.98, 1, 56).rotateX(-PI / 2),
    new T.MeshBasicMaterial({
      color: 0xd0ffff,
      transparent: true,
      depthWrite: false,
    }),
  );
  scene.add(ring);
  return ring;
});
const labels = [
  "Idle",
  "Walk",
  "Charge",
  "Gape",
  "Bite",
  "Water entry",
  "River walk",
  "Drive rover",
  "Drive hippo",
];
let mode,
  t,
  run = true,
  rate = 1,
  last = performance.now(),
  damage = 0,
  cool = 0,
  angle = 0,
  attack = -10,
  distance = 0,
  hippoDrive = { speed: 0, steer: 0, heading: 0, direction: 1, activity: 0, charge: 0, turning: false, turn: 0 },
  hippoCycle = 0, hippoTravel = 0, mouthOpen = false, mouthAmount = 0;
const keys = new Set();
addEventListener("keydown", (e) => {
  if (mode === 8 && ["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowLeft", "ArrowDown", "ArrowRight", "ShiftLeft", "ShiftRight", "KeyM"].includes(e.code)) e.preventDefault();
  if (e.code === "KeyM" && !e.repeat && (mode === 2 || mode === 8)) toggleMouth();
  keys.add(e.code);
});
addEventListener("keyup", (e) => keys.delete(e.code));
addEventListener("blur", () => keys.clear());
function view(side = false) {
  controls.target.set(mode === 7 ? -1.3 : mode === 4 ? -0.85 : 0, 0.78, 0);
  camera.position
    .copy(controls.target)
    .add(
      (side ? new V(0, 0.47, 6.2) : new V(-3.9, 1.52, 5.23)).multiplyScalar(
        Math.max(1, 1.52 / camera.aspect),
      ),
    );
  controls.update();
}
function btn(text, fn) {
  const b = document.createElement("button");
  b.textContent = text;
  b.onclick = fn;
  buttons.append(b);
  return b;
}
function select(i) {
  mode = i;
  t = distance = damage = angle = cool = 0;
  hippoDrive = { speed: 0, steer: 0, heading: 0, direction: 1, activity: 0, charge: 0, turning: false, turn: 0 };
  hippoCycle = hippoTravel = 0; mouthAmount = 0; keys.clear();
  hoofPlants.fill(null); hoofSwingOffsets.fill(null);
  model.position.set(0, 0, 0); model.rotation.set(0, 0, 0);
  attack = -10;
  run = true;
  seek.hidden = i === 7 || i === 8;
  seek.max = i === 5 ? 1200 : 600;
  play.textContent = "Ⅱ Pause";
  player.position.set(-3.38, 0.012, 0);
  player.rotation.set(0, 0, 0);
  player.scale.setScalar(1.44);
  [...buttons.children].slice(0, labels.length).forEach((b, j) => b.classList.toggle("on", j === i));
}
labels.forEach((l, i) => btn(l, () => select(i)));
const mouthButton = btn("Mouth: closed", toggleMouth);
function toggleMouth() {
  mouthOpen = !mouthOpen;
  mouthButton.textContent = mouthOpen ? "Mouth: open" : "Mouth: closed";
  mouthButton.classList.toggle("on", mouthOpen);
  mouthButton.setAttribute("aria-pressed", String(mouthOpen));
}
mouthButton.setAttribute("aria-pressed", "false");
btn("Side", () => view(true));
btn("Perspective", () => view());
btn("Jaws", () => {
  controls.target.set(-1.47, 0.76, 0);
  camera.position.set(-2.93, 1.24, 1.98);
  controls.update();
});
play.onclick = () => {
  run = !run;
  play.textContent = run ? "Ⅱ Pause" : "▶ Play";
};
speed.onclick = () => {
  rate = rate === 1 ? 0.25 : 1;
  speed.textContent = rate + "×";
};
seek.oninput = () => {
  if (run) play.click();
  t = seek.value / 100;
};
select(4);
view();
function update(dt) {
  const live = mode === 7,
    driveHippo = mode === 8,
    river = mode === 5 || mode === 6;
  if (driveHippo && dt) {
    const forward = Number(keys.has("KeyW") || keys.has("ArrowUp")) - Number(keys.has("KeyS") || keys.has("ArrowDown"));
    const turn = Number(keys.has("KeyA") || keys.has("ArrowLeft")) - Number(keys.has("KeyD") || keys.has("ArrowRight"));
    const fast = keys.has("ShiftLeft") || keys.has("ShiftRight");
    hippoDrive = hippoDriveStep(hippoDrive, { forward, turn, fast }, dt);
    model.position.x += hippoDrive.dx; model.position.z += hippoDrive.dz;
    model.rotation.y = hippoDrive.heading;
    const stride = 1.08 + 0.12 * hippoDrive.charge;
    hippoCycle += dt * (hippoDrive.turning ? 0.65 * Math.abs(hippoDrive.steer) : Math.abs(hippoDrive.speed) / stride);
    hippoTravel += dt * Math.abs(hippoDrive.speed);
  }
  const chargeAmount = mode === 2 ? 1 : driveHippo ? hippoDrive.charge : 0;
  const charge = chargeAmount > 0.5;
  const mouthTarget = (mode === 2 || driveHippo) && mouthOpen ? 1 : 0;
  mouthAmount = hippoMouthStep(mouthAmount, mouthTarget > 0, dt);
  const depth = mode === 6 ? 1 : mode === 5 ? smooth(t, 1.2, 7) : 0;
  let speed = driveHippo ? Math.abs(hippoDrive.speed) : charge ? HIPPO_CHARGE_SPEED : mode === 1 ? HIPPO_WALK_SPEED : river ? 0.95 : 0;
  const p = player.position;
  if (live && dt) {
    angle += dt * 2.45 * (keys.has("KeyA") - keys.has("KeyD"));
    const drive = 2.6 * (keys.has("KeyW") - keys.has("KeyS"));
    p.x -= drive * cos(angle) * dt;
    p.z += drive * sin(angle) * dt;
    player.rotation.y = angle;
    const range = Math.hypot(p.x + 1.84, p.z);
    cool -= dt;
    if (range < 0.43 && cool <= 0) {
      attack = t;
      cool = 4.0;
      damage = 0;
    }
    p.x = T.MathUtils.clamp(p.x, -4, -1.7);
    p.z = T.MathUtils.clamp(p.z, -2, 2);
  }
  const u = live ? t - attack : t - 1.65;
  const pulse = (a, b, c, d) => smooth(u, a, b) - smooth(u, c, d);
  const biting = mode === 4 || live;
  const open =
    mode === 3
      ? pulse(-1.45, 0.3, 2.3, 3.9)
      : biting
        ? pulse(-0.18, 0.85, 1.05, 1.80) + 0.15 * pulse(1.05, 1.80, 2.05, 2.40)
        : mouthAmount;
  const thrust = 0;
  const biteScene = mode === 4 || live;
  const approach = biteScene ? hippoBiteApproach(u, live) : null;
  if (biteScene) { model.position.x = approach.x; speed = Math.abs(approach.velocity); }
  const travel = driveHippo ? hippoTravel : biteScene ? approach.travel : t * speed,
    cycle = driveHippo ? hippoCycle : travel / (charge ? 1.2 : river ? 0.95 : 1.08),
    phase = cycle * 2 * PI;
  grid.position.x = (driveHippo || biteScene) ? 0 : travel % 0.4;
  const activity = driveHippo ? hippoDrive.activity : biteScene ? smooth(speed, 0, 0.22) : speed > 0 ? 1 : 0;
  const moving = activity > 0.001,
    stance = river ? 0.54 : 0.64 - chargeAmount * 0.21;
  // Diagonal bipeds alternate, with overlap at slow speeds and suspension at speed.
  // A continuous centre-of-mass arc peaks between diagonal supports.
  // Suspension comes from the two feet leaving stance, not a root offset.
  const pairPhase = ((cycle % 0.5) + 0.5) % 0.5;
  const flight = chargeAmount > 0 && pairPhase > stance ?
    sin(PI * (pairPhase - stance) / (0.5 - stance)) ** 2 : 0;
  const air = moving ? depth * 2.3 * Math.max(0, -cos(phase)) + chargeAmount * 0.6 * flight * activity : 0;
  const gaitBob = (-0.22 * cos(phase * 2 - 1.05)) * (1 - chargeAmount) +
    (0.34 * cos(phase * 2 + 0.44) - 0.10) * chargeAmount;
  const bob =
    (moving ? gaitBob * activity : 0.084 * sin(PI * t) * (1 - activity)) +
    air -
    1.08 * thrust;
  const sway = moving ? 0.25 * sin(phase) * activity : 0;
  const feet = Array.from({ length: 4 }, (_, i) => {
    if (!moving) return { dx: 0, lift: 0, roll: 0, knee: 0 };
    const side = i % 2 ? 1 : -1;
    const turnMix = driveHippo ? Math.min(1, Math.abs(hippoDrive.turn)) : 0;
    const direction = driveHippo ? hippoDrive.direction * (1 - turnMix) - side * hippoDrive.turn : biteScene && approach.velocity > 0 ? -1 : 1;
    const stride = (1.08 + 0.12 * chargeAmount) * (1 - turnMix) + 0.20 * turnMix;
    const foot = hippoFootPose(cycle, i, { stance, stride: river ? 0.95 : stride, activity, direction, charge: chargeAmount });
    foot.lift += air;
    return foot;
  });
  if (driveHippo) {
    model.updateMatrixWorld(true);
    for (let i = 0; i < feet.length; i++) {
      const f = feet[i], c = footCenters[i];
      if (!moving) { if (dt) { hoofPlants[i] = null; hoofSwingOffsets[i] = null; } continue; }
      const nominal = model.localToWorld(new V(c.x + f.dx, c.y + f.lift + (i >= 2 ? -0.69 : -0.028) + 0.145, c.z));
      const contact = hippoContactStep(nominal, hoofPlants[i], hoofSwingOffsets[i], f.grounded, f.swingPhase, dt);
      hoofPlants[i] = contact.plant; hoofSwingOffsets[i] = contact.offset;
      const local = model.worldToLocal(contact.target);
      f.dx = local.x - c.x;
      f.dz = local.z - c.z;
      f.lift = local.y - c.y - (i >= 2 ? -0.69 : -0.028) - 0.145;
    }
  }
  const { lift, gape, hingeShift, lip, tongue } = hippoMouthDrivers(open, biting);
  const pitch =
    -lift -
    0.22 * depth +
    0.12 * thrust +
    0.024 * cos(t * PI * 2) +
    (moving ? ((0.075 + 0.017 * sin(phase * 2 - 0.48)) * chargeAmount + 0.021 * sin(phase * 2) * (1 - chargeAmount)) * activity : 0);
  const yaw = live
    ? T.MathUtils.clamp(p.z * 0.77, -0.49, 0.49)
    : 0.048 * sin((t * PI) / 3);
  const shift = 0;
  const jawAngle = pitch + gape;
  // Forward glide of the mandible, shared with the incisor grip point.
  const slide = 2 * open;
  const ears = [0, 1].map((side) => {
    const u = (t + (side ? 4.52 : 5.12)) % 3;
    const flick =
      sin(PI * Math.min(1, u / 0.54)) ** 2 * sin((PI * 4 * u) / 0.54);
    return (
      0.86 * flick + 0.12 * sin(2 * PI * t + side) + 0.32 * open + 0.64 * depth
    );
  });
  const jawX =
    (-24.6 +
      shift +
      hingeShift -
      slide -
      7.4 * cos(jawAngle) +
      4 * sin(jawAngle)) *
    0.057 + model.position.x;
  const jawY =
    (11.2 +
      bob -
      7.4 * sin(jawAngle) -
      4 * cos(jawAngle) +
      0.12 * open -
      1.37 * thrust) *
    0.057;
  for (let i = 0; i < count; i++) {
    const {
      x,
      y,
      z,
      head,
      leg,
      index,
      lower,
      tail,
      snout,
      corner,
      chin,
      joint,
      toe,
    } = rig[i];
    let X = x + shift,
      Y = y + bob,
      Z = z + sway;
    if (head) {
      // The nose bridge, eyes and upper teeth share one rigid skull driver.
      const mandible = lower * snout;
      const a = pitch + mandible * gape;
      // Rotate each ear about its own root before applying skull motion.
      const ear = rig[i].ear,
        angle = ear ? ears[ear > 0 ? 1 : 0] : 0;
      const h = y - 21.08,
        lateral = z - ear * 4.09;
      const drop = ear ? h * (cos(angle) - 1) - ear * lateral * sin(angle) : 0;
      const spread = ear
        ? ear * h * sin(angle) + lateral * (cos(angle) - 1)
        : 0;
      const dx = x + 24.6,
        dy = y - 11.2 + drop + tongueKey[i] * tongue,
        rx = cos(a) * dx - sin(a) * dy - slide * mandible;
      Z += spread * cos(yaw);
      X += spread * sin(yaw);
      X += head * (hingeShift + rx * cos(yaw) + sin(yaw) * z - dx);
      Y +=
        head *
        (sin(a) * dx +
          cos(a) * dy -
          (y - 11.2) +
          0.12 * open +
          1.65 * depth -
          1.37 * thrust);
      X += lipKey[i][0] * lip;
      Y += lipKey[i][1] * lip;
      Z += lipKey[i][2] * lip;
      Z += head * (-rx * sin(yaw) + (cos(yaw) - 1) * z);
    }
    if (leg) {
      const f = feet[index],
        ankle = index >= 2 ? 21.5 : -9.5;

      X +=
        leg *
        (f.dx * (1 - 0.43 * joint * (1 - toe)) +
          f.knee * joint -
          shift -
          (y - 1) * f.roll * toe);
      Y +=
        leg *
        (f.lift -
          bob +
          (x - ankle) * f.roll * toe +
          (index >= 2 ? -0.69 : -0.028));
      Z += leg * ((f.dz || 0) - sway);
    }
    if (tail) Z += tail * sin(t * PI * 3 + (x - 28) * 0.34) * 1.42;
    pos.setXYZ(i, X, Y + 0.145, Z);
  }
  pos.needsUpdate = true;
  geometry.computeVertexNormals();
  player.visible = biting;
  if (mode === 4) {
    p.set(
      -2.31,
      0.012,
      0,
    );
    // Seat the car across the lower incisors through the clamp and lift.
    const grip = pulse(1.25, 1.75, 2.05, 2.65);
    p.x += (jawX - p.x) * grip;
    p.y += Math.max(0, jawY) * grip + 0.12 * pulse(1.7, 2.0, 2.15, 2.65);
    player.rotation.y = 1.35;
    player.rotation.z = -0.18 * grip;
    player.scale.y = 1.44 - 0.25 * pulse(1.4, 1.85, 2.3, 3.2);
  }
  if (live) {
    if (!damage && u >= 1.30 && u < 1.90 && Math.hypot(p.x + 1.9, p.z) < 0.52) {
      damage = 1;
    }
    if (damage && dt) {
      if (u < 2.05) {
        p.x += (jawX - p.x) * Math.min(1, dt * 24);
        p.y = Math.max(0.012, jawY);
        p.z *= Math.exp(-12 * dt);
      } else if (u < 2.65) {
        p.x -= dt * 2.7;
        p.y = Math.max(0.012, p.y - dt * 1.15);
      } else p.y = 0.012;
    }
    player.scale.y = damage ? 0.69 : 1.44;
  }
  water.visible = river;
  water.position.set(
    mode === 6 ? 0 : Math.min(-0.8, -22 + travel),
    1.18 * depth + 0.014,
    0,
  );
  if (river) {
    const a = water.geometry.attributes.position;
    for (let i = 0; i < a.count; i++)
      a.setY(i, 0.014 * sin(a.getX(i) * 6 + t * 3) * cos(a.getZ(i) * 4 + t));
    a.needsUpdate = true;
    water.geometry.computeVertexNormals();
  }
  waves.forEach((m, i) => {
    const f = (t * 0.86 + i / 13) % 1;
    m.visible = river && depth > 0.03;
    m.position.set(
      -1.46 + f * 3.38,
      water.position.y + 0.018,
      (i % 2 ? 1 : -1) * 0.37,
    );
    m.scale.setScalar(0.08 + 0.74 * f);
    m.material.opacity = 0.42 * (1 - f);
  });
  state.textContent =
    labels[mode].toUpperCase() +
    " / " +
    (live ? (damage ? "BITTEN · " : "") + "WASD" : driveHippo ? "WASD / SHIFT CHARGE / M MOUTH" : t.toFixed(2) + " S");
}
window.frontierHippo = { model, get mode() { return labels[mode]; }, get speed() { return hippoDrive.speed; }, get heading() { return hippoDrive.heading; }, get mouthOpen() { return mouthOpen; }, get mouthAmount() { return mouthAmount; }, get phase() { return hippoCycle; } };
r.setAnimationLoop((now) => {
  const dt = run ? Math.min(0.07, (now - last) * 0.001) * rate : 0;
  last = now;
  t += dt;
  if (mode !== 7 && mode !== 8) t %= seek.max / 100;
  seek.value = t * 100;
  update(dt);
  controls.update();
  r.render(scene, camera);
});
