// Screensaver: after a stretch with no touch or key input the OS fades in one of the particle scenes from
// screensavers/index.html (raw WebGL2, X-Particles style) full screen over everything. Any touch or key dismisses it.
// The scene runs in an iframe that is created when the saver starts and removed when it ends, so it costs nothing
// while hidden. Settings: screensaver (minutes, 0 = off), screensaverScene ('cycle' | '1'..'8'), screensaverClock.
import { OS } from './system.js';
import { h } from './ui.js';

export const SAVER_SCENES = [
  { id: '1', name: 'Filament', desc: 'Teal strands that flow and warp' },
  { id: '2', name: 'Abyss', desc: 'A deep-blue fluid front' },
  { id: '3', name: 'Bloom', desc: 'A particle flower with node rings' },
  { id: '4', name: 'Silk', desc: 'An iridescent twisting ribbon' },
  { id: '5', name: 'Rose', desc: 'Three roses grown from particles' },
  { id: '6', name: 'Tulips', desc: 'Five tulips that breathe open' },
  { id: '7', name: 'Lilies', desc: 'Stargazer lilies' },
  { id: '8', name: 'Cherry', desc: 'A blossom branch shedding petals' },
];
export const SAVER_TIMES = [0, 1, 2, 5, 10];
const URL_BASE = new URL('../../screensavers/index.html', import.meta.url).href;

let el = null, last = performance.now(), timer = 0;

/** Build the scene URL from the settings (or an explicit scene for previews). */
function sceneURL(scene) {
  const s = OS.settings, pick = scene || s.get('screensaverScene') || 'cycle', cycle = pick === 'cycle';
  const n = cycle ? 1 + Math.floor(Math.random() * SAVER_SCENES.length) : +pick;
  const clock = s.get('screensaverClock') !== false;
  const q = new URLSearchParams({ scene: String(n), ui: clock ? 'clock' : '0', cycle: cycle ? '40' : '0', clock: clock ? '1' : '0' });
  if (s.get('ecoMode')) q.set('q', 'low');
  return `${URL_BASE}?${q}`;
}

export function showSaver(scene) {
  if (el) return;
  const frame = h('iframe', { class: 'saver-frame', src: sceneURL(scene), title: 'Screensaver', allow: 'fullscreen', tabindex: '-1' });
  el = h('div', { id: 'saver' }, frame, h('div', { class: 'saver-hint' }, 'Touch to wake'));
  // the iframe ignores input, so every touch lands on the overlay and wakes the OS
  el.addEventListener('pointerdown', (e) => { e.stopPropagation(); e.preventDefault(); hideSaver(); }, true);
  OS.stage.append(el);
  requestAnimationFrame(() => el?.classList.add('on'));
  document.body.classList.add('saver');
  OS.bus.emit('saver:changed', true);
}

export function hideSaver() {
  if (!el) return;
  const d = el; el = null; last = performance.now();
  d.classList.remove('on'); d.classList.add('gone');
  document.body.classList.remove('saver');
  OS.bus.emit('saver:changed', false);
  setTimeout(() => d.remove(), 650);
}

export const saverActive = () => !!el;

/** Start watching for inactivity. */
export function installScreensaver() {
  const poke = () => { last = performance.now(); };
  for (const ev of ['pointerdown', 'pointermove', 'wheel', 'touchstart']) window.addEventListener(ev, poke, { capture: true, passive: true });
  window.addEventListener('keydown', (e) => { poke(); if (el) { e.preventDefault(); e.stopImmediatePropagation(); hideSaver(); } }, true);
  clearInterval(timer);
  timer = setInterval(() => {
    const min = +OS.settings.get('screensaver') || 0;
    if (!min || el || document.hidden) return;
    if (performance.now() - last >= min * 60000) showSaver();
  }, 2000);
  OS.screensaver = { show: showSaver, hide: hideSaver, active: saverActive };
}
