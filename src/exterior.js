// Exterior: seeded massing, five façade systems, roofs, plinth/plaza site.

import * as THREE from 'three';
import { M, MM } from './geo.js';
import { FACADES } from './design.js';

const FLOOR_LINE = 4.6; // main hall: two storeys, mezzanine line at 4.6
const PLINTH = 0.4; // platform height (also interior floor level)

/* ------------------------------------------------------------------ */
/* Massing                                                             */
/* ------------------------------------------------------------------ */

function makeMassing(design, rng) {
  const f = design.form.id;
  const masses = [];

  if (f === 'bar') {
    const W = rng.range(32, 40);
    const D = rng.range(20, 25);
    masses.push({ role: 'main', x: 0, z: 0, w: W, d: D, floors: 2, floorH: FLOOR_LINE });
    if (rng.chance(0.65)) {
      const ww = W * rng.range(0.4, 0.6);
      const wd = rng.range(6, 9);
      masses.push({
        role: 'wing', x: rng.range(-W / 2 + ww / 2, W / 2 - ww / 2),
        z: -D / 2 - wd / 2 + 0.4, w: ww, d: wd, floors: 1, floorH: FLOOR_LINE,
      });
    }
  } else if (f === 'lshape') {
    const W = rng.range(30, 36);
    const D = rng.range(17, 21);
    masses.push({ role: 'main', x: 0, z: 0, w: W, d: D, floors: 2, floorH: FLOOR_LINE });
    const side = rng.chance(0.5) ? 1 : -1;
    const ww = rng.range(11, 14);
    const wd = rng.range(22, 27);
    masses.push({
      role: 'wing', x: side * (W / 2 + ww / 2 - 0.3), z: -4,
      w: ww, d: wd, floors: rng.chance(0.5) ? 1 : 2, floorH: FLOOR_LINE,
    });
  } else if (f === 'court') {
    const bw = 34, bd = 11, sw = 9, sd = 30;
    masses.push({ role: 'main', x: 0, z: 12.5, w: bw, d: bd, floors: 1, floorH: 6.2 });
    masses.push({ role: 'back', x: 0, z: -12.5, w: bw, d: bd, floors: 1, floorH: 6.2 });
    masses.push({ role: 'wing', x: -(bw / 2 + sw / 2 - 0.3), z: 0, w: sw, d: sd, floors: 1, floorH: 6.2 });
    masses.push({ role: 'wing', x: bw / 2 + sw / 2 - 0.3, z: 0, w: sw, d: sd, floors: 1, floorH: 6.2 });
  } else if (f === 'stepped') {
    const W = rng.range(34, 40);
    const D = rng.range(22, 26);
    masses.push({ role: 'main', x: 0, z: 0, w: W, d: D, floors: 2, floorH: FLOOR_LINE });
    masses.push({
      role: 'stack', x: rng.range(-2, 2), z: -3, w: W - 8, d: D - 9,
      floors: 1, floorH: 4.4, stackedOn: 'main',
    });
    masses.push({
      role: 'stack2', x: rng.range(-1, 1), z: -4.5, w: W - 16, d: D - 15,
      floors: 1, floorH: 4.4, stackedOn: 'stack',
    });
  } else {
    // podium + tower
    const W = rng.range(34, 40);
    const D = rng.range(22, 26);
    masses.push({ role: 'main', x: 0, z: 0, w: W, d: D, floors: 2, floorH: FLOOR_LINE });
    const tw = rng.range(16, 22);
    const td = rng.range(10, 14);
    masses.push({
      role: 'tower', x: rng.range(-4, 4), z: -3, w: tw, d: td,
      floors: rng.int(3, 4), floorH: 3.6, stackedOn: 'main',
    });
  }

  // resolve stacked base heights
  for (const m of masses) {
    m.baseY = 0;
    if (m.stackedOn) {
      const parent = masses.find((p) => p.role === m.stackedOn);
      m.baseY = parent.baseY + parent.floors * parent.floorH + 0.24;
    }
    m.h = m.floors * m.floorH;
  }
  return masses;
}

