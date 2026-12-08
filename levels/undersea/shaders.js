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
  return vec3(r, g, b) * 0.55;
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
  vec3 c = mix(vec3(0.012, 0.045, 0.11), vec3(0.03, 0.19, 0.34), smoothstep(-0.6, 0.0, rd.y));
  c = mix(c, vec3(0.07, 0.4, 0.56), smoothstep(0.0, 0.75, rd.y));
  float away = 1.0 - max(dot(normalize(rd.xz + 1e-4), normalize(uSun.xz)), 0.0);
  c = mix(c, vec3(0.15, 0.1, 0.3), 0.4 * away * smoothstep(0.4, 0.0, abs(rd.y)));      // violet depth haze
  c += vec3(0.3, 0.55, 0.6) * pow(max(dot(rd, uSun), 0.0), 6.0) * 0.6;
  return c;
}
vec3 applyFog(vec3 col, vec3 P) {
  vec3 d = P - uCam; float dist = length(d);
  float f = 1.0 - exp(-dist * uFog);
  f = clamp(f * (1.0 + smoothstep(uCeil - 35.0, uCeil, P.y) * 0.25), 0.0, 1.0);
  return mix(col, fogColor(d / dist), f);
}
`;

// ---------------------------------------------------------------------------------------------- terrain
export const TERRAIN_VS = COMMON + `
in vec3 aPos; in vec3 aNrm; in vec2 aUv;
out vec3 vP; out vec3 vN; out vec2 vM;
void main() { vP = aPos; vN = aNrm; vM = aUv; gl_Position = uVP * vec4(aPos, 1.0); }`;

export const TERRAIN_FS = COMMON + `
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
  vec2 tp = mix(vP.xz, vec2(vP.x + vP.z, vP.y * 1.3), smoothstep(0.25, 0.6, slope));   // wall-aligned coords on risers (no stretching)
  float fw = length(fwidth(tp));
  float grain = (vfbm(tp * 0.9) * rock * 1.2 + vnoise(tp * 6.0) * 0.08 * (1.0 - smoothstep(0.08, 0.3, fw))) * (1.0 - smoothstep(0.5, 1.6, fw));
  float b = (rip + grain) * smoothstep(140.0, 25.0, dist);
  vec3 dpx = dFdx(vP), dpy = dFdy(vP); float bx = dFdx(b), by = dFdy(b);
  vec3 r1 = cross(dpy, N), r2 = cross(N, dpx); float det = dot(dpx, r1);
  if (abs(det) > 1e-6) N = normalize(abs(det) * N - sign(det) * (bx * r1 + by * r2) * 0.6);
  // materials
  float n1 = vfbm(vP.xz * 0.035), n2 = vnoise(tp * 0.4);
  vec3 sand = mix(vec3(0.64, 0.62, 0.57), vec3(0.78, 0.75, 0.69), n1) * (0.9 + 0.12 * n2);
  sand = mix(sand, vec3(0.72, 0.66, 0.56), smoothstep(0.6, 0.85, vnoise(vP.xz * 0.08)) * 0.45);   // sediment
  float strata = vnoise(vec2(vP.y * 1.3, (vP.x + vP.z) * 0.025)) * 0.7 + vnoise(vec2(vP.y * 4.5, vP.x * 0.08)) * 0.3;
  vec3 stone = mix(vec3(0.27, 0.23, 0.38), vec3(0.5, 0.42, 0.58), strata) * (0.82 + 0.3 * n2);
  stone = mix(stone, vec3(0.8, 0.6, 0.42), smoothstep(0.62, 0.86, strata) * 0.6);                // ochre bands
  float crust = smoothstep(0.62, 0.8, vfbm(tp * 0.2 - 3.0));
  stone = mix(stone, mix(vec3(0.9, 0.36, 0.58), vec3(0.3, 0.75, 0.7), step(0.5, vnoise(vP.xz * 0.05))), crust * 0.55);   // encrusting life
  vec3 alb = mix(sand, stone, rock);
  alb = mix(alb, vec3(0.2, 0.24, 0.34), smoothstep(-2.0, -22.0, vP.y) * 0.7);   // trench silt
  float ao = mix(0.55, 1.0, smoothstep(-20.0, 2.0, vP.y)) * (1.0 - rock * 0.15);
  vec3 caus = causticRGB(vP) * smoothstep(-0.2, 0.8, N.y);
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
out vec3 vP; out vec3 vN; out vec2 vUv; out vec3 vCol; out vec3 vL; out float vVar;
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
  vP = wp; vN = normalize(n); vUv = aUv; vCol = iC.rgb; vL = aPos; vVar = iC.w;
  gl_Position = uVP * vec4(wp, 1.0);
}`;

export const FLORA_FS = COMMON + `
in vec3 vP; in vec3 vN; in vec2 vUv; in vec3 vCol; in vec3 vL; in float vVar;
uniform int uKind;
out vec4 o;
// 0 rock · 1 kelp · 2 seagrass · 3 brain coral · 4 branching coral · 5 sea fan · 6 tube sponge · 7 anemone
// 8 table coral · 9 starfish · 10 urchin
void main() {
  vec3 N = normalize(vN), V = normalize(uCam - vP);
  bool thin = uKind == 1 || uKind == 2 || uKind == 5 || uKind == 7;
  if (thin && dot(N, V) < 0.0) N = -N;
  vec3 alb = vCol; float trans = 0.0, spec = 0.0, causK = 1.0; vec3 emis = vec3(0.0);
  if (uKind == 0) {           // rock with moss and coralline crust
    float g = vfbm(vL.xz * 3.0 + vL.y * 2.0 + vVar * 7.0);
    alb = vCol * (0.75 + 0.45 * g);
    alb = mix(alb, vec3(0.86, 0.8, 0.68), smoothstep(0.6, 0.9, N.y) * smoothstep(0.4, 0.6, vfbm(vP.xz * 0.3)) * 0.8);
    alb = mix(alb, vec3(0.9, 0.38, 0.6), smoothstep(0.66, 0.8, vfbm(vP.xz * 0.5 + 9.0)) * 0.6);
  } else if (uKind == 1) {    // kelp: golden-olive fronds, translucent, with a midrib
    float rib = smoothstep(0.08, 0.0, abs(vUv.x - 0.5)) * step(0.5, vVar + 0.5);
    alb = mix(vCol, vCol * 0.55, rib) * (0.85 + 0.25 * vnoise(vUv * vec2(6.0, 60.0)));
    trans = 0.9; spec = 0.08;
  } else if (uKind == 2) {    // seagrass: green, sun-bleached tips
    alb = mix(vCol * 0.6, mix(vCol, vec3(0.75, 0.72, 0.45), 0.45), vUv.y);
    trans = 0.7;
  } else if (uKind == 3) {    // brain coral: meandering grooves
    vec3 q = normalize(vL) * 4.0 + vVar * 3.0;
    float m = abs(sin((vfbm(q.xz + q.y * 0.7) * 2.0 + vfbm(q.zy * 1.3)) * 14.0));
    alb = mix(vCol * 0.45, vCol * 1.1, smoothstep(0.15, 0.7, m));
  } else if (uKind == 4) {    // branching coral: pale tips
    alb = mix(vCol * 0.55, mix(vCol, vec3(1.0, 0.95, 0.9), 0.35), smoothstep(0.3, 1.0, vUv.y));
    alb *= 0.85 + 0.25 * vnoise(vL.xy * 40.0 + vL.z * 30.0);
    emis = vCol * smoothstep(0.82, 1.0, vUv.y) * 0.3; trans = 0.2;
  } else if (uKind == 5) {    // sea fan: lace of veins
    vec2 u = vUv;
    float r = length((u - vec2(0.5, 0.0)) * vec2(1.0, 0.85));
    float edge = 0.5 + 0.07 * vnoise(vec2(atan(u.y, u.x - 0.5) * 9.0, vVar * 10.0));
    if (r > edge || u.y < 0.02) discard;
    // gorgonian lattice: branching radial ribs joined by a fine irregular mesh
    float a = vfbm(u * 9.0 + vVar * 5.0);
    float ang = atan(u.y, u.x - 0.5) / PI;
    float nr = mix(5.0, 22.0, smoothstep(0.05, 0.45, r));                 // ribs fork as they spread
    float rib = abs(fract(ang * nr + a * 0.8) - 0.5);
    vec2 cell = u * 34.0 + vec2(vfbm(u * 6.0 + vVar), vfbm(u * 6.0 - vVar)) * 3.0;
    vec2 cf = abs(fract(cell) - 0.5);
    float web = min(cf.x, cf.y);
    float fw = fwidth(r) * 0.5;
    bool keep = rib < 0.05 + min(fw * nr, 0.06) || web < 0.045 + min(fw * 34.0, 0.06) || r < 0.04;
    if (!keep) discard;
    alb = vCol * (0.75 + 0.4 * a); trans = 0.6;
  } else if (uKind == 6) {    // tube sponge: porous, darker inside
    float pores = smoothstep(0.55, 0.8, vnoise(vUv * vec2(26.0, 34.0))) * smoothstep(1.0, 0.2, fwidth(vUv.x * 26.0));
    alb = vCol * (1.0 - 0.35 * pores);
    if (vUv.x > 1.5) { alb = vCol * 0.25; causK = 0.0; }
  } else if (uKind == 7) {    // anemone: glowing tentacle tips
    alb = mix(vCol * 0.7, vec3(0.95, 0.9, 0.8), smoothstep(0.7, 1.0, vUv.y) * 0.6);
    emis = vCol * smoothstep(0.82, 1.0, vUv.y) * 0.35; trans = 0.5;
  } else if (uKind == 8) {    // table coral: polyp texture on top
    float pol = vnoise(vL.xz * 60.0 + vVar * 9.0) * smoothstep(1.2, 0.2, fwidth(vL.x * 60.0));
    float rim = smoothstep(0.8, 1.0, vUv.x), glow = step(1.5, vVar);
    alb = vCol * (0.75 + 0.3 * pol) * (vUv.y > 0.25 ? 1.0 : 0.6);
    alb = mix(alb, vec3(0.96, 0.97, 0.92), rim * 0.45 * (1.0 - glow));
    emis = mix(vec3(0.55, 0.85, 1.0), vCol, 0.3 + 0.6 * glow) * rim * (0.35 + 0.6 * glow) + vCol * glow * 0.14 * (0.4 + 0.6 * vUv.y);
    trans = 0.25;
  } else if (uKind == 9) {    // starfish: knobbly
    float k = smoothstep(0.55, 0.8, vnoise(vL.xz * 22.0 + vVar * 5.0));
    alb = mix(vCol, vCol * 1.25 + 0.05, k);
  } else if (uKind == 10) {   // urchin
    alb = mix(vCol * 0.5, vCol, vUv.y); spec = 0.2;
  } else if (uKind == 11) {   // finger coral: darker between branches, pale knobbly tips
    alb = mix(vCol * 0.5, mix(vCol, vec3(1.0, 0.97, 0.88), 0.25), smoothstep(0.0, 1.0, vUv.y));
    alb *= 0.85 + 0.25 * vnoise(vL.xz * 50.0 + vL.y * 40.0);
    spec = 0.08; trans = 0.15;
  } else if (uKind == 12) {   // soft coral tree: translucent trunk, glowing polyps
    bool polyp = vUv.x > 0.5;
    alb = polyp ? vCol : mix(vec3(0.96, 0.86, 0.9), vCol, 0.35 + 0.4 * vUv.y);
    trans = 0.75; spec = 0.1;
    emis = vCol * (polyp ? 0.28 : 0.04);
  } else if (uKind == 13) {   // rock shelves and the arch: violet strata, ochre bands, sandy tops, crusts of life
    float st = vnoise(vec2(vP.y * 1.2, (vP.x + vP.z) * 0.02)) * 0.7 + vnoise(vec2(vP.y * 4.0, vP.x * 0.1 - vP.z * 0.07)) * 0.3;
    alb = mix(vec3(0.27, 0.22, 0.38), vec3(0.52, 0.43, 0.6), st) * (vCol / vec3(0.48, 0.42, 0.56));
    alb = mix(alb, vec3(0.82, 0.62, 0.42), smoothstep(0.6, 0.86, st) * 0.6);
    alb *= 0.8 + 0.35 * vfbm(vP.xz * 0.6 + vP.y * 0.8);
    float top = smoothstep(0.55, 0.85, N.y);
    alb = mix(alb, mix(vec3(0.88, 0.82, 0.7), vec3(0.88, 0.44, 0.58), smoothstep(0.6, 0.8, vfbm(vP.xz * 0.35)) * 0.6), top);
    float crust = smoothstep(0.64, 0.8, vfbm(vP.xz * 0.5 + vP.y * 0.45 + 4.0)) * (1.0 - top);
    alb = mix(alb, mix(vec3(0.92, 0.32, 0.6), vec3(0.3, 0.8, 0.72), step(0.55, vnoise(vP.xz * 0.07 + vP.y * 0.05))), crust * 0.65);
    alb *= mix(0.45, 1.0, smoothstep(-0.9, 0.2, N.y));                       // dark undersides
  }
  float caus = causticMono(vP) * smoothstep(-0.3, 0.8, N.y) * causK;
  vec3 c = shade(vP, N, V, alb, vec3(caus), trans, spec) + toLin(emis);
  o = vec4(applyFog(c, vP), 1.0);
}`;

// ---------------------------------------------------------------------------------------------- fish, sharks, whales, rays
export const FAUNA_VS = COMMON + `
in vec3 aPos; in vec3 aNrm; in vec2 aUv;
in vec4 iA; in vec4 iB; in vec4 iC;      // iA: pos + scale · iB: forward + phase · iC: species, beat freq, amplitude, bank
uniform int uBend;                       // 0 side-to-side (fish, sharks) · 1 up-and-down (whales) · 2 wing flap (rays)
out vec3 vP; out vec3 vN; out vec2 vUv; out vec3 vL; out float vSp;
void main() {
  vec3 p = aPos; vec3 n = aNrm;
  int spc = int(iC.x + 0.5);
  float bh = spc == 1 ? 1.75 : spc == 3 ? 1.4 : spc == 2 ? 1.15 : 1.0;     // deep-bodied reef fish
  p.y *= bh; n.y /= bh;
  float t = aUv.x, ph = iB.w + uTime * iC.y, amp = iC.z;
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
  vP = wp; vUv = aUv; vL = aPos; vSp = iC.x;
  gl_Position = uVP * vec4(wp, 1.0);
}`;

export const FAUNA_FS = COMMON + `
in vec3 vP; in vec3 vN; in vec2 vUv; in vec3 vL; in float vSp;
out vec4 o;
void main() {
  vec3 N = normalize(vN), V = normalize(uCam - vP);
  bool fin = vUv.y > 1.5;
  if (fin && dot(N, V) < 0.0) N = -N;
  int sp = int(vSp + 0.5);
  float t = vUv.x, y = vL.y;
  vec3 alb; float spec = 0.15, trans = fin ? 0.35 : 0.0;
  float top = smoothstep(-0.01, 0.04, y + vL.x * 0.0);
  if (sp == 0) {          // sardine: blue-green back, silver flanks, a row of dark spots
    alb = mix(vec3(0.78, 0.82, 0.85), vec3(0.08, 0.22, 0.3), smoothstep(0.0, 0.05, y));
    alb *= 1.0 - 0.6 * smoothstep(0.012, 0.0, length(vec2(fract(t * 9.0) - 0.5, (y - 0.02) * 12.0)) - 0.0) * step(0.3, t) * step(t, 0.8);
    spec = 0.9;
  } else if (sp == 1) {   // butterflyfish: yellow with slanted black bands and a pale face
    alb = vec3(1.0, 0.84, 0.1); spec = 0.3;
    float bands = abs(fract((t + y * 1.2) * 5.0) - 0.5);
    alb = mix(alb, vec3(0.03), smoothstep(0.12, 0.09, bands) * step(0.25, t) * step(t, 0.82) * (fin ? 0.0 : 1.0));
    if (t > 0.84) alb = mix(alb, vec3(0.97, 0.95, 0.88), 0.7);
    if (fin) alb = mix(vec3(1.0, 0.86, 0.15), vec3(0.98, 0.98, 0.95), smoothstep(0.7, 1.0, vUv.y - 2.0));
  } else if (sp == 2) {   // clownfish bands
    float b = min(min(abs(t - 0.78), abs(t - 0.5)), abs(t - 0.12));
    alb = mix(vec3(0.97, 0.45, 0.08), vec3(0.98, 0.98, 0.95), smoothstep(0.05, 0.035, b));
    alb = mix(alb, vec3(0.05), smoothstep(0.06, 0.05, b) * smoothstep(0.035, 0.05, b));
  } else if (sp == 3) {   // regal blue tang
    alb = vec3(0.07, 0.28, 0.9);
    float pal = smoothstep(0.03, 0.0, abs(y - 0.03 - 0.05 * sin(t * 5.0)) - 0.01) * step(0.2, t) * step(t, 0.85);
    alb = mix(alb, vec3(0.03, 0.03, 0.06), pal);
    if (t < 0.12) alb = vec3(0.98, 0.82, 0.1);
  } else if (sp == 4) {   // striped grunt
    float sw = fwidth(y * 55.0);
    alb = mix(vec3(0.96, 0.78, 0.2), vec3(0.2, 0.5, 0.85), mix(smoothstep(0.3 - sw, 0.3 + sw, sin(y * 55.0)), 0.5, clamp(sw, 0.0, 1.0)));
  } else if (sp == 5) {   // shark: countershaded grey
    alb = mix(vec3(0.92, 0.92, 0.9), vec3(0.34, 0.4, 0.45), smoothstep(-0.02, 0.01, y));
    if (fin) alb = mix(alb, vec3(0.12, 0.14, 0.16), smoothstep(0.6, 1.0, vUv.y - 2.0) * 0.8);
    alb *= 0.9 + 0.15 * vnoise(vL.xz * 60.0);
    spec = 0.25;
  } else if (sp == 6) {   // humpback: slate back, mottled pale belly with ventral pleats, white flippers
    float m = vnoise(vL.xz * 40.0 + vL.y * 30.0);
    alb = mix(vec3(0.8, 0.8, 0.78) * (0.7 + 0.3 * m), vec3(0.1, 0.12, 0.15), smoothstep(-0.03, 0.02, y + (m - 0.5) * 0.04));
    float pleat = smoothstep(0.5, 1.0, sin(vL.x * 260.0)) * step(y, -0.02) * step(0.55, t);
    alb *= 1.0 - 0.35 * pleat;
    if (fin) alb = mix(vec3(0.85, 0.86, 0.84), vec3(0.12, 0.13, 0.15), smoothstep(0.0, 0.03, y) * 0.5);
    alb = mix(alb, vec3(0.55, 0.52, 0.48), smoothstep(0.72, 0.85, vnoise(vL.xz * 120.0)) * step(0.8, t));   // barnacles
    spec = 0.2;
  } else {                // manta: black back with pale shoulder marks, white belly
    alb = y > 0.0 ? vec3(0.04, 0.045, 0.05) : vec3(0.88, 0.88, 0.86);
    if (y > 0.0) alb = mix(alb, vec3(0.75), smoothstep(0.55, 0.75, vnoise(vL.xz * vec2(3.0, 5.0) + 2.0)) * step(abs(vL.x), 0.5) * step(0.0, vL.z) * 0.6);
    spec = 0.15;
  }
  // eye
  if (sp < 7) {
    float ez = sp == 6 ? 0.33 : sp == 5 ? 0.36 : 0.37;
    float e = length(vec2(vL.z - ez, vL.y - (sp == 6 ? -0.01 : 0.012)));
    if (abs(vL.x) > 0.012) alb = mix(alb, vec3(0.02), smoothstep(0.022, 0.015, e) * (sp == 6 ? 0.6 : 1.0));
  }
  float caus = causticMono(vP) * smoothstep(-0.2, 0.9, N.y);
  vec3 c = shade(vP, N, V, alb, vec3(caus), trans, spec);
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
  c = max(mix(vec3(l), c, 1.3), 0.0);                    // vivid reef colour
  c = aces(c * uExposure);
  c = pow(c, vec3(1.0 / 2.2));
  vec2 q = vUv - 0.5; c *= 1.0 - 0.32 * dot(q, q) * 2.2;
  c += (fract(sin(dot(gl_FragCoord.xy + uTime, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
  o = vec4(c, 1.0);
}`;
