import test from 'node:test';
import assert from 'node:assert/strict';
import { hippoDriveStep, hippoFootPose, hippoMouthStep, hippoContactStep, hippoBiteApproach, HIPPO_PHASES, HIPPO_WALK_SPEED, HIPPO_CHARGE_SPEED } from '../hippoMotion.js';
const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} != ${b}`);
const initial = () => ({ speed: 0, steer: 0, heading: 0, direction: 1, activity: 0, charge: 0, turn: 0 });

test('hippo walk and charge retain diagonal pairs with a fast suspension phase', () => {
  assert.deepEqual(HIPPO_PHASES, [0, 0.5, 0.5, 0]);
  for (const stance of [0.64, 0.43]) {
    let flight = false;
    for (let i = 0; i < 1000; i++) {
      const feet = Array.from({ length: 4 }, (_, leg) => hippoFootPose(i / 1000, leg, { stance }));
      assert.equal(feet[0].grounded, feet[3].grounded);
      assert.equal(feet[1].grounded, feet[2].grounded);
      if (feet.every(f => !f.grounded)) flight = true;
    }
    assert.equal(flight, stance < 0.5);
  }
});

test('hippo hoof motion joins continuously at stance and swing', () => {
  const eps = 1e-6;
  for (const stance of [0.64, 0.43]) for (let leg = 0; leg < 4; leg++) for (const q of [0, stance]) {
    const t = q - HIPPO_PHASES[leg];
    const a = hippoFootPose(t - eps, leg, { stance }), b = hippoFootPose(t, leg, { stance }), c = hippoFootPose(t + eps, leg, { stance });
    near(a.dx, c.dx, 0.0001); near(a.lift, c.lift, 0.0001);
    near((b.dx - a.dx) / eps, (c.dx - b.dx) / eps, 0.002);
  }
});

test('hippo Drive accelerates, steers, reverses, and turns in place', () => {
  let s = initial();
  for (let i = 0; i < 180; i++) s = hippoDriveStep(s, { forward: 1, turn: 0, fast: false }, 1 / 60);
  near(s.speed, HIPPO_WALK_SPEED, 0.001); assert.ok(s.dx < 0 && s.activity > 0.99);
  for (let i = 0; i < 180; i++) s = hippoDriveStep(s, { forward: 1, turn: 0, fast: true }, 1 / 60);
  near(s.speed, HIPPO_CHARGE_SPEED, 0.001); assert.ok(s.charge > 0.99);
  for (let i = 0; i < 300; i++) s = hippoDriveStep(s, { forward: 0, turn: 0, fast: false }, 1 / 60);
  assert.equal(s.speed, 0); assert.ok(s.activity < 0.001);
  let turn = hippoDriveStep(initial(), { forward: 0, turn: 1, fast: false }, 0.1);
  assert.ok(turn.turning && turn.heading > 0); near(turn.dx, 0); near(turn.dz, 0);
  turn = hippoDriveStep(initial(), { forward: 0, turn: -1, fast: false }, 0.1);
  assert.ok(turn.turning && turn.heading < 0);
  const reverse = hippoDriveStep({ ...initial(), speed: -0.5, steer: 1 }, { forward: -1, turn: 1, fast: false }, 0.1);
  assert.ok(reverse.dx > 0 && reverse.heading < 0);
});

test('turn gait fades instead of flipping when steering is released', () => {
  let s = initial();
  for (let i = 0; i < 120; i++) s = hippoDriveStep(s, { forward: 0, turn: 1, fast: false }, 1 / 60);
  let old = s.turn;
  for (let i = 0; i < 120; i++) {
    s = hippoDriveStep(s, { forward: 0, turn: 0, fast: false }, 1 / 60);
    assert.ok(s.turn >= 0 && s.turn <= old + 1e-9); old = s.turn;
  }
  assert.ok(s.turn < 0.002 && s.activity < 0.01);
});


test('charge mouth opens and closes smoothly and remains open while requested', () => {
  let open = 0;
  for (let i = 0; i < 120; i++) {
    const next = hippoMouthStep(open, true, 1 / 60);
    assert.ok(next >= open && next <= 1); open = next;
  }
  assert.ok(open > 0.999);
  near(hippoMouthStep(open, true, 0), open);
  for (let i = 0; i < 120; i++) {
    const next = hippoMouthStep(open, false, 1 / 60);
    assert.ok(next <= open && next >= 0); open = next;
  }
  assert.ok(open < 0.001);
});


test('driven hippo planted hooves stay fixed through acceleration and turns', async () => {
  const T = await import('three');
  const model = new T.Group(); model.scale.setScalar(0.057);
  let state = initial(), cycle = 0;
  const centers = [new T.Vector3(-11.14, 0.4, -3.9), new T.Vector3(-11.14, 0.4, 3.9), new T.Vector3(19.84, 0.8, -3.69), new T.Vector3(19.84, 0.8, 3.69)];
  const plants = Array(4).fill(null), offsets = Array(4).fill(null);
  let checked = 0;
  for (let frame = 0; frame < 600; frame++) {
    const dt = 1 / 60, input = { forward: frame < 500 ? 1 : 0, turn: frame > 180 && frame < 420 ? 1 : 0, fast: frame > 300 && frame < 400 };
    state = hippoDriveStep(state, input, dt);
    model.position.x += state.dx; model.position.z += state.dz; model.rotation.y = state.heading; model.updateMatrixWorld(true);
    const stride = 1.08 + 0.12 * state.charge;
    cycle += dt * Math.abs(state.speed) / stride;
    const stance = 0.64 - state.charge * 0.21;
    for (let i = 0; i < 4; i++) {
      const foot = hippoFootPose(cycle, i, { stance, stride, activity: state.activity, charge: state.charge });
      const nominal = model.localToWorld(centers[i].clone().add(new T.Vector3(foot.dx, foot.lift, 0)));
      const wasPlanted = plants[i];
      const contact = hippoContactStep(nominal, plants[i], offsets[i], foot.grounded, foot.swingPhase, dt);
      plants[i] = contact.plant; offsets[i] = contact.offset;
      if (foot.grounded && wasPlanted) { near(contact.target.distanceTo(wasPlanted), 0, 1e-8); checked++; }
      const local = model.worldToLocal(contact.target.clone());
      near(model.localToWorld(local).distanceTo(contact.target), 0, 1e-8);
    }
  }
  assert.ok(checked > 500);
});

test('hippo hoof contact eases continuously from planting into swing', async () => {
  const T = await import('three');
  const plant = new T.Vector3(1, 0, 2), nominal = new T.Vector3(1.12, 0, 1.9);
  const start = hippoContactStep(nominal, plant, null, false, 0, 1 / 60);
  near(start.target.distanceTo(plant), 0);
  const end = hippoContactStep(nominal, null, start.offset, false, 0.4, 1 / 60);
  near(end.target.distanceTo(nominal), 0);
});

test('bite approaches with the body and steps back smoothly', () => {
  for (const live of [false, true]) {
    const begin = live ? 0 : -1.55, arrive = live ? 0.95 : 0.90;
    const retreat = live ? 2.40 : 2.45, done = live ? 3.50 : 3.65;
    const start = hippoBiteApproach(begin, live), end = hippoBiteApproach(arrive, live);
    near(start.x, 0); near(start.velocity, 0); near(end.velocity, 0);
    assert.ok(end.x < -0.2, 'the whole animal approaches the car');
    near(hippoBiteApproach(retreat, live).x, end.x);
    near(hippoBiteApproach(done, live).x, 0); near(hippoBiteApproach(done, live).velocity, 0);
    assert.ok(hippoBiteApproach((begin + arrive) / 2, live).velocity < 0);
    assert.ok(hippoBiteApproach((retreat + done) / 2, live).velocity > 0);
    const a = hippoBiteApproach((begin + arrive) / 2, live);
    const foot = hippoFootPose(a.travel / 1.08, 0, { activity: 1 });
    assert.ok(Math.abs(foot.dx) > 0.01 || foot.lift > 0.01, 'legs move during the approach');
  }
});

test('jaw corner paint blends adjacent mesh vertices without changing teeth or distant skin', async () => {
  const { readFileSync } = await import('node:fs');
  const { refineHippoJaw } = await import('../hippoJaw.js');
  const file = readFileSync(new URL('../hippo.bin', import.meta.url)), count = file.readUInt32LE(0);
  const rest = new Float32Array(file.buffer, file.byteOffset + 4, count * 7);
  const faces = new Uint32Array(file.buffer, file.byteOffset + 4 + count * 28);
  const weights = readFileSync(new URL('../hippo.weights', import.meta.url));
  const jaw = refineHippoJaw(rest, faces, weights);
  let changed = 0, preserved = 0, worstBefore = 0, worstAfter = 0;
  for (let i = 0; i < count; i++) {
    const x = rest[i * 7], id = rest[i * 7 + 5], original = weights[i * 10 + 2] / 255;
    assert.ok(jaw[i] >= 0 && jaw[i] <= 1);
    if (Math.abs(jaw[i] - original) > 1 / 255) changed++;
    if ((id !== 9 && id !== 42) || x <= -29.2 || x >= -26.2) {
      near(jaw[i], original); preserved++;
    }
  }
  for (let j = 0; j < faces.length; j += 3) for (let k = 0; k < 3; k++) {
    const a = faces[j + k], b = faces[j + (k + 1) % 3];
    if (rest[a * 7 + 5] !== 9 || rest[b * 7 + 5] !== 9) continue;
    if (rest[a * 7] < -28.2 || rest[a * 7] > -27.1 || rest[b * 7] < -28.2 || rest[b * 7] > -27.1) continue;
    worstBefore = Math.max(worstBefore, Math.abs(weights[a * 10 + 2] - weights[b * 10 + 2]) / 255);
    worstAfter = Math.max(worstAfter, Math.abs(jaw[a] - jaw[b]));
  }
  assert.ok(changed > 100 && preserved > 30000);
  assert.ok(worstBefore > 0.99 && worstAfter < 0.35, `corner cliff: ${worstBefore} -> ${worstAfter}`);
});

test('open jaw reduces crushed and inverted underside faces in the actual hippo mesh', async () => {
  const { readFileSync } = await import('node:fs');
  const { refineHippoJaw, hippoLipKey, hippoMouthDrivers } = await import('../hippoJaw.js');
  const file = readFileSync(new URL('../hippo.bin', import.meta.url)), count = file.readUInt32LE(0);
  const rest = new Float32Array(file.buffer, file.byteOffset + 4, count * 7);
  const faces = new Uint32Array(file.buffer, file.byteOffset + 4 + count * 28);
  const weights = readFileSync(new URL('../hippo.weights', import.meta.url));
  const corrected = refineHippoJaw(rest, faces, weights);
  const cross = (a, b, c) => {
    const u = b.map((x, k) => x - a[k]), v = c.map((x, k) => x - a[k]);
    return [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  };
  const restPoint = i => Array.from(rest.subarray(i * 7, i * 7 + 3));
  function evaluate(biting, useFix) {
    const open = 1, drivers = hippoMouthDrivers(open, biting);
    const pitch = -drivers.lift, hinge = useFix ? drivers.hingeShift : biting ? 0 : -8.1 * Math.sin(drivers.lift);
    const slide = 2 * open, output = [];
    for (let i = 0; i < count; i++) {
      const [x, y, z] = restPoint(i), head = weights[i * 10] / 255, snout = weights[i * 10 + 1] / 255;
      const lower = useFix ? corrected[i] : weights[i * 10 + 2] / 255;
      const corner = weights[i * 10 + 6] / 255, chin = weights[i * 10 + 7] / 255;
      const key = useFix ? hippoLipKey(corner, chin, z) : [corner * 3.24 + chin * 0.85, -chin * 1.06, corner * z * 0.085];
      const a = pitch + lower * snout * drivers.gape, dx = x + 24.6, dy = y - 11.2;
      const rx = Math.cos(a) * dx - Math.sin(a) * dy - slide * lower * snout;
      output.push(head ? [x + head * (hinge + rx - dx) + key[0] * drivers.lip,
        y + head * (Math.sin(a) * dx + Math.cos(a) * dy - (y - 11.2) + 0.12 * open) + key[1] * drivers.lip,
        z + key[2] * drivers.lip] : [x, y, z]);
    }
    let flipped = 0, crushed = 0, total = 0;
    for (let j = 0; j < faces.length; j += 3) {
      const ids = [faces[j], faces[j + 1], faces[j + 2]], i = ids[0], x = rest[i * 7], y = rest[i * 7 + 1];
      if (rest[i * 7 + 5] !== 9 || x < -30 || x > -15 || y > 11) continue;
      const before = cross(...ids.map(restPoint)), after = cross(...ids.map(k => output[k]));
      const a = Math.hypot(...before), b = Math.hypot(...after);
      if (a < 1e-6 || b < 1e-12) continue;
      if (b / a < 0.4) crushed++;
      if (before.reduce((sum, v, k) => sum + v * after[k], 0) < 0) flipped++;
      total++;
    }
    return { total, crushed, flipped };
  }
  const oldBite = evaluate(true, false), bite = evaluate(true, true), gape = evaluate(false, true);
  assert.ok(bite.total > 1000 && bite.flipped <= 2 && bite.flipped < oldBite.flipped / 4, JSON.stringify({ oldBite, bite }));
  assert.ok(bite.crushed < oldBite.crushed && gape.crushed < 15, JSON.stringify({ oldBite, bite, gape }));
  near(hippoMouthDrivers(0, true).lip, 0); near(hippoMouthDrivers(0, false).gape, 0);
});
