// Home-screen widgets (Android AppWidget equivalents). Each exposes .el and reacts to bus events.
import { OS } from './system.js';
import { h, icon, appIcon, clear, avatar, fmtDuration, button } from './ui.js';
import { glyph } from './glyphs.js';
import { CarView } from '../gfx/carView.js';
import { MapView } from '../gfx/mapView.js';
import { MODES } from '../services/match.js';
import { ENGINES } from '../services/audio.js';

function panel(title, sub, onOpen, ...kids) {
  return h('div', { class: 'widget brk' },
    h('div', { class: 'w-head', onClick: onOpen }, h('span', { class: 'w-title' }, title), h('span', { class: 'w-sub' }, sub || ''), onOpen ? h('span', { class: 'w-open', html: glyph('forward', 20) }) : null),
    ...kids);
}

export class ClockWidget {
  constructor() {
    this.time = h('div', { class: 'cw-time' }); this.date = h('div', { class: 'cw-date' }); this.meta = h('div', { class: 'cw-meta' });
    this.el = h('div', { class: 'widget clock-w' }, this.time, this.date, this.meta);
    this.render(); setInterval(() => this.render(), 1000);
    OS.bus.on('settings', () => this.render());
  }
  render() {
    const s = OS.settings, d = new Date(), t = OS.services.vehicle.telemetry;
    const hr = d.getHours(), greet = hr < 12 ? 'Good morning' : hr < 18 ? 'Good afternoon' : 'Good evening';
    this.time.textContent = s.time(d).replace(/ (AM|PM)/, '');
    this.date.textContent = `${greet}, ${s.get('driverName')} · ${s.date(d, { weekday: 'short', day: 'numeric', month: 'long' })}`;
    clear(this.meta).append(
      h('span', null, icon('sun', 18), s.temp(t.outsideTemp)),
      h('span', null, icon('bolt', 18), `${Math.round(t.charge)}% · ${s.dist(t.range * 1000)}`),
      h('span', null, icon('gauge', 18), `${s.dist(t.odometer * 1000).replace(/\.\d/, '')}`));
  }
}

export class VehicleWidget {
  constructor() {
    this.canvas = h('canvas', { class: 'vw-canvas' });
    this.tires = [0, 1, 2, 3].map((i) => h('div', { class: `vw-tire t${i}` }));
    this.summary = h('div', { class: 'vw-summary' });
    this.modeBtn = h('button', { class: 'icon-btn vw-mode', title: 'X-ray', onClick: (e) => { e.stopPropagation(); this.view.setMode(this.view.mode === 'xray' ? 'solid' : 'xray'); this.view.setHighlight(this.view.mode === 'xray' ? 'drivetrain' : 'overview'); this.modeBtn.classList.toggle('on', this.view.mode === 'xray'); } }, icon('eye', 22));
    const stage = h('div', { class: 'vw-stage' }, this.canvas, ...this.tires, this.modeBtn);
    this.el = panel('Vehicle', OS.services.vehicle.config.name, () => OS.launch('configurator', {}, this.el), stage, this.summary);
    this.el.classList.add('vehicle-w');
    stage.addEventListener('click', () => OS.launch('configurator', {}, this.el));
    this.view = new CarView(this.canvas, { ortho: true, view: 'top', interactive: false, ground: false, orthoPad: 1.02, maxDpr: 1.5, mode: 'xray' });
    this._apply();
    OS.bus.on('vehicle:config', () => this._apply());
    OS.bus.on('vehicle:paint', () => this._apply());
    OS.bus.on('settings', () => this._theme());
    OS.bus.on('vehicle:telemetry', () => this._tires());
    this._theme();
  }
  _theme() { const s = OS.settings; this.view.setTheme({ bg: s.get('theme') === 'day' ? '#e9ebef' : '#0b0d10', tire: s.get('accent'), xray: s.get('accent2') }); }
  _apply() {
    const V = OS.services.vehicle, c = V.config, st = V.stats();
    this.view.setCar(V.geo(), V.paint);
    clear(this.summary).append(
      h('div', null, h('b', null, c.drivetrain.layout), h('span', null, 'Drive')),
      h('div', null, h('b', null, `${c.gearbox.type === 'manual' ? 'M' : 'A'}${c.gearbox.gears}`), h('span', null, 'Gearbox')),
      h('div', null, h('b', null, Math.round(st.powerHp)), h('span', null, 'hp')),
      h('div', null, h('b', null, st.accel.toFixed(1) + 's'), h('span', null, '0–100')));
    this.el.querySelector('.w-sub').textContent = c.name;
    this._tires();
  }
  _tires() {
    const T = OS.services.vehicle.telemetry, s = OS.settings;
    T.tires.forEach((t, i) => {
      const hot = t.temp > 90, cold = t.temp < 40;
      this.tires[i].className = `vw-tire t${i} ${hot ? 'hot' : cold ? 'cold' : 'ok'}`;
      this.tires[i].innerHTML = `<b>${s.pressure(t.pressure, false)}</b><span>${s.pressureUnitLabel()}</span><i>${s.temp(t.temp)}</i>`;
    });
  }
  start() { this.view.start(); }
  stop() { this.view.stop(); }
}

