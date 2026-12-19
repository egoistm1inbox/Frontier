// Per-library material set, derived from the design palette.
// Each entry: { mat: THREE.Material, shadow: 'both' | 'receive' | 'none' }

import * as THREE from 'three';
import { shade } from './geo.js';

export function createMaterials(design) {
  const p = design.palette;
  const M = {};

  const add = (name, params, shadow = 'both') => {
    M[name] = { mat: new THREE.MeshStandardMaterial(params), shadow };
  };

  add('concrete', { color: p.concrete, roughness: 0.92, metalness: 0.02 });
  add('accent', { color: p.accent, roughness: 0.68, metalness: 0.04 });
  add('metal', { color: p.metal, roughness: 0.42, metalness: 0.78 });
  add('wood', { color: p.wood, roughness: 0.72, metalness: 0.0 });
  add('woodDark', { color: shade(p.wood, -0.22), roughness: 0.78 });
  add('floor', {
    color: design.floorIsWood ? p.floor : shade(p.paving, 0.18),
    roughness: design.floorIsWood ? 0.62 : 0.5,
    metalness: 0.02,
  });
  add('floorUp', {
    color: design.floorIsWood ? p.floorUpper : shade(p.paving, 0.12),
    roughness: 0.6,
  });
  add('ceiling', { color: '#f1efe9', roughness: 0.95 });
  add('fabric', { color: p.fabric, roughness: 0.95 });
  add('rug', { color: design.rugColor, roughness: 1.0 });
  add('denim', { color: '#3c4250', roughness: 0.95 });

  add('grass', { color: p.grass, roughness: 1.0 }, 'receive');
  add('paving', { color: p.paving, roughness: 0.94 }, 'receive');
  add('pavingLine', { color: shade(p.paving, -0.14), roughness: 0.9 }, 'receive');

  add('trunk', { color: '#6b4f36', roughness: 1.0 });
  add('soil', { color: '#4a3a2a', roughness: 1.0 });
  add('leaf1', { color: design.leaf1, roughness: 1.0 });
  add('leaf2', { color: design.leaf2, roughness: 1.0 });
  add('leaf3', { color: design.leaf3, roughness: 1.0 });

  const glassParams = {
    color: p.glass,
    roughness: 0.07,
    metalness: 0.12,
    transparent: true,
    opacity: 0.3,
    depthWrite: false,
    side: THREE.DoubleSide,
    emissive: new THREE.Color('#ffd9a0'),
    emissiveIntensity: 0.0,
  };
  add('glass', { ...glassParams }, 'none');
  add('glassRail', { ...glassParams, opacity: 0.22, roughness: 0.04 }, 'none');

  add('fixture', {
    color: '#f6f4ee', roughness: 0.5,
    emissive: new THREE.Color('#fff1d8'), emissiveIntensity: 0.3,
  }, 'none');
  add('lamp', {
    color: '#e8e6e0', roughness: 0.5,
    emissive: new THREE.Color('#ffe6b8'), emissiveIntensity: 0.3,
  }, 'none');
  add('screen', {
    color: '#0b0d10', roughness: 0.3,
    emissive: new THREE.Color('#2a4158'), emissiveIntensity: 0.4,
  }, 'none');

  // books: white base multiplied by per-instance colour
  add('book', { color: '#ffffff', roughness: 0.72, metalness: 0.0 }, 'none');

  // people
  design.personColors.forEach((c, i) => add('p' + i, { color: c, roughness: 0.9 }));
  ['#e8c39e', '#d9a878', '#8a5a3c', '#6b4226'].forEach((c, i) =>
    add('skin' + i, { color: c, roughness: 0.85 })
  );

  M.default = M.concrete;
  return M;
}
