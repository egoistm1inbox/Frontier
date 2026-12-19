import * as THREE from 'three';

// Exterior: plinth, curtain-wall facades, entrance portal, roofscape and the
// seed-driven accent volumes (cantilever, tower). The shell is emitted into a
// builder that the viewer can fade out for the cutaway view.

const UP = new THREE.Vector3(0, 1, 0);

export function faceFrame(spec, face) {
  const { W, D } = spec;
  const half = (v) => v / 2;
  switch (face) {
    case 0: // south, +z
      return { face, center: new THREE.Vector3(0, 0, half(D)), u: new THREE.Vector3(1, 0, 0), n: new THREE.Vector3(0, 0, 1), len: W, bays: spec.cols, bayLen: spec.bx };
    case 1: // east, +x
      return { face, center: new THREE.Vector3(half(W), 0, 0), u: new THREE.Vector3(0, 0, -1), n: new THREE.Vector3(1, 0, 0), len: D, bays: spec.rows, bayLen: spec.bz };
    case 3: // west, -x
      return { face, center: new THREE.Vector3(-half(W), 0, 0), u: new THREE.Vector3(0, 0, 1), n: new THREE.Vector3(-1, 0, 0), len: D, bays: spec.rows, bayLen: spec.bz };
    default: // north, -z
      return { face, center: new THREE.Vector3(0, 0, -half(D)), u: new THREE.Vector3(-1, 0, 0), n: new THREE.Vector3(0, 0, -1), len: W, bays: spec.cols, bayLen: spec.bx };
  }
}

function frameBasis(f) {
  const basis = new THREE.Matrix4().makeBasis(f.u, UP, f.n);
  return new THREE.Quaternion().setFromRotationMatrix(basis);
}

export function placeOnFace(f, lx, ly, lz) {
  return new THREE.Vector3()
    .copy(f.center)
    .addScaledVector(f.u, lx)
    .addScaledVector(UP, ly)
    .addScaledVector(f.n, lz);
}

function place(f, q, b, key, sx, sy, sz, lx, ly, lz) {
  const p = placeOnFace(f, lx, ly, lz);
  b.boxQ(key, sx, sy, sz, p.x, p.y, p.z, q);
}

const CLADDING_KEY = { concrete: 'concreteShell', wood: 'woodShell', metal: 'metalShell' };

export function buildExterior(ctx) {
  const { spec, b, roofB, rng } = ctx;
  const { W, D, baseY, height, levels, entrance } = spec;

  buildPlinth(ctx);
  for (let face = 0; face < 4; face++) buildFacade(ctx, face);
  buildCorners(ctx);
  buildEntrance(ctx);
  buildAccents(ctx);
  buildRoof(ctx);

  // returns nothing: geometry accumulates in b / roofB
}

// ---------------------------------------------------------------------------

function buildPlinth(ctx) {
  const { spec, b } = ctx;
  const { W, D, baseY } = spec;
  const pad = 2.6;
  // base slab the whole building sits on
  b.box('concrete', W + pad, baseY, D + pad, 0, baseY / 2, 0);
  // shadow gap / reveal line
  b.box('metal', W + pad + 0.06, 0.08, D + pad + 0.06, 0, baseY - 0.18, 0);
  b.box('concrete', W + 0.5, 0.12, D + 0.5, 0, baseY + 0.02, 0);
  b.box('concreteDark', W + 0.7, 0.06, D + 0.7, 0, baseY - 0.34, 0);
}

