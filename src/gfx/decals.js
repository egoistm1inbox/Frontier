// Race-number decals for the Controlled Integrator.
// A number is real geometry: the digits are rasterised once (any CSS font), turned into merged rectangles, and
// every vertex is dropped onto the body surface through a height grid that is ray-cast against the facet mesh,
// so the decal follows the door crease and the bonnet curvature. The same mesh feeds the GPU view, the Canvas
// fallback and the software snapshot renderer, and maps 1:1 onto a C++ mesh builder.
import { PART, FINISHES } from './carMesh.js';
import { hexToRgb } from './math.js';

export const NUMBER_FONTS = [
  { id: 'sans', name: 'Bold', css: '800 80px Outfit, system-ui, sans-serif' },
  { id: 'condensed', name: 'Narrow', css: '800 80px Outfit, system-ui, sans-serif', sx: 0.7 },
  { id: 'italic', name: 'Italic', css: '800 80px Outfit, system-ui, sans-serif', skew: -0.22 },
  { id: 'mono', name: 'Mono', css: '700 80px ui-monospace, "SF Mono", Menlo, Consolas, monospace' },
  { id: 'serif', name: 'Classic', css: '700 80px Georgia, "Times New Roman", serif' },
];
export const NUMBER_SPOTS = [
  { id: 'doors', name: 'Doors' },
  { id: 'hood', name: 'Bonnet' },
  { id: 'roof', name: 'Roof' },
];
export const NUMBER_PLATES = [
  { id: 'circle', name: 'Roundel' },
  { id: 'square', name: 'Panel' },
  { id: 'none', name: 'None' },
];

// Placement frames in scene space (x = left, y = up, z = forward). Door numbers read from each side, the bonnet
// number reads from in front of the car, the roof number reads from above with the nose up (top views). `axis` is the ray axis; `sign` picks the
// outer surface along it. right × up = outward normal, so quads wound (s,t) CCW face outwards.
const SPOTS = {
  doorL: { axis: 0, sign: 1, c: [0, 0.625, 0.02], R: [0, 0, -1], U: [0, 1, 0], half: [0.42, 0.26], base: 0.36 },
  doorR: { axis: 0, sign: -1, c: [0, 0.625, 0.02], R: [0, 0, 1], U: [0, 1, 0], half: [0.42, 0.26], base: 0.36 },
  hood: { axis: 1, sign: 1, c: [0, 0, 1.6], R: [1, 0, 0], U: [0, 0, -1], half: [0.42, 0.42], base: 0.5 },
  roof: { axis: 1, sign: 1, c: [0, 0, -0.02], R: [-1, 0, 0], U: [0, 0, 1], half: [0.4, 0.3], base: 0.44 },
};
const SPOT_GROUPS = { doors: ['doorL', 'doorR'], hood: ['hood'], roof: ['roof'] };

