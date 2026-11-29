/*====================================================================================================================================
                                                      DISPLAYPRESENTOVERLAY.WGSL
====================================================================================================================================*/
// Studio Neutral AgX-Inspired Filmic Tonemapper + Optional 3D Atmospheric Dust Motes + Split-Screen Wipe Overlay.

struct FrameUniforms {
  ViewProj          : mat4x4f,
  PrevViewProj      : mat4x4f,
  InvViewProj       : mat4x4f,
  CameraPosAndTime  : vec4f,
  ViewportAndFrame  : vec4u,
  BvhAndLightMeta   : vec4u,
  TreeAndIesMeta    : vec4u,
  Cascade0Min       : vec4f,
  Cascade0InvCell   : vec4f,
  Cascade1Min       : vec4f,
  Cascade1InvCell   : vec4f,
  SkyTopAndExposure : vec4f,
  SkyGroundAndFlags : vec4f,
  QualityKnobs      : vec4f,
  GiTraceKnobs      : vec4f,
};

@group(0) @binding(0) var<uniform> uFrame : FrameUniforms;
@group(0) @binding(1) var tResolvedHdr : texture_2d<f32>;
@group(0) @binding(2) var tGBufNormDep : texture_2d<f32>;

struct VsOut {
  @builtin(position) pos : vec4f,
  @location(0) uv        : vec2f,
};

@vertex
fn vsMain(@builtin(vertex_index) vid: u32) -> VsOut {
  let verts = array<vec2f, 3>(
    vec2f(-1.0, -1.0),
    vec2f( 3.0, -1.0),
    vec2f(-1.0,  3.0)
  );
  let p = verts[vid];
  var out : VsOut;
  out.pos = vec4f(p, 0.0, 1.0);
  out.uv  = vec2f(p.x * 0.5 + 0.5, 0.5 - p.y * 0.5);
  return out;
}

// Neutral studio filmic curve preserving saturated automotive paints & ruby taillights without clipping highlights
fn AgxStudioNeutralTonemap(hdrIn: vec3f) -> vec3f {
  let m = mat3x3f(
    vec3f(0.842479062253094,  0.0423282422610123, 0.0423756549057051),
    vec3f(0.0784335999999992, 0.878468636469772,  0.0784336),
    vec3f(0.0792237451477643, 0.0791661274605434, 0.879142973793104)
  );
  let mInv = mat3x3f(
    vec3f( 1.19687900512017,   -0.0528968517574562, -0.0529716355144438),
    vec3f(-0.0980208811401368,  1.15190312990417,   -0.0980434501171241),
    vec3f(-0.0990297440797205, -0.0989611768448433,  1.15107367264116)
  );
  var v = max(vec3f(1e-6), m * hdrIn);
  // Log2 encoding [-12.47 .. +4.02] -> [0 .. 1]
  v = clamp((log2(v) + 12.47393) / 16.5, vec3f(0.0), vec3f(1.0));
  // Smooth S-curve
  let v2 = v * v;
  let v4 = v2 * v2;
  v = 15.5 * v4 * v2 - 40.14 * v4 * v + 31.96 * v4 - 6.868 * v2 * v + 0.4298 * v2 + 0.1191 * v - 0.00232;
  var linOut = max(vec3f(0.0), mInv * pow(max(vec3f(0.0), v), vec3f(2.2)));
  // Subtle saturation restore (Studio Punch)
  let luma = dot(linOut, vec3f(0.2126, 0.7152, 0.0722));
  linOut = max(vec3f(0.0), mix(vec3f(luma), linOut, 1.12));
  return linOut;
}

fn LinearToSrgb(c: vec3f) -> vec3f {
  let lo = c * 12.92;
  let hi = 1.055 * pow(max(c, vec3f(0.0)), vec3f(1.0 / 2.4)) - 0.055;
  return select(lo, hi, c > vec3f(0.0031308));
}

fn Hash31(p: vec3f) -> f32 {
  var p3 = fract(p * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

// Analytical depth-occluded 3D stage dust motes for Lobby 2 (Forest Soundstage) & Lobby 3 (Pit Sunbeam)
fn EvaluateAtmosphericDustMotes(uv: vec2f, linearCamDist: f32) -> vec3f {
  let time = uFrame.CameraPosAndTime.w;
  var acc = vec3f(0.0);
  let ndc = vec2f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0);
  let farH = uFrame.InvViewProj * vec4f(ndc, 1.0, 1.0);
  let rayDir = normalize(farH.xyz / max(1e-6, farH.w) - uFrame.CameraPosAndTime.xyz);
  let camPos = uFrame.CameraPosAndTime.xyz;

  for (var layer = 0u; layer < 3u; layer += 1u) {
    let tDist = 3.2 + f32(layer) * 2.4;
    if (tDist >= linearCamDist) {
      continue;
    }
    let wp = camPos + rayDir * tDist + vec3f(time * 0.11, -time * 0.05, sin(time * 0.3) * 0.15);
    // Confine motes to sunlit stage core
    if (abs(wp.x) > 6.5 || wp.y < 0.25 || wp.y > 4.6 || abs(wp.z) > 6.5) {
      continue;
    }
    let cell = floor(wp * 5.5);
    let rnd  = Hash31(cell + f32(layer) * 19.7);
    if (rnd > 0.968) {
      let center = (cell + vec3f(0.5)) / 5.5;
      let d = length(wp - center) * 5.5;
      let glow = smoothstep(0.18, 0.02, d) * (rnd - 0.968) * 28.0;
      acc += vec3f(1.0, 0.88, 0.68) * glow * 0.22;
    }
  }
  return acc;
}

@fragment
fn fsMain(in: VsOut) -> @location(0) vec4f {
  let dims = uFrame.ViewportAndFrame.xy;
  let px = vec2i(clamp(vec2u(in.uv * vec2f(dims)), vec2u(0u), dims - vec2u(1u)));
  var hdr = textureLoad(tResolvedHdr, px, 0).xyz;

  let flagsMask = u32(uFrame.SkyGroundAndFlags.w + 0.5);
  let renderMode = uFrame.ViewportAndFrame.w;
  if ((flagsMask & 1u) != 0u && (renderMode == 0u || renderMode == 7u)) {
    let linDepth = textureLoad(tGBufNormDep, px, 0).w;
    hdr += EvaluateAtmosphericDustMotes(in.uv, select(30.0, linDepth, linDepth > 0.0));
  }

  let exposed = hdr * uFrame.SkyTopAndExposure.w;
  var srgb = LinearToSrgb(AgxStudioNeutralTonemap(exposed));

  // Subtle studio vignette in beauty modes
  if (renderMode == 0u || renderMode == 3u || renderMode == 7u) {
    let centered = in.uv - vec2f(0.5);
    let vig = clamp(1.0 - dot(centered, centered) * 0.28, 0.82, 1.0);
    srgb *= vig;
  }

  // Crisp split-screen wipe divider line in Mode 7
  if (renderMode == 7u) {
    let splitX = uFrame.QualityKnobs.w;
    let dxPx = abs(in.uv.x - splitX) * f32(dims.x);
    if (dxPx < 1.35) {
      srgb = mix(srgb, vec3f(0.95, 0.78, 0.28), 0.92);
    }
  }

  return vec4f(clamp(srgb, vec3f(0.0), vec3f(1.0)), 1.0);
}
