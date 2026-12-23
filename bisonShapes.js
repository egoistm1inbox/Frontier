import { clamp, smooth } from './bisonMotion.js?v=65';
import { ellipsoid } from './bisonPaint.js?v=65';

export const SHAPE_NAMES = ['shoulderLeft', 'shoulderRight', 'haunchLeft', 'haunchRight', 'hockLeft', 'hockRight', 'spineGather', 'spineExtend'];

// Relative, hand-painted muscle volumes. The hoof and face are deliberately
// outside these masks so ground contact and expression stay rigid.
export function makeShapeKeys(positions, triangles) {
  const keys = SHAPE_NAMES.map((name) => ({ name, data: new Float32Array(positions.length) }));
  for (let j = 0; j < positions.length / 3; j++) {
    const x = positions[j * 3], y = positions[j * 3 + 1], z = positions[j * 3 + 2], point = { x, y, z };
    const side = z < 0 ? 0 : 1, sign = side ? 1 : -1, lateral = smooth(0.055, 0.095, Math.abs(z));
    const shoulder = ellipsoid(point, { x: -0.10, y: 0.33, z: sign * 0.13 }, { x: 0.12, y: 0.12, z: 0.09 }, 0.30) * smooth(-0.20, -0.13, x) * (1 - smooth(0.03, 0.08, x)) * smooth(0.19, 0.28, y) * (1 - smooth(0.39, 0.46, y)) * lateral;
    const haunch = ellipsoid(point, { x: 0.30, y: 0.32, z: sign * 0.13 }, { x: 0.14, y: 0.13, z: 0.10 }, 0.30) * smooth(0.22, 0.29, y) * (1 - smooth(0.39, 0.46, y)) * lateral;
    const hock = ellipsoid(point, { x: 0.39, y: 0.19, z: sign * 0.11 }, { x: 0.07, y: 0.07, z: 0.06 }, 0.30) * smooth(0.11, 0.16, y) * (1 - smooth(0.23, 0.29, y)) * lateral;
    const torso = ellipsoid(point, { x: 0.08, y: 0.46, z: 0 }, { x: 0.30, y: 0.14, z: 0.20 }, 0.30) * smooth(0.34, 0.40, y) * (1 - smooth(0.55, 0.61, y));
    const set = (index, dx, dy, dz) => { const data = keys[index].data; data[j * 3] = dx; data[j * 3 + 1] = dy; data[j * 3 + 2] = dz; };
    set(side, -0.008 * shoulder, 0.008 * shoulder, sign * 0.010 * shoulder);
    set(2 + side, -0.010 * haunch, 0.010 * haunch, sign * 0.014 * haunch);
    set(4 + side, -0.006 * hock, 0.004 * hock, sign * 0.004 * hock);
    set(6, -0.040 * (x - 0.08) * torso, 0.022 * torso, 0);
    set(7, 0.040 * (x - 0.08) * torso, -0.014 * torso, 0);
  }
  if (triangles) addMorphNormals(keys, positions, triangles);
  return keys;
}

