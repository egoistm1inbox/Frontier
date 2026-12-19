import * as THREE from 'three';

// Sky, daylight keyframes and image-based lighting. A single continuous
// "time of day" parameter drives sky, sun, fog, exposure and interior glow.

export const TIME_KEYS = [
  {
    t: 0.0, top: '#04070f', horizon: '#0d1524', sun: '#ff9a5c',
    sunI: 0.16, elevation: -0.04, hemiSky: '#26344c', hemiGround: '#080b10',
    hemiI: 0.14, ambient: 0.07, exposure: 1.05, fog: '#0b1220', env: 0.05, glow: 1.6,
  },
  {
    t: 0.15, top: '#2b3c60', horizon: '#c88b6b', sun: '#ffb27c',
    sunI: 1.15, elevation: 0.07, hemiSky: '#6d7fa2', hemiGround: '#2a2622',
    hemiI: 0.42, ambient: 0.16, exposure: 1.0, fog: '#8a7f7d', env: 0.25, glow: 1.45,
  },
  {
    t: 0.32, top: '#6c9ed0', horizon: '#e2e7e2', sun: '#fff2e0',
    sunI: 2.7, elevation: 0.42, hemiSky: '#bcd3e6', hemiGround: '#6b6558',
    hemiI: 0.75, ambient: 0.3, exposure: 0.95, fog: '#cdd7da', env: 0.55, glow: 1.1,
  },
  {
    t: 0.5, top: '#5f9bd8', horizon: '#cfe1ea', sun: '#ffffff',
    sunI: 3.2, elevation: 0.78, hemiSky: '#c9dcf0', hemiGround: '#7a7266',
    hemiI: 0.85, ambient: 0.34, exposure: 0.92, fog: '#c9dbe4', env: 0.6, glow: 1.0,
  },
  {
    t: 0.68, top: '#7fa6c8', horizon: '#f3c893', sun: '#ffd6a0',
    sunI: 2.6, elevation: 0.4, hemiSky: '#bcc7d2', hemiGround: '#6d5a45',
    hemiI: 0.7, ambient: 0.28, exposure: 1.0, fog: '#e0be9c', env: 0.45, glow: 1.15,
  },
  {
    t: 0.82, top: '#4a5f86', horizon: '#e28a58', sun: '#ff9f60',
    sunI: 1.1, elevation: 0.14, hemiSky: '#7d7f95', hemiGround: '#3d2f28',
    hemiI: 0.45, ambient: 0.18, exposure: 1.05, fog: '#9d7360', env: 0.28, glow: 1.4,
  },
  {
    t: 0.9, top: '#1a2236', horizon: '#5c3a42', sun: '#ff7a48',
    sunI: 0.24, elevation: 0.02, hemiSky: '#333c55', hemiGround: '#131013',
    hemiI: 0.2, ambient: 0.1, exposure: 1.08, fog: '#33252e', env: 0.1, glow: 1.55,
  },
  {
    t: 1.0, top: '#04070f', horizon: '#0d1524', sun: '#ff9a5c',
    sunI: 0.16, elevation: -0.04, hemiSky: '#26344c', hemiGround: '#080b10',
    hemiI: 0.14, ambient: 0.07, exposure: 1.05, fog: '#0b1220', env: 0.05, glow: 1.6,
  },
];

const _c1 = new THREE.Color();
const _c2 = new THREE.Color();

function lerpColor(a, b, t, target) {
  _c1.set(a);
  _c2.set(b);
  return target.copy(_c1).lerp(_c2, t);
}

