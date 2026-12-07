// Tune (vehicle setup bench, formerly "Configurator"): stage a setup draft against the live car — suspension, drivetrain, gearbox, tyres, brakes, aero, engine.
// 3D / x-ray viewer highlights the system being tuned; tapping a part jumps to its section. Changes apply atomically.
import { OS } from '../os/system.js';
import { App, appBar, useCss } from '../os/app.js';
import { h, icon, clear, button, iconButton, toggle, segmented, chips, slider, row } from '../os/ui.js';
import { CarView } from '../gfx/carView.js';
import { PART } from '../gfx/carMesh.js';
import { buildVehicle } from '../gfx/integratorMesh.js';
import { SYSTEM_COLORS } from '../gfx/xrayPalette.js';
import { projectVehicle, renderLayer } from '../gfx/vehicleSnapshot.js';
import { computeStats, carGeo, makeRatios, deepMerge, PRESETS } from '../services/vehicle.js';

const clone = (o) => JSON.parse(JSON.stringify(o));
const SYS_COLOR = { ...Object.fromEntries(SYSTEM_COLORS.map((x) => [x.id, x.color])), aero: '#ff7eb6' };
const TABS = [
  { id: 'suspension', label: 'Suspension', icon: 'spring', sys: 'suspension', view: 'side', xray: true },
  { id: 'drivetrain', label: 'Drivetrain', icon: 'drivetrain', sys: 'drivetrain', view: 'top', xray: true },
  { id: 'gearbox', label: 'Gearbox', icon: 'gear', sys: 'gearbox', view: 'three', xray: true },
  { id: 'tires', label: 'Tyres', icon: 'tire', sys: 'tires', view: 'side', xray: true },
  { id: 'brakes', label: 'Brakes', icon: 'target', sys: 'brakes', view: 'three', xray: true },
  { id: 'aero', label: 'Aero', icon: 'wing', sys: 'aero', view: 'rear', xray: false },
  { id: 'engine', label: 'Engine', icon: 'engine', sys: 'engine', view: 'three', xray: true },
];
const PART_TAB = {
  [PART.SUSPENSION]: 'suspension', [PART.DRIVESHAFT]: 'drivetrain', [PART.DIFF]: 'drivetrain', [PART.AXLE]: 'drivetrain',
  [PART.GEARBOX]: 'gearbox', [PART.TIRE]: 'tires', [PART.RIM]: 'tires', [PART.DISC]: 'brakes', [PART.CALIPER]: 'brakes',
  [PART.WING]: 'aero', [PART.ACCENT]: 'aero', [PART.ENGINE]: 'engine', [PART.EXHAUST]: 'engine', [PART.COOLING]: 'engine',
};
// Each stat has its own colour + icon; scores (0–100) get a ring gauge, measurements a tick meter.
const STATS = [
  { k: 'powerHp', label: 'Power', unit: 'hp', fmt: (v) => Math.round(v), max: 900, color: '#ff5c63', icon: 'bolt' },
  { k: 'accel', label: '0–100', unit: 's', fmt: (v) => v.toFixed(2), lower: true, max: 6, min: 2, color: '#ffc93d', icon: 'timer' },
  { k: 'topSpeed', label: 'Top speed', unit: () => OS.settings.speedUnit(), fmt: (v) => OS.settings.speed(v, false), max: 380, color: '#3e91ff', icon: 'gauge' },
  { k: 'braking', label: '100–0', unit: 'm', fmt: (v) => v.toFixed(1), lower: true, max: 50, min: 25, color: '#3fd8ff', icon: 'target' },
  { k: 'handling', label: 'Handling', fmt: (v) => Math.round(v), max: 100, color: '#3ee08a', icon: 'route', ring: true },
  { k: 'stability', label: 'Stability', fmt: (v) => Math.round(v), max: 100, color: '#b58cff', icon: 'shield', ring: true },
  { k: 'comfort', label: 'Comfort', fmt: (v) => Math.round(v), max: 100, color: '#2fd0c4', icon: 'spring', ring: true },
  { k: 'weight', label: 'Weight', unit: 'kg', fmt: (v) => Math.round(v), lower: true, max: 1600, min: 1300, color: '#ff7eb6', icon: 'storage' },
];
const TICKS = 14;
/** Ring gauge (SVG): faint track, current value, and the draft's difference in green / red. */
function ring(pa, pd, color, sig, better) {
  const R = 19, C = 2 * Math.PI * R, arc = (p, col, w, op = 1) => `<circle cx="24" cy="24" r="${R}" fill="none" stroke="${col}" stroke-width="${w}" stroke-linecap="round" stroke-dasharray="${(C * Math.max(0.001, p)).toFixed(2)} ${C.toFixed(2)}" opacity="${op}" transform="rotate(-90 24 24)"/>`;
  const lo = Math.min(pa, pd), hi = Math.max(pa, pd);
  return `<svg viewBox="0 0 48 48" width="48" height="48"><circle cx="24" cy="24" r="${R}" fill="none" stroke="rgba(255,255,255,.08)" stroke-width="5"/>` +
    (sig ? arc(hi, better ? '#3ddc84' : '#ff3b4e', 5) + arc(lo, color, 5) : arc(pa, color, 5)) + `</svg>`;
}
const COMPOUNDS = [
  { value: 'street', label: 'Street', grip: 2, wear: 5, desc: 'Long life, forgiving, works cold' },
  { value: 'sport', label: 'Sport', grip: 3, wear: 4, desc: 'Balanced road/track tyre' },
  { value: 'semi', label: 'Semi-slick', grip: 4, wear: 3, desc: 'Needs heat, big lateral grip' },
  { value: 'slick', label: 'Slick', grip: 5, wear: 1, desc: 'Maximum grip, dry only' },
  { value: 'offroad', label: 'All-terrain', grip: 2, wear: 4, desc: 'Gravel, sand and dirt' },
];

