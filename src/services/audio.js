// Audio service: WebAudio graph, mixer buses, UI sounds and the real-time engine synthesizer.
import { OS } from '../os/system.js';

export const ENGINES = {
  v8: { id: 'v8', name: 'V8 Crossplane', desc: 'Deep, lumpy burble with a hard-edged bark at the top.', cyl: 8, idle: 780, redline: 7200, sub: 0.55, lope: 0.35, dist: 2.4, cutoff: 850, rough: 0.35, h2: 0.3, color: '#ff7a1a' },
  v12: { id: 'v12', name: 'V12 Exotic', desc: 'Smooth, layered howl that screams past 8,000 rpm.', cyl: 12, idle: 1000, redline: 9200, sub: 0.12, lope: 0.04, dist: 1.4, cutoff: 1900, rough: 0.12, h2: 0.55, color: '#ff2d46' },
  flat6: { id: 'flat6', name: 'Flat-6 Boxer', desc: 'Metallic rasp, crisp throttle blips and a high-rev wail.', cyl: 6, idle: 900, redline: 9000, sub: 0.3, lope: 0.12, dist: 1.9, cutoff: 1400, rough: 0.22, h2: 0.45, color: '#e8a640' },
  i4t: { id: 'i4t', name: 'Inline-4 Turbo', desc: 'Buzzy four with spooling turbo whistle and blow-off.', cyl: 4, idle: 850, redline: 7600, sub: 0.08, lope: 0.06, dist: 2.8, cutoff: 1100, rough: 0.3, h2: 0.35, turbo: 1, color: '#3fa9ff' },
  rotary: { id: 'rotary', name: 'Twin Rotor', desc: 'Angry brap at idle turning into a chainsaw shriek.', cyl: 4, idle: 1100, redline: 9500, sub: 0.2, lope: 0.5, dist: 3.4, cutoff: 1600, rough: 0.4, h2: 0.6, color: '#a46bff' },
  electric: { id: 'electric', name: 'Tri-Motor EV', desc: 'Silent shove with rising inverter and gear whine.', electric: true, idle: 0, redline: 16000, color: '#3cf5a6' },
};

const MIX_DEFAULT = { engine: 0.8, exhaust: 0.8, intake: 0.5, turbo: 0.6, tires: 0.6, wind: 0.5, ui: 0.55, comms: 0.9, alerts: 0.8 };

