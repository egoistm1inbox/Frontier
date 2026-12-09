// Interactive 3D schematic for the mech-hyena blockout. Raw WebGL2 + an SVG annotation layer.
// URL modes: ?sheet=ortho|rig|parts (blueprint sheets) · ?ref=front|right|top|back (scale-exact Blender reference images)
import { program, mesh, target } from '../../levels/undersea/gl.js';
import { m4, v3 } from '../../levels/undersea/math.js';
import { M, T, R, pt } from '../../levels/serpent/xf.js';
import { Geo } from '../../levels/undersea/gl.js';
import { JOINTS, JMAP, PARTS, MATS, POSES } from './rig.js';

const qs = new URLSearchParams(location.search);
const SHEET = qs.get('sheet'), REF = qs.get('ref');
document.body.classList.toggle('sheet', !!(SHEET || REF));
const canvas = document.getElementById('view'), svg = document.getElementById('ann');
const gl = canvas.getContext('webgl2', { antialias: true, preserveDrawingBuffer: true });

// ---- shaders ----
const VS = `#version 300 es
layout(location = 0) in vec3 aPos; layout(location = 1) in vec3 aNrm;
uniform mat4 uVP, uM; uniform float uLine;
out vec3 vN; out vec3 vP;
void main() {
  vec3 n = normalize(mat3(uM) * aNrm);
  vec4 w = uM * vec4(aPos, 1.0); w.xyz += n * uLine;
  vN = n; vP = w.xyz; gl_Position = uVP * w;
}`;
const FS = `#version 300 es
precision highp float;
in vec3 vN; in vec3 vP;
uniform vec3 uCol; uniform float uGlow, uSel, uFlat, uDim; uniform vec3 uViewDir;
out vec4 o;
void main() {
  if (uFlat > 0.5) { o = vec4(uCol, 1.0); return; }
  vec3 N = normalize(vN); if (!gl_FrontFacing) N = -N;
  vec3 Lk = normalize(vec3(0.45, 0.8, 0.55)), Lf = normalize(vec3(-0.6, 0.3, -0.4));
  float d = max(dot(N, Lk), 0.0) * 0.62 + max(dot(N, Lf), 0.0) * 0.18 + 0.32 + 0.12 * N.y;
  float rim = pow(1.0 - abs(dot(N, -uViewDir)), 3.0) * 0.18;
  vec3 c = uCol * d + rim;
  c = mix(c, uCol * 1.15 + 0.15, uGlow);
  c = mix(c, vec3(1.0, 0.55, 0.15), uSel * 0.55);
  c = mix(c, vec3(0.5, 0.6, 0.7), uDim * 0.6);
  o = vec4(c, 1.0);
}`;
const prog = program(gl, VS, FS, 'part');
const GVS = `#version 300 es
layout(location = 0) in vec3 aPos; uniform mat4 uVP; void main() { gl_Position = uVP * vec4(aPos, 1.0); }`;
const GFS = `#version 300 es
precision mediump float; uniform vec4 uCol; out vec4 o; void main() { o = uCol; }`;
const gprog = program(gl, GVS, GFS, 'grid');

// ---- meshes ----
const parts = PARTS.map((p, i) => ({ ...p, id: i, gl: p.geo.build(gl), color: MATS[p.mat].color, glow: p.mat.startsWith('glow') ? 1 : 0 }));
const grid = (() => {
  const g = new Geo(); let n = 0;
  for (let i = -30; i <= 30; i++) { const v = i * 0.1; g.vert([v, 0, -3], [0, 0, 0]); g.vert([v, 0, 3], [0, 0, 0]); g.vert([-3, 0, v], [0, 0, 0]); g.vert([3, 0, v], [0, 0, 0]); g.i.push(n, n + 1, n + 2, n + 3); n += 4; }
  return g.build(gl);
})();

