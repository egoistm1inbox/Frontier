// HASF-HF-TITAN — animated demo of the SolidArc-built assault walker. Raw WebGL2, no dependencies.
//
// The walker itself is not modelled here: it is authored in Automation/StudioKit/Parts/TitanWalker.py, built by
// BuildStudioKit.py into a parametric .solidarc document plus a rigged GLB (one node per joint link), and its clips
// are baked by the part's own leg / arm / ram solvers into TitanWalker.rig.json. This page:
//   • loads that GLB and sidecar, poses the link tree from the clips (with cross-fades between them),
//   • re-solves the live constraints every frame — both fists closed on the gun handles (3-joint damped least
//     squares per arm) and every hydraulic ram aimed barrel-to-rod — so blends never break contact,
//   • scrolls the ground at the clip's ground speed so planted tracks never skate,
//   • renders PBR with PCF sun shadows, procedural wear, muzzle-blast lighting, smoke, dust and ejected cases.
import * as SH from './shaders.js';

const qs = new URLSearchParams(location.search);
const LOW = qs.get('q') === 'low';
const canvas = document.getElementById('view');
const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
const loading = document.getElementById('loading');
if (!gl) { loading.innerHTML = '<div><b>WebGL2 unavailable</b><span>This demo needs a WebGL2-capable browser.</span></div>'; throw new Error('no webgl2'); }
const cbf = gl.getExtension('EXT_color_buffer_float');
gl.getExtension('OES_texture_float_linear');

//==================================================================================================================
//                                                MATH (column-major mat4)
//==================================================================================================================
const I4 = () => { const m = new Float32Array(16); m[0] = m[5] = m[10] = m[15] = 1; return m; };
function mul(a, b, o = new Float32Array(16)) {
  for (let c = 0; c < 4; c++) {
    const b0 = b[c * 4], b1 = b[c * 4 + 1], b2 = b[c * 4 + 2], b3 = b[c * 4 + 3];
    o[c * 4] = a[0] * b0 + a[4] * b1 + a[8] * b2 + a[12] * b3;
    o[c * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9] * b2 + a[13] * b3;
    o[c * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
    o[c * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
  }
  return o;
}
/** Translation by `t` followed by a turn of `deg` about unit `axis` through the new origin: T(t)·R(axis, deg). */
function jointMatrix(t, axis, deg, o = new Float32Array(16)) {
  const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), r = 1 - c, [x, y, z] = axis;
  o[0] = c + x * x * r; o[1] = y * x * r + z * s; o[2] = z * x * r - y * s; o[3] = 0;
  o[4] = x * y * r - z * s; o[5] = c + y * y * r; o[6] = z * y * r + x * s; o[7] = 0;
  o[8] = x * z * r + y * s; o[9] = y * z * r - x * s; o[10] = c + z * z * r; o[11] = 0;
  o[12] = t[0]; o[13] = t[1]; o[14] = t[2]; o[15] = 1;
  return o;
}
const xform = (m, p) => [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]];
const xdir = (m, d) => [m[0] * d[0] + m[4] * d[1] + m[8] * d[2], m[1] * d[0] + m[5] * d[1] + m[9] * d[2], m[2] * d[0] + m[6] * d[1] + m[10] * d[2]];
const xdirT = (m, d) => [m[0] * d[0] + m[1] * d[1] + m[2] * d[2], m[4] * d[0] + m[5] * d[1] + m[6] * d[2], m[8] * d[0] + m[9] * d[1] + m[10] * d[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sc = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const nrm = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => t * t * (3 - 2 * t);

function perspective(fovy, aspect, near, far) {
  const f = 1 / Math.tan(fovy / 2), m = new Float32Array(16);
  m[0] = f / aspect; m[5] = f; m[10] = (far + near) / (near - far); m[11] = -1; m[14] = 2 * far * near / (near - far);
  return m;
}
function ortho(l, r, b, t, n, f) {
  const m = I4();
  m[0] = 2 / (r - l); m[5] = 2 / (t - b); m[10] = -2 / (f - n);
  m[12] = -(r + l) / (r - l); m[13] = -(t + b) / (t - b); m[14] = -(f + n) / (f - n);
  return m;
}
function lookAt(eye, at, up) {
  const z = nrm(sub(eye, at)), x = nrm(cross(up, z)), y = cross(z, x), m = I4();
  m[0] = x[0]; m[4] = x[1]; m[8] = x[2]; m[1] = y[0]; m[5] = y[1]; m[9] = y[2]; m[2] = z[0]; m[6] = z[1]; m[10] = z[2];
  m[12] = -dot(x, eye); m[13] = -dot(y, eye); m[14] = -dot(z, eye);
  return m;
}
function invert(m) {
  const inv = new Float32Array(16), a = m;
  inv[0] = a[5] * a[10] * a[15] - a[5] * a[11] * a[14] - a[9] * a[6] * a[15] + a[9] * a[7] * a[14] + a[13] * a[6] * a[11] - a[13] * a[7] * a[10];
  inv[4] = -a[4] * a[10] * a[15] + a[4] * a[11] * a[14] + a[8] * a[6] * a[15] - a[8] * a[7] * a[14] - a[12] * a[6] * a[11] + a[12] * a[7] * a[10];
  inv[8] = a[4] * a[9] * a[15] - a[4] * a[11] * a[13] - a[8] * a[5] * a[15] + a[8] * a[7] * a[13] + a[12] * a[5] * a[11] - a[12] * a[7] * a[9];
  inv[12] = -a[4] * a[9] * a[14] + a[4] * a[10] * a[13] + a[8] * a[5] * a[14] - a[8] * a[6] * a[13] - a[12] * a[5] * a[10] + a[12] * a[6] * a[9];
  inv[1] = -a[1] * a[10] * a[15] + a[1] * a[11] * a[14] + a[9] * a[2] * a[15] - a[9] * a[3] * a[14] - a[13] * a[2] * a[11] + a[13] * a[3] * a[10];
  inv[5] = a[0] * a[10] * a[15] - a[0] * a[11] * a[14] - a[8] * a[2] * a[15] + a[8] * a[3] * a[14] + a[12] * a[2] * a[11] - a[12] * a[3] * a[10];
  inv[9] = -a[0] * a[9] * a[15] + a[0] * a[11] * a[13] + a[8] * a[1] * a[15] - a[8] * a[3] * a[13] - a[12] * a[1] * a[11] + a[12] * a[3] * a[9];
  inv[13] = a[0] * a[9] * a[14] - a[0] * a[10] * a[13] - a[8] * a[1] * a[14] + a[8] * a[2] * a[13] + a[12] * a[1] * a[10] - a[12] * a[2] * a[9];
  inv[2] = a[1] * a[6] * a[15] - a[1] * a[7] * a[14] - a[5] * a[2] * a[15] + a[5] * a[3] * a[14] + a[13] * a[2] * a[7] - a[13] * a[3] * a[6];
  inv[6] = -a[0] * a[6] * a[15] + a[0] * a[7] * a[14] + a[4] * a[2] * a[15] - a[4] * a[3] * a[14] - a[12] * a[2] * a[7] + a[12] * a[3] * a[6];
  inv[10] = a[0] * a[5] * a[15] - a[0] * a[7] * a[13] - a[4] * a[1] * a[15] + a[4] * a[3] * a[13] + a[12] * a[1] * a[7] - a[12] * a[3] * a[5];
  inv[14] = -a[0] * a[5] * a[14] + a[0] * a[6] * a[13] + a[4] * a[1] * a[14] - a[4] * a[2] * a[13] - a[12] * a[1] * a[6] + a[12] * a[2] * a[5];
  inv[3] = -a[1] * a[6] * a[11] + a[1] * a[7] * a[10] + a[5] * a[2] * a[11] - a[5] * a[3] * a[10] - a[9] * a[2] * a[7] + a[9] * a[3] * a[6];
  inv[7] = a[0] * a[6] * a[11] - a[0] * a[7] * a[10] - a[4] * a[2] * a[11] + a[4] * a[3] * a[10] + a[8] * a[2] * a[7] - a[8] * a[3] * a[6];
  inv[11] = -a[0] * a[5] * a[11] + a[0] * a[7] * a[9] + a[4] * a[1] * a[11] - a[4] * a[3] * a[9] - a[8] * a[1] * a[7] + a[8] * a[3] * a[5];
  inv[15] = a[0] * a[5] * a[10] - a[0] * a[6] * a[9] - a[4] * a[1] * a[10] + a[4] * a[2] * a[9] + a[8] * a[1] * a[6] - a[8] * a[2] * a[5];
  const det = a[0] * inv[0] + a[1] * inv[4] + a[2] * inv[8] + a[3] * inv[12];
  for (let i = 0; i < 16; i++) inv[i] /= det || 1;
  return inv;
}

//==================================================================================================================
//                                                  GL HELPERS
//==================================================================================================================
function program(vs, fs, name) {
  const mk = (type, src) => {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(name + ': ' + gl.getShaderInfoLog(s));
    return s;
  };
  const p = gl.createProgram();
  gl.attachShader(p, mk(gl.VERTEX_SHADER, vs)); gl.attachShader(p, mk(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(name + ': ' + gl.getProgramInfoLog(p));
  const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) { const info = gl.getActiveUniform(p, i); u[info.name.replace(/\[0\]$/, '')] = gl.getUniformLocation(p, info.name); }
  return { p, u };
}
function texture(w, h, { float = false, depth = false, filter = gl.LINEAR } = {}) {
  const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
  if (depth) gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, w, h, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
  else if (float) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
  else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return t;
}
function framebuffer(colour, depth) {
  const fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  if (colour) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, colour, 0);
  if (depth) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth, 0);
  if (!colour) { gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE); }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return fb;
}

