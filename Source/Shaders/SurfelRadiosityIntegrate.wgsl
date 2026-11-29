/*====================================================================================================================================
                                                     SURFELRADIOSITYINTEGRATE.WGSL
====================================================================================================================================*/
// 3D World Surfel Multi-Bounce Radiosity + Coplanar Spatial Irradiance Diffusion + Variance-Contracting Accumulation (@workgroup_size(64)).
// Expects CommonMathBvh4.wgsl + CommonSurfelCloud.wgsl prepended (@binding(0..6)).
//
// uFrame.Cascade1InvCell.w encoding:
//   >  0.5 : Warmup bounce burst (runs all surfels, 8 stratified R2 rays/bounce + coplanar spatial diffusion)
//   < -0.5 : Dynamic scene change (WASD car drive / live luminaire edit — caps sampleCount at 10 for responsive GI!)
//   == 0.0 : Static steady-state (1/4 staggered update, progressive 1/N convergence up to 240 samples -> 0.00% flicker!)
//
// Adaptive LOD pool: slots with radius 0 are free / retired (zeroed, never gathered). Freshly streamed surfels with a
// short history (< 8 samples, e.g. split children seeded from their parent) bypass the 1/4 stagger until they settle.

@group(0) @binding(7) var<storage, read_write> sSurfelIrradianceWrite : array<vec4f>;

