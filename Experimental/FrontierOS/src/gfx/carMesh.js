// Procedural vehicle mesh generator.
// Produces two meshes: "shell" (body, glass, wheels, wing, ground) and "internals"
// (engine, gearbox, drivetrain, suspension, chassis) used by the X-ray view.
// Vertex layout (14 floats): pos3, normal3, color3, metallic, roughness, emissive, pearl, part
import { mat4, vec3, hexToRgb, smooth, clamp, lerp } from './math.js';

export const PART = {
  BODY: 0, GLASS: 1, ROOF: 2, ACCENT: 3, TIRE: 4, RIM: 5, CALIPER: 6, HEADLIGHT: 7, TAILLIGHT: 8,
  ENGINE: 9, GEARBOX: 10, DRIVESHAFT: 11, DIFF: 12, AXLE: 13, SUSPENSION: 14, DISC: 15, WING: 16,
  CHASSIS: 17, COOLING: 18, EXHAUST: 19, INTERIOR: 20, DECAL: 21, GROUND: 31,
};
export const SYSTEMS = {
  overview: [],
  suspension: [PART.SUSPENSION],
  drivetrain: [PART.DRIVESHAFT, PART.DIFF, PART.AXLE],
  gearbox: [PART.GEARBOX],
  engine: [PART.ENGINE, PART.EXHAUST, PART.COOLING],
  tires: [PART.TIRE, PART.RIM],
  brakes: [PART.DISC, PART.CALIPER],
  aero: [PART.WING, PART.ACCENT],
};
export const FINISHES = {
  gloss: { metallic: 0.0, rough: 0.1, pearl: 0 },
  metallic: { metallic: 0.62, rough: 0.26, pearl: 0 },
  pearl: { metallic: 0.3, rough: 0.16, pearl: 1 },
  satin: { metallic: 0.25, rough: 0.48, pearl: 0 },
  matte: { metallic: 0.0, rough: 0.9, pearl: 0 },
  chrome: { metallic: 1.0, rough: 0.035, pearl: 0 },
  carbon: { metallic: 0.25, rough: 0.3, pearl: -1 },
};
export const STRIDE = 14;

const L = 4.5;                 // body length (m)
const WHEELBASE = 2.62;
const AXLE_F = WHEELBASE / 2, AXLE_R = -WHEELBASE / 2;
const WHEEL_R = 0.345;

export class MeshBuilder {
  constructor() { this.data = []; this.idx = []; this.edges = []; this.n = 0; this.m = mat4.identity(); this.mirror = false; }
  setMatrix(m) { this.m = m; this.mirror = (m[0] * (m[5] * m[10] - m[6] * m[9]) - m[4] * (m[1] * m[10] - m[2] * m[9]) + m[8] * (m[1] * m[6] - m[2] * m[5])) < 0; }
  vert(p, nrm, col, mat, part) {
    const m = this.m;
    const x = m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12];
    const y = m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13];
    const z = m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14];
    let n = [m[0] * nrm[0] + m[4] * nrm[1] + m[8] * nrm[2], m[1] * nrm[0] + m[5] * nrm[1] + m[9] * nrm[2], m[2] * nrm[0] + m[6] * nrm[1] + m[10] * nrm[2]];
    n = vec3.norm(n);
    this.data.push(x, y, z, n[0], n[1], n[2], col[0], col[1], col[2], mat.metallic, mat.rough, mat.emissive || 0, mat.pearl || 0, part);
    return this.n++;
  }
  /** Fast path: append `count` corners (pos3/nrm3 in typed arrays) as triangles under the current matrix. */
  bulkTris(pos, nrm, count, col, mat, part) {
    const m = this.m, d = this.data, base = this.n;
    for (let i = 0; i < count; i++) {
      const o = i * 3, px = pos[o], py = pos[o + 1], pz = pos[o + 2], nx0 = nrm[o], ny0 = nrm[o + 1], nz0 = nrm[o + 2];
      const nx = m[0] * nx0 + m[4] * ny0 + m[8] * nz0, ny = m[1] * nx0 + m[5] * ny0 + m[9] * nz0, nz = m[2] * nx0 + m[6] * ny0 + m[10] * nz0;
      const l = Math.hypot(nx, ny, nz) || 1;
      d.push(m[0] * px + m[4] * py + m[8] * pz + m[12], m[1] * px + m[5] * py + m[9] * pz + m[13], m[2] * px + m[6] * py + m[10] * pz + m[14],
        nx / l, ny / l, nz / l, col[0], col[1], col[2], mat.metallic, mat.rough, mat.emissive || 0, mat.pearl || 0, part);
    }
    this.n += count;
    for (let i = 0; i < count; i += 3) this.tri(base + i, base + i + 1, base + i + 2);
    return base;
  }
  tri(a, b, c) { if (this.mirror) this.idx.push(a, c, b); else this.idx.push(a, b, c); }
  quad(a, b, c, d) { this.tri(a, b, c); this.tri(a, c, d); }
  line(a, b) { this.edges.push(a, b); }
  build() {
    return { vertices: new Float32Array(this.data), indices: new Uint32Array(this.idx), edges: new Uint32Array(this.edges), vertexCount: this.n };
  }
}