/** Interpolate the daylight keyframes at t in [0,1]. */
export function sampleSky(t, result = {}) {
  const q = Math.min(0.9999, Math.max(0, t));
  let i = 0;
  while (i < TIME_KEYS.length - 2 && q > TIME_KEYS[i + 1].t) i++;
  const a = TIME_KEYS[i];
  const b = TIME_KEYS[i + 1];
  const f = (q - a.t) / (b.t - a.t);
  const s = f * f * (3 - 2 * f);

  result.top = lerpColor(a.top, b.top, s, result.top || new THREE.Color());
  result.horizon = lerpColor(a.horizon, b.horizon, s, result.horizon || new THREE.Color());
  result.sun = lerpColor(a.sun, b.sun, s, result.sun || new THREE.Color());
  result.hemiSky = lerpColor(a.hemiSky, b.hemiSky, s, result.hemiSky || new THREE.Color());
  result.hemiGround = lerpColor(a.hemiGround, b.hemiGround, s, result.hemiGround || new THREE.Color());
  result.fog = lerpColor(a.fog, b.fog, s, result.fog || new THREE.Color());
  result.sunI = a.sunI + (b.sunI - a.sunI) * s;
  result.elevation = a.elevation + (b.elevation - a.elevation) * s;
  result.hemiI = a.hemiI + (b.hemiI - a.hemiI) * s;
  result.ambient = a.ambient + (b.ambient - a.ambient) * s;
  result.exposure = a.exposure + (b.exposure - a.exposure) * s;
  result.env = a.env + (b.env - a.env) * s;
  result.glow = a.glow + (b.glow - a.glow) * s;
  result.night = THREE.MathUtils.clamp(1 - result.sunI / 1.6, 0, 1);
  return result;
}

const VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_Position.z = gl_Position.w; // keep the dome behind everything
}
`;

const FRAG = /* glsl */ `
varying vec3 vDir;
uniform vec3 uTop;
uniform vec3 uHorizon;
uniform vec3 uSunColor;
uniform vec3 uSunDir;
uniform float uNight;

float hash(vec3 p) {
  p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3));
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}

void main() {
  vec3 d = normalize(vDir);
  float h = clamp(d.y, 0.0, 1.0);
  vec3 col = mix(uHorizon, uTop, pow(h, 0.62));

  // horizon haze
  col = mix(col, uHorizon, pow(1.0 - h, 7.0) * 0.55);

  // sun disc + halo
  float sd = max(dot(d, normalize(uSunDir)), 0.0);
  col += uSunColor * pow(sd, 900.0) * 12.0;
  col += uSunColor * pow(sd, 18.0) * 0.28;
  col += uSunColor * pow(sd, 4.0) * 0.06;

  // stars
  vec3 cell = floor(d * 260.0);
  float r = hash(cell);
  float star = smoothstep(0.9975, 1.0, r) * smoothstep(0.02, 0.4, d.y);
  col += vec3(0.85, 0.9, 1.0) * star * uNight * 1.6;

  // vignette towards the ground
  col *= mix(0.75, 1.0, smoothstep(-0.15, 0.35, d.y));

  gl_FragColor = vec4(col, 1.0);
  #ifdef TONE_MAPPING
    #include <tonemapping_fragment>
  #endif
  #include <colorspace_fragment>
}
`;

export function createSky() {
  const uniforms = {
    uTop: { value: new THREE.Color('#6c9ed0') },
    uHorizon: { value: new THREE.Color('#e2e7e2') },
    uSunColor: { value: new THREE.Color('#fff2e0') },
    uSunDir: { value: new THREE.Vector3(0.4, 0.6, 0.4) },
    uNight: { value: 0 },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERT,
    fragmentShader: FRAG,
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    fog: false,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), material);
  mesh.scale.setScalar(1200);
  mesh.frustumCulled = false;
  mesh.renderOrder = -1000;
  mesh.name = 'sky';

  function set(sample, sunDir) {
    uniforms.uTop.value.copy(sample.top);
    uniforms.uHorizon.value.copy(sample.horizon);
    uniforms.uSunColor.value.copy(sample.sun);
    uniforms.uNight.value = sample.night;
    if (sunDir) uniforms.uSunDir.value.copy(sunDir);
  }

  return { mesh, material, uniforms, set };
}

/** Bake an environment map from the sky so glass and metal pick up the sky. */
export function bakeEnvironment(renderer, sample) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const scene = new THREE.Scene();
  const sky = createSky();
  const sunDir = new THREE.Vector3(Math.sin(0.6), 0.6, Math.cos(0.6)).normalize();
  sky.set(sample, sunDir);
  scene.add(sky.mesh);
  const target = pmrem.fromScene(scene, 0.02, 0.1, 2000);
  pmrem.dispose();
  sky.material.dispose();
  sky.mesh.geometry.dispose();
  return target;
}
