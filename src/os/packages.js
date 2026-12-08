// Package manager: app catalog, install state, updates. Apps are lazy-loaded ES modules.
import { OS } from './system.js';

export const CATALOG = [
  { id: 'store', name: 'Marketplace', icon: 'store', category: 'Tools', system: true, version: '41.2.0', size: 22, rating: 4.4, reviews: 9022, downloads: '100M+', dev: 'Frontier Systems', tagline: 'Games, magazines, themes and liveries', desc: 'Buy games, magazines, theme packs and liveries with your credits, and keep your apps up to date.', color: '#e3142d', load: () => import('../apps/store.js') },
  { id: 'configurator', name: 'Tune', icon: 'configurator', category: 'Vehicle', system: true, version: '1.8.0', size: 140, rating: 4.9, reviews: 31004, downloads: '10M+', dev: 'Frontier Motorsport', tagline: 'Tune suspension, drivetrain and gearbox', desc: 'Tune is the full vehicle setup bench with live X-ray visualisation: ride height, springs, dampers, anti-roll bars, camber, drivetrain layout and torque split, differential, automatic or manual gearbox with editable ratios, tyres, brakes, aero and engine maps.', color: '#0f2a30', load: () => import('../apps/configurator.js') },
  { id: 'paint', name: 'Paint', icon: 'paint', category: 'Vehicle', system: true, version: '2.2.0', size: 96, rating: 4.8, reviews: 22118, downloads: '10M+', dev: 'Frontier Motorsport', tagline: 'Colours, finishes and liveries', desc: 'Paint every zone of your vehicle — body, roof, aero, rims and calipers — with gloss, metallic, pearl, satin, matte, chrome or carbon finishes. Add racing liveries and save looks to your garage.', color: '#2d7dff', load: () => import('../apps/paint.js') },
  { id: 'radio', name: 'Team Radio', icon: 'radio', category: 'Communication', system: true, version: '4.0.1', size: 31, rating: 4.5, reviews: 15530, downloads: '10M+', dev: 'Frontier Systems', tagline: 'Push-to-talk comms with your squad', desc: 'Low-latency voice comms between players. Channels, push-to-talk or voice activation, per-player volume, quick callouts and a full transmission log.', color: '#5866a0', load: () => import('../apps/radio.js') },
  { id: 'settings', name: 'Settings', icon: 'settings', category: 'Tools', system: true, version: '1.0', size: 18, rating: 4.3, reviews: 3120, downloads: '100M+', dev: 'Frontier Systems', tagline: 'System settings', desc: 'Display, theme, fonts, sounds, units, apps and developer options.', color: '#6e717b', load: () => import('../apps/settings.js') },
  { id: 'gallery', name: 'Gallery', icon: 'gallery', category: 'Tools', system: true, version: '1.0.0', size: 12, rating: 4.6, reviews: 4210, downloads: '50M+', dev: 'Frontier Systems', tagline: 'Photos and wallpapers', desc: 'Browse photos by album, import pictures, capture renders of your vehicle and set any photo as the home or lock screen wallpaper.', color: '#ff7a45', load: () => import('../apps/gallery.js') },
  { id: 'cockpit', name: 'Cockpit', icon: 'cockpit', category: 'Vehicle', system: true, version: '1.0.0', size: 31, rating: 4.9, reviews: 12408, downloads: '10M+', dev: 'Frontier Motorsport', tagline: 'Instrument cluster designs and display', desc: 'Choose the RPM instrument cluster your car uses — five GPU-rendered designs previewed live from telemetry, with start-up animations, drive-mode accents and brightness.', load: () => import('../apps/cockpit.js') },
  { id: 'messaging', name: 'Messages', icon: 'messaging', category: 'Communication', system: true, version: '3.0.0', size: 24, rating: 4.6, reviews: 20177, downloads: '50M+', dev: 'Frontier Systems', tagline: 'Chats with drivers, crews and groups', desc: 'Direct messages and group chats with the drivers you race with: contact requests, read receipts, typing indicators, photos and credit transfers.', load: () => import('../apps/messaging.js') },
  { id: 'exchange', name: 'Exchange', icon: 'exchange', category: 'Tools', system: true, version: '1.0.0', size: 19, rating: 4.7, reviews: 8841, downloads: '10M+', dev: 'Frontier Systems', tagline: 'Coin exchange, rates and calculator', desc: 'Swap, send and buy the digital currencies used across Frontier OS: Epiccoin for the Marketplace, Pigment for Paint, Pixelcoin earned in games, Gridcoin earned by driving and Voltcoin for charging. Live rates, charts, a converter and an on-screen keypad.', load: () => import('../apps/exchange.js') },
  { id: 'energy', name: 'Energy', icon: 'energy', category: 'Vehicle', system: true, version: '1.0.0', size: 17, rating: 4.8, reviews: 6120, downloads: '10M+', dev: 'Frontier Motorsport', tagline: 'Fuel type, fuel and charge, digital gauges', desc: 'Switch the powertrain between gas, diesel, hybrid and electric, see fuel and charge on the digital gauges (also shown in the instrument cluster), fill up or charge with Voltcoin, and set the low-level warning, charge limit, regen and hybrid mode.', load: () => import('../apps/energy.js') },
  { id: 'online', name: 'Connect', icon: 'online', category: 'Communication', system: true, version: '1.0.0', size: 34, rating: 4.7, reviews: 11870, downloads: '10M+', dev: 'Frontier Systems', tagline: 'Sign in to a server, find lobbies, race together', desc: 'A browser-style social hub for multiplayer: connect to Epic Online Services, Photon Cloud, Amazon GameLift or your own dedicated server, sign in on its login page, then see what friends are racing, search lobbies and sessions, create your own, invite friends, chat, ready up and start.', load: () => import('../apps/online.js') },
  { id: 'finance', name: 'Wallet', icon: 'finance', category: 'Tools', system: true, version: '1.0.0', size: 21, rating: 4.8, reviews: 7406, downloads: '10M+', dev: 'Frontier Systems', tagline: 'Funds, membership card and daily rewards', desc: 'Your Frontier Pay wallet: add funds through Xsolla, convert them into Credits, Epiccoin and other in-game currency, and hold one membership card — Carbon (free), Titanium, Aurum or Iridium. Cards are bought once and upgraded by paying the difference; each unlocks exclusive cars and levels, magazines, sneak peeks, bigger daily rewards and conversion bonuses.', load: () => import('../apps/finance.js') },
  { id: 'lobby', name: 'Lobby', icon: 'lobby', category: 'Communication', system: true, version: '2.0.0', size: 29, rating: 4.8, reviews: 9930, downloads: '10M+', dev: 'Frontier Systems', tagline: 'Lobbies, lobby chat and voice', desc: 'Browse and filter lobbies by series, type, region and access, create your own, and join a room with the driver roster, lobby chat, voice with push-to-talk, ready-up and the start countdown. When the session goes live the game takes over.', load: () => import('../apps/lobby.js') },
  { id: 'lighting', name: 'Lighting', icon: 'lighting', category: 'Vehicle', system: true, version: '1.0.0', size: 28, rating: 4.8, reviews: 5310, downloads: '10M+', dev: 'Frontier Motorsport', tagline: 'Exterior and interior light configurator', desc: 'Set up every light on the car with a live night preview of your vehicle: matrix headlights, daytime signature, tail and brake lights, sequential indicators, fog lights, underglow and puddle projectors, plus cabin ambient lighting, dome and reading lights and display backlight. Scenes, effects and an automatic schedule.', color: '#ffd23f', load: () => import('../apps/lighting.js') },
  // installable
  { id: 'telemetry', name: 'Telemetry', icon: 'telemetry', category: 'Vehicle', system: false, version: '2.0.4', size: 26, rating: 4.7, reviews: 6604, downloads: '1M+', dev: 'Apex Data Labs', tagline: 'Live gauges, G-meter and tyre data', desc: 'Pro telemetry dashboard: speed, RPM, G-G diagram, pitch & roll inclinometer, compass and four-corner tyre pressures and temperatures.', color: '#1fbfb8', load: () => import('../apps/telemetry.js') },
  { id: 'newsstand', name: 'Magazines', icon: 'newsstand', category: 'Entertainment', system: false, version: '1.0.0', size: 14, rating: 4.6, reviews: 2840, downloads: '5M+', dev: 'Frontier Systems', tagline: 'Read the magazines you buy', desc: 'Your magazine library. Read issues bought in Marketplace with adjustable text size; your place in every issue is remembered.', color: '#ff9f1c', load: () => import('../apps/newsstand.js') },
  // games — paid: only installable once bought in Marketplace (market service delivers them)
  { id: 'neondrift', name: 'Neon Drift', icon: 'neondrift', category: 'Games', paid: true, version: '1.2.0', size: 84, rating: 4.8, reviews: 18230, downloads: '1M+', dev: 'Afterglow Games', tagline: 'Time-trial drift racer', desc: 'Three laps against the clock and your own ghost.', load: () => import('../apps/gameapp.js') },
  { id: 'lanerush', name: 'Lane Rush', icon: 'lanerush', category: 'Games', paid: true, version: '2.0.1', size: 38, rating: 4.5, reviews: 9120, downloads: '1M+', dev: 'Pocket Garage', tagline: 'Endless traffic dodger', desc: 'Weave through rush-hour traffic.', load: () => import('../apps/gameapp.js') },
  { id: 'breaker', name: 'Brick Breaker', icon: 'breaker', category: 'Games', paid: true, version: '1.4.0', size: 22, rating: 4.4, reviews: 7311, downloads: '500K+', dev: 'Pocket Garage', tagline: 'Arcade classic', desc: 'Paddle, ball, bricks and power-ups.', load: () => import('../apps/gameapp.js') },
  { id: 'tiles2048', name: '2048 Tiles', icon: 'tiles2048', category: 'Games', paid: true, version: '3.1.0', size: 9, rating: 4.6, reviews: 12044, downloads: '5M+', dev: 'Slide Studio', tagline: 'Sliding number puzzle', desc: 'Slide, merge, reach 2048.', load: () => import('../apps/gameapp.js') },
];

