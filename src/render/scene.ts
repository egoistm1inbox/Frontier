import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { Geo } from '../core/geo';
import { createMaterials, makeUniforms } from '../core/mat';
import { buildTower, TOP_Y } from '../hero';
import {
  buildBirdcage,
  buildCantileverScaffold,
  buildMastClimber,
  buildMobileTower,
  buildScaffold,
  buildScreens,
  buildSiteScaffold,
} from '../city/scaffold';
import { buildCrane } from '../city/crane';
import { buildGroundworks, buildRubble, buildSite } from '../city/site';
import {
  buildConcretePump,
  buildDeckStores,
  buildEdgeProtection,
  buildCornerRiser,
  buildGroundPipeRun,
  buildRebarCages,
  buildRingMain,
  buildServicesRiser,
} from '../city/plant';

export interface ViewOpts {
  progress: number;
  ruin: number;
  night?: number;
}

export function createScene(container: HTMLElement) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setSize(container.clientWidth, container.clientHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, container.clientWidth / container.clientHeight, 1, 6000);
  camera.position.set(152, 76, 144);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, 58, 0);
  controls.enableDamping = true;
  controls.dampingFactor = 0.06;
  controls.maxPolarAngle = Math.PI * 0.497;
  controls.minDistance = 18;
  controls.maxDistance = 900;

  // ---------- sky
  const skyGeo = new THREE.SphereGeometry(2600, 32, 16);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTop: { value: new THREE.Color(0x8fa9c4) },
      uBottom: { value: new THREE.Color(0xd9d3c6) },
      uSun: { value: new THREE.Vector3(0.55, 0.5, 0.35).normalize() },
      uNight: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uTop; uniform vec3 uBottom; uniform vec3 uSun; uniform float uNight;
      varying vec3 vDir;
      void main(){
        vec3 d = normalize(vDir);
        float h = clamp(d.y * 0.5 + 0.5, 0.0, 1.0);
        vec3 col = mix(uBottom, uTop, pow(h, 0.75));
        float s = max(dot(d, normalize(uSun)), 0.0);
        col += vec3(1.0, 0.86, 0.66) * pow(s, 90.0) * 1.6;
        col += vec3(1.0, 0.8, 0.6) * pow(s, 6.0) * 0.16;
        col = mix(col, col * vec3(0.34, 0.4, 0.52) + vec3(0.02, 0.03, 0.05), uNight);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  scene.add(new THREE.Mesh(skyGeo, skyMat));

  // environment for glass and metal: bake the sky itself
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  const envSky = new THREE.Mesh(skyGeo, skyMat.clone());
  envScene.add(envSky);
  const groundPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(4000, 4000),
    new THREE.MeshBasicMaterial({ color: 0x6f6a60 }),
  );
  groundPlane.rotation.x = -Math.PI / 2;
  groundPlane.position.y = -20;
  envScene.add(groundPlane);
  const envRT = pmrem.fromScene(envScene, 0.02, 1, 4000);
  scene.environment = envRT.texture;
  scene.environmentIntensity = 0.85;

  scene.fog = new THREE.FogExp2(0xb9bcbb, 0.0009);

  // ---------- lights
  const hemi = new THREE.HemisphereLight(0xbcd2e8, 0x8b8375, 1.05);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff0d8, 2.9);
  sun.position.set(152, 196, 104);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  const sc = sun.shadow.camera as THREE.OrthographicCamera;
  sc.left = -165;
  sc.right = 165;
  sc.top = 215;
  sc.bottom = -80;
  sc.near = 1;
  sc.far = 820;
  sc.updateProjectionMatrix();
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.035;
  scene.add(sun);
  scene.add(sun.target);
