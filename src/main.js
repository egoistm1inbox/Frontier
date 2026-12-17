// FRONTIER city generator — renderer, scene, simulation loop.

import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { createMaterials, tintForDamage } from './materials.js';
import { createWorld } from './city.js';
import { stageToProgress } from './layout.js';
import { initUI } from './ui.js';
import { smoothstep } from './rng.js';

// --------------------------------------------------------------------- state
const state = {
  seed: 20261217,
  blocks: 5,
  stage: 8,
  damage: 0,
  forceRebar: false,
  playing: false,
  shadows: true,
  sys: { site: true, structure: true, rebar: true, facade: true, mep: true, interior: true, roof: true },
};

// ------------------------------------------------------------------ renderer
const container = document.getElementById('view');
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
container.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const DAY_SKY = new THREE.Color('#9fc3e2');
const DUSK_SKY = new THREE.Color('#b0663a');
const NIGHT_SKY = new THREE.Color('#2b2422');
const skyColor = DAY_SKY.clone();
scene.background = skyColor;
scene.fog = new THREE.Fog(skyColor.clone(), 120, 950);

const camera = new THREE.PerspectiveCamera(52, window.innerWidth / window.innerHeight, 0.5, 4000);
camera.position.set(180, 150, 240);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.maxPolarAngle = Math.PI * 0.495;
controls.minDistance = 6;
controls.maxDistance = 1400;
controls.target.set(0, 10, 0);

// environment reflections (glass + metal need this)
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

// --------------------------------------------------------------------- lights
const hemi = new THREE.HemisphereLight('#cfe2f5', '#706a5c', 0.65);
scene.add(hemi);

const sun = new THREE.DirectionalLight('#fff4e6', 2.1);
sun.position.set(220, 320, 130);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.06;
scene.add(sun);
scene.add(sun.target);

// ------------------------------------------------------------------- ash fall
const ASH_N = 1500;
const ashPos = new Float32Array(ASH_N * 3);
const ashVel = new Float32Array(ASH_N);
const ashGeo = new THREE.BufferGeometry();
ashGeo.setAttribute('position', new THREE.BufferAttribute(ashPos, 3));
const M = createMaterials();
const ash = new THREE.Points(ashGeo, M.ash);
ash.frustumCulled = false;
scene.add(ash);

function seedAsh(extent) {
  for (let i = 0; i < ASH_N; i++) {
    ashPos[i * 3] = (Math.random() - 0.5) * extent;
    ashPos[i * 3 + 1] = Math.random() * 120;
    ashPos[i * 3 + 2] = (Math.random() - 0.5) * extent;
    ashVel[i] = 1.5 + Math.random() * 3.5;
  }
  ashGeo.attributes.position.needsUpdate = true;
}
seedAsh(600);

// --------------------------------------------------------------------- world
let world = null;
let progress = new Float32Array(0);
let dirty = true;
let lastStats = { visible: 0, instances: 0 };

function rebuild() {
  if (world) {
    scene.remove(world.group);
    world.dispose();
  }
  world = createWorld(state, M);
  scene.add(world.group);

  const n = world.plan.buildings.length;
  progress = new Float32Array(n);
  for (let i = 0; i < n; i++) progress[i] = stageToProgress(state.stage, world.plan.buildings[i].offset);
  for (const b of world.plan.buildings) b.height = b.height || 10;
  for (const b of world.plan.buildings) {
    let prox = 0;
    for (const bl of world.plan.blasts) {
      const p = Math.max(0, Math.min(1, 1 - Math.hypot(b.x - bl.x, b.z - bl.z) / bl.R));
      if (p > prox) prox = p;
    }
    b._prox = prox;
  }

  // fit shadow camera + fog to city size
  const half = world.plan.total * 0.9;
  const sc = sun.shadow.camera;
  sc.left = -half; sc.right = half; sc.top = half; sc.bottom = -half;
  sc.near = 20; sc.far = 1200;
  sc.updateProjectionMatrix();
  sun.position.set(world.plan.total * 0.55, world.plan.total * 0.8, world.plan.total * 0.35);
  sun.target.position.set(0, 0, 0);
  scene.fog.near = world.plan.total * 0.35;
  scene.fog.far = world.plan.total * 3.2;
  seedAsh(world.plan.total * 1.4);

  dirty = true;
}

function computeProgress() {
  const bs = world.plan.buildings;
  for (let i = 0; i < bs.length; i++) progress[i] = stageToProgress(state.stage, bs[i].offset);
}

// ------------------------------------------------------------------ visuals
const _sunCol = new THREE.Color();
function updateAtmosphere() {
  const d = state.damage;
  // sky: day → fire glow → ash dark
  skyColor.copy(DAY_SKY).lerp(DUSK_SKY, smoothstep(0, 0.55, d));
  if (d > 0.55) skyColor.lerp(NIGHT_SKY, smoothstep(0.55, 1, d));
  scene.fog.color.copy(skyColor);
  scene.fog.far = world ? world.plan.total * (3.2 - 1.7 * d) : 950;

  sun.intensity = 2.1 - 1.35 * d;
  _sunCol.set('#fff4e6').lerp(new THREE.Color('#ff7a33'), smoothstep(0.1, 0.7, d));
  sun.color.copy(_sunCol);
  hemi.intensity = 0.65 - 0.32 * d;

  tintForDamage(M, d);
}

function applyXray() {
  const on = state.forceRebar;
  M.concrete.transparent = on;
  M.concrete.opacity = on ? 0.34 : 1;
  M.concrete.depthWrite = !on;
  M.concrete.needsUpdate = true;
}

function applyState() {
  computeProgress();
  const res = world.update({ ...state, progress });
  lastStats = res;
  updateAtmosphere();
  applyXray();
}

