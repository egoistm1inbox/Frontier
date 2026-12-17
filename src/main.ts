import * as THREE from 'three';
import './style.css';
import { City } from './city/city';
import type { BuildingInstance } from './city/building';
import { SceneView } from './render/scene';
import { clamp, lerp } from './core/rng';
import { PHASE } from './city/plan';

type Mode = 'build' | 'complete' | 'ruined' | 'xray';

const $ = <T extends HTMLElement>(sel: string) => document.querySelector(sel) as T;
const viewport = $('#viewport');

const view = new SceneView(viewport);
let seed = Math.floor(Math.random() * 1e9);
let city = new City(seed);
view.scene.add(city.group);

// ---------------------------------------------------------------- state
const state = {
  mode: 'build' as Mode,
  playing: true,
  speed: 1,
  progress: 0.3,
  ruin: 0.68,
  hour: 15.2,
  layers: {
    facade: true,
    interior: true,
    services: true,
    rebar: true,
    site: true,
    shadows: true,
  },
  selected: null as BuildingInstance | null,
  cut: 0,
};

const cutPlane = new THREE.Plane(new THREE.Vector3(-1, 0, 0), 0);

// ---------------------------------------------------------------- helpers
function buildingProgressLabel(p: number) {
  if (p <= 0.001) return 'Not started';
  if (p < PHASE.structStart) return 'Excavation & piling';
  if (p < 0.3) return 'Core & frame rising';
  if (p < PHASE.structEnd) return 'Frame & slab pours';
  if (p < PHASE.facadeEnd) return 'Facade install';
  if (p < PHASE.done) return 'Fit-out & services';
  return 'Complete';
}

function setMode(mode: Mode) {
  state.mode = mode;
  document.body.dataset.mode = mode;
  document.querySelectorAll('#modes button').forEach((b) => {
    b.classList.toggle('active', (b as HTMLElement).dataset.mode === mode);
  });
  if (mode === 'build') {
    city.setRuin(0);
    applyProgress();
  } else if (mode === 'complete') {
    state.progress = 1;
    city.setProgress(1);
    city.setRuin(0);
  } else if (mode === 'ruined') {
    state.progress = 1;
    city.setProgress(1);
    city.setRuin(state.ruin);
  } else if (mode === 'xray') {
    state.progress = 1;
    city.setProgress(1);
    city.setRuin(0);
  }
  view.setRuinedMood(mode === 'ruined' ? state.ruin : 0);
  city.setAsh(mode === 'ruined' ? state.ruin * 0.9 : 0);
  applyLayers();
  syncTimelineUI();
  syncInspector();
}

function applyProgress() {
  city.setProgress(state.progress);
  if (state.mode !== 'build') return;
  city.setRuin(0);
  syncTimelineUI();
}

function applyLayers() {
  const L = state.layers;
  const xray = state.mode === 'xray';
  for (const b of city.buildings) {
    const facade = L.facade && !xray;
    const interior = L.interior && !xray;
    for (const key of ['glass', 'clad', 'mullion'] as const) {
      const m = b.meshes.get(key);
      if (m) m.visible = facade;
    }
    const im = b.meshes.get('interior');
    if (im) im.visible = interior;
    const pm = b.meshes.get('pipe');
    if (pm) pm.visible = L.services;
    const rm = b.meshes.get('rebar');
    if (rm) rm.visible = L.rebar;
    const sm = b.meshes.get('site');
    if (sm) sm.visible = L.site;
    if (b.craneMast) b.craneMast.visible = L.site;
    if (b.craneJib) b.craneJib.visible = L.site;
  }
  view.sun.castShadow = L.shadows;
  view.renderer.shadowMap.enabled = L.shadows;
}

function syncTimelineUI() {
  const p = state.progress;
  ($('#progress') as HTMLInputElement).value = String(p);
  const day = Math.round(p * city.plan.totalDays);
  $('#phase-day').textContent = `Day ${String(day).padStart(4, '0')}`;
  const avg = city.buildings.reduce((s, b) => s + b.progress, 0) / Math.max(1, city.buildings.length);
  let label = 'Handover & occupancy';
  if (p < 0.04) label = 'Site establishment';
  else if (p < 0.16) label = 'Excavation & piling';
  else if (p < 0.34) label = 'Foundations & podium';
  else if (p < 0.56) label = 'Frame, slabs & core rising';
  else if (p < 0.74) label = 'Facade installation';
  else if (p < 0.9) label = 'Fit-out, MEP & commissioning';
  else label = 'Handover & occupancy';
  $('#phase-name').textContent = `${label} · ${Math.round(avg * 100)}% avg build`;
  ($('#play') as HTMLElement).classList.toggle('paused', !state.playing);
}

