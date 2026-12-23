import * as T from "three";
const V = T.Vector3,
  scene = new T.Scene(),
  camera = new T.PerspectiveCamera(60, 1, 0.15, 650),
  r = new T.WebGLRenderer({ antialias: true }),
  { sin, cos, PI } = Math;
document.body.append(r.domElement);
import { Sky } from "three/addons/objects/Sky.js";
const sky = new Sky(),
  atmos = sky.material.uniforms;
sky.scale.setScalar(340);
scene.add(sky);
atmos.sunPosition.value.set(0.46, 0.23, -1);
atmos.turbidity.value = 6;
atmos.rayleigh.value = 2.4;
atmos.cloudScale.value = 0.00075;
atmos.cloudCoverage.value = 0.49;
scene.fog = new T.FogExp2(0xffbd79, 0.009);
onresize = () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  r.setSize(innerWidth, innerHeight);
  r.setPixelRatio(Math.min(devicePixelRatio, 1.25));
};
onresize();
scene.add(new T.HemisphereLight(0xffe5ce, 0xad6440, 1.65));
let sun = new T.DirectionalLight(0xffda99, 3);
sun.position.copy(atmos.sunPosition.value);
scene.add(sun);
function mesh(g, c, parent = scene, x = 0, y = 0, z = 0) {
  let m = new T.Mesh(
    g,
    c.isMaterial
      ? c
      : new T.MeshStandardMaterial({ color: c, flatShading: true }),
  );
  parent.add(m);
  m.position.set(x, y, z);
  return m;
}
const dark = 0x241f20,
  steel = 0x57473f,
  fire = new T.MeshBasicMaterial({ color: 0xff5806 }),
  gold = new T.MeshBasicMaterial({ color: 0xffed82 }),
  box = new T.BoxGeometry(),
  rock = new T.DodecahedronGeometry(1);
function part(p, c, x, y, z, w, h, d, g = box) {
  let m = mesh(g, c, p, x, y, z);
  m.scale.set(w, h, d);
  return m;
}
const height = (x, z) =>
  0.45 * sin(x * 0.14 + sin(z * 0.13) * 2) + 0.32 * sin(0.25 * z + 0.12 * x);
let sand = new T.PlaneGeometry(500, 500, 420, 420);
sand.rotateX(-PI / 2);
let pos = sand.attributes.position;
for (let i = 0; i < pos.count; i++) {
  let x = pos.getX(i),
    z = pos.getZ(i);
  pos.setY(
    i,
    height(x, z) +
      Math.max(0, Math.hypot(x, z) - 99) *
        0.08 *
        (1 + sin(x * 0.08 + z * 0.05)),
  );
}
sand.computeVertexNormals();
let mat = new T.MeshStandardMaterial({ color: 0xd68c52 });
mat.onBeforeCompile = (s) => {
  s.vertexShader =
    "varying vec3 vP;\n" +
    s.vertexShader.replace(
      "#include <begin_vertex>",
      "#include <begin_vertex>\nvP=position;",
    );
  s.fragmentShader =
    "varying vec3 vP;\n" +
    s.fragmentShader.replace(
      "#include <color_fragment>",
      "#include <color_fragment>\ndiffuseColor.rgb*=.94+.045*sin(vP.z*11.+vP.x*3.+sin(vP.x*1.3+vP.z)*2.)+.1*fract(sin(dot(floor(vP.xz*35.),vec2(12.9,78.2)))*43758.);",
    );
};
mesh(sand, mat);
for (let i = 0; i < 200; i++) {
  let a = i * 2.4,
    d = 128 + Math.random() * 65;
  part(
    scene,
    0x864933,
    d * cos(a),
    0,
    d * sin(a),
    7 + Math.random() * 15,
    4 + Math.random() ** 3 * 37,
    12,
    rock,
  );
}
let rim = mesh(new T.RingGeometry(92, 92.5, 180), fire);
rim.rotation.x = -PI / 2;
rim.position.y = 0.83;
import { vehicle } from "./vehicle.js";
const ship = vehicle();
scene.add(ship);
function shadow(size) {
  let m = mesh(
    new T.CircleGeometry(size, 24),
    new T.MeshBasicMaterial({
      color: 0x381506,
      transparent: true,
      opacity: 0.42,
    }),
  );
  m.rotation.x = -PI / 2;
  return m;
}
let shade = shadow(1.8);
const pack = [],
  N = 90,
  up = new V(0, 1, 0),
  axis = new V(0, 0, 1);
