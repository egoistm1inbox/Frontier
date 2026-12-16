import * as THREE from 'three';
import { getMaterials, boxMesh, cylMesh, mesh, box, cyl, signTex } from './materials.js';

const MATS = () => getMaterials();

// ---- shack detail helpers (favela / shantytown vocabulary) ----

// Patchwork wall: one box face built from mismatched panels —
// corrugated iron, plywood, hollow blocks, tarp, painted wood (like real shacks)
function patchworkWall(parent, rng, w, h, z, face = 1) {
  const mats = MATS();
  const panelMats = [mats.corrugatedRust, mats.corrugatedGrey, mats.wood, mats.corrugatedGreen, mats.teal, mats.fadedWhite, mats.cloth];
  const n = rng.int(2, 4);
  const pw = w / n;
  for (let i = 0; i < n; i++) {
    const ph = h * rng.range(0.55, 1);
    const p = boxMesh(pw + 0.04, ph, 0.07, rng.pick(panelMats), -w / 2 + pw * (i + 0.5), ph / 2, face * z);
    p.rotation.z = rng.range(-0.02, 0.02);
    parent.add(p);
  }
}

// Window with steel security bars (often star/cross pattern)
function barredWindow(parent, rng, x, y, z, face = 1) {
  const mats = MATS();
  const w = rng.range(0.7, 1.1), h = rng.range(0.7, 1);
  const win = boxMesh(w, h, 0.08, rng.chance(0.4) ? mats.windowLit : mats.glass, x, y, face * z);
  win.castShadow = false;
  parent.add(win);
  const barV = boxMesh(0.05, h + 0.1, 0.05, mats.metalDark, x, y, face * (z + 0.05));
  const barH = boxMesh(w + 0.1, 0.05, 0.05, mats.metalDark, x, y, face * (z + 0.05));
  const barD = boxMesh(0.05, h + 0.1, 0.05, mats.metalDark, x, y, face * (z + 0.05));
  barD.rotation.z = Math.PI / 4;
  parent.add(barV, barH);
  if (rng.chance(0.5)) parent.add(barD);
  // small concrete sill
  const sill = boxMesh(w + 0.2, 0.1, 0.15, mats.fadedWhite, x, y - h / 2 - 0.05, face * z);
  parent.add(sill);
}

// Rooftop water tank on legs (the classic black tank)
function waterTank(parent, rng, x, y, z) {
  const mats = MATS();
  const r = rng.range(0.55, 0.85), h = rng.range(0.9, 1.3);
  for (const [lx, lz] of [[-r * 0.6, -r * 0.6], [r * 0.6, -r * 0.6], [-r * 0.6, r * 0.6], [r * 0.6, r * 0.6]]) {
    parent.add(boxMesh(0.08, 0.7, 0.08, mats.woodDark, x + lx, y + 0.35, z + lz));
  }
  const tank = cylMesh(r, r, h, mats.dark, x, y + 0.7 + h / 2, z, 12);
  parent.add(tank);
  const lid = cylMesh(r * 0.85, r, 0.12, mats.metalDark, x, y + 0.7 + h + 0.06, z, 12);
  parent.add(lid);
}

// Steep external staircase (stepped boxes + handrail)
function staircase(parent, rng, x, z, height, face = 1) {
  const mats = MATS();
  const steps = Math.max(3, Math.floor(height / 0.45));
  const run = rng.range(2.2, 3.2);
  for (let i = 0; i < steps; i++) {
    const s = boxMesh(0.9, 0.12, run / steps + 0.1, rng.pick([mats.wood, mats.metal, mats.fadedWhite]),
      x, (i + 0.5) * (height / steps), z + face * (run / 2 - (i + 0.5) * (run / steps)));
    parent.add(s);
  }
  const rail = boxMesh(0.06, 0.06, run, mats.metalDark, x + 0.45, height / 2 + 0.8, z + face * run / 2);
  rail.rotation.x = face * Math.atan2(height, run);
  parent.add(rail);
}

