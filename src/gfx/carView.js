// CarView: interactive vehicle viewport. WebGPU backend with a Canvas2D software fallback.
import { getGPU, fitCanvas } from './gpu.js';
import { CAR_WGSL } from './shaders.js';
import { PART_COLOR } from './xrayPalette.js';
import { PART, SYSTEMS, STRIDE } from './carMesh.js';
import { buildVehicle, loadIntegrator, integratorReady } from './integratorMesh.js';
import { mat4, vec3, hexToRgb, clamp } from './math.js';

export const VIEWS = {
  three: { yaw: 0.8, pitch: 0.28, dist: 9.2 },
  side: { yaw: Math.PI / 2, pitch: 0.03, dist: 8.6 },
  front: { yaw: 0.0001, pitch: 0.08, dist: 8.2 },
  rear: { yaw: Math.PI, pitch: 0.1, dist: 8.2 },
  top: { yaw: Math.PI - 0.0001, pitch: 1.5, dist: 9.6 },   // nose up, like the Telemetry top view
};

export class CarView {
  constructor(canvas, opts = {}) {
    this.canvas = canvas;
    this.opts = { mode: 'solid', interactive: true, autoRotate: false, ortho: false, ground: true, view: 'three', xrayShell: 1, maxDpr: 2, ...opts };
    this.mode = this.opts.mode;
    const v = VIEWS[this.opts.view] || VIEWS.three;
    this.cam = { ...v };
    this.camT = { ...v };
    this.target = [0, 0.48, 0];
    this.theme = { accent: '#3cf5a6', xray: '#3fc8ff', tire: '#8cbcff', bg: '#060709' };
    this.highlightMask = 0;
    this.tireHighlight = false;
    this.livery = { type: 'none', color: '#ffffff', width: 0.2, offset: 0 };
    this.dirty = true;
    this.time = 0;
    this.idleUntil = 0;
    this.listeners = {};
    this.ready = this._init();
    if (this.opts.interactive) this._bindInput();
  }

  async _init() {
    const gpu = await getGPU();
    if (gpu) {
      try { this.backend = new GPUBackend(gpu, this.canvas, this.opts.transparent); }
      catch (e) { console.warn('[carview] WebGPU backend failed, falling back', e); this.backend = null; }
    }
    if (!this.backend) this.backend = new CanvasBackend(this.canvas, this.opts.transparent);
    this.backendName = this.backend.name;
    if (this.mesh) this.backend.setMesh(this.mesh);
    this.dirty = true;
    return this;
  }

  on(evt, fn) { (this.listeners[evt] ||= []).push(fn); }
  _emit(evt, d) { (this.listeners[evt] || []).forEach((f) => f(d)); }

  setCar(geo, paint) {
    this.geo = geo; this.paint = paint;
    this.mesh = buildVehicle(geo, paint);
    if (!integratorReady()) loadIntegrator().then((ok) => { if (ok && this.geo === geo && this.paint === paint) this.setCar(geo, paint); });
    if (paint && paint.livery) this.livery = paint.livery;
    if (this.backend) this.backend.setMesh(this.mesh);
    this.dirty = true;
  }
  setTheme(t) { Object.assign(this.theme, t); this.dirty = true; }
  setMode(m) { this.mode = m; this.dirty = true; }
  setHighlight(system) {
    const parts = Array.isArray(system) ? system : (SYSTEMS[system] || []);
    this.highlightMask = parts.reduce((m, p) => m | (1 << p), 0) >>> 0;
    this.tireHighlight = system === 'tires';
    this.dirty = true;
  }
  setView(name) { const v = VIEWS[name]; if (!v) return; Object.assign(this.camT, v); if (Math.abs(this.camT.yaw - this.cam.yaw) > Math.PI) this.cam.yaw = this.camT.yaw + Math.sign(this.cam.yaw - this.camT.yaw) * (Math.abs(this.cam.yaw - this.camT.yaw) % (Math.PI * 2)); this.idleUntil = performance.now() + 6000; this.dirty = true; }
  setAutoRotate(on) { this.opts.autoRotate = on; }
  /** Showroom turntable: spins continuously (rad/s) and picks up again as soon as the user lets go. */
  setTurntable(on, speed = 0.35) { this.turntable = !!on; this.spin = speed; this.idleUntil = 0; this.dirty = true; }

