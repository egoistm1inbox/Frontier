import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { generateWorld, disposeWorld } from './world.js';
import { WORLD } from './terrain.js';

const $ = id => document.getElementById(id);
const canvas = $('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xd8c8a8);
scene.fog = new THREE.Fog(0xd8c8a8, 90, 320);

const camera = new THREE.PerspectiveCamera(68, 1, 0.1, 900);
camera.position.set(0, 30, 95);

const sun = new THREE.DirectionalLight(0xffe0b0, 2.6);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -110; sun.shadow.camera.right = 110;
sun.shadow.camera.top = 110; sun.shadow.camera.bottom = -110;
sun.shadow.camera.far = 400;
sun.shadow.bias = -0.0004;
scene.add(sun);
scene.add(new THREE.HemisphereLight(0xc8d8e8, 0x9a7a52, 0.85));
const amb = new THREE.AmbientLight(0xffe8c0, 0.25);
scene.add(amb);

const orbit = new OrbitControls(camera, canvas);
orbit.target.set(0, 4, 0);
orbit.maxPolarAngle = Math.PI / 2.05;
orbit.minDistance = 8; orbit.maxDistance = 260;
orbit.enableDamping = true;

// sky dome (gradient)
{
  const skyGeo = new THREE.SphereGeometry(700, 24, 12);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new THREE.Color(0x9ab8d8) }, mid: { value: new THREE.Color(0xe8d5b0) }, bot: { value: new THREE.Color(0xd8b88a) } },
    vertexShader: 'varying vec3 vP; void main(){ vP=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: 'varying vec3 vP; uniform vec3 top,mid,bot; void main(){ float h=normalize(vP).y; vec3 c=h>0.12? mix(mid,top,smoothstep(0.12,0.65,h)) : mix(bot,mid,smoothstep(-0.05,0.12,h)); gl_FragColor=vec4(c,1.0); }',
  });
  scene.add(new THREE.Mesh(skyGeo, skyMat));
}

// ---- state ----
let current = null;
let mode = 'orbit'; // orbit | walk | fly
let yaw = Math.PI, pitch = -0.05;
let playerPos = new THREE.Vector3(0, 2, 62);
let keys = {};
let pointerLocked = false;
let dragging = false, lastMX = 0, lastMY = 0;

function readOpts() {
  return {
    density: parseFloat($('density').value),
    scrap: parseFloat($('scrap').value),
    wrecks: parseFloat($('wrecks').value),
    heightScale: parseFloat($('heightScale').value),
    roughness: parseFloat($('roughness').value),
  };
}
function readSeed() {
  const v = $('seed').value.trim();
  const n = parseInt(v, 10);
  return isNaN(n) ? (v.split('').reduce((a, c) => a + c.charCodeAt(0), 0) || 1337) : n;
}

function rebuild(seed) {
  $('loading').classList.add('show');
  // let UI paint before heavy gen
  setTimeout(() => {
    if (current) { scene.remove(current.world); disposeWorld(current.world); }
    current = generateWorld(seed, readOpts());
    scene.add(current.world);
    playerPos.set(current.spawn.x, current.heightFn(current.spawn.x, current.spawn.z) + 1.7, current.spawn.z);
    yaw = current.spawn.yaw; pitch = -0.02;
    updateStats();
    drawMinimap();
    $('loading').classList.remove('show');
    $('seedLabel').textContent = 'Seed ' + seed;
  }, 30);
}

function updateStats() {
  const s = current.stats;
  $('stats').innerHTML =
    `<b>${s.buildings}</b> buildings · <b>${s.planes}</b> planes · <b>${s.jets}</b> jets · <b>${s.rockets}</b> rockets · <b>${s.ships}</b> ships · <b>${s.cars}</b> cars · <b>${s.scrap.toLocaleString()}</b> scrap pieces`;
  const parts = Object.entries(s.byType).map(([k, v]) => `${k} ${v}`).join(' · ');
  $('stats2').textContent = parts;
}

