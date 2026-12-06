// Headless logic tests: real surface-root morphology, collision, hunting spawns.
// Run (from this folder's parent):
//   mkdir -p node_modules/three && cp vendor/three.module.min.js node_modules/three/
//   printf '{ "name":"three", "version":"0.160.0", "type":"module", "main":"three.module.min.js", "exports":{".":"./three.module.min.js"} }' > node_modules/three/package.json
//   node tests/logic.test.mjs
import { generateRootSpec, makeRng } from '../src/RootGenerator.js';
import { resolveCollisions } from '../src/Collision.js';
import { SpawnDirector } from '../src/SpawnDirector.js';
import * as THREE from 'three';
const awaitImportRootField = await import('../src/RootField.js');

let fail = 0;
const check = (ok, msg) => { console.log(ok ? 'OK  ' : 'BAD ', msg); if (!ok) fail++; };

// ── Morphology: ground-hugging radiating systems, like the reference photos ──
for (const kind of ['crown', 'seeker']) {
  const seek = { x: 6, z: 10 };
  const s = generateRootSpec(makeRng(42), kind, seek);
  const primaries = s.strands.filter((d) => d.depth === 0);
  const main = s.strands[0];
  const tipR = main.radii[main.radii.length - 1];
  check(s.strands.length >= 4, `${kind}: branched system (${s.strands.length} strands)`);
  check(tipR < s.baseRadius * 0.30, `${kind}: tapers to a point (base ${s.baseRadius.toFixed(2)} -> tip ${tipR.toFixed(3)})`);
  check(s.baseRadius >= 0.25, `${kind}: thick at the base (r=${s.baseRadius.toFixed(2)} m)`);
  // Ground strands creep AND hump: they rise toward vehicle height on swells,
  // but never gate-height (the crown's rising "loopers" are exempt + capped).
  const allPts = s.strands.filter((d) => !d.looper).flatMap((d) => d.pts);
  const risen = allPts.filter((p) => p.y > 0.5).length / allPts.length;
  const tooHigh = allPts.filter((p) => p.y > 1.45).length / allPts.length;
  check(risen > 0.15, `${kind}: roots come UP as they creep (${(risen * 100).toFixed(0)}% of points above 0.5 m)`);
  check(tooHigh < 0.02, `${kind}: ground strands stay below gate height (${(tooHigh * 100).toFixed(1)}% above 1.45 m)`);
  if (kind === 'crown') {
    const loopers = s.strands.filter((d) => d.looper);
    const peaks = loopers.map((d) => Math.max(...d.pts.map((p) => p.y)));
    check(loopers.length >= 3 && peaks.every((pk) => pk >= 1.55 && pk <= 2.35),
      `crown: ${loopers.length} loopers rise tall (peaks ${peaks.map((p) => p.toFixed(2)).join(', ')} m)`);
  }
  const nearGround = allPts.filter((p) => p.y > -0.65 && p.y < 0.85).length / allPts.length;
  check(nearGround > 0.85, `${kind}: rides the soil surface (${(nearGround * 100).toFixed(0)}% of points near ground)`);
  // Organic: non-uniform curvature (kinks/wander, not a constant formula arc)
  const turns = [];
  for (let i = 2; i < main.pts.length; i++) {
    const ax = main.pts[i - 1].x - main.pts[i - 2].x, az = main.pts[i - 1].z - main.pts[i - 2].z;
    const bx = main.pts[i].x - main.pts[i - 1].x, bz = main.pts[i].z - main.pts[i - 1].z;
    turns.push(Math.abs(Math.atan2(bz, bx) - Math.atan2(az, ax)));
  }
  const mean = turns.reduce((a, b) => a + b, 0) / turns.length;
  const variance = turns.reduce((a, b) => a + (b - mean) * (b - mean), 0) / turns.length;
  check(variance > 1e-4, `${kind}: kinked organic path (curvature var ${variance.toExponential(1)})`);
  check(s.strands.slice(1).every((d) => d.depth > 0 ? d.radii[0] < s.baseRadius : true), `${kind}: daughters thinner than primaries`);
  // Recursive Y-splitting: sub-branches of sub-branches (depth >= 2 strands exist)
  check(Math.max(...s.strands.map((d) => d.depth)) >= 2, `${kind}: recursive branching (max depth ${Math.max(...s.strands.map((d) => d.depth))})`);
  // "Keeps going low" regression: almost no strand belly-flops on the soil
  if (kind !== 'arch') {
    let low = 0, tot = 0;
    for (const d of s.strands) { if (d.looper) continue; d.pts.forEach((p, i) => { if (i > 4) { tot++; if (p.y < 0.12) low++; } }); }
    check(tot === 0 || low / tot < 0.20, `${kind}: does not sprawl low (${(100 * low / Math.max(1, tot)).toFixed(0)}% of points under 0.12 m)`);
  }

  if (kind === 'crown') {
    check(primaries.length >= 5, `crown: radiates ${primaries.length} primaries from one knot`);
    // Hunters reach TOWARD the food: at least one primary ends nearer the seek point than it started
    const reaches = primaries.some((d) => {
      const a = d.pts[0], b = d.pts[d.pts.length - 1];
      return Math.hypot(b.x - seek.x, b.z - seek.z) < Math.hypot(a.x - seek.x, a.z - seek.z) - 2;
    });
    check(reaches, 'crown: hunter roots grow toward the food target');
  }
  if (kind === 'seeker') {
    const a = main.pts[0], b = main.pts[main.pts.length - 1];
    const d0 = Math.hypot(a.x - seek.x, a.z - seek.z), d1 = Math.hypot(b.x - seek.x, b.z - seek.z);
    check(d1 < d0 - 3, `seeker: creeps toward the food (${d0.toFixed(1)} m -> ${d1.toFixed(1)} m)`);
  }
}

