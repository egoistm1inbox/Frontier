// Light effects for the Lighting app.
//  · ExteriorFX — additive light layer over a CarView of the real vehicle. Lamp glows are emitted from the actual
//    HEADLIGHT / TAILLIGHT vertices of the Controlled Integrator mesh (projected with the view's camera, faded by
//    each vertex normal so lamps facing away go dark), plus projected ground beams, underglow pool, puddle
//    projections, fog lamps and indicators.
//  · InteriorFX — the cabin photograph lit by ambient strips traced along its trim lines (spill + glow + core),
//    footwell pools, dome / reading lights and display backlight.
// Everything is drawn with Canvas2D 'lighter' compositing so it works on both CarView backends.
// C++ port: LightLayer pass (additive sprites + projected decals) over the vehicle render target.
import { PART, STRIDE } from './carMesh.js';

const hexRgb = (h) => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const rgba = (h, a) => { const [r, g, b] = hexRgb(h); return `rgba(${r},${g},${b},${Math.max(0, Math.min(1, a)).toFixed(3)})`; };
const mix = (h, w, t) => { const a = hexRgb(h), b = hexRgb(w); return '#' + a.map((v, i) => Math.round(v + (b[i] - v) * t).toString(16).padStart(2, '0')).join(''); };
const AMBER = '#ffb21a', RED = '#ff2a2a';

/** Cached radial glow sprites per colour. */
const SPR = new Map();
function sprite(color, hard = 0.25) {
  const key = color + hard; let c = SPR.get(key); if (c) return c;
  c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, rgba(mix(color, '#ffffff', 0.7), 1)); gr.addColorStop(hard, rgba(color, 0.65)); gr.addColorStop(0.55, rgba(color, 0.16)); gr.addColorStop(1, rgba(color, 0));
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  SPR.set(key, c); return c;
}
function fit(canvas, maxDpr = 1.25) {
  const r = canvas.getBoundingClientRect(), dpr = Math.min(maxDpr, window.devicePixelRatio || 1);
  const w = Math.max(2, Math.round(r.width * dpr)), h = Math.max(2, Math.round(r.height * dpr));
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  return { w, h, s: w / 1000 };
}

