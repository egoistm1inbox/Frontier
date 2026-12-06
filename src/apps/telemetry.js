// Telemetry: instrument-style live view built from the shared infographic kit.
//  · Tyres — top-down render of the vehicle (Controlled Integrator) with state-tinted tyres and bracketed pressures
//  · Drive — speed, gear, throttle/brake arc and Audi-style speed / heading / RPM tick tapes
//  · G-force — friction circle with trail;  · Pitch & roll — side and rear renders of the vehicle on inclinometers
import { OS } from '../os/system.js';
import { App, appBar, useCss } from '../os/app.js';
import { h, icon, clear, button, numHtml } from '../os/ui.js';
import { s, arcTicks, linearTape, headingTape, gPlot, inclinometer } from '../os/infographics.js';
import { carGeo } from '../services/vehicle.js';
import { buildVehicle, loadIntegrator } from '../gfx/integratorMesh.js';
import { projectVehicle, renderLayer, snapshotVehicle } from '../gfx/vehicleSnapshot.js';
import { PART } from '../gfx/carMesh.js';

const CARD = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const TYRE_TINT = { ok: [0.91, 0.91, 0.93], cold: [0.24, 0.57, 1.0], warm: [1.0, 0.82, 0.25], hot: [1.0, 0.23, 0.31] };

