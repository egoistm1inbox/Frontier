/**
 * Applies the Frontier injections to three's real standard-material shaders
 * and verifies every hook, attribute, uniform and varying lines up.
 * (The full shader is not parsed: three's own GLSL is outside the dialect of
 * the offline parser. The injected snippets are parsed by tools/glslcheck.ts.)
 */
import * as THREE from 'three';
import { makeUniforms, patch } from '../src/core/mat';

const u = makeUniforms();
const rules = ['BUILD', 'SITE', 'DAMAGE', 'RUBBLE', 'NONE'] as const;
const baseVert = THREE.ShaderLib.standard.vertexShader;
const baseFrag = THREE.ShaderLib.standard.fragmentShader;

for (const hook of ['<begin_vertex>', '<worldpos_vertex>', '<common>']) {
  const inV = baseVert.includes(hook);
  const inF = baseFrag.includes(hook);
  console.log(`hook ${hook}: vertex=${inV} fragment=${inF}`);
  if (!inV && !inF) throw new Error(`missing hook ${hook}`);
}
if (!baseFrag.includes('<color_fragment>')) throw new Error('missing <color_fragment>');

let bad = 0;
for (const rule of rules) {
  const m = new THREE.MeshStandardMaterial();
  patch(m, rule, u);
  const shader = {
    uniforms: {} as Record<string, unknown>,
    vertexShader: baseVert,
    fragmentShader: baseFrag,
    defines: {},
  };
  m.onBeforeCompile(shader as never, null as never);
  const vs = shader.vertexShader;
  const fs = shader.fragmentShader;
  const problems: string[] = [];
  const count = (s: string, sub: string) => s.split(sub).length - 1;
  // every attribute and uniform the injection relies on must be declared
  // exactly once in the vertex stage
  const decl = (name: string, kind: string) =>
    count(vs, `attribute ${kind} ${name}`) + count(vs, `uniform ${kind} ${name}`);
  for (const a of ['aCenter']) if (decl(a, 'vec3') !== 1) problems.push(`declaration of ${a}`);
  for (const a of ['aCut', 'aFall', 'aSeed', 'uProgress', 'uRuin', 'uShearY']) if (decl(a, 'float') !== 1) problems.push(`declaration of ${a}`);
  if (count(vs, 'varying vec3 vWorld;') !== 1) problems.push('vertex vWorld');
  if (count(vs, 'varying float vSeed;') !== 1) problems.push('vertex vSeed');
  if (!vs.includes('vWorld = ')) problems.push('vWorld not written');
  if (!vs.includes('vSeed = ')) problems.push('vSeed not written');
  if (count(fs, 'varying vec3 vWorld;') !== 1) problems.push('fragment vWorld');
  if (count(fs, 'varying float vSeed;') !== 1) problems.push('fragment vSeed');
  if (count(fs, 'uniform float uRuin') !== 1) problems.push('fragment uRuin');
  // the injected rule really landed
  if (rule !== 'NONE' && !vs.includes('vCut')) problems.push('rule body missing');
  if (m.customProgramCacheKey() !== `frontier-${rule}`) problems.push('cache key');
  for (const k of ['uProgress', 'uRuin', 'uShearY', 'uNight', 'uSeed']) {
    if (!(k in shader.uniforms)) problems.push(`uniform ${k} not wired`);
  }
  if (problems.length) {
    bad++;
    console.log(`${rule}: FAIL ${problems.join(', ')}`);
  } else {
    console.log(`${rule}: ok`);
  }
}
console.log(bad ? `${bad} rule(s) failed` : 'ALL SHADERS OK');
if (bad) process.exit(1);
