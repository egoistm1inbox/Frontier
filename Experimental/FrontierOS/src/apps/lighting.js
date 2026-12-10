// Lighting — configurator for every exterior and interior light of the car.
// Left: a live night preview of the real Controlled Integrator mesh (CarView). Exterior: a light layer emitted
// from its actual lamp geometry. Interior: roof and glass cut away to show the modelled cabin (gfx/cabinMesh.js)
// whose LED strips, footwell lamps and screens are emissive parts, plus bloom and light pools. Round scene
// buttons sit under the preview. Right: the zone list, a brightness knob with a glowing arc, a power button,
// the zone's own controls and the automatic schedule.
// C++ port: LightingActivity — PreviewPane(CarView+LightLayer | CabinView) + ZoneRail + Knob + ZoneEditor + Schedule.
import { OS } from '../os/system.js';
import { App, appBar, useCss } from '../os/app.js';
import { h, icon, clear, button, segmented, toggle, slider } from '../os/ui.js';
import { CarView } from '../gfx/carView.js';
import { ExteriorFX, InteriorFX } from '../gfx/lightFX.js';
import { ZONES, SCENES, AMBIENT_COLORS, AMBIENT_ZONES, kelvin } from '../services/lighting.js';

const RED = '#ff3b4e', AMBER = '#ffb21a';
const CAMS = {
  above: { yaw: 0.7, pitch: 0.9, dist: 6.6 }, plan: { yaw: Math.PI - 0.0001, pitch: 1.5, dist: 6.8 },
  cabinRear: { yaw: Math.PI - 0.6, pitch: 0.82, dist: 6.6 }, cabinSide: { yaw: 1.5, pitch: 0.72, dist: 6.8 },
  front: { yaw: 0.62, pitch: 0.2, dist: 7.9 }, rear: { yaw: Math.PI - 0.62, pitch: 0.2, dist: 7.9 },
  side: { yaw: 1.25, pitch: 0.4, dist: 8.8 }, top: { yaw: 0.9, pitch: 0.95, dist: 10 },
};
const CAM_SETS = {
  exterior: [['front', 'Front'], ['side', 'Side'], ['rear', 'Rear'], ['top', 'Top']],
  interior: [['above', 'Above'], ['plan', 'Top'], ['cabinRear', 'Rear'], ['cabinSide', 'Side']],
};
const ZONE_CAM = { head: 'front', drl: 'front', fog: 'front', tail: 'rear', turn: 'rear', under: 'side', puddle: 'side' };
const toMin = (s) => { const [a, b] = s.split(':').map(Number); return a * 60 + b; };
const toHHMM = (m) => { m = ((m % 1440) + 1440) % 1440; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };

/** Brightness knob: dark round knob, 270° tick scale + arc in the zone colour, drag / wheel / arrow keys. */
function knob(onInput) {
  const cv = h('canvas', { class: 'lt-knob-cv' });
  const val = h('b', null, '0'), cap = h('small', null, 'Brightness');
  const el = h('div', { class: 'lt-knob', tabindex: 0, role: 'slider', 'aria-label': 'Brightness' }, cv, h('div', { class: 'lt-knob-txt' }, h('div', null, val, h('em', null, '%')), cap), h('span', { class: 'lt-kl' }, 'Low'), h('span', { class: 'lt-kh' }, 'High'));
  let v = 50, col = '#3e91ff', on = true;
  const A0 = Math.PI * 0.75, SW = Math.PI * 1.5;
  const draw = () => {
    const r = el.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1), S = Math.round((r.width || 300) * dpr);
    if (cv.width !== S) { cv.width = cv.height = S; }
    const c = cv.getContext('2d'), m = S / 2, R = S * 0.44;
    c.clearRect(0, 0, S, S);
    const p = v / 100, ac = on ? col : '#5b606a';
    // ticks
    for (let i = 0; i <= 48; i++) {
      const a = A0 + SW * (i / 48), lit = i / 48 <= p + 1e-6, big = i % 6 === 0;
      c.beginPath(); c.moveTo(m + Math.cos(a) * R, m + Math.sin(a) * R); c.lineTo(m + Math.cos(a) * (R - (big ? S * 0.045 : S * 0.028)), m + Math.sin(a) * (R - (big ? S * 0.045 : S * 0.028)));
      c.strokeStyle = lit ? ac : 'rgba(255,255,255,.14)'; c.lineWidth = big ? S * 0.008 : S * 0.005; c.lineCap = 'round'; c.stroke();
    }
    // arc track + value arc with glow
    const Ra = R - S * 0.085;
    c.beginPath(); c.arc(m, m, Ra, A0, A0 + SW); c.strokeStyle = 'rgba(255,255,255,.07)'; c.lineWidth = S * 0.04; c.lineCap = 'round'; c.stroke();
    if (p > 0.001) {
      c.save(); c.shadowColor = ac; c.shadowBlur = on ? S * 0.06 : 0;
      c.beginPath(); c.arc(m, m, Ra, A0, A0 + SW * p); c.strokeStyle = ac; c.lineWidth = S * 0.04; c.stroke(); c.restore();
    }
    // knob body
    const Rk = R * 0.62;
    c.save(); c.shadowColor = 'rgba(0,0,0,.7)'; c.shadowBlur = S * 0.06; c.shadowOffsetY = S * 0.02;
    c.beginPath(); c.arc(m, m, Rk, 0, Math.PI * 2); c.fillStyle = '#16191e'; c.fill(); c.restore();
    c.beginPath(); c.arc(m, m, Rk, 0, Math.PI * 2); c.strokeStyle = 'rgba(255,255,255,.09)'; c.lineWidth = S * 0.006; c.stroke();
    c.beginPath(); c.arc(m, m, Rk * 0.86, 0, Math.PI * 2); c.strokeStyle = 'rgba(255,255,255,.035)'; c.lineWidth = S * 0.004; c.stroke();
    // knob pointer + arc thumb
    const a = A0 + SW * p;
    c.beginPath(); c.arc(m + Math.cos(a) * Rk * 0.8, m + Math.sin(a) * Rk * 0.8, S * 0.014, 0, Math.PI * 2); c.fillStyle = ac; c.fill();
    c.save(); c.shadowColor = ac; c.shadowBlur = on ? S * 0.04 : 0;
    c.beginPath(); c.arc(m + Math.cos(a) * Ra, m + Math.sin(a) * Ra, S * 0.034, 0, Math.PI * 2); c.fillStyle = '#fff'; c.fill(); c.restore();
    c.beginPath(); c.arc(m + Math.cos(a) * Ra, m + Math.sin(a) * Ra, S * 0.016, 0, Math.PI * 2); c.fillStyle = ac; c.fill();
    val.textContent = Math.round(v);
  };
  const fromEvent = (e) => {
    const r = cv.getBoundingClientRect(), x = e.clientX - (r.left + r.width / 2), y = e.clientY - (r.top + r.height / 2);
    let a = Math.atan2(y, x); if (a < A0 - 0.3) a += Math.PI * 2;   // unwrap so the scale is continuous
    let p = (a - A0) / SW; if (p > 1.08) p = p > 1.15 ? 0 : 1;
    set(Math.round(Math.max(0, Math.min(1, p)) * 100)); onInput(v);
  };
  el.addEventListener('pointerdown', (e) => { el.setPointerCapture(e.pointerId); el._drag = true; fromEvent(e); });
  el.addEventListener('pointermove', (e) => { if (el._drag) fromEvent(e); });
  for (const ev of ['pointerup', 'pointercancel']) el.addEventListener(ev, () => { el._drag = false; });
  el.addEventListener('wheel', (e) => { e.preventDefault(); set(Math.max(0, Math.min(100, v + (e.deltaY < 0 ? 5 : -5)))); onInput(v); }, { passive: false });
  el.addEventListener('keydown', (e) => { const d = { ArrowUp: 5, ArrowRight: 5, ArrowDown: -5, ArrowLeft: -5 }[e.key]; if (d) { e.preventDefault(); set(Math.max(0, Math.min(100, v + d))); onInput(v); } });
  function set(nv) { v = nv; draw(); }
  el.set = set;
  el.style2 = (c, o, caption) => { col = c; on = o; cap.textContent = caption || 'Brightness'; el.classList.toggle('off', !o); draw(); };
  el.draw = draw;
  return el;
}

