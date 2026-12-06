// main.js — Frontier HMI OS shell: launcher, widgets, app window, settings.
// Android-style vehicle OS prototype (HTML/CSS/WebGPU) — apps are real, stateful
// modules registered below; the C++ port keeps this exact shell/app contract.

import { S, emit, onChange, resetAll, vehicleSpecs } from './store.js';
import { apps1 } from './apps1.js';
import { apps2, storeApps } from './apps2.js';

// ── App registry: id -> { title, sub, icon, tile, render } ────────────────────
// Icon set: single-weight stroke SVGs (1.7px, round caps) so every tile reads
// as one designed family — no emoji. Tiles carry the colour, icons stay white.
const I = (paths) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
const ICONS = {
  configurator: I('<path d="M4 16l1.6-5.2A2.5 2.5 0 0 1 8 9h8a2.5 2.5 0 0 1 2.4 1.8L20 16"/><path d="M3.5 16h17v3h-2.2a2.3 2.3 0 0 1-4.6 0H10.3a2.3 2.3 0 0 1-4.6 0H3.5z"/><path d="M7 12.5h.01M17 12.5h.01"/>'),
  paint:        I('<path d="M12 3.5s6 6.6 6 10.4A6 6 0 0 1 6 13.9C6 10.1 12 3.5 12 3.5z"/><path d="M9.2 14.2a2.9 2.9 0 0 0 2.8 3"/>'),
  audio:        I('<path d="M4 9.5v5h3.2L12 18.6V5.4L7.2 9.5H4z"/><path d="M15.5 9.2a4.2 4.2 0 0 1 0 5.6M18 6.8a7.6 7.6 0 0 1 0 10.4"/>'),
  radio:        I('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3M8.5 21h7"/>'),
  games:        I('<rect x="2.8" y="7.5" width="18.4" height="10" rx="5"/><path d="M8 10.8v3.4M6.3 12.5h3.4"/><circle cx="15.6" cy="11.4" r=".4" fill="currentColor"/><circle cx="17.8" cy="13.8" r=".4" fill="currentColor"/>'),
  store:        I('<path d="M5 8.5h14l-1.2 11a2 2 0 0 1-2 1.8H8.2a2 2 0 0 1-2-1.8L5 8.5z"/><path d="M8.5 11V6.8a3.5 3.5 0 0 1 7 0V11"/>'),
  feed:         I('<rect x="3.5" y="4.5" width="17" height="15.5" rx="2"/><path d="M7 9h6.5M7 12.5h10M7 16h10"/><rect x="15" y="7.5" width="2.8" height="2.8" rx=".6"/>'),
  nav:          I('<circle cx="12" cy="12" r="8.8"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/><circle cx="12" cy="12" r=".6" fill="currentColor"/>'),
  settings:     I('<path d="M5 7h9M18 7h1M5 12h3M12 12h7M5 17h11M20 17h-1"/><circle cx="16" cy="7" r="1.8"/><circle cx="10" cy="12" r="1.8"/><circle cx="18" cy="17" r="1.8"/>'),
  weather:      I('<path d="M7 18.5h9.3a4 4 0 0 0 .8-7.9A5.6 5.6 0 0 0 6.3 12 3.4 3.4 0 0 0 7 18.5z"/><path d="M17.5 4.2l.7-1.4M19.8 6.4l1.5-.4M19 3.4l1-1.2"/>'),
  obd:          I('<path d="M5 19a9 9 0 1 1 14 0"/><path d="M12 14.5l3.8-5"/><circle cx="12" cy="14.5" r="1.1"/><path d="M4.5 19h15"/>'),
  dashcam:      I('<rect x="3" y="7.5" width="13" height="10" rx="2"/><path d="M16 10.8l5-2.6v8.6l-5-2.6"/><circle cx="9.5" cy="12.5" r="2.6"/>'),
  conecrusher:  I('<circle cx="12" cy="12" r="8.6"/><circle cx="12" cy="12" r="4.8"/><circle cx="12" cy="12" r="1" fill="currentColor"/>'),
};
const META = {
  configurator: { title: 'Configurator', icon: ICONS.configurator, tile: 'linear-gradient(145deg,#4b5872,#171b24 70%)' },
  paint:        { title: 'Paint',        icon: ICONS.paint,        tile: 'linear-gradient(145deg,#f97316,#9a3412 75%)' },
  audio:        { title: 'Audio',        icon: ICONS.audio,        tile: 'linear-gradient(145deg,#22d3ee,#155e75 75%)' },
  radio:        { title: 'Radio',        icon: ICONS.radio,        tile: 'linear-gradient(145deg,#f43f5e,#881337 75%)' },
  games:        { title: 'Game Centre',  icon: ICONS.games,        tile: 'linear-gradient(145deg,#a78bfa,#4c1d95 75%)' },
  store:        { title: 'Play Store',   icon: ICONS.store,        tile: 'linear-gradient(145deg,#4ade80,#14532d 78%)' },
  feed:         { title: 'Feed',         icon: ICONS.feed,         tile: 'linear-gradient(145deg,#38bdf8,#0c4a6e 75%)' },
  nav:          { title: 'Navigation',   icon: ICONS.nav,          tile: 'linear-gradient(145deg,#2dd4bf,#134e4a 75%)' },
  settings:     { title: 'Settings',     icon: ICONS.settings,     tile: 'linear-gradient(145deg,#64748b,#1e293b 75%)' },
  weather:      { title: 'Weather',      icon: ICONS.weather,      tile: 'linear-gradient(145deg,#60a5fa,#0369a1 75%)' },
  obd:          { title: 'OBD',          icon: ICONS.obd,          tile: 'linear-gradient(145deg,#fbbf24,#92400e 78%)' },
  dashcam:      { title: 'Dashcam',      icon: ICONS.dashcam,      tile: 'linear-gradient(145deg,#fb923c,#7c2d12 75%)' },
  conecrusher:  { title: 'Cone Crusher', icon: ICONS.conecrusher,  tile: 'linear-gradient(145deg,#f472b6,#9d174d 75%)' },
};
const REGISTRY = { ...apps1, ...apps2, ...storeApps };
// store-bundled apps open their host app where appropriate
REGISTRY.conecrusher = apps2.games;

