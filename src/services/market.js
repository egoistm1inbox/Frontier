// Marketplace service: credits wallet and the cosmetic + entertainment catalogue — games, magazines,
// theme packs and liveries. Nothing sold here changes how the car performs (that is Tune's job).
//  · games      → paid apps; buying one downloads it to the app grid (packages)
//  · magazines  → issues read in the Magazines app (installed with your first issue)
//  · themes     → bundles of system look settings (theme, accent, wallpaper, icon shape, font)
//  · liveries   → unlock as looks in Paint
//  · clusters   → RPM instrument-cluster designs, chosen in the Cockpit app
//  · scenes     → live particle wallpapers; installing one puts it on the home or lock screen (services/scenes.js)
import { OS } from '../os/system.js';
import { setPartMods } from './vehicle.js';
import { ACCENTS } from '../os/settings.js';
import { ISSUES } from './magazines.js';
import { CLUSTERS, FREE_CLUSTERS } from './clusters.js';
import { SCENES, PLACES, placeScene } from './scenes.js';
export { CLUSTERS, SCENES };

const art = (f) => new URL(`../../assets/store/${f}`, import.meta.url).href;
export const GAMES = [
  { id: 'neondrift', name: 'Neon Drift', studio: 'Afterglow Games', genre: 'Racing', price: 2400, art: art('neondrift.jpg'), tagline: 'Three laps. One ghost. Drift through a rain-soaked neon circuit.', desc: 'A time-trial racer built for one more try. The car accelerates on its own — you steer, brake and hold the handbrake to drift through each corner, racing a ghost of your best lap. Keyboard or touch controls.', rating: 4.8, players: '1 player', size: 84 },
  { id: 'lanerush', name: 'Lane Rush', studio: 'Pocket Garage', genre: 'Arcade', price: 1200, art: art('lanerush.jpg'), tagline: 'Rush-hour traffic, endless highway. How far can you get?', desc: 'An endless highway dodger. Switch lanes to slip through traffic, grab boost cells and survive as the pace keeps climbing. Perfect for a few minutes while the car charges.', rating: 4.5, players: '1 player', size: 38 },
  { id: 'breaker', name: 'Brick Breaker', studio: 'Pocket Garage', genre: 'Arcade', price: 900, art: art('breaker.jpg'), tagline: 'The arcade classic with power-ups.', desc: 'Clear every brick with paddle and ball. Silver bricks take two hits; catch falling power-ups for a wide paddle, multiball or slow motion.', rating: 4.4, players: '1 player', size: 22 },
  { id: 'tiles2048', name: '2048 Tiles', studio: 'Slide Studio', genre: 'Puzzle', price: 600, art: art('tiles2048.jpg'), tagline: 'Slide, merge, reach 2048.', desc: 'Slide the tiles; equal numbers merge. Reach the 2048 tile, then keep going for a high score. One undo per move keeps it fair.', rating: 4.6, players: '1 player', size: 9 },
];

const acc = (id) => { const a = ACCENTS.find((x) => x.id === id); return { accentId: a.id, accent: a.accent, accent2: a.accent2 }; };
// `set` is applied to settings as-is; wallpaperPhoto / lockPhoto refer to built-in Gallery photos.
export const THEMES = [
  { id: 'th-graphite', name: 'Graphite', by: 'Frontier Systems', price: 0, desc: 'The standard Frontier look: dark graphite, One Blue accent, circle icons.', set: { theme: 'midnight', ...acc('blue'), wallpaper: 'graphite', wallpaperPhoto: '', lockPhoto: '', iconShape: 'circle', font: 'outfit' } },
  { id: 'th-aurora', name: 'Aurora', by: 'Northlight Design', price: 1200, desc: 'A snowy forest road under the northern lights, a calm teal accent and soft squircle icons.', set: { theme: 'midnight', ...acc('teal'), wallpaperPhoto: 'b06', lockPhoto: 'b06', iconShape: 'squircle', font: 'outfit' } },
  { id: 'th-neon', name: 'Neon City', by: 'Afterglow Games', price: 1500, desc: 'Rain, motorway lights and a rose accent on true black, with a geometric typeface.', set: { theme: 'graphite', ...acc('rose'), wallpaperPhoto: 'b05', lockPhoto: 'b05', iconShape: 'circle', font: 'geometric' } },
  { id: 'th-salt', name: 'Salt Flat', by: 'Northlight Design', price: 1400, desc: 'Bright and airy: the light theme over a desert salt flat at dusk, silver accent and rounded icons.', set: { theme: 'day', ...acc('silver'), wallpaperPhoto: 'b03', lockPhoto: 'b03', iconShape: 'rounded', font: 'outfit' } },
  { id: 'th-pitlane', name: 'Pit Lane', by: 'Frontier Motorsport', price: 1300, desc: 'The paddock at night. Crimson accent, square icons and a condensed race-timing font.', set: { theme: 'graphite', ...acc('crimson'), wallpaperPhoto: 'b08', lockPhoto: 'b02', iconShape: 'square', font: 'condensed' } },
  { id: 'th-circuit', name: 'Night Circuit', by: 'Frontier Motorsport', price: 1100, desc: 'Grandstand light trails and a lavender accent with teardrop icons.', set: { theme: 'midnight', ...acc('lavender'), wallpaperPhoto: 'b02', lockPhoto: 'b02', iconShape: 'teardrop', font: 'outfit' } },
  { id: 'th-coast', name: 'Coastline', by: 'Atlas Drives', price: 1000, desc: 'Sunrise over the cliffs with a fresh mint accent.', set: { theme: 'midnight', ...acc('mint'), wallpaperPhoto: 'b04', lockPhoto: 'b04', iconShape: 'squircle', font: 'rounded' } },
  { id: 'th-alpine', name: 'Alpine', by: 'Atlas Drives', price: 900, desc: 'Blue hour on a mountain pass, One Blue accent and rounded type.', set: { theme: 'midnight', ...acc('blue'), wallpaperPhoto: 'b01', lockPhoto: 'b01', iconShape: 'circle', font: 'rounded' } },
];
export const FREE_OWNED = ['th-graphite', ...FREE_CLUSTERS];

