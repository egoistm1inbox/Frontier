// GLSL ES 3.0 for Iron Pack. One rigid-skinned vertex shader serves hyenas, cars and props (bone index in aSway);
// the material id travels in aUv.x. Sun shadows come from a single orthographic depth map (hardware PCF).
import { ROAD } from './world.js';

const HEAD = /* glsl */ `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2DShadow;
uniform mat4 uVP;
uniform vec3 uCam;
uniform vec3 uSun;
uniform float uTime;
`;

const SKY = /* glsl */ `
const vec3 SUNC = vec3(3.1, 2.15, 1.35);
vec3 skyCol(vec3 d) {
  float y = max(d.y, -0.2);
  vec3 hor = vec3(1.2, 0.64, 0.3) * 1.15, zen = vec3(0.24, 0.4, 0.74);
  vec3 mid = vec3(0.98, 0.62, 0.4);
  vec3 c = mix(hor, mid, smoothstep(0.0, 0.16, y));
  c = mix(c, zen, smoothstep(0.14, 0.75, y));
  float s = max(dot(d, uSun), 0.0);
  c += vec3(1.0, 0.55, 0.25) * (pow(s, 6.0) * 0.6 + pow(s, 48.0) * 1.2);
  c = mix(c, vec3(0.62, 0.42, 0.3), smoothstep(0.02, -0.2, d.y));
  return c;
}
vec3 fogApply(vec3 col, vec3 P) {
  vec3 d = P - uCam; float dist = length(d); vec3 rd = d / max(dist, 1e-3);
  float hgt = exp(-max(P.y, 0.0) * 0.012);
  float f = 1.0 - exp(-dist * 0.0011 * (0.4 + 0.6 * hgt));
  vec3 fc = skyCol(vec3(rd.x, max(rd.y, 0.02) * 0.6, rd.z)) * 0.85;
  return mix(col, fc, f);
}
`;

const LIGHT = /* glsl */ `
uniform sampler2DShadow uShadow;
uniform mat4 uShadowM;
uniform float uShadowTexel;
float shadowAt(vec3 P, vec3 N) {
  vec4 s = uShadowM * vec4(P + N * 0.12, 1.0);
  vec3 q = s.xyz / s.w * 0.5 + 0.5;
  if (q.x < 0.0 || q.y < 0.0 || q.x > 1.0 || q.y > 1.0 || q.z > 1.0) return 1.0;
  float acc = 0.0;
  for (int k = 0; k < 4; k++) {
    vec2 o = vec2(float(k & 1) - 0.5, float(k >> 1) - 0.5) * 1.5 * uShadowTexel;
    acc += texture(uShadow, vec3(q.xy + o, q.z - 0.0012));
  }
  return acc * 0.25;
}
float D_ggx(float nh, float a) { float a2 = a * a; float d = nh * nh * (a2 - 1.0) + 1.0; return a2 / (3.14159 * d * d); }
vec3 shade(vec3 P, vec3 N, vec3 alb, float rough, float metal, float ao) {
  vec3 V = normalize(uCam - P), L = uSun, H = normalize(L + V);
  float nl = max(dot(N, L), 0.0), nv = max(dot(N, V), 1e-3), nh = max(dot(N, H), 0.0), vh = max(dot(V, H), 0.0);
  float sh = nl > 0.0 ? shadowAt(P, N) : 0.0;
  vec3 F0 = mix(vec3(0.04), alb, metal);
  vec3 F = F0 + (1.0 - F0) * pow(1.0 - vh, 5.0);
  float a = max(rough * rough, 0.02);
  float k = a * 0.5, G = nl / (nl * (1.0 - k) + k) * nv / (nv * (1.0 - k) + k);
  vec3 spec = D_ggx(nh, a) * G * F / max(4.0 * nl * nv, 1e-3);
  vec3 diff = alb * (1.0 - metal) * (1.0 - F) / 3.14159;
  vec3 col = (diff + spec) * nl * sh * SUNC * 3.14159;
  // hemisphere ambient: dusk sky above, warm sand bounce below
  vec3 amb = mix(vec3(0.3, 0.22, 0.16), vec3(0.32, 0.38, 0.52), N.y * 0.5 + 0.5);
  col += alb * (1.0 - metal * 0.7) * amb * ao * 0.62;
  // sky reflection
  vec3 R = reflect(-V, N);
  vec3 Fr = F0 + (max(vec3(1.0 - rough), F0) - F0) * pow(1.0 - nv, 5.0);
  col += skyCol(R) * Fr * (1.0 - rough * 0.85) * ao * (0.35 + 0.65 * smoothstep(-0.1, 0.3, R.y));
  return col;
}
vec3 hash33(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
float hash13(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float vnoise(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash13(i), hash13(i + vec3(1, 0, 0)), f.x), mix(hash13(i + vec3(0, 1, 0)), hash13(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(hash13(i + vec3(0, 0, 1)), hash13(i + vec3(1, 0, 1)), f.x), mix(hash13(i + vec3(0, 1, 1)), hash13(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
`;

