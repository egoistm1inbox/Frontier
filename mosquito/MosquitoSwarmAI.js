import * as THREE from 'three';
import { buildMosquitoRig, LIQUID_THEMES } from './MosquitoRigAndFlight.js';
import { sampleRoverSurface, ROVER_LIQUID_PORTS } from './MosquitoVehicle.js';

function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
function lerp(a, b, t) { return a + (b - a) * t; }
function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

const PORT_KEYS = ['FUEL_DEPOT', 'HOOD', 'WATER_SUPPLY'];

/**
 * Samples the exact 3D Expedition Rover exterior hull surface in `rover.chassis` local coordinates.
 * Passed directly to each landed Mosquito's 6-leg Analytical 3D IK solver so EVERY foot plants
 * individually on the exact curved Roof, Windshield slope, Engine Hood, Fuel Depot, or Water Tank!
 */
function roverChassisSurfaceSampler(chassisPos, outSurfPos, outSurfNorm) {
  const u = clamp(chassisPos.x / 1.12, -0.98, 0.98);
  const v = clamp(chassisPos.z / 2.45, -0.98, 0.98);
  sampleRoverSurface(u, v, outSurfPos, outSurfNorm);
}

/**
 * Full 6-State Predatory Robotic Mosquito Squadron AI:
 *   CRUISE_PATROL (hover/sideslip-dart!) -> LOCK_ON -> LANDING (2-bounce settle!)
 *   -> NAVIGATING (6-leg 3D IK surface walk!) -> SIPHONING -> TAKEOFF_EVADE
 */
