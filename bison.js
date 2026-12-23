import { T, V, scene, camera, r, controls, grid } from './stage.js?v=65';
import { GAITS, footPose, legFlex, solveLeg, motionPose, groundSpeed, driveStep, steeringPose, transitionAlpha, alignGaitTime, swingOffsetWeight, settleFootPose, updateHoofContact } from './bisonMotion.js?v=65';
import { makeRig, resetRig, applyBodyPose, correctRestStance, correctRestNormals } from './bisonRig.js?v=65';
import { decodeWeights } from './bisonPaint.js?v=65';
import { SHAPE_NAMES, makeShapeKeys, muscleDrivers } from './bisonShapes.js?v=65';

const [binary, weightFile, color, normal, orm] = await Promise.all([
  fetch('bison.bin').then((response) => { if (!response.ok) throw Error('Bison geometry failed to load'); return response.arrayBuffer(); }),
  fetch('bison.weights?v=65').then((response) => { if (!response.ok) throw Error('Bison weight paint failed to load'); return response.arrayBuffer(); }),
  new T.TextureLoader().loadAsync('bison-color.jpg'),
  new T.TextureLoader().loadAsync('bison-normal.jpg'),
  new T.TextureLoader().loadAsync('bison-orm.jpg'),
]);
const [count, indexCount] = new Uint32Array(binary, 0, 2);
const geometry = new T.BufferGeometry();
const position = new Float32Array(binary, 8, count * 3);
const normals = new Float32Array(binary, 8 + count * 12, count * 3);
const uv = new Float32Array(binary, 8 + count * 24, count * 2);
const indices = new Uint32Array(binary, 8 + count * 32, indexCount);
const original = position.slice();
correctRestStance(position); correctRestNormals(original, position, normals, indices);
geometry.setAttribute('position', new T.BufferAttribute(position, 3));
geometry.setAttribute('normal', new T.BufferAttribute(normals, 3));
geometry.setAttribute('uv', new T.BufferAttribute(uv, 2));
geometry.setAttribute('uv1', new T.BufferAttribute(uv, 2));
geometry.setIndex(new T.BufferAttribute(indices, 1));
// The optimizer flips Blender UVs to match the packed image orientation (no GPU flip).
for (const texture of [color, normal, orm]) { texture.flipY = false; texture.anisotropy = Math.min(r.capabilities.getMaxAnisotropy(), 8); }
color.colorSpace = T.SRGBColorSpace;
const material = new T.MeshStandardMaterial({ map: color, normalMap: normal, normalScale: new T.Vector2(0.36, 0.36), roughnessMap: orm, roughness: 0.91, metalness: 0, aoMap: orm, aoMapIntensity: 0.65, side: T.DoubleSide });
const model = new T.Group(); model.name = 'American bison'; scene.add(model);
const rig = makeRig(T, model);
const skin = decodeWeights(weightFile, count, rig.bones.length);
geometry.setAttribute('skinIndex', new T.Uint16BufferAttribute(skin.indices, 4));
geometry.setAttribute('skinWeight', new T.Float32BufferAttribute(skin.weights, 4));
const shapes = makeShapeKeys(position, indices);
geometry.morphAttributes.position = shapes.map((shape) => new T.Float32BufferAttribute(shape.data, 3));
geometry.morphAttributes.normal = shapes.map((shape) => new T.Float32BufferAttribute(shape.normal, 3));
geometry.morphTargetsRelative = true;
const weightColors = new Float32Array(count * 3);
for (let j = 0; j < count; j++) {
  let red = 0, green = 0, blue = 0;
  for (let k = 0; k < 4; k++) {
    const name = rig.bones[skin.indices[j * 4 + k]].name, weight = skin.weights[j * 4 + k];
    let color = [0.25, 0.25, 0.25];
    if (name.includes('Upper')) color = [1, 0.12, 0.12];
    if (name.includes('Lower')) color = [0.12, 1, 0.12];
    if (name.includes('Ankle')) color = [0.12, 0.55, 1];
    if (name.includes('Foot')) color = [1, 1, 0.12];
    if (name === 'chest') color = [0.65, 0.15, 0.95];
    if (name === 'spine') color = [0.20, 0.85, 0.85];
    if (name === 'pelvis') color = [0.12, 0.60, 0.60];
    if (name === 'neck') color = [0.95, 0.55, 0.15];
    if (name === 'head') color = [0.95, 0.72, 0.55];
    if (name === 'root') color = [0.75, 0.75, 0.75];
    red += color[0] * weight; green += color[1] * weight; blue += color[2] * weight;
  }
  weightColors[j * 3] = red; weightColors[j * 3 + 1] = green; weightColors[j * 3 + 2] = blue;
}
geometry.setAttribute('color', new T.Float32BufferAttribute(weightColors, 3));
const weightMaterial = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0, side: T.DoubleSide });
const mesh = new T.SkinnedMesh(geometry, material); mesh.name = 'Drive Bison / textured mesh'; mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.morphTargetDictionary = Object.fromEntries(shapes.map((shape, i) => [shape.name, i])); mesh.morphTargetInfluences = new Array(SHAPE_NAMES.length).fill(0); model.add(mesh);
model.scale.setScalar(2.75); model.updateMatrixWorld(true); mesh.bind(rig.skeleton);

