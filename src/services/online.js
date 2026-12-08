// Online service — the multiplayer backend layer behind the Connect app: which server you're connected to
// (Epic Online Services, Photon Cloud, Amazon GameLift or a dedicated server), lobby / room / game-session search,
// create, join, ready-up, chat, invites, and the hand-off to the game when the host starts the session.
//
// Each backend keeps its own words and IDs so a native build can map calls 1:1:
//   EOS       EOS_LobbySearch_Find · EOS_Lobby_CreateLobby · EOS_Lobby_JoinLobby · EOS_Sessions_StartSession
//   Photon    OpGetGameList / OpJoinRandomRoom · OpCreateRoom · OpJoinRoom · RaiseEvent (Realtime / Fusion)
//   GameLift  SearchGameSessions · CreateGameSession · CreatePlayerSession · StartMatchmaking (via your backend)
//   Server    REST /lobbies on your dedicated server
// Demo mode simulates the backend (players, lobbies, chat). When the host starts, the service emits
//   OS.bus 'online:session' { backend, lobby, level, mode, sessionId, server, players }
// — the game / level code takes over from there (see onSession()).
// Events: online:changed (connection) · online:lobby (current lobby state) · online:feed · online:lobbies
import { OS } from '../os/system.js';
import { PLAYERS, pick, shuffle } from './people.js';
import { MODES, MAPS } from './match.js';
import { REGIONS } from './account.js';

export const LEVELS = ['Inverted Reef', ...MAPS];
export const BACKENDS = [
  { id: 'eos', name: 'Epic Online Services', short: 'EOS', logo: 'E', color: '#f2f2f2', ink: '#121212', url: 'https://www.epicgames.com/id/login', host: 'api.epicgames.dev',
    terms: { one: 'Lobby', many: 'Lobbies', create: 'Create lobby' }, features: ['Epic Account + Connect', 'Lobbies & sessions', 'Friends & presence', 'Voice (RTC)'], method: 'accountPortal' },
  { id: 'photon', name: 'Photon Cloud', short: 'Photon', logo: 'P', color: '#1aa3ff', ink: '#fff', url: 'https://id.photonengine.com/account/signin', host: 'ns.photonengine.io',
    terms: { one: 'Room', many: 'Rooms', create: 'Create room' }, features: ['Realtime / Fusion rooms', 'Best-region ping', 'Custom authentication', 'Room properties'], method: 'photon' },
  { id: 'gamelift', name: 'Amazon GameLift', short: 'GameLift', logo: 'aws', color: '#ff9900', ink: '#16191f', url: 'https://frontier-online.auth.af-south-1.amazoncognito.com/login', host: 'gamelift.af-south-1.amazonaws.com',
    terms: { one: 'Game session', many: 'Game sessions', create: 'Create game session' }, features: ['Cognito sign-in', 'Dedicated fleets', 'FlexMatch matchmaking', 'Player sessions'], method: 'gamelift' },
  { id: 'custom', name: 'Dedicated server', short: 'Server', logo: 'S', color: '#8b7cff', ink: '#fff', url: 'https://play.frontier.local/login', host: 'play.frontier.local:7777',
    terms: { one: 'Server', many: 'Servers', create: 'Host server' }, features: ['Your own server', 'Token auth', 'LAN or internet', 'Full control'], method: 'custom' },
];
export const BK = Object.fromEntries(BACKENDS.map((b) => [b.id, b]));
export const PHOTON_REGIONS = [{ id: 'best', name: 'Best region' }, { id: 'za', name: 'South Africa', ping: 19 }, { id: 'eu', name: 'Europe', ping: 162 }, { id: 'us', name: 'USA East', ping: 228 }, { id: 'usw', name: 'USA West', ping: 289 }, { id: 'asia', name: 'Asia', ping: 296 }, { id: 'jp', name: 'Japan', ping: 334 }, { id: 'sa', name: 'South America', ping: 318 }, { id: 'au', name: 'Australia', ping: 352 }];
export const AWS_REGIONS = [{ id: 'af-south-1', name: 'Cape Town', ping: 22 }, { id: 'eu-west-1', name: 'Ireland', ping: 168 }, { id: 'eu-central-1', name: 'Frankfurt', ping: 158 }, { id: 'us-east-1', name: 'N. Virginia', ping: 231 }, { id: 'us-west-2', name: 'Oregon', ping: 292 }, { id: 'ap-northeast-1', name: 'Tokyo', ping: 338 }];
export const regionsFor = (b) => (b === 'photon' ? PHOTON_REGIONS : b === 'gamelift' ? AWS_REGIONS : REGIONS);

