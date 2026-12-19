import * as THREE from 'three';
import { bookPalette } from '../core/palettes.js';

// Interior: slabs, atrium void, spiral stair, cores, shelving walls, reading
// rooms, lighting. Books are emitted as individual instanced boxes so the
// collection reads as tens of thousands of spines rather than a texture.

const MAX_BOOKS = 52000;

export function buildInterior(ctx) {
  const { spec, b, rng, materials } = ctx;
  const { W, D, baseY, levels, atrium, bx, bz, cols, rows } = spec;
  const books = [];
  const state = { shelfMetres: 0, lights: [], bookColors: bookPalette(spec.palette).map((c) => new THREE.Color(c)) };

  buildSlabs(ctx);
  buildColumns(ctx);
  buildCore(ctx);
  buildAtriumGuard(ctx);
  buildHallGuard(ctx);
  buildSpiralStair(ctx);

  // tall feature wall of books rising through the void
  buildFeatureWall(ctx, books, state);

  buildPerimeterShelves(ctx, books, state);
  buildInteriorStacks(ctx, books, state);
  buildFurnitureAndFittings(ctx, books, state);
  buildCeilingLights(ctx, state);

  return { books, shelfMetres: Math.round(state.shelfMetres), lights: state.lights };
}

// ---------------------------------------------------------------------------
// structure

function buildSlabs(ctx) {
  const { spec, b } = ctx;
  const { W, D, baseY, levels, atrium } = spec;
  const t = 0.38;

  for (const level of levels) {
    const y = baseY + level.y0;
    const shape = new THREE.Shape();
    shape.moveTo(-W / 2, -D / 2);
    shape.lineTo(W / 2, -D / 2);
    shape.lineTo(W / 2, D / 2);
    shape.lineTo(-W / 2, D / 2);
    shape.closePath();

    if (level.index >= 1) {
      const hole = new THREE.Path();
      hole.moveTo(atrium.x0, atrium.z0);
      hole.lineTo(atrium.x1, atrium.z0);
      hole.lineTo(atrium.x1, atrium.z1);
      hole.lineTo(atrium.x0, atrium.z1);
      hole.closePath();
      shape.holes.push(hole);
    }

    // the reading hall is open to the floor above
    const hallHole = level.index === 1 && spec.hall.enabled ? spec.hall.rect : null;
    if (hallHole) {
      const hp = new THREE.Path();
      hp.moveTo(hallHole.x0, hallHole.z0);
      hp.lineTo(hallHole.x1, hallHole.z0);
      hp.lineTo(hallHole.x1, hallHole.z1);
      hp.lineTo(hallHole.x0, hallHole.z1);
      hp.closePath();
      shape.holes.push(hp);
    }

    const geo = new THREE.ExtrudeGeometry(shape, { depth: t, bevelEnabled: false, curveSegments: 1 });
    geo.rotateX(Math.PI / 2);
    b.add('ceiling', geo, new THREE.Matrix4().makeTranslation(0, y, 0));
    geo.dispose();

    // timber floor finish, held back from all edges
    if (level.index >= 0) {
      const fShape = new THREE.Shape();
      const ix = W / 2 - 0.24;
      const iz = D / 2 - 0.24;
      fShape.moveTo(-ix, -iz);
      fShape.lineTo(ix, -iz);
      fShape.lineTo(ix, iz);
      fShape.lineTo(-ix, iz);
      fShape.closePath();
      if (level.index >= 1) {
        const fh = new THREE.Path();
        fh.moveTo(atrium.x0 + 0.06, atrium.z0 + 0.06);
        fh.lineTo(atrium.x1 - 0.06, atrium.z0 + 0.06);
        fh.lineTo(atrium.x1 - 0.06, atrium.z1 - 0.06);
        fh.lineTo(atrium.x0 + 0.06, atrium.z1 - 0.06);
        fh.closePath();
        fShape.holes.push(fh);
      }
      if (level.index === 1 && spec.hall.enabled) {
        const hh = spec.hall.rect;
        const fh2 = new THREE.Path();
        fh2.moveTo(hh.x0 + 0.06, hh.z0 + 0.06);
        fh2.lineTo(hh.x1 - 0.06, hh.z0 + 0.06);
        fh2.lineTo(hh.x1 - 0.06, hh.z1 - 0.06);
        fh2.lineTo(hh.x0 + 0.06, hh.z1 - 0.06);
        fh2.closePath();
        fShape.holes.push(fh2);
      }
      const fGeo = new THREE.ShapeGeometry(fShape, 1);
      fGeo.rotateX(-Math.PI / 2);
      b.add('floorFinish', fGeo, new THREE.Matrix4().makeTranslation(0, y + 0.025, 0));
      fGeo.dispose();
    }
  }
}

