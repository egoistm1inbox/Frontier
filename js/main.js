import * as THREE from 'three';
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
camera.position.set(0, 42, 105);
camera.rotation.order = 'YXZ';

const sun = new THREE.DirectionalLight(0xffe0b0, 2.6);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -110; sun.shadow.camera.right = 110;
sun.shadow.camera.top = 110; sun.shadow.camera.bottom = -110;
sun.shadow.camera.far = 400;
sun.shadow.bias = -0.0004;
scene.add(sun);
scene.add(new THREE.HemisphereLight(0xc8d8e8, 0x9a7a52, 0.85));
scene.add(new THREE.AmbientLight(0xffe8c0, 0.25));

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

// ---- fly camera state (the ONLY camera mode) ----
let current = null;
let yaw = 0, pitch = -0.35;            // look direction
let flySpeed = 22;                      // adjustable with wheel
let keys = {};
let pointerLocked = false;
let dragging = false, lastMX = 0, lastMY = 0;

function syncLookFromCamera() {
  // derive yaw/pitch from camera's current orientation so switching never jumps
  const dir = new THREE.Vector3();
  camera.getWorldDirection(dir);
  yaw = Math.atan2(-dir.x, -dir.z);
  pitch = Math.asin(THREE.MathUtils.clamp(dir.y, -1, 1));
}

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