const NAMES = ['Night Docks Sprint', 'Sunday League', 'No Brakes Club', 'Apex Hunters', 'Reef Run', 'Midnight Meet', 'Clean Racing Only', 'Drift Kings', 'Rookie Friendly', 'Endurance Crew', 'Lap Record Attempt', 'Pit Lane Social', 'Slipstream Society', 'Full Send', 'Coffee & Corners', 'Ghost Hunters'];
const CHAT = ['gl hf', 'ready when you are', 'who is on softs?', 'clean first lap pls', 'brb 1 min', 'new livery, rate it', 'that reef level looks unreal', 'host start pls', 'lag ok for everyone?', 'last race was close', 'gg', 'switching to manual', 'mic check'];
const hex = (n) => Array.from({ length: n }, () => Math.floor(Math.random() * 16).toString(16)).join('');
const code6 = () => Array.from({ length: 6 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 32)]).join('');
export const tierOf = (p) => Math.max(0, Math.min(7, Math.floor((p.level || 10) / 11)));

export class OnlineService {
  constructor() {
    const st = OS.storage.get('online', {});
    this.backend = st.backend || null; this.regionId = st.region || null;
    this.friends = PLAYERS.map((p, i) => ({ ...p, friend: i < 10, status: 'offline', lobbyId: null }));
    this.feed = []; this.lobbies = []; this.lobby = null; this.myPosts = st.posts || [];
    this.handlers = new Set();
    this._seed();
    OS.bus.on('account:changed', () => { if (!OS.services.account?.signedIn && this.backend) this.disconnect(true); else this._emit(); });
    setInterval(() => this._tick(), 1000);
  }
  get A() { return OS.services.account; }
  get connected() { return !!this.backend && !!this.A?.signedIn; }
  get online() { return this.connected && this.A.online; }
  get info() { return BK[this.backend] || null; }
  get terms() { return (this.info || BACKENDS[0]).terms; }
  me() { const s = this.A?.session, st = this.A?.stats?.(); return { id: 'me', name: s?.displayName || OS.settings.get('driverName'), car: OS.services.vehicle?.config?.name || 'Controlled Integrator', tier: st?.rank.tier ?? 0, level: 42, country: s?.country || 'ZA', me: true }; }
  _save() { OS.storage.set('online', { backend: this.backend, region: this.regionId, posts: this.myPosts.slice(0, 30) }); }
  _emit() { OS.bus.emit('online:changed', { backend: this.backend, connected: this.connected }); }
  _lobbyEmit() { OS.bus.emit('online:lobby', this.lobby); }
  region() {
    const list = regionsFor(this.backend), id = this.regionId;
    if (!id || id === 'auto' || id === 'best') { const b = list.filter((r) => r.ping).sort((a, c) => a.ping - c.ping)[0]; return { ...b, auto: true }; }
    return list.find((r) => r.id === id) || list.find((r) => r.ping);
  }
  ping() { return Math.round((this.region()?.ping || 40) + Math.sin(Date.now() / 2500) * 3 + 2); }
  /** Called by the Online app once the provider login succeeded. */
  connect(backendId, { region } = {}) {
    if (this.lobby && this.backend !== backendId) this.leave();
    this.backend = backendId; this.regionId = region || null; this._save(); this._seed(); this._emit();
    OS.notifications?.post({ app: 'online', title: `Connected to ${BK[backendId].name}`, text: `${this.region().name} · ${this.ping()} ms · ${this.lobbies.length} ${BK[backendId].terms.many.toLowerCase()} open`, silent: true });
  }
  disconnect(silent) { if (this.lobby) this.leave(); this.backend = null; this._save(); this._emit(); if (!silent) OS.ui?.toast('Disconnected'); }

