// Rank emblems: one unique holographic badge per rank, built like an After Effects comp — a stack of flat 3D
// layers (rings, brackets, chips, panels, grids, particles) at different depths, so tilting the emblem gives real
// parallax. Far layers get depth-of-field blur, some layers chromatic aberration, everything glows additively.
// Each rank has its own silhouette and palette; changing rank plays a staggered layer fly-in.
// All geometry is projected by hand onto a 2D canvas (ports to an immediate-mode renderer / C++ 1:1).
//
//   0 Beginner  · Ignition  — one thin steel ring, a hex core and a glowing amber 0
//   1 Rookie    · Chevron   — teal bracket arcs, dashed halo, stacked chevrons
//   2 Amateur   · Grid      — green perspective grid plate, translucent band, wired tags, chromatic arcs
//   3 Club Racer· Vector    — diamond frame with corner nodes, white diagonal strokes, side rails, glowing arrow
//   4 Semi-Pro  · Rotor     — a lime brake disc: drilled holes, lug nuts, a glowing caliper over the top
//   5 Pro       · Circuit   — nested bevelled diamonds, LED corners, traces, star blades, red diamond core
//   6 Elite     · Glyph     — segmented white arcs, triangle ring, glyph code on the axes, big winged violet crest
//   7 Master    · Phoenix   — a flat geometric flame crest in a gold chevron shield, embers and light rays
//
// Badges sit flat (face-on) by default; dragging tilts them and they ease back. Around every badge an insignia
// ring accumulates one more symbol group per rank. Inside the rank the level runs 0–100 (progress 0..1): the centre
// number shows it, a symmetrical progress ring (a different style per rank) fills up both sides, and the whole
// badge shifts from near-white to the full rank colour. Every 20 levels the badge also gains elements (layers with
// { lv: k } appear at level 20·k) and level 100 adds a gold crest (RankEmblem.crest), so a badge starts simple and fills in.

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
  { name: 'Vector', col: '#3ccfff', acc: '#ffffff', blurb: 'A diamond frame, side rails and a glowing arrow. Club-level pace.' },
  { name: 'Rotor', col: '#c8ff3a', acc: '#ffffff', blurb: 'A racing brake disc. Drilled holes, lug nuts and a glowing caliper arrive as you level.' },
  { name: 'Circuit', col: '#2ee88a', acc: '#ff3b5c', blurb: 'Nested circuit diamonds round a red core. Blades and LEDs arrive as you level.' },
  { name: 'Glyph', col: '#b06bff', acc: '#ffffff', blurb: 'Segmented arcs, glyph code and a winged crest.' },
  { name: 'Phoenix', col: '#ff2d55', acc: '#ffc24a', blurb: 'A flame crest inside every ring you have earned. The top of the grid.' },
];