sun.target.position.set(0, 54, 0);
sun.target.updateMatrixWorld();
  const fill = new THREE.DirectionalLight(0x9fb6cc, 0.55);
  fill.position.set(-140, 90, -160);
  scene.add(fill);

  // ---------- geometry
  const g = new Geo();
  buildTower(g);
  buildScaffold(g);
  buildScreens(g);
  buildSiteScaffold(g);
  buildBirdcage(g);
  buildCantileverScaffold(g);
  buildMobileTower(g);
  buildMastClimber(g);
  buildCrane(g, { x: -40, z: 27, yaw: 0.58, mastTop: 158, jibLen: 58, cjLen: 20, head: 10 });
  // two more cranes on their own paint schemes, serving the far sides
  buildCrane(g, {
    x: 52,
    z: -40,
    yaw: -2.35,
    mastTop: 124,
    jibLen: 46,
    cjLen: 16,
    head: 9,
    cut: 0.16,
    frame: 0xb0392c,
    frameDark: 0x8c2b21,
    accent: 0xd9d6cc,
    cab: 0xe9e6dd,
  });
  buildCrane(g, {
    x: -74,
    z: -48,
    yaw: 1.15,
    mastTop: 92,
    jibLen: 34,
    cjLen: 13,
    head: 7,
    cut: 0.24,
    frame: 0x3f6f96,
    frameDark: 0x2f5675,
    accent: 0xd9d6cc,
    cab: 0xe9e6dd,
  });

  // the working top: orange edge protection, rebar, stores, services, pour
  buildEdgeProtection(g, { hw: 13, hd: 11, y0: 100, y1: 100 });
  buildEdgeProtection(g, { hw: 11, hd: 9, y0: TOP_Y, y1: TOP_Y });
  buildRebarCages(g, { hw: 11, hd: 9, y: TOP_Y, cut: 0.54 });
  buildDeckStores(g, { x: -7.4, y: TOP_Y, z: -6.3, cut: 0.58 });
  buildConcretePump(g, { pump: [10, 24], boom: [6.0, TOP_Y, 1.6], boomYaw: 0.95, cut: 0.56 });
  buildGroundPipeRun(g, {
    pts: [
      [12.6, 24],
      [19.6, 24],
      [19.6, 17.6],
      [16.95, 17.6],
      [16.95, 15.6],
    ],
  });
  buildCornerRiser(g, {
    foot: [16.95, 14.95],
    top: [11.6, 9.6],
    yJog: 99.6,
    yTop: TOP_Y,
    boom: [6.0, TOP_Y, 1.6],
  });
  buildRingMain(g, { hw: 15, hd: 13, d: 1.85, y: 2.3 });
  buildServicesRiser(g, { face: 'x', sign: 1, half: 11, at: -1, y0: 112, y1: 127.6, cut: 0.5 });
  buildSite(g);
  buildGroundworks(g);
  buildRubble(g);

  const uniforms = makeUniforms();
  const { mats } = createMaterials(uniforms);
  const geos = g.build();
  const group = new THREE.Group();
  const byBucket = new Map<string, THREE.Mesh>();
  const NO_SHADOW = new Set(['ground', 'asphalt', 'net']);
  for (const [bucket, geo] of geos) {
    const m = mats[bucket];
    if (!m) continue;
    const mesh = new THREE.Mesh(geo, m);
    mesh.castShadow = !NO_SHADOW.has(bucket);
    mesh.receiveShadow = bucket !== 'net' && bucket !== 'glass';
    if (bucket === 'glass' || bucket === 'net') mesh.renderOrder = 2;
    byBucket.set(bucket, mesh);
    group.add(mesh);
  }
  scene.add(group);

  // ---------- dust
  const dustCount = 3600;
  const dustPos = new Float32Array(dustCount * 3);
  const dustSeed = new Float32Array(dustCount);
  for (let i = 0; i < dustCount; i++) {
    const r = 30 + Math.random() * 190;
    const a = Math.random() * Math.PI * 2;
    dustPos[i * 3] = Math.cos(a) * r;
    dustPos[i * 3 + 1] = Math.random() * 150;
    dustPos[i * 3 + 2] = Math.sin(a) * r;
    dustSeed[i] = Math.random();
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  dustGeo.setAttribute('aSeed', new THREE.BufferAttribute(dustSeed, 1));
  const dustMat = new THREE.PointsMaterial({
    size: 1.5,
    sizeAttenuation: true,
    color: 0xd8d2c2,
    transparent: true,
    opacity: 0.35,
    depthWrite: false,
  });
  const dust = new THREE.Points(dustGeo, dustMat);
  scene.add(dust);

  const opts: ViewOpts = { progress: 1, ruin: 0, night: 0 };

  function apply(o: Partial<ViewOpts>) {
    Object.assign(opts, o);
    uniforms.uProgress.value = opts.progress;
    uniforms.uRuin.value = opts.ruin;
    uniforms.uNight.value = opts.night ?? 0;
    skyMat.uniforms.uNight.value = opts.night ?? 0;
    const n = opts.night ?? 0;
    sun.intensity = 2.9 * (1 - n * 0.86);
    hemi.intensity = 1.05 * (1 - n * 0.6);
    fill.intensity = 0.55 + n * 1.1;
    const fogC = (scene.fog as THREE.FogExp2).color;
    fogC.setHex(n > 0.4 ? 0x3a4150 : 0xb9bcbb);
    fogC.lerp(new THREE.Color(0x8f8a80), opts.ruin * 0.55);
    (scene.fog as THREE.FogExp2).density = 0.0009 + opts.ruin * 0.0011;
    skyMat.uniforms.uTop.value.setHex(0x5f86b8).lerp(new THREE.Color(0x6d6f6a), opts.ruin * 0.8);
    skyMat.uniforms.uBottom.value.setHex(0xd9d3c6).lerp(new THREE.Color(0x9d988e), opts.ruin * 0.8);
    dustMat.opacity = 0.3 + opts.ruin * 0.45;

    // the shadow pass uses a plain depth material, so temporary works have to
    // stop casting as soon as they are struck, otherwise their shadows linger
    const strike = opts.ruin > 0.002;
    for (const b of ['steel', 'timber', 'site', 'crane', 'net']) {
      const m = byBucket.get(b);
      if (m) m.castShadow = !strike && b !== 'net';
    }
    const rub = byBucket.get('rubble');
    if (rub) rub.castShadow = opts.ruin > 0.06;
  }
  apply({});

  let t = 0;
  const clock = new THREE.Clock();
  let running = true;
  function frame() {
    if (!running) return;
    const dt = Math.min(clock.getDelta(), 0.05);
    t += dt;
    // slow drift of the dust field
    dust.position.y = Math.sin(t * 0.12) * 1.6;
    dust.rotation.y = t * 0.004;
    controls.update();
    renderer.render(scene, camera);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  addEventListener('resize', () => {
    camera.aspect = container.clientWidth / container.clientHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(container.clientWidth, container.clientHeight);
  });

  function flyTo(pos: [number, number, number], target: [number, number, number]) {
    camera.position.set(...pos);
    controls.target.set(...target);
    controls.update();
  }

  return { scene, camera, renderer, controls, apply, flyTo, uniforms, geos, dust, dispose: () => { running = false; } };
}
