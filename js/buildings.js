import * as THREE from 'three';
import { getMaterials, boxMesh, cylMesh, mesh, box, cyl, signTex } from './materials.js';

const MATS = () => getMaterials();

function addWindow(parent, rng, w, h, d, y, side = 1) {
  const mats = MATS();
  const lit = rng.chance(0.35);
  const win = boxMesh(rng.range(0.7, 1.2), rng.range(0.7, 1.1), 0.08, lit ? mats.windowLit : mats.glass, 0, y, side * (d / 2 + 0.03));
  win.castShadow = false;
  parent.add(win);
  // frame
  const fr = boxMesh(win.geometry.parameters.width + 0.15, win.geometry.parameters.height + 0.15, 0.05, mats.metalDark, win.position.x, y, side * (d / 2 + 0.01));
  parent.add(fr);
}
function addDoor(parent, rng, w, d, h) {
  const mats = MATS();
  const door = boxMesh(rng.range(0.9, 1.3), rng.range(1.8, 2.4), 0.1, rng.chance(0.5) ? mats.woodDark : mats.metalDark, rng.range(-w / 4, w / 4), 1.1, d / 2 + 0.04);
  parent.add(door);
}
function addBarrel(parent, rng, x, z) {
  const mats = MATS();
  const b = cylMesh(0.32, 0.32, 0.9, rng.pick([mats.rust, mats.metal, mats.containerBlue, mats.containerRed]), x, 0.45, z, 10);
  parent.add(b);
}
function addCrate(parent, rng, x, z, y = 0.35) {
  const mats = MATS();
  const s = rng.range(0.5, 0.9);
  const c = boxMesh(s, s, s, mats.wood, x, y, z);
  c.rotation.y = rng.range(0, Math.PI);
  parent.add(c);
}
function addAntenna(parent, rng, x, y, z) {
  const mats = MATS();
  const h = rng.range(1.5, 3.5);
  const pole = cylMesh(0.03, 0.03, h, mats.metalDark, x, y + h / 2, z, 6);
  parent.add(pole);
  const cross = boxMesh(rng.range(0.8, 1.6), 0.04, 0.04, mats.metalDark, x, y + h - 0.2, z);
  parent.add(cross);
  if (rng.chance(0.4)) {
    const dish = mesh(new THREE.ConeGeometry(0.5, 0.3, 10, 1, true), mats.fadedWhite, x, y + h * 0.6, z);
    dish.rotation.x = Math.PI / 2.5;
    parent.add(dish);
  }
}
function addPipe(parent, rng, x, z, h) {
  const mats = MATS();
  const p = cylMesh(0.12, 0.12, h, mats.rust, x, h / 2, z, 8);
  parent.add(p);
  const elbow = cylMesh(0.12, 0.12, 0.6, mats.rust, x + 0.3, h, z, 8);
  elbow.rotation.z = Math.PI / 2;
  parent.add(elbow);
}
function addSign(parent, rng, w, d) {
  const mats = MATS();
  const texts = ['SCRAP', '24H', 'OPEN', 'FIX', 'BAR', 'Z-9', 'PARTS', 'NO ENTRY', 'FUEL', 'EAT'];
  const tex = signTex(rng.pick(texts), rng.pick(['#3a4a3a', '#5a3a2a', '#2a3a4a', '#4a4a2a']));
  const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 });
  const s = boxMesh(rng.range(1.2, 2.4), rng.range(0.6, 1), 0.06, mat, rng.range(-w / 3, w / 3), rng.range(2, 3.2), d / 2 + 0.15);
  s.castShadow = false;
  parent.add(s);
}
function addAwning(parent, rng, w, d, y) {
  const mats = MATS();
  const a = boxMesh(rng.range(1.5, 3), 0.06, rng.range(1, 1.8), rng.pick([mats.teal, mats.cloth, mats.corrugatedRust]), rng.range(-w / 3, w / 3), y, d / 2 + 0.7);
  a.rotation.x = 0.35;
  parent.add(a);
}
function addStilts(parent, rng, w, d, h) {
  const mats = MATS();
  const positions = [[-w / 2 + 0.4, -d / 2 + 0.4], [w / 2 - 0.4, -d / 2 + 0.4], [-w / 2 + 0.4, d / 2 - 0.4], [w / 2 - 0.4, d / 2 - 0.4]];
  for (const [x, z] of positions) {
    if (rng.chance(0.85)) {
      const leg = boxMesh(0.18, h, 0.18, mats.woodDark, x, h / 2, z);
      leg.rotation.z = rng.range(-0.06, 0.06); leg.rotation.x = rng.range(-0.06, 0.06);
      parent.add(leg);
    }
  }
  // cross braces
  const brace = boxMesh(w - 0.6, 0.12, 0.12, mats.woodDark, 0, h * 0.5, d / 2 - 0.4);
  brace.rotation.z = rng.range(-0.2, 0.2);
  parent.add(brace);
}
function addRoof(parent, rng, w, d, y, mats) {
  const style = rng.int(0, 3);
  if (style === 0) { // slanted corrugated sheet
    const r = boxMesh(w + rng.range(0.4, 1.2), 0.08, d + rng.range(0.4, 1), rng.pick([mats.teal, mats.corrugatedRust, mats.corrugatedGrey, mats.corrugatedGreen]), 0, y, 0);
    r.rotation.z = rng.range(-0.18, 0.18); r.rotation.x = rng.range(-0.12, 0.12);
    parent.add(r);
  } else if (style === 1) { // gable-ish two slabs
    const r1 = boxMesh(w + 0.6, 0.08, d / 2 + 0.4, mats.corrugatedRust, 0, y + 0.4, -d / 4);
    r1.rotation.x = 0.45; parent.add(r1);
    const r2 = boxMesh(w + 0.6, 0.08, d / 2 + 0.4, mats.corrugatedRust, 0, y + 0.4, d / 4);
    r2.rotation.x = -0.45; parent.add(r2);
  } else if (style === 2) { // flat + junk on top
    const r = boxMesh(w + 0.3, 0.15, d + 0.3, mats.metalDark, 0, y, 0);
    parent.add(r);
    addCrate(parent, rng, rng.range(-w / 3, w / 3), rng.range(-d / 3, d / 3), y + 0.4);
    if (rng.chance(0.5)) addBarrel(parent, rng, rng.range(-w / 3, w / 3), rng.range(-d / 3, d / 3));
  } else { // tarp / cloth roof
    const r = boxMesh(w + 0.5, 0.06, d + 0.5, mats.cloth, 0, y + 0.2, 0);
    r.rotation.z = rng.range(-0.1, 0.1);
    parent.add(r);
  }
}
function addTank(parent, rng, x, z, yBase) {
  const mats = MATS();
  const r = rng.range(0.5, 0.9), h = rng.range(1.2, 2.2);
  const t = cylMesh(r, r, h, rng.pick([mats.rust, mats.fadedWhite, mats.metal]), x, yBase + h / 2, z, 12);
  parent.add(t);
  const cap = cylMesh(r * 0.6, r, 0.25, mats.metalDark, x, yBase + h + 0.12, z, 12);
  parent.add(cap);
}
function addWalkway(parent, rng, w, d, y) {
  const mats = MATS();
  const dir = rng.sign();
  const walk = boxMesh(rng.range(3, 6), 0.1, 1.1, mats.wood, dir * (w / 2 + 1.5), y, 0);
  parent.add(walk);
  const rail = boxMesh(walk.geometry.parameters.width, 0.06, 0.06, mats.woodDark, walk.position.x, y + 0.9, walk.position.z + 0.5);
  parent.add(rail);
  const rail2 = rail.clone(); rail2.position.z -= 1; parent.add(rail2);
}