/* ------------------------------------------------------------------ */
/* Wall systems (bay-driven, real see-through openings)                */
/* ------------------------------------------------------------------ */

const PITCH = { curtain: 1.45, fins: 1.15, bands: 2.7, punched: 2.6, slats: 0.24 };

function buildWall(B, o) {
  const { cx, cz, ry, w, h, floors, floorH, style, tag, door, spandrelMat, finMat } = o;
  const wallM = M(cx, 0, cz, ry);

  const wbox = (mat, bw, bh, bd, lx, cy, lz) => {
    B.box(mat + '#' + tag, bw, bh, bd, MM(wallM, M(lx, cy, lz)));
  };

  const n = Math.max(1, Math.round(w / PITCH[style]));
  const pitch = w / n;

  // door bay range (ground floor of the entrance wall only)
  let dLo = -1, dHi = -1;
  if (door) {
    const iC = Math.round((door.x + w / 2) / pitch - 0.5);
    const nb = Math.max(1, Math.round(door.w / pitch));
    dLo = Math.max(0, iC - Math.floor((nb - 1) / 2));
    dHi = Math.min(n - 1, dLo + nb - 1);
    dLo = Math.max(0, dHi - nb + 1);
  }
  const doorL = -w / 2 + dLo * pitch;
  const doorR = -w / 2 + (dHi + 1) * pitch;

  const inDoor = (i, floor) => floor === 0 && dLo <= i && dHi >= i;

  for (let floor = 0; floor < floors; floor++) {
    const y0 = floor * floorH;

    // --- door assembly ---
    if (door && floor === 0) {
      const dw = doorR - doorL;
      const dcx = (doorL + doorR) / 2;
      const dh = Math.min(3.5, floorH - 0.7);
      wbox('glass', dw - 0.24, dh - 0.2, 0.06, dcx, dh / 2, -0.04);
      wbox('metal', 0.1, dh, 0.2, doorL + 0.05, dh / 2, 0);
      wbox('metal', 0.1, dh, 0.2, doorR - 0.05, dh / 2, 0);
      wbox('metal', dw, 0.14, 0.22, dcx, dh + 0.07, 0);
      wbox('metal', 0.07, dh - 0.2, 0.14, dcx, dh / 2, 0.01);
      wbox('metal', dw, 0.05, 0.24, dcx, 0.03, 0);
      if (floorH > dh + 0.5) {
        const th = floorH - dh - 0.35;
        wbox('glass', dw - 0.1, th, 0.05, dcx, dh + 0.35 + th / 2, -0.04);
        wbox('metal', dw, 0.1, 0.16, dcx, dh + 0.28, 0);
      }
    }

    // --- bays ---
    for (let i = 0; i < n; i++) {
      if (inDoor(i, floor)) continue;
      const bx = -w / 2 + pitch * (i + 0.5);

      if (style === 'curtain' || style === 'fins' || style === 'slats') {
        wbox(spandrelMat, pitch, 0.95, 0.22, bx, y0 + 0.475, 0);
        const gH = floorH - 1.07;
        wbox('glass', pitch - 0.03, gH, 0.05, bx, y0 + 0.95 + gH / 2, -0.045);
        if (style === 'fins') {
          const fh = floorH - 0.25;
          wbox(finMat, 0.06, fh, 0.34, bx, y0 + 0.15 + fh / 2, 0.17);
        }
        if (style === 'slats') {
          const sh = floorH - 0.3;
          wbox(finMat, 0.05, sh, 0.1, bx, y0 + 0.15 + sh / 2, 0.11);
        }
      } else if (style === 'bands') {
        wbox(spandrelMat, pitch, 1.15, 0.22, bx, y0 + 0.575, 0);
        const gH = floorH - 1.27;
        wbox('glass', pitch - 0.03, gH, 0.05, bx, y0 + 1.15 + gH / 2, -0.045);
      } else if (style === 'punched') {
        const pierW = pitch * 0.42;
        const winH = Math.min(floorH - 1.8, floorH > 5 ? 3.2 : 2.4);
        wbox(spandrelMat, pitch, 1.3, 0.22, bx, y0 + 0.65, 0);
        wbox('glass', pitch - pierW, winH, 0.06, bx, y0 + 1.3 + winH / 2, -0.05);
        const lintelH = floorH - 1.3 - winH;
        if (lintelH > 0.05) {
          wbox(spandrelMat, pitch, lintelH, 0.22, bx, y0 + 1.3 + winH + lintelH / 2, 0);
        }
      }
    }

    // --- verticals at bay boundaries ---
    const doorActive = door && floor === 0;
    for (let j = 0; j <= n; j++) {
      const bx = -w / 2 + j * pitch;
      if (doorActive && bx >= doorL - 0.02 && bx <= doorR + 0.02) continue;

      if (style === 'curtain' || style === 'fins' || style === 'slats') {
        wbox('metal', 0.07, floorH - 0.08, 0.15, bx, y0 + floorH / 2, 0.02);
        // mid transom for tall glass
        const gH = floorH - 1.07;
        if (gH > 3.6) {
          wbox('metal', pitch, 0.12, 0.15, bx + pitch / 2, y0 + 0.95 + Math.min(3.1, gH * 0.55), 0);
        }
      } else if (style === 'bands' && j % 2 === 0) {
        wbox('metal', 0.13, floorH - 1.2, 0.16, bx, y0 + 1.15 + (floorH - 1.2) / 2, 0.02);
      } else if (style === 'punched') {
        const pierW = pitch * 0.42;
        const winH = Math.min(floorH - 1.8, floorH > 5 ? 3.2 : 2.4);
        wbox(spandrelMat, pierW, winH, 0.22, bx, y0 + 1.3 + winH / 2, 0);
      }
    }
  }
}