function buildFacade(ctx, face) {
  const { spec, b, rng } = ctx;
  const { baseY, levels, facade, entrance, hall } = spec;
  const f = faceFrame(spec, face);
  const q = frameBasis(f);
  const isEntranceFace = face === entrance.face;
  const isHallFace = hall.enabled && hall.face === face;
  const solidKey = CLADDING_KEY[facade.cladding];
  const bayLen = f.bayLen;
  const bays = f.bays;

  for (const level of levels) {
    const y0 = baseY + level.y0;
    const y1 = baseY + level.y1;
    const bh = facade.bandHeight;
    const glassH = level.height - bh - 0.08;
    const ground = level.index === 0;
    const inHallLevel = isHallFace && level.index <= 1;

    // spandrel / slab edge band, interrupted where the double-height hall runs
    const segments = isHallFace && level.index === 1
      ? [[-f.len / 2, hall.u0], [hall.u1, f.len / 2]]
      : [[-f.len / 2, f.len / 2]];
    for (const [a, bb] of segments) {
      const len = bb - a;
      if (len < 0.25) continue;
      place(f, q, b, 'concreteShell', len, bh, 0.34, (a + bb) / 2, y0 + bh / 2, 0.02);
    }

    for (let i = 0; i < bays; i++) {
      const inHallBay = inHallLevel && i >= hall.start && i < hall.start + hall.bays;
      if (inHallBay) continue;

      const lx = -f.len / 2 + (i + 0.5) * bayLen;
      const inEntrance = isEntranceFace && ground && i >= entrance.start && i < entrance.start + entrance.bays;
      if (inEntrance) continue;

      const solid = facade.style !== 'ribbon' && rng.bool(facade.solidRatio);
      if (solid) {
        const ph = level.height - 0.12;
        const pw = bayLen - 0.16;
        // clad bay with a framed slot window: mass + shadow on the facade
        place(f, q, b, solidKey, pw, ph, 0.26, lx, y0 + level.height / 2, -0.09);
        const slotW = Math.min(pw * 0.68, 2.7);
        const slotH = Math.min(0.6, ph * 0.16);
        const slotY = y0 + level.height * 0.55;
        place(f, q, b, 'glassDeep', slotW, slotH, 0.05, lx, slotY, 0.055);
        place(f, q, b, 'metalShell', slotW + 0.16, 0.07, 0.2, lx, slotY + slotH / 2 + 0.035, 0.06);
        place(f, q, b, 'metalShell', slotW + 0.16, 0.07, 0.2, lx, slotY - slotH / 2 - 0.035, 0.06);
        // metal jambs frame the panel
        for (const sx of [-1, 1]) {
          place(f, q, b, 'metalShell', 0.07, ph, 0.3, lx + (sx * pw) / 2, y0 + level.height / 2, -0.02);
        }
        place(f, q, b, 'metalShell', pw + 0.14, 0.07, 0.3, lx, y0 + level.height - 0.1, -0.02);
      } else {
        place(f, q, b, 'glass', bayLen - 0.16, glassH, 0.04, lx, y0 + bh + glassH / 2, 0.02);
        if (facade.style !== 'ribbon' && level.height > 3.6) {
          place(f, q, b, 'metalShell', bayLen - 0.12, 0.07, 0.14, lx, y0 + bh + glassH * 0.55, 0.05);
        }
        if (rng.bool(0.18)) {
          place(f, q, b, 'glowWarm', bayLen * 0.3, 0.05, 0.05, lx, y1 - 0.45, -0.35);
        }
      }

      if (facade.style !== 'ribbon' || i % 2 === 0) {
        place(f, q, b, 'metalShell', 0.1, glassH, 0.2, -f.len / 2 + i * bayLen, y0 + bh + glassH / 2, 0.06);
      }
      // intermediate verticals at the facade module
      if (!solid && facade.style !== 'ribbon') {
        const sub = Math.max(1, Math.round(bayLen / facade.mullionSpacing));
        for (let k = 1; k < sub; k++) {
          place(f, q, b, 'metalShell', 0.07, glassH, 0.17, lx - bayLen / 2 + (k * bayLen) / sub, y0 + bh + glassH / 2, 0.055);
        }
      }

      if (facade.style === 'fins') {
        const d = facade.finDepth;
        place(f, q, b, 'concreteShell', 0.16, glassH + bh, d, -f.len / 2 + i * bayLen, y0 + (glassH + bh) / 2, d / 2);
      }
    }

    if (facade.style !== 'ribbon') {
      place(f, q, b, 'metalShell', 0.1, glassH, 0.2, f.len / 2, y0 + bh + glassH / 2, 0.06);
    }
  }

  // ---- double-height glazed reading hall ---------------------------------
  if (isHallFace) {
    const bh = facade.bandHeight;
    const yTop = baseY + levels[1].y1 - 0.12;
    const yBot = baseY + bh;
    const h = yTop - yBot;
    for (let i = hall.start; i < hall.start + hall.bays; i++) {
      const lx = -f.len / 2 + (i + 0.5) * bayLen;
      place(f, q, b, 'glass', bayLen - 0.18, h, 0.04, lx, yBot + h / 2, 0.02);
      // full-height mullions
      place(f, q, b, 'metalShell', 0.11, h, 0.22, -f.len / 2 + i * bayLen, yBot + h / 2, 0.06);
      // slim mid transom
      place(f, q, b, 'metalShell', bayLen - 0.14, 0.06, 0.16, lx, yBot + h * 0.62, 0.05);
      // warm interior wash at the top of the glazed hall
      place(f, q, b, 'glowWarm', bayLen * 0.55, 0.05, 0.1, lx, yTop - 0.5, -0.3);
    }
    place(f, q, b, 'metalShell', 0.11, h, 0.22, -f.len / 2 + (hall.start + hall.bays) * bayLen, yBot + h / 2, 0.06);
    // base upstand
    place(f, q, b, 'metalShell', hall.bays * bayLen, 0.12, 0.24, (hall.u0 + hall.u1) / 2, yBot - 0.02, 0.04);
  }

  if (facade.style === 'fins' || (facade.style === 'mixed' && rng.bool(0.5))) {
    const d = facade.finDepth * 1.15;
    place(f, q, b, 'concreteShell', f.len, 0.22, d, 0, baseY + 0.55, d / 2);
  }
}

