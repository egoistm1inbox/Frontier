// WGSL shaders for the vehicle renderer and live wallpaper.
// Kept as plain strings so they can be dropped into a Dawn/wgpu-native C++ build unchanged.
import { wgslPalette } from './xrayPalette.js';

export const CAR_WGSL = /* wgsl */ `
struct U {
  viewProj : mat4x4<f32>,
  camPos : vec4<f32>,      // xyz camera, w time
  lightDir : vec4<f32>,
  accent : vec4<f32>,      // highlight colour, w pulse
  xray : vec4<f32>,        // x-ray base colour, w shell intensity
  bg : vec4<f32>,          // background (sRGB), w ground enabled
  livery : vec4<f32>,      // x type, y width, z offset
  liveryColor : vec4<f32>,
  tire : vec4<f32>,        // tyre highlight colour, w enabled
  flags : vec4<u32>,       // x highlight bitmask
};
@group(0) @binding(0) var<uniform> u : U;

struct VSIn {
  @location(0) pos : vec3<f32>,
  @location(1) nrm : vec3<f32>,
  @location(2) col : vec3<f32>,
  @location(3) mat : vec4<f32>,
  @location(4) part : f32,
};
struct VSOut {
  @builtin(position) clip : vec4<f32>,
  @location(0) wpos : vec3<f32>,
  @location(1) nrm : vec3<f32>,
  @location(2) col : vec3<f32>,
  @location(3) mat : vec4<f32>,
  @location(4) @interpolate(flat) part : u32,
};

@vertex fn vs(i : VSIn) -> VSOut {
  var o : VSOut;
  o.clip = u.viewProj * vec4<f32>(i.pos, 1.0);
  o.wpos = i.pos;
  o.nrm = i.nrm;
  o.col = i.col;
  o.mat = i.mat;
  o.part = u32(i.part + 0.5);
  return o;
}

fn envMap(r : vec3<f32>) -> vec3<f32> {
  let up = r.y;
  var c = mix(vec3<f32>(0.012, 0.013, 0.016), vec3<f32>(0.05, 0.055, 0.065), smoothstep(-0.3, 0.6, up));
  let strip = smoothstep(0.55, 0.8, up) * (0.45 + 0.55 * smoothstep(0.5, 0.0, abs(r.x)));
  c += vec3<f32>(1.0, 1.0, 1.04) * strip * 2.2;
  let side = smoothstep(0.86, 0.96, abs(r.z)) * smoothstep(-0.05, 0.2, up) * smoothstep(0.55, 0.3, up);
  c += vec3<f32>(0.85, 0.9, 1.0) * side * 1.1;
  let side2 = smoothstep(0.9, 0.98, abs(r.x)) * smoothstep(0.0, 0.15, up) * smoothstep(0.45, 0.25, up);
  c += vec3<f32>(0.9, 0.92, 1.0) * side2 * 0.8;
  c += u.xray.rgb * 0.25 * exp(-abs(up + 0.02) * 22.0);
  return c;
}

fn toLinear(c : vec3<f32>) -> vec3<f32> { return pow(max(c, vec3<f32>(0.0)), vec3<f32>(2.2)); }
fn toSrgb(c : vec3<f32>) -> vec3<f32> { return pow(max(c, vec3<f32>(0.0)), vec3<f32>(1.0 / 2.2)); }
fn aces(x : vec3<f32>) -> vec3<f32> {
  let a = 2.51; let b = 0.03; let c = 2.43; let d = 0.59; let e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), vec3<f32>(0.0), vec3<f32>(1.0));
}

fn ground(p : vec3<f32>) -> vec3<f32> {
  let d = length(p.xz);
  let bg = u.bg.rgb;
  var c = mix(bg + vec3<f32>(0.035, 0.038, 0.042), bg, smoothstep(0.5, 6.0, d));
  let q = vec2<f32>(p.x / 1.2, p.z / 2.55);
  let sh = smoothstep(1.3, 0.45, length(q));
  c = c * (1.0 - sh * 0.9);
  let ring1 = smoothstep(0.02, 0.0, abs(d - 3.3)) * 0.35;
  let ring2 = smoothstep(0.012, 0.0, abs(d - 3.48)) * 0.18;
  let a = atan2(p.z, p.x);
  let tick = step(0.55, fract(a * 72.0 / 6.28318)) * smoothstep(0.06, 0.0, abs(d - 3.75)) * 0.22;
  let marks = smoothstep(0.04, 0.0, abs(d - 3.75)) * step(0.985, abs(cos(a * 2.0))) * 1.2;
  c += vec3<f32>(0.75, 0.8, 0.85) * (ring1 + ring2 + tick) * smoothstep(8.0, 3.0, d);
  c += u.tire.rgb * marks;
  c = mix(c, bg, smoothstep(4.5, 8.5, d));
  return c;
}

fn liveryMask(p : vec3<f32>) -> f32 {
  let t = u.livery.x;
  let w = u.livery.y;
  let o = u.livery.z;
  if (t < 0.5) { return 0.0; }
  if (t < 1.5) { // twin racing stripes
    let x = abs(p.x - o);
    return step(x, w * 0.5 + 0.06) * step(0.06, x) * step(0.55, p.y);
  }
  if (t < 2.5) { // single centre stripe
    return step(abs(p.x - o), w) * step(0.55, p.y);
  }
  if (t < 3.5) { // side stripe
    return step(abs(p.y - (0.52 + o * 0.3)), w * 0.35) * step(0.7, abs(p.x));
  }
  if (t < 4.5) { // two tone (upper)
    return smoothstep(0.78 + o * 0.2, 0.8 + o * 0.2, p.y);
  }
  // diagonal fade (front)
  return smoothstep(0.6 + o, 1.6 + o, p.z + p.y * 0.4);
}

fn weave(p : vec3<f32>) -> f32 {
  let s = (p.xz + p.yy) * 28.0;
  let a = fract(s.x) ; let b = fract(s.y);
  let chk = step(0.5, fract((floor(s.x) + floor(s.y)) * 0.5));
  return mix(0.65 + 0.35 * sin(a * 3.14159), 0.65 + 0.35 * sin(b * 3.14159), chk);
}

@fragment fn fsSolid(i : VSOut) -> @location(0) vec4<f32> {
  if (i.part == 31u) {
    if (u.bg.w < 0.5) { discard; }
    return vec4<f32>(ground(i.wpos), 1.0);
  }
  return vec4<f32>(litSolid(i), 1.0);
}

// Full paint/material shading (sRGB out); shared by the solid view and the see-through body of the ghost view.
fn litSolid(i : VSOut) -> vec3<f32> {
  var n = normalize(i.nrm);
  let v = normalize(u.camPos.xyz - i.wpos);
  if (dot(n, v) < 0.0) { n = -n; }
  var base = toLinear(i.col);
  let metallic = i.mat.x;
  let rough = i.mat.y;
  let emissive = i.mat.z;
  let pearl = i.mat.w;
  if (i.part == 0u) {
    let m = liveryMask(i.wpos);
    base = mix(base, toLinear(u.liveryColor.rgb), m);
  }
  if (pearl < -0.5) { base = base * (0.5 + 0.9 * weave(i.wpos)) + vec3<f32>(0.004); }
  let ndv = max(dot(n, v), 0.0);
  if (pearl > 0.0) {
    let sh = pow(1.0 - ndv, 1.6) * pearl;
    base = mix(base, vec3<f32>(base.b * 0.9, base.r * 0.85, base.g * 1.05) + vec3<f32>(0.02, 0.0, 0.05), sh * 0.7);
  }
  let l = normalize(u.lightDir.xyz);
  let h = normalize(l + v);
  let ndl = max(dot(n, l), 0.0);
  let hemi = mix(vec3<f32>(0.02, 0.022, 0.026), vec3<f32>(0.16, 0.17, 0.19), n.y * 0.5 + 0.5);
  let f0 = mix(vec3<f32>(0.04), base, metallic);
  let fres = f0 + (vec3<f32>(1.0) - f0) * pow(1.0 - ndv, 5.0);
  let r = reflect(-v, n);
  let envS = envMap(r);
  let envB = mix(vec3<f32>(0.03, 0.032, 0.036), vec3<f32>(0.28, 0.3, 0.33), r.y * 0.5 + 0.5);
  let env = mix(envS, envB, clamp(rough * 1.3, 0.0, 1.0));
  let shin = mix(600.0, 6.0, rough);
  let spec = pow(max(dot(n, h), 0.0), shin) * (1.0 - rough) * 3.0;
  var c = base * (1.0 - metallic) * (hemi + ndl * vec3<f32>(1.0, 0.97, 0.93) * 0.95);
  c += env * fres * (1.0 - rough * 0.55);
  c += spec * mix(vec3<f32>(1.0), base, metallic) * ndl;
  if (i.part == 0u || i.part == 2u || i.part == 1u) {
    let cc = 0.04 + 0.96 * pow(1.0 - ndv, 5.0);
    c += envS * cc * (1.0 - rough * 0.8) * 0.7;
  }
  c += base * emissive * 2.5;
  c *= mix(0.45, 1.0, smoothstep(0.02, 0.5, i.wpos.y));
  return toSrgb(aces(c * 1.15));
}

fn isHighlighted(part : u32) -> bool {
  if (part > 30u) { return false; }
  return ((u.flags.x >> part) & 1u) == 1u;
}
fn isShell(part : u32) -> bool {
  return part <= 3u || part == 7u || part == 8u || part == 16u || part == 21u;
}
// per-system colour coding (see gfx/xrayPalette.js); 0 = not a coded system
fn sysColor(part : u32) -> vec3<f32> {
  switch part {
${wgslPalette()}
    default: { return vec3<f32>(0.0); }
  }
}
fn anyHighlight() -> bool { return u.flags.x != 0u; }
fn xrayColor(part : u32) -> vec3<f32> {
  let sc = sysColor(part);
  let coded = (sc.x + sc.y + sc.z) > 0.0;
  if (isHighlighted(part)) {
    if (coded) { return mix(sc, vec3<f32>(1.0), 0.18) * 1.15; }
    return u.accent.rgb * (0.75 + 0.25 * u.accent.w);
  }
  if (coded) {
    // when one system is being tuned, the others step back but keep their colour
    if (anyHighlight()) { return sc * 0.5; }
    return sc;
  }
  // un-coded internals (chassis frame) stay quiet so the colour-coded systems carry the view
  return u.xray.rgb * 0.55;
}

// ---- ghost (semi-transparent) view --------------------------------------------------------------------
// The body, glass, lamps and wheels become a tinted see-through skin; the mechanical systems inside render as
// solid neutral metal. Only the selected system takes a colour, so it is the one thing that reads.
fn isSkin(part : u32) -> bool { return isShell(part) || part == 4u || part == 5u || part == 20u; }
fn ghostLit(i : VSOut, base : vec3<f32>, emissive : f32) -> vec3<f32> {
  var n = normalize(i.nrm);
  let v = normalize(u.camPos.xyz - i.wpos);
  if (dot(n, v) < 0.0) { n = -n; }
  let l = normalize(u.lightDir.xyz);
  let ndl = max(dot(n, l), 0.0);
  let ndv = max(dot(n, v), 0.0);
  let hemi = mix(vec3<f32>(0.05, 0.055, 0.06), vec3<f32>(0.22, 0.23, 0.25), n.y * 0.5 + 0.5);
  let spec = pow(max(dot(n, normalize(l + v)), 0.0), 40.0) * 0.35;
  var c = base * (hemi + ndl * 0.9) + vec3<f32>(spec) * ndl + base * pow(1.0 - ndv, 3.0) * 0.6;
  c += base * emissive;
  return toSrgb(aces(c * 1.1));
}
@fragment fn fsGhostO(i : VSOut) -> @location(0) vec4<f32> {
  if (i.part == 31u) {
    if (u.bg.w < 0.5) { discard; }
    return vec4<f32>(ground(i.wpos), 1.0);
  }
  let hl = isHighlighted(i.part);
  if (!hl && isSkin(i.part)) { discard; }
  if (hl) {
    let sc = sysColor(i.part);
    var base = toLinear(u.accent.rgb);
    if ((sc.x + sc.y + sc.z) > 0.0) { base = toLinear(sc); }
    return vec4<f32>(ghostLit(i, base, 0.3 + 0.2 * u.accent.w), 1.0);
  }
  return vec4<f32>(ghostLit(i, vec3<f32>(0.085, 0.09, 0.1), 0.0), 1.0);
}
@fragment fn fsGhostT(i : VSOut) -> @location(0) vec4<f32> {
  if (i.part == 31u || !isSkin(i.part) || isHighlighted(i.part)) { discard; }
  let n = normalize(i.nrm);
  let v = normalize(u.camPos.xyz - i.wpos);
  let fres = pow(1.0 - abs(dot(n, v)), 2.0);
  var a = 0.24 + 0.46 * fres;
  if (i.part == 1u) { a = a * 0.55; }
  if (i.part == 7u || i.part == 8u) { a = 0.55; }
  let c = litSolid(i);
  return vec4<f32>(c * a, a);
}

@fragment fn fsXray(i : VSOut) -> @location(0) vec4<f32> {
  if (i.part == 31u) {
    let d = length(i.wpos.xz);
    let g = abs(fract(i.wpos.xz * 2.0) - vec2<f32>(0.5));
    let grid = smoothstep(0.47, 0.5, max(g.x, g.y)) * 0.05 * smoothstep(7.0, 1.0, d);
    let ring = smoothstep(0.02, 0.0, abs(d - 3.3)) * 0.2;
    return vec4<f32>(u.xray.rgb * (grid + ring), 1.0);
  }
  let n = normalize(i.nrm);
  let v = normalize(u.camPos.xyz - i.wpos);
  let fres = pow(1.0 - abs(dot(n, v)), 2.2);
  let hl = isHighlighted(i.part);
  var k = 0.02 + fres * 0.35;
  if (hl) { k = 0.12 + fres * 0.7; }
  else if (isShell(i.part)) { k = (0.004 + fres * 0.16) * u.xray.w; }
  else if (i.part == 4u || i.part == 5u) { k = 0.03 + fres * 0.4; }
  else if ((sysColor(i.part).x + sysColor(i.part).y + sysColor(i.part).z) > 0.0) { k = 0.05 + fres * 0.5; }
  return vec4<f32>(xrayColor(i.part) * k, 1.0);
}

@fragment fn fsLine(i : VSOut) -> @location(0) vec4<f32> {
  if (i.part == 31u) { discard; }
  let hl = isHighlighted(i.part);
  var k = 0.22;
  if (hl) { k = 0.75; }
  else if (isShell(i.part)) { k = 0.075 * u.xray.w; }
  else if (i.part == 4u || i.part == 5u) { k = 0.32; }
  else if ((sysColor(i.part).x + sysColor(i.part).y + sysColor(i.part).z) > 0.0) { k = 0.42; }
  return vec4<f32>(xrayColor(i.part) * k, 1.0);
}
`;

