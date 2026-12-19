import * as THREE from 'three';

const std = (color, roughness = 0.85, metalness = 0.0, extra = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });

const phys = (color, roughness, metalness, extra = {}) =>
  new THREE.MeshPhysicalMaterial({ color, roughness, metalness, ...extra });

export function glassMaterial(color, opacity, extra = {}) {
  const mat = phys(color, 0.06, 0.0, {
    transparent: true,
    opacity,
    depthWrite: false,
    side: THREE.DoubleSide,
    envMapIntensity: 1.6,
    clearcoat: 1,
    clearcoatRoughness: 0.08,
    ...extra,
  });
  mat.userData.glass = true;
  return mat;
}

/**
 * Builds the full material set for a palette. Keys double as builder bucket
 * names, so geometry and materials stay in lockstep.
 */
export function createMaterials(palette) {
  const p = palette;

  const mats = {
    // structure / skin
    concrete: std(p.concrete, 0.94),
    concreteDark: std(p.concreteDark, 0.92),
    concreteShell: std(p.concrete, 0.9),
    ceiling: std(p.ceiling, 0.95),
    stone: std('#cfcbc1', 0.9),
    planter: std(p.concreteDark, 0.95),

    // timber
    wood: std(p.wood, 0.62),
    woodDark: std(p.woodDark, 0.58),
    woodShell: std(p.woodDark, 0.55),
    floorFinish: std(new THREE.Color(p.wood).lerp(new THREE.Color(p.ceiling), 0.58), 0.58),
    fabric: std(p.fabric, 0.95),
    fabricAlt: std(p.concreteDark, 0.95),

    // metal
    metal: std(p.metal, 0.35, 0.85),
    metalShell: std(p.metal, 0.4, 0.8),
    accent: std(p.accent, 0.55, 0.25),
    solar: std('#1b2430', 0.25, 0.6),

    // glazing
    glass: glassMaterial(p.glass, 0.17),
    glassDeep: glassMaterial(p.glass, 0.32, { color: new THREE.Color(p.glass).multiplyScalar(0.7) }),
    skylightGlass: glassMaterial(p.glass, 0.22, { color: new THREE.Color(p.glass).offsetHSL(0, 0, 0.05) }),

    // light
    glowWarm: std('#000000', 1, 0, { emissive: new THREE.Color('#ffbd76'), emissiveIntensity: 1.6 }),
    glowCool: std('#000000', 1, 0, { emissive: new THREE.Color('#ffe4bd'), emissiveIntensity: 1.3 }),

    // landscape / site
    foliageA: std(p.foliage, 0.95),
    foliageB: std(p.foliageAlt, 0.95),
    trunk: std('#5d4a38', 0.95),
    ground: std(p.ground, 0.98),
    paving: std(p.paving, 0.94),
    pavingDark: std(p.pavingDark, 0.92),
    water: phys(p.water, 0.06, 0.2, { transparent: true, opacity: 0.88, envMapIntensity: 1.2 }),
  };

  // Which materials dissolve when the cutaway switch is on.
  mats._shell = [
    'concreteShell', 'woodShell', 'metalShell', 'accent',
    'glass', 'glassDeep', 'skylightGlass', 'solar',
  ];
  mats._glow = ['glowWarm', 'glowCool'];

  for (const key of Object.keys(mats)) {
    if (key.startsWith('_')) continue;
    const m = mats[key];
    m.userData.baseOpacity = m.opacity;
    m.userData.baseTransparent = m.transparent;
    m.userData.baseDepthWrite = m.depthWrite;
  }

  return mats;
}