// Rebar sticking out of an unfinished floor (very favela)
function rebar(parent, rng, w, d, y) {
  const mats = MATS();
  const n = rng.int(3, 7);
  for (let i = 0; i < n; i++) {
    const h = rng.range(0.4, 1.1);
    const r = cylMesh(0.025, 0.025, h, mats.rust, rng.range(-w / 2 + 0.3, w / 2 - 0.3), y + h / 2, rng.range(-d / 2 + 0.3, d / 2 - 0.3), 5);
    r.rotation.z = rng.range(-0.25, 0.25);
    parent.add(r);
  }
}

// AC unit / vent box on a wall
function acUnit(parent, rng, x, y, z, face = 1) {
  const mats = MATS();
  const ac = boxMesh(0.7, 0.5, 0.35, mats.fadedWhite, x, y, face * z);
  parent.add(ac);
  const fan = cylMesh(0.16, 0.16, 0.05, mats.metalDark, x, y, face * (z + 0.19), 10);
  fan.rotation.x = Math.PI / 2;
  parent.add(fan);
}

// Lean-to: small slanted annex glued to a side wall
function leanTo(parent, rng, w, d, face = 1) {
  const mats = MATS();
  const lw = rng.range(1.8, 3), lh = rng.range(1.6, 2.2);
  const lt = boxMesh(lw, lh, rng.range(1.2, 1.8), rng.pick([mats.corrugatedRust, mats.wood, mats.cloth]),
    rng.range(-w / 4, w / 4), lh / 2, face * (d / 2 + 0.7));
  lt.rotation.x = face * rng.range(0.05, 0.18);
  parent.add(lt);
  const roof = boxMesh(lw + 0.3, 0.07, 1.6, mats.corrugatedGrey, lt.position.x, lh + 0.25, face * (d / 2 + 0.7));
  roof.rotation.x = face * 0.35;
  parent.add(roof);
}

