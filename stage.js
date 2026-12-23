import * as T from "three";
import { OrbitControls } from "./node_modules/three/examples/jsm/controls/OrbitControls.js";
const [data, palette] =
    ["rex","snake","sharks","mosquito","hippo","bison"].includes(document.body.dataset.bot)
      ? [{}, {}]
      : await (
          await fetch(
            document.body.dataset.bot === "eagle"
              ? "eagle.json"
              : document.body.dataset.bot === "scorpion"
                ? "bot.json"
                : "crab.json?v=16",
          )
        ).json(),
  scene = new T.Scene(),
  camera = new T.PerspectiveCamera(36, 1, 0.01, 60),
  r = new T.WebGLRenderer({ antialias: true }),
  V = T.Vector3;
document.body.prepend(r.domElement);
r.shadowMap.enabled = true;
r.shadowMap.type = T.PCFShadowMap;
r.setPixelRatio(Math.min(devicePixelRatio, 2));
scene.background = new T.Color(0xe9dfcf);
scene.fog = new T.FogExp2(0xe9dfcf, 0.105);
const controls = new OrbitControls(camera, r.domElement);
controls.maxPolarAngle = 1.54;
controls.target.set(-0.12, 0.65, 0);
controls.enableDamping = true;
onresize = () => {
  camera.aspect = innerWidth / innerHeight;
  if (document.body.dataset.bot !== "bison") {
    camera.position
      .set(2.55, 2.15, 4.55)
      .multiplyScalar(Math.max(1, 1.15 / camera.aspect));
  }
  camera.updateProjectionMatrix();
  r.setSize(innerWidth, innerHeight);
};
onresize();
const sun = new T.DirectionalLight(0xffedd0, 2.1);
sun.position.set(3, 6, -4);
sun.castShadow = true;
const size = document.body.dataset.bot === "eagle" ? 768 : 2048;
sun.shadow.mapSize.set(size, size);
sun.shadow.normalBias = 0.003;
scene.add(sun, new T.HemisphereLight(0xfffaff, 0xd5b695, 1.65));
function node(p, x = 0, y = 0, z = 0, o = new T.Group()) {
  p.add(o);
  o.position.set(x, y, z);
  return o;
}
function part(p, x, y, z, g, c) {
  let m = node(
    p,
    x,
    y,
    z,
    new T.Mesh(g, new T.MeshStandardMaterial({ color: c, flatShading: true })),
  );
  m.castShadow = true;
  return m;
}
const box = (p, x, y, z, a, b, c, col) =>
    part(p, x, y, z, new T.BoxGeometry(a, b, c), col),
  dark = 0x25272a;
let floor = box(scene, 0, -0.052, 0, 60, 0.1, 60, 0xdab98d);
const sandCutout = { value: new T.Vector2() };
function clipFloor(shader) {
  shader.uniforms.sandCutout = sandCutout;
  shader.fragmentShader =
    "uniform vec2 sandCutout;\n" +
    shader.fragmentShader.replace(
      "#include <clipping_planes_fragment>",
      `#include <clipping_planes_fragment>
 vec3 groundPoint=(vec4(-vViewPosition,1.)*viewMatrix).xyz;
 vec3 worldGround=cameraPosition+groundPoint;
 if(sandCutout.y>.5 && abs(worldGround.x-sandCutout.x)<2.29 && abs(worldGround.z)<1.79)discard;`,
    );
}
floor.material.onBeforeCompile = clipFloor;
floor.receiveShadow = true;
floor.castShadow = false;
let grid = new T.GridHelper(40, 100, 0x896d51, 0xa48766);
scene.add(grid);
grid.material.transparent = true;
grid.position.y = 0.008;
grid.material.opacity = 0.85;

export {
  T,
  scene,
  camera,
  r,
  V,
  controls,
  node,
  part,
  box,
  dark,
  grid,
  sandCutout,
  data,
  palette,
};
