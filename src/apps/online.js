// Frontier Online — a browser-style social app for multiplayer. Pick a server backend (Epic Online Services,
// Photon Cloud, Amazon GameLift or a dedicated server), sign in on that provider's login page, then use the social
// site: a feed of friends' races, lobby / room / game-session search, create your own, join, ready up, chat, invite,
// and start. When a session goes live the service emits OS.bus 'online:session'; the game/level takes over there.
// C++ port: OnlineActivity — BrowserChrome(history, url) + LoginPage(backend) + SocialShell(Feed, LobbyBrowser,
// CreateLobby, LobbyRoom, Friends, Profile) over OnlineService.
import { OS } from '../os/system.js';
import { App, useCss } from '../os/app.js';
import { h, icon, clear, button, segmented, toggle, avatar, timeAgo } from '../os/ui.js';
import { BACKENDS, BK, LEVELS, regionsFor, tierOf } from '../services/online.js';
import { MODES } from '../services/match.js';
import { RANKS, CONNECT_PLATFORMS } from '../services/account.js';
import { RankEmblem } from '../gfx/rankEmblem.js';
import { XpMeter } from '../gfx/rankBadge.js';

const SITE = 'online.frontier.gg';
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
    this.hist = []; this.hi = -1; this.gfx = []; this.filters = { q: '', mode: 'all', level: 'all', space: false, friends: false, crossplay: false };
    this.draft = { name: '', mode: 'ranked', level: LEVELS[0], max: 12, privacy: 'public', password: '', ranked: true, crossplay: true, voice: true, jip: false };

    // browser chrome
    this.tabTitle = h('span', { class: 'ob-tab-t' }, 'Frontier Online'); this.tabFav = h('span', { class: 'ob-fav' });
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

    this.nav(this._routeFor(intent));
  }
  onIntent(it) { this.nav(this._routeFor(it)); }
  onBack() { if (this.hi > 0) { this.back(); return true; } return false; }
  onDestroy() { this._gfxClear(); }
  _routeFor(it) {
    if (it?.page) return it;
    if (!this.O.connected) return { page: 'start' };
    return this.O.lobby ? { page: 'lobby', id: this.O.lobby.id } : { page: 'home' };
  }

  // ---- browser history ---------------------------------------------------------------------------------
  nav(route, replace = false) {
    const need = !['start', 'login'].includes(route.page);
    if (need && !this.O.connected) route = { page: 'start' };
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
    if (/^frontier:\/\/online\/?$/i.test(t) || /^about:|^frontier:/i.test(t)) return this.nav({ page: 'start' });
    const bk = BACKENDS.find((b) => t.includes(new URL(b.url).host)); if (bk) return this.nav({ page: 'login', b: bk.id });
    if (m(/\/lobby\/([A-Z0-9]{6})/i)) { const L = this.O.lobbies.find((x) => x.code === m(/\/lobby\/([A-Z0-9]{6})/i)[1].toUpperCase()); return L ? this.nav({ page: 'lobby', id: L.id }) : this.nav({ page: 'notfound', what: t }); }
    if (m(/\/lobbies\/new/)) return this.nav({ page: 'create' });
    if (m(/\/lobbies/)) { const q = new URL(t.startsWith('http') ? t : 'https://' + t).searchParams.get('q') || ''; this.filters.q = q; return this.nav({ page: 'lobbies' }); }
    if (m(/\/friends/)) return this.nav({ page: 'friends' });
    if (m(/\/u\//)) return this.nav({ page: 'profile' });
    if (m(/\/home|online\.frontier\.gg\/?$/)) return this.nav({ page: 'home' });
    if (this.O.connected) { this.filters.q = t; return this.nav({ page: 'lobbies' }); }
    this.nav({ page: 'notfound', what: t });
  }
  _urlFor(r) {
    const b = BK[r.b] || this.O.info;
    switch (r.page) {
      case 'start': return 'frontier://online';
      case 'login': return BK[r.b].url;
      case 'home': return `https://${SITE}/home`;
      case 'lobbies': return `https://${SITE}/lobbies${this.filters.q ? '?q=' + encodeURIComponent(this.filters.q) : ''}`;
      case 'create': return `https://${SITE}/lobbies/new`;
      case 'lobby': { const L = this.O.byId(r.id); return `https://${SITE}/lobby/${L?.code || ''}`; }
      case 'friends': return `https://${SITE}/friends`;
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
    const titles = { start: 'New tab', login: r.b && `Sign in · ${BK[r.b].name}`, home: 'Home', lobbies: this.O.terms.many, create: this.O.terms.create, lobby: this.O.byId(r.id)?.name || this.O.terms.one, friends: 'Friends', profile: 'Profile', notfound: 'Not found' };
    this.tabTitle.textContent = `${titles[r.page] || 'Frontier Online'}${['start', 'login'].includes(r.page) ? '' : ' · Frontier Online'}`;
    clear(this.tabFav).append(r.page === 'login' ? logo(BK[r.b], 18) : h('span', { class: 'on-fo' }, 'F'));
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
    this._chrome(); this._gfxClear(); this._rail = null; this._list = null; this._lobbyParts = null;
    if (navigated) this._loading();
    const fn = this['pg_' + r.page] || this.pg_notfound;
    const el = fn.call(this, r);
    const page = ['start', 'login', 'notfound'].includes(r.page) ? el : this._shell(r, el);
    clear(this.view).append(page);
    if (navigated) this.view.scrollTop = 0;
  }

  // ---- start page (new tab): pick the server ------------------------------------------------------------
  pg_start() {
    const A = this.A, s = A.session, off = OS.settings.get('onlineServices') === false;
    return h('div', { class: 'on-start' },
      h('div', { class: 'on-start-h' }, h('span', { class: 'on-fo big' }, 'F'), h('div', null, h('h1', null, 'Frontier Online'), h('p', null, 'Choose a server to sign in to. Once you are in, find a lobby or start your own.'))),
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

  // ---- social shell ------------------------------------------------------------------------------------
  _shell(r, main) {
    const O = this.O, b = O.info, me = O.me();
    const item = (page, ic, label, badge, key) => h('button', { class: `sx-nav ${r.page === page ? 'on' : ''}`, onClick: () => this.nav(page === 'lobby' ? { page, id: O.lobby?.id } : { page }) }, icon(ic, 26), h('span', null, label), badge ? h('em', { dataset: key ? { nav: key } : {} }, badge) : null);
    const left = h('nav', { class: 'sx-left' },
      h('div', { class: 'sx-brand' }, h('span', { class: 'on-fo' }, 'F'), h('b', null, 'Frontier Online')),
      item('home', 'home', 'Home'), item('lobbies', 'search', O.terms.many, String(O.lobbies.filter((L) => L.state === 'open').length)),
      item('create', 'plus', O.terms.create), O.lobby ? item('lobby', 'flag', `Your ${O.terms.one.toLowerCase()}`, `${O.lobby.members.length}/${O.lobby.max}`, 'mine') : null,
      item('friends', 'users', 'Friends', String(O.friends.filter((f) => f.friend && f.status !== 'offline').length)), item('profile', 'person', 'Profile'),
      h('div', { class: 'sx-srv', style: { '--bk': b.color } }, h('div', { class: 'sx-srv-t' }, logo(b, 36), h('div', null, h('b', null, b.name), h('span', null, `${O.region().name}${O.region().auto ? ' · best' : ''}`))),
        h('div', { class: 'sx-srv-p' }, h('i', { class: 'ob-dot' }), h('b', { dataset: { ping: 1 } }, `${O.ping()} ms`), h('span', null, 'connected')),
        h('div', { class: 'sx-srv-a' }, button('Switch server', { small: true, variant: 'tonal', onClick: () => this.nav({ page: 'start' }) }), button('Sign out', { small: true, variant: 'text', onClick: () => { O.disconnect(); this.hist = []; this.hi = -1; this.nav({ page: 'start' }); } }))));
    const right = h('aside', { class: 'sx-right' });
    this._rail = () => {
      if (!right.isConnected && this._railBuilt) return; this._railBuilt = true;
      const L = O.lobby, fr = O.friends.filter((f) => f.friend && f.status !== 'offline');
      clear(right).append(
        L ? h('div', { class: 'sx-box sx-mine' }, h('div', { class: 'sx-box-h' }, `Your ${O.terms.one.toLowerCase()}`), h('div', { class: 'sx-mine-art', style: { background: art(L.level) } }, h('b', null, L.name), h('span', null, `${L.level} · ${L.modeName}`)),
          h('div', { class: 'sx-mine-f' }, h('span', null, `${L.members.length}/${L.max} · ${L.members.filter((m) => m.ready).length} ready`), L.state === 'live' ? h('em', { class: 'live' }, 'LIVE') : L.state === 'starting' ? h('em', null, `Starting ${L.countdown}`) : null, button('Open', { small: true, onClick: () => this.nav({ page: 'lobby', id: L.id }) }))) : null,
        h('div', { class: 'sx-box' }, h('div', { class: 'sx-box-h' }, `Friends online · ${fr.length}`),
          ...fr.slice(0, 7).map((f) => { const FL = f.lobbyId && O.byId(f.lobbyId); return h('div', { class: 'sx-fr' }, h('span', { class: 'sx-av' }, avatar(f.name, 38), h('i', { class: f.status })), h('div', null, h('b', null, f.name), h('span', null, FL ? `In ${FL.name}` : 'Online')),
            FL && FL !== O.lobby ? button('Join', { small: true, variant: 'tonal', onClick: () => this.join(FL.id) }) : L && !L.members.find((m) => m.id === f.id) ? button('Invite', { small: true, variant: 'tonal', onClick: () => O.invite(f.id) }) : null); }),
          fr.length ? null : h('div', { class: 'muted' }, 'Nobody online right now')),
        h('div', { class: 'sx-box' }, h('div', { class: 'sx-box-h' }, `Popular ${O.terms.many.toLowerCase()}`),
          ...O.search({ space: true }).filter((x) => x.state === 'open' && x !== L).sort((a, c) => c.members.length - a.members.length).slice(0, 3).map((x) => h('button', { class: 'sx-pop', onClick: () => this.nav({ page: 'lobby', id: x.id }) }, h('i', { style: { background: art(x.level) } }), h('div', null, h('b', null, x.name), h('span', null, `${x.modeName} · ${x.members.length}/${x.max}`)), icon('forward', 18)))));
    };
    this._railBuilt = false; this._rail();
    void me;
    return h('div', { class: `sx ${r.page === 'lobby' && O.lobby?.id === r.id ? 'no-rail' : ''}` }, left, h('main', { class: 'sx-main' }, main), r.page === 'lobby' && O.lobby?.id === r.id ? null : right);
  }
  _connMenu() {
    const O = this.O;
    OS.ui.menu?.(this.conn, [{ label: `${O.info.name} · ${O.region().name}`, icon: 'signal', onClick: () => {} }, '-', { label: 'Switch server', icon: 'swapH', onClick: () => this.nav({ page: 'start' }) }, { label: 'Sign out of server', icon: 'logout', onClick: () => { O.disconnect(); this.nav({ page: 'start' }); } }]);
  }

  // ---- home feed ---------------------------------------------------------------------------------------
  pg_home() {
    const O = this.O, me = O.me();
    const input = h('textarea', { class: 'sx-compose-in', rows: 2, placeholder: `What's happening on track, ${me.name}?`, maxlength: 280 });
    const compose = h('div', { class: 'sx-card sx-compose' }, avatar(me.name, 52, 'var(--accent)'), h('div', null, input,
      h('div', { class: 'sx-compose-f' }, h('span', { class: 'muted' }, 'Posting to friends'), button('Host a race', { small: true, variant: 'tonal', icon: 'flag', onClick: () => this.nav({ page: 'create' }) }), button('Post', { small: true, onClick: () => { if (!input.value.trim()) return; O.post(input.value); input.value = ''; } }))));
    const stories = h('div', { class: 'sx-stories' }, ...O.friends.filter((f) => f.friend).sort((a, c) => (a.status === 'offline') - (c.status === 'offline')).slice(0, 9).map((f) => {
      const FL = f.lobbyId && O.byId(f.lobbyId);
      return h('button', { class: `sx-story ${f.status}`, title: FL ? `${f.name} · ${FL.name}` : f.name, onClick: () => (FL ? this.nav({ page: 'lobby', id: FL.id }) : this.nav({ page: 'friends' })) }, h('span', { class: 'sx-ring' }, avatar(f.name, 64)), h('b', null, f.name.split(/[ _]/)[0]), h('small', null, FL ? 'in lobby' : f.status));
    }));
    return h('div', { class: 'sx-col' }, stories, compose, ...O.allPosts().map((p) => this._post(p)));
  }
  _post(p) {
    const O = this.O, who = p.who;
    let body;
    if (p.type === 'host') {
      const L = O.byId(p.lobbyId);
      body = L ? h('div', null, h('p', null, `Hosting `, h('b', null, L.name), ` — ${L.members.length < L.max ? 'come join!' : 'full, next one soon'}`), this._lobbyStrip(L)) : h('p', { class: 'muted' }, 'This lobby has closed.');
    } else if (p.type === 'record') body = h('div', null, h('p', null, p.text), h('div', { class: 'sx-rec' }, icon('timer', 24), h('b', null, p.lap), h('span', null, 'personal best')));
    else if (p.type === 'rank') body = h('div', { class: 'sx-rank' }, this._emblem(p.tier, 150, { time: 3 + p.tier }), h('div', null, h('p', null, 'Reached a new rank'), h('b', null, RANKS[p.tier].name), h('span', null, `${RANKS[p.tier].xp.toLocaleString()} XP`)));
    else body = h('p', { class: 'sx-text' }, p.text);
    const likeB = h('button', { class: `sx-act ${p.liked ? 'on' : ''}`, onClick: () => O.like(p) }, icon(p.liked ? 'heartFill' : 'heart', 22), String(p.likes));
    return h('article', { class: 'sx-card sx-post' },
      h('div', { class: 'sx-post-h' }, avatar(who.name, 48, who.me ? 'var(--accent)' : null), h('div', null, h('b', null, who.name), h('span', null, `${who.car || ''} · ${timeAgo(p.ts)} ago`)), p.type === 'host' ? h('em', { class: 'sx-tag' }, 'Hosting') : p.type === 'rank' ? h('em', { class: 'sx-tag gold' }, 'Rank up') : null),
      body,
      h('div', { class: 'sx-acts' }, likeB, h('button', { class: 'sx-act' }, icon('comment', 22), String(p.comments)), h('button', { class: 'sx-act', onClick: () => { navigator.clipboard?.writeText(`https://${SITE}/p/${p.id}`).catch(() => {}); OS.ui.toast('Link copied'); } }, icon('share', 22), 'Share')));
  }
  _lobbyStrip(L) {
    const O = this.O, mine = O.lobby === L;
    return h('div', { class: 'sx-strip', style: { background: art(L.level) } },
      h('div', null, h('b', null, L.level), h('span', null, `${L.modeName} · ${L.members.length}/${L.max} · ${PRIV[L.privacy][1]}`)),
      mine ? button('Open', { small: true, onClick: () => this.nav({ page: 'lobby', id: L.id }) }) : button('Join', { small: true, disabled: L.members.length >= L.max, onClick: () => this.join(L.id) }));
  }

  // ---- lobby browser -----------------------------------------------------------------------------------
  pg_lobbies() {
    const O = this.O, F = this.filters;
    const q = h('input', { class: 'sx-search-in', placeholder: `Search ${O.terms.many.toLowerCase()}, hosts, tracks or a 6-letter code`, value: F.q, onInput: (e) => { F.q = e.target.value; this.url.value = this._urlFor(this.cur); this._list(); } });
    const chip = (k, label) => h('button', { class: `sx-chip ${F[k] ? 'on' : ''}`, onClick: (e) => { F[k] = !F[k]; e.currentTarget.classList.toggle('on', F[k]); this._list(); } }, F[k] ? icon('check', 16) : null, label);
    const levelSel = h('select', { class: 'sx-sel', onChange: (e) => { F.level = e.target.value; this._list(); } }, h('option', { value: 'all' }, 'All tracks'), ...LEVELS.map((l) => h('option', { value: l, selected: F.level === l }, l)));
    const code = h('input', { class: 'sx-code-in', placeholder: 'CODE', maxlength: 6, onKeydown: (e) => { if (e.key === 'Enter') this._joinCode(code.value); } });
    const list = h('div', { class: 'sx-lobbies' }), count = h('span', { class: 'muted' });
    this._list = () => {
      const res = O.search(F);
      count.textContent = `${res.length} found · ${O.info.short} · ${O.region().name}`;
      clear(list).append(...res.map((L) => this._lobbyCard(L)), res.length ? null : h('div', { class: 'sx-empty' }, icon('search', 40), h('b', null, `No ${O.terms.many.toLowerCase()} match`), h('span', null, 'Clear the filters or create your own.'), button(O.terms.create, { icon: 'plus', onClick: () => this.nav({ page: 'create' }) })));
    };
    this._list();
    return h('div', { class: 'sx-col wide' },
      h('div', { class: 'sx-head' }, h('div', null, h('h2', null, O.terms.many), count), h('div', { class: 'sx-head-a' }, h('div', { class: 'sx-code' }, code, button('Join', { small: true, variant: 'tonal', onClick: () => this._joinCode(code.value) })), button(O.terms.create, { icon: 'plus', onClick: () => this.nav({ page: 'create' }) }))),
      h('div', { class: 'sx-card sx-filters' }, h('div', { class: 'sx-search' }, icon('search', 24), q),
        h('div', { class: 'sx-frow' }, segmented([{ value: 'all', label: 'All' }, ...MODES.map((m) => ({ value: m.id, label: m.name.replace(' Race', '').replace(' Battle', '') }))], F.mode, (v) => { F.mode = v; this._list(); }), levelSel, chip('space', 'Has space'), chip('friends', 'Friends'), chip('crossplay', 'Crossplay'))),
      list);
  }
  _lobbyCard(L) {
    const O = this.O, full = L.members.length >= L.max, fr = L.members.filter((m) => O.isFriend(m.id));
    return h('button', { class: `sx-lob ${L === O.lobby ? 'mine' : ''}`, onClick: () => this.nav({ page: 'lobby', id: L.id }) },
      h('div', { class: 'sx-lob-art', style: { background: art(L.level) } }, h('span', { class: `sx-state ${L.state}` }, L.state === 'open' ? (full ? 'Full' : 'Open') : L.state === 'in-progress' ? 'In race' : L.state), h('b', null, L.level), h('i', null, icon(PRIV[L.privacy][0], 16))),
      h('div', { class: 'sx-lob-b' },
        h('div', { class: 'sx-lob-t' }, h('b', null, L.name), h('span', { class: 'sx-ping', title: 'Ping' }, `${L.ping} ms`)),
        h('div', { class: 'sx-lob-host' }, avatar(L.members[0].name, 26), h('span', null, L.members[0].name), h('em', null, L.modeName)),
        h('div', { class: 'sx-lob-f' }, h('div', { class: 'sx-stack' }, ...L.members.slice(0, 5).map((m) => avatar(m.name, 28, m.me ? 'var(--accent)' : null))),
          h('div', { class: 'sx-cap' }, h('i', { style: { width: `${(L.members.length / L.max) * 100}%` } })), h('b', null, `${L.members.length}/${L.max}`)),
        h('div', { class: 'sx-lob-tags' }, fr.length ? h('em', { class: 'fr' }, icon('users', 14), `${fr[0].name}${fr.length > 1 ? ` +${fr.length - 1}` : ''}`) : null, L.ranked ? h('em', null, 'Ranked') : null, L.crossplay ? h('em', null, 'Crossplay') : null, L.voice ? h('em', null, icon('mic', 14), 'Voice') : null, L.jip ? h('em', null, 'Join in progress') : null)));
  }
  async _joinCode(c) { const res = this.O.joinCode(c || ''); if (res.error) OS.ui.toast(res.error); else this.nav({ page: 'lobby', id: res.lobby.id }); }
  async join(id) {
    const L = this.O.byId(id); if (!L) return;
    if (this.O.lobby && this.O.lobby !== L && !(await OS.ui.confirm(`Leave ${this.O.lobby.name}?`, `You'll leave your current ${this.O.terms.one.toLowerCase()} to join ${L.name}.`, 'Leave & join'))) return;
    let res = this.O.join(id);
    if (res.needPassword) { const pw = await OS.ui.prompt('Password', '', `${L.name} is private`); if (pw == null) return; res = this.O.join(id, pw); }
    if (res.error) { OS.ui.toast(res.error); return; }
    this.nav({ page: 'lobby', id });
  }

  // ---- create ------------------------------------------------------------------------------------------
  pg_create() {
    const O = this.O, D = this.draft, b = O.info;
    if (!D.name) D.name = `${O.me().name}'s ${O.terms.one.toLowerCase()}`;
    const api = h('pre', { class: 'sx-api' });
    const upd = () => {
      const m = MODES.find((x) => x.id === D.mode);
      D.max = Math.min(D.max, m.max);
      const perm = { public: 'EOS_LPL_PUBLICADVERTISED', friends: 'EOS_LPL_JOINVIAPRESENCE', private: 'EOS_LPL_INVITEONLY' }[D.privacy];
      api.textContent = b.id === 'eos' ? `EOS_Lobby_CreateLobbyOptions {\n  MaxLobbyMembers   = ${D.max},\n  PermissionLevel   = ${perm},\n  BucketId          = "${D.mode}:${D.level}",\n  bPresenceEnabled  = ${D.privacy !== 'private'},\n  bAllowInvites     = true,\n  bEnableRTCRoom    = ${D.voice},\n  bEnableJoinById   = true,\n  bCrossplayOptOut  = ${!D.crossplay}\n}\nEOS_LobbyModification_AddAttribute("NAME", "${D.name}")\nEOS_Lobby_CreateLobby(...)`
        : b.id === 'photon' ? `var options = new RoomOptions {\n  MaxPlayers = ${D.max},\n  IsVisible  = ${D.privacy === 'public'},\n  IsOpen     = true,\n  CustomRoomProperties = { {"mode","${D.mode}"}, {"level","${D.level}"}, {"ranked",${D.ranked}} },\n  CustomRoomPropertiesForLobby = { "mode", "level" },\n  PublishUserId = true\n};\nclient.OpCreateRoom(new EnterRoomParams {\n  RoomName = "${D.name}", RoomOptions = options${D.password ? ', ExpectedUsers = invited' : ''}\n});`
          : b.id === 'gamelift' ? `gamelift.CreateGameSession({\n  FleetId: "fleet-frontier-${O.region().id}",\n  MaximumPlayerSessionCount: ${D.max},\n  Name: "${D.name}",\n  GameProperties: [\n    { Key: "mode",  Value: "${D.mode}" },\n    { Key: "level", Value: "${D.level}" },\n    { Key: "ranked", Value: "${D.ranked}" }\n  ],\n  PlayerSessionCreationPolicy: "${D.privacy === 'public' ? 'ACCEPT_ALL' : 'DENY_ALL'}"\n})\n→ CreatePlayerSession(GameSessionId, PlayerId)`
            : `POST https://${b.host}/lobbies\n${JSON.stringify({ name: D.name, mode: D.mode, level: D.level, max: D.max, privacy: D.privacy, ranked: D.ranked, crossplay: D.crossplay, voice: D.voice, joinInProgress: D.jip }, null, 2)}`;
      maxV.textContent = String(D.max); maxR.max = String(m.max); maxR.value = String(D.max);
      pw.style.display = D.privacy === 'private' ? '' : 'none';
    };
    const name = h('input', { class: 'sx-in', value: D.name, maxlength: 32, onInput: (e) => { D.name = e.target.value; upd(); } });
    const maxV = h('b'), maxR = h('input', { type: 'range', min: '2', max: '16', value: String(D.max), class: 'sx-range', onInput: (e) => { D.max = +e.target.value; upd(); } });
    const pw = h('label', { class: 'sx-f' }, h('span', null, 'Password'), h('input', { class: 'sx-in', type: 'password', value: D.password, placeholder: 'Optional', onInput: (e) => { D.password = e.target.value; } }));
    const opt = (k, t, d) => h('div', { class: 'sx-opt' }, h('div', null, h('b', null, t), h('span', null, d)), toggle(D[k], (v) => { D[k] = v; upd(); }));
    const levels = h('div', { class: 'sx-levels' }, ...LEVELS.map((l) => h('button', { class: `sx-lv ${D.level === l ? 'on' : ''}`, style: { background: art(l) }, onClick: (e) => { D.level = l; levels.querySelectorAll('.sx-lv').forEach((x) => x.classList.toggle('on', x === e.currentTarget)); upd(); } }, h('b', null, l), l === 'Inverted Reef' ? h('em', null, 'New') : null)));
    upd();
    return h('div', { class: 'sx-col wide' },
      h('div', { class: 'sx-head' }, h('div', null, h('h2', null, O.terms.create), h('span', { class: 'muted' }, `on ${b.name} · ${O.region().name}`))),
      h('div', { class: 'sx-create' },
        h('div', { class: 'sx-card sx-form' },
          h('label', { class: 'sx-f' }, h('span', null, 'Name'), name),
          h('div', { class: 'sx-f' }, h('span', null, 'Mode'), segmented(MODES.map((m) => ({ value: m.id, label: m.name })), D.mode, (v) => { D.mode = v; D.ranked = v === 'ranked'; D.max = MODES.find((x) => x.id === v).max; upd(); })),
          h('div', { class: 'sx-f' }, h('span', null, 'Track'), levels),
          h('div', { class: 'sx-f' }, h('span', null, 'Players'), h('div', { class: 'sx-rangew' }, maxR, maxV)),
          h('div', { class: 'sx-f' }, h('span', null, 'Who can join'), segmented(Object.entries(PRIV).map(([v, [ic, l]]) => ({ value: v, label: l, icon: ic })), D.privacy, (v) => { D.privacy = v; upd(); })),
          pw,
          opt('ranked', 'Ranked', 'Results change rating and XP'), opt('crossplay', 'Crossplay', 'Players on every platform'), opt('voice', 'Voice chat', 'Lobby voice room'), opt('jip', 'Join in progress', 'Players can join after the start'),
          h('div', { class: 'sx-form-a' }, button('Cancel', { variant: 'text', onClick: () => this.back() }), button(O.terms.create, { icon: 'plus', onClick: () => { if (!D.name.trim()) { OS.ui.toast('Give it a name'); return; } const L = O.create(D); this.nav({ page: 'lobby', id: L.id }, true); } }))),
        h('div', { class: 'sx-card sx-apibox' }, h('div', { class: 'sx-box-h' }, icon('code', 18), `${b.short} call`), api, h('p', { class: 'muted' }, 'This is the call a native build makes; the demo backend simulates it.'))));
  }

  // ---- lobby room --------------------------------------------------------------------------------------
  pg_lobby(r) {
    const O = this.O, L = O.byId(r.id);
    if (!L) return h('div', { class: 'sx-empty' }, icon('flag', 40), h('b', null, `This ${O.terms.one.toLowerCase()} has closed`), button(`Find ${O.terms.many.toLowerCase()}`, { onClick: () => this.nav({ page: 'lobbies' }, true) }));
    const inIt = O.lobby === L;
    const head = h('div', { class: 'lb-head', style: { background: art(L.level) } },
      h('div', { class: 'lb-head-t' }, h('span', { class: `sx-state ${L.state}`, dataset: { lstate: 1 } }, { open: 'Open', 'in-progress': 'In race', starting: 'Starting', live: 'Live' }[L.state]), h('h2', null, L.name),
        h('div', { class: 'lb-meta' }, h('span', null, icon('flag', 18), L.level), h('span', null, icon('controller', 18), L.modeName), h('span', null, icon(PRIV[L.privacy][0], 18), PRIV[L.privacy][1]), L.ranked ? h('span', null, icon('trophy', 18), 'Ranked') : null, L.voice ? h('span', null, icon('mic', 18), 'Voice') : null)),
      h('div', { class: 'lb-code' }, h('span', null, 'Code'), h('b', null, L.code), h('button', { title: 'Copy invite link', onClick: () => { navigator.clipboard?.writeText(`https://${SITE}/lobby/${L.code}`).catch(() => {}); OS.ui.toast('Invite link copied'); } }, icon('copy', 18))));
    const ref = h('div', { class: 'lb-ref' }, h('span', null, `${O.info.short} ${O.info.id === 'eos' ? 'LobbyId' : O.info.id === 'photon' ? 'Room name' : O.info.id === 'gamelift' ? 'GameSessionId' : 'Lobby id'}`), h('code', null, L.ref));
    if (!inIt) {
      const full = L.members.length >= L.max;
      return h('div', { class: 'sx-col wide' }, head,
        h('div', { class: 'sx-card lb-preview' }, h('div', { class: 'lb-slots' }, ...L.members.map((m) => this._slot(L, m, false))),
          h('div', { class: 'lb-join' }, h('div', null, h('b', null, `${L.members.length} of ${L.max} drivers`), h('span', { class: 'muted' }, `Host ${L.members[0].name} · ${L.ping} ms`)),
            button(full ? 'Full' : L.state === 'in-progress' ? (L.jip ? 'Join race in progress' : 'Race in progress') : `Join ${O.terms.one.toLowerCase()}`, { icon: 'play', disabled: full || (L.state === 'in-progress' && !L.jip), onClick: () => this.join(L.id) }))),
        ref);
    }
    // in the lobby
    const slotsH = h('div', { class: 'sx-box-h' }), slots = h('div', { class: 'lb-slots' }), state = h('div', { class: 'lb-state' }), log = h('div', { class: 'lb-log' }), inv = h('div', { class: 'lb-inv' });
    const chatIn = h('input', { class: 'lb-chat-in', placeholder: 'Message the lobby', maxlength: 200, onKeydown: (e) => { if (e.key === 'Enter') { O.chat(chatIn.value); chatIn.value = ''; } } });
    this._lobbyParts = () => {
      if (O.lobby !== L) { this.render(); return; }
      const me = L.members.find((m) => m.me), host = O.amHost, ready = L.members.filter((m) => m.ready).length;
      slotsH.textContent = `Drivers · ${L.members.length}/${L.max}`;
      const chip = this.root.querySelector('[data-lstate]'); if (chip) { chip.className = `sx-state ${L.state}`; chip.textContent = { open: 'Open', 'in-progress': 'In race', starting: `Starting · ${L.countdown}`, live: 'Live' }[L.state]; }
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
          host ? button('Start race', { icon: 'play', cls: 'lb-start', disabled: !me?.ready, title: allReady ? '' : 'Starts even if not everyone is ready', onClick: async () => { if (!allReady && !(await OS.ui.confirm('Start now?', `${L.members.length - ready} driver(s) aren't ready yet.`, 'Start'))) return; O.start(); } })
            : h('span', { class: 'muted lb-wait' }, `Waiting for ${L.members[0].name} to start`)));
      }
      const atBottom = log.scrollTop + log.clientHeight >= log.scrollHeight - 30;
      clear(log).append(...L.chat.slice(-60).map((c) => c.sys ? h('div', { class: 'lb-sys' }, c.text) : h('div', { class: `lb-msg ${c.who.me ? 'me' : ''}` }, avatar(c.who.name, 30, c.who.me ? 'var(--accent)' : null), h('div', null, h('b', null, c.who.name), h('span', null, c.text)))));
      if (atBottom) log.scrollTop = log.scrollHeight;
      const fr = O.friends.filter((f) => f.friend && !L.members.find((m) => m.id === f.id));
      clear(inv).append(...fr.slice(0, 8).map((f) => h('div', { class: 'sx-fr' }, h('span', { class: 'sx-av' }, avatar(f.name, 34), h('i', { class: f.status })), h('div', null, h('b', null, f.name), h('span', null, f.status === 'offline' ? 'Offline' : f.lobbyId ? 'In a lobby' : 'Online')), button('Invite', { small: true, variant: 'tonal', disabled: L.members.length >= L.max, onClick: () => O.invite(f.id) }))));
    };
    this._lobbyParts();
    requestAnimationFrame(() => { log.scrollTop = log.scrollHeight; });
    return h('div', { class: 'sx-col wide' }, head,
      h('div', { class: 'lb-grid' },
        h('div', { class: 'lb-main' }, h('div', { class: 'sx-card' }, state), h('div', { class: 'sx-card' }, slotsH, slots),
          h('div', { class: 'lb-foot' }, ref, button(`Leave ${O.terms.one.toLowerCase()}`, { variant: 'text', icon: 'logout', onClick: () => { O.leave(); this.nav({ page: 'lobbies' }, true); } }))),
        h('div', { class: 'lb-side' }, h('div', { class: 'sx-card lb-chat' }, h('div', { class: 'sx-box-h' }, icon('comment', 18), 'Lobby chat'), log, h('div', { class: 'lb-chat-f' }, chatIn, h('button', { class: 'lb-send', onClick: () => { O.chat(chatIn.value); chatIn.value = ''; } }, icon('send', 20)))),
          h('div', { class: 'sx-card' }, h('div', { class: 'sx-box-h' }, icon('users', 18), 'Invite friends'), inv))));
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
    if ((!!this.O.lobby) !== (!!nb) && this.cur && !['start', 'login', 'lobby'].includes(this.cur.page)) { this.render(); return; }
    if (this.cur?.page === 'lobby' && this._lobbyParts) this._lobbyParts();
    else if (this.cur?.page === 'lobby') this.render();
    this._rail?.();
  }

  // ---- friends -----------------------------------------------------------------------------------------
  pg_friends() {
    const O = this.O, fr = O.friends.filter((f) => f.friend), others = O.friends.filter((f) => !f.friend);
    const row = (f) => { const FL = f.lobbyId && O.byId(f.lobbyId); return h('div', { class: 'sx-card sx-frow2' }, h('span', { class: 'sx-av' }, avatar(f.name, 52), h('i', { class: f.status })),
      h('div', null, h('b', null, f.name), h('span', null, `${RANKS[tierOf(f)].name} · ${f.car} · ${f.country}`), h('small', null, f.status === 'offline' ? 'Offline' : FL ? `In ${FL.name} · ${FL.members.length}/${FL.max}` : 'Online')),
      h('div', { class: 'sx-frow2-a' }, FL && FL !== O.lobby ? button('Join', { small: true, onClick: () => this.join(FL.id) }) : null, O.lobby && f.status !== 'offline' && !O.lobby.members.find((m) => m.id === f.id) ? button('Invite', { small: true, variant: 'tonal', onClick: () => O.invite(f.id) }) : null,
        f.friend ? h('button', { class: 'sx-more', title: 'Message', onClick: () => OS.launch('messaging') }, icon('comment', 20)) : null,
        button(f.friend ? 'Remove' : 'Add friend', { small: true, variant: f.friend ? 'text' : 'tonal', icon: f.friend ? null : 'plus', onClick: () => O.toggleFriend(f.id) }))); };
    const sorted = [...fr].sort((a, b) => (a.status === 'offline') - (b.status === 'offline'));
    return h('div', { class: 'sx-col' }, h('div', { class: 'sx-head' }, h('div', null, h('h2', null, 'Friends'), h('span', { class: 'muted' }, `${fr.filter((f) => f.status !== 'offline').length} online · ${fr.length} friends`))),
      ...sorted.map(row), h('div', { class: 'sx-box-h sx-sep' }, 'Drivers you raced with'), ...others.map(row));
  }

  // ---- online profile ----------------------------------------------------------------------------------
  pg_profile() {
    const O = this.O, A = this.A, s = A.session, st = A.stats({ scope: 'online' }), R = st.rank, me = O.me();
    const em = h('canvas', { class: 'pf-emblem' }), xp = h('canvas', { class: 'pf-xp' });
    requestAnimationFrame(() => { if (!em.isConnected) return; this.gfx.push(new RankEmblem(em, { tier: R.tier })); this.gfx.push(new XpMeter(xp, { tier: R.tier, progress: R.progress, interactive: false })); });
    const kv = (label, v) => h('div', { class: 'pf-kv' }, h('b', null, v), h('span', null, label));
    const mine = O.myPosts;
    return h('div', { class: 'sx-col' },
      h('div', { class: 'sx-card pf-head' },
        h('div', { class: 'pf-banner', style: { background: art('Inverted Reef') } }),
        h('div', { class: 'pf-row' }, avatar(me.name, 110, 'var(--accent)'), h('div', { class: 'pf-who' }, h('h2', null, me.name), h('span', null, `${s?.epicId ? 'Epic Games' : s?.linked?.[0] || O.info.name} · ${me.country} · on ${O.info.short}`),
          h('div', { class: 'pf-tags' }, h('em', null, R.name), h('em', null, `SR ${st.rating}`), ...(s?.linked || []).map((l) => h('em', { class: 'ln' }, l)))),
          button('Account settings', { small: true, variant: 'tonal', icon: 'settings', onClick: () => OS.launch('settings', { page: 'profile' }) }))),
      h('div', { class: 'sx-card pf-rank' }, em, h('div', { class: 'pf-rank-t' }, h('span', { class: 'muted' }, 'Driver rank'), h('h2', null, R.name), h('p', null, R.next ? `${R.toNext.toLocaleString()} XP to ${R.next.name}` : 'Top rank reached'),
        h('div', { class: 'pf-xpw' }, xp, h('div', null, h('b', null, `${st.xp.toLocaleString()} XP`), h('span', null, `${Math.round(R.progress * 100)}% through ${R.name}`))))),
      h('div', { class: 'sx-card pf-kvs' }, kv('Races', st.races.toLocaleString()), kv('Wins', st.wins.toLocaleString()), kv('Podiums', st.podiums.toLocaleString()), kv('Win rate', `${(st.winRate * 100).toFixed(1)}%`), kv('Friends', String(O.friends.filter((f) => f.friend).length)), kv('Posts', String(mine.length))),
      ...mine.map((p) => this._post(p)), mine.length ? null : h('div', { class: 'sx-empty small' }, h('span', null, 'Nothing posted yet. Share a lap from Home.')));
  }
}