// ---- surface height grids ------------------------------------------------------------------------------
const GRID = new Map();
const GN = [29, 21];
function heightGrid(key, surf) {
  if (GRID.has(key)) return GRID.get(key);
  const S = SPOTS[key], ax = S.axis, [i1, i2] = [0, 1, 2].filter((k) => k !== ax);
  const P = surf.P, idx = surf.idx;
  // plane coordinate of a local (s,t)
  const at = (s, t) => [S.c[0] + S.R[0] * s + S.U[0] * t, S.c[1] + S.R[1] * s + S.U[1] * t, S.c[2] + S.R[2] * s + S.U[2] * t];
  const lo = at(-S.half[0], -S.half[1]), hi = at(S.half[0], S.half[1]);
  const min1 = Math.min(lo[i1], hi[i1]) - 0.05, max1 = Math.max(lo[i1], hi[i1]) + 0.05, min2 = Math.min(lo[i2], hi[i2]) - 0.05, max2 = Math.max(lo[i2], hi[i2]) + 0.05;
  const cand = [];
  for (let f = 0; f < surf.F; f++) {
    if (surf.fam[f] === 7) continue; // never stick numbers on glass
    const A = P[idx[f * 3]], B = P[idx[f * 3 + 1]], C = P[idx[f * 3 + 2]];
    if (Math.max(A[i1], B[i1], C[i1]) < min1 || Math.min(A[i1], B[i1], C[i1]) > max1) continue;
    if (Math.max(A[i2], B[i2], C[i2]) < min2 || Math.min(A[i2], B[i2], C[i2]) > max2) continue;
    if (S.sign * (A[ax] + B[ax] + C[ax]) < 0) continue; // the near side only
    cand.push(A, B, C);
  }
  const ray = (a, b) => {
    let best = -Infinity;
    for (let k = 0; k < cand.length; k += 3) {
      const A = cand[k], B = cand[k + 1], C = cand[k + 2];
      const d = (B[i2] - C[i2]) * (A[i1] - C[i1]) + (C[i1] - B[i1]) * (A[i2] - C[i2]);
      if (Math.abs(d) < 1e-12) continue;
      const l1 = ((B[i2] - C[i2]) * (a - C[i1]) + (C[i1] - B[i1]) * (b - C[i2])) / d;
      const l2 = ((C[i2] - A[i2]) * (a - C[i1]) + (A[i1] - C[i1]) * (b - C[i2])) / d;
      const l3 = 1 - l1 - l2;
      if (l1 < -1e-6 || l2 < -1e-6 || l3 < -1e-6) continue;
      const v = S.sign * (l1 * A[ax] + l2 * B[ax] + l3 * C[ax]);
      if (v > best) best = v;
    }
    return best;
  };
  const [nx, ny] = GN, hgt = new Float32Array(nx * ny);
  let fallback = ray(S.c[i1], S.c[i2]);
  if (!Number.isFinite(fallback)) fallback = 0;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const p = at(-S.half[0] + (2 * S.half[0] * i) / (nx - 1), -S.half[1] + (2 * S.half[1] * j) / (ny - 1));
    const v = ray(p[i1], p[i2]);
    hgt[j * nx + i] = Number.isFinite(v) ? v : NaN;
  }
  // fill misses (beyond an edge) from the nearest valid neighbour in the row, then the column
  for (let pass = 0; pass < 2; pass++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i; if (!Number.isNaN(hgt[k])) continue;
    const nb = [[i - 1, j], [i + 1, j], [i, j - 1], [i, j + 1]].filter(([a, b]) => a >= 0 && b >= 0 && a < nx && b < ny).map(([a, b]) => hgt[b * nx + a]).filter((v) => !Number.isNaN(v));
    if (nb.length) hgt[k] = Math.max(...nb); else if (pass) hgt[k] = fallback;
  }
  const g = { S, hgt, at };
  GRID.set(key, g);
  return g;
}
function sample(g, s, t) {
  const { S, hgt } = g, [nx, ny] = GN;
  const fx = Math.max(0, Math.min(nx - 1.0001, ((s + S.half[0]) / (2 * S.half[0])) * (nx - 1)));
  const fy = Math.max(0, Math.min(ny - 1.0001, ((t + S.half[1]) / (2 * S.half[1])) * (ny - 1)));
  const i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j;
  const h00 = hgt[j * nx + i], h10 = hgt[j * nx + i + 1], h01 = hgt[(j + 1) * nx + i], h11 = hgt[(j + 1) * nx + i + 1];
  return (h00 * (1 - u) + h10 * u) * (1 - v) + (h01 * (1 - u) + h11 * u) * v;
}

// ---- glyph rasterisation ---------------------------------------------------------------------------------
const GLYPHS = new Map();
/** Rasterise `text` and merge ink pixels into rectangles. Returns { rects:[x,y,w,h], w, h } in pixel units (y down). */
export function rasterNumber(text, fontId) {
  const F = NUMBER_FONTS.find((f) => f.id === fontId) || NUMBER_FONTS[0];
  const key = text + '|' + F.id;
  if (GLYPHS.has(key)) return GLYPHS.get(key);
  if (typeof document === 'undefined') return null;
  const cv = document.createElement('canvas'); cv.width = 360; cv.height = 120;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.font = F.css;
  ctx.setTransform(F.sx || 1, 0, F.skew || 0, 1, 180, 0);
  ctx.translate(-(F.skew || 0) * 92, 0);
  ctx.fillText(text, 0, 92);
  const { data } = ctx.getImageData(0, 0, cv.width, cv.height);
  let x0 = cv.width, x1 = -1, y0 = cv.height, y1 = -1;
  const ink = (x, y) => data[(y * cv.width + x) * 4 + 3] > 110;
  for (let y = 0; y < cv.height; y++) for (let x = 0; x < cv.width; x++) if (ink(x, y)) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return null;
  // row runs, then merge identical runs that stack vertically (greedy meshing)
  const open = new Map(), rects = [];
  for (let y = y0; y <= y1 + 1; y++) {
    const runs = new Set();
    if (y <= y1) for (let x = x0; x <= x1; x++) if (ink(x, y)) { let e = x; while (e + 1 <= x1 && ink(e + 1, y)) e++; runs.add(x + ':' + e); x = e; }
    for (const [k, r] of open) if (!runs.has(k)) { rects.push(r); open.delete(k); }
    for (const k of runs) if (open.has(k)) open.get(k)[3]++; else { const [a, b] = k.split(':').map(Number); open.set(k, [a - x0, y - y0, b - a + 1, 1]); }
  }
  const out = { rects, w: x1 - x0 + 1, h: y1 - y0 + 1 };
  // only cache once webfonts are in, otherwise the fallback face would stick
  if (!document.fonts || document.fonts.status === 'loaded') GLYPHS.set(key, out);
  return out;
}

// ---- mesh emission ------------------------------------------------------------------------------------------
const MAX_EDGE = 0.035; // subdivide so flat triangles never cut through a crease

