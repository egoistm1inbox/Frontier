import * as THREE from 'three';
import { faceFrame, placeOnFace } from './exterior.js';

// The site: plaza, paving, planting, street furniture and enough distant
// context to give the building a sense of scale.

const UP = new THREE.Vector3(0, 1, 0);

export function buildSite(ctx) {
  const { spec, b, rng } = ctx;
  const { W, D, entrance, site, baseY } = spec;
  const f = faceFrame(spec, entrance.face);
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, 0));
  const foreWidth = Math.max(7, entrance.width + 4);

  // ---- ground -------------------------------------------------------------
  b.box('ground', 900, 0.4, 900, 0, -0.2, 0);

  // ---- plaza --------------------------------------------------------------
  const pad = 4.0;
  const pw = W + pad * 2;
  const pd = D + pad * 2;
  b.box('paving', pw, 0.18, pd, 0, 0.09, 0);
  // paving joints
  const step = 3.2;
  for (let x = -pw / 2 + step; x < pw / 2; x += step) {
    b.box('pavingDark', 0.07, 0.02, pd, x, 0.185, 0);
  }
  for (let z = -pd / 2 + step; z < pd / 2; z += step) {
    b.box('pavingDark', pw, 0.02, 0.07, 0, 0.185, z);
  }
  // plaza edge curb
  b.box('concrete', pw + 0.5, 0.12, 0.5, 0, 0.06, pd / 2 + 0.25);
  b.box('concrete', pw + 0.5, 0.12, 0.5, 0, 0.06, -pd / 2 - 0.25);
  b.box('concrete', 0.5, 0.12, pd, pw / 2 + 0.25, 0.06, 0);
  b.box('concrete', 0.5, 0.12, pd, -pw / 2 - 0.25, 0.06, 0);

  // ---- entrance forecourt -------------------------------------------------
  const foreLen = 16;
  const portalCenter = placeOnFace(f, -f.len / 2 + (entrance.start + entrance.bays / 2) * f.bayLen, 0.19, 2.6);
  const fwd = f.n.clone();
  const side = new THREE.Vector3().crossVectors(UP, fwd).normalize();
  b.boxQ('paving', foreWidth, 0.05, foreLen, portalCenter.x + fwd.x * (foreLen / 2 - 3), 0.2, portalCenter.z + fwd.z * (foreLen / 2 - 3), q);
  // darker inlay stripes across the forecourt
  for (let i = 1; i < 5; i++) {
    const d = i * 3;
    b.boxQ('pavingDark', foreWidth, 0.02, 0.12, portalCenter.x + fwd.x * d, 0.225, portalCenter.z + fwd.z * d, q);
  }

  // ---- trees --------------------------------------------------------------
  const treePositions = [];
  const ringR = Math.max(W, D) * 0.78 + site.plaza;
  const count = site.trees;
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + rng.float(-0.12, 0.12);
    const r = ringR + rng.float(-2.5, 7);
    const x = Math.sin(a) * r;
    const z = Math.cos(a) * r;
    // keep the entrance axis clear
    const dot = (x * f.n.x + z * f.n.z) / Math.max(1, Math.hypot(x, z));
    if (dot > 0.82) continue;
    // keep the forecourt clear
    const portal = placeOnFace(f, -f.len / 2 + (entrance.start + entrance.bays / 2) * f.bayLen, 0, 0);
    const dx = x - portal.x;
    const dz = z - portal.z;
    const along = Math.abs(dx * f.u.x + dz * f.u.z);
    const out = dx * f.n.x + dz * f.n.z;
    if (out > 0 && out < 20 && along < foreWidth / 2 + 3) continue;
    if (Math.abs(x) < pw / 2 + 1.6 && Math.abs(z) < pd / 2 + 1.6) continue;
    treePositions.push({ x, z, s: rng.float(0.8, 1.35) });
    addTree(b, x, z, rng, rng.float(0.8, 1.35));
  }

  // ---- benches + bollards -------------------------------------------------
  for (let i = 0; i < site.benches; i++) {
    const t = treePositions.length ? treePositions[i % treePositions.length] : null;
    if (!t) break;
    const x = t.x - Math.sign(t.x) * 2.6;
    const z = t.z - Math.sign(t.z) * 2.6;
    const ry = Math.atan2(-x, -z);
    addBench(b, x, z, ry);
  }

  for (let i = 0; i < site.lamps; i++) {
    const a = (i / site.lamps) * Math.PI * 2 + 0.3;
    const r = Math.max(W, D) * 0.62 + site.plaza + 1.5;
    const x = Math.sin(a) * r;
    const z = Math.cos(a) * r;
    b.cyl('metal', 0.07, 0.95, x, 0.48, z);
    b.cyl('glowWarm', 0.13, 0.12, x, 1.02, z);
    b.cyl('metal', 0.16, 0.05, x, 1.1, z);
  }

  // ---- reflecting pool ----------------------------------------------------
  if (site.water) {
    const sideAngle = Math.atan2(f.n.x, f.n.z) + Math.PI * 0.5 * (rng.bool() ? 1 : -1);
    const dist = Math.max(W, D) * 0.62 + 7;
    const px = Math.sin(sideAngle) * dist;
    const pz = Math.cos(sideAngle) * dist;
    const poolW = rng.float(8, 12);
    const poolD = rng.float(4.5, 6.5);
    const rim = 0.5;
    b.box('concrete', poolW + rim * 2, 0.4, rim, px, 0.2, pz - poolD / 2 - rim / 2);
    b.box('concrete', poolW + rim * 2, 0.4, rim, px, 0.2, pz + poolD / 2 + rim / 2);
    b.box('concrete', rim, 0.4, poolD, px - poolW / 2 - rim / 2, 0.2, pz);
    b.box('concrete', rim, 0.4, poolD, px + poolW / 2 + rim / 2, 0.2, pz);
    b.box('pavingDark', poolW, 0.06, poolD, px, 0.31, pz);
    b.box('water', poolW - 0.2, 0.05, poolD - 0.2, px, 0.345, pz);
    for (let i = 0; i < 4; i++) {
      const tx = px + rng.float(-poolW / 2, poolW / 2);
      const tz = pz + (poolD / 2 + 1.2) * (i % 2 ? 1 : -1);
      addTree(b, tx, tz, rng, rng.float(0.55, 0.8));
    }
  }

  // ---- planted beds at the entrance corners ------------------------------
  for (const s of [-1, 1]) {
    const p = placeOnFace(f, -f.len / 2 + (entrance.start + entrance.bays / 2) * f.bayLen + s * (foreWidth / 2 + 1.4), 0.2, 6.2);
    b.box('planter', 2.6, 0.5, 2.6, p.x, 0.25, p.z);
    for (let i = 0; i < 6; i++) {
      b.blob(rng.bool() ? 'foliageA' : 'foliageB', rng.float(0.35, 0.6), p.x + rng.float(-0.9, 0.9), rng.float(0.6, 1.1), p.z + rng.float(-0.9, 0.9));
    }
  }

  // ---- lawn panels --------------------------------------------------------
  if (site.lawn) {
    const lawnCount = 4;
    for (let i = 0; i < lawnCount; i++) {
      const a = (i / lawnCount) * Math.PI * 2 + rng.float(-0.3, 0.3);
      const r = Math.max(W, D) * 0.52 + 5;
      const lx = Math.sin(a) * r;
      const lz = Math.cos(a) * r;
      if (Math.abs(lx) < pw / 2 && Math.abs(lz) < pd / 2) continue;
      const lw = rng.float(9, 16);
      const ld = rng.float(7, 12);
      b.box('foliageB', lw, 0.09, ld, lx, 0.12, lz);
      b.box('concrete', lw + 0.5, 0.16, 0.28, lx, 0.08, lz + ld / 2);
      b.box('concrete', lw + 0.5, 0.16, 0.28, lx, 0.08, lz - ld / 2);
      b.box('concrete', 0.28, 0.16, ld, lx + lw / 2, 0.08, lz);
      b.box('concrete', 0.28, 0.16, ld, lx - lw / 2, 0.08, lz);
      addTree(b, lx + rng.float(-2, 2), lz + rng.float(-2, 2), rng, rng.float(0.9, 1.2));
    }
  }

  // ---- distant city context ----------------------------------------------
  const CR = 190;
  for (let i = 0; i < 22; i++) {
    const a = rng.float(0, Math.PI * 2);
    const r = CR + rng.float(-40, 70);
    const x = Math.sin(a) * r;
    const z = Math.cos(a) * r;
    const h = rng.float(8, 34);
    const w2 = rng.float(12, 34);
    const d2 = rng.float(12, 34);
    b.box('concreteDark', w2, h, d2, x, h / 2 - 0.2, z, rng.float(-0.5, 0.5));
    b.box('metal', w2 * 0.9, 0.3, d2 * 0.9, x, h - 0.1, z, rng.float(-0.5, 0.5));
  }
}

