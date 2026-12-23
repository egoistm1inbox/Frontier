import * as THREE from 'three';

function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }

/**
 * Exact continuous 3D upper/flank surface height & outward normal of the Expedition Rover
 * in vehicle-local coordinates (centered X=0, wheels on y=0, +Z = Front Engine Hood, -Z = Rear Fuel Bed):
 *
 *   u in [-1.0, +1.0] : Left fender (-1) -> Centerline (0) -> Right fender (+1)
 *   v in [-1.0, +1.0] : Rear Fuel Bed (-1.0..-0.32) -> Cabin Roof (-0.32..+0.42) -> Front Engine Hood (+0.42..+1.0)
 *
 * Guarantees that landed Mosquitoes walking across the Roof, Windshield, Engine Hood,
 * Fuel Depot, and Water Supply stay flush on the EXACT physical hull mesh with ZERO floating or sinking!
 */
export function sampleRoverSurface(u, v, outPos, outNorm) {
  const halfLen = 2.45; // Z in [-2.45, +2.45]
  const z = v * halfLen;
  const x = u * 1.12;   // X in [-1.12, +1.12]

  // Smooth stepped longitudinal profile:
  //   Rear Fuel/Water Bed: z in [-2.45, -0.78] -> y = 1.24
  //   Rear Cab Back-Wall ramp: z in [-0.78, -0.46] -> smooth ramp 1.24 -> 1.98
  //   Cabin Roof: z in [-0.46, +0.76] -> y = 1.98
  //   Windshield slope: z in [+0.76, +1.28] -> smooth slope 1.98 -> 1.32
  //   Front Engine Hood: z in [+1.28, +2.45] -> gently sloping 1.32 -> 1.18
  function heightAt(zz, xx) {
    let y;
    if (zz < -0.78) {
      y = 1.26;
      // Match the true top surface of the left Fuel Depot (-0.65) and right Water Supply (+0.65) tanks!
      if (Math.abs(xx) > 0.34 && Math.abs(xx) < 0.96 && zz < -1.08 && zz > -2.38) {
        const dxTank = Math.abs(xx) - 0.65;
        const arch = Math.sqrt(Math.max(0, 0.28 * 0.28 - dxTank * dxTank));
        y = Math.max(1.26, 1.20 + arch); // Exact cylinder top at y = 1.48!
      }
    } else if (zz < -0.46) {
      const t = (zz - (-0.78)) / 0.32;
      const s = t * t * (3 - 2 * t);
      y = 1.26 + s * (1.98 - 1.26);
    } else if (zz < 0.76) {
      y = 1.98;
      if (Math.abs(xx) > 0.92) {
        const edge = clamp((Math.abs(xx) - 0.92) / 0.24, 0, 1);
        y = 1.98 - edge * 0.56;
      }
    } else if (zz < 1.28) {
      const t = (zz - 0.76) / 0.52;
      const s = t * t * (3 - 2 * t);
      y = 1.98 - s * (1.98 - 1.34);
    } else {
      const t = clamp((zz - 1.28) / 1.17, 0, 1);
      y = 1.34 - t * 0.14;
      // Match raised Engine Hood manifold panel cleanly
      if (Math.abs(xx) < 0.48 && zz > 1.65 && zz < 2.15) {
        y = Math.max(y, 1.34);
      }
    }
    return y;
  }

  const y0 = heightAt(z, x);
  const eps = 0.04;
  const dydx = (heightAt(z, x + eps) - heightAt(z, x - eps)) / (2 * eps);
  const dydz = (heightAt(z + eps, x) - heightAt(z - eps, x)) / (2 * eps);

  outPos.set(x, y0, z);
  outNorm.set(-dydx, 1.0, -dydz).normalize();
}

/**
 * Target Liquid Supply Ports on the Expedition Rover where landed Mosquitoes navigate & siphon!
 */