// --- transforms -------------------------------------------------------------
export const T = (x, y, z) => { const m = mat4.identity(); m[12] = x; m[13] = y; m[14] = z; return m; };
export const S = (x, y, z) => { const m = mat4.identity(); m[0] = x; m[5] = y; m[10] = z; return m; };
export const RX = (a) => { const m = mat4.identity(), c = Math.cos(a), s = Math.sin(a); m[5] = c; m[6] = s; m[9] = -s; m[10] = c; return m; };
export const RY = (a) => { const m = mat4.identity(), c = Math.cos(a), s = Math.sin(a); m[0] = c; m[2] = -s; m[8] = s; m[10] = c; return m; };
export const RZ = (a) => { const m = mat4.identity(), c = Math.cos(a), s = Math.sin(a); m[0] = c; m[1] = s; m[4] = -s; m[5] = c; return m; };
export const mul = (...ms) => ms.reduce((a, b) => mat4.multiply(a, b));

// --- primitives -------------------------------------------------------------
export function box(b, c, size, col, mat, part, rot = mat4.identity(), pre = mat4.identity()) {
  const saved = b.m; b.setMatrix(mul(saved, pre, T(c[0], c[1], c[2]), rot));
  const [hx, hy, hz] = [size[0] / 2, size[1] / 2, size[2] / 2];
  const faces = [
    [[1, 0, 0], [[hx, -hy, -hz], [hx, hy, -hz], [hx, hy, hz], [hx, -hy, hz]]],
    [[-1, 0, 0], [[-hx, -hy, hz], [-hx, hy, hz], [-hx, hy, -hz], [-hx, -hy, -hz]]],
    [[0, 1, 0], [[-hx, hy, -hz], [-hx, hy, hz], [hx, hy, hz], [hx, hy, -hz]]],
    [[0, -1, 0], [[-hx, -hy, hz], [-hx, -hy, -hz], [hx, -hy, -hz], [hx, -hy, hz]]],
    [[0, 0, 1], [[hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz], [-hx, -hy, hz]]],
    [[0, 0, -1], [[-hx, -hy, -hz], [-hx, hy, -hz], [hx, hy, -hz], [hx, -hy, -hz]]],
  ];
  for (const [n, ps] of faces) {
    const i = ps.map((p) => b.vert(p, n, col, mat, part));
    b.quad(i[0], i[1], i[2], i[3]);
    b.line(i[0], i[1]); b.line(i[1], i[2]); b.line(i[2], i[3]); b.line(i[3], i[0]);
  }
  b.setMatrix(saved);
}

