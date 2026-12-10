// Online account service: Epic Online Services (EOS) sign-in, session, connection state, cloud save and career stats.
//
// The flows mirror the EOS SDK so a native build can swap this file for real calls one-for-one:
//   Auth interface    EOS_Auth_Login (LoginCredentialType below) → Epic Account ID + user auth token
//   Connect interface EOS_Connect_Login (EOS_ECT_EPIC with the Auth ID token, or a platform token) → Product User ID
//   then              Presence / Lobby / Player Data Storage (cloud save) / Stats, keyed by the Product User ID.
//
// Demo mode (default): no network. Every method plays its real UI (web sign-in page, device code, launcher
// exchange code…) and returns a believable session, so the OS can be built and tested offline.
// Live web sign-in: set an EOS client in Settings → Developer options → EOS configuration. "Epic Games account
// (web)" then opens the real Epic authorize page in a popup (Authorization Code flow, redirect to
// auth/epic-callback.html), and posts the code to YOUR backend's token endpoint, which holds the client secret,
// exchanges it with Epic and returns { account_id, displayName, expires_in, refresh_token? }.
//
// Events on OS.bus: account:changed (session, connection or settings changed) · account:stats
import { OS } from '../os/system.js';

export const LOGIN_METHODS = [
  { id: 'accountPortal', name: 'Epic Games account (web)', api: 'EOS_LCT_AccountPortal', icon: 'globe', desc: 'Sign in on the Epic Games web page. Supports email, Google, Apple, Steam, PlayStation, Xbox and Nintendo identities.', recommended: true },
  { id: 'deviceCode', name: 'Sign in with your phone', api: 'EOS_LCT_DeviceCode', icon: 'phone', desc: 'Shows a short code. Approve it at epicgames.com/activate on any phone or computer.' },
  { id: 'exchangeCode', name: 'Epic Games Launcher', api: 'EOS_LCT_ExchangeCode', icon: 'store', desc: 'Uses the one-time exchange code the launcher passes when it starts the game (-AUTH_PASSWORD).' },
  { id: 'persistentAuth', name: 'Remembered sign-in', api: 'EOS_LCT_PersistentAuth', icon: 'fingerprint', desc: 'Signs straight back in with the refresh token stored when you chose “Remember this device”.' },
  { id: 'connect', name: 'Platform account only', api: 'EOS_Connect_Login', icon: 'controller', desc: 'Steam, PlayStation, Xbox, Nintendo or this device’s ID. Creates a Product User ID without an Epic account (no Epic friends or presence).' },
  { id: 'photon', name: 'Photon account', api: 'Photon Custom Authentication', icon: 'globe', desc: 'Signed in through the Online app on Photon Cloud.', backend: true },
  { id: 'gamelift', name: 'Amazon Cognito', api: 'Cognito InitiateAuth → GameLift', icon: 'globe', desc: 'Signed in through the Online app on Amazon GameLift.', backend: true },
  { id: 'custom', name: 'Dedicated server', api: 'Token auth', icon: 'storage', desc: 'Signed in to a dedicated server through the Online app.', backend: true },
  { id: 'developer', name: 'Developer Authentication Tool', api: 'EOS_LCT_Developer', icon: 'code', desc: 'Signs in with a credential from the EOS DevAuthTool running on host:port. Development only.', dev: true },
];
export const CONNECT_PLATFORMS = [
  { id: 'steam', name: 'Steam', ect: 'EOS_ECT_STEAM_SESSION_TICKET' },
  { id: 'psn', name: 'PlayStation Network', ect: 'EOS_ECT_PSN_ID_TOKEN' },
  { id: 'xbl', name: 'Xbox network', ect: 'EOS_ECT_XBL_XSTS_TOKEN' },
  { id: 'nintendo', name: 'Nintendo Account', ect: 'EOS_ECT_NINTENDO_ID_TOKEN' },
  { id: 'device', name: 'This device', ect: 'EOS_ECT_DEVICEID_ACCESS_TOKEN' },
];
export const REGIONS = [
  { id: 'auto', name: 'Automatic' }, { id: 'euw', name: 'Europe West', ping: 38 }, { id: 'eun', name: 'Europe North', ping: 52 },
  { id: 'use', name: 'US East', ping: 96 }, { id: 'usw', name: 'US West', ping: 148 }, { id: 'sa', name: 'South America', ping: 171 },
  { id: 'me', name: 'Middle East', ping: 88 }, { id: 'af', name: 'Africa South', ping: 21 }, { id: 'asia', name: 'Asia', ping: 182 }, { id: 'oce', name: 'Oceania', ping: 214 },
];
/** Driver ranks; the rank badge's rev counter climbs one step per rank. */
export const RANKS = [
  { id: 'beginner', name: 'Beginner', xp: 0 },
  { id: 'rookie', name: 'Rookie', xp: 1000 },
  { id: 'amateur', name: 'Amateur', xp: 3000 },
  { id: 'club', name: 'Club Racer', xp: 6500 },
  { id: 'semipro', name: 'Semi-Pro', xp: 12000 },
  { id: 'pro', name: 'Pro', xp: 20000 },
  { id: 'elite', name: 'Elite', xp: 32000 },
  { id: 'master', name: 'Master', xp: 50000 },
];
export function rankFor(xp) {
  let tier = 0; RANKS.forEach((r, i) => { if (xp >= r.xp) tier = i; });
  const cur = RANKS[tier], next = RANKS[tier + 1] || null;
  return { tier, ...cur, next, progress: next ? (xp - cur.xp) / (next.xp - cur.xp) : 1, toNext: next ? next.xp - xp : 0 };
}

