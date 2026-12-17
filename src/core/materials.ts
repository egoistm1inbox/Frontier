import * as THREE from 'three';
import type { Bucket } from './builder';

/**
 * Every building element carries a "cut" (when it is installed) and a "fall"
 * (when it is destroyed). The vertex shader collapses hidden elements to a
 * point, which is free to rasterise and needs no geometry rebuilds. That is
 * what makes the construction timeline and the nuclear decay scrubbable.
 */
export type Rule =
  | 'SHEAR' // structural members: removed above the collapse line
  | 'SHATTER' // glass / cladding / interiors: removed by decay noise
  | 'RUBBLE' // debris: appears as decay progresses
  | 'SITE' // construction plant: disappears once the build moves on
  | 'REBAR' // reinforcement: survives, but only as a torn fringe
  | 'CRANE' // climbing tower crane parts: follows the construction front
  | 'PLATE' // lot paving: visible before works start and after completion
  | 'LIGHT' // interior lights: switched by time of day, die in the ruin
  | 'NONE';

export interface BuildUniforms {
  uProgress: { value: number };
  uRuin: { value: number };
  uShearY: { value: number };
  uTopY: { value: number };
  uNight: { value: number };
  uAnim: { value: number };
  uBayW: { value: number };
  uFloorH: { value: number };
  uSeed: { value: number };
  uAsh: { value: number };
}

export function makeUniforms(): BuildUniforms {
  return {
    uProgress: { value: 1 },
    uRuin: { value: 0 },
    uShearY: { value: 1000 },
    uTopY: { value: 100 },
    uNight: { value: 0 },
    uAnim: { value: 0.01 },
    uBayW: { value: 3.3 },
    uFloorH: { value: 3.9 },
    uSeed: { value: 0 },
    uAsh: { value: 0 },
  };
}

/** Dust/ash grade applied to every surface in the ruined mode. */
export const ASH_FRAG = /* glsl */ `
{
  float ashL = dot(gl_FragColor.rgb, vec3(0.3, 0.52, 0.18));
  gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(ashL) * vec3(0.94, 0.89, 0.8), uAsh * 0.62);
}
`;

const VERT_HEAD = /* glsl */ `
attribute vec3 aCenter;
attribute float aCut;
attribute float aFall;
attribute float aSeed;
uniform float uProgress;
uniform float uRuin;
uniform float uShearY;
uniform float uTopY;
uniform float uNight;
uniform float uAnim;
uniform float uSeed;
varying float vSoot;
varying float vSeed;
varying float vLightAmt;
varying vec3 vGbPos;
varying vec3 vGbNrm;
`;

function rulesGlsl(rule: Rule): string {
  return /* glsl */ `
  float hFrac = clamp(aCenter.y / max(uTopY, 1.0), 0.0, 1.7);
  float vCut = smoothstep(aCut, aCut + uAnim, uProgress);
  ${
    rule === 'SHEAR'
      ? `
    if (uRuin > 0.012 && aCenter.y > uShearY + (aSeed - 0.5) * 3.2) vCut = 0.0;
  `
      : ''
  }
  ${
    rule === 'SHATTER'
      ? `
    float breakP = uRuin * (0.34 + 0.46 * hFrac);
    if (aSeed < breakP) vCut = 0.0;
  `
      : ''
  }
  ${rule === 'RUBBLE' ? `vCut = smoothstep(aFall, aFall + 0.16, uRuin);` : ''}
  ${rule === 'PLATE' ? `vCut = max(step(aFall, uProgress), 1.0 - step(0.002, uProgress));` : ''}
  ${rule === 'SITE' ? `if (uProgress > aFall || uProgress < 0.002 || uRuin > 0.02) vCut = 0.0;` : ''}
  ${rule === 'CRANE' ? `if (uProgress > aFall || uRuin > 0.02) vCut = 0.0;` : ''}
  ${
    rule === 'REBAR'
      ? `
    // steel only shows while a floor is still being built, or once torn open
    float atFront = step(uProgress - 0.1, aCut) * (1.0 - step(0.999, uProgress));
    float tornOpen = step(0.012, uRuin);
    if (max(atFront, tornOpen) < 0.5) vCut = 0.0;
    if (uRuin > 0.012) {
      float over = aCenter.y - uShearY;
      if (over > 4.0 + aSeed * 9.0) vCut = 0.0;
      if (aSeed < uRuin * 0.32) vCut = 0.0;
      vCut *= max(atFront, 1.0);
    }
  `
      : ''
  }
  vLightAmt = 0.0;
  ${
    rule === 'LIGHT'
      ? `
    float night = smoothstep(aFall - 0.1, aFall + 0.1, uNight);
    vLightAmt = night * (1.0 - smoothstep(0.15, 0.55, uRuin));
    if (aSeed < uRuin * 0.5) vCut = 0.0;
  `
      : ''
  }
  vSoot = uRuin * (0.4 + 0.6 * aSeed) * (0.3 + 0.7 * hFrac);
  vSeed = aSeed;
  transformed = mix(aCenter, transformed, vCut);
  vGbPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
  vGbNrm = normalize(mat3(modelMatrix) * normal);
  `;
}

