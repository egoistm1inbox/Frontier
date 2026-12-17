// Headless verification: builds cities for several seeds, sweeps the
// construction & damage sliders, and asserts sane visibility behaviour.

import { collectCity, createWorld } from '../src/city.js';
import { itemVisible } from '../src/pool.js';
import { stageToProgress, STAGES } from '../src/layout.js';
import { createMaterials, tintForDamage } from '../src/materials.js';

let failures = 0;
const ok = (cond, msg) => {
  if (cond) console.log(`  ✓ ${msg}`);
  else { failures++; console.error(`  ✗ FAIL: ${msg}`); }
};

function collectState(seed, blocks) {
  const plan = { seed, blocks };
  const { plan: p, out } = collectCity(plan);
  return { plan: p, out };
}

function countVisible(out, st) {
  const perSys = {};
  let total = 0;
  for (const [name, items] of Object.entries(out)) {
    for (const it of items) {
      if (itemVisible(it, st)) {
        total++;
        perSys[it.sys] = (perSys[it.sys] || 0) + 1;
      }
    }
  }
  return { total, perSys };
}

function allFinite(out) {
  for (const items of Object.values(out)) {
    for (const it of items) {
      const a = it.m.elements;
      for (let i = 0; i < 16; i++) if (!Number.isFinite(a[i])) return false;
      if (!Number.isFinite(it.x + it.y + it.z)) return false;
    }
  }
  return true;
}

// ---------------------------------------------------------- multi-seed build
console.log('\n[1] city generation across seeds & sizes');
for (const [seed, blocks] of [[1, 3], [42, 5], [20261217, 5], [777, 7]]) {
  const t0 = Date.now();
  const { plan, out } = collectState(seed, blocks);
  const nItems = Object.values(out).reduce((a, v) => a + v.length, 0);
  const ms = Date.now() - t0;
  ok(plan.buildings.length > 0, `seed ${seed} ${blocks}×${blocks}: ${plan.buildings.length} buildings, ${plan.blasts.length} blasts, ${nItems} items, ${ms}ms`);
  ok(allFinite(out), `seed ${seed}: all matrices finite`);
}

// ------------------------------------------------------ detailed sweep (main)
console.log('\n[2] construction & damage sweep (seed 20261217, 5×5)');
const { plan, out } = collectState(20261217, 5);
const N = plan.buildings.length;
const progress = new Float32Array(N);
const mkSt = (stage, damage, force = false, sys = null) => ({
  stage, damage, forceRebar: force,
  sys: sys || { site: true, structure: true, rebar: true, facade: true, mep: true, interior: true, roof: true },
  progress,
});
const setStage = (s) => {
  for (let i = 0; i < N; i++) progress[i] = stageToProgress(s, plan.buildings[i].offset);
};

setStage(8);
const done = countVisible(out, mkSt(8, 0));
console.log('  stage 8, damage 0 →', JSON.stringify(done.perSys));
ok(done.perSys.facade > 1000, `facade panels present when complete (${done.perSys.facade})`);
ok(done.perSys.structure > 500, `structure present (${done.perSys.structure})`);
ok(done.perSys.mep > 300, `MEP present (${done.perSys.mep})`);
ok(done.perSys.interior > 300, `lobbies/interiors present (${done.perSys.interior})`);
ok(done.perSys.roof > 200, `roof plant present (${done.perSys.roof})`);
ok((done.perSys.rebar || 0) === 0, `rebar hidden after pour at damage 0 (${done.perSys.rebar || 0})`);

setStage(2);
const early = countVisible(out, mkSt(2, 0));
console.log('  stage 2, damage 0 →', JSON.stringify(early.perSys));
ok((early.perSys.rebar || 0) > 500, `rebar cages visible during construction (${early.perSys.rebar || 0})`);
ok((early.perSys.facade || 0) === 0, 'no facade yet at stage 2');

setStage(0);
const site = countVisible(out, mkSt(0, 0));
console.log('  stage 0, damage 0 →', JSON.stringify(site.perSys));
ok(site.total > 0 && site.total < done.total * 0.15, `stage 0 is nearly bare ground (${site.total} items)`);

// x-ray forces rebar visible on the finished city
setStage(8);
const xray = countVisible(out, mkSt(8, 0, true));
ok((xray.perSys.rebar || 0) > 500, `x-ray exposes rebar on finished city (${xray.perSys.rebar || 0})`);

