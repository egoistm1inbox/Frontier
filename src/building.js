// Emits every element of one building as instanced items:
// site & excavation → foundations + rebar → frame → MEP → facade →
// lobby / interiors → roof plant. Damage thresholds & reveal elements
// (spalled stubs, exposed rebar, broken slabs, rubble) are attached too.

import * as THREE from 'three';
import { makeItem } from './pool.js';
import { blastProximity } from './layout.js';
import { Rng, clamp } from './rng.js';

const ACCENTS = ['#2f5f8c', '#8a4636', '#3f7a5f', '#7a6a3f', '#5a4a7a'];

const _e = new THREE.Euler();

function mat(x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Matrix4();
  if (rx || ry || rz) {
    _e.set(rx, ry, rz);
    m.makeRotationFromEuler(_e);
    m.scale(new THREE.Vector3(sx, sy, sz));
  } else {
    m.makeScale(sx, sy, sz);
  }
  m.setPosition(x, y, z);
  return m;
}

export function emitBuilding(b, plan, out) {
  const rng = new Rng(b.seed);
  const { x: cx, z: cz, w, d, floors, id } = b;
  const gh = b.groundH, fh = b.floorH, mh = b.mechH;
  const hasMech = floors >= 6;
  const setback = floors >= 12;
  const mechFloor = hasMech ? floors - 1 : -1;

  const epi = blastProximity(cx, cz, plan.blasts) > 0.8 ? 0.45 : 1;
  const K = (thr, x = cx, z = cz) => (thr * epi) / (0.75 + 0.25 * blastProximity(x, z, plan.blasts));

  const thr = {
    glass: 0.30 + rng.range(0, 0.34),
    lobbyGlass: 0.22 + rng.range(0, 0.24),
    spandrel: 0.46 + rng.range(0, 0.3),
    mullion: 0.52 + rng.range(0, 0.3),
    column: 0.62 + rng.range(0, 0.25),
    slab: 0.70 + rng.range(0, 0.26),
    beam: 0.66 + rng.range(0, 0.26),
    core: 0.78 + rng.range(0, 0.2),
    interior: 0.36 + rng.range(0, 0.3),
    roof: 0.44 + rng.range(0, 0.34),
    rebarKill: 1.1,
  };

  const yF = (f) => (f === 0 ? 0 : gh + (f - 1) * fh);
  const hF = (f) => (f === 0 ? gh : f === mechFloor ? mh : fh);
  const inset = (f) => (setback && f >= floors - 1 ? 2.2 : setback && f >= floors - 2 ? 1.1 : 0);
  const yTop = yF(floors - 1) + hF(floors - 1);

  const cw = clamp(Math.min(w, d) * 0.34, 4.4, 9); // core width (square)
  const cd = cw;
  const glassTint = plan.glassTints[b.tint];
  const spandrelCol = plan.spandrelColors[b.tint];
  const accentCol = ACCENTS[b.tint % ACCENTS.length];

  const put = (pool, m, x, y, z, meta) => {
    (out[pool] ||= []).push(makeItem(m, x, y, z, { ...meta, b: id }));
  };

  // ---------------------------------------------------------- site / works
  put('concrete', mat(cx, 0.06, cz, w + 2.4, 0.12, d + 2.4), cx, 0.06, cz,
    { sys: 'structure', appear: 0.05, kill: K(thr.slab) });

  // excavation pit (visible only early)
  put('dark', mat(cx, -0.6, cz, w + 2.6, 1.4, d + 2.6), cx, -0.6, cz,
    { sys: 'structure', appear: 0, until: 0.11 });
  for (const [sx, sz] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
    const bw = sx ? 1.3 : w + 4.2, bd = sz ? 1.3 : d + 4.2;
    const bx = cx + sx * (w / 2 + 2.2), bz = cz + sz * (d / 2 + 2.2);
    put('soil', mat(bx, 0.24, bz, bw, 0.5, bd), bx, 0.24, bz,
      { sys: 'structure', appear: 0, until: 0.17 });
  }
  for (let i = 0; i < 2; i++) {
    const px = cx + rng.range(-w / 2, w / 2), pz = cz + (d / 2 + 3.4) * rng.sign();
    put('soil', mat(px, 0.5, pz, 3.2, 1.1, 2.6, 0, rng.range(0, 3), 0), px, 0.5, pz,
      { sys: 'structure', appear: 0, until: 0.23 });
  }

  // ---------------------------------------------------------- floor-0 grid
  const grid = (fw, fd) => {
    const nx = Math.max(2, Math.round((fw - 2.4) / 5.6));
    const nz = Math.max(2, Math.round((fd - 2.4) / 5.6));
    const xs = [], zs = [];
    for (let i = 0; i < nx; i++) xs.push(-fw / 2 + 1.2 + (i * (fw - 2.4)) / (nx - 1));
    for (let i = 0; i < nz; i++) zs.push(-fd / 2 + 1.2 + (i * (fd - 2.4)) / (nz - 1));
    const pos = [];
    for (const px of xs) {
      for (const pz of zs) {
        if (Math.abs(px) < cw / 2 + 0.6 && Math.abs(pz) < cd / 2 + 0.6) continue;
        pos.push([px, pz]);
      }
    }
    return pos;
  };
  const cols0 = grid(w, d);

  // ------------------------------------------------------------ foundations
  for (const [px, pz] of cols0) {
    const wx = cx + px, wz = cz + pz;
    put('concrete', mat(wx, -0.1, wz, 1.7, 0.55, 1.7), wx, -0.1, wz,
      { sys: 'structure', appear: 0.055, kill: K(thr.slab, wx, wz) });
    put('matFoot', mat(wx, 0.1, wz, 1.25, 1, 1.25), wx, 0.1, wz,
      { sys: 'rebar', mode: 'rebar', appear: 0.018, until: 0.075,
        show: K(thr.slab, wx, wz), kill: K(thr.rebarKill) });
  }
  // grade beams + their cages
  for (const [ax, az, len] of [
    [0, d / 2, w - 3.4], [0, -d / 2, w - 3.4],
    [w / 2, 0, d - 3.4], [-w / 2, 0, d - 3.4],
  ]) {
    const horiz = ax === 0;
    const bx = cx + ax, bz = cz + az;
    const bw = horiz ? len : 0.5, bd = horiz ? 0.5 : len;
    put('concrete', mat(bx, 0.05, bz, bw, 0.5, bd), bx, 0.05, bz,
      { sys: 'structure', appear: 0.06, kill: K(thr.beam) });
    const nSeg = Math.max(1, Math.round(len / 3));
    const seg = len / nSeg;
    for (let i = 0; i < nSeg; i++) {
      const t = -len / 2 + seg * (i + 0.5);
      const gx = bx + (horiz ? t : 0), gz = bz + (horiz ? 0 : t);
      const sx = horiz ? seg / 3 : 1, sz = horiz ? 1 : seg / 3;
      put('gradeCage', mat(gx, 0.05, gz, sx, 1, sz), gx, 0.05, gz,
        { sys: 'rebar', mode: 'rebar', appear: 0.028, until: 0.075,
          show: K(thr.beam), kill: K(thr.rebarKill) });
    }
  }

  // ------------------------------------------------------------- per floor
  for (let f = 0; f < floors; f++) {
    const y = yF(f), h = hF(f);
    const fw = w - 2 * inset(f), fd = d - 2 * inset(f);
    const colBottom = f === 0 ? 0.25 : y;
    const colTop = y + h - 0.25;
    const colH = Math.max(0.6, colTop - colBottom);
    const slabY = y + h - 0.125;

    const appearCol = 0.12 + 0.36 * (f / floors);
    const appearSlab = appearCol + 0.05;
    const appearMep = 0.54 + 0.11 * (f / floors);
    const appearF = 0.66 + 0.24 * (f / floors);

    // ---- columns + cages + destroyed stubs
    for (const [px, pz] of grid(fw, fd)) {
      const wx = cx + px, wz = cz + pz;
      put('concrete', mat(wx, (colBottom + colTop) / 2, wz, 0.55, colH, 0.55),
        wx, (colBottom + colTop) / 2, wz,
        { sys: 'structure', appear: appearCol + 0.04, kill: K(thr.column, wx, wz) });
      put('cageCol', mat(wx, colBottom, wz, 1, colH / 3.35, 1), wx, colBottom, wz,
        { sys: 'rebar', mode: 'rebar', appear: appearCol, until: appearCol + 0.055,
          show: K(thr.column, wx, wz), kill: K(thr.rebarKill) });
      // destroyed state: spalled stub + bent rebar
      const stubH = clamp(colH * 0.6, 0.5, 1.9);
      put('stubC', mat(wx, colBottom, wz, 1, stubH, 1), wx, colBottom, wz,
        { sys: 'structure', mode: 'reveal', appear: appearCol,
          show: K(thr.column, wx, wz) });
      put('bentR', mat(wx, colBottom + stubH - 0.05, wz, 1, 1, 1, 0, rng.range(0, 6.3), 0),
        wx, colBottom + stubH - 0.05, wz,
        { sys: 'rebar', mode: 'reveal', appear: appearCol,
          show: K(thr.column, wx, wz) });
    }

    // ---- slab + beams + rebar mat + exposed edge strips
    put('concrete', mat(cx, slabY, cz, fw, 0.25, fd), cx, slabY, cz,
      { sys: 'structure', appear: appearSlab, kill: K(thr.slab) });
    put('brokenSlab', mat(cx, slabY, cz, fw, 1, fd), cx, slabY, cz,
      { sys: 'structure', mode: 'reveal', appear: appearSlab, show: K(thr.slab) });

    for (const [ax, az, len] of [
      [0, fd / 2, fw], [0, -fd / 2, fw], [fw / 2, 0, fd - 0.8], [-fw / 2, 0, fd - 0.8],
    ]) {
      const horiz = ax === 0;
      put('concrete',
        mat(cx + ax, y + h - 0.475, cz + az, horiz ? len : 0.4, 0.45, horiz ? 0.4 : len),
        cx + ax, y + h - 0.475, cz + az,
        { sys: 'structure', appear: appearSlab + 0.01, kill: K(thr.beam) });
    }

    // slab rebar mat (visible while the slab is being poured / when destroyed)
    const step = 1.15;
    const nz = Math.max(2, Math.round((fd - 0.6) / step));
    const nx = Math.max(2, Math.round((fw - 0.6) / step));
    for (let i = 1; i < nz; i++) {
      const pz = cz - fd / 2 + 0.3 + (i * (fd - 0.6)) / nz;
      put('rebarBox', mat(cx, slabY - 0.02, pz, fw - 0.35, 0.035, 0.035), cx, slabY - 0.02, pz,
        { sys: 'rebar', mode: 'rebar', appear: appearSlab - 0.04, until: appearSlab + 0.02,
          show: K(thr.slab), kill: K(thr.rebarKill) });
    }
    for (let i = 1; i < nx; i++) {
      const px = cx - fw / 2 + 0.3 + (i * (fw - 0.6)) / nx;
      put('rebarBox', mat(px, slabY + 0.03, cz, 0.035, 0.035, fd - 0.35), px, slabY + 0.03, cz,
        { sys: 'rebar', mode: 'rebar', appear: appearSlab - 0.04, until: appearSlab + 0.02,
          show: K(thr.slab), kill: K(thr.rebarKill) });
    }
    // slab-edge rebar strips: exposed once the facade of this floor is gone
    const edgeShow = K(0.34 + rng.range(0, 0.08));
    put('stripX', mat(cx, slabY - 0.1, cz + fd / 2 - 0.06, fw, 1, 1), cx, slabY - 0.1, cz + fd / 2 - 0.06,
      { sys: 'rebar', mode: 'reveal', appear: appearSlab, show: edgeShow });
    put('stripX', mat(cx, slabY - 0.1, cz - fd / 2 + 0.06, fw, 1, 1), cx, slabY - 0.1, cz - fd / 2 + 0.06,
      { sys: 'rebar', mode: 'reveal', appear: appearSlab, show: edgeShow });
    put('stripZ', mat(cx + fw / 2 - 0.06, slabY - 0.1, cz, 1, 1, fd), cx + fw / 2 - 0.06, slabY - 0.1, cz,
      { sys: 'rebar', mode: 'reveal', appear: appearSlab, show: edgeShow });
    put('stripZ', mat(cx - fw / 2 + 0.06, slabY - 0.1, cz, 1, 1, fd), cx - fw / 2 + 0.06, slabY - 0.1, cz,
      { sys: 'rebar', mode: 'reveal', appear: appearSlab, show: edgeShow });

    // ---- core walls
    const wallH = h - 0.03;
    for (const [sx, sz] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
      const horiz = sx === 0;
      const wx = cx + sx * (cd / 2), wz = cz + sz * (cd / 2);
      put('concrete',
        mat(wx, y + wallH / 2, wz, horiz ? cw : 0.3, wallH, horiz ? 0.3 : cw - 0.6),
        wx, y + wallH / 2, wz,
        { sys: 'structure', appear: appearCol + 0.02, kill: K(thr.core) });
    }

    // ---- elevator doors (fit-out)
    const doorY = (f === 0 ? 0.28 : y + 0.05) + 1.12;
    for (const s of [1, -1]) {
      put('metal', mat(cx, doorY, cz + s * (cd / 2 + 0.05), 1.15, 2.25, 0.09),
        cx, doorY, cz + s * (cd / 2 + 0.05),
        { sys: 'interior', appear: 0.85 + 0.06 * (f / floors), color: '#aeb4ba',
          kill: K(thr.interior) });
    }

    // ---- floor finish
    if (f === 0) {
      put('white', mat(cx, 0.28, cz, fw - 0.6, 0.06, fd - 0.6), cx, 0.28, cz,
        { sys: 'interior', appear: 0.89, color: '#eae8e3', kill: K(thr.interior) });
    } else {
      put('white', mat(cx, y + 0.03, cz, fw - 0.5, 0.05, fd - 0.5), cx, y + 0.03, cz,
        { sys: 'interior', appear: appearSlab + 0.02, color: '#dcdad4', kill: K(thr.interior) });
    }

    // ---- MEP rough-in
    if (f < floors) {
      const risers = [
        { dx: cw / 2 + 0.5, dz: -cd / 2 + 1.2, r: 0.07, col: '#4d8fd1' },
        { dx: -cw / 2 - 0.5, dz: -cd / 2 + 1.2, r: 0.045, col: '#c94f43' },
        { dx: cw / 2 + 0.5, dz: cd / 2 - 1.4, r: 0.058, col: '#5aa06a' },
      ];
      for (const rr of risers) {
        const rx = cx + rr.dx, rz = cz + rr.dz;
        const sc = rr.r / 0.06;
        put('pipe', mat(rx, y + 0.2, rz, sc, h - 0.3, sc), rx, y + 0.2, rz,
          { sys: 'mep', appear: appearMep, color: rr.col, kill: K(thr.interior) });
        // horizontal branch toward the core
        const sgn = rr.dx >= 0 ? -1 : 1;         // direction along +x/-x
        const rotZ = sgn > 0 ? -Math.PI / 2 : Math.PI / 2;
        put('pipe',
          mat(rx + sgn * 1.1, y + h - 0.65, rz, sc, 2.2, sc, 0, 0, rotZ),
          rx + sgn * 1.1, y + h - 0.65, rz,
          { sys: 'mep', appear: appearMep + 0.01, color: rr.col, kill: K(thr.interior) });
      }
      // supply duct along the core
      const dLen = Math.max(2, (fd / 2 - cd / 2) * 0.85);
      const dz0 = cz + cd / 2 + dLen / 2;
      put('metal', mat(cx + cw / 2 - 1.4, y + h - 0.78, dz0, 0.55, 0.32, dLen),
        cx + cw / 2 - 1.4, y + h - 0.78, dz0,
        { sys: 'mep', appear: appearMep + 0.02, color: '#b9c2c8', kill: K(thr.interior) });

      if (f === 0) {
        // gas service entering from the street side
        const gz = cz + d / 2 + 0.1;
        put('pipe', mat(cx + 2.4, 1.1, gz, 0.08 / 0.06, 3.4, 0.08 / 0.06, -Math.PI / 2, 0, 0),
          cx + 2.4, 1.1, gz,
          { sys: 'mep', appear: 0.6, color: '#d9a441', kill: K(thr.interior) });
        put('dark', mat(cx + 3.6, 1.5, gz - 0.3, 0.5, 0.7, 0.35), cx + 3.6, 1.5, gz - 0.3,
          { sys: 'mep', appear: 0.61, kill: K(thr.interior) });
      }
    }

    // ---- facade
    const sides = [
      { horiz: true, s: 1 },   // south (+z) — entrance side
      { horiz: true, s: -1 },  // north
      { horiz: false, s: 1 },  // east
      { horiz: false, s: -1 }, // west
    ];
    const entranceTs = [];
    let entrancePw = 1.6;
    for (const side of sides) {
      const len = side.horiz ? fw : fd;
      const n = Math.max(2, Math.round(len / 1.65));
      const pw = len / n;
      for (let i = 0; i < n; i++) {
        const t = -len / 2 + pw * (i + 0.5);
        const px = side.horiz ? cx + t : cx + side.s * (fw / 2);
        const pz = side.horiz ? cz + side.s * (fd / 2) : cz + t;
        const isEntrance = side.horiz && side.s === 1 && f === 0 &&
          (i === Math.floor(n / 2) || i === Math.floor(n / 2) - 1);
        if (isEntrance) {
          entranceTs.push(t);
          entrancePw = pw;
          continue; // doors go here instead
        }

        if (f === 0) {
          // lobby storefront
          const gH = gh - 1.0;
          put('glass', mat(px, 0.3 + gH / 2, pz, pw, gH, 0.12), px, 0.3 + gH / 2, pz,
            { sys: 'facade', appear: appearF, color: glassTint, kill: K(thr.lobbyGlass, px, pz) });
          put('spandrel', mat(px, gh - 0.35, pz, pw, 0.7, 0.18), px, gh - 0.35, pz,
            { sys: 'facade', appear: appearF, color: spandrelCol, kill: K(thr.spandrel, px, pz) });
        } else if (f === mechFloor) {
          const lh = h - 0.5;
          put('louver', mat(px, y + 0.2 + lh / 2, pz, pw / 1.5, lh / 4.4, 1),
            px, y + 0.2 + lh / 2, pz,
            { sys: 'facade', appear: appearF, color: '#9aa0a6', kill: K(thr.spandrel, px, pz) });
        } else {
          const spH = b.style === 2 ? 1.15 : 0.85;
          const spY = y + h - 0.25 - spH / 2;
          put('spandrel', mat(px, spY, pz, pw, spH, 0.16), px, spY, pz,
            { sys: 'facade', appear: appearF, color: spandrelCol, kill: K(thr.spandrel, px, pz) });
          const gH = h - 0.4 - spH;
          const gY = y + 0.15 + gH / 2;
          put('glass', mat(px, gY, pz, pw, gH, 0.12), px, gY, pz,
            { sys: 'facade', appear: appearF + 0.01, color: glassTint, kill: K(thr.glass, px, pz) });
          // transom under the spandrel
          put('metal', mat(px, y + h - 0.25 - spH, pz, pw, 0.1, 0.15),
            px, y + h - 0.25 - spH, pz,
            { sys: 'facade', appear: appearF + 0.01, color: '#7f858d', kill: K(thr.mullion, px, pz) });
          if (b.style === 1 && i % 2 === 0) {
            const fx = side.horiz ? px : cx + side.s * (fw / 2 + 0.22);
            const fz = side.horiz ? cz + side.s * (fd / 2 + 0.22) : pz;
            put('metal', mat(fx, y + h / 2, fz, side.horiz ? 0.07 : 0.5, h - 0.15, side.horiz ? 0.5 : 0.07),
              fx, y + h / 2, fz,
              { sys: 'facade', appear: appearF + 0.02, color: '#9aa0a6', kill: K(thr.mullion, fx, fz) });
          }
        }

        // vertical mullion at the leading edge of this panel
        const mx = side.horiz ? cx - len / 2 + pw * i : cx + side.s * (fw / 2);
        const mz = side.horiz ? cz + side.s * (fd / 2) : cz - len / 2 + pw * i;
        put('metal', mat(mx, y + h / 2, mz, side.horiz ? 0.1 : 0.16, h - 0.06, side.horiz ? 0.16 : 0.1),
          mx, y + h / 2, mz,
          { sys: 'facade', appear: appearF, color: '#7f858d', kill: K(thr.mullion, mx, mz) });
      }
      // closing mullion at far edge
      const mx = side.horiz ? cx + len / 2 : cx + side.s * (fw / 2);
      const mz = side.horiz ? cz + side.s * (fd / 2) : cz + len / 2;
      put('metal', mat(mx, y + h / 2, mz, side.horiz ? 0.1 : 0.16, h - 0.06, side.horiz ? 0.16 : 0.1),
        mx, y + h / 2, mz,
        { sys: 'facade', appear: appearF, color: '#7f858d', kill: K(thr.mullion, mx, mz) });
    }

    // entrance doors (south, ground) — width follows the panel grid
    if (f === 0 && entranceTs.length) {
      const dz = cz + fd / 2;
      const dw = entrancePw * entranceTs.length;
      const tC = entranceTs.reduce((a, v) => a + v, 0) / entranceTs.length;
      const dx0 = cx + tC;
      const openTop = gh - 0.7; // top of the entrance opening
      const meta = { sys: 'facade', appear: 0.7, color: '#8d939a', kill: K(thr.mullion) };
      // full-height side posts + header
      for (const s of [-1, 1]) {
        put('metal', mat(dx0 + s * dw / 2, 0.3 + (openTop - 0.3) / 2, dz, 0.1, openTop - 0.3, 0.15),
          dx0 + s * dw / 2, 0.3 + (openTop - 0.3) / 2, dz, meta);
      }
      put('metal', mat(dx0, openTop - 0.06, dz, dw + 0.12, 0.12, 0.15), dx0, openTop - 0.06, dz, meta);
      // glazed doors
      put('glass', mat(dx0, 0.3 + 1.28, dz, dw - 0.16, 2.45, 0.07), dx0, 0.3 + 1.28, dz,
        { sys: 'facade', appear: 0.7, color: glassTint, kill: K(thr.lobbyGlass) });
      for (const s of [-1, 1]) {
        put('metal', mat(dx0 + s * dw * 0.25, 0.3 + 1.28, dz, 0.07, 2.45, 0.1),
          dx0 + s * dw * 0.25, 0.3 + 1.28, dz,
          { sys: 'facade', appear: 0.71, color: '#8d939a', kill: K(thr.mullion) });
      }
      // transom glass between door head and lobby head-band
      const tH = openTop - 0.1 - 3.0;
      if (tH > 0.2) {
        put('glass', mat(dx0, 3.0 + tH / 2, dz, dw - 0.16, tH, 0.07), dx0, 3.0 + tH / 2, dz,
          { sys: 'facade', appear: 0.7, color: glassTint, kill: K(thr.lobbyGlass) });
      }
    }
  }

  // -------------------------------------------------------- entrance canopy
  const canZ = cz + d / 2 + 1.35;
  put('metal', mat(cx, 3.8, canZ, Math.min(5.4, w * 0.5), 0.3, 2.7), cx, 3.8, canZ,
    { sys: 'facade', appear: 0.87, color: '#e9ecef', kill: K(thr.mullion) });
  for (const s of [-1, 1]) {
    put('metal', mat(cx + s * Math.min(2.4, w * 0.22), 1.9, canZ + 1.2, 0.14, 3.8, 0.14),
      cx + s * Math.min(2.4, w * 0.22), 1.9, canZ + 1.2,
      { sys: 'facade', appear: 0.87, color: '#e9ecef', kill: K(thr.mullion) });
  }

  // -------------------------------------------------------------- lobby bits
  put('accent', mat(cx + cw * 0.27, 0.28 + 1.5, cz + cd / 2 + 0.1, cw * 0.4, 3.0, 0.16),
    cx + cw * 0.27, 0.28 + 1.5, cz + cd / 2 + 0.1,
    { sys: 'interior', appear: 0.9, color: accentCol, kill: K(thr.interior) });
  put('white', mat(cx + cw * 0.27, 0.28 + 0.5, cz + cd / 2 + 2.1, 2.6, 1.0, 0.9),
    cx + cw * 0.27, 0.28 + 0.5, cz + cd / 2 + 2.1,
    { sys: 'interior', appear: 0.905, color: '#f0f0ee', kill: K(thr.interior) });
  put('dark', mat(cx + cw * 0.27, 0.28 + 1.04, cz + cd / 2 + 2.1, 2.8, 0.08, 1.0),
    cx + cw * 0.27, 0.28 + 1.04, cz + cd / 2 + 2.1,
    { sys: 'interior', appear: 0.907, color: '#3a3f45', kill: K(thr.interior) });
  // ceiling + light coves
  put('white', mat(cx, gh - 0.5, cz, w - 1.4, 0.16, d - 1.4), cx, gh - 0.5, cz,
    { sys: 'interior', appear: 0.9, color: '#f4f4f2', kill: K(thr.interior) });
  for (const s of [-1, 1]) {
    put('light', mat(cx + s * w * 0.22, gh - 0.6, cz, 0.35, 0.07, Math.min(d * 0.55, 9)),
      cx + s * w * 0.22, gh - 0.6, cz,
      { sys: 'interior', appear: 0.91, kill: K(thr.interior) });
  }
  // entrance mat
  put('dark', mat(cx, 0.32, cz + d / 2 - 1.6, 3.2, 0.05, 1.8), cx, 0.32, cz + d / 2 - 1.6,
    { sys: 'interior', appear: 0.9, color: '#23272b', kill: K(thr.interior) });
  // lounge seating
  const lx = cx - w * 0.3, lz = cz + d * 0.05;
  for (const s of [0, 1.5]) {
    put('white', mat(lx + s, 0.28 + 0.36, lz, 0.85, 0.7, 0.85), lx + s, 0.28 + 0.36, lz,
      { sys: 'interior', appear: 0.912, color: '#dfe3e6', kill: K(thr.interior) });
  }
  put('dark', mat(lx + 0.75, 0.28 + 0.2, lz + 1.2, 1.1, 0.36, 0.7), lx + 0.75, 0.28 + 0.2, lz + 1.2,
    { sys: 'interior', appear: 0.913, color: '#4a4038', kill: K(thr.interior) });

  // ------------------------------------------------------------------ roof
  const roofKill = K(thr.roof);
  const fw = w - 2 * inset(floors - 1), fd = d - 2 * inset(floors - 1);
  for (const [ax, az, len, horiz] of [
    [0, fd / 2, fw + 0.6, true], [0, -fd / 2, fw + 0.6, true],
    [fw / 2, 0, fd, false], [-fw / 2, 0, fd, false],
  ]) {
    put('concrete',
      mat(cx + ax, yTop + 0.5, cz + az, horiz ? len : 0.3, 1.0, horiz ? 0.3 : len),
      cx + ax, yTop + 0.5, cz + az,
      { sys: 'roof', appear: 0.93, kill: roofKill });
  }
  // stair/lift overrun
  const phx = cx - fw / 2 + 3.6, phz = cz - fd / 2 + 3.2;
  put('concrete', mat(phx, yTop + 1.6, phz, 4.6, 3.2, 3.4), phx, yTop + 1.6, phz,
    { sys: 'roof', appear: 0.94, kill: roofKill });
  put('metal', mat(phx, yTop + 1.3, phz + 1.75, 1.0, 2.1, 0.1), phx, yTop + 1.3, phz + 1.75,
    { sys: 'roof', appear: 0.945, color: '#8d939a', kill: roofKill });
  // AC plant
  const nUnits = rng.int(2, 4);
  for (let i = 0; i < nUnits; i++) {
    const ux = cx + rng.range(-fw / 2 + 2.4, fw / 2 - 2.4);
    const uz = cz + rng.range(-fd / 2 + 2.4, fd / 2 - 2.4);
    if (ux < phx + 3.4 && uz < phz + 3) continue;
    put('metal', mat(ux, yTop + 0.5, uz, 1.9, 1.0, 1.3, 0, rng.range(0, 0.4), 0),
      ux, yTop + 0.5, uz,
      { sys: 'roof', appear: 0.95, color: '#cdd2d6', kill: roofKill });
    put('metal', mat(ux, yTop + 1.1, uz, 1.0, 0.25, 1.0), ux, yTop + 1.1, uz,
      { sys: 'roof', appear: 0.952, color: '#8f959a', kill: roofKill });
  }
  // vent stacks
  for (let i = 0; i < 2; i++) {
    const vx = cx + rng.range(-fw / 2 + 1.5, fw / 2 - 1.5);
    const vz = cz + rng.range(-fd / 2 + 1.5, fd / 2 - 1.5);
    put('pipe', mat(vx, yTop, vz, 0.22 / 0.06, 1.6, 0.22 / 0.06), vx, yTop, vz,
      { sys: 'roof', appear: 0.95, color: '#9aa0a6', kill: roofKill });
  }
  // antenna on tall towers
  if (floors >= 15) {
    const ax = cx + fw / 2 - 1.3, az = cz + fd / 2 - 1.3;
    put('pipe', mat(ax, yTop, az, 0.6, 7, 0.6), ax, yTop, az,
      { sys: 'roof', appear: 0.96, color: '#b0b4b8', kill: roofKill });
    put('pipe', mat(ax, yTop + 7, az, 1.1, 0.6, 1.1), ax, yTop + 7, az,
      { sys: 'roof', appear: 0.965, color: '#e34d4d', kill: roofKill });
  }

  // ---------------------------------------------------------------- rubble
  const halfDiag = Math.hypot(w, d) / 2;
  const nRubble = 24;
  for (let i = 0; i < nRubble; i++) {
    const inner = i < 9;
    const a = rng.range(0, Math.PI * 2);
    const r = inner ? rng.range(0, 0.55) : rng.range(0.6, 1.2);
    const rx = cx + Math.cos(a) * halfDiag * r;
    const rz = cz + Math.sin(a) * halfDiag * r;
    const s = rng.range(0.5, 1.9);
    const show = K(thr.interior + rng.range(0, 0.25), rx, rz);
    put('rubble',
      mat(rx, 0, rz, s, s * rng.range(0.5, 1), s * rng.range(0.6, 1.2),
        rng.range(-0.25, 0.25), rng.range(0, 6.3), rng.range(-0.25, 0.25)),
      rx, 0, rz,
      { sys: 'structure', mode: 'reveal', appear: 0.3, show });
    if (i % 3 === 0) {
      put('bentR', mat(rx, 0.1, rz, s * 1.4, s * 1.6, s * 1.4, 0, rng.range(0, 6.3), 0),
        rx, 0.1, rz,
        { sys: 'rebar', mode: 'reveal', appear: 0.3, show });
    }
  }

  return { yTop, cw, cols: cols0.length };
}