  // ---- simulated world ---------------------------------------------------------------------------------
  _seed() {
    const fr = shuffle(this.friends.filter((f) => f.friend));
    fr.forEach((f, i) => { f.status = i < 4 ? 'online' : i < 7 ? 'lobby' : 'offline'; f.lobbyId = null; });
    this.lobbies = Array.from({ length: 14 }, (_, i) => this._mkLobby(i));
    // friends in lobbies
    fr.filter((f) => f.status === 'lobby').forEach((f, i) => { const L = this.lobbies[i]; if (L && L.members.length < L.max) { L.members.push({ ...f, ready: Math.random() > 0.4, ping: 20 + Math.floor(Math.random() * 60) }); f.lobbyId = L.id; } });
    const now = Date.now();
    this.feed = [
      ...this.lobbies.slice(0, 3).map((L, i) => ({ id: 'f' + i, type: 'host', who: L.members[0], lobbyId: L.id, ts: now - (i + 1) * 260000, likes: 3 + i * 4, comments: i })),
      { id: 'f10', type: 'record', who: this.friends[2], text: 'New personal best on Highland Pass', lap: '1:02.341', ts: now - 1900000, likes: 24, comments: 6 },
      { id: 'f11', type: 'rank', who: this.friends[5], tier: 6, ts: now - 5400000, likes: 51, comments: 12 },
      { id: 'f12', type: 'text', who: this.friends[1], text: 'Anyone up for a clean ranked lobby tonight? Region Africa South, no rammers 🙏', ts: now - 7200000, likes: 9, comments: 4 },
      { id: 'f13', type: 'record', who: this.friends[11], text: 'Fastest lap in the Inverted Reef time trial', lap: '0:58.902', ts: now - 10800000, likes: 88, comments: 19 },
      { id: 'f14', type: 'rank', who: this.friends[3], tier: 3, ts: now - 15000000, likes: 17, comments: 2 },
    ];
  }
  _ref(L) {
    const b = this.backend || 'eos', r = this.region();
    return b === 'eos' ? hex(32) : b === 'photon' ? `${L.name.replace(/\W+/g, '_')}_${hex(6)}` : b === 'gamelift' ? `arn:aws:gamelift:${r?.id || 'af-south-1'}::gamesession/fleet-${hex(8)}/gsess-${hex(12)}` : `${hex(4)}-${hex(4)}`;
  }
  _mkLobby(i) {
    const host = pick(PLAYERS), m = pick(MODES), n = 1 + Math.floor(Math.random() * (m.max - 1));
    const members = [{ ...host, ready: true, host: true, ping: 15 + Math.floor(Math.random() * 50) }, ...shuffle(PLAYERS.filter((p) => p.id !== host.id)).slice(0, Math.min(n - 1, 10)).map((p) => ({ ...p, ready: Math.random() > 0.35, ping: 15 + Math.floor(Math.random() * 90) }))];
    const privacy = Math.random() < 0.15 ? 'private' : Math.random() < 0.15 ? 'friends' : 'public';
    const L = { id: 'L' + hex(6), code: code6(), name: NAMES[i % NAMES.length], mode: m.id, modeName: m.name, max: m.max, level: i === 4 || Math.random() < 0.2 ? 'Inverted Reef' : pick(MAPS), members, privacy, ranked: m.id === 'ranked', crossplay: Math.random() > 0.3, voice: Math.random() > 0.4, jip: Math.random() > 0.5,
      state: Math.random() < 0.18 ? 'in-progress' : 'open', ping: 18 + Math.floor(Math.random() * 70), createdAt: Date.now() - Math.random() * 3600e3, chat: [] };
    L.ref = this._ref(L);
    return L;
  }
  /** Filtered, sorted lobby list. */
  search({ q = '', mode = 'all', space = false, friends = false, crossplay = false, level = 'all' } = {}) {
    q = q.trim().toLowerCase();
    return this.lobbies.filter((L) => (!q || L.name.toLowerCase().includes(q) || L.code.toLowerCase() === q || L.members[0].name.toLowerCase().includes(q) || L.level.toLowerCase().includes(q))
      && (mode === 'all' || L.mode === mode) && (level === 'all' || L.level === level) && (!space || L.members.length < L.max) && (!crossplay || L.crossplay)
      && (!friends || L.members.some((m) => this.friends.find((f) => f.id === m.id && f.friend))) && (L.privacy !== 'friends' || L.members.some((m) => this.friends.find((f) => f.id === m.id && f.friend))))
      .sort((a, b) => (b.members.some((m) => this.isFriend(m.id)) - a.members.some((m) => this.isFriend(m.id))) || (a.state === 'open' ? -1 : 1) - (b.state === 'open' ? -1 : 1) || a.ping - b.ping);
  }
  isFriend(id) { return !!this.friends.find((f) => f.id === id && f.friend); }
  byId(id) { return this.lobbies.find((L) => L.id === id); }

