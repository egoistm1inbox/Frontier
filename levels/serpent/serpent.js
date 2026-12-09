// Serpent rig. A "pilot" point steers through the sky; the body is its trail resampled by arc length (true
// follow-the-leader motion), with a travelling lateral wave layered on top. Coil steers the pilot around a rising
// helix so the body winds into loops. Strike and roar override the neck with a Bézier from an anchor on the body
// to a keyframed head target, and drive arms, mandibles, eye power, scale flare and core glow.
import { I4, M, T, Rx, Ry, Rz, frame, V } from './xf.js';
import { HB, ARMS } from './model.js';

export const LEN = 230, NS = 200, DS = LEN / (NS - 1);
const NECK = 50, NN = Math.round(NECK / DS);
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const kf = (t, keys) => {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) if (t <= keys[i][0]) { const [t0, v0] = keys[i - 1], [t1, v1] = keys[i]; return v0 + (v1 - v0) * ss(0, 1, (t - t0) / (t1 - t0)); }
  return keys[keys.length - 1][1];
};
/** body radius profile, s = 0 at the head, 1 at the tail tip */
export const radius = (s) => 7.2 * (0.72 + 0.28 * ss(0, 0.14, s)) * (1 - 0.9 * ss(0.5, 1.0, s));
export const ACT = { strike: 2.5, roar: 3.6 };

export class Serpent {
  constructor() {
    this.pos = [100, 48, 0]; this.dir = [0, 0, 1]; this.speed = 26; this.t = 0; this.roll = 0;
    this.mode = 'fly'; this.modeT = 0; this.coil = null;
    this.act = null; this.hist = [this.pos.slice()];
    this.spine = new Float32Array(NS * 4 * 3);   // rows: pos+r | T (toward head) | N
    this.P = Array.from({ length: NS }, () => [0, 0, 0]);
    this.head = I4(); this.bones = new Float32Array(HB.count * 16);
    this.eye = 1; this.glow = 1; this.flareS = -1; this.flareA = 0; this.shake = 0;
    for (let i = 0; i < 900; i++) this.step(1 / 30);
  }
  setMode(m) {
    if (m === 'strike' || m === 'roar') { this.act = { type: m, t: 0 }; return; }
    this.mode = m; this.modeT = 0;
    if (m === 'coil') {
      const right = V.nrm(V.cross(this.dir, [0, 1, 0]));
      const side = Math.random() < 0.5 ? 1 : -1, Rc = 27;
      this.coil = { C: V.add(this.pos, V.sc(right, side * Rc)), R: Rc, sense: side, climb: this.pos[1] > 65 ? -1 : 1 };
    }
  }

  // ---- pilot steering ----
  steer(dt) {
    const t = this.t, up = [0, 1, 0];
    let want, turn = 0.34, vT = 26;
    if (this.mode === 'coil' && this.coil) {
      const c = this.coil, d = V.sub(this.pos, c.C); d[1] = 0; const dl = Math.hypot(d[0], d[2]) || 1, rad = V.sc(d, 1 / dl);
      const tan = V.sc(V.nrm(V.cross(up, rad)), -c.sense);
      want = V.nrm(V.add(V.add(tan, V.sc(rad, -(dl - c.R) / c.R * 1.6)), [0, 0.15 * c.climb, 0]));
      turn = 1.35; vT = 22;
      if (this.modeT > 18) this.setMode('fly');
    } else {
      // wander: wide banking loops around the viewer origin, sense flips now and then → figure-eights
      const d = [this.pos[0], 0, this.pos[2]], dl = Math.hypot(d[0], d[2]) || 1, rad = V.sc(d, 1 / dl);
      const sense = Math.sin(t * 0.021 + 0.4) > 0 ? 1 : -1, Rw = 95 + 35 * Math.sin(t * 0.047);
      const tan = V.sc(V.nrm(V.cross(up, rad)), sense), hT = 48 + 26 * Math.sin(t * 0.071 + 1);
      want = V.nrm(V.add(V.add(tan, V.sc(rad, -Math.max(-1.5, Math.min(1.5, (dl - Rw) / Rw * 2)))), [0, Math.max(-0.8, Math.min(0.8, (hT - this.pos[1]) / 25)), 0]));
      turn = 0.55;
    }
    if (this.act) vT = 11;
    const a = Math.acos(Math.max(-1, Math.min(1, V.dot(this.dir, want))));
    const k = a > 1e-4 ? Math.min(1, (turn * dt) / a) : 1;
    const nd = V.nrm(V.lerp(this.dir, want, k));
    // bank into the turn
    const yawRate = V.dot(V.cross(this.dir, nd), up) / Math.max(dt, 1e-4);
    this.roll += (Math.max(-0.6, Math.min(0.6, -yawRate * 1.6)) - this.roll) * Math.min(1, dt * 2);
    this.dir = nd; this.speed += (vT - this.speed) * Math.min(1, dt * 1.2);
    this.pos = V.add(this.pos, V.sc(this.dir, this.speed * dt));
    const last = this.hist[this.hist.length - 1];
    if (V.len(V.sub(this.pos, last)) > 0.4) { this.hist.push(this.pos.slice()); if (this.hist.length > 1400) this.hist.splice(0, this.hist.length - 1400); }
  }

