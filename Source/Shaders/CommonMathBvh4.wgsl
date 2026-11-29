/*====================================================================================================================================
                                                        COMMONMATHBVH4.WGSL
====================================================================================================================================*/
// Strict WGSL 1.0 shared library (zero ptr<storage> arguments for universal WebGPU compatibility):
//   - FrameUniforms (@group(0) @binding(0))
//   - Two-Level 64-byte 4-Wide Quantized BVH4 (TLAS4 + BLAS4) (@binding(1) sSceneBvh, @binding(2) sSceneTriangles)
//   - Unified Materials + AreaQuad + LinearTube + 128x32 Type-C IES Luminaires (@binding(3) sMaterialsAndLights)

const PI      : f32 = 3.141592653589793;
const INV_PI  : f32 = 0.3183098861837907;
const TAU     : f32 = 6.283185307179586;
const EMPTY_LINK : u32 = 0xffffffffu;

const VEHICLE_PAINT_SENTINEL   : u32 = 62u;
const VEHICLE_CALIPER_SENTINEL : u32 = 63u;

const MAT_FLAG_THIN_GLASS : u32 = 1u;
const MAT_FLAG_EMISSIVE   : u32 = 2u;
const MAT_FLAG_SKYDOME    : u32 = 4u;

// Camera-centred toroidal surfel clipmap (must match Source/SurfelGI/ToroidalSurfelClipmap.js)
const CLIPMAP_LEVELS          : i32 = 6;
const CLIPMAP_RES             : i32 = 32;
const CLIPMAP_MASK            : i32 = 31;
const CLIPMAP_CELLS_PER_LEVEL : u32 = 32768u;
const CLIPMAP_TOTAL_CELLS     : u32 = 196608u;

struct FrameUniforms {
  ViewProj          : mat4x4f,
  PrevViewProj      : mat4x4f,
  InvViewProj       : mat4x4f,
  CameraPosAndTime  : vec4f,   // xyz = CameraPos, w = TimeSec
  ViewportAndFrame  : vec4u,   // x = Width, y = Height, z = FrameIndex, w = RenderMode
  BvhAndLightMeta   : vec4u,   // x = TlasRootNode, y = InstanceTableVec4Offset, z = LuminaireCount, w = LuminaireBaseVec4
  TreeAndIesMeta    : vec4u,   // x = LightTreeBaseVec4, y = LightTreeNodeCount, z = IesBaseVec4, w = SurfelCount
  Cascade0Min       : vec4f,   // xyz = reserved, w = f32(GridHeaderWordCount)
  Cascade0InvCell   : vec4f,   // xyz = reserved, w = HistoryValidFlag (0 or 1)
  Cascade1Min       : vec4f,   // xyz = reserved, w = SubSurfelContactRange
  Cascade1InvCell   : vec4f,   // xyz = reserved, w = SurfelWarmupBurstFlag
  SkyTopAndExposure : vec4f,   // xyz = SkyTopAmbient, w = ExposureScale
  SkyGroundAndFlags : vec4f,   // xyz = SkyGroundAmbient, w = FlagsBitmaskF (bit0=DustMotes, bit1=EnableReflections, bit2=EnableContactRay)
  QualityKnobs      : vec4f,   // x = GiMultiplier, y = ShadowSoftness, z = SpecularMultiplier, w = SplitScreenNormX
  GiTraceKnobs      : vec4f,   // x = GiRaysPerSurfel, y = GiMaxTraceDist, z = SurfelDiffusionStrength, w = ReflMaxTraceDist
  ClipmapMeta       : vec4f,   // x = Level-0 cell size (m), y = 1 / Level-0 cell size, z = LOD detail, w = reserved
  ClipmapOrigin     : array<vec4i, 6>, // xyz = world-cell origin of each toroidal clipmap window (level L cell = x * 2^L)
};

@group(0) @binding(0) var<uniform> uFrame : FrameUniforms;
@group(0) @binding(1) var<storage, read> sSceneBvh : array<vec4u>;
@group(0) @binding(2) var<storage, read> sSceneTriangles : array<vec4f>;
@group(0) @binding(3) var<storage, read> sMaterialsAndLights : array<vec4f>;

/*------------------------------------------------------------------------------------------------------------------------------------
  HASHING, QUASI-RANDOM SAMPLING & BASIS HELPERS
------------------------------------------------------------------------------------------------------------------------------------*/
fn PcgHash(input: u32) -> u32 {
  let state = input * 747796405u + 2891336453u;
  let word = ((state >> ((state >> 28u) + 4u)) ^ state) * 277803737u;
  return (word >> 22u) ^ word;
}

fn HashToUnitFloat(seed: u32) -> f32 {
  return f32(PcgHash(seed)) * (1.0 / 4294967296.0);
}

fn SampleR2Sequence(index: u32, jitter: vec2f) -> vec2f {
  let f = f32(index + 1u);
  return fract(jitter + vec2f(f * 0.7548776662, f * 0.5698402910));
}

fn BuildOrthonormalBasis(n: vec3f) -> mat3x3f {
  let signZ = select(-1.0, 1.0, n.z >= 0.0);
  let a = -1.0 / (signZ + n.z);
  let b = n.x * n.y * a;
  let t = vec3f(1.0 + signZ * n.x * n.x * a, signZ * b, -signZ * n.x);
  let btan = vec3f(b, signZ + n.y * n.y * a, -n.y);
  return mat3x3f(normalize(t), normalize(btan), n);
}