export class AudioService {
  constructor() {
    this.ctx = null;
    const st = OS.storage.get('audio', {});
    this.master = st.master ?? 0.7;
    this.muted = false;
    this.mix = { ...MIX_DEFAULT, ...(st.mix || {}) };
    const unlock = () => { this.ensure(); if (this.ctx?.state === 'suspended') this.ctx.resume(); };
    window.addEventListener('pointerdown', unlock, { capture: true });
    window.addEventListener('keydown', unlock, { capture: true });
  }
  ensure() {
    if (this.ctx) return this.ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    this.ctx = new AC();
    this.out = this.ctx.createGain(); this.out.connect(this.ctx.destination);
    this.bus = {};
    for (const k of ['ui', 'engine', 'comms', 'alerts']) { const g = this.ctx.createGain(); g.connect(this.out); this.bus[k] = g; }
    this._applyGains();
    const len = this.ctx.sampleRate * 2, buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.noiseBuf = buf;
    return this.ctx;
  }
  _save() { OS.storage.set('audio', { master: this.master, mix: this.mix }); }
  _applyGains() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.out.gain.setTargetAtTime(this.muted ? 0 : this.master, t, 0.03);
    this.bus.ui.gain.setTargetAtTime(this.mix.ui, t, 0.03);
    this.bus.engine.gain.setTargetAtTime(this.mix.engine, t, 0.03);
    this.bus.comms.gain.setTargetAtTime(this.mix.comms, t, 0.03);
    this.bus.alerts.gain.setTargetAtTime(this.mix.alerts, t, 0.03);
  }
  setMaster(v) { this.master = v; this.muted = false; this._applyGains(); this._save(); OS.bus.emit('audio:master', v); }
  toggleMute() { this.muted = !this.muted; this._applyGains(); OS.bus.emit('audio:master', this.master); }
  setMix(k, v) { this.mix[k] = v; this._applyGains(); this._save(); OS.bus.emit('audio:mix', this.mix); }
  noise() { const n = this.ctx.createBufferSource(); n.buffer = this.noiseBuf; n.loop = true; n.loopStart = Math.random(); return n; }

  /** Short synthesized UI / system sounds. */
  uiSound(type) {
    if (type === 'tap' && !OS.settings?.get('uiSounds')) return;
    const ctx = this.ensure(); if (!ctx || ctx.state !== 'running') return;
    const t = ctx.currentTime, bus = type === 'notify' || type === 'alert' ? this.bus.alerts : this.bus.ui;
    const tone = (f, start, dur, vol = 0.2, wave = 'sine', f2) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = wave; o.frequency.setValueAtTime(f, t + start); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + start + dur);
      g.gain.setValueAtTime(0.0001, t + start); g.gain.exponentialRampToValueAtTime(vol, t + start + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + start + dur);
      o.connect(g); g.connect(bus); o.start(t + start); o.stop(t + start + dur + 0.02);
    };
    const tv = OS.settings?.get('touchVolume') ?? 0.5;
    switch (type) {
      case 'tap': tone(1800, 0, 0.03, 0.05 * tv * 2, 'sine', 1200); break;
      case 'toggle': tone(1200, 0, 0.05, 0.08, 'triangle'); break;
      case 'notify': tone(880, 0, 0.16, 0.14); tone(1320, 0.11, 0.22, 0.12); break;
      case 'alert': tone(660, 0, 0.12, 0.2, 'square'); tone(660, 0.18, 0.12, 0.2, 'square'); break;
      case 'unlock': tone(520, 0, 0.12, 0.12, 'sine', 780); tone(1040, 0.08, 0.2, 0.08); break;
      case 'error': tone(220, 0, 0.18, 0.15, 'sawtooth', 160); break;
      case 'match': tone(523, 0, 0.14, 0.16); tone(659, 0.12, 0.14, 0.16); tone(784, 0.24, 0.3, 0.16); break;
      case 'squelchOn': case 'squelchOff': {
        const n = this.noise(), f = ctx.createBiquadFilter(), g = ctx.createGain();
        f.type = 'bandpass'; f.frequency.value = 2400; f.Q.value = 0.8;
        g.gain.setValueAtTime(0.12, t); g.gain.exponentialRampToValueAtTime(0.0001, t + (type === 'squelchOn' ? 0.08 : 0.16));
        n.connect(f); f.connect(g); g.connect(this.bus.comms); n.start(t); n.stop(t + 0.2);
        if (type === 'squelchOff') { tone(1650, 0.03, 0.07, 0.07, 'sine'); tone(1250, 0.1, 0.09, 0.07, 'sine'); }
        else tone(1250, 0, 0.05, 0.05);
        break;
      }
      default: tone(1000, 0, 0.05, 0.05);
    }
  }
}

