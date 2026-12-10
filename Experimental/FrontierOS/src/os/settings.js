// System settings store. Applies theme/font/icon settings as CSS custom properties.
import { OS } from './system.js';
import { hexToRgb } from '../gfx/math.js';

export const ACCENTS = [
  { id: 'blue', name: 'One Blue', accent: '#3e91ff', accent2: '#8cbcff' },
  { id: 'teal', name: 'Teal', accent: '#1fbfb8', accent2: '#8de8e2' },
  { id: 'mint', name: 'Mint', accent: '#34c77b', accent2: '#9fe8c0' },
  { id: 'lavender', name: 'Lavender', accent: '#8f7cff', accent2: '#c6bcff' },
  { id: 'rose', name: 'Rose', accent: '#ff5c8a', accent2: '#ffb3c8' },
  { id: 'crimson', name: 'Crimson', accent: '#ff4b55', accent2: '#ffaab0' },
  { id: 'silver', name: 'Silver', accent: '#c7ccd6', accent2: '#ffffff' },
];
export const FONTS = [
  { id: 'outfit', name: 'Frontier (Outfit)', stack: `"Outfit", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif` },
  { id: 'system', name: 'System Sans', stack: `system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans", "Helvetica Neue", Arial, sans-serif` },
  { id: 'rounded', name: 'Rounded', stack: `ui-rounded, "SF Pro Rounded", "Nunito", "Varela Round", "Quicksand", system-ui, sans-serif` },
  { id: 'condensed', name: 'Condensed', stack: `"Roboto Condensed", "Arial Narrow", "Helvetica Neue Condensed", "Barlow Condensed", system-ui, sans-serif` },
  { id: 'geometric', name: 'Geometric', stack: `"Futura", "Century Gothic", "Avenir Next", "Montserrat", "Poppins", system-ui, sans-serif` },
  { id: 'mono', name: 'Technical Mono', stack: `ui-monospace, "JetBrains Mono", "SF Mono", "Cascadia Code", Menlo, Consolas, monospace` },
  { id: 'serif', name: 'Serif', stack: `"Iowan Old Style", "Palatino Linotype", Georgia, "Noto Serif", serif` },
];
export const THEMES = [
  { id: 'midnight', name: 'Graphite' },
  { id: 'graphite', name: 'Black' },
  { id: 'day', name: 'Light' },
];
// Wallpapers are flat solid colours (the GPU live wallpaper modes are kept in gfx/ but not offered).
export const WALLPAPERS = [
  { id: 'graphite', name: 'Graphite', css: '#141517' },
  { id: 'carbon', name: 'Carbon', css: '#0c0c0d' },
  { id: 'black', name: 'Black', css: '#000' },
  { id: 'slate', name: 'Slate', css: '#1d2025' },
  { id: 'ash', name: 'Ash', css: '#2a2b2e' },
  { id: 'navy', name: 'Navy', css: '#0d1521' },
  { id: 'olive', name: 'Olive', css: '#16180f' },
  { id: 'oxblood', name: 'Oxblood', css: '#1e0f11' },
];
export const ICON_SHAPES = [
  { id: 'squircle', name: 'Squircle', radius: '30%' },
  { id: 'circle', name: 'Circle', radius: '50%' },
  { id: 'rounded', name: 'Rounded', radius: '16%' },
  { id: 'teardrop', name: 'Teardrop', radius: '50% 50% 50% 14%' },
  { id: 'square', name: 'Square', radius: '6%' },
];

const DEFAULTS = {
  theme: 'midnight', accentId: 'blue', accent: '#3e91ff', accent2: '#8cbcff',
  font: 'outfit', fontScale: 1, fontWeight: 400, boldText: false,
  iconShape: 'circle', iconSize: 116, iconLabels: true,
  wallpaper: 'graphite', wallpaperPhoto: '', lockPhoto: '', wallpaperDim: 1, liveWallpaper: false,
  homeWall: 'image', lockWall: 'home', vehicleCam: 'cinematic', // wallpaper source: 'vehicle' (3D car), 'image' or 'scene'; lock may follow home
  homeScene: '', lockScene: '', // live scenes from Marketplace (services/scenes.js) when homeWall / lockWall is 'scene'
  brightness: 1, nightLight: false,
  animations: 'full', animScale: 1,
  uiSounds: true, touchVolume: 0.5, headsUp: true, dnd: false,
  speedUnit: 'kmh', tempUnit: 'c', pressureUnit: 'psi', distUnit: 'km', clock24: true, language: 'en-GB',
  onlineServices: true, cloudSave: true, crossplay: true, appearOffline: false, region: 'auto', location: true, ecoMode: false,
  highContrast: false, largeTouch: false, reduceTransparency: false,
  renderer: 'auto', showFps: false, layoutBounds: false, developer: false, showTouches: false,
  driverName: 'Nomad', lockScreen: true, ui: 5,
  screensaver: 5, screensaverScene: 'cycle', screensaverClock: true, // minutes idle before the particle screensaver (0 = off)
};

