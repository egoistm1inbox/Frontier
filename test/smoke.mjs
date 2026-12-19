// Headless smoke test: build libraries without a GPU and sanity-check the
// generated geometry, book counts and determinism.
import { Library } from '../src/library/library.js';
import { createSpec } from '../src/library/spec.js';

const seeds = [
  'lumen-atrium-2048',
  'basalt-reading-7315',
  'cedar-lattice-1180',
  'coral-stair-9264',
  'umber-vault-3306',
  'quartz-terrace-5541',
  'a',
  'zzzz',
  'test-123',
];

let failures = 0;
const seen = new Map();

for (const seed of seeds) {
  const t0 = process.hrtime.bigint();
  let lib;
  try {
    lib = new Library(seed);
  } catch (err) {
    failures++;
    console.error(`✗ ${seed}: ${err.stack}`);
    continue;
  }
  const ms = Number(process.hrtime.bigint() - t0) / 1e6;
  const s = lib.stats();

  const checks = [
    ['books', s.volumes > 1500, s.volumes],
    ['shelf metres', s.shelfMetres > 150, s.shelfMetres],
    ['floors', s.floors >= 2 && s.floors <= 4, s.floors],
    ['gfa', s.gfa > 800, s.gfa],
    ['triangles', s.triangles > 50000, s.triangles],
    ['lights', lib.pointLights.length > 0 && lib.pointLights.length <= 8, lib.pointLights.length],
    ['groups', lib.group.children.length >= 4, lib.group.children.length],
  ];

  // every interior element must stay inside the structural footprint
  let overflow = 0;
  const halfW = lib.spec.W / 2 + 0.35;
  const halfD = lib.spec.D / 2 + 0.35;
  for (const mesh of lib.interior.children) {
    if (!mesh.geometry) continue;
    mesh.geometry.computeBoundingBox();
    const b = mesh.geometry.boundingBox;
    overflow = Math.max(
      overflow,
      Math.abs(b.min.x) - halfW, Math.abs(b.max.x) - halfW,
      Math.abs(b.min.z) - halfD, Math.abs(b.max.z) - halfD,
    );
  }
  checks.push(['interior overflow', overflow < 0.01, overflow.toFixed(2)]);

  const bad = checks.filter(([, ok]) => !ok);
  if (bad.length) {
    failures++;
    console.error(`✗ ${seed}`, bad);
  }

  const sig = `${s.floors}/${s.bays}/${s.volumes}/${s.gfa}/${s.facade}/${s.roof}`;
  if (seen.has(sig)) {
    console.warn(`! ${seed} shares a signature with ${seen.get(sig)} (possible duplicate)`);
  }
  seen.set(sig, seed);

  console.log(
    `${bad.length ? '✗' : '✓'} ${seed.padEnd(20)} ${s.name.padEnd(22)} ` +
      `floors=${s.floors} area=${s.gfa}m² books=${s.volumes} shelf=${s.shelfMetres}m ` +
      `tris=${(s.triangles / 1000).toFixed(0)}k lights=${lib.pointLights.length} ${ms.toFixed(0)}ms`,
  );

  lib.dispose();
}

// determinism
const a = new Library('lumen-atrium-2048');
const b = new Library('lumen-atrium-2048');
const deterministic = a.spec.volumes === b.spec.volumes && a.spec.gfa === b.spec.gfa && a.stats().name === b.stats().name;
console.log(deterministic ? '✓ deterministic for the same seed' : '✗ non-deterministic output');
if (!deterministic) failures++;

// variety across seeds
const names = new Set();
const palettes = new Set();
const footprints = new Set();
for (let i = 0; i < 40; i++) {
  const spec = createSpec(`variety-${i}`);
  names.add(spec.meta.name);
  palettes.add(spec.palette.id);
  footprints.add(`${spec.W}x${spec.D}`);
}
console.log(`✓ 40 seeds → ${names.size} names, ${palettes.size} palettes, ${footprints.size} footprints`);
if (palettes.size < 5) failures++;
if (footprints.size < 10) failures++;

a.dispose();
b.dispose();

console.log(failures === 0 ? '\nAll checks passed.' : `\n${failures} check(s) failed.`);
process.exit(failures === 0 ? 0 : 1);
