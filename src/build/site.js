import * as THREE from 'three';
import { Rng } from '../core/rng.js';
import { Batch, UNIT_CYL, UNIT_ICO, UNIT_BOX } from './batches.js';

function tree(b, x, z, scale, rng) {
  const h = rng.float(3.6, 6.2) * scale;
  const trunkD = rng.float(0.22, 0.4) * scale;
  b.trunk.add(x, h * 0.45, z, trunkD, h * 0.9, trunkD, 0);
  b.trunk.add(x, h * 0.72, z, trunkD * 0.6, h * 0.5, trunkD * 0.6, rng.float(0, 1));
  const base = new THREE.Color(b.spec.palette.greenery);
  const blobs = rng.int(3, 5);
  for (let i = 0; i < blobs; i++) {
    const d = rng.float(1.5, 2.9) * scale;
    const c = base.clone().offsetHSL(rng.float(-0.03, 0.03), rng.float(-0.06, 0.06), rng.float(-0.1, 0.14));
    b.foliage.add(
      x + rng.float(-1.1, 1.1) * scale,
      h * 0.9 + rng.float(0.0, 1.5) * scale,
      z + rng.float(-1.1, 1.1) * scale,
      d,
      d * rng.float(0.7, 1.0),
      d,
      rng.float(0, 3),
      c,
    );
  }
}