fn SampleCosineHemisphere(u: vec2f, n: vec3f) -> vec3f {
  let phi = TAU * u.x;
  let cosTheta = sqrt(clamp(1.0 - u.y, 0.0, 1.0));
  let sinTheta = sqrt(clamp(u.y, 0.0, 1.0));
  let basis = BuildOrthonormalBasis(n);
  return normalize(basis[0] * (cos(phi) * sinTheta) + basis[1] * (sin(phi) * sinTheta) + basis[2] * cosTheta);
}

fn UnpackOctNormal(packedF32: f32) -> vec3f {
  let u = bitcast<u32>(packedF32);
  let qx = f32(i32(u << 16u) >> 16) * (1.0 / 32767.0);
  let qz = f32(i32(u) >> 16) * (1.0 / 32767.0);
  var n = vec3f(qx, 1.0 - abs(qx) - abs(qz), qz);
  if (n.y < 0.0) {
    let ox = (1.0 - abs(n.z)) * select(-1.0, 1.0, n.x >= 0.0);
    let oz = (1.0 - abs(n.x)) * select(-1.0, 1.0, n.z >= 0.0);
    n.x = ox;
    n.z = oz;
  }
  return normalize(n);
}

fn SafeInverseRayDir(d: vec3f) -> vec3f {
  let eps = 1e-8;
  let sx = select(-1.0, 1.0, d.x >= 0.0);
  let sy = select(-1.0, 1.0, d.y >= 0.0);
  let sz = select(-1.0, 1.0, d.z >= 0.0);
  return vec3f(
    1.0 / select(d.x, sx * eps, abs(d.x) < eps),
    1.0 / select(d.y, sy * eps, abs(d.y) < eps),
    1.0 / select(d.z, sz * eps, abs(d.z) < eps)
  );
}

fn EvaluateSkyEnvironment(dir: vec3f) -> vec3f {
  let skyTop = uFrame.SkyTopAndExposure.xyz;
  let skyGround = uFrame.SkyGroundAndFlags.xyz;
  let upT = smoothstep(-0.18, 0.65, dir.y);
  let horizon = mix(skyGround, skyTop, 0.55) * 1.15;
  let dome = mix(skyGround, skyTop, upT);
  let hBand = exp(-abs(dir.y) * 5.0);
  return mix(dome, horizon, hBand * 0.35);
}

/*------------------------------------------------------------------------------------------------------------------------------------
  MATERIAL UNPACKING (`sMaterialsAndLights` [0 .. 255] = 64 materials * 4 vec4f)
------------------------------------------------------------------------------------------------------------------------------------*/
struct GpuMaterial {
  albedo        : vec3f,
  roughness     : f32,
  emission      : vec3f,
  metalness     : f32,
  coatWeight    : f32,
  coatRoughness : f32,
  specWeight    : f32,
  ior           : f32,
  transmission  : f32,
  flags         : u32,
};

fn LoadMaterial(slot: u32) -> GpuMaterial {
  let base = min(slot, 63u) * 4u;
  let v0 = sMaterialsAndLights[base + 0u];
  let v1 = sMaterialsAndLights[base + 1u];
  let v2 = sMaterialsAndLights[base + 2u];
  let v3 = sMaterialsAndLights[base + 3u];
  var m : GpuMaterial;
  m.albedo        = v0.xyz;
  m.roughness     = clamp(v0.w, 0.035, 1.0);
  m.emission      = v1.xyz;
  m.metalness     = clamp(v1.w, 0.0, 1.0);
  m.coatWeight    = clamp(v2.x, 0.0, 1.0);
  m.coatRoughness = clamp(v2.y, 0.025, 1.0);
  m.specWeight    = clamp(v2.z, 0.0, 1.0);
  m.ior           = max(1.01, v2.w);
  m.transmission  = v3.x;
  m.flags         = u32(v3.y + 0.5);
  return m;
}

/*------------------------------------------------------------------------------------------------------------------------------------
  64-BYTE 4-WIDE QUANTIZED BVH4 TRAVERSAL (TLAS4 + BLAS4)
------------------------------------------------------------------------------------------------------------------------------------*/
struct InstanceData {
  translation : vec3f,
  scale       : f32,
  cosYaw      : f32,
  sinYaw      : f32,
  invScale    : f32,
  castShadow  : f32,
  blasRoot    : u32,
  triOffset   : u32,
  paintSlot   : u32,
  caliperSlot : u32,
  prevTrans   : vec3f,
  prevYaw     : f32,
};

fn LoadInstanceRecord(instIdx: u32) -> InstanceData {
  let base = uFrame.BvhAndLightMeta.y + instIdx * 4u;
  let r0 = bitcast<vec4f>(sSceneBvh[base + 0u]);
  let r1 = bitcast<vec4f>(sSceneBvh[base + 1u]);
  let r2 = sSceneBvh[base + 2u];
  let r3 = bitcast<vec4f>(sSceneBvh[base + 3u]);
  var d : InstanceData;
  d.translation = r0.xyz;
  d.scale       = r0.w;
  d.cosYaw      = r1.x;
  d.sinYaw      = r1.y;
  d.invScale    = r1.z;
  d.castShadow  = r1.w;
  d.blasRoot    = r2.x;
  d.triOffset   = r2.y;
  d.paintSlot   = r2.z;
  d.caliperSlot = r2.w;
  d.prevTrans   = r3.xyz;
  d.prevYaw     = r3.w;
  return d;
}

fn WorldPointToObject(p: vec3f, inst: InstanceData) -> vec3f {
  let d = p - inst.translation;
  let rx =  d.x * inst.cosYaw - d.z * inst.sinYaw;
  let rz =  d.x * inst.sinYaw + d.z * inst.cosYaw;
  return vec3f(rx, d.y, rz) * inst.invScale;
}