// ---- UI wiring ----
$('regen').addEventListener('click', () => rebuild(readSeed()));
$('random').addEventListener('click', () => {
  const s = Math.floor(Math.random() * 999999);
  $('seed').value = s;
  rebuild(s);
});
$('seed').addEventListener('keydown', e => { if (e.key === 'Enter') rebuild(readSeed()); });
for (const id of ['density', 'scrap', 'wrecks', 'heightScale', 'roughness']) {
  $(id).addEventListener('input', () => { $(id + 'Val').textContent = $(id).value + '×'; });
}
$('sun').addEventListener('input', () => {
  const a = parseFloat($('sun').value) * Math.PI / 180;
  sun.position.set(Math.cos(a) * 160, Math.sin(a) * 160 + 30, 60);
  $('sunVal').textContent = $('sun').value + '°';
});
$('sun').dispatchEvent(new Event('input'));

$('shot').addEventListener('click', () => {
  renderer.render(scene, camera);
  const a = document.createElement('a');
  a.href = canvas.toDataURL('image/png');
  a.download = `frontier-seed${readSeed()}.png`;
  a.click();
});

function setMode(m) {
  mode = m;
  orbit.enabled = (m === 'orbit');
  document.querySelectorAll('[data-mode]').forEach(b => b.classList.toggle('active', b.dataset.mode === m));
  $('crosshair').style.display = (m === 'walk' || m === 'fly') ? 'block' : 'none';
  $('hint').textContent = m === 'orbit' ? 'Drag to orbit · scroll to zoom · switch to Walk to explore on foot'
    : m === 'walk' ? 'Click scene to lock mouse · WASD move · Shift sprint · Esc release'
    : 'Click scene to lock mouse · WASD + Space/C up/down · Shift fast';
  if (m === 'orbit') { orbit.target.set(0, 4, 0); camera.position.set(0, 42, 105); }
  if (m !== 'orbit' && document.pointerLockElement !== canvas) canvas.requestPointerLock?.();
}
document.querySelectorAll('[data-mode]').forEach(b => b.addEventListener('click', () => setMode(b.dataset.mode)));

canvas.addEventListener('click', () => {
  if ((mode === 'walk' || mode === 'fly') && document.pointerLockElement !== canvas) canvas.requestPointerLock?.();
});
document.addEventListener('pointerlockchange', () => {
  pointerLocked = document.pointerLockElement === canvas;
});
document.addEventListener('mousemove', e => {
  if (pointerLocked) {
    yaw -= e.movementX * 0.0022;
    pitch -= e.movementY * 0.0022;
    pitch = Math.max(-1.45, Math.min(1.45, pitch));
  } else if (dragging) {
    yaw -= (e.clientX - lastMX) * 0.005;
    pitch -= (e.clientY - lastMY) * 0.005;
    pitch = Math.max(-1.45, Math.min(1.45, pitch));
    lastMX = e.clientX; lastMY = e.clientY;
  }
});
canvas.addEventListener('mousedown', e => { dragging = true; lastMX = e.clientX; lastMY = e.clientY; });
addEventListener('mouseup', () => dragging = false);
addEventListener('keydown', e => { keys[e.code] = true; });
addEventListener('keyup', e => { keys[e.code] = false; });

