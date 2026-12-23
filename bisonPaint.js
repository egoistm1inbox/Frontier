import { clamp, smooth } from './bisonMotion.js?v=65';

const mix = (a, b, t) => a + (b - a) * t;
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const lerp = (a, b, t) => ({ x: mix(a.x, b.x, t), y: mix(a.y, b.y, t), z: mix(a.z, b.z, t) });

// Hand-painted volumes in model space. These are deliberately anatomical brushes,
// not a nearest-bone assignment: the falloffs are tuned to the scanned fur/skin.
export function capsule(point, a, b, radiusA, radiusB = radiusA, feather = 0.025) {
  const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
  const length = dx * dx + dy * dy + dz * dz || 1;
  const t = clamp(((point.x - a.x) * dx + (point.y - a.y) * dy + (point.z - a.z) * dz) / length);
  const center = lerp(a, b, t), radius = mix(radiusA, radiusB, t);
  return 1 - smooth(radius, radius + feather, distance(point, center));
}

export function ellipsoid(point, center, radii, feather = 0.025) {
  const d = Math.hypot((point.x - center.x) / radii.x, (point.y - center.y) / radii.y, (point.z - center.z) / radii.z);
  return 1 - smooth(1, 1 + feather, d);
}

function bodyPaint(x, y, z) {
  const head = 1 - smooth(-0.36, -0.22, x);
  const neck = (1 - head) * (1 - smooth(-0.20, -0.04, x));
  const chest = (1 - head - neck) * (1 - smooth(-0.03, 0.17, x));
  const pelvis = (1 - head - neck) * smooth(0.15, 0.32, x);
  const spine = (1 - head - neck) * smooth(-0.02, 0.10, x) * (1 - smooth(0.18, 0.31, x));
  const remainder = Math.max(0, 1 - head - neck - chest - pelvis - spine);
  const result = { head, neck, chest, spine, pelvis, root: remainder };
  const chestFur = smooth(-0.22, -0.17, x) * (1 - smooth(-0.10, -0.04, x)) * (1 - smooth(0.30, 0.36, y)) * smooth(0.055, 0.09, Math.abs(z));
  if (chestFur > 0) { for (const name of Object.keys(result)) result[name] *= 1 - chestFur; result.chest += chestFur; }
  if (head > 0) {
    const jaw = (1 - smooth(-0.42, -0.33, x)) * (1 - smooth(0.34, 0.39, y)) * smooth(0.27, 0.31, y) * (1 - smooth(0.04, 0.08, Math.abs(z)));
    if (jaw > 0) { result.head *= 1 - jaw; result.jaw = head * jaw; }
    const ear = smooth(-0.34, -0.28, x) * (1 - smooth(-0.25, -0.20, x)) * smooth(0.47, 0.50, y) * (1 - smooth(0.54, 0.57, y)) * smooth(0.075, 0.10, Math.abs(z)) * (1 - smooth(0.13, 0.15, Math.abs(z)));
    if (ear > 0) { result.head *= 1 - ear; result[z < 0 ? 'earLeft' : 'earRight'] = head * ear; }
  }
  return result;
}

