// Hard-surface modelling kit: superellipsoids, lofts, frustums, extrusions, tubes and discs, baked into one
// rigid-skinned vertex stream. Vertex layout reuses the level format (pos3 nrm3 uv2 sway1): uv.x = material id,
// uv.y = per-part extra (pass null to keep the primitive's own uv.y, e.g. a disc's radial coordinate), sway = bone.
import { Geo, STRIDE } from '../undersea/gl.js';
import { I4 } from './xf.js';

const sgnp = (w, e) => Math.sign(w) * Math.pow(Math.abs(w), e);

/** Superellipsoid. e1 shapes the latitude (Y) profile, e2 the horizontal section; 1 = ellipsoid, →0 = box. */
export function sell(rx, ry, rz, e1 = 1, e2 = 1, su = 20, sv = 12) {
  const g = new Geo();
  for (let j = 0; j <= sv; j++) {
    const v = -Math.PI / 2 + (Math.PI * j) / sv, cv = Math.cos(v), sv_ = Math.sin(v);
    for (let i = 0; i < su; i++) {
      const u = -Math.PI + (2 * Math.PI * i) / su, cu = Math.cos(u), su_ = Math.sin(u);
      const p = [rx * sgnp(cv, e1) * sgnp(cu, e2), ry * sgnp(sv_, e1), rz * sgnp(cv, e1) * sgnp(su_, e2)];
      let n = [sgnp(cv, 2 - e1) * sgnp(cu, 2 - e2) / rx, sgnp(sv_, 2 - e1) / ry, sgnp(cv, 2 - e1) * sgnp(su_, 2 - e2) / rz];
      if (j === 0) n = [0, -1, 0]; if (j === sv) n = [0, 1, 0];
      const l = Math.hypot(n[0], n[1], n[2]) || 1;
      g.vert(p, [n[0] / l, n[1] / l, n[2] / l]);
    }
  }
  for (let j = 0; j < sv; j++) for (let i = 0; i < su; i++) {
    const a = j * su + i, b = j * su + ((i + 1) % su), c = (j + 1) * su + ((i + 1) % su), d = (j + 1) * su + i;
    g.quad(a, d, c, b);
  }
  return g;
}

/** Loft along +Z through superellipse sections {z, x, y, w, h, e, hb, ht}. hb/ht scale the lower/upper half. */
export function loft(rings, seg = 18, caps = true) {
  const g = new Geo(), R = rings.length;
  const ringPt = (r, a) => {
    const c = Math.cos(a), s = Math.sin(a), e = r.e ?? 1;
    return [(r.x || 0) + r.w * sgnp(c, e), (r.y || 0) + r.h * (s > 0 ? (r.ht ?? 1) : (r.hb ?? 1)) * sgnp(s, e), r.z];
  };
  for (const r of rings) for (let i = 0; i < seg; i++) g.vert(ringPt(r, (2 * Math.PI * i) / seg), [0, 1, 0]);
  for (let j = 0; j < R - 1; j++) for (let i = 0; i < seg; i++) {
    const a = j * seg + i, b = j * seg + ((i + 1) % seg), c = (j + 1) * seg + ((i + 1) % seg), d = (j + 1) * seg + i;
    g.quad(a, b, c, d);
  }
  g.normals();
  if (caps) for (const [r, nz] of [[rings[0], -1], [rings[R - 1], 1]]) {
    const o = g.n, cx = r.x || 0, cy = r.y || 0;
    g.vert([cx, cy, r.z], [0, 0, nz]);
    for (let i = 0; i < seg; i++) g.vert(ringPt(r, (2 * Math.PI * i) / seg), [0, 0, nz]);
    for (let i = 0; i < seg; i++) g.tri(o, o + 1 + i, o + 1 + ((i + 1) % seg));
  }
  return g;
}

/** Frustum along Y, centred, radius r1 at the bottom and r2 at the top. */
export function cyl(r1, r2, h, seg = 20, caps = true) {
  const g = new Geo(), sl = (r1 - r2) / h;
  for (const [y, r] of [[-h / 2, r1], [h / 2, r2]]) for (let i = 0; i < seg; i++) {
    const a = (2 * Math.PI * i) / seg, n = [Math.cos(a), sl, Math.sin(a)], l = Math.hypot(...n);
    g.vert([Math.cos(a) * r, y, Math.sin(a) * r], n.map((v) => v / l));
  }
  for (let i = 0; i < seg; i++) g.quad(i, (i + 1) % seg, seg + ((i + 1) % seg), seg + i);
  if (caps) for (const [y, r, ny] of [[-h / 2, r1, -1], [h / 2, r2, 1]]) {
    const o = g.n; g.vert([0, y, 0], [0, ny, 0]);
    for (let i = 0; i < seg; i++) { const a = (2 * Math.PI * i) / seg; g.vert([Math.cos(a) * r, y, Math.sin(a) * r], [0, ny, 0]); }
    for (let i = 0; i < seg; i++) g.tri(o, o + 1 + i, o + 1 + ((i + 1) % seg));
  }
  return g;
}

