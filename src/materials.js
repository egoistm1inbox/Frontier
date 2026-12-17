// Central material library. Colors are authored bright/neutral here and
// tinted toward soot as destruction rises (see tintForDamage).

import * as THREE from 'three';

export function createMaterials() {
  const M = {};

  M.concrete = new THREE.MeshStandardMaterial({
    color: '#c9c5bd', roughness: 0.92, metalness: 0.02,
  });

  M.spandrel = new THREE.MeshStandardMaterial({
    color: '#ffffff', roughness: 0.5, metalness: 0.45,
  });

  M.glass = new THREE.MeshStandardMaterial({
    color: '#ffffff', roughness: 0.06, metalness: 0.25,
    transparent: true, opacity: 0.34, depthWrite: true,
    envMapIntensity: 1.6, side: THREE.DoubleSide,
  });

  M.metal = new THREE.MeshStandardMaterial({
    color: '#ffffff', roughness: 0.35, metalness: 0.8, envMapIntensity: 1.1,
  });

  M.white = new THREE.MeshStandardMaterial({
    color: '#ffffff', roughness: 0.7, metalness: 0.05,
  });

  M.accent = new THREE.MeshStandardMaterial({
    color: '#ffffff', roughness: 0.6, metalness: 0.1,
  });

  M.dark = new THREE.MeshStandardMaterial({
    color: '#2b3036', roughness: 0.85, metalness: 0.1,
  });

  M.soil = new THREE.MeshStandardMaterial({
    color: '#8a7a5f', roughness: 1, metalness: 0,
  });

  M.rebar = new THREE.MeshStandardMaterial({
    color: '#9a5b38', roughness: 0.75, metalness: 0.55,
  });

  M.pipe = new THREE.MeshStandardMaterial({
    color: '#ffffff', roughness: 0.4, metalness: 0.5,
  });

  M.rubble = new THREE.MeshStandardMaterial({
    color: '#b0aaa0', roughness: 0.98, metalness: 0,
  });

  M.light = new THREE.MeshStandardMaterial({
    color: '#fff6e2', emissive: '#ffe9bd', emissiveIntensity: 1.4,
    roughness: 0.4, metalness: 0,
  });

  M.bark = new THREE.MeshStandardMaterial({
    color: '#6b5540', roughness: 1, metalness: 0,
  });

  M.foliage = new THREE.MeshStandardMaterial({
    color: '#6f9455', roughness: 1, metalness: 0,
  });

  // --- static world materials ---
  M.ground = new THREE.MeshStandardMaterial({ color: '#6e7a60', roughness: 1, metalness: 0 });
  M.road = new THREE.MeshStandardMaterial({ color: '#34373b', roughness: 0.95, metalness: 0 });
  M.roadPaint = new THREE.MeshStandardMaterial({ color: '#cfd2d4', roughness: 0.8, metalness: 0 });
  M.sidewalk = new THREE.MeshStandardMaterial({ color: '#9b9a95', roughness: 0.95, metalness: 0 });
  M.parkGrass = new THREE.MeshStandardMaterial({ color: '#5f8550', roughness: 1, metalness: 0 });
  M.plaza = new THREE.MeshStandardMaterial({ color: '#b4b1a8', roughness: 0.9, metalness: 0 });
  M.crater = new THREE.MeshStandardMaterial({ color: '#191715', roughness: 1, metalness: 0 });

  M.cloud = new THREE.MeshStandardMaterial({
    color: '#26221f', roughness: 1, metalness: 0,
    transparent: true, opacity: 0, emissive: '#c2551d', emissiveIntensity: 0.35,
    depthWrite: false,
  });

  M.ash = new THREE.PointsMaterial({
    color: '#c9b8a6', size: 0.4, sizeAttenuation: true,
    transparent: true, opacity: 0, depthWrite: false,
  });

  // Base colors for damage tinting (concrete family + greens + glass).
  M._base = new Map();
  for (const k of ['concrete', 'rubble', 'ground', 'sidewalk', 'parkGrass', 'foliage', 'road', 'white', 'soil']) {
    M._base.set(k, M[k].color.clone());
  }
  M._baseGlassOpacity = M.glass.opacity;

  return M;
}

const _soot = new THREE.Color('#4a443e');
const _ashGreen = new THREE.Color('#6b6450');
const _dustGlass = new THREE.Color('#9a938a');

/** Lerp material colors toward post-nuclear soot. damage: 0..1 */
export function tintForDamage(M, damage) {
  for (const [k, base] of M._base) {
    const target = k === 'parkGrass' || k === 'foliage' || k === 'ground' ? _ashGreen : _soot;
    M[k].color.copy(base).lerp(target, damage * (k === 'foliage' ? 0.95 : 0.75));
  }
  M.glass.opacity = M._baseGlassOpacity + damage * 0.28;
  M.glass.color.set('#ffffff').lerp(_dustGlass, damage * 0.7);
  M.cloud.emissiveIntensity = 0.35 * (1 - damage * 0.75);
}
