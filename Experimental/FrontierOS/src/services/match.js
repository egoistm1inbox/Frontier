// Matchmaking service: queue → lobby → countdown → live match → results.
import { OS } from '../os/system.js';
import { PLAYERS, pick, shuffle } from './people.js';

export const MODES = [
  { id: 'ranked', name: 'Ranked Race', max: 12, desc: 'Skill-rated circuit race' },
  { id: 'casual', name: 'Casual Cruise', max: 16, desc: 'Relaxed open lobby' },
  { id: 'team', name: 'Team Battle', max: 8, desc: '4v4 squad objective' },
  { id: 'trial', name: 'Time Trial', max: 6, desc: 'Ghost-race the leaderboard' },
];
export const MAPS = ['Desert Run', 'Neon Docks', 'Highland Pass', 'Metro Circuit', 'Coastal Sprint'];

export class MatchService {
  constructor() {
    this.state = { phase: 'idle', mode: 'ranked', modeName: 'Ranked Race', map: '', players: 0, maxPlayers: 12, countdown: 0, searchTime: 0, elapsed: 0, ready: false, roster: [], result: null, rating: OS.storage.get('match.rating', 1480), history: OS.storage.get('match.history', []) };
    setInterval(() => this._tick(), 1000);
  }
  _emit() { OS.bus.emit('match:update', this.state); }
  find(modeId = 'ranked') {
    const m = MODES.find((x) => x.id === modeId) || MODES[0];
    Object.assign(this.state, { phase: 'searching', mode: m.id, modeName: m.name, maxPlayers: m.max, searchTime: 0, ready: false, roster: [], result: null, map: '' });
    this._searchFor = 4 + Math.round(Math.random() * 8);
    this._emit();
  }
  leave() {
    if (this.state.phase === 'live') return;
    Object.assign(this.state, { phase: 'idle', roster: [], players: 0, ready: false });
    this._emit();
  }
  setReady(v) { this.state.ready = v; this._emit(); }
  _tick() {
    const s = this.state;
    switch (s.phase) {
      case 'searching':
        s.searchTime++;
        if (s.searchTime >= this._searchFor) {
          s.phase = 'lobby'; s.map = pick(MAPS); s.countdown = 60 + Math.round(Math.random() * 30);
          const n = 2 + Math.floor(Math.random() * 4);
          s.roster = shuffle(PLAYERS).slice(0, n).map((p) => ({ ...p, ready: Math.random() > 0.5 }));
          s.players = s.roster.length + 1;
          OS.notifications.post({ app: 'gamecenter', title: `Lobby found · ${s.map}`, text: `${s.modeName} · ${s.players}/${s.maxPlayers} players · starts in ${s.countdown}s`, action: { app: 'gamecenter' }, actions: [{ label: 'Open lobby', onClick: () => OS.launch('gamecenter') }] });
          OS.audio.uiSound('match');
        }
        break;
      case 'lobby': {
        s.countdown--;
        if (s.players < s.maxPlayers && Math.random() < 0.28) {
          const pool = PLAYERS.filter((p) => !s.roster.find((r) => r.id === p.id));
          if (pool.length) { s.roster.push({ ...pick(pool), ready: false }); s.players = s.roster.length + 1; }
        }
        s.roster.forEach((r) => { if (!r.ready && Math.random() < 0.12) r.ready = true; });
        if (s.countdown <= 0 || (s.players >= s.maxPlayers && s.ready && s.countdown > 10 && (s.countdown = 10, false))) {
          s.phase = 'starting'; s.countdown = 10;
          OS.bus.emit('match:starting', s);
          OS.notifications.post({ app: 'gamecenter', title: 'Match starting!', text: `${s.map} · ${s.modeName} — get to the grid`, action: { app: 'gamecenter' }, actions: [{ label: 'Join now', onClick: () => OS.launch('gamecenter', { join: true }) }] });
          OS.audio.uiSound('alert');
        }
        break;
      }
      case 'starting':
        s.countdown--;
        if (s.countdown <= 0) { s.phase = 'live'; s.elapsed = 0; s.duration = 75 + Math.round(Math.random() * 40); OS.bus.emit('match:live', s); }
        break;
      case 'live':
        s.elapsed++;
        if (s.elapsed >= s.duration) this._finish();
        break;
      case 'results':
        s.countdown--;
        if (s.countdown <= 0) { s.phase = 'idle'; s.roster = []; }
        break;
      default: return;
    }
    this._emit();
  }
  _finish() {
    const s = this.state;
    const st = OS.services.vehicle.stats();
    const skill = (st.handling + st.stability) / 200 + (s.ready ? 0.05 : 0);
    const pos = Math.max(1, Math.min(s.players, Math.round(s.players * (1 - skill) * (0.4 + Math.random() * 0.9))));
    const delta = Math.round((s.players / 2 - pos) * 6 + (pos === 1 ? 12 : 0));
    const field = shuffle(s.roster).slice(0, Math.min(5, s.roster.length));
    const standings = [];
    let fi = 0;
    for (let p = 1; p <= Math.min(6, s.players); p++) standings.push(p === pos ? { name: 'You', pos: p, time: 0 } : { name: field[fi++]?.name || 'AI Driver', pos: p });
    standings.forEach((r, i) => { r.time = 92.4 + i * (1.2 + Math.random() * 2) + Math.random(); });
    if (s.mode === 'ranked') { s.rating += delta; OS.storage.set('match.rating', s.rating); }
    s.result = { position: pos, of: s.players, delta, standings, map: s.map, mode: s.modeName, bestLap: 61 + Math.random() * 6, ts: Date.now() };
    s.history.unshift(s.result); s.history = s.history.slice(0, 20); OS.storage.set('match.history', s.history);
    s.phase = 'results'; s.countdown = 25;
    OS.notifications.post({ app: 'gamecenter', title: `Finished P${pos} of ${s.players}`, text: `${s.map} · ${s.mode === 'ranked' ? (delta >= 0 ? '+' : '') + delta + ' SR' : s.modeName}`, action: { app: 'feed' } });
    OS.bus.emit('match:results', s.result);
  }
}