function addTree(b, x, z, rng, scale = 1) {
  const trunkH = rng.float(2.2, 3.6) * scale;
  b.cyl('trunk', 0.14 * scale, trunkH, x, trunkH / 2 + 0.2, z);
  const cy = trunkH + 0.4;
  const n = rng.int(3, 5);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const rad = 0.9 * scale;
    b.blob(rng.bool() ? 'foliageA' : 'foliageB', rng.float(1.0, 1.6) * scale, x + Math.cos(a) * rad * 0.5, cy + rng.float(-0.4, 0.8) * scale, z + Math.sin(a) * rad * 0.5, 1, 0.85, 1);
  }
  // tree grate
  b.cyl('metal', 0.55 * scale, 0.04, x, 0.21, z);
}

function addBench(b, x, z, ry) {
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0));
  const put = (sx, sy, sz, ox, oy, oz, key = 'wood') => {
    const p = new THREE.Vector3(ox, oy, oz).applyQuaternion(q);
    b.boxQ(key, sx, sy, sz, x + p.x, oy, z + p.z, q);
  };
  for (let i = 0; i < 4; i++) put(1.9, 0.06, 0.1, 0, 0.46, -0.2 + i * 0.13);
  for (let i = 0; i < 3; i++) put(1.9, 0.1, 0.05, 0, 0.62 + i * 0.14, -0.32);
  for (const s of [-1, 1]) {
    put(0.08, 0.45, 0.55, s * 0.85, 0.23, 0, 'metal');
    put(0.08, 0.9, 0.08, s * 0.85, 0.45, -0.32, 'metal');
  }
  put(1.9, 0.05, 0.6, 0, 0.05, 0, 'metal');
}