// ---- building types ----
export function makeShack(rng, heightScale = 1) {
  const mats = MATS();
  const g = new THREE.Group();
  const w = rng.range(4, 8), d = rng.range(4, 7), h = rng.range(2.4, 4) * heightScale;
  const elevated = rng.chance(0.35);
  const baseY = elevated ? rng.range(1.2, 2.2) : 0;
  if (elevated) addStilts(g, rng, w, d, baseY);
  const bodyMat = rng.pick([mats.corrugatedRust, mats.corrugatedGrey, mats.corrugatedGreen, mats.wood, mats.rust]);
  const body = boxMesh(w, h, d, bodyMat, 0, baseY + h / 2, 0);
  body.rotation.y = rng.range(-0.02, 0.02);
  g.add(body);
  // patch panels
  for (let i = 0; i < rng.int(1, 3); i++) {
    const p = boxMesh(rng.range(0.8, 2), rng.range(0.8, 2), 0.06, rng.pick([mats.teal, mats.corrugatedGrey, mats.wood]), rng.range(-w / 3, w / 3), baseY + rng.range(0.8, h - 0.5), d / 2 + 0.03);
    g.add(p);
  }
  addRoof(g, rng, w, d, baseY + h + 0.1, mats);
  addDoor(g, rng, w, d, baseY);
  addWindow(g, rng, w, d, baseY + h * 0.55);
  if (rng.chance(0.6)) addWindow(g, rng, w, d, baseY + h * 0.5);
  if (rng.chance(0.5)) addAwning(g, rng, w, d, baseY + h * 0.75);
  if (rng.chance(0.5)) addSign(g, rng, w, d);
  if (rng.chance(0.6)) addAntenna(g, rng, rng.range(-w / 3, w / 3), baseY + h, rng.range(-d / 3, d / 3));
  if (rng.chance(0.5)) addPipe(g, rng, w / 2 + 0.3, rng.range(-d / 3, d / 3), h * 0.8);
  if (rng.chance(0.4)) addTank(g, rng, w / 2 + 0.8, rng.range(-d / 3, d / 3), 0);
  // ground clutter
  addBarrel(g, rng, rng.range(-w / 2 - 1, w / 2 + 1), d / 2 + rng.range(0.8, 1.8));
  addCrate(g, rng, rng.range(-w / 2, w / 2), d / 2 + rng.range(0.8, 1.5));
  if (elevated && rng.chance(0.6)) addWalkway(g, rng, w, d, baseY);
  // ladder
  if (elevated) {
    const lad = boxMesh(0.5, baseY + 0.5, 0.08, mats.woodDark, rng.range(-w / 4, w / 4), (baseY + 0.5) / 2, d / 2 + 0.3);
    lad.rotation.x = 0.15; g.add(lad);
  }
  g.userData = { w, d, h: baseY + h, type: 'shack' };
  return g;
}

