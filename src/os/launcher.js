// Launcher: the home screen is only the clock; apps open from the App grid.
// The App grid opens from the nav-bar grid button or a swipe up on home.
// Long-press an app for its menu; long-press and drag to reorder the grid (order stored under launcher.v4).
import { OS } from './system.js';
import { h, icon, appIcon, clear } from './ui.js';

const DEFAULT_ORDER = ['configurator', 'paint', 'lighting', 'telemetry', 'radio', 'gallery', 'store', 'settings'];

export class Launcher {
  constructor(root, drawerRoot) {
    this.root = root; this.drawerRoot = drawerRoot;
    this.page = 0; this.drawerOpen = false;
    this.order = OS.storage.get('launcher.v4', null)?.order || DEFAULT_ORDER.slice();
    this._normalize();
    this._buildHome();
    this._buildGrid();
    this._bindSwipe();
    OS.bus.on('packages:changed', () => { this._normalize(); this._renderGrid(); });
    OS.bus.on('packages:progress', (p) => this._progress(p));
  }

  // ---- order ------------------------------------------------------------------------
  _normalize() {
    const installed = OS.packages.list().map((p) => p.id);
    const order = this.order.filter((id) => installed.includes(id));
    for (const id of installed) if (!order.includes(id)) order.push(id);
    this.order = order;
    OS.storage.set('launcher.v4', { order });
  }

