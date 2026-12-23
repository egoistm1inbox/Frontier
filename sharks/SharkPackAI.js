import * as THREE from 'three';
import { buildSharkBotRig } from './SharkRigAndSwim.js';
import { SEABED_Y, SURFACE_Y, CORRIDOR_HALF_W } from './SharkReefMaze.js';

function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

const SAFE_X_MAX = CORRIDOR_HALF_W - 8.5; // Keep formation goals well clear of canyon walls!

// 9-SHARK COORDINATED HAMMERHEAD WOLFPACK ROSTER (ALL FASTER THAN VEHICLES!)
const PACK_ROSTER = [
  { id: 0, callsign: 'ALPHA-1',   role: 'CHASER',        scale: 1.05, spot: true,  cruisingY: SEABED_Y + 2.2, phase: 0.00 },
  { id: 1, callsign: 'FLANK-L',   role: 'FLANKER_L',     scale: 0.94, spot: false, cruisingY: SEABED_Y + 2.5, phase: 0.12 },
  { id: 2, callsign: 'FLANK-R',   role: 'FLANKER_R',     scale: 0.94, spot: false, cruisingY: SEABED_Y + 2.7, phase: 0.24 },
  { id: 3, callsign: 'AMBUSH-L',  role: 'AMBUSHER_L',    scale: 1.00, spot: true,  cruisingY: SEABED_Y + 2.3, phase: 0.36 },
  { id: 4, callsign: 'AMBUSH-R',  role: 'AMBUSHER_R',    scale: 1.00, spot: false, cruisingY: SEABED_Y + 2.5, phase: 0.48 },
  { id: 5, callsign: 'SKY-DIVE1', role: 'DIVE_1ST',      scale: 0.96, spot: false, cruisingY: SEABED_Y + 11.4, phase: 0.60 },
  { id: 6, callsign: 'SKY-DIVE2', role: 'DIVE_LAST',     scale: 0.92, spot: false, cruisingY: SEABED_Y + 11.8, phase: 0.72 },
  { id: 7, callsign: 'ONCOME-1',  role: 'ONCOMING_1ST',  scale: 1.02, spot: true,  cruisingY: SEABED_Y + 2.1, phase: 0.84 },
  { id: 8, callsign: 'ONCOME-L',  role: 'ONCOMING_LAST', scale: 0.98, spot: false, cruisingY: SEABED_Y + 2.2, phase: 0.93 },
];

/**
 * Coordinates the 9-Shark Hammerhead Wolfpack:
 *  - ALL sharks are significantly faster than the vehicles (11-19 m/s vs ~7.4 m/s rovers!)
 *  - True forward predictive tangential obstacle avoidance -> ZERO self-inflicted wall/boulder hits!
 *    (Only if a vehicle dodges a committed high-speed ram lunge can overshoot graze a rock/wall!)
 *  - 2 Oncoming Traffic Interceptors spawn ahead and blast straight back at 1st Place & Last Place!
 *  - 2 Overhead Dive-Bombers cruise high above and dive steep from above onto rover roofs!
 *  - 1 Chaser + 2 Side Flankers + 2 Boulder Ambushers herd and trap vehicles at giant boulder choke-gates!
 *  - Strict 3-pass 3D shark-to-shark anti-collision -> ZERO shark-to-shark bumping!
 */