// ---- pose / FK ----
const state = { pose: 'neutral', explode: 0, explodeT: 0, joints: true, labels: true, gridOn: true, sel: null, view: 'persp', test: false, t: 0 };
const cam = { yaw: -2.25, pitch: 0.28, dist: 5.0, target: [0, 0.95, 0.2] };
let world = {};
function solve() {
  const pose = POSES[state.pose] || {}, out = {};
  const off = {};
  for (const j of JOINTS) {
    let r = pose[j.name] || {};
    if (state.test && j.rot) {
      r = {}; let k = 0;
      for (const ax of ['x', 'y', 'z']) if (j.rot[ax]) { const [a, b] = j.rot[ax]; r[ax] = (a + b) / 2 + (b - a) / 2 * Math.sin(state.t * 1.6 + JOINTS.indexOf(j) * 0.7 + k++ * 1.9); }
    }
    const rad = (v) => ((v || 0) * Math.PI) / 180;
    const pp = j.parent ? JMAP[j.parent].pos : [0, 0, 0];
    const local = M(T(j.pos[0] - pp[0], j.pos[1] - pp[1], j.pos[2] - pp[2]), R(rad(r.x), rad(r.y), rad(r.z)));
    out[j.name] = j.parent ? M(out[j.parent], local) : local;
    off[j.name] = j.parent ? v3.add(off[j.parent], v3.scale(v3.sub(j.pos, pp), state.explodeT * 0.55)) : [0, 0, 0];
  }
  world = {};
  for (const j of JOINTS) world[j.name] = { W: M(T(...off[j.name]), out[j.name]), P: pt(M(T(...off[j.name]), out[j.name]), [0, 0, 0]) };
}

// ---- views ----
const ORTHO = {
  front: { eye: [0, 0, 10], up: [0, 1, 0], label: 'FRONT', blender: 'Numpad 1' },
  right: { eye: [10, 0, 0], up: [0, 1, 0], label: 'RIGHT  (left flank, nose left)', blender: 'Numpad 3' },
  top: { eye: [0, 10, 0], up: [0, 0, -1], label: 'TOP  (nose down)', blender: 'Numpad 7' },
  back: { eye: [0, 0, -10], up: [0, 1, 0], label: 'BACK', blender: 'Ctrl + Numpad 1' },
  topSide: { eye: [0, 10, 0], up: [-1, 0, 0], label: 'TOP  (aligned with side view)', blender: '' },
};
function viewMatrix(v, w, h, ppm, centre) {
  if (v === 'persp') {
    const cp = Math.cos(cam.pitch), eye = v3.add(cam.target, [Math.sin(cam.yaw) * cp * cam.dist, Math.sin(cam.pitch) * cam.dist, Math.cos(cam.yaw) * cp * cam.dist]);
    return { VP: m4.multiply(m4.perspective(0.7, w / h, 0.05, 100), m4.lookAt(eye, cam.target, [0, 1, 0])), dir: v3.norm(v3.sub(cam.target, eye)), eye };
  }
  const o = ORTHO[v], hw = w / 2 / ppm, hh = h / 2 / ppm;
  const tgt = centre, eye = v3.add(tgt, o.eye);
  const P = new Float32Array(16); P[0] = 1 / hw; P[5] = 1 / hh; P[10] = -2 / 40; P[14] = -0; P[15] = 1;
  return { VP: m4.multiply(P, m4.lookAt(eye, tgt, o.up)), dir: v3.norm(v3.scale(o.eye, -1)), eye, ortho: o };
}
const project = (VP, p, vp) => {
  const x = VP[0] * p[0] + VP[4] * p[1] + VP[8] * p[2] + VP[12], y = VP[1] * p[0] + VP[5] * p[1] + VP[9] * p[2] + VP[13], w = VP[3] * p[0] + VP[7] * p[1] + VP[11] * p[2] + VP[15];
  return [vp.x + (x / w * 0.5 + 0.5) * vp.w, vp.y + (1 - (y / w * 0.5 + 0.5)) * vp.h];
};