function buildColumns(ctx) {
  const { spec, b } = ctx;
  const { W, D, baseY, height, bx, bz, cols, rows, atrium } = spec;
  const c = 0.38;
  for (let i = 1; i < cols; i++) {
    for (let j = 1; j < rows; j++) {
      const x = -W / 2 + i * bx;
      const z = -D / 2 + j * bz;
      if (x > atrium.x0 - 0.6 && x < atrium.x1 + 0.6 && z > atrium.z0 - 0.6 && z < atrium.z1 + 0.6) continue;
      b.box('concrete', c, height - 0.4, c, x, baseY + (height - 0.4) / 2, z);
      b.box('metal', c + 0.12, 0.1, c + 0.12, x, baseY + 0.12, z);
      b.box('metal', c + 0.12, 0.1, c + 0.12, x, baseY + height - 0.45, z);
    }
  }
}

function buildCore(ctx) {
  const { spec, b } = ctx;
  const { W, D, baseY, height, bx, bz, core, levels, atrium } = spec;
  const cx = -W / 2 + (core.col + 0.5) * bx;
  const cz = -D / 2 + (core.row + 0.5) * bz;
  const s = 2.6;
  const h = height - 0.05;

  b.box('concreteDark', s, h, s, cx, baseY + h / 2, cz);
  // reveals
  b.box('metal', s + 0.08, 0.08, s + 0.08, cx, baseY + 0.04, cz);
  for (const level of levels) {
    const y0 = baseY + level.y0;
    // lift doors facing the atrium
    const dir = Math.abs(atrium.cx - cx) > Math.abs(atrium.cz - cz) ? 'x' : 'z';
    const sign = dir === 'x' ? Math.sign(atrium.cx - cx) : Math.sign(atrium.cz - cz);
    if (dir === 'x') {
      b.box('metal', 0.06, 2.2, 1.7, cx + (sign * s) / 2, y0 + 1.1, cz);
      b.box('glowCool', 0.04, 0.08, 0.5, cx + (sign * (s / 2 + 0.03)), y0 + 2.5, cz);
      b.box('accent', 0.05, 0.2, 1.2, cx + (sign * (s / 2 + 0.02)), y0 + 2.85, cz);
    } else {
      b.box('metal', 1.7, 2.2, 0.06, cx, y0 + 1.1, cz + (sign * s) / 2);
      b.box('glowCool', 0.5, 0.08, 0.04, cx, y0 + 2.5, cz + (sign * (s / 2 + 0.03)));
      b.box('accent', 1.2, 0.2, 0.05, cx, y0 + 2.85, cz + (sign * (s / 2 + 0.02)));
    }
  }
}

function buildAtriumGuard(ctx) {
  const { spec, b, rng } = ctx;
  const { baseY, levels, atrium, stair } = spec;
  const railH = 1.06;

  for (const level of levels) {
    if (level.index < 1) continue;
    const y = baseY + level.y0;

    const edges = [
      { x: atrium.cx, z: atrium.z1 - 0.08, len: atrium.w, axis: 'x' },
      { x: atrium.cx, z: atrium.z0 + 0.08, len: atrium.w, axis: 'x' },
      { x: atrium.x1 - 0.08, z: atrium.cz, len: atrium.d, axis: 'z' },
      { x: atrium.x0 + 0.08, z: atrium.cz, len: atrium.d, axis: 'z' },
    ];

    for (const e of edges) {
      // leave a gap where the stair lands (all in the edge's own coordinates)
      const isLanding = (stair.edge === 'z+' && e.z > atrium.z1 - 0.2) || (stair.edge === 'x+' && e.x > atrium.x1 - 0.2);
      const localCenter = e.axis === 'x' ? stair.cx - e.x : stair.cz - e.z;
      const gap = 1.35;
      const segments = [];
      if (isLanding) {
        segments.push([-e.len / 2 + 0.12, localCenter - gap]);
        segments.push([localCenter + gap, e.len / 2 - 0.12]);
      } else {
        segments.push([-e.len / 2 + 0.12, e.len / 2 - 0.12]);
      }

      for (const [a, c] of segments) {
        const len = c - a;
        if (len < 0.35) continue;
        const mid = (a + c) / 2;
        const px = e.axis === 'x' ? e.x + mid : e.x;
        const pz = e.axis === 'x' ? e.z : e.z + mid;
        // glass panel
        if (e.axis === 'x') b.box('glass', len, railH - 0.09, 0.025, px, y + railH / 2, pz);
        else b.box('glass', 0.025, railH - 0.09, len, px, y + railH / 2, pz);
        // cap rail + posts
        if (e.axis === 'x') b.box('metal', len, 0.06, 0.1, px, y + railH, pz);
        else b.box('metal', 0.1, 0.06, len, px, y + railH, pz);
        const n = Math.max(2, Math.round(len / 1.7));
        for (let i = 0; i <= n; i++) {
          const t = a + (i / n) * len;
          const postX = e.axis === 'x' ? e.x + t : e.x;
          const postZ = e.axis === 'x' ? e.z : e.z + t;
          b.box('metal', 0.05, railH, 0.05, postX, y + railH / 2, postZ);
        }
      }
    }

    // glowing cove around the void, under the slab
    const cy = baseY + level.y0 - 0.1;
    b.box('glowWarm', atrium.w - 0.3, 0.05, 0.07, atrium.cx, cy, atrium.z1 - 0.18);
    b.box('glowWarm', atrium.w - 0.3, 0.05, 0.07, atrium.cx, cy, atrium.z0 + 0.18);
    b.box('glowWarm', 0.07, 0.05, atrium.d - 0.3, atrium.x1 - 0.18, cy, atrium.cz);
    b.box('glowWarm', 0.07, 0.05, atrium.d - 0.3, atrium.x0 + 0.18, cy, atrium.cz);
  }
}

