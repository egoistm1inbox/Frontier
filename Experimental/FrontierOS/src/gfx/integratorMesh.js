// Controlled Integrator: the real Frontier vehicle model.
// Loads the authored ControlVehicle facet streams (body + rim + tyre, FCT1 format) from /assets/vehicle and
// builds the same { shell, internals, meta } mesh that the procedural generator produces, so CarView, the
// X-ray view and the software fallback all render it unchanged.
//
// FCT1 stream (little-endian): 'FCT1', u32 vertexCount, u32 facetCount, u32 flags (bit0 = corner normals),
// f32[3] boundsMin, f32[3] boundsMax, u32[2] reserved, then f32 positions[V*3], u32 facets[F*3],
// u32 families[F], optional f32 cornerNormals[F*9]. Authored frame: +X forward, +Y left, +Z up (metres).
import { MeshBuilder, PART, FINISHES, DEFAULT_PAINT, buildInternals, groundMesh, wingMesh, buildCar, cylinder, box, T, S, RX, RZ, mul } from './carMesh.js';
import { mat4, vec3, hexToRgb } from './math.js';
import { numberDecals } from './decals.js';
import { buildCabin } from './cabinMesh.js';

const ASSET_BASE = new URL('../../assets/vehicle/', import.meta.url);
const FILES = { body: 'ControlVehicleBody.facet', rim: 'ControlVehicleRim.facet', tyre: 'ControlVehicleTyre.facet' };

// Authored placement (from ControlVehicleSockets): wheel axle mounts in the authored frame.
const MOUNTS = [
  { name: 'FL', at: [1.7274, 1.0475, 0.0914], right: false, front: true },
  { name: 'FR', at: [1.7274, -1.0475, 0.0914], right: true, front: true },
  { name: 'RL', at: [-1.6686, 1.0475, 0.0914], right: false, front: false },
  { name: 'RR', at: [-1.6686, -1.0475, 0.0914], right: true, front: false },
];
const Z_REBASE = 0.11285;          // authored z of the chassis datum
const GROUND_LIFT = 0.5086;        // hub height above ground (tyre radius) once rebased
const RIM_SCALE = 0.34460 / 0.344818;
// The scene (camera framing, X-ray internals, ground) is laid out for a ~4.6 m car: scale the 6.2 m model to fit.
export const MODEL_SCALE = 0.74;
const X_CENTRE = (MOUNTS[0].at[0] + MOUNTS[2].at[0]) / 2;   // centre the wheelbase on the origin

// Body facet families (CourseMaterial identity).
const FAM = { COAT: 6, GLASS: 7, TRIM: 8, RUBBER: 9, RIM: 10, TRIM2: 11, GRILLE: 12, HEAD: 13, TAIL: 14, UNDER: 15 };

let DATA = null, loading = null;

function decode(buf, name) {
  const v = new DataView(buf);
  const magic = String.fromCharCode(v.getUint8(0), v.getUint8(1), v.getUint8(2), v.getUint8(3));
  if (magic !== 'FCT1') throw new Error(`${name}: not a facet stream`);
  const V = v.getUint32(4, true), F = v.getUint32(8, true), flags = v.getUint32(12, true);
  let o = 48;
  const pos = new Float32Array(buf, o, V * 3); o += V * 12;
  const idx = new Uint32Array(buf, o, F * 3); o += F * 12;
  const fam = new Uint32Array(buf, o, F); o += F * 4;
  let nrm = null;
  if (flags & 1) { nrm = new Float32Array(buf, o, F * 9); o += F * 36; }
  if (o !== buf.byteLength) throw new Error(`${name}: length ${buf.byteLength} disagrees with header (${o})`);
  return { V, F, pos, idx, fam, nrm };
}

/** Fetch and decode the three facet streams once. Resolves to true when the model is available. */
export function loadIntegrator() {
  if (DATA) return Promise.resolve(true);
  if (!loading) {
    loading = Promise.all(Object.entries(FILES).map(async ([k, f]) => {
      const r = await fetch(new URL(f, ASSET_BASE));
      if (!r.ok) throw new Error(`${f}: HTTP ${r.status}`);
      return [k, decode(await r.arrayBuffer(), f)];
    })).then((parts) => { DATA = Object.fromEntries(parts); return true; })
      .catch((e) => { console.warn('[integrator] model unavailable, using procedural car', e); loading = null; return false; });
  }
  return loading;
}
export const integratorReady = () => !!DATA;

// authored (x fwd, y left, z up) -> scene (x left, y up, z fwd); det = +1, so winding is preserved.
const RAISE = GROUND_LIFT - MOUNTS[0].at[2] + Z_REBASE;   // authored z -> height above ground
const toScene = (x, y, z) => [y * MODEL_SCALE, (z - Z_REBASE + RAISE) * MODEL_SCALE, (x - X_CENTRE) * MODEL_SCALE];