// ---- drawing ----
const BG = REF ? [0.92, 0.94, 0.96] : [0.055, 0.13, 0.215];
function drawScene(vp, V, ppm, opts = {}) {
  const dpr = canvas.width / canvas.clientWidth;
  gl.viewport(vp.x * dpr, canvas.height - (vp.y + vp.h) * dpr, vp.w * dpr, vp.h * dpr);
  gl.scissor(vp.x * dpr, canvas.height - (vp.y + vp.h) * dpr, vp.w * dpr, vp.h * dpr);
  gl.enable(gl.SCISSOR_TEST); gl.clear(gl.DEPTH_BUFFER_BIT);
  if (state.gridOn && !V.ortho) { gprog.use({ uVP: V.VP, uCol: [0.4, 0.6, 0.8, 0.35] }); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); grid.draw(gl.LINES); gl.disable(gl.BLEND); }
  const linePx = opts.line ?? 1.6;
  const lineW = V.ortho ? linePx / ppm : 0.006 * cam.dist / 5;
  prog.use({ uVP: V.VP, uViewDir: V.dir });
  gl.enable(gl.CULL_FACE);
  for (const p of parts) {
    const j = world[p.joint], uM = M(j.W, T(-JMAP[p.joint].pos[0], -JMAP[p.joint].pos[1], -JMAP[p.joint].pos[2]));
    const sel = state.sel && (state.sel === p.joint || state.sel === p.name) ? 1 : 0;
    const dim = state.sel && !sel ? 0.35 : 0;
    gl.cullFace(gl.FRONT); prog.set({ uM, uLine: lineW, uFlat: 1, uCol: REF ? [0.1, 0.12, 0.16] : [0.02, 0.05, 0.09] }); p.gl.draw();
    gl.cullFace(gl.BACK); prog.set({ uM, uLine: 0, uFlat: 0, uCol: p.color, uGlow: p.glow, uSel: sel, uDim: dim }); p.gl.draw();
  }
  gl.disable(gl.CULL_FACE); gl.disable(gl.SCISSOR_TEST);
}

// SVG helpers
const NS = 'http://www.w3.org/2000/svg';
const el = (tag, attrs, parent = svg) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); parent.appendChild(e); return e; };
const txt = (x, y, s, attrs = {}) => { const e = el('text', { x, y, ...attrs }); e.textContent = s; return e; };
const COL = { ann: REF ? '#24405e' : '#9fd8ff', faint: REF ? 'rgba(40,70,100,.18)' : 'rgba(120,180,240,.13)', major: REF ? 'rgba(40,70,100,.35)' : 'rgba(120,180,240,.28)', joint: '#ffb347', text: REF ? '#24405e' : '#e6f3ff' };

function gridSVG(vp, V, ppm) {
  if (!state.gridOn) return;
  const g = el('g', {});
  const c = project(V.VP, [0, 0, 0], vp);              // world origin on screen
  const step = 0.1 * ppm;
  for (let k = -60; k <= 60; k++) {
    const x = c[0] + k * step, y = c[1] + k * step, major = k % 5 === 0;
    const st = major ? COL.major : COL.faint;
    if (x >= vp.x && x <= vp.x + vp.w) el('line', { x1: x, y1: vp.y, x2: x, y2: vp.y + vp.h, stroke: st, 'stroke-width': major ? 1 : 0.6 }, g);
    if (y >= vp.y && y <= vp.y + vp.h) el('line', { x1: vp.x, y1: y, x2: vp.x + vp.w, y2: y, stroke: st, 'stroke-width': major ? 1 : 0.6 }, g);
  }
  if (V.ortho && V.ortho.up[1] === 1) el('line', { x1: vp.x, y1: c[1], x2: vp.x + vp.w, y2: c[1], stroke: COL.ann, 'stroke-width': 1.5 }, g);
}

