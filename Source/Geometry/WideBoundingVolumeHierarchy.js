/*====================================================================================================================================
                                                 WIDEBOUNDINGVOLUMEHIERARCHY.JS
====================================================================================================================================*/
// Binned SAH BVH collapsed into 64-byte 4-wide quantized nodes (Ylitie-Karras-Laine 2017) with two-level TLAS4 + BLAS4
// support for multi-vehicle instancing, arbitrary 3D translation + Y-yaw + uniform scale, and thin-glass shadow flags.

import { MaterialFlag } from "../Levels/StudioMaterialPalette.js";
import { VehicleBodyPaintSentinel, VehicleBrakeCaliperSentinel } from "./VehicleFacetDecoder.js";

export const WideNodeWords        = 16;          // 16 x u32 = 64 bytes per 4-wide BVH node
export const InstanceRecordWords  = 16;          // 16 x u32 = 64 bytes per instance record (4 x vec4)
export const EmptyLink            = 0xffffffff;
export const LeafPrimitiveCeiling = 15;          // Packed in 4 bits on GPU traversal stack

const BinCount = 16;

function surfaceArea(minX, minY, minZ, maxX, maxY, maxZ) {
  const ex = maxX - minX, ey = maxY - minY, ez = maxZ - minZ;
  if (ex <= 0 || ey <= 0 || ez <= 0) return 0.0;
  return 2.0 * (ex * ey + ey * ez + ez * ex);
}

/**
 * Packs a unit normal into a 32-bit unsigned integer (16-bit snorm octahedral X + 16-bit snorm octahedral Y)
 * bitcast as float32 for storage in vec4f.w.
 */
const _packScratchU32 = new Uint32Array(1);
const _packScratchF32 = new Float32Array(_packScratchU32.buffer);

export function packOctahedralNormalF32(nx, ny, nz) {
  const invL1 = 1.0 / Math.max(1e-8, Math.abs(nx) + Math.abs(ny) + Math.abs(nz));
  let ox = nx * invL1;
  let oz = nz * invL1;
  if (ny < 0.0) {
    const tx = (1.0 - Math.abs(oz)) * (ox >= 0.0 ? 1.0 : -1.0);
    const tz = (1.0 - Math.abs(ox)) * (oz >= 0.0 ? 1.0 : -1.0);
    ox = tx;
    oz = tz;
  }
  const qx = Math.max(-32767, Math.min(32767, Math.round(ox * 32767.0))) & 0xffff;
  const qz = Math.max(-32767, Math.min(32767, Math.round(oz * 32767.0))) & 0xffff;
  _packScratchU32[0] = (qx | (qz << 16)) >>> 0;
  return _packScratchF32[0];
}

export function bitcastU32ToF32(u) {
  _packScratchU32[0] = u >>> 0;
  return _packScratchF32[0];
}

/**
 * Builds a binary binned-SAH BVH over primitive AABBs [minX, minY, minZ, maxX, maxY, maxZ] (6 floats per primitive).
 */