const L = (body, roof, accent, rims, calipers, livery) => ({ body, roof, accent, rims, calipers, livery });
export const LIVERIES = [
  { id: 'lv-glacier', name: 'Glacier', price: 1800, paint: L({ color: '#e9ecef', finish: 'gloss' }, { color: '#111214', finish: 'gloss' }, { color: '#16181b', finish: 'carbon' }, { color: '#1c1d20', finish: 'satin' }, { color: '#3e91ff', finish: 'gloss' }, { type: 'twin', color: '#3e91ff', width: 0.08, offset: 0 }) },
  { id: 'lv-racing-green', name: 'Racing Green', price: 2400, paint: L({ color: '#0f3b2a', finish: 'metallic' }, { color: '#0f3b2a', finish: 'metallic' }, { color: '#16181b', finish: 'carbon' }, { color: '#c9ced6', finish: 'metallic' }, { color: '#e9c46a', finish: 'gloss' }, { type: 'none', color: '#e9c46a', width: 0.1, offset: 0 }) },
  { id: 'lv-carmine', name: 'Carmine', price: 2200, paint: L({ color: '#9b111e', finish: 'pearl' }, { color: '#111', finish: 'gloss' }, { color: '#111', finish: 'carbon' }, { color: '#111', finish: 'gloss' }, { color: '#f4f5f7', finish: 'gloss' }, { type: 'side', color: '#f4f5f7', width: 0.06, offset: 0.1 }) },
  { id: 'lv-sable', name: 'Sable', price: 2600, paint: L({ color: '#1b1c1f', finish: 'satin' }, { color: '#1b1c1f', finish: 'satin' }, { color: '#0c0c0d', finish: 'carbon' }, { color: '#2a2b2f', finish: 'satin' }, { color: '#ff3b4e', finish: 'gloss' }, { type: 'side', color: '#ff3b4e', width: 0.03, offset: 0.12 }) },
  { id: 'lv-arctic', name: 'Arctic Blue', price: 2000, paint: L({ color: '#7fb2d9', finish: 'metallic' }, { color: '#f4f5f7', finish: 'gloss' }, { color: '#16181b', finish: 'carbon' }, { color: '#f4f5f7', finish: 'gloss' }, { color: '#111', finish: 'gloss' }, { type: 'twin', color: '#f4f5f7', width: 0.1, offset: 0 }) },
  { id: 'lv-monza', name: 'Monza', price: 3100, paint: L({ color: '#c8102e', finish: 'gloss' }, { color: '#c8102e', finish: 'gloss' }, { color: '#f4f5f7', finish: 'gloss' }, { color: '#d9d9d9', finish: 'chrome' }, { color: '#f4f5f7', finish: 'gloss' }, { type: 'twin', color: '#f4f5f7', width: 0.12, offset: 0 }) },
  { id: 'lv-graphite', name: 'Graphite', price: 1600, paint: L({ color: '#3a3d42', finish: 'matte' }, { color: '#3a3d42', finish: 'matte' }, { color: '#16181b', finish: 'carbon' }, { color: '#16181b', finish: 'satin' }, { color: '#e9ecef', finish: 'gloss' }, { type: 'none', color: '#e9ecef', width: 0.1, offset: 0 }) },
  { id: 'lv-sunrise', name: 'Sunrise', price: 2800, paint: L({ color: '#f2c14e', finish: 'gloss' }, { color: '#111214', finish: 'gloss' }, { color: '#111214', finish: 'carbon' }, { color: '#111214', finish: 'gloss' }, { color: '#111214', finish: 'gloss' }, { type: 'side', color: '#111214', width: 0.05, offset: 0.1 }) },
];

const START_CREDITS = 40000;
// Performance parts were sold here before v3.4; anything bought is refunded once.
const LEGACY_PARTS = { 'ecu-s1': 3800, 'ecu-s2': 8900, 'intake-cf': 2600, 'exh-ti': 5400, 'brk-6p': 4200, 'brk-ccb': 11500, 'tyre-cup': 3200, 'tyre-slick': 5900, 'whl-forged': 7800, 'aero-split': 2900, 'aero-swan': 6700, 'chs-lite': 9500 };

