import * as THREE from 'three';
import { SEABED_Y } from './SharkReefMaze.js';

function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }

const _beamGeo = new THREE.ConeGeometry(2.4, 16.5, 16, 1, true);
_beamGeo.translate(0, -8.25, 0);
_beamGeo.rotateX(-Math.PI / 2);

/**
 * Builds one sleek, armored Deep-Sea Underwater Recon Sub-Rover (ZERO weapons/guns —
 * pure mobility & deep-ocean survival chassis with twin headlights, ducted thrusters, and heavy wheels!)
 */
function createSubRoverMesh(bodyColorHex, accentHex, idx) {
  const root = new THREE.Group();
  root.name = `SubRover_${idx}`;

  const chassis = new THREE.Group();
  root.add(chassis);

  const hullMat = new THREE.MeshStandardMaterial({ color: bodyColorHex, roughness: 0.36, metalness: 0.45 });
  const trimMat = new THREE.MeshStandardMaterial({ color: accentHex, roughness: 0.32, metalness: 0.52 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x1a222b, roughness: 0.55, metalness: 0.65 });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x38bdf8,
    emissive: 0x0c4a6e,
    emissiveIntensity: 0.45,
    roughness: 0.12,
    metalness: 0.15,
    transparent: true,
    opacity: 0.78,
  });
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x181c22, roughness: 0.82, metalness: 0.15 });
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xfff7d6 });
  const warnMat = new THREE.MeshBasicMaterial({ color: 0x22d3ee });
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xfff3c4,
    transparent: true,
    opacity: 0.13,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  // Main armored hydrodynamic lower hull
  const lowerHull = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.72, 4.15), hullMat);
  lowerHull.position.set(0, 0.92, 0);
  lowerHull.castShadow = true;
  lowerHull.receiveShadow = true;
  chassis.add(lowerHull);

  // Sloped nose bumper (rounded impact bar)
  const nose = new THREE.Mesh(new THREE.BoxGeometry(1.95, 0.52, 0.78), trimMat);
  nose.position.set(0, 0.84, 2.25);
  nose.rotation.x = 0.22;
  nose.castShadow = true;
  chassis.add(nose);

  // Pressurized Deep-Sea Bathysphere Cockpit Dome
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.68, 2.05), darkMat);
  cabin.position.set(0, 1.54, 0.08);
  cabin.castShadow = true;
  chassis.add(cabin);

  const visor = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.48, 0.95), glassMat);
  visor.position.set(0, 1.56, 0.92);
  visor.rotation.x = -0.24;
  chassis.add(visor);

  // Roof beacon strobe (flashes amber/red when rammed by a shark!)
  const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 0.22, 10), warnMat);
  beacon.position.set(0, 1.98, -0.25);
  chassis.add(beacon);

  // Side hydro-stabilizer fenders + ballast pods
  for (const sx of [-1, 1]) {
    const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 2.75, 10), trimMat);
    pod.rotation.x = Math.PI / 2;
    pod.position.set(sx * 1.18, 1.02, -0.15);
    pod.castShadow = true;
    chassis.add(pod);

    // Rear ducted prop-thruster housing
    const duct = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.28, 0.62, 12), darkMat);
    duct.rotation.x = Math.PI / 2;
    duct.position.set(sx * 0.74, 1.08, -2.18);
    chassis.add(duct);

    const glow = new THREE.Mesh(new THREE.CircleGeometry(0.22, 10), new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide }));
    glow.position.set(sx * 0.74, 1.08, -2.50);
    chassis.add(glow);

    // Forward deep-sea headlights + volumetric cones
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), lampMat);
    lamp.position.set(sx * 0.72, 1.02, 2.58);
    chassis.add(lamp);

    const beam = new THREE.Mesh(_beamGeo, beamMat);
    beam.position.set(sx * 0.72, 1.02, 2.62);
    beam.rotation.y = sx * 0.06;
    beam.name="RoverBeam";
    chassis.add(beam);
  }

  // 4 Oversized Deep-Sea Seafloor Wheels
  const wheels = [];
  const wheelGeo = new THREE.CylinderGeometry(0.56, 0.56, 0.44, 16);
  wheelGeo.rotateZ(Math.PI / 2);
  const hubGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.48, 8);
  hubGeo.rotateZ(Math.PI / 2);

  for (const [wx, wz] of [[-1.18, 1.38], [1.18, 1.38], [-1.18, -1.35], [1.18, -1.35]]) {
    const wg = new THREE.Group();
    wg.position.set(wx, 0.56, wz);
    wg.add(new THREE.Mesh(wheelGeo, wheelMat));
    wg.add(new THREE.Mesh(hubGeo, trimMat));
    root.add(wg);
    wheels.push(wg);
  }

  // Real SpotLight on lead vehicle so the reef corridor lights up cinematically!
  if (idx === 0) {
    const spot = new THREE.SpotLight(0xfff1c2, 0.38, 5, Math.PI * 0.28, 0.55, 1.3);
    spot.position.set(0, 1.35, 2.55);
    const tgt = new THREE.Object3D();
    tgt.position.set(0, -0.3, 18.0);
    chassis.add(spot, tgt);
    spot.target = tgt;
  }

  return { root, chassis, wheels, warnMat };
}