export default class ConfiguratorApp extends App {
  onCreate(intent) {
    useCss('configurator');
    this.V = OS.services.vehicle;
    this.draft = clone(this.V.config);
    this.tab = 'suspension';
    this.previewName = null;

    this.bar = appBar({ title: 'Tune', subtitle: this.draft.name, onBack: () => OS.wm.back(), actions: [
      button('Setups', { variant: 'tonal', icon: 'layers', onClick: () => this._setups() }),
      iconButton('save', () => this._savePreset(), { title: 'Save setup' }),
      iconButton('more', (e) => this._more(e.currentTarget), { title: 'More' }),
    ] });
    this.bar.showBack(true);

    // viewer
    this.canvas = h('canvas', { class: 'cf-canvas' });
    this.view = new CarView(this.canvas, { mode: 'xray', autoRotate: true, view: 'side', maxDpr: 1.5 });
    this.view.on('tap', ({ part }) => { const t = PART_TAB[part]; if (t) { this.setTab(t); OS.audio.uiSound('tap'); } });
    this.modeSeg = segmented([{ value: 'solid', label: 'Solid', icon: 'car' }, { value: 'xray', label: 'X-ray', icon: 'eye' }], 'xray', (m) => { this._mode(m); this.manualMode = true; });
    this.viewSeg = segmented([{ value: 'three', label: '3/4' }, { value: 'side', label: 'Side' }, { value: 'front', label: 'Front' }, { value: 'rear', label: 'Rear' }, { value: 'top', label: 'Top' }], 'side', (v) => this.view.setView(v), 'cf-views');
    this.banner = h('div', { class: 'cf-banner' });
    this.lockBanner = h('div', { class: 'cf-lock' }, icon('lock', 22), 'Setup is locked while you are in a live race');
    this.tagEl = h('div', { class: 'cf-tag' });
    this.statsEl = h('div', { class: 'cf-stats' });
    const viewer = h('div', { class: 'cf-viewer' },
      this.canvas,
      h('div', { class: 'cf-vtop' }, this.modeSeg, this.viewSeg),
      this.tagEl, this.banner, this.lockBanner,
      h('div', { class: 'cf-hint' }, icon('target', 18), 'Drag to orbit · tap a component to tune it'));

    // panel
    this.tabsEl = h('div', { class: 'cf-tabs' });
    this.content = h('div', { class: 'cf-content' });
    this.changesEl = h('div', { class: 'cf-changes' });
    this.revertBtn = button('Revert', { variant: 'text', icon: 'undo', onClick: () => this.revert() });
    this.applyBtn = button('Apply setup', { icon: 'check', onClick: () => this.apply() });
    const foot = h('div', { class: 'cf-foot' }, this.changesEl, this.revertBtn, this.applyBtn);
    const panel = h('div', { class: 'cf-panel' }, this.tabsEl, this.content, foot);

    this.root.append(this.bar, h('div', { class: 'cf-body' }, h('div', { class: 'cf-left' }, viewer, this.statsEl), panel));
    this.ro = new ResizeObserver(() => { this.view.dirty = true; });
    this.ro.observe(this.canvas);

    this.listen('vehicle:config', () => { if (!this.dirtyCount()) { this.draft = clone(this.V.config); this._render(); } this._update(); });
    this.listen('vehicle:paint', () => this._rebuild());
    this.listen('settings', () => { this._theme(); this._update(); });
    this.listen('match:update', () => this._lock());

    this._theme();
    this._rebuild();
    this.setTab(this.tab, true);
    this.onIntent(intent);
  }
  onIntent(intent) {
    if (intent?.preview) { this.draft = deepMerge(clone(this.V.config), clone(intent.preview)); this.draft.name = this.V.config.name; this.previewName = intent.name || 'Shared build'; this._render(); this._changed(); }
    if (intent?.section && TABS.some((t) => t.id === intent.section)) this.setTab(intent.section);
  }
  _mode(m) { this.view.setMode(m); }
  onResume() { this.view.start(); this._lock(); }
  onPause() { this.view.stop(); }
  onDestroy() { this.ro?.disconnect(); this.view.destroy(); }
  onBack() {
    if (!this.dirtyCount() || this._leaving) return false;
    OS.ui.dialog({ title: 'Unsaved setup changes', message: `You have ${this.dirtyCount()} change${this.dirtyCount() > 1 ? 's' : ''} that haven’t been applied to your car.`, actions: [{ label: 'Cancel', value: 'cancel' }, { label: 'Discard', value: 'discard', variant: 'text' }, { label: 'Apply', value: 'apply', variant: 'filled' }] }).then((v) => {
      if (v === 'cancel' || v == null) return;
      if (v === 'apply' && !this.apply()) return;
      this._leaving = true; OS.wm.back();
    });
    return true;
  }
  _theme() { const s = OS.settings; this.view.setTheme({ bg: s.get('theme') === 'day' ? '#dfe3e8' : '#08090c', xray: s.get('accent2'), accent: s.get('accent'), tire: s.get('accent') }); }
  _locked() { return OS.services.match?.state.phase === 'live'; }
  _lock() { const l = this._locked(); this.root.classList.toggle('cf-locked', l); this.applyBtn.disabled = l || !this.dirtyCount(); }

