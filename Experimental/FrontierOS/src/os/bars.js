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
    // Tap toggles the control centre; dragging pulls it down with the finger.
    let y0 = null, dy = 0, dragged = false;
    root.addEventListener('click', (e) => { if (dragged) { dragged = false; return; } if (!e.target.closest('.sb-pill')) OS.shade.toggle(); });
    root.addEventListener('pointerdown', (e) => { if (e.target.closest('.sb-pill')) return; y0 = e.clientY; dy = 0; dragged = false; });
    window.addEventListener('pointermove', (e) => { if (y0 == null) return; dy = (e.clientY - y0) / OS.scale; if (dy > 8) { dragged = true; OS.shade.drag(dy); } });
    window.addEventListener('pointerup', () => { if (y0 == null) return; y0 = null; if (dragged) OS.shade.release(dy); setTimeout(() => { dragged = false; }, 0); });
    this.pill.addEventListener('click', () => this._pillTap?.());
    const r = () => this.render();
    ['settings', 'notifications:changed', 'match:update', 'nav:update', 'comms:update', 'vehicle:telemetry', 'account:changed'].forEach((e) => OS.bus.on(e, r));
    setInterval(r, 1000);
    this.render();
  }
  render() {
    const s = OS.settings, now = new Date();
    clear(this.left).append(h('span', { class: 'sb-time' }, s.time(now)));
    // dynamic pill: navigation > match > comms
    const nav = OS.services.nav?.state, match = OS.services.match?.state, comms = OS.services.comms;
    clear(this.pill); this.pill.className = 'sb-pill'; this._pillTap = null;
    if (nav?.active && nav.next) {
      this.pill.classList.add('show', 'nav');
      this.pill.append(h('span', { class: 'pill-ic', html: glyph(nav.next.icon, 22) }), h('b', null, s.dist(nav.next.dist)), h('span', null, nav.next.street));
      this._pillTap = () => OS.packages.get('navigation') && OS.launch('navigation');
    } else if (match && match.phase !== 'idle') {
      this.pill.classList.add('show', 'match', match.phase);
      const txt = { searching: `Searching · ${fmtDuration(match.searchTime)}`, lobby: `Lobby ${match.players}/${match.maxPlayers} · ${fmtDuration(match.countdown)}`, starting: `Match starting · ${Math.ceil(match.countdown)}`, live: `LIVE · ${match.map} · ${fmtDuration(match.elapsed)}`, results: `Results · P${match.result?.position}` }[match.phase] || match.phase;
      this.pill.append(h('span', { class: 'pill-dot' }), h('span', null, txt));
      this._pillTap = () => OS.packages.get('gamecenter') && OS.launch('gamecenter');
    }
    if (comms?.speaking) {
      this.pill.classList.add('show');
      this.pill.append(h('span', { class: 'pill-sep' }), h('span', { class: 'pill-ic speaking', html: glyph('mic', 18) }), h('span', null, comms.speaking.name));
      if (!this._pillTap) this._pillTap = () => OS.launch('radio');
    }
    const v = OS.services.vehicle?.telemetry, acc = OS.services.account;
    const notifs = OS.notifications.list.slice(0, 3).map((n) => appIcon(n.icon, 20, 'sb-notif'));
    const more = OS.notifications.list.length > 3 ? h('span', { class: 'sb-more' }) : null;
    clear(this.right).append(...[
      h('span', { class: 'sb-notifs' }, ...notifs, more),
      s.get('dnd') ? icon('bellOff', 22) : null,
      comms?.selfMuted ? icon('micOff', 22) : null,
      // cloud save (only while signed in) and the online-services connection
      acc?.signedIn && s.get('cloudSave') ? h('span', { class: `sb-ic ${acc.online ? '' : 'dim'}`, title: acc.online ? 'Cloud save on' : 'Cloud save paused (offline)', html: glyph(acc.online ? 'cloudCheck' : 'cloudOff', 22) }) : null,
      acc ? h('span', { class: `sb-ic sb-conn ${acc.status}`, title: { online: `Connected · ${acc.session?.displayName}`, offline: 'Offline mode', signedOut: 'Not signed in' }[acc.status], html: glyph(acc.online ? 'connection' : 'connectionOff', 22) }) : null,
      icon('signal', 22),
      v ? h('span', { class: 'sb-batt' }, h('span', null, Math.round(v.charge) + '%'), icon(v.fuel != null ? 'fuel' : 'battery', v.fuel != null ? 22 : 26)) : null].filter(Boolean));
  }
}

export class NavBar {
  constructor(root) {
    this.root = root;
    this.leftEl = h('div', { class: 'nb-left' });
    this.centerEl = h('div', { class: 'nb-center' });
    this.rightEl = h('div', { class: 'nb-right' });
    root.append(this.leftEl, this.centerEl, this.rightEl);
    const btn = (name, label, fn) => { const b = h('button', { class: `nav-btn nb-${name}`, title: label, 'aria-label': label, html: glyph(name, 34) }); b.addEventListener('click', () => { OS.audio?.uiSound('tap'); fn(); }); return b; };
    // App grid · Recents · Home · Back
    this.appsBtn = btn('apps', 'App grid', () => { OS.shade.close(); OS.launcher.toggleDrawer(); });
    OS.bus.on('launcher:grid', (open) => this.appsBtn.classList.toggle('on', open));
    this.centerEl.append(
      this.appsBtn,
      btn('navRecents', 'Recent apps', () => { OS.shade.close(); OS.wm.toggleOverview(); }),
      btn('navHome', 'Home', () => { OS.shade.close(); OS.launcher.closeDrawer(); OS.wm.home(); OS.launcher.goPage(0); }),
      btn('navBack', 'Back', () => OS.wm.back()));
    this._buildRight();
  }
  renderLeft() {}
  _buildRight() {
    const comms = OS.services.comms;
    const ptt = h('button', { class: 'nav-btn sm nb-ptt', title: 'Hold to talk (team radio)', html: glyph('mic', 28) });
    const start = (e) => { e.preventDefault(); ptt.classList.add('on'); comms?.startTransmit(); };
    const stop = () => { if (!ptt.classList.contains('on')) return; ptt.classList.remove('on'); comms?.stopTransmit(); };
    ptt.addEventListener('pointerdown', start); ptt.addEventListener('pointerup', stop); ptt.addEventListener('pointerleave', stop); ptt.addEventListener('pointercancel', stop);
    this.volVal = h('span', { class: 'nb-vol-val' });
    this.volIc = h('button', { class: 'nav-btn sm', title: 'Mute', onClick: () => { OS.audio.toggleMute(); this._vol(); } });
    const vol = (d) => { OS.audio.setMaster(Math.max(0, Math.min(1, OS.audio.master + d))); this._vol(); OS.ui.volumeHud(OS.audio.master); };
    this.rightEl.append(ptt, h('div', { class: 'nb-cap' },
      h('button', { class: 'nav-btn sm', title: 'Volume down', onClick: () => vol(-0.05), html: glyph('minus', 26) }),
      this.volIc, this.volVal,
      h('button', { class: 'nav-btn sm', title: 'Volume up', onClick: () => vol(0.05), html: glyph('plus', 26) })));
    this._vol();
    OS.bus.on('audio:master', () => this._vol());
  }
  _vol() {
    const m = OS.audio?.muted ? 0 : OS.audio?.master ?? 0.7;
    this.volVal.textContent = Math.round(m * 100);
    this.volIc.innerHTML = glyph(m === 0 ? 'volumeOff' : 'volume', 26);
  }
}
