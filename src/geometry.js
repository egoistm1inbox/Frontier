// Reusable procedural geometries for building systems.
// All are built once at canonical sizes and shared across instances.

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Rng } from './rng.js';

// --- helpers ---------------------------------------------------------------

export function mergeAll(geoms) {
  const parts = geoms.map((g) => (g.index ? g.toNonIndexed() : g));
  const merged = mergeGeometries(parts, false);
  for (const g of parts) if (g !== geoms[parts.indexOf(g)]) g.dispose();
  return merged;
}

/** Unit box — every plain rectangular element is an instance of this. */
export const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);

/** Thin open cylinder bar (rebar), base at y=0. */
function barGeo(r, h, seg = 5) {
  const g = new THREE.CylinderGeometry(r, r, h, seg, 1, true);
  g.translate(0, h / 2, 0);
  return g;
}

// --- rebar -----------------------------------------------------------------

/**
 * Reinforcement cage for a column: 4 vertical bars + hoop ties.
 * Canonical height 3.35 (scaled on Y per floor), section ~0.5.
 */
export function columnCageGeo() {
  const size = 0.5;
  const off = size / 2 - 0.055;
  const h = 3.35;
  const parts = [];
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      parts.push(barGeo(0.019, h, 5).translate(sx * off, 0, sz * off));
    }
  }
  const hoopR = off + 0.03;
  const nTies = 8;
  for (let i = 0; i < nTies; i++) {
    const y = 0.16 + (i * (h - 0.32)) / (nTies - 1);
    const tie = new THREE.CylinderGeometry(hoopR, hoopR, 0.035, 6, 1, true);
    tie.scale(1, 1, 0.82); // slightly rectangular hoop
    tie.translate(0, y, 0);
    parts.push(tie);
  }
  return mergeAll(parts);
}

/** Horizontal cage segment (grade beams / foundation ties), length 3. */
export function gradeCageGeo() {
  const L = 3, off = 0.18;
  const parts = [];
  for (const sy of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const b = new THREE.CylinderGeometry(0.017, 0.017, L, 5, 1, true);
      b.rotateZ(Math.PI / 2);
      b.translate(0, sy * off, sz * off);
      parts.push(b);
    }
  }
  const n = 7;
  for (let i = 0; i < n; i++) {
    const x = -L / 2 + 0.25 + (i * (L - 0.5)) / (n - 1);
    const tie = new THREE.BoxGeometry(0.03, off * 2 + 0.08, off * 2 + 0.08);
    tie.translate(x, 0, 0);
    parts.push(tie);
  }
  return mergeAll(parts);
}

/** Rebar mat for footings (uniform-scaled with the footing). */
export function footingMatGeo() {
  const parts = [];
  const n = 6, s = 1.3;
  for (let i = 0; i < n; i++) {
    const o = -s / 2 + (i * s) / (n - 1);
    const bx = new THREE.BoxGeometry(s + 0.1, 0.026, 0.026);
    parts.push(bx.translate(0, 0, o));
    const bz = new THREE.BoxGeometry(0.026, 0.026, s + 0.1);
    parts.push(bz.translate(o, 0, 0));
  }
  const m = mergeAll(parts);
  m.translate(0, 0.02, 0);
  return m;
}

/** Three parallel bars running along X, length 1, base at y=0. */
export function edgeStripXGeo() {
  const parts = [];
  for (const o of [0, 0.11, 0.22]) {
    const b = new THREE.CylinderGeometry(0.016, 0.016, 1, 5, 1, true);
    b.rotateZ(Math.PI / 2);
    b.translate(0, o, 0);
    parts.push(b);
  }
  return mergeAll(parts);
}

/** Same along Z. */
export function edgeStripZGeo() {
  const parts = [];
  for (const o of [0, 0.11, 0.22]) {
    const b = new THREE.CylinderGeometry(0.016, 0.016, 1, 5, 1, true);
    b.rotateX(Math.PI / 2);
    b.translate(o, 0, 0);
    parts.push(b);
  }
  return mergeAll(parts);
}

/** Bent rebar rods poking out of a destroyed column (base at y=0). */
export function bentRodsGeo(seed = 7) {
  const rng = new Rng(seed);
  const parts = [];
  const n = 4;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rng.range(-0.4, 0.4);
    const r0 = 0.16;
    const x0 = Math.cos(a) * r0, z0 = Math.sin(a) * r0;
    const h = rng.range(1.0, 1.7);
    const bend = rng.range(0.25, 0.7) * rng.sign();
    const curve = new THREE.CubicBezierCurve3(
      new THREE.Vector3(x0, 0, z0),
      new THREE.Vector3(x0, h * 0.55, z0),
      new THREE.Vector3(x0 + bend * 0.6, h * 0.85, z0 + bend * 0.35),
      new THREE.Vector3(x0 + bend, h, z0 + bend * 0.6),
    );
    const tube = new THREE.TubeGeometry(curve, 6, 0.019, 5, false);
    parts.push(tube);
  }
  return mergeAll(parts);
}