function plateRadius(shape, hw, hh, r, th) {
  // distance from the centre to a rounded-rectangle outline along angle th
  if (shape === 'circle') return hw;
  const c = Math.cos(th), s = Math.sin(th);
  let lo = 0, hi = Math.hypot(hw, hh);
  for (let k = 0; k < 22; k++) {
    const m = (lo + hi) / 2, x = Math.abs(c * m), y = Math.abs(s * m);
    const qx = Math.max(x - (hw - r), 0), qy = Math.max(y - (hh - r), 0);
    const inside = x <= hw && y <= hh && Math.hypot(qx, qy) <= r;
    if (inside) lo = m; else hi = m;
  }
  return lo;
}

/**
 * Append the number decals to `shell` (already set to the body matrix).
 * @param surf  bodySurface() from integratorMesh
 * @param N     paint.number
 */
export function numberDecals(shell, surf, N) {
  if (!N?.on || !surf) return;
  const text = String(N.value ?? '').replace(/[^0-9]/g, '').slice(0, 3);
  if (!text) return;
  const glyph = rasterNumber(text, N.font);
  if (!glyph) return;
  const digitCol = hexToRgb(N.color || '#111'), plateCol = hexToRgb(N.plateColor || '#fff');
  const gloss = FINISHES.gloss, mat = { metallic: 0, rough: Math.max(0.18, gloss.rough), pearl: 0, emissive: 0 };
  const keys = (N.spots || []).flatMap((s) => SPOT_GROUPS[s] || []);
  for (const key of keys) {
    const g = heightGrid(key, surf), S = g.S;
    const size = S.base * Math.max(0.5, Math.min(1.25, N.size || 1));
    const plate = N.plate || 'circle';
    // digit block height & width (metres), plate half extents
    const dh = size * (plate === 'circle' ? 0.5 : plate === 'square' ? 0.62 : 0.8);
    const dw = dh * (glyph.w / glyph.h);
    let phw, phh;
    if (plate === 'circle') { phw = phh = Math.max(size / 2, dw / 2 + size * 0.14); }
    else { phh = size / 2 * 0.86; phw = Math.max(phh * 1.05, dw / 2 + size * 0.12); }
    const fit = Math.min(1, (S.half[0] * 0.98) / phw, (S.half[1] * 0.98) / phh); // keep inside the panel
    const k = fit;
    const nrm = [0, 0, 0]; nrm[S.axis] = S.sign;
    const put = (s, t, lift, col) => {
      const p = g.at(s, t); p[S.axis] = S.sign * (sample(g, s, t) + lift);
      return shell.vert(p, nrm, col, mat, PART.DECAL);
    };
    // plate: polar mesh (rings × segments) so it bends with the panel
    if (plate !== 'none') {
      const hw = phw * k, hh = phh * k, rr = Math.min(hw, hh) * 0.28, SEG = 48, RINGS = Math.max(3, Math.ceil(Math.max(hw, hh) / MAX_EDGE));
      const centre = put(0, 0, 0.007, plateCol), rings = [];
      for (let r = 1; r <= RINGS; r++) {
        const row = [];
        for (let sI = 0; sI < SEG; sI++) {
          const th = (sI / SEG) * Math.PI * 2, R = plateRadius(plate, hw, hh, rr, th) * (r / RINGS);
          row.push(put(Math.cos(th) * R, Math.sin(th) * R, 0.007, plateCol));
        }
        rings.push(row);
      }
      for (let sI = 0; sI < SEG; sI++) shell.tri(centre, rings[0][sI], rings[0][(sI + 1) % SEG]);
      for (let r = 1; r < RINGS; r++) for (let sI = 0; sI < SEG; sI++) {
        const a = rings[r - 1][sI], b = rings[r][sI], c = rings[r][(sI + 1) % SEG], d = rings[r - 1][(sI + 1) % SEG];
        shell.tri(a, b, c); shell.tri(a, c, d);
      }
    }
    // digits: merged pixel rectangles, subdivided to follow the surface
    const px = (dh * k) / glyph.h, ox = -(glyph.w * px) / 2, oy = (glyph.h * px) / 2;
    for (const [x, y, w, hgt] of glyph.rects) {
      const s0 = ox + x * px, s1 = ox + (x + w) * px, t1 = oy - y * px, t0 = oy - (y + hgt) * px;
      const nu = Math.max(1, Math.ceil((s1 - s0) / MAX_EDGE)), nv = Math.max(1, Math.ceil((t1 - t0) / MAX_EDGE));
      const ids = [];
      for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) ids.push(put(s0 + ((s1 - s0) * i) / nu, t0 + ((t1 - t0) * j) / nv, 0.012, digitCol));
      for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
        const a = ids[j * (nu + 1) + i], b = ids[j * (nu + 1) + i + 1], c = ids[(j + 1) * (nu + 1) + i + 1], d = ids[(j + 1) * (nu + 1) + i];
        shell.tri(a, b, c); shell.tri(a, c, d);
      }
    }
  }
}
