import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { buildWorld, disposeWorld } from './build/world.js';
import { Atmosphere, addInteriorLights } from './build/lighting.js';
import { setGlassClarity } from './build/materials.js';
import { createHUD } from './ui/hud.js';
import { bookInfo, randomSeed, normalizeSeed } from './core/spec.js';

/* ------------------------------------------------------------------ */
/*  Renderer                                                          */
/* ------------------------------------------------------------------ */

const stage = document.getElementById('app');

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
} catch (err) {
  console.error(err);
  document.getElementById('loader')?.classList.add('visible');
  const text = document.getElementById('loader-text');
  if (text) text.textContent = 'This browser could not start WebGL';
  throw err;
}
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.9));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false;
renderer.localClippingEnabled = true;
renderer.domElement.setAttribute('aria-label', 'Interactive 3D library');
stage.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(46, window.innerWidth / window.innerHeight, 0.1, 1200);
camera.position.set(34, 18, 44);

const pmrem = new THREE.PMREMGenerator(renderer);
const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
scene.environment = envRT.texture;

/* ------------------------------------------------------------------ */
/*  Controls                                                          */
/* ------------------------------------------------------------------ */

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.07;
controls.rotateSpeed = 0.62;
controls.zoomSpeed = 0.9;
controls.panSpeed = 0.5;
controls.screenSpacePanning = false;
controls.autoRotateSpeed = 0.42;
controls.maxPolarAngle = Math.PI * 0.492;

/* ------------------------------------------------------------------ */
/*  State                                                             */
/* ------------------------------------------------------------------ */

const state = {
  built: null,
  atmosphere: null,
  lights: [],
  mode: 'exterior',
  time: 0,
  rotate: false,
};

let tween = null;
let introPlayed = false;
let sectionOn = false;

// In the cutaway view the building is sliced through the middle, like a
// physical architectural model.
const sectionPlane = new THREE.Plane(new THREE.Vector3(0, 0, -1), 0);

function setSection(on) {
  if (!state.built) return;
  if (sectionOn === on) return;
  sectionOn = on;
  for (const mat of state.built.mats.clipTargets) {
    mat.clippingPlanes = on ? [sectionPlane] : null;
    mat.side = on ? THREE.DoubleSide : mat.userData.baseSide ?? THREE.FrontSide;
    mat.needsUpdate = true;
  }
}

const hud = createHUD({
  onGenerate: (seed) => regenerate(seed),
  onRandom: () => regenerate(randomSeed()),
  onView: (mode) => setMode(mode),
  onTime: (t) => setTime(t),
  onRotate: (on) => {
    state.rotate = on;
    controls.autoRotate = on && state.mode === 'exterior';
  },
});

/* ------------------------------------------------------------------ */
/*  Build / teardown                                                  */
/* ------------------------------------------------------------------ */

function teardown() {
  if (state.atmosphere) {
    state.atmosphere.dispose();
    state.atmosphere = null;
  }
  for (const light of state.lights) scene.remove(light);
  state.lights = [];
  if (state.built) {
    disposeWorld(state.built);
    state.built = null;
  }
  hovered = -1;
  hoverSaved.clear();
  hud.hideTooltip();
}

function regenerate(seedInput) {
  const seed = normalizeSeed(seedInput);
  hud.setLoading(true, 'Growing library');
  const started = performance.now();
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      let ok = true;
      try {
        load(seed);
      } catch (err) {
        ok = false;
        console.error(err);
        hud.setLoading(true, 'That seed refused to grow');
      }
      const elapsed = performance.now() - started;
      window.setTimeout(() => hud.setLoading(false), ok ? Math.max(0, 420 - elapsed) : 1400);
    });
  });
}

function load(seed) {
  teardown();
  sectionOn = false;
  const built = buildWorld(seed);
  scene.add(built.world);

  const atmosphere = new Atmosphere(scene, built.spec, renderer);
  const lights = addInteriorLights(scene, built.arch.lights, built.mats, atmosphere);

  state.built = built;
  state.atmosphere = atmosphere;
  state.lights = lights;

  hud.update(built);
  setTime(state.time, true);
  applyMode(state.mode, { instant: true });

  if (!introPlayed) {
    // A slow drift in from a wider frame on first load.
    const frame = frameFor(state.mode);
    const wide = frame.target.clone().add(frame.pos.clone().sub(frame.target).multiplyScalar(1.28));
    wide.y += built.spec.totalHeight * 0.14;
    camera.position.copy(wide);
    camera.lookAt(frame.target);
    tween = {
      t: 0,
      duration: 2.6,
      fromPos: wide,
      toPos: frame.pos,
      fromTarget: frame.target.clone(),
      toTarget: frame.target,
    };
    controls.enabled = false;
    introPlayed = true;
  }

  const hash = `#${encodeURIComponent(built.spec.seed)}`;
  if (window.location.hash !== hash) history.replaceState(null, '', hash);
}

