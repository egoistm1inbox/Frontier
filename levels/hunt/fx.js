// CPU particles drawn as point sprites: dust (alpha) kicked by giant feet and skidding cars, sparks (additive) from
// bites on sheet metal. One dynamic buffer per kind, laid out in the shared vertex format.
import { LOC, STRIDE } from '../undersea/gl.js';

export class Particles {
  constructor(gl, max = 5000) {
    this.gl = gl; this.max = max; this.list = []; this.data = new Float32Array(max * STRIDE);
    this.vao = gl.createVertexArray(); gl.bindVertexArray(this.vao);
    this.vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.vb); gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);
    const F = 4 * STRIDE;
    [[LOC.pos, 3, 0], [LOC.nrm, 3, 12], [LOC.uv, 2, 24], [LOC.sway, 1, 32]].forEach(([l, s, o]) => { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, s, gl.FLOAT, false, F, o); });
    gl.bindVertexArray(null);
    this.nDust = 0; this.nSpark = 0;
  }
  add(p) { if (this.list.length < this.max) this.list.push(p); }
  dust(P, n, spread, col = [0.62, 0.46, 0.32], size = 3, up = 2) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, s = Math.random() * spread;
      this.add({ k: 0, p: [P[0] + Math.cos(a) * s * 0.3, P[1] + 0.3, P[2] + Math.sin(a) * s * 0.3], v: [Math.cos(a) * s, up * (0.5 + Math.random()), Math.sin(a) * s], life: 0, max: 1.8 + Math.random() * 2.2, size: size * (0.6 + Math.random() * 0.8), grow: size * 1.4, c: col.map((x) => x * (0.85 + Math.random() * 0.3)), a: 0.2, g: -0.15, drag: 1.6 });
    }
  }
  sparks(P, n, dirv = [0, 1, 0]) {
    for (let i = 0; i < n; i++) {
      const v = [(Math.random() - 0.5) * 14 + dirv[0] * 6, Math.random() * 9 + 2, (Math.random() - 0.5) * 14 + dirv[2] * 6];
      this.add({ k: 1, p: [...P], v, life: 0, max: 0.35 + Math.random() * 0.5, size: 0.35 + Math.random() * 0.3, grow: -0.3, c: [3.2, 1.6 + Math.random() * 0.8, 0.5], a: 1, g: 18, drag: 0.6 });
    }
  }
  update(dt, ground) {
    const L = this.list;
    for (let i = L.length - 1; i >= 0; i--) {
      const p = L[i]; p.life += dt;
      if (p.life > p.max) { L[i] = L[L.length - 1]; L.pop(); continue; }
      const d = Math.exp(-p.drag * dt);
      p.v[0] *= d; p.v[1] = p.v[1] * d - p.g * dt; p.v[2] *= d;
      p.p[0] += p.v[0] * dt; p.p[1] += p.v[1] * dt; p.p[2] += p.v[2] * dt;
      if (p.k === 1) { const gy = ground(p.p[0], p.p[2]); if (p.p[1] < gy) { p.p[1] = gy; p.v[1] *= -0.35; p.v[0] *= 0.5; p.v[2] *= 0.5; } }
      p.size = Math.max(0.05, p.size + p.grow * dt);
    }
    // pack: dust first, sparks after
    const D = this.data; let n = 0;
    for (const kind of [0, 1]) {
      for (const p of L) {
        if (p.k !== kind) continue;
        const t = p.life / p.max, o = n * STRIDE;
        const a = kind ? p.a * (1 - t) : p.a * Math.min(1, t * 6) * (1 - t) * (1 - t);
        D[o] = p.p[0]; D[o + 1] = p.p[1]; D[o + 2] = p.p[2]; D[o + 3] = p.c[0]; D[o + 4] = p.c[1]; D[o + 5] = p.c[2];
        D[o + 6] = p.size; D[o + 7] = a; D[o + 8] = kind; n++;
      }
      if (kind === 0) this.nDust = n; else this.nSpark = n - this.nDust;
    }
    const gl = this.gl; gl.bindBuffer(gl.ARRAY_BUFFER, this.vb); gl.bufferSubData(gl.ARRAY_BUFFER, 0, D, 0, n * STRIDE);
  }
  drawDust() { if (!this.nDust) return; const gl = this.gl; gl.bindVertexArray(this.vao); gl.drawArrays(gl.POINTS, 0, this.nDust); }
  drawSparks() { if (!this.nSpark) return; const gl = this.gl; gl.bindVertexArray(this.vao); gl.drawArrays(gl.POINTS, this.nDust, this.nSpark); }
}
