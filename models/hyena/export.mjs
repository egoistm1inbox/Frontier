// node models/hyena/export.mjs → hyena_blockout.glb + the generated tables inside SPEC.md
// glTF 2.0: one node per joint (pure translation, identity rotation), a mesh node per part under its joint,
// geometry in joint-local space, 7 PBR materials. Joint rotation limits/notes travel in node.extras.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { JOINTS, JMAP, PARTS, MATS } from './rig.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const STRIDE = 9;
const bin = [], views = [], accessors = [];
let off = 0;
const push = (typed, target) => {
  const bytes = Buffer.from(typed.buffer, typed.byteOffset, typed.byteLength);
  bin.push(bytes); const pad = (4 - (bytes.length % 4)) % 4; if (pad) bin.push(Buffer.alloc(pad));
  views.push({ buffer: 0, byteOffset: off, byteLength: bytes.length, target }); off += bytes.length + pad;
  return views.length - 1;
};

const matNames = Object.keys(MATS);
const materials = matNames.map((n) => {
  const m = MATS[n], glow = n.startsWith('glow');
  return {
    name: n,
    pbrMetallicRoughness: { baseColorFactor: [...m.color, 1], metallicFactor: n === 'steel' ? 1 : n.startsWith('armor') ? 0.2 : 0.4, roughnessFactor: n === 'steel' ? 0.35 : 0.5 },
    ...(glow ? { emissiveFactor: m.color } : {}),
    extras: { note: m.note },
  };
});

const nodes = [], meshes = [], idx = {};
JOINTS.forEach((j) => {
  const parent = j.parent ? JMAP[j.parent].pos : [0, 0, 0];
  idx[j.name] = nodes.length;
  nodes.push({ name: j.name, translation: j.pos.map((v, k) => +(v - parent[k]).toFixed(5)), children: [], extras: { rotLimitsDeg: j.rot, note: j.note } });
});
JOINTS.forEach((j) => { if (j.parent) nodes[idx[j.parent]].children.push(idx[j.name]); });
for (const p of PARTS) {
  const jp = JMAP[p.joint].pos, g = p.geo, n = g.v.length / STRIDE;
  const pos = new Float32Array(n * 3), nrm = new Float32Array(n * 3), mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) {
    const v = g.v[i * STRIDE + k] - jp[k]; pos[i * 3 + k] = v; mn[k] = Math.min(mn[k], v); mx[k] = Math.max(mx[k], v);
    nrm[i * 3 + k] = g.v[i * STRIDE + 3 + k];
  }
  const ind = n > 65535 ? new Uint32Array(g.i) : new Uint16Array(g.i);
  const aP = accessors.push({ bufferView: push(pos, 34962), componentType: 5126, count: n, type: 'VEC3', min: mn, max: mx }) - 1;
  const aN = accessors.push({ bufferView: push(nrm, 34962), componentType: 5126, count: n, type: 'VEC3' }) - 1;
  const aI = accessors.push({ bufferView: push(ind, 34963), componentType: ind instanceof Uint32Array ? 5125 : 5123, count: ind.length, type: 'SCALAR' }) - 1;
  meshes.push({ name: `M_${p.name}`, primitives: [{ attributes: { POSITION: aP, NORMAL: aN }, indices: aI, material: matNames.indexOf(p.mat) }] });
  const ni = nodes.push({ name: `M_${p.name}`, mesh: meshes.length - 1 }) - 1;
  nodes[idx[p.joint]].children.push(ni);
}
nodes.forEach((n) => { if (n.children && !n.children.length) delete n.children; });

const gltf = {
  asset: { version: '2.0', generator: 'Frontier mech-hyena schematic (models/hyena/export.mjs)' },
  scene: 0, scenes: [{ name: 'hyena_blockout', nodes: [idx.root] }],
  nodes, meshes, materials, accessors, bufferViews: views, buffers: [{ byteLength: off }],
};
const json = Buffer.from(JSON.stringify(gltf));
const jpad = Buffer.alloc((4 - (json.length % 4)) % 4, 0x20);
const binBuf = Buffer.concat(bin);
const total = 12 + 8 + json.length + jpad.length + 8 + binBuf.length;
const head = Buffer.alloc(12); head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(total, 8);
const c0 = Buffer.alloc(8); c0.writeUInt32LE(json.length + jpad.length, 0); c0.writeUInt32LE(0x4e4f534a, 4);
const c1 = Buffer.alloc(8); c1.writeUInt32LE(binBuf.length, 0); c1.writeUInt32LE(0x004e4942, 4);
fs.writeFileSync(path.join(here, 'hyena_blockout.glb'), Buffer.concat([head, c0, json, jpad, c1, binBuf]));

// ---- generated SPEC tables ----
const f = (v) => v.toFixed(3);
const blender = (p) => `(${f(p[0])}, ${f(-p[2])}, ${f(p[1])})`;
const lim = (r) => Object.entries(r).map(([k, [a, b]]) => `${k.toUpperCase()} ${a}…${b}°`).join(', ') || '—';
let jt = '| Joint (exact name) | Parent | Pivot, Blender (X, Y, Z) | Pivot, glTF (X, Y, Z) | Rotation range | Notes |\n|---|---|---|---|---|---|\n';
for (const j of JOINTS) jt += `| \`${j.name}\` | ${j.parent ? `\`${j.parent}\`` : '—'} | ${blender(j.pos)} | (${j.pos.map(f).join(', ')}) | ${lim(j.rot)} | ${j.note} |\n`;
const byJoint = {};
for (const p of PARTS) (byJoint[p.joint] ||= []).push(p);
let pt = '| Joint | Parts (blockout names) | Material slots |\n|---|---|---|\n';
for (const j of JOINTS) if (byJoint[j.name]) pt += `| \`${j.name}\` | ${byJoint[j.name].map((p) => `\`M_${p.name}\``).join(', ')} | ${[...new Set(byJoint[j.name].map((p) => p.mat))].map((m) => `\`${m}\``).join(', ')} |\n`;
let mt = '| Material slot (exact name) | Base colour | Notes |\n|---|---|---|\n';
for (const [n, m] of Object.entries(MATS)) mt += `| \`${n}\` | #${m.color.map((c) => Math.round(c * 255).toString(16).padStart(2, '0')).join('')} | ${m.note} |\n`;
const specPath = path.join(here, 'SPEC.md');
if (fs.existsSync(specPath)) {
  let s = fs.readFileSync(specPath, 'utf8');
  const put = (tag, body) => { s = s.replace(new RegExp(`(<!-- ${tag} -->)[\\s\\S]*?(<!-- /${tag} -->)`), `$1\n${body}$2`); };
  put('JOINTS', jt); put('PARTS', pt); put('MATERIALS', mt);
  fs.writeFileSync(specPath, s);
}
console.log(`hyena_blockout.glb: ${(total / 1024).toFixed(0)} KB · ${JOINTS.length} joints · ${PARTS.length} parts · ${PARTS.reduce((a, p) => a + p.geo.i.length / 3, 0)} tris`);
