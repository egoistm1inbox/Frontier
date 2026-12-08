// GLSL ES 3.0 shaders for the inverted-ocean level. Plain strings so they port straight to desktop GL / C++.
// World: y is up; the seabed is at the bottom, the air is in the middle and the ocean hangs overhead at uCeil.
// Sunlight comes down through the water, so everything below is lit by blue-filtered light, rippling caustics
// projected from the surface and shafts of light (god rays) in the air.

export const COMMON = /* glsl */ `#version 300 es
precision highp float;
precision highp int;
uniform mat4 uVP;
uniform vec3 uCam;
uniform float uTime;
uniform vec3 uSun;        // direction towards the light (through the water)
uniform float uCeil;      // altitude of the water's underside
uniform float uFog;
uniform vec4 uOcc[12];    // shadow casters: xyz centre, w half-length
uniform vec4 uOccD[12];   // xy forward (xz), z width/length, w opacity
uniform int uOccN;
uniform vec4 uEel[4];     // electric discharge lights: xyz, w intensity
uniform int uEelN;
uniform vec4 uArch[14];   // arch centre-line samples: xyz, radius
uniform vec4 uSlab[24];   // nearest rock shelves: x, mid-height, z, radius
uniform int uSlabN;

const float PI = 3.14159265;
float hash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2(1, 0)), u.x), mix(hash12(i + vec2(0, 1)), hash12(i + vec2(1, 1)), u.x), u.y);
}
float vfbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * vnoise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p; a *= 0.5; } return s; }
vec3 toLin(vec3 c) { return pow(c, vec3(2.2)); }

// Animated caustic network (tileable over [0,1]).
float causticLayer(vec2 uv, float t) {
  vec2 p = mod(uv * 6.28318, 6.28318) - 250.0;
  vec2 i = p; float c = 1.0; const float inten = 0.005;
  for (int n = 0; n < 4; n++) {
    float tt = t * (1.0 - (3.5 / float(n + 1)));
    i = p + vec2(cos(tt - i.x) + sin(tt + i.y), sin(tt - i.y) + cos(tt + i.x));
    c += 1.0 / length(vec2(p.x / (sin(i.x + tt) / inten), p.y / (cos(i.y + tt) / inten)));
  }
  c /= 4.0; c = 1.17 - pow(c, 1.4);
  return pow(abs(c), 8.0);
}
// project a point up the light direction onto the water
vec2 ceilUV(vec3 P) { return P.xz + uSun.xz / uSun.y * (uCeil - P.y); }
const mat2 CROT = mat2(0.8, -0.6, 0.6, 0.8);
float causticMono(vec3 P) {
  vec2 q = ceilUV(P) / 24.0; float t = uTime * 0.5;
  return (causticLayer(q, t) + causticLayer(CROT * q * 1.43 + 3.7, t * 1.13 + 2.0)) * 0.55;
}
vec3 causticRGB(vec3 P) {
  vec2 q = ceilUV(P) / 24.0, q2 = CROT * q * 1.43 + 3.7; float t = uTime * 0.5;
  float d = 0.003 + (uCeil - P.y) * 0.00006;     // dispersion widens with distance from the surface
  float g = causticLayer(q, t) + causticLayer(q2, t * 1.13 + 2.0);
  float r = causticLayer(q + d, t) + causticLayer(q2 + d, t * 1.13 + 2.0);
  float b = causticLayer(q - d, t) + causticLayer(q2 - d, t * 1.13 + 2.0);
  float l = (r + g + b) / 3.0;
  return mix(vec3(l), vec3(r, g, b), 0.3) * 0.55;   // only a faint fringe: strong dispersion reads as rainbow arcs
}
// soft elliptical shadows of whales / sharks / rays cast down the light direction
float occShadow(vec3 P) {
  float s = 1.0;
  for (int k = 0; k < 12; k++) {
    if (k >= uOccN) break;
    vec4 o = uOcc[k], d = uOccD[k];
    float dy = o.y - P.y; if (dy <= 0.0) continue;
    vec2 q = P.xz + uSun.xz / uSun.y * dy - o.xz;
    float a = dot(q, d.xy), b = dot(q, vec2(-d.y, d.x));
    float e = length(vec2(a / o.w, b / (o.w * d.z)));
    float soft = 0.25 + dy * 0.012;
    s *= 1.0 - d.w * smoothstep(1.0 + soft, 1.0 - soft, e) / (1.0 + dy * 0.01);
  }
  return s;
}
// shade cast by the arch and the overhanging shelves (capsule / disc occluders along the light direction)
float rockShadow(vec3 P) {
  float s = 1.0;
  for (int i = 0; i < 14; i++) {
    vec3 d = uArch[i].xyz - P; float t = dot(d, uSun);
    if (t > uArch[i].w * 0.4) { float dist = length(d - uSun * t); s *= smoothstep(uArch[i].w * 0.7, uArch[i].w * 1.12, dist); }
  }
  for (int i = 0; i < 24; i++) {
    if (i >= uSlabN) break;
    vec4 b = uSlab[i]; float t = (b.y - P.y) / uSun.y;
    if (t > 0.05) { vec2 q = P.xz + uSun.xz * t - b.xz; s *= smoothstep(b.w * 0.62, b.w * 0.98, length(q)); }
  }
  return s;
}
vec3 eelLight(vec3 P, vec3 N) {
  vec3 c = vec3(0.0);
  for (int k = 0; k < 4; k++) {
    if (k >= uEelN) break;
    vec3 d = uEel[k].xyz - P; float l2 = dot(d, d);
    c += vec3(0.35, 0.8, 1.0) * uEel[k].w * (0.35 + 0.65 * max(dot(N, d * inversesqrt(l2)), 0.0)) / (1.0 + l2 * 0.03);
  }
  return c;
}
const vec3 SUN = vec3(0.55, 0.86, 1.0) * 2.0;
vec3 shade(vec3 P, vec3 N, vec3 V, vec3 albedo, vec3 caus, float trans, float spec) {
  vec3 alb = toLin(albedo);
  float sh = occShadow(P) * rockShadow(P);
  float ndl = max(dot(N, uSun) * 0.8 + 0.2, 0.0);
  vec3 direct = SUN * ndl * sh * (0.22 + caus * 1.7);
  vec3 hemi = mix(vec3(0.035, 0.045, 0.04), vec3(0.07, 0.2, 0.26), N.y * 0.5 + 0.5);
  vec3 c = alb * (direct + hemi + eelLight(P, N));
  c += alb * SUN * trans * sh * (0.25 + 1.4 * pow(max(dot(-V, uSun), 0.0), 3.0)) * (0.5 + caus);
  c += SUN * spec * sh * pow(max(dot(reflect(-uSun, N), V), 0.0), 48.0) * (0.4 + caus);
  return c;
}
vec3 fogColor(vec3 rd) {
  vec3 c = mix(vec3(0.004, 0.025, 0.09), vec3(0.015, 0.12, 0.3), smoothstep(-0.6, 0.0, rd.y));
  c = mix(c, vec3(0.05, 0.32, 0.55), smoothstep(0.0, 0.75, rd.y));
  float away = 1.0 - max(dot(normalize(rd.xz + 1e-4), normalize(uSun.xz)), 0.0);
  c = mix(c, vec3(0.008, 0.06, 0.2), 0.45 * away * smoothstep(0.5, 0.0, abs(rd.y)));    // deep blue away from the sun
  c += vec3(0.3, 0.55, 0.6) * pow(max(dot(rd, uSun), 0.0), 6.0) * 0.6;
  return c;
}
vec3 applyFog(vec3 col, vec3 P) {
  vec3 d = P - uCam; float dist = length(d);
  // water absorbs red first, then green: near things keep their colour, distant reef turns blue
  vec3 f = 1.0 - exp(-dist * uFog * vec3(2.1, 1.05, 0.8));
  f = clamp(f * (1.0 + smoothstep(uCeil - 35.0, uCeil, P.y) * 0.25), 0.0, 1.0);
  return mix(col, fogColor(d / dist), f);
}
`;

// ---------------------------------------------------------------------------------------------- terrain
export const TERRAIN_VS = COMMON + `
in vec3 aPos; in vec3 aNrm; in vec2 aUv;
out vec3 vP; out vec3 vN; out vec2 vM;
void main() { vP = aPos; vN = aNrm; vM = aUv; gl_Position = uVP * vec4(aPos, 1.0); }`;