// ── Settings app (OS-level) ───────────────────────────────────────────────────
const settingsApp = {
  title: 'Settings', sub: 'OS · theme · display · data',
  render(body, api) {
    body.innerHTML = `
      <div class="grid2">
        <div class="card"><h3>APPEARANCE</h3><div id="setAccent"></div><div id="setWall"></div><div id="setFont"></div><div id="setBright"></div></div>
        <div>
          <div class="card"><h3>SYSTEM</h3>
            <div class="listrow"><div style="flex:1">Reduce motion<div class="dim small">Calms transitions and turntable spin</div></div><label class="switch"><input type="checkbox" id="motionTgl" ${S.settings.motion ? '' : 'checked'}><i></i></label></div>
            <div class="listrow"><div style="flex:1">Frontier OS<div class="dim small">Prototype build 13 · HTML/WebGPU → C++ path</div></div><span class="chip">v0.13</span></div>
            <div class="listrow"><div style="flex:1">Storage<div class="dim small">Apps & vehicle data</div></div><span class="dim">1.2 GB</span></div>
          </div>
          <div class="card"><h3>DATA</h3>
            <div class="small dim" style="margin-bottom:10px">Reset clears configuration, paint, installed store apps and best lap.</div>
            <button class="btn danger" id="resetBtn">Reset HMI to factory</button>
          </div>
        </div>
      </div>`;
    const accents = [['#ff6a1a', 'Ember'], ['#3d9be8', 'Glacier'], ['#43d17c', 'Forest'], ['#b78bff', 'Violet'], ['#ff4545', 'Race Red']];
    const acc = document.createElement('div');
    acc.innerHTML = '<div class="small dim" style="margin:8px 0">ACCENT THEME</div>';
    const row = document.createElement('div'); row.className = 'row';
    for (const [c] of accents) {
      const sw = document.createElement('button');
      sw.className = 'swatch' + (S.settings.accent === c ? ' on' : '');
      sw.style.background = c;
      sw.onclick = () => { S.settings.accent = c; emit(); api.renderApp('settings'); };
      row.appendChild(sw);
    }
    acc.appendChild(row);
    body.querySelector('#setAccent').appendChild(acc);

    const wall = document.createElement('div');
    wall.innerHTML = '<div class="small dim" style="margin:12px 0 6px">WALLPAPER</div>';
    const seg = document.createElement('div'); seg.className = 'seg';
    for (const w of ['carbon', 'sunset', 'ocean', 'forest']) {
      const b = document.createElement('button');
      b.textContent = w[0].toUpperCase() + w.slice(1);
      if (S.settings.wallpaper === w) b.className = 'on';
      b.onclick = () => { S.settings.wallpaper = w; emit(); api.renderApp('settings'); };
      seg.appendChild(b);
    }
    wall.appendChild(seg);
    body.querySelector('#setWall').appendChild(wall);

    const font = document.createElement('div');
    font.innerHTML = '<div class="small dim" style="margin:12px 0 6px">FONT SIZE</div>';
    const fr = document.createElement('input');
    fr.type = 'range'; fr.min = 0.85; fr.max = 1.25; fr.step = 0.05; fr.value = S.settings.fontScale;
    fr.oninput = () => { S.settings.fontScale = +fr.value; emit(); };
    font.appendChild(fr);
    body.querySelector('#setFont').appendChild(font);

    const bright = document.createElement('div');
    bright.innerHTML = '<div class="small dim" style="margin:12px 0 6px">DISPLAY BRIGHTNESS</div>';
    const br = document.createElement('input');
    br.type = 'range'; br.min = 40; br.max = 100; br.value = S.settings.brightness;
    br.oninput = () => { S.settings.brightness = +br.value; emit(); };
    bright.appendChild(br);
    body.querySelector('#setBright').appendChild(bright);

    body.querySelector('#motionTgl').onchange = (e) => { S.settings.motion = !e.target.checked; emit(); };
    body.querySelector('#resetBtn').onclick = () => { resetAll(); api.toast('Factory reset complete'); api.goHome(); };
    return null;
  },
};
REGISTRY.settings = settingsApp;
META.settings.sub = 'OS settings';