  start() {
    if (this.running) return;
    this.running = true;
    let last = performance.now();
    const tick = (now) => {
      if (!this.running) return;
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      this.time += dt;
      if (this.turntable && !this._drag) { this.camT.yaw += dt * this.spin; this.cam.yaw += dt * this.spin; }
      else if (this.opts.autoRotate && now > this.idleUntil && !this._drag) { this.camT.yaw += dt * 0.18; }
      let moving = false;
      for (const k of ['yaw', 'pitch', 'dist']) {
        const d = this.camT[k] - this.cam[k];
        if (Math.abs(d) > 1e-4) { this.cam[k] += d * Math.min(1, dt * 7); moving = true; } else this.cam[k] = this.camT[k];
      }
      const pulse = (this.mode === 'xray' || this.mode === 'ghost') && this.highlightMask && this.backend?.name === 'webgpu';
      if (moving || this.dirty || pulse || (this.turntable && !this._drag)) this.render();
      this._raf = requestAnimationFrame(tick);
    };
    this._raf = requestAnimationFrame(tick);
  }
  stop() { this.running = false; cancelAnimationFrame(this._raf); }
  destroy() { this.stop(); this._unbind?.(); this.backend?.destroy?.(); }

  matrices() {
    const w = this.canvas.width, h = this.canvas.height, aspect = w / Math.max(1, h);
    let view, proj, eye;
    if (this.opts.ortho) {
      eye = [0, 30, 0];
      view = mat4.lookAt(eye, [0, 0, 0], [0, 0, 1]);
      const pad = this.opts.orthoPad || 1.1;
      let hh = 2.35 * pad, hw = hh * aspect;
      if (hw < 1.25 * pad) { hw = 1.25 * pad; hh = hw / aspect; }
      proj = mat4.ortho(-hw, hw, -hh, hh, 0.1, 100);
    } else {
      const { yaw, pitch, dist } = this.cam;
      eye = [this.target[0] + Math.sin(yaw) * Math.cos(pitch) * dist, this.target[1] + Math.sin(pitch) * dist, this.target[2] + Math.cos(yaw) * Math.cos(pitch) * dist];
      view = mat4.lookAt(eye, this.target, [0, 1, 0]);
      proj = mat4.perspective(this.opts.fov || 0.62, aspect, 0.1, 100);
    }
    return { viewProj: mat4.multiply(proj, view), eye };
  }

  render() {
    if (!this.backend || !this.mesh) return;
    const r = this.canvas.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return;
    fitCanvas(this.canvas, this.opts.maxDpr);
    const m = this.matrices();
    this.backend.render({
      ...m, mode: this.mode, time: this.time, theme: this.theme, highlightMask: this.highlightMask,
      tireHighlight: this.tireHighlight, livery: this.livery, ground: this.opts.ground, xrayShell: this.opts.xrayShell,
    });
    this._vp = m.viewProj; this._eye = m.eye;
    this.dirty = false;
    this._emit('frame', m);
  }

