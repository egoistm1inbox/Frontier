// Seabed life: kelp forests, seagrass meadows, coral reefs (brain, branching, table, sea fans), tube sponges,
// anemones, starfish, urchins and rocks. Every species is a procedural mesh drawn instanced, swaying in the current.
import { Geo } from './gl.js';
import { rng, simplex, fbm } from './noise.js';
import { v3 } from './math.js';
import { heightAt, normalAt, kelpAt, grassAt, reefAt, rockAt, inBasin } from './world.js';

const TAU = Math.PI * 2;

// ---------------------------------------------------------------------------------------------- meshes
function tube(g, p0, p1, r0, r1, sides, v0, v1, sway0 = 0, sway1 = 0, uvx = 0) {
  const d = v3.norm(v3.sub(p1, p0));
  const a = Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const s = v3.norm(v3.cross(a, d)), t = v3.cross(d, s);
  const base = g.n;
  for (let k = 0; k <= 1; k++) {
    const p = k ? p1 : p0, r = k ? r1 : r0;
    for (let i = 0; i <= sides; i++) {
      const ang = (i / sides) * TAU, n = v3.add(v3.scale(s, Math.cos(ang)), v3.scale(t, Math.sin(ang)));
      g.vert(v3.add(p, v3.scale(n, r)), n, [uvx + i / sides, k ? v1 : v0], k ? sway1 : sway0);
    }
  }
  for (let i = 0; i < sides; i++) g.quad(base + i, base + i + 1, base + sides + 2 + i, base + sides + 1 + i);
}
function sphere(g, c, r, segs, rings, yMin = -1, disp = null, uv = [0, 0]) {
  const base = g.n;
  for (let j = 0; j <= rings; j++) {
    const v = j / rings, phi = Math.acos(1 - 2 * v * (1 - (yMin + 1) / 2) );
    for (let i = 0; i <= segs; i++) {
      const th = (i / segs) * TAU;
      let n = [Math.sin(phi) * Math.cos(th), Math.cos(phi), Math.sin(phi) * Math.sin(th)];
      const rr = disp ? r * disp(n) : r;
      g.vert([c[0] + n[0] * rr, c[1] + n[1] * rr, c[2] + n[2] * rr], n, [uv[0] || i / segs, uv[1]], 0);
    }
  }
  for (let j = 0; j < rings; j++) for (let i = 0; i < segs; i++) { const a = base + j * (segs + 1) + i; g.quad(a, a + segs + 1, a + segs + 2, a + 1); }
}

