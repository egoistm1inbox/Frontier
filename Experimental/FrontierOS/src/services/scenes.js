// Live scenes: the particle scenes of screensavers/index.html, sold in Marketplace as live wallpapers.
//
// `place` is where a scene goes when it is installed:
//   'home' → behind the clock on the home screen   (settings homeWall: 'scene', homeScene: id)
//   'lock' → the lock screen                        (settings lockWall: 'scene', lockScene: id)
//   'both' → home and lock
// After install the owner can move it to the other screen from its Marketplace page or from
// Settings › Wallpaper & style. `scene` is the scene number the page takes in ?scene=.
import { OS } from '../os/system.js';

export const PLACES = { home: 'Home screen', lock: 'Lock screen', both: 'Home and lock screen' };

export const SCENES = [
  { id: 'ls-filament', size: 8, scene: 1, name: 'Filament', by: 'Frontier Studio', price: 0, place: 'home', tone: '#2ee6c8',
    tagline: 'Teal strands that flow and warp', desc: 'Nested teal strands drifting through a slowly warping field, with bokeh glints catching the light. Quiet enough to sit behind the clock all day.' },
  { id: 'ls-abyss', size: 9, scene: 2, name: 'Abyss', by: 'Frontier Studio', price: 800, place: 'home', tone: '#2a6bff',
    tagline: 'A deep-blue fluid front', desc: 'A deep-blue fluid front of streaming filaments sweeping across the screen, its leading edge breaking into fine spray.' },
  { id: 'ls-bloom', size: 14, scene: 3, name: 'Bloom', by: 'Northlight Design', price: 1200, place: 'lock', tone: '#3fd0b8',
    tagline: 'A particle flower with node rings', desc: 'Sea-green petals of streaming fibres around a glowing dome, ringed with orbiting nodes, while spores and bokeh drift through the deep.' },
  { id: 'ls-silk', size: 7, scene: 4, name: 'Silk', by: 'Northlight Design', price: 900, place: 'home', tone: '#f2a0c4',
    tagline: 'An iridescent twisting ribbon', desc: 'One long ribbon of particles twisting through the dark, its folds shifting between gold, rose and a white-hot core as it turns.' },
  { id: 'ls-rose', size: 16, scene: 5, name: 'Rose', by: 'Afterglow Games', price: 1400, place: 'lock', tone: '#ff4f9a',
    tagline: 'Three roses grown from particles', desc: 'Streams flowing over the petals, racers running round the curled rims and sap climbing the stems of three glowing roses.' },
  { id: 'ls-tulips', size: 15, scene: 6, name: 'Tulips', by: 'Afterglow Games', price: 1200, place: 'lock', tone: '#ffb347',
    tagline: 'Five tulips that breathe open', desc: 'A row of five tulips in coral, amber, pink, gold and violet that slowly breathe open under a starry night sky.' },
  { id: 'ls-lilies', size: 17, scene: 7, name: 'Lilies', by: 'Atlas Drives', price: 1400, place: 'lock', tone: '#e05ac8',
    tagline: 'Stargazer lilies opening petal by petal', desc: 'Three stargazer lilies on slender stems, their pink petals open and glowing, shedding sparks of pollen into the night.' },
  { id: 'ls-cherry', size: 18, scene: 8, name: 'Cherry Blossom', by: 'Atlas Drives', price: 1500, place: 'both', tone: '#ffc0d9',
    tagline: 'A blossom branch shedding petals', desc: 'A blossoming branch shedding petals on the wind. Installs on both the home and the lock screen.' },
];

const PAGE = new URL('../../screensavers/index.html', import.meta.url).href;
export const sceneStill = (s) => new URL(`../../assets/scenes/s${s.scene}.jpg`, import.meta.url).href;
export const sceneById = (id) => SCENES.find((s) => s.id === id) || null;

/** URL of a scene as a wallpaper: no overlay, no clock, no auto-cycle; eco mode drops to low quality. */
export function sceneURL(s) {
  const q = new URLSearchParams({ scene: String(s.scene), ui: '0', clock: '0', cycle: '0' });
  if (OS.settings?.get('ecoMode')) q.set('q', 'low');
  return `${PAGE}?${q}`;
}

/** Which screens show this scene right now: { home, lock }. A lock screen that follows home counts. */
export function sceneSpots(id) {
  const S = OS.settings, home = S.get('homeWall') === 'scene' && S.get('homeScene') === id;
  const lw = S.get('lockWall') || 'home';
  const lock = (lw === 'scene' && S.get('lockScene') === id) || (lw === 'home' && home);
  return { home, lock };
}

/** Put an owned scene on 'home', 'lock' or 'both'. */
export function placeScene(id, where) {
  const s = sceneById(id); if (!s) return false;
  const v = {};
  if (where !== 'lock') Object.assign(v, { homeWall: 'scene', homeScene: id });
  if (where !== 'home') Object.assign(v, { lockWall: 'scene', lockScene: id });
  OS.settings.set(v);
  OS.bus.emit('market:changed', { id, action: 'applied', kind: 'scene' });
  return true;
}

/** Take a scene off whichever screens show it; they fall back to their image wallpaper. */
export function removeScene(id) {
  const S = OS.settings, v = {};
  if (S.get('homeWall') === 'scene' && S.get('homeScene') === id) Object.assign(v, { homeWall: 'image', homeScene: '' });
  if (S.get('lockWall') === 'scene' && S.get('lockScene') === id) Object.assign(v, { lockWall: 'home', lockScene: '' });
  if (Object.keys(v).length) S.set(v);
  OS.bus.emit('market:changed', { id, action: 'removed', kind: 'scene' });
}

/** A live scene as a layer: an iframe that never takes input and can be put to sleep while hidden. */
export function sceneLayer(s, cls) {
  const f = document.createElement('iframe');
  f.className = `scene-wall ${cls || ''}`;
  f.src = sceneURL(s); f.title = s.name; f.tabIndex = -1; f.setAttribute('aria-hidden', 'true');
  f.dataset.scene = s.id;
  const call = (fn) => { try { const ss = f.contentWindow?.__ss; if (ss?.[fn]) return ss; } catch { /* not loaded */ } return null; };
  f.sleep = (on) => {
    f.asleep = on;
    const ss = call('sleep'); if (ss) ss.sleep(on);
  };
  f.addEventListener('load', () => { f.classList.add('on'); if (f.asleep) f.sleep(true); });
  return f;
}
