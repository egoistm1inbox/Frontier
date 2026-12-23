import * as THREE from 'three';
import { SHARK_GEOMETRY_DATA } from './SharkGeometryData.js';

function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }

// Shared unit geometries for headlights so 7 sharks stay razor-fast!
const _lensGeo = new THREE.SphereGeometry(0.115, 10, 8);
const _wingPipGeo = new THREE.SphereGeometry(0.065, 8, 6);
const _beamGeo = new THREE.ConeGeometry(2.15, 15.5, 16, 1, true);
_beamGeo.translate(0, -7.75, 0);
_beamGeo.rotateX(-Math.PI / 2); // Points along +Z!

function createDeformableMesh(partData, material, pivotOffset = [0, 0, 0]) {
  const srcV = partData.v;
  const nVerts = srcV.length / 3;
  const basePos = new Float32Array(srcV.length);
  const livePos = new Float32Array(srcV.length);

  for (let i = 0; i < nVerts; i++) {
    const x = srcV[i * 3]     - pivotOffset[0];
    const y = srcV[i * 3 + 1] - pivotOffset[1];
    const z = srcV[i * 3 + 2] - pivotOffset[2];
    basePos[i * 3]     = livePos[i * 3]     = x;
    basePos[i * 3 + 1] = livePos[i * 3 + 1] = y;
    basePos[i * 3 + 2] = livePos[i * 3 + 2] = z;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(livePos, 3));
  geo.setIndex(partData.i);
  geo.computeVertexNormals();

  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return { mesh, geo, basePos, livePos, nVerts };
}

/**
 * Builds one articulated Biomechanical Hammerhead Shark Rig with:
 *  - Repaired outward-winding 38-deg Smooth-by-Angle normals
 *  - Continuous Carangiform / Thunniform spine deformation + true turning arc curvature!
 *  - Independent Articulated Left & Right Pectoral Hydrofoil Fins (differential banking, sweep, pitch)
 *  - Recessed Hammerhead Headlights (user-approved) with dynamic stealth/patrol/attack volumetric beams!
 */
