import * as THREE from 'three';
import { getMaterials, boxMesh, cylMesh, mesh, box, cyl } from './materials.js';

const MATS = () => getMaterials();

// Crane with claw — centerpiece of the scrapyard (like ref image 3)
export function makeCrane(rng) {
  const mats = MATS();
  const g = new THREE.Group();
  const H = 22;
  // lattice tower: 4 legs + cross braces
  for (const [x, z] of [[-1.2, -1.2], [1.2, -1.2], [-1.2, 1.2], [1.2, 1.2]]) {
    const leg = boxMesh(0.3, H, 0.3, mats.hazard, x, H / 2, z);
    g.add(leg);
  }
  for (let y = 2; y < H; y += 3) {
    const b1 = boxMesh(2.7, 0.18, 0.18, mats.metalDark, 0, y, -1.2);
    const b2 = boxMesh(2.7, 0.18, 0.18, mats.metalDark, 0, y, 1.2);
    const b3 = boxMesh(0.18, 0.18, 2.7, mats.metalDark, -1.2, y, 0);
    const b4 = boxMesh(0.18, 0.18, 2.7, mats.metalDark, 1.2, y, 0);
    g.add(b1, b2, b3, b4);
  }
  // cab
  const cab = boxMesh(2.2, 2, 2.2, mats.metal, 0, H - 1, 0);
  g.add(cab);
  const cabWin = boxMesh(1.8, 0.8, 0.1, mats.glass, 0, H - 0.5, 1.15);
  g.add(cabWin);
  // boom
  const boom = boxMesh(14, 0.5, 0.5, mats.hazard, 6, H + 0.5, 0);
  boom.rotation.z = 0.12;
  g.add(boom);
  const counter = boxMesh(2, 1.5, 1.5, mats.metalDark, -2, H + 0.5, 0);
  g.add(counter);
  // cable + claw
  const cableLen = rng.range(7, 11);
  const cable = cylMesh(0.04, 0.04, cableLen, mats.metalDark, 12.5, H - cableLen / 2, 0, 6);
  g.add(cable);
  const clawGroup = new THREE.Group();
  clawGroup.position.set(12.5, H - cableLen, 0);
  const hub = cylMesh(0.5, 0.6, 0.8, mats.hazard, 0, 0, 0, 8);
  clawGroup.add(hub);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const claw = boxMesh(0.18, 1.8, 0.18, mats.metalDark, Math.cos(a) * 0.5, -1, Math.sin(a) * 0.5);
    claw.rotation.z = Math.cos(a) * 0.5; claw.rotation.x = -Math.sin(a) * 0.5;
    clawGroup.add(claw);
    const tip = boxMesh(0.15, 0.7, 0.15, mats.metalDark, Math.cos(a) * 0.85, -1.9, Math.sin(a) * 0.85);
    tip.rotation.z = Math.cos(a) * 0.9; tip.rotation.x = -Math.sin(a) * 0.9;
    clawGroup.add(tip);
  }
  g.add(clawGroup);
  g.rotation.y = rng.range(0, Math.PI * 2);
  g.userData = { type: 'crane', radius: 3 };
  return g;
}

