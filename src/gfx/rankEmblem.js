// Rank emblems: one unique holographic badge per rank, built like an After Effects comp — a stack of flat 3D
// layers (rings, brackets, chips, panels, grids, particles) at different depths, so tilting the emblem gives real
// parallax. Far layers get depth-of-field blur, some layers chromatic aberration, everything glows additively.
// Each rank has its own silhouette and palette; changing rank plays a staggered layer fly-in.
// All geometry is projected by hand onto a 2D canvas (ports to an immediate-mode renderer / C++ 1:1).
//
//   0 Beginner  · Ignition  — one thin steel ring, a hex core and a glowing amber 0
//   1 Rookie    · Chevron   — teal bracket arcs, dashed halo, stacked chevrons
//   2 Amateur   · Grid      — green perspective grid plate, translucent band, wired tags, chromatic arcs
//   3 Club Racer· Iris      — white lens rings, yellow side arcs, cyan settings panels
//   4 Semi-Pro  · Wing      — white swept brackets, orange core pillar, yellow base bar, an echo comp behind
//   5 Pro       · Orbit     — orange ring, segmented arcs, satellites on wires, red chips, a floating tag
//   6 Elite     · Crown     — magenta double hexagon, rotating prisms, gold crown, aberrated arcs
//   7 Master    · Apex      — gold: everything above at once, counter-rotating, with sparks and light rays

const TAU = Math.PI * 2;
const hex = (c) => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
const rgba = (c, a) => { const [r, g, b] = hex(c); return `rgba(${r},${g},${b},${Math.max(0, Math.min(1, a)).toFixed(3)})`; };
const ease = (x) => 1 - Math.pow(1 - Math.max(0, Math.min(1, x)), 3);
const SEG7 = { 0: 'abcdef', 1: 'bc', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgedc', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg' };
const SEGS = { a: [[0, 1], [1, 1]], b: [[1, 1], [1, 0.5]], c: [[1, 0.5], [1, 0]], d: [[0, 0], [1, 0]], e: [[0, 0], [0, 0.5]], f: [[0, 0.5], [0, 1]], g: [[0, 0.5], [1, 0.5]] };
const circ = (r, n = 64, a0 = 0, a1 = TAU) => Array.from({ length: n + 1 }, (_, i) => { const a = a0 + (a1 - a0) * i / n; return [Math.cos(a) * r, Math.sin(a) * r]; });
const ngon = (r, n, rot = 0) => Array.from({ length: n }, (_, i) => { const a = rot + i / n * TAU; return [Math.cos(a) * r, Math.sin(a) * r]; });
const rot2 = (pts, a, cx = 0, cy = 0) => { const c = Math.cos(a), s = Math.sin(a); return pts.map(([x, y]) => [cx + (x - cx) * c - (y - cy) * s, cy + (x - cx) * s + (y - cy) * c]); };
const chamfer = (x0, y0, x1, y1, k) => [[x0 + k, y1], [x1, y1], [x1, y0 + k], [x1 - k, y0], [x0, y0], [x0, y1 - k]];
// deterministic noise for particles
const hash = (n) => { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); };

export const EMBLEMS = [
  { name: 'Ignition', col: '#b9c6d3', acc: '#ffb347', blurb: 'One ring, one spark. Every driver starts here.' },
  { name: 'Chevron', col: '#45d6c8', acc: '#a8fff4', blurb: 'Teal brackets and stacked chevrons: you are moving up.' },
  { name: 'Grid', col: '#3ee08f', acc: '#d2ffe6', blurb: 'A perspective grid wired to the core. You know the tracks.' },
  { name: 'Iris', col: '#3ccfff', acc: '#ffd23f', blurb: 'A white lens with live readouts. Club-level focus.' },
  { name: 'Wing', col: '#ff8a2a', acc: '#ffd23f', blurb: 'Swept white brackets around a burning core pillar.' },
  { name: 'Orbit', col: '#ff7a2a', acc: '#ffe1b0', blurb: 'Satellites on wires and red chips in orbit. A professional.' },
  { name: 'Crown', col: '#ff4fb0', acc: '#ffcc55', blurb: 'Double hexagon, turning prisms and a gold crown.' },
  { name: 'Apex', col: '#ffc24a', acc: '#ffffff', blurb: 'Every layer at once. The top of the grid.' },
];