// Retired for now (code kept in src/apps/, not registered): feed, navigation, gamecenter, audio,
// laptimer, calculator, notes. Games bought in Marketplace run in apps/gameapp.js.
const DEFAULT_INSTALLED = ['configurator', 'paint', 'gallery', 'store', 'settings', 'telemetry', 'radio'];
const UPDATES = { radio: '4.1.0', telemetry: '2.1.0' };

export class PackageManager {
  constructor() {
    const st = OS.storage.get('packages', null);
    this.installed = new Set((st?.installed || DEFAULT_INSTALLED).filter((id) => CATALOG.some((p) => p.id === id)));
    for (const p of CATALOG) if (p.system) this.installed.add(p.id);
    this.versions = st?.versions || {};
    this.installedAt = st?.installedAt || {};
    this.updatesAvailable = Object.fromEntries(Object.entries(st?.updatesAvailable || UPDATES).filter(([id]) => CATALOG.some((p) => p.id === id)));
    this.jobs = new Map(); // id -> {progress, kind}
  }
  _save() { OS.storage.set('packages', { installed: [...this.installed], versions: this.versions, installedAt: this.installedAt, updatesAvailable: this.updatesAvailable }); }
  get(id) { return CATALOG.find((p) => p.id === id); }
  all() { return CATALOG; }
  isInstalled(id) { return this.installed.has(id); }
  list() { return CATALOG.filter((p) => this.installed.has(p.id)); }
  version(id) { return this.versions[id] || this.get(id)?.version; }
  hasUpdate(id) { return this.isInstalled(id) && !!this.updatesAvailable[id] && this.updatesAvailable[id] !== this.version(id); }
  updates() { return CATALOG.filter((p) => this.hasUpdate(p.id)); }