export class MatchWidget {
  constructor() {
    this.body = h('div', { class: 'mw-body' });
    this.el = panel('Matchmaking', '', () => OS.launch('gamecenter', {}, this.el), this.body);
    this.el.classList.add('match-w');
    this.mode = 'ranked';
    this._phase = null;
    OS.bus.on('match:update', () => this.render());
    this.render();
  }
  render() {
    const s = OS.services.match.state;
    this.el.querySelector('.w-sub').textContent = `SR ${s.rating}`;
    this.el.dataset.phase = s.phase;
    if (s.phase === 'idle') {
      if (this._phase === 'idle') return;
      clear(this.body).append(
        h('div', { class: 'mw-modes' }, ...MODES.map((m) => h('button', { class: `mw-mode ${m.id === this.mode ? 'on' : ''}`, onClick: (e) => { this.mode = m.id; this._phase = null; this.render(); } }, h('b', null, m.name), h('span', null, `${m.max} players`)))),
        button('Find match', { icon: 'search', cls: 'mw-find', onClick: () => OS.services.match.find(this.mode) }));
    } else if (s.phase === 'searching') {
      clear(this.body).append(h('div', { class: 'mw-search' }, h('div', { class: 'radar' }, h('i'), h('i'), h('i')), h('div', null, h('div', { class: 'mw-big' }, 'Searching'), h('div', { class: 'mw-dim' }, `${s.modeName} · ${fmtDuration(s.searchTime)}`))), button('Cancel', { variant: 'tonal', onClick: () => OS.services.match.leave() }));
    } else if (s.phase === 'lobby' || s.phase === 'starting') {
      const frac = s.phase === 'lobby' ? s.countdown / 90 : s.countdown / 10;
      const ring = `<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="44" fill="none" stroke="rgba(255,255,255,.08)" stroke-width="6"/><circle cx="50" cy="50" r="44" fill="none" stroke="var(--accent)" stroke-width="6" stroke-linecap="round" stroke-dasharray="${276 * Math.max(0, frac)} 276" transform="rotate(-90 50 50)"/></svg>`;
      clear(this.body).append(
        h('div', { class: 'mw-lobby' },
          h('div', { class: 'mw-ring', html: ring }, h('div', { class: 'mw-count' }, s.phase === 'starting' ? String(s.countdown) : fmtDuration(s.countdown))),
          h('div', { class: 'mw-info' }, h('div', { class: 'mw-big' }, s.map), h('div', { class: 'mw-dim' }, s.modeName),
            h('div', { class: 'mw-bar' }, h('i', { style: { width: (s.players / s.maxPlayers) * 100 + '%' } })), h('div', { class: 'mw-dim' }, `${s.players}/${s.maxPlayers} players`))),
        h('div', { class: 'mw-avatars' }, avatar('You', 34, 'var(--accent)'), ...s.roster.slice(0, 9).map((p) => h('span', { class: `mw-av ${p.ready ? 'ready' : ''}` }, avatar(p.name, 34)))),
        h('div', { class: 'mw-actions' },
          s.phase === 'starting' ? button('Join grid', { icon: 'flag', onClick: () => OS.launch('gamecenter', { join: true }) }) : button(s.ready ? 'Ready ✓' : 'Ready up', { variant: s.ready ? 'filled' : 'tonal', onClick: () => OS.services.match.setReady(!s.ready) }),
          button('Play while waiting', { variant: 'outline', icon: 'controller', onClick: () => OS.launch('gamecenter', {}, this.el) })));
    } else if (s.phase === 'live') {
      clear(this.body).append(h('div', { class: 'mw-live' }, h('span', { class: 'live-dot' }), h('div', null, h('div', { class: 'mw-big' }, 'Match in progress'), h('div', { class: 'mw-dim' }, `${s.map} · ${fmtDuration(s.elapsed)} / ${fmtDuration(s.duration)}`))),
        h('div', { class: 'mw-bar' }, h('i', { style: { width: (s.elapsed / s.duration) * 100 + '%' } })));
    } else if (s.phase === 'results') {
      const r = s.result;
      clear(this.body).append(h('div', { class: 'mw-result' }, h('div', { class: 'mw-pos' }, 'P', h('b', null, r.position)), h('div', null, h('div', { class: 'mw-big' }, `${r.map}`), h('div', { class: `mw-delta ${r.delta >= 0 ? 'up' : 'down'}` }, `${r.delta >= 0 ? '+' : ''}${r.delta} SR`))),
        button('View in Feed', { variant: 'tonal', icon: 'feed', onClick: () => OS.launch('feed') }));
    }
    this._phase = s.phase;
  }
}

