// Tune (vehicle setup bench, formerly "Configurator"): stage a setup draft against the live car — suspension, drivetrain, gearbox, tyres, brakes, aero, engine.
// 3D / see-through viewer highlights the system being tuned; tapping a part jumps to its section. Changes apply atomically.
import { OS } from '../os/system.js';
import { App, appBar, useCss } from '../os/app.js';
import { h, icon, clear, button, iconButton, toggle, segmented, chips, slider, row } from '../os/ui.js';
import { CarView } from '../gfx/carView.js';
import { PART } from '../gfx/carMesh.js';
import { buildVehicle } from '../gfx/integratorMesh.js';
import { projectVehicle, renderLayer } from '../gfx/vehicleSnapshot.js';
import { computeStats, carGeo, makeRatios, deepMerge, PRESETS } from '../services/vehicle.js';

const clone = (o) => JSON.parse(JSON.stringify(o));
const TABS = [
  { id: 'overview', label: 'Overview', icon: 'gauge', sys: 'overview', view: 'three', ghost: false },
  { id: 'suspension', label: 'Suspension', icon: 'spring', sys: 'suspension', view: 'side', ghost: true },
  { id: 'drivetrain', label: 'Drivetrain', icon: 'drivetrain', sys: 'drivetrain', view: 'top', ghost: true },
  { id: 'gearbox', label: 'Gearbox', icon: 'gear', sys: 'gearbox', view: 'three', ghost: true },
  { id: 'tires', label: 'Tyres', icon: 'tire', sys: 'tires', view: 'side', ghost: true },
  { id: 'brakes', label: 'Brakes', icon: 'target', sys: 'brakes', view: 'three', ghost: true },
  { id: 'aero', label: 'Aero', icon: 'wing', sys: 'aero', view: 'rear', ghost: true },
  { id: 'engine', label: 'Engine', icon: 'engine', sys: 'engine', view: 'three', ghost: true },
];
const PART_TAB = {
  [PART.SUSPENSION]: 'suspension', [PART.DRIVESHAFT]: 'drivetrain', [PART.DIFF]: 'drivetrain', [PART.AXLE]: 'drivetrain',
  [PART.GEARBOX]: 'gearbox', [PART.TIRE]: 'tires', [PART.RIM]: 'tires', [PART.DISC]: 'brakes', [PART.CALIPER]: 'brakes',
  [PART.WING]: 'aero', [PART.ACCENT]: 'aero', [PART.ENGINE]: 'engine', [PART.EXHAUST]: 'engine', [PART.COOLING]: 'engine',
};
// Status cards (power lives in the dyno chart). `c` is the small status-icon colour, the only colour on the card.
const STATS = [
  { k: 'accel', label: '0–100', unit: 's', fmt: (v) => v.toFixed(2), lower: true, icon: 'timer', c: '#ffc93d' },
  { k: 'topSpeed', label: 'Top speed', unit: () => OS.settings.speedUnit(), fmt: (v) => String(OS.settings.speed(v, false)), icon: 'gauge', c: '#3e91ff' },
  { k: 'braking', label: '100–0', unit: 'm', fmt: (v) => v.toFixed(1), lower: true, icon: 'target', c: '#3fd8ff' },
  { k: 'weight', label: 'Weight', unit: 'kg', fmt: (v) => String(Math.round(v)), lower: true, icon: 'car', c: '#ff7eb6' },
  { k: 'handling', label: 'Handling', unit: '/100', fmt: (v) => String(Math.round(v)), icon: 'route', c: '#3ee08a' },
  { k: 'stability', label: 'Stability', unit: '/100', fmt: (v) => String(Math.round(v)), icon: 'shield', c: '#b58cff' },
  { k: 'comfort', label: 'Comfort', unit: '/100', fmt: (v) => String(Math.round(v)), icon: 'spring', c: '#2fd0c4' },
  { k: 'pw', label: 'Power/wt', unit: 'kW/t', fmt: (v) => String(Math.round(v)), icon: 'bolt', c: '#ff5c63' },
];
// Big thin numerals with the decimals greyed out, like the reference dashboard ("78.3 %").
const num = (str, unit) => { const [i, d] = String(str).split('.'); return h('span', { class: 'cf-num' }, h('b', null, i), d != null ? h('i', null, '.' + d) : null, unit ? h('small', null, unit) : null); };
// Dyno trace: a smooth torque model shaped by boost / rev limit, scaled so the power peak equals the computed figure.
function dyno(c, peakHp) {
  const e = c.engine, R = e.revLimit, r0 = 2300 + (e.boost - 1) * 900, rt = 0.62 * R, pts = [];
  for (let r = 1000; r <= R; r += 50) {
    const rise = 1 / (1 + Math.exp(-(r - r0) / 420)), fall = 1 - Math.max(0, (r - rt) / (R - rt)) ** 2 * 0.35;
    const ripple = 1 + 0.006 * Math.sin(r * 0.013) + 0.004 * Math.sin(r * 0.031 + 1);
    pts.push({ r, t: rise * fall * ripple });
  }
  let pk = 0, pr = 0, tk = 0;
  for (const p of pts) { p.p = p.t * p.r; if (p.p > pk) { pk = p.p; pr = p.r; } tk = Math.max(tk, p.t); }
  for (const p of pts) { p.p = (p.p / pk) * peakHp; p.tn = p.t / tk; }
  const peakNm = Math.round(Math.max(...pts.map((p) => (p.p / 1.341) * 1000 / (p.r * Math.PI / 30))));
  return { pts, peakRpm: pr, peakNm, R };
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
    this.tab = 'overview';
    this.previewName = null;

    this.bar = appBar({ title: 'Tune', subtitle: this.draft.name, onBack: () => OS.wm.back(), actions: [
      button('Setups', { variant: 'tonal', icon: 'layers', onClick: () => this._setups() }),
      iconButton('save', () => this._savePreset(), { title: 'Save setup' }),
      iconButton('more', (e) => this._more(e.currentTarget), { title: 'More' }),
    ] });
    this.bar.showBack(true);

    // viewer
    this.canvas = h('canvas', { class: 'cf-canvas' });
    this.view = new CarView(this.canvas, { mode: 'solid', autoRotate: true, view: 'three', maxDpr: 1.5, fov: 0.56 });
    this.view.on('tap', ({ part }) => { const t = PART_TAB[part]; if (t) { this.setTab(t); OS.audio.uiSound('tap'); } });
    this.modeSeg = segmented([{ value: 'solid', label: 'Solid', icon: 'car' }, { value: 'ghost', label: 'See-through', icon: 'eye' }], 'solid', (m) => { this._mode(m); this.manualMode = true; });
    this.viewSeg = segmented([{ value: 'three', label: '3/4' }, { value: 'side', label: 'Side' }, { value: 'front', label: 'Front' }, { value: 'rear', label: 'Rear' }, { value: 'top', label: 'Top' }], 'three', (v) => { this.view.setView(v); this._viewName = v; this._hint(); }, 'cf-views');
    this.banner = h('div', { class: 'cf-banner' });
    this.lockBanner = h('div', { class: 'cf-lock' }, icon('lock', 22), 'Setup is locked while you are in a live race');
    this.tagEl = h('div', { class: 'cf-tag' });
    this.statsEl = h('div', { class: 'cf-perf' });
    // 3D callouts: read-only labels pinned to the selected components, re-projected every rendered frame
    this.callEl = h('div', { class: 'cf-callouts' });
    this.hintEl = h('div', { class: 'cf-hint' }, icon('target', 18), 'Drag to orbit · tap a component to tune it');
    this.view.on('frame', () => this._place());
    const viewer = h('div', { class: 'cf-viewer' },
      this.canvas,
      h('div', { class: 'cf-vtop' }, this.modeSeg, this.viewSeg),
      this.callEl, this.tagEl, this.banner, this.lockBanner, this.hintEl);

    // panel
    this.tabsEl = h('div', { class: 'cf-tabs' });
    this.content = h('div', { class: 'cf-content' });
    this.changesEl = h('div', { class: 'cf-changes' });
    this.revertBtn = button('Revert', { variant: 'text', icon: 'undo', onClick: () => this.revert() });
    this.applyBtn = button('Apply setup', { icon: 'check', onClick: () => this.apply() });
    const foot = h('div', { class: 'cf-foot' }, this.changesEl, this.revertBtn, this.applyBtn);
    const panel = h('div', { class: 'cf-panel' }, this.tabsEl, this.content, foot);

    this.root.append(this.bar, h('div', { class: 'cf-body' }, h('div', { class: 'cf-left' }, viewer), panel));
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
    if (!this.manualMode) { this._mode(t.ghost ? 'ghost' : 'solid'); this.modeSeg.set(t.ghost ? 'ghost' : 'solid'); }
    if (!initial) { this.view.setView(t.view); this.viewSeg.set(t.view); this._viewName = t.view; }
    this._hint(); this._callouts();
    this.tagEl.innerHTML = ''; this.tagEl.append(icon(t.icon, 22), h('span', null, t.label));
    this._render();
  }
  _render() {
    clear(this.tabsEl).append(...TABS.map((t) => {
      const n = this._diffs().filter((p) => p.startsWith(t.id === 'brakes' ? 'brakes' : t.id)).length;
      return h('button', { class: `cf-tab ${this.tab === t.id ? 'on' : ''}`, onClick: () => this.setTab(t.id) }, icon(t.icon, 26), h('span', null, t.label), n ? h('i', { class: 'cf-tab-n' }, n) : null);
    }));
    const sc = this.content.scrollTop;
    clear(this.content).append(...(this.tab === 'overview' ? [] : [this._summary()]), ...this['_' + this.tab]());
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
    if (this.statsEl.isConnected) this._stats();
    if (this.sumEl?.isConnected) this._sumFill();
    this._callouts();
  }
  _stats() {
    const a = computeStats(this.V.config), d = computeStats(this.draft), c = this.draft;
    // dyno card
    const dd = dyno(c, d.powerHp), da = dyno(this.V.config, a.powerHp);
    const dP = d.powerHp - a.powerHp, changed = Math.abs(dP) > 0.05 || this.V.config.engine.revLimit !== c.engine.revLimit;
    const dyn = h('div', { class: 'cf-dyno' },
      h('div', { class: 'cf-dyno-h' }, h('span', null, 'Power output'), icon('arrowUpRight', 22)),
      h('div', { class: 'cf-dyno-v' }, num(d.powerHp.toFixed(1), 'hp'), Math.abs(dP) > 0.05 ? h('em', { class: dP > 0 ? 'up' : 'down' }, `${dP > 0 ? '+' : '−'}${Math.abs(dP).toFixed(1)}`) : null),
      h('div', { class: 'cf-dyno-s' }, `Peak: ${dd.peakRpm.toLocaleString('en-US')} rpm · ${dd.peakNm} Nm`),
      h('div', { class: 'cf-dyno-g', html: this._chart(dd, changed ? da : null, Math.max(d.powerHp, a.powerHp)) }));
    // spec pills
    const g = c.gearbox, comp = COMPOUNDS.find((x) => x.value === c.tires.compound);
    const pill = (k, v) => h('div', { class: 'cf-pill' }, h('b', null, k), h('span', null, v));
    const pills = h('div', { class: 'cf-pills' }, pill(c.drivetrain.layout, 'Layout'), pill(String(g.gears), g.type === 'manual' ? 'Manual' : 'Auto'), pill(comp?.label || c.tires.compound, 'Tyres'), pill(c.aero.wing ? `${c.aero.rear}%` : 'Off', 'Wing'));
    // status cards
    const cards = h('div', { class: 'cf-cards' }, ...STATS.map((s) => {
      const va = a[s.k], vd = d[s.k], diff = vd - va, better = s.lower ? diff < 0 : diff > 0;
      const sig = Math.abs(diff) > (s.k === 'accel' ? 0.005 : 0.05);
      const unit = typeof s.unit === 'function' ? s.unit() : s.unit || '';
      return h('div', { class: 'cf-card2' },
        h('div', { class: 'cf-card2-h' }, h('span', { class: 'cf-dot', style: { background: s.c } }, icon(s.icon, 16)), sig ? h('em', { class: better ? 'up' : 'down' }, `${diff > 0 ? '+' : '−'}${s.fmt(Math.abs(diff))}`) : null),
        h('div', { class: 'cf-card2-l' }, s.label),
        num(s.fmt(vd), unit));
    }));
    clear(this.statsEl).append(dyn, h('div', { class: 'cf-side' }, pills, cards));
  }
  // SVG dyno chart in the reference style: dashed grid + % axis, thin trace, shaded peak band with white markers,
  // the off-boost stretch picked out in amber, torque as the dashed line, the applied car's trace ghosted underneath.
  _chart(D, A, top) {
    const W = 560, H = 190, L = 6, Rr = 500, T = 26, B = 160, maxR = Math.ceil(D.R / 1000) * 1000;
    const X = (r) => L + (r - 1000) / (maxR - 1000) * (Rr - L), Y = (p) => B - (p / (top * 1.08)) * (B - T);
    const path = (pts, f) => pts.map((p, i) => `${i ? 'L' : 'M'}${X(p.r).toFixed(1)},${f(p).toFixed(1)}`).join('');
    const peak = top, out = [];
    for (const q of [0.25, 0.5, 0.75, 1]) out.push(`<line class="gl" x1="${L}" x2="${Rr}" y1="${Y(peak * q)}" y2="${Y(peak * q)}"/><text class="ax" x="${W - 4}" y="${Y(peak * q) + 4}" text-anchor="end">${q * 100}%</text>`);
    for (let r = 1000; r <= maxR; r += 1000) out.push(`<text class="ax" x="${X(r)}" y="${H - 6}" text-anchor="middle">${r / 1000}k</text>`);
    const pk = Math.max(...D.pts.map((p) => p.p));
    // power band (≥ 95 % of peak)
    const band = D.pts.filter((p) => p.p >= pk * 0.95), b0 = band[0], b1 = band[band.length - 1];
    out.push(`<path class="band" d="${path(band, (p) => Y(p.p))}L${X(b1.r)},${B}L${X(b0.r)},${B}Z"/>`);
    out.push(`<text class="ax hi" x="${X(b1.r)}" y="${T - 10}" text-anchor="end">&gt;95%</text>`);
    if (A) out.push(`<path class="prev" d="${path(A.pts, (p) => Y(p.p))}"/>`);
    out.push(`<path class="tq" d="${path(D.pts.filter((_, i) => i % 2 === 0), (p) => Y(p.tn * pk * 0.92))}"/>`);
    const low = D.pts.filter((p) => p.p < pk * 0.3), rest = D.pts.slice(Math.max(0, low.length - 1));
    out.push(`<path class="ln" d="${path(rest, (p) => Y(p.p))}"/>`);
    if (low.length > 1) {
      out.push(`<path class="warn" d="${path(low, (p) => Y(p.p))}"/>`);
      const l1 = low[low.length - 1], l0 = low[Math.floor(low.length * 0.45)];
      out.push(`<circle class="wd" cx="${X(l0.r)}" cy="${Y(l0.p)}" r="3.6"/><circle class="wd" cx="${X(l1.r)}" cy="${Y(l1.p)}" r="3.6"/>`);
    }
    out.push(`<circle class="pd" cx="${X(b0.r)}" cy="${Y(b0.p)}" r="4"/><circle class="pd" cx="${X(b1.r)}" cy="${Y(b1.p)}" r="4"/>`);
    return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet">${out.join('')}</svg>`;
  }

  // ---- overview + per-section summary ----
  _overview() { return [this.statsEl]; }
  // Key figures for the open section plus the two performance scores it moves most (thin numerals, small status dots).
  _summary() { this.sumEl = h('div', { class: 'card cf-sum' }); this._sumFill(); return this.sumEl; }
  _sumFill() {
    const c = this.draft, st = computeStats(c), A = computeStats(this.V.config), P = (v) => OS.settings.pressure(v, false);
    const s = c.suspension, d = c.drivetrain, g = c.gearbox, t = c.tires, b = c.brakes, a = c.aero, e = c.engine, cap = (x) => x[0].toUpperCase() + x.slice(1);
    const spec = {
      suspension: [['Ride F', s.rideFront, 'mm'], ['Ride R', s.rideRear, 'mm'], ['Spring F', s.springFront, 'N/mm'], ['Spring R', s.springRear, 'N/mm']],
      drivetrain: [['Layout', d.layout], ['Split', `${d.split}:${100 - d.split}`], ['Diff', d.diff === 'lsd' ? 'LSD' : cap(d.diff)], ['Preload', d.preload, 'Nm']],
      gearbox: [['Gears', g.gears], ['Type', g.type === 'auto' ? 'Auto' : 'Manual'], ['Final', g.finalDrive.toFixed(2)], ['Program', cap(g.shiftMode)]],
      tires: [['Compound', COMPOUNDS.find((x) => x.value === t.compound)?.label || t.compound], ['Width F', t.widthFront, 'mm'], ['Width R', t.widthRear, 'mm'], ['Pressure F', P(t.pressFront), OS.settings.pressure(0).replace(/^[\d.\s]+/, '')]],
      brakes: [['Bias F', b.bias, '%'], ['Pressure', b.pressure, '%'], ['Discs', b.discs === 'carbon' ? 'Carbon' : 'Steel'], ['ABS', e.abs || 'Off']],
      aero: [['Splitter', a.front, '%'], ['Wing', a.wing ? a.rear : 'Off', a.wing ? '%' : ''], ['Downforce', Math.round(st.downforce * 420), 'kg'], ['CdA', (0.6 + st.downforce * 0.22).toFixed(2)]],
      engine: [['Power', st.powerHp.toFixed(1), 'hp'], ['Map', cap(e.map)], ['Boost', e.boost.toFixed(2), 'bar'], ['Limiter', e.revLimit, 'rpm']],
    }[this.tab] || [];
    const scores = { suspension: ['comfort', 'handling'], drivetrain: ['accel', 'stability'], gearbox: ['accel', 'topSpeed'], tires: ['handling', 'braking'], brakes: ['braking', 'stability'], aero: ['topSpeed', 'handling'], engine: ['accel', 'topSpeed'] }[this.tab] || [];
    clear(this.sumEl).append(
      ...spec.map(([l, v, u]) => h('div', { class: 'cf-sum-i' }, h('span', null, l), num(String(v), u))),
      ...scores.map((k) => {
        const S = STATS.find((x) => x.k === k), diff = st[k] - A[k], sig = Math.abs(diff) > (k === 'accel' ? 0.005 : 0.05), better = S.lower ? diff < 0 : diff > 0;
        const unit = typeof S.unit === 'function' ? S.unit() : S.unit || '';
        return h('div', { class: 'cf-sum-i score' }, h('span', null, h('i', { class: 'cf-dot sm', style: { background: S.c } }, icon(S.icon, 12)), S.label, sig ? h('em', { class: better ? 'up' : 'down' }, `${diff > 0 ? '+' : '−'}${S.fmt(Math.abs(diff))}`) : null), num(S.fmt(st[k]), unit));
      }));
  }

  // ---- 3D callouts ----
  _hint() { this.hintEl.classList.toggle('hide', this._viewName === 'top'); }
  // Which labels to pin for the open section: [partId, anchorKey, title, detail, outward?]; corner labels only show on the camera side.
  _callouts() {
    const c = this.draft, st = computeStats(c), s = c.suspension, t = c.tires, b = c.brakes, d = c.drivetrain, g = c.gearbox, e = c.engine, a = c.aero;
    const P = (v) => OS.settings.pressure(v), comp = COMPOUNDS.find((x) => x.value === t.compound)?.label || t.compound;
    const corners = (part, fn) => [['FL', 'Front left'], ['FR', 'Front right'], ['RL', 'Rear left'], ['RR', 'Rear right']].map(([k, n]) => [part, k, n, fn(k[0] === 'F'), [k[1] === 'L' ? 1 : -1, 0, 0]]);
    const L = {
      overview: [[PART.ENGINE, 'all', 'Engine', `${Math.round(st.powerHp)} hp · ${e.revLimit} rpm`], [PART.DIFF, 'all', 'Drivetrain', `${d.layout} · ${d.split}:${100 - d.split}`],
        [PART.TIRE, 'FL', 'Tyres', `${comp} · ${t.widthFront}/${t.widthRear}`, [1, 0, 0]], [PART.TIRE, 'FR', 'Tyres', `${comp} · ${t.widthFront}/${t.widthRear}`, [-1, 0, 0]], a.wing ? [PART.WING, 'all', 'Rear wing', `${a.rear}%`] : null],
      suspension: corners(PART.SUSPENSION, (f) => `${f ? s.rideFront : s.rideRear} mm · ${f ? s.springFront : s.springRear} N/mm · ${(f ? s.camberFront : s.camberRear).toFixed(1)}°`),
      tires: corners(PART.TIRE, (f) => `${comp} · ${f ? t.widthFront : t.widthRear} mm · ${P(f ? t.pressFront : t.pressRear)}`),
      brakes: corners(PART.DISC, (f) => `${b.discs === 'carbon' ? 'Carbon' : 'Steel'} · ${f ? b.bias : 100 - b.bias}% bias`),
      drivetrain: [d.layout !== 'RWD' ? [PART.DIFF, 'F', 'Front diff', `${d.split}% torque`] : null, d.layout !== 'FWD' ? [PART.DIFF, 'R', 'Rear diff', `${d.diff === 'lsd' ? 'LSD' : d.diff} · ${100 - d.split}%`] : null, d.layout === 'AWD' ? [PART.DRIVESHAFT, 'all', 'Prop shaft', 'AWD'] : null],
      gearbox: [[PART.GEARBOX, 'all', `${g.gears}-speed ${g.type === 'auto' ? 'auto' : 'manual'}`, `Final ${g.finalDrive.toFixed(2)} · ${g.type === 'auto' ? g.shiftMode : 'paddles ' + (g.paddles ? 'on' : 'off')}`]],
      engine: [[PART.ENGINE, 'all', 'Engine', `${Math.round(st.powerHp)} hp · ${e.boost.toFixed(2)} bar`], [PART.EXHAUST, 'all', 'Limiter', `${e.revLimit} rpm · ${e.map}`]],
      aero: [a.wing ? [PART.WING, 'all', 'Rear wing', `${a.rear}% angle`] : null, [PART.ACCENT, 'F', 'Splitter', `${a.front}%`]],
    }[this.tab] || [];
    const items = L.filter(Boolean);
    const sig = JSON.stringify(items);
    if (sig !== this._callSig) {
      this._callSig = sig;
      clear(this.callEl);
      this._calls = items.map(([part, key, title, detail, out]) => {
        const el = h('div', { class: 'cf-call' }, h('b', null, title), h('span', null, detail));
        const dot = h('i', { class: 'cf-call-dot' }), line = h('i', { class: 'cf-call-ln' });
        this.callEl.append(line, dot, el);
        return { part, key, out, el, dot, line };
      });
    }
    this._place();
  }
  // Lay labels out beside the car: offset perpendicular to the car's on-screen long axis, past its silhouette,
  // alternating sides for parts on the centre line, then spread apart along the axis so labels never stack.
  _place() {
    if (!this._calls || !this.view.mesh) return;
    const V = this.view, anc = V.anchors(), mid = V.project([0, 0.55, 0]), A = V.project([0, 0.55, 2.2]), B = V.project([0, 0.55, -2.2]);
    const W = this.callEl.clientWidth, H = this.callEl.clientHeight, top = this._viewName === 'top';
    if (!mid || !A || !B) { this._calls.forEach((c) => [c.el, c.dot, c.line].forEach((e) => e.classList.add('hide'))); return; }
    let ux = A.x - B.x, uy = A.y - B.y; const ul = Math.hypot(ux, uy);
    if (ul < 40) { ux = 1; uy = 0; } else { ux /= ul; uy /= ul; }      // nose-on views: use horizontal as the axis
    let px = -uy, py = ux;
    if (Math.abs(px) > Math.abs(py) ? px < 0 : py < 0) { px = -px; py = -py; }   // + side = right / down
    let ext = 0;
    for (const x of [-1, 1]) for (const y of [0.05, 1.3]) for (const z of [-2.3, 2.3]) { const q = V.project([x, y, z]); if (q) ext = Math.max(ext, Math.abs((q.x - mid.x) * px + (q.y - mid.y) * py)); }
    const horiz = Math.abs(px) > Math.abs(py), placed = [];
    let alt = 0;
    for (const c of this._calls) {
      const p3 = anc[c.part]?.[c.key], q = p3 && V.project(p3, c.out);
      const show = !!q && (!c.out || top || q.facing > -0.1);
      for (const e of [c.el, c.dot, c.line]) e.classList.toggle('hide', !show);
      if (!show) continue;
      const rx = q.x - mid.x, ry = q.y - mid.y, perp = rx * px + ry * py;
      const side = Math.abs(perp) > 14 ? Math.sign(perp) : (alt++ % 2 ? -1 : 1);
      placed.push({ c, q, side, along: rx * ux + ry * uy });
    }
    const gap = horiz ? 62 : 150;    // label footprint along the axis
    for (const sd of [-1, 1]) {
      const g = placed.filter((p) => p.side === sd).sort((a, b) => a.along - b.along);
      for (let k = 1; k < g.length; k++) if (g[k].along - g[k - 1].along < gap) g[k].along = g[k - 1].along + gap;
      const shift = g.length > 1 ? (g.reduce((m, p) => m + p.along, 0) - g.reduce((m, p) => m + (p.q.x - mid.x) * ux + (p.q.y - mid.y) * uy, 0)) / g.length : 0;
      for (const p of g) p.along -= shift;
    }
    for (const { c, q, side, along } of placed) {
      const d = ext + 34;
      let lx = mid.x + ux * along + px * side * d, ly = mid.y + uy * along + py * side * d;
      lx = Math.max(16, Math.min(W - 16, lx)); ly = Math.max(70, Math.min(H - 70, ly));
      c.dot.style.transform = `translate(${q.x}px, ${q.y}px)`;
      const len = Math.hypot(lx - q.x, ly - q.y), ang = Math.atan2(ly - q.y, lx - q.x);
      c.line.style.transform = `translate(${q.x}px, ${q.y}px) rotate(${ang}rad)`; c.line.style.width = len + 'px';
      const tx = horiz ? (side > 0 ? '0' : '-100%') : '-50%', ty = horiz ? '-50%' : (side > 0 ? '0' : '-100%');
      c.el.style.transform = `translate(${lx}px, ${ly}px) translate(${tx}, ${ty})`;
    }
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