/**
 * Manages the Underwater Deep-Sea Sub-Rover Convoy navigating the Continuous Reef Maze!
 * Supports both Auto-Convoy AI and Player WASD control, with realistic physical ram-bump recoil!
 */
export function createUnderwaterVehicleConvoy(reefMaze, onImpactVfx) {
  const root = new THREE.Group();
  root.name = 'UnderwaterVehicleConvoy';

  const specs = [
    { name: 'Recon-01 (Lead)',   body: 0xe69f24, accent: 0xf4f7fa, zOff: -12.0, xOff:  0.0, baseSpeed: 11.8 },
    { name: 'Recon-02 (Flank)',  body: 0xd96b27, accent: 0xcbd5e1, zOff: -27.5, xOff: -3.2, baseSpeed: 11.6 },
    { name: 'Recon-03 (Rear)',   body: 0x3b82c4, accent: 0xe2e8f0, zOff: -42.0, xOff: +3.0, baseSpeed: 11.7 },
  ];

  const vehicles = specs.map((sp, i) => {
    const rig = createSubRoverMesh(sp.body, sp.accent, i);
    root.add(rig.root);
    const v = {
      id: i,
      name: sp.name,
      rig,
      pos: new THREE.Vector3(sp.xOff, SEABED_Y, sp.zOff),
      vel: new THREE.Vector3(0, 0, sp.baseSpeed),
      heading: 0, // 0 = +Z forward
      speed: sp.baseSpeed,
      baseSpeed: sp.baseSpeed,
      radius: 2.35,
      halfLen: 2.55,
      fuel: 100.0,
      // Natural physical recoil state when bumped/rammed by a Hammerhead Shark!
      impVx: 0,
      impVz: 0,
      joltRoll: 0,
      joltRollVel: 0,
      joltPitch: 0,
      joltPitchVel: 0,
      joltBounceY: 0,
      joltBounceVel: 0,
      hitFlash: 0,
      hitCount: 0,
      spin: 0,
      staggerTimer: 0,
    };
    rig.root.position.copy(v.pos);
    return v;
  });

  const keys = { w: false, a: false, s: false, d: false, shift: false };
  let playerControl = false;

  window.addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    if (k === 'w' || k === 'arrowup') keys.w = true;
    if (k === 's' || k === 'arrowdown') keys.s = true;
    if (k === 'a' || k === 'arrowleft') keys.a = true;
    if (k === 'd' || k === 'arrowright') keys.d = true;
    if (k === 'shift') keys.shift = true;
  });
  window.addEventListener('keyup', (e) => {
    const k = e.key.toLowerCase();
    if (k === 'w' || k === 'arrowup') keys.w = false;
    if (k === 's' || k === 'arrowdown') keys.s = false;
    if (k === 'a' || k === 'arrowleft') keys.a = false;
    if (k === 'd' || k === 'arrowright') keys.d = false;
    if (k === 'shift') keys.shift = false;
  });

  /**
   * Natural physical ram/bump impulse imparted by a Hammerhead Shark glancing off this vehicle!
   */
  function applyRamImpulse(v, dirX, dirZ, strength, hitPoint, isOverhead = false) {
    const len = Math.max(0.001, Math.hypot(dirX, dirZ));
    const nx = dirX / len;
    const nz = dirZ / len;

    const rightX = Math.cos(v.heading), rightZ = -Math.sin(v.heading);
    const side = nx * rightX + nz * rightZ;
    const forward = -nx * rightZ + nz * rightX;
    const force = strength * (isOverhead ? .23 : .82);
    v.impVx = clamp(v.impVx + nx * force, -10, 10);
    v.impVz = clamp(v.impVz + nz * force, -12, 7);
    // Offset contact produces yaw, while a centred strike only translates.
    const torque = hitPoint ? (hitPoint.z-v.pos.z)*nx - (hitPoint.x-v.pos.x)*nz : 0;
    v.spin = clamp(v.spin + torque * force * .18, -2.5, 2.5);
    v.joltRollVel = clamp(v.joltRollVel - side * force * .36,-3,3);
    v.joltPitchVel = clamp(v.joltPitchVel + forward * force * .24 + (isOverhead ? 1.9 : 0),-2,2);
    v.joltBounceVel = isOverhead ? -1.6 : .11 * force;
    v.speed *= isOverhead ? .58 : 1 - .36*Math.max(0,-forward);
    v.hitFlash = 1.10;
    v.staggerTimer = isOverhead ? 0.32 : 0.25;
    v.hitCount++;

    if (onImpactVfx && hitPoint) {
      onImpactVfx(hitPoint, nx, nz, strength);
    }
  }

  const _avoid = { x: 0, z: 0 };

  function update(dt, speedMult = 1.0) {
    const lead = vehicles[0];

    for (let i = 0; i < vehicles.length; i++) {
      const v = vehicles[i];

      const fuelSlow = v.fuel <= 1.0 ? 0.92 : (v.fuel < 20.0 ? 0.96 : 1.0);
      const dragFactor = Math.max(0.70, fuelSlow);

      if (v.fuel < 100) {
        v.fuel = Math.min(100, v.fuel + dt * 2.2);
      } else {
        v.fuel = Math.max(0, v.fuel - dt * 0.14);
      }

      if (i === 0 && playerControl) {
        // Player drives Lead Recon-01 briskly through the reef maze!
        const steer = (keys.a ? 1 : 0) - (keys.d ? 1 : 0);
        const throttle = (keys.w ? 1 : 0) - (keys.s ? 0.65 : 0);
        const boost = keys.shift ? 1.32 : 1.0;
        const tgtSpd = (9.2 + throttle * 5.4) * boost * speedMult * dragFactor;
        v.speed += (tgtSpd - v.speed) * Math.min(1, dt * 5.2);
        v.heading = clamp(v.heading + steer * dt * 1.55, -1.15, 1.15);
        v.heading *= Math.max(0, 1 - dt * 0.45); // Gentle self-centering along straight maze
      } else {
        // Auto-Convoy AI: cruises briskly down the straight reef canyon while avoiding boulders!
        const lookZ = v.pos.z + 12.5;
        let tgtX = reefMaze.getMazeCenterlineX(lookZ);
        if (i === 1) tgtX -= 2.4;
        if (i === 2) tgtX += 2.2;

        reefMaze.computeBoulderAvoidance(v.pos, v.radius, 7.5, _avoid);

        // Keep convoy spacing smoothly behind Lead vehicle
        let desiredSpd = v.baseSpeed * speedMult * dragFactor;
        if (i > 0) {
          const desiredZ = lead.pos.z - i * 14.5;
          const dzErr = desiredZ - v.pos.z;
          desiredSpd = clamp((lead.speed + dzErr * 0.55) * dragFactor, 6.5 * speedMult, 16.5 * speedMult);
        }
        if (v.staggerTimer > 0) {
          v.staggerTimer = Math.max(0, v.staggerTimer - dt);
          desiredSpd *= 0.90; // Brief crisp ram jolt without bogging down!
        }

        const desiredXDir = clamp((tgtX - v.pos.x) * 0.16 + _avoid.x * 0.08, -0.85, 0.85);
        const desiredHeading = Math.atan2(desiredXDir, 1.0);
        let dH = desiredHeading - v.heading;
        while (dH > Math.PI) dH -= Math.PI * 2;
        while (dH < -Math.PI) dH += Math.PI * 2;

        v.heading += clamp(dH, -1.75 * dt, 1.75 * dt);
        v.speed += (desiredSpd - v.speed) * Math.min(1, dt * 5.2);
      }

      // Exponential water damping on ram impulse velocity (snappy recovery!)
      v.heading += v.spin * dt;
      v.spin *= Math.exp(-dt * 5);
      const damp = Math.exp(-dt * 3.3);
      v.impVx *= damp;
      v.impVz *= damp;

      v.vel.set(
        Math.sin(v.heading) * v.speed + v.impVx,
        0,
        Math.cos(v.heading) * v.speed + v.impVz
      );

      v.pos.x += v.vel.x * dt;
      v.pos.z += v.vel.z * dt;
      v.pos.y = SEABED_Y;

      // Vehicle-to-vehicle spacing (never overlap other convoy rovers!)
      for (let j = 0; j < vehicles.length; j++) {
        if (i === j) continue;
        const o = vehicles[j];
        const dx = v.pos.x - o.pos.x;
        const dz = v.pos.z - o.pos.z;
        const dSq = dx * dx + dz * dz;
        const minD = 5.4;
        if (dSq < minD * minD && dSq > 1e-5) {
          const d = Math.sqrt(dSq);
          const push = (minD - d) * 0.5;
          v.pos.x += (dx / d) * push;
          v.pos.z += (dz / d) * push;
        }
      }

      // Hard boulder & canyon wall clearance — slide cleanly off rocks WITHOUT bogging speed to zero!
      const hitRock = reefMaze.enforceBoulderClearance(v.pos, v.radius);
      if (hitRock) {
        v.impVx *= -0.25;
        v.speed = Math.max(v.speed * 0.97, v.baseSpeed * 0.72 * speedMult);
      }

      // Spring-damper chassis jolt & buoyancy bounce physics!
      v.joltRollVel  += (-24.0 * v.joltRoll  - 4.6 * v.joltRollVel)  * dt;
      v.joltRoll     += v.joltRollVel * dt;
      v.joltPitchVel += (-22.0 * v.joltPitch - 4.4 * v.joltPitchVel) * dt;
      v.joltPitch    += v.joltPitchVel * dt;
      v.joltBounceVel += (-28.0 * v.joltBounceY - 5.2 * v.joltBounceVel) * dt;
      v.joltBounceY = clamp(v.joltBounceY + v.joltBounceVel * dt,-.14,.24);

      // Update visual rig
      v.rig.root.position.set(v.pos.x, v.pos.y + Math.max(0,v.joltBounceY), v.pos.z);
      v.rig.root.rotation.set(0, v.heading, 0);
      v.rig.chassis.position.y = Math.min(0,v.joltBounceY);
      v.rig.chassis.rotation.set(v.joltPitch, 0, v.joltRoll);

      // Spin 4 deep-sea wheels 1:1 with forward speed!
      const wheelRot = ((v.vel.x*Math.sin(v.heading)+v.vel.z*Math.cos(v.heading))*dt)/.56;
      for (const w of v.rig.wheels) w.rotation.x += wheelRot;

      // Warning beacon color (cyan steady -> flashing red-orange when rammed!)
      if (v.hitFlash > 0) {
        v.hitFlash = Math.max(0, v.hitFlash - dt);
        v.rig.warnMat.color.setHex(((Math.floor(v.hitFlash * 16) % 2) === 0) ? 0xff3b30 : 0xffb020);
      } else {
        v.rig.warnMat.color.setHex(0x22d3ee);
      }
    }
  }

  function reset() {
    specs.forEach((sp, i) => {
      const v = vehicles[i];
      v.pos.set(sp.xOff, SEABED_Y, sp.zOff);
      v.heading = 0;
      v.speed = sp.baseSpeed;
      v.impVx = v.impVz = 0;
      v.joltRoll = v.joltRollVel = v.joltPitch = v.joltPitchVel = v.joltBounceY = v.joltBounceVel = 0;
      v.hitFlash = 0;
      v.hitCount = 0;
      v.spin = 0;
      v.staggerTimer = 0;
      v.fuel = 100.0;
      v.rig.root.position.copy(v.pos);
      v.rig.root.rotation.set(0, 0, 0);
    });
  }

  function setPlayerControl(on) {
    playerControl = !!on;
  }

  return {
    root,
    vehicles,
    update,
    applyRamImpulse,
    reset,
    setPlayerControl,
    get isPlayerControl() { return playerControl; },
  };
}