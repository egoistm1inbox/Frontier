// Connect — a browser-style social app for multiplayer. Pick a server backend (Epic Online Services,
// Photon Cloud, Amazon GameLift or a dedicated server), sign in on that provider's login page, then use the social
// site: a feed of friends' races, lobby / room / game-session search, create your own, join, ready up, chat, invite,
// and start. When a session goes live the service emits OS.bus 'online:session'; the game/level takes over there.
// The site uses the theme accent for its hero header (pill nav, big page title, description, actions, filters) over
// dark tables — Lobby (grouped by mode, Join / Leave, Public / Friends / Private) and Leaderboard.
// C++ port: ConnectActivity — BrowserChrome(history, url) + LoginPage(backend) + SiteShell(Home, Lobby, Leaderboard,
// CreateLobby, LobbyRoom, Friends, Profile) over OnlineService.
import { OS } from '../os/system.js';
import { App, useCss } from '../os/app.js';
import { h, icon, clear, button, segmented, toggle, avatar, timeAgo } from '../os/ui.js';
import { BACKENDS, BK, LEVELS, regionsFor, tierOf } from '../services/online.js';
import { MODES } from '../services/match.js';
import { RANKS, CONNECT_PLATFORMS } from '../services/account.js';
import { RankEmblem } from '../gfx/rankEmblem.js';
import { XpMeter } from '../gfx/rankBadge.js';

