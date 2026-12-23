#!/usr/bin/env node
// Usage: node tools/bison_optimize.mjs [raw-directory] [output-file] [target-triangles]
import fs from 'node:fs';
import path from 'node:path';
import { MeshoptSimplifier } from 'meshoptimizer/simplifier';

const input = process.argv[2] || '.arena/bison';
const output = process.argv[3] || 'bison.bin';
const target = Number(process.argv[4] || 65000) * 3;
const raw = fs.readFileSync(path.join(input, 'raw.bin'));
const [count, cornerCount] = new Uint32Array(raw.buffer, raw.byteOffset, 2);
const position = new Float32Array(raw.buffer, raw.byteOffset + 8, count * 3);
const uv = new Float32Array(raw.buffer, raw.byteOffset + 8 + count * 12, count * 2);
const indices = new Uint32Array(raw.buffer, raw.byteOffset + 8 + count * 20, cornerCount);

// Blender Z-up -> Three Y-up; the head is towards negative Blender Y and becomes -X.
const coords = new Float32Array(count * 3);
for (let i = 0; i < count; i++) {
  coords[i * 3] = position[i * 3 + 1];
  coords[i * 3 + 1] = position[i * 3 + 2] + 0.32586652;
  coords[i * 3 + 2] = position[i * 3];
}

// The input has exact duplicate positions at UV seams. Weld just for normals so seams
// have identical shading; UVs remain separate in the actual mesh and are preserved.
const welded = new Map(), normal = new Float32Array(count * 3);
for (let i = 0; i < count; i++) {
  const key = `${position[i * 3]},${position[i * 3 + 1]},${position[i * 3 + 2]}`;
  if (!welded.has(key)) welded.set(key, []);
  welded.get(key).push(i);
}
for (let i = 0; i < cornerCount; i += 3) {
  const a = indices[i] * 3, b = indices[i + 1] * 3, c = indices[i + 2] * 3;
  const ux = coords[b] - coords[a], uy = coords[b + 1] - coords[a + 1], uz = coords[b + 2] - coords[a + 2];
  const vx = coords[c] - coords[a], vy = coords[c + 1] - coords[a + 1], vz = coords[c + 2] - coords[a + 2];
  const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  for (const k of [a, b, c]) { normal[k] += nx; normal[k + 1] += ny; normal[k + 2] += nz; }
}
for (const group of welded.values()) {
  let x = 0, y = 0, z = 0;
  for (const i of group) { x += normal[i * 3]; y += normal[i * 3 + 1]; z += normal[i * 3 + 2]; }
  const l = Math.hypot(x, y, z) || 1;
  for (const i of group) { normal[i * 3] = x / l; normal[i * 3 + 1] = y / l; normal[i * 3 + 2] = z / l; }
}
const attributes = new Float32Array(count * 5);
for (let i = 0; i < count; i++) {
  attributes.set([uv[i * 2], uv[i * 2 + 1], normal[i * 3], normal[i * 3 + 1], normal[i * 3 + 2]], i * 5);
}
await MeshoptSimplifier.ready;
const [simplified, error] = MeshoptSimplifier.simplifyWithAttributes(
  indices, coords, 3, attributes, 5, [0.65, 0.65, 0.65, 0.65, 0.65], null,
  target, 0.003, ['Permissive', 'Prune'],
);
const [remap, unique] = MeshoptSimplifier.compactMesh(simplified);
const positions = new Float32Array(unique * 3), normals = new Float32Array(unique * 3), uvs = new Float32Array(unique * 2);
for (let i = 0; i < count; i++) {
  const j = remap[i];
  if (j === undefined || j >= unique) continue;
  positions.set(coords.subarray(i * 3, i * 3 + 3), j * 3);
  normals.set(normal.subarray(i * 3, i * 3 + 3), j * 3);
  uvs.set([uv[i * 2], 1 - uv[i * 2 + 1]], j * 2);
}
const header = Buffer.alloc(8); header.writeUInt32LE(unique); header.writeUInt32LE(simplified.length, 4);
const buffers = [positions, normals, uvs, simplified].map((a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength));
fs.writeFileSync(output, Buffer.concat([header, ...buffers]));
console.log(`${unique.toLocaleString()} vertices, ${(simplified.length / 3).toLocaleString()} triangles, error ${error.toFixed(5)}, ${fs.statSync(output).size.toLocaleString()} bytes`);