/* ------------------------------------------------------------------ */
/* Roofs                                                               */
/* ------------------------------------------------------------------ */

function buildRoof(B, m, design, rng, tag) {
  const y = m.baseY + m.h;
  const { x, z, w, d } = m;

  // deck
  B.box('concrete#' + tag, w + 0.2, 0.24, d + 0.2, M(x, y + 0.12, z));

  if (design.parapet === 'glass') {
    const ph = 1.05;
    const postN = Math.max(3, Math.round(w / 1.6));
    for (let i = 0; i <= postN; i++) {
      const px = x - w / 2 - 0.08 + (i * (w + 0.16)) / postN;
      B.box('metal#' + tag, 0.06, ph, 0.06, M(px, y + ph / 2, z + d / 2 + 0.08));
      B.box('metal#' + tag, 0.06, ph, 0.06, M(px, y + ph / 2, z - d / 2 - 0.08));
    }
    const postD = Math.max(3, Math.round(d / 1.6));
    for (let i = 0; i <= postD; i++) {
      const pz = z - d / 2 - 0.08 + (i * (d + 0.16)) / postD;
      B.box('metal#' + tag, 0.06, ph, 0.06, M(x + w / 2 + 0.08, y + ph / 2, pz));
      B.box('metal#' + tag, 0.06, ph, 0.06, M(x - w / 2 - 0.08, y + ph / 2, pz));
    }
    B.box('metal#' + tag, w + 0.3, 0.06, 0.1, M(x, y + ph, z + d / 2 + 0.08));
    B.box('metal#' + tag, w + 0.3, 0.06, 0.1, M(x, y + ph, z - d / 2 - 0.08));
    B.box('metal#' + tag, 0.1, 0.06, d + 0.3, M(x + w / 2 + 0.08, y + ph, z));
    B.box('metal#' + tag, 0.1, 0.06, d + 0.3, M(x - w / 2 - 0.08, y + ph, z));
    B.box('glassRail#' + tag, w + 0.16, ph - 0.2, 0.03, M(x, y + (ph - 0.1) / 2 + 0.06, z + d / 2 + 0.08));
    B.box('glassRail#' + tag, w + 0.16, ph - 0.2, 0.03, M(x, y + (ph - 0.1) / 2 + 0.06, z - d / 2 - 0.08));
    B.box('glassRail#' + tag, 0.03, ph - 0.2, d + 0.16, M(x + w / 2 + 0.08, y + (ph - 0.1) / 2 + 0.06, z));
    B.box('glassRail#' + tag, 0.03, ph - 0.2, d + 0.16, M(x - w / 2 - 0.08, y + (ph - 0.1) / 2 + 0.06, z));
  } else {
    const ph = 1.0;
    const t = 0.2;
    B.box('concrete#' + tag, w + 0.36, ph, t, M(x, y + ph / 2, z + d / 2 + 0.09));
    B.box('concrete#' + tag, w + 0.36, ph, t, M(x, y + ph / 2, z - d / 2 - 0.09));
    B.box('concrete#' + tag, t, ph, d + 0.36, M(x + w / 2 + 0.09, y + ph / 2, z));
    B.box('concrete#' + tag, t, ph, d + 0.36, M(x - w / 2 - 0.09, y + ph / 2, z));
  }

  // seeded roof extras
  const deckY = y + 0.24;
  const greens = rng.int(1, 3);
  for (let i = 0; i < greens; i++) {
    const gw = rng.range(3, Math.max(3.5, w * 0.4));
    const gd = rng.range(2.5, Math.max(3, d * 0.4));
    B.box('grass#' + tag, gw, 0.14, gd,
      M(x + rng.range(-w / 2 + gw / 2 + 1, w / 2 - gw / 2 - 1),
        deckY + 0.07,
        z + rng.range(-d / 2 + gd / 2 + 1, d / 2 - gd / 2 - 1)));
  }
  if (rng.chance(0.6)) {
    const sw = rng.range(2.4, 4.4), sd = rng.range(1.2, 2);
    const sx = x + rng.range(-w / 2 + sw, w / 2 - sw);
    const sz = z + rng.range(-d / 2 + sd, d / 2 - sd);
    B.box('concrete#' + tag, sw + 0.3, 0.3, sd + 0.3, M(sx, deckY + 0.15, sz));
    B.box('glass#' + tag, sw, 0.22, sd, M(sx, deckY + 0.4, sz));
  }
  const mech = rng.int(1, 3);
  for (let i = 0; i < mech; i++) {
    const mw = rng.range(1.2, 2.4), mh = rng.range(0.8, 1.5), md = rng.range(1, 1.8);
    B.box('metal#' + tag, mw, mh, md,
      M(x + rng.range(-w / 2 + mw, w / 2 - mw),
        deckY + mh / 2,
        z - d / 2 + md / 2 + rng.range(0.5, Math.max(1, d * 0.3))));
  }
}

