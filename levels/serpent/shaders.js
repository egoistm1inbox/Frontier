// GLSL ES 3.0 for the serpent viewer (maps 1:1 to GLSL 330 core in a C++/OpenGL port).
//  • SCALE_VS  — instanced armour shards wrapped around the spine (spine = RGBA32F texture, NS × 3 rows)
//  • CORE_VS   — the glowing inner tube
//  • HEAD_VS   — rigid-skinned head/arms (bone index in aSway, mat4 uBones[21])
//  • *_FS      — PBR-ish metal (GGX + Smith + Schlick), sky-reflection IBL, PCF sun shadows, core-glow bounce
//  • sky, bloom (dual-filter down/up chain) and an ACES composite
const HEAD = /* glsl */ `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2DShadow;
uniform mat4 uVP;
uniform vec3 uCam;
uniform vec3 uSun;
uniform float uTime;
`;

const NOISE = /* glsl */ `
float h13(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float h12(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float vn2(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h12(i), h12(i + vec2(1, 0)), f.x), mix(h12(i + vec2(0, 1)), h12(i + vec2(1, 1)), f.x), f.y);
}
float vn3(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h13(i), h13(i + vec3(1, 0, 0)), f.x), mix(h13(i + vec3(0, 1, 0)), h13(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(h13(i + vec3(0, 0, 1)), h13(i + vec3(1, 0, 1)), f.x), mix(h13(i + vec3(0, 1, 1)), h13(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float fbm2(vec2 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++) { s += a * vn2(p); p = p * 2.03 + 17.1; a *= 0.5; } return s; }
float fbm3(vec3 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++) { s += a * vn3(p); p = p * 2.07 + 11.3; a *= 0.5; } return s; }
`;

const SKY = /* glsl */ `
const vec3 SUNC = vec3(4.6, 2.75, 1.45);
vec3 skyCol(vec3 d) {
  float y = d.y;
  vec3 hor = vec3(1.25, 0.5, 0.18), mid = vec3(0.62, 0.3, 0.2), zen = vec3(0.12, 0.13, 0.22);
  vec3 c = mix(hor, mid, smoothstep(0.0, 0.18, y));
  c = mix(c, zen, smoothstep(0.15, 0.8, y));
  float s = max(dot(d, uSun), 0.0);
  c += vec3(1.3, 0.62, 0.22) * (pow(s, 5.0) * 0.55 + pow(s, 40.0) * 1.1);
  c = mix(c, vec3(0.42, 0.24, 0.18), smoothstep(0.0, -0.35, y));
  return c;
}
vec3 fogApply(vec3 col, vec3 P) {
  vec3 d = P - uCam; float dist = length(d);
  float f = 1.0 - exp(-dist * 0.0007);
  return mix(col, skyCol(d / max(dist, 1e-3)) * 0.8, f * 0.7);
}
`;

