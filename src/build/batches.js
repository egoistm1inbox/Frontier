import * as THREE from 'three';

export const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);
export const UNIT_CYL = new THREE.CylinderGeometry(0.5, 0.5, 1, 20);
export const UNIT_ICO = new THREE.IcosahedronGeometry(0.5, 1);
const WHITE = new THREE.Color(0xffffff);

/**
 * Collects transforms and bakes them into a single InstancedMesh.
 * Keeps draw calls low even with thousands of books on the shelves.
 */
export class Batch {
  constructor(geometry, material, { name = 'batch', castShadow = true, receiveShadow = true } = {}) {
    this.geometry = geometry;
    this.material = material;
    this.name = name;
    this.castShadow = castShadow;
    this.receiveShadow = receiveShadow;
    this.items = [];
    this.hasColor = false;
    this._dummy = new THREE.Object3D();
  }

  get count() {
    return this.items.length;
  }

  add(x, y, z, sx = 1, sy = 1, sz = 1, ry = 0, color = null, rx = 0, rz = 0) {
    const d = this._dummy;
    d.position.set(x, y, z);
    d.rotation.set(rx, ry, rz, 'YXZ');
    d.scale.set(sx, sy, sz);
    d.updateMatrix();
    this.items.push({ m: d.matrix.clone(), c: color ? new THREE.Color(color) : null });
    if (color) this.hasColor = true;
    return this.items.length - 1;
  }

  build() {
    const n = this.items.length;
    if (n === 0) return null;
    const mesh = new THREE.InstancedMesh(this.geometry, this.material, n);
    mesh.name = this.name;
    mesh.castShadow = this.castShadow;
    mesh.receiveShadow = this.receiveShadow;
    for (let i = 0; i < n; i++) {
      mesh.setMatrixAt(i, this.items[i].m);
      if (this.hasColor) mesh.setColorAt(i, this.items[i].c || WHITE);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere?.();
    mesh.userData.batch = this;
    return mesh;
  }
}
