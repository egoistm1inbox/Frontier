import {
  T as THREE,
  V,
  node,
  scene,
  camera,
  controls,
  r,
  grid,
} from "../stage.js?v=48";
import { createMosquitoMaterials } from "./MosquitoMaterials.js";
import { buildMosquitoRig } from "./MosquitoRigAndFlight.js";
import { createMosquitoSquadron } from "./MosquitoSwarmAI.js";
import { createTargetExpeditionRover } from "./MosquitoVehicle.js";
const clamp = THREE.MathUtils.clamp,
  highwayWorld = node(scene),
  soloStage = node(scene);
const mosquitoMaterials = createMosquitoMaterials();

let squadron = null;
const rover = createTargetExpeditionRover(() => {
  if (squadron) squadron.shakeAllOff();
});
highwayWorld.add(rover.root);

squadron = createMosquitoSquadron(mosquitoMaterials, rover);
highwayWorld.add(squadron.root);
function soloFlatSampler(p, outPos, outNorm) {
  outPos.set(p.x, 0.0, p.z);
  outNorm.set(0, 1, 0);
}
const soloPortRing = new THREE.Mesh(
  new THREE.CylinderGeometry(0.24, 0.28, 0.08, 16),
  new THREE.MeshStandardMaterial({
    color: 0xff8c1a,
    emissive: 0xd95f02,
    emissiveIntensity: 0.8,
    roughness: 0.25,
  }),
);
soloPortRing.position.set(0, 0.03, 0.64);
soloStage.add(soloPortRing);

const soloMosquito = buildMosquitoRig(mosquitoMaterials, { scale: 1.0 });
soloStage.add(soloMosquito.root);
const labels = ["Flight", "Walk", "Landing", "Siphon", "Swarm", "Drive rover"];
const durations = [(2 * Math.PI) / 0.42, 8, 10.5, 3 / 0.14];
let mode = 2,
  run = true,
  timeScale = 1,
  simTime = 0,
  last = performance.now();
