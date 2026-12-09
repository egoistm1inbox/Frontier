// Leviathan — mechanical serpent model viewer. Raw WebGL2, no dependencies; every buffer/pass maps directly onto a
// C++/OpenGL 3.3+ renderer (see README · Levels · Leviathan for the port notes).
import { program, mesh, target } from '../undersea/gl.js';
import { m4, v3, clamp } from '../undersea/math.js';
import * as SH from './shaders.js';
import { scaleMesh, coreMesh, scaleInstances, buildHead } from './model.js';
import { Serpent, NS, LEN } from './serpent.js';

const qs = new URLSearchParams(location.search);
const Q = qs.get('q') === 'low' ? 'low' : 'high';
const canvas = document.getElementById('view');
const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
if (!gl) { document.getElementById('loading').innerHTML = '<div><b>WebGL2 unavailable</b><span>This viewer needs a WebGL2-capable browser.</span></div>'; throw new Error('no webgl2'); }
const cbf = gl.getExtension('EXT_color_buffer_float');
gl.getExtension('OES_texture_float_linear');

// ---- programs ----
const P = {
  scale: program(gl, SH.SCALE_VS, SH.SCALE_FS, 'scale'),
  scaleD: program(gl, SH.SCALE_VS, SH.DEPTH_FS, 'scaleDepth'),
  core: program(gl, SH.CORE_VS, SH.CORE_FS, 'core'),
  head: program(gl, SH.HEAD_VS, SH.HEAD_FS, 'head'),
  headD: program(gl, SH.HEAD_VS, SH.DEPTH_FS, 'headDepth'),
  sky: program(gl, SH.FS_TRI, SH.SKY_FS, 'sky'),
  down: program(gl, SH.FS_TRI, SH.DOWN_FS, 'down'),
  up: program(gl, SH.FS_TRI, SH.UP_FS, 'up'),
  comp: program(gl, SH.FS_TRI, SH.COMPOSITE_FS, 'composite'),
};

// ---- geometry ----
const plate = scaleMesh();
const ROWS = Q === 'low' ? 100 : 124;
const inst = scaleInstances(ROWS, Q === 'low' ? 14 : 17, 0.022);
const nInst = inst.length / 12;
const scaleGL = plate.build(gl, { instanced: nInst });
scaleGL.setInstances(inst, nInst);
const ROWLEN = (LEN * (1 - 0.022)) / ROWS;
const core = coreMesh(Q === 'low' ? 160 : 260, 28).build(gl);
const head = buildHead(gl);
const tri = mesh(gl, new Float32Array([-1, -1, 0, 0, 0, 0, 0, 0, 0, 3, -1, 0, 0, 0, 0, 0, 0, 0, -1, 3, 0, 0, 0, 0, 0, 0, 0]), null);
const stats = { plates: nInst, tris: Math.round((nInst * plate.i.length + core.count + head.count) / 3) };

// ---- spine texture (NS × 3, RGBA32F): row 0 pos+radius, row 1 tangent, row 2 normal ----
const spineTex = gl.createTexture();
gl.bindTexture(gl.TEXTURE_2D, spineTex);
gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, NS, 3, 0, gl.RGBA, gl.FLOAT, null);
for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.NEAREST);

// ---- shadow map (depth texture with hardware compare → PCF) ----
const SHR = Q === 'low' ? 1536 : 3072;
const shadow = (() => {
  const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, SHR, SHR, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
  const fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, tex, 0);
  gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return { tex, fb };
})();
const SHADOW_UNIT = 7;
const bindShadow = (prog) => {
  gl.activeTexture(gl.TEXTURE0 + SHADOW_UNIT); gl.bindTexture(gl.TEXTURE_2D, shadow.tex);
  if (prog.uni.uShadow) gl.uniform1i(prog.uni.uShadow.loc, SHADOW_UNIT);
};

