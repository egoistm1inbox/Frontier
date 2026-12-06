// SpawnDirector.js — the deadwood hunts the vehicle.
//
// The vehicle is the food source. Root systems do not erupt randomly: crowns wake
// in the soil BESIDE the player's predicted path and their roots grow along the
// ground TOWARD it (hunter strands steering at the path point), while single
// "seeker" roots creep in from further off and cross the line. Spawning is sparse
// and deliberate — a handful of big systems, gated by BOTH a timer and travelled
// distance so roots can never stack up around one car — and it stops entirely
// once the player is caught.
//
// Prediction: bicycle-model extrapolation of heading/steering (~18 points per
// spawn event, not per frame). No world scans. C++ mirror: same predictor fed by
// the vehicle rig's reading.

export class SpawnDirector {
  constructor(field, trees = null, corridorHalfWidth = 16) {
    this.field = field;
    this.trees = trees;                 // FallingTreeField (optional)
    this.lastTreeDist = -120;           // [m] distance of the last tree event
    this.treeVariantCursor = 0;
    this.half = corridorHalfWidth;
    this.spawnTimer = 1.0;
    this.weaveSide = 1;
    this.trail = [];
    this.lastTrailX = 0; this.lastTrailZ = 6;
    this.lastSpawnCarX = null; this.lastSpawnCarZ = null;  // travelled-distance gate
    this.recentSpawns = [];               // density gate memory (last 8 origins)
    this.lastPrediction = [];
    this.rngState = 987654321;
  }

  rng() { // mulberry32
    this.rngState |= 0; this.rngState = (this.rngState + 0x6D2B79F5) | 0;
    let t = Math.imul(this.rngState ^ (this.rngState >>> 15), 1 | this.rngState);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  reset(car) {
    this.trail.length = 0;
    this.lastTrailX = car.x; this.lastTrailZ = car.z;
    this.lastSpawnCarX = null;
    this.recentSpawns.length = 0;
    this.spawnTimer = 0.8;
  }

  difficulty(distance) {
    const t = Math.min(1, distance / 850);
    return {
      interval: 2.9 - 1.2 * t,          // one event every ~2.9 s -> ~1.7 s
      cap: 24 + Math.round(14 * t),     // live systems budget: 24 -> 38 (not hundreds)
    };
  }

  predictPath(car, horizon = 92) {
    const pts = [{ x: car.x, z: car.z, d: 0 }];
    const v = Math.max(Math.abs(car.speed), 7);
    let x = car.x, z = car.z, h = car.heading;
    const ds = 4;
    for (let d = ds; d <= horizon; d += ds) {
      const decay = Math.exp(-d / 30);
      const yawRate = (v / 2.55) * Math.tan((car.steerVis || 0) * decay);
      h -= yawRate * (ds / v);
      x += Math.sin(h) * ds;
      z += Math.cos(h) * ds;
      x = Math.max(-this.half, Math.min(this.half, x));
      pts.push({ x, z, d });
    }
    return pts;
  }

  pathPointAt(pred, dist) {
    for (let i = 1; i < pred.length; i++) {
      if (pred[i].d >= dist) {
        const a = pred[i - 1], b = pred[i];
        const t = (dist - a.d) / Math.max(1e-5, b.d - a.d);
        return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, tx: b.x - a.x, tz: b.z - a.z };
      }
    }
    const last = pred[pred.length - 1];
    return { x: last.x, z: last.z, tx: 0, tz: -1 };
  }

  update(dt, car) {
    const distance = Math.max(0, -car.z);
    if (Math.hypot(car.x - this.lastTrailX, car.z - this.lastTrailZ) > 2) {
      this.trail.push({ x: car.x, z: car.z });
      if (this.trail.length > 240) this.trail.shift();
      this.lastTrailX = car.x; this.lastTrailZ = car.z;
    }

    const diff = this.difficulty(distance);
    // (a) Hunt spawns: timer AND travelled-distance gated (no stacking at low speed).
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      this.spawnTimer = diff.interval * (0.8 + this.rng() * 0.45);
      const travelled = this.lastSpawnCarX === null ? Infinity
        : Math.hypot(car.x - this.lastSpawnCarX, car.z - this.lastSpawnCarZ);
      if (travelled >= 12 && this.field.count < diff.cap && distance > 4) {
        // Occasionally the event is a FALLING TREE instead of roots: staged far
        // ahead, it crashes across the path as the car closes in.
        if (this.trees && distance - this.lastTreeDist > 110 && this.rng() < 0.30) {
          if (this.spawnTreeOnPath(car)) {
            this.lastTreeDist = distance;
            this.lastSpawnCarX = car.x; this.lastSpawnCarZ = car.z;
          }
        } else if (this.spawnOnPath(car)) {   // density gate inside may veto this one
          this.lastSpawnCarX = car.x; this.lastSpawnCarZ = car.z;
        }
      }
    }