// fragment-only helpers (screen-space derivatives) shared by rock, coral and terrain shading
const FRAG_LIB = `
vec2 hash22(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.xx + p3.yz) * p3.zy); }
// derivative bump mapping: perturb N by a scalar height field h (any space, screen-space derivatives)
vec3 bumpN(vec3 N, vec3 P, float h, float k) {
  vec3 dpx = dFdx(P), dpy = dFdy(P); float bx = dFdx(h), by = dFdy(h);
  k *= 1.0 - smoothstep(0.12, 0.5, length(dpx) + length(dpy));          // fade the bump out before it can alias
  vec3 r1 = cross(dpy, N), r2 = cross(N, dpx); float det = dot(dpx, r1);
  if (abs(det) < 1e-8) return N;
  return normalize(abs(det) * N - sign(det) * (bx * r1 + by * r2) * k);
}
// ---- procedural rock (seabed cliffs, boulders, shelves, the arch) -------------------------------------
// distance to the nearest Voronoi cell edge -> a fracture network
float cracks(vec2 p) {
  vec2 i = floor(p), f = fract(p); float d1 = 8.0, d2 = 8.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(float(x), float(y)), r = g + hash22(i + g) - f; float d = dot(r, r);
    if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
  }
  return sqrt(d2) - sqrt(d1);
}
vec3 triW(vec3 n) { vec3 w = pow(abs(n), vec3(4.0)); return w / (w.x + w.y + w.z); }
float cellF1(vec2 p) { vec2 i = floor(p), f = fract(p); float d = 8.0; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(float(x), float(y)), r = g + hash22(i + g) - f; d = min(d, dot(r, r)); } return sqrt(d); }
// corallite cups / polyps on coral skeletons (world space, fades out when smaller than a pixel)
float cups(vec3 P, vec3 N, float sc) {
  vec3 w = triW(N);
  float d = cellF1(P.zy * sc) * w.x + cellF1(P.xz * sc) * w.y + cellF1(P.xy * sc) * w.z;
  return smoothstep(0.32, 0.16, d) * (1.0 - smoothstep(0.15, 0.45, length(fwidth(P)) * sc));
}
// x: relief height (for bump), y: cavity (cracks, pits), z: large-scale tone
vec3 rockField(vec3 P, vec3 n) {
  vec3 w = triW(n);
  float fw = length(fwidth(P));
  float fade1 = 1.0 - smoothstep(0.08, 0.35, fw), fade2 = 1.0 - smoothstep(0.02, 0.09, fw);
  vec2 a = P.zy, b = P.xz, c = P.xy;
  float big = vfbm(a * 0.16) * w.x + vfbm(b * 0.16) * w.y + vfbm(c * 0.16) * w.z;
  // domain-warped fractures, only some cell edges actually crack (masked by noise) so it never reads as a grid
  vec2 wa = vec2(vfbm(a * 0.2 + 3.1), vfbm(a * 0.2 - 1.7)) * 2.2, wb = vec2(vfbm(b * 0.2 + 3.1), vfbm(b * 0.2 - 1.7)) * 2.2, wc = vec2(vfbm(c * 0.2 + 3.1), vfbm(c * 0.2 - 1.7)) * 2.2;
  float c1 = cracks((a + wa) * 0.26) * w.x + cracks((b + wb) * 0.26) * w.y + cracks((c + wc) * 0.26) * w.z;
  float c2 = cracks((a + wa) * 1.1 + 7.0) * w.x + cracks((b + wb) * 1.1 + 7.0) * w.y + cracks((c + wc) * 1.1 + 7.0) * w.z;
  float mask1 = smoothstep(0.35, 0.6, big + 0.15), mask2 = smoothstep(0.45, 0.7, vnoise(a * 0.5) * w.x + vnoise(b * 0.5) * w.y + vnoise(c * 0.5) * w.z);
  float grain = vnoise(a * 4.5) * w.x + vnoise(b * 4.5) * w.y + vnoise(c * 4.5) * w.z;
  float pits = smoothstep(0.64, 0.82, vnoise(a * 2.2 + 3.0) * w.x + vnoise(b * 2.2 + 3.0) * w.y + vnoise(c * 2.2 + 3.0) * w.z);
  float crackA = (1.0 - smoothstep(0.0, 0.14, c1)) * mask1, crackB = (1.0 - smoothstep(0.0, 0.06, c2)) * mask2 * fade1;
  float flatK = 1.0 - 0.75 * smoothstep(0.6, 0.92, n.y); crackA *= flatK; crackB *= flatK;   // joints show on faces, not as paving on ledges
  // bedding: smooth weathered ledges (sine, not fract, so the bump has no hard seams)
  float layers = (0.5 + 0.5 * sin(P.y * 2.2 + big * 9.0)) * 0.14 + (0.5 + 0.5 * sin(P.y * 7.0 + big * 6.0)) * 0.025 * fade1;
  // the bump only uses smooth, low-frequency terms; fine detail goes into colour and occlusion
  float mid = vfbm(a * 0.75 + 5.0) * w.x + vfbm(b * 0.75 + 5.0) * w.y + vfbm(c * 0.75 + 5.0) * w.z;   // knobs and scallops
  float h = big * 1.3 + layers + mid * 0.4 * fade1 - crackA * 0.3 - crackB * 0.06 + grain * 0.05 * fade2;
  return vec3(h, clamp(crackA * 0.7 + crackB * 0.45 + pits * 0.3 * fade1, 0.0, 1.0), big);
}
float tnoise(vec3 P, vec3 w, float f) { return vnoise(P.zy * f) * w.x + vnoise(P.xz * f + 1.7) * w.y + vnoise(P.xy * f + 3.1) * w.z; }
float tfbm(vec3 P, vec3 w, float f) { return vfbm(P.zy * f) * w.x + vfbm(P.xz * f + 1.7) * w.y + vfbm(P.xy * f + 3.1) * w.z; }
// ---- living reef framework: fused coral heads carpeted with small colonies, coralline crust, turf, sand pockets
vec2 domUV(vec3 P, vec3 w) { return w.y > max(w.x, w.z) ? P.xz : (w.x > w.z ? P.zy : P.xy); }
vec3 reefPal(float t) {
  return t < 0.2 ? vec3(0.7, 0.6, 0.4) : t < 0.34 ? vec3(0.55, 0.52, 0.3) : t < 0.47 ? vec3(0.76, 0.43, 0.45) : t < 0.58 ? vec3(0.46, 0.34, 0.54)
       : t < 0.7 ? vec3(0.4, 0.46, 0.26) : t < 0.8 ? vec3(0.8, 0.76, 0.62) : t < 0.9 ? vec3(0.58, 0.28, 0.22) : vec3(0.34, 0.48, 0.6);
}
vec3 reefSub(vec3 P, vec3 N, out float h, out float cav) {
  vec3 w = triW(N);
  float fw = length(fwidth(P)), f1 = 1.0 - smoothstep(0.06, 0.3, fw), f2 = 1.0 - smoothstep(0.02, 0.09, fw);
  float l1 = 1.0 - (cellF1(P.zy * 0.6) * w.x + cellF1(P.xz * 0.6) * w.y + cellF1(P.xy * 0.6) * w.z);
  float l2 = 1.0 - (cellF1(P.zy * 2.2 + 3.0) * w.x + cellF1(P.xz * 2.2 + 3.0) * w.y + cellF1(P.xy * 2.2 + 3.0) * w.z);
  h = smoothstep(0.0, 0.8, l1) * 0.9 + smoothstep(0.1, 0.8, l2) * 0.35 * f1;
  cav = 1.0 - smoothstep(0.12, 0.5, l1 * 0.75 + l2 * 0.35 * f1);
  float n = tfbm(P, w, 0.45);
  vec3 c = mix(vec3(0.36, 0.33, 0.27), vec3(0.56, 0.51, 0.42), n) * (0.85 + 0.3 * tnoise(P, w, 3.0));   // dead coral rock
  // encrusting colonies: organic, domain-warped patches of muted colour (real 3D colonies come from the coral meshes)
  vec2 q = domUV(P, w);
  vec2 wq = q * 1.5 + vec2(vfbm(q * 0.8), vfbm(q * 0.8 + 5.2)) * 1.4;
  float cv = vfbm(wq * 1.5 + 3.0);
  vec3 col = reefPal(fract(vfbm(wq * 0.8 - 2.0) * 2.3));
  col = mix(vec3(dot(col, vec3(0.3, 0.55, 0.15))), col, 0.45);
  float colony = smoothstep(0.47, 0.56, cv) * f1;
  float pol = cups(P, N, 30.0);
  c *= 1.0 - 0.3 * (smoothstep(0.4, 0.47, cv) - smoothstep(0.47, 0.54, cv)) * f1;         // shaded margin of each patch
  c = mix(c, col * (0.82 + 0.3 * vnoise(q * 7.0)) * (1.0 - 0.22 * pol), colony * 0.5);
  h += colony * 0.15 + pol * 0.04 * f2;
  // coralline crust (pink) and algal turf (olive) where no colony grows
  float cr = smoothstep(0.6, 0.66, tfbm(P + 9.0, w, 1.4)) * (1.0 - colony) * 0.7;
  c = mix(c, vec3(0.72, 0.46, 0.5) * (0.85 + 0.3 * tnoise(P, w, 12.0)), cr * 0.8);
  float tf = smoothstep(0.5, 0.75, tfbm(P - 4.0, w, 0.9)) * smoothstep(0.3, 0.8, N.y) * (1.0 - colony);
  c = mix(c, vec3(0.34, 0.36, 0.2) * (0.8 + 0.4 * tnoise(P, w, 20.0)), tf * 0.35);
  // sand caught in the crevices of up-facing surfaces
  c = mix(c, vec3(0.74, 0.71, 0.64), smoothstep(0.55, 0.9, cav) * smoothstep(0.5, 0.85, N.y) * 0.8);
  c *= mix(1.0, 0.88 + 0.22 * tnoise(P, w, 30.0), f2);
  return c;
}
vec3 rockAlbedo(vec3 P, vec3 N, vec3 base, vec3 rf) {
  vec3 w = triW(N);
  float wy = P.y + rf.z * 3.0;   // warped bedding, never perfectly horizontal
  float st = vnoise(vec2(wy * 0.9, (P.x + P.z) * 0.03)) * 0.75 + vnoise(vec2(wy * 2.4, P.x * 0.15 - P.z * 0.11)) * 0.25 * (1.0 - smoothstep(0.1, 0.4, length(fwidth(P))));
  vec3 c = base * mix(0.6, 1.18, st) * (0.82 + 0.36 * rf.z);
  c = mix(c, vec3(0.74, 0.58, 0.42), smoothstep(0.64, 0.88, st) * 0.45);             // ochre bands
  c = mix(c, c * 0.45, rf.y);                                                         // dark fractures and pits
  float top = smoothstep(0.45, 0.9, N.y);
  c = mix(c, vec3(0.78, 0.74, 0.64) * (0.9 + 0.2 * vnoise(P.xz * 3.0)), top * smoothstep(0.3, 0.62, rf.z) * 0.75);   // sediment on ledges
  float fw = length(fwidth(P)), fine = 1.0 - smoothstep(0.03, 0.15, fw);
  // mineral grain and speckle: what makes stone read as stone up close
  float g1 = tnoise(P, w, 9.0), g2 = tnoise(P, w, 23.0);
  c *= mix(1.0, 0.86 + 0.24 * g1, fine) * mix(1.0, 0.9 + 0.18 * g2, fine * fine);
  c = mix(c, vec3(0.85, 0.82, 0.78), smoothstep(0.82, 0.9, g2) * fine * 0.35);
  // coralline crust: small encrusting patches with crisp, lumpy edges
  float cm = tfbm(P + 4.0, w, 1.1) + 0.15 * tnoise(P, w, 8.0);
  float crust = smoothstep(0.66, 0.7, cm) * (1.0 - rf.y);
  vec3 cc = mix(vec3(0.7, 0.42, 0.48), vec3(0.42, 0.46, 0.3), step(0.6, vnoise(P.xz * 0.06 + P.y * 0.05)));
  c = mix(c, cc * (0.8 + 0.35 * tnoise(P, w, 14.0)), crust * 0.75);
  float turf = smoothstep(0.55, 0.8, vfbm(P.xz * 0.9 - 2.0)) * smoothstep(0.15, 0.7, N.y) * (1.0 - rf.y);
  c = mix(c, vec3(0.3, 0.4, 0.18) * (0.8 + 0.4 * vnoise(P.xz * 9.0)), turf * 0.5);   // algal turf
  return c;
}
`;

