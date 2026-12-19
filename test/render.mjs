/**
 * Tiny software rasterizer for eyeballing generated geometry without a GPU.
 * Flat-shaded, z-buffered, no textures — enough to check massing and layout.
 *
 *   node test/render.mjs <seed> <exterior|cutaway|interior> <out.png> [width] [height]
 */
import * as THREE from 'three';
import { deflateSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';
import { buildWorld } from '../src/build/world.js';

const [, , seedArg = 'amber-atrium-118', mode = 'exterior', out = 'render.png', wArg = '1000', hArg = '680'] =
  process.argv;

const W = Number(wArg);
const H = Number(hArg);

const built = buildWorld(seedArg);
const { spec, arch, builder, world, mats } = built;

if (mode === 'cutaway') {
  builder.gEnvFront.visible = false;
  builder.gRoof.visible = false;
}

world.updateMatrixWorld(true);

/* Camera — mirrors src/main.js framing. */
const camera = new THREE.PerspectiveCamera(46, W / H, 0.1, 1200);

if (mode === 'interior') {
  if (spec.archetype === 'rotunda') {
    const a = Math.PI / 2 + spec.entranceAngle + 1.05;
    const rad = spec.radius * 0.62;
    const b = a + 0.85;
    camera.position.set(Math.cos(a) * rad, spec.groundBase + 1.7, Math.sin(a) * rad);
    camera.lookAt(Math.cos(b) * rad, spec.groundBase + 1.4, Math.sin(b) * rad);
  } else {
    const r = arch.rects[0];
    const ex = arch.entrance?.x ?? (r.x0 + r.x1) / 2;
    const ez = arch.entrance?.z ?? r.z1;
    camera.position.set(ex, spec.groundBase + 1.72, ez - 2.5);
    camera.lookAt(ex - (r.x1 - r.x0) * 0.34, spec.groundBase + 1.45, r.z0 + (r.z1 - r.z0) * 0.16);
  }
} else {
  const target = new THREE.Vector3(0, spec.totalHeight * 0.44, 0);
  const cutaway = mode === 'cutaway';
  const zoom = Number(process.env.ZOOM || 1);
  const dist = (spec.maxDim * (cutaway ? 1.4 : 1.62) + 7) * zoom;
  const az = cutaway ? 0.14 : 0.52;
  const el = Number(process.env.EL || (cutaway ? 0.33 : 0.29));
  camera.position
    .set(
      Math.sin(az) * Math.cos(el) * dist,
      Math.sin(el) * dist,
      Math.cos(az) * Math.cos(el) * dist,
    )
    .add(target);
  camera.lookAt(target);
}
camera.updateMatrixWorld(true);
camera.updateProjectionMatrix();

const viewMatrix = camera.matrixWorldInverse.clone();
const projectionMatrix = camera.projectionMatrix.clone();

/* Buffers */
const color = new Float32Array(W * H * 3);
const depth = new Float32Array(W * H).fill(Infinity);

// sky gradient background
for (let y = 0; y < H; y++) {
  const t = y / H;
  const top = [0.42, 0.6, 0.76];
  const horizon = [0.88, 0.89, 0.85];
  const k = Math.pow(t, 0.75);
  for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 3;
    color[i] = horizon[0] * k + top[0] * (1 - k);
    color[i + 1] = horizon[1] * k + top[1] * (1 - k);
    color[i + 2] = horizon[2] * k + top[2] * (1 - k);
  }
}

const lightDir = new THREE.Vector3(0.45, 0.82, 0.35).normalize();

const v0 = new THREE.Vector3();
const v1 = new THREE.Vector3();
const v2 = new THREE.Vector3();
const n = new THREE.Vector3();
const e1 = new THREE.Vector3();
const e2 = new THREE.Vector3();
const m = new THREE.Matrix4();
const im = new THREE.Matrix4();

