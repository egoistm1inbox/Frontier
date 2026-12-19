import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Library } from '../library/library.js';
import { faceFrame } from '../library/exterior.js';
import { createSky, sampleSky, bakeEnvironment } from './sky.js';

const UP = new THREE.Vector3(0, 1, 0);
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

export class Viewer {
  constructor(canvas) {
    this.canvas = canvas;
    this.sample = sampleSky(0.62);
    this.time = 0.62;
    this.cutaway = false;
    this.roofVisible = true;
    this.siteVisible = true;
    this.library = null;
    this.tween = null;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    this.renderer.setSize(canvas.clientWidth, canvas.clientHeight || window.innerHeight, false);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(0xcdd7da, 120, 640);

    this.camera = new THREE.PerspectiveCamera(42, 1, 0.25, 2600);
    this.camera.position.set(70, 40, 90);

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.075;
    this.controls.rotateSpeed = 0.62;
    this.controls.zoomSpeed = 0.85;
    this.controls.panSpeed = 0.65;
    this.controls.maxPolarAngle = Math.PI * 0.497;
    this.controls.minDistance = 3.5;
    this.controls.maxDistance = 420;
    this.controls.autoRotateSpeed = 0.35;
    this.controls.target.set(0, 8, 0);
    // grabbing the model cancels any camera fly-through
    this.controls.addEventListener('start', () => {
      this.tween = null;
    });

    // ---- sky + lights ------------------------------------------------------
    this.sky = createSky();
    this.scene.add(this.sky.mesh);

    this.hemi = new THREE.HemisphereLight(0xbcd3e6, 0x6b6558, 0.75);
    this.scene.add(this.hemi);

    this.ambient = new THREE.AmbientLight(0xffffff, 0.3);
    this.scene.add(this.ambient);

    this.sun = new THREE.DirectionalLight(0xffffff, 3);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.035;
    this.sun.shadow.camera.near = 1;
    this.sun.shadow.camera.far = 460;
    this.sun.target.position.set(0, 6, 0);
    this.scene.add(this.sun, this.sun.target);

    this.envTarget = null;
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(canvas.parentElement || document.body);
    window.addEventListener('resize', () => this.resize());
    this.resize();

    this.clock = new THREE.Clock();
    this.perf = { acc: 0, frames: 0, settled: false };
    this.fps = 0;
    this.frames = 0;
    this.fpsClock = 0;
    this.onStats = null;

    this.applyTime();
    this.renderer.setAnimationLoop(() => this.frame());
  }

