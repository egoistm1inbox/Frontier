// ClusterGL — slim WebGL2 host for the Frontier instrument-cluster encoder (engine vendored unchanged in
// ./vendor from the cluster Workbench, via the Frontier-1 HMI). It only does the 2D cluster path: no cockpit, no vehicle mesh,
// no simulator. One shared GL context renders every cluster "slot" (hero, thumbnails, saver) into
// its own 1280×480 render target; callers copy the presented frame into their own 2D canvases.
//
// Transition material: a 2D port of the engine's SurfaceMaterialTransition preset
// (Engine/Shaders/MaterialSpace/DynamicMaskSeam.slang → EvaluateSweepTransitionMaskGpu): an
// organic fbm sweep front, jittered by a hex lattice, with a crisp ionised seam line and glowing
// hex edges. The outgoing cluster is rendered as brushed titanium ahead of the front, the
// incoming one emerges from liquid obsidian behind it.
//
// C++ port: ClusterRenderer owns one render target per slot; encodeSurface() output is uploaded
// as an instance buffer (24 floats / primitive, 6 verts / instance) exactly as here.
import { InstrumentClusterEncoder } from './vendor/InstrumentClusterEncoder.js';
import { ProceduralTypefaceSheet } from './vendor/ProceduralTypefaceBuilder.js';
import { LayeredClusterBuffer } from './vendor/ClusterLayerAnalyzer.js';
import { InstrumentPrimitiveVertexGlsl, InstrumentPrimitiveFragmentGlsl } from './vendor/InstrumentPrimitiveShaders.js';

export const CW = 1280, CH = 480;

const FULL_VS = `#version 300 es
precision highp float;
out vec2 vUv;
void main() {
  vec2 c[6] = vec2[6](vec2(0,0), vec2(1,0), vec2(1,1), vec2(0,0), vec2(1,1), vec2(0,1));
  vUv = c[gl_VertexID % 6];
  gl_Position = vec4(vUv * 2.0 - 1.0, 0.0, 1.0);
}`;

// Composite: A (outgoing) → B (incoming) across the sweep seam. uProg < 0 → plain blit of A.
const TRANSITION_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uA;
uniform sampler2D uB;
uniform float uProg;
uniform float uTime;
uniform vec3 uSeam;
uniform float uBg;
out vec4 oCol;

float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++) { s += a * vnoise(p); p *= 2.03; a *= 0.5; } return s; }
// hex lattice: x = distance to cell edge, y = cell hash
vec2 hexCell(vec2 p) {
  const vec2 r = vec2(1.0, 1.7320508);
  vec2 h = r * 0.5;
  vec2 a = mod(p, r) - h, b = mod(p - h, r) - h;
  vec2 g = dot(a, a) < dot(b, b) ? a : b;
  vec2 id = p - g;
  vec2 q = abs(g);
  float edge = 0.5 - max(dot(q, normalize(vec2(1.0, 1.7320508))), q.x);
  return vec2(edge, h21(floor(id * 10.0)));
}
vec3 bg(vec4 t) { return vec3(0.018, 0.020, 0.024) * uBg * (1.0 - t.a) + t.rgb; }