//==================================================================================================================
//                                                  GLB LOADER
//==================================================================================================================
async function loadGlb(url) {
  const buf = await (await fetch(url)).arrayBuffer();
  const dv = new DataView(buf);
  if (dv.getUint32(0, true) !== 0x46546C67) throw new Error('not a GLB');
  const jsonLen = dv.getUint32(12, true);
  const doc = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, jsonLen)));
  const binStart = 20 + jsonLen + 8;
  const view = (acc) => {
    const a = doc.accessors[acc], bv = doc.bufferViews[a.bufferView], off = binStart + (bv.byteOffset || 0) + (a.byteOffset || 0);
    const comps = { SCALAR: 1, VEC3: 3, VEC4: 4 }[a.type];
    if (a.componentType === 5126) return new Float32Array(buf, off, a.count * comps);
    if (a.componentType === 5125) return new Uint32Array(buf, off, a.count * comps);
    return new Uint16Array(buf, off, a.count * comps);
  };
  return { doc, view };
}

//==================================================================================================================
//                                            RIG: LINKS, CLIPS, SOLVERS
//==================================================================================================================
class Rig {
  constructor(side) {
    this.side = side;
    this.links = side.Links.map((l) => ({ ...l, W: I4(), L: I4(), value: 0 }));
    this.by = Object.fromEntries(this.links.map((l) => [l.Name, l]));
    for (const l of this.links) {
      const p = l.Parent ? this.by[l.Parent] : null;
      l.parent = p;
      l.offset = p ? sub(l.Origin, p.Origin) : l.Origin.slice();
    }
    this.clips = Object.fromEntries(side.Clips.map((c) => [c.Name, c]));
    this.values = {};
    this.armGuess = {};
  }
  local(l, v, o) {
    if (l.Kind === 'Prismatic') return jointMatrix(add(l.offset, sc(l.Axis, v)), [0, 1, 0], 0, o);
    return jointMatrix(l.offset, l.Axis, v, o);
  }
  pose(values) {
    for (const l of this.links) {
      l.value = values[l.Name] || 0;
      this.local(l, l.value, l.L);
      if (l.parent) mul(l.parent.W, l.L, l.W); else l.W.set(l.L);
    }
  }
  repose(l) { this.local(l, l.value, l.L); if (l.parent) mul(l.parent.W, l.L, l.W); else l.W.set(l.L); }
  /** a rest-pose world point carried by link `name` in the current pose */
  point(name, rest) { const l = this.by[name]; return name ? xform(l.W, sub(rest, l.Origin)) : rest.slice(); }
  sample(clip, t) {
    const out = {}, n = Math.round(clip.Duration * clip.Rate);
    let x = clip.Loop ? ((t % clip.Duration) + clip.Duration) % clip.Duration : clamp(t, 0, clip.Duration);
    const f = x * clip.Rate, i = Math.min(n - 1, Math.floor(f)), u = f - i;
    for (const k in clip.Tracks) { const a = clip.Tracks[k]; out[k] = a[i] + (a[i + 1] - a[i]) * u; }
    return out;
  }
  /** Damped least squares over the whole arm: roll, shoulder and elbow put the fist on its grip, the two wrist
   *  joints lay its bar along the handle's (six residuals, five joints) wherever the blend left the gun. */
  solveArms() {
    const BAR = 0.3;                                     // metres per radian of bar skew, as in the kit
    for (const arm of this.side.Arms) {
      const chain = arm.Chain.map((n) => this.by[n]), last = chain[chain.length - 1], n = chain.length;
      const gun = this.by[arm.Gun].W, target = this.point(arm.Gun, arm.Grip), bar = nrm(xdir(gun, arm.Bar));
      const base = chain[0].parent.W, L = new Float32Array(16), W = new Float32Array(16), T = new Float32Array(16);
      const residual = (q) => {
        W.set(base);
        for (let k = 0; k < n; k++) { mul(W, this.local(chain[k], q[k], L), T); W.set(T); }
        const miss = sub(xform(W, sub(arm.Grip, last.Origin)), target);
        return [...miss, ...sc(cross(xdir(W, arm.Bar), bar), BAR)];
      };
      let q = chain.map((l) => l.value);
      for (let it = 0; it < 40; it++) {
        const e = residual(q), size = Math.hypot(...e);
        if (size < 1e-6) break;
        const J = q.map((_, k) => { const qq = q.slice(); qq[k] += 0.01; return residual(qq).map((v, i) => (v - e[i]) * 100); });
        const damp = 0.0004 * Math.min(1, size / 0.02);  // fades to Gauss-Newton near the target
        const A = J.map((a, i) => J.map((b, j) => a.reduce((s, v, r) => s + v * b[r], 0) + (i === j ? (i === 0 ? 4 * damp : damp) : 0)));
        const d = solveN(A, J.map((a) => -a.reduce((s, v, r) => s + v * e[r], 0)));
        q = q.map((v, k) => v + clamp(d[k], -20, 20));
      }
      chain.forEach((l, k) => { l.value = q[k]; });
      this.forward();                                  // the next arm's target may ride on this one
    }
  }
  /** Recompute every world matrix from the current joint values (links are stored parent-first). */
  forward() { for (const l of this.links) this.repose(l); }
  /** Aim every ram's barrel at its rod eye and the rod back at the barrel eye. */
  solveRams() {
    for (const ram of this.side.Rams) {
      for (const [name, parent, own, other, otherParent] of [[ram.Barrel, ram.BarrelParent, ram.BarrelEye, ram.RodEye, ram.RodParent], [ram.Rod, ram.RodParent, ram.RodEye, ram.BarrelEye, ram.BarrelParent]]) {
        const P = this.by[parent].W;
        const here = this.point(parent, own), there = this.point(otherParent, other);
        const local = xdirT(P, sub(there, here));
        const rest = sub(other, own), ax = nrm(ram.Axis);
        const A = sub(rest, sc(ax, dot(rest, ax))), B = sub(local, sc(ax, dot(local, ax)));
        const l = this.by[name];
        l.value = Math.atan2(dot(cross(A, B), ax), dot(A, B)) * 180 / Math.PI;
        this.repose(l);
      }
    }
  }
}
/** Gaussian elimination with partial pivoting, for the arm solver's small square systems. */
function solveN(A, b) {
  const n = b.length, M = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-14) return new Array(n).fill(0);
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = c + 1; r < n; r++) { const f = M[r][c] / M[c][c]; for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
  }
  const x = new Array(n).fill(0);
  for (let r = n - 1; r >= 0; r--) { let s = M[r][n]; for (let k = r + 1; k < n; k++) s -= M[r][k] * x[k]; x[r] = s / M[r][r]; }
  return x;
}