// ---- HDR targets: MSAA colour+depth renderbuffers resolved into a float texture, plus the bloom chain ----
let W = 0, H = 0, hdr = null, msaa = null, bloom = [];
const SAMPLES = Q === 'low' || !cbf ? 0 : Math.min(4, gl.getParameter(gl.MAX_SAMPLES));
function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, Q === 'low' ? 1 : 2);
  const w = Math.max(2, Math.round(canvas.clientWidth * dpr)), h = Math.max(2, Math.round(canvas.clientHeight * dpr));
  if (w === W && h === H) return;
  W = canvas.width = w; H = canvas.height = h;
  hdr = target(gl, W, H, { float: !!cbf, depth: true });
  if (SAMPLES) {
    const fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    const c = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, c); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, SAMPLES, gl.RGBA16F, W, H);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, c);
    const d = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, d); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, SAMPLES, gl.DEPTH_COMPONENT24, W, H);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, d);
    msaa = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE ? { fb } : null;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  bloom = [];
  let bw = W, bh = H;
  for (let i = 0; i < 6; i++) { bw = Math.max(1, bw >> 1); bh = Math.max(1, bh >> 1); bloom.push(target(gl, bw, bh, { float: !!cbf })); }
}

// ---- scene state ----
const snake = new Serpent();
const SUN = v3.norm([-0.62, 0.2, -0.76]);
const cam = { hd: 0, yaw: 0.75, pitch: 0.12, dist: 46, focus: 'head', F: snake.head.slice(12, 15), auto: true, lastInput: -1e9 };
const VIEWS = { head: { dist: 46, min: 18, max: 160 }, body: { dist: 150, min: 60, max: 400 }, full: { dist: 300, min: 120, max: 700 } };
let paused = false, slow = false, time = 0, last = performance.now(), fpsAcc = 0, fpsN = 0, fps = 0;
const ui = {
  mode: document.getElementById('mode'), fps: document.getElementById('fps'), tri: document.getElementById('tri'),
};

function focusPoint() {
  if (cam.focus === 'head') { const h = snake.head; return [h[12] - h[8] * 4, h[13] - h[9] * 4, h[14] - h[10] * 4]; }
  let c = [0, 0, 0]; const n = cam.focus === 'body' ? 70 : NS;
  for (let i = 0; i < n; i++) c = v3.add(c, snake.P[i]);
  return v3.scale(c, 1 / n);
}

function camera(dt) {
  const want = focusPoint();
  const k = 1 - Math.exp(-dt * (cam.focus === 'head' ? 6 : 2.5));
  cam.F = v3.lerp(cam.F, want, k);
  if (cam.auto && time - cam.lastInput > 4) cam.yaw += dt * 0.07;
  // head view orbits relative to the heading so the face stays in shot while it turns
  if (cam.focus === 'head') {
    const h = snake.head, want = Math.atan2(h[8], h[10]);
    let d = want - cam.hd; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
    cam.hd += d * (dt > 0 ? 1 - Math.exp(-dt * 3) : 1);
  }
  const yaw = cam.yaw + (cam.focus === 'head' ? cam.hd : 0), cp = Math.cos(cam.pitch);
  let eye = v3.add(cam.F, [Math.sin(yaw) * cp * cam.dist, Math.sin(cam.pitch) * cam.dist, Math.cos(yaw) * cp * cam.dist]);
  // keep the lens out of the body: push away from spine spheres
  for (let i = 0; i < NS; i += 2) {
    const c = snake.P[i], r = snake.spine[i * 4 + 3] * 1.6 + 3, d = v3.sub(eye, c), l = v3.len(d);
    if (l < r && l > 1e-3) eye = v3.add(c, v3.scale(d, r / l));
  }
  const sk = snake.shake * (cam.focus === 'head' ? 0.6 : 0.3);
  const sh = [Math.sin(time * 47) * sk, Math.sin(time * 53 + 1) * sk, Math.sin(time * 59 + 2) * sk];
  const V = m4.lookAt(v3.add(eye, sh), cam.F, [0, 1, 0]);
  const Pm = m4.perspective(0.82, W / H, 0.5, 4000);
  return { eye, VP: m4.multiply(Pm, V) };
}

