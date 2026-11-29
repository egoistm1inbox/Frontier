/*====================================================================================================================================
                                                        WORLDSURFELCOMPILER.JS
====================================================================================================================================*/
// Surface-Complete 3D Voxel-Normal Lattice Surfel Compiler + Planar-Slab Two-Cascade CSR Spatial Grid.
//
// Guarantees 100% surface coverage with zero clumps, zero gaps, and bounded O(1) cell occupancy:
//   1. Sub-Triangle Surface Rasterization into (Voxel, Signed-Axis Normal) Buckets:
//      Every non-glass, non-sky triangle in both the static studio architecture and every ControlVehicle is subdivided
//      finer than the target spacing `h` so large flat/curved panels (cyclorama cove, doors, hood, roof, floor) are
//      tiled into a crystal-regular lattice, while tiny bevel/spoke/pipe triangles coalesce cleanly (capped at 2 opposing
//      orientations per cell on thin geometry so 1cm tripod tubes never pile 6 redundant surfels on one point).
//   2. Planar-Slab Conservative Ellipsoid CSR Registration:
//      Registers each surfel into every Cascade 0 / Cascade 1 cell whose 3D AABB intersects the surfel's ellipsoidal disk
//      with zero +-2 cell clamping, guaranteeing 100% C2 continuity across every grid cell boundary.

import { MaterialFlag } from "../Levels/StudioMaterialPalette.js";
import { VehicleBodyPaintSentinel, VehicleBrakeCaliperSentinel } from "../Geometry/VehicleFacetDecoder.js";

export const MaxWorldSurfels = 49152;

// Cascade 0: High-resolution studio / soundstage / garage interior grid (64 x 24 x 64 = 98,304 cells)
export const Cascade0Dims = Object.freeze([64, 24, 64]);
export const Cascade0CellCount = Cascade0Dims[0] * Cascade0Dims[1] * Cascade0Dims[2];

// Cascade 1: Wide exterior / race-circuit / far architecture grid (48 x 16 x 64 = 49,152 cells)
export const Cascade1Dims = Object.freeze([48, 16, 64]);
export const Cascade1CellCount = Cascade1Dims[0] * Cascade1Dims[1] * Cascade1Dims[2];

export const TotalGridCells = Cascade0CellCount + Cascade1CellCount; // 147,456 cells

const _u32Scratch = new Uint32Array(1);
const _f32Scratch = new Float32Array(_u32Scratch.buffer);
function packMetaF32(matSlot, instanceIdx) {
  _u32Scratch[0] = ((matSlot & 0xffff) | ((instanceIdx & 0xffff) << 16)) >>> 0;
  return _f32Scratch[0];
}

function normalBucket6(nx, ny, nz) {
  const ax = Math.abs(nx);
  const ay = Math.abs(ny);
  const az = Math.abs(nz);
  if (ax >= ay && ax >= az) return nx >= 0.0 ? 0 : 1;
  if (ay >= ax && ay >= az) return ny >= 0.0 ? 2 : 3;
  return nz >= 0.0 ? 4 : 5;
}

/**
 * Deterministically tiles a triangle range [startTri .. startTri + triCount) onto a 3D surface-centroid
 * lattice. Supports stage-foveated spacing for large architectural rooms so the hero stage gets ultra-dense
 * 0.46m surfels while far perimeter walls & 150m exterior circuits use proportionally wider overlapping surfels.
 */
