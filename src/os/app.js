// Base class for all Frontier apps (Android Activity equivalent).
// Lifecycle: constructor → onCreate(intent) → onResume() ⇄ onPause() → onDestroy()
import { OS } from './system.js';
import { h } from './ui.js';

export class App {
  constructor(pkg) {
    this.pkg = pkg;
    this.id = pkg.id;
    this.root = h('div', { class: `app app-${pkg.id}` });
    this.resumed = false;
    this._offs = [];
    this._timers = [];
    this._loops = new Set();
    this._raf = 0;
  }
  // ---- lifecycle hooks (override) ----
  onCreate(intent) {}
  onResume() {}
  onPause() {}
  onDestroy() {}
  onIntent(intent) {}
  /** Return true when the back press was consumed in-app. */
  onBack() { return false; }

  // ---- helpers ----
  /** Subscribe to a bus event; auto-unsubscribed on destroy. */
  listen(evt, fn) { this._offs.push(OS.bus.on(evt, fn)); }
  /** setInterval that only fires while the app is in the foreground (unless always=true). */
  every(ms, fn, always = false) { const t = setInterval(() => { if (always || this.resumed) fn(); }, ms); this._timers.push(t); return t; }
  /** Per-frame callback active while resumed. Returns remover. */
  loop(fn) { this._loops.add(fn); if (this.resumed) this._startLoop(); return () => this._loops.delete(fn); }
  storageGet(k, d) { return OS.storage.get(`app.${this.id}.${k}`, d); }
  storageSet(k, v) { OS.storage.set(`app.${this.id}.${k}`, v); }
  toast(msg) { OS.ui.toast(msg); }

  _startLoop() {
    if (this._raf) return;
    let last = performance.now();
    const tick = (now) => {
      const dt = Math.min(0.1, (now - last) / 1000); last = now;
      for (const f of this._loops) { try { f(dt, now); } catch (e) { console.error(e); } }
      this._raf = this.resumed && this._loops.size ? requestAnimationFrame(tick) : 0;
    };
    this._raf = requestAnimationFrame(tick);
  }
  _resume() { if (this.resumed) return; this.resumed = true; this.onResume(); if (this._loops.size) this._startLoop(); }
  _pause() { if (!this.resumed) return; this.resumed = false; cancelAnimationFrame(this._raf); this._raf = 0; this.onPause(); }
  _destroy() {
    this._pause();
    this._offs.forEach((f) => f()); this._timers.forEach((t) => clearInterval(t));
    this._loops.clear();
    try { this.onDestroy(); } catch (e) { console.error(e); }
    this.root.remove();
  }
}

/** Standard app top bar: back button (when depth>1), title, subtitle, actions. */
export function appBar({ title, subtitle, onBack, actions = [], cls = '' }) {
  const back = h('button', { class: 'icon-btn appbar-back', onClick: onBack, html: '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>' });
  const t = h('div', { class: 'appbar-title' }, title);
  const s = h('div', { class: 'appbar-sub' }, subtitle || '');
  const bar = h('header', { class: `appbar ${cls}` }, back, h('div', { class: 'appbar-titles' }, t, s), h('div', { class: 'appbar-actions' }, ...actions));
  bar.setTitle = (x, sub) => { t.textContent = x; if (sub !== undefined) s.textContent = sub; };
  bar.showBack = (v) => back.classList.toggle('show', !!v);
  return bar;
}

/** Load an app's stylesheet once (src/css/apps/<id>.css). */
export function useCss(id) {
  if (document.querySelector(`link[data-app-css="${id}"]`)) return;
  const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = `src/css/apps/${id}.css`; l.dataset.appCss = id;
  document.head.append(l);
}