/* ------------------------------------------------------------------ */
/* People                                                              */
/* ------------------------------------------------------------------ */

export function addPerson(B, x, z, ry, rng, yBase = 0) {
  const s = rng.range(0.92, 1.08);
  const skin = 'skin' + rng.int(0, 3);
  const cloth = 'p' + rng.int(0, 5);
  const g = M(x, yBase, z, ry, 0, 0, s, s, s);
  // legs
  B.box('denim#shell', 0.26, 0.8, 0.17, MM(g, M(0, 0.4, 0)));
  // torso
  B.cyl(cloth + '#shell', 0.155, 0.185, 0.75, 8, MM(g, M(0, 1.175, 0)));
  // head
  B.sph(skin + '#shell', 0.115, 1, MM(g, M(0, 1.66, 0)));
}

/* ------------------------------------------------------------------ */
/* Site                                                                */
/* ------------------------------------------------------------------ */

function buildSite(B, design, rng, meta) {
  const { platform, doorX, masses, courtyard } = meta;
  const px = platform.x, pz = platform.z, pw = platform.w, pd = platform.d;
  const front = pz + pd / 2; // platform south edge

  // ground
  B.cyl('grass#ground', 340, 340, 0.02, 48, M(0, -0.01, 0));

  // plinth / plaza platform
  B.box('paving#shell', pw, PLINTH, pd, M(px, PLINTH / 2, pz));

  // paving joints
  const s = design.pavingSpacing;
  for (let x = px - pw / 2 + s; x < px + pw / 2 - 0.1; x += s) {
    B.box('pavingLine#shell', 0.07, 0.02, pd, M(x, PLINTH + 0.01, pz));
  }
  for (let z = pz - pd / 2 + s; z < pz + pd / 2 - 0.1; z += s) {
    B.box('pavingLine#shell', pw, 0.02, 0.07, M(px, PLINTH + 0.01, z));
  }

  // steps down to grade + path
  B.box('paving#shell', 9, 0.267, 0.46, M(doorX, 0.133, front + 0.24));
  B.box('paving#shell', 9, 0.133, 0.46, M(doorX, 0.066, front + 0.7));
  B.box('paving#shell', 6, 0.07, 74, M(doorX, 0.035, front + 1.2 + 37));

  // courtyard garden (courtyard form)
  if (courtyard) {
    const cw = courtyard.w - 7, cd = courtyard.d - 5;
    if (cw > 4 && cd > 3) {
      B.box('grass#shell', cw, 0.06, cd, M(courtyard.x, PLINTH + 0.03, courtyard.z));
    }
  }

  // trees
  const treeCount = rng.int(11, 18);
  const treePts = [];
  for (let attempt = 0; attempt < 260 && treePts.length < treeCount; attempt++) {
    const ang = rng.range(0, Math.PI * 2);
    const dist = rng.range(Math.max(pw, pd) * 0.55 + 4, 110);
    const tx = Math.cos(ang) * dist * 1.15;
    const tz = Math.sin(ang) * dist * 0.95;
    // keep off the platform and the entrance path
    if (Math.abs(tx - px) < pw / 2 + 3 && Math.abs(tz - pz) < pd / 2 + 3) continue;
    if (Math.abs(tx - doorX) < 4.6 && tz > front - 4 && tz < front + 46) continue;
    if (treePts.some((p) => (p[0] - tx) ** 2 + (p[1] - tz) ** 2 < 42)) continue;
    treePts.push([tx, tz]);
  }
  for (const [tx, tz] of treePts) addTree(B, design, rng, tx, tz);

  // courtyard feature tree
  if (courtyard && courtyard.w > 12) {
    addTree(B, design, rng, courtyard.x + rng.range(-3, 3), courtyard.z + rng.range(-1.5, 1.5));
  }

  // benches
  const benchN = rng.int(5, 8);
  for (let i = 0; i < benchN; i++) {
    let bx, bz, bry;
    if (i < 4) {
      bx = doorX + (i % 2 === 0 ? -1 : 1) * rng.range(7, 15);
      bz = front - 1.7;
      bry = rng.chance(0.5) ? 0 : Math.PI;
    } else {
      bx = (i % 2 === 0 ? px - pw / 2 + 1.6 : px + pw / 2 - 1.6);
      bz = pz + rng.range(-pd * 0.3, pd * 0.3);
      bry = i % 2 === 0 ? Math.PI / 2 : -Math.PI / 2;
    }
    addBench(B, bx, bz, bry, PLINTH);
  }
  if (courtyard) {
    addBench(B, courtyard.x - 4, courtyard.z, Math.PI, PLINTH);
    addBench(B, courtyard.x + 4, courtyard.z, Math.PI, PLINTH);
  }

  // lamp posts
  const lampZ = [front + 6.5, front + 17];
  for (const lz of lampZ) {
    addLamp(B, doorX - 4.6, lz);
    addLamp(B, doorX + 4.6, lz);
  }
  addLamp(B, px - pw / 2 + 2.4, front - 4);
  addLamp(B, px + pw / 2 - 2.4, front - 4);

  // sculpture
  if (design.hasSculpture) {
    const sx = doorX + (rng.chance(0.5) ? -1 : 1) * rng.range(9.5, 13.5);
    const sz = front - rng.range(3.5, 6);
    addSculpture(B, design, rng, sx, sz);
  }

  // people outside
  const people = rng.int(9, 15);
  let placedPeople = 0;
  for (let i = 0; i < people; i++) {
    let x, z, ok = false;
    for (let t = 0; t < 24 && !ok; t++) {
      const kind = rng.next();
      if (kind < 0.4) {
        x = doorX + rng.range(-2.6, 2.6);
        z = front + rng.range(4, 32);
      } else if (kind < 0.85) {
        x = doorX + rng.range(-16, 16);
        z = rng.range(meta.main.z + meta.main.d / 2 + 2.5, front - 2);
      } else if (courtyard) {
        x = courtyard.x + rng.range(-courtyard.w / 2 + 2, courtyard.w / 2 - 2);
        z = courtyard.z + rng.range(-courtyard.d / 2 + 1.5, courtyard.d / 2 - 1.5);
      } else {
        x = px + rng.range(-pw / 2 + 2, pw / 2 - 2);
        z = pz + rng.range(-pd / 2 + 2, pd / 2 - 2);
      }
      if (Math.abs(x - px) > pw / 2 - 0.5 || z < pz - pd / 2 + 0.5) continue;
      if (Math.abs(x - doorX) < 1.4 && z > front && z < front + 36) continue; // path line
      ok = true;
    }
    if (ok) {
      addPerson(B, x, z, rng.range(-Math.PI, Math.PI), rng, z > front ? 0 : PLINTH);
      placedPeople++;
    }
  }
  meta.outsidePeople = placedPeople;
}

