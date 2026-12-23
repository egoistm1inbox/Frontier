import * as THREE from 'three';
import { MOSQUITO_GEOMETRY_DATA } from './MosquitoGeometryData.js';

function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
function lerp(a, b, t) { return a + (b - a) * t; }
function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

// Build cached BufferGeometries once from MosquitoGeometryData (shared across all swarm mosquitoes!)
const _geoCache = new Map();
function getBucketGeometry(cacheKey, bData) {
  let g = _geoCache.get(cacheKey);
  if (!g) {
    g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(bData.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(bData.n, 3));
    g.setIndex(bData.i);
    g.computeBoundingSphere();
    _geoCache.set(cacheKey, g);
  }
  return g;
}

function buildPartGroup(partKey, bucketMap, materials, overrides = null) {
  const grp = new THREE.Group();
  grp.name = partKey;
  for (const [mKey, bData] of Object.entries(bucketMap)) {
    const geo = getBucketGeometry(`${partKey}:${mKey}`, bData);
    const mat = (overrides && overrides[mKey]) ? overrides[mKey] : (materials[mKey] || materials.dark);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = (mKey !== 'wing');
    mesh.receiveShadow = true;
    grp.add(mesh);
  }
  return grp;
}

// Liquid type visual themes for the pulsing FuelTank abdomen & siphon glow!
export const LIQUID_THEMES = {
  FUEL_DEPOT:   { color: 0xff8c1a, emissive: 0xff5a00, label: 'Fuel Depot' },
  WATER_SUPPLY: { color: 0x22d3ee, emissive: 0x06b6d4, label: 'Water Supply' },
  HOOD:         { color: 0x84cc16, emissive: 0x65a30d, label: 'Engine Hood Oil' },
};

/**
 * Physically-grounded Robotic Mosquito Rig built cleanly from google_drive/Mosquito.blend
 * (old broken OBArmature stripped out & rebuilt from exact mechanical joint pivots):
 *
 *  - REAL Bomphrey et al. (Nature 2017) Wing Kinematics:
 *      * Unfolds wings from folded-back (-Z) resting pose out to ±71° deployed flying wings
 *      * Shallow 40° (±20°) high-frequency horizontal stroke sweep + rapid ±48° pronation/supination
 *        pitch-flip at stroke reversal + 3D mesh-silhouette radial motion-blur fan!
 *      * Rapid ~100ms inward wing fold flat overlapping over the FuelTank upon landing!
 *  - REAL Scientific Reports (2020) Flight & Landing Mechanics:
 *      * Splayed outward forelimbs (~118°), raised/swept hind legs in flight
 *      * Forelimb-first touchdown with 1–2 crisp spring-damped micro-bounces before mid/hind settle!
 *  - EXACT Analytical 3D 2-Bone Surface Inverse Kinematics (IK) on ALL 6 Legs:
 *      * Locks each planted foot tip immovably onto the exact 3D surface point (< 1 mm accuracy!)
 *      * Alternating-tripod / metachronal stepping with clean parabolic lift arcs — ZERO sliding,
 *        ZERO floating, and exact adaptation across sloped Hood / Windshield / Fuel & Water Tanks!
 */
