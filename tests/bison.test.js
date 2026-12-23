import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { footPose, solveLeg, motionPose, GAITS, groundSpeed, legReach, legFlex, driveStep, steeringPose, transitionAlpha, alignGaitTime, swingOffsetWeight, settleFootPose, updateHoofContact } from '../bisonMotion.js';
import { makeRig, skinWeights, resetRig, applyBodyPose, LEG_REST, correctRestStance, correctUnderChest, correctRestNormals } from '../bisonRig.js';

const near = (a, b, epsilon = 0.0001) => assert.ok(Math.abs(a - b) < epsilon, `${a} != ${b}`);

test('walk is a four-beat lateral sequence with overlapping support and visible travel', () => {
  assert.deepEqual(GAITS.walk.phases, [0.25, 0.75, 0, 0.5]);
  assert.ok(GAITS.walk.stride >= 0.18);
  assert.ok(GAITS.walk.lift >= 0.06);
  for (let t = 0; t < 3; t += 0.05) {
    const grounded = [0, 1, 2, 3].filter(i => footPose('walk', t, i).grounded);
    assert.ok(grounded.length >= 2 && grounded.length <= 3, `${grounded.length} feet at ${t}`);
  }
  assert.ok(groundSpeed('walk', 2.75) > 0.6);
});

test('trot pairs diagonals and gallop staggers the hind and fore pairs', () => {
  assert.equal(GAITS.trot.phases[0], GAITS.trot.phases[3]);
  assert.equal(GAITS.trot.phases[1], GAITS.trot.phases[2]);
  assert.notEqual(GAITS.gallop.phases[0], GAITS.gallop.phases[1]);
  assert.notEqual(GAITS.gallop.phases[2], GAITS.gallop.phases[3]);
  for (const gait of ['trot', 'gallop', 'charge']) {
    let airborne = false;
    for (let t = 0; t < GAITS[gait].period; t += 0.005) {
      if ([0, 1, 2, 3].every(i => !footPose(gait, t, i).grounded)) airborne = true;
    }
    assert.ok(airborne, `${gait} must include suspension`);
  }
});

test('swing lifts continuously, reverses for backing, and returns to a planted foot', () => {
  const p = footPose('walk', GAITS.walk.period * 0.84, 2);
  assert.ok(p.y > 0 && !p.grounded);
  assert.equal(footPose('walk', 0, 2).y, 0);
  assert.equal(footPose('idle', 0, 0).y, 0);
  const forward = footPose('walk', GAITS.walk.period * 0.2, 2);
  const reverse = footPose('walk', GAITS.walk.period * 0.2, 2, 0, -1);
  near(forward.x, -reverse.x);
});

test('IK preserves the neutral pose and reaches moving targets without flipping joints', () => {
  for (const leg of LEG_REST) {
    const neutral = solveLeg(leg.hip, leg.knee, leg.ankle, leg.foot, leg.foot);
    near(neutral.upper, 0); near(neutral.lower, 0); near(neutral.ankle, 0); near(neutral.foot, 0);
    for (let t = 0; t < GAITS.walk.period; t += 0.04) {
      const p = footPose('walk', t, LEG_REST.indexOf(leg));
      const target = { x: leg.foot.x + p.x, y: leg.foot.y + p.y };
      const result = solveLeg(leg.hip, leg.knee, leg.ankle, leg.foot, target, 0, leg.front ? p.x * 0.20 : 0);
      assert.ok(Number.isFinite(result.upper) && Number.isFinite(result.lower) && Number.isFinite(result.ankle));
      near(result.joints[3].x, target.x, 0.002); near(result.joints[3].y, target.y, 0.002);
      if (leg.front) assert.ok(result.joints[1].x > result.joints[0].x - 0.02, 'front elbow must stay behind the shoulder');
      else assert.ok(result.joints[2].x > result.joints[1].x + 0.025, 'rear hock must stay behind the stifle');
    }
  }
});

test('grazing lowers the head and charge raises the tail', () => {
  assert.ok(motionPose('graze', 1).headPitch > 0.6);
  assert.ok(motionPose('charge', 1).tail > motionPose('idle', 1).tail);
});

test('the rig matches the mesh joints and keeps hoof coordinates separate from bones', async () => {
  const T = await import('three');
  const { makeRig } = await import('../bisonRig.js');
  const parent = new T.Group(), rig = makeRig(T, parent);
  parent.updateMatrixWorld(true);
  assert.equal(rig.bones.length, 28);
  for (const [index, limb] of rig.legs.entries()) {
    assert.deepEqual(limb.foot, LEG_REST[index].foot);
    assert.equal(limb.hoof.isBone, true); assert.equal(limb.ankleBone.isBone, true);
    for (const [bone, rest] of [[limb.upper, limb.hip], [limb.lower, limb.knee], [limb.ankleBone, limb.ankle], [limb.hoof, limb.foot]]) {
      const world = bone.getWorldPosition(new T.Vector3());
      near(world.x, rest.x); near(world.y, rest.y); near(world.z, rest.z);
    }
  }
  assert.ok(Math.abs(LEG_REST[0].foot.z) < 0.11, 'front hooves are under the front legs, not at the shoulder width');
  assert.ok(LEG_REST[2].ankle.x > 0.38, 'rear hock must follow the actual mesh, not the empty space forward of it');
  assert.ok(Math.abs(LEG_REST[2].hip.z) > Math.abs(LEG_REST[2].ankle.z), 'hind upper leg narrows toward the hock'); assert.equal(LEG_REST[2].ankle.z, LEG_REST[2].foot.z);
  assert.ok(legReach(LEG_REST[0].hip, LEG_REST[0].knee, LEG_REST[0].ankle, LEG_REST[0].foot) > 0.33);
  assert.ok(LEG_REST[0].knee.x > -0.065 && LEG_REST[0].knee.x < -0.045, 'front elbow lies in the measured cross section, behind its furry center');
  rig.legs[0].upper.position.x += 0.1; resetRig(rig); near(rig.legs[0].upper.position.x, -0.02);
});