/**
 * Spalled concrete stub with jagged top — replaces a destroyed column.
 * Canonical height 1.0, section 0.55 (scaled on Y per floor).
 */
export function brokenStubGeo(seed = 11) {
  const rng = new Rng(seed);
  const g = new THREE.BoxGeometry(0.55, 1, 0.55, 1, 3, 1);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    if (y > 0.3) {
      const t = (y - 0.3) / 0.2; // 0..1 near the top
      pos.setY(i, y - t * rng.range(0.05, 0.42));
      pos.setX(i, pos.getX(i) + t * rng.range(-0.06, 0.06));
      pos.setZ(i, pos.getZ(i) + t * rng.range(-0.06, 0.06));
    }
  }
  g.computeVertexNormals();
  return g;
}

/** Concrete slab with a caved-in corner — replaces a destroyed slab. */
export function brokenSlabGeo(seed = 23) {
  const rng = new Rng(seed);
  const g = new THREE.BoxGeometry(1, 0.25, 1, 3, 1, 3);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    // carve the +x/+z corner downward
    if (x > 0.1 && z > 0.1) {
      const k = Math.min(1, (x + z) * 1.4);
      pos.setY(i, y - k * rng.range(0.1, 0.55) * (y > 0 ? 1 : 0.4));
      pos.setX(i, x + rng.range(-0.08, 0.02));
      pos.setZ(i, z + rng.range(-0.08, 0.02));
    } else if (rng.chance(0.3)) {
      pos.setY(i, y + rng.range(-0.03, 0.03));
    }
  }
  g.computeVertexNormals();
  return g;
}

/** One irregular rubble chunk (unit-ish size, random rotation/scale per instance). */
export function rubbleChunkGeo(seed = 31) {
  const rng = new Rng(seed);
  const g = new THREE.BoxGeometry(1, 0.7, 0.9, 2, 2, 2).toNonIndexed();
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    pos.setXYZ(
      i,
      pos.getX(i) * rng.range(0.7, 1.3),
      pos.getY(i) * rng.range(0.6, 1.25),
      pos.getZ(i) * rng.range(0.7, 1.3),
    );
  }
  g.computeVertexNormals();
  g.translate(0, 0.35, 0);
  return g;
}

// --- facade / architectural -------------------------------------------------

/**
 * Louvered panel for mechanical floors: frame + horizontal slats.
 * Canonical 1.5w × 4.4h, depth 0.16. Scaled per panel.
 */
export function louverPanelGeo() {
  const W = 1.5, H = 4.4, t = 0.07, depth = 0.16;
  const parts = [];
  // frame
  parts.push(new THREE.BoxGeometry(t, H, depth).translate(-W / 2 + t / 2, H / 2, 0));
  parts.push(new THREE.BoxGeometry(t, H, depth).translate(W / 2 - t / 2, H / 2, 0));
  parts.push(new THREE.BoxGeometry(W, t, depth).translate(0, H - t / 2, 0));
  parts.push(new THREE.BoxGeometry(W, t, depth).translate(0, t / 2, 0));
  // slats
  const n = 9;
  for (let i = 0; i < n; i++) {
    const y = t + ((H - 2 * t) * (i + 0.5)) / n;
    const s = new THREE.BoxGeometry(W - 2 * t, 0.16, 0.1);
    s.rotateX(-0.5);
    s.translate(0, y, 0.01);
    parts.push(s);
  }
  return mergeAll(parts);
}

/** Interior tree: returns { trunk, foliage } geometries (base at y=0). */
export function treeGeo() {
  const trunk = new THREE.CylinderGeometry(0.14, 0.2, 2.4, 6);
  trunk.translate(0, 1.2, 0);
  const foliage = new THREE.IcosahedronGeometry(1.5, 1);
  const pos = foliage.attributes.position;
  const rng = new Rng(99);
  for (let i = 0; i < pos.count; i++) {
    const s = rng.range(0.85, 1.18);
    pos.setXYZ(i, pos.getX(i) * s, pos.getY(i) * s * 0.9, pos.getZ(i) * s);
  }
  foliage.computeVertexNormals();
  foliage.translate(0, 3.1, 0);
  return { trunk, foliage };
}

/** Stacked-sphere mushroom cloud (world scale set by caller). */
export function mushroomCloudGeo() {
  const parts = [];
  const puff = (x, y, z, r, sy = 1) => {
    const s = new THREE.SphereGeometry(r, 10, 8);
    s.scale(1, sy, 1);
    s.translate(x, y, z);
    parts.push(s);
  };
  // stem
  puff(0, 6, 0, 5, 1.4);
  puff(1.5, 14, -1, 6.5, 1.3);
  puff(-1, 23, 1, 8.5, 1.2);
  // cap
  puff(0, 33, 0, 13, 0.85);
  puff(6, 30, 3, 9, 0.8);
  puff(-6, 31, -3, 9.5, 0.8);
  puff(0, 39, 0, 9, 0.75);
  return mergeAll(parts);
}
