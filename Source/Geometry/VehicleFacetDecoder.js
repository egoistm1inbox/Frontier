/*====================================================================================================================================
                                                        VEHICLEFACETDECODER.JS
====================================================================================================================================*/
// Decodes FCT1 ControlVehicle Body / Rim / Tyre archives, computes 38-deg crease corner normals, and assembles
// the 25,068-triangle studio-frame (+X forward, +Y up, +Z right) vehicle resting cleanly at Y = 0.

import { StudioMaterialCode } from "../Levels/StudioMaterialPalette.js";

const VehicleHeightRebase  = 0.11285;
const VehicleGroundLift    = 0.53;
const RimToHubScale        = 0.34460 / 0.344818;
const BodyCreaseCosine     = Math.cos((38.0 * Math.PI) / 180.0);
const CornerNormalsPresent = 1;

// Sentinel slots swapped per-instance in GPU InstanceRecord:
export const VehicleBodyPaintSentinel    = 62;
export const VehicleBrakeCaliperSentinel = 63;

const AxleMounts = [
  { label: "FL", mount: [ 1.7274,  1.0475, 0.0914], mirrorLateral: false },
  { label: "FR", mount: [ 1.7274, -1.0475, 0.0914], mirrorLateral: true  },
  { label: "RL", mount: [-1.6686,  1.0475, 0.0914], mirrorLateral: false },
  { label: "RR", mount: [-1.6686, -1.0475, 0.0914], mirrorLateral: true  },
];

export function decodeFacetArchive(archiveBytes) {
  const buf = archiveBytes instanceof ArrayBuffer
    ? archiveBytes
    : archiveBytes.buffer.slice(archiveBytes.byteOffset, archiveBytes.byteOffset + archiveBytes.byteLength);
  const view = new DataView(buf);
  const magic = String.fromCharCode(view.getUint8(0), view.getUint8(1), view.getUint8(2), view.getUint8(3));
  if (magic !== "FCT1") {
    throw new Error(`Invalid facet magic "${magic}" (expected FCT1)`);
  }

  const vertexCount = view.getUint32(4, true);
  const facetCount  = view.getUint32(8, true);
  const headerBits  = view.getUint32(12, true);
  let offset = 48;

  const positions = new Float32Array(buf, offset, vertexCount * 3).slice();
  offset += vertexCount * 12;
  const facets = new Uint32Array(buf, offset, facetCount * 3).slice();
  offset += facetCount * 12;
  const families = new Uint32Array(buf, offset, facetCount).slice();
  offset += facetCount * 4;

  let cornerNormals = null;
  if (headerBits & CornerNormalsPresent) {
    cornerNormals = new Float32Array(buf, offset, facetCount * 9).slice();
    offset += facetCount * 36;
  }
  return { vertexCount, facetCount, positions, facets, families, cornerNormals };
}

function deriveCreasedCornerNormals(archive) {
  const { vertexCount, facetCount, positions, facets } = archive;
  const facetNormals = new Float32Array(facetCount * 3);
  const incidence = Array.from({ length: vertexCount }, () => []);

  for (let f = 0; f < facetCount; f++) {
    const a = facets[f * 3] * 3;
    const b = facets[f * 3 + 1] * 3;
    const c = facets[f * 3 + 2] * 3;
    const e1x = positions[b] - positions[a];
    const e1y = positions[b + 1] - positions[a + 1];
    const e1z = positions[b + 2] - positions[a + 2];
    const e2x = positions[c] - positions[a];
    const e2y = positions[c + 1] - positions[a + 1];
    const e2z = positions[c + 2] - positions[a + 2];
    facetNormals[f * 3]     = e1y * e2z - e1z * e2y;
    facetNormals[f * 3 + 1] = e1z * e2x - e1x * e2z;
    facetNormals[f * 3 + 2] = e1x * e2y - e1y * e2x;
    for (let k = 0; k < 3; k++) {
      incidence[facets[f * 3 + k]].push(f);
    }
  }

  const cornerNormals = new Float32Array(facetCount * 9);
  for (let f = 0; f < facetCount; f++) {
    const fx = facetNormals[f * 3];
    const fy = facetNormals[f * 3 + 1];
    const fz = facetNormals[f * 3 + 2];
    const fLen = Math.hypot(fx, fy, fz) || 1.0;
    for (let k = 0; k < 3; k++) {
      let sx = 0.0, sy = 0.0, sz = 0.0;
      const list = incidence[facets[f * 3 + k]];
      for (let i = 0; i < list.length; i++) {
        const adj = list[i];
        const ax = facetNormals[adj * 3];
        const ay = facetNormals[adj * 3 + 1];
        const az = facetNormals[adj * 3 + 2];
        const aLen = Math.hypot(ax, ay, az) || 1.0;
        if ((ax * fx + ay * fy + az * fz) / (aLen * fLen) < BodyCreaseCosine) continue;
        sx += ax;
        sy += ay;
        sz += az;
      }
      const sLen = Math.hypot(sx, sy, sz) || 1.0;
      cornerNormals[f * 9 + k * 3]     = sx / sLen;
      cornerNormals[f * 9 + k * 3 + 1] = sy / sLen;
      cornerNormals[f * 9 + k * 3 + 2] = sz / sLen;
    }
  }
  return cornerNormals;
}