//==================================================================================================================
//                                                     BOOT
//==================================================================================================================
const P = {
  mesh: program(SH.MESH_VS, SH.MESH_FS, 'mesh'),
  depth: program(SH.DEPTH_VS, SH.DEPTH_FS, 'depth'),
  ground: program(SH.GROUND_VS, SH.GROUND_FS, 'ground'),
  sky: program(SH.FS_TRI, SH.SKY_FS, 'sky'),
  fx: program(SH.FX_VS, SH.FX_FS, 'fx'),
  bright: program(SH.FS_TRI, SH.BRIGHT_FS, 'bright'),
  down: program(SH.FS_TRI, SH.DOWN_FS, 'down'),
  up: program(SH.FS_TRI, SH.UP_FS, 'up'),
  comp: program(SH.FS_TRI, SH.COMPOSITE_FS, 'composite'),
};

const side = await (await fetch('./TitanWalker.rig.json')).json();
const glb = await loadGlb(new URL(side.Model, import.meta.url).href);
document.getElementById('built').textContent = `Built in SolidArc · ${side.Bodies} bodies · ${side.Links.length} links · solved legs, arms and rams`;
const rig = new Rig(side);

// ---- upload every link mesh: one VAO per primitive, grouped by material for state sorting ----
const PAINTED = new Set(['TitanOlive', 'TitanOliveDeep', 'TitanHazard', 'TitanStencil']);
const WORN = { TitanOlive: 1, TitanOliveDeep: 0.9, TitanHazard: 1.0, TitanStencil: 0.7, RobotGraphite: 0.55, MachinedAlloy: 0.3, TitanGunSteel: 0.5, TrackSteel: 1, TyreRubber: 1, JointSeal: 0.6, CableJacket: 0.5, ExhaustMetal: 1, PolishedChrome: 0.05, TitanCartridge: 0.15, TitanLens: 0, WarningAmber: 0 };
const materials = glb.doc.materials.map((m) => ({
  name: m.name, base: m.pbrMetallicRoughness.baseColorFactor, metal: m.pbrMetallicRoughness.metallicFactor,
  rough: m.pbrMetallicRoughness.roughnessFactor, emis: m.emissiveFactor || [0, 0, 0], paint: PAINTED.has(m.name) ? 1 : 0, wear: WORN[m.name] ?? 0.5,
}));
const draws = [];
let triangles = 0;
glb.doc.nodes.forEach((node, ni) => {
  if (node.mesh === undefined) return;
  const link = node.extras ? node.extras.Link : null;
  const seed = [((ni * 7.13) % 5.0), ((ni * 3.71) % 5.0), ((ni * 1.37) % 5.0)];
  for (const prim of glb.doc.meshes[node.mesh].primitives) {
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    const pos = glb.view(prim.attributes.POSITION), nor = glb.view(prim.attributes.NORMAL), idx = glb.view(prim.indices);
    for (const [loc, data] of [[0, pos], [1, nor]]) {
      const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, 0, 0);
    }
    const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    draws.push({ vao, count: idx.length, type: idx instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, link, mat: materials[prim.material], seed });
    triangles += idx.length / 3;
  }
});
gl.bindVertexArray(null);
draws.sort((a, b) => (a.mat.base[3] < 1) - (b.mat.base[3] < 1) || a.mat.name.localeCompare(b.mat.name));