export const TERRAIN_FS = COMMON + FRAG_LIB + `
in vec3 vP; in vec3 vN; in vec2 vM;   // vM: x rock mask, y reef mask
out vec4 o;
void main() {
  vec3 N = normalize(vN), V = normalize(uCam - vP);
  float dist = length(uCam - vP);
  vec3 Ng = normalize(cross(dFdx(vP), dFdy(vP))); if (Ng.y < 0.0) Ng = -Ng;
  float slope = max(1.0 - N.y, (1.0 - Ng.y) * 0.9);         // facet normal stops sand creeping up the risers
  float rock = clamp(smoothstep(0.22, 0.5, slope) + vM.x * smoothstep(0.08, 0.3, slope + vfbm(vP.xz * 0.05) * 0.25), 0.0, 1.0);
  // bump: sand ripples + rock grain (derivative bump mapping)
  vec2 dir = normalize(vec2(1.0, 0.35));
  float rip = sin(dot(vP.xz, dir) * 1.7 + vfbm(vP.xz * 0.07) * 7.0) * (1.0 - rock) * 0.35;
  vec2 tp = mix(vP.xz, vec2(vP.x + vP.z, vP.y * 1.3), smoothstep(0.25, 0.6, slope));
  vec3 rf = rockField(vP, N);
  float near = smoothstep(160.0, 20.0, dist);
  float reefK = smoothstep(0.03, 0.22, vM.y) * (1.0 - rock * 0.6), rh, rcav;
  vec3 reefC = reefSub(vP, N, rh, rcav);
  float b = (rip * 0.6 * (1.0 - smoothstep(0.1, 0.5, rock)) * (1.0 - reefK) + rf.x * rock * 1.1 + rh * reefK * 0.9) * near;   // ripples only on sand
  N = bumpN(N, vP, b, 0.8);
  // materials
  float n1 = vfbm(vP.xz * 0.035), n2 = vnoise(tp * 0.4);
  vec3 sand = mix(vec3(0.64, 0.62, 0.57), vec3(0.78, 0.75, 0.69), n1) * (0.9 + 0.12 * n2);
  sand = mix(sand, vec3(0.72, 0.66, 0.56), smoothstep(0.6, 0.85, vnoise(vP.xz * 0.08)) * 0.45);   // sediment
  vec3 stone = rockAlbedo(vP, N, vec3(0.5, 0.46, 0.4), rf);
  vec3 alb = mix(sand, stone, rock);
  alb = mix(alb, reefC, reefK);
  // sand drifts into the foot of the cliffs
  alb = mix(alb, sand, smoothstep(0.55, 0.85, N.y) * rock * smoothstep(0.45, 0.7, vfbm(vP.xz * 0.3)) * 0.6);
  alb = mix(alb, vec3(0.2, 0.24, 0.34), smoothstep(-2.0, -22.0, vP.y) * 0.7);   // trench silt
  float ao = mix(0.55, 1.0, smoothstep(-20.0, 2.0, vP.y)) * (1.0 - rock * (0.12 + 0.45 * rf.y)) * mix(1.0, 0.3 + 0.7 * (1.0 - rcav), reefK);
  vec3 caus = causticRGB(vP) * smoothstep(0.1, 0.85, N.y);
  vec3 c = shade(vP, N, V, alb, caus, 0.0, (1.0 - rock) * 0.05) * ao;
  o = vec4(applyFog(c, vP), 1.0);
}`;

// ---------------------------------------------------------------------------------------------- the water overhead
export const CEIL_VS = COMMON + `
in vec3 aPos;
uniform vec2 uOrigin;
out vec3 vP;
float wave(vec2 p) {
  return sin(dot(p, vec2(0.021, 0.013)) + uTime * 0.6) * 1.4 + sin(dot(p, vec2(-0.017, 0.031)) + uTime * 0.85) * 0.9
       + sin(dot(p, vec2(0.05, -0.04)) + uTime * 1.3) * 0.35;
}
void main() {
  vec3 p = aPos; p.xz += uOrigin;
  p.y = uCeil + wave(p.xz);
  vP = p; gl_Position = uVP * vec4(p, 1.0);
}`;