function buildCorners(ctx) {
  const { spec, b } = ctx;
  const { W, D, baseY, height } = spec;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      b.box('concreteShell', 0.55, height + 0.2, 0.55, (sx * W) / 2, baseY + height / 2, (sz * D) / 2);
    }
  }
}

function buildEntrance(ctx) {
  const { spec, b, rng } = ctx;
  const { baseY, entrance, floors } = spec;
  const f = faceFrame(spec, entrance.face);
  const q = frameBasis(f);
  const width = entrance.width;
  const lx = -f.len / 2 + (entrance.start + entrance.bays / 2) * f.bayLen;
  const groundH = spec.levels[0].height;
  const doorH = Math.min(3.4, groundH - 1.0);
  const canopyY = baseY + doorH + 0.55;

  // recessed portal: side cheeks + soffit
  for (const s of [-1, 1]) {
    place(f, q, b, 'concreteShell', 0.5, doorH + 0.7, 1.5, lx + (s * width) / 2 - s * 0.25, baseY + (doorH + 0.7) / 2, -0.75);
  }
  place(f, q, b, 'concreteDark', width + 1.0, 0.5, 1.6, lx, canopyY - 0.3, -0.8);

  // glass doors + frames
  const doors = 4;
  for (let i = 0; i < doors; i++) {
    const dx = lx - width / 2 + ((i + 0.5) * width) / doors;
    place(f, q, b, 'glassDeep', width / doors - 0.14, doorH - 0.1, 0.05, dx, baseY + doorH / 2, 0.02);
    place(f, q, b, 'metalShell', 0.08, doorH, 0.14, lx - width / 2 + (i * width) / doors, baseY + doorH / 2, 0.05);
  }
  place(f, q, b, 'metalShell', width, 0.12, 0.18, lx, baseY + doorH, 0.05);
  place(f, q, b, 'metalShell', width, 0.08, 0.18, lx, baseY + doorH - 2.15, 0.05);

  // cantilevered canopy
  const canopyOut = rng.float(2.9, 4.1);
  const canopyW = width + 2.0;
  place(f, q, b, 'concreteShell', canopyW, 0.26, canopyOut, lx, canopyY, canopyOut / 2 + 0.3);
  // accent fascia on the leading edge
  place(f, q, b, 'accent', canopyW, 0.3, 0.09, lx, canopyY - 0.02, canopyOut + 0.28);
  // warm cove under the canopy
  place(f, q, b, 'glowWarm', canopyW - 0.8, 0.035, 0.08, lx, canopyY - 0.14, canopyOut * 0.6);
  place(f, q, b, 'glowWarm', canopyW - 0.8, 0.035, 0.08, lx, canopyY - 0.14, canopyOut * 0.95);
  // slender supports
  for (const s of [-1, 1]) {
    const cx = lx + s * (canopyW / 2 - 0.55);
    place(f, q, b, 'metalShell', 0.14, canopyY - 0.13, 0.14, cx, (canopyY - 0.13) / 2, canopyOut - 0.45);
    place(f, q, b, 'metalShell', 0.4, 0.04, 0.4, cx, 0.02, canopyOut - 0.45);
  }

  // steps down to the plaza
  const steps = 3;
  for (let i = 0; i < steps; i++) {
    const h = baseY - (i * baseY) / steps;
    place(f, q, b, 'paving', width + 2.6 + i * 0.5, h, 0.5, lx, h / 2, 0.9 + i * 0.5);
  }

  // signage monolith
  const signX = lx + (rng.bool() ? 1 : -1) * (width / 2 + 2.9);
  place(f, q, b, 'concreteShell', 0.9, 2.3, 0.35, signX, baseY + 1.15, 2.2);
  place(f, q, b, 'accent', 0.5, 0.36, 0.05, signX, baseY + 1.7, 2.4);
  place(f, q, b, 'glowCool', 0.5, 0.06, 0.05, signX, baseY + 1.44, 2.4);
}

