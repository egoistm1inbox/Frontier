import * as THREE from 'three';
import { getMaterials, boxMesh, cylMesh, mesh, box, cyl } from './materials.js';

const MATS = () => getMaterials();

function wing(parent, rng, len, chord, mat, x, y, z, broken = false, swept = 0) {
  const w = boxMesh(chord, 0.12, len, mat, x, y, z);
  w.rotation.y = swept;
  if (broken) { w.rotation.z = rng.range(0.2, 0.6) * rng.sign(); w.position.y -= 0.4; }
  parent.add(w);
  return w;
}
function tailFin(parent, rng, mat, x, y, z, h = 2.2) {
  const fin = boxMesh(0.12, h, 1.4, mat, x, y + h / 2, z);
  fin.rotation.x = rng.range(-0.1, 0.1);
  parent.add(fin);
  const stab = boxMesh(0.1, 0.1, 2.6, mat, x, y + 0.2, z);
  parent.add(stab);
}
function engine(parent, rng, mat, x, y, z, r = 0.45, len = 1.6) {
  const e = cylMesh(r, r * 0.85, len, mat, x, y, z, 10);
  e.rotation.x = Math.PI / 2;
  parent.add(e);
  const intake = cylMesh(r * 0.8, r * 0.8, 0.15, MATS().dark, x, y, z + len / 2, 10);
  intake.rotation.x = Math.PI / 2;
  parent.add(intake);
}
function windowsStrip(parent, len, y, z, r) {
  const mats = MATS();
  const n = Math.floor(len / 1.1);
  for (let i = 0; i < n; i++) {
    if (rngChance(0.8)) {
      const w = boxMesh(0.5, 0.45, 0.05, mats.glass, 0, y, z + r + 0.02);
      // place along fuselage axis (z local after rotation handled by caller group orientation)
      w.position.z = -len / 2 + 1 + i * 1.1;
      w.position.x = r + 0.02;
      w.rotation.y = Math.PI / 2;
      parent.add(w);
    }
  }
}
function rngChance(p) { return Math.random() < p; } // visual only

// ---- Airliner / prop plane wreck ----
export function makePlane(rng, opts = {}) {
  const mats = MATS();
  const g = new THREE.Group();
  const scale = opts.scale ?? rng.range(0.9, 1.3);
  const broken = opts.broken ?? rng.chance(0.75);
  const mat = rng.pick([mats.fadedWhite, mats.whitePaint, mats.metalLight, mats.rust]);
  const len = 16 * scale, r = 1.4 * scale;

  // fuselage in two pieces if broken
  const pieces = broken ? 2 : 1;
  for (let p = 0; p < pieces; p++) {
    const segLen = len / pieces;
    const fus = cylMesh(r, r * (p === pieces - 1 ? 0.55 : 0.95), segLen, mat, 0, 0, -len / 2 + segLen / 2 + p * segLen, 14);
    fus.rotation.x = Math.PI / 2;
    g.add(fus);
    if (p === 0) {
      // nose
      const nose = cylMesh(0.05, r, 2.2 * scale, mat, 0, 0, -len / 2 - 1 * scale, 14);
      nose.rotation.x = -Math.PI / 2;
      g.add(nose);
      // cockpit windows
      const cock = boxMesh(r * 1.2, 0.5, 0.8, mats.glass, 0, r * 0.55, -len / 2 - 0.6 * scale);
      g.add(cock);
      // prop
      if (rng.chance(0.6)) {
        const prop = boxMesh(0.12, 3.2 * scale, 0.08, mats.metalDark, 0, 0, -len / 2 - 2.2 * scale);
        prop.rotation.z = rng.range(0, 3);
        g.add(prop);
      }
    }
    if (p === pieces - 1) {
      tailFin(g, rng, mat, 0, 0, len / 2 - 1.2 * scale, 2.4 * scale);
    }
    // windows
    const n = Math.floor(segLen / 1.2);
    for (let i = 0; i < n; i++) {
      if (rng.chance(0.75)) {
        const w = boxMesh(0.05, 0.45, 0.5, mats.glass, r + 0.02, 0.25, -len / 2 + p * segLen + 1 + i * 1.2);
        g.add(w);
        const w2 = w.clone(); w2.position.x = -r - 0.02; g.add(w2);
      }
    }
    // engines under wing area (first piece)
    if (p === 0) {
      engine(g, rng, mats.metal, r + 0.6, -0.4, -len * 0.15, 0.5 * scale, 1.8 * scale);
      engine(g, rng, mats.metal, -r - 0.6, -0.4, -len * 0.15, 0.5 * scale, 1.8 * scale);
    }
  }
  // wings
  const wingY = -0.2, wingZ = -len * 0.12;
  wing(g, rng, 7 * scale, 2.2 * scale, mat, r + 3.2 * scale, wingY, wingZ, broken && rng.chance(0.6));
  wing(g, rng, 7 * scale, 2.2 * scale, mat, -r - 3.2 * scale, wingY, wingZ, broken && rng.chance(0.6));
  // detached wing on ground
  if (broken && rng.chance(0.5)) {
    const dw = boxMesh(2.2 * scale, 0.12, 5 * scale, mat, rng.range(4, 8) * scale, 0.3, rng.range(-4, 4));
    dw.rotation.set(0.2, rng.range(0, 3), 0.3);
    g.add(dw);
  }
  // tilt / bury
  g.rotation.z = rng.range(-0.18, 0.18);
  g.rotation.x = rng.range(-0.12, 0.12);
  if (broken) g.rotation.y = rng.range(0, Math.PI * 2);
  g.userData = { type: 'plane', radius: len * 0.55, length: len };
  return g;
}