export const CEIL_FS = COMMON + `
in vec3 vP;
out vec4 o;
vec2 gradW(vec2 p) {
  vec2 g = vec2(0.0);
  g += vec2(0.021, 0.013) * cos(dot(p, vec2(0.021, 0.013)) + uTime * 0.6) * 1.4;
  g += vec2(-0.017, 0.031) * cos(dot(p, vec2(-0.017, 0.031)) + uTime * 0.85) * 0.9;
  g += vec2(0.05, -0.04) * cos(dot(p, vec2(0.05, -0.04)) + uTime * 1.3) * 0.35;
  // capillary detail
  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    vec2 k = vec2(cos(fi * 2.4 + 0.5), sin(fi * 2.4 + 0.5)) * (0.16 + fi * 0.11);
    g += k * cos(dot(p, k) + uTime * (1.6 + fi * 0.5)) * (0.22 / (1.0 + fi));
  }
  return g;
}
void main() {
  vec3 I = normalize(vP - uCam);            // looking up into the water
  float dist = length(vP - uCam);
  vec2 g = gradW(vP.xz) * smoothstep(900.0, 120.0, dist);
  vec3 n = normalize(vec3(-g.x, 1.0, -g.y));  // surface normal (up); we see its underside
  vec3 nd = -n;
  vec3 R = refract(I, nd, 1.0 / 1.333);
  if (dot(R, R) < 0.01) R = reflect(I, nd);
  // light in the water column above: brightest towards the sun, a deep blue elsewhere
  float sd = max(dot(R, uSun), 0.0);
  vec3 water = mix(vec3(0.02, 0.12, 0.17), vec3(0.06, 0.34, 0.42), smoothstep(0.0, 1.0, R.y));
  water += vec3(0.4, 0.75, 0.8) * pow(sd, 5.0) * 1.2 + vec3(1.0, 0.97, 0.9) * pow(sd, 90.0) * 6.0;
  // bright light network on the underside (focused sunlight in the ripples)
  float net = causticLayer(vP.xz / 34.0 + g * 0.6, uTime * 0.45) + causticLayer(CROT * vP.xz / 21.0 + 1.7, uTime * 0.6);
  water += vec3(0.35, 0.75, 0.85) * net * 0.35 * smoothstep(700.0, 60.0, dist);
  // seen at a grazing angle the underside mirrors the seabed (Fresnel)
  float c = clamp(dot(-I, nd), 0.0, 1.0);
  float F = 0.02 + 0.98 * pow(1.0 - c, 5.0);
  vec3 refl = mix(vec3(0.03, 0.06, 0.06), vec3(0.08, 0.13, 0.12), smoothstep(-1.0, 0.0, reflect(I, nd).y));
  vec3 col = mix(water, refl, F);
  // sparkle where the surface tilts the sun at us
  col += vec3(1.0, 0.95, 0.85) * pow(max(dot(refract(I, nd, 1.0 / 1.333), uSun), 0.0), 400.0) * 8.0;
  o = vec4(applyFog(col, vP), 1.0);
}`;

// ---------------------------------------------------------------------------------------------- flora / rocks
export const FLORA_VS = COMMON + `
in vec3 aPos; in vec3 aNrm; in vec2 aUv; in float aSway;
in vec4 iA; in vec4 iB; in vec4 iC;       // iA: pos + yaw · iB: scale xz, scale y, phase, tilt · iC: colour + variant
uniform float uSwayAmp; uniform float uSwayFreq;
out vec3 vP; out vec3 vN; out vec2 vUv; out vec3 vCol; out vec3 vL; out float vVar; out float vS;
void main() {
  vec3 p = aPos * vec3(iB.x, iB.y, iB.x);
  float ph = iB.z, s = pow(aSway, 1.5);
  vec2 cur = vec2(0.82, 0.47);
  float w = sin(uTime * uSwayFreq + ph + aPos.y * 2.6) + 0.45 * sin(uTime * uSwayFreq * 2.3 + ph * 1.7 + aPos.y * 6.0);
  vec3 off = vec3(cur.x, 0.0, cur.y) * (0.5 + 0.5 * w) + vec3(-cur.y, 0.0, cur.x) * 0.4 * sin(uTime * uSwayFreq * 0.7 + ph + aPos.y * 3.0);
  off *= uSwayAmp * s * iB.y;
  float c = cos(iA.w), sn = sin(iA.w);
  mat2 R = mat2(c, sn, -sn, c);
  p.xz = R * p.xz;
  vec3 n = aNrm / vec3(iB.x, iB.y, iB.x); n.xz = R * n.xz;
  // optional lean (iB.w) towards +x after yaw
  float tl = iB.w; p = vec3(p.x * cos(tl) + p.y * sin(tl), -p.x * sin(tl) + p.y * cos(tl), p.z);
  n = vec3(n.x * cos(tl) + n.y * sin(tl), -n.x * sin(tl) + n.y * cos(tl), n.z);
  vec3 wp = iA.xyz + p + off;
  wp.y -= length(off) * length(off) / (2.0 * max(p.y, 0.05) + 0.5) * step(0.001, aSway);
  vP = wp; vN = normalize(n); vUv = aUv; vCol = iC.rgb; vL = aPos; vVar = iC.w; vS = iB.x;
  gl_Position = uVP * vec4(wp, 1.0);
}`;

