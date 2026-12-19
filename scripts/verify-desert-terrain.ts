/**
 * Verification for the desert aeolian terrain (src/scene/terrain.ts).
 * Builds the production desert field twice (cache bypassed) and asserts:
 *  - erosion actually moves sand (mean/p95/max |delta|, eroded + deposited cell counts)
 *  - the bake is roughly mass-conserving (net volume small vs volume moved)
 *  - no heightfield spikes at mesh resolution, no non-finite samples
 *  - deterministic output, and sane seating heights at every ship footprint
 * Run: npx tsx scripts/verify-desert-terrain.ts
 */
import { DESERT_FOOTPRINTS } from '../src/scene/buildDesertScene';
import { createDesertTerrainField } from '../src/scene/terrain';

let failures = 0;
const check = (label: string, ok: boolean, detail: string): void => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label} — ${detail}`);
  if (!ok) failures++;
};

const t0 = performance.now();
const field = createDesertTerrainField(DESERT_FOOTPRINTS, { useCache: false });
const s = field.stats;
console.log(
  `bake: ${s.bakeMs.toFixed(0)} ms · grid ${s.gridN}² cell ${s.cellSize.toFixed(2)} m · ${s.iterations} iters\n` +
  `mean|Δ| ${s.meanAbsDelta.toFixed(3)} m · p95|Δ| ${s.p95AbsDelta.toFixed(3)} m · max|Δ| ${s.maxAbsDelta.toFixed(2)} m\n` +
  `moved ${Math.round(s.volumeMovedM3)} m³ · net ${s.netVolumeM3.toFixed(1)} m³ · eroded cells ${s.erodedCells} · deposited cells ${s.depositedCells} · maxSlopeTan ${s.maxSlopeTan.toFixed(2)}`,
);

check('erosion moves sand everywhere', s.meanAbsDelta > 0.04 && s.p95AbsDelta > 0.15,
  `mean|Δ|=${s.meanAbsDelta.toFixed(3)} m p95|Δ|=${s.p95AbsDelta.toFixed(3)} m`);
check('erosion is locally strong', s.maxAbsDelta > 0.35, `max|Δ|=${s.maxAbsDelta.toFixed(2)} m`);
check('both erosion and deposition zones exist', s.erodedCells > 4000 && s.depositedCells > 4000,
  `eroded=${s.erodedCells} deposited=${s.depositedCells} of ${s.gridN * s.gridN}`);
check('deposition mostly balances erosion (rest exits downwind)', Math.abs(s.netVolumeM3) < 0.55 * s.volumeMovedM3,
  `net ${s.netVolumeM3.toFixed(1)} m³ vs moved ${Math.round(s.volumeMovedM3)} m³`);
check('no cliff spikes (repose-respecting)', s.maxSlopeTan < 1.6, `maxSlopeTan=${s.maxSlopeTan.toFixed(2)}`);

// Finiteness + plausible range over the whole 320 m mesh extent.
let finite = true;
let minH = Infinity;
let maxH = -Infinity;
for (let j = 0; j <= 64; j++) {
  for (let i = 0; i <= 64; i++) {
    const x = -160 + (i / 64) * 320;
    const z = -160 + (j / 64) * 320;
    const hgt = field.heightFn(x, z);
    if (!Number.isFinite(hgt)) finite = false;
    if (hgt < minH) minH = hgt;
    if (hgt > maxH) maxH = hgt;
  }
}
check('finite everywhere on mesh extent', finite, `h range [${minH.toFixed(1)}, ${maxH.toFixed(1)}] m`);

// Worst neighbour step at real mesh resolution (radial cubic warp, 192 segs over 320 m).
const SEGS = 192;
const HALF = 160;
const warp = (u: number): number => {
  const t = u * 2 - 1;
  return HALF * (0.48 * t + 0.52 * t * t * t);
};
let worstStep = 0;
let prevRow: number[] = [];
for (let iz = 0; iz <= SEGS; iz++) {
  const z = warp(iz / SEGS);
  const row: number[] = [];
  let prevX = Infinity;
  for (let ix = 0; ix <= SEGS; ix++) {
    const x = warp(ix / SEGS);
    const hgt = field.heightFn(x, z);
    row.push(hgt);
    if (Number.isFinite(prevX)) worstStep = Math.max(worstStep, Math.abs(hgt - prevX));
    prevX = hgt;
    if (prevRow.length > 0) worstStep = Math.max(worstStep, Math.abs(hgt - prevRow[ix]));
  }
  prevRow = row;
}
check('no mesh-resolution spikes', worstStep < 4.0, `worst neighbour step ${worstStep.toFixed(2)} m at 192-seg warp grid (rim slipfaces at coarse edge cells)`);

// Ship seating: every footprint centre should sit in a plausible height band.
const seatBad: string[] = [];
const seatInfo: string[] = [];
for (const fp of DESERT_FOOTPRINTS) {
  const hgt = field.heightFn(fp.cx, fp.cz);
  seatInfo.push(`${hgt.toFixed(1)}`);
  if (!Number.isFinite(hgt) || hgt < -6 || hgt > 16) seatBad.push(`(${fp.cx},${fp.cz})=${hgt.toFixed(1)}`);
}
check('all 13 ship seats in plausible band [-6,16] m', seatBad.length === 0,
  `centres: ${seatInfo.join(' ')}${seatBad.length ? ' BAD: ' + seatBad.join(' ') : ''}`);

// Determinism: a fresh bake must reproduce identical samples.
const field2 = createDesertTerrainField(DESERT_FOOTPRINTS, { useCache: false });
let deterministic = true;
for (const [x, z] of [[0, 0], [-40, 25], [70, -35], [120, 90], [-120, -100]] as const) {
  if (field.heightFn(x, z) !== field2.heightFn(x, z)) deterministic = false;
  if (field.erosionDeltaFn(x, z) !== field2.erosionDeltaFn(x, z)) deterministic = false;
}
check('deterministic bake', deterministic, 'two cache-bypassed bakes agree bit-for-bit on probes');

console.log(`\ntotal ${(performance.now() - t0).toFixed(0)} ms — ${failures === 0 ? 'ALL CHECKS PASS' : `${failures} FAILURE(S)`}`);
process.exit(failures === 0 ? 0 : 1);
