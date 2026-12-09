// Prey: procedural cars with tear-off parts. Each car is one rigid-skinned draw (12 bones). Parts stay attached
// until a hyena rips them off; then their bone follows the hyena's jaw, and finally falls as tumbling debris.
import { Kit, sell, loft, cyl } from './kit.js';
import { I4, M, T, S, Rx, Ry, Rz, R, pt, mul, frame, V } from './xf.js';
import { heightAt, roadR, roadPt, roadTan, ARENA } from './world.js';
import { rng } from '../undersea/noise.js';

export const CB = { body: 0, cabin: 1, hood: 2, trunk: 3, doorL: 4, doorR: 5, bumpF: 6, bumpR: 7, wheel: 8 };
export const NCB = 12;
export const CAR_HALF = [0.95, 0.75, 2.3];
const WHEELS = [[0.8, 0.36, 1.42], [-0.8, 0.36, 1.42], [0.8, 0.36, -1.38], [-0.8, 0.36, -1.38]];
// rest centre of every tearable part (car space) — part geometry is authored around these
const PART_AT = { [CB.cabin]: [0, 1.12, -0.2], [CB.hood]: [0, 0.9, 1.45], [CB.trunk]: [0, 0.94, -1.85], [CB.doorL]: [0.93, 0.7, -0.05], [CB.doorR]: [-0.93, 0.7, -0.05], [CB.bumpF]: [0, 0.44, 2.22], [CB.bumpR]: [0, 0.46, -2.22] };
const PAINT = [[0.55, 0.05, 0.04], [0.06, 0.18, 0.5], [0.85, 0.85, 0.82], [0.04, 0.04, 0.045], [0.75, 0.45, 0.05], [0.12, 0.35, 0.22], [0.5, 0.52, 0.55], [0.85, 0.75, 0.1]];

export function buildCar(gl) {
  const kit = new Kit(1), A = (g, xf, mat, bone, ex = 0) => kit.add(g, xf, mat, bone, ex);
  const at = (b, x, y, z) => { const c = PART_AT[b] || [0, 0, 0]; return T(x - c[0], y - c[1], z - c[2]); };
  // body shell + sills + grille + lights
  A(loft([{ z: -2.28, y: 0.6, w: 0.86, h: 0.24, e: 0.3 }, { z: -2.1, y: 0.62, w: 0.92, h: 0.3, e: 0.3 }, { z: 1.85, y: 0.6, w: 0.92, h: 0.29, e: 0.3 }, { z: 2.26, y: 0.56, w: 0.86, h: 0.19, e: 0.3 }], 20), I4(), 11, CB.body);
  A(sell(0.93, 0.07, 1.95, 0.25, 0.3), T(0, 0.32, 0), 4, CB.body);
  for (const [x, , z] of WHEELS) A(cyl(0.44, 0.44, 0.2, 18, false), M(T(x * 1.08, 0.38, z), Rz(Math.PI / 2)), 4, CB.body);
  A(sell(0.5, 0.09, 0.03, 0.3, 0.3), T(0, 0.6, 2.27), 4, CB.body);
  for (const s of [1, -1]) {
    A(sell(0.17, 0.055, 0.03, 0.3, 0.3), T(s * 0.62, 0.72, 2.25), 15, CB.body);
    A(sell(0.17, 0.05, 0.03, 0.3, 0.3), T(s * 0.64, 0.76, -2.27), 19, CB.body);
  }
  A(sell(0.6, 0.2, 1.15, 0.5, 0.6), T(0, 0.72, -0.2), 4, CB.body);           // interior tub (seen once panels go)
  for (const s of [1, -1]) A(sell(0.25, 0.25, 0.25, 0.4, 0.4), T(s * 0.4, 0.9, 0.1), 4, CB.body);
  // cabin: glasshouse + roof
  A(loft([{ z: -1.35, y: 1.12, w: 0.74, h: 0.22, e: 0.45, hb: 1.2 }, { z: -0.95, y: 1.17, w: 0.8, h: 0.27, e: 0.45, hb: 1.1 }, { z: 0.35, y: 1.17, w: 0.8, h: 0.27, e: 0.45, hb: 1.1 }, { z: 0.85, y: 1.06, w: 0.76, h: 0.17, e: 0.45, hb: 1.3 }], 18), at(CB.cabin, 0, 0, 0), 12, CB.cabin);
  A(sell(0.73, 0.045, 0.78, 0.25, 0.35), at(CB.cabin, 0, 1.43, -0.32), 11, CB.cabin);
  for (const s of [1, -1]) A(sell(0.04, 0.24, 0.05, 0.3, 0.3), M(at(CB.cabin, s * 0.76, 1.2, 0.68), Rx(-0.7)), 11, CB.cabin);
  // panels
  A(sell(0.86, 0.05, 0.72, 0.25, 0.35), M(at(CB.hood, 0, 0.9, 1.45), Rx(0.08)), 11, CB.hood);
  A(sell(0.83, 0.05, 0.42, 0.25, 0.35), at(CB.trunk, 0, 0.94, -1.85), 11, CB.trunk);
  for (const [b, s] of [[CB.doorL, 1], [CB.doorR, -1]]) {
    A(sell(0.045, 0.3, 0.95, 0.25, 0.3), at(b, s * 0.93, 0.7, -0.05), 11, b);
    A(sell(0.03, 0.012, 0.09, 0.3, 0.3), at(b, s * 0.975, 0.86, 0.35), 14, b);
  }
  A(sell(0.92, 0.12, 0.13, 0.3, 0.35), at(CB.bumpF, 0, 0.44, 2.22), 4, CB.bumpF);
  A(sell(0.92, 0.12, 0.13, 0.3, 0.35), at(CB.bumpR, 0, 0.46, -2.22), 4, CB.bumpR);
  A(sell(0.26, 0.07, 0.02, 0.3, 0.3), at(CB.bumpR, 0, 0.5, -2.36), 14, CB.bumpR);
  // wheels (bone origin = hub)
  for (let i = 0; i < 4; i++) {
    A(cyl(0.36, 0.36, 0.26, 22), Rz(Math.PI / 2), 13, CB.wheel + i);
    A(cyl(0.23, 0.23, 0.275, 16), Rz(Math.PI / 2), 14, CB.wheel + i);
    for (let k = 0; k < 5; k++) A(sell(0.02, 0.17, 0.035, 0.4, 0.4), M(Rx(k * 1.2566), T(0.14 * (WHEELS[i][0] > 0 ? 1 : -1), 0.0, 0)), 4, CB.wheel + i);
  }
  return kit.build(gl);
}