function addBarrel(parent, rng, x, z, y = 0.45) {
  const mats = MATS();
  parent.add(cylMesh(0.32, 0.32, 0.9, rng.pick([mats.rust, mats.metal, mats.containerBlue, mats.containerRed]), x, y, z, 10));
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
  parent.add(cylMesh(0.03, 0.03, h, mats.metalDark, x, y + h / 2, z, 6));
  parent.add(boxMesh(rng.range(0.8, 1.6), 0.04, 0.04, mats.metalDark, x, y + h - 0.2, z));
  if (rng.chance(0.45)) {
    const dish = mesh(new THREE.ConeGeometry(0.5, 0.3, 10, 1, true), mats.fadedWhite, x, y + h * 0.6, z);
    dish.rotation.x = Math.PI / 2.5;
    parent.add(dish);
  }
}
function addPipe(parent, rng, x, z, h) {
  const mats = MATS();
  parent.add(cylMesh(0.12, 0.12, h, mats.rust, x, h / 2, z, 8));
  const elbow = cylMesh(0.12, 0.12, 0.6, mats.rust, x + 0.3, h, z, 8);
  elbow.rotation.z = Math.PI / 2;
  parent.add(elbow);
}
function addSign(parent, rng, w, d) {
  const texts = ['SCRAP', '24H', 'OPEN', 'FIX', 'BAR', 'Z-9', 'PARTS', 'NO ENTRY', 'FUEL', 'EAT', 'AGUA', 'TALLER'];
  const tex = signTex(rng.pick(texts), rng.pick(['#3a4a3a', '#5a3a2a', '#2a3a4a', '#4a4a2a', '#5a2a3a']));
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
  for (const [x, z] of [[-w / 2 + 0.4, -d / 2 + 0.4], [w / 2 - 0.4, -d / 2 + 0.4], [-w / 2 + 0.4, d / 2 - 0.4], [w / 2 - 0.4, d / 2 - 0.4]]) {
    if (rng.chance(0.85)) {
      const leg = boxMesh(0.18, h, 0.18, rng.pick([mats.woodDark, mats.metalDark]), x, h / 2, z);
      leg.rotation.z = rng.range(-0.06, 0.06); leg.rotation.x = rng.range(-0.06, 0.06);
      parent.add(leg);
    }
  }
  const brace = boxMesh(w - 0.6, 0.12, 0.12, mats.woodDark, 0, h * 0.5, d / 2 - 0.4);
  brace.rotation.z = rng.range(-0.2, 0.2);
  parent.add(brace);
}
function addRoof(parent, rng, w, d, y) {
  const mats = MATS();
  const style = rng.int(0, 3);
  if (style === 0) {
    const r = boxMesh(w + rng.range(0.4, 1.2), 0.08, d + rng.range(0.4, 1), rng.pick([mats.teal, mats.corrugatedRust, mats.corrugatedGrey, mats.corrugatedGreen]), 0, y, 0);
    r.rotation.z = rng.range(-0.18, 0.18); r.rotation.x = rng.range(-0.12, 0.12);
    parent.add(r);
  } else if (style === 1) {
    const r1 = boxMesh(w + 0.6, 0.08, d / 2 + 0.4, mats.corrugatedRust, 0, y + 0.4, -d / 4);
    r1.rotation.x = 0.45; parent.add(r1);
    const r2 = boxMesh(w + 0.6, 0.08, d / 2 + 0.4, mats.corrugatedRust, 0, y + 0.4, d / 4);
    r2.rotation.x = -0.45; parent.add(r2);
  } else if (style === 2) {
    parent.add(boxMesh(w + 0.3, 0.15, d + 0.3, mats.metalDark, 0, y, 0));
    addCrate(parent, rng, rng.range(-w / 3, w / 3), rng.range(-d / 3, d / 3), y + 0.4);
    if (rng.chance(0.5)) addBarrel(parent, rng, rng.range(-w / 3, w / 3), rng.range(-d / 3, d / 3), y + 0.45);
  } else {
    const r = boxMesh(w + 0.5, 0.06, d + 0.5, mats.cloth, 0, y + 0.2, 0);
    r.rotation.z = rng.range(-0.1, 0.1);
    parent.add(r);
  }
  // roof junk: tires, planks, buckets weighing the sheets down
  if (rng.chance(0.6)) {
    const tire = mesh(new THREE.TorusGeometry(0.32, 0.12, 6, 12), mats.tire, rng.range(-w / 3, w / 3), y + 0.2, rng.range(-d / 3, d / 3));
    tire.rotation.x = Math.PI / 2;
    parent.add(tire);
  }
  if (rng.chance(0.5)) {
    const plank = boxMesh(rng.range(1, 2), 0.06, 0.25, mats.wood, rng.range(-w / 3, w / 3), y + 0.15, rng.range(-d / 3, d / 3));
    plank.rotation.y = rng.range(0, 3);
    parent.add(plank);
  }
}
function addTank(parent, rng, x, z, yBase) {
  const mats = MATS();
  const r = rng.range(0.5, 0.9), h = rng.range(1.2, 2.2);
  parent.add(cylMesh(r, r, h, rng.pick([mats.rust, mats.fadedWhite, mats.metal]), x, yBase + h / 2, z, 12));
  parent.add(cylMesh(r * 0.6, r, 0.25, mats.metalDark, x, yBase + h + 0.12, z, 12));
}
function addWalkway(parent, rng, w, d, y) {
  const mats = MATS();
  const dir = rng.sign();
  const walk = boxMesh(rng.range(3, 6), 0.1, 1.1, mats.wood, dir * (w / 2 + 1.5), y, 0);
  parent.add(walk);
  parent.add(boxMesh(walk.geometry.parameters.width, 0.06, 0.06, mats.woodDark, walk.position.x, y + 0.9, walk.position.z + 0.5));
  const rail2 = boxMesh(walk.geometry.parameters.width, 0.06, 0.06, mats.woodDark, walk.position.x, y + 0.9, walk.position.z - 0.5);
  parent.add(rail2);
}
function addDoor(parent, rng, w, d) {
  const mats = MATS();
  parent.add(boxMesh(rng.range(0.9, 1.3), rng.range(1.8, 2.4), 0.1, rng.chance(0.5) ? mats.woodDark : mats.metalDark, rng.range(-w / 4, w / 4), 1.1, d / 2 + 0.04));
}