export function makeContainerHome(rng, heightScale = 1) {
  const mats = MATS();
  const g = new THREE.Group();
  const count = rng.int(1, 3);
  const cw = 6.1, ch = 2.6, cd = 2.44; // standard container-ish
  let maxH = 0;
  for (let i = 0; i < count; i++) {
    const mat = rng.pick(mats.containerMats);
    const c = boxMesh(cw, ch, cd, mat, rng.range(-0.4, 0.4), ch / 2 + i * ch * 0.98, rng.range(-0.3, 0.3));
    if (i > 0 && rng.chance(0.4)) c.rotation.y = rng.range(-0.25, 0.25);
    g.add(c);
    maxH = ch * (i + 1);
    // door end
    const door = boxMesh(0.08, 2, 1.6, mats.metalDark, cw / 2 + 0.03, ch / 2 + i * ch * 0.98, 0);
    g.add(door);
    if (rng.chance(0.7)) {
      const win = boxMesh(0.08, 0.8, 1, mats.glass, cw / 2 + 0.03, ch / 2 + i * ch * 0.98 + 0.3, rng.range(-0.6, 0.6));
      g.add(win);
    }
  }
  // side extension shack sometimes
  if (rng.chance(0.5)) {
    const ext = boxMesh(rng.range(2, 3.5), rng.range(2, 2.8) * heightScale, rng.range(2, 3), mats.corrugatedRust, -cw / 2 - 1.2, 1.2, rng.range(-0.5, 0.5));
    g.add(ext);
    addRoof(g, rng, 3, 2.5, 2.6, mats);
  }
  addRoof(g, rng, cw, cd, maxH + 0.1, mats);
  if (rng.chance(0.6)) addSign(g, rng, cw, cd);
  if (rng.chance(0.5)) addAntenna(g, rng, rng.range(-2, 2), maxH, 0);
  if (rng.chance(0.5)) addTank(g, rng, -cw / 2 - 0.8, 1, 0);
  addBarrel(g, rng, cw / 2 + 1, 1.2);
  addCrate(g, rng, cw / 2 + 0.8, -1);
  g.userData = { w: cw + 2, d: cd + 2, h: maxH + 0.5, type: 'container' };
  return g;
}