function solo(dt) {
  const t = simTime;
  if (mode === 1) {
    soloMosquito.root.position.set(0, 0, (t - 4) * 0.78);
    soloMosquito.root.rotation.set(0, 0, 0);
    soloMosquito.update(dt, {
      mode: "walking",
      walkSpeed: 0.78,
      tankFill: 0.15,
      liquidType: "FUEL_DEPOT",
      surfaceSampler: soloFlatSampler,
      timeScale,
    });
    soloStage.position.z = -soloMosquito.root.position.z;
    grid.position.z = soloStage.position.z % 0.4;
  } else if (mode === 0) {
    // Slow, graceful, wide buoyant figure-8 glide with sleek straight free-floating flight legs!
    const t = simTime * 0.42;
    const px = Math.sin(t) * 1.45;
    const py = 1.55 + Math.sin(t * 1.7) * 0.22;
    const pz = Math.sin(t * 2.0) * 0.65;
    const vx = Math.cos(t) * 1.45 * 0.42;
    const vy = Math.cos(t * 1.7) * 0.22 * 0.71;
    const vz = Math.cos(t * 2.0) * 0.65 * 0.84;

    soloMosquito.root.position.set(px, py, pz);
    soloMosquito.root.rotation.set(0, Math.atan2(vx, vz + 1.8) * 0.65, 0);
    soloMosquito.update(dt, {
      mode: "flight",
      speedRatio: 0.42,
      pitch: clamp(vz * 0.06, -0.08, 0.08),
      roll: clamp(-vx * 0.12, -0.14, 0.14),
      airFwd: 2.0 + vz * 1.6,
      airLat: vx * 2.2,
      airUp: vy * 2.0,
      tankFill: 0.25,
      liquidType: "FUEL_DEPOT",
      timeScale,
    });
  } else if (mode === 2) {
    if (t < 2.6) {
      const p = t / 2.6;
      const descP = Math.min(1, p / 0.56);
      const easeP = 1 - Math.pow(1 - descP, 2.0);
      const curY = (1 - easeP) * 1.75;
      soloMosquito.root.position.set(0, curY, -1.15 - 0.65 * (1 - easeP));
      soloMosquito.root.rotation.set(0, 0, 0);
      soloMosquito.update(dt, {
        mode: "landing",
        landingProg: p,
        groundClearance: Math.max(0, curY),
        airFwd: 1.2 * (1 - descP),
        airLat: 0,
        airUp: -1.1 * (1 - descP),
        tankFill: 0.08,
        liquidType: "FUEL_DEPOT",
        timeScale,
      });
    } else if (t < 5.6) {
      const p = (t - 2.6) / 3.0;
      soloMosquito.root.position.set(0, 0, -1.15 + p * 1.15);
      soloMosquito.root.rotation.set(0, 0, 0);
      soloMosquito.update(dt, {
        mode: "walking",
        walkSpeed: 0.55,
        tankFill: 0.08,
        liquidType: "FUEL_DEPOT",
        surfaceSampler: soloFlatSampler,
        timeScale,
      });
    } else if (t < 8.8) {
      const p = (t - 5.6) / 3.2;
      soloMosquito.root.position.set(0, 0, 0);
      soloMosquito.root.rotation.set(0, 0, 0);
      soloMosquito.update(dt, {
        mode: "siphoning",
        tankFill: 0.08 + p * 0.92,
        liquidType: "FUEL_DEPOT",
        surfaceSampler: soloFlatSampler,
        timeScale,
      });
    } else {
      const p = (t - 8.8) / 1.7;
      soloMosquito.root.position.set(0, p * p * 2.1, p * 0.45);
      soloMosquito.root.rotation.set(0, 0, 0);
      soloMosquito.update(dt, {
        mode: "takeoff",
        speedRatio: 0.9,
        pitch: -0.18,
        tankFill: 1.0,
        liquidType: "FUEL_DEPOT",
        timeScale,
      });
    }
  } else {
    const cycle = (simTime * 0.14) % 3.0;
    const liqKey =
      cycle < 1.0 ? "FUEL_DEPOT" : cycle < 2.0 ? "WATER_SUPPLY" : "HOOD";
    const fill = cycle % 1.0;
    const colHex =
      liqKey === "FUEL_DEPOT"
        ? 0xff8c1a
        : liqKey === "WATER_SUPPLY"
          ? 0x22d3ee
          : 0x84cc16;
    soloPortRing.material.color.setHex(colHex);
    soloPortRing.material.emissive.setHex(colHex);

    soloMosquito.root.position.set(0, 0, 0);
    soloMosquito.root.rotation.set(0, 0, 0);
    soloMosquito.update(dt, {
      mode: "siphoning",
      tankFill: fill,
      liquidType: liqKey,
      surfaceSampler: soloFlatSampler,
      timeScale,
    });
  }
}
function worldStep(dt, shake = false) {
  // Run the imported surface queries at their native scale before recentering on the lab grid.
  highwayWorld.position.setScalar(0);
  highwayWorld.scale.setScalar(1);
  highwayWorld.updateMatrixWorld(true);
  if (shake) rover.triggerShakeOff();
  else {
    rover.update(dt, simTime);
    squadron.update(dt, simTime, timeScale);
  }
  highwayWorld.scale.setScalar(0.32);
  highwayWorld.position.copy(rover.state.pos).multiplyScalar(-0.32);
  grid.position.set(
    highwayWorld.position.x % 0.4,
    0.008,
    highwayWorld.position.z % 0.4,
  );
}
function view(top = false) {
  const v = [
    [4.7, 1.8, 4.8],
    [3.65, 1.26, 1.9],
    [4.46, 1.77, 3.3],
    [3.27, 0.96, 1.87],
    [3.54, 2.69, -3.66],
    [2.67, 1.92, -3.36],
  ][mode];
  controls.target.set(
    0,
    [2.02, 0.54, 1.28, 0.54, 0.76, 0.62][mode],
    mode === 2 ? -0.55 : 0,
  );
  camera.position
    .set(...(top ? [0, 6.8, 0.01] : v))
    .multiplyScalar(Math.max(1, 1.48 / camera.aspect))
    .add(controls.target);
  controls.update();
}
function btn(label, fn) {
  const b = document.createElement("button");
  b.textContent = label;
  b.onclick = fn;
  buttons.append(b);
  return b;
}
function select(i) {
  mode = i;
  run = true;
  simTime = 0;
  play.textContent = "Ⅱ Pause";
  const live = i >= 4;
  soloStage.visible = !live;
  highwayWorld.visible = live;
  soloStage.position.z = 0;
  grid.position.set(0, 0.008, 0);
  soloPortRing.visible = i === 2 || i === 3;
  soloPortRing.material.color.setHex(0xff8c1a);
  soloPortRing.material.emissive.setHex(0xd95f02);
  rover.state.playerControl = i === 5;
  seek.hidden = live;
  shake.hidden = refill.hidden = !live;
  seek.max = Math.round(100 * (durations[i] || 6));
  soloMosquito.resetFootPlants();
  if (live) {
    squadron.reset();
    worldStep(0.001);
  } else solo(0.001);
  [...buttons.children].forEach((b, j) => b.classList.toggle("on", i === j));
  view();
}
labels.forEach((l, i) => btn(l, () => select(i)));
const shake = btn("Shake off", () => {
    if (run && mode >= 4 && rover.state.shakeCooldown <= 0) worldStep(0, true);
  }),
  refill = btn("Refill", () => rover.refillAll());
window.addEventListener("keydown", (e) => {
  if (mode >= 4 && e.code === "Space") {
    e.preventDefault();
    if (!e.repeat) shake.click();
  }
});
btn("Overhead", () => view(true));
btn("Perspective", () => view());
play.onclick = () => {
  run = !run;
  play.textContent = run ? "Ⅱ Pause" : "▶ Play";
};
speed.onclick = () => {
  timeScale = timeScale === 1 ? 0.25 : 1;
  speed.textContent = timeScale + "×";
};
seek.oninput = () => {
  if (run) play.click();
  simTime = seek.value / 100;
  soloMosquito.resetFootPlants();
  solo(0.016);
};
select(2);
r.setAnimationLoop((now) => {
  const dt = Math.min(0.065, (now - last) / 1000) * timeScale;
  last = now;
  if (run) {
    simTime += dt;
    if (mode >= 4) worldStep(dt);
    else {
      if (simTime >= durations[mode]) {
        simTime %= durations[mode];
        soloMosquito.resetFootPlants();
      }
      solo(dt);
      seek.value = simTime * 100;
    }
  }
  state.textContent =
    mode >= 4
      ? `${mode === 5 ? "WASD · " : ""}${squadron.stats.currentlyLanded} LANDED · ${squadron.stats.currentlySiphoning} DRAINING`
      : `${labels[mode].toUpperCase()} / ${simTime.toFixed(2)} S`;
  controls.update();
  r.render(scene, camera);
});
