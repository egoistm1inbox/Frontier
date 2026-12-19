// SEED · LIBRARY — procedural modern library viewer.
// One seed => one unique building: massing, façade, interior layout, books.

import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { createDesign } from './design.js';
import { buildLibrary, disposeLibrary } from './builder.js';
import { randomSeedString } from './rng.js';

/* ------------------------------------------------------------------ */
/* Renderer / scene                                                    */
/* ------------------------------------------------------------------ */

const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xdfe9f4, 260, 1100);

const camera = new THREE.PerspectiveCamera(
  52, window.innerWidth / window.innerHeight, 0.1, 4000
);
camera.position.set(34, 24, 56);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.autoRotateSpeed = 0.4;
controls.minDistance = 5;
controls.maxDistance = 300;

/* ------------------------------------------------------------------ */
/* Sky + lights                                                        */
/* ------------------------------------------------------------------ */

const skyUniforms = {
  topColor: { value: new THREE.Color(0x74a9e0) },
  bottomColor: { value: new THREE.Color(0xe3eef8) },
  sunDir: { value: new THREE.Vector3(0.5, 0.7, 0.35) },
  sunColor: { value: new THREE.Color(0xfff6e0) },
  glow: { value: 0.55 },
};

const sky = new THREE.Mesh(
  new THREE.SphereGeometry(1600, 32, 16),
  new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: skyUniforms,
    vertexShader: /* glsl */ `
      varying vec3 vP;
      void main() {
        vP = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 topColor;
      uniform vec3 bottomColor;
      uniform vec3 sunDir;
      uniform vec3 sunColor;
      uniform float glow;
      varying vec3 vP;
      void main() {
        vec3 d = normalize(vP);
        float t = smoothstep(-0.03, 0.5, d.y);
        vec3 col = mix(bottomColor, topColor, t);
        float s = max(dot(d, normalize(sunDir)), 0.0);
        col += sunColor * pow(s, 60.0) * glow;
        col += sunColor * pow(s, 4.0) * glow * 0.14;
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  })
);
sky.frustumCulled = false;
scene.add(sky);

const hemi = new THREE.HemisphereLight(0xbfd8f2, 0x8f8a7a, 0.7);
scene.add(hemi);

const amb = new THREE.AmbientLight(0xdfe8f2, 0.35);
scene.add(amb);

const sun = new THREE.DirectionalLight(0xfff2dd, 3.2);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -95;
sun.shadow.camera.right = 95;
sun.shadow.camera.top = 95;
sun.shadow.camera.bottom = -95;
sun.shadow.camera.near = 1;
sun.shadow.camera.far = 420;
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.03;
scene.add(sun);
scene.add(sun.target);

/* ------------------------------------------------------------------ */
/* Time of day                                                         */
/* ------------------------------------------------------------------ */

const TIMES = {
  day: {
    sunPos: [80, 105, 60], sunColor: 0xfff3e0, sunI: 3.2,
    hemiSky: 0xbfd8f2, hemiGround: 0x8f8a7a, hemiI: 0.7,
    ambColor: 0xdfe8f2, ambI: 0.35,
    skyTop: null, skyBottom: 0xe6f0fa, glow: 0.5, sunGlow: 0xfff6e0,
    fog: 0xdfe9f4, fogNear: 260, fogFar: 1100,
    exposure: 1.05, fixture: 0.3, point: 8, glassE: 0.0, lamp: 0.2, screen: 0.35,
  },
  dusk: {
    sunPos: [-95, 20, 45], sunColor: 0xff9a55, sunI: 1.7,
    hemiSky: 0x6f7fbf, hemiGround: 0x5a4f45, hemiI: 0.45,
    ambColor: 0x9a8fc0, ambI: 0.28,
    skyTop: 0x35406e, skyBottom: 0xf0a06a, glow: 1.15, sunGlow: 0xffb070,
    fog: 0xc89a86, fogNear: 200, fogFar: 950,
    exposure: 1.1, fixture: 1.1, point: 34, glassE: 0.35, lamp: 1.2, screen: 0.55,
  },
  night: {
    sunPos: [-70, 90, -55], sunColor: 0x9db4e8, sunI: 0.35,
    hemiSky: 0x2a3560, hemiGround: 0x14161f, hemiI: 0.25,
    ambColor: 0x303a58, ambI: 0.22,
    skyTop: 0x05070f, skyBottom: 0x182042, glow: 0.3, sunGlow: 0xbfd0ff,
    fog: 0x0e1220, fogNear: 160, fogFar: 800,
    exposure: 1.25, fixture: 1.7, point: 52, glassE: 0.6, lamp: 1.8, screen: 0.75,
  },
};

let currentTime = 'day';
let pointLights = [];

function applyTime(name) {
  currentTime = name;
  const t = TIMES[name];

  sun.position.set(...t.sunPos);
  sun.color.setHex(t.sunColor);
  sun.intensity = t.sunI;
  hemi.color.setHex(t.hemiSky);
  hemi.groundColor.setHex(t.hemiGround);
  hemi.intensity = t.hemiI;
  amb.color.setHex(t.ambColor);
  amb.intensity = t.ambI;

  skyUniforms.sunDir.value.copy(sun.position).normalize();
  skyUniforms.sunColor.value.setHex(t.sunGlow);
  skyUniforms.glow.value = t.glow;
  if (t.skyTop !== null) skyUniforms.topColor.value.setHex(t.skyTop);
  else if (lib && lib.meta.design) skyUniforms.topColor.value.set(lib.meta.design.palette.sky);
  else skyUniforms.topColor.value.setHex(0x74a9e0);
  skyUniforms.bottomColor.value.setHex(t.skyBottom);

  scene.fog.color.setHex(t.fog);
  scene.fog.near = t.fogNear;
  scene.fog.far = t.fogFar;
  renderer.toneMappingExposure = t.exposure;

  if (lib) {
    const M = lib.materials;
    if (M.fixture) M.fixture.mat.emissiveIntensity = t.fixture;
    if (M.lamp) M.lamp.mat.emissiveIntensity = t.lamp;
    if (M.screen) M.screen.mat.emissiveIntensity = t.screen;
    if (M.glass) M.glass.mat.emissiveIntensity = t.glassE;
    if (M.glassRail) M.glassRail.mat.emissiveIntensity = t.glassE * 0.7;
  }

  for (const pl of pointLights) pl.intensity = pl.userData.base * t.point;
}

/* ------------------------------------------------------------------ */
/* Views                                                               */
/* ------------------------------------------------------------------ */

let currentView = 'exterior';
let anim = null;

const HINTS = {
  exterior: 'Orbit the grounds · scroll to zoom · the plaza, stacks and skyline are all seeded',
  interior: 'Drag to look around the reading hall · scroll to move closer',
  cutaway: 'Dollhouse cutaway — roof & entrance wall removed',
};

function viewTarget(view) {
  const m = lib.meta;
  const main = m.main;
  const pw = m.platform.w, pd = m.platform.d;
  const hallH = m.hallH;

  if (view === 'exterior') {
    const r = Math.max(pw, pd);
    return {
      pos: new THREE.Vector3(r * 0.52, r * 0.4, m.platform.z + r * 0.85),
      tgt: new THREE.Vector3(main.x, hallH * 0.42, main.z),
      limits: { minD: 18, maxD: 320, minP: 0.12, maxP: 1.46, minA: -Infinity, maxA: Infinity },
      auto: true,
    };
  }
  if (view === 'interior') {
    const id = main.d - 0.6;
    const iw = main.w - 0.6;
    const z1 = main.z + id / 2;
    // keep the orbit radius inside the hall so the camera never clips a wall
    const maxD = Math.max(2.2, Math.min(6.5, id / 2 - 0.7, iw / 2 - 0.7));
    return {
      pos: new THREE.Vector3(main.x + 2.5, m.floorY + 1.7, z1 - 2.6),
      tgt: new THREE.Vector3(main.x, m.floorY + 1.6, main.z),
      limits: { minD: 1.5, maxD, minP: 1.12, maxP: 1.78, minA: -Infinity, maxA: Infinity },
      auto: false,
    };
  }
  // cutaway
  const r = Math.max(pw, pd);
  return {
    pos: new THREE.Vector3(r * 0.12, hallH + r * 0.42, m.platform.z + pd / 2 + r * 0.62),
    tgt: new THREE.Vector3(main.x, hallH * 0.4, main.z),
    limits: { minD: 16, maxD: 160, minP: 0.35, maxP: 1.3, minA: -1.0, maxA: 1.0 },
    auto: false,
  };
}

function applyVisibility(view) {
  if (!lib) return;
  for (const child of lib.group.children) {
    const tag = child.name.includes('#') ? child.name.split('#')[1] : 'shell';
    if (tag === 'roof' || tag === 'upper' || tag === 'cut') {
      child.visible = view !== 'cutaway';
    } else {
      child.visible = true;
    }
  }
}

function goToView(view, instant = false) {
  currentView = view;
  const v = viewTarget(view);

  controls.minDistance = v.limits.minD;
  controls.maxDistance = v.limits.maxD;
  controls.minPolarAngle = v.limits.minP;
  controls.maxPolarAngle = v.limits.maxP;
  controls.minAzimuthAngle = v.limits.minA;
  controls.maxAzimuthAngle = v.limits.maxA;
  controls.autoRotate = false;

  applyVisibility(view);
  document.getElementById('hint').textContent = HINTS[view];
  document.querySelectorAll('#viewSeg button').forEach((b) =>
    b.classList.toggle('on', b.dataset.view === view)
  );

  if (instant) {
    camera.position.copy(v.pos);
    controls.target.copy(v.tgt);
    controls.autoRotate = v.auto;
    controls.update();
    anim = null;
    return;
  }

  anim = {
    t: 0,
    dur: 1.15,
    fromPos: camera.position.clone(),
    toPos: v.pos,
    fromTgt: controls.target.clone(),
    toTgt: v.tgt,
    auto: v.auto,
  };
}

/* ------------------------------------------------------------------ */
/* Library lifecycle + UI                                              */
/* ------------------------------------------------------------------ */

let lib = null;
let currentSeed = '';

const el = {
  seed: document.getElementById('seed'),
  go: document.getElementById('go'),
  rand: document.getElementById('rand'),
  name: document.getElementById('designName'),
  dseed: document.getElementById('designSeed'),
  chips: document.getElementById('chips'),
  stats: document.getElementById('stats'),
  toast: document.getElementById('toast'),
};

function toast(msg) {
  el.toast.textContent = msg;
  el.toast.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.toast.classList.remove('show'), 1900);
}

function seedFromHash() {
  const h = location.hash || '';
  const m = h.match(/seed=([^&]+)/);
  return m ? decodeURIComponent(m[1]) : null;
}

function regenerate(seed, { keepView = true } = {}) {
  const t0 = performance.now();

  if (lib) {
    scene.remove(lib.group);
    disposeLibrary(lib);
    for (const pl of pointLights) scene.remove(pl);
    pointLights = [];
  }

  const design = createDesign(seed);
  lib = buildLibrary(design);
  scene.add(lib.group);

  // interior point lights
  for (const L of lib.meta.lights) {
    const pl = new THREE.PointLight(0xffe9c8, 8, 0, 2);
    pl.position.set(L.x, L.y, L.z);
    pl.userData.base = L.base;
    scene.add(pl);
    pointLights.push(pl);
  }

  currentSeed = seed;
  el.seed.value = seed;
  location.hash = 'seed=' + encodeURIComponent(seed);

  // UI copy
  el.name.textContent = design.name;
  el.dseed.textContent = `seed “${seed}” · ${design.form.name}`;
  el.chips.innerHTML = '';
  const chips = [
    [design.facade.name, 'warm'],
    [design.layout.name, ''],
    [design.palette.name, ''],
    [`${design.bookColors.length} book hues`, ''],
  ];
  for (const [txt, cls] of chips) {
    const c = document.createElement('span');
    c.className = 'chip ' + cls;
    c.textContent = txt;
    el.chips.appendChild(c);
  }

  const secs = ((performance.now() - t0) / 1000).toFixed(2);
  el.stats.textContent =
    `${lib.meta.bookCount.toLocaleString()} books · ` +
    `${lib.meta.stats.shelfRuns} shelf runs · ` +
    `${(lib.meta.stats.people || 0) + (lib.meta.outsidePeople || 0)} visitors · ` +
    `built in ${secs}s`;

  // sky top follows palette in day mode
  if (currentTime === 'day') skyUniforms.topColor.value.set(design.palette.sky);

  applyTime(currentTime);
  goToView(keepView ? currentView : 'exterior', true);
}

/* ---------------- UI events ---------------- */

el.go.addEventListener('click', () => {
  const s = el.seed.value.trim() || randomSeedString();
  regenerate(s);
  toast(`Built “${lib.meta.design.name}”`);
});

el.rand.addEventListener('click', () => {
  const s = randomSeedString();
  regenerate(s);
  toast(`Built “${lib.meta.design.name}”`);
});

el.seed.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') el.go.click();
});

document.querySelectorAll('#viewSeg button').forEach((b) =>
  b.addEventListener('click', () => goToView(b.dataset.view))
);

document.querySelectorAll('#timeSeg button').forEach((b) =>
  b.addEventListener('click', () => {
    document.querySelectorAll('#timeSeg button').forEach((x) =>
      x.classList.toggle('on', x === b)
    );
    applyTime(b.dataset.time);
  })
);

window.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT') return;
  if (e.key === '1') goToView('exterior');
  else if (e.key === '2') goToView('interior');
  else if (e.key === '3') goToView('cutaway');
  else if (e.key === 'r' || e.key === 'R') el.rand.click();
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

/* ------------------------------------------------------------------ */
/* Boot                                                                */
/* ------------------------------------------------------------------ */

regenerate(seedFromHash() || randomSeedString(), { keepView: false });

/* ------------------------------------------------------------------ */
/* Render loop                                                         */
/* ------------------------------------------------------------------ */

const clock = new THREE.Clock();

function tick() {
  requestAnimationFrame(tick);
  const dt = Math.min(clock.getDelta(), 0.05);

  if (anim) {
    anim.t += dt / anim.dur;
    const k = Math.min(anim.t, 1);
    const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2; // easeInOutCubic
    camera.position.lerpVectors(anim.fromPos, anim.toPos, e);
    controls.target.lerpVectors(anim.fromTgt, anim.toTgt, e);
    if (k >= 1) {
      controls.autoRotate = anim.auto;
      anim = null;
    }
  }

  controls.update();
  renderer.render(scene, camera);
}

tick();