fn WorldDirToObjectUnnorm(dir: vec3f, inst: InstanceData) -> vec3f {
  let rx =  dir.x * inst.cosYaw - dir.z * inst.sinYaw;
  let rz =  dir.x * inst.sinYaw + dir.z * inst.cosYaw;
  return vec3f(rx, dir.y, rz) * inst.invScale;
}

fn ObjectNormalToWorld(nObj: vec3f, inst: InstanceData) -> vec3f {
  return normalize(vec3f(
     nObj.x * inst.cosYaw + nObj.z * inst.sinYaw,
     nObj.y,
    -nObj.x * inst.sinYaw + nObj.z * inst.cosYaw
  ));
}

struct WideChildHits {
  tNear  : vec4f,
  valid  : vec4<bool>,
  counts : vec4u,
  links  : vec4u,
};

fn IntersectWideNode4(nodeIdx: u32, rayOrig: vec3f, invDir: vec3f, tMax: f32) -> WideChildHits {
  let base = nodeIdx * 4u;
  let w0 = sSceneBvh[base + 0u];
  let w1 = sSceneBvh[base + 1u];
  let w2 = sSceneBvh[base + 2u];
  let w3 = sSceneBvh[base + 3u];

  let parentOrig = vec3f(bitcast<f32>(w0.x), bitcast<f32>(w0.y), bitcast<f32>(w0.z));
  let expPack = w0.w;
  let stepX = ldexp(1.0, i32(expPack & 0xffu) - 127);
  let stepY = ldexp(1.0, i32((expPack >> 8u) & 0xffu) - 127);
  let stepZ = ldexp(1.0, i32((expPack >> 16u) & 0xffu) - 127);

  let qMinX = vec4f(f32(w1.x & 0xffu), f32((w1.x >> 8u) & 0xffu), f32((w1.x >> 16u) & 0xffu), f32(w1.x >> 24u));
  let qMaxX = vec4f(f32(w1.y & 0xffu), f32((w1.y >> 8u) & 0xffu), f32((w1.y >> 16u) & 0xffu), f32(w1.y >> 24u));
  let qMinY = vec4f(f32(w1.z & 0xffu), f32((w1.z >> 8u) & 0xffu), f32((w1.z >> 16u) & 0xffu), f32(w1.z >> 24u));
  let qMaxY = vec4f(f32(w1.w & 0xffu), f32((w1.w >> 8u) & 0xffu), f32((w1.w >> 16u) & 0xffu), f32(w1.w >> 24u));
  let qMinZ = vec4f(f32(w2.x & 0xffu), f32((w2.x >> 8u) & 0xffu), f32((w2.x >> 16u) & 0xffu), f32(w2.x >> 24u));
  let qMaxZ = vec4f(f32(w2.y & 0xffu), f32((w2.y >> 8u) & 0xffu), f32((w2.y >> 16u) & 0xffu), f32(w2.y >> 24u));

  let relOrig = parentOrig - rayOrig;
  let tx0 = (relOrig.x + qMinX * stepX) * invDir.x;
  let tx1 = (relOrig.x + qMaxX * stepX) * invDir.x;
  let ty0 = (relOrig.y + qMinY * stepY) * invDir.y;
  let ty1 = (relOrig.y + qMaxY * stepY) * invDir.y;
  let tz0 = (relOrig.z + qMinZ * stepZ) * invDir.z;
  let tz1 = (relOrig.z + qMaxZ * stepZ) * invDir.z;

  let tEnter = max(max(min(tx0, tx1), min(ty0, ty1)), max(min(tz0, tz1), vec4f(0.0)));
  let tExit  = min(min(max(tx0, tx1), max(ty0, ty1)), min(max(tz0, tz1), vec4f(tMax)));

  let counts = vec4u(w2.z & 0xffffu, w2.z >> 16u, w2.w & 0xffffu, w2.w >> 16u);
  let valid  = (w3 != vec4u(EMPTY_LINK)) & (tExit >= tEnter);

  var out : WideChildHits;
  out.tNear  = tEnter;
  out.valid  = valid;
  out.counts = counts;
  out.links  = w3;
  return out;
}

fn SortFourByDistanceDesc(dists: ptr<function, vec4f>, payloads: ptr<function, vec4u>) {
  if ((*dists).x < (*dists).y) { let td = (*dists).x; (*dists).x = (*dists).y; (*dists).y = td; let tp = (*payloads).x; (*payloads).x = (*payloads).y; (*payloads).y = tp; }
  if ((*dists).z < (*dists).w) { let td = (*dists).z; (*dists).z = (*dists).w; (*dists).w = td; let tp = (*payloads).z; (*payloads).z = (*payloads).w; (*payloads).w = tp; }
  if ((*dists).x < (*dists).z) { let td = (*dists).x; (*dists).x = (*dists).z; (*dists).z = td; let tp = (*payloads).x; (*payloads).x = (*payloads).z; (*payloads).z = tp; }
  if ((*dists).y < (*dists).w) { let td = (*dists).y; (*dists).y = (*dists).w; (*dists).w = td; let tp = (*payloads).y; (*payloads).y = (*payloads).w; (*payloads).w = tp; }
  if ((*dists).y < (*dists).z) { let td = (*dists).y; (*dists).y = (*dists).z; (*dists).z = td; let tp = (*payloads).y; (*payloads).y = (*payloads).z; (*payloads).z = tp; }
}

struct ShadowTraceResult {
  transmittance : vec3f,
  firstBlockerT : f32,
};

