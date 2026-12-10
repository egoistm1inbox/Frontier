// Frontier OS boot sequence. Order matters: core → UI overlays → services → shell.
import { loadIntegrator } from './gfx/integratorMesh.js';
import { OS } from './os/system.js';
import { Settings, WALLPAPERS } from './os/settings.js';
import { PackageManager } from './os/packages.js';
import { Overlay } from './os/overlay.js';
import { NotificationManager, Shade } from './os/notifications.js';
import { WindowManager } from './os/wm.js';
import { Launcher } from './os/launcher.js';
import { StatusBar, NavBar } from './os/bars.js';
import { installRipple, h, icon } from './os/ui.js';
import { AudioService } from './services/audio.js';
import { VehicleService } from './services/vehicle.js';
import { MatchService } from './services/match.js';
import { CommsService } from './services/comms.js';
import { NavService } from './services/nav.js';
import { FeedService } from './services/feed.js';
import { MarketService } from './services/market.js';
import { GalleryService } from './services/gallery.js';
import { ClusterService } from './services/clusters.js';
import { ContactsService } from './services/contacts.js';
import { LightingService } from './services/lighting.js';
import { WalletService } from './services/wallet.js';
import { XsollaService } from './services/xsolla.js';
import { FinanceService } from './services/finance.js';
import { VehicleStage } from './gfx/vehicleStage.js';
import { Wallpaper } from './gfx/wallpaper.js';
import { setRendererPreference, getGPU, gpuInfo } from './gfx/gpu.js';
import { AccountService } from './services/account.js';
import { EnergyService } from './services/energy.js';
import { OnlineService } from './services/online.js';
import { installScreensaver } from './os/screensaver.js';
import { sceneById, sceneLayer } from './services/scenes.js';

const $ = (id) => document.getElementById(id);
const bootBar = document.querySelector('#boot .boot-bar i');
const bootSub = document.querySelector('#boot .boot-sub');
const step = (p, msg) => { bootBar.style.width = p + '%'; bootSub.textContent = msg; };

function fitStage() {
  const stage = $('stage');
  const k = Math.min(window.innerWidth / 1920, window.innerHeight / 1080);
  OS.scale = k;
  stage.style.transform = `scale(${k})`;
  stage.style.left = (window.innerWidth - 1920 * k) / 2 + 'px';
  stage.style.top = (window.innerHeight - 1080 * k) / 2 + 'px';
}