function ortho(l, r, b, t, n, f) {
  const m = new Float32Array(16);
  m[0] = 2 / (r - l); m[5] = 2 / (t - b); m[10] = -2 / (f - n);
  m[12] = -(r + l) / (r - l); m[13] = -(t + b) / (t - b); m[14] = -(f + n) / (f - n); m[15] = 1;
  return m;
}

function frame(now) {
  requestAnimationFrame(frame);
  resize();
  let dt = Math.min(0.05, (now - last) / 1000); last = now;
  fpsAcc += dt; fpsN++; if (fpsAcc > 0.5) { fps = fpsN / fpsAcc; fpsAcc = 0; fpsN = 0; ui.fps.textContent = `${fps.toFixed(0)} fps`; }
  if (slow) dt *= 0.25;
  if (!paused) { time += dt; snake.step(dt); }
  render(dt);
}

function render(dt) {
  const { eye, VP } = camera(paused ? 0 : dt);
  // spine upload
  gl.bindTexture(gl.TEXTURE_2D, spineTex);
  gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, NS, 3, gl.RGBA, gl.FLOAT, snake.spine);

  // sun shadow frustum fitted around the focus
  const ext = clamp(cam.dist * 0.9, 40, 190);
  const lV = m4.lookAt(v3.add(cam.F, v3.scale(SUN, 400)), cam.F, [0, 1, 0]);
  const shadowM = m4.multiply(ortho(-ext, ext, -ext, ext, 50, 800), lV);
  const common = {
    uCam: eye, uSun: SUN, uTime: time, uSpine: spineTex, uNS: NS, uRowLen: ROWLEN,
    uFlareS: snake.flareS, uFlareA: snake.flareA, uGlow: snake.glow, uEye: snake.eye, uBones: snake.bones,
    uShadowM: shadowM, uShadowTexel: 1 / SHR,
  };

  // --- shadow pass ---
  gl.bindFramebuffer(gl.FRAMEBUFFER, shadow.fb); gl.viewport(0, 0, SHR, SHR);
  gl.clear(gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.CULL_FACE);
  gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 3);
  P.scaleD.use({ ...common, uVP: shadowM }); scaleGL.draw();
  P.headD.use({ ...common, uVP: shadowM }); head.draw();
  gl.disable(gl.POLYGON_OFFSET_FILL);

  // --- main HDR pass ---
  gl.bindFramebuffer(gl.FRAMEBUFFER, msaa ? msaa.fb : hdr.fb); gl.viewport(0, 0, W, H);
  gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.disable(gl.DEPTH_TEST); gl.depthMask(false);
  P.sky.use({ ...common, uInvVP: m4.invert(VP) }); tri.draw();
  gl.enable(gl.DEPTH_TEST); gl.depthMask(true);
  P.core.use({ ...common, uVP: VP }); core.draw();
  gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK);
  P.scale.use({ ...common, uVP: VP }); bindShadow(P.scale); scaleGL.draw();
  gl.disable(gl.CULL_FACE);
  P.head.use({ ...common, uVP: VP }); bindShadow(P.head); head.draw();
  gl.disable(gl.DEPTH_TEST);
  if (msaa) {
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, msaa.fb); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, hdr.fb);
    gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, gl.COLOR_BUFFER_BIT, gl.NEAREST);
  }

  // --- bloom: dual-filter down/up chain ---
  let src = hdr;
  bloom.forEach((t, i) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb); gl.viewport(0, 0, t.w, t.h);
    P.down.use({ uTex: src.tex, uTexel: [1 / src.w, 1 / src.h], uFirst: i === 0 ? 1 : 0 }); tri.draw(); src = t;
  });
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
  for (let i = bloom.length - 1; i > 0; i--) {
    const s = bloom[i], d = bloom[i - 1];
    gl.bindFramebuffer(gl.FRAMEBUFFER, d.fb); gl.viewport(0, 0, d.w, d.h);
    P.up.use({ uTex: s.tex, uTexel: [1 / s.w, 1 / s.h] }); tri.draw();
  }
  gl.disable(gl.BLEND);

  // --- composite ---
  gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H);
  P.comp.use({ uScene: hdr.tex, uBloom: bloom[0].tex, uTime: time, uExposure: 0.9, uBloomK: 0.6 }); tri.draw();
}

