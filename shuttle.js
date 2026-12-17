import * as T from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import "@fontsource/barlow-condensed/700.css";
const renderer = new T.WebGLRenderer({ antialias: true, alpha: true }),
  scene = new T.Scene(),
  cam = new T.PerspectiveCamera(14, 1, 1.5, 900);
document.body.append(renderer.domElement);
renderer.toneMapping = T.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false;
const controls = new OrbitControls(cam, renderer.domElement);
controls.minDistance = 2;
controls.maxDistance = 530;
controls.maxPolarAngle = 1.67;
controls.autoRotateSpeed = 1.4;
const env = new RoomEnvironment(),
  gen = new T.PMREMGenerator(renderer);
scene.environment = gen.fromScene(env, 0.04).texture;
scene.environmentIntensity = 0.25;
env.dispose();
gen.dispose();
function light(x, y, z, c, p) {
  const l = new T.DirectionalLight(c, p);
  l.position.set(x, y, z);
  scene.add(l);
  return l;
}
const key = light(5, 10, 6, 0xfff2e2, 1.42);
key.castShadow = true;
key.shadow.mapSize.set(2048, 2048);
key.shadow.normalBias = 0.012;
light(-6, 6, -5, 0xfff6ee, 0.75);
light(-5, 1, 2, 0xb2b4c5, 0.19);
key.position.set(70, 93, 42);
key.target.position.y = 25;
scene.add(key.target);
Object.assign(key.shadow.camera, {
  left: -34,
  right: 34,
  bottom: -34,
  top: 34,
});
key.shadow.camera.updateProjectionMatrix();
const buttons = [...document.querySelectorAll("button")],
  materials = new Set();
const gantry = [];
let dirty = true,
  view = 0;
function preset(i) {
  view = i;
  const scale = Math.max(1, 0.62 / cam.aspect);
  controls.target.set(0, i === 4 ? 35 : 26, 0);
  cam.position
    .set(
      ...[
        [0, 26, 262],
        [146, 53, 199],
        [251, 27, 0],
        [0, 26, -250],
        [19, 36, 55],
      ][i],
    )
    .sub(controls.target)
    .multiplyScalar(scale)
    .add(controls.target);
  buttons.slice(0, 5).forEach((b, j) => b.classList.toggle("on", j === i));
  controls.update();
  dirty = true;
}
buttons.forEach(
  (b, i) =>
    (b.onclick = () => {
      if (i < 5) return preset(i);
      const active = b.classList.toggle("on");
      if (i === 7) gantry.forEach((o) => (o.visible = !active));
      else if (i === 5) controls.autoRotate = active;
      else materials.forEach((m) => (m.wireframe = active));
      dirty = true;
    }),
);
controls.addEventListener("change", () => (dirty = true));
onresize = () => {
  renderer.setPixelRatio(Math.min(2, devicePixelRatio));
  renderer.setSize(innerWidth, innerHeight);
  cam.aspect = innerWidth / innerHeight;
  cam.updateProjectionMatrix();
  preset(view);
};
onresize();
const status = document.querySelector("#status");
new GLTFLoader().load(
  "/shuttle.glb",
  ({ scene: model }) => {
    model.traverse((o) => {
      if (o.isMesh) {
        if (o.name.startsWith("Gantry")) {
          gantry.push(o);
          o.castShadow = false;
          return;
        }
        o.castShadow = o.receiveShadow = true;
        materials.add(o.material);
        o.material.wireframe = buttons[6].classList.contains("on");
      }
    });
    scene.add(model);
    renderer.shadowMap.needsUpdate = dirty = true;
    status.hidden = true;
  },
  undefined,
  () => (status.textContent = "MESH UNAVAILABLE · RELOAD"),
);
renderer.setAnimationLoop(() => {
  controls.update();
  if (dirty) {
    renderer.render(scene, cam);
    dirty = false;
  }
});
