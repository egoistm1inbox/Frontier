// Headless smoke test: build many library variants and verify geometry,
// determinism, and book instancing. Run with: npm test

import { createDesign, FORMS, FACADES, LAYOUTS } from '../src/design.js';
import { buildLibrary, disposeLibrary } from '../src/builder.js';

let failures = 0;

function check(cond, msg) {
  if (!cond) {
    failures++;
    console.error('  ✗', msg);
  }
}

function statsOf(lib) {
  let meshes = 0, verts = 0, tris = 0, instanced = 0, instCount = 0;
  lib.group.traverse((o) => {
    if (!o.isMesh) return;
    meshes++;
    const g = o.geometry;
    const v = g.attributes.position ? g.attributes.position.count : 0;
    verts += v;
    tris += g.index ? g.index.count / 3 : v / 3;
    if (o.isInstancedMesh) {
      instanced++;
      instCount += o.count;
    }
  });
  return { meshes, verts, tris, instanced, instCount };
}

console.log('— per-form builds (all façades) —');
for (const form of FORMS) {
  for (const facade of FACADES) {
    const design = createDesign(`test-${form.id}-${facade.id}`, { form, facade });
    let lib;
    try {
      lib = buildLibrary(design);
    } catch (err) {
      failures++;
      console.error(`  ✗ ${form.id}/${facade.id}: threw`, err);
      continue;
    }
    const s = statsOf(lib);
    check(s.meshes > 5, `${form.id}/${facade.id}: too few meshes (${s.meshes})`);
    check(s.tris > 5000, `${form.id}/${facade.id}: too few tris (${s.tris})`);
    check(s.instanced >= 1, `${form.id}/${facade.id}: no book mesh`);
    check(s.instCount > 500, `${form.id}/${facade.id}: too few books (${s.instCount})`);
    check(lib.meta.bookCount === s.instCount, `${form.id}/${facade.id}: bookCount mismatch`);
    check(lib.meta.platform.w > 10, `${form.id}/${facade.id}: bad platform`);
    check(lib.meta.outsidePeople >= 3, `${form.id}/${facade.id}: few outside people`);
    console.log(
      `  ✓ ${form.id.padEnd(8)} ${facade.id.padEnd(8)} meshes=${String(s.meshes).padStart(3)} ` +
      `tris=${Math.round(s.tris / 1000)}k books=${s.instCount} name="${design.name}"`
    );
    disposeLibrary(lib);
  }
}

console.log('— per-layout builds —');
for (const layout of LAYOUTS) {
  for (const form of ['bar', 'court', 'podium']) {
    const design = createDesign(`layout-${layout.id}-${form}`, {
      layout, form: FORMS.find((f) => f.id === form),
    });
    let lib;
    try {
      lib = buildLibrary(design);
    } catch (err) {
      failures++;
      console.error(`  ✗ ${layout.id}/${form}: threw`, err);
      continue;
    }
    const s = statsOf(lib);
    check(s.instCount > 500, `${layout.id}/${form}: too few books (${s.instCount})`);
    console.log(`  ✓ ${layout.id.padEnd(10)} ${form.padEnd(8)} books=${s.instCount} runs=${lib.meta.stats.shelfRuns}`);
    disposeLibrary(lib);
  }
}

console.log('— determinism —');
{
  const a = createDesign('DETERMINISM-42');
  const b = createDesign('DETERMINISM-42');
  check(a.name === b.name, 'design name not deterministic');
  check(a.facade.id === b.facade.id, 'façade not deterministic');
  check(JSON.stringify(a.bookColors) === JSON.stringify(b.bookColors), 'book colours not deterministic');

  const libA = buildLibrary(createDesign('DETERMINISM-42'));
  const libB = buildLibrary(createDesign('DETERMINISM-42'));
  const sa = statsOf(libA), sb = statsOf(libB);
  check(sa.meshes === sb.meshes, `mesh count differs: ${sa.meshes} vs ${sb.meshes}`);
  check(sa.instCount === sb.instCount, `book count differs: ${sa.instCount} vs ${sb.instCount}`);
  check(sa.tris === sb.tris, `tri count differs: ${sa.tris} vs ${sb.tris}`);
  console.log(`  ✓ identical builds (${sa.meshes} meshes, ${sa.instCount} books)`);
  disposeLibrary(libA);
  disposeLibrary(libB);
}

console.log('— uniqueness —');
{
  const names = new Set();
  const keys = new Set();
  for (let i = 0; i < 60; i++) {
    const d = createDesign(`unique-${i}`);
    names.add(d.name + '|' + d.form.id + '|' + d.facade.id + '|' + d.layout.id + '|' + d.palette.id);
    keys.add(`${d.form.id}-${d.facade.id}-${d.layout.id}`);
  }
  check(keys.size > 10, `seeds produce too little variety (${keys.size} combos)`);
  console.log(`  ✓ 60 seeds → ${names.size} distinct identities, ${keys.size} form/facade/layout combos`);
}

console.log(failures === 0 ? '\nALL TESTS PASSED' : `\n${failures} FAILURES`);
process.exit(failures === 0 ? 0 : 1);
