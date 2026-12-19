import * as THREE from 'three';
import { buildSpec } from '../core/spec.js';
import { createMaterials } from './materials.js';
import { Builder } from './builder.js';
import { buildArchitecture } from './architecture.js';
import { buildSite } from './site.js';

/**
 * Builds a complete, self-contained library from a seed string.
 * Pure scene-graph work — no renderer needed, so it can be tested headlessly.
 */
export function buildWorld(seedInput) {
  const spec = buildSpec(seedInput);
  const mats = createMaterials(spec);
  const builder = new Builder(spec, mats);
  const arch = buildArchitecture(spec, builder);
  const built = builder.build();
  const site = buildSite(spec, mats);

  const world = new THREE.Group();
  world.name = `library:${spec.seed}`;
  world.add(builder.root);
  world.add(site.group);

  let floorArea = 0;
  if (spec.archetype === 'rotunda') {
    floorArea = Math.PI * spec.radius * spec.radius * spec.floors;
  } else if (arch.rects) {
    for (const r of arch.rects) floorArea += (r.x1 - r.x0) * (r.z1 - r.z0);
  }

  const booksMesh = builder.root.getObjectByName('books');
  const stats = {
    books: builder.bookCount,
    shelves: builder.shelfRuns,
    floorArea: Math.round(floorArea),
    height: +spec.totalHeight.toFixed(1),
    meshes: built,
    floors: spec.floors,
  };

  return { spec, mats, builder, arch, site, world, booksMesh, stats };
}

export function disposeWorld(built) {
  if (!built) return;
  built.world.traverse((obj) => {
    if (obj.geometry) obj.geometry.dispose();
    if (obj.isInstancedMesh) obj.dispose();
  });
  const seen = new Set();
  for (const mat of Object.values(built.mats)) {
    if (mat && mat.isMaterial && !seen.has(mat)) {
      seen.add(mat);
      mat.dispose();
    }
  }
  built.world.parent?.remove(built.world);
}