  /** 3D anchor points per part (bbox centres): { all, F, R, FL, FR, RL, RR } — +z is the nose, +x the car's left. Cached per mesh. */
  anchors() {
    if (this._anc && this._ancMesh === this.mesh) return this._anc;
    const box = {}, grow = (k, x, y, z) => { const b = box[k] ||= [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; if (x < b[0]) b[0] = x; if (y < b[1]) b[1] = y; if (z < b[2]) b[2] = z; if (x > b[3]) b[3] = x; if (y > b[4]) b[4] = y; if (z > b[5]) b[5] = z; };
    for (const V of [this.mesh.shell.vertices, this.mesh.internals.vertices]) {
      for (let o = 0; o < V.length; o += STRIDE) {
        const part = V[o + 13]; if (part === PART.GROUND) continue;
        const x = V[o], y = V[o + 1], z = V[o + 2], fr = z >= 0 ? 'F' : 'R', lr = x >= 0 ? 'L' : 'R';
        grow(part + ':all', x, y, z); grow(part + ':' + fr, x, y, z); grow(part + ':' + fr + lr, x, y, z);
      }
    }
    const out = {};
    for (const k in box) { const [part, key] = k.split(':'), b = box[k]; (out[part] ||= {})[key] = [(b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2]; }
    this._anc = out; this._ancMesh = this.mesh;
    return out;
  }
  /** World point -> CSS pixels inside the canvas; `facing` is how much the point's outward side faces the camera. */
  project(p, outward) {
    if (!this._vp) return null;
    const q = mat4.transformPoint(this._vp, p);
    if (!(q[3] > 0)) return null;
    // layout pixels (not getBoundingClientRect): the OS stage is CSS-scaled, overlays live in the unscaled space
    const r = { width: this.canvas.clientWidth, height: this.canvas.clientHeight };
    let facing = 1;
    if (outward) { const e = this._eye, d = vec3.norm([e[0] - p[0], e[1] - p[1], e[2] - p[2]]); facing = vec3.dot(vec3.norm(outward), d); }
    return { x: (q[0] * 0.5 + 0.5) * r.width, y: (1 - (q[1] * 0.5 + 0.5)) * r.height, facing };
  }

  /** Render once and return a data URL of the frame (works for both backends). */
  async snapshot(type = 'image/jpeg', q = 0.9) {
    if (!this.backend || !this.mesh) return null;
    fitCanvas(this.canvas, this.opts.maxDpr);
    const m = this.matrices();
    const state = { ...m, mode: this.mode, time: this.time, theme: this.theme, highlightMask: this.highlightMask, tireHighlight: this.tireHighlight, livery: this.livery, ground: this.opts.ground, xrayShell: this.opts.xrayShell };
    if (this.backend.name === 'webgpu') {
      const img = await this.backend.render({ ...state, capture: true });
      const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
      c.getContext('2d').putImageData(img, 0, 0);
      return c.toDataURL(type, q);
    }
    this.backend.render(state);
    return this.canvas.toDataURL(type, q);
  }

  /** Ray-pick the vehicle part under a client coordinate. Returns PART id or -1. */
  pick(clientX, clientY) {
    if (!this.mesh) return -1;
    const r = this.canvas.getBoundingClientRect();
    const nx = ((clientX - r.left) / r.width) * 2 - 1, ny = 1 - ((clientY - r.top) / r.height) * 2;
    const inv = mat4.invert(this.matrices().viewProj);
    const p0 = mat4.transformPoint(inv, [nx, ny, 0]), p1 = mat4.transformPoint(inv, [nx, ny, 1]);
    const o = [p0[0], p0[1], p0[2]], d = vec3.norm(vec3.sub([p1[0], p1[1], p1[2]], o));
    const V = this.mesh.shell.vertices, I = this.mesh.shell.indices;
    let best = Infinity, part = -1;
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t] * STRIDE, b = I[t + 1] * STRIDE, c = I[t + 2] * STRIDE;
      const pt = V[a + 13]; if (pt === PART.GROUND) continue;
      const e1 = [V[b] - V[a], V[b + 1] - V[a + 1], V[b + 2] - V[a + 2]], e2 = [V[c] - V[a], V[c + 1] - V[a + 1], V[c + 2] - V[a + 2]];
      const pv = vec3.cross(d, e2), det = vec3.dot(e1, pv);
      if (Math.abs(det) < 1e-9) continue;
      const tv = [o[0] - V[a], o[1] - V[a + 1], o[2] - V[a + 2]], u = vec3.dot(tv, pv) / det;
      if (u < 0 || u > 1) continue;
      const q = vec3.cross(tv, e1), v = vec3.dot(d, q) / det;
      if (v < 0 || u + v > 1) continue;
      const dist = vec3.dot(e2, q) / det;
      if (dist > 0 && dist < best) { best = dist; part = pt; }
    }
    return part;
  }

  _bindInput() {
    const c = this.canvas, pts = new Map();
    let moved = 0, start = null, pinch0 = 0, dist0 = 0;
    const down = (e) => {
      c.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      moved = 0; start = { x: e.clientX, y: e.clientY }; this._drag = true; this.idleUntil = performance.now() + 5000;
      if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch0 = Math.hypot(a.x - b.x, a.y - b.y); dist0 = this.camT.dist; }
    };
    const move = (e) => {
      const p = pts.get(e.pointerId); if (!p) return;
      const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
      moved += Math.abs(dx) + Math.abs(dy);
      if (pts.size === 2) { const [a, b] = [...pts.values()]; const d = Math.hypot(a.x - b.x, a.y - b.y); this.camT.dist = clamp(dist0 * pinch0 / Math.max(1, d), 5, 18); return; }
      if (this.opts.ortho) return;
      this.camT.yaw -= dx * 0.009; this.camT.pitch = clamp(this.camT.pitch + dy * 0.006, -0.02, 1.52);
      this.dirty = true;
    };
    const up = (e) => {
      pts.delete(e.pointerId); this._drag = pts.size > 0; this.idleUntil = performance.now() + 5000;
      if (moved < 8 && start) this._emit('tap', { part: this.pick(e.clientX, e.clientY), x: e.clientX, y: e.clientY });
      start = null;
    };
    const wheel = (e) => { e.preventDefault(); this.camT.dist = clamp(this.camT.dist * (1 + e.deltaY * 0.0012), 5, 18); this.idleUntil = performance.now() + 5000; };
    c.addEventListener('pointerdown', down); c.addEventListener('pointermove', move);
    c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
    c.addEventListener('wheel', wheel, { passive: false });
    c.style.touchAction = 'none';
    this._unbind = () => { c.removeEventListener('pointerdown', down); c.removeEventListener('pointermove', move); c.removeEventListener('pointerup', up); c.removeEventListener('pointercancel', up); c.removeEventListener('wheel', wheel); };
  }
}