export const FLORA_FS = COMMON + FRAG_LIB + `
in vec3 vP; in vec3 vN; in vec2 vUv; in vec3 vCol; in vec3 vL; in float vVar; in float vS;
uniform int uKind;
out vec4 o;
// 0 rock · 1 kelp · 2 seagrass · 3 brain coral · 4 branching coral · 5 sea fan · 6 tube sponge · 7 anemone
// 8 table coral · 9 starfish · 10 urchin · 11 finger coral · 12 lobed boulder coral · 13 rock shelf · 14 reef framework head
void main() {
  vec3 N = normalize(vN), V = normalize(uCam - vP);
  bool thin = uKind == 1 || uKind == 2 || uKind == 5 || uKind == 7;
  if (thin && dot(N, V) < 0.0) N = -N;
  vec3 alb = vCol; float trans = 0.0, spec = 0.0, causK = 1.0, ao = 1.0; vec3 emis = vec3(0.0);
  if (uKind == 0) {           // fractured boulder: cracks, pits, crusts, turf
    vec3 rf = rockField(vP + vVar * 31.0, N);
    N = bumpN(N, vP, rf.x, 0.7);
    alb = rockAlbedo(vP, N, vCol, rf);
    ao = 1.0 - rf.y * 0.5;
  } else if (uKind == 1) {    // kelp: golden-olive fronds, translucent, with a midrib
    float ax = abs(vUv.x - 0.5) * 2.0;
    // blistered (bullate) blade surface, darker toward the base, pale translucent margins
    float bl = vnoise(vec2(vUv.x * 7.0, vL.y * 650.0) + vVar * 9.0);
    float bf = 1.0 - smoothstep(0.1, 0.5, length(fwidth(vec2(vUv.x * 7.0, vL.y * 650.0))));
    N = bumpN(N, vP, bl * bf, 0.06);
    alb = vCol * (0.78 + 0.32 * bl * bf + 0.12 * vnoise(vec2(vUv.x * 2.0, vL.y * 120.0)));
    alb = mix(alb, vCol * 1.35 + vec3(0.04, 0.04, 0.0), smoothstep(0.7, 1.0, ax) * 0.55);
    alb *= 1.0 - 0.25 * smoothstep(0.25, 0.0, ax) * step(0.5, vVar + 0.5);
    trans = 0.95; spec = 0.12;
  } else if (uKind == 2) {    // seagrass: green, sun-bleached tips
    float across = abs(vUv.x - 0.5) * 2.0;
    alb = mix(vCol * 0.5, vCol * 1.05, smoothstep(0.0, 0.5, vUv.y));
    alb *= (0.9 + 0.14 * smoothstep(0.3, 0.0, across)) * (0.94 + 0.06 * sin(across * 20.0));      // midrib and veins
    alb = mix(alb, vec3(0.56, 0.5, 0.3), smoothstep(0.75, 1.0, vUv.y) * 0.55);                    // weathered tips
    alb = mix(alb, vec3(0.86, 0.86, 0.8), smoothstep(0.72, 0.86, vnoise(vec2(vUv.x * 3.0, vUv.y * 70.0) + vP.xz * 7.0)) * vUv.y * 0.4);   // epiphyte specks
    trans = 0.75; spec = 0.12;
  } else if (uKind == 3) {    // brain coral: meandering grooves
    vec3 q = normalize(vL) * 4.0 + vVar * 3.0;
    float m = abs(sin((vfbm(q.xz + q.y * 0.7) * 2.0 + vfbm(q.zy * 1.3)) * 14.0));
    float mf = 1.0 - smoothstep(0.3, 1.2, fwidth(m) * 2.0);
    alb = mix(vCol * 0.42, vCol * 1.08, mix(0.6, smoothstep(0.15, 0.7, m), mf));
    N = bumpN(N, vP, m * mf, 0.02 * vS);
    ao = 0.5 + 0.5 * smoothstep(-0.3, 0.5, vL.y); spec = 0.05;
  } else if (uKind == 4) {    // branching corals. variant < 0.5: salmon porous branches · else: tan staghorn with lilac growing tips
    bool salmon = vVar < 0.5;
    float tip = smoothstep(0.95, 1.0, vUv.y);
    float cu = cups(vP, N, salmon ? 30.0 : 55.0);
    alb = mix(vCol * 0.55, vCol, smoothstep(0.0, 0.75, vUv.y));
    alb = mix(alb, salmon ? vCol * 1.12 : vec3(0.8, 0.74, 0.88), tip * 0.85);
    alb *= 1.0 - (salmon ? 0.25 : 0.18) * cu;
    N = bumpN(N, vP, salmon ? cu : -cu, 0.01);
    ao = 0.4 + 0.6 * smoothstep(0.0, 0.85, vUv.y);
    trans = 0.18; spec = 0.05;
  } else if (uKind == 5) {    // gorgonian sea fan: fine twigs, fuzzy with polyps, paler toward the tips
    float fz = vnoise(vL.xy * 300.0 + vVar * 7.0);
    alb = vCol * (0.75 + 0.3 * fz) * mix(0.7, 1.1, vUv.y);
    ao = 0.6 + 0.4 * vUv.y; trans = 0.55; spec = 0.03;
  } else if (uKind == 6) {    // tube sponge: porous, darker inside
    // fine, regular pores (cells), soft ridged surface, lighter rim at the lip
    vec2 pq = vUv * vec2(70.0, 90.0);
    float pd = cellF1(pq), pores = smoothstep(0.3, 0.12, pd) * (1.0 - smoothstep(0.2, 0.6, length(fwidth(pq))));
    float ridge = vnoise(vUv * vec2(12.0, 40.0));
    alb = vCol * (0.85 + 0.25 * ridge) * (1.0 - 0.3 * pores);
    alb = mix(alb, vCol * 1.25 + 0.05, smoothstep(0.88, 1.0, vUv.y) * 0.5);
    N = bumpN(N, vP, -pores * 0.6 + ridge * 0.4, 0.015);
    ao = 1.0 - 0.25 * pores;
    if (vUv.x > 1.5) { alb = vCol * 0.25; causK = 0.0; }
  } else if (uKind == 7) {    // anemone: glowing tentacle tips
    alb = mix(vCol * 0.7, vec3(0.95, 0.9, 0.8), smoothstep(0.7, 1.0, vUv.y) * 0.6);
    emis = vCol * smoothstep(0.85, 1.0, vUv.y) * 0.06; trans = 0.5;
  } else if (uKind == 8) {    // plate / table coral: corallite-pored top with radial growth lines, a bright growing rim, dark underside
    bool top = vUv.y > 0.75, lip = abs(vUv.y - 0.5) < 0.1;
    float ang = atan(vL.z, vL.x), rr = length(vL.xz);
    float streak = vnoise(vec2(ang * 38.0, rr * 5.0) + vVar * 11.0);
    float cu = cups(vP, N, 40.0);
    float rim = top ? smoothstep(0.9, 0.99, vUv.x) : lip ? 1.0 : 0.0;
    alb = top ? vCol * (0.8 + 0.26 * streak) * (1.0 - 0.16 * cu) : vCol * 0.42;
    alb = mix(alb, vec3(0.93, 0.95, 0.93), rim * 0.9);
    emis = vec3(0.55, 0.72, 0.85) * rim * 0.22;
    if (top) N = bumpN(N, vP, -cu + streak * 0.5, 0.008);
    ao = top ? 0.75 + 0.25 * smoothstep(0.0, 0.5, vUv.x) : lip ? 1.0 : 0.45;
    trans = 0.15; spec = 0.05;
  } else if (uKind == 9) {    // starfish: knobbly
    float k = smoothstep(0.55, 0.8, vnoise(vL.xz * 22.0 + vVar * 5.0));
    alb = mix(vCol, vCol * 1.25 + 0.05, k);
  } else if (uKind == 10) {   // urchin
    alb = mix(vCol * 0.5, vCol, vUv.y); spec = 0.2;
  } else if (uKind == 11) {   // finger coral: darker between branches, pale knobbly tips
    alb = mix(vCol * 0.5, mix(vCol, vec3(0.95, 0.9, 0.78), 0.18), smoothstep(0.0, 1.0, vUv.y));
    float cu = cups(vP, N, 48.0);
    alb *= 1.0 - 0.2 * cu;
    N = bumpN(N, vP, -cu, 0.008);
    ao = 0.28 + 0.72 * smoothstep(0.05, 1.0, vUv.y);           // deep shade between the crowded fingers
    spec = 0.05; trans = 0.15;
  } else if (uKind == 12) {   // lobed boulder coral (Porites): tight corallite pores, paler crowns, dark creases between lobes
    float cu = cups(vP, N, 38.0);
    float tone = vnoise(vP.xz * 1.7 + vP.y + vVar * 9.0);
    alb = vCol * (0.8 + 0.25 * tone) * (0.85 + 0.25 * vUv.y) * (1.0 - 0.18 * cu);
    N = bumpN(N, vP, -cu, 0.008);
    ao = 0.3 + 0.7 * vUv.x; spec = 0.05; trans = 0.08;
  } else if (uKind == 14) {   // reef framework head: the living substrate, with crevice occlusion baked into the mesh
    float rh, rcav; alb = reefSub(vP + vVar * 17.0, N, rh, rcav);
    N = bumpN(N, vP, rh, 0.45);
    ao = (0.28 + 0.72 * vUv.x) * (1.0 - 0.45 * rcav);
  } else if (uKind == 13) {   // rock shelves and the arch: the same fractured, layered rock, with dark undersides
    vec3 rf = rockField(vP, N);
    N = bumpN(N, vP, rf.x, 0.8);
    alb = rockAlbedo(vP, N, vCol * 0.9, rf);
    alb *= mix(0.5, 1.0, smoothstep(-0.9, 0.2, N.y));
    ao = 1.0 - rf.y * 0.5;
  }
  float caus = causticMono(vP) * (uKind == 0 || uKind == 13 || uKind == 14 ? smoothstep(0.15, 0.9, N.y) : smoothstep(-0.3, 0.8, N.y)) * causK;   // no streaks on rock walls
  vec3 c = shade(vP, N, V, alb, vec3(caus), trans, spec) * ao + toLin(emis);
  o = vec4(applyFog(c, vP), 1.0);
}`;