async function boot() {
  OS.stage = $('stage');
  fitStage(); window.addEventListener('resize', fitStage);
  const params = new URLSearchParams(location.search);
  if (params.has('reset')) OS.storage.wipe();

  step(10, 'Loading settings…');
  OS.settings = new Settings();
  const rp = params.get('gpu') === '0' ? 'canvas' : OS.settings.get('renderer');
  setRendererPreference(rp === 'auto' ? null : rp);
  OS.packages = new PackageManager();
  OS.audio = new AudioService();

  step(25, 'Starting system UI…');
  OS.ui = new Overlay($('overlay'));
  OS.notifications = new NotificationManager($('headsup'));

  step(45, 'Starting vehicle services…');
  OS.services.vehicle = new VehicleService();
  OS.services.energy = new EnergyService();
  OS.services.match = new MatchService();
  OS.services.comms = new CommsService();
  OS.services.nav = new NavService();
  OS.services.feed = new FeedService();
  OS.services.market = new MarketService();
  OS.services.gallery = new GalleryService();
  OS.services.clusters = new ClusterService();
  OS.services.contacts = new ContactsService();
  OS.services.wallet = new WalletService();
  OS.services.xsolla = new XsollaService();
  OS.services.finance = new FinanceService();
  OS.services.lighting = new LightingService();
  OS.services.account = new AccountService();
  OS.services.online = new OnlineService();

  step(65, 'Starting window manager…');
  OS.wm = new WindowManager($('layer'), $('ov-ui'));
  OS.shade = new Shade($('shade'));
  step(75, 'Starting launcher…');
  OS.launcher = new Launcher($('home'), $('drawer'));
  OS.statusBar = new StatusBar($('statusbar'));
  OS.navBar = new NavBar($('navbar'));

  step(88, 'Initialising graphics…');
  await Promise.all([getGPU(), loadIntegrator()]);
  const wp = new Wallpaper($('wallpaper'));
  OS.wallpaper = wp;
  // Vehicle wallpaper: the car in 3D behind the home clock (created on demand, paused under apps / lock).
  let vstage = null;
  const homeVisible = () => !OS.launcher.behind && !document.body.classList.contains('locked') && !document.body.classList.contains('saver');
  const syncStage = () => { if (!vstage) return; homeVisible() ? vstage.start() : vstage.stop(); };
  OS.homeStage = () => vstage;
  // Live scene wallpaper (a Marketplace scene, services/scenes.js): an iframe behind the home clock, asleep while covered.
  let sceneEl = null;
  const syncScene = () => { if (sceneEl) sceneEl.sleep(!homeVisible()); };
  const applyWall = () => {
    const s = OS.settings, w = WALLPAPERS.find((x) => x.id === s.get('wallpaper')) || WALLPAPERS[0];
    const canvas = $('wallpaper');
    const photo = s.get('wallpaperPhoto');
    const vehicle = s.get('homeWall') === 'vehicle';
    const scene = s.get('homeWall') === 'scene' && OS.services.market.isOwned(s.get('homeScene')) ? sceneById(s.get('homeScene')) : null;
    OS.stage.classList.toggle('scene-wall-on', !!scene);
    if (!scene && sceneEl) { sceneEl.remove(); sceneEl = null; }
    if (scene) {
      wp.plain = true; wp.stop(); canvas.style.display = 'none';
      if (vstage) { vstage.destroy(); vstage = null; }
      OS.stage.classList.remove('vehicle-wall', 'photo-wall'); OS.stage.style.setProperty('--wall', '#000');
      if (sceneEl?.dataset.scene !== scene.id) { sceneEl?.remove(); sceneEl = sceneLayer(scene, 'home'); canvas.after(sceneEl); }
      sceneEl.style.setProperty('--scene-op', String(Math.min(1, s.get('wallpaperDim'))));
      syncScene();
      return;
    }
    OS.stage.classList.toggle('vehicle-wall', vehicle);
    if (vehicle) {
      wp.plain = true; wp.stop(); canvas.style.display = 'none';
      OS.stage.style.setProperty('--wall', '#000'); OS.stage.classList.remove('photo-wall');
      OS.stage.style.setProperty('--wall-dim', String(Math.min(1, s.get('wallpaperDim'))));
      if (!vstage) { vstage = new VehicleStage(OS.stage, { cls: 'home', lift: 0.35 }); canvas.after(vstage.el); }
      vstage.el.style.opacity = String(Math.min(1, s.get('wallpaperDim')));
      syncStage();
      return;
    }
    if (vstage) { vstage.destroy(); vstage = null; }
    if (photo || w.css) {
      // Static wallpaper (solid colour or a Gallery photo): painted by CSS, GPU loop fully stopped.
      wp.plain = true; wp.stop(); canvas.style.display = 'none';
      OS.stage.style.setProperty('--wall-dim', String(Math.min(1, s.get('wallpaperDim'))));
      const tok = (applyWall.tok = (applyWall.tok || 0) + 1);
      if (!photo) { OS.stage.style.setProperty('--wall', w.css); OS.stage.classList.remove('photo-wall'); return; }
      OS.services.gallery.url(photo).then((u) => {
        if (tok !== applyWall.tok) return; // a newer change won
        if (!u) { OS.stage.style.setProperty('--wall', w.css || '#141517'); OS.stage.classList.remove('photo-wall'); return; }
        OS.stage.style.setProperty('--wall', `#000 url("${u}") center / cover no-repeat`);
        OS.stage.classList.add('photo-wall');
      });
    } else {
      wp.plain = false; canvas.style.display = '';
      OS.stage.style.setProperty('--wall', '#000');
      wp.configure({ mode: w.mode, accent: s.get('accent'), accent2: s.get('accent2'), bg: s.get('theme') === 'day' ? '#c9ced8' : '#000000', dim: s.get('wallpaperDim'), live: s.get('liveWallpaper') });
      if (!OS.launcher.behind) wp.start();
    }
  };
  OS.bus.on('settings', (k) => { if (!k || 'wallpaper' in k || 'homeWall' in k || 'homeScene' in k || 'ecoMode' in k || 'wallpaperPhoto' in k || 'wallpaperDim' in k || 'theme' in k || 'accent' in k || Object.keys(k).length > 3) applyWall(); }); applyWall();
  OS.bus.on('gallery:changed', applyWall);
  OS.bus.on('launcher:visible', (v) => (!wp.plain && (v || OS.wm.mode === 'overview') ? wp.start() : wp.stop()));
  OS.bus.on('launcher:visible', syncStage); OS.bus.on('lock:changed', syncStage); OS.bus.on('saver:changed', syncStage);
  OS.bus.on('launcher:visible', syncScene); OS.bus.on('lock:changed', syncScene); OS.bus.on('saver:changed', syncScene);
  OS.bus.on('market:changed', (e) => { if (e?.kind === 'scene' || e?.action === 'reset') applyWall(); });
  OS.bus.on('saver:changed', (on) => (on ? wp.stop() : !wp.plain && !OS.launcher.behind && wp.start()));
  if (!wp.plain) wp.start();

  installRipple(OS.stage);
  installKeys();
  installDevOverlays();
  // bars take the app/theme colours over apps and over the full-screen app grid; transparent over the wallpaper
  let wmMode = 'home', gridOpen = false;
  const syncBars = () => { const on = wmMode === 'app' || gridOpen; $('statusbar').classList.toggle('on-app', on); $('navbar').classList.toggle('on-app', on); };
  OS.bus.on('wm:changed', ({ mode }) => { wmMode = mode; syncBars(); });
  OS.bus.on('launcher:grid', (open) => { gridOpen = !!open; syncBars(); });

  step(100, 'Ready');
  setTimeout(() => $('boot').classList.add('gone'), 250);
  setTimeout(() => $('boot').remove(), 1000);
  OS.lock = showLock;
  installScreensaver();
  if (OS.settings.get('lockScreen') && !params.has('nolock')) showLock();
  else welcome();
  console.info(`[Frontier] ${OS.version} (${OS.build}) booted · renderer ${gpuInfo.backend}`);
}