// ---- ground plane and a unit quad for billboards ----
function staticVao(data, comps = 3) {
  const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
  const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, comps, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null); return vao;
}
const G = 260;
const groundVao = staticVao(new Float32Array([-G, 0, -G, G, 0, -G, G, 0, G, -G, 0, -G, G, 0, G, -G, 0, G]));
const triVao = staticVao(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]));

// ---- spent case mesh (simple 14-sided cylinder with a rim) ----
const caseMesh = (() => {
  const v = [], n = [], seg = 14, R = 0.058, L = 0.29;
  const ring = (y0, y1, r0, r1) => { for (let i = 0; i < seg; i++) { const a0 = i / seg * 2 * Math.PI, a1 = (i + 1) / seg * 2 * Math.PI;
    const p = (a, y, r) => [Math.cos(a) * r, y, Math.sin(a) * r];
    const q = [p(a0, y0, r0), p(a1, y0, r0), p(a1, y1, r1), p(a0, y0, r0), p(a1, y1, r1), p(a0, y1, r1)];
    const nn = [[Math.cos(a0), 0, Math.sin(a0)], [Math.cos(a1), 0, Math.sin(a1)], [Math.cos(a1), 0, Math.sin(a1)], [Math.cos(a0), 0, Math.sin(a0)], [Math.cos(a1), 0, Math.sin(a1)], [Math.cos(a0), 0, Math.sin(a0)]];
    q.forEach((x) => v.push(...x)); nn.forEach((x) => n.push(...x)); } };
  const cap = (y, r, up) => { for (let i = 0; i < seg; i++) { const a0 = i / seg * 2 * Math.PI, a1 = (i + 1) / seg * 2 * Math.PI;
    const t = up ? [[0, y, 0], [Math.cos(a1) * r, y, Math.sin(a1) * r], [Math.cos(a0) * r, y, Math.sin(a0) * r]] : [[0, y, 0], [Math.cos(a0) * r, y, Math.sin(a0) * r], [Math.cos(a1) * r, y, Math.sin(a1) * r]];
    t.forEach((x) => { v.push(...x); n.push(0, up ? 1 : -1, 0); }); } };
  ring(-L / 2, -L / 2 + 0.014, R + 0.006, R + 0.006); ring(-L / 2 + 0.014, L / 2 - 0.04, R, R); ring(L / 2 - 0.04, L / 2, R, R - 0.008);
  cap(-L / 2, R + 0.006, false); cap(L / 2, R - 0.008, true);
  const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
  for (const [loc, data] of [[0, v], [1, n]]) { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, 0, 0); }
  gl.bindVertexArray(null);
  return { vao, count: v.length / 3 };
})();
const brassMat = materials.find((m) => m.name === 'TitanCartridge') || { base: [0.78, 0.58, 0.26, 1], metal: 1, rough: 0.34, emis: [0, 0, 0], paint: 0, wear: 0.2 };

// ---- billboard particles: instanced quads ----
const MAXP = 900;
const fxData = new Float32Array(MAXP * 12);
const fxVao = gl.createVertexArray(); gl.bindVertexArray(fxVao);
{ const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, 1, 1, 0, -1, 1, 0]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0); }
const fxBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, fxBuf); gl.bufferData(gl.ARRAY_BUFFER, fxData.byteLength, gl.DYNAMIC_DRAW);
for (let k = 0; k < 3; k++) { gl.enableVertexAttribArray(1 + k); gl.vertexAttribPointer(1 + k, 4, gl.FLOAT, false, 48, k * 16); gl.vertexAttribDivisor(1 + k, 1); }
gl.bindVertexArray(null);

// ---- shadow map ----
const SHR = LOW ? 2048 : 4096;
const shadowTex = texture(SHR, SHR, { depth: true });
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
const shadowFb = framebuffer(null, shadowTex);

// ---- HDR target with MSAA, bloom chain ----
let W = 0, H = 0, hdrTex, hdrFb, msFb, bloom = [];
const SAMPLES = LOW || !cbf ? 0 : Math.min(4, gl.getParameter(gl.MAX_SAMPLES));
function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, LOW ? 1 : 2);
  const w = Math.max(2, Math.round(canvas.clientWidth * dpr)), h = Math.max(2, Math.round(canvas.clientHeight * dpr));
  if (w === W && h === H) return;
  W = canvas.width = w; H = canvas.height = h;
  hdrTex = texture(W, H, { float: !!cbf });
  const dTex = texture(W, H, { depth: true, filter: gl.NEAREST });
  hdrFb = framebuffer(hdrTex, dTex);
  if (SAMPLES) {
    msFb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, msFb);
    const c = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, c); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, SAMPLES, gl.RGBA16F, W, H);
    const d = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, d); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, SAMPLES, gl.DEPTH_COMPONENT24, W, H);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, c);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, d);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  bloom = [];
  let bw = W >> 1, bh = H >> 1;
  for (let i = 0; i < 5 && bw > 4 && bh > 4; i++) { const t = texture(bw, bh, { float: !!cbf }); bloom.push({ t, fb: framebuffer(t, null), w: bw, h: bh }); bw >>= 1; bh >>= 1; }
}

