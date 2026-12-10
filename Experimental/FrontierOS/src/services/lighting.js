// Lighting service: every interior and exterior light of the vehicle — state, scenes and simple automation.
// Apps (Lighting) edit it; it persists to storage and emits `lighting:changed` {path}.
// In the C++ build this maps 1:1 onto the body-control-module lighting channels.
import { OS } from '../os/system.js';

export const AMBIENT_COLORS = ['#3e91ff', '#2fd0c4', '#3ddc84', '#c6f432', '#ffd23f', '#ff5ca8', '#ff3b4e', '#a46bff', '#ffffff', '#ffc78a'];
export const DRIVE_COLORS = { comfort: '#2fd0c4', normal: '#3e91ff', sport: '#ff3b4e', race: '#ff3b4e', track: '#ffd23f', eco: '#3ddc84', drift: '#a46bff' };

/** Kelvin → hex (Tanner Helland approximation), 1500–10000 K. */
export function kelvin(k) {
  const t = k / 100; let r, g, b;
  r = t <= 66 ? 255 : 329.7 * Math.pow(t - 60, -0.1332);
  g = t <= 66 ? 99.47 * Math.log(t) - 161.1 : 288.1 * Math.pow(t - 60, -0.0755);
  b = t >= 66 ? 255 : t <= 19 ? 0 : 138.5 * Math.log(t - 10) - 305.0;
  const c = (v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`;
}

export const ZONES = {
  exterior: [
    { id: 'head', name: 'Headlights', icon: 'sun', desc: 'Matrix LED main beams with auto high beam, cornering light and beam levelling.' },
    { id: 'drl', name: 'Daytime lights', icon: 'sparkle', desc: 'The light signature in the headlamps. Choose its animation and intensity.' },
    { id: 'tail', name: 'Tail & brake', icon: 'target', desc: 'Rear light bar intensity, brake-light boost and the rear signature.' },
    { id: 'turn', name: 'Indicators', icon: 'forward', desc: 'Sequential or classic indicators. Test left, right and hazards here.' },
    { id: 'fog', name: 'Fog lights', icon: 'layers', desc: 'Front fog lamps and the high-intensity rear fog light.' },
    { id: 'under', name: 'Underglow', icon: 'wave', desc: 'Ground-effect LEDs under the sills — any colour, with effects.' },
    { id: 'puddle', name: 'Puddle & welcome', icon: 'location', desc: 'Logo projectors under the mirrors, the welcome sequence and follow-me-home lighting.' },
  ],
  interior: [
    { id: 'ambient', name: 'Ambient', icon: 'palette', desc: 'LED strips along the dash, doors, centre console and rear bulkhead, plus footwell lamps.' },
    { id: 'dome', name: 'Dome & reading', icon: 'bulb', desc: 'Overhead cabin light and a reading spot over each seat.' },
    { id: 'display', name: 'Displays', icon: 'gauge', desc: 'Backlight for the instrument cluster and the centre screen.' },
  ],
};
export const AMBIENT_ZONES = [['dash', 'Dashboard'], ['doors', 'Doors'], ['console', 'Console'], ['footwell', 'Footwells'], ['rear', 'Rear bulkhead']];

const DEFAULT = {
  head: { on: true, mode: 'auto', level: 100, temp: 5600, autoHigh: true, cornering: true, aim: 0 },
  drl: { on: true, level: 80, pattern: 'solid' },
  tail: { on: true, level: 70, brake: 100, pattern: 'solid' },
  turn: { sequential: true, level: 100, demo: null },
  fog: { on: false, rear: false, level: 90 },
  under: { on: false, level: 70, color: '#3e91ff', effect: 'solid' },
  puddle: { on: true, level: 80, logo: true, welcome: 'sweep', follow: 30 },
  ambient: { on: true, level: 60, color: '#3e91ff', effect: 'static', zones: { dash: true, doors: true, console: true, footwell: true, rear: true } },
  dome: { on: false, level: 70, temp: 3800, readL: false, readR: false, autoDoor: true },
  display: { on: true, level: 85, night: true },
  schedule: { on: true, from: '19:00', to: '06:30' },
};

export const SCENES = [
  { id: 'night', name: 'Night drive', icon: 'moon', set: { head: { on: true, mode: 'auto' }, ambient: { on: true, level: 35, color: '#3e91ff', effect: 'static' }, under: { on: false }, dome: { on: false }, display: { level: 60 } } },
  { id: 'track', name: 'Track', icon: 'flag', set: { head: { on: true, mode: 'high' }, drl: { pattern: 'solid', level: 100 }, ambient: { on: true, level: 80, color: '#ff3b4e', effect: 'drive' }, under: { on: false }, display: { level: 100 } } },
  { id: 'lounge', name: 'Lounge', icon: 'leaf', set: { head: { on: false }, ambient: { on: true, level: 70, color: '#ffc78a', effect: 'breathe' }, dome: { on: true, level: 40, temp: 2900 }, under: { on: true, color: '#ffc78a', effect: 'breathe', level: 40 } } },
  { id: 'show', name: 'Show', icon: 'sparkle', set: { head: { on: true, mode: 'low' }, drl: { pattern: 'sweep' }, under: { on: true, color: '#a46bff', effect: 'chase', level: 100 }, ambient: { on: true, color: '#a46bff', effect: 'wave', level: 90 }, puddle: { on: true } } },
  { id: 'stealth', name: 'Stealth', icon: 'eye', set: { head: { on: false }, drl: { on: false }, under: { on: false }, ambient: { on: false }, dome: { on: false }, puddle: { on: false }, display: { level: 30 } } },
];

const clone = (o) => JSON.parse(JSON.stringify(o));
function merge(a, b) { for (const k in b) { if (b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) && a[k] && typeof a[k] === 'object') merge(a[k], b[k]); else a[k] = b[k]; } return a; }

export class LightingService {
  constructor() {
    this.s = merge(clone(DEFAULT), OS.storage.get('lighting', {}));
    this.s.turn.demo = null;
    this.scene = OS.storage.get('lighting.scene', null);
  }
  get(zone) { return this.s[zone]; }
  /** Patch a zone: set('ambient', {color}) */
  set(zone, patch, silent) {
    merge(this.s[zone], patch);
    this.scene = null;
    this._save();
    if (!silent) OS.bus.emit('lighting:changed', { zone, patch });
  }
  isOn(zone) {
    const z = this.s[zone]; if (!z) return false;
    if (zone === 'turn') return !!z.demo;
    return z.on !== false;
  }
  toggle(zone) { if (zone === 'turn') { this.demo(this.s.turn.demo ? null : 'hazard'); return; } this.set(zone, { on: !this.isOn(zone) }); }
  /** Indicator test: 'left' | 'right' | 'hazard' | null — runs for 8 s. */
  demo(kind) {
    this.s.turn.demo = kind; clearTimeout(this._demo);
    if (kind) this._demo = setTimeout(() => { this.s.turn.demo = null; OS.bus.emit('lighting:changed', { zone: 'turn' }); }, 8000);
    OS.bus.emit('lighting:changed', { zone: 'turn' });
  }
  applyScene(id) {
    const sc = SCENES.find((x) => x.id === id); if (!sc) return;
    for (const [z, p] of Object.entries(sc.set)) merge(this.s[z], p);
    this.scene = id; this._save();
    OS.bus.emit('lighting:changed', { scene: id });
  }
  reset() { this.s = clone(DEFAULT); this.scene = null; this._save(); OS.bus.emit('lighting:changed', { reset: true }); }
  /** Colour the ambient lighting actually shows (drive-mode sync resolves here). */
  ambientColor() {
    const a = this.s.ambient;
    if (a.effect === 'drive') { const m = OS.services.vehicle?.config?.gearbox?.shiftMode || 'normal'; return DRIVE_COLORS[m] || a.color; }
    return a.color;
  }
  headColor() { return kelvin(this.s.head.temp); }
  _save() { OS.storage.set('lighting', { ...this.s, turn: { ...this.s.turn, demo: null } }); OS.storage.set('lighting.scene', this.scene); }
}
