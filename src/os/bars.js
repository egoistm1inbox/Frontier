// Status bar (top) and system navigation bar (bottom).
import { OS } from './system.js';
import { h, icon, appIcon, clear, fmtDuration } from './ui.js';
import { glyph } from './glyphs.js';

export class StatusBar {
  constructor(root) {
    this.root = root;
    this.left = h('div', { class: 'sb-left' });
    this.pill = h('div', { class: 'sb-pill' });
    this.right = h('div', { class: 'sb-right' });
    root.append(this.left, this.pill, this.right);
    root.addEventListener('click', (e) => { if (!e.target.closest('.sb-pill')) OS.shade.toggle(); });
    let y0 = null;
    root.addEventListener('pointerdown', (e) => { y0 = e.clientY; });
    window.addEventListener('pointermove', (e) => { if (y0 != null && (e.clientY - y0) / OS.scale > 40) { y0 = null; OS.shade.show(); } });
    window.addEventListener('pointerup', () => { y0 = null; });
    this.pill.addEventListener('click', () => this._pillTap?.());
    const r = () => this.render();
    ['settings', 'notifications:changed', 'match:update', 'nav:update', 'comms:update', 'vehicle:telemetry'].forEach((e) => OS.bus.on(e, r));
    setInterval(r, 1000);
    this.render();
  }
  render() {
    const s = OS.settings, now = new Date();
    clear(this.left).append(h('span', { class: 'sb-time' }, s.time(now)), h('span', { class: 'sb-date' }, s.date(now, { weekday: 'short', day: 'numeric', month: 'short' })));
    // dynamic pill: navigation > match > comms
    const nav = OS.services.nav?.state, match = OS.services.match?.state, comms = OS.services.comms;
    clear(this.pill); this.pill.className = 'sb-pill'; this._pillTap = null;
    if (nav?.active && nav.next) {
      this.pill.classList.add('show', 'nav');
      this.pill.append(h('span', { class: 'pill-ic', html: glyph(nav.next.icon, 22) }), h('b', null, s.dist(nav.next.dist)), h('span', null, nav.next.street));
      this._pillTap = () => OS.launch('navigation');
    } else if (match && match.phase !== 'idle') {
      this.pill.classList.add('show', 'match', match.phase);
      const txt = { searching: `Searching · ${fmtDuration(match.searchTime)}`, lobby: `Lobby ${match.players}/${match.maxPlayers} · ${fmtDuration(match.countdown)}`, starting: `Match starting · ${Math.ceil(match.countdown)}`, live: `LIVE · ${match.map} · ${fmtDuration(match.elapsed)}`, results: `Results · P${match.result?.position}` }[match.phase] || match.phase;
      this.pill.append(h('span', { class: 'pill-dot' }), h('span', null, txt));
      this._pillTap = () => OS.launch('gamecenter');
    }
    if (comms?.speaking) {
      this.pill.classList.add('show');
      this.pill.append(h('span', { class: 'pill-sep' }), h('span', { class: 'pill-ic speaking', html: glyph('mic', 18) }), h('span', null, comms.speaking.name));
      if (!this._pillTap) this._pillTap = () => OS.launch('radio');
    }
    const v = OS.services.vehicle?.telemetry;
    const notifs = OS.notifications.list.slice(0, 4).map((n) => appIcon(n.icon, 22, 'sb-notif'));
    clear(this.right).append(...[
      h('span', { class: 'sb-notifs' }, ...notifs),
      s.get('dnd') ? icon('bellOff', 22) : null,
      comms ? h('span', { class: `sb-comms ${comms.selfMuted ? 'muted' : ''}` }, icon(comms.selfMuted ? 'micOff' : 'headset', 20), h('span', null, comms.channel?.short || '')) : null,
      s.get('location') ? icon('location', 20) : null,
      s.get('bluetooth') ? icon('bluetooth', 22) : null,
      s.get('wifi') ? icon('wifi', 22) : null,
      icon('signal', 22),
      v ? h('span', { class: 'sb-temp' }, s.temp(v.outsideTemp)) : null,
      v ? h('span', { class: 'sb-batt' }, icon('battery', 26), h('span', null, Math.round(v.charge) + '%')) : null].filter(Boolean));
  }
}

