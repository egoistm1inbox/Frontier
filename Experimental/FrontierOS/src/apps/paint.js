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
import { FACTORY_SKINS, skinArt, sameSkin } from './shared/skins.js';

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
const LOOKS = FACTORY_SKINS;
const SPEEDS = [{ v: 0.18, label: '0.5×' }, { v: 0.35, label: '1×' }, { v: 0.8, label: '2×' }];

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
    this.view = new CarView(this.canvas, { mode: 'solid', autoRotate: false, view: 'three', maxDpr: 1.5 });
    this.viewSeg = segmented([{ value: 'three', label: '3/4' }, { value: 'side', label: 'Side' }, { value: 'front', label: 'Front' }, { value: 'rear', label: 'Rear' }, { value: 'top', label: 'Top' }], 'three', (v) => this.view.setView(v), 'pt-views');
    this.studio = segmented([{ value: 'studio', label: 'Studio', icon: 'sun' }, { value: 'night', label: 'Night', icon: 'moon' }], 'studio', (v) => this._env(v));
    this.zoneTag = h('div', { class: 'pt-zonetag' });
    this.costEl = h('div', { class: 'pt-cost' });
    // viewer tools: turntable (with speed) and full screen
    this.spinBtn = h('button', { class: 'pt-tool', title: 'Turntable', onClick: () => this._turntable(!this.spinOn) }, icon('turntable', 22), h('span', null, 'Turntable'));
    this.speedBtn = h('button', { class: 'pt-tool pt-speed', title: 'Turntable speed', onClick: () => this._turntable(true, (this.speedI + 1) % SPEEDS.length) });
    this.fullBtn = h('button', { class: 'pt-tool', title: 'Full screen', onClick: () => this._fullscreen(!this.full) }, icon('fullscreen', 22), h('span', null, 'Full screen'));
    this.libBtn = h('button', { class: 'pt-tool', title: 'Show or hide the skin library', onClick: () => this._setTray(!this.trayOpen) }, icon('palette', 22), h('span', null, 'Skins'));
    this.tools = h('div', { class: 'pt-tools' }, this.libBtn, this.spinBtn, this.speedBtn, this.fullBtn);
    this.dropHint = h('div', { class: 'pt-drophint' }, icon('brush', 26), h('span', null, 'Drop on the car to apply'));
    this.viewer = h('div', { class: 'pt-viewer' }, this.canvas, h('div', { class: 'pt-vtop' }, this.studio, this.viewSeg), this.zoneTag, this.tools, this.dropHint);
    const viewer = this.viewer;
    this.listen('market:changed', () => this._renderSkins());
    this.listen('vehicle:garage', () => this._renderSkins());
    this.listen('wallet:changed', () => this.applyBtn && this._foot());
    if (intent?.look) setTimeout(() => this.onIntent(intent), 300);

    this.zonesEl = h('div', { class: 'pt-zones' });
    this.editor = h('div', { class: 'pt-editor' });
    this.applyBtn = button('Apply paint', { icon: 'brush', onClick: () => this.apply() });
    this.revertBtn = button('Revert', { variant: 'text', icon: 'undo', onClick: () => this.commit(() => { this.draft = clone(this.V.paint); }, 'Reverted') });
    const panel = h('div', { class: 'pt-panel' }, this.zonesEl, this.editor, h('div', { class: 'pt-foot' }, this.costEl, this.revertBtn, this.applyBtn));
    // skin library is its own column on the left; drag ghosts float over the whole body (library → car)
    this.bodyEl = h('div', { class: 'pt-body' }, this._skinTray(), viewer, panel);
    this.root.append(this.bar, this.bodyEl);
    this.ro = new ResizeObserver(() => { this.view.dirty = true; }); this.ro.observe(this.canvas);
    this.listen('settings', () => this._env(this.studio.value));
    this.listen('vehicle:config', () => this.view.setCar(this.V.geo(), this.draft));
    this._env('studio');
    this._refreshCar();
    this.setZone('body');
    this.speedI = this.storageGet('spinSpeed', 1);
    this._turntable(this.storageGet('turntable', false), this.speedI);
  }
  onResume() { this._leaving = false; this.view.start(); }
  onPause() { this.view.stop(); }
  onDestroy() { this.ro?.disconnect(); this._rmFullBack?.(); this.view.destroy(); }
  _looks() { return [...LOOKS, ...(OS.services.market?.ownedLiveries() || []).map((l) => ({ name: l.name, paint: l.paint, bought: true, id: l.id }))]; }
  _applyLook(l) { this.commit(() => { this.draft = { ...clone(DEFAULT_PAINT), ...clone(l.paint), number: clone(l.paint.number || this.draft.number || DEFAULT_PAINT.number), glass: clone(l.paint.glass || this.draft.glass || DEFAULT_PAINT.glass) }; }, `Applied look “${l.name}”`); }
  // ---- skin library (left column): a list of skins with a thumbnail, name and details; drag one onto the car (or tap it) ----
  _skinTray() {
    this.skinTab = this.storageGet('skinTab', 'all');
    this.trayOpen = this.storageGet('trayOpen', true);
    this.skinTabs = segmented([{ value: 'all', label: 'All' }, { value: 'factory', label: 'Factory' }, { value: 'owned', label: 'Owned' }, { value: 'garage', label: 'Garage' }], this.skinTab, (v) => { this.skinTab = v; this.storageSet('skinTab', v); this._renderSkins(); }, 'pt-skintabs');
    this.trayBtn = h('button', { class: 'pt-traytoggle', title: 'Hide the skin library', onClick: () => this._setTray(false) }, icon('close', 20));
    this.skinQuery = '';
    this.skinSearch = h('input', { class: 'pt-libsearch', placeholder: 'Search skins', oninput: () => { this.skinQuery = this.skinSearch.value.trim().toLowerCase(); this._renderSkins(); } });
    this.skinRow = h('div', { class: 'pt-skinlist' });
    this.tray = h('aside', { class: 'pt-lib' },
      h('div', { class: 'pt-libhead' }, h('div', { class: 'pt-traytitle' }, icon('palette', 22), h('b', null, 'Skin library'), this.skinCount = h('span', { class: 'pt-skincount' })), this.trayBtn),
      this.skinTabs,
      h('label', { class: 'pt-libfind' }, icon('search', 18), this.skinSearch),
      this.skinRow,
      h('div', { class: 'pt-libfoot' }, h('span', { class: 'pt-trayhint' }, icon('brush', 16), 'Drag a skin onto the car'),
        button('More', { variant: 'tonal', icon: 'store', small: true, onClick: () => OS.launch('store', { tab: 'liveries' }) })));
    this._setTray(this.trayOpen, true);
    this._renderSkins();
    return this.tray;
  }
  _setTray(open, quiet) {
    this.trayOpen = open; this.tray.classList.toggle('closed', !open); this.libBtn?.classList.toggle('on', open);
    if (!quiet) { this.storageSet('trayOpen', open); if (this.view) this.view.dirty = true; }
  }
  _skins() {
    const owned = (OS.services.market?.ownedLiveries() || []).map((l) => ({ name: l.name, paint: l.paint, kind: 'owned', id: l.id }));
    const garage = (this.V.garage || []).map((g, i) => ({ name: g.name, paint: g.paint, kind: 'garage', id: 'g' + i, ts: g.ts }));
    const factory = LOOKS.map((l) => ({ ...l, kind: 'factory' }));
    const list = { all: [...factory, ...owned, ...garage], factory, owned, garage }[this.skinTab] || factory;
    return this.skinQuery ? list.filter((sk) => sk.name.toLowerCase().includes(this.skinQuery)) : list;
  }
  _renderSkins() {
    if (!this.skinRow) return;
    const list = this._skins(), sc = this.skinRow.scrollTop;
    this.skinCount.textContent = String(list.length);
    const tag = { owned: 'Owned', garage: 'Garage', factory: 'Factory' };
    const LIV = Object.fromEntries(LIVERIES.map((l) => [l.value, l.label]));
    const SW = [['body', 'Body'], ['roof', 'Roof'], ['accent', 'Aero & trim'], ['rims', 'Rims'], ['calipers', 'Calipers']];
    clear(this.skinRow).append(...list.map((sk) => {
      const P = sk.paint, on = sameSkin(P, this.draft);
      const sub = [FIN_LABEL[P.body?.finish], P.livery && P.livery.type !== 'none' ? LIV[P.livery.type] : 'No livery'].filter(Boolean).join(' · ');
      const card = h('div', { class: `pt-skin k-${sk.kind} ${on ? 'on' : ''}`, title: `${sk.name}: drag onto the car or tap to apply` },
        h('div', { class: 'pt-skinart', html: skinArt(P, { glass: this.draft.glass?.color }) }),
        h('div', { class: 'pt-skinmeta' },
          h('div', { class: 'pt-skinname' }, h('b', null, sk.name), h('span', { class: `pt-skintag t-${sk.kind}` }, sk.kind === 'garage' && sk.ts ? timeAgo(sk.ts) : tag[sk.kind])),
          h('span', { class: 'pt-skinsub' }, sub),
          h('div', { class: 'pt-skinsw' }, ...SW.map(([z, l]) => h('i', { title: `${l}: ${FIN_LABEL[P[z]?.finish] || ''}`, class: `f-${P[z]?.finish || 'gloss'}`, style: { '--c': P[z]?.color || 'transparent' } })))),
        h('span', { class: 'pt-skinon' }, icon('check', 16)));
      this._bindSkinDrag(card, sk);
      return card;
    }),
    list.length ? null : h('div', { class: 'pt-skinempty' }, icon(this.skinQuery ? 'search' : this.skinTab === 'garage' ? 'folder' : 'store', 30),
      h('span', null, this.skinQuery ? 'No skins match your search.' : this.skinTab === 'garage' ? 'Save a look to the garage and it shows up here as a skin.' : 'Liveries you buy in the Marketplace show up here.')));
    this.skinRow.scrollTop = sc;
  }
  _markSkins() { if (this.skinRow) { const list = this._skins(); [...this.skinRow.querySelectorAll('.pt-skin')].forEach((el, i) => el.classList.toggle('on', sameSkin(list[i]?.paint, this.draft))); } }
  /** Pointer drag (works with mouse and touch inside the scaled stage): a pull
   *  towards the car (sideways) lifts the skin, up/down scrolls the list; hovering it over the car previews it live, dropping it applies it. */
  _bindSkinDrag(card, sk) {
    let st = null;
    card.addEventListener('pointerdown', (e) => {
      if (e.button > 0) return;
      st = { x: e.clientX, y: e.clientY, sl: this.skinRow.scrollTop, mode: null };
      card.setPointerCapture(e.pointerId);
    });
    card.addEventListener('pointermove', (e) => {
      if (!st) return;
      const k = OS.scale || 1, dx = (e.clientX - st.x) / k, dy = (e.clientY - st.y) / k;
      if (!st.mode && Math.hypot(dx, dy) > 10) st.mode = Math.abs(dy) > Math.abs(dx) * 1.2 ? 'scroll' : 'drag';
      if (st.mode === 'scroll') this.skinRow.scrollTop = st.sl - dy;
      else if (st.mode === 'drag') { if (!this._drag) this._dragStart(card, sk, e); this._dragMove(e); }
    });
    const end = (e, cancel) => {
      if (!st) return;
      const mode = st.mode; st = null;
      if (mode === 'drag') this._dragEnd(e, cancel);
      else if (!mode && !cancel) { this._applyLook(sk); this._splash(null, sk.paint.body.color); }
    };
    card.addEventListener('pointerup', (e) => end(e, false));
    card.addEventListener('pointercancel', (e) => end(e, true));
  }
  _local(e, el = this.bodyEl) { const r = el.getBoundingClientRect(), k = r.width / el.offsetWidth || 1; return [(e.clientX - r.left) / k, (e.clientY - r.top) / k]; }
  _dragStart(card, sk, e) {
    const art = card.querySelector('.pt-skinart').cloneNode(true);
    this._drag = { sk, card, over: false, pre: clone(this.draft), t: 0, ghost: h('div', { class: 'pt-ghost' }, art, h('b', null, sk.name)) };
    card.classList.add('lifted'); this.viewer.classList.add('pt-dragging'); this.bodyEl.append(this._drag.ghost);
    this._wasSpin = this.spinOn; this.view.setTurntable(false);
    OS.audio?.uiSound?.('toggle');
  }
  _overCar(e) {
    const r = this.canvas.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) return false;
    if (this.tray.contains(document.elementFromPoint(e.clientX, e.clientY))) return false;
    const part = this.view.mesh ? this.view.pick(e.clientX, e.clientY) : -1;
    if (part >= 0) return true;
    if (this.view.mesh) return false;
    const nx = (e.clientX - r.left) / r.width - 0.5, ny = (e.clientY - r.top) / r.height - 0.5;   // no mesh yet: the car fills the middle
    return nx * nx / 0.12 + ny * ny / 0.05 < 1;
  }
  _dragMove(e) {
    const D = this._drag; if (!D) return;
    const [x, y] = this._local(e);
    D.ghost.style.transform = `translate(${x}px, ${y}px) translate(-50%, -60%) rotate(${D.over ? 0 : -4}deg) scale(${D.over ? 1.08 : 1})`;
    const now = performance.now(); if (now - D.t < 70) return; D.t = now;   // picking walks the mesh: throttle it
    const over = this._overCar(e);
    if (over === D.over) return;
    D.over = over;
    this.viewer.classList.toggle('pt-drop-on', over); D.ghost.classList.toggle('over', over);
    // live preview on the car while hovering, restored if the skin is pulled away again
    this.draft = over ? { ...clone(D.pre), ...clone(D.sk.paint), number: clone(D.pre.number || DEFAULT_PAINT.number), glass: clone(D.sk.paint.glass || D.pre.glass) } : clone(D.pre);
    this.view.setCar(this.V.geo(), this.draft);
  }
  _dragEnd(e, cancel) {
    const D = this._drag; if (!D) return;
    this._drag = null;
    const over = !cancel && (D.over || this._overCar(e));
    this.draft = clone(D.pre);
    this.viewer.classList.remove('pt-dragging', 'pt-drop-on'); D.card.classList.remove('lifted');
    if (over) {
      D.ghost.classList.add('drop'); setTimeout(() => D.ghost.remove(), 260);
      this._applyLook(D.sk); this._splash(this._local(e, this.viewer), D.sk.paint.body.color);
    } else {
      // fly back to the card it came from
      const r = D.card.getBoundingClientRect(), v = this.bodyEl.getBoundingClientRect(), k = v.width / this.bodyEl.offsetWidth || 1;
      D.ghost.classList.add('back');
      D.ghost.style.transform = `translate(${(r.left + r.width / 2 - v.left) / k}px, ${(r.top + r.height / 2 - v.top) / k}px) translate(-50%, -50%) scale(.6)`;
      setTimeout(() => D.ghost.remove(), 300);
      this._refreshCar();
    }
    if (this._wasSpin) this.view.setTurntable(true, SPEEDS[this.speedI].v);
  }
  /** A burst of paint where the skin landed. */
  _splash(at, color) {
    const r = this.canvas.getBoundingClientRect(), v = this.viewer.getBoundingClientRect(), k = v.width / this.viewer.offsetWidth || 1;
    const [x, y] = at || [(r.left + r.width / 2 - v.left) / k, (r.top + r.height * 0.52 - v.top) / k];
    const s = h('div', { class: 'pt-splash', style: { left: x + 'px', top: y + 'px', '--c': color } });
    this.viewer.append(s); setTimeout(() => s.remove(), 900);
    OS.audio?.uiSound?.('unlock');
  }
  // ---- viewer modes ----
  _turntable(on, speedI = this.speedI ?? 1) {
    this.spinOn = !!on; this.speedI = speedI;
    this.view.setTurntable(this.spinOn, SPEEDS[speedI].v);
    this.spinBtn.classList.toggle('on', this.spinOn); this.speedBtn.textContent = SPEEDS[speedI].label;
    this.speedBtn.classList.toggle('show', this.spinOn);
    this.storageSet('turntable', this.spinOn); this.storageSet('spinSpeed', speedI);
  }
  _fullscreen(on) {
    if (on === !!this.full) return;
    this.full = on; this.root.classList.toggle('pt-full', on);
    clear(this.fullBtn).append(icon(on ? 'fullscreenExit' : 'fullscreen', 22), h('span', null, on ? 'Exit full screen' : 'Full screen'));
    if (on) {
      this._rmFullBack = OS.wm.pushBackHandler(() => { this._rmFullBack = null; this._fullscreen(false); });
    } else if (this._rmFullBack) { const f = this._rmFullBack; this._rmFullBack = null; f(); }
    this.view.dirty = true;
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
      else { this.draft = clone(this.V.paint); this.hist = [clone(this.draft)]; this.hi = 0; this._refreshCar(); this._renderEditor(); this._markSkins(); }   // discard really discards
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
    this._refreshCar(); this._renderEditor(); this._markSkins();
    if (msg) OS.ui.toast(msg);
  }
  undo() { if (this.hi <= 0) return; this.hi--; this.draft = clone(this.hist[this.hi]); this._refreshCar(); this._renderEditor(); this._markSkins(); }
  redo() { if (this.hi >= this.hist.length - 1) return; this.hi++; this.draft = clone(this.hist[this.hi]); this._refreshCar(); this._renderEditor(); this._markSkins(); }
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