// ---- input ----
let drag = null;
canvas.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY }; canvas.setPointerCapture(e.pointerId); cam.lastInput = time; });
canvas.addEventListener('pointermove', (e) => {
  if (!drag) return;
  cam.yaw -= (e.clientX - drag.x) * 0.006; cam.pitch = clamp(cam.pitch + (e.clientY - drag.y) * 0.005, -1.2, 1.35);
  drag = { x: e.clientX, y: e.clientY }; cam.lastInput = time;
});
canvas.addEventListener('pointerup', () => { drag = null; });
canvas.addEventListener('wheel', (e) => {
  e.preventDefault(); const v = VIEWS[cam.focus];
  cam.dist = clamp(cam.dist * Math.exp(e.deltaY * 0.0012), v.min, v.max); cam.lastInput = time;
}, { passive: false });

function setMode(m) {
  snake.setMode(m);
  if (m === 'fly' || m === 'coil') document.querySelectorAll('[data-mode]').forEach((b) => b.classList.toggle('on', b.dataset.mode === m));
}
function setFocus(f) {
  cam.focus = f; cam.dist = VIEWS[f].dist;
  document.querySelectorAll('[data-cam]').forEach((b) => b.classList.toggle('on', b.dataset.cam === f));
}
function setPaused(p) { paused = p; document.getElementById('btn-pause').classList.toggle('on', p); }
function setSlow(s) { slow = s; document.getElementById('btn-slow').classList.toggle('on', s); }
document.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode)));
document.querySelectorAll('[data-act]').forEach((b) => b.addEventListener('click', () => snake.setMode(b.dataset.act)));
document.querySelectorAll('[data-cam]').forEach((b) => b.addEventListener('click', () => setFocus(b.dataset.cam)));
document.getElementById('btn-pause').addEventListener('click', () => setPaused(!paused));
document.getElementById('btn-slow').addEventListener('click', () => setSlow(!slow));
addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (k === '1') setMode('fly'); else if (k === '2') setMode('coil');
  else if (k === 's' || k === '3') snake.setMode('strike'); else if (k === 'r' || k === '4') snake.setMode('roar');
  else if (k === 'c') setFocus({ head: 'body', body: 'full', full: 'head' }[cam.focus]);
  else if (k === ' ') { e.preventDefault(); setPaused(!paused); }
  else if (k === 't') setSlow(!slow);
  else if (k === 'h') document.body.classList.toggle('clean');
});
setInterval(() => { ui.mode.textContent = snake.act ? snake.act.type : snake.mode; ui.mode.dataset.s = snake.act ? snake.act.type : snake.mode; }, 150);
ui.tri.textContent = `${(stats.tris / 1e6).toFixed(2)}M tris · ${stats.plates.toLocaleString()} plates`;

// QA / tooling hook
window.__level = {
  snake, cam, stats,
  set(o = {}) {
    if (o.focus) setFocus(o.focus);
    for (const k of ['yaw', 'pitch', 'dist']) if (o[k] != null) cam[k] = o[k];
    if (o.auto != null) cam.auto = o.auto;
    if (o.paused != null) setPaused(o.paused);
    if (o.mode) setMode(o.mode);
    if (o.clean != null) document.body.classList.toggle('clean', o.clean);
    if (o.snap) { cam.F = focusPoint(); const h = snake.head; cam.hd = Math.atan2(h[8], h[10]); }
    return true;
  },
  /** advance the simulation deterministically (QA): n steps of dt */
  advance(n = 30, dt = 1 / 30) { for (let i = 0; i < n; i++) { time += dt; snake.step(dt); } cam.F = focusPoint(); return snake.act ? snake.act.t : -1; },
};

resize();
requestAnimationFrame((t) => { last = t; document.getElementById('loading').classList.add('done'); frame(t); });