test('actual hoof and hock vertices are fully driven by the matching bones', async () => {
  const T = await import('three');
  const rig = makeRig(T, new T.Group());
  const positions = new Float32Array([0.08, 0.25, 0.15, -0.09, 0.02, -0.09, 0.34, 0.02, 0.16, -0.05, 0.10, 0.10, 0.40, 0.20, 0.11, -0.43, 0.45, 0, 0.48, 0.34, 0, 0.34, 0.08, 0.11, -0.18, 0.25, 0.13, 0.015, 0.22, 0.10]);
  const skin = skinWeights(positions, rig);
  const names = (i) => [...skin.indices.slice(i * 4, i * 4 + 4)].filter((_, j) => skin.weights[i * 4 + j] > 0).map(j => rig.bones[j].name);
  const weight = (i, name) => { const j = [...skin.indices.slice(i * 4, i * 4 + 4)].indexOf(rig.index[name]); return j < 0 ? 0 : skin.weights[i * 4 + j]; };
  assert.ok(!names(0).some(n => n.includes('Lower') || n.includes('Upper') || n.includes('Foot') || n.includes('Ankle')));
  assert.ok(weight(1, 'frontLeftFoot') > 0.9);
  assert.ok(weight(2, 'rearRightFoot') > 0.9);
  assert.ok(weight(3, 'frontRightAnkle') > 0.9);
  assert.ok(weight(4, 'rearRightAnkle') > 0.9);
  assert.equal(names(5)[0], 'head');
  assert.ok(names(6).some(n => n.startsWith('tail')));
  assert.ok(weight(7, 'rearRightFoot') + weight(7, 'rearRightAnkle') > 0.99, 'distal hind leg must not inherit pelvis');
  assert.ok(weight(8, 'chest') > 0.8, 'hanging chest fur must not inherit the foreleg');
  assert.ok(weight(9, 'chest') + weight(9, 'spine') > 0.95, 'belly underside must not inherit the foreleg');
  for (let i = 0; i < positions.length / 3; i++) assert.ok(Math.abs([...skin.weights.slice(i * 4, i * 4 + 4)].reduce((a, b) => a + b, 0) - 1) < 0.0001);
});

test('hind stance correction removes outward flare without moving the front feet or body', () => {
  const positions = new Float32Array([0.34, 0.00, 0.17, 0.40, 0.20, 0.11, -0.09, 0.02, -0.09, 0.08, 0.25, 0.15]);
  correctRestStance(positions);
  near(positions[2], 0.11); near(positions[5], 0.11); near(positions[8], -0.09); near(positions[11], 0.15);
});

test('walk IK is continuous through swing and absorbs reach without moving the hoof target', () => {
  for (const [index, leg] of LEG_REST.entries()) {
    let previous;
    for (let t = 0; t < GAITS.walk.period; t += 0.01) {
      const pose = footPose('walk', t, index);
      const target = { x: leg.foot.x + pose.x, y: leg.foot.y + pose.y };
      const result = solveLeg(leg.hip, leg.knee, leg.ankle, leg.foot, target, pose.grounded ? 0 : -0.18 * pose.swing, leg.front ? pose.x * 0.20 : 0);
      near(result.joints[3].x, target.x, 0.002); near(result.joints[3].y, target.y, 0.002);
      assert.ok(Math.hypot(result.shift.x, result.shift.y) < 0.04, `${leg.name} root shift stays local`);
      if (previous) assert.ok(Math.max(Math.abs(result.upper - previous.upper), Math.abs(result.lower - previous.lower)) < 0.12, `${leg.name} must not flip at full reach`);
      previous = result;
    }
  }
});

test('optimized mesh hooves and hocks match the rig and are fully skinned to the right bones', async () => {
  const T = await import('three');
  const binary = readFileSync(new URL('../bison.bin', import.meta.url));
  const count = binary.readUInt32LE(0);
  const positions = new Float32Array(binary.buffer, binary.byteOffset + 8, count * 3);
  correctRestStance(positions);
  const rig = makeRig(T, new T.Group()), skin = skinWeights(positions, rig);
  const regions = [
    ['frontLeft', -0.15, -0.04, 0, 0.04, -1, 'Foot', 0.08], ['frontRight', -0.15, -0.04, 0, 0.04, 1, 'Foot', 0.08],
    ['rearLeft', 0.28, 0.40, 0, 0.04, -1, 'Foot', 0.11], ['rearRight', 0.28, 0.40, 0, 0.04, 1, 'Foot', 0.11],
    ['rearLeft', 0.35, 0.43, 0.18, 0.22, -1, 'Ankle', 0.11], ['rearRight', 0.35, 0.43, 0.18, 0.22, 1, 'Ankle', 0.11],
  ];
  for (const [leg, x0, x1, y0, y1, side, bone, center] of regions) {
    let samples = 0, driven = 0; const lateral = [];
    for (let j = 0; j < count; j++) {
      const x = positions[j * 3], y = positions[j * 3 + 1], z = positions[j * 3 + 2];
      if (x < x0 || x > x1 || y < y0 || y > y1 || z * side < 0.05) continue;
      samples++; lateral.push(Math.abs(z));
      for (let k = 0; k < 4; k++) if (skin.indices[j * 4 + k] === rig.index[leg + bone] && skin.weights[j * 4 + k] > 0.5) driven++;
    }
    lateral.sort((a, b) => a - b);
    assert.ok(samples > 50 && driven / samples > 0.95, `${leg} ${bone} must drive the actual mesh`);
    assert.ok(Math.abs(lateral[Math.floor(lateral.length / 2)] - center) < 0.015, `${leg} ${bone} center must match the measured stance`);
  }
});

