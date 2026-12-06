// Paint: paint every zone of the car with real finishes, add liveries, keep an undo history and a garage of saved looks.
import { OS } from '../os/system.js';
import { App, appBar, useCss } from '../os/app.js';
import { h, icon, clear, button, iconButton, segmented, slider, timeAgo } from '../os/ui.js';
import { CarView } from '../gfx/carView.js';
import { FINISHES, DEFAULT_PAINT } from '../gfx/carMesh.js';
import { NUMBER_FONTS, NUMBER_SPOTS, NUMBER_PLATES } from '../gfx/decals.js';
import { hexToRgb, rgbToHex, hsvToRgb, rgbToHsv, clamp } from '../gfx/math.js';
import { needCoins } from './shared/coins.js';
import { coinSvg, fmt } from '../services/wallet.js';

const clone = (o) => JSON.parse(JSON.stringify(o));
const ZONES = [
  { id: 'body', label: 'Body', icon: 'car', view: 'three' },
  { id: 'roof', label: 'Roof', icon: 'layers', view: 'three' },
  { id: 'accent', label: 'Aero & trim', icon: 'wing', view: 'rear' },
  { id: 'rims', label: 'Rims', icon: 'tire', view: 'side' },
  { id: 'calipers', label: 'Calipers', icon: 'target', view: 'side' },
  { id: 'glass', label: 'Window tint', icon: 'eye', view: 'front' },
  { id: 'livery', label: 'Livery', icon: 'brush', view: 'top' },
  { id: 'number', label: 'Number', icon: 'hash', view: 'side' },
];
// Respray cost in Pigment (PGM) per changed zone; premium finishes cost 1.5x. Zones that match a livery you
// bought in the Marketplace are included.
const PGM_COST = { body: 120, roof: 40, accent: 40, rims: 50, calipers: 20, glass: 15, livery: 80, number: 10 };
const PREMIUM = new Set(['pearl', 'chrome', 'carbon']);
const FIN_LABEL = { gloss: 'Gloss', metallic: 'Metallic', pearl: 'Pearl', satin: 'Satin', matte: 'Matte', chrome: 'Chrome', carbon: 'Carbon' };
const SWATCHES = ['#f4f5f7', '#c9ced6', '#6b7079', '#1a1d22', '#08090b', '#ff2d46', '#b0121f', '#ff6a13', '#ffb000', '#ffe14a', '#c6f432', '#3cf5a6', '#0e8f5a', '#3fc8ff', '#1a7dff', '#1b2a6b', '#a46bff', '#ff5fc8', '#6b3b1f', '#c8a46b'];
const LIVERIES = [
  { value: 'none', label: 'None' }, { value: 'twin', label: 'Twin stripe' }, { value: 'center', label: 'Centre stripe' },
  { value: 'side', label: 'Side stripe' }, { value: 'twotone', label: 'Two-tone' }, { value: 'fade', label: 'Fade' },
];
const LOOKS = [
  { name: 'Mirage', paint: { body: { color: '#f2efe8', finish: 'pearl' }, roof: { color: '#111', finish: 'gloss' }, accent: { color: '#16181b', finish: 'carbon' }, rims: { color: '#c8a46b', finish: 'metallic' }, calipers: { color: '#ff6a13', finish: 'gloss' }, livery: { type: 'twin', color: '#ff6a13', width: 0.14, offset: 0 } } },
  { name: 'Midnight', paint: { body: { color: '#0d1430', finish: 'metallic' }, roof: { color: '#0d1430', finish: 'metallic' }, accent: { color: '#16181b', finish: 'carbon' }, rims: { color: '#111', finish: 'satin' }, calipers: { color: '#3fc8ff', finish: 'gloss' }, livery: { type: 'none', color: '#3fc8ff', width: 0.2, offset: 0 } } },
  { name: 'Toxic', paint: { body: { color: '#c6f432', finish: 'gloss' }, roof: { color: '#0a0b0d', finish: 'gloss' }, accent: { color: '#0a0b0d', finish: 'matte' }, rims: { color: '#0a0b0d', finish: 'matte' }, calipers: { color: '#c6f432', finish: 'gloss' }, livery: { type: 'side', color: '#0a0b0d', width: 0.2, offset: 0 } } },
  { name: 'Stealth', paint: { body: { color: '#2a2d32', finish: 'matte' }, roof: { color: '#2a2d32', finish: 'matte' }, accent: { color: '#16181b', finish: 'carbon' }, rims: { color: '#16181b', finish: 'satin' }, calipers: { color: '#ff2d46', finish: 'gloss' }, livery: { type: 'none', color: '#fff', width: 0.2, offset: 0 } } },
  { name: 'Heritage', paint: { body: { color: '#1a7dff', finish: 'gloss' }, roof: { color: '#1a7dff', finish: 'gloss' }, accent: { color: '#f4f5f7', finish: 'gloss' }, rims: { color: '#c9ced6', finish: 'chrome' }, calipers: { color: '#ffe14a', finish: 'gloss' }, livery: { type: 'twin', color: '#f4f5f7', width: 0.12, offset: 0 } } },
  { name: 'Sunburst', paint: { body: { color: '#ff6a13', finish: 'pearl' }, roof: { color: '#111', finish: 'gloss' }, accent: { color: '#111', finish: 'carbon' }, rims: { color: '#111', finish: 'gloss' }, calipers: { color: '#111', finish: 'gloss' }, livery: { type: 'fade', color: '#ff2d46', width: 0.3, offset: 0 } } },
];