export function buildBinarySahBvh(primBounds, primCount, maxLeafSize = 3) {
  if (primCount <= 0) {
    return { order: new Uint32Array(0), nodes: [] };
  }

  const order = new Uint32Array(primCount);
  const centroids = new Float32Array(primCount * 3);
  for (let i = 0; i < primCount; i++) {
    order[i] = i;
    const b = i * 6;
    centroids[i * 3]     = 0.5 * (primBounds[b]     + primBounds[b + 3]);
    centroids[i * 3 + 1] = 0.5 * (primBounds[b + 1] + primBounds[b + 4]);
    centroids[i * 3 + 2] = 0.5 * (primBounds[b + 2] + primBounds[b + 5]);
  }

  const nodes = [];
  const binMin = new Float32Array(BinCount * 3);
  const binMax = new Float32Array(BinCount * 3);
  const binCount = new Uint32Array(BinCount);
  const leftArea = new Float32Array(BinCount);
  const leftCount = new Uint32Array(BinCount);
  const scratch = new Uint32Array(primCount);

  const allocNode = () => {
    const idx = nodes.length;
    nodes.push({
      minX: 0, minY: 0, minZ: 0,
      maxX: 0, maxY: 0, maxZ: 0,
      left: -1, right: -1,
      first: 0, count: 0,
    });
    return idx;
  };

  const rootIdx = allocNode();
  const stack = [{ nodeIdx: rootIdx, start: 0, count: primCount }];

  while (stack.length > 0) {
    const { nodeIdx, start, count } = stack.pop();
    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    let cMinX = Infinity, cMinY = Infinity, cMinZ = Infinity;
    let cMaxX = -Infinity, cMaxY = -Infinity, cMaxZ = -Infinity;

    for (let i = start; i < start + count; i++) {
      const p = order[i];
      const b = p * 6;
      if (primBounds[b]     < minX) minX = primBounds[b];
      if (primBounds[b + 1] < minY) minY = primBounds[b + 1];
      if (primBounds[b + 2] < minZ) minZ = primBounds[b + 2];
      if (primBounds[b + 3] > maxX) maxX = primBounds[b + 3];
      if (primBounds[b + 4] > maxY) maxY = primBounds[b + 4];
      if (primBounds[b + 5] > maxZ) maxZ = primBounds[b + 5];

      const cx = centroids[p * 3], cy = centroids[p * 3 + 1], cz = centroids[p * 3 + 2];
      if (cx < cMinX) cMinX = cx; if (cx > cMaxX) cMaxX = cx;
      if (cy < cMinY) cMinY = cy; if (cy > cMaxY) cMaxY = cy;
      if (cz < cMinZ) cMinZ = cz; if (cz > cMaxZ) cMaxZ = cz;
    }

    const node = nodes[nodeIdx];
    node.minX = minX; node.minY = minY; node.minZ = minZ;
    node.maxX = maxX; node.maxY = maxY; node.maxZ = maxZ;

    if (count <= maxLeafSize) {
      node.first = start;
      node.count = count;
      continue;
    }

    const parentArea = Math.max(1e-12, surfaceArea(minX, minY, minZ, maxX, maxY, maxZ));
    let bestCost = count * parentArea;
    let bestAxis = -1;
    let bestSplitBin = -1;

    const cExtents = [cMaxX - cMinX, cMaxY - cMinY, cMaxZ - cMinZ];
    const cMins = [cMinX, cMinY, cMinZ];

    for (let axis = 0; axis < 3; axis++) {
      const span = cExtents[axis];
      if (span <= 1e-7) continue;
      const scale = BinCount / span;
      const baseC = cMins[axis];

      for (let b = 0; b < BinCount; b++) {
        binCount[b] = 0;
        binMin[b * 3] = binMin[b * 3 + 1] = binMin[b * 3 + 2] = Infinity;
        binMax[b * 3] = binMax[b * 3 + 1] = binMax[b * 3 + 2] = -Infinity;
      }

      for (let i = start; i < start + count; i++) {
        const p = order[i];
        const cVal = centroids[p * 3 + axis];
        let b = Math.floor((cVal - baseC) * scale);
        if (b < 0) b = 0;
        if (b >= BinCount) b = BinCount - 1;
        binCount[b]++;
        const pb = p * 6;
        const bm = b * 3;
        if (primBounds[pb]     < binMin[bm])     binMin[bm]     = primBounds[pb];
        if (primBounds[pb + 1] < binMin[bm + 1]) binMin[bm + 1] = primBounds[pb + 1];
        if (primBounds[pb + 2] < binMin[bm + 2]) binMin[bm + 2] = primBounds[pb + 2];
        if (primBounds[pb + 3] > binMax[bm])     binMax[bm]     = primBounds[pb + 3];
        if (primBounds[pb + 4] > binMax[bm + 1]) binMax[bm + 1] = primBounds[pb + 4];
        if (primBounds[pb + 5] > binMax[bm + 2]) binMax[bm + 2] = primBounds[pb + 5];
      }

      let lx0 = Infinity, ly0 = Infinity, lz0 = Infinity;
      let lx1 = -Infinity, ly1 = -Infinity, lz1 = -Infinity;
      let lSum = 0;
      for (let b = 0; b < BinCount - 1; b++) {
        if (binCount[b] > 0) {
          const bm = b * 3;
          if (binMin[bm]     < lx0) lx0 = binMin[bm];
          if (binMin[bm + 1] < ly0) ly0 = binMin[bm + 1];
          if (binMin[bm + 2] < lz0) lz0 = binMin[bm + 2];
          if (binMax[bm]     > lx1) lx1 = binMax[bm];
          if (binMax[bm + 1] > ly1) ly1 = binMax[bm + 1];
          if (binMax[bm + 2] > lz1) lz1 = binMax[bm + 2];
          lSum += binCount[b];
        }
        leftCount[b] = lSum;
        leftArea[b] = lSum > 0 ? surfaceArea(lx0, ly0, lz0, lx1, ly1, lz1) : 0.0;
      }

      let rx0 = Infinity, ry0 = Infinity, rz0 = Infinity;
      let rx1 = -Infinity, ry1 = -Infinity, rz1 = -Infinity;
      let rSum = 0;
      for (let b = BinCount - 1; b >= 1; b--) {
        if (binCount[b] > 0) {
          const bm = b * 3;
          if (binMin[bm]     < rx0) rx0 = binMin[bm];
          if (binMin[bm + 1] < ry0) ry0 = binMin[bm + 1];
          if (binMin[bm + 2] < rz0) rz0 = binMin[bm + 2];
          if (binMax[bm]     > rx1) rx1 = binMax[bm];
          if (binMax[bm + 1] > ry1) ry1 = binMax[bm + 1];
          if (binMax[bm + 2] > rz1) rz1 = binMax[bm + 2];
          rSum += binCount[b];
        }
        const lc = leftCount[b - 1];
        if (lc > 0 && rSum > 0) {
          const rArea = surfaceArea(rx0, ry0, rz0, rx1, ry1, rz1);
          const cost = 0.35 * parentArea + lc * leftArea[b - 1] + rSum * rArea;
          if (cost < bestCost) {
            bestCost = cost;
            bestAxis = axis;
            bestSplitBin = b;
          }
        }
      }
    }

    let mid = 0;
    if (bestAxis >= 0) {
      const span = cExtents[bestAxis];
      const scale = BinCount / span;
      const baseC = cMins[bestAxis];
      let lWrite = 0;
      let rWrite = count;
      for (let i = start; i < start + count; i++) {
        const p = order[i];
        let b = Math.floor((centroids[p * 3 + bestAxis] - baseC) * scale);
        if (b < 0) b = 0;
        if (b >= BinCount) b = BinCount - 1;
        if (b < bestSplitBin) {
          scratch[lWrite++] = p;
        } else {
          scratch[--rWrite] = p;
        }
      }
      for (let i = 0; i < lWrite; i++) order[start + i] = scratch[i];
      for (let i = lWrite; i < count; i++) order[start + i] = scratch[count - 1 - (i - lWrite)];
      mid = lWrite;
    }

    if (mid <= 0 || mid >= count) {
      if (count <= LeafPrimitiveCeiling) {
        node.first = start;
        node.count = count;
        continue;
      }
      // Median fallback so no leaf ever exceeds LeafPrimitiveCeiling (15)
      const slice = Array.from(order.subarray(start, start + count));
      const fallbackAxis = cExtents[0] >= cExtents[1] && cExtents[0] >= cExtents[2]
        ? 0
        : (cExtents[1] >= cExtents[2] ? 1 : 2);
      slice.sort((a, b) => centroids[a * 3 + fallbackAxis] - centroids[b * 3 + fallbackAxis]);
      for (let i = 0; i < count; i++) order[start + i] = slice[i];
      mid = count >> 1;
    }

    const leftIdx = allocNode();
    const rightIdx = allocNode();
    node.left = leftIdx;
    node.right = rightIdx;
    stack.push({ nodeIdx: rightIdx, start: start + mid, count: count - mid });
    stack.push({ nodeIdx: leftIdx, start, count: mid });
  }

  return { order, nodes };
}

