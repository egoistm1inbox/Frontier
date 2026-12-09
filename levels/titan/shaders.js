// HASF-HF-TITAN demo — GLSL ES 3.00 sources. Every program maps 1:1 onto a GL 3.3 core shader for a C++ port.
//  • MESH_*   — the SolidArc-built walker: GGX + Smith + Schlick metal/paint, PCF sun shadow, sky IBL, a muzzle-blast
//               point light, and procedural wear driven from link-local position so it sticks to moving parts:
//               chipped paint on every rounded edge (smooth vs. flat normal), mottled roughness, dust low down.
//  • GROUND_* — concrete apron with expansion joints, stains and grit; scrolls under the walk at ground speed.
//  • SKY_FS   — horizon haze, sun disc and soft cloud banks.
//  • FX_*     — camera-facing billboards for flash, smoke and footfall dust (additive or alpha).
//  • post     — bright pass, dual-filter bloom, ACES composite with vignette and grain.

const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2DShadow;
`;

const LIGHTING = `
uniform vec3 uCam;
uniform vec3 uSunDir;        // toward the sun
uniform vec3 uSunCol;
uniform vec3 uSkyTop;
uniform vec3 uSkyHorizon;
uniform vec3 uGroundCol;
uniform mat4 uShadowVP;
uniform sampler2DShadow uShadow;
uniform float uShadowTexel;
uniform vec3 uFlashPos;
uniform vec3 uFlashCol;      // already scaled by intensity; zero when idle
uniform float uFogDensity;

float hash13(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float vnoise(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  float n000 = hash13(i), n100 = hash13(i + vec3(1, 0, 0)), n010 = hash13(i + vec3(0, 1, 0)), n110 = hash13(i + vec3(1, 1, 0));
  float n001 = hash13(i + vec3(0, 0, 1)), n101 = hash13(i + vec3(1, 0, 1)), n011 = hash13(i + vec3(0, 1, 1)), n111 = hash13(i + vec3(1, 1, 1));
  return mix(mix(mix(n000, n100, f.x), mix(n010, n110, f.x), f.y), mix(mix(n001, n101, f.x), mix(n011, n111, f.x), f.y), f.z);
}
float fbm(vec3 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++) { s += a * vnoise(p); p = p * 2.03 + 17.1; a *= 0.5; } return s; }

float shadowAt(vec3 P, vec3 N) {
  vec3 L = normalize(uSunDir);
  vec4 s = uShadowVP * vec4(P + N * 0.025 + L * 0.01, 1.0);
  vec3 c = s.xyz / s.w * 0.5 + 0.5;
  if (c.x < 0.0 || c.x > 1.0 || c.y < 0.0 || c.y > 1.0 || c.z > 1.0) return 1.0;
  float acc = 0.0;
  for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++)
    acc += texture(uShadow, vec3(c.xy + vec2(float(x), float(y)) * uShadowTexel * 0.9, c.z - 0.0007));
  return acc / 25.0;
}

vec3 skyColour(vec3 d) {
  float h = clamp(d.y, -1.0, 1.0);
  vec3 c = mix(uSkyHorizon, uSkyTop, pow(max(h, 0.0), 0.55));
  c = mix(c, uGroundCol * 0.9, smoothstep(0.0, -0.25, h));
  float sd = max(dot(d, normalize(uSunDir)), 0.0);
  c += uSunCol * (pow(sd, 6.0) * 0.06 + pow(sd, 64.0) * 0.25);
  return c;
}

float D_GGX(float NoH, float a) { float a2 = a * a; float d = NoH * NoH * (a2 - 1.0) + 1.0; return a2 / (3.14159 * d * d); }
float V_Smith(float NoV, float NoL, float a) {
  float k = a * 0.5; return 0.25 / ((NoV * (1.0 - k) + k) * (NoL * (1.0 - k) + k));
}
vec3 F_Schlick(vec3 f0, float VoH) { return f0 + (1.0 - f0) * pow(1.0 - VoH, 5.0); }

