import * as THREE from 'three';
import { MeshBatcher } from './geom';
import { MaterialLibrary, type MaterialKey } from './materials';
import { clamp, createRng, fbm2D, fbm3D, lerp, ridged2D, smootherstep, smoothstep } from './rng';
import type { HeightFn, HullFootprint } from './types';

function footprintOffset(x: number, z: number, fp: HullFootprint): number {
  const dx = x - fp.cx;
  const dz = z - fp.cz;
  const c = Math.cos(-fp.yaw);
  const s = Math.sin(-fp.yaw);
  // Local ship coords: lx = across beam, lz = along length
  const lx = dx * c - dz * s;
  const lz = dx * s + dz * c;
  const nz = lz / fp.halfLen;
  const nx = lx / fp.halfBeam;
  const dist = Math.hypot(nx * 0.88, nz * 0.92);
  if (dist > 2.8) return 0;

  // Inner trough / scour directly under & on leeward side
  const inner = 1 - smoothstep(0.65, 1.45, dist);
  // Asymmetric windward drift piled cleanly against hull flank
  const sideBias = smoothstep(-0.2, 0.95, (lx * fp.driftSide) / fp.halfBeam);
  const ring = Math.exp(-Math.pow((dist - 1.08) / 0.58, 2));
  const drift = ring * sideBias * fp.driftHeight;
  const leeScour = ring * (1 - sideBias) * -fp.scourDepth;
  return drift + leeScour - inner * fp.scourDepth * 0.35;
}

/**
 * Prevailing desert wind (unit vector in XZ). All dune orientation, the baked aeolian
 * erosion below, sand vertex tinting and the sand micro-detail shader share this regime.
 */
const DESERT_WIND_LEN = Math.hypot(0.84, 0.54);
export const DESERT_WIND = { x: 0.84 / DESERT_WIND_LEN, z: 0.54 / DESERT_WIND_LEN };
const WX = DESERT_WIND.x;
const WZ = DESERT_WIND.z;
// Secondary dune set, rotated ~24° off the primary wind.
const WX2 = WX * Math.cos(0.42) - WZ * Math.sin(0.42);
const WZ2 = WX * Math.sin(0.42) + WZ * Math.cos(0.42);

const fract01 = (v: number): number => v - Math.floor(v);

/**
 * Asymmetric barchan profile over one normalized wavelength s ∈ [0,1):
 * a long gentle windward rise that steepens to a sharp brink, then a steep
 * slipface (near angle of repose) flattening into a concave toe apron.
 */
function duneProfile(s: number, slipStart: number, slipExp: number): number {
  if (s < slipStart) {
    const w = s / slipStart;
    return 0.22 * w + 0.78 * Math.pow(w, 1.65);
  }
  const d = clamp((s - slipStart) / (1 - slipStart), 0, 1);
  return Math.pow(1 - d, slipExp);
}

/**
 * Analytic (pre-erosion) Namib-style erg: fractal-wandered, crescent-bent primary
 * barchan/transverse dunes with patch-varying wavelength/amplitude/slipface, a secondary
 * angled set in the interdune flats, seif + star arms in patchy zones, grain-flow tongues
 * scalloping slipfaces, deflation corridors where dunes die into flats, and a mega-erg rim.
 * Footprint pads/offsets are applied by the caller, not here.
 */