function computeBiasedPowerOfTwoExponent(span) {
  const safeSpan = Math.max(span, 1e-12);
  const rawStep = safeSpan / 255.0;
  let exp = Math.ceil(Math.log2(rawStep)) + 127;
  exp = Math.max(1, Math.min(254, exp));
  let step = Math.pow(2.0, exp - 127);
  while (step * 255.0 < safeSpan && exp < 254) {
    exp++;
    step = Math.pow(2.0, exp - 127);
  }
  return { exp, step };
}

/**
 * Collapses binary BVH into 64-byte 4-wide quantized nodes (`WideNodeWords = 16` u32s per node).
 * Every inner node greedily opens its largest-surface-area non-leaf child until it holds up to 4 children.
 */
export function collapseBinaryToWideBvh4(binaryNodes, nodeIndexOffset = 0, primIndexOffset = 0) {
  if (binaryNodes.length === 0) {
    const empty = new Uint32Array(WideNodeWords);
    empty[12] = EmptyLink; empty[13] = EmptyLink; empty[14] = EmptyLink; empty[15] = EmptyLink;
    return { wideWords: empty, wideNodeCount: 1 };
  }

  // Handle single-leaf binary root cleanly by wrapping it as child 0 of wide root 0
  if (binaryNodes[0].count > 0) {
    const n = binaryNodes[0];
    const words = new Uint32Array(WideNodeWords);
    encodeWideNodeInto(words, 0, n, [0], binaryNodes, nodeIndexOffset, primIndexOffset, []);
    return { wideWords: words, wideNodeCount: 1 };
  }

  const wideSpecs = [];
  const allocWide = (binIdx) => {
    const wIdx = wideSpecs.length;
    wideSpecs.push({ binIdx, children: [] });
    return wIdx;
  };

  allocWide(0);
  for (let w = 0; w < wideSpecs.length; w++) {
    const spec = wideSpecs[w];
    const rootBin = binaryNodes[spec.binIdx];
    const candidates = [rootBin.left, rootBin.right];

    while (candidates.length < 4) {
      let bestPos = -1;
      let bestArea = -1.0;
      for (let i = 0; i < candidates.length; i++) {
        const bn = binaryNodes[candidates[i]];
        if (bn.count === 0) {
          const a = surfaceArea(bn.minX, bn.minY, bn.minZ, bn.maxX, bn.maxY, bn.maxZ);
          if (a > bestArea) {
            bestArea = a;
            bestPos = i;
          }
        }
      }
      if (bestPos < 0) break;
      const openNode = binaryNodes[candidates[bestPos]];
      candidates.splice(bestPos, 1, openNode.left, openNode.right);
    }

    // Order children by descending surface area so shadow rays hit large opaque occluders first!
    candidates.sort((aIdx, bIdx) => {
      const a = binaryNodes[aIdx], b = binaryNodes[bIdx];
      return surfaceArea(b.minX, b.minY, b.minZ, b.maxX, b.maxY, b.maxZ) -
             surfaceArea(a.minX, a.minY, a.minZ, a.maxX, a.maxY, a.maxZ);
    });

    const childWideLinks = [];
    for (let i = 0; i < candidates.length; i++) {
      const cBin = binaryNodes[candidates[i]];
      if (cBin.count > 0) {
        childWideLinks.push(-1);
      } else {
        childWideLinks.push(allocWide(candidates[i]));
      }
    }
    spec.children = candidates;
    spec.childWideLinks = childWideLinks;
  }

  const wideWords = new Uint32Array(wideSpecs.length * WideNodeWords);
  for (let w = 0; w < wideSpecs.length; w++) {
    const spec = wideSpecs[w];
    encodeWideNodeInto(
      wideWords,
      w * WideNodeWords,
      binaryNodes[spec.binIdx],
      spec.children,
      binaryNodes,
      nodeIndexOffset,
      primIndexOffset,
      spec.childWideLinks
    );
  }

  return { wideWords, wideNodeCount: wideSpecs.length };
}