// Cylinder along local X axis, centered at origin of the given local matrix.
export function cylinder(b, local, r, len, seg, col, mat, part, caps = true, meridianEvery = 4) {
  const saved = b.m; b.setMatrix(mul(saved, local));
  const h = len / 2, ringA = [], ringB = [];
  for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * Math.PI * 2, cy = Math.cos(a), sz = Math.sin(a);
    ringA.push(b.vert([-h, cy * r, sz * r], [0, cy, sz], col, mat, part));
    ringB.push(b.vert([h, cy * r, sz * r], [0, cy, sz], col, mat, part));
  }
  for (let i = 0; i < seg; i++) {
    b.quad(ringA[i], ringA[i + 1], ringB[i + 1], ringB[i]);
    b.line(ringA[i], ringA[i + 1]); b.line(ringB[i], ringB[i + 1]);
    if (i % meridianEvery === 0) b.line(ringA[i], ringB[i]);
  }
  if (caps) {
    for (const [sx, nx] of [[-h, -1], [h, 1]]) {
      const c = b.vert([sx, 0, 0], [nx, 0, 0], col, mat, part), ring = [];
      for (let i = 0; i <= seg; i++) { const a = (i / seg) * Math.PI * 2; ring.push(b.vert([sx, Math.cos(a) * r, Math.sin(a) * r], [nx, 0, 0], col, mat, part)); }
      for (let i = 0; i < seg; i++) b.tri(c, ring[i], ring[i + 1]);
    }
  }
  b.setMatrix(saved);
}

// Surface of revolution around local X. profile: [[x, r], ...]
function lathe(b, local, profile, seg, col, mat, part, edgeRings = true, meridianEvery = 2) {
  const saved = b.m; b.setMatrix(mul(saved, local));
  const n = profile.length, grid = [];
  for (let j = 0; j < n; j++) {
    const p0 = profile[Math.max(0, j - 1)], p1 = profile[Math.min(n - 1, j + 1)];
    const dx = p1[0] - p0[0], dr = p1[1] - p0[1];
    const ln = Math.hypot(dx, dr) || 1, nx = -dr / ln, nr = dx / ln;
    const row = [];
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      row.push(b.vert([profile[j][0], profile[j][1] * c, profile[j][1] * s], [nx, nr * c, nr * s], col, mat, part));
    }
    grid.push(row);
  }
  for (let j = 0; j < n - 1; j++) for (let i = 0; i < seg; i++) {
    b.quad(grid[j][i], grid[j + 1][i], grid[j + 1][i + 1], grid[j][i + 1]);
    if (i % meridianEvery === 0) b.line(grid[j][i], grid[j + 1][i]);
  }
  if (edgeRings) for (let j = 0; j < n; j++) for (let i = 0; i < seg; i++) b.line(grid[j][i], grid[j][i + 1]);
  b.setMatrix(saved);
}

// Tube between two points (for arms, pipes)
function tube(b, a, c, r, col, mat, part, seg = 8) {
  const d = vec3.sub(c, a), len = vec3.len(d);
  if (len < 1e-5) return;
  const dir = vec3.scale(d, 1 / len);
  // build basis rotating X axis -> dir
  const yaw = Math.atan2(-dir[2], dir[0]);
  const pitch = Math.asin(clamp(dir[1], -1, 1));
  const mid = vec3.lerp(a, c, 0.5);
  cylinder(b, mul(T(mid[0], mid[1], mid[2]), RY(yaw), RZ(pitch)), r, len, seg, col, mat, part, false, 2);
}

function helix(b, base, top, r, turns, col, mat, part) {
  const steps = Math.round(turns * 16);
  let prev = -1;
  const d = vec3.sub(top, base), len = vec3.len(d), dir = vec3.scale(d, 1 / len);
  let u = vec3.norm(vec3.cross(dir, [0, 0, 1])); if (vec3.len(vec3.cross(dir, [0, 0, 1])) < 1e-3) u = [1, 0, 0];
  const v = vec3.cross(dir, u);
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, a = t * turns * Math.PI * 2;
    const p = vec3.add(vec3.add(base, vec3.scale(dir, t * len)), vec3.add(vec3.scale(u, Math.cos(a) * r), vec3.scale(v, Math.sin(a) * r)));
    const id = b.vert(p, vec3.add(vec3.scale(u, Math.cos(a)), vec3.scale(v, Math.sin(a))), col, mat, part);
    if (prev >= 0) b.line(prev, id);
    prev = id;
  }
}