function desertRawBaseHeight(x: number, z: number): number {
  const u = x * WX + z * WZ;
  const v = -x * WZ + z * WX;
  const rC = Math.hypot(x - 2, z - 2);

  // Large-scale erg patchiness decides which dune species dominates locally.
  const patch = fbm2D(x * 0.0055 + 3.7, z * 0.0055 - 1.3, 3, 417);
  const patch2 = fbm2D(x * 0.011 - 6.1, z * 0.011 + 4.4, 3, 523);
  const bowl = smoothstep(20, 84, rC);
  const centerScale = lerp(0.45, 1, bowl);
  const rimScale = lerp(1, 1.35, smoothstep(55, 150, rC));

  // Interdune floor undulates broadly so troughs never share one elevation.
  let h = fbm2D(x * 0.0042 + 9.2, z * 0.0042 - 4.1, 3, 2269) * 2.6
        + fbm2D(x * 0.016, z * 0.016, 2, 2371) * 0.4;

  // --- Primary barchan / transverse set -------------------------------------
  // Fractal crest wander: mostly a function of position ALONG the crest (v),
  // slowly varying downwind (u) so neighbouring crests stay coherent.
  const wander = fbm2D(v * 0.0075, u * 0.0021, 3, 641) * 13
               + fbm2D(v * 0.035 + 13.7, u * 0.0075, 2, 751) * 2.2
               + fbm2D(v * 0.11 - 4.2, u * 0.028, 2, 853) * 0.45;
  const lamBase = clamp(52 * (1 + 0.38 * fbm2D(v * 0.009, u * 0.006, 2, 947)), 32, 88);
  // Barchan crescents: crest pushed downwind at the horns (periodic in v).
  const barchanMask = smoothstep(-0.08, 0.45, patch);
  const bendPhase = (v / (lamBase * 1.45) + 0.4 * fbm2D(v * 0.011, u * 0.005, 2, 3501)) * Math.PI * 2 + fbm2D(v * 0.009, u * 0.01, 2, 1049) * 2.6;
  const uu = u + wander + fbm2D(u * 0.011 + 5.5, v * 0.011 - 2.2, 2, 3041) * 13 + barchanMask * lamBase * 0.10 * (0.5 - 0.5 * Math.cos(bendPhase));
  const lam = clamp(lamBase * (1 + 0.14 * patch + 0.20 * barchanMask), 32, 92);

  // Deflation corridors: in patch lows the erg dies out into open flats.
  const corridor = smoothstep(-0.5, -0.02, fbm2D(x * 0.0062 - 2.4, z * 0.0062 + 6.8, 3, 1463) * 0.75 + fbm2D(x * 0.016 + 7.7, z * 0.016 - 3.9, 2, 3141) * 0.45);
  let amp = 6.6 * (0.38 + 0.85 * (0.5 + 0.5 * fbm2D(v * 0.016, u * 0.0035 + 3.1, 3, 1361)));
  amp *= centerScale * rimScale * lerp(0.22, 1, corridor);
  const crestSeg = fbm2D(v * 0.011, u * 0.0016, 2, 3300) * 0.7 + fbm2D(v * 0.005, u * 0.001, 2, 3400) * 0.5;
  amp *= lerp(0.15, 1, smoothstep(-0.7, 0.0, crestSeg));
  // Real barchans keep height/width ≲ 0.16 — cap amplitude by wavelength so a short
  // dune can never combine with a tall amplitude into a cliff.
  amp = Math.min(amp, lam * 0.16);

  const s = fract01(uu / lam);
  // Slipface run must satisfy angle of repose for this amplitude: run ≳ 1.55·amp
  // keeps crest slope ≈ amp·slipExp/run ≲ 0.85. Shorter run = steeper slip-start.
  const minRunFrac = clamp((amp * 1.55) / lam, 0.16, 0.34);
  const runFrac = clamp(0.22 - 0.07 * fbm2D(v * 0.016, u * 0.0028, 2, 1151) + 0.05 * smoothstep(0.25, 0.8, patch), minRunFrac, 0.36);
  const slipStart = 1 - runFrac;
  const slipExp = clamp(1.28 + 0.3 * fbm2D(v * 0.02 + 7.3, u * 0.004, 2, 1259), 1.0, 1.65);
  const prof = duneProfile(s, slipStart, slipExp);
  h += prof * amp;

  // Grain-flow tongues scalloping the slipface (avalanche lobes running downslope).
  let slipMask = 0;
  if (s >= slipStart) slipMask = clamp((s - slipStart) / 0.05, 0, 1) * clamp((1 - s) / 0.07, 0, 1);
  h += slipMask * amp * 0.022 * fbm2D(u * 0.02, v * 0.19, 2, 1957);

  // --- Secondary transverse set in interdune flats, angled ~24° -------------
  const u2 = x * WX2 + z * WZ2;
  const v2 = -x * WX2 + z * WX2;
  const lam2 = clamp(34 * (1 + 0.25 * patch2), 24, 48);
  const s2 = fract01((u2 + fbm2D(v2 * 0.03, u2 * 0.006, 2, 1553) * 6) / lam2);
  const prof2 = duneProfile(s2, 0.74, 1.2);
  const amp2 = 0.38 * (0.45 + 0.55 * (0.5 + 0.5 * fbm2D(x * 0.01 + 2.2, z * 0.01 - 5.5, 2, 1657))) * (0.2 + 0.8 * smoothstep(-0.1, 0.5, patch2));
  h += prof2 * amp2 * (1 - prof * 0.85) * (0.4 + 0.6 * centerScale) * (0.8 + 0.4 * smoothstep(55, 150, rC));

  // --- Seif ridges + star arms in patchy zones ------------------------------
  const seifMask = smoothstep(0.28, 0.72, patch) * (1 - bowl * 0.3);
  const seif = Math.max(0, ridged2D(v * 0.03, u * 0.0032, 3, 1751, 1.35) - 0.42);
  h += seif * 4.6 * seifMask * centerScale * rimScale;
  const starMask = smoothstep(0.45, 0.85, patch2);
  const star = Math.max(0, ridged2D((u * 0.8 + v * 0.6) * 0.02, (-u * 0.6 + v * 0.8) * 0.004, 2, 1853, 1.4) - 0.5);
  h += star * 3.4 * starMask * centerScale;

  // --- Sheet undulation, damped on slipfaces (no corduroy striping) ---------
  const sheet = fbm2D(x * 0.045, z * 0.045, 2, 2063) * 0.10 + fbm2D(x * 0.11, z * 0.11, 2, 2167) * 0.03;
  h += sheet * (1 - slipMask * 0.85) * (1 - prof * 0.3) * (0.45 + 0.55 * centerScale);

  // --- Distant mega-erg rim ---------------------------------------------------
  h += smoothstep(70, 156, rC) * (6.5 + ridged2D(x * 0.0062 + 7.1, z * 0.0062 - 3.3, 3, 2473, 1.55) * 13.5);

  // Landmark siting kept from the original composition (softened).
  h += Math.exp(-Math.pow((x + 12) / 34, 2) - Math.pow((z + 10) / 28, 2)) * 2.6;
  h -= Math.exp(-Math.pow((x - 16) / 24, 2) - Math.pow((z - 14) / 22, 2)) * 1.5;
  return h;
}

export interface DesertTerrainStats {
  gridN: number;
  cellSize: number;
  iterations: number;
  meanAbsDelta: number;
  p95AbsDelta: number;
  maxAbsDelta: number;
  erodedCells: number;
  depositedCells: number;
  volumeMovedM3: number;
  netVolumeM3: number;
  maxSlopeTan: number;
  bakeMs: number;
}

export interface DesertTerrainField {
  /** Final eroded height incl. geometry ripples + hull footprint drifts/scour. */
  heightFn: HeightFn;
  /** Analytic pre-erosion height incl. footprint pads (excl. ripples & footprint offsets). */
  baseHeightFn: HeightFn;
  /** Eroded minus analytic height (metres): >0 deposition, <0 erosion. */
  erosionDeltaFn: (x: number, z: number) => number;
  sampleMeta: (x: number, z: number) => { height: number; baseHeight: number; delta: number; footprint: number };
  stats: DesertTerrainStats;
}

export interface DesertTerrainFieldOptions {
  gridN?: number;
  iterations?: number;
  extentHalf?: number;
  useCache?: boolean;
}

const desertFieldCache = new Map<string, DesertTerrainField>();

