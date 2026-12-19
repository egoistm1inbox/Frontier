import * as THREE from 'three';
import { woodTexture, concreteTexture, signageTexture } from './textures.js';

const std = (opts) => new THREE.MeshStandardMaterial(opts);

export function createMaterials(spec) {
  const p = spec.palette;
  const woodMap = woodTexture(p.wood);
  const woodDarkMap = woodTexture(p.woodDark);
  const concreteMap = concreteTexture(p.concrete);
  const concreteDarkMap = concreteTexture(p.concreteDark);

  const mats = {
    wood: std({ color: 0xffffff, map: woodMap, roughness: 0.62, metalness: 0.02 }),
    woodDark: std({ color: 0xffffff, map: woodDarkMap, roughness: 0.66, metalness: 0.02 }),
    concrete: std({ color: 0xffffff, map: concreteMap, roughness: 0.94, metalness: 0.0 }),
    concreteDark: std({ color: 0xffffff, map: concreteDarkMap, roughness: 0.95, metalness: 0.0 }),
    stone: std({ color: p.stone, roughness: 0.9, metalness: 0.0 }),
    metal: std({ color: p.metal, roughness: 0.38, metalness: 0.72 }),
    glass: new THREE.MeshPhysicalMaterial({
      color: p.glass,
      roughness: 0.06,
      metalness: 0.0,
      transparent: true,
      opacity: 0.22,
      side: THREE.FrontSide,
      envMapIntensity: 1.5,
      clearcoat: 1,
      clearcoatRoughness: 0.06,
      depthWrite: false,
    }),
    glassInner: new THREE.MeshPhysicalMaterial({
      color: p.glass,
      roughness: 0.04,
      metalness: 0.0,
      transparent: true,
      opacity: 0.14,
      side: THREE.DoubleSide,
      envMapIntensity: 1.2,
      depthWrite: false,
    }),
    paper: std({ color: 0xffffff, roughness: 0.85, metalness: 0.0 }),
    fabric: std({ color: p.fabric, roughness: 0.92, metalness: 0.0 }),
    greenery: std({ color: p.greenery, roughness: 0.86, metalness: 0.0 }),
    // White bases for anything that carries a per-instance colour.
    leaf: std({ color: 0xffffff, roughness: 0.86, metalness: 0.0 }),
    rug: std({ color: 0xffffff, roughness: 0.96, metalness: 0.0 }),
    ceramic: std({ color: p.concreteDark, roughness: 0.72, metalness: 0.0 }),
    emissive: std({
      color: 0xfff3dd,
      emissive: 0xffdfae,
      emissiveIntensity: 1.4,
      roughness: 0.55,
      metalness: 0.0,
    }),
    ground: std({ color: p.ground, roughness: 1, metalness: 0 }),
    plaza: std({ color: p.plaza, roughness: 0.92, metalness: 0.02 }),
    water: new THREE.MeshPhysicalMaterial({
      color: 0x2c3b3d,
      roughness: 0.08,
      metalness: 0.2,
      envMapIntensity: 1.4,
    }),
    trunk: std({ color: '#6a5340', roughness: 0.95, metalness: 0 }),
    foliage: std({ color: 0xffffff, roughness: 0.88, metalness: 0, flatShading: true }),
    accent: std({ color: p.accent, roughness: 0.6, metalness: 0.1 }),
  };

  // Shells (open cylinders) are seen from both sides.
  mats.concreteShell = mats.concrete.clone();
  mats.concreteShell.side = THREE.DoubleSide;
  mats.glassShell = mats.glass.clone();
  mats.glassShell.side = THREE.DoubleSide;
  mats.glassShell.userData.baseOpacity = mats.glassShell.opacity;

  const signTex = signageTexture(spec.name, spec.seed, p);
  if (signTex) {
    signTex.wrapS = THREE.ClampToEdgeWrapping;
    signTex.wrapT = THREE.ClampToEdgeWrapping;
    mats.sign = std({ color: 0xffffff, map: signTex, roughness: 0.6, metalness: 0.0, emissive: 0x221f18, emissiveIntensity: 0.25 });
  } else {
    mats.sign = std({ color: 0x1b1916, roughness: 0.6 });
  }

  for (const key of ['glass', 'glassInner', 'glassShell']) {
    mats[key].userData.baseOpacity = mats[key].opacity;
  }

  // Reflections are a seasoning, not a sauce.
  const envTune = {
    wood: 0.35,
    leaf: 0.25,
    rug: 0.25,
    woodDark: 0.35,
    concrete: 0.24,
    concreteDark: 0.24,
    concreteShell: 0.24,
    stone: 0.2,
    metal: 1.0,
    glass: 1.35,
    glassInner: 0.8,
    glassShell: 1.35,
    paper: 0.25,
    fabric: 0.3,
    greenery: 0.3,
    ceramic: 0.35,
    emissive: 0.05,
    ground: 0.18,
    plaza: 0.2,
    water: 1.15,
    trunk: 0.2,
    foliage: 0.25,
    accent: 0.4,
    sign: 0.3,
  };
  for (const [key, value] of Object.entries(envTune)) {
    if (mats[key]) mats[key].envMapIntensity = value;
  }

  // The landscape keeps its own materials: the building interior is section-cut
  // in the cutaway view, the plaza and its trees never are.
  mats.foliageSite = mats.foliage.clone();
  mats.trunkSite = mats.trunk.clone();
  mats.woodSite = mats.woodDark.clone();
  mats.metalSite = mats.metal.clone();
  mats.emissiveSite = mats.emissive.clone();

  for (const key of ['wood', 'woodDark', 'concrete', 'concreteDark', 'stone', 'metal', 'accent', 'paper', 'fabric', 'ceramic', 'emissive', 'foliage', 'trunk', 'glassInner', 'rug']) {
    if (mats[key]) mats[key].userData.baseSide = mats[key].side;
  }

  mats.clipTargets = [
    'wood', 'woodDark', 'concrete', 'concreteDark', 'stone', 'metal', 'accent',
    'paper', 'fabric', 'ceramic', 'emissive', 'foliage', 'trunk', 'glassInner', 'rug',
  ]
    .map((key) => mats[key])
    .filter(Boolean);

  return mats;
}

export function setGlassClarity(mats, opacityFactor) {
  for (const key of ['glass', 'glassInner', 'glassShell']) {
    const m = mats[key];
    if (m) m.opacity = m.userData.baseOpacity * opacityFactor;
  }
}