const LIGHT = /* glsl */ `
uniform sampler2DShadow uShadow;
uniform mat4 uShadowM;
uniform float uShadowTexel;
uniform float uGlow;
const vec3 GLOWC = vec3(1.0, 0.32, 0.06);
float shadowAt(vec3 P, vec3 N) {
  vec4 s = uShadowM * vec4(P + N * 0.08, 1.0);
  vec3 q = s.xyz / s.w * 0.5 + 0.5;
  if (q.x < 0.0 || q.y < 0.0 || q.x > 1.0 || q.y > 1.0 || q.z > 1.0) return 1.0;
  float acc = 0.0;
  for (int k = 0; k < 9; k++) {
    vec2 o = vec2(float(k % 3) - 1.0, float(k / 3) - 1.0) * uShadowTexel;
    acc += texture(uShadow, vec3(q.xy + o, q.z - 0.0006));
  }
  return acc / 9.0;
}
vec3 envSpec(vec3 R, float rough) {
  // blurred sky reflection: blend toward the hemisphere average as roughness rises
  vec3 sharp = skyCol(R);
  vec3 dull = mix(vec3(0.3, 0.2, 0.17), vec3(0.75, 0.45, 0.3), R.y * 0.5 + 0.5);
  return mix(sharp, dull, smoothstep(0.1, 0.7, rough));
}
vec3 shade(vec3 P, vec3 N, vec3 alb, float rough, float metal, float ao, float sh) {
  vec3 V = normalize(uCam - P), L = uSun, H = normalize(L + V);
  float nl = max(dot(N, L), 0.0), nv = max(dot(N, V), 1e-3), nh = max(dot(N, H), 0.0), vh = max(dot(V, H), 0.0);
  vec3 F0 = mix(vec3(0.04), alb, metal);
  vec3 F = F0 + (1.0 - F0) * pow(1.0 - vh, 5.0);
  float a = max(rough * rough, 0.004), a2 = a * a;
  float dd = nh * nh * (a2 - 1.0) + 1.0, D = a2 / (3.14159 * dd * dd);
  float k = (rough + 1.0) * (rough + 1.0) / 8.0, G = nl / (nl * (1.0 - k) + k) * nv / (nv * (1.0 - k) + k);
  vec3 spec = D * G * F / max(4.0 * nl * nv, 1e-3);
  vec3 kd = (1.0 - F) * (1.0 - metal);
  vec3 direct = (kd * alb / 3.14159 + spec) * SUNC * nl * sh;
  // ambient: sky hemisphere diffuse + sky reflection
  vec3 amb = mix(vec3(0.24, 0.15, 0.13), vec3(0.42, 0.34, 0.38), N.y * 0.5 + 0.5) + vec3(0.5, 0.25, 0.1) * max(dot(N, normalize(vec3(uSun.x, 0.0, uSun.z))), 0.0);
  vec3 Fr = F0 + (max(vec3(1.0 - rough), F0) - F0) * pow(1.0 - nv, 5.0);
  vec3 R = reflect(-V, N);
  float horizonOcc = mix(0.35, 1.0, sh) * smoothstep(-0.4, 0.2, R.y);
  vec3 ambient = (kd * alb * amb + Fr * envSpec(R, rough) * horizonOcc) * ao;
  return direct + ambient;
}
`;

// ------------------------------------------------------------------------------------------------------------
const SPINE = /* glsl */ `
uniform sampler2D uSpine;
uniform float uNS;
void spineAt(float s, out vec3 C, out float r, out vec3 T, out vec3 N) {
  float u = clamp(s, 0.0, 1.0) * (uNS - 1.0);
  int i0 = int(floor(u)); int i1 = min(i0 + 1, int(uNS) - 1); float f = u - float(i0);
  vec4 a = mix(texelFetch(uSpine, ivec2(i0, 0), 0), texelFetch(uSpine, ivec2(i1, 0), 0), f);
  vec4 t = mix(texelFetch(uSpine, ivec2(i0, 1), 0), texelFetch(uSpine, ivec2(i1, 1), 0), f);
  vec4 n = mix(texelFetch(uSpine, ivec2(i0, 2), 0), texelFetch(uSpine, ivec2(i1, 2), 0), f);
  C = a.xyz; r = a.w; T = normalize(t.xyz); N = normalize(n.xyz - T * dot(n.xyz, T));
}
`;

// iA = (s, θ, size, seed)   iB = (yaw jitter, tilt jitter, length jitter, plates in this ring)
export const SCALE_VS = HEAD + SPINE + /* glsl */ `
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNrm;
layout(location = 2) in vec2 aUv;
layout(location = 3) in float aSway;
layout(location = 4) in vec4 iA;
layout(location = 5) in vec4 iB;
uniform float uRowLen;
uniform float uFlareS;
uniform float uFlareA;
out vec3 vP; out vec3 vN; out vec3 vX; out vec3 vZ; out vec3 vRad;
out vec2 vUv; out float vCls; out float vSeed; out float vS; out float vH;
void main() {
  vec3 C, T, N; float r;
  spineAt(iA.x, C, r, T, N);
  vec3 B = cross(T, N);
  vec3 d = N * cos(iA.y) + B * sin(iA.y);
  vec3 zt = -T;
  float w = 6.2832 * r / iB.w * 1.32 * iA.z;
  float L = uRowLen * 2.35 * iB.z * mix(1.0, 0.8, iA.x);
  float H = min(w, L) * 0.95;
  float flare = uFlareA * exp(-pow((iA.x - uFlareS) / 0.09, 2.0)) * 0.75;
  float breathe = 0.035 * sin(uTime * 1.7 - iA.x * 22.0);
  float lift = 0.3 + iB.y + flare + breathe;
  vec3 y1 = d * cos(lift) - zt * sin(lift);
  vec3 z1 = zt * cos(lift) + d * sin(lift);
  vec3 x1 = cross(y1, z1);
  float cy = cos(iB.x), sy = sin(iB.x);
  vec3 x2 = x1 * cy - z1 * sy, z2 = z1 * cy + x1 * sy;
  vec3 base = C + d * (r * 0.9 + flare * r * 0.12);
  vec3 P = base + x2 * (aPos.x * w) + y1 * (aPos.y * H) + z2 * (aPos.z * L);
  vP = P;
  vN = normalize(x2 * (aNrm.x / w) + y1 * (aNrm.y / H) + z2 * (aNrm.z / L));
  vX = x2; vZ = z2; vRad = d;
  vUv = aUv; vCls = aSway; vSeed = iA.w; vS = iA.x; vH = aPos.y;
  gl_Position = uVP * vec4(P, 1.0);
}`;