const pal = spec.palette;
const tintByMat = new Map([
  [mats.wood, pal.wood],
  [mats.woodDark, pal.woodDark],
  [mats.concrete, pal.concrete],
  [mats.concreteDark, pal.concreteDark],
  [mats.concreteShell, pal.concrete],
  [mats.stone, pal.stone],
  [mats.metal, pal.metal],
  [mats.paper, '#e9dfcb'],
  [mats.fabric, pal.fabric],
  [mats.greenery, pal.greenery],
  [mats.ceramic, pal.concreteDark],
  [mats.ground, pal.ground],
  [mats.plaza, pal.plaza],
  [mats.trunk, '#6a5340'],
  [mats.foliage, pal.greenery],
  [mats.accent, pal.accent],
  [mats.water, '#2c3b3d'],
  [mats.sign, '#1b1916'],
]);

function shadeColor(hex, factor) {
  const c = new THREE.Color(hex);
  return [c.r * factor, c.g * factor, c.b * factor];
}

function triangle(ax, ay, az, bx, by, bz, cx, cy, cz, col) {
  const minX = Math.max(0, Math.floor(Math.min(ax, bx, cx)));
  const maxX = Math.min(W - 1, Math.ceil(Math.max(ax, bx, cx)));
  const minY = Math.max(0, Math.floor(Math.min(ay, by, cy)));
  const maxY = Math.min(H - 1, Math.ceil(Math.max(ay, by, cy)));
  if (minX > maxX || minY > maxY) return;
  const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
  if (Math.abs(area) < 1e-9) return;
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const px = x + 0.5;
      const py = y + 0.5;
      let w0 = (bx - ax) * (py - ay) - (px - ax) * (by - ay);
      let w1 = (cx - bx) * (py - by) - (px - bx) * (cy - by);
      let w2 = (ax - cx) * (py - cy) - (px - cx) * (ay - cy);
      if (area > 0) {
        if (w0 < 0 || w1 < 0 || w2 < 0) continue;
      } else if (w0 > 0 || w1 > 0 || w2 > 0) continue;
      w0 /= area;
      w1 /= area;
      w2 /= area;
      const z = w1 * az + w2 * bz + w0 * cz;
      const idx = y * W + x;
      if (z >= depth[idx]) continue;
      depth[idx] = z;
      const i3 = idx * 3;
      color[i3] = col[0];
      color[i3 + 1] = col[1];
      color[i3 + 2] = col[2];
    }
  }
}

const NEAR = 0.12;
const CUT = mode === 'cutaway';
const clipPoly = [];
const polyA = [];
const polyB = [];

function clipNear(list) {
  // Keep vertices with view-space z <= -NEAR (camera looks down -Z).
  polyB.length = 0;
  for (let i = 0; i < list.length; i++) {
    const cur = list[i];
    const nxt = list[(i + 1) % list.length];
    const curIn = cur.z <= -NEAR;
    const nxtIn = nxt.z <= -NEAR;
    if (curIn) polyB.push(cur);
    if (curIn !== nxtIn) {
      const t = (-NEAR - cur.z) / (nxt.z - cur.z);
      polyB.push(new THREE.Vector3().lerpVectors(cur, nxt, t));
    }
  }
  return polyB;
}

function project(v) {
  const p = v.clone().applyMatrix4(projectionMatrix);
  return {
    x: ((p.x + 1) / 2) * W,
    y: ((1 - p.y) / 2) * H,
    z: p.z,
  };
}

function clipWorld(list) {
  const out = [];
  for (let i = 0; i < list.length; i++) {
    const cur = list[i];
    const nxt = list[(i + 1) % list.length];
    const curIn = cur.z <= 0;
    const nxtIn = nxt.z <= 0;
    if (curIn) out.push(cur);
    if (curIn !== nxtIn) {
      const t = -cur.z / (nxt.z - cur.z);
      out.push(new THREE.Vector3().lerpVectors(cur, nxt, t));
    }
  }
  return out;
}

