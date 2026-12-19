import * as THREE from 'three';
import { decorativeBooks } from './shelves.js';

export function chair(b, { x, z, y, ry = 0, fabric = true }) {
  const f = b.frame(x, z, ry, y);
  b.boxAt(fabric ? 'fabric' : 'wood', f, 0, 0.44, 0, 0.44, 0.05, 0.44);
  b.boxAt('wood', f, 0, 0.65, -0.2, 0.44, 0.42, 0.045);
  b.boxAt('metal', f, 0, 0.46, -0.195, 0.36, 0.3, 0.02);
  for (const [lx, lz] of [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]]) {
    b.boxAt('metal', f, lx, 0.22, lz, 0.032, 0.44, 0.032);
  }
}

function pendant(b, x, z, fromY, ceilingY) {
  const shadeY = fromY + 2.0;
  if (ceilingY - shadeY < 0.3) return;
  b.cyl('metal', x, (ceilingY + shadeY) / 2, z, 0.014, ceilingY - shadeY);
  b.b.metal.add(x, shadeY + 0.1, z, 0.19, 0.2, 0.19, 0);
  b.b.metal.add(x, shadeY + 0.2, z, 0.3, 0.03, 0.3, 0);
  b.cyl('emissive', x, shadeY + 0.03, z, 0.17, 0.05);
}

export function readingTable(b, opts) {
  const { x, z, y, ry = 0, len = 2.4, wid = 0.95, ceilingY = null, chairs = true } = opts;
  const f = b.frame(x, z, ry, y);
  const topY = 0.745;
  b.boxAt('wood', f, 0, topY, 0, len, 0.065, wid);
  for (const lx of [-len / 2 + 0.24, len / 2 - 0.24]) {
    b.boxAt('woodDark', f, lx, topY / 2 - 0.02, 0, 0.055, topY - 0.04, wid - 0.14);
  }
  b.boxAt('woodDark', f, 0, 0.19, 0, Math.max(0.3, len - 0.6), 0.06, 0.09);
  decorativeBooks(b, f.x(0.42, 0.08), y + topY + 0.04, f.z(0.42, 0.08), ry + 0.22);
  if (ceilingY) pendant(b, f.x(0, 0), f.z(0, 0), y + topY, ceilingY);
  if (chairs) {
    for (const side of [-1, 1]) {
      for (const lx of [-len * 0.24, len * 0.24]) {
        const lz = side * (wid / 2 + 0.34);
        chair(b, {
          x: f.x(lx, lz),
          z: f.z(lx, lz),
          y,
          ry: ry + (side > 0 ? Math.PI : 0),
        });
      }
    }
  }
}

export function sofa(b, { x, z, y, ry = 0, len = 2.0 }) {
  const f = b.frame(x, z, ry, y);
  b.boxAt('fabric', f, 0, 0.42, 0, len, 0.22, 0.85);
  b.boxAt('fabric', f, 0, 0.6, -0.36, len, 0.5, 0.16);
  for (const lx of [-len / 2 + 0.08, len / 2 - 0.08]) {
    b.boxAt('fabric', f, lx, 0.52, 0, 0.14, 0.34, 0.85);
  }
  for (const [lx, lz] of [[-len / 2 + 0.16, -0.34], [len / 2 - 0.16, -0.34], [-len / 2 + 0.16, 0.34], [len / 2 - 0.16, 0.34]]) {
    b.boxAt('metal', f, lx, 0.15, lz, 0.04, 0.3, 0.04);
  }
}

export function plant(b, { x, z, y, s = 1 }) {
  b.cyl('ceramic', x, y + 0.22 * s, z, 0.44 * s, 0.44 * s);
  b.cyl('trunk', x, y + (0.44 * s) + 0.3 * s, z, 0.05 * s, 0.6 * s);
  const base = new THREE.Color(b.spec.palette.greenery);
  const n = b.rng.int(4, 7);
  for (let i = 0; i < n; i++) {
    const c = base.clone().offsetHSL(b.rng.float(-0.03, 0.03), b.rng.float(-0.05, 0.05), b.rng.float(-0.08, 0.1));
    const d = b.rng.float(0.34, 0.62) * s;
    b.sphere(
      'foliage',
      x + b.rng.float(-0.26, 0.26) * s,
      y + 0.9 * s + b.rng.float(0, 0.55) * s,
      z + b.rng.float(-0.26, 0.26) * s,
      d,
      b.rng.float(0.75, 1.15),
      c,
    );
  }
}

export function bench(b, { x, z, y, ry = 0, len = 2.2 }) {
  const f = b.frame(x, z, ry, y);
  for (let i = 0; i < 3; i++) {
    b.boxAt('wood', f, 0, 0.44, (i - 1) * 0.16, len, 0.055, 0.135);
  }
  for (const lx of [-len / 2 + 0.22, len / 2 - 0.22]) {
    b.boxAt('metal', f, lx, 0.21, 0, 0.06, 0.42, 0.46);
  }
}

export function ceilingLights(b, { rect, y, spacing = 2.7, inset = 1.2, hole = null }) {
  const w = rect.x1 - rect.x0 - inset * 2;
  const d = rect.z1 - rect.z0 - inset * 2;
  if (w <= 0.4 || d <= 0.4) return;
  const nx = Math.max(1, Math.round(w / spacing));
  const nz = Math.max(1, Math.round(d / spacing));
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < nz; j++) {
      const x = rect.x0 + inset + (i + 0.5) * (w / nx);
      const z = rect.z0 + inset + (j + 0.5) * (d / nz);
      if (hole && x > hole.x0 - 0.6 && x < hole.x1 + 0.6 && z > hole.z0 - 0.6 && z < hole.z1 + 0.6) continue;
      b.b.metal.add(x, y - 0.03, z, 0.42, 0.05, 0.42, 0);
      b.cyl('emissive', x, y - 0.07, z, 0.3, 0.035);
    }
  }
}

export function floorLamp(b, { x, z, y }) {
  b.cyl('metal', x, y + 0.02, z, 0.36, 0.04);
  b.cyl('metal', x, y + 0.8, z, 0.035, 1.6);
  b.cyl('emissive', x, y + 1.62, z, 0.3, 0.14);
}

/** Flat woven rug — a cheap way to define a reading zone. */
export function rug(b, { x, z, y, ry = 0, w = 3.4, d = 2.6, color }) {
  const f = b.frame(x, z, ry, y);
  // Woven wool reads as a warm sand tone in every palette: blend the fabric
  // colour most of the way towards a greige so it never goes ink-black.
  const base = new THREE.Color(color || b.spec.palette.fabric).lerp(new THREE.Color(0xb3a58e), 0.62);
  b.boxAt('rug', f, 0, 0.012, 0, w, 0.014, d, 0, base);
  b.boxAt('rug', f, 0, 0.014, 0, w - 0.34, 0.012, d - 0.34, 0, base.clone().offsetHSL(0, -0.02, 0.05));
}