test('planted foot velocity cancels Drive translation at each gait speed', () => {
  for (const gait of ['walk', 'trot', 'gallop', 'charge']) {
    const config = GAITS[gait], scale = 2.75, dt = 0.001;
    const time = (config.stance * 0.5 - config.phases[0]) * config.period;
    const a = footPose(gait, time, 0), b = footPose(gait, time + dt, 0);
    assert.ok(a.grounded && b.grounded);
    near((b.x - a.x) / dt * scale, groundSpeed(gait, scale), 0.0001);
  }
});


test('gallop and charge have a transverse sequence and two clear suspension windows', () => {
  for (const gait of ['gallop', 'charge']) {
    const c = GAITS[gait];
    assert.deepEqual(c.phases, [0.52, 0.40, 0, 0.88]);
    for (const phase of [0.42, 0.92]) {
      const feet = [0, 1, 2, 3].map(i => footPose(gait, phase * c.period, i));
      assert.ok(feet.every(p => !p.grounded && p.y > 0.005), `${gait} suspension at ${phase}`);
    }
    const hind = [0, 1, 2, 3].map(i => footPose(gait, 0.20 * c.period, i));
    assert.deepEqual(hind.map(p => p.grounded), [false, false, true, true]);
    const front = [0, 1, 2, 3].map(i => footPose(gait, 0.66 * c.period, i));
    assert.deepEqual(front.map(p => p.grounded), [true, true, false, false]);
  }
});

test('Drive steers along an arc, pivots at rest, and reverses steering', () => {
  let state = { speed: 0, steer: 0, heading: 0, direction: 1 };
  const still = driveStep(state, { forward: 0, turn: 1, fast: false }, 0.1, 2.75);
  assert.equal(still.gait, 'turn'); assert.ok(still.heading > 0); near(still.dx, 0); near(still.dz, 0);
  const other = driveStep({ speed: 0, steer: 0, heading: 0, direction: 1 }, { forward: 0, turn: -1, fast: false }, 0.1, 2.75);
  assert.ok(other.heading < 0); near(other.dx, 0); near(other.dz, 0);
  assert.equal(driveStep({ speed: 0, steer: 0, heading: 0, direction: 1 }, { forward: 0, turn: 0, fast: false }, 0.1, 2.75).gait, 'idle');
  for (let i = 0; i < 120; i++) state = driveStep(state, { forward: 1, turn: 1, fast: false }, 1 / 60, 2.75);
  assert.ok(state.heading > 0.6 && state.speed > 0.6 && state.dx < 0 && state.dz > 0);
  const reverse = driveStep({ speed: -0.5, steer: 1, heading: 0, direction: -1 }, { forward: -1, turn: 1, fast: false }, 0.1, 2.75);
  assert.ok(reverse.heading < 0 && reverse.dx > 0 && reverse.dz > 0);
  const left = steeringPose(1), right = steeringPose(-1);
  assert.ok(left.head > 0 && left.neck > 0 && left.chest > 0 && left.pelvis < 0);
  near(left.head, -right.head); near(left.chest, -right.chest);
});

