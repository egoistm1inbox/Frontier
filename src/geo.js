// Geometry helpers: matrix constructors + a bucketed geometry builder that
// merges thousands of primitives into a handful of draw calls.
//
// Bucket keys are "material#tag" where tag controls cutaway visibility:
//   shell - always visible
//   roof  - roof decks / canopies / interior ceilings (hidden in cutaway)
//   upper - masses stacked above the main hall (hidden in cutaway)
//   cut   - main south façade (hidden in cutaway)

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** Translation + rotation(YXZ) + scale matrix. */
export function M(x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  const m = new THREE.Matrix4();
  m.compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')),
    new THREE.Vector3(sx, sy, sz)
  );
  return m;
}

/** Matrix product a * b. */
export function MM(a, b) {
  return new THREE.Matrix4().multiplyMatrices(a, b);
}

/** Matrix whose +Z axis points along `dir` (used for sloped rails etc.). */
export function MDir(x, y, z, dir, sx = 1, sy = 1, sz = 1) {
  const q = new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(0, 0, 1),
    dir.clone().normalize()
  );
  return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(sx, sy, sz));
}

/** Lighten (amt>0) or darken (amt<0) a hex color, returns hex string. */
export function shade(hex, amt) {
  const c = new THREE.Color(hex);
  if (amt > 0) c.lerp(new THREE.Color(0xffffff), Math.min(1, amt));
  else c.lerp(new THREE.Color(0x000000), Math.min(1, -amt));
  return '#' + c.getHexString();
}

export class GeoBuilder {
  constructor() {
    this.buckets = new Map();
  }

  _list(key) {
    let l = this.buckets.get(key);
    if (!l) {
      l = [];
      this.buckets.set(key, l);
    }
    return l;
  }

  /** Add a geometry transformed by `matrix` into bucket `key`. */
  add(key, geo, matrix) {
    if (matrix) geo.applyMatrix4(matrix);
    this._list(key).push(geo.index ? geo.toNonIndexed() : geo);
  }

  box(key, w, h, d, matrix) {
    this.add(key, new THREE.BoxGeometry(w, h, d), matrix);
  }

  cyl(key, rt, rb, h, seg, matrix) {
    this.add(key, new THREE.CylinderGeometry(rt, rb, h, seg), matrix);
  }

  sph(key, r, detail, matrix) {
    this.add(key, new THREE.IcosahedronGeometry(r, detail), matrix);
  }

  torus(key, r, tube, radial, tubular, arc, matrix) {
    this.add(key, new THREE.TorusGeometry(r, tube, radial, tubular, arc), matrix);
  }

  /**
   * Merge every bucket into meshes. `materials` maps material name ->
   * { mat: THREE.Material, shadow: 'both' | 'receive' | 'none' }.
   */
  mergeAll(materials) {
    const group = new THREE.Group();
    for (const [key, geos] of this.buckets) {
      if (!geos.length) continue;
      const [matName, tag = 'shell'] = key.split('#');
      const entry = materials[matName] || materials.default;
      if (!entry) {
        console.warn('[GeoBuilder] missing material:', matName);
        continue;
      }
      let merged = null;
      try {
        merged = mergeGeometries(geos, false);
      } catch (err) {
        console.warn('[GeoBuilder] merge failed for', key, err);
      }
      if (!merged) continue;

      const mesh = new THREE.Mesh(merged, entry.mat);
      mesh.name = key;
      const shadow = entry.shadow || 'both';
      mesh.castShadow = shadow === 'both';
      mesh.receiveShadow = shadow !== 'none';
      group.add(mesh);

      for (const g of geos) g.dispose();
    }
    this.buckets.clear();
    return group;
  }
}