const lens = new T.MeshBasicMaterial({ color: 0xfffadc }),
  glass = new T.SphereGeometry(1, 16, 10);
const halo = document.createElement("canvas");
halo.width = halo.height = 64;
const ctx = halo.getContext("2d"),
  gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
gradient.addColorStop(0, "#ff440000");
gradient.addColorStop(0.26, "#ff490049");
gradient.addColorStop(1, "#ff710000");
ctx.fillStyle = gradient;
ctx.fillRect(0, 0, 64, 64);
const flare = new T.SpriteMaterial({
  map: new T.CanvasTexture(halo),
  blending: T.AdditiveBlending,
  depthWrite: false,
});
import { mouth, optics } from "./mouth.js?v=41";
function hunter(id) {
  let head = new T.Group();
  scene.add(head);
  const lamp = optics(head, flare);
  part(head, dark, 0, 0, -1, 3, 3, 1.25, rock);
  const jaws = mouth(head);
  let rings = new T.InstancedMesh(
      new T.CylinderGeometry(1, 0.89, 1, 12),
      new T.MeshStandardMaterial({ color: steel, flatShading: true }),
      N,
    ),
    spikes = new T.InstancedMesh(
      new T.ConeGeometry(0.5, 2, 5),
      rings.material,
      N * 4,
    );
  scene.add(rings, spikes);
  let path = Array.from({ length: N + 1 }, (_, i) => new V());
  pack.push({
    id,
    jaws,
    lamp,
    head,
    path,
    rings,
    spikes,
    dir: new V(0, 0, 1),
    dust: shadow(4),
  });
}
for (let i = 0; i < 5; i++) hunter(i);
const dummy = new T.Object3D();
function renderBody({ id, jaws, lamp, bite, path, head, rings, spikes, dust }) {
  const visible = id < 3 || inspect;
  head.visible = rings.visible = spikes.visible = dust.visible = visible;
  if (!visible) return;

  jaws(
    clock + id,
    bite,
    1 -
      T.MathUtils.smoothstep(
        inspect ? race.distance(path[0]) : path[0].distanceTo(player),
        5,
        19,
      ),
  );
  head.position.copy(path[0]);
  head.lookAt(path[0].clone().multiplyScalar(2).sub(path[1]));
  const target = inspect ? race.nearest(path[0]) : player;
  const local = target && head.worldToLocal(target.clone());
  const lock =
    local && local.z > 2
      ? 1 - T.MathUtils.smoothstep(local.length(), 14, 37)
      : 0;
  for (const { pod, beam, glow, sign } of lamp) {
    const open = T.MathUtils.smoothstep(bite || 0, 0, 0.18);
    pod.position.set(sign * (1.65 + 0.42 * open), -0.47, 3.48);
    lamp.eye.position.set(0, 0, 1.37 - 2.2 * open);
    const scan = new V(
      8 * sin(clock * 1.3 + id) + pod.position.x * 0.5,
      -3 + 2 * sin(clock * 2 + id) + pod.position.y * 0.5,
      20,
    );
    if (lock) scan.lerp(local, lock);
    scan.sub(pod.position);
    pod.rotation.order = "YXZ";
    pod.rotation.y = T.MathUtils.clamp(Math.atan2(scan.x, scan.z), -0.22, 0.22);
    pod.rotation.x = T.MathUtils.clamp(
      -Math.atan2(scan.y, Math.hypot(scan.x, scan.z)),
      -0.23,
      0.23,
    );
    if (sign === 1) lamp.eye.rotation.copy(pod.rotation);
    const power = 1 + lock * 0.85 + (bite > 0 ? 0.55 : 0);
    beam.intensity =
      (3150 / lamp.length) * power * T.MathUtils.smoothstep(path[0].y, -3, 0);
    glow.scale.setScalar(1.25 + 0.22 * power);
  }
  let side = new V(1, 0, 0),
    low = 100;
  for (let i = 0; i < N; i++) {
    let p = path[i],
      v = p.clone().sub(path[i + 1]),
      d = v.length(),
      w = 2.74 * (1 - 0.83 * (i / N) ** 3);
    v.normalize();
    side.addScaledVector(v, -side.dot(v)).normalize();
    let cross = new V().crossVectors(v, side);
    dummy.position.lerpVectors(p, path[i + 1], 0.5);
    dummy.quaternion.setFromUnitVectors(up, v);
    dummy.scale.set(w, d + 1.35, w);
    dummy.updateMatrix();
    rings.setMatrixAt(i, dummy.matrix);
    for (let j = 0; j < 4; j++) {
      let a = (j * PI) / 2 + 0.4,
        n = side.clone().multiplyScalar(cos(a)).addScaledVector(cross, sin(a));
      dummy.position.copy(p).addScaledVector(n, w);
      dummy.quaternion.setFromUnitVectors(
        up,
        n.addScaledVector(v, -1.3).normalize(),
      );
      dummy.scale.setScalar(w * 0.44);
      dummy.updateMatrix();
      spikes.setMatrixAt(i * 4 + j, dummy.matrix);
    }
    if (Math.abs(p.y) < low) {
      low = Math.abs(p.y);
      dust.position.set(p.x, height(p.x, p.z) + 0.12, p.z);
    }
  }
  if (low > 4) dust.position.y = -30;
  rings.instanceMatrix.needsUpdate = spikes.instanceMatrix.needsUpdate = true;
  rings.frustumCulled = spikes.frustumCulled = false;
}
import { convoy } from "./convoy.js";
const race = convoy(scene, ship, height, pack, rock, fire);
// Frontier-1, arena/e1101fff-frontier-1: convoy inspection mode.
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { excavation } from "./sand.js?v=40";
const inspect = true,
  player = ship.position,
  vel = new V();