/* ------------------------------------------------------------------ */
/*  Time of day                                                       */
/* ------------------------------------------------------------------ */

function setTime(t, instant = false) {
  state.time = t;
  if (!state.built || !state.atmosphere) return;
  state.atmosphere.apply(t);
  const lamps = state.atmosphere.lamps ?? 0.3;
  state.built.mats.emissive.emissiveIntensity = 0.55 + lamps * 1.15;
  hud.setTime(t);
  if (!instant) renderer.shadowMap.needsUpdate = true;
}

/* ------------------------------------------------------------------ */
/*  Camera modes                                                      */
/* ------------------------------------------------------------------ */

function frameFor(mode) {
  const { spec, arch } = state.built;
  const H = spec.totalHeight;

  if (mode === 'interior') {
    if (spec.archetype === 'rotunda') {
      // Stand in the stacks and look along the curve of the shelves.
      const a = Math.PI / 2 + spec.entranceAngle + 1.05;
      // Stand in the aisle between the reading tables and the stacks.
      const rad = spec.radius * 0.75;
      const b = a + 0.85;
      return {
        target: new THREE.Vector3(Math.cos(b) * rad, spec.groundBase + 1.4, Math.sin(b) * rad),
        pos: new THREE.Vector3(Math.cos(a) * rad, spec.groundBase + 1.7, Math.sin(a) * rad),
      };
    }
    // Just inside the doors — the one place on the floor guaranteed clear —
    // looking diagonally across the reading room.
    const r = arch.rects[0];
    const ex = arch.entrance?.x ?? (r.x0 + r.x1) / 2;
    const ez = arch.entrance?.z ?? r.z1;
    return {
      target: new THREE.Vector3(ex - (r.x1 - r.x0) * 0.34, spec.groundBase + 1.45, r.z0 + (r.z1 - r.z0) * 0.16),
      pos: new THREE.Vector3(ex, spec.groundBase + 1.72, ez - 2.5),
    };
  }

  const target = new THREE.Vector3(0, H * 0.44, 0);
  const cutaway = mode === 'cutaway';
  const dist = spec.maxDim * (cutaway ? 1.4 : 1.62) + 7;
  const az = cutaway ? 0.14 : 0.52;
  const el = cutaway ? 0.33 : 0.29;
  const pos = new THREE.Vector3(
    Math.sin(az) * Math.cos(el) * dist,
    Math.sin(el) * dist,
    Math.cos(az) * Math.cos(el) * dist,
  ).add(target);
  return { target, pos };
}

function applyMode(mode, { instant = false } = {}) {
  if (!state.built) return;
  state.mode = mode;
  hud.setMode(mode);

  const { builder, mats, spec } = state.built;
  builder.gEnvFront.visible = mode !== 'cutaway';
  builder.gRoof.visible = mode !== 'cutaway';
  setSection(mode === 'cutaway');
  setGlassClarity(mats, mode === 'interior' ? 0.5 : 1);

  const frame = frameFor(mode);
  controls.minDistance = mode === 'interior' ? 0.5 : 6;
  controls.maxDistance = mode === 'interior' ? 12 : spec.maxDim * 3.2;
  controls.maxPolarAngle = mode === 'interior' ? Math.PI * 0.72 : Math.PI * 0.492;
  controls.autoRotate = state.rotate && mode === 'exterior';

  if (instant) {
    camera.position.copy(frame.pos);
    controls.target.copy(frame.target);
    camera.lookAt(controls.target);
    controls.update();
    tween = null;
  } else {
    tween = {
      t: 0,
      duration: mode === 'interior' ? 1.5 : 1.15,
      fromPos: camera.position.clone(),
      toPos: frame.pos,
      fromTarget: controls.target.clone(),
      toTarget: frame.target,
    };
    controls.enabled = false;
  }
  renderer.shadowMap.needsUpdate = true;
}