export function buildSharkBotRig(materials, options = {}) {
  const {
    scale = 1.0,
    enableSpotLight = false,
    phaseOffset = 0,
  } = options;

  const root = new THREE.Group();
  root.name = 'SharkBotRoot';
  root.scale.setScalar(scale);

  const swimRoot = new THREE.Group();
  swimRoot.name = 'SharkSwimRoot';
  root.add(swimRoot);

  const spineDeformedMeshes = [];

  for (const [matKey, partData] of Object.entries(SHARK_GEOMETRY_DATA.body)) {
    const entry = createDeformableMesh(partData, materials[matKey] || materials.hullTan);
    entry.kind = 'body';
    swimRoot.add(entry.mesh);
    spineDeformedMeshes.push(entry);
  }

  for (const [matKey, partData] of Object.entries(SHARK_GEOMETRY_DATA.head)) {
    const entry = createDeformableMesh(partData, materials[matKey] || materials.hullTan);
    entry.kind = 'head';
    swimRoot.add(entry.mesh);
    spineDeformedMeshes.push(entry);
  }

  // Articulated Left & Right Pectoral Hydrofoil Fins
  const pecPivL = SHARK_GEOMETRY_DATA.pivots.pectoralL;
  const pecPivR = SHARK_GEOMETRY_DATA.pivots.pectoralR;

  const pecLGroup = new THREE.Group();
  pecLGroup.name = 'PectoralFinLeft';
  pecLGroup.position.set(pecPivL[0], pecPivL[1], pecPivL[2]);
  swimRoot.add(pecLGroup);
  for (const [matKey, partData] of Object.entries(SHARK_GEOMETRY_DATA.pectoralL)) {
    const entry = createDeformableMesh(partData, materials[matKey] || materials.hullTan, pecPivL);
    pecLGroup.add(entry.mesh);
  }

  const pecRGroup = new THREE.Group();
  pecRGroup.name = 'PectoralFinRight';
  pecRGroup.position.set(pecPivR[0], pecPivR[1], pecPivR[2]);
  swimRoot.add(pecRGroup);
  for (const [matKey, partData] of Object.entries(SHARK_GEOMETRY_DATA.pectoralR)) {
    const entry = createDeformableMesh(partData, materials[matKey] || materials.hullTan, pecPivR);
    pecRGroup.add(entry.mesh);
  }

  // Tracking markers anchored to deformed spine
  const tailTipMarker = new THREE.Object3D();
  swimRoot.add(tailTipMarker);

  const pecTipL = new THREE.Object3D();
  pecTipL.position.set(+0.80, -0.58, -0.78);
  pecLGroup.add(pecTipL);

  const pecTipR = new THREE.Object3D();
  pecTipR.position.set(-0.80, -0.58, -0.78);
  pecRGroup.add(pecTipR);

  const headNoseMarker = new THREE.Object3D();
  swimRoot.add(headNoseMarker);

  // =========================================================================
  // RECESSED TACTICAL HAMMERHEAD HEADLIGHTS (Mounted flush inside nose & foil sockets!)
  // =========================================================================
  const headlightGroup = new THREE.Group();
  headlightGroup.name = 'SharkHeadlights';
  headNoseMarker.add(headlightGroup);

  const lensMat = new THREE.MeshBasicMaterial({ color: 0xc8f7ff });
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0x8beeff,
    transparent: true,
    opacity: 0.13,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  // Twin primary recessed nose-socket floodlights (fit cleanly in Cylinder.013 twin barrels!)
  const noseLensL = new THREE.Mesh(_lensGeo, lensMat);
  noseLensL.position.set(+0.20, -0.02, 0.34);
  const noseLensR = new THREE.Mesh(_lensGeo, lensMat);
  noseLensR.position.set(-0.20, -0.02, 0.34);
  headlightGroup.add(noseLensL, noseLensR);

  // Twin subtle cephalofoil hammer-tip optic markers (flush on leading edge of Hammerhead wings)
  const wingPipL = new THREE.Mesh(_wingPipGeo, lensMat);
  wingPipL.position.set(+1.12, -0.02, -0.08);
  const wingPipR = new THREE.Mesh(_wingPipGeo, lensMat);
  wingPipR.position.set(-1.12, -0.02, -0.08);
  headlightGroup.add(wingPipL, wingPipR);

  // Twin volumetric underwater headlight cones projecting smoothly ahead!
  const beamL = new THREE.Mesh(_beamGeo, beamMat);
  beamL.position.set(+0.22, -0.02, 0.36);
  beamL.rotation.y = 0.05;
  const beamR = new THREE.Mesh(_beamGeo, beamMat);
  beamR.position.set(-0.22, -0.02, 0.36);
  beamR.rotation.y = -0.05;
  headlightGroup.add(beamL, beamR);

  // Optional real dynamic SpotLight (used on lead/attacking sharks to illuminate boulders & vehicles!)
  let spotLight = null;
  if (enableSpotLight) {
    spotLight = new THREE.SpotLight(0xa8f3ff, 28, 34, Math.PI * 0.24, 0.62, 1.35);
    spotLight.position.set(0, 0.05, 0.38);
    const spotTarget = new THREE.Object3D();
    spotTarget.position.set(0, -0.6, 16.0);
    headlightGroup.add(spotLight);
    headlightGroup.add(spotTarget);
    spotLight.target = spotTarget;
  }

  let headlightsEnabled = true;
  function setHeadlightMode(hlMode) {
    // hlMode: 'off' | 'stealth' (dim ambush amber behind boulders) | 'patrol' (cool cyan) | 'attack' (blazing high-beam!)
    if (!headlightsEnabled || hlMode === 'off') {
      headlightGroup.visible = false;
      return;
    }
    headlightGroup.visible = true;
    if (hlMode === 'stealth') {
      lensMat.color.setHex(0xff5a36);
      beamMat.color.setHex(0xff5533);
      beamMat.opacity = 0.032;
      beamL.scale.set(0.65, 0.65, 0.50);
      beamR.scale.set(0.65, 0.65, 0.50);
      if (spotLight) { spotLight.color.setHex(0xff6644); spotLight.intensity = 6; }
    } else if (hlMode === 'attack') {
      lensMat.color.setHex(0xffffff);
      beamMat.color.setHex(0xbef8ff);
      beamMat.opacity = 0.22;
      beamL.scale.set(1.18, 1.18, 1.25);
      beamR.scale.set(1.18, 1.18, 1.25);
      if (spotLight) { spotLight.color.setHex(0xd8fbff); spotLight.intensity = 46; }
    } else {
      lensMat.color.setHex(0xc8f7ff);
      beamMat.color.setHex(0x7beeff);
      beamMat.opacity = 0.12;
      beamL.scale.set(0.95, 0.95, 0.95);
      beamR.scale.set(0.95, 0.95, 0.95);
      if (spotLight) { spotLight.color.setHex(0x9eeeff); spotLight.intensity = 24; }
    }
  }

  function setHeadlightsEnabled(on) {
    headlightsEnabled = !!on;
    headlightGroup.visible = headlightsEnabled;
  }

  const zNose = SHARK_GEOMETRY_DATA.spine.zNose; // +3.340
  const zTail = SHARK_GEOMETRY_DATA.spine.zTail; // -3.738
  const bodyLen = zNose - zTail;                 // 7.077m

  const state = {
    mode: 'cruise',
    speedScale: 1.0,
    flexScale: 1.0,
    phase: phaseOffset % 1.0,
    time: 0,
    curFreq: 1.05,
    curAmp: 0.46,
    curHeadSweep: 0.07,
    curTurnCurv: 0.0,     // Real spine bending along the instantaneous turning arc!
    curVertFlex: 0.0,     // Vertical arching on climbs/dives/breaches!
    curPecSweep: 0.05,
    curPecPitch: 0.0,
    curPecBank: 0.0,      // Differential hydrofoil banking!
    curPitch: 0.0,
    curRoll: 0.0,
    curHeaveY: 0.0,
    swimSpeed: 4.5,
    tailBeatHz: 1.05,
    turnRate: 0.0,        // Live yaw turning rate (rad/s)
  };

  const _spineOut = { sx: 0, sy: 0, yaw: 0, pitch: 0 };
  function evalSpine(z) {
    const s = clamp((zNose - z) / bodyLen, 0, 1);

    const pivotS = 0.27;
    const headFactor = Math.max(0, 1.0 - s / pivotS);
    const tailS = Math.max(0, (s - 0.18) / 0.82);

    const waveK = 4.6;
    const arg = state.phase * Math.PI * 2 - waveK * s;

    const latEnv = state.curAmp * (0.08 + 0.92 * Math.pow(tailS, 1.75)) + state.curHeadSweep * headFactor * headFactor;
    const waveX = latEnv * Math.sin(arg);

    const dTailS_ds = s > 0.18 ? (1.0 / 0.82) : 0;
    const dEnv_ds = state.curAmp * 0.92 * 1.75 * Math.pow(Math.max(1e-4, tailS), 0.75) * dTailS_ds
                  - (s < pivotS ? (2.0 * state.curHeadSweep * headFactor / pivotS) : 0);
    const dWaveX_ds = dEnv_ds * Math.sin(arg) - latEnv * waveK * Math.cos(arg);
    const dWaveX_dz = -dWaveX_ds / bodyLen;

    // Smooth biomechanical C-bend along turning circle!
    // Center of mass pivots around s = 0.34 (pectoral shoulders), curving BOTH head and tail smoothly into the turn!
    const uTurn = s - 0.34;
    const turnX = state.curTurnCurv * (uTurn * uTurn * 1.55);
    const dTurnX_dz = -state.curTurnCurv * (3.10 * uTurn) / bodyLen;

    // Smooth vertical arch when diving/climbing/breaching
    const vertY = state.curVertFlex * (uTurn * uTurn * 1.35);
    const dVertY_dz = -state.curVertFlex * (2.70 * uTurn) / bodyLen;

    // Subtle caudal fin tip feathering lag
    const finLag = s > 0.78 ? Math.pow((s - 0.78) / 0.22, 1.5) * 0.16 * state.curAmp * Math.cos(arg) : 0;

    _spineOut.sx = waveX + turnX;
    _spineOut.sy = vertY;
    _spineOut.yaw = clamp(Math.atan(dWaveX_dz + dTurnX_dz) + finLag, -0.92, 0.92);
    _spineOut.pitch = clamp(-Math.atan(dVertY_dz), -0.48, 0.48);
    return _spineOut;
  }

  function deformAllMeshes() {
    for (let m = 0; m < spineDeformedMeshes.length; m++) {
      const entry = spineDeformedMeshes[m];
      const bp = entry.basePos;
      const lp = entry.livePos;
      const n = entry.nVerts;

      for (let i = 0; i < n; i++) {
        const i3 = i * 3;
        const bx = bp[i3];
        const by = bp[i3 + 1];
        const bz = bp[i3 + 2];

        const sp = evalSpine(bz);
        const cy = Math.cos(sp.yaw);
        const sy = Math.sin(sp.yaw);
        const cp = Math.cos(sp.pitch);
        const spitch = Math.sin(sp.pitch);

        const ry = by * cp;
        const rzOff = -by * spitch;

        lp[i3]     = sp.sx + bx * cy + rzOff * sy;
        lp[i3 + 1] = sp.sy + ry;
        lp[i3 + 2] = bz - bx * sy + rzOff * cy;
      }

      const posAttr = entry.geo.getAttribute('position');
      posAttr.needsUpdate = true;
      entry.geo.computeVertexNormals();
    }

    // Anchor Left & Right Pectoral Hydrofoil Fins cleanly to deformed shoulder spine
    const sh = evalSpine(pecPivL[2]);
    const cy = Math.cos(sh.yaw);
    const sy = Math.sin(sh.yaw);

    pecLGroup.position.set(
      sh.sx + pecPivL[0] * cy,
      sh.sy + pecPivL[1],
      pecPivL[2] - pecPivL[0] * sy
    );
    pecRGroup.position.set(
      sh.sx + pecPivR[0] * cy,
      sh.sy + pecPivR[1],
      pecPivR[2] - pecPivR[0] * sy
    );

    const scull = Math.sin(state.phase * Math.PI * 2 - 0.9) * 0.05;
    pecLGroup.rotation.set(
      sh.pitch + state.curPecPitch + scull * 0.5 + state.curPecBank * 0.45,
      sh.yaw - state.curPecSweep,
      +state.curPecBank + scull
    );
    pecRGroup.rotation.set(
      sh.pitch + state.curPecPitch - scull * 0.5 - state.curPecBank * 0.45,
      sh.yaw + state.curPecSweep,
      +state.curPecBank - scull
    );

    const tailSp = evalSpine(zTail + 0.12);
    tailTipMarker.position.set(tailSp.sx, tailSp.sy + 0.42, zTail + 0.12);

    const headSp = evalSpine(zNose - 0.35);
    headNoseMarker.position.set(headSp.sx, headSp.sy - 0.04, zNose - 0.35);
    headNoseMarker.rotation.set(headSp.pitch, headSp.yaw, 0);
  }

  /**
   * Updates shark spine, turning bend, banking roll, pectoral ailerons, and swim phase.
   * Pass `drive` for AI / pack steering:
   *   { speed, yawRate, pitchAngle, vertFlex, ramBrace, headSweep, extraRoll }
   */
  function update(dt, drive = null) {
    state.time += dt;
    const spd = Math.max(0.2, state.speedScale);
    const flx = Math.max(0.2, state.flexScale);

    let tgtFreq = 1.02 * spd;
    let tgtAmp = 0.46 * flx;
    let tgtHeadSweep = 0.07 * flx;
    let tgtTurnCurv = 0.0;
    let tgtVertFlex = 0.0;
    let tgtPecSweep = 0.06;
    let tgtPecPitch = 0.0;
    let tgtPecBank = 0.0;
    let tgtPitch = 0.0;
    let tgtRoll = 0.0;
    let tgtHeaveY = 0.14 * Math.sin(state.time * 1.1 + phaseOffset * 6.28);

    if (drive && drive.speed !== undefined) {
      // Biomechanical AI-driven turning & swimming kinematics!
      // Positive yawRate = turning LEFT (+Y counter-clockwise -> head bends toward +X -> curTurnCurv > 0)!
      const v = clamp(drive.speed, 0.8, 22.0);
      const yr = clamp(drive.yawRate || 0, -2.4, 2.4);
      state.turnRate = yr;

      // Decouple tail-beat animation cadence from high top movement speed!
      // Sharks accelerate & move fast (11–18.7 m/s) while keeping the smooth, weighty pre-upgrade swim animation speed (~0.55–1.48 Hz)!
      const turnEffort = Math.abs(yr);
      tgtFreq = clamp((0.54 + Math.min(v, 18.0) * 0.044 + turnEffort * 0.14) * spd, 0.48, 1.48);
      tgtAmp  = clamp((0.30 + Math.min(v, 16.0) * 0.017 + turnEffort * 0.045) * flx, 0.24, 0.62);
      tgtHeadSweep = (drive.headSweep !== undefined ? drive.headSweep : 0.07) * flx;

      // TRUE BIOMECHANICAL TURNING ANIMATION:
      //  - Spine curves smoothly into the turn arc (head & tail both sweep toward inside of turn!)
      //  - Body banks smoothly into the turn (left turn yr>0 -> roll left = -Z banking in +Z-forward coords!)
      //  - Differential pectoral hydrofoils act as underwater ailerons!
      tgtTurnCurv = clamp(yr * 0.78, -0.92, 0.92);
      tgtRoll     = clamp(-yr * 0.46 + (drive.extraRoll || 0), -0.68, 0.68);
      tgtPecBank  = clamp(-yr * 0.34, -0.45, 0.45);

      // Pectoral fins sweep cleanly back at sprint speeds and flare wide at slow ambush glide!
      const speedNorm = clamp((v - 2.5) / 11.0, 0, 1);
      tgtPecSweep = -0.08 + speedNorm * 0.44 + (drive.ramBrace ? 0.14 : 0);
      tgtPitch    = clamp(drive.pitchAngle || 0, -0.68, 0.68);
      tgtPecPitch = clamp(-tgtPitch * 0.65 + (drive.ramBrace ? -0.18 : 0), -0.35, 0.35);
      tgtVertFlex = clamp((drive.vertFlex !== undefined ? drive.vertFlex : -tgtPitch * 0.55), -0.55, 0.55);
      tgtHeaveY   = 0.0; // World-space Y managed directly by SharkPackAI!
    } else {
      // Solo studio modes
      if (state.mode === 'cruise') {
        tgtFreq = 1.02 * spd; tgtAmp = 0.48 * flx; tgtPecSweep = 0.05;
        tgtRoll = 0.04 * Math.sin(state.phase * Math.PI * 2);
      } else if (state.mode === 'sprint') {
        tgtFreq = 1.92 * spd; tgtAmp = 0.62 * flx; tgtHeadSweep = 0.04 * flx;
        tgtPecSweep = 0.34; tgtPecPitch = -0.05; tgtPitch = 0.03;
      } else if (state.mode === 'electroScan') {
        tgtFreq = 0.72 * spd; tgtAmp = 0.36 * flx; tgtHeadSweep = 0.34 * flx;
        tgtPecSweep = -0.06; tgtPecPitch = 0.10; tgtPitch = 0.08;
      } else if (state.mode === 'circleHunt') {
        tgtFreq = 1.18 * spd; tgtAmp = 0.50 * flx; tgtTurnCurv = -0.58;
        tgtPecSweep = 0.12; tgtPecBank = 0.24; tgtRoll = 0.32;
      } else if (state.mode === 'stealth') {
        tgtFreq = 0.58 * spd; tgtAmp = 0.30 * flx; tgtHeadSweep = 0.11 * flx;
        tgtPecSweep = -0.04; tgtPecPitch = 0.04;
      }
      if (drive) {
        if (drive.freq !== undefined) tgtFreq = drive.freq * spd;
        if (drive.amp !== undefined) tgtAmp = drive.amp * flx;
        if (drive.vertFlex !== undefined) tgtVertFlex = drive.vertFlex;
        if (drive.pecSweep !== undefined) tgtPecSweep = drive.pecSweep;
        if (drive.pecPitch !== undefined) tgtPecPitch = drive.pecPitch;
        if (drive.pitch !== undefined) tgtPitch = drive.pitch;
        if (drive.roll !== undefined) tgtRoll = drive.roll;
        if (drive.heaveY !== undefined) tgtHeaveY = drive.heaveY;
      }
    }

    // Weighty, smooth biomechanical damping (zero snappy snaps!)
    const ease = Math.min(1, dt * 4.2);
    const turnEase = Math.min(1, dt * 3.6);
    state.curFreq      += (tgtFreq      - state.curFreq)      * ease;
    state.curAmp       += (tgtAmp       - state.curAmp)       * ease;
    state.curHeadSweep += (tgtHeadSweep - state.curHeadSweep) * ease;
    state.curTurnCurv  += (tgtTurnCurv  - state.curTurnCurv)  * turnEase;
    state.curVertFlex  += (tgtVertFlex  - state.curVertFlex)  * turnEase;
    state.curPecSweep  += (tgtPecSweep  - state.curPecSweep)  * ease;
    state.curPecPitch  += (tgtPecPitch  - state.curPecPitch)  * ease;
    state.curPecBank   += (tgtPecBank   - state.curPecBank)   * turnEase;
    state.curPitch     += (tgtPitch     - state.curPitch)     * turnEase;
    state.curRoll      += (tgtRoll      - state.curRoll)      * turnEase;
    state.curHeaveY    += (tgtHeaveY    - state.curHeaveY)    * ease;

    state.phase = (state.phase + dt * state.curFreq) % 1.0;
    state.tailBeatHz = state.curFreq;
    state.swimSpeed = drive && drive.speed !== undefined
      ? drive.speed
      : Math.max(0.8, 7.2 * state.curAmp * state.curFreq);

    swimRoot.position.y = state.curHeaveY;
    swimRoot.rotation.set(state.curPitch, 0, state.curRoll);

    deformAllMeshes();
  }

  setHeadlightMode('patrol');
  update(0.001);

  return {
    root,
    swimRoot,
    pecLGroup,
    pecRGroup,
    tailTipMarker,
    pecTipL,
    pecTipR,
    headNoseMarker,
    headlightGroup,
    state,
    update,
    setHeadlightMode,
    setHeadlightsEnabled,
  };
}
