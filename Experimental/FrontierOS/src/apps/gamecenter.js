// Game Center: matchmaking waiting room (queue → lobby → countdown → live → results) + playable arcade.
import { OS } from '../os/system.js';
import { App, appBar, useCss } from '../os/app.js';
import { h, icon, appIcon, clear, button, segmented, avatar, fmtDuration, toggle } from '../os/ui.js';
import { MODES, MAPS } from '../services/match.js';
import { PLAYERS, pick } from '../services/people.js';
import { GameHost } from './games/host.js';
import { NeonDrift } from './games/neondrift.js';
import { LaneRush, BrickBreaker, Tiles2048 } from './games/arcade.js';

const GAMES = [
  { id: 'neondrift', cls: NeonDrift, name: 'Neon Drift', sub: 'Time-trial racer · 3 laps', c1: '#ff5c8a', c2: '#8f7cff', glyph: 'flag' },
  { id: 'lanerush', cls: LaneRush, name: 'Lane Rush', sub: 'Endless traffic dodge', c1: '#34c77b', c2: '#1fbfb8', glyph: 'car' },
  { id: 'breaker', cls: BrickBreaker, name: 'Brick Breaker', sub: 'Arcade classic · power-ups', c1: '#3e91ff', c2: '#6f7bff', glyph: 'grid' },
  { id: 'tiles2048', cls: Tiles2048, name: '2048 Tiles', sub: 'Puzzle · requires 2048 app', c1: '#7c6cff', c2: '#5b45d6', glyph: 'apps', requires: 'tiles2048' },
];
const MAP_ART = { 'Desert Run': ['#e8a640', '#7a3b12'], 'Neon Docks': ['#a46bff', '#0b1a4a'], 'Highland Pass': ['#3cf5a6', '#123a2a'], 'Metro Circuit': ['#3fa9ff', '#10203a'], 'Coastal Sprint': ['#3fc8ff', '#0a3048'] };
const TIERS = [[0, 'Bronze', '#c07a45'], [1300, 'Silver', '#c9ced8'], [1450, 'Gold', '#e8c040'], [1600, 'Platinum', '#5fe0d0'], [1800, 'Diamond', '#7fb0ff'], [2000, 'Apex', '#ff2d6f']];
const tierOf = (sr) => { let t = TIERS[0]; for (const x of TIERS) if (sr >= x[0]) t = x; return t; };
const fmtGame = (id, v) => (v == null ? '—' : id === 'neondrift' ? NeonDrift.meta.fmt(v) : id === 'lanerush' ? `${v} m` : String(v));

export default class GameCenter extends App {
  onCreate(intent) {
    useCss('gamecenter');
    this.tab = 'arcade'; this.mode = OS.services.match.state.mode || 'ranked'; this.host = null; this.chat = [];
    this.bar = appBar({ title: 'Game Center', subtitle: '', onBack: () => this.onBack() });
    this.tabs = segmented([{ value: 'arcade', label: 'Arcade', icon: 'controller' }, { value: 'leaders', label: 'Leaderboards', icon: 'trophy' }, { value: 'history', label: 'History', icon: 'clock' }], this.tab, (v) => { this.tab = v; this._main(); });
    this.srChip = h('div', { class: 'gc-sr' });
    this.bar.querySelector('.appbar-actions').append(this.tabs, this.srChip);
    this.panel = h('aside', { class: 'gc-panel' });
    this.mainEl = h('main', { class: 'gc-main' });
    this.banner = h('div', { class: 'gc-banner' });
    this.root.append(this.bar, h('div', { class: 'gc-body' }, this.panel, h('div', { class: 'gc-mainwrap' }, this.banner, this.mainEl)));
    this.listen('match:update', () => this._onMatch());
    this.listen('match:starting', () => this._onStarting());
    this.listen('comms:update', () => this._renderChat());
    this.listen('packages:changed', () => { if (!this.host) this._main(); });
    this.every(1000, () => { if (OS.services.match.state.phase === 'live') this._liveTick(); });
    this._lastPhase = null;
    this._onMatch(); this._main();
    this.onIntent(intent);
  }
  onIntent(intent) {
    if (intent?.join) this._join();
    if (intent?.game) this.play(intent.game);
  }
  onPause() { this.host?.pause('Paused'); }
  onDestroy() { this.host?.destroy(); }
  onBack() {
    if (this.host) { this._exitGame(); return true; }
    if (this.tab !== 'arcade') { this.tab = 'arcade'; this.tabs.set('arcade'); this._main(); return true; }
    return false;
  }

