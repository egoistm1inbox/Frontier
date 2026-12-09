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
//   4 Semi-Pro  · Compass   — blue→magenta compass rose, crosshair, radar sweep with target blips
//   5 Pro       · Circuit   — circuit traces from a red core to blinking LED chips, pulses running along them
//   6 Elite     · Glyph     — segmented white arcs, triangle ring, glyph code on the axes, winged violet crest
//   7 Master    · Phoenix   — a flat geometric flame crest in a gold chevron shield, embers and light rays
//
// Badges sit flat (face-on) by default; dragging tilts them and they ease back. Around every badge an insignia
// ring accumulates one more symbol group per rank, and its tick ring lights up with the XP earned in the rank.

const TAU = Math.PI * 2;
const hex = (c) => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
const rgba = (c, a) => { const [r, g, b] = hex(c); return `rgba(${r},${g},${b},${Math.max(0, Math.min(1, a)).toFixed(3)})`; };
const mix = (a, b, k) => { const A = hex(a), B = hex(b); return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * k).toString(16).padStart(2, '0')).join(''); };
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
  { name: 'Compass', col: '#5b8cff', acc: '#ff4f8b', blurb: 'A compass rose with a live radar sweep. You read the whole track.' },
  { name: 'Circuit', col: '#2ee88a', acc: '#ff3b5c', blurb: 'Circuit traces wired to a red core. A professional build.' },
  { name: 'Glyph', col: '#b06bff', acc: '#ffffff', blurb: 'Segmented arcs, glyph code and a winged crest.' },
  { name: 'Phoenix', col: '#ff2d55', acc: '#ffc24a', blurb: 'A flame crest inside every ring you have earned. The top of the grid.' },
];