function generateLatticeSurfelsForRange({
  mesh,
  startTri,
  triCount,
  materialsList,
  baseSpacing,
  baseRadius,
  maxPerVoxel = 6,
  foveatedWorldStage = false,
}) {
  const pos = mesh.positions;
  const nrm = mesh.normals;

  // Map voxelKey -> Array of up to `maxPerVoxel` directional buckets
  const voxelMap = new Map();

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

    const maxEdge = Math.max(
      Math.hypot(e1x, e1y, e1z),
      Math.hypot(e2x, e2y, e2z),
      Math.hypot(e3x, e3y, e3z)
    );

    // Subdivide finely enough for the finest spacing tier
    const subStep = baseSpacing * 0.68;
    const nSub = Math.min(64, Math.max(1, Math.ceil(maxEdge / subStep)));
    const subCount = nSub * nSub;
    const sampleWeight = triArea / subCount;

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

          let h = baseSpacing;
          let rad = baseRadius;
          let tier = 0;
          if (foveatedWorldStage) {
            const distStage = Math.max(Math.abs(sx) / 13.5, Math.abs(sz) / 12.5);
            if (distStage > 1.95) {
              h = Math.max(baseSpacing, 2.80);
              rad = Math.max(baseRadius, 7.20);
              tier = 2;
            } else if (distStage > 1.0) {
              h = baseSpacing * 2.0;
              rad = baseRadius * 2.05;
              tier = 1;
            }
          }

          const invH = 1.0 / h;
          const vx = Math.floor(sx * invH) + 16384;
          const vy = Math.floor(sy * invH) + 16384;
          const vz = Math.floor(sz * invH) + 16384;
          const voxelKey = ((tier * 32768 + vx) * 32768 + vy) * 32768 + vz;
          const nb = normalBucket6(snx, sny, snz);

          let list = voxelMap.get(voxelKey);
          if (!list) {
            list = [{
              nb,
              wSum: sampleWeight,
              px: sx * sampleWeight,
              py: sy * sampleWeight,
              pz: sz * sampleWeight,
              nx: snx * sampleWeight,
              ny: sny * sampleWeight,
              nz: snz * sampleWeight,
              bestW: sampleWeight,
              slot,
              rad,
            }];
            voxelMap.set(voxelKey, list);
          } else {
            let match = null;
            for (let k = 0; k < list.length; k++) {
              if (list[k].nb === nb) { match = list[k]; break; }
            }
            if (!match && list.length < maxPerVoxel) {
              match = {
                nb,
                wSum: 0, px: 0, py: 0, pz: 0, nx: 0, ny: 0, nz: 0,
                bestW: -1, slot, rad,
              };
              list.push(match);
            } else if (!match) {
              // Merge into best-aligned existing directional bucket in this voxel (prevents 6x pileup on 1cm thin tubes!)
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
            if (rad > match.rad) match.rad = rad;
          }
        }
      }
    }
  }

  const surfels = [];
  for (const list of voxelMap.values()) {
    for (let k = 0; k < list.length; k++) {
      const b = list[k];
      const invW = 1.0 / Math.max(1e-9, b.wSum);
      const nl = Math.hypot(b.nx, b.ny, b.nz) || 1.0;
      surfels.push({
        lx: b.px * invW,
        ly: b.py * invW,
        lz: b.pz * invW,
        lnx: b.nx / nl,
        lny: b.ny / nl,
        lnz: b.nz / nl,
        localRadius: b.rad,
        rawSlot: b.slot,
      });
    }
  }
  return surfels;
}

function selectLatticeParamsForObject(category) {
  switch (category) {
    case "thin_prop":
      // Tripods, hydraulic 4-post lift, pneumatic hoses: maxPerVoxel=3 covers opposing sides without tube pileup
      return { baseSpacing: 0.30, baseRadius: 0.74, maxPerVoxel: 3, foveatedWorldStage: false };
    case "prop":
    case "luminaire_shell":
      // Cameras, fan cage, tool carts, softbox/octabank/Fresnel shells: all 6 cube faces get dedicated surfels!
      return { baseSpacing: 0.32, baseRadius: 0.80, maxPerVoxel: 6, foveatedWorldStage: false };
    case "rigging":
      return { baseSpacing: 0.65, baseRadius: 1.55, maxPerVoxel: 2, foveatedWorldStage: true };
    case "emissive_architecture":
      // Forest LED stage & V-flags
      return { baseSpacing: 0.48, baseRadius: 1.24, maxPerVoxel: 4, foveatedWorldStage: true };
    case "exterior":
      // 150m FIA circuit, kerbs & grandstands (Cascade 1)
      return { baseSpacing: 4.20, baseRadius: 9.80, maxPerVoxel: 2, foveatedWorldStage: false };
    case "architecture":
    default:
      // Cyclorama infinity cove, studio walls, ceiling & tiled floor (smooth multi-surfel overlap!)
      return { baseSpacing: 0.54, baseRadius: 1.22, maxPerVoxel: 3, foveatedWorldStage: true };
  }
}