export class RankEmblem {
  /** @param {HTMLCanvasElement} canvas */
  constructor(canvas, { tier = 0, interactive = true, animate = true, yaw = -0.5, pitch = 0.42, intro = true, time = 2.4 } = {}) {
    this.canvas = canvas; this.ctx = canvas.getContext('2d');
    this.tier = tier; this.animate = animate;
    this.rest = { yaw, pitch }; this.cam = { yaw, pitch }; this.camT = { yaw, pitch };
    this.time = animate ? 0 : time; this.idleAt = 0;
    this.introAt = intro && animate ? 0 : -10;
    this.ro = new ResizeObserver(() => { if (!this.running) this.render(); });
    this.ro.observe(canvas);
    if (interactive) this._bind();
    if (animate) this.start(); else requestAnimationFrame(() => this.render());
  }
  set({ tier = this.tier } = {}) {
    if (tier === this.tier) return;
    this.tier = tier; this.introAt = this.time;
    if (!this.animate) { this.introAt = -10; this.render(); }
  }
  reset() { Object.assign(this.camT, this.rest); this.idleAt = 0; }
  start() {
    if (this.running) return; this.running = true;
    let last = performance.now();
    const tick = (now) => {
      if (!this.running) return;
      if (!this.canvas.isConnected) { this.destroy(); return; }
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      if (this.canvas.offsetParent !== null) { this._step(dt, now); this.render(); }
      this._raf = requestAnimationFrame(tick);
    };
    this._raf = requestAnimationFrame(tick);
  }
  stop() { this.running = false; cancelAnimationFrame(this._raf); }
  destroy() { this.stop(); this.ro.disconnect(); this._unbind?.(); }
  _step(dt, now) {
    this.time += dt;
    if (!this._drag && now > this.idleAt) {
      const sway = 0.05 + this.tier * 0.012;
      this.camT.yaw += (this.rest.yaw + Math.sin(this.time * 0.33) * sway - this.camT.yaw) * Math.min(1, dt * 0.8);
      this.camT.pitch += (this.rest.pitch + Math.sin(this.time * 0.25) * sway * 0.6 - this.camT.pitch) * Math.min(1, dt * 0.8);
    }
    for (const k of ['yaw', 'pitch']) this.cam[k] += (this.camT[k] - this.cam[k]) * Math.min(1, dt * 9);
  }
  _bind() {
    const c = this.canvas; let p = null;
    const down = (e) => { c.setPointerCapture(e.pointerId); p = { x: e.clientX, y: e.clientY }; this._drag = true; };
    const move = (e) => {
      if (!p) return;
      const k = c.width / (c.getBoundingClientRect().width || 1) / (window.devicePixelRatio || 1);
      this.camT.yaw += (e.clientX - p.x) * 0.009 * k; this.camT.pitch = Math.max(-1.35, Math.min(1.35, this.camT.pitch + (e.clientY - p.y) * 0.009 * k));
      p = { x: e.clientX, y: e.clientY };
      if (!this.running) { Object.assign(this.cam, this.camT); this.render(); }
    };
    const up = () => { p = null; this._drag = false; this.idleAt = performance.now() + 4000; };
    const dbl = () => { this.reset(); if (!this.running) { Object.assign(this.cam, this.camT); this.render(); } };
    c.addEventListener('pointerdown', down); c.addEventListener('pointermove', move); c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up); c.addEventListener('dblclick', dbl);
    c.style.touchAction = 'none'; c.style.cursor = 'grab';
    this._unbind = () => { c.removeEventListener('pointerdown', down); c.removeEventListener('pointermove', move); c.removeEventListener('pointerup', up); c.removeEventListener('pointercancel', up); c.removeEventListener('dblclick', dbl); };
  }

  // ---------------------------------------------------------------- projection + layer primitives
  _setup() {
    const c = this.canvas, r = c.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(1, Math.round((r.width || 300) * dpr)), h = Math.max(1, Math.round((r.height || 300) * dpr));
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    this.W = Math.min(w, h); this.cx = w / 2; this.cy = h / 2; this.u = this.W / 600;
    this.D = 3.8; this.F = this.W * 0.285 * this.D;
    const { yaw, pitch } = this.cam;
    this.cyw = Math.cos(yaw); this.syw = Math.sin(yaw); this.cp = Math.cos(pitch); this.sp = Math.sin(pitch);
  }
  /** Project a point of the current layer (x, y in layer units; layer z + intro offset). */
  P(x, y) {
    const L = this.L; x = x * L.s + L.ox; y = y * L.s + L.oy; const z = L.z;
    const x1 = x * this.cyw + z * this.syw, z1 = -x * this.syw + z * this.cyw;
    const y2 = y * this.cp - z1 * this.sp, z2 = y * this.sp + z1 * this.cp;
    const s = this.F / (this.D - z2);
    return [this.cx + x1 * s, this.cy - y2 * s];
  }
  _path(pts, close) { const g = this.ctx; g.beginPath(); pts.forEach(([x, y], i) => { const p = this.P(x, y); i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]); }); if (close) g.closePath(); }
  _col(c, a) { return this._tint ? rgba(this._tint, a * 0.55) : rgba(c, a); }
  line(pts, col, w = 2, a = 1, glow = 0, close = false) { const g = this.ctx; this._path(pts, close); g.strokeStyle = this._col(col, a * this.L.a); g.lineWidth = w * this.u; g.shadowColor = this._tint ? 'transparent' : rgba(col, a * this.L.a); g.shadowBlur = glow * this.u; g.stroke(); }
  fill(pts, col, a = 1, glow = 0) { const g = this.ctx; this._path(pts, true); g.fillStyle = this._col(col, a * this.L.a); g.shadowColor = this._tint ? 'transparent' : rgba(col, a * this.L.a); g.shadowBlur = glow * this.u; g.fill(); }
  ring(r, col, w = 2, a = 1, glow = 0, a0 = 0, a1 = TAU) { this.line(circ(r, Math.max(8, Math.ceil(Math.abs(a1 - a0) / TAU * 96)), a0, a1), col, w, a, glow); }
  band(r0, r1, a0, a1, col, a = 1, glow = 0) { const n = Math.max(3, Math.ceil(Math.abs(a1 - a0) / TAU * 80)); this.fill(circ(r1, n, a0, a1).concat(circ(r0, n, a1, a0)), col, a, glow); }
  dashes(r, n, duty, rot, col, w = 2, a = 1, glow = 0, skip = 0) { for (let i = 0; i < n; i++) { if (skip && i % skip === skip - 1) continue; const s = rot + i / n * TAU; this.ring(r, col, w, a, glow, s, s + TAU / n * duty); } }
  segs(r0, r1, n, duty, a0, a1, col, a = 1, glow = 0, lit = 1) { for (let i = 0; i < n; i++) { const s = a0 + (a1 - a0) * i / n, e = s + (a1 - a0) / n * duty; this.band(r0, r1, s, e, col, i / n < lit ? a : a * 0.18, i / n < lit ? glow : 0); } }
  dot(x, y, rpx, col, a = 1, glow = 0) { const g = this.ctx, p = this.P(x, y); g.beginPath(); g.arc(p[0], p[1], rpx * this.u, 0, TAU); g.fillStyle = this._col(col, a * this.L.a); g.shadowColor = this._tint ? 'transparent' : rgba(col, a * this.L.a); g.shadowBlur = glow * this.u; g.fill(); }
  digit(ch, x, y, s, col, w = 4, glow = 16, a = 1) {
    const segs = SEG7[ch]; if (!segs) return; const sw = s * 0.56, gap = s * 0.07;
    for (const k of segs) {
      const [[u0, v0], [u1, v1]] = SEGS[k], dx = u1 - u0, dy = v1 - v0, L = Math.hypot(dx, dy) || 1;
      this.line([[x - sw / 2 + u0 * sw + dx / L * gap, y - s / 2 + v0 * s + dy / L * gap], [x - sw / 2 + u1 * sw - dx / L * gap, y - s / 2 + v1 * s - dy / L * gap]], col, w, a, glow);
    }
  }
  /** Text laid onto the layer plane (affine approximation of the projection at the anchor). */
  text(str, x, y, size, col, a = 1, align = 'center', weight = 600) {
    const g = this.ctx, p = this.P(x, y), px = this.P(x + 0.01, y), py = this.P(x, y - 0.01), k = size / 10 / 0.01;
    g.save();
    g.setTransform((px[0] - p[0]) * k, (px[1] - p[1]) * k, (py[0] - p[0]) * k, (py[1] - p[1]) * k, p[0], p[1]);
    g.font = `${weight} 10px system-ui, sans-serif`; g.textAlign = align; g.textBaseline = 'middle';
    g.fillStyle = this._col(col, a * this.L.a); g.shadowColor = rgba(col, a * this.L.a); g.shadowBlur = 4;
    g.fillText(str, 0, 0); g.restore();
  }
  /** Draw fn three times: red / cyan fringes offset in screen space, then the real colours. */
  aberrate(fn, d = 2.4) {
    const g = this.ctx, o = d * this.u;
    g.save(); g.translate(-o, 0); this._tint = '#ff2a55'; fn(); g.restore();
    g.save(); g.translate(o, 0); this._tint = '#22d6ff'; fn(); g.restore();
    this._tint = null; fn();
  }

  // ---------------------------------------------------------------- composition
  /** layer(z, fn, {blur, delay, s, ox, oy}) runs fn with the layer's depth, intro animation and blur. */
  _layer(z, fn, o = {}) {
    const g = this.ctx, it = this.time - this.introAt - (o.delay ?? this._li++ * 0.055), e = this.introAt < -5 ? 1 : ease(it / 0.6);
    if (e <= 0) return;
    this.L = { z: z + (1 - e) * 1.1, s: (o.s ?? 1) * (0.82 + 0.18 * e), ox: o.ox || 0, oy: o.oy || 0, a: e * (o.a ?? 1) };
    const blur = (o.blur || 0) + Math.abs(z) * (o.dof ?? 0);
    if (blur > 0.2) g.filter = `blur(${(blur * this.u).toFixed(2)}px)`;
    fn(this.time);
    if (blur > 0.2) g.filter = 'none';
  }
  _dust(col, n, seed, spread = 1.5) {
    for (let i = 0; i < n; i++) {
      const z = -0.6 + hash(seed + i) * 1.4, x = (hash(seed + i * 3.1) - 0.5) * 2 * spread, y = (hash(seed + i * 7.7) - 0.5) * 2 * spread;
      const near = z > 0.45;
      this._layer(z, (t) => this.dot(x + Math.sin(t * 0.2 + i) * 0.02, y + Math.cos(t * 0.17 + i) * 0.02, near ? 5 : 1.6, col, near ? 0.25 : 0.5, near ? 0 : 4), { blur: near ? 7 : 0, delay: 0.3 });
    }
  }

  render() {
    if (!this.ctx) return;
    this._setup();
    const g = this.ctx;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, this.canvas.width, this.canvas.height);
    g.lineCap = 'round'; g.lineJoin = 'round'; g.globalCompositeOperation = 'lighter';
    this._li = 0; this._tint = null;
    const E = EMBLEMS[Math.max(0, Math.min(EMBLEMS.length - 1, this.tier))];
    // soft back glow
    { const r = this.W * 0.42, gr = g.createRadialGradient(this.cx, this.cy, 0, this.cx, this.cy, r); gr.addColorStop(0, rgba(E.col, 0.10 + this.tier * 0.012)); gr.addColorStop(1, rgba(E.col, 0)); g.fillStyle = gr; g.fillRect(this.cx - r, this.cy - r, r * 2, r * 2); }
    this['_t' + Math.max(0, Math.min(7, this.tier))](E, this.time);
    g.shadowBlur = 0; g.filter = 'none'; g.globalCompositeOperation = 'source-over';
  }

  // 0 · Ignition
  _t0(E, t) {
    const C = E.col, A = E.acc;
    this._layer(-0.25, () => { for (let i = 0; i < 90; i++) { const a = i / 90 * TAU; this.dot(Math.cos(a) * 0.95, Math.sin(a) * 0.95, 1.1, C, 0.35); } }, { dof: 5 });
    this._layer(0, () => { this.ring(0.78, C, 1.6, 0.55, 4); for (let i = 0; i < 4; i++) { const a = i * TAU / 4 + Math.PI / 4; this.line([[Math.cos(a) * 0.72, Math.sin(a) * 0.72], [Math.cos(a) * 0.84, Math.sin(a) * 0.84]], C, 2, 0.6); } });
    this._layer(0.1, () => { this.line(ngon(0.28, 6, Math.PI / 6), C, 2, 0.7, 6, true); this.fill(ngon(0.28, 6, Math.PI / 6), C, 0.05); });
    this._layer(0.2, () => { const p = 0.75 + 0.25 * Math.sin(t * 2.2); this.digit('0', 0, 0, 0.3, A, 6, 26, p); });
    this._layer(0.06, () => this.text('BEGINNER', 0, -0.55, 0.075, C, 0.6));
    this._dust(C, 8, 10);
  }
  // 1 · Chevron
  _t1(E, t) {
    const C = E.col, A = E.acc;
    this._layer(-0.3, () => this.dashes(1.0, 40, 0.5, t * 0.08, C, 2, 0.35, 4, 5), { dof: 5 });
    this._layer(-0.05, () => { this.ring(0.82, C, 3, 0.8, 10, Math.PI * 0.72, Math.PI * 1.28); this.ring(0.82, C, 3, 0.8, 10, -Math.PI * 0.28, Math.PI * 0.28); this.ring(0.7, C, 1, 0.3, 0); });
    this._layer(0.06, () => { for (const y of [-0.42, 0.42]) { this.line([[-0.62, y], [-0.3, y]], C, 1.4, 0.5); this.line([[0.3, y], [0.62, y]], C, 1.4, 0.5); this.dot(-0.62, y, 3, A, 0.9, 8); this.dot(0.62, y, 3, A, 0.9, 8); } });
    this._layer(0.14, () => { for (let i = 0; i < 3; i++) { const y = -0.18 + i * 0.16, a = 0.5 + 0.5 * Math.max(0, Math.sin(t * 3 - i * 0.9)); this.line([[-0.22, y - 0.1], [0, y + 0.06], [0.22, y - 0.1]], i === 2 ? A : C, 6, 0.4 + 0.6 * a, 18 * a); } });
    this._layer(0.24, () => { this.line(chamfer(-0.1, -0.62, 0.1, -0.36, 0.04), C, 2, 0.8, 8, true); this.digit('1', 0, -0.49, 0.17, A, 4, 18); });
    this._dust(C, 10, 20);
  }
  // 2 · Grid
  _t2(E, t) {
    const C = E.col, A = E.acc;
    this._layer(-0.35, () => { for (let i = -6; i <= 6; i++) { const f = 1 - Math.abs(i) / 7; this.line([[i * 0.2, -1.2], [i * 0.2, 1.2]], C, 1, 0.16 * f); this.line([[-1.2, i * 0.2], [1.2, i * 0.2]], C, 1, 0.16 * f); } }, { dof: 4 });
    this._layer(-0.1, () => { this.band(0.5, 0.78, 0, TAU, C, 0.14, 0); this.ring(0.78, C, 1.2, 0.4); });
    this._layer(0, () => { this.ring(0.48, C, 1.8, 0.8, 6); for (let i = 0; i < 40; i++) { const a = i / 40 * TAU; this.dot(Math.cos(a) * 0.62, Math.sin(a) * 0.62, 1, A, 0.4); } });
    this._layer(0.08, () => {
      const W = [[0.35, 0.34, 0.95, 0.62], [-0.3, 0.36, -0.9, 0.55], [0.4, -0.3, 0.92, -0.58], [-0.42, -0.25, -0.95, -0.4]];
      W.forEach(([x0, y0, x1, y1], i) => { this.line([[x0, y0], [(x0 + x1) / 2, y1], [x1, y1]], C, 1.4, 0.75, 4); this.fill(chamfer(x1 - (x1 > 0 ? 0 : 0.22), y1 - 0.035, x1 + (x1 > 0 ? 0.22 : 0), y1 + 0.035, 0.015), i === 0 ? A : C, 0.55 + 0.3 * Math.sin(t * 2 + i), 10); this.dot(x0, y0, 3, A, 0.9, 6); });
    });
    this._layer(0.18, () => this.aberrate(() => { this.ring(1.0, C, 3, 0.85, 8, Math.PI * 0.55 + Math.sin(t * 0.4) * 0.05, Math.PI * 1.15); this.ring(1.0, C, 3, 0.85, 8, -Math.PI * 0.45, Math.PI * 0.12 + Math.sin(t * 0.4) * 0.05); this.ring(0.9, C, 1.4, 0.5, 0, Math.PI * 1.25, Math.PI * 1.5); }, 2.2));
    this._layer(0.22, () => { for (const [a, c] of [[Math.PI * 0.55, A], [-Math.PI * 0.45, '#ffd23f']]) { const x = Math.cos(a) * 1.08, y = Math.sin(a) * 1.08; this.fill([[x, y + 0.05], [x - 0.045, y - 0.03], [x + 0.045, y - 0.03]], c, 0.9, 8); } });
    this._layer(0.12, () => { this.line([[-0.16, -0.2], [-0.22, -0.2], [-0.22, 0.2], [-0.16, 0.2]], C, 2.4, 0.8, 6); this.line([[0.16, -0.2], [0.22, -0.2], [0.22, 0.2], [0.16, 0.2]], C, 2.4, 0.8, 6); this.digit('2', 0, 0, 0.24, A, 5, 18); });
    this._dust(C, 14, 30);
  }
  // 3 · Iris
  _t3(E, t) {
    const C = E.col, Y = E.acc, W = '#ffffff';
    this._layer(-0.3, () => { this.ring(1.12, C, 1, 0.25); this.dashes(1.04, 90, 0.35, -t * 0.03, C, 1.4, 0.3, 0, 9); }, { dof: 4 });
    this._layer(-0.08, () => { this.band(0, 0.3, 0, TAU, '#0c2a3a', 0.6); this.ring(0.3, C, 1, 0.4); });
    this._layer(0, () => { this.ring(0.42, W, 9, 0.9, 16); this.ring(0.35, W, 3, 0.55, 6); });
    this._layer(0.05, () => { const p = 0.1 * Math.sin(t * 0.8); this.ring(0.56, Y, 6, 0.95, 14, Math.PI * 0.8 + p, Math.PI * 1.2 + p); this.ring(0.56, Y, 6, 0.95, 14, -Math.PI * 0.2 - p, Math.PI * 0.2 - p); });
    const panel = (x0, side, rows) => {
      const x1 = x0 + side * 0.62, xa = Math.min(x0, x1), xb = Math.max(x0, x1);
      this.fill(chamfer(xa, -0.34, xb, 0.34, 0.06), '#1b3346', 0.55); this.line(chamfer(xa, -0.34, xb, 0.34, 0.06), C, 1.4, 0.6, 4, true);
      this.text(side < 0 ? 'BASIC SETTING' : 'TELEMETRY', xa + 0.31, 0.27, 0.05, Y, 0.9);
      rows.forEach((v, i) => { const y = 0.15 - i * 0.12, bx = xa + 0.06; this.fill([[bx, y - 0.035], [bx + 0.36, y - 0.035], [bx + 0.39, y + 0.035], [bx + 0.03, y + 0.035]], '#c8d8e8', 0.18); this.fill([[bx, y - 0.035], [bx + 0.36 * v, y - 0.035], [bx + 0.36 * v + 0.03, y + 0.035], [bx + 0.03, y + 0.035]], i === 2 ? '#ff5a3a' : '#c8d8e8', 0.5); this.fill(chamfer(xb - 0.13, y - 0.04, xb - 0.05, y + 0.04, 0.015), C, 0.8, 10); });
    };
    this._layer(0.14, () => panel(-0.66, -1, [0.86, 0.72, 0.68 + 0.08 * Math.sin(t), 0.43]));
    this._layer(0.1, () => panel(0.66, 1, [0.64, 0.91, 0.38, 0.77 + 0.06 * Math.sin(t * 1.3)]), { a: 0.75 });
    this._layer(0.2, () => this.digit('3', 0, 0, 0.26, W, 5, 20));
    this._dust(C, 14, 40);
  }
  // 4 · Wing
  _wing(E, t, digit = true) {
    const O = E.col, Y = E.acc, W = '#e8eef5';
    const bracket = (s) => this.line([[s * 0.28, 0.92], [s * 0.72, 0.8], [s * 0.98, 0.42], [s * 1.02, -0.05], [s * 0.9, -0.42], [s * 0.82, -0.42]], W, 3, 0.8, 8);
    this._layer(-0.12, () => { bracket(-1); bracket(1); this.line([[-0.98, -0.12], [-0.74, -0.12], [-0.68, -0.18]], W, 2.4, 0.6, 4); this.line([[0.98, -0.12], [0.74, -0.12], [0.68, -0.18]], W, 2.4, 0.6, 4); });
    this._layer(-0.02, () => { for (let i = 0; i < 4; i++) { const y = 0.5 - i * 0.24; this.line([[-0.62, y], [-0.32, y], [-0.27, y - 0.04]], i % 2 ? W : O, 2, 0.55, 4); this.line([[0.62, y + 0.06], [0.34, y + 0.06], [0.29, y + 0.02]], i % 2 ? O : W, 2, 0.4, 4); } });
    this._layer(0.04, () => { const p = 0.6 + 0.4 * Math.sin(t * 2.6); this.fill([[-0.13, 0.62], [0.13, 0.62], [0.13, -0.5], [-0.13, -0.5]], O, 0.22 + 0.1 * p, 18); this.line([[-0.13, 0.62], [0.13, 0.62], [0.13, -0.5], [-0.13, -0.5]], O, 2, 0.8, 10, true); this.line([[-0.07, 0.5], [-0.07, -0.38]], O, 1.4, 0.6); this.line([[0.07, 0.5], [0.07, -0.38]], O, 1.4, 0.6); this.line([[-0.05, -0.12], [-0.05, -0.28], [0.05, -0.28], [0.05, -0.12]], '#ffe2b8', 3, 0.95, 12); });
    this._layer(0.12, () => this.line([[-0.82, -0.52], [-0.62, -0.52], [-0.52, -0.62], [0.52, -0.62], [0.62, -0.52], [0.82, -0.52]], Y, 5, 0.95, 18));
    this._layer(0.2, () => { for (let i = 0; i < 26; i++) { const k = hash(i + 4), x = -0.1 + k * 0.5, y = -0.62 + ((t * 0.25 + hash(i * 3.3)) % 1) * 1.2; this.dot(x + y * 0.3, y, 1.4, '#fff3dc', 0.7 * (1 - Math.abs(y) / 0.7), 4); } this.dot(0, -0.6, 9, '#fff3dc', 0.8, 30); });
    if (digit) this._layer(0.16, () => this.digit('4', 0, 0.22, 0.18, '#fff3dc', 4, 16));
  }
  _t4(E, t) {
    // echo comp behind, up-right (as in a layered AE comp)
    const saved = this._layer.bind(this);
    this._layer = (z, fn, o = {}) => saved(z - 0.7, fn, { ...o, s: 0.45, ox: 0.75, oy: 0.62, a: 0.4, blur: 2.5, delay: 0.35 });
    this._wing(E, t + 1.3, false);
    this._layer = saved;
    this._wing(E, t, true);
    this._dust('#ffd9a8', 12, 50);
  }
  // 5 · Orbit
  _orbit(E, t, digit = '5') {
    const O = E.col, L = E.acc;
    this._layer(-0.22, () => { this.segs(1.05, 1.1, 22, 0.55, Math.PI * 0.62, Math.PI * 1.32, '#ffb347', 0.8, 8); this.segs(1.13, 1.15, 10, 0.4, Math.PI * 1.36, Math.PI * 1.62, '#ffb347', 0.5, 0); }, { dof: 3 });
    this._layer(-0.12, () => { this.ring(1.0, O, 2.6, 0.85, 10); this.ring(0.96, O, 6, 0.55, 8, Math.PI * 0.9, Math.PI * 1.25); this.ring(0.82, O, 1, 0.3); });
    this._layer(-0.05, () => { for (let i = 0; i < 70; i++) { const a = i / 70 * TAU + t * 0.04; this.dot(Math.cos(a) * 0.55, Math.sin(a) * 0.55, 1, O, 0.5); } this.ring(0.42, O, 1, 0.35); });
    const sats = [[0.62, 2.2, 0.0], [0.7, 1.15, 0.05], [0.5, -1.5, 0.08], [0.58, 0.1, 0.03]];
    this._layer(0.02, () => sats.forEach(([r, a0, dz], i) => { const a = a0 + Math.sin(t * 0.3 + i) * 0.08, x = Math.cos(a) * r, y = Math.sin(a) * r; this.line([[0, 0], [x, y]], L, 1.2, 0.55, 4); this.dot(x, y, 4, L, 0.95, 12); this.ring(0.05, O, 1.2, 0.6); }));
    this._layer(0.06, () => { this.line([[-0.6, 0.02], [-0.2, 0.02]], L, 1.2, 0.6, 4); this.dot(-0.45, 0.02, 6, L, 0.95, 14); this.dot(-0.3, 0.02, 2.5, L, 0.8, 6); this.digit('3', -0.66, 0.06, 0.07, L, 2, 6, 0.7); });
    this._layer(0.1, () => { this.ring(0.2, O, 1, 0.45); this.ring(0.13, O, 2, 0.7, 8); this.ring(0.07, '#fff1d8', 5, 0.95, 24); this.dot(0, 0, 9, '#fff6e6', 0.9, 30); });
    this._layer(0.18, () => { const b = 0.04 * Math.sin(t * 1.6); for (const [x, y, k] of [[0.14, -0.03 + b, 1.45], [0.3, -0.16 + b, 1.2]]) { const sq = rot2(chamfer(-0.1, -0.1, 0.1, 0.1, 0.0), 0.5).map(([px, py]) => [px * k + x, py * k + y]); this.fill(sq, '#ff4a1f', 0.55, 10); this.line(sq, '#ffd9a8', 3, 0.95, 16, true); } });
    this._layer(0.24, () => { const pts = [[0.32, -0.16], [0.5, -0.24], [0.52, -0.34], [0.86, -0.34], [0.86, -0.5], [0.56, -0.5]]; this.line(pts, O, 1.6, 0.7, 6, true); this.fill(pts, O, 0.08); this.digit(digit, 0.72, -0.42, 0.12, '#ffe1b0', 3.4, 14); });
  }
  _t5(E, t) { this._orbit(E, t, '5'); this._dust('#ffb070', 16, 60); }
  // 6 · Crown
  _crown(E, t, digit = '6') {
    const M = E.col, G = E.acc;
    this._layer(-0.24, () => { const r = t * 0.06; this.line(ngon(1.0, 6, r + Math.PI / 6), M, 2.2, 0.7, 8, true); this.line(ngon(0.94, 6, r + Math.PI / 6), M, 1, 0.4, 0, true); }, { dof: 3 });
    this._layer(-0.08, () => { for (let i = 0; i < 3; i++) { const a = -t * 0.25 + i * TAU / 3, x = Math.cos(a) * 0.8, y = Math.sin(a) * 0.8, tri = rot2([[0.07, 0], [-0.05, 0.05], [-0.05, -0.05]], a + Math.PI).map(([px, py]) => [px + x, py + y]); this.fill(tri, G, 0.85, 10); } });
    this._layer(0, () => { this.ring(0.6, M, 2, 0.8, 8); for (let i = 0; i < 12; i++) { const a = i / 12 * TAU + t * 0.1; this.line([[Math.cos(a) * 0.6, Math.sin(a) * 0.6], [Math.cos(a) * 0.68, Math.sin(a) * 0.68]], M, 3, 0.7, 6); } });
    this._layer(0.16, () => this.aberrate(() => { this.ring(0.86, M, 3, 0.9, 6, Math.PI * 0.6, Math.PI * 0.95); this.ring(0.86, M, 3, 0.9, 6, Math.PI * 1.6, Math.PI * 1.95); }, 2.6));
    this._layer(0.12, () => { const y = 0.28, p = 0.7 + 0.3 * Math.sin(t * 2); const cr = [[-0.26, y], [-0.3, y + 0.24], [-0.14, y + 0.12], [0, y + 0.3], [0.14, y + 0.12], [0.3, y + 0.24], [0.26, y]]; this.fill(cr, G, 0.2 * p, 0); this.line(cr, G, 3.4, 0.95, 20 * p, true); [[-0.3, y + 0.24], [0, y + 0.3], [0.3, y + 0.24]].forEach(([x, yy]) => this.dot(x, yy, 4, '#fff3cc', 0.95, 12)); });
    this._layer(0.2, () => { this.fill(ngon(0.2, 6, Math.PI / 6), M, 0.2, 10); this.line(ngon(0.2, 6, Math.PI / 6), M, 2.4, 0.9, 12, true); this.digit(digit, 0, -0.02, 0.2, '#ffe6f4', 4.5, 18); });
    this._layer(0.05, () => { for (const s of [-1, 1]) this.line([[s * 0.72, -0.5], [s * 0.86, -0.36], [s * 0.86, 0.2]], G, 2, 0.7, 6); });
  }
  _t6(E, t) { this._crown(E, t, '6'); this._dust('#ff9ad0', 18, 70); }
  // 7 · Apex — everything, gold
  _t7(E, t) {
    const Gd = E.col, W = '#ffffff';
    // light rays
    this._layer(-0.4, () => { for (let i = 0; i < 12; i++) { const a = i / 12 * TAU + t * 0.05; this.fill([[0, 0], [Math.cos(a - 0.04) * 1.5, Math.sin(a - 0.04) * 1.5], [Math.cos(a + 0.04) * 1.5, Math.sin(a + 0.04) * 1.5]], Gd, 0.05); } }, { dof: 6 });
    this._layer(-0.3, () => { this.dashes(1.18, 60, 0.6, t * 0.2, Gd, 2.4, 0.6, 6, 6); this.dashes(1.24, 24, 0.3, -t * 0.12, '#ff8a2a', 3, 0.6, 6); }, { dof: 3 });
    this._layer(-0.18, () => { const r = -t * 0.08; this.line(ngon(1.04, 6, r + Math.PI / 6), Gd, 2, 0.6, 8, true); });
    this._layer(-0.1, () => this.aberrate(() => { this.ring(0.98, Gd, 3, 0.9, 10, Math.PI * 0.55 + t * 0.15, Math.PI * 1.1 + t * 0.15); this.ring(0.98, Gd, 3, 0.9, 10, -Math.PI * 0.45 + t * 0.15, Math.PI * 0.1 + t * 0.15); }, 2.6));
    // wing brackets
    this._layer(-0.04, () => { for (const s of [-1, 1]) this.line([[s * 0.3, 0.86], [s * 0.7, 0.74], [s * 0.92, 0.4], [s * 0.95, -0.05], [s * 0.85, -0.4], [s * 0.76, -0.4]], W, 3, 0.75, 10); });
    this._layer(0.0, () => { for (let i = 0; i < 24; i++) { if (i % 4 === 3) continue; const a = -t * 0.9 + i / 24 * TAU; this.ring(0.6, Gd, 2.4, 0.7, 12, a, a + 0.16); } for (let i = 0; i < 9; i++) { const a = t * 1.3 + i / 9 * TAU; this.ring(0.44, '#ffe6a8', 1.8, 0.6, 10, a, a + 0.35); } });
    // satellites + core
    this._layer(0.06, () => { for (let i = 0; i < 6; i++) { const a = i / 6 * TAU + t * 0.12, r = 0.5 + 0.22 * hash(i), x = Math.cos(a) * r, y = Math.sin(a) * r; this.line([[0, 0], [x, y]], Gd, 1.2, 0.5, 4); this.dot(x, y, 4, '#fff1cc', 0.95, 12); } });
    this._layer(0.12, () => { this.ring(0.16, Gd, 2, 0.8, 10); this.ring(0.09, '#fff3d6', 6, 1, 28); this.dot(0, 0, 12, '#ffffff', 0.9, 40); });
    // crown + chips + tag
    this._layer(0.18, () => { const y = 0.3, cr = [[-0.24, y], [-0.28, y + 0.22], [-0.12, y + 0.11], [0, y + 0.28], [0.12, y + 0.11], [0.28, y + 0.22], [0.24, y]]; this.line(cr, '#fff1cc', 3.4, 0.95, 22, true); });
    this._layer(0.22, () => { const b = 0.04 * Math.sin(t * 2); for (const [x, y, k] of [[0.16, -0.12 + b, 0.8], [0.26, -0.2 + b, 0.65]]) { const sq = rot2(chamfer(-0.1, -0.1, 0.1, 0.1, 0), 0.5).map(([px, py]) => [px * k + x, py * k + y]); this.fill(sq, '#ff6a1f', 0.5, 10); this.line(sq, '#fff1cc', 2.6, 0.95, 16, true); } });
    this._layer(0.28, () => { const pts = [[0.36, -0.24], [0.52, -0.3], [0.54, -0.4], [0.9, -0.4], [0.9, -0.56], [0.58, -0.56]]; this.line(pts, Gd, 1.6, 0.8, 8, true); this.fill(pts, Gd, 0.1); this.digit('7', 0.76, -0.48, 0.12, '#fff3d6', 3.4, 16); });
    this._layer(0.14, () => this.line([[-0.78, -0.62], [-0.58, -0.62], [-0.48, -0.72], [0.48, -0.72], [0.58, -0.62], [0.78, -0.62]], '#ffd23f', 4.5, 0.95, 20));
    // sparks orbiting
    this._layer(0.1, () => { for (let i = 0; i < 28; i++) { const a = t * (0.6 + hash(i) * 0.6) + i * 0.7, r = 0.7 + hash(i * 2.3) * 0.5; this.dot(Math.cos(a) * r, Math.sin(a) * r, 1.6, i % 3 ? '#ffe1a0' : '#ff8a2a', 0.8, 6); } });
    this._dust('#ffd98a', 22, 80);
  }
}
