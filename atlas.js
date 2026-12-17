import * as T from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import "@fontsource/barlow-condensed/700.css";
const renderer = new T.WebGLRenderer({ antialias: true, alpha: true }),
  scene = new T.Scene(),
  cam = new T.PerspectiveCamera(34, 1, 0.1, 100);
document.body.append(renderer.domElement);
renderer.toneMapping = T.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false;
const controls = new OrbitControls(cam, renderer.domElement);
controls.minDistance = 2;
controls.maxDistance = 36;
controls.maxPolarAngle = 1.67;
controls.autoRotateSpeed = 1.4;
const env = new RoomEnvironment(),
  gen = new T.PMREMGenerator(renderer);
scene.environment = gen.fromScene(env, 0.04).texture;
scene.environmentIntensity = 0.58;
env.dispose();
gen.dispose();
function light(x, y, z, c, p) {
  const l = new T.DirectionalLight(c, p);
  l.position.set(x, y, z);
  scene.add(l);
  return l;
}
const key = light(5, 10, 6, 0xe5f8ff, 3);
key.castShadow = true;
key.shadow.mapSize.set(2048, 2048);
key.shadow.normalBias = 0.012;
light(-6, 6, -5, 0x72d7ff, 5);
light(-5, 1, 2, 0xff8052, 1.5);
const floor = new T.Mesh(
  new T.CircleGeometry(5.4, 96),
  new T.MeshStandardMaterial({ color: 0x202f3b, roughness: 0.73 }),
);
floor.rotation.x = -Math.PI / 2;
floor.position.y = -0.03;
floor.receiveShadow = true;
scene.add(floor);
for (const radius of [4.9, 5.05]) {
  const rim = new T.Mesh(
    new T.RingGeometry(radius, radius + 0.014, 128),
    new T.MeshBasicMaterial({ color: 0x648894 }),
  );
  rim.rotation.x = -Math.PI / 2;
  rim.position.y = -0.025;
  scene.add(rim);
}
const buttons = [...document.querySelectorAll("button")],
  materials = new Set();
let dirty = true,
  view = 0;
function preset(i) {
  view = i;
  const scale = Math.max(1, 1.01 / cam.aspect);
  controls.target.set(0, i === 4 ? 5.25 : 3.43, 0);
  cam.position
    .set(
      ...[
        [8, 5.8, 13],
        [0, 3.43, 15],
        [15, 3.43, 0],
        [0, 4, -15],
        [4.2, 6.2, 5],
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
      if (i === 5) controls.autoRotate = active;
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
  "/atlas.glb",
  ({ scene: model }) => {
    model.traverse((o) => {
      if (o.isMesh) {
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