scene.background = new T.Color(0xe5d5b9); scene.fog.color.copy(scene.background); scene.fog.density = 0.055;
grid.material.opacity = 0.32;
r.toneMapping = T.ACESFilmicToneMapping; r.toneMappingExposure = 1.08;
for (const object of scene.children) if (object.isDirectionalLight) { object.position.set(-3, 6, 4); object.intensity = 2.45; object.shadow.mapSize.set(1024, 1024); }
const fill = new T.DirectionalLight(0xb5d9ff, 0.72); fill.position.set(3, 3, -4); scene.add(fill);

const shadowCanvas = document.createElement('canvas'); shadowCanvas.width = shadowCanvas.height = 96;
const shadowContext = shadowCanvas.getContext('2d'); const shadowGradient = shadowContext.createRadialGradient(48, 48, 3, 48, 48, 47);
shadowGradient.addColorStop(0, 'rgba(35,23,13,.62)'); shadowGradient.addColorStop(0.48, 'rgba(35,23,13,.24)'); shadowGradient.addColorStop(1, 'rgba(35,23,13,0)'); shadowContext.fillStyle = shadowGradient; shadowContext.fillRect(0, 0, 96, 96);
const shadowTexture = new T.CanvasTexture(shadowCanvas);
const shadow = new T.Mesh(new T.PlaneGeometry(3.45, 1.75).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ map: shadowTexture, transparent: true, depthWrite: false })); shadow.position.y = 0.012; shadow.renderOrder = 1; scene.add(shadow);

const dustCount = 56, dustPositions = new Float32Array(dustCount * 3), dust = [];
for (let i = 0; i < dustCount; i++) { dustPositions[i * 3 + 1] = -10; dust.push({ life: 0, vx: 0, vy: 0, vz: 0 }); }
const dustGeometry = new T.BufferGeometry(); dustGeometry.setAttribute('position', new T.BufferAttribute(dustPositions, 3));
const dustMaterial = new T.PointsMaterial({ map: shadowTexture, color: 0xb98d59, size: 0.12, transparent: true, opacity: 0.28, depthWrite: false, sizeAttenuation: true });
const dustPoints = new T.Points(dustGeometry, dustMaterial); dustPoints.frustumCulled = false; model.add(dustPoints); let dustCursor = 0;

const info = document.createElement('div'); info.id = 'bisonInfo'; info.innerHTML = '<small>10 / AMERICAN BISON</small><strong id="bisonMode">WALK</strong><span id="bisonDetail"></span><div id="bisonHelp">DRAG / ORBIT · SCROLL / ZOOM · SPACE / PAUSE</div><div id="bisonRig">28 BONE DRIVERS · 8 SHAPE KEYS · 65K TRIANGLES</div>'; document.body.append(info);
const reference = document.createElement('div'); reference.id = 'bisonReference'; reference.hidden = true; reference.setAttribute('role', 'dialog'); reference.setAttribute('aria-modal', 'true'); reference.setAttribute('aria-labelledby', 'bisonReferenceTitle'); reference.innerHTML = '<section><button id="bisonClose" aria-label="Close reference">×</button><small>ANIMATION REFERENCE / 1887</small><h2 id="bisonReferenceTitle">Bison in motion</h2><img src="bison-reference.jpg" alt="Eadweard Muybridge’s 1887 motion study of a moving bison"><p>Muybridge, <i>Animal Locomotion</i>, Plate 700. The study shows the head and shoulders moving with the stride. The walk uses a four-beat lateral sequence; the gallop staggers the hind and fore pairs and the trot uses diagonal pairs.</p><p><a href="https://commons.wikimedia.org/wiki/File:Muybridge_Buffalo_galloping.gif" target="_blank" rel="noreferrer">Boston Public Library / Wikimedia Commons · public domain ↗</a><br><a href="https://www.natureinstitute.org/in-context-45/craig-holdrege/american-bison" target="_blank" rel="noreferrer">Bison form and posture reference ↗</a></p></section>'; document.body.append(reference);