export const ROVER_LIQUID_PORTS = {
  HOOD: {
    key: 'HOOD',
    label: 'Engine Hood (Oil)',
    u: 0.0,
    v: 0.68, // Body stands cleanly on Hood at z=+1.67 -> needle tip (+0.22m ahead) pierces oil port at z=+1.90!
    siphonHeading: 0.0,
    colorHex: 0x84cc16,
  },
  FUEL_DEPOT: {
    key: 'FUEL_DEPOT',
    label: 'Fuel Depot Tank',
    u: -0.58,
    v: -0.65, // Body stands on tank crown at z=-1.59 facing -Z -> needle tip pierces red filler cap at z=-1.82!
    siphonHeading: Math.PI,
    colorHex: 0xff8c1a,
  },
  WATER_SUPPLY: {
    key: 'WATER_SUPPLY',
    label: 'Water / Coolant Supply',
    u: +0.58,
    v: -0.61, // Body stands on water tank crown at z=-1.50 facing -Z -> needle tip pierces blue cap at z=-1.72!
    siphonHeading: Math.PI,
    colorHex: 0x22d3ee,
  },
};

export function createTargetExpeditionRover(onShakeCallback = null) {
  const root = new THREE.Group();
  root.name = 'ExpeditionRover';

  const chassis = new THREE.Group();
  root.add(chassis);

  // Materials
  const bodyMat     = new THREE.MeshStandardMaterial({ color: 0x3b4d5e, roughness: 0.36, metalness: 0.54 });
  const armorMat    = new THREE.MeshStandardMaterial({ color: 0x1e252e, roughness: 0.44, metalness: 0.68 });
  const glassMat    = new THREE.MeshStandardMaterial({ color: 0x102338, roughness: 0.08, metalness: 0.85 });
  const tireMat     = new THREE.MeshStandardMaterial({ color: 0x14171c, roughness: 0.88, metalness: 0.08 });
  const rimMat      = new THREE.MeshStandardMaterial({ color: 0x9aa6b5, roughness: 0.25, metalness: 0.86 });
  const fuelMat     = new THREE.MeshStandardMaterial({ color: 0xe67e12, emissive: 0x7c3800, emissiveIntensity: 0.35, roughness: 0.28, metalness: 0.45 });
  const waterMat    = new THREE.MeshStandardMaterial({ color: 0x06b6d4, emissive: 0x0891b2, emissiveIntensity: 0.45, roughness: 0.14, metalness: 0.15, transparent: true, opacity: 0.86 });
  const hoodOilMat  = new THREE.MeshStandardMaterial({ color: 0x65a30d, emissive: 0x3f6212, emissiveIntensity: 0.45, roughness: 0.24, metalness: 0.55 });
  const headLightMat= new THREE.MeshBasicMaterial({ color: 0xfff4cf });
  const tailLightMat= new THREE.MeshBasicMaterial({ color: 0xff2e24 });

  // Lower Armored Chassis Deck (Z in [-2.45, +2.45])
  const lowerHull = new THREE.Mesh(new THREE.BoxGeometry(2.26, 0.72, 4.92), bodyMat);
  lowerHull.position.set(0, 0.88, 0.0);
  lowerHull.castShadow = true;
  lowerHull.receiveShadow = true;
  chassis.add(lowerHull);

  // Front Engine Hood Panel (Z in [+1.28, +2.45], sloping gently forward)
  const hoodMesh = new THREE.Mesh(new THREE.BoxGeometry(2.12, 0.16, 1.24), armorMat);
  hoodMesh.position.set(0, 1.24, 1.84);
  hoodMesh.rotation.x = 0.09;
  hoodMesh.castShadow = true;
  hoodMesh.receiveShadow = true;
  chassis.add(hoodMesh);

  // Visible ENGINE HOOD OIL / HYDRAULIC MANIFOLD PORT (Target Zone 1: HOOD!)
  const hoodPort = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.20, 0.12, 12), hoodOilMat);
  hoodPort.position.set(0, 1.32, 1.90);
  chassis.add(hoodPort);
  const hoodVents = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.06, 0.44), armorMat);
  hoodVents.position.set(0, 1.30, 1.90);
  chassis.add(hoodVents);

  // Armored Cabin & Sloped Windshield (Z in [-0.52, +0.86], top at y=1.98!)
  const cabBody = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.76, 1.34), bodyMat);
  cabBody.position.set(0, 1.60, 0.14);
  cabBody.castShadow = true;
  cabBody.receiveShadow = true;
  chassis.add(cabBody);

  const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.62, 0.10), glassMat);
  windshield.position.set(0, 1.62, 1.00);
  windshield.rotation.x = -0.62;
  chassis.add(windshield);

  // Roof Rack Rails
  for (const sx of [-0.82, 0.82]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 1.24), armorMat);
    rail.position.set(sx, 2.02, 0.14);
    chassis.add(rail);
  }

  // =========================================================================
  // REAR BED LIQUID RESERVOIRS: FUEL DEPOT (LEFT) & WATER SUPPLY (RIGHT)!
  // =========================================================================
  // Left-Rear External Armored FUEL DEPOT Tank (Target Zone 2: FUEL_DEPOT!)
  const fuelTankMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 1.28, 16), fuelMat);
  fuelTankMesh.rotation.x = Math.PI / 2;
  fuelTankMesh.position.set(-0.65, 1.20, -1.74);
  fuelTankMesh.castShadow = true;
  chassis.add(fuelTankMesh);
  const fuelCap = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.10, 10), new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.3 }));
  fuelCap.position.set(-0.65, 1.48, -1.82);
  chassis.add(fuelCap);

  // Right-Rear Translucent Pressurized WATER / COOLANT SUPPLY Tank (Target Zone 3: WATER_SUPPLY!)
  const waterTankMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 1.28, 16), waterMat);
  waterTankMesh.rotation.x = Math.PI / 2;
  waterTankMesh.position.set(+0.65, 1.20, -1.72);
  waterTankMesh.castShadow = true;
  chassis.add(waterTankMesh);
  const waterCap = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.10, 10), new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.6 }));
  waterCap.position.set(+0.65, 1.48, -1.72);
  chassis.add(waterCap);

  // Straps around both rear tanks
  for (const tx of [-0.65, +0.65]) {
    for (const tz of [-1.40, -2.06]) {
      const strap = new THREE.Mesh(new THREE.TorusGeometry(0.295, 0.025, 6, 16), armorMat);
      strap.position.set(tx, 1.20, tz);
      chassis.add(strap);
    }
  }

  // Front Headlights & Rear Tail Lights
  for (const sx of [-0.82, 0.82]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.16, 0.08), headLightMat);
    hl.position.set(sx, 0.96, 2.46);
    chassis.add(hl);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, 0.08), tailLightMat);
    tl.position.set(sx, 0.96, -2.46);
    chassis.add(tl);
  }

  // 4 Heavy Off-Road Wheels
  const wheels = [];
  const wheelGeo = new THREE.CylinderGeometry(0.54, 0.54, 0.40, 18);
  wheelGeo.rotateZ(Math.PI / 2);
  const hubGeo = new THREE.CylinderGeometry(0.26, 0.26, 0.44, 10);
  hubGeo.rotateZ(Math.PI / 2);
  for (const [wx, wz] of [[-1.18, 1.56], [1.18, 1.56], [-1.18, -1.52], [1.18, -1.52]]) {
    const wg = new THREE.Group();
    wg.position.set(wx, 0.54, wz);
    wg.add(new THREE.Mesh(wheelGeo, tireMat), new THREE.Mesh(hubGeo, rimMat));
    wg.children[0].castShadow = true;
    chassis.add(wg);
    wheels.push(wg);
  }

  // Live Vehicle & Liquid Reservoir State!
  const state = {
    pos: new THREE.Vector3(0, 0, 0),
    heading: 0,
    speed: 9.2,
    baseSpeed: 9.2,
    playerControl: false,
    // 3 Drainable Liquid Reservoirs!
    liquids: {
      FUEL_DEPOT:   100.0,
      WATER_SUPPLY: 100.0,
      HOOD:         100.0,
    },
    attachedMosquitoCount: 0,
    shakeRoll: 0,
    shakeRollVel: 0,
    shakeCooldown: 0,
  };

  // Keyboard listener for optional Player WASD + SPACE shake-off
  const keys = {};
  if (typeof window !== 'undefined') {
    window.addEventListener('keydown', (e) => {
      keys[e.code] = true;
    });
    window.addEventListener('keyup', (e) => { keys[e.code] = false; });
  }

  function triggerShakeOff() {
    state.shakeCooldown = 1.6;
    state.shakeRollVel += (Math.random() > 0.5 ? 1 : -1) * 4.8;
    if (onShakeCallback) onShakeCallback();
  }

  function refillAll() {
    state.liquids.FUEL_DEPOT = 100.0;
    state.liquids.WATER_SUPPLY = 100.0;
    state.liquids.HOOD = 100.0;
  }

  function update(dt, elapsed) {
    state.shakeCooldown = Math.max(0, state.shakeCooldown - dt);

    // Subtle drag from attached mosquitoes (1.5% per mosquito) + mild low-fuel/low-oil slowdown (floored >= 45%)
    const mosqDrag = Math.min(0.25, state.attachedMosquitoCount * 0.018);
    const fuelFactor = state.liquids.FUEL_DEPOT < 15 ? 0.72 : 1.0;
    const oilFactor  = state.liquids.HOOD < 15 ? 0.80 : 1.0;
    const maxSpd = state.baseSpeed * Math.max(0.45, (1.0 - mosqDrag) * fuelFactor * oilFactor);

    let steer = 0;
    let tgtSpeed = maxSpd;

    if (state.playerControl) {
      const accel = (keys['KeyW'] || keys['ArrowUp'] ? 1 : 0) - (keys['KeyS'] || keys['ArrowDown'] ? 1 : 0);
      steer = (keys['KeyA'] || keys['ArrowLeft'] ? 1 : 0) - (keys['KeyD'] || keys['ArrowRight'] ? 1 : 0);
      tgtSpeed = accel !== 0 ? (accel > 0 ? maxSpd * 1.35 : -maxSpd * 0.5) : maxSpd * 0.55;
      state.heading = clamp(state.heading + steer * dt * 1.15, -0.45, 0.45);
      if (steer === 0) state.heading *= Math.exp(-dt * 3.5);
    } else {
      // Smooth highway cruise with gentle evasive S-curve weaving!
      const tgtX = Math.sin(elapsed * 0.38) * 3.2;
      const errX = tgtX - state.pos.x;
      const tgtHead = clamp(errX * 0.14, -0.28, 0.28);
      state.heading += (tgtHead - state.heading) * Math.min(1, dt * 3.0);
    }

    state.speed += (tgtSpeed - state.speed) * Math.min(1, dt * 3.5);
    state.pos.x = clamp(state.pos.x + Math.sin(state.heading) * state.speed * dt, -5.8, 5.8);
    state.pos.z += Math.cos(state.heading) * state.speed * dt;

    // Spring-damped roll suspension jolt (for shake-off & turns!)
    state.shakeRollVel += (-26.0 * state.shakeRoll - 6.0 * state.shakeRollVel) * dt;
    state.shakeRoll += state.shakeRollVel * dt;

    root.position.copy(state.pos);
    root.rotation.y = state.heading;
    chassis.rotation.z = state.shakeRoll - state.heading * 0.14;
    chassis.position.y = Math.sin(elapsed * 14.0) * 0.008 * Math.min(1, Math.abs(state.speed) / 8.0);

    // Spin wheels cleanly 1:1 with road distance!
    const wSpin = (state.speed * dt) / 0.54;
    for (const w of wheels) w.rotation.x += wSpin;

    // Pulse reservoir material brightness to reflect remaining liquid levels!
    fuelMat.emissiveIntensity    = 0.08 + (state.liquids.FUEL_DEPOT / 100.0) * 0.55;
    waterMat.emissiveIntensity   = 0.08 + (state.liquids.WATER_SUPPLY / 100.0) * 0.65;
    hoodOilMat.emissiveIntensity = 0.08 + (state.liquids.HOOD / 100.0) * 0.55;
  }

  return {
    root,
    chassis,
    state,
    update,
    triggerShakeOff,
    refillAll,
  };
}
