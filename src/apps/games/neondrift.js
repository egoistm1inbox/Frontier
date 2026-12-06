// Neon Drift — top-down time-trial racer: 3 laps, drift physics, ghost of your best lap, minimap.
import { OS } from '../../os/system.js';
import { glow } from './host.js';

const CTRL = [[0, 0], [700, -60], [1250, 120], [1500, 600], [1300, 1050], [900, 1000], [700, 700], [380, 820], [300, 1300], [-200, 1400], [-650, 1100], [-700, 600], [-400, 300], [-700, 50], [-450, -250]];
const HALF = 82, LAPS = 3;

function catmull(pts, seg = 14) {
  const out = [], n = pts.length;
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
    for (let k = 0; k < seg; k++) {
      const t = k / seg, t2 = t * t, t3 = t2 * t;
      out.push([0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
        0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3)]);
    }
  }
  return out;
}
const fmt = (ms) => { const m = Math.floor(ms / 60000), s = (ms % 60000) / 1000; return `${m}:${s.toFixed(2).padStart(5, '0')}`; };

export class NeonDrift {
  static meta = { id: 'neondrift', name: 'Neon Drift', howto: 'Three laps against the clock. The car accelerates on its own — steer, brake and hold the handbrake to drift through corners. Beat your ghost.', keys: [['← →', 'Steer'], ['↓ / S', 'Brake'], ['Space', 'Handbrake / drift'], ['P', 'Pause']], fmt, lowerIsBetter: true };
  constructor(host) {
    this.host = host;
    this.track = catmull(CTRL);
    this.controls = [{ id: 'left', icon: 'back', cls: 'l1' }, { id: 'right', icon: 'forward', cls: 'l2' }, { id: 'brake', icon: 'minus', label: 'Brake', cls: 'r2' }, { id: 'drift', icon: 'wave', label: 'Drift', cls: 'r1' }];
    let L = 0; this.cum = [0];
    for (let i = 1; i <= this.track.length; i++) { const a = this.track[i - 1], b = this.track[i % this.track.length]; L += Math.hypot(b[0] - a[0], b[1] - a[1]); this.cum.push(L); }
    this.length = L;
    const xs = this.track.map((p) => p[0]), ys = this.track.map((p) => p[1]);
    this.bounds = [Math.min(...xs) - HALF, Math.min(...ys) - HALF, Math.max(...xs) + HALF, Math.max(...ys) + HALF];
    this.ghostBest = OS.storage.get('games.ghost.neondrift', null);
    this.bestLap = OS.storage.get('games.bestlap.neondrift', null);
  }
  reset() {
    const a = this.track[0], b = this.track[1];
    this.car = { x: a[0], y: a[1], h: Math.atan2(b[1] - a[1], b[0] - a[0]), vx: 0, vy: 0, steer: 0 };
    this.idx = 0; this.lap = 1; this.t = 0; this.lapStart = 0; this.laps = []; this.prog = 0; this.half = false;
    this.skids = []; this.trail = []; this.rec = []; this.recT = 0; this.drift = 0; this.driftScore = 0; this.offTrack = false;
    this.countdown = 3.2; this.msg = null; this.cam = { x: a[0], y: a[1] };
  }
  update(dt, inp) {
    if (this.countdown > 0) { this.countdown -= dt; if (this.countdown <= 0) this._sound('go'); return; }
    this.t += dt;
    const c = this.car, k = inp.keys, held = inp.held;
    const left = k.has('arrowleft') || k.has('a') || held.has('left'), right = k.has('arrowright') || k.has('d') || held.has('right');
    const brake = k.has('arrowdown') || k.has('s') || held.has('brake'), hand = k.has(' ') || held.has('drift');
    // pointer steering: hold on left/right half of canvas
    let ptrSteer = 0; if (inp.ptr.down && !held.size) ptrSteer = inp.ptr.x < this.host.W / 2 ? -1 : 1;
    const target = (right ? 1 : 0) - (left ? 1 : 0) || ptrSteer;
    c.steer += (target - c.steer) * Math.min(1, dt * 10);
    const fx = Math.cos(c.h), fy = Math.sin(c.h);
    let vf = c.vx * fx + c.vy * fy, vl = -c.vx * fy + c.vy * fx;
    const top = this.offTrack ? 260 : 820;
    const accel = brake ? -900 : vf < top ? 420 * (1 - vf / (top + 1)) + 60 : -200;
    vf += accel * dt; if (vf < 0) vf = Math.max(0, vf);
    const grip = hand ? 1.4 : this.offTrack ? 5 : 7.5;
    vl *= Math.exp(-grip * dt);
    const sp = Math.hypot(vf, vl);
    const turn = c.steer * Math.min(1, sp / 160) * (hand ? 3.6 : 2.6) * (1 - Math.min(0.45, sp / 2400));
    c.h += turn * dt;
    if (hand) vf *= Math.exp(-0.5 * dt);
    if (this.offTrack) vf *= Math.exp(-1.4 * dt);
    const nfx = Math.cos(c.h), nfy = Math.sin(c.h);
    c.vx = nfx * vf - nfy * vl; c.vy = nfy * vf + nfx * vl;
    c.x += c.vx * dt; c.y += c.vy * dt;
    // drift
    const slip = Math.abs(Math.atan2(vl, Math.max(1, vf)));
    this.drift = slip > 0.18 && sp > 220 ? Math.min(1, slip) : 0;
    if (this.drift) { this.driftScore += sp * slip * dt * 0.1; this.skids.push([c.x, c.y, c.h]); if (this.skids.length > 900) this.skids.splice(0, 50); }
    // track progress
    let best = this.idx, bd = Infinity; const n = this.track.length;
    for (let o = -12; o <= 24; o++) { const i = (this.idx + o + n) % n, p = this.track[i]; const d = (p[0] - c.x) ** 2 + (p[1] - c.y) ** 2; if (d < bd) { bd = d; best = i; } }
    const prev = this.idx; this.idx = best;
    this.offTrack = Math.sqrt(bd) > HALF;
    if (Math.sqrt(bd) > HALF * 2.6) { // way off: reset to track
      const p = this.track[best], q = this.track[(best + 1) % n]; Object.assign(c, { x: p[0], y: p[1], vx: 0, vy: 0, h: Math.atan2(q[1] - p[1], q[0] - p[0]) }); this.msg = { text: 'RESET', t: 1 };
    }
    if (best > n * 0.45 && best < n * 0.6) this.half = true;
    if (prev > n * 0.9 && best < n * 0.1 && this.half) this._lap();
    // ghost recording
    this.recT += dt; if (this.recT >= 0.05) { this.recT = 0; this.rec.push([Math.round(c.x), Math.round(c.y), +c.h.toFixed(2)]); }
    this.trail.push([c.x, c.y]); if (this.trail.length > 24) this.trail.shift();
    if (this.msg) { this.msg.t -= dt; if (this.msg.t <= 0) this.msg = null; }
  }
  _lap() {
    const lt = (this.t - this.lapStart) * 1000;
    this.laps.push(lt); this.lapStart = this.t; this.half = false;
    const isBest = this.bestLap == null || lt < this.bestLap;
    if (isBest) { this.bestLap = lt; OS.storage.set('games.bestlap.neondrift', lt); this.ghostBest = this.rec; OS.storage.set('games.ghost.neondrift', this.rec); }
    this.rec = [];
    this.msg = { text: isBest ? `BEST LAP  ${fmt(lt)}` : `LAP  ${fmt(lt)}`, t: 2, good: isBest };
    this._sound(isBest ? 'best' : 'lap');
    if (this.lap >= LAPS) { this.over = { title: 'Finish!', score: Math.round(this.t * 1000), detail: `Laps: ${this.laps.map(fmt).join(' · ')} · Drift score ${Math.round(this.driftScore)}` }; return; }
    this.lap++;
  }
  _sound(kind) { OS.audio.uiSound(kind === 'go' ? 'match' : kind === 'best' ? 'unlock' : 'toggle'); }
  draw(g, W, H) {
    const c = this.car, z = Math.min(W, H) / 900;
    const sp = Math.hypot(c.vx, c.vy);
    this.cam.x += (c.x + c.vx * 0.35 - this.cam.x) * 0.12; this.cam.y += (c.y + c.vy * 0.35 - this.cam.y) * 0.12;
    const zoom = z * (1.15 - Math.min(0.35, sp / 2600));
    g.fillStyle = '#05060a'; g.fillRect(0, 0, W, H);
    g.save(); g.translate(W / 2, H / 2); g.scale(zoom, zoom); g.translate(-this.cam.x, -this.cam.y);
    // grid
    g.strokeStyle = 'rgba(80,120,255,0.07)'; g.lineWidth = 2;
    const gx0 = Math.floor((this.cam.x - W / zoom) / 100) * 100, gy0 = Math.floor((this.cam.y - H / zoom) / 100) * 100;
    g.beginPath(); for (let x = gx0; x < this.cam.x + W / zoom; x += 100) { g.moveTo(x, gy0); g.lineTo(x, this.cam.y + H / zoom); } for (let y = gy0; y < this.cam.y + H / zoom; y += 100) { g.moveTo(gx0, y); g.lineTo(this.cam.x + W / zoom, y); } g.stroke();
    // track
    const path = () => { g.beginPath(); this.track.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.closePath(); };
    g.lineJoin = 'round'; g.lineCap = 'round';
    path(); g.strokeStyle = '#ff2d6f'; g.lineWidth = HALF * 2 + 14; glow(g, '#ff2d6f', 30); g.stroke();
    path(); g.strokeStyle = '#3fc8ff'; g.lineWidth = HALF * 2 + 4; glow(g, '#3fc8ff', 20); g.stroke();
    glow(g, 'transparent', 0);
    path(); g.strokeStyle = '#0c0d13'; g.lineWidth = HALF * 2; g.stroke();
    path(); g.strokeStyle = 'rgba(255,255,255,0.08)'; g.lineWidth = 3; g.setLineDash([30, 40]); g.stroke(); g.setLineDash([]);
    // start line
    const a = this.track[0], b = this.track[1], ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
    g.save(); g.translate(a[0], a[1]); g.rotate(ang);
    for (let i = 0; i < 10; i++) for (let j = 0; j < 2; j++) { g.fillStyle = (i + j) % 2 ? '#fff' : '#111'; g.fillRect(j * 14 - 14, -HALF + i * (HALF * 2 / 10), 14, HALF * 2 / 10); }
    g.restore();
    // skids
    g.fillStyle = 'rgba(255,45,111,0.18)';
    for (const s of this.skids) { g.save(); g.translate(s[0], s[1]); g.rotate(s[2]); g.fillRect(-20, -16, 8, 6); g.fillRect(-20, 10, 8, 6); g.restore(); }
    // ghost
    if (this.ghostBest && this.countdown <= 0) {
      const gi = Math.min(this.ghostBest.length - 1, Math.floor((this.t - this.lapStart) / 0.05));
      const gp = this.ghostBest[gi]; if (gp) { g.globalAlpha = 0.35; this._car(g, gp[0], gp[1], gp[2], '#ffffff', false); g.globalAlpha = 1; }
    }
    // trail
    if (this.trail.length > 1) { g.beginPath(); this.trail.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.strokeStyle = 'rgba(255,122,26,0.35)'; g.lineWidth = 10; g.stroke(); }
    this._car(g, c.x, c.y, c.h, '#ff7a1a', true);
    g.restore();
    this._hud(g, W, H, sp);
  }
  _car(g, x, y, hd, col, lights) {
    g.save(); g.translate(x, y); g.rotate(hd);
    glow(g, col, 24); g.fillStyle = col;
    g.beginPath(); g.roundRect ? g.roundRect(-26, -14, 52, 28, 8) : g.rect(-26, -14, 52, 28); g.fill();
    glow(g, 'transparent', 0);
    g.fillStyle = 'rgba(0,0,0,0.55)'; g.fillRect(-4, -10, 16, 20);
    if (lights) { g.fillStyle = '#fff'; g.fillRect(22, -12, 4, 6); g.fillRect(22, 6, 4, 6); g.fillStyle = '#ff2d46'; g.fillRect(-26, -12, 3, 6); g.fillRect(-26, 6, 3, 6);
      g.fillStyle = 'rgba(255,255,220,0.08)'; g.beginPath(); g.moveTo(26, -12); g.lineTo(200, -70); g.lineTo(200, 70); g.lineTo(26, 12); g.fill(); }
    g.restore();
  }
  _hud(g, W, H, sp) {
    const cur = this.countdown > 0 ? 0 : (this.t - this.lapStart) * 1000;
    g.font = '600 15px system-ui'; g.textBaseline = 'top'; g.textAlign = 'left';
    const box = (x, y, label, val, col = '#fff') => { g.fillStyle = 'rgba(10,12,18,0.7)'; g.fillRect(x, y, 170, 62); g.fillStyle = 'rgba(255,255,255,0.5)'; g.font = '600 13px system-ui'; g.fillText(label, x + 14, y + 10); g.fillStyle = col; g.font = '700 24px ui-monospace, monospace'; g.fillText(val, x + 14, y + 28); };
    box(20, 20, 'LAP', `${Math.min(this.lap, LAPS)}/${LAPS}`);
    box(200, 20, 'TIME', fmt(this.t * 1000));
    box(380, 20, 'CURRENT LAP', fmt(cur));
    box(560, 20, 'BEST LAP', this.bestLap ? fmt(this.bestLap) : '—', '#3cf5a6');
    // speed
    g.textAlign = 'right'; g.fillStyle = '#fff'; g.font = '800 64px system-ui'; g.fillText(Math.round(sp * 0.36), W - 30, H - 240);
    g.font = '600 16px system-ui'; g.fillStyle = 'rgba(255,255,255,0.6)'; g.fillText('KM/H', W - 32, H - 172);
    if (this.drift) { g.textAlign = 'center'; g.font = '900 34px system-ui'; glow(g, '#ff2d6f', 20); g.fillStyle = '#ff2d6f'; g.fillText(`DRIFT ×${(1 + this.drift * 3).toFixed(1)}`, W / 2, H - 110); glow(g, 'transparent', 0); }
    if (this.offTrack && this.countdown <= 0) { g.textAlign = 'center'; g.font = '800 22px system-ui'; g.fillStyle = '#ffb020'; g.fillText('OFF TRACK', W / 2, 110); }
    if (this.msg) { g.textAlign = 'center'; g.font = '900 40px system-ui'; g.fillStyle = this.msg.good ? '#3cf5a6' : '#fff'; g.globalAlpha = Math.min(1, this.msg.t * 2); g.fillText(this.msg.text, W / 2, H * 0.22); g.globalAlpha = 1; }
    if (this.countdown > 0) { g.textAlign = 'center'; g.textBaseline = 'middle'; const n = Math.ceil(this.countdown - 0.2); g.font = '900 140px system-ui'; glow(g, '#ff7a1a', 40); g.fillStyle = n > 0 ? '#ff7a1a' : '#3cf5a6'; g.fillText(n > 0 ? n : 'GO', W / 2, H / 2); glow(g, 'transparent', 0); }
    // minimap
    const [x0, y0, x1, y1] = this.bounds, mw = 220, mh = mw * (y1 - y0) / (x1 - x0), mx = W - mw - 24, my = 24, s = mw / (x1 - x0);
    g.fillStyle = 'rgba(10,12,18,0.7)'; g.fillRect(mx - 10, my - 10, mw + 20, mh + 20);
    g.beginPath(); this.track.forEach((p, i) => { const X = mx + (p[0] - x0) * s, Y = my + (p[1] - y0) * s; i ? g.lineTo(X, Y) : g.moveTo(X, Y); }); g.closePath(); g.strokeStyle = 'rgba(63,200,255,0.7)'; g.lineWidth = 4; g.stroke();
    g.fillStyle = '#ff7a1a'; g.beginPath(); g.arc(mx + (this.car.x - x0) * s, my + (this.car.y - y0) * s, 6, 0, 7); g.fill();
    g.textBaseline = 'alphabetic';
  }
}