// ---------------------------------------------------------------------------------------------- fish, sharks, whales, rays
export const FAUNA_VS = COMMON + `
in vec3 aPos; in vec3 aNrm; in vec2 aUv; in float aSway;
in vec4 iA; in vec4 iB; in vec4 iC;      // iA: pos + scale · iB: forward + phase · iC: species, beat freq, amplitude, bank
uniform int uBend;                       // 0 side-to-side (fish, sharks) · 1 up-and-down (whales) · 2 wing flap (rays)
out vec3 vP; out vec3 vN; out vec2 vUv; out vec3 vL; out float vSp; out float vR;
void main() {
  vec3 p = aPos; vec3 n = aNrm;
  int spc = int(iC.x + 0.5);
  float bh = spc == 2 ? 0.66 : spc == 3 ? 0.84 : spc == 4 ? 1.3 : 1.0;      // body depth per species (reef mesh is a deep disc)
  p.y *= bh; n.y /= bh;
  if ((spc == 2 || spc == 3) && p.z > 0.29) { p.z = 0.29 + (p.z - 0.29) * (spc == 2 ? 0.3 : 0.45); n.z *= 2.5; n = normalize(n); }   // blunt, rounded heads
  float t = aUv.x, ph = iB.w + uTime * iC.y, amp = iC.z;
  // fin membranes ripple a little toward their free edge
  if (aUv.y > 1.5 && spc < 6) { float v = aUv.y - 2.0; p += aNrm * sin(uTime * 7.0 + aSway * 7.0 + iB.w) * 0.012 * v * v; }
  if (uBend == 0) {
    float k = (1.0 - t); float w = sin(ph - t * 6.5) * amp * k * k;
    p.x += w - sin(ph) * amp * 0.08;
    n.x -= cos(ph - t * 6.5) * amp * k * k * 6.5 * 0.6;
  } else if (uBend == 1) {
    float k = (1.0 - t); float w = sin(ph - t * 4.0) * amp * k * k;
    p.y += w; n.y -= cos(ph - t * 4.0) * amp * k * k * 4.0 * 0.5;
  } else {
    float ax = abs(p.x); p.y += sin(ph - ax * 1.6) * amp * pow(ax, 1.3);
    p.y += sin(ph * 0.5 - t * 3.0) * 0.02;
  }
  vec3 f = normalize(iB.xyz);
  vec3 r = normalize(cross(vec3(0.0, 1.0, 0.0), f));
  vec3 u = cross(f, r);
  // bank into turns
  float bk = iC.w; vec3 r2 = r * cos(bk) + u * sin(bk); vec3 u2 = u * cos(bk) - r * sin(bk);
  vec3 wp = iA.xyz + (r2 * p.x + u2 * p.y + f * p.z) * iA.w;
  vN = normalize(r2 * n.x + u2 * n.y + f * n.z);
  vP = wp; vUv = aUv; vL = aPos; vSp = iC.x; vR = aSway;
  gl_Position = uVP * vec4(wp, 1.0);
}`;

export const FAUNA_FS = COMMON + `
in vec3 vP; in vec3 vN; in vec2 vUv; in vec3 vL; in float vSp; in float vR;
out vec4 o;
float aaLine(float d, float w) { float f = fwidth(d) + 1e-5; return 1.0 - smoothstep(w - f, w + f, abs(d)); }
// overlapping scale rows in body (z, y) space; returns edge darkness, fades out below pixel size
float scales(vec2 q) {
  q.x += 0.5 * mod(floor(q.y), 2.0);
  vec2 f = fract(q) - vec2(0.5);
  float d = length(vec2(f.x + 0.42, f.y * 0.9));
  float fade = 1.0 - smoothstep(0.25, 0.7, length(fwidth(q)));
  return smoothstep(0.42, 0.52, d) * (1.0 - smoothstep(0.52, 0.62, d)) * fade;
}
void main() {
  vec3 N = normalize(vN), V = normalize(uCam - vP);
  bool fin = vUv.y > 1.5;
  if (fin && dot(N, V) < 0.0) N = -N;
  int sp = int(vSp + 0.5);
  float t = vUv.x, y = vL.y, z = vL.z, fv = vUv.y - 2.0;
  // fin rays: thin darker struts along the membrane, edge thins out and lets light through
  float rays = fin ? aaLine(fract(vR * 14.0) - 0.5, 0.12) * (1.0 - smoothstep(0.25, 0.7, fwidth(vR * 14.0))) : 0.0;
  vec3 alb; float spec = 0.15, trans = fin ? 0.45 + 0.35 * fv : 0.0;
  bool reef = sp >= 1 && sp <= 3;
  float eyeZ = sp == 6 ? 0.33 : sp == 5 ? 0.36 : reef ? 0.27 : 0.385, eyeY = sp == 6 ? -0.01 : reef ? 0.045 : 0.018, eyeR = sp == 5 ? 0.012 : reef ? 0.03 : 0.024;
  float sc = fin ? 0.0 : scales(vec2(z * (reef ? 70.0 : 85.0), y * (reef ? 70.0 : 85.0)));
  float gill = fin ? 0.0 : aaLine(length(vec2((z - eyeZ + 0.03) * 1.0, (y - eyeY) * 0.75)) - (reef ? 0.085 : 0.07), 0.004) * step(z, eyeZ);
  if (sp == 0) {          // sardine: iridescent blue-green back, mirror-silver flanks, a row of dark spots
    float back = smoothstep(-0.005, 0.045, y + 0.01 * sin(z * 20.0));
    float ndv = max(dot(N, V), 0.0);
    vec3 irid = 0.5 + 0.5 * cos(6.2832 * (ndv * 0.8 + z * 0.6 + vec3(0.0, 0.33, 0.67)));
    alb = mix(vec3(0.8, 0.84, 0.88) + irid * 0.12, vec3(0.06, 0.2, 0.3) + irid * vec3(0.0, 0.06, 0.1), back);
    alb *= 1.0 - 0.7 * smoothstep(0.009, 0.005, length(vec2(fract(z * 11.0) - 0.5, (y - 0.035) * 11.0)) * 0.1) * step(-0.05, z) * step(z, 0.3);
    alb *= 1.0 - 0.18 * sc;
    if (fin) alb = mix(vec3(0.6, 0.66, 0.7), vec3(0.85, 0.88, 0.9), fv) * (1.0 - 0.25 * rays);
    spec = 0.95;
  } else if (sp == 1) {   // butterflyfish: lemon yellow, fine diagonal pin-stripes, black eye band, white face, eyespot on the rear dorsal
    alb = vec3(1.0, 0.82, 0.08);
    float d1 = fract((z * 0.9 - y * 1.1) * 26.0), d2 = fract((z * 0.9 + y * 1.1) * 26.0);
    float stripes = (aaLine(d1 - 0.5, 0.07) * step(y, 0.02) + aaLine(d2 - 0.5, 0.07) * step(0.02, y)) * (1.0 - smoothstep(0.3, 0.8, fwidth(z * 26.0)));
    alb = mix(alb, vec3(0.55, 0.35, 0.05), stripes * 0.6 * step(-0.38, z) * step(z, 0.18));
    alb = mix(alb, vec3(0.98, 0.97, 0.92), smoothstep(0.17, 0.22, z) * smoothstep(-0.02, 0.06, y) * (1.0 - step(0.33, z)));   // white forehead
    alb = mix(alb, vec3(0.02), aaLine(z - eyeZ - 0.004 * y, 0.02) * step(-0.17, y));                                          // black eye band
    alb = mix(alb, vec3(0.92, 0.9, 0.8), smoothstep(0.3, 0.35, z) * 0.55);                                                    // pale snout
    alb *= 1.0 - 0.15 * sc;
    if (fin) {
      alb = mix(vec3(1.0, 0.8, 0.1), vec3(1.0, 0.95, 0.75), fv);
      alb = mix(alb, vec3(0.02), aaLine(fv - 0.86, 0.04) * step(-0.2, z) * step(y, 0.05) + aaLine(fv - 0.86, 0.04) * step(0.05, y));
      alb = mix(alb, vec3(0.03), smoothstep(0.035, 0.028, length(vec2(z + 0.24, y - 0.2))));                                    // eyespot
      alb *= 1.0 - 0.18 * rays;
    }
    spec = 0.35;
  } else if (sp == 2) {   // clownfish: orange, three curved white bands with black margins, black-edged fins
    vec3 orange = vec3(0.98, 0.42, 0.05);
    float b = min(min(abs(z - 0.19 - 0.25 * y * y * 30.0 * 0.04), abs(z + 0.04 - 0.08 * sin(y * 12.0))), abs(z + 0.38));
    float w = abs(z + 0.38) < 0.06 ? 0.025 : 0.035;
    alb = mix(orange, vec3(0.98, 0.98, 0.95), smoothstep(w + 0.004, w - 0.002, b));
    alb = mix(alb, vec3(0.03), smoothstep(w + 0.012, w + 0.004, b) * smoothstep(w - 0.002, w + 0.004, b));
    alb *= 1.0 - 0.12 * sc;
    if (fin) { alb = mix(orange, vec3(0.02), smoothstep(0.72, 0.9, fv)); alb = mix(alb, vec3(0.98), smoothstep(0.035, 0.025, abs(z + 0.38)) * (1.0 - smoothstep(0.7, 0.9, fv))); }
    spec = 0.3;
  } else if (sp == 3) {   // regal blue tang: royal blue, black palette marking, yellow tail
    alb = vec3(0.08, 0.3, 0.95);
    float pal = smoothstep(0.03, 0.022, abs(y - 0.05 - 0.07 * sin((z + 0.35) * 4.2)) - 0.012 * (1.0 + z * 2.0)) * step(-0.36, z) * step(z, 0.22);
    float loop = smoothstep(0.022, 0.015, abs(length(vec2(z + 0.1, (y + 0.03) * 1.4)) - 0.075)) * step(z, 0.0);
    alb = mix(alb, vec3(0.02, 0.025, 0.06), max(pal, loop));
    alb *= 1.0 - 0.12 * sc;
    if (z < -0.42) alb = vec3(1.0, 0.82, 0.1);
    if (fin) alb = mix(z < -0.45 ? vec3(1.0, 0.8, 0.1) : vec3(0.06, 0.24, 0.85), vec3(0.02), smoothstep(0.75, 0.95, fv) * step(-0.45, z));
    spec = 0.35;
  } else if (sp == 4) {   // striped grunt: blue lines on yellow
    float q = y * 55.0 + sin(z * 6.0) * 0.6, sw = fwidth(q);
    alb = mix(vec3(0.96, 0.78, 0.2), vec3(0.2, 0.5, 0.85), mix(smoothstep(0.3 - sw, 0.3 + sw, sin(q)), 0.5, clamp(sw, 0.0, 1.0)));
    alb *= 1.0 - 0.18 * sc;
    if (fin) alb = mix(vec3(0.9, 0.75, 0.25), vec3(0.95, 0.9, 0.7), fv) * (1.0 - 0.2 * rays);
    spec = 0.5;
  } else if (sp == 5) {   // shark: countershading with a soft wavy boundary, gill slits, dusky fin tips
    float edge = y + 0.008 * sin(z * 30.0) + 0.004 * vnoise(vL.zy * 80.0);
    alb = mix(vec3(0.9, 0.9, 0.88), vec3(0.32, 0.38, 0.44), smoothstep(-0.025, 0.012, edge));
    float slits = 0.0; for (int k = 0; k < 5; k++) slits = max(slits, aaLine(z - 0.21 + float(k) * 0.017 - y * 0.25, 0.0018) * smoothstep(0.05, 0.03, abs(y + 0.005)));
    alb *= 1.0 - 0.45 * slits * (fin ? 0.0 : 1.0);
    if (fin) alb = mix(alb, vec3(0.12, 0.14, 0.16), smoothstep(0.55, 1.0, fv) * 0.85);
    alb *= 0.92 + 0.12 * vnoise(vL.zy * 70.0 + vL.x * 50.0);
    trans = fin ? 0.15 : 0.0;
    spec = 0.3;
  } else if (sp == 6) {   // humpback: slate back, mottled pale belly with ventral pleats, white flippers
    float m = vnoise(vL.xz * 40.0 + vL.y * 30.0);
    alb = mix(vec3(0.8, 0.8, 0.78) * (0.7 + 0.3 * m), vec3(0.1, 0.12, 0.15), smoothstep(-0.03, 0.02, y + (m - 0.5) * 0.04));
    float pleat = smoothstep(0.5, 1.0, sin(vL.x * 260.0)) * step(y, -0.02) * step(0.55, t);
    alb *= 1.0 - 0.35 * pleat;
    if (fin) alb = mix(vec3(0.85, 0.86, 0.84), vec3(0.12, 0.13, 0.15), smoothstep(0.0, 0.03, y) * 0.5);
    alb = mix(alb, vec3(0.55, 0.52, 0.48), smoothstep(0.72, 0.85, vnoise(vL.xz * 120.0)) * step(0.8, t));   // barnacles
    spec = 0.2; trans = 0.0;
  } else {                // manta: black back with pale shoulder marks, white belly
    alb = y > 0.0 ? vec3(0.04, 0.045, 0.05) : vec3(0.88, 0.88, 0.86);
    if (y > 0.0) alb = mix(alb, vec3(0.75), smoothstep(0.55, 0.75, vnoise(vL.xz * vec2(3.0, 5.0) + 2.0)) * step(abs(vL.x), 0.5) * step(0.0, vL.z) * 0.6);
    spec = 0.15; trans = 0.0;
  }
  if (sp < 5) alb *= 1.0 - 0.35 * gill;
  // eye: gold iris ring, black pupil, wet highlight
  float glint = 0.0;
  if (sp < 7 && !fin && abs(vL.x) > 0.01) {
    float e = length(vec2(z - eyeZ, y - eyeY));
    float ein = smoothstep(eyeR, eyeR * 0.85, e);
    vec3 iris = sp == 5 ? vec3(0.2, 0.22, 0.2) : sp == 6 ? vec3(0.06) : sp == 1 ? vec3(0.05) : vec3(0.85, 0.65, 0.2);
    vec3 eyeC = mix(iris, vec3(0.01), smoothstep(eyeR * 0.6, eyeR * 0.5, e));
    alb = mix(alb, eyeC, ein * (sp == 6 ? 0.7 : 1.0));
    glint = smoothstep(eyeR * 0.3, eyeR * 0.12, length(vec2(z - eyeZ - eyeR * 0.25, y - eyeY - eyeR * 0.3))) * ein;
    if (ein > 0.5) spec = 1.0;
  }
  float caus = causticMono(vP) * smoothstep(-0.2, 0.9, N.y);
  vec3 c = shade(vP, N, V, alb, vec3(caus), trans, spec) + vec3(0.9, 0.95, 1.0) * glint * 0.6;
  o = vec4(applyFog(c, vP), 1.0);
}`;

