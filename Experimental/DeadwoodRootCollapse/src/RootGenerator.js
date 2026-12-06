// RootGenerator.js — procedural root growth modelled on REAL surface-root systems
// (see the reference photos: thick fluted roots radiating from a crown, creeping
// along the soil, dipping in and out of it, forking again and again, intertwining).
//
// Nothing here is a formula curve and nothing flies through the air in an arc.
// A root system is GROWN: each primary root starts at a crown (underground knot),
// pushes up through the soil, then creeps along the ground — its tip a persistent
// random walk with sharp kinks, riding over the soil surface (target height from
// noise), dipping below and re-emerging, and FORKING into thinner daughters
// (Murray's law) that fork again. Roots are also hungry: strands steer toward a
// `seek` target — the vehicle is the food source, so systems reach for its path.
//
// Output: { kind, strands, baseRadius, totalLen } where strands are resampled
// centerlines with per-sample radius + arc length + attachT (growth order).
// Deterministic per seed. Mirrors the future C++ RootGenerator 1:1.

import * as THREE from 'three';

export function makeRng(seed) {
  let a = (seed >>> 0) || 1;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clamp01 = (v) => Math.max(0, Math.min(1, v));
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

// Deterministic 1D value noise (organic wobble — never sinusoidal).
function vnoise(x) {
  const i = Math.floor(x), f = x - i;
  const h = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
  const u = f * f * (3 - 2 * f);
  return h(i) * (1 - u) + h(i + 1) * u;
}
export function noise1(x) { return vnoise(x) * 0.65 + vnoise(x * 2.13 + 7.7) * 0.35; }

function perturb(rng, dir, angle) {
  const axis = V3(rng() - 0.5, rng() - 0.5, rng() - 0.5).cross(dir);
  if (axis.lengthSq() < 1e-6) axis.set(1, 0, 0);
  axis.normalize();
  return dir.clone().applyAxisAngle(axis, (rng() * 2 - 1) * angle);
}

// ── One strand grown tip-first along the ground ───────────────────────────────
function growStrand(rng, origin, dir0, cfg, forks) {
  const step = 0.19 + rng() * 0.05;
  const steps = Math.max(8, Math.round(cfg.length / step));
  const pts = [origin.clone()];
  const radii = [cfg.baseR];
  const dir = dir0.clone().normalize();
  let pos = origin.clone();
  const noiseOff = rng() * 40;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    // persistent heading + wander, with occasional sharp kinks (real roots kink)
    dir.copy(perturb(rng, dir, cfg.wander));
    if (rng() < (cfg.kinkProb ?? 0.05)) dir.copy(perturb(rng, dir, 0.55 + rng() * 0.4));
    // hunger: steer the tip toward the food (the vehicle / its path)
    if (cfg.seek) {
      const to = V3(cfg.seek.x - pos.x, 0, cfg.seek.z - pos.z);
      if (to.lengthSq() > 0.4) dir.lerp(to.normalize(), cfg.seekStrength ?? 0.06).normalize();
    }
    // archetype bias (e.g. the arch's climb -> crest -> dive profile)
    if (cfg.bias) {
      const b = cfg.bias(t, dir, pos);
      if (b) dir.lerp(b, cfg.biasStrength ?? 0.18).normalize();
    }
    // Ride the soil — but roots HUMP as they creep: slow noise swells lift the
    // strand up toward vehicle height and drop it back (dipping under to
    // re-emerge elsewhere). Thick sections may rise highest; thin tips stay low.
    if (cfg.groundRide !== false) {
      const dist = i * step;
      const estR = cfg.baseR * Math.pow(1 - t, cfg.taperPow ?? 0.62);
      const swell = noise1(dist * 0.20 + noiseOff);
      // Floor is UP: strands ride at root-top height and hump higher — they do
      // not flatten onto the soil (playtest: "it keeps going low").
      let targetY = 0.24 + 0.85 * Math.pow(swell, 1.5) + 0.10 * noise1(dist * 0.45 + noiseOff * 1.7);
      targetY = Math.min(targetY, estR * 1.5 + 0.46);
      if (noise1(dist * 0.11 + noiseOff * 2) > 0.88) targetY -= 0.30;   // occasional shallow dip, never a sprawl
      const dy = Math.max(-0.8, Math.min(0.8, (targetY - pos.y) * 2.0));
      dir.y = dir.y * 0.62 + dy * 0.38;
      dir.normalize();
    }
    pos = pos.clone().addScaledVector(dir, step);
    pts.push(pos.clone());
    // radius: continuous taper + organic swell, to a pointed tip
    const taper = Math.pow(1 - t, cfg.taperPow ?? 0.62);
    radii.push(Math.max(0.012, (cfg.baseR * taper + 0.012) * (0.90 + 0.20 * noise1(i * 0.8 + noiseOff))));
    // Forking — two kinds, like real roots:
    //  (a) Y-SPLIT: the leader divides; BOTH arms keep travelling (shallow angle,
    //      thick child), so the system extends much further and looks tree-grown.
    //  (b) LATERAL: a thinner daughter leaves at 20–48° (Murray-ish thinning).
    // Forks recurse to depth 3 (sub-branches of sub-branches).
    if (cfg.depth < 3 && i > 2 && i < steps - 3 && radii[i] > 0.04 && rng() < cfg.branchProb) {
      const forkAxis = (side) => {
        const ax = V3(side, 0.1 * (rng() - 0.5), (rng() - 0.5) * 0.3).cross(dir);
        return ax.lengthSq() > 0.05 ? ax.normalize() : V3(1, 0, 0);
      };
      if (rng() < 0.42) {
        const side = rng() > 0.5 ? 1 : -1;
        forks.push({
          atIndex: i, atPos: pos.clone(), parentSteps: steps,
          dir: dir.clone().applyAxisAngle(forkAxis(side), (10 + rng() * 13) * Math.PI / 180),
          baseR: radii[i] * (0.66 + rng() * 0.14),                       // Y arm stays thick
          length: cfg.length * (0.52 + rng() * 0.30) * (1 - t * 0.20),   // and travels far
          depth: cfg.depth + 1,
        });
      }
      const side = rng() > 0.5 ? 1 : -1;
      forks.push({
        atIndex: i, atPos: pos.clone(), parentSteps: steps,
        dir: dir.clone().applyAxisAngle(forkAxis(side), (20 + rng() * 28) * Math.PI / 180),
        baseR: radii[i] * (0.48 + rng() * 0.16),
        length: cfg.length * (0.40 + rng() * 0.36) * (1 - t * 0.25),
        depth: cfg.depth + 1,
      });
    }
  }
  return { pts, radii };
}

