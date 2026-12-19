import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// A geometry accumulator. We describe the building as thousands of simple
// boxes / cylinders and merge them per material at the end, which keeps draw
// calls in the low dozens instead of the thousands.

const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);
const UNIT_CYL = new THREE.CylinderGeometry(0.5, 0.5, 1, 12, 1, false);
const UNIT_CONE = new THREE.ConeGeometry(0.5, 1, 14, 1, true);
const UNIT_ICO = new THREE.IcosahedronGeometry(0.5, 1);
const UNIT_PLANE = new THREE.PlaneGeometry(1, 1);

const _m = new THREE.Matrix4();
const _p = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _e = new THREE.Euler();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);

const NO_CAST_DEFAULT = ['glass', 'glassDeep', 'skylightGlass', 'glowWarm', 'glowCool', 'water', 'lampGlass'];
const NO_RECEIVE_DEFAULT = ['glass', 'glassDeep', 'skylightGlass', 'glowWarm', 'glowCool', 'water'];

export class Builder {
  constructor() {
    this.buckets = new Map();
    this.tris = 0;
  }

  bucket(key) {
    let list = this.buckets.get(key);
    if (!list) {
      list = [];
      this.buckets.set(key, list);
    }
    return list;
  }

  add(key, base, matrix) {
    // normalize to non-indexed so every bucket can be merged in one pass
    const geo = base.index ? base.toNonIndexed() : base.clone();
    geo.applyMatrix4(matrix);
    this.bucket(key).push(geo);
    const idx = geo.index ? geo.index.count : geo.attributes.position.count;
    this.tris += idx / 3;
  }

  /** axis-aligned (or y-rotated) box. size in metres, position of centre */
  box(key, sx, sy, sz, x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0) {
    _p.set(x, y, z);
    _e.set(rx, ry, rz, 'YXZ');
    _q.setFromEuler(_e);
    _s.set(sx, sy, sz);
    _m.compose(_p, _q, _s);
    this.add(key, UNIT_BOX, _m);
  }

  /** box with an explicit quaternion */
  boxQ(key, sx, sy, sz, x, y, z, quat) {
    _p.set(x, y, z);
    _s.set(sx, sy, sz);
    _m.compose(_p, quat, _s);
    this.add(key, UNIT_BOX, _m);
  }

  /** box defined by centre + full rotation matrix (Matrix4) */
  boxMatrix(key, sx, sy, sz, matrix) {
    _m.copy(matrix);
    _m.scale(_s.set(sx, sy, sz));
    this.add(key, UNIT_BOX, _m);
  }

  cyl(key, radius, height, x, y, z, axis = 'y') {
    _p.set(x, y, z);
    if (axis === 'y') _q.identity();
    else if (axis === 'x') _q.setFromEuler(_e.set(0, 0, Math.PI / 2));
    else _q.setFromEuler(_e.set(Math.PI / 2, 0, 0));
    _s.set(radius * 2, height, radius * 2);
    _m.compose(_p, _q, _s);
    this.add(key, UNIT_CYL, _m);
  }

  cone(key, radius, height, x, y, z) {
    _p.set(x, y, z);
    _q.identity();
    _s.set(radius * 2, height, radius * 2);
    _m.compose(_p, _q, _s);
    this.add(key, UNIT_CONE, _m);
  }

  blob(key, radius, x, y, z, sx = 1, sy = 1, sz = 1) {
    _p.set(x, y, z);
    _q.setFromEuler(_e.set(0, (x * 3.1 + z * 1.7) % Math.PI, 0));
    _s.set(radius * 2 * sx, radius * 2 * sy, radius * 2 * sz);
    _m.compose(_p, _q, _s);
    this.add(key, UNIT_ICO, _m);
  }

  plane(key, w, d, x, y, z, ry = 0) {
    _p.set(x, y, z);
    _q.setFromEuler(_e.set(-Math.PI / 2, 0, ry, 'YXZ'));
    _s.set(w, d, 1);
    _m.compose(_p, _q, _s);
    this.add(key, UNIT_PLANE, _m);
  }

  /** a beam/rail from point a to point b, square section */
  bar(key, ax, ay, az, bx, by, bz, w = 0.05, h = 0.05) {
    _a.set(ax, ay, az);
    _b.set(bx, by, bz);
    _dir.subVectors(_b, _a);
    const len = _dir.length();
    if (len < 1e-5) return;
    _dir.multiplyScalar(1 / len);
    _q.setFromUnitVectors(_up, _dir);
    _p.addVectors(_a, _b).multiplyScalar(0.5);
    _s.set(w, len, h);
    _m.compose(_p, _q, _s);
    this.add(key, UNIT_BOX, _m);
  }

  build(materials, options = {}) {
    const noCast = options.noCast || NO_CAST_DEFAULT;
    const noReceive = options.noReceive || NO_RECEIVE_DEFAULT;
    const group = new THREE.Group();
    group.name = options.name || 'merged';

    for (const [key, list] of this.buckets) {
      if (!list.length) continue;
      const material = materials[key];
      if (!material) {
        console.warn(`[builder] missing material "${key}"`);
        list.forEach((g) => g.dispose());
        continue;
      }
      const merged = mergeGeometries(list, false);
      list.forEach((g) => g.dispose());
      if (!merged) continue;
      merged.computeBoundingSphere();
      const mesh = new THREE.Mesh(merged, material);
      mesh.name = key;
      mesh.castShadow = !noCast.includes(key) && !material.transparent;
      mesh.receiveShadow = !noReceive.includes(key);
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      group.add(mesh);
    }
    this.buckets.clear();
    return group;
  }
}