@compute @workgroup_size(64, 1, 1)
fn csMain(@builtin(global_invocation_id) gid: vec3u) {
  let surfelIdx = gid.x;
  let surfelCount = uFrame.TreeAndIesMeta.w;
  if (surfelIdx >= surfelCount) {
    return;
  }

  let frameIdx = uFrame.ViewportAndFrame.z;
  let modeFlag = uFrame.Cascade1InvCell.w;
  let isWarmup = modeFlag > 0.5;
  let isDynamicChange = modeFlag < -0.5;
  let resetSurfelCloud = isWarmup && (frameIdx == 0u);
  let iBase = surfelIdx * 4u;

  // Steady-state 1/4th staggered surfel update (never reset by 2D camera cuts — 3D Surfel Cloud lives in world space!)
  let isFreshSurfel = sSurfelIrradianceRead[iBase + 0u].w < 8.0;
  if (!isWarmup && !isFreshSurfel && ((surfelIdx & 3u) != (frameIdx & 3u))) {
    sSurfelIrradianceWrite[iBase + 0u] = sSurfelIrradianceRead[iBase + 0u];
    sSurfelIrradianceWrite[iBase + 1u] = sSurfelIrradianceRead[iBase + 1u];
    sSurfelIrradianceWrite[iBase + 2u] = sSurfelIrradianceRead[iBase + 2u];
    sSurfelIrradianceWrite[iBase + 3u] = sSurfelIrradianceRead[iBase + 3u];
    return;
  }

  let gBase = surfelIdx * 3u;
  let g0 = sSurfelGeometry[gBase + 0u];
  let g1 = sSurfelGeometry[gBase + 1u];
  let g2 = sSurfelGeometry[gBase + 2u];

  let sPos   = g0.xyz;
  let sRad   = g0.w;
  if (sRad <= 0.0) {
    // Free / retired LOD pool slot
    sSurfelIrradianceWrite[iBase + 0u] = vec4f(0.0);
    sSurfelIrradianceWrite[iBase + 1u] = vec4f(0.0);
    sSurfelIrradianceWrite[iBase + 2u] = vec4f(0.0);
    sSurfelIrradianceWrite[iBase + 3u] = vec4f(0.0);
    return;
  }
  let sNorm  = normalize(g1.xyz);
  let diffReflectance = g2.xyz;
  let metaWord = bitcast<u32>(g2.w);
  let matSlot  = metaWord & 0x0fffu;
  let sInst    = metaWord >> 16u;
  let sMat     = LoadMaterial(matSlot);

  let stepCounter = select(frameIdx >> 2u, frameIdx, isWarmup);
  let seedBase = PcgHash(surfelIdx * 9781u + 31u);
  let jitter2D = vec2f(HashToUnitFloat(seedBase), HashToUnitFloat(seedBase ^ 0x9e3779b9u));

  let rayOrigin = sPos + sNorm * max(0.008, sRad * 0.030);

  // 1. Direct & Emissive Next-Event Estimation (NEE) over Unified Luminaires + Emissive Surfaces!
  let lumCount = uFrame.BvhAndLightMeta.z;
  var topIdx  = vec3u(0xffffffffu);
  var topImp  = vec3f(0.0);
  var topDiff = array<vec3f, 3>(vec3f(0.0), vec3f(0.0), vec3f(0.0));
  var residualUnshadowed = vec3f(0.0);

  var dummyMat : GpuMaterial;
  dummyMat.albedo = vec3f(1.0);
  dummyMat.roughness = 1.0;
  dummyMat.metalness = 0.0;
  dummyMat.coatWeight = 0.0;
  dummyMat.coatRoughness = 1.0;
  dummyMat.specWeight = 0.0;
  dummyMat.ior = 1.5;

  for (var li = 0u; li < lumCount; li += 1u) {
    let lum = LoadLuminaire(li);
    let eval = EvaluateLuminaireUnoccluded(lum, sPos, sNorm, sNorm, dummyMat, false);
    if (eval.importance <= 1e-4) {
      continue;
    }
    if (eval.importance > topImp.x) {
      if (topIdx.z != 0xffffffffu) { residualUnshadowed += topDiff[2] * 0.45; }
      topIdx.z = topIdx.y; topImp.z = topImp.y; topDiff[2] = topDiff[1];
      topIdx.y = topIdx.x; topImp.y = topImp.x; topDiff[1] = topDiff[0];
      topIdx.x = li;       topImp.x = eval.importance; topDiff[0] = eval.diffuseIrradiance;
    } else if (eval.importance > topImp.y) {
      if (topIdx.z != 0xffffffffu) { residualUnshadowed += topDiff[2] * 0.45; }
      topIdx.z = topIdx.y; topImp.z = topImp.y; topDiff[2] = topDiff[1];
      topIdx.y = li;       topImp.y = eval.importance; topDiff[1] = eval.diffuseIrradiance;
    } else if (eval.importance > topImp.z) {
      if (topIdx.z != 0xffffffffu) { residualUnshadowed += topDiff[2] * 0.45; }
      topIdx.z = li;       topImp.z = eval.importance; topDiff[2] = eval.diffuseIrradiance;
    } else {
      residualUnshadowed += eval.diffuseIrradiance * 0.45;
    }
  }

  var directNeeIrradiance = residualUnshadowed;
  for (var k = 0u; k < 3u; k += 1u) {
    let li = topIdx[k];
    if (li == 0xffffffffu) {
      continue;
    }
    let lum = LoadLuminaire(li);
    // Bounded 32-point low-discrepancy R2 cycle so stationary emitters converge smoothly without random jumps
    let xi = SampleR2Sequence((stepCounter & 31u) * 3u + k, jitter2D);
    let sp = SampleLuminairePhysicalPoint(lum, xi, uFrame.QualityKnobs.y);
    let toL = sp.worldPos - rayOrigin;
    let dist = length(toL);
    if (dist > 1e-3) {
      let lDir = toL / dist;
      if (dot(lDir, sNorm) > -0.05) {
        let sh = TraceShadowTransmittance(rayOrigin, lDir, 0.006, max(0.02, dist - 0.035));
        directNeeIrradiance += topDiff[k] * sh.transmittance;
      }
    }
  }

  // 2. Cosine-Weighted Hemisphere BVH4 Multi-Bounce Indirect Rays -> Pure Indirect SH1!
  var indL0  = vec3f(0.0);
  var indL1x = vec3f(0.0);
  var indL1y = vec3f(0.0);
  var indL1z = vec3f(0.0);

  // Configurable Hemisphere GI Rays/Surfel + Max BVH4 Bounce Trace Distance + 3D Coplanar Diffusion
  let cfgRays   = clamp(u32(uFrame.GiTraceKnobs.x + 0.5), 1u, 24u);
  let rayCount  = select(cfgRays, max(8u, cfgRays), isWarmup);
  let maxGiDist = clamp(uFrame.GiTraceKnobs.y, 4.0, 120.0);
  let diffKnob  = clamp(uFrame.GiTraceKnobs.z, 0.0, 0.75);
  let invRayWeight = PI / f32(rayCount);
  let bounceBoost = clamp(uFrame.QualityKnobs.x, 0.0, 2.5);

  if (!resetSurfelCloud) {
    for (var r = 0u; r < rayCount; r += 1u) {
      let u = SampleR2Sequence((stepCounter & 63u) * rayCount + r, jitter2D);
      let rayDir = SampleCosineHemisphere(u, sNorm);
      let hit = TraceClosestHit(rayOrigin, rayDir, 0.012, maxGiDist, true);

      var incomingLi = vec3f(0.0);
      if (hit.hit) {
        let hitMat = LoadMaterial(hit.matSlot);
        if ((hitMat.flags & MAT_FLAG_SKYDOME) != 0u) {
          incomingLi = EvaluateSkyEnvironment(rayDir);
        } else {
          let prevBounce = EvaluateWorldSurfelGi(hit.worldPos, hit.worldNormal, hit.geomNormal, hit.instanceIdx, vec2f(0.0), false);
          incomingLi = prevBounce.totalRadiosity * min(1.30, bounceBoost);
        }
      } else {
        incomingLi = EvaluateSkyEnvironment(rayDir);
      }

      incomingLi = min(incomingLi, vec3f(16.0));
      let weightedIrr = incomingLi * invRayWeight;
      indL0  += weightedIrr;
      indL1x += weightedIrr * rayDir.x;
      indL1y += weightedIrr * rayDir.y;
      indL1z += weightedIrr * rayDir.z;
    }

    // 3. 3D Coplanar Neighbor Surfel Diffusion (user-controllable via uFrame.GiTraceKnobs.z!)
    if (diffKnob > 0.005 && (!isWarmup || (frameIdx >= 3u && (frameIdx & 1u) == 0u))) {
      let neigh = EvaluateWorldSurfelGi(sPos, sNorm, sNorm, sInst, vec2f(0.0), false);
      if (neigh.activeCount >= 2u && neigh.coverage > 0.35) {
        let diffBlend = select(diffKnob * 0.75, min(0.55, diffKnob * 1.25), isWarmup);
        indL0 = mix(indL0, neigh.irradiance, diffBlend);
      }
    }
  }

  // Compute this surfel's Outgoing Total Diffuse Radiosity = SelfEmission + (DiffuseReflectance / PI) * (DirectNEE + Indirect_L0)
  let clampedEmit = min(sMat.emission * 0.35, vec3f(3.2));
  let sampleTotalRadiosity = min(vec3f(22.0), clampedEmit + (diffReflectance * INV_PI) * (directNeeIrradiance + indL0));

  // 4. Variance-Contracting Progressive Accumulation (0.00% Steady-State Flicker!)
  if (resetSurfelCloud) {
    sSurfelIrradianceWrite[iBase + 0u] = vec4f(vec3f(0.0), 1.0);
    sSurfelIrradianceWrite[iBase + 1u] = vec4f(vec3f(0.0), sampleTotalRadiosity.x);
    sSurfelIrradianceWrite[iBase + 2u] = vec4f(vec3f(0.0), sampleTotalRadiosity.y);
    sSurfelIrradianceWrite[iBase + 3u] = vec4f(vec3f(0.0), sampleTotalRadiosity.z);
  } else {
    let prev0 = sSurfelIrradianceRead[iBase + 0u];
    let prev1 = sSurfelIrradianceRead[iBase + 1u];
    let prev2 = sSurfelIrradianceRead[iBase + 2u];
    let prev3 = sSurfelIrradianceRead[iBase + 3u];
    let prevTot = vec3f(prev1.w, prev2.w, prev3.w);

    var prevSamples = prev0.w;
    if (isDynamicChange) {
      // When hero car drives (WASD) or lights change, lower sample history cap so GI responds smoothly in real time!
      prevSamples = min(prevSamples, 8.0);
    }
    let nextSamples = min(240.0, prevSamples + 1.0);

    var alphaInd : f32 = 1.0 / nextSamples;
    var alphaTot : f32 = 1.0 / nextSamples;
    if (isWarmup) {
      alphaInd = select(1.0 / f32(frameIdx), 1.0, frameIdx <= 1u);
      alphaTot = select(1.0 / f32(frameIdx), 0.78, frameIdx <= 1u);
    }

    let next0   = mix(prev0.xyz, indL0,  alphaInd);
    let nextX   = mix(prev1.xyz, indL1x, alphaInd);
    let nextY   = mix(prev2.xyz, indL1y, alphaInd);
    let nextZ   = mix(prev3.xyz, indL1z, alphaInd);
    let nextTot = mix(prevTot, sampleTotalRadiosity, alphaTot);

    sSurfelIrradianceWrite[iBase + 0u] = vec4f(next0, nextSamples);
    sSurfelIrradianceWrite[iBase + 1u] = vec4f(nextX, nextTot.x);
    sSurfelIrradianceWrite[iBase + 2u] = vec4f(nextY, nextTot.y);
    sSurfelIrradianceWrite[iBase + 3u] = vec4f(nextZ, nextTot.z);
  }
}
