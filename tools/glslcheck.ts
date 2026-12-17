/** Syntax-checks the injected GLSL snippets against a minimal host shader. */
import { parser } from '@shaderfrog/glsl-parser';
import { FRAG_SNIPPET, RULE_SNIPPETS, VERT_HEAD } from '../src/core/glsl';

let failures = 0;
for (const [name, rule] of Object.entries(RULE_SNIPPETS)) {
  const src = `
${VERT_HEAD}
void main() {
  vec3 transformed = position;
  ${rule}
  gl_Position = vec4(transformed, 1.0);
}`;
  try {
    parser.parse(src);
    console.log(`vertex ${name}: ok`);
  } catch (e) {
    failures++;
    console.error(`vertex ${name}: ${(e as Error).message}`);
  }
}
const fs = `
uniform float uRuin;
varying vec3 vWorld;
varying float vSeed;
void main() {
  vec4 diffuseColor = vec4(1.0);
  ${FRAG_SNIPPET}
  gl_FragColor = diffuseColor;
}`;
try {
  parser.parse(fs);
  console.log('fragment: ok');
} catch (e) {
  failures++;
  console.error(`fragment: ${(e as Error).message}`);
}
if (failures) {
  console.error(`${failures} shader snippet(s) failed`);
  process.exit(1);
}
console.log('ALL PASSED');
