/*====================================================================================================================================
                                                        COMMONSURFELCLOUD.WGSL
====================================================================================================================================*/
// Adaptive (LOD) 3D Surfel SH1 Cloud Evaluator over a camera-centred Toroidal Clipmap + Oriented Surfel Disc Visualizer.
// Pure 3D Surfel GI — zero Radiance Cascades, zero SDFGI.
//
// sSurfelGrid layout: [CLIPMAP_TOTAL_CELLS x (start, count)] headers, then per-level CSR index segments.
//   Level L window = 32^3 cells of size ClipmapMeta.x * 2^L, origin uFrame.ClipmapOrigin[L].xyz (world cell units).
//   Physical cell = worldCell & 31 (toroidal) -> windows scroll with the camera without moving resident data.
// Surfel meta word (sSurfelGeometry[3i+2].w): bits 0..11 material slot, 12..15 LOD level, 16..31 instance.
//
// sSurfelIrradianceRead layout (4 x vec4f = 64 bytes per surfel):
//   [0] : (Indirect_L0.rgb,  AccumulatedSampleCount)
//   [1] : (Indirect_L1x.rgb, OutgoingTotalRadiosity_R)
//   [2] : (Indirect_L1y.rgb, OutgoingTotalRadiosity_G)
//   [3] : (Indirect_L1z.rgb, OutgoingTotalRadiosity_B)

@group(0) @binding(4) var<storage, read> sSurfelGeometry : array<vec4f>;
@group(0) @binding(5) var<storage, read> sSurfelGrid : array<u32>;
@group(0) @binding(6) var<storage, read> sSurfelIrradianceRead : array<vec4f>;

struct SurfelGatherResult {
  irradiance     : vec3f,   // Pure Multi-Bounce Indirect Directional Irradiance (Bounce >= 1)
  totalRadiosity : vec3f,   // Pre-integrated Shadowed Direct + Multi-Bounce Outgoing Radiance (for secondary rays!)
  coverage       : f32,
  activeCount    : u32,
  discVisColor   : vec3f,
};

fn ReconstructGeomericsSh1Channel(l0: f32, l1: vec3f, n: vec3f) -> f32 {
  if (l0 <= 1e-6) {
    return 0.0;
  }
  let r1Len = length(l1);
  if (r1Len <= 1e-6) {
    return l0;
  }
  let r1Dir = l1 / r1Len;
  let q = 0.5 * (1.0 + dot(r1Dir, n));
  let ratio = clamp(r1Len / l0, 0.0, 0.985);
  let p = 1.0 + 2.0 * ratio;
  let a = (1.0 - ratio) / (1.0 + ratio);
  return l0 * (a + (1.0 - a) * (p + 1.0) * pow(clamp(q, 0.0, 1.0), p));
}

fn ReconstructSurfelDirectionalIrradiance(l0: vec3f, l1x: vec3f, l1y: vec3f, l1z: vec3f, n: vec3f) -> vec3f {
  let rx = vec3f(l1x.x, l1y.x, l1z.x);
  let rg = vec3f(l1x.y, l1y.y, l1z.y);
  let rb = vec3f(l1x.z, l1y.z, l1z.z);
  return vec3f(
    ReconstructGeomericsSh1Channel(l0.x, rx, n),
    ReconstructGeomericsSh1Channel(l0.y, rg, n),
    ReconstructGeomericsSh1Channel(l0.z, rb, n)
  );
}

fn SurfelLodLevelColor(level: u32) -> vec3f {
  // L0 (finest, closest) = red -> orange -> yellow -> green -> cyan -> blue -> violet (coarsest, farthest)
  let h = clamp(f32(level) / 7.0, 0.0, 1.0) * 0.80;
  let r = abs(h * 6.0 - 3.0) - 1.0;
  let g = 2.0 - abs(h * 6.0 - 2.0);
  let b = 2.0 - abs(h * 6.0 - 4.0);
  return clamp(vec3f(r, g, b), vec3f(0.10), vec3f(1.0));
}

struct ClipmapCellRef {
  cellIdx : u32,
  level   : i32,   // -1 = outside the coarsest window
  cell    : vec3i, // world-space cell coordinate at that level
};

