// VehicleStage — "Vehicle" wallpaper for the home and lock screens: the owner's car (current paint
// and setup) rendered in 3D by CarView, filmed either by a slow turntable or by a director camera
// that cuts between cinematic shots (dolly, tracking, wheel close-up, crane…) through a short fade.
// Software fallback (no WebGPU): the camera is updated a few times a second to keep the CPU free.
// C++ port: VehicleStage = CarRenderer + CameraDirector (keyframed shots, eased per shot).
import { OS } from '../os/system.js';
import { h } from '../os/ui.js';
import { CarView } from './carView.js';

const smooth = (x) => x * x * (3 - 2 * x);
const clamp01 = (x) => Math.max(0, Math.min(1, x));
const T0 = { tx: 0, ty: 0.55, tz: 0, fov: 0.5 };
/** Each shot eases from `a` to `b` over `d` seconds. yaw 0 = looking at the nose. */
export const SHOTS = [
  { name: 'Hero · front three-quarter', d: 10, a: { yaw: 0.5, pitch: 0.1, dist: 10.4 }, b: { yaw: 0.86, pitch: 0.14, dist: 9.4 } },
  { name: 'Profile · tracking', d: 9, a: { yaw: 1.52, pitch: 0.04, dist: 9.2, tz: 1.1 }, b: { yaw: 1.62, pitch: 0.06, dist: 9.2, tz: -1.1 } },
  { name: 'Rear · low dolly', d: 9, a: { yaw: 2.7, pitch: 0.06, dist: 9.6, ty: 0.5 }, b: { yaw: 3.3, pitch: 0.12, dist: 8.6, ty: 0.5 } },
  { name: 'Wheel · close-up', d: 7, a: { yaw: 0.95, pitch: 0.08, dist: 6.4, tx: 0.7, ty: 0.42, tz: 1.2, fov: 0.46 }, b: { yaw: 1.3, pitch: 0.1, dist: 5.8, tx: 0.7, ty: 0.42, tz: 1.2, fov: 0.46 } },
  { name: 'Crane · overhead', d: 10, a: { yaw: 3.9, pitch: 0.75, dist: 11.4 }, b: { yaw: 4.8, pitch: 1.05, dist: 10.6 } },
  { name: 'Nose · ground level', d: 8, a: { yaw: -0.18, pitch: 0.03, dist: 8.4, ty: 0.42 }, b: { yaw: 0.18, pitch: 0.07, dist: 7.6, ty: 0.45 } },
  { name: 'Wide · slow orbit', d: 11, a: { yaw: -1.3, pitch: 0.2, dist: 12.2 }, b: { yaw: -0.5, pitch: 0.13, dist: 11.2 } },
];
const TURNTABLE = { pitch: 0.16, dist: 10.6 };

export class VehicleStage {
  /** host: element to mount into; opts.lift shifts the car down the frame (room for a clock above). */
  constructor(host, opts = {}) {
    this.opts = { lift: 0, ...opts };
    this.canvas = h('canvas', { class: 'vs-cv' });
    this.fade = h('div', { class: 'vs-fade' });
    this.el = h('div', { class: `vstage ${opts.cls || ''}` }, this.canvas, h('div', { class: 'vs-vignette' }), this.fade);
    host.prepend(this.el);
    this.shot = 0; this.t = 0; this.acc = 0; this.running = false;
    const V = OS.services.vehicle;
    this.view = new CarView(this.canvas, { mode: 'solid', interactive: false, autoRotate: false, ground: true, view: 'three', maxDpr: 1.25, fov: 0.5 });
    this.view.setCar(V.geo(), V.paint);
    this._theme();
    this.offs = [
      OS.bus.on('vehicle:paint', (p) => this.view.setCar(V.geo(), p)),
      OS.bus.on('vehicle:config', () => this.view.setCar(V.geo(), V.paint)),
      OS.bus.on('settings', (k) => { if (!k || 'theme' in k || 'vehicleCam' in k) { this._theme(); this._jump(this.shot); } }),
    ];
    this.ro = new ResizeObserver(() => { this.view.dirty = true; }); this.ro.observe(this.canvas);
    this.view.ready.then(() => { this.soft = this.view.backendName !== 'webgpu'; this._jump(0); });
  }
  get cinematic() { return OS.settings.get('vehicleCam') !== 'turntable'; }
  get label() { return this.cinematic ? SHOTS[this.shot].name : 'Turntable'; }
  _theme() {
    const day = !this.opts.dark && OS.settings.get('theme') === 'day';
    this.view.setTheme({ bg: day ? '#dfe2e7' : OS.settings.get('theme') === 'graphite' ? '#000000' : '#0c0d0f' });
    this.el.classList.toggle('day', day);
  }
  start() {
    if (this.running) return;
    this.running = true; this.view.start();
    let last = performance.now();
    const tick = (now) => {
      if (!this.running) return;
      const dt = Math.min(0.1, (now - last) / 1000); last = now;
      this._direct(dt);
      this._raf = requestAnimationFrame(tick);
    };
    this._raf = requestAnimationFrame(tick);
  }
  stop() { this.running = false; cancelAnimationFrame(this._raf); this.view.stop(); }
  destroy() { this.stop(); this.offs.forEach((f) => f()); this.ro.disconnect(); this.view.destroy(); this.el.remove(); }
  /** Cut to the next shot (fade through black). */
  next() { if (!this.cinematic) return; this.fade.classList.add('on'); setTimeout(() => { this._jump((this.shot + 1) % SHOTS.length); this.fade.classList.remove('on'); }, 380); }
  _jump(i) {
    this.shot = i; this.t = 0; this._fading = false;
    if (!this.cinematic) {
      const v = this.view; v.target = [0, T0.ty + this.opts.lift, 0]; v.opts.fov = T0.fov;
      Object.assign(v.camT, TURNTABLE); Object.assign(v.cam, { ...TURNTABLE, yaw: v.camT.yaw });
      v.dirty = true;
    } else this._pose(0);
    this.el.dataset.shot = this.label;
  }
  _pose(p) {
    const S = SHOTS[this.shot], a = { ...T0, ...S.a }, b = { ...T0, ...S.b }, e = smooth(clamp01(p));
    const k = (n) => a[n] + (b[n] - a[n]) * e;
    const v = this.view;
    for (const n of ['yaw', 'pitch', 'dist']) v.cam[n] = v.camT[n] = k(n);
    v.target = [k('tx'), k('ty') + this.opts.lift, k('tz')]; v.opts.fov = k('fov');
    v.dirty = true;
  }
  _direct(dt) {
    // software renderer: move the camera ~6× a second instead of every frame
    if (this.soft) { this.acc += dt; if (this.acc < 0.16) return; dt = this.acc; this.acc = 0; }
    if (!this.cinematic) { this.view.camT.yaw += dt * 0.12; this.view.cam.yaw = this.view.camT.yaw; this.view.dirty = true; return; }
    const S = SHOTS[this.shot];
    this.t += dt;
    this._pose(this.t / S.d);
    if (!this._fading && this.t > S.d - 0.4) { this._fading = true; this.fade.classList.add('on'); }
    if (this.t >= S.d) { this._jump((this.shot + 1) % SHOTS.length); setTimeout(() => this.fade.classList.remove('on'), 60); }
  }
}