//==================================================================================================================
//                                                 SCENE STATE
//==================================================================================================================
const sun = { dir: nrm([0.55, 0.78, 0.42]), col: [3.3, 3.05, 2.7] };
const sky = { top: [0.36, 0.48, 0.66], horizon: [0.80, 0.82, 0.84], ground: [0.42, 0.40, 0.36] };
let layers = [{ clip: 'Idle', t: 0, w: 1 }];
let base = 'Idle';
let scroll = 0, simTime = 0, slow = false, paused = false;
const particles = [], cases = [];
let flash = 0, flashPos = [0, 0, 0], shake = 0;
const footState = {};

function play(name, fade = 0.45) {
  const clip = rig.clips[name]; if (!clip) return;
  if (clip.Loop) base = name;
  const top = layers[layers.length - 1];
  if (top.clip === name && clip.Loop) return;
  layers.push({ clip: name, t: 0, w: 0, fade });
  setActive();
}
function setActive() {
  document.querySelectorAll('[data-clip]').forEach((b) => b.classList.toggle('on', b.dataset.clip === layers[layers.length - 1].clip));
  const top = rig.clips[layers[layers.length - 1].clip];
  document.getElementById('clip').textContent = top.Name;
  document.getElementById('note').textContent = top.Note;
}

function emit(p) { if (particles.length < MAXP) particles.push(p); }
function shot(muzzle, axis) {
  flash = 1; flashPos = add(muzzle, sc(axis, 0.4)); shake = 1;
  // muzzle blast: forward cone, and the brake throws gas out sideways
  const side = nrm(cross(axis, [0, 1, 0]));
  for (let i = 0; i < 70; i++) {
    const lateral = i % 3 === 0 ? sc(side, (Math.random() < 0.5 ? -1 : 1) * (4 + Math.random() * 6)) : [0, 0, 0];
    const v = add(add(sc(axis, i % 3 === 0 ? 2 + Math.random() * 3 : 6 + Math.random() * 16), lateral), [(Math.random() - 0.5) * 2.5, (Math.random() - 0.2) * 2.2, (Math.random() - 0.5) * 2.5]);
    emit({ kind: 1, p: add(muzzle, sc(axis, -0.1)), v, age: 0, life: 2.4 + Math.random() * 2.6, size: 0.25 + Math.random() * 0.3, grow: 1.6 + Math.random() * 1.4, col: [0.62, 0.60, 0.57], a: 0.55, rot: Math.random() * 6, spin: (Math.random() - 0.5) * 1.5, drag: 1.6 });
  }
  for (let i = 0; i < 6; i++) emit({ kind: 0, p: add(muzzle, sc(axis, 0.25 + i * 0.32)), v: sc(axis, 2), age: 0, life: 0.07 + i * 0.012, size: 1.15 - i * 0.12, grow: 0.5, col: [6, 3.6, 1.4], a: 1, rot: Math.random() * 6, spin: 0, drag: 0, stretch: 1.6 });
  emit({ kind: 0, p: muzzle, v: [0, 0, 0], age: 0, life: 0.06, size: 1.9, grow: 0.3, col: [5, 3.2, 1.3], a: 1, rot: Math.random() * 6, spin: 0, drag: 0 });
  for (const s of [-1, 1]) emit({ kind: 0, p: add(muzzle, sc(side, 0.3 * s)), v: sc(side, s * 3), age: 0, life: 0.06, size: 0.8, grow: 0.4, col: [5, 3, 1.2], a: 1, rot: 0, spin: 0, drag: 0, stretch: 2.2 });
  // a spent case out of the ejection port
  const ej = side_.Eject;
  const port = rig.point(ej.Link, ej.Point), out = nrm(xdir(rig.by[ej.Link].W, ej.Axis));
  cases.push({ p: port, v: add(sc(out, 3.2 + Math.random()), [0, 1.5, 0]), q: [Math.random(), Math.random(), Math.random()], w: [8 + Math.random() * 6, 3, 11], age: 0, rest: false });
  if (cases.length > 14) cases.shift();
  for (let i = 0; i < 10; i++) emit({ kind: 1, p: port, v: add(sc(out, 1 + Math.random()), [(Math.random() - 0.5), Math.random(), (Math.random() - 0.5)]), age: 0, life: 1.2 + Math.random(), size: 0.12, grow: 1.0, col: [0.7, 0.68, 0.64], a: 0.4, rot: Math.random() * 6, spin: 0.5, drag: 2 });
}
const side_ = side;
function footfall(link) {
  const p = rig.point(link, rig.by[link].Origin);
  for (let i = 0; i < 26; i++) {
    const a = Math.random() * Math.PI * 2, s = 0.6 + Math.random() * 1.6;
    emit({ kind: 1, p: [p[0] + Math.cos(a) * 0.35, 0.05, p[2] + Math.sin(a) * 0.25], v: [Math.cos(a) * s, 0.25 + Math.random() * 0.6, Math.sin(a) * s], age: 0, life: 1.6 + Math.random() * 1.6, size: 0.18 + Math.random() * 0.18, grow: 1.4, col: [0.58, 0.53, 0.45], a: 0.38, rot: Math.random() * 6, spin: (Math.random() - 0.5), drag: 2.4, ground: true });
  }
  shake = Math.max(shake, 0.18);
}