function limbPaint(point, leg) {
  const { x, y, z } = point, side = Math.sign(z) || leg.side;
  if (side !== leg.side) return { mask: 0, bones: {} };
  const distalLateral = smooth(0.015, 0.035, Math.abs(z));
  const lateral = mix(distalLateral, smooth(0.035, 0.065, Math.abs(z)), smooth(0.075, 0.16, y));
  const frontEnd = mix(-0.005, 0.065, smooth(0.22, 0.34, y));
  const longitudinal = leg.front ? smooth(-0.18, -0.12, x) * (1 - smooth(-0.055, frontEnd, x)) : smooth(0.19, 0.25, x);
  const vertical = 1 - smooth(leg.front ? 0.32 : 0.34, leg.front ? 0.42 : 0.44, y);
  const flap = leg.front ? smooth(-0.085, -0.055, x) * (1 - smooth(-0.025, 0.005, x)) * smooth(0.105, 0.125, Math.abs(z)) * (1 - smooth(0.15, 0.17, Math.abs(z))) * smooth(0.12, 0.15, y) * (1 - smooth(0.22, 0.27, y)) : 0;
  const envelope = Math.max(lateral * longitudinal * vertical, flap);
  if (envelope <= 0) return { mask: 0, bones: {} };
  const upper = capsule(point, leg.hip, leg.knee, leg.front ? 0.085 : 0.105, leg.front ? 0.065 : 0.080, 0.035);
  const lower = capsule(point, leg.knee, leg.ankle, leg.front ? 0.065 : 0.075, leg.front ? 0.047 : 0.060, 0.030);
  const ankle = capsule(point, leg.ankle, leg.foot, leg.front ? 0.047 : 0.055, leg.front ? 0.040 : 0.045, 0.025);
  const foot = ellipsoid(point, { x: leg.foot.x, y: 0.020, z: leg.foot.z }, { x: leg.front ? 0.065 : 0.075, y: 0.050, z: leg.front ? 0.050 : 0.060 }, 0.22);
  const hoofBand = (1 - smooth(leg.front ? 0.060 : 0.065, leg.front ? 0.105 : 0.115, y)) * (leg.front ? 1 - smooth(0.055, 0.090, Math.abs(x - leg.foot.x)) : 1 - smooth(0.060, 0.095, Math.abs(x - leg.foot.x)));
  const bones = {};
  if (leg.front) {
    bones.Upper = upper * smooth(0.20, 0.30, y);
    bones.Lower = Math.max(lower * smooth(0.10, 0.16, y) * (1 - smooth(0.23, 0.31, y)), flap);
    bones.Ankle = ankle * smooth(0.055, 0.085, y) * (1 - smooth(0.13, 0.21, y));
    bones.Foot = Math.max(foot, hoofBand) * (1 - smooth(0.045, 0.110, y));
  } else {
    bones.Upper = upper * smooth(0.24, 0.32, y);
    bones.Lower = lower * smooth(0.22, 0.28, y) * (1 - smooth(0.29, 0.36, y));
    bones.Ankle = ankle * smooth(0.065, 0.12, y) * (1 - smooth(0.20, 0.28, y));
    bones.Foot = Math.max(foot, hoofBand) * (1 - smooth(0.045, 0.110, y));
  }
  const distal = (1 - smooth(0.20, 0.26, y)) * (leg.front ? smooth(-0.16, -0.11, x) * (1 - smooth(-0.055, -0.015, x)) : smooth(0.26, 0.30, x) * (1 - smooth(0.43, 0.48, x))) * mix(distalLateral, smooth(0.045, 0.075, Math.abs(z)), smooth(0.075, 0.16, y));
  let sum = Object.values(bones).reduce((a, b) => a + b, 0);
  if (distal > 0 && sum < 1) {
    const fallback = y < (leg.front ? 0.085 : 0.10) ? 'Foot' : y < (leg.front ? 0.16 : 0.23) ? 'Ankle' : 'Lower';
    const missing = (1 - sum) * distal; bones[fallback] = (bones[fallback] || 0) + missing; sum += missing;
  }
  const mask = Math.max(Math.min(1, sum), distal) * envelope;
  if (sum) for (const key of Object.keys(bones)) bones[key] /= sum;
  return { mask, bones };
}

function tailPaint(x, y, z, onTail = false) {
  const mask = onTail ? 1 - smooth(0.43, 0.49, y) :
    smooth(0.38, 0.47, x) * (1 - smooth(0.39, 0.49, y)) * (1 - smooth(0.045, 0.095, Math.abs(z)));
  // The source tail hangs downward, rather than extending along X.
  const tip = 1 - smooth(0.27, 0.32, y);
  const base = smooth(0.36, 0.42, y);
  return { mask, bones: { tail1: base, tail2: (1 - base) * (1 - tip), tail3: (1 - base) * tip } };
}

function adjacency(indices, count) {
  const edges = Array.from({ length: count }, () => []);
  if (!indices) return edges;
  for (let j = 0; j < indices.length; j += 3) {
    const a = indices[j], b = indices[j + 1], c = indices[j + 2];
    edges[a].push(b, c); edges[b].push(a, c); edges[c].push(a, b);
  }
  return edges;
}

// Identify the actual narrow tail shells from triangle connectivity and their
// measured bounds. The adjacent rump is a different, much larger surface.
export function classifyTail(positions, triangles) {
  const count = positions.length / 3, edges = adjacency(triangles, count);
  const seen = new Uint8Array(count), tail = new Uint8Array(count), junction = new Uint8Array(count);
  for (let start = 0; start < count; start++) {
    if (seen[start]) continue;
    const queue = [start]; seen[start] = 1;
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < queue.length; i++) {
      const j = queue[i];
      for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], positions[j * 3 + k]); max[k] = Math.max(max[k], positions[j * 3 + k]); }
      for (const n of edges[j]) if (!seen[n]) { seen[n] = 1; queue.push(n); }
    }
    if (min[0] > 0.43 && max[0] > 0.47 && min[1] > 0.20 && max[1] < 0.50 && min[2] > -0.03 && max[2] < 0.03) {
      for (const j of queue) tail[j] = 1;
    }
  }
  const groups = new Map();
  for (let j = 0; j < count; j++) {
    const key = `${positions[j * 3].toFixed(6)},${positions[j * 3 + 1].toFixed(6)},${positions[j * 3 + 2].toFixed(6)}`;
    if (!groups.has(key)) groups.set(key, []); groups.get(key).push(j);
  }
  for (const group of groups.values()) {
    if (group.some(j => tail[j]) && group.some(j => !tail[j])) for (const j of group) junction[j] = 1;
  }
  return { tail, junction };
}