function railAlongX(b, xa, xb, z, y, railH = 1.06) {
  const len = xb - xa;
  if (len < 0.3) return;
  b.box('glass', len, railH - 0.09, 0.025, (xa + xb) / 2, y + railH / 2, z);
  b.box('metal', len, 0.06, 0.1, (xa + xb) / 2, y + railH, z);
  const n = Math.max(2, Math.round(len / 1.7));
  for (let i = 0; i <= n; i++) b.box('metal', 0.05, railH, 0.05, xa + (i / n) * len, y + railH / 2, z);
}

function railAlongZ(b, x, za, zb, y, railH = 1.06) {
  const len = zb - za;
  if (len < 0.3) return;
  b.box('glass', 0.025, railH - 0.09, len, x, y + railH / 2, (za + zb) / 2);
  b.box('metal', 0.1, 0.06, len, x, y + railH, (za + zb) / 2);
  const n = Math.max(2, Math.round(len / 1.7));
  for (let i = 0; i <= n; i++) b.box('metal', 0.05, railH, 0.05, x, y + railH / 2, za + (i / n) * len);
}

function buildHallGuard(ctx) {
  const { spec, b } = ctx;
  const { baseY, levels, hall } = spec;
  if (!hall.enabled || levels.length < 2) return;
  const y = baseY + levels[1].y0;
  const r = hall.rect;
  const i = 0.07;
  const xa = r.x0 + i;
  const xb = r.x1 - i;
  const za = r.z0 + i;
  const zb = r.z1 - i;

  // three sides are guarded, the fourth is the glazed hall wall
  if (hall.face !== 2) railAlongX(b, xa, xb, za, y);
  if (hall.face !== 0) railAlongX(b, xa, xb, zb, y);
  if (hall.face !== 1) railAlongZ(b, xa, za, zb, y);
  if (hall.face !== 3) railAlongZ(b, xb, za, zb, y);
}

function buildSpiralStair(ctx) {
  const { spec, b, rng } = ctx;
  const { baseY, levels, stair, atrium } = spec;
  const r = stair.radius;
  const inner = 0.22;
  const totalRise = levels[levels.length - 1].y1;
  const dir = stair.clockwise ? 1 : -1;

  b.cyl('concrete', 0.17, totalRise + 1.2, stair.cx, baseY + (totalRise + 1.2) / 2, stair.cz);
  b.cyl('metal', 0.3, 0.1, stair.cx, baseY + 0.05, stair.cz);

  const landings = [];
  let y = baseY;
  let angle = Math.PI / 2; // facing +z, towards the atrium edge

  for (const level of levels) {
    const rise = level.height;
    const steps = Math.max(14, Math.round(rise / 0.17));
    const dA = (Math.PI * 2 * dir) / steps;
    const stepRise = rise / steps;
    for (let s = 0; s < steps; s++) {
      const a = angle + s * dA;
      const cr = (r + inner) / 2;
      const px = stair.cx + Math.cos(a) * cr;
      const pz = stair.cz + Math.sin(a) * cr;
      const ty = y + (s + 1) * stepRise;
      b.box('wood', r - inner + 0.05, 0.075, 0.42, px, ty - 0.04, pz, -a + Math.PI / 2);
      // slim baluster + rail
      const ox = stair.cx + Math.cos(a) * (r + 0.02);
      const oz = stair.cz + Math.sin(a) * (r + 0.02);
      if (s % 2 === 0) {
        b.box('metal', 0.028, 1.02, 0.028, ox, ty + 0.5, oz);
      }
      const na = a + dA;
      const bx2 = stair.cx + Math.cos(na) * (r + 0.02);
      const bz2 = stair.cz + Math.sin(na) * (r + 0.02);
      const nTy = ty + stepRise;
      b.bar('metal', ox, ty + 1.0, oz, bx2, nTy + 1.0, bz2, 0.038, 0.038);
      // inner rail
      const ix = stair.cx + Math.cos(a) * (inner + 0.02);
      const iz = stair.cz + Math.sin(a) * (inner + 0.02);
      const nix = stair.cx + Math.cos(na) * (inner + 0.02);
      const niz = stair.cz + Math.sin(na) * (inner + 0.02);
      b.bar('metal', ix, ty + 1.0, iz, nix, nTy + 1.0, niz, 0.03, 0.03);
    }
    y += rise;
    angle += steps * dA;
    landings.push({ y, angle: Math.PI / 2 });
  }

  // landing plates from the stair out to the atrium edge
  for (const landing of landings) {
    const y2 = landing.y;
    if (y2 > baseY + totalRise - 0.01) continue;
    if (stair.edge === 'z+') {
      const from = stair.cz + r;
      const to = atrium.z1 + 0.02;
      const len = Math.max(0.1, to - from);
      b.box('metal', 1.9, 0.09, len + 0.3, stair.cx, y2 - 0.045, from + len / 2);
    } else {
      const from = stair.cx + r;
      const to = atrium.x1 + 0.02;
      const len = Math.max(0.1, to - from);
      b.box('metal', len + 0.3, 0.09, 1.9, from + len / 2, y2 - 0.045, stair.cz);
    }
  }

  // guard rail on the landing side
  if (stair.edge === 'z+') {
    b.box('glass', 1.9, 1.0, 0.02, stair.cx, baseY + levels[0].y1 + 0.5, atrium.z1 - 0.06);
  }
}