export class CommsWidget {
  constructor() {
    this.body = h('div', { class: 'cmw-body' });
    this.el = panel('Team Radio', '', () => OS.launch('radio', {}, this.el), this.body);
    this.el.classList.add('comms-w');
    OS.bus.on('comms:update', () => this.render());
    this.render();
  }
  render() {
    const c = OS.services.comms, ch = c.channel;
    this.el.querySelector('.w-sub').textContent = `${ch.freq} MHz`;
    const members = c.channelMembers().slice(0, 6);
    const ptt = h('button', { class: `cmw-ptt ${c.transmitting ? 'on' : ''}` }, icon('mic', 26), h('span', null, c.transmitting ? 'On air' : 'Hold to talk'));
    ptt.addEventListener('pointerdown', (e) => { e.preventDefault(); c.startTransmit(); });
    const stop = () => c.stopTransmit();
    ptt.addEventListener('pointerup', stop); ptt.addEventListener('pointerleave', () => { if (c.transmitting === 'ptt') stop(); });
    const last = [...c.log].reverse().find((l) => l.channel === c.channelId);
    clear(this.body).append(
      h('div', { class: 'cmw-ch' }, h('span', { class: 'cmw-dot', style: { background: ch.color } }), h('b', null, ch.name), h('span', { class: 'cmw-n' }, `${c.channelMembers().length} online`)),
      h('div', { class: 'cmw-members' }, ...members.map((m) => h('div', { class: `cmw-m ${c.speaking?.id === m.id ? 'speaking' : ''} ${m.muted ? 'muted' : ''}` }, avatar(m.name, 44), h('span', null, m.name.split(/[ _.]/)[0])))),
      h('div', { class: 'cmw-last' }, c.speaking ? h('span', { class: 'eq' }, h('i'), h('i'), h('i'), h('i')) : null, h('span', null, c.speaking ? `${c.speaking.name} is talking…` : last ? `${last.from}: ${last.text || 'Voice · ' + last.dur.toFixed(1) + 's'}` : 'No transmissions')),
      h('div', { class: 'cmw-actions' }, ptt, h('button', { class: `icon-btn ${c.selfMuted ? 'on-bad' : ''}`, title: 'Mute mic', onClick: () => c.setSelfMute(!c.selfMuted) }, icon(c.selfMuted ? 'micOff' : 'mic', 24))));
  }
}