export class RankEmblem {
  /** @param {HTMLCanvasElement} canvas */
  constructor(canvas, { tier = 0, progress = null, interactive = true, animate = true, yaw = 0, pitch = 0, intro = true, time = 2.4, crest = null } = {}) {
    this.crest = crest;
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
    this.D = 3.8; this.F = this.W * 0.27 * this.D;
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
  /** Level stages inside a rank: 0 (level 0–19), 1 (20+), 2 (40+), 3 (60+), 4 (80+), 5 (100). No progress → all. */
  _stage() { return this.progress == null ? 5 : Math.min(5, Math.floor(this.progress * 100 / 20 + 1e-6)); }
  /** 0..1 fade for stage k: elements grow in over the 5 levels before their threshold (k·20). */
  _gain(k) { if (this.progress == null || k <= 0) return 1; return Math.max(0, Math.min(1, (this.progress * 100 - (20 * k - 5)) / 5)); }
  /** The level inside the rank (0–100) as 7-segment digits, shrunk to fit; the rank number if no progress is known. */
  num(x, y, s, col, w = 4, glow = 16, a = 1) {
    const str = this.progress == null ? String(this.tier) : String(Math.min(100, Math.floor(this.progress * 100 + 1e-6)));
    const n = str.length, k = n === 1 ? 1 : n === 2 ? 0.74 : 0.58, sc = s * k, adv = sc * 0.78, x0 = x - adv * (n - 1) / 2;
    for (let i = 0; i < n; i++) this.digit(str[i], x0 + i * adv, y, sc, col, w * (0.6 + 0.4 * k), glow, a);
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
    const lg = o.lv ? this._gain(o.lv) : 1; if (lg <= 0) return;   // lv: the level stage this layer appears at
    const g = this.ctx, it = this.time - this.introAt - (o.delay ?? this._li++ * 0.055), e = this.introAt < -5 ? 1 : ease(it / 0.6);
    if (e <= 0) return;
    this.L = { z: z + (1 - e) * 1.1, s: (o.s ?? 1) * (0.82 + 0.18 * e) * (0.75 + 0.25 * lg), ox: o.ox || 0, oy: o.oy || 0, a: e * (o.a ?? 1) * lg };
    const blur = (o.blur || 0) + Math.abs(z) * (o.dof ?? 0);
    if (blur > 0.2) g.filter = `blur(${(blur * this.u).toFixed(2)}px)`;
    fn(this.time);
    if (blur > 0.2) g.filter = 'none';
  }
  _dust(col, n, seed, spread = 1.5) {
    n = Math.round(n * (0.25 + 0.75 * (this.progress ?? 1)));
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
    const E0 = EMBLEMS[Math.max(0, Math.min(EMBLEMS.length - 1, this.tier))];
    // colour follows the level: almost white at the start of a rank, the full rank colour by level 100
    const p = this.progress, kc = p == null ? 1 : 0.1 + 0.9 * Math.max(0, Math.min(1, (p - 0.15) / 0.75)) ** 1.2;
    const E = { ...E0, col: mix('#f2f5f8', E0.col, kc), acc: mix('#ffffff', E0.acc, kc) };
    // soft back glow
    { const r = this.W * 0.42, gr = g.createRadialGradient(this.cx, this.cy, 0, this.cx, this.cy, r); gr.addColorStop(0, rgba(E.col, 0.10 + this.tier * 0.012)); gr.addColorStop(1, rgba(E.col, 0)); g.fillStyle = gr; g.fillRect(this.cx - r, this.cy - r, r * 2, r * 2); }
    this['_t' + Math.max(0, Math.min(7, this.tier))](E, this.time);
    this._levelRing(E, this.time);
    this._crest(E, this.time);
    this._insignia(E, this.time);
    g.shadowBlur = 0; g.filter = 'none'; g.globalCompositeOperation = 'source-over';
  }

  // 0 · Ignition
  _t0(E, t) {
    const C = E.col, A = E.acc;
    this._layer(-0.25, () => { for (let i = 0; i < 90; i++) { const a = i / 90 * TAU; this.dot(Math.cos(a) * 0.95, Math.sin(a) * 0.95, 1.1, C, 0.35); } }, { dof: 5, lv: 2 });
    this._layer(0, () => { this.ring(0.78, C, 1.6, 0.55, 4); for (let i = 0; i < 4; i++) { const a = i * TAU / 4 + Math.PI / 4; this.line([[Math.cos(a) * 0.72, Math.sin(a) * 0.72], [Math.cos(a) * 0.84, Math.sin(a) * 0.84]], C, 2, 0.6); } }, { lv: 1 });
    this._layer(0.1, () => { this.line(ngon(0.28, 6, Math.PI / 6), C, 2, 0.7, 6, true); this.fill(ngon(0.28, 6, Math.PI / 6), C, 0.05); });
    this._layer(0.12, () => ngon(0.28, 6, Math.PI / 6).forEach(([x, y], i) => this.dot(x, y, 2.6, i % 2 ? C : A, 0.9, 8)), { lv: 3 });
    this._layer(0.04, () => { this.line(ngon(0.4, 6, 0), C, 1.2, 0.5, 0, true); for (let i = 0; i < 6; i++) { const a = i / 6 * TAU + Math.PI / 6; this.line([[Math.cos(a) * 0.29, Math.sin(a) * 0.29], [Math.cos(a) * 0.36, Math.sin(a) * 0.36]], C, 1.2, 0.5); } }, { lv: 4 });
    this._layer(0.2, () => { const p = 0.75 + 0.25 * Math.sin(t * 2.2); this.num(0, 0, 0.3, A, 6, 26, p); });
    this._layer(0.06, () => this.text('BEGINNER', 0, -0.55, 0.075, C, 0.6));
    this._dust(C, 8, 10);
  }
  // 1 · Chevron
  _t1(E, t) {
    const C = E.col, A = E.acc;
    this._layer(-0.3, () => this.dashes(1.0, 40, 0.5, t * 0.08, C, 2, 0.35, 4, 5), { dof: 5, lv: 2 });
    this._layer(-0.05, () => { this.ring(0.82, C, 3, 0.8, 10, Math.PI * 0.72, Math.PI * 1.28); this.ring(0.82, C, 3, 0.8, 10, -Math.PI * 0.28, Math.PI * 0.28); this.ring(0.7, C, 1, 0.3, 0); }, { lv: 1 });
    this._layer(0.06, () => { for (const y of [-0.42, 0.42]) { this.line([[-0.62, y], [-0.3, y]], C, 1.4, 0.5); this.line([[0.3, y], [0.62, y]], C, 1.4, 0.5); this.dot(-0.62, y, 3, A, 0.9, 8); this.dot(0.62, y, 3, A, 0.9, 8); } }, { lv: 3 });
    this._layer(0.14, () => { for (let i = 0; i < 3; i++) { const y = -0.18 + i * 0.16, a = 0.5 + 0.5 * Math.max(0, Math.sin(t * 3 - i * 0.9)); this.line([[-0.22, y - 0.1], [0, y + 0.06], [0.22, y - 0.1]], i === 2 ? A : C, 6, 0.4 + 0.6 * a, 18 * a); } });
    this._layer(0.02, () => { for (let k = 0; k < 4; k++) { const a = Math.PI / 4 + k * Math.PI / 2; this.line([[Math.cos(a) * 0.86, Math.sin(a) * 0.86], [Math.cos(a) * 0.95, Math.sin(a) * 0.95]], C, 3, 0.85, 8); this.dot(Math.cos(a) * 0.99, Math.sin(a) * 0.99, 2.2, A, 0.9, 6); } }, { lv: 4 });
    this._layer(0.24, () => { this.line(chamfer(-0.14, -0.62, 0.14, -0.36, 0.04), C, 2, 0.8, 8, true); this.num(0, -0.49, 0.17, A, 4, 18); });
    this._dust(C, 10, 20);
  }
  // 2 · Grid
  _t2(E, t) {
    const C = E.col, A = E.acc;
    this._layer(-0.35, () => { for (let i = -6; i <= 6; i++) { const f = 1 - Math.abs(i) / 7; this.line([[i * 0.2, -1.2], [i * 0.2, 1.2]], C, 1, 0.16 * f); this.line([[-1.2, i * 0.2], [1.2, i * 0.2]], C, 1, 0.16 * f); } }, { dof: 4, lv: 4 });
    this._layer(-0.1, () => { this.band(0.5, 0.78, 0, TAU, C, 0.14, 0); this.ring(0.78, C, 1.2, 0.4); }, { lv: 1 });
    this._layer(0, () => { this.ring(0.48, C, 1.8, 0.8, 6); for (let i = 0; i < 40; i++) { const a = i / 40 * TAU; this.dot(Math.cos(a) * 0.62, Math.sin(a) * 0.62, 1, A, 0.4); } });
    this._layer(0.08, () => {
      const W = [[0.35, 0.34, 0.95, 0.62], [-0.3, 0.36, -0.9, 0.55], [0.4, -0.3, 0.92, -0.58], [-0.42, -0.25, -0.95, -0.4]];
      W.forEach(([x0, y0, x1, y1], i) => { this.line([[x0, y0], [(x0 + x1) / 2, y1], [x1, y1]], C, 1.4, 0.75, 4); this.fill(chamfer(x1 - (x1 > 0 ? 0 : 0.22), y1 - 0.035, x1 + (x1 > 0 ? 0.22 : 0), y1 + 0.035, 0.015), i === 0 ? A : C, 0.55 + 0.3 * Math.sin(t * 2 + i), 10); this.dot(x0, y0, 3, A, 0.9, 6); });
    }, { lv: 3 });
    this._layer(0.18, () => this.aberrate(() => { this.ring(1.0, C, 3, 0.85, 8, Math.PI * 0.55 + Math.sin(t * 0.4) * 0.05, Math.PI * 1.15); this.ring(1.0, C, 3, 0.85, 8, -Math.PI * 0.45, Math.PI * 0.12 + Math.sin(t * 0.4) * 0.05); this.ring(0.9, C, 1.4, 0.5, 0, Math.PI * 1.25, Math.PI * 1.5); }, 2.2), { lv: 2 });
    this._layer(0.22, () => { for (const [a, c] of [[Math.PI * 0.55, A], [-Math.PI * 0.45, '#ffd23f']]) { const x = Math.cos(a) * 1.08, y = Math.sin(a) * 1.08; this.fill([[x, y + 0.05], [x - 0.045, y - 0.03], [x + 0.045, y - 0.03]], c, 0.9, 8); } }, { lv: 4 });
    this._layer(0.12, () => { this.line([[-0.16, -0.2], [-0.22, -0.2], [-0.22, 0.2], [-0.16, 0.2]], C, 2.4, 0.8, 6); this.line([[0.16, -0.2], [0.22, -0.2], [0.22, 0.2], [0.16, 0.2]], C, 2.4, 0.8, 6); this.num(0, 0, 0.24, A, 5, 18); });
    this._dust(C, 14, 30);
  }
  // 3 · Vector — diamond frame with corner nodes, white diagonal strokes, side rails and a glowing arrow
  _t3(E, t) {
    const C = E.col, W = '#ffffff', M = mix('#ffffff', C, 0.55);
    const chev = (y, w, h, th) => [[-w, y - h], [0, y], [w, y - h], [w, y - h - th], [0, y - th], [-w, y - h - th]];
    this._layer(-0.3, () => { this.fill(chev(0.62, 0.95, 0.9, 0.2), C, 0.07); this.fill(chev(0.3, 0.8, 0.75, 0.14), C, 0.06); }, { dof: 4, lv: 4 });
    this._layer(-0.1, () => {
      const R = 0.8, d = [[0, R], [R, 0], [0, -R], [-R, 0]];
      for (let i = 0; i < 4; i++) { const [a, b] = [d[i], d[(i + 1) % 4]], q = (k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]; this.line([q(0.1), q(0.9)], W, 1.1, 0.4); this.line([q(0.35), q(0.65)], C, 3, 0.75, 8); }
      d.forEach(([x, y]) => this.fill(chamfer(x - 0.025, y - 0.025, x + 0.025, y + 0.025, 0), W, 0.9, 6));
    });
    this._layer(0, () => { for (let k = 0; k < 4; k++) { const a = Math.PI / 4 + k * Math.PI / 2; this.ring(0.77, W, 5, 0.9, 10, a - 0.2, a + 0.2); this.ring(0.9, W, 1, 0.3, 0, a - 0.12, a + 0.12); } }, { lv: 2 });
    this._layer(0.04, () => {
      for (const s of [-1, 1]) {
        const x = s * 0.36; this.line([[x, -0.46], [x, 0.46]], s < 0 ? C : W, 1.2, s < 0 ? 0.8 : 0.4); this.dot(x, 0.5, 2.4, W, 0.9); this.dot(x, -0.5, 2.4, W, 0.9);
        for (let i = 0; i < 5; i++) { const y = 0.32 - i * 0.16; this.line([[x, y], [x - s * 0.05, y]], W, 1.2, 0.5); if (s < 0) this.text('0' + (i + 1), x - 0.1, y, 0.038, W, 0.55); }
        this.line([[x, -0.06], [x + s * 0.04, -0.1], [x + s * 0.04, -0.2]], C, 2.4, 0.9, 6);
      }
      for (const [x, y] of [[-0.62, 0.2], [0.6, -0.26]]) this.fill([[x, y + 0.03], [x - 0.028, y - 0.02], [x + 0.028, y - 0.02]], M, 0.9, 6);
    }, { lv: 3 });
    this._layer(0.1, () => {
      const g = 0.7 + 0.3 * Math.sin(t * 2.2);
      for (let i = 0; i < 6; i++) { const y0 = -0.42 + i * 0.12; this.fill(chamfer(-0.045, y0, 0.045, y0 + 0.1, 0), C, (0.12 + i * 0.1) * g, 10); }
      this.line([[-0.13, 0.32], [0, 0.45], [0.13, 0.32]], W, 4.5, 0.95, 14);
    }, { lv: 1 });
    this._layer(0.18, () => { this.fill(chamfer(-0.13, -0.15, 0.13, 0.07, 0.03), '#0b2633', 0.8); this.line(chamfer(-0.13, -0.15, 0.13, 0.07, 0.03), C, 1.8, 0.9, 8, true); this.num(0, -0.04, 0.15, W, 4, 16); });
    this._dust(C, 12, 30);
  }

  // ---------------------------------------------------------------- insignia: symbols accumulate with rank
  // Every rank keeps the symbols of the ranks below it and adds its own, so a higher rank always carries more marks.
  //   Rookie+: cardinal arrows · Amateur+: outer ring · Club Racer+: side brackets · Semi-Pro+: base diamonds
  //   Pro+: glyph code · Elite+: wings · Master: flame crown
  _insignia(E, t) {
    const T = this.tier, C = E.col, A = E.acc, W = '#e8eef5';
    const P = (r, a) => [Math.cos(a) * r, Math.sin(a) * r], UP = Math.PI / 2;
    if (T >= 1) this._layer(0.02, () => { for (let k = 0; k < 4; k++) { const a = UP + k * Math.PI / 2; this.fill([P(1.26, a), P(1.34, a - 0.03), P(1.34, a + 0.03)], k === 0 ? A : W, k === 0 ? 0.95 : 0.7, 6); } });
    if (T >= 2) this._layer(-0.02, () => { for (let k = 0; k < 4; k++) { const a = UP + k * Math.PI / 2; this.ring(1.38, W, 1.2, 0.4, 0, a + 0.1, a + Math.PI / 2 - 0.1); } });
    if (T >= 3) this._layer(0.03, () => { for (const a of [0, Math.PI]) { this.ring(1.45, C, 2.4, 0.85, 8, a - 0.2, a + 0.2); for (const e of [-0.2, 0.2]) this.line([P(1.42, a + e), P(1.48, a + e)], C, 2.4, 0.85, 6); this.dot(...P(1.45, a), 2.4, W, 0.9, 6); } });
    if (T >= 4 && !(this._crestBottom && this._stage() >= 5)) this._layer(0.04, () => { const d = (x, y, s) => [[x, y + s], [x + s, y], [x, y - s], [x - s, y]]; this.fill(d(0, -1.47, 0.05), C, 0.9, 10); this.fill(d(-0.13, -1.44, 0.024), W, 0.75, 4); this.fill(d(0.13, -1.44, 0.024), W, 0.75, 4); });
    if (T >= 5) this._layer(0.03, () => { for (const a of [Math.PI / 4, Math.PI * 3 / 4]) for (let j = -1; j <= 1; j++) { const on = 0.55 + 0.45 * Math.sin(t * 2.2 + j * 1.7 + a * 3); this.dot(...P(1.45, a + j * 0.07), j ? 1.8 : 2.8, j ? W : C, 0.5 + 0.45 * on, j ? 0 : 8); } });
    if (T >= 6) this._layer(0.05, () => { for (const a of [-Math.PI / 4, -Math.PI * 3 / 4]) { this.ring(1.45, C, 4, 0.9, 10, a - 0.17, a + 0.17); this.ring(1.52, W, 1.6, 0.6, 0, a - 0.11, a + 0.11); } });
    if (T >= 7) this._layer(0.06, () => { const f = 0.85 + 0.15 * Math.sin(t * 3); this.fill([[-0.055, 1.35], [0, 1.35 + 0.2 * f], [0.055, 1.35]], A, 0.95, 16); for (const s of [-1, 1]) this.fill([[s * 0.09, 1.33], [s * 0.15, 1.33 + 0.12 * f], [s * 0.19, 1.31]], A, 0.8, 10); });
  }

  // ---------------------------------------------------------------- level ring: a symmetrical progress bar
  // Level 0–100 inside the rank. The bar grows from the bottom up both sides and closes at the top at 100.
  // Each rank draws it in its own style; the colour runs from white (low level) to the rank colour.
  _levelRing(E, t) {
    const p = this.progress, S = this.tier, C = E.col, W = '#e8eef5', UP = Math.PI / 2, BOT = -Math.PI / 2;
    const P = (r, a) => [Math.cos(a) * r, Math.sin(a) * r], R0 = 1.13, R1 = 1.21, Rm = (R0 + R1) / 2;
    const f = p == null ? 0 : Math.max(0, Math.min(1, p)), full = f >= 1, pulse = full ? 0.8 + 0.2 * Math.sin(t * 3) : 1;
    // the two angles a fraction k of the way up each side
    const side = (k) => [BOT + k * Math.PI, BOT - k * Math.PI];
    this._layer(-0.01, () => {
      // track: twin hairlines with notches at the cardinals and small end caps at the bottom
      this.ring(R0, W, 1, 0.22); this.ring(R1, W, 1, 0.22);
      for (let k = 0; k < 4; k++) { const a = UP + k * Math.PI / 2; this.line([P(R0 - 0.02, a), P(R1 + 0.02, a)], W, 1.6, 0.35); }
      this.fill([P(R1 + 0.035, BOT), P(R1 + 0.075, BOT - 0.03), P(R1 + 0.075, BOT + 0.03)], W, 0.6);
      if (f <= 0) return;
      const n = 24;
      if (S === 0) { for (const s of [1, -1]) this.ring(Rm, C, 3, 0.95 * pulse, 10, BOT, BOT + s * f * Math.PI); }
      else if (S === 1) { for (let i = 0; i < n; i++) { if (i / n >= f) break; for (const s of [1, -1]) { const a = BOT + s * (i + 0.15) / n * Math.PI, b = BOT + s * (i + 0.85) / n * Math.PI; this.band(R0 + 0.01, R1 - 0.01, Math.min(a, b), Math.max(a, b), C, 0.9 * pulse, 6); } } }
      else if (S === 2) { for (const s of [1, -1]) { this.ring(R0, C, 1.8, 0.9, 6, BOT, BOT + s * f * Math.PI); this.ring(R1, C, 1.8, 0.9, 6, BOT, BOT + s * f * Math.PI); for (let i = 1; i <= Math.floor(f * 20); i++) { const a = BOT + s * i / 20 * Math.PI; this.line([P(R0, a), P(R1, a)], C, 1.4, 0.7); } } }
      else if (S === 3) { for (const s of [1, -1]) { const m = Math.max(3, Math.ceil(f * 40)), o = [], q = []; for (let i = 0; i <= m; i++) { const k = i / m * f, a = BOT + s * k * Math.PI, w = 0.008 + 0.04 * (k / Math.max(f, 1e-3)); o.push(P(Rm + w, a)); q.push(P(Rm - w, a)); } this.fill(o.concat(q.reverse()), C, 0.85 * pulse, 10); } }
      else if (S === 4) { const m = 12; for (let i = 0; i < m; i++) { if (i / m >= f) break; for (const s of [1, -1]) { const a = BOT + s * (i + 0.1) / m * Math.PI, b = BOT + s * (i + 0.9) / m * Math.PI; this.band(R0 + 0.012, R1 - 0.012, Math.min(a, b), Math.max(a, b), C, 0.85 * pulse, 6); if (i % 3 === 2) this.dot(...P(Rm, BOT + s * (i + 0.5) / m * Math.PI), 1.2, '#0a0c06', 0.9); } } }
      else if (S === 5) { for (const s of [1, -1]) { this.ring(Rm, C, 1.6, 0.85, 4, BOT, BOT + s * f * Math.PI); for (let i = 0; i <= 10; i++) { if (i / 10 > f + 1e-6) break; const [x, y] = P(Rm, BOT + s * i / 10 * Math.PI); this.fill(chamfer(x - 0.022, y - 0.022, x + 0.022, y + 0.022, 0), i % 5 ? C : '#ffffff', 0.95 * pulse, 8); } } }
      else if (S === 6) { const m = 10; for (let i = 0; i < m; i++) { const k0 = i / m, k1 = Math.min(f, (i + 0.78) / m); if (k0 >= f) break; for (const s of [1, -1]) { const a = BOT + s * k0 * Math.PI, b = BOT + s * k1 * Math.PI; this.band(R0 - 0.01, R1 + 0.01, Math.min(a, b), Math.max(a, b), C, 0.9 * pulse, 10); } } }
      else { for (const s of [1, -1]) { const m = Math.max(3, Math.ceil(f * 48)); for (let i = 0; i < m; i++) { const k0 = i / m * f, k1 = (i + 1) / m * f, a = BOT + s * k0 * Math.PI, b = BOT + s * k1 * Math.PI; this.band(R0 - 0.005, R1 + 0.005, Math.min(a, b), Math.max(a, b), mix(E.acc, C, k1), 0.9 * pulse, 12); } } for (let i = 0; i < 10; i++) { const [a] = side(f), s = i % 2 ? 1 : -1, ang = BOT + s * f * Math.PI + s * 0.02 * Math.sin(t * 5 + i), r = Rm + 0.04 + ((t * 0.6 + hash(i)) % 1) * 0.16; this.dot(...P(r, ang), 1.4, E.acc, 0.8 * (1 - ((t * 0.6 + hash(i)) % 1)), 6); } }
      // bright heads where the two halves are growing
      if (!full) for (const a of side(f)) this.dot(...P(Rm, a), 3.2, '#ffffff', 0.95, 12);
      else this.dot(...P(Rm, UP), 4, '#ffffff', 0.95, 18);
    }, { delay: 0.05 });
  }

  // ---------------------------------------------------------------- crest: level 100 in any rank
  // The finishing piece a badge gains at level 100 (it replaced the laurel). A style is one part or a '+'-joined set
  // (RankEmblem.crest, or the per-badge `crest` option). Each part has its own place and shape:
  //   crown  · a gold crown with jewelled prongs above the badge      halo   · an outer ring of light with three orbiting stars
  //   ribbon · a medal ribbon with two striped tails hanging below    gem    · a big faceted jewel in a gold setting, with sparkles
  //   plaque · a gold nameplate under the badge reading LEVEL 100     bezel  · a heavy riveted gold bezel with four lugs
  // No slanted strokes: shapes are fills, rings, arcs and axis-aligned bars.
  _crest(E, t) {
    const Gd = '#e8b23e', Gl = '#ffe9a8', Gk = '#7a4f0c', C = mix(EMBLEMS[Math.max(0, Math.min(7, this.tier))].col, '#000000', 0.08), P = (r, a) => [Math.cos(a) * r, Math.sin(a) * r];
    const k = 0.85 + 0.15 * Math.sin(t * 2.5);
    const rect = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
    const star = (x, y, r, rot = Math.PI / 2) => Array.from({ length: 10 }, (_, i) => { const a = rot + i * Math.PI / 5, rr = i % 2 ? r * 0.42 : r; return [x + Math.cos(a) * rr, y + Math.sin(a) * rr]; });
    const spark = (x, y, s, a) => { this.fill([[x, y + s], [x + s * 0.18, y + s * 0.18], [x + s, y], [x + s * 0.18, y - s * 0.18], [x, y - s], [x - s * 0.18, y - s * 0.18], [x - s, y], [x - s * 0.18, y + s * 0.18]], Gl, a, 10); };
    const has = new Set(String(this.crest || RankEmblem.crest).split('+'));
    const gemAt = (x, y, s) => { // octagonal brilliant: gold setting, rank-coloured table, light/dark facets
      const oct = (r) => Array.from({ length: 8 }, (_, i) => { const a = Math.PI / 8 + i * Math.PI / 4; return [x + Math.cos(a) * r, y + Math.sin(a) * r]; });
      this.fill(oct(s * 1.25), Gd, 0.95, 10); this.fill(oct(s * 1.08), Gk, 0.9);
      const o = oct(s), c = [x, y];
      for (let i = 0; i < 8; i++) this.fill([c, o[i], o[(i + 1) % 8]], i % 2 ? mix(C, '#ffffff', 0.55) : C, i < 4 ? 0.95 : 0.7, 6);
      this.fill(oct(s * 0.45), mix(C, '#ffffff', 0.7), 0.95, 8); this.dot(x - s * 0.25, y + s * 0.3, 2.2, '#ffffff', 0.95, 6);
    };
    this._crestBottom = has.has('ribbon') || has.has('plaque') || has.has('gem');
    this._layer(0.08, () => {
      const g = this.ctx; g.globalCompositeOperation = 'source-over';
      if (has.has('bezel')) {
        this.band(1.6, 1.68, 0, TAU, Gd, 0.95, 8); this.band(1.655, 1.68, 0, TAU, Gl, 0.55); this.ring(1.6, Gk, 1.6, 1);
        for (let i = 0; i < 16; i++) { const [x, y] = P(1.65, i / 16 * TAU + Math.PI / 16); this.dot(x, y, 2.6, Gk, 0.95); this.dot(x, y, 1.1, Gl, 0.9); }
        for (const [x, y] of [[0, 1.65], [0, -1.65], [1.65, 0], [-1.65, 0]]) { const w = x ? 0.07 : 0.13, hh = x ? 0.13 : 0.07; this.fill(rect(x - w, y - hh, x + w, y + hh), Gd, 0.95, 8); this.fill(rect(x - w * 0.55, y - hh * 0.55, x + w * 0.55, y + hh * 0.55), Gk, 0.9); }
      }
      if (has.has('halo')) {
        this.ring(1.62, Gd, 1.6, 0.7, 10); this.ring(1.68, Gl, 1, 0.35);
        for (let i = 0; i < 3; i++) { const a = t * 0.35 + i * TAU / 3, [x, y] = P(1.62, a); this.fill(star(x, y, 0.075, Math.PI / 2 + a), Gl, 0.95, 16); this.ring(1.62, Gl, 3, 0.25, 8, a - 0.32, a - 0.04); }
      }
      if (has.has('crown')) {
        const y0 = has.has('bezel') ? 1.74 : 1.56, s = has.has('bezel') ? 0.82 : 1;
        this.fill(rect(-0.27 * s, y0, 0.27 * s, y0 + 0.07 * s), Gd, 0.95, 10);
        for (const [x, hgt] of [[-0.2, 0.13], [0, 0.19], [0.2, 0.13]]) { this.fill(rect((x - 0.045) * s, y0 + 0.06 * s, (x + 0.045) * s, y0 + (0.06 + hgt) * s), Gd, 0.9, 8); this.dot(x * s, y0 + (0.08 + hgt) * s, x ? 3.4 : 4.4, x ? Gl : C, 0.95, 10); }
        for (const x of [-0.13, 0, 0.13]) this.dot(x * s, y0 + 0.035 * s, 2, x ? C : '#ffffff', 0.95, 6);
      }
      if (has.has('ribbon')) {
        for (const s of [-1, 1]) {
          const x0 = s * 0.05, x1 = s * 0.25, y0 = -1.3, y1 = -1.66, xm = (x0 + x1) / 2;
          const tail = [[x0, y0], [x1, y0], [x1, y1], [xm, y1 + 0.08], [x0, y1]];
          this.fill(tail, Gd, 0.9, 8);
          this.fill([[x0 + s * 0.045, y0], [x1 - s * 0.045, y0], [x1 - s * 0.045, y1 + 0.035], [xm, y1 + 0.1], [x0 + s * 0.045, y1 + 0.035]], C, 1, 0);
          this.fill(rect(xm - 0.01, y0, xm + 0.01, y1 + 0.09), '#ffffff', 0.75);
        }
        if (!has.has('gem')) { this.fill(rect(-0.3, -1.33, 0.3, -1.27), Gd, 0.95, 8); this.dot(0, -1.3, 4, Gl, 0.95, 10); }
      }
      if (has.has('plaque')) {
        const y = -1.52, x = 0.5;
        this.fill(rect(-x, y - 0.13, x, y + 0.13), Gd, 1, 10); this.fill(rect(-x + 0.03, y - 0.1, x - 0.03, y + 0.1), '#140d03', 1);
        this.text('LEVEL 100', 0, y, 0.1, Gl, 1, 'center', 700);
        for (const s of [-1, 1]) this.dot(s * (x - 0.07), y, 1.8, Gl, 0.9);
      }
      if (has.has('gem')) {
        const onRibbon = has.has('ribbon'), y = onRibbon ? -1.3 : has.has('plaque') ? -1.27 : -1.46;
        gemAt(0, y, onRibbon ? 0.12 : 0.14);
        if (!onRibbon && !has.has('plaque')) for (const [x, yy, s, ph] of [[-0.3, -1.4, 0.05, 0], [0.32, -1.52, 0.04, 1.7], [0.22, -1.32, 0.03, 3.1]]) spark(x, yy, s * (0.7 + 0.3 * Math.sin(t * 3 + ph)), 0.9);
      }
      g.globalCompositeOperation = 'lighter';
    }, { lv: 5 });
  }

  // 4 · Rotor — a lime racing brake disc. Level adds: drilled holes (20) → lug nuts (40) → glowing caliper (60)
  //            → outer tab ring and halo dots (80) → crest (100). No slanted strokes: everything is rings, arcs and dots.
  _t4(E, t) {
    const C = E.col, W = '#ffffff', P = (r, a) => [Math.cos(a) * r, Math.sin(a) * r], spin = t * 0.35, UP = Math.PI / 2;
    this._layer(-0.3, () => { this.ring(0.93, C, 1, 0.18); for (let i = 0; i < 36; i++) this.dot(...P(0.93, i / 36 * TAU + spin * 0.3), i % 3 ? 1 : 1.8, C, 0.45); }, { dof: 4, lv: 4 });
    // disc face: a translucent annulus between two rings, plus thin vent arcs that turn with the disc
    this._layer(-0.06, () => {
      this.band(0.44, 0.74, 0, TAU, C, 0.12); this.ring(0.74, C, 3.2, 0.95, 14); this.ring(0.7, W, 1, 0.35); this.ring(0.44, W, 1.4, 0.6);
      for (let i = 0; i < 6; i++) { const a = spin + i / 6 * TAU; this.ring(0.59, C, 2, 0.45, 4, a + 0.12, a + 0.82); }
      for (let i = 0; i < 5; i++) { const a = spin + UP + i / 5 * TAU; this.band(0.31, 0.44, a - 0.2, a + 0.2, C, 0.55, 6); }
    });
    // drilled holes in two staggered rows
    this._layer(0, () => { for (let i = 0; i < 24; i++) { const a = spin + i / 24 * TAU, r = i % 2 ? 0.52 : 0.65; this.dot(...P(r, a), 2.7, W, 0.9, 4); } }, { lv: 1 });
    // hub: dark centre, ring, number
    this._layer(0.04, () => { this.fill(circ(0.31, 40), '#0a0c06', 0.85); this.ring(0.31, C, 2.6, 0.95, 10); this.ring(0.26, W, 1, 0.35); });
    this._layer(0.06, () => { for (let i = 0; i < 5; i++) { const [x, y] = P(0.2, spin + UP + i / 5 * TAU); this.dot(x, y, 3, C, 0.95, 8); this.dot(x, y, 1.2, W, 0.9); } }, { lv: 2 });
    // caliper: a thick glowing arc block over the top of the disc, with two pistons
    this._layer(0.1, () => {
      const a0 = UP - 0.5, a1 = UP + 0.5, g = 0.8 + 0.2 * Math.sin(t * 2.4);
      this.band(0.64, 0.9, a0, a1, C, 0.88 * g, 16); this.band(0.84, 0.9, a0 + 0.03, a1 - 0.03, W, 0.55); this.ring(0.64, W, 1, 0.35, 0, a0 + 0.04, a1 - 0.04);
      for (const s of [-1, 1]) { const [x, y] = P(0.76, UP + s * 0.27); this.dot(x, y, 4.2, '#0a0c06', 0.9); this.dot(x, y, 2, W, 0.95, 6); }
    }, { lv: 3 });
    // outer tab ring: square tabs on the horizontal and bottom axes only
    this._layer(0.03, () => { this.ring(0.84, W, 1, 0.3, 0, UP + 0.62, UP + TAU - 0.62); for (const a of [0, Math.PI, -UP]) { const [x, y] = P(0.84, a); this.fill(chamfer(x - 0.03, y - 0.03, x + 0.03, y + 0.03, 0), C, 0.95, 8); } }, { lv: 4 });
    this._layer(0.18, () => this.num(0, 0, 0.14, W, 3.6, 14));
    this._dust(C, 12, 40);
  }
  // 5 · Pro — nested circuit diamonds around a red core. Level adds: inner frame + LEDs → stepped gold frame + traces
  //           → side blades → top/bottom blades and diagonal spurs → laurel.
  _t5(E, t) {
    const G = E.col, R = E.acc, Y = '#ffd23f', Au = '#d9b45a', B = '#4aa8ff', W = '#ffffff';
    const dia = (r) => [[0, r], [r, 0], [0, -r], [-r, 0]];
    const bevel = (r0, r1, col, lit, dim, glow = 0) => { const o = dia(r1), i = dia(r0); for (let k = 0; k < 4; k++) { const n = (k + 1) % 4; this.fill([o[k], o[n], i[n], i[k]], col, k === 0 || k === 3 ? lit : dim, glow); } this.line(o, col, 2.4, 0.95, 12, true); this.line(i, col, 1.2, 0.7, 0, true); };
    const blade = (dx, dy, r0, r1, w, col, a) => { const nx = -dy, ny = dx, p0 = [dx * r0 + nx * w, dy * r0 + ny * w], p1 = [dx * r1, dy * r1], p2 = [dx * r0 - nx * w, dy * r0 - ny * w], c = [dx * (r0 + 0.04), dy * (r0 + 0.04)]; this.fill([p0, p1, c], col, a * 0.75, 10); this.fill([c, p1, p2], col, a * 0.38); this.line([p0, p1, p2], col, 1.6, a, 8); this.line([c, p1], W, 1, 0.45 * a); };
    // 80+: faint dark-blue circuit board behind
    this._layer(-0.32, () => { for (let i = 0; i < 16; i++) { const a = hash(i * 3.1) * TAU, r0 = 0.5 + hash(i) * 0.25, r1 = r0 + 0.2 + hash(i * 7) * 0.25, b = a + (hash(i * 5) - 0.5) * 0.7; this.line([[Math.cos(a) * r0, Math.sin(a) * r0], [Math.cos(a) * r1, Math.sin(a) * r1], [Math.cos(b) * (r1 + 0.1), Math.sin(b) * (r1 + 0.1)]], B, 1, 0.25); this.dot(Math.cos(b) * (r1 + 0.1), Math.sin(b) * (r1 + 0.1), 1.6, B, 0.4); } }, { dof: 5, lv: 4 });
    // 80+: top/bottom blades (four-point star) and diagonal spurs
    this._layer(-0.06, () => { blade(0, 1, 0.7, 1.03, 0.1, G, 0.9); blade(0, -1, 0.7, 1.03, 0.1, G, 0.9); for (const [sx, sy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) { const k = Math.SQRT1_2; blade(sx * k, sy * k, 0.46, 0.66, 0.05, Y, 0.85); } }, { lv: 4 });
    // 60+: side blades
    this._layer(-0.04, () => { blade(1, 0, 0.7, 1.03, 0.1, G, 0.9); blade(-1, 0, 0.7, 1.03, 0.1, G, 0.9); }, { lv: 3 });
    // base: outer bevelled green frame
    this._layer(0, () => { this.fill(dia(0.62), '#06131c', 0.55); bevel(0.62, 0.76, G, 0.42, 0.16, 6); });
    // 40+: stepped gold frame inside, circuit traces with pulses
    this._layer(0.03, () => {
      bevel(0.5, 0.56, Au, 0.3, 0.12);
      for (const [sx, sy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) for (const o of [-0.07, 0, 0.07]) {
        const ox = -sy * o * Math.SQRT1_2 * sx * sy, oy = sx * o * Math.SQRT1_2 * sx * sy, a = [sx * 0.13 + ox, sy * 0.13 + oy], b = [sx * 0.24 + ox, sy * 0.24 + oy], c = [sx * 0.3 + ox * (o ? 1.6 : 1), sy * 0.3 + oy * (o ? 1.6 : 1)];
        this.line([a, b, c], G, o ? 1.2 : 1.8, o ? 0.55 : 0.85, o ? 0 : 6);
        const ph = (t * 0.7 + hash(sx * 3 + sy * 7 + o * 50)) % 1; if (!o) this.dot(a[0] + (c[0] - a[0]) * ph, a[1] + (c[1] - a[1]) * ph, 2.2, W, 0.9 * Math.sin(ph * Math.PI), 8);
      }
    }, { lv: 2 });
    // 20+: yellow nested diamond with blinking LED chips on its corners
    this._layer(0.06, () => {
      this.line(dia(0.42), Y, 1.4, 0.75, 4, true);
      dia(0.42).forEach(([x, y], i) => { for (let j = -1; j <= 1; j++) { const c = [G, Y, R][(i + j + 3) % 3], on = 0.4 + 0.6 * Math.max(0, Math.sin(t * (1.4 + i * 0.3) + j * 1.7 + i)), ox = y ? j * 0.045 : 0, oy = y ? 0 : j * 0.045; this.fill(chamfer(x + ox - 0.016, y + oy - 0.016, x + ox + 0.016, y + oy + 0.016, 0), c, 0.35 + 0.6 * on, 10 * on); } });
    }, { lv: 1 });
    // 100: a second red ring round the core
    this._layer(0.1, () => { const g = 0.7 + 0.3 * Math.sin(t * 3); this.line(dia(0.3), R, 1.6, 0.8 * g, 14, true); }, { lv: 5 });
    // base: red core with the level number
    this._layer(0.12, () => { const g = 0.75 + 0.25 * Math.sin(t * 2.4); this.fill(dia(0.24), R, 0.16); this.line(dia(0.24), R, 3.4, 0.95 * g, 20, true); this.line(dia(0.18), R, 1.2, 0.6, 0, true); this.num(0, 0, 0.14, '#ffe6ea', 3.6, 14); });
    this._dust(G, 12, 60);
  }
  // 6 · Elite — segmented white arcs, an inward triangle ring, glyph code on the axes and a big winged violet crest
  _t6(E, t) {
    const V = E.col, W = '#ffffff', P = (r, a) => [Math.cos(a) * r, Math.sin(a) * r];
    this._layer(-0.25, () => {
      for (let i = 0; i < 26; i++) {
        const ax = i % 3, r = 0.98 + hash(i * 1.7) * 0.08, o = (hash(i * 5.1) - 0.5) * 0.2, fl = 0.4 + 0.6 * Math.max(0, Math.sin(t * 1.3 + i * 2.1));
        const [x, y] = ax === 0 ? [o, r] : ax === 1 ? [r, o] : [-r, o], kind = Math.floor(hash(i * 9.3) * 3);
        if (kind === 0) { this.line([[x - 0.012, y - 0.025], [x - 0.012, y + 0.025]], W, 1.6, 0.7 * fl); this.line([[x + 0.012, y - 0.025], [x + 0.012, y + 0.025]], W, 1.6, 0.7 * fl); }
        else if (kind === 1) this.line(chamfer(x - 0.02, y - 0.02, x + 0.02, y + 0.02, 0), W, 1.3, 0.6 * fl, 0, true);
        else this.dot(x, y, 1.8, W, 0.8 * fl, 4);
      }
    }, { dof: 3, lv: 3 });
    this._layer(-0.04, () => { for (let i = 0; i < 16; i++) { const a = i / 16 * TAU + Math.PI / 16, [x, y] = P(0.74, a); this.fill([[x, y], P(0.8, a - 0.035), P(0.8, a + 0.035)], W, 0.55); } }, { lv: 2 });
    this._layer(0, () => { const r = t * 0.1; for (let k = 0; k < 4; k++) { const a = r + k * Math.PI / 2; this.ring(0.87, W, 8, 0.92, 10, a + 0.12, a + Math.PI / 2 - 0.22); } });
    this._layer(0, () => { for (let k = 0; k < 3; k++) { const a = -t * 0.16 + k * TAU / 3; this.ring(0.95, V, 1.8, 0.7, 6, a, a + 0.9); } }, { lv: 1 });
    this._layer(0.04, () => { for (const s of [-1, 1]) { for (let j = -1; j <= 1; j++) this.line([[s * 0.99, j * 0.045], [s * 1.07, j * 0.045]], W, 1.6, 0.7); } }, { lv: 4 });
    this._layer(0.12, () => {
      const k = 1.32, S = (pts) => pts.map(([x, y]) => [x * k, y * k + 0.08]), g = 0.75 + 0.25 * Math.sin(t * 2);
      const top = S([[0, 0.44], [0.07, 0.37], [0, 0.3], [-0.07, 0.37]]), bot = S([[0, -0.28], [0.05, -0.33], [0, -0.38], [-0.05, -0.33]]);
      const armL = S([[-0.42, 0.28], [-0.32, 0.28], [-0.05, -0.02], [-0.1, -0.12]]), armR = armL.map(([x, y]) => [-x, y]);
      const inL = S([[-0.22, 0.22], [-0.15, 0.22], [0, 0.06], [0, -0.04]]), inR = inL.map(([x, y]) => [-x, y]);
      for (const sh of [armL, armR]) { this.fill(sh, V, 0.78 * g, 18); this.line(sh, W, 1.3, 0.6, 0, true); }
      for (const sh of [inL, inR]) this.fill(sh, V, 0.5 * g, 8);
      this.fill(top, W, 0.9, 12); this.fill(bot, V, 0.9, 10); this.line(S([[0, 0.17], [0.06, 0.11], [0, 0.05], [-0.06, 0.11]]), W, 1.8, 0.85, 6, true);
    });
    this._layer(0.2, () => { this.line(chamfer(-0.13, -0.64, 0.13, -0.48, 0.035), V, 1.8, 0.85, 8, true); this.num(0, -0.56, 0.11, W, 3.2, 14); });
    this._dust(V, 14, 70);
  }
  // 7 · Master — a flat geometric flame crest in a gold chevron shield, embers rising, light rays behind
  _t7(E, t) {
    const R = E.col, Gd = E.acc, W = '#fff3dc', k = 0.88, S = (pts) => pts.map(([x, y]) => [x * k, y * k + 0.06]);
    this._layer(-0.35, () => { for (let i = 0; i < 12; i++) { const a = i / 12 * TAU + t * 0.04; this.fill([[0, 0], [Math.cos(a - 0.03) * 1.05, Math.sin(a - 0.03) * 1.05], [Math.cos(a + 0.03) * 1.05, Math.sin(a + 0.03) * 1.05]], R, 0.045); } }, { dof: 5, lv: 4 });
    this._layer(-0.06, () => this.line(S([[-0.9, 0.62], [-0.9, -0.1], [0, -1.0], [0.9, -0.1], [0.9, 0.62]]), Gd, 2, 0.7, 8), { lv: 1 });
    this._layer(0.06, () => {
      const g = 0.85 + 0.15 * Math.sin(t * 2.6), f = 0.03 * Math.sin(t * 3.1);
      const armL = S([[-0.66, 0.0], [-0.66, 0.26], [-0.57, 0.36], [-0.57, 0.18], [-0.48, 0.64 + f], [-0.34, 0.34], [-0.34, 0.0]]), armR = armL.map(([x, y]) => [-x, y]);
      const base = S([[-0.66, -0.05], [-0.34, -0.12], [0, -0.42], [0.34, -0.12], [0.66, -0.05], [0, -0.76]]);
      const flame = S([[0, -0.3], [-0.16, -0.12], [-0.16, 0.22], [-0.06, 0.36], [-0.02, 0.82 + f * 1.5], [0.12, 0.42], [0.16, 0.22], [0.04, 0.08], [0.16, -0.06]]);
      const ga = this._gain(2); for (const [sh, k] of [[base, 1], [flame, 1], [armL, ga], [armR, ga]]) if (k > 0) { this.fill(sh, R, 0.82 * g * k, 18 * k); this.line(sh, mix(R, '#ffffff', 0.5), 1.2, 0.55 * k, 0, true); }
    });
    this._layer(0.12, () => { for (let i = 0; i < 16; i++) { const x = (hash(i * 2.7) - 0.5) * 0.9, ph = (t * (0.18 + 0.12 * hash(i)) + hash(i * 4.4)) % 1, y = 0.2 + ph * 0.75; this.dot(x * (1 - ph * 0.4), y, 1.5, i % 3 ? Gd : R, 0.8 * Math.sin(ph * Math.PI), 8); } }, { lv: 3 });
    this._layer(0.2, () => { this.line(chamfer(-0.13, -0.78 * k + 0.06 - 0.26, 0.13, -0.78 * k + 0.06 - 0.1, 0.035), Gd, 1.8, 0.9, 8, true); this.num(0, -0.78 * k + 0.06 - 0.18, 0.11, W, 3.2, 14); });
    this._dust(Gd, 12, 80);
  }
}
/** Style of the level-100 crest: one part or a '+'-joined set of 'crown' | 'halo' | 'ribbon' | 'gem' | 'plaque' | 'bezel'. */
RankEmblem.crest = 'ribbon+gem';