// ---------------------------------------------------------------------------------------------- electric eels
export const EEL_VS = COMMON + `
in vec3 aPos; in vec3 aNrm; in vec2 aUv;
uniform vec3 uSpine[40];
uniform float uThick;
out vec3 vP; out vec3 vN; out vec2 vUv;
void main() {
  float u = aUv.x * 39.0; int i = int(floor(u)); float f = fract(u);
  int j = min(i + 1, 39);
  vec3 c = mix(uSpine[i], uSpine[j], f);
  vec3 tg = normalize(uSpine[min(i + 1, 39)] - uSpine[max(i - 1, 0)] + vec3(0.0, 0.0, 1e-4));
  vec3 sd = normalize(cross(vec3(0.0, 1.0, 0.0), tg)), up = cross(tg, sd);
  float s = aUv.x;
  float rad = uThick * mix(0.75, 1.0, smoothstep(0.0, 0.12, s)) * (1.0 - smoothstep(0.4, 1.0, s) * 0.85) * sqrt(smoothstep(0.0, 0.035, s));   // rounded snout
  float a = aUv.y * 2.0 * PI;
  vec3 nr = sd * cos(a) + up * sin(a) * 1.25;
  vec3 wp = c + (sd * cos(a) + up * sin(a) * 1.2) * rad;
  // ribbon fin along the belly
  if (aPos.z > 0.5) { wp = c - up * rad * (1.0 + 1.8 * smoothstep(0.25, 0.6, s) * (1.0 - smoothstep(0.9, 1.0, s))); nr = sd; }
  vP = wp; vN = normalize(nr); vUv = aUv;
  gl_Position = uVP * vec4(wp, 1.0);
}`;

export const EEL_FS = COMMON + `
in vec3 vP; in vec3 vN; in vec2 vUv;
uniform float uCharge;
out vec4 o;
void main() {
  vec3 N = normalize(vN), V = normalize(uCam - vP);
  if (dot(N, V) < 0.0) N = -N;
  float belly = smoothstep(0.1, -0.5, N.y);
  vec3 alb = mix(vec3(0.16, 0.15, 0.1), vec3(0.72, 0.42, 0.16), belly * 0.8);
  alb *= 0.8 + 0.3 * vnoise(vUv * vec2(120.0, 6.0));
  // electrocytes light up along the flanks during a discharge
  float rings = smoothstep(0.55, 1.0, sin(vUv.x * 160.0 - uTime * 40.0)) * smoothstep(0.05, 0.25, vUv.x);
  vec3 emis = vec3(0.3, 0.85, 1.0) * uCharge * (0.15 + 0.9 * rings) * 1.2;
  emis += vec3(0.4, 0.9, 1.0) * smoothstep(0.03, 0.0, length(vec2(vUv.x - 0.035, (abs(N.x) - 0.75) * 0.1))) * 0.6;   // eye glint
  float caus = causticMono(vP) * smoothstep(0.0, 1.0, N.y);
  vec3 c = shade(vP, N, V, alb, vec3(caus), 0.0, 0.35) + emis;
  o = vec4(applyFog(c, vP), 1.0);
}`;