// Instanced scrap: boxes, pipes, tires, gears scattered in piles
export function buildScrapField(rng, heightFn, opts = {}) {
  const mats = MATS();
  const group = new THREE.Group();
  const piles = opts.piles ?? 16;
  const perPile = opts.perPile ?? 26;
  const radius = opts.radius ?? 52;
  const center = opts.center ?? { x: 0, z: 0 };

  const boxGeo = box(1, 1, 1);
  const cylGeo = cyl(0.5, 0.5, 1, 8);
  const tireGeo = new THREE.TorusGeometry(0.45, 0.18, 6, 12);
  const gearGeo = new THREE.TorusGeometry(0.5, 0.22, 6, 10);

  const total = piles * perPile;
  const boxes = new THREE.InstancedMesh(boxGeo, mats.rust, total);
  const cyls = new THREE.InstancedMesh(cylGeo, mats.metal, Math.floor(total * 0.5));
  const tires = new THREE.InstancedMesh(tireGeo, mats.tire, Math.floor(total * 0.35));
  const gears = new THREE.InstancedMesh(gearGeo, mats.metalDark, Math.floor(total * 0.25));
  boxes.castShadow = boxes.receiveShadow = true;
  cyls.castShadow = cyls.receiveShadow = true;
  tires.castShadow = true; gears.castShadow = true;

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  const rustColors = [0x8a4a2b, 0x6e3a22, 0xa86a3a, 0x6b6f72, 0x4a4d4f, 0x7a3b2e, 0x3f5a6a];
  let bi = 0, ci = 0, ti = 0, gi = 0;

  for (let p = 0; p < piles; p++) {
    const a = rng.angle();
    const dist = rng.range(6, radius);
    const px = center.x + Math.cos(a) * dist;
    const pz = center.z + Math.sin(a) * dist;
    const pileR = rng.range(3, 7);
    const pileH = rng.range(1, 3.2);
    for (let i = 0; i < perPile; i++) {
      const ox = rng.gauss() * pileR, oz = rng.gauss() * pileR;
      const x = px + ox, z = pz + oz;
      const y = heightFn(x, z) + rng.range(0.1, pileH * Math.max(0, 1 - Math.hypot(ox, oz) / pileR));
      const roll = rng.next();
      if (roll < 0.55 && bi < total) {
        dummy.position.set(x, y, z);
        dummy.rotation.set(rng.range(0, 3), rng.range(0, 3), rng.range(0, 3));
        dummy.scale.set(rng.range(0.4, 1.8), rng.range(0.3, 0.9), rng.range(0.4, 1.8));
        dummy.updateMatrix();
        boxes.setMatrixAt(bi, dummy.matrix);
        boxes.setColorAt(bi, color.setHex(rng.pick(rustColors)));
        bi++;
      } else if (roll < 0.75 && ci < cyls.count) {
        dummy.position.set(x, y, z);
        dummy.rotation.set(rng.chance(0.5) ? Math.PI / 2 : 0, rng.range(0, 3), rng.range(0, 3));
        dummy.scale.set(rng.range(0.4, 0.9), rng.range(0.8, 2.4), rng.range(0.4, 0.9));
        dummy.updateMatrix();
        cyls.setMatrixAt(ci, dummy.matrix);
        cyls.setColorAt(ci, color.setHex(rng.pick(rustColors)));
        ci++;
      } else if (roll < 0.9 && ti < tires.count) {
        dummy.position.set(x, y, z);
        dummy.rotation.set(rng.chance(0.6) ? Math.PI / 2 : 0, rng.range(0, 3), 0);
        dummy.scale.setScalar(rng.range(0.7, 1.3));
        dummy.updateMatrix();
        tires.setMatrixAt(ti, dummy.matrix);
        ti++;
      } else if (gi < gears.count) {
        dummy.position.set(x, y, z);
        dummy.rotation.set(rng.range(0, 3), rng.range(0, 3), rng.range(0, 3));
        dummy.scale.setScalar(rng.range(0.6, 1.4));
        dummy.updateMatrix();
        gears.setMatrixAt(gi, dummy.matrix);
        gi++;
      }
    }
  }
  boxes.count = bi; cyls.count = ci; tires.count = ti; gears.count = gi;
  if (boxes.instanceColor) boxes.instanceColor.needsUpdate = true;
  if (cyls.instanceColor) cyls.instanceColor.needsUpdate = true;
  group.add(boxes, cyls, tires, gears);
  group.userData = { scrapCount: bi + ci + ti + gi };
  return group;
}