  // ---- lobby lifecycle ---------------------------------------------------------------------------------
  create(o) {
    if (this.lobby) this.leave();
    const m = MODES.find((x) => x.id === o.mode) || MODES[0];
    const L = { id: 'L' + hex(6), code: code6(), name: o.name || `${this.me().name}'s ${this.terms.one.toLowerCase()}`, mode: m.id, modeName: m.name, max: o.max || m.max, level: o.level || LEVELS[0],
      members: [{ ...this.me(), ready: false, host: true, ping: this.ping() }], privacy: o.privacy || 'public', password: o.password || '', ranked: !!o.ranked, crossplay: o.crossplay !== false, voice: !!o.voice, jip: !!o.jip,
      state: 'open', ping: this.ping(), createdAt: Date.now(), chat: [{ sys: true, text: `${this.terms.one} created · code ${''}`, ts: Date.now() }], mine: true };
    L.chat[0].text = `${this.terms.one} created · share code ${L.code}`;
    L.ref = this._ref(L);
    this.lobbies.unshift(L); this.lobby = L; this._lobbyEmit(); OS.bus.emit('online:lobbies');
    return L;
  }
  join(id, password = '') {
    const L = this.byId(id); if (!L) return { error: 'That ' + this.terms.one.toLowerCase() + ' has closed' };
    if (L.members.length >= L.max) return { error: 'It is full' };
    if (L.state === 'in-progress' && !L.jip) return { error: 'Race in progress · join-in-progress is off' };
    if (L.privacy === 'private' && L.password && password !== L.password) return { error: 'Wrong password', needPassword: true };
    if (this.lobby && this.lobby !== L) this.leave();
    if (!L.members.find((m) => m.me)) L.members.push({ ...this.me(), ready: false, ping: L.ping });
    L.chat.push({ sys: true, text: `${this.me().name} joined`, ts: Date.now() });
    this.lobby = L; this._lobbyEmit(); return { ok: true, lobby: L };
  }
  joinCode(code) { const L = this.lobbies.find((x) => x.code === code.trim().toUpperCase()); return L ? this.join(L.id, L.password) : { error: 'No ' + this.terms.one.toLowerCase() + ' with that code' }; }
  leave() {
    const L = this.lobby; if (!L) return;
    L.members = L.members.filter((m) => !m.me);
    if (L.mine) this.lobbies = this.lobbies.filter((x) => x !== L);
    this.lobby = null; this._lobbyEmit(); OS.bus.emit('online:lobbies');
  }
  get amHost() { return !!this.lobby?.members.find((m) => m.me && m.host); }
  setReady(v) { const m = this.lobby?.members.find((x) => x.me); if (!m) return; m.ready = v; this._lobbyEmit(); }
  chat(text) { const L = this.lobby; if (!L || !text.trim()) return; L.chat.push({ who: this.me(), text: text.trim().slice(0, 200), ts: Date.now() }); this._lobbyEmit(); this._replyAt = Date.now() + 1500 + Math.random() * 2500; }
  kick(id) { const L = this.lobby; if (!L || !this.amHost) return; const m = L.members.find((x) => x.id === id); L.members = L.members.filter((x) => x.id !== id); if (m) L.chat.push({ sys: true, text: `${m.name} was removed`, ts: Date.now() }); this._lobbyEmit(); }
  update(patch) { if (!this.lobby || !this.amHost) return; Object.assign(this.lobby, patch); this.lobby.chat.push({ sys: true, text: 'Settings changed', ts: Date.now() }); this._lobbyEmit(); }
  invite(fid) {
    const f = this.friends.find((x) => x.id === fid), L = this.lobby; if (!f || !L) return;
    OS.ui?.toast(`Invite sent to ${f.name}`);
    if (f.status !== 'offline') setTimeout(() => { if (this.lobby === L && L.members.length < L.max && !L.members.find((m) => m.id === f.id)) { L.members.push({ ...f, ready: false, ping: 20 + Math.floor(Math.random() * 50) }); L.chat.push({ sys: true, text: `${f.name} joined from your invite`, ts: Date.now() }); f.status = 'lobby'; f.lobbyId = L.id; this._lobbyEmit(); } }, 2500 + Math.random() * 2500);
  }
  /** Host: start the session (everyone ready). */
  start() {
    const L = this.lobby; if (!L || !this.amHost || L.state !== 'open') return false;
    L.state = 'starting'; L.countdown = 5; L.chat.push({ sys: true, text: 'Session starting…', ts: Date.now() }); this._lobbyEmit(); return true;
  }
  /** Game / level code registers here; also available as OS.bus 'online:session'. */
  onSession(fn) { this.handlers.add(fn); return () => this.handlers.delete(fn); }
  _launch(L) {
    L.state = 'live';
    const r = this.region();
    L.session = { id: this.backend === 'gamelift' ? L.ref : this.backend === 'eos' ? 'sess_' + hex(24) : L.ref, startedAt: Date.now(),
      server: { ip: `${10 + Math.floor(Math.random() * 200)}.${Math.floor(Math.random() * 255)}.${Math.floor(Math.random() * 255)}.${Math.floor(Math.random() * 255)}`, port: 7777 + Math.floor(Math.random() * 40), region: r?.name } };
    const payload = { backend: this.backend, lobby: { id: L.id, code: L.code, name: L.name, ref: L.ref }, level: L.level, mode: L.mode, sessionId: L.session.id, server: L.session.server, players: L.members.map((m) => ({ id: m.id, name: m.name, car: m.car, host: !!m.host, me: !!m.me })) };
    OS.bus.emit('online:session', payload); this.handlers.forEach((h) => { try { h(payload); } catch (e) { console.error(e); } });
    OS.notifications?.post({ app: 'online', title: `Session live · ${L.level}`, text: `${L.modeName} · ${L.members.length} drivers · ${r?.name}`, action: { app: 'online' } });
    this._lobbyEmit();
  }
  endSession() { const L = this.lobby; if (!L) return; L.state = 'open'; L.session = null; L.members.forEach((m) => { m.ready = !!m.host && !m.me; }); L.chat.push({ sys: true, text: 'Back in the lobby', ts: Date.now() }); this._lobbyEmit(); }