/** lane point (right-hand traffic) at road angle th for travel direction dir: [x, z, fx, fz] */
function laneAt(th, dir) {
  const p = roadPt(th), tg = roadTan(th), fx = tg[0] * dir, fz = tg[1] * dir;
  return [p[0] + fz * 3.2, p[1] - fx * 3.2, fx, fz];
}
let ID = 0;
export class Car {
  constructor(seed, th, dir = 1) {
    const r = rng(seed * 977 + 13);
    this.id = ID++; this.seed = r() * 10;
    this.tint = PAINT[Math.floor(r() * PAINT.length)];
    this.suv = r() < 0.35; this.scale = this.suv ? [1.02, 1.13, 1.04] : [1, 1, 1];
    this.dir = dir;
    const q = laneAt(th, dir);
    this.p = [q[0], 0, q[1]];
    this.h = Math.atan2(q[2], q[3]);
    this.v = 14; this.steer = 0; this.spin = 0; this.hp = 1; this.damage = 0; this.crush = 0;
    this.state = 'cruise'; this.t = 0; this.panic = 0; this.honk = 0; this.wobble = r() * 10;
    this.bodyPitch = 0; this.bodyRoll = 0; this.jolt = 0; this.yawKick = 0;
    this.parts = {}; for (const b of [CB.cabin, CB.hood, CB.trunk, CB.doorL, CB.doorR, CB.bumpF, CB.bumpR, 8, 9, 10, 11]) this.parts[b] = { on: true, m: null, vel: null, av: null, carrier: null, rest: 0 };
    this.bones = new Float32Array(NCB * 16);
    this.world = I4(); this.alpha = 1;
  }
  get fwd() { return [Math.sin(this.h), 0, Math.cos(this.h)]; }
  get right() { return [Math.cos(this.h), 0, -Math.sin(this.h)]; }
  get vel() { const f = this.fwd; return [f[0] * this.v, 0, f[2] * this.v]; }
  get alive() { return this.state === 'cruise' || this.state === 'flee'; }
  attachedParts() { return Object.entries(this.parts).filter(([, p]) => p.on).map(([b]) => +b); }

  /** distance from a world point to this car's oriented box (metres, 0 inside) */
  distTo(P) {
    const d = V.sub(P, this.p), f = this.fwd, rt = this.right;
    const lx = Math.abs(V.dot(d, rt)) - CAR_HALF[0], lz = Math.abs(V.dot(d, f)) - CAR_HALF[2], ly = Math.abs(d[1] - 0.8) - CAR_HALF[1];
    return Math.hypot(Math.max(lx, 0), Math.max(ly, 0), Math.max(lz, 0));
  }