// ---------------------------------------------------------------------------
class GPUBackend {
  constructor({ device, format }, canvas, transparent = false) {
    this.name = 'webgpu';
    this.device = device; this.format = format; this.canvas = canvas; this.transparent = transparent;
    this.ctx = canvas.getContext('webgpu');
    if (!this.ctx) throw new Error('no webgpu context');
    this.ctx.configure({ device, format, alphaMode: transparent ? 'premultiplied' : 'opaque' });   // transparent: layers composite under/over it
    const module = device.createShaderModule({ code: CAR_WGSL });
    this.ubo = device.createBuffer({ size: 208, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.uboData = new ArrayBuffer(208);
    this.uf = new Float32Array(this.uboData); this.uu = new Uint32Array(this.uboData);
    const bgl = device.createBindGroupLayout({ entries: [{ binding: 0, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } }] });
    this.bind = device.createBindGroup({ layout: bgl, entries: [{ binding: 0, resource: { buffer: this.ubo } }] });
    const layout = device.createPipelineLayout({ bindGroupLayouts: [bgl] });
    const vbuf = [{
      arrayStride: STRIDE * 4,
      attributes: [
        { shaderLocation: 0, offset: 0, format: 'float32x3' }, { shaderLocation: 1, offset: 12, format: 'float32x3' },
        { shaderLocation: 2, offset: 24, format: 'float32x3' }, { shaderLocation: 3, offset: 36, format: 'float32x4' },
        { shaderLocation: 4, offset: 52, format: 'float32' },
      ],
    }];
    const add = { color: { srcFactor: 'one', dstFactor: 'one', operation: 'add' }, alpha: { srcFactor: 'one', dstFactor: 'one', operation: 'add' } };
    const mk = (fs, topology, blend, depthWrite, depthCompare) => device.createRenderPipeline({
      layout, vertex: { module, entryPoint: 'vs', buffers: vbuf },
      fragment: { module, entryPoint: fs, targets: [{ format, blend }] },
      primitive: { topology, cullMode: 'none' },
      depthStencil: { format: 'depth24plus', depthWriteEnabled: depthWrite, depthCompare },
      multisample: { count: 4 },
    });
    this.pSolid = mk('fsSolid', 'triangle-list', undefined, true, 'less');
    this.pXray = mk('fsXray', 'triangle-list', add, false, 'always');
    this.pLine = mk('fsLine', 'line-list', add, false, 'always');
    const over = { color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' }, alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' } };
    this.pGhostO = mk('fsGhostO', 'triangle-list', undefined, true, 'less');
    this.pGhostT = mk('fsGhostT', 'triangle-list', over, false, 'less');
    this.bufs = {};
  }
  setMesh(mesh) {
    const d = this.device;
    for (const b of Object.values(this.bufs)) b.buf?.destroy();
    const mk = (arr, usage) => { const buf = d.createBuffer({ size: Math.max(16, (arr.byteLength + 3) & ~3), usage: usage | GPUBufferUsage.COPY_DST }); d.queue.writeBuffer(buf, 0, arr); return { buf, count: arr.length }; };
    this.bufs = {
      sv: mk(mesh.shell.vertices, GPUBufferUsage.VERTEX), si: mk(mesh.shell.indices, GPUBufferUsage.INDEX), se: mk(mesh.shell.edges, GPUBufferUsage.INDEX),
      iv: mk(mesh.internals.vertices, GPUBufferUsage.VERTEX), ii: mk(mesh.internals.indices, GPUBufferUsage.INDEX), ie: mk(mesh.internals.edges, GPUBufferUsage.INDEX),
    };
  }
  _targets() {
    const w = this.canvas.width, h = this.canvas.height;
    if (this.tw === w && this.th === h && this.msaa) return;
    this.msaa?.destroy(); this.depth?.destroy();
    this.msaa = this.device.createTexture({ size: [w, h], format: this.format, sampleCount: 4, usage: GPUTextureUsage.RENDER_ATTACHMENT });
    this.depth = this.device.createTexture({ size: [w, h], format: 'depth24plus', sampleCount: 4, usage: GPUTextureUsage.RENDER_ATTACHMENT });
    this.tw = w; this.th = h;
  }
  render(s) {
    if (!this.bufs.sv) return;
    this._targets();
    const f = this.uf, th = s.theme;
    f.set(s.viewProj, 0);
    f.set([...s.eye, s.time], 16);
    f.set([0.45, 0.9, 0.35, 0], 20);
    f.set([...hexToRgb(th.accent), 0.5 + 0.5 * Math.sin(s.time * 3)], 24);
    f.set([...hexToRgb(th.xray), s.xrayShell], 28);
    f.set([...hexToRgb(th.bg), s.ground ? 1 : 0], 32);
    const lt = { none: 0, twin: 1, center: 2, side: 3, twotone: 4, fade: 5 }[s.livery?.type] || 0;
    f.set([lt, s.livery?.width ?? 0.2, s.livery?.offset ?? 0, 0], 36);
    f.set([...hexToRgb(s.livery?.color || '#fff'), 1], 40);
    f.set([...hexToRgb(th.tire), s.tireHighlight ? 1 : 0], 44);
    this.uu[48] = s.highlightMask >>> 0; this.uu[49] = 0; this.uu[50] = 0; this.uu[51] = 0;
    this.device.queue.writeBuffer(this.ubo, 0, this.uboData);
    const bg = hexToRgb(th.bg);
    const enc = this.device.createCommandEncoder();
    let target;
    if (s.capture) {
      // Offscreen target so snapshots never disturb (or depend on) the presented canvas.
      target = this.device.createTexture({ size: [this.canvas.width, this.canvas.height], format: this.format, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
    } else target = this.ctx.getCurrentTexture();
    const pass = enc.beginRenderPass({
      colorAttachments: [{ view: this.msaa.createView(), resolveTarget: target.createView(), loadOp: 'clear', storeOp: 'discard', clearValue: this.transparent && !s.capture ? { r: 0, g: 0, b: 0, a: 0 } : { r: bg[0], g: bg[1], b: bg[2], a: 1 } }],
      depthStencilAttachment: { view: this.depth.createView(), depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'discard' },
    });
    pass.setBindGroup(0, this.bind);
    const B = this.bufs;
    const draw = (vb, ib) => { if (!ib.count) return; pass.setVertexBuffer(0, vb.buf); pass.setIndexBuffer(ib.buf, 'uint32'); pass.drawIndexed(ib.count); };
    if (s.mode === 'xray') {
      pass.setPipeline(this.pXray); draw(B.sv, B.si); draw(B.iv, B.ii);
      pass.setPipeline(this.pLine); draw(B.sv, B.se); draw(B.iv, B.ie);
    } else if (s.mode === 'ghost') {
      // opaque internals (+ the selected system) first, then the see-through skin blended over them
      pass.setPipeline(this.pGhostO); draw(B.sv, B.si); draw(B.iv, B.ii);
      pass.setPipeline(this.pGhostT); draw(B.sv, B.si); draw(B.iv, B.ii);
    } else {
      pass.setPipeline(this.pSolid); draw(B.sv, B.si);
    }
    pass.end();
    if (s.capture) {
      const w = this.canvas.width, h = this.canvas.height, bpr = Math.ceil((w * 4) / 256) * 256;
      const rb = this.device.createBuffer({ size: bpr * h, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
      enc.copyTextureToBuffer({ texture: target }, { buffer: rb, bytesPerRow: bpr }, [w, h]);
      this.device.queue.submit([enc.finish()]);
      const bgra = this.format.startsWith('bgra');
      return rb.mapAsync(GPUMapMode.READ).then(() => {
        const src = new Uint8Array(rb.getMappedRange()), img = new ImageData(w, h);
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
          const i = y * bpr + x * 4, o = (y * w + x) * 4;
          img.data[o] = src[i + (bgra ? 2 : 0)]; img.data[o + 1] = src[i + 1]; img.data[o + 2] = src[i + (bgra ? 0 : 2)]; img.data[o + 3] = 255;
        }
        rb.unmap(); rb.destroy(); target.destroy();
        return img;
      });
    }
    this.device.queue.submit([enc.finish()]);
  }
  destroy() { for (const b of Object.values(this.bufs)) b.buf?.destroy(); this.msaa?.destroy(); this.depth?.destroy(); this.ubo.destroy(); }
}

// ---------------------------------------------------------------------------
// Software fallback: painter's algorithm with per-face shading approximating the WGSL.
const sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const acesF = (x) => clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0, 1);
const L_DIR = vec3.norm([0.45, 0.9, 0.35]);

class CanvasBackend {
  constructor(canvas, transparent = false) { this.name = 'canvas2d'; this.canvas = canvas; this.transparent = transparent; this.ctx = canvas.getContext('2d'); }
  setMesh(mesh) { this.mesh = mesh; }
  _project(V, vp, w, h) {
    const n = V.length / STRIDE, out = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const o = i * STRIDE, x = V[o], y = V[o + 1], z = V[o + 2];
      const cw = vp[3] * x + vp[7] * y + vp[11] * z + vp[15];
      out[i * 3] = ((vp[0] * x + vp[4] * y + vp[8] * z + vp[12]) / cw * 0.5 + 0.5) * w;
      out[i * 3 + 1] = (1 - ((vp[1] * x + vp[5] * y + vp[9] * z + vp[13]) / cw * 0.5 + 0.5)) * h;
      out[i * 3 + 2] = (vp[2] * x + vp[6] * y + vp[10] * z + vp[14]) / cw;
    }
    return out;
  }
  render(s) {
    const ctx = this.ctx, w = this.canvas.width, h = this.canvas.height, th = s.theme;
    ctx.globalCompositeOperation = 'source-over';
    if (this.transparent) ctx.clearRect(0, 0, w, h); else { ctx.fillStyle = th.bg; ctx.fillRect(0, 0, w, h); }
    if (!this.mesh) return;
    const vp = s.viewProj;
    const proj3 = (p) => { const q = mat4.transformPoint(vp, p); return [(q[0] * 0.5 + 0.5) * w, (1 - (q[1] * 0.5 + 0.5)) * h, q[2], q[3]]; };
    const ring = (r) => { const pts = []; for (let i = 0; i <= 64; i++) { const a = (i / 64) * Math.PI * 2; const p = proj3([Math.cos(a) * r, 0, Math.sin(a) * r]); if (p[3] > 0) pts.push(p); } return pts; };
    const strokePts = (pts, style, lw) => { ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.strokeStyle = style; ctx.lineWidth = lw; ctx.stroke(); };
    const sc = w / 900;
    if (s.ground) {
      const sh = []; for (let i = 0; i <= 40; i++) { const a = (i / 40) * Math.PI * 2; sh.push(proj3([Math.cos(a) * 1.25, 0, Math.sin(a) * 2.6])); }
      ctx.save(); ctx.filter = `blur(${Math.round(14 * sc)}px)`; ctx.beginPath(); sh.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.fillStyle = 'rgba(0,0,0,0.75)'; ctx.fill(); ctx.restore();
      strokePts(ring(3.3), s.mode === 'xray' ? hexA(th.xray, 0.25) : 'rgba(200,210,220,0.22)', 1.2 * sc);
      strokePts(ring(3.48), 'rgba(200,210,220,0.1)', 1 * sc);
    }
    const SV = this.mesh.shell.vertices;
    const P = this._project(SV, vp, w, h);
    if (s.mode === 'xray') {
      ctx.globalCompositeOperation = 'lighter';
      const IV = this.mesh.internals.vertices, IP = this._project(IV, vp, w, h);
      const groups = new Map();
      const add = (V, PP, E) => {
        for (let k = 0; k < E.length; k += 2) {
          const a = E[k], b = E[k + 1], part = V[a * STRIDE + 13];
          if (part === PART.GROUND) continue;
          const hl = ((s.highlightMask >>> part) & 1) === 1;
          const shell = part <= 3 || part === 7 || part === 8 || part === 16 || part === 21;
          const sys = PART_COLOR[part];
          const key = sys ? (hl ? 'hl:' : s.highlightMask ? 'dim:' : 'sys:') + sys : hl ? 'hl' : shell ? 'shell' : 'int';
          let path = groups.get(key); if (!path) { path = new Path2D(); groups.set(key, path); }
          path.moveTo(PP[a * 3], PP[a * 3 + 1]); path.lineTo(PP[b * 3], PP[b * 3 + 1]);
        }
      };
      add(SV, P, this.mesh.shell.edges); add(IV, IP, this.mesh.internals.edges);
      const style = { shell: hexA(th.xray, 0.13 * s.xrayShell), int: hexA(th.xray, 0.2), tire: hexA(th.tire, 0.55), hl: hexA(th.accent, 0.9) };
      // body first, then colour-coded systems (dimmed ones under the highlighted one)
      const order = [...groups.keys()].sort((a, b) => rank(a) - rank(b));
      function rank(k) { return k === 'shell' ? 0 : k === 'int' ? 1 : k.startsWith('dim:') ? 2 : k.startsWith('sys:') ? 3 : 4; }
      for (const k of order) {
        const p = groups.get(k), [kind, col] = k.split(':');
        ctx.strokeStyle = col ? hexA(col, kind === 'hl' ? 0.95 : kind === 'dim' ? 0.3 : 0.75) : style[k];
        ctx.lineWidth = (kind === 'hl' ? 1.4 : 1) * Math.max(1, sc); ctx.stroke(p);
      }
      ctx.globalCompositeOperation = 'source-over';
      return;
    }
    if (s.mode === 'ghost') return this._ghost(s, SV, P, vp, w, h);
    const I = this.mesh.shell.indices, tris = [];
    const eye = s.eye;
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t], b = I[t + 1], c = I[t + 2], oa = a * STRIDE;
      const part = SV[oa + 13]; if (part === PART.GROUND) continue;
      const za = P[a * 3 + 2], zb = P[b * 3 + 2], zc = P[c * 3 + 2];
      if (za < 0 || zb < 0 || zc < 0) continue;
      const ob = b * STRIDE, oc = c * STRIDE;
      let n = vec3.norm([SV[oa + 3] + SV[ob + 3] + SV[oc + 3], SV[oa + 4] + SV[ob + 4] + SV[oc + 4], SV[oa + 5] + SV[ob + 5] + SV[oc + 5]]);
      const cx = (SV[oa] + SV[ob] + SV[oc]) / 3, cy = (SV[oa + 1] + SV[ob + 1] + SV[oc + 1]) / 3, cz = (SV[oa + 2] + SV[ob + 2] + SV[oc + 2]) / 3;
      const v = vec3.norm([eye[0] - cx, eye[1] - cy, eye[2] - cz]);
      // screen-space backface test (winding independent): use normal vs view
      if (vec3.dot(n, v) < -0.05) continue;
      tris.push([(za + zb + zc) / 3, a, b, c, n, v, [cx, cy, cz], oa]);
    }
    // painter's order; decals sit millimetres above the paint, so draw them after everything they cover
    tris.sort((p, q) => (SV[p[7] + 13] === PART.DECAL) - (SV[q[7] + 13] === PART.DECAL) || q[0] - p[0]);
    const lt = s.livery?.type || 'none', lcol = hexToRgb(s.livery?.color || '#fff');
    for (const [, a, b, c, n, v, ctr, oa] of tris) {
      let base = [SV[oa + 6], SV[oa + 7], SV[oa + 8]];
      const part = SV[oa + 13];
      if (part === PART.BODY && lt !== 'none' && liveryCPU(lt, s.livery, ctr)) base = lcol;
      const col = shade(base, SV[oa + 9], SV[oa + 10], SV[oa + 11], SV[oa + 12], n, v, ctr[1], part);
      ctx.beginPath(); ctx.moveTo(P[a * 3], P[a * 3 + 1]); ctx.lineTo(P[b * 3], P[b * 3 + 1]); ctx.lineTo(P[c * 3], P[c * 3 + 1]); ctx.closePath();
      ctx.fillStyle = col; ctx.strokeStyle = col; ctx.lineWidth = 0.8; ctx.fill(); ctx.stroke();
    }
  }
}