void main() {
  vec2 uv = vec2(vUv.x, vUv.y);
  vec4 A = texture(uA, uv);
  if (uProg < 0.0) { oCol = vec4(bg(A), 1.0); return; }
  vec4 B = texture(uB, uv);
  vec2 P = (uv * 2.0 - 1.0) * vec2(1.0, 480.0 / 1280.0);           // NormPos (uniform half-extent)
  vec2 axis = normalize(vec2(1.0, -0.42));
  float center = mix(-1.25, 1.25, uProg);
  float organic = (fbm(uv * vec2(5.2, 2.0) + uTime * 0.05) - 0.5) * 0.14;
  vec2 hx = hexCell(uv * vec2(1280.0, 480.0) / 22.0);
  float jitter = (hx.y - 0.5) * 0.08;
  float front = dot(P, axis) + organic + jitter - center;           // < 0 → already swept (shows B)

  float blendB = 1.0 - smoothstep(-0.032, 0.032, front);
  float seam = exp(-pow(front * 28.0, 2.0));
  float hexEdge = (1.0 - smoothstep(0.015, 0.085, hx.x / 0.5)) * exp(-pow(front * 15.0, 2.0));

  // brushed titanium ahead of the seam (outgoing cluster gets a cold metal sheen)
  float brush = vnoise(vec2(uv.x * 1100.0, uv.y * 18.0));
  float ahead = smoothstep(0.32, 0.0, front) * step(0.0, front);
  vec3 colA = bg(A);
  colA = mix(colA, mix(vec3(0.40, 0.43, 0.47), vec3(0.62, 0.65, 0.70), brush) * (0.35 + 0.65 * dot(colA, vec3(0.33)) + 0.18), ahead * 0.55);
  // liquid obsidian behind the seam (incoming cluster surfaces through a glossy black coat)
  float behind = clamp(-front / 0.36, 0.0, 1.0);
  float flake = smoothstep(0.86, 0.995, h21(floor(uv * vec2(640.0, 240.0))));
  vec3 obsidian = vec3(0.012, 0.016, 0.026) + vec3(0.025, 0.055, 0.105) * (flake + 0.35 * seam);
  vec3 colB = mix(obsidian, bg(B), smoothstep(0.0, 1.0, behind));

  vec3 rgb = mix(colA, colB, blendB);
  vec3 glow = mix(uSeam, vec3(1.0), seam * 0.78) * ((seam * 1.6 + hexEdge * 0.9) * 0.42);
  oCol = vec4(rgb + glow, 1.0);
}`;

function compile(gl, vs, fs) {
  const mk = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
  const p = gl.createProgram(); gl.attachShader(p, mk(gl.VERTEX_SHADER, vs)); gl.attachShader(p, mk(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  return p;
}
function target(gl, w, hgt) {
  const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, hgt, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  const fbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return { tex, fbo };
}
function dummy(gl, w, hgt) {
  const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, hgt, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(w * hgt * 4));
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  return t;
}

/** A render slot: its own encoder (springs, boot state), primitive buffer and render target. */
class Slot {
  constructor(host, theme) {
    this.host = host; this.theme = theme;
    this.encoder = new InstrumentClusterEncoder();
    this.buf = new LayeredClusterBuffer(2048); this.buf.configureSurface(CW, CH);
    this.rt = target(host.gl, CW, CH);
    this.encoder.skipBootSequence();
  }
  setTheme(theme, boot = false) { this.theme = theme; this.encoder = new InstrumentClusterEncoder(); if (boot) this.encoder.beginBootSequence(); else this.encoder.skipBootSequence(); }
  boot() { this.encoder.beginBootSequence(); }
  get booting() { return this.encoder.isBootActive(); }
  /** Encode + rasterise one frame of this slot's cluster into its render target. */
  draw(reading) {
    const host = this.host, gl = host.gl;
    const cfg = { clusterTheme: this.theme, driveProfile: reading.driveProfile ?? 1, stabilityControlEnabled: true, hudPitchOffsetDeg: 0, hudBrightness: 1, activeHmiPage: 0 };
    this.encoder.encodeSurface(this.buf, host.typeface, reading, cfg);
    this.buf.analyzeAndFilter(this.theme);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.rt.fbo); gl.viewport(0, 0, CW, CH);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    const n = this.buf.filteredCount;
    if (n > 0) {
      host.syncTypeface();
      const p = host.prim, U = host.primU;
      gl.useProgram(p);
      gl.uniform2f(U.size, CW, CH); gl.uniform1f(U.time, reading.elapsedSeconds); gl.uniform1f(U.range, host.typeface.activeDistRangePx || ProceduralTypefaceSheet.DistanceRangePx);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, host.fontTex); gl.uniform1i(U.font, 0);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, host.waveTex); gl.uniform1i(U.wave, 1);
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, host.auxTex); gl.uniform1i(U.aux, 2);
      gl.bindVertexArray(host.vao); gl.bindBuffer(gl.ARRAY_BUFFER, host.vbo);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.buf.filteredSubarray());
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, n);
      gl.bindVertexArray(null);
    }
  }
}

class ClusterHost {
  constructor() { this.gl = null; this.failed = null; this.t0 = performance.now(); }
  init() {
    if (this.gl || this.failed) return !!this.gl;
    try {
      const cv = document.createElement('canvas'); cv.width = CW; cv.height = CH;
      const gl = cv.getContext('webgl2', { alpha: false, antialias: false, premultipliedAlpha: true, preserveDrawingBuffer: false });
      if (!gl) throw new Error('WebGL2 unavailable');
      this.canvas = cv; this.gl = gl;
      this.typeface = new ProceduralTypefaceSheet();
      this.prim = compile(gl, InstrumentPrimitiveVertexGlsl, InstrumentPrimitiveFragmentGlsl);
      const loc = (n) => gl.getUniformLocation(this.prim, n);
      this.primU = { size: loc('uSurfaceSizePx'), time: loc('uElapsedSeconds'), range: loc('uDistanceRangePx'), font: loc('uTypefaceSheet'), wave: loc('uWaveformStrip'), aux: loc('uAuxCameraFeed') };
      this.comp = compile(gl, FULL_VS, TRANSITION_FS);
      const cl = (n) => gl.getUniformLocation(this.comp, n);
      this.compU = { a: cl('uA'), b: cl('uB'), prog: cl('uProg'), time: cl('uTime'), seam: cl('uSeam'), bg: cl('uBg') };
      this.fontTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.fontTex);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      this.fontRev = -1; this.syncTypeface();
      this.waveTex = dummy(gl, 64, 4); this.auxTex = dummy(gl, 16, 16);
      this.vao = gl.createVertexArray(); this.vbo = gl.createBuffer();
      gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
      gl.bufferData(gl.ARRAY_BUFFER, 2048 * 96, gl.DYNAMIC_DRAW);
      for (let l = 0; l < 6; l++) { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 4, gl.FLOAT, false, 96, l * 16); gl.vertexAttribDivisor(l, 1); }
      gl.bindVertexArray(null);
      this.emptyVao = gl.createVertexArray();
      cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.failed = 'context lost'; });
      return true;
    } catch (e) { console.warn('[ClusterGL]', e.message); this.failed = e.message; this.gl = null; return false; }
  }
  syncTypeface() {
    if (this.fontRev === this.typeface.textureRevision) return;
    const gl = this.gl; gl.bindTexture(gl.TEXTURE_2D, this.fontTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, this.typeface.activeWidthPx, this.typeface.activeHeightPx, 0, gl.RGBA, gl.UNSIGNED_BYTE, this.typeface.rgba8Texels);
    this.fontRev = this.typeface.textureRevision;
  }
  slot(theme = 0) { return this.init() ? new Slot(this, theme) : null; }
  release(slot) { if (!slot || !this.gl) return; this.gl.deleteTexture(slot.rt.tex); this.gl.deleteFramebuffer(slot.rt.fbo); }
  /** Composite slot A (optionally transitioning to B at progress p ∈ [0,1]) to the shared canvas. */
  present(a, b = null, p = -1, seam = [0.28, 0.86, 1.0]) {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, CW, CH); gl.disable(gl.BLEND);
    gl.useProgram(this.comp); gl.bindVertexArray(this.emptyVao);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, a.rt.tex); gl.uniform1i(this.compU.a, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, (b || a).rt.tex); gl.uniform1i(this.compU.b, 1);
    gl.uniform1f(this.compU.prog, b ? p : -1); gl.uniform1f(this.compU.time, (performance.now() - this.t0) / 1000);
    gl.uniform3fv(this.compU.seam, seam); gl.uniform1f(this.compU.bg, 1);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.bindVertexArray(null);
    return this.canvas;
  }
  /** Copy the presented frame into a visible 2D canvas (must be called in the same task as present). */
  blit(dst, cover = false) {
    const g = dst.getContext('2d'); const w = dst.width, hh = dst.height;
    const s = cover ? Math.max(w / CW, hh / CH) : Math.min(w / CW, hh / CH);
    const dw = CW * s, dh = CH * s;
    g.clearRect(0, 0, w, hh); g.drawImage(this.canvas, (w - dw) / 2, (hh - dh) / 2, dw, dh);
  }
}
export const ClusterGL = new ClusterHost();

/** Telemetry for the encoder. mode: 'live' (our vehicle service telemetry T), 'sweep' (demo sweep), 'idle'.
 *  profile: 0 comfort · 1 sport · 2 track · 3 drift (sets the cluster's drive-mode accent). */
export function clusterReading(mode, t, dt, T, theme = 0, profile = 1) {
  const s = T || {};
  let rpm, spd, gear, gLat, gLon, thr, brk;
  const maxRpm = theme === 4 ? 10000 : theme === 3 ? 9000 : 8500;
  if (mode === 'sweep') {
    const w = 0.5 - 0.5 * Math.cos(t * 0.95);
    rpm = 850 + w * (maxRpm - 1050); spd = w * 246; gear = spd < 5 ? 0 : Math.min(7, 1 + Math.floor(spd / 38));
    gLat = Math.sin(t * 1.35) * 0.88; gLon = Math.cos(t * 0.95) * 0.52; thr = Math.max(0.05, w); brk = Math.max(0, -Math.sin(t * 0.95) * 0.65);
  } else if (mode === 'idle') {
    rpm = 850 + Math.sin(t * 3) * 14; spd = 0; gear = 0; gLat = 0; gLon = 0; thr = 0; brk = 0;
  } else {
    rpm = s.rpm ?? 850; spd = s.speed ?? 0; gear = s.gear ?? 0;
    gLat = s.gLat ?? 0; gLon = s.gLong ?? 0; thr = s.throttle ?? 0; brk = s.brake ?? 0;
  }
  const ratio = Math.max(0, Math.min(1, rpm / maxRpm));
  const fuel = (s.charge ?? 74) / 100, baseTyre = 72 + Math.abs(gLat) * 16;
  const sig = Math.sin(t * 6) > 0;
  return {
    deltaSeconds: dt, elapsedSeconds: t,
    engineRpm: rpm, redlineRpm: maxRpm * 0.85, maximumRpm: maxRpm, speedKph: spd, activeGear: gear,
    turboBoostBar: -0.25 + ratio * 1.65, enginePowerKw: Math.round(Math.max(18, 485 * Math.pow(ratio, 1.25) * (0.45 + 0.55 * thr))),
    engineTorqueNm: Math.round(Math.max(95, 720 * Math.sin(Math.min(1, ratio * 1.25) * Math.PI * 0.72) * (0.4 + 0.6 * thr))),
    throttle01: thr, brake01: brk, steeringNormalized: gLat * 0.25,
    coolantCelsius: s.coolant ?? 90, coolantTempCelsius: s.coolant ?? 90, oilCelsius: 94, fuelLevel01: fuel, estimatedRangeKm: Math.round(s.range ?? fuel * 640),
    odometerKm: s.odometer ?? 15874.2, lateralG: gLat, longitudinalG: gLon, aeroDownforceNewtons: Math.round(0.046 * spd * spd),
    leftSignalActive: mode === 'sweep' && sig && Math.sin(t * 0.3) > 0.6, rightSignalActive: false,
    absIntervening: false, escIntervening: false, augmentedHud: { roadCarpetEnabled: true },
    driveProfile: profile,
    corners: [0, 1, 2, 3].map((i) => ({ tyreSurfaceCelsius: baseTyre + (i > 1 ? 3 : 0) + (i % 2 ? -1 : 1) * gLat * 6 })),
  };
}