export default class LightingApp extends App {
  onCreate(intent) {
    useCss('lighting');
    this.L = OS.services.lighting;
    this.tab = 'exterior';
    this.zone = 'head';
    this.lastZone = { exterior: 'head', interior: 'ambient' };

    this.tabSeg = segmented([{ value: 'exterior', label: 'Exterior', icon: 'car' }, { value: 'interior', label: 'Interior', icon: 'bulb' }], this.tab, (v) => this.setTab(v), 'lt-tabs');
    this.bar = appBar({ title: 'Lighting', subtitle: 'Exterior and interior lights', onBack: () => OS.wm.back() });
    this.bar.showBack(true);
    this.bar.querySelector('.appbar-actions')?.append(this.tabSeg, button('Reset', { variant: 'text', icon: 'refresh', onClick: () => this._reset() }));

    // --- preview (left) ---
    this.backCv = h('canvas', { class: 'lt-back' });
    this.carCv = h('canvas', { class: 'lt-car' });
    this.fxCv = h('canvas', { class: 'lt-fx' });
    this.view = new CarView(this.carCv, { mode: 'solid', view: 'three', maxDpr: 1.25, interactive: true, transparent: true, ground: false });
    this.view.setTheme({ bg: '#030405' });
    Object.assign(this.view.camT, CAMS.front); Object.assign(this.view.cam, CAMS.front);
    this.fx = new ExteriorFX(this.fxCv, this.view, this.L, this.backCv);
    this.ifx = new InteriorFX(this.fxCv, this.view, this.L);
    this.camWrap = h('div', { class: 'lt-camwrap' });
    this.status = h('div', { class: 'lt-status' });
    this.scenesEl = h('div', { class: 'lt-scenes' });
    this.stage = h('div', { class: 'lt-stage ext' }, this.backCv, this.carCv, this.fxCv,
      h('div', { class: 'lt-top' }, this.status, this.camWrap), this.scenesEl);

    // --- panel (right) ---
    this.rail = h('div', { class: 'lt-rail' });
    this.knob = knob((v) => this._level(v));
    this.zName = h('div', { class: 'lt-zname' }); this.zDesc = h('div', { class: 'lt-zdesc' }); this.zState = h('div', { class: 'lt-zstate' });
    this.power = h('button', { class: 'lt-power', title: 'On / off', onClick: () => { this.L.toggle(this.zone); OS.audio?.uiSound?.('toggle'); } }, icon('power', 40));
    this.editor = h('div', { class: 'lt-editor' });
    this.sched = h('div', { class: 'lt-sched' });
    const head = h('div', { class: 'lt-card lt-dialcard' }, this.knob, h('div', { class: 'lt-dinfo' }, this.zName, this.zDesc, h('div', { class: 'lt-drow' }, this.zState, this.power)));
    this.panel = h('div', { class: 'lt-panel' }, head, this.editor, this.sched);
    this.root.append(this.bar, h('div', { class: 'lt-body' }, this.stage, this.rail, this.panel));

    this.listen('lighting:changed', (e) => { this._sync(e); });
    this.listen('vehicle:config', () => this._car(true));
    this.listen('vehicle:paint', () => this._car(true));
    this.ro = new ResizeObserver(() => { this.view.dirty = true; this.knob.draw(); }); this.ro.observe(this.stage);
    this.loop((dt) => {
      if (this.tab === 'exterior') this.fx.render(dt);
      else this.ifx.render(dt, OS.services.vehicle?.telemetry?.speed || 0);
    });
    this._car(true);
    this.setTab(intent?.tab || 'exterior', intent?.zone);
  }
  onResume() { this.view.start(); }
  onPause() { this.view.stop(); }
  onDestroy() { this.ro?.disconnect(); this.view.destroy(); clearTimeout(this._ct); }
  /** Intents: {tab: 'exterior'|'interior', zone, scene} */
  onIntent(it = {}) { if (it.tab || it.zone) this.setTab(it.tab || this.tab, it.zone); if (it.scene) this.L.applyScene(it.scene); }