function faceNormal(a, b, c) { return vec3.norm(vec3.cross(vec3.sub(b, a), vec3.sub(c, a))); }

/** Crease-aware vertex normals for an unnormalled stream: smooth within a family when faces meet under `crease`. */
function creaseNormals(P, idx, fam, F, crease = 38) {
  const cos = Math.cos((crease * Math.PI) / 180);
  const fn = new Array(F), acc = new Map();
  for (let f = 0; f < F; f++) {
    const a = P[idx[f * 3]], b = P[idx[f * 3 + 1]], c = P[idx[f * 3 + 2]];
    const cr = vec3.cross(vec3.sub(b, a), vec3.sub(c, a));
    fn[f] = vec3.norm(cr);
    for (let k = 0; k < 3; k++) { const key = idx[f * 3 + k]; (acc.get(key) || acc.set(key, []).get(key)).push(f); }
  }
  const out = new Array(F * 3);
  for (let f = 0; f < F; f++) for (let k = 0; k < 3; k++) {
    const vtx = idx[f * 3 + k]; let n = [0, 0, 0];
    for (const g of acc.get(vtx)) if (fam[g] === fam[f] && vec3.dot(fn[g], fn[f]) >= cos) n = vec3.add(n, fn[g]);
    out[f * 3 + k] = vec3.norm(n);
  }
  return { fn, out };
}

/** Feature edges (boundary or dihedral above `angle`) of an indexed stream, as vertex-index pairs. */
function featureEdges(idx, F, fn, angle = 22, all = false) {
  const cos = Math.cos((angle * Math.PI) / 180), map = new Map(), out = [];
  for (let f = 0; f < F; f++) for (let k = 0; k < 3; k++) {
    const a = idx[f * 3 + k], b = idx[f * 3 + ((k + 1) % 3)];
    const key = a < b ? a * 1e6 + b : b * 1e6 + a;
    const e = map.get(key); if (e) e.push(f); else map.set(key, [a, b, f]);
  }
  for (const e of map.values()) {
    if (all || e.length === 3 || vec3.dot(fn[e[2]], fn[e[3]]) < cos) out.push(e[0], e[1]);
  }
  return out;
}

// Geometry that does not depend on setup or paint (scene positions, crease normals, wireframe edges), built once.
let PREP = null;
function prepared() {
  if (PREP) return PREP;
  const B = DATA.body, P = [];
  for (let i = 0; i < B.V; i++) P.push(toScene(B.pos[i * 3], B.pos[i * 3 + 1], B.pos[i * 3 + 2]));
  const { fn, out: vn } = creaseNormals(P, B.idx, B.fam, B.F);
  const cy = new Float32Array(B.F);
  for (let f = 0; f < B.F; f++) cy[f] = (P[B.idx[f * 3]][1] + P[B.idx[f * 3 + 1]][1] + P[B.idx[f * 3 + 2]][1]) / 3;
  const wheelEdges = {}, wheels = {};
  for (const [kind, D] of [['tyre', DATA.tyre], ['rim', DATA.rim]]) {
    // per-corner positions / normals in the wheel frame (x = axle, y = up, z = forward)
    const sc = kind === 'rim' ? RIM_SCALE : 1, pos = new Float32Array(D.F * 9), nrm = new Float32Array(D.F * 9);
    for (let f = 0; f < D.F; f++) for (let k = 0; k < 3; k++) {
      const vi = D.idx[f * 3 + k], o = (f * 3 + k) * 3;
      pos[o] = D.pos[vi * 3 + 1] * sc; pos[o + 1] = D.pos[vi * 3 + 2] * sc; pos[o + 2] = D.pos[vi * 3] * sc;
      if (D.nrm) { nrm[o] = D.nrm[f * 9 + k * 3 + 1]; nrm[o + 1] = D.nrm[f * 9 + k * 3 + 2]; nrm[o + 2] = D.nrm[f * 9 + k * 3]; } else nrm[o] = 1;
    }
    wheels[kind] = { pos, nrm, count: D.F * 3 };
    const fnW = [];
    for (let f = 0; f < D.F; f++) {
      const q = [0, 1, 2].map((k) => { const vi = D.idx[f * 3 + k]; return [D.pos[vi * 3], D.pos[vi * 3 + 1], D.pos[vi * 3 + 2]]; });
      fnW.push(faceNormal(q[0], q[1], q[2]));
    }
    const corner = new Int32Array(D.V).fill(-1);
    for (let f = 0; f < D.F; f++) for (let k = 0; k < 3; k++) if (corner[D.idx[f * 3 + k]] < 0) corner[D.idx[f * 3 + k]] = f * 3 + k;
    wheelEdges[kind] = { pairs: featureEdges(D.idx, D.F, fnW, 35), corner };
  }
  PREP = { P, fn, vn, cy, bodyEdges: featureEdges(B.idx, B.F, fn, 0, true), wheelEdges, wheels };
  return PREP;
}