  // -------------------------------------------------------------------------
  resize() {
    const parent = this.canvas.parentElement || document.body;
    const w = Math.max(1, parent.clientWidth || window.innerWidth);
    const h = Math.max(1, parent.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  // -------------------------------------------------------------------------
  load(seed) {
    // build first so a failure leaves the current library on screen
    const next = new Library(seed);
    const old = this.library;
    if (old) {
      this.scene.remove(old.group);
      old.dispose();
    }
    this.library = next;
    this.scene.add(next.group);
    this.library.site.visible = this.siteVisible;
    this.applyCutaway();

    const spec = this.library.spec;
    const size = Math.max(spec.W, spec.D, spec.height * 1.05);
    const target = new THREE.Vector3(0, spec.baseY + spec.height * 0.42, 0);

    this.controls.minDistance = Math.max(3, size * 0.12);
    this.controls.maxDistance = size * 6.5;
    this.controls.target.copy(target);
    this.scene.fog.near = size * 1.1;
    this.scene.fog.far = size * 7.5;
    this.applySun();

    this.setView('exterior', { instant: true });
    this.applyTime({ bake: true });
    return this.library;
  }

  // -------------------------------------------------------------------------
  applySun() {
    const spec = this.library ? this.library.spec : { sunAzimuth: 0.7, W: 40, D: 30, height: 14, baseY: 0.9 };
    const sample = this.sample;
    const elev = Math.max(0.02, sample.elevation) * Math.PI * 0.48;
    const az = spec.sunAzimuth ?? 0.7;
    const dir = new THREE.Vector3(
      Math.cos(elev) * Math.sin(az),
      Math.sin(elev),
      Math.cos(elev) * Math.cos(az),
    ).normalize();

    const center = new THREE.Vector3(0, spec.baseY + spec.height * 0.35, 0);
    this.sun.position.copy(center).addScaledVector(dir, 190);
    this.sun.target.position.copy(center);
    this.sun.color.copy(sample.sun);
    this.sun.intensity = sample.sunI;
    this.hemi.color.copy(sample.hemiSky);
    this.hemi.groundColor.copy(sample.hemiGround);
    this.hemi.intensity = sample.hemiI;
    this.ambient.intensity = sample.ambient;

    const span = Math.max(spec.W || 40, spec.D || 30) * 0.9 + 12;
    const cam = this.sun.shadow.camera;
    cam.left = -span;
    cam.right = span;
    cam.top = span;
    cam.bottom = -span;
    cam.updateProjectionMatrix();

    if (this.sky) this.sky.set(sample, dir);
  }

  setTime(t, opts = {}) {
    this.time = t;
    this.sample = sampleSky(t, this.sample);
    this.applyTime(opts);
  }

  applyTime(opts = {}) {
    const sample = this.sample;
    this.applySun();
    this.renderer.toneMappingExposure = sample.exposure;
    if (this.scene.fog) this.scene.fog.color.copy(sample.fog);
    this.scene.environmentIntensity = sample.env;

    if (this.library) {
      const mats = this.library.materials;
      for (const key of mats._glow) {
        const m = mats[key];
        if (m) m.emissiveIntensity = sample.glow;
      }
      for (const light of this.library.pointLights) {
        light.intensity = (light.userData.baseIntensity || 8) * (0.45 + 0.55 * sample.glow);
      }
    }

    if (opts.bake) this.bakeEnv();
  }

  bakeEnv() {
    if (!this.renderer) return;
    if (this.envTarget) {
      this.envTarget.dispose();
      this.scene.environment = null;
    }
    try {
      this.envTarget = bakeEnvironment(this.renderer, this.sample);
      this.scene.environment = this.envTarget.texture;
      this.scene.environmentIntensity = this.sample.env;
    } catch (err) {
      console.warn('environment bake failed', err);
    }
  }

  // -------------------------------------------------------------------------
  applyCutaway() {
    if (!this.library) return;
    const { materials, roof } = this.library;
    roof.visible = this.roofVisible && !this.cutaway;
    for (const key of materials._shell) {
      const m = materials[key];
      if (!m) continue;
      const ud = m.userData;
      if (this.cutaway) {
        m.transparent = true;
        m.opacity = ud.glass ? 0.045 : 0.075;
        m.depthWrite = false;
      } else {
        m.transparent = ud.baseTransparent;
        m.opacity = ud.baseOpacity;
        m.depthWrite = ud.baseDepthWrite;
      }
      m.needsUpdate = true;
    }
  }

  setCutaway(on) {
    this.cutaway = !!on;
    this.applyCutaway();
  }

  setRoof(on) {
    this.roofVisible = !!on;
    this.applyCutaway();
  }

  setSite(on) {
    this.siteVisible = !!on;
    if (this.library) this.library.site.visible = this.siteVisible;
  }

  setAutoRotate(on) {
    this.controls.autoRotate = !!on;
  }

  // -------------------------------------------------------------------------
  getPreset(name) {
    const spec = this.library.spec;
    const { W, D, baseY, height, atrium, stair, levels, entrance } = spec;
    const target = new THREE.Vector3(0, baseY + height * 0.42, 0);

    if (name === 'exterior') {
      const f = faceFrame(spec, entrance.face);
      let az = Math.atan2(f.n.x, f.n.z);
      if (spec.hall.enabled) {
        const hf = faceFrame(spec, spec.hall.face);
        let d = Math.atan2(hf.n.x, hf.n.z) - az;
        while (d > Math.PI) d -= Math.PI * 2;
        while (d < -Math.PI) d += Math.PI * 2;
        az += d * 0.46;
      }
      az += spec.cameraSpin * 0.5;
      const el = 0.2;
      const size = Math.max(W, D, height * 1.3);
      const dist = size * 1.46 + 8;
      return {
        pos: new THREE.Vector3(
          Math.sin(az) * Math.cos(el) * dist,
          baseY + height * 0.5 + Math.sin(el) * dist,
          Math.cos(az) * Math.cos(el) * dist,
        ),
        target: new THREE.Vector3(0, baseY + height * 0.46, 0),
      };
    }

    if (name === 'entrance') {
      const f = faceFrame(spec, entrance.face);
      const cx = (entrance.start + entrance.bays / 2) * f.bayLen - f.len / 2;
      const p = f.center.clone().addScaledVector(f.u, cx).addScaledVector(f.n, 16);
      p.y = baseY + 3.2;
      return { pos: p, target: f.center.clone().addScaledVector(f.u, cx).setY(baseY + 3.4) };
    }

    if (name === 'atrium') {
      const upper = levels.length > 1 ? levels[1] : levels[0];
      const p = new THREE.Vector3(atrium.x0 + 1.6, baseY + upper.y0 + 1.7, atrium.z1 - 1.6);
      const t = new THREE.Vector3(atrium.x1 - 1.2, baseY + levels[0].height * 0.5, atrium.z0 + 0.9);
      return { pos: p, target: t, fov: 62 };
    }

    if (name === 'reading') {
      if (spec.hall.enabled) {
        const f = faceFrame(spec, spec.hall.face);
        const span = spec.hall.u1 - spec.hall.u0;
        const p = new THREE.Vector3()
          .copy(f.center)
          .addScaledVector(f.u, spec.hall.u0 + span * 0.18)
          .addScaledVector(f.n, -(spec.hall.bayLen + 2.0));
        p.y = baseY + 1.72;
        const t = new THREE.Vector3()
          .copy(f.center)
          .addScaledVector(f.u, spec.hall.u0 + span * 0.62)
          .addScaledVector(f.n, 0.5);
        t.y = baseY + 2.9;
        return { pos: p, target: t, fov: 62 };
      }
      // fallback: stand in the stacks
      const idx = Math.min(1, levels.length - 1);
      const lvlY = baseY + levels[idx].y0;
      const i = Math.min(2, spec.cols - 2);
      const j = Math.max(1, spec.rows - 2);
      const p = new THREE.Vector3(-W / 2 + (i + 0.5) * spec.bx, lvlY + 1.62, -D / 2 + (j + 0.5) * spec.bz);
      const t = new THREE.Vector3(W / 2 - 2.6, lvlY + 1.25, p.z - spec.bz * 1.4);
      return { pos: p, target: t, fov: 60 };
    }

    if (name === 'roof') {
      const p = new THREE.Vector3(W * 0.72, baseY + height + 10, D * 0.9 + 6);
      const t = new THREE.Vector3(0, baseY + height + 1.2, 0);
      return { pos: p, target: t };
    }

    // section / cutaway overview
    const p = new THREE.Vector3(W * 0.9, baseY + height * 1.35 + 12, D * 1.1 + 10);
    const t = new THREE.Vector3(0, baseY + height * 0.45, 0);
    return { pos: p, target: t };
  }

  setView(name, opts = {}) {
    if (!this.library) return;
    const preset = this.getPreset(name);
    const fov = preset.fov || 42;
    if (this.camera.fov !== fov) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
    if (opts.instant) {
      this.camera.position.copy(preset.pos);
      this.controls.target.copy(preset.target);
      this.controls.update();
      this.tween = null;
      return;
    }
    this.tween = {
      t: 0,
      dur: 1.2,
      p0: this.camera.position.clone(),
      p1: preset.pos,
      t0: this.controls.target.clone(),
      t1: preset.target,
    };
  }

  // -------------------------------------------------------------------------
  frame() {
    const dt = Math.min(0.05, this.clock.getDelta());

    if (this.tween) {
      this.tween.t += dt / this.tween.dur;
      const k = easeInOut(Math.min(1, this.tween.t));
      this.camera.position.lerpVectors(this.tween.p0, this.tween.p1, k);
      this.controls.target.lerpVectors(this.tween.t0, this.tween.t1, k);
      if (this.tween.t >= 1) this.tween = null;
    }

    this.controls.update();
    this.renderer.render(this.scene, this.camera);

    // one-shot load check: drop to 1x pixel ratio on slower machines
    if (!this.perf.settled) {
      this.perf.acc += dt;
      this.perf.frames++;
      if (this.perf.acc > 3) {
        const fps = this.perf.frames / this.perf.acc;
        if (fps < 34 && this.renderer.getPixelRatio() > 1.01) {
          this.renderer.setPixelRatio(1);
          this.resize();
        }
        this.perf.settled = true;
      }
    }

    this.frames++;
    this.fpsClock += dt;
    if (this.fpsClock > 0.5) {
      this.fps = Math.round(this.frames / this.fpsClock);
      this.frames = 0;
      this.fpsClock = 0;
      if (this.onStats) this.onStats(this.fps);
    }
  }

  dispose() {
    this.renderer.setAnimationLoop(null);
    this.resizeObserver.disconnect();
    if (this.library) {
      this.scene.remove(this.library.group);
      this.library.dispose();
    }
    if (this.envTarget) this.envTarget.dispose();
    this.renderer.dispose();
  }
}

export { UP };