// ── Arch: rises into a drive-under gate, but GROWN (irregular, branched) ─────
{
  const s = generateRootSpec(makeRng(7), 'arch', null);
  const main = s.strands[0];
  const maxY = Math.max(...main.pts.map((p) => p.y));
  check(maxY >= 1.95, `arch: crown rises to drive-under height (${maxY.toFixed(2)} m)`);
  check(main.pts[0].y < 0 && main.pts[main.pts.length - 1].y < 0, 'arch: both feet buried in the soil');
  check(s.strands.length >= 3, `arch: branched, not a bare tube (${s.strands.length} strands)`);
  const midR = main.radii[Math.floor(main.radii.length / 2)];
  check(midR >= 0.10, `arch: stays thick over the crest (mid r=${midR.toFixed(2)} m)`);
  // Asymmetric grown silhouette: rise and fall spans differ (no formula semicircle)
  const peakIdx = main.pts.indexOf(main.pts.reduce((a, b) => (b.y > a.y ? b : a)));
  check(peakIdx > 2 && peakIdx < main.pts.length - 3, 'arch: peak is a grown crest, not an endpoint');
}
// Aggregate: arches must be NATURALLY irregular — undulating crests (up/in/up),
// lateral twist — never a fleet of identical clean arcs.
{
  let irregular = 0; const N = 40;
  for (let seed = 1; seed <= N; seed++) {
    const m = generateRootSpec(makeRng(seed * 77), 'arch', null).strands[0];
    const ys = m.pts.map((p) => p.y);
    const peak = Math.max(...ys), pi = ys.indexOf(peak);
    let minAfter = peak, dipped = false, rerose = false;
    for (let i = pi; i < ys.length; i++) {
      if (ys[i] < minAfter) minAfter = ys[i];
      if (peak - minAfter > 0.45) dipped = true;
      if (dipped && ys[i] > minAfter + 0.3) { rerose = true; break; }
    }
    const a = m.pts[0], b = m.pts[m.pts.length - 1];
    const dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz) || 1;
    let dev = 0;
    for (const p of m.pts) dev = Math.max(dev, Math.abs((p.x - a.x) * dz - (p.z - a.z) * dx) / L);
    if (rerose || dev > 0.35) irregular++;
  }
  check(irregular >= N * 0.3, `arches naturally irregular (undulation/twist in ${irregular}/${N})`);
}

// ── Collision: thick blocks, thin snaps ───────────────────────────────────────
const car = { x: 0, z: 0, vx: 0, vz: -10, circles: [{ x: 0, z: 0.5, r: 0.98 }, { x: 0, z: -0.5, r: 0.98 }],
  syncCircles() { this.circles[0].z = this.z + 0.5; this.circles[1].z = this.z - 0.5; this.circles[0].x = this.x; this.circles[1].x = this.x; } };