// ── Shell ─────────────────────────────────────────────────────────────────────
const $ = (id) => document.getElementById(id);
const display = $('display');
let cleanup = null;
let currentApp = null;

function toast(msg) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.remove('show'), 2400);
}

const api = {
  open: (id) => openApp(id),
  toast,
  renderApp: (id) => openApp(id),
  goHome: () => goHome(),
};

function applySettings() {
  document.documentElement.style.setProperty('--accent', S.settings.accent);
  display.style.setProperty('--font-scale', S.settings.fontScale);
  display.classList.toggle('reduce-motion', !S.settings.motion);
  $('wallpaper').className = S.settings.wallpaper;
  $('brightness-veil').style.opacity = String(1 - S.settings.brightness / 100);
}

// Top-down vehicle with parking-sensor arcs, painted in the owner's colours.
function topDownCarSVG() {
  const body = S.paint.color, roof = S.paint.roof;
  const arc = (d, o) => `<path d="${d}" fill="none" stroke="var(--accent)" stroke-width="1.4" stroke-linecap="round" opacity="${o}"/>`;
  return `<svg class="car-top-svg" viewBox="0 0 120 150" aria-hidden="true">
    ${arc('M28 26 Q60 6 92 26', .95)}${arc('M36 33 Q60 18 84 33', .55)}${arc('M45 39 Q60 30 75 39', .3)}
    ${arc('M28 124 Q60 144 92 124', .95)}${arc('M36 117 Q60 132 84 117', .55)}${arc('M45 111 Q60 120 75 111', .3)}
    ${arc('M14 52 Q6 75 14 98', .5)}${arc('M106 52 Q114 75 106 98', .5)}
    <rect x="30" y="34" width="60" height="82" rx="17" fill="${body}"/>
    <rect x="30" y="34" width="60" height="82" rx="17" fill="url(#vehSheen)"/>
    <rect x="38" y="55" width="44" height="26" rx="9" fill="${roof}"/>
    <rect x="40" y="46" width="40" height="7" rx="3.5" fill="#0b1220" opacity=".75"/>
    <rect x="40" y="97" width="40" height="6" rx="3" fill="#0b1220" opacity=".65"/>
    <rect x="24" y="46" width="7" height="16" rx="3" fill="#111318"/><rect x="89" y="46" width="7" height="16" rx="3" fill="#111318"/>
    <rect x="24" y="90" width="7" height="16" rx="3" fill="#111318"/><rect x="89" y="90" width="7" height="16" rx="3" fill="#111318"/>
    <defs><linearGradient id="vehSheen" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#fff" stop-opacity=".28"/><stop offset=".45" stop-color="#fff" stop-opacity="0"/>
      <stop offset="1" stop-color="#000" stop-opacity=".3"/></linearGradient></defs>
  </svg>`;
}

