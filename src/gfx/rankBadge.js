// Rank badge: a holographic rev-counter drawn in 3D on a 2D canvas (all geometry is projected by hand, so it
// ports 1:1 to an immediate-mode renderer). The rank drives the gauge: a Beginner gets a plain, cold cluster
// with the needle resting on 0 and only the gear readout glowing "0"; every rank sweeps the needle further,
// lights more of the scale, warms the colour and adds motion, until Master pins the needle on the limiter
// with counter-rotating rings, satellites, shift lights and sparks. Drag to rotate; double-click resets.

const TAU = Math.PI * 2;
// colour per rank: cold steel → amber → hot orange
const TIER_COL = ['#9aa7b5', '#a9c4d4', '#cfd2a0', '#ffd27a', '#ffbb55', '#ff9f40', '#ff8030', '#ff6420'];
const RED = '#ff3b2f';
const hex = (c) => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
const rgba = (c, a) => { const [r, g, b] = hex(c); return `rgba(${r},${g},${b},${Math.max(0, Math.min(1, a)).toFixed(3)})`; };
const mix = (a, b, t) => { const A = hex(a), B = hex(b); return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join(''); };
// gauge sweep: 0 rpm at 225° (lower left), full scale at -45° (lower right)
const ANG = (u) => (225 - u * 270) * Math.PI / 180;
// seven-segment digits (a b c d e f g)
const SEG7 = { 0: 'abcdef', 1: 'bc', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgedc', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg' };
const SEGS = { a: [[0, 1], [1, 1]], b: [[1, 1], [1, 0.5]], c: [[1, 0.5], [1, 0]], d: [[0, 0], [1, 0]], e: [[0, 0], [0, 0.5]], f: [[0, 0.5], [0, 1]], g: [[0, 0.5], [1, 0.5]] };