/**
 * Builds the desert terrain as a baked aeolian erosion simulation on a wind-aligned
 * grid: the analytic erg is sampled onto (u,v) cells, then swept repeatedly with a
 * Werner-style saltation-load model — each across-wind row streams downwind carrying
 * a sediment load that picks up sand on exposed windward faces/crests and drops it in
 * lee shadow (building slipface aprons), plus gentle row-coherence diffusion and
 * angle-of-repose (34°) talus relaxation. Some load exits the downwind edge, as real
 * saltation does. The result is what ships and props sit on, so sand visibly migrated
 * downwind instead of being a static sine pattern.
 */
export function createDesertTerrainField(
  footprints: HullFootprint[],
  options: DesertTerrainFieldOptions = {},
): DesertTerrainField {
  const gridN = options.gridN ?? 297;
  const iterations = options.iterations ?? 22;
  const extentHalf = options.extentHalf ?? 204;
  const cacheKey = `${gridN}|${iterations}|${extentHalf}|` + footprints
    .map((fp) => [fp.cx, fp.cz, fp.yaw, fp.halfLen, fp.halfBeam, fp.scourDepth, fp.driftHeight, fp.driftSide].join(','))
    .join(';');
  if (options.useCache !== false) {
    const hit = desertFieldCache.get(cacheKey);
    if (hit) return hit;
  }

  const bakeStart = performance.now();

  // Footprint pads: blend the analytic erg toward each hull's centre elevation so no
  // sharp crest spears a hull; footprintOffset (drifts/scour) is added later, post-erosion.
  const padCenters = footprints.map((fp) => ({ fp, h: desertRawBaseHeight(fp.cx, fp.cz) }));
  const baseHeightFn: HeightFn = (x, z) => {
    let h = desertRawBaseHeight(x, z);
    for (const { fp, h: hc } of padCenters) {
      const dx = x - fp.cx;
      const dz = z - fp.cz;
      const c = Math.cos(-fp.yaw);
      const sn = Math.sin(-fp.yaw);
      const lx = dx * c - dz * sn;
      const lz = dx * sn + dz * c;
      const dist = Math.hypot((lx / fp.halfBeam) * 0.88, (lz / fp.halfLen) * 0.92);
      if (dist >= 2.1) continue;
      const pad = 0.5 * Math.exp(-(dist * dist) / 1.3225) * (1 - smoothstep(1.3, 2.1, dist));
      h = lerp(h, hc, pad);
    }
    return h;
  };

  // --- Bake the analytic erg onto a WIND-ALIGNED grid -------------------------
  // Axes: iu along wind (u, downwind +), iv across wind (v). Erosion streams downwind
  // in this frame, so reshaping stays coherent along saltation paths instead of
  // churning cell-to-cell in world axes.
  const N = gridN;
  const HALFUV = extentHalf;
  const CELL = (2 * HALFUV) / (N - 1);
  const count = N * N;
  const baseGrid = new Float32Array(count);
  const hGrid = new Float32Array(count);
  const erodibility = new Float32Array(count);
  const edgeFade = new Float32Array(count);
  for (let iv = 0; iv < N; iv++) {
    for (let iu = 0; iu < N; iu++) {
      const idx = iv * N + iu;
      const u = -HALFUV + iu * CELL;
      const v = -HALFUV + iv * CELL;
      const x = WX * u - WZ * v;
      const z = WZ * u + WX * v;
      const b = baseHeightFn(x, z);
      baseGrid[idx] = b;
      hGrid[idx] = b;
      erodibility[idx] = 0.82 + 0.36 * (0.5 + 0.5 * fbm2D(x * 0.018 + 11, z * 0.018 - 7, 2, 2681));
      const bd = Math.min(iu, iv, N - 1 - iu, N - 1 - iv);
      edgeFade[idx] = smoothstep(0, 14, bd);
    }
  }

  const sampleCell = (arr: Float32Array, fu: number, fv: number): number => {
    const ci = clamp(fu, 0, N - 1);
    const cj = clamp(fv, 0, N - 1);
    const i0 = Math.floor(ci);
    const j0 = Math.floor(cj);
    const i1 = Math.min(i0 + 1, N - 1);
    const j1 = Math.min(j0 + 1, N - 1);
    const tx = ci - i0;
    const tz = cj - j0;
    const a = arr[j0 * N + i0];
    const b = arr[j0 * N + i1];
    const c = arr[j1 * N + i0];
    const d = arr[j1 * N + i1];
    return lerp(lerp(a, b, tx), lerp(c, d, tx), tz);
  };

  // --- Aeolian saltation sweeps (Werner-style shadow + load transport) --------
  const TAN_SHADOW = Math.tan((32 * Math.PI) / 180);
  const QMAX = 1.0;
  const QSUPPLY = 0.35;
  const PICKUP = 0.07;
  const DEPOSIT = 0.18;
  const maxReposeDrop = Math.tan((34 * Math.PI) / 180) * CELL;
  const dh = new Float32Array(count);

  for (let iter = 0; iter < iterations; iter++) {
    // Stream each across-wind row downwind carrying a saltation load q.
    for (let iv = 1; iv < N - 1; iv++) {
      let q = QSUPPLY;
      let surf = -Infinity; // upwind shadow surface height at current u
      for (let iu = 1; iu < N - 1; iu++) {
        const idx = iv * N + iu;
        const fade = edgeFade[idx];
        if (fade <= 0) { q = QSUPPLY; surf = -Infinity; continue; }
        surf -= TAN_SHADOW * CELL;
        const hc = hGrid[idx];
        if (surf > hc + 0.02) {
          // Lee shadow: load drops out, building slipface aprons / filling troughs.
          const depth = clamp((surf - hc) / (2.2 * CELL), 0, 1);
          const dep = DEPOSIT * q * (0.25 + 0.75 * depth) * fade;
          hGrid[idx] = hc + dep;
          q = Math.max(0, q - dep);
        } else {
          // Exposed sand: pickup, strongest on windward faces and at crests.
          const hPrev = hGrid[idx - 1];
          const hNext = hGrid[idx + 1];
          const rising = clamp((hc - hPrev) / CELL, 0, 0.8);
          const crestBonus = hc >= hPrev && hc >= hNext ? 0.7 : 0;
          let pick = PICKUP * erodibility[idx] * (1 - q / QMAX) * (0.05 + 2.0 * rising + crestBonus) * fade;
          pick = Math.min(pick, QMAX - q);
          if (pick > 0) {
            hGrid[idx] = hc - pick;
            q += pick;
          }
        }
        const hNow = hGrid[idx];
        if (hNow > surf) surf = hNow;
      }
    }
    // Gentle cross-wind (rows) + along-wind Jacobi diffusion keeps rows coherent.
    dh.fill(0);
    for (let iv = 1; iv < N - 1; iv++) {
      for (let iu = 1; iu < N - 1; iu++) {
        const idx = iv * N + iu;
        const hc = hGrid[idx];
        dh[idx] = (0.06 * (hGrid[idx - N] + hGrid[idx + N] - 2 * hc)
                 + 0.02 * (hGrid[idx - 1] + hGrid[idx + 1] - 2 * hc)) * edgeFade[idx];
      }
    }
    for (let iv = 1; iv < N - 1; iv++) {
      for (let iu = 1; iu < N - 1; iu++) {
        const idx = iv * N + iu;
        hGrid[idx] += dh[idx];
      }
    }
    // Angle-of-repose talus relaxation (sand avalanches above ~34°): one pass per
    // sweep, plus extra passes after the final sweep below.
    {
      for (let pass = 0; pass < 1; pass++) {
        for (let iv = 1; iv < N - 1; iv++) {
          for (let iu = 1; iu < N - 1; iu++) {
            const idx = iv * N + iu;
            let worst = -1;
            let worstDrop = maxReposeDrop;
            const n1 = idx - 1, n2 = idx + 1, n3 = idx - N, n4 = idx + N;
            const d1 = hGrid[idx] - hGrid[n1]; if (d1 > worstDrop) { worstDrop = d1; worst = n1; }
            const d2 = hGrid[idx] - hGrid[n2]; if (d2 > worstDrop) { worstDrop = d2; worst = n2; }
            const d3 = hGrid[idx] - hGrid[n3]; if (d3 > worstDrop) { worstDrop = d3; worst = n3; }
            const d4 = hGrid[idx] - hGrid[n4]; if (d4 > worstDrop) { worstDrop = d4; worst = n4; }
            if (worst >= 0) {
              const move = (worstDrop - maxReposeDrop) * 0.22 * edgeFade[idx];
              hGrid[idx] -= move;
              hGrid[worst] += move;
            }
          }
        }
      }
    }
  }

  // Final repose settling so no analytic slipface survives steeper than ~34°.
  for (let pass = 0; pass < 6; pass++) {
    for (let iv = 1; iv < N - 1; iv++) {
      for (let iu = 1; iu < N - 1; iu++) {
        const idx = iv * N + iu;
        let worst = -1;
        let worstDrop = maxReposeDrop;
        const n1 = idx - 1, n2 = idx + 1, n3 = idx - N, n4 = idx + N;
        const d1 = hGrid[idx] - hGrid[n1]; if (d1 > worstDrop) { worstDrop = d1; worst = n1; }
        const d2 = hGrid[idx] - hGrid[n2]; if (d2 > worstDrop) { worstDrop = d2; worst = n2; }
        const d3 = hGrid[idx] - hGrid[n3]; if (d3 > worstDrop) { worstDrop = d3; worst = n3; }
        const d4 = hGrid[idx] - hGrid[n4]; if (d4 > worstDrop) { worstDrop = d4; worst = n4; }
        if (worst >= 0) {
          const move = (worstDrop - maxReposeDrop) * 0.3 * edgeFade[idx];
          hGrid[idx] -= move;
          hGrid[worst] += move;
        }
      }
    }
  }

  // --- Delta grid + stats (restricted to the world square the mesh covers) -----
  const deltaGrid = new Float32Array(count);
  const absDeltas: number[] = [];
  let sumAbs = 0;
  let sumDelta = 0;
  let statCells = 0;
  let maxAbs = 0;
  let erodedCells = 0;
  let depositedCells = 0;
  let maxSlopeTan = 0;
  for (let iv = 0; iv < N; iv++) {
    for (let iu = 0; iu < N; iu++) {
      const idx = iv * N + iu;
      const d = hGrid[idx] - baseGrid[idx];
      deltaGrid[idx] = d;
      const u = -HALFUV + iu * CELL;
      const v = -HALFUV + iv * CELL;
      const x = WX * u - WZ * v;
      const z = WZ * u + WX * v;
      if (Math.abs(x) > 176 || Math.abs(z) > 176) continue;
      statCells++;
      const ad = Math.abs(d);
      absDeltas.push(ad);
      sumAbs += ad;
      sumDelta += d;
      if (ad > maxAbs) maxAbs = ad;
      if (d < -0.02) erodedCells++;
      else if (d > 0.02) depositedCells++;
      if (iu > 0 && iu < N - 1 && iv > 0 && iv < N - 1) {
        const gu = (hGrid[idx + 1] - hGrid[idx - 1]) / (2 * CELL);
        const gv = (hGrid[idx + N] - hGrid[idx - N]) / (2 * CELL);
        const sl = Math.hypot(gu, gv);
        if (sl > maxSlopeTan) maxSlopeTan = sl;
      }
    }
  }
  absDeltas.sort((a, b) => a - b);
  const cellArea = CELL * CELL;
  const stats: DesertTerrainStats = {
    gridN: N,
    cellSize: CELL,
    iterations,
    meanAbsDelta: sumAbs / Math.max(1, statCells),
    p95AbsDelta: absDeltas[Math.floor(0.95 * (absDeltas.length - 1))] ?? 0,
    maxAbsDelta: maxAbs,
    erodedCells,
    depositedCells,
    volumeMovedM3: sumAbs * cellArea,
    netVolumeM3: sumDelta * cellArea,
    maxSlopeTan,
    bakeMs: performance.now() - bakeStart,
  };

  const footprintSum = (x: number, z: number): number => {
    let s2 = 0;
    for (const fp of footprints) s2 += footprintOffset(x, z, fp);
    return s2;
  };

  // Eroded core height with a smooth blend back to the analytic erg outside the
  // baked wind-aligned domain (mesh corners sit in fog there).
  const coreHeight = (x: number, z: number): number => {
    const u = x * WX + z * WZ;
    const v = -x * WZ + z * WX;
    const w = smoothstep(HALFUV - 26, HALFUV - 2, Math.max(Math.abs(u), Math.abs(v)));
    if (w <= 0) return sampleCell(hGrid, (u + HALFUV) / CELL, (v + HALFUV) / CELL);
    const eroded = sampleCell(hGrid, (u + HALFUV) / CELL, (v + HALFUV) / CELL);
    if (w >= 1) return baseHeightFn(x, z);
    return lerp(eroded, baseHeightFn(x, z), w);
  };

  const heightFn: HeightFn = (x, z) => {
    const hCore = coreHeight(x, z);
    let rip = 0;
    const rC = Math.hypot(x - 2, z - 2);
    const ripFade = 1 - smoothstep(48, 115, rC);
    if (ripFade > 0) {
      // Damp ripples on steep lee slopes — slipfaces carry grain-flow stripes, not ripples.
      const sAhead = coreHeight(x + WX * 1.4, z + WZ * 1.4);
      const sBehind = coreHeight(x - WX * 1.4, z - WZ * 1.4);
      const slopeU = (sAhead - sBehind) / 2.8;
      const leeDamp = 1 - 0.75 * smoothstep(-0.28, -0.50, slopeU);
      const u = x * WX + z * WZ;
      const v = -x * WZ + z * WX;
      const warpR = fbm2D(v * 0.018, u * 0.008, 2, 2561) * 2.4;
      rip = Math.sin(u * (2 * Math.PI / 3.1) + warpR) * 0.055 * ripFade * leeDamp;
    }
    return hCore + rip + footprintSum(x, z);
  };

  const erosionDeltaFn = (x: number, z: number): number => {
    const u = x * WX + z * WZ;
    const v = -x * WZ + z * WX;
    const w = smoothstep(HALFUV - 26, HALFUV - 2, Math.max(Math.abs(u), Math.abs(v)));
    if (w >= 1) return 0;
    const d = sampleCell(deltaGrid, (u + HALFUV) / CELL, (v + HALFUV) / CELL);
    return w > 0 ? d * (1 - w) : d;
  };

  const field: DesertTerrainField = {
    heightFn,
    baseHeightFn,
    erosionDeltaFn,
    sampleMeta: (x, z) => ({
      height: heightFn(x, z),
      baseHeight: baseHeightFn(x, z),
      delta: erosionDeltaFn(x, z),
      footprint: footprintSum(x, z),
    }),
    stats,
  };
  desertFieldCache.set(cacheKey, field);
  console.info(
    `[desert terrain] aeolian bake ${stats.bakeMs.toFixed(0)} ms · moved ${Math.round(stats.volumeMovedM3)} m³ · ` +
    `mean|Δ| ${stats.meanAbsDelta.toFixed(3)} m · max|Δ| ${stats.maxAbsDelta.toFixed(2)} m · net ${stats.netVolumeM3.toFixed(1)} m³`,
  );
  return field;
}

