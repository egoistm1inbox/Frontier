import * as THREE from 'three';

/* Time-of-day presets, t = 0 (high noon) → 0.5 (dusk) → 1 (night). */
const PRESETS = [
  {
    top: '#6f9dc4',
    mid: '#b9cfd6',
    horizon: '#e6e7dd',
    sun: '#fff2dc',
    sunPower: 2.9,
    sunElev: 1.0,
    hemiSky: '#cfe2ee',
    hemiGround: '#b3a894',
    hemiPower: 0.75,
    ambient: 0.16,
    lamps: 0.25,
    exposure: 1.0,
    fog: '#dfe4de',
    sunScale: 26,
    sunOpacity: 0.85,
  },
  {
    top: '#2b3f63',
    mid: '#8f6b79',
    horizon: '#f0a06a',
    sun: '#ffab63',
    sunPower: 1.5,
    sunElev: 0.16,
    hemiSky: '#c58a6a',
    hemiGround: '#4c4038',
    hemiPower: 0.42,
    ambient: 0.14,
    lamps: 2.6,
    exposure: 1.06,
    fog: '#b58a72',
    sunScale: 34,
    sunOpacity: 0.95,
  },
  {
    top: '#03060d',
    mid: '#0a1220',
    horizon: '#131e31',
    sun: '#8fb0dd',
    sunPower: 0.22,
    sunElev: 0.5,
    hemiSky: '#1a2740',
    hemiGround: '#0a0d12',
    hemiPower: 0.3,
    ambient: 0.06,
    lamps: 3.4,
    exposure: 1.15,
    fog: '#0c1421',
    sunScale: 16,
    sunOpacity: 0.7,
  },
];

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function lerpColor(out, a, b, t) {
  out.set(a).lerp(new THREE.Color(b), t);
  return out;
}

function samplePreset(t) {
  const x = Math.min(0.9999, Math.max(0, t)) * 2;
  const i = Math.floor(x);
  const f = x - i;
  const a = PRESETS[i];
  const b = PRESETS[Math.min(PRESETS.length - 1, i + 1)];
  const out = {};
  for (const key of Object.keys(a)) {
    const va = a[key];
    const vb = b[key];
    out[key] = typeof va === 'number' ? lerp(va, vb, f) : va;
  }
  return out;
}

function skyCanvas() {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 32;
  canvas.height = 256;
  return canvas;
}