export function buildSite(spec, mats) {
  const rng = new Rng(`frontier/site/${spec.seed}`);
  const group = new THREE.Group();
  group.name = 'site';

  const groundGeo = new THREE.CircleGeometry(260, 64);
  const ground = new THREE.Mesh(groundGeo, mats.ground);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.06;
  ground.receiveShadow = true;
  group.add(ground);

  const plaza = new THREE.Mesh(new THREE.CylinderGeometry(spec.plazaRadius, spec.plazaRadius + 0.6, 0.2, 96), mats.plaza);
  plaza.position.y = -0.1;
  plaza.receiveShadow = true;
  group.add(plaza);

  // Paving bands — thin rings that read as expansion joints.
  const bandMat = new THREE.MeshStandardMaterial({ color: spec.palette.concreteDark, roughness: 0.95 });
  for (let i = 1; i <= 3; i++) {
    const r = spec.plazaRadius * (0.3 + i * 0.18);
    const band = new THREE.Mesh(new THREE.RingGeometry(r, r + 0.16, 96), bandMat);
    band.rotation.x = -Math.PI / 2;
    band.position.y = 0.008;
    group.add(band);
  }

  // Approach path to the entrance (+z side).
  const pathLength = spec.plazaRadius + 12;
  const path = new THREE.Mesh(new THREE.PlaneGeometry(6.4, pathLength), mats.plaza);
  path.rotation.x = -Math.PI / 2;
  path.position.set(0, 0.012, pathLength / 2 - 2);
  path.receiveShadow = true;
  group.add(path);
  for (let i = 0; i < 14; i++) {
    const z = -2 + (i / 13) * pathLength;
    const joint = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 0.1), bandMat);
    joint.rotation.x = -Math.PI / 2;
    joint.position.set(0, 0.016, z);
    group.add(joint);
  }

  // Reflecting pool off to one side of the approach.
  const poolSide = rng.sign();
  const poolW = 13;
  const poolD = 5.4;
  const pool = new THREE.Group();
  const water = new THREE.Mesh(new THREE.PlaneGeometry(poolW, poolD), mats.water);
  water.rotation.x = -Math.PI / 2;
  water.position.y = 0.16;
  pool.add(water);
  // A stone kerb around the water, not a slab under it.
  const kerb = [
    [poolW + 1, 0.5, 0, -poolD / 2 - 0.25],
    [poolW + 1, 0.5, 0, poolD / 2 + 0.25],
    [0.5, poolD, -poolW / 2 - 0.25, 0],
    [0.5, poolD, poolW / 2 + 0.25, 0],
  ];
  for (const [w2, d2, x, z] of kerb) {
    const piece = new THREE.Mesh(new THREE.BoxGeometry(w2, 0.34, d2), mats.stone);
    piece.position.set(x, 0.03, z);
    piece.castShadow = true;
    piece.receiveShadow = true;
    pool.add(piece);
  }
  const bed = new THREE.Mesh(new THREE.BoxGeometry(poolW, 0.1, poolD), mats.stone);
  bed.position.y = 0.06;
  pool.add(bed);
  pool.position.set(poolSide * 13, 0, spec.d / 2 + 12);
  group.add(pool);

  const trunkB = new Batch(UNIT_CYL, mats.trunkSite ?? mats.trunk, { name: 'trunks' });
  const leafB = new Batch(UNIT_ICO, mats.foliageSite ?? mats.foliage, { name: 'foliage' });
  const wrapper = { spec, trunk: trunkB, foliage: leafB };

  // Trees ring the plaza, keeping the approach and the building clear.
  const builtR = spec.archetype === 'rotunda' ? spec.radius : Math.max(spec.w, spec.d) / 2;
  let placed = 0;
  let guard = 0;
  while (placed < spec.treeCount && guard < 400) {
    guard++;
    const angle = rng.float(-Math.PI * 0.92, Math.PI * 0.92);
    const r = rng.float(builtR + 5, spec.plazaRadius - 2.5);
    const x = Math.sin(angle) * r;
    const z = Math.cos(angle) * r;
    if (Math.abs(x) < 7 && z > builtR - 2) continue; // approach
    if (Math.hypot(x - pool.position.x, z - pool.position.z) < 9) continue;
    tree(wrapper, x, z, rng.float(0.85, 1.35), rng);
    placed++;
  }
  for (const batch of [trunkB, leafB]) {
    const mesh = batch.build();
    if (mesh) {
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      group.add(mesh);
    }
  }

  // Benches along the plaza edge.
  const benchB = new Batch(UNIT_BOX, mats.woodSite ?? mats.woodDark, { name: 'plaza-benches' });
  const benchLegs = new Batch(UNIT_BOX, mats.metalSite ?? mats.metal, { name: 'plaza-bench-legs' });
  const benches = rng.int(4, 7);
  for (let i = 0; i < benches; i++) {
    const a = (i / benches) * Math.PI * 2 + rng.float(-0.2, 0.2);
    const r = spec.plazaRadius - 3.2;
    const x = Math.sin(a) * r;
    const z = Math.cos(a) * r;
    if (Math.abs(x) < 6.5 && z > 0) continue;
    const ry = a;
    const f = {
      x: (lx, lz) => x + lx * Math.cos(ry) + lz * Math.sin(ry),
      z: (lx, lz) => z - lx * Math.sin(ry) + lz * Math.cos(ry),
    };
    for (let k = 0; k < 3; k++) benchB.add(f.x(0, (k - 1) * 0.17), 0.46, f.z(0, (k - 1) * 0.17), 2.4, 0.06, 0.14, ry);
    for (const lx of [-0.95, 0.95]) benchLegs.add(f.x(lx, 0), 0.22, f.z(lx, 0), 0.07, 0.44, 0.5, ry);
  }

  // Plaza lighting columns — they switch on at dusk.
  const poleB = new Batch(UNIT_CYL, mats.metalSite ?? mats.metal, { name: 'light-poles' });
  const lampB = new Batch(UNIT_CYL, mats.emissiveSite ?? mats.emissive, { name: 'plaza-lamps', castShadow: false });
  const columns = rng.int(6, 9);
  for (let i = 0; i < columns; i++) {
    const a = (i / columns) * Math.PI * 2 + 0.3;
    const r = spec.plazaRadius * rng.float(0.62, 0.78);
    const x = Math.sin(a) * r;
    const z = Math.cos(a) * r;
    if (Math.hypot(x, z) < builtR + 4) continue;
    const h = rng.float(3.2, 4.6);
    poleB.add(x, h / 2, z, 0.12, h, 0.12, 0);
    lampB.add(x, h + 0.16, z, 0.34, 0.32, 0.34, 0);
  }

  for (const batch of [benchB, benchLegs, poleB, lampB]) {
    const mesh = batch.build();
    if (mesh) {
      mesh.castShadow = batch !== lampB;
      mesh.receiveShadow = true;
      group.add(mesh);
    }
  }

  return { group, plazaRadius: spec.plazaRadius };
}