car.syncCircles();
const ev = [];
resolveCollisions(car, [{ x1: -3, z1: -1.6, x2: 3, z2: -1.6, r: 0.30, thin: false, strand: null, root: null }], ev);
check(car.z > 0.05 && car.vz > -10 && ev.length === 1, 'thick root blocks + kills inward velocity');

let strandSnapped = false;
const car2 = { x: 0, z: 0, vx: 0, vz: -8, circles: [{ x: 0, z: 0, r: 0.98 }], syncCircles() {} };
resolveCollisions(car2, [{ x1: -3, z1: -0.9, x2: 3, z2: -0.9, r: 0.10, thin: true, strand: { snap() { strandSnapped = true; } }, root: {} }], []);
check(strandSnapped, 'thin strand snaps off instead of blocking');

// Ground roots: trample = snap thin ones, but the car is NEVER pushed.
let trampleSnapped = false;
const car3 = { x: 0, z: 0, vx: 0, vz: -8, circles: [{ x: 0, z: 0, r: 0.98 }], syncCircles() {} };
resolveCollisions(car3, [{ x1: -3, z1: -0.9, x2: 3, z2: -0.9, r: 0.10, thin: true, trample: true, strand: { snap() { trampleSnapped = true; } }, root: {} }], []);
check(trampleSnapped && car3.z === 0 && car3.vz === -8, 'ground roots trample-snap without pushing the car');

// ── SpawnDirector: sparse hunting spawns aimed at the predicted path ──────────
const spawns = [];
const mockField = { count: 0, countWithin: () => 0,
  spawn(kind, x, z, yaw, seek) { spawns.push({ kind, x, z, seek }); this.count++; } };
const director = new SpawnDirector(mockField);
const mockCar = { x: 2, z: -100, heading: Math.PI, speed: 15, steerVis: 0 };
for (let i = 0; i < 100; i++) { director.update(0.1, mockCar); mockCar.z -= 1.5; } // 10 s driving
check(spawns.length >= 2 && spawns.length <= 5, `sparse spawning: ${spawns.length} systems in 10 s (not a flood)`);
const hunters = spawns.filter((s) => s.kind !== 'arch');
check(hunters.length > 0 && hunters.every((s) => s.seek && Math.abs(s.seek.x - 2) < 3.5),
  `hunting systems target the predicted path (seek x: ${hunters.map((s) => s.seek?.x.toFixed(1)).join(',')})`);
check(hunters.every((s) => s.seek.z < -100 - 20), 'targets are ahead of the car');
check(hunters.every((s) => Math.hypot(s.x - s.seek.x, s.z - s.seek.z) > 4),
  'crowns/seekers wake BESIDE the path and reach in (origin >4 m from target)');
check(spawns.filter((s) => s.kind === 'arch').every((s) => Math.abs(s.x - 2) < 8),
  'arch gates are planted on the path (drive-under crowns)');

// Spawn mix: arch gates are the main event, ground systems the support act.
{
  const kinds = [];
  const d3 = new SpawnDirector({ count: 0, countWithin: () => 0, spawn(k) { kinds.push(k); } });
  const c = { x: 0, z: -200, heading: Math.PI, speed: 15, steerVis: 0 };
  for (let i = 0; i < 80; i++) { d3.spawnOnPath(c); c.z -= 20; }  // keep driving: origins must not stack
  const archFrac = kinds.filter((k) => k === 'arch').length / kinds.length;
  check(archFrac >= 0.55 && archFrac <= 0.85, `spawn mix is arch-led (arch ${(archFrac * 100).toFixed(0)}% of ${kinds.length})`);
}

// Rise-gate audit: across many systems, almost no mid-strand point may stay low.
{
  let low = 0, tot = 0;
  for (const kind of ['crown', 'seeker', 'arch']) {
    for (let seed = 1; seed <= 20; seed++) {
      const s = generateRootSpec(makeRng(seed * 131), kind, { x: 6, z: 10 });
      for (const d of s.strands) {
        if (kind === 'arch' && d.depth === 0) continue;
        d.pts.forEach((p, i, a) => { const f = i / (a.length - 1); if (f >= 0.06 && f <= 0.94) { tot++; if (p.y < 0.28) low++; } });
      }
    }
  }
  check(low / tot < 0.08, `rise gate: only ${(100 * low / tot).toFixed(1)}% of mid-strand points stay low across 60 systems`);
}

