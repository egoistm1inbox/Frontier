// Package manager: app catalog, install state, updates. Apps are lazy-loaded ES modules.
import { OS } from './system.js';

export const CATALOG = [
  { id: 'feed', name: 'Feed', icon: 'feed', category: 'Social', system: true, version: '2.4.1', size: 38, rating: 4.6, reviews: 18240, downloads: '10M+', dev: 'Frontier Studios', tagline: 'Your squad, your matches, your scene', desc: 'The social heartbeat of Frontier. Follow drivers, share builds straight from the Configurator, react to match results and jump into lobbies from a single post.', color: '#a14dff', load: () => import('../apps/feed.js') },
  { id: 'navigation', name: 'Navigation', icon: 'navigation', category: 'Travel', system: true, version: '5.1.0', size: 112, rating: 4.7, reviews: 40211, downloads: '50M+', dev: 'Frontier Systems', tagline: 'Turn-by-turn routing across the city', desc: 'Offline vector maps, A* routing with fastest/shortest/no-highway options, live turn-by-turn guidance, heading-up 3D drive view, saved places and dropped pins.', color: '#1a7dff', load: () => import('../apps/navigation.js') },
  { id: 'gamecenter', name: 'Game Center', icon: 'gamecenter', category: 'Games', system: true, version: '3.0.2', size: 64, rating: 4.8, reviews: 25880, downloads: '10M+', dev: 'Frontier Studios', tagline: 'Play while the lobby fills', desc: 'Matchmaking waiting room with built-in arcade games. Queue for a match, play Neon Drift, Brick Breaker or Lane Rush, and get pulled in the moment your match is ready.', color: '#2c3340', load: () => import('../apps/gamecenter.js') },
  { id: 'store', name: 'Store', icon: 'store', category: 'Tools', system: true, version: '41.2.0', size: 22, rating: 4.4, reviews: 9022, downloads: '100M+', dev: 'Frontier Systems', tagline: 'Apps and games for your vehicle', desc: 'Discover, install, update and manage apps and games for Frontier OS.', color: '#e3142d', load: () => import('../apps/store.js') },
  { id: 'configurator', name: 'Configurator', icon: 'configurator', category: 'Vehicle', system: true, version: '1.8.0', size: 140, rating: 4.9, reviews: 31004, downloads: '10M+', dev: 'Frontier Motorsport', tagline: 'Tune suspension, drivetrain and gearbox', desc: 'Full vehicle setup with live X-ray visualisation: ride height, springs, dampers, anti-roll bars, camber, drivetrain layout and torque split, differential, automatic or manual gearbox with editable ratios, tyres, brakes, aero and engine maps.', color: '#0f2a30', load: () => import('../apps/configurator.js') },
  { id: 'paint', name: 'Paint Shop', icon: 'paint', category: 'Vehicle', system: true, version: '2.2.0', size: 96, rating: 4.8, reviews: 22118, downloads: '10M+', dev: 'Frontier Motorsport', tagline: 'Colours, finishes and liveries', desc: 'Paint every zone of your vehicle — body, roof, aero, rims and calipers — with gloss, metallic, pearl, satin, matte, chrome or carbon finishes. Add racing liveries and save looks to your garage.', color: '#2d7dff', load: () => import('../apps/paint.js') },
  { id: 'audio', name: 'Vehicle Audio', icon: 'audio', category: 'Vehicle', system: true, version: '1.5.3', size: 54, rating: 4.7, reviews: 12904, downloads: '5M+', dev: 'Frontier Motorsport', tagline: 'Engine and exhaust sound design', desc: 'Real-time synthesized engine sound: pick an engine character, tune the exhaust, turbo and crackle, balance the cabin mix and rev it on the dyno.', color: '#ff5a2e', load: () => import('../apps/audio.js') },
  { id: 'radio', name: 'Team Radio', icon: 'radio', category: 'Communication', system: true, version: '4.0.1', size: 31, rating: 4.5, reviews: 15530, downloads: '10M+', dev: 'Frontier Systems', tagline: 'Push-to-talk comms with your squad', desc: 'Low-latency voice comms between players. Channels, push-to-talk or voice activation, per-player volume, quick callouts and a full transmission log.', color: '#5866a0', load: () => import('../apps/radio.js') },
  { id: 'settings', name: 'Settings', icon: 'settings', category: 'Tools', system: true, version: '1.0', size: 18, rating: 4.3, reviews: 3120, downloads: '100M+', dev: 'Frontier Systems', tagline: 'System settings', desc: 'Display, theme, fonts, sounds, units, apps and developer options.', color: '#6e717b', load: () => import('../apps/settings.js') },
  // installable
  { id: 'telemetry', name: 'Telemetry', icon: 'telemetry', category: 'Vehicle', system: false, version: '2.0.4', size: 26, rating: 4.7, reviews: 6604, downloads: '1M+', dev: 'Apex Data Labs', tagline: 'Live gauges, G-meter and tyre data', desc: 'Pro telemetry dashboard: speed, RPM, G-G diagram, pitch & roll inclinometer, compass and four-corner tyre pressures and temperatures.', color: '#ff7a1a', load: () => import('../apps/telemetry.js') },
  { id: 'laptimer', name: 'Lap Timer', icon: 'laptimer', category: 'Tools', system: false, version: '1.3.0', size: 8, rating: 4.6, reviews: 2210, downloads: '500K+', dev: 'Pit Wall Software', tagline: 'Stopwatch with split analysis', desc: 'Precision lap timing with splits, best/worst highlighting and delta to your best lap.', color: '#ffb000', load: () => import('../apps/laptimer.js') },
  { id: 'calculator', name: 'Calculator', icon: 'calculator', category: 'Tools', system: false, version: '3.1.0', size: 4, rating: 4.4, reviews: 1980, downloads: '10M+', dev: 'Frontier Systems', tagline: 'Quick maths for gear ratios', desc: 'A clean calculator with history.', color: '#ff8a00', load: () => import('../apps/calculator.js') },
  { id: 'notes', name: 'Notes', icon: 'notes', category: 'Productivity', system: false, version: '2.6.0', size: 7, rating: 4.5, reviews: 4410, downloads: '5M+', dev: 'Frontier Systems', tagline: 'Setup notes and race plans', desc: 'Write down setups, strategies and lines. Notes are saved on the vehicle.', color: '#ffd84a', load: () => import('../apps/notes.js') },
  { id: 'tiles2048', name: '2048 Tiles', icon: 'tiles2048', category: 'Games', type: 'game', system: false, version: '1.1.0', size: 5, rating: 4.6, reviews: 9930, downloads: '5M+', dev: 'Pocket Arcade', tagline: 'Slide, merge, reach 2048', desc: 'The classic sliding-tile puzzle. Also appears inside Game Center so you can play it in the waiting room.', color: '#edc22e', load: () => import('../apps/tiles2048.js') },
];

const DEFAULT_INSTALLED = ['feed', 'navigation', 'gamecenter', 'store', 'configurator', 'paint', 'audio', 'radio', 'settings', 'telemetry'];
const UPDATES = { feed: '2.5.0', radio: '4.1.0', telemetry: '2.1.0' };

export class PackageManager {
  constructor() {
    const st = OS.storage.get('packages', null);
    this.installed = new Set(st?.installed || DEFAULT_INSTALLED);
    this.versions = st?.versions || {};
    this.installedAt = st?.installedAt || {};
    this.updatesAvailable = st?.updatesAvailable || { ...UPDATES };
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
  async install(id) {
    const p = this.get(id); if (!p || this.isInstalled(id)) return;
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
