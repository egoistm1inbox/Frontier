// Telemetry: calm live dashboard — a large cluster (speed/RPM, gear, heading, charge), tyres, G-force and
// pitch & roll. A Test drive mode exercises the vehicle simulation.
import { OS } from '../os/system.js';
import { App, appBar, useCss } from '../os/app.js';
import { h, icon, clear, button } from '../os/ui.js';
import { clamp } from '../gfx/math.js';

const CARD = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const SIDE_CAR = '<path d="M-78 6 C-74 -6 -56 -10 -38 -12 L-18 -26 C-4 -32 26 -32 40 -24 L58 -12 C72 -10 79 -4 80 6 L80 12 L-78 12 Z" fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round"/><circle cx="-46" cy="12" r="11" fill="var(--bg2)" stroke="currentColor" stroke-width="3"/><circle cx="50" cy="12" r="11" fill="var(--bg2)" stroke="currentColor" stroke-width="3"/>';
const FRONT_CAR = '<path d="M-46 18 L-46 -2 L-36 -10 L-26 -30 C-18 -36 18 -36 26 -30 L36 -10 L46 -2 L46 18 Z" fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round"/><rect x="-50" y="12" width="14" height="14" rx="3" fill="currentColor"/><rect x="36" y="12" width="14" height="14" rx="3" fill="currentColor"/><path d="M-22 -26 L22 -26 L28 -12 L-28 -12 Z" fill="currentColor" opacity=".3"/>';

