// FallingTrees.js — dead trees that fall across the road, with BAKED fractures.
//
// Five pre-authored tree variants ( proportions / fracture point / branch plan
// are baked per variant, not randomized per spawn beyond jitter). Each tree is
// built in two pieces along its fracture point: lower trunk (with a pale fresh-
// fracture cap) and an upper section (cap underneath, branches on top). A tree
// stands by the road until the vehicle closes in, trembles (warning), then tips
// over; mid-fall, at the baked fracture angle, the upper section separates and
// crashes down on its own. Landed trunks are solid capsule colliders in the
// same solver the roots use. Future C++ mirror: FallingTreeComponent with the
// variant table baked as data.

import * as THREE from 'three';

// The 5 baked variants. fractureAt: height fraction of the break (null = intact).
export const TREE_VARIANTS = [
  { name: 'classic',  height: 15.5, baseR: 0.46, fractureAt: 0.55, branches: 6, bark: 0x6f563c },
  { name: 'stump',    height: 11.5, baseR: 0.58, fractureAt: 0.42, branches: 5, bark: 0x7a5f40 },
  { name: 'branchy',  height: 13.5, baseR: 0.40, fractureAt: 0.62, branches: 9, bark: 0x655036 },
  { name: 'intact',   height: 14.5, baseR: 0.42, fractureAt: null, branches: 6, bark: 0x74603f },
  { name: 'skinny',   height: 17.0, baseR: 0.34, fractureAt: 0.50, branches: 5, bark: 0x5f4a33 },
];
const FRACTURE_ANGLE = 0.62;   // [rad from vertical] the baked break lets go
const MAX_ANGLE = 1.53;        // ~88 degrees: flat on the road

const fractureMat = new THREE.MeshStandardMaterial({ color: 0xd8b083, roughness: 0.9 });