// The source has separate hanging fur islands that overlap the forelegs in
// projection. They reach the shoulder but not the hoof; keep them on the body
// instead of letting their tips inherit the nearby lower leg. No vertex IDs
// are baked into this classification: it follows topology and measured bounds.
function frontFurIslands(positions, edges) {
  const count = positions.length / 3, seen = new Uint8Array(count), fur = new Uint8Array(count);
  for (let start = 0; start < count; start++) {
    if (seen[start]) continue;
    const q = [start]; seen[start] = 1;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let k = 0; k < q.length; k++) {
      const j = q[k], x = positions[j * 3], y = positions[j * 3 + 1], z = positions[j * 3 + 2];
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); z0 = Math.min(z0, z); z1 = Math.max(z1, z);
      for (const n of edges[j]) if (!seen[n]) { seen[n] = 1; q.push(n); }
    }
    if (q.length >= 100 && x0 < -0.10 && x1 > -0.15 && x1 < 0.05 && x1 - x0 > 0.10 && y0 > 0.17 && y0 < 0.30 && y1 > 0.36 && Math.min(Math.abs(z0), Math.abs(z1)) > 0.05 && Math.max(Math.abs(z0), Math.abs(z1)) > 0.12 && z0 * z1 > 0) {
      for (const j of q) fur[j] = 1;
    }
  }
  return fur;
}

// Smooth across connected surfaces, preserving hoof cores and the face.
// Weld coincident seam vertices on every pass to keep adjacent islands joined.
function smoothTransitions(values, positions, edges, boneCount, tailJunction, tailVertices) {
  const count = positions.length / 3, locked = new Uint8Array(count);
  const duplicate = new Map();
  for (let j = 0; j < count; j++) {
    const x = positions[j * 3], y = positions[j * 3 + 1], z = positions[j * 3 + 2];
    const key = `${x.toFixed(6)},${y.toFixed(6)},${z.toFixed(6)}`;
    if (!duplicate.has(key)) duplicate.set(key, []); duplicate.get(key).push(j);
    if (tailJunction?.[j] || y < 0.075 || (y > 0.43 && !tailVertices?.[j]) || x < -0.34) locked[j] = 1;
  }
  for (const group of duplicate.values()) {
    if (group.length < 2) continue;
    for (let k = 0; k < boneCount; k++) {
      let sum = 0; for (const j of group) sum += values[j * boneCount + k];
      sum /= group.length; for (const j of group) values[j * boneCount + k] = sum;
    }
  }
  for (let pass = 0; pass < 20; pass++) {
    const next = values.slice();
    for (let j = 0; j < count; j++) {
      if (locked[j] || !edges[j].length) continue;
      for (let k = 0; k < boneCount; k++) {
        let sum = 0; for (const n of edges[j]) sum += values[n * boneCount + k];
        next[j * boneCount + k] = mix(values[j * boneCount + k], sum / edges[j].length, 0.20);
      }
    }
    values = next;
    // Every pass sees the same values across UV and material seams. Otherwise
    // a locked fur island pulls against a separately smoothed leg island.
    for (const group of duplicate.values()) {
      if (group.length < 2) continue;
      for (let k = 0; k < boneCount; k++) {
        let sum = 0; for (const j of group) sum += values[j * boneCount + k];
        sum /= group.length; for (const j of group) values[j * boneCount + k] = sum;
      }
    }
  }
  // The tail is a narrow shell with numerous attachment seam vertices.
  // Diffuse its free vertices further so the fixed rump seam cannot create
  // abrupt weight cliffs and long spikes as the tail swings.
  if (tailVertices) for (let pass = 0; pass < 60; pass++) {
    const next = values.slice();
    for (let j = 0; j < count; j++) {
      if (!tailVertices[j] || locked[j] || !edges[j].length) continue;
      for (let k = 0; k < boneCount; k++) {
        let sum = 0; for (const n of edges[j]) sum += values[n * boneCount + k];
        next[j * boneCount + k] = mix(values[j * boneCount + k], sum / edges[j].length, 0.20);
      }
    }
    values = next;
    for (const group of duplicate.values()) {
      if (group.length < 2 || !tailVertices[group[0]]) continue;
      for (let k = 0; k < boneCount; k++) {
        let sum = 0; for (const j of group) sum += values[j * boneCount + k];
        sum /= group.length; for (const j of group) values[j * boneCount + k] = sum;
      }
    }
  }
  return values;
}

