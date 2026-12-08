// Thin WebGL2 helpers: programs with reflected uniforms, interleaved meshes, instance buffers, render targets.
export const LOC = { pos: 0, nrm: 1, uv: 2, sway: 3, iA: 4, iB: 5, iC: 6 };
export const STRIDE = 9;   // pos3 nrm3 uv2 sway1

export function program(gl, vs, fs, name = 'program') {
  const sh = (type, src) => {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(s), lines = src.split('\n');
      const m = /0:(\d+)/.exec(log || ''), at = m ? +m[1] : 0;
      throw new Error(`${name} ${type === gl.VERTEX_SHADER ? 'VS' : 'FS'}: ${log}\n${lines.slice(Math.max(0, at - 3), at + 2).map((l, i) => `${at - 2 + i}: ${l}`).join('\n')}`);
    }
    return s;
  };
  const p = gl.createProgram();
  gl.attachShader(p, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs));
  for (const [k, v] of Object.entries(LOC)) gl.bindAttribLocation(p, v, 'a' + k[0].toUpperCase() + k.slice(1));
  gl.bindAttribLocation(p, LOC.iA, 'iA'); gl.bindAttribLocation(p, LOC.iB, 'iB'); gl.bindAttribLocation(p, LOC.iC, 'iC');
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`${name} link: ${gl.getProgramInfoLog(p)}`);
  const uni = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) {
    const info = gl.getActiveUniform(p, i), key = info.name.replace(/\[0\]$/, '');
    uni[key] = { loc: gl.getUniformLocation(p, info.name), type: info.type, size: info.size };
  }
  let unit = 0;
  const set = (vals) => {
    unit = 0;
    for (const k in vals) {
      const u = uni[k]; if (!u) continue; const v = vals[k];
      switch (u.type) {
        case gl.FLOAT: u.size > 1 ? gl.uniform1fv(u.loc, v) : gl.uniform1f(u.loc, v); break;
        case gl.FLOAT_VEC2: gl.uniform2fv(u.loc, v); break;
        case gl.FLOAT_VEC3: gl.uniform3fv(u.loc, v); break;
        case gl.FLOAT_VEC4: gl.uniform4fv(u.loc, v); break;
        case gl.INT: case gl.BOOL: gl.uniform1i(u.loc, v); break;
        case gl.FLOAT_MAT4: gl.uniformMatrix4fv(u.loc, false, v); break;
        case gl.SAMPLER_2D: gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, v); gl.uniform1i(u.loc, unit++); break;
      }
    }
  };
  return { p, uni, use(vals) { gl.useProgram(p); if (vals) set(vals); }, set };
}

/** Interleaved static mesh (pos3 nrm3 uv2 sway1) + optional instance attributes iA/iB/iC (vec4 each, divisor 1). */
export function mesh(gl, data, indices, { instanced = 0, dynamic = false } = {}) {
  const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
  const vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  const F = 4 * STRIDE;
  [[LOC.pos, 3, 0], [LOC.nrm, 3, 12], [LOC.uv, 2, 24], [LOC.sway, 1, 32]].forEach(([l, s, o]) => { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, s, gl.FLOAT, false, F, o); });
  let ib = null, inst = null;
  if (indices) { ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW); }
  if (instanced) {
    inst = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, inst); gl.bufferData(gl.ARRAY_BUFFER, instanced * 48, dynamic ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW);
    [LOC.iA, LOC.iB, LOC.iC].forEach((l, i) => { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 4, gl.FLOAT, false, 48, i * 16); gl.vertexAttribDivisor(l, 1); });
  }
  gl.bindVertexArray(null);
  const count = indices ? indices.length : data.length / STRIDE, type = indices instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT;
  return {
    vao, count, instances: 0,
    setInstances(arr, n) { gl.bindBuffer(gl.ARRAY_BUFFER, inst); gl.bufferSubData(gl.ARRAY_BUFFER, 0, arr, 0, n * 12); this.instances = n; },
    draw(mode = gl.TRIANGLES) {
      gl.bindVertexArray(vao);
      if (instanced) { if (!this.instances) return; indices ? gl.drawElementsInstanced(mode, count, type, 0, this.instances) : gl.drawArraysInstanced(mode, 0, count, this.instances); }
      else indices ? gl.drawElements(mode, count, type, 0) : gl.drawArrays(mode, 0, count);
    },
  };
}

/** Accumulating geometry builder (pos, nrm, uv, sway) for procedural meshes. */
export class Geo {
  constructor() { this.v = []; this.i = []; }
  get n() { return this.v.length / STRIDE; }
  vert(p, nrm, uv = [0, 0], sway = 0) { this.v.push(p[0], p[1], p[2], nrm[0], nrm[1], nrm[2], uv[0], uv[1], sway); return this.n - 1; }
  tri(a, b, c) { this.i.push(a, b, c); }
  quad(a, b, c, d) { this.i.push(a, b, c, a, c, d); }
  merge(g) { const o = this.n; this.v.push(...g.v); for (const k of g.i) this.i.push(k + o); }
  build(gl, opts) { return mesh(gl, new Float32Array(this.v), this.n > 65535 ? new Uint32Array(this.i) : new Uint16Array(this.i), opts); }
  /** recompute smooth normals from triangles */
  normals() {
    const V = this.v, N = new Float32Array(this.n * 3);
    for (let k = 0; k < this.i.length; k += 3) {
      const [a, b, c] = [this.i[k], this.i[k + 1], this.i[k + 2]].map((x) => x * STRIDE);
      const e1 = [V[b] - V[a], V[b + 1] - V[a + 1], V[b + 2] - V[a + 2]], e2 = [V[c] - V[a], V[c + 1] - V[a + 1], V[c + 2] - V[a + 2]];
      const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
      for (const x of [a, b, c]) { const q = (x / STRIDE) * 3; N[q] += n[0]; N[q + 1] += n[1]; N[q + 2] += n[2]; }
    }
    for (let j = 0; j < this.n; j++) { const q = j * 3, l = Math.hypot(N[q], N[q + 1], N[q + 2]) || 1; V[j * STRIDE + 3] = N[q] / l; V[j * STRIDE + 4] = N[q + 1] / l; V[j * STRIDE + 5] = N[q + 2] / l; }
    return this;
  }
}

export function target(gl, w, h, { float = false, depth = false, filter = gl.LINEAR } = {}) {
  const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
  if (float) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
  else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  let dtex = null;
  if (depth) {
    dtex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, dtex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, w, h, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, dtex, 0);
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return { fb, tex, dtex, w, h };
}