function syncInspector() {
  const inst = state.selected;
  const el = $('#inspector');
  document.body.dataset.selected = inst ? 'true' : 'false';
  if (!inst) {
    el.classList.add('hidden');
    return;
  }
  el.classList.remove('hidden');
  const p = inst.plan;
  const f = inst.spec;
  $('#insp-name').textContent = f.name;
  $('#insp-sub').textContent = `${f.program} · ${p.floors} storeys · ${Math.round(p.topY)} m`;
  const built = Math.round(
    clamp((inst.progress - PHASE.structStart) / (PHASE.structEnd - PHASE.structStart), 0, 1) * p.floors,
  );
  const gfa = Math.round(p.floorArea);
  const rows: [string, string][] = [
    ['Facade', f.volumes[0].facade.style],
    ['Structure', 'RC frame / shear core'],
    ['Core', `${f.core.w.toFixed(1)} × ${f.core.d.toFixed(1)} m`],
    ['Slabs', `${p.floors} × ${Math.round(f.floorH * 100) / 100} m`],
    ['GFA', `${gfa.toLocaleString()} m²`],
    ['Floors built', state.mode === 'build' ? `${built} / ${p.floors}` : `${p.floors} / ${p.floors}`],
    ['Rebar', 'column cages + slab mesh'],
    ['Services', 'water · drain · gas · sprinkler'],
  ];
  $('#insp-grid').innerHTML = rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('');
  const status =
    state.mode === 'ruined'
      ? `Ruin · ${Math.round(inst.ruin * 100)}% devastated · ${Math.round(
          clamp(inst.uniforms.uShearY.value / Math.max(1, p.topY), 0, 1) * 100,
        )}% standing`
      : state.mode === 'build'
        ? buildingProgressLabel(inst.progress)
        : 'Complete';
  $('#insp-state').textContent = status;
}

// ---------------------------------------------------------------- selection
function select(inst: BuildingInstance | null) {
  state.selected = inst;
  if (inst) {
    const p = inst.plan;
    const target = new THREE.Vector3(inst.spec.x, Math.min(p.topY * 0.5, 55), inst.spec.z);
    const dist = Math.max(60, p.topY * 1.5 + p.volumes[0].w);
    view.focusOn(target, dist, Math.max(28, p.topY * 0.35));
    state.cut = 0.62;
    ($('#cut') as HTMLInputElement).value = String(state.cut);
    applyCut();
  } else {
    city.setCutaway(null, null);
    ($('#cut') as HTMLInputElement).value = '0';
    $('#cut-val').textContent = 'off';
  }
  syncInspector();
}

function applyCut() {
  const inst = state.selected;
  if (!inst) return;
  if (state.cut <= 0.001) {
    city.setCutaway(null, null);
    $('#cut-val').textContent = 'off';
    return;
  }
  city.setCutaway(inst, cutPlane);
  const halfW = inst.spec.volumes[0].w / 2 + 5;
  cutPlane.constant = inst.spec.x - halfW + halfW * 2 * state.cut;
  $('#cut-val').textContent = `${Math.round(state.cut * 100)}%`;
}

const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();
let downAt = { x: 0, y: 0, t: 0 };

viewport.addEventListener('pointerdown', (e) => {
  downAt = { x: e.clientX, y: e.clientY, t: performance.now() };
});

viewport.addEventListener('pointerup', (e) => {
  const moved = Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y);
  if (moved > 6 || performance.now() - downAt.t > 700) return;
  const rect = viewport.getBoundingClientRect();
  ndc.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
  raycaster.setFromCamera(ndc, view.camera);
  const hit = city.pick(raycaster.ray.origin, raycaster.ray.direction);
  select(hit);
});

// ---------------------------------------------------------------- UI wiring
document.querySelectorAll('#modes button').forEach((btn) => {
  btn.addEventListener('click', () => setMode((btn as HTMLElement).dataset.mode as Mode));
});

$('#play').addEventListener('click', () => {
  if (state.mode !== 'build') setMode('build');
  state.playing = !state.playing;
  if (state.playing && state.progress >= 0.999) state.progress = 0;
  syncTimelineUI();
});

document.querySelectorAll('#speeds button').forEach((btn) => {
  btn.addEventListener('click', () => {
    state.speed = Number((btn as HTMLElement).dataset.speed);
    document.querySelectorAll('#speeds button').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
  });
});

const progressInput = $('#progress') as HTMLInputElement;
progressInput.addEventListener('input', () => {
  state.progress = Number(progressInput.value);
  state.playing = false;
  if (state.mode !== 'build') setMode('build');
  applyProgress();
});

const ruinInput = $('#ruin') as HTMLInputElement;
ruinInput.addEventListener('input', () => {
  state.ruin = Number(ruinInput.value);
  $('#ruin-val').textContent = `${Math.round(state.ruin * 100)}%`;
  if (state.mode !== 'ruined') setMode('ruined');
  city.setRuin(state.ruin);
  view.setRuinedMood(state.ruin);
  city.setAsh(state.ruin * 0.9);
  syncInspector();
});

const timeInput = $('#time') as HTMLInputElement;
timeInput.addEventListener('input', () => {
  state.hour = Number(timeInput.value);
  const h = Math.floor(state.hour);
  const m = Math.round((state.hour - h) * 60);
  $('#time-val').textContent = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  view.setTime(state.hour);
  city.setNight(view.night);
  if (state.mode === 'ruined') view.setRuinedMood(state.ruin);
});