export const HASH_FN = /* glsl */ `
float gbHash(vec3 p) {
  p = fract(p * 0.3183099 + vec3(0.11, 0.21, 0.31));
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
`;

export const SOOT_FRAG = /* glsl */ `
#include <color_fragment>
{
  float hF = clamp(vGbPos.y / max(uTopY, 1.0), 0.0, 1.0);
  // concrete spalls away in patches, exposing the reinforcement inside
  vec3 cell = floor(vGbPos * vec3(1.9, 1.5, 1.9) + uSeed * 0.37);
  float n = gbHash(cell);
  float spall = smoothstep(0.1, 0.82, hF) * uRuin;
  if (n < spall * 0.55) discard;
  // scorching and streaking
  float streak = gbHash(floor(vec3(vGbPos.x * 0.7, vGbPos.y * 0.06, vGbPos.z * 0.7)) + uSeed);
  float soot = clamp(vSoot * (0.6 + 0.8 * streak), 0.0, 1.0);
  diffuseColor.rgb *= mix(1.0, 0.34, soot);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.075, 0.064, 0.058), soot * 0.55);
}
`;

export const GLASS_GRID_FRAG = /* glsl */ `
#include <color_fragment>
{
  float hF = clamp(vGbPos.y / max(uTopY, 1.0), 0.0, 1.0);
  float u = abs(vGbNrm.x) > 0.5 ? vGbPos.z : vGbPos.x;
  // whole panes blow out: holes at the mullion grid resolution
  vec2 pane = vec2(floor(u / uBayW), floor(vGbPos.y / uFloorH));
  float pn = gbHash(vec3(pane, uSeed * 11.0));
  if (pn < uRuin * (0.55 + 0.6 * hF)) discard;
  float fu = fract(u / uBayW);
  float du = min(fu, 1.0 - fu) * uBayW;
  float aaU = max(0.018, fwidth(u) * 1.1);
  float lineU = 1.0 - smoothstep(0.022, 0.022 + aaU, du);
  float fy = fract(vGbPos.y / uFloorH);
  float dy = min(fy, 1.0 - fy) * uFloorH;
  float aaY = max(0.018, fwidth(vGbPos.y) * 1.1);
  float lineY = 1.0 - smoothstep(0.03, 0.03 + aaY, dy);
  float grid = max(lineU * 0.85, lineY);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.075, 0.085, 0.095), grid * 0.8);
  diffuseColor.rgb *= 1.0 - 0.18 * (1.0 - smoothstep(0.0, 0.35, fract(vGbPos.y / uFloorH)));
}
`;