function jointsSVG(vp, V, filter = () => true, labels = state.labels, side = null) {
  if (!state.joints) return;
  const g = el('g', {}), pts = [];
  for (const j of JOINTS) {
    if (j.name === 'root' || !filter(j)) continue;
    const p = project(V.VP, world[j.name].P, vp);
    if (j.parent && j.parent !== 'root') { const q = project(V.VP, world[j.parent].P, vp); el('line', { x1: q[0], y1: q[1], x2: p[0], y2: p[1], stroke: COL.joint, 'stroke-width': 1.4, 'stroke-dasharray': '4 3', opacity: 0.85 }, g); }
    pts.push({ j, p });
  }
  for (const { j, p } of pts) {
    const sel = state.sel === j.name;
    el('circle', { cx: p[0], cy: p[1], r: sel ? 7 : 5, fill: sel ? '#ff8a3d' : 'rgba(255,179,71,.25)', stroke: COL.joint, 'stroke-width': 1.6 }, g);
    el('line', { x1: p[0] - 3, y1: p[1], x2: p[0] + 3, y2: p[1], stroke: COL.joint, 'stroke-width': 1 }, g);
    el('line', { x1: p[0], y1: p[1] - 3, x2: p[0], y2: p[1] + 3, stroke: COL.joint, 'stroke-width': 1 }, g);
  }
  if (!labels) return;
  // margin labels with leader lines (no overlaps)
  const left = [], right = [];
  for (const it of pts) (side ? side(it) : it.p[0] < vp.x + vp.w / 2) ? left.push(it) : right.push(it);
  const place = (arr, x, anchor) => {
    arr.sort((a, b) => a.p[1] - b.p[1]);
    const gap = 15.5; let y = vp.y + 26;
    const ys = arr.map((it) => (y = Math.max(y + gap, it.p[1]) - 0, y)); y = vp.y + vp.h - 10;
    for (let i = arr.length - 1; i >= 0; i--) { ys[i] = Math.min(ys[i], y); y = ys[i] - gap; }
    arr.forEach((it, i) => {
      el('polyline', { points: `${it.p[0]},${it.p[1]} ${x + (anchor === 'end' ? 10 : -10)},${ys[i]} ${x},${ys[i]}`, fill: 'none', stroke: 'rgba(255,179,71,.55)', 'stroke-width': 0.9 }, g);
      txt(x + (anchor === 'end' ? -4 : 4), ys[i] + 4, it.j.name, { fill: COL.text, 'font-size': 12, 'text-anchor': anchor, 'font-family': 'ui-monospace, Menlo, Consolas, monospace' });
    });
  };
  place(left, vp.x + 150, 'end'); place(right, vp.x + vp.w - 150, 'start');
}

function dim(vp, V, a, b, offPx, label, vertical) {
  const p = project(V.VP, a, vp), q = project(V.VP, b, vp), g = el('g', {});
  let p1, q1;
  if (vertical) { const x = Math.max(p[0], q[0]) + offPx; p1 = [x, p[1]]; q1 = [x, q[1]]; el('line', { x1: p[0], y1: p[1], x2: x + 6 * Math.sign(offPx), y2: p[1], stroke: COL.ann, 'stroke-width': 0.6, opacity: 0.6 }, g); el('line', { x1: q[0], y1: q[1], x2: x + 6 * Math.sign(offPx), y2: q[1], stroke: COL.ann, 'stroke-width': 0.6, opacity: 0.6 }, g); }
  else { const y = Math.max(p[1], q[1]) + offPx; p1 = [p[0], y]; q1 = [q[0], y]; el('line', { x1: p[0], y1: p[1], x2: p[0], y2: y + 6, stroke: COL.ann, 'stroke-width': 0.6, opacity: 0.6 }, g); el('line', { x1: q[0], y1: q[1], x2: q[0], y2: y + 6, stroke: COL.ann, 'stroke-width': 0.6, opacity: 0.6 }, g); }
  el('line', { x1: p1[0], y1: p1[1], x2: q1[0], y2: q1[1], stroke: COL.ann, 'stroke-width': 1.2, 'marker-start': 'url(#arr)', 'marker-end': 'url(#arr)' }, g);
  const mx = (p1[0] + q1[0]) / 2, my = (p1[1] + q1[1]) / 2;
  const t = txt(mx + (vertical ? 8 * Math.sign(offPx) : 0), my + (vertical ? 4 : -6), label, { fill: COL.text, 'font-size': 12.5, 'text-anchor': vertical ? (offPx > 0 ? 'start' : 'end') : 'middle', 'font-weight': 600 });
  return t;
}

// key measurements from the actual blockout geometry
const bbox = (names) => {
  const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
  for (const p of PARTS) if (!names || names.includes(p.name)) for (let i = 0; i < p.geo.v.length; i += 9) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], p.geo.v[i + k]); mx[k] = Math.max(mx[k], p.geo.v[i + k]); }
  return { mn, mx };
};
const B = { all: bbox(), chest: bbox(['chest_shell']), pelvis: bbox(['pelvis_shell']), head: bbox(['helmet', 'snout', 'nose']), ears: bbox(['ear_L', 'ear_R']), fins: bbox(PARTS.filter((p) => p.name.startsWith('fin_')).map((p) => p.name)), hips: bbox(['hip_drums']) };
const m = (v) => `${v.toFixed(2)} m`;