/** Scene-space body surface (before setup transforms) for decal placement. */
export function bodySurface() { if (!DATA) return null; const { P } = prepared(); return { P, idx: DATA.body.idx, fam: DATA.body.fam, F: DATA.body.F }; }

const finish = (zone) => { const f = FINISHES[zone.finish] || FINISHES.gloss; return { metallic: f.metallic, rough: f.rough, pearl: f.pearl, emissive: 0 }; };

/**
 * Build the Controlled Integrator mesh. Same contract as carMesh.buildCar(geo, paint); falls back to it when
 * the facet streams have not been loaded.
 */
export function buildVehicle(geo = {}, paint = DEFAULT_PAINT) {
  if (!DATA) return buildCar(geo, paint);
  paint = { ...DEFAULT_PAINT, ...paint };
  const g = { rideFront: 0, rideRear: 0, camberFront: -1.5, camberRear: -1, tireWidthF: 265, tireWidthR: 305, drivetrain: 'AWD', ...geo };
  const shell = new MeshBuilder(), inner = new MeshBuilder();
  groundMesh(shell);

  const zone = (k) => paint[k] || paint.body;
  const M = {
    body: [hexToRgb(zone('body').color), finish(zone('body')), PART.BODY],
    roof: [hexToRgb(zone('roof').color), finish(zone('roof')), PART.ROOF],
    accent: [hexToRgb(zone('accent').color), finish(zone('accent')), PART.ACCENT],
    glass: [hexToRgb(paint.glass ? paint.glass.color : '#0b1014').map((v) => v * 0.5), { metallic: 0, rough: 0.03, pearl: 0, emissive: 0 }, PART.GLASS],
    rubber: [[0.045, 0.047, 0.05], { metallic: 0, rough: 0.75, pearl: 0, emissive: 0 }, PART.ACCENT],
    under: [[0.05, 0.052, 0.056], { metallic: 0.2, rough: 0.7, pearl: 0, emissive: 0 }, PART.CHASSIS],
    // paint.lights (optional, from the Lighting app): emissive scale + lens colour for head and tail lamps
    head: [paint.lights?.headColor ? hexToRgb(paint.lights.headColor) : [0.85, 0.92, 1.0], { metallic: 0, rough: 0.2, pearl: 0, emissive: 1.2 * (paint.lights?.head ?? 1) }, PART.HEADLIGHT],
    tail: [[1.0, 0.06, 0.08], { metallic: 0, rough: 0.2, pearl: 0, emissive: 1.1 * (paint.lights?.tail ?? 1) }, PART.TAILLIGHT],
  };

  // --- body -------------------------------------------------------------------------------------------
  const B = DATA.body, rf = g.rideFront / 1000, rr = g.rideRear / 1000;
  const wb = (MOUNTS[0].at[0] - MOUNTS[2].at[0]) * MODEL_SCALE;
  const bodyM = mul(T(0, (rf + rr) / 2, 0), RX(Math.atan2(rr - rf, wb)));
  const { P, fn, vn, bodyEdges, cy } = prepared();
  // Paint zones from the authored families: 6 = upper body, 8 = lower body (with the sills and rear lip as trim),
  // 9 = cabin roof and pillars, 7 = glass, 12 = grille, 13/14 = lamps, 15 = underbody and plate.
  const sillY = toScene(0, 0, 0.06)[1], lipY = toScene(0, 0, 0.84)[1];
  const pick = (f, cy) => {
    switch (B.fam[f]) {
      case FAM.COAT: return M.body;
      case FAM.TRIM: return cy < sillY || cy > lipY ? M.accent : M.body;
      case FAM.RUBBER: return M.roof;
      case FAM.GLASS: return M.glass;
      case FAM.TRIM2: case FAM.GRILLE: return M.accent;
      case FAM.HEAD: return M.head;
      case FAM.TAIL: return M.tail;
      case FAM.UNDER: return M.under;
      default: return M.accent;
    }
  };
  shell.setMatrix(bodyM);
  const base = shell.n, map = new Int32Array(B.F * 3).fill(-1);
  // paint.cabin (Lighting app, Interior): cut the glass and the roof / pillars away to look into the cabin
  const cut = !!paint.cabin;
  for (let f = 0; f < B.F; f++) {
    const a = B.idx[f * 3], b = B.idx[f * 3 + 1], c = B.idx[f * 3 + 2];
    if (cut) {
      const fm = B.fam[f], cz = (P[a][2] + P[b][2] + P[c][2]) / 3;
      if (fm === FAM.GLASS || (fm === FAM.RUBBER && cy[f] > 0.88 && cz > -1.02 && cz < 1.14)) continue;
    }
    const [col, mat, part] = pick(f, cy[f]);
    const ia = shell.vert(P[a], vn[f * 3], col, mat, part), ib = shell.vert(P[b], vn[f * 3 + 1], col, mat, part), ic = shell.vert(P[c], vn[f * 3 + 2], col, mat, part);
    shell.tri(ia, ib, ic);
    map[f * 3] = ia; map[f * 3 + 1] = ib; map[f * 3 + 2] = ic;
  }
  // wireframe edges for the X-ray view: every body edge reads like the reference blueprints
  const firstCorner = new Int32Array(B.V).fill(-1);
  for (let f = 0; f < B.F; f++) for (let k = 0; k < 3; k++) if (firstCorner[B.idx[f * 3 + k]] < 0 && map[f * 3 + k] >= 0) firstCorner[B.idx[f * 3 + k]] = map[f * 3 + k];
  const be = bodyEdges;
  for (let i = 0; i < be.length; i += 2) if (firstCorner[be[i]] >= 0 && firstCorner[be[i + 1]] >= 0) shell.line(firstCorner[be[i]], firstCorner[be[i + 1]]);
  void base;
  if (cut) { buildCabin(shell, paint.cabin, bodyM); shell.setMatrix(bodyM); }
  numberDecals(shell, bodySurface(), paint.number);
  shell.setMatrix(bodyM); wingMesh(shell, paint, g.wing ?? 0.4, g.wingEnabled ?? true);

  // --- wheels -----------------------------------------------------------------------------------------
  const rimF = FINISHES[paint.rims.finish] || FINISHES.metallic;
  const rimMat = { metallic: rimF.metallic, rough: rimF.rough, pearl: rimF.pearl, emissive: 0 }, rimCol = hexToRgb(paint.rims.color);
  const tyreCol = [0.035, 0.035, 0.04], tyreMat = { metallic: 0, rough: 0.85, pearl: 0, emissive: 0 };
  const calF = FINISHES[paint.calipers.finish] || FINISHES.gloss, calMat = { metallic: calF.metallic, rough: calF.rough, pearl: calF.pearl };
  const calCol = hexToRgb(paint.calipers.color);
  for (const m of MOUNTS) {
    const hub = toScene(m.at[0], m.at[1], m.at[2]);
    const cam = ((m.front ? g.camberFront : g.camberRear) * Math.PI) / 180;
    const wScale = (m.front ? g.tireWidthF / 265 : g.tireWidthR / 305);
    const side = m.right ? -1 : 1;                       // scene +x is the vehicle's left
    // local wheel frame: x = axle (outboard), y = up, z = forward
    const local = mul(T(hub[0], hub[1], hub[2]), S(side, 1, 1), RZ(-cam), S(MODEL_SCALE * wScale, MODEL_SCALE, MODEL_SCALE));
    for (const [D, kind] of [[DATA.tyre, 'tyre'], [DATA.rim, 'rim']]) {
      shell.setMatrix(local);
      const W = prepared().wheels[kind], isRim = kind === 'rim';
      const first = shell.bulkTris(W.pos, W.nrm, W.count, isRim ? rimCol : tyreCol, isRim ? rimMat : tyreMat, isRim ? PART.RIM : PART.TIRE);
      const { pairs, corner } = prepared().wheelEdges[kind];
      for (let i = 0; i < pairs.length; i += 2) shell.line(first + corner[pairs[i]], first + corner[pairs[i + 1]]);
    }
    // brake disc + caliper behind the rim face (paintable)
    const hubLocal = mul(T(hub[0], hub[1], hub[2]), S(side, 1, 1), RZ(-cam));
    shell.setMatrix(mat4.identity());
    cylinder(shell, mul(hubLocal, T(-0.03, 0, 0)), 0.2, 0.03, 28, [0.35, 0.35, 0.37], { metallic: 0.9, rough: 0.35 }, PART.DISC, true, 2);
    box(shell, [-0.03, 0, 0], [0.08, 0.07, 0.16], calCol, calMat, PART.CALIPER, mul(RX(m.front ? 2.2 : 0.9), T(0, 0, 0.17)), hubLocal);
  }
  shell.setMatrix(mat4.identity());

  // --- internals (X-ray) --------------------------------------------------------------------------------
  inner.setMatrix(bodyM); buildInternals(inner, { ...g, springVisual: 1 });

  const length = 6.22 * MODEL_SCALE;
  return { shell: shell.build(), internals: inner.build(), meta: { length, wheelbase: wb, model: 'Controlled Integrator' } };
}