function transformToStudioYUp(x, yLeft, zUp) {
  return [x, zUp - VehicleHeightRebase + VehicleGroundLift, -yLeft];
}

function resolveBodyFamily(family) {
  const C = StudioMaterialCode;
  switch (family) {
    case 6:  return VehicleBodyPaintSentinel;
    case 7:  return C.VehicleGlass;
    case 8:  return C.VehicleIntakePolymer;
    case 9:  return C.VehicleGlossCanopy;
    case 10: return VehicleBrakeCaliperSentinel;
    case 11: return C.VehicleTrimMetal;
    case 12: return C.VehicleTrimMetal;
    case 13: return C.VehicleHeadlightOptic;
    case 14: return C.VehicleTaillightOptic;
    case 15: return C.VehicleTrimMetal;
    default: return VehicleBodyPaintSentinel;
  }
}

function resolveRimFamily(family) {
  if (family === 10) return VehicleBrakeCaliperSentinel;
  if (family === 9) return StudioMaterialCode.VehicleRimAlloy;
  return StudioMaterialCode.VehicleTrimMetal;
}

function resolveTyreFamily(family) {
  if (family === 9) return StudioMaterialCode.VehicleTireRubber;
  return StudioMaterialCode.VehicleTrimMetal;
}

export function assembleControlVehicleTemplate(bodyBytes, rimBytes, tyreBytes) {
  const body = decodeFacetArchive(bodyBytes);
  const rim  = decodeFacetArchive(rimBytes);
  const tyre = decodeFacetArchive(tyreBytes);

  const bodyNormals = body.cornerNormals || deriveCreasedCornerNormals(body);
  const rimNormals  = rim.cornerNormals  || deriveCreasedCornerNormals(rim);
  const tyreNormals = tyre.cornerNormals || deriveCreasedCornerNormals(tyre);

  const positions = [];
  const normals   = [];
  const matSlots  = [];

  const appendPart = (archive, cornerNormals, mount, mirrorLateral, scale, resolver) => {
    const order = mirrorLateral ? [0, 2, 1] : [0, 1, 2];
    const latSign = mirrorLateral ? -1.0 : 1.0;
    for (let f = 0; f < archive.facetCount; f++) {
      const slot = resolver(archive.families[f]);
      for (let idx = 0; idx < 3; idx++) {
        const corner = order[idx];
        const vOff = archive.facets[f * 3 + corner] * 3;
        const p = transformToStudioYUp(
          archive.positions[vOff] * scale + mount[0],
          archive.positions[vOff + 1] * scale * latSign + mount[1],
          archive.positions[vOff + 2] * scale + mount[2]
        );
        positions.push(p[0], p[1], p[2]);

        const nOff = f * 9 + corner * 3;
        const nx = cornerNormals[nOff];
        const ny = cornerNormals[nOff + 2];
        const nz = -cornerNormals[nOff + 1] * latSign;
        const nLen = Math.hypot(nx, ny, nz) || 1.0;
        normals.push(nx / nLen, ny / nLen, nz / nLen);
      }
      matSlots.push(slot);
    }
  };

  appendPart(body, bodyNormals, [0, 0, 0], false, 1.0, resolveBodyFamily);
  for (const axle of AxleMounts) {
    appendPart(rim,  rimNormals,  axle.mount, axle.mirrorLateral, RimToHubScale, resolveRimFamily);
    appendPart(tyre, tyreNormals, axle.mount, axle.mirrorLateral, 1.0,           resolveTyreFamily);
  }

  const posArray = new Float32Array(positions);
  const normArray = new Float32Array(normals);
  const slotArray = new Uint16Array(matSlots);

  // Rebase Y so minimum tyre contact sits at Y = 0.0 (matching AutoSpace BuildAssembledControlVehicleSurface)
  let minY = Infinity;
  let maxY = -Infinity;
  let minX = Infinity, maxX = -Infinity;
  let minZ = Infinity, maxZ = -Infinity;
  for (let i = 0; i < posArray.length; i += 3) {
    if (posArray[i + 1] < minY) minY = posArray[i + 1];
  }
  if (Number.isFinite(minY) && Math.abs(minY) > 1e-6) {
    for (let i = 1; i < posArray.length; i += 3) {
      posArray[i] -= minY;
    }
  }
  for (let i = 0; i < posArray.length; i += 3) {
    const x = posArray[i], y = posArray[i + 1], z = posArray[i + 2];
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
    if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
  }

  // Extract exact local lamp anchor centroids for headlamps (left/right) and taillights
  const headL = [0, 0, 0, 0], headR = [0, 0, 0, 0];
  const tailL = [0, 0, 0, 0], tailR = [0, 0, 0, 0];
  const triCount = slotArray.length;
  for (let t = 0; t < triCount; t++) {
    const s = slotArray[t];
    if (s !== StudioMaterialCode.VehicleHeadlightOptic && s !== StudioMaterialCode.VehicleTaillightOptic) continue;
    const b = t * 9;
    const cx = (posArray[b] + posArray[b + 3] + posArray[b + 6]) / 3.0;
    const cy = (posArray[b + 1] + posArray[b + 4] + posArray[b + 7]) / 3.0;
    const cz = (posArray[b + 2] + posArray[b + 5] + posArray[b + 8]) / 3.0;
    const bucket = s === StudioMaterialCode.VehicleHeadlightOptic
      ? (cz < 0 ? headL : headR)
      : (cz < 0 ? tailL : tailR);
    bucket[0] += cx; bucket[1] += cy; bucket[2] += cz; bucket[3] += 1;
  }
  const avg = (b, fallback) => b[3] > 0 ? [b[0] / b[3], b[1] / b[3], b[2] / b[3]] : fallback;

  return {
    triangleCount: triCount,
    positions: posArray,
    normals: normArray,
    materialSlots: slotArray,
    bounds: { min: [minX, 0.0, minZ], max: [maxX, maxY, maxZ] },
    lampSockets: {
      headLeft:  avg(headL, [ 2.28, 0.66, -0.78]),
      headRight: avg(headR, [ 2.28, 0.66,  0.78]),
      tailLeft:  avg(tailL, [-2.28, 0.78, -0.74]),
      tailRight: avg(tailR, [-2.28, 0.78,  0.74]),
    },
  };
}

export async function loadControlVehicleFromAssets(assetRootUrl) {
  const [bodyRes, rimRes, tyreRes] = await Promise.all([
    fetch(new URL("ControlVehicleBody.facet", assetRootUrl)),
    fetch(new URL("ControlVehicleRim.facet", assetRootUrl)),
    fetch(new URL("ControlVehicleTyre.facet", assetRootUrl)),
  ]);
  if (!bodyRes.ok || !rimRes.ok || !tyreRes.ok) {
    throw new Error("Failed to fetch ControlVehicle .facet archives");
  }
  const [bodyBytes, rimBytes, tyreBytes] = await Promise.all([
    bodyRes.arrayBuffer(),
    rimRes.arrayBuffer(),
    tyreRes.arrayBuffer(),
  ]);
  return assembleControlVehicleTemplate(bodyBytes, rimBytes, tyreBytes);
}
