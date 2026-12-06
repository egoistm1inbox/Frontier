// Launcher: home pages with widgets + icon grids, drag-to-rearrange, app drawer, page swiping.
import { OS } from './system.js';
import { h, icon, appIcon, clear } from './ui.js';
import { ClockWidget, VehicleWidget, MatchWidget, CommsWidget, NavWidget, EngineWidget, GameWidget } from './widgets.js';

const SLOTS = 12; // 4 x 3 per page

export class Launcher {
  constructor(root, drawerRoot) {
    this.root = root; this.drawerRoot = drawerRoot;
    this.page = 0;
    this.track = h('div', { class: 'home-track' });
    this.dots = h('div', { class: 'home-dots' });
    root.append(this.track, this.dots);
    this.layout = OS.storage.get('launcher.pages', null);
    this._normalize();
    this.widgets = {
      clock: new ClockWidget(), vehicle: new VehicleWidget(), match: new MatchWidget(), comms: new CommsWidget(),
      nav: new NavWidget(), engine: new EngineWidget(), game: new GameWidget(),
    };
    this.grids = [];
    this._buildPages();
    this._buildDrawer();
    this._bindSwipe();
    OS.bus.on('packages:changed', () => { this._normalize(); this._renderGrids(); this._renderDrawer(); });
    OS.bus.on('packages:progress', (p) => this._progress(p));
    this.goPage(0, true);
  }
  _normalize() {
    const installed = OS.packages.list().map((p) => p.id);
    let pages = this.layout && this.layout.length ? this.layout.map((p) => p.slice(0, SLOTS)) : [[...installed.filter((id) => id !== 'telemetry').slice(0, SLOTS)], ['telemetry']];
    pages = pages.map((p) => { const a = p.map((id) => (id && installed.includes(id) ? id : null)); while (a.length < SLOTS) a.push(null); return a; });
    while (pages.length < 2) pages.push(Array(SLOTS).fill(null));
    const placed = new Set(pages.flat().filter(Boolean));
    for (const id of installed) if (!placed.has(id)) {
      let done = false;
      for (const p of pages) { const i = p.indexOf(null); if (i >= 0) { p[i] = id; done = true; break; } }
      if (!done) { const np = Array(SLOTS).fill(null); np[0] = id; pages.push(np); }
    }
    this.layout = pages;
    OS.storage.set('launcher.pages', pages);
  }
  _buildPages() {
    const W = this.widgets;
    const mkGrid = (pi) => { const g = h('div', { class: 'icon-grid', dataset: { page: pi } }); this.grids[pi] = g; return g; };
    const p0 = h('div', { class: 'home-page' },
      h('div', { class: 'hp-col left' }, W.clock.el, W.vehicle.el),
      mkGrid(0),
      h('div', { class: 'hp-col right' }, W.match.el, W.comms.el));
    const p1 = h('div', { class: 'home-page' },
      h('div', { class: 'hp-col left wide' }, W.nav.el),
      mkGrid(1),
      h('div', { class: 'hp-col right' }, W.engine.el, W.game.el));
    this.pages = [p0, p1];
    for (let i = 2; i < this.layout.length; i++) this.pages.push(h('div', { class: 'home-page grid-only' }, mkGrid(i)));
    this.track.append(...this.pages);
    this._renderGrids();
    this._renderDots();
  }
  _renderDots() {
    clear(this.dots).append(...this.pages.map((_, i) => h('button', { class: `dot ${i === this.page ? 'on' : ''}`, onClick: () => this.goPage(i) })));
  }
  _renderGrids() {
    while (this.grids.length < this.layout.length) { const i = this.grids.length; const g = h('div', { class: 'icon-grid', dataset: { page: i } }); this.grids.push(g); const p = h('div', { class: 'home-page grid-only' }, g); this.pages.push(p); this.track.append(p); this._renderDots(); }
    this.layout.forEach((ids, pi) => {
      const g = this.grids[pi]; clear(g);
      ids.forEach((id, si) => {
        const slot = h('div', { class: 'slot', dataset: { page: pi, slot: si } });
        if (id) slot.append(this._icon(id));
        g.append(slot);
      });
    });
  }
  _icon(id) {
    const pkg = OS.packages.get(id);
    const el = h('button', { class: 'lc-icon', dataset: { app: id } }, appIcon(pkg.icon, 0, 'lc-ico'), h('span', { class: 'lc-label' }, pkg.name));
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
    return page === this.page ? el : null;
  }
  goPage(i, instant) {
    this.page = Math.max(0, Math.min(this.pages.length - 1, i));
    this.track.classList.toggle('instant', !!instant);
    this.track.style.transform = `translateX(${-this.page * 1920}px)`;
    this._renderDots();
    this._syncWidgets();
  }
  _syncWidgets() {
    const vis = !this.behind;
    if (vis && this.page === 0) this.widgets.vehicle.start(); else this.widgets.vehicle.stop();
    if (vis && this.page === 1) this.widgets.nav.start(); else this.widgets.nav.stop();
    OS.bus.emit('launcher:visible', vis);
  }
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
      if (dragging) { this._drop(id, e.clientX, e.clientY); ghost?.remove(); el.classList.remove('lifted', 'armed'); this.root.classList.remove('editing'); dragging = false; armed = false; start = null; return; }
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
    else if (x > 1860 && this.page < this.pages.length - 1) this._edgeT = setTimeout(() => this.goPage(this.page + 1), 550);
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
    let fp = -1, fs = -1;
    this.layout.forEach((p, pi) => { const i = p.indexOf(id); if (i >= 0) { fp = pi; fs = i; } });
    if (fp < 0) return;
    const other = this.layout[tp][ts];
    this.layout[tp][ts] = id; this.layout[fp][fs] = other;
    OS.storage.set('launcher.pages', this.layout);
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
      if (e.target.closest('.lc-icon, button, input, .widget canvas, .widget')) { if (!e.target.closest('.home-page') || e.target.closest('button, input, .widget')) return; }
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
      h('div', { class: 'drawer-top' }, icon('search', 24), this.search, h('button', { class: 'btn btn-text', onClick: () => { this.closeDrawer(); OS.launch('store'); } }, icon('store', 20), 'Get more apps')),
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
  openDrawer() {
    if (this.drawerOpen) return;
    if (OS.wm.fg) OS.wm.home();
    this.drawerOpen = true; this.drawerRoot.classList.add('open'); this.search.value = ''; this._renderDrawer();
    this._rmBack = OS.wm.pushBackHandler(() => { this._rmBack = null; this.closeDrawer(); });
  }
  closeDrawer() {
    if (!this.drawerOpen) return;
    this.drawerOpen = false; this.drawerRoot.classList.remove('open'); this.search.blur();
    if (this._rmBack) { const f = this._rmBack; this._rmBack = null; f(); }
  }
}