export const KIND_LABEL = { game: 'Game', magazine: 'Magazine', theme: 'Theme', livery: 'Livery', cluster: 'Cluster', scene: 'Live scene' };

export class MarketService {
  constructor() {
    const st = OS.storage.get('market', null);
    this.credits = st?.credits ?? START_CREDITS;
    this.owned = new Set([...(st?.owned || []), ...FREE_OWNED]);
    this.history = st?.history || [];
    this.refund = 0;
    for (const id of [...this.owned]) if (LEGACY_PARTS[id]) { this.refund += LEGACY_PARTS[id]; this.owned.delete(id); }
    if (this.refund) { this.credits += this.refund; this.history.unshift({ id: 'refund', name: 'Refund · performance parts', price: -this.refund, ts: Date.now() }); }
    if (this.refund || st?.fitted) this._save();
    setPartMods({ power: 0, weight: 0, grip: 0, brake: 0, downforce: 0 });
  }
  _save() { OS.storage.set('market', { credits: this.credits, owned: [...this.owned], history: this.history.slice(0, 60) }); }
  game(id) { return GAMES.find((g) => g.id === id); }
  magazine(id) { return ISSUES.find((m) => m.id === id); }
  theme(id) { return THEMES.find((t) => t.id === id); }
  livery(id) { return LIVERIES.find((l) => l.id === id); }
  cluster(id) { return CLUSTERS.find((c) => c.id === id); }
  scene(id) { return SCENES.find((s) => s.id === id); }
  item(id) { return this.game(id) || this.magazine(id) || this.theme(id) || this.livery(id) || this.cluster(id) || this.scene(id); }
  kind(id) { return this.game(id) ? 'game' : this.magazine(id) ? 'magazine' : this.theme(id) ? 'theme' : this.livery(id) ? 'livery' : this.cluster(id) ? 'cluster' : this.scene(id) ? 'scene' : null; }
  nameOf(id) { const it = this.item(id); if (!it) return id; if (this.kind(id) === 'magazine') return `${it.coverLine} · ${it.issue}`; return it.name; }
  isOwned(id) { return this.owned.has(id); }
  canAfford(id) { const it = this.item(id); return !!it && this.credits >= it.price; }
  ownedLiveries() { return LIVERIES.filter((l) => this.owned.has(l.id)); }
  ownedOf(kind) { return [...this.owned].filter((id) => this.kind(id) === kind).map((id) => this.item(id)); }

  buy(id) {
    const it = this.item(id), kind = this.kind(id);
    if (!it || this.owned.has(id)) return false;
    if (!this.cardAllows(id)) return false;
    if (this.credits < it.price) return false;
    this.credits -= it.price; this.owned.add(id);
    this.history.unshift({ id, name: this.nameOf(id), price: it.price, ts: Date.now() });
    this._save();
    OS.bus.emit('market:changed', { id, action: 'bought', kind });
    OS.audio?.uiSound('unlock');
    // deliver it
    if (kind === 'game') OS.packages.install(id);
    if (kind === 'magazine' && !OS.packages.isInstalled('newsstand')) OS.packages.install('newsstand');
    if (kind === 'scene') this.installScene(id);
    return true;
  }
  /** Download an owned live scene, then put it where its listing says (home, lock or both). */
  async installScene(id) {
    const s = this.scene(id); if (!s || !this.owned.has(id)) return;
    await OS.packages._download(id, 'install', s.size);
    placeScene(id, s.place);
    OS.notifications?.post({ app: 'store', title: `${s.name} installed`, text: `Now live on your ${PLACES[s.place].toLowerCase()}`, action: { app: 'store', intent: { item: id } } });
  }
  /** Wallet membership gate: magazines need a Obsidian card or higher (services/finance.js GATES). */
  cardAllows(id) { const F = OS.services.finance; return !F || this.kind(id) !== 'magazine' || F.allows('magazines'); }
  /** Credits sent to another driver (Messages). */
  transfer(amount, label) {
    amount = Math.round(amount); if (!(amount > 0) || this.credits < amount) return false;
    this.credits -= amount;
    this.history.unshift({ id: 'transfer', name: label || 'Credits sent', price: amount, ts: Date.now() });
    this._save(); OS.bus.emit('market:changed', { id: 'transfer', action: 'transfer' });
    return true;
  }
  /** Theme packs: which owned theme matches the current settings (if any). */
  activeTheme() {
    const S = OS.settings;
    return THEMES.find((t) => Object.entries(t.set).every(([k, v]) => k === 'lockPhoto' || k === 'wallpaper' || (S.get(k) ?? '') === v))?.id || null;
  }
  applyTheme(id) {
    const t = this.theme(id); if (!t || !this.owned.has(id)) return false;
    OS.settings.set({ ...t.set });
    OS.bus.emit('market:changed', { id, action: 'applied', kind: 'theme' });
    return true;
  }
}