vec3 shade(vec3 P, vec3 N, vec3 albedo, float metal, float rough, float ao, float sh) {
  vec3 V = normalize(uCam - P);
  vec3 L = normalize(uSunDir);
  vec3 H = normalize(V + L);
  float NoV = max(dot(N, V), 1e-3), NoL = max(dot(N, L), 0.0), NoH = max(dot(N, H), 0.0), VoH = max(dot(V, H), 0.0);
  float a = max(rough * rough, 0.002);
  vec3 f0 = mix(vec3(0.04), albedo, metal);
  vec3 F = F_Schlick(f0, VoH);
  vec3 spec = D_GGX(NoH, a) * V_Smith(NoV, NoL, a) * F;
  vec3 diff = (1.0 - F) * (1.0 - metal) * albedo / 3.14159;
  vec3 col = (diff + spec) * uSunCol * NoL * sh;
  // sky + bounce ambient
  float up = N.y * 0.5 + 0.5;
  vec3 amb = mix(uGroundCol * 0.55, uSkyTop * 0.85 + uSkyHorizon * 0.35, up);
  vec3 R = reflect(-V, N);
  vec3 Fa = f0 + (max(vec3(1.0 - rough), f0) - f0) * pow(1.0 - NoV, 5.0);
  vec3 env = skyColour(R) * mix(1.0, 0.35, rough) * (0.55 + 0.45 * sh);
  col += ((1.0 - Fa) * (1.0 - metal) * albedo * amb + Fa * env * (1.0 - rough * 0.6)) * ao;
  // muzzle blast
  vec3 fl = uFlashPos - P; float d2 = dot(fl, fl);
  if (dot(uFlashCol, uFlashCol) > 0.0) {
    vec3 Lf = fl * inversesqrt(d2);
    float nl = max(dot(N, Lf), 0.0) * 0.8 + 0.2 * max(dot(N, Lf) * 0.5 + 0.5, 0.0);
    col += uFlashCol * nl * albedo * (1.0 + metal) / (1.0 + d2 * 0.9);
  }
  return col;
}