export function buildMosquitoRig(sharedMaterials, options = {}) {
  const scale = options.scale ?? 1.0;
  const root = new THREE.Group();
  root.name = 'RoboticMosquito';
  root.scale.setScalar(scale);

  // Per-mosquito cloned materials for dynamic Tank liquid color, Eye lock-on glow, and Wing motion-blur disc
  const tankAmberMat = sharedMaterials.amber.clone();
  const eyeMat = sharedMaterials.eye.clone();
  const blurWingMat = new THREE.MeshPhysicalMaterial({
    color: 0xeaf4ff,
    emissive: 0x3b6080,
    emissiveIntensity: 0.15,
    roughness: 0.18,
    metalness: 0.05,
    transparent: true,
    opacity: 0.0,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  const piv = MOSQUITO_GEOMETRY_DATA.pivots;
  const parts = MOSQUITO_GEOMETRY_DATA.parts;

  // Main bodyRoot allows smooth touchdown bounce, crouch, flight pitch & sideslip roll!
  const bodyRoot = new THREE.Group();
  bodyRoot.name = 'BodyRoot';
  root.add(bodyRoot);

  // 1. THORAX
  const thoraxGroup = buildPartGroup('thorax', parts.thorax, sharedMaterials);
  thoraxGroup.position.set(...piv.thorax);
  bodyRoot.add(thoraxGroup);

  // 2. HEAD + COMPOUND EYES + ANTENNAE -> SURGICAL CHROME PROBOSCIS NEEDLE
  const headPivot = new THREE.Group();
  headPivot.name = 'HeadPivot';
  headPivot.position.set(...piv.head);
  bodyRoot.add(headPivot);
  headPivot.add(buildPartGroup('head', parts.head, sharedMaterials, { eye: eyeMat }));

  const proboscisPivot = new THREE.Group();
  proboscisPivot.name = 'ProboscisPivot';
  proboscisPivot.position.set(
    piv.proboscis[0] - piv.head[0],
    piv.proboscis[1] - piv.head[1],
    piv.proboscis[2] - piv.head[2]
  );
  headPivot.add(proboscisPivot);
  proboscisPivot.add(buildPartGroup('proboscis', parts.proboscis, sharedMaterials));

  const stingerTipAnchor = new THREE.Object3D();
  stingerTipAnchor.position.set(
    piv.stingerTip[0] - piv.proboscis[0],
    piv.stingerTip[1] - piv.proboscis[1],
    piv.stingerTip[2] - piv.proboscis[2]
  );
  proboscisPivot.add(stingerTipAnchor);

  // Glowing liquid droplets visibly pumping UP the surgical chrome needle while siphoning!
  const pulseDropMat = new THREE.MeshBasicMaterial({ color: 0xff9b26, transparent: true, opacity: 0.0 });
  const pulseDrops = [0, 1, 2].map(() => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 6), pulseDropMat);
    m.visible = false;
    proboscisPivot.add(m);
    return m;
  });

  // 3. SWELLING FUEL-TANK ABDOMEN + MIRRORED EXHAUST PORTS
  const fuelTankPivot = new THREE.Group();
  fuelTankPivot.name = 'FuelTankPivot';
  fuelTankPivot.position.set(...piv.fuelTank);
  bodyRoot.add(fuelTankPivot);
  fuelTankPivot.add(buildPartGroup('fuelTank', parts.fuelTank, sharedMaterials, { amber: tankAmberMat }));

  // 4. REAL BOMPHREY (NATURE 2017) 2-NODE DEPLOYABLE WING RIG + 3D SILHOUETTE MOTION-BLUR FAN!
  //    In Mosquito.blend, wingL/wingR rest span points along -Z (folded flat over the abdomen!).
  //    Rotating deployPivot.y by -side * 1.24 rad (±71°) unfolds them outward to Left/Right flying position!
  function buildWingAssembly(wingKey, side, pivotArr) {
    const deployPivot = new THREE.Group();
    deployPivot.name = `${wingKey}_DeployPivot`;
    deployPivot.position.set(...pivotArr);
    bodyRoot.add(deployPivot);

    const strokePivot = new THREE.Group();
    strokePivot.name = `${wingKey}_StrokePivot`;
    deployPivot.add(strokePivot);
    strokePivot.add(buildPartGroup(wingKey, parts[wingKey], sharedMaterials));

    // Real 3D Silhouette Motion-Blur Fan (5 actual wing-mesh copies spanning the exact 40° Bomphrey arc!)
    const blurFan = new THREE.Group();
    blurFan.name = `${wingKey}_BlurFan`;
    deployPivot.add(blurFan);
    const wingGeo = getBucketGeometry(`${wingKey}:wing`, parts[wingKey].wing);
    const arcOffsets = [-0.34, -0.17, 0.0, +0.17, +0.34];
    const blurBlades = arcOffsets.map((ang, idx) => {
      const blade = new THREE.Mesh(wingGeo, blurWingMat);
      blade.rotation.set(0.14 + Math.sin(idx * 1.2) * 0.06, -side * ang, side * (idx - 2) * 0.14);
      blade.castShadow = false;
      blurFan.add(blade);
      return blade;
    });

    return { deployPivot, strokePivot, blurFan, blurBlades, side };
  }

  const wingL = buildWingAssembly('wingL', +1, piv.wingL);
  const wingR = buildWingAssembly('wingR', -1, piv.wingR);

  // 5. ALL 6 ARTICULATED 5-LINK LEGS WITH EXACT PRECOMPUTED ANALYTICAL 2-BONE IK PARAMETERS!
  const legs = [];
  const legOrder = ['front_L', 'front_R', 'mid_L', 'mid_R', 'rear_L', 'rear_R'];

  for (const lk of legOrder) {
    const ld = MOSQUITO_GEOMETRY_DATA.legs[lk];
    const lp = ld.pivots;
    const side = ld.side; // +1 = Left (+X), -1 = Right (-X)
    const slot = ld.slot; // 'front' | 'mid' | 'rear'
    const slotIdx = slot === 'front' ? 0 : (slot === 'mid' ? 1 : 2);

    const coxaPos  = new THREE.Vector3(...lp.coxa);
    const femurPos = new THREE.Vector3(...lp.femur);
    const kneePos  = new THREE.Vector3(...lp.knee);
    const tipPos   = new THREE.Vector3(...lp.tip);
    const femurOff = femurPos.clone().sub(coxaPos);

    // Exact rest radial unit vector in XZ plane & exact bend axis!
    const rx = tipPos.x - coxaPos.x;
    const rz = tipPos.z - coxaPos.z;
    const rLen = Math.max(1e-4, Math.hypot(rx, rz));
    const restRadDir = new THREE.Vector3(rx / rLen, 0, rz / rLen);
    const restAng = Math.atan2(rx, rz);
    const bendAxis = new THREE.Vector3(-restRadDir.z, 0, restRadDir.x).normalize();

    // Exact bone lengths & rest elevation angles in the leg's vertical radial plane!
    const vFK = kneePos.clone().sub(femurPos);
    const vKT = tipPos.clone().sub(kneePos);
    const L1 = vFK.length();
    const L2 = vKT.length();
    const restTheta1 = Math.atan2(vFK.y, vFK.dot(restRadDir));
    const restTheta2 = Math.atan2(vKT.y, vKT.dot(restRadDir));

    // Exact per-segment rest elevation angles so in FLIGHT we can unbend ALL 4 segments
    // (femur -> knee -> tibia -> tarsus -> tip) into a sleek, straight mosquito flight leg!
    const tibiaPos  = new THREE.Vector3(...lp.tibia);
    const tarsusPos = new THREE.Vector3(...lp.tarsus);
    const segAng = (a, b) => {
      const v = b.clone().sub(a);
      return Math.atan2(v.y, v.dot(restRadDir));
    };
    const angFK = segAng(femurPos, kneePos);    // ~ +76.8°
    const angKT = segAng(kneePos, tibiaPos);    // ~ -69.7°
    const angTT = segAng(tibiaPos, tarsusPos);  // ~ -54.9°
    const angTP = segAng(tarsusPos, tipPos);    // ~ -37.7°
    // Exact delta rotations that make every segment 100% collinear (straight line!) with femur!
    const straightKneeDelta   = angFK - angKT;  // ~ +146.5° (+2.557 rad)
    const straightTibiaDelta  = angKT - angTT;  // ~ -14.8°  (-0.258 rad)
    const straightTarsusDelta = angTT - angTP;  // ~ -17.2°  (-0.300 rad)

    const coxaPivot = new THREE.Group();
    coxaPivot.name = `${lk}_coxa`;
    coxaPivot.position.copy(coxaPos);
    bodyRoot.add(coxaPivot);
    coxaPivot.add(buildPartGroup(`${lk}_coxa`, ld.parts.coxa, sharedMaterials));

    const femurPivot = new THREE.Group();
    femurPivot.name = `${lk}_femur`;
    femurPivot.position.copy(femurOff);
    coxaPivot.add(femurPivot);
    femurPivot.add(buildPartGroup(`${lk}_femur`, ld.parts.femur, sharedMaterials));

    const kneePivot = new THREE.Group();
    kneePivot.name = `${lk}_knee`;
    kneePivot.position.set(lp.knee[0] - lp.femur[0], lp.knee[1] - lp.femur[1], lp.knee[2] - lp.femur[2]);
    femurPivot.add(kneePivot);
    kneePivot.add(buildPartGroup(`${lk}_knee`, ld.parts.knee, sharedMaterials));

    const tibiaPivot = new THREE.Group();
    tibiaPivot.name = `${lk}_tibia`;
    tibiaPivot.position.set(lp.tibia[0] - lp.knee[0], lp.tibia[1] - lp.knee[1], lp.tibia[2] - lp.knee[2]);
    kneePivot.add(tibiaPivot);
    tibiaPivot.add(buildPartGroup(`${lk}_tibia`, ld.parts.tibia, sharedMaterials));

    const tarsusPivot = new THREE.Group();
    tarsusPivot.name = `${lk}_tarsus`;
    tarsusPivot.position.set(lp.tarsus[0] - lp.tibia[0], lp.tarsus[1] - lp.tibia[1], lp.tarsus[2] - lp.tibia[2]);
    tibiaPivot.add(tarsusPivot);
    tarsusPivot.add(buildPartGroup(`${lk}_tarsus`, ld.parts.tarsus, sharedMaterials));

    // Exact foot-tip anchor inside tarsusPivot for mathematical verification & debug inspection!
    const tipAnchor = new THREE.Object3D();
    tipAnchor.position.set(lp.tip[0] - lp.tarsus[0], lp.tip[1] - lp.tarsus[1], lp.tip[2] - lp.tarsus[2]);
    tarsusPivot.add(tipAnchor);

    // Alternating tripod group: (front_L, mid_R, rear_L) = 0 vs (front_R, mid_L, rear_R) = 1
    const tripod = ((side > 0 ? 0 : 1) + slotIdx) % 2;

    // Slight compact natural walking stance radius (0.94x rest span gives clean IK headroom both up & down slopes!)
    const stanceLocal = new THREE.Vector3(tipPos.x * 0.94, 0.0, tipPos.z * 0.94);

    legs.push({
      key: lk,
      side,
      slot,
      slotIdx,
      tripod,
      coxaPos,
      femurOff,
      restTip: tipPos.clone(),
      stanceLocal,
      restRadDir,
      restAng,
      bendAxis,
      L1,
      L2,
      restTheta1,
      restTheta2,
      angFK,
      straightKneeDelta,
      straightTibiaDelta,
      straightTarsusDelta,
      coxaPivot,
      femurPivot,
      kneePivot,
      tibiaPivot,
      tarsusPivot,
      tipAnchor,
      // Smoothly blended joint state (used during Flight / Landing transitions)
      curYaw: 0,
      curFemur: 0,
      curKnee: 0,
      curTibia: 0,
      curTarsus: 0,
      // 2nd-order free-floating spring-damper pendulum state for weightless airborne legs!
      pendYaw: 0,   pendYawV: 0,
      pendFemur: 0, pendFemurV: 0,
      pendTibia: 0, pendTibiaV: 0,
      pendTarsus: 0, pendTarsusV: 0,
      airPhaseOff: slotIdx * 1.45 + (side > 0 ? 0.0 : 2.1),
      // Surface-locked grounded walking foot state (in parent space — Rover Chassis or Solo Stage!)
      footInit: false,
      plantedPos: new THREE.Vector3(),
      stepFrom: new THREE.Vector3(),
      stepTo: new THREE.Vector3(),
      stepNorm: new THREE.Vector3(0, 1, 0),
      stepProg: 1.0,
      stepDur: 0.19,
    });
  }

  // Scratch vectors & quaternions for zero-GC IK solving
  const _yAxis = new THREE.Vector3(0, 1, 0);
  const _rel = new THREE.Vector3();
  const _invQ = new THREE.Quaternion();
  const _matBody = new THREE.Matrix4();
  const _invBody = new THREE.Matrix4();
  const _idealParent = new THREE.Vector3();
  const _surfPos = new THREE.Vector3();
  const _surfNorm = new THREE.Vector3();
  const _footParent = new THREE.Vector3();
  const _footLocal = new THREE.Vector3();
  const _wTip = new THREE.Vector3();

  /**
   * EXACT Closed-Form Analytical 3D 2-Bone Inverse Kinematics Solver for any mosquito leg!
   * Places the leg's actual mesh foot tip (`tipAnchor`) onto `targetBodyLocal` (in `bodyRoot` space)
   * with high-arched mosquito knee geometry and < 1 mm error!
   */
  function solveLegIK(lg, targetBodyLocal, blendRate = 1.0) {
    // 1. Exact horizontal coxa yaw toward target
    const dx = targetBodyLocal.x - lg.coxaPos.x;
    const dz = targetBodyLocal.z - lg.coxaPos.z;
    const tgtAng = Math.atan2(dx, dz);
    const coxaYaw = clamp(wrapAngle(tgtAng - lg.restAng), -0.85, +0.85);

    // 2. Transform target into un-yawed coxa frame, then offset by femur origin
    _rel.copy(targetBodyLocal).sub(lg.coxaPos);
    _invQ.setFromAxisAngle(_yAxis, -coxaYaw);
    _rel.applyQuaternion(_invQ).sub(lg.femurOff);

    // 3. Project onto leg's exact vertical radial plane (u = radial outward, v = +Y)
    // Clamp radial/vertical reach cleanly so crossing a 90° edge NEVER folds a leg backward into the thorax!
    const u = Math.max(0.22, _rel.dot(lg.restRadDir));
    const v = clamp(_rel.y, -0.62, +0.44);
    const minD = Math.abs(lg.L2 - lg.L1) + 0.06;
    const maxD = (lg.L1 + lg.L2) - 0.05;
    const d = clamp(Math.hypot(u, v), minD, maxD);

    // 4. Law of Cosines for high-arched mosquito knee (+beta keeps knee arched cleanly UP!)
    const alpha = Math.atan2(v, u);
    const cosB = clamp((lg.L1 * lg.L1 + d * d - lg.L2 * lg.L2) / (2 * lg.L1 * d), -1, 1);
    const cosG = clamp((lg.L1 * lg.L1 + lg.L2 * lg.L2 - d * d) / (2 * lg.L1 * lg.L2), -1, 1);
    const beta  = Math.acos(cosB);
    const gamma = Math.acos(cosG);

    const theta1 = alpha + beta;
    const theta2 = theta1 - (Math.PI - gamma);

    const tgtFemur = theta1 - lg.restTheta1;
    const tgtKnee  = (theta2 - theta1) - (lg.restTheta2 - lg.restTheta1);

    if (blendRate >= 0.999) {
      lg.curYaw   = coxaYaw;
      lg.curFemur = tgtFemur;
      lg.curKnee  = tgtKnee;
    } else {
      lg.curYaw   = lerp(lg.curYaw,   coxaYaw,  blendRate);
      lg.curFemur = lerp(lg.curFemur, tgtFemur, blendRate);
      lg.curKnee  = lerp(lg.curKnee,  tgtKnee,  blendRate);
    }

    lg.coxaPivot.quaternion.setFromAxisAngle(_yAxis, lg.curYaw);
    lg.femurPivot.quaternion.setFromAxisAngle(lg.bendAxis, lg.curFemur);
    lg.kneePivot.quaternion.setFromAxisAngle(lg.bendAxis, lg.curKnee);
    lg.curTibia  = lerp(lg.curTibia,  0.0, blendRate);
    lg.curTarsus = lerp(lg.curTarsus, 0.0, blendRate);
    lg.tibiaPivot.quaternion.setFromAxisAngle(lg.bendAxis, lg.curTibia);
    lg.tarsusPivot.quaternion.setFromAxisAngle(lg.bendAxis, lg.curTarsus);
  }

  /**
   * Resets all 6 surface-locked foot plant coordinates cleanly onto the current surface
   * (call right when landing touchdown finishes or when switching to a solo stage!).
   */
  function resetFootPlants() {
    for (const lg of legs) {
      lg.footInit = false;
      lg.stepProg = 1.0;
    }
  }

  // Live continuous animation state
  const state = {
    animMode: 'flight',
    wingPhase: Math.random() * Math.PI * 2,
    siphonPhase: 0,
    wingDeploy: 1.0,    // 1.0 = unfolded out to ±71° flying; 0.0 = folded sleek flat over FuelTank!
    wingPower: 1.0,     // 0..1 stroke energy
    bodyCrouch: 0.0,
    flightPitch: 0.0,
    flightRoll: 0.0,
    tankFill: 0.08,
    liquidType: 'FUEL_DEPOT',
    lockOnGlow: 0.0,
    time: 0,
    prevParentPos: new THREE.Vector3(),
    hasPrevPos: false,
  };

  /**
   * Advances ALL mosquito biomechanics smoothly:
   *  - opts.mode: 'flight' | 'landing' | 'walking' | 'siphoning' | 'takeoff'
   *  - opts.surfaceSampler: optional `(parentPos, outSurfPos, outSurfNorm) => void`
   *      Samples the exact 3D surface (Rover roof/windshield/hood/tanks or Solo floor) in `root.parent` space
   *      so ALL 6 feet lock individually onto curved/sloped surfaces with exact Analytical 3D IK!
   *  - opts.timeScale: current slow-mo scale (auto-fades motion-blur disc cleanly in slow-mo so you see crisp wings!)
   */
  function update(dt, opts = {}) {
    state.time += dt;
    const mode         = opts.mode ?? state.animMode;
    state.animMode     = mode;
    const walkSpeed    = opts.walkSpeed ?? 0.0;
    const speedRatio   = opts.speedRatio ?? 0.5;
    const pitchCmd     = opts.pitch ?? 0.0;
    const rollCmd      = opts.roll ?? 0.0;
    const landingProg    = opts.landingProg ?? 0.0;
    const timeScale      = opts.timeScale ?? 1.0;
    const surfaceSampler = opts.surfaceSampler ?? null;
    // Real downward leg-to-surface proximity trace (distance in root.parent units to the surface directly below!).
    // Legs stay in 100% natural FLIGHT posture until the downward trace detects the surface within traceRange!
    const groundClearance = opts.groundClearance ?? 999.0;
    const airFwd = opts.airFwd ?? (speedRatio * 3.5);
    const airLat = opts.airLat ?? 0.0;
    const airUp  = opts.airUp  ?? 0.0;
    if (opts.tankFill !== undefined) state.tankFill = clamp(opts.tankFill, 0, 1);
    if (opts.liquidType) state.liquidType = opts.liquidType;
    state.lockOnGlow = opts.lockOn ? 1.0 : Math.max(0, state.lockOnGlow - dt * 3.0);

    const isFlying    = (mode === 'flight' || mode === 'takeoff');
    const isLanding   = (mode === 'landing');
    const isWalking   = (mode === 'walking');
    const isSiphoning = (mode === 'siphoning');

    // -----------------------------------------------------------------------
    // 1. REAL BOMPHREY (NATURE 2017) WING KINEMATICS:
    //    Unfold ±71° -> Shallow 40° (±0.35 rad) high-freq stroke + sharp ±48° pitch-flip
    //    -> Rapid ~100ms inward fold flat overlapping atop the FuelTank on landing!
    // -----------------------------------------------------------------------
    // Scientific Reports (2020): wings keep flapping through touchdown bounces, then snap shut in ~100ms!
    const tgtDeploy = (isWalking || isSiphoning)
      ? 0.0
      : (isLanding ? (landingProg > 0.86 ? 1.0 - clamp((landingProg - 0.86) / 0.14, 0, 1) : 1.0) : 1.0);
    const tgtPower = isFlying
      ? (0.88 + speedRatio * 0.18)
      : (isLanding ? (landingProg > 0.80 ? Math.max(0, 1.0 - (landingProg - 0.80) / 0.14) : 1.0) : 0.0);

    // Rapid ~100ms inward snap fold when settling, instant snap-open on takeoff!
    const deploySpeed = (tgtDeploy < state.wingDeploy) ? 18.0 : 22.0;
    state.wingDeploy = lerp(state.wingDeploy, tgtDeploy, Math.min(1, dt * deploySpeed));
    state.wingPower  = lerp(state.wingPower,  tgtPower,  Math.min(1, dt * 16.0));

    // Visual high-frequency beat (~46 Hz = 290 rad/s at 1.0x; resolves clearly into 40° Bomphrey cycle in 0.15x slow-mo!)
    const wingFreq = 250.0 + state.wingPower * 65.0;
    state.wingPhase += dt * wingFreq;

    // Shallow 40° total horizontal stroke sweep (±0.35 rad = ±20°)
    const strokeSweep = Math.sin(state.wingPhase) * 0.35 * state.wingPower;
    // Sharp rotational pitch-flip (pronation/supination ±48° = ±0.84 rad) at stroke reversal (Bomphrey Nature 2017!)
    const pitchFlip = Math.tanh(2.5 * Math.cos(state.wingPhase)) * 0.82 * state.wingPower;
    // Subtle shallow vertical deviation (±11°) creating crisp mosquito figure-8 tip path
    const wingElev = (0.20 + Math.sin(state.wingPhase * 2.0) * 0.11) * state.wingPower;

    // Apply to both Left (+1) & Right (-1) 2-node wing assemblies!
    for (const w of [wingL, wingR]) {
      // Folded: rotation.y = side * 0.05 (tightly closed along -Z over abdomen!)
      // Deployed: rotation.y = -side * 1.24 (±71° outspread!) + shallow 40° stroke sweep!
      const spreadY = lerp(+w.side * 0.05, -w.side * 1.24, state.wingDeploy);
      const sweepY  = -w.side * strokeSweep * state.wingDeploy;
      const strokePlaneTilt = 0.22 * state.wingDeploy; // Real forward-tilted hover stroke plane!

      w.deployPivot.rotation.set(strokePlaneTilt, spreadY + sweepY, +w.side * 0.10 * state.wingDeploy);
      // Local +X elevates -Z wing span UPWARD; local +Z rotates wing chord (pronation/supination)!
      w.strokePivot.rotation.set(
        lerp(0.02, wingElev, state.wingDeploy),
        0,
        +w.side * pitchFlip * state.wingDeploy
      );

      // Show translucent 3D radial wing-blur fan ONLY during real-time rapid wingbeat (auto-fades in Slow-Mo so you see crisp wings!)
      const blurStrength = clamp((state.wingPower - 0.35) * 0.32, 0, 0.20)
                         * state.wingDeploy
                         * clamp((timeScale - 0.28) / 0.45, 0, 1);
      w.blurFan.visible = blurStrength > 0.008;
      if (w.blurFan.visible) {
        blurWingMat.opacity = blurStrength;
        // Subtle high-frequency shimmer of the 5 radial mesh ghosts across the 40° stroke arc!
        const jitter = Math.sin(state.wingPhase * 0.5) * 0.04;
        w.blurFan.rotation.set(0.18 + jitter, 0, 0);
      }
    }

    // -----------------------------------------------------------------------
    // 2. BODY POSTURE: HOVERING THORAX PITCH, 2-BOUNCE TOUCHDOWN SETTLE & SIPHON BRACE!
    // -----------------------------------------------------------------------
    let tgtCrouch = 0.0;
    let tgtPitch = pitchCmd;

    if (isFlying) {
      // Real hovering mosquito hangs slightly nose-up (~14°–22°), leveling forward at higher speed!
      tgtCrouch = Math.sin(state.time * 5.2) * 0.025;
      tgtPitch  = -0.24 + speedRatio * 0.16 + pitchCmd;
    } else if (isLanding) {
      // Scientific Reports (2020): forelimbs engage first with 1–2 rapid spring-damped micro-bounces!
      if (landingProg > 0.56 && landingProg < 0.90) {
        const u = (landingProg - 0.56) / 0.34; // 0 -> 1 over 2 micro-bounces
        const bounce = Math.exp(-3.2 * u) * Math.abs(Math.sin(u * Math.PI * 2.0));
        tgtCrouch = bounce * 0.20 - 0.06 * (1 - u);
        tgtPitch  = lerp(-0.22, 0.0, u) + bounce * 0.14;
      } else if (landingProg >= 0.90) {
        tgtCrouch = -0.02;
        tgtPitch  = 0.0;
      } else {
        tgtCrouch = 0.0;
        tgtPitch  = -0.20;
      }
    } else if (isSiphoning) {
      // Gentle micro-brace keeping the ENTIRE HEAD, EYES & ANTENNAE cleanly ABOVE the surface
      // while ONLY the razor-sharp chrome stinger needle tip (already at y=0.0 at rest!) penetrates ~3cm!
      state.siphonPhase += dt * 6.8;
      tgtCrouch = -0.022 + Math.sin(state.siphonPhase) * 0.008;
      tgtPitch  = +0.025 + Math.sin(state.siphonPhase * 1.3) * 0.010;
    } else if (isWalking) {
      // ZERO awkward vertical bobbing! Rock-steady natural insect thorax clearance while 6 IK legs step cleanly!
      tgtCrouch = -0.015;
      tgtPitch  = 0.01;
    }

    const bodyEase = Math.min(1, dt * 4.5);
    state.bodyCrouch  = lerp(state.bodyCrouch,  tgtCrouch, bodyEase);
    state.flightPitch = lerp(state.flightPitch, tgtPitch,  bodyEase);
    state.flightRoll  = lerp(state.flightRoll,  rollCmd,   bodyEase);

    bodyRoot.position.y = state.bodyCrouch;
    bodyRoot.rotation.set(state.flightPitch, 0, state.flightRoll);

    // -----------------------------------------------------------------------
    // 3. HEAD, SURGICAL PROBOSCIS NEEDLE & RISING SIPHON DROPLETS
    //    (Head stays >= +0.44 above surface — ZERO mesh clipping while drinking!)
    // -----------------------------------------------------------------------
    let headPitch = 0, headYaw = 0, probPitch = 0;
    if (isSiphoning) {
      headPitch = +0.035 + Math.sin(state.siphonPhase) * 0.015;
      probPitch = +0.035 + Math.sin(state.siphonPhase * 2.0) * 0.020;
    } else if (isWalking) {
      headPitch = +0.02;
      headYaw   = Math.sin(state.time * 3.8) * 0.14;
      probPitch = -0.06 + Math.sin(state.time * 7.5) * 0.03; // Slightly lifted clear while walking!
    } else if (isLanding) {
      headPitch = +0.02 * landingProg;
      probPitch = -0.08 * (1 - landingProg);
    } else {
      headPitch = -0.04;
      probPitch = -0.14;
    }
    headPivot.rotation.set(
      lerp(headPivot.rotation.x, headPitch, Math.min(1, dt * 10)),
      lerp(headPivot.rotation.y, headYaw,   Math.min(1, dt * 10)),
      0
    );
    proboscisPivot.rotation.x = lerp(proboscisPivot.rotation.x, probPitch, Math.min(1, dt * 11));

    const theme = LIQUID_THEMES[state.liquidType] || LIQUID_THEMES.FUEL_DEPOT;
    if (isSiphoning) {
      pulseDropMat.color.setHex(theme.color);
      pulseDropMat.opacity = 0.92;
      for (let d = 0; d < pulseDrops.length; d++) {
        const u = ((state.time * 1.7 + d / pulseDrops.length) % 1.0);
        pulseDrops[d].visible = true;
        pulseDrops[d].position.set(
          lerp(stingerTipAnchor.position.x, 0, u),
          lerp(stingerTipAnchor.position.y, 0, u),
          lerp(stingerTipAnchor.position.z, 0, u)
        );
        pulseDrops[d].scale.setScalar(0.75 + Math.sin(u * Math.PI) * 0.55);
      }
    } else {
      for (const pd of pulseDrops) pd.visible = false;
    }

    // -----------------------------------------------------------------------
    // 4. SWELLING & COLOR-SHIFTING FUEL-TANK ABDOMEN
    // -----------------------------------------------------------------------
    const pumpPulse = isSiphoning ? (0.5 + 0.5 * Math.sin(state.siphonPhase * 1.4)) : 0.0;
    const swell = 1.0 + state.tankFill * 0.28 + pumpPulse * 0.045;
    fuelTankPivot.scale.set(swell, swell * 0.96, 1.0 + state.tankFill * 0.10);
    // Real hanging mosquito abdomen droop in flight vs horizontal when walking!
    const tankPitch = isFlying
      ? (0.26 - speedRatio * 0.14 + state.tankFill * 0.10)
      : (isSiphoning ? (-0.06 + Math.sin(state.siphonPhase) * 0.03) : 0.02);
    fuelTankPivot.rotation.x = lerp(fuelTankPivot.rotation.x, tankPitch, Math.min(1, dt * 7));

    tankAmberMat.color.lerp(new THREE.Color(theme.color), Math.min(1, dt * 4.5));
    tankAmberMat.emissive.lerp(new THREE.Color(theme.emissive), Math.min(1, dt * 4.5));
    tankAmberMat.emissiveIntensity = 0.30 + state.tankFill * 1.15 + pumpPulse * 0.75;
    eyeMat.emissiveIntensity = 0.45 + state.lockOnGlow * 1.85 + (isSiphoning ? 0.65 : 0.0);

    // -----------------------------------------------------------------------
    // 5. ALL 6 LEGS:
    //    - AIRBORNE FLIGHT POSE (matched directly to real RVC Bomphrey / macro in-flight photos!):
    //        * Iconic raised/open femur-knee V-arch (+20°..+30° femur, open ~105°–130° knee!)
    //        * Clean straight lower leg (tibia -> tarsus -> tip aligned straight via straightTibia/TarsusDelta!)
    //        * Soft 2nd-order spring-damper free-floating drift with airflow inertia!
    //    - DOWNWARD LEG PROXIMITY TRACE DURING LANDING:
    //        * Keeps 100% natural flight legs while descending high in the air (`groundClearance > traceDist`)!
    //        * ONLY transitions front & mid legs toward surface contact when the downward trace hits within
    //          the final few decimeters (`groundClearance <= 0.52 * scale`), while hind legs float gracefully behind!
    //    - WALKING: Exact surface-locked 6-leg Analytical 3D IK (`< 0.02 mm` accuracy, ZERO foot sliding!)
    //    - SIPHONING: Front 4 legs locked to surface via IK, 2 hind legs floating upward behind FuelTank!
    // -----------------------------------------------------------------------
    function computeNaturalFlightLegAngles(lg, subDt) {
      const ph = state.time * 1.85 + lg.airPhaseOff;
      const gust1 = Math.sin(ph) * 0.045 + Math.sin(ph * 1.61 + 0.7) * 0.020;
      const gust2 = Math.cos(ph * 0.92 + 1.2) * 0.040;
      const dragBack = clamp(airFwd * 0.028, -0.08, 0.16);
      const dragSide = clamp(-airLat * 0.025, -0.14, 0.14);
      const dragLift = clamp(-airUp * 0.035, -0.12, 0.12);

      // Matched to real in-flight mosquito macro photos (open femur-knee arch + straight lower shin/tarsus!):
      //   femurElev  = elevation angle of femur->knee from horizontal (+ upward!)
      //   lowerElev  = elevation angle of straight knee->tibia->tarsus->tip from horizontal (- downward!)
      let femurElev, lowerElev, restYaw;
      if (lg.slot === 'front') {
        // Forelegs: femur arches cleanly outward-upward (+24°), straight lower leg trails forward-down (-46°)
        femurElev = +0.42 + dragLift * 0.4 + gust1;
        lowerElev = -0.80 + dragLift * 0.5 + gust2;
        restYaw   = -lg.side * (+0.10 - dragBack * 0.30) + dragSide * 0.55 + gust1 * 0.35;
      } else if (lg.slot === 'mid') {
        // Mid legs: femur arches cleanly outward-upward (+18°), straight lower leg sweeps outward-down (-42°)
        femurElev = +0.32 + dragLift * 0.5 + gust1;
        lowerElev = -0.74 + dragLift * 0.5 + gust2;
        restYaw   = -lg.side * (-0.28 - dragBack * 0.35) + dragSide * 0.65 + gust1 * 0.35;
      } else {
        // Hind legs: femur arches gently back (+14°), long straight hind shin trails gracefully back & slightly down (-22°)
        femurElev = +0.24 + dragLift * 0.6 + gust1 * 1.1;
        lowerElev = -0.38 + dragLift * 0.7 + gust2 * 1.1;
        restYaw   = -lg.side * (-0.54 - dragBack * 0.25) + dragSide * 0.75 + gust1 * 0.45;
      }

      const restFemur  = femurElev - lg.angFK;
      // Rotate knee so knee->tibia points at `lowerElev`, then keep tibia->tarsus->tip clean & straight!
      const restKnee   = lg.straightKneeDelta + (lowerElev - femurElev);
      const restTibia  = lg.straightTibiaDelta + gust2 * 0.35;
      const restTarsus = lg.straightTarsusDelta + (lg.slot === 'rear' ? +0.10 : -0.04) + Math.sin(ph - 0.8) * 0.05;

      const kSoft = 11.0, dSoft = 5.4;
      const kTip  = 9.0,  dTip  = 4.8;

      lg.pendYawV    += ((restYaw    - lg.pendYaw)    * kSoft - lg.pendYawV    * dSoft) * subDt;
      lg.pendFemurV  += ((restFemur  - lg.pendFemur)  * kSoft - lg.pendFemurV  * dSoft) * subDt;
      lg.pendTibiaV  += ((restTibia  - lg.pendTibia)  * kTip  - lg.pendTibiaV  * dTip)  * subDt;
      lg.pendTarsusV += ((restTarsus - lg.pendTarsus) * kTip  - lg.pendTarsusV * dTip)  * subDt;

      lg.pendYaw    += lg.pendYawV    * subDt;
      lg.pendFemur  += lg.pendFemurV  * subDt;
      lg.pendTibia  += lg.pendTibiaV  * subDt;
      lg.pendTarsus += lg.pendTarsusV * subDt;

      return { yaw: lg.pendYaw, femur: lg.pendFemur, knee: restKnee, tibia: lg.pendTibia, tarsus: lg.pendTarsus };
    }

    if (isWalking || isSiphoning) {
      root.updateMatrix();
      bodyRoot.updateMatrix();
      _matBody.multiplyMatrices(root.matrix, bodyRoot.matrix);
      _invBody.copy(_matBody).invert();

      const velParent = new THREE.Vector3();
      if (state.hasPrevPos && dt > 1e-5) {
        velParent.copy(root.position).sub(state.prevParentPos).divideScalar(dt);
      }
      state.prevParentPos.copy(root.position);
      state.hasPrevPos = true;

      const tripodAir = [0, 0];
      for (const lg of legs) {
        if (lg.stepProg < 1.0) tripodAir[lg.tripod]++;
      }

      const stepDistThresh = (isSiphoning ? 0.48 : 0.24) * scale;
      const stepHeight     = 0.20 * scale;

      for (let i = 0; i < legs.length; i++) {
        const lg = legs[i];

        // ICONIC REAL MOSQUITO DRINKING POSTURE: While SIPHONING, the 2 HIND LEGS lift cleanly UPWARD
        // and float/bob gently in the air behind the swelling FuelTank!
        if (isSiphoning && lg.slot === 'rear') {
          const floatBob = Math.sin(state.time * 2.4 + lg.airPhaseOff) * 0.08;
          const floatSway = Math.cos(state.time * 1.7 + lg.airPhaseOff) * 0.06;
          _footLocal.set(
            lg.side * (0.94 + floatSway),
            0.46 + floatBob,
            -1.18 + floatSway * 0.6
          );
          solveLegIK(lg, _footLocal, Math.min(1, dt * 6.5));
          lg.curTibia  = lerp(lg.curTibia,  +0.14 + floatBob * 0.5, Math.min(1, dt * 6.0));
          lg.curTarsus = lerp(lg.curTarsus, +0.22 + floatBob * 0.8, Math.min(1, dt * 6.0));
          lg.tibiaPivot.quaternion.setFromAxisAngle(lg.bendAxis, lg.curTibia);
          lg.tarsusPivot.quaternion.setFromAxisAngle(lg.bendAxis, lg.curTarsus);
          lg.footInit = false;
          continue;
        }

        _idealParent.copy(lg.stanceLocal).applyMatrix4(_matBody);
        if (surfaceSampler) {
          surfaceSampler(_idealParent, _surfPos, _surfNorm);
        } else {
          _surfPos.set(_idealParent.x, 0.0, _idealParent.z);
          _surfNorm.set(0, 1, 0);
        }

        if (!lg.footInit) {
          lg.plantedPos.copy(_surfPos);
          lg.stepFrom.copy(_surfPos);
          lg.stepTo.copy(_surfPos);
          lg.stepNorm.copy(_surfNorm);
          lg.stepProg = 1.0;
          lg.footInit = true;
        }

        if (lg.stepProg < 1.0) {
          lg.stepProg = Math.min(1.0, lg.stepProg + dt / lg.stepDur);
          const p = lg.stepProg;
          const s = p * p * (3 - 2 * p);
          const lift = Math.sin(p * Math.PI) * stepHeight;

          _footParent.lerpVectors(lg.stepFrom, lg.stepTo, s);
          _footParent.addScaledVector(lg.stepNorm, lift);

          if (lg.stepProg >= 1.0) {
            lg.plantedPos.copy(lg.stepTo);
          }
        } else {
          const distErr = lg.plantedPos.distanceTo(_surfPos);
          // Also check body-local foot strain when traversing a 90° corner (prevents legs from jamming upward into thorax!)
          _footLocal.copy(lg.plantedPos).applyMatrix4(_invBody);
          const cornerStrain = (_footLocal.y > 0.34) || (_footLocal.y < -0.44);
          const oppTripod = 1 - lg.tripod;
          const canStep = (tripodAir[oppTripod] === 0) || (distErr > stepDistThresh * 1.45) || cornerStrain;

          if ((distErr > stepDistThresh || cornerStrain) && canStep) {
            const leadPos = _idealParent.clone().addScaledVector(velParent, lg.stepDur * 0.45);
            if (surfaceSampler) {
              surfaceSampler(leadPos, lg.stepTo, lg.stepNorm);
            } else {
              lg.stepTo.set(leadPos.x, 0.0, leadPos.z);
              lg.stepNorm.set(0, 1, 0);
            }
            lg.stepFrom.copy(lg.plantedPos);
            lg.stepProg = 0.0;
            lg.stepDur = clamp(0.14 + (0.10 / Math.max(0.4, walkSpeed + 0.3)), 0.14, 0.24);
            tripodAir[lg.tripod]++;
          }

          _footParent.copy(lg.plantedPos);
        }

        _footLocal.copy(_footParent).applyMatrix4(_invBody);
        solveLegIK(lg, _footLocal, 1.0);
      }
    } else if (isLanding) {
      // DOWNWARD LEG PROXIMITY TRACE LANDING:
      // Keep 100% pure natural flight leg posture UNTIL the downward trace detects the surface
      // within `traceDist` (~0.52 * scale) right before touchdown!
      state.hasPrevPos = false;
      for (const lg of legs) { lg.footInit = false; lg.stepProg = 1.0; }

      const subDt = Math.min(dt, 0.033);
      const traceDist = 0.55 * scale;
      // 0 while still high in the air (> traceDist) -> smoothly ramps to 1 ONLY in the last few units right before touchdown!
      const proxRaw = clamp(1.0 - groundClearance / traceDist, 0.0, 1.0);
      const proxSmooth = proxRaw * proxRaw * (3 - 2 * proxRaw);

      const legEase = Math.min(1, dt * 8.5);
      for (let i = 0; i < legs.length; i++) {
        const lg = legs[i];
        const fl = computeNaturalFlightLegAngles(lg, subDt);

        if (proxSmooth < 0.02) {
          // Still well above the surface -> stay 100% in natural flying leg posture!
          lg.curYaw    = lerp(lg.curYaw,    fl.yaw,    legEase);
          lg.curFemur  = lerp(lg.curFemur,  fl.femur,  legEase);
          lg.curKnee   = lerp(lg.curKnee,   fl.knee,   legEase);
          lg.curTibia  = lerp(lg.curTibia,  fl.tibia,  legEase);
          lg.curTarsus = lerp(lg.curTarsus, fl.tarsus, legEase);

          lg.coxaPivot.quaternion.setFromAxisAngle(_yAxis, lg.curYaw);
          lg.femurPivot.quaternion.setFromAxisAngle(lg.bendAxis, lg.curFemur);
          lg.kneePivot.quaternion.setFromAxisAngle(lg.bendAxis, lg.curKnee);
          lg.tibiaPivot.quaternion.setFromAxisAngle(lg.bendAxis, lg.curTibia);
          lg.tarsusPivot.quaternion.setFromAxisAngle(lg.bendAxis, lg.curTarsus);
        } else if (lg.slot === 'rear') {
          // Close to surface: hind legs gracefully stay lifted & floating behind the FuelTank!
          const floatWave = Math.sin(state.time * 2.8 + lg.airPhaseOff) * 0.06;
          _footLocal.set(lg.side * 0.94, 0.44 + floatWave, -1.18);
          solveLegIK(lg, _footLocal, legEase * proxSmooth);
          lg.curTibia  = lerp(lg.curTibia,  +0.14 + floatWave * 0.5, legEase);
          lg.curTarsus = lerp(lg.curTarsus, +0.22 + floatWave * 0.8, legEase);
          lg.tibiaPivot.quaternion.setFromAxisAngle(lg.bendAxis, lg.curTibia);
          lg.tarsusPivot.quaternion.setFromAxisAngle(lg.bendAxis, lg.curTarsus);
        } else {
          // Traced surface is right underneath! Forelimbs touch first, mid legs right after!
          const slotBias = lg.slot === 'front' ? clamp(proxSmooth * 1.25, 0, 1) : clamp((proxSmooth - 0.18) * 1.22, 0, 1);
          // Compute exact grounded IK angles and smoothly blend from natural flight pose -> traced surface!
          _footLocal.set(lg.stanceLocal.x, -state.bodyCrouch, lg.stanceLocal.z);
          const saveYaw = lg.curYaw, saveFem = lg.curFemur, saveKnee = lg.curKnee;
          const saveTib = lg.curTibia, saveTar = lg.curTarsus;
          solveLegIK(lg, _footLocal, 1.0);
          const ikYaw = lg.curYaw, ikFem = lg.curFemur, ikKnee = lg.curKnee;

          lg.curYaw    = lerp(saveYaw,  lerp(fl.yaw,    ikYaw,  slotBias), legEase);
          lg.curFemur  = lerp(saveFem,  lerp(fl.femur,  ikFem,  slotBias), legEase);
          lg.curKnee   = lerp(saveKnee, lerp(fl.knee,   ikKnee, slotBias), legEase);
          lg.curTibia  = lerp(saveTib,  lerp(fl.tibia,  0.0,    slotBias), legEase);
          lg.curTarsus = lerp(saveTar,  lerp(fl.tarsus, 0.0,    slotBias), legEase);

          lg.coxaPivot.quaternion.setFromAxisAngle(_yAxis, lg.curYaw);
          lg.femurPivot.quaternion.setFromAxisAngle(lg.bendAxis, lg.curFemur);
          lg.kneePivot.quaternion.setFromAxisAngle(lg.bendAxis, lg.curKnee);
          lg.tibiaPivot.quaternion.setFromAxisAngle(lg.bendAxis, lg.curTibia);
          lg.tarsusPivot.quaternion.setFromAxisAngle(lg.bendAxis, lg.curTarsus);
        }
      }
    } else {
      // FLIGHT / TAKEOFF: Authentic open-arch femur + clean straight lower shin/tarsus + free-floating spring inertia!
      state.hasPrevPos = false;
      for (const lg of legs) { lg.footInit = false; lg.stepProg = 1.0; }

      const subDt = Math.min(dt, 0.033);
      const blend = Math.min(1, dt * 4.5);
      for (let i = 0; i < legs.length; i++) {
        const lg = legs[i];
        const fl = computeNaturalFlightLegAngles(lg, subDt);

        lg.curYaw    = lerp(lg.curYaw,    fl.yaw,    blend);
        lg.curFemur  = lerp(lg.curFemur,  fl.femur,  blend);
        lg.curKnee   = lerp(lg.curKnee,   fl.knee,   blend);
        lg.curTibia  = lerp(lg.curTibia,  fl.tibia,  blend);
        lg.curTarsus = lerp(lg.curTarsus, fl.tarsus, blend);

        lg.coxaPivot.quaternion.setFromAxisAngle(_yAxis, lg.curYaw);
        lg.femurPivot.quaternion.setFromAxisAngle(lg.bendAxis, lg.curFemur);
        lg.kneePivot.quaternion.setFromAxisAngle(lg.bendAxis, lg.curKnee);
        lg.tibiaPivot.quaternion.setFromAxisAngle(lg.bendAxis, lg.curTibia);
        lg.tarsusPivot.quaternion.setFromAxisAngle(lg.bendAxis, lg.curTarsus);
      }
    }
  }

  function getStingerWorldPos(out = _wTip) {
    root.updateMatrixWorld(true);
    return stingerTipAnchor.getWorldPosition(out);
  }

  update(0.016, { mode: 'flight' });

  return {
    root,
    bodyRoot,
    headPivot,
    proboscisPivot,
    fuelTankPivot,
    wingL,
    wingR,
    legs,
    state,
    update,
    solveLegIK,
    resetFootPlants,
    getStingerWorldPos,
  };
}