// Light smoothing (keeps the kinks and meander — this is NOT a spline arc) then
// arc-length resample for rendering/collision.
function resample(raw, spacing = 0.15) {
  const p = raw.pts;
  const sm = p.map((pt, i) => {
    if (i === 0 || i === p.length - 1) return pt.clone();
    return pt.clone().multiplyScalar(0.5)
      .addScaledVector(p[i - 1], 0.25).addScaledVector(p[i + 1], 0.25);
  });
  const cumRaw = [0];
  for (let i = 1; i < sm.length; i++) cumRaw.push(cumRaw[i - 1] + sm[i].distanceTo(sm[i - 1]));
  const total = cumRaw[cumRaw.length - 1];
  const n = Math.max(4, Math.min(90, Math.ceil(total / spacing)));
  const pts = [], radii = [], cum = [0];
  for (let i = 0; i <= n; i++) {
    const d = (i / n) * total;
    let k = 1; while (k < cumRaw.length - 1 && cumRaw[k] < d) k++;
    const f = (d - cumRaw[k - 1]) / Math.max(1e-6, cumRaw[k] - cumRaw[k - 1]);
    pts.push(sm[k - 1].clone().lerp(sm[k], f));
    radii.push(raw.radii[k - 1] * (1 - f) + raw.radii[k] * f);
    if (i > 0) cum.push(cum[i - 1] + pts[i].distanceTo(pts[i - 1]));
  }
  return { pts, radii, cum, totalLen: cum[cum.length - 1] };
}

function growDaughters(rng, forks, seek, strands, maxStrands) {
  // Depth-first (stack): Y-split chains extend to sub-sub-branches before the
  // system bushes out sideways — longer, more tree-like root systems.
  const queue = forks.slice();
  while (queue.length && strands.length < maxStrands) {
    const f = queue.pop();
    const childForks = [];
    const raw = growStrand(rng, f.atPos, f.dir, {
      length: f.length, baseR: f.baseR, wander: 0.24, kinkProb: 0.05,
      branchProb: 0.16, depth: f.depth, seek, seekStrength: 0.05,
    }, childForks);
    const s = resample(raw);
    s.attachT = clamp01((f.atIndex / Math.max(1, f.parentSteps)) * 0.92);
    s.depth = f.depth;
    strands.push(s);
    // Always enqueue children: the stack pops them BEFORE older breadth forks,
    // so Y-chains reach depth 3 instead of the budget filling with depth-1 twigs.
    for (const cf of childForks) queue.push(cf);
  }
}