// One shack "floor" — used by both single shacks and stacked towers
function shackFloor(parent, rng, w, d, h, yBase, opts = {}) {
  const mats = MATS();
  const bodyMat = rng.pick([mats.corrugatedRust, mats.corrugatedGrey, mats.corrugatedGreen, mats.wood, mats.rust, mats.fadedWhite]);
  const body = boxMesh(w, h, d, bodyMat, 0, yBase + h / 2, 0);
  body.rotation.y = rng.range(-0.02, 0.02);
  parent.add(body);
  // patchwork front wall over the body (mismatched panels)
  if (opts.patchwork !== false) patchworkWall(parent, rng, w, h * 0.92, d / 2 + 0.02);
  // back wall patchwork sometimes
  if (rng.chance(0.4)) patchworkWall(parent, rng, w, h * 0.9, d / 2 + 0.02, -1);
  addDoor(parent, rng, w, d);
  barredWindow(parent, rng, rng.range(-w / 3, w / 3), yBase + h * 0.55, d / 2 + 0.06);
  if (rng.chance(0.6)) barredWindow(parent, rng, rng.range(-w / 3, w / 3), yBase + h * 0.5, d / 2 + 0.06);
  if (rng.chance(0.35)) acUnit(parent, rng, rng.range(-w / 3, w / 3), yBase + h * 0.7, d / 2 + 0.2);
  if (rng.chance(0.5)) addAwning(parent, rng, w, d, yBase + h * 0.78);
  if (rng.chance(0.45)) addSign(parent, rng, w, d);
  if (rng.chance(0.4)) leanTo(parent, rng, w, d, rng.sign());
  return body;
}

// ---- building types ----
export function makeShack(rng, heightScale = 1) {
  const g = new THREE.Group();
  const w = rng.range(4, 8), d = rng.range(4, 7), h = rng.range(2.4, 4) * heightScale;
  const elevated = rng.chance(0.35);
  const baseY = elevated ? rng.range(1.2, 2.2) : 0;
  if (elevated) addStilts(g, rng, w, d, baseY);
  shackFloor(g, rng, w, d, h, baseY);
  addRoof(g, rng, w, d, baseY + h + 0.1);
  if (rng.chance(0.55)) waterTank(g, rng, rng.range(-w / 4, w / 4), baseY + h, rng.range(-d / 4, d / 4));
  if (rng.chance(0.6)) addAntenna(g, rng, rng.range(-w / 3, w / 3), baseY + h, rng.range(-d / 3, d / 3));
  if (rng.chance(0.5)) addPipe(g, rng, w / 2 + 0.3, rng.range(-d / 3, d / 3), h * 0.8);
  if (rng.chance(0.4)) addTank(g, rng, w / 2 + 0.8, rng.range(-d / 3, d / 3), 0);
  if (elevated) {
    staircase(g, rng, rng.range(-w / 4, w / 4), d / 2, baseY + 0.4);
    if (rng.chance(0.6)) addWalkway(g, rng, w, d, baseY);
  }
  addBarrel(g, rng, rng.range(-w / 2 - 1, w / 2 + 1), d / 2 + rng.range(0.8, 1.8));
  addCrate(g, rng, rng.range(-w / 2, w / 2), d / 2 + rng.range(0.8, 1.5));
  if (rng.chance(0.4)) addBarrel(g, rng, rng.range(-w / 2, w / 2), -d / 2 - rng.range(0.8, 1.5));
  g.userData = { w, d, h: baseY + h, type: 'shack' };
  return g;
}