  // ---------------------------------------------------------------- structure
  setTab(tab, zone) {
    this.tab = tab; this.tabSeg.set(tab);
    this.stage.classList.toggle('ext', tab === 'exterior'); this.stage.classList.toggle('int', tab === 'interior');
    this.camSeg = segmented(CAM_SETS[tab].map(([value, label]) => ({ value, label })), CAM_SETS[tab][0][0], (v) => this._cam(v), 'lt-cams');
    clear(this.camWrap).append(this.camSeg);
    this._cam(CAM_SETS[tab][0][0]);
    this._car(true);
    const list = ZONES[tab];
    this.setZone(zone && list.some((z) => z.id === zone) ? zone : this.lastZone[tab]);
  }
  setZone(id) {
    this.zone = id; this.lastZone[this.tab] = id;
    if (this.tab === 'exterior' && ZONE_CAM[id]) this._cam(ZONE_CAM[id]);
    this._rail(); this._head(); this._editor(); this._scenes(); this._schedule(); this._status();
  }
  _cam(v) { const c = CAMS[v]; const d = c.yaw - this.view.cam.yaw; Object.assign(this.view.camT, c); if (Math.abs(d) > Math.PI) this.view.cam.yaw += Math.sign(d) * Math.PI * 2; this.camSeg?.set(v); this.view.idleUntil = performance.now() + 4000; }
  _sync(e = {}) {
    if (e.scene || e.reset || (this.tab === 'exterior' ? ['head', 'tail'] : ['ambient', 'display', 'dome']).includes(e.zone)) this._car();
    this._rail(); this._head(); this._scenes(); this._status();
    const P = e.patch || {};
    if (e.zone !== this.zone || e.scene || e.reset || e.zone === 'turn' || 'color' in P || 'zones' in P || 'effect' in P) this._editor();
    this._schedule();
  }
  /** Rebuild the vehicle mesh when the headlight state changes, so the lamp lenses' own emissive follows. */
  _car(now) {
    clearTimeout(this._ct);
    const go = () => {
      const V = OS.services.vehicle, H = this.L.get('head'), T = this.L.get('tail');
      const paint = { ...V.paint, lights: { head: H.on ? 0.4 + 0.9 * H.level / 100 : 0.08, headColor: this.L.headColor(), tail: T.on ? 0.4 + 0.8 * T.level / 100 : 0.1 } };
      if (this.tab === 'interior') paint.cabin = { ambient: { ...this.L.get('ambient'), color: this.L.ambientColor() }, display: this.L.get('display') };
      this.view.setCar(V.geo(), paint);
      // the dome light lifts the exposure of the whole cabin
      const D = this.L.get('dome');
      this.carCv.style.filter = this.tab === 'interior' ? `brightness(${(0.42 + (D.on ? 0.35 * D.level / 100 : 0) + (D.readL || D.readR ? 0.06 : 0)).toFixed(2)}) saturate(.85)` : '';
    };
    if (now) go(); else this._ct = setTimeout(go, 140);
  }

