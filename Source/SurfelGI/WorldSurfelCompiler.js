/*====================================================================================================================================
                                                        WORLDSURFELCOMPILER.JS
====================================================================================================================================*/
// Adaptive World Surfel Compiler: builds the Nanite-style surfel LOD forests for a lobby and wraps them in a
// camera-driven AdaptiveSurfelField (toroidal clipmap residency, see ToroidalSurfelClipmap.js).
//
//   Finest lattice per object  ->  SurfelLodHierarchy (2x coarser per level, monotonic error)  ->  runtime LOD cut
//
// Global / per-object surfel density no longer sets a static surfel count: it scales the object's FINEST spacing
// (maximum close-up detail) and its allowed error at every distance by 1 / sqrt(density), preserving the ~2.3-2.6x
// radius / spacing overlap invariant at every LOD level.

import { generateLatticeSurfelsForRange } from "./SurfelLatticeSampler.js";
import { buildSurfelLodForest } from "./SurfelLodHierarchy.js";
import { AdaptiveSurfelField, SurfelPoolCapacity } from "./ToroidalSurfelClipmap.js";
import { VehicleBodyPaintSentinel, VehicleBrakeCaliperSentinel } from "../Geometry/VehicleFacetDecoder.js";

export const MaxWorldSurfels = SurfelPoolCapacity;
const ForestMaxSpacing = 16.0;

/** Finest (closest-camera) lattice parameters per semantic category. */
export function selectLatticeParamsForObject(category) {
  switch (category) {
    case "vehicle":
      return { finestSpacing: 0.15, radiusRatio: 1.92, maxPerVoxel: 4 };
    case "thin_prop":
      // Tripods, hydraulic 4-post lift, pneumatic hoses: maxPerVoxel=3 covers opposing sides without tube pileup
      return { finestSpacing: 0.18, radiusRatio: 2.47, maxPerVoxel: 3 };
    case "prop":
    case "luminaire_shell":
      // Cameras, fan cage, tool carts, softbox/octabank/Fresnel shells: all 6 cube faces get dedicated surfels
      return { finestSpacing: 0.18, radiusRatio: 2.50, maxPerVoxel: 6 };
    case "rigging":
      return { finestSpacing: 0.36, radiusRatio: 2.38, maxPerVoxel: 2 };
    case "emissive_architecture":
      return { finestSpacing: 0.24, radiusRatio: 2.58, maxPerVoxel: 4 };
    case "exterior":
      // 150m FIA circuit, kerbs & grandstands
      return { finestSpacing: 1.20, radiusRatio: 2.33, maxPerVoxel: 2 };
    case "architecture":
    default:
      return { finestSpacing: 0.24, radiusRatio: 2.26, maxPerVoxel: 3 };
  }
}

function clampDensity(v, lo, hi) {
  return Math.max(lo, Math.min(hi, Number(v) || 1.0));
}

/** Builds the shared ControlVehicle surfel LOD forest in vehicle-local space. */
export function buildVehicleSurfelForest(vehicleMesh, materialsList, densityScale = 1.0) {
  const d = clampDensity(densityScale, 0.20, 4.0);
  const p = selectLatticeParamsForObject("vehicle");
  const finest = p.finestSpacing / Math.sqrt(d);
  const leaves = generateLatticeSurfelsForRange({
    mesh: vehicleMesh,
    startTri: 0,
    triCount: vehicleMesh.triangleCount,
    materialsList,
    spacing: finest,
    maxPerVoxel: p.maxPerVoxel,
  });
  return buildSurfelLodForest([{ objIdx: 0, leaves, finestSpacing: finest, radiusRatio: p.radiusRatio, maxPerVoxel: p.maxPerVoxel }],
    { maxSpacing: ForestMaxSpacing });
}

/**
 * Compiles the lobby's static surfel LOD forest and returns the AdaptiveSurfelField that streams the camera-dependent
 * LOD cut into the fixed-capacity GPU surfel pool.
 */
export function compileLobbyAdaptiveSurfels(lobby, vehicleForest, densityOptions = {}) {
  const globalDensity = clampDensity(densityOptions.globalDensity, 0.30, 2.50);
  const objectDensityMap = densityOptions.objectDensityMap || {};
  const materialsList = lobby.materials.materials;

  const objects = [];
  const objScale = new Float32Array(Math.max(1, lobby.objectRanges.length));
  const objectBreakdown = [];

  const vehMult = clampDensity(objectDensityMap["__vehicles__"] ?? 1.0, 0.20, 3.0);
  objectBreakdown.push({
    key: "__vehicles__",
    objIdx: -1,
    name: `ControlVehicles (${lobby.vehicles.length}× Cars)`,
    category: "vehicle",
    multiplier: vehMult,
    leafCount: lobby.vehicles.length * (vehicleForest ? vehicleForest.leafCount : 0),
    residentCount: 0,
  });

  lobby.objectRanges.forEach((range, objIdx) => {
    const p = selectLatticeParamsForObject(range.category);
    const objMult = clampDensity(objectDensityMap[range.name] ?? 1.0, 0.20, 3.0);
    const eff = clampDensity(globalDensity * objMult, 0.20, 4.0);
    const invSqrtEff = 1.0 / Math.sqrt(eff);
    const finest = p.finestSpacing * invSqrtEff;
    const leaves = generateLatticeSurfelsForRange({
      mesh: lobby.staticMesh,
      startTri: range.startTri,
      triCount: range.triCount,
      materialsList,
      spacing: finest,
      maxPerVoxel: p.maxPerVoxel,
    });
    objScale[objIdx] = invSqrtEff;
    objects.push({ objIdx, leaves, finestSpacing: finest, radiusRatio: p.radiusRatio, maxPerVoxel: p.maxPerVoxel });
    objectBreakdown.push({
      key: range.name,
      objIdx,
      name: range.name,
      category: range.category,
      multiplier: objMult,
      leafCount: leaves.length,
      residentCount: 0,
    });
  });

  const staticForest = buildSurfelLodForest(objects, { maxSpacing: ForestMaxSpacing });
  const vehicleEff = clampDensity(globalDensity * vehMult, 0.20, 4.0);

  return new AdaptiveSurfelField({
    staticForest,
    staticObjScale: objScale,
    vehicleForest,
    vehicleObjScale: 1.0 / Math.sqrt(vehicleEff),
    vehicles: lobby.vehicles,
    materialsList,
    objectBreakdown,
    vehicleSentinels: [VehicleBodyPaintSentinel, VehicleBrakeCaliperSentinel],
  });
}
