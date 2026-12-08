// Digital energy gauges — round "pods" (dark disc, orange accent, white knobs) used by the Energy app and the
// Cockpit cluster, plus the powertrain line icons (gas / diesel / hybrid / electric) for the type selector.
// Everything is plain SVG built from strings, so a pod is cheap to redraw a few times a second.
// C++ port: EnergyPodRenderer (same primitives: arcs, dashed rings, text, car silhouette) on the cluster canvas.
import { OS } from '../../os/system.js';
import { h } from '../../os/ui.js';
import { PT, GAUGES } from '../../services/energy.js';

export const ORANGE = '#ff5a1f';
const GREY = '#55565c', DARK = '#2c2d31', TXT = '#f2f2f2', DIM = '#8d8e94';
let uid = 0;
const f1 = (n) => (Math.round(n * 10) / 10).toFixed(1);
const P = (a, r) => [100 + r * Math.sin(a), 100 - r * Math.cos(a)];
const deg = (d) => (d * Math.PI) / 180;
function arc(r, a0, a1) {
  if (a1 - a0 >= Math.PI * 2 - 1e-3) a1 = a0 + Math.PI * 2 - 1e-3;
  const [x0, y0] = P(a0, r), [x1, y1] = P(a1, r);
  return `M${x0.toFixed(2)} ${y0.toFixed(2)}A${r} ${r} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
}
const knob = (a, r, s = 10) => { const [x, y] = P(a, r); return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${s + 3}" fill="#1d1d20"/><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${s}" fill="#fff"/>`; };
const text = (x, y, s, v, fill = TXT, anchor = 'middle', w = 400) => `<text x="${x}" y="${y}" font-size="${s}" font-weight="${w}" fill="${fill}" text-anchor="${anchor}" dominant-baseline="middle">${v}</text>`;
const glow = (id, x, y, r, o = 0.55) => `<radialGradient id="gl${id}"><stop offset="0" stop-color="${ORANGE}" stop-opacity="${o}"/><stop offset="1" stop-color="${ORANGE}" stop-opacity="0"/></radialGradient><circle cx="${x}" cy="${y}" r="${r}" fill="url(#gl${id})"/>`;

/** Top-down car (front up) used in the flap / range / warning pods. */
function car(x, y, w, len) {
  const r = w * 0.32;
  return `<g stroke="#8b8c91" stroke-width="1.6" fill="#2a2b2f">
    <rect x="${x - w / 2}" y="${y}" width="${w}" height="${len}" rx="${r}"/>
    <path d="M${x - w / 2 + 5} ${y + len * 0.2} Q${x} ${y + len * 0.13} ${x + w / 2 - 5} ${y + len * 0.2} L${x + w / 2 - 8} ${y + len * 0.33} Q${x} ${y + len * 0.29} ${x - w / 2 + 8} ${y + len * 0.33}Z" fill="#141518"/>
    <rect x="${x - w / 2 + 8}" y="${y + len * 0.36}" width="${w - 16}" height="${len * 0.44}" rx="4" fill="#232428" stroke="#5f6066"/>
    <path d="M${x - w / 2 + 8} ${y + len * 0.86} Q${x} ${y + len * 0.9} ${x + w / 2 - 8} ${y + len * 0.86}" fill="none"/>
    <path d="M${x - w / 2 + 10} ${y + len * 0.47} H${x + w / 2 - 10} M${x - w / 2 + 10} ${y + len * 0.58} H${x + w / 2 - 10} M${x - w / 2 + 10} ${y + len * 0.69} H${x + w / 2 - 10}" stroke="#3b3c41" stroke-width="1.2"/>
  </g>`;
}