test('baked hand paint is normalized, matches regeneration, and does not bleed across the rear limbs', async () => {
  const T = await import('three');
  const { encodeWeights, decodeWeights } = await import('../bisonPaint.js');
  const binary = readFileSync(new URL('../bison.bin', import.meta.url)), count = binary.readUInt32LE(0), indexCount = binary.readUInt32LE(4);
  const positions = new Float32Array(binary.buffer, binary.byteOffset + 8, count * 3), indices = new Uint32Array(binary.buffer, binary.byteOffset + 8 + count * 32, indexCount);
  correctRestStance(positions);
  const rig = makeRig(T, new T.Group()), skin = skinWeights(positions, rig, indices);
  const baked = readFileSync(new URL('../bison.weights', import.meta.url));
  const decoded = decodeWeights(baked.buffer.slice(baked.byteOffset, baked.byteOffset + baked.byteLength), count, rig.bones.length);
  assert.deepEqual(Buffer.from(encodeWeights(skin, count, rig.bones.length)), baked);
  let fur = 0;
  for (let j = 0; j < count; j++) {
    const sum = [...decoded.weights.slice(j * 4, j * 4 + 4)].reduce((a, b) => a + b, 0); near(sum, 1, 0.00001);
    if (positions[j * 3] > -0.10 && positions[j * 3] < -0.04 && positions[j * 3 + 1] > 0.20 && positions[j * 3 + 1] < 0.25 && positions[j * 3 + 2] < -0.145) {
      fur++; let legWeight = 0; for (let k = 0; k < 4; k++) if (rig.bones[decoded.indices[j * 4 + k]].name.startsWith('frontLeft')) legWeight += decoded.weights[j * 4 + k]; assert.ok(legWeight < 0.35, 'fur remains mostly on the chest, with a blended boundary');
    }
    if (positions[j * 3] > 0.28 && positions[j * 3] < 0.43 && positions[j * 3 + 1] > 0.045 && positions[j * 3 + 1] < 0.15 && Math.abs(positions[j * 3 + 2]) > 0.075) {
      const side = positions[j * 3 + 2] < 0 ? 'rearLeft' : 'rearRight'; let total = 0;
      for (let k = 0; k < 4; k++) if (rig.bones[decoded.indices[j * 4 + k]].name.startsWith(side)) total += decoded.weights[j * 4 + k];
      assert.ok(total > 0.98, 'distal hind vertices must not inherit pelvis or root');
    }
    if (positions[j * 3] > 0.20 && positions[j * 3 + 1] < 0.30 && positions[j * 3 + 2] < -0.08) {
      for (let k = 0; k < 4; k++) if (decoded.weights[j * 4 + k] > 0.01) assert.ok(!rig.bones[decoded.indices[j * 4 + k]].name.startsWith('rearRight'), 'opposite rear leg influence');
    }
  }
  assert.ok(fur > 20, 'actual hanging chest fur must be covered');
});

test('muscle shape keys have smooth normals and drivers respond to flex and loading', async () => {
  const { SHAPE_NAMES, makeShapeKeys, muscleDrivers } = await import('../bisonShapes.js');
  const p = new Float32Array([-0.10, 0.33, 0.13, -0.06, 0.33, 0.13, -0.10, 0.37, 0.13, 0.30, 0.32, 0.13, 0.34, 0.32, 0.13, 0.30, 0.36, 0.13]);
  const shapes = makeShapeKeys(p, new Uint32Array([0, 1, 2, 3, 4, 5]));
  assert.deepEqual(shapes.map(s => s.name), SHAPE_NAMES);
  assert.ok(shapes[1].data[2] > 0 && shapes[3].data[11] > 0);
  assert.ok(shapes.every(s => s.normal.length === p.length && s.normal.every(Number.isFinite)));
  const idle = muscleDrivers('idle', Array.from({ length: 4 }, () => ({ swing: 0, load: 0, upper: 0, lower: 0, ankle: 0 })), 0);
  assert.ok(idle.every(v => v === 0));
  const loaded = muscleDrivers('gallop', [{ swing: 0, load: 1, upper: 0.1, lower: 0, ankle: 0 }, { swing: 0, load: 0, upper: 0, lower: 0, ankle: 0 }, { swing: 0, load: 1, upper: 0, lower: 0.2, ankle: 0 }, { swing: 1, load: 0, upper: 0, lower: 0.4, ankle: 0.5 }], 0.7);
  assert.ok(loaded[0] > 0.4 && loaded[2] > 0.6 && loaded[3] > 0.4 && loaded[5] > 0.4 && loaded[6] === 0.7);
});


test('fast IK preserves rear hock direction and reaches every hoof target', () => {
  for (const gait of ['gallop', 'charge']) for (const [i, leg] of LEG_REST.entries()) {
    let previous;
    for (let t = 0; t < GAITS[gait].period; t += 0.01) {
      const p = footPose(gait, t, i), flex = legFlex(gait, i, p) + (p.grounded ? (leg.front ? -0.08 : 0.08) * Math.sin(p.phase / GAITS[gait].stance * Math.PI) : 0);
      const target = { x: leg.foot.x + p.x, y: leg.foot.y + p.y };
      const result = solveLeg(leg.hip, leg.knee, leg.ankle, leg.foot, target, flex, leg.front ? p.x * 0.20 : p.x * 0.06, 0.95);
      near(result.joints[3].x, target.x, 0.002); near(result.joints[3].y, target.y, 0.002);
      if (!leg.front) assert.ok(result.joints[2].x > result.joints[1].x + 0.05, 'rear hock must stay behind the stifle');
      if (previous) assert.ok(Math.max(Math.abs(result.upper - previous.upper), Math.abs(result.lower - previous.lower), Math.abs(result.ankle - previous.ankle)) < 0.45, `${gait} ${leg.name} must not flip`);
      previous = result;
    }
  }
});