// ------------------------------------------------------------------------------------------------------------
export const SKIN_VS = HEAD + `
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNrm;
layout(location = 2) in vec2 aUv;
layout(location = 3) in float aSway;
uniform mat4 uB[44];
out vec3 vW; out vec3 vN; out vec3 vL; out vec2 vM;
void main() {
  mat4 m = uB[int(aSway + 0.5)];
  vec4 w = m * vec4(aPos, 1.0);
  vW = w.xyz; vN = normalize(mat3(m) * aNrm); vL = aPos; vM = aUv;
  gl_Position = uVP * w;
}`;

export const DEPTH_FS = `#version 300 es
precision mediump float;
out vec4 o;
void main() { o = vec4(1.0); }`;

export const SKIN_FS = HEAD + SKY + LIGHT + `
in vec3 vW; in vec3 vN; in vec3 vL; in vec2 vM;
uniform float uSeed;      // per-individual pattern offset
uniform vec3 uTint;       // armour tint (hyena) / paint (car)
uniform float uEye;       // eye / headlight power
uniform float uMaw;       // mouth glow
uniform float uDamage;    // car: scratches, dents, dirt
uniform float uBlink;     // car hazard blink 0/1
out vec4 o;

// hyena spots: jittered cells, irregular blob radius, warped edges
float spots(vec3 p) {
  vec3 i = floor(p), f = fract(p); float best = 9.0;
  for (int k = 0; k < 27; k++) {
    vec3 g = vec3(float(k % 3) - 1.0, float((k / 3) % 3) - 1.0, float(k / 9) - 1.0);
    vec3 h = hash33(i + g + uSeed * 17.0);
    vec3 r = g + 0.15 + h * 0.7 - f;
    float d = length(r * vec3(1.0, 1.25, 0.9)) / (0.2 + 0.24 * h.x);
    best = min(best, h.y > 0.38 ? d : 9.0);
  }
  return best;
}

void main() {
  int id = int(vM.x + 0.5); float ex = vM.y;
  vec3 N = normalize(vN); if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(uCam - vW);
  if (dot(N, V) < -0.2) N = -N;
  vec3 alb = vec3(0.5); float rough = 0.5, metal = 0.0, ao = 1.0; vec3 emi = vec3(0.0);
  float grime = vnoise(vL * 9.0 + uSeed) * 0.6 + vnoise(vL * 31.0) * 0.4;
  if (id == 0) {                                    // white armour with hyena spots
    alb = vec3(0.74, 0.73, 0.7) * uTint;
    float s = spots(vL * 13.0 + vec3(ex * 3.1));
    s += (vnoise(vL * 40.0) - 0.5) * 0.35;
    float m = 1.0 - smoothstep(0.82, 0.98, s);
    alb = mix(alb, vec3(0.34, 0.24, 0.17), m);
    alb *= 0.86 + 0.14 * grime;
    alb = mix(alb, vec3(0.32, 0.26, 0.2), smoothstep(0.1, -0.7, N.y) * 0.35);
    rough = 0.42 + 0.2 * grime; metal = 0.15;
  } else if (id == 1) {                             // bronze-brown dorsal blades, ears, tail claws
    alb = vec3(0.4, 0.26, 0.16) * (0.85 + 0.3 * vnoise(vL * vec3(60.0, 6.0, 6.0) + ex));
    rough = 0.42; metal = 0.45;
  } else if (id == 2) {                             // dark brown leg metal
    alb = vec3(0.19, 0.13, 0.095) * (0.85 + 0.3 * grime); rough = 0.5; metal = 0.5;
  } else if (id == 3) {                             // cream ribs
    alb = vec3(0.84, 0.75, 0.56) * (0.9 + 0.1 * grime); rough = 0.48; metal = 0.1;
  } else if (id == 4) {                             // dark frame steel
    alb = vec3(0.07, 0.07, 0.075); rough = 0.38; metal = 0.8; ao = 0.7;
  } else if (id == 5) {                             // bright steel: claws, teeth, pistons
    alb = vec3(0.78, 0.78, 0.8); rough = 0.22; metal = 1.0;
  } else if (id == 6) {                             // cyan running lights
    alb = vec3(0.1, 0.5, 0.6); emi = vec3(0.25, 1.7, 2.1) * ex * (0.85 + 0.15 * sin(uTime * 3.0 + uSeed * 9.0)) * (0.6 + 0.4 * uEye);
  } else if (id == 7) {                             // red tail-light / hip cores
    alb = vec3(0.4, 0.02, 0.02); emi = vec3(3.2, 0.12, 0.08) * ex;
  } else if (id == 8) {                             // red visor paint
    alb = vec3(0.62, 0.05, 0.04); rough = 0.3; metal = 0.2; emi = vec3(0.3, 0.0, 0.0) * ex;
  } else if (id == 9) {                             // eyes
    alb = vec3(0.2, 0.8, 0.9); emi = vec3(0.5, 2.9, 3.6) * uEye;
  } else if (id == 10) {                            // maw interior
    alb = vec3(0.2, 0.02, 0.02); emi = vec3(1.4, 0.12, 0.06) * uMaw * ex;
  } else if (id == 11) {                            // car paint with damage
    alb = uTint; rough = 0.22; metal = 0.35;
    float sc = vnoise(vL * vec3(3.0, 22.0, 3.0) + uSeed) * 0.6 + vnoise(vL * 9.0) * 0.4;
    float bare = smoothstep(1.0 - uDamage * 0.75, 1.05 - uDamage * 0.75, sc);
    alb = mix(alb, vec3(0.55, 0.55, 0.56), bare); metal = mix(metal, 1.0, bare); rough = mix(rough, 0.35, bare);
    alb = mix(alb, vec3(0.28, 0.2, 0.14), uDamage * 0.4 * grime);
  } else if (id == 12) {                            // glass
    alb = vec3(0.02, 0.025, 0.03); rough = 0.06; metal = 0.0;
    if (uDamage > 0.5 && vnoise(vL * 14.0 + uSeed) > 0.55) { alb = vec3(0.12); rough = 0.6; }
  } else if (id == 13) {                            // rubber
    alb = vec3(0.035); rough = 0.85;
  } else if (id == 14) {                            // chrome
    alb = vec3(0.8); rough = 0.15; metal = 1.0;
  } else if (id == 15) {                            // headlights
    alb = vec3(0.9); rough = 0.1; emi = vec3(3.0, 2.6, 2.0) * uEye + vec3(1.3, 0.6, 0.0) * uBlink;
  } else if (id == 16) {                            // rock
    float n = vnoise(vW * 0.35) * 0.6 + vnoise(vW * 1.7) * 0.4;
    alb = mix(vec3(0.42, 0.27, 0.18), vec3(0.66, 0.47, 0.32), n) * (0.8 + 0.4 * ex);
    alb = mix(alb, vec3(0.5, 0.36, 0.25), smoothstep(0.6, 0.95, N.y) * 0.5);
    rough = 0.9;
  } else if (id == 17) {                            // dry scrub
    alb = mix(vec3(0.3, 0.26, 0.15), vec3(0.45, 0.38, 0.22), ex); rough = 1.0;
  } else if (id == 18) {                            // weathered wood
    alb = vec3(0.28, 0.2, 0.14) * (0.8 + 0.3 * vnoise(vW * vec3(1.0, 8.0, 1.0))); rough = 0.85;
  } else if (id == 19) {                            // car taillights (+ hazard)
    alb = vec3(0.4, 0.02, 0.02); emi = vec3(2.2, 0.08, 0.05) * (0.4 + 0.6 * uEye) + vec3(1.3, 0.5, 0.0) * uBlink;
  }
  vec3 col = shade(vW, N, alb, rough, metal, ao) + emi;
  o = vec4(fogApply(col, vW), 1.0);
}`;