// STACKED / TOWERING shack — 2–4 shack floors piled up with offsets,
// external stairs, walkways, rooftop tank + rebar on the unfinished top floor
export function makeStackedShack(rng, heightScale = 1) {
  const mats = MATS();
  const g = new THREE.Group();
  const floors = rng.int(2, 4);
  const baseW = rng.range(5, 8), baseD = rng.range(4.5, 6.5);
  let y = 0, curW = baseW, curD = baseD, totalH = 0;
  const elevated = rng.chance(0.5);
  if (elevated) { const sy = rng.range(1, 2); addStilts(g, rng, baseW, baseD, sy); y = sy; }

  for (let f = 0; f < floors; f++) {
    const fh = rng.range(2.2, 3.2) * heightScale;
    const fw = Math.max(3.2, curW * rng.range(0.75, 1.05));
    const fd = Math.max(3, curD * rng.range(0.75, 1.05));
    const ox = rng.range(-0.7, 0.7), oz = rng.range(-0.6, 0.6);
    const floorGroup = new THREE.Group();
    floorGroup.position.set(ox, y, oz);
    floorGroup.rotation.y = rng.range(-0.06, 0.06);
    shackFloor(floorGroup, rng, fw, fd, fh, 0);
    // floor slab edge (concrete lip) so stacked floors read as separate levels
    const slab = boxMesh(fw + 0.25, 0.18, fd + 0.25, mats.fadedWhite, 0, 0.09, 0);
    floorGroup.add(slab);
    g.add(floorGroup);
    // external stairs up to this floor (except ground)
    if (f > 0) staircase(g, rng, ox + rng.range(-fw / 4, fw / 4), oz + fd / 2, y + 0.3);
    // walkway / balcony on upper floors
    if (f > 0 && rng.chance(0.6)) addWalkway(g, rng, fw, fd, y + 0.15);
    y += fh;
    totalH = y;
    curW = fw; curD = fd;
    // support posts under overhanging upper floor
    if (rng.chance(0.6)) {
      for (const [px, pz] of [[-fw / 2 + 0.3, fd / 2 - 0.3], [fw / 2 - 0.3, fd / 2 - 0.3]]) {
        g.add(boxMesh(0.15, fh, 0.15, mats.woodDark, ox + px, y - fh / 2, oz + pz));
      }
    }
  }
  addRoof(g, rng, curW, curD, totalH + 0.1);
  if (rng.chance(0.7)) waterTank(g, rng, rng.range(-curW / 4, curW / 4), totalH, rng.range(-curD / 4, curD / 4));
  if (rng.chance(0.6)) addAntenna(g, rng, rng.range(-curW / 3, curW / 3), totalH, rng.range(-curD / 3, curD / 3));
  // unfinished top floor: rebar + half slab
  if (rng.chance(0.55)) rebar(g, rng, curW, curD, totalH + 0.1);
  if (rng.chance(0.4)) {
    const half = boxMesh(curW * 0.5, 0.15, curD * 0.6, mats.fadedWhite, rng.range(-curW / 4, curW / 4), totalH + 0.15, 0);
    g.add(half);
  }
  // ground clutter
  addBarrel(g, rng, baseW / 2 + 1, baseD / 2 + 1);
  addCrate(g, rng, -baseW / 2 - 1, baseD / 2 + 1);
  if (rng.chance(0.5)) addCrate(g, rng, rng.range(-2, 2), baseD / 2 + rng.range(1, 2));
  g.userData = { w: baseW + 1.5, d: baseD + 1.5, h: totalH + 0.5, type: 'stacked' };
  return g;
}

