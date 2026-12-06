// Vehicle.js — small arcade control vehicle (stand-in for the C++ ControlVehicle rig).
// Kinematic bicycle-lite with a velocity split (forward/lateral grip) so it can slide
// a little in the dirt, plus impact response (speed scrub + yaw kick + shake hooks).

import * as THREE from 'three';

export class Vehicle {
  constructor(scene) {
    this.x = 0; this.z = 6;
    this.heading = Math.PI;      // facing -Z (three.js forward is -Z for the course)
    this.vx = 0; this.vz = 0;
    this.speed = 0;              // signed forward speed [m/s]
    this.steerVis = 0;
    this.yawKick = 0;
    this.wheelSpin = 0;
    this.liftY = 0;              // root growing underneath picks the car up
    this.liftPitch = 0;
    this.liftRoll = 0;
    this.circles = [{ x: 0, z: 0, r: 0.98 }, { x: 0, z: 0, r: 0.98 }];
    this.syncCircles();
    this.mesh = buildCarMesh();
    scene.add(this.mesh);
    this.updateMesh(0);
  }

  syncCircles() {
    const fx = Math.sin(this.heading), fz = Math.cos(this.heading);
    this.circles[0].x = this.x + fx * 1.02; this.circles[0].z = this.z + fz * 1.02;
    this.circles[1].x = this.x - fx * 1.02; this.circles[1].z = this.z - fz * 1.02;
  }

  // heading unit vectors: forward = (sin h, cos h) in XZ; car travels toward -Z when h = PI
  forward() { return { x: Math.sin(this.heading), z: Math.cos(this.heading) }; }

  update(dt, input) {
    const fwd = this.forward();
    // Decompose velocity into forward / lateral
    let vF = this.vx * fwd.x + this.vz * fwd.z;
    let vLx = this.vx - vF * fwd.x, vLz = this.vz - vF * fwd.z;

    // Longitudinal
    const accel = 13.5, brake = 24.0, maxF = 27.0, maxR = 9.0;
    if (input.throttle > 0) vF += accel * input.throttle * dt * (vF < 0 ? 2.2 : 1.0); // throttle doubles as reverse-brake
    if (input.brake > 0) {
      if (vF > 0.4) vF -= brake * input.brake * dt;
      else vF = Math.max(-maxR, vF - 7.5 * input.brake * dt);
    }
    vF -= vF * 0.22 * dt + Math.sign(vF) * 0.35 * dt;         // drag + rolling resistance
    if (Math.abs(vF) < 0.12 && input.throttle === 0 && input.brake === 0) vF = 0;
    vF = Math.max(-maxR, Math.min(maxF, vF));

    // Steering: less authority with speed, handbrake loosens the rear
    const steerTarget = input.steer * 0.58 / (1.0 + Math.abs(vF) * 0.045);
    this.steerVis += (steerTarget - this.steerVis) * Math.min(1, dt * 9);
    const grip = input.handbrake ? 4.2 : 8.5;
    if (Math.abs(vF) > 0.05) {
      const yawRate = (vF / 2.55) * Math.tan(this.steerVis) * (input.handbrake ? 1.25 : 1.0);
      this.heading -= yawRate * dt; // sign: steer + = right turn toward -X when facing -Z... tuned below in mesh
    }
    this.yawKick *= Math.exp(-6.0 * dt);
    this.heading += this.yawKick * dt;

    // Lateral velocity bleeds off through tyre grip (lower grip = longer slide)
    const latDecay = Math.exp(-grip * dt);
    vLx *= latDecay; vLz *= latDecay;

    const nf = this.forward();
    this.vx = nf.x * vF + vLx;
    this.vz = nf.z * vF + vLz;
    this.x += this.vx * dt;
    this.z += this.vz * dt;
    this.speed = vF;

    // Soft corridor walls at |x| = 16.5
    if (Math.abs(this.x) > 16.5) {
      this.x = Math.sign(this.x) * 16.5;
      this.vx *= 0.4;
    }
    this.syncCircles();
    this.wheelSpin += (vF / 0.34) * dt;
    this.updateMesh(dt);
  }

  // Roots under the car lift it: ride up onto the root surface (smoothed),
  // pitching/rolling with the height difference across the four contact patches.
  setLift(hF, hR, hL, hRt, dt) {
    const targetY = Math.max(hF, hR, hL, hRt) * 0.94;
    const k = Math.min(1, dt * 6.5);
    this.liftY += (targetY - this.liftY) * k;
    const pitch = THREE.MathUtils.clamp(Math.atan2(hF - hR, 2.04), -0.45, 0.45);
    const roll = THREE.MathUtils.clamp(Math.atan2(hL - hRt, 1.7), -0.45, 0.45);
    this.liftPitch += (pitch - this.liftPitch) * k;
    this.liftRoll += (roll - this.liftRoll) * k;
  }