fn TraceShadowTransmittance(worldOrig: vec3f, worldDir: vec3f, tMin: f32, tMax: f32) -> ShadowTraceResult {
  var res : ShadowTraceResult;
  res.transmittance = vec3f(1.0);
  res.firstBlockerT = -1.0;

  let worldInvDir = SafeInverseRayDir(worldDir);
  var tlasStack : array<u32, 16>;
  var tlasPtr : i32 = 0;
  tlasStack[0] = uFrame.BvhAndLightMeta.x;

  var guardTlas : u32 = 0u;
  while (tlasPtr >= 0 && guardTlas < 64u) {
    guardTlas += 1u;
    let tlasItem = tlasStack[tlasPtr];
    tlasPtr -= 1;

    let tlasCnt = tlasItem >> 28u;
    let tlasIdx = tlasItem & 0x0fffffffu;

    if (tlasCnt == 0u) {
      let hits = IntersectWideNode4(tlasIdx, worldOrig, worldInvDir, tMax);
      var dists = select(vec4f(-1.0), hits.tNear, hits.valid);
      var links = (min(hits.counts, vec4u(15u)) << vec4u(28u)) | (hits.links & vec4u(0x0fffffffu));
      SortFourByDistanceDesc(&dists, &links);
      for (var c = 0u; c < 4u; c += 1u) {
        if (dists[c] >= 0.0 && tlasPtr < 15) {
          tlasPtr += 1;
          tlasStack[tlasPtr] = links[c];
        }
      }
      continue;
    }

    let inst = LoadInstanceRecord(tlasIdx);
    if (inst.castShadow < 0.5) {
      continue;
    }

    let objOrig = WorldPointToObject(worldOrig, inst);
    let objDir  = WorldDirToObjectUnnorm(worldDir, inst);
    let objInv  = SafeInverseRayDir(objDir);

    var blasStack : array<u32, 24>;
    var blasPtr : i32 = 0;
    blasStack[0] = inst.blasRoot;

    var guardBlas : u32 = 0u;
    while (blasPtr >= 0 && guardBlas < 160u) {
      guardBlas += 1u;
      let item = blasStack[blasPtr];
      blasPtr -= 1;

      let primCnt = item >> 28u;
      let linkIdx = item & 0x0fffffffu;

      if (primCnt == 0u) {
        let ch = IntersectWideNode4(linkIdx, objOrig, objInv, tMax);
        var dists = select(vec4f(-1.0), ch.tNear, ch.valid);
        var links = (min(ch.counts, vec4u(15u)) << vec4u(28u)) | (ch.links & vec4u(0x0fffffffu));
        SortFourByDistanceDesc(&dists, &links);
        for (var c = 0u; c < 4u; c += 1u) {
          if (dists[c] >= 0.0 && blasPtr < 23) {
            blasPtr += 1;
            blasStack[blasPtr] = links[c];
          }
        }
      } else {
        let triStart = inst.triOffset + linkIdx;
        for (var k = 0u; k < primCnt; k += 1u) {
          let tb = (triStart + k) * 4u;
          let v0 = sSceneTriangles[tb + 0u];
          let metaWord = bitcast<u32>(v0.w);
          if ((metaWord & (1u << 17u)) == 0u) {
            continue;
          }
          let e1 = sSceneTriangles[tb + 1u].xyz;
          let e2 = sSceneTriangles[tb + 2u].xyz;

          let pvec = cross(objDir, e2);
          let det  = dot(e1, pvec);
          if (abs(det) <= 1e-9) {
            continue;
          }
          let signDet = select(-1.0, 1.0, det > 0.0);
          let absDet  = abs(det);
          let tvec    = objOrig - v0.xyz;
          let uScaled = dot(tvec, pvec) * signDet;
          if (uScaled < 0.0 || uScaled > absDet) {
            continue;
          }
          let qvec    = cross(tvec, e1);
          let vScaled = dot(objDir, qvec) * signDet;
          if (vScaled < 0.0 || (uScaled + vScaled) > absDet) {
            continue;
          }
          let tScaled = dot(e2, qvec) * signDet;
          if (tScaled <= tMin * absDet || tScaled >= tMax * absDet) {
            continue;
          }

          let hitT = tScaled / absDet;
          if ((metaWord & (1u << 16u)) != 0u) {
            let gNormObj = sSceneTriangles[tb + 3u].xyz;
            let cosIn = clamp(abs(dot(normalize(objDir), gNormObj)), 0.05, 1.0);
            let f0 = 0.042;
            let fresnel = f0 + (1.0 - f0) * pow(1.0 - cosIn, 5.0);
            let sheetPass = clamp(1.0 - fresnel, 0.15, 0.96);
            res.transmittance *= vec3f(0.82, 0.87, 0.89) * sheetPass;
            if (res.firstBlockerT < 0.0) {
              res.firstBlockerT = hitT;
            }
            if (max(res.transmittance.x, max(res.transmittance.y, res.transmittance.z)) < 0.02) {
              res.transmittance = vec3f(0.0);
              return res;
            }
          } else {
            res.transmittance = vec3f(0.0);
            res.firstBlockerT = hitT;
            return res;
          }
        }
      }
    }
  }
  return res;
}

struct ClosestHitResult {
  hit         : bool,
  distance    : f32,
  worldPos    : vec3f,
  worldNormal : vec3f,
  geomNormal  : vec3f,
  matSlot     : u32,
  instanceIdx : u32,
};