/** Torus link in the YZ plane (axis X), stretched along Z — chain links, hoses. */
export function torus(R, r, stretch = 1, sR = 16, sr = 8) {
  const g = new Geo();
  for (let j = 0; j < sR; j++) {
    const a = (2 * Math.PI * j) / sR, ca = Math.cos(a), sa = Math.sin(a);
    for (let i = 0; i < sr; i++) {
      const b = (2 * Math.PI * i) / sr, cb = Math.cos(b), sb = Math.sin(b);
      g.vert([r * sb, (R + r * cb) * ca, (R + r * cb) * sa * stretch], [sb, cb * ca, cb * sa]);
    }
  }
  for (let j = 0; j < sR; j++) for (let i = 0; i < sr; i++) {
    const a = j * sr + i, b = j * sr + ((i + 1) % sr), c = ((j + 1) % sR) * sr + ((i + 1) % sr), d = ((j + 1) % sR) * sr + i;
    g.quad(a, b, c, d);
  }
  return g.normals();
}

// ear clipping for simple polygons [[u, v], …]
function earcut(P) {
  let area = 0; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; area += a[0] * b[1] - b[0] * a[1]; }
  const idx = P.map((_, i) => i); if (area < 0) idx.reverse();
  const out = [], cr = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const inside = (p, a, b, c) => cr(a, b, p) >= 0 && cr(b, c, p) >= 0 && cr(c, a, p) >= 0;
  let guard = 0;
  while (idx.length > 3 && guard++ < 5000) {
    let cut = false;
    for (let i = 0; i < idx.length; i++) {
      const ia = idx[(i + idx.length - 1) % idx.length], ib = idx[i], ic = idx[(i + 1) % idx.length];
      const a = P[ia], b = P[ib], c = P[ic];
      if (cr(a, b, c) <= 1e-9) continue;
      let ok = true; for (const k of idx) if (k !== ia && k !== ib && k !== ic && inside(P[k], a, b, c)) { ok = false; break; }
      if (!ok) continue;
      out.push(ia, ib, ic); idx.splice(i, 1); cut = true; break;
    }
    if (!cut) break;
  }
  if (idx.length === 3) out.push(...idx);
  return out;
}

/** Extrude a 2D outline drawn in the sagittal (Z, Y) plane through thickness t along X. bevelTo shrinks the faces
 *  toward their centroid (0..1) for a chamfered, blade-like edge. */
export function extrude(poly, t, bevelTo = 0) {
  const g = new Geo(), tri = earcut(poly), n = poly.length;
  let cz = 0, cy = 0; for (const p of poly) { cz += p[0] / n; cy += p[1] / n; }
  const face = (x, nx) => {
    const o = g.n, k = 1 - bevelTo;
    for (const p of poly) g.vert([x, cy + (p[1] - cy) * k, cz + (p[0] - cz) * k], [nx, 0, 0]);
    for (let i = 0; i < tri.length; i += 3) nx > 0 ? g.tri(o + tri[i], o + tri[i + 1], o + tri[i + 2]) : g.tri(o + tri[i], o + tri[i + 2], o + tri[i + 1]);
    return o;
  };
  const fa = face(t / 2, 1), fb = face(-t / 2, -1);
  // rim: outline at mid thickness with the bevel bridging to each face
  const rim = g.n;
  for (let i = 0; i < n; i++) {
    const p = poly[i], q = poly[(i + 1) % n], pr = poly[(i + n - 1) % n];
    const e1 = [q[0] - p[0], q[1] - p[1]], e0 = [p[0] - pr[0], p[1] - pr[1]];
    let nz = e1[1] + e0[1], ny = -(e1[0] + e0[0]); const l = Math.hypot(nz, ny) || 1; nz /= l; ny /= l;
    g.vert([0, p[1], p[0]], [0, ny, nz]);
  }
  // orientation of outline decides outward normal sign
  let area = 0; for (let i = 0; i < n; i++) { const a = poly[i], b = poly[(i + 1) % n]; area += a[0] * b[1] - b[0] * a[1]; }
  if (area < 0) for (let i = 0; i < n; i++) { const o = (rim + i) * STRIDE; g.v[o + 4] *= -1; g.v[o + 5] *= -1; }
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; g.quad(fa + i, fa + j, rim + j, rim + i); g.quad(rim + i, rim + j, fb + j, fb + i); }
  // soften: the rim normals blend toward the face normals so lighting reads the bevel
  return g;
}

