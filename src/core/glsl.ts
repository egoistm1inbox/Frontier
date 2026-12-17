/**
 * The GLSL that gets grafted into three's standard material. Kept in its own
 * module so it can be syntax-checked without a browser (tools/glslcheck.ts).
 */

export const VERT_HEAD = /* glsl */ `
attribute vec3 aCenter;
attribute float aCut;
attribute float aFall;
attribute float aSeed;
uniform float uProgress;
uniform float uRuin;
uniform float uShearY;
varying vec3 vWorld;
varying float vSeed;
`;

/** Per-bucket vertex rules. Injected after <begin_vertex>. */
export const RULE_SNIPPETS: Record<string, string> = {
  BUILD: `
    float vCut = smoothstep(aCut, aCut + 0.012, uProgress);
    if (uRuin > 0.001 && aCenter.y > uShearY) vCut = 0.0;
    transformed = mix(aCenter, transformed, vCut);
  `,
  SITE: `
    float vCut = step(aCut, uProgress);
    if (uRuin > 0.002) vCut = 0.0;
    transformed = mix(aCenter, transformed, vCut);
  `,
  DAMAGE: `
    float vCut = smoothstep(aCut, aCut + 0.012, uProgress);
    float gone = step(aFall, uRuin);
    transformed = mix(aCenter, transformed, vCut * (1.0 - gone));
  `,
  RUBBLE: `
    float vCut = smoothstep(aFall, aFall + 0.08, uRuin);
    transformed = mix(aCenter, transformed, vCut);
  `,
  NONE: `
    transformed = transformed;
  `,
};

export const FRAG_SNIPPET = /* glsl */ `
       float dust = clamp(vWorld.y * 0.02 + 0.35, 0.0, 1.0);
       diffuseColor.rgb *= mix(1.0, 0.9, dust * 0.6);
       float streak = 0.5 + 0.5 * sin(vWorld.y * 0.6 + vSeed * 40.0);
       diffuseColor.rgb *= mix(1.0, mix(0.32, 0.52, streak), uRuin * 0.85);
`;

export const VARYINGS = /* glsl */ `
varying vec3 vWorld;
varying float vSeed;
`;

export const FRAG_HEAD = /* glsl */ `
uniform float uRuin;
${VARYINGS}
`;

