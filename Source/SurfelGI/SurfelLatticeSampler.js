/*====================================================================================================================================
                                                       SURFELLATTICESAMPLER.JS
====================================================================================================================================*/
// Surface-Complete 3D Voxel-Normal Lattice Surfel Sampler (finest LOD level of the adaptive surfel hierarchy).
//
// Every non-glass, non-sky triangle is subdivided finer than the target spacing `h` and its sub-samples are bucketed into
// (voxel of size h, signed-axis normal) bins. Each bin becomes one area-weighted surfel, so large flat/curved panels
// (cyclorama cove, doors, hood, roof, floor) are tiled into a crystal-regular lattice while tiny bevel/spoke/pipe
// triangles coalesce cleanly (capped at `maxPerVoxel` orientations per voxel so 1cm tubes never pile up surfels).

import { MaterialFlag } from "../Levels/StudioMaterialPalette.js";

// Hard cap on per-triangle subdivision (nSub^2 sub-samples) so 40m floor quads still sample a 0.24m lattice densely.
const MaxTriangleSubdivision = 420;

export function normalBucket6(nx, ny, nz) {
  const ax = Math.abs(nx);
  const ay = Math.abs(ny);
  const az = Math.abs(nz);
  if (ax >= ay && ax >= az) return nx >= 0.0 ? 0 : 1;
  if (ay >= ax && ay >= az) return ny >= 0.0 ? 2 : 3;
  return nz >= 0.0 ? 4 : 5;
}

/**
 * Tiles the triangle range [startTri .. startTri + triCount) onto a surface lattice of spacing `spacing`.
 * Returns [{ lx, ly, lz, lnx, lny, lnz, area, rawSlot }] (area = covered surface area in m^2, used as LOD merge weight).
 */
export function generateLatticeSurfelsForRange({ mesh, startTri, triCount, materialsList, spacing, maxPerVoxel = 6 }) {
  const pos = mesh.positions;
  const nrm = mesh.normals;
  const voxelMap = new Map();
  const invH = 1.0 / spacing;
  const subStep = spacing * 0.68;

  for (let t = startTri; t < startTri + triCount; t++) {
    const slot = mesh.materialSlots[t];
    const mat = slot < materialsList.length ? materialsList[slot] : null;
    if (mat && (mat.flags & (MaterialFlag.SkyDome | MaterialFlag.ThinDielectric))) {
      continue;
    }

    const p = t * 9;
    const ax = pos[p],     ay = pos[p + 1], az = pos[p + 2];
    const bx = pos[p + 3], by = pos[p + 4], bz = pos[p + 5];
    const cx = pos[p + 6], cy = pos[p + 7], cz = pos[p + 8];

    const e1x = bx - ax, e1y = by - ay, e1z = bz - az;
    const e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
    const e3x = cx - bx, e3y = cy - by, e3z = cz - bz;

    const gx = e1y * e2z - e1z * e2y;
    const gy = e1z * e2x - e1x * e2z;
    const gz = e1x * e2y - e1y * e2x;
    const triArea = 0.5 * Math.hypot(gx, gy, gz);
    if (triArea <= 1e-7) continue;

    const invG = 1.0 / Math.max(1e-9, 2.0 * triArea);
    const fnx = gx * invG, fny = gy * invG, fnz = gz * invG;

    const maxEdge = Math.max(Math.hypot(e1x, e1y, e1z), Math.hypot(e2x, e2y, e2z), Math.hypot(e3x, e3y, e3z));
    const nSub = Math.min(MaxTriangleSubdivision, Math.max(1, Math.ceil(maxEdge / subStep)));
    const sampleWeight = triArea / (nSub * nSub);

    const an0 = nrm[p],     an1 = nrm[p + 1], an2 = nrm[p + 2];
    const bn0 = nrm[p + 3], bn1 = nrm[p + 4], bn2 = nrm[p + 5];
    const cn0 = nrm[p + 6], cn1 = nrm[p + 7], cn2 = nrm[p + 8];

    for (let i = 0; i < nSub; i++) {
      for (let j = 0; j < nSub - i; j++) {
        const passes = (i + j < nSub - 1) ? 2 : 1;
        for (let pass = 0; pass < passes; pass++) {
          const u = (i + (pass === 0 ? 1.0 / 3.0 : 2.0 / 3.0)) / nSub;
          const v = (j + (pass === 0 ? 1.0 / 3.0 : 2.0 / 3.0)) / nSub;
          const w = 1.0 - u - v;

          const sx = w * ax + u * bx + v * cx;
          const sy = w * ay + u * by + v * cy;
          const sz = w * az + u * bz + v * cz;

          let snx = w * an0 + u * bn0 + v * cn0;
          let sny = w * an1 + u * bn1 + v * cn1;
          let snz = w * an2 + u * bn2 + v * cn2;
          const snLen = Math.hypot(snx, sny, snz);
          if (snLen > 1e-5) {
            snx /= snLen; sny /= snLen; snz /= snLen;
          } else {
            snx = fnx; sny = fny; snz = fnz;
          }

          const vx = Math.floor(sx * invH) + 16384;
          const vy = Math.floor(sy * invH) + 16384;
          const vz = Math.floor(sz * invH) + 16384;
          const voxelKey = (vx * 32768 + vy) * 32768 + vz;
          const nb = normalBucket6(snx, sny, snz);

          let list = voxelMap.get(voxelKey);
          if (!list) {
            list = [];
            voxelMap.set(voxelKey, list);
          }
          let match = null;
          for (let k = 0; k < list.length; k++) {
            if (list[k].nb === nb) { match = list[k]; break; }
          }
          if (!match && list.length < maxPerVoxel) {
            match = { nb, wSum: 0, px: 0, py: 0, pz: 0, nx: 0, ny: 0, nz: 0, bestW: -1, slot };
            list.push(match);
          } else if (!match) {
            let bestDot = -2.0;
            match = list[0];
            for (let k = 0; k < list.length; k++) {
              const cand = list[k];
              const d = cand.nx * snx + cand.ny * sny + cand.nz * snz;
              if (d > bestDot) { bestDot = d; match = cand; }
            }
          }
          match.wSum += sampleWeight;
          match.px += sx * sampleWeight;
          match.py += sy * sampleWeight;
          match.pz += sz * sampleWeight;
          match.nx += snx * sampleWeight;
          match.ny += sny * sampleWeight;
          match.nz += snz * sampleWeight;
          if (sampleWeight > match.bestW) {
            match.bestW = sampleWeight;
            match.slot = slot;
          }
        }
      }
    }
  }

  const surfels = [];
  for (const list of voxelMap.values()) {
    for (let k = 0; k < list.length; k++) {
      const b = list[k];
      const invW = 1.0 / Math.max(1e-12, b.wSum);
      const nl = Math.hypot(b.nx, b.ny, b.nz) || 1.0;
      surfels.push({
        lx: b.px * invW,
        ly: b.py * invW,
        lz: b.pz * invW,
        lnx: b.nx / nl,
        lny: b.ny / nl,
        lnz: b.nz / nl,
        area: b.wSum,
        rawSlot: b.slot,
      });
    }
  }
  return surfels;
}
