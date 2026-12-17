// Offline shader validation. Three's full physical shader is too modern for a
// plain GLSL parser, so: (1) parse the patched vertex shaders whole, (2) parse
// each injected fragment snippet inside a stub main() that declares the
// identifiers three provides. Catches the typos that would black-screen the app.
import * as THREE from 'three';
import { parser } from '@shaderfrog/glsl-parser';
import {
  createBuildingMaterials,
  createDepthMaterial,
  createCityMaterials,
  applyBuildBehaviour,
  makeUniforms,
  HASH_FN,
  SOOT_FRAG,
  GLASS_GRID_FRAG,
  PANEL_JOINT_FRAG,
  ASH_FRAG,
} from '../src/core/materials';

const chunks = (THREE as unknown as { ShaderChunk: Record<string, string> }).ShaderChunk;
const resolve = (src: string, d = 0): string =>
  d > 8 ? src : src.replace(/^[ \t]*#include +<([\w\d./]+)>/gm, (_m, n: string) => resolve(chunks[n], d + 1));

const PREFIX = `precision highp float;
uniform mat4 viewMatrix;
uniform vec3 cameraPosition;
#define STANDARD
#define USE_COLOR
`;

const STUB = `
uniform float uProgress; uniform float uRuin; uniform float uShearY; uniform float uTopY;
uniform float uNight; uniform float uAnim; uniform float uBayW; uniform float uFloorH;
uniform float uSeed; uniform float uAsh;
varying vec3 vGbPos; varying vec3 vGbNrm; varying float vSoot; varying float vLightAmt;
`;

let bad = 0;
function parse(label: string, src: string) {
  try {
    parser.parse(src);
    console.log(`ok   ${label}`);
  } catch (e) {
    bad++;
    const err = e as { message?: string; location?: { start?: { line: number; column: number } } };
    console.log(`FAIL ${label}: ${err.message}`);
    const l = err.location?.start?.line ?? 0;
    const lines = src.split('\n');
    console.log(lines.slice(Math.max(0, l - 3), l + 2).join('\n'));
  }
}

// 1. whole vertex shaders (the injected build/decay logic lives there)
function capture(srcKind: 'vertexShader', mat: THREE.Material) {
  const shaderLib = (THREE.ShaderLib as unknown as Record<string, Record<string, string>>).physical;
  const dummy = { vertexShader: shaderLib.vertexShader, fragmentShader: shaderLib.fragmentShader, uniforms: {} };
  const m = mat as unknown as { onBeforeCompile?: (s: unknown, r: unknown) => void };
  m.onBeforeCompile?.(dummy, {});
  return dummy[srcKind];
}

const b = createBuildingMaterials();
for (const [k, mat] of Object.entries(b.mats)) {
  parse(`vertex:${k}`, resolve(PREFIX + capture('vertexShader', mat as THREE.Material)));
}
const u = makeUniforms();
parse('vertex:depth', resolve(PREFIX + capture('vertexShader', createDepthMaterial('SHEAR', u))));

// 2. injected fragment snippets
const wrap = (code: string) => `${PREFIX}${STUB}${HASH_FN}
void main() {
  vec4 diffuseColor = vec4(1.0);
  ${code}
  gl_FragColor = diffuseColor;
}`;
parse('frag:SOOT', wrap(SOOT_FRAG.replace('#include <color_fragment>', '')));
parse('frag:GLASS_GRID', wrap(GLASS_GRID_FRAG.replace('#include <color_fragment>', '')));
parse('frag:PANEL_JOINT', wrap(PANEL_JOINT_FRAG.replace('#include <color_fragment>', '')));
parse('frag:ASH', wrap(ASH_FRAG));
parse('frag:HASH', `${PREFIX}${STUB}${HASH_FN}\nvoid main() { float h = gbHash(vec3(0.0)); gl_FragColor = vec4(h); }`);

// 3. every uniform the snippets use must reach the program
for (const [k, mat] of Object.entries(b.mats)) {
  const frag = capture('fragmentShader', mat as THREE.Material);
  const need = ['uAsh'];
  const missing = need.filter((n) => !frag.includes(`uniform float ${n};`));
  if (missing.length) {
    bad++;
    console.log(`FAIL uniforms:${k} missing ${missing.join(',')}`);
  }
}
console.log(bad === 0 ? 'ALL SHADER CHECKS PASSED' : `${bad} FAILURES`);
process.exitCode = bad === 0 ? 0 : 1;