export class Atmosphere {
  constructor(scene, spec, renderer) {
    this.scene = scene;
    this.spec = spec;
    this.renderer = renderer;
    this.t = 0;
    this.interiorLights = [];

    this.canvas = skyCanvas();
    this.ctx = this.canvas?.getContext('2d') ?? null;
    this.skyTexture = null;

    this.sunDir = new THREE.Vector3();
    this.sunAngle = spec.sunAzimuth;
    this.sunElevation = 1.0;

    this.sky = new THREE.Mesh(
      new THREE.SphereGeometry(420, 32, 20),
      new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false }),
    );
    this.sky.name = 'sky';
    this.sky.renderOrder = -10;
    scene.add(this.sky);

    // Sun / moon disc.
    const discCanvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;
    if (discCanvas) {
      discCanvas.width = 128;
      discCanvas.height = 128;
      const ctx = discCanvas.getContext('2d');
      const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(0.22, 'rgba(255,255,255,0.95)');
      g.addColorStop(0.45, 'rgba(255,255,255,0.35)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 128, 128);
      const tex = new THREE.CanvasTexture(discCanvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      this.sunSprite = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false }),
      );
      this.sunSprite.scale.setScalar(30);
      scene.add(this.sunSprite);
    }

    this.sun = new THREE.DirectionalLight(0xffffff, 2.6);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.035;
    const cam = this.sun.shadow.camera;
    // Cover the building and the near plaza; three does not refresh the
    // projection for us when these bounds change.
    const s = Math.max(36, spec.maxDim * 1.75);
    cam.left = -s;
    cam.right = s;
    cam.top = s;
    cam.bottom = -s;
    cam.near = 1;
    cam.far = 260;
    cam.updateProjectionMatrix();
    scene.add(this.sun);
    scene.add(this.sun.target);

    this.hemi = new THREE.HemisphereLight(0xcfe2ee, 0xb3a894, 0.7);
    scene.add(this.hemi);

    this.ambient = new THREE.AmbientLight(0xffffff, 0.1);
    scene.add(this.ambient);

    scene.fog = new THREE.Fog(0xdfe4de, spec.maxDim * 2.4, 260);

    this.apply(0);
  }

  setInteriorLights(lights) {
    this.interiorLights = lights;
  }

  apply(t) {
    this.t = Math.min(1, Math.max(0, t));
    const p = samplePreset(this.t);
    this.lamps = p.lamps;

    if (this.canvas && this.ctx) {
      const ctx = this.ctx;
      const grad = ctx.createLinearGradient(0, 0, 0, 256);
      grad.addColorStop(0, p.top);
      grad.addColorStop(0.42, p.mid);
      grad.addColorStop(0.62, p.horizon);
      grad.addColorStop(1, p.horizon);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 32, 256);
      if (!this.skyTexture) {
        this.skyTexture = new THREE.CanvasTexture(this.canvas);
        this.skyTexture.colorSpace = THREE.SRGBColorSpace;
        this.sky.material.map = this.skyTexture;
        this.sky.material.needsUpdate = true;
      } else {
        this.skyTexture.needsUpdate = true;
      }
      this.skyTexture.wrapS = THREE.ClampToEdgeWrapping;
    } else {
      this.sky.material.color.set(p.horizon);
    }

    this.sunElevation = p.sunElev;
    const elev = p.sunElev;
    this.sunDir.set(
      Math.cos(elev) * Math.sin(this.sunAngle),
      Math.sin(elev),
      Math.cos(elev) * Math.cos(this.sunAngle),
    ).normalize();

    const dist = Math.max(60, this.spec.maxDim * 2);
    this.sun.position.copy(this.sunDir).multiplyScalar(dist);
    this.sun.target.position.set(0, this.spec.totalHeight * 0.4, 0);
    this.sun.color.set(p.sun);
    this.sun.intensity = p.sunPower;

    if (this.sunSprite) {
      this.sunSprite.position.copy(this.sunDir).multiplyScalar(300);
      this.sunSprite.material.color.set(p.sun);
      this.sunSprite.material.opacity = p.sunOpacity;
      this.sunSprite.scale.setScalar(p.sunScale);
    }

    this.hemi.color.set(p.hemiSky);
    this.hemi.groundColor.set(p.hemiGround);
    this.hemi.intensity = p.hemiPower;
    this.ambient.intensity = p.ambient;

    if (this.scene.fog) this.scene.fog.color.set(p.fog);
    if (this.renderer) this.renderer.toneMappingExposure = p.exposure;

    for (const light of this.interiorLights) {
      light.intensity = (light.userData.base ?? light.intensity) * p.lamps;
    }
  }

  dispose() {
    this.scene.remove(this.sky, this.sun, this.hemi, this.ambient, this.sun.target);
    this.sky.geometry.dispose();
    this.sky.material.dispose();
    this.skyTexture?.dispose();
    if (this.sunSprite) {
      this.scene.remove(this.sunSprite);
      this.sunSprite.material.map?.dispose();
      this.sunSprite.material.dispose();
    }
    this.sun.dispose?.();
    if (this.scene.fog) this.scene.fog = null;
  }
}

export function addInteriorLights(scene, spots, mats, atmosphere) {
  const lights = [];
  for (const spot of spots) {
    const light = new THREE.PointLight(0xffe3b8, 8, spot.distance ?? 18, 2);
    light.position.set(spot.x, spot.y, spot.z);
    light.userData.base = spot.base ?? 8;
    scene.add(light);
    lights.push(light);
  }
  if (mats.emissive) {
    // Lamp fixtures glow with the same curve as the lights.
    for (const light of lights) {
      const prev = light.userData.update;
      light.userData.update = (v) => {
        prev?.(v);
      };
    }
  }
  atmosphere?.setInteriorLights(lights);
  return lights;
}
