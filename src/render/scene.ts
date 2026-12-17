import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { clamp, lerp, smoothstep } from '../core/rng';

const SKY_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const SKY_FRAG = /* glsl */ `
varying vec3 vDir;
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uGround;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform float uNight;
void main() {
  vec3 dir = normalize(vDir);
  float h = dir.y;
  vec3 col = mix(uHorizon, uZenith, pow(clamp(h, 0.0, 1.0), 0.55));
  col = mix(col, uGround, smoothstep(0.0, -0.18, h));
  float sun = pow(max(dot(dir, normalize(uSunDir)), 0.0), 260.0);
  float glow = pow(max(dot(dir, normalize(uSunDir)), 0.0), 8.0);
  col += uSunColor * (sun * 2.2 + glow * 0.18);
  // stars
  float star = step(0.9992, fract(sin(dot(dir, vec3(12.9898, 78.233, 45.164))) * 43758.5453));
  col += vec3(star) * uNight * 0.6 * smoothstep(0.0, 0.3, h);
  gl_FragColor = vec4(col, 1.0);
}
`;

export class SceneView {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly controls: OrbitControls;
  readonly sun: THREE.DirectionalLight;
  readonly hemi: THREE.HemisphereLight;
  readonly sky: THREE.Mesh;
  night = 0;
  private envDay: THREE.Texture;
  private envNight: THREE.Texture;
  private skyUniforms: Record<string, THREE.IUniform>;
  private clock = new THREE.Clock();
  private sunDir = new THREE.Vector3(0.5, 0.8, 0.3);
  private target = new THREE.Vector3(0, 22, 0);
  private lastShadow = 0;
  private clean = {
    sunI: 0,
    sunC: new THREE.Color(),
    hemiI: 0,
    hemiC: new THREE.Color(),
    hemiG: new THREE.Color(),
    fogC: new THREE.Color(),
    fogNear: 0,
    fogFar: 0,
    exp: 1,
    zen: new THREE.Color(),
    hor: new THREE.Color(),
  };