//==================================================================================================================
//                                                    CAMERA
//==================================================================================================================
const cam = { yaw: -0.72, pitch: 0.12, dist: 13.5, target: [1.6, 2.7, 0], yawT: -0.72, pitchT: 0.12, distT: 13.5, targetT: [1.6, 2.7, 0], auto: false };
const SHOTS = {
  hero: { yaw: -0.72, pitch: 0.12, dist: 13.5, target: [1.6, 2.7, 0] },
  side: { yaw: -Math.PI / 2, pitch: 0.04, dist: 14.5, target: [2.0, 2.6, 0] },
  front: { yaw: 0.0, pitch: -0.02, dist: 11.0, target: [1.0, 2.6, 0] },
  rear: { yaw: 2.6, pitch: 0.18, dist: 11.0, target: [0.2, 2.8, 0] },
  gun: { yaw: -1.05, pitch: 0.16, dist: 5.2, target: [1.6, 3.2, -0.2] },
  feet: { yaw: -0.5, pitch: 0.05, dist: 5.5, target: [0.4, 0.6, 0] },
};
function setShot(k) { const s = SHOTS[k]; Object.assign(cam, { yawT: s.yaw, pitchT: s.pitch, distT: s.dist, targetT: s.target.slice() }); document.querySelectorAll('[data-cam]').forEach((b) => b.classList.toggle('on', b.dataset.cam === k)); }
let drag = null;
canvas.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY }; canvas.setPointerCapture(e.pointerId); });
canvas.addEventListener('pointermove', (e) => { if (!drag) return; cam.yawT -= (e.clientX - drag.x) * 0.006; cam.pitchT = clamp(cam.pitchT + (e.clientY - drag.y) * 0.004, -0.15, 1.2); drag = { x: e.clientX, y: e.clientY }; });
canvas.addEventListener('pointerup', () => { drag = null; });
canvas.addEventListener('wheel', (e) => { cam.distT = clamp(cam.distT * Math.exp(e.deltaY * 0.001), 3, 40); e.preventDefault(); }, { passive: false });

//==================================================================================================================
//                                                     UI
//==================================================================================================================
document.querySelectorAll('[data-clip]').forEach((b) => b.addEventListener('click', () => play(b.dataset.clip)));
document.querySelectorAll('[data-cam]').forEach((b) => b.addEventListener('click', () => setShot(b.dataset.cam)));
const btnSlow = document.getElementById('btn-slow'), btnPause = document.getElementById('btn-pause'), btnOrbit = document.getElementById('btn-orbit');
btnSlow.onclick = () => { slow = !slow; btnSlow.classList.toggle('on', slow); };
btnPause.onclick = () => { paused = !paused; btnPause.classList.toggle('on', paused); };
btnOrbit.onclick = () => { cam.auto = !cam.auto; btnOrbit.classList.toggle('on', cam.auto); };
const KEYS = { 1: 'Idle', 2: 'Walk', 3: 'Traverse', 4: 'Assault', f: 'Fire', g: 'Shields' };
addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (KEYS[k]) play(KEYS[k]);
  else if (k === 't') btnSlow.click();
  else if (k === ' ') { btnPause.click(); e.preventDefault(); }
  else if (k === 'o') btnOrbit.click();
  else if (k === 'h') document.body.classList.toggle('clean');
  else if (k === 'c') { const ks = Object.keys(SHOTS), cur = document.querySelector('[data-cam].on'); setShot(ks[(ks.indexOf(cur ? cur.dataset.cam : 'hero') + 1) % ks.length]); }
});
document.getElementById('tri').textContent = `${(triangles / 1000).toFixed(0)}k tris · ${rig.links.length} links`;

//==================================================================================================================
//                                                    UPDATE
//==================================================================================================================
function update(dt) {
  simTime += dt;
  // advance layers, fade in the newest, drop the ones fully covered; one-shots hand back to the base loop
  for (const L of layers) {
    const clip = rig.clips[L.clip], prev = L.t;
    L.t += dt;
    const shots = side.Shots[L.clip] || [];
    for (const s of shots) if (crossed(prev, L.t, s, clip) && L.w > 0.3) { const m = side.Muzzle; shot(rig.point(m.Link, m.Point), nrm(xdir(rig.by[m.Link].W, m.Axis))); }
    for (const f of (side.Footfalls[L.clip] || [])) if (crossed(prev, L.t, f.Time, clip) && L.w > 0.5) footfall(f.Link);
  }
  const top = layers[layers.length - 1];
  top.w = Math.min(1, top.w + dt / (top.fade || 0.45));
  if (top.w >= 1) layers = [top];
  const topClip = rig.clips[top.clip];
  if (!topClip.Loop && top.t >= topClip.Duration - 0.5 && !top.leaving) { top.leaving = true; play(base === top.clip ? 'Idle' : base, 0.5); }

  // blend
  const vals = {};
  let wsum = 0;
  for (let i = 0; i < layers.length; i++) {
    const L = layers[i], w = i === layers.length - 1 ? smooth(L.w) : 1;
    const s = rig.sample(rig.clips[L.clip], L.t);
    for (const k of Object.keys(vals)) vals[k] *= (1 - w);
    for (const k in s) vals[k] = (vals[k] || 0) + s[k] * w;
    wsum = w;
  }
  rig.pose(vals);
  rig.solveArms();
  rig.solveRams();

  // ground travels under the planted feet only while the walk carries weight
  const walkW = layers.reduce((acc, L, i) => L.clip === side.WalkClip ? (i === layers.length - 1 ? smooth(L.w) : 1 - smooth(layers[layers.length - 1].w)) : acc, 0);
  const speed = side.GroundSpeed * clamp(walkW, 0, 1);
  scroll += speed * dt;
  document.getElementById('speed').textContent = `${(speed * 3.6).toFixed(1)} km/h`;

  // particles
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i]; p.age += dt;
    if (p.age > p.life) { particles.splice(i, 1); continue; }
    const k = Math.exp(-p.drag * dt);
    p.v = sc(p.v, k); p.v[1] += (p.kind === 1 ? 0.35 : 0) * dt;
    p.p = add(p.p, sc(p.v, dt)); p.p[0] -= speed * dt * (p.ground ? 1 : 0.6);
    if (p.p[1] < 0.02) { p.p[1] = 0.02; p.v[1] = Math.abs(p.v[1]) * 0.2; }
    p.rot += p.spin * dt;
  }
  for (const c of cases) {
    c.age += dt;
    if (!c.rest) {
      c.v[1] -= 9.81 * dt; c.p = add(c.p, sc(c.v, dt));
      c.q = add(c.q, sc(c.w, dt));
      if (c.p[1] < 0.065) { c.p[1] = 0.065; c.v = [c.v[0] * 0.45, Math.abs(c.v[1]) * 0.32, c.v[2] * 0.45]; c.w = sc(c.w, 0.5); if (Math.abs(c.v[1]) < 0.4) { c.rest = true; c.q[0] = Math.PI / 2; c.q[2] = 0; } }
    }
    c.p[0] -= speed * dt;
  }
  flash = Math.max(0, flash - dt * 9);
  shake = Math.max(0, shake - dt * 3.2);
}
function crossed(a, b, t, clip) {
  if (clip.Loop) { const d = clip.Duration, A = a % d, B = b % d; return A <= B ? (t > A && t <= B) || (a === 0 && t === 0) : t > A || t <= B; }
  return a < t && b >= t;
}

