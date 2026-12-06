// Vehicle Audio: engine & exhaust sound design with a live dyno. Real-time WebAudio synthesis (EngineSynth).
// Modes: Free rev (hold to rev, limiter + crackle), Drive cycle (pulls through the car's real gear ratios), Live (follows telemetry).
import { OS } from '../os/system.js';
import { App, appBar, useCss } from '../os/app.js';
import { h, icon, clear, button, segmented, slider, toggle } from '../os/ui.js';
import { ENGINES, EngineSynth } from '../services/audio.js';
import { clamp } from '../gfx/math.js';

const DEFAULT_STATE = { profile: 'v8', exhaust: 'sport', pops: 0.5, turbo: 0.5, intake: 0.5, stage: 'exterior' };
const REV_RATE = { v8: 1, v12: 1.2, flat6: 1.35, i4t: 1.1, rotary: 1.6, electric: 0.9 };

export default class AudioApp extends App {
  onCreate() {
    useCss('audio');
    this.st = { ...DEFAULT_STATE, profile: OS.services.vehicle.config.engine.profile || 'v8', ...this.storageGet('state', {}) };
    this.mode = 'rev';
    this.on = false; this.rpm = 0; this.throttle = 0; this.hold = false; this.fixedThrottle = 0;
    this.cycle = null; this.cutT = 0; this.peak = 0;

    this.bar = appBar({ title: 'Vehicle Audio', subtitle: 'Engine & exhaust sound', onBack: () => OS.wm.back(), actions: [
      button('Mixer', { variant: 'tonal', icon: 'sliders', onClick: () => this._mixer() }),
    ] });
    this.bar.showBack(true);

    this.list = h('div', { class: 'au-list' });
    // dyno
    this.tach = h('canvas', { class: 'au-tach' });
    this.scope = h('canvas', { class: 'au-scope' });
    this.ignBtn = h('button', { class: 'au-ign', onClick: () => this.toggleEngine() }, h('span', { class: 'au-ign-k' }, 'ENGINE'), h('b', null, 'START'), h('span', { class: 'au-ign-k' }, 'STOP'));
    this.revBtn = h('button', { class: 'au-rev' }, icon('fire', 34), h('b', null, 'Hold to rev'), h('span', null, 'or hold W / ↑'));
    const down = (e) => { e.preventDefault(); this.revBtn.setPointerCapture?.(e.pointerId); this.hold = true; this.revBtn.classList.add('on'); if (!this.on) this.toggleEngine(); };
    const up = () => { this.hold = false; this.revBtn.classList.remove('on'); };
    this.revBtn.addEventListener('pointerdown', down); this.revBtn.addEventListener('pointerup', up); this.revBtn.addEventListener('pointercancel', up);
    this.modeSeg = segmented([{ value: 'rev', label: 'Free rev', icon: 'gauge' }, { value: 'cycle', label: 'Drive cycle', icon: 'route' }, { value: 'live', label: 'Live', icon: 'car' }], 'rev', (m) => this.setMode(m));
    this.thrSl = slider({ label: 'Throttle hold', min: 0, max: 100, step: 1, value: 0, fmt: (v) => v + '%', onInput: (v) => { this.fixedThrottle = v / 100; } });
    this.modeInfo = h('div', { class: 'au-modeinfo' });
    this.readout = h('div', { class: 'au-readout' });
    const dyno = h('div', { class: 'au-dyno' },
      h('div', { class: 'au-dyno-top' }, this.modeSeg, this.readout),
      h('div', { class: 'au-gauge' }, this.tach),
      this.scope,
      h('div', { class: 'au-ctrls' }, this.ignBtn, this.revBtn, h('div', { class: 'au-ctrl-side' }, this.thrSl, this.modeInfo)));
    // tuning
    this.tune = h('div', { class: 'au-tune' });
    this.root.append(this.bar, h('div', { class: 'au-body' }, this.list, dyno, this.tune));

    this._keys = (e) => {
      if (!this.resumed || e.target.tagName === 'INPUT') return;
      const k = e.key.toLowerCase();
      if (k === 'w' || k === 'arrowup') { e.preventDefault(); e.stopPropagation(); if (e.type === 'keydown') { if (!this.hold) down(e); } else up(); }
      if (k === 'i' && e.type === 'keydown') this.toggleEngine();
    };
    window.addEventListener('keydown', this._keys, true); window.addEventListener('keyup', this._keys, true);
    this.ro = new ResizeObserver(() => this._size()); this.ro.observe(this.tach); this.ro.observe(this.scope);
    this.loop((dt) => this._tick(dt));
    this._renderList(); this._renderTune(); this._modeInfo();
  }
  onPause() { if (this.on && this.mode !== 'live') this.stopEngine(true); this.hold = false; }
  onDestroy() { window.removeEventListener('keydown', this._keys, true); window.removeEventListener('keyup', this._keys, true); this.ro?.disconnect(); this.synth?.destroy(); OS.services.vehicle.releaseDrive('audio'); }
  get E() { return ENGINES[this.st.profile] || ENGINES.v8; }
  _save() { this.storageSet('state', this.st); }