/* ================================== exterior ================================== */
export class ExteriorFX {
  /** back: canvas under the (transparent) car — ground light, occluded by the car. canvas: lamp glows over it. */
  constructor(canvas, view, lighting, back) {
    this.canvas = canvas; this.ctx = canvas.getContext('2d'); this.back = back; this.bctx = back.getContext('2d'); this.view = view; this.L = lighting; this.welcome = -1; this.t = 0;
    this.gnd = document.createElement('canvas'); this.g = this.gnd.getContext('2d');   // quarter-res ground light buffer
    this.brakeTest = false;
  }
  playWelcome() { this.welcome = this.t; }
  /** Pull the lamp vertices and the body extents out of the current mesh (re-run when the mesh changes). */
  _lamps() {
    const mesh = this.view.mesh; if (!mesh || mesh === this._mesh) return this.lamps;
    this._mesh = mesh;
    const V = mesh.shell.vertices, n = V.length / STRIDE, head = [], tail = [];
    const bb = [1e9, -1e9, 1e9, -1e9, -1e9];
    for (let i = 0; i < n; i++) {
      const o = i * STRIDE, p = V[o + 13];
      if (p === PART.GROUND) continue;
      bb[0] = Math.min(bb[0], V[o]); bb[1] = Math.max(bb[1], V[o]); bb[2] = Math.min(bb[2], V[o + 2]); bb[3] = Math.max(bb[3], V[o + 2]); bb[4] = Math.max(bb[4], V[o + 1]);
      if (p === PART.HEADLIGHT || p === PART.TAILLIGHT) (p === PART.HEADLIGHT ? head : tail).push([V[o], V[o + 1], V[o + 2], V[o + 3], V[o + 4], V[o + 5]]);
    }
    const thin = (a, max) => { if (a.length <= max) return a; const out = [], st = a.length / max; for (let i = 0; i < max; i++) out.push(a[Math.floor(i * st)]); return out; };
    const stats = (a) => {
      if (!a.length) return null;
      let mx = 0, cz = 0; a.forEach((v) => { mx = Math.max(mx, Math.abs(v[0])); cz += v[2]; });
      const c = (s) => s.reduce((m, v) => [m[0] + v[0] / s.length, m[1] + v[1] / s.length, m[2] + v[2] / s.length], [0, 0, 0]);
      const L = a.filter((v) => v[0] < 0), R = a.filter((v) => v[0] >= 0);
      return { pts: thin(a, 160), maxX: mx, z: cz / a.length, L: L.length ? c(L) : null, R: R.length ? c(R) : null };
    };
    this.lamps = { head: stats(head), tail: stats(tail) };
    this.box = { x: Math.max(-bb[0], bb[1]), z0: bb[2], z1: bb[3], cz: (bb[2] + bb[3]) / 2, hz: (bb[3] - bb[2]) / 2, top: bb[4] };
    this.fwd = this.lamps.head && this.lamps.tail ? Math.sign(this.lamps.head.z - this.lamps.tail.z) || 1 : 1;
    return this.lamps;
  }
  render(dt) {
    this.t += dt;
    const { w, h, s } = fit(this.canvas), ctx = this.ctx, t = this.t, L = this.L.s;
    ctx.clearRect(0, 0, w, h);
    const lamps = this._lamps(); if (!lamps?.head) return;
    const { viewProj: m, eye } = this.view.matrices();
    // clip-space transform + near-plane clipping, so ground decals that run past the camera still draw correctly
    const clip = (p) => [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], 0, m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15]];
    const scr = (c, W, H) => [(c[0] / c[3] * 0.5 + 0.5) * W, (1 - (c[1] / c[3] * 0.5 + 0.5)) * H, c[3]];
    const P = (x, y, z) => { const c = clip([x, y, z]); return c[3] > 0.1 ? scr(c, w, h) : null; };
    const NEAR = 0.15;
    const clipPoly = (pts, W, H) => {
      const cs = pts.map(clip), out = [];
      for (let i = 0; i < cs.length; i++) {
        const a = cs[i], b = cs[(i + 1) % cs.length], ia = a[3] > NEAR, ib = b[3] > NEAR;
        if (ia) out.push(a);
        if (ia !== ib) { const u = (NEAR - a[3]) / (b[3] - a[3]); out.push([a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, 0, NEAR]); }
      }
      return out.length >= 3 ? out.map((c) => scr(c, W, H)) : null;
    };
    const B = this.box, F = this.fwd, zH = lamps.head.z, zT = lamps.tail?.z ?? -zH;
    const facing = (v) => { const dx = eye[0] - v[0], dy = eye[1] - v[1], dz = eye[2] - v[2], d = Math.hypot(dx, dy, dz) || 1; return Math.max(0, (v[3] * dx + v[4] * dy + v[5] * dz) / d); };
    const facingDir = (x, z, nz) => { const dx = eye[0] - x, dz = eye[2] - z, d = Math.hypot(dx, eye[1] - 0.5, dz) || 1; return Math.max(0, (nz * dz) / d); };
    const W8 = this.welcome >= 0 ? t - this.welcome : -1; if (W8 > 6) this.welcome = -1;
    const wk = (a, b) => (W8 < 0 ? 1 : Math.max(0, Math.min(1, (W8 - a) / (b - a))));
    const blob = (p, r, col, a, hard, c2 = ctx) => { if (!p || a <= 0.003) return; const rr = (r * s * 900) / p[2]; c2.globalAlpha = Math.min(1, a); c2.drawImage(sprite(col, hard), p[0] - rr, p[1] - rr, rr * 2, rr * 2); };

    // ---------- ground light (quarter resolution, upscaled = soft) ----------
    const gw = Math.max(2, Math.round(w / 4)), gh = Math.max(2, Math.round(h / 4));
    if (this.gnd.width !== gw || this.gnd.height !== gh) { this.gnd.width = gw; this.gnd.height = gh; }
    const g = this.g; g.clearRect(0, 0, gw, gh); g.globalCompositeOperation = 'lighter'; g.filter = `blur(${Math.max(1, Math.round(gw / 160))}px)`;
    const gpoly = (pts, fill) => { const q = clipPoly(pts, gw, gh); if (!q) return; g.beginPath(); q.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.closePath(); g.fillStyle = fill; g.fill(); };
    const ell = (cx, cz, rx, rz, n = 40) => Array.from({ length: n }, (_, i) => { const an = (i / n) * Math.PI * 2; return [cx + Math.cos(an) * rx, 0.003, cz + Math.sin(an) * rz]; });
    // underglow: stacked rings around the footprint fading outward
    const U = L.under;
    if (U.on) {
      const col = U.effect === 'drive' ? this.L.ambientColor() : U.color;
      let a = (U.level / 100) * wk(1.2, 2.6);
      if (U.effect === 'breathe') a *= 0.4 + 0.6 * (0.5 + 0.5 * Math.sin(t * 1.8));
      for (let i = 0; i < 6; i++) gpoly(ell(0, B.cz, B.x * (1.0 + i * 0.16), B.hz * (0.96 + i * 0.07)), rgba(col, 0.2 * a));
      if (U.effect === 'chase') { const an = t * 2.2; for (let i = 0; i < 4; i++) gpoly(ell(Math.cos(an) * B.x * 1.2, B.cz + Math.sin(an) * B.hz * 1.05, 0.5 + i * 0.35, 0.5 + i * 0.35, 20), rgba(col, 0.22 * a)); }
      this._underA = a; this._underC = col;
    }
    // headlight beams: overlapping lengths → natural fall-off, + cornering lamps
    const Hd = L.head, headA = Hd.on ? (Hd.level / 100) * wk(0.3, 1.6) : 0, hc = this.L.headColor(), high = Hd.mode === 'high';
    if (headA > 0 && lamps.head.L && lamps.head.R) {
      const len = (high ? 22 : 12) + (Hd.aim || 0) * 1.5, spread = high ? 0.16 : 0.24;
      for (const c of [lamps.head.L, lamps.head.R]) {
        const sx = Math.sign(c[0]) || 1;
        for (const k of [0.25, 0.45, 0.7, 1]) {
          const l = len * k, z0 = c[2] + F * 0.2, z1 = c[2] + F * l, half = 0.25 + l * spread;
          gpoly([[c[0] - 0.2, 0.003, z0], [c[0] + 0.2, 0.003, z0], [c[0] + sx * l * 0.05 + half, 0.003, z1], [c[0] + sx * l * 0.05 - half, 0.003, z1]], rgba(hc, 0.11 * headA));
        }
        if (Hd.cornering) for (const k of [0.5, 1]) gpoly([[c[0], 0.003, c[2] + F * 0.25], [c[0] + sx * 3.6 * k, 0.003, c[2] + F * 1.6 * k], [c[0] + sx * 2.4 * k, 0.003, c[2] + F * 3.8 * k]], rgba(hc, 0.12 * headA));
      }
    }
    // fog lamps: wide flat pools
    const Fg = L.fog;
    if (Fg.on) for (const k of [0.5, 1]) gpoly([[-B.x * 0.7, 0.003, zH + F * 0.3], [B.x * 0.7, 0.003, zH + F * 0.3], [B.x * 2.6 * k, 0.003, zH + F * 5 * k], [-B.x * 2.6 * k, 0.003, zH + F * 5 * k]], rgba('#fff1c9', 0.16 * (Fg.level / 100)));
    // tail / brake: red wash on the road behind
    const Tl = L.tail, brake = OS_brake() > 0.15 || this.brakeTest;
    const tailA = Tl.on ? (Tl.level / 100) * (brake ? 0.6 + 1.2 * (Tl.brake / 100) : 1) * wk(0.6, 2.0) : (brake ? 1.2 : 0);
    if (tailA > 0) for (const k of [0.5, 1]) gpoly([[-B.x * 0.9, 0.003, zT], [B.x * 0.9, 0.003, zT], [B.x * 1.6 * k, 0.003, zT - F * 2.6 * k], [-B.x * 1.6 * k, 0.003, zT - F * 2.6 * k]], rgba(RED, 0.09 * tailA));
    if (Fg.rear) gpoly(ell(0, zT - F * 1.4, 1.4, 1.6, 24), rgba(RED, 0.18));
    // puddle projectors under the mirrors
    const Pu = L.puddle, puA = Pu.on ? (Pu.level / 100) * (W8 >= 0 ? wk(0, 0.8) : 0.85) : 0;
    const mz = B.cz + F * B.hz * 0.18;
    if (puA) for (const sx of [-1, 1]) for (const k of [0.6, 1]) gpoly(ell(sx * (B.x + 0.75), mz, 0.62 * k, 0.75 * k, 28), rgba('#ffffff', 0.22 * puA));
    // indicators wash
    const turn = L.turn.demo, blinkOn = turn && (t % 0.75) < 0.45, blinkPh = (t % 0.75) / 0.45, sides = turn === 'left' ? [-1] : turn === 'right' ? [1] : [-1, 1];
    if (blinkOn) for (const sx of sides) for (const z of [zH, zT]) gpoly(ell(sx * B.x * 1.05, z, 0.75, 0.75, 20), rgba(AMBER, 0.08 * (L.turn.level / 100)));
    g.globalCompositeOperation = 'source-over'; g.filter = 'none';

    // back layer: night floor + ground light (the car, drawn above it, occludes what is underneath / behind it)
    fit(this.back); const bx = this.bctx;
    bx.globalCompositeOperation = 'source-over'; bx.globalAlpha = 1; bx.fillStyle = '#030405'; bx.fillRect(0, 0, w, h);
    // faint asphalt disc + contact shadow so the car sits on the ground
    const fpoly = (pts, fill, c2) => { const q = clipPoly(pts, w, h); if (!q) return; c2.beginPath(); q.forEach((p, i) => (i ? c2.lineTo(p[0], p[1]) : c2.moveTo(p[0], p[1]))); c2.closePath(); c2.fillStyle = fill; c2.fill(); };
    for (let i = 0; i < 5; i++) fpoly(ell(0, B.cz, 3 + i * 1.1, 3.6 + i * 1.3, 48), 'rgba(150,160,175,0.012)', bx);
    bx.filter = `blur(${Math.round(12 * s)}px)`;
    fpoly(ell(0, B.cz, B.x * 1.08, B.hz * 1.04, 40), 'rgba(0,0,0,0.85)', bx);
    bx.filter = 'none';
    bx.globalCompositeOperation = 'lighter'; bx.imageSmoothingEnabled = true; bx.drawImage(this.gnd, 0, 0, w, h);
    ctx.save(); ctx.globalCompositeOperation = 'lighter';

    // underglow LED line under the sills
    if (U.on) for (const sx of [-1, 1]) for (let i = 0; i <= 16; i++) blob(P(sx * B.x * 0.92, 0.1, B.z0 + 0.5 + i * ((B.z1 - B.z0 - 1) / 16)), 0.24, this._underC, 0.2 * this._underA, 0.3, bx);
    // puddle logo (crisp)
    if (puA && Pu.logo) for (const sx of [-1, 1]) {
      const cx = sx * (B.x + 0.75), ring = ell(cx, mz, 0.36, 0.42, 36).map((p) => P(...p));
      if (ring.every(Boolean)) { bx.globalAlpha = 1; bx.beginPath(); ring.forEach((p, i) => (i ? bx.lineTo(p[0], p[1]) : bx.moveTo(p[0], p[1]))); bx.closePath(); bx.strokeStyle = rgba('#ffffff', 0.8 * puA); bx.lineWidth = 2.6 * s; bx.stroke(); }
      const d = [[cx, 0.004, mz - 0.26], [cx + 0.18, 0.004, mz], [cx, 0.004, mz + 0.26], [cx - 0.18, 0.004, mz]].map((p) => P(...p));
      if (d.every(Boolean)) { bx.beginPath(); d.forEach((p, i) => (i ? bx.lineTo(p[0], p[1]) : bx.moveTo(p[0], p[1]))); bx.closePath(); bx.fillStyle = rgba('#ffffff', 0.7 * puA); bx.fill(); }
    }
    // fog lamp sources
    if (Fg.on) for (const sx of [-1, 1]) { const x = sx * B.x * 0.78; blob(P(x, 0.32, zH), 0.5, '#fff1c9', (Fg.level / 100) * (0.2 + 0.9 * facingDir(x, zH, F)), 0.35); }
    if (Fg.rear) blob(P(0, 0.4, zT), 0.7, RED, 0.15 + 0.95 * facingDir(0, zT, -F), 0.3);

    // lamp glows emitted from the real lamp geometry
    const D = L.drl, drlA = D.on ? D.level / 100 : 0;
    const sweepK = (v, maxX, period = 3.2) => { const ph = ((W8 >= 0 ? W8 : t) % period) / period; const x = Math.abs(v[0]) / (maxX || 1); return Math.max(0, Math.min(1, (ph * 1.6 - x) * 5)); };
    const pulse = 0.5 + 0.5 * (0.5 + 0.5 * Math.sin(t * 2.4));
    const lampPass = (set, base, col, size, hard, mod) => {
      if (!set || base <= 0.01) return;
      for (const v of set.pts) {
        const vis = facing(v); if (vis <= 0.02) continue;
        const a = mod ? mod(v, base) : base; if (a <= 0.01) continue;
        blob(P(v[0], v[1], v[2]), size, col, a * (0.2 + 0.8 * vis), hard);
      }
    };
    lampPass(lamps.head, Math.max(drlA * 0.55, headA * 0.8) * wk(0, 1.2), headA ? hc : '#f4f8ff', 0.11, 0.4, (v, a) => {
      if (D.pattern === 'sweep' || W8 >= 0) a *= Math.max(headA && W8 < 0 ? 0.6 : 0, sweepK(v, lamps.head.maxX));
      if (D.pattern === 'pulse' && !headA) a *= pulse;
      return a;
    });
    if (headA > 0) for (const c of [lamps.head.L, lamps.head.R]) if (c) blob(P(c[0], c[1], c[2] + F * 0.05), high ? 1.3 : 0.9, hc, (0.08 + 0.6 * facingDir(c[0], c[2], F)) * headA, 0.12);
    lampPass(lamps.tail, Math.min(1, tailA * 0.8), RED, brake ? 0.17 : 0.12, 0.4, (v, a) => {
      if (Tl.pattern === 'sweep' || W8 >= 0) a *= Math.max(0.3, sweepK(v, lamps.tail.maxX));
      if (Tl.pattern === 'pulse') a *= pulse;
      return a;
    });
    if (tailA > 0 && lamps.tail) for (const c of [lamps.tail.L, lamps.tail.R]) if (c) blob(P(c[0], c[1], c[2] - F * 0.05), brake ? 1.3 : 0.8, RED, (0.1 + 0.6 * facingDir(c[0], c[2], -F)) * Math.min(1.2, tailA), 0.2);
    // indicators: outer part of each lamp; sequential fills outward
    if (blinkOn) for (const set of [lamps.head, lamps.tail]) {
      if (!set) continue;
      for (const v of set.pts) {
        const sx = Math.sign(v[0]); if (!sides.includes(sx)) continue;
        const x = Math.abs(v[0]) / set.maxX; if (x < 0.5) continue;
        if (L.turn.sequential && (x - 0.5) / 0.5 > blinkPh) continue;
        const vis = facing(v); if (vis <= 0.02) continue;
        blob(P(v[0], v[1], v[2]), 0.24, AMBER, (L.turn.level / 100) * (0.3 + 0.7 * vis), 0.3);
      }
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }
}
// brake pedal from the vehicle telemetry (when the OS exists)
function OS_brake() { try { return globalThis.FrontierOS?.services?.vehicle?.telemetry?.brake || 0; } catch { return 0; } }

