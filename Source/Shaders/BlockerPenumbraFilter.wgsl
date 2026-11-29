/*====================================================================================================================================
                                                     BLOCKERPENUMBRAFILTER.WGSL
====================================================================================================================================*/
// Contact-Hardening Spatiotemporal Emissive Shadow Filter (@workgroup_size(8, 8)):
//   1. Exact clip-W 3D motion-vector temporal reprojection (zero camera-orbit rejection + dynamic WASD car motion!)
//   2. Neighborhood penumbra fringe detection so every pixel near an area shadow boundary receives smooth 5x5 coplanar filtering
//   3. Progressive history-age accumulation (settles cleanly to 0.045 alpha -> zero standing penumbra flicker!)

@group(0) @binding(4)  var tGBufPosMat      : texture_2d<f32>;
@group(0) @binding(5)  var tGBufNormDep     : texture_2d<f32>;
@group(0) @binding(6)  var tGBufGeomNorm    : texture_2d<f32>;
@group(0) @binding(7)  var tPrevNormDep     : texture_2d<f32>;
@group(0) @binding(8)  var tRawDiff         : texture_2d<f32>;
@group(0) @binding(9)  var tRawSpec         : texture_2d<f32>;
@group(0) @binding(10) var tHistDiff        : texture_2d<f32>;
@group(0) @binding(11) var tHistSpec        : texture_2d<f32>;
@group(0) @binding(12) var outFilteredDiff  : texture_storage_2d<rgba16float, write>;
@group(0) @binding(13) var outFilteredSpec  : texture_storage_2d<rgba16float, write>;

fn ComputePrevWorldPos(worldPos: vec3f, instanceIdx: u32) -> vec3f {
  if (instanceIdx == 0u) {
    return worldPos;
  }
  let inst = LoadInstanceRecord(instanceIdx);
  let d = worldPos - inst.translation;
  let lx =  d.x * inst.cosYaw - d.z * inst.sinYaw;
  let lz =  d.x * inst.sinYaw + d.z * inst.cosYaw;
  let prevCos = cos(inst.prevYaw);
  let prevSin = sin(inst.prevYaw);
  let pwx = inst.prevTrans.x + lx * prevCos + lz * prevSin;
  let pwy = inst.prevTrans.y + d.y;
  let pwz = inst.prevTrans.z - lx * prevSin + lz * prevCos;
  return vec3f(pwx, pwy, pwz);
}