// ---- Jet fighter wreck ----
export function makeJet(rng, opts = {}) {
  const mats = MATS();
  const g = new THREE.Group();
  const scale = opts.scale ?? rng.range(0.8, 1.1);
  const broken = opts.broken ?? rng.chance(0.8);
  const mat = rng.pick([mats.metalLight, mats.fadedWhite, mats.metal, mats.rust]);
  const len = 11 * scale, r = 0.75 * scale;

  const fus = cylMesh(r, r * 0.7, len, mat, 0, 0, 0, 12);
  fus.rotation.x = Math.PI / 2;
  g.add(fus);
  const nose = cylMesh(0.04, r, 2.4 * scale, mat, 0, 0, -len / 2 - 1.1 * scale, 12);
  nose.rotation.x = -Math.PI / 2;
  g.add(nose);
  // canopy
  const can = boxMesh(0.7 * scale, 0.45 * scale, 1.8 * scale, mats.glass, 0, r * 0.7, -len * 0.22);
  can.rotation.x = -0.2;
  g.add(can);
  // swept delta wings
  wing(g, rng, 4.2 * scale, 2.6 * scale, mat, r + 1.8 * scale, -0.1, len * 0.18, broken && rng.chance(0.7), 0.5);
  wing(g, rng, 4.2 * scale, 2.6 * scale, mat, -r - 1.8 * scale, -0.1, len * 0.18, broken && rng.chance(0.7), -0.5);
  // tail
  tailFin(g, rng, mat, 0, 0, len / 2 - 0.8 * scale, 1.8 * scale);
  // exhaust
  const ex = cylMesh(r * 0.55, r * 0.7, 0.8, mats.metalDark, 0, 0, len / 2 + 0.3, 10);
  ex.rotation.x = Math.PI / 2;
  g.add(ex);
  // intakes
  engine(g, rng, mats.metalDark, r + 0.3, -0.2, -len * 0.05, 0.3 * scale, 1.2 * scale);
  engine(g, rng, mats.metalDark, -r - 0.3, -0.2, -len * 0.05, 0.3 * scale, 1.2 * scale);
  // broken nose piece on ground
  if (broken && rng.chance(0.5)) {
    const np = cylMesh(0.04, r * 0.8, 1.6 * scale, mat, rng.range(3, 6), 0.4, rng.range(-3, 3), 10);
    np.rotation.set(1.2, rng.range(0, 3), 0.4);
    g.add(np);
  }
  g.rotation.z = rng.range(-0.25, 0.25);
  g.rotation.x = rng.range(-0.15, 0.15);
  if (broken) g.rotation.y = rng.range(0, Math.PI * 2);
  g.userData = { type: 'jet', radius: len * 0.55, length: len };
  return g;
}

