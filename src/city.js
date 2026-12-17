// Turns a city plan into a renderable world: instanced pools for every
// building system, merged static geometry for streets, plus blast craters
// and mushroom clouds.

import * as THREE from 'three';
import {
  mergeAll, UNIT_BOX, treeGeo, mushroomCloudGeo, rubbleChunkGeo,
  columnCageGeo, gradeCageGeo, footingMatGeo, edgeStripXGeo, edgeStripZGeo,
  bentRodsGeo, brokenStubGeo, brokenSlabGeo, louverPanelGeo,
} from './geometry.js';
import { generateCityPlan } from './layout.js';
import { emitBuilding } from './building.js';
import { PoolSet, makeItem } from './pool.js';

const TREE = treeGeo();
const CLOUD_GEO = mushroomCloudGeo();
const BLAST_RUBBLE = rubbleChunkGeo(47);

function boxGeo(x, y, z, sx, sy, sz, ry = 0) {
  const g = UNIT_BOX.clone();
  const m = new THREE.Matrix4();
  if (ry) {
    m.makeRotationY(ry);
    m.scale(new THREE.Vector3(sx, sy, sz));
  } else {
    m.makeScale(sx, sy, sz);
  }
  m.setPosition(x, y, z);
  g.applyMatrix4(m);
  return g;
}