test('rest corrections keep normals unit length and leave the head and hooves untouched', () => {
  const binary = readFileSync(new URL('../bison.bin', import.meta.url)), count = binary.readUInt32LE(0), indexCount = binary.readUInt32LE(4);
  const positions = new Float32Array(binary.buffer, binary.byteOffset + 8, count * 3), normals = new Float32Array(binary.buffer, binary.byteOffset + 8 + count * 12, count * 3), indices = new Uint32Array(binary.buffer, binary.byteOffset + 8 + count * 32, indexCount);
  const original = positions.slice(), before = normals.slice(); correctRestStance(positions); correctRestNormals(original, positions, normals, indices);
  let changed = 0, underside = 0;
  for (let j = 0; j < count; j++) {
    const x = positions[j * 3], y = positions[j * 3 + 1], z = positions[j * 3 + 2], ox = original[j * 3], oy = original[j * 3 + 1], oz = original[j * 3 + 2];
    const delta = Math.hypot(normals[j * 3] - before[j * 3], normals[j * 3 + 1] - before[j * 3 + 1], normals[j * 3 + 2] - before[j * 3 + 2]);
    near(Math.hypot(normals[j * 3], normals[j * 3 + 1], normals[j * 3 + 2]), 1, 0.0001);
    if (x < -0.15 || (x < -0.07 && y < 0.06)) assert.ok(delta < 0.00001, 'head and front hoof normals must not change');
    if (ox > -0.035 && ox < 0.005 && oy > 0.11 && oy < 0.20 && Math.abs(oz) > 0.08 && Math.abs(oz) < 0.105) { underside++; assert.ok(normals[j * 3 + 2] * Math.sign(oz) > 0, 'underside normals must face outward'); }
    if (delta > 0.00001) changed++;
    if (x > 0.19) assert.ok(delta < 0.6, 'rear normal correction must stay smooth');
  }
  assert.ok(changed > 1000, 'corrected surfaces must update their normals');
  assert.ok(underside > 100, 'the source underside artifact must be covered');
});

test('underside source flaps are rounded without moving hooves or the center chest', () => {
  const positions = new Float32Array([-0.02, 0.12, 0.09, -0.02, 0.12, -0.09, -0.09, 0.035, 0.08, -0.02, 0.12, 0, 0.08, 0.22, 0.10]);
  const before = positions.slice(); correctUnderChest(positions);
  assert.ok(positions[0] < before[0] - 0.015 && positions[1] > before[1] + 0.035, 'outer flap must tuck toward the foreleg and rise');
  assert.ok(positions[3] < before[3] - 0.015 && positions[4] > before[4] + 0.035, 'both sides must be corrected');
  for (const j of [2, 3, 4]) for (let k = 0; k < 3; k++) near(positions[j * 3 + k], before[j * 3 + k]);
});

test('fast gaits keep body and inherited head motion restrained', () => {
  for (const gait of ['trot', 'gallop', 'charge']) {
    const c = GAITS[gait], samples = Array.from({ length: 200 }, (_, j) => motionPose(gait, j * c.period / 200));
    const range = key => Math.max(...samples.map(p => p[key])) - Math.min(...samples.map(p => p[key]));
    const worldPitch = samples.map(p => p.pitch + p.spinePitch + p.chestPitch + p.neckPitch + p.headPitch);
    assert.ok(range('bob') > 0.005 && range('bob') < 0.02);
    assert.ok(range('pitch') > 0.02 && range('pitch') < 0.09);
    assert.ok(Math.max(...worldPitch) - Math.min(...worldPitch) < 0.06, `${gait} head should not inherit exaggerated torso pitch`);
    near(motionPose(gait, c.period * 0.30, -1).surge, -motionPose(gait, c.period * 0.30, 1).surge);
  }
});

test('fast hoof position and horizontal velocity remain continuous at contact transitions', () => {
  const dt = 1e-6;
  for (const gait of ['turn', 'walk', 'trot', 'gallop', 'charge']) for (let leg = 0; leg < 4; leg++) {
    const c = GAITS[gait];
    for (const phase of [0, c.stance]) {
      const t = (phase - c.phases[leg]) * c.period;
      const a = footPose(gait, t - dt, leg), b = footPose(gait, t, leg), d = footPose(gait, t + dt, leg);
      assert.ok(Math.abs(a.x - d.x) < 0.0001 && Math.abs(a.y - d.y) < 0.0001);
      near((b.x - a.x) / dt, (d.x - b.x) / dt, 0.001);
    }
  }
});

test('moving body and head remain independent while grounded hooves reach their targets', async () => {
  const T = await import('three');
  for (const gait of ['walk', 'gallop', 'charge']) {
    const parent = new T.Group(), rig = makeRig(T, parent), head = [], roots = [];
    for (let j = 0; j < 100; j++) {
      const t = j * GAITS[gait].period / 100, pose = motionPose(gait, t);
      resetRig(rig); applyBodyPose(rig, pose, {}, gait, t); parent.updateMatrixWorld(true);
      head.push(rig.head.getWorldPosition(new T.Vector3()).y); roots.push(rig.root.position.x);
      for (const [i, leg] of rig.legs.entries()) {
        const p = footPose(gait, t, i), parentBone = leg.front ? rig.chest : rig.pelvis, rest = leg.front ? rig.rest.chest : rig.rest.pelvis;
        const local = point => ({ x: point.x - rest.x, y: point.y - rest.y, z: point.z - rest.z });
        const target = parentBone.worldToLocal(new T.Vector3(leg.foot.x + p.x, leg.foot.y + p.y, leg.foot.z));
        const load = p.grounded ? Math.sin(p.phase / GAITS[gait].stance * Math.PI) : 0;
        const fast = gait === 'gallop' || gait === 'charge', flex = legFlex(gait, i, p) + (leg.front ? -0.08 : 0.08) * (fast ? load : 0);
        const angles = solveLeg(local(leg.hip), local(leg.knee), local(leg.ankle), local(leg.foot), target, flex, leg.front ? p.x * 0.20 : fast ? p.x * 0.06 : 0, fast ? 0.95 : 0.985);
        near(angles.joints[3].x, target.x, 0.002); near(angles.joints[3].y, target.y, 0.002);
        if (p.grounded) assert.ok(Math.hypot(angles.shift.x, angles.shift.y) < 0.075, `${gait} grounded hip shift stays local`);
      }
    }
    const range = values => Math.max(...values) - Math.min(...values);
    assert.ok(range(head) > (gait === 'walk' ? 0.003 : 0.015) && range(head) < (gait === 'walk' ? 0.008 : 0.07), `${gait} head motion should be restrained but not rigid`);
    if (gait !== 'walk') assert.ok(range(roots) > 0.015 && range(roots) < 0.03, `${gait} body must surge without moving planted targets`);
  }
});