  applyImpact(ev) {
    // Scrub velocity into the root, add a yaw kick proportional to offset of the hit.
    const scrub = Math.min(0.55, 0.10 + ev.strength * 0.02);
    this.vx *= (1 - scrub);
    this.vz *= (1 - scrub);
    const fwd = this.forward();
    const hitAhead = ((this.circles[0].x - this.x) * ev.nx + (this.circles[0].z - this.z) * ev.nz) > 0 ? 1 : -1;
    const side = (fwd.x * ev.nz - fwd.z * ev.nx) * hitAhead;
    this.yawKick += side * Math.min(2.4, ev.strength * 0.16);
    this.syncCircles();
  }

  reset(x, z) {
    this.x = x; this.z = z; this.heading = Math.PI;
    this.vx = 0; this.vz = 0; this.speed = 0; this.yawKick = 0;
    this.liftY = 0; this.liftPitch = 0; this.liftRoll = 0;
    this.syncCircles();
    this.updateMesh(0);
  }

  updateMesh() {
    this.mesh.position.set(this.x, this.liftY, this.z);
    const f0 = this.forward();
    this.mesh.rotation.y = Math.atan2(-f0.x, -f0.z); // mesh nose is local -Z
    this.mesh.rotation.x = this.liftPitch;           // nose up/down over roots
    const w = this.mesh.userData.wheels;
    if (w) {
      for (const wheel of w) wheel.rotation.x = this.wheelSpin;
      if (w[0]) w[0].parent.rotation.y = this.steerVis * 0.9;
      if (w[1]) w[1].parent.rotation.y = this.steerVis * 0.9;
    }
    // body roll flavour from lateral slide + root-lift roll
    const fwd = this.forward();
    const latV = this.vx * fwd.z - this.vz * fwd.x;
    this.mesh.rotation.z = THREE.MathUtils.clamp(latV * 0.012, -0.06, 0.06) + this.liftRoll;
  }
}

function buildCarMesh() {
  const car = new THREE.Group();
  const paint = new THREE.MeshStandardMaterial({ color: 0xb8bec9, metalness: 0.75, roughness: 0.32 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x14161a, metalness: 0.3, roughness: 0.7 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x1c2733, metalness: 0.9, roughness: 0.12 });

  const body = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.52, 4.15), paint);
  body.position.y = 0.55; body.castShadow = true; car.add(body);
  const nose = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.34, 0.9), paint);
  nose.position.set(0, 0.46, -1.95); nose.castShadow = true; car.add(nose);
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.48, 1.9), glass);
  cabin.position.set(0, 1.0, 0.25); cabin.castShadow = true; car.add(cabin);
  const wing = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.07, 0.42), dark);
  wing.position.set(0, 1.02, 2.0); car.add(wing);
  const splitter = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.1, 0.5), dark);
  splitter.position.set(0, 0.18, -2.2); car.add(splitter);
  // lamp lenses (visual only in this demo)
  const lensF = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.12, 0.06),
    new THREE.MeshStandardMaterial({ color: 0xdfe8ff, emissive: 0x445577, emissiveIntensity: 0.6 }));
  lensF.position.set(0, 0.62, -2.36); car.add(lensF);
  const lensR = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.11, 0.06),
    new THREE.MeshStandardMaterial({ color: 0x550000, emissive: 0x881111, emissiveIntensity: 0.7 }));
  lensR.position.set(0, 0.66, 2.09); car.add(lensR);

  const wheelGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.26, 14);
  wheelGeo.rotateZ(Math.PI / 2);
  const tyreMat = new THREE.MeshStandardMaterial({ color: 0x0c0c0e, roughness: 0.95 });
  const wheels = [];
  const positions = [[-0.82, -1.38], [0.82, -1.38], [-0.82, 1.38], [0.82, 1.38]];
  for (const [wx, wz] of positions) {
    const pivot = new THREE.Group();
    pivot.position.set(wx, 0.34, wz);
    const wheel = new THREE.Mesh(wheelGeo, tyreMat);
    wheel.castShadow = true;
    pivot.add(wheel);
    car.add(pivot);
    wheels.push(wheel);
    wheel.userData.pivot = pivot;
  }
  // expose pivots for steering: store wheel meshes; updateMesh rotates parent (pivot)
  car.userData.wheels = wheels.map((w) => { w.parent.userData.isPivot = true; return w; });
  return car;
}