export function makeContainerHome(rng, heightScale = 1) {
  const mats = MATS();
  const g = new THREE.Group();
  const count = rng.int(1, 3);
  const cw = 6.1, ch = 2.6, cd = 2.44;
  let maxH = 0;
  for (let i = 0; i < count; i++) {
    const c = boxMesh(cw, ch, cd, rng.pick(mats.containerMats), rng.range(-0.4, 0.4), ch / 2 + i * ch * 0.98, rng.range(-0.3, 0.3));
    if (i > 0 && rng.chance(0.4)) c.rotation.y = rng.range(-0.25, 0.25);
    g.add(c);
    maxH = ch * (i + 1);
    g.add(boxMesh(0.08, 2, 1.6, mats.metalDark, cw / 2 + 0.03, ch / 2 + i * ch * 0.98, 0));
    if (rng.chance(0.7)) g.add(boxMesh(0.08, 0.8, 1, mats.glass, cw / 2 + 0.03, ch / 2 + i * ch * 0.98 + 0.3, rng.range(-0.6, 0.6)));
  }
  if (rng.chance(0.5)) {
    const ext = boxMesh(rng.range(2, 3.5), rng.range(2, 2.8) * heightScale, rng.range(2, 3), mats.corrugatedRust, -cw / 2 - 1.2, 1.2, rng.range(-0.5, 0.5));
    g.add(ext);
    addRoof(g, rng, 3, 2.5, 2.6);
  }
  addRoof(g, rng, cw, cd, maxH + 0.1);
  if (rng.chance(0.6)) waterTank(g, rng, rng.range(-2, 2), maxH, 0);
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
  patchworkWall(g, rng, w, 2.3, d / 2 + 0.02);
  addRoof(g, rng, w, d, h + 0.1);
  barredWindow(g, rng, 0, h - 1.2, d / 2 + 0.06);
  addAntenna(g, rng, 0, h, 0);
  if (rng.chance(0.6)) waterTank(g, rng, 0, h, 0);
  staircase(g, rng, 0, d / 2, h - 2.2);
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
  g.add(boxMesh(w, h, d, rng.pick([mats.corrugatedGrey, mats.corrugatedRust, mats.metal]), 0, h / 2, 0));
  patchworkWall(g, rng, w, h * 0.9, d / 2 + 0.02);
  g.add(boxMesh(rng.range(3, 4.5), rng.range(2.5, 3.2), 0.12, mats.metalDark, rng.range(-w / 4, w / 4), 1.5, d / 2 + 0.05));
  const chim = cylMesh(0.35, 0.4, rng.range(2, 3.5), mats.rustDark, rng.range(-w / 3, w / 3), h + 1, rng.range(-d / 3, d / 3), 10);
  g.add(chim);
  addRoof(g, rng, w, d, h + 0.1);
  addTank(g, rng, w / 2 + 1, 0, 0);
  addTank(g, rng, -w / 2 - 1, 1, 0);
  if (rng.chance(0.7)) {
    const arm = boxMesh(4, 0.25, 0.25, mats.hazard, w / 2 + 1.5, h + 0.8, 0);
    arm.rotation.z = 0.3; g.add(arm);
    g.add(cylMesh(0.02, 0.02, 1.5, mats.metalDark, w / 2 + 3.2, h + 0.2, 0, 6));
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
  const bodyMat = rng.pick([mats.fadedWhite, mats.corrugatedGrey, mats.rust]);
  g.add(boxMesh(w, h, d, bodyMat, 0, h / 2, 0));
  const top = boxMesh(w * rng.range(0.4, 0.7), rng.range(0.8, 1.6), d * 0.6, bodyMat, rng.range(-w / 5, w / 5), h + 0.5, rng.range(-d / 5, d / 5));
  top.rotation.z = rng.range(-0.15, 0.15);
  g.add(top);
  for (let i = 0; i < rng.int(1, 3); i++) {
    g.add(boxMesh(rng.range(0.8, 1.6), rng.range(0.8, 1.4), 0.06, mats.dark, rng.range(-w / 3, w / 3), rng.range(1, h - 0.5), d / 2 + 0.03));
  }
  for (let i = 0; i < 5; i++) {
    const r = boxMesh(rng.range(0.4, 1), rng.range(0.3, 0.7), rng.range(0.4, 1), rng.pick([mats.rock, mats.rust, mats.metalDark]), rng.range(-w / 2, w / 2), 0.3, d / 2 + rng.range(0.5, 1.5));
    r.rotation.set(rng.range(0, 1), rng.range(0, 3), rng.range(0, 1));
    g.add(r);
  }
  if (rng.chance(0.5)) addAntenna(g, rng, rng.range(-w / 3, w / 3), h, 0);
  if (rng.chance(0.5)) rebar(g, rng, w, d, h + 0.2);
  g.userData = { w, d, h, type: 'ruined' };
  return g;
}

export function makeSilo(rng, heightScale = 1) {
  const mats = MATS();
  const g = new THREE.Group();
  const r = rng.range(1.8, 2.6), h = rng.range(5, 8) * heightScale;
  g.add(cylMesh(r, r, h, rng.pick([mats.fadedWhite, mats.rust, mats.metal]), 0, h / 2, 0, 14));
  g.add(cylMesh(r * 0.3, r, 0.8, mats.rustDark, 0, h + 0.4, 0, 14));
  g.add(cylMesh(0.18, 0.18, h * 0.7, mats.rust, r + 0.2, h * 0.35, 0, 8));
  addBarrel(g, rng, r + 1, 1);
  g.userData = { w: r * 2 + 1, d: r * 2 + 1, h, type: 'silo' };
  return g;
}

export function makeBuilding(rng, heightScale = 1) {
  const roll = rng.next();
  if (roll < 0.22) return makeShack(rng, heightScale);
  if (roll < 0.46) return makeStackedShack(rng, heightScale); // towering stacked shacks — the signature look
  if (roll < 0.62) return makeContainerHome(rng, heightScale);
  if (roll < 0.72) return makeTower(rng, heightScale);
  if (roll < 0.86) return makeWorkshop(rng, heightScale);
  if (roll < 0.95) return makeRuined(rng, heightScale);
  return makeSilo(rng, heightScale);
}

// Clothesline between two points (world space) with hanging cloth — village life detail
export function makeClothesline(rng, a, b) {
  const mats = MATS();
  const g = new THREE.Group();
  const va = new THREE.Vector3(a.x, a.y, a.z), vb = new THREE.Vector3(b.x, b.y, b.z);
  const mid = va.clone().add(vb).multiplyScalar(0.5); mid.y -= 0.5; // sag
  const curve = new THREE.QuadraticBezierCurve3(va, mid, vb);
  const lineGeo = new THREE.TubeGeometry(curve, 12, 0.02, 4);
  g.add(mesh(lineGeo, mats.dark, 0, 0, 0));
  const n = rng.int(2, 4);
  for (let i = 1; i <= n; i++) {
    const p = curve.getPoint(i / (n + 1));
    const cloth = boxMesh(rng.range(0.4, 0.7), rng.range(0.5, 0.9), 0.04, rng.pick([mats.cloth, mats.teal, mats.fadedWhite, mats.containerRed]), p.x, p.y - 0.35, p.z);
    cloth.rotation.y = rng.range(0, 3);
    cloth.castShadow = false;
    g.add(cloth);
  }
  return g;
}

// Fence segment for scrapyard perimeter
export function makeFenceRun(rng, length) {
  const mats = MATS();
  const g = new THREE.Group();
  const posts = Math.floor(length / 3);
  for (let i = 0; i <= posts; i++) {
    g.add(boxMesh(0.15, 2.2, 0.15, mats.metalDark, -length / 2 + i * 3, 1.1, 0));
  }
  const panel = boxMesh(length, 1.8, 0.06, rng.pick([mats.corrugatedRust, mats.corrugatedGrey, mats.teal]), 0, 1.1, 0);
  panel.rotation.z = rng.range(-0.02, 0.02);
  g.add(panel);
  const bar = cylMesh(0.03, 0.03, length, mats.metalDark, 0, 2.25, 0, 6);
  bar.rotation.z = Math.PI / 2;
  g.add(bar);
  return g;
}
