// Interior of the main hall: floor/ceiling, mezzanine + stair, shelving runs
// with individually placed books (instanced), furniture, plants, people, lights.

import * as THREE from 'three';
import { M, MDir } from './geo.js';
import { addPerson } from './exterior.js';

const FLOOR_Y = 0.4; // matches the site plinth height

export function buildInterior(B, design, rng, meta) {
  const m = meta.main;
  const doorX = meta.doorX;
  const cx = m.x, cz = m.z;
  const iw = m.w - 0.6, id = m.d - 0.6;
  const x0 = cx - iw / 2, x1 = cx + iw / 2;
  const z0 = cz - id / 2, z1 = cz + id / 2;
  const hallH = m.h;
  const mezzY = m.floorH; // 4.6 for two-storey mains
  const hasMezz = m.floors >= 2 && id >= 15;
  const md = id * 0.42;
  const mezzEdge = z0 + md;
  const mezzTop = mezzY + 0.06;

  const bookInst = []; // { m: Matrix4, c: THREE.Color }
  const lights = [];

  /* ---------------- zone bookkeeping (collision-free placement) -------- */

  function makeZone(bx0, bx1, bz0, bz1) {
    const runs = [];
    const rects = [];
    const pts = [];
    const rectFree = (x, z, hw, hd, margin = 0.35) => {
      if (x - hw < bx0 + 0.15 || x + hw > bx1 - 0.15) return false;
      if (z - hd < bz0 + 0.15 || z + hd > bz1 - 0.15) return false;
      for (const r of rects) {
        if (Math.abs(x - r.x) < hw + r.hw + margin && Math.abs(z - r.z) < hd + r.hd + margin) return false;
      }
      for (const run of runs) {
        const rhw = run.axis === 'x' ? run.len / 2 : 0.32;
        const rhd = run.axis === 'x' ? 0.32 : run.len / 2;
        if (Math.abs(x - run.cx) < hw + rhw + margin && Math.abs(z - run.cz) < hd + rhd + margin) return false;
      }
      return true;
    };
    const addRect = (x, z, hw, hd) => rects.push({ x, z, hw, hd });
    return { bx0, bx1, bz0, bz1, runs, rects, pts, rectFree, addRect };
  }

  const ground = makeZone(x0, x1, z0, z1);
  const mezz = hasMezz
    ? makeZone(x0 + 0.3, x1 - 0.3, z0 + 0.3, mezzEdge - 0.3)
    : null;

  /* ---------------- floor / ceiling / mezzanine ------------------------ */

  B.box('floor#shell', iw, 0.08, id, M(cx, FLOOR_Y - 0.04, cz));
  B.box('ceiling#roof', iw, 0.16, id, M(cx, hallH - 0.08, cz));

  if (hasMezz) {
    // slab + finishes
    B.box('concrete#shell', iw, 0.3, md, M(cx, mezzY - 0.15, z0 + md / 2));
    B.box('floorUp#shell', iw - 0.1, 0.06, md - 0.05, M(cx, mezzTop - 0.03, z0 + md / 2));
    B.box('ceiling#shell', iw, 0.05, md, M(cx, mezzY - 0.175, z0 + md / 2));

    // edge railing (gap at the stair arrival, east end)
    const railX0 = x0 + 0.2;
    const railX1 = x1 - 1.35;
    const railLen = railX1 - railX0;
    if (railLen > 1) {
      const railMid = (railX0 + railX1) / 2;
      B.box('glassRail#shell', railLen, 0.9, 0.03, M(railMid, mezzTop + 0.55, mezzEdge));
      B.box('metal#shell', railLen, 0.05, 0.09, M(railMid, mezzTop + 1.03, mezzEdge));
      const posts = Math.max(2, Math.round(railLen / 1.5));
      for (let i = 0; i <= posts; i++) {
        const px = railX0 + (i * railLen) / posts;
        B.box('metal#shell', 0.05, 1.03, 0.05, M(px, mezzTop + 0.515, mezzEdge));
      }
    }

    // stair: 16 treads rising along the east wall toward the mezz edge
    const rise = (mezzTop - FLOOR_Y) / 16;
    const tread = 0.3;
    const stairX = x1 - 0.62;
    const zTop = mezzEdge + 0.15; // centre of top tread
    for (let i = 0; i < 16; i++) {
      const zc = zTop + (15 - i) * tread;
      const top = FLOOR_Y + (i + 1) * rise;
      B.box('concrete#shell', 1.1, rise, tread + 0.02, M(stairX, top - rise / 2, zc));
    }
    // open-side handrail
    const railStX = x1 - 1.19;
    for (let i = 0; i <= 14; i += 2) {
      const zc = zTop + (15 - i) * tread;
      const top = FLOOR_Y + (i + 1) * rise;
      B.box('metal#shell', 0.04, 0.9, 0.04, M(railStX, top + 0.45, zc));
    }
    {
      const i0 = 0, i1 = 14;
      const zA = zTop + (15 - i0) * tread;
      const zB = zTop + (15 - i1) * tread;
      const yA = FLOOR_Y + (i0 + 1) * rise + 0.9;
      const yB = FLOOR_Y + (i1 + 1) * rise + 0.9;
      const dz = zB - zA, dy = yB - yA;
      const L = Math.hypot(dz, dy);
      B.box('metal#shell', 0.05, 0.07, L,
        MDir(railStX, (yA + yB) / 2, (zA + zB) / 2, new THREE.Vector3(0, dy, dz)));
    }
    // keep furniture off the stair
    ground.addRect(stairX, (zTop + zTop + 15 * tread) / 2, 0.75, 2.6);
  }

  /* ---------------- shelf runs ---------------------------------------- */

  function shelfRun(run, zone) {
    const {
      cx: rx, cz: rz, len, axis,
      yBase = FLOOR_Y,
      levels = [0.15, 0.57, 0.99, 1.41, 1.83],
      height = 2.15,
      doubleSide = true,
      face = 1,
      kid = false,
    } = run;

    const depth = kid ? 0.34 : 0.42;
    const boardT = 0.035;
    const nUnits = Math.max(1, Math.round(len));
    const total = nUnits;
    const mat = 'wood';
    const matB = 'woodDark';

    const sbox = (matName, bu, bv, by, bw, bh, bd, tag = 'shell') => {
      if (axis === 'x') B.box(matName + '#' + tag, bw, bh, bd, M(rx + bu, by, rz + bv));
      else B.box(matName + '#' + tag, bd, bh, bw, M(rx + bv, by, rz + bu));
    };

    // boards + panels
    for (const lvl of levels) {
      sbox(mat, 0, 0, yBase + lvl - boardT / 2, total, boardT, depth);
    }
    for (let i = 0; i <= nUnits; i++) {
      sbox(matB, -total / 2 + i, 0, yBase + height / 2, 0.04, height, depth);
    }
    sbox(mat, 0, 0, yBase + height + 0.02, total + 0.05, 0.045, depth + 0.05);
    sbox(matB, 0, 0, yBase + 0.06, total - 0.06, 0.12, depth - 0.08);
    if (doubleSide) {
      sbox(matB, 0, 0, yBase + height / 2 - 0.03, total, height - 0.12, 0.03);
    } else {
      sbox(matB, 0, face * (-depth / 2 + 0.015), yBase + height / 2 - 0.03,
        total, height - 0.12, 0.03);
    }

    // books
    const sides = doubleSide ? [1, -1] : [face];
    const baseQ = axis === 'x'
      ? new THREE.Quaternion()
      : new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI / 2, 0));

    let u = -total / 2 + 0.03;
    const uEnd = total / 2 - 0.05;
    while (u < uEnd) {
      if (bookInst.length > 15000) break;
      if (rng.chance(0.07)) {
        u += rng.range(0.02, 0.07);
        continue;
      }
      const bw = rng.range(0.018, 0.046);
      if (u + bw > uEnd) break;

      const lying = rng.chance(kid ? 0.06 : 0.045);
      if (lying) {
        const lw = rng.range(0.19, 0.24);
        const stack = rng.int(2, 3);
        const lvl = levels[Math.floor(rng.next() * levels.length)];
        for (const side of sides) {
          const bd = rng.range(0.13, 0.17);
          const across = doubleSide
            ? side * (0.03 + bd / 2)
            : face * (bd / 2 - depth / 2 + 0.05);
          for (let k = 0; k < stack; k++) {
            pushBook(u + lw / 2, across, yBase + lvl + 0.017 + k * 0.036,
              lw, 0.034, bd, 0, axis, rx, rz);
          }
        }
        u += lw + rng.range(0.01, 0.05);
        continue;
      }

      const bh = rng.range(0.19, kid ? 0.26 : 0.34);
      const bd = rng.range(0.14, 0.185) * design.bookDepthBias;
      const tilt = rng.chance(0.1)
        ? rng.range(0.05, 0.16) * (rng.chance(0.5) ? 1 : -1)
        : 0;

      for (const side of sides) {
        for (const lvl of levels) {
          if (rng.chance(0.06)) continue; // occasional gap
          const across = doubleSide
            ? side * (0.03 + bd / 2)
            : face * (bd / 2 - depth / 2 + 0.03);
          pushBook(u + bw / 2, across, yBase + lvl,
            bw, bh, bd, tilt, axis, rx, rz, depth, doubleSide, face, side);
        }
      }
      u += bw + rng.range(0.001, 0.007);
    }

    if (zone) zone.pts.push(
      axis === 'x'
        ? { x: rx, z: rz + (doubleSide ? 1.1 : face * 1.1) }
        : { x: rx + (doubleSide ? 1.1 : face * 1.1), z: rz }
    );
  }

  function pushBook(u, across, shelfTop, w, h, bd, tilt, axis, rx, rz,
    depth, doubleSide, face, side) {
    const cT = Math.cos(tilt), sT = Math.sin(tilt);
    const y = shelfTop + (h / 2) * cT + (w / 2) * Math.abs(sT);
    const pos = new THREE.Vector3();
    const qLean = axis === 'x'
      ? new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, tilt))
      : new THREE.Quaternion().setFromEuler(new THREE.Euler(tilt, 0, 0));
    const qBase = axis === 'x'
      ? new THREE.Quaternion()
      : new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI / 2, 0));
    const q = qLean.multiply(qBase);

    if (axis === 'x') pos.set(rx + u, y, rz + across);
    else pos.set(rx + across, y, rz + u);

    const mtx = new THREE.Matrix4().compose(pos, q, new THREE.Vector3(w, h, bd));
    const col = new THREE.Color(rng.pick(design.bookColors));
    col.offsetHSL(0, rng.range(-0.03, 0.03), rng.range(-0.07, 0.07));
    bookInst.push({ m: mtx, c: col });
  }

  /* ---------------- layout -------------------------------------------- */

  const aisle = design.aisleWidth;

  function addAxisXRows(zone, zStart, zEnd, maxRows) {
    const pitch = 0.42 + aisle;
    const zd = zEnd - zStart;
    let n = Math.max(1, Math.min(maxRows, Math.floor((zd + aisle) / pitch)));
    while (n > 1 && n * 0.42 + (n - 1) * aisle > zd) n--;
    const span = n * 0.42 + (n - 1) * aisle;
    let z = zStart + (zd - span) / 2 + 0.21;
    for (let i = 0; i < n; i++) {
      const againstWall = z - 0.21 < zone.bz0 + 0.55;
      const len = (zone.bx1 - zone.bx0) - 1.2;
      if (len > 13) {
        const gap = 1.9;
        const seg = (len - gap) / 2;
        zone.runs.push({ cx: cx - (gap / 2 + seg / 2), cz: z, len: seg, axis: 'x', doubleSide: true });
        zone.runs.push({ cx: cx + (gap / 2 + seg / 2), cz: z, len: seg, axis: 'x', doubleSide: true });
      } else {
        zone.runs.push({
          cx, cz: z, len, axis: 'x',
          doubleSide: !againstWall, face: 1,
        });
      }
      if (i < n - 1) zone.pts.push({ x: cx, z: z + 0.21 + aisle / 2 });
      z += 0.42 + aisle;
    }
  }

  function addSideRuns(zone, zStart, zEnd) {
    const len = zEnd - zStart;
    if (len < 2.5) return;
    const mid = (zStart + zEnd) / 2;
    zone.runs.push({ cx: x0 + 0.55, cz: mid, len, axis: 'z', doubleSide: false, face: 1 });
    zone.runs.push({ cx: x1 - 0.55, cz: mid, len, axis: 'z', doubleSide: false, face: -1 });
  }

  function tryTable(zone, tx, tz, w = 1.6, d = 0.85) {
    if (!zone.rectFree(tx, tz, w / 2 + 0.4, d / 2 + 0.5, 0.3)) return false;
    addTable(tx, tz, 0, w, d);
    zone.addRect(tx, tz, w / 2, d / 2);
    zone.pts.push({ x: tx, z: tz + d / 2 + 0.75 });
    zone.pts.push({ x: tx, z: tz - d / 2 - 0.75 });
    return true;
  }

  const frontZ0 = hasMezz ? mezzEdge + 5.3 : z0 + 0.6;
  const frontZ1 = z1 - 0.45;

  // stacks under the mezzanine (quiet zone)
  if (hasMezz) addAxisXRows(ground, z0 + 0.65, mezzEdge - 1.0, 2);

  if (design.layout.id === 'rows') {
    addAxisXRows(ground, frontZ0, frontZ1 - 2.35, 3);
  } else if (design.layout.id === 'perimeter') {
    addSideRuns(ground, frontZ0, frontZ1 - 0.6);
    const islN = rng.int(2, 3);
    let iz = frontZ0 + 1.9;
    for (let i = 0; i < islN; i++) {
      const len = rng.range(6, 9.5);
      if (iz + 0.4 > frontZ1 - 1.4) break;
      ground.runs.push({ cx: cx + rng.range(-2.5, 2.5), cz: iz, len, axis: 'x', doubleSide: true });
      iz += 0.42 + aisle + 1.15;
    }
  } else {
    // gallery: side stacks + open central axis
    addSideRuns(ground, frontZ0, frontZ1 - 0.6);
    const axisZ = (frontZ0 + frontZ1) / 2;
    // rug in the middle of the axis
    if (ground.rectFree(cx, axisZ, 2.4, 1.7, 0.2)) {
      B.box('rug#shell', 5.4, 0.025, 3.4, M(cx, FLOOR_Y + 0.013, axisZ));
      ground.addRect(cx, axisZ, 2.7, 1.7);
    }
  }

  // service desk near the entrance (placed before window tables so it gets a spot)
  {
    const spots = [
      { x: cx + iw * 0.28, z: z1 - 3.4 },
      { x: cx - iw * 0.28, z: z1 - 3.4 },
      { x: cx + iw * 0.3, z: frontZ0 - 1.6 },
      { x: cx - iw * 0.3, z: frontZ0 - 1.6 },
      { x: doorX + 4.5, z: z1 - 3.0 },
      { x: cx + iw * 0.3, z: z1 - 1.75 },
      { x: cx - iw * 0.3, z: z1 - 1.75 },
    ];
    for (const s of spots) {
      if (ground.rectFree(s.x, s.z, 2.1, 1.3, 0.4)) {
        addDesk(s.x, s.z, 0);
        ground.addRect(s.x, s.z, 2.0, 1.2);
        ground.pts.push({ x: s.x, z: s.z - 1.6 });
        break;
      }
    }
  }

  // window-side reading tables (front strip)
  {
    const tz = z1 - 1.2;
    const cand = [];
    const step = 5.6;
    for (let x = x0 + 3.2; x <= x1 - 3.2; x += step) cand.push(x + rng.range(-0.6, 0.6));
    rng.shuffle(cand);
    let placed = 0;
    for (const tx of cand) {
      if (placed >= (design.layout.id === 'rows' ? 3 : 4)) break;
      if (tryTable(ground, tx, tz)) placed++;
    }
  }

  // lounge chairs by the glass
  {
    const loungeSpots = [
      { x: x0 + 3.4, z: z1 - 1.9 }, { x: x1 - 3.4, z: z1 - 1.9 },
      { x: x0 + 3.4, z: frontZ0 + 1.6 }, { x: x1 - 3.4, z: frontZ0 + 1.6 },
    ];
    rng.shuffle(loungeSpots);
    let n = 0;
    for (const s of loungeSpots) {
      if (n >= 2) break;
      if (ground.rectFree(s.x, s.z, 0.85, 0.85, 0.3)) {
        addLounge(s.x, s.z, s.z > z1 - 2.5 ? Math.PI : 0);
        ground.addRect(s.x, s.z, 0.8, 0.8);
        ground.pts.push({ x: s.x + 1.2, z: s.z });
        n++;
      }
    }
    // side table between lounges
    if (n === 2 && ground.rectFree(loungeSpots[0].x + 1.6, loungeSpots[0].z, 0.35, 0.35, 0.2)) {
      B.cyl('wood#shell', 0.3, 0.26, 0.5, 10, M(loungeSpots[0].x + 1.6, FLOOR_Y + 0.25, loungeSpots[0].z));
    }
  }

  // children's corner
  if (design.hasKids) {
    const corners = [
      { x: x0 + 3.1, z: frontZ0 + 2.9 },
      { x: x1 - 3.1, z: frontZ0 + 2.9 },
    ];
    rng.shuffle(corners);
    for (const c of corners) {
      if (ground.rectFree(c.x, c.z, 2.4, 2.3, 0.3)) {
        B.cyl('rug#shell', 2.3, 2.3, 0.026, 26, M(c.x, FLOOR_Y + 0.013, c.z));
        ground.addRect(c.x, c.z, 2.3, 2.3);
        // low shelves
        shelfRun({ cx: c.x, cz: c.z - 1.7, len: 4, axis: 'x', yBase: FLOOR_Y, levels: [0.14, 0.5, 0.86, 1.2], height: 1.35, doubleSide: false, face: 1, kid: true }, null);
        ground.addRect(c.x, c.z - 1.7, 2, 0.35);
        // tiny table + chairs
        B.cyl('wood#shell', 0.55, 0.5, 0.05, 14, M(c.x, FLOOR_Y + 0.47, c.z + 0.4));
        B.cyl('metal#shell', 0.06, 0.09, 0.45, 8, M(c.x, FLOOR_Y + 0.23, c.z + 0.4));
        for (let i = 0; i < 4; i++) {
          const a = (i / 4) * Math.PI * 2 + 0.4;
          addChair(c.x + Math.cos(a) * 1.15, c.z + 0.4 + Math.sin(a) * 1.15, -a + Math.PI / 2, 0.72);
        }
        ground.pts.push({ x: c.x, z: c.z + 1.6 });
        break;
      }
    }
  }

  // plants scattered around
  {
    let made = 0;
    for (let t = 0; t < 40 && made < 8; t++) {
      const px = rng.range(x0 + 1, x1 - 1);
      const pz = rng.range(frontZ0 - (hasMezz ? 4.5 : 0), z1 - 0.9);
      if (!ground.rectFree(px, pz, 0.5, 0.5, 0.25)) continue;
      addPlant(px, pz);
      ground.addRect(px, pz, 0.45, 0.45);
      made++;
    }
  }

  /* ---------------- mezzanine furnishing ------------------------------- */

  if (hasMezz) {
    // stacks against the back wall
    mezz.runs.push({ cx, cz: z0 + 0.85, len: iw - 1.4, axis: 'x', doubleSide: false, face: 1 });
    if (md > 6.4) {
      mezz.runs.push({ cx, cz: z0 + 2.7, len: iw - 3.4, axis: 'x', doubleSide: true });
    }
    // tables along the railing overlooking the hall
    const tz = mezzEdge - 1.15;
    for (const tx of [cx - iw * 0.26, cx, cx + iw * 0.26]) {
      if (mezz.rectFree(tx, tz, 1.15, 0.9, 0.35)) {
        addTable(tx, tz, 0, 1.5, 0.8);
        mezz.addRect(tx, tz, 0.95, 0.7);
        mezz.pts.push({ x: tx, z: tz - 1.0 });
      }
    }
    // a plant or two upstairs
    for (let t = 0; t < 20; t++) {
      const px = rng.range(x0 + 1, x1 - 1);
      const pz = rng.range(z0 + 1.4, mezzEdge - 0.8);
      if (!mezz.rectFree(px, pz, 0.5, 0.5, 0.25)) continue;
      addPlant(px, pz, mezzTop);
      mezz.addRect(px, pz, 0.45, 0.45);
      break;
    }
  }

  /* ---------------- build all runs ------------------------------------- */

  for (const run of ground.runs) shelfRun({ ...run, yBase: FLOOR_Y }, ground);
  if (hasMezz) for (const run of mezz.runs) shelfRun({ ...run, yBase: mezzTop }, mezz);

  /* ---------------- lights --------------------------------------------- */

  const lightPts = [];
  if (hasMezz) {
    lightPts.push({ x: cx - iw * 0.3, y: 3.95, z: z0 + md * 0.5, panel: 'under' });
    lightPts.push({ x: cx + iw * 0.3, y: 3.95, z: z0 + md * 0.5, panel: 'under' });
    const fm = (frontZ0 + z1) / 2;
    lightPts.push({ x: cx - iw * 0.26, y: hallH - 2.2, z: fm, panel: 'pendant' });
    lightPts.push({ x: cx + iw * 0.26, y: hallH - 2.2, z: fm, panel: 'pendant' });
    lightPts.push({ x: cx - iw * 0.24, y: hallH - 1.6, z: z0 + md * 0.45, panel: 'ceil' });
    lightPts.push({ x: cx + iw * 0.24, y: hallH - 1.6, z: z0 + md * 0.45, panel: 'ceil' });
  } else {
    const n = iw > 26 ? 4 : 2;
    for (let i = 0; i < n; i++) {
      const lx = cx + (i - (n - 1) / 2) * (iw / (n + 0.4));
      lightPts.push({ x: lx, y: hallH - 1.9, z: cz + rng.range(-id * 0.15, id * 0.15), panel: 'pendant' });
    }
  }

  for (const L of lightPts) {
    lights.push({ x: L.x, y: L.y, z: L.z, base: 1 });
    if (L.panel === 'pendant') {
      B.box('fixture#shell', 1.9, 0.11, 0.3, M(L.x, L.y, L.z));
      B.box('metal#shell', 0.02, hallH - L.y - 0.1, 0.02, M(L.x - 0.75, (L.y + hallH) / 2, L.z));
      B.box('metal#shell', 0.02, hallH - L.y - 0.1, 0.02, M(L.x + 0.75, (L.y + hallH) / 2, L.z));
      B.box('fixture#roof', 2.3, 0.07, 1.1, M(L.x, hallH - 0.17, L.z));
    } else if (L.panel === 'under') {
      B.cyl('fixture#shell', 0.3, 0.3, 0.07, 14, M(L.x, L.y, L.z));
      B.box('fixture#shell', 1.5, 0.05, 1.0, M(L.x, mezzY - 0.21, L.z));
    } else {
      B.box('fixture#roof', 2.3, 0.07, 1.2, M(L.x, hallH - 0.17, L.z));
    }
  }

  /* ---------------- people --------------------------------------------- */

  const spots = ground.pts.map((p) => ({ ...p, y: FLOOR_Y }));
  if (hasMezz) for (const p of mezz.pts) spots.push({ ...p, y: mezzTop });
  const people = rng.int(6, 10);
  let placedPeople = 0;
  for (let t = 0; t < 80 && placedPeople < people; t++) {
    const p = rng.pick(spots);
    const px = p.x + rng.range(-0.7, 0.7);
    const pz = p.z + rng.range(-0.7, 0.7);
    if (px < x0 + 0.7 || px > x1 - 0.7 || pz < z0 + 0.7 || pz > z1 - 0.7) continue;
    const onMezz = p.y > FLOOR_Y + 1;
    if (onMezz) {
      if (pz > mezzEdge - 0.6) continue;
      if (!mezz.rectFree(px, pz, 0.3, 0.3, 0.1)) continue;
    } else {
      if (!ground.rectFree(px, pz, 0.3, 0.3, 0.1)) continue;
    }
    addPerson(B, px, pz, rng.range(-Math.PI, Math.PI), rng, p.y);
    placedPeople++;
  }

  return {
    bookInst,
    lights,
    hasMezz,
    floorY: FLOOR_Y,
    frontZ0,
    stats: {
      shelfRuns: ground.runs.length + (hasMezz ? mezz.runs.length : 0),
      people: placedPeople,
    },
  };

  /* ---------------- furniture builders --------------------------------- */

  function addTable(tx, tz, ry, w = 1.6, d = 0.85) {
    const g = M(tx, FLOOR_Y, tz, ry);
    const put = (mat, bw, bh, bd, lx, ly, lz, lry = 0) => {
      const local = M(lx, ly, lz, lry);
      B.box(mat + '#shell', bw, bh, bd, mul(g, local));
    };
    put('wood', w, 0.045, d, 0, 0.735, 0);
    const ix = w / 2 - 0.09, iz = d / 2 - 0.09;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      put('metal', 0.055, 0.71, 0.055, sx * ix, 0.355, sz * iz);
    }
    // chairs N/S/E/W
    addChair(tx, tz - d / 2 - 0.36, 0);
    addChair(tx, tz + d / 2 + 0.36, Math.PI);
    addChair(tx - w / 2 - 0.36, tz, Math.PI / 2);
    addChair(tx + w / 2 + 0.36, tz, -Math.PI / 2);
  }

  function addChair(ax, az, ry, s = 1) {
    const g = M(ax, FLOOR_Y, az, ry, 0, 0, s, s, s);
    const put = (mat, bw, bh, bd, lx, ly, lz, lrx = 0) => {
      B.box(mat + '#shell', bw, bh, bd, mul(g, M(lx, ly, lz, 0, lrx)));
    };
    put('fabric', 0.44, 0.05, 0.44, 0, 0.44, 0);
    put('fabric', 0.44, 0.48, 0.05, 0, 0.7, -0.2, -0.1);
    const ix = 0.18, iz = 0.18;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      put('metal', 0.04, 0.42, 0.04, sx * ix, 0.21, sz * iz);
    }
  }

  function addLounge(ax, az, ry) {
    const g = M(ax, FLOOR_Y, az, ry);
    const put = (mat, bw, bh, bd, lx, ly, lz, lrx = 0) => {
      B.box(mat + '#shell', bw, bh, bd, mul(g, M(lx, ly, lz, 0, lrx)));
    };
    put('fabric', 0.72, 0.3, 0.7, 0, 0.35, 0);
    put('fabric', 0.72, 0.62, 0.14, 0, 0.75, -0.3, -0.16);
    put('fabric', 0.13, 0.3, 0.66, -0.32, 0.62, 0.02);
    put('fabric', 0.13, 0.3, 0.66, 0.32, 0.62, 0.02);
    put('woodDark', 0.08, 0.2, 0.08, -0.3, 0.1, -0.28);
    put('woodDark', 0.08, 0.2, 0.08, 0.3, 0.1, -0.28);
    put('woodDark', 0.08, 0.2, 0.08, -0.3, 0.1, 0.28);
    put('woodDark', 0.08, 0.2, 0.08, 0.3, 0.1, 0.28);
  }

  function addDesk(dx, dz, ry) {
    const g = M(dx, FLOOR_Y, dz, ry);
    const put = (mat, bw, bh, bd, lx, ly, lz, lry = 0) => {
      B.box(mat + '#shell', bw, bh, bd, mul(g, M(lx, ly, lz, lry)));
    };
    // main run + side return (L shape, front faces +Z)
    put('wood', 3.1, 1.0, 0.14, 0, 0.5, 0.42);
    put('wood', 0.14, 1.0, 1.5, -1.48, 0.5, -0.3);
    put('wood', 3.35, 0.05, 0.9, 0, 1.03, 0.3);
    put('woodDark', 2.7, 0.04, 0.4, 0, 0.74, -0.15);
    // monitors facing staff (-Z)
    for (const mx of [-0.62, 0.62]) {
      put('metal', 0.24, 0.02, 0.16, mx, 0.78, -0.2);
      put('metal', 0.05, 0.2, 0.05, mx, 0.88, -0.2);
      put('screen', 0.56, 0.35, 0.03, mx, 1.16, -0.22);
    }
    // stool behind the desk (staff side, -Z)
    const sx = 0.4, sz = -1.15;
    B.cyl('metal#shell', 0.04, 0.05, 0.66, 8, mul(g, M(sx, 0.33, sz)));
    B.cyl('fabric#shell', 0.21, 0.21, 0.06, 12, mul(g, M(sx, 0.7, sz)));
    // a couple of books on the counter
    put('accent', 0.2, 0.04, 0.15, 1.1, 1.08, 0.2, 0.4);
    put('fabric', 0.18, 0.035, 0.14, 1.12, 1.12, 0.24, 0.2);
  }

  function addPlant(px, pz, yBase = FLOOR_Y) {
    B.cyl('concrete#shell', 0.27, 0.21, 0.38, 10, M(px, yBase + 0.19, pz));
    B.cyl('soil#shell', 0.24, 0.24, 0.03, 10, M(px, yBase + 0.38, pz));
    B.cyl('trunk#shell', 0.03, 0.045, 0.55, 6, M(px, yBase + 0.65, pz));
    const leaf = 'leaf' + rng.int(1, 3);
    const blobs = rng.int(2, 3);
    for (let i = 0; i < blobs; i++) {
      B.sph(leaf + '#shell', rng.range(0.26, 0.4), 0,
        M(px + rng.range(-0.2, 0.2), yBase + rng.range(0.9, 1.25), pz + rng.range(-0.2, 0.2)));
    }
  }

  function mul(a, b) {
    return new THREE.Matrix4().multiplyMatrices(a, b);
  }
}
