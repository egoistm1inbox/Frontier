import { T, scene, grid, camera, controls, r, node } from "../stage.js?v=45";
import { createSharkMaterials } from "./SharkMaterials.js";
import { buildSharkBotRig } from "./SharkRigAndSwim.js";
import { createSharkReefMaze, SEABED_Y } from "./SharkReefMaze.js";
import { createUnderwaterVehicleConvoy } from "./SharkVehicles.js";
import { createSharkWolfpack } from "./SharkPackAI.js";
const materials = createSharkMaterials();
const solo = buildSharkBotRig(materials, { scale: 1 });
scene.add(solo.root);
solo.root.scale.multiplyScalar(0.41);
// Keep simulation coordinates in metres, moving the assembly over the lab grid.
const rig = node(scene),
  scale = 0.128;
rig.scale.setScalar(scale);
const maze = createSharkReefMaze({
  boulder: new T.MeshStandardMaterial({ color: 0xab9275 }),
  canyonWall: new T.MeshStandardMaterial({ color: 0xc6ad8e }),
});
const convoy = createUnderwaterVehicleConvoy(maze);
const pack = createSharkWolfpack(materials, maze, convoy);
function roverLights(on) {
  convoy.root.traverse((o) => {
    if (o.isSpotLight || o.name === "RoverBeam") o.visible = on;
  });
}
roverLights(false);
rig.add(maze.root, convoy.root, pack.root);
const names = [
  "Cruise",
  "Sprint",
  "Scan",
  "Turn",
  "Stealth",
  "Pack hunt",
  "Drive rover",
];
let mode = 0,
  t = 0,
  run = true,
  rate = 1,
  last = performance.now(),
  lights = false;
function button(text, action) {
  const b = document.createElement("button");
  b.textContent = text;
  b.onclick = action;
  buttons.append(b);
  return b;
}
function view(top = false) {
  const v = rig.visible
    ? [1.58, 2.47, -3.76]
    : mode === 3
      ? [3.3, 4, 4.6]
      : [3.3, 1.44, 1.83];
  controls.target.set(0, rig.visible ? 0.42 : 0.69, 0);
  camera.position
    .set(...(top ? [0, rig.visible ? 8 : 5, 0.001] : v))
    .multiplyScalar(Math.max(1, 1.45 / camera.aspect))
    .add(controls.target);
  controls.update();
}
function reset() {
  maze.reset();
  convoy.reset();
  pack.reset();
  t = 0;
}
function choose(i) {
  mode = i;
  t = 0;
  run = true;
  play.textContent = "Ⅱ Pause";
  rig.visible = i === 5 || i === 6;
  solo.root.visible = i < 5;
  convoy.setPlayerControl(i === 6);
  seek.hidden = rig.visible;
  solo.state.mode =
    ["cruise", "sprint", "electroScan", "circleHunt", "stealth"][i] || "cruise";
  solo.root.position.set(0, 0.72, 0);
  solo.root.rotation.set(0, 0, 0);
  grid.position.z = 0;
  [...buttons.children].forEach((b, j) => b.classList.toggle("on", i === j));
  if (i === 3) step(0, 0);
  view();
}
names.forEach((name, i) => button(name, () => choose(i)));
button("Overhead", () => view(true));
button("Perspective", () => view());
const lamp = button("Lights", () => {
  lights = !lights;
  roverLights(lights);
  lamp.classList.toggle("on", lights);
  solo.setHeadlightsEnabled(lights);
  pack.setHeadlightsEnabled(lights);
});
solo.setHeadlightsEnabled(false);
pack.setHeadlightsEnabled(false);
button("Reset", () => {
  reset();
  choose(mode);
});
play.onclick = () => {
  run = !run;
  play.textContent = run ? "Ⅱ Pause" : "▶ Play";
};
speed.onclick = () => {
  rate = rate === 1 ? 0.25 : 1;
  speed.textContent = rate + "×";
};
seek.oninput = () => {
  if (run) play.click();
  t = seek.value / 100;
  solo.state.phase = 0;
  solo.state.time = 0;
  if (t === 0) step(0, 0);
  for (let u = 0; u < t; u += 0.016) step(Math.min(0.016, t - u), u);
};
function step(dt, time) {
  if (rig.visible) {
    const lead = convoy.vehicles[0];
    // Keep the contact step short even on slow frames.
    for(let left=dt;left>0;left-=1/90){
      const sub=Math.min(left,1/90);
      maze.updateStream(lead.pos.z);
      convoy.update(sub,1);
      pack.update(sub,1);
    }
    rig.position.set(
      -lead.pos.x * scale,
      -SEABED_Y * scale,
      -lead.pos.z * scale,
    );
    grid.position.z = rig.position.z % 0.4;
  } else if (mode === 3) {
    const a = (time * Math.PI) / 3;
    solo.root.position.set(
      1.5 * Math.cos(a),
      0.74 + 0.11 * Math.sin(2 * a),
      -1.5 * Math.sin(a),
    );
    // +Z is the nose; align it with the derivative of (cos a, -sin a).
    solo.root.rotation.y = a + Math.PI;
    solo.update(dt, { speed: 7.8, yawRate: Math.PI / 3, pitchAngle: 0 });
  } else solo.update(dt);
}
choose(0);
r.setAnimationLoop((now) => {
  const dt = Math.min(0.075, (now - last) * 0.001) * rate;
  last = now;
  if (run) {
    t += dt;
    if (!rig.visible) t %= 6;
    step(dt, t);
    seek.value = t * 100;
  }
  state.textContent =
    names[mode].toUpperCase() +
    " / " +
    (rig.visible
      ? Math.round(convoy.vehicles[0].fuel) +
        "% FUEL" +
        (mode === 6 ? " · WASD / SHIFT" : "")
      : t.toFixed(2) + " S");
  controls.update();
  r.render(scene, camera);
});