test('coincident mesh seam vertices have identical baked weights', async () => {
  const T = await import('three');
  const { decodeWeights } = await import('../bisonPaint.js');
  const binary = readFileSync(new URL('../bison.bin', import.meta.url));
  const count = binary.readUInt32LE(0);
  const positions = new Float32Array(binary.buffer, binary.byteOffset + 8, count * 3);
  correctRestStance(positions);
  const rig = makeRig(T, new T.Group());
  const file = readFileSync(new URL('../bison.weights', import.meta.url));
  const skin = decodeWeights(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength), count, rig.bones.length);
  const groups = new Map(); let duplicates = 0;
  const influences = j => {
    const result = new Map();
    for (let k = 0; k < 4; k++) if (skin.weights[j * 4 + k]) result.set(skin.indices[j * 4 + k], skin.weights[j * 4 + k]);
    return [...result].sort((a, b) => a[0] - b[0]);
  };
  for (let j = 0; j < count; j++) {
    const key = Array.from(positions.subarray(j * 3, j * 3 + 3), x => x.toFixed(6)).join(',');
    if (groups.has(key)) { duplicates++; assert.deepEqual(influences(j), influences(groups.get(key)), `seam at ${key}`); }
    else groups.set(key, j);
  }
  assert.ok(duplicates > 1000);
});

test('the actual skinned mesh does not develop long spikes during walk and gallop', async () => {
  const T = await import('three');
  const { decodeWeights } = await import('../bisonPaint.js');
  const binary = readFileSync(new URL('../bison.bin', import.meta.url));
  const count = binary.readUInt32LE(0), indexCount = binary.readUInt32LE(4);
  const positions = new Float32Array(binary.buffer, binary.byteOffset + 8, count * 3);
  const triangles = new Uint32Array(binary.buffer, binary.byteOffset + 8 + count * 32, indexCount);
  correctRestStance(positions);
  const model = new T.Group(), rig = makeRig(T, model);
  const file = readFileSync(new URL('../bison.weights', import.meta.url));
  const skin = decodeWeights(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength), count, rig.bones.length);
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.BufferAttribute(positions, 3));
  geometry.setAttribute('skinIndex', new T.BufferAttribute(skin.indices, 4));
  geometry.setAttribute('skinWeight', new T.BufferAttribute(skin.weights, 4));
  const mesh = new T.SkinnedMesh(geometry); model.add(mesh); model.updateMatrixWorld(true); mesh.bind(rig.skeleton);
  for (const [gait, t] of [['walk', 0.2], ['gallop', 0.1], ['gallop', 0.2], ['gallop', 0.49], ['gallop', 0.6]]) {
    const pose = motionPose(gait, t), fast = gait === 'gallop';
    resetRig(rig); applyBodyPose(rig, pose, {}, gait, t); model.updateMatrixWorld(true);
    for (const [i, leg] of rig.legs.entries()) {
      const p = footPose(gait, t, i), parent = leg.front ? rig.chest : rig.pelvis;
      const rest = leg.front ? rig.rest.chest : rig.rest.pelvis;
      const local = point => ({ x: point.x - rest.x, y: point.y - rest.y, z: point.z - rest.z });
      const target = parent.worldToLocal(new T.Vector3(leg.foot.x + p.x, leg.foot.y + p.y, leg.foot.z));
      const load = p.grounded ? Math.sin(p.phase / GAITS[gait].stance * Math.PI) : 0;
      const flex = legFlex(gait, i, p) + (leg.front ? -0.08 : 0.08) * (fast ? load : 0);
      const a = solveLeg(local(leg.hip), local(leg.knee), local(leg.ankle), local(leg.foot), target, flex, leg.front ? p.x * 0.20 : fast ? p.x * 0.06 : 0, fast ? 0.95 : 0.985);
      leg.upper.position.x += a.shift.x; leg.upper.position.y += a.shift.y;
      if (p.grounded) leg.upper.position.z += Math.max(-0.075, Math.min(0.075, target.z - leg.foot.z));
      leg.upper.rotation.z = a.upper; leg.lower.rotation.z = a.lower; leg.ankleBone.rotation.z = a.ankle;
      leg.hoof.rotation.z = a.foot - (pose.pitch + (leg.front ? rig.spine.rotation.z + rig.chest.rotation.z : rig.pelvis.rotation.z));
    }
    model.updateMatrixWorld(true); rig.skeleton.update();
    const transformed = Array.from({ length: count }, (_, j) => mesh.applyBoneTransform(j, new T.Vector3().fromArray(positions, j * 3)));
    let maxStretch = 0;
    for (let j = 0; j < triangles.length; j += 3) for (let k = 0; k < 3; k++) {
      const a = triangles[j + k], b = triangles[j + (k + 1) % 3];
      const restLength = Math.hypot(positions[a * 3] - positions[b * 3], positions[a * 3 + 1] - positions[b * 3 + 1], positions[a * 3 + 2] - positions[b * 3 + 2]);
      maxStretch = Math.max(maxStretch, transformed[a].distanceTo(transformed[b]) - restLength);
    }
    assert.ok(maxStretch < 0.055, `${gait} at ${t}: mesh edge stretched by ${maxStretch}`);
  }
});