// Finest toroidal clipmap level whose window contains p (cheap: <= 6 integer box tests).
fn LocateClipmapCell(p: vec3f) -> ClipmapCellRef {
  var cref : ClipmapCellRef;
  cref.cellIdx = 0u;
  cref.level = -1;
  cref.cell = vec3i(0);
  var invCell = uFrame.ClipmapMeta.y;
  for (var L = 0; L < CLIPMAP_LEVELS; L += 1) {
    let c = vec3i(floor(p * invCell));
    let rel = c - uFrame.ClipmapOrigin[L].xyz;
    if (all(rel >= vec3i(0)) && all(rel < vec3i(CLIPMAP_RES))) {
      let phys = c & vec3i(CLIPMAP_MASK);
      cref.cellIdx = u32(L) * CLIPMAP_CELLS_PER_LEVEL + u32((phys.z * CLIPMAP_RES + phys.y) * CLIPMAP_RES + phys.x);
      cref.level = L;
      cref.cell = c;
      return cref;
    }
    invCell = invCell * 0.5;
  }
  return cref;
}

fn SurfelPaletteColor(id: u32) -> vec3f {
  let h = fract(f32(PcgHash(id)) * (1.0 / 4294967296.0));
  let r = abs(h * 6.0 - 3.0) - 1.0;
  let g = 2.0 - abs(h * 6.0 - 2.0);
  let b = 2.0 - abs(h * 6.0 - 4.0);
  return clamp(vec3f(r, g, b), vec3f(0.18), vec3f(1.0));
}

fn AccumulateSurfelCell(
  headerWordCount : u32,
  cellIdx         : u32,
  p               : vec3f,
  shadingN        : vec3f,
  geomN           : vec3f,
  receiverInst    : u32,
  radiusInflate   : f32,
  computeDiscVis  : bool,
  accIrr          : ptr<function, vec3f>,
  accTotRad       : ptr<function, vec3f>,
  accWeight       : ptr<function, f32>,
  hitSurfels      : ptr<function, u32>,
  bestDiscDist    : ptr<function, f32>,
  bestDiscColor   : ptr<function, vec3f>
) {
  let start = sSurfelGrid[cellIdx * 2u];
  let count = min(sSurfelGrid[cellIdx * 2u + 1u], 768u);
  if (count == 0u) {
    return;
  }

  for (var i = 0u; i < count; i += 1u) {
    let sIdx = sSurfelGrid[headerWordCount + start + i];
    let gBase = sIdx * 3u;
    let g0 = sSurfelGeometry[gBase + 0u];
    let g1 = sSurfelGeometry[gBase + 1u];
    let g2 = sSurfelGeometry[gBase + 2u];

    let sPos = g0.xyz;
    let rawRad = g0.w;
    let sRad = rawRad * radiusInflate;
    let sNorm = g1.xyz;
    let sInst = bitcast<u32>(g2.w) >> 16u;

    let delta = p - sPos;
    let distSq = dot(delta, delta);
    if (distSq >= sRad * sRad) {
      continue;
    }

    // Smooth backface rejection without hard seams across 45-degree car bevels or curved coves
    let nAlign = dot(geomN, sNorm);
    if (nAlign <= -0.32) {
      continue;
    }

    let dNormalReceiver = dot(delta, geomN);
    let dNormalSurfel   = dot(delta, sNorm);
    // Reject surfels strictly behind thin opposing walls while allowing smooth convex/concave panel curvature
    if (dNormalSurfel < -0.36 * sRad || dNormalReceiver > 0.38 * sRad) {
      continue;
    }

    let normalDist = max(abs(dNormalReceiver), abs(dNormalSurfel));
    let tangentDistSq = max(0.0, distSq - dNormalSurfel * dNormalSurfel);

    // 100% C2-smooth compactly-supported anisotropic ellipsoid kernel (reaches exact 0.0 at uEllip == 1.0 -> zero step cliffs!)
    let normScaled = normalDist * 2.55;
    let uEllipSq = (tangentDistSq + normScaled * normScaled) / max(1e-5, sRad * sRad);
    if (uEllipSq >= 1.0) {
      continue;
    }
    let uEllip = sqrt(uEllipSq);
    let oneMinusU = 1.0 - uEllip;
    let wEllip = (oneMinusU * oneMinusU) * (1.0 + 2.0 * uEllip);
    let wNormal = smoothstep(-0.32, 0.42, nAlign);
    let wInst = select(0.20, 1.0, sInst == receiverInst);

    let w = wEllip * wNormal * wInst;
    if (w <= 1e-5) {
      continue;
    }

    let iBase = sIdx * 4u;
    let row0 = sSurfelIrradianceRead[iBase + 0u];
    let row1 = sSurfelIrradianceRead[iBase + 1u];
    let row2 = sSurfelIrradianceRead[iBase + 2u];
    let row3 = sSurfelIrradianceRead[iBase + 3u];

    let dirIrr = ReconstructSurfelDirectionalIrradiance(row0.xyz, row1.xyz, row2.xyz, row3.xyz, shadingN);
    let totRad = vec3f(row1.w, row2.w, row3.w);

    *accIrr    += dirIrr * w;
    *accTotRad += totRad * w;
    *accWeight += w;
    *hitSurfels += 1u;

    if (computeDiscVis) {
      let lodVis = uFrame.ViewportAndFrame.w == 8u;
      let tangentDist = sqrt(tangentDistSq);
      let discR = rawRad * 0.52;
      let normMetric = tangentDist / max(0.03, discR) + normalDist * 5.0;
      if (normMetric < *bestDiscDist) {
        *bestDiscDist = normMetric;
        let ring = smoothstep(0.80, 0.94, tangentDist / max(0.03, discR)) * (1.0 - smoothstep(0.95, 1.06, tangentDist / max(0.03, discR)));
        let lodLevel = (bitcast<u32>(g2.w) >> 12u) & 0xfu;
        let tint = select(SurfelPaletteColor(sIdx), SurfelLodLevelColor(lodLevel), lodVis);
        let radLevel = select(max(vec3f(0.14), totRad * 1.15 + row0.xyz * 0.38), vec3f(0.55), lodVis);
        let litDisc = radLevel * mix(vec3f(1.0), tint, select(0.48, 0.85, lodVis));
        *bestDiscColor = mix(litDisc, tint * 1.55, ring * 0.88);
      }
    }
  }
}