function encodeWideNodeInto(outU32, wordBase, parentNode, childBinIndices, binaryNodes, nodeOffset, primOffset, childWideLinks) {
  const outF32 = new Float32Array(outU32.buffer, outU32.byteOffset + wordBase * 4, WideNodeWords);
  // Pad parent box slightly outward so float32 origin subtraction never underflows 0
  const ox = Math.fround(parentNode.minX - 1e-5);
  const oy = Math.fround(parentNode.minY - 1e-5);
  const oz = Math.fround(parentNode.minZ - 1e-5);
  const spanX = Math.max(1e-5, parentNode.maxX - ox + 2e-5);
  const spanY = Math.max(1e-5, parentNode.maxY - oy + 2e-5);
  const spanZ = Math.max(1e-5, parentNode.maxZ - oz + 2e-5);

  const qx = computeBiasedPowerOfTwoExponent(spanX);
  const qy = computeBiasedPowerOfTwoExponent(spanY);
  const qz = computeBiasedPowerOfTwoExponent(spanZ);

  outF32[0] = ox;
  outF32[1] = oy;
  outF32[2] = oz;
  outU32[wordBase + 3] = (qx.exp & 0xff) | ((qy.exp & 0xff) << 8) | ((qz.exp & 0xff) << 16);

  let minXPack = 0, maxXPack = 0;
  let minYPack = 0, maxYPack = 0;
  let minZPack = 0, maxZPack = 0;
  const counts = [0, 0, 0, 0];
  const links = [EmptyLink, EmptyLink, EmptyLink, EmptyLink];

  for (let c = 0; c < 4; c++) {
    if (c >= childBinIndices.length) {
      minXPack |= 255 << (c * 8);
      minYPack |= 255 << (c * 8);
      minZPack |= 255 << (c * 8);
      continue;
    }
    const cb = binaryNodes[childBinIndices[c]];
    const loX = Math.max(0, Math.min(255, Math.floor((cb.minX - ox) / qx.step)));
    const hiX = Math.max(loX, Math.min(255, Math.ceil((cb.maxX - ox) / qx.step)));
    const loY = Math.max(0, Math.min(255, Math.floor((cb.minY - oy) / qy.step)));
    const hiY = Math.max(loY, Math.min(255, Math.ceil((cb.maxY - oy) / qy.step)));
    const loZ = Math.max(0, Math.min(255, Math.floor((cb.minZ - oz) / qz.step)));
    const hiZ = Math.max(loZ, Math.min(255, Math.ceil((cb.maxZ - oz) / qz.step)));

    minXPack |= (loX & 0xff) << (c * 8);
    maxXPack |= (hiX & 0xff) << (c * 8);
    minYPack |= (loY & 0xff) << (c * 8);
    maxYPack |= (hiY & 0xff) << (c * 8);
    minZPack |= (loZ & 0xff) << (c * 8);
    maxZPack |= (hiZ & 0xff) << (c * 8);

    if (cb.count > 0) {
      counts[c] = cb.count;
      links[c] = (cb.first + primOffset) >>> 0;
    } else {
      counts[c] = 0;
      links[c] = (childWideLinks[c] + nodeOffset) >>> 0;
    }
  }

  outU32[wordBase + 4]  = minXPack >>> 0;
  outU32[wordBase + 5]  = maxXPack >>> 0;
  outU32[wordBase + 6]  = minYPack >>> 0;
  outU32[wordBase + 7]  = maxYPack >>> 0;
  outU32[wordBase + 8]  = minZPack >>> 0;
  outU32[wordBase + 9]  = maxZPack >>> 0;
  outU32[wordBase + 10] = ((counts[0] & 0xffff) | ((counts[1] & 0xffff) << 16)) >>> 0;
  outU32[wordBase + 11] = ((counts[2] & 0xffff) | ((counts[3] & 0xffff) << 16)) >>> 0;
  outU32[wordBase + 12] = links[0];
  outU32[wordBase + 13] = links[1];
  outU32[wordBase + 14] = links[2];
  outU32[wordBase + 15] = links[3];
}