function kelpMesh() {
  const g = new Geo(), S = 30, W = 0.006, R = rng(5);
  // stipe as two crossed ribbons
  for (const ax of [[1, 0, 0], [0, 0, 1]]) {
    const b = g.n, nrm = ax[0] ? [0, 0, 1] : [1, 0, 0];
    for (let k = 0; k <= S; k++) { const y = k / S; for (const s of [-1, 1]) g.vert([ax[0] * W * s, y, ax[2] * W * s], nrm, [s * 0.5 + 0.5, y], y); }
    for (let k = 0; k < S; k++) g.quad(b + k * 2, b + k * 2 + 1, b + k * 2 + 3, b + k * 2 + 2);
  }
  // blades with a gas bladder at each base, spiralling up the stipe
  for (let k = 3; k < S + 2; k++) {
    const y0 = Math.min(0.995, k / S + (R() - 0.5) * 0.02), th = k * 2.4 + R() * 0.5;
    const d = [Math.cos(th), 0, Math.sin(th)], wd = [-Math.sin(th), 0, Math.cos(th)];
    const L = 0.06 + R() * 0.04 - y0 * 0.02, Wd = 0.012 + R() * 0.008, b = g.n, SEG = 6;
    const base = v3.add([0, y0, 0], v3.scale(d, 0.012));
    const pt = (s) => v3.add(base, v3.add(v3.scale(d, s * L * 0.5 + s * s * L * 0.15), [0, s * L * 0.85 - s * s * L * 0.2, 0]));
    for (let i = 0; i <= SEG; i++) {
      const s = i / SEG, p = pt(s), tg = v3.norm(v3.sub(pt(Math.min(1, s + 0.05)), pt(Math.max(0, s - 0.05)))), n = v3.norm(v3.cross(tg, wd));
      const w = Wd * Math.sin(Math.PI * (0.08 + s * 0.92)) * (1 + 0.15 * Math.sin(s * 23));
      g.vert(v3.add(p, v3.scale(wd, -w)), n, [0, p[1]], p[1]); g.vert(v3.add(p, v3.scale(wd, w)), n, [1, p[1]], p[1]);
    }
    for (let i = 0; i < SEG; i++) g.quad(b + i * 2, b + i * 2 + 1, b + i * 2 + 3, b + i * 2 + 2);
    const bb = g.n; sphere(g, base, 0.0045, 6, 4); for (let q = bb; q < g.n; q++) { g.v[q * 9 + 7] = y0; g.v[q * 9 + 8] = y0; g.v[q * 9 + 6] = 0.5; }
  }
  return g;
}
function grassMesh() {
  const g = new Geo(), R = rng(11), SEG = 5;
  for (let b = 0; b < 7; b++) {
    const a = R() * TAU, r = R() * 0.35, ox = Math.cos(a) * r, oz = Math.sin(a) * r, h = 0.55 + R() * 0.45, lean = (R() - 0.3) * 0.5, th = R() * TAU;
    const d = [Math.cos(th), 0, Math.sin(th)], wd = [-Math.sin(th), 0, Math.cos(th)], base = g.n, W = 0.035 + R() * 0.02;
    for (let i = 0; i <= SEG; i++) {
      const s = i / SEG, p = [ox + d[0] * lean * s * s * h, s * h, oz + d[2] * lean * s * s * h], w = W * (1 - s * 0.85);
      const n = v3.norm(v3.cross([d[0] * lean * 2 * s, 1, d[2] * lean * 2 * s], wd));
      g.vert(v3.add(p, v3.scale(wd, -w)), n, [0, s], s * h); g.vert(v3.add(p, v3.scale(wd, w)), n, [1, s], s * h);
    }
    for (let i = 0; i < SEG; i++) g.quad(base + i * 2, base + i * 2 + 1, base + i * 2 + 3, base + i * 2 + 2);
  }
  return g;
}
function brainMesh() {
  const g = new Geo();
  sphere(g, [0, -0.25, 0], 1, 30, 18, -0.2, (n) => (1 + 0.05 * simplex(n[0] * 3, n[2] * 3 + n[1] * 2)) * (n[1] > 0 ? 0.85 : 0.8));
  for (let q = 0; q < g.n; q++) g.v[q * 9 + 1] = Math.max(-0.3, g.v[q * 9 + 1]);
  return g.normals();
}
function branchMesh(seed) {
  const g = new Geo(), R = rng(seed);
  const grow = (p, d, len, r, depth) => {
    const q = v3.add(p, v3.scale(d, len));
    tube(g, p, q, r, r * 0.72, 6, 0, 0);
    if (depth >= 4) { sphere(g, q, r * 0.75, 6, 4); return; }
    const kids = depth === 0 ? 3 : 2 + (R() < 0.45 ? 1 : 0);
    for (let k = 0; k < kids; k++) {
      const ang = 0.35 + R() * 0.45, az = R() * TAU;
      const side = v3.norm(v3.cross(d, [Math.cos(az), 0.01, Math.sin(az)]));
      let nd = v3.norm(v3.add(v3.scale(d, Math.cos(ang)), v3.scale(side, Math.sin(ang))));
      nd = v3.norm(v3.add(nd, [0, 0.25, 0]));
      grow(q, nd, len * (0.7 + R() * 0.2), r * 0.72, depth + 1);
    }
  };
  grow([0, -0.05, 0], [0, 1, 0], 0.32, 0.07, 0);
  let my = 0; for (let q = 0; q < g.n; q++) my = Math.max(my, g.v[q * 9 + 1]);
  for (let q = 0; q < g.n; q++) { g.v[q * 9 + 7] = g.v[q * 9 + 1] / my; g.v[q * 9 + 8] = 0; }
  return g;
}
function fanMesh() {
  const g = new Geo(), S = 10;
  for (let j = 0; j <= S; j++) for (let i = 0; i <= S; i++) {
    const u = i / S, v = j / S, x = u - 0.5, z = 0.1 * Math.sin(x * 3.2) + 0.04 * v;
    g.vert([x, v, z], v3.norm([-0.32 * Math.cos(x * 3.2), 0, 1]), [u, v], v);
  }
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { const a = j * (S + 1) + i; g.quad(a, a + 1, a + S + 2, a + S + 1); }
  tube(g, [0, -0.05, 0.0], [0, 0.12, 0.0], 0.03, 0.02, 5, 0, 0.1);
  return g;
}
function spongeMesh() {
  const g = new Geo(), R = rng(21), SIDES = 14;
  for (let k = 0; k < 5; k++) {
    const a = k * 1.3 + R(), r0 = k ? 0.18 + R() * 0.12 : 0, cx = Math.cos(a) * r0, cz = Math.sin(a) * r0;
    const h = 0.55 + R() * 0.45 - (k ? 0.1 : 0), rad = 0.1 + R() * 0.05, lean = [cx * 0.4, 0, cz * 0.4];
    const ring = (y, r, inner) => { const b = g.n; for (let i = 0; i <= SIDES; i++) { const th = (i / SIDES) * TAU, n = [Math.cos(th), 0, Math.sin(th)], c = v3.add([cx, 0, cz], v3.scale(lean, y)); g.vert([c[0] + n[0] * r, y, c[2] + n[2] * r], inner ? v3.scale(n, -1) : n, [inner ? 2 + i / SIDES : i / SIDES, y / h], 0); } return b; };
    const RINGS = 6; let prev = null;
    for (let j = 0; j <= RINGS; j++) { const y = (j / RINGS) * h, r = rad * (1 + 0.25 * Math.sin(j * 0.9) - 0.1 * (j / RINGS)); const b = ring(y, r, false); if (prev !== null) for (let i = 0; i < SIDES; i++) g.quad(prev + i, prev + i + 1, b + i + 1, b + i); prev = b; }
    const topR = rad * (1 + 0.25 * Math.sin(RINGS * 0.9) - 0.1);
    const outer = ring(h, topR, false), inner = ring(h, topR * 0.78, true), deep = ring(h * 0.25, topR * 0.7, true);
    for (let i = 0; i < SIDES; i++) { g.quad(outer + i, outer + i + 1, inner + i + 1, inner + i); g.quad(inner + i, inner + i + 1, deep + i + 1, deep + i); }
    for (let q = outer; q < outer + SIDES + 1; q++) { g.v[q * 9 + 4] = 1; g.v[q * 9 + 3] = 0; g.v[q * 9 + 5] = 0; }
  }
  return g;
}
function anemoneMesh() {
  const g = new Geo(), R = rng(31);
  tube(g, [0, -0.1, 0], [0, 0.22, 0], 0.22, 0.26, 16, 0, 0.1);
  const disc = g.n; g.vert([0, 0.25, 0], [0, 1, 0], [0.5, 0.1], 0);
  for (let i = 0; i <= 16; i++) { const th = (i / 16) * TAU; g.vert([Math.cos(th) * 0.26, 0.22, Math.sin(th) * 0.26], [0, 1, 0], [0.5, 0.1], 0); }
  for (let i = 0; i < 16; i++) g.tri(disc, disc + 1 + i, disc + 2 + i);
  for (let k = 0; k < 64; k++) {
    const th = R() * TAU, rr = 0.06 + Math.sqrt(R()) * 0.19, base = [Math.cos(th) * rr, 0.23, Math.sin(th) * rr];
    const out = [Math.cos(th), 0, Math.sin(th)], L = 0.3 + R() * 0.25, SEG = 5;
    let p = base;
    for (let i = 0; i < SEG; i++) {
      const s0 = i / SEG, s1 = (i + 1) / SEG;
      const dir = v3.norm(v3.add([0, 1, 0], v3.scale(out, 0.25 + rr * 3 * s1)));
      const q = v3.add(p, v3.scale(dir, L / SEG));
      tube(g, p, q, 0.018 * (1 - s0 * 0.7), 0.018 * (1 - s1 * 0.7), 4, s0, s1, s0, s1);
      p = q;
    }
  }
  return g;
}
function tableMesh() {
  const g = new Geo(), S = 40;
  tube(g, [0, -0.1, 0], [0, 0.32, 0], 0.09, 0.07, 8, 0, 0.3);
  const rad = (th) => 1 + 0.07 * Math.sin(th * 7) + 0.05 * Math.sin(th * 3 + 1);
  for (const [y, ny] of [[0.4, 1], [0.34, -1]]) {
    const c = g.n; g.vert([0, y - 0.04, 0], [0, ny, 0], [0.5, 1], 0);
    for (let i = 0; i <= S; i++) { const th = (i / S) * TAU, r = rad(th); g.vert([Math.cos(th) * r, y + 0.06 * r, Math.sin(th) * r], [0, ny, 0], [0.5, 1], 0); }
    for (let i = 0; i < S; i++) g.tri(c, c + 1 + i, c + 2 + i);
  }
  return g;
}
function starMesh() {
  const g = new Geo(), S = 80, c = g.n;
  g.vert([0, 0.12, 0], [0, 1, 0]);
  for (let i = 0; i <= S; i++) { const th = (i / S) * TAU, r = 0.18 + 0.82 * Math.pow(Math.abs(Math.cos((th * 5) / 2)), 2.2); g.vert([Math.cos(th) * r, 0.03 + 0.06 * (1 - r), Math.sin(th) * r], [0, 1, 0]); }
  for (let i = 0; i < S; i++) g.tri(c, c + 2 + i, c + 1 + i);
  return g.normals();
}
function urchinMesh() {
  const g = new Geo(), R = rng(41);
  sphere(g, [0, 0.2, 0], 0.32, 12, 8, -0.6);
  for (let k = 0; k < 90; k++) {
    const u = R() * 2 - 1, th = R() * TAU, s = Math.sqrt(1 - u * u), d = [s * Math.cos(th), Math.abs(u) * 0.9 + 0.1, s * Math.sin(th)];
    const p0 = v3.add([0, 0.2, 0], v3.scale(d, 0.3));
    tube(g, p0, v3.add(p0, v3.scale(v3.norm(d), 0.45 + R() * 0.3)), 0.018, 0.002, 3, 0, 1);
  }
  return g;
}
function rockMesh(seed) {
  // subdivided icosahedron, displaced and flattened at the base
  const t = (1 + Math.sqrt(5)) / 2;
  let V = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map(v3.norm);
  let F = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  for (let s = 0; s < 3; s++) {
    const mid = new Map(), m = (a, b) => { const k = a < b ? a + '_' + b : b + '_' + a; if (!mid.has(k)) { V.push(v3.norm(v3.scale(v3.add(V[a], V[b]), 0.5))); mid.set(k, V.length - 1); } return mid.get(k); };
    F = F.flatMap(([a, b, c]) => { const ab = m(a, b), bc = m(b, c), ca = m(c, a); return [[a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]]; });
  }
  const g = new Geo(), o = seed * 13.7;
  for (const p of V) {
    let r = 1 + 0.28 * fbm(p[0] * 1.6 + o, p[2] * 1.6 + p[1] * 1.3, 4) + 0.12 * fbm(p[0] * 5 + p[1] * 3, p[2] * 5 - o, 3);
    const q = [p[0] * r * (1 + (seed % 2) * 0.3), Math.max(-0.35, p[1] * r * 0.72), p[2] * r];
    g.vert(q, p, [0, 0], 0);
  }
  for (const [a, b, c] of F) g.tri(a, b, c);
  return g.normals();
}