export const CORE_VS = HEAD + SPINE + /* glsl */ `
layout(location = 0) in vec3 aPos;
out vec3 vP; out vec3 vN; out vec2 vSt;
void main() {
  vec3 C, T, N; float r;
  spineAt(aPos.x, C, r, T, N);
  vec3 B = cross(T, N);
  float th = aPos.y * 6.2832;
  vec3 d = N * cos(th) + B * sin(th);
  float rib = 1.0 - 0.06 * pow(abs(sin(aPos.x * 230.0)), 6.0);
  vec3 P = C + d * r * 0.86 * rib;
  vP = P; vN = d; vSt = aPos.xy;
  gl_Position = uVP * vec4(P, 1.0);
}`;

export const HEAD_VS = HEAD + /* glsl */ `
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNrm;
layout(location = 2) in vec2 aUv;
layout(location = 3) in float aSway;
uniform mat4 uBones[21];
out vec3 vP; out vec3 vN; out vec3 vO; out vec2 vUv;
void main() {
  mat4 Bm = uBones[int(aSway + 0.5)];
  vec4 P = Bm * vec4(aPos, 1.0);
  vP = P.xyz; vN = normalize(mat3(Bm) * aNrm); vO = aPos; vUv = aUv;
  gl_Position = uVP * P;
}`;

export const DEPTH_FS = `#version 300 es
precision mediump float; out vec4 o; void main() { o = vec4(1.0); }`;

// ------------------------------------------------------------------------------------------------------------
export const SCALE_FS = HEAD + NOISE + SKY + LIGHT + /* glsl */ `
in vec3 vP; in vec3 vN; in vec3 vX; in vec3 vZ; in vec3 vRad;
in vec2 vUv; in float vCls; in float vSeed; in float vS; in float vH;
uniform float uFlareA;
out vec4 o;
void main() {
  vec3 N = normalize(vN);
  if (!gl_FrontFacing) N = -N;
  int cls = int(vCls + 0.5);
  vec2 uv = vUv + vec2(vSeed * 37.0, vSeed * 91.0);
  // --- surface breakup: hammered pitting + long scratches along the plate ---
  float e = 0.012;
  float n0 = fbm2(uv * 9.0), nx = fbm2((uv + vec2(e, 0.0)) * 9.0), nz = fbm2((uv + vec2(0.0, e)) * 9.0);
  float scr = vn2(vec2(uv.x * 70.0, uv.y * 3.0)); scr = smoothstep(0.82, 0.97, scr);
  vec3 Nb = normalize(N - (vX * (nx - n0) + vZ * (nz - n0)) / e * 0.012);
  // --- chips: bare steel showing through dark coating, mostly near the edges and tip ---
  float edge = 1.0 - smoothstep(0.0, 0.16, min(min(0.6 - abs(vUv.x), vUv.y + 0.5), 0.86 - vUv.y - abs(vUv.x) * 0.65));
  float chipN = fbm2(uv * 5.0 + 3.1);
  float chipK = chipN + edge * 0.2 + float(cls == 1) * 0.16;
  float chip = smoothstep(0.72, 0.75, chipK);
  float chipRim = smoothstep(0.66, 0.72, chipK) - chip;
  // per-plate tint: gunmetal, some blued, some rust-brown oxidised
  float t = fract(vSeed * 7.31);
  vec3 coat = vec3(0.045, 0.047, 0.052);
  coat = mix(coat, vec3(0.06, 0.045, 0.035), smoothstep(0.7, 1.0, t));
  coat = mix(coat, vec3(0.035, 0.045, 0.06), smoothstep(0.3, 0.0, t));
  coat *= 0.75 + 0.5 * n0;
  vec3 bare = vec3(0.36, 0.35, 0.34) * (0.8 + 0.3 * n0);
  vec3 alb = mix(coat, bare, chip);
  alb = mix(alb, vec3(0.012), chipRim * 0.8);
  alb = mix(alb, bare * 0.6, scr * 0.2 * (1.0 - chip));
  float rough = mix(0.5 + 0.2 * n0, 0.22 + 0.1 * n0, chip);
  rough = mix(rough, 0.3, scr * 0.5);
  float metal = mix(0.75, 1.0, chip);
  // rivets at the root
  vec2 rv = vec2(abs(vUv.x) - 0.32, vUv.y + 0.32);
  float riv = 1.0 - smoothstep(0.035, 0.05, length(rv));
  alb = mix(alb, vec3(0.3), riv * float(cls == 0)); rough = mix(rough, 0.35, riv);
  // occlusion: the root is tucked under the previous row; side walls/underside are deep in the gap
  float ao = mix(0.25, 1.0, smoothstep(-0.5, 0.25, vUv.y));
  if (cls >= 2) ao = 0.25;
  float sh = shadowAt(vP, N);
  vec3 col = shade(vP, Nb, alb, rough, metal, ao, sh * mix(0.5, 1.0, smoothstep(-0.5, 0.1, vUv.y)));
  // glow from the core: undersides/side walls lit hot, the tucked root of the top catches a warm rim
  float pulse = 0.85 + 0.15 * sin(uTime * 2.3 - vS * 30.0);
  float g = uGlow * pulse;
  float under = max(-dot(N, normalize(vRad)), 0.0);
  vec3 glowL = GLOWC * g;
  if (cls >= 2) col += glowL * (0.9 * (1.0 - vH * 3.0) + 0.4 * under);
  else col += glowL * 0.5 * (1.0 - smoothstep(-0.5, -0.2, vUv.y)) * (0.25 + 0.75 * metal) * (0.3 + 0.7 * fract(vSeed * 3.7));
  col += glowL * uFlareA * 0.25 * (1.0 - smoothstep(-0.5, 0.2, vUv.y));
  o = vec4(fogApply(col, vP), 1.0);
}`;