  hit(amount, from) {
    if (!this.alive) return;
    this.hp -= amount; this.damage = Math.min(1, this.damage + amount * 0.9);
    this.jolt = 1; this.yawKick += (V.dot(V.sub(this.p, from), this.right) > 0 ? 1 : -1) * 0.22;
    this.v *= 0.7; this.state = 'flee'; this.panic = 1;
    if (this.hp <= 0) { this.state = 'dead'; this.t = 0; }
  }

  /** tear a part off into a hyena's jaw; returns the bone index or -1 */
  tear(carrier) {
    const order = [CB.bumpF, CB.bumpR, CB.hood, CB.doorL, CB.doorR, CB.trunk, 8, 9, 10, 11, CB.cabin];
    const mouth = carrier.rig.mouth;
    const opts = order.filter((b) => this.parts[b].on).map((b) => [b, V.len(V.sub(pt(this.world, PART_AT[b] || WHEELS[b - 8]), mouth))]).sort((a, b) => a[1] - b[1]);
    if (!opts.length) return -1;
    const b = opts[0][0], p = this.parts[b];
    p.on = false; p.carrier = carrier; p.carryT = 1.4 + Math.random() * 0.8;
    p.grip = M(Rx((Math.random() - 0.5) * 1.2), Rz((Math.random() - 0.5) * 1.4));
    this.crush = Math.min(1, this.crush + 0.07); this.damage = Math.min(1, this.damage + 0.08);
    return b;
  }