// ---------------------------------------------------------------------------------------------- placement
function scatter(R, count, accept, tries = 40) {
  const out = [];
  for (let n = 0; n < count * tries && out.length < count; n++) {
    const x = (R() * 2 - 1) * 230, z = (R() * 2 - 1) * 230;
    if (!inBasin(x, z, 6)) continue;
    if (accept(x, z, R)) out.push([x, z]);
  }
  return out;
}
function clustered(R, centres, per, spread, accept) {
  const out = [];
  for (const [cx, cz] of centres) for (let k = 0; k < per; k++) {
    const a = R() * TAU, r = Math.pow(R(), 0.7) * spread, x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
    if (inBasin(x, z, 4) && accept(x, z, R)) out.push([x, z]);
  }
  return out;
}
const slope = (x, z) => 1 - normalAt(x, z)[1];
const pick = (R, arr) => arr[Math.floor(R() * arr.length)];
const jitterCol = (R, c, k = 0.12) => c.map((v) => Math.max(0, Math.min(1, v * (1 - k + R() * 2 * k))));

export function buildFlora(gl) {
  const R = rng(1234), groups = [];
  const add = (kind, geo, list, opts = {}) => {
    const arr = new Float32Array(list.length * 12);
    list.forEach((it, i) => arr.set(it, i * 12));
    const m = geo.build(gl, { instanced: list.length });
    m.setInstances(arr, list.length);
    groups.push({ kind, mesh: m, sway: opts.sway || 0, freq: opts.freq || 0.8, n: list.length });
  };
  const inst = (x, y, z, yaw, sx, sy, phase, tilt, col, variant = 0) => [x, y, z, yaw, sx, sy, phase, tilt, col[0], col[1], col[2], variant];

  // rocks (4 shapes)
  const rockSpots = scatter(R, 1100, (x, z, r) => r() < 0.12 + rockAt(x, z) * 0.9 && heightAt(x, z) < 60);
  const rockLists = [[], [], [], []];
  rockSpots.forEach(([x, z], i) => {
    const s = 1.2 + Math.pow(R(), 2.2) * (5 + rockAt(x, z) * 9);
    rockLists[i % 4].push(inst(x, heightAt(x, z) - s * 0.25, z, R() * TAU, s * (0.8 + R() * 0.5), s * (0.6 + R() * 0.6), 0, (R() - 0.5) * 0.4, jitterCol(R, pick(R, [[0.42, 0.39, 0.35], [0.36, 0.34, 0.33], [0.5, 0.45, 0.38]])), R()));
  });
  rockLists.forEach((l, i) => add(0, rockMesh(i + 1), l));

  // kelp forests
  const kelp = scatter(R, 340, (x, z, r) => { const k = kelpAt(x, z); return r() < k * k * k && slope(x, z) < 0.45 && heightAt(x, z) < 22; });
  add(1, kelpMesh(), kelp.map(([x, z]) => { const h = 26 + R() * 34; return inst(x, heightAt(x, z) - 0.3, z, R() * TAU, h, h, R() * TAU, 0, jitterCol(R, pick(R, [[0.6, 0.47, 0.17], [0.5, 0.45, 0.16], [0.56, 0.5, 0.22]]), 0.1)); }), { sway: 0.1, freq: 0.55 });

  // seagrass meadows
  const grass = scatter(R, 9000, (x, z, r) => { const g = grassAt(x, z); return r() < g && rockAt(x, z) < 0.35 && slope(x, z) < 0.3 && heightAt(x, z) < 25; }, 12);
  add(2, grassMesh(), grass.map(([x, z]) => { const s = 1.4 + R() * 1.4, h = 0.9 + R() * 1.6; return inst(x, heightAt(x, z) - 0.1, z, R() * TAU, s, h, R() * TAU, 0, jitterCol(R, pick(R, [[0.34, 0.44, 0.2], [0.4, 0.47, 0.22], [0.45, 0.46, 0.2], [0.3, 0.4, 0.22]]), 0.15)); }), { sway: 0.32, freq: 1.1 });

  // reefs: cluster corals around seed points in reef habitat
  const reefOk = (x, z) => reefAt(x, z) > 0.3 && slope(x, z) < 0.55 && heightAt(x, z) < 30;
  const centres = scatter(R, 110, (x, z) => reefAt(x, z) > 0.45 && slope(x, z) < 0.4);
  const C = (per, spread) => clustered(R, centres, per, spread, reefOk);
  add(3, brainMesh(), C(3, 14).map(([x, z]) => { const s = 0.8 + Math.pow(R(), 1.5) * 2.4; return inst(x, heightAt(x, z) - 0.1, z, R() * TAU, s, s * (0.7 + R() * 0.3), 0, 0, jitterCol(R, pick(R, [[0.66, 0.58, 0.36], [0.48, 0.58, 0.32], [0.78, 0.52, 0.5], [0.55, 0.45, 0.62]])), R()); }));
  const br = C(4, 16), half = Math.floor(br.length / 2);
  const brCols = [[0.62, 0.32, 0.78], [0.98, 0.52, 0.26], [0.92, 0.82, 0.36], [0.36, 0.58, 0.9], [0.95, 0.45, 0.6]];
  const brInst = ([x, z]) => { const s = 1.6 + R() * 2.6; return inst(x, heightAt(x, z) - 0.2, z, R() * TAU, s, s, 0, 0, jitterCol(R, pick(R, brCols))); };
  add(4, branchMesh(51), br.slice(0, half).map(brInst));
  add(4, branchMesh(77), br.slice(half).map(brInst));
  add(5, fanMesh(), C(2, 18).map(([x, z]) => { const s = 2 + R() * 3.5; return inst(x, heightAt(x, z) - 0.2, z, R() * TAU, s, s * (0.9 + R() * 0.4), R() * TAU, 0, jitterCol(R, pick(R, [[0.68, 0.2, 0.6], [0.82, 0.2, 0.22], [0.98, 0.52, 0.16], [0.95, 0.85, 0.3]])), R()); }), { sway: 0.05, freq: 0.9 });
  add(6, spongeMesh(), C(2, 16).map(([x, z]) => { const s = 1.6 + R() * 2.4; return inst(x, heightAt(x, z) - 0.15, z, R() * TAU, s, s * (0.8 + R() * 0.6), 0, 0, jitterCol(R, pick(R, [[0.98, 0.8, 0.2], [0.55, 0.26, 0.66], [0.94, 0.45, 0.2], [0.8, 0.22, 0.25]]))); }));
  add(7, anemoneMesh(), C(2, 14).map(([x, z]) => { const s = 1.1 + R() * 1.4; return inst(x, heightAt(x, z) - 0.1, z, R() * TAU, s, s, R() * TAU, 0, jitterCol(R, pick(R, [[0.98, 0.5, 0.72], [0.5, 0.92, 0.55], [0.72, 0.52, 0.98], [0.98, 0.6, 0.3]]))); }), { sway: 0.14, freq: 1.3 });
  add(8, tableMesh(), C(1, 18).map(([x, z]) => { const s = 1.6 + R() * 2.4; return inst(x, heightAt(x, z) - 0.1, z, R() * TAU, s, s * 0.8, 0, (R() - 0.5) * 0.25, jitterCol(R, pick(R, [[0.62, 0.66, 0.46], [0.56, 0.62, 0.72], [0.7, 0.58, 0.45]]))); }));
  add(9, starMesh(), scatter(R, 300, (x, z) => slope(x, z) < 0.3 && heightAt(x, z) < 26).map(([x, z]) => { const s = 0.35 + R() * 0.45; return inst(x, heightAt(x, z) - 0.02, z, R() * TAU, s, s, 0, 0, jitterCol(R, pick(R, [[0.95, 0.42, 0.15], [0.85, 0.18, 0.2], [0.3, 0.45, 0.85], [0.6, 0.3, 0.7]]))); }));
  add(10, urchinMesh(), clustered(R, centres, 3, 20, (x, z) => heightAt(x, z) < 30).map(([x, z]) => { const s = 0.5 + R() * 0.5; return inst(x, heightAt(x, z) - 0.05, z, R() * TAU, s, s, 0, 0, jitterCol(R, pick(R, [[0.28, 0.1, 0.32], [0.12, 0.1, 0.14], [0.4, 0.15, 0.25]]))); }));
  return groups;
}