function buildFeatureWall(ctx, books, state) {
  const { spec, rng } = ctx;
  const { baseY, levels, atrium } = spec;
  if (levels.length < 2) return;
  const height = Math.min(levels[0].height + levels[1].height - 0.6, 7.4);
  const len = Math.min(atrium.w - 1.2, 9);
  if (len < 2.4) return;
  const y = baseY + levels[0].y0;
  // against the -z side of the void, facing into the atrium
  addShelfRun(ctx, books, state, {
    x: atrium.cx,
    z: atrium.z0 + 0.42,
    len,
    axis: 'x',
    facing: 1,
    yBase: y,
    height,
    depth: 0.42,
    back: true,
    double: false,
    rng: rng.fork('feature'),
    accentFrame: true,
  });
}

// ---------------------------------------------------------------------------
// shelving + books

function addBook(books, state, x, y, z, w, h, d, ry, color) {
  if (books.length >= MAX_BOOKS) return;
  books.push({ x, y, z, w, h, d, ry, color });
}

function addShelfRun(ctx, books, state, opts) {
  const { b, rng: baseRng } = ctx;
  const rng = opts.rng || baseRng;
  const { x, z, len, axis, facing, yBase, height, depth } = opts;
  const frameKey = opts.accentFrame ? 'woodDark' : 'wood';
  const boardT = 0.04;
  const lvlH = 0.36;
  const nLevels = Math.max(2, Math.floor((height - 0.12) / lvlH));

  const alongX = axis === 'x';
  const half = len / 2;

  // back panel + frame
  if (opts.double) {
    if (alongX) b.box(frameKey, len, height, 0.05, x, yBase + height / 2, z);
    else b.box(frameKey, 0.05, height, len, x, yBase + height / 2, z);
  } else if (opts.back !== false) {
    const bz = z - facing * (depth / 2 + 0.02);
    if (alongX) b.box(frameKey, len, height, 0.04, x, yBase + height / 2, bz);
    else b.box(frameKey, 0.04, height, len, x, yBase + height / 2, bz);
  }

  // vertical dividers
  const dividers = Math.max(1, Math.round(len / 1.15));
  for (let i = 0; i <= dividers; i++) {
    const t = -half + (i * len) / dividers;
    if (alongX) b.box(frameKey, 0.045, height, depth + 0.04, x + t, yBase + height / 2, z);
    else b.box(frameKey, depth + 0.04, height, 0.045, x, yBase + height / 2, z + t);
  }

  // boards
  for (let k = 0; k <= nLevels; k++) {
    const y = yBase + 0.08 + k * lvlH;
    if (alongX) b.box('wood', len, boardT, depth, x, y, z);
    else b.box('wood', depth, boardT, len, x, y, z + 0);
  }
  // if double-sided, mirror the books
  const sides = opts.double ? [1, -1] : [facing];

  for (const side of sides) {
    for (let k = 0; k < nLevels; k++) {
      const shelfY = yBase + 0.08 + k * lvlH + boardT / 2;
      if (shelfY + lvlH > yBase + height + 0.02) break;
      if (rng.bool(0.1)) continue; // an empty shelf, for rhythm
      const fill = rng.float(0.55, 1.0);
      const limit = -half + 0.06 + (len - 0.12) * fill;
      let s = -half + 0.06;
      while (s < limit) {
        if (rng.bool(0.05)) {
          s += rng.float(0.05, 0.16);
          continue;
        }
        // occasional horizontal stack
        if (rng.bool(0.035) && s + 0.3 < limit) {
          const stackCount = rng.int(2, 4);
          for (let q = 0; q < stackCount; q++) {
            const col = rng.pick(state.bookColors);
            const ox = rng.float(-0.02, 0.02);
            const sw = rng.float(0.2, 0.26);
            const sd = rng.float(0.26, 0.32);
            const sy = shelfY + 0.028 + q * 0.055;
            if (alongX) addBook(books, state, x + s + sw / 2 + ox, sy, z + side * (depth / 2 - sd / 2 - 0.03), sw, 0.052, sd, rng.float(-0.06, 0.06), col);
            else addBook(books, state, x + side * (depth / 2 - sd / 2 - 0.03), sy, z + s + sw / 2 + ox, sd, 0.052, sw, rng.float(-0.06, 0.06), col);
          }
          s += 0.34;
          continue;
        }
        const w = rng.float(0.024, 0.055);
        if (s + w > limit) break;
        const h = rng.float(0.19, 0.275);
        const d = depth * (opts.double ? 0.42 : rng.float(0.55, 0.9));
        const col = rng.pick(state.bookColors);
        const yy = shelfY + h / 2;
        const mid = s + w / 2;
        if (alongX) {
          addBook(books, state, x + mid, yy, z + side * (depth / 2 - d / 2 - 0.035), w, h, d, 0, col);
        } else {
          addBook(books, state, x + side * (depth / 2 - d / 2 - 0.035), yy, z + mid, d, h, w, 0, col);
        }
        s += w + rng.float(0.001, 0.005);
      }
      state.shelfMetres += limit - (-half + 0.06);
    }
  }
}