export function collectCity(state) {
  const plan = generateCityPlan(state.seed, { blocks: state.blocks });
  const out = {};
  const put = (pool, m, x, y, z, meta) => {
    (out[pool] ||= []).push(makeItem(m, x, y, z, meta));
  };

  for (const b of plan.buildings) {
    const info = emitBuilding(b, plan, out);
    b.height = info.yTop;
  }

  // --- trees ---
  for (const t of plan.trees) {
    const kill = 0.5 / (0.75 + 0.25 * blastProx(t.x, t.z, plan));
    const meta = { sys: 'site', appear: 0.04, kill };
    const m = new THREE.Matrix4().makeScale(t.s, t.s, t.s).setPosition(t.x, 0, t.z);
    put('trunk', m, t.x, 0, t.z, meta);
    put('foliage', m, t.x, 0, t.z, meta);
  }

  // --- blast rubble rings ---
  const rngSeed = state.seed ^ 0x9e3779b9;
  let rs = rngSeed >>> 0;
  const rnd = () => {
    rs = (rs + 0x6d2b79f5) | 0;
    let t = Math.imul(rs ^ (rs >>> 15), 1 | rs);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  for (const bl of plan.blasts) {
    const n = 46;
    for (let i = 0; i < n; i++) {
      const a = rnd() * Math.PI * 2;
      const r = bl.R * (0.28 + rnd() * 0.55);
      const x = bl.x + Math.cos(a) * r;
      const z = bl.z + Math.sin(a) * r;
      const s = 0.6 + rnd() * 2.6;
      const m = new THREE.Matrix4();
      const e = new THREE.Euler(rnd() * 0.6 - 0.3, rnd() * 6.3, rnd() * 0.6 - 0.3);
      m.makeRotationFromEuler(e);
      m.scale(new THREE.Vector3(s, s * (0.4 + rnd() * 0.8), s * (0.6 + rnd() * 0.8)));
      m.setPosition(x, 0, z);
      put('blastRubble', m, x, 0, z, {
        sys: 'site', mode: 'reveal', appear: 0, show: 0.05 + rnd() * 0.2,
      });
    }
  }

  // --- static streets ---
  const S = { ground: [], road: [], roadPaint: [], sidewalk: [], parkGrass: [], plaza: [] };
  const { total, origin, cell, ROAD, B, SIDE, blocks } = plan;

  S.ground.push(new THREE.PlaneGeometry(total * 4, total * 4).rotateX(-Math.PI / 2));

  for (let g = 0; g < blocks; g++) {
    const rc = origin + g * cell + ROAD / 2;
    S.road.push(new THREE.PlaneGeometry(total, ROAD).rotateX(-Math.PI / 2).translate(0, 0.012, rc));
    S.road.push(new THREE.PlaneGeometry(ROAD, total).rotateX(-Math.PI / 2).translate(rc, 0.015, 0));
    // lane dashes
    for (let k = 0; k * 7 < total; k++) {
      const t = -total / 2 + k * 7 + 3;
      S.roadPaint.push(boxGeo(t, 0.03, rc, 2.6, 0.02, 0.16));
      S.roadPaint.push(boxGeo(rc, 0.033, t, 0.16, 0.02, 2.6));
    }
  }

  for (const blk of plan.blockCenters) {
    const { bx0, bz0, bx1, bz1 } = blk;
    const cy = 0.075;
    S.sidewalk.push(boxGeo((bx0 + bx1) / 2, cy, bz0 - SIDE / 2, B + 2 * SIDE, 0.15, SIDE));
    S.sidewalk.push(boxGeo((bx0 + bx1) / 2, cy, bz1 + SIDE / 2, B + 2 * SIDE, 0.15, SIDE));
    S.sidewalk.push(boxGeo(bx0 - SIDE / 2, cy, (bz0 + bz1) / 2, SIDE, 0.15, B));
    S.sidewalk.push(boxGeo(bx1 + SIDE / 2, cy, (bz0 + bz1) / 2, SIDE, 0.15, B));
    // crosswalk stripes on all four approaches
    for (const s of [-1, 1]) {
      for (let i = -3; i <= 3; i++) {
        S.roadPaint.push(boxGeo((bx0 + bx1) / 2 + i * 1.5, 0.03, bz0 + s * (SIDE + 1.6), 0.9, 0.02, 2.4));
        S.roadPaint.push(boxGeo(bx0 + s * (SIDE + 1.6), 0.03, (bz0 + bz1) / 2 + i * 1.5, 2.4, 0.02, 0.9));
      }
    }
  }

  for (const p of plan.parks) S.parkGrass.push(boxGeo(p.x, 0.05, p.z, p.w - 1.5, 0.1, p.d - 1.5));
  for (const p of plan.plazas) S.plaza.push(boxGeo(p.x, 0.05, p.z, p.w - 1.5, 0.1, p.d - 1.5));

  return { plan, out, statics: S };
}

function blastProx(x, z, plan) {
  let prox = 0;
  for (const b of plan.blasts) {
    const d = Math.hypot(x - b.x, z - b.z);
    const p = Math.max(0, Math.min(1, 1 - d / b.R));
    if (p > prox) prox = p;
  }
  return prox;
}

// ---------------------------------------------------------------------------

export function createWorld(state, M) {
  const { plan, out, statics } = collectCity(state);
  const group = new THREE.Group();
  group.name = 'world';

  // static merged meshes
  const staticMat = {
    ground: M.ground, road: M.road, roadPaint: M.roadPaint,
    sidewalk: M.sidewalk, parkGrass: M.parkGrass, plaza: M.plaza,
  };
  for (const key of Object.keys(statics)) {
    if (!statics[key].length) continue;
    const geo = key === 'ground' ? statics[key][0] : mergeAll(statics[key]);
    const mesh = new THREE.Mesh(geo, staticMat[key]);
    mesh.name = `static:${key}`;
    mesh.receiveShadow = key !== 'ground';
    mesh.userData.staticGeo = true;
    group.add(mesh);
  }

  // pools
  const ps = new PoolSet();
  const P = (name, geo, mat, opts) => ps.pool(name, geo, mat, opts);

  P('concrete', UNIT_BOX, M.concrete, { castShadow: true, receiveShadow: true });
  P('spandrel', UNIT_BOX, M.spandrel, { castShadow: true });
  P('glass', UNIT_BOX, M.glass, {});
  P('metal', UNIT_BOX, M.metal, { castShadow: true });
  P('white', UNIT_BOX, M.white, { castShadow: true });
  P('accent', UNIT_BOX, M.accent, { castShadow: true });
  P('dark', UNIT_BOX, M.dark, { castShadow: true });
  P('soil', UNIT_BOX, M.soil, { castShadow: true });
  P('rebarBox', UNIT_BOX, M.rebar, {});
  P('pipe', new THREE.CylinderGeometry(0.06, 0.06, 1, 7, 1, false).translate(0, 0.5, 0),
    M.pipe, { castShadow: true });
  P('light', UNIT_BOX, M.light, {});
  P('cageCol', columnCageGeo(), M.rebar, {});
  P('gradeCage', gradeCageGeo(), M.rebar, {});
  P('matFoot', footingMatGeo(), M.rebar, {});
  P('stripX', edgeStripXGeo(), M.rebar, {});
  P('stripZ', edgeStripZGeo(), M.rebar, {});
  P('bentR', bentRodsGeo(), M.rebar, {});
  P('stubC', brokenStubGeo(), M.concrete, { castShadow: true });
  P('brokenSlab', brokenSlabGeo(), M.concrete, { castShadow: true });
  P('rubble', rubbleChunkGeo(), M.rubble, { castShadow: true });
  P('blastRubble', BLAST_RUBBLE, M.rubble, { castShadow: true });
  P('louver', louverPanelGeo(), M.metal, { castShadow: true });
  P('trunk', TREE.trunk, M.bark, { castShadow: true });
  P('foliage', TREE.foliage, M.foliage, { castShadow: true });

  for (const [name, items] of Object.entries(out)) {
    const pool = ps.pools.get(name);
    if (!pool) { console.warn('no pool for', name); continue; }
    for (const it of items) pool.add(it);
  }
  ps.finalize(group);

  // craters + clouds (dynamic, driven by damage)
  const craters = [];
  const clouds = [];
  for (const bl of plan.blasts) {
    const disc = new THREE.Mesh(new THREE.CircleGeometry(bl.R * 0.5, 48), M.crater);
    disc.rotation.x = -Math.PI / 2;
    disc.position.set(bl.x, 0.05, bl.z);
    disc.visible = false;
    disc.userData.dynamic = true;
    group.add(disc);
    craters.push(disc);

    const cloud = new THREE.Mesh(CLOUD_GEO, M.cloud);
    cloud.position.set(bl.x, 0, bl.z);
    const s = bl.R * 0.26;
    cloud.scale.set(s, s, s);
    cloud.visible = false;
    cloud.renderOrder = 5;
    cloud.userData.dynamic = true;
    group.add(cloud);
    clouds.push(cloud);
  }

  return {
    group, plan, pools: ps, craters, clouds,
    update(state) {
      const res = ps.update(state);
      const d = state.damage;
      const cr = Math.max(0, Math.min(1, (d - 0.04) / 0.4));
      for (const c of craters) {
        c.visible = d > 0.04;
        const s = 0.35 + 0.65 * cr;
        c.scale.set(s, s, s);
      }
      const op = smooth01((d - 0.02) / 0.12) * (1 - 0.55 * smooth01((d - 0.45) / 0.55));
      M.cloud.opacity = op;
      for (const c of clouds) c.visible = op > 0.01;
      M.ash.opacity = 0.85 * smooth01((d - 0.08) / 0.4);
      return res;
    },
    stats() { return ps.stats(); },
    dispose() {
      group.traverse((o) => {
        if (o.isInstancedMesh) o.dispose();
        else if (o.isMesh && o.userData.staticGeo) o.geometry.dispose();
        // crater discs & the shared cloud geometry are intentionally kept
      });
      group.clear();
    },
  };
}

function smooth01(x) {
  const t = Math.max(0, Math.min(1, x));
  return t * t * (3 - 2 * t);
}
