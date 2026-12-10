// Notification manager + heads-up banners + notification shade with quick settings.
import { OS } from './system.js';
import { h, icon, appIcon, clear, timeAgo, slider, live, liveSetting } from './ui.js';

let nid = 1;
export class NotificationManager {
  constructor(headsUpRoot) {
    this.list = [];
    this.hu = headsUpRoot;
    this.muted = new Set(OS.storage.get('notif.muted', []));
  }
  post({ app, title, text, icon: ic, action, actions, silent, ongoing }) {
    if (app && !OS.packages?.get(app)) return null; // source app isn't on this vehicle
    if (this.muted.has(app)) return null;
    const n = { id: nid++, app, title, text, icon: ic || OS.packages.get(app)?.icon || 'settings', action, actions, ts: Date.now(), ongoing };
    this.list.unshift(n);
    if (this.list.length > 40) this.list.pop();
    OS.bus.emit('notifications:changed', this.list);
    if (!silent && !OS.settings.get('dnd') && OS.settings.get('headsUp')) this._headsUp(n);
    if (!silent && !OS.settings.get('dnd')) OS.audio?.uiSound('notify');
    return n.id;
  }
  dismiss(id) { this.list = this.list.filter((n) => n.id !== id); OS.bus.emit('notifications:changed', this.list); }
  clearAll() { this.list = this.list.filter((n) => n.ongoing); OS.bus.emit('notifications:changed', this.list); }
  setMuted(app, muted) { if (muted) this.muted.add(app); else this.muted.delete(app); OS.storage.set('notif.muted', [...this.muted]); }
  activate(n) {
    this.dismiss(n.id);
    OS.shade?.close();
    if (n.action?.app) OS.launch(n.action.app, n.action.intent || {});
  }
  _headsUp(n) {
    const pkg = OS.packages.get(n.app);
    const el = h('div', { class: 'heads-up' },
      appIcon(n.icon, 56),
      h('div', { class: 'hu-main' }, h('div', { class: 'hu-app' }, pkg?.name || n.app, ' · now'), h('div', { class: 'hu-title' }, n.title), n.text ? h('div', { class: 'hu-text' }, n.text) : null),
      n.actions ? h('div', { class: 'hu-actions' }, ...n.actions.map((a) => h('button', { class: 'btn btn-tonal btn-sm', onClick: (e) => { e.stopPropagation(); dismiss(); this.dismiss(n.id); a.onClick?.(); } }, a.label))) : null);
    const dismiss = () => { el.classList.remove('in'); setTimeout(() => el.remove(), 300); };
    el.addEventListener('click', () => { dismiss(); this.activate(n); });
    let y0 = null;
    el.addEventListener('pointerdown', (e) => { y0 = e.clientY; });
    el.addEventListener('pointermove', (e) => { if (y0 != null && e.clientY - y0 < -30) { y0 = null; dismiss(); } });
    clear(this.hu).append(el);
    requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('in')));
    setTimeout(dismiss, 5000);
  }
}