function welcome() {
  if (OS.storage.get('welcomed', false)) return;
  OS.storage.set('welcomed', true);
  setTimeout(() => OS.notifications.post({ app: 'settings', title: 'Welcome to Frontier OS', text: 'Swipe up for all apps · pull down for quick settings · long-press icons to rearrange', action: { app: 'settings' } }), 1500);
  setTimeout(() => { const ups = OS.packages.updates(); if (ups.length) OS.notifications.post({ app: 'store', title: `${ups.length} app update${ups.length > 1 ? 's' : ''} available`, text: ups.map((p) => p.name).join(' and '), action: { app: 'store', intent: { tab: 'apps' } } }); }, 7000);
}

function showLock() {
  if (document.getElementById('lock')) return;
  const s = OS.settings, T = OS.services.vehicle.telemetry;
  const time = h('div', { class: 'lk-time' }), date = h('div', { class: 'lk-date' });
  const notifs = h('div', { class: 'lk-notifs' });
  const lock = h('div', { id: 'lock' },
    h('div', { class: 'lk-brand' }, icon('car', 26), 'Frontier'),
    time, date,
    h('div', { class: 'lk-car' }, h('span', null, icon('bolt', 26), `${Math.round(T.charge)}%`), h('span', null, icon('route', 26), s.dist(T.range * 1000)), h('span', null, icon('sun', 26), s.temp(T.outsideTemp)), h('span', null, icon('drivetrain', 26), OS.services.vehicle.config.drivetrain.layout)),
    notifs,
    h('div', { class: 'lk-hint' }, h('span', { html: '<svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M6 15l6-6 6 6"/></svg>' }), 'Swipe up or tap to unlock'));
  // lock wallpaper: 'vehicle' · 'image' (lockPhoto) · 'scene' (lockScene) · 'home' (same as the home screen)
  const lw = s.get('lockWall'), lp = s.get('lockPhoto'), M = OS.services.market;
  const owned = (id) => (M.isOwned(id) ? sceneById(id) : null);
  const homeScene = s.get('homeWall') === 'scene' ? owned(s.get('homeScene')) : null;
  const lockScene = lw === 'scene' ? owned(s.get('lockScene')) : lw === 'home' || !lw ? homeScene : null;
  const mode = lockScene ? 'scene' : lw === 'vehicle' || lw === 'image' ? lw : s.get('homeWall') === 'vehicle' ? 'vehicle' : lp ? 'image' : 'home';
  let stage = null;
  if (mode === 'scene') { lock.prepend(sceneLayer(lockScene, 'lock')); lock.classList.add('lk-scene'); }
  else if (mode === 'vehicle') { stage = new VehicleStage(lock, { cls: 'lock', lift: 0.55, dark: true }); lock.classList.add('lk-vehicle'); }
  else if (mode === 'image' && lp) OS.services.gallery.url(lp).then((u) => { if (u) lock.prepend(h('img', { class: 'lk-bg', src: u, alt: '' })); });
  OS.stage.append(lock);
  document.body.classList.add('locked');
  OS.bus.emit('lock:changed', true);
  stage?.start();
  const tick = () => { time.textContent = s.time().replace(/ (AM|PM)/, ''); date.textContent = s.date(); };
  tick(); const t = setInterval(tick, 1000);
  let y0 = null, done = false;
  const unlock = () => {
    if (done) return; done = true; clearInterval(t);
    lock.style.transform = ''; lock.classList.add('gone'); OS.audio.uiSound('unlock');
    document.body.classList.remove('locked');
    OS.bus.emit('lock:changed', false);
    setTimeout(() => { stage?.destroy(); lock.remove(); }, 600); welcome();
  };
  lock.addEventListener('pointerdown', (e) => { y0 = e.clientY; lock.style.transition = 'none'; });
  lock.addEventListener('pointermove', (e) => { if (y0 == null) return; const dy = Math.min(0, (e.clientY - y0) / OS.scale); lock.style.transform = `translateY(${dy}px)`; document.body.classList.toggle('locked', dy > -8); lock.style.opacity = String(1 + dy / 700); });
  lock.addEventListener('pointerup', (e) => {
    if (y0 == null) return; const dy = (e.clientY - y0) / OS.scale; y0 = null; lock.style.transition = '';
    if (dy < -160 || Math.abs(dy) < 8) unlock(); else { lock.style.transform = ''; lock.style.opacity = ''; document.body.classList.add('locked'); }
  });
  OS.bus.on('notifications:changed', () => { if (done) return; notifs.replaceChildren(...OS.notifications.list.slice(0, 3).map((n) => h('div', { class: 'lk-notif' }, icon('bell', 22), h('b', null, n.title)))); });
}