function frameLabel(vp, title, sub) {
  txt(vp.x + 14, vp.y + 22, title, { fill: COL.text, 'font-size': 14, 'font-weight': 700, 'letter-spacing': '.08em' });
  if (sub) txt(vp.x + 14, vp.y + 40, sub, { fill: COL.ann, 'font-size': 11.5 });
  el('rect', { x: vp.x + 0.5, y: vp.y + 0.5, width: vp.w - 1, height: vp.h - 1, fill: 'none', stroke: COL.major, 'stroke-width': 1 });
}

function orthoDims(v, vp, V) {
  const a = B.all;
  if (v === 'right') {
    dim(vp, V, [0, 0, a.mx[2]], [0, 0, a.mn[2]], 34, `overall length ${m(a.mx[2] - a.mn[2])}`);
    dim(vp, V, [0, 0, B.head.mn[2]], [0, 0, B.head.mx[2]], 58, `head ${m(B.head.mx[2] - B.head.mn[2])}`);
    dim(vp, V, [0, 0, 0.42], [0, B.chest.mx[1], 0.42], -230, `withers ${m(B.chest.mx[1])}`, true);
    dim(vp, V, [0, 0, -0.78], [0, B.pelvis.mx[1], -0.78], 210, `hip top ${m(B.pelvis.mx[1])}`, true);
    dim(vp, V, [0, 0, 0.3], [0, B.fins.mx[1], 0.3], -330, `fin tip ${m(B.fins.mx[1])}`, true);
  } else if (v === 'front') {
    dim(vp, V, [a.mx[0], 0, 0], [a.mn[0], 0, 0], 34, `overall width ${m(a.mx[0] - a.mn[0])}`);
    dim(vp, V, [0, 0, 0], [0, B.ears.mx[1], 0], 170, `ear tips ${m(B.ears.mx[1])}`, true);
    dim(vp, V, [B.head.mx[0], B.ears.mx[1], 0], [B.head.mn[0], B.ears.mx[1], 0], -20, `head ${m(B.head.mx[0] - B.head.mn[0])}`);
    dim(vp, V, [B.chest.mx[0], B.chest.mx[1], 0], [B.chest.mn[0], B.chest.mx[1], 0], -175, `chest ${m(B.chest.mx[0] - B.chest.mn[0])}`);
  } else if (v === 'back') {
    dim(vp, V, [B.hips.mx[0], 0, 0], [B.hips.mn[0], 0, 0], 34, `hip drums ${m(B.hips.mx[0] - B.hips.mn[0])}`);
  }
}

// ---- layout & render ----
let W = 0, H = 0;
function resize() {
  const dpr = Math.min(devicePixelRatio || 1, REF || SHEET ? 1 : 2);
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (w * dpr === W && h * dpr === H) return; W = canvas.width = w * dpr; H = canvas.height = h * dpr;
  svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
}
function render() {
  resize(); solve();
  const w = canvas.clientWidth, h = canvas.clientHeight;
  gl.clearColor(...BG, 1); gl.viewport(0, 0, W, H); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST);
  svg.innerHTML = '<defs><marker id="arr" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 1 L10 5 L0 9 z" fill="' + COL.ann + '"/></marker></defs>';
  if (REF) {
    const ppm = w / 4.0, centre = { front: [0, 1, 0], back: [0, 1, 0], right: [0, 1, 0.2], top: [0, 0, 0.2] }[REF];
    const vp = { x: 0, y: 0, w, h }, V = viewMatrix(REF, w, h, ppm, centre);
    gridSVG(vp, V, ppm); drawScene(vp, V, ppm, { line: 2 });
    txt(16, h - 16, `Frontier mech-hyena · ${REF.toUpperCase()} reference · image = 4.00 m wide · 0.1 m grid · centre ${REF === 'top' ? 'X 0, Y −0.20' : REF === 'right' ? 'Y −0.20, Z 1.00' : 'X 0, Z 1.00'} (Blender)`, { fill: COL.text, 'font-size': 18 });
    return;
  }
  if (SHEET) return renderSheet(w, h);
  const vp = { x: 0, y: 0, w, h };
  if (state.view === 'persp') { const V = viewMatrix('persp', w, h); drawScene(vp, V, 0); jointsSVG(vp, V, () => true, false); }
  else {
    const ppm = Math.min(w / 4.4, h / 2.6) * cam.zoom, centre = { front: [0, 1, 0], back: [0, 1, 0], right: [0, 1, 0.2], top: [0, 0, 0.2] }[state.view];
    const V = viewMatrix(state.view, w, h, ppm, centre); gridSVG(vp, V, ppm); drawScene(vp, V, ppm); jointsSVG(vp, V, () => true, state.labels);
    orthoDims(state.view, vp, V);
  }
}
cam.zoom = 1;