export const PANEL_JOINT_FRAG = /* glsl */ `
#include <color_fragment>
{
  float hF = clamp(vGbPos.y / max(uTopY, 1.0), 0.0, 1.0);
  float u = abs(vGbNrm.x) > 0.5 ? vGbPos.z : vGbPos.x;
  vec2 paneC = vec2(floor(u / (uBayW * 2.0)), floor(vGbPos.y / uFloorH));
  float pn = gbHash(vec3(paneC, uSeed * 5.0));
  if (pn < uRuin * (0.3 + 0.6 * hF)) discard;
  float fu = fract(u / (uBayW * 2.0));
  float du = min(fu, 1.0 - fu) * uBayW * 2.0;
  float aa = max(0.02, fwidth(u) * 1.2);
  float line = 1.0 - smoothstep(0.018, 0.018 + aa, du);
  float fy = fract(vGbPos.y / (uFloorH * 0.5));
  float dy = min(fy, 1.0 - fy) * uFloorH * 0.5;
  float lineY = 1.0 - smoothstep(0.016, 0.016 + max(0.015, fwidth(vGbPos.y) * 1.2), dy);
  diffuseColor.rgb *= 1.0 - 0.3 * max(line, lineY * 0.8);
}
`;

export function applyBuildBehaviour(
  mat: THREE.Material,
  rule: Rule,
  u: BuildUniforms,
  opts: { soot?: boolean; glassGrid?: boolean; panelJoints?: boolean; lightMul?: boolean } = {},
) {
  const key = `${mat.type}|${rule}|${opts.soot ? 1 : 0}|${opts.glassGrid ? 1 : 0}|${
    opts.panelJoints ? 1 : 0
  }|${opts.lightMul ? 1 : 0}`;
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = VERT_HEAD + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>\n${rulesGlsl(rule)}`,
    );
    let frag = shader.fragmentShader;
    const isBasic = mat.type === 'MeshBasicMaterial';
    const uniformDecl = isBasic
      ? 'uniform float uRuin;\nuniform float uTopY;\nuniform float uSeed;\nuniform float uAsh;\n'
      : 'uniform float uProgress;\nuniform float uRuin;\nuniform float uTopY;\nuniform float uBayW;\nuniform float uFloorH;\nuniform float uSeed;\nuniform float uAsh;\n';
    frag = frag.replace(
      'void main() {',
      `varying float vSoot;\nvarying float vLightAmt;\nvarying vec3 vGbPos;\nvarying vec3 vGbNrm;\n${uniformDecl}${HASH_FN}\nvoid main() {`,
    );
    if (opts.soot) frag = frag.replace('#include <color_fragment>', SOOT_FRAG);
    if (opts.glassGrid) frag = frag.replace('#include <color_fragment>', GLASS_GRID_FRAG);
    if (opts.panelJoints) frag = frag.replace('#include <color_fragment>', PANEL_JOINT_FRAG);
    if (opts.lightMul) {
      frag = frag.replace('#include <color_fragment>', `#include <color_fragment>\ndiffuseColor.rgb *= vLightAmt;`);
    }
    // aerial dust grade, applied after lighting in linear space
    frag = frag.replace('#include <tonemapping_fragment>', `${ASH_FRAG}\n#include <tonemapping_fragment>`);
    shader.fragmentShader = frag;
    shader.uniforms.uProgress = u.uProgress;
    shader.uniforms.uRuin = u.uRuin;
    shader.uniforms.uShearY = u.uShearY;
    shader.uniforms.uTopY = u.uTopY;
    shader.uniforms.uNight = u.uNight;
    shader.uniforms.uAnim = u.uAnim;
    shader.uniforms.uBayW = u.uBayW;
    shader.uniforms.uFloorH = u.uFloorH;
    shader.uniforms.uSeed = u.uSeed;
    shader.uniforms.uAsh = u.uAsh;
  };
  mat.customProgramCacheKey = () => key;
  mat.needsUpdate = true;
}

export type BucketMaterials = Partial<Record<Bucket | 'crane', THREE.Material>>;

/** Shadow-pass twin of a bucket material: hidden elements stay out of the shadows too. */
export function createDepthMaterial(rule: Rule, u: BuildUniforms): THREE.MeshDepthMaterial {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  applyBuildBehaviour(m, rule, u);
  return m;
}