function smallRng(seed) {
  let a = seed >>> 0 || 1;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function trunkMesh(rBottom, rTop, len, mat) {
  const geo = new THREE.CylinderGeometry(rTop, rBottom, len, 8, 1);
  geo.translate(0, len / 2, 0);
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}

function capMesh(r, facingUp) {
  const geo = new THREE.CircleGeometry(r, 10);
  const m = new THREE.Mesh(geo, fractureMat);
  m.rotation.x = facingUp ? -Math.PI / 2 : Math.PI / 2;
  return m;
}

// Build one tree. Returns { rig, upper|null, upperLen, variant } — rig tips as one;
// `upper` (if the variant fractures) is the pre-split top section, parented to rig
// at the fracture height so it can be detached mid-fall with scene.attach().
function buildTree(variant, seed) {
  const rng = smallRng(seed);
  const mat = new THREE.MeshStandardMaterial({ color: variant.bark, roughness: 0.95 });
  const rig = new THREE.Group();
  const H = variant.height * (0.92 + rng() * 0.16);
  const fracH = variant.fractureAt ? H * variant.fractureAt : H * 0.999;
  const rAt = (f) => variant.baseR * (1 - f * 0.62);   // trunk radius at height fraction

  const lower = trunkMesh(variant.baseR, rAt(variant.fractureAt ?? 1), fracH, mat);
  rig.add(lower);
  // root flare stubs at the butt
  for (let i = 0; i < 4; i++) {
    const stub = trunkMesh(variant.baseR * 0.34, variant.baseR * 0.10, 0.9 + rng() * 0.5, mat);
    const a = (i / 4) * Math.PI * 2 + rng() * 0.7;
    stub.position.set(Math.cos(a) * variant.baseR * 0.5, -0.08, Math.sin(a) * variant.baseR * 0.5);
    stub.rotation.set(Math.sin(a) * 0.9, 0, -Math.cos(a) * 0.9);
    rig.add(stub);
  }

  let upper = null, upperLen = 0;
  if (variant.fractureAt) {
    upperLen = H - fracH;
    upper = new THREE.Group();
    upper.position.y = fracH;
    upper.add(trunkMesh(rAt(variant.fractureAt), 0.055, upperLen, mat));
    const capTop = capMesh(rAt(variant.fractureAt) * 0.98, true);   // on top of lower stump
    capTop.position.y = fracH + 0.01;
    rig.add(capTop);
    const capBottom = capMesh(rAt(variant.fractureAt) * 0.98, false); // underside of the falling top
    capBottom.position.y = -0.01;
    upper.add(capBottom);
    rig.add(upper);
  } else {
    upperLen = 0;
    // intact: branches attach straight to the rig's upper trunk (already in `lower`)
  }

  // Dead branches (bare, Deadwood-style) on the top section.
  const branchParent = upper || rig;
  const branchBaseY = upper ? 0 : H * 0.52;   // intact: branches live in the top half
  const topLen = upper ? upperLen : H * 0.45;
  const branchMat = new THREE.MeshStandardMaterial({ color: 0x8a7a63, roughness: 0.95 });
  for (let i = 0; i < variant.branches; i++) {
    const bl = (1.4 + rng() * 2.2) * (variant.name === 'branchy' ? 1.25 : 1.0);
    const br = trunkMesh(0.085, 0.02, bl, branchMat);
    const y = branchBaseY + topLen * (0.25 + rng() * 0.7);
    const a = rng() * Math.PI * 2;
    br.position.set(0, y, 0);
    br.rotation.set(Math.cos(a) * (0.7 + rng() * 0.5), 0, Math.sin(a) * (0.7 + rng() * 0.5));
    branchParent.add(br);
  }

  // slight per-tree character: initial lean (also its favoured fall bias)
  return { rig, upper, upperLen, variant, height: H, fracH };
}

class FallingTree {
  constructor(scene, variant, variantIndex, x, z, fallDir, seed) {
    const built = buildTree(variant, seed);
    this.variant = variant;
    this.variantIndex = variantIndex;
    this.height = built.height;
    this.fracH = built.fracH;
    this.upperLen = built.upperLen;
    this.upper = built.upper;
    this.split = false;
    this.upperFallT = 0;
    this.upperBaseQuat = null;
    this.scene = scene;
    this.rig = built.rig;
    this.rig.position.set(x, 0, z);
    scene.add(this.rig);
    this.x = x; this.z = z;
    this.fallDir = fallDir;   // unit {x,z}: the way the crown crashes
    // rotation axis: tipping +Y toward fallDir = rotate about the (up x fallDir) axis
    this.axis = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(fallDir.x, 0, fallDir.z)).normalize();
    if (this.axis.lengthSq() < 0.1) this.axis.set(0, 0, 1);
    this.state = 'standing';  // standing -> warning -> falling -> landed
    this.angle = 0.035;       // slight baked lean
    this.warnT = 0;
    this.fallT = 0;
    this.landedFired = false;
    this.phase = seed * 0.37;
    this.applyAngle();
  }

  applyAngle() {
    this.rig.quaternion.setFromAxisAngle(this.axis, this.angle);
  }

  // distance at which the fall triggers: fast cars get earlier drama
  triggerDist(car) { return Math.max(34, Math.min(56, 30 + Math.abs(car.speed) * 1.15)); }

  update(dt, car, tNow) {
    const dist = Math.hypot(car.x - this.x, car.z - this.z);
    if (this.state === 'standing') {
      this.angle = 0.035 + Math.sin(tNow * 0.6 + this.phase) * 0.004;   // idle sway
      this.applyAngle();
      if (dist < this.triggerDist(car)) { this.state = 'warning'; this.warnT = 0; }
      return;
    }
    if (this.state === 'warning') {
      this.warnT += dt;
      const k = this.warnT / 0.85;
      // creak-and-shudder: lean a little further, trembling harder as it goes
      this.angle = 0.035 + k * 0.075 + Math.sin(this.warnT * 42) * 0.006 * k;
      this.applyAngle();
      if (k >= 1) { this.state = 'falling'; this.fallT = 0; }
      return;
    }
    if (this.state === 'falling') {
      this.fallT += dt / 1.5;
      const t = Math.min(1, this.fallT);
      this.angle = MAX_ANGLE * t * t;                                  // accelerating tip-over
      this.applyAngle();
      // baked fracture lets go mid-fall
      if (this.upper && !this.split && this.angle > FRACTURE_ANGLE) {
        this.split = true;
        this.scene.attach(this.upper);                                 // keep world transform, now independent
        this.upperBaseQuat = this.upper.quaternion.clone();
        this.upperBasePos = this.upper.position.clone();
      }
      if (t >= 1) {
        this.state = 'landed';
        if (!this.landedFired) { this.landedFired = true; this.onLanded && this.onLanded(dist); }
      }
    }
    // detached top keeps crashing after the split (faster, sliding forward)
    if (this.split && this.upperFallT < 1) {
      this.upperFallT = Math.min(1, this.upperFallT + dt / 0.8);
      const extra = (1.62 - FRACTURE_ANGLE) * (1 - Math.pow(1 - this.upperFallT, 2));
      const q = new THREE.Quaternion().setFromAxisAngle(this.axis, extra);
      this.upper.quaternion.copy(q).multiply(this.upperBaseQuat);
      this.upper.position.copy(this.upperBasePos)
        .addScaledVector(new THREE.Vector3(this.fallDir.x, 0, this.fallDir.z), this.upperFallT * 1.1);
      this.upper.position.y = Math.max(0.25, this.upperBasePos.y - this.upperFallT * this.upperBasePos.y * 0.82);
    }
  }

  // Solid capsules for the solver once the trunk is low enough to matter.
  collectColliders(out) {
    if (this.state !== 'landed' && !(this.state === 'falling' && this.angle > 0.95)) return;
    const reach = Math.sin(Math.min(this.angle, MAX_ANGLE));
    const r = this.variant.baseR * 0.95;
    if (!this.split) {
      out.push({
        x1: this.x + this.fallDir.x * 0.4, z1: this.z + this.fallDir.z * 0.4,
        x2: this.x + this.fallDir.x * this.height * reach * 0.94,
        z2: this.z + this.fallDir.z * this.height * reach * 0.94,
        r, thin: false, root: null, strand: null,
      });
    } else {
      // stump-side piece + separated top lying further along the fall line
      const stumpReach = this.fracH * reach;
      out.push({
        x1: this.x + this.fallDir.x * 0.4, z1: this.z + this.fallDir.z * 0.4,
        x2: this.x + this.fallDir.x * stumpReach * 0.94, z2: this.z + this.fallDir.z * stumpReach * 0.94,
        r, thin: false, root: null, strand: null,
      });
      const ux = this.upper ? this.upper.position.x : this.x;
      const uz = this.upper ? this.upper.position.z : this.z;
      out.push({
        x1: ux, z1: uz,
        x2: ux + this.fallDir.x * this.upperLen * 0.92, z2: uz + this.fallDir.z * this.upperLen * 0.92,
        r: r * 0.8, thin: false, root: null, strand: null,
      });
    }
  }

  dispose(scene) {
    scene.remove(this.rig);
    if (this.split && this.upper) scene.remove(this.upper);
    this.rig.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    if (this.split && this.upper) this.upper.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
  }
}

export class TreeField {
  constructor(scene) {
    this.scene = scene;
    this.trees = [];
    this.counter = 1000;
    this.landedCount = 0;
    this.onLand = null;         // (distToCar) => void, set by game glue
  }

  spawn(x, z, fallDir, variantIndex = -1) {
    const vi = variantIndex >= 0 ? variantIndex % TREE_VARIANTS.length
      : (this.counter >> 4) % TREE_VARIANTS.length;
    const tree = new FallingTree(this.scene, TREE_VARIANTS[vi], vi, x, z, fallDir, this.counter += 7717);
    tree.onLanded = (dist) => { this.landedCount++; if (this.onLand) this.onLand(dist); };
    this.trees.push(tree);
    return tree;
  }

  update(dt, car) {
    const t = performance.now() / 1000;
    for (let i = this.trees.length - 1; i >= 0; i--) {
      const tr = this.trees[i];
      tr.update(dt, car, t);
      if (tr.z > car.z + 48) {   // behind the car: recycle
        tr.dispose(this.scene);
        this.trees.splice(i, 1);
      }
    }
  }

  collectColliders(out) {
    for (const tr of this.trees) tr.collectColliders(out);
    return out;
  }

  get count() { return this.trees.length; }
}