//==================================================================================================================
//                                                    RENDER
//==================================================================================================================
function bindLighting(pr, view) {
  const u = pr.u;
  gl.uniform3fv(u.uCam, view.eye); gl.uniform3fv(u.uSunDir, sun.dir); gl.uniform3fv(u.uSunCol, sun.col);
  gl.uniform3fv(u.uSkyTop, sky.top); gl.uniform3fv(u.uSkyHorizon, sky.horizon); gl.uniform3fv(u.uGroundCol, sky.ground);
  gl.uniformMatrix4fv(u.uShadowVP, false, view.shadowVP); gl.uniform1f(u.uShadowTexel, 1 / SHR);
  gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, shadowTex); gl.uniform1i(u.uShadow, 7);
  gl.uniform3fv(u.uFlashPos, flashPos); const f = flash * flash * 60; gl.uniform3fv(u.uFlashCol, [f * 1.0, f * 0.62, f * 0.28]);
  gl.uniform1f(u.uFogDensity, 0.0065);
}
const ID = I4();
function drawMech(pr, depthOnly) {
  let last = null;
  for (const d of draws) {
    const M = d.link ? rig.by[d.link].W : ID;
    gl.uniformMatrix4fv(pr.u.uModel, false, M);
    if (!depthOnly) {
      if (last !== d.mat) {
        const m = d.mat; last = m;
        gl.uniform4fv(pr.u.uBase, m.base); gl.uniform1f(pr.u.uMetal, m.metal); gl.uniform1f(pr.u.uRough, m.rough);
        gl.uniform3fv(pr.u.uEmis, m.emis); gl.uniform1f(pr.u.uPaint, m.paint); gl.uniform1f(pr.u.uWear, m.wear);
        gl.uniform1f(pr.u.uEmisGain, m.name === 'TitanLens' ? 3.2 : m.name === 'WarningAmber' ? 2.2 : 1.0);
        if (m.base[3] < 1) { gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); } else gl.disable(gl.BLEND);
      }
      gl.uniform3fv(pr.u.uSeed, d.seed);
    }
    gl.bindVertexArray(d.vao);
    gl.drawElements(gl.TRIANGLES, d.count, d.type, 0);
  }
  gl.disable(gl.BLEND);
}
function caseMatrix(c) {
  const [a, b, g] = c.q, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), cg = Math.cos(g), sg = Math.sin(g);
  const m = I4();
  m[0] = cb * cg; m[1] = cb * sg; m[2] = -sb;
  m[4] = sa * sb * cg - ca * sg; m[5] = sa * sb * sg + ca * cg; m[6] = sa * cb;
  m[8] = ca * sb * cg + sa * sg; m[9] = ca * sb * sg - sa * cg; m[10] = ca * cb;
  m[12] = c.p[0]; m[13] = c.p[1]; m[14] = c.p[2];
  return m;
}
function drawCases(pr, depthOnly) {
  if (!cases.length) return;
  if (!depthOnly) { gl.uniform4fv(pr.u.uBase, brassMat.base); gl.uniform1f(pr.u.uMetal, 1); gl.uniform1f(pr.u.uRough, 0.3); gl.uniform3fv(pr.u.uEmis, [0, 0, 0]); gl.uniform1f(pr.u.uPaint, 0); gl.uniform1f(pr.u.uWear, 0.1); gl.uniform1f(pr.u.uEmisGain, 0); gl.uniform3fv(pr.u.uSeed, [0, 0, 0]); }
  gl.bindVertexArray(caseMesh.vao);
  for (const c of cases) { gl.uniformMatrix4fv(pr.u.uModel, false, caseMatrix(c)); gl.drawArrays(gl.TRIANGLES, 0, caseMesh.count); }
}
function fullscreen(pr) { gl.useProgram(pr.p); gl.bindVertexArray(triVao); }

