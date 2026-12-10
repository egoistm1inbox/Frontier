// Live wallpaper: WebGPU fragment shader (topography/aurora/grid/carbon/stars) with Canvas2D fallback.
import { getGPU, fitCanvas } from './gpu.js';
import { WALL_WGSL } from './shaders.js';
import { hexToRgb } from './math.js';

export class Wallpaper {
  constructor(canvas) {
    this.canvas = canvas;
    this.mode = 0; this.accent = '#3e91ff'; this.accent2 = '#8cbcff'; this.bg = '#05070a'; this.dim = 1;
    this.running = false; this.live = true; this.t = Math.random() * 100;
    this.ready = this._init();
  }
  async _init() {
    const gpu = await getGPU();
    if (gpu) {
      try {
        const { device, format } = gpu;
        this.device = device; this.ctx = this.canvas.getContext('webgpu');
        this.ctx.configure({ device, format, alphaMode: 'opaque' });
        const module = device.createShaderModule({ code: WALL_WGSL });
        this.pipe = device.createRenderPipeline({ layout: 'auto', vertex: { module, entryPoint: 'vs' }, fragment: { module, entryPoint: 'fs', targets: [{ format }] }, primitive: { topology: 'triangle-list' } });
        this.ubo = device.createBuffer({ size: 64, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
        this.bind = device.createBindGroup({ layout: this.pipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: this.ubo } }] });
        this.backend = 'webgpu';
      } catch (e) { console.warn('[wallpaper] webgpu failed', e); this.backend = null; }
    }
    if (!this.backend) { this.backend = 'canvas2d'; this.c2d = this.canvas.getContext('2d'); }
    this.draw();
  }
  configure({ mode, accent, accent2, bg, dim, live }) {
    Object.assign(this, Object.fromEntries(Object.entries({ mode, accent, accent2, bg, dim, live }).filter(([, v]) => v !== undefined)));
    this._static = null;
    this.draw();
  }
  start() { if (this.running || this.plain) return; this.running = true; let last = performance.now(), acc = 0; const tick = (now) => { if (!this.running) return; const dt = (now - last) / 1000; last = now; acc += dt; if (this.live && acc > 1 / 30) { this.t += acc; acc = 0; this.draw(); } this._raf = requestAnimationFrame(tick); }; this._raf = requestAnimationFrame(tick); }
  stop() { this.running = false; cancelAnimationFrame(this._raf); }
  draw() {
    if (!this.backend) return;
    if (fitCanvas(this.canvas, 1, 0.5)) this._static = null;
    if (this.backend === 'webgpu') {
      const u = new Float32Array([this.canvas.width, this.canvas.height, this.t, this.mode, ...hexToRgb(this.accent), 1, ...hexToRgb(this.accent2), 1, ...hexToRgb(this.bg), this.dim]);
      this.device.queue.writeBuffer(this.ubo, 0, u);
      const enc = this.device.createCommandEncoder();
      const pass = enc.beginRenderPass({ colorAttachments: [{ view: this.ctx.getCurrentTexture().createView(), loadOp: 'clear', storeOp: 'store', clearValue: { r: 0, g: 0, b: 0, a: 1 } }] });
      pass.setPipeline(this.pipe); pass.setBindGroup(0, this.bind); pass.draw(3); pass.end();
      this.device.queue.submit([enc.finish()]);
      return;
    }
    if (this._static) return; // fallback renders a static frame
    const c = this.c2d, w = this.canvas.width, h = this.canvas.height;
    c.fillStyle = this.bg; c.fillRect(0, 0, w, h);
    const glow = (x, y, r, col, a) => { const g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, hexA(col, a)); g.addColorStop(1, hexA(col, 0)); c.fillStyle = g; c.fillRect(0, 0, w, h); };
    glow(0, 0, w * 0.6, this.accent2, 0.13); glow(w, h, w * 0.6, '#0d2a6b', 0.5);
    c.strokeStyle = 'rgba(140,145,155,0.07)'; c.lineWidth = 1;
    if (this.mode === 0) {
      for (let k = 0; k < 26; k++) { c.beginPath(); for (let x = 0; x <= w; x += 8) { const y = h * (k / 26) + Math.sin(x / 90 + k) * 18 + Math.sin(x / 37 + k * 2) * 6; x ? c.lineTo(x, y) : c.moveTo(x, y); } c.stroke(); }
    } else if (this.mode === 2) {
      for (let i = -20; i <= 20; i++) { c.beginPath(); c.moveTo(w / 2 + i * 6, h * 0.46); c.lineTo(w / 2 + i * w * 0.12, h); c.stroke(); }
      for (let k = 1; k < 14; k++) { const y = h * 0.46 + (h * 0.54) * (k / 14) ** 2; c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke(); }
    }
    const v = c.createRadialGradient(w / 2, h / 2, h * 0.2, w / 2, h / 2, w * 0.7); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,0.55)'); c.fillStyle = v; c.fillRect(0, 0, w, h);
    this._static = true;
  }
}
function hexA(hex, a) { const [r, g, b] = hexToRgb(hex); return `rgba(${(r * 255) | 0},${(g * 255) | 0},${(b * 255) | 0},${a})`; }
