import * as THREE from 'three';
import type { Bucket } from './geo';

export type Rule = 'BUILD' | 'SITE' | 'RUBBLE' | 'DAMAGE' | 'NONE';

export interface BuildUniforms {
  uProgress: { value: number };
  uRuin: { value: number };
  uShearY: { value: number };
  uNight: { value: number };
  uSeed: { value: number };
}

export function makeUniforms(): BuildUniforms {
  return {
    uProgress: { value: 1 },
    uRuin: { value: 0 },
    uShearY: { value: 100000 },
    uNight: { value: 0 },
    uSeed: { value: 1 },
  };
}

import { FRAG_HEAD, FRAG_SNIPPET, RULE_SNIPPETS, VARYINGS, VERT_HEAD } from './glsl';

const VERT_RULES = RULE_SNIPPETS;
export interface MatSet {
  mats: Record<Bucket, THREE.Material>;
  uniforms: BuildUniforms;
}

export function patch(mat: THREE.Material, rule: Rule, u: BuildUniforms) {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uProgress = u.uProgress;
    shader.uniforms.uRuin = u.uRuin;
    shader.uniforms.uShearY = u.uShearY;
    shader.uniforms.uNight = u.uNight;
    shader.uniforms.uSeed = u.uSeed;

    let vs = shader.vertexShader;
    vs = vs.replace('#include <common>', `#include <common>\n${VERT_HEAD}`);
    vs = vs.replace('#include <begin_vertex>', `#include <begin_vertex>\n${VERT_RULES[rule]}`);
    vs = vs.replace(
      '#include <worldpos_vertex>',
      `#include <worldpos_vertex>
       vWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;
       vSeed = aSeed;`,
    );
    shader.vertexShader = vs;

    let fs = shader.fragmentShader;
    fs = fs.replace('#include <common>', `#include <common>\n${FRAG_HEAD}`);
    fs = fs.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
       // weathering: dust settles on upward faces, streaks run down
       float dust = clamp(vWorld.y * 0.02 + 0.35, 0.0, 1.0);
       diffuseColor.rgb *= mix(1.0, 0.9, dust * 0.6);
       // the ruin state scorches every exposed surface
       float streak = 0.5 + 0.5 * sin(vWorld.y * 0.6 + vSeed * 40.0);
       diffuseColor.rgb *= mix(1.0, mix(0.32, 0.52, streak), uRuin * 0.85);
      `,
    );
    shader.fragmentShader = fs;
  };
  mat.customProgramCacheKey = () => `frontier-${rule}`;
  return mat;
}

/** blotchy surface noise so large flat areas are not plastic */
function makeNoiseTexture(): THREE.Texture {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, S, S);
  for (let i = 0; i < 2600; i++) {
    const r = 2 + Math.random() * 26;
    const g = Math.round(96 + Math.random() * 96);
    ctx.fillStyle = `rgba(${g},${g},${g},${0.05 + Math.random() * 0.12})`;
    ctx.beginPath();
    ctx.arc(Math.random() * S, Math.random() * S, r, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i < 9000; i++) {
    const g = Math.round(70 + Math.random() * 130);
    ctx.fillStyle = `rgba(${g},${g},${g},0.22)`;
    ctx.fillRect(Math.random() * S, Math.random() * S, 1, 1);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

/** fine woven debris-net pattern, generated once */
function makeNetTexture(): THREE.Texture {
  const S = 64;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, S, S);
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 1.6;
  for (let i = 0; i < S; i += 8) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, S);
    ctx.moveTo(0, i);
    ctx.lineTo(S, i);
    ctx.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(2.2, 2.2);
  t.anisotropy = 4;
  return t;
}

export function createMaterials(uniforms?: BuildUniforms): MatSet {
  const u = uniforms ?? makeUniforms();
  const std = (
    color: number,
    roughness: number,
    metalness: number,
    rule: Rule,
    extra: THREE.MeshStandardMaterialParameters = {},
  ) => {
    const m = new THREE.MeshStandardMaterial({
      color,
      roughness,
      metalness,
      vertexColors: true,
      ...extra,
    });
    return patch(m, rule, u) as THREE.MeshStandardMaterial;
  };

  const glass = new THREE.MeshPhysicalMaterial({
    color: 0xdfe9ec,
    roughness: 0.06,
    metalness: 0.0,
    transparent: true,
    opacity: 0.6,
    envMapIntensity: 1.6,
    clearcoat: 1,
    clearcoatRoughness: 0.04,
    side: THREE.DoubleSide,
    vertexColors: true,
    depthWrite: false,
  });
  patch(glass, 'DAMAGE', u);

  const netTex = makeNetTexture();
  const net = new THREE.MeshStandardMaterial({
    color: 0xb2bcbd,
    roughness: 0.95,
    metalness: 0,
    opacity: 0.55,
    side: THREE.DoubleSide,
    vertexColors: true,
    depthWrite: false,
    map: netTex,
    alphaMap: netTex,
    alphaTest: 0.25,
    transparent: true,
  });
  patch(net, 'SITE', u);

  const noise = makeNoiseTexture();
  const withNoise = (m: THREE.MeshStandardMaterial, repeat: number) => {
    const t = noise.clone();
    t.needsUpdate = true;
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat, repeat);
    m.map = t;
    return m;
  };

  const mats: Record<Bucket, THREE.Material> = {
    concrete: withNoise(std(0xa8a49a, 0.92, 0.02, 'DAMAGE'), 0.9),
    steel: std(0x939a9f, 0.38, 0.9, 'SITE'),
    clad: withNoise(std(0x9ba0a2, 0.5, 0.45, 'DAMAGE'), 2.5),
    timber: std(0xa5824f, 0.9, 0.0, 'SITE'),
    net,
    glass,
    crane: std(0xd8a41c, 0.5, 0.3, 'SITE'),
    ground: withNoise(std(0x8b877d, 0.97, 0.0, 'NONE'), 0.16),
    asphalt: withNoise(std(0x3f4245, 0.9, 0.0, 'NONE'), 0.4),
    site: withNoise(std(0xc2c4c3, 0.8, 0.1, 'SITE'), 1.5),
    rubble: withNoise(std(0x938d84, 0.97, 0.02, 'RUBBLE'), 1.2),
    light: patch(new THREE.MeshBasicMaterial({ color: 0xffd9a0, vertexColors: true }), 'SITE', u),
  };
  patch(mats.light, 'BUILD', u);

  for (const m of Object.values(mats)) {
    m.shadowSide = THREE.DoubleSide;
  }
  return { mats, uniforms: u };
}