function buildAccents(ctx) {
  const { spec, b, rng } = ctx;
  const { baseY, height, levels, accents } = spec;

  // ---- cantilevered reading box -------------------------------------------
  const c = accents.cantilever;
  if (c.enabled) {
    const f = faceFrame(spec, c.face);
    const q = frameBasis(f);
    const lvl = levels[c.level];
    const bw = c.bays * f.bayLen - 0.5;
    const lx = rng.float(-f.len / 4, f.len / 4);
    const cy = baseY + lvl.y0 + lvl.height * 0.5;
    const out = c.depth;
    const h = c.height;

    // warm timber volume with a dark shadow gap and a deep glazed slot
    place(f, q, b, 'woodShell', bw, h, out, lx, cy, out / 2);
    place(f, q, b, 'metalShell', bw + 0.06, 0.12, out + 0.06, lx, cy - h / 2 + 0.06, out / 2);
    place(f, q, b, 'metalShell', bw + 0.06, 0.1, out + 0.06, lx, cy + h / 2 - 0.05, out / 2);
    const slotH = Math.min(1.35, h * 0.5);
    place(f, q, b, 'glassDeep', bw * 0.88, slotH, 0.06, lx, cy + 0.04, out + 0.015);
    place(f, q, b, 'metal', bw * 0.9, 0.07, 0.16, lx, cy + 0.04 + slotH / 2, out + 0.05);
    place(f, q, b, 'metal', bw * 0.9, 0.07, 0.16, lx, cy + 0.04 - slotH / 2, out + 0.05);
    // mullions across the slot
    for (let i = 1; i < 4; i++) {
      place(f, q, b, 'metal', 0.06, slotH, 0.15, lx - (bw * 0.88) / 2 + (i * bw * 0.88) / 4, cy + 0.04, out + 0.05);
    }
    // soffit light + a hairline accent along the leading edge
    place(f, q, b, 'glowWarm', bw * 0.7, 0.035, 0.07, lx, cy - h / 2 - 0.02, out * 0.62);
    place(f, q, b, 'accent', bw, 0.06, 0.05, lx, cy + h / 2 + 0.005, out + 0.03);
  }

  // ---- slender corner tower ------------------------------------------------
  const t = accents.tower;
  if (t.enabled) {
    const tx = (t.sx * spec.W) / 2 - (t.sx * t.width) / 2;
    const tz = (t.sz * spec.D) / 2 - (t.sz * t.depth) / 2;
    const top = baseY + height + t.extra;
    b.box('concreteShell', t.width, top - baseY, t.depth, tx, baseY + (top - baseY) / 2, tz);
    b.box('accent', t.width + 0.12, 0.3, t.depth + 0.12, tx, top + 0.15, tz);
    // vertical slit glazing on the two outward faces
    const slitH = top - baseY - 1.4;
    b.box('glassDeep', 0.24, slitH, 0.1, tx, baseY + 0.7 + slitH / 2, tz + (t.sz * t.depth) / 2);
    b.box('glassDeep', 0.1, slitH, 0.24, tx + (t.sx * t.width) / 2, baseY + 0.7 + slitH / 2, tz);
    // louvre accent near the top
    for (let i = 0; i < 5; i++) {
      b.box('metalShell', t.width + 0.3, 0.08, t.depth + 0.3, tx, top - 1.6 - i * 0.42, tz);
    }
    // glow slot
    b.box('glowWarm', t.width * 0.5, 0.06, 0.06, tx, top - 3.4, tz + (t.sz * t.depth) / 2 + 0.06);
  }
}