// --- body profile -----------------------------------------------------------
function keyed(keys, t) {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 0; i < keys.length - 1; i++) {
    const [t0, v0] = keys[i], [t1, v1] = keys[i + 1];
    if (t <= t1) { const u = (t - t0) / (t1 - t0); const s = u * u * (3 - 2 * u); return v0 + (v1 - v0) * s; }
  }
  return keys[keys.length - 1][1];
}
const BELT = [[0, 0.82], [0.06, 0.9], [0.18, 0.92], [0.34, 0.9], [0.55, 0.84], [0.74, 0.72], [0.9, 0.6], [1, 0.46]];
const ROOF = [[0, 0.84], [0.08, 0.93], [0.2, 0.98], [0.3, 1.06], [0.42, 1.15], [0.52, 1.165], [0.6, 1.12], [0.68, 0.98], [0.77, 0.77], [0.9, 0.62], [1, 0.47]];

function bodyHalfWidth(t) {
  const bump = (c) => Math.exp(-(((t - c) / 0.07) ** 2));
  const tF = (AXLE_F + L / 2) / L, tR = (AXLE_R + L / 2) / L;
  return 0.985 - 0.17 * Math.pow(smooth(0.8, 1.0, t), 1.4) - 0.07 * smooth(0.1, 0.0, t) + 0.03 * bump(tF) + 0.035 * bump(tR) - 0.03 * Math.exp(-(((t - 0.5) / 0.12) ** 2));
}