// ── Lift: a root under the car picks it up; density gate vetoes stacking ─────
{
  const { RootInstance, sampleRootHeight } = awaitImportRootField;
  const spec = generateRootSpec(makeRng(99), 'crown', { x: 4, z: 8 });
  const fakeScene = { add() {} };
  const inst = new RootInstance(fakeScene, spec, new THREE.Vector3(0, 0, 0), 0, undefined, 5);
  for (let i = 0; i < 14; i++) inst.update(0.5);   // through warning + growth to maturity
  const hNear = sampleRootHeight([inst], 0.4, 0.4);
  const hFar = sampleRootHeight([inst], 40, 40);
  check(hNear > 0.25, `root surface lifts near the crown (h=${hNear.toFixed(2)} m)`);
  check(hFar === 0, 'no phantom lift away from roots');

  let spawned = 0;
  const crowdedField = { count: 0, countWithin: () => 5, spawn() { spawned++; } };
  const dCrowd = new SpawnDirector(crowdedField);
  const c = { x: 0, z: -200, heading: Math.PI, speed: 15, steerVis: 0 };
  check(dCrowd.spawnOnPath(c) === false && spawned === 0, 'density gate vetoes spawning into a crowded spot');
  const openField = { count: 0, countWithin: () => 0, spawn() { spawned++; } };
  const dOpen = new SpawnDirector(openField);
  check(dOpen.spawnOnPath(c) === true && spawned === 1, 'density gate allows spawning into open ground');
}

// ── Falling trees: 5 baked variants, staged fall, fracture, colliders ───────
{
  const { TreeField, TREE_VARIANTS } = await import('../src/FallingTrees.js');
  check(TREE_VARIANTS.length === 5, `5 baked tree variants (${TREE_VARIANTS.map((v) => v.name).join(', ')})`);
  check(TREE_VARIANTS.some((v) => v.fractureAt === null) && TREE_VARIANTS.some((v) => v.fractureAt !== null),
    'variant table mixes fractured and intact fallers');
  const fakeScene = { add() {}, attach(o) { this.add(o); }, remove() {} };
  const tf = new TreeField(fakeScene);
  const tree = tf.spawn(8, -60, { x: -1, z: 0 }, 0);   // 'classic', fractures at 55%
  const carFar = { x: 0, z: 0, speed: 10 };
  for (let i = 0; i < 10; i++) tf.update(0.2, carFar);
  check(tree.state === 'standing', 'tree waits while the car is far away');
  const cols = [];
  tree.collectColliders(cols);
  check(cols.length === 0, 'standing tree has no road collider');
  const carNear = { x: 8, z: -32, speed: 10 };
  for (let i = 0; i < 30 && tree.state !== 'landed'; i++) tf.update(0.2, carNear);
  check(tree.state === 'landed', `tree falls when the car closes in (state=${tree.state})`);
  check(tree.split === true, 'baked fracture separates the top mid-fall');
  check(tf.landedCount === 1, 'landing counted for the HUD');
  const cols2 = [];
  tf.collectColliders(cols2);
  check(cols2.length === 2 && cols2.every((c) => !c.thin && c.r > 0.3), `landed fractured trunk = 2 solid colliders (got ${cols2.length})`);
  const tree2 = tf.spawn(-9, -80, { x: 1, z: 0 }, 3);   // 'intact'
  for (let i = 0; i < 40 && tree2.state !== 'landed'; i++) tree2.update(0.2, { x: -9, z: -50, speed: 10 }, i);
  const cols3 = [];
  tree2.collectColliders(cols3);
  check(tree2.state === 'landed' && tree2.split === false && cols3.length === 1, 'intact variant falls whole (1 collider)');
}

console.log(fail === 0 ? 'ALL LOGIC TESTS PASSED' : `FAILURES: ${fail}`);
process.exit(fail === 0 ? 0 : 1);