// ---------------------------------------------------------------------------------------------- additive: jellyfish, bolts, motes
export const JELLY_VS = COMMON + `
in vec3 aPos; in vec3 aNrm; in vec2 aUv; in float aSway;
in vec4 iA; in vec4 iB; in vec4 iC;     // iA pos + scale · iB colour + phase
out vec3 vP; out vec3 vN; out vec2 vUv; out vec3 vCol;
void main() {
  vec3 p = aPos; float ph = iB.w + uTime * 1.6;
  float pulse = sin(ph);
  if (aUv.y < 0.5) {                     // bell
    float rim = smoothstep(0.0, 1.0, 1.0 - aPos.y);
    p.xz *= 1.0 + 0.16 * pulse * rim; p.y *= 1.0 - 0.1 * pulse;
  } else {                               // tentacles / oral arms trail and sway
    float s = aSway;
    p.x += sin(uTime * 1.1 + iB.w * 3.0 + s * 5.0 + aPos.z) * 0.25 * s;
    p.z += cos(uTime * 0.9 + iB.w * 2.0 + s * 4.0 + aPos.x) * 0.25 * s;
    p.xz *= 1.0 + 0.1 * pulse * (1.0 - s);
  }
  vec3 wp = iA.xyz + p * iA.w;
  vP = wp; vN = aNrm; vUv = aUv; vCol = iB.rgb;
  gl_Position = uVP * vec4(wp, 1.0);
}`;
export const JELLY_FS = COMMON + `
in vec3 vP; in vec3 vN; in vec2 vUv; in vec3 vCol;
out vec4 o;
void main() {
  vec3 N = normalize(vN), V = normalize(uCam - vP);
  float fr = pow(1.0 - abs(dot(N, V)), 2.0);
  vec3 c;
  if (vUv.y < 0.5) {
    float veins = smoothstep(0.85, 1.0, sin(atan(vN.z, vN.x) * 8.0)) * 0.5;
    c = vCol * (0.08 + fr * 1.1 + veins * 0.4) + vCol * smoothstep(0.75, 1.0, vUv.x) * 0.6;
  } else {
    c = vCol * (0.25 + 0.35 * (1.0 - vUv.x)) * (1.0 - vUv.x * 0.6);
  }
  float d = length(vP - uCam);
  c *= exp(-d * uFog * 1.1);
  o = vec4(c, 1.0);
}`;

export const BOLT_VS = COMMON + `
in vec3 aPos; in vec2 aUv;
out vec2 vUv; out float vD;
void main() { vUv = aUv; vD = length(aPos - uCam); gl_Position = uVP * vec4(aPos, 1.0); }`;
export const BOLT_FS = COMMON + `
in vec2 vUv; in float vD;
out vec4 o;
void main() {
  float x = abs(vUv.y - 0.5) * 2.0;
  float core = smoothstep(0.35, 0.0, x), glow = pow(1.0 - x, 2.0);
  vec3 c = vec3(0.85, 0.97, 1.0) * core * 7.0 + vec3(0.25, 0.7, 1.0) * glow * 2.5;
  o = vec4(c * vUv.x * exp(-vD * uFog * 0.6), 1.0);
}`;

export const MOTE_VS = COMMON + `
in vec3 aPos;
uniform float uBox;
out float vA;
void main() {
  // marine snow wraps around the camera so it is everywhere
  vec3 p = aPos * uBox;
  p.y -= uTime * (0.25 + fract(aPos.x * 91.7) * 0.5);
  p.xz += vec2(sin(uTime * 0.2 + aPos.z * 40.0), cos(uTime * 0.17 + aPos.x * 30.0)) * 0.6;
  p = mod(p - uCam + uBox * 0.5, uBox) - uBox * 0.5 + uCam;
  float d = length(p - uCam);
  vA = smoothstep(uBox * 0.5, uBox * 0.2, d) * smoothstep(0.5, 2.0, d) * (p.y < uCeil ? 1.0 : 0.0);
  gl_Position = uVP * vec4(p, 1.0);
  gl_PointSize = clamp(90.0 / d, 1.0, 6.0) * (0.6 + fract(aPos.y * 53.1));
}`;
export const MOTE_FS = COMMON + `
in float vA;
out vec4 o;
void main() {
  float r = length(gl_PointCoord - 0.5);
  float a = smoothstep(0.5, 0.0, r) * vA;
  o = vec4(vec3(0.55, 0.75, 0.75) * a * 0.35, 1.0);
}`;

// ---------------------------------------------------------------------------------------------- post: god rays, bloom, grade
export const FS_TRI = `#version 300 es
in vec3 aPos; out vec2 vUv;
void main() { vUv = aPos.xy * 0.5 + 0.5; gl_Position = vec4(aPos.xy, 0.0, 1.0); }`;

export const RAYS_FS = COMMON + `
in vec2 vUv;
uniform sampler2D uDepth;
uniform mat4 uInvVP;
out vec4 o;
void main() {
  float z = texture(uDepth, vUv).r;
  vec4 w = uInvVP * vec4(vUv * 2.0 - 1.0, z * 2.0 - 1.0, 1.0); vec3 P = w.xyz / w.w;
  vec3 rd = P - uCam; float dist = min(length(rd), 340.0); rd = normalize(rd);
  const int STEPS = 30;
  float dt = dist / float(STEPS), jit = hash12(gl_FragCoord.xy + fract(uTime) * 61.0);
  float acc = 0.0;
  float phase = 0.35 + 1.4 * pow(max(dot(rd, uSun), 0.0), 5.0) + 0.25 * max(rd.y, 0.0);
  for (int i = 0; i < STEPS; i++) {
    float t = (float(i) + jit) * dt;
    vec3 q = uCam + rd * t;
    if (q.y > uCeil) break;
    vec2 cu = ceilUV(q);
    float beam = causticLayer(cu / 95.0, uTime * 0.22) * 0.9 + causticLayer(CROT * cu / 61.0 + 2.3, uTime * 0.3) * 0.6;
    beam = smoothstep(0.05, 1.3, beam) * 1.35 + 0.07;
    float near = smoothstep(0.0, 70.0, uCeil - q.y) * 0.5 + 0.5;     // shafts fan out below the surface
    acc += beam * occShadow(q) * rockShadow(q) * exp(-t * 0.006) * dt * near;
  }
  vec3 tint = mix(vec3(0.35, 0.72, 0.9), vec3(1.0, 0.93, 0.78), pow(max(dot(rd, uSun), 0.0), 3.0));
  o = vec4(tint * acc * phase * 0.014, 1.0);
}`;

export const BRIGHT_FS = `#version 300 es
precision highp float;
in vec2 vUv; uniform sampler2D uTex; out vec4 o;
void main() { vec3 c = texture(uTex, vUv).rgb; float l = max(max(c.r, c.g), c.b); o = vec4(c * smoothstep(0.9, 2.2, l), 1.0); }`;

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
uniform sampler2D uScene; uniform sampler2D uRays; uniform sampler2D uBloom;
uniform float uTime; uniform float uExposure;
out vec4 o;
vec3 aces(vec3 x) { return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
void main() {
  vec3 c = texture(uScene, vUv).rgb;
  c += texture(uRays, vUv).rgb;
  c += texture(uBloom, vUv).rgb * 0.6;
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = max(mix(vec3(l), c, 1.06), 0.0);
  c = aces(c * uExposure);
  c = pow(c, vec3(1.0 / 2.2));
  vec2 q = vUv - 0.5; c *= 1.0 - 0.32 * dot(q, q) * 2.2;
  c += (fract(sin(dot(gl_FragCoord.xy + uTime, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
  o = vec4(c, 1.0);
}`;
