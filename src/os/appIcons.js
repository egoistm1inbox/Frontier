// Launcher icons (100x100), One UI style: a soft two-tone gradient with one bold, simple white symbol.
// The icon *shape* (squircle / circle / …) is applied by CSS clipping on .app-ico.
let uid = 0;
const bg = (a, b, dir = '0 0 0 1') => { const id = `ig${++uid}`; const [x1, y1, x2, y2] = dir.split(' '); return `<defs><linearGradient id="${id}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="100" height="100" fill="url(#${id})"/>`; };
const W = '#fff';

const ICONS = {
  feed: () => bg('#b06bff', '#7a3dff') + `<rect x="25" y="25" width="50" height="50" rx="14" fill="none" stroke="${W}" stroke-width="7"/><circle cx="50" cy="50" r="10" fill="none" stroke="${W}" stroke-width="7"/><circle cx="64" cy="35" r="3.6" fill="${W}"/>`,
  navigation: () => bg('#4fb3ff', '#1a6dff') + `<path d="M50 22 L72 76 L50 64 L28 76 Z" fill="${W}" stroke="${W}" stroke-width="4" stroke-linejoin="round"/>`,
  gamecenter: () => bg('#6f7bff', '#4a49e0') + `<path d="M30 38 h40 a14 14 0 0 1 13.6 17.4 l-3.4 13 a7.5 7.5 0 0 1 -12.6 3.4 L60 64 H40 l-7.6 7.8 a7.5 7.5 0 0 1 -12.6 -3.4 l-3.4 -13 A14 14 0 0 1 30 38 Z" fill="${W}"/><path d="M34 47v10M29 52h10" stroke="#4a49e0" stroke-width="4.5" stroke-linecap="round"/><circle cx="63" cy="49" r="3.4" fill="#4a49e0"/><circle cx="70" cy="56" r="3.4" fill="#4a49e0"/>`,
  store: () => bg('#ff6aa8', '#e8336f') + `<path d="M27 38 h46 l-3.5 34 a5 5 0 0 1 -5 4.5 H35.5 a5 5 0 0 1 -5 -4.5 Z" fill="${W}"/><path d="M39 40 v-6 a11 11 0 0 1 22 0 v6" fill="none" stroke="${W}" stroke-width="6" stroke-linecap="round"/><path d="M42 56 q8 8 16 0" fill="none" stroke="#e8336f" stroke-width="5" stroke-linecap="round"/>`,
  configurator: () => bg('#2ec4c0', '#128c9e') + `<path d="M22 36h56M22 50h56M22 64h56" stroke="${W}" stroke-opacity=".45" stroke-width="5" stroke-linecap="round"/><circle cx="38" cy="36" r="8" fill="${W}"/><circle cx="63" cy="50" r="8" fill="${W}"/><circle cx="45" cy="64" r="8" fill="${W}"/>`,
  paint: () => bg('#ff8fd0', '#9a5bff', '0 0 1 1') + `<path d="M60 22 l18 18 l-24 24 l-18 -18 Z" fill="${W}"/><path d="M36 46 l18 18 c-2 6 -7 9 -12 9 c-6 0 -9 4 -10 7 c-8 -3 -12 -10 -9 -17 c2 -6 8 -8 13 -17 Z" fill="${W}" fill-opacity=".85"/>`,
  audio: () => bg('#ff6b6b', '#e0344b') + `${[[26, 14], [36, 30], [46, 46], [56, 26], [66, 38], [76, 18]].map(([x, hgt]) => `<rect x="${x - 3.5}" y="${50 - hgt / 2}" width="7" height="${hgt}" rx="3.5" fill="${W}"/>`).join('')}`,
  radio: () => bg('#3fd88a', '#14a960') + `<path d="M28 58 v-8 a22 22 0 0 1 44 0 v8" fill="none" stroke="${W}" stroke-width="7" stroke-linecap="round"/><rect x="22" y="54" width="14" height="22" rx="7" fill="${W}"/><rect x="64" y="54" width="14" height="22" rx="7" fill="${W}"/><path d="M71 76 q0 6 -12 6 h-5" fill="none" stroke="${W}" stroke-width="4.5" stroke-linecap="round"/>`,
  settings: () => bg('#8c929e', '#5d636e') + `<g transform="translate(50 50)">${Array.from({ length: 8 }, (_, i) => `<rect x="-6" y="-31" width="12" height="16" rx="4" fill="${W}" transform="rotate(${i * 45})"/>`).join('')}<circle r="21" fill="${W}"/><circle r="8.5" fill="#717782"/></g>`,
  telemetry: () => bg('#3b4c6b', '#1e283c') + `<path d="M24 66 A28 28 0 1 1 76 66" fill="none" stroke="${W}" stroke-opacity=".3" stroke-width="7" stroke-linecap="round"/><path d="M24 66 A28 28 0 0 1 62 25" fill="none" stroke="#5ab0ff" stroke-width="7" stroke-linecap="round"/><path d="M50 58 L64 38" stroke="${W}" stroke-width="5" stroke-linecap="round"/><circle cx="50" cy="58" r="6" fill="${W}"/>`,
  laptimer: () => bg('#ffd34d', '#f2ad00') + `<rect x="44" y="18" width="12" height="7" rx="3" fill="${W}"/><circle cx="50" cy="55" r="25" fill="none" stroke="${W}" stroke-width="7"/><path d="M50 55 V41" stroke="${W}" stroke-width="6" stroke-linecap="round"/><path d="M70 30 l5 -5" stroke="${W}" stroke-width="6" stroke-linecap="round"/>`,
  calculator: () => bg('#5ad178', '#24a149') + `<path d="M28 34h16M36 26v16M56 34h16M28 66h16M56 62h16M56 70h16" stroke="${W}" stroke-width="6" stroke-linecap="round"/><path d="M30 58l12 12M42 58l-12 12" stroke="${W}" stroke-width="6" stroke-linecap="round"/>`,
  notes: () => bg('#ffc94a', '#f5a524') + `<rect x="26" y="22" width="48" height="56" rx="10" fill="${W}"/><path d="M36 40h28M36 51h28M36 62h18" stroke="#f5a524" stroke-width="5" stroke-linecap="round"/>`,
  tiles2048: () => bg('#7c6cff', '#5b45d6') + `<rect x="24" y="24" width="23" height="23" rx="6" fill="${W}"/><rect x="53" y="24" width="23" height="23" rx="6" fill="${W}" fill-opacity=".55"/><rect x="24" y="53" width="23" height="23" rx="6" fill="${W}" fill-opacity=".55"/><rect x="53" y="53" width="23" height="23" rx="6" fill="${W}"/>`,
  default: () => bg('#666b75', '#41454d'),
};

export function appIconSVG(name) {
  const f = ICONS[name] || ICONS.default;
  return `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="xMidYMid slice">${f()}</svg>`;
}