export function makeTower(rng, heightScale = 1) {
  const mats = MATS();
  const g = new THREE.Group();
  const h = rng.range(6, 11) * heightScale;
  const w = rng.range(3.5, 5), d = rng.range(3.5, 5);
  addStilts(g, rng, w, d, h - 2.5);
  const top = boxMesh(w, 2.5, d, rng.pick([mats.corrugatedRust, mats.containerRed, mats.wood]), 0, h - 1.25, 0);
  g.add(top);
  addRoof(g, rng, w, d, h + 0.1, mats);
  addWindow(g, rng, w, d, h - 1.2);
  addAntenna(g, rng, 0, h, 0);
  // ladder / stairs hint
  const lad = boxMesh(0.5, h - 2, 0.08, mats.woodDark, 0, (h - 2) / 2, d / 2 + 0.3);
  lad.rotation.x = 0.12; g.add(lad);
  // hanging cloth
  if (rng.chance(0.6)) {
    const cloth = boxMesh(1.2, 1.6, 0.04, mats.cloth, rng.range(-w / 2, w / 2), h - 2, d / 2 + 0.6);
    cloth.rotation.x = 0.2; g.add(cloth);
  }
  g.userData = { w, d, h, type: 'tower' };
  return g;
}

export function makeWorkshop(rng, heightScale = 1) {
  const mats = MATS();
  const g = new THREE.Group();
  const w = rng.range(8, 12), d = rng.range(6, 9), h = rng.range(3.5, 5.5) * heightScale;
  const body = boxMesh(w, h, d, rng.pick([mats.corrugatedGrey, mats.corrugatedRust, mats.metal]), 0, h / 2, 0);
  g.add(body);
  // big roller door
  const door = boxMesh(rng.range(3, 4.5), rng.range(2.5, 3.2), 0.12, mats.metalDark, rng.range(-w / 4, w / 4), 1.5, d / 2 + 0.05);
  g.add(door);
  // chimney
  const chim = cylMesh(0.35, 0.4, rng.range(2, 3.5), mats.rustDark, rng.range(-w / 3, w / 3), h + 1, rng.range(-d / 3, d / 3), 10);
  g.add(chim);
  addRoof(g, rng, w, d, h + 0.1, mats);
  addTank(g, rng, w / 2 + 1, 0, 0);
  addTank(g, rng, -w / 2 - 1, 1, 0);
  if (rng.chance(0.7)) {
    // small crane arm
    const arm = boxMesh(4, 0.25, 0.25, mats.hazard, w / 2 + 1.5, h + 0.8, 0);
    arm.rotation.z = 0.3; g.add(arm);
    const cable = cylMesh(0.02, 0.02, 1.5, mats.metalDark, w / 2 + 3.2, h + 0.2, 0, 6);
    g.add(cable);
  }
  addSign(g, rng, w, d);
  addBarrel(g, rng, w / 2 + 1.5, d / 2 + 1);
  addCrate(g, rng, -w / 2 - 1, d / 2 + 1);
  g.userData = { w, d, h, type: 'workshop' };
  return g;
}

