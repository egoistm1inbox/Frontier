// Launcher: minimal One UI-style home — clock + a few large icons on page 1, extra icon pages,
// a separate dock, long-press drag-to-rearrange (grid <-> dock), app drawer and page swiping.
import { OS } from './system.js';
import { h, icon, appIcon, clear } from './ui.js';

const FIRST = 8, PAGE = 12, DOCK = 5; // page 1: 4x2 beside the clock; other pages: 6x2; dock: 5
const DEFAULT_DOCK = ['navigation', 'radio', 'gamecenter', 'store', 'settings'];

export class Launcher {
  constructor(root, drawerRoot) {
    this.root = root; this.drawerRoot = drawerRoot;
    this.page = 0;
    this.track = h('div', { class: 'home-track' });
    this.dots = h('div', { class: 'home-dots' });
    this.dockEl = h('div', { class: 'dock' });
    root.append(this.track, this.dots, this.dockEl);
    const st = OS.storage.get('launcher.v2', null);
    this.layout = st?.pages || null; this.dock = st?.dock || null;
    this._normalize();
    this.grids = [];
    this._buildPages();
    this._buildDrawer();
    this._bindSwipe();
    OS.bus.on('packages:changed', () => { this._normalize(); this._renderGrids(); this._renderDrawer(); });
    OS.bus.on('packages:progress', (p) => this._progress(p));
    this.goPage(0, true);
  }
  _size(pi) { return pi === 0 ? FIRST : PAGE; }
  _list(pi) { return pi === -1 ? this.dock : this.layout[pi]; }
  _save() { OS.storage.set('launcher.v2', { pages: this.layout, dock: this.dock }); }
  _normalize() {
    const installed = OS.packages.list().map((p) => p.id);
    const ok = (id) => (id && installed.includes(id) ? id : null);
    let dock = (this.dock || DEFAULT_DOCK).map(ok);
    while (dock.length < DOCK) dock.push(null);
    dock = dock.slice(0, DOCK);
    const inDock = new Set(dock.filter(Boolean));
    let pages = this.layout && this.layout.length ? this.layout : [installed.filter((id) => !inDock.has(id)).slice(0, FIRST)];
    pages = pages.map((p, pi) => { const a = p.slice(0, this._size(pi)).map((id) => (inDock.has(id) ? null : ok(id))); while (a.length < this._size(pi)) a.push(null); return a; });
    const placed = new Set([...pages.flat(), ...dock].filter(Boolean));
    for (const id of installed) if (!placed.has(id)) {
      let done = false;
      for (const p of pages) { const i = p.indexOf(null); if (i >= 0) { p[i] = id; done = true; break; } }
      if (!done) { const np = Array(PAGE).fill(null); np[0] = id; pages.push(np); }
    }
    // drop trailing empty pages (keep the first)
    while (pages.length > 1 && pages[pages.length - 1].every((x) => !x)) pages.pop();
    this.layout = pages; this.dock = dock;
    this._save();
  }
  _buildPages() {
    this.clockTime = h('div', { class: 'hc-time' });
    this.clockDate = h('div', { class: 'hc-date' });
    this.clockMeta = h('div', { class: 'hc-meta' });
    const search = h('button', { class: 'hc-search', onClick: () => this.openDrawer(true) }, icon('search', 28), h('span', null, 'Search'), h('i', { class: 'hc-search-mic' }, icon('mic', 26)));
    const clock = h('div', { class: 'hp-clock' }, this.clockTime, this.clockDate, this.clockMeta, search);
    clock.addEventListener('click', (e) => { if (!e.target.closest('.hc-search')) OS.shade.show(); });
    this.grids = [h('div', { class: 'icon-grid g4', dataset: { page: 0 } })];
    this.pages = [h('div', { class: 'home-page first' }, clock, this.grids[0])];
    this.track.append(...this.pages);
    this._renderGrids();
    this._tickClock();
    setInterval(() => this._tickClock(), 1000);
    ['settings', 'vehicle:telemetry'].forEach((e) => OS.bus.on(e, () => this._tickClock(true)));
  }
  _tickClock(meta) {
    const S = OS.settings, now = new Date();
    const t = S.time(now); if (this.clockTime.textContent !== t) this.clockTime.textContent = t;
    const d = S.date(now, { weekday: 'short', day: 'numeric', month: 'long' }); if (this.clockDate.textContent !== d) this.clockDate.textContent = d;
    const v = OS.services.vehicle?.telemetry;
    if (v && (meta || !this.clockMeta.childElementCount || now.getSeconds() % 10 === 0)) {
      clear(this.clockMeta).append(h('span', null, icon('sun', 22), S.temp(v.outsideTemp)), h('span', null, icon('battery', 24), `${Math.round(v.charge)}% · ${S.dist(v.range * 1000)}`));
    }
  }
  _renderDots() {
    this.dots.style.display = this.pages.length > 1 ? '' : 'none';
    clear(this.dots).append(...this.pages.map((_, i) => h('button', { class: `dot ${i === this.page ? 'on' : ''}`, onClick: () => this.goPage(i) })));
  }
  _renderGrids() {
    // grow / shrink extra pages to match layout
    while (this.grids.length < this.layout.length) { const i = this.grids.length; const g = h('div', { class: 'icon-grid g6', dataset: { page: i } }); this.grids.push(g); const p = h('div', { class: 'home-page grid-only' }, g); this.pages.push(p); this.track.append(p); }
    while (this.grids.length > this.layout.length) { this.grids.pop(); this.pages.pop().remove(); }
    if (this.page >= this.pages.length) this.goPage(this.pages.length - 1, true);
    this._renderDots();
    const fill = (g, ids, pi) => { clear(g); ids.forEach((id, si) => { const slot = h('div', { class: 'slot', dataset: { page: pi, slot: si } }); if (id) slot.append(this._icon(id, pi === -1)); g.append(slot); }); };
    this.layout.forEach((ids, pi) => fill(this.grids[pi], ids, pi));
    fill(this.dockEl, this.dock, -1);
  }
  _icon(id, docked) {
    const pkg = OS.packages.get(id);
    const el = h('button', { class: `lc-icon ${docked ? 'docked' : ''}`, dataset: { app: id }, title: pkg.name }, appIcon(pkg.icon, 0, 'lc-ico'), docked ? null : h('span', { class: 'lc-label' }, pkg.name));
    if (OS.packages.hasUpdate(id)) el.append(h('span', { class: 'lc-badge' }));
    this._bindIcon(el, id);
    return el;
  }
  _progress({ id, progress, kind }) {
    if (kind !== 'install') return;
    let el = this.root.querySelector(`.lc-icon[data-app="${id}"]`);
    if (!el && progress < 1) {
      // placeholder while downloading
      const pi = this.layout.findIndex((p) => p.includes(null));
      const page = pi >= 0 ? pi : this.layout.length - 1, si = this.layout[page].indexOf(null);
      const slot = this.grids[page]?.querySelector(`.slot[data-slot="${si}"]`);
      if (!slot) return;
      const pkg = OS.packages.get(id);
      el = h('button', { class: 'lc-icon installing', dataset: { app: id } }, appIcon(pkg.icon, 0, 'lc-ico'), h('span', { class: 'lc-label' }, 'Installing…'), h('span', { class: 'lc-prog' }));
      slot.append(el);
    }
    const pr = el?.querySelector('.lc-prog');
    if (pr) pr.style.setProperty('--p', Math.round(progress * 100) + '%');
  }
  iconElFor(id) {
    const el = this.root.querySelector(`.lc-icon[data-app="${id}"] .app-ico`);
    if (!el) return null;
    const page = +el.closest('.slot')?.dataset.page;
    return page === -1 || page === this.page ? el : null;
  }
  goPage(i, instant) {
    this.page = Math.max(0, Math.min(this.pages.length - 1, i));
    this.track.classList.toggle('instant', !!instant);
    this.track.style.transform = `translateX(${-this.page * 1920}px)`;
    this._renderDots();
    if (!instant) this._syncWidgets();
  }
  _syncWidgets() { OS.bus.emit('launcher:visible', !this.behind); }
  setBehind(b, overview) {
    this.behind = b;
    this.root.classList.toggle('behind', b && !overview);
    this.root.classList.toggle('dim', !!overview);
    if (b) this.closeDrawer();
    this._syncWidgets();
  }
  onBack() { if (this.drawerOpen) this.closeDrawer(); else this.goPage(0); }

