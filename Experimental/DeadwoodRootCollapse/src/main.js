// main.js — Deadwood "Root Collapse" mechanics prototype (bootstrap + game glue).
// Module map (each mirrors a future C++ component):
//   RootGenerator  — procedural root shapes (spine/radii/tendrils/colliders data)
//   RootField      — live roots: growth, snapping, collider extraction
//   SpawnDirector  — path-prediction triggers + falling-tree scheduling
//   Collision      — capsule-vs-circle solver
//   Vehicle        — small arcade control vehicle
//   World          — dirt corridor environment
// Game rules live here: weave the maze, keep moving, don't get caged.

import * as THREE from 'three';
import { createWorld } from './World.js';
import { RootField } from './RootField.js';
import { SpawnDirector } from './SpawnDirector.js';
import { TreeField } from './FallingTrees.js';
import { Vehicle } from './Vehicle.js';
import { resolveCollisions } from './Collision.js';

const app = document.getElementById('app');
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
app.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.1, 400);
camera.position.set(0, 4, 14);

const world = createWorld(scene);
const field = new RootField(scene);
const trees = new TreeField(scene);
const director = new SpawnDirector(field, trees);
trees.onLand = (dist) => { if (dist < 48) shake = Math.min(0.9, shake + 0.35); };
const car = new Vehicle(scene);

const el = (id) => document.getElementById(id);
const hudDist = el('hudDist'), hudSpeed = el('hudSpeed'), hudRoots = el('hudRoots'),
      hudSnapped = el('hudSnapped'), hudBest = el('hudBest'), hudTrees = el('hudTrees'),
      banner = el('banner'), flash = el('flash');

// Collider debug overlay
const debugGeo = new THREE.BufferGeometry();
debugGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3 * 2 * 600), 3));
const debugLines = new THREE.LineSegments(debugGeo, new THREE.LineBasicMaterial({ color: 0x53ff7a }));
debugLines.visible = false;
debugLines.frustumCulled = false;
scene.add(debugLines);

// Input ----------------------------------------------------------------------
const keys = {};
let debugOn = false, freeCam = false;
window.addEventListener('keydown', (e) => {
  keys[e.code] = true;
  if (e.code === 'KeyR') resetToCheckpoint();
  if (e.code === 'KeyC') { debugOn = !debugOn; debugLines.visible = debugOn; }
  if (e.code === 'KeyF') freeCam = !freeCam;
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
});
window.addEventListener('keyup', (e) => { keys[e.code] = false; });
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

function readInput() {
  return {
    throttle: (keys.KeyW || keys.ArrowUp) ? 1 : 0,
    brake: (keys.KeyS || keys.ArrowDown) ? 1 : 0,
    steer: ((keys.KeyD || keys.ArrowRight) ? 1 : 0) - ((keys.KeyA || keys.ArrowLeft) ? 1 : 0),
    handbrake: !!keys.Space,
  };
}

// Game state -----------------------------------------------------------------
let best = 0, snappedCount = 0, stuckTime = 0, stuck = false;
let checkpointZ = 6, shake = 0, flashAmt = 0;
const colliders = [];
const events = [];

function resetToCheckpoint() {
  car.reset(0, checkpointZ);
  field.clearRadius(0, checkpointZ - 6, 30);
  director.reset(car);
  stuck = false; stuckTime = 0;
  banner.style.display = 'none';
}

// Main loop ------------------------------------------------------------------
const clock = new THREE.Clock();
const camPos = new THREE.Vector3(0, 4.2, 15);
let elapsed = 0;

