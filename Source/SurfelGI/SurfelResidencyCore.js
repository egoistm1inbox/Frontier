/*====================================================================================================================================
                                                        SURFELRESIDENCYCORE.JS
====================================================================================================================================*/
// Thread-agnostic adaptive surfel residency core. Runs inside SurfelResidencyWorker.js (preferred, fully async streaming)
// or synchronously on the main thread (fallback). Every update is turned into a self-contained DELTA:
//
//   { jobId, seq, highWater, origins, geometry{minSlot,data}, gridUploads[{wordOffset,data,full}], gridTotalWords,
//     transferWords, transferCount, stats, residentByObject }
//
// Deltas must be applied on the GPU strictly in order and one per frame (each carries its own radiance transfer pass).

import { buildVehicleSurfelForest, compileLobbyAdaptiveSurfels } from "./WorldSurfelCompiler.js";
import { ClipmapLevels } from "./ToroidalSurfelClipmap.js";

/** Extracts the minimal structured-clone-friendly lobby payload the residency core needs. */
export function makeResidencyLobbyPayload(lobby) {
  return {
    staticMesh: {
      triangleCount: lobby.staticMesh.triangleCount,
      positions: lobby.staticMesh.positions,
      normals: lobby.staticMesh.normals,
      materialSlots: lobby.staticMesh.materialSlots,
    },
    objectRanges: lobby.objectRanges.map((r) => ({ name: r.name, category: r.category, startTri: r.startTri, triCount: r.triCount })),
    materials: { materials: lobby.materials.materials.map((m) => ({ ...m })) },
    vehicles: lobby.vehicles.map((v) => ({
      translation: [...v.translation],
      yawRad: v.yawRad,
      scale: v.scale,
      bodyPaintSlot: v.bodyPaintSlot,
      caliperSlot: v.caliperSlot,
    })),
  };
}

export function makeVehicleMeshPayload(vehicleMesh) {
  return {
    triangleCount: vehicleMesh.triangleCount,
    positions: vehicleMesh.positions,
    normals: vehicleMesh.normals,
    materialSlots: vehicleMesh.materialSlots,
  };
}

export class SurfelResidencyCore {
  constructor() {
    this.field = null;
    this.lobby = null;
    this.jobId = -1;
    this.seq = 0;
    this._originsScratch = new Int32Array(ClipmapLevels * 4);
  }

  /**
   * Builds the LOD forests + toroidal clipmap residency and returns the initial (full) delta.
   * @param {{jobId:number, lobby:object, vehicleMesh:object, vehicleMaterials:Array, density:object, camera:object}} msg
   */
  init(msg) {
    const t0 = performance.now();
    this.jobId = msg.jobId;
    this.seq = 0;
    this.lobby = msg.lobby;
    const vehDensity = (Number(msg.density.globalDensity) || 1.0) * Number(msg.density.objectDensityMap?.["__vehicles__"] ?? 1.0);
    const vehicleForest = msg.vehicleMesh ? buildVehicleSurfelForest(msg.vehicleMesh, msg.vehicleMaterials, vehDensity) : null;
    this.field = compileLobbyAdaptiveSurfels(this.lobby, vehicleForest, msg.density);
    const compileMs = performance.now() - t0;
    const result = this.field.update({
      cameraPos: msg.camera.position,
      lodDetail: msg.camera.lodDetail ?? 1.0,
      freezeLod: false,
      force: true,
    });
    this.field.takeGeometryDirtyRange();
    const delta = this._makeDelta(result, true);
    delta.compileMs = compileMs;
    delta.objectBreakdown = this.field.objectBreakdown.map((o) => ({ ...o }));
    delta.forestNodes = this.field.forests[0].forest.nodeCount + (vehicleForest ? vehicleForest.nodeCount * this.lobby.vehicles.length : 0);
    return delta;
  }

  /** Applies a per-frame request; returns a delta or null when nothing changed. */
  update({ camera, lodDetail, freezeLod, vehicles }) {
    if (!this.field) return null;
    if (vehicles) {
      const n = Math.min(vehicles.length, this.lobby.vehicles.length);
      for (let i = 0; i < n; i++) {
        const dst = this.lobby.vehicles[i];
        const src = vehicles[i];
        dst.translation[0] = src.translation[0];
        dst.translation[1] = src.translation[1];
        dst.translation[2] = src.translation[2];
        dst.yawRad = src.yawRad;
        dst.scale = src.scale;
      }
    }
    const result = this.field.update({ cameraPos: camera, lodDetail, freezeLod, force: false });
    const geomRange = this.field._geomDirtyMax >= 0;
    if (!result && !geomRange) return null;
    return this._makeDelta(result, false);
  }

  /** Live material edit (hero paint): re-writes every resident surfel's diffuse reflectance. */
  setMaterial({ slot, albedo, metalness, roughness }) {
    if (!this.lobby) return;
    const m = this.lobby.materials.materials[slot];
    if (!m) return;
    m.albedo = [...albedo];
    m.metalness = metalness;
    m.roughness = roughness;
    this.field.refreshAllGeometry();
  }

  _makeDelta(result, full) {
    const f = this.field;
    let geometry = null;
    if (full) {
      geometry = { minSlot: 0, data: f.geometryF32.slice(0, Math.max(1, f.highWater) * 12) };
      f.takeGeometryDirtyRange();
    } else {
      const r = f.takeGeometryDirtyRange();
      if (r) geometry = { minSlot: r.minSlot, data: f.geometryF32.slice(r.minSlot * 12, (r.maxSlot + 1) * 12) };
    }
    let gridUploads = [];
    if (full) {
      gridUploads = [{ wordOffset: 0, data: f.packedGridWords.slice(), full: true }];
    } else if (result) {
      gridUploads = result.gridUploads.map((u) => ({ wordOffset: u.wordOffset, data: u.data.slice(), full: !!u.full }));
    }
    const perObj = f.computeResidentBreakdown();
    return {
      jobId: this.jobId,
      seq: this.seq++,
      highWater: f.highWater,
      headerWordCount: f.headerWordCount,
      origins: f.getUniformOrigins(new Int32Array(ClipmapLevels * 4)),
      geometry,
      gridUploads,
      gridTotalWords: f.packedGridWords.length,
      transferWords: result && result.transferCount > 0 ? result.transferWords.slice() : null,
      transferCount: result ? result.transferCount : 0,
      stats: {
        ...f.stats,
        levelHistogram: Array.from(f.stats.levelHistogram),
        ringHistogram: Array.from(f.stats.ringHistogram),
      },
      residentByObject: Array.from(perObj.entries()),
    };
  }
}

/** Collects every ArrayBuffer of a delta for zero-copy postMessage transfer. */
export function collectDeltaTransferables(delta) {
  const list = [];
  if (delta.geometry) list.push(delta.geometry.data.buffer);
  for (const u of delta.gridUploads) list.push(u.data.buffer);
  if (delta.transferWords) list.push(delta.transferWords.buffer);
  list.push(delta.origins.buffer);
  return list;
}
