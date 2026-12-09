// Rigid transforms for the rigs (column-major mat4, Float32Array) — maps 1:1 to glm::mat4 in a C++ port.
export const I4 = () => { const m = new Float32Array(16); m[0] = m[5] = m[10] = m[15] = 1; return m; };

export function mul(a, b, o = new Float32Array(16)) {
  const r = o === a || o === b ? new Float32Array(16) : o;
  for (let c = 0; c < 4; c++) {
    const b0 = b[c * 4], b1 = b[c * 4 + 1], b2 = b[c * 4 + 2], b3 = b[c * 4 + 3];
    r[c * 4] = a[0] * b0 + a[4] * b1 + a[8] * b2 + a[12] * b3;
    r[c * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9] * b2 + a[13] * b3;
    r[c * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
    r[c * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
  }
  if (r !== o) o.set(r);
  return o;
}
/** chain multiply: M(a, b, c, …) = a·b·c… */
export const M = (...ms) => ms.reduce((acc, m) => mul(acc, m));

export const T = (x, y, z) => { const m = I4(); m[12] = x; m[13] = y; m[14] = z; return m; };
export const S = (x, y = x, z = x) => { const m = I4(); m[0] = x; m[5] = y; m[10] = z; return m; };
/** Rx(+a) tips +Z (forward) downward — "nose down" */
export const Rx = (a) => { const m = I4(), c = Math.cos(a), s = Math.sin(a); m[5] = c; m[6] = s; m[9] = -s; m[10] = c; return m; };
/** Ry(+a) turns +Z toward +X */
export const Ry = (a) => { const m = I4(), c = Math.cos(a), s = Math.sin(a); m[0] = c; m[2] = -s; m[8] = s; m[10] = c; return m; };
export const Rz = (a) => { const m = I4(), c = Math.cos(a), s = Math.sin(a); m[0] = c; m[1] = s; m[4] = -s; m[5] = c; return m; };
/** Euler helper: yaw (Y) · pitch (X) · roll (Z) */
export const R = (x = 0, y = 0, z = 0) => M(Ry(y), Rx(x), Rz(z));

/** Matrix from basis columns + origin. */
export const frame = (X, Y, Z, P) => new Float32Array([X[0], X[1], X[2], 0, Y[0], Y[1], Y[2], 0, Z[0], Z[1], Z[2], 0, P[0], P[1], P[2], 1]);
export const pt = (m, p) => [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]];
export const dir = (m, d) => [m[0] * d[0] + m[4] * d[1] + m[8] * d[2], m[1] * d[0] + m[5] * d[1] + m[9] * d[2], m[2] * d[0] + m[6] * d[1] + m[10] * d[2]];
export const pos = (m) => [m[12], m[13], m[14]];
export const axX = (m) => [m[0], m[1], m[2]];
export const axY = (m) => [m[4], m[5], m[6]];
export const axZ = (m) => [m[8], m[9], m[10]];

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const nrm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** Bone frame for a limb segment running from joint P down to child joint Q.
 *  Local +Y points back up the bone (geometry hangs along −Y), +X is the lateral hint, +Z = X×Y. */
export function segFrame(P, Q, lateral) {
  const Y = nrm(sub(P, Q)), Xr = sub(lateral, Y.map((v) => v * dot(lateral, Y))), X = nrm(Xr), Z = cross(X, Y);
  return frame(X, Y, Z, P);
}

/** Analytic two-bone IK. Returns the middle joint for root A, target C, lengths l1/l2, bending toward `pole`. */
export function ik2(A, C, l1, l2, pole) {
  const d0 = sub(C, A), d = Math.min(Math.max(Math.hypot(d0[0], d0[1], d0[2]), Math.abs(l1 - l2) + 1e-3), l1 + l2 - 1e-3);
  const f = nrm(d0), ca = Math.min(1, Math.max(-1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d))), sa = Math.sqrt(1 - ca * ca);
  const b = nrm(sub(pole, f.map((v) => v * dot(pole, f))));
  return [A[0] + (f[0] * ca + b[0] * sa) * l1, A[1] + (f[1] * ca + b[1] * sa) * l1, A[2] + (f[2] * ca + b[2] * sa) * l1];
}

export const V = { sub, nrm, dot, cross, add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sc: (a, s) => [a[0] * s, a[1] * s, a[2] * s], len: (a) => Math.hypot(a[0], a[1], a[2]), lerp: (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t] };
export const wrapA = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
