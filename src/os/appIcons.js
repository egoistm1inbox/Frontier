// Launcher icons (100x100 SVG). Colourful, object-like symbols built from flat layered shapes (no gradients):
// a coloured base, one lighter tonal disc for depth, and a crisp white or full-colour symbol on top.
// The icon *shape* (circle by default, squircle …) is applied by CSS clipping on .app-ico.
import { iconPicks, variantSVGBody, PICKS_KEY } from './iconSets.js';
const W = '#fff';
const disc = (c, r = 50) => `<circle cx="50" cy="50" r="${r}" fill="${c}"/>`;
const base = (c, tone) => `<rect width="100" height="100" fill="${c}"/>${tone ? `<circle cx="50" cy="50" r="38" fill="${tone}"/>` : ''}`;
const shadow = (d, o = 0.18) => `<g transform="translate(0 3)" opacity="${o}">${d.replace(/fill="[^"]*"/g, 'fill="#000"').replace(/stroke="[^"]*"/g, 'stroke="#000"')}</g>${d}`;

const ICONS = {
  // Tune: a setup dial (grey control knob with a lit LED scale)
  configurator: () => {
    const leds = Array.from({ length: 11 }, (_, i) => {
      const a = (-215 + i * 25) * Math.PI / 180, on = i < 8;
      return `<circle cx="${(50 + Math.cos(a) * 33).toFixed(2)}" cy="${(52 + Math.sin(a) * 33).toFixed(2)}" r="${on ? 2.6 : 2.2}" fill="${on ? '#3ddc84' : '#3a3c44'}"/>`;
    }).join('');
    return base('#8f8c9b') + disc('#a19eac', 41) + leds + `<circle cx="50" cy="55" r="19" fill="#6f6c7a" opacity=".55"/><circle cx="50" cy="52" r="18" fill="#eceaf1"/><circle cx="50" cy="52" r="11" fill="#d7d4de"/><rect x="47.5" y="31" width="5" height="16" rx="2.5" fill="#f7f6fa" transform="rotate(38 50 52)"/><rect x="48.5" y="33" width="3" height="11" rx="1.5" fill="#8f8c9b" transform="rotate(38 50 52)"/>`;
  },
  // Paint: a brush loaded with paint on a cream canvas
  paint: () => base('#f3efe4') + `<path d="M16 66 A40 40 0 0 0 66 88" fill="none" stroke="#c9c3b4" stroke-width="2.5" stroke-linecap="round"/><circle cx="17" cy="66" r="3.4" fill="#f3efe4" stroke="#b7b1a2" stroke-width="2"/>` +
    `<g transform="rotate(42 50 50)"><rect x="43" y="6" width="14" height="44" rx="7" fill="#f2b632"/><rect x="50" y="6" width="7" height="44" rx="3.5" fill="#d9981c"/><rect x="41" y="48" width="18" height="12" rx="2" fill="#c9ccd3"/><rect x="50" y="48" width="9" height="12" rx="1" fill="#a6aab3"/><path d="M41 60 h18 v8 c0 9 -4 16 -9 22 c-5 -6 -9 -13 -9 -22 Z" fill="#ff3b4e"/><path d="M50 60 h9 v8 c0 9 -4 16 -9 22 Z" fill="#d81f37"/></g>` +
    `<circle cx="27" cy="77" r="5" fill="#3e91ff"/><circle cx="36" cy="86" r="3.6" fill="#ffd23f"/>`,
  // Telemetry: an instrument gauge (bezel ring, dark face, colour scale, needle)
  telemetry: () => {
    const ticks = Array.from({ length: 13 }, (_, i) => {
      const a = (-210 + i * 20) * Math.PI / 180, r1 = 31, r2 = i % 3 === 0 ? 24 : 27;
      return `<line x1="${(50 + Math.cos(a) * r1).toFixed(2)}" y1="${(53 + Math.sin(a) * r1).toFixed(2)}" x2="${(50 + Math.cos(a) * r2).toFixed(2)}" y2="${(53 + Math.sin(a) * r2).toFixed(2)}" stroke="#e9ebf0" stroke-width="${i % 3 === 0 ? 2.6 : 1.6}" stroke-linecap="round"/>`;
    }).join('');
    const seg = (a0, a1, c) => { const p = (a) => [(50 + Math.cos(a * Math.PI / 180) * 36).toFixed(2), (53 + Math.sin(a * Math.PI / 180) * 36).toFixed(2)]; const [x0, y0] = p(a0), [x1, y1] = p(a1); return `<path d="M${x0} ${y0} A36 36 0 0 1 ${x1} ${y1}" fill="none" stroke="${c}" stroke-width="4.5"/>`; };
    return base('#e3e6eb') + disc('#a9aeb7', 46) + disc('#1b1d22', 42.5) + seg(-210, -90, '#3ddc84') + seg(-88, -10, '#ffd23f') + seg(-8, 30, '#ff3b4e') + ticks +
      `<line x1="50" y1="53" x2="68" y2="32" stroke="#fff" stroke-width="3.4" stroke-linecap="round"/><line x1="61.5" y1="39.5" x2="68" y2="32" stroke="#ff3b4e" stroke-width="3.4" stroke-linecap="round"/><circle cx="50" cy="53" r="5.4" fill="#fff"/><circle cx="50" cy="53" r="2.2" fill="#1b1d22"/>` +
      `<rect x="40" y="70" width="20" height="7" rx="3.5" fill="#2a2d34"/><rect x="43" y="72.3" width="9" height="2.4" rx="1.2" fill="#3ddc84"/>`;
  },
  // Team Radio: a headset on green
  radio: () => base('#22c063', '#35d276') + shadow(`<path d="M28 58 v-8 a22 22 0 0 1 44 0 v8" fill="none" stroke="${W}" stroke-width="7" stroke-linecap="round"/><rect x="22" y="52" width="15" height="24" rx="7.5" fill="${W}"/><rect x="63" y="52" width="15" height="24" rx="7.5" fill="${W}"/><path d="M71 75 q0 7 -12 7 h-6" fill="none" stroke="${W}" stroke-width="4.5" stroke-linecap="round"/><circle cx="51" cy="82" r="4" fill="${W}"/>`),
  // Marketplace: a shopping bag on raspberry
  store: () => base('#ff3d6e', '#ff5a84') + shadow(`<path d="M27 38 h46 l-3.5 35 a5 5 0 0 1 -5 4.5 H35.5 a5 5 0 0 1 -5 -4.5 Z" fill="${W}"/><path d="M39 40 v-6 a11 11 0 0 1 22 0 v6" fill="none" stroke="${W}" stroke-width="6" stroke-linecap="round"/>`) + `<path d="M41 55 q9 9 18 0" fill="none" stroke="#ff3d6e" stroke-width="5" stroke-linecap="round"/>`,
  // Settings: a machined gear
  settings: () => base('#dfe2e7') + `<g transform="translate(50 52)" opacity=".16">${gear('#000')}</g><g transform="translate(50 50)">${gear('#8a909b')}<circle r="17" fill="#e9ebef"/><circle r="11" fill="#5f6570"/><circle r="5" fill="#dfe2e7"/></g>`,
  // Gallery: overlapping petals (photos)
  gallery: () => base('#f7f7f9') + `<g transform="translate(50 50)">${['#ff5a5f', '#ff7a45', '#ffa53d', '#ffcf3d', '#ffe066', '#ff8fa3', '#ff6f91', '#ff4d6d'].map((c, i) => `<rect x="-10" y="-34" width="20" height="30" rx="10" fill="${c}" opacity=".9" transform="rotate(${i * 45})"/>`).join('')}<circle r="6" fill="#fff" opacity=".9"/></g>`,

  // retired apps (kept colourful so they still read well if re-enabled)
  feed: () => base('#9b5cff', '#ab74ff') + `<rect x="25" y="25" width="50" height="50" rx="14" fill="none" stroke="${W}" stroke-width="7"/><circle cx="50" cy="50" r="10" fill="none" stroke="${W}" stroke-width="7"/><circle cx="64" cy="35" r="3.6" fill="${W}"/>`,
  navigation: () => base('#2f86ff', '#4b98ff') + `<path d="M50 22 L72 76 L50 64 L28 76 Z" fill="${W}" stroke="${W}" stroke-width="4" stroke-linejoin="round"/>`,
  gamecenter: () => base('#5b5ff0', '#7074ff') + `<path d="M30 38 h40 a14 14 0 0 1 13.6 17.4 l-3.4 13 a7.5 7.5 0 0 1 -12.6 3.4 L60 64 H40 l-7.6 7.8 a7.5 7.5 0 0 1 -12.6 -3.4 l-3.4 -13 A14 14 0 0 1 30 38 Z" fill="${W}"/><path d="M34 47v10M29 52h10" stroke="#5b5ff0" stroke-width="4.5" stroke-linecap="round"/><circle cx="63" cy="49" r="3.4" fill="#5b5ff0"/><circle cx="70" cy="56" r="3.4" fill="#5b5ff0"/>`,
  audio: () => base('#ff4f5e', '#ff6b78') + `${[[26, 14], [36, 30], [46, 46], [56, 26], [66, 38], [76, 18]].map(([x, hgt]) => `<rect x="${x - 3.5}" y="${50 - hgt / 2}" width="7" height="${hgt}" rx="3.5" fill="${W}"/>`).join('')}`,
  laptimer: () => base('#ffc21a', '#ffd04d') + `<rect x="44" y="18" width="12" height="7" rx="3" fill="${W}"/><circle cx="50" cy="55" r="25" fill="none" stroke="${W}" stroke-width="7"/><path d="M50 55 V41" stroke="${W}" stroke-width="6" stroke-linecap="round"/><path d="M70 30 l5 -5" stroke="${W}" stroke-width="6" stroke-linecap="round"/>`,
  calculator: () => base('#eef0f3') + `<circle cx="35" cy="35" r="15" fill="#fff" stroke="#d6d9de" stroke-width="2"/><circle cx="65" cy="35" r="15" fill="#fff" stroke="#d6d9de" stroke-width="2"/><circle cx="35" cy="65" r="15" fill="#fff" stroke="#d6d9de" stroke-width="2"/><circle cx="65" cy="65" r="15" fill="#ff3b4e"/><path d="M29 35h12M35 29v12M59 35h12M30.5 60.5l9 9M39.5 60.5l-9 9" stroke="#33363d" stroke-width="3" stroke-linecap="round"/><path d="M59 62h12M59 68h12" stroke="#fff" stroke-width="3" stroke-linecap="round"/>`,
  notes: () => base('#fff4c2') + `<rect x="24" y="20" width="52" height="60" rx="6" fill="#fff"/><rect x="24" y="20" width="52" height="12" rx="6" fill="#ffd23f"/><path d="M33 44h34M33 54h34M33 64h22" stroke="#c9ccd3" stroke-width="3.5" stroke-linecap="round"/>`,
  tiles2048: () => base('#7c6cff', '#8e80ff') + `<rect x="24" y="24" width="23" height="23" rx="6" fill="${W}"/><rect x="53" y="24" width="23" height="23" rx="6" fill="${W}" fill-opacity=".55"/><rect x="24" y="53" width="23" height="23" rx="6" fill="${W}" fill-opacity=".55"/><rect x="53" y="53" width="23" height="23" rx="6" fill="${W}"/>`,
  // Magazines: a magazine with a coloured cover band, lying open on an amber base
  newsstand: () => base('#ff9f1c', '#ffb347') + shadow(`<g transform="rotate(-8 50 50)"><rect x="27" y="20" width="46" height="60" rx="4" fill="#fff"/><rect x="27" y="20" width="46" height="22" rx="4" fill="#ff3b4e"/><rect x="27" y="36" width="46" height="6" fill="#ff3b4e"/><rect x="33" y="26" width="24" height="6" rx="2" fill="#fff"/><rect x="33" y="50" width="34" height="4" rx="2" fill="#c9ccd3"/><rect x="33" y="58" width="30" height="4" rx="2" fill="#c9ccd3"/><rect x="33" y="66" width="22" height="4" rx="2" fill="#c9ccd3"/></g>`),
  // Neon Drift: a magenta car silhouette with violet light trails on night blue
  neondrift: () => base('#1a1240', '#241a58') + `<path d="M10 70 H42 M14 78 H50" stroke="#8f7cff" stroke-width="3.5" stroke-linecap="round"/><path d="M8 62 H34" stroke="#ff5c8a" stroke-width="3" stroke-linecap="round" opacity=".7"/>` +
    shadow(`<path d="M30 66 Q30 58 38 56 L48 54 Q56 44 66 44 L76 45 Q84 47 88 56 L90 60 Q92 66 88 68 L32 70 Z" fill="#ff5c8a"/><path d="M52 54 Q58 47 66 47 L74 48 Q79 50 82 55 Z" fill="#2a1d5c"/><circle cx="44" cy="69" r="7" fill="#120c2c"/><circle cx="78" cy="68" r="7" fill="#120c2c"/><circle cx="44" cy="69" r="3" fill="#c6bcff"/><circle cx="78" cy="68" r="3" fill="#c6bcff"/>`),
  // Lane Rush: top-down road with lane dashes, a green car passing a grey one
  lanerush: () => base('#3b3f48') + `<rect x="20" y="0" width="60" height="100" fill="#2a2d34"/><path d="M40 4 V18 M40 30 V44 M40 56 V70 M40 82 V96 M60 4 V18 M60 30 V44 M60 56 V70 M60 82 V96" stroke="#ffd23f" stroke-width="2.5"/>` +
    shadow(`<rect x="24" y="22" width="12" height="20" rx="4" fill="#c9ccd3"/><rect x="25.5" y="26" width="9" height="5" rx="1.5" fill="#5b606b"/><rect x="44" y="52" width="12" height="22" rx="4" fill="#3ddc84"/><rect x="45.5" y="57" width="9" height="5" rx="1.5" fill="#145c36"/><rect x="64" y="12" width="12" height="20" rx="4" fill="#ff5c63"/><rect x="65.5" y="16" width="9" height="5" rx="1.5" fill="#7a1d22"/>`),
  // Brick Breaker: coloured brick wall, ball and paddle on navy
  breaker: () => base('#101a3a') + [['#ff5c63', 18], ['#ffc93d', 28], ['#3ee08a', 38]].map(([c, y], r) => [0, 1, 2, 3].map((i) => `<rect x="${17 + i * 17 - (r % 2) * 0}" y="${y}" width="15" height="8" rx="2" fill="${c}"/>`).join('')).join('') +
    `<rect x="34" y="38" width="15" height="8" rx="2" fill="#101a3a"/>` + shadow(`<circle cx="44" cy="60" r="5" fill="#fff"/><rect x="30" y="74" width="34" height="7" rx="3.5" fill="#4c9dff"/>`),
  // 2048 Tiles: a 2x2 of warm rounded tiles on deep purple
  tiles2048: () => base('#3a2a6e', '#45337f') + shadow(`<rect x="22" y="22" width="26" height="26" rx="6" fill="#f3e6c8"/><rect x="52" y="22" width="26" height="26" rx="6" fill="#f2b632"/><rect x="22" y="52" width="26" height="26" rx="6" fill="#f59563"/><rect x="52" y="52" width="26" height="26" rx="6" fill="#edc22e"/>`) +
    `<text x="65" y="71" font-family="Outfit, system-ui, sans-serif" font-size="11" font-weight="700" fill="#fff" text-anchor="middle">2048</text>`,
  // Cockpit: a wide instrument binnacle with two lit dials (speed + RPM) on deep navy
  cockpit: () => {
    const arc = (cx, a0, a1, c, r = 13) => { const p = (a) => [(cx + Math.cos(a * Math.PI / 180) * r).toFixed(2), (52 + Math.sin(a * Math.PI / 180) * r).toFixed(2)]; const [x0, y0] = p(a0), [x1, y1] = p(a1); return `<path d="M${x0} ${y0} A${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1} ${y1}" fill="none" stroke="${c}" stroke-width="3.6" stroke-linecap="round"/>`; };
    const needle = (cx, a, c) => `<line x1="${cx}" y1="52" x2="${(cx + Math.cos(a * Math.PI / 180) * 11).toFixed(2)}" y2="${(52 + Math.sin(a * Math.PI / 180) * 11).toFixed(2)}" stroke="${c}" stroke-width="2.4" stroke-linecap="round"/>`;
    return base('#16264a', '#1f3463') + shadow(`<rect x="13" y="31" width="74" height="40" rx="18" fill="#0b0f1a"/>`, 0.3) +
      `<circle cx="33" cy="52" r="15.5" fill="#141b2d"/><circle cx="67" cy="52" r="15.5" fill="#141b2d"/>` +
      arc(33, 135, 405, '#2a3550') + arc(33, 135, 300, '#4ea2ff') + arc(67, 135, 405, '#2a3550') + arc(67, 135, 330, '#ffffff') + arc(67, 345, 405, '#ff3b4e') +
      needle(33, 300, '#fff') + needle(67, 330, '#ff3b4e') + `<circle cx="33" cy="52" r="2.6" fill="#fff"/><circle cx="67" cy="52" r="2.6" fill="#fff"/><rect x="45" y="64" width="10" height="4" rx="2" fill="#3ddc84"/>`;
  },
  // Messages: two overlapping speech bubbles on blue
  messaging: () => base('#3478f6', '#4b8bff') + shadow(`<path d="M22 30 h38 a8 8 0 0 1 8 8 v18 a8 8 0 0 1 -8 8 h-22 l-11 9 v-9 h-5 a8 8 0 0 1 -8 -8 v-18 a8 8 0 0 1 8 -8 z" fill="#fff"/>`) +
    `<circle cx="32" cy="47" r="3.2" fill="#3478f6"/><circle cx="42" cy="47" r="3.2" fill="#3478f6"/><circle cx="52" cy="47" r="3.2" fill="#3478f6"/>` +
    shadow(`<path d="M72 46 h4 a7 7 0 0 1 7 7 v13 a7 7 0 0 1 -7 7 h-2 v7 l-9 -7 h-10 a7 7 0 0 1 -6 -3.5 h13 a10 10 0 0 0 10 -10 z" fill="#cfe0ff"/>`, 0.12),
  // Exchange: two coins (pigment pink behind, white front with swap arrows) on Epiccoin violet
  // Lighting: a lit bulb on a night-blue base with layered glow rings
  // Energy: an orange digital gauge pod (ring with a white knob) around a bolt
  energy: () => {
    const R = 30, a0 = 0.35, a1 = 0.35 + 4.4;
    const pt = (a) => [(50 + Math.sin(a) * R).toFixed(2), (50 - Math.cos(a) * R).toFixed(2)];
    const [x0, y0] = pt(a0), [x1, y1] = pt(a1);
    return base('#1b1c20', '#26272c') + `<circle cx="50" cy="50" r="40" fill="none" stroke="#4a4b51" stroke-width="3" stroke-dasharray="5 4"/>` +
      `<path d="M${x0} ${y0}A${R} ${R} 0 1 1 ${x1} ${y1}" fill="none" stroke="#ff5a1f" stroke-width="8" stroke-linecap="round"/>` +
      `<circle cx="${x1}" cy="${y1}" r="6" fill="#fff"/><path d="M53 33L40 53h9l-3 14 13-20h-9z" fill="#fff"/>`;
  },
  // Connect: a bold open "C" whose gap holds a live node, with a signal arc — racers linking up
  online: () => base('#1f5eff', '#2f6cff') +
    shadow(`<path d="M62.6 30.2A26 26 0 1 0 62.6 69.8" fill="none" stroke="#fff" stroke-width="13" stroke-linecap="round"/>`, 0.22) +
    `<circle cx="73" cy="50" r="8.5" fill="#ffd23f"/><path d="M83 38.5a17 17 0 0 1 0 23" fill="none" stroke="#bcd0ff" stroke-width="4.5" stroke-linecap="round"/>` +
    '',
  // Wallet: a dark membership card with a gold chip and the Frontier chevron, tucked into a pocket
  finance: () => base('#16171c', '#22242b') + shadow(`<rect x="18" y="28" width="64" height="42" rx="7" fill="#e7b84a" transform="rotate(-10 50 49)"/>`, 0.3) +
    `<g transform="rotate(-10 50 49)"><rect x="29" y="39" width="10" height="8" rx="2" fill="#7a5410" opacity=".55"/><path d="M60 55l7 5-7 5h-6l7-5-7-5z" fill="#7a5410" opacity=".7"/></g>` +
    `<path d="M14 58h72v20a6 6 0 0 1-6 6H20a6 6 0 0 1-6-6z" fill="#3e91ff"/><path d="M14 58h72" stroke="#8cbcff" stroke-width="2.5"/><circle cx="74" cy="71" r="4" fill="#fff"/>`,
  lighting: () => base('#1d2742', '#25335a') + `<circle cx="50" cy="44" r="30" fill="#ffd23f" opacity=".12"/><circle cx="50" cy="44" r="22" fill="#ffd23f" opacity=".2"/>` +
    shadow(`<path d="M50 22a17 17 0 0 0-10.4 30.5c2.2 1.8 3.4 3.8 3.4 6.5v2h14v-2c0-2.7 1.2-4.7 3.4-6.5A17 17 0 0 0 50 22z" fill="#ffd23f"/>`, 0.22) +
    `<path d="M44 36a8 8 0 0 1 6-5" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".85"/><rect x="42" y="63" width="16" height="5" rx="2" fill="#d7dbe4"/><rect x="43.5" y="70" width="13" height="5" rx="2" fill="#aab1bf"/><rect x="46" y="77" width="8" height="3.5" rx="1.75" fill="#7c8496"/>`,
  exchange: () => base('#6f5ff0', '#7d6ef7') + shadow(`<circle cx="62" cy="40" r="20" fill="#ff5ca8"/>`, 0.2) + `<path d="M62 30.5c3.6 4.6 6.2 8.2 6.2 11.6a6.2 6.2 0 0 1-12.4 0c0-3.4 2.6-7 6.2-11.6z" fill="#fff"/>` +
    shadow(`<circle cx="42" cy="58" r="23" fill="#fff"/>`, 0.22) +
    `<path d="M31 53h20M46 48l5 5-5 5" fill="none" stroke="#6f5ff0" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/><path d="M53 64H33M38 59l-5 5 5 5" fill="none" stroke="#ff5ca8" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/>`,
  default: () => base('#6b7180', '#7d8392'),
};

function gear(c) {
  const teeth = Array.from({ length: 8 }, (_, i) => `<rect x="-7" y="-36" width="14" height="18" rx="3.5" fill="${c}" transform="rotate(${i * 45})"/>`).join('');
  return `${teeth}<circle r="25" fill="${c}"/>`;
}

/** Launcher icon for an app. A design picked in tools/icons.html (Carbon / Vivid / Object, per app) wins over the
 *  classic flat icon; `variant` forces one ('classic' | 'a' | 'b' | 'c'). */
export function appIconSVG(name, variant) {
  const v = variant || iconPicks()[name];
  const body = v && v !== 'classic' ? variantSVGBody(name, v) : null;
  const f = ICONS[name] || ICONS.default;
  return `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="xMidYMid slice">${body || f()}</svg>`;
}

// picks changed in another tab (the icon picker) → refresh every icon on screen
if (typeof window !== 'undefined') window.addEventListener('storage', (e) => {
  if (e.key !== PICKS_KEY) return;
  document.querySelectorAll('.app-ico[data-ico]').forEach((el) => { el.innerHTML = appIconSVG(el.dataset.ico); });
});