const modes = ['Idle', 'Walk', 'Trot', 'Gallop', 'Graze', 'Charge', 'Drive'];
const descriptions = {
  Idle: 'Breathing · head and ear flicks · relaxed tail', Walk: 'Four-beat lateral gait · planted hooves · weight transfer', Trot: 'Diagonal pairs · spring in the back · clear suspension', Gallop: 'Asymmetric stride · body flex and head follow-through · two suspension beats', Graze: 'Lowered head · chewing jaw · subtle weight shifts', Charge: 'Low head · raised tail · driven body flex and head follow-through', Drive: 'W/S move · A/D turn in place or steer · Shift to gallop',
};
let mode = 1, t = 0, run = true, rate = 1, last = performance.now(), heading = 0, driveSpeed = 0, driveSteer = 0, travel = 0, driveTime = 0, driveDirection = 1, referenceWasRunning = false, currentView = 'perspective', weightView = false, anchorGait = '', driveGait = 'idle', turnDirection = 0;
const keys = new Set(), priorGrounded = [true, true, true, true], drivePlants = Array.from({ length: 4 }, () => null), swingOffsets = Array.from({ length: 4 }, () => null);
let settling = null;
const modeButtons = [];
// Snapshot the pose currently on screen, not the previous target pose. This
// also makes interrupted transitions continuous when the user changes modes.
let fadeFrom = null, fadeElapsed = 0;
function beginPoseTransition() {
  const source = fadeFrom ? null : { gait: gaitName(), time: mode === 6 && driveGait !== 'idle' ? driveTime : t, direction: driveDirection, steer: mode === 6 ? driveSteer : 0 };
  fadeFrom = { bones: snapshotBones(), morphs: [...mesh.morphTargetInfluences], source, sourceBase: null };
  fadeElapsed = 0;
}
function snapshotBones() { return rig.bones.map(b => ({ position: b.position.clone(), quaternion: b.quaternion.clone(), scale: b.scale.clone() })); }
function blendPose(dt) {
  if (!fadeFrom) return;
  fadeElapsed += dt;
  const alpha = transitionAlpha(fadeElapsed), target = snapshotBones(), targetMorphs = [...mesh.morphTargetInfluences];
  let source = fadeFrom.bones;
  if (fadeFrom.source) {
    const f = fadeFrom.source;
    if (!fadeFrom.sourceBase) {
      evaluatePose(f.gait, f.time, f.direction, f.steer, 0, false);
      fadeFrom.sourceBase = snapshotBones();
    }
    evaluatePose(f.gait, f.time + fadeElapsed, f.direction, f.steer, 0, false);
    const sampled = snapshotBones();
    source = sampled.map((b, i) => {
      const base = fadeFrom.sourceBase[i], original = fadeFrom.bones[i];
      return {
        position: original.position.clone().add(b.position.clone().sub(base.position)),
        quaternion: original.quaternion.clone().multiply(base.quaternion.clone().invert().multiply(b.quaternion)),
        scale: original.scale.clone().multiply(b.scale.clone().divide(base.scale)),
      };
    });
  }
  for (let i = 0; i < rig.bones.length; i++) {
    const bone = rig.bones[i], from = source[i];
    bone.position.lerpVectors(from.position, target[i].position, alpha);
    bone.quaternion.slerpQuaternions(from.quaternion, target[i].quaternion, alpha);
    bone.scale.lerpVectors(from.scale, target[i].scale, alpha);
  }
  for (let i = 0; i < fadeFrom.morphs.length; i++) mesh.morphTargetInfluences[i] = fadeFrom.morphs[i] * (1 - alpha) + targetMorphs[i] * alpha;
  if (alpha >= 1) fadeFrom = null;
}
function gaitName() { return mode === 6 ? driveGait : modes[mode].toLowerCase(); }
function button(label, fn) { const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.onclick = fn; buttons.append(b); return b; }
function view(which = currentView) {
  currentView = which;
  for (const [label, name] of [['Side', 'side'], ['Perspective', 'perspective'], ['Front', 'front'], ['Rear', 'rear']]) { const b = [...buttons.children].find((entry) => entry.textContent === label); if (b) { b.classList.toggle('on', name === which); b.setAttribute('aria-pressed', String(name === which)); } }
  const factor = Math.max(1, (camera.aspect < 0.75 ? 0.92 : 1.04) / camera.aspect, 680 / Math.max(1, window.innerHeight)), center = model.position.clone().add(new V(-0.10, window.innerHeight < 620 ? 0.78 : 0.88, 0));
  const offsets = { perspective: mode === 6 ? [3.65, 1.75, 4.15] : [-3.05, 1.45, 4.65], side: [0, 0.65, 5.25], front: [-5.15, 0.65, 0.05], rear: [4.3, 0.75, 0] };
  controls.target.copy(center); camera.position.copy(center).add(new V(...offsets[which]).multiplyScalar(factor)); controls.update();
}
function select(i) {
  const previous = gaitName(), previousTime = mode === 6 && driveGait !== 'idle' ? driveTime : t;
  const next = i === 6 ? 'idle' : modes[i].toLowerCase();
  const aligned = alignGaitTime(previous, previousTime, next, driveDirection);
  beginPoseTransition();
  mode = i; t = aligned; travel = 0; driveTime = aligned; driveDirection = 1; driveSpeed = 0; driveSteer = 0; driveGait = 'idle'; grid.position.x = 0; keys.clear(); priorGrounded.fill(true); drivePlants.fill(null); swingOffsets.fill(null); settling = null; anchorGait = ''; turnDirection = 0;
  seek.hidden = i === 6; seek.max = 600; run = true; play.textContent = 'Ⅱ Pause';
  modeButtons.forEach((b, j) => { b.classList.toggle('on', j === i); b.setAttribute('aria-pressed', String(j === i)); }); bisonMode.textContent = modes[i].toUpperCase(); bisonDetail.textContent = descriptions[modes[i]]; bisonHelp.textContent = i === 6 ? 'WASD / ARROWS · SHIFT / GALLOP · SPACE / PAUSE' : 'DRAG / ORBIT · SCROLL / ZOOM · SPACE / PAUSE';
}
modes.forEach((name, i) => modeButtons.push(button(name, () => select(i))));
button('Side', () => view('side')); button('Perspective', () => view('perspective')); button('Front', () => view('front')); button('Rear', () => view('rear'));
button('Reference', () => { reference.hidden = false; referenceWasRunning = run; if (run) play.click(); bisonClose.focus(); });
const weightButton = button('Weights', () => { weightView = !weightView; mesh.material = weightView ? weightMaterial : material; weightButton.classList.toggle('on', weightView); weightButton.setAttribute('aria-pressed', String(weightView)); bisonRig.textContent = weightView ? 'WEIGHTS / RED UPPER · GREEN LOWER · BLUE ANKLE · YELLOW HOOF' : '28 BONE DRIVERS · 8 SHAPE KEYS · 65K TRIANGLES'; });
weightButton.setAttribute('aria-pressed', 'false');
function closeReference() { reference.hidden = true; if (referenceWasRunning && !run) play.click(); [...buttons.children].find((b) => b.textContent === 'Reference')?.focus(); }
bisonClose.onclick = closeReference; reference.onclick = (e) => { if (e.target === reference) closeReference(); };
play.onclick = () => { run = !run; play.textContent = run ? 'Ⅱ Pause' : '▶ Play'; };
speed.onclick = () => { rate = rate === 1 ? 0.5 : rate === 0.5 ? 0.25 : 1; speed.textContent = rate + '×'; };
seek.oninput = () => { fadeFrom = null; if (run) play.click(); t = Number(seek.value) / 100; animate(0); model.updateMatrixWorld(true); rig.skeleton.update(); };
addEventListener('keydown', (e) => { if (e.code === 'Escape' && !reference.hidden) { closeReference(); return; } if (e.code === 'Space' && e.target.tagName !== 'INPUT') { e.preventDefault(); play.click(); } if (mode === 6 && ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight'].includes(e.code)) { e.preventDefault(); keys.add(e.code); } });
addEventListener('keyup', (e) => keys.delete(e.code)); addEventListener('blur', () => keys.clear());

function spawnDust(leg, pose) {
  for (let i = 0; i < 3; i++) {
    const p = dust[dustCursor], k = dustCursor * 3; dustCursor = (dustCursor + 1) % dustCount;
    p.life = 0.48 + Math.random() * 0.22; p.vx = 0.08 + Math.random() * 0.10; p.vy = 0.08 + Math.random() * 0.12; p.vz = (Math.random() - 0.5) * 0.13;
    dustPositions[k] = leg.foot.x + pose.x; dustPositions[k + 1] = 0.02; dustPositions[k + 2] = leg.foot.z + (Math.random() - 0.5) * 0.045;
  }
}
function updateDust(dt) {
  for (let i = 0; i < dustCount; i++) {
    const p = dust[i], k = i * 3;
    if (p.life > 0) { p.life -= dt; dustPositions[k] += p.vx * dt; dustPositions[k + 1] += p.vy * dt; dustPositions[k + 2] += p.vz * dt; p.vy -= dt * 0.18; if (p.life <= 0) dustPositions[k + 1] = -10; }
  }
  dustGeometry.attributes.position.needsUpdate = true;
}
function evaluatePose(gait, motionTime, direction, steer, dt, usePlants, settle = null) {
  const pose = motionPose(gait, motionTime, direction);
  resetRig(rig);
  const steering = steeringPose(steer);
  applyBodyPose(rig, pose, steering, gait, motionTime);
  model.updateMatrixWorld(true);
  const legStates = [];
  rig.legs.forEach((leg, i) => {
    // Opposite sides step in opposite directions when pivoting on the spot.
    const stepDirection = gait === 'turn' ? -leg.side * Math.sign(steer || 1) : direction;
    const p = settle ? settleFootPose(settle.start[i], settle.elapsed) : footPose(gait, motionTime, i, 0, stepDirection);
    const parent = leg.front ? rig.chest : rig.pelvis;
    const parentRest = leg.front ? rig.rest.chest : rig.rest.pelvis;
    const local = (point) => ({ x: point.x - parentRest.x, y: point.y - parentRest.y, z: point.z - parentRest.z });
    const load = p.grounded && pose.moving ? Math.sin(p.phase / GAITS[gait].stance * Math.PI) : 0;
    const planted = gait === 'gallop' || gait === 'charge' ? load : 0;
    const target = model.localToWorld(new V(leg.foot.x + p.x, leg.foot.y + p.y, leg.foot.z + (p.z || 0)));
    let plant = null, hoofYaw = 0;
    if (usePlants && gait !== 'idle') {
      const contact = updateHoofContact(target, drivePlants[i], swingOffsets[i], p.grounded, dt, heading, swingOffsetWeight(gait, p.phase));
      drivePlants[i] = contact.plant; swingOffsets[i] = contact.offset;
      plant = contact.plant; hoofYaw = contact.yaw; target.copy(contact.target);
    }
    parent.worldToLocal(target);
    const flex = legFlex(gait, i, p) + (leg.front ? -0.08 : 0.08) * planted;
    const angles = solveLeg(local(leg.hip), local(leg.knee), local(leg.ankle), local(leg.foot), target, flex, leg.front ? p.x * 0.20 : (gait === 'gallop' || gait === 'charge' ? p.x * 0.06 : 0), gait === 'gallop' || gait === 'charge' ? 0.95 : 0.985);
    leg.upper.position.x += angles.shift.x; leg.upper.position.y += angles.shift.y;
    // Apply lateral target continuously through stance and swing. Switching it
    // off at liftoff made the whole leg jump sideways during a turn.
    leg.upper.position.z += Math.max(-0.075, Math.min(0.075, target.z - leg.foot.z));
    const parentPitch = pose.pitch + (leg.front ? rig.spine.rotation.z + rig.chest.rotation.z : rig.pelvis.rotation.z);
    leg.upper.rotation.z = angles.upper; leg.lower.rotation.z = angles.lower; leg.ankleBone.rotation.z = angles.ankle;
    leg.hoof.rotation.z = angles.foot - parentPitch;
    leg.hoof.rotation.y = hoofYaw;
    legStates[i] = { swing: p.swing, fold: p.fold, load, upper: angles.upper, lower: angles.lower, ankle: angles.ankle };
    if (usePlants && dt && p.grounded && !priorGrounded[i] && (gait === 'gallop' || gait === 'charge')) spawnDust(leg, p);
    if (usePlants) priorGrounded[i] = p.grounded;
  });
  const drivers = muscleDrivers(gait, legStates, pose.spine);
  for (let i = 0; i < drivers.length; i++) mesh.morphTargetInfluences[i] = drivers[i];
  return pose;
}
function animate(dt) {
  let gait = modes[mode].toLowerCase();
  if (mode === 6) {
    const forward = Number(keys.has('KeyW') || keys.has('ArrowUp')) - Number(keys.has('KeyS') || keys.has('ArrowDown'));
    const turn = Number(keys.has('KeyA') || keys.has('ArrowLeft')) - Number(keys.has('KeyD') || keys.has('ArrowRight'));
    const fast = keys.has('ShiftLeft') || keys.has('ShiftRight');
    const step = driveStep({ speed: driveSpeed, steer: driveSteer, heading, direction: driveDirection }, { forward, turn, fast }, dt, model.scale.x);
    driveSpeed = step.speed; driveSteer = step.steer; heading = step.heading; driveDirection = step.direction;
    model.position.x += step.dx; model.position.z += step.dz; model.rotation.y = heading; shadow.position.x = model.position.x; shadow.position.z = model.position.z; shadow.rotation.y = heading;
    gait = step.gait; driveGait = gait;
    const turnSign = gait === 'turn' ? Math.sign(driveSteer) : 0;
    if (gait !== anchorGait || (turnSign && turnDirection && turnSign !== turnDirection)) {
      // Capture actual displayed hoof positions before moving the rig to idle.
      if (gait === 'idle' && anchorGait && anchorGait !== 'idle') {
        model.updateMatrixWorld(true);
        settling = { elapsed: 0, start: rig.legs.map(leg => {
          const p = model.worldToLocal(leg.hoof.getWorldPosition(new V()));
          return { x: p.x - leg.foot.x, y: Math.max(0, p.y - leg.foot.y), z: p.z - leg.foot.z };
        }) };
      } else if (gait !== 'idle') settling = null;
      if (anchorGait) {
        // The displayed skeleton is still the outgoing gait at this point.
        driveGait = anchorGait; beginPoseTransition(); driveGait = gait;
        // On stopping, blend from the displayed pose rather than continuing
        // the outgoing gait, which could lift the hoof again during landing.
        if (settling && gait === 'idle') fadeFrom.source = null;
        driveTime = alignGaitTime(anchorGait, driveTime, gait, driveDirection);
      }
      drivePlants.fill(null); swingOffsets.fill(null); anchorGait = gait;
    }
    turnDirection = turnSign;
    const speed = groundSpeed(gait, model.scale.x);
    if (gait === 'turn') driveTime += dt * Math.abs(driveSteer);
    else if (speed) driveTime += dt * Math.abs(driveSpeed) / speed;
  }
  const motionTime = mode === 6 && gait !== 'idle' ? driveTime : t;
  if (settling && mode === 6 && gait === 'idle') settling.elapsed = Math.min(0.85, settling.elapsed + dt);
  const pose = evaluatePose(gait, motionTime, driveDirection, mode === 6 ? driveSteer : 0, dt, mode === 6, settling);
  blendPose(dt);
  if (settling && settling.elapsed >= 0.85 && !fadeFrom) settling = null;
  if (dt) updateDust(dt);
  if (pose.moving && mode !== 6) { travel = motionTime * groundSpeed(gait, model.scale.x); grid.position.x = travel % 0.4; }
  state.textContent = modes[mode].toUpperCase() + ' / ' + (mode === 6 ? (gait === 'idle' ? 'WASD TO DRIVE' : gait.toUpperCase() + ' · ' + Math.abs(driveSpeed).toFixed(1) + ' M/S') : t.toFixed(2) + ' S');
  if (mode !== 6) seek.value = (t % 6) * 100;
}
select(1);
view();
window.frontierBison = { model, mesh, rig, get mode() { return modes[mode]; }, get time() { return t; }, get running() { return run; }, sample(time) { fadeFrom = null; if (mode === 6) driveTime = time; else t = time; animate(0); model.updateMatrixWorld(true); rig.skeleton.update(); }, step(dt) { if (mode === 6) animate(dt); model.updateMatrixWorld(true); rig.skeleton.update(); }, get driveSpeed() { return driveSpeed; }, get direction() { return driveDirection; }, get heading() { return heading; }, get steer() { return driveSteer; }, get transitioning() { return !!fadeFrom || !!settling; }, get shapeKeys() { return SHAPE_NAMES; }, get weightsVisible() { return weightView; }, get motionTime() { return mode === 6 && gaitName() !== 'idle' ? driveTime : t; }, get gait() { return gaitName(); } };
r.setAnimationLoop((now) => { const dt = run ? Math.min(0.1, (now - last) * 0.001) * rate : 0; last = now; t += dt; animate(dt); controls.update(); r.render(scene, camera); });