test('pose cross-fades start and finish smoothly and clamp outside the transition', () => {
  near(transitionAlpha(0), 0); near(transitionAlpha(0.55), 1);
  near(transitionAlpha(-1), 0); near(transitionAlpha(1), 1);
  const dt = 0.00001;
  assert.ok(transitionAlpha(dt) / dt < 0.001);
  assert.ok((1 - transitionAlpha(0.55 - dt)) / dt < 0.001);
  for (let t = 0; t < 0.55; t += 0.01) assert.ok(transitionAlpha(t + 0.01) >= transitionAlpha(t));
});


test('tail bones influence tail shells, never the rump', async () => {
  const T = await import('three');
  const { classifyTail, decodeWeights } = await import('../bisonPaint.js');
  const binary = readFileSync(new URL('../bison.bin', import.meta.url));
  const count = binary.readUInt32LE(0), indexCount = binary.readUInt32LE(4);
  const positions = new Float32Array(binary.buffer, binary.byteOffset + 8, count * 3);
  const triangles = new Uint32Array(binary.buffer, binary.byteOffset + 8 + count * 32, indexCount);
  correctRestStance(positions);
  const parts = classifyTail(positions, triangles), model = new T.Group(), rig = makeRig(T, model);
  const file = readFileSync(new URL('../bison.weights', import.meta.url));
  const skin = decodeWeights(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength), count, rig.bones.length);
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.BufferAttribute(positions, 3));
  geometry.setAttribute('skinIndex', new T.BufferAttribute(skin.indices, 4));
  geometry.setAttribute('skinWeight', new T.BufferAttribute(skin.weights, 4));
  const mesh = new T.SkinnedMesh(geometry); model.add(mesh); model.updateMatrixWorld(true); mesh.bind(rig.skeleton);
  rig.tail1.rotation.y = 0.6; rig.tail2.rotation.z = 0.4; rig.tail3.rotation.y = -0.5;
  model.updateMatrixWorld(true); rig.skeleton.update();
  let driven = 0, rump = 0, moved = 0;
  for (let j = 0; j < count; j++) {
    let tailWeight = 0;
    for (let k = 0; k < 4; k++) if (rig.bones[skin.indices[j * 4 + k]].name.startsWith('tail')) tailWeight += skin.weights[j * 4 + k];
    if (parts.tail[j]) { if (tailWeight > 0.5) driven++; }
    else {
      assert.equal(tailWeight, 0, 'rump or another body surface must never follow the tail');
      if (positions[j * 3] > 0.38 && positions[j * 3 + 1] > 0.30) {
        rump++;
        const rest = new T.Vector3().fromArray(positions, j * 3), deformed = mesh.applyBoneTransform(j, rest.clone());
        if (deformed.distanceTo(rest) > 1e-5) moved++;
      }
    }
  }
  assert.ok(driven > 500 && rump > 100 && moved === 0);
  // Reproduce an ordinary tail swish and check all real tail triangle edges.
  rig.tail1.rotation.set(0, 0.23, 0.30); rig.tail2.rotation.set(0, 0.23 * 0.72, 0.30 * 0.42); rig.tail3.rotation.set(0, 0.23 * 0.52, 0.30 * 0.28);
  model.updateMatrixWorld(true); rig.skeleton.update();
  const posed = Array.from({ length: count }, (_, j) => mesh.applyBoneTransform(j, new T.Vector3().fromArray(positions, j * 3)));
  let maxStretch = 0;
  for (let j = 0; j < triangles.length; j += 3) for (let k = 0; k < 3; k++) {
    const a = triangles[j + k], b = triangles[j + (k + 1) % 3];
    if (!parts.tail[a] && !parts.tail[b]) continue;
    const rest = Math.hypot(positions[a * 3] - positions[b * 3], positions[a * 3 + 1] - positions[b * 3 + 1], positions[a * 3 + 2] - positions[b * 3 + 2]);
    maxStretch = Math.max(maxStretch, posed[a].distanceTo(posed[b]) - rest);
  }
  assert.ok(maxStretch < 0.006, `tail attachment stretches by ${maxStretch}`);
});

test('gait phase alignment minimizes the change in hoof positions', () => {
  const cost = (from, t, to, u) => Array.from({ length: 4 }, (_, i) => {
    const a = footPose(from, t, i), b = footPose(to, u, i);
    return (a.x - b.x) ** 2 + 2 * (a.y - b.y) ** 2 + (GAITS[from].stride && a.grounded !== b.grounded ? 0.001 : 0);
  }).reduce((a, b) => a + b, 0);
  for (const [from, to] of [['idle','walk'], ['walk','gallop'], ['gallop','walk'], ['gallop','trot'], ['trot','gallop']]) {
    for (const t of [0.1, 0.3, 0.6]) {
      const aligned = alignGaitTime(from, t, to);
      assert.ok(aligned >= 0 && aligned < GAITS[to].period);
      assert.ok(cost(from, t, to, aligned) <= cost(from, t, to, 0) + 1e-9);
    }
  }
  assert.equal(alignGaitTime('gallop', 0.3, 'idle'), 0);
});