export class Settings {
  constructor() {
    this.v = { ...DEFAULTS, ...OS.storage.get('settings', {}) };
    // v2 design refresh: move old installs onto the new minimal defaults.
    // v3 graphite/infographic redesign: move older installs onto the new defaults.
    if (this.v.ui === 4) { this.v.ui = 5; this.v.iconShape = 'circle'; this._save(); } // v5: colourful round icons
    if (this.v.ui !== 5) {
      Object.assign(this.v, { ui: 5, liveWallpaper: false, accentId: 'blue', accent: '#3e91ff', accent2: '#8cbcff', wallpaper: 'graphite', font: 'outfit', fontWeight: 400, iconSize: 116, iconShape: 'circle' });
      if (!THEMES.some((t) => t.id === this.v.theme)) this.v.theme = 'midnight';
      this._save();
    }
    if (!ACCENTS.some((a) => a.id === this.v.accentId)) Object.assign(this.v, { accentId: 'blue', accent: '#3e91ff', accent2: '#8cbcff' });
    if (!WALLPAPERS.some((w) => w.id === this.v.wallpaper)) this.v.wallpaper = 'graphite';
    if (this.v.language === 'en-ZA') this.v.language = 'en-GB';
    this.apply();
  }
  get(k) { return this.v[k]; }
  set(k, val) {
    if (typeof k === 'object') { Object.assign(this.v, k); this._save(); this.apply(); for (const kk in k) OS.bus.emit('settings:' + kk, k[kk]); OS.bus.emit('settings', k); return; }
    if (this.v[k] === val) return;
    this.v[k] = val; this._save(); this.apply();
    OS.bus.emit('settings:' + k, val); OS.bus.emit('settings', { [k]: val });
  }
  _save() { OS.storage.set('settings', this.v); }
  reset() { this.v = { ...DEFAULTS }; this._save(); this.apply(); for (const k in this.v) OS.bus.emit('settings:' + k, this.v[k]); OS.bus.emit('settings:reset'); OS.bus.emit('settings', { ...this.v }); }

  apply() {
    const r = document.documentElement, v = this.v;
    const rgb = hexToRgb(v.accent).map((x) => Math.round(x * 255)).join(',');
    const rgb2 = hexToRgb(v.accent2).map((x) => Math.round(x * 255)).join(',');
    r.style.setProperty('--accent', v.accent); r.style.setProperty('--accent-rgb', rgb);
    r.style.setProperty('--accent2', v.accent2); r.style.setProperty('--accent2-rgb', rgb2);
    r.style.setProperty('--font', (FONTS.find((f) => f.id === v.font) || FONTS[0]).stack);
    r.style.setProperty('--font-scale', v.fontScale);
    r.style.setProperty('--fw', v.boldText ? 600 : v.fontWeight);
    r.style.setProperty('--icon-radius', (ICON_SHAPES.find((s) => s.id === v.iconShape) || ICON_SHAPES[0]).radius);
    r.style.setProperty('--icon-size', v.iconSize + 'px');
    r.style.setProperty('--anim', v.animations === 'off' ? 0 : v.animScale * (v.animations === 'reduced' ? 0.5 : 1));
    r.style.fontSize = 16 * v.fontScale + 'px';
    r.dataset.theme = v.theme;
    r.classList.toggle('no-anim', v.animations === 'off');
    r.classList.toggle('reduced-anim', v.animations === 'reduced');
    r.classList.toggle('hc', v.highContrast);
    r.classList.toggle('large-touch', v.largeTouch);
    r.classList.toggle('no-labels', !v.iconLabels);
    r.classList.toggle('layout-bounds', v.layoutBounds);
    r.classList.toggle('no-blur', v.reduceTransparency);
    r.classList.toggle('night-light', v.nightLight);
    r.style.setProperty('--brightness', v.brightness);
  }
  animMs(ms) { return this.v.animations === 'off' ? 0 : ms * this.v.animScale * (this.v.animations === 'reduced' ? 0.6 : 1); }

  // --- unit formatting ---------------------------------------------------
  speed(kmh, withUnit = true) { const mph = this.v.speedUnit === 'mph'; const v = Math.round(mph ? kmh * 0.621371 : kmh); return withUnit ? `${v} ${mph ? 'mph' : 'km/h'}` : v; }
  speedUnit() { return this.v.speedUnit === 'mph' ? 'mph' : 'km/h'; }
  temp(c) { return this.v.tempUnit === 'f' ? `${Math.round(c * 1.8 + 32)}°F` : `${Math.round(c)}°C`; }
  pressure(kpa, withUnit = true) {
    const u = this.v.pressureUnit;
    const v = u === 'psi' ? (kpa * 0.145038).toFixed(1) : u === 'bar' ? (kpa / 100).toFixed(2) : Math.round(kpa);
    return withUnit ? `${v} ${u === 'kpa' ? 'kPa' : u}` : v;
  }
  pressureUnitLabel() { return { psi: 'psi', bar: 'bar', kpa: 'kPa' }[this.v.pressureUnit]; }
  dist(m) {
    if (this.v.distUnit === 'mi') { const mi = m / 1609.34; return mi < 0.1 ? `${Math.round(m * 3.28084 / 10) * 10} ft` : `${mi.toFixed(mi < 10 ? 1 : 0)} mi`; }
    return m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(m < 10000 ? 1 : 0)} km`;
  }
  time(d = new Date(), seconds = false) {
    let hh = d.getHours(); const mm = String(d.getMinutes()).padStart(2, '0'), ss = String(d.getSeconds()).padStart(2, '0');
    if (this.v.clock24) return `${String(hh).padStart(2, '0')}:${mm}${seconds ? ':' + ss : ''}`;
    const ap = hh >= 12 ? 'PM' : 'AM'; hh = hh % 12 || 12;
    return `${hh}:${mm}${seconds ? ':' + ss : ''} ${ap}`;
  }
  date(d = new Date(), opts = { weekday: 'long', day: 'numeric', month: 'long' }) {
    try { return d.toLocaleDateString(this.v.language, opts); } catch { return d.toDateString(); }
  }
}