function addTree(B, design, rng, x, z) {
  const style = rng.pick(design.treeStyles);
  const s = rng.range(0.85, 1.35);
  const leaf = 'leaf' + rng.int(1, 3);
  const g = M(x, 0, z, rng.range(0, 6.28), 0, 0, s, s, s);

  if (style === 'columnar') {
    const h = rng.range(4.2, 6);
    B.cyl('trunk#shell', 0.13, 0.2, h * 0.32, 6, MM(g, M(0, h * 0.16, 0)));
    B.cyl(leaf + '#shell', 0.1, 1.0, h * 0.8, 7, MM(g, M(0, h * 0.32 + h * 0.4, 0)));
  } else if (style === 'pine') {
    const h = rng.range(4.5, 6.5);
    B.cyl('trunk#shell', 0.14, 0.22, h * 0.4, 6, MM(g, M(0, h * 0.2, 0)));
    B.cyl(leaf + '#shell', 0.02, 1.5, h * 0.5, 7, MM(g, M(0, h * 0.5, 0)));
    B.cyl(leaf + '#shell', 0.02, 1.1, h * 0.4, 7, MM(g, M(0, h * 0.75, 0)));
    B.cyl(leaf + '#shell', 0.02, 0.7, h * 0.32, 7, MM(g, M(0, h * 0.95, 0)));
  } else {
    const h = rng.range(2.4, 3.4);
    B.cyl('trunk#shell', 0.15, 0.24, h, 6, MM(g, M(0, h / 2, 0)));
    const blobs = rng.int(2, 4);
    for (let i = 0; i < blobs; i++) {
      const r = rng.range(1.1, 1.7);
      B.sph(leaf + '#shell', r, 0,
        MM(g, M(rng.range(-0.8, 0.8), h + rng.range(-0.2, 0.9), rng.range(-0.8, 0.8))));
    }
  }
}