function normalMat(m) {
  const a = m[0], b = m[1], c = m[2], d = m[4], e = m[5], f = m[6], g = m[8], h = m[9], i = m[10];
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g, D = -(b * i - c * h), E = a * i - c * g, F = -(a * h - b * g), G = b * f - c * e, H = -(a * f - c * d), K = a * e - b * d;
  const det = a * A + d * D + g * G;
  return [A, B, C, D, E, F, G, H, K, det < 0 ? -1 : 1]; // cofactor matrix (column-major) == det · inverse-transpose
}

/** Accumulates transformed primitives into one skinned stream. */
export class Kit {
  constructor(scale = 1) { this.g = new Geo(); this.k = scale; this.bounds = {}; }
  add(src, xf = I4(), mat = 0, bone = 0, extra = 0) {
    const N = normalMat(xf), V = src.v, o = this.g.n, k = this.k;
    for (let j = 0; j < src.n; j++) {
      const q = j * STRIDE, x = V[q], y = V[q + 1], z = V[q + 2], nx = V[q + 3], ny = V[q + 4], nz = V[q + 5];
      const p = [(xf[0] * x + xf[4] * y + xf[8] * z + xf[12]) * k, (xf[1] * x + xf[5] * y + xf[9] * z + xf[13]) * k, (xf[2] * x + xf[6] * y + xf[10] * z + xf[14]) * k];
      let n = [N[0] * nx + N[3] * ny + N[6] * nz, N[1] * nx + N[4] * ny + N[7] * nz, N[2] * nx + N[5] * ny + N[8] * nz];
      const l = (Math.hypot(n[0], n[1], n[2]) || 1) * N[9];
      this.g.vert(p, [n[0] / l, n[1] / l, n[2] / l], [mat, extra === null ? V[q + 7] : extra], bone);
    }
    for (const i of src.i) this.g.i.push(i + o);
    return this;
  }
  build(gl) { return this.g.build(gl); }
}

/** Flat disc fan facing +Z with uv.y = normalised radius (0 centre → 1 rim) — lenses, eye rings, hubs. */
export function disc(r, seg = 40) {
  const g = new Geo(); g.vert([0, 0, 0], [0, 0, 1], [0, 0]);
  for (let i = 0; i < seg; i++) { const a = (2 * Math.PI * i) / seg; g.vert([Math.cos(a) * r, Math.sin(a) * r, 0], [0, 0, 1], [0, 1]); }
  for (let i = 0; i < seg; i++) g.tri(0, 1 + i, 1 + ((i + 1) % seg));
  return g;
}

/** Tube along a polyline of points with radius function rad(t) — hoses, cables, ribbed conduits. */
export function tube(pts, rad, seg = 12) {
  const g = new Geo(), n = pts.length;
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], nrm = (a) => { const l = Math.hypot(...a) || 1; return a.map((x) => x / l); };
  const cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  let prevN = null;
  for (let i = 0; i < n; i++) {
    const T = nrm(sub(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)]));
    let N = prevN ? nrm(cr(cr(T, prevN), T)) : nrm(cr(T, Math.abs(T[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
    if (!prevN) N = nrm(cr(N, T));
    prevN = N; const Bv = cr(T, N), r = rad(i / (n - 1));
    for (let k = 0; k < seg; k++) {
      const a = (2 * Math.PI * k) / seg, c = Math.cos(a), s = Math.sin(a), d = [N[0] * c + Bv[0] * s, N[1] * c + Bv[1] * s, N[2] * c + Bv[2] * s];
      g.vert([pts[i][0] + d[0] * r, pts[i][1] + d[1] * r, pts[i][2] + d[2] * r], d, [0, i / (n - 1)]);
    }
  }
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < seg; k++) { const a = i * seg + k, b = i * seg + ((k + 1) % seg); g.quad(a, b, b + seg, a + seg); }
  return g.normals();
}