  // ---- draft bookkeeping ----
  _diffs(a = this.V.config, b = this.draft, path = '') {
    const out = [];
    for (const k of Object.keys(b)) {
      if (k === 'name') continue;
      const p = path ? `${path}.${k}` : k;
      if (Array.isArray(b[k])) { if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) out.push(p); }
      else if (b[k] && typeof b[k] === 'object') out.push(...this._diffs(a[k] || {}, b[k], p));
      else if (a[k] !== b[k]) out.push(p);
    }
    return out;
  }
  dirtyCount() { return this._diffs().length; }
  set(path, v) {
    const ks = path.split('.'); let o = this.draft;
    while (ks.length > 1) o = o[ks.shift()];
    o[ks[0]] = v;
    if (path.startsWith('suspension.ride')) this._rakeDraw?.();
    this._changed();
  }
  _changed() { this._update(); clearTimeout(this._rb); this._rb = setTimeout(() => this._rebuild(), 60); }
  _rebuild() { this.view.setCar(carGeo(this.draft), this.V.paint); }
  apply() {
    if (this._locked()) { OS.ui.toast('Setup is locked during a live race'); return false; }
    const n = this.dirtyCount();
    this.V.setConfig(clone(this.draft));
    this.previewName = null;
    OS.ui.toast(n ? `Setup applied · ${n} change${n > 1 ? 's' : ''}` : 'Setup applied');
    OS.audio.uiSound('unlock');
    this._update();
    return true;
  }
  revert() { this.draft = clone(this.V.config); this.previewName = null; this._render(); this._changed(); OS.ui.toast('Reverted to current setup'); }

  // ---- header actions ----
  _setups() {
    const list = h('div', { class: 'cf-setups' });
    let close;
    const load = (cfg, name) => { this.draft = deepMerge(this.draft, clone(cfg)); this.draft.name = this.V.config.name; this.previewName = name; this._render(); this._changed(); close?.(); OS.ui.toast(`Loaded “${name}” — review and apply`); };
    const render = () => {
      clear(list).append(
        h('div', { class: 'cf-setups-k' }, 'Base setups'),
        h('div', { class: 'cf-setups-grid' }, ...PRESETS.map((p) => {
          const st = computeStats(deepMerge(this.V.config, p.patch));
          return h('button', { class: 'cf-preset', onClick: () => load(p.patch, p.name) }, icon({ Street: 'car', Track: 'flag', Drift: 'fire', Rally: 'compass' }[p.name] || 'car', 34), h('b', null, p.name), h('span', null, `${Math.round(st.powerHp)} hp · ${st.accel.toFixed(1)} s`), h('span', null, `Handling ${Math.round(st.handling)} · Comfort ${Math.round(st.comfort)}`));
        })),
        h('div', { class: 'cf-setups-k' }, `My setups · ${this.V.presets.length}`),
        ...(this.V.presets.length ? this.V.presets.map((p) => row({ icon: 'save', title: p.name, subtitle: `${p.config.drivetrain.layout} · ${p.config.gearbox.type} · ${p.config.tires.compound} · saved ${new Date(p.ts).toLocaleDateString()}`, onClick: () => load(p.config, p.name), trailing: iconButton('trash', async (e) => { e.stopPropagation(); if (await OS.ui.confirm(`Delete “${p.name}”?`, 'This saved setup will be removed.', 'Delete', true)) { this.V.deletePreset(p.name); render(); } }) })) : [h('div', { class: 'dim cf-setups-empty' }, 'Save your tuned setups to switch between them quickly.')]));
    };
    render();
    close = OS.ui.sheet('Setups', list);
  }
  async _savePreset() {
    const name = await OS.ui.prompt('Save setup as', this.previewName || `${this.draft.drivetrain.layout} ${this.draft.tires.compound} setup`);
    if (!name) return;
    this.V.savePreset(name.trim().slice(0, 32), this.draft);
    OS.ui.toast(`Saved “${name}”`);
  }
  _more(anchor) {
    OS.ui.menu(anchor, [
      { label: 'Rename car', icon: 'edit', onClick: async () => { const n = await OS.ui.prompt('Car name', this.V.config.name); if (n) { this.draft.name = n.slice(0, 28); this.V.setConfig({ ...clone(this.V.config), name: this.draft.name }); this.bar.setTitle('Configurator', this.draft.name); } } },
      { label: 'Open Paint…', icon: 'palette', onClick: () => OS.launch('paint') },
      '-',
      { label: 'Reset to factory', icon: 'refresh', danger: true, onClick: async () => { if (await OS.ui.confirm('Reset to factory setup?', 'All sliders return to their defaults. Apply afterwards to keep it.', 'Reset', true)) { const { DEFAULT_CONFIG } = await import('../services/vehicle.js'); this.draft = { ...clone(DEFAULT_CONFIG), name: this.draft.name }; this.previewName = 'Factory'; this._render(); this._changed(); } } },
    ], { alignRight: true });
  }

  // ---- tabs ----
  setTab(id, initial) {
    this.tab = id;
    const t = TABS.find((x) => x.id === id);
    this.view.setHighlight(t.sys);
    if (!this.manualMode) { this._mode(t.xray ? 'xray' : 'solid'); this.modeSeg.set(t.xray ? 'xray' : 'solid'); }
    if (!initial) { this.view.setView(t.view); this.viewSeg.set(t.view); }
    this.tagEl.innerHTML = ''; this.tagEl.append(icon(t.icon, 22), h('span', null, t.label));
    // the selected system's x-ray colour tints the whole bench (tabs, sliders, cards, tag)
    const col = SYS_COLOR[t.sys] || '#3e91ff';
    this.view.setTheme({ accent: col }); this.root.style.setProperty('--sys', col); this.root.style.setProperty('--sys-rgb', [1, 3, 5].map((i) => parseInt(col.slice(i, i + 2), 16)).join(','));
    this._render();
  }
  _render() {
    clear(this.tabsEl).append(...TABS.map((t) => {
      const n = this._diffs().filter((p) => p.startsWith(t.id === 'brakes' ? 'brakes' : t.id)).length;
      return h('button', { class: `cf-tab ${this.tab === t.id ? 'on' : ''}`, onClick: () => this.setTab(t.id) }, icon(t.icon, 26), h('span', null, t.label), n ? h('i', { class: 'cf-tab-n' }, n) : null);
    }));
    const sc = this.content.scrollTop;
    clear(this.content).append(...this['_' + this.tab]());
    this.content.scrollTop = sc;
    this._update();
  }
  _update() {
    const n = this.dirtyCount();
    this.changesEl.textContent = n ? `${n} unapplied change${n > 1 ? 's' : ''}` : 'Setup matches your car';
    this.changesEl.classList.toggle('dirty', !!n);
    this.revertBtn.disabled = !n; this.applyBtn.disabled = !n || this._locked();
    this.banner.classList.toggle('show', !!this.previewName && !!n);
    this.banner.textContent = this.previewName ? `Previewing “${this.previewName}”` : '';
    this.tabsEl.querySelectorAll('.cf-tab').forEach((el, i) => {
      const t = TABS[i], c = this._diffs().filter((p) => p.startsWith(t.id)).length;
      let b = el.querySelector('.cf-tab-n'); if (c && !b) { b = h('i', { class: 'cf-tab-n' }); el.append(b); } if (b) { if (c) b.textContent = c; else b.remove(); }
    });
    // stats
    const a = computeStats(this.V.config), d = computeStats(this.draft);
    clear(this.statsEl).append(...STATS.map((s) => {
      const va = a[s.k], vd = d[s.k], diff = vd - va, better = s.lower ? diff < 0 : diff > 0;
      const min = s.min || 0, pa = Math.max(0, Math.min(1, (va - min) / (s.max - min))), pd = Math.max(0, Math.min(1, (vd - min) / (s.max - min)));
      const sig = Math.abs(diff) > (s.k === 'accel' ? 0.005 : 0.05);
      const unit = typeof s.unit === 'function' ? s.unit() : s.unit || '';
      const fa = s.lower ? 1 - pa : pa, fd = s.lower ? 1 - pd : pd;     // fill = "how good"
      let viz;
      if (s.ring) { viz = h('span', { class: 'cf-ring', html: ring(fa, fd, s.color, sig, better) }); if (sig) viz.append(h('em', { class: better ? 'up' : 'down' }, `${diff > 0 ? '+' : '−'}${s.fmt(Math.abs(diff))}`)); }
      else {
        const na = Math.round(fa * TICKS), nd = Math.round(fd * TICKS);
        viz = h('div', { class: 'cf-ticks' }, ...Array.from({ length: TICKS }, (_, i) => {
          const inA = i < na, inD = i < nd;
          const cls = sig && inA !== inD ? (better ? 'up' : 'down') : inA ? 'on' : '';
          return h('i', { class: cls, style: { '--h': (0.45 + 0.55 * (i / (TICKS - 1))).toFixed(2) } });
        }));
      }
      return h('div', { class: `cf-stat ${s.ring ? 'ringed' : ''}`, style: { '--c': s.color } },
        h('div', { class: 'cf-stat-h' }, h('span', { class: 'cf-stat-ic' }, icon(s.icon, 16)), h('span', { class: 'cf-stat-l' }, s.label)),
        h('div', { class: 'cf-stat-m' }, h('div', { class: 'cf-stat-v' }, h('b', null, s.fmt(vd)), unit ? h('small', null, unit) : null,
          sig && !s.ring ? h('em', { class: better ? 'up' : 'down' }, `${diff > 0 ? '+' : '−'}${s.fmt(Math.abs(diff))}`) : null), s.ring ? viz : null),
        s.ring ? null : viz);
    }));
  }

  // ---- controls helpers ----
  _sl(path, label, min, max, step, fmt, hint) {
    const ks = path.split('.'); let v = this.draft; for (const k of ks) v = v[k];
    let cur = this.V.config; for (const k of ks) cur = cur?.[k];
    const el = slider({ label, min, max, step, value: v, fmt, hint, onInput: (x) => { this.set(path, x); el.classList.toggle('changed', x !== cur); } });
    el.classList.toggle('changed', v !== cur);
    return el;
  }
  _pair(title, pathF, pathR, min, max, step, fmt, hint) {
    return h('div', { class: 'cf-pair' }, h('div', { class: 'cf-pair-t' }, title, hint ? h('span', { class: 'dim' }, hint) : null), h('div', { class: 'cf-pair-g' }, this._sl(pathF, 'Front', min, max, step, fmt), this._sl(pathR, 'Rear', min, max, step, fmt)));
  }
  _card(title, ...kids) { return h('div', { class: 'card cf-card' }, title ? h('div', { class: 'card-title' }, title) : null, ...kids); }
  _line(label, ctrl, sub) { return h('div', { class: 'cf-line' }, h('div', null, h('div', { class: 'cf-line-t' }, label), sub ? h('div', { class: 'cf-line-s' }, sub) : null), ctrl); }

  // ---- sections ----
  _suspension() {
    const s = this.draft.suspension, mm = (v) => `${v > 0 ? '+' : ''}${v} mm`, deg = (v) => `${v.toFixed(1)}°`;
    const rakeMm = s.rideRear - s.rideFront;
    return [
      this._card('Ride height', this._rakeView(s), h('div', { class: 'cf-note' }, `Rake ${rakeMm > 0 ? '+' : ''}${rakeMm} mm · ${s.rideFront < -10 ? 'Very low — avoid kerbs' : s.rideFront > 35 ? 'Raised — rough terrain ready' : 'Track-friendly'}`),
        h('div', { class: 'cf-pair-g' }, this._sl('suspension.rideFront', 'Front', -40, 60, 1, mm), this._sl('suspension.rideRear', 'Rear', -40, 60, 1, mm))),
      this._card('Springs & dampers',
        this._pair('Spring rate', 'suspension.springFront', 'suspension.springRear', 60, 240, 5, (v) => `${v} N/mm`),
        h('div', { class: 'cf-pair-g' }, this._sl('suspension.bump', 'Bump', 1, 10, 1, (v) => `${v}/10`), this._sl('suspension.rebound', 'Rebound', 1, 10, 1, (v) => `${v}/10`))),
      this._card('Anti-roll bars', this._pair('Stiffness', 'suspension.arbFront', 'suspension.arbRear', 1, 10, 1, (v) => `${v}/10`, s.arbFront - s.arbRear > 3 ? 'Understeer bias' : s.arbRear - s.arbFront > 1 ? 'Oversteer bias' : 'Neutral')),
      this._card('Alignment',
        this._pair('Camber', 'suspension.camberFront', 'suspension.camberRear', -5, 0, 0.1, deg),
        this._pair('Toe', 'suspension.toeFront', 'suspension.toeRear', -0.5, 0.5, 0.05, (v) => `${v > 0 ? '+' : ''}${v.toFixed(2)}°`, 'Positive = toe-in')),
    ];
  }
  // Side render of the real vehicle at the set ride heights (exaggerated ×3 so millimetres are visible).
  _rakeView(s) {
    const cv = h('canvas', { class: 'cf-rake-cv' }), lab = h('div', { class: 'cf-rake-lab' });
    const el = h('div', { class: 'cf-rake' }, cv, lab);
    const draw = () => {
      const geo = { ...carGeo(this.draft), rideFront: this.draft.suspension.rideFront * 3, rideRear: this.draft.suspension.rideRear * 3 };
      const mesh = buildVehicle(geo, this.V.paint);
      if (!this._rakeFrame) this._rakeFrame = projectVehicle(buildVehicle({ ...geo, rideFront: 60 * 3, rideRear: 60 * 3 }, this.V.paint), 'side', 600, 150, { pad: 0.04 }).frame;
      const proj = projectVehicle(mesh, 'side', 600, 150, { frame: this._rakeFrame });
      renderLayer(proj, (p) => p !== PART.GROUND, { canvas: cv });
      const d = this.draft.suspension, fmt = (v) => `${v > 0 ? '+' : ''}${v}`;
      const [gx0] = proj.toPx(-3, 0), [gx1] = proj.toPx(3, 0), gy = proj.toPx(0, 0)[1];
      lab.innerHTML = `<i class="cf-rake-ground" style="top:${gy}px;left:${gx0}px;width:${gx1 - gx0}px"></i><span style="left:${proj.toPx(-1.25, 0)[0]}px">R ${fmt(d.rideRear)}</span><span style="left:${proj.toPx(1.29, 0)[0]}px">F ${fmt(d.rideFront)}</span>`;
    };
    this._rakeDraw = () => { cancelAnimationFrame(this._rakeRaf); this._rakeRaf = requestAnimationFrame(draw); };
    this._rakeDraw();
    return el;
  }
  _drivetrain() {
    const d = this.draft.drivetrain;
    const layout = h('div', { class: 'cf-layouts' }, ...['FWD', 'RWD', 'AWD'].map((L) => h('button', { class: `cf-layout ${d.layout === L ? 'on' : ''}`, onClick: () => { this.set('drivetrain.layout', L); if (L !== 'AWD') this.draft.drivetrain.split = L === 'FWD' ? 100 : 0; else if (this.draft.drivetrain.split > 60 || this.draft.drivetrain.split === 0) this.draft.drivetrain.split = 35; this._render(); this._changed(); } },
      h('div', { html: this._layoutSvg(L, d.split) }), h('b', null, L), h('span', null, { FWD: 'Front-wheel drive', RWD: 'Rear-wheel drive', AWD: 'All-wheel drive' }[L]))));
    const out = [this._card('Layout', layout)];
    if (d.layout === 'AWD') out.push(this._card('Torque split', h('div', { class: 'cf-split' }, h('span', null, `Front ${d.split}%`), h('div', { class: 'cf-split-bar' }, h('i', { style: { width: d.split + '%' } })), h('span', null, `Rear ${100 - d.split}%`)),
      this._sl('drivetrain.split', null, 10, 60, 1, (v) => `${v}% front`, 'Lower values feel rear-biased and playful; higher values add stability out of corners.')));
    out.push(this._card('Differential',
      this._line('Type', segmented([{ value: 'open', label: 'Open' }, { value: 'lsd', label: 'LSD' }, { value: 'locked', label: 'Locked' }], d.diff, (v) => { this.set('drivetrain.diff', v); this._render(); })),
      d.diff === 'lsd' ? h('div', null,
        this._sl('drivetrain.preload', 'Preload', 0, 200, 5, (v) => `${v} Nm`),
        this._sl('drivetrain.accelLock', 'Acceleration lock', 0, 100, 1, (v) => `${v}%`, 'Higher = more traction on exit, more push mid-corner.'),
        this._sl('drivetrain.decelLock', 'Deceleration lock', 0, 100, 1, (v) => `${v}%`, 'Higher = more stable on braking.'))
        : h('div', { class: 'cf-note' }, d.diff === 'open' ? 'Open differential lets wheels spin freely — smooth, but loses traction on exit.' : 'Locked (spool) — both wheels turn together. Ideal for drifting, scrubs in tight turns.')));
    return out;
  }
  _layoutSvg(L, split) {
    const fr = L !== 'RWD', rr = L !== 'FWD', on = 'var(--accent)', off = 'var(--surface4)';
    const wheel = (x, y, p) => `<rect x="${x}" y="${y}" width="22" height="40" rx="6" fill="${p ? on : off}"/>`;
    return `<svg viewBox="0 0 120 170"><rect x="30" y="10" width="60" height="150" rx="24" fill="none" stroke="var(--line2)" stroke-width="2"/>
      ${wheel(8, 22, fr)}${wheel(90, 22, fr)}${wheel(8, 108, rr)}${wheel(90, 108, rr)}
      <rect x="44" y="30" width="32" height="22" rx="4" fill="none" stroke="var(--text3)" stroke-width="2"/>
      ${fr ? `<line x1="30" y1="42" x2="90" y2="42" stroke="${on}" stroke-width="3"/>` : ''}${rr ? `<line x1="30" y1="128" x2="90" y2="128" stroke="${on}" stroke-width="3"/><circle cx="60" cy="128" r="7" fill="${on}"/>` : ''}
      ${L !== 'FWD' ? `<line x1="60" y1="52" x2="60" y2="121" stroke="${on}" stroke-width="3" stroke-dasharray="${L === 'AWD' ? '' : ''}"/>` : ''}
      ${L === 'AWD' ? `<circle cx="60" cy="78" r="8" fill="none" stroke="${on}" stroke-width="3"/>` : ''}</svg>`;
  }
  _gearbox() {
    const g = this.draft.gearbox, c = this.draft;
    const types = h('div', { class: 'cf-gbtypes' }, ...[['auto', 'Automatic', 'Dual-clutch, shifts for you', 'A'], ['manual', 'Manual', 'You pick every gear · −12 kg', 'M']].map(([v, l, s, k]) =>
      h('button', { class: `cf-gbtype ${g.type === v ? 'on' : ''}`, onClick: () => { this.set('gearbox.type', v); this._render(); } }, h('div', { class: 'cf-gbk' }, k), h('div', null, h('b', null, l), h('span', null, s)))));
    const gears = segmented([5, 6, 7, 8].map((n) => ({ value: n, label: String(n) })), g.gears, (n) => { this.draft.gearbox.gears = n; this.draft.gearbox.ratios = makeRatios(n, g.ratios[0], g.ratios[g.ratios.length - 1]); this._render(); this._changed(); });
    const out = [this._card('Transmission', types, this._line('Forward gears', gears),
      g.type === 'auto' ? this._line('Shift program', segmented([{ value: 'comfort', label: 'Comfort' }, { value: 'sport', label: 'Sport' }, { value: 'race', label: 'Race' }], g.shiftMode, (v) => this.set('gearbox.shiftMode', v)), 'Race holds gears to the limiter') : this._line('Paddle shifters', toggle(g.paddles, (v) => this.set('gearbox.paddles', v)), 'Shift from the wheel instead of the lever'),
      this._line('Launch control', toggle(g.launch, (v) => this.set('gearbox.launch', v)), 'Holds optimal revs off the line'))];
    // ratio chart
    this.gchart = h('div', { class: 'cf-gchart' });
    const drawChart = () => {
      const maxV = 360, rl = c.engine.revLimit;
      const sp = (r) => (rl / (r * g.finalDrive * 60)) * 2 * Math.PI * 0.345 * 3.6;
      this.gchart.innerHTML = `<svg viewBox="0 0 640 ${g.gears * 34 + 36}">${g.ratios.map((r, i) => { const top = sp(r), lo = i ? sp(g.ratios[i - 1]) * 0.62 : 0; const y = 10 + i * 34; return `<text x="0" y="${y + 19}" fill="var(--text3)" font-size="15">${i + 1}</text><rect x="${30 + lo / maxV * 520}" y="${y + 4}" width="${Math.max(4, (top - lo) / maxV * 520)}" height="20" rx="6" fill="rgba(var(--accent-rgb),${0.35 + i / g.gears * 0.6})"/><text x="${36 + top / maxV * 520}" y="${y + 19}" fill="var(--text2)" font-size="14">${OS.settings.speed(top, false)}</text>`; }).join('')}<line x1="30" x2="550" y1="${g.gears * 34 + 16}" y2="${g.gears * 34 + 16}" stroke="var(--line2)"/><text x="550" y="${g.gears * 34 + 32}" fill="var(--text3)" font-size="13" text-anchor="end">${OS.settings.speedUnit()} at ${rl} rpm</text></svg>`;
    };
    drawChart();
    const fd = this._sl('gearbox.finalDrive', 'Final drive', 2.5, 4.8, 0.01, (v) => v.toFixed(2), 'Shorter (higher) = faster acceleration, lower top speed.');
    fd.input.addEventListener('input', drawChart);
    const ratioCtrls = g.type === 'manual' ? h('div', { class: 'cf-ratios' }, ...g.ratios.map((r, i) => { const s = slider({ label: `Gear ${i + 1}`, min: 0.5, max: 4.2, step: 0.01, value: r, fmt: (v) => v.toFixed(2), onInput: (v) => { const a = [...this.draft.gearbox.ratios]; a[i] = v; this.draft.gearbox.ratios = a; drawChart(); this._changed(); } }); return s; }),
      button('Auto-space ratios', { variant: 'tonal', icon: 'refresh', small: true, onClick: () => { this.draft.gearbox.ratios = makeRatios(g.gears, g.ratios[0], g.ratios[g.ratios.length - 1]); this._render(); this._changed(); } })) : h('div', { class: 'cf-note' }, 'Switch to Manual to tune individual gear ratios.');
    out.push(this._card('Gear ratios', this.gchart, fd, ratioCtrls));
    return out;
  }
  _tires() {
    const t = this.draft.tires, P = (v) => OS.settings.pressure(v);
    const comp = h('div', { class: 'cf-comps' }, ...COMPOUNDS.map((c) => h('button', { class: `cf-comp ${t.compound === c.value ? 'on' : ''} c-${c.value}`, onClick: () => { this.set('tires.compound', c.value); this._render(); } },
      h('div', { class: 'cf-comp-ring' }), h('b', null, c.label), h('span', null, c.desc),
      h('div', { class: 'cf-dots' }, h('em', null, 'Grip'), ...[1, 2, 3, 4, 5].map((i) => h('i', { class: i <= c.grip ? 'on' : '' }))),
      h('div', { class: 'cf-dots' }, h('em', null, 'Life'), ...[1, 2, 3, 4, 5].map((i) => h('i', { class: i <= c.wear ? 'on' : '' }))))));
    return [
      this._card('Compound', comp),
      this._card('Pressure (cold)', this._pair('Pressure', 'tires.pressFront', 'tires.pressRear', 170, 280, 1, P, 'Optimum ≈ ' + OS.settings.pressure(215))),
      this._card('Width', this._pair('Section width', 'tires.widthFront', 'tires.widthRear', 225, 335, 10, (v) => `${v} mm`, 'Wider = grip, but more drag and weight')),
    ];
  }
  _brakes() {
    const b = this.draft.brakes;
    return [
      this._card('Balance', h('div', { class: 'cf-split' }, h('span', null, `Front ${b.bias}%`), h('div', { class: 'cf-split-bar' }, h('i', { style: { width: b.bias + '%' } })), h('span', null, `Rear ${100 - b.bias}%`)),
        this._sl('brakes.bias', null, 50, 70, 0.5, (v) => `${v}% front`, 'Forward bias = stable but locks fronts; rearward = rotation under braking.')),
      this._card('Force', this._sl('brakes.pressure', 'Max pressure', 60, 100, 1, (v) => `${v}%`)),
      this._card('Discs', segmented([{ value: 'steel', label: 'Steel' }, { value: 'carbon', label: 'Carbon-ceramic' }], b.discs, (v) => this.set('brakes.discs', v)), h('div', { class: 'cf-note' }, 'Carbon-ceramic discs fade less and save unsprung weight.')),
      this._card('Assists', this._sl('engine.abs', 'ABS', 0, 10, 1, (v) => (v ? `Level ${v}` : 'Off'))),
    ];
  }
  _aero() {
    const a = this.draft.aero, st = computeStats(this.draft);
    const bal = a.wing ? Math.round((a.front * 0.6) / Math.max(1, a.front * 0.6 + a.rear * 0.9) * 100) : 100;
    return [
      this._card('Rear wing', this._line('Wing fitted', toggle(a.wing, (v) => { this.set('aero.wing', v); this._render(); }), 'Removing it saves 9 kg and drag'), a.wing ? this._sl('aero.rear', 'Wing angle', 0, 100, 1, (v) => `${v}%`) : null),
      this._card('Front', this._sl('aero.front', 'Splitter', 0, 100, 1, (v) => `${v}%`)),
      this._card('Aero balance', h('div', { class: 'cf-split' }, h('span', null, `Front ${bal}%`), h('div', { class: 'cf-split-bar' }, h('i', { style: { width: bal + '%' } })), h('span', null, `Rear ${100 - bal}%`)),
        h('div', { class: 'cf-kv' }, h('div', null, h('span', null, 'Downforce @200'), h('b', null, `${Math.round(st.downforce * 420)} kg`)), h('div', null, h('span', null, 'Drag (CdA)'), h('b', null, (0.6 + st.downforce * 0.22).toFixed(2))))),
    ];
  }
  _engine() {
    const e = this.draft.engine;
    return [
      this._card('Engine map', chips([{ value: 'eco', label: 'Eco' }, { value: 'normal', label: 'Normal' }, { value: 'sport', label: 'Sport' }, { value: 'race', label: 'Race' }], e.map, (v) => this.set('engine.map', v)),
        this._sl('engine.boost', 'Boost pressure', 0.8, 1.6, 0.05, (v) => `${v.toFixed(2)} bar`),
        this._sl('engine.revLimit', 'Rev limiter', 6500, 9000, 100, (v) => `${v} rpm`)),
      this._card('Driver assists',
        this._sl('engine.tc', 'Traction control', 0, 10, 1, (v) => (v ? `Level ${v}` : 'Off')),
        this._line('Stability control', segmented([{ value: 'on', label: 'On' }, { value: 'sport', label: 'Sport' }, { value: 'off', label: 'Off' }], e.esc, (v) => this.set('engine.esc', v)))),
    ];
  }
}