fn TraceClosestHit(worldOrig: vec3f, worldDir: vec3f, tMin: f32, tMaxInit: f32, skipThinGlass: bool) -> ClosestHitResult {
  var best : ClosestHitResult;
  best.hit = false;
  best.distance = tMaxInit;
  best.worldPos = worldOrig + worldDir * tMaxInit;
  best.worldNormal = -worldDir;
  best.geomNormal = -worldDir;
  best.matSlot = 0u;
  best.instanceIdx = 0u;

  let worldInvDir = SafeInverseRayDir(worldDir);
  var tlasStack : array<u32, 16>;
  var tlasTNear : array<f32, 16>;
  var tlasPtr : i32 = 0;
  tlasStack[0] = uFrame.BvhAndLightMeta.x;
  tlasTNear[0] = 0.0;

  var guardTlas : u32 = 0u;
  while (tlasPtr >= 0 && guardTlas < 64u) {
    guardTlas += 1u;
    let tlasItem = tlasStack[tlasPtr];
    let tlasEnter = tlasTNear[tlasPtr];
    tlasPtr -= 1;

    if (tlasEnter >= best.distance) {
      continue;
    }

    let tlasCnt = tlasItem >> 28u;
    let tlasIdx = tlasItem & 0x0fffffffu;

    if (tlasCnt == 0u) {
      let hits = IntersectWideNode4(tlasIdx, worldOrig, worldInvDir, best.distance);
      var dists = select(vec4f(-1.0), hits.tNear, hits.valid);
      var links = (min(hits.counts, vec4u(15u)) << vec4u(28u)) | (hits.links & vec4u(0x0fffffffu));
      SortFourByDistanceDesc(&dists, &links);
      for (var c = 0u; c < 4u; c += 1u) {
        if (dists[c] >= 0.0 && dists[c] < best.distance && tlasPtr < 15) {
          tlasPtr += 1;
          tlasStack[tlasPtr] = links[c];
          tlasTNear[tlasPtr] = dists[c];
        }
      }
      continue;
    }

    let inst = LoadInstanceRecord(tlasIdx);
    let objOrig = WorldPointToObject(worldOrig, inst);
    let objDir  = WorldDirToObjectUnnorm(worldDir, inst);
    let objInv  = SafeInverseRayDir(objDir);

    var blasStack : array<u32, 24>;
    var blasTNear : array<f32, 24>;
    var blasPtr : i32 = 0;
    blasStack[0] = inst.blasRoot;
    blasTNear[0] = tlasEnter;

    var guardBlas : u32 = 0u;
    while (blasPtr >= 0 && guardBlas < 192u) {
      guardBlas += 1u;
      let item = blasStack[blasPtr];
      let nodeEnter = blasTNear[blasPtr];
      blasPtr -= 1;

      if (nodeEnter >= best.distance) {
        continue;
      }

      let primCnt = item >> 28u;
      let linkIdx = item & 0x0fffffffu;

      if (primCnt == 0u) {
        let ch = IntersectWideNode4(linkIdx, objOrig, objInv, best.distance);
        var dists = select(vec4f(-1.0), ch.tNear, ch.valid);
        var links = (min(ch.counts, vec4u(15u)) << vec4u(28u)) | (ch.links & vec4u(0x0fffffffu));
        SortFourByDistanceDesc(&dists, &links);
        for (var c = 0u; c < 4u; c += 1u) {
          if (dists[c] >= 0.0 && dists[c] < best.distance && blasPtr < 23) {
            blasPtr += 1;
            blasStack[blasPtr] = links[c];
            blasTNear[blasPtr] = dists[c];
          }
        }
      } else {
        let triStart = inst.triOffset + linkIdx;
        for (var k = 0u; k < primCnt; k += 1u) {
          let tb = (triStart + k) * 4u;
          let v0 = sSceneTriangles[tb + 0u];
          let metaWord = bitcast<u32>(v0.w);
          if (skipThinGlass && ((metaWord & (1u << 16u)) != 0u)) {
            continue;
          }
          let v1 = sSceneTriangles[tb + 1u];
          let v2 = sSceneTriangles[tb + 2u];
          let e1 = v1.xyz;
          let e2 = v2.xyz;

          let pvec = cross(objDir, e2);
          let det  = dot(e1, pvec);
          if (abs(det) <= 1e-9) {
            continue;
          }
          let invDet = 1.0 / det;
          let tvec   = objOrig - v0.xyz;
          let u      = dot(tvec, pvec) * invDet;
          if (u < 0.0 || u > 1.0) {
            continue;
          }
          let qvec   = cross(tvec, e1);
          let v      = dot(objDir, qvec) * invDet;
          if (v < 0.0 || (u + v) > 1.0) {
            continue;
          }
          let t      = dot(e2, qvec) * invDet;
          if (t <= tMin || t >= best.distance) {
            continue;
          }

          let v3 = sSceneTriangles[tb + 3u];
          let w  = 1.0 - u - v;
          let nA = UnpackOctNormal(v1.w);
          let nB = UnpackOctNormal(v2.w);
          let nC = UnpackOctNormal(v3.w);
          var smoothObjN = normalize(nA * w + nB * u + nC * v);
          var geomObjN   = v3.xyz;
          if (dot(geomObjN, objDir) > 0.0) {
            geomObjN = -geomObjN;
          }
          if (dot(smoothObjN, geomObjN) < 0.0) {
            smoothObjN = -smoothObjN;
          }

          var rawSlot = metaWord & 0xffffu;
          if (rawSlot == VEHICLE_PAINT_SENTINEL) {
            rawSlot = inst.paintSlot;
          } else if (rawSlot == VEHICLE_CALIPER_SENTINEL) {
            rawSlot = inst.caliperSlot;
          }

          best.hit         = true;
          best.distance    = t;
          best.worldPos    = worldOrig + worldDir * t;
          best.worldNormal = ObjectNormalToWorld(smoothObjN, inst);
          best.geomNormal  = ObjectNormalToWorld(geomObjN, inst);
          best.matSlot     = rawSlot;
          best.instanceIdx = tlasIdx;
        }
      }
    }
  }
  return best;
}