function addBench(B, x, z, ry, yBase) {
  const g = M(x, yBase, z, ry);
  B.box('wood#shell', 1.9, 0.07, 0.46, MM(g, M(0, 0.44, 0)));
  B.box('wood#shell', 1.9, 0.5, 0.07, MM(g, M(0, 0.72, -0.2)));
  B.box('metal#shell', 0.08, 0.42, 0.4, MM(g, M(-0.78, 0.21, 0)));
  B.box('metal#shell', 0.08, 0.42, 0.4, MM(g, M(0.78, 0.21, 0)));
}

function addLamp(B, x, z) {
  B.box('metal#shell', 0.32, 0.08, 0.32, M(x, 0.04, z));
  B.cyl('metal#shell', 0.05, 0.07, 3.0, 6, M(x, 1.5, z));
  B.box('lamp#shell', 0.55, 0.16, 0.26, M(x, 3.06, z));
}

function addSculpture(B, design, rng, x, z) {
  const kind = rng.int(0, 2);
  B.box('paving#shell', 2.6, 0.12, 2.6, M(x, PLINTH + 0.06, z));
  const y0 = PLINTH + 0.12;
  if (kind === 0) {
    // stacked rotated slabs
    let y = y0;
    for (let i = 0; i < 4; i++) {
      const s = 2.1 - i * 0.4;
      const h = 0.55;
      B.box((i % 2 ? 'accent' : 'metal') + '#shell', s, h, s * 0.7,
        M(x, y + h / 2, z, rng.range(-0.7, 0.7)));
      y += h;
    }
  } else if (kind === 1) {
    // standing arch
    B.torus('accent#shell', 1.7, 0.24, 10, 40, Math.PI, M(x, y0 + 1.7, z, rng.range(-0.6, 0.6)));
    B.box('metal#shell', 0.5, 0.3, 0.5, M(x, y0 + 0.15, z));
  } else {
    // rings on a post
    B.cyl('metal#shell', 0.14, 0.18, 3.2, 8, M(x, y0 + 1.6, z));
    B.torus('accent#shell', 1.0, 0.16, 8, 32, Math.PI * 2, M(x, y0 + 2.6, z, 0, Math.PI / 2.4, 0.4));
    B.torus('wood#shell', 0.7, 0.14, 8, 28, Math.PI * 2, M(x + 0.5, y0 + 3.3, z, 0.8, Math.PI / 3, 0));
  }
}