export const CORE_FS = HEAD + NOISE + SKY + /* glsl */ `
in vec3 vP; in vec3 vN; in vec2 vSt;
uniform float uGlow;
uniform float uFlareS;
uniform float uFlareA;
out vec4 o;
void main() {
  // molten interior seen through the gaps: flowing heat noise, darker mechanical rib bands
  float flow = fbm2(vec2(vSt.x * 90.0 - uTime * 0.9, vSt.y * 9.0 + uTime * 0.25));
  float band = pow(abs(sin(vSt.x * 230.0)), 6.0);
  float heat = mix(0.35, 1.0, flow) * (1.0 - 0.75 * band);
  vec3 hot = mix(vec3(0.9, 0.12, 0.02), vec3(1.0, 0.5, 0.12), smoothstep(0.45, 0.85, flow));
  float flare = uFlareA * exp(-pow((vSt.x - uFlareS) / 0.12, 2.0));
  float tail = 1.0 - 0.6 * smoothstep(0.75, 1.0, vSt.x);
  vec3 col = hot * heat * (3.4 + 2.5 * flare) * uGlow * tail + vec3(0.02);
  o = vec4(fogApply(col, vP), 1.0);
}`;

export const HEAD_FS = HEAD + NOISE + SKY + LIGHT + /* glsl */ `
in vec3 vP; in vec3 vN; in vec3 vO; in vec2 vUv;
uniform float uEye;
out vec4 o;
void main() {
  vec3 N = normalize(vN);
  if (!gl_FrontFacing) N = -N;
  int m = int(vUv.x + 0.5);
  float n0 = fbm3(vO * 1.6 + vUv.y * 13.0);
  float curv = clamp(length(fwidth(N)) * 2.5, 0.0, 1.0);
  // bump from object-space noise
  vec3 g = vec3(fbm3(vO * 3.0 + vec3(0.05, 0, 0)), fbm3(vO * 3.0 + vec3(0, 0.05, 0)), fbm3(vO * 3.0 + vec3(0, 0, 0.05))) - fbm3(vO * 3.0);
  vec3 Nb = normalize(N - (g - N * dot(g, N)) * 3.0);
  vec3 alb = vec3(0.05); float rough = 0.5, metal = 0.8, ao = 1.0; vec3 emi = vec3(0.0);
  float chip = smoothstep(0.7, 0.73, fbm3(vO * 2.2 + 5.0) + curv * 0.3);
  if (m == 0) {            // armour: coated gunmetal, chipped on the edges
    alb = mix(vec3(0.045, 0.046, 0.05) * (0.75 + 0.5 * n0), vec3(0.36, 0.35, 0.34), chip);
    rough = mix(0.48 + 0.2 * n0, 0.24, chip); metal = mix(0.75, 1.0, chip);
  } else if (m == 1) {     // ribbed rubber hose
    alb = vec3(0.022, 0.02, 0.019) * (0.8 + 0.4 * n0); rough = 0.62; metal = 0.0; Nb = N;
  } else if (m == 2) {     // machined steel
    alb = vec3(0.3, 0.29, 0.28) * (0.7 + 0.4 * n0); rough = 0.34 + 0.15 * n0; metal = 1.0;
  } else if (m == 3) {     // hot vents
    alb = vec3(0.02); rough = 0.6; metal = 0.0; emi = GLOWC * 3.5 * uGlow * (0.8 + 0.2 * sin(uTime * 3.0 + vO.z));
  } else if (m == 4) {     // eye lens: concentric glowing rings
    float r = vUv.y;
    float ringO = smoothstep(0.78, 0.82, r) - smoothstep(0.93, 0.97, r);
    float ringM = smoothstep(0.5, 0.54, r) - smoothstep(0.64, 0.68, r);
    float ringI = 1.0 - smoothstep(0.16, 0.22, r);
    float seg = step(0.25, fract(atan(vO.y, vO.x) * 3.8197 + 0.5));
    float scan = 0.85 + 0.15 * sin(uTime * 4.0 - r * 18.0);
    vec3 ec = mix(vec3(1.0, 0.36, 0.05), vec3(1.0, 0.75, 0.35), ringI);
    emi = ec * (ringO * 6.0 + ringM * 4.5 * mix(0.5, 1.0, seg) + ringI * 8.0 + 0.25) * uEye * scan;
    alb = vec3(0.02); rough = 0.08; metal = 0.0;
  } else if (m == 5) {     // glass
    alb = vec3(0.02); rough = 0.05; metal = 0.0;
  } else if (m == 7) {     // black painted structural frame
    alb = mix(vec3(0.02, 0.02, 0.022) * (0.8 + 0.4 * n0), vec3(0.42), chip * 0.7);
    rough = mix(0.55, 0.3, chip); metal = mix(0.35, 1.0, chip);
  }
  ao = mix(0.45, 1.0, smoothstep(-1.0, 1.0, vO.y * 0.2 + n0));
  float sh = shadowAt(vP, N);
  vec3 col = shade(vP, Nb, alb, rough, metal, ao, sh) + emi;
  // underglow from the eyes/vents on the lower head
  col += GLOWC * uGlow * 0.12 * max(-N.y, 0.0) * metal;
  o = vec4(fogApply(col, vP), 1.0);
}`;

