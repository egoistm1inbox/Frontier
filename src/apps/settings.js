// Settings: system preferences (display, style, fonts, sound, notifications, apps, units, accessibility, system, developer).
import { OS } from '../os/system.js';
import { App, appBar, useCss } from '../os/app.js';
import { h, icon, appIcon, clear, toggle, segmented, slider, row, section, ViewStack, button, avatar, live, liveSetting, timeAgo } from '../os/ui.js';
import { LOGIN_METHODS, REGIONS, RANKS } from '../services/account.js';
import { signIn } from './shared/epicLogin.js';
import { XpMeter } from '../gfx/rankBadge.js';
import { RankEmblem, EMBLEMS } from '../gfx/rankEmblem.js';
import { ACCENTS, FONTS, THEMES, WALLPAPERS, ICON_SHAPES } from '../os/settings.js';
import { gpuInfo } from '../gfx/gpu.js';
import { glyph } from '../os/glyphs.js';
import { COINS, coinSvg } from '../services/wallet.js';
import { SAVER_SCENES, SAVER_TIMES } from '../os/screensaver.js';
import { SCENES, sceneStill, sceneById } from '../services/scenes.js';

const VEHICLE_PREVIEW = new URL('../../assets/wallpaper/vehicle.jpg', import.meta.url).href;

const PAGES = [
  { id: 'network', title: 'Connection', icon: 'connection', sub: 'Online services, cloud save, region' },
  { id: 'display', title: 'Display', icon: 'sun', sub: 'Theme, brightness, night light' },
  { id: 'style', title: 'Wallpaper & style', icon: 'palette', sub: 'Accent colour, wallpaper, icons' },
  { id: 'fonts', title: 'Fonts & text', icon: 'text', sub: 'Typeface, size, weight' },
  { id: 'sound', title: 'Sound', icon: 'volume', sub: 'Volume, mix, system sounds' },
  { id: 'notifications', title: 'Notifications', icon: 'bell', sub: 'Heads-up, do not disturb' },
  { id: 'apps', title: 'Apps', icon: 'apps', sub: 'Installed apps, permissions, storage' },
  { id: 'units', title: 'Units & region', icon: 'globe', sub: 'Speed, temperature, pressure, clock' },
  { id: 'access', title: 'Accessibility', icon: 'accessibility', sub: 'Contrast, touch targets, motion' },
  { id: 'profile', title: 'Account & profile', icon: 'person', sub: 'Epic sign-in, driver name, security' },
  { id: 'stats', title: 'Stats & rank', icon: 'trophy', sub: 'Rank badge, career stats' },
  { id: 'system', title: 'System', icon: 'info', sub: 'About, renderer, reset' },
];

export default class SettingsApp extends App {
  onCreate(intent) {
    useCss('settings'); useCss('account');
    this.page = 'display';
    this.rail = h('nav', { class: 'rail' });
    this.bar = appBar({ title: 'Settings', onBack: () => this.onBack() });
    this.stackRoot = h('div', { class: 'set-main' });
    this.stack = new ViewStack(this.stackRoot);
    this.search = h('input', { class: 'field set-search', placeholder: 'Search settings', oninput: () => this._renderRail() });
    this.root.append(this.bar, h('div', { class: 'split' }, h('div', { class: 'set-railwrap' }, h('div', { class: 'set-searchwrap' }, this.search), this.rail), this.stackRoot));
    this.listen('settings', () => this._refresh());
    this.listen('packages:changed', () => this._refresh());
    this.listen('market:changed', (e) => { if (e?.kind === 'scene' || e?.action === 'reset' || e?.action === 'bought') this._refresh(); });
    this.listen('account:changed', () => this._refresh());
    this.listen('account:stats', () => this._refresh());
    this.every(1000, () => this._tickLive());
    this.onIntent(intent);
    if (!this.stack.depth) this.go(this.page);
  }
  onIntent(intent) {
    if (intent?.page === 'appinfo' && intent.app) { this.go('apps'); this.appInfo(intent.app); }
    else if (intent?.page) this.go(intent.page);
  }
  onBack() {
    if (this.stack.depth > 1) { this.stack.pop(); this._syncBar(); return true; }
    return false;
  }
  _syncBar() { const top = this.stack.top; this.bar.setTitle(top?.meta.title || 'Settings', top?.meta.sub || ''); this.bar.showBack(this.stack.depth > 1); }
  _renderRail() {
    const q = this.search.value.trim().toLowerCase();
    clear(this.rail).append(...PAGES.filter((p) => !q || (p.title + ' ' + p.sub).toLowerCase().includes(q)).map((p) =>
      h('button', { class: `rail-item ${p.id === this.page ? 'on' : ''}`, onClick: () => this.go(p.id) }, icon(p.icon, 26), p.title)),
    OS.settings.get('developer') ? h('button', { class: `rail-item ${this.page === 'dev' ? 'on' : ''}`, onClick: () => this.go('dev') }, icon('code', 26), 'Developer options') : null);
  }
  onDestroy() { this._badge?.destroy(); this._xpm?.destroy(); }
  go(id) {
    if (id !== 'stats' && id !== 'profile') { this._badge?.destroy(); this._badge = null; this._xpm?.destroy(); this._xpm = null; }
    this.page = id;
    this._renderRail();
    const meta = PAGES.find((p) => p.id === id) || { title: 'Developer options' };
    this.stack.reset(this._build(id), { title: meta.title, id });
    this._syncBar();
  }
  _refresh() {
    // rebuild current root page in place to reflect external changes (keeps sub-pages)
    if (this._busy) return;
    const top = this.stack.stack[0]; if (!top || this.stack.depth > 1) return;
    const el = this._build(top.meta.id); const sc = top.el.scrollTop;
    top.el.replaceChildren(el); top.el.scrollTop = sc;
  }
  set(k, v) { this._busy = true; OS.settings.set(k, v); this._busy = false; }
  sw(title, key, subtitle, ic) { return row({ icon: ic, title, subtitle, trailing: liveSetting(toggle(OS.settings.get(key), (v) => this.set(key, v)), key), onClick: (e) => e.currentTarget.querySelector('.switch')?.click() }); }
  page_(...kids) { return h('div', { class: 'set-page' }, ...kids); }