    // NOTE: no stop-triggered pressure — root pressure means roots spawning
    // AHEAD on the track blocking the path (the hunt spawns above), per design.
  }

  // Density gate: never stack systems in one place — veto if established roots
  // already crowd the candidate origin or a recent spawn landed close by.
  tooCrowded(x, z) {
    if (this.field.countWithin && this.field.countWithin(x, z, 14) >= 2) return true;
    for (const s of this.recentSpawns) {
      if (Math.hypot(s.x - x, s.z - z) < 13) return true;
    }
    return false;
  }

  // One hunting system targeted at the predicted path. Returns false if the
  // density gate vetoed it (caller then retries on the next tick).
  spawnOnPath(car) {
    const speed = Math.abs(car.speed);
    // Spawn well ahead of the vehicle (like the original demo): eruption +
    // growth finish before the car arrives, never on top of it.
    const look = Math.max(34, Math.min(78, speed * 3.6)) + (this.rng() - 0.5) * 8;
    const pred = this.predictPath(car);
    this.lastPrediction = pred;
    const p = this.pathPointAt(pred, look);
    let tx = p.tx, tz = p.tz;
    const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
    const px = -tz, pz = tx;
    if (this.rng() < 0.7) this.weaveSide *= -1;
    const side = this.weaveSide;
    const food = { x: p.x + tx * 2.5, z: p.z + tz * 2.5 };   // just past the line: roots overshoot across it

    let kind, x, z, yaw, seek = food;
    const roll = this.rng();
    if (roll < 0.15) {
      // CROWN: wakes beside the path; hunter roots reach across your line.
      kind = 'crown';
      const off = 6.0 + this.rng() * 4.0;
      x = p.x + px * off * side + tx * (this.rng() - 0.5) * 7;
      z = p.z + pz * off * side + tz * (this.rng() - 0.5) * 7;
      yaw = this.rng() * Math.PI * 2;
    } else if (roll < 0.85) {
      // GATE: an arch erupts with its drive-under crown over your line —
      // pillars flank the path, the crest clears the car.
      kind = 'arch'; seek = null;
      const back = 2.7 + this.rng() * 1.5;
      x = p.x - px * back * side + tx * (this.rng() - 0.5) * 3;
      z = p.z - pz * back * side + tz * (this.rng() - 0.5) * 3;
      yaw = Math.atan2(px * side, pz * side) + (this.rng() - 0.5) * 0.4;
    } else {
      // SEEKER: one thick hungry root creeping in from further out, aimed at you.
      kind = 'seeker';
      const off = 9.5 + this.rng() * 5.0;
      x = p.x + px * off * side + tx * (3 + this.rng() * 6);
      z = p.z + pz * off * side + tz * (3 + this.rng() * 6);
      yaw = this.rng() * Math.PI * 2;
    }

    x = this.clampX(x);
    if (this.tooCrowded(x, z)) return false;
    this.field.spawn(kind, x, z, yaw, seek);
    this.recentSpawns.push({ x, z });
    if (this.recentSpawns.length > 8) this.recentSpawns.shift();
    return true;
  }

  // Stage a tree beside the predicted path, aimed to fall across it.
  spawnTreeOnPath(car) {
    const speed = Math.abs(car.speed);
    const look = Math.max(52, Math.min(88, speed * 4.2)) + (this.rng() - 0.5) * 10;
    const pred = this.predictPath(car, 110);
    const p = this.pathPointAt(pred, look);
    let tx = p.tx, tz = p.tz;
    const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
    const px = -tz, pz = tx;
    if (this.rng() < 0.7) this.weaveSide *= -1;
    const side = this.weaveSide;
    // butt planted off the drive line; crown crashes across it, gap at the far end
    const off = 7.5 + this.rng() * 3.0;
    const x = this.clampX(p.x + px * off * side + tx * (this.rng() - 0.5) * 5);
    const z = p.z + pz * off * side + tz * (this.rng() - 0.5) * 5;
    const fx = -px * side + tx * 0.22, fz = -pz * side + tz * 0.22;
    const fl = Math.hypot(fx, fz) || 1;
    const tree = this.trees.spawn(x, z, { x: fx / fl, z: fz / fl }, this.treeVariantCursor++);
    return !!tree;
  }

  clampX(x) { return Math.max(-this.half + 0.5, Math.min(this.half - 0.5, x)); }

}