function renderHome() {
  const sp = vehicleSpecs();
  const hour = new Date().getHours();
  $('hero-title').textContent = hour < 12 ? 'Good morning, Driver.' : hour < 18 ? 'Good afternoon, Driver.' : 'Good evening, Driver.';
  $('hero-sub').textContent = `${S.config.drivetrain} · ${S.config.rideMode} · ${S.paint.finish} paint — lobby forming, route clear.`;
  $('hero-stats').innerHTML = `
    <div class="hstat"><b>${sp.power}</b><span>hp</span></div>
    <div class="hstat"><b>${sp.zeroToHundred.toFixed(1)}s</b><span>0–100</span></div>
    <div class="hstat"><b>${sp.topSpeed}</b><span>km/h top</span></div>
    <div class="hstat"><b>${sp.groundClearance}</b><span>mm clearance</span></div>`;

  $('w-vehicle').innerHTML = `
    <div class="widget-head"><h4>Vehicle · ${S.config.drivetrain} · ${S.config.rideMode}</h4><span class="chip ${S.locked ? '' : 'green'}">${S.locked ? 'Locked' : 'Unlocked'}</span></div>
    <div class="veh-stage">
      <span class="psi-chip tl">FL<b>35</b></span><span class="psi-chip tr">FR<b>35</b></span>
      ${topDownCarSVG()}
      <span class="psi-chip bl">RL<b>34</b></span><span class="psi-chip br">RR<b>35</b></span>
    </div>
    <div class="veh-meta"><span><b style="color:${S.paint.color}">●</b> ${S.paint.finish} paint</span><span>${sp.groundClearance} mm · ${sp.power} hp</span></div>
    <div class="row veh-actions">
      <button class="btn ${S.locked ? '' : 'ghost'}" id="lockBtn">${S.locked ? 'Unlock vehicle' : 'Lock vehicle'}</button>
      <button class="btn ghost" id="cfgBtn">Configure</button>
    </div>`;
  $('lockBtn').onclick = () => { S.locked = !S.locked; emit(); toast(S.locked ? 'Vehicle locked' : 'Vehicle unlocked'); };
  $('cfgBtn').onclick = () => openApp('configurator');

  $('w-nav').innerHTML = `
    <div class="widget-head"><h4>Navigation</h4><span class="chip green">Route clear</span></div>
    <div class="big">Deadwood</div>
    <div class="sub">Main Gate · 12.4 km · ETA 17 min</div>
    <svg class="route-mini" viewBox="0 0 220 54" aria-hidden="true">
      <path d="M8 44 C60 44 70 12 118 12 S190 20 212 10" fill="none" stroke="#2b3242" stroke-width="5" stroke-linecap="round"/>
      <path d="M8 44 C60 44 70 12 118 12 S190 20 212 10" fill="none" stroke="var(--accent)" stroke-width="2.4" stroke-linecap="round" stroke-dasharray="5 6"/>
      <circle cx="8" cy="44" r="4.5" fill="var(--accent)"/><circle cx="212" cy="10" r="4.5" fill="#fff"/>
    </svg>
    <div class="alert-line">Falling-tree reports on Forest Rd — reroute ready</div>
    <button class="btn ghost widget-cta" id="navBtn">Open Navigation</button>`;
  $('navBtn').onclick = () => openApp('nav');

  const faces = [['K', '#7c3aed'], ['R', '#0ea5e9'], ['M', '#f59e0b'], ['T', '#10b981']];
  $('w-lobby').innerHTML = `
    <div class="widget-head"><h4>Lobby · Game Centre</h4><span class="chip">Live</span></div>
    <div class="big">4<span class="dim" style="font-size:.55em">/6</span></div>
    <div class="sub">players waiting · 3 ready</div>
    <div class="avatar-stack">${faces.map(([n, c]) => `<span class="avatar" style="background:${c}">${n}</span>`).join('')}<span class="avatar more">+2</span></div>
    <div class="sub">${S.bestLapMs ? `Your best lap <b class="accent">${(S.bestLapMs / 1000).toFixed(1)}s</b>` : 'No lap time yet — set one while you wait'}</div>
    <button class="btn ghost widget-cta" id="lobbyBtn">Enter Game Centre</button>`;
  $('lobbyBtn').onclick = () => openApp('games');

  const grid = $('icon-grid');
  grid.innerHTML = '';
  const order = ['configurator', 'paint', 'nav', 'radio', 'games', 'feed', 'audio', 'store', 'weather', 'obd', 'dashcam', 'settings'];
  let tileIndex = 0;
  for (const id of order) {
    if (!S.installed.includes(id) || !REGISTRY[id]) continue;
    const m = META[id];
    const b = document.createElement('button');
    b.className = 'app-icon';
    b.style.animationDelay = `${tileIndex++ * 40}ms`;
    b.innerHTML = `<div class="tile" style="background:${m.tile}">${m.icon}</div><span>${m.title}</span>`;
    b.onclick = () => openApp(id);
    grid.appendChild(b);
  }
  const dock = $('dock');
  dock.innerHTML = '';
  for (const id of ['configurator', 'paint', 'radio', 'games', 'settings']) {
    if (!REGISTRY[id]) continue;
    const m = META[id];
    const b = document.createElement('button');
    b.className = 'app-icon';
    b.innerHTML = `<div class="tile" style="background:${m.tile}">${m.icon}</div><span>${m.title}</span>`;
    b.onclick = () => openApp(id);
    dock.appendChild(b);
  }
}

