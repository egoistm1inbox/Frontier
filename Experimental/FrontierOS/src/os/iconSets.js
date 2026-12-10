// Alternative launcher icon designs — three per app, in three families:
//   a · Carbon  — dark graphite tile, glowing neon symbol in the app's signature colour
//   b · Vivid   — bold two-tone gradient tile, crisp white symbol with a soft drop shadow
//   c · Object  — a small dimensional object illustration (gradients, highlights, contact shadow)
// Each icon is a 100×100 SVG body; the icon *shape* (circle / squircle …) is still applied by CSS clipping
// on .app-ico, so every symbol stays inside the central ~68 % of the tile.
// Defaults are DEFAULT_PICKS; change them per app with tools/icons.html (stored in localStorage 'frontier.iconPicks.v5').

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

// ---------------------------------------------------------------- round 2: better designs for the seven apps that needed them
// d = an upgraded take on the design that was picked, e / f = fresh concepts. All in the dimensional Object style.
const bloomF = (k, sd = 2) => `<filter id="${k.id('bl')}" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="${sd}" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>`;
const CHROME = [[0, '#ffffff'], [0.35, '#c9cfd8'], [0.55, '#7f8794'], [0.75, '#dfe3e9'], [1, '#9aa1ad']];
const carbonPat = (k, a = '#16181d', b = '#22252c') => `<pattern id="${k.id('cf')}" width="3" height="3" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="3" height="3" fill="${a}"/><rect width="1.5" height="1.5" fill="${b}"/><rect x="1.5" y="1.5" width="1.5" height="1.5" fill="${b}"/></pattern>`;
const stars = (pts) => pts.map(([x, y, r, o = 1]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#fff" opacity="${o}"/>`).join('');
const spark = (x, y, s, c) => `<path d="M${x} ${y - s} Q${x + s * 0.18} ${y - s * 0.18} ${x + s} ${y} Q${x + s * 0.18} ${y + s * 0.18} ${x} ${y + s} Q${x - s * 0.18} ${y + s * 0.18} ${x - s} ${y} Q${x - s * 0.18} ${y - s * 0.18} ${x} ${y - s} Z" fill="${c}"/>`;
/** A 3D coin: edge thickness t, face gradient id, rim + emblem drawn by caller. */
const coin3d = (k, cx, cy, r, t, face, edge, rim) => `<ellipse cx="${cx}" cy="${cy + t}" rx="${r}" ry="${r}" fill="${edge}"/><rect x="${cx - r}" y="${cy}" width="${r * 2}" height="${t}" fill="${edge}"/><circle cx="${cx}" cy="${cy}" r="${r}" fill="${face}"/><circle cx="${cx}" cy="${cy}" r="${r * 0.78}" fill="none" stroke="${rim}" stroke-width="1.4" opacity=".7"/>`;

const NEW = {
  // ---------------------------------------------------------------- Lighting
  lighting: {
    d: () => object('#1b2752', '#04081a', (k) => ({
      defs: bloomF(k, 1.8) + LG(k.id('ch'), [0, 26, 0, 68], CHROME) + RG(k.id('rf'), [50, 40, 40], [[0, '#2c3446'], [1, '#04060b']]) +
        RG(k.id('lens'), [35, 46, 12], [[0, '#ffffff'], [0.35, '#e9f6ff'], [0.7, '#69b4ff'], [1, '#0a1a33']]) +
        LG(k.id('beam'), [0, 60, 0, 100], [[0, '#dff1ff', 0.42], [1, '#dff1ff', 0]]) + RG(k.id('glo'), [50, 50, 34], [[0, '#bfe3ff', 0.35], [1, '#bfe3ff', 0]]),
      body: `<path d="M26 60 L0 100 H82 L66 60 Z" fill="${k.u('beam')}"/><rect width="100" height="100" fill="${k.u('glo')}"/><g transform="translate(50 48) scale(.9) translate(-51 -47)">` +
        `<path d="M12 46 Q14 31 31 29 L82 26 Q92 26 90 37 L84 59 Q82 68 71 68 L28 68 Q12 68 12 56 Z" fill="${k.u('ch')}"/>` +
        `<path d="M16 46 Q18 34 32 32.5 L81 30 Q87.5 30 86 37.5 L80.5 58 Q79 64.5 70.5 64.5 L29 64.5 Q16 64.5 16 55 Z" fill="${k.u('rf')}"/>` +
        `<path d="M21 43 Q25 36.5 37 35.5 L81 33.2" fill="none" stroke="#fff" stroke-width="3.2" stroke-linecap="round" filter="${k.u('bl')}"/>` +
        [[37, 51, 10], [61, 50, 9]].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r + 1.8}" fill="${k.u('ch')}"/><circle cx="${x}" cy="${y}" r="${r}" fill="#06080d"/>` +
          `<circle cx="${x}" cy="${y}" r="${r - 1.6}" fill="${k.u('lens')}" filter="${k.u('bl')}"/><path d="${arc(x, y, r - 3, 200, 260)}" stroke="#fff" stroke-width="1.6" fill="none" stroke-linecap="round" opacity=".9"/>`).join('') +
        `<rect x="70" y="58" width="11" height="3" rx="1.5" fill="#ffab2e" filter="${k.u('bl')}"/>` +
        `<path d="M14 44 Q16 31 31 29.5 L82 26.5" fill="none" stroke="#fff" stroke-width=".9" opacity=".8"/></g>`,
    })),
    e: () => object('#132457', '#040a1f', (k) => ({
      defs: bloomF(k, 1.6) + RG(k.id('halo'), [50, 40, 46], [[0, '#ffe07a', 0.6], [0.45, '#ffb21a', 0.16], [1, '#ffb21a', 0]]) +
        RG(k.id('gl'), [46, 34, 28], [[0, '#fffef5', 0.98], [0.5, '#fff1b8', 0.9], [0.85, '#ffcf4a', 0.85], [1, '#f2a31a', 0.9]]) +
        LG(k.id('th'), [38, 0, 62, 0], [[0, '#5c636e'], [0.3, '#f1f3f6'], [0.55, '#a6adb8'], [1, '#4f5560']]),
      body: `<rect width="100" height="100" fill="${k.u('halo')}"/>` +
        ticks(50, 38, 31, 40, 0, 330, 12, 'stroke="#ffd86a" stroke-width="2" stroke-linecap="round" opacity=".45"') +
        `<path d="M50 14 C65 14 74 25 74 37 C74 46 68 52 64 57.5 C62 60.5 61.5 63 61.5 65 H38.5 C38.5 63 38 60.5 36 57.5 C32 52 26 46 26 37 C26 25 35 14 50 14 Z" fill="${k.u('gl')}"/>` +
        `<path d="M45 64 V48 M55 64 V48" stroke="#b88a3a" stroke-width="1.3"/>` +
        `<path d="M45 48 l1.7 -3 1.7 3 1.6 -3 1.7 3 1.6 -3 1.7 3" fill="none" stroke="#fff" stroke-width="1.8" stroke-linejoin="round" filter="${k.u('bl')}"/>` +
        `<path d="M34 25 Q38 18 46 17" stroke="#fff" stroke-width="3.2" stroke-linecap="round" fill="none" opacity=".9"/><circle cx="33" cy="31" r="1.6" fill="#fff" opacity=".8"/>` +
        `<path d="M38.5 65 H61.5 L60 69 H40 Z" fill="${k.u('th')}"/>` +
        [69, 73.5, 78].map((y) => `<rect x="39.5" y="${y}" width="21" height="4" rx="2" fill="${k.u('th')}"/><path d="M40 ${y + 4} H60" stroke="#3a3f48" stroke-width=".8"/>`).join('') +
        `<path d="M43 82 H57 L54 87 H46 Z" fill="#2a2d34"/>`,
    })),
    f: () => object('#16204a', '#03050f', (k) => ({
      defs: bloomF(k, 1.6) + LG(k.id('beam'), [0, 58, 0, 100], [[0, '#e9f5ff', 0.5], [1, '#e9f5ff', 0]]) + LG(k.id('car'), [0, 34, 0, 74], [[0, '#3a4560'], [1, '#121621']]) +
        LG(k.id('ws'), [0, 37, 0, 50], [[0, '#7184ad'], [1, '#1b2336']]) + LG(k.id('rd'), [0, 70, 0, 100], [[0, '#1c2233'], [1, '#0a0d16']]),
      body: stars([[16, 16, 0.9], [80, 14, 1], [64, 22, 0.7, 0.7], [28, 24, 0.6, 0.6]]) + `<rect x="0" y="70" width="100" height="30" fill="${k.u('rd')}"/>` +
        `<path d="M24 60 L0 100 H40 L33 60 Z" fill="${k.u('beam')}"/><path d="M76 60 L100 100 H60 L67 60 Z" fill="${k.u('beam')}"/>` +
        `<path d="M16 63 Q16 53 25 51 L31 40 Q34 34 42 34 H58 Q66 34 69 40 L75 51 Q84 53 84 63 V71 Q84 74 81 74 H19 Q16 74 16 71 Z" fill="${k.u('car')}"/>` +
        `<path d="M33.5 41 Q36 37 42 37 H58 Q64 37 66.5 41 L70.5 50 H29.5 Z" fill="${k.u('ws')}"/><path d="M38 39 L60 39 L52 49 H44 Z" fill="#fff" opacity=".08"/>` +
        `<path d="M20 56 L35 55 L34 60.5 L21 61.5 Z" fill="#fff" filter="${k.u('bl')}"/><path d="M80 56 L65 55 L66 60.5 L79 61.5 Z" fill="#fff" filter="${k.u('bl')}"/>` +
        `<path d="M21 54 L34 53" stroke="#9fd8ff" stroke-width="1.4" stroke-linecap="round"/><path d="M79 54 L66 53" stroke="#9fd8ff" stroke-width="1.4" stroke-linecap="round"/>` +
        `<rect x="40" y="58" width="20" height="8" rx="2.5" fill="#07090e"/><path d="M42 60.5 H58 M42 63.5 H58" stroke="#2c3346" stroke-width="1"/>` +
        `<rect x="19" y="72" width="11" height="5" rx="2" fill="#05060a"/><rect x="70" y="72" width="11" height="5" rx="2" fill="#05060a"/>`,
    })),
  },

  // ---------------------------------------------------------------- Telemetry
  telemetry: {
    d: () => object('#f3f5f8', '#c6ccd6', (k) => {
      const nums = [0, 2, 4, 6, 8].map((n, i) => { const [x, y] = pt(50, 50, 16.5, 135 + i * 67.5); return `<text x="${x}" y="${y + 1.8}" text-anchor="middle" font-family="Outfit, system-ui, sans-serif" font-weight="700" font-size="5" fill="#e9ebf0">${n}</text>`; }).join('');
      return {
        defs: bloomF(k, 1.2) + carbonPat(k) + LG(k.id('bz'), [0, 14, 0, 86], CHROME) + LG(k.id('arc'), [22, 0, 78, 0], [[0, '#2fe07b'], [0.55, '#ffd23f'], [0.8, '#ff8a1a'], [1, '#ff2d46']]) +
          RG(k.id('vg'), [50, 44, 32], [[0.5, '#000', 0], [1, '#000', 0.65]]) + LG(k.id('gls'), [0, 18, 0, 52], [[0, '#fff', 0.4], [1, '#fff', 0]]),
        body: shadowEl(k, 50, 85, 28, 5, 0.38) + `<circle cx="50" cy="50" r="37" fill="${k.u('bz')}"/>` + ticks(50, 50, 33.5, 37, 0, 354, 60, 'stroke="#6f7682" stroke-width="1" opacity=".55"') +
          `<circle cx="50" cy="50" r="32.5" fill="#1a1c21"/><circle cx="50" cy="50" r="31" fill="url(#${k.id('cf')})"/><circle cx="50" cy="50" r="31" fill="${k.u('vg')}"/>` +
          `<path d="${arc(50, 50, 25.5, 135, 405)}" fill="none" stroke="#000" stroke-width="4.2" opacity=".5"/><path d="${arc(50, 50, 25.5, 135, 405)}" fill="none" stroke="${k.u('arc')}" stroke-width="3.4"/>` +
          ticks(50, 50, 20, 23, 135, 405, 21, (i) => `stroke="#fff" stroke-width="${i % 5 === 0 ? 1.8 : 0.8}" opacity="${i % 5 === 0 ? 1 : 0.6}"`) + nums +
          `<rect x="42" y="62" width="16" height="7" rx="2" fill="#050608" stroke="#2c3038" stroke-width=".6"/><text x="50" y="67.4" text-anchor="middle" font-family="Outfit, system-ui, sans-serif" font-weight="700" font-size="5.4" fill="#7cffb2">7.2</text>` +
          `<g transform="rotate(-24 50 50)"><path d="M48.8 54 L50 23 L51.2 54 Z" fill="#000" opacity=".45" transform="translate(1.6 2)"/><path d="M48.6 56 L50 22 L51.4 56 Z" fill="#ff2d46" filter="${k.u('bl')}"/></g>` +
          `<circle cx="50" cy="50" r="5" fill="${k.u('bz')}"/><circle cx="50" cy="50" r="2" fill="#1a1c21"/>` +
          `<path d="M20 48 A30.5 30.5 0 0 1 80 48 Q50 36 20 48 Z" fill="${k.u('gls')}"/><path d="M28 30 Q34 24 42 22" stroke="#fff" stroke-width="1.4" stroke-linecap="round" fill="none" opacity=".6"/>`,
      };
    }),
    e: () => object('#e9f2ff', '#c2d4ee', (k) => {
      const tr = 'M23 58 C29 58 31 44 37 44 S45 54 50 52 S57 36 62 37 S70 48 77 41';
      return {
        defs: bloomF(k, 1.2) + LG(k.id('bz'), [0, 22, 0, 78], [[0, '#3c4250'], [1, '#121419']]) + LG(k.id('fl'), [0, 34, 0, 66], [[0, '#2de2ff', 0.45], [1, '#2de2ff', 0]]) +
          LG(k.id('ln'), [23, 0, 77, 0], [[0, '#2de2ff'], [1, '#7cffb2']]) + LG(k.id('rf'), [16, 22, 60, 78], [[0, '#fff', 0.1], [0.5, '#fff', 0], [1, '#fff', 0]]),
        body: shadowEl(k, 50, 84, 34, 4, 0.35) + `<rect x="13" y="22" width="74" height="56" rx="9" fill="${k.u('bz')}"/><rect x="17" y="26" width="66" height="48" rx="5.5" fill="#05080f"/>` +
          `<path d="M17 38 H83 M17 50 H83 M17 62 H83 M33 26 V74 M50 26 V74 M67 26 V74" stroke="#fff" stroke-width=".5" opacity=".1"/>` +
          `<path d="M23 66 C30 66 32 58 38 60 S46 64 52 63 S60 54 66 56 S73 60 77 58" fill="none" stroke="#ff5ca8" stroke-width="1.6" opacity=".7"/>` +
          `<path d="${tr} V70 H23 Z" fill="${k.u('fl')}"/><path d="${tr}" fill="none" stroke="${k.u('ln')}" stroke-width="2.4" stroke-linecap="round" filter="${k.u('bl')}"/><circle cx="77" cy="41" r="2.2" fill="#fff"/>` +
          `<rect x="21" y="29" width="14" height="4" rx="2" fill="#2de2ff" opacity=".8"/><rect x="38" y="29" width="9" height="4" rx="2" fill="#2a3040"/>` +
          `<circle cx="74" cy="32" r="4.6" fill="none" stroke="#5a6070" stroke-width=".8"/><circle cx="75.5" cy="30.5" r="1.4" fill="#ffd23f"/>` +
          `<rect x="13" y="22" width="74" height="56" rx="9" fill="${k.u('rf')}"/>`,
      };
    }),
    f: () => object('#111a30', '#03060d', (k) => {
      const trail = [[50, 50], [47, 44], [42, 40], [37, 39], [33, 42], [32, 48], [35, 55], [41, 60], [49, 62], [57, 59], [62, 53]];
      return {
        defs: bloomF(k, 1.6) + LG(k.id('bz'), [0, 12, 0, 88], CHROME) + RG(k.id('fc'), [50, 44, 34], [[0, '#18233d'], [1, '#05080f']]),
        body: `<circle cx="50" cy="50" r="38" fill="${k.u('bz')}"/><circle cx="50" cy="50" r="34.5" fill="#0a0d14"/><circle cx="50" cy="50" r="33" fill="${k.u('fc')}"/>` +
          [9, 18, 27].map((r) => `<circle cx="50" cy="50" r="${r}" fill="none" stroke="#2de2ff" stroke-width=".8" opacity=".3"/>`).join('') +
          `<path d="M17 50 H83 M50 17 V83" stroke="#2de2ff" stroke-width=".7" opacity=".3"/>` +
          trail.slice(0, -1).map(([x, y], i) => `<line x1="${x}" y1="${y}" x2="${trail[i + 1][0]}" y2="${trail[i + 1][1]}" stroke="${i < 5 ? '#2de2ff' : '#ff5ca8'}" stroke-width="${1 + i * 0.22}" stroke-linecap="round" opacity="${0.25 + i * 0.07}"/>`).join('') +
          `<circle cx="62" cy="53" r="4" fill="#ff5ca8" filter="${k.u('bl')}"/><circle cx="62" cy="53" r="1.8" fill="#fff"/>` +
          `<text x="50" y="30" text-anchor="middle" font-family="Outfit, system-ui, sans-serif" font-weight="700" font-size="6" fill="#bfefff">1.4G</text>`,
      };
    }),
  },

  // ---------------------------------------------------------------- Marketplace
  store: {
    d: () => object('#ffeef2', '#f5c4d1', (k) => ({
      defs: LG(k.id('f'), [0, 38, 0, 86], [[0, '#ff5a83'], [1, '#d8124a']]) + LG(k.id('s'), [0, 36, 0, 82], [[0, '#b40f3c'], [1, '#860a2c']]) + LG(k.id('gl'), [28, 0, 40, 0], [[0, '#fff', 0.35], [1, '#fff', 0]]),
      body: shadowEl(k, 52, 86, 28, 4, 0.35) +
        `<path d="M40 38 C40 21 62 21 62 38" fill="none" stroke="#7a0a28" stroke-width="3.4" stroke-linecap="round"/>` +
        `<path d="M70 40 L78 35 L75.5 77 Q75 81 71 82 L67 80 Z" fill="${k.u('s')}"/><path d="M25 40 H70 L78 35 H33 Z" fill="#6a0722"/>` +
        `<path d="M25 40 H70 L67 80 Q66.5 84 62 84 H33 Q28.5 84 28 80 Z" fill="${k.u('f')}"/><path d="M28 42 H38 L36 82 H31 Q29 82 29 80 Z" fill="${k.u('gl')}"/>` +
        `<path d="M36 43 C36 24 59 24 59 43" fill="none" stroke="#fff" stroke-width="3.8" stroke-linecap="round"/><circle cx="36" cy="44" r="2.4" fill="#ffd0dc"/><circle cx="59" cy="44" r="2.4" fill="#ffd0dc"/>` +
        `<path d="M37 59 Q47.5 71 58 59" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round"/>` +
        spark(78, 22, 5, '#ffc21a') + spark(20, 30, 3.2, '#ff7aa0') + spark(84, 50, 2.6, '#ffc21a'),
    })),
    e: () => object('#edf3ff', '#c9d8f2', (k) => {
      const st = Array.from({ length: 7 }, (_, i) => { const x = 16 + i * 9.7; return `<path d="M${x} 30 H${x + 9.7} V42 A4.85 4.85 0 0 1 ${x} 42 Z" fill="${i % 2 ? '#fff' : '#ff3b5c'}"/>`; }).join('');
      return {
        defs: LG(k.id('wl'), [0, 42, 0, 84], [[0, '#ffffff'], [1, '#e2e7ef']]) + LG(k.id('gw'), [28, 52, 52, 76], [[0, '#8fd0ff'], [1, '#2f7bff']]),
        body: shadowEl(k, 50, 86, 34, 4, 0.3) + `<rect x="20" y="40" width="60" height="44" rx="3" fill="${k.u('wl')}"/>` +
          `<rect x="27" y="51" width="27" height="24" rx="2" fill="${k.u('gw')}"/><path d="M29 72 L44 53 H50 L35 72 Z" fill="#fff" opacity=".25"/>` +
          `<rect x="31" y="66" width="7" height="8" rx="1" fill="#ffc21a"/><rect x="40" y="63" width="8" height="11" rx="1" fill="#ff5ca8"/>` +
          `<rect x="59" y="51" width="15" height="33" rx="2" fill="#ff3b5c"/><rect x="61" y="54" width="11" height="13" rx="1.5" fill="#fff" opacity=".35"/><circle cx="71" cy="70" r="1.3" fill="#fff"/>` +
          `<rect x="14" y="25" width="72" height="6" rx="2" fill="#a3122f"/>` + st + `<path d="M16 31 H84" stroke="#000" stroke-width="1" opacity=".15"/>` +
          `<rect x="34" y="14" width="32" height="9" rx="2.5" fill="#1d2130"/>` + spark(50, 18.5, 3, '#ffc21a'),
      };
    }),
    f: () => object('#fff5e6', '#f2d8b0', (k) => ({
      defs: LG(k.id('w'), [0, 36, 0, 70], [[0, '#c9ced6'], [1, '#6b7280']]),
      body: shadowEl(k, 52, 86, 30, 4, 0.33) +
        `<rect x="36" y="22" width="16" height="20" rx="2" fill="#2fb8ff" transform="rotate(-10 44 32)"/><rect x="50" y="26" width="18" height="16" rx="2" fill="#ff3b5c"/><path d="M59 26 V42" stroke="#fff" stroke-width="2.4"/>` +
        `<rect x="40" y="30" width="12" height="12" rx="2" fill="#ffc21a"/>` +
        `<path d="M12 26 H22 L30 64 H72 L80 38 H26" fill="none" stroke="${k.u('w')}" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"/>` +
        `<path d="M27 38 H79 L72 62 H31 Z" fill="#fff" opacity=".45"/><path d="M40 39 L42 62 M53 39 V62 M66 39 L63 62 M28.5 50 H76" stroke="${k.u('w')}" stroke-width="1.8"/>` +
        `<path d="M30 64 L27 72 H74" fill="none" stroke="${k.u('w')}" stroke-width="3.6" stroke-linejoin="round" stroke-linecap="round"/>` +
        `<circle cx="34" cy="79" r="5.2" fill="#22252c"/><circle cx="34" cy="79" r="2" fill="#c9ced6"/><circle cx="68" cy="79" r="5.2" fill="#22252c"/><circle cx="68" cy="79" r="2" fill="#c9ced6"/>`,
    })),
  },

  // ---------------------------------------------------------------- Cockpit
  cockpit: {
    d: () => object('#edf0f7', '#c0c7d6', (k) => ({
      defs: bloomF(k, 1.1) + LG(k.id('h'), [0, 24, 0, 74], [[0, '#4a505d'], [0.5, '#1b1e25'], [1, '#0b0c10']]) + LG(k.id('rpm'), [18, 0, 42, 0], [[0, '#2de2ff'], [1, '#c6f6ff']]) +
        LG(k.id('spd'), [58, 0, 82, 0], [[0, '#ffb21a'], [1, '#ff2d46']]) + LG(k.id('gl'), [0, 26, 0, 50], [[0, '#fff', 0.24], [1, '#fff', 0]]),
      body: shadowEl(k, 50, 80, 36, 4, 0.35) +
        `<path d="M8 36 Q50 20 92 36 V68 Q50 56 8 68 Z" fill="${k.u('h')}"/><path d="M8 36 Q50 20 92 36" fill="none" stroke="#9aa1ad" stroke-width="1" opacity=".8"/>` +
        `<path d="M12.5 38.5 Q50 24.5 87.5 38.5 V64.5 Q50 53.5 12.5 64.5 Z" fill="#030407"/>` +
        `<path d="${arc(29, 50, 11, 135, 405)}" fill="none" stroke="#1a1d24" stroke-width="3"/><path d="${arc(29, 50, 11, 135, 330)}" fill="none" stroke="${k.u('rpm')}" stroke-width="3" filter="${k.u('bl')}"/>` +
        `<path d="${arc(71, 50, 11, 135, 405)}" fill="none" stroke="#1a1d24" stroke-width="3"/><path d="${arc(71, 50, 11, 135, 300)}" fill="none" stroke="${k.u('spd')}" stroke-width="3" filter="${k.u('bl')}"/>` +
        `<line x1="29" y1="50" x2="${pt(29, 50, 8, 330).join('" y2="')}" stroke="#fff" stroke-width="1.6" stroke-linecap="round"/><line x1="71" y1="50" x2="${pt(71, 50, 8, 300).join('" y2="')}" stroke="#fff" stroke-width="1.6" stroke-linecap="round"/>` +
        `<text x="50" y="48.5" text-anchor="middle" font-family="Outfit, system-ui, sans-serif" font-weight="700" font-size="9" fill="#fff">128</text>` +
        `<text x="50" y="54.5" text-anchor="middle" font-family="Outfit, system-ui, sans-serif" font-weight="600" font-size="3.6" fill="#8a909b">KM/H</text>` +
        `<rect x="46" y="56.5" width="8" height="5" rx="1.2" fill="#2de2ff" opacity=".2"/><text x="50" y="60.6" text-anchor="middle" font-family="Outfit, system-ui, sans-serif" font-weight="700" font-size="4.4" fill="#2de2ff">D</text>` +
        `<circle cx="20" cy="40" r="1.3" fill="#3ddc84"/><circle cx="80" cy="40" r="1.3" fill="#ffb21a"/>` +
        `<path d="M12.5 38.5 Q50 24.5 87.5 38.5 V44 Q50 32 12.5 46 Z" fill="${k.u('gl')}"/>`,
    })),
    e: () => object('#e8ecf4', '#bfc7d5', (k) => ({
      defs: carbonPat(k, '#1b1d22', '#2b2e35') + LG(k.id('lt'), [0, 16, 0, 84], [[0, '#4a4e57'], [0.5, '#1d1f24'], [1, '#2e3138']]) + LG(k.id('ch'), [0, 40, 0, 64], CHROME),
      body: shadowEl(k, 50, 86, 30, 4, 0.35) +
        `<rect x="8" y="44" width="10" height="20" rx="4" fill="${k.u('ch')}"/><rect x="82" y="44" width="10" height="20" rx="4" fill="${k.u('ch')}"/>` +
        `<path d="M50 14 a34 34 0 0 1 32 45 L75 76 a7 7 0 0 1 -6.5 4.6 H31.5 a7 7 0 0 1 -6.5 -4.6 L18 59 A34 34 0 0 1 50 14 Z M50 23 a25 25 0 0 0 -24 32 L31 71 h38 l5 -16 A25 25 0 0 0 50 23 Z" fill="${k.u('lt')}" fill-rule="evenodd"/>` +
        `<path d="M50 18.5 a29.5 29.5 0 0 1 28 39" fill="none" stroke="#fff" stroke-width=".8" stroke-dasharray="1.6 1.6" opacity=".35"/><path d="M22 57.5 A29.5 29.5 0 0 1 50 18.5" fill="none" stroke="#fff" stroke-width=".8" stroke-dasharray="1.6 1.6" opacity=".35"/>` +
        `<path d="M26 50 Q50 42 74 50 L66 60 H34 Z" fill="url(#${k.id('cf')})"/><path d="M43 60 L45.5 71 H54.5 L57 60 Z" fill="url(#${k.id('cf')})"/>` +
        `<circle cx="50" cy="55" r="9" fill="${k.u('ch')}"/><circle cx="50" cy="55" r="7" fill="#15171b"/><path d="M46.5 58 L50 51 L53.5 58 Z" fill="#ff3b4e"/>` +
        `<rect x="47" y="14" width="6" height="9" rx="1.5" fill="#ff5a1a"/><path d="M32 22 Q40 16 50 15.5" stroke="#fff" stroke-width="1.6" fill="none" opacity=".35" stroke-linecap="round"/>`,
    })),
    f: () => object('#161b26', '#05070b', (k) => ({
      defs: bloomF(k, 1.2) + carbonPat(k, '#15171c', '#23262d') + LG(k.id('ch'), [0, 36, 0, 76], CHROME) + RG(k.id('fc'), [50, 50, 16], [[0, '#1d2230'], [1, '#07090d']]),
      body: `<path d="M8 50 Q8 30 30 28 H70 Q92 30 92 50 V74 Q92 80 86 80 H14 Q8 80 8 74 Z" fill="url(#${k.id('cf')})"/>` +
        `<path d="M10 50 Q10 32 30 30.5 H70 Q90 32 90 50" fill="none" stroke="#6f7682" stroke-width=".8" stroke-dasharray="1.6 1.4"/>` +
        [[30, 56, 300], [70, 56, 250]].map(([x, y, a]) => `<circle cx="${x}" cy="${y}" r="17" fill="${k.u('ch')}"/><circle cx="${x}" cy="${y}" r="14.5" fill="${k.u('fc')}"/>` +
          ticks(x, y, 10.5, 13, 135, 405, 11, 'stroke="#f4f6f9" stroke-width="1" opacity=".9"') + `<path d="${arc(x, y, 12, 350, 405)}" fill="none" stroke="#ff3b4e" stroke-width="2"/>` +
          `<line x1="${x}" y1="${y}" x2="${pt(x, y, 11, a).join('" y2="')}" stroke="#ff5a1a" stroke-width="1.6" stroke-linecap="round" filter="${k.u('bl')}"/><circle cx="${x}" cy="${y}" r="2.2" fill="${k.u('ch')}"/>`).join('') +
        `<rect x="44" y="64" width="12" height="7" rx="1.5" fill="#050608"/><text x="50" y="69.4" text-anchor="middle" font-family="Outfit, system-ui, sans-serif" font-weight="700" font-size="5" fill="#ff8a3d">4</text>`,
    })),
  },

  // ---------------------------------------------------------------- Exchange
  exchange: {
    d: () => object('#f3efff', '#d3c8f3', (k) => ({
      defs: bloomF(k, 1) + LG(k.id('ar'), [16, 16, 84, 84], [[0, '#8e5cff'], [1, '#ff4fa3']]) +
        RG(k.id('g'), [36, 38, 16], [[0, '#fff6c2'], [0.6, '#ffc21a'], [1, '#d78a00']]) + RG(k.id('b'), [56, 52, 16], [[0, '#d9f7ff'], [0.6, '#2fb8ff'], [1, '#0a5fb8']]),
      body: shadowEl(k, 50, 84, 26, 4, 0.3) +
        `<g fill="none" stroke="${k.u('ar')}" stroke-width="4.6" stroke-linecap="round" stroke-linejoin="round" filter="${k.u('ds')}">` +
        `<path d="${arc(50, 50, 33, 205, 318)}"/><path d="M${pt(50, 50, 33, 318).join(' ')} m-9 -1.5 l9 1.5 l0.5 -9"/>` +
        `<path d="${arc(50, 50, 33, 25, 138)}"/><path d="M${pt(50, 50, 33, 138).join(' ')} m9 1.5 l-9 -1.5 l-0.5 9"/></g>` +
        coin3d(k, 60, 56, 15, 3.6, k.u('b'), '#0a4a8f', '#0a4a8f') + `<path d="M60 48 l6.5 4 v8 l-6.5 4 -6.5 -4 v-8 Z" fill="none" stroke="#fff" stroke-width="1.8" opacity=".9"/>` +
        coin3d(k, 40, 42, 15, 3.6, k.u('g'), '#a86400', '#a86400') + `<path d="M40 34 l5 8 -5 8 -5 -8 Z" fill="#b87000" opacity=".8"/><path d="M33 33 Q37 29 42 29" stroke="#fff" stroke-width="1.6" fill="none" stroke-linecap="round" opacity=".8"/>` +
        spark(80, 22, 3.4, '#ffc21a'),
    })),
    e: () => object('#ecf9f2', '#c7e6d6', (k) => ({
      defs: LG(k.id('fl'), [0, 30, 0, 66], [[0, '#2fe07b', 0.4], [1, '#2fe07b', 0]]) + LG(k.id('side'), [22, 0, 52, 0], [[0, '#9a5b00'], [0.4, '#ffd45a'], [1, '#a86400']]) +
        RG(k.id('top'), [33, 0, 16, 33, 0], [[0, '#fff6c2'], [1, '#ffbf1a']]),
      body: shadowEl(k, 50, 85, 32, 4, 0.3) + `<rect x="30" y="16" width="56" height="46" rx="7" fill="#fff" filter="${k.u('ds')}"/>` +
        `<path d="M36 52 L46 44 L54 48 L66 34 L80 26 V56 H36 Z" fill="${k.u('fl')}"/><path d="M36 52 L46 44 L54 48 L66 34 L78 27" fill="none" stroke="#18b866" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>` +
        `<path d="M72 25 L79.5 26.5 L77 33.5" fill="none" stroke="#18b866" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/><path d="M36 24 H50" stroke="#c9ced6" stroke-width="2.4" stroke-linecap="round"/>` +
        [78, 72, 66, 60].map((y, i) => `<ellipse cx="37" cy="${y + 3.6}" rx="15" ry="5.4" fill="#b06d00"/><rect x="22" y="${y}" width="30" height="3.6" fill="${k.u('side')}"/><ellipse cx="37" cy="${y}" rx="15" ry="5.4" fill="${i === 3 ? k.u('top') : '#ffcc3d'}"/>`).join('') +
        `<ellipse cx="37" cy="60" rx="9.5" ry="3.2" fill="none" stroke="#c98a00" stroke-width="1"/>`,
    })),
    f: () => object('#f6f1ff', '#dbd0f6', (k) => {
      const stack = (x, n, side, top, edge) => Array.from({ length: n }, (_, i) => { const y = 78 - i * 6; return `<ellipse cx="${x}" cy="${y + 3.6}" rx="13" ry="4.8" fill="${edge}"/><rect x="${x - 13}" y="${y}" width="26" height="3.6" fill="${side}"/><ellipse cx="${x}" cy="${y}" rx="13" ry="4.8" fill="${i === n - 1 ? top : edge}" ${i === n - 1 ? '' : 'opacity=".9"'}/>`; }).join('');
      return {
        defs: LG(k.id('gs'), [17, 0, 43, 0], [[0, '#9a5b00'], [0.4, '#ffd45a'], [1, '#a86400']]) + RG(k.id('gt'), [27, 0, 14], [[0, '#fff6c2'], [1, '#ffbf1a']]) +
          LG(k.id('ps'), [57, 0, 83, 0], [[0, '#3b1f8f'], [0.4, '#b38cff'], [1, '#4a2aa8']]) + RG(k.id('pt'), [67, 0, 14], [[0, '#f1e6ff'], [1, '#8e5cff']]) + LG(k.id('ar'), [24, 0, 76, 0], [[0, '#ffb21a'], [1, '#8e5cff']]),
        body: shadowEl(k, 50, 84, 34, 4, 0.3) + stack(30, 6, k.u('gs'), k.u('gt'), '#c98a00') + stack(70, 4, k.u('ps'), k.u('pt'), '#5b36c4') +
          `<path d="M28 38 Q50 6 72 50" fill="none" stroke="${k.u('ar')}" stroke-width="4.4" stroke-linecap="round" filter="${k.u('ds')}"/><path d="M64 46 L72 51 L74.5 42" fill="none" stroke="#8e5cff" stroke-width="4.4" stroke-linecap="round" stroke-linejoin="round"/>`,
      };
    }),
  },

  // ---------------------------------------------------------------- Energy (fuel + electric)
  energy: {
    d: () => vivid('#3be07c', '#0a8a8e', (k) => ({
      body: `<rect x="22" y="20" width="32" height="56" rx="6" fill="${W}"/><rect x="18" y="74" width="40" height="7" rx="3.5" fill="${W}"/>` +
        `<rect x="27" y="26" width="22" height="15" rx="3" fill="${k.u('bg')}"/><path d="M39.5 28.5 L34 34.5 H38 L36.5 39 L42 33 H38 Z" fill="${W}"/>` +
        `<path d="M38 50 C41 54 43.5 57 43.5 60 a5.5 5.5 0 0 1 -11 0 C32.5 57 35 54 38 50 Z" fill="${k.u('bg')}"/>` +
        `<path d="M54 34 H61 a6 6 0 0 1 6 6 V64 a5 5 0 0 0 10 0 V50" fill="none" stroke="${W}" stroke-width="4.4" stroke-linecap="round"/>` +
        `<rect x="71" y="38" width="12" height="14" rx="3.5" fill="${W}"/><path d="M74.5 38 V32 M79.5 38 V32" stroke="${W}" stroke-width="2.6" stroke-linecap="round"/>`,
    })),
    e: () => vivid('#ffb21a', '#18c25e', (k) => ({
      body: `<rect x="46" y="22" width="32" height="56" rx="8" fill="${W}"/><rect x="55" y="17" width="14" height="6" rx="2.5" fill="${W}"/>` +
        `<path d="M64.5 32 L55 49 H62 L59 66 L70 46 H63 Z" fill="${k.u('bg')}"/>` +
        `<path d="M32 30 C39 40 46 48 46 56 a14 14 0 0 1 -28 0 C18 48 25 40 32 30 Z" fill="${W}" stroke="${k.u('bg')}" stroke-width="3"/>` +
        `<path d="M25 58 a7 7 0 0 0 7 7" fill="none" stroke="${k.u('bg')}" stroke-width="2.6" stroke-linecap="round"/>`,
    })),
    f: () => object('#e9faf1', '#c0e7d2', (k) => ({
      defs: bloomF(k, 1) + LG(k.id('b'), [28, 0, 62, 0], [[0, '#ffffff'], [0.7, '#e6ebf0'], [1, '#c3cbd4']]) + LG(k.id('sd'), [62, 0, 70, 0], [[0, '#aab3be'], [1, '#8a939f']]),
      body: shadowEl(k, 50, 86, 30, 4, 0.33) + `<rect x="26" y="80" width="48" height="5" rx="2.5" fill="#8a939f"/>` +
        `<path d="M62 22 L68 20 V80 L62 82 Z" fill="${k.u('sd')}"/><rect x="32" y="20" width="32" height="62" rx="4" fill="${k.u('b')}"/><rect x="32" y="20" width="32" height="9" rx="4" fill="#18c25e"/>` +
        `<rect x="36" y="33" width="24" height="17" rx="2.5" fill="#0a0d14"/><path d="M42.5 36 L39 42 H42 L40.5 47 L45 40.5 H42 Z" fill="#7cffb2" filter="${k.u('bl')}"/>` +
        `<path d="M53 36.5 C55 39.5 56.5 41.5 56.5 43.5 a3.5 3.5 0 0 1 -7 0 C49.5 41.5 51 39.5 53 36.5 Z" fill="#ffb21a" filter="${k.u('bl')}"/>` +
        `<rect x="38" y="56" width="20" height="3" rx="1.5" fill="#c3cbd4"/><rect x="38" y="62" width="14" height="3" rx="1.5" fill="#c3cbd4"/>` +
        `<path d="M32 40 C22 40 20 50 20 60 V66" fill="none" stroke="#22252c" stroke-width="3.4" stroke-linecap="round"/><path d="M15 64 H25 L23.5 74 H18 Z" fill="#22252c"/><rect x="17" y="66" width="2" height="5" fill="#ffb21a"/>` +
        `<path d="M68 42 C78 42 80 52 80 60 V64" fill="none" stroke="#22252c" stroke-width="3.4" stroke-linecap="round"/><rect x="75.5" y="63" width="9" height="11" rx="2.5" fill="#22252c"/><circle cx="80" cy="68.5" r="2" fill="#2fe07b" filter="${k.u('bl')}"/>`,
    })),
  },

  // ---------------------------------------------------------------- Connect
  online: {
    d: () => object('#0e2462', '#020822', (k) => {
      const nodes = [[22, 58, '#2de2ff'], [50, 22, '#ff5ca8'], [80, 46, '#ffc21a']];
      return {
        defs: bloomF(k, 1.4) + RG(k.id('atm'), [50, 52, 34], [[0.7, '#5ab8ff', 0], [0.82, '#5ab8ff', 0.45], [1, '#5ab8ff', 0]]) +
          RG(k.id('pl'), [41, 42, 30], [[0, '#a8dcff'], [0.45, '#2f74ff'], [1, '#0a1a58']]) + RG(k.id('sh'), [36, 38, 34], [[0.5, '#000', 0], [1, '#000', 0.55]]) +
          LG(k.id('ld'), [30, 34, 70, 74], [[0, '#7dffcf'], [1, '#1fa37a']]) + `<clipPath id="${k.id('c')}"><circle cx="50" cy="52" r="24"/></clipPath>` +
          LG(k.id('rg'), [10, 0, 90, 0], [[0, '#2de2ff'], [0.5, '#ffc21a'], [1, '#ff5ca8']]),
        body: stars([[14, 18, 0.9], [84, 14, 1.1], [88, 76, 0.8, 0.8], [12, 82, 1, 0.7], [70, 12, 0.6, 0.6]]) +
          `<path d="${arc(50, 52, 38, 180, 360).replace('A38 38', 'A38 12')}" fill="none" stroke="${k.u('rg')}" stroke-width="1.6" opacity=".5" transform="rotate(-14 50 52)"/>` +
          `<circle cx="50" cy="52" r="32" fill="${k.u('atm')}"/><circle cx="50" cy="52" r="24" fill="${k.u('pl')}"/>` +
          `<g clip-path="url(#${k.id('c')})" fill="${k.u('ld')}" opacity=".8"><path d="M28 42 q8 -9 17 -3 q4 6 -4 10 q-6 4 -4 11 q-7 2 -10 -6 q-3 -7 1 -12 Z"/><path d="M55 33 q11 -1 15 8 q-6 3 -11 -1 q-6 -3 -4 -7 Z"/><path d="M55 56 q11 -4 15 5 q-2 10 -11 12 q-6 -7 -4 -17 Z"/></g>` +
          `<circle cx="50" cy="52" r="24" fill="${k.u('sh')}"/><path d="M34 38 Q40 31 49 30" stroke="#fff" stroke-width="2" fill="none" stroke-linecap="round" opacity=".55"/>` +
          `<path d="${arc(50, 52, 38, 0, 180).replace('A38 38', 'A38 12')}" fill="none" stroke="${k.u('rg')}" stroke-width="2" transform="rotate(-14 50 52)"/>` +
          `<path d="M22 58 Q30 30 50 22 M50 22 Q70 26 80 46" fill="none" stroke="#fff" stroke-width="1.1" stroke-dasharray="2 2" opacity=".75"/>` +
          nodes.map(([x, y, c]) => `<circle cx="${x}" cy="${y}" r="4.2" fill="${c}" filter="${k.u('bl')}"/><circle cx="${x}" cy="${y}" r="1.8" fill="#fff"/>`).join(''),
      };
    }),
    e: () => object('#eaf2ff', '#c4d4f4', (k) => {
      const av = (x, y, r, c1, c2, id) => `<circle cx="${x}" cy="${y}" r="${r}" fill="url(#${k.id(id)})" filter="${k.u('ds')}"/><circle cx="${x}" cy="${y - r * 0.2}" r="${r * 0.3}" fill="#fff"/><path d="M${x - r * 0.52} ${y + r * 0.55} a${r * 0.52} ${r * 0.42} 0 0 1 ${r * 1.04} 0 Z" fill="#fff"/><path d="M${x - r * 0.55} ${y - r * 0.55} Q${x - r * 0.2} ${y - r * 0.9} ${x + r * 0.2} ${y - r * 0.85}" stroke="#fff" stroke-width="1.4" fill="none" opacity=".55" stroke-linecap="round"/>`;
      return {
        defs: RG(k.id('a1'), [24, 26, 14], [[0, '#8fd0ff'], [1, '#1d5cf0']]) + RG(k.id('a2'), [72, 26, 14], [[0, '#ffb0d0'], [1, '#e0246e']]) + RG(k.id('a3'), [48, 72, 14], [[0, '#a6ffcf'], [1, '#14a35e']]) +
          RG(k.id('hb'), [46, 46, 10], [[0, '#ffffff'], [1, '#c9d2e3']]),
        body: shadowEl(k, 50, 88, 26, 3, 0.25) +
          `<path d="M28 32 Q40 46 50 48 M72 32 Q60 46 50 48 M50 48 V68" fill="none" stroke="#5a7bd6" stroke-width="2.4" stroke-linecap="round" opacity=".7"/>` +
          `<circle cx="38" cy="41" r="1.6" fill="#2f7bff"/><circle cx="62" cy="41" r="1.6" fill="#e0246e"/><circle cx="50" cy="59" r="1.6" fill="#14a35e"/>` +
          `<circle cx="50" cy="48" r="8" fill="${k.u('hb')}" filter="${k.u('ds')}"/><circle cx="50" cy="48" r="3.2" fill="#2f7bff"/>` +
          av(26, 28, 13, 0, 0, 'a1') + av(74, 28, 13, 0, 0, 'a2') + av(50, 74, 13, 0, 0, 'a3'),
      };
    }),
    f: () => object('#0b1633', '#02050e', (k) => ({
      defs: bloomF(k, 1.4) + LG(k.id('a'), [20, 0, 80, 0], [[0, '#2de2ff'], [1, '#ff5ca8']]) + RG(k.id('gg'), [50, 50, 34], [[0, '#1b3a7a', 0.6], [1, '#1b3a7a', 0]]),
      body: `<circle cx="50" cy="50" r="34" fill="${k.u('gg')}"/>` +
        `<g fill="none" stroke="#3e91ff" stroke-width=".9" opacity=".55"><circle cx="50" cy="54" r="26"/><ellipse cx="50" cy="54" rx="12" ry="26"/><ellipse cx="50" cy="54" rx="21" ry="26"/><path d="M24 54 H76"/><ellipse cx="50" cy="54" rx="24" ry="8" transform="translate(0 -12)"/><ellipse cx="50" cy="54" rx="24" ry="8" transform="translate(0 12)"/></g>` +
        `<g fill="none" stroke="${k.u('a')}" stroke-width="2" stroke-linecap="round" filter="${k.u('bl')}"><path d="M30 60 Q36 26 56 40"/><path d="M56 40 Q70 30 72 58"/><path d="M42 70 Q56 56 72 58"/></g>` +
        [[30, 60, '#2de2ff'], [56, 40, '#8e9bff'], [72, 58, '#ff5ca8'], [42, 70, '#2de2ff']].map(([x, y, c]) => `<circle cx="${x}" cy="${y}" r="3.2" fill="${c}" filter="${k.u('bl')}"/><circle cx="${x}" cy="${y}" r="1.3" fill="#fff"/>`).join('') +
        stars([[16, 20, 0.8], [82, 18, 1], [86, 84, 0.7, 0.7]]),
    })),
  },
};
for (const [app, v] of Object.entries(NEW)) Object.assign(ICON_SETS[app], v);