// The original mesh has UV seams and separate fur islands. Weld exact duplicate
// positions only for normal deltas; never weld distant surfaces across the body.
function addMorphNormals(keys, positions, triangles) {
  const count = positions.length / 3, base = new Float32Array(count * 3), faces = new Float32Array(triangles.length), groups = new Map();
  for (let j = 0; j < count; j++) {
    const key = `${positions[j * 3].toFixed(6)},${positions[j * 3 + 1].toFixed(6)},${positions[j * 3 + 2].toFixed(6)}`;
    if (!groups.has(key)) groups.set(key, []); groups.get(key).push(j);
  }
  const welded = [...groups.values()].filter((group) => group.length > 1);
  function face(a, b, c, delta, output, offset) {
    const ax = positions[a * 3] + (delta?.[a * 3] || 0), ay = positions[a * 3 + 1] + (delta?.[a * 3 + 1] || 0), az = positions[a * 3 + 2] + (delta?.[a * 3 + 2] || 0);
    const bx = positions[b * 3] + (delta?.[b * 3] || 0), by = positions[b * 3 + 1] + (delta?.[b * 3 + 1] || 0), bz = positions[b * 3 + 2] + (delta?.[b * 3 + 2] || 0);
    const cx = positions[c * 3] + (delta?.[c * 3] || 0), cy = positions[c * 3 + 1] + (delta?.[c * 3 + 1] || 0), cz = positions[c * 3 + 2] + (delta?.[c * 3 + 2] || 0);
    const ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az;
    output[offset] = uy * vz - uz * vy; output[offset + 1] = uz * vx - ux * vz; output[offset + 2] = ux * vy - uy * vx;
  }
  const add = (array, j, f, x, y, z) => { array[j * 3] += x * f; array[j * 3 + 1] += y * f; array[j * 3 + 2] += z * f; };
  for (let j = 0; j < triangles.length; j += 3) {
    const a = triangles[j], b = triangles[j + 1], c = triangles[j + 2]; face(a, b, c, null, faces, j);
    for (const v of [a, b, c]) add(base, v, 1, faces[j], faces[j + 1], faces[j + 2]);
  }
  for (const group of welded) {
    const x = group.reduce((sum, j) => sum + base[j * 3], 0), y = group.reduce((sum, j) => sum + base[j * 3 + 1], 0), z = group.reduce((sum, j) => sum + base[j * 3 + 2], 0);
    for (const j of group) { base[j * 3] = x; base[j * 3 + 1] = y; base[j * 3 + 2] = z; }
  }
  for (const key of keys) {
    const current = base.slice(), active = new Uint8Array(count), delta = new Float32Array(count * 3), f = new Float32Array(3);
    for (let j = 0; j < count; j++) if (key.data[j * 3] || key.data[j * 3 + 1] || key.data[j * 3 + 2]) active[j] = 1;
    for (let j = 0; j < triangles.length; j += 3) {
      const a = triangles[j], b = triangles[j + 1], c = triangles[j + 2]; if (!active[a] && !active[b] && !active[c]) continue;
      face(a, b, c, key.data, f, 0);
      for (const v of [a, b, c]) add(current, v, 1, f[0] - faces[j], f[1] - faces[j + 1], f[2] - faces[j + 2]);
    }
    for (const group of welded) {
      const x = group.reduce((sum, j) => sum + current[j * 3] - base[j * 3], 0), y = group.reduce((sum, j) => sum + current[j * 3 + 1] - base[j * 3 + 1], 0), z = group.reduce((sum, j) => sum + current[j * 3 + 2] - base[j * 3 + 2], 0);
      for (const j of group) { current[j * 3] = base[j * 3] + x; current[j * 3 + 1] = base[j * 3 + 1] + y; current[j * 3 + 2] = base[j * 3 + 2] + z; }
    }
    for (let j = 0; j < count; j++) {
      const x = base[j * 3], y = base[j * 3 + 1], z = base[j * 3 + 2], nx = current[j * 3], ny = current[j * 3 + 1], nz = current[j * 3 + 2];
      const oldLength = Math.hypot(x, y, z), newLength = Math.hypot(nx, ny, nz);
      if (oldLength > 1e-12 && newLength > 1e-12) { delta[j * 3] = nx / newLength - x / oldLength; delta[j * 3 + 1] = ny / newLength - y / oldLength; delta[j * 3 + 2] = nz / newLength - z / oldLength; }
    }
    key.normal = delta;
  }
}

export function muscleDrivers(gait, legs, spine) {
  const fast = gait === 'gallop' || gait === 'charge', factor = fast ? 1 : gait === 'trot' ? 0.70 : 0.45;
  const values = new Array(SHAPE_NAMES.length).fill(0);
  for (let i = 0; i < 4; i++) {
    const leg = legs[i], flex = leg.fold ?? leg.swing;
    if (i < 2) values[i] = clamp((flex * 0.50 + (leg.load || 0) * 0.45 + Math.abs(leg.upper) * 0.12) * factor);
    else { values[i] = clamp((flex * 0.45 + (leg.load || 0) * 0.65 + Math.abs(leg.lower) * 0.10) * factor); values[i + 2] = clamp((Math.abs(leg.ankle) * 0.70 + flex * 0.20 + (leg.load || 0) * 0.20) * factor); }
  }
  values[6] = clamp(spine); values[7] = clamp(-spine);
  return values;
}