// ---------------------------------------------------------------------------
// Roofscape

function buildRoof(ctx) {
  const { spec, roofB, rng } = ctx;
  const { W, D, baseY, height, atrium, roof } = spec;
  const top = baseY + height;
  const t = 0.45;

  // ---- roof slab with the atrium opening ----------------------------------
  const shape = new THREE.Shape();
  shape.moveTo(-W / 2, -D / 2);
  shape.lineTo(W / 2, -D / 2);
  shape.lineTo(W / 2, D / 2);
  shape.lineTo(-W / 2, D / 2);
  shape.closePath();
  const hole = new THREE.Path();
  hole.moveTo(atrium.x0, atrium.z0);
  hole.lineTo(atrium.x1, atrium.z0);
  hole.lineTo(atrium.x1, atrium.z1);
  hole.lineTo(atrium.x0, atrium.z1);
  hole.closePath();
  shape.holes.push(hole);

  const slabGeo = new THREE.ExtrudeGeometry(shape, { depth: t, bevelEnabled: false, curveSegments: 1 });
  slabGeo.rotateX(Math.PI / 2);
  roofB.add('concrete', slabGeo, new THREE.Matrix4().makeTranslation(0, top + 0.02, 0));
  slabGeo.dispose();

  // roof finish (paver field, inset)
  const finGeo = new THREE.ShapeGeometry(shape);
  finGeo.rotateX(-Math.PI / 2);
  roofB.add('paving', finGeo, new THREE.Matrix4().makeTranslation(0, top + 0.03, 0));
  finGeo.dispose();

  // parapet
  const p = roof.parapet;
  roofB.box('concreteShell', W, p, 0.36, 0, top + p / 2, D / 2 - 0.18);
  roofB.box('concreteShell', W, p, 0.36, 0, top + p / 2, -D / 2 + 0.18);
  roofB.box('concreteShell', 0.36, p, D, W / 2 - 0.18, top + p / 2, 0);
  roofB.box('concreteShell', 0.36, p, D, -W / 2 + 0.18, top + p / 2, 0);
  // metal coping
  roofB.box('metal', W, 0.05, 0.44, 0, top + p, D / 2 - 0.18);
  roofB.box('metal', W, 0.05, 0.44, 0, top + p, -D / 2 + 0.18);
  roofB.box('metal', 0.44, 0.05, D, W / 2 - 0.18, top + p, 0);
  roofB.box('metal', 0.44, 0.05, D, -W / 2 + 0.18, top + p, 0);

  // ---- crown of vertical fins --------------------------------------------
  if (roof.crown) {
    const faces = rng.bool(0.5) ? [rng.int(0, 3)] : [rng.int(0, 3), rng.int(0, 3)];
    const finH = rng.float(1.4, 2.7);
    const finD = rng.float(0.45, 0.85);
    const seen = new Set();
    for (const face of faces) {
      if (seen.has(face)) continue;
      seen.add(face);
      const f = faceFrame(spec, face);
      const q = frameBasis(f);
      const n = Math.max(2, Math.round(f.len / 0.95));
      for (let i = 0; i <= n; i++) {
        const u = -f.len / 2 + (i * f.len) / n;
        place(f, q, roofB, 'concreteShell', 0.13, finH, finD, u, top + p + finH / 2, -finD / 2 + 0.2);
      }
      place(f, q, roofB, 'concreteShell', f.len, 0.16, finD, 0, top + p + finH, -finD / 2 + 0.2);
      place(f, q, roofB, 'glowWarm', f.len - 0.6, 0.04, 0.07, 0, top + p + finH - 0.24, -finD / 2 + 0.2);
    }
  }

  // ---- skylight / lantern above the atrium --------------------------------
  const kerb = 0.22;
  for (const [x, z, sx, sz] of [
    [atrium.cx, atrium.z0, atrium.w, kerb],
    [atrium.cx, atrium.z1, atrium.w, kerb],
    [atrium.x0, atrium.cz, kerb, atrium.d],
    [atrium.x1, atrium.cz, kerb, atrium.d],
  ]) {
    roofB.box('metal', sx + 0.1, 0.42, sz + 0.1, x, top + 0.21, z);
  }
  const lanternH = roof.lantern ? rng.float(1.2, 2.4) : 0.15;
  const ly = top + 0.4;
  const gx = atrium.w - 0.3;
  const gz = atrium.d - 0.3;
  // glass box: four walls + top
  roofB.box('skylightGlass', gx, lanternH, 0.04, atrium.cx, ly + lanternH / 2, atrium.z0 + 0.15);
  roofB.box('skylightGlass', gx, lanternH, 0.04, atrium.cx, ly + lanternH / 2, atrium.z1 - 0.15);
  roofB.box('skylightGlass', 0.04, lanternH, gz, atrium.x0 + 0.15, ly + lanternH / 2, atrium.cz);
  roofB.box('skylightGlass', 0.04, lanternH, gz, atrium.x1 - 0.15, ly + lanternH / 2, atrium.cz);
  roofB.box('skylightGlass', gx, 0.04, gz, atrium.cx, ly + lanternH, atrium.cz);
  // lantern frame
  const nX = Math.max(2, Math.round(gx / 1.5));
  const nZ = Math.max(2, Math.round(gz / 1.5));
  for (let i = 0; i <= nX; i++) {
    const x = atrium.x0 + 0.15 + (i * gx) / nX;
    roofB.box('metal', 0.09, lanternH + 0.12, 0.09, x, ly + lanternH / 2, atrium.z0 + 0.15);
    roofB.box('metal', 0.09, lanternH + 0.12, 0.09, x, ly + lanternH / 2, atrium.z1 - 0.15);
  }
  for (let j = 0; j <= nZ; j++) {
    const z = atrium.z0 + 0.15 + (j * gz) / nZ;
    roofB.box('metal', 0.09, lanternH + 0.12, 0.09, atrium.x0 + 0.15, ly + lanternH / 2, z);
    roofB.box('metal', 0.09, lanternH + 0.12, 0.09, atrium.x1 - 0.15, ly + lanternH / 2, z);
  }
  roofB.box('metal', gx + 0.2, 0.12, 0.14, atrium.cx, ly + lanternH + 0.06, atrium.z0 + 0.15);
  roofB.box('metal', gx + 0.2, 0.12, 0.14, atrium.cx, ly + lanternH + 0.06, atrium.z1 - 0.15);
  roofB.box('metal', 0.14, 0.12, gz + 0.2, atrium.x0 + 0.15, ly + lanternH + 0.06, atrium.cz);
  roofB.box('metal', 0.14, 0.12, gz + 0.2, atrium.x1 - 0.15, ly + lanternH + 0.06, atrium.cz);

  // ---- rooftop pavilion ---------------------------------------------------
  const pav = { x: 0, z: 0, w: 7.4, d: 5.6 };
  if (roof.pavilion) {
    const sx = rng.bool() ? 1 : -1;
    const sz = rng.bool() ? 1 : -1;
    pav.x = sx * (W / 2 - pav.w / 2 - 1.6);
    pav.z = sz * (D / 2 - pav.d / 2 - 1.4);
    if (overlaps(atrium, pav.x, pav.z, pav.w + 1, pav.d + 1)) {
      pav.x = -pav.x;
      pav.z = -pav.z;
    }
    const ph = 3.1;
    for (const ax of [-1, 1]) {
      for (const az of [-1, 1]) {
        roofB.box('metal', 0.16, ph, 0.16, pav.x + (ax * pav.w) / 2, top + ph / 2, pav.z + (az * pav.d) / 2);
      }
    }
    roofB.box('woodShell', pav.w + 0.8, 0.24, pav.d + 0.8, pav.x, top + ph + 0.12, pav.z);
    // pergola slats above the slab
    for (let i = 0; i < 9; i++) {
      roofB.box('woodDark', pav.w + 0.6, 0.1, 0.12, pav.x, top + ph + 0.45, pav.z - pav.d / 2 + (i * pav.d) / 8);
    }
    // furniture under it
    roofB.box('wood', pav.w * 0.62, 0.08, 0.9, pav.x, top + 0.72, pav.z + 0.8);
    for (const ax of [-1, 1]) {
      roofB.box('wood', 0.12, 0.72, 0.7, pav.x + ax * pav.w * 0.28, top + 0.36, pav.z + 0.8);
    }
    for (const s of [-1, 1]) {
      roofB.box('fabric', 2.2, 0.42, 0.85, pav.x + s * 1.9, top + 0.42, pav.z - 1.1);
      roofB.box('fabric', 2.2, 0.55, 0.16, pav.x + s * 1.9, top + 0.72, pav.z - 1.5);
    }
    // planters flanking the pavilion
    for (const s of [-1, 1]) {
      const px = pav.x + s * (pav.w / 2 + 0.9);
      roofB.box('planter', 0.8, 0.55, 1.6, px, top + 0.28, pav.z);
      for (let i = 0; i < 4; i++) {
        roofB.blob(rng.bool() ? 'foliageA' : 'foliageB', rng.float(0.35, 0.55), px + rng.float(-0.2, 0.2), top + 0.75, pav.z + (i - 1.5) * 0.35);
      }
    }
  }

  // ---- solar array --------------------------------------------------------
  if (roof.solar) {
    const sx = rng.bool() ? 1 : -1;
    const sz = rng.bool() ? 1 : -1;
    const cols = 3;
    const rows = 2;
    const pw = 1.7;
    const pd = 1.05;
    const gap = 0.45;
    const ox = sx * (W / 2 - 3.4);
    const oz = sz * (D / 2 - 3.0);
    for (let i = 0; i < cols; i++) {
      for (let j = 0; j < rows; j++) {
        const x = ox - sx * i * (pw + gap);
        const z = oz - sz * j * (pd + gap);
        if (overlaps(atrium, x, z, pw + 1, pd + 1)) continue;
        if (roof.pavilion && Math.abs(x - pav.x) < pav.w / 2 + 1.2 && Math.abs(z - pav.z) < pav.d / 2 + 1.2) continue;
        roofB.box('metal', 0.09, 0.7, 0.09, x, top + 0.35, z - pd * 0.3);
        roofB.box('metal', 0.09, 0.32, 0.09, x, top + 0.16, z + pd * 0.34);
        roofB.boxQ('solar', pw, 0.06, pd, x, top + 0.62, z, new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.35, 0, 0)));
      }
    }
  }

  // ---- green roof beds along the edges ------------------------------------
  if (roof.green) {
    const inset = 1.5;
    const beds = [
      { x: 0, z: -D / 2 + inset + 0.7, w: W - 4.4, d: 1.4 },
      { x: -W / 2 + inset + 0.7, z: 0, w: 1.4, d: D - 4.4 },
    ];
    if (rng.bool()) beds.push({ x: W / 2 - inset - 0.7, z: 0, w: 1.4, d: D - 4.4 });
    for (const bed of beds) {
      const hx = Math.abs(bed.w) > Math.abs(bed.d) ? bed.x - bed.w / 2 : bed.x;
      // simple planting strip: frame + foliage clumps
      roofB.box('planter', bed.w, 0.4, bed.d, bed.x, top + 0.2, bed.z);
      const n = Math.max(3, Math.round(Math.max(bed.w, bed.d) / 1.1));
      for (let i = 0; i < n; i++) {
        const t = n === 1 ? 0.5 : i / (n - 1);
        const px = bed.w > bed.d ? bed.x - bed.w / 2 + 0.5 + t * (bed.w - 1) : bed.x + rng.float(-0.2, 0.2);
        const pz = bed.w > bed.d ? bed.z + rng.float(-0.2, 0.2) : bed.z - bed.d / 2 + 0.5 + t * (bed.d - 1);
        if (overlaps(atrium, px, pz, 1.6, 1.6)) continue;
        roofB.blob(rng.bool() ? 'foliageA' : 'foliageB', rng.float(0.3, 0.5), px, top + 0.58, pz);
      }
    }
  }

  // ---- rooftop trees in planters ------------------------------------------
  if (roof.terrace) {
    for (let i = 0; i < 4; i++) {
      const x = rng.float(-W / 2 + 2.4, W / 2 - 2.4);
      const z = rng.float(-D / 2 + 2.4, D / 2 - 2.4);
      if (overlaps(atrium, x, z, 2.4, 2.4)) continue;
      if (roof.pavilion && Math.abs(x - pav.x) < pav.w / 2 + 1.4 && Math.abs(z - pav.z) < pav.d / 2 + 1.4) continue;
      roofB.box('planter', 1.5, 0.6, 1.5, x, top + 0.3, z);
      roofB.cyl('trunk', 0.09, 1.6, x, top + 1.4, z);
      for (let k = 0; k < 3; k++) {
        roofB.blob(k % 2 ? 'foliageA' : 'foliageB', rng.float(0.6, 0.95), x + rng.float(-0.5, 0.5), top + 2.2 + k * 0.35, z + rng.float(-0.5, 0.5));
      }
    }
  }

  // ---- core overrun above the roof ---------------------------------------
  const cx = -W / 2 + (spec.core.col + 0.5) * spec.bx;
  const cz = -D / 2 + (spec.core.row + 0.5) * spec.bz;
  const shaft = 2.5;
  roofB.box('concreteShell', shaft, 2.5, shaft, cx, top + 1.25, cz);
  roofB.box('metal', shaft + 0.2, 0.14, shaft + 0.2, cx, top + 2.55, cz);
  roofB.box('glowWarm', shaft * 0.5, 0.05, 0.06, cx, top + 1.9, cz + shaft / 2 + 0.02);
}

function overlaps(rect, x, z, w, d) {
  return (
    x + w / 2 > rect.x0 &&
    x - w / 2 < rect.x1 &&
    z + d / 2 > rect.z0 &&
    z - d / 2 < rect.z1
  );
}