  /** Season leaderboard rows (simulated, deterministic per player + season + mode). scope: global | region | friends. */
  leaderboard({ scope = 'global', season = '2026', mode = 'all' } = {}) {
    const rnd = (k) => { let x = 0; for (const c of k) x = (x * 31 + c.charCodeAt(0)) | 0; return () => { x = (x * 1103515245 + 12345) | 0; return ((x >>> 8) & 0xffff) / 65536; }; };
    const k = season === 'all' ? 3.2 : season === '2025' ? 1.1 : 0.7, mk = mode === 'all' ? 1 : mode === 'ranked' ? 0.5 : 0.25;
    const row = (p, me) => {
      const R = rnd(`${p.id}:${season}:${mode}`), skill = me ? 0.55 : Math.min(0.95, (p.level || 30) / 85 + R() * 0.15);
      const races = Math.round((60 + R() * 140) * k * mk), wins = Math.round(races * skill * 0.32), podiums = Math.round(races * Math.min(0.85, skill * 0.75));
      return { id: p.id, name: p.name, car: p.car, country: p.country || 'ZA', me: !!me, races, wins, podiums, poles: Math.round(races * skill * 0.2), fastest: Math.round(races * skill * 0.15),
        best: 58.2 + (1 - skill) * 6 + R() * 1.5, winRate: races ? wins / races : 0, sr: Math.round(1100 + skill * 1100 + R() * 120), xp: Math.round(races * (300 + skill * 520)), tier: 0 };
    };
    const extra = ['Kito_M', 'Zanele R', 'Thabo_GT', 'Sven Ek', 'Lucía P', 'Haru', 'Orbit9', 'Kai Lange', 'Nadia F', 'Pistonhead'].map((n, i) => ({ id: 'x' + i, name: n, car: pick(['Raptor RS', 'Volt Arrow', 'Banshee X', 'Atlas Rally', 'Zero GT1']), level: 20 + ((i * 37) % 60), country: ['ZA', 'ZA', 'ZA', 'SE', 'ES', 'JP', 'US', 'DE', 'FR', 'UK'][i] }));
    let pool = [...PLAYERS, ...extra];
    if (scope === 'friends') pool = this.friends.filter((f) => f.friend);
    if (scope === 'region') pool = pool.filter((p, i) => ['ZA', 'AR', 'PT', 'IN', 'UK', 'DE'].includes(p.country) || i % 3 === 0);
    const me = this.me(), rows = pool.map((p) => row(p, false));
    const meRow = row({ id: 'me', name: me.name, car: me.car, country: me.country, level: 42 }, true);
    const st = OS.services.account?.stats({ scope: 'online' });
    if (st && season === '2026' && mode === 'all') Object.assign(meRow, { races: Math.round(st.races * 0.35), wins: Math.round(st.wins * 0.35), podiums: Math.round(st.podiums * 0.35), sr: st.rating, winRate: st.winRate, best: Math.min(st.best, 70) });
    rows.push(meRow);
    const lv = Object.fromEntries(pool.map((p) => [p.id, p]));
    rows.forEach((r) => { r.tier = r.me ? (st?.rank.tier ?? 0) : tierOf(lv[r.id] || { level: 30 }); });
    return rows;
  }