function buildPerimeterShelves(ctx, books, state) {
  const { spec, rng, b } = ctx;
  const { W, D, baseY, levels, bx, bz, cols, rows, atrium, entrance } = spec;
  const depth = 0.34;
  const inset = 0.34;

  for (const level of levels) {
    const y = baseY + level.y0;
    const h = Math.min(level.height - 0.85, 2.65);
    if (h < 1.2) continue;
    const lrng = rng.fork(`shelves-${level.index}`);

    // south / north walls run along x
    const clearOfHall = (x0, x1, z0, z1) => {
      if (!spec.hall.enabled || level.index > 1) return true;
      const h = spec.hall.rect;
      return x1 <= h.x0 || x0 >= h.x1 || z1 <= h.z0 || z0 >= h.z1;
    };

    for (const side of [1, -1]) {
      const z = side * (D / 2 - inset - depth / 2);
      for (let i = 0; i < cols; i++) {
        if (level.index === 0 && ((side === 1 && entrance.face === 0) || (side === -1 && entrance.face === 2)) && i >= entrance.start && i < entrance.start + entrance.bays) continue;
        if (!lrng.bool(0.88)) continue;
        const cxs = -W / 2 + (i + 0.5) * bx;
        if (!clearOfHall(cxs - (bx - 0.35) / 2, cxs + (bx - 0.35) / 2, z - depth / 2, z + depth / 2)) continue;
        addShelfRun(ctx, books, state, {
          x: cxs,
          z,
          len: bx - 0.35,
          axis: 'x',
          facing: -side,
          yBase: y,
          height: level.index === 0 ? Math.min(h + 0.2, 2.95) : h,
          depth,
          rng: lrng.fork(`s${level.index}-${side}-${i}`),
        });
      }
    }

    // east / west walls run along z
    for (const side of [1, -1]) {
      const x = side * (W / 2 - inset - depth / 2);
      for (let j = 0; j < rows; j++) {
        if (level.index === 0 && side === 1 && entrance.face === 1 && j >= entrance.start && j < entrance.start + entrance.bays) continue;
        if (level.index === 0 && side === -1 && entrance.face === 3 && j >= entrance.start && j < entrance.start + entrance.bays) continue;
        if (!lrng.bool(0.86)) continue;
        const czs = -D / 2 + (j + 0.5) * bz;
        if (!clearOfHall(x - depth / 2, x + depth / 2, czs - (bz - 0.35) / 2, czs + (bz - 0.35) / 2)) continue;
        addShelfRun(ctx, books, state, {
          x,
          z: czs,
          len: bz - 0.35,
          axis: 'z',
          facing: -side,
          yBase: y,
          height: level.index === 0 ? Math.min(h + 0.2, 2.95) : h,
          depth,
          rng: lrng.fork(`s${level.index}-x${side}-${j}`),
        });
      }
    }

  }
}