// ---------------------------------------------------------------- round 3: black + metal set ('g')
// Every 'g' icon sits on black. Real metal parts are copper or chrome. Energy, Marketplace and Exchange are rendered images
// (assets/icons/*.webp, 320 px). Lighting, Telemetry, Cockpit and Connect are vector icons in the same palette. Image URLs
// are resolved from this module, so they work from any page.
const iconURL = (app) => new URL(`../../assets/icons/${app}.webp`, import.meta.url).href;
for (const app of ['store', 'exchange', 'energy']) ICON_SETS[app].g = () => `<image href="${iconURL(app)}" x="0" y="0" width="100" height="100" preserveAspectRatio="xMidYMid slice"/>`;

const COPPER = [[0, '#ffd9bd'], [0.28, '#e3925b'], [0.55, '#9a4c22'], [0.78, '#dc8a52'], [1, '#5a2a10']];
const NCHROME = [[0, '#ffffff'], [0.45, '#bcc2cb'], [0.56, '#6b717a'], [1, '#e8ebef']];
/** Noir: black tile with shared copper/chrome gradients and an orange needle glow. draw(k) → {defs, body}. */
function noir(draw) {
  const k = K(), d = draw(k);
  return `<defs>${RG(k.id('bg'), [50, 46, 60], [[0, '#17181c'], [0.6, '#08090b'], [1, '#000']])}` +
    `${LG(k.id('cu'), [22, 18, 80, 84], COPPER)}${LG(k.id('cu2'), [80, 84, 22, 18], COPPER)}${LG(k.id('cr'), [38, 38, 62, 62], NCHROME)}` +
    `${LG(k.id('gls'), [0, 14, 0, 52], [[0, '#fff', 0.16], [1, '#fff', 0]])}` +
    `<filter id="${k.id('gl')}" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="1.6" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>${d.defs || ''}</defs>` +
    `<rect width="100" height="100" fill="${k.u('bg')}"/>${d.body}`;
}
/** Copper-bezel dial: bezel, matte face, bold ticks, red zone, orange needle, chrome cap. */
function dial(k, cx, cy, r, needleA, { ticks: n = 5, red = true, tw = 2.6 } = {}) {
  const face = r * 0.84, A0 = 135, A1 = 405;
  const [nx, ny] = pt(cx, cy, face * 0.8, needleA), [b1x, b1y] = pt(cx, cy, r * 0.09, needleA + 90), [b2x, b2y] = pt(cx, cy, r * 0.09, needleA - 90), [tx, ty] = pt(cx, cy, r * 0.18, needleA + 180);
  return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${k.u('cu')}"/><circle cx="${cx}" cy="${cy}" r="${f2(r * 0.9)}" fill="${k.u('cu2')}"/>` +
    `<circle cx="${cx}" cy="${cy}" r="${f2(face)}" fill="#060607"/><circle cx="${cx}" cy="${cy}" r="${f2(face)}" fill="none" stroke="#000" stroke-width="1.2" opacity=".8"/>` +
    (red ? `<path d="${sector(cx, cy, face * 0.8, face * 0.94, 360, A1)}" fill="#e3252f"/>` : '') +
    ticks(cx, cy, face * 0.66, face * 0.9, A0, A1, n, `stroke="#fff" stroke-width="${tw}" stroke-linecap="round"`) +
    `<path d="M${b1x} ${b1y} L${nx} ${ny} L${b2x} ${b2y} L${tx} ${ty} Z" fill="#ff8a1f" filter="${k.u('gl')}"/>` +
    `<circle cx="${cx}" cy="${cy}" r="${f2(r * 0.16)}" fill="${k.u('cr')}"/><circle cx="${cx}" cy="${cy}" r="${f2(r * 0.06)}" fill="#2a2d33"/>` +
    `<path d="M${f2(cx - face * 0.8)} ${f2(cy - face * 0.15)} A${f2(face * 0.82)} ${f2(face * 0.82)} 0 0 1 ${f2(cx + face * 0.8)} ${f2(cy - face * 0.15)} Q${cx} ${f2(cy - face * 0.42)} ${f2(cx - face * 0.8)} ${f2(cy - face * 0.15)} Z" fill="#fff" opacity=".09"/>`;
}
Object.assign(ICON_SETS.telemetry, { g: () => noir((k) => ({ body: dial(k, 50, 50, 33, 300) })) });
Object.assign(ICON_SETS.cockpit, {
  g: () => noir((k) => ({
    defs: LG(k.id('hs'), [0, 26, 0, 74], [[0, '#34363c'], [0.5, '#16171a'], [1, '#08090a']]),
    body: `<rect x="7" y="27" width="86" height="46" rx="23" fill="${k.u('hs')}"/>` +
      `<rect x="7.6" y="27.6" width="84.8" height="44.8" rx="22.4" fill="none" stroke="${k.u('cu')}" stroke-width="1.2"/>` +
      `<path d="M20 29.5 H80" stroke="#fff" stroke-width="1" opacity=".18" stroke-linecap="round"/>` +
      dial(k, 30, 50, 18, 290, { ticks: 4, red: false, tw: 2 }) + dial(k, 70, 50, 18, 240, { ticks: 4, tw: 2 }) +
      `<circle cx="50" cy="50" r="2" fill="#ff8a1f" filter="${k.u('gl')}"/>`,
  })),
});
Object.assign(ICON_SETS.lighting, {
  g: () => noir((k) => ({
    defs: RG(k.id('halo'), [50, 40, 36], [[0, '#fff', 0.32], [0.55, '#fff', 0.08], [1, '#fff', 0]]) +
      RG(k.id('glass'), [44, 32, 28], [[0, '#ffffff'], [0.7, '#eef0f3'], [1, '#c9ced6']]),
    body: `<circle cx="50" cy="40" r="36" fill="${k.u('halo')}"/>` +
      `<path d="M41.5 62 C41.5 55 29 51.5 29 39 A21 21 0 1 1 71 39 C71 51.5 58.5 55 58.5 62 Z" fill="${k.u('glass')}"/>` +
      `<path d="M44.5 61 V46 M55.5 61 V46" stroke="#1d1f24" stroke-width="1.6" stroke-linecap="round"/>` +
      `<path d="M44.5 46 l2.75 -4.5 2.75 4.5 2.75 -4.5 2.75 4.5" fill="none" stroke="#1d1f24" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>` +
      `<path d="M36 34 A15 15 0 0 1 46 25" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".9"/>` +
      `<rect x="40.5" y="62" width="19" height="13" rx="2.5" fill="${k.u('cr')}"/>` +
      `<path d="M40.5 66.3 H59.5 M40.5 70.6 H59.5" stroke="#2b2e34" stroke-width="1.2"/>` +
      `<path d="M44 75 H56 L53.5 80 Q50 81.5 46.5 80 Z" fill="#1d1f24"/>`,
  })),
});
Object.assign(ICON_SETS.online, {
  g: () => noir((k) => {
    const ring = (front) => `<g transform="rotate(-18 50 50)"><path d="M14 50 A36 11 0 0 ${front ? 0 : 1} 86 50" fill="none" stroke="${k.u('cu')}" stroke-width="3.2" stroke-linecap="round"/></g>`;
    return {
      body: ring(false) + `<circle cx="50" cy="50" r="24" fill="#000"/>` +
        `<g fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round"><circle cx="50" cy="50" r="24" stroke-width="2.6"/>` +
        `<ellipse cx="50" cy="50" rx="10.5" ry="24"/><path d="M50 26 V74 M26 50 H74"/>` +
        `<path d="M30.5 37 Q50 41.5 69.5 37 M30.5 63 Q50 58.5 69.5 63"/></g>` +
        ring(true) + ``,
    };
  }),
});