function buildBody(b, paint) {
  const N = 64, P = 10;
  const pos = [], cab = [];
  const ts = [];
  for (let i = 0; i <= N; i++) ts.push(0.5 - 0.5 * Math.cos((Math.PI * i) / N));
  const GROUND = 0.15;
  for (let i = 0; i <= N; i++) {
    const t = ts[i], z = t * L - L / 2;
    let w = bodyHalfWidth(t), yb = keyed(BELT, t), yr = keyed(ROOF, t);
    const c = smooth(0.2, 0.34, t) * smooth(0.79, 0.66, t);
    cab.push(c);
    let yLow = GROUND, ySill = 0.3;
    const gw = lerp(w * 0.86, w * 0.7, c), rw = lerp(w * 0.66, w * 0.52, c);
    let pts = [
      [0, yLow], [w * 0.9, yLow], [w, ySill], [w * 1.0, lerp(ySill, yb, 0.55)], [w * 0.975, yb - 0.05],
      [w * 0.9, yb], [gw, yb + (yr - yb) * 0.12], [lerp(gw, rw, 0.55), yb + (yr - yb) * 0.62], [rw, yr - 0.012], [0, yr],
    ];
    // wheel arches
    for (const az of [AXLE_F, AXLE_R]) {
      const dz = z - az, R = 0.44;
      if (Math.abs(dz) < R) {
        const ay = WHEEL_R + Math.sqrt(R * R - dz * dz);
        pts[1][1] = Math.max(pts[1][1], ay - 0.03);
        pts[2][1] = Math.max(pts[2][1], ay);
        pts[3][1] = Math.max(pts[3][1], ay + 0.05);
        pts[1][0] = Math.min(pts[1][0], w * 0.86);
      }
    }
    // rounded ends
    let e = 1;
    if (t > 0.965) e = Math.sqrt(Math.max(0, 1 - ((t - 0.965) / 0.035) ** 2));
    if (t < 0.025) e = Math.sqrt(Math.max(0, 1 - ((0.025 - t) / 0.025) ** 2));
    if (e < 1) {
      const midY = 0.36 + (t > 0.5 ? 0 : 0.14);
      pts = pts.map(([x, y]) => [x * (0.25 + 0.75 * e), midY + (y - midY) * (0.15 + 0.85 * e)]);
    }
    pos.push(pts.map(([x, y]) => [x, y, z]));
  }
  // smooth normals on the right-half grid
  const nrm = pos.map((row) => row.map(() => [0, 0, 0]));
  for (let i = 0; i < N; i++) for (let j = 0; j < P - 1; j++) {
    const a = pos[i][j], bb = pos[i + 1][j], c = pos[i + 1][j + 1], d = pos[i][j + 1];
    const n = vec3.cross(vec3.sub(c, a), vec3.sub(d, bb));
    for (const [ii, jj] of [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]]) { const q = nrm[ii][jj]; q[0] += n[0]; q[1] += n[1]; q[2] += n[2]; }
  }
  for (let i = 0; i <= N; i++) for (let j = 0; j < P; j++) {
    let n = vec3.norm(nrm[i][j]);
    const p = pos[i][j], mid = [0, 0.5, p[2]];
    if (vec3.dot(n, vec3.sub(p, mid)) < 0) n = vec3.scale(n, -1);
    if (j === 0 || j === P - 1) { n[0] = 0; n = vec3.norm(n); }
    nrm[i][j] = n;
  }
  const z2t = (i) => ts[i];
  const zone = (k) => paint[k] || paint.body;
  const fin = (k) => { const f = FINISHES[zone(k).finish] || FINISHES.gloss; return { metallic: f.metallic, rough: f.rough, pearl: f.pearl, emissive: 0 }; };
  const col = (k) => hexToRgb(zone(k).color);
  const glassTint = hexToRgb(paint.glass ? paint.glass.color : '#0b1014').map((v) => v * 0.5);
  const M = {
    body: [col('body'), fin('body'), PART.BODY],
    roof: [col('roof'), fin('roof'), PART.ROOF],
    accent: [col('accent'), fin('accent'), PART.ACCENT],
    glass: [glassTint, { metallic: 0.0, rough: 0.03, pearl: 0, emissive: 0 }, PART.GLASS],
    head: [[0.85, 0.92, 1.0], { metallic: 0, rough: 0.2, emissive: 1.2 }, PART.HEADLIGHT],
    tail: [[1.0, 0.06, 0.08], { metallic: 0, rough: 0.2, emissive: 1.1 }, PART.TAILLIGHT],
  };
  const pick = (i, j) => {
    const t = (z2t(i) + z2t(i + 1)) / 2, c = (cab[i] + cab[i + 1]) / 2;
    if (j <= 1) return M.accent;
    if (j >= 6 && c > 0.6) {
      if (j === 8 && t > 0.43 && t < 0.62) return M.roof;
      if (j === 7 && t > 0.45 && t < 0.6) return M.roof;
      return M.glass;
    }
    if (j === 4 && t > 0.905 && t < 0.965) return M.head;
    if ((j === 4 || j === 5) && t > 0.012 && t < 0.05) return M.tail;
    if (j === 8 && t < 0.2 && t > 0.06) return M.roof;
    return M.body;
  };
  for (const side of [1, -1]) {
    b.setMatrix(side === 1 ? mat4.identity() : S(-1, 1, 1));
    const vid = [];
    for (let i = 0; i < N; i++) for (let j = 0; j < P - 1; j++) {
      const [c, m, part] = pick(i, j);
      const ids = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]].map(([ii, jj]) => b.vert(pos[ii][jj], nrm[ii][jj], c, m, part));
      b.quad(ids[0], ids[1], ids[2], ids[3]);
      b.line(ids[0], ids[1]);
      if (i % 2 === 0) b.line(ids[0], ids[3]);
      vid.push(ids);
    }
  }
  b.setMatrix(mat4.identity());
}