function setMode(mode) {
  if (mode === state.mode) return;
  applyMode(mode);
}

/* ------------------------------------------------------------------ */
/*  Book hover                                                        */
/* ------------------------------------------------------------------ */

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const hoverSaved = new Map();
let hovered = -1;
let lastHover = 0;
let mouse = { x: 0, y: 0 };

function setBookHighlight(id) {
  const mesh = state.built?.booksMesh;
  if (!mesh || !mesh.instanceColor) return;
  if (hovered === id) return;
  if (hovered >= 0 && hoverSaved.has(hovered)) {
    const [r, g, b] = hoverSaved.get(hovered);
    mesh.instanceColor.setXYZ(hovered, r, g, b);
    hoverSaved.delete(hovered);
  }
  hovered = -1;
  if (id >= 0 && id < mesh.count) {
    const arr = mesh.instanceColor.array;
    hoverSaved.set(id, [arr[id * 3], arr[id * 3 + 1], arr[id * 3 + 2]]);
    mesh.instanceColor.setXYZ(id, 1.85, 1.6, 1.15);
    hovered = id;
  }
  mesh.instanceColor.needsUpdate = true;
}

function doHover() {
  if (!state.built?.booksMesh || tween) return;
  pointer.set((mouse.x / window.innerWidth) * 2 - 1, -(mouse.y / window.innerHeight) * 2 + 1);
  raycaster.setFromCamera(pointer, camera);
  const hits = raycaster.intersectObject(state.built.booksMesh, false);
  if (!hits.length) {
    hud.hideTooltip();
    setBookHighlight(-1);
    return;
  }
  const id = hits[0].instanceId;
  const info = bookInfo(state.built.spec.seed, id);
  hud.showTooltip(
    {
      title: escapeHtml(info.title),
      meta: `${escapeHtml(info.author)} · ${info.year} · ${info.call}`,
    },
    mouse.x,
    mouse.y,
  );
  setBookHighlight(id);
}

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

renderer.domElement.addEventListener('pointermove', (e) => {
  mouse = { x: e.clientX, y: e.clientY };
  const now = performance.now();
  if (now - lastHover < 110) return;
  lastHover = now;
  doHover();
});

renderer.domElement.addEventListener('pointerleave', () => {
  hud.hideTooltip();
  setBookHighlight(-1);
});

controls.addEventListener('start', () => {
  hud.hideTooltip();
});

/* ------------------------------------------------------------------ */
/*  Loop                                                              */
/* ------------------------------------------------------------------ */

const clock = new THREE.Clock();
let firstRender = true;

function easeInOut(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function tick() {
  requestAnimationFrame(tick);
  const dt = Math.min(0.05, clock.getDelta());

  if (tween) {
    tween.t += dt / tween.duration;
    const k = easeInOut(Math.min(1, tween.t));
    camera.position.lerpVectors(tween.fromPos, tween.toPos, k);
    controls.target.lerpVectors(tween.fromTarget, tween.toTarget, k);
    camera.lookAt(controls.target);
    if (tween.t >= 1) {
      camera.position.copy(tween.toPos);
      controls.target.copy(tween.toTarget);
      controls.enabled = true;
      tween = null;
    }
  } else {
    controls.update();
  }

  if (firstRender) {
    renderer.shadowMap.needsUpdate = true;
    firstRender = false;
  }

  renderer.render(scene, camera);
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.9));
  renderer.setSize(window.innerWidth, window.innerHeight);
});

window.addEventListener('hashchange', () => {
  const seed = decodeURIComponent(window.location.hash.replace('#', ''));
  if (seed && seed !== state.built?.spec.seed) regenerate(seed);
});

/* ------------------------------------------------------------------ */
/*  Boot                                                              */
/* ------------------------------------------------------------------ */

const initialSeed = decodeURIComponent(window.location.hash.replace('#', '')) || randomSeed();
scene.environmentIntensity = 0.9;

hud.setLoading(true, 'Growing library');
requestAnimationFrame(() => {
  try {
    load(initialSeed);
  } catch (err) {
    console.error(err);
    hud.setLoading(true, 'This browser could not start WebGL');
    return;
  }
  window.setTimeout(() => hud.setLoading(false), 260);
});
tick();