function frame() {
  requestAnimationFrame(frame);
  const dt = Math.min(clock.getDelta(), 0.05);
  elapsed += dt;
  const input = readInput();

  if (!stuck) {
    car.update(dt, input);
    director.update(dt, car);      // hunting stops the moment you're caught
  }
  field.update(dt, car.z);
  trees.update(dt, car);
  world.update(car);

  // Collisions (car circles vs root capsules)
  field.collectColliders(colliders);
  trees.collectColliders(colliders);
  if (!stuck && colliders.length) {
    resolveCollisions(car, colliders, events);
    for (const ev of events) {
      if (ev.snappedRoot) { snappedCount++; shake = Math.min(0.35, shake + 0.10); }
      else if (ev.strength > 2.6) {
        car.applyImpact(ev);
        shake = Math.min(0.8, shake + ev.strength * 0.045);
        flashAmt = Math.min(0.85, flashAmt + ev.strength * 0.05);
      }
    }
  }

  // Root lift: a root growing under the car picks it up (ride onto it).
  {
    const f = car.forward();
    const rx = -f.z, rz = f.x;   // right vector
    const hF = field.surfaceHeightAt(car.circles[0].x, car.circles[0].z);
    const hR = field.surfaceHeightAt(car.circles[1].x, car.circles[1].z);
    const hL = field.surfaceHeightAt(car.x - rx * 0.85, car.z - rz * 0.85);
    const hRt = field.surfaceHeightAt(car.x + rx * 0.85, car.z + rz * 0.85);
    car.setLift(hF, hR, hL, hRt, dt);
    car.updateMesh(0);
  }

  // Checkpoints + best distance
  const distance = Math.max(0, -car.z + 6);
  if (-car.z > -checkpointZ + 150) checkpointZ = car.z + 2;
  best = Math.max(best, distance);

  // Stuck rule: crawling while the cage is grown around you.
  const caged = Math.abs(car.speed) < 0.55 && field.countWithin(car.x, car.z, 8.5, true) >= 4;
  stuckTime = caged ? stuckTime + dt : Math.max(0, stuckTime - dt * 2);
  if (stuckTime > 3.2 && !stuck) {
    stuck = true;
    banner.style.display = 'block';
  }

  // Camera: smoothed chase with impact shake; F = slow cinematic drift around the car.
  const fwd = car.forward();
  let desired, look;
  if (freeCam) {
    const a = elapsed * 0.14;
    desired = new THREE.Vector3(car.x + Math.sin(a) * 13, 5.5, car.z + Math.cos(a) * 13);
    look = new THREE.Vector3(car.x, 0.8, car.z);
  } else {
    desired = new THREE.Vector3(car.x - fwd.x * 8.6, 3.7, car.z - fwd.z * 8.6);
    look = new THREE.Vector3(car.x + fwd.x * 7, 1.0, car.z + fwd.z * 7);
  }
  camPos.lerp(desired, 1 - Math.exp(-4.2 * dt));
  shake *= Math.exp(-6.5 * dt);
  camera.position.set(
    camPos.x + (Math.random() - 0.5) * shake,
    camPos.y + (Math.random() - 0.5) * shake * 0.7,
    camPos.z + (Math.random() - 0.5) * shake);
  camera.lookAt(look);
  const targetFov = 62 + Math.min(10, Math.abs(car.speed) * 0.32);
  camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 3);
  camera.updateProjectionMatrix();

  // HUD
  flashAmt *= Math.exp(-5 * dt);
  flash.style.opacity = flashAmt.toFixed(3);
  hudDist.textContent = `${Math.floor(distance)} m`;
  hudSpeed.textContent = `${Math.floor(Math.abs(car.speed) * 3.6)} km/h`;
  hudRoots.textContent = `${field.count}`;
  hudSnapped.textContent = `${snappedCount}`;
  hudBest.textContent = `${Math.floor(best)} m`;
  hudTrees.textContent = `${trees.landedCount}`;

  // Collider debug draw (+ predicted path the director is targeting)
  if (debugOn) {
    const pos = debugGeo.attributes.position.array;
    let w = 0;
    for (const c of colliders) {
      if (w >= pos.length - 6) break;
      pos[w++] = c.x1; pos[w++] = 0.35; pos[w++] = c.z1;
      pos[w++] = c.x2; pos[w++] = 0.35; pos[w++] = c.z2;
    }
    const pred = director.lastPrediction;
    for (let i = 1; i < pred.length; i++) {
      if (w >= pos.length - 6) break;
      pos[w++] = pred[i - 1].x; pos[w++] = 0.6; pos[w++] = pred[i - 1].z;
      pos[w++] = pred[i].x; pos[w++] = 0.6; pos[w++] = pred[i].z;
    }
    debugGeo.setDrawRange(0, w / 3);
    debugGeo.attributes.position.needsUpdate = true;
  }

  renderer.render(scene, camera);
}
frame();