  constructor(container: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.8));
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.02;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.localClippingEnabled = true;
    container.appendChild(this.renderer.domElement);

    this.camera = new THREE.PerspectiveCamera(48, container.clientWidth / container.clientHeight, 1, 3200);
    this.camera.position.set(190, 130, 240);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.target.copy(this.target);
    this.controls.minDistance = 12;
    this.controls.maxDistance = 900;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.03;
    this.controls.autoRotateSpeed = 0.35;
    this.controls.zoomSpeed = 0.8;

    this.scene.fog = new THREE.Fog(0xb9c6d2, 420, 1500);

    // sky dome
    this.skyUniforms = {
      uZenith: { value: new THREE.Color(0x3f7fc4) },
      uHorizon: { value: new THREE.Color(0xc9d6e2) },
      uGround: { value: new THREE.Color(0x8b8b86) },
      uSunDir: { value: this.sunDir },
      uSunColor: { value: new THREE.Color(0xfff2d8) },
      uNight: { value: 0 },
    };
    this.sky = new THREE.Mesh(
      new THREE.SphereGeometry(2400, 32, 20),
      new THREE.ShaderMaterial({
        vertexShader: SKY_VERT,
        fragmentShader: SKY_FRAG,
        uniforms: this.skyUniforms,
        side: THREE.BackSide,
        depthWrite: false,
      }),
    );
    this.sky.frustumCulled = false;
    this.scene.add(this.sky);

    this.hemi = new THREE.HemisphereLight(0xcfe0f0, 0x6a6a63, 0.9);
    this.scene.add(this.hemi);

    this.sun = new THREE.DirectionalLight(0xfff0d6, 2.6);
    this.sun.position.set(120, 220, 90);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const cam = this.sun.shadow.camera;
    cam.left = -260;
    cam.right = 260;
    cam.top = 260;
    cam.bottom = -260;
    cam.near = 10;
    cam.far = 900;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.55;
    this.scene.add(this.sun);
    this.scene.add(this.sun.target);

    const fill = new THREE.DirectionalLight(0xbfd4e8, 0.35);
    fill.position.set(-140, 90, -120);
    this.scene.add(fill);

    // reflections
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envDay = pmrem.fromEquirectangular(makeEnvTexture('day')).texture;
    this.envNight = pmrem.fromEquirectangular(makeEnvTexture('night')).texture;
    this.scene.environment = this.envDay;
    this.scene.environmentIntensity = 0.85;
    pmrem.dispose();

    this.setTime(15.2);
    window.addEventListener('resize', () => this.resize(container));
  }

  resize(container: HTMLElement) {
    const w = container.clientWidth;
    const h = container.clientHeight;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  /** hours 0..24 */
  setTime(hours: number) {
    const t = ((hours % 24) + 24) % 24;
    const angle = ((t - 6) / 24) * Math.PI * 2;
    const elev = Math.sin(angle);
    const azim = Math.cos(angle);
    this.sunDir.set(azim * 0.75, elev, azim * 0.35 + 0.35).normalize();

    const day = smoothstep(-0.02, 0.28, elev);
    const golden = smoothstep(0.5, 0.02, elev) * smoothstep(-0.05, 0.1, elev);
    this.night = clamp(1 - smoothstep(-0.12, 0.16, elev), 0, 1);

    const zenith = new THREE.Color(0x2e6cb4).lerp(new THREE.Color(0x0a1020), this.night);
    zenith.lerp(new THREE.Color(0x3a4f7a), golden * 0.55);
    const horizon = new THREE.Color(0xd6e0e8)
      .lerp(new THREE.Color(0x1c2434), this.night)
      .lerp(new THREE.Color(0xe8a469), golden * 0.7);
    const sunColor = new THREE.Color(0xfff3dd).lerp(new THREE.Color(0xffb168), golden * 0.9);

    (this.skyUniforms.uZenith.value as THREE.Color).copy(zenith);
    (this.skyUniforms.uHorizon.value as THREE.Color).copy(horizon);
    (this.skyUniforms.uGround.value as THREE.Color).copy(horizon.clone().multiplyScalar(0.55));
    (this.skyUniforms.uSunColor.value as THREE.Color).copy(sunColor);
    (this.skyUniforms.uNight.value as number) = this.night;

    this.sun.intensity = lerp(0.12, 2.9, day) * lerp(1, 0.75, golden);
    this.sun.color.copy(sunColor);
    this.sun.position.copy(this.sunDir).multiplyScalar(420).add(new THREE.Vector3(0, 0, 0));
    this.sun.target.position.set(0, 0, 0);
    this.sun.castShadow = day > 0.12;

    this.hemi.intensity = lerp(0.16, 0.62, day);
    this.hemi.color.copy(new THREE.Color(0x9fb6cc).lerp(new THREE.Color(0x2a3550), this.night));
    this.hemi.groundColor.copy(new THREE.Color(0x6b6a62).lerp(new THREE.Color(0x161a20), this.night));

    const fog = this.scene.fog as THREE.Fog;
    fog.color.copy(horizon).multiplyScalar(lerp(0.9, 0.55, this.night));
    fog.near = lerp(300, 120, this.night);
    fog.far = lerp(1600, 900, this.night);
    this.renderer.toneMappingExposure = lerp(1.0, 0.78, this.night);
    this.scene.environment = this.night > 0.5 ? this.envNight : this.envDay;
    this.scene.environmentIntensity = lerp(0.85, 0.35, this.night);

    // remember the clean-sky values so the ruin grade can be blended on top
    const c = this.clean;
    c.sunI = this.sun.intensity;
    c.sunC.copy(this.sun.color);
    c.hemiI = this.hemi.intensity;
    c.hemiC.copy(this.hemi.color);
    c.hemiG.copy(this.hemi.groundColor);
    c.fogC.copy(fog.color);
    c.fogNear = fog.near;
    c.fogFar = fog.far;
    c.exp = this.renderer.toneMappingExposure;
    c.zen.copy(zenith);
    c.hor.copy(horizon);
  }

  setRuinedMood(amount: number) {
    const a = clamp(amount, 0, 1);
    const c = this.clean;
    const fog = this.scene.fog as THREE.Fog;
    // dust-choked sky: ochre horizon, brown-grey zenith, everything bleached
    const zen = c.zen.clone().lerp(new THREE.Color(0x14100e).lerp(new THREE.Color(0x6d5b47), 1 - this.night), a * 0.85);
    const hor = c.hor.clone().lerp(new THREE.Color(0x2b211a).lerp(new THREE.Color(0xa98a68), 1 - this.night), a * 0.9);
    (this.skyUniforms.uZenith.value as THREE.Color).copy(zen);
    (this.skyUniforms.uHorizon.value as THREE.Color).copy(hor);
    (this.skyUniforms.uGround.value as THREE.Color).copy(hor.clone().multiplyScalar(0.62));
    (this.skyUniforms.uSunColor.value as THREE.Color).copy(new THREE.Color(0xffb489));
    (this.skyUniforms.uNight.value as number) = lerp(this.night, Math.max(this.night, 0.55), a);

    this.sun.intensity = c.sunI * lerp(1, 0.55, a);
    this.sun.color.copy(c.sunC).lerp(new THREE.Color(0xffb083), a * 0.8);
    this.hemi.intensity = c.hemiI * lerp(1, 0.95, a);
    this.hemi.color.copy(c.hemiC).lerp(new THREE.Color(0xa08b6c), a * 0.85);
    this.hemi.groundColor.copy(c.hemiG).lerp(new THREE.Color(0x4a3f33), a * 0.85);

    this.scene.environmentIntensity = lerp(0.85, 0.45, a);
    fog.color.copy(c.fogC).lerp(new THREE.Color(0x9c8266).lerp(new THREE.Color(0x231b16), this.night), a * 0.9);
    fog.near = lerp(c.fogNear, 120, a);
    fog.far = lerp(c.fogFar, lerp(1200, 900, this.night), a);
    this.renderer.toneMappingExposure = lerp(c.exp, 1.02, a);
  }

  focusOn(target: THREE.Vector3, distance: number, height: number) {
    this.target.copy(target);
    this.controls.target.copy(target);
    const dir = this.camera.position.clone().sub(target).normalize();
    dir.y = Math.max(dir.y, 0.35);
    dir.normalize().multiplyScalar(distance);
    this.camera.position.copy(target).add(dir);
    this.camera.position.y = target.y + height;
    this.controls.update();
  }

  render() {
    const dt = Math.min(this.clock.getDelta(), 0.1);
    this.controls.update();
    // keep shadows centred on the view
    this.lastShadow += dt;
    this.renderer.render(this.scene, this.camera);
    return dt;
  }
}

function makeEnvTexture(kind: 'day' | 'night'): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  if (kind === 'day') {
    g.addColorStop(0, '#2f6cb2');
    g.addColorStop(0.42, '#9cc0dd');
    g.addColorStop(0.52, '#dce6ec');
    g.addColorStop(0.58, '#8d8f88');
    g.addColorStop(1, '#4d4f4c');
  } else {
    g.addColorStop(0, '#060a14');
    g.addColorStop(0.45, '#101a2b');
    g.addColorStop(0.55, '#2a2c34');
    g.addColorStop(1, '#101113');
  }
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 256);
  if (kind === 'day') {
    const sun = ctx.createRadialGradient(360, 96, 4, 360, 96, 90);
    sun.addColorStop(0, 'rgba(255,246,224,1)');
    sun.addColorStop(0.25, 'rgba(255,236,196,0.55)');
    sun.addColorStop(1, 'rgba(255,236,196,0)');
    ctx.fillStyle = sun;
    ctx.fillRect(250, 0, 220, 200);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