/** Creates a fresh material set for one building (progress/decay/clipping is per building). */
export function createBuildingMaterials(): { mats: BucketMaterials; uniforms: BuildUniforms } {
  const uniforms = makeUniforms();
  const mats: BucketMaterials = {};

  const concrete = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.93,
    metalness: 0.0,
    vertexColors: true,
  });
  applyBuildBehaviour(concrete, 'SHEAR', uniforms, { soot: true });
  mats.concrete = concrete;

  const glass = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.07,
    metalness: 0.6,
    vertexColors: true,
    transparent: true,
    opacity: 0.84,
    depthWrite: true,
    envMapIntensity: 1.8,
  });
  applyBuildBehaviour(glass, 'SHATTER', uniforms, { glassGrid: true });
  mats.glass = glass;

  const metal = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.4,
    metalness: 0.78,
    vertexColors: true,
    envMapIntensity: 1.2,
  });
  applyBuildBehaviour(metal, 'SHEAR', uniforms, { soot: true });
  mats.metal = metal;

  const mullion = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.38,
    metalness: 0.8,
    vertexColors: true,
    envMapIntensity: 1.3,
  });
  applyBuildBehaviour(mullion, 'SHATTER', uniforms, { soot: true });
  mats.mullion = mullion;

  const clad = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.55,
    metalness: 0.3,
    vertexColors: true,
    envMapIntensity: 1.0,
  });
  applyBuildBehaviour(clad, 'SHATTER', uniforms, { soot: true, panelJoints: true });
  mats.clad = clad;

  const rebar = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.8,
    metalness: 0.4,
    vertexColors: true,
  });
  applyBuildBehaviour(rebar, 'REBAR', uniforms, { soot: true });
  mats.rebar = rebar;

  const pipe = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.32,
    metalness: 0.7,
    vertexColors: true,
    envMapIntensity: 1.2,
  });
  applyBuildBehaviour(pipe, 'NONE', uniforms, { soot: true });
  mats.pipe = pipe;

  const interior = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.85,
    metalness: 0.05,
    vertexColors: true,
  });
  applyBuildBehaviour(interior, 'SHATTER', uniforms, { soot: true });
  mats.interior = interior;

  const rubble = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 1.0,
    metalness: 0.03,
    vertexColors: true,
  });
  applyBuildBehaviour(rubble, 'RUBBLE', uniforms, { soot: true });
  mats.rubble = rubble;

  const site = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.72,
    metalness: 0.18,
    vertexColors: true,
  });
  applyBuildBehaviour(site, 'SITE', uniforms, {});
  mats.site = site;

  const plate = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.94,
    metalness: 0.02,
    vertexColors: true,
  });
  applyBuildBehaviour(plate, 'PLATE', uniforms, {});
  mats.plate = plate;

  const crane = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.55,
    metalness: 0.45,
    vertexColors: true,
  });
  applyBuildBehaviour(crane, 'CRANE', uniforms, {});
  mats.crane = crane;

  const light = new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true });
  applyBuildBehaviour(light, 'LIGHT', uniforms, { lightMul: true });
  mats.light = light;

  return { mats, uniforms };
}

/** Shared static materials for the streetscape (no construction uniforms). */
export function createCityMaterials(): Record<string, THREE.Material> {
  const std = (color: number, rough: number, metal = 0) =>
    new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, vertexColors: true });
  return {
    ground: std(0xffffff, 0.97),
    road: std(0xffffff, 0.9),
    vege: std(0xffffff, 0.92),
    car: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.3,
      metalness: 0.6,
      vertexColors: true,
    }),
    water: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.08,
      metalness: 0.9,
      vertexColors: true,
    }),
    distant: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.95,
      metalness: 0.02,
      vertexColors: true,
    }),
    lamp: new THREE.MeshStandardMaterial({
      color: 0x2a2e32,
      roughness: 0.4,
      metalness: 0.2,
      emissive: new THREE.Color(0xffd9a0),
      emissiveIntensity: 0,
      vertexColors: true,
    }),
  };
}