export function createSharkWolfpack(sharkMaterials, reefMaze, convoy, onRockBonkVfx = null) {
  const root = new THREE.Group();
  root.name = 'HammerheadWolfpack';

  const sharks = PACK_ROSTER.map((spec) => {
    const rig = buildSharkBotRig(sharkMaterials, {
      scale: spec.scale,
      enableSpotLight: spec.spot,
      phaseOffset: spec.phase,
    });
    root.add(rig.root);

    return {
      ...spec,
      rig,
      pos: new THREE.Vector3(0, spec.cruisingY, 0),
      heading: 0,
      pitch: 0,
      speed: 11.5,
      yawRate: 0,
      stateTag: 'HERDING',
      ramCooldown: 1.4 + spec.id * 0.5,
      deflectTimer: 0,
      deflectSide: 1,
      extraRoll: 0,
      // Ram commitment window: if target vehicle dodges during this brief window, shark's momentum can carry it into a rock!
      ramCommitTimer: 0,
      commitDirX: 0,
      commitDirZ: 1,
      // Overhead Dive-Bomb state ('LOITER_HIGH' | 'DIVING' | 'PULL_UP')
      diveState: 'LOITER_HIGH',
      diveTimer: 0,
      // Oncoming Traffic state ('CHARGE_IN' | 'PASS_BY')
      oncomingState: 'CHARGE_IN',
      // Boulder Ambush state ('SEEK_HIDE' | 'HIDING' | 'SPRINGING')
      assignedAmbushSeg: -999,
      ambushState: 'SEEK_HIDE',
      hlMode: 'patrol',
    };
  });

  const stats = {
    trapPhase: 'HERDING INTO CHOKE',
    totalRams: 0,
    overheadRams: 0,
    oncomingRams: 0,
    minSharkPairDist: 99.0,
    sharkOverlapCount: 0,
    selfWallHits: 0,
    dodgeOvershootHits: 0,
    activeAmbushSeg: -1,
    maxSharkSpeed: 0,
  };

  function getFirstVehicle() {
    let best = convoy.vehicles[0];
    for (const v of convoy.vehicles) if (v.pos.z > best.pos.z) best = v;
    return best;
  }

  function getLastVehicle() {
    let last = convoy.vehicles[0];
    for (const v of convoy.vehicles) if (v.pos.z < last.pos.z) last = v;
    return last;
  }

  function respawnOncomingAhead(s, targetZOffset) {
    const first = getFirstVehicle();
    const spawnZ = first.pos.z + targetZOffset;
    const laneX = clamp(reefMaze.getMazeCenterlineX(spawnZ) + (s.role === 'ONCOMING_1ST' ? 0.5 : -1.5), -SAFE_X_MAX, SAFE_X_MAX);
    s.pos.set(laneX, SEABED_Y + 2.15 + (s.role === 'ONCOMING_LAST' ? 0.45 : 0), spawnZ);
    reefMaze.enforceBoulderClearance(s.pos, 3.2);
    s.heading = Math.PI; // Straight oncoming traffic (-Z)!
    s.speed = 15.5;
    s.pitch = 0;
    s.yawRate = 0;
    s.deflectTimer = 0;
    s.ramCommitTimer = 0;
    s.ramCooldown = 0.2;
    s.oncomingState = 'CHARGE_IN';
    s.stateTag = s.role === 'ONCOMING_1ST' ? 'ONCOMING -> 1ST!' : 'ONCOMING -> LAST!';
  }

  function placeInitialFormation() {
    const lead = getFirstVehicle();
    const last = getLastVehicle();
    const az = reefMaze.getActiveAmbushZone(lead.pos.z + 20.0);

    sharks.forEach((s) => {
      s.kickX = s.kickZ = s.kickY = s.shock = 0;
      s.ramCooldown = 1.2 + s.id * 0.45;
      s.deflectTimer = 0;
      s.ramCommitTimer = 0;
      s.extraRoll = 0;
      s.yawRate = 0;
      s.pitch = 0;
      s.diveState = 'LOITER_HIGH';
      s.diveTimer = 1.8 + (s.id % 2) * 1.4;
      s.assignedAmbushSeg = az ? az.segIdx : -999;

      if (s.role === 'CHASER') {
        s.pos.set(clamp(lead.pos.x, -SAFE_X_MAX, SAFE_X_MAX), SEABED_Y + 2.2, lead.pos.z - 13.0);
        s.heading = 0; s.speed = 11.5; s.stateTag = 'CHASER PRESSING';
      } else if (s.role === 'FLANKER_L') {
        s.pos.set(clamp(lead.pos.x - 9.0, -SAFE_X_MAX, SAFE_X_MAX), SEABED_Y + 2.5, lead.pos.z + 2.0);
        s.heading = 0.08; s.speed = 11.2; s.stateTag = 'HERDING PORT';
      } else if (s.role === 'FLANKER_R') {
        s.pos.set(clamp(lead.pos.x + 9.0, -SAFE_X_MAX, SAFE_X_MAX), SEABED_Y + 2.7, lead.pos.z + 3.0);
        s.heading = -0.08; s.speed = 11.2; s.stateTag = 'HERDING STBD';
      } else if (s.role === 'AMBUSHER_L' && az) {
        s.pos.set(az.hideLeft.x, az.hideLeft.y, az.hideLeft.z);
        s.heading = Math.atan2(az.gateX - az.hideLeft.x, az.gateZ - az.hideLeft.z);
        s.speed = 3.2; s.ambushState = 'HIDING'; s.stateTag = 'AMBUSH HIDING';
      } else if (s.role === 'AMBUSHER_R' && az) {
        s.pos.set(az.hideRight.x, az.hideRight.y, az.hideRight.z);
        s.heading = Math.atan2(az.gateX - az.hideRight.x, az.gateZ - az.hideRight.z);
        s.speed = 3.2; s.ambushState = 'HIDING'; s.stateTag = 'AMBUSH HIDING';
      } else if (s.role === 'DIVE_1ST') {
        s.pos.set(lead.pos.x + 2.5, SEABED_Y + 9.4, lead.pos.z - 6.0);
        s.heading = 0; s.speed = 11.5; s.stateTag = 'OVERHEAD STALK 1ST';
      } else if (s.role === 'DIVE_LAST') {
        s.pos.set(last.pos.x - 2.5, SEABED_Y + 9.8, last.pos.z - 4.0);
        s.heading = 0; s.speed = 11.5; s.stateTag = 'OVERHEAD STALK LAST';
      } else if (s.role === 'ONCOMING_1ST') {
        respawnOncomingAhead(s, 68.0);
      } else if (s.role === 'ONCOMING_LAST') {
        respawnOncomingAhead(s, 96.0);
      }

      reefMaze.enforceBoulderClearance(s.pos, 3.0);
      s.rig.root.position.copy(s.pos);
      s.rig.root.rotation.set(0, s.heading, 0);
    });
  }

  const _predAvoid = { x: 0, z: 0, urgency: 0 };
  const _sep = new THREE.Vector3();
  const _hitPt = new THREE.Vector3();

  // Opposing impulse is stored in world axes so it doesn't rotate with the peel-away.
  function recoil(s, nx, nz, power, dive) {
    s.shock = 1;
    s.speed *= dive ? .58 : .38;
    s.kickX = -nx * power * .68;
    s.kickZ = -nz * power * .68;
    s.kickY = dive ? 6 : 2.6;
    s.pitch = dive ? -.39 : -.14;
  }

  function update(dt, speedMult = 1.0) {
    const firstV = getFirstVehicle();
    const lastV = getLastVehicle();
    const az = reefMaze.getActiveAmbushZone(firstV.pos.z + 6.0);

    let anySpringing = false;
    let anyHiding = false;
    let anyDiving = false;
    let anyOncomingClose = false;
    let frameMaxSpd = 0;

    if (az) {
      stats.activeAmbushSeg = az.segIdx;
      const distToGate = az.gateZ - firstV.pos.z;
      if (distToGate < 20.0 && distToGate > -6.0) az.triggered = true;
    }

    for (let i = 0; i < sharks.length; i++) {
      const s = sharks[i];
      if (s.ramCooldown > 0) s.ramCooldown = Math.max(0, s.ramCooldown - dt);
      if (s.ramCommitTimer > 0) s.ramCommitTimer = Math.max(0, s.ramCommitTimer - dt);

      let goalX = firstV.pos.x;
      let goalY = s.cruisingY;
      let goalZ = firstV.pos.z;
      let desiredSpeed = 12.2 * speedMult; // Faster than vehicles (~7.4 m/s)!
      let wantRam = false;
      let isOverheadRam = false;
      let ramTargetV = firstV;
      let ramStrength = 9.0;
      let headSweep = 0.08;
      let hlMode = 'patrol';
      let maxTurnRate = 2.45;
      let allowDodgeOvershoot = false;

      // ---------------------------------------------------------------------
      // 1. POST-IMPACT DEFLECTION CARVE (OR PULL-UP AFTER OVERHEAD DIVE!)
      // ---------------------------------------------------------------------
      if (s.deflectTimer > 0) {
        s.deflectTimer = Math.max(0, s.deflectTimer - dt);
        if (s.diveState === 'PULL_UP') {
          // Sweeping high climb back into the upper sunlit water after diving on a roof!
          goalX = clamp(s.pos.x + Math.sin(s.heading) * 14.0, -SAFE_X_MAX, SAFE_X_MAX);
          goalZ = s.pos.z + Math.cos(s.heading) * 16.0;
          goalY = SEABED_Y + 9.8;
          desiredSpeed = 14.5 * speedMult;
          s.stateTag = 'CLIMBING HIGH';
          if (s.deflectTimer <= 0.05) s.diveState = 'LOITER_HIGH';
        } else {
          const peelHeading = wrapAngle(s.heading + s.deflectSide * 0.9);
          goalX = clamp(s.pos.x + Math.sin(peelHeading) * 14.0, -SAFE_X_MAX, SAFE_X_MAX);
          goalZ = s.pos.z + Math.cos(peelHeading) * 14.0;
          goalY = SEABED_Y + 3.8 + (s.id % 3) * 0.6;
          desiredSpeed = 13.0 * speedMult;
          s.extraRoll = -s.deflectSide * 0.36 * (s.deflectTimer / 1.25);
          s.stateTag = 'GLANCE CARVE';
        }
        hlMode = 'patrol';
      } else {
        s.extraRoll *= Math.max(0, 1 - dt * 4.5);

        // -------------------------------------------------------------------
        // 2. ROLE-SPECIFIC FAST COORDINATED WOLFPACK TACTICS!
        // -------------------------------------------------------------------
        if (s.role === 'ONCOMING_1ST' || s.role === 'ONCOMING_LAST') {
          // ONCOMING TRAFFIC INTERCEPTOR! Spawns far ahead & races straight back at 1st or Last place!
          const tgtV = (s.role === 'ONCOMING_1ST') ? firstV : lastV;
          ramTargetV = tgtV;
          const dz = s.pos.z - tgtV.pos.z; // > 0 means still ahead of target vehicle!

          if (dz < -24.0) {
            // Cleanly passed behind target -> respawn far ahead down the reef maze for another oncoming pass!
            respawnOncomingAhead(s, (s.role === 'ONCOMING_1ST') ? 76.0 : 94.0);
          }

          if (dz > -3.5) {
            // Racing straight oncoming (-Z) into target vehicle's lane!
            wantRam = (s.ramCooldown <= 0);
            const closingT = clamp(dz / Math.max(12.0, s.speed + tgtV.speed), 0.0, 0.85);
            const predX = tgtV.pos.x + tgtV.vel.x * closingT * 0.7;
            const predZ = tgtV.pos.z + tgtV.vel.z * closingT * 0.6;

            // If we're ONCOMING_LAST and still ahead of Lead/Mid vehicles, subtly lane-shift around them to hit LAST place!
            let laneX = clamp(predX, -SAFE_X_MAX, SAFE_X_MAX);
            if (s.role === 'ONCOMING_LAST' && dz > 16.0) {
              if (Math.abs(s.pos.x - firstV.pos.x) < 5.5 && s.pos.z > firstV.pos.z - 2.0) {
                laneX = clamp(firstV.pos.x + (firstV.pos.x > 0 ? -7.0 : +7.0), -SAFE_X_MAX, SAFE_X_MAX);
              }
            }

            goalX = laneX;
            goalZ = predZ - 2.5; // Drive straight through intercept point!
            goalY = SEABED_Y + 1.85;
            desiredSpeed = 17.6 * speedMult; // Blazing fast oncoming traffic!
            ramStrength = 11.2;
            maxTurnRate = 2.65;
            hlMode = 'attack';
            if (dz < 36.0) anyOncomingClose = true;
            s.stateTag = (s.role === 'ONCOMING_1ST') ? 'ONCOMING -> 1ST!' : 'ONCOMING -> LAST!';

            // In the final 10m of a high-speed charge, commit to the ram lunge so if the rover dodges sharply,
            // momentum can carry the shark into a dramatic rock/wall graze!
            if (dz > 2.0 && dz < 11.0 && Math.abs(s.pos.x - tgtV.pos.x) < 4.0) {
              s.ramCommitTimer = 0.55;
              allowDodgeOvershoot = true;
            }
          } else {
            // Passed the target (missed/dodged) -> swim smoothly down-corridor to recycle ahead!
            goalX = clamp(reefMaze.getMazeCenterlineX(s.pos.z - 12.0), -SAFE_X_MAX, SAFE_X_MAX);
            goalZ = s.pos.z - 26.0;
            goalY = SEABED_Y + 4.8;
            desiredSpeed = 15.0 * speedMult;
            hlMode = 'patrol';
            s.stateTag = 'LOOPING AHEAD';
          }
        } else if (s.role === 'DIVE_1ST' || s.role === 'DIVE_LAST') {
          // OVERHEAD DIVE-BOMBER SHARK! Cruises high in the sunlit water & dives steep from ABOVE onto vehicle roof!
          const tgtV = (s.role === 'DIVE_1ST') ? firstV : lastV;
          ramTargetV = tgtV;

          if (s.diveState === 'LOITER_HIGH') {
            s.diveTimer -= dt;
            // Track directly above & slightly behind the target vehicle, silhouetted high against the god-rays!
            const swoopX = Math.sin(s.rig.state.time * 1.1 + s.id) * 4.5;
            goalX = clamp(tgtV.pos.x + swoopX, -SAFE_X_MAX, SAFE_X_MAX);
            goalZ = tgtV.pos.z - 5.5;
            goalY = SEABED_Y + 11.4 + (s.id % 2) * 0.6;
            // Faster than vehicle so it ALWAYS catches up easily overhead!
            desiredSpeed = clamp(tgtV.speed + (goalZ - s.pos.z) * 0.9 + 3.8, 10.5, 17.8) * speedMult;
            hlMode = 'patrol';
            s.stateTag = (s.role === 'DIVE_1ST') ? 'ABOVE 1ST (LOCK)' : 'ABOVE LAST (LOCK)';

            const horizD = Math.hypot(tgtV.pos.x - s.pos.x, tgtV.pos.z - s.pos.z);
            if (s.diveTimer <= 0 && s.ramCooldown <= 0 && horizD < 17.5 && s.pos.y > SEABED_Y + 8.0) {
              s.diveState = 'DIVING';
            }
          } else if (s.diveState === 'DIVING') {
            // STEEP DEATH-FROM-ABOVE DIVE ATTACK ONTO VEHICLE ROOF!
            anyDiving = true;
            wantRam = true;
            isOverheadRam = true;
            const predZ = tgtV.pos.z + tgtV.vel.z * 0.35;
            goalX = clamp(tgtV.pos.x, -SAFE_X_MAX, SAFE_X_MAX);
            goalZ = predZ;
            goalY = SEABED_Y + 2.05; // Dive right onto roof height!
            desiredSpeed = Math.max(tgtV.speed + 9.5, 17.8) * speedMult;
            ramStrength = 10.8;
            maxTurnRate = 2.85;
            hlMode = 'attack';
            s.stateTag = 'DIVE ATTACK!';

            if (s.pos.y < SEABED_Y + 2.6 && Math.hypot(tgtV.pos.x - s.pos.x, tgtV.pos.z - s.pos.z) > 7.5) {
              s.diveState = 'PULL_UP';
              s.deflectTimer = 1.3;
              s.diveTimer = 2.6;
            }
          }
        } else if (s.role === 'CHASER') {
          // Fast Alpha Chaser directly behind 1st place (always faster than the rover!)
          ramTargetV = firstV;
          const distV = Math.hypot(firstV.pos.x - s.pos.x, firstV.pos.z - s.pos.z);
          if (s.ramCooldown <= 0 && distV < 20.0 && (!az || (az.gateZ - firstV.pos.z) > 9.0)) {
            wantRam = true;
            const sideBias = (firstV.pos.x >= (az ? az.gateX : 0)) ? +1.1 : -1.1;
            goalX = clamp(firstV.pos.x + sideBias, -SAFE_X_MAX, SAFE_X_MAX);
            goalZ = firstV.pos.z + 0.5;
            goalY = SEABED_Y + 1.80;
            desiredSpeed = Math.max(firstV.speed + 8.5, 16.5) * speedMult;
            ramStrength = 9.4;
            hlMode = 'attack';
            s.stateTag = 'CHASER RAM!';
            if (distV < 9.5) { s.ramCommitTimer = 0.45; allowDodgeOvershoot = true; }
          } else {
            const gateX = az ? az.gateX : 0;
            const herdPush = clamp((firstV.pos.x - gateX) * 0.35, -2.5, 2.5);
            goalX = clamp(firstV.pos.x + herdPush, -SAFE_X_MAX, SAFE_X_MAX);
            goalZ = firstV.pos.z - 9.5;
            goalY = SEABED_Y + 2.15;
            desiredSpeed = clamp(firstV.speed + (goalZ - s.pos.z) * 0.85 + 2.5, 9.5, 16.5) * speedMult;
            hlMode = 'patrol';
            s.stateTag = 'CHASER PRESSING';
          }
        } else if (s.role === 'FLANKER_L' || s.role === 'FLANKER_R') {
          // Fast Side Herders: clamp strictly inside canyon corridor so they NEVER touch walls on their own!
          ramTargetV = firstV;
          const side = (s.role === 'FLANKER_L') ? -1 : +1;
          const gateX = az ? az.gateX : 0;
          const driftTowardMe = (firstV.pos.x - gateX) * side;

          if (s.ramCooldown <= 0 && driftTowardMe > 1.0 && Math.abs(firstV.pos.z - s.pos.z) < 16.0) {
            wantRam = true;
            goalX = clamp(firstV.pos.x + side * 0.7, -SAFE_X_MAX, SAFE_X_MAX);
            goalZ = firstV.pos.z + firstV.vel.z * 0.35;
            goalY = SEABED_Y + 1.85;
            desiredSpeed = Math.max(firstV.speed + 8.2, 16.2) * speedMult;
            ramStrength = 9.6;
            hlMode = 'attack';
            s.stateTag = side < 0 ? 'HERD BUMP (L)!' : 'HERD BUMP (R)!';
            if (Math.hypot(firstV.pos.x - s.pos.x, firstV.pos.z - s.pos.z) < 9.0) {
              s.ramCommitTimer = 0.45; allowDodgeOvershoot = true;
            }
          } else {
            const distToGate = az ? Math.max(0, az.gateZ - firstV.pos.z) : 30;
            const pinch = clamp(distToGate / 32.0, 0.55, 1.0);
            goalX = clamp(firstV.pos.x + side * (7.8 * pinch + 2.4), -SAFE_X_MAX, SAFE_X_MAX);
            goalZ = firstV.pos.z + 3.5 + side * 1.2;
            goalY = SEABED_Y + 2.55 + (side > 0 ? 0.35 : 0.0);
            desiredSpeed = clamp(firstV.speed + (goalZ - s.pos.z) * 0.8 + 2.2, 9.5, 16.2) * speedMult;
            hlMode = 'patrol';
            s.stateTag = side < 0 ? 'HERDING PORT' : 'HERDING STBD';
          }
        } else if (s.role === 'AMBUSHER_L' || s.role === 'AMBUSHER_R') {
          // GIANT BOULDER AMBUSH CLOSERS!
          ramTargetV = firstV;
          const isLeft = (s.role === 'AMBUSHER_L');
          const targetAz = (az && (!az.cleared) && (az.gateZ - firstV.pos.z > -8.0))
            ? az
            : reefMaze.getActiveAmbushZone(firstV.pos.z + 24.0);

          if (targetAz) {
            if (s.assignedAmbushSeg !== targetAz.segIdx) {
              s.assignedAmbushSeg = targetAz.segIdx;
              s.ambushState = 'SEEK_HIDE';
            }
            const hide = isLeft ? targetAz.hideLeft : targetAz.hideRight;
            const distToHide = Math.hypot(hide.x - s.pos.x, hide.z - s.pos.z);

            if (s.ambushState === 'SEEK_HIDE') {
              goalX = clamp(hide.x, -SAFE_X_MAX, SAFE_X_MAX);
              goalY = hide.y + (isLeft ? 0 : 0.45);
              goalZ = hide.z;
              desiredSpeed = 18.8 * speedMult; // Blazing fast reposition ahead behind the next giant boulder!
              hlMode = 'stealth';
              s.stateTag = 'MOVING TO ROCK';
              if (distToHide < 6.0) s.ambushState = 'HIDING';
              if (targetAz.triggered && (targetAz.gateZ - firstV.pos.z) < 15.0 && distToHide < 14.0) {
                s.ambushState = 'SPRINGING';
              }
            } else if (s.ambushState === 'HIDING') {
              anyHiding = true;
              const hoverAng = s.rig.state.time * 0.85 + (isLeft ? 0 : Math.PI);
              goalX = clamp(hide.x + Math.cos(hoverAng) * 1.2, -SAFE_X_MAX, SAFE_X_MAX);
              goalZ = hide.z + Math.sin(hoverAng) * 1.2;
              goalY = hide.y + (isLeft ? 0 : 0.45);
              desiredSpeed = 2.8 * speedMult;
              headSweep = 0.24;
              hlMode = 'stealth';
              s.stateTag = 'AMBUSH HIDING';
              if (targetAz.triggered) s.ambushState = 'SPRINGING';
            } else if (s.ambushState === 'SPRINGING') {
              anySpringing = true;
              wantRam = (s.ramCooldown <= 0);
              const leadPredZ = firstV.pos.z + firstV.vel.z * 0.40;
              goalX = clamp(firstV.pos.x + (isLeft ? -0.5 : +0.5), -SAFE_X_MAX, SAFE_X_MAX);
              goalZ = leadPredZ;
              goalY = SEABED_Y + 1.85;
              desiredSpeed = 17.5 * speedMult; // Explosive ambush sprint from behind rock!
              ramStrength = 11.0;
              maxTurnRate = 2.75;
              hlMode = 'attack';
              s.stateTag = 'AMBUSH STRIKE!';
              if (Math.hypot(firstV.pos.x - s.pos.x, firstV.pos.z - s.pos.z) < 10.0) {
                s.ramCommitTimer = 0.5; allowDodgeOvershoot = true;
              }
              if (firstV.pos.z > targetAz.gateZ + 9.0) {
                targetAz.cleared = true;
                s.ambushState = 'SEEK_HIDE';
              }
            }
          }
        }
      }

      // ---------------------------------------------------------------------
      // 3. 13-RAY CLEAR-GAP BOULDER & WALL AVOIDANCE + 3D SHARK SEPARATION!
      //    (Sharks NEVER hit walls on their own! Only if dodging a committed lunge!)
      // ---------------------------------------------------------------------
      let steerX = goalX - s.pos.x;
      let steerZ = goalZ - s.pos.z;
      const goalDist = Math.max(0.001, Math.hypot(steerX, steerZ));
      steerX /= goalDist;
      steerZ /= goalDist;

      // Predictive 3D Shark-to-Shark Separation (ZERO Shark-Shark Bumping!)
      _sep.set(0, 0, 0);
      for (let j = 0; j < sharks.length; j++) {
        if (i === j) continue;
        const o = sharks[j];
        const dx = s.pos.x - o.pos.x;
        const dy = s.pos.y - o.pos.y;
        const dz = s.pos.z - o.pos.z;
        const dist = Math.sqrt(dx * dx + dy * dy * 2.0 + dz * dz);
        const detectR = 11.5;
        if (dist < detectR && dist > 1e-4) {
          const w = Math.pow((detectR - dist) / detectR, 1.8) * 3.8;
          _sep.x += (dx / dist) * w;
          _sep.z += (dz / dist) * w;
          const ySign = (dy !== 0) ? Math.sign(dy) : ((i > j) ? 1 : -1);
          _sep.y += ySign * w * 0.6;
        }
      }
      steerX += _sep.x;
      steerZ += _sep.z;

      // Run 13-Ray Clear-Gap Obstacle Solver around desiredHeading!
      // Skipped ONLY during the brief committed ram lunge so a last-second vehicle dodge can cause a rock graze!
      let desiredHeading = Math.atan2(steerX, steerZ);
      let obstacleBlocked = false;
      const bypassForDodgeLunge = (allowDodgeOvershoot && s.ramCommitTimer > 0.25);
      if (!bypassForDodgeLunge) {
        const clearRes = reefMaze.computeClearHeading(s.pos, desiredHeading, s.speed, 2.55);
        desiredHeading = clearRes.heading;
        obstacleBlocked = clearRes.blocked;
        if (obstacleBlocked) {
          maxTurnRate = Math.max(maxTurnRate, 3.8); // Crisp agile predatory carve around rocks!
        }
      }

      // Smooth biomechanical turning & acceleration
      const dYaw = wrapAngle(desiredHeading - s.heading);
      const tgtYawRate = clamp(dYaw * (obstacleBlocked ? 4.4 : 2.8), -maxTurnRate, maxTurnRate);
      s.yawRate += (tgtYawRate - s.yawRate) * Math.min(1, dt * (obstacleBlocked ? 10.5 : 5.6));
      s.heading = wrapAngle(s.heading + s.yawRate * dt);

      // Check if CURRENT heading is still swinging past a close boulder; slow smoothly during sharp avoidance turn!
      const turnSlow = obstacleBlocked
        ? (1.0 - Math.min(0.58, Math.abs(dYaw) * 0.48))
        : (1.0 - Math.min(0.24, Math.abs(s.yawRate) * 0.09));
      const adjSpeed = Math.max(2.6, desiredSpeed * turnSlow);
      s.speed += (adjSpeed - s.speed) * Math.min(1, dt * 5.0);
      if (s.speed > frameMaxSpd) frameMaxSpd = s.speed;

      // Smooth vertical altitude control (steep dive speed when dive-bombing from above!)
      const clampedGoalY = clamp(goalY + _sep.y * 0.65, SEABED_Y + 1.55, SURFACE_Y - 1.2);
      const dyErr = clampedGoalY - s.pos.y;
      const maxVy = (s.diveState === 'DIVING' || s.diveState === 'PULL_UP') ? 11.5 : 5.2;
      const vy = clamp(dyErr * (s.diveState === 'DIVING' ? 3.4 : 2.2), -maxVy, maxVy);
      const tgtPitch = clamp(-Math.atan2(vy, Math.max(2.5, s.speed)), -0.74, 0.74);
      s.pitch += (tgtPitch - s.pitch) * Math.min(1, dt * 5.2);

      // Advance world position — with gentle hydrodynamic cushion deflection off close rock faces
      // (skipped ONLY during committed dodge-overshoot lunge so dodged sharks CAN bonk rocks!)
      let stepVx = Math.sin(s.heading) * s.speed;
      let stepVz = Math.cos(s.heading) * s.speed;
      if (!bypassForDodgeLunge) {
        reefMaze.computeBoulderAvoidance(s.pos, 2.85, 2.2, _predAvoid);
        stepVx += _predAvoid.x * 0.45;
        stepVz += _predAvoid.z * 0.45;
      }
      stepVx += s.kickX;
      stepVz += s.kickZ;
      const decay = Math.exp(-dt * 6);
      s.kickX *= decay; s.kickZ *= decay; s.kickY *= decay; s.shock *= decay;
      s.pos.x += stepVx * dt;
      s.pos.z += stepVz * dt;
      s.pos.y = clamp(s.pos.y + (vy + s.kickY) * dt, SEABED_Y + 1.45, SURFACE_Y - 1.0);

      // Check rock/wall boundary clearance!
      const hitRock = reefMaze.enforceBoulderClearance(s.pos, 2.45);
      if (hitRock) {
        if (s.ramCommitTimer > 0) {
          // Vehicle dodged our committed ram lunge -> natural glancing rock bonk & bounce-back recovery!
          stats.dodgeOvershootHits++;
          s.deflectTimer = 1.1;
          s.deflectSide = (s.pos.x > 0) ? -1 : +1;
          s.ramCommitTimer = 0;
          s.speed *= 0.65;
          if (onRockBonkVfx) onRockBonkVfx(s.pos);
        } else {
          stats.selfWallHits++;
          s.speed = Math.max(4.0, s.speed * 0.85);
        }
      }

      // ---------------------------------------------------------------------
      // 4. NATURAL GLANCING RAM / BUMP & OVERHEAD ROOF-SLAM DETECTION!
      // ---------------------------------------------------------------------
      const noseX = s.pos.x + Math.sin(s.heading) * (3.15 * s.scale);
      const noseZ = s.pos.z + Math.cos(s.heading) * (3.15 * s.scale);

      for (let vi = 0; vi < convoy.vehicles.length; vi++) {
        const v = convoy.vehicles[vi];

        // Case A: OVERHEAD DIVE-BOMB ROOF SLAM! (Shark diving steep onto top of rover!)
        if (isOverheadRam && s.diveState === 'DIVING' && s.ramCooldown <= 0) {
          const dHoriz = Math.hypot(s.pos.x - v.pos.x, s.pos.z - v.pos.z);
          const heightAboveFloor = s.pos.y - SEABED_Y;
          if (dHoriz < v.radius + 2.2 && heightAboveFloor < 3.9) {
            _hitPt.set(v.pos.x, SEABED_Y + 1.95, v.pos.z);
            convoy.applyRamImpulse(v, Math.sin(s.heading), Math.cos(s.heading), ramStrength, _hitPt, true);
            stats.totalRams++;
            stats.overheadRams++;
            recoil(s, Math.sin(s.heading), Math.cos(s.heading), ramStrength, true);

            // Pull up gracefully back into the upper sunlit water column!
            s.pos.y = Math.max(s.pos.y, SEABED_Y + 3.15); // Never clip inside roof!
            s.ramCooldown = 4.2 + Math.random() * 1.4;
            s.diveState = 'PULL_UP';
            s.deflectTimer = 1.45;
            s.diveTimer = 3.0 + Math.random() * 1.8;
            continue;
          }
        }

        // Case B: HORIZONTAL / ONCOMING / AMBUSH GLANCING HULL RAM!
        if (s.pos.y >= SEABED_Y + 3.55) continue;

        const dxN = noseX - v.pos.x;
        const dzN = noseZ - v.pos.z;
        const distNose = Math.hypot(dxN, dzN);
        const contactR = v.radius + .44;
        const closing = ((v.vel.x-stepVx)*dxN+(v.vel.z-stepVz)*dzN)/Math.max(.01,distNose);

        if (distNose < contactR && closing > .2 && wantRam && s.ramCooldown <= 0 && s.deflectTimer <= 0) {
          const impDirX = Math.sin(s.heading) * 0.78 + (-dxN / Math.max(0.1, distNose)) * 0.22;
          const impDirZ = Math.cos(s.heading) * 0.78 + (-dzN / Math.max(0.1, distNose)) * 0.22;
          _hitPt.set(
            v.pos.x + (dxN / Math.max(0.1, distNose)) * v.radius,
            SEABED_Y + 1.25,
            v.pos.z + (dzN / Math.max(0.1, distNose)) * v.radius
          );
          const impulse = ramStrength * clamp(.48 + closing / 24, .54, 1.45);
          convoy.applyRamImpulse(v, impDirX, impDirZ, impulse, _hitPt, false);
          recoil(s, impDirX, impDirZ, impulse, false);
          stats.totalRams++;
          if (s.role === 'ONCOMING_1ST' || s.role === 'ONCOMING_LAST') stats.oncomingRams++;

          s.ramCooldown = (s.role === 'ONCOMING_1ST' || s.role === 'ONCOMING_LAST') ? 2.6 : (3.4 + Math.random() * 1.4);
          s.deflectTimer = 1.25;
          s.ramCommitTimer = 0;
          const cross = Math.sin(s.heading) * (v.pos.z - s.pos.z) - Math.cos(s.heading) * (v.pos.x - s.pos.x);
          s.deflectSide = (cross >= 0) ? 1 : -1;
          if (s.ambushState === 'SPRINGING') {
            if (az) az.cleared = true;
            s.ambushState = 'SEEK_HIDE';
          }
        }

        // Hard hull surface clearance (zero clipping into rover chassis!)
        const dxC = s.pos.x - v.pos.x;
        const dzC = s.pos.z - v.pos.z;
        const distC = Math.max(0.01, Math.hypot(dxC, dzC));
        const minCenterR = v.radius + 3.25 * s.scale;
        if (distC < minCenterR) {
          s.pos.x = v.pos.x + (dxC / distC) * minCenterR;
          s.pos.z = v.pos.z + (dzC / distC) * minCenterR;
        }
      }

      if (s.hlMode !== hlMode) {
        s.hlMode = hlMode;
        s.rig.setHeadlightMode(hlMode);
      }
    }

    // -----------------------------------------------------------------------
    // 5. HARD 3-PASS 3D SHARK-TO-SHARK ANTI-BUMPING ENFORCEMENT (ALL 36 PAIRS!)
    // -----------------------------------------------------------------------
    const MIN_SHARK_3D = 4.65;
    for (let pass = 0; pass < 3; pass++) {
      for (let i = 0; i < sharks.length; i++) {
        for (let j = i + 1; j < sharks.length; j++) {
          const a = sharks[i], b = sharks[j];
          const dx = a.pos.x - b.pos.x;
          const dy = a.pos.y - b.pos.y;
          const dz = a.pos.z - b.pos.z;
          const d3 = Math.sqrt(dx * dx + dy * dy + dz * dz);
          if (d3 < MIN_SHARK_3D) {
            const safeD = Math.max(0.01, d3);
            const push = (MIN_SHARK_3D - safeD) * 0.54;
            const nx = dx / safeD;
            const ny = (Math.abs(dy) > 0.05 ? dy / safeD : ((i > j ? 1 : -1) * 0.25));
            const nz = dz / safeD;
            a.pos.x += nx * push;
            a.pos.z += nz * push;
            a.pos.y = clamp(a.pos.y + ny * push * 0.55, SEABED_Y + 1.5, SURFACE_Y - 1.6);
            b.pos.x -= nx * push;
            b.pos.z -= nz * push;
            b.pos.y = clamp(b.pos.y - ny * push * 0.55, SEABED_Y + 1.5, SURFACE_Y - 1.6);
          }
        }
      }
      for (let i = 0; i < sharks.length; i++) {
        const s = sharks[i];
        reefMaze.enforceBoulderClearance(s.pos, 2.45);
        if (s.pos.y < SEABED_Y + 3.55) {
          for (let vi = 0; vi < convoy.vehicles.length; vi++) {
            const v = convoy.vehicles[vi];
            const dx = s.pos.x - v.pos.x, dz = s.pos.z - v.pos.z;
            const d = Math.max(0.01, Math.hypot(dx, dz));
            const minR = v.radius + 3.20 * s.scale;
            if (d < minR) {
              s.pos.x = v.pos.x + (dx / d) * minR;
              s.pos.z = v.pos.z + (dz / d) * minR;
            }
          }
        }
      }
    }

    let minPair = 99.0;
    for (let i = 0; i < sharks.length; i++) {
      for (let j = i + 1; j < sharks.length; j++) {
        const a = sharks[i], b = sharks[j];
        const finalD = Math.hypot(a.pos.x - b.pos.x, a.pos.y - b.pos.y, a.pos.z - b.pos.z);
        if (finalD < minPair) minPair = finalD;
        if (finalD < 3.6) stats.sharkOverlapCount++;
      }
    }
    stats.minSharkPairDist = minPair;
    stats.maxSharkSpeed = frameMaxSpd;
    stats.trapPhase = anyDiving
      ? 'OVERHEAD DIVE-BOMB ATTACK!'
      : (anyOncomingClose
          ? 'ONCOMING TRAFFIC INTERCEPT!'
          : (anySpringing ? 'AMBUSH SPRUNG! CLOSING TRAP' : (anyHiding ? 'FUNNELING INTO BOULDER TRAP' : 'WOLFPACK PURSUIT')));

    // -----------------------------------------------------------------------
    // 6. COMMIT WORLD TRANSFORMS & BIOMECHANICAL TURNING SPINE DEFORMATION!
    // -----------------------------------------------------------------------
    for (let i = 0; i < sharks.length; i++) {
      const s = sharks[i];
      s.rig.root.position.copy(s.pos);
      s.rig.root.rotation.set(0, s.heading, 0);
      s.rig.update(dt, {
        speed: s.speed,
        yawRate: s.yawRate,
        pitchAngle: s.pitch,
        ramBrace: s.hlMode === 'attack',
        extraRoll: s.extraRoll - .42*s.deflectSide*s.shock,
        headSweep: s.ambushState === 'HIDING' ? 0.24 : 0.08,
      });
    }
  }

  function setHeadlightsEnabled(on) {
    for (const s of sharks) {
      s.rig.setHeadlightsEnabled(on);
      if (on) s.rig.setHeadlightMode(s.hlMode);
    }
  }

  function setFlexScale(v) {
    for (const s of sharks) s.rig.state.flexScale = v;
  }

  placeInitialFormation();

  return {
    root,
    sharks,
    stats,
    update,
    reset: placeInitialFormation,
    setHeadlightsEnabled,
    setFlexScale,
  };
}
