// Tiny DOM toolkit used by the shell and every app. Each component maps to a C++ widget class.
import { glyph } from './glyphs.js';
import { appIconSVG } from './appIcons.js';
import { OS } from './system.js';

// Native append/prepend/replaceChildren stringify null → "null". Filter empty children so
// conditional UI (cond ? el : null) works everywhere — mirrors the C++ widget tree's addChild(nullptr) no-op.
for (const m of ['append', 'prepend', 'replaceChildren']) {
  const orig = Element.prototype[m];
  Element.prototype[m] = function (...nodes) { return orig.apply(this, nodes.filter((n) => n != null && n !== false)); };
}

const PROPS = new Set(['value', 'checked', 'disabled', 'selected', 'scrollTop', 'indeterminate']);

export function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  if (props) for (const k in props) {
    const v = props[k];
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style') { if (typeof v === 'string') el.style.cssText = v; else for (const s in v) { if (s.startsWith('--')) el.style.setProperty(s, v[s]); else el.style[s] = v[s]; } }
    else if (k === 'html') el.innerHTML = v;
    else if (k === 'text') el.textContent = v;
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'ref') v(el);
    else if (PROPS.has(k)) el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  add(el, kids);
  return el;
}
function add(el, kids) {
  for (const c of kids.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export const clear = (el) => { while (el.firstChild) el.firstChild.remove(); return el; };

export function icon(name, size = 24, cls = '') { const s = h('span', { class: `ic ${cls}` }); s.innerHTML = glyph(name, size); return s; }
export function appIcon(name, size = 96, cls = '') {
  const s = h('span', { class: `app-ico ${cls}`, 'data-ico': name, style: size ? { width: size + 'px', height: size + 'px' } : null });
  s.innerHTML = appIconSVG(name);
  return s;
}

export function button(label, opts = {}) {
  const { variant = 'filled', icon: ic, onClick, small, cls = '', title, disabled } = opts;
  const b = h('button', { class: `btn btn-${variant} ${small ? 'btn-sm' : ''} ${cls}`, title, disabled, onClick });
  if (ic) b.append(icon(ic, small ? 18 : 22));
  if (label) b.append(h('span', null, label));
  return b;
}
export function iconButton(name, onClick, opts = {}) {
  return h('button', { class: `icon-btn ${opts.cls || ''}`, title: opts.title || '', onClick, html: glyph(name, opts.size || 24) });
}

export function toggle(value, onChange) {
  const el = h('button', { class: 'switch', role: 'switch', 'aria-checked': String(!!value) }, h('span', { class: 'knob' }));
  el.value = !!value;
  el.set = (v) => { el.value = !!v; el.setAttribute('aria-checked', String(el.value)); };
  el.addEventListener('click', (e) => { e.stopPropagation(); el.set(!el.value); onChange?.(el.value); });
  return el;
}

export function segmented(options, value, onChange, cls = '') {
  const el = h('div', { class: `seg ${cls}` });
  const btns = options.map((o) => {
    const opt = typeof o === 'object' ? o : { value: o, label: o };
    const b = h('button', { class: 'seg-btn', dataset: { v: String(opt.value) }, onClick: () => { set(opt.value); onChange?.(opt.value); } });
    if (opt.icon) b.append(icon(opt.icon, 18));
    if (opt.label) b.append(h('span', null, opt.label));
    el.append(b); return [opt.value, b];
  });
  const set = (v) => { el.value = v; btns.forEach(([bv, b]) => b.classList.toggle('on', String(bv) === String(v))); };
  set(value); el.set = set;
  return el;
}

export function chips(options, value, onChange) {
  const el = h('div', { class: 'chips' });
  const items = options.map((o) => {
    const opt = typeof o === 'object' ? o : { value: o, label: o };
    const c = h('button', { class: 'chip', onClick: () => { set(opt.value); onChange?.(opt.value); } }, opt.icon ? icon(opt.icon, 16) : null, opt.label);
    el.append(c); return [opt.value, c];
  });
  const set = (v) => { el.value = v; items.forEach(([iv, c]) => c.classList.toggle('on', iv === v)); };
  set(value); el.set = set;
  return el;
}

/** Labelled range slider. fmt(v) → display string. */
export function slider({ label, min = 0, max = 100, step = 1, value = 0, unit = '', fmt, onInput, onChange, cls = '', hint, vertical = false }) {
  // Field-style slider: [ value | unit ]  (====●      ) — pill track, lighter fill, round thumb.
  // The native range input sits invisibly over the track so touch, keyboard and a11y stay native.
  // The value box is an editable field whenever the formatter is linear (typed value maps back).
  const f = (v) => (fmt ? String(fmt(v)) : `${+(+v).toFixed(4)}${unit}`);
  const split = (str) => { const m = /^([+\-−]?\d[\d.,]*)\s*(.*)$/.exec(str); return m ? [m[1], m[2]] : [str, '']; };
  const unitTxt = unit || split(f(max))[1] || split(f(min))[1];
  const pMin = parseFloat(split(f(min))[0].replace('−', '-')), pMax = parseFloat(split(f(max))[0].replace('−', '-'));
  const k = max !== 0 ? pMax / max : 1; // display = value * k  (e.g. 0..1 shown as 0..100 %)
  const linear = Number.isFinite(pMin) && Number.isFinite(pMax) && Math.abs(pMin - min * k) < Math.abs(k * step) + 1e-9;
  const input = h('input', { type: 'range', min, max, step, value, 'aria-label': label || 'Value' });
  const track = h('div', { class: 'sl-track' }, h('div', { class: 'sl-fill' }, h('i', { class: 'sl-thumb' })), input);
  const box = h('input', { class: 'sl-box', type: 'text', inputmode: 'decimal', readOnly: !linear, tabindex: linear ? null : '-1', 'aria-label': (label || 'Value') + ' value' });
  const unitEl = unitTxt ? h('span', { class: 'sl-unit' }, unitTxt) : null;
  const withField = label != null && !vertical;
  const el = h('div', { class: `slider ${withField ? '' : 'bare'} ${vertical ? 'vertical' : ''} ${cls}` },
    label != null ? h('div', { class: 'sl-head' }, h('span', { class: 'sl-label' }, label)) : null,
    withField ? h('div', { class: 'sl-row' }, h('div', { class: 'sl-field' }, box, unitEl), track) : track,
    hint ? h('div', { class: 'sl-hint' }, hint) : null);
  if (!linear) box.readOnly = true;
  const paint = () => {
    const v = +input.value, p = Math.max(0, Math.min(1, (v - min) / (max - min || 1)));
    el.style.setProperty('--pf', p.toFixed(4));
    if (document.activeElement !== box) box.value = split(f(v))[0].replace(/^(\D+)$/, '$1');
    if (vertical) el.dataset.val = f(v);
  };
  const commit = () => {
    const n = parseFloat(box.value.replace('−', '-').replace(',', '.'));
    if (!Number.isFinite(n)) { paint(); return; }
    const raw = Math.max(min, Math.min(max, Math.round((n / k - min) / step) * step + min));
    input.value = raw; paint(); onInput?.(+input.value); onChange?.(+input.value);
  };
  box.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') box.blur(); if (e.key === 'Escape') { paint(); box.blur(); } });
  box.addEventListener('focus', () => { if (linear) box.select(); });
  box.addEventListener('blur', () => { if (linear) commit(); });
  input.addEventListener('input', () => { paint(); onInput?.(+input.value); });
  input.addEventListener('change', () => onChange?.(+input.value));
  // while a finger is on this slider, external sync (live()) must not fight the drag
  input.addEventListener('pointerdown', () => { el._dragging = true; });
  for (const ev of ['pointerup', 'pointercancel', 'change', 'blur']) input.addEventListener(ev, () => { el._dragging = false; });
  box.addEventListener('focus', () => { el._dragging = true; });
  box.addEventListener('blur', () => { el._dragging = false; });
  paint();
  el.input = input;
  el.set = (v) => { input.value = v; paint(); };
  Object.defineProperty(el, 'value', { get: () => +input.value });
  return el;
}

/**
 * Keep a control in sync with shared state: whenever one of `events` fires on the bus, `ctrl.set(get())` runs
 * (skipped while the user is dragging/typing in this very control). Listeners drop themselves once the control
 * has left the DOM, so pages can be rebuilt freely. Works with slider / toggle / segmented / chips.
 *   live(slider({...}), 'settings:brightness', () => OS.settings.get('brightness'))
 */
export function live(ctrl, events, get) {
  let seen = false; const offs = [];
  const upd = () => {
    if (ctrl.isConnected) seen = true; else if (seen) { offs.forEach((f) => f()); return; }
    if (ctrl._dragging) return;
    const v = get();
    if (ctrl.value !== v) ctrl.set(v);
  };
  for (const e of [].concat(events)) offs.push(OS.bus.on(e, upd));
  return ctrl;
}
/** Bind a control to a settings key in both directions' display (writes stay with the caller). */
export const liveSetting = (ctrl, key) => live(ctrl, ['settings:' + key, 'settings:reset'], () => OS.settings.get(key));

/** Big light numeral with dimmed decimals and unit: 78<i>.3</i><small>%</small>. Returns HTML. */
export function numHtml(v, dec = 0, unit = '') {
  if (v == null || Number.isNaN(+v)) return `—${unit ? `<small>${unit}</small>` : ''}`;
  const s = (+v).toFixed(dec), k = s.indexOf('.');
  const int = k < 0 ? s : s.slice(0, k), frac = k < 0 ? '' : s.slice(k);
  return `${int}${frac ? `<i>${frac}</i>` : ''}${unit ? `<small>${unit}</small>` : ''}`;
}
export function bigNum(v, dec = 0, unit = '', cls = '') {
  const el = h('span', { class: `big-num ${cls}`, html: numHtml(v, dec, unit) });
  el.set = (nv, nd = dec, nu = unit) => { el.innerHTML = numHtml(nv, nd, nu); };
  return el;
}

export function row({ icon: ic, appIconName, title, subtitle, trailing, onClick, cls = '' }) {
  return h('div', { class: `row ${onClick ? 'clickable' : ''} ${cls}`, onClick },
    ic ? h('div', { class: 'row-ic' }, icon(ic, 22)) : null,
    appIconName ? appIcon(appIconName, 44, 'row-app') : null,
    h('div', { class: 'row-main' }, h('div', { class: 'row-title' }, title), subtitle ? h('div', { class: 'row-sub' }, subtitle) : null),
    trailing ? h('div', { class: 'row-trail' }, trailing) : null);
}

export function section(title, ...kids) {
  return h('section', { class: 'sect' }, title ? h('h3', { class: 'sect-title' }, title) : null, h('div', { class: 'sect-body' }, ...kids));
}

export function avatar(name, size = 40, color) {
  const hue = [...name].reduce((a, c) => a + c.charCodeAt(0) * 17, 0) % 360;
  const initials = name.split(/[\s_]/).filter(Boolean).slice(0, 2).map((s) => s[0]).join('').toUpperCase();
  return h('span', { class: 'avatar', style: { width: size + 'px', height: size + 'px', fontSize: size * 0.38 + 'px', background: color || `hsl(${hue} 28% 34%)` } }, initials);
}

/** Simple push/pop view stack with slide transitions (Android fragment back stack). */
export class ViewStack {
  constructor(root) { this.root = root; this.stack = []; root.classList.add('vstack'); }
  get depth() { return this.stack.length; }
  get top() { return this.stack[this.stack.length - 1]; }
  push(view, meta = {}) {
    const wrap = h('div', { class: 'vs-page' }, view);
    const prev = this.top;
    this.stack.push({ el: wrap, view, meta });
    this.root.append(wrap);
    if (prev) {
      wrap.classList.add('enter');
      requestAnimationFrame(() => requestAnimationFrame(() => { wrap.classList.remove('enter'); prev.el.classList.add('behind'); }));
    }
    meta.onShow?.();
    return wrap;
  }
  pop() {
    if (this.stack.length <= 1) return false;
    const cur = this.stack.pop(), prev = this.top;
    prev.el.classList.remove('behind');
    cur.el.classList.add('leave');
    cur.meta.onHide?.();
    setTimeout(() => cur.el.remove(), 320);
    prev.meta.onShow?.();
    return true;
  }
  reset(view, meta) { this.stack.forEach((s) => s.el.remove()); this.stack = []; return this.push(view, meta); }
}

export function fmtNum(n) {
  if (n >= 1e6) return (n / 1e6).toFixed(n >= 1e7 ? 0 : 1) + 'M';
  if (n >= 1e3) return (n / 1e3).toFixed(n >= 1e4 ? 0 : 1) + 'K';
  return String(n);
}
export function timeAgo(ts) {
  const s = Math.max(1, Math.round((Date.now() - ts) / 1000));
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  return `${Math.floor(s / 86400)}d`;
}
export function fmtDuration(sec) {
  sec = Math.max(0, Math.round(sec));
  const m = Math.floor(sec / 60), s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}
export function fmtMs(ms) {
  const m = Math.floor(ms / 60000), s = Math.floor((ms % 60000) / 1000), c = Math.floor((ms % 1000) / 10);
  return `${m}:${String(s).padStart(2, '0')}.${String(c).padStart(2, '0')}`;
}
export function cssVar(name, el = document.documentElement) { return getComputedStyle(el).getPropertyValue(name).trim(); }

/** Install Material-style ripple on any element with .rip/.btn/.row.clickable etc. */
export function installRipple(root) {
  root.addEventListener('pointerdown', (e) => {
    const t = e.target.closest('.btn, .icon-btn, .row.clickable, .chip, .seg-btn, .rip, .tile, .nav-btn');
    if (!t || t.disabled || document.documentElement.classList.contains('no-anim')) return;
    const r = t.getBoundingClientRect(), k = r.width / t.offsetWidth || 1;
    const d = Math.max(t.offsetWidth, t.offsetHeight) * 2.2;
    const rip = h('span', { class: 'ripple', style: { width: d + 'px', height: d + 'px', left: (e.clientX - r.left) / k - d / 2 + 'px', top: (e.clientY - r.top) / k - d / 2 + 'px' } });
    if (getComputedStyle(t).position === 'static') t.style.position = 'relative';
    t.append(rip);
    setTimeout(() => rip.remove(), 600);
  });
}