  step(dt) {
    this.t += dt; this.modeT += dt;
    this.steer(dt);
    const act = this.act; if (act) { act.t += dt; if (act.t > ACT[act.type]) this.act = null; }
    // ---- trail → body samples by arc length (head first) ----
    const H = this.hist, P = this.P, Q = [this.pos];
    for (let k = H.length - 1; k >= 0; k--) Q.push(H[k]);
    let qi = 0, acc = 0;
    P[0] = this.pos.slice();
    for (let i = 1; i < NS; i++) {
      const want = i * DS; let got = false;
      while (qi < Q.length - 1) {
        const seg = V.len(V.sub(Q[qi + 1], Q[qi]));
        if (acc + seg >= want) { P[i] = V.lerp(Q[qi], Q[qi + 1], (want - acc) / (seg || 1)); got = true; break; }
        acc += seg; qi++;
      }
      if (!got) P[i] = V.add(P[i - 1], V.sc(this.dir, -DS));
    }
    // ---- travelling lateral wave (slither) ----
    const wave = this.mode === 'coil' ? 0.35 : 1;
    const Tn = (i) => V.nrm(V.sub(P[Math.max(0, i - 1)], P[Math.min(NS - 1, i + 1)]));
    const off = [];
    for (let i = 0; i < NS; i++) {
      const s = i / (NS - 1), Ti = Tn(i), side = V.nrm(V.cross(Ti, [0, 1, 0])), upv = V.cross(side, Ti);
      const A = 9.5 * ss(0.04, 0.3, s) * (1 - 0.45 * s) * wave, ph = (s * LEN) / 78 * Math.PI * 2 - this.t * 2.1;
      off.push(V.add(V.sc(side, A * Math.sin(ph)), V.sc(upv, A * 0.35 * Math.sin(ph * 0.5 + 1))));
    }
    for (let i = 0; i < NS; i++) P[i] = V.add(P[i], off[i]);

    // ---- actions: neck override + parameters ----
    let w = 0, hx = 1, hy = 0, pitch = 0, arm = { a: 0, b: 0, c: 0 }, mand = 0.12, eye = 1, glow = 1, shake = 0;
    if (act) {
      const t = act.t;
      if (act.type === 'strike') {
        w = kf(t, [[0, 0], [0.35, 1], [2.0, 1], [2.5, 0]]);
        hx = kf(t, [[0, 1], [0.8, 0.42], [1.02, 1.22], [1.6, 1.12], [2.5, 1]]);
        hy = kf(t, [[0, 0], [0.8, 0.45], [1.02, -0.06], [1.6, 0.0], [2.5, 0]]);
        pitch = kf(t, [[0, 0], [0.8, -0.4], [1.02, 0.28], [1.6, 0.1], [2.5, 0]]);
        arm = { a: kf(t, [[0, 0], [0.8, -0.85], [1.0, 0.45], [1.15, 0.35], [2.5, 0]]), b: kf(t, [[0, 0], [0.8, -0.6], [1.0, -0.55], [1.15, 0.6], [1.9, 0.55], [2.5, 0]]), c: kf(t, [[0, 0], [0.8, -0.4], [1.0, -0.5], [1.15, 0.55], [2.5, 0]]) };
        mand = kf(t, [[0, 0.12], [0.8, 0.75], [1.04, 0.85], [1.12, -0.05], [2.5, 0.12]]);
        eye = kf(t, [[0, 1], [0.8, 1.6], [1.1, 2.4], [2.5, 1]]);
        shake = t > 1.05 && t < 1.7 ? 0.6 * (1 - (t - 1.05) / 0.65) : 0;
      } else {
        w = kf(t, [[0, 0], [0.5, 1], [2.9, 1], [3.6, 0]]);
        hx = kf(t, [[0, 1], [0.8, 0.55], [2.8, 0.58], [3.6, 1]]);
        hy = kf(t, [[0, 0], [0.8, 0.78], [2.8, 0.8], [3.6, 0]]);
        pitch = kf(t, [[0, 0], [0.8, -0.75], [2.8, -0.7], [3.6, 0]]);
        const spread = kf(t, [[0, 0], [0.8, 1], [2.8, 1], [3.6, 0]]), tr = Math.sin(t * 38) * 0.06 * spread;
        arm = { a: -0.6 * spread + tr, b: -0.85 * spread - tr, c: -0.7 * spread + tr };
        mand = 0.12 + 0.8 * spread + Math.sin(t * 31) * 0.05 * spread;
        eye = 1 + 1.8 * spread; glow = 1 + 1.3 * spread;
        shake = 0.35 * spread;
        this.flareS = ss(0.7, 2.9, t) * 1.25 - 0.1; this.flareA = spread;
      }
    }
    if (!act || act.type !== 'roar') { this.flareA *= Math.max(0, 1 - dt * 2); }
    this.eye += (eye - this.eye) * Math.min(1, dt * 8); this.glow += (glow - this.glow) * Math.min(1, dt * 4); this.shake = shake;
    if (w > 0) {
      const A = P[NN], Ta = Tn(NN), side = V.nrm(V.cross(Ta, [0, 1, 0])), upa = V.cross(side, Ta);
      const Hp = V.add(A, V.add(V.sc(Ta, hx * NECK), V.sc(upa, hy * NECK)));
      const hf = V.nrm(V.add(V.sc(Ta, Math.cos(pitch)), V.sc(upa, -Math.sin(pitch))));
      const shk = [Math.sin(this.t * 41) * shake, Math.sin(this.t * 37 + 1) * shake, Math.sin(this.t * 33 + 2) * shake];
      const P0 = A, P1 = V.add(A, V.sc(Ta, NECK * 0.45)), P2 = V.sub(Hp, V.sc(hf, NECK * 0.45)), P3 = V.add(Hp, shk);
      // arc-length parametrised Bézier, mapped onto samples NN..0
      const dense = []; let L = 0;
      for (let k = 0; k <= 64; k++) {
        const t = k / 64, u = 1 - t, p = [0, 1, 2].map((c) => u * u * u * P0[c] + 3 * u * u * t * P1[c] + 3 * u * t * t * P2[c] + t * t * t * P3[c]);
        if (k) L += V.len(V.sub(p, dense[k - 1].p)); dense.push({ p, L });
      }
      for (let i = 0; i < NN; i++) {
        const target = (1 - i / NN) * L; let k = 1; while (k < 64 && dense[k].L < target) k++;
        const a = dense[k - 1], b = dense[k], f = (target - a.L) / ((b.L - a.L) || 1);
        const q = V.lerp(a.p, b.p, f), wi = w * ss(0, 0.35, 1 - i / NN);
        P[i] = V.lerp(P[i], q, wi);
      }
    }

    // ---- frames: tangents + parallel-transported normals, packed for the GPU ----
    const sp = this.spine;
    let hf = Tn(0); const sideH = V.nrm(V.cross(hf, [0, 1, 0]));
    let N = V.cross(sideH, hf);
    // bank the head with the turn
    const cr = Math.cos(this.roll), sr = Math.sin(this.roll); N = V.nrm(V.add(V.sc(N, cr), V.sc(sideH, sr)));
    for (let i = 0; i < NS; i++) {
      const Ti = Tn(i); N = V.nrm(V.sub(N, V.sc(Ti, V.dot(N, Ti))));
      const r = radius(i / (NS - 1));
      sp.set([P[i][0], P[i][1], P[i][2], r], i * 4);
      sp.set([Ti[0], Ti[1], Ti[2], 0], (NS + i) * 4);
      sp.set([N[0], N[1], N[2], 0], (2 * NS + i) * 4);
      if (i === 0) { hf = Ti; this.headN = N.slice(); }
    }
    // head frame: forward = body tangent at the head (or the action's pitched forward), up = transported normal
    const Y0 = this.headN, Z0 = hf, X0 = V.cross(Y0, Z0);
    const hp = V.add(P[0], V.sc(Z0, 6));
    this.head = frame(X0, Y0, Z0, hp);
    const bones = this.bones; bones.set(this.head, 0);
    const tt = this.t;
    bones.set(M(this.head, T(2.0, -4.6, 3.0), Ry(mand), Rx(0.12 + mand * 0.25)), HB.mandL * 16);
    bones.set(M(this.head, T(-2.0, -4.6, 3.0), Ry(-mand), Rx(0.12 + mand * 0.25)), HB.mandR * 16);
    ARMS.forEach((a, k) => {
      const tw = Math.sin(tt * (1.3 + k * 0.17) + k * 1.7) * 0.07, tw2 = Math.sin(tt * (2.1 + k * 0.23) + k) * 0.08;
      const r = 4.6, b0 = HB.arm + k * 3;
      const base = M(this.head, T(Math.cos(a.phi) * r, Math.sin(a.phi) * r, a.z), Rz(a.phi));
      const s1 = M(base, Ry(-(0.3 + arm.a + tw)), Rz(0.08 * Math.sin(tt * 0.9 + k)));
      const s2 = M(s1, T(a.len[0], 0, 0), Ry(-(1.0 + arm.b + tw2)));
      const s3 = M(s2, T(a.len[1], 0, 0), Ry(-(0.55 + arm.c + tw * 1.5)));
      bones.set(s1, b0 * 16); bones.set(s2, (b0 + 1) * 16); bones.set(s3, (b0 + 2) * 16);
    });
  }
  centre() { return this.P[Math.round(NS * 0.35)]; }
}