vec3 fog(vec3 col, vec3 P) {
  float d = length(P - uCam);
  float f = 1.0 - exp(-d * uFogDensity);
  vec3 dir = normalize(P - uCam);
  return mix(col, skyColour(vec3(dir.x, max(dir.y, 0.02), dir.z)), f);
}
`;

export const MESH_VS = HEAD + `
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNrm;
uniform mat4 uVP;
uniform mat4 uModel;
uniform vec3 uSeed;
out vec3 vW; out vec3 vN; out vec3 vL;
void main() {
  vec4 w = uModel * vec4(aPos, 1.0);
  vW = w.xyz; vN = mat3(uModel) * aNrm; vL = aPos + uSeed;
  gl_Position = uVP * w;
}`;

export const MESH_FS = HEAD + LIGHTING + `
in vec3 vW; in vec3 vN; in vec3 vL;
uniform vec4 uBase;
uniform float uMetal;
uniform float uRough;
uniform vec3 uEmis;
uniform float uEmisGain;
uniform float uPaint;       // 1 = painted panel (wears), 0 = bare metal / rubber / glass
uniform float uWear;
out vec4 o;
void main() {
  vec3 N = normalize(vN);
  vec3 Nf = normalize(cross(dFdx(vW), dFdy(vW)));
  if (dot(Nf, N) < 0.0) Nf = -Nf;
  if (!gl_FrontFacing && uBase.a < 1.0) N = -N;
  vec3 albedo = uBase.rgb;
  float metal = uMetal, rough = uRough;

  // large mottling and fine grain, keyed on link-local position so it rides with the part
  float mott = fbm(vL * 2.3);
  float grain = vnoise(vL * 38.0);
  albedo *= 0.90 + 0.18 * mott;
  rough = clamp(rough + (mott - 0.5) * 0.16 + (grain - 0.5) * 0.06, 0.04, 1.0);

  if (uPaint > 0.5) {
    // chipped edges: where the smooth normal leaves the flat one we are on a rounded edge
    float edge = clamp((1.0 - dot(N, Nf)) * 22.0, 0.0, 1.0);
    float chip = smoothstep(0.52, 0.70, fbm(vL * 9.0) + edge * 0.55) * uWear;
    float scratch = smoothstep(0.82, 0.95, vnoise(vec3(vL.x * 60.0, vL.y * 4.0, vL.z * 60.0)) * vnoise(vL * 7.0 + 3.0) * 1.6);
    float bare = clamp(chip + scratch * 0.5 * uWear, 0.0, 1.0);
    albedo = mix(albedo, vec3(0.42, 0.42, 0.40), bare);
    metal = mix(metal, 0.92, bare);
    rough = mix(rough, 0.32, bare);
    // rain streaks running down the panels
    float streak = vnoise(vec3(vL.x * 14.0, vL.y * 0.9, vL.z * 14.0));
    albedo *= 1.0 - 0.18 * smoothstep(0.55, 0.9, streak) * uWear;
  }
  // dust thrown up by the tracks: heavier near the ground
  float dust = smoothstep(1.6, 0.0, vW.y) * (0.45 + 0.55 * fbm(vL * 3.0 + 9.0)) * uWear;
  albedo = mix(albedo, vec3(0.36, 0.33, 0.28), dust * 0.75);
  rough = mix(rough, 0.92, dust * 0.8);

  float sh = shadowAt(vW, N);
  // cheap cavity term: panels facing down and into the body read darker
  float ao = 0.72 + 0.28 * clamp(N.y * 0.5 + 0.6, 0.0, 1.0);
  vec3 col = shade(vW, N, albedo, metal, rough, ao, sh);
  col += uEmis * uEmisGain;
  col = fog(col, vW);
  o = vec4(col, uBase.a);
}`;

export const DEPTH_VS = HEAD + `
layout(location = 0) in vec3 aPos;
uniform mat4 uVP; uniform mat4 uModel;
void main() { gl_Position = uVP * uModel * vec4(aPos, 1.0); }`;

export const DEPTH_FS = HEAD + `out vec4 o; void main() { o = vec4(1.0); }`;

export const GROUND_VS = HEAD + `
layout(location = 0) in vec3 aPos;
uniform mat4 uVP;
out vec3 vW;
void main() { vW = aPos; gl_Position = uVP * vec4(aPos, 1.0); }`;

export const GROUND_FS = HEAD + LIGHTING + `
in vec3 vW;
uniform float uScroll;
out vec4 o;
float joint(float x, float pitch, float w) { float d = abs(fract(x / pitch + 0.5) - 0.5) * pitch; return 1.0 - smoothstep(w * 0.5, w, d); }
void main() {
  vec2 uv = vW.xz + vec2(uScroll, 0.0);
  vec3 P = vec3(uv.x, 0.0, uv.y);
  float big = fbm(P * 0.18), mid = fbm(P * 1.3), fine = vnoise(P * 22.0), grit = hash13(floor(P * 140.0));
  vec3 albedo = mix(vec3(0.50, 0.48, 0.44), vec3(0.62, 0.60, 0.55), big);
  albedo *= 0.86 + 0.22 * mid;
  albedo *= 0.94 + 0.10 * fine;
  albedo *= grit > 0.97 ? 0.75 : 1.0;
  // slab variation, expansion joints and saw cuts
  vec2 slab = floor(uv / 6.0);
  albedo *= 0.94 + 0.10 * hash13(vec3(slab, 3.0));
  float j = max(joint(uv.x, 6.0, 0.035), joint(uv.y, 6.0, 0.035));
  albedo *= 1.0 - 0.55 * j;
  // oil stains and tyre-dirt bands
  float stain = smoothstep(0.62, 0.78, fbm(P * 0.45 + 5.0));
  albedo *= 1.0 - 0.28 * stain;
  float lane = smoothstep(0.5, 0.0, abs(abs(vW.z) - 0.8) - 0.25) * (0.5 + 0.5 * fbm(P * 2.0));
  albedo *= 1.0 - 0.10 * lane;
  float rough = 0.86 - 0.25 * stain;
  vec3 N = normalize(vec3((mid - 0.5) * 0.06, 1.0, (fine - 0.5) * 0.04));
  float sh = shadowAt(vW, vec3(0, 1, 0));
  vec3 col = shade(vW, N, albedo, 0.0, rough, 1.0, sh);
  col = fog(col, vW);
  o = vec4(col, 1.0);
}`;

export const FS_TRI = HEAD + `
layout(location = 0) in vec3 aPos;
out vec2 vUv;
void main() { vUv = aPos.xy * 0.5 + 0.5; gl_Position = vec4(aPos.xy, 0.9999, 1.0); }`;

export const SKY_FS = HEAD + LIGHTING + `
in vec2 vUv;
uniform mat4 uInvVP;
out vec4 o;
void main() {
  vec4 p = uInvVP * vec4(vUv * 2.0 - 1.0, 1.0, 1.0);
  vec3 d = normalize(p.xyz / p.w - uCam);
  vec3 c = skyColour(d);
  if (d.y > 0.0) {
    vec2 q = d.xz / (d.y + 0.08);
    float cl = smoothstep(0.55, 0.85, fbm(vec3(q * 0.9, 1.0)));
    c = mix(c, mix(uSkyHorizon * 1.08, vec3(1.0, 0.97, 0.92) * 1.1, 0.4), cl * 0.45 * smoothstep(0.0, 0.25, d.y));
  }
  o = vec4(c, 1.0);
}`;

export const FX_VS = HEAD + `
layout(location = 0) in vec3 aPos;          // corner in [-1,1]
layout(location = 1) in vec4 aCentre;       // xyz, size
layout(location = 2) in vec4 aColour;       // rgb, alpha
layout(location = 3) in vec4 aExtra;        // rotation, stretch, kind, life
uniform mat4 uVP; uniform vec3 uCamRight; uniform vec3 uCamUp;
out vec2 vUv; out vec4 vCol; out vec4 vExtra;
void main() {
  float c = cos(aExtra.x), s = sin(aExtra.x);
  vec2 k = vec2(c * aPos.x - s * aPos.y, s * aPos.x + c * aPos.y);
  k.x *= aExtra.y;
  vec3 w = aCentre.xyz + (uCamRight * k.x + uCamUp * k.y) * aCentre.w;
  vUv = aPos.xy; vCol = aColour; vExtra = aExtra;
  gl_Position = uVP * vec4(w, 1.0);
}`;

export const FX_FS = HEAD + `
in vec2 vUv; in vec4 vCol; in vec4 vExtra;
out vec4 o;
float h(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
void main() {
  float r = length(vUv);
  if (r > 1.0) discard;
  if (vExtra.z < 0.5) {               // flash: hot core, star rays
    float core = exp(-r * r * 5.0);
    float a = atan(vUv.y, vUv.x);
    float rays = pow(abs(cos(a * 3.0 + vExtra.w * 7.0)), 18.0) * (1.0 - r);
    o = vec4(vCol.rgb * (core * 2.0 + rays * 0.9) * vCol.a, 0.0);
  } else {                             // smoke / dust puff, soft billowing edge
    float b = n2(vUv * 3.0 + vExtra.w * 2.0 + vExtra.x) * 0.5 + n2(vUv * 7.0 - vExtra.w) * 0.25;
    float a = smoothstep(1.0, 0.25, r + (b - 0.35) * 0.6) * vCol.a;
    o = vec4(vCol.rgb * a, a);
  }
}`;

export const BRIGHT_FS = HEAD + `
in vec2 vUv; uniform sampler2D uSrc; uniform float uThreshold; out vec4 o;
void main() { vec3 c = texture(uSrc, vUv).rgb; float l = max(max(c.r, c.g), c.b);
  o = vec4(c * smoothstep(uThreshold, uThreshold * 2.2, l), 1.0); }`;

export const DOWN_FS = HEAD + `
in vec2 vUv; uniform sampler2D uSrc; uniform vec2 uTexel; out vec4 o;
void main() { vec2 t = uTexel;
  vec3 c = texture(uSrc, vUv).rgb * 4.0 + texture(uSrc, vUv + vec2(-t.x, -t.y)).rgb + texture(uSrc, vUv + vec2(t.x, -t.y)).rgb
         + texture(uSrc, vUv + vec2(-t.x, t.y)).rgb + texture(uSrc, vUv + vec2(t.x, t.y)).rgb;
  o = vec4(c / 8.0, 1.0); }`;

export const UP_FS = HEAD + `
in vec2 vUv; uniform sampler2D uSrc; uniform vec2 uTexel; out vec4 o;
void main() { vec2 t = uTexel;
  vec3 c = texture(uSrc, vUv + vec2(-t.x * 2.0, 0)).rgb + texture(uSrc, vUv + vec2(t.x * 2.0, 0)).rgb
         + texture(uSrc, vUv + vec2(0, -t.y * 2.0)).rgb + texture(uSrc, vUv + vec2(0, t.y * 2.0)).rgb
         + (texture(uSrc, vUv + vec2(-t.x, t.y)).rgb + texture(uSrc, vUv + vec2(t.x, t.y)).rgb
         + texture(uSrc, vUv + vec2(-t.x, -t.y)).rgb + texture(uSrc, vUv + vec2(t.x, -t.y)).rgb) * 2.0;
  o = vec4(c / 12.0, 1.0); }`;

export const COMPOSITE_FS = HEAD + `
in vec2 vUv; uniform sampler2D uSrc; uniform sampler2D uBloom; uniform float uExposure; uniform float uTime; uniform float uBloomGain;
out vec4 o;
vec3 aces(vec3 x) { return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
void main() {
  vec3 c = texture(uSrc, vUv).rgb + texture(uBloom, vUv).rgb * uBloomGain;
  c = aces(c * uExposure);
  vec2 q = vUv - 0.5; c *= 1.0 - dot(q, q) * 0.55;
  c = pow(c, vec3(1.0 / 2.2));
  float g = fract(sin(dot(vUv * 1000.0 + uTime, vec2(12.9898, 78.233))) * 43758.5453);
  c += (g - 0.5) / 255.0 * 1.5;
  o = vec4(c, 1.0);
}`;