// ---- Rocket ----
export function makeRocket(rng, opts = {}) {
  const mats = MATS();
  const g = new THREE.Group();
  const scale = opts.scale ?? rng.range(0.9, 1.4);
  const fallen = opts.fallen ?? rng.chance(0.55);
  const mat = rng.pick([mats.whitePaint, mats.fadedWhite, mats.orangePaint, mats.redPaint]);
  const len = 13 * scale, r = 1.1 * scale;

  const body = cylMesh(r, r, len, mat, 0, 0, 0, 14);
  body.rotation.x = Math.PI / 2;
  g.add(body);
  // bands
  for (let i = 0; i < 3; i++) {
    const band = cylMesh(r + 0.04, r + 0.04, 0.3, mats.metalDark, 0, 0, -len / 3 + i * len / 3, 14);
    band.rotation.x = Math.PI / 2;
    g.add(band);
  }
  const nose = cylMesh(0.05, r, 2.6 * scale, rng.pick([mats.redPaint, mats.orangePaint, mats.metal]), 0, 0, -len / 2 - 1.2 * scale, 14);
  nose.rotation.x = -Math.PI / 2;
  g.add(nose);
  // fins
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    const fin = boxMesh(0.1, 1.6 * scale, 2 * scale, mats.redPaint, Math.cos(a) * (r + 0.6 * scale), Math.sin(a) * (r + 0.6 * scale), len / 2 - 1 * scale);
    fin.rotation.z = a;
    g.add(fin);
  }
  // engine nozzle
  const noz = cylMesh(r * 0.4, r * 0.65, 1, mats.metalDark, 0, 0, len / 2 + 0.4, 12);
  noz.rotation.x = Math.PI / 2;
  g.add(noz);
  // window
  const win = cylMesh(0.35 * scale, 0.35 * scale, 0.1, mats.glass, 0, r + 0.02, -len * 0.25, 10);
  win.rotation.x = Math.PI / 2;
  g.add(win);

  if (fallen) {
    g.rotation.z = Math.PI / 2 + rng.range(-0.15, 0.15);
    g.rotation.y = rng.range(0, Math.PI * 2);
    g.position.y = r + 0.2;
  } else {
    g.rotation.z = rng.range(-0.35, 0.35);
    g.rotation.x = rng.range(-0.35, 0.35);
    g.rotation.y = rng.range(0, Math.PI * 2);
    g.position.y = len / 2 - rng.range(1, 3); // half buried
  }
  g.userData = { type: 'rocket', radius: fallen ? len * 0.5 : r * 2, length: len };
  return g;
}