function installKeys() {
  window.addEventListener('keydown', (e) => {
    if (e.target.matches?.('input, textarea')) { if (e.key === 'Escape') e.target.blur(); return; }
    if (e.key === 'Escape' || e.key === 'Backspace') { e.preventDefault(); OS.wm.back(); }
    else if (e.key === 'Home' || (e.key === 'h' && e.altKey)) { OS.shade.close(); OS.launcher.closeDrawer(); OS.wm.home(); }
    else if (e.key === 'F3' || (e.key === 'r' && e.altKey)) { OS.wm.toggleOverview(); }
    else if (e.key === 'F2') OS.shade.toggle();
    else if (e.key === ' ' && !e.repeat && !OS.wm.fg) { OS.services.comms.startTransmit(); }
    else if (e.key === 'ArrowRight' && !OS.wm.fg) OS.launcher.goPage(OS.launcher.page + 1);
    else if (e.key === 'ArrowLeft' && !OS.wm.fg) OS.launcher.goPage(OS.launcher.page - 1);
  });
  window.addEventListener('keyup', (e) => { if (e.key === ' ' && OS.services.comms.transmitting === 'ptt') OS.services.comms.stopTransmit(); });
}

function installDevOverlays() {
  let fpsEl = null, raf = 0;
  const fps = () => {
    if (OS.settings.get('showFps')) {
      if (!fpsEl) { fpsEl = h('div', { class: 'fps' }); OS.stage.append(fpsEl); let n = 0, t0 = performance.now(); const loop = (t) => { n++; if (t - t0 > 500) { fpsEl.textContent = `${Math.round(n * 1000 / (t - t0))} fps · ${gpuInfo.backend}`; n = 0; t0 = t; } raf = requestAnimationFrame(loop); }; raf = requestAnimationFrame(loop); }
    } else if (fpsEl) { cancelAnimationFrame(raf); fpsEl.remove(); fpsEl = null; }
  };
  OS.bus.on('settings', fps); fps();
  OS.stage.addEventListener('pointerdown', (e) => {
    if (!OS.settings.get('showTouches')) return;
    const r = OS.stage.getBoundingClientRect();
    const d = h('div', { class: 'touch-dot', style: { left: (e.clientX - r.left) / OS.scale + 'px', top: (e.clientY - r.top) / OS.scale + 'px' } });
    OS.stage.append(d); setTimeout(() => d.remove(), 350);
  }, { capture: true });
}

boot().catch((e) => { console.error(e.stack || e); bootSub.textContent = 'Boot failed: ' + e.message; });