export class Shade {
  constructor(root) {
    this.root = root;
    this.open = false;
    this.panel = h('div', { class: 'shade-panel' });
    root.append(this.panel);
    root.addEventListener('pointerdown', (e) => { if (e.target === root) this.close(); });
    this._build();
    OS.bus.on('notifications:changed', () => this._renderList());
    OS.bus.on('settings', () => this._syncTiles());
    OS.bus.on('comms:update', () => this._syncTiles());
    OS.bus.on('account:changed', () => this._syncTiles());
    setInterval(() => { if (this.open) this._renderHeader(); }, 1000);
  }
  _build() {
    this.header = h('div', { class: 'shade-head' });
    this.tilesEl = h('div', { class: 'qs-tiles' });
    // tap toggles; long-press opens the matching Settings page (Android behaviour)
    const T = (id, label, ic, key, onTap, page) => {
      const tile = h('button', { class: 'tile', dataset: { key: key || '', id } }, h('span', { class: 'tile-ic' }, icon(ic, 26)), h('span', { class: 'tile-text' }, h('span', { class: 'tile-label' }, label), h('span', { class: 'tile-state' })));
      let timer = 0, held = false;
      tile.addEventListener('pointerdown', () => { held = false; clearTimeout(timer); if (page) timer = setTimeout(() => { held = true; OS.audio?.uiSound('tap'); this.openSettings(page); }, 550); });
      ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => tile.addEventListener(ev, () => clearTimeout(timer)));
      tile.addEventListener('click', () => { if (held) { held = false; return; } if (key) OS.settings.set(key, !OS.settings.get(key)); onTap?.(); this._syncTiles(); });
      return tile;
    };
    this.tiles = [
      T('conn', 'Connection', 'connection', null, () => { const A = OS.services.account; if (!A?.signedIn) this.openSettings('profile'); else OS.settings.set('onlineServices', !OS.settings.get('onlineServices')); }, 'network'),
      T('cloud', 'Cloud save', 'cloud', 'cloudSave', null, 'network'), T('dnd', 'Do not disturb', 'bellOff', 'dnd', null, 'notifications'),
      T('comms', 'Comms mute', 'micOff', null, () => { const c = OS.services.comms; c.setSelfMute(!c.selfMuted); }, 'sound'),
      T('night', 'Night light', 'moon', 'nightLight', null, 'display'), T('loc', 'Location', 'location', 'location', null, 'network'),
      T('eco', 'Eco mode', 'leaf', 'ecoMode', null, 'display'), T('theme', 'Day theme', 'sun', null, () => OS.settings.set('theme', OS.settings.get('theme') === 'day' ? 'midnight' : 'day'), 'display'),
      T('vwall', 'Car wallpaper', 'car', null, () => OS.settings.set('homeWall', OS.settings.get('homeWall') === 'vehicle' ? 'image' : 'vehicle'), 'style'),
      T('sounds', 'System sounds', 'volume', 'uiSounds', null, 'sound'), T('heads', 'Banners', 'bell', 'headsUp', null, 'notifications'),
      T('lock', 'Lock screen', 'lock', 'lockScreen', null, 'profile'),
    ];
    this.tilesEl.append(...this.tiles);
    this.bright = liveSetting(slider({ label: null, min: 0.3, max: 1, step: 0.01, value: OS.settings.get('brightness'), onInput: (v) => OS.settings.set('brightness', v), cls: 'qs-bright' }), 'brightness');
    this.volume = live(slider({ label: null, min: 0, max: 1, step: 0.01, value: OS.audio?.master ?? 0.7, onInput: (v) => OS.audio?.setMaster(v), cls: 'qs-vol' }), 'audio:master', () => (OS.audio?.muted ? 0 : OS.audio?.master ?? 0.7));
    this.listEl = h('div', { class: 'notif-list' });
    this.vehEl = h('div', { class: 'sh-veh' });
    // Settings shortcuts: jump straight to a Settings page from the control centre
    const SC = [['network', 'Connection', 'connection'], ['profile', 'Account', 'person'], ['display', 'Display', 'sun'], ['style', 'Wallpaper', 'palette'], ['sound', 'Sound', 'volume'], ['notifications', 'Alerts', 'bell'], ['units', 'Units', 'globe'], ['system', 'System', 'info']];
    this.setEl = h('div', { class: 'qs-set' },
      h('div', { class: 'qs-set-h' }, h('span', { class: 'qs-set-ic' }, icon('cog', 22)), h('b', null, 'Settings'), h('span', { class: 'sh-spacer' }),
        h('button', { class: 'qs-set-all', onClick: () => this.openSettings() }, 'All settings', icon('forward', 18))),
      h('div', { class: 'qs-set-grid' }, ...SC.map(([page, label, ic]) => h('button', { class: 'qs-set-b', onClick: () => this.openSettings(page) }, h('span', { class: 'qs-set-bi' }, icon(ic, 26)), h('span', null, label)))));
    const sl = (ic, label, el) => h('div', { class: 'qs-sl' }, h('div', { class: 'qs-sl-h' }, icon(ic, 22), h('span', null, label)), el);
    this.panel.append(
      this.header,
      h('div', { class: 'sh-body' },
        h('div', { class: 'sh-col left' },
          this.tilesEl,
          h('div', { class: 'qs-sliders' }, sl('sun', 'Brightness', this.bright), sl('volume', 'Volume', this.volume)),
          this.setEl,
          this.vehEl),
        h('div', { class: 'sh-col right' },
          h('div', { class: 'notif-head' }, h('span', null, 'Notifications'), h('button', { class: 'btn btn-text btn-sm', onClick: () => OS.notifications.clearAll() }, 'Clear all')),
          this.listEl)),
      h('div', { class: 'shade-grip' }));
    this._renderHeader(); this._syncTiles(); this._renderList();
    // drag up anywhere on the panel (outside controls) to close; the panel follows the finger
    let y0 = null, dy = 0;
    this.panel.addEventListener('pointerdown', (e) => { if (!this.open || e.target.closest('input,button,.notif,.sl-track')) return; y0 = e.clientY; dy = 0; });
    window.addEventListener('pointermove', (e) => {
      if (y0 == null) return;
      dy = Math.min(0, (e.clientY - y0) / OS.scale);
      if (dy < -6) { this.root.classList.add('dragging'); this.panel.style.transform = `translateY(${dy}px)`; }
    });
    window.addEventListener('pointerup', () => {
      if (y0 == null) return; y0 = null;
      this.root.classList.remove('dragging'); this.panel.style.transform = '';
      if (dy < -140) this.close();
    });
  }
  // Pull-down from the status bar: the panel tracks the finger, then settles open or closed.
  drag(dy) {
    if (this.open) return;
    if (!this.dragging) { this.dragging = true; this._renderHeader(); this._syncTiles(); this._renderList(); this.volume.set(OS.audio?.master ?? 0.7); this.root.classList.add('dragging'); document.body.classList.add('shade-open'); }
    const H = 1080, y = Math.max(0, Math.min(H, dy * 1.25));
    this.panel.style.transform = `translateY(${y - H}px)`;
    this.root.style.setProperty('--pull', (y / H).toFixed(3));
  }
  release(dy) {
    if (!this.dragging) return;
    this.dragging = false; this.root.classList.remove('dragging'); this.panel.style.transform = ''; this.root.style.removeProperty('--pull');
    if (dy > 140) this.show(); else document.body.classList.remove('shade-open');
  }
  _renderHeader() {
    const s = OS.settings;
    const v = OS.services.vehicle?.telemetry;
    clear(this.header).append(
      h('div', { class: 'sh-time' }, s.time()),
      h('div', { class: 'sh-date' }, h('b', null, s.date()), v ? h('span', null, `${s.temp(v.outsideTemp)} outside`) : null),
      h('div', { class: 'sh-spacer' }),
      h('button', { class: 'sh-settings', title: 'Settings', onClick: () => this.openSettings() }, icon('cog', 26), h('span', null, 'Settings')));
  }
  /** Close the control centre and open Settings (optionally on a page). */
  openSettings(page) { this.close(); OS.launch('settings', page ? { page } : undefined); }
  _syncTiles() {
    const s = OS.settings;
    for (const t of this.tiles) {
      const key = t.dataset.key;
      let on;
      if (key) on = !!s.get(key);
      else if (t.dataset.id === 'comms') on = !!OS.services.comms?.selfMuted;
      else if (t.dataset.id === 'conn') {
        // Connection tile: online when signed in with online services on
        const A = OS.services.account; on = !!A?.online;
        t.classList.toggle('on', on);
        t.querySelector('.tile-state').textContent = !A?.signedIn ? 'Sign in' : on ? `Online · ${A.ping()} ms` : 'Offline';
        t.querySelector('.tile-ic').innerHTML = icon(on ? 'connection' : 'connectionOff', 26).outerHTML;
        continue;
      }
      else if (t.dataset.id === 'vwall') on = s.get('homeWall') === 'vehicle';
      else on = s.get('theme') === 'day';
      t.classList.toggle('on', on);
      t.querySelector('.tile-state').textContent = on ? 'On' : 'Off';
    }
    this.bright?.set(s.get('brightness'));
    this._renderVehicle();
  }
  _renderVehicle() {
    const v = OS.services.vehicle?.telemetry; if (!v || !this.vehEl) return;
    const S = OS.settings, item = (k, val, unit) => h('div', { class: 'sh-vi' }, h('span', { class: 'kv-k' }, k), h('b', { class: 'big-num' }, val, unit ? h('small', null, unit) : null));
    clear(this.vehEl).append(
      item(v.fuel != null ? 'Fuel' : 'Battery', Math.round(v.charge), '%'),
      item('Range', S.dist(v.range * 1000).split(' ')[0], S.dist(v.range * 1000).split(' ')[1]),
      item('Cabin', S.temp(Math.round(v.cabinTemp ?? 21)).replace(/°.*/, ''), S.temp(Math.round(v.cabinTemp ?? 21)).replace(/^-?\d+/, '')),
      item('Tyres', S.pressure(v.tires?.[0]?.pressure ?? 230, false), S.pressureUnitLabel()));
  }
  _renderList() {
    const list = OS.notifications.list;
    clear(this.listEl);
    if (!list.length) { this.listEl.append(h('div', { class: 'notif-empty' }, 'No notifications')); return; }
    for (const n of list) {
      const pkg = OS.packages.get(n.app);
      const el = h('div', { class: 'notif' },
        appIcon(n.icon, 48),
        h('div', { class: 'notif-main' }, h('div', { class: 'notif-app' }, `${pkg?.name || n.app} · ${timeAgo(n.ts)}`), h('div', { class: 'notif-title' }, n.title), n.text ? h('div', { class: 'notif-text' }, n.text) : null),
        n.ongoing ? null : h('button', { class: 'icon-btn notif-x', onClick: (e) => { e.stopPropagation(); el.classList.add('swipe'); setTimeout(() => OS.notifications.dismiss(n.id), 200); } }, icon('close', 20)));
      el.addEventListener('click', () => OS.notifications.activate(n));
      // swipe sideways to dismiss
      let x0 = null;
      el.addEventListener('pointerdown', (e) => { x0 = e.clientX; });
      el.addEventListener('pointermove', (e) => { if (x0 == null || n.ongoing) return; const dx = (e.clientX - x0) / OS.scale; el.style.transform = `translateX(${dx}px)`; el.style.opacity = String(1 - Math.abs(dx) / 400); if (Math.abs(dx) > 220) { x0 = null; OS.notifications.dismiss(n.id); } });
      el.addEventListener('pointerup', () => { x0 = null; el.style.transform = ''; el.style.opacity = ''; });
      this.listEl.append(el);
    }
  }
  toggle() { this.open ? this.close() : this.show(); }
  show() {
    if (this.open) return;
    this.open = true; this._renderHeader(); this._syncTiles(); this._renderList();
    this.volume.set(OS.audio?.master ?? 0.7);
    this.root.classList.add('open'); document.body.classList.add('shade-open');
    this._rmBack = OS.wm.pushBackHandler(() => { this._rmBack = null; this.close(); });
    OS.bus.emit('shade', true);
  }
  close() {
    if (!this.open) return;
    this.open = false; this.root.classList.remove('open'); document.body.classList.remove('shade-open');
    if (this._rmBack) { const f = this._rmBack; this._rmBack = null; f(); }
    OS.bus.emit('shade', false);
  }
}