  // ---- social ------------------------------------------------------------------------------------------
  post(text) { const p = { id: 'm' + hex(6), type: 'text', who: this.me(), text: text.trim().slice(0, 280), ts: Date.now(), likes: 0, comments: 0, mine: true }; this.myPosts.unshift(p); this._save(); OS.bus.emit('online:feed'); return p; }
  like(p) { p.liked = !p.liked; p.likes += p.liked ? 1 : -1; if (p.mine) this._save(); OS.bus.emit('online:feed'); }
  allPosts() { return [...this.myPosts, ...this.feed].sort((a, b) => b.ts - a.ts); }
  toggleFriend(id) { const f = this.friends.find((x) => x.id === id); if (!f) return; f.friend = !f.friend; if (f.friend) f.status = Math.random() > 0.5 ? 'online' : 'offline'; OS.bus.emit('online:feed'); OS.ui?.toast(f.friend ? `You and ${f.name} are now friends` : `Removed ${f.name}`); }

  _tick() {
    if (!this.connected) return;
    // lobby list churn
    if (Math.random() < 0.3) { const L = pick(this.lobbies); if (L && L !== this.lobby && !L.mine) { if (L.members.length < L.max && Math.random() < 0.6) L.members.push({ ...pick(PLAYERS), ready: false, ping: 30 }); else if (L.members.length > 1) L.members.pop(); OS.bus.emit('online:lobbies'); } }
    const L = this.lobby; if (!L) return;
    let ch = false;
    if (L.state === 'open') {
      if (L.members.length < L.max && Math.random() < (L.mine ? 0.2 : 0.08)) { const pool = PLAYERS.filter((p) => !L.members.find((m) => m.id === p.id)); if (pool.length) { const p = pick(pool); L.members.push({ ...p, ready: false, ping: 20 + Math.floor(Math.random() * 80) }); L.chat.push({ sys: true, text: `${p.name} joined`, ts: Date.now() }); ch = true; } }
      L.members.forEach((m) => { if (!m.me && !m.ready && Math.random() < 0.15) { m.ready = true; ch = true; } });
      if (Math.random() < 0.05 && L.members.length > 1) { const m = pick(L.members.filter((x) => !x.me)); if (m) { L.chat.push({ who: m, text: pick(CHAT), ts: Date.now() }); ch = true; } }
      // somebody else hosts: they start once everyone is ready
      if (!this.amHost && L.members.length > 1 && L.members.every((m) => m.ready)) { L.state = 'starting'; L.countdown = 5; L.chat.push({ sys: true, text: `${L.members[0].name} started the session`, ts: Date.now() }); ch = true; }
    } else if (L.state === 'starting') {
      L.countdown--; ch = true;
      if (L.countdown <= 0) this._launch(L);
    }
    if (this._replyAt && Date.now() > this._replyAt) { this._replyAt = 0; const m = pick(L.members.filter((x) => !x.me)); if (m) { L.chat.push({ who: m, text: pick(['👍', 'yes', 'ok', 'lol', 'sure', 'one sec', 'ready']), ts: Date.now() }); ch = true; } }
    if (ch) this._lobbyEmit();
  }
}