/**
 * Compiles a triangle mesh into a BLAS4 (64-byte wide nodes + ordered 64-byte GPU triangles + interleaved raster vertex buffer).
 */
export function buildMeshBlas4(mesh, materialsList, castShadowsFlags = null) {
  const triCount = mesh.triangleCount;
  const pos = mesh.positions;
  const nrm = mesh.normals;
  const slots = mesh.materialSlots;

  const primBounds = new Float32Array(triCount * 6);
  let meshMinX = Infinity, meshMinY = Infinity, meshMinZ = Infinity;
  let meshMaxX = -Infinity, meshMaxY = -Infinity, meshMaxZ = -Infinity;

  for (let t = 0; t < triCount; t++) {
    const p = t * 9;
    const x0 = pos[p],     y0 = pos[p + 1], z0 = pos[p + 2];
    const x1 = pos[p + 3], y1 = pos[p + 4], z1 = pos[p + 5];
    const x2 = pos[p + 6], y2 = pos[p + 7], z2 = pos[p + 8];
    const minX = Math.min(x0, x1, x2), maxX = Math.max(x0, x1, x2);
    const minY = Math.min(y0, y1, y2), maxY = Math.max(y0, y1, y2);
    const minZ = Math.min(z0, z1, z2), maxZ = Math.max(z0, z1, z2);
    const b = t * 6;
    primBounds[b]     = minX; primBounds[b + 1] = minY; primBounds[b + 2] = minZ;
    primBounds[b + 3] = maxX; primBounds[b + 4] = maxY; primBounds[b + 5] = maxZ;
    if (minX < meshMinX) meshMinX = minX; if (maxX > meshMaxX) meshMaxX = maxX;
    if (minY < meshMinY) meshMinY = minY; if (maxY > meshMaxY) meshMaxY = maxY;
    if (minZ < meshMinZ) meshMinZ = minZ; if (maxZ > meshMaxZ) meshMaxZ = maxZ;
  }

  const bin = buildBinarySahBvh(primBounds, triCount, 3);
  const wide = collapseBinaryToWideBvh4(bin.nodes, 0, 0);

  // Pack ordered triangles: 4 x vec4f = 16 floats (64 bytes) per triangle
  const orderedTris = new Float32Array(triCount * 16);
  // Also build interleaved hardware raster vertex buffer: 8 floats/vertex (pos.xyz, slotF, norm.xyz, pad) * 3 verts/tri
  const rasterVerts = new Float32Array(triCount * 3 * 8);

  for (let outIdx = 0; outIdx < triCount; outIdx++) {
    const srcTri = bin.order[outIdx];
    const p = srcTri * 9;
    const ax = pos[p],     ay = pos[p + 1], az = pos[p + 2];
    const bx = pos[p + 3], by = pos[p + 4], bz = pos[p + 5];
    const cx = pos[p + 6], cy = pos[p + 7], cz = pos[p + 8];

    const e1x = bx - ax, e1y = by - ay, e1z = bz - az;
    const e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
    let gnx = e1y * e2z - e1z * e2y;
    let gny = e1z * e2x - e1x * e2z;
    let gnz = e1x * e2y - e1y * e2x;
    const gLen = Math.hypot(gnx, gny, gnz) || 1.0;
    gnx /= gLen; gny /= gLen; gnz /= gLen;

    const slot = slots[srcTri];
    const mat = slot < materialsList.length ? materialsList[slot] : null;
    const isThinGlass = mat && (mat.flags & MaterialFlag.ThinDielectric) ? 1 : 0;
    const isSkyDome   = mat && (mat.flags & MaterialFlag.SkyDome) ? 1 : 0;
    const castShadow  = (!isSkyDome && (!castShadowsFlags || castShadowsFlags[srcTri] !== 0)) ? 1 : 0;
    const metaBits = (slot & 0xffff) | (isThinGlass << 16) | (castShadow << 17);

    const octA = packOctahedralNormalF32(nrm[p],     nrm[p + 1], nrm[p + 2]);
    const octB = packOctahedralNormalF32(nrm[p + 3], nrm[p + 4], nrm[p + 5]);
    const octC = packOctahedralNormalF32(nrm[p + 6], nrm[p + 7], nrm[p + 8]);

    const o = outIdx * 16;
    orderedTris[o + 0]  = ax;  orderedTris[o + 1]  = ay;  orderedTris[o + 2]  = az;  orderedTris[o + 3]  = bitcastU32ToF32(metaBits);
    orderedTris[o + 4]  = e1x; orderedTris[o + 5]  = e1y; orderedTris[o + 6]  = e1z; orderedTris[o + 7]  = octA;
    orderedTris[o + 8]  = e2x; orderedTris[o + 9]  = e2y; orderedTris[o + 10] = e2z; orderedTris[o + 11] = octB;
    orderedTris[o + 12] = gnx; orderedTris[o + 13] = gny; orderedTris[o + 14] = gnz; orderedTris[o + 15] = octC;

    const rv = outIdx * 24;
    for (let k = 0; k < 3; k++) {
      const vp = p + k * 3;
      const vb = rv + k * 8;
      rasterVerts[vb + 0] = pos[vp];
      rasterVerts[vb + 1] = pos[vp + 1];
      rasterVerts[vb + 2] = pos[vp + 2];
      rasterVerts[vb + 3] = slot;
      rasterVerts[vb + 4] = nrm[vp];
      rasterVerts[vb + 5] = nrm[vp + 1];
      rasterVerts[vb + 6] = nrm[vp + 2];
      rasterVerts[vb + 7] = gnx * nrm[vp] + gny * nrm[vp + 1] + gnz * nrm[vp + 2];
    }
  }

  return {
    triangleCount: triCount,
    bounds: { min: [meshMinX, meshMinY, meshMinZ], max: [meshMaxX, meshMaxY, meshMaxZ] },
    binaryNodes: bin.nodes,
    order: bin.order,
    wideWords: wide.wideWords,
    wideNodeCount: wide.wideNodeCount,
    orderedTris,
    rasterVerts,
  };
}

