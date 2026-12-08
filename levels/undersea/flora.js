// Seabed life: kelp forests, seagrass meadows, coral reefs (brain, branching, table, sea fans), tube sponges,
// anemones, starfish, urchins and rocks. Every species is a procedural mesh drawn instanced, swaying in the current.
import { Geo } from './gl.js';
import { rng, simplex, fbm, ridged } from './noise.js';
import { v3 } from './math.js';
import { heightAt, normalAt, kelpAt, grassAt, reefAt, rockAt, formAt, inBasin, SITES, ARCH, archPoint } from './world.js';

const TAU = Math.PI * 2;

// ---------------------------------------------------------------------------------------------- meshes
const flip = (g) => { for (let k = 0; k < g.i.length; k += 3) { const t = g.i[k + 1]; g.i[k + 1] = g.i[k + 2]; g.i[k + 2] = t; } return g; };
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
// A smooth tapered tube along a polyline (parallel-transported frames, so there are no seams or twists).
// uvY(k) gives each ring's uv.y; sway(k) its sway weight.
function tubePath(g, pts, radii, sides, uvY, sway = () => 0) {
  let prevN = null; const rows = [];
  for (let k = 0; k < pts.length; k++) {
    const t = v3.norm(v3.sub(pts[Math.min(k + 1, pts.length - 1)], pts[Math.max(k - 1, 0)]));
    let n = prevN ? v3.norm(v3.sub(prevN, v3.scale(t, v3.dot(prevN, t)))) : v3.norm(v3.cross(t, Math.abs(t[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
    prevN = n; const b = v3.cross(t, n), base = g.n;
    for (let i = 0; i <= sides; i++) {
      const a = (i / sides) * TAU, d = v3.add(v3.scale(n, Math.cos(a)), v3.scale(b, Math.sin(a)));
      g.vert(v3.add(pts[k], v3.scale(d, radii[k])), d, [i / sides, uvY(k)], sway(k));
    }
    rows.push(base);
  }
  for (let k = 0; k < pts.length - 1; k++) for (let i = 0; i < sides; i++) g.quad(rows[k] + i, rows[k] + i + 1, rows[k + 1] + i + 1, rows[k + 1] + i);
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
    const L = 0.06 + R() * 0.04 - y0 * 0.02, Wd = 0.012 + R() * 0.008, b = g.n, SEG = 10, ph = R() * 6;
    const base = v3.add([0, y0, 0], v3.scale(d, 0.012));
    const pt = (s) => v3.add(base, v3.add(v3.scale(d, s * L * 0.5 + s * s * L * 0.15), [0, s * L * 0.85 - s * s * L * 0.2, 0]));
    for (let i = 0; i <= SEG; i++) {
      const s = i / SEG, p = pt(s), tg = v3.norm(v3.sub(pt(Math.min(1, s + 0.05)), pt(Math.max(0, s - 0.05)))), n = v3.norm(v3.cross(tg, wd));
      const w = Wd * Math.sin(Math.PI * (0.08 + s * 0.92)) * (1 + 0.15 * Math.sin(s * 23));
      // ruffled margins: each edge undulates out of the blade plane on its own rhythm
      const r1 = w * 0.55 * Math.sin(s * 19 + ph) * s, r2 = w * 0.55 * Math.sin(s * 17 + ph + 1.9) * s;
      g.vert(v3.add(v3.add(p, v3.scale(wd, -w)), v3.scale(n, r1)), n, [0, p[1]], p[1]); g.vert(v3.add(v3.add(p, v3.scale(wd, w)), v3.scale(n, r2)), n, [1, p[1]], p[1]);
    }
    for (let i = 0; i < SEG; i++) g.quad(b + i * 2, b + i * 2 + 1, b + i * 2 + 3, b + i * 2 + 2);
    const bb = g.n; sphere(g, base, 0.0045, 6, 4); for (let q = bb; q < g.n; q++) { g.v[q * 9 + 7] = y0; g.v[q * 9 + 8] = y0; g.v[q * 9 + 6] = 0.5; }
  }
  return g;
}
// Seagrass tuft: many narrow strap leaves, arching and twisting, with rounded tips.
function grassMesh() {
  const g = new Geo(), R = rng(11), SEG = 8;
  for (let b = 0; b < 16; b++) {
    const a = R() * TAU, r = Math.sqrt(R()) * 0.28, ox = Math.cos(a) * r, oz = Math.sin(a) * r;
    const h = 0.45 + R() * 0.55, lean = 0.15 + R() * 0.55, th = R() * TAU, tw = (R() - 0.5) * 1.6, W = 0.011 + R() * 0.009;
    const d = [Math.cos(th), 0, Math.sin(th)], base = g.n;
    for (let i = 0; i <= SEG; i++) {
      const s2 = i / SEG, arch = lean * s2 * s2;
      const p = [ox + d[0] * arch * h, h * (s2 - 0.35 * arch * s2), oz + d[2] * arch * h];
      const ang = th + Math.PI / 2 + tw * s2, wd = [Math.cos(ang), 0, Math.sin(ang)];
      const w = W * (s2 > 0.9 ? Math.sqrt(Math.max(0, 1 - (s2 - 0.9) / 0.1)) * 0.9 + 0.1 : 1) * (0.7 + 0.3 * Math.min(1, s2 * 6));
      const tg = v3.norm([d[0] * 2 * lean * s2, 1 - 0.7 * lean * s2, d[2] * 2 * lean * s2]), n = v3.norm(v3.cross(tg, wd));
      g.vert(v3.add(p, v3.scale(wd, -w)), n, [0, s2], p[1]); g.vert(v3.add(p, v3.scale(wd, w)), n, [1, s2], p[1]);
    }
    for (let i = 0; i < SEG; i++) g.quad(base + i * 2, base + i * 2 + 1, base + i * 2 + 3, base + i * 2 + 2);
  }
  return g;
}
function brainMesh() {
  const g = new Geo();
  sphere(g, [0, -0.25, 0], 1, 30, 18, -0.2, (n) => (1 + 0.05 * simplex(n[0] * 3, n[2] * 3 + n[1] * 2)) * (n[1] > 0 ? 0.85 : 0.8));
  for (let q = 0; q < g.n; q++) g.v[q * 9 + 1] = Math.max(-0.3, g.v[q * 9 + 1]);
  return flip(g).normals();
}
// Staghorn coral: smooth, curving, tapering antler branches with rounded pale tips.
function branchMesh(seed) {
  const g = new Geo(), R = rng(seed);
  let maxY = 0;
  const grow = (p, d, len, r, depth) => {
    const pts = [p], radii = [r]; let q = p, dir = d;
    for (let k = 1; k <= 4; k++) {
      dir = v3.norm(v3.add(dir, [(R() - 0.5) * 0.25, 0.06, (R() - 0.5) * 0.25]));
      q = v3.add(q, v3.scale(dir, len / 4)); pts.push(q); radii.push(r * (1 - 0.28 * k / 4));
    }
    maxY = Math.max(maxY, q[1]);
    tubePath(g, pts, radii, 7, (k) => pts[k][1]);
    const rEnd = radii[4];
    if (depth >= 3 || rEnd < 0.018) { const b = g.n; sphere(g, v3.add(q, v3.scale(dir, rEnd * 0.3)), rEnd * 1.05, 7, 4); for (let i = b; i < g.n; i++) g.v[i * 9 + 7] = 99; return; }
    const kids = depth === 0 ? 4 : 2 + (R() < 0.45 ? 1 : 0);
    for (let k = 0; k < kids; k++) {
      const ang = 0.35 + R() * 0.45, az = (k / kids) * TAU + R() * 0.8;
      const side = v3.norm(v3.cross(dir, [Math.cos(az), 0.01, Math.sin(az)]));
      const nd = v3.norm(v3.add(v3.add(v3.scale(dir, Math.cos(ang)), v3.scale(side, Math.sin(ang))), [0, 0.28, 0]));
      grow(q, nd, len * (0.72 + R() * 0.2), rEnd * 0.95, depth + 1);
    }
  };
  grow([0, -0.05, 0], [0, 1, 0], 0.34, 0.075, 0);
  for (let q = 0; q < g.n; q++) { g.v[q * 9 + 7] = g.v[q * 9 + 7] > 50 ? 1 : Math.min(0.95, g.v[q * 9 + 1] / maxY); g.v[q * 9 + 8] = 0; }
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
// Table coral: a scalloped plate (or a stack of plates) on a short stem. uv.x = radius (1 at the rim), uv.y = 1 top, 0 underside.
function tableMesh(tiers = 1) {
  const g = new Geo(), S = 56, RINGS = 6, TH = tiers > 1 ? 0.11 : 0.05;
  tube(g, [0, -0.1, 0], [0, 0.4 + (tiers - 1) * 0.34, 0], 0.09, 0.06, 8, 0, 0.3);
  for (let t = 0; t < tiers; t++) {
    const y0 = 0.4 + t * 0.34, R0 = 1 - t * (tiers > 1 ? 0.24 : 0), ph = t * 1.7, droop = tiers > 1 ? 0.16 : 0;
    const rad = (th) => R0 * (1 + 0.08 * Math.sin(th * 7 + ph) + 0.05 * Math.sin(th * 3 + 1 + ph) + 0.03 * Math.sin(th * 13 + ph));
    const ring = (v, top) => {
      const b = g.n;
      for (let i = 0; i <= S; i++) {
        const th = (i / S) * TAU, r = rad(th) * v;
        const y = y0 + 0.07 * Math.sin(Math.PI * v * 0.85) * R0 - (0.06 + droop) * Math.pow(v, 3) * R0 - (top ? 0 : TH + 0.03 * (1 - v));
        g.vert([Math.cos(th) * r, y, Math.sin(th) * r], [0, top ? 1 : -1, 0], [v, top ? 1 : 0], 0);
      }
      return b;
    };
    const tops = [], bots = [];
    for (let j = 0; j <= RINGS; j++) tops.push(ring(Math.max(0.02, j / RINGS), true));
    for (let j = 0; j <= RINGS; j++) bots.push(ring(Math.max(0.02, j / RINGS), false));
    for (let j = 0; j < RINGS; j++) for (let i = 0; i < S; i++) { g.quad(tops[j] + i, tops[j + 1] + i, tops[j + 1] + i + 1, tops[j] + i + 1); g.quad(bots[j] + i, bots[j] + i + 1, bots[j + 1] + i + 1, bots[j + 1] + i); }
    // rounded lip
    const lt = tops[RINGS], lb = bots[RINGS], lip = g.n;
    for (let i = 0; i <= S; i++) { const a = g.v.slice((lt + i) * 9, (lt + i) * 9 + 3), b2 = g.v.slice((lb + i) * 9, (lb + i) * 9 + 3); const th = (i / S) * TAU; g.vert([(a[0] + b2[0]) * 0.5 * 1.012, (a[1] + b2[1]) * 0.5, (a[2] + b2[2]) * 0.5 * 1.012], [Math.cos(th), 0, Math.sin(th)], [1, 0.5], 0); }
    for (let i = 0; i < S; i++) { g.quad(lt + i, lip + i, lip + i + 1, lt + i + 1); g.quad(lip + i, lb + i, lb + i + 1, lip + i + 1); }
  }
  return flip(g).normals();
}
// Finger / cauliflower coral: a low mound bristling with short capped branches. uv.y 0 base -> 1 tip.
function fingerMesh() {
  const g = new Geo(), R = rng(61);
  sphere(g, [0, -0.2, 0], 0.78, 18, 9, -0.1, (n) => 1 + 0.05 * simplex(n[0] * 4, n[2] * 4), [0, 0]);
  for (let k = 0; k < 85; k++) {
    const u = 0.15 + R() * 0.85, th = R() * TAU, sr = Math.sqrt(1 - u * u);
    const n = v3.norm([sr * Math.cos(th), u, sr * Math.sin(th)]);
    const p0 = v3.add([0, -0.2, 0], v3.scale(n, 0.7));
    let dir = v3.norm(v3.add(n, [0, 1.1, 0])); const L = 0.2 + R() * 0.38, r = 0.05 + R() * 0.04;
    const pts = [p0], radii = [r * 1.15]; let q = p0;
    for (let s2 = 1; s2 <= 3; s2++) { dir = v3.norm(v3.add(dir, [(R() - 0.5) * 0.3, 0.1, (R() - 0.5) * 0.3])); q = v3.add(q, v3.scale(dir, L / 3)); pts.push(q); radii.push(r * (1 - 0.12 * s2) * (1 + 0.1 * Math.sin(s2 * 2.3 + k))); }
    tubePath(g, pts, radii, 7, (s2) => 0.15 + s2 * 0.25);
    const b = g.n; sphere(g, q, radii[3] * 1.04, 7, 4, -0.2); for (let i = b; i < g.n; i++) g.v[i * 9 + 7] = 1;
  }
  return g;
}
// Soft coral tree (Dendronephthya): translucent trunk and branches crowned with clusters of polyps.
// uv.x 0 trunk / 1 polyp, uv.y height fraction.
function softMesh(seed) {
  const g = new Geo(), R = rng(seed);
  const grow = (p, d, len, r, depth) => {
    const mid = v3.add(v3.add(p, v3.scale(d, len * 0.5)), [(R() - 0.5) * len * 0.15, 0, (R() - 0.5) * len * 0.15]), q = v3.add(mid, v3.scale(v3.norm(v3.sub(mid, p)), len * 0.5));
    tubePath(g, [p, mid, q], [r, r * 0.85, r * 0.7], 7, () => 0);
    if (depth >= 3) {
      for (let k = 0; k < 6; k++) { const o = v3.add(q, [(R() - 0.5) * 0.14, (R() - 0.2) * 0.12, (R() - 0.5) * 0.14]); const b = g.n; sphere(g, o, 0.05 + R() * 0.035, 6, 4); for (let i = b; i < g.n; i++) g.v[i * 9 + 6] = 2; }
      return;
    }
    const kids = 2 + (R() < 0.6 ? 1 : 0);
    for (let k = 0; k < kids; k++) {
      const az = R() * TAU, side = v3.norm(v3.cross(d, [Math.cos(az), 0.01, Math.sin(az)]));
      const nd = v3.norm(v3.add(v3.add(v3.scale(d, 0.75), v3.scale(side, 0.65)), [0, 0.3, 0]));
      grow(q, nd, len * (0.62 + R() * 0.2), r * 0.66, depth + 1);
    }
  };
  grow([0, -0.05, 0], [0, 1, 0], 0.42, 0.085, 0);
  let my = 0; for (let q = 0; q < g.n; q++) my = Math.max(my, g.v[q * 9 + 1]);
  for (let q = 0; q < g.n; q++) { g.v[q * 9 + 7] = g.v[q * 9 + 1] / my; g.v[q * 9 + 8] = g.v[q * 9 + 1] / my; }
  return g;
}
// Overhanging rock shelf: a weathered slab, flat-topped with a rounded, undercut edge. Top at y=0, base at y=-1.
function slabMesh(seed) {
  const g = new Geo(), S = 96, o = seed * 7.31;
  const outline = (th) => 1 + 0.22 * fbm(Math.cos(th) * 1.3 + o, Math.sin(th) * 1.3 - o, 3) + 0.06 * Math.sin(th * 5 + o);
  // profile from the centre of the top, over the lip, down the undercut to the centre of the base
  const prof = [[0, 0.04], [0.35, 0.035], [0.65, 0.02], [0.86, 0], [0.95, -0.05], [0.99, -0.14], [1.02, -0.22], [0.97, -0.3], [1.0, -0.4], [0.96, -0.52], [0.93, -0.62], [0.88, -0.74], [0.84, -0.85], [0.66, -0.98], [0.35, -1.02], [0, -1.0]];
  const rows = [];
  prof.forEach(([r, y], j) => {
    const b = g.n;
    for (let i = 0; i <= S; i++) {
      const th = (i / S) * TAU, ol = outline(th), jag = j > 3 && j < 14 ? 0.06 * fbm(th * 6 + o, y * 6, 3) + 0.02 * fbm(th * 22 - o, y * 9, 2) : 0;
      const rr = r * ol * (1 + jag);
      g.vert([Math.cos(th) * rr, y + (j > 0 && j < 15 ? 0.03 * fbm(th * 3, o + j, 2) : 0), Math.sin(th) * rr], [0, 1, 0], [r, j < 4 ? 1 : j > 13 ? 0 : 0.5], 0);
    }
    rows.push(b);
  });
  for (let j = 0; j < prof.length - 1; j++) for (let i = 0; i < S; i++) g.quad(rows[j] + i, rows[j + 1] + i, rows[j + 1] + i + 1, rows[j] + i + 1);
  return flip(g).normals();
}
// The great arch, built in world space along archPoint(): thick legs, an elliptical section and weathered noise.
function archMesh() {
  const g = new Geo(), A = 200, SIDES = 48;
  const P = (s) => { if (s >= 0 && s <= 1) return archPoint(s); const e = s < 0 ? archPoint(0) : archPoint(1); return [e[0], e[1] - Math.abs(s < 0 ? s : s - 1) * 40, e[2]]; };
  const side = [-Math.sin(ARCH.yaw), 0, Math.cos(ARCH.yaw)];          // horizontal, across the span
  const rows = [];
  for (let k = 0; k <= A; k++) {
    const s = -0.12 + (k / A) * 1.24, c = P(s);
    const tg = v3.norm(v3.sub(P(s + 0.004), P(s - 0.004)));
    const nm = v3.norm(v3.cross(side, tg));
    const sc = Math.max(0, Math.min(1, s)), legs = Math.pow(1 - Math.sin(Math.PI * sc), 1.6);
    const rr = 4.6 + 4.2 * legs + 1.2 * fbm(s * 4, 3.3, 2);
    const b = g.n;
    for (let i = 0; i <= SIDES; i++) {
      const a = (i / SIDES) * TAU, ca = Math.cos(a), sa = Math.sin(a);
      let dir = v3.add(v3.scale(nm, ca), v3.scale(side, sa * 1.45));
      const wp0 = v3.add(c, v3.scale(dir, rr));
      const d = 1 + 0.2 * fbm(wp0[0] * 0.06, wp0[2] * 0.06 + wp0[1] * 0.07, 4) + 0.06 * fbm(wp0[0] * 0.3 + wp0[1] * 0.2, wp0[2] * 0.3, 3)
        - 0.1 * Math.pow(Math.max(0, ridged(wp0[0] * 0.09 + wp0[1] * 0.05, wp0[2] * 0.09, 3) - 0.35), 1.5);   // erosion pockets
      // bedding: alternating hard and soft layers weather into ledges
      const bed = wp0[1] * 0.75 + fbm(wp0[0] * 0.04, wp0[2] * 0.04, 2) * 2.5, fr = bed - Math.floor(bed);
      const strata = 0.07 * (fr < 0.7 ? fr / 0.7 : (1 - fr) / 0.3) - 0.035 + 0.02 * Math.sin(wp0[1] * 5.1);
      g.vert(v3.add(c, v3.scale(dir, rr * (d + strata))), dir, [s, 0.5], 0);
    }
    rows.push(b);
  }
  for (let k = 0; k < A; k++) for (let i = 0; i < SIDES; i++) g.quad(rows[k] + i, rows[k] + i + 1, rows[k + 1] + i + 1, rows[k + 1] + i);
  return g.normals();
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
// Fractured boulder: a dense icosphere pushed through noise, then cleaved by random fracture planes so it has
// the flat broken faces and sharp edges of real rock (rather than a smooth blob).
const ICOS = {};
const ICO_ = (sub) => ICOS[sub] || (ICOS[sub] = (() => {
  const t = (1 + Math.sqrt(5)) / 2;
  let V = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map(v3.norm);
  let F = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  for (let s = 0; s < sub; s++) {
    const mid = new Map(), m = (a, b) => { const k = a < b ? a + '_' + b : b + '_' + a; if (!mid.has(k)) { V.push(v3.norm(v3.scale(v3.add(V[a], V[b]), 0.5))); mid.set(k, V.length - 1); } return mid.get(k); };
    F = F.flatMap(([a, b, c]) => { const ab = m(a, b), bc = m(b, c), ca = m(c, a); return [[a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]]; });
  }
  return { V, F };
})());
function rockMesh(seed, sub = 4) {
  const ICO = ICO_(sub), R = rng(seed * 977 + 13), o = seed * 13.7;
  const ell = [1 + R() * 0.5, 0.62 + R() * 0.25, 0.85 + R() * 0.3];
  const planes = Array.from({ length: 7 + Math.floor(R() * 5) }, () => { const n = v3.norm([R() * 2 - 1, (R() * 2 - 1) * 0.8, R() * 2 - 1]); return [n, 0.5 + R() * 0.35, 0.75 + R() * 0.25]; });
  const g = new Geo();
  for (const p of ICO.V) {
    let r = 1 + 0.16 * fbm(p[0] * 1.4 + o, p[2] * 1.4 + p[1] * 1.2, 4) + 0.05 * fbm(p[0] * 4.5 + p[1] * 3, p[2] * 4.5 - o, 3);
    let q = [p[0] * r * ell[0], p[1] * r * ell[1], p[2] * r * ell[2]];
    for (const [n, d, k] of planes) { const e = v3.dot(q, n) - d; if (e > 0) q = v3.sub(q, v3.scale(n, e * k)); }
    // fine chipping and horizontal bedding on the faces
    q = v3.add(q, v3.scale(p, 0.025 * fbm(q[0] * 7 + o, q[2] * 7 + q[1] * 5, 2) + 0.012 * Math.sin(q[1] * 26 + fbm(q[0] * 2, q[2] * 2, 2) * 3)));
    q[1] = Math.max(-0.3, q[1]);
    g.vert(q, p, [0, 0], 0);
  }
  for (const [a, b, c] of ICO.F) g.tri(a, b, c);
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
    if (!list.length) return;
    const arr = new Float32Array(list.length * 12);
    list.forEach((it, i) => arr.set(it, i * 12));
    const m = geo.build(gl, { instanced: list.length, dynamic: true });
    m.setInstances(arr, list.length);
    const lo = opts.lo ? { mesh: opts.lo.build(gl, { instanced: list.length, dynamic: true }), vis: new Float32Array(arr.length) } : null;
    let rad = 0; for (const it of list) rad = Math.max(rad, it[4], it[5]);
    groups.push({ kind, mesh: m, lo, loDist: opts.loDist || 70, sway: opts.sway || 0, freq: opts.freq || 0.8, n: list.length, data: arr, vis: new Float32Array(arr.length), rad: opts.noCull ? 1e9 : rad * 1.5 });
  };
  const inst = (x, y, z, yaw, sx, sy, phase, tilt, col, variant = 0) => [x, y, z, yaw, sx, sy, phase, tilt, col[0], col[1], col[2], variant];
  const nearSite = (x, z, k, r) => Math.hypot(x - SITES[k][0], z - SITES[k][1]) < r;
  const coralAt = (x, z) => Math.max(reefAt(x, z), formAt(x, z) * 0.85, nearSite(x, z, 'arch', 34) ? 0.6 : 0);

  // palettes (saturated reef colours)
  const P = {
    stag: [[0.95, 0.22, 0.62], [1.0, 0.42, 0.58], [1.0, 0.46, 0.36], [0.62, 0.3, 0.95], [0.3, 0.88, 0.72], [1.0, 0.82, 0.3]],
    brain: [[0.88, 0.76, 0.4], [0.42, 0.8, 0.55], [0.7, 0.5, 0.92], [0.96, 0.6, 0.52], [0.4, 0.72, 0.85]],
    table: [[0.84, 0.86, 0.6], [0.98, 0.56, 0.3], [0.98, 0.5, 0.66], [0.6, 0.8, 0.7]],
    finger: [[0.98, 0.82, 0.36], [0.94, 0.88, 0.6], [1.0, 0.62, 0.7], [0.75, 0.9, 0.5]],
    soft: [[1.0, 0.32, 0.58], [0.95, 0.24, 0.78], [1.0, 0.55, 0.3], [0.7, 0.35, 1.0], [1.0, 0.45, 0.45]],
    fan: [[0.66, 0.28, 0.88], [0.92, 0.22, 0.6], [0.9, 0.24, 0.28], [1.0, 0.6, 0.2]],
    sponge: [[0.98, 0.8, 0.2], [0.6, 0.28, 0.8], [0.96, 0.45, 0.2], [0.35, 0.75, 0.95]],
    anem: [[1.0, 0.5, 0.75], [0.5, 0.95, 0.6], [0.75, 0.55, 1.0], [1.0, 0.62, 0.3]],
  };

  // ---- rock: the arch, overhanging shelves on ledge edges, and boulders
  add(13, archMesh(), [inst(0, 0, 0, 0, 1, 1, 0, 0, [0.48, 0.42, 0.56], 0.3)], { noCull: true });
  const slabs = [], slabTops = [];
  const dirs = Array.from({ length: 8 }, (_, k) => [Math.cos(k * TAU / 8), Math.sin(k * TAU / 8)]);
  for (let n = 0; slabs.length < 90 && n < 30000; n++) {
    const x = (R() * 2 - 1) * 210, z = (R() * 2 - 1) * 210;
    if (!inBasin(x, z, 8) || formAt(x, z) < 0.35) continue;
    const h = heightAt(x, z); if (slope(x, z) > 0.2 || h < 3) continue;
    let best = null, drop = 3.2;
    for (const d of dirs) { const dd = h - heightAt(x + d[0] * 6, z + d[1] * 6); if (dd > drop) { drop = dd; best = d; } }
    if (!best) continue;
    const rad = 5 + R() * 9, cx = x + best[0] * rad * 0.5, cz = z + best[1] * rad * 0.5;
    if (slabTops.some((t) => Math.hypot(t[0] - cx, t[2] - cz) < (t[3] + rad) * 0.7)) continue;
    const th = Math.min(drop * 0.6, 1.4 + R() * 1.8), y = h + 0.25 + R() * 0.4;
    slabs.push(inst(cx, y, cz, R() * TAU, rad, th, 0, (R() - 0.5) * 0.06, jitterCol(R, [0.5, 0.43, 0.58], 0.1), R()));
    slabTops.push([cx, y + 0.03, cz, rad, th]);
  }
  add(13, slabMesh(1), slabs.filter((_, i) => i % 2 === 0));
  add(13, slabMesh(2), slabs.filter((_, i) => i % 2 === 1));

  const rockSpots = scatter(R, 300, (x, z, r) => r() < 0.06 + rockAt(x, z) * 0.6 && heightAt(x, z) < 50);
  // talus: fallen blocks piled at the foot of each riser and perched on ledge lips, breaking up the cliff lines
  const talus = [];
  for (let n = 0; talus.length < 900 && n < 60000; n++) {
    const x = (R() * 2 - 1) * 212, z = (R() * 2 - 1) * 212;
    if (!inBasin(x, z, 4) || slope(x, z) < 0.55) continue;
    const nr = normalAt(x, z), l = Math.hypot(nr[0], nr[2]) || 1, dx = nr[0] / l, dz = nr[2] / l;
    const foot = R() < 0.75;
    for (let k = 0; k < 2 + Math.floor(R() * 3); k++) {
      const off = foot ? 1.5 + R() * 3 : -1 - R() * 1.5, sx = x + dx * off + (R() - 0.5) * 3, sz = z + dz * off + (R() - 0.5) * 3;
      const s = foot ? 0.6 + Math.pow(R(), 2) * 3.2 : 0.5 + R() * 1.4;
      talus.push(inst(sx, heightAt(sx, sz) - s * 0.3, sz, R() * TAU, s * (0.8 + R() * 0.5), s * (0.6 + R() * 0.5), 0, (R() - 0.5) * 0.6, jitterCol(R, pick(R, [[0.52, 0.47, 0.54], [0.46, 0.43, 0.5], [0.58, 0.51, 0.5]]), 0.08), R()));
    }
  }
  const rockLists = [[], [], [], [], [], []];
  talus.forEach((t, i) => rockLists[i % 6].push(t));
  rockSpots.forEach(([x, z], i) => {
    const s = 1 + Math.pow(R(), 2.2) * (3.5 + rockAt(x, z) * 6);
    rockLists[i % 6].push(inst(x, heightAt(x, z) - s * 0.25, z, R() * TAU, s * (0.8 + R() * 0.5), s * (0.6 + R() * 0.6), 0, (R() - 0.5) * 0.4, jitterCol(R, pick(R, [[0.52, 0.48, 0.52], [0.46, 0.44, 0.48], [0.6, 0.53, 0.48]])), R()));
  });
  rockLists.forEach((l, i) => add(0, rockMesh(i + 1), l, { lo: rockMesh(i + 1, 3), loDist: 60 }));

  // ---- surfaces corals can grow on: terrain spots plus shelf tops and the arch
  const ground = (x, z) => [x, heightAt(x, z), z];
  const onShelf = () => { const t = pick(R, slabTops), a = R() * TAU, r = Math.sqrt(R()) * t[3] * 0.62; return [t[0] + Math.cos(a) * r, t[1], t[2] + Math.sin(a) * r]; };
  const reefOk = (x, z) => coralAt(x, z) > 0.3 && slope(x, z) < 0.5 && heightAt(x, z) < 45;
  const centres = scatter(R, 200, (x, z) => coralAt(x, z) > 0.4 && slope(x, z) < 0.35);
  for (let k = 0; k < 10; k++) { const a = R() * TAU, r = 6 + R() * 26; centres.push([SITES.reef[0] + Math.cos(a) * r, SITES.reef[1] + Math.sin(a) * r]); }
  for (let k = 0; k < 8; k++) { const a = R() * TAU, r = 14 + R() * 16; centres.push([ARCH.x + Math.cos(a) * r, ARCH.z + Math.sin(a) * r]); }
  const spots = (per, spread, shelfShare = 0) => {
    const g2 = clustered(R, centres, per, spread, reefOk).map(([x, z]) => ground(x, z));
    const nShelf = slabTops.length ? Math.round(g2.length * shelfShare) : 0;
    for (let k = 0; k < nShelf; k++) g2.push(onShelf());
    return g2;
  };

  // ---- kelp only in the outer ring; sparse seagrass on the sand
  const kelp = scatter(R, 140, (x, z, r) => { const k = kelpAt(x, z); return r() < k * k && slope(x, z) < 0.45 && heightAt(x, z) < 30; });
  add(1, kelpMesh(), kelp.map(([x, z]) => { const h = 22 + R() * 30; return inst(x, heightAt(x, z) - 0.3, z, R() * TAU, h, h, R() * TAU, 0, jitterCol(R, pick(R, [[0.62, 0.52, 0.2], [0.5, 0.56, 0.24]]), 0.1)); }), { sway: 0.1, freq: 0.55 });
  const grass = scatter(R, 2600, (x, z, r) => { const g = grassAt(x, z); return r() < g && rockAt(x, z) < 0.2 && slope(x, z) < 0.25 && heightAt(x, z) < 20 && !nearSite(x, z, 'arch', 45); }, 12);
  add(2, grassMesh(), grass.map(([x, z]) => { const s = 1.2 + R() * 1.2, h = 0.7 + R() * 1.2; return inst(x, heightAt(x, z) - 0.1, z, R() * TAU, s, h, R() * TAU, 0, jitterCol(R, pick(R, [[0.36, 0.56, 0.3], [0.42, 0.6, 0.3], [0.3, 0.52, 0.36]]), 0.15)); }), { sway: 0.32, freq: 1.1 });

  // ---- corals
  add(3, brainMesh(), spots(2, 14, 0.2).map(([x, y, z]) => { const s = 0.8 + Math.pow(R(), 1.5) * 2.6; return inst(x, y - 0.1, z, R() * TAU, s, s * (0.7 + R() * 0.3), 0, 0, jitterCol(R, pick(R, P.brain)), R()); }));
  const br = spots(3, 16, 0.25), half = Math.floor(br.length / 2);
  const brInst = ([x, y, z]) => { const s = 1.6 + Math.pow(R(), 1.6) * 5; return inst(x, y - 0.2, z, R() * TAU, s, s, 0, 0, jitterCol(R, pick(R, P.stag), 0.08), R()); };
  add(4, branchMesh(51), br.slice(0, half).map(brInst));
  add(4, branchMesh(77), br.slice(half).map(brInst));
  add(11, fingerMesh(), spots(1, 14, 0.25).map(([x, y, z]) => { const s = 1.0 + Math.pow(R(), 1.4) * 2.6; return inst(x, y - 0.1, z, R() * TAU, s, s * (0.8 + R() * 0.4), 0, 0, jitterCol(R, pick(R, P.finger), 0.08), R()); }));
  const soft = spots(2, 16, 0.3), sh = Math.floor(soft.length / 2);
  const softInst = ([x, y, z]) => { const s = 1.8 + Math.pow(R(), 1.5) * 3.6; return inst(x, y - 0.1, z, R() * TAU, s, s, R() * TAU, 0, jitterCol(R, pick(R, P.soft), 0.06), R()); };
  add(12, softMesh(91), soft.slice(0, sh).map(softInst), { sway: 0.05, freq: 0.7 });
  add(12, softMesh(93), soft.slice(sh).map(softInst), { sway: 0.05, freq: 0.7 });
  add(5, fanMesh(), spots(2, 18, 0.2).map(([x, y, z]) => { const s = 2 + R() * 3.5; return inst(x, y - 0.2, z, R() * TAU, s, s * (0.9 + R() * 0.4), R() * TAU, 0, jitterCol(R, pick(R, P.fan), 0.08), R()); }), { sway: 0.05, freq: 0.9 });
  add(6, spongeMesh(), spots(1, 16, 0.2).map(([x, y, z]) => { const s = 1.6 + R() * 2.4; return inst(x, y - 0.15, z, R() * TAU, s, s * (0.8 + R() * 0.6), 0, 0, jitterCol(R, pick(R, P.sponge))); }));
  add(7, anemoneMesh(), spots(1, 14, 0.15).map(([x, y, z]) => { const s = 1.1 + R() * 1.4; return inst(x, y - 0.1, z, R() * TAU, s, s, R() * TAU, 0, jitterCol(R, pick(R, P.anem))); }), { sway: 0.14, freq: 1.3 });
  // table corals: single plates with luminous rims on the reef and shelves (variant < 1)
  add(8, tableMesh(1), spots(2, 18, 0.45).map(([x, y, z]) => { const s = 1.6 + Math.pow(R(), 1.5) * 3.6; return inst(x, y - 0.1, z, R() * TAU, s, s * 0.7, 0, (R() - 0.5) * 0.2, jitterCol(R, pick(R, P.table), 0.08), R() * 0.9); }));
  // glowing pink tiered tables climbing the arch (variant 2)
  const tiers = [];
  const side = [-Math.sin(ARCH.yaw), 0, Math.cos(ARCH.yaw)];
  for (let k = 0; k < 26; k++) {
    const s = 0.04 + R() * 0.92, c = archPoint(s), legs = Math.pow(1 - Math.sin(Math.PI * s), 1.6), rr = (4.6 + 4.2 * legs) * 1.45;
    const sg = R() < 0.5 ? -1 : 1, out = v3.add(c, v3.scale(side, sg * rr * 0.92));
    if (out[1] < heightAt(out[0], out[2]) + 1) continue;
    const sz = 3.4 + R() * 3.6;
    tiers.push(inst(out[0] + side[0] * sg * sz * 0.4, out[1] - sz * 0.5, out[2] + side[2] * sg * sz * 0.4, R() * TAU, sz, sz * 0.75, 0, (R() - 0.5) * 0.15, jitterCol(R, pick(R, [[1.0, 0.36, 0.62], [1.0, 0.45, 0.72], [0.95, 0.3, 0.55]]), 0.05), 2 + R() * 0.5));
  }
  for (let k = 0; k < 14; k++) { const a = R() * TAU, r = 10 + R() * 22, x = ARCH.x + Math.cos(a) * r, z = ARCH.z + Math.sin(a) * r; const sz = 1.8 + R() * 2.4; tiers.push(inst(x, heightAt(x, z) - 0.2, z, R() * TAU, sz, sz * 0.9, 0, 0, jitterCol(R, [1.0, 0.38, 0.64], 0.06), 2 + R() * 0.5)); }
  add(8, tableMesh(3), tiers);
  add(9, starMesh(), scatter(R, 260, (x, z) => slope(x, z) < 0.3 && heightAt(x, z) < 30).map(([x, z]) => { const s = 0.35 + R() * 0.45; return inst(x, heightAt(x, z) - 0.02, z, R() * TAU, s, s, 0, 0, jitterCol(R, pick(R, [[0.95, 0.42, 0.15], [0.9, 0.2, 0.3], [0.3, 0.45, 0.95], [0.7, 0.3, 0.85]]))); }));
  add(10, urchinMesh(), clustered(R, centres, 2, 20, (x, z) => heightAt(x, z) < 40).map(([x, z]) => { const s = 0.5 + R() * 0.5; return inst(x, heightAt(x, z) - 0.05, z, R() * TAU, s, s, 0, 0, jitterCol(R, pick(R, [[0.28, 0.1, 0.36], [0.12, 0.1, 0.18], [0.45, 0.15, 0.3]]))); }));
  groups.slabs = slabTops;
  return groups;
}

/** Upload only the instances near the camera and inside a generous view cone. */
export function cullFlora(groups, cam, fwd, maxDist = 330, cosHalf = 0.5) {
  const md2 = maxDist * maxDist;
  for (const g of groups) {
    if (g.rad > 1e8) continue;
    const D = g.data, V = g.vis, VL = g.lo ? g.lo.vis : null, ld2 = g.loDist * g.loDist; let k = 0, kl = 0;
    for (let i = 0; i < g.n; i++) {
      const o = i * 12, dx = D[o] - cam[0], dy = D[o + 1] - cam[1], dz = D[o + 2] - cam[2], d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > md2) continue;
      const d = Math.sqrt(d2), r = g.rad;
      if (d > r && (dx * fwd[0] + dy * fwd[1] + dz * fwd[2]) < d * cosHalf - r) continue;
      if (VL && d2 > ld2) { for (let q = 0; q < 12; q++) VL[kl * 12 + q] = D[o + q]; kl++; }
      else { for (let q = 0; q < 12; q++) V[k * 12 + q] = D[o + q]; k++; }
    }
    g.mesh.setInstances(V, k);
    if (g.lo) g.lo.mesh.setInstances(VL, kl);
  }
}