function buildWheel(b, local, opts, paint, side) {
  const W = opts.width, R = WHEEL_R, rr = 0.25;
  const tireCol = [0.035, 0.035, 0.04], tireMat = { metallic: 0, rough: 0.85 };
  const rimF = FINISHES[paint.rims.finish] || FINISHES.metallic;
  const rimCol = hexToRgb(paint.rims.color), rimMat = { metallic: rimF.metallic, rough: rimF.rough, pearl: rimF.pearl };
  const calCol = hexToRgb(paint.calipers.color), calMat = { metallic: 0.2, rough: 0.3 };
  const hw = W / 2;
  lathe(b, local, [[-hw, rr], [-hw, 0.3], [-hw + 0.025, 0.333], [-hw + 0.06, R], [hw - 0.06, R], [hw - 0.025, 0.333], [hw, 0.3], [hw, rr]], 32, tireCol, tireMat, PART.TIRE, true, 2);
  // rim barrel + lip
  lathe(b, local, [[hw - 0.005, rr], [hw - 0.02, rr - 0.012], [-hw + 0.02, rr - 0.012]], 32, rimCol.map((v) => v * 0.55), rimMat, PART.RIM, false, 4);
  // spokes
  const spokes = opts.spokes || 10, face = hw - 0.035;
  for (let k = 0; k < spokes; k++) {
    const a = (k / spokes) * Math.PI * 2;
    box(b, [face, 0, 0], [0.035, 0.034, 0.2], rimCol, rimMat, PART.RIM, mul(RX(a), T(0, 0, 0.13), RY(-0.18)), local);
  }
  cylinder(b, mul(local, T(face + 0.01, 0, 0)), 0.065, 0.05, 16, rimCol, rimMat, PART.RIM, true, 4);
  // brake disc + caliper
  cylinder(b, mul(local, T(-0.02, 0, 0)), 0.2, 0.032, 28, [0.35, 0.35, 0.37], { metallic: 0.9, rough: 0.35 }, PART.DISC, true, 2);
  const ca = side.front ? 2.2 : 0.9;
  box(b, [-0.02, 0, 0], [0.08, 0.06, 0.15], calCol, calMat, PART.CALIPER, mul(RX(ca), T(0, 0, 0.17)), local);
}

export function wingMesh(b, paint, level, enabled) {
  if (!enabled) return;
  const c = hexToRgb(paint.accent.color), f = FINISHES[paint.accent.finish] || FINISHES.carbon;
  const m = { metallic: f.metallic, rough: f.rough, pearl: f.pearl };
  const ang = -0.05 - level * 0.35, z = -2.02, y = 1.12 + level * 0.06;
  for (const x of [-0.45, 0.45]) box(b, [x, y - 0.13, z + 0.06], [0.03, 0.28, 0.18], c, m, PART.WING, RX(0.2));
  box(b, [0, y, z], [1.86, 0.025, 0.32], c, m, PART.WING, RX(ang));
  for (const x of [-0.94, 0.94]) box(b, [x, y + 0.02, z], [0.02, 0.16, 0.38], c, m, PART.WING);
}

