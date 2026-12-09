// Alternative launcher icon designs — three per app, in three families:
//   a · Carbon  — dark graphite tile, glowing neon symbol in the app's signature colour
//   b · Vivid   — bold two-tone gradient tile, crisp white symbol with a soft drop shadow
//   c · Object  — a small dimensional object illustration (gradients, highlights, contact shadow)
// Each icon is a 100×100 SVG body; the icon *shape* (circle / squircle …) is still applied by CSS clipping
// on .app-ico, so every symbol stays inside the central ~68 % of the tile.
// Pick per app with tools/icons.html (stored in localStorage 'frontier.iconPicks', read by appIcons.js).

let UID = 0;
const st = (stops) => stops.map(([o, c, a]) => `<stop offset="${o}" stop-color="${c}"${a != null ? ` stop-opacity="${a}"` : ''}/>`).join('');
const LG = (id, [x1, y1, x2, y2], stops) => `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}">${st(stops)}</linearGradient>`;
const RG = (id, [cx, cy, r, fx = cx, fy = cy], stops) => `<radialGradient id="${id}" gradientUnits="userSpaceOnUse" cx="${cx}" cy="${cy}" r="${r}" fx="${fx}" fy="${fy}">${st(stops)}</radialGradient>`;
const R = (a) => a * Math.PI / 180;
const f2 = (v) => +v.toFixed(2);
const pt = (cx, cy, r, a) => [f2(cx + Math.cos(R(a)) * r), f2(cy + Math.sin(R(a)) * r)];
/** Arc path (angles in degrees, 0 = +x, clockwise on screen). */
const arc = (cx, cy, r, a0, a1) => { const [x0, y0] = pt(cx, cy, r, a0), [x1, y1] = pt(cx, cy, r, a1); return `M${x0} ${y0} A${r} ${r} 0 ${Math.abs(a1 - a0) > 180 ? 1 : 0} 1 ${x1} ${y1}`; };
/** Annular sector (ring segment) path. */
const sector = (cx, cy, r0, r1, a0, a1) => { const [ax, ay] = pt(cx, cy, r1, a0), [bx, by] = pt(cx, cy, r1, a1), [c2x, c2y] = pt(cx, cy, r0, a1), [dx, dy] = pt(cx, cy, r0, a0), L = Math.abs(a1 - a0) > 180 ? 1 : 0; return `M${ax} ${ay} A${r1} ${r1} 0 ${L} 1 ${bx} ${by} L${c2x} ${c2y} A${r0} ${r0} 0 ${L} 0 ${dx} ${dy} Z`; };
/** Gear outline: n teeth, flat tooth tops. */
function gearPath(cx, cy, ro, ri, n, top = 0.42, root = 0.5) {
  const step = 360 / n, pts = [];
  for (let i = 0; i < n; i++) {
    const a = i * step - 90, t = step * top / 2, b = step * root / 2;
    pts.push(pt(cx, cy, ri, a - b), pt(cx, cy, ro, a - t), pt(cx, cy, ro, a + t), pt(cx, cy, ri, a + b));
  }
  return 'M' + pts.map((p) => p.join(' ')).join(' L') + ' Z';
}
const ticks = (cx, cy, r1, r2, a0, a1, n, attrs) => Array.from({ length: n }, (_, i) => { const a = a0 + (a1 - a0) * i / (n - 1), [x1, y1] = pt(cx, cy, r1, a), [x2, y2] = pt(cx, cy, r2, a); return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" ${typeof attrs === 'function' ? attrs(i) : attrs}/>`; }).join('');

/** id helper for one icon instance — every rendered SVG gets unique gradient/filter ids. */
function K() { const u = 'q' + (++UID).toString(36) + '_'; return { id: (n) => u + n, u: (n) => `url(#${u}${n})` }; }

// ---------------------------------------------------------------- families
/** Carbon: graphite tile, coloured ambient glow behind the symbol, glass sheen. draw(k) → {defs, body}. */
function carbon(glow, draw, gy = 52) {
  const k = K(), d = draw(k);
  return `<defs>${RG(k.id('bg'), [50, 22, 92], [[0, '#3a3e48'], [0.5, '#1b1d23'], [1, '#0b0c0f']])}${RG(k.id('amb'), [50, gy, 42], [[0, glow, 0.42], [0.6, glow, 0.08], [1, glow, 0]])}` +
    `${LG(k.id('sh'), [0, 0, 0, 56], [[0, '#fff', 0.13], [1, '#fff', 0]])}` +
    `<filter id="${k.id('gl')}" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="2.4" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>${d.defs || ''}</defs>` +
    `<rect width="100" height="100" fill="${k.u('bg')}"/><rect width="100" height="100" fill="${k.u('amb')}"/>${d.body}<rect width="100" height="56" fill="${k.u('sh')}"/>`;
}
/** Vivid: diagonal two-tone gradient (userSpaceOnUse, so `k.u('bg')` also works for cut-outs), white symbol with a soft shadow. */
function vivid(c1, c2, draw) {
  const k = K(), d = draw(k);
  return `<defs>${LG(k.id('bg'), [8, 0, 92, 100], [[0, c1], [1, c2]])}${RG(k.id('sh'), [26, 8, 74], [[0, '#fff', 0.32], [1, '#fff', 0]])}` +
    `<filter id="${k.id('ds')}" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="2.6" stdDeviation="2.4" flood-color="#000" flood-opacity=".26"/></filter>${d.defs || ''}</defs>` +
    `<rect width="100" height="100" fill="${k.u('bg')}"/><rect width="100" height="100" fill="${k.u('sh')}"/><g filter="${k.u('ds')}">${d.body}</g>`;
}
/** Object: soft studio backdrop, a dimensional object, blurred contact shadow (k.u('blur')). */
function object(b1, b2, draw) {
  const k = K(), d = draw(k);
  return `<defs>${LG(k.id('bg'), [0, 0, 0, 100], [[0, b1], [1, b2]])}${RG(k.id('vig'), [50, 40, 70], [[0.6, '#000', 0], [1, '#000', 0.1]])}` +
    `<filter id="${k.id('blur')}" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="3"/></filter>` +
    `<filter id="${k.id('ds')}" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="2.5" stdDeviation="2.2" flood-color="#000" flood-opacity=".28"/></filter>${d.defs || ''}</defs>` +
    `<rect width="100" height="100" fill="${k.u('bg')}"/><rect width="100" height="100" fill="${k.u('vig')}"/>${d.body}`;
}
const shadowEl = (k, cx, cy, rx, ry, o = 0.35) => `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="#000" opacity="${o}" filter="${k.u('blur')}"/>`;
const W = '#fff';

// ---------------------------------------------------------------- icons
export const ICON_SETS = {
  // ---------------------------------------------------------------- Tune
  configurator: {
    name: 'Tune',
    a: () => carbon('#22e3c4', (k) => {
      const tracks = [[30, 62], [50, 36], [70, 52]];
      return {
        defs: LG(k.id('lit'), [0, 78, 0, 22], [[0, '#18c9ff'], [1, '#2cf5c4']]) + LG(k.id('cap'), [0, -5, 0, 5], [[0, '#f4f6f9'], [1, '#9aa1ad']]),
        body: tracks.map(([x, y]) => `<line x1="${x}" y1="22" x2="${x}" y2="78" stroke="#2c3038" stroke-width="6" stroke-linecap="round"/>` +
          `<line x1="${x}" y1="${y}" x2="${x}" y2="78" stroke="${k.u('lit')}" stroke-width="6" stroke-linecap="round" filter="${k.u('gl')}"/>` +
          `<g transform="translate(${x} ${y})"><rect x="-10.5" y="-6.5" width="21" height="13" rx="4" fill="#000" opacity=".45" transform="translate(0 2.5)"/><rect x="-10.5" y="-6.5" width="21" height="13" rx="4" fill="${k.u('cap')}"/><rect x="-7.5" y="-1.2" width="15" height="2.4" rx="1.2" fill="#22e3c4"/></g>`).join(''),
      };
    }),
    b: () => vivid('#16d1b4', '#0a63d6', (k) => {
      const front = 'M33 33 L67 39 M33 45 L67 51 M33 57 L67 63', back = 'M67 39 L33 45 M67 51 L33 57 M67 63 L33 69';
      return {
        body: `<rect x="34" y="16" width="32" height="9" rx="3.5" fill="${W}"/><rect x="46.5" y="25" width="7" height="18" fill="${W}" opacity=".85"/>` +
          `<path d="${back}" stroke="${W}" stroke-width="5" stroke-linecap="round" opacity=".45"/>` +
          `<rect x="41" y="42" width="18" height="32" rx="4" fill="${W}" opacity=".7"/>` +
          `<path d="M33 33 L67 39" stroke="${W}" stroke-width="5.5" stroke-linecap="round"/><path d="${front}" stroke="${W}" stroke-width="5.5" stroke-linecap="round"/>` +
          `<rect x="35" y="72" width="30" height="8" rx="3.5" fill="${W}"/><circle cx="50" cy="85" r="5.5" fill="none" stroke="${W}" stroke-width="4"/>`,
      };
    }),
    c: () => object('#eef1f5', '#cbd1da', (k) => {
      const leds = Array.from({ length: 11 }, (_, i) => { const a = 135 + i * 27, [x, y] = pt(50, 52, 39, a), on = i < 8; return `<circle cx="${x}" cy="${y}" r="${on ? 2.6 : 2.1}" fill="${on ? '#1ee0b0' : '#9aa1ac'}" ${on ? `filter="${k.u('led')}"` : ''}/>`; }).join('');
      return {
        defs: LG(k.id('m'), [0, 22, 0, 84], [[0, '#fdfdfe'], [0.55, '#c4c9d2'], [1, '#8e95a1']]) + RG(k.id('top'), [42, 40, 30], [[0, '#ffffff'], [0.7, '#dfe3e9'], [1, '#c3c8d1']]) +
          `<filter id="${k.id('led')}" x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation="1.2" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>`,
        body: leds + shadowEl(k, 50, 74, 25, 6, 0.4) + `<circle cx="50" cy="54" r="29" fill="#7d8491"/><circle cx="50" cy="52" r="29" fill="${k.u('m')}"/>` +
          ticks(50, 52, 25.5, 29, 0, 350, 36, 'stroke="#8e95a1" stroke-width="1.6" opacity=".7"') +
          `<circle cx="50" cy="52" r="22" fill="${k.u('top')}"/><circle cx="50" cy="52" r="22" fill="none" stroke="#fff" stroke-width="1" opacity=".8"/>` +
          `<g transform="rotate(40 50 52)"><rect x="47.6" y="32" width="4.8" height="15" rx="2.4" fill="#ff3b4e"/></g>`,
      };
    }),
  },

  // ---------------------------------------------------------------- Paint
  paint: {
    name: 'Paint',
    a: () => carbon('#ff4fd1', (k) => {
      const hues = ['#ff3b4e', '#ff7a1a', '#ffc21a', '#c6f03a', '#3ddc84', '#1fd6c9', '#2fb8ff', '#3e6bff', '#7a5cff', '#b44dff', '#ff4fd1', '#ff3b8a'];
      return {
        defs: LG(k.id('drop'), [0, 34, 0, 66], [[0, '#ffffff'], [1, '#d9dde6']]),
        body: `<g filter="${k.u('gl')}">${hues.map((c, i) => `<path d="${sector(50, 50, 23, 33, i * 30 - 90 + 2, i * 30 - 60 - 2)}" fill="${c}"/>`).join('')}</g>` +
          `<path d="M50 35 C56 43 61 49 61 55 a11 11 0 0 1 -22 0 C39 49 44 43 50 35 Z" fill="${k.u('drop')}"/><ellipse cx="45.5" cy="54" rx="2.4" ry="4" fill="#fff" opacity=".9"/>`,
      };
    }),
    b: () => vivid('#ff3d7f', '#ff9a2e', (k) => ({
      body: `<path d="M24 50 C34 44 46 56 58 48 S72 44 78 48" fill="none" stroke="${W}" stroke-width="7" stroke-linecap="round" opacity=".45"/>` +
        `<rect x="20" y="20" width="50" height="20" rx="7" fill="${W}"/><path d="M26 26 H64" stroke="${k.u('bg')}" stroke-width="2" stroke-linecap="round" opacity=".35"/>` +
        `<path d="M70 30 H77 a3 3 0 0 1 3 3 V45 a3 3 0 0 1 -3 3 H50 V58" fill="none" stroke="${W}" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"/>` +
        `<rect x="44" y="56" width="12" height="27" rx="6" fill="${W}"/>`,
    })),
    c: () => object('#fff4e6', '#f1d6b8', (k) => {
      const mist = [[30, 30, 2.6, '#ff3b8a'], [24, 24, 2, '#7a5cff'], [33, 22, 1.8, '#2fb8ff'], [26, 34, 1.6, '#ffc21a'], [20, 29, 1.4, '#ff3b8a'], [29, 17, 1.3, '#3ddc84'], [37, 27, 1.4, '#ff7a1a']];
      return {
        defs: LG(k.id('can'), [36, 0, 66, 0], [[0, '#8e0d22'], [0.18, '#d31d39'], [0.42, '#ff8a95'], [0.6, '#ff3b4e'], [1, '#7d0a1d']]) +
          LG(k.id('cap'), [41, 0, 59, 0], [[0, '#d7dbe2'], [0.4, '#ffffff'], [1, '#9aa1ad']]) + LG(k.id('lab'), [36, 0, 66, 0], [[0, '#d9d4ca'], [0.42, '#ffffff'], [1, '#cfc9bd']]),
        body: mist.map(([x, y, r, c]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}" opacity=".85"/>`).join('') +
          `<path d="M41 31 L33 26" stroke="#ff3b8a" stroke-width="5" stroke-linecap="round" opacity=".18"/>` +
          shadowEl(k, 51, 84, 18, 4, 0.4) +
          `<rect x="45" y="26" width="7" height="6" rx="1.5" fill="#5f6570"/><rect x="41" y="30" width="18" height="10" rx="3" fill="${k.u('cap')}"/>` +
          `<path d="M36 44 Q36 38 44 38 H56 Q64 38 64 44 Z" fill="${k.u('cap')}"/>` +
          `<rect x="36" y="43" width="28" height="40" rx="4" fill="${k.u('can')}"/>` +
          `<rect x="36" y="53" width="28" height="17" fill="${k.u('lab')}"/><path d="M36 61 h28" stroke="#ffc21a" stroke-width="3.5"/><path d="M36 65.5 h28" stroke="#2fb8ff" stroke-width="2.5"/>` +
          `<rect x="40" y="45" width="3" height="36" rx="1.5" fill="#fff" opacity=".35"/>`,
      };
    }),
  },

  // ---------------------------------------------------------------- Lighting
  lighting: {
    name: 'Lighting',
    a: () => carbon('#ffd88a', (k) => ({
      defs: RG(k.id('lens'), [37, 48, 11], [[0, '#ffffff'], [0.45, '#dff3ff'], [0.75, '#6fb7ff'], [1, '#14223a']]) + LG(k.id('h'), [0, 30, 0, 68], [[0, '#2a2d35'], [1, '#121418']]),
      body: `<g transform="translate(50 49) scale(1.08) translate(-50 -48)"><path d="M18 46 Q20 34 34 32 L78 30 Q86 30 83 39 L77 59 Q75 66 66 66 L30 66 Q18 66 18 56 Z" fill="${k.u('h')}" stroke="#454955" stroke-width="1.5"/>` +
        `<path d="M24 43 Q28 37 40 36 L77 34.5" fill="none" stroke="#fff" stroke-width="3.6" stroke-linecap="round" filter="${k.u('gl')}"/>` +
        `<path d="M24 43 Q28 37 40 36 L77 34.5" fill="none" stroke="#ffd88a" stroke-width="1.4" stroke-linecap="round"/>` +
        `<circle cx="38" cy="52" r="9.5" fill="#0b0c0f" stroke="#5a5f6b" stroke-width="1.2"/><circle cx="38" cy="52" r="7.5" fill="${k.u('lens')}" filter="${k.u('gl')}"/>` +
        `<circle cx="59" cy="51" r="8.5" fill="#0b0c0f" stroke="#5a5f6b" stroke-width="1.2"/><circle cx="59" cy="51" r="6.6" fill="${k.u('lens')}" filter="${k.u('gl')}"/>` +
        `<path d="M70 57 h6 M69 61 h5" stroke="#ff9f1c" stroke-width="2.4" stroke-linecap="round" filter="${k.u('gl')}"/></g>`,
    }), 48),
    b: () => vivid('#ffbf1a', '#ff5a1a', () => ({
      body: `<path d="M46 29 C63 29 72 39 72 50 C72 61 63 71 46 71 Z" fill="${W}"/>` +
        `<path d="M21 36 H37 M21 45.5 H37 M21 55 H37 M21 64.5 H37" stroke="${W}" stroke-width="6" stroke-linecap="round"/>`,
    })),
    c: () => object('#14204a', '#070b1d', (k) => ({
      defs: RG(k.id('halo'), [50, 42, 40], [[0, '#ffd85a', 0.55], [0.5, '#ffb21a', 0.14], [1, '#ffb21a', 0]]) +
        RG(k.id('glass'), [44, 34, 26], [[0, '#fffef0'], [0.4, '#ffe680'], [0.85, '#ffb81f'], [1, '#e8930c']]) +
        LG(k.id('base'), [40, 0, 60, 0], [[0, '#6b717c'], [0.45, '#e9ecf0'], [1, '#5c626d']]),
      body: `<rect width="100" height="100" fill="${k.u('halo')}"/>` +
        `<path d="M50 16 C64 16 72 27 72 38 C72 47 66 52 62 58 C60 61 60 63 60 66 H40 C40 63 40 61 38 58 C34 52 28 47 28 38 C28 27 36 16 50 16 Z" fill="${k.u('glass')}"/>` +
        `<path d="M44 58 L44 47 L47 42 L50 47 L53 42 L56 47 L56 58" fill="none" stroke="#fff6c8" stroke-width="2" stroke-linejoin="round"/>` +
        `<path d="M37 26 Q40 21 46 20" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".85" fill="none"/>` +
        `<rect x="39" y="66" width="22" height="5" rx="2" fill="${k.u('base')}"/><rect x="40" y="71" width="20" height="4.5" rx="2" fill="${k.u('base')}"/><rect x="41" y="75.5" width="18" height="4.5" rx="2" fill="${k.u('base')}"/>` +
        `<path d="M44 80 h12 l-3 5 h-6 Z" fill="#3a3e47"/>`,
    })),
  },

  // ---------------------------------------------------------------- Telemetry
  telemetry: {
    name: 'Telemetry',
    a: () => carbon('#2de2ff', (k) => {
      const tr = 'M20 64 C27 64 29 44 36 44 S44 58 50 56 S58 30 65 32 S74 50 80 42';
      return {
        defs: LG(k.id('fill'), [0, 30, 0, 74], [[0, '#2de2ff', 0.42], [1, '#2de2ff', 0]]) + LG(k.id('ln'), [20, 0, 80, 0], [[0, '#2de2ff'], [1, '#7cffb2']]),
        body: `<path d="M20 30 H80 M20 44 H80 M20 58 H80 M20 72 H80" stroke="#fff" stroke-width=".8" opacity=".09"/><path d="M35 26 V74 M50 26 V74 M65 26 V74" stroke="#fff" stroke-width=".8" opacity=".09"/>` +
          `<path d="M20 70 C27 70 30 58 37 60 S45 66 52 64 S60 52 66 54 S75 60 80 58" fill="none" stroke="#ff5ca8" stroke-width="2" stroke-linecap="round" opacity=".55"/>` +
          `<path d="${tr} V74 H20 Z" fill="${k.u('fill')}"/><path d="${tr}" fill="none" stroke="${k.u('ln')}" stroke-width="3.2" stroke-linecap="round" filter="${k.u('gl')}"/>` +
          `<circle cx="80" cy="42" r="6" fill="#7cffb2" opacity=".25"/><circle cx="80" cy="42" r="3.2" fill="#fff"/>`,
      };
    }),
    b: () => vivid('#12c9d6', '#0a55c4', (k) => ({
      body: `<path d="${arc(50, 54, 27, 150, 390)}" fill="none" stroke="${W}" stroke-width="7" stroke-linecap="round" opacity=".38"/>` +
        `<path d="${arc(50, 54, 27, 150, 318)}" fill="none" stroke="${W}" stroke-width="7" stroke-linecap="round"/>` +
        ticks(50, 54, 17, 20, 160, 380, 9, `stroke="${W}" stroke-width="2.4" stroke-linecap="round" opacity=".8"`) +
        `<line x1="50" y1="54" x2="${pt(50, 54, 22, 318).join('" y2="')}" stroke="${W}" stroke-width="4.5" stroke-linecap="round"/><circle cx="50" cy="54" r="6" fill="${W}"/><circle cx="50" cy="54" r="2.4" fill="${k.u('bg')}"/>` +
        `<rect x="40" y="70" width="20" height="6" rx="3" fill="${W}" opacity=".9"/>`,
    })),
    c: () => object('#f3f5f8', '#cfd5de', (k) => {
      const C = [50, 50];
      return {
        defs: LG(k.id('bz'), [0, 14, 0, 86], [[0, '#ffffff'], [0.5, '#a9b0bb'], [1, '#e9ecf0']]) + RG(k.id('face'), [50, 40, 34], [[0, '#2b2f37'], [1, '#0c0d10']]) +
          LG(k.id('gl'), [0, 18, 0, 50], [[0, '#fff', 0.28], [1, '#fff', 0]]),
        body: shadowEl(k, 50, 84, 28, 5, 0.35) + `<circle cx="${C[0]}" cy="${C[1]}" r="35" fill="${k.u('bz')}"/><circle cx="50" cy="50" r="31" fill="#5c626d"/><circle cx="50" cy="50" r="30" fill="${k.u('face')}"/>` +
          `<path d="${arc(50, 50, 25, 135, 255)}" fill="none" stroke="#3ddc84" stroke-width="3.6"/><path d="${arc(50, 50, 25, 257, 345)}" fill="none" stroke="#ffd23f" stroke-width="3.6"/><path d="${arc(50, 50, 25, 347, 405)}" fill="none" stroke="#ff3b4e" stroke-width="3.6"/>` +
          ticks(50, 50, 18, 21.5, 135, 405, 10, (i) => `stroke="#e9ebf0" stroke-width="${i % 3 === 0 ? 2.4 : 1.4}" stroke-linecap="round"`) +
          `<g transform="rotate(-38 50 50)"><path d="M48.6 52 L50 24 L51.4 52 Z" fill="#000" opacity=".4" transform="translate(1.5 2)"/><path d="M48.4 54 L50 24 L51.6 54 Z" fill="#ff3b4e"/></g><circle cx="50" cy="50" r="4.4" fill="#e9ecf0"/><circle cx="50" cy="50" r="1.8" fill="#2b2f37"/>` +
          `<rect x="42" y="62" width="16" height="6" rx="2" fill="#16181d"/><rect x="44" y="64" width="8" height="2" rx="1" fill="#3ddc84"/>` +
          `<path d="M20 50 A30 30 0 0 1 80 50 Q50 38 20 50 Z" fill="${k.u('gl')}"/>`,
      };
    }),
  },

  // ---------------------------------------------------------------- Team Radio
  radio: {
    name: 'Team Radio',
    a: () => carbon('#3dff8e', (k) => ({
      defs: LG(k.id('m'), [0, 26, 0, 56], [[0, '#7dffb7'], [1, '#16c969']]),
      body: `<g fill="none" stroke-linecap="round" filter="${k.u('gl')}">` +
        `<rect x="42" y="24" width="16" height="30" rx="8" stroke="${k.u('m')}" stroke-width="3.6"/>` +
        `<path d="M34 46 a16 16 0 0 0 32 0" stroke="#3dff8e" stroke-width="3.4"/><path d="M50 62 v9 M42 72 h16" stroke="#3dff8e" stroke-width="3.4"/>` +
        `<path d="${arc(50, 40, 25, 200, 240)} M${pt(50, 40, 25, -60).join(' ')} A25 25 0 0 1 ${pt(50, 40, 25, -20).join(' ')}" stroke="#3dff8e" stroke-width="2.8" opacity=".7"/>` +
        `<path d="${arc(50, 40, 32, 196, 244)} M${pt(50, 40, 32, -64).join(' ')} A32 32 0 0 1 ${pt(50, 40, 32, -16).join(' ')}" stroke="#3dff8e" stroke-width="2.4" opacity=".38"/></g>` +
        `<path d="M46 33 h8 M46 38 h8 M46 43 h8" stroke="#3dff8e" stroke-width="1.6" stroke-linecap="round" opacity=".6"/>`,
    }), 46),
    b: () => vivid('#22d66e', '#0b8a6e', () => ({
      body: `<path d="M27 58 v-9 a23 23 0 0 1 46 0 v9" fill="none" stroke="${W}" stroke-width="6.5" stroke-linecap="round"/>` +
        `<rect x="21" y="50" width="15" height="25" rx="7" fill="${W}"/><rect x="64" y="50" width="15" height="25" rx="7" fill="${W}"/>` +
        `<path d="M27 72 q2 11 16 11 h3" fill="none" stroke="${W}" stroke-width="4" stroke-linecap="round"/><rect x="45" y="79" width="11" height="7" rx="3.5" fill="${W}"/>`,
    })),
    c: () => object('#e9f8ef', '#c4e6d2', (k) => ({
      defs: LG(k.id('b'), [32, 0, 68, 0], [[0, '#1b1d22'], [0.3, '#3c4049'], [0.55, '#2a2d34'], [1, '#121317']]) + LG(k.id('sc'), [0, 34, 0, 46], [[0, '#7dffb7'], [1, '#22c46a']]),
      body: shadowEl(k, 50, 86, 20, 4, 0.4) + `<rect x="57" y="10" width="5" height="22" rx="2.5" fill="#2a2d34"/><rect x="58" y="11" width="1.6" height="18" rx=".8" fill="#5c626d"/>` +
        `<rect x="34" y="28" width="32" height="56" rx="8" fill="${k.u('b')}"/><rect x="34" y="28" width="32" height="56" rx="8" fill="none" stroke="#5c626d" stroke-width="1"/>` +
        `<rect x="39" y="33" width="22" height="13" rx="3" fill="${k.u('sc')}"/><path d="M42 40 h4 M48 40 h9" stroke="#0d4f2a" stroke-width="2" stroke-linecap="round"/>` +
        Array.from({ length: 4 }, (_, r) => Array.from({ length: 4 }, (_, c) => `<circle cx="${42 + c * 5.4}" cy="${55 + r * 5.4}" r="1.5" fill="#0a0b0d"/>`).join('')).join('') +
        `<rect x="31" y="44" width="4" height="14" rx="2" fill="#ff7a1a"/><rect x="40" y="77" width="20" height="3" rx="1.5" fill="#5c626d"/>`,
    })),
  },

  // ---------------------------------------------------------------- Gallery
  gallery: {
    name: 'Gallery',
    a: () => carbon('#ff6f91', (k) => ({
      defs: LG(k.id('fr'), [24, 26, 76, 76], [[0, '#ff4fd1'], [1, '#ffb13d']]) + LG(k.id('sky'), [0, 32, 0, 70], [[0, '#ff6f91', 0.3], [1, '#ffb13d', 0.06]]),
      body: `<rect x="30" y="22" width="48" height="40" rx="7" fill="none" stroke="#ff6f91" stroke-width="2" opacity=".35" transform="rotate(8 54 42)"/>` +
        `<rect x="22" y="32" width="54" height="44" rx="8" fill="${k.u('sky')}" stroke="${k.u('fr')}" stroke-width="3.2" filter="${k.u('gl')}"/>` +
        `<circle cx="60" cy="45" r="5" fill="#ffd23f" filter="${k.u('gl')}"/>` +
        `<path d="M26 70 L40 52 L50 63 L57 56 L72 72" fill="none" stroke="${k.u('fr')}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round" filter="${k.u('gl')}"/>`,
    })),
    b: () => vivid('#ff5f6d', '#ffb347', (k) => ({
      body: `<rect x="30" y="20" width="46" height="46" rx="8" fill="${W}" opacity=".5" transform="rotate(10 53 43)"/>` +
        `<g transform="rotate(-6 48 52)"><rect x="22" y="30" width="52" height="46" rx="8" fill="${W}"/>` +
        `<path d="M27 71 L41 53 L51 63 L57 57 L69 71 Z" fill="${k.u('bg')}"/><circle cx="59" cy="44" r="5.5" fill="${k.u('bg')}"/></g>`,
    })),
    c: () => object('#f5f1ff', '#ddd5f3', (k) => {
      const pol = (rot, tx, ty, s1, s2, hill) => `<g transform="translate(${tx} ${ty}) rotate(${rot})"><rect x="-17" y="-20" width="34" height="40" rx="2" fill="#fff" filter="${k.u('ds')}"/>` +
        `<rect x="-14" y="-17" width="28" height="27" fill="${k.u(s1)}"/><path d="M-14 10 L-14 2 Q-6 -6 2 2 T14 -1 L14 10 Z" fill="${hill}"/><circle cx="6" cy="-9" r="3.4" fill="#fff6b3"/></g>`;
      return {
        defs: LG(k.id('s1'), [0, -17, 0, 10], [[0, '#59b7ff'], [1, '#bde4ff']]) + LG(k.id('s2'), [0, -17, 0, 10], [[0, '#ff7a59'], [1, '#ffd08a']]) + LG(k.id('s3'), [0, -17, 0, 10], [[0, '#8e6cff'], [1, '#ff9ad5']]),
        body: shadowEl(k, 50, 80, 26, 4, 0.25) + pol(-16, 36, 52, 's3', 0, '#5a3fb8') + pol(14, 64, 50, 's2', 0, '#c2412b') + pol(-2, 50, 56, 's1', 0, '#2e9b5a'),
      };
    }),
  },

  // ---------------------------------------------------------------- Marketplace
  store: {
    name: 'Marketplace',
    a: () => carbon('#ff3d6e', (k) => ({
      defs: LG(k.id('s'), [26, 30, 74, 80], [[0, '#ff3d8a'], [1, '#ff8a3d']]),
      body: `<g fill="none" stroke-linejoin="round" stroke-linecap="round" filter="${k.u('gl')}">` +
        `<path d="M27 38 h46 l-3.5 35 a5 5 0 0 1 -5 4.5 H35.5 a5 5 0 0 1 -5 -4.5 Z" stroke="${k.u('s')}" stroke-width="3.4"/>` +
        `<path d="M39 44 v-10 a11 11 0 0 1 22 0 v10" stroke="${k.u('s')}" stroke-width="3.4"/></g>` +
        `<path d="M50 50 l2.6 5.4 5.9 .8 -4.3 4.1 1 5.9 -5.2 -2.8 -5.2 2.8 1 -5.9 -4.3 -4.1 5.9 -.8 Z" fill="#ffd23f" filter="${k.u('gl')}"/>`,
    })),
    b: () => vivid('#ff2e63', '#ff7a3d', (k) => ({
      body: `<path d="M38 40 v-6 a12 12 0 0 1 24 0 v6" fill="none" stroke="${W}" stroke-width="6" stroke-linecap="round"/>` +
        `<path d="M25 38 h50 l-4 37 a6 6 0 0 1 -6 5.5 H35 a6 6 0 0 1 -6 -5.5 Z" fill="${W}"/>` +
        `<path d="M50 49 l3.2 6.6 7.2 1 -5.2 5 1.3 7.2 -6.5 -3.5 -6.5 3.5 1.3 -7.2 -5.2 -5 7.2 -1 Z" fill="${k.u('bg')}"/>`,
    })),
    c: () => object('#fff3ea', '#f3d6c3', (k) => ({
      defs: LG(k.id('f'), [28, 0, 62, 0], [[0, '#e21d48'], [1, '#ff5470']]) + LG(k.id('s'), [62, 0, 74, 0], [[0, '#a3102f'], [1, '#c4163c']]),
      body: shadowEl(k, 52, 84, 26, 4, 0.35) +
        `<path d="M40 38 C40 22 56 22 56 38" fill="none" stroke="#5c1020" stroke-width="3" stroke-linecap="round"/>` +
        `<path d="M62 34 L74 30 L74 76 L62 82 Z" fill="${k.u('s')}"/><path d="M28 34 H62 V82 H28 Z" fill="${k.u('f')}"/><path d="M28 34 H62 L74 30 H40 Z" fill="#7a0c22"/>` +
        `<path d="M36 40 C36 24 54 24 54 40" fill="none" stroke="#fff" stroke-width="3.2" stroke-linecap="round"/><circle cx="36" cy="40" r="2" fill="#ffd8de"/><circle cx="54" cy="40" r="2" fill="#ffd8de"/>` +
        `<rect x="28" y="34" width="34" height="5" fill="#fff" opacity=".18"/>` +
        `<path d="M45 52 l2.4 5 5.5 .7 -4 3.8 1 5.5 -4.9 -2.6 -4.9 2.6 1 -5.5 -4 -3.8 5.5 -.7 Z" fill="#ffd23f"/>`,
    })),
  },

  // ---------------------------------------------------------------- Settings
  settings: {
    name: 'Settings',
    a: () => carbon('#4da3ff', (k) => ({
      defs: LG(k.id('g'), [20, 20, 80, 80], [[0, '#7cc4ff'], [1, '#3e6bff']]),
      body: `<path d="${gearPath(50, 50, 31, 24, 10)}" fill="#0f1116" stroke="${k.u('g')}" stroke-width="3" stroke-linejoin="round" filter="${k.u('gl')}"/>` +
        `<circle cx="50" cy="50" r="13" fill="none" stroke="${k.u('g')}" stroke-width="3" filter="${k.u('gl')}"/><circle cx="50" cy="50" r="4.5" fill="#7cc4ff"/>` +
        `<path d="${arc(50, 50, 18.5, 200, 320)}" fill="none" stroke="#7cc4ff" stroke-width="1.6" stroke-linecap="round" opacity=".6"/>`,
    }), 50),
    b: () => vivid('#7d8799', '#343a48', (k) => ({
      body: `<rect x="24" y="27" width="52" height="20" rx="10" fill="${W}"/><circle cx="66" cy="37" r="7" fill="${k.u('bg')}"/>` +
        `<rect x="24" y="53" width="52" height="20" rx="10" fill="${W}" opacity=".5"/><circle cx="34" cy="63" r="7.5" fill="${W}"/>`,
    })),
    c: () => object('#f1f3f6', '#cdd2da', (k) => ({
      defs: LG(k.id('m'), [18, 18, 82, 82], [[0, '#ffffff'], [0.45, '#bcc2cc'], [0.7, '#e3e6eb'], [1, '#858c98']]) + RG(k.id('h'), [50, 50, 13], [[0, '#2a2d34'], [0.8, '#4a4f59'], [1, '#9aa1ad']]) +
        LG(k.id('br'), [60, 60, 86, 86], [[0, '#ffd27a'], [1, '#b8781a']]),
      body: shadowEl(k, 50, 82, 26, 5, 0.35) +
        `<path d="${gearPath(72, 72, 14, 10.5, 8)}" fill="${k.u('br')}"/><circle cx="72" cy="72" r="4" fill="#7a4d10"/>` +
        `<path d="${gearPath(46, 48, 30, 23, 10)}" fill="#6f7682" transform="translate(0 2.5)"/><path d="${gearPath(46, 46, 30, 23, 10)}" fill="${k.u('m')}"/>` +
        `<circle cx="46" cy="46" r="19" fill="none" stroke="#fff" stroke-width="1.2" opacity=".7"/><circle cx="46" cy="46" r="11" fill="${k.u('h')}"/>`,
    })),
  },

  // ---------------------------------------------------------------- Cockpit
  cockpit: {
    name: 'Cockpit',
    a: () => carbon('#5a7bff', (k) => ({
      body: `<rect x="14" y="30" width="72" height="42" rx="21" fill="#0d0f13" stroke="#3a3e48" stroke-width="1.5"/>` +
        `<path d="${arc(35, 51, 13, 140, 400)}" fill="none" stroke="#2a2e37" stroke-width="3.4" stroke-linecap="round"/><path d="${arc(35, 51, 13, 140, 300)}" fill="none" stroke="#2de2ff" stroke-width="3.4" stroke-linecap="round" filter="${k.u('gl')}"/>` +
        `<path d="${arc(65, 51, 13, 140, 400)}" fill="none" stroke="#2a2e37" stroke-width="3.4" stroke-linecap="round"/><path d="${arc(65, 51, 13, 140, 350)}" fill="none" stroke="#ff3b4e" stroke-width="3.4" stroke-linecap="round" filter="${k.u('gl')}"/>` +
        `<line x1="35" y1="51" x2="${pt(35, 51, 9, 300).join('" y2="')}" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/><line x1="65" y1="51" x2="${pt(65, 51, 9, 350).join('" y2="')}" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/>` +
        `<circle cx="35" cy="51" r="2.2" fill="#fff"/><circle cx="65" cy="51" r="2.2" fill="#fff"/><rect x="45" y="63" width="10" height="3" rx="1.5" fill="#3ddc84" filter="${k.u('gl')}"/>`,
    })),
    b: () => vivid('#6a5cff', '#2a1f9e', () => ({
      body: `<path d="M50 20 a30 30 0 0 1 28 40 L72 72 a6 6 0 0 1 -5.5 4 H33.5 a6 6 0 0 1 -5.5 -4 L22 60 A30 30 0 0 1 50 20 Z M50 28 a22 22 0 0 0 -21 28.5 L33 68 h34 l4 -11.5 A22 22 0 0 0 50 28 Z" fill="${W}" fill-rule="evenodd"/>` +
        `<path d="M27 50 Q50 43 73 50 L66 58 H34 Z" fill="${W}"/><path d="M44 58 L46 68 H54 L56 58 Z" fill="${W}"/><circle cx="50" cy="54" r="6" fill="${W}" opacity=".55"/>` +
        `<rect x="47.5" y="20" width="5" height="8" rx="1.5" fill="#ff7a3d"/>`,
    })),
    c: () => object('#eef1f8', '#c9cfdd', (k) => ({
      defs: LG(k.id('bz'), [0, 26, 0, 76], [[0, '#4a4f5a'], [1, '#14161b']]) + LG(k.id('rpm'), [20, 0, 80, 0], [[0, '#2de2ff'], [0.6, '#7cffb2'], [0.85, '#ffd23f'], [1, '#ff3b4e']]) +
        LG(k.id('gl'), [0, 28, 0, 52], [[0, '#fff', 0.22], [1, '#fff', 0]]),
      body: shadowEl(k, 50, 80, 32, 4, 0.35) + `<rect x="12" y="26" width="76" height="50" rx="12" fill="${k.u('bz')}"/><rect x="16" y="30" width="68" height="42" rx="9" fill="#06070a"/>` +
        `<path d="${arc(50, 64, 28, 200, 340)}" fill="none" stroke="#1d2027" stroke-width="5"/><path d="${arc(50, 64, 28, 200, 318)}" fill="none" stroke="${k.u('rpm')}" stroke-width="5"/>` +
        `<text x="50" y="62" text-anchor="middle" font-family="Outfit, system-ui, sans-serif" font-weight="700" font-size="16" fill="#fff">128</text>` +
        `<text x="50" y="69.5" text-anchor="middle" font-family="Outfit, system-ui, sans-serif" font-weight="600" font-size="5" fill="#8a909b">KM/H</text>` +
        `<rect x="22" y="36" width="8" height="2.4" rx="1.2" fill="#3ddc84"/><rect x="70" y="36" width="8" height="2.4" rx="1.2" fill="#ff9f1c"/>` +
        `<path d="M16 39 Q16 30 25 30 H75 Q84 30 84 39 Q50 50 16 39 Z" fill="${k.u('gl')}"/>`,
    })),
  },

  // ---------------------------------------------------------------- Messages
  messaging: {
    name: 'Messages',
    a: () => carbon('#3e91ff', (k) => ({
      defs: LG(k.id('s'), [22, 24, 78, 76], [[0, '#5ab8ff'], [1, '#6a5cff']]),
      body: `<path d="M34 26 H66 a14 14 0 0 1 14 14 v12 a14 14 0 0 1 -14 14 H46 l-11 9 v-9.4 A14 14 0 0 1 20 52 V40 a14 14 0 0 1 14 -14 Z" fill="none" stroke="${k.u('s')}" stroke-width="3.4" stroke-linejoin="round" filter="${k.u('gl')}"/>` +
        `<circle cx="38" cy="46" r="3.6" fill="#5ab8ff" filter="${k.u('gl')}"/><circle cx="50" cy="46" r="3.6" fill="#5ab8ff" opacity=".75"/><circle cx="62" cy="46" r="3.6" fill="#5ab8ff" opacity=".45"/>`,
    }), 48),
    b: () => vivid('#3aa8ff', '#1d52f0', (k) => ({
      body: `<path d="M56 46 H72 a8 8 0 0 1 8 8 v8 a8 8 0 0 1 -8 8 h-1 v6 l-8 -6 H56 a8 8 0 0 1 -8 -8 v-8 a8 8 0 0 1 8 -8 Z" fill="${W}" opacity=".55"/>` +
        `<path d="M32 24 H60 a12 12 0 0 1 12 12 v10 a12 12 0 0 1 -12 12 H42 l-10 8 v-8 a12 12 0 0 1 -12 -12 V36 a12 12 0 0 1 12 -12 Z" fill="${W}"/>` +
        `<circle cx="35" cy="41" r="3.6" fill="${k.u('bg')}"/><circle cx="46" cy="41" r="3.6" fill="${k.u('bg')}"/><circle cx="57" cy="41" r="3.6" fill="${k.u('bg')}"/>`,
    })),
    c: () => object('#eef5ff', '#c8daf5', (k) => ({
      defs: LG(k.id('b'), [0, 22, 0, 62], [[0, '#5ab8ff'], [1, '#1d5cf0']]) + LG(k.id('w'), [0, 44, 0, 82], [[0, '#ffffff'], [1, '#dfe4ec']]) + LG(k.id('hl'), [0, 24, 0, 40], [[0, '#fff', 0.55], [1, '#fff', 0]]),
      body: shadowEl(k, 52, 84, 26, 4, 0.3) +
        `<path d="M50 44 H72 a10 10 0 0 1 10 10 v10 a10 10 0 0 1 -10 10 h-2 l1 8 -10 -8 H50 a10 10 0 0 1 -10 -10 V54 a10 10 0 0 1 10 -10 Z" fill="${k.u('w')}" filter="${k.u('ds')}"/>` +
        `<path d="M30 20 H58 a12 12 0 0 1 12 12 v10 a12 12 0 0 1 -12 12 H40 l-11 8 1.5 -8.2 A12 12 0 0 1 18 42 V32 a12 12 0 0 1 12 -12 Z" fill="${k.u('b')}" filter="${k.u('ds')}"/>` +
        `<path d="M30 22 H58 a10 10 0 0 1 10 9 Q44 36 20 31 a10 10 0 0 1 10 -9 Z" fill="${k.u('hl')}"/>` +
        `<circle cx="33" cy="37" r="3.2" fill="#fff"/><circle cx="44" cy="37" r="3.2" fill="#fff"/><circle cx="55" cy="37" r="3.2" fill="#fff"/>` +
        `<path d="M52 59 h20 M52 66 h12" stroke="#b9c2d0" stroke-width="3" stroke-linecap="round"/>`,
    })),
  },

  // ---------------------------------------------------------------- Exchange
  exchange: {
    name: 'Exchange',
    a: () => carbon('#a77bff', (k) => ({
      defs: LG(k.id('s'), [20, 20, 80, 80], [[0, '#c59bff'], [1, '#ff5ca8']]) + RG(k.id('coin'), [46, 44, 16], [[0, '#fff3b0'], [0.6, '#ffc21a'], [1, '#c77d00']]),
      body: `<g fill="none" stroke="${k.u('s')}" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round" filter="${k.u('gl')}">` +
        `<path d="${arc(50, 50, 28, 200, 330)}"/><path d="${pt(50, 50, 28, 330).join(' ').replace(/^/, 'M')} m-8 -2 l8 2 l1 -8"/>` +
        `<path d="${arc(50, 50, 28, 20, 150)}"/><path d="${pt(50, 50, 28, 150).join(' ').replace(/^/, 'M')} m8 2 l-8 -2 l-1 8"/></g>` +
        `<circle cx="50" cy="50" r="13" fill="${k.u('coin')}"/><circle cx="50" cy="50" r="9.5" fill="none" stroke="#a86400" stroke-width="1.4" opacity=".6"/><path d="M50 43 l4 7 -4 7 -4 -7 Z" fill="#a86400" opacity=".75"/>`,
    })),
    b: () => vivid('#9a5cff', '#e04bd2', (k) => ({
      body: `<circle cx="30" cy="36" r="11" fill="${W}"/><path d="M30 30 l4 6 -4 6 -4 -6 Z" fill="${k.u('bg')}"/>` +
        `<circle cx="70" cy="64" r="11" fill="${W}" opacity=".6"/><path d="M70 58 l4 6 -4 6 -4 -6 Z" fill="${k.u('bg')}"/>` +
        `<path d="M45 36 H74 M66 28 l8 8 -8 8" fill="none" stroke="${W}" stroke-width="6.5" stroke-linecap="round" stroke-linejoin="round"/>` +
        `<path d="M55 64 H26 M34 56 l-8 8 8 8" fill="none" stroke="${W}" stroke-width="6.5" stroke-linecap="round" stroke-linejoin="round"/>`,
    })),
    c: () => object('#f4f0ff', '#d9d0f5', (k) => {
      const coin = (y, top) => `<ellipse cx="42" cy="${y + 4}" rx="17" ry="6" fill="#b06d00"/><rect x="25" y="${y}" width="34" height="4" fill="${k.u('side')}"/><ellipse cx="42" cy="${y}" rx="17" ry="6" fill="${top ? k.u('top') : '#ffcc3d'}"/>`;
      return {
        defs: LG(k.id('side'), [25, 0, 59, 0], [[0, '#9a5b00'], [0.4, '#ffd45a'], [1, '#a86400']]) + RG(k.id('top'), [38, 0, 18, 38, 0], [[0, '#fff6c2'], [1, '#ffbf1a']]) +
          LG(k.id('sv'), [56, 30, 82, 66], [[0, '#ffffff'], [0.5, '#b9c0cb'], [1, '#7d8592']]),
        body: shadowEl(k, 50, 82, 28, 4, 0.3) + [76, 70, 64, 58, 52].map((y, i) => coin(y, i === 4)).join('') +
          `<ellipse cx="42" cy="52" rx="11" ry="3.6" fill="none" stroke="#c98a00" stroke-width="1.2"/>` +
          `<g transform="rotate(14 68 52)"><ellipse cx="68" cy="52" rx="7" ry="18" fill="#6f7682"/><ellipse cx="66" cy="52" rx="7" ry="18" fill="${k.u('sv')}"/><ellipse cx="66" cy="52" rx="4.5" ry="12" fill="none" stroke="#8e95a1" stroke-width="1"/></g>` +
          `<path d="M58 26 a14 14 0 0 1 16 4" fill="none" stroke="#7a5cff" stroke-width="3.2" stroke-linecap="round"/><path d="M70 25 l4.5 5 -6 2" fill="none" stroke="#7a5cff" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>`,
      };
    }),
  },

  // ---------------------------------------------------------------- Energy
  energy: {
    name: 'Energy',
    a: () => carbon('#46ff9b', (k) => ({
      defs: LG(k.id('ring'), [20, 80, 80, 20], [[0, '#2de2ff'], [0.5, '#46ff9b'], [1, '#e6ff3d']]) + LG(k.id('bolt'), [0, 26, 0, 74], [[0, '#f4ff8a'], [1, '#2fe07b']]),
      body: `<path d="${arc(50, 50, 30, 120, 420)}" fill="none" stroke="#23272f" stroke-width="5" stroke-linecap="round"/>` +
        `<path d="${arc(50, 50, 30, 120, 350)}" fill="none" stroke="${k.u('ring')}" stroke-width="5" stroke-linecap="round" filter="${k.u('gl')}"/>` +
        `<path d="M54 27 L37 53 H49 L45 73 L63 46 H51 Z" fill="${k.u('bolt')}" stroke="#d8ff9a" stroke-width="1" stroke-linejoin="round" filter="${k.u('gl')}"/>`,
    })),
    b: () => vivid('#36e07a', '#0a9a73', (k) => ({
      body: `<rect x="20" y="33" width="54" height="34" rx="8" fill="${W}"/><rect x="74" y="43" width="7" height="14" rx="3" fill="${W}"/>` +
        `<path d="M50 37 L38 52 H47 L44 63 L57 47 H48 Z" fill="${k.u('bg')}"/>`,
    })),
    c: () => object('#eafaf2', '#c2e8d5', (k) => ({
      defs: LG(k.id('b'), [30, 0, 70, 0], [[0, '#14161b'], [0.35, '#4a4f5a'], [0.6, '#2a2d34'], [1, '#0d0e11']]) + RG(k.id('face'), [50, 38, 16], [[0, '#3c4049'], [1, '#121317']]),
      body: shadowEl(k, 50, 86, 20, 4, 0.35) +
        `<path d="M50 76 C50 86 70 88 78 80" fill="none" stroke="#1b1d22" stroke-width="7" stroke-linecap="round"/>` +
        `<path d="M36 24 Q36 18 42 18 H58 Q64 18 64 24 V52 Q64 60 58 64 L54 76 H46 L42 64 Q36 60 36 52 Z" fill="${k.u('b')}"/>` +
        `<circle cx="50" cy="35" r="13" fill="${k.u('face')}" stroke="#2fe07b" stroke-width="1.8"/><circle cx="50" cy="35" r="13" fill="none" stroke="#2fe07b" stroke-width="4" opacity=".25"/>` +
        [[45, 30], [55, 30], [50, 39], [44.5, 38], [55.5, 38]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2.2" fill="#050506" stroke="#6f7682" stroke-width=".8"/>`).join('') +
        `<path d="M47 52 L44 58 H49 L47 63" fill="none" stroke="#2fe07b" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>` +
        `<rect x="39" y="20" width="3" height="40" rx="1.5" fill="#fff" opacity=".12"/>`,
    })),
  },

  // ---------------------------------------------------------------- Connect
  online: {
    name: 'Connect',
    a: () => carbon('#3e91ff', (k) => ({
      defs: LG(k.id('s'), [20, 20, 80, 80], [[0, '#5ae0ff'], [1, '#3e6bff']]),
      body: `<g fill="none" stroke="${k.u('s')}" stroke-width="2.6" filter="${k.u('gl')}"><circle cx="50" cy="50" r="25"/><ellipse cx="50" cy="50" rx="11" ry="25"/><path d="M25 50 H75 M29 37 H71 M29 63 H71"/></g>` +
        `<ellipse cx="50" cy="50" rx="36" ry="12" fill="none" stroke="#5ae0ff" stroke-width="1.6" opacity=".55" transform="rotate(-24 50 50)"/>` +
        `<circle cx="82" cy="37" r="4" fill="#ffd23f" filter="${k.u('gl')}"/><circle cx="20" cy="62" r="3" fill="#5ae0ff"/>`,
    })),
    b: () => vivid('#2f7bff', '#16c6ff', (k) => ({
      body: `<path d="M50 50 L28 32 M50 50 L72 32 M50 50 L50 77" stroke="${W}" stroke-width="4" stroke-linecap="round" opacity=".7"/>` +
        `<circle cx="50" cy="50" r="12" fill="${W}"/><circle cx="50" cy="47" r="4" fill="${k.u('bg')}"/><path d="M43 56 a7 6 0 0 1 14 0" fill="${k.u('bg')}"/>` +
        `<circle cx="27" cy="31" r="8" fill="${W}"/><circle cx="73" cy="31" r="8" fill="${W}"/><circle cx="50" cy="78" r="8" fill="${W}"/>`,
    })),
    c: () => object('#0d2257', '#040b22', (k) => ({
      defs: RG(k.id('p'), [42, 40, 30], [[0, '#7cc4ff'], [0.55, '#2f6bff'], [1, '#0b1d5c']]) + RG(k.id('at'), [50, 50, 32], [[0.78, '#5ab8ff', 0], [0.9, '#5ab8ff', 0.4], [1, '#5ab8ff', 0]]) +
        `<clipPath id="${k.id('c')}"><circle cx="50" cy="50" r="24"/></clipPath>`,
      body: `<circle cx="20" cy="22" r=".9" fill="#fff"/><circle cx="80" cy="18" r="1.1" fill="#fff" opacity=".8"/><circle cx="84" cy="70" r=".8" fill="#fff"/><circle cx="16" cy="76" r="1" fill="#fff" opacity=".7"/>` +
        `<path d="${arc(50, 50, 36, 180, 360).replace('A36 36', 'A36 11')}" fill="none" stroke="#ffd23f" stroke-width="2" opacity=".6" transform="rotate(-18 50 50)"/>` +
        `<circle cx="50" cy="50" r="30" fill="${k.u('at')}"/><circle cx="50" cy="50" r="24" fill="${k.u('p')}"/>` +
        `<g clip-path="url(#${k.id('c')})" fill="#7dffb7" opacity=".55"><path d="M30 38 q8 -8 16 -2 q4 6 -4 10 q-6 4 -4 10 q-6 2 -9 -6 q-3 -6 1 -12 Z"/><path d="M56 30 q10 0 14 8 q-6 2 -10 -2 q-6 -2 -4 -6 Z"/><path d="M56 54 q10 -4 14 4 q-2 10 -10 12 q-6 -6 -4 -16 Z"/></g>` +
        `<path d="${arc(50, 50, 36, 0, 180).replace('A36 36', 'A36 11')}" fill="none" stroke="#ffd23f" stroke-width="2.4" transform="rotate(-18 50 50)"/>` +
        `<circle cx="79" cy="62" r="3.4" fill="#ffd23f"/>`,
    })),
  },

  // ---------------------------------------------------------------- Wallet
  finance: {
    name: 'Wallet',
    a: () => carbon('#a77bff', (k) => ({
      defs: LG(k.id('e'), [18, 30, 82, 72], [[0, '#a77bff'], [0.5, '#5ae0ff'], [1, '#ff5ca8']]) + LG(k.id('c'), [18, 30, 82, 72], [[0, '#1d1a26'], [1, '#0a090e']]) + LG(k.id('chip'), [0, 40, 0, 52], [[0, '#ffe08a'], [1, '#c9921a']]),
      body: `<rect x="17" y="30" width="66" height="42" rx="7" fill="${k.u('c')}" stroke="${k.u('e')}" stroke-width="2.2" filter="${k.u('gl')}"/>` +
        `<rect x="25" y="40" width="13" height="10" rx="2.2" fill="${k.u('chip')}"/><path d="M25 45 h13 M31.5 40 v10" stroke="#9a6a10" stroke-width=".8"/>` +
        `<path d="M66 40 a6 6 0 0 1 0 10 M70 37 a10 10 0 0 1 0 16" fill="none" stroke="#c59bff" stroke-width="1.8" stroke-linecap="round"/>` +
        `<path d="M25 61 h7 M35 61 h7 M45 61 h7 M55 61 h7" stroke="#8a86a0" stroke-width="2.2" stroke-linecap="round"/>`,
    })),
    b: () => vivid('#18c99b', '#0a6a8a', (k) => ({
      body: `<rect x="28" y="22" width="40" height="26" rx="5" fill="${W}" opacity=".55" transform="rotate(-10 48 35)"/>` +
        `<path d="M22 38 a8 8 0 0 1 8 -8 H70 a8 8 0 0 1 8 8 v32 a8 8 0 0 1 -8 8 H30 a8 8 0 0 1 -8 -8 Z" fill="${W}"/>` +
        `<path d="M56 48 H80 V64 H56 a8 8 0 0 1 0 -16 Z" fill="${k.u('bg')}" opacity=".9"/><circle cx="58" cy="56" r="3.6" fill="${W}"/>`,
    })),
    c: () => object('#fbf3e9', '#ecd6bd', (k) => ({
      defs: LG(k.id('l'), [0, 38, 0, 82], [[0, '#9a5a32'], [1, '#5e321a']]) + LG(k.id('fl'), [0, 44, 0, 64], [[0, '#b36c3e'], [1, '#7a4223']]),
      body: shadowEl(k, 50, 84, 30, 4, 0.35) +
        `<rect x="26" y="22" width="40" height="26" rx="4" fill="#7a5cff" transform="rotate(-12 46 35)"/><rect x="34" y="20" width="40" height="26" rx="4" fill="#2fb8ff" transform="rotate(6 54 33)"/><rect x="36" y="23" width="9" height="6" rx="1.2" fill="#ffd23f" transform="rotate(6 54 33)"/>` +
        `<rect x="18" y="38" width="64" height="44" rx="8" fill="${k.u('l')}"/><rect x="21" y="41" width="58" height="38" rx="6" fill="none" stroke="#e8c39a" stroke-width="1" stroke-dasharray="2.6 2"/>` +
        `<path d="M50 44 H82 V64 H50 a10 10 0 0 1 0 -20 Z" fill="${k.u('fl')}"/><path d="M52 47 H79 V61 H52 a7 7 0 0 1 0 -14 Z" fill="none" stroke="#e8c39a" stroke-width="1" stroke-dasharray="2.6 2"/>` +
        `<circle cx="53" cy="54" r="4" fill="#e9ecf0"/><circle cx="53" cy="54" r="2" fill="#9aa1ad"/><rect x="18" y="38" width="64" height="4" rx="2" fill="#fff" opacity=".12"/>`,
    })),
  },

  // ---------------------------------------------------------------- Magazines
  newsstand: {
    name: 'Magazines',
    a: () => carbon('#ff9f1c', (k) => ({
      defs: LG(k.id('s'), [20, 30, 80, 70], [[0, '#ffc21a'], [1, '#ff5a3d']]),
      body: `<g fill="none" stroke="${k.u('s')}" stroke-width="3" stroke-linejoin="round" filter="${k.u('gl')}">` +
        `<path d="M50 34 C42 28 30 28 20 31 V71 C30 68 42 68 50 74 Z"/><path d="M50 34 C58 28 70 28 80 31 V71 C70 68 58 68 50 74 Z"/></g>` +
        `<path d="M27 41 C33 40 39 40 44 42 M27 49 C33 48 39 48 44 50 M27 57 C33 56 39 56 44 58 M56 42 C61 40 67 40 73 41 M56 50 C61 48 67 48 73 49" stroke="#ffc21a" stroke-width="1.8" stroke-linecap="round" opacity=".55" fill="none"/>`,
    })),
    b: () => vivid('#ffb02e', '#ff4f3a', (k) => ({
      body: `<rect x="33" y="22" width="42" height="56" rx="5" fill="${W}" opacity=".5" transform="rotate(8 54 50)"/>` +
        `<g transform="rotate(-5 46 50)"><rect x="25" y="21" width="42" height="58" rx="5" fill="${W}"/><rect x="31" y="28" width="30" height="8" rx="2" fill="${k.u('bg')}"/>` +
        `<rect x="31" y="41" width="30" height="20" rx="2" fill="${k.u('bg')}" opacity=".45"/><path d="M31 67 h22 M31 72 h14" stroke="${k.u('bg')}" stroke-width="3" stroke-linecap="round"/></g>`,
    })),
    c: () => object('#fff4e4', '#f2d9b8', (k) => {
      const mag = (rot, tx, c1, c2, title) => `<g transform="translate(${tx} 0) rotate(${rot} 50 56)"><rect x="30" y="24" width="40" height="54" rx="2" fill="${c1}" filter="${k.u('ds')}"/>` +
        `<rect x="30" y="24" width="40" height="14" rx="2" fill="${c2}"/><rect x="34" y="28" width="${title}" height="6" rx="1" fill="#fff"/><circle cx="58" cy="56" r="10" fill="#fff" opacity=".25"/><path d="M34 68 h20 M34 72 h12" stroke="#fff" stroke-width="2.2" stroke-linecap="round" opacity=".8"/></g>`;
      return { body: shadowEl(k, 50, 84, 28, 4, 0.3) + mag(-14, -8, '#2fb8ff', '#1d52f0', 22) + mag(10, 8, '#7a5cff', '#4a2fc0', 18) + mag(-2, 0, '#ff5a3d', '#d81f37', 26) };
    }),
  },
};

/** Variant ids and labels used by the picker. */
export const FAMILIES = [
  { id: 'classic', label: 'Classic', desc: 'Current flat icon' },
  { id: 'a', label: 'Carbon', desc: 'Graphite tile, neon symbol' },
  { id: 'b', label: 'Vivid', desc: 'Gradient tile, white symbol' },
  { id: 'c', label: 'Object', desc: 'Dimensional illustration' },
];

export const PICKS_KEY = 'frontier.iconPicks';
export function iconPicks() { try { return JSON.parse(localStorage.getItem(PICKS_KEY) || '{}') || {}; } catch { return {}; } }
export function variantSVGBody(app, v) { const s = ICON_SETS[app]; return s && s[v] ? s[v]() : null; }