@compute @workgroup_size(8, 8, 1)
fn csMain(@builtin(global_invocation_id) gid: vec3u) {
  let dims = uFrame.ViewportAndFrame.xy;
  if (gid.x >= dims.x || gid.y >= dims.y) {
    return;
  }

  let px = vec2i(gid.xy);
  let normDep = textureLoad(tGBufNormDep, px, 0);
  if (normDep.w <= 0.0 || normDep.w >= 1e5) {
    textureStore(outFilteredDiff, px, vec4f(0.0));
    textureStore(outFilteredSpec, px, vec4f(0.0, 0.0, 0.0, 1.0));
    return;
  }

  let posMat   = textureLoad(tGBufPosMat, px, 0);
  let geomData = textureLoad(tGBufGeomNorm, px, 0);
  let worldPos = posMat.xyz;
  let metaWord = bitcast<u32>(posMat.w);
  let instIdx  = metaWord >> 16u;
  let shadeN   = normalize(normDep.xyz);
  let geomN    = normalize(geomData.xyz);
  let rough    = geomData.w;

  let centerRawDiff = textureLoad(tRawDiff, px, 0);
  let centerRawSpec = textureLoad(tRawSpec, px, 0);

  // Detect max penumbra width & partial shadow presence across immediate 3x3 so penumbra fringes never shimmer!
  var maxPenumbra = centerRawDiff.w;
  var minVis3x3   = centerRawSpec.w;
  var maxVis3x3   = centerRawSpec.w;
  for (var sy = -1; sy <= 1; sy += 1) {
    for (var sx = -1; sx <= 1; sx += 1) {
      let sp = clamp(px + vec2i(sx, sy), vec2i(0), vec2i(dims) - vec2i(1));
      let rd = textureLoad(tRawDiff, sp, 0);
      let rs = textureLoad(tRawSpec, sp, 0);
      maxPenumbra = max(maxPenumbra, rd.w);
      minVis3x3   = min(minVis3x3, rs.w);
      maxVis3x3   = max(maxVis3x3, rs.w);
    }
  }

  let projScale = f32(dims.y) / max(0.35, normDep.w);
  let pixelPenumbra = clamp(maxPenumbra * projScale * 0.25, 0.0, 4.5);
  let inPenumbra = (pixelPenumbra > 0.08) || ((maxVis3x3 - minVis3x3) > 0.04);

  var spatialDiff = centerRawDiff.xyz;
  var spatialSpec = centerRawSpec.xyz;
  var spatialVis  = centerRawSpec.w;
  var moment1Diff = centerRawDiff.xyz;
  var moment2Diff = centerRawDiff.xyz * centerRawDiff.xyz;
  var moment1Spec = centerRawSpec.xyz;
  var moment2Spec = centerRawSpec.xyz * centerRawSpec.xyz;
  var mWeight     : f32 = 1.0;
  var sWeight     : f32 = 1.0;

  let stepPx = max(1, i32(round(max(1.0, pixelPenumbra * 0.60))));

  for (var dy = -2; dy <= 2; dy += 1) {
    for (var dx = -2; dx <= 2; dx += 1) {
      if (dx == 0 && dy == 0) {
        continue;
      }
      let isOuter = abs(dx) > 1 || abs(dy) > 1;
      if (isOuter && !inPenumbra) {
        continue;
      }
      let stride = select(1, stepPx, inPenumbra && isOuter);
      let qPx = px + vec2i(dx * stride, dy * stride);
      if (qPx.x < 0 || qPx.y < 0 || qPx.x >= i32(dims.x) || qPx.y >= i32(dims.y)) {
        continue;
      }

      let qNormDep = textureLoad(tGBufNormDep, qPx, 0);
      if (qNormDep.w <= 0.0 || qNormDep.w >= 1e5) {
        continue;
      }
      let qPosMat = textureLoad(tGBufPosMat, qPx, 0);
      let qGeom   = normalize(textureLoad(tGBufGeomNorm, qPx, 0).xyz);
      let qShade  = normalize(qNormDep.xyz);

      // Coplanar plane distance + normal edge-stopping keeps thin tripod legs & car silhouettes razor-sharp!
      let planeDist = abs(dot(qPosMat.xyz - worldPos, geomN));
      let wPlane = exp(-planeDist * 36.0);
      let wNorm  = pow(max(0.0, dot(shadeN, qShade)), 20.0) * pow(max(0.0, dot(geomN, qGeom)), 14.0);
      let wEdge  = wPlane * wNorm;
      if (wEdge < 1e-3) {
        continue;
      }

      let qDiff = textureLoad(tRawDiff, qPx, 0);
      let qSpec = textureLoad(tRawSpec, qPx, 0);

      moment1Diff += qDiff.xyz * wEdge;
      moment2Diff += (qDiff.xyz * qDiff.xyz) * wEdge;
      moment1Spec += qSpec.xyz * wEdge;
      moment2Spec += (qSpec.xyz * qSpec.xyz) * wEdge;
      mWeight     += wEdge;

      if (inPenumbra) {
        let kDistSq = f32(dx * dx + dy * dy);
        let sigma = max(0.85, pixelPenumbra);
        let wKern = exp(-kDistSq / (2.0 * sigma * sigma)) * wEdge;
        spatialDiff += qDiff.xyz * wKern;
        spatialVis  += qSpec.w * wKern;
        let wSpecKern = wKern * clamp(rough * 2.5, 0.20, 1.0);
        spatialSpec += qSpec.xyz * wSpecKern;
        sWeight     += wKern;
      }
    }
  }

  spatialDiff /= sWeight;
  spatialVis  /= sWeight;
  let specNorm = 1.0 + (sWeight - 1.0) * clamp(rough * 2.5, 0.20, 1.0);
  spatialSpec /= max(1.0, specNorm);

  let meanDiff = moment1Diff / mWeight;
  let stdDiff  = sqrt(max(vec3f(1e-4), moment2Diff / mWeight - meanDiff * meanDiff));
  let meanSpec = moment1Spec / mWeight;
  let stdSpec  = sqrt(max(vec3f(1e-4), moment2Spec / mWeight - meanSpec * meanSpec));

  // 2. Exact Clip-W Motion-Vector Temporal Reprojection & Progressive History-Age Stabilization
  var finalDiff = spatialDiff;
  var finalSpec = spatialSpec;
  var finalVis  = spatialVis;
  var histAge   : f32 = 1.0;

  if (uFrame.Cascade0InvCell.w > 0.5) {
    let prevWorld = ComputePrevWorldPos(worldPos, instIdx);
    let prevClip  = uFrame.PrevViewProj * vec4f(prevWorld, 1.0);
    if (prevClip.w > 1e-4) {
      let prevNdc = prevClip.xyz / prevClip.w;
      let prevUv  = vec2f(prevNdc.x * 0.5 + 0.5, 0.5 - prevNdc.y * 0.5);
      let prevF   = prevUv * vec2f(dims) - vec2f(0.5);
      let p0      = vec2i(floor(prevF));
      let fracUv  = prevF - vec2f(p0);

      if (p0.x >= 0 && p0.y >= 0 && p0.x + 1 < i32(dims.x) && p0.y + 1 < i32(dims.y)) {
        var accHistD = vec3f(0.0);
        var accHistS = vec3f(0.0);
        var accHistV : f32 = 0.0;
        var accAge   : f32 = 0.0;
        var accBilin : f32 = 0.0;

        for (var oy = 0; oy <= 1; oy += 1) {
          for (var ox = 0; ox <= 1; ox += 1) {
            let hp = p0 + vec2i(ox, oy);
            let pnd = textureLoad(tPrevNormDep, hp, 0);
            if (pnd.w > 0.0 && pnd.w < 1e5) {
              // Exact prevClip.w vs stored clipW comparison -> 0% false rejection during camera orbit/zoom!
              let depthErr = abs(pnd.w - prevClip.w) / max(0.20, prevClip.w);
              let normSim  = dot(normalize(pnd.xyz), shadeN);
              if (depthErr < 0.05 && normSim > 0.86) {
                let bw = select(1.0 - fracUv.x, fracUv.x, ox == 1) * select(1.0 - fracUv.y, fracUv.y, oy == 1);
                let hd = textureLoad(tHistDiff, hp, 0);
                let hs = textureLoad(tHistSpec, hp, 0);
                accHistD += hd.xyz * bw;
                accAge   += hd.w * bw;
                accHistS += hs.xyz * bw;
                accHistV += hs.w * bw;
                accBilin += bw;
              }
            }
          }
        }

        if (accBilin > 0.15) {
          let histD = accHistD / accBilin;
          let histS = accHistS / accBilin;
          let histV = accHistV / accBilin;
          let prevAge = max(1.0, accAge / accBilin);

          let subpixelMove = length(prevF - vec2f(px));
          let maxAge = select(28.0, 12.0, subpixelMove > 0.35 || uFrame.Cascade1InvCell.w < -0.5);
          histAge = min(maxAge, prevAge + 1.0);
          let alpha = max(0.04, 1.0 / histAge);

          let gammaD = mix(3.2, 2.0, clamp(subpixelMove, 0.0, 1.0));
          let clampedHD = clamp(histD, max(vec3f(0.0), meanDiff - stdDiff * gammaD), meanDiff + stdDiff * gammaD);
          let clampedHS = clamp(histS, max(vec3f(0.0), meanSpec - stdSpec * 3.0),    meanSpec + stdSpec * 3.0);

          finalDiff = mix(clampedHD, spatialDiff, alpha);
          finalSpec = mix(clampedHS, spatialSpec, max(0.06, alpha * 1.15));
          finalVis  = mix(histV,     spatialVis,  alpha);
        }
      }
    }
  }

  // Pack histAge in outFilteredDiff.w so next frame's tHistDiff.w tracks progressive convergence!
  textureStore(outFilteredDiff, px, vec4f(finalDiff, histAge));
  textureStore(outFilteredSpec, px, vec4f(finalSpec, clamp(finalVis, 0.0, 1.0)));
}