export function buildInternals(b, opts) {
  const metal = [0.5, 0.52, 0.55], mm = { metallic: 0.8, rough: 0.4 };
  // chassis tub
  for (const x of [-0.58, 0.58]) box(b, [x, 0.24, 0], [0.08, 0.1, 3.6], metal, mm, PART.CHASSIS);
  for (const z of [-1.7, -0.95, 0.0, 0.9, 1.7]) box(b, [0, 0.24, z], [1.16, 0.07, 0.07], metal, mm, PART.CHASSIS);
  // roll hoop
  const hoop = [];
  for (let i = 0; i <= 10; i++) { const a = Math.PI * (i / 10); hoop.push([Math.cos(a) * 0.6, 0.3 + Math.sin(a) * 0.78, -0.25]); }
  for (let i = 0; i < hoop.length - 1; i++) tube(b, hoop[i], hoop[i + 1], 0.025, metal, mm, PART.CHASSIS, 6);
  tube(b, [0.55, 1.0, -0.25], [0.4, 0.6, 0.95], 0.02, metal, mm, PART.CHASSIS, 6);
  tube(b, [-0.55, 1.0, -0.25], [-0.4, 0.6, 0.95], 0.02, metal, mm, PART.CHASSIS, 6);
  // engine (mid, V8-ish)
  box(b, [0, 0.46, -0.62], [0.5, 0.36, 0.86], metal, mm, PART.ENGINE);
  for (const s of [-1, 1]) {
    box(b, [s * 0.2, 0.7, -0.62], [0.2, 0.18, 0.8], metal, mm, PART.ENGINE, RZ(s * 0.5));
    for (let k = 0; k < 4; k++) cylinder(b, mul(T(s * 0.26, 0.8, -0.95 + k * 0.22), RZ(Math.PI / 2 - s * 0.5)), 0.055, 0.1, 10, metal, mm, PART.ENGINE, true, 3);
  }
  box(b, [0, 0.86, -0.62], [0.2, 0.12, 0.7], metal, mm, PART.ENGINE);
  // gearbox / transaxle
  box(b, [0, 0.42, -1.45], [0.36, 0.32, 0.5], metal, mm, PART.GEARBOX);
  box(b, [0, 0.36, -1.82], [0.24, 0.24, 0.28], metal, mm, PART.GEARBOX);
  // exhaust
  for (const s of [-1, 1]) {
    tube(b, [s * 0.3, 0.55, -0.9], [s * 0.42, 0.42, -1.6], 0.04, metal, mm, PART.EXHAUST);
    tube(b, [s * 0.42, 0.42, -1.6], [s * 0.3, 0.42, -2.2], 0.045, metal, mm, PART.EXHAUST);
    cylinder(b, mul(T(s * 0.3, 0.42, -2.22), RY(Math.PI / 2)), 0.06, 0.1, 12, metal, mm, PART.EXHAUST, true, 3);
  }
  // cooling
  for (const s of [-1, 1]) box(b, [s * 0.62, 0.42, 1.78], [0.4, 0.3, 0.05], metal, mm, PART.COOLING, RY(s * 0.6));
  box(b, [0, 0.4, 2.0], [0.7, 0.26, 0.05], metal, mm, PART.COOLING, RX(0.4));
  // interior
  const seat = [0.12, 0.12, 0.13];
  for (const s of [-1, 1]) {
    box(b, [s * 0.32, 0.3, 0.2], [0.42, 0.1, 0.5], seat, mm, PART.INTERIOR);
    box(b, [s * 0.32, 0.62, -0.08], [0.42, 0.6, 0.1], seat, mm, PART.INTERIOR, RX(-0.25));
  }
  lathe(b, mul(T(0.32, 0.72, 0.62), RY(Math.PI / 2), RX(0), RZ(0)), [[-0.015, 0.16], [0.015, 0.16], [0.015, 0.14], [-0.015, 0.14]], 16, seat, mm, PART.INTERIOR, false, 4);
  // drivetrain
  const awd = opts.drivetrain === 'AWD', fwd = opts.drivetrain === 'FWD';
  if (!fwd) box(b, [0, 0.34, AXLE_R], [0.3, 0.26, 0.28], metal, mm, PART.DIFF);
  if (awd || fwd) {
    tube(b, [0, 0.36, -0.15], [0, 0.34, AXLE_F - 0.16], 0.04, metal, mm, PART.DRIVESHAFT, 10);
    box(b, [0, 0.34, AXLE_F], [0.3, 0.24, 0.26], metal, mm, PART.DIFF);
  }
  const xw = 0.8;
  for (const [az, driven] of [[AXLE_F, awd || fwd], [AXLE_R, !fwd]]) {
    for (const s of [-1, 1]) {
      if (driven) tube(b, [s * 0.15, 0.34, az], [s * (xw - 0.06), WHEEL_R, az], 0.03, metal, mm, PART.AXLE, 8);
      // suspension: A-arms + coilover
      tube(b, [s * 0.55, 0.22, az - 0.2], [s * (xw - 0.08), 0.24, az], 0.018, metal, mm, PART.SUSPENSION, 6);
      tube(b, [s * 0.55, 0.22, az + 0.2], [s * (xw - 0.08), 0.24, az], 0.018, metal, mm, PART.SUSPENSION, 6);
      tube(b, [s * 0.5, 0.5, az - 0.15], [s * (xw - 0.1), 0.48, az], 0.016, metal, mm, PART.SUSPENSION, 6);
      tube(b, [s * 0.5, 0.5, az + 0.15], [s * (xw - 0.1), 0.48, az], 0.016, metal, mm, PART.SUSPENSION, 6);
      const base = [s * (xw - 0.14), 0.26, az + (az > 0 ? -0.08 : 0.08)], top = [s * 0.5, 0.74, az + (az > 0 ? -0.12 : 0.12)];
      tube(b, base, vec3.lerp(base, top, 0.75), 0.022, metal, mm, PART.SUSPENSION, 8);
      helix(b, vec3.lerp(base, top, 0.12), vec3.lerp(base, top, 0.9), 0.055, 6 * (opts.springVisual || 1), metal, mm, PART.SUSPENSION);
    }
  }
  // steering rack
  tube(b, [-0.5, 0.32, AXLE_F + 0.12], [0.5, 0.32, AXLE_F + 0.12], 0.025, metal, mm, PART.SUSPENSION, 8);
}

