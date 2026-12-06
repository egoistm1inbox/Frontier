// carview.js — realtime vehicle preview.
// Primary path: a small hand-written WebGPU renderer (WGSL lambert shading,
// turntable, per-part colours) — the same scene graph shape the C++ port will
// use. Fallback: Canvas2D side profile when WebGPU is unavailable.
// API: view.set({paint, roof, finish, suspensionMm}); view.start(); view.stop();

function hexToRgb(hex) {
  const n = parseInt(hex.replace('#', ''), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

// ── tiny mat4 helpers ─────────────────────────────────────────────────────────
const M = {
  ident: () => new Float32Array([1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]),
  mul(a, b) { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; },
  translate(x, y, z) { const m = M.ident(); m[12] = x; m[13] = y; m[14] = z; return m; },
  scale(x, y, z) { const m = M.ident(); m[0] = x; m[5] = y; m[10] = z; return m; },
  rotY(a) { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([c,0,-s,0, 0,1,0,0, s,0,c,0, 0,0,0,1]); },
  rotX(a) { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([1,0,0,0, 0,c,s,0, 0,-s,c,0, 0,0,0,1]); },
  perspective(fov, asp, near, far) { const f = 1 / Math.tan(fov / 2), nf = 1 / (near - far); return new Float32Array([f / asp,0,0,0, 0,f,0,0, 0,0,far * nf,-1, 0,0,far * near * nf,0]); },
  lookAt(eye, at) {
    const z = norm3(sub3(eye, at)), x = norm3(cross3([0, 1, 0], z)), y = cross3(z, x);
    return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0,
      -dot3(x, eye), -dot3(y, eye), -dot3(z, eye), 1]);
  },
};
const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm3 = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