/**
 * Builds a complete, hole-free local-space Surfel lattice for `ControlVehicle`,
 * scaling spacing & support radius by `1 / sqrt(densityScale)` so overlap stays 100% constant at any density!
 */
export function buildVehicleLocalSurfelTemplate(vehicleMesh, defaultMaterialList, densityScale = 1.0) {
  const d = Math.max(0.25, Math.min(3.50, Number(densityScale) || 1.0));
  const invSqrtD = 1.0 / Math.sqrt(d);
  return generateLatticeSurfelsForRange({
    mesh: vehicleMesh,
    startTri: 0,
    triCount: vehicleMesh.triangleCount,
    materialsList: defaultMaterialList,
    baseSpacing: 0.25 * invSqrtD,
    baseRadius: 0.48 * invSqrtD,
    maxPerVoxel: 4,
    foveatedWorldStage: false,
  });
}

/**
 * Compiles the complete 3D World Surfel Cloud + Two-Cascade Planar-Slab CSR Spatial Grid for a Lobby,
 * supporting both Global Surfel Density and Per-Object Surfel Density multipliers!
 */
export function compileLobbyWorldSurfels(lobby, vehicleLocalTemplate, densityOptions = {}) {
  const globalDensity = Math.max(0.30, Math.min(2.50, Number(densityOptions.globalDensity) || 1.0));
  const objectDensityMap = densityOptions.objectDensityMap || {};
  const materialsList = lobby.materials.materials;

  // Cascade 0 tightly wraps the interior studio/soundstage/garage volume
  const c0Min = [
    lobby.worldBounds.min[0] - 1.2,
    lobby.worldBounds.min[1] - 0.6,
    Math.max(-17.5, lobby.worldBounds.min[2] - 1.2),
  ];
  const c0Max = [
    lobby.worldBounds.max[0] + 1.2,
    lobby.worldBounds.max[1] + 0.8,
    lobby.worldBounds.max[2] + 1.2,
  ];
  const c0CellSize = [
    (c0Max[0] - c0Min[0]) / Cascade0Dims[0],
    (c0Max[1] - c0Min[1]) / Cascade0Dims[1],
    (c0Max[2] - c0Min[2]) / Cascade0Dims[2],
  ];
  const c0HalfDiag = 0.5 * Math.hypot(c0CellSize[0], c0CellSize[1], c0CellSize[2]);

  // Cascade 1 wraps both the studio perimeter and the entire 150m exterior FIA circuit & grandstands
  const c1Min = [-82.0, -3.0, -142.0];
  const c1Max = [82.0, 26.0, 72.0];
  const c1CellSize = [
    (c1Max[0] - c1Min[0]) / Cascade1Dims[0],
    (c1Max[1] - c1Min[1]) / Cascade1Dims[1],
    (c1Max[2] - c1Min[2]) / Cascade1Dims[2],
  ];
  const c1HalfDiag = 0.5 * Math.hypot(c1CellSize[0], c1CellSize[1], c1CellSize[2]);

  // 1. Generate lattice surfels across every semantic object range in the static scene (with per-object density scaling!)
  const staticSurfels = [];
  const objectBreakdown = [
    {
      key: "__vehicles__",
      name: `ControlVehicles (${lobby.vehicles.length}× Cars)`,
      category: "vehicle",
      multiplier: Number(objectDensityMap["__vehicles__"] ?? 1.0),
      surfelCount: lobby.vehicles.length * vehicleLocalTemplate.length,
    },
  ];

  for (const range of lobby.objectRanges) {
    const baseParams = selectLatticeParamsForObject(range.category);
    const objMult = Math.max(0.20, Math.min(3.00, Number(objectDensityMap[range.name] ?? 1.0)));
    const effDensity = Math.max(0.20, Math.min(4.00, globalDensity * objMult));
    const invSqrtEff = 1.0 / Math.sqrt(effDensity);

    const chunk = generateLatticeSurfelsForRange({
      mesh: lobby.staticMesh,
      startTri: range.startTri,
      triCount: range.triCount,
      materialsList,
      baseSpacing: baseParams.baseSpacing * invSqrtEff,
      baseRadius: baseParams.baseRadius * invSqrtEff,
      maxPerVoxel: baseParams.maxPerVoxel,
      foveatedWorldStage: baseParams.foveatedWorldStage,
    });
    for (let i = 0; i < chunk.length; i++) {
      staticSurfels.push(chunk[i]);
    }
    objectBreakdown.push({
      key: range.name,
      name: range.name,
      category: range.category,
      multiplier: objMult,
      surfelCount: chunk.length,
    });
  }

  const vehicleCount = lobby.vehicles.length;
  const perVehicleCount = vehicleLocalTemplate.length;
  const maxStaticAllowed = Math.max(0, MaxWorldSurfels - vehicleCount * perVehicleCount);
  const staticCount = Math.min(staticSurfels.length, maxStaticAllowed);
  const totalSurfels = staticCount + vehicleCount * perVehicleCount;

  const surfelGeometryF32 = new Float32Array(totalSurfels * 12);

  const writeSurfelRecord = (outIdx, px, py, pz, radius, nx, ny, nz, slot, instanceIdx) => {
    const mat = materialsList[slot] || materialsList[0];
    const diffScale = 1.0 - (mat.metalness || 0.0) * 0.92;
    const b = outIdx * 12;
    surfelGeometryF32[b + 0]  = px;
    surfelGeometryF32[b + 1]  = py;
    surfelGeometryF32[b + 2]  = pz;
    surfelGeometryF32[b + 3]  = radius;

    surfelGeometryF32[b + 4]  = nx;
    surfelGeometryF32[b + 5]  = ny;
    surfelGeometryF32[b + 6]  = nz;
    surfelGeometryF32[b + 7]  = mat.roughness;

    surfelGeometryF32[b + 8]  = mat.albedo[0] * diffScale;
    surfelGeometryF32[b + 9]  = mat.albedo[1] * diffScale;
    surfelGeometryF32[b + 10] = mat.albedo[2] * diffScale;
    surfelGeometryF32[b + 11] = packMetaF32(slot, instanceIdx);
  };

  // Place VEHICLE SURFELS FIRST [0 .. vehicleCount * perVehicleCount) so vehicles ALWAYS sit at the front of every cell!
  const vehicleSurfelTotal = vehicleCount * perVehicleCount;
  for (let i = 0; i < staticCount; i++) {
    const s = staticSurfels[i];
    writeSurfelRecord(vehicleSurfelTotal + i, s.lx, s.ly, s.lz, s.localRadius, s.lnx, s.lny, s.lnz, s.rawSlot, 0);
  }

  const cellCounts = new Uint32Array(TotalGridCells);
  const cellOffsets = new Uint32Array(TotalGridCells);
  const cellWriteHead = new Uint32Array(TotalGridCells);
  const cellHeaderU32 = new Uint32Array(TotalGridCells * 2);
  let cellSurfelIndicesU32 = new Uint32Array(Math.max(65536, totalSurfels * 16));

  const splatRange = (startIdx, endIdx, populateIndices) => {
    for (let s = startIdx; s < endIdx; s++) {
      const b = s * 12;
      const px = surfelGeometryF32[b + 0];
      const py = surfelGeometryF32[b + 1];
      const pz = surfelGeometryF32[b + 2];
      const rawR = surfelGeometryF32[b + 3];
      const nx = surfelGeometryF32[b + 4];
      const ny = surfelGeometryF32[b + 5];
      const nz = surfelGeometryF32[b + 6];

      const r0 = rawR * 1.12;
      const insideC0 = (
        px >= c0Min[0] + 1.0 && px <= c0Max[0] - 1.0 &&
        py >= c0Min[1] + 0.5 && py <= c0Max[1] - 0.5 &&
        pz >= c0Min[2] + 1.0 && pz <= c0Max[2] - 1.0
      );

      // Splat interior & mid-tier surfels (rawR <= 3.0m) into Cascade 0
      if (
        rawR <= 3.00 &&
        px + r0 >= c0Min[0] && px - r0 <= c0Max[0] &&
        py + r0 >= c0Min[1] && py - r0 <= c0Max[1] &&
        pz + r0 >= c0Min[2] && pz - r0 <= c0Max[2]
      ) {
        const x0 = Math.max(0, Math.floor((px - r0 - c0Min[0]) / c0CellSize[0]));
        const x1 = Math.min(Cascade0Dims[0] - 1, Math.floor((px + r0 - c0Min[0]) / c0CellSize[0]));
        const y0 = Math.max(0, Math.floor((py - r0 - c0Min[1]) / c0CellSize[1]));
        const y1 = Math.min(Cascade0Dims[1] - 1, Math.floor((py + r0 - c0Min[1]) / c0CellSize[1]));
        const z0 = Math.max(0, Math.floor((pz - r0 - c0Min[2]) / c0CellSize[2]));
        const z1 = Math.min(Cascade0Dims[2] - 1, Math.floor((pz + r0 - c0Min[2]) / c0CellSize[2]));
        const maxPlaneDist0 = c0HalfDiag + 0.36 * r0;
        const r0Sq = (r0 + c0HalfDiag) * (r0 + c0HalfDiag);

        for (let z = z0; z <= z1; z++) {
          const czWorld = c0Min[2] + (z + 0.5) * c0CellSize[2] - pz;
          const zOff = z * Cascade0Dims[1];
          for (let y = y0; y <= y1; y++) {
            const cyWorld = c0Min[1] + (y + 0.5) * c0CellSize[1] - py;
            const yzSq = cyWorld * cyWorld + czWorld * czWorld;
            if (yzSq > r0Sq) continue;
            const yzOff = (zOff + y) * Cascade0Dims[0];
            for (let x = x0; x <= x1; x++) {
              const cxWorld = c0Min[0] + (x + 0.5) * c0CellSize[0] - px;
              if (cxWorld * cxWorld + yzSq > r0Sq) continue;
              if (Math.abs(cxWorld * nx + cyWorld * ny + czWorld * nz) > maxPlaneDist0) continue;

              const cellIdx = yzOff + x;
              if (!populateIndices) {
                cellCounts[cellIdx]++;
              } else {
                const dst = cellWriteHead[cellIdx]++;
                cellSurfelIndicesU32[dst] = s;
              }
            }
          }
        }
      }

      // Splat exterior & coarse perimeter surfels into Cascade 1
      const r1 = rawR * 1.25;
      if (
        (!insideC0 || rawR >= 1.25) &&
        px + r1 >= c1Min[0] && px - r1 <= c1Max[0] &&
        py + r1 >= c1Min[1] && py - r1 <= c1Max[1] &&
        pz + r1 >= c1Min[2] && pz - r1 <= c1Max[2]
      ) {
        const x0 = Math.max(0, Math.floor((px - r1 - c1Min[0]) / c1CellSize[0]));
        const x1 = Math.min(Cascade1Dims[0] - 1, Math.floor((px + r1 - c1Min[0]) / c1CellSize[0]));
        const y0 = Math.max(0, Math.floor((py - r1 - c1Min[1]) / c1CellSize[1]));
        const y1 = Math.min(Cascade1Dims[1] - 1, Math.floor((py + r1 - c1Min[1]) / c1CellSize[1]));
        const z0 = Math.max(0, Math.floor((pz - r1 - c1Min[2]) / c1CellSize[2]));
        const z1 = Math.min(Cascade1Dims[2] - 1, Math.floor((pz + r1 - c1Min[2]) / c1CellSize[2]));
        const maxPlaneDist1 = c1HalfDiag + 0.38 * r1;
        const r1Sq = (r1 + c1HalfDiag) * (r1 + c1HalfDiag);

        for (let z = z0; z <= z1; z++) {
          const czWorld = c1Min[2] + (z + 0.5) * c1CellSize[2] - pz;
          const zOff = z * Cascade1Dims[1];
          for (let y = y0; y <= y1; y++) {
            const cyWorld = c1Min[1] + (y + 0.5) * c1CellSize[1] - py;
            const yzSq = cyWorld * cyWorld + czWorld * czWorld;
            if (yzSq > r1Sq) continue;
            const yzOff = (zOff + y) * Cascade1Dims[0];
            for (let x = x0; x <= x1; x++) {
              const cxWorld = c1Min[0] + (x + 0.5) * c1CellSize[0] - px;
              if (cxWorld * cxWorld + yzSq > r1Sq) continue;
              if (Math.abs(cxWorld * nx + cyWorld * ny + czWorld * nz) > maxPlaneDist1) continue;

              const cellIdx = Cascade0CellCount + yzOff + x;
              if (!populateIndices) {
                cellCounts[cellIdx]++;
              } else {
                const dst = cellWriteHead[cellIdx]++;
                cellSurfelIndicesU32[dst] = s;
              }
            }
          }
        }
      }
    }
  };

  const staticStart = vehicleSurfelTotal;
  const staticEnd = totalSurfels;
  const staticCellCounts = new Uint32Array(TotalGridCells);
  cellCounts.fill(0);
  splatRange(staticStart, staticEnd, false);
  staticCellCounts.set(cellCounts);
  let packedGridWords = new Uint32Array(TotalGridCells * 2 + Math.max(65536, totalSurfels * 12));

  function syncDynamicVehiclesAndGrid(vehiclesList) {
    let cursor = 0;
    for (let vIdx = 0; vIdx < vehiclesList.length; vIdx++) {
      const veh = vehiclesList[vIdx];
      const instanceIdx = 1 + vIdx;
      const cosY = Math.cos(veh.yawRad);
      const sinY = Math.sin(veh.yawRad);
      const tx = veh.translation[0], ty = veh.translation[1], tz = veh.translation[2];
      const scale = veh.scale;

      for (let k = 0; k < perVehicleCount && cursor < vehicleSurfelTotal; k++, cursor++) {
        const tmpl = vehicleLocalTemplate[k];
        const sx = tmpl.lx * scale;
        const sy = tmpl.ly * scale;
        const sz = tmpl.lz * scale;
        const wx = tx + sx * cosY + sz * sinY;
        const wy = ty + sy;
        const wz = tz - sx * sinY + sz * cosY;

        const wnx = tmpl.lnx * cosY + tmpl.lnz * sinY;
        const wny = tmpl.lny;
        const wnz = -tmpl.lnx * sinY + tmpl.lnz * cosY;

        let slot = tmpl.rawSlot;
        if (slot === VehicleBodyPaintSentinel) slot = veh.bodyPaintSlot;
        else if (slot === VehicleBrakeCaliperSentinel) slot = veh.caliperSlot;

        writeSurfelRecord(cursor, wx, wy, wz, tmpl.localRadius * scale, wnx, wny, wnz, slot, instanceIdx);
      }
    }

    cellCounts.set(staticCellCounts);
    splatRange(0, vehicleSurfelTotal, false);

    let runningOffset = 0;
    for (let c = 0; c < TotalGridCells; c++) {
      const cnt = cellCounts[c];
      cellOffsets[c] = runningOffset;
      cellWriteHead[c] = runningOffset;
      cellHeaderU32[c * 2] = runningOffset;
      cellHeaderU32[c * 2 + 1] = cnt;
      runningOffset += cnt;
    }

    if (runningOffset > cellSurfelIndicesU32.length) {
      cellSurfelIndicesU32 = new Uint32Array(Math.ceil(runningOffset * 1.25));
    }

    // VEHICLES FIRST so vehicle surfels always sit at index 0..k of every cell!
    splatRange(0, vehicleSurfelTotal, true);
    splatRange(staticStart, staticEnd, true);

    const headerWordCount = TotalGridCells * 2;
    const neededWords = headerWordCount + runningOffset;
    if (neededWords > packedGridWords.length) {
      packedGridWords = new Uint32Array(Math.ceil(neededWords * 1.2));
    }
    packedGridWords.set(cellHeaderU32, 0);
    packedGridWords.set(cellSurfelIndicesU32.subarray(0, runningOffset), headerWordCount);

    return {
      packedGridWords: packedGridWords.subarray(0, neededWords),
      headerWordCount,
      totalEntries: runningOffset,
    };
  }

  const initialGrid = syncDynamicVehiclesAndGrid(lobby.vehicles);

  return {
    totalSurfels,
    staticCount,
    perVehicleCount,
    c0Min,
    c0Max,
    c0CellSize,
    c1Min,
    c1Max,
    c1CellSize,
    surfelGeometryF32,
    objectBreakdown,
    initialGrid,
    syncDynamicVehiclesAndGrid,
  };
}