export class RankBadge {
  /** @param {HTMLCanvasElement} canvas */
  constructor(canvas, { tier = 0, tiers = 8, progress = 0, interactive = true, animate = true, yaw = -0.62, pitch = 0.5 } = {}) {
    this.canvas = canvas; this.ctx = canvas.getContext('2d');
    this.tiers = tiers; this.tier = tier; this.progress = progress;
    this.rest = { yaw, pitch }; this.cam = { yaw, pitch }; this.camT = { yaw, pitch };
    this.animate = animate; this.time = 0; this.idleAt = 0;
    this.val = this._target(); this.sparks = [];
    this.ro = new ResizeObserver(() => { this.dirty = true; if (!this.running) this.render(); });
    this.ro.observe(canvas);
    if (interactive) this._bind();
    if (animate) this.start(); else requestAnimationFrame(() => this.render());
  }
  _target() { return this.tiers > 1 ? this.tier / (this.tiers - 1) : 0; }
  set({ tier = this.tier, progress = this.progress } = {}) {
    this.tier = tier; this.progress = progress; this.sparks = [];
    if (!this.animate) { this.val = this._target(); this.render(); }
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
    // idle: drift back to the resting tilt with a gentle sway
    if (!this._drag && now > this.idleAt) {
      const sway = this.tier > 0 ? 0.08 : 0.03;
      this.camT.yaw += (this.rest.yaw + Math.sin(this.time * 0.35) * sway - this.camT.yaw) * Math.min(1, dt * 0.8);
      this.camT.pitch += (this.rest.pitch + Math.sin(this.time * 0.27) * sway * 0.5 - this.camT.pitch) * Math.min(1, dt * 0.8);
    }
    for (const k of ['yaw', 'pitch']) this.cam[k] += (this.camT[k] - this.cam[k]) * Math.min(1, dt * 9);
    // the needle sweeps to the rank's position; Master bounces off the limiter
    let tgt = this._target();
    if (this.tier >= this.tiers - 1) tgt = 0.975 - 0.035 * Math.abs(Math.sin(this.time * 17)) * (0.6 + 0.4 * Math.sin(this.time * 2.3));
    this.val += (tgt - this.val) * Math.min(1, dt * (this.tier >= this.tiers - 1 ? 14 : 3));
    // sparks off the needle tip at the top ranks
    if (this.tier >= this.tiers - 2) {
      const n = this.tier >= this.tiers - 1 ? 3 : 1;
      for (let i = 0; i < n; i++) if (Math.random() < dt * 30) {
        const a = ANG(this.val), sp = 0.25 + Math.random() * 0.5, d = a + (Math.random() - 0.5) * 1.6;
        this.sparks.push({ x: Math.cos(a) * 0.92, y: Math.sin(a) * 0.92, z: 0.06, vx: Math.cos(d) * sp, vy: Math.sin(d) * sp, vz: (Math.random() - 0.3) * 0.5, life: 0.6 + Math.random() * 0.7, age: 0 });
      }
    }
    this.sparks = this.sparks.filter((s) => { s.age += dt; s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt; s.vy -= 0.3 * dt; return s.age < s.life; });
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
    const dbl = () => this.reset();
    c.addEventListener('pointerdown', down); c.addEventListener('pointermove', move); c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up); c.addEventListener('dblclick', dbl);
    c.style.touchAction = 'none'; c.style.cursor = 'grab';
    this._unbind = () => { c.removeEventListener('pointerdown', down); c.removeEventListener('pointermove', move); c.removeEventListener('pointerup', up); c.removeEventListener('pointercancel', up); c.removeEventListener('dblclick', dbl); };
  }

  // ---- projection ----
  _setup() {
    const c = this.canvas, r = c.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(1, Math.round(r.width * dpr)), h = Math.max(1, Math.round(r.height * dpr));
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    this.W = Math.min(w, h); this.cx = w / 2; this.cy = h / 2;
    const D = 3.6; this.D = D; this.F = this.W * 0.34 * D;
    const { yaw, pitch } = this.cam;
    this.cyw = Math.cos(yaw); this.syw = Math.sin(yaw); this.cp = Math.cos(pitch); this.sp = Math.sin(pitch);
  }
  P(x, y, z) {
    const x1 = x * this.cyw + z * this.syw, z1 = -x * this.syw + z * this.cyw;
    const y2 = y * this.cp - z1 * this.sp, z2 = y * this.sp + z1 * this.cp;
    const s = this.F / (this.D - z2);
    return [this.cx + x1 * s, this.cy - y2 * s];
  }
  _poly(pts, close = false) { const g = this.ctx; g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); if (close) g.closePath(); }
  _arc(r, z, a0, a1, n = 0) { n = n || Math.max(6, Math.ceil(Math.abs(a1 - a0) / TAU * 160)); const o = []; for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; o.push(this.P(Math.cos(a) * r, Math.sin(a) * r, z)); } return o; }
  _band(r0, r1, z, a0, a1) { const o = this._arc(r1, z, a0, a1), i = this._arc(r0, z, a1, a0); return o.concat(i); }
  _stroke(color, width, glow = 0) { const g = this.ctx; g.strokeStyle = color; g.lineWidth = width * this.W / 600; g.shadowColor = color; g.shadowBlur = glow * this.W / 600; g.stroke(); }
  _fill(color, glow = 0) { const g = this.ctx; g.fillStyle = color; g.shadowColor = color; g.shadowBlur = glow * this.W / 600; g.fill(); }
  _digit(ch, x, y, z, s, color, width, glow) {
    const segs = SEG7[ch]; if (!segs) return;
    const w = s * 0.56, gap = s * 0.06;
    for (const k of segs) {
      const [[u0, v0], [u1, v1]] = SEGS[k];
      const dx = (u1 - u0), dy = (v1 - v0), L = Math.hypot(dx, dy) || 1;
      const a = [x - w / 2 + u0 * w + dx / L * gap, y - s / 2 + v0 * s + dy / L * gap], b = [x - w / 2 + u1 * w - dx / L * gap, y - s / 2 + v1 * s - dy / L * gap];
      this._poly([this.P(a[0], a[1], z), this.P(b[0], b[1], z)]);
      this._stroke(color, width, glow);
    }
  }

  render() {
    if (!this.ctx) return;
    this._setup();
    const g = this.ctx, T = this.tier, N = this.tiers - 1, k = N ? T / N : 0, t = this.time;
    const master = T >= N, col = TIER_COL[Math.min(TIER_COL.length - 1, Math.round(k * (TIER_COL.length - 1)))];
    const dim = rgba('#9aa7b5', 0.28), glow = 4 + 26 * k, v = this.val;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, this.canvas.width, this.canvas.height);
    g.lineCap = 'round'; g.lineJoin = 'round';
    g.globalCompositeOperation = 'lighter';

    // backplate + depth rings
    this._poly(this._arc(1.02, -0.12, 0, TAU), true); this._fill(rgba(col, 0.025 + 0.05 * k));
    for (let i = 0; i < 60; i++) { const a = i / 60 * TAU + (T ? t * 0.05 : 0); this._poly(this._arc(0.6, -0.1, a, a + 0.012, 1)); this._stroke(rgba(col, 0.25 + 0.2 * k), 2.4); }
    this._poly(this._arc(0.42, -0.06, 0, TAU)); this._stroke(rgba(col, 0.1 + 0.1 * k), 1);
    // outer dashed ring that spins faster with rank
    if (T >= 1) {
      const rot = t * (0.04 + 0.05 * T);
      for (let i = 0; i < 48; i++) { if (i % 6 === 5) continue; const a = rot + i / 48 * TAU; this._poly(this._arc(1.2, -0.05, a, a + TAU / 48 * 0.55, 3)); this._stroke(rgba(col, 0.18 + 0.3 * k), 2.2, glow * 0.3); }
    }
    // segmented side scale, like a HUD bracket (upper ranks)
    if (T >= 4) {
      for (let i = 0; i < 26; i++) { const a = Math.PI * 0.62 + i * 0.045, lit = (i / 26) < (T - 3) / (N - 3); this._poly(this._band(1.26, 1.31, -0.02, a, a + 0.03), true); this._fill(rgba(col, lit ? 0.55 : 0.1), lit ? glow * 0.4 : 0); }
      for (let i = 0; i < 12; i++) { const a = -Math.PI * 0.42 + i * 0.07; this._poly(this._band(1.26, 1.29, -0.02, a, a + 0.04), true); this._fill(rgba(col, 0.25), 0); }
    }
    // main bezel
    this._poly(this._arc(1.0, 0, 0, TAU)); this._stroke(rgba(col, 0.45 + 0.4 * k), 2.2, glow * 0.5);
    this._poly(this._arc(0.975, 0, ANG(1), ANG(0))); this._stroke(rgba(col, 0.2), 1);
    // outer segment band: lit up to the needle, redline at the top of the scale
    const NS = 44;
    for (let i = 0; i < NS; i++) {
      const u0 = i / NS, u1 = (i + 0.72) / NS, red = u0 >= 0.875, lit = u0 < v - 0.002;
      const c = red ? RED : mix(col, '#ff5a1f', u0 * k);
      this._poly(this._band(1.045, 1.1, 0, ANG(u0), ANG(u1)), true);
      this._fill(lit ? rgba(c, 0.85) : rgba(red ? RED : '#9aa7b5', red ? 0.16 : 0.08), lit ? glow * 0.7 : 0);
    }
    // ticks and 0–8 numerals (×1000 rpm)
    for (let i = 0; i <= 16; i++) {
      const u = i / 16, a = ANG(u), major = i % 2 === 0, lit = u <= v + 0.001 && (T > 0 || u === 0), red = u >= 0.875;
      const r0 = major ? 0.85 : 0.9;
      this._poly([this.P(Math.cos(a) * r0, Math.sin(a) * r0, 0.01), this.P(Math.cos(a) * 0.95, Math.sin(a) * 0.95, 0.01)]);
      this._stroke(lit ? (red ? RED : col) : red ? rgba(RED, 0.4) : dim, major ? 3 : 1.6, lit ? glow * 0.5 : 0);
      if (major) {
        const n = i / 2, rr = 0.74, x = Math.cos(a) * rr, y = Math.sin(a) * rr;
        const on = T === 0 ? n === 0 : n <= v * 8 + 0.01;
        this._digit(String(n), x, y, 0.02, 0.085, on ? (red ? RED : col) : dim, 2, on ? glow * 0.6 + (T === 0 ? 10 : 0) : 0);
      }
    }
    // lit sweep just inside the scale
    if (v > 0.003) {
      const steps = Math.max(2, Math.ceil(v * 60));
      for (let i = 0; i < steps; i++) {
        const u0 = v * i / steps, u1 = v * (i + 1) / steps;
        this._poly(this._band(0.955, 0.99, 0.005, ANG(u0), ANG(u1)), true);
        this._fill(rgba(u0 > 0.875 ? RED : mix(col, '#ff5a1f', u0), 0.25 + 0.6 * (u0 / Math.max(v, 0.01))), glow * 0.6);
      }
    }
    // progress to the next rank (inner arc)
    if (this.progress > 0 && !master) { this._poly(this._arc(0.66, 0.03, ANG(0), ANG(Math.min(1, this.progress)))); this._stroke(rgba(col, 0.9), 3, glow * 0.6 + 6); }
    this._poly(this._arc(0.66, 0.03, ANG(1), ANG(0))); this._stroke(rgba(col, 0.12), 1.2);
    // Master: counter-rotating inner rings
    if (master) {
      for (let i = 0; i < 24; i++) { if (i % 4 === 3) continue; const a = -t * 0.9 + i / 24 * TAU; this._poly(this._arc(0.52, 0.08, a, a + 0.16, 4)); this._stroke(rgba(col, 0.5), 2.2, 14); }
      for (let i = 0; i < 9; i++) { const a = t * 1.4 + i / 9 * TAU; this._poly(this._arc(0.34, 0.12, a, a + 0.35, 6)); this._stroke(rgba('#ffd27a', 0.55), 1.6, 12); }
    }
    // satellites wired to the hub
    if (T >= 2) {
      const n = T - 1;
      for (let i = 0; i < n; i++) {
        const a = i / n * TAU + t * (0.08 + i * 0.015) + 0.6, r = 0.48 + 0.3 * ((i * 0.37) % 1), z = 0.1 + 0.06 * Math.sin(i * 2.1 + t * 0.5);
        const x = Math.cos(a) * r, y = Math.sin(a) * r;
        this._poly([this.P(0, 0, 0.08), this.P(x, y, z)]); this._stroke(rgba(col, 0.35), 1.2, glow * 0.3);
        const c = this.P(x, y, z); g.beginPath(); g.arc(c[0], c[1], this.W * 0.008, 0, TAU); this._fill(rgba('#ffe7b0', 0.9), glow * 0.8);
        this._poly(this._arc(0.05, z, 0, TAU, 20), true); this._stroke(rgba(col, 0.5), 1.2);
      }
    }
    // needle
    {
      const a = ANG(v), ca = Math.cos(a), sa = Math.sin(a), px = -sa, py = ca, z = 0.07;
      const nc = master ? '#ffefe0' : T ? mix(col, '#ffffff', 0.25) : rgba('#c8d0d8', 0.55);
      this._poly([this.P(ca * 0.15 + px * 0.028, sa * 0.15 + py * 0.028, z), this.P(ca * 0.9, sa * 0.9, z), this.P(ca * 0.15 - px * 0.028, sa * 0.15 - py * 0.028, z)], true);
      this._fill(T ? rgba(nc, 0.85) : nc, T ? glow : 0);
      this._poly([this.P(-ca * 0.12, -sa * 0.12, z), this.P(ca * 0.15, sa * 0.15, z)]); this._stroke(rgba(col, 0.4), 3);
    }
    // hub: concentric rings with a bright core
    this._poly(this._arc(0.12, 0.08, 0, TAU), true); this._stroke(rgba(T ? '#ffe7c0' : '#c8d0d8', T ? 0.95 : 0.5), 5, T ? glow : 0);
    { const c = this.P(0, 0, 0.09); g.beginPath(); g.arc(c[0], c[1], this.W * 0.032, 0, TAU); this._fill(rgba(T ? '#fff3dc' : '#c8d0d8', T ? 0.9 : 0.35), T ? glow * 1.2 : 0); }
    this._poly(this._arc(0.2, 0.05, 0, TAU)); this._stroke(rgba(col, 0.35), 1.2);
    for (let i = 0; i < 36; i++) { if (i % 3 === 2) continue; const a = i / 36 * TAU - t * 0.2 * (T > 0); this._poly(this._arc(0.27, 0.1, a, a + 0.1, 2)); this._stroke(rgba(col, 0.22 + 0.2 * k), 1.4); }
    // shift lights over the top of the dial
    {
      const lit = master ? (Math.sin(t * 16) > -0.2 ? 5 : 0) : Math.round(Math.max(0, (v - 0.55) / 0.4) * 5);
      for (let i = 0; i < 5; i++) {
        const x = (i - 2) * 0.1, c = this.P(x, 0.5, 0.06), on = i < lit;
        g.beginPath(); g.arc(c[0], c[1], this.W * 0.011, 0, TAU);
        this._fill(on ? (i < 3 ? rgba('#ffb347', 0.95) : rgba(RED, 0.95)) : rgba('#9aa7b5', 0.12), on ? 18 : 0);
      }
    }
    // gear readout: a floating panel showing the rank number; even a Beginner's "0" glows
    {
      const z = 0.2, x0 = -0.16, x1 = 0.16, y0 = -0.66, y1 = -0.34, ch = 0.04;
      this._poly([this.P(x0 + ch, y1, z), this.P(x1, y1, z), this.P(x1, y0 + ch, z), this.P(x1 - ch, y0, z), this.P(x0, y0, z), this.P(x0, y1 - ch, z)], true);
      this._fill(rgba(col, 0.05 + 0.06 * k)); this._stroke(rgba(col, 0.55 + 0.35 * k), 1.8, glow * 0.5 + 4);
      // tether from the panel to the bezel
      this._poly([this.P(0, y0, z), this.P(0, -0.86, 0.04)]); this._stroke(rgba(col, 0.3), 1);
      const pulse = 0.8 + 0.2 * Math.sin(t * (master ? 8 : 2.2));
      const dc = T === 0 ? '#ffb347' : master ? '#fff1e0' : mix(col, '#ffffff', 0.2);
      this._digit(String(T), 0, (y0 + y1) / 2, z + 0.005, 0.2, rgba(dc, pulse), 5, 22 + glow);
    }
    // sparks
    for (const s of this.sparks) { const c = this.P(s.x, s.y, s.z), a = 1 - s.age / s.life; g.beginPath(); g.arc(c[0], c[1], this.W * 0.004 * (0.5 + a), 0, TAU); this._fill(rgba(a > 0.5 ? '#fff0c8' : '#ff8030', a), 10); }
    g.shadowBlur = 0; g.globalCompositeOperation = 'source-over';
    this.dirty = false;
  }
}