/** Snapshot of everything the pods draw, from the energy service + vehicle telemetry. */
export function gaugeState() {
  const E = OS.services.energy, T = OS.services.vehicle.telemetry, sp = E.spec, rng = E.range(), avg = E.avg();
  const evNow = sp.id === 'electric' || (sp.id === 'hybrid' && E.live.ev);
  const live = evNow ? E.live.kwh100 : E.live.lper100, av = evNow ? avg.k : avg.l;
  return {
    type: sp.id, level: E.level, reserve: E.get('reserve') / 100, low: E.low(), tank: E.hasTank,
    amount: E.hasTank ? E.litres : E.kwh, unit: E.hasTank ? 'L' : 'kWh', range: rng.total, rangeEv: rng.ev, trip: E.get('trip') || 0,
    live, avg: av, consUnit: evNow ? 'kWh/100 km' : 'L/100 km', regen: T.brake > 0.05 && E.hasBattery, ev: evNow,
    locked: E.get('portLocked'), job: E.job, heading: T.heading || 0, stations: E.stations(), dist: (km) => OS.settings.dist(km * 1000),
  };
}

const POD = {
  level(st, id) {
    const A0 = deg(20), SW = deg(280), a = A0 + SW * Math.max(0.002, st.level);
    const col = st.low ? '#ff3b2e' : ORANGE;
    return `<circle cx="100" cy="100" r="84" fill="none" stroke="${GREY}" stroke-width="5" stroke-dasharray="9 7" opacity=".9"/>
      <path d="${arc(64, A0, A0 + SW)}" stroke="${DARK}" stroke-width="15" fill="none" stroke-linecap="round"/>
      <path d="${arc(64, a, A0 + SW)}" stroke="${GREY}" stroke-width="15" fill="none" stroke-linecap="round" opacity=".75"/>
      <path d="${arc(64, A0, a)}" stroke="${col}" stroke-width="15" fill="none" stroke-linecap="round"/>
      ${knob(A0 + SW * st.reserve, 64, 8)}${knob(a, 64, 10)}
      ${text(100, 96, 44, Math.round(st.level * 100))}${text(100, 128, 13, `${f1(st.amount)} ${st.unit}`, DIM)}`;
  },
  eff(st) {
    const A0 = deg(220), SW = deg(280), max = st.ev ? 45 : 30;
    const a = A0 + SW * Math.min(1, st.live / max), am = A0 + SW * Math.min(1, st.avg / max);
    return `<circle cx="100" cy="100" r="84" fill="none" stroke="${GREY}" stroke-width="5" stroke-dasharray="9 7" opacity=".9"/>
      <path d="${arc(64, A0, A0 + SW)}" stroke="${DARK}" stroke-width="15" fill="none" stroke-linecap="round"/>
      ${st.live > 0.05 ? `<path d="${arc(64, A0, a)}" stroke="${ORANGE}" stroke-width="15" fill="none" stroke-linecap="round"/>` : ''}
      ${knob(am, 64, 9)}
      ${text(100, 94, 40, st.regen ? '−' : f1(st.live))}${text(100, 124, 12, st.regen ? 'REGEN' : st.consUnit, st.regen ? '#3ddc84' : DIM)}
      ${text(100, 160, 12, `avg ${f1(st.avg)}`, DIM)}`;
  },
  range(st, id) {
    const x0 = 34, x1 = 128, frac = st.range > 0 ? Math.min(1, st.trip / st.range) : 1, xt = x0 + (x1 - x0) * frac, short = st.trip > st.range;
    const rv = st.dist(st.range).split(' '), tv = st.dist(st.trip).split(' ');
    return `${glow(id, 150, 100, 46, 0.5)}${car(176, 14, 58, 172)}
      ${text(x0, 78, 40, rv[0], ORANGE, 'start', 500)}${text(x0 + 4 + rv[0].length * 23, 84, 13, rv[1], ORANGE, 'start')}
      <path d="M${x0} 104 H${xt.toFixed(1)}" stroke="${short ? '#ff3b2e' : ORANGE}" stroke-width="6" stroke-linecap="round"/>
      <path d="M${xt.toFixed(1)} 104 H${x1 + 12}" stroke="${ORANGE}" stroke-width="2.5" opacity=".9"/>
      <path d="M${xt.toFixed(1)} 96 V112" stroke="${ORANGE}" stroke-width="2.5"/>
      ${text(x0, 130, 30, tv[0], DIM, 'start')}${text(x0 + 4 + tv[0].length * 17, 134, 12, `${tv[1]} trip`, DIM, 'start')}`;
  },
  port(st, id) {
    const open = !st.locked, lock = open
      ? `<rect x="40" y="96" width="38" height="32" rx="6" fill="${ORANGE}"/><path d="M48 96 V84 a11 11 0 0 1 21.5 -3.5" stroke="${ORANGE}" stroke-width="6" fill="none" stroke-linecap="round"/>`
      : `<rect x="40" y="96" width="38" height="32" rx="6" fill="${GREY}"/><path d="M48 96 V86 a11 11 0 0 1 22 0 V96" stroke="${GREY}" stroke-width="6" fill="none"/>`;
    const pct = st.job ? text(59, 150, 13, `${Math.round(st.level * 100)}%`, ORANGE) : '';
    return `${open ? glow(id, 132, 104, 36, 0.6) : ''}${car(162, 6, 62, 190)}${lock}${pct}
      <path d="M112 ${open ? 84 : 92} V${open ? 124 : 116}" stroke="${open ? ORANGE : GREY}" stroke-width="5" stroke-linecap="round"/>`;
  },
  warn(st, id) {
    const c = st.low ? ORANGE : GREY;
    return `${st.low ? glow(id, 100, 132, 40, 0.65) : ''}${car(100, 128, 66, 120)}
      <path d="M100 38 L124 80 H76 Z" fill="${c}" stroke="${c}" stroke-width="6" stroke-linejoin="round"/>
      <path d="M100 52 V66" stroke="#1d1d20" stroke-width="5" stroke-linecap="round"/><circle cx="100" cy="73.5" r="3" fill="#1d1d20"/>
      <path d="M88 104 H112" stroke="${c}" stroke-width="4" stroke-linecap="round"/>`;
  },
  radar(st) {
    const rings = [82, 62, 42];
    const dots = st.stations.slice(0, 5).map((s, i) => {
      const r = s.km < 4 ? 42 : s.km < 8 ? 62 : 82, a = s.bearing - st.heading;
      const [x, y] = P(a, r);
      return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${i === 0 ? 7.5 : 6.5}" fill="${i === 0 ? ORANGE : s.km > 10 ? '#9a9ba0' : '#fff'}"/>`;
    }).join('');
    return `${rings.map((r) => `<circle cx="100" cy="100" r="${r}" fill="none" stroke="#28292d" stroke-width="13"/>`).join('')}
      <circle cx="100" cy="100" r="25" fill="${ORANGE}"/>
      <path d="M90 110 L112 88 L104 112 L101 101Z" fill="#1d1d20" stroke="#1d1d20" stroke-width="2" stroke-linejoin="round"/>
      ${dots}`;
  },
  route(st) {
    const s = st.stations[0], rot = ((s ? s.bearing : 0) - st.heading) * 180 / Math.PI;
    const dots = Array.from({ length: 36 }, (_, i) => { const [x, y] = P(deg(i * 10), 86); return i % 9 === 0 ? '' : `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="2.3" fill="#6d6e73"/>`; }).join('');
    const lab = [['N', 0], ['E', 90], ['S', 180], ['W', 270]].map(([l, d]) => { const [x, y] = P(deg(d), 70); return text(x.toFixed(1), y.toFixed(1), 16, l, '#b3b4b8'); }).join('');
    return `${dots}${lab}
      <g transform="rotate(${rot.toFixed(1)} 100 100)">
        <path d="M100 100 C 86 86, 118 76, 106 62 S 118 40, 112 32" stroke="#3b3c41" stroke-width="5" fill="none" stroke-linecap="round"/>
        <path d="M100 138 C 100 120, 86 116, 92 106 S 104 96, 100 100" stroke="${ORANGE}" stroke-width="5" fill="none" stroke-linecap="round"/>
        <path d="M100 100 C 112 92, 102 80, 112 70 S 120 46, 124 40" stroke="${ORANGE}" stroke-width="5" fill="none" stroke-linecap="round"/>
        <circle cx="100" cy="100" r="6" fill="#1d1d20" stroke="#fff" stroke-width="3"/>
        <circle cx="124" cy="40" r="7" fill="#fff"/>
      </g>
      <path d="M100 128 C 108 140, 108 148, 100 152 C 92 148, 92 140, 100 128Z" fill="#fff" transform="rotate(180 100 140)"/>
      <path d="M86 52 l5 -5 l5 5 l-5 5z" fill="#6d6e73"/>`;
  },
};

