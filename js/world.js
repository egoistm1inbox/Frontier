import * as THREE from 'three';
import { RNG } from './rng.js';
import { createHeightFn, buildTerrain, buildRoads, generateRoads, WORLD } from './terrain.js';
import { makeBuilding, makeFenceRun, makeClothesline } from './buildings.js';
import { makeWreck } from './wrecks.js';
import { makeCrane, buildScrapField, buildHeroScrapField, buildWastelandProps, makeDust } from './scrap.js';
import { getMaterials, boxMesh } from './materials.js';

export function generateWorld(seed, opts = {}) {
  const rng = new RNG(seed);
  const density = opts.density ?? 1;       // village density multiplier
  const scrapAmt = opts.scrap ?? 1;        // scrap amount multiplier
  const wreckAmt = opts.wrecks ?? 1;       // wreck count multiplier
  const heightScale = opts.heightScale ?? 1;
  const roughness = opts.roughness ?? 1;

  const roads = generateRoads(rng);
  const heightFn = createHeightFn(seed + 777, roads, { roughness });
  const colliders = [];   // {x,z,r}
  const minimap = { buildings: [], wrecks: [], piles: [], roads, center: { x: 0, z: 0 } };
  const stats = { buildings: 0, planes: 0, jets: 0, rockets: 0, ships: 0, cars: 0, scrap: 0, byType: {} };

  const world = new THREE.Group();
  const mats = getMaterials();

  // terrain + roads
  world.add(buildTerrain(heightFn));
  world.add(buildRoads(heightFn, roads));

  // scrapyard ground patch (dark, trampled)
  const yard = new THREE.Mesh(
    new THREE.CircleGeometry(56, 40),
    new THREE.MeshStandardMaterial({ color: 0x8a6a42, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2 })
  );
  yard.rotation.x = -Math.PI / 2;
  yard.position.y = heightFn(0, 0) + 0.05;
  yard.receiveShadow = true;
  world.add(yard);

  // ---- scrapyard fence (ring with 2 gates) ----
  const fenceGroup = new THREE.Group();
  const fenceR = 56;
  const gates = [0.4, Math.PI + 0.9]; // gate angles
  const segs = 26;
  for (let i = 0; i < segs; i++) {
    const a1 = (i / segs) * Math.PI * 2, a2 = ((i + 1) / segs) * Math.PI * 2;
    const mid = (a1 + a2) / 2;
    if (gates.some(g => Math.abs(((mid - g) % (Math.PI * 2) + Math.PI * 3) % (Math.PI * 2) - Math.PI) < 0.16)) continue;
    const len = fenceR * (a2 - a1) + 0.5;
    const run = makeFenceRun(rng, len);
    run.position.set(Math.cos(mid) * fenceR, heightFn(Math.cos(mid) * fenceR, Math.sin(mid) * fenceR), Math.sin(mid) * fenceR);
    run.rotation.y = -mid + Math.PI / 2;
    fenceGroup.add(run);
  }
  world.add(fenceGroup);

  // ---- crane at center ----
  const crane = makeCrane(rng);
  crane.position.set(0, heightFn(0, 0), 0);
  world.add(crane);
  colliders.push({ x: 0, z: 0, r: 3.5 });

  // ---- village: messy clusters around the scrapyard ----
  const placed = []; // {x,z,r}
  function tryPlace(x, z, minDist) {
    for (const p of placed) if (Math.hypot(p.x - x, p.z - z) < minDist + p.r) return false;
    return true;
  }
  function addBuilding(x, z, rotY) {
    const b = makeBuilding(rng, heightScale);
    const y = heightFn(x, z);
    b.position.set(x, y - 0.15, z);
    b.rotation.y = rotY ?? rng.range(0, Math.PI * 2);
    // foundation pad: dirt/concrete skirt so the building sits IN the ground, never floats
    const pad = boxMesh(b.userData.w + 2.5, 1.6, b.userData.d + 2.5, rng.pick([mats.dirtDark, mats.rock, mats.fadedWhite]), x, y - 0.55, z);
    pad.rotation.y = b.rotation.y;
    pad.receiveShadow = true;
    world.add(pad);
    world.add(b);
    const r = Math.max(b.userData.w, b.userData.d) * 0.62;
    placed.push({ x, z, r });
    colliders.push({ x, z, r: r * 0.85 });
    minimap.buildings.push({ x, z, w: b.userData.w, d: b.userData.d, rot: b.rotation.y, type: b.userData.type });
    stats.buildings++;
    stats.byType[b.userData.type] = (stats.byType[b.userData.type] || 0) + 1;
    return b;
  }

  // cluster centers: ring around scrapyard, messy (not grid)
  const clusters = [];
  const nClusters = Math.round(6 * density) + 2;
  for (let i = 0; i < nClusters; i++) {
    const a = (i / nClusters) * Math.PI * 2 + rng.range(-0.35, 0.35);
    const d = rng.range(72, 128);
    clusters.push({ x: Math.cos(a) * d, z: Math.sin(a) * d, a });
  }
  for (const c of clusters) {
    const n = Math.round(rng.range(5, 10) * density);
    for (let i = 0; i < n; i++) {
      const a = rng.angle(), d = rng.range(0, 26);
      const x = c.x + Math.cos(a) * d, z = c.z + Math.sin(a) * d;
      const dc = Math.hypot(x, z);
      if (dc < 64 || dc > 175) continue; // keep out of yard core & far rim
      if (!tryPlace(x, z, 7)) continue;
      // face roughly toward scrapyard / road, messy jitter
      addBuilding(x, z, Math.atan2(-z, -x) + rng.range(-0.7, 0.7));
    }
  }
  // extra stragglers along spokes (messy village sprawl)
  const stragglers = Math.round(14 * density);
  for (let i = 0; i < stragglers; i++) {
    const a = rng.angle(), d = rng.range(66, 165);
    const x = Math.cos(a) * d, z = Math.sin(a) * d;
    if (!tryPlace(x, z, 8)) continue;
    addBuilding(x, z);
  }

  // ---- wrecks: inside yard + dedicated boneyards ----
  function addWreck(kind, x, z, rotY) {
    const w = makeWreck(rng, kind);
    const y = heightFn(x, z);
    const yOff = kind === 'rocket' ? 0 : kind === 'car' ? 0.05 : 0.6;
    w.position.set(x, y + yOff, z);
    if (rotY !== undefined) w.rotation.y = rotY;
    world.add(w);
    colliders.push({ x, z, r: w.userData.radius * 0.7 });
    minimap.wrecks.push({ x, z, kind });
    stats[kind + 's'] = (stats[kind + 's'] || 0) + 1;
    return w;
  }
  // inside scrapyard: mix of everything (planes, jets, rockets, ships)
  const yardWrecks = Math.round(7 * wreckAmt);
  const yardKinds = ['plane', 'jet', 'rocket', 'ship', 'car', 'plane', 'jet'];
  for (let i = 0; i < yardWrecks; i++) {
    const a = rng.angle(), d = rng.range(14, 48);
    addWreck(yardKinds[i % yardKinds.length], Math.cos(a) * d, Math.sin(a) * d);
  }
  // plane boneyard — SE
  const boneyard = { x: 95, z: 85 };
  const nPlanes = Math.round(9 * wreckAmt);
  for (let i = 0; i < nPlanes; i++) {
    const x = boneyard.x + rng.gauss() * 26, z = boneyard.z + rng.gauss() * 26;
    addWreck(rng.chance(0.55) ? 'plane' : 'jet', x, z);
  }
  // ship graveyard — SW (beached hulls in the sand)
  const shipYard = { x: -100, z: 75 };
  const nShips = Math.round(6 * wreckAmt);
  for (let i = 0; i < nShips; i++) {
    const x = shipYard.x + rng.gauss() * 24, z = shipYard.z + rng.gauss() * 24;
    addWreck('ship', x, z);
  }
  // rocket crash site — N
  const rocketSite = { x: -10, z: -105 };
  const nRockets = Math.round(5 * wreckAmt);
  for (let i = 0; i < nRockets; i++) {
    const x = rocketSite.x + rng.gauss() * 20, z = rocketSite.z + rng.gauss() * 20;
    addWreck('rocket', x, z);
  }
  // scattered cars everywhere
  const nCars = Math.round(10 * wreckAmt);
  for (let i = 0; i < nCars; i++) {
    const a = rng.angle(), d = rng.range(20, 160);
    addWreck('car', Math.cos(a) * d, Math.sin(a) * d);
  }

  // ---- clotheslines between close neighbours (village life) ----
  const lineGroup = new THREE.Group();
  let lines = 0;
  for (let i = 0; i < minimap.buildings.length && lines < 22; i++) {
    for (let j = i + 1; j < minimap.buildings.length && lines < 22; j++) {
      const A = minimap.buildings[i], B = minimap.buildings[j];
      const d = Math.hypot(A.x - B.x, A.z - B.z);
      if (d > 9 && d < 20 && rng.chance(0.5)) {
        const ya = heightFn(A.x, A.z) + rng.range(3.5, 5.5);
        const yb = heightFn(B.x, B.z) + rng.range(3.5, 5.5);
        lineGroup.add(makeClothesline(rng, { x: A.x, y: ya, z: A.z }, { x: B.x, y: yb, z: B.z }));
        lines++;
      }
    }
  }
  world.add(lineGroup);

  // ---- scrap piles + detailed hero props ----
  const scrapField = buildScrapField(rng, heightFn, {
    piles: Math.round(16 * scrapAmt), perPile: 30, radius: 50,
  });
  world.add(scrapField);
  stats.scrap = scrapField.userData.scrapCount;
  world.add(buildHeroScrapField(rng, heightFn, Math.round(26 * scrapAmt), 52));
  world.add(buildHeroScrapField(rng, heightFn, Math.round(10 * scrapAmt), 165));
  // extra scrap piles near village workshops
  const scrap2 = buildScrapField(rng, heightFn, {
    piles: Math.round(6 * scrapAmt), perPile: 16, radius: 170, center: { x: 0, z: 0 },
  });
  // (scrap2 uses full-radius scatter; keep it subtle by scaling count via piles already)
  world.add(scrap2);
  stats.scrap += scrap2.userData.scrapCount;

  // ---- wasteland props ----
  world.add(buildWastelandProps(rng, heightFn, {}));
  const dust = makeDust(rng, 900);
  world.add(dust);

  // spawn point: south ring road, looking at crane (yaw 0 = facing -z, toward center)
  const spawn = { x: 0, z: 62, yaw: 0 };

  return { world, heightFn, colliders, minimap, stats, spawn, roads, seed, dust };
}

export function disposeWorld(root) {
  root.traverse(obj => {
    if (obj.geometry && !obj.geometry._cached) obj.geometry.dispose();
    if (obj.material && obj.material._owned) obj.material.dispose();
  });
  root.clear();
}