// ------------------------------------------------------------------------------------------------------------
export const TERRAIN_VS = HEAD + `
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNrm;
out vec3 vW; out vec3 vN;
void main() { vW = aPos; vN = aNrm; gl_Position = uVP * vec4(aPos, 1.0); }`;

export const TERRAIN_FS = HEAD + SKY + LIGHT + `
in vec3 vW; in vec3 vN;
out vec4 o;
const float RR = ${ROAD.R.toFixed(1)}, RA = ${ROAD.a.toFixed(1)}, RB = ${ROAD.b.toFixed(1)}, RPH = ${ROAD.ph.toFixed(3)}, RH = ${ROAD.half.toFixed(1)};
float roadR(float th) { return RR + RA * sin(2.0 * th) + RB * cos(3.0 * th + RPH); }
float roadDR(float th) { return 2.0 * RA * cos(2.0 * th) - 3.0 * RB * sin(3.0 * th + RPH); }
void main() {
  vec3 N = normalize(vN);
  vec2 p = vW.xz;
  float n1 = vnoise(vec3(p * 0.02, 0.0)), n2 = vnoise(vec3(p * 0.11, 3.0)), n3 = vnoise(vec3(p * 0.7, 7.0));
  // sand: ripples bend the normal, patches vary hue
  float rip = sin(dot(p, vec2(0.83, 0.55)) * 1.9 + n2 * 6.0) * 0.5 + 0.5;
  vec3 alb = mix(vec3(0.62, 0.43, 0.28), vec3(0.78, 0.58, 0.39), n1);
  alb = mix(alb, vec3(0.5, 0.36, 0.24), smoothstep(0.55, 0.8, n2) * 0.5);
  alb *= 0.92 + 0.08 * n3;
  vec3 Nd = normalize(N + vec3(0.08 * (rip - 0.5), 0.0, 0.05 * (rip - 0.5)) * smoothstep(0.85, 0.98, N.y));
  // cliffs: banded strata by height
  float steep = smoothstep(0.82, 0.55, N.y);
  float band = vW.y * 0.22 + vnoise(vec3(p * 0.03, vW.y * 0.1)) * 2.5;
  vec3 strata = mix(vec3(0.55, 0.3, 0.19), vec3(0.8, 0.54, 0.35), 0.5 + 0.5 * sin(band));
  strata = mix(strata, vec3(0.42, 0.24, 0.16), smoothstep(0.6, 0.9, fract(band * 0.37)) * 0.6);
  alb = mix(alb, strata * (0.85 + 0.25 * n3), steep);
  float rough = 0.95;
  // road
  float th = atan(p.y, p.x), r = length(p), rr = roadR(th);
  float d = (r - rr) / sqrt(1.0 + pow(roadDR(th) / rr, 2.0));
  float ad = abs(d) + (n3 - 0.5) * 0.6;
  if (ad < RH + 2.5) {
    float asph = 1.0 - smoothstep(RH - 0.4, RH + 0.4, ad);
    vec3 road = vec3(0.075, 0.072, 0.075) * (0.85 + 0.3 * n2) * (0.9 + 0.2 * n3);
    float s = th * rr;
    float dash = step(0.5, fract(s / 9.0)) * (1.0 - smoothstep(0.12, 0.2, abs(d)));
    float edge = 1.0 - smoothstep(0.1, 0.18, abs(abs(d) - (RH - 0.7)));
    road = mix(road, vec3(0.85, 0.62, 0.15), dash * 0.85);
    road = mix(road, vec3(0.8, 0.78, 0.72), edge * 0.8 * step(0.25, vnoise(vec3(p * 0.5, 1.0))));
    alb = mix(mix(alb, alb * 0.82, 1.0 - smoothstep(RH, RH + 2.5, ad)), road, asph);
    rough = mix(rough, 0.7, asph);
    Nd = normalize(mix(Nd, N, asph));
  }
  vec3 col = shade(vW, Nd, alb, rough, 0.0, 1.0);
  o = vec4(fogApply(col, vW), 1.0);
}`;