  _build(id) {
    const S = OS.settings, fn = this['p_' + id];
    return fn ? fn.call(this, S) : this.page_(h('div', { class: 'empty' }, 'Not found'));
  }
  /** Live values (ping, token countdown) update in place once a second. */
  _tickLive() {
    const A = OS.services.account; if (!A) return;
    this.root.querySelectorAll('[data-live="ping"]').forEach((e) => { e.textContent = A.online ? `${A.ping()} ms` : '—'; });
    this.root.querySelectorAll('[data-live="expiry"]').forEach((e) => { const s = A.session; if (!s) return; const m = Math.max(0, Math.round((s.expiresAt - Date.now()) / 60000)); e.textContent = `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min · refreshes automatically`; });
    this.root.querySelectorAll('[data-live="clock"]').forEach((e) => { e.textContent = new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }); });
    this.root.querySelectorAll('[data-live="sync"]').forEach((e) => { e.textContent = A.lastSync ? `Last synced ${timeAgo(A.lastSync)}` : 'Not synced yet'; });
  }
  _connCard() {
    const A = OS.services.account, st = A.status, r = A.region();
    const label = { online: 'Online', offline: 'Offline mode', signedOut: 'Not signed in' }[st];
    const sub = st === 'online' ? `Signed in as ${A.session.displayName} · Frontier Online (Epic Online Services)` : st === 'offline' ? 'Online services are switched off. Races, lobbies and cloud saves are paused.' : 'Sign in with an Epic Games or platform account to race online, sync your garage and earn rank.';
    const svc = [['Sign-in', 'Auth + Connect'], ['Presence', 'Friends see you online'], ['Lobbies & matchmaking', 'Ranked and casual races'], ['Cloud save', 'Player Data Storage'], ['Stats & leaderboards', 'Rank, records'], ['Voice', 'Team radio (RTC)']];
    return h('div', { class: `acc-conn ${st}` },
      h('div', { class: 'acc-conn-top' }, h('span', { class: 'acc-conn-ic' }, icon(st === 'online' ? 'connection' : 'connectionOff', 40)),
        h('div', { class: 'acc-conn-t' }, h('b', null, label), h('span', null, sub)),
        st === 'signedOut' ? button('Sign in', { icon: 'person', onClick: () => this.go('profile') }) : h('div', { class: 'acc-ping' }, h('b', { dataset: { live: 'ping' } }, A.online ? `${A.ping()} ms` : '—'), h('span', null, `${r.name}${r.auto ? ' · auto' : ''}`))),
      h('div', { class: 'acc-svcs' }, ...svc.map(([t, d], i) => h('div', { class: `acc-svc ${st === 'online' && !(i === 3 && !OS.settings.get('cloudSave')) ? 'up' : ''}` }, h('i'), h('div', null, h('b', null, t), h('span', null, d))))));
  }
  p_network(S) {
    const A = OS.services.account;
    const region = h('select', { class: 'field acc-select', onchange: (e) => this.set('region', e.target.value) }, ...REGIONS.map((r) => h('option', { value: r.id, selected: S.get('region') === r.id }, r.ping ? `${r.name} · ~${r.ping} ms` : r.name)));
    return this.page_(
      this._connCard(),
      section('Online', this.sw('Online services', 'onlineServices', 'Turn off to drive offline. You stay signed in.', 'connection'),
        this.sw('Appear offline', 'appearOffline', 'Friends won’t see you online (presence hidden)', 'eye'),
        this.sw('Crossplay', 'crossplay', 'Race drivers on every platform', 'users'),
        row({ icon: 'globe', title: 'Race server region', subtitle: 'Automatic picks the lowest ping', trailing: region })),
      section('Cloud save', this.sw('Sync to the cloud', 'cloudSave', 'Garage, paint, layouts and settings follow your account', 'cloud'),
        row({ icon: 'refresh', title: 'Sync now', subtitle: h('span', { dataset: { live: 'sync' } }, A.lastSync ? `Last synced ${timeAgo(A.lastSync)}` : 'Not synced yet'), onClick: () => { OS.ui.toast(A.syncNow() ? 'Synced to the cloud' : A.signedIn ? 'Cloud save is off or you are offline' : 'Sign in to use cloud save'); this._refresh(); } })),
      section('Location', this.sw('Use location', 'location', 'Navigation, proximity comms and nearby lobbies', 'location')),
      section('Mobile data', row({ icon: 'signal', title: 'Frontier Connect', subtitle: '5G · 18.2 GB used this month' })));
  }
  p_display(S) {
    const themes = h('div', { class: 'theme-grid' }, ...THEMES.map((t) => h('button', { class: `theme-card t-${t.id} ${S.get('theme') === t.id ? 'on' : ''}`, onClick: () => { this.set('theme', t.id); this._refresh(); } },
      h('div', { class: 'tc-prev' }, h('i'), h('i'), h('i')), h('span', null, t.name))));
    return this.page_(
      section('Theme', h('div', { class: 'set-pad' }, themes)),
      section('Brightness', h('div', { class: 'set-pad' }, liveSetting(slider({ label: 'Screen brightness', min: 0.3, max: 1, step: 0.01, value: S.get('brightness'), fmt: (v) => Math.round(v * 100) + '%', onInput: (v) => this.set('brightness', v) }), 'brightness')),
        this.sw('Night light', 'nightLight', 'Tint the screen amber to reduce glare at night', 'moon'),
        this.sw('Eco mode', 'ecoMode', 'Reduce animation and power usage', 'leaf')),
      section('Home screen',
        h('div', { class: 'set-pad' }, liveSetting(slider({ label: 'Wallpaper brightness', min: 0.3, max: 1.4, step: 0.01, value: S.get('wallpaperDim'), fmt: (v) => Math.round(v * 100) + '%', onInput: (v) => this.set('wallpaperDim', v) }), 'wallpaperDim'))),
      this._saverSection(S));
  }
  /** Screensaver: idle time, scene (or cycle through all), clock, preview. */
  _saverSection(S) {
    const cur = S.get('screensaverScene') || 'cycle';
    const card = (id, name, desc) => h('button', { class: `saver-card sv-${id} ${cur === id ? 'on' : ''}`, onClick: () => { this.set('screensaverScene', id); this._refresh(); } },
      h('i', { class: 'sv-sw' }), h('div', null, h('b', null, name), h('span', null, desc)));
    const grid = h('div', { class: 'saver-grid' }, card('cycle', 'Cycle', 'A new scene every 40 s'), ...SAVER_SCENES.map((c) => card(c.id, c.name, c.desc)));
    const times = segmented(SAVER_TIMES.map((m) => ({ value: m, label: m ? `${m} min` : 'Off' })), +S.get('screensaver') || 0, (v) => this.set('screensaver', v));
    return section('Screensaver',
      h('div', { class: 'set-pad' }, h('div', { class: 'sl-head' }, h('span', null, 'Start after no touch for')), liveSetting(times, 'screensaver')),
      h('div', { class: 'set-pad' }, h('div', { class: 'set-sub' }, 'Particle scene'), grid),
      this.sw('Show the clock', 'screensaverClock', 'Time and date over the scene', 'clock'),
      row({ icon: 'play', title: 'Preview screensaver', subtitle: 'Touch the screen to wake', trailing: icon('forward', 22), onClick: () => OS.screensaver?.show(cur) }));
  }
  p_style(S) {
    const sw = h('div', { class: 'accent-grid' }, ...ACCENTS.map((a) => h('button', { class: `accent-sw ${S.get('accentId') === a.id ? 'on' : ''}`, title: a.name, onClick: () => { this.set({ accentId: a.id, accent: a.accent, accent2: a.accent2 }); this._refresh(); } },
      h('span', { class: 'as-dot', style: { background: a.accent } }), h('span', null, a.name))));
    const custom = h('input', { type: 'color', class: 'color-in', value: S.get('accent'), onchange: (e) => this.set({ accentId: 'custom', accent: e.target.value }) });
    const photo = S.get('wallpaperPhoto'), G = OS.services.gallery;
    const walls = h('div', { class: 'wall-grid' }, ...WALLPAPERS.map((w) => h('button', { class: `wall-card w-${w.id} ${!photo && S.get('wallpaper') === w.id ? 'on' : ''}`, onClick: () => { this.set({ wallpaper: w.id, wallpaperPhoto: '', homeWall: 'image' }); this._refresh(); } }, h('div', { class: 'wc-prev', style: w.css ? { background: w.css } : null }), h('span', null, w.name))));
    // photo wallpapers from the Gallery (current photo first, then the built-in set)
    const ids = [...new Set([photo, ...G.list('wallpapers').map((p) => p.id)].filter(Boolean))].slice(0, 8);
    const photos = h('div', { class: 'wall-grid wall-photos' }, ...ids.map((id) => {
      const p = G.get(id); if (!p) return null;
      const prev = h('div', { class: 'wc-prev' }); G.url(id, true).then((u) => { if (u) prev.style.backgroundImage = `url("${u}")`; });
      return h('button', { class: `wall-card ${photo === id ? 'on' : ''}`, onClick: () => { this.set({ wallpaperPhoto: id, homeWall: 'image' }); this._refresh(); } }, prev, h('span', null, p.title));
    }));
    const lock = S.get('lockPhoto');
    const shapes = h('div', { class: 'shape-grid' }, ...ICON_SHAPES.map((s) => h('button', { class: `shape-card ${S.get('iconShape') === s.id ? 'on' : ''}`, onClick: () => { this.set('iconShape', s.id); this._refresh(); } }, (() => { const ic = appIcon('gallery', 72, 'sc-ico'); ic.style.borderRadius = s.radius; return ic; })(), h('span', null, s.name))));
    return this.page_(
      section('Accent colour', h('div', { class: 'set-pad' }, sw), row({ icon: 'brush', title: 'Custom accent', subtitle: 'Pick any colour', trailing: custom })),
      this._wallSection(S, photos, walls, photo, lock),
      section('Icon shape', h('div', { class: 'set-pad' }, shapes)),
      section('Icons', h('div', { class: 'set-pad' }, liveSetting(slider({ label: 'Icon size', min: 80, max: 132, step: 4, value: S.get('iconSize'), unit: 'px', onInput: (v) => this.set('iconSize', v) }), 'iconSize')),
        this.sw('Show app labels', 'iconLabels', null, 'text')));
  }
  /** Wallpaper sources: home = Vehicle (3D car) or Image; lock = Same as home, Vehicle or Image. */
  _wallSection(S, photos, walls, photo, lock) {
    const G = OS.services.gallery, M = OS.services.market, lw = S.get('lockWall') || 'home';
    // live scenes are Marketplace purchases (services/scenes.js); only owned ones can be picked here
    const owned = SCENES.filter((s) => M.isOwned(s.id)), ownedScene = (id) => (M.isOwned(id) ? sceneById(id) : null);
    const hs = ownedScene(S.get('homeScene')), ls = ownedScene(S.get('lockScene'));
    const home = S.get('homeWall') === 'vehicle' ? 'vehicle' : S.get('homeWall') === 'scene' && hs ? 'scene' : 'image';
    const scenePrev = (s) => h('div', { class: 'wsrc-prev scene', style: s ? { backgroundImage: `url("${sceneStill(s)}")` } : {} }, s ? h('em', null, 'LIVE') : icon('store', 34));
    const getScenes = () => OS.launch('store', { tab: 'scenes' });
    const useScene = (target) => { if (!owned.length) return getScenes(); const cur = target === 'home' ? hs : ls; const id = (cur || hs || ls || owned[0]).id;
      this.set(target === 'home' ? { homeWall: 'scene', homeScene: id } : { lockWall: 'scene', lockScene: id }); this._refresh(); };
    const scenePick = (target, cur) => h('div', { class: 'set-pad' }, h('div', { class: 'set-sub' }, 'Your live scenes'),
      h('div', { class: 'wall-grid scenes' }, ...owned.map((s) => h('button', { class: `wall-card ${cur?.id === s.id ? 'on' : ''}`, onClick: () => { this.set(target === 'home' ? { homeWall: 'scene', homeScene: s.id } : { lockWall: 'scene', lockScene: s.id }); this._refresh(); } },
        h('div', { class: 'wc-prev', style: { backgroundImage: `url("${sceneStill(s)}")` } }), h('span', null, s.name))),
        h('button', { class: 'wall-card more', onClick: getScenes }, h('div', { class: 'wc-prev' }, icon('plus', 34)), h('span', null, 'Get more'))));
    const src = (on, title, sub, prev, onClick) => h('button', { class: `wsrc ${on ? 'on' : ''}`, onClick }, prev, h('div', { class: 'wsrc-t' }, h('b', null, title), h('span', null, sub)), h('i', { class: 'wsrc-dot' }));
    const carPrev = () => h('div', { class: 'wsrc-prev car', style: { backgroundImage: `url("${VEHICLE_PREVIEW}")` } }, h('em', null, '3D'));
    const imgPrev = (id, fallback) => { const d = h('div', { class: 'wsrc-prev' }); if (id) G.url(id, true).then((u) => { if (u) d.style.backgroundImage = `url("${u}")`; }); else d.style.background = fallback; return d; };
    const solid = (WALLPAPERS.find((w) => w.id === S.get('wallpaper')) || WALLPAPERS[0]).css || '#141517';
    const homeSrc = h('div', { class: 'wsrc-row' },
      src(home === 'vehicle', 'Vehicle', 'Your car in 3D, with your paint', carPrev(), () => this.set('homeWall', 'vehicle')),
      src(home === 'image', 'Image', photo ? G.get(photo)?.title || 'Photo' : 'Solid colour', imgPrev(photo, solid), () => { this.set('homeWall', 'image'); this._refresh(); }),
      src(home === 'scene', 'Live scene', hs ? hs.name : owned.length ? 'Particle scene' : 'Get one in Marketplace', scenePrev(hs || owned[0]), () => useScene('home')));
    const lockSrc = h('div', { class: 'wsrc-row four' },
      src(lw === 'home', 'Same as home', home === 'vehicle' ? 'Vehicle' : home === 'scene' ? hs.name : 'Home image', home === 'vehicle' ? carPrev() : home === 'scene' ? scenePrev(hs) : imgPrev(photo, solid), () => { this.set('lockWall', 'home'); this._refresh(); }),
      src(lw === 'vehicle', 'Vehicle', 'Your car in 3D', carPrev(), () => this.set('lockWall', 'vehicle')),
      src(lw === 'image', 'Image', lock ? G.get(lock)?.title || 'Photo' : 'Pick a photo', imgPrev(lock, 'var(--surface2)'), () => { if (!lock) OS.launch('gallery', { pick: 'wallpaper' }); else { this.set('lockWall', 'image'); this._refresh(); } }),
      src(lw === 'scene' && !!ls, 'Live scene', ls ? ls.name : owned.length ? 'Particle scene' : 'Get one in Marketplace', scenePrev(ls || owned[0]), () => useScene('lock')));
    const cam = h('div', { class: 'set-pad' }, h('div', { class: 'sl-head' }, h('span', null, 'Vehicle camera')),
      liveSetting(segmented([{ value: 'cinematic', label: 'Cinematic shots', icon: 'camera' }, { value: 'turntable', label: 'Turntable', icon: 'refresh' }], S.get('vehicleCam'), (v) => this.set('vehicleCam', v)), 'vehicleCam'));
    const usesVehicle = home === 'vehicle' || lw === 'vehicle';
    return h('div', null,
      section('Home screen wallpaper', h('div', { class: 'set-pad' }, homeSrc),
        home === 'image' ? h('div', { class: 'set-pad' }, h('div', { class: 'set-sub' }, 'Photos'), photos, h('div', { class: 'set-sub' }, 'Solid colours'), walls) : null,
        home === 'scene' ? scenePick('home', hs) : null,
        home === 'image' ? row({ icon: 'image', title: 'Choose from Gallery', subtitle: photo ? `Home: ${G.get(photo)?.title || 'Photo'}` : 'Use any photo, imported picture or vehicle render', trailing: icon('forward', 22), onClick: () => OS.launch('gallery', { pick: 'wallpaper' }) }) : null),
      section('Lock screen wallpaper', h('div', { class: 'set-pad' }, lockSrc),
        lw === 'scene' && ls ? scenePick('lock', ls) : null,
        lw === 'image' ? row({ icon: 'image', title: 'Change lock screen photo', subtitle: lock ? G.get(lock)?.title || 'Photo' : 'Pick a photo', trailing: icon('forward', 22), onClick: () => OS.launch('gallery', { pick: 'wallpaper' }) }) : null,
        row({ icon: 'lock', title: 'Preview lock screen', subtitle: 'Lock now — swipe up or tap to unlock', trailing: icon('forward', 22), onClick: () => OS.lock?.() })),
      usesVehicle ? section('Vehicle wallpaper', cam,
        row({ icon: 'palette', title: 'Paint', subtitle: 'The wallpaper always shows your current paint and livery', trailing: icon('forward', 22), onClick: () => OS.launch('paint') })) : null);
  }
  p_fonts(S) {
    const prev = h('div', { class: 'font-preview' }, h('div', { class: 'fp-big' }, '128 km/h'), h('div', null, 'The quick brown fox jumps over the lazy dog. 0123456789'));
    return this.page_(
      section('Preview', h('div', { class: 'set-pad' }, prev)),
      section('Typeface', ...FONTS.map((f) => row({ title: h('span', { style: { fontFamily: f.stack, fontSize: '23px' } }, f.name), subtitle: h('span', { style: { fontFamily: f.stack } }, 'Aa Bb Cc 123'), trailing: S.get('font') === f.id ? icon('check', 24) : null, onClick: () => { this.set('font', f.id); this._refresh(); } }))),
      section('Size & weight', h('div', { class: 'set-pad' }, liveSetting(slider({ label: 'Font size', min: 0.85, max: 1.3, step: 0.05, value: S.get('fontScale'), fmt: (v) => Math.round(v * 100) + '%', onChange: (v) => this.set('fontScale', v) }), 'fontScale')),
        h('div', { class: 'set-pad' }, h('div', { class: 'sl-head' }, h('span', null, 'Font weight')), liveSetting(segmented([{ value: 300, label: 'Light' }, { value: 400, label: 'Regular' }, { value: 500, label: 'Medium' }], S.get('fontWeight'), (v) => this.set('fontWeight', v)), 'fontWeight')),
        this.sw('Bold text', 'boldText', null, 'text')));
  }
  p_sound(S) {
    const A = OS.audio;
    const mix = (k, label, ic) => h('div', { class: 'set-pad set-mix' }, icon(ic, 24), live(slider({ label, min: 0, max: 1, step: 0.01, value: A.mix[k], fmt: (v) => Math.round(v * 100) + '%', onInput: (v) => A.setMix(k, v) }), 'audio:mix', () => A.mix[k]));
    return this.page_(
      section('Volume', h('div', { class: 'set-pad set-mix' }, icon('volume', 24), live(slider({ label: 'Master volume', min: 0, max: 1, step: 0.01, value: A.master, fmt: (v) => Math.round(v * 100) + '%', onInput: (v) => A.setMaster(v) }), 'audio:master', () => A.master)),
        mix('engine', 'Engine & exhaust', 'engine'), mix('comms', 'Team comms', 'headset'), mix('alerts', 'Alerts & notifications', 'bell'), mix('ui', 'System sounds', 'apps')),
      section('System sounds', this.sw('Touch sounds', 'uiSounds', 'Play a click on taps', 'wave'),
        row({ icon: 'bell', title: 'Test notification sound', onClick: () => A.uiSound('notify') }),
        row({ icon: 'flag', title: 'Test match alert', onClick: () => A.uiSound('match') })));
  }
  p_notifications(S) {
    return this.page_(
      section('General', this.sw('Heads-up notifications', 'headsUp', 'Show banners on top of apps', 'bell'), this.sw('Do not disturb', 'dnd', 'Silence notifications and banners', 'bellOff')),
      section('Per app', ...OS.packages.list().map((p) => row({ appIconName: p.icon, title: p.name, subtitle: OS.notifications.muted.has(p.id) ? 'Muted' : 'Allowed', trailing: toggle(!OS.notifications.muted.has(p.id), (v) => { OS.notifications.setMuted(p.id, !v); this._refresh(); }) }))),
      section('History', row({ icon: 'trash', title: 'Clear all notifications', subtitle: `${OS.notifications.list.length} in shade`, onClick: () => { OS.notifications.clearAll(); OS.ui.toast('Notifications cleared'); this._refresh(); } })));
  }
  p_apps(S) {
    const list = OS.packages.list();
    return this.page_(
      h('div', { class: 'set-apps-head' }, h('div', null, h('b', null, list.length), ' apps installed'), button('Get more apps', { variant: 'tonal', icon: 'store', onClick: () => OS.launch('store') })),
      section('', ...list.map((p) => row({ appIconName: p.icon, title: p.name, subtitle: `v${OS.packages.version(p.id)} · ${p.size} MB${OS.wm.isRunning(p.id) ? ' · Running' : ''}`, trailing: icon('forward', 22), onClick: () => this.appInfo(p.id) }))));
  }
  appInfo(id) {
    const p = OS.packages.get(id); if (!p) return;
    const perms = ['mic', 'location', 'camera'].map((k) => [k, OS.storage.get(`perm.${id}.${k}`, null)]).filter(([, v]) => v !== null);
    const build = () => h('div', { class: 'set-page' },
      h('div', { class: 'appinfo-head' }, appIcon(p.icon, 120), h('div', null, h('h2', null, p.name), h('div', { class: 'muted' }, `${p.dev} · v${OS.packages.version(id)}`), h('div', { class: 'dim' }, p.category))),
      h('div', { class: 'appinfo-actions' },
        button('Open', { icon: 'forward', variant: 'tonal', onClick: () => OS.launch(id) }),
        button('Force stop', { icon: 'close', variant: 'tonal', disabled: !OS.wm.isRunning(id), onClick: () => { OS.wm.close(id); OS.ui.toast(`${p.name} stopped`); rebuild(); } }),
        p.system ? null : button('Uninstall', { icon: 'trash', variant: 'danger', onClick: async () => { if (await OS.ui.confirm(`Uninstall ${p.name}?`, 'The app and its data will be removed.', 'Uninstall', true)) { OS.packages.uninstall(id); this.stack.pop(); this._syncBar(); } } })),
      section('Storage', row({ icon: 'storage', title: 'App size', trailing: `${p.size} MB` }), row({ icon: 'folder', title: 'User data', trailing: `${(JSON.stringify(Object.keys(localStorage).filter((k) => k.includes('app.' + id)).map((k) => localStorage[k])).length / 1024).toFixed(1)} KB` }),
        row({ icon: 'trash', title: 'Clear storage', subtitle: 'Delete all app data and settings', onClick: async () => { if (await OS.ui.confirm(`Clear ${p.name} data?`, 'All saved data for this app will be deleted.', 'Clear', true)) { OS.wm.close(id); OS.storage.clearPrefix('app.' + id); OS.ui.toast('Storage cleared'); rebuild(); } } })),
      section('Notifications', row({ icon: 'bell', title: 'Allow notifications', trailing: toggle(!OS.notifications.muted.has(id), (v) => OS.notifications.setMuted(id, !v)) })),
      section('Permissions', ...(perms.length ? perms.map(([k, v]) => row({ icon: { mic: 'mic', location: 'location', camera: 'camera' }[k], title: { mic: 'Microphone', location: 'Location', camera: 'Camera' }[k], subtitle: v ? 'Allowed while in use' : 'Not allowed', trailing: button('Reset', { variant: 'text', small: true, onClick: () => { OS.storage.remove(`perm.${id}.${k}`); rebuild(); } }) })) : [h('div', { class: 'set-none' }, 'No permissions requested')])),
      section('About', row({ icon: 'info', title: 'Version', trailing: OS.packages.version(id) }), row({ icon: 'download', title: 'Installed', trailing: OS.packages.installedAt?.[id] ? new Date(OS.packages.installedAt[id]).toLocaleDateString() : 'Factory' })));
    let page;
    const rebuild = () => page.replaceChildren(build());
    page = this.stack.push(build(), { title: 'App info', sub: p.name });
    this._syncBar();
  }
  p_units(S) {
    const seg = (label, key, opts, ic) => row({ icon: ic, title: label, trailing: liveSetting(segmented(opts, S.get(key), (v) => this.set(key, v)), key) });
    return this.page_(section('Units',
      seg('Speed', 'speedUnit', [{ value: 'kmh', label: 'km/h' }, { value: 'mph', label: 'mph' }], 'gauge'),
      seg('Distance', 'distUnit', [{ value: 'km', label: 'km' }, { value: 'mi', label: 'miles' }], 'route'),
      seg('Temperature', 'tempUnit', [{ value: 'c', label: '°C' }, { value: 'f', label: '°F' }], 'sun'),
      seg('Tyre pressure', 'pressureUnit', [{ value: 'psi', label: 'psi' }, { value: 'bar', label: 'bar' }, { value: 'kpa', label: 'kPa' }], 'tire')),
    section('Time & region', seg('Clock', 'clock24', [{ value: true, label: '24-hour' }, { value: false, label: '12-hour' }], 'clock'),
      seg('Region', 'language', [{ value: 'en-GB', label: 'UK' }, { value: 'en-US', label: 'US' }, { value: 'de-DE', label: 'DE' }], 'globe'),
      row({ icon: 'clock', title: 'Current time', trailing: `${S.time(new Date(), true)} · ${S.date()}` })));
  }
  p_access(S) {
    return this.page_(
      section('Vision', this.sw('High contrast text', 'highContrast', null, 'eye'), this.sw('Reduce transparency', 'reduceTransparency', 'Solid panels instead of blur', 'layers')),
      section('Interaction', this.sw('Large touch targets', 'largeTouch', 'Easier tapping while driving', 'target')),
      section('Motion', row({ icon: 'refresh', title: 'Animations', trailing: liveSetting(segmented([{ value: 'full', label: 'Full' }, { value: 'reduced', label: 'Reduced' }, { value: 'off', label: 'Off' }], S.get('animations'), (v) => this.set('animations', v)), 'animations') })));
  }
  _copy(text, what) { navigator.clipboard?.writeText(text).catch(() => {}); OS.ui.toast(`${what} copied`); }
  _miniBadge(rank, size = 120) {
    const c = h('canvas', { class: 'acc-minibadge', style: { width: size + 'px', height: size + 'px' } });
    requestAnimationFrame(() => { c._b = new RankEmblem(c, { tier: rank.tier, progress: rank.progress ?? null, interactive: false, animate: false }); });
    return c;
  }
  p_profile(S) {
    const A = OS.services.account, s = A.session;
    const nameRow = row({ icon: 'edit', title: 'Driver name', subtitle: `${S.get('driverName')} · shown in races and on the lock screen`, trailing: icon('forward', 22), onClick: async () => { const n = await OS.ui.prompt('Driver name', S.get('driverName')); if (n && n.trim()) this.set('driverName', n.trim().slice(0, 20)); this._refresh(); } });
    const security = section('Security', this.sw('Lock screen on start', 'lockScreen', 'Show the lock screen when the vehicle starts', 'lock'));
    if (!s) {
      const methods = LOGIN_METHODS.filter((m) => !m.backend && (!m.dev || S.get('developer')));
      const ost = A.stats({ scope: 'offline' });
      return this.page_(
        h('div', { class: 'profile-card acc-card acc-offline' }, avatar(S.get('driverName'), 110),
          h('div', { class: 'acc-card-main' }, h('div', { class: 'acc-kicker' }, icon('car', 16), 'Offline profile · this vehicle'), h('h2', null, S.get('driverName')),
            h('div', { class: 'muted' }, `${ost.races} offline race${ost.races === 1 ? '' : 's'} · ${ost.xp.toLocaleString()} XP · nothing leaves this vehicle`),
            h('div', { class: 'acc-rankline' }, h('b', null, ost.rank.name), h('span', null, ost.rank.next ? `${ost.rank.toNext.toLocaleString()} XP to ${ost.rank.next.name}` : 'Top rank'), button('Offline stats', { variant: 'tonal', small: true, icon: 'trophy', onClick: () => this.go('stats') }))),
          this._miniBadge(ost.rank, 130)),
        h('div', { class: 'acc-hero' }, h('div', { class: 'acc-hero-ic' }, icon('connection', 54)),
          h('div', null, h('h2', null, 'Sign in to Frontier Online'), h('p', null, 'Race online, keep your garage and paint in the cloud, and climb the ranks. Sign-in uses Epic Online Services; you can also use just your platform account.'),
            h('div', { class: 'acc-guest' }, icon('info', 18), `Playing as guest “${S.get('driverName')}” · progress stays on this vehicle`))),
        section('Sign-in method', ...methods.map((m) => {
          const off = m.id === 'persistentAuth' && !A.hasRemembered;
          return row({ icon: m.icon, title: h('span', { class: 'acc-mtitle' }, m.name, m.recommended ? h('em', null, 'Recommended') : null, off ? h('em', { class: 'off' }, 'Nothing remembered') : null),
            subtitle: h('span', null, m.desc, h('code', { class: 'acc-api' }, m.api)), trailing: icon('forward', 22), cls: off ? 'acc-disabled' : '',
            onClick: off ? () => OS.ui.toast('Sign in once with “Remember me” to use this') : () => signIn(m.id) });
        })),
        section('Other servers', row({ icon: 'connection', title: 'Connect', subtitle: 'Sign in to Photon, Amazon GameLift or a dedicated server in the browser-style Connect app', trailing: icon('forward', 22), onClick: () => OS.launch('online') })),
        section('Profile', nameRow), security,
        A.liveMode ? null : h('div', { class: 'set-sub acc-note' }, 'Demo mode: sign-in runs locally. Add an EOS client in Developer options → EOS configuration to use the live Epic sign-in page.'));
    }
    const M = LOGIN_METHODS.find((m) => m.id === s.method), st = A.stats({ scope: 'online' }), O = OS.services.online, ost = A.stats({ scope: 'offline' });
    const idRow = (t, v, ic) => row({ icon: ic, title: t, subtitle: h('code', { class: 'acc-id' }, v), trailing: icon('copy', 20), onClick: () => this._copy(v, t) });
    return this.page_(
      h('div', { class: 'profile-card acc-card' }, avatar(s.displayName, 110, 'var(--accent)'),
        h('div', { class: 'acc-card-main' }, h('div', { class: 'acc-kicker on' }, icon('globe', 16), 'Online profile'), h('h2', null, s.displayName),
          h('div', { class: 'muted' }, s.epicId ? 'Epic Games account' : `${s.linked[0] || 'Platform'} account · Connect only`, ' · ', h('span', { class: `acc-state ${A.status}` }, { online: 'Online', offline: 'Offline', signedOut: '' }[A.status])),
          h('div', { class: 'acc-rankline' }, h('b', null, st.rank.name), h('span', null, st.rank.next ? `${st.rank.toNext.toLocaleString()} XP to ${st.rank.next.name}` : 'Top rank'), button('Stats & rank', { variant: 'tonal', small: true, icon: 'trophy', onClick: () => this.go('stats') }))),
        this._miniBadge(st.rank, 130)),
      section('Epic login data',
        s.epicId ? idRow('Epic Account ID', s.epicId, 'fingerprint') : row({ icon: 'fingerprint', title: 'Epic Account ID', subtitle: 'None · signed in with Connect only' }),
        idRow('Product User ID', s.puid, 'user'),
        s.email ? row({ icon: 'send', title: 'Email', subtitle: s.email }) : null,
        row({ icon: 'globe', title: 'Country', subtitle: s.country }),
        row({ icon: 'users', title: 'Linked accounts', subtitle: s.linked.length ? s.linked.join(', ') : 'None' })),
      section('Session',
        row({ icon: M?.icon || 'lock', title: 'Login method', subtitle: h('span', null, M?.name || s.method, h('code', { class: 'acc-api' }, M?.api || '')) }),
        row({ icon: 'clock', title: 'Signed in', subtitle: `${timeAgo(s.signedInAt)}${s.refreshedAt ? ` · token refreshed ${timeAgo(s.refreshedAt)}` : ''}` }),
        row({ icon: 'timer', title: 'Access token expires in', subtitle: h('span', { dataset: { live: 'expiry' } }, '…') }),
        row({ icon: 'shield', title: 'Permissions', subtitle: s.scopes.join(' · ') }),
        row({ icon: 'fingerprint', title: 'Remember this device', subtitle: 'Sign back in automatically (EOS_LCT_PersistentAuth)', trailing: toggle(!!s.remember, (v) => A.setRemember(v)) })),
      section('Connect',
        row({ icon: 'globe', title: O?.connected ? `Connected to ${O.info.name}` : 'Not connected to a game server', subtitle: O?.connected ? `${O.region().name} · ${O.friends.filter((f) => f.friend).length} friends${O.lobby ? ` · in ${O.lobby.name}` : ''}` : 'Open Connect to pick EOS, Photon, GameLift or your own server', trailing: icon('forward', 22), onClick: () => OS.launch('online') }),
        row({ icon: 'car', title: 'Offline profile on this vehicle', subtitle: `${ost.races} offline race${ost.races === 1 ? '' : 's'} · ${ost.xp.toLocaleString()} XP · kept separately from your online career` })),
      section('Profile', nameRow),
      security,
      h('div', { class: 'acc-actions' },
        button('Switch account', { variant: 'tonal', icon: 'users', onClick: async () => { A.signOut(); } }),
        button('Sign out', { variant: 'tonal', icon: 'logout', onClick: async () => { if (await OS.ui.confirm('Sign out?', 'Online races, cloud save and rank sync stop until you sign in again.', 'Sign out')) A.signOut(); } }),
        button('Sign out and forget this device', { variant: 'text', icon: 'trash', onClick: async () => { if (await OS.ui.confirm('Forget this device?', 'Signs out and deletes the remembered sign-in, so the next sign-in needs your Epic credentials.', 'Forget', true)) A.signOut({ forget: true }); } })));
  }
  p_stats(S) {
    const A = OS.services.account, s = A.session, scope = s ? (this._scope || 'online') : 'offline', st = A.stats({ scope }), R = st.rank, online = scope === 'online';
    const f = (n) => Math.round(n).toLocaleString();
    const lap = (t) => t >= 999 ? '—' : `${Math.floor(t / 60)}:${(t % 60).toFixed(3).padStart(6, '0')}`;
    const mmss = (sec) => `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, '0')}`;
    const COL = { win: '#e6b416', podium: '#ea6c35', top5: '#2bb35c', points: '#1ea6e0', poles: '#d457b4', fastest: '#7a55e0', finish: '#5b5c61', dnf: '#e0475a' };
    const LBL = { win: 'Wins', podium: '2nd – 3rd', top5: '4th – 5th', points: 'Points', poles: 'Poles', fastest: 'Fastest laps', finish: 'Finished', dnf: 'DNF' };
    const when = (ts) => { const d = new Date(ts), today = new Date(), y = new Date(Date.now() - 86400000);
      const t = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
      return d.toDateString() === today.toDateString() ? `Today, ${t}` : d.toDateString() === y.toDateString() ? `Yesterday, ${t}` : `${d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}, ${t}`; };
    const card = (cls, ...kids) => h('div', { class: `sd-card ${cls}` }, ...kids);

    // --- profile card
    const now = new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
    const reg = A.region();
    const timeline = st.log.slice(0, 22).reverse();
    const profile = card('sd-profile',
      h('div', { class: 'sd-who' }, avatar(online ? s.displayName : S.get('driverName'), 104, online ? '#e8899a' : null),
        h('div', null, h('h2', null, online ? s.displayName : S.get('driverName')), h('div', { class: 'sd-mail' }, online ? (s.email || `${s.linked[0] || 'Platform'} account`) : s ? 'Offline career · races without online services' : 'Guest driver · not signed in')),
        s ? segmented([{ value: 'online', label: 'Online' }, { value: 'offline', label: 'Offline' }], scope, (v) => { this._scope = v; this._refresh(); }, 'sd-scope') : null),
      h('div', { class: 'sd-facts' },
        online ? h('div', { class: 'sd-fact' }, h('span', { class: 'sd-logo epic' }, 'E'), h('b', null, s.epicId ? 'Epic Games' : (s.linked[0] || 'Connect')))
          : h('div', { class: 'sd-fact' }, h('span', { class: 'sd-logo local' }, icon('car', 18)), h('b', null, 'Offline profile'), h('span', null, ' · this vehicle')),
        h('div', { class: 'sd-fact' }, icon('location', 26), h('b', { dataset: { live: 'clock' } }, now), h('span', null, online ? ` in ${reg.name}, ${s.country}` : ' local time')),
        h('div', { class: 'sd-fact' }, icon('trophy', 26), h('b', null, f(st.xp)), h('span', null, ` XP · ${R.name}`))),
      timeline.length ? h('div', { class: 'sd-pills', title: 'Last races, oldest → newest' }, ...timeline.map((r) => h('i', { class: r.dur < 230 ? 'dot' : '', style: { flexGrow: r.dur < 230 ? 0 : Math.round(r.dur / 60), background: COL[r.cls] }, title: `${r.map} · ${r.dnf ? 'DNF' : `P${r.position}`}` })))
        : h('div', { class: 'sd-empty' }, online ? 'No races yet' : s ? 'No offline races on this vehicle yet' : h('span', null, 'No offline races yet · ', button('Sign in for your online career', { small: true, variant: 'tonal', icon: 'person', onClick: () => this.go('profile') }))));

    // --- sessions card (filtered by the selected stat card)
    const filt = this._sdSel || 'podium';
    const pick = { win: (r) => r.position === 1 && !r.dnf, podium: (r) => r.position <= 3 && !r.dnf, sr: () => true }[filt];
    const last = st.log[0], rows = st.log.filter(pick).slice(0, 3);
    const sessions = card('sd-sessions',
      h('div', { class: 'sd-h' }, 'Last race'),
      last ? h('div', { class: 'sd-line' }, icon('globe', 26), h('span', null, `${last.map} · ${last.mode}`), h('em', null, `${timeAgo(last.ts)} ago`)) : h('div', { class: 'sd-line muted' }, 'No races yet'),
      h('div', { class: 'sd-h' }, { win: 'Last wins', podium: 'Last podiums', sr: 'Last sessions' }[filt]),
      ...(rows.length ? rows.map((r) => h('div', { class: 'sd-line sd-sess' }, h('span', { class: 'sd-play' }, icon('play', 14)), h('span', null, when(r.ts)),
        h('em', null, `${r.dnf ? 'DNF' : `P${r.position} of ${r.of}`} • ${mmss(r.dur)}`))) : [h('div', { class: 'sd-line muted' }, 'Nothing here yet')]));

    // --- legend
    const B = st.breakdown;
    const legend = card('sd-legend', ...['win', 'podium', 'top5', 'points', 'poles', 'fastest', 'finish', 'dnf'].map((k) =>
      h('div', { class: 'sd-leg' }, h('i', { style: { background: COL[k] } }), h('span', null, LBL[k]), h('b', null, f(B[k] || 0)))));

    // --- stat cards
    const spark = (vals) => { const m = Math.max(1, ...vals); return h('div', { class: 'sd-spark' }, ...vals.map((v, i) => h('i', { style: { height: `${Math.max(12, (v / m) * 100)}%`, opacity: 0.35 + (i / vals.length) * 0.65 } }))); };
    const recent = st.log.slice(0, 9).reverse();
    const stat = (id, label, color, delta, big, sub, vals) => h('button', { class: `sd-stat ${filt === id ? 'on' : ''}`, onClick: () => { this._sdSel = id; this._refresh(); } },
      h('div', { class: 'sd-stat-t' }, h('i', { style: { background: color } }), label),
      h('div', { class: `sd-delta ${delta < 0 ? 'neg' : ''}` }, `${delta < 0 ? '−' : '+'}${Math.abs(delta)}`),
      h('b', null, big), h('div', { class: 'sd-stat-f' }, h('span', null, sub), spark(vals)));
    const stats = [
      stat('win', 'Wins', COL.win, st.week.wins, f(st.wins), `${(st.winRate * 100).toFixed(1)}%`, recent.map((r) => (r.position === 1 ? 3 : 1))),
      stat('podium', 'Podiums', COL.podium, st.week.podiums, f(st.podiums), `${st.races ? ((st.podiums / st.races) * 100).toFixed(0) : 0}%`, recent.map((r) => Math.max(1, (r.of || 8) - r.position + 1))),
      stat('sr', 'Safety rating', COL.points, st.week.sr, f(st.rating), 'SR', recent.map((r) => Math.max(1, 20 + (r.delta || 0)))),
    ];

    // --- rank: big layered emblem + XP meter + a strip of all eight emblems to preview
    const canvas = h('canvas', { class: 'sd-badge' }), xpc = h('canvas', { class: 'sd-xpm' });
    const rname = h('b', { class: 'sd-rank-n' }), rsub = h('span', { class: 'sd-rank-s' }), xpt = h('span', { class: 'sd-xpt' }), ename = h('span', { class: 'sd-ename' }), eblurb = h('p', { class: 'sd-eblurb' });
    const bar = h('i'), strip = h('div', { class: 'sd-tiers' });
    const show = (tier) => {
      this._shown = tier; const t = tier ?? R.tier;
      this._badge?.set({ tier: t, progress: tier == null ? R.progress : t < R.tier ? 1 : t === R.tier ? R.progress : 0 });
      this._xpm?.set({ tier: t, progress: tier == null ? R.progress : 0 });
      rname.textContent = RANKS[t].name; ename.textContent = `${EMBLEMS[t].name} emblem${tier == null ? '' : ' · preview'}`; eblurb.textContent = EMBLEMS[t].blurb;
      xpt.textContent = tier == null ? (R.next ? `${f(st.xp - RANKS[R.tier].xp)} / ${f(R.next.xp - RANKS[R.tier].xp)} XP` : `${f(st.xp)} XP`) : `From ${f(RANKS[t].xp)} XP`;
      rsub.textContent = tier == null ? (R.next ? `${f(R.toNext)} XP to ${R.next.name}` : 'Top rank reached') : t <= R.tier ? 'Unlocked' : `${f(RANKS[t].xp - st.xp)} XP to go`;
      bar.style.width = `${(tier == null ? R.progress : t <= R.tier ? 1 : 0) * 100}%`;
      [...strip.children].forEach((d, i) => { d.classList.toggle('on', i === t); d.classList.toggle('done', i <= R.tier); });
    };
    strip.append(...RANKS.map((r, i) => {
      const c = h('canvas', { class: 'sd-tier-em' });
      requestAnimationFrame(() => { if (c.isConnected) new RankEmblem(c, { tier: i, progress: i < R.tier ? 1 : i === R.tier ? R.progress : 0, interactive: false, animate: false, time: 3 + i }); });
      return h('button', { title: r.name, onClick: () => show(i === R.tier ? null : i) }, c, h('b', null, r.name), h('span', null, i <= R.tier ? 'Unlocked' : `${(r.xp / 1000).toFixed(r.xp % 1000 ? 1 : 0)}k XP`));
    }));
    requestAnimationFrame(() => { this._badge?.destroy(); this._xpm?.destroy(); this._badge = new RankEmblem(canvas, { tier: R.tier, progress: R.progress }); this._xpm = new XpMeter(xpc, { tier: R.tier, progress: R.progress, interactive: false }); show(null); });
    const rank = card('sd-rank',
      h('div', { class: 'sd-badge-wrap' }, canvas, h('div', { class: 'sd-hint' }, 'Drag to rotate · double-click to reset'),
        h('button', { class: 'sd-sim', title: 'Play this rank from level 0 to 100', onClick: (e) => {
          // simulate XP: run the shown rank from level 0 → 100 (colour, progress ring and number), then go back
          const b = this._badge; if (!b || this._simRaf) return; const t0 = performance.now(), btn = e.currentTarget; btn.classList.add('on');
          const step = (now) => { const k = (now - t0) / 7000; if (k < 1.12 && b.canvas.isConnected) { b.set({ progress: Math.min(1, k) }); this._simRaf = requestAnimationFrame(step); } else { this._simRaf = 0; btn.classList.remove('on'); show(this._shown ?? null); } };
          this._simRaf = requestAnimationFrame(step);
        } }, icon('play', 14), 'Simulate level-up')),
      h('div', { class: 'sd-rank-info' },
        h('div', { class: 'sd-rank-h' }, h('span', { class: 'sd-logo rk' }, icon('trophy', 18)), h('b', null, online ? 'Driver rank' : 'Offline rank'), ename),
        rname, eblurb,
        h('div', { class: 'sd-xprow' }, xpc, h('div', null, h('span', { class: 'sd-xpl' }, 'XP in this rank'), xpt, h('div', { class: 'sd-xp' }, bar), rsub)),
        online ? null : h('div', { class: 'sd-goonline' }, icon('globe', 20), h('span', null, s ? 'Offline races stay on this vehicle and never count towards your online rank.' : 'This is your offline profile. Sign in to start an online career and climb the online ranks.'),
          s ? button('Online career', { small: true, variant: 'tonal', onClick: () => { this._scope = 'online'; this._refresh(); } }) : button('Sign in', { small: true, icon: 'person', onClick: () => this.go('profile') })),
        strip));

    // --- career card
    const kv = (ic, label, v) => h('div', { class: 'sd-kv' }, icon(ic, 24), h('div', null, h('b', null, v), h('span', null, label)));
    const career = card('sd-career', h('div', { class: 'sd-card-h' }, icon('flag', 22), h('b', null, 'Career')),
      h('div', { class: 'sd-kvs' }, kv('flag', 'Races', f(st.races)), kv('route', 'Distance', S.dist(st.km * 1000)), kv('clock', 'Time driven', `${f(st.hours)} h`),
        kv('gauge', 'Top speed', S.speed(st.topSpeed)), kv('timer', 'Best lap', lap(st.best)), kv('fire', 'Win streak', f(st.streak))));
    const energy = OS.services.energy;
    const garage = card('sd-career', h('div', { class: 'sd-card-h' }, icon('car', 22), h('b', null, OS.services.vehicle.config.name || 'Vehicle'), h('button', { class: 'sd-more', onClick: () => OS.launch('energy') }, 'Energy', icon('forward', 16))),
      h('div', { class: 'sd-kvs' }, kv('bolt', 'Powertrain', energy ? energy.spec.name : '—'), kv(energy?.hasTank ? 'fuel' : 'battery', energy?.hasTank ? 'Fuel' : 'Charge', `${Math.round((energy?.level ?? 0.8) * 100)}%`),
        kv('route', 'Range', S.dist((energy?.range().total ?? 400) * 1000)), kv('gauge', 'Odometer', S.dist(OS.services.vehicle.telemetry.odometer * 1000))));

    return h('div', { class: 'set-page wide sd' },
      h('div', { class: 'sd-row2' }, profile, sessions),
      rank,
      h('div', { class: 'sd-mid' }, legend, ...stats),
      h('div', { class: 'sd-row2' }, career, garage));
  }
  p_system(S) {
    let taps = 0;
    return this.page_(
      h('div', { class: 'about-card' }, h('div', { class: 'about-logo' }, 'FRONTIER'), h('div', { class: 'muted' }, `${OS.name} ${OS.version}`)),
      section('About', row({ icon: 'info', title: 'OS version', trailing: OS.version }),
        row({ icon: 'code', title: 'Build number', subtitle: OS.build, onClick: () => { if (S.get('developer')) { OS.ui.toast('You are already a developer'); return; } taps++; if (taps >= 7) { this.set('developer', true); OS.ui.toast('You are now a developer!'); this._renderRail(); } else if (taps >= 3) OS.ui.toast(`${7 - taps} steps away from being a developer`); } }),
        row({ icon: 'chip', title: 'Graphics', trailing: `${gpuInfo.backend}${gpuInfo.vendor ? ' · ' + gpuInfo.vendor : ''}` }),
        row({ icon: 'storage', title: 'Storage used', trailing: `${(JSON.stringify(localStorage).length / 1024).toFixed(0)} KB` }),
        row({ icon: 'car', title: 'Vehicle', trailing: OS.services.vehicle.config.name })),
      section('Updates', row({ icon: 'update', title: 'System update', subtitle: 'Your system is up to date', onClick: () => OS.ui.toast('Checking for updates… System is up to date') }),
        row({ icon: 'store', title: 'App updates', subtitle: `${OS.packages.updates().length} available`, trailing: icon('forward', 22), onClick: () => OS.launch('store', { tab: 'updates' }) })),
      section('Reset', row({ icon: 'refresh', title: 'Reset settings', subtitle: 'Restore display, sound and style defaults', onClick: async () => { if (await OS.ui.confirm('Reset all settings?', 'Theme, fonts, units and other preferences will return to defaults.', 'Reset', true)) { OS.settings.reset(); this._refresh(); } } }),
        row({ icon: 'trash', title: 'Factory reset', subtitle: 'Erase all data, apps and layouts', cls: 'danger-row', onClick: async () => { if (await OS.ui.confirm('Factory reset?', 'Everything will be erased and the system will restart.', 'Erase everything', true)) { OS.storage.wipe(); location.reload(); } } })));
  }
  /** EOS client used for live web sign-in (empty client = demo mode). */
  _eosRows() {
    const A = OS.services.account, c = A.cfg;
    const field = (k, label, ph) => row({ icon: 'code', title: label, subtitle: c[k] ? h('code', { class: 'acc-id' }, c[k]) : ph, trailing: icon('edit', 20), onClick: async () => { const v = await OS.ui.prompt(label, c[k] || '', ph); if (v !== null) { A.setConfig({ [k]: v.trim() }); this.go('dev'); } } });
    return [row({ icon: 'info', title: A.liveMode ? 'Live sign-in' : 'Demo mode', subtitle: A.liveMode ? 'Epic Games account (web) opens the real Epic page' : 'Set a client ID and token endpoint to use the real Epic sign-in page' }),
      field('productId', 'Product ID', 'From the Epic Developer Portal'), field('sandboxId', 'Sandbox ID', 'e.g. the Dev sandbox'), field('deploymentId', 'Deployment ID', 'Deployment for the sandbox'),
      field('clientId', 'Client ID', 'Client with the “GameClient” policy'), field('redirectUri', 'Redirect URI', 'auth/epic-callback.html on this host'), field('tokenEndpoint', 'Token endpoint', 'Your backend: exchanges the code with the client secret')];
  }
  /** Fixed exchange rates (value of one coin in Credits) — editable here only. */
  _rateRows() {
    const W = OS.services.wallet;
    return COINS.filter((c) => c.id !== 'CR').map((c) => row({ title: `${c.name} (${c.id})`, subtitle: `${W.isDefault(c.id) ? 'Default' : 'Edited'} · ${c.use}`,
      trailing: h('span', { style: { display: 'flex', alignItems: 'center', gap: '12px' } }, h('b', { style: { fontWeight: 500, fontVariantNumeric: 'tabular-nums' } }, `${W.price(c.id)} CR`), h('span', { html: coinSvg(c.id, 32), style: { display: 'flex' } })),
      onClick: async () => {
        const v = await OS.ui.prompt(`1 ${c.id} = ? CR`, String(W.price(c.id)), String(c.price));
        if (v == null) return;
        const n = parseFloat(String(v).replace(',', '.'));
        if (!(n > 0)) { OS.ui.toast('Enter a number above 0'); return; }
        W.setPrice(c.id, n); OS.ui.toast(`${c.name} set to ${n} CR`); this.go('dev');
      } }));
  }
  p_dev(S) {
    return this.page_(
      section('Developer options', this.sw('Developer mode', 'developer', null, 'code')),
      section('Rendering', row({ icon: 'chip', title: 'Renderer', subtitle: 'Takes effect after restart', trailing: liveSetting(segmented([{ value: 'auto', label: 'Auto' }, { value: 'canvas', label: 'Canvas2D' }], S.get('renderer'), (v) => this.set('renderer', v)), 'renderer') }),
        this.sw('Show FPS counter', 'showFps', null, 'gauge'), this.sw('Show layout bounds', 'layoutBounds', null, 'grid'), this.sw('Show touches', 'showTouches', null, 'target')),
      section('Animation', h('div', { class: 'set-pad' }, liveSetting(slider({ label: 'Animation scale', min: 0.5, max: 3, step: 0.5, value: S.get('animScale'), fmt: (v) => v + '×', onChange: (v) => this.set('animScale', v) }), 'animScale'))),
      section('EOS configuration', ...this._eosRows()),
      section('Exchange rates', ...this._rateRows(),
        row({ icon: 'refresh', title: 'Restore default rates', subtitle: 'Back to the values built into the Exchange', onClick: () => { OS.services.wallet.resetPrices(); OS.ui.toast('Exchange rates restored'); this.go('dev'); } })),
      section('Simulation', row({ icon: 'flag', title: 'Trigger matchmaking', subtitle: 'Start a ranked search', onClick: () => OS.services.match.find('ranked') }),
        row({ icon: 'bell', title: 'Post test notification', onClick: () => OS.notifications.post({ app: 'settings', title: 'Test notification', text: 'This is a test from developer options', action: { app: 'settings', intent: { page: 'dev' } } }) }),
        row({ icon: 'refresh', title: 'Restart system UI', onClick: () => location.reload() })));
  }
}
