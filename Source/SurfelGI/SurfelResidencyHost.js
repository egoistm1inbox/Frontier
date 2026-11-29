/*====================================================================================================================================
                                                        SURFELRESIDENCYHOST.JS
====================================================================================================================================*/
// Main-thread facade over the adaptive surfel residency. Prefers the async module worker; transparently falls back to
// running SurfelResidencyCore synchronously if module workers are unavailable or the worker fails to start.

import { SurfelResidencyCore, makeResidencyLobbyPayload, makeVehicleMeshPayload } from "./SurfelResidencyCore.js";

export class SurfelResidencyHost {
  constructor({ preferWorker = true } = {}) {
    this.mode = "sync";
    this.worker = null;
    this.core = null;
    this.jobId = 0;
    this.queue = [];
    this.pendingInit = null;
    this.lastError = null;
    this._flushToken = 0;
    this._flushWaiters = new Map();

    if (preferWorker && typeof Worker !== "undefined") {
      try {
        this.worker = new Worker(new URL("./SurfelResidencyWorker.js", import.meta.url), { type: "module" });
        this.worker.onmessage = (ev) => this._onWorkerMessage(ev.data);
        this.worker.onerror = (ev) => {
          ev.preventDefault?.();
          this._failWorker(ev.message || "Surfel residency worker failed");
        };
        this.mode = "worker";
      } catch (err) {
        this.worker = null;
      }
    }
    if (!this.worker) this.core = new SurfelResidencyCore();
  }

  _failWorker(message) {
    this.lastError = message;
    console.warn(`[SurfelResidencyHost] worker unavailable, using main-thread residency: ${message}`);
    if (this.worker) {
      try { this.worker.terminate(); } catch {}
    }
    this.worker = null;
    this.mode = "sync";
    this.core = new SurfelResidencyCore();
    if (this.pendingInit) {
      const { msg, resolve, reject } = this.pendingInit;
      this.pendingInit = null;
      try { resolve(this.core.init(msg)); } catch (e) { reject(e); }
    }
  }

  _onWorkerMessage(data) {
    if (data.type === "delta") {
      const d = data.delta;
      if (this.pendingInit && d.jobId === this.pendingInit.msg.jobId && d.seq === 0) {
        const { resolve } = this.pendingInit;
        this.pendingInit = null;
        resolve(d);
        return;
      }
      if (d.jobId === this.jobId) this.queue.push(d);
    } else if (data.type === "flushed") {
      const resolve = this._flushWaiters.get(data.token);
      this._flushWaiters.delete(data.token);
      if (resolve) resolve();
    } else if (data.type === "error") {
      this.lastError = data.message;
      console.error("[SurfelResidencyWorker]", data.message);
      if (this.pendingInit && data.jobId === this.pendingInit.msg.jobId) {
        const { reject } = this.pendingInit;
        this.pendingInit = null;
        reject(new Error(data.message));
      }
    }
  }

  /**
   * (Re)builds the surfel LOD forests for a lobby. Resolves with the initial full delta (seq 0).
   */
  init({ lobby, vehicleMesh, vehicleMaterials, density, camera }) {
    this.jobId++;
    this.queue.length = 0;
    const msg = {
      type: "init",
      jobId: this.jobId,
      lobby: makeResidencyLobbyPayload(lobby),
      vehicleMesh: vehicleMesh ? makeVehicleMeshPayload(vehicleMesh) : null,
      vehicleMaterials: vehicleMaterials.map((m) => ({ ...m })),
      density: { globalDensity: density.globalDensity, objectDensityMap: { ...density.objectDensityMap } },
      camera: { position: [...camera.position], lodDetail: camera.lodDetail ?? 1.0 },
    };
    if (this.mode === "worker") {
      return new Promise((resolve, reject) => {
        if (this.pendingInit) this.pendingInit.reject(new Error("superseded"));
        this.pendingInit = { msg, resolve, reject };
        this.worker.postMessage(msg);
      });
    }
    return Promise.resolve(this.core.init(msg));
  }

  /** Posts the current camera / LOD settings / vehicle poses (cheap; the worker coalesces). */
  requestUpdate({ cameraPos, lodDetail, freezeLod, vehicles }) {
    const req = {
      type: "frame",
      jobId: this.jobId,
      camera: [cameraPos[0], cameraPos[1], cameraPos[2]],
      lodDetail,
      freezeLod,
      vehicles: vehicles.map((v) => ({ translation: [v.translation[0], v.translation[1], v.translation[2]], yawRad: v.yawRad, scale: v.scale })),
    };
    if (this.mode === "worker") {
      this.worker.postMessage(req);
      return;
    }
    const d = this.core.update(req);
    if (d) this.queue.push(d);
  }

  setMaterial({ slot, albedo, metalness, roughness }) {
    const msg = { type: "material", jobId: this.jobId, slot, albedo: [...albedo], metalness, roughness };
    if (this.mode === "worker") this.worker.postMessage(msg);
    else this.core.setMaterial(msg);
  }

  /** Resolves once every request posted so far has been processed and its delta (if any) has been queued. */
  flush() {
    if (this.mode !== "worker") return Promise.resolve();
    const token = ++this._flushToken;
    return new Promise((resolve) => {
      this._flushWaiters.set(token, resolve);
      this.worker.postMessage({ type: "flush", token });
    });
  }

  /** All pending deltas for the current job, oldest first (must be applied in this order). */
  takeDeltas() {
    const out = this.queue.filter((d) => d.jobId === this.jobId);
    this.queue.length = 0;
    return out;
  }
}