// Ghost view for the software path: one depth-sorted list of skin + internals; the skin is drawn translucent.
const isSkin = (p) => p <= 5 || p === 7 || p === 8 || p === 16 || p === 20 || p === 21;
const GHOST_METAL = [0.42, 0.435, 0.46];
CanvasBackend.prototype._ghost = function (s, SV, P, vp, w, h) {
  const ctx = this.ctx, eye = s.eye, th = s.theme;
  const IV = this.mesh.internals.vertices, IP = this._project(IV, vp, w, h);
  const lt = s.livery?.type || 'none', lcol = hexToRgb(s.livery?.color || '#fff');
  const accent = hexToRgb(th.accent), tris = [];
  const collect = (V, PP, I) => {
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t], b = I[t + 1], c = I[t + 2], oa = a * STRIDE, part = V[oa + 13];
      if (part === PART.GROUND) continue;
      const za = PP[a * 3 + 2], zb = PP[b * 3 + 2], zc = PP[c * 3 + 2];
      if (za < 0 || zb < 0 || zc < 0) continue;
      const ob = b * STRIDE, oc = c * STRIDE;
      const n = vec3.norm([V[oa + 3] + V[ob + 3] + V[oc + 3], V[oa + 4] + V[ob + 4] + V[oc + 4], V[oa + 5] + V[ob + 5] + V[oc + 5]]);
      const ctr = [(V[oa] + V[ob] + V[oc]) / 3, (V[oa + 1] + V[ob + 1] + V[oc + 1]) / 3, (V[oa + 2] + V[ob + 2] + V[oc + 2]) / 3];
      const v = vec3.norm([eye[0] - ctr[0], eye[1] - ctr[1], eye[2] - ctr[2]]);
      const hl = ((s.highlightMask >>> part) & 1) === 1, skin = isSkin(part) && !hl;
      if (skin && vec3.dot(n, v) < -0.05) continue;
      let col;
      if (skin) {
        let base = [V[oa + 6], V[oa + 7], V[oa + 8]];
        if (part === PART.BODY && lt !== 'none' && liveryCPU(lt, s.livery, ctr)) base = lcol;
        const ndv = Math.abs(vec3.dot(n, v)), fres = (1 - ndv) ** 2;
        let al = 0.24 + 0.46 * fres; if (part === PART.GLASS) al *= 0.55; if (part === PART.HEADLIGHT || part === PART.TAILLIGHT) al = 0.55;
        col = shade(base, V[oa + 9], V[oa + 10], V[oa + 11], V[oa + 12], n, v, ctr[1], part, al);
      } else if (hl) {
        const nn = vec3.dot(n, v) < 0 ? vec3.scale(n, -1) : n;
        col = shade(PART_COLOR[part] ? hexToRgb(PART_COLOR[part]) : accent, 0.15, 0.4, 0.3, 0, nn, v, Math.max(0.5, ctr[1]), part);
      } else {
        const nn = vec3.dot(n, v) < 0 ? vec3.scale(n, -1) : n;
        col = shade(GHOST_METAL, 0.45, 0.42, 0, 0, nn, v, Math.max(0.5, ctr[1]), part);
      }
      tris.push([(za + zb + zc) / 3, PP, a, b, c, col, skin]);
    }
  };
  collect(SV, P, this.mesh.shell.indices); collect(IV, IP, this.mesh.internals.indices);
  tris.sort((p, q) => q[0] - p[0]);
  ctx.lineWidth = 0.8;
  for (const [, PP, a, b, c, col, skin] of tris) {
    ctx.beginPath(); ctx.moveTo(PP[a * 3], PP[a * 3 + 1]); ctx.lineTo(PP[b * 3], PP[b * 3 + 1]); ctx.lineTo(PP[c * 3], PP[c * 3 + 1]); ctx.closePath();
    ctx.fillStyle = col; ctx.fill();
    if (!skin) { ctx.strokeStyle = col; ctx.stroke(); }
  }
};