// ------------------------------------------------------------------- camera
let tween = null;
function flyTo(pos, tgt, dur = 1.4) {
  tween = {
    t: 0, dur,
    p0: camera.position.clone(), p1: new THREE.Vector3(...pos),
    t0: controls.target.clone(), t1: new THREE.Vector3(...tgt),
  };
}
function cameraPreset(kind) {
  const p = world.plan;
  if (kind === 'aerial') {
    flyTo([p.total * 0.5, p.total * 0.42, p.total * 0.62], [0, 8, 0]);
  } else if (kind === 'street') {
    const g = Math.floor(p.blocks / 2);
    const rc = p.origin + g * p.cell + p.ROAD / 2;
    flyTo([rc, 2.6, p.total * 0.34], [0, 24, 0]);
  } else if (kind === 'blast' && p.blasts.length) {
    const b = p.blasts[0];
    flyTo([b.x + b.R * 1.15, b.R * 0.5, b.z + b.R * 1.15], [b.x, b.R * 0.22, b.z]);
  }
}

// -------------------------------------------------------------------- tooltip
const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();
const tooltip = document.getElementById('tooltip');
let lastTip = 0;
const STYLE_NAMES = ['Curtain wall', 'Fin facade', 'Band facade'];

function onPointerMove(e) {
  const now = performance.now();
  if (now - lastTip < 90) return;
  lastTip = now;
  if (e.target && e.target.closest && e.target.closest('#panel')) {
    tooltip.style.display = 'none';
    return;
  }
  ndc.set((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  let hit = null;
  if (world) {
    const box = new THREE.Box3();
    for (const b of world.plan.buildings) {
      const h = (b.height || 10) + 8;
      box.min.set(b.x - b.w / 2, -2, b.z - b.d / 2);
      box.max.set(b.x + b.w / 2, h, b.z + b.d / 2);
      if (raycaster.ray.intersectBox(box, new THREE.Vector3())) { hit = b; break; }
    }
  }
  if (!hit) { tooltip.style.display = 'none'; return; }
  const prog = stageToProgress(state.stage, hit.offset);
  const prox = hit._prox ?? 0;
  const localDmg = Math.round(state.damage * (0.75 + 0.25 * prox) * 100);
  const status = prog >= 0.999 ? 'complete' : prog < 0.02 ? 'not started' : `under construction ${Math.round(prog * 100)}%`;
  tooltip.innerHTML =
    `<b>Building ${hit.id + 1}</b> · ${hit.floors} floors · ${STYLE_NAMES[hit.style]}<br>` +
    `status: ${status}<br>local damage: ${localDmg}%`;
  tooltip.style.display = 'block';
  tooltip.style.left = `${Math.min(e.clientX + 16, window.innerWidth - 250)}px`;
  tooltip.style.top = `${Math.min(e.clientY + 16, window.innerHeight - 80)}px`;
}
window.addEventListener('pointermove', onPointerMove);
window.addEventListener('pointerleave', () => { tooltip.style.display = 'none'; });

// ------------------------------------------------------------------------ ui
const ui = initUI(state, {
  dirty: () => { dirty = true; },
  rebuild,
  playToggle: () => {
    if (!state.playing && state.stage >= 7.999) state.stage = 0;
    state.playing = !state.playing;
    ui.syncPlay(); ui.syncStage(); dirty = true;
  },
  camera: cameraPreset,
  shadows: () => {
    renderer.shadowMap.enabled = state.shadows;
    sun.castShadow = state.shadows;
    scene.traverse((o) => {
      if (o.material) {
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) m.needsUpdate = true;
      }
    });
  },
});

// --------------------------------------------------------------------- loop
let last = performance.now();
let fpsAcc = 0, fpsN = 0, fpsShown = 60;

function tick(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;

  if (state.playing) {
    state.stage = Math.min(8, state.stage + dt * 0.55);
    if (state.stage >= 8) { state.playing = false; ui.syncPlay(); }
    ui.syncStage();
    dirty = true;
  }

  if (dirty && world) {
    applyState();
    dirty = false;
  }

  // camera tween
  if (tween) {
    tween.t += dt;
    const k = Math.min(1, tween.t / tween.dur);
    const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
    camera.position.lerpVectors(tween.p0, tween.p1, e);
    controls.target.lerpVectors(tween.t0, tween.t1, e);
    if (k >= 1) tween = null;
  }

  // ash drift
  if (M.ash.opacity > 0.01) {
    for (let i = 0; i < ASH_N; i++) {
      ashPos[i * 3 + 1] -= ashVel[i] * dt;
      ashPos[i * 3] += dt * 1.6;
      if (ashPos[i * 3 + 1] < 0) ashPos[i * 3 + 1] = 120;
      if (ashPos[i * 3] > 400) ashPos[i * 3] -= 800;
    }
    ashGeo.attributes.position.needsUpdate = true;
  }

  controls.update();
  renderer.render(scene, camera);

  // stats ~2×/s
  fpsAcc += dt; fpsN++;
  if (fpsAcc > 0.5) {
    fpsShown = Math.round(fpsN / fpsAcc);
    fpsAcc = 0; fpsN = 0;
    if (world) {
      const st = world.stats();
      ui.setStats(
        `${world.plan.buildings.length} buildings · ${world.plan.trees.length} trees<br>` +
        `${lastStats.visible.toLocaleString()} / ${st.instances.toLocaleString()} instances visible · ` +
        `${(st.verts / 1e6).toFixed(1)}M verts · ${st.pools} pools<br>` +
        `${fpsShown} fps · seed ${state.seed}`,
      );
    }
  }

  requestAnimationFrame(tick);
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

rebuild();
applyState();
requestAnimationFrame(tick);