test('turn release slows gradually before returning to idle', () => {
  let state = { speed: 0, steer: 1, heading: 0, direction: 1 }, previous = Infinity;
  for (let i = 0; i < 80; i++) {
    const next = driveStep(state, { forward: 0, turn: 0, fast: false }, 1 / 60, 2.75);
    const step = next.heading - state.heading;
    assert.ok(step >= 0 && step <= previous + 1e-9);
    if (i === 0) assert.equal(next.gait, 'turn');
    previous = step; state = next;
  }
  assert.equal(state.gait, 'idle'); near(state.speed, 0);
});

test('a planted hoof carries its offset into swing and eases it away', () => {
  for (const gait of ['turn', 'walk', 'gallop']) {
    const c = GAITS[gait];
    near(swingOffsetWeight(gait, c.stance), 1);
    near(swingOffsetWeight(gait, c.stance + (1 - c.stance) * 0.4), 0);
    let previous = 1;
    for (let q = c.stance; q < 1; q += 0.005) {
      const weight = swingOffsetWeight(gait, q);
      assert.ok(weight >= 0 && weight <= previous + 1e-8); previous = weight;
    }
  }
});

test('interrupted raised feet settle to the floor before reaching idle', () => {
  const start = { x: 0.09, y: 0.08, z: -0.03 };
  const first = settleFootPose(start, 0);
  near(first.x, start.x); near(first.y, start.y); near(first.z, start.z);
  let previousHeight = start.y;
  for (let t = 0; t < 0.85; t += 0.01) {
    const p = settleFootPose(start, t);
    assert.ok(p.y >= 0 && p.y <= previousHeight + 1e-8);
    previousHeight = p.y;
  }
  const landed = settleFootPose(start, 0.45); near(landed.y, 0); assert.ok(landed.grounded);
  const idle = settleFootPose(start, 0.85); near(idle.x, 0); near(idle.y, 0); near(idle.z, 0);
});

test('the IK solution has no neutral-pose discontinuity', () => {
  for (const leg of LEG_REST) for (const reach of [0.95, 0.985]) {
    const target = { x: leg.foot.x + 1e-7, y: leg.foot.y };
    const r = solveLeg(leg.hip, leg.knee, leg.ankle, leg.foot, target, 0, 0, reach);
    assert.ok(Math.abs(r.upper) < 1e-4 && Math.abs(r.lower) < 1e-4 && Math.hypot(r.shift.x, r.shift.y) < 1e-5);
  }
});

test('walk and trot head height remains restrained over a full stride', async () => {
  const T = await import('three');
  for (const gait of ['walk', 'trot']) {
    const model = new T.Group(), rig = makeRig(T, model), heights = [];
    for (let j = 0; j < 120; j++) {
      const t = GAITS[gait].period * j / 120;
      resetRig(rig); applyBodyPose(rig, motionPose(gait, t), {}, gait, t); model.updateMatrixWorld(true);
      heights.push(rig.head.getWorldPosition(new T.Vector3()).y);
    }
    assert.ok(Math.max(...heights) - Math.min(...heights) < 0.03);
  }
});


test('turning hoof preserves both world position and yaw through lift-off', async () => {
  const T = await import('three');
  for (const sign of [-1, 1]) {
    const heading = sign * 0.25;
    const plant = { point: new T.Vector3(0.4, 0.1, -0.3), heading: 0 };
    const nominal = new T.Vector3(0.46, 0.1, -0.25);
    const before = updateHoofContact(nominal, plant, null, true, 1 / 60, heading, 0);
    const after = updateHoofContact(nominal, plant, null, false, 1 / 60, heading, 1);
    near(after.target.distanceTo(before.target), 0); near(after.yaw, before.yaw);
    const mid = updateHoofContact(nominal, null, after.offset, false, 1 / 60, heading, 0.5);
    near(mid.yaw, before.yaw * 0.5);
    const end = updateHoofContact(nominal, null, after.offset, false, 1 / 60, heading, 0);
    near(end.target.distanceTo(nominal), 0); near(end.yaw, 0);
    const frozen = updateHoofContact(nominal, plant, null, true, 0, heading, 0);
    near(frozen.target.distanceTo(plant.point), 0);
  }
});


test('walking keeps the front body level across both halves of the stride', async () => {
  const T = await import('three');
  const model = new T.Group(), rig = makeRig(T, model), head = [], chest = [];
  for (let j = 0; j < 200; j++) {
    const t = GAITS.walk.period * j / 200;
    resetRig(rig); applyBodyPose(rig, motionPose('walk', t), {}, 'walk', t); model.updateMatrixWorld(true);
    head.push(rig.head.getWorldPosition(new T.Vector3()).y);
    chest.push(rig.chest.getWorldPosition(new T.Vector3()).y);
  }
  const range = values => Math.max(...values) - Math.min(...values);
  assert.ok(range(head) < 0.008 && range(chest) < 0.006, 'front should not pitch down dramatically');
  for (let j = 0; j < 100; j++) {
    assert.ok(Math.abs(head[j] - head[j + 100]) < 0.001, 'head should not dip on only one side of the stride');
    assert.ok(Math.abs(chest[j] - chest[j + 100]) < 0.001, 'shoulders should have balanced support beats');
  }
});