/* ------------------------------------------------------------------ */
/* Entry point                                                         */
/* ------------------------------------------------------------------ */

/**
 * Build the full exterior shell + site. Returns metadata used by the
 * interior builder and camera framing.
 */
export function buildMassing(B, design, rng) {
  const masses = makeMassing(design, rng);
  const main = masses.find((m) => m.role === 'main');
  const doorX = main.x + design.doorOffset * main.w;

  // façade styles: main gets the design façade, wings may differ
  for (const m of masses) {
    const style = m === main ? design.facade.id : (rng.chance(0.6) ? design.facade.id : rng.pick(FACADES).id);
    const tag = m.baseY > 0 ? 'upper' : 'shell';
    const southTag = m === main ? 'cut' : tag;

    const walls = [
      { cx: m.x, cz: m.z + m.d / 2, ry: 0, w: m.w, tag: southTag },
      { cx: m.x, cz: m.z - m.d / 2, ry: Math.PI, w: m.w, tag },
      { cx: m.x + m.w / 2, cz: m.z, ry: Math.PI / 2, w: m.d, tag },
      { cx: m.x - m.w / 2, cz: m.z, ry: -Math.PI / 2, w: m.d, tag },
    ];

    for (const wall of walls) {
      const isSouth = wall.tag === 'cut';
      buildWall(B, {
        cx: wall.cx, cz: wall.cz, ry: wall.ry, w: wall.w,
        h: m.h, floors: m.floors, floorH: m.floorH,
        style, tag: wall.tag,
        spandrelMat: design.spandrelMat, finMat: design.finMat,
        door: isSouth ? { x: doorX - m.x, w: 3.6 } : null,
      });
    }

    // floor slabs + ground finish for non-main masses
    if (m !== main) {
      for (let i = 1; i < m.floors; i++) {
        B.box('concrete#' + tag, m.w - 0.3, 0.3, m.d - 0.3,
          M(m.x, m.baseY + i * m.floorH - 0.15, m.z));
      }
      B.box(m.baseY > 0 ? 'floorUp#' + tag : 'floor#' + tag,
        m.w - 0.3, 0.08, m.d - 0.3, M(m.x, m.baseY + 0.04, m.z));
    }

    buildRoof(B, m, design, rng, m.baseY > 0 ? 'upper' : 'roof');
  }

  // entrance canopy over the main door
  const zS = main.z + main.d / 2;
  const cw = rng.range(7.5, 10.5);
  const cd = rng.range(3.4, 4.6);
  const cy = rng.range(3.9, 4.35);
  B.box('concrete#roof', cw, 0.32, cd, M(doorX, cy, zS + cd / 2 - 0.15));
  B.box('metal#roof', 0.22, cy, 0.22, M(doorX - cw / 2 + 0.5, cy / 2, zS + cd - 0.6));
  B.box('metal#roof', 0.22, cy, 0.22, M(doorX + cw / 2 - 0.5, cy / 2, zS + cd - 0.6));
  if (design.canopyStyle === 'slats') {
    const n = Math.round(cw / 0.45);
    for (let i = 0; i < n; i++) {
      B.box('wood#roof', 0.09, 0.17, cd - 0.2,
        M(doorX - cw / 2 + 0.3 + (i * (cw - 0.6)) / (n - 1), cy + 0.245, zS + cd / 2 - 0.15));
    }
  } else if (design.canopyStyle === 'beam') {
    B.box('accent#roof', cw + 0.2, 0.5, 0.2, M(doorX, cy - 0.05, zS + cd - 0.2));
  }

  // entrance sconces
  B.box('lamp#shell', 0.18, 0.5, 0.14, M(doorX - 2.7, 2.7, zS + 0.13));
  B.box('lamp#shell', 0.18, 0.5, 0.14, M(doorX + 2.7, 2.7, zS + 0.13));

  // platform bbox over ground-level masses
  let minx = 1e9, maxx = -1e9, minz = 1e9, maxz = -1e9;
  for (const m of masses) {
    if (m.baseY > 0) continue;
    minx = Math.min(minx, m.x - m.w / 2);
    maxx = Math.max(maxx, m.x + m.w / 2);
    minz = Math.min(minz, m.z - m.d / 2);
    maxz = Math.max(maxz, m.z + m.d / 2);
  }
  const margin = 1.9;
  const platform = {
    x: (minx + maxx) / 2,
    z: (minz + maxz) / 2,
    w: maxx - minx + margin * 2,
    d: maxz - minz + margin * 2,
  };

  let courtyard = null;
  if (design.form.id === 'court') {
    // ring: front/back bars at z=±12.5 (d=11), side bars inner faces at ±16.7
    const sideInner = main.w / 2 + 9 / 2 - 0.3 - 9; // = 16.7 for w=34
    courtyard = {
      x: 0, z: 0,
      w: sideInner * 2,
      d: 2 * (12.5 - main.d / 2), // = 14 for d=11
    };
  }

  const meta = {
    masses, main, doorX, platform, courtyard,
    plinthY: PLINTH,
    zFront: platform.z + platform.d / 2,
    hallH: main.h,
  };

  buildSite(B, design, rng, meta);
  return meta;
}