/* ================================== interior ================================== */
// Light paths traced on assets/lighting/cabin.jpg (1376 × 768 image pixels).
export const CABIN = {
  w: 1376, h: 768,
  strips: {
    dash: [[[340, 352], [380, 340]], [[612, 330], [700, 318], [790, 330], [860, 352], [930, 366], [1010, 362]], [[785, 398], [850, 386], [930, 375], [1012, 367]]],
    doors: [[[68, 506], [150, 476], [230, 448], [300, 426], [352, 410]], [[1308, 500], [1228, 471], [1146, 446], [1076, 426], [1028, 412]]],
    console: [[[660, 476], [666, 525], [672, 585], [676, 650]], [[745, 476], [737, 535], [726, 600], [718, 650]]],
    roof: [[[338, 172], [470, 152], [600, 142], [700, 140], [800, 142], [930, 150], [1048, 168]]],
  },
  pools: { footwell: [[520, 560, 150, 60], [880, 548, 160, 62]] },
  dome: [693, 128], readL: [645, 132], readR: [742, 132], seatL: [480, 660], seatR: [915, 660],
  screens: [[682, 382, 746, 472, true], [452, 312, 598, 352, false]],   // centre screen (lit panel), cluster hood (glow only)
};

export class InteriorFX {
  constructor(canvas, img, lighting) {
    this.canvas = canvas; this.ctx = canvas.getContext('2d'); this.img = img; this.L = lighting; this.t = 0;
    this.amb = document.createElement('canvas');          // cached ambient spill + glow (re-drawn only on change)
  }
  render(dt, speed = 0) {
    this.t += dt;
    const { w, h } = fit(this.canvas), ctx = this.ctx, t = this.t, L = this.L.s, img = this.img;
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1; ctx.filter = 'none';
    ctx.fillStyle = '#020304'; ctx.fillRect(0, 0, w, h);
    if (!img.complete || !img.naturalWidth) return;
    // cover-fit, anchored a little above centre so the dash stays in frame
    const k = Math.max(w / CABIN.w, h / CABIN.h), ox = (w - CABIN.w * k) / 2, oy = (h - CABIN.h * k) * 0.45;
    const X = (p) => [ox + p[0] * k, oy + p[1] * k];
    const A = L.ambient, D = L.dome, domeA = D.on ? D.level / 100 : 0;
    ctx.filter = `brightness(${(0.6 + domeA * 0.55).toFixed(2)})`;
    ctx.drawImage(img, ox, oy, CABIN.w * k, CABIN.h * k);
    ctx.filter = 'none';
    ctx.globalCompositeOperation = 'lighter';
    const radial = (p, r, col, a) => { const [cx, cy] = X(p); const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r * k); g.addColorStop(0, rgba(col, a)); g.addColorStop(1, rgba(col, 0)); ctx.fillStyle = g; ctx.fillRect(cx - r * k, cy - r * k, r * k * 2, r * k * 2); };