let clock = 0,
  t = 0;
ship.visible = rim.visible = shade.visible = false;
race.group.visible = true;
function tick(dt) {
  t += dt;
  if (inspect) race.update(dt);
  let warning = "";
  for (let h of pack) {
    if (h.id === 4 || (!inspect && h.id >= 3)) continue;
    let { id, path, dir } = h,
      p = path[0],
      phase = (t + id * 5) % 15,
      angle = t * 0.52 + (id * 2 * PI) / 3,
      goal = player.clone().addScaledVector(vel, 0.78),
      speed = 14;
    if (inspect) ({ goal, speed } = race.hunt(h, t));
    let aim = goal.clone().sub(p).normalize(),
      ahead = p.clone().addScaledVector(dir, 9);
    if (inspect) race.avoid(aim, ahead);
    if (Math.hypot(ahead.x, ahead.z) > 90)
      aim.add(new V(-ahead.x, 0, -ahead.z).normalize().multiplyScalar(3));
    for (let other of pack.slice(0, inspect ? 5 : 3))
      for (let j = other === h ? 18 : 0; j < N; j += 3) {
        let away = ahead.clone().sub(other.path[j]),
          d = away.length();
        if (d < 10) aim.addScaledVector(away.normalize(), (10 - d) * 0.15);
      }
    let q = new T.Quaternion().setFromUnitVectors(axis, dir),
      target = new T.Quaternion().setFromUnitVectors(axis, aim.normalize());
    q.rotateTowards(target, dt * 2.45);
    dir.copy(axis).applyQuaternion(q);
    let next = p.clone().addScaledVector(dir, speed * dt);
    for (let other of pack.slice(0, inspect ? 5 : 3))
      if (other !== h)
        for (let point of other.path) {
          let delta = next.clone().sub(point);
          if (delta.length() < 6.4)
            next.copy(point).addScaledVector(delta.normalize(), 6.4);
        }
    let dist = Math.hypot(next.x, next.z);
    if (dist > 100) {
      next.x *= 100 / dist;
      next.z *= 100 / dist;
    }
    p.copy(next);
    for (let i = 1; i <= N; i++) {
      let point = path[i],
        prev = path[i - 1];
      point.sub(prev).normalize().multiplyScalar(0.94).add(prev);
    }
  }
}
const controls = new OrbitControls(camera, r.domElement);
controls.maxPolarAngle = 1.51;
controls.minDistance = 9;
controls.maxDistance = 155;
const sandFX = excavation(scene, mat, race.road.material, height);
let follow = "Breach",
  paused = false,
  rate = 1,
  last = performance.now();