/** One pod as an SVG string. */
export function podSvg(kind, st) {
  const id = ++uid;
  const inner = (POD[kind] || POD.level)(st, id);
  return `<svg viewBox="0 0 200 200" class="eg-svg" font-family="inherit"><defs><clipPath id="c${id}"><circle cx="100" cy="100" r="96"/></clipPath>
    <radialGradient id="b${id}" cx="50%" cy="38%" r="64%"><stop offset="0" stop-color="#242428"/><stop offset="1" stop-color="#19191c"/></radialGradient></defs>
    <circle cx="100" cy="100" r="96" fill="url(#b${id})"/><g clip-path="url(#c${id})">${inner}</g></svg>`;
}

/** Pod element with update(state). */
export function pod(kind, { label = true, cls = '', onClick } = {}) {
  const g = GAUGES.find((x) => x.id === kind) || GAUGES[0];
  const face = h('div', { class: 'eg-face' });
  const cap = label ? h('div', { class: 'eg-cap' }, g.name) : null;
  const el = h(onClick ? 'button' : 'div', { class: `eg-pod ${cls}`, onClick }, face, cap);
  el.kind = kind;
  el.update = (st = gaugeState()) => { face.innerHTML = podSvg(kind, st); };
  return el;
}

/* --------------------------- powertrain line icons --------------------------- */
const pump = (letter, col) => `<path d="M16 72V16a7 7 0 017-7h18a7 7 0 017 7v56"/><path d="M8 72h48"/><rect x="22" y="16" width="20" height="11" rx="2.5"/>
  <path d="M48 32h4.5a3.5 3.5 0 013.5 3.5V58a3 3 0 006 0V30l-6-7"/>
  <text x="32" y="51" text-anchor="middle" dominant-baseline="middle" font-size="22" font-weight="700" fill="${col}" stroke="none">${letter}</text>`;
const ICONS = {
  gas: () => pump('G', PT.gas.color),
  diesel: () => pump('D', PT.diesel.color),
  hybrid: () => `<ellipse cx="32" cy="34" rx="20" ry="24"/><path d="M20 30a12 12 0 0124 0" stroke="${PT.hybrid.color}" stroke-width="4.5" stroke-linecap="round"/>
    <path d="M27 30v7M37 30v7M23 37h18v5a9 9 0 01-18 0z"/><path d="M32 51v27"/>`,
  electric: () => `<rect x="14" y="12" width="36" height="62" rx="6"/><path d="M24 12V6h16v6"/>
    <path d="M35 22l-9 14h7l-3 11 10-15h-7z" fill="${PT.electric.color}" stroke="${PT.electric.color}" stroke-width="1.5" stroke-linejoin="round"/>
    <path d="M22 56h20M22 64h20"/>`,
};
export const ptIcon = (id) => `<svg viewBox="0 0 64 80" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">${ICONS[id]()}</svg>`;
