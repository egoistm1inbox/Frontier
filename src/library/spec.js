import { RNG, round, clamp } from '../core/rng.js';
import { PALETTES } from '../core/palettes.js';
import { libraryName, seedCode } from '../core/naming.js';

/**
 * The whole building is derived from this spec. Nothing is hard-coded to a
 * particular size or style: massing, grid, atrium, facade, roof and accents are
 * all seeded decisions, and the generator modules consume the result.
 */
export function normalizeSeed(input) {
  const raw = String(input ?? '').trim();
  if (!raw) return 'atlas';
  return raw.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9._-]/g, '').slice(0, 48) || 'atlas';
}

/** World-space rectangle of a frame on one facade (u = along the face). */
export function faceRect(spec, face, u0, u1, depth) {
  const { W, D } = spec;
  const frames = [
    { c: [0, D / 2], u: [1, 0], n: [0, 1] }, // south
    { c: [W / 2, 0], u: [0, -1], n: [1, 0] }, // east
    { c: [0, -D / 2], u: [-1, 0], n: [0, -1] }, // north
    { c: [-W / 2, 0], u: [0, 1], n: [-1, 0] }, // west
  ];
  const f = frames[face];
  const pts = [];
  for (const uu of [u0, u1]) {
    for (const dd of [0, depth]) {
      // depth is measured inward from the facade
      pts.push([f.c[0] + f.u[0] * uu - f.n[0] * dd, f.c[1] + f.u[1] * uu - f.n[1] * dd]);
    }
  }
  const xs = pts.map((p) => p[0]);
  const zs = pts.map((p) => p[1]);
  return { x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) };
}