// ------------------------------------------------------------------------------------------------------------
export const FS_TRI = `#version 300 es
layout(location = 0) in vec3 aPos; out vec2 vUv;
void main() { vUv = aPos.xy * 0.5 + 0.5; gl_Position = vec4(aPos.xy, 0.9999, 1.0); }`;

export const SKY_FS = HEAD + SKY + `
in vec2 vUv; uniform mat4 uInvVP; out vec4 o;
void main() {
  vec4 w = uInvVP * vec4(vUv * 2.0 - 1.0, 1.0, 1.0); vec3 d = normalize(w.xyz / w.w - uCam);
  vec3 c = skyCol(d);
  float s = max(dot(d, uSun), 0.0);
  c += vec3(8.0, 5.5, 3.2) * smoothstep(0.9993, 0.9997, s);
  // faint high cirrus
  float cl = sin(d.x / max(d.y, 0.05) * 3.0 + uTime * 0.01) * sin(d.z / max(d.y, 0.05) * 1.7) * 0.5 + 0.5;
  c += vec3(1.0, 0.6, 0.4) * smoothstep(0.7, 1.0, cl) * smoothstep(0.05, 0.25, d.y) * (1.0 - smoothstep(0.3, 0.7, d.y)) * 0.25;
  o = vec4(c, 1.0);
}`;