function cellsForFloor(spec, level, rng) {
  const { cols, rows, atrium, core, W, D, bx, bz } = spec;
  const list = [];
  for (let i = 0; i < cols; i++) {
    for (let j = 0; j < rows; j++) {
      const inAtrium = i >= atrium.col && i < atrium.col + atrium.baysX && j >= atrium.row && j < atrium.row + atrium.baysZ;
      if (inAtrium) continue;
      if (spec.hall.enabled && level.index === 1) {
        const h = spec.hall.rect;
        const cx = -W / 2 + (i + 0.5) * bx;
        const cz = -D / 2 + (j + 0.5) * bz;
        if (cx > h.x0 - bx / 2 && cx < h.x1 + bx / 2 && cz > h.z0 - bz / 2 && cz < h.z1 + bz / 2) continue;
      }
      if (i === core.col && j === core.row) continue;
      const tooCloseToAtrium =
        (i === atrium.col - 1 || i === atrium.col + atrium.baysX) && j >= atrium.row && j < atrium.row + atrium.baysZ;
      const tooCloseZ =
        (j === atrium.row - 1 || j === atrium.row + atrium.baysZ) && i >= atrium.col && i < atrium.col + atrium.baysX;
      list.push({ i, j, edge: tooCloseToAtrium || tooCloseZ });
    }
  }
  return rng.shuffle(list);
}

function buildInteriorStacks(ctx, books, state) {
  const { spec, rng } = ctx;
  const { baseY, levels, W, D, bx, bz, atrium } = spec;

  for (const level of levels) {
    const y = baseY + level.y0;
    const lrng = rng.fork(`stacks-${level.index}`);
    const cells = cellsForFloor(spec, level, lrng);
    const count = Math.min(3, Math.max(1, Math.round(cells.length * 0.16)));
    for (let n = 0; n < count && n < cells.length; n++) {
      const cell = cells[n];
      const cx = -W / 2 + (cell.i + 0.5) * bx;
      const cz = -D / 2 + (cell.j + 0.5) * bz;
      const alongX = lrng.bool(0.5);
      const len = (alongX ? bx : bz) - 1.4;
      if (len < 1.2) continue;
      const h = level.index === 0 ? lrng.float(1.9, 2.3) : lrng.float(1.45, 1.9);
      addShelfRun(ctx, books, state, {
        x: cx,
        z: cz,
        len,
        axis: alongX ? 'x' : 'z',
        facing: 1,
        yBase: y,
        height: h,
        depth: 0.36,
        double: true,
        rng: lrng.fork(`stack-${level.index}-${n}`),
      });
    }
  }
}

// ---------------------------------------------------------------------------
// furniture

function addChair(b, x, z, ry) {
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0));
  const seatY = 0.45;
  b.boxQ('wood', 0.46, 0.05, 0.46, x, seatY, z, q);
  const back = new THREE.Vector3(0, 0, -0.2).applyQuaternion(q);
  b.boxQ('wood', 0.46, 0.42, 0.05, x + back.x, seatY + 0.36, z + back.z, q);
  for (const ax of [-1, 1]) {
    for (const az of [-1, 1]) {
      const lp = new THREE.Vector3(ax * 0.2, 0, az * 0.2).applyQuaternion(q);
      b.boxQ('metal', 0.035, 0.42, 0.035, x + lp.x, 0.21, z + lp.z, q);
    }
  }
}

function addReadingTable(ctx, x, z, w, d, ry, rng) {
  const { b } = ctx;
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0));
  const top = 0.75;
  b.boxQ('wood', w, 0.06, d, x, top, z, q);
  b.boxQ('woodDark', w - 0.3, 0.04, d - 0.24, x, top - 0.07, z, q);
  for (const ax of [-1, 1]) {
    for (const az of [-1, 1]) {
      const p = new THREE.Vector3((ax * (w / 2 - 0.28)), (top - 0.03) / 2, (az * (d / 2 - 0.24))).applyQuaternion(q);
      b.boxQ('metal', 0.07, top - 0.03, 0.07, x + p.x, p.y, z + p.z, q);
    }
  }
  if (d > 1.0) b.boxQ('metal', w - 0.7, 0.04, 0.05, x, 0.12, z, q);

  // chairs along the two long sides
  const n = Math.max(2, Math.round(w / 0.9));
  for (let i = 0; i < n; i++) {
    const t = -w / 2 + ((i + 0.5) * w) / n;
    for (const side of [-1, 1]) {
      const p = new THREE.Vector3(t, 0, (side * (d / 2 + 0.32))).applyQuaternion(q);
      addChair(b, x + p.x, z + p.z, ry + (side > 0 ? Math.PI : 0));
    }
  }

  // table lights
  const lampX = x;
  const lampZ = z;
  b.cyl('metal', 0.035, 0.36, lampX, top + 0.2, lampZ);
  b.cyl('metal', 0.16, 0.02, lampX, top + 0.4, lampZ);
  b.cyl('glowWarm', 0.07, 0.14, lampX, top + 0.32, lampZ);
}

function addPendant(ctx, x, z, y, drop = 1.4) {
  const { b } = ctx;
  b.cyl('metal', 0.012, drop, x, y - drop / 2, z);
  b.cone('metal', 0.3, 0.34, x, y - drop - 0.17, z);
  b.blob('glowWarm', 0.11, x, y - drop - 0.3, z, 1, 1.2, 1);
}