/**
 * Eroded desert height function (compat wrapper). Ships/props sample it for seating,
 * so everything sits on the post-erosion sand surface.
 */
export function createDesertHeightFn(footprints: HullFootprint[]): HeightFn {
  return createDesertTerrainField(footprints).heightFn;
}

const SAND_BASE = new THREE.Color('#c8a374');
const SAND_LIGHT = new THREE.Color('#e3c795');
const SAND_RED = new THREE.Color('#b0825a');
const SAND_LAG = new THREE.Color('#8f7358');
const SAND_FRESH = new THREE.Color('#ecd3a4');
const sandTmpColor = new THREE.Color();

/**
 * Per-vertex sand tint (returned as multipliers on the base sand colour so the material
 * colour stays meaningful for export): broad mineral patchiness, fresh pale deposition
 * and darker coarse lag in eroded zones (straight from the erosion delta), bright windward
 * crests, grain-flow tongue striping on slipfaces, and fresh hull-drift sand.
 */
export function desertSandVertexColor(
  field: DesertTerrainField,
  x: number,
  z: number,
  nx: number,
  ny: number,
  nz: number,
): [number, number, number] {
  sandTmpColor.copy(SAND_BASE);
  const patch = fbm2D(x * 0.0085 + 31.7, z * 0.0085 - 17.9, 3, 2609);
  sandTmpColor.lerp(SAND_RED, smoothstep(0.05, 0.85, patch) * 0.38);

  const meta = field.sampleMeta(x, z);
  if (meta.delta > 0.02) sandTmpColor.lerp(SAND_FRESH, clamp(meta.delta / 0.55, 0, 1) * 0.55);
  else if (meta.delta < -0.02) sandTmpColor.lerp(SAND_LAG, clamp(-meta.delta / 0.55, 0, 1) * 0.5);
  if (meta.footprint > 0.25) sandTmpColor.lerp(SAND_FRESH, clamp(meta.footprint / 2.2, 0, 1) * 0.45);
  else if (meta.footprint < -0.2) sandTmpColor.lerp(SAND_LAG, clamp(-meta.footprint / 1.2, 0, 1) * 0.4);

  const u = x * WX + z * WZ;
  const v = -x * WZ + z * WX;
  const steep = clamp(1 - ny, 0, 1);
  const windFacing = -(nx * WX + nz * WZ);
  sandTmpColor.lerp(SAND_LIGHT, clamp(windFacing * 1.6, 0, 1) * steep * 0.45);

  // Grain-flow tongues: alternating light/dark streaks elongated along the wind.
  const leeMask = clamp((nx * WX + nz * WZ - 0.12) / 0.3, 0, 1) * clamp((steep - 0.10) / 0.18, 0, 1);
  if (leeMask > 0) {
    const streak = 0.5 + 0.5 * fbm2D(u * 0.016, v * 0.24, 2, 2813);
    sandTmpColor.lerp(streak > 0.5 ? SAND_LAG : SAND_LIGHT, leeMask * 0.4 * Math.abs(streak - 0.5) * 2);
  }

  // Fine patchiness (fades with radius as mesh cells grow) + broad tonal drift.
  const rC = Math.hypot(x - 2, z - 2);
  const microFade = 1 - smoothstep(55, 125, rC);
  const micro = 0.5 + 0.5 * fbm2D(x * 0.13 + 3.3, z * 0.13 - 8.8, 2, 2713);
  const k = (1 + (micro - 0.5) * 0.14 * microFade) * (1 + patch * 0.04);
  return [
    clamp((sandTmpColor.r / SAND_BASE.r) * k, 0.45, 1.45),
    clamp((sandTmpColor.g / SAND_BASE.g) * k, 0.45, 1.45),
    clamp((sandTmpColor.b / SAND_BASE.b) * k, 0.45, 1.45),
  ];
}