/*------------------------------------------------------------------------------------------------------------------------------------
  UNIFIED LUMINAIRE & EMISSIVE HIERARCHY EVALUATION (AREA QUAD, LINEAR TUBE, TYPE-C 128x32 IES)
------------------------------------------------------------------------------------------------------------------------------------*/
struct LuminaireData {
  center   : vec3f,
  category : u32,
  axisU    : vec3f,
  paramU   : f32,
  axisV    : vec3f,
  paramV   : f32,
  radiance : vec3f,
  extra    : f32,
};

fn LoadLuminaire(lumIdx: u32) -> LuminaireData {
  let b = uFrame.BvhAndLightMeta.w + lumIdx * 4u;
  let v0 = sMaterialsAndLights[b + 0u];
  let v1 = sMaterialsAndLights[b + 1u];
  let v2 = sMaterialsAndLights[b + 2u];
  let v3 = sMaterialsAndLights[b + 3u];
  var l : LuminaireData;
  l.center   = v0.xyz;
  l.category = u32(v0.w + 0.5);
  l.axisU    = v1.xyz;
  l.paramU   = v1.w;
  l.axisV    = v2.xyz;
  l.paramV   = v2.w;
  l.radiance = v3.xyz;
  l.extra    = v3.w;
  return l;
}

fn SampleIesCandela(profileId: u32, thetaRad: f32, phiRad: f32) -> f32 {
  let iesBaseVec4 = uFrame.TreeAndIesMeta.z;
  let profBaseFloat = (iesBaseVec4 + min(profileId, 4u) * 1024u) * 4u;
  let ft = clamp(thetaRad * INV_PI, 0.0, 1.0) * 127.0;
  let fp = fract(phiRad / TAU) * 32.0;
  let t0 = u32(floor(ft));
  let t1 = min(127u, t0 + 1u);
  let p0 = u32(floor(fp)) & 31u;
  let p1 = (p0 + 1u) & 31u;
  let wt = ft - f32(t0);
  let wp = fp - floor(fp);

  let readTexel = array<u32, 4>(
    profBaseFloat + t0 * 32u + p0,
    profBaseFloat + t0 * 32u + p1,
    profBaseFloat + t1 * 32u + p0,
    profBaseFloat + t1 * 32u + p1
  );
  var vals : vec4f;
  for (var k = 0u; k < 4u; k += 1u) {
    let fIdx = readTexel[k];
    vals[k] = sMaterialsAndLights[fIdx >> 2u][fIdx & 3u];
  }
  let c0 = mix(vals.x, vals.y, wp);
  let c1 = mix(vals.z, vals.w, wp);
  return mix(c0, c1, wt);
}

fn ClippedEdgeFormFactor(a: vec3f, b: vec3f) -> vec3f {
  let cosTheta = clamp(dot(a, b), -0.9999, 0.9999);
  let theta = acos(cosTheta);
  let crossVec = cross(a, b);
  let sinLen = length(crossVec);
  if (sinLen <= 1e-6) {
    return vec3f(0.0);
  }
  return crossVec * (theta / sinLen);
}

fn EvaluateAreaQuadIrradiance(p: vec3f, n: vec3f, lum: LuminaireData) -> vec3f {
  let emitN = normalize(cross(lum.axisU, lum.axisV));
  let toCenter = lum.center - p;
  let facingEmit = dot(-toCenter, emitN);
  if (lum.extra < 0.5 && facingEmit <= 0.0) {
    return vec3f(0.0);
  }

  var poly : array<vec3f, 8>;
  poly[0] = (lum.center - lum.axisU - lum.axisV) - p;
  poly[1] = (lum.center + lum.axisU - lum.axisV) - p;
  poly[2] = (lum.center + lum.axisU + lum.axisV) - p;
  poly[3] = (lum.center - lum.axisU + lum.axisV) - p;

  var clipped : array<vec3f, 8>;
  var outCount : u32 = 0u;
  for (var i = 0u; i < 4u; i += 1u) {
    let cur = poly[i];
    let nxt = poly[(i + 1u) & 3u];
    let dCur = dot(cur, n);
    let dNxt = dot(nxt, n);
    if (dCur >= 0.0) {
      clipped[outCount] = cur;
      outCount += 1u;
    }
    if ((dCur >= 0.0) != (dNxt >= 0.0)) {
      let t = dCur / (dCur - dNxt);
      clipped[outCount] = mix(cur, nxt, t);
      outCount += 1u;
    }
  }
  if (outCount < 3u) {
    return vec3f(0.0);
  }

  for (var i = 0u; i < outCount; i += 1u) {
    clipped[i] = normalize(clipped[i]);
  }
  var vecSum = vec3f(0.0);
  for (var i = 0u; i < outCount; i += 1u) {
    let nxt = select(i + 1u, 0u, i + 1u == outCount);
    vecSum += ClippedEdgeFormFactor(clipped[i], clipped[nxt]);
  }
  let formFactor = max(0.0, abs(dot(vecSum, n)) * (0.5 * INV_PI));
  return lum.radiance * (formFactor * PI);
}

struct DirectEvalPair {
  diffuseIrradiance : vec3f,
  specularRadiance  : vec3f,
  importance        : f32,
};

fn D_GGX(nDotH: f32, alpha: f32) -> f32 {
  let a2 = alpha * alpha;
  let d  = (nDotH * nDotH) * (a2 - 1.0) + 1.0;
  return a2 / max(1e-6, PI * d * d);
}