function openApp(id) {
  const app = REGISTRY[id];
  if (!app) { toast('App not installed'); return; }
  if (cleanup) { cleanup(); cleanup = null; }
  currentApp = id;
  $('home').classList.add('hidden');
  $('dock').classList.add('hidden');
  const win = $('app-window');
  win.classList.remove('hidden');
  $('app-title').textContent = app.title || META[id]?.title || id;
  $('app-sub').textContent = app.sub || META[id]?.sub || '';
  $('app-chip').textContent = (META[id]?.title || 'APP').toUpperCase();
  const bodyEl = $('app-body');
  bodyEl.innerHTML = '';
  bodyEl.scrollTop = 0;
  cleanup = app.render(bodyEl, api) || null;
  bodyEl.querySelectorAll('input[type=range]').forEach((el) => el.dispatchEvent(new Event('input', { bubbles: true })));
}

function goHome() {
  if (cleanup) { cleanup(); cleanup = null; }
  currentApp = null;
  $('app-window').classList.add('hidden');
  $('home').classList.remove('hidden');
  $('dock').classList.remove('hidden');
  renderHome();
}

$('backBtn').onclick = goHome;
$('homebar').onclick = goHome;
window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && currentApp) goHome(); });

// Range sliders: keep the accent fill proportional to value (design-system hook).
document.addEventListener('input', (e) => {
  const el = e.target;
  if (el.type === 'range') {
    const pct = ((el.value - el.min) / (el.max - el.min)) * 100;
    el.style.setProperty('--fill', pct + '%');
  }
});
document.addEventListener('DOMContentLoaded', () => {
  document.querySelectorAll('input[type=range]').forEach((el) => el.dispatchEvent(new Event('input', { bubbles: true })));
});

function tickClock() {
  const d = new Date();
  $('sb-clock').textContent = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}
setInterval(tickClock, 1000);
tickClock();

onChange(() => { applySettings(); if (!currentApp) renderHome(); });
applySettings();
renderHome();