// Box geometry (positions + normals, indexed) centred at origin.
function boxGeo(w, h, d) {
  const x = w / 2, y = h / 2, z = d / 2;
  const faces = [
    { n: [0, 0, 1], v: [[-x, -y, z], [x, -y, z], [x, y, z], [-x, y, z]] },
    { n: [0, 0, -1], v: [[x, -y, -z], [-x, -y, -z], [-x, y, -z], [x, y, -z]] },
    { n: [1, 0, 0], v: [[x, -y, z], [x, -y, -z], [x, y, -z], [x, y, z]] },
    { n: [-1, 0, 0], v: [[-x, -y, -z], [-x, -y, z], [-x, y, z], [-x, y, -z]] },
    { n: [0, 1, 0], v: [[-x, y, z], [x, y, z], [x, y, -z], [-x, y, -z]] },
    { n: [0, -1, 0], v: [[-x, -y, -z], [x, -y, -z], [x, -y, z], [-x, -y, z]] },
  ];
  const pos = [], nor = [], idx = [];
  for (const f of faces) {
    const base = pos.length / 3;
    for (const v of f.v) { pos.push(...v); nor.push(...f.n); }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  return { pos: new Float32Array(pos), nor: new Float32Array(nor), idx: new Uint16Array(idx) };
}

// Car scene graph: parts with a colour role. Body parts ride on the suspension;
// wheels/ground stay put. (x right, y up, z toward viewer-front)
function carParts() {
  const parts = [];
  const add = (role, w, h, d, x, y, z, body = true) => parts.push({ role, geo: boxGeo(w, h, d), x, y, z, body });
  add('paint', 1.82, 0.52, 4.30, 0, 0.62, 0);            // main body
  add('paint', 1.74, 0.30, 1.10, 0, 0.50, -1.95);         // nose
  add('paint', 1.86, 0.16, 0.55, 0, 0.98, 1.95);          // rear deck / wing base
  add('dark', 1.90, 0.07, 0.50, 0, 1.10, 2.02);           // wing
  add('roof', 1.58, 0.50, 2.05, 0, 1.12, 0.28);           // cabin (roof colour + glass tone)
  add('dark', 1.84, 0.30, 4.34, 0, 0.34, 0);              // lower trim / splitter shadow
  add('dark', 1.50, 0.13, 0.06, 0, 0.66, -2.16);          // front lamps strip
  add('dark', 1.54, 0.12, 0.06, 0, 0.70, 2.16);           // rear lamps strip
  // wheels
  for (const [wx, wz] of [[-0.86, -1.42], [0.86, -1.42], [-0.86, 1.42], [0.86, 1.42]]) {
    parts.push({ role: 'tyre', geo: boxGeo(0.30, 0.68, 0.68), x: wx, y: 0.34, z: wz, body: false, wheel: true });
    parts.push({ role: 'rim', geo: boxGeo(0.32, 0.40, 0.40), x: wx, y: 0.34, z: wz, body: false, wheel: true });
  }
  return parts;
}

const ROLE_COLORS = {
  paint: (v) => hexToRgb(v.paint),
  roof: (v) => hexToRgb(v.roof),
  dark: () => [0.07, 0.07, 0.09],
  tyre: () => [0.03, 0.03, 0.035],
  rim: () => [0.55, 0.58, 0.62],
};

export function createCarView(canvas) {
  const view = {
    state: { paint: '#c2410c', roof: '#17181c', finish: 'Gloss', suspensionMm: 0 },
    raf: 0, t0: performance.now(),
    set(s) { Object.assign(this.state, s); },
    start() { if (!this.raf) { const loop = () => { this.draw(); this.raf = requestAnimationFrame(loop); }; loop(); } },
    stop() { cancelAnimationFrame(this.raf); this.raf = 0; },
    draw() {},
  };

  async function initGPU() {
    if (!navigator.gpu) return false;
    try {
      const adapter = await navigator.gpu.requestAdapter();
      if (!adapter) return false;
      const device = await adapter.requestDevice();
      const ctx = canvas.getContext('webgpu');
      const format = navigator.gpu.getPreferredCanvasFormat();
      ctx.configure({ device, format, alphaMode: 'opaque' });

      const shader = `
        struct U { mvp: mat4x4<f32>, model: mat4x4<f32>, color: vec4<f32>, light: vec4<f32> };
        @group(0) @binding(0) var<uniform> u: U;
        struct VOut { @builtin(position) p: vec4<f32>, @location(0) n: vec3<f32>, @location(1) wp: vec3<f32> };
        @vertex fn vs(@location(0) pos: vec3<f32>, @location(1) nor: vec3<f32>) -> VOut {
          var o: VOut;
          o.p = u.mvp * vec4<f32>(pos, 1.0);
          o.n = (u.model * vec4<f32>(nor, 0.0)).xyz;
          o.wp = (u.model * vec4<f32>(pos, 1.0)).xyz;
          return o;
        }
        @fragment fn fs(i: VOut) -> @location(0) vec4<f32> {
          let n = normalize(i.n);
          let l = normalize(u.light.xyz);
          let diff = max(dot(n, l), 0.0);
          let viewDir = normalize(vec3<f32>(0.0, 2.2, 6.5) - i.wp);
          let hv = normalize(l + viewDir);
          let spec = pow(max(dot(n, hv), 0.0), u.light.w) * 0.55;
          let c = u.color.rgb * (0.30 + 0.75 * diff) + spec;
          return vec4<f32>(c, 1.0);
        }`;
      const module = device.createShaderModule({ code: shader });
      const pipeline = device.createRenderPipeline({
        layout: 'auto',
        vertex: { module, entryPoint: 'vs', buffers: [{ arrayStride: 24, attributes: [
          { shaderLocation: 0, offset: 0, format: 'float32x3' },
          { shaderLocation: 1, offset: 12, format: 'float32x3' }] }] },
        fragment: { module, entryPoint: 'fs', targets: [{ format }] },
        primitive: { topology: 'triangle-list' },
        depthStencil: { format: 'depth24plus', depthWriteEnabled: true, depthCompare: 'less' },
      });

      const parts = carParts().map((p) => {
        const verts = new Float32Array(p.geo.pos.length + p.geo.nor.length);
        // interleaved pos+normal
        const inter = new Float32Array((p.geo.pos.length / 3) * 6);
        for (let i = 0, v = 0; i < p.geo.pos.length; i += 3, v += 6) {
          inter.set([p.geo.pos[i], p.geo.pos[i + 1], p.geo.pos[i + 2], p.geo.nor[i], p.geo.nor[i + 1], p.geo.nor[i + 2]], v);
        }
        const vb = device.createBuffer({ size: inter.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
        device.queue.writeBuffer(vb, 0, inter);
        const ib = device.createBuffer({ size: p.geo.idx.byteLength, usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST });
        device.queue.writeBuffer(ib, 0, p.geo.idx);
        const ub = device.createBuffer({ size: 256, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
        const bg = device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: ub } }] });
        return { ...p, vb, ib, ub, bg, count: p.geo.idx.length };
      });
      // ground disc (simple large dark plane part)
      let depthTex = null;

      view.draw = () => {
        const w = canvas.width = canvas.clientWidth * devicePixelRatio | 0;
        const h = canvas.height = canvas.clientHeight * devicePixelRatio | 0;
        if (!w || !h) return;
        if (!depthTex || depthTex.width !== w || depthTex.height !== h) {
          depthTex = device.createTexture({ size: [w, h], format: 'depth24plus', usage: GPUTextureUsage.RENDER_ATTACHMENT });
        }
        const t = (performance.now() - view.t0) / 1000;
        const proj = M.perspective(0.72, w / h, 0.1, 100);
        const camPos = [Math.sin(t * 0.35) * 6.4, 2.5, Math.cos(t * 0.35) * 6.4];
        const viewM = M.lookAt(camPos, [0, 0.55, 0]);
        const spin = M.rotY(t * 0.35);
        const susp = view.state.suspensionMm / 1000;
        const specPow = view.state.finish === 'Gloss' ? 60 : view.state.finish === 'Metallic' ? 90 : view.state.finish === 'Satin' ? 32 : 10;
        const enc = device.createCommandEncoder();
        const pass = enc.beginRenderPass({
          colorAttachments: [{ view: ctx.getCurrentTexture().createView(), clearValue: { r: 0.055, g: 0.06, b: 0.075, a: 1 }, loadOp: 'clear', storeOp: 'store' }],
          depthStencilAttachment: { view: depthTex.createView(), depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' },
        });
        pass.setPipeline(pipeline);
        for (const p of parts) {
          const lift = p.body ? susp : 0;
          let model = M.mul(M.translate(p.x, p.y + lift, p.z), M.scale(1, 1, 1));
          model = M.mul(spin, model);
          const mvp = M.mul(proj, M.mul(viewM, model));
          const col = ROLE_COLORS[p.role](view.state);
          const uni = new Float32Array(64);
          uni.set(mvp, 0); uni.set(model, 16);
          uni.set([col[0], col[1], col[2], 1], 32);
          uni.set([0.45, 0.8, 0.35, specPow], 36);
          device.queue.writeBuffer(p.ub, 0, uni);
          pass.setBindGroup(0, p.bg);
          pass.setVertexBuffer(0, p.vb);
          pass.setIndexBuffer(p.ib, 'uint16');
          pass.drawIndexed(p.count);
        }
        pass.end();
        device.queue.submit([enc.finish()]);
      };
      return true;
    } catch { return false; }
  }

  function init2D() {
    const g = canvas.getContext('2d');
    view.draw = () => {
      const w = canvas.width = canvas.clientWidth * devicePixelRatio | 0;
      const h = canvas.height = canvas.clientHeight * devicePixelRatio | 0;
      if (!w || !h) return;
      g.clearRect(0, 0, w, h);
      g.fillStyle = '#101216'; g.fillRect(0, 0, w, h);
      const s = view.state, cx = w / 2, ground = h * 0.78, L = w * 0.62, lift = -s.suspensionMm * h / 900;
      g.fillStyle = '#1b1e24'; g.fillRect(0, ground, w, 3);
      // body (side profile)
      g.fillStyle = s.paint;
      g.beginPath();
      g.moveTo(cx - L / 2, ground - 60 + lift);
      g.lineTo(cx - L / 2 + 30, ground - 105 + lift);
      g.lineTo(cx - L * 0.18, ground - 112 + lift);
      g.lineTo(cx - L * 0.05, ground - 150 + lift);
      g.lineTo(cx + L * 0.22, ground - 152 + lift);
      g.lineTo(cx + L * 0.34, ground - 110 + lift);
      g.lineTo(cx + L / 2, ground - 100 + lift);
      g.lineTo(cx + L / 2, ground - 58 + lift);
      g.closePath(); g.fill();
      g.fillStyle = s.roof;
      g.fillRect(cx - L * 0.04, ground - 148 + lift, L * 0.24, 40);
      for (const wx of [cx - L * 0.32, cx + L * 0.32]) {
        g.fillStyle = '#0a0a0c'; g.beginPath(); g.arc(wx, ground - 26, 30, 0, 7); g.fill();
        g.fillStyle = '#8b929c'; g.beginPath(); g.arc(wx, ground - 26, 15, 0, 7); g.fill();
      }
      g.fillStyle = '#cfd6df'; g.font = `${Math.max(11, h * 0.045)}px system-ui`;
      g.textAlign = 'center';
      g.fillText('WebGPU unavailable — 2D preview', cx, h * 0.12);
    };
  }

  initGPU().then((ok) => { if (!ok) init2D(); });
  return view;
}