// ---- Ship / boat hull ----
export function makeShip(rng, opts = {}) {
  const mats = MATS();
  const g = new THREE.Group();
  const scale = opts.scale ?? rng.range(0.9, 1.5);
  const broken = opts.broken ?? rng.chance(0.6);
  const mat = rng.pick([mats.rust, mats.metal, mats.rustDark, mats.containerBlue]);
  const len = 16 * scale, w = 4.5 * scale, h = 3 * scale;

  // hull: main box + bow wedge (rotated box / cone stretched)
  const hull = boxMesh(w, h, len * 0.75, mat, 0, h / 2, len * 0.08);
  g.add(hull);
  const bow = mesh(new THREE.ConeGeometry(w * 0.72, len * 0.35, 4), mat, 0, h / 2, -len * 0.42);
  bow.rotation.x = -Math.PI / 2; bow.rotation.y = Math.PI / 4;
  bow.scale.set(1, 1, h / (w * 0.72) * 0.9);
  g.add(bow);
  // deck
  const deck = boxMesh(w * 0.9, 0.15, len * 0.8, mats.woodDark, 0, h + 0.07, 0);
  g.add(deck);
  // cabin
  const cab = boxMesh(w * 0.6, 1.8 * scale, 3 * scale, mats.fadedWhite, 0, h + 1, len * 0.15);
  g.add(cab);
  const cabRoof = boxMesh(w * 0.7, 0.12, 3.4 * scale, mats.metalDark, 0, h + 1.95 * scale, len * 0.15);
  g.add(cabRoof);
  // funnel / mast
  if (rng.chance(0.7)) {
    const fun = cylMesh(0.5 * scale, 0.6 * scale, 2 * scale, rng.pick([mats.redPaint, mats.metalDark]), 0, h + 1.5 * scale, len * 0.32, 10);
    g.add(fun);
  }
  const mast = cylMesh(0.08, 0.08, 4 * scale, mats.woodDark, 0, h + 2 * scale, -len * 0.25, 6);
  g.add(mast);
  // portholes
  for (let i = 0; i < 4; i++) {
    const p = cylMesh(0.22 * scale, 0.22 * scale, 0.08, mats.glass, w / 2 + 0.02, h * 0.6, -len * 0.25 + i * len * 0.14, 8);
    p.rotation.z = Math.PI / 2;
    g.add(p);
    const p2 = p.clone(); p2.position.x = -w / 2 - 0.02; g.add(p2);
  }
  // broken in half
  if (broken) {
    const stern = boxMesh(w * 0.95, h * 0.9, len * 0.28, mat, rng.range(2, 4) * scale, h * 0.4, len * 0.45);
    stern.rotation.set(0.3, rng.range(0, 2), 0.4);
    g.add(stern);
  }
  g.rotation.z = rng.range(-0.22, 0.22);
  g.rotation.x = rng.range(-0.12, 0.12);
  g.rotation.y = rng.range(0, Math.PI * 2);
  g.position.y = rng.range(0.2, 0.8); // beached, half in sand
  g.userData = { type: 'ship', radius: len * 0.55, length: len };
  return g;
}

// ---- Wrecked car ----
export function makeCar(rng) {
  const mats = MATS();
  const g = new THREE.Group();
  const mat = rng.pick([mats.rust, mats.metal, mats.containerRed, mats.containerBlue, mats.fadedWhite]);
  const body = boxMesh(1.8, 0.55, 4.2, mat, 0, 0.55, 0);
  g.add(body);
  const cab = boxMesh(1.6, 0.5, 2, mats.glass, 0, 1.05, -0.2);
  g.add(cab);
  const wheelGeo = cyl(0.32, 0.32, 0.2, 10);
  for (const [x, z] of [[-0.85, 1.4], [0.85, 1.4], [-0.85, -1.4], [0.85, -1.4]]) {
    const wh = mesh(wheelGeo, mats.tire, x, 0.32, z);
    wh.rotation.z = Math.PI / 2;
    if (rng.chance(0.2)) wh.visible = false;
    g.add(wh);
  }
  if (rng.chance(0.4)) g.rotation.z = rng.range(0.3, 0.8) * rng.sign(); // flipped-ish
  g.rotation.y = rng.range(0, Math.PI * 2);
  g.userData = { type: 'car', radius: 2.4 };
  return g;
}

export function makeWreck(rng, kind) {
  if (kind === 'plane') return makePlane(rng);
  if (kind === 'jet') return makeJet(rng);
  if (kind === 'rocket') return makeRocket(rng);
  if (kind === 'ship') return makeShip(rng);
  if (kind === 'car') return makeCar(rng);
  return makePlane(rng);
}
