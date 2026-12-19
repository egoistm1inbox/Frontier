/**
 * Headless sanity check: build libraries from many seeds and verify the scene
 * graph is finite, populated and structurally sane. Run with `npm test`.
 */
import * as THREE from 'three';
import { buildWorld, disposeWorld } from '../src/build/world.js';
import { buildSpec, bookInfo } from '../src/core/spec.js';

const seeds = [
  'amber-atrium-118',
  'brass-lanterns-402',
  'quiet-stacks-777',
  'north-terrace-311',
  'opal-shelves-915',
  'vellum-rotunda-204',
  'frost-folios-650',
  'copper-mezzanine-128',
  'slate-courtyard-090',
  'willow-index-531',
  'linen-volumes-888',
  'solar-gallery-603',
];

let failures = 0;
const archetypes = new Set();
let totalBooks = 0;
let maxBooks = 0;

const box = new THREE.Box3();

for (const seed of seeds) {
  const started = Date.now();
  let built;
  try {
    built = buildWorld(seed);
  } catch (err) {
    console.error(`✗ ${seed} — build threw:`, err);
    failures++;
    continue;
  }
  const ms = Date.now() - started;
  const { spec, stats, world, booksMesh } = built;
  archetypes.add(spec.archetype);
  totalBooks += stats.books;
  maxBooks = Math.max(maxBooks, stats.books);

  const problems = [];
  if (stats.books < 400) problems.push(`only ${stats.books} books`);
  if (!booksMesh) problems.push('missing books mesh');
  if (stats.shelves < 6) problems.push(`only ${stats.shelves} shelf runs`);
  if (!Number.isFinite(spec.totalHeight) || spec.totalHeight < 6) problems.push('bad height');

  // Every instance matrix must be finite.
  world.traverse((obj) => {
    if (obj.isInstancedMesh) {
      const arr = obj.instanceMatrix.array;
      for (let i = 0; i < arr.length; i++) {
        if (!Number.isFinite(arr[i])) {
          problems.push(`non-finite matrix in ${obj.name}`);
          break;
        }
      }
      if (obj.count === 0) problems.push(`empty instanced mesh ${obj.name}`);
    }
  });

  box.setFromObject(world);
  if (!Number.isFinite(box.min.x) || box.getSize(new THREE.Vector3()).length() < 20) {
    problems.push('degenerate bounds');
  }

  const drawables = [];
  world.traverse((o) => {
    if (o.isMesh || o.isInstancedMesh) drawables.push(o);
  });

  if (problems.length) {
    failures++;
    console.error(`✗ ${seed.padEnd(24)} ${spec.archetype.padEnd(8)} — ${problems.join('; ')}`);
  } else {
    console.log(
      `✓ ${seed.padEnd(24)} ${spec.archetype.padEnd(8)} ${String(stats.books).padStart(6)} books  ` +
        `${String(stats.shelves).padStart(3)} runs  ${String(stats.floorArea).padStart(6)} m²  ` +
        `${drawables.length} drawables  ${ms} ms`,
    );
  }
  disposeWorld(built);
}

// Determinism: identical seeds must produce identical counts.
const a = buildWorld('amber-atrium-118');
const b = buildWorld('amber-atrium-118');
const deterministic = a.stats.books === b.stats.books && a.spec.name === b.spec.name;
if (!deterministic) {
  failures++;
  console.error('✗ same seed produced different libraries');
}
disposeWorld(a);
disposeWorld(b);

// Distinct seeds must diverge.
const c = buildWorld('brass-lanterns-402');
const d = buildWorld('quiet-stacks-777');
if (c.stats.books === d.stats.books && c.stats.floorArea === d.stats.floorArea) {
  failures++;
  console.error('✗ different seeds produced identical libraries');
}
disposeWorld(c);
disposeWorld(d);

// Spec sanity across many seeds.
for (let i = 0; i < 60; i++) {
  const spec = buildSpec(`test-seed-${i}`);
  if (!spec.name || !spec.seed) {
    failures++;
    console.error('✗ spec missing name/seed', spec);
    break;
  }
  if (!spec.palette || !spec.palette.book.length) {
    failures++;
    console.error('✗ spec missing palette');
    break;
  }
}

const info = bookInfo('amber-atrium-118', 42);
if (!info.title || !info.author) {
  failures++;
  console.error('✗ bookInfo failed');
}

console.log(
  `\nArchetypes seen: ${[...archetypes].join(', ')} · books total ${totalBooks} · max/library ${maxBooks}`,
);
if (failures) {
  console.error(`\n${failures} failure(s)`);
  process.exit(1);
}
console.log('\nAll checks passed.');