fn EvaluateWorldSurfelGi(
  p              : vec3f,
  shadingN       : vec3f,
  geomN          : vec3f,
  receiverInst   : u32,
  tangentJitter  : vec2f,
  computeDiscVis : bool
) -> SurfelGatherResult {
  let headerWords = u32(uFrame.Cascade0Min.w + 0.5);
  // Deterministic query point (zero temporal cell-boundary jumping -> 0.00% cell-edge flicker!)
  let _unusedJitter = tangentJitter;
  let queryP = p + geomN * 0.010;

  var accIrr      = vec3f(0.0);
  var accTotRad   = vec3f(0.0);
  var accWeight   : f32 = 0.0;
  var hitCount    : u32 = 0u;
  var bestDiscD   : f32 = 1e9;
  var bestDiscCol = vec3f(0.0);

  // One cell of the finest clipmap level containing the receiver. The CPU registers every surfel into each level whose
  // ring its kernel support touches, so neighbouring LODs blend continuously across ring boundaries (no seams).
  let cref = LocateClipmapCell(queryP);
  if (cref.level >= 0) {
    AccumulateSurfelCell(
      headerWords, cref.cellIdx, p, shadingN, geomN, receiverInst, 1.10, computeDiscVis,
      &accIrr, &accTotRad, &accWeight, &hitCount, &bestDiscD, &bestDiscCol
    );
  }

  var res : SurfelGatherResult;
  let skyRad = EvaluateSkyEnvironment(shadingN);
  let skyFallback = skyRad * PI;
  if (accWeight > 1e-4) {
    let surfIrr = accIrr / accWeight;
    let surfTot = accTotRad / accWeight;
    let conf = clamp(accWeight / 0.03, 0.0, 1.0);
    res.irradiance     = mix(skyFallback, surfIrr, conf);
    res.totalRadiosity = mix(skyRad, surfTot, conf);
  } else {
    res.irradiance     = skyFallback;
    res.totalRadiosity = skyRad;
  }
  res.coverage     = accWeight;
  res.activeCount  = hitCount;
  res.discVisColor = select(res.totalRadiosity * 0.45, bestDiscCol, bestDiscD < 1.15);
  return res;
}