export const WALL_WGSL = /* wgsl */ `
struct W { res : vec4<f32>, accent : vec4<f32>, accent2 : vec4<f32>, bg : vec4<f32> };
@group(0) @binding(0) var<uniform> w : W;
@vertex fn vs(@builtin(vertex_index) vi : u32) -> @builtin(position) vec4<f32> {
  var p = array<vec2<f32>, 3>(vec2<f32>(-1.0, -3.0), vec2<f32>(-1.0, 1.0), vec2<f32>(3.0, 1.0));
  return vec4<f32>(p[vi], 0.0, 1.0);
}
fn hash(p : vec2<f32>) -> f32 { return fract(sin(dot(p, vec2<f32>(127.1, 311.7))) * 43758.5453); }
fn noise(p : vec2<f32>) -> f32 {
  let i = floor(p); let f = fract(p);
  let u2 = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2<f32>(1.0, 0.0)), u2.x), mix(hash(i + vec2<f32>(0.0, 1.0)), hash(i + vec2<f32>(1.0, 1.0)), u2.x), u2.y);
}
fn fbm(p0 : vec2<f32>) -> f32 {
  var p = p0; var a = 0.5; var s = 0.0;
  for (var k = 0; k < 5; k++) { s += a * noise(p); p = p * 2.03 + vec2<f32>(1.7, 9.2); a *= 0.5; }
  return s;
}
@fragment fn fs(@builtin(position) fc : vec4<f32>) -> @location(0) vec4<f32> {
  let uv = fc.xy / w.res.xy;
  let asp = w.res.x / w.res.y;
  let p = vec2<f32>(uv.x * asp, uv.y);
  let t = w.res.z;
  let mode = w.res.w;
  var c = w.bg.rgb;
  // corner glows (teal / blue) like automotive theme wallpapers
  c += w.accent2.rgb * 0.14 * smoothstep(0.9, 0.0, length(uv - vec2<f32>(0.0, 0.0)));
  c += vec3<f32>(0.05, 0.16, 0.42) * 0.55 * smoothstep(0.9, 0.0, length(uv - vec2<f32>(1.0, 1.0)));
  if (mode < 0.5) {
    // topographic contour lines
    let h = fbm(p * 2.2 + vec2<f32>(t * 0.012, t * 0.007));
    let lines = abs(fract(h * 14.0) - 0.5);
    let wdt = fwidth(h * 14.0);
    let l = smoothstep(wdt * 1.2, 0.0, lines - 0.0) ;
    let major = step(0.5, fract(h * 14.0 / 5.0 + 0.1)) ;
    c += vec3<f32>(0.5, 0.52, 0.56) * l * (0.05 + 0.04 * major) * smoothstep(1.4, 0.2, uv.y + 0.2);
    let peak = smoothstep(0.62, 0.75, h);
    c += w.accent.rgb * l * peak * 0.25;
  } else if (mode < 1.5) {
    // aurora ribbons
    for (var k = 0; k < 3; k++) {
      let fk = f32(k);
      let y = 0.35 + 0.12 * fk + 0.08 * sin(p.x * (1.6 + fk * 0.4) + t * (0.08 + fk * 0.03)) + 0.05 * fbm(vec2<f32>(p.x * 2.0 + t * 0.03, fk));
      let d = abs(uv.y - y);
      let col = mix(w.accent2.rgb, w.accent.rgb, fk / 2.0);
      c += col * 0.09 * exp(-d * 28.0) * (0.6 + 0.4 * fbm(vec2<f32>(p.x * 6.0 - t * 0.1, fk * 3.0)));
    }
  } else if (mode < 2.5) {
    // perspective grid floor
    let hz = 0.46;
    if (uv.y > hz) {
      let z = 1.0 / (uv.y - hz + 0.001);
      let x = (uv.x - 0.5) * z * 1.4;
      let gz = abs(fract(z * 0.6 - t * 0.12) - 0.5);
      let gx = abs(fract(x * 0.6) - 0.5);
      let fade = smoothstep(0.0, 0.5, uv.y - hz);
      let g = (smoothstep(0.03 * z * 0.3, 0.0, gz - 0.0) * 0.4 + smoothstep(0.02 * z * 0.4, 0.0, gx) * 0.4) * fade;
      c += w.accent2.rgb * g * 0.35;
    }
    c += w.accent.rgb * 0.12 * exp(-abs(uv.y - hz) * 40.0);
  } else if (mode < 3.5) {
    // carbon fibre
    let s = fc.xy / 6.0;
    let chk = step(0.5, fract((floor(s.x) + floor(s.y)) * 0.5));
    let a = mix(sin(fract(s.x) * 3.14159), sin(fract(s.y) * 3.14159), chk);
    c = mix(c, c + vec3<f32>(0.035, 0.037, 0.04) * a, 0.9);
    c += vec3<f32>(0.12) * smoothstep(0.7, 0.0, abs(uv.x - uv.y * 0.6 - 0.2)) * 0.15;
  } else {
    // starfield
    let g = floor(fc.xy / 3.0);
    let s = hash(g);
    let tw = 0.5 + 0.5 * sin(t * (0.5 + s * 2.0) + s * 40.0);
    c += vec3<f32>(0.8, 0.85, 1.0) * step(0.9975, s) * tw * 0.8;
  }
  // vignette
  c *= 1.0 - 0.45 * pow(length(uv - vec2<f32>(0.5)) * 1.2, 2.2);
  c *= w.bg.w;
  return vec4<f32>(c, 1.0);
}
`;