function renderSheet(w, h) {
  const pad = 18, head = 64;
  const title = { ortho: 'ORTHOGRAPHIC VIEWS · neutral modelling stance', rig: 'RIG · joint pivots & hierarchy', parts: 'PARTS · exploded by joint' }[SHEET];
  txt(pad, 34, 'FRONTIER  ·  MECH HYENA  ·  MODELLING SCHEMATIC', { fill: COL.text, 'font-size': 20, 'font-weight': 700, 'letter-spacing': '.1em' });
  txt(pad, 54, `${title}   —   metres · glTF +Y up, +Z forward · Blender: faces −Y, Z up · +X = hyena's LEFT · grid 0.1 m (major 0.5 m)`, { fill: COL.ann, 'font-size': 13 });
  if (SHEET === 'ortho') {
    const ppm = 205, cw = (w - pad * 3), colA = Math.round(cw * 0.62), colB = cw - colA, rowA = Math.round((h - head - pad * 3) * 0.56), rowB = h - head - pad * 3 - rowA;
    const views = [
      ['right', { x: pad, y: head, w: colA, h: rowA }, [0, 1.0, 0.2], 'RIGHT VIEW  (Blender Numpad 3 · left flank, nose left)'],
      ['front', { x: pad * 2 + colA, y: head, w: colB, h: rowA }, [0, 1.0, 0], 'FRONT VIEW  (Numpad 1)'],
      ['topSide', { x: pad, y: head + rowA + pad, w: colA, h: rowB }, [0, 0, 0.2], 'TOP VIEW  (rotated to align with the side view; Blender Numpad 7 shows nose down)'],
      ['back', { x: pad * 2 + colA, y: head + rowA + pad, w: colB, h: rowB }, [0, 1.0, 0], 'BACK VIEW  (Ctrl + Numpad 1)'],
    ];
    for (const [v, vp, c, label] of views) {
      const V = viewMatrix(v, vp.w, vp.h, ppm, c); gridSVG(vp, V, ppm); drawScene(vp, V, ppm); state.joints && jointsSVG(vp, V, () => true, false); orthoDims(v, vp, V); frameLabel(vp, label);
    }
    legend(w - 300, h - 20 - Object.keys(MATS).length * 19 - 26);
  } else if (SHEET === 'rig') {
    const ppm = 330, cw = w - pad * 3, colA = Math.round(cw * 0.64), colB = cw - colA, vh = h - head - pad * 2;
    const a = { x: pad, y: head, w: colA, h: vh }, b = { x: pad * 2 + colA, y: head, w: colB, h: vh };
    const V1 = viewMatrix('right', a.w, a.h, ppm, [0, 1.0, 0.2]); gridSVG(a, V1, ppm); drawScene(a, V1, ppm);
    jointsSVG(a, V1, (j) => j.pos[0] >= 0, true, (it) => it.j.pos[2] > 0.2);
    frameLabel(a, 'RIGHT VIEW · centre + LEFT-side joints (R side mirrors X)', 'Circle = pivot = object origin. Dashed = parent link. Every rest rotation is zero.');
    const ppm2 = 330, V2 = viewMatrix('front', b.w, b.h, ppm2, [0, 1.0, 0]); gridSVG(b, V2, ppm2); drawScene(b, V2, ppm2);
    jointsSVG(b, V2, (j) => j.pos[0] >= 0 && !j.name.startsWith('fin') && !j.name.startsWith('tail'), true, (it) => it.j.pos[0] < 0.01);
    frameLabel(b, 'FRONT VIEW · centre (left labels) + LEFT side (right labels)');
  } else {
    state.explodeT = 1; solve();
    const vp = { x: pad, y: head, w: w - pad * 2, h: h - head - pad };
    cam.yaw = 1.05; cam.pitch = 0.28; cam.dist = 6.2; cam.target = [0, 1.1, 0.1];
    const V = viewMatrix('persp', vp.w, vp.h); drawScene(vp, V, 0);
    jointsSVG(vp, V, (j) => j.pos[0] >= -0.001, true);
    frameLabel(vp, 'EXPLODED · each joint pushed out along its bone · one object group per joint, origin at the pivot', 'Material colours = the 7 required slots');
    legend(w - 300, h - 30 - Object.keys(MATS).length * 19 - 26);
  }
}
function legend(x, y) {
  const g = el('g', {});
  el('rect', { x: x - 12, y: y - 22, width: 290, height: Object.keys(MATS).length * 19 + 34, fill: 'rgba(5,15,28,.75)', stroke: COL.major, rx: 6 }, g);
  txt(x, y - 4, 'MATERIAL SLOTS', { fill: COL.text, 'font-size': 12, 'font-weight': 700, 'letter-spacing': '.08em' });
  Object.entries(MATS).forEach(([n, mt], i) => {
    const yy = y + 14 + i * 19;
    el('rect', { x, y: yy - 10, width: 22, height: 12, rx: 2, fill: `rgb(${mt.color.map((c) => Math.round(c * 255)).join(',')})`, stroke: '#000' }, g);
    txt(x + 30, yy, n, { fill: COL.text, 'font-size': 12, 'font-family': 'ui-monospace, Menlo, Consolas, monospace' });
  });
}

