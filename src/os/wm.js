// Window manager: app lifecycle, launch/home/back/recents (overview) transitions.
import { OS } from './system.js';
import { h, appIcon, icon } from './ui.js';

export class WindowManager {
  constructor(layer, overviewUi) {
    this.layer = layer;
    this.ovUi = overviewUi;
    this.running = new Map(); // id -> { app, win, lastUsed }
    this.fg = null;
    this.mode = 'home';
    this.z = 10;
    this.backHandlers = [];
    this.ovScroll = 0;
    this._buildOverviewUi();
  }
  get foreground() { return this.fg ? this.running.get(this.fg)?.app : null; }
  pushBackHandler(fn) { this.backHandlers.push(fn); return () => { const i = this.backHandlers.indexOf(fn); if (i >= 0) this.backHandlers.splice(i, 1); }; }
  _emit() { OS.bus.emit('wm:changed', { foreground: this.fg, mode: this.mode }); }
  _dur(ms) { return OS.settings.animMs(ms); }

  async open(id, intent = {}, originEl) {
    if (this.mode === 'overview') this._exitOverview(false);
    const pkg = OS.packages.get(id);
    if (!pkg || !OS.packages.isInstalled(id)) { OS.ui.toast('App not installed'); return null; }
    let rec = this.running.get(id);
    const prev = this.fg && this.fg !== id ? this.running.get(this.fg) : null;
    let fresh = false;
    if (!rec) {
      fresh = true;
      const win = h('div', { class: 'window', dataset: { app: id } });
      const content = h('div', { class: 'win-content' });
      const splash = h('div', { class: 'win-splash' }, appIcon(pkg.icon, 168, 'splash-ico'));
      const shield = h('div', { class: 'win-shield' },
        h('div', { class: 'win-label' }, appIcon(pkg.icon, 64), h('span', null, pkg.name)),
        h('button', { class: 'win-close', onClick: (e) => { e.stopPropagation(); this._dismissCard(id); } }, icon('close', 40)));
      win.append(content, splash, shield);
      this.layer.append(win);
      rec = { app: null, win, content, splash, shield, lastUsed: Date.now() };
      this.running.set(id, rec);
      this._bindCard(id, rec);
    }
    rec.lastUsed = Date.now();
    rec.win.classList.remove('hidden', 'closing');
    rec.win.style.zIndex = ++this.z;
    rec.win.style.transform = '';
    this.fg = id; this.mode = 'app';
    OS.launcher?.setBehind(true);
    this._emit();
    const anim = this._animateOpen(rec.win, originEl, fresh);
    if (fresh) {
      try {
        const mod = await pkg.load();
        const AppClass = mod.default;
        const app = new AppClass(pkg);
        rec.app = app;
        rec.content.append(app.root);
        app.onCreate(intent);
      } catch (e) {
        console.error(`[wm] failed to start ${id}`, e);
        OS.ui.toast(`${pkg.name} has stopped`);
        this.running.delete(id); rec.win.remove(); this.fg = null; this.mode = 'home'; OS.launcher?.setBehind(false); this._emit();
        return null;
      }
      setTimeout(() => rec.splash.classList.add('gone'), this._dur(fresh ? 260 : 0));
    } else if (intent && Object.keys(intent).length) rec.app?.onIntent(intent);
    if (prev) { prev.app?._pause(); }
    await anim;
    if (prev && this.fg !== prev.app?.id) prev.win.classList.add('hidden');
    if (this.fg === id) rec.app?._resume();
    return rec.app;
  }

  _animateOpen(win, originEl, fresh) {
    const d = this._dur(fresh ? 420 : 340);
    if (!d) return Promise.resolve();
    let from = { transform: 'translateY(40px) scale(0.92)', opacity: 0 };
    if (originEl && originEl.isConnected) {
      const r = OS.stageRect(originEl), L = OS.stageRect(this.layer);
      const sx = r.width / L.width, sy = r.height / L.height;
      from = { transform: `translate(${r.left - L.left}px, ${r.top - L.top}px) scale(${sx}, ${sy})`, opacity: 0.2, borderRadius: '120px' };
    }
    return win.animate([{ ...from, transformOrigin: '0 0' }, { transform: 'none', opacity: 1, borderRadius: '0px', transformOrigin: '0 0' }], { duration: d, easing: 'cubic-bezier(.2,.85,.25,1)' }).finished.catch(() => {});
  }