// facade toggle
const noFacade = countVisible(out, mkSt(8, 0, false, { site: true, structure: true, rebar: true, facade: false, mep: true, interior: true, roof: true }));
ok((noFacade.perSys.facade || 0) === 0, 'facade toggle hides all facade items');

// damage sweeps
let prevFacade = Infinity, prevStruct = Infinity, rubbleAt100 = 0, rebarAt100 = 0;
for (const d of [0, 0.25, 0.5, 0.75, 1]) {
  const r = countVisible(out, mkSt(8, d));
  console.log(`  damage ${(d * 100).toFixed(0)}% → facade ${r.perSys.facade || 0}, structure ${r.perSys.structure || 0}, rebar ${r.perSys.rebar || 0}`);
  ok((r.perSys.facade || 0) <= prevFacade, `facade monotonically destroyed at ${d * 100}%`);
  prevFacade = r.perSys.facade || 0;
  if (d === 1) { rubbleAt100 = r.perSys.structure || 0; rebarAt100 = r.perSys.rebar || 0; }
}
ok(prevFacade < done.perSys.facade * 0.5, `most facade destroyed at 100% (${prevFacade} < ${done.perSys.facade * 0.5})`);
ok(rebarAt100 > 500, `rebar exposed at 100% damage (${rebarAt100})`);
ok(rubbleAt100 > 100, `rubble & stubs present at 100% (${rubbleAt100})`);

// epicenter must fall before the outskirts
const epiB = plan.buildings.reduce((a, b) => {
  const pr = Math.max(...plan.blasts.map((bl) => Math.max(0, Math.min(1, 1 - Math.hypot(b.x - bl.x, b.z - bl.z) / bl.R))));
  return pr > a._p ? { ...b, _p: pr } : a;
}, { _p: -1 });
const farB = plan.buildings.reduce((a, b) => {
  const pr = Math.max(...plan.blasts.map((bl) => Math.max(0, Math.min(1, 1 - Math.hypot(b.x - bl.x, b.z - bl.z) / bl.R))));
  return pr < a._p ? { ...b, _p: pr } : a;
}, { _p: 2 });
console.log(`  epicenter building #${epiB.id} prox ${epiB._p.toFixed(2)} vs far building #${farB.id} prox ${farB._p.toFixed(2)}`);
ok(epiB._p > farB._p, 'blast proximity spread exists');

// ------------------------------------------------------------- world objects
console.log('\n[3] createWorld headless (InstancedMesh build + update + dispose)');
const M = createMaterials();
const w = createWorld({ seed: 99, blocks: 3, stage: 8, damage: 0, forceRebar: false, sys: mkSt(8, 0).sys }, M);
const st = w.stats();
console.log(`  pools ${st.pools}, instances ${st.instances}, verts ${(st.verts / 1e6).toFixed(1)}M`);
ok(st.pools >= 20, `pool count reasonable (${st.pools})`);
ok(st.instances > 5000, `instances generated (${st.instances})`);
ok(st.verts < 60e6, `vertex budget ok (${(st.verts / 1e6).toFixed(1)}M < 60M)`);
const r1 = w.update({ ...mkSt(8, 0), progress: new Float32Array(w.plan.buildings.length).fill(1) });
ok(r1.visible > 1000, `update produced visible instances (${r1.visible})`);
tintForDamage(M, 1); tintForDamage(M, 0);
w.dispose();
ok(true, 'dispose ran without errors');

// --------------------------------------------------------------- stage names
console.log('\n[4] stage labels');
ok(STAGES.length === 9, `9 stages (${STAGES.join(' · ')})`);
for (let s = 0; s <= 8; s++) {
  setStage(s);
  const pMax = Math.max(...progress);
  console.log(`  S${s} ${STAGES[s]} — leading progress ${(stageToProgress(s, 0) * 100).toFixed(0)}%`);
}
ok(stageToProgress(8, 1) === 1 && stageToProgress(0, 0) === 0, 'progress endpoints exact');

console.log(failures === 0 ? '\nALL CHECKS PASSED ✅' : `\n${failures} CHECKS FAILED ❌`);
process.exit(failures === 0 ? 0 : 1);