  // ---------------------------------------------------------------- view pieces
  _color(id) {
    const L = this.L;
    switch (id) {
      case 'head': return L.headColor();
      case 'drl': return '#e9f1ff';
      case 'tail': return RED;
      case 'turn': return AMBER;
      case 'fog': return '#fff1c9';
      case 'under': return L.get('under').effect === 'drive' ? L.ambientColor() : L.get('under').color;
      case 'puddle': return '#ffffff';
      case 'ambient': return L.ambientColor();
      case 'dome': return kelvin(L.get('dome').temp);
      case 'display': return '#7fb0ff';
    }
    return '#3e91ff';
  }
  _summary(id) {
    const z = this.L.get(id), on = this.L.isOn(id);
    if (id === 'turn') return z.demo ? `Testing · ${z.demo}` : (z.sequential ? 'Sequential' : 'Classic');
    if (!on) return 'Off';
    switch (id) {
      case 'head': return `${z.mode === 'auto' ? 'Auto' : z.mode === 'high' ? 'High beam' : 'Low beam'} · ${z.temp} K`;
      case 'drl': return { solid: 'Solid', sweep: 'Sweep', pulse: 'Pulse' }[z.pattern];
      case 'tail': return `${z.level}% · brake ${z.brake}%`;
      case 'fog': return z.rear ? 'Front + rear' : 'Front';
      case 'under': case 'ambient': return `${z.effect[0].toUpperCase() + z.effect.slice(1)} · ${z.level}%`;
      case 'puddle': return z.logo ? 'Logo · welcome' : 'Welcome';
      case 'dome': return `${z.level}% · ${z.temp} K`;
      case 'display': return `${z.level}%${z.night ? ' · night dim' : ''}`;
    }
    return `${z.level}%`;
  }
  _rail() {
    clear(this.rail);
    this.rail.classList.toggle('few', this.tab === 'interior');
    for (const z of ZONES[this.tab]) {
      const on = this.L.isOn(z.id), col = this._color(z.id);
      this.rail.append(h('button', { class: `lt-z ${z.id === this.zone ? 'sel' : ''} ${on ? 'on' : ''}`, dataset: { z: z.id }, style: { '--zc': col }, onClick: () => this.setZone(z.id) },
        h('span', { class: 'lt-zi' }, icon(z.icon, 26)), h('span', { class: 'lt-zt' }, h('b', null, z.name), h('small', null, this._summary(z.id)))));
    }
  }
  _head() {
    const z = [...ZONES.exterior, ...ZONES.interior].find((x) => x.id === this.zone), st = this.L.get(this.zone), on = this.L.isOn(this.zone);
    const col = this._color(this.zone);
    this.zName.textContent = z.name; this.zDesc.textContent = z.desc;
    this.zState.textContent = on ? (this.zone === 'turn' ? 'Testing' : 'On') : 'Off';
    this.zState.classList.toggle('on', on);
    this.power.classList.toggle('on', on); this.power.style.setProperty('--zc', col);
    if (!this.knob._drag) this.knob.set(st.level);
    this.knob.style2(col, on || this.zone === 'turn', this.zone === 'tail' ? 'Intensity' : 'Brightness');
  }
  _level(v) { this.L.set(this.zone, { level: v }); }
  _status() {
    const sc = SCENES.find((s) => s.id === this.L.scene);
    const lit = ZONES[this.tab].filter((z) => this.L.isOn(z.id)).length;
    clear(this.status).append(h('span', { class: 'lt-dot' }), h('b', null, this.tab === 'exterior' ? 'Night preview' : 'Cabin preview'), h('span', null, `${lit} of ${ZONES[this.tab].length} on${sc ? ' · ' + sc.name : ''}`));
  }
  _scenes() {
    clear(this.scenesEl);
    for (const s of SCENES) this.scenesEl.append(h('button', { class: `lt-scene ${this.L.scene === s.id ? 'on' : ''}`, dataset: { s: s.id }, onClick: () => { this.L.applyScene(s.id); this.toast(`${s.name} scene`); } }, h('span', { class: 'lt-sb' }, icon(s.icon, 30)), h('small', null, s.name)));
    if (this.tab === 'exterior') this.scenesEl.append(h('button', { class: 'lt-scene play', onClick: () => this._welcome() }, h('span', { class: 'lt-sb' }, icon('play', 30)), h('small', null, 'Welcome')));
  }
  _welcome() { this._cam('front'); this.fx.playWelcome(); }
  _reset() {
    OS.ui.dialog({ title: 'Reset lighting?', message: 'Every light goes back to the factory setting.', actions: [{ label: 'Cancel', value: false }, { label: 'Reset', value: true, variant: 'filled' }] })
      .then((ok) => { if (ok) { this.L.reset(); this.toast('Lighting reset'); } });
  }