  _download(id, kind, sizeMb) {
    if (this.jobs.has(id)) return this.jobs.get(id).promise;
    const job = { progress: 0, kind };
    job.promise = new Promise((resolve) => {
      const speed = 18 + Math.random() * 30; // MB/s
      const t0 = performance.now();
      const step = () => {
        const p = Math.min(1, ((performance.now() - t0) / 1000) * speed / Math.max(4, sizeMb));
        job.progress = p;
        OS.bus.emit('packages:progress', { id, progress: p, kind });
        if (p >= 1) { this.jobs.delete(id); resolve(); } else setTimeout(step, 120);
      };
      step();
    });
    this.jobs.set(id, job);
    OS.bus.emit('packages:progress', { id, progress: 0, kind });
    return job.promise;
  }
  /** Paid apps (games) can only be installed once owned. */
  canInstall(id) { const p = this.get(id); return !!p && (!p.paid || !!OS.services.market?.isOwned(id)); }
  async install(id) {
    const p = this.get(id); if (!p || this.isInstalled(id) || !this.canInstall(id)) return;
    await this._download(id, 'install', p.size);
    this.installed.add(id); this.installedAt[id] = Date.now(); this.versions[id] = this.updatesAvailable[id] || p.version; delete this.updatesAvailable[id];
    this._save();
    OS.bus.emit('packages:changed', { id, action: 'installed' });
    OS.notifications?.post({ app: 'store', title: `${p.name} installed`, text: 'Tap to open', icon: p.icon, action: { app: id } });
  }
  async update(id) {
    const p = this.get(id); if (!this.hasUpdate(id)) return;
    await this._download(id, 'update', p.size * 0.4);
    this.versions[id] = this.updatesAvailable[id]; delete this.updatesAvailable[id];
    this._save();
    OS.bus.emit('packages:changed', { id, action: 'updated' });
  }
  uninstall(id) {
    const p = this.get(id); if (!p || p.system) return false;
    OS.wm?.close(id);
    this.installed.delete(id); delete this.versions[id];
    this._save();
    OS.storage.clearPrefix('app.' + id);
    OS.bus.emit('packages:changed', { id, action: 'uninstalled' });
    return true;
  }
  storageUsed(id) { const p = this.get(id); return p ? p.size + Math.round((JSON.stringify(localStorage).length / 1e6) * 10) / 10 : 0; }
}