export default class TelemetryApp extends App {
  onCreate() {
    useCss('telemetry');
    this.V = OS.services.vehicle;
    this.trail = []; this.hist = []; this.maxG = { lat: 0, acc: 0, brk: 0 }; this.drive = false;
    this.driveBtn = button('Test drive', { icon: 'play', onClick: () => this.toggleDrive() });
    this.bar = appBar({ title: 'Telemetry', subtitle: this.V.config.name, onBack: () => OS.wm.back(), actions: [this.driveBtn] });
    this.bar.showBack(true);
    this.cluster = h('canvas', { class: 'tm-cv' }); this.gg = h('canvas', { class: 'tm-cv' });
    this.ggInfo = h('div', { class: 'tm-foot' });
    this.incl = h('div', { class: 'tm-incl' }, this.pitchEl = h('div', { class: 'tm-inc' }), this.rollEl = h('div', { class: 'tm-inc' }));
    this.tyres = h('div', { class: 'tm-tyres' });
    this.status = h('div', { class: 'tm-status' });
    const card = (title, cls, ...k) => h('div', { class: `card tm-card ${cls}` }, title ? h('div', { class: 'card-title' }, title) : null, ...k);
    this.root.append(this.bar, h('div', { class: 'tm-grid' },
      card(null, 'cluster', h('div', { class: 'tm-cvwrap' }, this.cluster), this.status),
      card('Tyres', 'tyres', this.tyres),
      card('G-force', 'gg', h('div', { class: 'tm-cvwrap sq' }, this.gg), this.ggInfo),
      card('Pitch & roll', 'incl', this.incl)));
    this.ro = new ResizeObserver(() => this._size()); [this.cluster, this.gg].forEach((c) => this.ro.observe(c));
    this.listen('vehicle:telemetry', (T) => { this.trail.push([T.gLat, T.gLong]); if (this.trail.length > 90) this.trail.shift(); this.hist.push([T.speed, T.throttle, T.brake, T.rpm]); if (this.hist.length > 300) this.hist.shift(); this.maxG.lat = Math.max(this.maxG.lat, Math.abs(T.gLat)); this.maxG.acc = Math.max(this.maxG.acc, T.gLong); this.maxG.brk = Math.max(this.maxG.brk, -T.gLong); });
    this.loop((dt) => this._frame(dt));
    this.every(250, () => this._slow());
    this._slow();
  }
  onDestroy() { this.ro?.disconnect(); if (this.drive) this.V.releaseDrive('telemetry'); }
  toggleDrive() {
    if (OS.services.nav.state.active) { OS.ui.toast('Navigation is driving the vehicle'); return; }
    this.drive = !this.drive;
    if (!this.drive) this.V.releaseDrive('telemetry');
    this.dt = 0; this.seg = null;
    clear(this.driveBtn).append(icon(this.drive ? 'pause' : 'play', 22), h('span', null, this.drive ? 'Stop drive' : 'Test drive'));
    this.driveBtn.classList.toggle('btn-danger', this.drive);
  }
  _size() { for (const c of [this.cluster, this.gg]) { const r = c.getBoundingClientRect(), d = Math.min(2, devicePixelRatio || 1); if (r.width > 2) { c.width = Math.round(r.width * d); c.height = Math.round(r.height * d); } } }
  _frame(dt) {
    if (this.drive) { // scripted test loop: launch, cruise, corners, hard brake
      this.dt -= dt;
      if (this.dt <= 0) { const segs = [[140, 0], [90, 0.35], [180, 0], [60, -0.5], [0, 0], [120, 0.2], [200, 0], [40, 0.6]]; this.si = ((this.si ?? -1) + 1) % segs.length; this.seg = segs[this.si]; this.dt = 3 + Math.random() * 2.5; }
      this.V.setDrive('telemetry', this.seg[0], this.seg[1]);
    }
    const T = this.V.telemetry;
    this._drawCluster(T); this._drawGG(T);
    this.pitchEl.innerHTML = `<svg viewBox="-100 -60 200 110"><line x1="-95" y1="24" x2="95" y2="24" stroke="var(--line2)" stroke-dasharray="4 5"/><g transform="rotate(${(-T.pitch * 4).toFixed(2)})" style="color:var(--accent)">${SIDE_CAR}</g></svg><div class="tm-inc-v"><b>${T.pitch.toFixed(1)}°</b><span>Pitch</span></div>`;
    this.rollEl.innerHTML = `<svg viewBox="-100 -60 200 110"><line x1="-95" y1="26" x2="95" y2="26" stroke="var(--line2)" stroke-dasharray="4 5"/><g transform="rotate(${(T.roll * 4).toFixed(2)})" style="color:var(--accent2)">${FRONT_CAR}</g></svg><div class="tm-inc-v"><b>${T.roll.toFixed(1)}°</b><span>Roll</span></div>`;
  }
  _slow() {
    const T = this.V.telemetry, S = OS.settings, c = this.V.config;
    const tc = (t) => (t > 95 ? 'hot' : t > 70 ? 'warm' : t < 40 ? 'cold' : 'ok');
    const box = (i, l) => { const t = T.tires[i]; return h('div', { class: `tm-tb t${i} ${tc(t.temp)}` }, h('span', null, l), h('b', null, S.pressure(t.pressure, false), h('small', null, ' ' + S.pressureUnitLabel())), h('em', null, S.temp(t.temp))); };
    clear(this.tyres).append(box(0, 'Front left'), box(1, 'Front right'), h('div', { class: 'tm-car', html: '<svg viewBox="0 0 100 200"><rect x="18" y="8" width="64" height="184" rx="30" fill="none" stroke="currentColor" stroke-width="2.5"/><path d="M27 60 L73 60 L67 86 L33 86Z" fill="currentColor" opacity=".22"/><path d="M31 140 L69 140 L73 158 L27 158Z" fill="currentColor" opacity=".16"/><rect x="7" y="36" width="11" height="32" rx="5" fill="currentColor"/><rect x="82" y="36" width="11" height="32" rx="5" fill="currentColor"/><rect x="7" y="132" width="11" height="32" rx="5" fill="currentColor"/><rect x="82" y="132" width="11" height="32" rx="5" fill="currentColor"/></svg>' }), box(2, 'Rear left'), box(3, 'Rear right'));
    const hd = Math.round((((T.heading + Math.PI / 2) * 180 / Math.PI) % 360 + 360) % 360);
    const src = OS.services.nav.state.active ? 'Driving with Navigation' : this.drive ? 'Test drive' : T.speed > 1 ? 'Coasting' : 'Parked';
    this.status.innerHTML = `<span class="tm-dot ${T.speed > 1 ? 'on' : ''}"></span><span>${src}</span><i></i><span>${hd}° ${CARD[Math.round(hd / 45) % 8]}</span><span>${Math.round(T.charge)}% · ${S.dist(T.range * 1000)}</span><span>${S.temp(T.outsideTemp)}</span><span class="tm-cfg">${c.drivetrain.layout} · ${c.gearbox.type === 'manual' ? 'Manual' : 'Auto'} ${c.gearbox.gears}</span>`;
    this.ggInfo.textContent = `Peak  ${this.maxG.lat.toFixed(2)} lat · ${this.maxG.acc.toFixed(2)} accel · ${this.maxG.brk.toFixed(2)} brake`;
  }
  _accent() { return getComputedStyle(this.root).getPropertyValue('--accent').trim() || '#3e91ff'; }
  _drawCluster(T) {
    const c = this.cluster, g = c.getContext('2d'), W = c.width, H = c.height; if (!W) return;
    const acc = this._accent(), red = this.V.config.engine.revLimit, maxV = 320, k = H / 300;
    g.clearRect(0, 0, W, H);
    // speed bars (left) and rpm bars (right), Audi-style segmented ladders
    const n = 34, bw = W * 0.3, x0 = W * 0.04, x1 = W * 0.96;
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1), y = H * 0.86 - t * H * 0.72, wv = bw * (0.35 + 0.65 * Math.pow(t, 0.7)), hh = H * 0.72 / n * 0.62;
      const onS = T.speed / maxV >= t, onR = T.rpm / (red * 1.05) >= t, redZone = t * red * 1.05 > red * 0.9;
      g.fillStyle = onS ? acc : 'rgba(255,255,255,.07)'; g.globalAlpha = onS ? 0.45 + t * 0.55 : 1;
      g.fillRect(x0 + (bw - wv) * 0.15, y, wv, hh);
      g.fillStyle = onR ? (redZone ? '#ff2d46' : acc) : redZone ? 'rgba(255,45,70,.18)' : 'rgba(255,255,255,.07)'; g.globalAlpha = onR ? 0.45 + t * 0.55 : 1;
      g.fillRect(x1 - wv - (bw - wv) * 0.15, y, wv, hh);
    }
    g.globalAlpha = 1; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = '#fff'; g.font = `200 ${118 * k}px Inter, system-ui, sans-serif`; g.fillText(String(OS.settings.speed(T.speed, false)), W / 2, H * 0.44);
    g.fillStyle = 'rgba(255,255,255,.5)'; g.font = `500 ${18 * k}px Inter, system-ui, sans-serif`; g.fillText(OS.settings.speedUnit(), W / 2, H * 0.62);
    g.fillStyle = acc; g.font = `800 ${40 * k}px Inter, system-ui, sans-serif`; g.fillText(T.gear ? String(T.gear) : (T.speed > 0.5 ? 'D' : 'P'), W / 2, H * 0.8);
    g.fillStyle = 'rgba(255,255,255,.55)'; g.font = `600 ${15 * k}px Inter, system-ui, sans-serif`;
    g.fillText(`${Math.round(T.rpm)} rpm`, x1 - bw * 0.5, H * 0.94); g.fillText(`${OS.settings.speed(T.speed)}`, x0 + bw * 0.5, H * 0.94);
  }
  _drawGG(T) {
    const c = this.gg, g = c.getContext('2d'), W = c.width, H = c.height; if (!W) return;
    const acc = this._accent(), cx = W / 2, cy = H / 2, R = Math.min(W, H) * 0.46, s = R / 1.5;
    g.clearRect(0, 0, W, H);
    g.strokeStyle = 'rgba(255,255,255,.1)'; g.lineWidth = 1.5;
    for (const r of [0.5, 1, 1.5]) { g.beginPath(); g.arc(cx, cy, r * s, 0, Math.PI * 2); g.stroke(); }
    g.beginPath(); g.moveTo(cx - R, cy); g.lineTo(cx + R, cy); g.moveTo(cx, cy - R); g.lineTo(cx, cy + R); g.stroke();
    g.fillStyle = 'rgba(255,255,255,.35)'; g.font = `${12 * W / 300}px Inter, sans-serif`; g.textAlign = 'left';
    g.fillText('0.5', cx + 0.5 * s + 3, cy - 4); g.fillText('1.0', cx + s + 3, cy - 4);
    g.beginPath();
    this.trail.forEach(([lat, lon], i) => { const x = cx + lat * s, y = cy - lon * s; if (i) g.lineTo(x, y); else g.moveTo(x, y); });
    g.strokeStyle = acc; g.globalAlpha = 0.5; g.lineWidth = 2.5; g.stroke(); g.globalAlpha = 1;
    const x = cx + clamp(T.gLat, -1.5, 1.5) * s, y = cy - clamp(T.gLong, -1.5, 1.5) * s;
    g.shadowColor = acc; g.shadowBlur = 16; g.fillStyle = acc; g.beginPath(); g.arc(x, y, 9 * W / 300, 0, Math.PI * 2); g.fill(); g.shadowBlur = 0;
    g.fillStyle = '#fff'; g.font = `700 ${20 * W / 300}px Inter, sans-serif`; g.textAlign = 'center';
    g.fillText(`${Math.hypot(T.gLat, T.gLong).toFixed(2)} g`, cx, cy + R * 0.82);
  }
}