  // ---------------------------------------------------------------- editors
  _row(label, ctrl, hint) { return h('div', { class: 'lt-row' }, h('div', { class: 'lt-rl' }, h('span', null, label), hint ? h('small', null, hint) : null), ctrl); }
  _seg(zone, key, opts) { const st = this.L.get(zone); return segmented(opts, st[key], (v) => this.L.set(zone, { [key]: v }), 'lt-seg'); }
  _tog(zone, key) { return toggle(!!this.L.get(zone)[key], (v) => this.L.set(zone, { [key]: v })); }
  _slider(zone, key, o) { return slider({ ...o, label: '', value: this.L.get(zone)[key], cls: 'lt-sl', onInput: (v) => this.L.set(zone, { [key]: v }, true), onChange: (v) => this.L.set(zone, { [key]: v }) }); }
  _swatches(zone) {
    const st = this.L.get(zone);
    const wrap = h('div', { class: 'lt-sw' });
    for (const c of AMBIENT_COLORS) wrap.append(h('button', { class: `lt-swb ${st.color === c ? 'on' : ''}`, style: { '--c': c }, title: c, onClick: () => this.L.set(zone, { color: c, effect: st.effect === 'drive' ? 'static' : st.effect }) }));
    const pick = h('input', { type: 'color', value: st.color, onInput: (e) => this.L.set(zone, { color: e.target.value }, true), onChange: (e) => this.L.set(zone, { color: e.target.value }) });
    wrap.append(h('label', { class: `lt-swb custom ${AMBIENT_COLORS.includes(st.color) ? '' : 'on'}`, title: 'Custom colour', style: { '--c': st.color } }, icon('plus', 20), pick));
    return wrap;
  }
  _editor() {
    const ed = clear(this.editor), z = this.zone, L = this.L, st = L.get(z);
    const card = h('div', { class: 'lt-card lt-ctl' });
    const add = (...r) => card.append(...r.filter(Boolean));
    switch (z) {
      case 'head':
        add(this._row('Beam', this._seg('head', 'mode', [{ value: 'auto', label: 'Auto' }, { value: 'low', label: 'Low' }, { value: 'high', label: 'High' }])),
          this._row('Colour temperature', this._slider('head', 'temp', { min: 4000, max: 6500, step: 100, unit: ' K' })),
          this._row('Beam levelling', this._slider('head', 'aim', { min: -3, max: 3, step: 1, fmt: (v) => (v > 0 ? '+' : '') + v })),
          this._row('Auto high beam', this._tog('head', 'autoHigh'), 'Dips for oncoming traffic'),
          this._row('Cornering light', this._tog('head', 'cornering'), 'Lights the inside of turns'));
        break;
      case 'drl':
        add(this._row('Signature', this._seg('drl', 'pattern', [{ value: 'solid', label: 'Solid' }, { value: 'sweep', label: 'Sweep' }, { value: 'pulse', label: 'Pulse' }])),
          h('div', { class: 'lt-note' }, icon('info', 20), 'Daytime lights dim automatically while the headlights or indicators are on.'));
        break;
      case 'tail': {
        const test = button('Hold to test brake lights', { variant: 'tonal', icon: 'target', cls: 'lt-wide' });
        const on = (v) => () => { this.fx.brakeTest = v; if (v) this._cam('rear'); };
        test.addEventListener('pointerdown', on(true)); for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) test.addEventListener(ev, on(false));
        add(this._row('Signature', this._seg('tail', 'pattern', [{ value: 'solid', label: 'Solid' }, { value: 'sweep', label: 'Sweep' }, { value: 'pulse', label: 'Pulse' }])),
          this._row('Brake boost', this._slider('tail', 'brake', { min: 40, max: 100, step: 5, unit: '%' })), test);
        break;
      }
      case 'turn': {
        const d = st.demo, b = (k, label, ic) => button(label, { variant: d === k ? 'filled' : 'tonal', icon: ic, cls: `lt-tb ${d === k ? 'on' : ''}`, onClick: () => L.demo(d === k ? null : k) });
        add(this._row('Sequential', this._tog('turn', 'sequential'), 'LEDs fill outward'),
          h('div', { class: 'lt-trio' }, b('left', 'Left', 'turnLeft'), b('hazard', 'Hazards', 'info'), b('right', 'Right', 'turnRight')),
          h('div', { class: 'lt-note' }, icon('info', 20), 'A test runs for 8 seconds on the preview.'));
        break;
      }
      case 'fog':
        add(this._row('Rear fog light', this._tog('fog', 'rear'), 'Only in poor visibility'));
        break;
      case 'under':
        add(this._row('Colour', null), this._swatches('under'),
          this._row('Effect', this._seg('under', 'effect', [{ value: 'solid', label: 'Solid' }, { value: 'breathe', label: 'Breathe' }, { value: 'chase', label: 'Chase' }, { value: 'drive', label: 'Drive mode' }])),
          h('div', { class: 'lt-note' }, icon('info', 20), 'Underglow switches off above 10 km/h on public roads.'));
        break;
      case 'puddle':
        add(this._row('Logo projection', this._tog('puddle', 'logo')),
          this._row('Welcome sequence', this._seg('puddle', 'welcome', [{ value: 'off', label: 'Off' }, { value: 'sweep', label: 'Sweep' }, { value: 'full', label: 'Full show' }])),
          this._row('Follow-me-home', this._slider('puddle', 'follow', { min: 0, max: 120, step: 10, unit: ' s' })),
          button('Play welcome', { variant: 'tonal', icon: 'play', cls: 'lt-wide', onClick: () => this._welcome() }));
        break;
      case 'ambient': {
        const zones = h('div', { class: 'lt-azones' }, ...AMBIENT_ZONES.map(([k, n]) => h('button', { class: `lt-az ${st.zones[k] ? 'on' : ''}`, onClick: () => L.set('ambient', { zones: { [k]: !st.zones[k] } }) }, h('i'), n)));
        add(this._row('Colour', null), this._swatches('ambient'),
          this._row('Effect', this._seg('ambient', 'effect', [{ value: 'static', label: 'Static' }, { value: 'breathe', label: 'Breathe' }, { value: 'wave', label: 'Wave' }, { value: 'speed', label: 'Speed' }, { value: 'drive', label: 'Drive mode' }])),
          this._row('Zones', null), zones);
        break;
      }
      case 'dome':
        add(this._row('Colour temperature', this._slider('dome', 'temp', { min: 2700, max: 6500, step: 100, unit: ' K' })),
          this._row('Reading light · left', this._tog('dome', 'readL')),
          this._row('Reading light · right', this._tog('dome', 'readR')),
          this._row('On when a door opens', this._tog('dome', 'autoDoor')));
        break;
      case 'display':
        add(this._row('Night dimming', this._tog('display', 'night'), 'Dims cluster and centre screen after sunset'));
        break;
    }
    ed.append(card);
  }
  _schedule() {
    const S = this.L.get('schedule'), el = clear(this.sched);
    const pill = (key, label) => h('div', { class: 'lt-pill' },
      h('button', { class: 'lt-pm', title: 'Earlier', onClick: () => this.L.set('schedule', { [key]: toHHMM(toMin(S[key]) - 30) }) }, icon('minus', 20)),
      h('div', { class: 'lt-pv' }, h('small', null, label), h('b', null, S[key])),
      h('button', { class: 'lt-pm', title: 'Later', onClick: () => this.L.set('schedule', { [key]: toHHMM(toMin(S[key]) + 30) }) }, icon('plus', 20)));
    el.className = `lt-card lt-sched ${S.on ? '' : 'off'}`;
    el.append(h('div', { class: 'lt-sh' }, icon('clock', 24), h('div', null, h('b', null, 'Automatic lighting'), h('small', null, 'Headlights and ambient light come on between these times')), toggle(S.on, (v) => this.L.set('schedule', { on: v }))),
      h('div', { class: 'lt-pills' }, pill('from', 'From'), h('span', { class: 'lt-arrow' }, icon('forward', 22)), pill('to', 'To')));
  }
}