// ---- picking (id render) ----
let pickT = null;
function pick(cx, cy) {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (!pickT || pickT.w !== W || pickT.h !== H) pickT = target(gl, W, H, { depth: true });
  gl.bindFramebuffer(gl.FRAMEBUFFER, pickT.fb); gl.viewport(0, 0, W, H); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  let V;
  if (state.view === 'persp') V = viewMatrix('persp', w, h);
  else V = viewMatrix(state.view, w, h, Math.min(w / 4.4, h / 2.6) * cam.zoom, { front: [0, 1, 0], back: [0, 1, 0], right: [0, 1, 0.2], top: [0, 0, 0.2] }[state.view]);
  prog.use({ uVP: V.VP, uViewDir: V.dir, uLine: 0, uFlat: 1 });
  for (const p of parts) {
    const j = world[p.joint], uM = M(j.W, T(-JMAP[p.joint].pos[0], -JMAP[p.joint].pos[1], -JMAP[p.joint].pos[2]));
    prog.set({ uM, uCol: [((p.id + 1) & 255) / 255, ((p.id + 1) >> 8) / 255, 0] }); p.gl.draw();
  }
  const px = new Uint8Array(4), dpr = W / w;
  gl.readPixels(Math.round(cx * dpr), Math.round(H - cy * dpr), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  const id = px[0] + px[1] * 256 - 1;
  return id >= 0 ? parts[id] : null;
}

// ---- UI ----
function info() {
  const box = document.getElementById('info'); if (!box) return;
  const j = state.sel && JMAP[state.sel];
  if (!j) { box.innerHTML = '<p class="dim">Click a part (or a joint in the list) to see its pivot, parent and rotation range.</p>'; return; }
  const f = (v) => v.toFixed(3);
  const ps = PARTS.filter((p) => p.joint === j.name);
  box.innerHTML = `<b class="mono">${j.name}</b><div class="dim">parent <span class="mono">${j.parent || '—'}</span></div>
    <table><tr><td>Blender XYZ</td><td class="mono">${f(j.pos[0])}, ${f(-j.pos[2])}, ${f(j.pos[1])}</td></tr><tr><td>glTF XYZ</td><td class="mono">${j.pos.map(f).join(', ')}</td></tr>
    <tr><td>Rotation</td><td class="mono">${Object.entries(j.rot).map(([k, [a, b]]) => `${k.toUpperCase()} ${a}…${b}°`).join('<br>') || '—'}</td></tr></table>
    ${j.note ? `<p>${j.note}</p>` : ''}<div class="dim">Parts</div><div class="mono small">${ps.map((p) => `M_${p.name} <i>${p.mat}</i>`).join('<br>') || '—'}</div>`;
}
function tree() {
  const ul = document.getElementById('tree'); if (!ul) return;
  const depth = (j) => (j.parent ? depth(JMAP[j.parent]) + 1 : 0);
  ul.innerHTML = JOINTS.map((j) => `<li data-j="${j.name}" style="padding-left:${depth(j) * 10 + 6}px" class="${state.sel === j.name ? 'on' : ''}">${j.name}</li>`).join('');
  ul.querySelectorAll('li').forEach((li) => li.addEventListener('click', () => { state.sel = state.sel === li.dataset.j ? null : li.dataset.j; tree(); info(); }));
}
if (!SHEET && !REF) {
  let drag = null, moved = false;
  canvas.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY }; moved = false; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y; if (Math.abs(dx) + Math.abs(dy) > 3) moved = true;
    if (state.view === 'persp') { cam.yaw -= dx * 0.008; cam.pitch = Math.max(-1.2, Math.min(1.4, cam.pitch + dy * 0.006)); }
    drag = { x: e.clientX, y: e.clientY };
  });
  canvas.addEventListener('pointerup', (e) => {
    drag = null; if (moved) return;
    const r = canvas.getBoundingClientRect(), p = pick(e.clientX - r.left, e.clientY - r.top);
    state.sel = p ? p.joint : null; tree(); info();
  });
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); if (state.view === 'persp') cam.dist = Math.max(1.5, Math.min(14, cam.dist * Math.exp(e.deltaY * 0.001))); else cam.zoom = Math.max(0.5, Math.min(5, cam.zoom * Math.exp(-e.deltaY * 0.001))); }, { passive: false });
  const bind = (sel, fn) => document.querySelectorAll(sel).forEach((b) => b.addEventListener('click', () => { fn(b); sync(); }));
  bind('[data-view]', (b) => { state.view = b.dataset.view; cam.zoom = 1; });
  bind('[data-pose]', (b) => { state.pose = b.dataset.pose; state.test = false; });
  bind('#b-test', () => { state.test = !state.test; });
  bind('#b-explode', () => { state.explode = state.explode ? 0 : 1; });
  bind('#b-joints', () => { state.joints = !state.joints; });
  bind('#b-labels', () => { state.labels = !state.labels; });
  bind('#b-grid', () => { state.gridOn = !state.gridOn; });
  function sync() {
    document.querySelectorAll('[data-view]').forEach((b) => b.classList.toggle('on', b.dataset.view === state.view));
    document.querySelectorAll('[data-pose]').forEach((b) => b.classList.toggle('on', !state.test && b.dataset.pose === state.pose));
    for (const [id, on] of [['#b-test', state.test], ['#b-explode', state.explode], ['#b-joints', state.joints], ['#b-labels', state.labels], ['#b-grid', state.gridOn]]) document.querySelector(id).classList.toggle('on', !!on);
  }
  sync(); tree(); info();
  document.getElementById('stats').textContent = `${JOINTS.length} joints · ${PARTS.length} parts · ${(PARTS.reduce((a, p) => a + p.geo.i.length / 3, 0) / 1000).toFixed(0)}k tris (blockout)`;
}

let last = performance.now();
function loop(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (state.test) state.t += dt;
  state.explodeT += (state.explode - state.explodeT) * Math.min(1, dt * 6);
  if (!SHEET && !REF && state.view === 'persp' && !state.sel && !state.test && state.explode === 0) cam.yaw += dt * 0.05;
  render();
  if (!SHEET && !REF) requestAnimationFrame(loop);
}
if (SHEET || REF) { render(); window.__schem = { ready: true }; }
else requestAnimationFrame(loop);
window.__schemState = state;