const SITE = 'connect.frontier.gg';
/** Connect mark: an open "C" with a live node in the gap (same as the launcher icon). */
const MARK = (sz = 18) => h('span', { class: 'cx-mark', style: { width: sz + 'px', height: sz + 'px' }, html: '<svg viewBox="0 0 100 100" width="100%" height="100%" aria-hidden="true"><path d="M62.6 30.2A26 26 0 1 0 62.6 69.8" fill="none" stroke="currentColor" stroke-width="13" stroke-linecap="round"/><circle cx="74" cy="50" r="9" fill="currentColor"/></svg>' });
const ART = { 'Inverted Reef': ['#2fd3c8', '#06243a'], 'Desert Run': ['#e8a640', '#3a1c08'], 'Neon Docks': ['#a46bff', '#0b1a4a'], 'Highland Pass': ['#3cf5a6', '#123a2a'], 'Metro Circuit': ['#3fa9ff', '#10203a'], 'Coastal Sprint': ['#3fc8ff', '#0a3048'] };
const art = (lv) => { const [a, b] = ART[lv] || ['#888', '#222']; return `radial-gradient(120% 140% at 85% 0%, ${a}cc, transparent 60%), linear-gradient(160deg, ${b}, #0b0c10)`; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const PRIV = { public: ['globe', 'Public'], friends: ['users', 'Friends only'], private: ['lock', 'Private'] };
const logo = (b, size = 44) => h('span', { class: `on-logo on-logo-${b.id}`, style: { width: size + 'px', height: size + 'px', fontSize: (b.logo.length > 1 ? size * 0.32 : size * 0.5) + 'px', background: b.color, color: b.ink } }, b.logo);
const nameFrom = (s) => { s = (s || '').split('@')[0].replace(/[^a-z0-9_]/gi, '').slice(0, 16); return s ? s.charAt(0).toUpperCase() + s.slice(1) : 'Driver'; };

export default class OnlineApp extends App {
  onCreate(intent) {
    useCss('online');
    this.O = OS.services.online; this.A = OS.services.account;
    this.hist = []; this.hi = -1; this.gfx = []; this.filters = { q: '', mode: 'all', level: 'all', privacy: 'all', space: false, friends: false, crossplay: false };
    this.draft = { name: '', mode: 'ranked', level: LEVELS[0], max: 12, privacy: 'public', password: '', ranked: true, crossplay: true, voice: true, jip: false };

    // browser chrome
    this.tabTitle = h('span', { class: 'ob-tab-t' }, 'Connect'); this.tabFav = h('span', { class: 'ob-fav' });
    this.btnBack = h('button', { class: 'ob-nb', title: 'Back', onClick: () => this.back() }, icon('back', 24));
    this.btnFwd = h('button', { class: 'ob-nb', title: 'Forward', onClick: () => this.fwd() }, icon('forward', 24));
    this.btnReload = h('button', { class: 'ob-nb', title: 'Reload', onClick: () => this.reload() }, icon('refresh', 22));
    this.urlLock = h('span', { class: 'ob-lock' });
    this.url = h('input', { class: 'ob-url-in', spellcheck: 'false', onKeydown: (e) => { if (e.key === 'Enter') { this.go(this.url.value); this.url.blur(); } }, onFocus: (e) => e.target.select() });
    this.conn = h('div', { class: 'ob-conn' });
    this.load = h('i', { class: 'ob-load' });
    const chrome = h('div', { class: 'ob-chrome' },
      h('div', { class: 'ob-tabs' }, h('div', { class: 'ob-tab on' }, this.tabFav, this.tabTitle, h('button', { class: 'ob-tab-x', title: 'Close', onClick: () => OS.wm.back() }, icon('close', 16))),
        h('button', { class: 'ob-tab-new', title: 'New tab', onClick: () => this.nav({ page: 'start' }) }, icon('plus', 18))),
      h('div', { class: 'ob-bar' }, this.btnBack, this.btnFwd, this.btnReload, h('div', { class: 'ob-url' }, this.urlLock, this.url), this.conn, this.load));
    this.view = h('div', { class: 'ob-view' });
    this.root.append(chrome, this.view);

    this.listen('online:changed', () => { this._chrome(); if (!this.O.connected && this.cur && !['start', 'login'].includes(this.cur.page)) this.nav({ page: 'start' }, true); else this._rail?.(); });
    this.listen('online:lobby', () => this._onLobby());
    this.listen('online:lobbies', () => { if (this.cur?.page === 'lobbies') this._list?.(); this._rail?.(); });
    this.listen('online:feed', () => { if (this.cur?.page === 'home') this.render(); else if (this.cur?.page === 'friends') this.render(); });
    this.listen('account:changed', () => this._chrome());
    this.every(1000, () => { this.root.querySelectorAll('[data-ping]').forEach((e) => { e.textContent = this.O.connected ? `${this.O.ping()} ms` : '—'; }); });

    this._msg = (e) => this._onFrameMsg(e); window.addEventListener('message', this._msg);
    this.listen('settings:accent', () => this._frameAccent());
    this.nav(this._routeFor(intent));
  }
  onIntent(it) { this.nav(this._routeFor(it)); }
  onBack() { if (this.hi > 0) { this.back(); return true; } return false; }
  onDestroy() { this._gfxClear(); window.removeEventListener('message', this._msg); }
  _routeFor(it) {
    if (it?.page) return it;
    if (!this.O.connected) return { page: 'start' };
    return { page: 'home' };
  }

  // ---- browser history ---------------------------------------------------------------------------------
  nav(route, replace = false) {
    const need = !['start', 'login'].includes(route.page);
    if (need && !this.O.connected) route = { page: 'start' };
    // The Lobby section is the full lobby + chat page (lobby/index.html): browse, create and rooms all live there.
    if (route.page === 'create') route = { page: 'lobbies', create: true };
    if (route.page === 'lobby') route = { page: 'lobbies', q: this.O.byId(route.id)?.host || '' };
    if (replace && this.hi >= 0) this.hist[this.hi] = route; else { this.hist = this.hist.slice(0, this.hi + 1); this.hist.push(route); this.hi++; }
    this.render(true);
  }
  back() { if (this.hi > 0) { this.hi--; this.render(true); } }
  fwd() { if (this.hi < this.hist.length - 1) { this.hi++; this.render(true); } }
  reload() { if (this.cur?.page === 'lobbies' && this.O.connected) { this.O._seed(); } this.render(true); }
  get cur() { return this.hist[this.hi]; }
  /** Typed address → route. */
  go(text) {
    const t = text.trim(); if (!t) return;
    const m = (re) => t.match(re);
    if (/^frontier:\/\/(online|connect)\/?$/i.test(t) || /^about:|^frontier:/i.test(t)) return this.nav({ page: 'start' });
    const bk = BACKENDS.find((b) => t.includes(new URL(b.url).host)); if (bk) return this.nav({ page: 'login', b: bk.id });
    if (m(/\/lobby\/([A-Z0-9]{6})/i)) { const L = this.O.lobbies.find((x) => x.code === m(/\/lobby\/([A-Z0-9]{6})/i)[1].toUpperCase()); return L ? this.nav({ page: 'lobby', id: L.id }) : this.nav({ page: 'notfound', what: t }); }
    if (m(/\/lobbies\/new/)) return this.nav({ page: 'create' });
    if (m(/\/lobbies/)) { const q = new URL(t.startsWith('http') ? t : 'https://' + t).searchParams.get('q') || ''; this.filters.q = q; return this.nav({ page: 'lobbies' }); }
    if (m(/\/friends/)) return this.nav({ page: 'friends' });
    if (m(/\/leaderboard/)) return this.nav({ page: 'leaderboard' });
    if (m(/\/u\//)) return this.nav({ page: 'profile' });
    if (m(/\/home|connect\.frontier\.gg\/?$/)) return this.nav({ page: 'home' });
    if (this.O.connected) { this.filters.q = t; return this.nav({ page: 'lobbies' }); }
    this.nav({ page: 'notfound', what: t });
  }
  _urlFor(r) {
    const b = BK[r.b] || this.O.info;
    switch (r.page) {
      case 'start': return 'frontier://connect';
      case 'login': return BK[r.b].url;
      case 'home': return `https://${SITE}/home`;
      case 'lobbies': return `https://${SITE}/lobbies${this.filters.q ? '?q=' + encodeURIComponent(this.filters.q) : ''}`;
      case 'create': return `https://${SITE}/lobbies/new`;
      case 'lobby': { const L = this.O.byId(r.id); return `https://${SITE}/lobby/${L?.code || ''}`; }
      case 'friends': return `https://${SITE}/friends`;
      case 'leaderboard': return `https://${SITE}/leaderboard`;
      case 'profile': return `https://${SITE}/u/${encodeURIComponent(this.O.me().name)}`;
      default: return r.what || `https://${SITE}/404` + (b ? '' : '');
    }
  }
  _chrome() {
    const r = this.cur; if (!r) return;
    this.url.value = this._urlFor(r);
    const secure = this.url.value.startsWith('https');
    clear(this.urlLock).append(icon(secure ? 'lock' : 'globe', 16));
    this.btnBack.disabled = this.hi <= 0; this.btnFwd.disabled = this.hi >= this.hist.length - 1;
    const titles = { start: 'New tab', login: r.b && `Sign in · ${BK[r.b].name}`, home: 'Home', lobbies: 'Lobby', leaderboard: 'Leaderboard', create: this.O.terms.create, lobby: this.O.byId(r.id)?.name || this.O.terms.one, friends: 'Friends', profile: 'Profile', notfound: 'Not found' };
    this.tabTitle.textContent = `${titles[r.page] || 'Connect'}${['start', 'login'].includes(r.page) ? '' : ' · Connect'}`;
    clear(this.tabFav).append(r.page === 'login' ? logo(BK[r.b], 18) : h('span', { class: 'on-fo' }, MARK(14)));
    const b = this.O.info;
    clear(this.conn).append(this.O.connected
      ? h('button', { class: 'ob-conn-b', title: 'Connection', onClick: () => this._connMenu() }, logo(b, 26), h('span', null, b.short), h('i', { class: 'ob-dot' }), h('b', { dataset: { ping: 1 } }, `${this.O.ping()} ms`))
      : h('span', { class: 'ob-conn-off' }, icon('connectionOff', 20), 'Not connected'));
  }
  async _loading(ms = 380) { this.load.classList.remove('go'); void this.load.offsetWidth; this.load.classList.add('go'); await wait(ms); }
  _gfxClear() { this.gfx.forEach((g) => g.destroy()); this.gfx = []; }
  _emblem(tier, size, opts = {}) {
    const c = h('canvas', { class: 'on-emblem', style: { width: size + 'px', height: size + 'px' } });
    requestAnimationFrame(() => { if (c.isConnected) this.gfx.push(new RankEmblem(c, { tier, interactive: false, animate: false, ...opts })); });
    return c;
  }

  render(navigated = false) {
    const r = this.cur; if (!r) return;
    this._chrome(); this._gfxClear(); this._rail = null; this._list = null; this._lobbyParts = null; this._frame = null;
    if (navigated) this._loading();
    const fn = this['pg_' + r.page] || this.pg_notfound;
    const el = fn.call(this, r);
    const page = ['start', 'login', 'notfound', 'lobbies'].includes(r.page) ? el : this._shell(r, el);
    clear(this.view).append(page);
    if (navigated) this.view.scrollTop = 0;
  }

  // ---- start page (new tab): pick the server ------------------------------------------------------------
  pg_start() {
    const A = this.A, s = A.session, off = OS.settings.get('onlineServices') === false;
    return h('div', { class: 'on-start' },
      h('div', { class: 'on-start-h' }, h('span', { class: 'on-fo big' }, MARK(48)), h('div', null, h('h1', null, 'Connect'), h('p', null, 'Choose a server to sign in to. Once you are in, find a lobby or start your own.'))),
      off ? h('div', { class: 'on-warn' }, icon('warning', 22), h('span', null, 'Online services are switched off on this vehicle.'), button('Turn on', { small: true, onClick: () => { OS.settings.set('onlineServices', true); this.render(); } })) : null,
      h('div', { class: 'on-servers' }, ...BACKENDS.map((b) => {
        const r = regionsFor(b.id).filter((x) => x.ping).sort((x, y) => x.ping - y.ping)[0];
        return h('button', { class: `on-server ${this.O.backend === b.id ? 'cur' : ''}`, style: { '--bk': b.color }, onClick: () => this.nav({ page: 'login', b: b.id }) },
          h('div', { class: 'on-server-top' }, logo(b, 56), h('div', null, h('b', null, b.name), h('code', null, b.host))),
          h('ul', null, ...b.features.map((f) => h('li', null, icon('check', 16), f))),
          h('div', { class: 'on-server-f' }, h('span', null, icon('signal', 18), `${r.name} · ${r.ping} ms`), h('span', { class: 'on-go' }, this.O.backend === b.id ? 'Connected' : 'Sign in', icon('forward', 18))));
      })),
      h('div', { class: 'on-start-acc' }, s
        ? h('span', null, avatar(s.displayName, 30), `Signed in on this vehicle as `, h('b', null, s.displayName), ` · every server can use this account`)
        : h('span', null, icon('person', 20), 'Playing offline as ', h('b', null, OS.settings.get('driverName')), ' · signing in to a server creates your online profile')));
  }

  // ---- provider login pages ----------------------------------------------------------------------------
  pg_login(r) {
    const b = BK[r.b], A = this.A, s = A.session;
    const regions = regionsFor(b.id);
    let region = (this.O.backend === b.id && this.O.regionId) || (b.id === 'photon' ? 'best' : b.id === 'gamelift' ? 'af-south-1' : 'auto');
    const err = h('div', { class: 'lg-err' }), stage = h('div', { class: 'lg-stage' });
    const field = (label, type, ph, val = '') => { const i = h('input', { class: 'lg-in', type, placeholder: ph, value: val, autocomplete: 'off' }); return [h('label', { class: 'lg-l' }, label, i), i]; };
    const regionSel = h('select', { class: 'lg-in', onChange: (e) => { region = e.target.value; } }, ...regions.map((x) => h('option', { value: x.id, selected: x.id === region }, `${x.name}${x.ping ? ` · ${x.ping} ms` : ''}`)));
    const remember = h('input', { type: 'checkbox', checked: true });
    const finish = async (calls, sess) => {
      err.textContent = '';
      const list = h('div', { class: 'lg-steps' });
      clear(stage).append(h('div', { class: 'lg-spin' }), list);
      for (const c of calls) { list.append(h('div', { class: 'lg-step' }, icon('check', 16), h('code', null, c))); await wait(330); }
      if (sess) A.completeLogin({ ...sess, remember: remember.checked });
      this.O.connect(b.id, { region });
      await wait(250);
      this.hist = []; this.hi = -1; this.nav({ page: 'home' });
    };
    const cont = s ? h('button', { class: 'lg-cont', onClick: () => finish(
      b.id === 'eos' ? ['EOS_Auth_CopyUserAuthToken', 'EOS_Connect_Login (EOS_ECT_EPIC_ID_TOKEN)', 'EOS_Lobby_AddNotifyLobbyUpdateReceived'] :
      b.id === 'photon' ? ['AuthenticationValues { AuthType = Epic, token }', 'ConnectUsingSettings (NameServer ns.photonengine.io)', `OpGetRegions → ${region}`, 'OpJoinLobby (default)'] :
      b.id === 'gamelift' ? ['POST /auth/eos-exchange (backend)', 'Cognito GetId + GetCredentialsForIdentity', 'DescribeFleetAttributes', 'SearchGameSessions'] :
      ['POST /auth/token (EOS id token)', 'GET /lobbies'], null) },
      avatar(s.displayName, 40), h('div', null, h('b', null, `Continue as ${s.displayName}`), h('span', null, b.id === 'eos' ? 'Signed in on this vehicle' : `Use your Frontier account on ${b.short}`)), icon('forward', 20)) : null;
    const or = s ? h('div', { class: 'lg-or' }, h('span', null, 'or sign in with another account')) : null;
    const fail = (m) => { err.textContent = m; };

    let card;
    if (b.id === 'eos') {
      const [lE, e] = field('Email', 'email', 'Email address'), [lP, p] = field('Password', 'password', 'Password');
      const plats = [['steam', '#1b2838', 'S', 'Steam'], ['psn', '#0070d1', 'P', 'PlayStation'], ['xbl', '#107c10', 'X', 'Xbox'], ['nintendo', '#e60012', 'N', 'Nintendo'], ['google', '#fff', 'G', 'Google'], ['apple', '#000', '', 'Apple']];
      card = h('div', { class: 'lg-card lg-eos' },
        h('div', { class: 'lg-eos-logo' }, h('span', null, 'EPIC'), h('small', null, 'GAMES')),
        h('h2', null, 'Sign in'), cont, or,
        h('div', { class: 'lg-plats' }, ...plats.map(([id, bg, L, n]) => h('button', { class: 'lg-plat', title: `Sign in with ${n}`, style: { background: bg, color: id === 'google' ? '#222' : '#fff' }, onClick: () => {
          const P = CONNECT_PLATFORMS.find((x) => x.id === id);
          finish([`${P ? P.name : n} sign-in`, `EOS_Connect_Login (${P?.ect || 'EOS_ECT_OPENID_ACCESS_TOKEN'})`, 'EOS_Connect_CreateUser'], { method: P ? 'connect' : 'accountPortal', displayName: `${n}Driver`, epic: !P, platform: P ? id : null });
        } }, id === 'apple' ? icon('user', 20) : L))),
        h('div', { class: 'lg-or' }, h('span', null, 'or with Epic Games')),
        lE, lP, h('label', { class: 'lg-l' }, 'Region', regionSel), stage, err,
        h('label', { class: 'lg-check' }, remember, 'Remember me'),
        h('button', { class: 'lg-submit', onClick: () => { if (!/\S+@\S+\.\S+/.test(e.value)) return fail('Enter a valid email address'); if (p.value.length < 4) return fail('Enter your password'); finish(['EOS_Auth_Login (EOS_LCT_Password)', 'EOS_Auth_CopyIdToken', 'EOS_Connect_Login (EOS_ECT_EPIC_ID_TOKEN)'], { method: 'accountPortal', displayName: nameFrom(e.value), email: e.value, epic: true }); } }, 'Sign in now'),
        h('div', { class: 'lg-foot' }, h('a', null, 'Forgot your password?'), h('a', null, 'Create account')),
        h('code', { class: 'lg-api' }, 'EOS_Auth_Login · EOS_Connect_Login'));
    } else if (b.id === 'photon') {
      const [lE, e] = field('Email', 'email', 'name@example.com'), [lP, p] = field('Password', 'password', '••••••••');
      card = h('div', { class: 'lg-card lg-photon' },
        h('div', { class: 'lg-photon-h' }, h('span', { class: 'lg-photon-logo' }, 'photon'), h('small', null, 'ENGINE')),
        h('div', { class: 'lg-pad' },
          h('h2', null, 'Sign in to Photon'), cont, or, lE, lP,
          h('label', { class: 'lg-l' }, 'Region', regionSel),
          h('div', { class: 'lg-kv' }, h('span', null, 'App ID (Realtime)'), h('code', null, '6f1c9e2a-••••-4c1e-b7a2-frontier')),
          h('div', { class: 'lg-kv' }, h('span', null, 'Auth'), h('code', null, 'Custom Authentication')),
          stage, err, h('label', { class: 'lg-check' }, remember, 'Keep me signed in'),
          h('button', { class: 'lg-submit', onClick: () => { if (!/\S+@\S+\.\S+/.test(e.value)) return fail('Enter a valid email address'); if (p.value.length < 4) return fail('Enter your password'); finish(['AuthenticationValues { AuthType = Custom }', 'ConnectUsingSettings (NameServer)', `OpGetRegions → ${region}`, 'OpJoinLobby (default)'], { method: 'photon', displayName: nameFrom(e.value), email: e.value, epic: false }); } }, 'Sign in'),
          h('div', { class: 'lg-foot' }, h('a', null, 'Forgot password?'), h('a', null, 'Register'))));
    } else if (b.id === 'gamelift') {
      const [lE, e] = field('Username', 'text', 'Username'), [lP, p] = field('Password', 'password', 'Password');
      card = h('div', { class: 'lg-card lg-aws' },
        h('div', { class: 'lg-aws-h' }, h('span', { class: 'lg-aws-logo' }, 'aws'), h('small', null, 'GameLift · Cognito')),
        h('div', { class: 'lg-pad' }, cont, or,
          h('div', { class: 'lg-fed' }, ...[['Google', 'G'], ['Apple', ''], ['Amazon', 'a']].map(([n, L]) => h('button', { onClick: () => finish([`Cognito federated sign-in (${n})`, 'Cognito GetId + GetCredentialsForIdentity', 'SearchGameSessions'], { method: 'gamelift', displayName: `${n}Racer`, epic: false }) }, h('i', null, L || icon('user', 14)), `Continue with ${n}`))),
          h('div', { class: 'lg-or' }, h('span', null, 'or')),
          h('p', { class: 'lg-sub' }, 'Sign in with your username and password'), lE, lP,
          h('label', { class: 'lg-l' }, 'Fleet region', regionSel), stage, err,
          h('a', { class: 'lg-link' }, 'Forgot your password?'),
          h('button', { class: 'lg-submit', onClick: () => { if (e.value.trim().length < 2) return fail('Enter your username'); if (p.value.length < 4) return fail('Incorrect username or password.'); finish(['Cognito InitiateAuth (USER_SRP_AUTH)', 'RespondToAuthChallenge', 'GetCredentialsForIdentity', `DescribeFleetAttributes (${region})`, 'SearchGameSessions'], { method: 'gamelift', displayName: nameFrom(e.value), epic: false }); } }, 'Sign in'),
          h('p', { class: 'lg-sub' }, 'Need an account? ', h('a', { class: 'lg-link' }, 'Sign up'))));
    } else {
      const [lH, host] = field('Server address', 'text', 'host:port', 'play.frontier.local:7777'), [lE, e] = field('Username', 'text', 'Username', s?.displayName || OS.settings.get('driverName')), [lP, p] = field('Server password / token', 'password', 'Optional');
      card = h('div', { class: 'lg-card lg-srv' },
        h('div', { class: 'lg-srv-h' }, logo(b, 48), h('div', null, h('b', null, 'Connect to a server'), h('span', null, 'LAN or internet · token auth'))),
        h('div', { class: 'lg-pad' }, cont, or, lH, lE, lP, stage, err,
          h('button', { class: 'lg-submit', onClick: () => { if (!/^[\w.-]+(:\d+)?$/.test(host.value.trim())) return fail('Enter host or host:port'); if (e.value.trim().length < 2) return fail('Enter a username'); finish([`TCP connect ${host.value.trim()}`, 'GET /info → Frontier Server 1.4', 'POST /auth/token', 'GET /lobbies'], { method: 'custom', displayName: e.value.trim().slice(0, 16), epic: false }); } }, 'Connect')));
    }
    return h('div', { class: `lg-page lg-page-${b.id}` }, card,
      h('div', { class: 'lg-note' }, icon('info', 16), this.A.liveMode && b.id === 'eos' ? 'Live EOS configured' : 'Demo backend: sign-in and lobbies are simulated on this vehicle.'));
  }
  pg_notfound(r) {
    return h('div', { class: 'on-404' }, h('b', null, '404'), h('p', null, `Can't open ${r.what || 'that page'}`), button('Go to start page', { onClick: () => this.nav({ page: 'start' }) }));
  }

  // ---- site shell: accent hero (logo, pill nav, big title, description, actions, filter bar) + dark body -----
  /** Every social page returns { title, desc, actions, bar, body, small }. */
  _shell(r, P) {
    const O = this.O, me = O.me(), b = O.info;
    const pill = (page, label, extra) => h('button', { class: `cx-pill ${r.page === page ? 'on' : ''}`, onClick: () => this.nav(page === 'lobby' ? { page, id: O.lobby?.id } : { page }) }, label, extra || null);
    const top = h('div', { class: 'cx-top' },
      h('button', { class: 'cx-logo', onClick: () => this.nav({ page: 'home' }) }, MARK(20), 'CONNECT'),
      h('nav', { class: 'cx-pills' }, pill('home', 'Home'), pill('lobbies', 'Lobby'), pill('leaderboard', 'Leaderboard'), pill('friends', 'Friends')),
      h('button', { class: 'cx-srv', title: 'Server', onClick: () => this._connMenu() }, logo(b, 24), h('span', null, b.short), h('i', { class: 'ob-dot' }), h('b', { dataset: { ping: 1 } }, `${O.ping()} ms`)),
      h('button', { class: `cx-me ${r.page === 'profile' ? 'on' : ''}`, onClick: () => this.nav({ page: 'profile' }) }, avatar(me.name, 34, 'rgba(0,0,0,.35)'), h('span', null, me.name), icon('chevDown', 16)));
    const hero = h('section', { class: `cx-hero ${P.small ? 'small' : ''} ${P.hero ? 'custom' : ''}` }, top,
      P.hero || h('div', { class: 'cx-hero-b' },
        h('h1', { class: 'cx-title' }, P.title),
        h('div', { class: 'cx-hero-r' }, P.desc ? h('p', { class: 'cx-desc' }, P.desc) : h('span'), P.actions ? h('div', { class: 'cx-acts' }, ...[].concat(P.actions).filter(Boolean)) : null)),
      P.bar ? h('div', { class: 'cx-bar' }, ...[].concat(P.bar).filter(Boolean)) : null);
    return h('div', { class: 'cx' }, hero, h('div', { class: 'cx-body' }, P.body));
  }
  _connMenu() {
    const O = this.O;
    OS.ui.menu?.(this.conn, [{ label: `${O.info.name} · ${O.region().name}`, icon: 'signal', onClick: () => {} }, '-', { label: 'Switch server', icon: 'swapH', onClick: () => this.nav({ page: 'start' }) }, { label: 'Sign out of server', icon: 'logout', onClick: () => { O.disconnect(); this.hist = []; this.hi = -1; this.nav({ page: 'start' }); } }]);
  }
  /** Hero action button (light pill on the accent, like "Learn more +"). */
  _hb(label, onClick, ic, cls = '') { return h('button', { class: `cx-hb ${cls}`, onClick }, label, ic ? icon(ic, 16) : null); }
  _sel(value, opts, onChange) { return h('label', { class: 'cx-sel' }, h('select', { onChange: (e) => onChange(e.target.value) }, ...opts.map(([v, l]) => h('option', { value: v, selected: v === value }, l))), icon('chevDown', 16)); }
  _find(ph, value, onInput) { return h('label', { class: 'cx-find' }, icon('search', 18), h('input', { placeholder: ph, value, onInput: (e) => onInput(e.target.value) })); }

  // ---- home: a race hub — driver card in the hero, Jump in (lobby cards), activity, friends, standings ----------
  pg_home() {
    const O = this.O, A = this.A, me = O.me(), st = A.stats({ scope: 'online' }), R = st.rank;
    const hr = new Date().getHours(), hello = hr < 5 ? 'Late night' : hr < 12 ? 'Good morning' : hr < 18 ? 'Good afternoon' : 'Good evening';
    const fo = O.friends.filter((f) => f.friend && f.status !== 'offline');
    const open = O.lobbies.filter((L) => L.state === 'open');
    const players = O.lobbies.reduce((n, L) => n + L.members.length, 0);

    // hero: emblem + name + rank + XP bar · season stats + actions
    const tile = (v, l) => h('div', { class: 'hx-tile' }, h('b', null, v), h('span', null, l));
    const hero = h('div', { class: 'hx' },
      h('button', { class: 'hx-em', title: `${R.name} · open your profile`, onClick: () => this.nav({ page: 'profile' }) }, this._emblem(R.tier, 300, { animate: true, interactive: true })),
      h('div', { class: 'hx-id' },
        h('span', { class: 'hx-hello' }, `${hello},`),
        h('h1', { class: 'hx-name' }, me.name),
        h('div', { class: 'hx-rank' }, h('b', null, R.name), h('span', null, `${st.xp.toLocaleString()} XP`), h('i'), h('span', null, `SR ${st.rating}`)),
        h('div', { class: 'hx-xp' }, h('div', { class: 'hx-xp-bar' }, h('i', { style: { width: `${Math.round(R.progress * 100)}%` } })),
          h('span', null, R.next ? `${R.toNext.toLocaleString()} XP to ${R.next.name}` : 'Top rank reached'))),
      h('div', { class: 'hx-r' },
        h('div', { class: 'hx-tiles' }, tile(st.races.toLocaleString(), 'Races'), tile(st.wins.toLocaleString(), 'Wins'), tile(st.podiums.toLocaleString(), 'Podiums'), tile(`${(st.winRate * 100).toFixed(1)}%`, 'Win rate')),
        h('div', { class: 'cx-acts' }, this._hb(`Find a ${O.terms.one.toLowerCase()}`, () => this.nav({ page: 'lobbies' }), 'search', 'soft'), this._hb(O.terms.create, () => this.nav({ page: 'create' }), 'plus'))));

    // Jump in: open lobbies, friends first, then fullest
    const inL = (L) => O.friends.filter((f) => f.friend && f.lobbyId === L.id);
    const score = (L) => (inL(L).length ? 100 : 0) + L.members.length / L.max * 10 + (L.privacy === 'public' ? 5 : 0);
    const picks = [...open].filter((L) => L.members.length < L.max && L !== O.lobby).sort((a, c) => score(c) - score(a)).slice(0, 3);
    const card = (L) => {
      const frs = inL(L);
      return h('article', { class: 'hj', style: { background: art(L.level) } },
        h('div', { class: 'hj-top' }, h('em', null, L.modeName), h('span', null, icon(PRIV[L.privacy][0], 14), PRIV[L.privacy][1]), L.ranked ? h('span', null, 'Ranked') : null),
        h('div', { class: 'hj-mid' }, h('small', null, L.level), h('b', null, L.name), h('span', null, `Hosted by ${L.members[0]?.name || '—'}`)),
        h('div', { class: 'hj-fill' }, ...Array.from({ length: L.max }, (_, i) => h('i', { class: i < L.members.length ? 'on' : '' }))),
        h('div', { class: 'hj-foot' },
          h('div', { class: 'hj-who' }, h('div', { class: 'hj-avs' }, ...L.members.slice(0, 4).map((m) => avatar(m.name, 32))), h('span', null, `${L.members.length}/${L.max}`, ' drivers', frs.length ? h('b', null, ` · ${frs.map((f) => f.name.split(/[ _]/)[0]).join(', ')}`) : null)),
          this._lobbyAction(L)));
    };
    const jump = h('section', { class: 'hs' },
      h('div', { class: 'hs-h' }, h('h2', null, 'Jump in'), h('span', { class: 'muted' }, `${open.length} open · ${players} drivers on ${O.info.short}`), h('button', { class: 'hs-more', onClick: () => this.nav({ page: 'lobbies' }) }, 'All lobbies', icon('chevRight', 16))),
      picks.length ? h('div', { class: 'hj-grid' }, ...picks.map(card)) : h('div', { class: 'sx-empty small' }, h('span', null, 'No open lobbies right now — create one.')));

    // activity: compact rows + one-line composer
    const input = h('input', { class: 'ha-in', placeholder: `Share something, ${me.name}…`, maxlength: 280, onKeydown: (e) => { if (e.key === 'Enter') send(); } });
    const send = () => { if (!input.value.trim()) return; O.post(input.value); input.value = ''; };
    const line = (p) => {
      const who = p.who, L = p.type === 'host' && O.byId(p.lobbyId);
      const what = p.type === 'host' ? (L ? ['is hosting ', h('b', null, L.name), ` · ${L.level}`] : ['hosted a lobby that has closed'])
        : p.type === 'record' ? [`${p.text.charAt(0).toLowerCase()}${p.text.slice(1)} · `, h('b', { class: 'ha-lap' }, p.lap)]
        : p.type === 'rank' ? ['reached ', h('b', null, RANKS[p.tier].name)] : null;
      const ic = { host: 'flag', record: 'timer', rank: 'star' }[p.type];
      return h('div', { class: `ha ${p.type}` },
        h('span', { class: 'ha-av' }, avatar(who.name, 40, who.me ? 'var(--accent)' : null), ic ? h('i', null, icon(ic, 12)) : null),
        h('div', { class: 'ha-t' }, what ? h('p', null, h('b', null, who.me ? 'You' : who.name), ' ', ...what) : h('p', null, h('b', null, who.me ? 'You' : who.name), h('span', { class: 'ha-q' }, p.text)), h('span', null, `${timeAgo(p.ts)} ago`)),
        h('button', { class: `ha-like ${p.liked ? 'on' : ''}`, onClick: () => O.like(p) }, icon(p.liked ? 'heartFill' : 'heart', 18), String(p.likes)),
        L ? this._lobbyAction(L) : null);
    };
    const activity = h('section', { class: 'hs' },
      h('div', { class: 'hs-h' }, h('h2', null, 'Activity'), h('span', { class: 'muted' }, 'Friends and drivers you race with')),
      h('div', { class: 'sx-box ha-box' },
        h('div', { class: 'ha-compose' }, avatar(me.name, 40, 'var(--accent)'), input, this._act('Post', send)),
        ...O.allPosts().slice(0, 8).map(line)));

    // rail: your lobby · friends online · standings
    const rail = h('aside', { class: 'cx-rail' });
    this._rail = () => {
      const L = O.lobby, fo2 = O.friends.filter((f) => f.friend && f.status !== 'offline');
      const lb = O.leaderboard({ scope: 'region' }).sort((a, c) => c.xp - a.xp); lb.forEach((r, i) => { r.pos = i + 1; });
      const mine = lb.find((r) => r.me), top = lb.slice(0, 5);
      const lrow = (r) => h('div', { class: `hl ${r.me ? 'me' : ''}` }, h('span', { class: `hl-n p${r.pos}` }, String(r.pos)), avatar(r.name, 30, r.me ? 'var(--accent)' : null), h('b', null, r.me ? 'You' : r.name), h('span', null, RANKS[r.tier].name), h('em', null, r.xp >= 10000 ? `${(r.xp / 1000).toFixed(1)}k` : r.xp.toLocaleString()));
      clear(rail).append(
        L ? h('div', { class: 'sx-box sx-mine' }, h('div', { class: 'sx-box-h' }, `Your ${O.terms.one.toLowerCase()}`), h('div', { class: 'sx-mine-art', style: { background: art(L.level) } }, h('b', null, L.name), h('span', null, `${L.level} · ${L.modeName}`)),
          h('div', { class: 'sx-mine-f' }, h('span', null, `${L.members.length}/${L.max} · ${L.members.filter((m) => m.ready).length} ready`), L.state === 'live' ? h('em', { class: 'live' }, 'LIVE') : L.state === 'starting' ? h('em', null, `Starting ${L.countdown}`) : null, button('Open', { small: true, onClick: () => this.nav({ page: 'lobby', id: L.id }) }))) : null,
        h('div', { class: 'sx-box' }, h('div', { class: 'sx-box-h' }, `Friends online · ${fo2.length}`, h('button', { class: 'hs-more sm', onClick: () => this.nav({ page: 'friends' }) }, 'All', icon('chevRight', 14))),
          ...fo2.slice(0, 6).map((f) => { const FL = f.lobbyId && O.byId(f.lobbyId); return h('div', { class: 'sx-fr' }, h('span', { class: 'sx-av' }, avatar(f.name, 38), h('i', { class: f.status })), h('div', null, h('b', null, f.name), h('span', null, FL ? `In ${FL.name}` : 'Online')),
            FL && FL !== O.lobby ? this._act('Join', () => this.join(FL.id)) : L && !L.members.find((m) => m.id === f.id) ? this._act('Invite', () => O.invite(f.id), 'soft') : null); }),
          fo2.length ? null : h('div', { class: 'muted' }, 'Nobody online right now')),
        h('div', { class: 'sx-box' }, h('div', { class: 'sx-box-h' }, `Standings · ${O.region().name}`, h('button', { class: 'hs-more sm', onClick: () => this.nav({ page: 'leaderboard' }) }, 'All', icon('chevRight', 14))),
          ...top.map(lrow), mine && mine.pos > 5 ? h('div', { class: 'hl-gap' }) : null, mine && mine.pos > 5 ? lrow(mine) : null));
    };
    this._rail();
    return { hero, body: h('div', { class: 'cx-two' }, h('div', { class: 'hs-col' }, jump, activity), rail) };
  }
  _post(p) {
    const O = this.O, who = p.who;
    let body;
    if (p.type === 'host') {
      const L = O.byId(p.lobbyId);
      body = L ? h('div', null, h('p', null, `Hosting `, h('b', null, L.name), ` — ${L.members.length < L.max ? 'come join!' : 'full, next one soon'}`), this._lobbyStrip(L)) : h('p', { class: 'muted' }, 'This lobby has closed.');
    } else if (p.type === 'record') body = h('div', null, h('p', null, p.text), h('div', { class: 'sx-rec' }, icon('timer', 24), h('b', null, p.lap), h('span', null, 'personal best')));
    else if (p.type === 'rank') body = h('div', { class: 'sx-rank' }, this._emblem(p.tier, 170, { time: 3 + p.tier }), h('div', null, h('p', null, 'Reached a new rank'), h('b', null, RANKS[p.tier].name), h('span', null, `${RANKS[p.tier].xp.toLocaleString()} XP`)));
    else body = h('p', { class: 'sx-text' }, p.text);
    const likeB = h('button', { class: `sx-act ${p.liked ? 'on' : ''}`, onClick: () => O.like(p) }, icon(p.liked ? 'heartFill' : 'heart', 22), String(p.likes));
    return h('article', { class: 'sx-card sx-post' },
      h('div', { class: 'sx-post-h' }, avatar(who.name, 48, who.me ? 'var(--accent)' : null), h('div', null, h('b', null, who.name), h('span', null, `${who.car || ''} · ${timeAgo(p.ts)} ago`)), p.type === 'host' ? h('em', { class: 'sx-tag' }, 'Hosting') : p.type === 'rank' ? h('em', { class: 'sx-tag gold' }, 'Rank up') : null),
      body,
      h('div', { class: 'sx-acts' }, likeB, h('button', { class: 'sx-act' }, icon('comment', 22), String(p.comments)), h('button', { class: 'sx-act', onClick: () => { navigator.clipboard?.writeText(`https://${SITE}/p/${p.id}`).catch(() => {}); OS.ui.toast('Link copied'); } }, icon('share', 22), 'Share')));
  }
  _lobbyStrip(L) {
    return h('div', { class: 'sx-strip', style: { background: art(L.level) } },
      h('div', null, h('b', null, L.level), h('span', null, `${L.modeName} · ${L.members.length}/${L.max} · ${PRIV[L.privacy][1]}`)), this._lobbyAction(L));
  }
  /** Small accent pill (the table's "Play" button). */
  _act(label, onClick, variant = '', disabled = false, ic = null) { return h('button', { class: `cx-act ${variant}`, disabled, onClick: (e) => { e.stopPropagation(); onClick?.(); } }, ic ? icon(ic, 14) : null, label); }
  _lobbyAction(L) {
    const O = this.O;
    if (O.lobby === L) return h('div', { class: 'cx-act2' }, this._act('Open', () => this.nav({ page: 'lobby', id: L.id }), 'soft'), this._act('Leave', () => this.leave(), 'leave'));
    if (L.members.length >= L.max) return this._act('Full', null, 'off', true);
    if (L.state === 'in-progress' && !L.jip) return this._act('In race', null, 'off', true);
    return this._act(L.state === 'in-progress' ? 'Join race' : 'Join', () => this.join(L.id), '', false, L.privacy === 'private' && L.password ? 'lock' : null);
  }
  async leave() { const L = this.O.lobby; if (!L) return; if (!(await OS.ui.confirm(`Leave ${L.name}?`, L.mine ? `You're the host — the ${this.O.terms.one.toLowerCase()} closes when you leave.` : 'You can join again if there is space.', 'Leave'))) return; this.O.leave(); if (this.cur?.page === 'lobby') this.nav({ page: 'lobbies' }, true); else this.render(); }

  // ---- lobby browser (tables grouped by mode) ----------------------------------------------------------
  /** Lobby section: the full-screen lobby + chat page, hosted in the browser view. */
  pg_lobbies(r) {
    const S = OS.settings, me = this.O.me();
    const q = new URLSearchParams({ host: 'connect', name: me.name || S.get('driverName') || 'Driver', accent: S.get('accent') || '#3e91ff', car: OS.services.vehicle?.config?.short || 'GT-X' });
    if (r.q || this.filters.q) q.set('q', r.q || this.filters.q);
    if (r.create) q.set('create', '1');
    const f = h('iframe', { class: 'cx-frame', src: `lobby/index.html?${q}`, title: 'Lobby', allow: 'microphone; autoplay' });
    this._frame = f;
    return h('div', { class: 'cx-lobbyframe' }, f);
  }
  _onFrameMsg(e) {
    if (!this._frame || e.source !== this._frame.contentWindow || e.data?.src !== 'frontier-lobby') return;
    const d = e.data;
    if (d.type === 'nav' && d.page) this.nav({ page: d.page });
    if (d.type === 'session') {
      OS.bus.emit('online:session', { backend: this.O.backend, lobby: d.lobby, level: d.track, mode: d.mode, sessionId: 'cn-' + Date.now().toString(36), server: d.region, players: d.players });
      OS.notifications?.post?.({ app: 'online', icon: 'online', title: 'Session live', text: `${d.lobby} · ${d.track}`, silent: true });
    }
  }
  _frameAccent() {
    try { const a = OS.settings.get('accent'), st = this._frame.contentDocument.documentElement.style; st.setProperty('--blue', a); st.setProperty('--blue-soft', `color-mix(in srgb, ${a} 72%, #fff)`); st.setProperty('--blue-deep', `color-mix(in srgb, ${a} 85%, #000)`); } catch {}
  }
  /** Previous built-in lobby table (kept for reference, not routed). */
  pg_lobbiesOld() {
    const O = this.O, F = this.filters;
    const body = h('div', { class: 'cx-groups' });
    this._list = () => {
      const res = O.search(F);
      const groups = MODES.filter((m) => F.mode === 'all' || m.id === F.mode).map((m) => [m, res.filter((L) => L.mode === m.id && (F.privacy === 'all' || !F.privacy || L.privacy === F.privacy))]).filter(([, ls]) => ls.length);
      clear(body).append(...groups.map(([m, ls]) => this._table(m, ls)),
        groups.length ? null : h('div', { class: 'sx-empty' }, icon('search', 40), h('b', null, `No ${O.terms.many.toLowerCase()} match`), h('span', null, 'Clear the filters or create your own.'), this._act(O.terms.create, () => this.nav({ page: 'create' }), '', false, 'plus')));
      body.classList.toggle('one', groups.length === 1);
    };
    this._list();
    const code = h('input', { class: 'cx-code-in', placeholder: 'CODE', maxlength: 6, onKeydown: (e) => { if (e.key === 'Enter') this._joinCode(code.value); } });
    return {
      title: 'Lobby',
      desc: `${O.terms.many} on ${O.info.name} · ${O.region().name}. Pick a ${O.terms.one.toLowerCase()} and join, enter a 6-letter code from a friend, or create your own. Public ${O.terms.many.toLowerCase()} are open to everyone; friends-only and private ones need an invite or a password.`,
      actions: [h('label', { class: 'cx-code' }, code, h('button', { onClick: () => this._joinCode(code.value) }, 'Join code')), this._hb(O.terms.create, () => this.nav({ page: 'create' }), 'plus')],
      bar: [this._find(`Find a ${O.terms.one.toLowerCase()}, host or track…`, F.q, (v) => { F.q = v; this.url.value = this._urlFor(this.cur); this._list(); }), h('span', { class: 'cx-grow' }),
        this._sel(F.mode, [['all', 'All modes'], ...MODES.map((m) => [m.id, m.name])], (v) => { F.mode = v; this._list(); }),
        this._sel(F.level, [['all', 'All tracks'], ...LEVELS.map((l) => [l, l])], (v) => { F.level = v; this._list(); }),
        this._sel(F.privacy || 'all', [['all', 'Any access'], ['public', 'Public'], ['friends', 'Friends only'], ['private', 'Private']], (v) => { F.privacy = v; this._list(); }),
        this._sel(F.space ? 'space' : F.friends ? 'friends' : 'any', [['any', 'Any status'], ['space', 'Has space'], ['friends', 'Friends inside']], (v) => { F.space = v === 'space'; F.friends = v === 'friends'; this._list(); })],
      body,
    };
  }
  _table(m, ls) {
    const O = this.O, more = this._more?.[m.id];
    const rows = more ? ls : ls.slice(0, 6);
    return h('section', { class: 'cx-tbl' },
      h('div', { class: 'cx-tbl-h' }, h('h3', null, m.name), h('span', null, `${ls.length} ${ls.length === 1 ? O.terms.one.toLowerCase() : O.terms.many.toLowerCase()} · ${m.desc}`)),
      h('div', { class: 'cx-row cx-head' }, h('span', null, '#'), h('span', null, O.terms.one), h('span', null, 'Track'), h('span', null, 'Spots'), h('span', null, 'Access'), h('span', null, 'Status'), h('span', null, 'Ping'), h('span')),
      ...rows.map((L, i) => {
        const fr = L.members.filter((x) => O.isFriend(x.id));
        return h('div', { class: `cx-row ${O.lobby === L ? 'mine' : ''}`, onClick: () => this.nav({ page: 'lobby', id: L.id }) },
          h('span', { class: 'cx-n' }, String(i + 1)),
          h('span', { class: 'cx-name' }, avatar(L.members[0].name, 30, O.lobby === L ? 'var(--accent)' : null), h('span', null, h('b', null, L.name), h('small', null, fr.length ? `${L.members[0].name} · ${fr.length} friend${fr.length > 1 ? 's' : ''}` : L.members[0].name))),
          h('span', null, L.level),
          h('span', { class: 'cx-num' }, `${L.members.length}/${L.max}`),
          h('span', { class: `cx-acc ${L.privacy}` }, icon(PRIV[L.privacy][0], 14), PRIV[L.privacy][1]),
          h('span', { class: `cx-st ${L.state}` }, L.state === 'open' ? (L.members.length >= L.max ? 'Full' : 'Open') : L.state === 'in-progress' ? 'In race' : L.state === 'starting' ? 'Starting' : 'Live'),
          h('span', { class: 'cx-num' }, `${L.ping}`),
          h('span', { class: 'cx-end' }, this._lobbyAction(L)));
      }),
      ls.length > 6 ? h('button', { class: 'cx-more', onClick: () => { this._more = { ...(this._more || {}), [m.id]: !more }; this._list(); } }, more ? 'Show fewer' : `Show all ${ls.length}`) : null);
  }
  async _joinCode(c) { const res = this.O.joinCode(c || ''); if (res.error) OS.ui.toast(res.error); else this.nav({ page: 'lobby', id: res.lobby.id }); }
  async join(id) {
    const L = this.O.byId(id); if (!L) return;
    return this.nav({ page: 'lobbies' });            // joining happens inside the Lobby page
    if (this.O.lobby && this.O.lobby !== L && !(await OS.ui.confirm(`Leave ${this.O.lobby.name}?`, `You'll leave your current ${this.O.terms.one.toLowerCase()} to join ${L.name}.`, 'Leave & join'))) return;
    let res = this.O.join(id);
    if (res.needPassword) { const pw = await OS.ui.prompt('Password', '', `${L.name} is private`); if (pw == null) return; res = this.O.join(id, pw); }
    if (res.error) { OS.ui.toast(res.error); return; }
    this.nav({ page: 'lobby', id });
  }

  // ---- leaderboard -------------------------------------------------------------------------------------
  pg_leaderboard() {
    const O = this.O, F = this.lb || (this.lb = { q: '', scope: 'global', season: '2026', mode: 'all', tab: 'list', sort: 'xp' });
    const body = h('div', { class: 'cx-lb' }), tabs = h('div', { class: 'cx-tabs' });
    const COLS = [['races', 'Races'], ['wins', 'Wins'], ['podiums', 'Pod'], ['poles', 'Poles'], ['fastest', 'FL'], ['best', 'Best lap'], ['winRate', 'Win %'], ['sr', 'SR'], ['xp', 'XP']];
    const fmt = (k, v) => k === 'best' ? `${Math.floor(v / 60)}:${(v % 60).toFixed(3).padStart(6, '0')}` : k === 'winRate' ? `${(v * 100).toFixed(1)}` : k === 'xp' ? (v >= 10000 ? `${(v / 1000).toFixed(1)}k` : v.toLocaleString()) : String(v);
    const draw = () => {
      clear(tabs).append(...[['list', 'List'], ['friends', 'Friends'], ['near', 'Around me']].map(([v, l]) => h('button', { class: F.tab === v ? 'on' : '', onClick: () => { F.tab = v; draw(); } }, l)));
      let rows = O.leaderboard({ scope: F.tab === 'friends' ? 'friends' : F.scope, season: F.season, mode: F.mode });
      rows.sort((a, b) => (F.sort === 'best' ? a.best - b.best : b[F.sort] - a[F.sort])); rows.forEach((r, i) => { r.pos = i + 1; });
      if (F.tab === 'near') { const i = rows.findIndex((r) => r.me); rows = rows.slice(Math.max(0, i - 5), i + 6); }
      if (F.q) rows = rows.filter((r) => r.name.toLowerCase().includes(F.q.toLowerCase()));
      clear(body).append(
        h('div', { class: 'cx-lrow cx-head' }, h('span', null, '#'), h('span', null, 'Driver'), h('span', null, 'Rank'), ...COLS.map(([k, l]) => h('button', { class: F.sort === k ? 'on' : '', onClick: () => { F.sort = k; draw(); } }, l, F.sort === k ? icon('chevDown', 12) : null))),
        ...rows.map((r) => h('div', { class: `cx-lrow ${r.me ? 'me' : ''} ${r.pos <= 3 ? 'top' + r.pos : ''}` },
          h('span', { class: 'cx-n' }, String(r.pos)),
          h('span', { class: 'cx-name' }, avatar(r.name, 30, r.me ? 'var(--accent)' : null), h('span', null, h('b', null, r.me ? `${r.name} (you)` : r.name), h('small', null, `${r.car} · ${r.country}`))),
          h('span', { class: 'cx-rk' }, RANKS[r.tier].name),
          ...COLS.map(([k]) => h('span', { class: 'cx-chip' }, fmt(k, r[k]))))),
        rows.length ? null : h('div', { class: 'sx-empty small' }, h('span', null, 'No drivers match')));
    };
    draw();
    return {
      title: 'Leaderboard',
      desc: `Season standings on ${O.info.name}. Tap a column to sort; switch between global, ${O.region().name} and friends, or jump to the drivers around you.`,
      bar: [this._find('Find a driver…', F.q, (v) => { F.q = v; draw(); }), h('span', { class: 'cx-grow' }),
        this._sel(F.scope, [['global', 'Global'], ['region', O.region().name], ['friends', 'Friends']], (v) => { F.scope = v; draw(); }),
        this._sel(F.season, [['2026', '2026 Season'], ['2025', '2025 Season'], ['all', 'All time']], (v) => { F.season = v; draw(); }),
        this._sel(F.mode, [['all', 'All modes'], ...MODES.map((m) => [m.id, m.name])], (v) => { F.mode = v; draw(); })],
      body: h('div', { class: 'cx-lbw' }, tabs, body),
    };
  }

  // ---- create ------------------------------------------------------------------------------------------
  pg_create() {
    const O = this.O, D = this.draft, b = O.info;
    if (!D.name) D.name = `${O.me().name}'s ${O.terms.one.toLowerCase()}`;
    const api = h('pre', { class: 'sx-api' });
    const maxV = h('b'), maxR = h('input', { type: 'range', min: '2', max: '16', value: String(D.max), class: 'sx-range', onInput: (e) => { D.max = +e.target.value; upd(); } });
    const pw = h('label', { class: 'sx-f' }, h('span', null, 'Password'), h('input', { class: 'sx-in', type: 'password', value: D.password, placeholder: 'Optional', onInput: (e) => { D.password = e.target.value; } }));
    const upd = () => {
      const m = MODES.find((x) => x.id === D.mode);
      D.max = Math.min(D.max, m.max);
      const perm = { public: 'EOS_LPL_PUBLICADVERTISED', friends: 'EOS_LPL_JOINVIAPRESENCE', private: 'EOS_LPL_INVITEONLY' }[D.privacy];
      api.textContent = b.id === 'eos' ? `EOS_Lobby_CreateLobbyOptions {\n  MaxLobbyMembers   = ${D.max},\n  PermissionLevel   = ${perm},\n  BucketId          = "${D.mode}:${D.level}",\n  bPresenceEnabled  = ${D.privacy !== 'private'},\n  bAllowInvites     = true,\n  bEnableRTCRoom    = ${D.voice},\n  bEnableJoinById   = true,\n  bCrossplayOptOut  = ${!D.crossplay}\n}\nEOS_LobbyModification_AddAttribute("NAME", "${D.name}")\nEOS_Lobby_CreateLobby(...)`
        : b.id === 'photon' ? `var options = new RoomOptions {\n  MaxPlayers = ${D.max},\n  IsVisible  = ${D.privacy === 'public'},\n  IsOpen     = true,\n  CustomRoomProperties = { {"mode","${D.mode}"}, {"level","${D.level}"}, {"ranked",${D.ranked}} },\n  CustomRoomPropertiesForLobby = { "mode", "level" },\n  PublishUserId = true\n};\nclient.OpCreateRoom(new EnterRoomParams {\n  RoomName = "${D.name}", RoomOptions = options\n});`
          : b.id === 'gamelift' ? `gamelift.CreateGameSession({\n  FleetId: "fleet-frontier-${O.region().id}",\n  MaximumPlayerSessionCount: ${D.max},\n  Name: "${D.name}",\n  GameProperties: [\n    { Key: "mode",  Value: "${D.mode}" },\n    { Key: "level", Value: "${D.level}" },\n    { Key: "ranked", Value: "${D.ranked}" }\n  ],\n  PlayerSessionCreationPolicy: "${D.privacy === 'public' ? 'ACCEPT_ALL' : 'DENY_ALL'}"\n})\n→ CreatePlayerSession(GameSessionId, PlayerId)`
            : `POST https://${b.host}/lobbies\n${JSON.stringify({ name: D.name, mode: D.mode, level: D.level, max: D.max, privacy: D.privacy, ranked: D.ranked, crossplay: D.crossplay, voice: D.voice, joinInProgress: D.jip }, null, 2)}`;
      maxV.textContent = String(D.max); maxR.max = String(m.max); maxR.value = String(D.max);
      pw.style.display = D.privacy === 'private' ? '' : 'none';
    };
    const name = h('input', { class: 'sx-in', value: D.name, maxlength: 32, onInput: (e) => { D.name = e.target.value; upd(); } });
    const opt = (k, t, d) => h('div', { class: 'sx-opt' }, h('div', null, h('b', null, t), h('span', null, d)), toggle(D[k], (v) => { D[k] = v; upd(); }));
    const levels = h('div', { class: 'sx-levels' }, ...LEVELS.map((l) => h('button', { class: `sx-lv ${D.level === l ? 'on' : ''}`, style: { background: art(l) }, onClick: (e) => { D.level = l; levels.querySelectorAll('.sx-lv').forEach((x) => x.classList.toggle('on', x === e.currentTarget)); upd(); } }, h('b', null, l), l === 'Inverted Reef' ? h('em', null, 'New') : null)));
    upd();
    const create = () => { if (!D.name.trim()) { OS.ui.toast('Give it a name'); return; } const L = O.create(D); this.nav({ page: 'lobby', id: L.id }, true); };
    return {
      title: O.terms.create, small: true,
      desc: `Host on ${b.name} · ${O.region().name}. Public ${O.terms.many.toLowerCase()} are listed in the Lobby; friends-only ones show to your friends; private ones need the code or the password.`,
      actions: [this._hb(O.terms.create, create, 'plus')],
      body: h('div', { class: 'sx-create' },
        h('div', { class: 'sx-card sx-form' },
          h('label', { class: 'sx-f' }, h('span', null, 'Name'), name),
          h('div', { class: 'sx-f' }, h('span', null, 'Mode'), segmented(MODES.map((m) => ({ value: m.id, label: m.name })), D.mode, (v) => { D.mode = v; D.ranked = v === 'ranked'; D.max = MODES.find((x) => x.id === v).max; upd(); })),
          h('div', { class: 'sx-f' }, h('span', null, 'Track'), levels),
          h('div', { class: 'sx-f' }, h('span', null, 'Players'), h('div', { class: 'sx-rangew' }, maxR, maxV)),
          h('div', { class: 'sx-f' }, h('span', null, 'Who can join'), segmented(Object.entries(PRIV).map(([v, [ic, l]]) => ({ value: v, label: l, icon: ic })), D.privacy, (v) => { D.privacy = v; upd(); })),
          pw,
          opt('ranked', 'Ranked', 'Results change rating and XP'), opt('crossplay', 'Crossplay', 'Players on every platform'), opt('voice', 'Voice chat', 'Lobby voice room'), opt('jip', 'Join in progress', 'Players can join after the start'),
          h('div', { class: 'sx-form-a' }, button('Cancel', { variant: 'text', onClick: () => this.back() }), button(O.terms.create, { icon: 'plus', onClick: create }))),
        h('div', { class: 'sx-card sx-apibox' }, h('div', { class: 'sx-box-h' }, icon('code', 18), `${b.short} call`), api, h('p', { class: 'muted' }, 'This is the call a native build makes; the demo backend simulates it.'))),
    };
  }

  // ---- lobby room --------------------------------------------------------------------------------------
  pg_lobby(r) {
    const O = this.O, L = O.byId(r.id);
    if (!L) return { title: 'Closed', small: true, body: h('div', { class: 'sx-empty' }, icon('flag', 40), h('b', null, `This ${O.terms.one.toLowerCase()} has closed`), this._act(`Find ${O.terms.many.toLowerCase()}`, () => this.nav({ page: 'lobbies' }, true))) };
    const inIt = O.lobby === L;
    const facts = h('div', { class: 'cx-facts' },
      h('span', { class: `cx-st ${L.state}`, dataset: { lstate: 1 } }, { open: 'Open', 'in-progress': 'In race', starting: 'Starting', live: 'Live' }[L.state]),
      h('span', null, icon(PRIV[L.privacy][0], 16), PRIV[L.privacy][1]), h('span', null, icon('flag', 16), L.level), h('span', null, icon('controller', 16), L.modeName),
      L.ranked ? h('span', null, icon('trophy', 16), 'Ranked') : h('span', null, 'Unranked'), L.crossplay ? h('span', null, 'Crossplay') : null, L.voice ? h('span', null, icon('mic', 16), 'Voice') : null, L.jip ? h('span', null, 'Join in progress') : null);
    const codeB = h('button', { class: 'cx-hb soft', onClick: () => { navigator.clipboard?.writeText(`https://${SITE}/lobby/${L.code}`).catch(() => {}); OS.ui.toast('Invite link copied'); } }, h('span', { class: 'cx-codev' }, L.code), icon('copy', 16));
    const ref = h('div', { class: 'lb-ref' }, h('span', null, `${O.info.short} ${O.info.id === 'eos' ? 'LobbyId' : O.info.id === 'photon' ? 'Room name' : O.info.id === 'gamelift' ? 'GameSessionId' : 'Lobby id'}`), h('code', null, L.ref));
    const P = { title: L.name, small: true, desc: h('span', null, `Hosted by ${L.members[0].name} · ${L.members.length} of ${L.max} drivers · ${L.ping} ms`, facts) };
    if (!inIt) {
      const full = L.members.length >= L.max, blocked = full || (L.state === 'in-progress' && !L.jip);
      P.actions = [codeB, this._hb(full ? 'Full' : L.state === 'in-progress' ? (L.jip ? 'Join race in progress' : 'Race in progress') : `Join ${O.terms.one.toLowerCase()}`, blocked ? null : () => this.join(L.id), blocked ? null : 'play', blocked ? 'off' : '')];
      P.body = h('div', { class: 'sx-col wide' }, h('div', { class: 'sx-card' }, h('div', { class: 'sx-box-h' }, `Drivers · ${L.members.length}/${L.max}`), h('div', { class: 'lb-slots' }, ...L.members.map((m) => this._slot(L, m, false)))), ref);
      return P;
    }
    const slotsH = h('div', { class: 'sx-box-h' }), slots = h('div', { class: 'lb-slots' }), state = h('div', { class: 'lb-state' }), log = h('div', { class: 'lb-log' }), inv = h('div', { class: 'lb-inv' });
    const chatIn = h('input', { class: 'lb-chat-in', placeholder: 'Message the lobby', maxlength: 200, onKeydown: (e) => { if (e.key === 'Enter') { O.chat(chatIn.value); chatIn.value = ''; } } });
    this._lobbyParts = () => {
      if (O.lobby !== L) { this.render(); return; }
      const me = L.members.find((m) => m.me), host = O.amHost, ready = L.members.filter((m) => m.ready).length;
      slotsH.textContent = `Drivers · ${L.members.length}/${L.max}`;
      const chip = this.root.querySelector('[data-lstate]'); if (chip) { chip.className = `cx-st ${L.state}`; chip.textContent = { open: 'Open', 'in-progress': 'In race', starting: `Starting · ${L.countdown}`, live: 'Live' }[L.state]; }
      clear(slots).append(...L.members.map((m) => this._slot(L, m, host)), ...Array.from({ length: Math.max(0, L.max - L.members.length) }, () => h('div', { class: 'lb-slot empty' }, h('span', { class: 'lb-plus' }, icon('plus', 22)), h('span', null, 'Open slot'))));
      if (L.state === 'starting') clear(state).append(h('div', { class: 'lb-count' }, h('b', null, String(L.countdown)), h('span', null, `Starting ${L.level}…`)));
      else if (L.state === 'live') {
        const S = L.session || {};
        clear(state).append(h('div', { class: 'lb-live' }, h('div', { class: 'lb-live-h' }, h('i', { class: 'ob-dot live' }), h('b', null, 'Session live'), h('span', null, timeAgo(S.startedAt || Date.now()))),
          h('div', { class: 'lb-kv' }, h('span', null, 'Session'), h('code', null, S.id || '')), h('div', { class: 'lb-kv' }, h('span', null, 'Server'), h('code', null, `${S.server?.ip}:${S.server?.port} · ${S.server?.region}`)),
          h('div', { class: 'lb-kv' }, h('span', null, 'Track'), h('code', null, L.level)),
          h('p', { class: 'muted' }, 'The race runs in the game. This hand-off is sent as OS.bus “online:session”.'),
          button('Back to lobby', { variant: 'tonal', icon: 'back', onClick: () => O.endSession() })));
      } else {
        const allReady = L.members.length > 1 && ready === L.members.length;
        clear(state).append(h('div', { class: 'lb-ready' }, h('div', { class: 'lb-ready-n' }, h('b', null, `${ready}/${L.members.length}`), h('span', null, 'ready')),
          button(me?.ready ? 'Not ready' : 'Ready', { cls: `lb-rb ${me?.ready ? 'on' : ''}`, icon: me?.ready ? 'close' : 'check', onClick: () => O.setReady(!me?.ready) }),
          host ? button('Start race', { icon: 'play', cls: 'lb-start', disabled: !me?.ready, onClick: async () => { if (!allReady && !(await OS.ui.confirm('Start now?', `${L.members.length - ready} driver(s) aren't ready yet.`, 'Start'))) return; O.start(); } })
            : h('span', { class: 'muted lb-wait' }, `Waiting for ${L.members[0].name} to start`)));
      }
      const atBottom = log.scrollTop + log.clientHeight >= log.scrollHeight - 30;
      clear(log).append(...L.chat.slice(-60).map((c) => c.sys ? h('div', { class: 'lb-sys' }, c.text) : h('div', { class: `lb-msg ${c.who.me ? 'me' : ''}` }, avatar(c.who.name, 30, c.who.me ? 'var(--accent)' : null), h('div', null, h('b', null, c.who.name), h('span', null, c.text)))));
      if (atBottom) log.scrollTop = log.scrollHeight;
      const fr = O.friends.filter((f) => f.friend && !L.members.find((m) => m.id === f.id));
      clear(inv).append(...fr.slice(0, 8).map((f) => h('div', { class: 'sx-fr' }, h('span', { class: 'sx-av' }, avatar(f.name, 34), h('i', { class: f.status })), h('div', null, h('b', null, f.name), h('span', null, f.status === 'offline' ? 'Offline' : f.lobbyId ? 'In a lobby' : 'Online')), this._act('Invite', () => O.invite(f.id), 'soft', L.members.length >= L.max))));
    };
    this._lobbyParts();
    requestAnimationFrame(() => { log.scrollTop = log.scrollHeight; });
    P.actions = [codeB, this._hb(`Leave ${O.terms.one.toLowerCase()}`, () => this.leave(), 'logout', 'leave')];
    P.body = h('div', { class: 'lb-grid' },
      h('div', { class: 'lb-main' }, h('div', { class: 'sx-card' }, state), h('div', { class: 'sx-card' }, slotsH, slots), ref),
      h('div', { class: 'lb-side' }, h('div', { class: 'sx-card lb-chat' }, h('div', { class: 'sx-box-h' }, icon('comment', 18), 'Lobby chat'), log, h('div', { class: 'lb-chat-f' }, chatIn, h('button', { class: 'lb-send', onClick: () => { O.chat(chatIn.value); chatIn.value = ''; } }, icon('send', 20)))),
        h('div', { class: 'sx-card' }, h('div', { class: 'sx-box-h' }, icon('users', 18), 'Invite friends'), inv)));
    return P;
  }
  _slot(L, m, host) {
    const t = m.me ? (this.A.stats().rank.tier) : tierOf(m);
    return h('div', { class: `lb-slot ${m.ready ? 'ready' : ''} ${m.me ? 'me' : ''}` },
      h('span', { class: 'sx-av' }, avatar(m.name, 44, m.me ? 'var(--accent)' : null), m.host ? h('i', { class: 'host', title: 'Host' }, icon('starFill', 12)) : null),
      h('div', { class: 'lb-slot-t' }, h('b', null, m.name), h('span', null, `${RANKS[t].name} · ${m.car || ''}`)),
      h('span', { class: 'lb-ping' }, `${m.ping ?? 30} ms`),
      h('span', { class: `lb-rdy ${m.ready ? 'on' : ''}` }, m.ready ? icon('check', 16) : null, m.ready ? 'Ready' : 'Not ready'),
      host && !m.me ? h('button', { class: 'lb-kick', title: 'Remove', onClick: () => this.O.kick(m.id) }, icon('close', 16)) : null);
  }
  _onLobby() {
    const nb = this.root.querySelector('[data-nav="mine"]'); if (nb && this.O.lobby) nb.textContent = `${this.O.lobby.members.length}/${this.O.lobby.max}`;
    if ((!!this.O.lobby) !== (!!nb) && this.cur && !['start', 'login', 'lobby', 'create'].includes(this.cur.page)) { this.render(); return; }
    if (this.cur?.page === 'lobby' && this._lobbyParts) this._lobbyParts();
    else if (this.cur?.page === 'lobby') this.render();
    else if (this.cur?.page === 'lobbies') this._list?.();
    this._rail?.();
  }

  // ---- friends -----------------------------------------------------------------------------------------
  pg_friends() {
    const O = this.O, fr = O.friends.filter((f) => f.friend), others = O.friends.filter((f) => !f.friend);
    const row = (f) => { const FL = f.lobbyId && O.byId(f.lobbyId); return h('div', { class: 'cx-row cx-frow' },
      h('span', { class: 'cx-name' }, h('span', { class: 'sx-av' }, avatar(f.name, 40), h('i', { class: f.status })), h('span', null, h('b', null, f.name), h('small', null, `${f.car} · ${f.country}`))),
      h('span', null, RANKS[tierOf(f)].name),
      h('span', { class: `cx-st ${f.status === 'offline' ? 'off' : 'open'}` }, f.status === 'offline' ? 'Offline' : FL ? 'In lobby' : 'Online'),
      h('span', { class: 'cx-sub' }, FL ? `${FL.name} · ${FL.members.length}/${FL.max} · ${PRIV[FL.privacy][1]}` : '—'),
      h('span', { class: 'cx-end' }, FL && FL !== O.lobby ? this._act('Join', () => this.join(FL.id)) : null, O.lobby && f.status !== 'offline' && !O.lobby.members.find((m) => m.id === f.id) ? this._act('Invite', () => O.invite(f.id), 'soft') : null,
        this._act(f.friend ? 'Remove' : 'Add friend', () => O.toggleFriend(f.id), f.friend ? 'off2' : 'soft'))); };
    const sorted = [...fr].sort((a, b) => (a.status === 'offline') - (b.status === 'offline'));
    const head = () => h('div', { class: 'cx-row cx-head cx-frow' }, h('span', null, 'Driver'), h('span', null, 'Rank'), h('span', null, 'Status'), h('span', null, 'Playing'), h('span'));
    return { title: 'Friends', small: true, desc: `${fr.filter((f) => f.status !== 'offline').length} online · ${fr.length} friends. Join the lobby a friend is in, or invite them to yours.`,
      body: h('div', { class: 'cx-groups one' }, h('section', { class: 'cx-tbl' }, h('div', { class: 'cx-tbl-h' }, h('h3', null, 'Friends')), head(), ...sorted.map(row)),
        h('section', { class: 'cx-tbl' }, h('div', { class: 'cx-tbl-h' }, h('h3', null, 'Drivers you raced with')), head(), ...others.map(row))) };
  }

  // ---- online profile ----------------------------------------------------------------------------------
  pg_profile() {
    const O = this.O, A = this.A, s = A.session, st = A.stats({ scope: 'online' }), R = st.rank, me = O.me();
    const em = h('canvas', { class: 'pf-emblem' }), xp = h('canvas', { class: 'pf-xp' });
    requestAnimationFrame(() => { if (!em.isConnected) return; this.gfx.push(new RankEmblem(em, { tier: R.tier, progress: R.progress })); this.gfx.push(new XpMeter(xp, { tier: R.tier, progress: R.progress, interactive: false })); });
    const kv = (label, v) => h('div', { class: 'pf-kv' }, h('b', null, v), h('span', null, label));
    const mine = O.myPosts;
    return { title: me.name, small: true, desc: `${s?.epicId ? 'Epic Games' : s?.linked?.[0] || O.info.name} · ${me.country} · on ${O.info.name}. ${R.name}, SR ${st.rating}.`,
      actions: [this._hb('Account settings', () => OS.launch('settings', { page: 'profile' }), 'settings')],
      body: h('div', { class: 'sx-col' },
        h('div', { class: 'sx-card pf-rank' }, em, h('div', { class: 'pf-rank-t' }, h('span', { class: 'muted' }, 'Driver rank'), h('h2', null, R.name), h('p', null, R.next ? `${R.toNext.toLocaleString()} XP to ${R.next.name}` : 'Top rank reached'),
          h('div', { class: 'pf-xpw' }, xp, h('div', null, h('b', null, `${st.xp.toLocaleString()} XP`), h('span', null, `${Math.round(R.progress * 100)}% through ${R.name}`))))),
        h('div', { class: 'sx-card pf-kvs' }, kv('Races', st.races.toLocaleString()), kv('Wins', st.wins.toLocaleString()), kv('Podiums', st.podiums.toLocaleString()), kv('Win rate', `${(st.winRate * 100).toFixed(1)}%`), kv('Friends', String(O.friends.filter((f) => f.friend).length)), kv('Posts', String(mine.length))),
        ...mine.map((p) => this._post(p)), mine.length ? null : h('div', { class: 'sx-empty small' }, h('span', null, 'Nothing posted yet. Share a lap from Home.'))) };
  }
}