export default class TelemetryApp extends App {
  onCreate() {
    useCss('telemetry');
    this.V = OS.services.vehicle;
    this.trail = []; this.maxG = { lat: 0, acc: 0, brk: 0 }; this.drive = false;
    this.driveBtn = button('Test drive', { icon: 'play', variant: 'filled', onClick: () => this.toggleDrive() });
    this.bar = appBar({ title: 'Telemetry', subtitle: this.V.config.name, onBack: () => OS.wm.back(), actions: [this.driveBtn] });
    this.bar.showBack(true);
    const card = (title, cls, ...k) => h('div', { class: `card tm-card ${cls}` }, title ? h('div', { class: 'card-title' }, title) : null, ...k);

    // tyres
    this.tyreBoxes = [0, 1, 2, 3].map((i) => h('div', { class: `tm-tb t${i}` }));
    this.bodyCv = h('canvas', { class: 'tm-cv' }); this.tyreCv = h('canvas', { class: 'tm-cv' });
    this.tyreFoot = h('div', { class: 'tm-foot' });
    const tyres = card('Tyres', 'tyres', h('div', { class: 'tm-tyrebox' }, h('div', { class: 'tm-car' }, this.bodyCv, this.tyreCv), ...this.tyreBoxes), this.tyreFoot);

    // drive cluster
    this.speedEl = h('div', { class: 'big-num tm-speed' });
    this.unitEl = h('div', { class: 'tm-unit' });
    this.gearEl = h('div', { class: 'tm-gear' });
    this.thrLbl = h('div', { class: 'tm-arc-l' }); this.brkLbl = h('div', { class: 'tm-arc-r' });
    this.arc = this._pedalArc();
    this.sTape = linearTape({ w: 430, min: 0, max: 300, minor: 10, major: 100, dir: -1, label: (v) => v });
    this.hTape = headingTape({ w: 300, span: 50 });
    const red = this.V.config.engine.revLimit || 7000, maxR = Math.ceil((red * 1.1) / 1000) * 1000;
    this.rTape = linearTape({ w: 430, min: 0, max: maxR, minor: 250, major: 1000, label: (v) => v / 1000, redFrom: red });
    this.sVal = h('div', { class: 'tm-tv' }); this.hVal = h('div', { class: 'tm-tv c' }); this.rVal = h('div', { class: 'tm-tv' });
    this.status = h('div', { class: 'tm-status' });
    const drive = card(null, 'drive',
      h('div', { class: 'tm-dial' }, this.arc.el, this.thrLbl, this.brkLbl,
        h('div', { class: 'tm-center' }, this.speedEl, this.unitEl, this.gearEl)),
      h('div', { class: 'tm-tapes' },
        h('div', { class: 'tm-tape' }, this.sTape.el, this.sVal),
        h('div', { class: 'tm-tape mid' }, this.hVal, this.hTape.el),
        h('div', { class: 'tm-tape' }, this.rVal, this.rTape.el)),
      this.status);

    // g-force
    this.gp = gPlot({ size: 340 });
    this.gVal = h('div', { class: 'big-num tm-gval' }); this.gPeak = h('div', { class: 'tm-foot' });
    const gg = card('G-force', 'gg', h('div', { class: 'tm-gwrap' }, this.gp.el, h('div', { class: 'tm-gside' }, h('span', { class: 'kv-k' }, 'Combined'), this.gVal, this.gPeak)));

    // pitch & roll
    this.inP = inclinometer({ view: 'side', size: 240 }); this.inR = inclinometer({ view: 'rear', size: 240 });
    this.pVal = h('div', { class: 'big-num tm-incv' }); this.rlVal = h('div', { class: 'big-num tm-incv' });
    const incl = card('Pitch & roll', 'incl', h('div', { class: 'tm-incl' },
      h('div', { class: 'tm-inc' }, this.inP.el, h('div', { class: 'tm-inc-row' }, h('span', { class: 'kv-k' }, 'Pitch'), this.pVal)),
      h('div', { class: 'tm-inc' }, this.inR.el, h('div', { class: 'tm-inc-row' }, h('span', { class: 'kv-k' }, 'Roll'), this.rlVal))));

    this.root.append(this.bar, h('div', { class: 'tm-grid' }, tyres, drive, gg, incl));
    this.listen('vehicle:telemetry', (T) => { this.trail.push([T.gLat, T.gLong]); if (this.trail.length > 70) this.trail.shift(); this.maxG.lat = Math.max(this.maxG.lat, Math.abs(T.gLat)); this.maxG.acc = Math.max(this.maxG.acc, T.gLong); this.maxG.brk = Math.max(this.maxG.brk, -T.gLong); });
    this.loop((dt) => this._frame(dt));
    this.every(250, () => this._slow());
    this.listen('vehicle:paint', () => this._renderCar());
    this.listen('vehicle:config', () => this._renderCar());
    loadIntegrator().then(() => this._renderCar());
    this._slow();
  }
  // Renders of the real vehicle: top view (body + separately tinted tyres) and side / rear for the inclinometers.
  _renderCar() {
    const mesh = buildVehicle(carGeo(this.V.config), this.V.paint);
    this.top = projectVehicle(mesh, 'top', 220, 470, { pad: 0.03 });
    renderLayer(this.top, (p) => p !== PART.GROUND && p !== PART.TIRE, { canvas: this.bodyCv });
    this._tyreKey = null; this._tintTyres();
    const side = snapshotVehicle(mesh, 'side', 360, 140, { pad: 0.02 }), rear = snapshotVehicle(mesh, 'rear', 240, 140, { pad: 0.02 });
    this.inP.setImage(side.url, side.proj.box.h / side.proj.box.w);
    this.inR.setImage(rear.url, rear.proj.box.h / rear.proj.box.w);
  }
  _tintTyres() {
    if (!this.top || !this._tyreState) return;
    const key = this._tyreState.join();
    if (key === this._tyreKey) return;
    this._tyreKey = key;
    const st = this._tyreState;
    renderLayer(this.top, (p) => p === PART.TIRE, { canvas: this.tyreCv, glow: true, tint: (p, x, z) => TYRE_TINT[st[(z > 0 ? 0 : 2) + (x > 0 ? 0 : 1)]] });
  }
  onDestroy() { if (this.drive) this.V.releaseDrive('telemetry'); }
  toggleDrive() {
    if (OS.services.nav.state.active) { OS.ui.toast('Navigation is driving the vehicle'); return; }
    this.drive = !this.drive;
    if (!this.drive) this.V.releaseDrive('telemetry');
    this.dt = 0; this.seg = null;
    clear(this.driveBtn).append(icon(this.drive ? 'pause' : 'play', 22), h('span', null, this.drive ? 'Stop drive' : 'Test drive'));
    this.driveBtn.classList.toggle('btn-danger', this.drive);
  }
  // Top arc: throttle fills from the left (accent), brake from the right (red).
  _pedalArc() {
    const W = 760, H = 330, cx = W / 2, cy = 360, R = 320, a0 = 205, a1 = 335, n = 52;
    const thr = s('path', { stroke: 'var(--accent)', 'stroke-width': 4 }), brk = s('path', { stroke: 'var(--bad)', 'stroke-width': 4 });
    const rings = s('g');
    for (const r of [250, 190, 130]) rings.append(s('path', { d: `M${cx - r} ${cy}A${r} ${r} 0 0 1 ${cx + r} ${cy}`, fill: 'none', stroke: 'var(--tick2)', 'stroke-width': 1.2, 'stroke-dasharray': r === 250 ? null : '3 7' }));
    const el = s('svg', { class: 'ig tm-arc', viewBox: `0 0 ${W} ${H}` }, rings,
      s('path', { d: arcTicks(cx, cy, R, a0, a1, n, 18), class: 'ig-tick2', 'stroke-width': 4 }), thr, brk);
    let lt = -1, lb = -1;
    return {
      el,
      set(t, b) {
        const kt = Math.round(t * (n / 2)), kb = Math.round(b * (n / 2));
        if (kt !== lt) { lt = kt; thr.setAttribute('d', kt ? arcTicks(cx, cy, R, a0, a0 + ((a1 - a0) * (kt - 1)) / n, kt - 1, 18) : ''); }
        if (kb !== lb) { lb = kb; brk.setAttribute('d', kb ? arcTicks(cx, cy, R, a1 - ((a1 - a0) * (kb - 1)) / n, a1, kb - 1, 18) : ''); }
      },
    };
  }
  _frame(dt) {
    if (this.drive) { // scripted test loop: launch, cruise, corners, hard brake
      this.dt -= dt;
      if (this.dt <= 0) { const segs = [[140, 0], [90, 0.35], [180, 0], [60, -0.5], [0, 0], [120, 0.2], [200, 0], [40, 0.6]]; this.si = ((this.si ?? -1) + 1) % segs.length; this.seg = segs[this.si]; this.dt = 3 + Math.random() * 2.5; }
      this.V.setDrive('telemetry', this.seg[0], this.seg[1]);
    }
    const T = this.V.telemetry, S = OS.settings;
    const sp = S.speed(T.speed, false);
    if (sp !== this._sp) { this._sp = sp; this.speedEl.textContent = sp; this.sVal.innerHTML = `<b>${String(sp).padStart(3, '0')}</b><span>${S.speedUnit()}</span>`; }
    this.sTape.set(Math.min(300, T.speed));
    const hd = (((T.heading + Math.PI / 2) * 180) / Math.PI % 360 + 360) % 360;
    this.hTape.set(hd);
    const hr = Math.round(hd) % 360; if (hr !== this._hd) { this._hd = hr; this.hVal.innerHTML = `<b>${hr}°</b><span>${CARD[Math.round(hr / 45) % 8]}</span>`; }
    this.rTape.set(T.rpm);
    const rp = Math.round(T.rpm / 10) * 10; if (rp !== this._rp) { this._rp = rp; this.rVal.innerHTML = `<b>${rp}</b><span>rpm</span>`; }
    this.arc.set(T.throttle || 0, T.brake || 0);
    const tp = Math.round((T.throttle || 0) * 100), bp = Math.round((T.brake || 0) * 100);
    if (tp !== this._tp) { this._tp = tp; this.thrLbl.innerHTML = `Throttle <b>${tp}%</b>`; }
    if (bp !== this._bp) { this._bp = bp; this.brkLbl.innerHTML = `Brake <b>${bp}%</b>`; }
    const gear = T.gear ? String(T.gear) : T.speed > 0.5 ? 'D' : 'P';
    if (gear !== this._gear) { this._gear = gear; this.gearEl.textContent = gear; }
    this.gp.set(T.gLat, T.gLong, this.trail);
    this.gVal.innerHTML = numHtml(Math.hypot(T.gLat, T.gLong), 2, 'g');
    this.inP.set(T.pitch); this.inR.set(T.roll);
    this.pVal.innerHTML = numHtml(T.pitch, 1, '°'); this.rlVal.innerHTML = numHtml(T.roll, 1, '°');
  }
  _slow() {
    const T = this.V.telemetry, S = OS.settings, c = this.V.config;
    const tc = (t) => (t > 95 ? 'hot' : t > 70 ? 'warm' : t < 40 ? 'cold' : 'ok');
    const names = ['Front left', 'Front right', 'Rear left', 'Rear right'];
    let worst = 'ok';
    this._tyreState = T.tires.map((t) => tc(t.temp));
    this._tintTyres();
    T.tires.forEach((t, i) => {
      const st = tc(t.temp); if (st === 'hot' || (st !== 'ok' && worst === 'ok')) worst = st;
      const b = this.tyreBoxes[i]; b.className = `tm-tb t${i} ${st}`;
      b.innerHTML = `<span class="kv-k">${names[i]}</span><div class="tm-brk"><em>[</em><span class="big-num">${numHtml(S.pressure(t.pressure, false), 0)}</span><em>]</em></div><div class="tm-tt"><small>${S.pressureUnitLabel()}</small> · ${S.temp(t.temp)}</div>`;
    });
    this.tyreFoot.innerHTML = `<span class="tm-dot ${worst}"></span>${worst === 'ok' ? 'All tyres in working window' : worst === 'cold' ? 'Tyres below working temperature' : worst === 'warm' ? 'Tyres warm' : 'Tyre overheating'}`;
    this.unitEl.textContent = S.speedUnit();
    const src = OS.services.nav.state.active ? 'Navigation drive' : this.drive ? 'Test drive' : T.speed > 1 ? 'Coasting' : 'Parked';
    this.status.innerHTML = `<span><i class="tm-dot ${T.speed > 1 ? 'ok' : ''}"></i>${src}</span><span>${Math.round(T.charge)}% · ${S.dist(T.range * 1000)}</span><span>${S.temp(T.outsideTemp)}</span><span>${c.drivetrain.layout} · ${c.gearbox.type === 'manual' ? 'Manual' : 'Auto'} ${c.gearbox.gears}</span>`;
    this.gPeak.innerHTML = `<span>Peak lateral ${this.maxG.lat.toFixed(2)}</span><span>Peak accel ${this.maxG.acc.toFixed(2)}</span><span>Peak brake ${this.maxG.brk.toFixed(2)}</span>`;
  }
}