/** HSV colour picker with saturation/value pad, hue strip, hex field. */
function colorPicker(initial, onInput) {
  let [hh, ss, vv] = rgbToHsv(...hexToRgb(initial));
  const pad = h('div', { class: 'pt-sv' }), knob = h('div', { class: 'pt-sv-knob' }); pad.append(knob);
  const hue = h('input', { type: 'range', class: 'pt-hue', min: 0, max: 360, step: 1, value: hh });
  const hex = h('input', { class: 'field pt-hex', maxlength: 7, spellcheck: false });
  const sw = h('div', { class: 'pt-cur' });
  const paint = (emit) => {
    const c = rgbToHex(...hsvToRgb(hh, ss, vv));
    pad.style.background = `linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, hsl(${hh} 100% 50%))`;
    knob.style.left = ss * 100 + '%'; knob.style.top = (1 - vv) * 100 + '%'; knob.style.background = c;
    if (document.activeElement !== hex) hex.value = c.toUpperCase();
    sw.style.background = c;
    if (emit) onInput(c);
  };
  const fromPtr = (e) => { const r = pad.getBoundingClientRect(); ss = clamp((e.clientX - r.left) / r.width, 0, 1); vv = 1 - clamp((e.clientY - r.top) / r.height, 0, 1); paint(true); };
  pad.addEventListener('pointerdown', (e) => { pad.setPointerCapture(e.pointerId); fromPtr(e); pad.onpointermove = fromPtr; });
  pad.addEventListener('pointerup', () => { pad.onpointermove = null; el.onCommit?.(); });
  hue.addEventListener('input', () => { hh = +hue.value; paint(true); });
  hue.addEventListener('change', () => el.onCommit?.());
  hex.addEventListener('input', () => { if (/^#?[0-9a-f]{6}$/i.test(hex.value)) { [hh, ss, vv] = rgbToHsv(...hexToRgb(hex.value)); hue.value = hh; paint(true); el.onCommit?.(); } });
  const el = h('div', { class: 'pt-picker' }, pad, h('div', { class: 'pt-pick-row' }, sw, hue, hex));
  el.set = (c) => { [hh, ss, vv] = rgbToHsv(...hexToRgb(c)); hue.value = hh; paint(false); };
  paint(false);
  return el;
}

export default class PaintApp extends App {
  onCreate(intent) {
    useCss('paint');
    this._intent = intent;
    this.V = OS.services.vehicle;
    this.draft = clone(this.V.paint);
    this.zone = 'body';
    this.hist = [clone(this.draft)]; this.hi = 0;
    this.recent = this.storageGet('recent', []);

    this.undoBtn = iconButton('undo', () => this.undo(), { title: 'Undo' });
    this.redoBtn = iconButton('redo', () => this.redo(), { title: 'Redo' });
    this.bar = appBar({ title: 'Paint', subtitle: this.V.config.name, onBack: () => OS.wm.back(), actions: [
      this.undoBtn, this.redoBtn,
      iconButton('dice', () => this.randomize(), { title: 'Surprise me' }),
      button('Garage', { variant: 'tonal', icon: 'folder', onClick: () => this._garage() }),
      iconButton('more', (e) => this._more(e.currentTarget), { title: 'More' }),
    ] });
    this.bar.showBack(true);

    this.canvas = h('canvas', { class: 'pt-canvas' });
    this.view = new CarView(this.canvas, { mode: 'solid', autoRotate: true, view: 'three', maxDpr: 1.5 });
    this.viewSeg = segmented([{ value: 'three', label: '3/4' }, { value: 'side', label: 'Side' }, { value: 'front', label: 'Front' }, { value: 'rear', label: 'Rear' }, { value: 'top', label: 'Top' }], 'three', (v) => this.view.setView(v), 'pt-views');
    this.studio = segmented([{ value: 'studio', label: 'Studio', icon: 'sun' }, { value: 'night', label: 'Night', icon: 'moon' }], 'studio', (v) => this._env(v));
    this.zoneTag = h('div', { class: 'pt-zonetag' });
    this.costEl = h('div', { class: 'pt-cost' });
    const viewer = h('div', { class: 'pt-viewer' }, this.canvas, h('div', { class: 'pt-vtop' }, this.studio, this.viewSeg), this.zoneTag, this.looksEl = h('div', { class: 'pt-looks' }));
    this._renderLooks();
    this.listen('market:changed', () => this._renderLooks());
    this.listen('wallet:changed', () => this.applyBtn && this._foot());
    if (intent?.look) setTimeout(() => this.onIntent(intent), 300);

    this.zonesEl = h('div', { class: 'pt-zones' });
    this.editor = h('div', { class: 'pt-editor' });
    this.applyBtn = button('Apply paint', { icon: 'brush', onClick: () => this.apply() });
    this.revertBtn = button('Revert', { variant: 'text', icon: 'undo', onClick: () => this.commit(() => { this.draft = clone(this.V.paint); }, 'Reverted') });
    const panel = h('div', { class: 'pt-panel' }, this.zonesEl, this.editor, h('div', { class: 'pt-foot' }, this.costEl, this.revertBtn, this.applyBtn));
    this.root.append(this.bar, h('div', { class: 'pt-body' }, viewer, panel));
    this.ro = new ResizeObserver(() => { this.view.dirty = true; }); this.ro.observe(this.canvas);
    this.listen('settings', () => this._env(this.studio.value));
    this.listen('vehicle:config', () => this.view.setCar(this.V.geo(), this.draft));
    this._env('studio');
    this._refreshCar();
    this.setZone('body');
  }
  onResume() { this.view.start(); }
  onPause() { this.view.stop(); }
  onDestroy() { this.ro?.disconnect(); this.view.destroy(); }
  _looks() { return [...LOOKS, ...(OS.services.market?.ownedLiveries() || []).map((l) => ({ name: l.name, paint: l.paint, bought: true, id: l.id }))]; }
  _applyLook(l) { this.commit(() => { this.draft = { ...clone(DEFAULT_PAINT), ...clone(l.paint), number: clone(l.paint.number || this.draft.number || DEFAULT_PAINT.number) }; }, `Applied look “${l.name}”`); }
  _renderLooks() {
    if (!this.looksEl) return;
    clear(this.looksEl).append(...this._looks().map((l) => h('button', { class: `pt-look ${l.bought ? 'bought' : ''}`, onClick: () => this._applyLook(l) },
      h('i', { style: { background: l.paint.body.color, borderColor: l.paint.livery.type !== 'none' ? l.paint.livery.color : l.paint.calipers.color } }), l.name)),
      h('button', { class: 'pt-look more', onClick: () => OS.launch('store', { tab: 'liveries' }) }, icon('plus', 20), 'More'));
  }
  onIntent(intent) {
    const id = intent?.look; if (!id) return;
    const l = this._looks().find((x) => x.id === id); if (l) setTimeout(() => this._applyLook(l), 60);
  }
  onBack() {
    if (!this._dirty() || this._leaving) return false;
    OS.ui.dialog({ title: 'Leave the paint booth?', message: 'Your new paint hasn’t been applied to the car yet.', actions: [{ label: 'Cancel', value: 'c' }, { label: 'Discard', value: 'd', variant: 'text' }, { label: 'Apply', value: 'a', variant: 'filled' }] }).then((v) => {
      if (v === 'c' || v == null) return;
      if (v === 'a') this.apply();
      this._leaving = true; OS.wm.back();
    });
    return true;
  }
  _env(v) { this.view.setTheme({ bg: v === 'night' ? '#020305' : (OS.settings.get('theme') === 'day' ? '#e4e7ec' : '#14171c') }); this.root.classList.toggle('pt-night', v === 'night'); }
  _dirty() { return JSON.stringify(this.draft) !== JSON.stringify(this.V.paint); }
  _refreshCar() { this.view.setCar(this.V.geo(), this.draft); this._foot(); }

  // ---- history ----
  /** Live edit (no history entry). */
  live(fn) { fn(); clearTimeout(this._rt); this._rt = setTimeout(() => this._refreshCar(), 30); }
  /** Commit current draft as a history step. */
  commit(fn, msg) {
    fn?.();
    if (JSON.stringify(this.hist[this.hi]) === JSON.stringify(this.draft)) { this._refreshCar(); return; }
    this.hist = this.hist.slice(0, this.hi + 1); this.hist.push(clone(this.draft)); if (this.hist.length > 60) this.hist.shift(); this.hi = this.hist.length - 1;
    this._refreshCar(); this._renderEditor();
    if (msg) OS.ui.toast(msg);
  }
  undo() { if (this.hi <= 0) return; this.hi--; this.draft = clone(this.hist[this.hi]); this._refreshCar(); this._renderEditor(); }
  redo() { if (this.hi >= this.hist.length - 1) return; this.hi++; this.draft = clone(this.hist[this.hi]); this._refreshCar(); this._renderEditor(); }
  _foot() {
    this.undoBtn.disabled = this.hi <= 0; this.redoBtn.disabled = this.hi >= this.hist.length - 1;
    const d = this._dirty(); this.applyBtn.disabled = !d; this.revertBtn.disabled = !d;
    const zones = ZONES.filter((z) => JSON.stringify(this.draft[z.id]) !== JSON.stringify(this.V.paint[z.id]));
    const cost = this._cost(zones), have = OS.services.wallet?.balance('PGM') ?? 0;
    clear(this.costEl).append(d ? h('span', { class: 'pt-pgm', html: coinSvg('PGM', 22) }) : null,
      d ? `${cost ? fmt(cost, 0) + ' PGM' : 'Included'} · ${zones.length} zone${zones.length > 1 ? 's' : ''} · ${zones.map((z) => z.label).join(', ')}` : `Paint matches your car · ${fmt(have, 0)} PGM`);
    this.costEl.title = d ? `Respray cost ${cost} Pigment · balance ${fmt(have, 2)} PGM` : '';
    this.applyBtn.querySelector('span:last-child').textContent = d && cost ? `Apply · ${fmt(cost, 0)} PGM` : 'Apply paint';
    this.costEl.classList.toggle('dirty', d);
    this.zonesEl.querySelectorAll('.pt-zone').forEach((el) => el.classList.toggle('changed', zones.some((z) => z.id === el.dataset.z)));
  }
  _addRecent(c) { this.recent = [c, ...this.recent.filter((x) => x !== c)].slice(0, 10); this.storageSet('recent', this.recent); }
  /** Pigment needed to respray the given changed zones. */
  _cost(zones) {
    const owned = OS.services.market?.ownedLiveries() || [];
    return zones.reduce((sum, z) => {
      const cur = this.draft[z.id];
      if (owned.some((l) => l.paint[z.id] && JSON.stringify(l.paint[z.id]) === JSON.stringify(cur))) return sum;
      return sum + Math.round((PGM_COST[z.id] || 20) * (PREMIUM.has(cur?.finish) ? 1.5 : 1));
    }, 0);
  }
  apply() {
    const zones = ZONES.filter((z) => JSON.stringify(this.draft[z.id]) !== JSON.stringify(this.V.paint[z.id]));
    const cost = this._cost(zones), W = OS.services.wallet;
    if (cost && W) {
      if (W.balance('PGM') < cost) { needCoins('PGM', cost - W.balance('PGM'), 'this respray'); return; }
      W.spend('PGM', cost, 'Respray', zones.map((z) => z.label).join(', '));
    }
    this.V.setPaint(clone(this.draft));
    Object.values(this.draft).forEach((z) => z?.color && this._addRecent(z.color));
    OS.ui.toast(`Paint applied to ${this.V.config.name}${cost ? ` · ${cost} PGM` : ''}`); OS.audio.uiSound('unlock');
    this._foot();
  }
  randomize() {
    const hue = Math.random() * 360, c = (s, v, dh = 0) => rgbToHex(...hsvToRgb((hue + dh) % 360, s, v));
    const fins = Object.keys(FINISHES).filter((f) => f !== 'chrome' && f !== 'carbon');
    const pickF = () => fins[Math.floor(Math.random() * fins.length)];
    this.commit(() => {
      const dark = Math.random() < 0.5;
      this.draft.body = { color: c(0.7 + Math.random() * 0.3, 0.55 + Math.random() * 0.45), finish: pickF() };
      this.draft.roof = Math.random() < 0.5 ? { ...this.draft.body } : { color: dark ? '#0b0c0e' : '#f4f5f7', finish: 'gloss' };
      this.draft.accent = Math.random() < 0.6 ? { color: '#16181b', finish: 'carbon' } : { color: c(0.8, 0.9, 180), finish: 'gloss' };
      this.draft.rims = { color: Math.random() < 0.5 ? '#16181b' : c(0.3, 0.8, 30), finish: pickF() };
      this.draft.calipers = { color: c(1, 1, 150 + Math.random() * 60), finish: 'gloss' };
      this.draft.livery = { type: LIVERIES[Math.floor(Math.random() * LIVERIES.length)].value, color: c(0.9, 1, 180), width: 0.1 + Math.random() * 0.25, offset: 0 };
    }, 'Random look');
  }

  // ---- zones/editor ----
  setZone(z) {
    this.zone = z;
    const Z = ZONES.find((x) => x.id === z);
    this.view.setView(Z.view); this.viewSeg.set(Z.view);
    clear(this.zoneTag).append(icon(Z.icon, 22), h('span', null, Z.label));
    clear(this.zonesEl).append(...ZONES.map((x) => {
      const col = this._zoneCol(x.id);
      return h('button', { class: `pt-zone ${x.id === z ? 'on' : ''}`, dataset: { z: x.id }, onClick: () => this.setZone(x.id) }, h('i', { class: 'pt-zone-sw', style: { background: col } }), icon(x.icon, 22), h('span', null, x.label));
    }));
    this._renderEditor();
  }
  _renderEditor() {
    const sc = this.editor.scrollTop;
    clear(this.editor);
    this.zonesEl.querySelectorAll('.pt-zone').forEach((el) => { const id = el.dataset.z; const sw = el.querySelector('.pt-zone-sw'); sw.style.background = this._zoneCol(id); });
    if (this.zone === 'livery') this._liveryEditor(); else if (this.zone === 'number') this._numberEditor(); else this._zoneEditor();
    this.editor.scrollTop = sc;
    this._foot();
  }
  _zoneCol(id) {
    if (id === 'livery') return this.draft.livery.type === 'none' ? 'transparent' : this.draft.livery.color;
    if (id === 'number') return this.draft.number?.on ? this.draft.number.plate === 'none' ? this.draft.number.color : this.draft.number.plateColor : 'transparent';
    return this.draft[id].color;
  }
  _numberEditor() {
    const N = (this.draft.number ||= clone(DEFAULT_PAINT.number));
    const set = (fn, msg) => this.commit(() => { fn(N); }, msg);
    const onSw = h('button', { class: 'switch', role: 'switch', 'aria-checked': String(!!N.on), onClick: () => set((n) => { n.on = !n.on; }) }, h('span', { class: 'knob' }));
    const head = h('div', { class: 'card pt-card pt-num-head' },
      h('div', { class: 'pt-num-top' }, h('div', null, h('div', { class: 'card-title' }, 'Race number'), h('div', { class: 'dim' }, N.on ? 'Shown on the car' : 'Off: turn on to add a number')), onSw),
      h('div', { class: 'pt-num-row' },
        h('div', { class: `pt-num-big f-${N.font} p-${N.plate}`, style: { '--nc': N.color, '--pc': N.plateColor } }, h('span', null, N.value || '–')),
        h('div', { class: 'pt-keypad' }, ...['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', '⌫'].map((k) => h('button', { class: `pt-key ${/\d/.test(k) ? '' : 'fn'}`, onClick: () => set((n) => {
          const v = String(n.value || '');
          if (k === 'C') n.value = '';
          else if (k === '⌫') n.value = v.slice(0, -1);
          else n.value = (v === '0' ? '' : v).length >= 3 ? v : (v === '0' ? '' : v) + k;
          if (n.value) n.on = true;
        }) }, k === '⌫' ? icon('backspace', 26) : k)))));
    this.editor.append(head);
    if (!N.on) return;
    const fontRow = h('div', { class: 'pt-num-fonts' }, ...NUMBER_FONTS.map((f) => h('button', { class: `pt-num-font f-${f.id} ${N.font === f.id ? 'on' : ''}`, onClick: () => set((n) => { n.font = f.id; }) }, h('b', null, N.value || '7'), h('span', null, f.name))));
    const plateRow = h('div', { class: 'pt-num-plates' }, ...NUMBER_PLATES.map((p) => h('button', { class: `pt-num-plate p-${p.id} ${N.plate === p.id ? 'on' : ''}`, onClick: () => set((n) => { n.plate = p.id; }) }, h('i'), h('span', null, p.name))));
    const spots = h('div', { class: 'pt-num-spots' }, ...NUMBER_SPOTS.map((s) => h('button', { class: `chip ${N.spots.includes(s.id) ? 'on' : ''}`, onClick: () => set((n) => { n.spots = n.spots.includes(s.id) ? n.spots.filter((x) => x !== s.id) : [...n.spots, s.id]; }) }, s.name)));
    const size = slider({ label: 'Size', min: 0.6, max: 1.2, step: 0.05, value: N.size, fmt: (v) => Math.round(v * 100) + '%', onInput: (v) => this.live(() => { N.size = v; }), onChange: () => this.commit() });
    this.editor.append(
      h('div', { class: 'card pt-card' }, h('div', { class: 'card-title' }, 'Typeface'), fontRow),
      h('div', { class: 'card pt-card' }, h('div', { class: 'card-title' }, 'Background'), plateRow),
      h('div', { class: 'card pt-card' }, h('div', { class: 'card-title' }, 'Placement'), spots, size),
      this._colorBlock(() => N.color, (c) => { N.color = c; }, 'Number colour'),
      N.plate === 'none' ? null : this._colorBlock(() => N.plateColor, (c) => { N.plateColor = c; }, 'Background colour'));
  }
  _colorBlock(get, set, title = 'Colour') {
    const picker = colorPicker(get(), (c) => this.live(() => set(c)));
    picker.onCommit = () => this.commit();
    const sw = (c) => h('button', { class: `pt-sw ${get().toLowerCase() === c.toLowerCase() ? 'on' : ''}`, style: { background: c }, title: c, onClick: () => this.commit(() => set(c)) });
    return h('div', { class: 'card pt-card' }, h('div', { class: 'card-title' }, title), picker,
      h('div', { class: 'pt-sws' }, ...SWATCHES.map(sw)),
      this.recent.length ? h('div', null, h('div', { class: 'pt-k' }, 'Recent'), h('div', { class: 'pt-sws' }, ...this.recent.map(sw))) : null);
  }
  _zoneEditor() {
    const z = this.draft[this.zone];
    const fins = this.zone === 'glass' ? ['gloss'] : Object.keys(FINISHES);
    const finish = h('div', { class: 'card pt-card' }, h('div', { class: 'card-title' }, 'Finish'), h('div', { class: 'pt-fins' }, ...fins.map((f) => h('button', { class: `pt-fin f-${f} ${z.finish === f ? 'on' : ''}`, onClick: () => this.commit(() => { this.draft[this.zone].finish = f; }) }, h('i', { style: { '--c': z.color } }), h('span', null, FIN_LABEL[f])))));
    const copy = h('div', { class: 'pt-copy' }, h('span', { class: 'dim' }, 'Copy colour to'), ...ZONES.filter((x) => x.id !== this.zone && x.id !== 'livery' && x.id !== 'glass').map((x) => button(x.label, { small: true, variant: 'outline', onClick: () => this.commit(() => { this.draft[x.id] = { ...this.draft[this.zone] }; }, `Copied to ${x.label}`) })));
    this.editor.append(this._colorBlock(() => this.draft[this.zone].color, (c) => { this.draft[this.zone].color = c; }), this.zone === 'glass' ? h('div', { class: 'cf-note pt-note' }, 'Darker tint reduces glare. Legal limit varies by region.') : finish, this.zone === 'glass' ? null : copy);
  }
  _liveryEditor() {
    const L = this.draft.livery;
    const types = h('div', { class: 'pt-livs' }, ...LIVERIES.map((l) => h('button', { class: `pt-liv ${L.type === l.value ? 'on' : ''}`, onClick: () => this.commit(() => { L.type = l.value; }) }, h('div', { html: this._livSvg(l.value) }), h('span', null, l.label))));
    this.editor.append(h('div', { class: 'card pt-card' }, h('div', { class: 'card-title' }, 'Pattern'), types));
    if (L.type === 'none') { this.editor.append(h('div', { class: 'empty pt-empty' }, icon('brush', 48), 'Choose a pattern to add a livery')); return; }
    const w = slider({ label: 'Width', min: 0.04, max: 0.5, step: 0.01, value: L.width, fmt: (v) => Math.round(v * 100) + '%', onInput: (v) => this.live(() => { L.width = v; }), onChange: () => this.commit() });
    const o = slider({ label: L.type === 'fade' || L.type === 'twotone' ? 'Position' : 'Offset', min: -0.5, max: 0.5, step: 0.01, value: L.offset, fmt: (v) => (v > 0 ? '+' : '') + Math.round(v * 100), onInput: (v) => this.live(() => { L.offset = v; }), onChange: () => this.commit() });
    this.editor.append(h('div', { class: 'card pt-card' }, h('div', { class: 'card-title' }, 'Shape'), w, o), this._colorBlock(() => L.color, (c) => { L.color = c; }, 'Livery colour'));
  }
  _livSvg(t) {
    const car = '<rect x="12" y="4" width="36" height="72" rx="14" fill="var(--surface4)"/>', a = 'var(--accent)';
    const m = { none: '', twin: `<rect x="23" y="4" width="5" height="72" fill="${a}"/><rect x="32" y="4" width="5" height="72" fill="${a}"/>`, center: `<rect x="25" y="4" width="10" height="72" fill="${a}"/>`, side: `<rect x="12" y="34" width="36" height="8" fill="${a}"/>`, twotone: `<path d="M12 40 H48 V62 a14 14 0 0 1 -14 14 H26 a14 14 0 0 1 -14 -14Z" fill="${a}"/>`, fade: `<defs><linearGradient id="lf" x1="0" y1="0" x2="0" y2="1"><stop offset=".3" stop-color="${a}" stop-opacity="0"/><stop offset="1" stop-color="${a}"/></linearGradient></defs><rect x="12" y="4" width="36" height="72" rx="14" fill="url(#lf)"/>` }[t];
    return `<svg viewBox="0 0 60 80">${car}<clipPath id="lc${t}"><rect x="12" y="4" width="36" height="72" rx="14"/></clipPath><g clip-path="url(#lc${t})">${m}</g></svg>`;
  }

  // ---- garage ----
  async _thumb() {
    try {
      const url = await this.view.snapshot('image/jpeg', 0.7); if (!url) return null;
      const img = new Image(); img.src = url; await img.decode();
      const c = document.createElement('canvas'), w = 360; c.width = w; c.height = Math.round(w * img.height / img.width);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      return c.toDataURL('image/jpeg', 0.7);
    } catch { return null; }
  }
  async _saveLook() {
    const name = await OS.ui.prompt('Save look to garage', `Look ${this.V.garage.length + 1}`);
    if (!name) return;
    this.V.saveGarage(name.slice(0, 28), this.draft, await this._thumb());
    OS.ui.toast(`Saved “${name}” to garage`);
  }
  _garage() {
    const wrap = h('div', { class: 'pt-garage' }); let close;
    const render = () => {
      const G = this.V.garage;
      clear(wrap).append(h('div', { class: 'pt-garage-top' }, h('span', { class: 'muted' }, `${G.length} saved look${G.length === 1 ? '' : 's'}`), button('Save current look', { icon: 'save', onClick: async () => { close(); await this._saveLook(); } })),
        G.length ? h('div', { class: 'pt-garage-grid' }, ...G.map((g, i) => h('div', { class: 'pt-gitem', onClick: () => { close(); this.commit(() => { this.draft = { ...clone(DEFAULT_PAINT), ...clone(g.paint) }; }, `Loaded “${g.name}”`); } },
          g.thumb ? h('img', { src: g.thumb, alt: '' }) : h('div', { class: 'pt-gph', style: { background: g.paint.body.color } }),
          h('div', { class: 'pt-gmeta' }, h('div', null, h('b', null, g.name), h('span', null, `${FIN_LABEL[g.paint.body.finish] || ''} · ${timeAgo(g.ts)}`)),
            iconButton('trash', async (e) => { e.stopPropagation(); if (await OS.ui.confirm(`Delete “${g.name}”?`, 'This look will be removed from your garage.', 'Delete', true)) { this.V.deleteGarage(i); render(); } }))))) : h('div', { class: 'empty' }, icon('folder', 56), 'Your garage is empty', h('span', { class: 'dim' }, 'Save looks to switch between them in one tap')));
    };
    render();
    close = OS.ui.sheet('Garage', wrap);
  }
  _more(anchor) {
    OS.ui.menu(anchor, [
      { label: 'Save look to garage', icon: 'save', onClick: () => this._saveLook() },
      { label: 'Save photo to Gallery', icon: 'camera', onClick: async () => {
        try { const url = await this.view.snapshot('image/jpeg', 0.9); if (!url) throw new Error('no image'); await OS.services.gallery.saveRender(url, `${this.V.config.name} · paint`); OS.ui.toast('Photo saved to Gallery'); }
        catch { OS.ui.toast('Could not save the photo'); }
      } },
      { label: 'Open Tune…', icon: 'drivetrain', onClick: () => OS.launch('configurator') },
      { label: 'More liveries…', icon: 'store', onClick: () => OS.launch('store', { tab: 'liveries' }) },
      '-',
      { label: 'Factory paint', icon: 'refresh', onClick: () => this.commit(() => { this.draft = clone(DEFAULT_PAINT); }, 'Factory paint loaded') },
    ], { alignRight: true });
  }
}