// Wasteland props: rocks, dead bushes, cacti, bones
export function buildWastelandProps(rng, heightFn, opts = {}) {
  const mats = MATS();
  const group = new THREE.Group();
  const dummy = new THREE.Object3D();

  // rocks (instanced dodecahedrons)
  const rockGeo = new THREE.DodecahedronGeometry(1, 0);
  const rocks = new THREE.InstancedMesh(rockGeo, mats.rock, opts.rocks ?? 220);
  rocks.castShadow = rocks.receiveShadow = true;
  for (let i = 0; i < rocks.count; i++) {
    const a = rng.angle(), d = rng.range(20, 195);
    const x = Math.cos(a) * d, z = Math.sin(a) * d;
    dummy.position.set(x, heightFn(x, z) + rng.range(-0.2, 0.2), z);
    dummy.rotation.set(rng.range(0, 3), rng.range(0, 3), rng.range(0, 3));
    dummy.scale.set(rng.range(0.3, 2.2), rng.range(0.3, 1.4), rng.range(0.3, 2.2));
    dummy.updateMatrix();
    rocks.setMatrixAt(i, dummy.matrix);
  }
  group.add(rocks);

  // dead bushes: crossed cones
  const bushGeo = new THREE.ConeGeometry(0.7, 0.9, 6);
  const bushes = new THREE.InstancedMesh(bushGeo, mats.bush, opts.bushes ?? 160);
  for (let i = 0; i < bushes.count; i++) {
    const a = rng.angle(), d = rng.range(25, 190);
    const x = Math.cos(a) * d, z = Math.sin(a) * d;
    dummy.position.set(x, heightFn(x, z) + 0.35, z);
    dummy.rotation.set(rng.range(-0.2, 0.2), rng.range(0, 3), rng.range(-0.2, 0.2));
    dummy.scale.setScalar(rng.range(0.6, 1.8));
    dummy.updateMatrix();
    bushes.setMatrixAt(i, dummy.matrix);
  }
  group.add(bushes);

  // cacti (individual, sparse — saguaro-ish)
  const cacti = opts.cacti ?? 14;
  for (let i = 0; i < cacti; i++) {
    const a = rng.angle(), d = rng.range(60, 180);
    const x = Math.cos(a) * d, z = Math.sin(a) * d;
    const y = heightFn(x, z);
    const c = new THREE.Group();
    const h = rng.range(1.8, 3.2);
    const trunk = cylMesh(0.22, 0.26, h, mats.cactus, 0, h / 2, 0, 8);
    c.add(trunk);
    if (rng.chance(0.7)) {
      const arm = cylMesh(0.14, 0.14, 0.9, mats.cactus, 0.5, h * 0.6, 0, 8);
      arm.rotation.z = Math.PI / 2; c.add(arm);
      const arm2 = cylMesh(0.13, 0.13, 0.8, mats.cactus, 0.9, h * 0.85, 0, 8);
      c.add(arm2);
    }
    c.position.set(x, y, z);
    c.rotation.y = rng.range(0, 3);
    group.add(c);
  }

  // ribcage bones (torus halves) — wasteland flavor
  for (let i = 0; i < (opts.bones ?? 5); i++) {
    const a = rng.angle(), d = rng.range(40, 160);
    const x = Math.cos(a) * d, z = Math.sin(a) * d;
    const rib = mesh(new THREE.TorusGeometry(rng.range(1, 1.8), 0.07, 6, 12, Math.PI), mats.fadedWhite, x, heightFn(x, z) + 0.1, z);
    rib.rotation.set(0, rng.range(0, 3), 0);
    group.add(rib);
  }
  return group;
}

// Dust motes drifting over the yard
export function makeDust(rng, count = 900) {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    pos[i * 3] = rng.range(-120, 120);
    pos[i * 3 + 1] = rng.range(0.3, 14);
    pos[i * 3 + 2] = rng.range(-120, 120);
  }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.PointsMaterial({ color: 0xe8d0a0, size: 0.14, transparent: true, opacity: 0.55, sizeAttenuation: true });
  const pts = new THREE.Points(geo, mat);
  pts.userData.isDust = true;
  return pts;
}
