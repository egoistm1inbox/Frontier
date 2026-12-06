// Static orthographic renders of the Controlled Integrator for instrument widgets (Telemetry tyres, pitch and roll).
// A small software rasteriser (sorted, flat-filled triangles on a 2D canvas), so widgets need no extra GPU
// context and the output is identical on every backend. Layers share one projection, so a widget can draw
// the body once and re-tint only the tyres when their state changes.
import { PART, STRIDE } from './carMesh.js';
import { vec3 } from './math.js';

// scene frame: +x = vehicle left, +y = up, +z = forward
const VIEWS = {
  top: { p: (x, y, z) => [-x, -z, y], eye: [0, 1, 0], light: [-0.35, 1, 0.45] },
  // seen from the vehicle's right (-x): nose to the right, not mirrored (decals read correctly)
  side: { p: (x, y, z) => [z, -y, -x], eye: [-1, 0, 0], light: [-0.75, 0.75, 0.45] },
  rear: { p: (x, y, z) => [-x, -y, -z], eye: [0, 0, -1], light: [-0.45, 0.8, -0.75] },
  front: { p: (x, y, z) => [x, -y, z], eye: [0, 0, 1], light: [0.45, 0.8, 0.75] },
};

const lin = (c) => Math.pow(c, 2.2), srgb = (c) => Math.round(Math.pow(Math.max(0, Math.min(1, c)), 1 / 2.2) * 255);

/**
 * Project a mesh for `view` into a box of w×h CSS pixels (scaled by dpr) with `pad` margin.
 * Returns a projection object reused by renderLayer().
 */
export function projectVehicle(mesh, view, w, h, { pad = 0.06, dpr = 2, frame = null } = {}) {
  const V = mesh.shell.vertices, n = V.length / STRIDE, vw = VIEWS[view];
  const P = new Float32Array(n * 3);
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let i = 0; i < n; i++) {
    const o = i * STRIDE;
    const q = vw.p(V[o], V[o + 1], V[o + 2]);
    P[i * 3] = q[0]; P[i * 3 + 1] = q[1]; P[i * 3 + 2] = q[2];
    if (V[o + 13] === PART.GROUND) continue;
    if (q[0] < x0) x0 = q[0]; if (q[0] > x1) x1 = q[0]; if (q[1] < y0) y0 = q[1]; if (q[1] > y1) y1 = q[1];
  }
  const W = w * dpr, H = h * dpr;
  // `frame` pins scale and offset from an earlier projection, so successive renders (e.g. ride height) line up.
  const k = frame ? frame.k : Math.min((W * (1 - pad * 2)) / (x1 - x0), (H * (1 - pad * 2)) / (y1 - y0));
  const ox = frame ? frame.ox : (W - (x1 - x0) * k) / 2 - x0 * k, oy = frame ? frame.oy : (H - (y1 - y0) * k) / 2 - y0 * k;
  for (let i = 0; i < n; i++) { P[i * 3] = P[i * 3] * k + ox; P[i * 3 + 1] = P[i * 3 + 1] * k + oy; }
  return { mesh, view, P, W, H, dpr, k, frame: { k, ox, oy }, toPx: (u, v) => [(u * k + ox) / dpr, (v * k + oy) / dpr], box: { x: x0 * k + ox, y: y0 * k + oy, w: (x1 - x0) * k, h: (y1 - y0) * k } };
}

/**
 * Draw the triangles accepted by `filter(part, tri)` into a canvas (created when omitted).
 * opts.tint(part, x, z) -> [r,g,b] | null (x, z: scene position of the triangle's first vertex) overrides the base colour (sRGB 0..1); opts.alpha sets fill opacity.
 */
export function renderLayer(proj, filter = (p) => p !== PART.GROUND, opts = {}) {
  const { mesh, P, W, H, view } = proj, vw = VIEWS[view];
  const cv = opts.canvas || document.createElement('canvas');
  if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
  const ctx = cv.getContext('2d');
  if (!opts.keep) ctx.clearRect(0, 0, W, H);
  const V = mesh.shell.vertices, I = mesh.shell.indices, eye = vec3.norm(vw.eye), L = vec3.norm(vw.light);
  const tris = [];
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t], b = I[t + 1], c = I[t + 2], oa = a * STRIDE, part = V[oa + 13];
    if (!filter(part)) continue;
    const ob = b * STRIDE, oc = c * STRIDE;
    const nrm = vec3.norm([V[oa + 3] + V[ob + 3] + V[oc + 3], V[oa + 4] + V[ob + 4] + V[oc + 4], V[oa + 5] + V[ob + 5] + V[oc + 5]]);
    const facing = vec3.dot(nrm, eye);
    if (facing < -0.1 && !opts.noCull) continue;
    tris.push([(P[a * 3 + 2] + P[b * 3 + 2] + P[c * 3 + 2]) / 3, a, b, c, nrm, facing, oa, part]);
  }
  // decals are only millimetres proud of the paint: draw them last (facing ones only survive culling)
  tris.sort((p, q) => (p[7] === PART.DECAL) - (q[7] === PART.DECAL) || p[0] - q[0]);
  const hl = vec3.norm(vec3.add(L, eye));
  ctx.globalAlpha = opts.alpha ?? 1;
  ctx.lineJoin = 'round';
  for (const [, a, b, c, n0, facing, oa, part] of tris) {
    const n = facing < 0 ? vec3.scale(n0, -1) : n0;
    const tint = opts.tint ? opts.tint(part, V[oa], V[oa + 2]) : null;
    const base = (tint || [V[oa + 6], V[oa + 7], V[oa + 8]]).map(lin);
    const metallic = V[oa + 9], rough = V[oa + 10], emissive = V[oa + 11];
    const ndl = Math.max(0, vec3.dot(n, L)), ndh = Math.max(0, vec3.dot(n, hl));
    const spec = Math.pow(ndh, 8 + (1 - rough) * 90) * (0.25 + 0.9 * (1 - rough)) * (0.35 + metallic * 0.65);
    const fres = Math.pow(1 - Math.abs(vec3.dot(n, eye)), 3) * 0.18 * (1 - rough * 0.6);
    const amb = 0.16 + 0.12 * (n[1] * 0.5 + 0.5);
    const glow = tint && opts.glow ? 0.55 : 0;
    const col = base.map((v) => v * (amb + ndl * (0.9 - metallic * 0.45) + glow) + spec + fres + v * emissive * 1.6);
    const fill = `rgb(${srgb(col[0])},${srgb(col[1])},${srgb(col[2])})`;
    ctx.beginPath();
    ctx.moveTo(P[a * 3], P[a * 3 + 1]); ctx.lineTo(P[b * 3], P[b * 3 + 1]); ctx.lineTo(P[c * 3], P[c * 3 + 1]); ctx.closePath();
    ctx.fillStyle = fill; ctx.strokeStyle = fill; ctx.lineWidth = 0.7;
    ctx.fill(); ctx.stroke();
  }
  ctx.globalAlpha = 1;
  return cv;
}

/** Convenience: a full solid render of `view` as a data URL plus the vehicle's box inside the frame. */
export function snapshotVehicle(mesh, view, w, h, opts = {}) {
  const proj = projectVehicle(mesh, view, w, h, opts);
  const cv = renderLayer(proj, (p) => p !== PART.GROUND, opts);
  return { url: cv.toDataURL('image/png'), canvas: cv, proj };
}