/** Real-time engine synthesizer driven by rpm/throttle. */
export class EngineSynth {
  constructor(audio, profileId = 'v8', opts = {}) {
    this.audio = audio; this.ctx = audio.ensure();
    this.opts = { exhaust: 'sport', pops: 0.5, turbo: 0.5, intake: 0.5, stage: 'mid', ...opts };
    this.rpm = 900; this.throttle = 0; this.load = 0;
    this.analyser = this.ctx.createAnalyser(); this.analyser.fftSize = 2048; this.analyser.smoothingTimeConstant = 0.75;
    this.output = this.ctx.createGain(); this.output.gain.value = 0;
    this.panner = this.ctx.createStereoPanner ? this.ctx.createStereoPanner() : this.ctx.createGain();
    this.cabin = this.ctx.createBiquadFilter(); this.cabin.type = 'lowpass'; this.cabin.Q.value = 0.5; this.cabin.frequency.value = 20000;
    this.output.connect(this.cabin); this.cabin.connect(this.panner); this.panner.connect(this.analyser); this.analyser.connect(audio.bus.engine);
    this.nodes = [];
    this.setProfile(profileId);
    if (this.opts.stage === 'cabin') this.setOption('stage', 'cabin');
    this.output.gain.setTargetAtTime(1, this.ctx.currentTime, 0.2);
  }
  _clear() { for (const n of this.nodes) { try { n.stop?.(); } catch { /* */ } try { n.disconnect(); } catch { /* */ } } this.nodes = []; }
  setProfile(id) {
    this._clear();
    const P = this.p = ENGINES[id] || ENGINES.v8, ctx = this.ctx, t = ctx.currentTime;
    const track = (n) => { this.nodes.push(n); return n; };
    const sum = track(ctx.createGain());
    this.lp = track(ctx.createBiquadFilter()); this.lp.type = 'lowpass'; this.lp.Q.value = 0.9;
    this.shaper = track(ctx.createWaveShaper()); this.shaper.oversample = '2x';
    this.post = track(ctx.createGain());
    const hp = track(ctx.createBiquadFilter()); hp.type = 'highpass'; hp.frequency.value = 28;
    sum.connect(this.shaper); this.shaper.connect(this.lp); this.lp.connect(hp); hp.connect(this.post); this.post.connect(this.output);
    this.oscs = [];
    const osc = (type, mult, gain) => {
      const o = track(ctx.createOscillator()), g = track(ctx.createGain());
      o.type = type; o.frequency.value = 50; g.gain.value = gain; o.connect(g); g.connect(this.am || sum); o.start(t);
      this.oscs.push({ o, mult, g, base: gain }); return g;
    };
    if (P.electric) {
      this.am = null;
      osc('sine', 1, 0.5); osc('sine', 3, 0.08); osc('triangle', 0.5, 0.12);
      this.inverter = track(ctx.createOscillator()); this.inverter.type = 'sine'; this.inverter.frequency.value = 7200;
      this.invGain = track(ctx.createGain()); this.invGain.gain.value = 0; this.inverter.connect(this.invGain); this.invGain.connect(this.post); this.inverter.start(t);
      this.shaper.curve = this._curve(0.4);
    } else {
      // amplitude modulation for the lumpy firing order
      this.am = track(ctx.createGain()); this.am.gain.value = 1 - P.lope; this.am.connect(sum);
      this.lfo = track(ctx.createOscillator()); this.lfo.type = 'sine';
      this.lfoGain = track(ctx.createGain()); this.lfoGain.gain.value = P.lope;
      this.lfo.connect(this.lfoGain); this.lfoGain.connect(this.am.gain); this.lfo.start(t);
      osc('sawtooth', 1, 0.42); osc('square', 0.5, P.sub * 0.5); osc('sawtooth', 2, P.h2 * 0.3); osc('sine', 0.25, P.sub * 0.6);
      // combustion roughness
      this.rn = track(this.audio.noise()); const bp = track(ctx.createBiquadFilter()); bp.type = 'bandpass'; bp.Q.value = 1.2;
      this.roughBp = bp; this.roughG = track(ctx.createGain()); this.roughG.gain.value = 0;
      this.rn.connect(bp); bp.connect(this.roughG); this.roughG.connect(sum); this.rn.start(t);
      // intake roar
      this.inN = track(this.audio.noise()); const ibp = track(ctx.createBiquadFilter()); ibp.type = 'bandpass'; ibp.frequency.value = 520; ibp.Q.value = 0.7;
      this.inG = track(ctx.createGain()); this.inG.gain.value = 0; this.inN.connect(ibp); ibp.connect(this.inG); this.inG.connect(this.post); this.inN.start(t);
      // turbo whistle
      this.tb = track(ctx.createOscillator()); this.tb.type = 'sine'; this.tbG = track(ctx.createGain()); this.tbG.gain.value = 0;
      this.tb.connect(this.tbG); this.tbG.connect(this.output); this.tb.start(t);
      this.shaper.curve = this._curve(P.dist * this._exh().dist);
    }
    this.boost = 0;
    this.update(0);
  }
  _exh() { return { stock: { dist: 0.7, cut: 0.7, gain: 0.75 }, sport: { dist: 1, cut: 1, gain: 1 }, straight: { dist: 1.5, cut: 1.7, gain: 1.25 } }[this.opts.exhaust] || { dist: 1, cut: 1, gain: 1 }; }
  _curve(k) {
    const n = 1024, c = new Float32Array(n);
    for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; c[i] = Math.tanh(x * k) / Math.tanh(k); }
    return c;
  }
  setOption(k, v) {
    this.opts[k] = v;
    if (k === 'exhaust' && !this.p.electric) this.shaper.curve = this._curve(this.p.dist * this._exh().dist);
    if (k === 'stage') { if (this.panner.pan) this.panner.pan.value = 0; this.cabin.frequency.setTargetAtTime(v === 'cabin' ? 1400 : 20000, this.ctx.currentTime, 0.1); }
  }
  /** Called every frame with current rpm/throttle (0..1). */
  update(dt, rpm = this.rpm, throttle = this.throttle) {
    const P = this.p, ctx = this.ctx, t = ctx.currentTime, k = 0.025;
    const prevThrottle = this.throttle;
    this.rpm = rpm; this.throttle = throttle;
    const rn = Math.min(1, rpm / P.redline);
    const exh = this._exh();
    if (P.electric) {
      const f = Math.max(1, rpm / 60 * 8 / 6);
      for (const s of this.oscs) s.o.frequency.setTargetAtTime(f * s.mult, t, k);
      this.oscs[0].g.gain.setTargetAtTime(0.06 + rn * 0.25 * (0.4 + throttle), t, k);
      this.oscs[1].g.gain.setTargetAtTime(rn * 0.05 * throttle, t, k);
      this.invGain.gain.setTargetAtTime(0.004 + throttle * 0.012, t, k);
      this.inverter.frequency.setTargetAtTime(6800 + rn * 2400, t, 0.1);
      this.lp.frequency.setTargetAtTime(2500 + rn * 5000, t, k);
      this.post.gain.setTargetAtTime(0.35 * this.opts.intake * 2, t, k);
      return;
    }
    const f = rpm / 60 * (P.cyl / 2);
    for (const s of this.oscs) s.o.frequency.setTargetAtTime(Math.max(5, f * s.mult), t, k);
    this.lfo.frequency.setTargetAtTime(f / (P.cyl / 2) * 0.5, t, k);
    const load = 0.35 + throttle * 0.65;
    this.oscs[0].g.gain.setTargetAtTime(0.42 * load, t, k);
    this.oscs[2].g.gain.setTargetAtTime(P.h2 * 0.3 * (0.3 + rn), t, k);
    this.roughBp.frequency.setTargetAtTime(f * 3, t, k);
    this.roughG.gain.setTargetAtTime(P.rough * (0.15 + throttle * 0.6) * 0.5, t, k);
    this.lp.frequency.setTargetAtTime((P.cutoff + rn * 3200 * (0.4 + throttle * 0.6)) * exh.cut, t, k);
    this.post.gain.setTargetAtTime(0.32 * exh.gain * (0.55 + throttle * 0.45) * (0.5 + this.audio.mix.exhaust * 0.6), t, k);
    this.inG.gain.setTargetAtTime(throttle * rn * 0.25 * this.opts.intake * this.audio.mix.intake * 2, t, k);
    // turbo
    const tb = (P.turbo ? 1 : 0.35) * this.opts.turbo;
    this.boost += ((throttle > 0.4 ? rn : 0) - this.boost) * Math.min(1, dt * (throttle > 0.4 ? 1.5 : 4));
    this.tb.frequency.setTargetAtTime(1800 + this.boost * 6500, t, 0.05);
    this.tbG.gain.setTargetAtTime(this.boost * 0.035 * tb * this.audio.mix.turbo * 1.5, t, 0.05);
    // lift-off events
    if (prevThrottle > 0.6 && throttle < 0.2) {
      if (this.boost > 0.3 && tb > 0.05) this._blowOff(this.boost * tb);
      if (rpm > P.redline * 0.45) this._pops(this.opts.pops);
    }
  }
  _blowOff(amt) {
    const ctx = this.ctx, t = ctx.currentTime, n = this.audio.noise(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    f.type = 'highpass'; f.frequency.value = 1500;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.12 * amt * this.audio.mix.turbo, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
    n.connect(f); f.connect(g); g.connect(this.output); n.start(t); n.stop(t + 0.5);
  }
  _pops(amount) {
    if (amount <= 0.02) return;
    const ctx = this.ctx, t0 = ctx.currentTime;
    let t = t0 + 0.05;
    const count = Math.round(2 + amount * 10);
    for (let i = 0; i < count; i++) {
      t += 0.03 + Math.random() * 0.12;
      if (Math.random() > amount + 0.2) continue;
      const n = this.audio.noise(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      f.type = 'bandpass'; f.frequency.value = 600 + Math.random() * 1400; f.Q.value = 1.5;
      const v = 0.25 + Math.random() * 0.4;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v * this.audio.mix.exhaust, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05 + Math.random() * 0.04);
      n.connect(f); f.connect(g); g.connect(this.output); n.start(t); n.stop(t + 0.12);
    }
  }
  destroy() {
    const t = this.ctx.currentTime;
    this.output.gain.setTargetAtTime(0, t, 0.08);
    setTimeout(() => { this._clear(); try { this.output.disconnect(); this.cabin.disconnect(); this.panner.disconnect(); this.analyser.disconnect(); } catch { /* */ } }, 400);
  }
}