export function makeRuined(rng, heightScale = 1) {
  const mats = MATS();
  const g = new THREE.Group();
  const w = rng.range(5, 9), d = rng.range(5, 8), h = rng.range(3, 6) * heightScale;
  const body = boxMesh(w, h, d, rng.pick([mats.fadedWhite, mats.corrugatedGrey, mats.rust]), 0, h / 2, 0);
  g.add(body);
  // broken top: smaller offset box + rubble
  const top = boxMesh(w * rng.range(0.4, 0.7), rng.range(0.8, 1.6), d * 0.6, body.material, rng.range(-w / 5, w / 5), h + 0.5, rng.range(-d / 5, d / 5));
  top.rotation.z = rng.range(-0.15, 0.15);
  g.add(top);
  // holes (dark planes)
  for (let i = 0; i < rng.int(1, 3); i++) {
    const hole = boxMesh(rng.range(0.8, 1.6), rng.range(0.8, 1.4), 0.06, mats.dark, rng.range(-w / 3, w / 3), rng.range(1, h - 0.5), d / 2 + 0.03);
    g.add(hole);
  }
  // rubble pile at base
  for (let i = 0; i < 5; i++) {
    const r = boxMesh(rng.range(0.4, 1), rng.range(0.3, 0.7), rng.range(0.4, 1), rng.pick([mats.rock, mats.rust, mats.metalDark]), rng.range(-w / 2, w / 2), 0.3, d / 2 + rng.range(0.5, 1.5));
    r.rotation.set(rng.range(0, 1), rng.range(0, 3), rng.range(0, 1));
    g.add(r);
  }
  if (rng.chance(0.5)) addAntenna(g, rng, rng.range(-w / 3, w / 3), h, 0);
  g.userData = { w, d, h, type: 'ruined' };
  return g;
}

export function makeSilo(rng, heightScale = 1) {
  const mats = MATS();
  const g = new THREE.Group();
  const r = rng.range(1.8, 2.6), h = rng.range(5, 8) * heightScale;
  const silo = cylMesh(r, r, h, rng.pick([mats.fadedWhite, mats.rust, mats.metal]), 0, h / 2, 0, 14);
  g.add(silo);
  const cap = cylMesh(r * 0.3, r, 0.8, mats.rustDark, 0, h + 0.4, 0, 14);
  g.add(cap);
  const pipe = cylMesh(0.18, 0.18, h * 0.7, mats.rust, r + 0.2, h * 0.35, 0, 8);
  g.add(pipe);
  addBarrel(g, rng, r + 1, 1);
  g.userData = { w: r * 2 + 1, d: r * 2 + 1, h, type: 'silo' };
  return g;
}

export function makeBuilding(rng, heightScale = 1) {
  const roll = rng.next();
  if (roll < 0.34) return makeShack(rng, heightScale);
  if (roll < 0.58) return makeContainerHome(rng, heightScale);
  if (roll < 0.70) return makeTower(rng, heightScale);
  if (roll < 0.84) return makeWorkshop(rng, heightScale);
  if (roll < 0.94) return makeRuined(rng, heightScale);
  return makeSilo(rng, heightScale);
}

// Fence segment for scrapyard perimeter
export function makeFenceRun(rng, length) {
  const mats = MATS();
  const g = new THREE.Group();
  const posts = Math.floor(length / 3);
  for (let i = 0; i <= posts; i++) {
    const x = -length / 2 + i * 3;
    const p = boxMesh(0.15, 2.2, 0.15, mats.metalDark, x, 1.1, 0);
    g.add(p);
  }
  const panel = boxMesh(length, 1.8, 0.06, rng.pick([mats.corrugatedRust, mats.corrugatedGrey, mats.teal]), 0, 1.1, 0);
  panel.rotation.z = rng.range(-0.02, 0.02);
  g.add(panel);
  // top barbed hint
  const bar = cylMesh(0.03, 0.03, length, mats.metalDark, 0, 2.25, 0, 6);
  bar.rotation.z = Math.PI / 2;
  g.add(bar);
  return g;
}
