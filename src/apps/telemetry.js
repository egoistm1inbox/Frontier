// Telemetry: live vehicle data dashboard — cluster (speed/RPM bars), G-G diagram, pitch & roll inclinometer,
// compass, four-corner tyre pressures/temps and powertrain traces. A Test drive mode exercises the simulation.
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
    this.bar = appBar({ title: 'Telemetry', subtitle: this.V.config.name, onBack: () => OS.wm.back(), actions: [button('Reset peaks', { variant: 'text', icon: 'refresh', onClick: () => { this.maxG = { lat: 0, acc: 0, brk: 0 }; this.trail = []; } }), this.driveBtn] });
    this.bar.showBack(true);
    this.cluster = h('canvas', { class: 'tm-cv' }); this.gg = h('canvas', { class: 'tm-cv' }); this.trace = h('canvas', { class: 'tm-cv' });
    this.ggInfo = h('div', { class: 'tm-gginfo' });
    this.incl = h('div', { class: 'tm-incl' }, this.pitchEl = h('div', { class: 'tm-inc' }), this.rollEl = h('div', { class: 'tm-inc' }));
    this.compass = h('div', { class: 'tm-compass' });
    this.tyres = h('div', { class: 'tm-tyres' });
    this.power = h('div', { class: 'tm-power' });
    this.status = h('div', { class: 'tm-status' });
    const card = (title, cls, ...k) => h('div', { class: `card tm-card ${cls}` }, h('div', { class: 'card-title' }, title), ...k);
    this.root.append(this.bar, h('div', { class: 'tm-grid' },
      card('Cluster', 'cluster', h('div', { class: 'tm-cvwrap' }, this.cluster), this.status),
      card('G-G diagram', 'gg', h('div', { class: 'tm-cvwrap sq' }, this.gg), this.ggInfo),
      card('Pitch & roll', 'incl', this.incl),
      card('Compass', 'comp', this.compass),
      card('Tyres', 'tyres', this.tyres),
      card('Powertrain', 'power', this.power, h('div', { class: 'tm-cvwrap trace' }, this.trace))));
    this.ro = new ResizeObserver(() => this._size()); [this.cluster, this.gg, this.trace].forEach((c) => this.ro.observe(c));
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
  _size() { for (const c of [this.cluster, this.gg, this.trace]) { const r = c.getBoundingClientRect(), d = Math.min(2, devicePixelRatio || 1); if (r.width > 2) { c.width = Math.round(r.width * d); c.height = Math.round(r.height * d); } } }
  _frame(dt) {
    if (this.drive) { // scripted test loop: launch, cruise, corners, hard brake
      this.dt -= dt;
      if (this.dt <= 0) { const segs = [[140, 0], [90, 0.35], [180, 0], [60, -0.5], [0, 0], [120, 0.2], [200, 0], [40, 0.6]]; this.si = ((this.si ?? -1) + 1) % segs.length; this.seg = segs[this.si]; this.dt = 3 + Math.random() * 2.5; }
      this.V.setDrive('telemetry', this.seg[0], this.seg[1]);
    }
    const T = this.V.telemetry;
    this._drawCluster(T); this._drawGG(T); this._drawTrace();
    this.pitchEl.innerHTML = `<svg viewBox="-100 -60 200 110"><line x1="-95" y1="24" x2="95" y2="24" stroke="var(--line2)" stroke-dasharray="4 5"/><g transform="rotate(${(-T.pitch * 4).toFixed(2)})" style="color:var(--accent)">${SIDE_CAR}</g></svg><div class="tm-inc-v"><b>${T.pitch.toFixed(1)}°</b><span>Pitch</span></div>`;
    this.rollEl.innerHTML = `<svg viewBox="-100 -60 200 110"><line x1="-95" y1="26" x2="95" y2="26" stroke="var(--line2)" stroke-dasharray="4 5"/><g transform="rotate(${(T.roll * 4).toFixed(2)})" style="color:var(--accent2)">${FRONT_CAR}</g></svg><div class="tm-inc-v"><b>${T.roll.toFixed(1)}°</b><span>Roll</span></div>`;
    const hd = ((T.heading + Math.PI / 2) * 180 / Math.PI + 360) % 360;
    if (!this.compSvg) { this.compass.innerHTML = this._compassSvg(); this.compSvg = this.compass.querySelector('.tm-dial'); this.compTxt = this.compass.querySelector('.tm-hd'); }
    this.compSvg.setAttribute('transform', `rotate(${-hd})`);
    this.compTxt.innerHTML = `<b>${Math.round(hd)}°</b><span>${CARD[Math.round(hd / 45) % 8]}</span>`;
  }
  _compassSvg() {
    let ticks = '';
    for (let a = 0; a < 360; a += 5) { const major = a % 30 === 0, r1 = major ? 78 : 84; ticks += `<line x1="0" y1="${-r1}" x2="0" y2="-92" transform="rotate(${a})" stroke="${major ? 'var(--text2)' : 'var(--line2)'}" stroke-width="${major ? 2.5 : 1.2}"/>`; }
    const lab = ['N', 'E', 'S', 'W'].map((c, i) => `<text x="0" y="-60" transform="rotate(${i * 90})" text-anchor="middle" dominant-baseline="middle" font-size="17" font-weight="800" fill="${c === 'N' ? 'var(--bad)' : 'var(--text)'}">${c}</text>`).join('');
    return `<svg viewBox="-100 -100 200 200"><circle r="96" fill="none" stroke="var(--line)" stroke-width="2"/><g class="tm-dial">${ticks}${lab}</g><path d="M0 -99 L-7 -86 L7 -86 Z" fill="var(--accent)"/><path d="M0 -30 L12 18 L0 10 L-12 18 Z" fill="var(--accent)" opacity=".9"/></svg><div class="tm-hd"></div>`;
  }
  _slow() {
    const T = this.V.telemetry, S = OS.settings, c = this.V.config;
    const tc = (t) => (t > 95 ? 'hot' : t > 70 ? 'warm' : t < 40 ? 'cold' : 'ok');
    const box = (i, l) => { const t = T.tires[i]; const target = i < 2 ? c.tires.pressFront : c.tires.pressRear; return h('div', { class: `tm-tb t${i} ${tc(t.temp)}` }, h('span', null, l), h('b', null, S.pressure(t.pressure, false)), h('small', null, S.pressureUnitLabel()), h('em', null, S.temp(t.temp)), h('i', { class: 'tm-tb-bar' }, h('u', { style: { width: clamp(t.pressure / (target * 1.15), 0, 1) * 100 + '%' } }))); };
    clear(this.tyres).append(box(0, 'FL'), box(1, 'FR'), h('div', { class: 'tm-car', html: '<svg viewBox="0 0 100 200"><rect x="18" y="8" width="64" height="184" rx="28" fill="none" stroke="currentColor" stroke-width="2.5"/><path d="M26 58 L74 58 L68 86 L32 86Z" fill="currentColor" opacity=".25"/><path d="M30 140 L70 140 L74 160 L26 160Z" fill="currentColor" opacity=".2"/><rect x="6" y="34" width="12" height="34" rx="4" fill="currentColor"/><rect x="82" y="34" width="12" height="34" rx="4" fill="currentColor"/><rect x="6" y="132" width="12" height="34" rx="4" fill="currentColor"/><rect x="82" y="132" width="12" height="34" rx="4" fill="currentColor"/></svg>' }), box(2, 'RL'), box(3, 'RR'));
    const bar = (l, v, col) => h('div', { class: 'tm-vbar' }, h('div', { class: 'tm-vbar-t' }, h('i', { style: { height: v * 100 + '%', background: col } })), h('span', null, l));
    clear(this.power).append(
      h('div', { class: 'tm-bars' }, bar('THR', T.throttle, 'var(--ok)'), bar('BRK', T.brake, 'var(--bad)')),
      h('div', { class: 'tm-kv' },
        h('div', null, h('span', null, 'Battery'), h('b', null, `${Math.round(T.charge)}%`), h('i', { class: 'tm-mini' }, h('u', { style: { width: T.charge + '%' } }))),
        h('div', null, h('span', null, 'Range'), h('b', null, S.dist(T.range * 1000))),
        h('div', null, h('span', null, 'Coolant'), h('b', { class: T.coolant > 100 ? 'bad' : '' }, S.temp(T.coolant))),
        h('div', null, h('span', null, 'Outside'), h('b', null, S.temp(T.outsideTemp))),
        h('div', null, h('span', null, 'Odometer'), h('b', null, S.dist(T.odometer * 1000).replace(/\.\d/, ''))),
        h('div', null, h('span', null, 'Drive'), h('b', null, `${c.drivetrain.layout} · ${c.gearbox.type === 'manual' ? 'M' : 'A'}${c.gearbox.gears}`))));
    const src = OS.services.nav.state.active ? 'Driving with Navigation' : this.drive ? 'Test drive running' : T.speed > 1 ? 'Coasting' : 'Parked';
    this.status.innerHTML = `<span class="tm-dot ${T.speed > 1 ? 'on' : ''}"></span>${src}<em>${c.engine.map.toUpperCase()} · TC ${c.engine.tc} · ABS ${c.engine.abs}</em>`;
    this.ggInfo.innerHTML = `<div><span>Lat</span><b>${this.maxG.lat.toFixed(2)}</b></div><div><span>Accel</span><b>${this.maxG.acc.toFixed(2)}</b></div><div><span>Brake</span><b>${this.maxG.brk.toFixed(2)}</b></div>`;
  }
  _accent() { return getComputedStyle(this.root).getPropertyValue('--accent').trim() || '#ff7a1a'; }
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
  _drawTrace() {
    const c = this.trace, g = c.getContext('2d'), W = c.width, H = c.height; if (!W) return;
    g.clearRect(0, 0, W, H);
    const n = this.hist.length; if (n < 2) return;
    const line = (fn, col, w) => { g.beginPath(); this.hist.forEach((p, i) => { const x = (i / 299) * W, y = H - fn(p) * (H - 6) - 3; if (i) g.lineTo(x, y); else g.moveTo(x, y); }); g.strokeStyle = col; g.lineWidth = w; g.stroke(); };
    g.fillStyle = 'rgba(60,245,166,.12)';
    g.beginPath(); g.moveTo(0, H); this.hist.forEach((p, i) => g.lineTo((i / 299) * W, H - p[1] * (H - 6) - 3)); g.lineTo(((n - 1) / 299) * W, H); g.fill();
    line((p) => p[2], 'rgba(255,45,70,.8)', 2);
    line((p) => p[0] / 260, this._accent(), 3);
  }
}