fn V_SmithGGXCorrelatedFast(nDotV: f32, nDotL: f32, alpha: f32) -> f32 {
  let a = alpha;
  let ggxV = nDotL * (nDotV * (1.0 - a) + a);
  let ggxL = nDotV * (nDotL * (1.0 - a) + a);
  return 0.5 / max(1e-5, ggxV + ggxL);
}

fn F_Schlick(cosTheta: f32, f0: vec3f) -> vec3f {
  return f0 + (vec3f(1.0) - f0) * pow(clamp(1.0 - cosTheta, 0.0, 1.0), 5.0);
}

fn EvaluateLuminaireUnoccluded(lum: LuminaireData, p: vec3f, n: vec3f, v: vec3f, mat: GpuMaterial, computeSpec: bool) -> DirectEvalPair {
  var out : DirectEvalPair;
  out.diffuseIrradiance = vec3f(0.0);
  out.specularRadiance  = vec3f(0.0);
  out.importance        = 0.0;

  let reflDir = reflect(-v, n);
  var specDir = vec3f(0.0, 1.0, 0.0);
  var specAngularRadius : f32 = 0.02;
  var specLi = vec3f(0.0);

  if (lum.category == 0u) {
    // Fast horizon & range reject before 8-vertex Sutherland-Hodgman polygon clip
    let emitN = normalize(cross(lum.axisU, lum.axisV));
    let toCenter = lum.center - p;
    if (lum.extra < 0.5 && dot(-toCenter, emitN) <= 0.0) {
      return out;
    }
    let maxSpan = lum.paramU + lum.paramV;
    if (dot(toCenter, n) + maxSpan <= 0.0) {
      return out;
    }
    out.diffuseIrradiance = EvaluateAreaQuadIrradiance(p, n, lum);
    if (computeSpec) {
      let uUnit = lum.axisU / max(1e-4, lum.paramU);
      let vUnit = lum.axisV / max(1e-4, lum.paramV);
      let denom = dot(reflDir, emitN);
      var mrp = lum.center;
      if (abs(denom) > 1e-4) {
        let tPlane = dot(lum.center - p, emitN) / denom;
        if (tPlane > 0.0) {
          let hitPlane = p + reflDir * tPlane - lum.center;
          let cu = clamp(dot(hitPlane, uUnit), -lum.paramU, lum.paramU);
          let cv = clamp(dot(hitPlane, vUnit), -lum.paramV, lum.paramV);
          mrp = lum.center + uUnit * cu + vUnit * cv;
        } else {
          let toC = p - lum.center;
          mrp = lum.center + uUnit * clamp(dot(toC, uUnit), -lum.paramU, lum.paramU) + vUnit * clamp(dot(toC, vUnit), -lum.paramV, lum.paramV);
        }
      }
      let toMrp = mrp - p;
      let distSq = max(0.04, dot(toMrp, toMrp));
      specDir = toMrp * inverseSqrt(distSq);
      let emitCos = select(max(0.0, dot(-specDir, emitN)), abs(dot(-specDir, emitN)), lum.extra > 0.5);
      let solidAngle = clamp((4.0 * lum.paramU * lum.paramV * emitCos) / distSq, 0.0, 2.0);
      specLi = lum.radiance * solidAngle;
      specAngularRadius = clamp(sqrt(solidAngle * INV_PI), 0.02, 0.85);
    }
  } else if (lum.category == 2u) {
    let range = lum.paramV;
    let toC = lum.center - p;
    let dCenter = length(toC);
    if (dCenter < range) {
      let a = lum.center - lum.axisU;
      let b = lum.center + lum.axisU;
      let ab = b - a;
      let abLenSq = max(1e-5, dot(ab, ab));
      let abLen = sqrt(abLenSq);

      var tubeIrr = vec3f(0.0);
      let weights = vec3f(0.2777778, 0.4444444, 0.2777778);
      let nodes   = vec3f(-0.7745967, 0.0, 0.7745967);
      for (var g = 0u; g < 3u; g += 1u) {
        let gp = lum.center + lum.axisU * nodes[g];
        let gv = gp - p;
        let gdSq = max(0.04, dot(gv, gv));
        let gDir = gv * inverseSqrt(gdSq);
        let nDotL = max(0.0, dot(n, gDir));
        let emitFace = clamp(0.35 + 0.65 * max(0.0, dot(-gDir, lum.axisV)), 0.0, 1.0);
        tubeIrr += lum.radiance * (weights[g] * nDotL * emitFace * (2.0 * abLen * lum.paramU * 2.2) / gdSq);
      }
      let win = pow(clamp(1.0 - pow(dCenter / range, 4.0), 0.0, 1.0), 2.0);
      out.diffuseIrradiance = tubeIrr * win;

      if (computeSpec) {
        let l0 = a - p;
        let ld = ab;
        let rDotLd = dot(reflDir, ld);
        let denomT = abLenSq - rDotLd * rDotLd;
        let numT = dot(l0, reflDir) * rDotLd - dot(l0, ld);
        let tSpec = clamp(numT / max(1e-5, denomT), 0.0, 1.0);
        let qSpec = a + ld * tSpec;
        let sv = qSpec - p;
        let sdSq = max(0.04, dot(sv, sv));
        specDir = sv * inverseSqrt(sdSq);
        let emitFace = clamp(0.35 + 0.65 * max(0.0, dot(-specDir, lum.axisV)), 0.0, 1.0);
        let tubeSolid = clamp((2.0 * abLen * lum.paramU * 2.0 * emitFace) / sdSq, 0.0, 1.4);
        specLi = lum.radiance * (tubeSolid * win);
        specAngularRadius = clamp(sqrt(tubeSolid * INV_PI), 0.02, 0.65);
      }
    }
  } else {
    let toLamp = lum.center - p;
    let rangeSq = lum.paramV * lum.paramV;
    let distSq = max(0.04, dot(toLamp, toLamp));
    if (distSq < rangeSq) {
      let dist = sqrt(distSq);
      let lDir = toLamp / dist;
      let outDir = -lDir;
      let cosPolar = clamp(dot(outDir, lum.axisV), -1.0, 1.0);
      // Fast forward-hemisphere cone cull before acos/atan2/IES gather
      if (cosPolar > -0.05) {
        let nDotL = max(0.0, dot(n, lDir));
        if (nDotL > 0.0 || computeSpec) {
          let theta = acos(cosPolar);
          let bitan = cross(lum.axisV, lum.axisU);
          let phi = atan2(dot(outDir, bitan), dot(outDir, lum.axisU));
          let candela = SampleIesCandela(u32(lum.extra + 0.5), theta, select(phi + TAU, phi, phi >= 0.0));
          let win = pow(clamp(1.0 - pow(dist / lum.paramV, 4.0), 0.0, 1.0), 2.0);
          let li = lum.radiance * (candela * win / distSq);
          out.diffuseIrradiance = li * nDotL;
          if (computeSpec) {
            specDir = lDir;
            specLi  = li;
            specAngularRadius = clamp(lum.paramU / max(0.35, dist), 0.015, 0.35);
          }
        }
      }
    }
  }

  if (computeSpec && max(specLi.x, max(specLi.y, specLi.z)) > 1e-5) {
    let nDotL = max(0.0, dot(n, specDir));
    let nDotV = max(1e-4, dot(n, v));
    if (nDotL > 0.0) {
      let h = normalize(v + specDir);
      let nDotH = max(0.0, dot(n, h));
      let vDotH = max(0.0, dot(v, h));

      let dielecF0 = pow((mat.ior - 1.0) / (mat.ior + 1.0), 2.0) * mat.specWeight;
      let f0 = mix(vec3f(dielecF0), mat.albedo, mat.metalness);

      // Karis Representative-Point Area GGX Normalization (strictly bounded radiance even as roughness -> 0!)
      let alpha = max(0.035, mat.roughness * mat.roughness);
      let alphaPrime = clamp(alpha + specAngularRadius * 0.55, 0.035, 1.0);
      let areaNorm = (alpha * alpha) / (alphaPrime * alphaPrime);
      let D = D_GGX(nDotH, alphaPrime) * areaNorm;
      let Vis = V_SmithGGXCorrelatedFast(nDotV, nDotL, alpha);
      let F = F_Schlick(vDotH, f0);
      var brdfSpec = F * (D * Vis * nDotL);

      if (mat.coatWeight > 0.01) {
        let alphaC = max(0.03, mat.coatRoughness * mat.coatRoughness);
        let alphaCPrime = clamp(alphaC + specAngularRadius * 0.55, 0.03, 1.0);
        let areaNormC = (alphaC * alphaC) / (alphaCPrime * alphaCPrime);
        let Dc = D_GGX(nDotH, alphaCPrime) * areaNormC;
        let Vc = V_SmithGGXCorrelatedFast(nDotV, nDotL, alphaC);
        let Fc = F_Schlick(vDotH, vec3f(0.04)) * mat.coatWeight;
        brdfSpec = brdfSpec * (vec3f(1.0) - Fc) + Fc * (Dc * Vc * nDotL);
      }
      out.specularRadiance = min(vec3f(14.0), specLi * brdfSpec);
    }
  }

  let lumaDiff = dot(out.diffuseIrradiance, vec3f(0.2126, 0.7152, 0.0722));
  let lumaSpec = dot(out.specularRadiance,  vec3f(0.2126, 0.7152, 0.0722));
  out.importance = lumaDiff + lumaSpec * 0.85;
  return out;
}