export function groundMesh(b) {
  const m = { metallic: 0, rough: 1 }, c = [0, 0, 0], s = 9;
  const a = b.vert([-s, 0, -s], [0, 1, 0], c, m, PART.GROUND), bb = b.vert([s, 0, -s], [0, 1, 0], c, m, PART.GROUND);
  const cc = b.vert([s, 0, s], [0, 1, 0], c, m, PART.GROUND), d = b.vert([-s, 0, s], [0, 1, 0], c, m, PART.GROUND);
  b.quad(a, d, cc, bb);
}

export const DEFAULT_PAINT = {
  body: { color: '#d8dde3', finish: 'pearl' },
  roof: { color: '#0d0f12', finish: 'gloss' },
  accent: { color: '#16181b', finish: 'carbon' },
  rims: { color: '#202326', finish: 'satin' },
  calipers: { color: '#ff6a13', finish: 'gloss' },
  glass: { color: '#0b1218', finish: 'gloss' },
  livery: { type: 'none', color: '#ff6a13', width: 0.18, offset: 0.0 },
  // race number decals (see gfx/decals.js)
  number: { on: false, value: '7', font: 'sans', color: '#0d0f12', plate: 'circle', plateColor: '#f4f5f7', spots: ['doors', 'hood'], size: 1 },
};

/**
 * @param {object} geo  { rideFront, rideRear (mm offsets), camberFront, camberRear (deg),
 *                        tireWidthF, tireWidthR (mm), wing (0..1), wingEnabled, drivetrain, spokes }
 * @param {object} paint see DEFAULT_PAINT
 */
export function buildCar(geo = {}, paint = DEFAULT_PAINT) {
  paint = { ...DEFAULT_PAINT, ...paint };
  const g = { rideFront: 0, rideRear: 0, camberFront: -1.5, camberRear: -1, tireWidthF: 265, tireWidthR: 305, wing: 0.4, wingEnabled: true, drivetrain: 'AWD', spokes: 10, ...geo };
  const shell = new MeshBuilder(), inner = new MeshBuilder();
  groundMesh(shell);
  const rf = g.rideFront / 1000, rr = g.rideRear / 1000;
  const lift = (rf + rr) / 2, pitch = Math.atan2(rr - rf, WHEELBASE);
  const bodyM = mul(T(0, lift, 0), RX(pitch)); // +pitch drops the nose (+z) when the rear sits higher
  shell.setMatrix(bodyM); buildBody(shell, paint);
  shell.setMatrix(bodyM); wingMesh(shell, paint, g.wing, g.wingEnabled);
  inner.setMatrix(bodyM); buildInternals(inner, g);
  // wheels
  const wheels = [
    { z: AXLE_F, x: 0.95, w: g.tireWidthF / 1000, camber: g.camberFront, front: true },
    { z: AXLE_R, x: 0.965, w: g.tireWidthR / 1000, camber: g.camberRear, front: false },
  ];
  for (const wh of wheels) for (const s of [1, -1]) {
    const cam = (wh.camber * Math.PI) / 180;
    const local = mul(T(s * (wh.x - wh.w / 2 + 0.02), WHEEL_R, wh.z), S(s, 1, 1), RZ(-cam));
    shell.setMatrix(mat4.identity());
    buildWheel(shell, local, { width: wh.w, spokes: g.spokes }, paint, { front: wh.front });
  }
  return { shell: shell.build(), internals: inner.build(), meta: { length: L, wheelbase: WHEELBASE } };
}