  // ------------------------------------------------------------- matchmaking panel
  _onMatch() {
    const s = OS.services.match.state, tier = tierOf(s.rating);
    clear(this.srChip).append(h('span', { class: 'gc-tier', style: { background: tier[2] } }), h('span', null, `${tier[1]} · ${s.rating} SR`));
    this.bar.setTitle('Game Center', { idle: 'Choose a mode and queue up', searching: 'Searching for players…', lobby: 'Waiting room', starting: 'Match starting', live: 'Match in progress', results: 'Match complete' }[s.phase]);
    if (s.phase !== this._lastPhase) { this._lastPhase = s.phase; this._buildPanel(); if (s.phase === 'live') this._onLive(); if (s.phase === 'results') this._banner(null); }
    else this._updatePanel();
  }
  _buildPanel() {
    const s = OS.services.match.state, M = OS.services.match;
    clear(this.panel);
    if (s.phase === 'idle') {
      const tier = tierOf(s.rating), next = TIERS.find((t) => t[0] > s.rating);
      const wins = s.history.filter((r) => r.position === 1).length;
      this.panel.append(
        h('div', { class: 'gc-rank brk' }, h('div', { class: 'gc-rank-badge', style: { '--t': tier[2] } }, icon('trophy', 44)),
          h('div', { class: 'gc-rank-info' }, h('div', { class: 'gc-rank-tier', style: { color: tier[2] } }, tier[1]), h('div', { class: 'gc-rank-sr' }, `${s.rating} SR`),
            next ? h('div', { class: 'gc-rank-bar' }, h('i', { style: { width: Math.min(100, ((s.rating - tier[0]) / (next[0] - tier[0])) * 100) + '%', background: tier[2] } })) : null,
            h('div', { class: 'dim' }, next ? `${next[0] - s.rating} SR to ${next[1]}` : 'Top tier')),
          h('div', { class: 'gc-rank-stats' }, h('div', null, h('b', null, s.history.length), h('span', null, 'Matches')), h('div', null, h('b', null, wins), h('span', null, 'Wins')))),
        h('div', { class: 'gc-sect' }, 'Game mode'),
        h('div', { class: 'gc-modes' }, ...MODES.map((m) => h('button', { class: `gc-mode ${m.id === this.mode ? 'on' : ''}`, onClick: () => { this.mode = m.id; this._buildPanel(); } },
          h('span', { class: 'gc-mode-ic' }, icon({ ranked: 'trophy', casual: 'car', team: 'users', trial: 'timer' }[m.id], 30)),
          h('span', { class: 'gc-mode-txt' }, h('b', null, m.name), h('span', null, m.desc)), h('span', { class: 'gc-mode-n' }, `${m.max}P`)))),
        h('div', { class: 'gc-veh' }, icon('car', 24), h('span', null, OS.services.vehicle.config.name), h('span', { class: 'dim' }, `${OS.services.vehicle.config.drivetrain.layout} · ${Math.round(OS.services.vehicle.stats().powerHp)} hp`), button('Tune', { variant: 'text', small: true, onClick: () => OS.launch('configurator') })),
        button('Find match', { icon: 'search', cls: 'gc-find', onClick: () => { M.find(this.mode); OS.audio.uiSound('toggle'); } }));
    } else if (s.phase === 'searching') {
      this.searchT = h('div', { class: 'gc-search-time' });
      this.panel.append(h('div', { class: 'gc-searching' },
        h('div', { class: 'gc-radar' }, h('div', { class: 'gc-radar-sweep' }), ...Array.from({ length: 6 }, (_, i) => h('i', { style: { left: 20 + ((i * 37) % 60) + '%', top: 18 + ((i * 53) % 64) + '%', animationDelay: i * 0.4 + 's' } })), h('div', { class: 'gc-radar-c' }, icon('search', 44))),
        h('div', { class: 'gc-big' }, 'Searching'), h('div', { class: 'muted' }, s.modeName), this.searchT,
        h('div', { class: 'gc-tip' }, icon('controller', 26), h('span', null, 'Play a game while you wait — we’ll pull you in when the lobby is ready.')),
        button('Cancel search', { variant: 'tonal', icon: 'close', onClick: () => M.leave() })));
      this._updatePanel();
    } else if (s.phase === 'lobby' || s.phase === 'starting') {
      const art = MAP_ART[s.map] || ['#3e91ff', '#222'];
      this.ring = h('div', { class: 'gc-ring' });
      this.roster = h('div', { class: 'gc-roster' });
      this.readyBtn = h('div', { class: 'gc-ready' });
      this.chatEl = h('div', { class: 'gc-chat' });
      this.countEl = h('div', { class: 'gc-players' });
      this.panel.append(
        h('div', { class: 'gc-map', style: { background: `radial-gradient(circle at 80% 20%, ${art[0]}88, transparent 60%), linear-gradient(135deg, ${art[1]}, #07080b)` } },
          h('div', { class: 'gc-map-art', html: this._mapSvg(s.map, art[0]) }),
          h('div', { class: 'gc-map-txt' }, h('div', { class: 'gc-kicker' }, s.modeName), h('div', { class: 'gc-map-name' }, s.map), this.countEl), this.ring),
        h('div', { class: 'gc-sect' }, 'Players', h('span', { class: 'dim' }, ' · ready players are highlighted')), this.roster,
        h('div', { class: 'gc-sect' }, 'Lobby chat'), this.chatEl,
        h('div', { class: 'gc-quick' }, ...['GL HF', 'Ready!', 'One sec', 'Nice car'].map((t) => h('button', { class: 'chip', onClick: () => this._say(t) }, t))),
        h('div', { class: 'gc-lobby-actions' }, this.readyBtn, button('Leave', { variant: 'outline', icon: 'close', onClick: async () => { if (await OS.ui.confirm('Leave lobby?', 'You will lose your spot in this match.', 'Leave', true)) M.leave(); } })));
      this._updatePanel(); this._renderChat();
    } else if (s.phase === 'live') {
      this.livePanel = h('div', { class: 'gc-live-panel' });
      this.panel.append(h('div', { class: 'gc-live-head' }, h('span', { class: 'live-dot' }), h('b', null, 'LIVE'), h('span', { class: 'muted' }, `${s.map} · ${s.modeName}`)), this.livePanel);
      this._liveTick();
    } else if (s.phase === 'results') {
      const r = s.result;
      this.panel.append(h('div', { class: 'gc-results' },
        h('div', { class: 'gc-kicker' }, `${r.map} · ${r.mode}`),
        h('div', { class: `gc-pos ${r.position <= 3 ? 'podium' : ''}` }, h('span', null, 'P'), h('b', null, r.position), h('span', { class: 'gc-of' }, `/${r.of}`)),
        h('div', { class: `gc-delta ${r.delta >= 0 ? 'up' : 'down'}` }, r.mode === 'Ranked Race' ? `${r.delta >= 0 ? '▲ +' : '▼ '}${r.delta} SR` : 'Unranked'),
        h('div', { class: 'gc-standings' }, ...r.standings.map((p) => h('div', { class: `gc-st ${p.name === 'You' ? 'me' : ''}` }, h('b', null, p.pos), avatar(p.name, 36, p.name === 'You' ? 'var(--accent)' : null), h('span', null, p.name), h('span', { class: 'mono' }, `${Math.floor(p.time / 60)}:${(p.time % 60).toFixed(3).padStart(6, '0')}`)))),
        h('div', { class: 'gc-res-actions' }, button('Play again', { icon: 'refresh', onClick: () => M.find(r.mode === 'Ranked Race' ? 'ranked' : this.mode) }), button('View in Feed', { variant: 'tonal', icon: 'feed', onClick: () => OS.launch('feed') }))));
    }
  }
  _updatePanel() {
    const s = OS.services.match.state;
    if (s.phase === 'searching' && this.searchT) this.searchT.textContent = `${fmtDuration(s.searchTime)} · est. 0:${String(8 + (s.mode.length % 5)).padStart(2, '0')}`;
    if ((s.phase === 'lobby' || s.phase === 'starting') && this.ring) {
      const frac = s.phase === 'lobby' ? Math.min(1, s.countdown / 90) : s.countdown / 10;
      this.ring.innerHTML = `<svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="52" fill="rgba(0,0,0,.45)" stroke="rgba(255,255,255,.12)" stroke-width="7"/><circle cx="60" cy="60" r="52" fill="none" stroke="${s.phase === 'starting' ? 'var(--warn)' : 'var(--accent)'}" stroke-width="7" stroke-linecap="round" stroke-dasharray="${327 * frac} 327" transform="rotate(-90 60 60)"/></svg><div class="gc-ring-t"><b>${s.phase === 'starting' ? s.countdown : fmtDuration(s.countdown)}</b><span>${s.phase === 'starting' ? 'STARTING' : 'UNTIL START'}</span></div>`;
      this.countEl.textContent = `${s.players}/${s.maxPlayers} players · ${s.roster.filter((r) => r.ready).length + (s.ready ? 1 : 0)} ready`;
      const me = { name: OS.settings.get('driverName'), level: 42, car: OS.services.vehicle.config.name, ready: s.ready, me: true };
      clear(this.roster).append(...[me, ...s.roster].map((p) => h('div', { class: `gc-pl ${p.ready ? 'ready' : ''} ${p.me ? 'me' : ''}` }, avatar(p.name, 46, p.me ? 'linear-gradient(135deg,var(--accent),var(--accent2))' : null), h('div', { class: 'gc-pl-txt' }, h('b', null, p.name), h('span', null, `Lv ${p.level} · ${p.car}`)), h('span', { class: 'gc-pl-st' }, p.ready ? 'READY' : '…'))),
        ...Array.from({ length: Math.max(0, Math.min(3, s.maxPlayers - s.players)) }, () => h('div', { class: 'gc-pl empty' }, h('span', { class: 'gc-pl-slot' }), h('span', { class: 'dim' }, 'Waiting for player…'))));
      clear(this.readyBtn).append(s.phase === 'starting' ? button('Join grid now', { icon: 'flag', cls: 'gc-join', onClick: () => this._join() }) : button(s.ready ? 'Ready ✓' : 'Ready up', { variant: s.ready ? 'filled' : 'tonal', icon: s.ready ? 'check' : 'flag', onClick: () => { OS.services.match.setReady(!s.ready); OS.audio.uiSound('toggle'); } }));
    }
  }
  _say(text) {
    this.chat.push({ from: OS.settings.get('driverName'), text, me: true, ts: Date.now() });
    this._renderChat();
    const s = OS.services.match.state;
    if (s.roster.length && Math.random() < 0.8) setTimeout(() => { const p = pick(s.roster); this.chat.push({ from: p.name, text: pick(['gl', 'GL HF!', 'ready 👍', 'lets gooo', 'ty', 'see u on track']), ts: Date.now() }); this._renderChat(); }, 1500 + Math.random() * 2000);
  }
  _renderChat() {
    if (!this.chatEl || !this.chatEl.isConnected) return;
    const lobbyLog = OS.services.comms.log.filter((l) => l.channel === 'lobby').slice(-3).map((l) => ({ from: l.from, text: l.text, voice: true, ts: l.ts }));
    const all = [...lobbyLog, ...this.chat].sort((a, b) => a.ts - b.ts).slice(-5);
    clear(this.chatEl).append(...all.map((m) => h('div', { class: `gc-msg ${m.me ? 'me' : ''}` }, h('b', null, m.from), m.voice ? icon('mic', 14) : null, h('span', null, m.text))));
    if (!all.length) this.chatEl.append(h('div', { class: 'dim' }, 'Say hi to the lobby'));
  }
  _mapSvg(name, col) {
    let seed = [...name].reduce((a, c) => a + c.charCodeAt(0), 0);
    const R = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
    const pts = Array.from({ length: 9 }, (_, i) => { const a = (i / 9) * Math.PI * 2; const r = 60 + R() * 40; return [150 + Math.cos(a) * r * 1.5, 90 + Math.sin(a) * r * 0.8]; });
    const d = pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(0) + ' ' + p[1].toFixed(0)).join(' ') + 'Z';
    return `<svg viewBox="0 0 300 180"><path d="${d}" fill="none" stroke="${col}" stroke-width="5" stroke-linejoin="round" opacity=".9"/><path d="${d}" fill="none" stroke="#fff" stroke-width="1.5" stroke-dasharray="4 6" opacity=".5"/><circle cx="${pts[0][0]}" cy="${pts[0][1]}" r="6" fill="#fff"/></svg>`;
  }
  _onStarting() {
    if (this.host && !this.host.game.over) this.host.pause('Match starting!');
    this._banner('starting');
  }
  _banner(kind) {
    clear(this.banner); this.banner.className = 'gc-banner';
    const s = OS.services.match.state;
    if (kind === 'starting') {
      this.banner.classList.add('show', 'starting');
      this.banner.append(icon('flag', 30), h('div', null, h('b', null, `Match starting — ${s.map}`), h('span', null, 'Your game is paused. Head to the grid.')), button('Join grid', { onClick: () => this._join() }), button('Keep playing', { variant: 'text', onClick: () => { this._banner(null); this.host?.resume(); } }));
    } else if (kind === 'live') {
      this.banner.classList.add('show', 'live');
      this.banner.append(h('span', { class: 'live-dot' }), h('div', null, h('b', null, `You’re racing on ${s.map}`), h('span', null, 'Live race telemetry is shown on the left.')));
    }
  }
  _join() {
    const s = OS.services.match.state;
    if (s.phase !== 'starting' && s.phase !== 'lobby') return;
    if (!s.ready) OS.services.match.setReady(true);
    if (this.host) this._exitGame();
    OS.ui.toast('On the grid — good luck!');
  }
  _onLive() {
    if (this.host) this._exitGame();
    this._banner('live');
    this.liveOrder = null;
  }
  _liveTick() {
    const s = OS.services.match.state; if (!this.livePanel) return;
    if (!this.liveOrder) { this.liveOrder = [{ name: 'You', me: true }, ...s.roster.map((r) => ({ name: r.name }))]; for (let i = this.liveOrder.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [this.liveOrder[i], this.liveOrder[j]] = [this.liveOrder[j], this.liveOrder[i]]; } }
    if (Math.random() < 0.5) { const i = Math.floor(Math.random() * (this.liveOrder.length - 1)); [this.liveOrder[i], this.liveOrder[i + 1]] = [this.liveOrder[i + 1], this.liveOrder[i]]; }
    const laps = 3, lap = Math.min(laps, 1 + Math.floor((s.elapsed / (s.duration || 100)) * laps));
    const myPos = this.liveOrder.findIndex((p) => p.me) + 1;
    clear(this.livePanel).append(
      h('div', { class: 'gc-live-stats' }, h('div', null, h('b', null, `P${myPos}`), h('span', null, 'Position')), h('div', null, h('b', null, `${lap}/${laps}`), h('span', null, 'Lap')), h('div', null, h('b', null, fmtDuration(s.elapsed)), h('span', null, 'Race time'))),
      h('div', { class: 'mw-bar' }, h('i', { style: { width: (s.elapsed / (s.duration || 100)) * 100 + '%' } })),
      h('div', { class: 'gc-live-list' }, ...this.liveOrder.map((p, i) => h('div', { class: `gc-st ${p.me ? 'me' : ''}` }, h('b', null, i + 1), avatar(p.name, 32, p.me ? 'var(--accent)' : null), h('span', null, p.name), h('span', { class: 'mono dim' }, i === 0 ? 'Leader' : `+${(i * 0.8 + Math.random() * 0.4).toFixed(1)}s`)))));
  }

  // ------------------------------------------------------------- main area
  _main() {
    if (this.host) return;
    clear(this.mainEl); this.mainEl.className = 'gc-main';
    if (this.tab === 'arcade') this._arcade();
    else if (this.tab === 'leaders') this._leaders();
    else this._history();
  }
  _arcade() {
    const last = OS.storage.get('games.last', null);
    this.mainEl.append(h('div', { class: 'gc-head' }, h('h2', null, 'Arcade'), h('span', { class: 'muted' }, 'Play while the lobby fills — games pause automatically when your match starts.')),
      h('div', { class: 'gc-games' }, ...GAMES.map((g) => {
        const locked = g.requires && !OS.packages.isInstalled(g.requires);
        const best = OS.storage.get(`games.best.${g.id}`, null), plays = OS.storage.get(`games.plays.${g.id}`, 0);
        return h('button', { class: `gc-game ${locked ? 'locked' : ''} ${last === g.id ? 'last' : ''}`, onClick: () => (locked ? OS.launch('store', { app: g.requires }) : this.play(g.id)) },
          h('div', { class: 'gc-cover', style: { background: `radial-gradient(ellipse 60% 80% at 50% 110%, ${g.c1}38, transparent 70%), linear-gradient(180deg, rgba(255,255,255,.035), rgba(255,255,255,0))` } }, h('div', { class: 'gc-cover-ic', style: { color: g.c1 } }, icon(g.glyph, 76)), last === g.id ? h('span', { class: 'gc-tag' }, 'Last played') : null, locked ? h('span', { class: 'gc-tag lock' }, icon('download', 16), 'Get in Store') : null),
          h('div', { class: 'gc-game-info' }, h('div', null, h('b', null, g.name), h('span', null, g.sub)), h('div', { class: 'gc-best' }, h('span', null, 'Best'), h('b', null, fmtGame(g.id, best)), h('span', { class: 'dim' }, `${plays} plays`))));
      })));
  }
  play(id) {
    const g = GAMES.find((x) => x.id === id); if (!g) return;
    if (g.requires && !OS.packages.isInstalled(g.requires)) { OS.launch('store', { app: g.requires }); return; }
    this._exitGame();
    clear(this.mainEl); this.mainEl.className = 'gc-main playing';
    this.host = new GameHost(g.cls, { id: g.id, onExit: () => this._exitGame() });
    OS.storage.set('games.last', id);
    this.mainEl.append(h('div', { class: 'gc-gamebar' }, button('Games', { variant: 'text', icon: 'back', onClick: () => this._exitGame() }), h('b', null, g.name), h('span', { class: 'dim' }, `Best ${fmtGame(id, this.host.best())}`), h('div', { style: { flex: 1 } }), h('button', { class: 'icon-btn', title: 'Pause', onClick: () => this.host?.togglePause(), html: '' }, icon('pause', 26))), this.host.el);
    requestAnimationFrame(() => this.host?.start());
  }
  _exitGame() { if (!this.host) return; this.host.destroy(); this.host = null; this._main(); }
  _leaders() {
    const s = OS.services.match.state, me = { name: OS.settings.get('driverName'), sr: s.rating, me: true };
    const ranked = [...PLAYERS.map((p) => ({ name: p.name, sr: 1200 + p.level * 11 + (p.name.length * 13) % 90, car: p.car })), me].sort((a, b) => b.sr - a.sr);
    const gameBoards = GAMES.map((g) => {
      const best = OS.storage.get(`games.best.${g.id}`, null);
      const base = { neondrift: 128000, lanerush: 900, breaker: 1500, tiles2048: 3000 }[g.id];
      const rows = PLAYERS.slice(0, 6).map((p, i) => ({ name: p.name, v: g.id === 'neondrift' ? base + i * 2300 + (p.level * 37) % 900 : Math.round(base * (2.2 - i * 0.25)) }));
      if (best != null) rows.push({ name: me.name, v: best, me: true });
      rows.sort((a, b) => (g.id === 'neondrift' ? a.v - b.v : b.v - a.v));
      return { g, rows: rows.slice(0, 7) };
    });
    this.mainEl.append(h('div', { class: 'gc-head' }, h('h2', null, 'Leaderboards'), h('span', { class: 'muted' }, 'Season 4 · resets in 12 days')),
      h('div', { class: 'gc-boards' },
        h('div', { class: 'gc-board wide' }, h('div', { class: 'card-title' }, 'Ranked · Skill rating'), ...ranked.slice(0, 12).map((p, i) => { const t = tierOf(p.sr); return h('div', { class: `gc-lb ${p.me ? 'me' : ''}` }, h('b', { class: 'gc-lb-rank' }, i + 1), avatar(p.name, 40, p.me ? 'var(--accent)' : null), h('span', { class: 'gc-lb-name' }, p.name), h('span', { class: 'gc-lb-tier', style: { color: t[2] } }, t[1]), h('b', { class: 'mono' }, p.sr)); })),
        ...gameBoards.map(({ g, rows }) => h('div', { class: 'gc-board' }, h('div', { class: 'card-title' }, g.name), ...rows.map((r, i) => h('div', { class: `gc-lb ${r.me ? 'me' : ''}` }, h('b', { class: 'gc-lb-rank' }, i + 1), h('span', { class: 'gc-lb-name' }, r.name), h('b', { class: 'mono' }, fmtGame(g.id, r.v))))))));
  }
  _history() {
    const hist = OS.services.match.state.history;
    this.mainEl.append(h('div', { class: 'gc-head' }, h('h2', null, 'Match history'), h('span', { class: 'muted' }, `${hist.length} matches`)),
      hist.length ? h('div', { class: 'gc-hist' }, ...hist.map((r) => h('div', { class: 'gc-hrow' }, h('div', { class: `gc-hpos ${r.position <= 3 ? 'podium' : ''}` }, `P${r.position}`), h('div', { class: 'gc-hmain' }, h('b', null, r.map), h('span', null, `${r.mode} · ${r.of} players · best lap ${Math.floor(r.bestLap / 60)}:${(r.bestLap % 60).toFixed(2).padStart(5, '0')}`)), h('div', { class: `gc-delta ${r.delta >= 0 ? 'up' : 'down'}` }, r.mode === 'Ranked Race' ? `${r.delta >= 0 ? '+' : ''}${r.delta} SR` : '—'), h('span', { class: 'dim' }, new Date(r.ts).toLocaleString(OS.settings.get('language'), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })))))
        : h('div', { class: 'empty' }, icon('flag', 64), 'No matches yet', button('Find a match', { onClick: () => OS.services.match.find(this.mode) })));
  }
}