function drawGeometry(geometry, matrix, baseColor, cut = false) {
  const pos = geometry.attributes.position;
  if (!pos) return;
  const index = geometry.index;
  const count = index ? index.count : pos.count;
  for (let i = 0; i < count; i += 3) {
    const ia = index ? index.getX(i) : i;
    const ib = index ? index.getX(i + 1) : i + 1;
    const ic = index ? index.getX(i + 2) : i + 2;

    v0.fromBufferAttribute(pos, ia).applyMatrix4(matrix);
    v1.fromBufferAttribute(pos, ib).applyMatrix4(matrix);
    v2.fromBufferAttribute(pos, ic).applyMatrix4(matrix);
    e1.subVectors(v1, v0);
    e2.subVectors(v2, v0);
    n.crossVectors(e1, e2).normalize();
    const lum = 0.5 + 0.7 * Math.max(0, n.dot(lightDir)) + 0.16 * (n.y * 0.5 + 0.5);
    const col = [baseColor[0] * lum, baseColor[1] * lum, baseColor[2] * lum];

    let world = [v0.clone(), v1.clone(), v2.clone()];
    if (cut && CUT) {
      world = clipWorld(world);
      if (world.length < 3) continue;
    }
    clipPoly.length = 0;
    for (const v of world) clipPoly.push(v.clone().applyMatrix4(viewMatrix));
    const clipped = clipNear(clipPoly);
    if (clipped.length < 3) continue;

    polyA.length = 0;
    for (const v of clipped) polyA.push(project(v));
    for (let k = 1; k + 1 < polyA.length; k++) {
      const a = polyA[0];
      const b = polyA[k];
      const c = polyA[k + 1];
      triangle(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z, col);
    }
  }
}

world.traverse((obj) => {
  if (!obj.visible) return;
  let visible = true;
  let p = obj.parent;
  while (p) {
    if (!p.visible) visible = false;
    p = p.parent;
  }
  if (!visible) return;
  if (!obj.isMesh) return;

  const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
  if (!mat) return;
  // Skip glass and emissive fixtures for a clean look at the solids.
  if (mat.transparent) return;
  const tint = tintByMat.get(mat);
  const hex = tint ? new THREE.Color(tint).getHex() : mat.color ? mat.color.getHex() : 0xcccccc;
  const base = shadeColor(hex, 1);

  let inLibrary = false;
  let ancestor = obj;
  while (ancestor) {
    if (ancestor.name === 'library') inLibrary = true;
    ancestor = ancestor.parent;
  }

  if (obj.isInstancedMesh) {
    const geo = obj.geometry;
    for (let i = 0; i < obj.count; i++) {
      obj.getMatrixAt(i, im);
      m.multiplyMatrices(obj.matrixWorld, im);
      let col = base;
      if (obj.instanceColor) {
        col = [
          obj.instanceColor.getX(i) * base[0],
          obj.instanceColor.getY(i) * base[1],
          obj.instanceColor.getZ(i) * base[2],
        ];
      }
      drawGeometry(geo, m, col, inLibrary);
    }
  } else {
    drawGeometry(obj.geometry, obj.matrixWorld, base, inLibrary);
  }
});

/* --- PNG encoding --- */
const crcTable = (() => {
  const table = new Int32Array(256);
  for (let n2 = 0; n2 < 256; n2++) {
    let c = n2;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n2] = c;
  }
  return table;
})();

function crc32(buf) {
  let c = -1;
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])));
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

const raw = Buffer.alloc((W * 3 + 1) * H);
for (let y = 0; y < H; y++) {
  raw[y * (W * 3 + 1)] = 0;
  for (let x = 0; x < W; x++) {
    const si = (y * W + x) * 3;
    const di = y * (W * 3 + 1) + 1 + x * 3;
    for (let c = 0; c < 3; c++) {
      raw[di + c] = Math.max(0, Math.min(255, Math.round(Math.pow(color[si + c], 1 / 2.2) * 255)));
    }
  }
}

const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(W, 0);
ihdr.writeUInt32BE(H, 4);
ihdr[8] = 8;
ihdr[9] = 2;
ihdr[10] = 0;
ihdr[11] = 0;
ihdr[12] = 0;

const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk('IHDR', ihdr),
  chunk('IDAT', deflateSync(raw, { level: 6 })),
  chunk('IEND', Buffer.alloc(0)),
]);

writeFileSync(out, png);
console.log(
  `${out} — ${spec.name} (${spec.archetype}) · ${built.stats.books} books · ${mode} · ${W}x${H}`,
);