let fpsAcc = 0, fpsN = 0, fpsT = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const t = now / 1000;
  const raw = Math.min(0.05, t - (frame.last || t)); frame.last = t;
  fpsAcc += raw; fpsN++;
  if (fpsAcc > 0.5) { document.getElementById('fps').textContent = `${Math.round(fpsN / fpsAcc)} fps`; fpsAcc = 0; fpsN = 0; }
  const dt = paused ? 0 : raw * (slow ? 0.25 : 1);
  update(dt);
  resize();

  // camera
  if (cam.auto && !drag) cam.yawT += raw * 0.12;
  const k = 1 - Math.exp(-raw * 4);
  cam.yaw += (cam.yawT - cam.yaw) * k; cam.pitch += (cam.pitchT - cam.pitch) * k; cam.dist += (cam.distT - cam.dist) * k;
  cam.target = cam.target.map((v, i) => v + (cam.targetT[i] - v) * k);
  const sh = shake * shake * 0.06;
  const tgt = add(cam.target, [(Math.random() - 0.5) * sh, (Math.random() - 0.5) * sh, (Math.random() - 0.5) * sh]);
  const eye = add(tgt, [Math.sin(cam.yaw) * Math.cos(cam.pitch) * cam.dist, Math.sin(cam.pitch) * cam.dist, Math.cos(cam.yaw) * Math.cos(cam.pitch) * cam.dist]);
  eye[1] = Math.max(eye[1], 0.25);
  const V = lookAt(eye, tgt, [0, 1, 0]);
  const Pm = perspective(0.62, W / H, 0.1, 600);
  const VP = mul(Pm, V);
  // sun shadow frustum around the walker
  const sc0 = [1.8, 2.6, 0];
  const sV = lookAt(add(sc0, sc(sun.dir, 30)), sc0, [0, 1, 0]);
  const shadowVP = mul(ortho(-7.5, 7.5, -7.5, 7.5, 1, 60), sV);
  const view = { eye, shadowVP };

  // shadow pass
  gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFb); gl.viewport(0, 0, SHR, SHR);
  gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.clear(gl.DEPTH_BUFFER_BIT);
  gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 3.0);
  gl.useProgram(P.depth.p); gl.uniformMatrix4fv(P.depth.u.uVP, false, shadowVP);
  drawMech(P.depth, true); drawCases(P.depth, true);
  gl.disable(gl.POLYGON_OFFSET_FILL);

  // main pass
  gl.bindFramebuffer(gl.FRAMEBUFFER, SAMPLES ? msFb : hdrFb); gl.viewport(0, 0, W, H);
  gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK);
  gl.useProgram(P.mesh.p); bindLighting(P.mesh, view); gl.uniformMatrix4fv(P.mesh.u.uVP, false, VP);
  drawMech(P.mesh, false); drawCases(P.mesh, false);
  gl.disable(gl.CULL_FACE);
  gl.useProgram(P.ground.p); bindLighting(P.ground, view); gl.uniformMatrix4fv(P.ground.u.uVP, false, VP); gl.uniform1f(P.ground.u.uScroll, scroll);
  gl.bindVertexArray(groundVao); gl.drawArrays(gl.TRIANGLES, 0, 6);
  gl.depthFunc(gl.LEQUAL);
  fullscreen(P.sky); bindLighting(P.sky, view); gl.uniformMatrix4fv(P.sky.u.uInvVP, false, invert(VP)); gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.depthFunc(gl.LESS);

  // particles: smoke/dust with premultiplied alpha, flashes additive
  if (particles.length) {
    const camRight = [V[0], V[4], V[8]], camUp = [V[1], V[5], V[9]], camFwd = [-V[2], -V[6], -V[10]];
    const list = particles.slice().sort((a, b) => dot(sub(b.p, eye), camFwd) - dot(sub(a.p, eye), camFwd));
    let n = 0;
    for (const p of list) {
      const life = p.age / p.life, o = n * 12;
      const fade = p.kind === 0 ? 1 - life : Math.min(1, p.age * 6) * (1 - life) * (1 - life);
      fxData.set([p.p[0], p.p[1], p.p[2], p.size * (1 + p.grow * life * (p.kind ? 2.2 : 1)), p.col[0], p.col[1], p.col[2], p.a * fade, p.rot, p.stretch || 1, p.kind, p.age], o);
      n++;
    }
    gl.useProgram(P.fx.p); gl.uniformMatrix4fv(P.fx.u.uVP, false, VP); gl.uniform3fv(P.fx.u.uCamRight, camRight); gl.uniform3fv(P.fx.u.uCamUp, camUp);
    gl.bindBuffer(gl.ARRAY_BUFFER, fxBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, fxData, 0, n * 12);
    gl.bindVertexArray(fxVao); gl.enable(gl.BLEND); gl.depthMask(false);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, n);
    gl.depthMask(true); gl.disable(gl.BLEND);
  }

  if (SAMPLES) {
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, msFb); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, hdrFb);
    gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, gl.COLOR_BUFFER_BIT, gl.NEAREST);
  }
  gl.disable(gl.DEPTH_TEST);

  // bloom
  if (bloom.length) {
    fullscreen(P.bright); gl.bindFramebuffer(gl.FRAMEBUFFER, bloom[0].fb); gl.viewport(0, 0, bloom[0].w, bloom[0].h);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, hdrTex); gl.uniform1i(P.bright.u.uSrc, 0); gl.uniform1f(P.bright.u.uThreshold, 1.4);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    fullscreen(P.down);
    for (let i = 1; i < bloom.length; i++) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, bloom[i].fb); gl.viewport(0, 0, bloom[i].w, bloom[i].h);
      gl.bindTexture(gl.TEXTURE_2D, bloom[i - 1].t); gl.uniform1i(P.down.u.uSrc, 0); gl.uniform2f(P.down.u.uTexel, 1 / bloom[i - 1].w, 1 / bloom[i - 1].h);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    fullscreen(P.up); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    for (let i = bloom.length - 2; i >= 0; i--) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, bloom[i].fb); gl.viewport(0, 0, bloom[i].w, bloom[i].h);
      gl.bindTexture(gl.TEXTURE_2D, bloom[i + 1].t); gl.uniform1i(P.up.u.uSrc, 0); gl.uniform2f(P.up.u.uTexel, 1 / bloom[i + 1].w, 1 / bloom[i + 1].h);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.disable(gl.BLEND);
  }
  fullscreen(P.comp); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H);
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, hdrTex); gl.uniform1i(P.comp.u.uSrc, 0);
  gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, bloom.length ? bloom[0].t : hdrTex); gl.uniform1i(P.comp.u.uBloom, 1);
  gl.uniform1f(P.comp.u.uExposure, 0.62); gl.uniform1f(P.comp.u.uTime, t % 100); gl.uniform1f(P.comp.u.uBloomGain, bloom.length ? 0.22 : 0);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.enable(gl.DEPTH_TEST);
  if (!frame.ready) { frame.ready = true; loading.classList.add('done'); window.__titanReady = true; }
}

// QA hooks: ?clip=Walk&t=1.2&cam=side&static freezes a pose for screenshots
window.TITAN = { rig, play, setShot, shot: () => play('Fire') };
if (qs.get('cam')) setShot(qs.get('cam'));
if (qs.get('clip')) { layers = [{ clip: qs.get('clip'), t: parseFloat(qs.get('t') || '0'), w: 1 }]; base = rig.clips[qs.get('clip')].Loop ? qs.get('clip') : 'Idle'; }
if (qs.has('static')) paused = true;
setActive();
Object.assign(cam, { yaw: cam.yawT, pitch: cam.pitchT, dist: cam.distT, target: cam.targetT.slice() });
requestAnimationFrame(frame);
