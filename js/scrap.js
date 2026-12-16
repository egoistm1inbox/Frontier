import * as THREE from 'three';
import { getMaterials, boxMesh, cylMesh, mesh, box, cyl } from './materials.js';

const MATS = () => getMaterials();

// Crane with claw — centerpiece of the scrapyard (like ref image 3)
export function makeCrane(rng) {
  const mats = MATS();
  const g = new THREE.Group();
  const H = 22;
  for (const [x, z] of [[-1.2, -1.2], [1.2, -1.2], [-1.2, 1.2], [1.2, 1.2]]) {
    g.add(boxMesh(0.3, H, 0.3, mats.hazard, x, H / 2, z));
  }
  for (let y = 2; y < H; y += 3) {
    g.add(boxMesh(2.7, 0.18, 0.18, mats.metalDark, 0, y, -1.2));
    g.add(boxMesh(2.7, 0.18, 0.18, mats.metalDark, 0, y, 1.2));
    g.add(boxMesh(0.18, 0.18, 2.7, mats.metalDark, -1.2, y, 0));
    g.add(boxMesh(0.18, 0.18, 2.7, mats.metalDark, 1.2, y, 0));
  }
  g.add(boxMesh(2.2, 2, 2.2, mats.metal, 0, H - 1, 0));
  g.add(boxMesh(1.8, 0.8, 0.1, mats.glass, 0, H - 0.5, 1.15));
  const boom = boxMesh(14, 0.5, 0.5, mats.hazard, 6, H + 0.5, 0);
  boom.rotation.z = 0.12;
  g.add(boom);
  g.add(boxMesh(2, 1.5, 1.5, mats.metalDark, -2, H + 0.5, 0));
  const cableLen = rng.range(7, 11);
  g.add(cylMesh(0.04, 0.04, cableLen, mats.metalDark, 12.5, H - cableLen / 2, 0, 6));
  const clawGroup = new THREE.Group();
  clawGroup.position.set(12.5, H - cableLen, 0);
  clawGroup.add(cylMesh(0.5, 0.6, 0.8, mats.hazard, 0, 0, 0, 8));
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

// ---- detailed hero scrap props (hand-built, placed around the yard) ----
export function makeHeroScrap(rng) {
  const mats = MATS();
  const g = new THREE.Group();
  const kind = rng.int(0, 7);
  if (kind === 0) { // engine block
    g.add(boxMesh(1.1, 0.7, 0.6, mats.metalDark, 0, 0.35, 0));
    for (let i = 0; i < 4; i++) g.add(cylMesh(0.09, 0.09, 0.25, mats.metal, -0.4 + i * 0.27, 0.8, 0, 8));
    g.add(boxMesh(0.9, 0.25, 0.5, mats.rust, 0, 0.82, 0));
    const pipe = cylMesh(0.16, 0.16, 0.7, mats.rust, 0.65, 0.4, 0, 8);
    pipe.rotation.z = Math.PI / 2; g.add(pipe);
  } else if (kind === 1) { // radiator
    g.add(boxMesh(1.4, 0.9, 0.18, mats.metal, 0, 0.45, 0));
    for (let i = 0; i < 7; i++) g.add(boxMesh(0.08, 0.8, 0.22, mats.metalDark, -0.6 + i * 0.2, 0.45, 0));
    g.add(cylMesh(0.07, 0.07, 0.3, mats.rust, 0.75, 0.7, 0, 8));
  } else if (kind === 2) { // tire stack
    const n = rng.int(3, 6);
    for (let i = 0; i < n; i++) {
      const t = mesh(new THREE.TorusGeometry(0.42, 0.17, 7, 14), mats.tire, rng.range(-0.08, 0.08), 0.2 + i * 0.32, rng.range(-0.08, 0.08));
      t.rotation.x = Math.PI / 2;
      g.add(t);
    }
    if (rng.chance(0.5)) {
      const t = mesh(new THREE.TorusGeometry(0.42, 0.17, 7, 14), mats.tire, 1, 0.2, 0.3);
      t.rotation.set(Math.PI / 2, 0, 0.4);
      g.add(t);
    }
  } else if (kind === 3) { // barrel cluster (one tipped over)
    g.add(cylMesh(0.32, 0.32, 0.9, rng.pick([mats.rust, mats.containerBlue, mats.containerRed]), 0, 0.45, 0, 12));
    g.add(cylMesh(0.32, 0.32, 0.9, rng.pick([mats.metal, mats.rust]), 0.7, 0.45, 0.2, 12));
    const tip = cylMesh(0.32, 0.32, 0.9, mats.containerGreen, -0.6, 0.32, 0.5, 12);
    tip.rotation.z = Math.PI / 2; tip.rotation.y = 0.5;
    g.add(tip);
  } else if (kind === 4) { // cable spool
    g.add(cylMesh(0.55, 0.55, 0.12, mats.wood, 0, 0.55, 0, 14));
    g.add(cylMesh(0.55, 0.55, 0.12, mats.wood, 0, 0.15, 0, 14));
    g.add(cylMesh(0.35, 0.35, 0.5, mats.dark, 0, 0.35, 0, 12));
    const cable = mesh(new THREE.TorusGeometry(0.42, 0.1, 6, 16), mats.dark, 0, 0.35, 0);
    cable.rotation.x = Math.PI / 2;
    g.add(cable);
  } else if (kind === 5) { // pipe stack
    for (let i = 0; i < 4; i++) {
      const p = cylMesh(0.14, 0.14, rng.range(1.6, 2.6), rng.pick([mats.rust, mats.metal]), (i % 2) * 0.3, 0.14 + Math.floor(i / 2) * 0.28, rng.range(-0.1, 0.1), 10);
      p.rotation.z = Math.PI / 2;
      g.add(p);
    }
    const elbow = cylMesh(0.14, 0.14, 0.7, mats.rust, 1.2, 0.14, 0.4, 10);
    elbow.rotation.set(0, 0.6, Math.PI / 2);
    g.add(elbow);
  } else if (kind === 6) { // pallet stack + crates
    for (let i = 0; i < 3; i++) {
      const pal = boxMesh(1.1, 0.12, 1.1, mats.wood, 0, 0.08 + i * 0.16, 0);
      pal.rotation.y = rng.range(-0.2, 0.2);
      g.add(pal);
    }
    g.add(boxMesh(0.7, 0.7, 0.7, mats.wood, 0.1, 0.85, 0));
    const crate = boxMesh(0.55, 0.55, 0.55, mats.woodDark, -0.2, 1.45, 0.1);
    crate.rotation.y = 0.5;
    g.add(crate);
  } else { // gear stack + chain pile
    for (let i = 0; i < 3; i++) {
      const gear = mesh(new THREE.TorusGeometry(0.4, 0.16, 6, 12), mats.metalDark, rng.range(-0.1, 0.1), 0.18 + i * 0.2, rng.range(-0.1, 0.1));
      gear.rotation.x = Math.PI / 2;
      g.add(gear);
      for (let t = 0; t < 6; t++) {
        const a = (t / 6) * Math.PI * 2;
        g.add(boxMesh(0.12, 0.12, 0.12, mats.metalDark, gear.position.x + Math.cos(a) * 0.52, gear.position.y, gear.position.z + Math.sin(a) * 0.52));
      }
    }
    const chain = mesh(new THREE.TorusGeometry(0.5, 0.09, 5, 10), mats.metal, 0.9, 0.1, 0.4);
    chain.rotation.x = Math.PI / 2;
    g.add(chain);
  }
  g.rotation.y = rng.range(0, Math.PI * 2);
  g.userData = { type: 'heroScrap', radius: 1.2 };
  return g;
}

export function buildHeroScrapField(rng, heightFn, count, radius, center = { x: 0, z: 0 }) {
  const group = new THREE.Group();
  for (let i = 0; i < count; i++) {
    const a = rng.angle(), d = rng.range(8, radius);
    const x = center.x + Math.cos(a) * d, z = center.z + Math.sin(a) * d;
    const prop = makeHeroScrap(rng);
    prop.position.set(x, heightFn(x, z), z);
    group.add(prop);
  }
  return group;
}

// Instanced scrap: boxes, pipes, tires, gears, sheets, planks, springs, oil stains
export function buildScrapField(rng, heightFn, opts = {}) {
  const mats = MATS();
  const group = new THREE.Group();
  const piles = opts.piles ?? 16;
  const perPile = opts.perPile ?? 30;
  const radius = opts.radius ?? 52;
  const center = opts.center ?? { x: 0, z: 0 };
  const total = piles * perPile;

  const boxes = new THREE.InstancedMesh(box(1, 1, 1), mats.rust, total);
  const cyls = new THREE.InstancedMesh(cyl(0.5, 0.5, 1, 8), mats.metal, Math.floor(total * 0.5));
  const tires = new THREE.InstancedMesh(new THREE.TorusGeometry(0.45, 0.18, 6, 12), mats.tire, Math.floor(total * 0.35));
  const gears = new THREE.InstancedMesh(new THREE.TorusGeometry(0.5, 0.22, 6, 10), mats.metalDark, Math.floor(total * 0.25));
  const sheets = new THREE.InstancedMesh(box(1, 0.05, 1), mats.corrugatedGrey, Math.floor(total * 0.4));
  const planks = new THREE.InstancedMesh(box(1, 0.08, 0.25), mats.wood, Math.floor(total * 0.35));
  const springs = new THREE.InstancedMesh(new THREE.TorusGeometry(0.22, 0.06, 5, 10), mats.metal, Math.floor(total * 0.2));
  for (const m of [boxes, cyls, tires, gears, sheets, planks, springs]) { m.castShadow = true; m.receiveShadow = true; }

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  const rustColors = [0x8a4a2b, 0x6e3a22, 0xa86a3a, 0x6b6f72, 0x4a4d4f, 0x7a3b2e, 0x3f5a6a, 0x5a6b3a];
  let bi = 0, ci = 0, ti = 0, gi = 0, si = 0, pi = 0, spi = 0;

  for (let p = 0; p < piles; p++) {
    const a = rng.angle();
    const dist = rng.range(6, radius);
    const px = center.x + Math.cos(a) * dist;
    const pz = center.z + Math.sin(a) * dist;
    const pileR = rng.range(3, 7);
    const pileH = rng.range(1, 3.4);
    for (let i = 0; i < perPile; i++) {
      const ox = rng.gauss() * pileR, oz = rng.gauss() * pileR;
      const x = px + ox, z = pz + oz;
      const y = heightFn(x, z) + rng.range(0.08, pileH * Math.max(0, 1 - Math.hypot(ox, oz) / pileR));
      const roll = rng.next();
      if (roll < 0.34 && bi < total) {
        dummy.position.set(x, y, z);
        dummy.rotation.set(rng.range(0, 3), rng.range(0, 3), rng.range(0, 3));
        dummy.scale.set(rng.range(0.4, 1.8), rng.range(0.3, 0.9), rng.range(0.4, 1.8));
        dummy.updateMatrix();
        boxes.setMatrixAt(bi, dummy.matrix);
        boxes.setColorAt(bi, color.setHex(rng.pick(rustColors)));
        bi++;
      } else if (roll < 0.50 && ci < cyls.count) {
        dummy.position.set(x, y, z);
        dummy.rotation.set(rng.chance(0.5) ? Math.PI / 2 : 0, rng.range(0, 3), rng.range(0, 3));
        dummy.scale.set(rng.range(0.4, 0.9), rng.range(0.8, 2.4), rng.range(0.4, 0.9));
        dummy.updateMatrix();
        cyls.setMatrixAt(ci, dummy.matrix);
        cyls.setColorAt(ci, color.setHex(rng.pick(rustColors)));
        ci++;
      } else if (roll < 0.62 && ti < tires.count) {
        dummy.position.set(x, y, z);
        dummy.rotation.set(rng.chance(0.6) ? Math.PI / 2 : 0, rng.range(0, 3), 0);
        dummy.scale.setScalar(rng.range(0.7, 1.3));
        dummy.updateMatrix();
        tires.setMatrixAt(ti, dummy.matrix);
        ti++;
      } else if (roll < 0.72 && gi < gears.count) {
        dummy.position.set(x, y, z);
        dummy.rotation.set(rng.range(0, 3), rng.range(0, 3), rng.range(0, 3));
        dummy.scale.setScalar(rng.range(0.6, 1.4));
        dummy.updateMatrix();
        gears.setMatrixAt(gi, dummy.matrix);
        gi++;
      } else if (roll < 0.84 && si < sheets.count) {
        dummy.position.set(x, y, z);
        dummy.rotation.set(rng.range(-0.4, 0.4), rng.range(0, 3), rng.range(-0.4, 0.4));
        dummy.scale.set(rng.range(0.8, 2.2), 1, rng.range(0.8, 2.2));
        dummy.updateMatrix();
        sheets.setMatrixAt(si, dummy.matrix);
        sheets.setColorAt(si, color.setHex(rng.pick(rustColors)));
        si++;
      } else if (roll < 0.93 && pi < planks.count) {
        dummy.position.set(x, y, z);
        dummy.rotation.set(rng.range(-0.3, 0.3), rng.range(0, 3), rng.range(-0.3, 0.3));
        dummy.scale.set(rng.range(1, 2.6), 1, 1);
        dummy.updateMatrix();
        planks.setMatrixAt(pi, dummy.matrix);
        pi++;
      } else if (spi < springs.count) {
        dummy.position.set(x, y, z);
        dummy.rotation.set(rng.range(0, 3), rng.range(0, 3), 0);
        dummy.scale.setScalar(rng.range(0.7, 1.6));
        dummy.updateMatrix();
        springs.setMatrixAt(spi, dummy.matrix);
        spi++;
      }
    }
  }
  boxes.count = bi; cyls.count = ci; tires.count = ti; gears.count = gi;
  sheets.count = si; planks.count = pi; springs.count = spi;
  if (boxes.instanceColor) boxes.instanceColor.needsUpdate = true;
  if (cyls.instanceColor) cyls.instanceColor.needsUpdate = true;
  if (sheets.instanceColor) sheets.instanceColor.needsUpdate = true;
  group.add(boxes, cyls, tires, gears, sheets, planks, springs);

  // oil stains: dark flat circles on the ground
  const stains = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 10), new THREE.MeshStandardMaterial({ color: 0x1a120a, roughness: 1, transparent: true, opacity: 0.55 }), Math.floor(total * 0.15));
  stains.receiveShadow = true;
  for (let i = 0; i < stains.count; i++) {
    const a = rng.angle(), d = rng.range(4, radius);
    const x = center.x + Math.cos(a) * d, z = center.z + Math.sin(a) * d;
    dummy.position.set(x, heightFn(x, z) + 0.06, z);
    dummy.rotation.set(-Math.PI / 2, 0, rng.range(0, 3));
    dummy.scale.setScalar(rng.range(0.8, 2.4));
    dummy.updateMatrix();
    stains.setMatrixAt(i, dummy.matrix);
  }
  group.add(stains);

  group.userData = { scrapCount: bi + ci + ti + gi + si + pi + spi };
  return group;
}

