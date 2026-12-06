// System settings store. Applies theme/font/icon settings as CSS custom properties.
import { OS } from './system.js';
import { hexToRgb } from '../gfx/math.js';

export const ACCENTS = [
  { id: 'ember', name: 'Ember', accent: '#ff7a1a', accent2: '#3fc8ff' },
  { id: 'redline', name: 'Redline', accent: '#ff2d46', accent2: '#e8e8e8' },
  { id: 'circuit', name: 'Circuit', accent: '#3cf5a6', accent2: '#3fc8ff' },
  { id: 'glacier', name: 'Glacier', accent: '#3fa9ff', accent2: '#8fe9ff' },
  { id: 'aurum', name: 'Aurum', accent: '#e8a640', accent2: '#ffd9a0' },
  { id: 'ultra', name: 'Ultraviolet', accent: '#a46bff', accent2: '#ff5fc8' },
  { id: 'lime', name: 'Lime', accent: '#c6f432', accent2: '#3cf5a6' },
];
export const FONTS = [
  { id: 'system', name: 'Frontier Sans', stack: `system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans", "Helvetica Neue", Arial, sans-serif` },
  { id: 'rounded', name: 'Rounded', stack: `ui-rounded, "SF Pro Rounded", "Nunito", "Varela Round", "Quicksand", system-ui, sans-serif` },
  { id: 'condensed', name: 'Condensed', stack: `"Roboto Condensed", "Arial Narrow", "Helvetica Neue Condensed", "Barlow Condensed", system-ui, sans-serif` },
  { id: 'geometric', name: 'Geometric', stack: `"Futura", "Century Gothic", "Avenir Next", "Montserrat", "Poppins", system-ui, sans-serif` },
  { id: 'mono', name: 'Technical Mono', stack: `ui-monospace, "JetBrains Mono", "SF Mono", "Cascadia Code", Menlo, Consolas, monospace` },
  { id: 'serif', name: 'Serif', stack: `"Iowan Old Style", "Palatino Linotype", Georgia, "Noto Serif", serif` },
];
export const THEMES = [
  { id: 'midnight', name: 'Midnight' },
  { id: 'amoled', name: 'AMOLED Black' },
  { id: 'graphite', name: 'Graphite' },
  { id: 'day', name: 'Day' },
];
export const WALLPAPERS = [
  { id: 'topo', name: 'Topography', mode: 0 },
  { id: 'aurora', name: 'Aurora', mode: 1 },
  { id: 'grid', name: 'Horizon Grid', mode: 2 },
  { id: 'carbon', name: 'Carbon', mode: 3 },
  { id: 'stars', name: 'Deep Space', mode: 4 },
];
export const ICON_SHAPES = [
  { id: 'squircle', name: 'Squircle', radius: '28%' },
  { id: 'circle', name: 'Circle', radius: '50%' },
  { id: 'rounded', name: 'Rounded', radius: '16%' },
  { id: 'teardrop', name: 'Teardrop', radius: '50% 50% 50% 14%' },
  { id: 'square', name: 'Square', radius: '6%' },
];

const DEFAULTS = {
  theme: 'midnight', accentId: 'ember', accent: '#ff7a1a', accent2: '#3fc8ff',
  font: 'system', fontScale: 1, fontWeight: 400, boldText: false,
  iconShape: 'squircle', iconSize: 92, iconLabels: true,
  wallpaper: 'topo', wallpaperDim: 1, liveWallpaper: true,
  brightness: 1, nightLight: false,
  animations: 'full', animScale: 1,
  uiSounds: true, touchVolume: 0.5, headsUp: true, dnd: false,
  speedUnit: 'kmh', tempUnit: 'c', pressureUnit: 'psi', distUnit: 'km', clock24: true, language: 'en-ZA',
  wifi: true, bluetooth: true, location: true, ecoMode: false,
  highContrast: false, largeTouch: false, reduceTransparency: false,
  renderer: 'auto', showFps: false, layoutBounds: false, developer: false, showTouches: false,
  driverName: 'Nomad', lockScreen: true,
};

export class Settings {
  constructor() {
    this.v = { ...DEFAULTS, ...OS.storage.get('settings', {}) };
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
  reset() { this.v = { ...DEFAULTS }; this._save(); this.apply(); OS.bus.emit('settings', { ...this.v }); }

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
