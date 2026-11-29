/*====================================================================================================================================
                                                       SURFELRESIDENCYWORKER.JS
====================================================================================================================================*/
// Module Web Worker that owns the surfel LOD forests + toroidal clipmap residency, so LOD cut selection, slot
// allocation and per-level CSR re-registration never stall the render thread (async streaming, Nanite-style).
//
// Protocol (main -> worker):
//   { type: "init", jobId, lobby, vehicleMesh, vehicleMaterials, density, camera }  -> { type: "delta", ... full }
//   { type: "frame", jobId, camera, lodDetail, freezeLod, vehicles }               -> { type: "delta", ... } (coalesced)
//   { type: "material", jobId, slot, albedo, metalness, roughness }
//   { type: "flush", token }   -> processes any coalesced frame now, then { type: "flushed", token }
// Errors are reported as { type: "error", jobId, message }.

import { SurfelResidencyCore, collectDeltaTransferables } from "./SurfelResidencyCore.js";

const core = new SurfelResidencyCore();
let latestFrame = null;
let scheduled = false;

function processLatestFrame() {
  scheduled = false;
  const req = latestFrame;
  latestFrame = null;
  if (!req || req.jobId !== core.jobId) return;
  try {
    const delta = core.update(req);
    if (delta) self.postMessage({ type: "delta", delta }, collectDeltaTransferables(delta));
  } catch (err) {
    self.postMessage({ type: "error", jobId: req.jobId, message: String(err && (err.stack || err.message) || err) });
  }
}

self.onmessage = (ev) => {
  const msg = ev.data;
  try {
    if (msg.type === "init") {
      latestFrame = null;
      const delta = core.init(msg);
      self.postMessage({ type: "delta", delta }, collectDeltaTransferables(delta));
    } else if (msg.type === "frame") {
      // Coalesce: only the most recent camera / vehicle pose matters
      latestFrame = msg;
      if (!scheduled) {
        scheduled = true;
        setTimeout(processLatestFrame, 0);
      }
    } else if (msg.type === "material") {
      if (msg.jobId === core.jobId) core.setMaterial(msg);
    } else if (msg.type === "flush") {
      if (latestFrame) processLatestFrame();
      self.postMessage({ type: "flushed", token: msg.token });
    }
  } catch (err) {
    self.postMessage({ type: "error", jobId: msg.jobId, message: String(err && (err.stack || err.message) || err) });
  }
};