/**
 * Computes world-space AABB for an instance with local bounds, uniform scale, Y-up yaw (rad), and translation.
 */
export function computeInstanceWorldAabb(localBounds, scale, yawRad, translation) {
  const cosY = Math.cos(yawRad), sinY = Math.sin(yawRad);
  const xs = [localBounds.min[0] * scale, localBounds.max[0] * scale];
  const ys = [localBounds.min[1] * scale, localBounds.max[1] * scale];
  const zs = [localBounds.min[2] * scale, localBounds.max[2] * scale];
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (const x of xs) {
    for (const y of ys) {
      for (const z of zs) {
        const wx = translation[0] + x * cosY + z * sinY;
        const wy = translation[1] + y;
        const wz = translation[2] - x * sinY + z * cosY;
        if (wx < minX) minX = wx; if (wx > maxX) maxX = wx;
        if (wy < minY) minY = wy; if (wy > maxY) maxY = wy;
        if (wz < minZ) minZ = wz; if (wz > maxZ) maxZ = wz;
      }
    }
  }
  return [minX, minY, minZ, maxX, maxY, maxZ];
}

/**
 * Packs Static BLAS4 + Shared Vehicle BLAS4 + TLAS4 + InstanceRecords into unified GPU buffers.
 * Re-buildable in < 0.05 ms when dynamic vehicles move!
 */