  // ---- home: clock only ---------------------------------------------------------------
  _buildHome() {
    this.clockTime = h('div', { class: 'hc-time' });
    this.clockDate = h('div', { class: 'hc-date' });
    this.clockMeta = h('div', { class: 'hc-meta' });
    const clock = h('div', { class: 'hp-clock' }, this.clockTime, this.clockDate, this.clockMeta);
    clock.addEventListener('click', () => OS.shade.show());
    this.root.append(h('div', { class: 'home-page first' }, clock));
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
      clear(this.clockMeta).append(h('span', null, icon('sun', 22), S.temp(v.outsideTemp)), h('span', null, icon(v.fuel != null ? 'fuel' : 'battery', 24), `${Math.round(v.charge)}% · ${S.dist(v.range * 1000)}`));
    }
  }

  // ---- window-manager hooks -----------------------------------------------------------
  iconElFor(id) {
    if (!this.drawerOpen) return null;
    return this.drawerRoot.querySelector(`.lc-icon[data-app="${id}"] .app-ico`);
  }
  goPage() { this.page = 0; }
  setBehind(b, overview) {
    this.behind = b;
    this.root.classList.toggle('behind', b && !overview);
    this.root.classList.toggle('dim', !!overview);
    if (b) this.closeDrawer();
    OS.bus.emit('launcher:visible', !b);
  }
  onBack() { if (this.drawerOpen) this.closeDrawer(); }

  // ---- gestures on home -----------------------------------------------------------------
  _bindSwipe() {
    let y0 = null, x0 = 0, dy = 0, dx = 0;
    this.root.addEventListener('pointerdown', (e) => { if (e.target.closest('button, input')) return; y0 = e.clientY; x0 = e.clientX; dy = dx = 0; });
    window.addEventListener('pointermove', (e) => { if (y0 == null) return; dy = (e.clientY - y0) / OS.scale; dx = (e.clientX - x0) / OS.scale; });
    window.addEventListener('pointerup', () => {
      if (y0 == null) return; y0 = null;
      if (Math.abs(dy) < Math.abs(dx)) return;
      if (dy < -120) this.openDrawer(); else if (dy > 120) OS.shade.show();
    });
  }

  // ---- app grid -------------------------------------------------------------------------
  _buildGrid() {
    this.search = h('input', { class: 'drawer-search', placeholder: 'Search apps', oninput: () => this._renderGrid() });
    this.grid = h('div', { class: 'drawer-grid' });
    this.drawerRoot.append(h('div', { class: 'drawer-panel' },
      h('div', { class: 'drawer-handle' }),
      h('div', { class: 'drawer-head' },
        h('div', { class: 'drawer-title' }, 'Apps'),
        h('div', { class: 'drawer-top' }, icon('search', 24), this.search),
        h('button', { class: 'icon-btn drawer-close', title: 'Close', onClick: () => this.closeDrawer() }, icon('close', 26))),
      this.grid));
    let y0 = null;
    this.drawerRoot.addEventListener('pointerdown', (e) => {
      if (e.target.closest('.lc-icon, input, button')) return;
      y0 = e.clientY;
    });
    window.addEventListener('pointermove', (e) => { if (y0 != null && (e.clientY - y0) / OS.scale > 110) { y0 = null; this.closeDrawer(); } });
    window.addEventListener('pointerup', () => { y0 = null; });
    this._renderGrid();
  }
  _renderGrid() {
    const q = this.search.value.trim().toLowerCase();
    const ids = this.order.filter((id) => { const p = OS.packages.get(id); return p && (!q || p.name.toLowerCase().includes(q)); });
    clear(this.grid).append(...ids.map((id) => this._icon(id)));
    if (!ids.length) this.grid.append(h('div', { class: 'drawer-empty' }, `No apps match “${q}”`));
  }
  _icon(id) {
    const pkg = OS.packages.get(id);
    const el = h('button', { class: 'lc-icon', dataset: { app: id }, title: pkg.name }, appIcon(pkg.icon, 0, 'lc-ico'), h('span', { class: 'lc-label' }, pkg.name));
    if (OS.packages.hasUpdate(id)) el.append(h('span', { class: 'lc-badge' }));
    this._bindIcon(el, id);
    return el;
  }
  _bindIcon(el, id) {
    let t = 0, armed = false, start = null, dragging = false, ghost = null, pid = null;
    const reset = () => { clearTimeout(t); ghost?.remove(); ghost = null; el.classList.remove('armed', 'lifted'); this.grid.classList.remove('editing'); this._clearTarget(); armed = dragging = false; start = null; };
    el.addEventListener('pointerdown', (e) => {
      if (e.button > 0) return;
      start = { x: e.clientX, y: e.clientY }; pid = e.pointerId; dragging = false;
      t = setTimeout(() => { armed = true; el.classList.add('armed'); OS.audio.uiSound('toggle'); navigator.vibrate?.(10); }, 420);
    });
    el.addEventListener('pointermove', (e) => {
      if (!start || e.pointerId !== pid) return;
      const d = Math.hypot(e.clientX - start.x, e.clientY - start.y);
      if (!armed && d > 12) { clearTimeout(t); start = null; return; }
      if (armed && !dragging && d > 10 && !this.search.value) {
        dragging = true; el.setPointerCapture(pid);
        const r = OS.stageRect(el);
        ghost = el.cloneNode(true); ghost.classList.add('ghost');
        Object.assign(ghost.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
        OS.stage.append(ghost); el.classList.add('lifted'); this.grid.classList.add('editing');
      }
      if (dragging) {
        ghost.style.transform = `translate(${(e.clientX - start.x) / OS.scale}px, ${(e.clientY - start.y) / OS.scale}px) scale(1.08)`;
        this._clearTarget(); this._iconAt(e.clientX, e.clientY, el)?.classList.add('target');
      }
    });
    el.addEventListener('pointerup', (e) => {
      clearTimeout(t);
      if (dragging) {
        const over = this._iconAt(e.clientX, e.clientY, el);
        if (over) {
          const from = this.order.indexOf(id), to = this.order.indexOf(over.dataset.app);
          this.order.splice(from, 1); this.order.splice(to, 0, id);
          this._normalize();
        }
        reset(); this._renderGrid(); return;
      }
      if (armed) { reset(); this._menu(el, id); return; }
      if (start) {
        start = null; OS.audio.uiSound('tap');
        if (el.classList.contains('installing')) return;
        OS.launch(id, {}, el.querySelector('.app-ico'));
      }
    });
    el.addEventListener('pointercancel', reset);
    el.addEventListener('contextmenu', (e) => { e.preventDefault(); this._menu(el, id); });
  }
  _iconAt(cx, cy, self) {
    return document.elementsFromPoint(cx, cy).map((e) => e.closest?.('.drawer-grid .lc-icon')).find((e) => e && e !== self && !e.classList.contains('ghost'));
  }
  _clearTarget() { this.grid.querySelectorAll('.target').forEach((s) => s.classList.remove('target')); }
  _menu(el, id) {
    const pkg = OS.packages.get(id);
    const items = [
      { label: 'Open', icon: 'forward', onClick: () => OS.launch(id, {}, el.querySelector('.app-ico')) },
      { label: 'App info', icon: 'info', onClick: () => OS.launch('settings', { page: 'appinfo', app: id }) },
    ];
    if (id === 'radio') items.push({ label: OS.services.comms.selfMuted ? 'Unmute mic' : 'Mute mic', icon: 'micOff', onClick: () => OS.services.comms.setSelfMute(!OS.services.comms.selfMuted) });
    if (OS.packages.hasUpdate(id)) items.push({ label: 'Update', icon: 'download', onClick: () => OS.packages.update(id) });
    if (!pkg.system) items.push('-', { label: 'Uninstall', icon: 'trash', danger: true, onClick: async () => { if (await OS.ui.confirm(`Uninstall ${pkg.name}?`, 'The app and all of its data will be removed.', 'Uninstall', true)) { OS.packages.uninstall(id); OS.ui.toast(`${pkg.name} uninstalled`); } } });
    OS.ui.menu(el, items);
  }
  _progress({ id, progress, kind }) {
    if (kind !== 'install') return;
    let el = this.grid.querySelector(`.lc-icon[data-app="${id}"]`);
    if (!el && progress < 1) {
      const pkg = OS.packages.get(id); if (!pkg) return;
      el = h('button', { class: 'lc-icon installing', dataset: { app: id } }, appIcon(pkg.icon, 0, 'lc-ico'), h('span', { class: 'lc-label' }, 'Installing…'), h('span', { class: 'lc-prog' }));
      this.grid.append(el);
    }
    const pr = el?.querySelector('.lc-prog');
    if (pr) pr.style.setProperty('--p', Math.round(progress * 100) + '%');
  }

  toggleDrawer() { this.drawerOpen ? this.closeDrawer() : this.openDrawer(); }
  openDrawer(focus) {
    if (this.drawerOpen) return;
    OS.shade?.close?.();
    if (OS.wm.fg) OS.wm.home();
    this.drawerOpen = true; this.drawerRoot.classList.add('open'); this.root.classList.add('grid-open');
    this.search.value = ''; this._renderGrid();
    OS.bus.emit('launcher:grid', true);
    if (focus) setTimeout(() => this.search.focus(), 200);
    this._rmBack = OS.wm.pushBackHandler(() => { this._rmBack = null; this.closeDrawer(); });
  }
  closeDrawer() {
    if (!this.drawerOpen) return;
    this.drawerOpen = false; this.drawerRoot.classList.remove('open'); this.root.classList.remove('grid-open'); this.search.blur();
    OS.bus.emit('launcher:grid', false);
    if (this._rmBack) { const f = this._rmBack; this._rmBack = null; f(); }
  }
}