// ------------------------------------------------------------------------------------------------------------
export const FS_TRI = `#version 300 es
layout(location = 0) in vec3 aPos; out vec2 vUv;
void main() { vUv = aPos.xy * 0.5 + 0.5; gl_Position = vec4(aPos.xy, 0.9999, 1.0); }`;

export const SKY_FS = HEAD + NOISE + SKY + /* glsl */ `
in vec2 vUv; uniform mat4 uInvVP; out vec4 o;
float cloudLayer(vec2 p, float cover) {
  vec2 w = vec2(fbm2(p * 0.6 + 3.0), fbm2(p * 0.6 + 9.0));
  float n = fbm2(p + w * 1.4);
  return smoothstep(cover, cover + 0.22, n);
}
void main() {
  vec4 w = uInvVP * vec4(vUv * 2.0 - 1.0, 1.0, 1.0); vec3 d = normalize(w.xyz / w.w - uCam);
  vec3 c = skyCol(d);
  float s = max(dot(d, uSun), 0.0);
  c += vec3(9.0, 5.5, 2.6) * smoothstep(0.9990, 0.9996, s);
  vec2 sunXZ = normalize(uSun.xz);
  if (d.y > 0.0) {
    // high broken cloud deck: dark undersides, molten rims toward the sun
    vec2 p = d.xz / (d.y + 0.08) * 1.4 + vec2(uTime * 0.004, 0.0);
    float cl = cloudLayer(p, 0.42);
    float thick = fbm2(p * 2.0 + 7.0);
    float rim = pow(s, 6.0) * (1.0 - smoothstep(0.3, 0.9, cl * thick * 1.4));
    vec3 cc = mix(vec3(0.07, 0.055, 0.065), vec3(0.24, 0.14, 0.12), thick) + vec3(2.2, 1.0, 0.4) * rim + vec3(0.6, 0.3, 0.15) * pow(s, 2.0) * 0.5;
    c = mix(c, cc, cl * smoothstep(0.0, 0.12, d.y) * 0.95);
  } else {
    // sea of cloud below: bright sunlit tops, dark valleys
    vec2 p = d.xz / (-d.y + 0.04) * 0.9;
    float n = fbm2(p * 0.8 + 4.0), m = fbm2(p * 2.4 + 1.0);
    float tops = smoothstep(0.35, 0.75, n * 0.7 + m * 0.4);
    vec3 cc = mix(vec3(0.09, 0.055, 0.05), vec3(0.95, 0.45, 0.2), tops) * (0.7 + 0.6 * pow(max(dot(normalize(d.xz), sunXZ), 0.0), 3.0));
    c = mix(skyCol(vec3(d.x, 0.01, d.z)), cc, smoothstep(0.0, -0.08, d.y));
  }
  // horizon haze band
  c = mix(c, skyCol(vec3(d.x, 0.02, d.z)) * 1.05, exp(-abs(d.y) * 26.0) * 0.8);
  o = vec4(c, 1.0);
}`;

