// Builds a complete library (exterior + site + interior + books) for a design.

import * as THREE from 'three';
import { makeRng } from './rng.js';
import { GeoBuilder } from './geo.js';
import { createMaterials } from './materials.js';
import { buildMassing } from './exterior.js';
import { buildInterior } from './interior.js';

export function buildLibrary(design) {
  const rng = makeRng(design.seed + '::build');
  const materials = createMaterials(design);
  const B = new GeoBuilder();

  const meta = buildMassing(B, design, rng);
  const interior = buildInterior(B, design, rng, meta);

  const group = B.mergeAll(materials);

  // ---- books as one instanced mesh ----
  const count = interior.bookInst.length;
  if (count > 0) {
    const geo = new THREE.BoxGeometry(1, 1, 1);
    const mesh = new THREE.InstancedMesh(geo, materials.book.mat, count);
    mesh.name = 'books';
    for (let i = 0; i < count; i++) {
      const b = interior.bookInst[i];
      mesh.setMatrixAt(i, b.m);
      mesh.setColorAt(i, b.c);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    group.add(mesh);
    interior.bookInst.length = 0;
  }

  const fullMeta = {
    ...meta,
    ...interior,
    bookCount: count,
    design,
  };

  return { group, meta: fullMeta, materials };
}

/** Dispose every geometry + material owned by a library instance. */
export function disposeLibrary(lib) {
  if (!lib) return;
  lib.group.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
  });
  for (const key of Object.keys(lib.materials || {})) {
    const entry = lib.materials[key];
    if (entry && entry.mat) entry.mat.dispose();
  }
}