function liveryCPU(type, lv, p) {
  const w = lv.width ?? 0.2, o = lv.offset ?? 0;
  if (type === 'twin') { const x = Math.abs(p[0] - o); return x < w * 0.5 + 0.06 && x > 0.06 && p[1] > 0.55; }
  if (type === 'center') return Math.abs(p[0] - o) < w && p[1] > 0.55;
  if (type === 'side') return Math.abs(p[1] - (0.52 + o * 0.3)) < w * 0.35 && Math.abs(p[0]) > 0.7;
  if (type === 'twotone') return p[1] > 0.79 + o * 0.2;
  if (type === 'fade') return p[2] + p[1] * 0.4 > 1.1 + o;
  return false;
}

function shade(base, metallic, rough, emissive, pearl, n, v, y, part, alpha = 1) {
  let b = base.map((c) => Math.pow(c, 2.2));
  const ndv = Math.max(0, vec3.dot(n, v));
  if (pearl > 0) { const s = Math.pow(1 - ndv, 1.6) * pearl * 0.7; b = [b[0] + (b[2] * 0.9 - b[0]) * s, b[1] + (b[0] * 0.85 - b[1]) * s, b[2] + (b[1] * 1.05 - b[2]) * s]; }
  const ndl = Math.max(0, vec3.dot(n, L_DIR));
  const hemi = 0.02 + 0.14 * (n[1] * 0.5 + 0.5);
  const r = vec3.sub(vec3.scale(n, 2 * vec3.dot(n, v)), v);
  const envS = 0.02 + 0.04 * sm(-0.3, 0.6, r[1]) + 2.2 * sm(0.55, 0.8, r[1]) * (0.45 + 0.55 * sm(0.5, 0, Math.abs(r[0])));
  const envB = 0.03 + 0.27 * (r[1] * 0.5 + 0.5);
  const env = envS + (envB - envS) * clamp(rough * 1.3, 0, 1);
  const F = (k) => { const f0 = 0.04 + (b[k] - 0.04) * metallic; return f0 + (1 - f0) * Math.pow(1 - ndv, 5); };
  const ao = 0.45 + 0.55 * sm(0.02, 0.5, y);
  const cc = (part <= 2) ? envS * (0.04 + 0.96 * Math.pow(1 - ndv, 5)) * (1 - rough * 0.8) * 0.7 : 0;
  const out = [0, 1, 2].map((k) => {
    let c = b[k] * (1 - metallic) * (hemi + ndl * 0.95) + env * F(k) * (1 - rough * 0.55) + cc + b[k] * emissive * 2.5;
    c *= ao;
    return Math.round(Math.pow(acesF(c * 1.15), 1 / 2.2) * 255);
  });
  return alpha < 1 ? `rgba(${out[0]},${out[1]},${out[2]},${alpha.toFixed(3)})` : `rgb(${out[0]},${out[1]},${out[2]})`;
}

function hexA(hex, a) { const [r, g, b] = hexToRgb(hex); return `rgba(${(r * 255) | 0},${(g * 255) | 0},${(b * 255) | 0},${a})`; }