// Wasteland props: rocks (buried so they don't float), dead bushes, cacti, bones
export function buildWastelandProps(rng, heightFn, opts = {}) {
  const mats = MATS();
  const group = new THREE.Group();
  const dummy = new THREE.Object3D();

  const rocks = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), mats.rock, opts.rocks ?? 220);
  rocks.castShadow = rocks.receiveShadow = true;
  for (let i = 0; i < rocks.count; i++) {
    const a = rng.angle(), d = rng.range(20, 195);
    const x = Math.cos(a) * d, z = Math.sin(a) * d;
    const sy = rng.range(0.3, 1.4);
    dummy.position.set(x, heightFn(x, z) - sy * 0.35, z); // bury 35% so rocks sit IN the ground
    dummy.rotation.set(rng.range(0, 3), rng.range(0, 3), rng.range(0, 3));
    dummy.scale.set(rng.range(0.3, 2.2), sy, rng.range(0.3, 2.2));
    dummy.updateMatrix();
    rocks.setMatrixAt(i, dummy.matrix);
  }
  group.add(rocks);

  const bushes = new THREE.InstancedMesh(new THREE.ConeGeometry(0.7, 0.9, 6), mats.bush, opts.bushes ?? 160);
  for (let i = 0; i < bushes.count; i++) {
    const a = rng.angle(), d = rng.range(25, 190);
    const x = Math.cos(a) * d, z = Math.sin(a) * d;
    dummy.position.set(x, heightFn(x, z) + 0.3, z);
    dummy.rotation.set(rng.range(-0.2, 0.2), rng.range(0, 3), rng.range(-0.2, 0.2));
    dummy.scale.setScalar(rng.range(0.6, 1.8));
    dummy.updateMatrix();
    bushes.setMatrixAt(i, dummy.matrix);
  }
  group.add(bushes);

  const cacti = opts.cacti ?? 14;
  for (let i = 0; i < cacti; i++) {
    const a = rng.angle(), d = rng.range(60, 180);
    const x = Math.cos(a) * d, z = Math.sin(a) * d;
    const c = new THREE.Group();
    const h = rng.range(1.8, 3.2);
    c.add(cylMesh(0.22, 0.26, h, mats.cactus, 0, h / 2, 0, 8));
    if (rng.chance(0.7)) {
      const arm = cylMesh(0.14, 0.14, 0.9, mats.cactus, 0.5, h * 0.6, 0, 8);
      arm.rotation.z = Math.PI / 2; c.add(arm);
      c.add(cylMesh(0.13, 0.13, 0.8, mats.cactus, 0.9, h * 0.85, 0, 8));
    }
    c.position.set(x, heightFn(x, z), z);
    c.rotation.y = rng.range(0, 3);
    group.add(c);
  }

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
  const pts = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xe8d0a0, size: 0.14, transparent: true, opacity: 0.55, sizeAttenuation: true }));
  pts.userData.isDust = true;
  return pts;
}
