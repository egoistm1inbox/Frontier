/*====================================================================================================================================
                                                      EMISSIVELIGHTHIERARCHY.JS
====================================================================================================================================*/
// Unified GPU Luminaire & Emissive Surface Register + Conty Estevez & Kulla (2018) Binary Importance Light Tree.

export const LuminaireCategory = Object.freeze({
  AreaQuad:       0,
  PhotometricIes: 1,
  LinearTube:     2,
});

function normalize3(v, fb = [0, -1, 0]) {
  const l = Math.hypot(v[0], v[1], v[2]);
  return l > 1e-8 ? [v[0] / l, v[1] / l, v[2] / l] : fb;
}

function cross3(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function sub3(a, b) {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

export function makeAimedAreaQuadLight({
  id,
  name,
  group = "studio",
  center,
  aimTarget,
  width,
  height,
  radiance,
  twoSided = false,
  enabled = true,
}) {
  const aimDir = normalize3(sub3(aimTarget, center), [0, -1, 0]);
  const refUp = Math.abs(aimDir[1]) < 0.95 ? [0, 1, 0] : [0, 0, -1];
  const right = normalize3(cross3(refUp, aimDir), [1, 0, 0]);
  const up = normalize3(cross3(aimDir, right), [0, 0, -1]);
  const halfW = width * 0.5;
  const halfH = height * 0.5;
  return {
    id,
    name,
    group,
    enabled,
    category: LuminaireCategory.AreaQuad,
    center: [...center],
    axisU: [right[0] * halfW, right[1] * halfW, right[2] * halfW],
    paramU: halfW,
    axisV: [up[0] * halfH, up[1] * halfH, up[2] * halfH],
    paramV: halfH,
    emitNormal: aimDir,
    radiance: [...radiance],
    extra: twoSided ? 1.0 : 0.0,
    fluxPower: (radiance[0] * 0.2126 + radiance[1] * 0.7152 + radiance[2] * 0.0722) * width * height * Math.PI,
    boundRadius: Math.hypot(halfW, halfH),
  };
}

export function makeAimedPhotometricLight({
  id,
  name,
  group = "studio",
  position,
  aimTarget,
  intensityRgb,
  range = 24.0,
  lensRadius = 0.14,
  profileId = 0,
  enabled = true,
}) {
  const beamAxis = normalize3(sub3(aimTarget, position), [0, -1, 0]);
  const refUp = Math.abs(beamAxis[1]) < 0.95 ? [0, 1, 0] : [1, 0, 0];
  const zeroAz = normalize3(cross3(refUp, beamAxis), [1, 0, 0]);
  return {
    id,
    name,
    group,
    enabled,
    category: LuminaireCategory.PhotometricIes,
    center: [...position],
    axisU: zeroAz,
    paramU: lensRadius,
    axisV: beamAxis,
    paramV: range,
    emitNormal: beamAxis,
    radiance: [...intensityRgb],
    extra: profileId,
    fluxPower: (intensityRgb[0] * 0.2126 + intensityRgb[1] * 0.7152 + intensityRgb[2] * 0.0722) * 2.4,
    boundRadius: lensRadius,
  };
}

export function makeLinearTubeLight({
  id,
  name,
  group = "emissive",
  pointA,
  pointB,
  emitNormal = [0, -1, 0],
  tubeRadius = 0.045,
  range = 18.0,
  radiance,
  enabled = true,
}) {
  const center = [
    0.5 * (pointA[0] + pointB[0]),
    0.5 * (pointA[1] + pointB[1]),
    0.5 * (pointA[2] + pointB[2]),
  ];
  const halfSeg = [
    0.5 * (pointB[0] - pointA[0]),
    0.5 * (pointB[1] - pointA[1]),
    0.5 * (pointB[2] - pointA[2]),
  ];
  const halfLen = Math.hypot(halfSeg[0], halfSeg[1], halfSeg[2]);
  const norm = normalize3(emitNormal, [0, -1, 0]);
  return {
    id,
    name,
    group,
    enabled,
    category: LuminaireCategory.LinearTube,
    center,
    axisU: halfSeg,
    paramU: tubeRadius,
    axisV: norm,
    paramV: range,
    emitNormal: norm,
    radiance: [...radiance],
    extra: 1.0,
    fluxPower: (radiance[0] * 0.2126 + radiance[1] * 0.7152 + radiance[2] * 0.0722) * (2.0 * halfLen * 2.0 * tubeRadius) * Math.PI,
    boundRadius: halfLen + tubeRadius,
  };
}

/**
 * Builds a binary Conty Estevez & Kulla (2018) importance light BVH over active luminaires
 * and packs Materials + Luminaires + LightTree + IES LUTs into one unified Float32Array (`MaterialsAndLights`).
 *
 * Buffer Layout (in vec4f units):
 *   [0 .. 255]                       : 64 Materials * 4 vec4f = 256 vec4fs
 *   [luminaireBase .. +4*L]          : L Luminaires * 4 vec4f
 *   [treeBase .. +2*T]               : T Binary LightTree nodes * 2 vec4f:
 *                                      vec0 = (BoundsCenter.xyz, BoundRadius)
 *                                      vec1 = (FluxPower, bitcast<f32>(LeftOrLeaf), bitcast<f32>(RightIndex), ConeCosHalfAngle)
 *   [iesBase .. +1024*5]             : 5 IES Profiles * 1024 vec4fs (4096 floats each)
 */
const _u32Buf = new Uint32Array(1);
const _f32Buf = new Float32Array(_u32Buf.buffer);
function u32AsF32(u) {
  _u32Buf[0] = u >>> 0;
  return _f32Buf[0];
}

export function packUnifiedMaterialsAndLightsBuffer(materialRegister, allLuminaires, iesCatalog, groupScaleMultipliers = {}) {
  const active = [];
  for (let i = 0; i < allLuminaires.length; i++) {
    const l = allLuminaires[i];
    if (!l.enabled) continue;
    const mult = groupScaleMultipliers[l.group] ?? 1.0;
    if (mult <= 1e-5) continue;
    active.push({
      ...l,
      scaledRadiance: [l.radiance[0] * mult, l.radiance[1] * mult, l.radiance[2] * mult],
      scaledFlux: Math.max(1e-4, l.fluxPower * mult),
    });
  }

  const L = active.length;
  // Build binary light tree over active[0..L-1]
  const treeNodes = [];
  const indices = Array.from({ length: L }, (_, i) => i);

  const buildNode = (start, count) => {
    const nodeIdx = treeNodes.length;
    treeNodes.push(null);

    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    let totalFlux = 0.0;

    for (let i = start; i < start + count; i++) {
      const lum = active[indices[i]];
      const r = lum.boundRadius;
      if (lum.center[0] - r < minX) minX = lum.center[0] - r;
      if (lum.center[1] - r < minY) minY = lum.center[1] - r;
      if (lum.center[2] - r < minZ) minZ = lum.center[2] - r;
      if (lum.center[0] + r > maxX) maxX = lum.center[0] + r;
      if (lum.center[1] + r > maxY) maxY = lum.center[1] + r;
      if (lum.center[2] + r > maxZ) maxZ = lum.center[2] + r;
      totalFlux += lum.scaledFlux;
    }

    const cx = 0.5 * (minX + maxX);
    const cy = 0.5 * (minY + maxY);
    const cz = 0.5 * (minZ + maxZ);
    const radius = Math.max(0.05, 0.5 * Math.hypot(maxX - minX, maxY - minY, maxZ - minZ));

    if (count === 1) {
      const leafIdx = indices[start];
      treeNodes[nodeIdx] = {
        center: [cx, cy, cz],
        radius,
        flux: totalFlux,
        leftOrLeaf: (0x80000000 | leafIdx) >>> 0,
        right: 0xffffffff,
      };
      return nodeIdx;
    }

    const ex = maxX - minX, ey = maxY - minY, ez = maxZ - minZ;
    const axis = ex >= ey && ex >= ez ? 0 : (ey >= ez ? 1 : 2);
    const sub = indices.slice(start, start + count);
    sub.sort((a, b) => active[a].center[axis] - active[b].center[axis]);
    for (let i = 0; i < count; i++) indices[start + i] = sub[i];

    const mid = count >> 1;
    const leftChild = buildNode(start, mid);
    const rightChild = buildNode(start + mid, count - mid);

    treeNodes[nodeIdx] = {
      center: [cx, cy, cz],
      radius,
      flux: totalFlux,
      leftOrLeaf: leftChild >>> 0,
      right: rightChild >>> 0,
    };
    return nodeIdx;
  };

  if (L > 0) {
    buildNode(0, L);
  } else {
    treeNodes.push({
      center: [0, 0, 0],
      radius: 0.1,
      flux: 0.0,
      leftOrLeaf: 0xffffffff,
      right: 0xffffffff,
    });
  }

  const materialVec4Count = 64 * 4;
  const luminaireBaseVec4 = materialVec4Count;
  const luminaireVec4Count = Math.max(1, L) * 4;
  const treeBaseVec4 = luminaireBaseVec4 + luminaireVec4Count;
  const treeVec4Count = treeNodes.length * 2;
  const iesBaseVec4 = treeBaseVec4 + treeVec4Count;
  const iesVec4Count = iesCatalog.packedFloats.length / 4;

  const totalVec4 = iesBaseVec4 + iesVec4Count;
  const packed = new Float32Array(totalVec4 * 4);

  // 1. Materials [0 .. 256 vec4f]
  packed.set(materialRegister.packFloat32(64), 0);

  // 2. Luminaires
  for (let i = 0; i < L; i++) {
    const lum = active[i];
    const base = (luminaireBaseVec4 + i * 4) * 4;
    packed[base + 0]  = lum.center[0];
    packed[base + 1]  = lum.center[1];
    packed[base + 2]  = lum.center[2];
    packed[base + 3]  = lum.category;

    packed[base + 4]  = lum.axisU[0];
    packed[base + 5]  = lum.axisU[1];
    packed[base + 6]  = lum.axisU[2];
    packed[base + 7]  = lum.paramU;

    packed[base + 8]  = lum.axisV[0];
    packed[base + 9]  = lum.axisV[1];
    packed[base + 10] = lum.axisV[2];
    packed[base + 11] = lum.paramV;

    packed[base + 12] = lum.scaledRadiance[0];
    packed[base + 13] = lum.scaledRadiance[1];
    packed[base + 14] = lum.scaledRadiance[2];
    packed[base + 15] = lum.extra;
  }

  // 3. LightTree Nodes
  for (let i = 0; i < treeNodes.length; i++) {
    const tn = treeNodes[i];
    const base = (treeBaseVec4 + i * 2) * 4;
    packed[base + 0] = tn.center[0];
    packed[base + 1] = tn.center[1];
    packed[base + 2] = tn.center[2];
    packed[base + 3] = tn.radius;

    packed[base + 4] = tn.flux;
    packed[base + 5] = u32AsF32(tn.leftOrLeaf);
    packed[base + 6] = u32AsF32(tn.right);
    packed[base + 7] = 0.0;
  }

  // 4. IES Profiles
  packed.set(iesCatalog.packedFloats, iesBaseVec4 * 4);

  return {
    packed,
    activeCount: L,
    luminaireBaseVec4,
    treeBaseVec4,
    treeNodeCount: treeNodes.length,
    iesBaseVec4,
  };
}