// ------------------------------------------------------------------------------------------------------------
// particles: pos3 | rgb3 | size, alpha | kind (0 dust, 1 spark)
export const PART_VS = HEAD + `
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNrm;
layout(location = 2) in vec2 aUv;
layout(location = 3) in float aSway;
uniform float uPx;
out vec3 vC; out float vA; out float vK;
void main() {
  vec4 c = uVP * vec4(aPos, 1.0);
  gl_Position = c; gl_PointSize = clamp(aUv.x * uPx / max(c.w, 0.5), 1.0, 256.0);
  vC = aNrm; vA = aUv.y; vK = aSway;
}`;
export const PART_FS = HEAD + SKY + `
in vec3 vC; in float vA; in float vK;
out vec4 o;
void main() {
  vec2 q = gl_PointCoord * 2.0 - 1.0; float r = dot(q, q); if (r > 1.0) discard;
  if (vK > 0.5) { float f = exp(-r * 4.0); o = vec4(vC * f * vA, 0.0); }
  else { float f = (1.0 - r) * (1.0 - r); o = vec4(vC * vA * f, vA * f); }
}`;

// ------------------------------------------------------------------------------------------------------------
export const BRIGHT_FS = `#version 300 es
precision highp float;
in vec2 vUv; uniform sampler2D uTex; out vec4 o;
void main() { vec3 c = texture(uTex, vUv).rgb; float l = max(max(c.r, c.g), c.b); o = vec4(c * smoothstep(1.1, 2.6, l), 1.0); }`;

export const BLUR_FS = `#version 300 es
precision highp float;
in vec2 vUv; uniform sampler2D uTex; uniform vec2 uDir; out vec4 o;
void main() {
  vec3 c = texture(uTex, vUv).rgb * 0.227;
  c += (texture(uTex, vUv + uDir * 1.385).rgb + texture(uTex, vUv - uDir * 1.385).rgb) * 0.316;
  c += (texture(uTex, vUv + uDir * 3.231).rgb + texture(uTex, vUv - uDir * 3.231).rgb) * 0.07;
  o = vec4(c, 1.0);
}`;

export const COMPOSITE_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uScene; uniform sampler2D uBloom;
uniform float uTime; uniform float uExposure; uniform float uShake;
out vec4 o;
vec3 aces(vec3 x) { return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
void main() {
  vec2 q = vUv - 0.5;
  // slight chromatic split under heavy impacts
  float ca = 0.0015 + uShake * 0.004;
  vec3 c = vec3(texture(uScene, vUv + q * ca).r, texture(uScene, vUv).g, texture(uScene, vUv - q * ca).b);
  c += texture(uBloom, vUv).rgb * 0.7;
  c = aces(c * uExposure);
  c = pow(c, vec3(1.0 / 2.2));
  c = mix(vec3(dot(c, vec3(0.299, 0.587, 0.114))), c, 1.14);
  c *= 1.0 - 0.38 * dot(q, q) * 2.0;
  c += (fract(sin(dot(gl_FragCoord.xy + uTime, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 200.0;
  o = vec4(c, 1.0);
}`;