export function createMosquitoSquadron(sharedMaterials, rover, onVfx = null) {
  const root = new THREE.Group();
  root.name = 'MosquitoSquadron';

  const SQUAD_COUNT = 5;
  const mosquitoes = [];

  const laserMat = new THREE.LineBasicMaterial({ color: 0xff3b30, transparent: true, opacity: 0.65 });

  for (let i = 0; i < SQUAD_COUNT; i++) {
    // 0.34x scale (~0.94m leg span on the 4.9m Expedition Rover)
    const rig = buildMosquitoRig(sharedMaterials, { scale: 0.34 });
    root.add(rig.root);

    const lGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
    const laser = new THREE.Line(lGeo, laserMat.clone());
    laser.visible = false;
    root.add(laser);

    const assignedPort = PORT_KEYS[i % PORT_KEYS.length];
    mosquitoes.push({
      id: i,
      callsign: `MOSQ-0${i + 1}`,
      rig,
      laser,
      state: 'CRUISE_PATROL',
      pos: new THREE.Vector3((i - 2) * 3.2, 3.8 + (i % 3) * 1.1, (i - 1) * 3.8),
      vel: new THREE.Vector3(0, 0, rover.state.baseSpeed),
      heading: 0,
      // Real mosquito hover-and-dart waypoint relative to the moving Rover!
      hoverOffset: new THREE.Vector3(((i % 2 === 0 ? 1 : -1) * (2.6 + (i % 3) * 1.1)), 3.2 + (i % 3) * 0.9, -1.5 + i * 1.4),
      dartTimer: 0.6 + i * 0.5,
      attackTimer: 1.0 + i * 2.2,
      lockTimer: 0,
      landingProg: 0,
      takeoffTimer: 0,
      targetPort: assignedPort,
      landU: 0,
      landV: 0,
      hullU: 0,
      hullV: 0,
      hullHeading: 0,
      tankFill: 0.06,
      vfxAccum: 0,
      stateLabel: 'HOVER PATROL',
    });
  }

  const stats = {
    totalLandings: 0,
    totalSiphonsCompleted: 0,
    currentlyLanded: 0,
    currentlySiphoning: 0,
    activePhase: 'SQUADRON LOCKING ON',
  };

  function pickLandingSpotForPort(portKey, idx) {
    const side = (idx % 2 === 0) ? 1 : -1;
    if (portKey === 'HOOD') {
      // Land on Cabin Roof -> walk smoothly down the sloped Windshield onto the Engine Hood Oil Port!
      return { u: side * 0.24, v: 0.10 };
    } else if (portKey === 'FUEL_DEPOT') {
      // Land on Cabin Roof -> walk down the rear ramp & across onto the Left-Rear Fuel Depot Tank!
      return { u: 0.16, v: -0.08 };
    } else {
      // Land on Cabin Roof -> walk down the rear ramp & across onto the Right-Rear Water Supply Tank!
      return { u: -0.18, v: -0.10 };
    }
  }

  function pickBestTargetPort(m) {
    const counts = { HOOD: 0, FUEL_DEPOT: 0, WATER_SUPPLY: 0 };
    for (const o of mosquitoes) {
      if (o !== m && o.state !== 'CRUISE_PATROL' && o.state !== 'TAKEOFF_EVADE') {
        counts[o.targetPort] = (counts[o.targetPort] || 0) + 1;
      }
    }
    let best = PORT_KEYS[m.id % PORT_KEYS.length];
    let bestScore = -1e9;
    for (const pk of PORT_KEYS) {
      const liq = rover.state.liquids[pk];
      const sc = liq - counts[pk] * 48 + Math.random() * 10;
      if (sc > bestScore) { bestScore = sc; best = pk; }
    }
    return best;
  }

  function detachToWorld(m) {
    if (m.rig.root.parent === rover.chassis) {
      rover.chassis.updateMatrixWorld(true);
      m.rig.root.getWorldPosition(m.pos);
      root.add(m.rig.root);
      m.rig.root.position.copy(m.pos);
      m.heading = rover.state.heading + m.hullHeading;
      m.rig.root.rotation.set(0, m.heading, 0);
      m.rig.resetFootPlants();
    }
  }

  function shakeAllOff() {
    let shaken = 0;
    for (const m of mosquitoes) {
      if (m.state === 'LANDING' || m.state === 'NAVIGATING' || m.state === 'SIPHONING') {
        detachToWorld(m);
        m.state = 'TAKEOFF_EVADE';
        m.takeoffTimer = 2.4 + Math.random() * 1.2;
        m.vel.set((Math.random() - 0.5) * 7.5, 4.8, rover.state.speed * 0.78);
        m.laser.visible = false;
        shaken++;
        if (onVfx) onVfx(m.pos, 'takeoff', 0x7dd3fc);
      }
    }
    return shaken;
  }

  function reset() {
    for (let i = 0; i < mosquitoes.length; i++) {
      const m = mosquitoes[i];
      detachToWorld(m);
      m.state = 'CRUISE_PATROL';
      m.pos.set(rover.state.pos.x + (i - 2) * 3.2, 3.8 + (i % 3) * 1.0, rover.state.pos.z + (i - 1) * 3.8);
      m.vel.set(0, 0, rover.state.baseSpeed);
      m.attackTimer = 0.6 + i * 2.4;
      m.tankFill = 0.06;
      m.laser.visible = false;
    }
    stats.totalLandings = 0;
    stats.totalSiphonsCompleted = 0;
  }

  const _sPos = new THREE.Vector3();
  const _sNrm = new THREE.Vector3();
  const _pTmp = new THREE.Vector3();
  const _nTmp = new THREE.Vector3();
  const _avgNrm = new THREE.Vector3();
  const _footAvg = new THREE.Vector3();
  const _frontAvg = new THREE.Vector3();
  const _rearAvg = new THREE.Vector3();
  const _leftAvg = new THREE.Vector3();
  const _rightAvg = new THREE.Vector3();
  const _chordFwd = new THREE.Vector3();
  const _chordRight = new THREE.Vector3();
  const _chordNrm = new THREE.Vector3();
  const _tgtPos = new THREE.Vector3();
  const _tgtQuat = new THREE.Quaternion();
  const _wLand = new THREE.Vector3();
  const _wGoal = new THREE.Vector3();
  const _fwd = new THREE.Vector3();
  const _right = new THREE.Vector3();
  const _basis = new THREE.Matrix4();
  const _tipW = new THREE.Vector3();

  // 6-foot perimeter offsets in mosquito-local XZ (meters at 0.34x scale) for smooth 90° corner bridging!
  const _footFootprint = [
    { lx: -0.26, lz: +0.34, group: 'FL' },
    { lx: +0.26, lz: +0.34, group: 'FR' },
    { lx: -0.32, lz: +0.02, group: 'ML' },
    { lx: +0.32, lz: +0.02, group: 'MR' },
    { lx: -0.26, lz: -0.34, group: 'RL' },
    { lx: +0.26, lz: -0.34, group: 'RR' },
  ];
  const _sampledPts = Array.from({ length: 7 }, () => new THREE.Vector3());

  /**
   * Multi-Point Support-Plane & 90° Corner-Bridging Hull Orientation:
   * Samples the Rover hull at the center + all 6 foot footprint sites so when a mosquito traverses
   * a sharp 90° surface transition (e.g., Rear Bed -> Vertical Cab Wall -> Roof, or Cylinder Tank -> Bed):
   *  1) The body normal smoothly blends across the 6-foot support plane (NEVER snaps violently!).
   *  2) Convex corner ridges lift the thorax clear (`maxProtrusion >= 0`) so the belly NEVER sinks into the edge!
   *  3) Concave inside 90° corners bridge cleanly across the front/rear foot chord so head/body NEVER clip walls!
   */
  function orientOnRoverHull(m, u, v, localHeading, dt = 0, snap = false) {
    sampleRoverSurface(u, v, _sPos, _sNrm);
    _sampledPts[0].copy(_sPos);

    const sinH = Math.sin(localHeading);
    const cosH = Math.cos(localHeading);
    const cx = u * 1.12;
    const cz = v * 2.45;

    _avgNrm.copy(_sNrm).multiplyScalar(0.8);
    _footAvg.set(0, 0, 0);
    _frontAvg.set(0, 0, 0);
    _rearAvg.set(0, 0, 0);
    _leftAvg.set(0, 0, 0);
    _rightAvg.set(0, 0, 0);

    for (let k = 0; k < _footFootprint.length; k++) {
      const fp = _footFootprint[k];
      // Rotate local footprint (lx, lz) by localHeading in chassis XZ
      const wx = cx + fp.lx * cosH + fp.lz * sinH;
      const wz = cz - fp.lx * sinH + fp.lz * cosH;
      const su = clamp(wx / 1.12, -0.98, 0.98);
      const sv = clamp(wz / 2.45, -0.98, 0.98);
      sampleRoverSurface(su, sv, _pTmp, _nTmp);

      _sampledPts[k + 1].copy(_pTmp);
      _avgNrm.add(_nTmp);
      _footAvg.add(_pTmp);
      if (fp.lz > 0.1) _frontAvg.add(_pTmp);
      if (fp.lz < -0.1) _rearAvg.add(_pTmp);
      if (fp.lx < 0) _leftAvg.add(_pTmp);
      else _rightAvg.add(_pTmp);
    }

    _footAvg.multiplyScalar(1 / 6);
    _frontAvg.multiplyScalar(0.5);
    _rearAvg.multiplyScalar(0.5);
    _leftAvg.multiplyScalar(1 / 3);
    _rightAvg.multiplyScalar(1 / 3);

    // Blend surface-normal average with the actual 6-foot geometric chord plane normal!
    _chordFwd.subVectors(_frontAvg, _rearAvg);
    _chordRight.subVectors(_rightAvg, _leftAvg);
    _chordNrm.crossVectors(_chordFwd, _chordRight);
    if (_chordNrm.lengthSq() > 1e-6) {
      _chordNrm.normalize();
      if (_chordNrm.y < 0) _chordNrm.negate();
      _avgNrm.normalize().lerp(_chordNrm, 0.55).normalize();
    } else {
      _avgNrm.normalize();
    }

    // Compute maximum protrusion of any sampled surface point above the 6-foot average plane along _avgNrm:
    //  - Flat plane: maxProtrusion == 0 -> sits 100% flush!
    //  - Convex 90° ridge: center pokes above footAvg -> lifts body cleanly clear of the ridge!
    //  - Concave 90° crease: front/rear feet sit higher along _avgNrm than center -> bridges cleanly above the crease!
    let maxProj = -1e9;
    let minProj = +1e9;
    for (let k = 0; k < 7; k++) {
      const proj = _pTmp.subVectors(_sampledPts[k], _footAvg).dot(_avgNrm);
      if (proj > maxProj) maxProj = proj;
      if (proj < minProj) minProj = proj;
    }
    const cornerCurvature = maxProj - minProj; // 0 on flat, ~0.12..0.28m across a 90° step!
    // Ensure body stays completely above the highest underlying hull edge without excessive hover
    const liftAboveFootPlane = Math.max(0, maxProj) + Math.min(0.055, cornerCurvature * 0.18);
    _tgtPos.copy(_footAvg).addScaledVector(_avgNrm, liftAboveFootPlane);

    // Build orthonormal tangent frame aligned to localHeading on the averaged support plane
    _fwd.set(sinH, 0, cosH);
    _fwd.addScaledVector(_avgNrm, -_fwd.dot(_avgNrm));
    if (_fwd.lengthSq() < 1e-6) _fwd.set(0, 0, 1);
    _fwd.normalize();
    _right.crossVectors(_avgNrm, _fwd).normalize();
    _fwd.crossVectors(_right, _avgNrm).normalize();

    _basis.makeBasis(_right, _avgNrm, _fwd);
    _tgtQuat.setFromRotationMatrix(_basis);

    if (snap || dt <= 0) {
      m.rig.root.position.copy(_tgtPos);
      m.rig.root.quaternion.copy(_tgtQuat);
    } else {
      const posK = 1 - Math.exp(-dt * 16.0);
      const rotK = 1 - Math.exp(-dt * 6.5);
      m.rig.root.position.lerp(_tgtPos, posK);
      // Hard anti-sink non-penetration guard: never let position lag dip BELOW the surface at any 90° crest!
      const signedAbove = _pTmp.subVectors(m.rig.root.position, _sPos).dot(_sNrm);
      if (signedAbove < 0.002) {
        m.rig.root.position.addScaledVector(_sNrm, 0.002 - signedAbove);
      }
      m.rig.root.quaternion.slerp(_tgtQuat, rotK);
    }
  }

  function update(dt, elapsed, timeScale = 1.0) {
    rover.root.updateMatrixWorld(true);
    const rvPos = rover.state.pos;
    const rvVx = Math.sin(rover.state.heading) * rover.state.speed;
    const rvVz = Math.cos(rover.state.heading) * rover.state.speed;

    let landedCount = 0;
    let siphonCount = 0;
    let lockCount = 0;

    for (let i = 0; i < mosquitoes.length; i++) {
      const m = mosquitoes[i];
      m.laser.visible = false;

      if (m.state === 'CRUISE_PATROL') {
        m.stateLabel = 'FLOATING PATROL';
        m.attackTimer -= dt;
        m.tankFill = Math.max(0.06, m.tankFill - dt * 0.08);

        // FLUID, LAZY, WEIGHTLESS MOSQUITO FLIGHT (ZERO SNAPPINESS!):
        // Slow, wide sweeping figure-8 curves + gentle buoyant vertical drift around the moving Rover!
        const p1 = elapsed * (0.38 + m.id * 0.05) + m.id * 1.45;
        const p2 = elapsed * (0.64 + m.id * 0.06) + m.id * 2.30;
        const sideSign = (m.id % 2 === 0 ? 1 : -1);

        const tgtX = rvPos.x + sideSign * (3.0 + Math.sin(p1) * 2.0 + Math.cos(p2 * 0.6) * 0.7);
        const tgtY = 3.2 + (m.id % 3) * 0.75 + Math.sin(p2) * 0.42;
        const tgtZ = rvPos.z + Math.cos(p1 * 0.8) * 3.8 + 1.0;

        // Smooth critically-damped velocity steering (slow gentle acceleration, NEVER snaps!)
        const desVx = rvVx + clamp((tgtX - m.pos.x) * 1.35, -3.8, 3.8);
        const desVy = clamp((tgtY - m.pos.y) * 1.50, -2.0, 2.0);
        const desVz = rvVz + clamp((tgtZ - m.pos.z) * 1.35, -3.8, 3.8);

        m.vel.x = lerp(m.vel.x, desVx, Math.min(1, dt * 1.9));
        m.vel.y = lerp(m.vel.y, desVy, Math.min(1, dt * 2.1));
        m.vel.z = lerp(m.vel.z, desVz, Math.min(1, dt * 1.9));
        m.pos.addScaledVector(m.vel, dt);

        // Smooth, unhurried heading yaw following the flight arc!
        const relVx = m.vel.x - rvVx;
        const relVz = m.vel.z - rvVz;
        const toRoverX = (rvPos.x - m.pos.x) * 0.35 + relVx * 0.65;
        const toRoverZ = (rvPos.z + 1.2 - m.pos.z) * 0.35 + relVz * 0.65 + 2.8;
        const tgtHead = Math.atan2(toRoverX, toRoverZ);
        const dH = wrapAngle(tgtHead - m.heading);
        m.heading = wrapAngle(m.heading + clamp(dH, -1.65 * dt, 1.65 * dt));

        const airLat = relVx * Math.cos(m.heading) - relVz * Math.sin(m.heading);
        const airFwd = relVx * Math.sin(m.heading) + relVz * Math.cos(m.heading) + 2.4;
        const airUp  = m.vel.y;

        m.rig.root.position.copy(m.pos);
        m.rig.root.rotation.set(0, m.heading, 0);
        m.rig.update(dt, {
          mode: 'flight',
          speedRatio: clamp(Math.hypot(airLat, airFwd) / 7.0, 0.25, 1.0),
          pitch: clamp(airFwd * 0.018 - airUp * 0.03, -0.10, 0.12),
          roll: clamp(-airLat * 0.028, -0.15, 0.15),
          airFwd,
          airLat,
          airUp,
          tankFill: m.tankFill,
          liquidType: m.targetPort,
          timeScale,
        });

        if (m.attackTimer <= 0) {
          m.targetPort = pickBestTargetPort(m);
          const ls = pickLandingSpotForPort(m.targetPort, m.id);
          m.landU = ls.u;
          m.landV = ls.v;
          m.state = 'LOCK_ON';
          m.lockTimer = 2.4;
        }
      } else if (m.state === 'LOCK_ON') {
        lockCount++;
        m.stateLabel = `LOCKED → ${ROVER_LIQUID_PORTS[m.targetPort].label.toUpperCase()}`;
        m.lockTimer -= dt;

        sampleRoverSurface(m.landU, m.landV, _sPos, _sNrm);
        _wLand.copy(_sPos);
        rover.chassis.localToWorld(_wLand);
        _wGoal.copy(_wLand).addScaledVector(_sNrm, 1.15);

        // Gentle, smooth approach glide into a soft hover right above the landing zone (NO violent dive snap!)
        const desVx = rvVx + clamp((_wGoal.x - m.pos.x) * 2.1, -5.5, 5.5);
        const desVy = clamp((_wGoal.y - m.pos.y) * 2.0, -2.6, 2.6);
        const desVz = rvVz + clamp((_wGoal.z - m.pos.z) * 2.1, -5.5, 5.5);

        m.vel.x = lerp(m.vel.x, desVx, Math.min(1, dt * 2.6));
        m.vel.y = lerp(m.vel.y, desVy, Math.min(1, dt * 2.6));
        m.vel.z = lerp(m.vel.z, desVz, Math.min(1, dt * 2.6));
        m.pos.addScaledVector(m.vel, dt);

        const dH = wrapAngle(rover.state.heading - m.heading);
        m.heading = wrapAngle(m.heading + clamp(dH, -2.2 * dt, 2.2 * dt));

        m.rig.root.position.copy(m.pos);
        m.rig.root.rotation.set(0, m.heading, 0);
        m.rig.update(dt, {
          mode: 'flight',
          speedRatio: 0.40,
          pitch: -0.06,
          roll: clamp(-dH * 0.14, -0.15, 0.15),
          airFwd: 1.8,
          airLat: 0,
          airUp: m.vel.y,
          lockOn: true,
          tankFill: m.tankFill,
          liquidType: m.targetPort,
          timeScale,
        });

        m.laser.geometry.setFromPoints([
          new THREE.Vector3(m.pos.x, m.pos.y + 0.12, m.pos.z),
          _wLand,
        ]);
        m.laser.visible = true;

        if (m.pos.distanceTo(_wGoal) < 0.55 || m.lockTimer <= 0) {
          m.state = 'LANDING';
          m.landingProg = 0.0;
        }
      } else if (m.state === 'LANDING') {
        m.stateLabel = 'LANDING ON HULL';
        m.landingProg = Math.min(1.0, m.landingProg + dt * 0.58); // Smooth unhurried 1.72s settle!

        sampleRoverSurface(m.landU, m.landV, _sPos, _sNrm);
        _wLand.copy(_sPos);
        rover.chassis.localToWorld(_wLand);

        // Smooth velocity-steered soft descent (NO instant pos.lerp snap!)
        const descP = clamp(m.landingProg / 0.62, 0, 1);
        const sDesc = descP * descP * (3 - 2 * descP);
        const hoverH = (1.0 - sDesc) * 1.12;
        const targetPos = _wLand.clone().addScaledVector(_sNrm, hoverH);

        const desVx = rvVx + clamp((targetPos.x - m.pos.x) * 4.5, -5.0, 5.0);
        const desVy = clamp((targetPos.y - m.pos.y) * 4.5, -2.8, 2.8);
        const desVz = rvVz + clamp((targetPos.z - m.pos.z) * 4.5, -5.0, 5.0);
        m.vel.x = lerp(m.vel.x, desVx, Math.min(1, dt * 5.2));
        m.vel.y = lerp(m.vel.y, desVy, Math.min(1, dt * 5.2));
        m.vel.z = lerp(m.vel.z, desVz, Math.min(1, dt * 5.2));
        m.pos.addScaledVector(m.vel, dt);

        m.heading = wrapAngle(m.heading + wrapAngle(rover.state.heading - m.heading) * Math.min(1, dt * 4.0));

        m.rig.root.position.copy(m.pos);
        m.rig.root.rotation.set(0, m.heading, 0);
        // Real downward surface proximity trace! Legs stay 100% in flight posture until within ~19cm of the Rover!
        const groundClearance = Math.max(0, m.pos.y - _wLand.y);
        m.rig.update(dt, {
          mode: 'landing',
          landingProg: m.landingProg,
          groundClearance,
          airFwd: 1.4,
          airLat: 0,
          airUp: m.vel.y,
          lockOn: m.landingProg < 0.55,
          tankFill: m.tankFill,
          liquidType: m.targetPort,
          timeScale,
        });

        if (m.landingProg >= 1.0) {
          m.state = 'NAVIGATING';
          m.hullU = m.landU;
          m.hullV = m.landV;
          m.hullHeading = 0;
          rover.chassis.add(m.rig.root);
          orientOnRoverHull(m, m.hullU, m.hullV, m.hullHeading, 0, true);
          m.rig.resetFootPlants();
          stats.totalLandings++;
          if (onVfx) onVfx(_wLand, 'land', 0xfef08a);
        }
      } else if (m.state === 'NAVIGATING') {
        landedCount++;
        const port = ROVER_LIQUID_PORTS[m.targetPort];
        m.stateLabel = `WALKING → ${port.label.toUpperCase()}`;

        const du = port.u - m.hullU;
        const dv = port.v - m.hullV;
        const dxM = du * 1.12;
        const dzM = dv * 2.45;
        const distM = Math.hypot(dxM, dzM);

        if (distM > 0.10) {
          const walkSpeedM = 0.52;
          const step = Math.min(distM, walkSpeedM * dt);
          const dirX = dxM / distM;
          const dirZ = dzM / distM;
          m.hullU = clamp(m.hullU + (dirX * step) / 1.12, -0.94, 0.94);
          m.hullV = clamp(m.hullV + (dirZ * step) / 2.45, -0.94, 0.94);

          const tgtHead = Math.atan2(dirX, dirZ);
          m.hullHeading = wrapAngle(m.hullHeading + wrapAngle(tgtHead - m.hullHeading) * Math.min(1, dt * 7.5));

          orientOnRoverHull(m, m.hullU, m.hullV, m.hullHeading, dt, false);
          // Pass exact 3D Rover Surface Sampler so ALL 6 legs lock onto the curved truck hull via Analytical IK!
          m.rig.update(dt, {
            mode: 'walking',
            walkSpeed: walkSpeedM,
            tankFill: m.tankFill,
            liquidType: m.targetPort,
            surfaceSampler: roverChassisSurfaceSampler,
            timeScale,
          });
        } else {
          m.state = 'SIPHONING';
          m.vfxAccum = 0;
        }
      } else if (m.state === 'SIPHONING') {
        landedCount++;
        siphonCount++;
        const port = ROVER_LIQUID_PORTS[m.targetPort];
        m.stateLabel = `DRAINING ${port.label.toUpperCase()}!`;

        m.hullHeading = wrapAngle(m.hullHeading + wrapAngle(port.siphonHeading - m.hullHeading) * Math.min(1, dt * 5.0));
        orientOnRoverHull(m, m.hullU, m.hullV, m.hullHeading, dt, false);

        const drainRate = 6.2 * dt;
        const avail = rover.state.liquids[m.targetPort];
        const actualDrain = Math.min(avail, drainRate);
        rover.state.liquids[m.targetPort] = Math.max(0, avail - actualDrain);

        m.tankFill = Math.min(1.0, m.tankFill + (actualDrain > 0 ? dt * 0.14 : dt * 0.22));
        m.rig.update(dt, {
          mode: 'siphoning',
          tankFill: m.tankFill,
          liquidType: m.targetPort,
          surfaceSampler: roverChassisSurfaceSampler,
          timeScale,
        });

        m.vfxAccum += dt;
        if (m.vfxAccum > 0.16) {
          m.vfxAccum = 0;
          if (onVfx) {
            m.rig.getStingerWorldPos(_tipW);
            onVfx(_tipW, 'siphon', LIQUID_THEMES[m.targetPort].color);
          }
        }

        if (m.tankFill >= 1.0 || rover.state.liquids[m.targetPort] <= 0.5) {
          detachToWorld(m);
          m.state = 'TAKEOFF_EVADE';
          m.takeoffTimer = 2.8 + Math.random() * 1.4;
          // Start smoothly from the Rover's exact velocity (ZERO instant jump/snap!) and gently accelerate upward!
          m.vel.set(rvVx, 0.35, rvVz);
          stats.totalSiphonsCompleted++;
          if (onVfx) onVfx(m.pos, 'takeoff', LIQUID_THEMES[m.targetPort].color);
        }
      } else if (m.state === 'TAKEOFF_EVADE') {
        m.stateLabel = m.tankFill > 0.8 ? 'ENGORGED — LIFTING OFF!' : 'EVADING — TAKING OFF';
        m.takeoffTimer -= dt;

        const sideSign = (m.id % 2 === 0) ? 1 : -1;
        const tgtVx = rvVx + sideSign * 3.4;
        const tgtVy = 1.65;
        const tgtVz = rvVz - 0.6;
        m.vel.x = lerp(m.vel.x, tgtVx, Math.min(1, dt * 1.6));
        m.vel.y = lerp(m.vel.y, tgtVy, Math.min(1, dt * 1.8));
        m.vel.z = lerp(m.vel.z, tgtVz, Math.min(1, dt * 1.6));
        m.pos.addScaledVector(m.vel, dt);
        m.pos.y = Math.min(7.5, Math.max(1.2, m.pos.y));

        const desH = Math.atan2(m.vel.x - rvVx + sideSign * 0.5, Math.max(1.2, m.vel.z - rvVz + 3.0));
        m.heading = wrapAngle(m.heading + wrapAngle(desH - m.heading) * Math.min(1, dt * 1.8));

        m.rig.root.position.copy(m.pos);
        m.rig.root.rotation.set(0, m.heading, 0);
        m.rig.update(dt, {
          mode: 'takeoff',
          speedRatio: 0.65,
          pitch: -0.10,
          roll: -sideSign * 0.14,
          airFwd: 2.8,
          airLat: sideSign * 1.2,
          airUp: m.vel.y,
          tankFill: m.tankFill,
          liquidType: m.targetPort,
          timeScale,
        });

        if (m.takeoffTimer <= 0) {
          m.state = 'CRUISE_PATROL';
          m.attackTimer = 2.5 + Math.random() * 3.0;
        }
      }
    }

    rover.state.attachedMosquitoCount = landedCount;
    stats.currentlyLanded = landedCount;
    stats.currentlySiphoning = siphonCount;
    stats.activePhase = siphonCount > 0
      ? `SIPHONING LIQUIDS (${siphonCount} DRAINING!)`
      : (landedCount > 0
          ? `6-LEG IK HULL WALK (${landedCount} ON VEHICLE)`
          : (lockCount > 0 ? 'LOCKING ON & DESCENDING!' : 'AERIAL HOVER-DART SWARM'));
  }

  return {
    root,
    mosquitoes,
    stats,
    update,
    shakeAllOff,
    reset,
  };
}