  // ---- icon interactions -----------------------------------------------------
  _bindIcon(el, id) {
    let t = 0, armed = false, start = null, dragging = false, ghost = null, pid = null;
    const cancel = () => { clearTimeout(t); armed = false; el.classList.remove('armed'); };
    el.addEventListener('pointerdown', (e) => {
      if (e.button > 0) return;
      start = { x: e.clientX, y: e.clientY }; pid = e.pointerId; dragging = false;
      t = setTimeout(() => { armed = true; el.classList.add('armed'); OS.audio.uiSound('toggle'); navigator.vibrate?.(10); }, 420);
    });
    el.addEventListener('pointermove', (e) => {
      if (!start || e.pointerId !== pid) return;
      const d = Math.hypot(e.clientX - start.x, e.clientY - start.y);
      if (!armed && d > 12) { cancel(); start = null; return; }
      if (armed && !dragging && d > 10) {
        dragging = true; el.setPointerCapture(pid);
        const r = OS.stageRect(el);
        ghost = el.cloneNode(true); ghost.classList.add('ghost');
        Object.assign(ghost.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
        OS.stage.append(ghost); el.classList.add('lifted');
        this.root.classList.add('editing');
        this._dragOrigin = { x: r.left, y: r.top };
      }
      if (dragging) {
        const dx = (e.clientX - start.x) / OS.scale, dy = (e.clientY - start.y) / OS.scale;
        ghost.style.transform = `translate(${dx}px, ${dy}px) scale(1.1)`;
        this._hoverEdge(e.clientX);
        this._markTarget(e.clientX, e.clientY);
      }
    });
    el.addEventListener('pointerup', (e) => {
      clearTimeout(t);
      if (dragging) { this._drop(id, e.clientX, e.clientY); this._normalize(); this._renderGrids(); ghost?.remove(); el.classList.remove('lifted', 'armed'); this.root.classList.remove('editing'); dragging = false; armed = false; start = null; return; }
      if (armed) { cancel(); start = null; this._menu(el, id); return; }
      if (start) { start = null; OS.audio.uiSound('tap'); if (!el.classList.contains('installing')) OS.launch(id, {}, el.querySelector('.app-ico')); }
    });
    el.addEventListener('pointercancel', () => { cancel(); ghost?.remove(); el.classList.remove('lifted'); this.root.classList.remove('editing'); dragging = false; start = null; });
    el.addEventListener('contextmenu', (e) => { e.preventDefault(); this._menu(el, id); });
  }
  _hoverEdge(cx) {
    const s = OS.stage.getBoundingClientRect(), x = (cx - s.left) / OS.scale;
    clearTimeout(this._edgeT);
    if (x < 60 && this.page > 0) this._edgeT = setTimeout(() => this.goPage(this.page - 1), 550);
    else if (x > 1860) this._edgeT = setTimeout(() => { if (this.page === this.pages.length - 1) { this.layout.push(Array(PAGE).fill(null)); this._renderGrids(); } this.goPage(this.page + 1); }, 550);
  }
  _slotAt(cx, cy) {
    const els = document.elementsFromPoint(cx, cy);
    return els.find((e) => e.classList?.contains('slot') && !e.closest('.ghost'));
  }
  _markTarget(cx, cy) {
    this.root.querySelectorAll('.slot.target').forEach((s) => s.classList.remove('target'));
    this._slotAt(cx, cy)?.classList.add('target');
  }
  _drop(id, cx, cy) {
    clearTimeout(this._edgeT);
    this.root.querySelectorAll('.slot.target').forEach((s) => s.classList.remove('target'));
    const slot = this._slotAt(cx, cy); if (!slot) return;
    const tp = +slot.dataset.page, ts = +slot.dataset.slot;
    let fp = null, fs = -1;
    [-1, ...this.layout.keys()].forEach((pi) => { const i = this._list(pi).indexOf(id); if (i >= 0) { fp = pi; fs = i; } });
    if (fp == null) return;
    const other = this._list(tp)[ts];
    this._list(tp)[ts] = id; this._list(fp)[fs] = other;
    // dragging onto the last page edge creates a new page
    this._save();
    this._renderGrids();
  }
  _menu(el, id) {
    const pkg = OS.packages.get(id);
    const items = [
      { label: 'Open', icon: 'forward', onClick: () => OS.launch(id, {}, el.querySelector('.app-ico')) },
      { label: 'App info', icon: 'info', onClick: () => OS.launch('settings', { page: 'appinfo', app: id }) },
    ];
    if (id === 'navigation') items.push({ label: 'Navigate home', icon: 'home2', onClick: () => OS.launch('navigation', { navigateTo: 'home' }) });
    if (id === 'gamecenter') items.push({ label: 'Find match', icon: 'search', onClick: () => OS.services.match.find('ranked') });
    if (id === 'radio') items.push({ label: OS.services.comms.selfMuted ? 'Unmute mic' : 'Mute mic', icon: 'micOff', onClick: () => OS.services.comms.setSelfMute(!OS.services.comms.selfMuted) });
    if (OS.packages.hasUpdate(id)) items.push({ label: 'Update', icon: 'download', onClick: () => OS.packages.update(id) });
    if (!pkg.system) items.push('-', { label: 'Uninstall', icon: 'trash', danger: true, onClick: async () => { if (await OS.ui.confirm(`Uninstall ${pkg.name}?`, 'The app and all of its data will be removed.', 'Uninstall', true)) { OS.packages.uninstall(id); OS.ui.toast(`${pkg.name} uninstalled`); } } });
    OS.ui.menu(el, items);
  }

  // ---- page swipe / gestures ----------------------------------------------
  _bindSwipe() {
    let x0 = null, y0 = 0, dx = 0, dy = 0, axis = null;
    this.root.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button, input, .dock')) return;
      x0 = e.clientX; y0 = e.clientY; dx = dy = 0; axis = null;
    });
    window.addEventListener('pointermove', (e) => {
      if (x0 == null) return;
      dx = (e.clientX - x0) / OS.scale; dy = (e.clientY - y0) / OS.scale;
      if (!axis && Math.hypot(dx, dy) > 12) axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
      if (axis === 'x') { this.track.classList.add('instant'); this.track.style.transform = `translateX(${-this.page * 1920 + dx}px)`; }
    });
    window.addEventListener('pointerup', () => {
      if (x0 == null) return; x0 = null;
      if (axis === 'x') { if (dx < -160) this.goPage(this.page + 1); else if (dx > 160) this.goPage(this.page - 1); else this.goPage(this.page); }
      else if (axis === 'y') { if (dy < -120) this.openDrawer(); else if (dy > 120) OS.shade.show(); }
    });
    this.root.addEventListener('wheel', (e) => {
      if (Math.abs(e.deltaX) > 30 && Math.abs(e.deltaX) > Math.abs(e.deltaY)) { const now = Date.now(); if (now - (this._wt || 0) > 500) { this._wt = now; this.goPage(this.page + (e.deltaX > 0 ? 1 : -1)); } }
    }, { passive: true });
  }

  // ---- drawer -----------------------------------------------------------------
  _buildDrawer() {
    this.search = h('input', { class: 'drawer-search', placeholder: 'Search apps', oninput: () => this._renderDrawer() });
    this.drawerGrid = h('div', { class: 'drawer-grid' });
    this.drawerRoot.append(h('div', { class: 'drawer-panel' },
      h('div', { class: 'drawer-handle' }),
      h('div', { class: 'drawer-top' }, icon('search', 26), this.search, h('button', { class: 'icon-btn', title: 'Get more apps', onClick: () => { this.closeDrawer(); OS.launch('store'); } }, icon('store', 24))),
      this.drawerGrid));
    this.drawerRoot.addEventListener('pointerdown', (e) => { if (e.target === this.drawerRoot) this.closeDrawer(); });
    let y0 = null;
    this.drawerRoot.addEventListener('pointerdown', (e) => { if (e.target.closest('.drawer-handle, .drawer-top')) y0 = e.clientY; });
    window.addEventListener('pointermove', (e) => { if (y0 != null && (e.clientY - y0) / OS.scale > 100) { y0 = null; this.closeDrawer(); } });
    window.addEventListener('pointerup', () => { y0 = null; });
    this._renderDrawer();
  }
  _renderDrawer() {
    const q = this.search.value.trim().toLowerCase();
    const apps = OS.packages.list().filter((p) => !q || p.name.toLowerCase().includes(q)).sort((a, b) => a.name.localeCompare(b.name));
    clear(this.drawerGrid).append(...apps.map((p) => {
      const b = h('button', { class: 'lc-icon', dataset: { app: p.id } }, appIcon(p.icon, 0, 'lc-ico'), h('span', { class: 'lc-label' }, p.name));
      b.addEventListener('click', () => { this.closeDrawer(); OS.launch(p.id, {}, b.querySelector('.app-ico')); });
      b.addEventListener('contextmenu', (e) => { e.preventDefault(); this._menu(b, p.id); });
      let t; b.addEventListener('pointerdown', () => { t = setTimeout(() => this._menu(b, p.id), 500); }); b.addEventListener('pointerup', () => clearTimeout(t)); b.addEventListener('pointerleave', () => clearTimeout(t));
      return b;
    }));
    if (!apps.length) this.drawerGrid.append(h('div', { class: 'drawer-empty' }, `No apps match “${q}”`));
  }
  toggleDrawer() { this.drawerOpen ? this.closeDrawer() : this.openDrawer(); }
  openDrawer(focus) {
    if (this.drawerOpen) return;
    if (OS.wm.fg) OS.wm.home();
    this.drawerOpen = true; this.drawerRoot.classList.add('open'); this.search.value = ''; this._renderDrawer();
    if (focus) setTimeout(() => this.search.focus(), 200);
    this._rmBack = OS.wm.pushBackHandler(() => { this._rmBack = null; this.closeDrawer(); });
  }
  closeDrawer() {
    if (!this.drawerOpen) return;
    this.drawerOpen = false; this.drawerRoot.classList.remove('open'); this.search.blur();
    if (this._rmBack) { const f = this._rmBack; this._rmBack = null; f(); }
  }
}