/** Defaults: the user's picks from tools/icons.html (Telemetry, Marketplace and Energy use Noir; Exchange uses New 2). */
export const DEFAULT_PICKS = {
  configurator: 'b', paint: 'a', lighting: 'b', telemetry: 'g', radio: 'c', gallery: 'b', store: 'g', settings: 'b',
  cockpit: 'c', messaging: 'b', exchange: 'e', energy: 'g', online: 'c', finance: 'b', newsstand: 'c',
};

/** Variant ids and labels used by the picker. */
export const FAMILIES = [
  { id: 'classic', label: 'Classic', desc: 'Current flat icon' },
  { id: 'a', label: 'Carbon', desc: 'Graphite tile, neon symbol' },
  { id: 'b', label: 'Vivid', desc: 'Gradient tile, white symbol' },
  { id: 'c', label: 'Object', desc: 'Dimensional illustration' },
];
/** Round-2 designs, only for the apps that have them. */
export const NEW_FAMILIES = [
  { id: 'g', label: 'Noir', desc: 'Black + metal' },
  { id: 'd', label: 'New 1', desc: 'Upgraded pick' },
  { id: 'e', label: 'New 2', desc: 'Fresh idea' },
  { id: 'f', label: 'New 3', desc: 'Fresh idea' },
];

// v5: defaults updated to the user's latest picks, so picks stored by earlier picker versions are ignored.
// Only the apps changed away from DEFAULT_PICKS are stored.
export const PICKS_KEY = 'frontier.iconPicks.v5';
export function storedPicks() { try { return JSON.parse(localStorage.getItem(PICKS_KEY) || '{}') || {}; } catch { return {}; } }
export function iconPicks() { return { ...DEFAULT_PICKS, ...storedPicks() }; }
export function variantSVGBody(app, v) { const s = ICON_SETS[app]; return s && s[v] ? s[v]() : null; }
