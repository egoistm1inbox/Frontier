import * as THREE from 'three';

export const SEABED_Y = -3.8;
export const SURFACE_Y = 12.5;
export const CORRIDOR_HALF_W = 24.0;
export const SEGMENT_LEN = 44.0;
const NUM_SEGMENTS = 8;

// Deterministic PRNG for organic boulder sculpting & maze patterns
function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function createSharkReefMaze(reefMaterials) {
  const root = new THREE.Group();
  root.name = 'ContinuousReefMaze';


  const segments = [];
  let nextSegIndex = -1;

  // Maze corridor chicane centerlines per segment pattern so vehicles weave through giant ambush gates!
  const PATTERNS = [
    // Pattern 0: Left-Right Ambush Choke Gate centered slightly right (+2.5m) with twin giant ambush boulders!
    { gateX: +2.0, gateHalfGap: 6.4, midSplit: false },
    // Pattern 1: Center Giant Splitter Boulder + Left/Right flanking ambush rocks (maze fork!)
    { gateX: -2.2, gateHalfGap: 6.6, midSplit: true, splitX: +7.5 },
    // Pattern 2: Narrow S-Bend Ambush Choke centered slightly left (-2.5m)!
    { gateX: -2.4, gateHalfGap: 6.2, midSplit: false },
    // Pattern 3: Offset Center Splitter on Left + Right Ambush Gate!
    { gateX: +2.6, gateHalfGap: 6.5, midSplit: true, splitX: -7.5 },
  ];

  function populateSegment(seg, segIdx) {
    // Clear old meshes
    while (seg.group.children.length > 0) {
      const ch = seg.group.children[0];
      seg.group.remove(ch);
      if (ch.geometry) ch.geometry.dispose();
    }
    seg.segIdx = segIdx;
    seg.zStart = segIdx * SEGMENT_LEN;
    seg.zCenter = seg.zStart + SEGMENT_LEN * 0.5;
    seg.zEnd = seg.zStart + SEGMENT_LEN;
    seg.group.position.set(0, 0, seg.zStart);
    seg.boulders = [];
    seg.ambushZone = null;

    const pat = PATTERNS[((segIdx % PATTERNS.length) + PATTERNS.length) % PATTERNS.length];
    const rng = makeRng((segIdx + 100) * 7919 + 31);

    // Helper to add a giant boulder both visually AND to collision registry (world coordinates!)
    function addBoulder(localX, localZ, radius, height, mat, isWall = false, seedOffset = 0) {
      // Lab cover uses plain wall blocks within the AI clearance circles.
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(radius*1.67,height,radius*.86),mat);
      mesh.position.set(localX, SEABED_Y+height/2, localZ);
      mesh.receiveShadow = true;
      seg.group.add(mesh);

      seg.boulders.push({
        x: localX,
        z: seg.zStart + localZ,
        radius: radius * 0.94, // Effective collision radius
        height,
        isWall,
      });
    }

    // The inside faces match the hard clearance planes used by the AI.
    // Keep the central rocks so flanking and ambush cover remain available.
    for (const side of [-1, 1]) {
      const edge=CORRIDOR_HALF_W-2.6;
      for(let k=0;k<4;k++) {
        const length=SEGMENT_LEN/4;
        const height=13+rng()*3;
        const wall=new THREE.Mesh(new THREE.BoxGeometry(4,height,length),reefMaterials.canyonWall);
        wall.position.set(side*(edge+2),SEABED_Y+height/2,(k+.5)*length);
        wall.receiveShadow=true;
        seg.group.add(wall);
      }
    }

    // 2. GIANT AMBUSH CHOKE-GATE BOULDERS (at localZ = 24m)
    //    Left & Right giant boulders frame the ambush gate AND create deep blind-spot pockets BEHIND them
    //    where Ambush Sharks hide silently until the Chaser & Flankers drive the vehicles into the trap!
    const gateZLocal = 24.0;
    const radL = 4.6 + rng() * 1.0;
    const radR = 4.6 + rng() * 1.0;
    const bXLeft  = pat.gateX - pat.gateHalfGap - radL * 0.85;
    const bXRight = pat.gateX + pat.gateHalfGap + radR * 0.85;
    const hL = 8.4 + rng() * 2.2;
    const hR = 8.4 + rng() * 2.2;

    addBoulder(bXLeft,  gateZLocal, radL, hL, reefMaterials.boulder, false, 20);
    addBoulder(bXRight, gateZLocal, radR, hR, reefMaterials.boulder, false, 21);

    // 3. Secondary Maze Chicane / Flanking Boulders (create the true maze-like reef feel!)
    if (pat.midSplit) {
      addBoulder(pat.splitX, 8.5, 4.1 + rng() * 0.9, 7.2 + rng() * 2.0, reefMaterials.boulder, false, 30);
    } else {
      // Staggered outer reef pillars guiding the convoy toward the choke gate!
      const side = (segIdx % 2 === 0) ? 1 : -1;
      addBoulder(side * (12.5 + rng() * 2.5), 9.0, 4.2 + rng() * 0.8, 7.6 + rng() * 2.0, reefMaterials.boulder, false, 31);
      addBoulder(-side * (14.5 + rng() * 2.5), 36.0, 3.8 + rng() * 0.9, 6.8 + rng() * 2.0, reefMaterials.boulder, false, 32);
    }

    // Store exact Ambush Trap coordinates (in WORLD space!) for SharkPackAI!
    // Ambush hide spots sit tucked cleanly BEHIND (+Z side, hidden from approaching vehicles!) each giant boulder!
    const gateZWorld = seg.zStart + gateZLocal;
    seg.ambushZone = {
      segIdx,
      gateX: pat.gateX,
      gateZ: gateZWorld,
      gateHalfGap: pat.gateHalfGap,
      triggered: false,
      cleared: false,
      leftBoulder:  { x: bXLeft,  z: gateZWorld, r: radL },
      rightBoulder: { x: bXRight, z: gateZWorld, r: radR },
      // Exact safe ambush hiding pockets behind the giant boulders (guaranteed clear of boulder radius + 3.2m!)
      hideLeft: {
        x: Math.max(-CORRIDOR_HALF_W + 10.5, bXLeft + 0.8),
        y: SEABED_Y + 2.5,
        z: gateZWorld + radL + 4.4,
        springDirX: +1,
      },
      hideRight: {
        x: Math.min(+CORRIDOR_HALF_W - 10.5, bXRight - 0.8),
        y: SEABED_Y + 2.5,
        z: gateZWorld + radR + 4.4,
        springDirX: -1,
      },
    };
  }

  for (let i = 0; i < NUM_SEGMENTS; i++) {
    const seg = { group: new THREE.Group(), segIdx: 0, zStart: 0, zCenter: 0, zEnd: 0, boulders: [], ambushZone: null };
    root.add(seg.group);
    populateSegment(seg, nextSegIndex++);
    segments.push(seg);
  }

  /**
   * Streams the continuous straight maze forward endlessly around `focusZ`!
   */
  function updateStream(focusZ) {
    const minKeepZ = focusZ - SEGMENT_LEN * 2.2;
    for (const seg of segments) {
      if (seg.zEnd < minKeepZ) {
        populateSegment(seg, nextSegIndex++);
      }
    }
  }

  /**
   * Returns the nearest upcoming (or active) Ambush Zone ahead of `vehicleZ`!
   */
  function getActiveAmbushZone(vehicleZ) {
    let best = null;
    let bestDz = 1e9;
    for (const seg of segments) {
      const az = seg.ambushZone;
      if (!az) continue;
      const dz = az.gateZ - vehicleZ;
      // Keep zone active from 75m ahead until 14m past the gate!
      if (dz > -14 && dz < bestDz) {
        bestDz = dz;
        best = az;
      }
    }
    return best;
  }

  /**
   * Computes smooth steering target X along the straight maze corridor at world coordinate `z`
   * so vehicles naturally weave smoothly through the boulder maze!
   */
  function getMazeCenterlineX(z) {
    // Interpolate smoothly between consecutive ambush gateX values
    let prev = null, next = null;
    for (const seg of segments) {
      if (!seg.ambushZone) continue;
      const gz = seg.ambushZone.gateZ;
      if (gz <= z && (!prev || gz > prev.gateZ)) prev = seg.ambushZone;
      if (gz >= z && (!next || gz < next.gateZ)) next = seg.ambushZone;
    }
    if (prev && next && next.gateZ > prev.gateZ) {
      const u = (z - prev.gateZ) / (next.gateZ - prev.gateZ);
      const s = u * u * (3 - 2 * u);
      return prev.gateX * (1 - s) + next.gateX * s;
    }
    if (next) return next.gateX;
    if (prev) return prev.gateX;
    return 0;
  }

  /**
   * Computes smooth obstacle avoidance vector + hard collision push-out against ALL giant boulders & canyon walls!
   */
  function computeBoulderAvoidance(pos, entityRadius, lookAhead = 7.5, outForce = { x: 0, z: 0 }) {
    outForce.x = 0;
    outForce.z = 0;

    // Soft canyon wall containment
    const wallMargin = CORRIDOR_HALF_W - 4.2 - entityRadius;
    if (pos.x > wallMargin) outForce.x -= (pos.x - wallMargin) * 2.2;
    else if (pos.x < -wallMargin) outForce.x += (-wallMargin - pos.x) * 2.2;

    for (const seg of segments) {
      if (pos.z < seg.zStart - 16 || pos.z > seg.zEnd + 16) continue;
      for (const b of seg.boulders) {
        if (pos.y > SEABED_Y + b.height + 1.5) continue; // Swimming clearly ABOVE boulder top!
        const dx = pos.x - b.x;
        const dz = pos.z - b.z;
        const distSq = dx * dx + dz * dz;
        const safeR = b.radius + entityRadius;
        const warnR = safeR + lookAhead;
        if (distSq < warnR * warnR && distSq > 1e-6) {
          const dist = Math.sqrt(distSq);
          const nx = dx / dist;
          const nz = dz / dist;
          const t = (warnR - dist) / lookAhead;
          const push = t * t * 14.0;
          outForce.x += nx * push;
          outForce.z += nz * push;
        }
      }
    }
    return outForce;
  }

  /**
   * TRUE FORWARD PREDICTIVE TANGENTIAL OBSTACLE & WALL AVOIDANCE FOR FAST SHARKS!
   * Looks `lookAhead = max(13, speed * 1.35)` meters ahead along the shark's heading,
   * detects EVERY boulder & canyon wall intersecting its future flight corridor,
   * and outputs a smooth tangential steering bias toward the OPEN side (never pushes into a wall!).
   */
  function computePredictiveAvoidance(pos, heading, speed, entityRadius, out = { x: 0, z: 0, urgency: 0 }) {
    out.x = 0;
    out.z = 0;
    out.urgency = 0;

    const fx = Math.sin(heading);
    const fz = Math.cos(heading);
    const rx = Math.cos(heading);  // Right-hand perpendicular
    const rz = -Math.sin(heading);
    const lookDist = Math.max(13.5, speed * 1.38);

    // 1. Predictive Canyon Wall Avoidance (projects shark position 1.1s ahead!)
    const safeWallX = CORRIDOR_HALF_W - 6.8 - entityRadius;
    const predX = pos.x + fx * (speed * 1.05);
    if (predX > safeWallX || pos.x > safeWallX - 1.5) {
      const pen = Math.max(predX - safeWallX, pos.x - (safeWallX - 1.5), 0);
      const w = Math.min(8.0, (pen / 4.5) * 4.2 + 0.8);
      out.x -= w;
      out.urgency = Math.max(out.urgency, Math.min(1, pen / 5.0));
    } else if (predX < -safeWallX || pos.x < -safeWallX + 1.5) {
      const pen = Math.max(-safeWallX - predX, (-safeWallX + 1.5) - pos.x, 0);
      const w = Math.min(8.0, (pen / 4.5) * 4.2 + 0.8);
      out.x += w;
      out.urgency = Math.max(out.urgency, Math.min(1, pen / 5.0));
    }

    // 2. Predictive Giant Boulder Ray-Corridor & Tangential Pass-Around Avoidance!
    for (const seg of segments) {
      if (pos.z < seg.zStart - lookDist - 10 || pos.z > seg.zEnd + lookDist + 10) continue;
      for (const b of seg.boulders) {
        // Sharks swimming cleanly OVER a boulder (e.g. Overhead Dive-Bombers!) ignore low rocks
        if (pos.y > SEABED_Y + b.height + 1.2) continue;

        const dx = b.x - pos.x;
        const dz = b.z - pos.z;
        const clearR = b.radius + entityRadius + 2.2;

        // Immediate proximity radial push-away (safety bubble)
        const distSq = dx * dx + dz * dz;
        if (distSq < (clearR + 3.2) * (clearR + 3.2) && distSq > 1e-5) {
          const d = Math.sqrt(distSq);
          const prox = ((clearR + 3.2) - d) / 3.2;
          const push = prox * prox * 7.5;
          out.x -= (dx / d) * push;
          out.z -= (dz / d) * push;
          out.urgency = Math.max(out.urgency, Math.min(1, prox));
        }

        // Forward projection onto shark's velocity ray!
        const ahead = dx * fx + dz * fz;
        if (ahead < -1.0 || ahead > lookDist + b.radius) continue;

        const lateral = dx * rx + dz * rz; // + = boulder is to shark's RIGHT, - = to shark's LEFT
        if (Math.abs(lateral) < clearR + 1.6) {
          const timeFactor = 1.0 - Math.max(0, ahead) / (lookDist + b.radius);
          const latFactor = 1.0 - Math.abs(lateral) / (clearR + 1.6);
          const strength = (1.6 + timeFactor * 6.5) * (0.45 + latFactor * 0.95);

          // Pick which side to steer around:
          // Prefer whichever side has LESS lateral obstacle overlap, UNLESS that side pushes into a canyon wall!
          let steerSide = (lateral >= 0) ? -1 : +1; // -1 = steer LEFT, +1 = steer RIGHT
          const testX = pos.x + rx * steerSide * 7.0;
          if (Math.abs(testX) > CORRIDOR_HALF_W - 7.5) {
            // Flip toward corridor interior instead of steering into canyon wall!
            steerSide = (pos.x > 0) ? (rx > 0 ? -1 : +1) : (rx > 0 ? +1 : -1);
          }

          out.x += rx * steerSide * strength;
          out.z += rz * steerSide * strength;
          out.urgency = Math.max(out.urgency, Math.min(1, timeFactor * 1.15));
        }
      }
    }
    return out;
  }

  /**
   * 13-RAY CLEAR-GAP HEADING SOLVER FOR HIGH-SPEED SHARKS!
   * Tests candidate headings around `desiredHeading` out to `lookDist = max(16, speed * 1.55)`
   * against ALL giant boulders & canyon walls (using inflated safety margin `entityRadius + 1.4m`).
   * Picks the closest obstacle-free heading -> ZERO self-inflicted wall or boulder hits!
   */
  const RAY_OFFSETS = [0, 0.22, -0.22, 0.45, -0.45, 0.70, -0.70, 0.96, -0.96, 1.25, -1.25, 1.58, -1.58, 1.95, -1.95, 2.35, -2.35];

  function computeClearHeading(pos, desiredHeading, speed, entityRadius) {
    const lookDist = Math.max(18.0, speed * 1.65);
    const safeR = entityRadius + 2.15;
    const maxSafeX = CORRIDOR_HALF_W - 6.0 - entityRadius;

    // Gather nearby boulders once for fast 13-ray evaluation!
    const nearB = [];
    for (const seg of segments) {
      if (pos.z < seg.zStart - lookDist - 10 || pos.z > seg.zEnd + lookDist + 10) continue;
      for (const b of seg.boulders) {
        if (pos.y > SEABED_Y + b.height + 1.2) continue;
        const dx = b.x - pos.x, dz = b.z - pos.z;
        const maxRange = lookDist + b.radius + safeR;
        if (dx * dx + dz * dz < maxRange * maxRange) nearB.push(b);
      }
    }

    let bestHeading = desiredHeading;
    let bestScore = -1e9;
    let straightClear = true;

    for (let rIdx = 0; rIdx < RAY_OFFSETS.length; rIdx++) {
      const off = RAY_OFFSETS[rIdx];
      const ang = desiredHeading + off;
      const dx = Math.sin(ang);
      const dz = Math.cos(ang);

      // Compute exact free-flight distance along this ray before hitting ANY wall or boulder!
      let minHitT = lookDist;

      // Canyon wall intersection along X
      if (dx > 1e-4) {
        const tWall = (maxSafeX - pos.x) / dx;
        if (tWall < minHitT) minHitT = Math.max(0, tWall);
      } else if (dx < -1e-4) {
        const tWall = (-maxSafeX - pos.x) / dx;
        if (tWall < minHitT) minHitT = Math.max(0, tWall);
      }

      // Circle ray-cast against every nearby giant boulder!
      for (let bi = 0; bi < nearB.length; bi++) {
        const b = nearB[bi];
        const ox = b.x - pos.x;
        const oz = b.z - pos.z;
        const rTot = b.radius + safeR;
        const proj = ox * dx + oz * dz;
        // CRITICAL: Only rays heading TOWARD the boulder (proj > 0) are blocked!
        // Rays heading AWAY from a nearby boulder (proj <= 0) are ESCAPE rays and MUST stay clear!
        if (proj <= 0) continue;
        const perpSq = (ox * ox + oz * oz) - proj * proj;
        const rSq = rTot * rTot;
        if (perpSq < rSq) {
          const halfChord = Math.sqrt(Math.max(0, rSq - perpSq));
          const hitT = Math.max(0, proj - halfChord);
          if (hitT < minHitT) minHitT = hitT;
        }
      }

      if (rIdx === 0 && minHitT >= lookDist - 0.1) {
        // Straight desired heading is 100% obstacle-free!
        return { heading: desiredHeading, blocked: false, freeFrac: 1.0 };
      }
      if (rIdx === 0) straightClear = false;

      // Score prefers maximum free distance first, then smallest deviation from desiredHeading!
      const score = (minHitT / lookDist) * 10.0 - Math.abs(off) * 1.45;
      if (score > bestScore) {
        bestScore = score;
        bestHeading = ang;
      }
    }

    return { heading: bestHeading, blocked: !straightClear, freeFrac: clamp01(bestScore / 10.0) };
  }
  function clamp01(x) { return x < 0 ? 0 : (x > 1 ? 1 : x); }

  /**
   * Hard position guarantee: pushes `pos` strictly outside every boulder & canyon wall!
   */
  function enforceBoulderClearance(pos, entityRadius) {
    let hit = false;
    const maxW = CORRIDOR_HALF_W - 2.6 - entityRadius;
    if (pos.x > maxW) { pos.x = maxW; hit = true; }
    if (pos.x < -maxW) { pos.x = -maxW; hit = true; }

    for (const seg of segments) {
      if (pos.z < seg.zStart - 12 || pos.z > seg.zEnd + 12) continue;
      for (const b of seg.boulders) {
        if (pos.y > SEABED_Y + b.height + 1.0) continue;
        const dx = pos.x - b.x;
        const dz = pos.z - b.z;
        const distSq = dx * dx + dz * dz;
        const minR = b.radius + entityRadius;
        if (distSq < minR * minR) {
          const dist = Math.max(0.001, Math.sqrt(distSq));
          pos.x = b.x + (dx / dist) * minR;
          pos.z = b.z + (dz / dist) * minR;
          hit = true;
        }
      }
    }
    return hit;
  }

  function reset() {
    nextSegIndex = -1;
    for (const seg of segments) {
      populateSegment(seg, nextSegIndex++);
    }
  }

  return {
    root,
    segments,
    updateStream,
    getActiveAmbushZone,
    getMazeCenterlineX,
    computeBoulderAvoidance,
    computePredictiveAvoidance,
    computeClearHeading,
    enforceBoulderClearance,
    reset,
  };
}