export function createSpec(seedInput) {
  const seed = normalizeSeed(seedInput);
  const rng = new RNG(`${seed}:spec`);

  const palette = rng.pick(PALETTES);
  const bay = round(rng.float(4.1, 4.95), 0.05);
  const cols = rng.int(6, 9);
  const rows = rng.int(4, 6);
  const W = round(cols * bay, 0.05);
  const D = round(rows * bay, 0.05);
  const bx = W / cols;
  const bz = D / rows;

  const floors = rng.int(2, 4);
  const floorH = round(rng.float(3.75, 4.3), 0.05);
  const groundH = round(floorH * rng.float(1.12, 1.38), 0.05);

  const levels = [];
  let y = 0;
  for (let i = 0; i < floors; i++) {
    const h = i === 0 ? groundH : floorH;
    levels.push({ index: i, y0: y, y1: y + h, height: h });
    y += h;
  }
  const height = y;
  const baseY = 0.9;

  // ---- atrium -------------------------------------------------------------
  const baysX = Math.min(cols - 2, rng.int(2, 3));
  const baysZ = Math.min(rows - 2, rng.int(2, 3));
  const col = rng.int(1, cols - baysX - 1);
  const row = rng.int(1, rows - baysZ - 1);
  const atrium = {
    col,
    row,
    baysX,
    baysZ,
    x0: -W / 2 + col * bx,
    x1: -W / 2 + (col + baysX) * bx,
    z0: -D / 2 + row * bz,
    z1: -D / 2 + (row + baysZ) * bz,
  };
  atrium.w = atrium.x1 - atrium.x0;
  atrium.d = atrium.z1 - atrium.z0;
  atrium.area = atrium.w * atrium.d;
  atrium.cx = (atrium.x0 + atrium.x1) / 2;
  atrium.cz = (atrium.z0 + atrium.z1) / 2;

  // ---- entrance -----------------------------------------------------------
  const entranceFace = rng.int(0, 3);
  const faceSpan = entranceFace % 2 === 0 ? cols : rows;
  const entranceBays = Math.min(3, Math.max(2, Math.round(faceSpan * 0.36)));
  const entranceStart = Math.floor((faceSpan - entranceBays) / 2);
  const entrance = {
    face: entranceFace,
    start: entranceStart,
    bays: entranceBays,
    width: entranceBays * (entranceFace % 2 === 0 ? bx : bz),
  };

  // ---- facade -------------------------------------------------------------
  const style = rng.pick(['grid', 'grid', 'ribbon', 'fins', 'mixed']);
  const facade = {
    style,
    mullionSpacing: round(rng.float(1.35, 2.3), 0.05),
    bandHeight: round(rng.float(0.45, 0.8), 0.05),
    finDepth: round(rng.float(0.35, 0.9), 0.05),
    solidRatio: rng.float(0.1, 0.4),
    cladding: rng.pick(['concrete', 'wood', 'metal']),
    cornerColumns: rng.bool(0.75),
  };

  // ---- exterior accents ---------------------------------------------------
  const otherFaces = [0, 1, 2, 3].filter((f) => f !== entranceFace);
  const cantilever = {
    face: rng.pick(otherFaces),
    level: clamp(rng.int(1, floors - 1), 1, Math.max(1, floors - 1)),
    bays: rng.int(1, 2),
    depth: round(rng.float(2.2, 4.6), 0.1),
    height: round(rng.float(1.0, 1.5) * floorH * 0.55, 0.05),
    enabled: rng.bool(0.78),
  };
  const corner = { sx: rng.bool() ? 1 : -1, sz: rng.bool() ? 1 : -1 };
  const tower = {
    ...corner,
    width: round(rng.float(4.4, 7.0), 0.1),
    depth: round(rng.float(4.4, 7.0), 0.1),
    extra: round(rng.float(2.6, 6.5), 0.1),
    enabled: rng.bool(0.55),
  };

  // ---- double-height reading hall (a void cut into the first floor) --------
  const hallFace = rng.pick(otherFaces);
  const hallAlong = hallFace % 2 === 0 ? cols : rows;
  const hallBayLen = hallFace % 2 === 0 ? bx : bz;
  const hallBays = Math.max(2, Math.min(hallAlong - 2, rng.int(2, 4)));
  const hallStart = rng.int(1, Math.max(1, hallAlong - hallBays - 1));
  const hu0 = (-hallAlong * hallBayLen) / 2 + hallStart * hallBayLen;
  const hu1 = hu0 + hallBays * hallBayLen;
  const hall = {
    face: hallFace,
    enabled: floors >= 2 && rng.bool(0.9),
    start: hallStart,
    bays: hallBays,
    bayLen: hallBayLen,
    u0: hu0,
    u1: hu1,
    rect: faceRect({ W, D }, hallFace, hu0, hu1, hallBayLen),
  };

  const roof = {
    green: rng.bool(0.7),
    pavilion: rng.bool(0.7),
    solar: rng.bool(0.55),
    parapet: round(rng.float(0.7, 1.15), 0.05),
    lantern: rng.bool(0.65),
    terrace: rng.bool(0.8),
    crown: rng.bool(0.5),
  };

  // ---- stair --------------------------------------------------------------
  const longX = atrium.w >= atrium.d;
  const stairRadius = clamp(Math.min(atrium.w, atrium.d) * 0.26, 1.5, 2.3);
  const stair = {
    radius: round(stairRadius, 0.05),
    cx: longX ? atrium.cx : atrium.x1 - stairRadius - 0.7,
    cz: longX ? atrium.z1 - stairRadius - 0.7 : atrium.cz,
    clockwise: rng.bool(),
    edge: longX ? 'z+' : 'x+',
  };

  // ---- core (lifts + escape stair) ---------------------------------------
  const candidates = [];
  for (let i = 0; i < cols; i++) {
    for (let j = 0; j < rows; j++) {
      const overlaps = i >= atrium.col && i < atrium.col + atrium.baysX && j >= atrium.row && j < atrium.row + atrium.baysZ;
      if (overlaps) continue;
      const adjacent = i === atrium.col - 1 || i === atrium.col + atrium.baysX || j === atrium.row - 1 || j === atrium.row + atrium.baysZ;
      candidates.push({ i, j, adjacent });
    }
  }
  const adjacentCells = candidates.filter((c) => c.adjacent);
  const coreCell = adjacentCells.length ? rng.pick(adjacentCells) : rng.pick(candidates);

  // ---- site ---------------------------------------------------------------
  const site = {
    plaza: round(rng.float(6, 13), 0.5),
    trees: rng.int(7, 14),
    water: rng.bool(0.45),
    benches: rng.int(4, 8),
    lamps: rng.int(6, 10),
    lawn: rng.bool(0.75),
  };

  const meta = libraryName(rng);
  meta.code = seedCode(seed);

  const gfa = round(W * D * floors - atrium.area * (floors - 1), 1);

  return {
    seed,
    palette,
    bay,
    W,
    D,
    bx,
    bz,
    cols,
    rows,
    floors,
    floorH,
    groundH,
    levels,
    height,
    baseY,
    atrium,
    entrance,
    facade,
    accents: { cantilever, tower },
    roof,
    hall,
    stair,
    core: { col: coreCell.i, row: coreCell.j },
    site,
    meta,
    gfa,
    sunAzimuth: rng.float(0, Math.PI * 2),
    cameraSpin: rng.float(-0.55, 0.55),
    shelfMetres: 0,
    volumes: 0,
  };
}