/**
 * Tiered underwater continental shelf: elevated coral reef plateau dropping off sharply
 * across a dramatic curved canyon cliff into a deep rippled silt abyss!
 */
export function createOceanHeightFn(footprints: HullFootprint[]): HeightFn {
  return (x: number, z: number): number => {
    // Curved diagonal canyon cliff edge running roughly along (z - 0.35*x = 12)
    const warp = fbm2D(x * 0.018, z * 0.018, 3, 2111) * 11;
    const cliffCoord = (z - x * 0.28) + warp;
    // Upper shelf (cliffCoord < 8) sits around y = 0..-2; deep abyssal floor (cliffCoord > 22) drops to y = -13
    const drop = smootherstep(4, 24, cliffCoord);
    let h = lerp(1.2, -12.5, drop);

    // Subtle stepped limestone reef terraces along the upper shelf
    const shelfNoise = fbm2D(x * 0.028, z * 0.028, 4, 2459) * 3.6;
    const ridge = ridged2D(x * 0.022 + 3.1, z * 0.022, 3, 2803, 1.5) * 4.4;
    h += (shelfNoise + ridge * 0.45) * (1 - drop * 0.55);

    // Raised rocky ridge on +X where the split wooden frigate sits perched
    const reefKnoll = Math.exp(-Math.pow((x - 20) / 17, 2) - Math.pow((z + 4) / 15, 2)) * 3.8;
    h += reefKnoll;

    // Steady shelf ledge under the modern freighter's stern/midships (-X, -Z)
    const freighterShelf = Math.exp(-Math.pow((x + 12) / 20, 2) - Math.pow((z + 12) / 18, 2));
    h = lerp(h, 0.8 + shelfNoise * 0.25, freighterShelf * 0.55);

    // Deep sculpted current-ripples in the silt basin
    const rCenter = Math.hypot(x, z);
    const ripple = Math.sin(x * 0.55 + z * 0.62 + warp * 0.35) * 0.14 * (1 - smoothstep(48, 105, rCenter));
    h += ripple * (0.35 + 0.65 * drop);

    // Framing distant canyon walls behind the wrecks (negative Z)
    const backWall = smoothstep(-40, -108, z) * (14 + ridged2D(x * 0.018, z * 0.018, 3, 3109, 1.6) * 16);
    h += backWall;

    // Side reef ridges far out
    const sideWall = smoothstep(68, 134, Math.abs(x)) * (8 + ridge * 1.4) * (1 - drop * 0.7);
    h += sideWall;

    for (const fp of footprints) {
      h += footprintOffset(x, z, fp);
    }
    return h;
  };
}