  // ---- engine lifecycle ----
  toggleEngine() { if (this.on) this.stopEngine(); else this.startEngine(); }
  startEngine() {
    const ctx = OS.audio.ensure(); if (!ctx) { OS.ui.toast('Audio is not available'); return; }
    if (ctx.state === 'suspended') ctx.resume();
    this.synth?.destroy();
    this.synth = new EngineSynth(OS.audio, this.st.profile, { exhaust: this.st.exhaust, pops: this.st.pops, turbo: this.st.turbo, intake: this.st.intake, stage: this.st.stage });
    this.on = true; this.crank = this.E.electric ? 0 : 0.9; this.rpm = this.E.electric ? 0 : 150;
    this.ignBtn.classList.add('on');
    if (this.E.electric) OS.audio.uiSound('unlock');
    if (this.mode === 'cycle') this._startCycle();
  }
  stopEngine(quiet) {
    this.on = false; this.ignBtn.classList.remove('on');
    const s = this.synth; this.synth = null;
    if (s) { this.coast = { synth: s, rpm: this.rpm }; }
    this.cycle = null;
    if (!quiet) this._modeInfo();
  }
  setMode(m) {
    this.mode = m; this.cycle = null; this.modeSeg.set(m);
    OS.services.vehicle.releaseDrive('audio');
    this.thrSl.style.display = m === 'rev' ? '' : 'none';
    this.revBtn.disabled = m !== 'rev';
    if (m === 'cycle' && this.on) this._startCycle();
    if (m === 'live' && !this.on) this.startEngine();
    if (m === 'live') { this.st.stage = this.st.stage || 'cabin'; }
    this._modeInfo();
  }
  _modeInfo() {
    const t = { rev: 'Blip the throttle, bounce the limiter and listen for crackle on lift-off.', cycle: `Pulls through all ${OS.services.vehicle.config.gearbox.gears} gears of your ${OS.services.vehicle.config.gearbox.type === 'manual' ? 'manual' : 'automatic'} gearbox, then lifts and downshifts.`, live: 'Follows the vehicle’s live RPM and throttle — start a route in Navigation to hear it.' }[this.mode];
    clear(this.modeInfo).append(icon('info', 18), h('span', null, t));
    if (this.mode === 'cycle') this.modeInfo.append(button(this.cycle ? 'Restart' : 'Run cycle', { small: true, variant: 'tonal', icon: 'play', onClick: () => { if (!this.on) this.startEngine(); else this._startCycle(); } }));
  }
  _startCycle() {
    const g = OS.services.vehicle.config.gearbox;
    this.cycle = { t: 0, gear: 1, v: 0, phase: 'pull', ratios: g.ratios, fd: g.finalDrive, pan: -1 };
    this._modeInfo();
  }