// generateRootSpec(rng, kind, seekLocal)
// kind: 'crown' (radiating system from a crown beside the road, reaching for the
//        vehicle) | 'seeker' (one hungry root creeping in from off-path)
// seekLocal: {x,z} in root-local space — the food target (vehicle's path point).
export function generateRootSpec(rng, kind, seekLocal = null) {
  const seek = seekLocal ? V3(seekLocal.x, 0, seekLocal.z) : null;
  const strands = [];
  const allForks = [];

  if (kind === 'seeker') {
    const toSeek = seek ? Math.atan2(seek.x, seek.z) : 0;
    const dir0 = V3(Math.sin(toSeek), 0.35, Math.cos(toSeek)).normalize();
    const distToSeek = seek ? Math.hypot(seek.x, seek.z) : 9;
    const rises = rng() < 0.65;   // most seekers rear up into a loop as they close in
    const phS = rng() * 20;
    const raw = growStrand(rng, V3(0, -0.5, 0), dir0, {
      length: Math.max(6, Math.min(17, distToSeek * 1.3 + 2.5)),
      baseR: 0.32 + rng() * 0.12, wander: 0.20, kinkProb: 0.05,
      branchProb: 0.17, depth: 0, seek, seekStrength: 0.11,
      groundRide: !rises, biasStrength: 0.26,
      bias: rises ? (t, dir) => {
        const px = -dir.z, pz = dir.x;
        const lat = (noise1(t * 3.0 + phS) - 0.5) * 0.9;
        if (t < 0.40) return V3(dir.x, -0.30, dir.z).normalize();          // creep low first
        if (t < 0.58) return V3(dir.x * 0.35 + px * lat * 0.3, 1, dir.z * 0.35 + pz * lat * 0.3).normalize(); // rear up
        if (t < 0.78) return V3(dir.x + px * lat, 0.1, dir.z + pz * lat).normalize();                          // crest
        return V3(dir.x * 0.4, -0.9, dir.z * 0.4).normalize();              // dive back in
      } : null,
    }, allForks);
    const main = resample(raw);
    if (rises) {
      main.looper = true;   // exempt from the ground clamp
      let maxY = -Infinity; for (const p of main.pts) maxY = Math.max(maxY, p.y);
      if (maxY < 1.5) { const k = 1.5 / Math.max(0.4, maxY); for (const p of main.pts) if (p.y > 0) p.y *= k; }
      if (maxY > 2.3) { const k = 2.3 / maxY; for (const p of main.pts) if (p.y > 0) p.y *= k; }
    }
    main.attachT = 0; main.depth = 0;
    strands.push(main);
  } else if (kind === 'arch') {
    // A root that bursts up, arches over, and dives back into the soil — but GROWN
    // with wander/kinks/branches, not drawn as a smooth formula arc. Asymmetric:
    // steep rise, long crest, quicker dive. Daughters fork off and ground-ride.
    const fwd = 0.75 + rng() * 0.35;
    const ph = rng() * 20, ph2 = rng() * 20;
    const doubleHump = rng() < 0.45;   // some arches dip back in and rise again
    const raw = growStrand(rng, V3(0, -0.55, 0), V3((rng() - 0.5) * 0.18, 1, 0.42).normalize(), {
      length: 7.5 + rng() * 3.5,
      baseR: 0.31 + rng() * 0.13, wander: 0.115, kinkProb: 0.045,
      branchProb: 0.13, depth: 0, groundRide: false, biasStrength: 0.30, taperPow: 0.55,
      bias: (t, dir, pos) => {
        // NOT a clean arc: the crest undulates (up, in, up again) on noise and
        // twists sideways as it travels; double-hump arches dive back toward
        // the soil mid-span and climb out a second time.
        const lat = (noise1(t * 3.1 + ph) - 0.5) * 1.45;                 // lateral twist
        const crestY = (noise1(t * 4.2 + ph2) - 0.5) * 1.7;            // up / in / up
        if (t < 0.26) return V3(lat * 0.3, 1, fwd * 0.5).normalize();    // climb out
        if (doubleHump && t >= 0.40 && t < 0.56) return V3(lat * 0.5, -0.85, 0.75).normalize(); // dive back in
        if (doubleHump && t >= 0.56 && t < 0.74) return V3(lat * 0.5, 0.55, 0.85).normalize();  // rise again
        if (t < 0.62) return V3(lat, crestY, 1).normalize();             // undulating crest
        if (t < 0.84) return V3(lat * 0.6, -0.55, 0.8).normalize();      // descend
        return V3(0, -1, 0.35).normalize();                              // bury the tip
      },
    }, allForks);
    const main = resample(raw);
    // Drive-under guarantee: crown >= ~2.0 m, both feet buried.
    let maxY = -Infinity; for (const p of main.pts) maxY = Math.max(maxY, p.y);
    if (maxY < 2.0) { const s = 2.0 / Math.max(0.5, maxY); for (const p of main.pts) if (p.y > 0) p.y *= s; }
    const nPts = main.pts.length;
    // Even when the crest dips back in, the middle span stays drive-under height.
    for (let i = Math.floor(nPts * 0.25); i < Math.floor(nPts * 0.75); i++) {
      main.pts[i].y = Math.max(main.pts[i].y, 1.30);
    }
    for (let i = Math.floor(nPts * 0.88); i < nPts; i++) {
      const k = (i - Math.floor(nPts * 0.88)) / Math.max(1, nPts - Math.floor(nPts * 0.88));
      main.pts[i].y = main.pts[i].y * (1 - k) + (-0.45) * k;
    }
    // Second-foot flare where it re-enters the soil.
    for (let i = 0; i < main.radii.length; i++) {
      const dEnd = main.totalLen - main.cum[i];
      main.radii[i] *= 1 + 0.65 * Math.exp(-dEnd * 1.8);
    }
    main.attachT = 0; main.depth = 0;
    strands.push(main);
  } else {
    // 'crown': primaries radiate from one underground knot like the reference
    // photos — the two longest "hunters" reach toward the food, the rest spread.
    const seekAngle = seek ? Math.atan2(seek.x, seek.z) : rng() * Math.PI * 2;
    const count = 5 + Math.floor(rng() * 3); // 5–7 primaries
    const offsets = [0, 0.55, -0.6, 1.35, -1.45, 2.35, -2.5, 3.1];
    for (let i = 0; i < count; i++) {
      const hunter = i === 0;
      const isLooper = i === 1 || i === 2 || i === 4;   // most primaries RISE into tall loops (image-2 form)
      const a = seekAngle + offsets[i % offsets.length] + (rng() - 0.5) * 0.45;
      const dir0 = V3(Math.sin(a), 0.38, Math.cos(a)).normalize();
      const forks = [];
      let cfgP;
      if (isLooper) {
        const phL = rng() * 20, phL2 = rng() * 20;
        cfgP = {
          length: 6.0 + rng() * 3.0, baseR: 0.28 + rng() * 0.12,
          wander: 0.13, kinkProb: 0.05, branchProb: 0.12, depth: 0,
          groundRide: false, biasStrength: 0.30, taperPow: 0.55,
          // Direction-relative bias: crown primaries radiate, so "forward" is
          // wherever the tip is already heading — climb, crest, dive from there.
          bias: (t, dir) => {
            const px = -dir.z, pz = dir.x;   // horizontal perpendicular (the twist)
            const lat = (noise1(t * 3.0 + phL) - 0.5) * 1.2;
            if (t < 0.30) return V3(dir.x * 0.35 + px * lat * 0.3, 1, dir.z * 0.35 + pz * lat * 0.3).normalize();
            if (t < 0.62) return V3(dir.x + px * lat, (noise1(t * 4.0 + phL2) - 0.5) * 1.4, dir.z + pz * lat).normalize();
            if (t < 0.85) return V3(dir.x * 0.7 + px * lat * 0.5, -0.6, dir.z * 0.7 + pz * lat * 0.5).normalize();
            return V3(dir.x * 0.3, -1, dir.z * 0.3).normalize();
          },
        };
      } else {
        cfgP = {
          length: hunter ? 9.5 + rng() * 4.5 : 5.0 + rng() * 4.5,
          baseR: hunter ? 0.36 + rng() * 0.14 : 0.22 + rng() * 0.11,
          wander: 0.21, kinkProb: 0.05, branchProb: 0.15, depth: 0,
          seek: hunter ? seek : null, seekStrength: hunter ? 0.075 : 0,
        };
      }
      const raw = growStrand(rng, V3((rng() - 0.5) * 0.3, -0.5, (rng() - 0.5) * 0.3), dir0, cfgP, forks);
      const s = resample(raw);
      if (isLooper) {
        s.looper = true;
        // Tall loops like the reference arch: peak pinned to 1.6–2.3 m.
        let maxY = -Infinity; for (const p of s.pts) maxY = Math.max(maxY, p.y);
        if (maxY < 1.6) { const k = 1.6 / Math.max(0.4, maxY); for (const p of s.pts) if (p.y > 0) p.y *= k; }
        if (maxY > 2.3) { const k = 2.3 / maxY; for (const p of s.pts) if (p.y > 0) p.y *= k; }
      }
      s.attachT = 0; s.depth = 0;
      strands.push(s);
      allForks.push(...forks);
    }
  }

  // Ground kinds (crown/seeker) NEVER leave the soil: hard clamp whatever the
  // biases do. The 'arch' kind is exempt — it is *supposed* to rise and dive,
  // but its daughters still ground-ride from wherever they fork off.
  if (kind !== 'arch') {
    for (const s of strands) {
      if (s.looper) continue;   // the crown's rising loops are exempt from the ground clamp
      for (const p of s.pts) p.y = Math.max(-0.65, Math.min(1.02, p.y));
    }
  }

  growDaughters(rng, allForks, seek, strands, 16);

  // ── RISE GATE ─────────────────────────────────────────────────────────────
  // Post-generation quality gate: no strand may stay low. Whatever the random
  // walk did, every section (feet excluded) is lifted to at least an undulating
  // minimum height profile, so flat ground sprawl is rejected by construction.
  // The arch PRIMARY is exempt (its silhouette is already gated for clearance);
  // its daughters are not.
  for (let si = 0; si < strands.length; si++) {
    const s = strands[si];
    if (kind === 'arch' && s.depth === 0) continue;
    const phase = si * 7.3 + s.totalLen;
    const n = s.pts.length;
    for (let i = 0; i < n; i++) {
      const f = i / Math.max(1, n - 1);
      if (f < 0.06 || f > 0.94) continue;             // feet/emergence stay buried
      // Floor is thickness-relative: the strand's underside must ride at
      // 0.10–0.40 m (undulating), so thick roots hump high and thin ones
      // stay grounded instead of floating.
      const minY = 0.10 + 0.30 * noise1(f * 5.0 + s.cum[i] * 0.22 + phase) + s.radii[i] * 0.75;
      if (s.pts[i].y < minY) s.pts[i].y = minY;
    }
  }

  // Soil-line flare on ground-born primaries (swollen where they leave the crown).
  let baseRadius = 0;
  for (const s of strands) {
    if (s.depth === 0) baseRadius = Math.max(baseRadius, s.radii[0]);
    if (s.depth > 0) continue;
    for (let i = 0; i < s.radii.length; i++) {
      s.radii[i] *= 1 + 1.05 * Math.exp(-s.cum[i] * 1.7);
    }
  }

  return { kind, strands, baseRadius, totalLen: strands[0].totalLen };
}

// Parallel-transport frames along a sample polyline (twist-free tube building).
export function computeFrames(spine) {
  const n = spine.length;
  const tangents = [], normals = [], binormals = [];
  for (let i = 0; i < n; i++) {
    const a = spine[Math.max(0, i - 1)], b = spine[Math.min(n - 1, i + 1)];
    tangents.push(b.clone().sub(a).normalize());
  }
  let normal = new THREE.Vector3(0, 0, 1);
  if (Math.abs(tangents[0].z) > 0.9) normal.set(1, 0, 0);
  normal.sub(tangents[0].clone().multiplyScalar(normal.dot(tangents[0]))).normalize();
  for (let i = 0; i < n; i++) {
    if (i > 0) {
      normal = normal.clone().sub(tangents[i].clone().multiplyScalar(normal.dot(tangents[i])));
      if (normal.lengthSq() < 1e-6) normal.set(0, 0, 1).sub(tangents[i].clone().multiplyScalar(tangents[i].z));
      normal.normalize();
    }
    normals.push(normal.clone());
    binormals.push(new THREE.Vector3().crossVectors(tangents[i], normal).normalize());
  }
  return { tangents, normals, binormals };
}