// ------------------------------------------------------------------------------------------------------------
export const DOWN_FS = `#version 300 es
precision highp float;
in vec2 vUv; uniform sampler2D uTex; uniform vec2 uTexel; uniform float uFirst; out vec4 o;
void main() {
  vec3 c = texture(uTex, vUv).rgb * 4.0;
  c += texture(uTex, vUv + uTexel * vec2(-1, -1)).rgb + texture(uTex, vUv + uTexel * vec2(1, -1)).rgb;
  c += texture(uTex, vUv + uTexel * vec2(-1, 1)).rgb + texture(uTex, vUv + uTexel * vec2(1, 1)).rgb;
  c /= 8.0;
  if (uFirst > 0.5) { float l = max(max(c.r, c.g), c.b); c *= smoothstep(0.9, 2.4, l); }
  o = vec4(min(c, vec3(60.0)), 1.0);
}`;

export const UP_FS = `#version 300 es
precision highp float;
in vec2 vUv; uniform sampler2D uTex; uniform vec2 uTexel; out vec4 o;
void main() {
  vec3 c = vec3(0.0);
  c += texture(uTex, vUv + uTexel * vec2(-2, 0)).rgb + texture(uTex, vUv + uTexel * vec2(2, 0)).rgb;
  c += texture(uTex, vUv + uTexel * vec2(0, -2)).rgb + texture(uTex, vUv + uTexel * vec2(0, 2)).rgb;
  c += (texture(uTex, vUv + uTexel * vec2(-1, -1)).rgb + texture(uTex, vUv + uTexel * vec2(1, -1)).rgb + texture(uTex, vUv + uTexel * vec2(-1, 1)).rgb + texture(uTex, vUv + uTexel * vec2(1, 1)).rgb) * 2.0;
  o = vec4(c / 12.0, 1.0);
}`;

export const COMPOSITE_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uScene; uniform sampler2D uBloom;
uniform float uTime; uniform float uExposure; uniform float uBloomK;
out vec4 o;
vec3 aces(vec3 x) { return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
void main() {
  vec2 q = vUv - 0.5;
  vec3 c = vec3(texture(uScene, vUv + q * 0.0012).r, texture(uScene, vUv).g, texture(uScene, vUv - q * 0.0012).b);
  c += texture(uBloom, vUv).rgb * uBloomK;
  c = aces(c * uExposure);
  c = pow(c, vec3(1.0 / 2.2));
  c = mix(vec3(dot(c, vec3(0.299, 0.587, 0.114))), c, 1.08);
  c *= 1.0 - 0.42 * dot(q, q) * 2.0;
  c += (fract(sin(dot(gl_FragCoord.xy + fract(uTime) * 100.0, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 180.0;
  o = vec4(c, 1.0);
}`;