export function paintWeights(positions, rig, triangles) {
  const count = positions.length / 3, boneCount = rig.bones.length;
  const edges = triangles ? adjacency(triangles, count) : null, fur = edges ? frontFurIslands(positions, edges) : null;
  const tailParts = triangles ? classifyTail(positions, triangles) : null;
  let values = new Float32Array(count * boneCount);
  for (let j = 0; j < count; j++) {
    const point = { x: positions[j * 3], y: positions[j * 3 + 1], z: positions[j * 3 + 2] };
    const body = bodyPaint(point.x, point.y, point.z);
    const leg = rig.legs[(point.x < 0.12 ? 0 : 2) + (point.z < 0 ? 0 : 1)];
    const limb = limbPaint(point, leg);
    if (fur?.[j]) limb.mask = 0;
    const tail = tailPaint(point.x, point.y, point.z, !!tailParts?.tail[j]);
    if (tailParts && (!tailParts.tail[j] || tailParts.junction[j])) tail.mask = 0;
    const out = values.subarray(j * boneCount, (j + 1) * boneCount);
    for (const [name, weight] of Object.entries(body)) if (rig.index[name] !== undefined) out[rig.index[name]] += weight * (1 - limb.mask);
    for (const [suffix, weight] of Object.entries(limb.bones)) out[rig.index[leg.name + suffix]] += weight * limb.mask;
    if (tail.mask) {
      for (let k = 0; k < boneCount; k++) out[k] *= 1 - tail.mask;
      for (const [name, weight] of Object.entries(tail.bones)) out[rig.index[name]] += weight * tail.mask;
    }
    let total = 0; for (let k = 0; k < boneCount; k++) total += out[k];
    if (total > 0) for (let k = 0; k < boneCount; k++) out[k] /= total;
    else out[rig.index.root] = 1;
  }
  if (edges) values = smoothTransitions(values, positions, edges, boneCount, tailParts?.junction, tailParts?.tail);
  const indices = new Uint16Array(count * 4), weights = new Float32Array(count * 4);
  for (let j = 0; j < count; j++) {
    const list = [];
    for (let k = 0; k < boneCount; k++) if (values[j * boneCount + k] > 0.00001) list.push([k, values[j * boneCount + k]]);
    list.sort((a, b) => b[1] - a[1]);
    const top = list.slice(0, 4), total = top.reduce((sum, entry) => sum + entry[1], 0) || 1;
    for (let k = 0; k < 4; k++) { indices[j * 4 + k] = top[k]?.[0] ?? 0; weights[j * 4 + k] = top[k]?.[1] / total || 0; }
  }
  return { indices, weights };
}

export const WEIGHT_MAGIC = 0x31574642;
export function encodeWeights(skin, count, boneCount) {
  const output = new ArrayBuffer(12 + count * 12), view = new DataView(output);
  view.setUint32(0, WEIGHT_MAGIC, true); view.setUint32(4, count, true); view.setUint32(8, boneCount, true);
  for (let j = 0; j < count; j++) {
    const base = 12 + j * 12;
    for (let k = 0; k < 4; k++) view.setUint16(base + k * 2, skin.indices[j * 4 + k], true);
    const values = [0, 0, 0, 0]; let sum = 0;
    for (let k = 0; k < 4; k++) { values[k] = Math.round(skin.weights[j * 4 + k] * 255); sum += values[k]; }
    let largest = 0; for (let k = 1; k < 4; k++) if (values[k] > values[largest]) largest = k;
    values[largest] += 255 - sum;
    for (let k = 0; k < 4; k++) view.setUint8(base + 8 + k, values[k]);
  }
  return output;
}

export function decodeWeights(buffer, count, boneCount) {
  const view = new DataView(buffer);
  if (view.byteLength !== 12 + count * 12 || view.getUint32(0, true) !== WEIGHT_MAGIC || view.getUint32(4, true) !== count || view.getUint32(8, true) !== boneCount) throw Error('Bison hand-painted weight map mismatch');
  const indices = new Uint16Array(count * 4), weights = new Float32Array(count * 4);
  for (let j = 0; j < count; j++) {
    const base = 12 + j * 12;
    for (let k = 0; k < 4; k++) {
      const index = view.getUint16(base + k * 2, true);
      if (index >= boneCount) throw Error('Bison hand-painted bone index mismatch');
      indices[j * 4 + k] = index; weights[j * 4 + k] = view.getUint8(base + 8 + k) / 255;
    }
  }
  return { indices, weights };
}
