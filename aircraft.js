import * as T from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

// Full-sized airframes, local nose axis -Z. Keep wide spans outside the crane pads.
const wrecks = [
  ["b744", 77, 1.85, 160, 0.66, -0.018, 0.036],
  ["concorde", 16, 0.8, 114, -0.21, 0.046, -0.17],
  ["a320", 49, 0.95, 107, 2.34, 0.034, 0.11],
  ["b738", 101, 1.1, -132, 1.8, -0.035, 0.12],
  ["g650", 39, 0.83, -116, -0.55, 0.064, -0.09],
  ["lj45", 66, 0.71, -56, 2.73, -0.05, 0.23],
  ["F16", 21, 0.48, -17, -0.41, 0.026, -0.22],
  ["f14", 47, 0.64, 32, 2.7, 0.04, 0.17],
  ["mkvii", 18, 0.59, 27, 2.37, -0.08, 0.31],
  ["c208b", 62, 0.74, -13, 1.24, -0.03, -0.23],
];
// The CC0 sources have no UVs. Generate a seamless multi-octave corrosion
// field and project it in airframe space so paint chips cross mesh boundaries.
function patina() {
  let seed = 512;
  const size = 512,
    data = new Uint8Array(size * size);
  const levels = [4, 8, 16, 32, 64, 128, 256, 512].map((n) => ({
    n,
    values: Float32Array.from(
      { length: n * n },
      () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296,
    ),
  }));
  for (let i = 0; i < data.length; i++) {
    let value = 0,
      weight = 0;
    for (const { n, values } of levels) {
      const x = ((i % size) * n) / size,
        y = (Math.floor(i / size) * n) / size,
        a = Math.floor(x),
        b = Math.floor(y),
        at = (u, v) => values[(v % n) * n + (u % n)],
        mix = T.MathUtils.lerp,
        w = n ** -0.26;
      value +=
        w *
        mix(
          mix(at(a, b), at(a + 1, b), x - a),
          mix(at(a, b + 1), at(a + 1, b + 1), x - a),
          y - b,
        );
      weight += w;
    }
    data[i] = T.MathUtils.clamp(128 + 450 * (value / weight - 0.5), 0, 255);
  }
  const texture = new T.DataTexture(data, size, size, T.RedFormat);
  texture.wrapS = texture.wrapT = T.RepeatWrapping;
  texture.generateMipmaps = true;
  texture.minFilter = T.LinearMipmapLinearFilter;
  texture.magFilter = T.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}
function weather(source, noise) {
  const mat = source.clone();
  mat.side = T.DoubleSide;
  mat.roughness = 0.79;
  mat.metalness = 0.23;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.corrosion = { value: noise };
    const vary = "varying vec3 localP, localN;\n";
    shader.vertexShader =
      vary +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nlocalP=position;localN=normal;",
      );
    shader.fragmentShader =
      vary +
      "uniform sampler2D corrosion;\n" +
      shader.fragmentShader.replace(
        "#include <color_fragment>",
        `#include <color_fragment>
 vec3 p=localP;vec3 weights=pow(abs(normalize(localN)),vec3(5.));weights/=max(.0001,dot(weights,vec3(1.)));
 float rust=dot(weights,vec3(texture2D(corrosion,p.zy*.14).r,texture2D(corrosion,p.xz*.14).r,texture2D(corrosion,p.xy*.14).r));
 float grain=texture2D(corrosion,(p.xz+p.y*.73)*2.7).r;
 float seams=1.-smoothstep(.002,.014,abs(fract(p.z*.64)-.5));
 float age=rust*.8+grain*.2+.07*seams;
 vec3 paint=diffuseColor.rgb*vec3(.83,.77,.66);
 vec3 oxide=mix(vec3(.32,.112,.035),vec3(.082,.038,.018),smoothstep(.62,.85,age));
 float exposed=smoothstep(.565,.635,age)*smoothstep(.015,.13,max(paint.r,paint.g));
 diffuseColor.rgb=mix(paint,oxide,exposed)*(.67+.48*grain)*(1.-seams*.32);
 diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.27,.171,.085),.44*(1.-smoothstep(-1.6,.27,p.y)));`,
      );
  };
  return mat;
}
export async function aircraft(scene, renderer) {
  const loader = new GLTFLoader(),
    noise = patina();
  await Promise.all(
    wrecks.map(async ([name, x, y, z, yaw, pitch, bank]) => {
      const { scene: plane } = await loader.loadAsync(`/aircraft/${name}.glb`);
      plane.position.set(x, y, z);
      plane.rotation.set(pitch, yaw, bank, "YXZ");
      const materials = new Map();
      plane.traverse((o) => {
        if (o.name === "gear") o.visible = false;
        if (!o.isMesh) return;
        if (!materials.has(o.material))
          materials.set(o.material, weather(o.material, noise));
        o.material = materials.get(o.material);
        o.castShadow = o.receiveShadow = true;
      });
      scene.add(plane);
    }),
  );
  renderer.shadowMap.needsUpdate = true;
}