document.querySelectorAll('#layers input').forEach((input) => {
  input.addEventListener('change', () => {
    const key = (input as HTMLInputElement).dataset.layer as keyof typeof state.layers;
    state.layers[key] = (input as HTMLInputElement).checked;
    applyLayers();
  });
});

const cutInput = $('#cut') as HTMLInputElement;
cutInput.addEventListener('input', () => {
  state.cut = Number(cutInput.value);
  applyCut();
});

$('#insp-close').addEventListener('click', () => select(null));

$('#regen').addEventListener('click', () => {
  const loading = $('#loading');
  loading.classList.remove('done');
  loading.style.display = 'grid';
  setTimeout(() => {
    select(null);
    city.dispose();
    view.scene.remove(city.group);
    seed = Math.floor(Math.random() * 1e9);
    city = new City(seed);
    view.scene.add(city.group);
    city.setProgress(state.progress);
    if (state.mode === 'ruined') city.setRuin(state.ruin);
    city.setNight(view.night);
    applyLayers();
    $('#count').textContent = String(city.buildings.length);
    loading.classList.add('done');
    setTimeout(() => (loading.style.display = 'none'), 600);
  }, 60);
});

$('#export').addEventListener('click', () => {
  const data = {
    generator: 'FRONTIER procedural city',
    seed: city.plan.seed,
    units: 'metres',
    grid: { pitch: city.plan.pitch, block: city.plan.blockSize, road: city.plan.roadW },
    totalDays: city.plan.totalDays,
    constructionPhases: PHASE,
    buildings: city.buildings.map((b) => ({
      id: b.spec.id,
      name: b.spec.name,
      program: b.spec.program,
      position: { x: b.spec.x, z: b.spec.z, rot: b.spec.rot },
      storeys: b.plan.floors,
      floorToFloor: b.spec.floorH,
      lobbyHeight: b.spec.lobbyH,
      height: b.plan.topY,
      gfa: Math.round(b.plan.floorArea),
      volumes: b.spec.volumes.map((v) => ({ storeys: v.floors, width: v.w, depth: v.d, facade: v.facade.style })),
      core: b.spec.core,
      roof: b.spec.roof,
      schedule: b.spec.schedule,
      ruinBias: b.spec.ruinBias,
      systems: {
        structure: ['bored piles', 'pile caps', 'raft', 'RC columns', 'flat slabs', 'perimeter beams', 'shear-wall core'],
        reinforcement: ['column cages', 'slab mesh', 'beam bars', 'wall starters', 'slab-edge starters'],
        mep: ['potable water riser', 'drainage stack', 'gas riser', 'sprinkler main', 'power conduits', 'data', 'HVAC shaft', 'FCU + diffusers'],
        vertical: ['passenger lifts', 'fire stair', 'lift machine room'],
      },
    })),
  };
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `frontier-city-${city.plan.seed}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
});

$('#panel-toggle').addEventListener('click', () => document.body.classList.toggle('panel-open'));

window.addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement) return;
  if (e.code === 'Space') {
    e.preventDefault();
    ($('#play') as HTMLElement).click();
  }
  const modes: Mode[] = ['build', 'complete', 'ruined', 'xray'];
  const n = Number(e.key);
  if (n >= 1 && n <= 4) setMode(modes[n - 1]);
  if (e.key === 'r') $('#regen').click();
});

// ---------------------------------------------------------------- loop
let fpsAcc = 0;
let fpsFrames = 0;
let statTimer = 0;
const fpsEl = $('#fps');
const trisEl = $('#tris');
const callsEl = $('#calls');

function frame() {
  const dt = view.render();

  if (state.mode === 'build' && state.playing) {
    state.progress = clamp(state.progress + dt * 0.028 * state.speed, 0, 1);
    applyProgress();
    if (state.progress >= 1) {
      state.playing = false;
      syncTimelineUI();
    }
  }

  city.updateCranes(performance.now() / 1000);

  fpsAcc += dt;
  fpsFrames++;
  statTimer += dt;
  if (statTimer > 0.4) {
    const fps = fpsFrames / fpsAcc;
    fpsEl.textContent = String(Math.round(fps));
    trisEl.textContent = `${(view.renderer.info.render.triangles / 1000).toFixed(0)}k`;
    callsEl.textContent = String(view.renderer.info.render.calls);
    fpsAcc = 0;
    fpsFrames = 0;
    statTimer = 0;
    if (state.selected) syncInspector();
  }

  requestAnimationFrame(frame);
}

// ---------------------------------------------------------------- boot
$('#ruin-val').textContent = `${Math.round(state.ruin * 100)}%`;
$('#count').textContent = String(city.buildings.length);
city.setNight(view.night);
applyLayers();
setMode('build');
state.progress = 0.3;
applyProgress();
syncTimelineUI();
requestAnimationFrame(() => {
  $('#loading').classList.add('done');
  setTimeout(() => {
    ($('#loading') as HTMLElement).style.display = 'none';
  }, 700);
  requestAnimationFrame(frame);
});