  // ---- simulation ----
  _tick(dt) {
    const E = this.E, idle = E.idle || 0, red = E.redline;
    let rpmLimit = red, gearTxt = '', speed = null;
    if (this.coast) { // engine spinning down after stop
      this.coast.rpm *= Math.pow(0.18, dt); this.coast.synth.update(dt, this.coast.rpm, 0);
      if (this.coast.rpm < (idle ? idle * 0.35 : 60)) { this.coast.synth.destroy(); this.coast = null; }
      this.rpm = this.coast?.rpm || 0;
    }
    if (this.on && this.synth) {
      if (this.crank > 0) { // starter motor
        this.crank -= dt;
        this.rpm = 180 + Math.abs(Math.sin(this.crank * 38)) * 220;
        if (this.crank <= 0) { this.rpm = idle * 1.9; this.flare = 0.6; }
        this.synth.update(dt, this.rpm, 0.1);
      } else {
        let thr = 0, target = idle;
        if (this.mode === 'rev') {
          const want = this.hold ? 1 : this.fixedThrottle;
          this.throttle += (want - this.throttle) * Math.min(1, dt * (want > this.throttle ? 14 : 9));
          thr = this.throttle;
          target = idle + thr * (red * 1.04 - idle);
        } else if (this.mode === 'cycle' && this.cycle) {
          const c = this.cycle, wheel = (v) => (v / (2 * Math.PI * 0.345)) * 60;
          c.t += dt;
          if (c.phase === 'pull') {
            thr = 1;
            const r = c.ratios[c.gear - 1] * c.fd;
            const acc = clamp(9.5 / (c.ratios[0] / c.ratios[c.gear - 1]) ** 0.85, 0.6, 9.5);
            c.v += acc * dt;
            target = Math.max(idle * 1.4, wheel(c.v) * r);
            if (c.gear === 1 && c.v < 4) target = Math.max(target, red * 0.45);
            if (target > red * 0.95) { if (c.gear < c.ratios.length) { c.gear++; this.shiftCut = 0.12; } else { c.phase = 'lift'; c.liftT = 0; } }
            if (c.v > 95) { c.phase = 'lift'; c.liftT = 0; }
          } else {
            thr = 0; c.liftT += dt;
            c.v = Math.max(0, c.v - 5.5 * dt);
            const r = c.ratios[c.gear - 1] * c.fd;
            target = Math.max(idle, wheel(c.v) * r);
            if (target < red * 0.33 && c.gear > 1) { c.gear--; this.blip = 0.18; }
            if (c.v <= 0.5) { this.cycle = null; this._modeInfo(); }
          }
          if (this.shiftCut > 0) { this.shiftCut -= dt; thr = 0.05; }
          if (this.blip > 0) { this.blip -= dt; thr = 0.8; target *= 1.15; }
          gearTxt = String(c.gear); speed = c.v * 3.6;
          if (this.st.stage === 'exterior' && this.synth.panner.pan) { c.pan = clamp(-1 + c.t / 6, -1, 1); this.synth.panner.pan.setTargetAtTime(c.pan * 0.85, OS.audio.ctx.currentTime, 0.1); }
        } else if (this.mode === 'live') {
          const T = OS.services.vehicle.telemetry;
          target = Math.max(idle, T.rpm / 8200 * red); thr = T.throttle; gearTxt = T.gear ? String(T.gear) : 'N'; speed = T.speed;
        }
        // limiter
        if (this.rpm >= red && thr > 0.5) { this.cutT = 0.07; if (Math.random() < this.st.pops * 0.5) this.synth._pops(this.st.pops * 0.4); }
        if (this.cutT > 0) { this.cutT -= dt; thr = 0; target = red * 0.9; }
        if (this.flare > 0) { this.flare -= dt; target = Math.max(target, idle * 1.6); }
        const rate = (REV_RATE[this.st.profile] || 1) * (target > this.rpm ? (this.mode === 'cycle' ? 30 : 7) : 3.2);
        this.rpm += (target - this.rpm) * Math.min(1, dt * rate);
        this.rpm = clamp(this.rpm, 0, red * 1.02);
        this.synth.update(dt, this.rpm, thr);
        this.throttleShown = thr;
      }
      this.peak = Math.max(this.peak, this.rpm);
    }
    this._drawTach(gearTxt, speed);
    this._drawScope();
    this.readout.innerHTML = `<div><b>${Math.round(this.rpm)}</b><span>rpm</span></div><div><b>${Math.round((this.throttleShown || 0) * 100)}%</b><span>throttle</span></div><div><b>${Math.round(this.peak)}</b><span>peak</span></div>`;
  }
  _size() {
    for (const c of [this.tach, this.scope]) { const r = c.getBoundingClientRect(), d = Math.min(2, (window.devicePixelRatio || 1)); if (r.width < 2) continue; c.width = Math.round(r.width * d); c.height = Math.round(r.height * d); }
  }
  _drawTach(gearTxt, speed) {
    const c = this.tach, g = c.getContext('2d'), W = c.width, H = c.height; if (!W) return;
    const E = this.E, red = E.redline, max = Math.ceil(red * 1.12 / 1000) * 1000;
    const cx = W / 2, cy = H * 0.56, R = Math.min(W * 0.46, H * 0.5);
    const a0 = Math.PI * 0.78, a1 = Math.PI * 2.22, ang = (r) => a0 + (r / max) * (a1 - a0);
    const acc = getComputedStyle(this.root).getPropertyValue('--accent').trim() || '#ff7a1a';
    g.clearRect(0, 0, W, H);
    g.lineCap = 'round';
    g.lineWidth = R * 0.075; g.strokeStyle = 'rgba(255,255,255,.07)'; g.beginPath(); g.arc(cx, cy, R, a0, a1); g.stroke();
    g.strokeStyle = 'rgba(255,45,70,.35)'; g.beginPath(); g.arc(cx, cy, R, ang(red), a1); g.stroke();
    const grad = g.createLinearGradient(cx - R, 0, cx + R, 0); grad.addColorStop(0, acc); grad.addColorStop(1, this.rpm > red * 0.92 ? '#ff2d46' : acc);
    g.strokeStyle = grad; g.shadowColor = acc; g.shadowBlur = R * 0.08;
    if (this.rpm > 10) { g.beginPath(); g.arc(cx, cy, R, a0, ang(Math.min(this.rpm, max))); g.stroke(); }
    g.shadowBlur = 0;
    g.fillStyle = 'rgba(255,255,255,.75)'; g.font = `600 ${R * 0.085}px Inter, system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    const step = max > 12000 ? 2000 : 1000;
    for (let r = 0; r <= max; r += step / 4) {
      const a = ang(r), major = r % step === 0, r1 = R * (major ? 0.82 : 0.86), r2 = R * 0.9;
      g.strokeStyle = r >= red ? 'rgba(255,45,70,.9)' : major ? 'rgba(255,255,255,.6)' : 'rgba(255,255,255,.22)'; g.lineWidth = major ? R * 0.016 : R * 0.008;
      g.beginPath(); g.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1); g.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2); g.stroke();
      if (major) { g.fillStyle = r >= red ? '#ff2d46' : 'rgba(255,255,255,.7)'; g.fillText(String(r / 1000), cx + Math.cos(a) * R * 0.7, cy + Math.sin(a) * R * 0.7); }
    }
    // needle
    const a = ang(Math.min(this.rpm, max));
    g.strokeStyle = '#fff'; g.lineWidth = R * 0.022; g.beginPath(); g.moveTo(cx - Math.cos(a) * R * 0.08, cy - Math.sin(a) * R * 0.08); g.lineTo(cx + Math.cos(a) * R * 0.8, cy + Math.sin(a) * R * 0.8); g.stroke();
    g.fillStyle = '#15181d'; g.beginPath(); g.arc(cx, cy, R * 0.09, 0, Math.PI * 2); g.fill(); g.strokeStyle = acc; g.lineWidth = R * 0.015; g.stroke();
    g.fillStyle = '#fff'; g.font = `700 ${R * 0.24}px Inter, system-ui, sans-serif`;
    g.fillText(gearTxt || (this.on ? (E.electric ? 'D' : 'N') : '–'), cx, cy + R * 0.42);
    g.fillStyle = 'rgba(255,255,255,.5)'; g.font = `500 ${R * 0.075}px Inter, system-ui, sans-serif`;
    g.fillText(speed != null ? OS.settings.speed(speed) : 'x1000 rpm', cx, cy + R * 0.64);
    if (this.rpm > red * 0.97 && this.on) { g.fillStyle = '#ff2d46'; g.font = `800 ${R * 0.08}px Inter, system-ui, sans-serif`; g.fillText('SHIFT', cx, cy - R * 0.35); }
  }
  _drawScope() {
    const c = this.scope, g = c.getContext('2d'), W = c.width, H = c.height; if (!W) return;
    g.clearRect(0, 0, W, H);
    const an = (this.synth || this.coast?.synth)?.analyser;
    const acc = getComputedStyle(this.root).getPropertyValue('--accent').trim() || '#ff7a1a';
    const bins = 96, bw = W / bins;
    if (!an) {
      g.fillStyle = 'rgba(255,255,255,.06)';
      for (let i = 0; i < bins; i++) g.fillRect(i * bw + 1, H - 4, bw - 2, 3);
      return;
    }
    const f = this._fbuf ||= new Uint8Array(an.frequencyBinCount); an.getByteFrequencyData(f);
    for (let i = 0; i < bins; i++) {
      const idx = Math.floor(Math.pow(i / bins, 1.8) * f.length * 0.5), v = f[idx] / 255, bh = Math.max(3, v * H * 0.95);
      g.fillStyle = i / bins > 0.75 ? '#ff2d46' : acc; g.globalAlpha = 0.35 + v * 0.65;
      g.fillRect(i * bw + 1, H - bh, bw - 2, bh);
    }
    g.globalAlpha = 1;
    const tb = this._tbuf ||= new Uint8Array(an.fftSize); an.getByteTimeDomainData(tb);
    g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = 2; g.beginPath();
    for (let i = 0; i < tb.length; i += 4) { const x = i / tb.length * W, y = H * 0.4 + (tb[i] - 128) / 128 * H * 0.35; if (i) g.lineTo(x, y); else g.moveTo(x, y); }
    g.stroke();
  }

  // ---- UI ----
  _renderList() {
    clear(this.list).append(h('div', { class: 'au-k' }, 'Engine character'), ...Object.values(ENGINES).map((E) => h('button', { class: `au-eng ${this.st.profile === E.id ? 'on' : ''}`, style: { '--ec': E.color }, onClick: () => this.setProfile(E.id) },
      h('div', { class: 'au-eng-ic' }, icon(E.electric ? 'bolt' : 'engine', 28)),
      h('div', { class: 'au-eng-t' }, h('b', null, E.name), h('span', null, E.electric ? 'Electric · 16,000 rpm motors' : `${E.cyl} cyl · redline ${E.redline.toLocaleString()} rpm`), this.st.profile === E.id ? h('p', null, E.desc) : null),
      this.st.profile === E.id ? h('i', { class: 'au-eng-on' }, icon('check', 18)) : null)));
  }
  setProfile(id) {
    if (id === this.st.profile) return;
    this.st.profile = id; this._save(); this.peak = 0;
    OS.services.vehicle.patchConfig({ engine: { profile: id } });
    OS.bus.emit('audio:profile', id);
    if (this.synth) { this.synth.setProfile(id); this.rpm = ENGINES[id].idle * 1.5; this.flare = 0.3; }
    this._renderList(); this._renderTune();
    OS.ui.toast(`${ENGINES[id].name} selected`);
  }
  _opt(k, v) { this.st[k] = v; this._save(); this.synth?.setOption(k, v); }
  _renderTune() {
    const E = this.E, ev = !!E.electric;
    clear(this.tune).append(
      h('div', { class: 'card au-card' }, h('div', { class: 'card-title' }, 'Exhaust'),
        ev ? h('div', { class: 'cf-note' }, 'Electric drivetrains have no exhaust. Tune the motor sound below.') :
          h('div', { class: 'au-exh' }, ...[['stock', 'Stock', 'Quiet, muffled'], ['sport', 'Sport', 'Valved, louder'], ['straight', 'Straight pipe', 'Raw and loud']].map(([v, l, s]) => h('button', { class: `au-exh-b ${this.st.exhaust === v ? 'on' : ''}`, onClick: () => { this._opt('exhaust', v); this._renderTune(); } }, h('div', { class: 'au-exh-ic', html: this._pipeSvg(v) }), h('b', null, l), h('span', null, s)))),
        ev ? null : slider({ label: 'Crackle & pops', min: 0, max: 100, value: Math.round(this.st.pops * 100), fmt: (v) => (v ? v + '%' : 'Off'), onInput: (v) => this._opt('pops', v / 100), hint: 'Overrun burble when you lift off at high rpm' })),
      h('div', { class: 'card au-card' }, h('div', { class: 'card-title' }, ev ? 'Motor' : 'Induction'),
        ev ? null : slider({ label: E.turbo ? 'Turbo whistle & blow-off' : 'Supercharger whine', min: 0, max: 100, value: Math.round(this.st.turbo * 100), fmt: (v) => v + '%', onInput: (v) => this._opt('turbo', v / 100) }),
        slider({ label: ev ? 'Inverter & gear whine' : 'Intake roar', min: 0, max: 100, value: Math.round(this.st.intake * 100), fmt: (v) => v + '%', onInput: (v) => this._opt('intake', v / 100) })),
      h('div', { class: 'card au-card' }, h('div', { class: 'card-title' }, 'Listener'),
        segmented([{ value: 'cabin', label: 'In cabin', icon: 'person' }, { value: 'exterior', label: 'Exterior', icon: 'ear' }], this.st.stage, (v) => { this._opt('stage', v); }, 'full'),
        h('div', { class: 'cf-note' }, 'Exterior + Drive cycle gives a pass-by: the car sweeps from left to right.')),
      h('div', { class: 'card au-card' }, h('div', { class: 'card-title' }, 'Active sound'),
        h('div', { class: 'cf-line' }, h('div', null, h('div', { class: 'cf-line-t' }, 'Engine sound enhancement'), h('div', { class: 'cf-line-s' }, 'Pipe synthesized engine sound into the cabin while driving')), toggle(OS.storage.get('audio.ase', true), (v) => { OS.storage.set('audio.ase', v); OS.ui.toast(v ? 'Engine sound enhancement on' : 'Off'); })),
        h('div', { class: 'cf-line' }, h('div', null, h('div', { class: 'cf-line-t' }, 'Engine volume'), h('div', { class: 'cf-line-s' }, 'Also in the system mixer')), h('div', { class: 'au-vol' }, slider({ min: 0, max: 100, value: Math.round(OS.audio.mix.engine * 100), onInput: (v) => OS.audio.setMix('engine', v / 100), fmt: (v) => v + '%' })))));
  }
  _pipeSvg(v) {
    const n = v === 'stock' ? 1 : v === 'sport' ? 2 : 4;
    return `<svg viewBox="0 0 80 40">${Array.from({ length: n }, (_, i) => { const x = 40 + (i - (n - 1) / 2) * 17; return `<ellipse cx="${x}" cy="20" rx="${v === 'stock' ? 14 : 7}" ry="${v === 'stock' ? 7 : 9}" fill="none" stroke="currentColor" stroke-width="3"/><ellipse cx="${x}" cy="20" rx="${v === 'stock' ? 8 : 3.5}" ry="${v === 'stock' ? 3 : 5}" fill="currentColor" opacity=".4"/>`; }).join('')}</svg>`;
  }
  _mixer() {
    const rows = [['engine', 'Engine', 'engine'], ['exhaust', 'Exhaust', 'fire'], ['intake', 'Intake', 'wave'], ['turbo', 'Turbo', 'bolt'], ['tires', 'Tyres', 'tire'], ['wind', 'Wind', 'leaf']];
    const body = h('div', { class: 'au-mixer' }, ...rows.map(([k, l, ic]) => {
      const s = slider({ min: 0, max: 100, value: Math.round(OS.audio.mix[k] * 100), onInput: (v) => OS.audio.setMix(k, v / 100), fmt: (v) => v + '' });
      s.input.setAttribute('orient', 'vertical');
      return h('div', { class: 'au-mix-ch' }, icon(ic, 26), h('b', null, l), s);
    }), h('div', { class: 'au-mix-ch master' }, icon('volume', 26), h('b', null, 'Master'), slider({ min: 0, max: 100, value: Math.round(OS.audio.master * 100), onInput: (v) => OS.audio.setMaster(v / 100), fmt: (v) => v + '' })));
    OS.ui.sheet('Vehicle sound mixer', body);
  }
}
