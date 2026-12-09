// Procedural WebAudio voice for the pack — no samples. Barks and giggles are formant-filtered buzz with ring
// modulation for the servo/robot timbre, a canyon reverb, and per-source distance + stereo pan from the camera.
export class Sound {
  constructor() { this.ctx = null; this.on = false; this.cam = { p: [0, 0, 0], r: [1, 0, 0] }; this.last = {}; }
  enable() {
    if (!this.ctx) {
      const C = window.AudioContext || window.webkitAudioContext; if (!C) return false;
      const ctx = this.ctx = new C();
      this.master = ctx.createGain(); this.master.gain.value = 0.8;
      const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 4;
      this.master.connect(comp).connect(ctx.destination);
      // canyon reverb: decaying stereo noise impulse
      const len = ctx.sampleRate * 2.4, ir = ctx.createBuffer(2, len, ctx.sampleRate);
      for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < len; i++) { const t = i / len; d[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, 3.2) * (i < ctx.sampleRate * 0.09 ? 0.2 : 1); } }
      this.verb = ctx.createConvolver(); this.verb.buffer = ir;
      const vg = ctx.createGain(); vg.gain.value = 0.35; this.verb.connect(vg).connect(this.master);
      const nb = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate), nd = nb.getChannelData(0);
      for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
      this.noise = nb;
      // low wind bed
      const wind = ctx.createBufferSource(); wind.buffer = nb; wind.loop = true;
      const wf = ctx.createBiquadFilter(); wf.type = 'bandpass'; wf.frequency.value = 380; wf.Q.value = 0.6;
      const wg = ctx.createGain(); wg.gain.value = 0.025; wind.connect(wf).connect(wg).connect(this.master); wind.start();
      this.windF = wf;
    }
    this.ctx.resume(); this.on = true; return true;
  }
  disable() { this.on = false; if (this.ctx) this.ctx.suspend(); }
  listener(p, right) { this.cam.p = p; this.cam.r = right; }

  /** output chain for a source at world position P */
  _out(P, gain = 1) {
    const ctx = this.ctx, d = [P[0] - this.cam.p[0], P[1] - this.cam.p[1], P[2] - this.cam.p[2]], dist = Math.hypot(...d) || 1;
    const g = ctx.createGain(); g.gain.value = gain * Math.min(1.2, 30 / (dist + 12));
    const pan = ctx.createStereoPanner(); pan.pan.value = Math.max(-0.9, Math.min(0.9, (d[0] * this.cam.r[0] + d[2] * this.cam.r[2]) / dist));
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 18000 / (1 + dist / 90);
    g.connect(lp).connect(pan); pan.connect(this.master);
    const s = ctx.createGain(); s.gain.value = Math.min(1, 0.2 + dist / 200); pan.connect(s).connect(this.verb);
    return { node: g, dist };
  }
  _rate(key, gap) { const t = performance.now(); if (this.last[key] && t - this.last[key] < gap) return false; this.last[key] = t; return true; }

  /** buzz → formants → ring mod (servo timbre) */
  _voice(out, t0, dur, f0, f1, formants, gain, ring = 70, curve = 'exp') {
    const ctx = this.ctx;
    const osc = ctx.createOscillator(); osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(f0, t0);
    if (curve === 'exp') osc.frequency.exponentialRampToValueAtTime(f1, t0 + dur); else osc.frequency.linearRampToValueAtTime(f1, t0 + dur);
    const sq = ctx.createOscillator(); sq.type = 'square'; sq.frequency.setValueAtTime(f0 * 0.5, t0); sq.frequency.exponentialRampToValueAtTime(f1 * 0.5, t0 + dur);
    const mix = ctx.createGain(); mix.gain.value = 1;
    const sqg = ctx.createGain(); sqg.gain.value = 0.35; sq.connect(sqg).connect(mix); osc.connect(mix);
    // ring modulation: a gain node whose gain is driven by a low sine
    const rm = ctx.createGain(); rm.gain.value = 0.55; const mod = ctx.createOscillator(); mod.frequency.value = ring;
    const mg = ctx.createGain(); mg.gain.value = 0.45; mod.connect(mg).connect(rm.gain);
    mix.connect(rm);
    const env = ctx.createGain(); env.gain.setValueAtTime(0.0001, t0);
    env.gain.exponentialRampToValueAtTime(gain, t0 + Math.min(0.025, dur * 0.2));
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    for (const [f, q, g] of formants) { const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = q; const fg = ctx.createGain(); fg.gain.value = g; rm.connect(bp).connect(fg).connect(env); }
    env.connect(out);
    for (const o of [osc, sq, mod]) { o.start(t0); o.stop(t0 + dur + 0.05); }
  }
  _noise(out, t0, dur, f, q, gain, type = 'bandpass', sweep = 0) {
    const ctx = this.ctx, src = ctx.createBufferSource(); src.buffer = this.noise;
    const bp = ctx.createBiquadFilter(); bp.type = type; bp.frequency.setValueAtTime(f, t0); if (sweep) bp.frequency.exponentialRampToValueAtTime(sweep, t0 + dur); bp.Q.value = q;
    const env = ctx.createGain(); env.gain.setValueAtTime(gain, t0); env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(bp).connect(env).connect(out); src.start(t0, Math.random() * 0.5); src.stop(t0 + dur + 0.05);
  }
  _ping(out, t0, freqs, dur, gain) {
    const ctx = this.ctx;
    for (const f of freqs) { const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f; const g = ctx.createGain(); g.gain.setValueAtTime(gain, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur * (0.5 + Math.random())); o.connect(g).connect(out); o.start(t0); o.stop(t0 + dur * 1.6); }
  }

  bark(P, size = 1) {
    if (!this.on || !this._rate('bark', 90)) return;
    const { node } = this._out(P, 1.1), t = this.ctx.currentTime + 0.01, k = 1 / size;
    this._voice(node, t, 0.32, 260 * k, 115 * k, [[620, 4, 1.2], [1250, 6, 0.8], [2600, 8, 0.35]], 0.9, 63);
    this._noise(node, t, 0.22, 900, 1.2, 0.5, 'bandpass', 300);
    this._ping(node, t + 0.02, [1830, 2710, 4120], 0.18, 0.05);
  }
  laugh(P, size = 1) {
    if (!this.on || !this._rate('laugh', 140)) return;
    const { node } = this._out(P, 0.9), t = this.ctx.currentTime + 0.01, k = 1 / size;
    const n = 10 + Math.floor(Math.random() * 5);
    for (let i = 0; i < n; i++) {
      const tt = t + i * 0.155, rise = Math.sin((i / n) * Math.PI);
      const f = (520 + 260 * rise + Math.random() * 40) * k;
      this._voice(node, tt, 0.12, f * 1.08, f * 0.86, [[900, 5, 1.0], [2400, 7, 0.7], [3300, 9, 0.3]], 0.55, 90 + i * 3, 'lin');
      this._noise(node, tt, 0.06, 2200, 2, 0.12);
    }
  }
  snarl(P) {
    if (!this.on || !this._rate('snarl', 200)) return;
    const { node } = this._out(P, 0.8), t = this.ctx.currentTime + 0.01;
    this._voice(node, t, 0.9, 92, 78, [[420, 3, 1.2], [900, 4, 0.6]], 0.6, 31, 'lin');
    this._noise(node, t, 0.8, 520, 2, 0.2);
  }
  crunch(P, big = 1) {
    if (!this.on || !this._rate('crunch', 60)) return;
    const { node } = this._out(P, 1.2), t = this.ctx.currentTime + 0.005;
    this._noise(node, t, 0.35, 2600, 0.8, 0.9 * big, 'bandpass', 700);
    this._noise(node, t, 0.5, 180, 0.7, 0.8 * big, 'lowpass');
    this._ping(node, t, [523, 1347, 2210, 3170].map((f) => f * (0.8 + Math.random() * 0.4)), 0.45, 0.07);
    this._noise(node, t + 0.08, 0.25, 5200, 3, 0.25, 'bandpass');
  }
  step(P, w = 1) {
    if (!this.on || !this._rate('step', 45)) return;
    const { node, dist } = this._out(P, 0.9 * w); if (dist > 220) return;
    const ctx = this.ctx, t = ctx.currentTime + 0.005, o = ctx.createOscillator();
    o.type = 'sine'; o.frequency.setValueAtTime(70, t); o.frequency.exponentialRampToValueAtTime(32, t + 0.25);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.8, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
    o.connect(g).connect(node); o.start(t); o.stop(t + 0.35);
    this._noise(node, t, 0.12, 400, 0.8, 0.25, 'lowpass');
    this._ping(node, t, [880 + Math.random() * 300], 0.08, 0.02);
  }
  horn(P) {
    if (!this.on || !this._rate('horn', 400)) return;
    const { node } = this._out(P, 0.6), t = this.ctx.currentTime + 0.01;
    for (const f of [392, 494]) { const o = this.ctx.createOscillator(); o.type = 'square'; o.frequency.value = f; const lp = this.ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1800; const g = this.ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.12, t + 0.02); g.gain.setValueAtTime(0.12, t + 0.5); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.6); o.connect(lp).connect(g).connect(node); o.start(t); o.stop(t + 0.65); }
  }
}