export class RankEmblem {
  /** @param {HTMLCanvasElement} canvas */
  constructor(canvas, { tier = 0, progress = null, interactive = true, animate = true, yaw = 0, pitch = 0, intro = true, time = 2.4 } = {}) {
    this.canvas = canvas; this.ctx = canvas.getContext('2d');
    this.tier = tier; this.progress = progress; this.animate = animate;
    this.rest = { yaw, pitch }; this.cam = { yaw, pitch }; this.camT = { yaw, pitch };
    this.time = animate ? 0 : time; this.idleAt = 0;
    this.introAt = intro && animate ? 0 : -10;
    this.ro = new ResizeObserver(() => { if (!this.running) this.render(); });
    this.ro.observe(canvas);
    if (interactive) this._bind();
    if (animate) this.start(); else requestAnimationFrame(() => this.render());
  }
  set({ tier = this.tier, progress = this.progress } = {}) {
    if (tier === this.tier) { if (progress !== this.progress) { this.progress = progress; if (!this.running) this.render(); } return; }
    this.tier = tier; this.progress = progress; this.introAt = this.time;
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
    if (!this._drag && now > this.idleAt) {            // flat 2D by default: ease back to face-on after a drag
      this.camT.yaw += (this.rest.yaw - this.camT.yaw) * Math.min(1, dt * 1.6);
      this.camT.pitch += (this.rest.pitch - this.camT.pitch) * Math.min(1, dt * 1.6);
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
    this._insignia(E, this.time);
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
    this._layer(0.14, () => panel(-0.66, -1, [0.86, 0.72, 0.68 + 0.08 * Math.sin(t), 0.43]), { s: 0.86 });
    this._layer(0.1, () => panel(0.66, 1, [0.64, 0.91, 0.38, 0.77 + 0.06 * Math.sin(t * 1.3)]), { a: 0.75, s: 0.86 });
    this._layer(0.2, () => this.digit('3', 0, 0, 0.26, W, 5, 20));
    this._dust(C, 14, 40);
  }
  // ---------------------------------------------------------------- insignia: symbols accumulate with XP
  // Every rank keeps the symbols of the ranks below it and adds its own, so a higher rank always carries more marks.
  // The tick ring lights up clockwise with the XP earned inside the current rank (progress 0..1).
  //   all: XP tick ring · Rookie+: cardinal arrows · Amateur+: outer ring · Club Racer+: side brackets
  //   Semi-Pro+: base diamonds · Pro+: glyph code · Elite+: wings · Master: flame crown
  _insignia(E, t) {
    const T = this.tier, C = E.col, A = E.acc, W = '#e8eef5', p = this.progress;
    const P = (r, a) => [Math.cos(a) * r, Math.sin(a) * r], UP = Math.PI / 2;
    this._layer(0, () => {
      for (let i = 0; i < 60; i++) {
        const a = UP - i / 60 * TAU, lit = p != null && i / 60 < p, major = i % 5 === 0;
        this.line([P(1.15, a), P(major ? 1.21 : 1.18, a)], lit ? C : W, major ? 2 : 1.3, lit ? 0.95 : p == null ? 0.3 : 0.14, lit ? 6 : 0);
      }
      if (p != null && p > 0 && p < 1) { const a = UP - p * TAU; this.dot(...P(1.18, a), 3, A, 0.95, 10); }
    }, { delay: 0.05 });
    if (T >= 1) this._layer(0.02, () => { for (let k = 0; k < 4; k++) { const a = UP + k * Math.PI / 2; this.fill([P(1.235, a), P(1.32, a - 0.032), P(1.32, a + 0.032)], k === 0 ? A : W, k === 0 ? 0.95 : 0.7, 6); } });
    if (T >= 2) this._layer(-0.02, () => { for (let k = 0; k < 4; k++) { const a = UP + k * Math.PI / 2; this.ring(1.37, W, 1.2, 0.4, 0, a + 0.1, a + Math.PI / 2 - 0.1); } });
    if (T >= 3) this._layer(0.03, () => { for (const a of [0, Math.PI]) { this.ring(1.44, C, 2.4, 0.85, 8, a - 0.2, a + 0.2); for (const e of [-0.2, 0.2]) this.line([P(1.41, a + e), P(1.47, a + e)], C, 2.4, 0.85, 6); this.dot(...P(1.44, a), 2.4, W, 0.9, 6); } });
    if (T >= 4) this._layer(0.04, () => { const d = (x, y, s) => [[x, y + s], [x + s, y], [x, y - s], [x - s, y]]; this.fill(d(0, -1.46, 0.05), C, 0.9, 10); this.fill(d(-0.13, -1.43, 0.024), W, 0.75, 4); this.fill(d(0.13, -1.43, 0.024), W, 0.75, 4); });
    if (T >= 5) this._layer(0.03, () => { for (const a of [Math.PI / 4, Math.PI * 3 / 4]) for (let j = -1; j <= 1; j++) { const b = a + j * 0.034, on = 0.55 + 0.45 * Math.sin(t * 2.2 + j * 1.7 + a * 3); this.line([P(1.38, b), P(j ? 1.46 : 1.5, b)], j ? W : C, 2.2, 0.5 + 0.4 * on, j ? 0 : 6); } });
    if (T >= 6) this._layer(0.05, () => { for (const s of [-1, 1]) for (let j = 0; j < 2; j++) { const o = j * 0.08; this.line([[s * (0.93 + o), -1.02 + o * 0.4], [s * (1.24 + o), -0.62 + o * 0.4]], j ? W : C, j ? 2 : 4, j ? 0.6 : 0.9, j ? 0 : 10); } });
    if (T >= 7) this._layer(0.06, () => { const f = 0.85 + 0.15 * Math.sin(t * 3); this.fill([[-0.055, 1.34], [0, 1.34 + 0.2 * f], [0.055, 1.34]], A, 0.95, 16); for (const s of [-1, 1]) this.fill([[s * 0.09, 1.32], [s * 0.15, 1.32 + 0.12 * f], [s * 0.19, 1.3]], A, 0.8, 10); });
  }

  // 4 · Compass — a compass rose with a gradient tick ring, crosshair, radar sweep and target blips
  _t4(E, t) {
    const C = E.col, A = E.acc, W = '#e8eef5', P = (r, a) => [Math.cos(a) * r, Math.sin(a) * r];
    this._layer(-0.28, () => { this.band(0, 0.52, 0, TAU, W, 0.05); for (let i = -5; i <= 5; i++) for (let j = -5; j <= 5; j++) { const x = i * 0.09, y = j * 0.09; if (x * x + y * y < 0.25) this.dot(x, y, 0.8, W, 0.25); } this.ring(0.52, W, 1, 0.3); }, { dof: 4 });
    this._layer(-0.1, () => { this.line([[-0.95, 0], [0.95, 0]], W, 1, 0.3); this.line([[0, -0.95], [0, 0.95]], W, 1, 0.3); this.ring(0.7, W, 1, 0.22); });
    this._layer(0, () => {
      for (let i = 0; i < 96; i++) {
        const a = Math.PI / 2 - i / 96 * TAU, k = 0.5 - 0.5 * Math.cos(i / 96 * TAU), major = i % 24 === 0;
        this.line([P(major ? 0.84 : 0.9, a), P(0.99, a)], mix(C, A, k), major ? 2.6 : 1.6, major ? 1 : 0.75, major ? 8 : 0);
      }
    });
    this._layer(0.04, () => { [['N', Math.PI / 2], ['E', 0], ['S', -Math.PI / 2], ['W', Math.PI]].forEach(([s, a], i) => this.text(s, ...P(0.76, a), 0.085, i === 1 ? A : i === 0 ? C : W, 0.95, 'center', 700)); this.fill([[0, 1.08], [-0.04, 1.01], [0.04, 1.01]], C, 0.95, 8); });
    this._layer(0.08, () => {
      const s = -t * 0.9; this.fill([[0, 0], ...circ(0.52, 14, s, s + 0.7)], C, 0.12); this.line([[0, 0], P(0.52, s + 0.7)], C, 1.6, 0.8, 8);
      for (const [r, a] of [[0.34, 2.3], [0.44, -0.55]]) { const d = ((s + 0.7 - a) % TAU + TAU) % TAU, on = Math.exp(-d * 1.4), [x, y] = P(r, a); this.fill([[x, y + 0.035], [x - 0.03, y - 0.02], [x + 0.03, y - 0.02]], '#ff4a3a', 0.35 + 0.65 * on, 10 * on); }
    });
    this._layer(0.18, () => { this.ring(0.15, W, 1.6, 0.6, 4); this.digit('4', 0, 0, 0.17, '#ffffff', 4.5, 18); });
    this._dust(C, 10, 50);
  }
  // 5 · Circuit — circuit traces wired from a red core out to LED chips, pulses running along them
  _t5(E, t) {
    const G = E.col, R = E.acc, Y = '#ffd23f', P = (r, a) => [Math.cos(a) * r, Math.sin(a) * r];
    const trace = (k) => { const a = k * Math.PI / 4 + Math.PI / 8, b = a + (k % 2 ? Math.PI / 4 : -Math.PI / 4), p0 = P(0.3, a), p1 = P(0.58, a), p2 = [p1[0] + Math.cos(b) * 0.2, p1[1] + Math.sin(b) * 0.2], p3 = [p2[0] + Math.cos(a) * 0.22, p2[1] + Math.sin(a) * 0.22]; return [p0, p1, p2, p3]; };
    const along = (pts, f) => { const L = []; let tot = 0; for (let i = 1; i < pts.length; i++) { const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); L.push(d); tot += d; } let s = f * tot; for (let i = 0; i < L.length; i++) { if (s <= L[i]) { const q = s / L[i]; return [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * q, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * q]; } s -= L[i]; } return pts[pts.length - 1]; };
    this._layer(-0.25, () => { for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2; this.ring(1.02, G, 1.2, 0.35, 0, a + 0.12, a + Math.PI / 2 - 0.12); } for (let i = 0; i < 48; i++) { const a = i / 48 * TAU; this.dot(...P(0.86, a), 0.9, G, 0.3); } }, { dof: 4 });
    this._layer(-0.06, () => { for (let k = 0; k < 8; k++) { const pts = trace(k); this.line(pts, G, 1.6, 0.6, 4); this.dot(...pts[3], 3, G, 0.9, 8); this.ring(0.035, G, 1, 0.5); } });
    this._layer(0, () => { for (let k = 0; k < 8; k++) { const pts = trace(k), f = (t * 0.35 + hash(k + 3)) % 1; this.dot(...along(pts, f), 2.6, '#d8ffe9', 0.95 * Math.sin(f * Math.PI), 10); } });
    this._layer(0.05, () => { for (let k = 0; k < 8; k++) { const [x, y] = trace(k)[2]; for (let j = 0; j < 3; j++) { const c = [G, Y, R][(k + j) % 3], on = 0.5 + 0.5 * Math.sin(t * (1.5 + hash(k * 3 + j)) + j * 2); this.fill(chamfer(x - 0.07 + j * 0.05, y + 0.04, x - 0.035 + j * 0.05, y + 0.075, 0), c, 0.35 + 0.6 * on, 8 * on); } } });
    this._layer(0.02, () => { this.dashes(0.42, 24, 0.55, t * 0.12, Y, 2, 0.75, 4); this.ring(0.3, G, 1.2, 0.5); });
    this._layer(0.12, () => { const p = 0.75 + 0.25 * Math.sin(t * 2.4); this.ring(0.22, R, 4, 0.95 * p, 22); this.ring(0.17, R, 1.4, 0.7, 8); this.digit('5', 0, 0, 0.15, '#ffe6ea', 4, 16); });
    this._dust(G, 12, 60);
  }
  // 6 · Glyph — segmented white arcs, an inward triangle ring, glyph code on the axes and a winged violet crest
  _t6(E, t) {
    const V = E.col, W = '#ffffff', P = (r, a) => [Math.cos(a) * r, Math.sin(a) * r];
    this._layer(-0.25, () => {
      for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + Math.PI / 4; this.ring(1.0, W, 1.2, 0.4, 0, a - 0.5, a + 0.5); }
      for (let i = 0; i < 30; i++) {
        const ax = i % 3, r = 0.72 + hash(i * 1.7) * 0.32, o = (hash(i * 5.1) - 0.5) * 0.14, fl = 0.4 + 0.6 * Math.max(0, Math.sin(t * 1.3 + i * 2.1));
        const [x, y] = ax === 0 ? [o, r] : ax === 1 ? [r, o] : [-r, o], kind = Math.floor(hash(i * 9.3) * 3);
        if (kind === 0) { this.line([[x - 0.012, y - 0.025], [x - 0.012, y + 0.025]], W, 1.6, 0.7 * fl); this.line([[x + 0.012, y - 0.025], [x + 0.012, y + 0.025]], W, 1.6, 0.7 * fl); }
        else if (kind === 1) this.line(chamfer(x - 0.02, y - 0.02, x + 0.02, y + 0.02, 0), W, 1.3, 0.6 * fl, 0, true);
        else this.dot(x, y, 1.8, W, 0.8 * fl, 4);
      }
    }, { dof: 3 });
    this._layer(-0.04, () => { for (let i = 0; i < 12; i++) { const a = i / 12 * TAU + Math.PI / 12, [x, y] = P(0.5, a); this.fill([[x, y], P(0.56, a - 0.04), P(0.56, a + 0.04)], W, 0.55); } });
    this._layer(0, () => { const r = t * 0.1; for (let k = 0; k < 4; k++) { const a = r + k * Math.PI / 2; this.ring(0.64, W, 7, 0.92, 10, a + 0.12, a + Math.PI / 2 - 0.22); } for (let k = 0; k < 3; k++) { const a = -t * 0.16 + k * TAU / 3; this.ring(0.72, V, 1.6, 0.7, 6, a, a + 0.9); } });
    this._layer(0.04, () => { for (const s of [-1, 1]) { for (let j = -1; j <= 1; j++) this.line([[s * 0.8, j * 0.045], [s * 0.92, j * 0.045]], W, 1.6, 0.7); this.line([[s * 0.96, -0.08], [s * 0.96, 0.08]], V, 2.4, 0.9, 6); } for (const s of [-1, 1]) this.line([[0, s * 0.8], [0, s * 0.92]], W, 1.6, 0.6); });
    this._layer(0.12, () => {
      const k = 0.85, S = (pts) => pts.map(([x, y]) => [x * k, y * k + 0.04]), g = 0.75 + 0.25 * Math.sin(t * 2);
      const top = S([[0, 0.44], [0.07, 0.37], [0, 0.3], [-0.07, 0.37]]), bot = S([[0, -0.28], [0.05, -0.33], [0, -0.38], [-0.05, -0.33]]);
      const armL = S([[-0.42, 0.28], [-0.32, 0.28], [-0.05, -0.02], [-0.1, -0.12]]), armR = armL.map(([x, y]) => [-x, y]);
      const inL = S([[-0.22, 0.22], [-0.15, 0.22], [0, 0.06], [0, -0.04]]), inR = inL.map(([x, y]) => [-x, y]);
      for (const sh of [armL, armR]) { this.fill(sh, V, 0.75 * g, 16); this.line(sh, W, 1.2, 0.6, 0, true); }
      for (const sh of [inL, inR]) this.fill(sh, V, 0.5 * g, 8);
      this.fill(top, W, 0.9, 12); this.fill(bot, V, 0.9, 10); this.line(S([[0, 0.17], [0.06, 0.11], [0, 0.05], [-0.06, 0.11]]), W, 1.6, 0.85, 6, true);
    });
    this._layer(0.2, () => { this.line(chamfer(-0.09, -0.97, 0.09, -0.79, 0.035), V, 1.8, 0.85, 8, true); this.digit('6', 0, -0.88, 0.12, W, 3.2, 14); });
    this._dust(V, 14, 70);
  }
  // 7 · Phoenix — a flat geometric flame crest inside a gold chevron shield, embers rising, light rays behind
  _t7(E, t) {
    const R = E.col, Gd = E.acc, W = '#fff3dc';
    this._layer(-0.35, () => { for (let i = 0; i < 16; i++) { const a = i / 16 * TAU + t * 0.04; this.fill([[0, 0], [Math.cos(a - 0.035) * 1.1, Math.sin(a - 0.035) * 1.1], [Math.cos(a + 0.035) * 1.1, Math.sin(a + 0.035) * 1.1]], R, 0.05); } for (let i = 0; i < 72; i++) { const a = i / 72 * TAU; this.dot(Math.cos(a) * 1.04, Math.sin(a) * 1.04, 1, Gd, 0.4); } }, { dof: 5 });
    this._layer(-0.12, () => { this.ring(0.96, Gd, 1.4, 0.6, 4, Math.PI * 0.12, Math.PI * 0.88); this.ring(0.96, Gd, 1.4, 0.6, 4, Math.PI * 1.12, Math.PI * 1.88); this.ring(0.92, Gd, 4, 0.85, 10, Math.PI * 0.4, Math.PI * 0.6); });
    this._layer(-0.04, () => this.line([[-0.8, 0.52], [-0.8, -0.1], [0, -0.9], [0.8, -0.1], [0.8, 0.52]], Gd, 2, 0.75, 8));
    this._layer(0.06, () => {
      const g = 0.85 + 0.15 * Math.sin(t * 2.6), f = 0.03 * Math.sin(t * 3.1);
      const armL = [[-0.66, 0.0], [-0.66, 0.26], [-0.57, 0.36], [-0.57, 0.18], [-0.48, 0.64 + f], [-0.34, 0.34], [-0.34, 0.0]], armR = armL.map(([x, y]) => [-x, y]);
      const base = [[-0.66, -0.05], [-0.34, -0.12], [0, -0.42], [0.34, -0.12], [0.66, -0.05], [0, -0.76]];
      const flame = [[0, -0.3], [-0.16, -0.12], [-0.16, 0.22], [-0.06, 0.36], [-0.02, 0.82 + f * 1.5], [0.12, 0.42], [0.16, 0.22], [0.04, 0.08], [0.16, -0.06]];
      for (const sh of [armL, armR, base, flame]) { this.fill(sh, R, 0.82 * g, 18); this.line(sh, '#ff8fa3', 1.2, 0.55, 0, true); }
    });
    this._layer(0.12, () => { for (let i = 0; i < 26; i++) { const x = (hash(i * 2.7) - 0.5) * 1.1, ph = (t * (0.18 + 0.12 * hash(i)) + hash(i * 4.4)) % 1, y = 0.1 + ph * 0.95; this.dot(x * (1 - ph * 0.4), y, 1.6, i % 3 ? Gd : R, 0.85 * Math.sin(ph * Math.PI), 8); } });
    this._layer(0.2, () => { this.line(chamfer(-0.09, -1.08, 0.09, -0.92, 0.035), Gd, 1.8, 0.9, 8, true); this.digit('7', 0, -1.0, 0.11, W, 3.2, 14); });
    this._dust(Gd, 16, 80);
  }
}