// ---- minimap ----
const mm = $('minimap').getContext('2d');
function drawMinimap() {
  if (!current) return;
  const S = 190, scale = S / (WORLD.size);
  const toX = x => S / 2 + x * scale, toY = z => S / 2 + z * scale;
  mm.fillStyle = '#b98a5a'; mm.fillRect(0, 0, S, S);
  // scrapyard
  mm.fillStyle = '#7a5e3a';
  mm.beginPath(); mm.arc(toX(0), toY(0), 56 * scale, 0, 7); mm.fill();
  mm.strokeStyle = '#5a4028'; mm.lineWidth = 1.5;
  mm.beginPath(); mm.arc(toX(0), toY(0), 56 * scale, 0, 7); mm.stroke();
  // roads
  mm.strokeStyle = '#e0c090'; mm.lineWidth = 2;
  for (const s of current.roads.segments) { mm.beginPath(); mm.moveTo(toX(s.x1), toY(s.z1)); mm.lineTo(toX(s.x2), toY(s.z2)); mm.stroke(); }
  if (current.roads.ring) { mm.beginPath(); mm.arc(toX(0), toY(0), current.roads.ring.r * scale, 0, 7); mm.stroke(); }
  // buildings
  for (const b of current.minimap.buildings) {
    mm.save(); mm.translate(toX(b.x), toY(b.z)); mm.rotate(b.rot);
    mm.fillStyle = b.type === 'workshop' ? '#c86a2a' : b.type === 'tower' ? '#e8d8a0' : '#8a4a2b';
    mm.fillRect(-b.w * scale / 2, -b.d * scale / 2, b.w * scale, b.d * scale);
    mm.restore();
  }
  // wrecks
  const colors = { plane: '#d8d2c4', jet: '#9aa0a3', rocket: '#c86a2a', ship: '#3f5a6a', car: '#222' };
  for (const w of current.minimap.wrecks) {
    mm.fillStyle = colors[w.kind] || '#fff';
    mm.beginPath(); mm.arc(toX(w.x), toY(w.z), 2.2, 0, 7); mm.fill();
  }
  // player
  mm.fillStyle = '#ff4030';
  mm.beginPath(); mm.arc(toX(playerPos.x), toY(playerPos.z), 3.5, 0, 7); mm.fill();
  mm.strokeStyle = '#fff'; mm.lineWidth = 1.5; mm.stroke();
}

// ---- resize + loop ----
function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

const clock = new THREE.Clock();
let mmTimer = 0;
function tick() {
  requestAnimationFrame(tick);
  const dt = Math.min(clock.getDelta(), 0.05);
  const t = clock.elapsedTime;

  // dust drift
  if (current?.dust) {
    current.dust.rotation.y = t * 0.008;
    current.dust.position.y = Math.sin(t * 0.3) * 0.4;
  }

  if (mode === 'orbit') {
    orbit.update();
  } else {
    // movement
    const speed = (keys.ShiftLeft || keys.ShiftRight ? 26 : 10) * dt;
    const fwd = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
    const right = new THREE.Vector3(-fwd.z, 0, fwd.x);
    if (keys.KeyW) playerPos.addScaledVector(fwd, speed);
    if (keys.KeyS) playerPos.addScaledVector(fwd, -speed);
    if (keys.KeyA) playerPos.addScaledVector(right, -speed);
    if (keys.KeyD) playerPos.addScaledVector(right, speed);
    if (mode === 'fly') {
      if (keys.Space) playerPos.y += speed * 0.9;
      if (keys.KeyC) playerPos.y -= speed * 0.9;
      playerPos.y = Math.max(playerPos.y, 0.5);
    }
    // collide with buildings/wrecks (circle push-out)
    if (current) {
      for (const c of current.colliders) {
        const dx = playerPos.x - c.x, dz = playerPos.z - c.z;
        const d2 = dx * dx + dz * dz;
        if (d2 < c.r * c.r && d2 > 0.0001) {
          const d = Math.sqrt(d2);
          playerPos.x = c.x + (dx / d) * c.r;
          playerPos.z = c.z + (dz / d) * c.r;
        }
      }
      playerPos.x = Math.max(-WORLD.playable, Math.min(WORLD.playable, playerPos.x));
      playerPos.z = Math.max(-WORLD.playable, Math.min(WORLD.playable, playerPos.z));
      if (mode === 'walk') {
        playerPos.y = current.heightFn(playerPos.x, playerPos.z) + 1.7;
      }
    }
    camera.position.copy(playerPos);
    camera.rotation.order = 'YXZ';
    camera.rotation.y = yaw;
    camera.rotation.x = pitch;
  }

  mmTimer += dt;
  if (mmTimer > 0.25) { mmTimer = 0; drawMinimap(); }

  renderer.render(scene, camera);
}

// boot
rebuild(1337);
tick();