  /** Leave the foreground app. The Home button lands on the home screen; Back or closing an app
   *  (`{ grid: true }`) lands on the App grid, so the user is one tap from the next app. */
  home({ grid = false } = {}) {
    if (this.mode === 'overview') this._exitOverview(false);
    const rec = this.fg ? this.running.get(this.fg) : null;
    this.fg = null; this.mode = 'home';
    OS.launcher?.setBehind(false);
    if (grid && rec) OS.launcher?.openDrawer();   // opened first so the window can shrink into its grid icon
    this._emit();
    if (!rec) return;
    rec.app?._pause();
    const d = this._dur(320);
    const target = OS.launcher?.iconElFor(rec.app?.id || rec.win.dataset.app);
    let to = { transform: 'translateY(60px) scale(0.86)', opacity: 0 };
    if (target) {
      const r = OS.stageRect(target), L = OS.stageRect(this.layer);
      to = { transform: `translate(${r.left - L.left}px, ${r.top - L.top}px) scale(${r.width / L.width}, ${r.height / L.height})`, opacity: 0, borderRadius: '120px' };
    }
    if (!d) { rec.win.classList.add('hidden'); return; }
    rec.win.animate([{ transform: 'none', opacity: 1, transformOrigin: '0 0' }, { ...to, transformOrigin: '0 0' }], { duration: d, easing: 'cubic-bezier(.4,0,.2,1)' }).finished.then(() => { if (this.fg !== rec.win.dataset.app) rec.win.classList.add('hidden'); }).catch(() => {});
  }

  back() {
    if (this.backHandlers.length) { const fn = this.backHandlers.pop(); fn(); return; }
    if (this.mode === 'overview') { this._exitOverview(true); return; }
    const app = this.foreground;
    if (app) { if (!app.onBack()) this.home({ grid: true }); return; }
    OS.launcher?.onBack();
  }

  close(id) {
    const rec = this.running.get(id); if (!rec) return;
    rec.app?._destroy();
    rec.win.remove();
    this.running.delete(id);
    if (this.fg === id) {
      this.fg = null; this.mode = this.mode === 'overview' ? 'overview' : 'home'; OS.launcher?.setBehind(this.mode === 'overview');
      if (this.mode === 'home') OS.launcher?.openDrawer();   // an app that closes itself returns to the App grid
    }
    if (this.mode === 'overview') this._layoutOverview();
    this._emit();
  }
  closeAll() { [...this.running.keys()].forEach((id) => this.close(id)); }
  isRunning(id) { return this.running.has(id); }