export class NavWidget {
  constructor() {
    this.canvas = h('canvas', { class: 'nw-canvas' });
    this.top = h('div', { class: 'nw-top' });
    this.bottom = h('div', { class: 'nw-bottom' });
    this.el = h('div', { class: 'widget nav-w brk' }, this.canvas, this.top, this.bottom);
    const nav = OS.services.nav;
    this.view = new MapView(this.canvas, nav, { interactive: false, zoom: 0.42, follow: true, labels: true, maxDpr: 1.5 });
    this.view.headingUp = false;
    this.canvas.addEventListener('click', () => OS.launch('navigation', {}, this.el));
    OS.bus.on('nav:update', () => this.render());
    OS.bus.on('settings', () => this._style());
    this._style();
    this.render();
  }
  _style() { this.view.setStyle(OS.settings.get('theme') === 'day' ? 'day' : 'dark', OS.settings.get('accent')); }
  render() {
    const st = OS.services.nav.state, s = OS.settings;
    clear(this.top); clear(this.bottom);
    if (st.active && st.next) {
      this.top.append(h('div', { class: 'nw-man' }, h('span', { class: 'nw-man-ic', html: glyph(st.next.icon, 44) }), h('div', null, h('b', null, s.dist(st.next.dist)), h('span', null, st.next.street))));
      this.bottom.append(h('div', { class: 'nw-eta' }, h('div', null, h('b', null, s.time(st.eta)), h('span', null, 'Arrival')), h('div', null, h('b', null, Math.max(1, Math.round(st.remainingTime / 60)) + ' min'), h('span', null, 'Remaining')), h('div', null, h('b', null, s.dist(st.remaining)), h('span', null, 'Distance'))));
    } else {
      this.top.append(h('button', { class: 'nw-search', onClick: () => OS.launch('navigation', { focusSearch: true }, this.el) }, icon('search', 24), h('span', null, 'Where to?')));
      const favs = [{ id: 'home', label: 'Home', ic: 'home2' }, { id: 'poi0', label: 'Arena', ic: 'arena' }, { id: 'poi3', label: 'Garage', ic: 'wrench' }];
      this.bottom.append(h('div', { class: 'nw-favs' }, ...favs.map((f) => h('button', { class: 'chip', onClick: () => OS.launch('navigation', { navigateTo: f.id }, this.el) }, icon(f.ic, 18), f.label))),
        h('div', { class: 'nw-street' }, icon('location', 18), st.street || ''));
    }
  }
  start() { if (this._raf) return; const tick = () => { this.view.draw(); this._raf = requestAnimationFrame(tick); }; this._raf = requestAnimationFrame(tick); }
  stop() { cancelAnimationFrame(this._raf); this._raf = 0; }
}

export class EngineWidget {
  constructor() {
    this.body = h('div', { class: 'ew-body' });
    this.el = panel('Vehicle Audio', '', () => OS.launch('audio', {}, this.el), this.body);
    this.el.classList.add('engine-w');
    OS.bus.on('vehicle:config', () => this.render());
    OS.bus.on('audio:profile', () => this.render());
    this.render();
  }
  render() {
    const prof = OS.storage.get('app.audio.state', {}).profile || OS.services.vehicle.config.engine.profile || 'v8';
    const E = ENGINES[prof] || ENGINES.v8;
    clear(this.body).append(
      h('div', { class: 'ew-name' }, h('span', { class: 'ew-swatch', style: { background: E.color } }), h('b', null, E.name)),
      h('div', { class: 'ew-desc' }, E.desc),
      h('div', { class: 'ew-bars' }, ...Array.from({ length: 28 }, (_, i) => h('i', { style: { height: 20 + Math.abs(Math.sin(i * 0.7 + prof.length)) * 60 + '%', background: i > 21 ? 'var(--accent)' : '' } }))),
      button('Open dyno', { variant: 'tonal', icon: 'gauge', onClick: () => OS.launch('audio', {}, this.el) }));
  }
}

export class GameWidget {
  constructor() {
    this.body = h('div', { class: 'gw-body' });
    this.el = panel('Continue playing', '', () => OS.launch('gamecenter', {}, this.el), this.body);
    this.el.classList.add('game-w');
    OS.bus.on('games:score', () => this.render());
    OS.bus.on('packages:changed', () => this.render());
    this.render();
  }
  render() {
    const last = OS.storage.get('games.last', 'neondrift');
    const meta = { neondrift: ['Neon Drift', 'Time-trial racer', '#ff2d6f', '#3fc8ff'], breaker: ['Brick Breaker', 'Arcade classic', '#3fa9ff', '#a46bff'], lanerush: ['Lane Rush', 'Endless traffic dodge', '#ffb020', '#ff5a2e'], tiles2048: ['2048 Tiles', 'Puzzle', '#edc22e', '#f59563'] }[last] || ['Neon Drift', '', '#ff2d6f', '#3fc8ff'];
    const best = OS.storage.get(`games.best.${last}`, null);
    clear(this.body).append(
      h('div', { class: 'gw-cover', style: { background: `linear-gradient(135deg, ${meta[2]}, ${meta[3]})` } }, h('div', { class: 'gw-title' }, meta[0]), h('div', { class: 'gw-sub' }, meta[1])),
      h('div', { class: 'gw-row' }, h('div', null, h('span', { class: 'gw-dim' }, 'Personal best'), h('b', null, best == null ? '—' : last === 'neondrift' ? (best / 1000).toFixed(2) + 's' : best)),
        button('Play', { icon: 'play', onClick: () => OS.launch('gamecenter', { game: last }, this.el) })));
  }
}