function focus() {
  if (follow === "Arena") return new V();
  if (follow === "Convoy")
    return race.at(Math.max(...race.cars.map((c) => c.a)));
  const path = pack[follow === "Breach" ? 4 : 0].path;
  const p =
    follow === "Breach" ? path.reduce((a, b) => (a.y > b.y ? a : b)) : path[0];
  return new V(p.x, Math.max(2, p.y * 0.46), p.z);
}
function view() {
  controls.target.copy(focus());
  camera.position
    .copy(controls.target)
    .add(follow === "Arena" ? new V(0, 112, 86) : new V(24, 17, 21));
  controls.update();
}
function reset() {
  race.reset();
  t = clock = 0;
  sandFX.clear();
  for (let i = 0; i < 260 && pack[4].path[0].y < 5; i++) {
    tick(0.016);
    clock += 0.016;
  }
  sandFX.update(pack, 0.12);
  view();
}
reset();
const pauseButton=document.getElementById('pause');
function setPaused(value){
 paused=value;
 controls.minDistance=value?1:9;
 controls.maxPolarAngle=value?Math.PI:1.51;
 pauseButton.textContent=value?'▶ Resume':'Ⅱ Pause';
 document.querySelector('h2').textContent=value?'Leviathan · Paused':'Leviathan';
}
window.addEventListener('keydown',event=>{
 if(event.code==='Space'){event.preventDefault();if(!event.repeat)setPaused(!paused);}
});
for (const button of document.querySelectorAll("button"))
  button.onclick = () => {
    switch (button.id) {
      case "face": {
        const h = pack.reduce((a, b) =>
          a.head.position.y > b.head.position.y ? a : b,
        ).head;
        setPaused(true);
        controls.target.copy(h.localToWorld(new V(0, 0, 3)));
        camera.position.copy(
          h.localToWorld(new V(3, 2, Math.max(15, 15 / camera.aspect))),
        );

        camera.lookAt(controls.target);
        controls.update();
        break;
      }
      case "pause":
        setPaused(!paused);
        break;
      case "reset":
        reset();
        break;
      case "slow":
        rate = rate === 1 ? 0.3 : 1;
        button.textContent = rate + "×";
        break;
      default:
        follow = button.textContent;
        document.querySelector(".on").classList.remove("on");
        button.classList.add("on");
        view();
    }
  };
r.setAnimationLoop((now) => {
  const dt = paused ? 0 : Math.min(0.08, (now - last) / 1000) * rate;
  last = now;
  clock += dt;
  for (let left = dt; left > 0; left -= 0.016) tick(Math.min(0.016, left));
  for (const h of pack) {
    renderBody(h);
    h.dust.visible = false;
  }
  if(dt>0)sandFX.update(pack, dt);
  const shift = focus()
    .sub(controls.target)
    .multiplyScalar(1 - Math.exp(-dt * 4));
  controls.target.add(shift);
  camera.position.add(shift);
  if (controls.enabled) controls.update();
  r.render(scene, camera);
});