export class NavBar {
  constructor(root) {
    this.root = root;
    this.pinned = ['navigation', 'radio', 'gamecenter', 'feed'];
    this.leftEl = h('div', { class: 'nb-left' });
    this.centerEl = h('div', { class: 'nb-center' });
    this.rightEl = h('div', { class: 'nb-right' });
    root.append(this.leftEl, this.centerEl, this.rightEl);
    const btn = (name, label, fn) => { const b = h('button', { class: `nav-btn nb-${name}`, title: label, 'aria-label': label, html: glyph(name, 34) }); b.addEventListener('click', () => { OS.audio?.uiSound('tap'); fn(); }); return b; };
    this.centerEl.append(btn('back', 'Back', () => OS.wm.back()), btn('home', 'Home', () => { OS.shade.close(); OS.launcher.closeDrawer(); OS.wm.home(); OS.launcher.goPage(0); }), btn('recents', 'Recent apps', () => { OS.shade.close(); OS.wm.toggleOverview(); }));
    this._buildRight();
    ['wm:changed', 'packages:changed', 'vehicle:config', 'settings'].forEach((e) => OS.bus.on(e, () => this.renderLeft()));
    this.renderLeft();
  }
  renderLeft() {
    const cfg = OS.services.vehicle?.config;
    clear(this.leftEl);
    const veh = h('button', { class: 'nb-veh rip', onClick: () => OS.launch('configurator') },
      icon('drivetrain', 26),
      h('div', { class: 'nb-veh-txt' }, h('b', null, cfg ? cfg.drivetrain.layout : 'AWD'), h('span', null, cfg ? (cfg.gearbox.type === 'manual' ? `M${cfg.gearbox.gears}` : `A${cfg.gearbox.gears}`) : '')));
    this.leftEl.append(veh,
      h('button', { class: 'nb-app nb-drawer rip', title: 'All apps', onClick: () => OS.launcher.toggleDrawer(), html: glyph('apps', 30) }));
    for (const id of this.pinned) {
      if (!OS.packages.isInstalled(id)) continue;
      const pkg = OS.packages.get(id);
      const b = h('button', { class: `nb-app rip ${OS.wm?.fg === id ? 'active' : ''} ${OS.wm?.isRunning(id) ? 'running' : ''}`, title: pkg.name }, appIcon(pkg.icon, 58));
      b.addEventListener('click', () => { OS.shade.close(); OS.launcher.closeDrawer(); if (OS.wm.fg === id) OS.wm.home(); else OS.launch(id, {}, b); });
      this.leftEl.append(b);
    }
  }
  _buildRight() {
    const comms = OS.services.comms;
    const ptt = h('button', { class: 'nb-ptt', title: 'Hold to talk' }, icon('mic', 28), h('span', null, 'PTT'));
    const start = (e) => { e.preventDefault(); ptt.classList.add('on'); comms?.startTransmit(); };
    const stop = () => { if (!ptt.classList.contains('on')) return; ptt.classList.remove('on'); comms?.stopTransmit(); };
    ptt.addEventListener('pointerdown', start); ptt.addEventListener('pointerup', stop); ptt.addEventListener('pointerleave', stop); ptt.addEventListener('pointercancel', stop);
    this.volVal = h('span', { class: 'nb-vol-val' });
    const vol = (d) => { OS.audio.setMaster(Math.max(0, Math.min(1, OS.audio.master + d))); this._vol(); OS.ui.volumeHud(OS.audio.master); };
    this.rightEl.append(ptt,
      h('div', { class: 'nb-vol' },
        h('button', { class: 'nav-btn sm', onClick: () => vol(-0.05), html: glyph('minus', 26) }),
        h('div', { class: 'nb-vol-mid', onClick: () => { OS.audio.toggleMute(); this._vol(); } }, h('span', { class: 'nb-vol-ic' }), this.volVal),
        h('button', { class: 'nav-btn sm', onClick: () => vol(0.05), html: glyph('plus', 26) })));
    this._vol();
    OS.bus.on('audio:master', () => this._vol());
  }
  _vol() {
    const m = OS.audio?.muted ? 0 : OS.audio?.master ?? 0.7;
    this.volVal.textContent = Math.round(m * 100);
    this.rightEl.querySelector('.nb-vol-ic').innerHTML = glyph(m === 0 ? 'volumeOff' : 'volume', 24);
  }
}