export function sampleNormal(heightFn: HeightFn, x: number, z: number, eps = 0.6): THREE.Vector3 {
  const hL = heightFn(x - eps, z);
  const hR = heightFn(x + eps, z);
  const hD = heightFn(x, z - eps);
  const hU = heightFn(x, z + eps);
  return new THREE.Vector3(hL - hR, 2 * eps, hD - hU).normalize();
}

/**
 * Builds a high-resolution terrain mesh with non-uniform radial density (extra-fine mesh
 * around the central shipwrecks for crisp ripples, drifts & reef edges, stretching smoothly
 * out to 320m so no floating slab border is ever visible inside atmospheric fog).
 */
export function buildTerrainMesh(
  name: string,
  heightFn: HeightFn,
  mat: THREE.MeshStandardMaterial,
  size = 320,
  segs = 176,
  materialKey: MaterialKey = 'sand_dune',
  colorFn?: (x: number, z: number, y: number, nx: number, ny: number, nz: number) => readonly [number, number, number]
): THREE.Mesh {
  const half = size * 0.5;
  const count = (segs + 1) * (segs + 1);
  const positions = new Float32Array(count * 3);
  const normals = new Float32Array(count * 3);
  const indices: number[] = [];

  // Smoothly compress spacing near origin using cubic warp
  const warpCoord = (u: number): number => {
    const s = u * 2 - 1; // [-1, 1]
    return half * (0.48 * s + 0.52 * s * s * s);
  };

  let ptr = 0;
  for (let iz = 0; iz <= segs; iz++) {
    const z = warpCoord(iz / segs);
    for (let ix = 0; ix <= segs; ix++) {
      const x = warpCoord(ix / segs);
      const y = heightFn(x, z);
      positions[ptr] = x;
      positions[ptr + 1] = y;
      positions[ptr + 2] = z;
      ptr += 3;
    }
  }

  for (let iz = 0; iz < segs; iz++) {
    for (let ix = 0; ix < segs; ix++) {
      const a = iz * (segs + 1) + ix;
      const b = a + 1;
      const c = a + (segs + 1);
      const d = c + 1;
      // CCW when viewed from +Y: (a, c, b) -> (0,0,1) x (1,0,0) = (0,1,0)
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  if (colorFn) {
    const colors = new Float32Array(count * 3);
    for (let vi = 0; vi < count; vi++) {
      const c = colorFn(
        positions[vi * 3], positions[vi * 3 + 2], positions[vi * 3 + 1],
        normals[vi * 3], normals[vi * 3 + 1], normals[vi * 3 + 2],
      );
      colors[vi * 3] = c[0];
      colors[vi * 3 + 1] = c[1];
      colors[vi * 3 + 2] = c[2];
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  }
  geo.computeBoundingSphere();
  geo.computeBoundingBox();

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = name;
  mesh.receiveShadow = true;
  mesh.castShadow = true;
  mesh.userData.materialKey = materialKey;
  return mesh;
}

/**
 * Adds a smooth angle-of-repose sand or silt drift mound (used to spill drifts organically
 * inside breached ship hulls, decks, and along windward bilges).
 */
export function addSedimentDrift(
  b: MeshBatcher,
  mat: MaterialKey,
  rx: number,
  height: number,
  rz: number,
  seed = 101
): void {
  const segs = 16;
  const rings = 6;
  const pts: { x: number; y: number; z: number }[][] = [];
  for (let j = 0; j <= rings; j++) {
    const f = j / rings;
    const row: { x: number; y: number; z: number }[] = [];
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const warp = 1 + Math.sin(a * 2 + seed) * 0.16 + Math.cos(a * 3 - seed * 0.7) * 0.09;
      const rr = f * warp;
      const dome = Math.pow(Math.max(0, 1 - f * f), 1.45) * height;
      const crest = Math.sin(a * 2 + seed * 1.3) * 0.10 * height * (1 - f) * f;
      // Tuck outer skirt cleanly deep beneath sloped terrain so no floating rim edge ever shows
      const skirtDrop = Math.pow(f, 3.0) * 1.45;
      row.push({ x: Math.cos(a) * rx * rr, y: dome + crest - skirtDrop, z: -Math.sin(a) * rz * rr });
    }
    pts.push(row);
  }
  // Smooth dome upward normals
  for (let j = 0; j < rings; j++) {
    for (let i = 0; i < segs; i++) {
      const a = pts[j][i], b0 = pts[j][i + 1], c = pts[j + 1][i + 1], d = pts[j + 1][i];
      const nOf = (p: { x: number; y: number; z: number }) => {
        const nx = p.x / (rx * rx + 0.01) * height * 1.6;
        const nz = p.z / (rz * rz + 0.01) * height * 1.6;
        const l = Math.hypot(nx, 1, nz);
        return { x: nx / l, y: 1 / l, z: nz / l };
      };
      // As j increases radially outward and i goes CCW, (d-a)x(b0-a) points +Y
      b.addSmoothQuad(mat, a, d, c, b0, nOf(a), nOf(d), nOf(c), nOf(b0));
    }
  }
}

/**
 * Generates stratified sandstone desert outcrops & talus boulder clusters avoiding
 * the immediate central hull interiors.
 */
export function buildDesertRocks(
  mats: MaterialLibrary,
  heightFn: HeightFn,
  footprints: HullFootprint[]
): THREE.Group {
  const b = new MeshBatcher();
  const rng = createRng(5501);

  const isClear = (x: number, z: number, pad: number): boolean => {
    for (const fp of footprints) {
      const dx = x - fp.cx, dz = z - fp.cz;
      const c = Math.cos(-fp.yaw), s = Math.sin(-fp.yaw);
      const lx = dx * c - dz * s, lz = dx * s + dz * c;
      if (Math.abs(lx) < fp.halfBeam + pad && Math.abs(lz) < fp.halfLen + pad) return false;
    }
    return true;
  };

  // Hero stratified flat-topped sandstone outcrops framing the expanded graveyard
  const heroRocks: Array<[number, number, number, number, number, number]> = [
    [-74, 24, 10.5, 5.2, 8.0, 0.4],
    [66, -36, 12.5, 6.0, 9.2, -0.7],
    [-34, -62, 13.5, 7.0, 9.8, 0.2],
    [58, 42, 8.8, 4.2, 6.8, 1.1],
    [-16, 56, 6.8, 2.6, 5.4, -0.5],
    [74, 8, 12.8, 6.4, 9.4, 0.85],
    [-76, -18, 14.5, 7.6, 10.8, -0.3],
    [14, -66, 11.2, 5.4, 8.6, 1.4],
  ];

  heroRocks.forEach(([x, z, rx, ry, rz, yaw], i) => {
    const y = heightFn(x, z);
    const seed = 6100 + i * 97;
    b.pushTransform([x, y - ry * 0.28, z], [(rng() - 0.5) * 0.14, yaw, (rng() - 0.5) * 0.14]);
    b.addRock(
      i % 2 === 0 ? 'rock_sandstone_warm' : 'rock_sandstone_dark',
      rx, ry, rz,
      (nx, ny, nz) => fbm3D(nx * 2.1, ny * 1.4, nz * 2.1, 3, seed) * 0.24,
      24, 16,
      0.085,
      true,
      'rock_sandstone_warm'
    );
    b.popMatrix();
  });

  // Scattered angular sandstone boulders & talus
  for (let i = 0; i < 62; i++) {
    const a = rng() * Math.PI * 2;
    const dist = 12 + Math.pow(rng(), 0.78) * 68;
    const x = Math.cos(a) * dist;
    const z = Math.sin(a) * dist;
    if (!isClear(x, z, 3.2)) continue;
    const s = 0.55 + Math.pow(rng(), 2.2) * 3.1;
    const y = heightFn(x, z);
    const seed = 7200 + i * 53;
    b.pushTransform([x, y - s * 0.26, z], [rng() * 0.4, rng() * Math.PI * 2, rng() * 0.4]);
    b.addRock(
      rng() > 0.42 ? 'rock_sandstone_warm' : 'rock_sandstone_dark',
      s * (0.9 + rng() * 0.6),
      s * (0.45 + rng() * 0.45),
      s * (0.8 + rng() * 0.6),
      (nx, ny, nz) => fbm3D(nx * 2.4, ny * 2.0, nz * 2.4, 2, seed) * 0.28,
      16, 11,
      0.055,
      rng() > 0.6
    );
    b.popMatrix();
  }

  return b.build('Desert_SandstoneOutcrops', mats);
}

/**
 * Generates dramatic underwater basalt & limestone reef cliffs, canyon pillars,
 * and algae-capped boulders framing the sunken shipwrecks.
 */
export function buildOceanRocks(
  mats: MaterialLibrary,
  heightFn: HeightFn,
  footprints: HullFootprint[]
): { group: THREE.Group; reefSpots: Array<{ x: number; y: number; z: number }> } {
  const b = new MeshBatcher();
  const rng = createRng(8801);
  const reefSpots: Array<{ x: number; y: number; z: number }> = [];

  const isClear = (x: number, z: number, pad: number): boolean => {
    for (const fp of footprints) {
      const dx = x - fp.cx, dz = z - fp.cz;
      const c = Math.cos(-fp.yaw), s = Math.sin(-fp.yaw);
      const lx = dx * c - dz * s, lz = dx * s + dz * c;
      if (Math.abs(lx) < fp.halfBeam + pad && Math.abs(lz) < fp.halfLen + pad) return false;
    }
    return true;
  };

  // Dramatic canyon rim buttresses & rocky crags framing the expanded 9-ship abyssal graveyard
  const crags: Array<[number, number, number, number, number, number]> = [
    [-58, 12, 8.2, 5.6, 7.0, 0.3],
    [62, 14, 9.8, 7.0, 8.0, -0.2],
    [56, -38, 11.2, 7.8, 8.6, 0.6],
    [-66, -24, 12.4, 8.8, 9.8, -0.8],
    [-16, -54, 13.0, 9.2, 9.6, 0.4],
    [18, -56, 10.5, 7.4, 8.4, 1.2],
    [-60, 40, 10.2, 6.6, 8.4, -0.4],
    [64, 34, 10.8, 7.2, 8.8, 0.7],
    [-12, 52, 6.8, 4.0, 5.6, 0.1],
    [38, 46, 6.8, 4.2, 5.8, -0.6],
    [21, -5, 5.4, 3.6, 4.8, 0.5], // rocky pinnacle right beneath the split frigate!
  ];

  crags.forEach(([x, z, rx, ry, rz, yaw], i) => {
    const y = heightFn(x, z);
    const seed = 9300 + i * 89;
    b.pushTransform([x, y - ry * 0.25, z], [(rng() - 0.5) * 0.2, yaw, (rng() - 0.5) * 0.2]);
    b.addRock(
      i % 2 === 0 ? 'rock_basalt' : 'rock_limestone',
      rx, ry, rz,
      (nx, ny, nz) => fbm3D(nx * 2.2, ny * 1.6, nz * 2.2, 3, seed) * 0.28,
      24, 16,
      0.08,
      i % 3 === 0,
      'rock_moss_cap'
    );
    b.popMatrix();
    if (i < 10) {
      for (let k = 0; k < 4; k++) {
        const a = rng() * Math.PI * 2;
        const rr = rng() * Math.min(rx, rz) * 0.55;
        reefSpots.push({ x: x + Math.cos(a) * rr, y: y + ry * 0.52, z: z + Math.sin(a) * rr });
      }
    }
  });

  // Scattered reef boulders
  for (let i = 0; i < 72; i++) {
    const a = rng() * Math.PI * 2;
    const dist = 10 + Math.pow(rng(), 0.75) * 56;
    const x = Math.cos(a) * dist;
    const z = Math.sin(a) * dist;
    if (!isClear(x, z, 3.5)) continue;
    // Keep foreground establishing corridor clear
    if (x > 2 && x < 20 && z > 10 && z < 32) continue;
    const s = 0.65 + Math.pow(rng(), 2.0) * 3.0;
    const y = heightFn(x, z);
    const seed = 10400 + i * 61;
    b.pushTransform([x, y - s * 0.25, z], [rng() * 0.5, rng() * Math.PI * 2, rng() * 0.5]);
    b.addRock(
      rng() > 0.45 ? 'rock_limestone' : 'rock_basalt',
      s * (0.9 + rng() * 0.65),
      s * (0.55 + rng() * 0.55),
      s * (0.8 + rng() * 0.65),
      (nx, ny, nz) => fbm3D(nx * 2.5, ny * 2.2, nz * 2.5, 2, seed) * 0.26,
      16, 11,
      0.045,
      false,
      rng() > 0.4 ? 'rock_moss_cap' : undefined
    );
    b.popMatrix();
    if (s > 1.3 && reefSpots.length < 75) {
      reefSpots.push({ x, y: y + s * 0.38, z });
    }
  }

  return { group: b.build('Ocean_ReefFormations', mats), reefSpots };
}

/** Smooth circular turntable studio plinth for isolated AAA ship inspection. */
export function buildStudioPlinth(mats: MaterialLibrary, radius = 38): THREE.Group {
  const b = new MeshBatcher();
  b.addCylinder('studio_floor', radius, radius + 1.2, 0.8, 64, 0, -0.4, 0);
  b.pushTransform([0, 0.02, 0]);
  b.addTorus('studio_ring', radius * 0.94, 0.14, 64, 8);
  b.addTorus('studio_ring', radius * 0.62, 0.06, 56, 6);
  b.addTorus('studio_ring', radius * 0.30, 0.05, 40, 6);
  b.popMatrix();
  return b.build('Studio_Plinth', mats, false, true);
}
