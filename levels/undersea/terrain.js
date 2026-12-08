// Seabed mesh (from the baked height grid) and the rippling water overhead.
import { Geo, mesh, STRIDE } from './gl.js';
import { H, N, HALF, normalAt, rockAt, reefAt } from './world.js';
import { simplex } from './noise.js';

export function buildTerrain(gl, step = 1) {
  const n = Math.floor(N / step), w = n + 1, cell = (2 * HALF) / n;
  const v = new Float32Array(w * w * STRIDE);
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
    let x = -HALF + i * cell, z = -HALF + j * cell; const y = H[j * step * (N + 1) + i * step], nr = normalAt(x, z), o = (j * w + i) * STRIDE;
    // push steep (cliff) vertices sideways with noise so walls get irregular, overhanging-looking silhouettes
    const st = Math.max(0, Math.min(1, (1 - nr[1] - 0.25) * 2.5));
    if (st > 0) { const k = st * cell * 0.75; x += simplex(x * 0.09 + y * 0.13, z * 0.09) * k; z += simplex(z * 0.09 - y * 0.13 + 40, x * 0.09) * k; }
    v[o] = x; v[o + 1] = y; v[o + 2] = z; v[o + 3] = nr[0]; v[o + 4] = nr[1]; v[o + 5] = nr[2]; v[o + 6] = rockAt(x, z); v[o + 7] = Math.min(1, reefAt(x, z)); v[o + 8] = 0;
  }
  const idx = new Uint32Array(n * n * 6); let k = 0;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * w + i, b = a + 1, c = a + w, d = c + 1; idx[k++] = a; idx[k++] = c; idx[k++] = b; idx[k++] = b; idx[k++] = c; idx[k++] = d; }
  return mesh(gl, v, idx);
}

// A camera-following grid with finer cells near the middle (radial falloff) for the water's underside.
export function buildCeiling(gl) {
  const g = new Geo(), R = 160, S = 1500;
  for (let j = 0; j <= R; j++) for (let i = 0; i <= R; i++) {
    const u = (i / R) * 2 - 1, v = (j / R) * 2 - 1;
    const sx = Math.sign(u) * Math.pow(Math.abs(u), 1.8) * S, sz = Math.sign(v) * Math.pow(Math.abs(v), 1.8) * S;
    g.vert([sx, 0, sz], [0, -1, 0]);
  }
  for (let j = 0; j < R; j++) for (let i = 0; i < R; i++) { const a = j * (R + 1) + i; g.quad(a, a + 1, a + R + 2, a + R + 1); }
  return g.build(gl);
}