const hexId = (seed) => { let h = 2166136261 >>> 0, s = ''; for (let i = 0; i < 32; i++) { h ^= (seed.charCodeAt(i % seed.length) + i * 131); h = Math.imul(h, 16777619) >>> 0; s += (h & 15).toString(16); } return s; };
const rnd = (seed) => { let a = 0; for (const c of seed) a = (a * 31 + c.charCodeAt(0)) >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const maskEmail = (e) => { const [u, d] = e.split('@'); return `${u[0]}${'•'.repeat(Math.max(2, u.length - 2))}${u.slice(-1)}@${d}`; };

export class AccountService {
  constructor() {
    this.session = OS.storage.get('account.session', null);
    this.cfg = { clientId: '', productId: '', sandboxId: '', deploymentId: '', redirectUri: new URL('auth/epic-callback.html', location.href).href, tokenEndpoint: '', ...OS.storage.get('account.eos', {}) };
    this.lastSync = OS.storage.get('account.lastSync', 0);
    // tokens refresh on their own a few minutes before they expire (EOS does this inside the SDK)
    setInterval(() => this._tick(), 1000);
    OS.bus.on('settings', (e) => { if (e && ['onlineServices', 'appearOffline', 'region', 'cloudSave', 'crossplay'].some((k) => k in e)) this._emit(); });
    OS.bus.on('match:update', (s) => { if (s.phase === 'results' && this.session) { this._sync(); OS.bus.emit('account:stats'); } });
  }
  get signedIn() { return !!this.session; }
  get liveMode() { return !!(this.cfg.clientId && this.cfg.tokenEndpoint); }
  get hasRemembered() { return !!OS.storage.get('account.refresh', null); }
  /** online = signed in and online services switched on */
  get online() { return this.signedIn && OS.settings.get('onlineServices') !== false; }
  get status() { return !this.signedIn ? 'signedOut' : this.online ? 'online' : 'offline'; }
  region() {
    const id = OS.settings.get('region') || 'auto';
    if (id === 'auto') { const best = REGIONS.filter((r) => r.ping).sort((a, b) => a.ping - b.ping)[0]; return { ...best, auto: true }; }
    return REGIONS.find((r) => r.id === id) || REGIONS[1];
  }
  ping() { const r = this.region(); return Math.round(r.ping + Math.sin(Date.now() / 3000) * 3 + 2); }
  _emit() { OS.bus.emit('account:changed', this.session); }
  _save() { OS.storage.set('account.session', this.session); this._emit(); }
  setConfig(c) { Object.assign(this.cfg, c); OS.storage.set('account.eos', this.cfg); this._emit(); }

  // ---- sign-in -------------------------------------------------------------------------------------------
  /** Build the session an EOS login returns. `epic` false = Connect-only (Product User ID, no Epic Account ID). */
  _session({ method, displayName, email, epic = true, platform = null, remember = false, country = 'ZA', linked = [] }) {
    const now = Date.now(), seed = (email || displayName || 'guest') + (platform || '');
    const epicId = epic ? hexId('epic:' + seed) : null;
    return {
      method, displayName, email: email ? maskEmail(email) : null, epicId, puid: '0002' + hexId('puid:' + seed).slice(4), platform, country,
      linked: [...new Set([...(platform ? [CONNECT_PLATFORMS.find((p) => p.id === platform)?.name] : []), ...linked])].filter(Boolean),
      scopes: epic ? ['basic_profile', 'friends_list', 'presence', 'country'] : ['connect'],
      signedInAt: now, expiresAt: now + 2 * 3600e3, remember, seed,
    };
  }
  _finish(s) {
    this.session = s; this._save();
    if (s.remember) OS.storage.set('account.refresh', { method: s.method, displayName: s.displayName, seed: s.seed, email: s.email, epic: !!s.epicId, platform: s.platform, linked: s.linked });
    if (s.displayName && OS.settings.get('driverName') === 'Nomad') OS.settings.set('driverName', s.displayName.slice(0, 20));
    this._sync();
    OS.notifications?.post?.({ app: 'settings', icon: 'settings', title: 'Signed in to Frontier Online', text: `${s.displayName} · ${LOGIN_METHODS.find((m) => m.id === s.method)?.name || s.method}`, silent: true });
    return s;
  }
  /** Demo sign-in used by every method's UI once the user completes it. */
  completeLogin(opts) { return this._finish(this._session(opts)); }
  loginPersistent() {
    const r = OS.storage.get('account.refresh', null); if (!r) throw new Error('No remembered sign-in on this device');
    const s = this._session({ method: 'persistentAuth', displayName: r.displayName, epic: r.epic, platform: r.platform, remember: true, linked: r.linked });
    s.email = r.email; s.seed = r.seed; s.epicId = r.epic ? hexId('epic:' + r.seed) : null; s.puid = '0002' + hexId('puid:' + r.seed).slice(4);
    return this._finish(s);
  }
  /** Live mode: Epic authorize page in a popup → code → your backend exchanges it. */
  async loginWeb() {
    const c = this.cfg, state = Math.random().toString(36).slice(2);
    const url = `https://www.epicgames.com/id/authorize?client_id=${encodeURIComponent(c.clientId)}&response_type=code&scope=${encodeURIComponent('basic_profile friends_list presence country')}&redirect_uri=${encodeURIComponent(c.redirectUri)}&state=${state}`;
    const win = window.open(url, 'epic-login', 'width=520,height=760');
    if (!win) throw new Error('The sign-in window was blocked');
    const code = await new Promise((res, rej) => {
      const on = (e) => { if (e.origin !== location.origin || e.data?.type !== 'epic-auth') return; window.removeEventListener('message', on); clearInterval(poll); if (e.data.state !== state) rej(new Error('State mismatch')); else if (e.data.error) rej(new Error(e.data.error)); else res(e.data.code); };
      window.addEventListener('message', on);
      const poll = setInterval(() => { if (win.closed) { clearInterval(poll); window.removeEventListener('message', on); rej(new Error('Sign-in was cancelled')); } }, 500);
    });
    const r = await fetch(c.tokenEndpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code, redirect_uri: c.redirectUri }) });
    if (!r.ok) throw new Error(`Token exchange failed (${r.status})`);
    const t = await r.json();
    const s = this._session({ method: 'accountPortal', displayName: t.displayName || 'Epic player', email: null, remember: !!t.refresh_token });
    s.epicId = t.account_id || s.epicId; s.expiresAt = Date.now() + (t.expires_in || 7200) * 1000; s.live = true;
    return this._finish(s);
  }
  signOut({ forget = false } = {}) {
    if (!this.session) return;
    const name = this.session.displayName;
    this.session = null; this._save();
    if (forget) OS.storage.set('account.refresh', null);
    OS.ui?.toast?.(forget ? `Signed out · ${name} forgotten on this device` : `Signed out of ${name}`);
  }
  setRemember(on) {
    if (!this.session) return; this.session.remember = on; this._save();
    if (on) this._finish(this.session); else OS.storage.set('account.refresh', null);
  }
  _tick() {
    const s = this.session; if (!s) return;
    if (s.expiresAt - Date.now() < 5 * 60e3) { s.expiresAt = Date.now() + 2 * 3600e3; s.refreshedAt = Date.now(); this._save(); }
  }
  // ---- cloud save (Player Data Storage) --------------------------------------------------------------------
  _sync() { if (!this.online || !OS.settings.get('cloudSave')) return false; this.lastSync = Date.now(); OS.storage.set('account.lastSync', this.lastSync); this._emit(); return true; }
  syncNow() { return this._sync(); }

  // ---- stats ---------------------------------------------------------------------------------------------
  /** Career stats: the account's history from the stats service plus the races driven on this car. */
  /** Link / unlink a platform account to the signed-in Epic account (EOS_Connect_LinkAccount). */
  link(platformId) {
    const p = CONNECT_PLATFORMS.find((x) => x.id === platformId), s = this.session; if (!p || !s) return false;
    if (!s.linked.includes(p.name)) s.linked = [...s.linked, p.name];
    this._save(); return true;
  }
  unlink(platformId) {
    const p = CONNECT_PLATFORMS.find((x) => x.id === platformId), s = this.session; if (!p || !s) return false;
    s.linked = s.linked.filter((n) => n !== p.name); this._save(); return true;
  }
  /** Offline races (no account needed). The level / race code calls this with { position, of, map, mode, bestLap }. */
  recordOffline(r) {
    const list = OS.storage.get('account.offline', []);
    list.unshift({ position: r.position, of: r.of || 8, map: r.map || 'Free roam', mode: r.mode || 'Offline race', bestLap: r.bestLap || 999, delta: 0, ts: Date.now() });
    OS.storage.set('account.offline', list.slice(0, 50)); OS.bus.emit('account:stats', { offline: true });
  }
  get offlineHistory() { return OS.storage.get('account.offline', []); }
  /** Career stats. scope 'online' = synced account career (needs sign-in) · 'offline' = races on this vehicle without an account. */
  stats({ scope } = {}) {
    scope = scope || (this.session ? 'online' : 'offline');
    const online = scope === 'online' && !!this.session;
    const hist = online ? (OS.services.match?.state.history || []) : this.offlineHistory;
    const local = { races: hist.length, wins: hist.filter((r) => r.position === 1).length, podiums: hist.filter((r) => r.position <= 3).length,
      xp: hist.reduce((a, r) => a + 300 + Math.max(0, (r.of || 8) - r.position) * 60, 0), best: hist.reduce((b, r) => Math.min(b, r.bestLap || 999), 999) };
    let base = { races: 0, wins: 0, podiums: 0, poles: 0, fastest: 0, dnf: 0, km: 0, hours: 0, xp: 0, topSpeed: 0, best: 999, streak: 0 };
    if (online) {
      const R = rnd(this.session.seed || 'x'), races = 260 + Math.floor(R() * 140);
      base = { races, wins: Math.floor(races * (0.14 + R() * 0.06)), podiums: Math.floor(races * (0.36 + R() * 0.08)), poles: Math.floor(races * 0.11), fastest: Math.floor(races * 0.09),
        dnf: Math.floor(races * 0.04), km: Math.round(races * (38 + R() * 10)), hours: Math.round(races * 0.42), xp: 21000 + Math.floor(R() * 6000), topSpeed: 318 + Math.floor(R() * 24), best: 60.4 + R() * 2, streak: 2 + Math.floor(R() * 5) };
    }
    const s = { ...base, races: base.races + local.races, wins: base.wins + local.wins, podiums: base.podiums + local.podiums, xp: base.xp + local.xp, best: Math.min(base.best, local.best) };
    s.winRate = s.races ? s.wins / s.races : 0;
    s.scope = online ? 'online' : 'offline';
    s.rating = online ? (OS.services.match?.state.rating ?? 1480) : 1000;
    s.rank = rankFor(s.xp);
    s.recent = hist.slice(0, 6);
    // Race log: this vehicle's results first, then the account's synced history (seeded in demo mode).
    const MAPS = ['Desert Run', 'Neon Docks', 'Highland Pass', 'Metro Circuit', 'Coastal Sprint'], MODES = ['Ranked Race', 'Time Trial', 'Quick Race', 'Team Race'];
    const synced = [];
    if (online) {
      const R = rnd((this.session.seed || 'x') + ':log'); let t = Date.now() - 3600000 * (2 + R() * 5);
      for (let i = 0; i < 24; i++) {
        const of = 8 + Math.floor(R() * 5), roll = R(), dnf = roll < 0.05;
        const position = dnf ? of : roll < 0.2 ? 1 : roll < 0.42 ? 2 + Math.floor(R() * 2) : roll < 0.62 ? 4 + Math.floor(R() * 2) : 6 + Math.floor(R() * (of - 5));
        synced.push({ position, of, dnf, map: MAPS[Math.floor(R() * MAPS.length)], mode: MODES[Math.floor(R() * MODES.length)], bestLap: 60.4 + R() * 5, delta: Math.round((of / 2 - position) * 4 + (R() - 0.5) * 6), ts: t, events: 1 + Math.floor(R() * 4), dur: 180 + Math.floor(R() * 420) });
        t -= 3600000 * (4 + R() * 30);
      }
    }
    s.log = [...hist.map((r) => ({ ...r, dnf: false, events: 1, dur: Math.round((r.bestLap || 62) * 3) })), ...synced].sort((a, b) => b.ts - a.ts);
    const cls = (r) => (r.dnf ? 'dnf' : r.position === 1 ? 'win' : r.position <= 3 ? 'podium' : r.position <= 5 ? 'top5' : r.position <= r.of / 2 ? 'points' : 'finish');
    s.log.forEach((r) => { r.cls = cls(r); });
    s.breakdown = { win: s.wins, podium: Math.max(0, s.podiums - s.wins), top5: Math.round(s.races * 0.16), points: Math.round(s.races * 0.18), finish: Math.max(0, s.races - s.podiums - Math.round(s.races * 0.34) - s.dnf), dnf: s.dnf, poles: s.poles, fastest: s.fastest };
    const week = s.log.filter((r) => Date.now() - r.ts < 7 * 86400000);
    s.week = { races: week.length, wins: week.filter((r) => r.position === 1 && !r.dnf).length, podiums: week.filter((r) => r.position <= 3 && !r.dnf).length, sr: week.reduce((a, r) => a + (r.delta || 0), 0) };
    return s;
  }
}