export function assembleTwoLevelSceneBvh(staticBlas, vehicleBlas, instances) {
  const instanceCount = instances.length;
  const instPrimBounds = new Float32Array(instanceCount * 6);
  for (let i = 0; i < instanceCount; i++) {
    const inst = instances[i];
    const blas = inst.isVehicle ? vehicleBlas : staticBlas;
    const box = computeInstanceWorldAabb(blas.bounds, inst.scale, inst.yawRad, inst.translation);
    instPrimBounds.set(box, i * 6);
  }

  // Build TLAS4 with 1 instance per leaf so leaf link directly names the ordered instance!
  const tlasBin = buildBinarySahBvh(instPrimBounds, instanceCount, 1);
  const staticNodeOffset = 0;
  const vehicleNodeOffset = staticBlas.wideNodeCount;
  const tlasNodeOffset = staticBlas.wideNodeCount + vehicleBlas.wideNodeCount;

  const tlasWide = collapseBinaryToWideBvh4(tlasBin.nodes, tlasNodeOffset, 0);
  // Patch TLAS leaf links (counts[c] === 1) from tlasBin.order slot directly to canonical instance index [0..instanceCount-1]
  // so Instance 0 is always Static Scene and Instances 1..N are Vehicles in fixed canonical order!
  for (let n = 0; n < tlasWide.wideNodeCount; n++) {
    const base = n * WideNodeWords;
    const c01 = tlasWide.wideWords[base + 10], c23 = tlasWide.wideWords[base + 11];
    const counts = [c01 & 0xffff, c01 >>> 16, c23 & 0xffff, c23 >>> 16];
    for (let c = 0; c < 4; c++) {
      const lnk = tlasWide.wideWords[base + 12 + c];
      if (lnk !== EmptyLink && counts[c] > 0) {
        tlasWide.wideWords[base + 12 + c] = tlasBin.order[lnk] >>> 0;
      }
    }
  }

  const instanceTableNodeOffset = tlasNodeOffset + tlasWide.wideNodeCount;
  const totalWords = (instanceTableNodeOffset + instanceCount) * WideNodeWords;

  const bvhWords = new Uint32Array(totalWords);
  bvhWords.set(staticBlas.wideWords, 0);

  // Copy vehicle BLAS4 and patch its inner child links by +vehicleNodeOffset
  const vehWords = vehicleBlas.wideWords.slice();
  for (let n = 0; n < vehicleBlas.wideNodeCount; n++) {
    const base = n * WideNodeWords;
    const c01 = vehWords[base + 10], c23 = vehWords[base + 11];
    const counts = [c01 & 0xffff, c01 >>> 16, c23 & 0xffff, c23 >>> 16];
    for (let c = 0; c < 4; c++) {
      const lnk = vehWords[base + 12 + c];
      if (lnk !== EmptyLink && counts[c] === 0) {
        vehWords[base + 12 + c] = (lnk + vehicleNodeOffset) >>> 0;
      }
    }
  }
  bvhWords.set(vehWords, vehicleNodeOffset * WideNodeWords);
  bvhWords.set(tlasWide.wideWords, tlasNodeOffset * WideNodeWords);

  // Write InstanceRecords in canonical order [0..instanceCount-1]
  const instWordsOffset = instanceTableNodeOffset * WideNodeWords;
  const bvhFloats = new Float32Array(bvhWords.buffer);
  const staticTriOffset = 0;
  const vehicleTriOffset = staticBlas.triangleCount;

  for (let slotIdx = 0; slotIdx < instanceCount; slotIdx++) {
    const inst = instances[slotIdx];

    const wBase = instWordsOffset + slotIdx * InstanceRecordWords;
    const cosY = Math.cos(inst.yawRad);
    const sinY = Math.sin(inst.yawRad);
    const scale = inst.scale;
    const invScale = 1.0 / Math.max(1e-6, scale);

    // Row 0 (vec4f): Tx, Ty, Tz, Scale
    bvhFloats[wBase + 0] = inst.translation[0];
    bvhFloats[wBase + 1] = inst.translation[1];
    bvhFloats[wBase + 2] = inst.translation[2];
    bvhFloats[wBase + 3] = scale;

    // Row 1 (vec4f): CosYaw, SinYaw, InvScale, CastShadows
    bvhFloats[wBase + 4] = cosY;
    bvhFloats[wBase + 5] = sinY;
    bvhFloats[wBase + 6] = invScale;
    bvhFloats[wBase + 7] = inst.castShadows !== false ? 1.0 : 0.0;

    // Row 2 (vec4u): BlasRootNode, TriBaseOffset, BodyPaintSwap, CaliperSwap
    bvhWords[wBase + 8]  = inst.isVehicle ? vehicleNodeOffset : staticNodeOffset;
    bvhWords[wBase + 9]  = inst.isVehicle ? vehicleTriOffset  : staticTriOffset;
    bvhWords[wBase + 10] = inst.bodyPaintSlot ?? VehicleBodyPaintSentinel;
    bvhWords[wBase + 11] = inst.caliperSlot   ?? VehicleBrakeCaliperSentinel;

    // Row 3 (vec4f): PrevTx, PrevTy, PrevTz, PrevYawRad
    const prevT = inst.prevTranslation || inst.translation;
    bvhFloats[wBase + 12] = prevT[0];
    bvhFloats[wBase + 13] = prevT[1];
    bvhFloats[wBase + 14] = prevT[2];
    bvhFloats[wBase + 15] = inst.prevYawRad ?? inst.yawRad;
  }

  return {
    bvhWords,
    tlasRootNode: tlasNodeOffset,
    instanceTableWordOffset: instWordsOffset / 4, // in vec4u units!
    instanceCount,
    staticTriOffset,
    vehicleTriOffset,
  };
}