  // ---- Overview / recents ---------------------------------------------------
  _buildOverviewUi() {
    this.ovEmpty = h('div', { class: 'ov-empty' }, icon('recents', 56), h('div', null, 'No recent apps'));
    this.ovClear = h('button', { class: 'btn btn-tonal ov-clear', onClick: () => { this._clearAll(); } }, 'Clear all');
    this.ovUi.append(this.ovEmpty, this.ovClear);
    this.ovUi.addEventListener('click', (e) => { if (e.target === this.ovUi) this._exitOverview(true); });
    this.ovUi.addEventListener('wheel', (e) => { if (this.mode !== 'overview') return; this.ovScroll = Math.max(0, this.ovScroll + (e.deltaX || e.deltaY)); this._layoutOverview(); }, { passive: true });
    let sx = null, s0 = 0;
    this.ovUi.addEventListener('pointerdown', (e) => { if (e.target !== this.ovUi) return; sx = e.clientX; s0 = this.ovScroll; });
    window.addEventListener('pointermove', (e) => { if (sx == null || this.mode !== 'overview') return; this.ovScroll = Math.max(0, s0 + (e.clientX - sx) / OS.scale); this._layoutOverview(true); });
    window.addEventListener('pointerup', () => { sx = null; });
  }
  toggleOverview() { if (this.mode === 'overview') this._exitOverview(true); else this.overview(); }
  overview() {
    if (this.mode === 'overview') return;
    this._ovPrevFg = this.fg;
    if (this.fg) this.running.get(this.fg)?.app?._pause();
    this.mode = 'overview'; this.ovScroll = 0;
    this.layer.classList.add('overview');
    this.ovUi.classList.add('show');
    OS.launcher?.setBehind(true, true);
    this._layoutOverview();
    this._emit();
  }
  _sorted() { return [...this.running.entries()].sort((a, b) => b[1].lastUsed - a[1].lastUsed); }
  _layoutOverview(instant = false) {
    const list = this._sorted();
    const L = { w: this.layer.offsetWidth, h: this.layer.offsetHeight };
    const s = 0.46, cw = L.w * s, ch = L.h * s, gap = 60;
    this.ovEmpty.style.display = list.length ? 'none' : '';
    this.ovClear.style.display = list.length ? '' : 'none';
    const maxScroll = Math.max(0, (list.length - 1) * (cw + gap));
    this.ovScroll = Math.min(this.ovScroll, maxScroll);
    list.forEach(([, rec], i) => {
      const cx = L.w / 2 - i * (cw + gap) + this.ovScroll;
      rec.win.classList.remove('hidden');
      rec.win.classList.toggle('instant', instant);
      rec.win.style.transform = `translate(${cx - cw / 2}px, ${(L.h - ch) / 2 - 10}px) scale(${s})`;
      rec.win.style.zIndex = 100 - i;
    });
  }
  _exitOverview(restore) {
    if (this.mode !== 'overview') return;
    this.layer.classList.remove('overview');
    this.ovUi.classList.remove('show');
    for (const [id, rec] of this.running) { rec.win.style.transform = ''; rec.win.classList.remove('instant'); if (!(restore && id === this._ovPrevFg)) rec.win.classList.add('hidden'); }
    if (restore && this._ovPrevFg && this.running.has(this._ovPrevFg)) {
      const rec = this.running.get(this._ovPrevFg);
      this.fg = this._ovPrevFg; this.mode = 'app'; rec.win.style.zIndex = ++this.z; rec.app?._resume(); OS.launcher?.setBehind(true);
    } else { this.fg = null; this.mode = 'home'; OS.launcher?.setBehind(false); }
    this._emit();
  }
  _clearAll() {
    const recs = [...this.running.values()];
    recs.forEach((r, i) => r.win.animate([{ opacity: 1 }, { opacity: 0, transform: r.win.style.transform + ' translateY(-400px)' }], { duration: this._dur(260) + i * 40, fill: 'forwards' }));
    setTimeout(() => { this.closeAll(); this._exitOverview(false); }, this._dur(300) + recs.length * 40);
  }
  _dismissCard(id) {
    const rec = this.running.get(id); if (!rec) return;
    rec.win.animate([{ opacity: 1 }, { opacity: 0, transform: rec.win.style.transform + ' translateY(-500px)' }], { duration: this._dur(240), fill: 'forwards' }).finished.then(() => this.close(id));
  }
  _bindCard(id, rec) {
    let y0 = null, x0 = 0, dy = 0, moved = false;
    rec.shield.addEventListener('pointerdown', (e) => { if (this.mode !== 'overview') return; y0 = e.clientY; x0 = e.clientX; dy = 0; moved = false; rec.shield.setPointerCapture(e.pointerId); });
    rec.shield.addEventListener('pointermove', (e) => {
      if (y0 == null) return;
      dy = (e.clientY - y0) / OS.scale; const dx = (e.clientX - x0) / OS.scale;
      if (Math.abs(dy) > 8 || Math.abs(dx) > 8) moved = true;
      if (dy < 0 && Math.abs(dy) > Math.abs(dx)) { rec.win.classList.add('instant'); rec.win.style.translate = `0 ${dy}px`; rec.win.style.opacity = String(1 + dy / 600); }
    });
    rec.shield.addEventListener('pointerup', () => {
      if (y0 == null) return; y0 = null;
      rec.win.classList.remove('instant'); rec.win.style.translate = ''; rec.win.style.opacity = '';
      if (dy < -180) { this._dismissCard(id); return; }
      if (!moved) { this._exitOverviewTo(id); }
    });
  }
  _exitOverviewTo(id) {
    this.layer.classList.remove('overview'); this.ovUi.classList.remove('show');
    for (const [rid, rec] of this.running) { if (rid !== id) { rec.win.classList.add('hidden'); } rec.win.style.transform = ''; }
    const rec = this.running.get(id);
    this.mode = 'app'; this.fg = id; rec.lastUsed = Date.now(); rec.win.style.zIndex = ++this.z;
    OS.launcher?.setBehind(true);
    rec.app?._resume();
    this._emit();
  }
}