    if (A.on) {
      const col = this.L.ambientColor(), core = mix(col, '#ffffff', 0.55);
      let lv = A.level / 100;
      if (A.effect === 'breathe') lv *= 0.3 + 0.7 * (0.5 + 0.5 * Math.sin(t * 1.5));
      if (A.effect === 'speed') lv *= 0.3 + 0.7 * Math.min(1, speed / 160);
      const zones = Object.entries(CABIN.strips).filter(([z]) => A.zones[z]);
      // cached soft layer (spill + glow + footwell pools) at full strength; modulated with globalAlpha
      const key = [w, h, col, JSON.stringify(A.zones)].join('|');
      if (key !== this._key) {
        this._key = key; const c = this.amb; c.width = w; c.height = h; const g = c.getContext('2d');
        g.globalCompositeOperation = 'lighter';
        const stroke = (pts, lw, style, blur) => {
          g.filter = blur ? `blur(${Math.max(1, Math.round(blur * k))}px)` : 'none';
          g.beginPath(); pts.forEach((p, i) => { const q = X(p); i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]); });
          g.lineWidth = lw * k; g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = style; g.stroke();
        };
        for (const [, paths] of zones) for (const pts of paths) { stroke(pts, 110, rgba(col, 0.12), 46); stroke(pts, 18, rgba(col, 0.5), 10); }
        g.filter = 'none';
        if (A.zones.footwell) for (const [x, y, rx, ry] of CABIN.pools.footwell) {
          const [cx, cy] = X([x, y]);
          g.save(); g.translate(cx, cy); g.scale(1, ry / rx);
          const gr = g.createRadialGradient(0, 0, 0, 0, 0, rx * k); gr.addColorStop(0, rgba(col, 0.5)); gr.addColorStop(1, rgba(col, 0));
          g.fillStyle = gr; g.beginPath(); g.arc(0, 0, rx * k, 0, Math.PI * 2); g.fill(); g.restore();
        }
        g.fillStyle = rgba(col, 0.04); g.fillRect(0, 0, w, h);
      }
      ctx.globalAlpha = Math.min(1, lv); ctx.drawImage(this.amb, 0, 0); ctx.globalAlpha = 1;
      // crisp LED cores (live, so the wave effect can run along them)
      ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.lineWidth = 3.2 * k;
      for (const [, paths] of zones) for (const pts of paths) {
        if (A.effect === 'wave') {
          for (let i = 0; i < pts.length - 1; i++) for (let j = 0; j < 6; j++) {
            const a = pts[i], b = pts[i + 1], u0 = j / 6, u1 = (j + 1) / 6, u = (i + u0) / (pts.length - 1);
            const mm = 0.2 + 0.8 * Math.max(0, Math.sin(u * 6 - t * 3.2));
            const p0 = X([a[0] + (b[0] - a[0]) * u0, a[1] + (b[1] - a[1]) * u0]), p1 = X([a[0] + (b[0] - a[0]) * u1, a[1] + (b[1] - a[1]) * u1]);
            ctx.beginPath(); ctx.moveTo(p0[0], p0[1]); ctx.lineTo(p1[0], p1[1]); ctx.strokeStyle = rgba(core, Math.min(1, lv * 1.2 * mm)); ctx.stroke();
          }
        } else {
          ctx.beginPath(); pts.forEach((p, i) => { const q = X(p); i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]); });
          ctx.strokeStyle = rgba(core, Math.min(1, lv * 1.25)); ctx.stroke();
        }
      }
    }
    // dome + reading spots
    const dc = kelvinHex(D.temp);
    if (domeA) { radial(CABIN.dome, 80, '#ffffff', 0.9 * domeA); radial(CABIN.dome, 560, dc, 0.2 * domeA); }
    for (const [on, src, dst] of [[D.readL, CABIN.readL, CABIN.seatL], [D.readR, CABIN.readR, CABIN.seatR]]) {
      if (!on) continue;
      const a = D.level / 100, [sx, sy] = X(src), [ex, ey] = X(dst);
      radial(src, 28, '#ffffff', 0.95 * a);
      for (const [wd, al] of [[60, 0.06], [120, 0.05], [190, 0.04]]) {
        ctx.beginPath(); ctx.moveTo(sx - 6 * k, sy); ctx.lineTo(sx + 6 * k, sy); ctx.lineTo(ex + wd * k, ey); ctx.lineTo(ex - wd * k, ey); ctx.closePath();
        ctx.fillStyle = rgba(dc, al * a); ctx.fill();
      }
      radial(dst, 200, dc, 0.3 * a);
    }
    // display backlight
    const Dp = L.display;
    if (Dp.on) {
      const a = Dp.level / 100;
      for (const [x0, y0, x1, y1, main] of CABIN.screens) {
        const [ax, ay] = X([x0, y0]), [bx, by] = X([x1, y1]);
        radial([(x0 + x1) / 2, (y0 + y1) / 2], Math.max(x1 - x0, y1 - y0) * 0.75, '#7fb0ff', 0.14 * a);
        if (main) { ctx.fillStyle = rgba('#4f86d0', 0.22 * a); ctx.beginPath(); ctx.roundRect(ax, ay, bx - ax, by - ay, 6 * k); ctx.fill(); }
      }
    }
    ctx.globalCompositeOperation = 'source-over'; ctx.filter = 'none'; ctx.globalAlpha = 1;
  }
}
function kelvinHex(kv) {
  const t = kv / 100; let r, g, b;
  r = t <= 66 ? 255 : 329.7 * Math.pow(t - 60, -0.1332);
  g = t <= 66 ? 99.47 * Math.log(t) - 161.1 : 288.1 * Math.pow(t - 60, -0.0755);
  b = t >= 66 ? 255 : t <= 19 ? 0 : 138.5 * Math.log(t - 10) - 305.0;
  const c = (v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`;
}