  update(dt, threats, ground) {
    this.t += dt;
    const f = this.fwd, rt = this.right;
    if (this.state === 'cruise' || this.state === 'flee') {
      let want, vmax;
      // threat field
      let away = [0, 0, 0], near = 1e9;
      for (const h of threats) { const d = V.sub(this.p, h.p); d[1] = 0; const l = Math.hypot(d[0], d[2]); near = Math.min(near, l); if (l < 160) away = V.add(away, V.sc(d, 1 / (l * l + 1))); }
      if (near < 95 || this.state === 'flee') { if (this.state !== 'flee') this.honk = 1; this.state = 'flee'; this.panic = Math.min(1, this.panic + dt * 0.5); }
      if (this.state === 'flee') {
        const la = Math.hypot(away[0], away[2]);
        let dx = la > 1e-6 ? away[0] / la : f[0], dz = la > 1e-6 ? away[2] / la : f[2];
        // keep inside the basin: blend toward the centre near the edge
        const r = Math.hypot(this.p[0], this.p[2]), edge = Math.max(0, (r - ARENA * 0.75) / (ARENA * 0.25));
        dx = dx * (1 - edge) - (this.p[0] / r) * edge * 1.6; dz = dz * (1 - edge) - (this.p[2] / r) * edge * 1.6;
        // panicky weave
        const wv = Math.sin(this.t * 0.9 + this.wobble) * 0.45;
        const c = Math.cos(wv), s = Math.sin(wv); [dx, dz] = [dx * c + dz * s, -dx * s + dz * c];
        want = Math.atan2(dx, dz);
        vmax = 24.5 * (0.45 + 0.55 * Math.max(0, this.hp));
        if (near > 260) { this.state = 'cruise'; this.panic = 0; }
      } else {
        // follow the road loop (pure pursuit on the lane)
        const th = Math.atan2(this.p[2], this.p[0]) + (this.dir * 22) / roadR(Math.atan2(this.p[2], this.p[0]));
        const q = laneAt(th, this.dir);
        want = Math.atan2(q[0] - this.p[0], q[1] - this.p[2]);
        vmax = 15;
      }
      let dh = want - this.h; while (dh > Math.PI) dh -= 2 * Math.PI; while (dh < -Math.PI) dh += 2 * Math.PI;
      const steerT = Math.max(-0.55, Math.min(0.55, dh * 1.6));
      this.steer += (steerT - this.steer) * Math.min(1, dt * 5);
      this.v += Math.max(-14, Math.min(6.5, (vmax - this.v) * 2)) * dt;
    } else if (this.state === 'dead') {
      this.v = Math.max(0, this.v - 16 * dt); this.steer *= 0.95;
    } else this.v = 0;

    // bicycle model + kicks from bites
    this.h += (this.v / 2.8) * Math.tan(this.steer) * dt + this.yawKick * Math.min(1, dt * 6);
    this.yawKick *= Math.max(0, 1 - dt * 6);
    this.p[0] += Math.sin(this.h) * this.v * dt; this.p[2] += Math.cos(this.h) * this.v * dt;
    this.spin += (this.v / 0.36) * dt;
    this.honk = Math.max(0, this.honk - dt);
    this.jolt = Math.max(0, this.jolt - dt * 3);

    // ride on the ground: height from wheel contacts, suspension pitch/roll from accel + turn
    const w = WHEELS.map(([x, , z]) => ground(this.p[0] + rt[0] * x + f[0] * z, this.p[2] + rt[2] * x + f[2] * z));
    const gy = (w[0] + w[1] + w[2] + w[3]) / 4;
    const gp = Math.atan2(((w[2] + w[3]) - (w[0] + w[1])) / 2, 2.8), gr = Math.atan2(((w[1] + w[3]) - (w[0] + w[2])) / 2, 1.6);
    const lat = (this.v * this.v / 2.8) * Math.tan(this.steer) * 0.0025;
    this.bodyRoll += (gr + lat + Math.sin(this.t * 40) * this.jolt * 0.06 - this.bodyRoll) * Math.min(1, dt * 6);
    this.bodyPitch += (gp + Math.sin(this.t * 33) * this.jolt * 0.04 - this.bodyPitch) * Math.min(1, dt * 6);
    this.p[1] = gy;
    const sc = this.scale, crush = this.crush;
    this.world = M(T(this.p[0], gy, this.p[2]), Ry(this.h), Rx(this.bodyPitch), Rz(this.bodyRoll), S(sc[0], sc[1], sc[2]));
    const body = M(this.world, T(0, -crush * 0.25, 0), S(1 + crush * 0.08, 1 - crush * 0.35, 1));
    this.bones.set(body, 0);
    for (const k in this.parts) {
      const b = +k, p = this.parts[b];
      let m;
      if (p.on) {
        if (b >= 8) { const wh = WHEELS[b - 8]; m = M(this.world, T(wh[0], wh[1] - crush * 0.15, wh[2]), Ry(b < 10 ? this.steer : 0), Rx(this.spin)); }
        else { const c = PART_AT[b]; m = M(body, T(c[0], c[1], c[2]), b === CB.cabin ? S(1, 1 - crush * 0.5, 1) : I4()); }
      } else if (p.carrier) {
        m = M(p.carrier.rig.jawM, p.grip, b >= 8 ? Rz(Math.PI / 2) : I4());
        p.carryT -= dt;
        if (p.carryT <= 0) { // drop it: inherit the hyena's motion plus a fling
          const hv = p.carrier.vel; p.vel = [hv[0] + (Math.random() - 0.5) * 6, 3 + Math.random() * 3, hv[2] + (Math.random() - 0.5) * 6];
          p.av = [(Math.random() - 0.5) * 8, (Math.random() - 0.5) * 8, (Math.random() - 0.5) * 8]; p.carrier = null; p.rest = 0;
        }
      } else {
        // tumbling debris
        m = p.m;
        if (p.rest < 1) {
          p.vel[1] -= 18 * dt;
          const P = [m[12] + p.vel[0] * dt, m[13] + p.vel[1] * dt, m[14] + p.vel[2] * dt], gyb = ground(P[0], P[2]) + 0.12;
          m = M(T(P[0], P[1], P[2]), Rx(p.av[0] * dt), Ry(p.av[1] * dt), Rz(p.av[2] * dt), T(-m[12], -m[13], -m[14]), m);
          m[12] = P[0]; m[13] = P[1]; m[14] = P[2];
          if (P[1] < gyb) { m[13] = gyb; p.vel = [p.vel[0] * 0.5, Math.abs(p.vel[1]) * 0.3, p.vel[2] * 0.5]; p.av = p.av.map((v) => v * 0.5); if (Math.abs(p.vel[1]) < 1) { p.rest += dt * 3; } }
          if (p.rest >= 1) {
            // settle flat-ish: level the part's up axis toward the ground normal
            // snap whichever local axis points most up/down to the vertical, so panels lie flat
            const ax = [[m[0], m[1], m[2]], [m[4], m[5], m[6]], [m[8], m[9], m[10]]].map(V.nrm);
            let k = 0; for (let q = 1; q < 3; q++) if (Math.abs(ax[q][1]) > Math.abs(ax[k][1])) k = q;
            const up = [0, Math.sign(ax[k][1]) || 1, 0], a1 = ax[(k + 1) % 3], A1 = V.nrm([a1[0], 0, a1[2]]), A2 = V.cross(up, A1);
            const cols = []; cols[k] = up; cols[(k + 1) % 3] = A1; cols[(k + 2) % 3] = A2;
            const sx = Math.hypot(m[0], m[1], m[2]);
            const det = V.dot(V.cross(cols[0], cols[1]), cols[2]); if (det < 0) cols[(k + 2) % 3] = V.sc(A2, -1);
            m = M(frame(cols[0], cols[1], cols[2], [m[12], m[13], m[14]]), S(sx));
          }
        }
      }
      p.m = m;
      this.bones.set(m, b * 16);
    }
  }
}