function addPlant(ctx, x, z, y, rng, scale = 1) {
  const { b } = ctx;
  b.cyl('planter', 0.32 * scale, 0.5 * scale, x, y + 0.25 * scale, z);
  for (let i = 0; i < 5; i++) {
    b.blob(rng.bool() ? 'foliageA' : 'foliageB', rng.float(0.28, 0.5) * scale, x + rng.float(-0.25, 0.25) * scale, y + 0.5 * scale + rng.float(0.1, 0.55) * scale, z + rng.float(-0.25, 0.25) * scale);
  }
}

function addSofa(ctx, x, z, ry, len = 2.3) {
  const { b } = ctx;
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0));
  b.boxQ('fabric', len, 0.36, 0.95, x, 0.26, z, q);
  const offset = new THREE.Vector3(0, 0, -0.38).applyQuaternion(q);
  // push the backrest back
  b.boxQ('fabric', len, 0.55, 0.2, x + offset.x, 0.62, z + offset.z, q);
  for (const s of [-1, 1]) {
    const p = new THREE.Vector3((s * len) / 2, 0, 0).applyQuaternion(q);
    b.boxQ('fabric', 0.18, 0.5, 0.95, x + p.x, 0.35, z + p.z, q);
  }
  b.boxQ('metal', len * 0.9, 0.06, 0.8, x, 0.05, z, q);
}

function buildFurnitureAndFittings(ctx, books, state) {
  const { spec, b, rng } = ctx;
  const { baseY, levels, W, D, bx, bz, atrium, entrance, cols, rows } = spec;

  for (const level of levels) {
    const y = baseY + level.y0;
    const lrng = rng.fork(`furn-${level.index}`);
    const cells = cellsForFloor(spec, level, lrng).filter((c) => !c.edge);
    const tableCells = lrng.pickMany(cells, Math.min(3, cells.length));

    tableCells.forEach((cell, n) => {
      const cx = -W / 2 + (cell.i + 0.5) * bx;
      const cz = -D / 2 + (cell.j + 0.5) * bz;
      const long = lrng.bool(0.5);
      const w = level.index === 0 && n === 0 ? Math.min(bx - 1.1, 3.6) : 2.2;
      addReadingTable(ctx, cx, cz, long ? w : Math.min(bz - 1.1, 2.2), long ? 1.15 : 1.0, long ? 0 : Math.PI / 2, lrng);
      addPendant(ctx, cx, cz, y + level.height - 0.1, 1.3);
      state.lights.push({ x: cx, y: y + level.height - 1.9, z: cz, intensity: 7, color: '#ffd9ac' });
      if (lrng.bool(0.5)) addPlant(ctx, cx + bx * 0.36, cz - bz * 0.32, y, lrng, 0.9);
    });

    // a lounge corner on the ground and top floors
    if ((level.index === 0 || level.index === levels.length - 1) && cells.length > 3) {
      const cell = cells[cells.length - 1];
      const cx = -W / 2 + (cell.i + 0.5) * bx;
      const cz = -D / 2 + (cell.j + 0.5) * bz;
      b.box('fabricAlt', Math.min(bx - 0.8, 4.2), 0.02, Math.min(bz - 0.8, 3.6), cx, y + 0.05, cz);
      addSofa(ctx, cx, cz - 0.6, 0, Math.min(bx - 1.4, 2.8));
      addSofa(ctx, cx - 0.4, cz + 1.1, Math.PI, Math.min(bx - 2.2, 2.0));
      b.box('wood', 1.3, 0.36, 0.7, cx + 0.2, y + 0.2, cz + 0.2);
      addPendant(ctx, cx, cz + 0.2, y + level.height - 0.1, 1.6);
      addPlant(ctx, cx + 1.6, cz - 1.3, y, lrng, 1.1);
    }

    // perimeter plants
    for (let i = 0; i < 2; i++) {
      const px = lrng.float(-W / 2 + 1.2, W / 2 - 1.2);
      const pz = lrng.float(-D / 2 + 1.2, D / 2 - 1.2);
      if (px > atrium.x0 - 0.8 && px < atrium.x1 + 0.8 && pz > atrium.z0 - 0.8 && pz < atrium.z1 + 0.8) continue;
      addPlant(ctx, px, pz, y, lrng, lrng.float(0.8, 1.2));
    }
  }

  // ---- double-height hall: one long communal table ----------------------
  if (spec.hall.enabled) {
    const r = spec.hall.rect;
    const cx = (r.x0 + r.x1) / 2;
    const cz = (r.z0 + r.z1) / 2;
    const alongX = (r.x1 - r.x0) > (r.z1 - r.z0);
    const len = (alongX ? r.x1 - r.x0 : r.z1 - r.z0) - 1.2;
    if (len > 1.6) {
      addReadingTable(ctx, cx, cz, len, 1.15, alongX ? 0 : Math.PI / 2, rng.fork('hall-table'));
      addPendant(ctx, cx, cz, baseY + levels[1].y0 - 0.2, 2.2);
      state.lights.push({ x: cx, y: baseY + levels[0].height - 0.6, z: cz, intensity: 9, color: '#ffd9ac' });
    }
    // low double-sided stack just inside the hall, facing the glazing
    const inset = 0.55;
    if (alongX) {
      addShelfRun(ctx, books, state, {
        x: cx, z: cz - (r.z1 - r.z0) / 2 + inset, len: Math.max(1.6, len - 0.6), axis: 'x',
        facing: 1, yBase: baseY, height: 1.12, depth: 0.4, double: true, rng: rng.fork('hall-stack'),
      });
    } else {
      addShelfRun(ctx, books, state, {
        x: cx - (r.x1 - r.x0) / 2 + inset, z: cz, len: Math.max(1.6, len - 0.6), axis: 'z',
        facing: 1, yBase: baseY, height: 1.12, depth: 0.4, double: true, rng: rng.fork('hall-stack'),
      });
    }
  }

  // ---- reception desk facing the doors -----------------------------------
  const f = entrance.face;
  const groundY = baseY;
  const faceLen = f % 2 === 0 ? W : D;
  const along = -faceLen / 2 + (entrance.start + entrance.bays / 2) * (f % 2 === 0 ? bx : bz);
  const inset = 4.0;
  let dx = 0;
  let dz = 0;
  let ry = 0;
  if (f === 0) { dx = along; dz = D / 2 - inset; ry = 0; }
  else if (f === 2) { dx = -along; dz = -D / 2 + inset; ry = 0; }
  else if (f === 1) { dx = W / 2 - inset; dz = -along; ry = Math.PI / 2; }
  else { dx = -W / 2 + inset; dz = along; ry = Math.PI / 2; }

  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0));
  b.boxQ('woodDark', 4.4, 0.95, 0.7, dx, groundY + 0.475, dz, q);
  b.boxQ('wood', 4.6, 0.07, 0.85, dx, groundY + 0.98, dz, q);
  b.boxQ('woodDark', 1.6, 1.15, 0.7, dx, groundY + 0.575, dz, q);
  b.boxQ('glowWarm', 3.6, 0.04, 0.1, dx, groundY + 1.02, dz, q);
  const back = new THREE.Vector3(0, 0, -0.75).applyQuaternion(q);
  b.boxQ('wood', 4.4, 2.0, 0.35, dx + back.x, groundY + 1.0, dz + back.z, q);
  b.boxQ('accent', 1.5, 0.9, 0.03, dx + back.x, groundY + 1.9, dz + back.z, q);
}