function rebuild(seed, keepCamera = false) {
  $('loading').classList.add('show');
  setTimeout(() => {
    if (current) { scene.remove(current.world); disposeWorld(current.world); }
    current = generateWorld(seed, readOpts());
    scene.add(current.world);
    if (!keepCamera) {
      // start high, looking down at the scrapyard crane
      camera.position.set(0, 46, 108);
      camera.lookAt(0, 4, 0);
      syncLookFromCamera();
    }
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
  $('stats2').textContent = Object.entries(s.byType).map(([k, v]) => `${k} ${v}`).join(' · ');
}

// ---- UI wiring ----
$('regen').addEventListener('click', () => rebuild(readSeed(), true));
$('random').addEventListener('click', () => {
  const s = Math.floor(Math.random() * 999999);
  $('seed').value = s;
  rebuild(s, true);
});
$('seed').addEventListener('keydown', e => { if (e.key === 'Enter') rebuild(readSeed(), true); });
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

// ---- fly controls: click to lock mouse, drag also works ----
canvas.addEventListener('click', () => {
  if (document.pointerLockElement !== canvas) canvas.requestPointerLock?.();
});
document.addEventListener('pointerlockchange', () => {
  pointerLocked = document.pointerLockElement === canvas;
});
document.addEventListener('mousemove', e => {
  if (pointerLocked) {
    yaw -= e.movementX * 0.0022;
    pitch -= e.movementY * 0.0022;
  } else if (dragging) {
    yaw -= (e.clientX - lastMX) * 0.005;
    pitch -= (e.clientY - lastMY) * 0.005;
    lastMX = e.clientX; lastMY = e.clientY;
  }
  pitch = Math.max(-1.5, Math.min(1.5, pitch));
});
canvas.addEventListener('mousedown', e => { dragging = true; lastMX = e.clientX; lastMY = e.clientY; });
addEventListener('mouseup', () => dragging = false);
canvas.addEventListener('wheel', e => {
  e.preventDefault();
  flySpeed = Math.max(4, Math.min(120, flySpeed * (e.deltaY < 0 ? 1.15 : 0.87)));
  $('speedLabel').textContent = Math.round(flySpeed) + ' m/s';
}, { passive: false });
addEventListener('keydown', e => { keys[e.code] = true; });
addEventListener('keyup', e => { keys[e.code] = false; });

// ---- minimap ----
const mm = $('minimap').getContext('2d');
function drawMinimap() {
  if (!current) return;
  const S = 190, scale = S / (WORLD.size);
  const toX = x => S / 2 + x * scale, toY = z => S / 2 + z * scale;
  mm.fillStyle = '#b98a5a'; mm.fillRect(0, 0, S, S);
  mm.fillStyle = '#7a5e3a';
  mm.beginPath(); mm.arc(toX(0), toY(0), 56 * scale, 0, 7); mm.fill();
  mm.strokeStyle = '#5a4028'; mm.lineWidth = 1.5;
  mm.beginPath(); mm.arc(toX(0), toY(0), 56 * scale, 0, 7); mm.stroke();
  mm.strokeStyle = '#e0c090'; mm.lineWidth = 2;
  for (const s of current.roads.segments) { mm.beginPath(); mm.moveTo(toX(s.x1), toY(s.z1)); mm.lineTo(toX(s.x2), toY(s.z2)); mm.stroke(); }
  if (current.roads.ring) { mm.beginPath(); mm.arc(toX(0), toY(0), current.roads.ring.r * scale, 0, 7); mm.stroke(); }
  for (const b of current.minimap.buildings) {
    mm.save(); mm.translate(toX(b.x), toY(b.z)); mm.rotate(b.rot);
    mm.fillStyle = b.type === 'workshop' ? '#c86a2a' : b.type === 'tower' || b.type === 'stacked' ? '#e8d8a0' : '#8a4a2b';
    mm.fillRect(-b.w * scale / 2, -b.d * scale / 2, b.w * scale, b.d * scale);
    mm.restore();
  }
  const colors = { plane: '#d8d2c4', jet: '#9aa0a3', rocket: '#c86a2a', ship: '#3f5a6a', car: '#222' };
  for (const w of current.minimap.wrecks) {
    mm.fillStyle = colors[w.kind] || '#fff';
    mm.beginPath(); mm.arc(toX(w.x), toY(w.z), 2.2, 0, 7); mm.fill();
  }
  // camera position + view direction
  mm.fillStyle = '#ff4030';
  mm.beginPath(); mm.arc(toX(camera.position.x), toY(camera.position.z), 3.5, 0, 7); mm.fill();
  mm.strokeStyle = '#fff'; mm.lineWidth = 1.5; mm.stroke();
  mm.strokeStyle = '#ff4030'; mm.lineWidth = 2;
  mm.beginPath();
  mm.moveTo(toX(camera.position.x), toY(camera.position.z));
  mm.lineTo(toX(camera.position.x - Math.sin(yaw) * 14), toY(camera.position.z - Math.cos(yaw) * 14));
  mm.stroke();
}

// ---- resize + loop ----
function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

const clock = new THREE.Clock();
let mmTimer = 0;
const _fwd = new THREE.Vector3(), _right = new THREE.Vector3(), _move = new THREE.Vector3();

function tick() {
  requestAnimationFrame(tick);
  const dt = Math.min(clock.getDelta(), 0.05);
  const t = clock.elapsedTime;

  if (current?.dust) {
    current.dust.rotation.y = t * 0.008;
    current.dust.position.y = Math.sin(t * 0.3) * 0.4;
  }

  // ---- fly movement ----
  // W/S fly toward/away from where you LOOK (including pitch), A/D strafe, Space/C up/down
  _fwd.set(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
  _right.set(-_fwd.z, 0, _fwd.x).normalize();
  _move.set(0, 0, 0);
  const boost = (keys.ShiftLeft || keys.ShiftRight) ? 3 : 1;
  const sp = flySpeed * boost * dt;
  if (keys.KeyW) _move.addScaledVector(_fwd, sp);
  if (keys.KeyS) _move.addScaledVector(_fwd, -sp);
  if (keys.KeyA) _move.addScaledVector(_right, -sp);
  if (keys.KeyD) _move.addScaledVector(_right, sp);
  if (keys.Space) _move.y += sp;
  if (keys.KeyC) _move.y -= sp;
  camera.position.add(_move);

  // keep inside world + above terrain (never under the ground)
  camera.position.x = THREE.MathUtils.clamp(camera.position.x, -WORLD.playable, WORLD.playable);
  camera.position.z = THREE.MathUtils.clamp(camera.position.z, -WORLD.playable, WORLD.playable);
  if (current) {
    const minY = current.heightFn(camera.position.x, camera.position.z) + 0.8;
    if (camera.position.y < minY) camera.position.y = minY;
  }
  camera.position.y = Math.min(camera.position.y, 220);

  camera.rotation.y = yaw;
  camera.rotation.x = pitch;
  camera.rotation.z = 0;

  mmTimer += dt;
  if (mmTimer > 0.25) { mmTimer = 0; drawMinimap(); }

  renderer.render(scene, camera);
}

// boot
rebuild(1337);
tick();