struct EmitterSamplePoint {
  worldPos     : vec3f,
  sourceRadius : f32,
};

fn SampleLuminairePhysicalPoint(lum: LuminaireData, xi: vec2f, softnessScale: f32) -> EmitterSamplePoint {
  var out : EmitterSamplePoint;
  let s = clamp(softnessScale, 0.1, 2.0);
  if (lum.category == 0u) {
    let su = (xi.x * 2.0 - 1.0) * min(1.0, s);
    let sv = (xi.y * 2.0 - 1.0) * min(1.0, s);
    out.worldPos = lum.center + lum.axisU * su + lum.axisV * sv;
    out.sourceRadius = length(vec2f(lum.paramU, lum.paramV)) * 0.5 * s;
  } else if (lum.category == 2u) {
    let su = (xi.x * 2.0 - 1.0) * min(1.0, s);
    let perp = normalize(cross(lum.axisU, lum.axisV) + vec3f(1e-5, 0.0, 0.0));
    let sv = (xi.y * 2.0 - 1.0) * lum.paramU * s;
    out.worldPos = lum.center + lum.axisU * su + perp * sv;
    out.sourceRadius = max(lum.paramU, length(lum.axisU) * 0.45) * s;
  } else {
    let r = sqrt(xi.x) * lum.paramU * s;
    let phi = TAU * xi.y;
    let basis = BuildOrthonormalBasis(lum.axisV);
    out.worldPos = lum.center + (basis[0] * cos(phi) + basis[1] * sin(phi)) * r;
    out.sourceRadius = lum.paramU * s;
  }
  return out;
}