function buildCeilingLights(ctx, state) {
  const { spec, b, rng } = ctx;
  const { baseY, levels, W, D, atrium } = spec;

  for (const level of levels) {
    const y = baseY + level.y1 - 0.09;
    const lrng = rng.fork(`light-${level.index}`);
    const strips = 3 + (level.index === 0 ? 1 : 0);
    for (let i = 0; i < strips; i++) {
      const z = -D / 2 + ((i + 1) * D) / (strips + 1);
      b.box('glowCool', W - 1.6, 0.035, 0.09, 0, y, z);
    }
    // a line of pendants in the void
    addPendant(ctx, atrium.cx, atrium.cz, y, level.index === 0 ? 2.6 : 1.6);
    state.lights.push({ x: atrium.cx, y: y - 1.2, z: atrium.cz, intensity: 9, color: '#ffcf9a' });

    // downlights along the shelving walls
    for (let i = 0; i < 4; i++) {
      const x = lrng.float(-W / 2 + 1.5, W / 2 - 1.5);
      const z = lrng.bool() ? D / 2 - 0.9 : -D / 2 + 0.9;
      b.box('glowWarm', 0.7, 0.03, 0.06, x, y + 0.02, z);
    }
  }
}

// ---------------------------------------------------------------------------
// books as one instanced mesh

export function createBookMesh(books) {
  const geo = new THREE.BoxGeometry(1, 1, 1);
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.76, metalness: 0.0 });
  const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, books.length));
  const m = new THREE.Matrix4();
  const p = new THREE.Vector3();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3();
  const e = new THREE.Euler();
  const c = new THREE.Color();

  for (let i = 0; i < books.length; i++) {
    const bk = books[i];
    p.set(bk.x, bk.y, bk.z);
    e.set(0, bk.ry, 0);
    q.setFromEuler(e);
    s.set(bk.w, bk.h, bk.d);
    m.compose(p, q, s);
    mesh.setMatrixAt(i, m);
    c.copy(bk.color);
    c.offsetHSL(0, 0, (i % 7 - 3) * 0.012);
    mesh.setColorAt(i, c);
  }
  mesh.count = books.length;
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  mesh.name = 'books';
  return mesh;
}
