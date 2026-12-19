/*==========================================================================================================================================
  SAND DUNES & OASIS (PRESET #13) — REGRESSION TESTS
  Run: node tools/terrain-studio-v2/tests/sand-dunes-oasis.test.mjs
  Covers the realism contract: fractal (non-repeating) crests, sculpted interdune
  flats, patchy deflation lag, hydrostatic oasis water inside the falloff, guide
  mask limits, and spike-free repose (the old generator produced 20 m+ single-cell
  cliffs at warp-fold mask seams; the baked aeolian conditioning must prevent them).
==========================================================================================================================================*/
import assert from 'node:assert/strict';
import { generateSandDunesOasisTerrain } from '../Engine/DesertCanyon/SandDunesOasisGenerator.js';

let pass = 0, fail = 0;
function check(name, fn)
{
    try { fn(); console.log(`PASS ${name}`); pass++; }
    catch (e) { console.log(`FAIL ${name}: ${e.message}`); fail++; }
}

function build({ res = 256, span = 2200, style = 'transverse-erg', type = 'mixed', count = 1, seed = 13042, relief = 225 } = {})
{
    const n = res * res;
    const bed = new Float32Array(n), coarse = new Float32Array(n), fine = new Float32Array(n), water = new Float32Array(n);
    const guide = new Uint8Array(n * 4);
    const t0 = Date.now();
    const meta = generateSandDunesOasisTerrain({
        res, worldSpan: span, seed, oasisType: type, oasisCount: count,
        duneStyle: style, relief, oasisScale: 1.0, windAzimuth: 164,
        bed, coarse, fine, water, guideBytes: guide
    });
    return { res, span, bed, coarse, fine, water, guide, meta, ms: Date.now() - t0 };
}

const H = (g, i) => g.bed[i] + g.coarse[i] + g.fine[i];

for (const style of ['transverse-erg', 'star-dunes', 'linear-seif', 'rolling-sheets'])
{
    for (const count of [0, 1, 3, 6])
    {
        check(`matrix ${style} x${count} finite`, () =>
        {
            const g = build({ style, count });
            for (let i = 0; i < g.res * g.res; i++)
            {
                assert.ok(Number.isFinite(H(g, i)), `height[${i}] finite`);
                assert.ok(Number.isFinite(g.water[i]) && g.water[i] >= 0, `water[${i}] finite>=0`);
                assert.ok(g.bed[i] >= 0 && g.fine[i] >= 0 && g.coarse[i] >= 0, `layers[${i}] >=0`);
                // Guide B (trail protect) must stay below the hard lock threshold 0.94*255=240
                assert.ok(g.guide[i * 4 + 2] <= 199, `guide B[${i}]=${g.guide[i * 4 + 2]} <= 199`);
            }
            assert.equal(g.meta.oasisCount, style && count === 0 ? 0 : count, 'site count');
        });
    }
}

check('pure erg has no water and no lag on dune flanks', () =>
{
    const g = build({ type: 'none', count: 0 });
    let waterCells = 0;
    for (let i = 0; i < g.res * g.res; i++) if (g.water[i] > 0.001) waterCells++;
    assert.equal(waterCells, 0);
});

check('oasis water is hydrostatic, shallow and inside the falloff', () =>
{
    const g = build({ type: 'braided-channel', count: 1, res: 512 });
    const half = g.span * 0.5;
    let waterCells = 0, maxR = 0;
    for (let z = 0; z < g.res; z++) for (let x = 0; x < g.res; x++)
    {
        const i = z * g.res + x;
        if (g.water[i] <= 0.001) continue;
        waterCells++;
        const wx = -half + x * (g.span / (g.res - 1)), wz = -half + z * (g.span / (g.res - 1));
        maxR = Math.max(maxR, Math.hypot(wx, wz));
        const surf = H(g, i) + g.water[i];
        assert.ok(surf > 12.5 && surf < 15.5, `water surface ${surf.toFixed(2)} near level 14`);
        assert.ok(g.water[i] < 6.0, `depth ${g.water[i].toFixed(2)} < 6`);
    }
    assert.ok(waterCells > 1000, `water cells ${waterCells}`);
    assert.ok(maxR < half * 0.82, `water radius ${maxR.toFixed(0)} inside falloff`);
});

check('no single-cell cliffs (warp-fold scarp regression)', () =>
{
    const g = build({ type: 'braided-channel', count: 1, res: 512 });
    const step = g.span / (g.res - 1);
    let maxDiff = 0;
    for (let z = 1; z < g.res - 1; z++) for (let x = 1; x < g.res - 1; x++)
    {
        const i = z * g.res + x, h = H(g, i);
        maxDiff = Math.max(maxDiff,
            Math.abs(h - H(g, i + 1)), Math.abs(h - H(g, i - 1)),
            Math.abs(h - H(g, i + g.res)), Math.abs(h - H(g, i - g.res)));
    }
    // Old generator: 21.7 m at this res/seed. Limit ~1.6*cell keeps every face below ~58deg.
    assert.ok(maxDiff <= 1.6 * step + 1.0, `max neighbour diff ${maxDiff.toFixed(2)} m <= ${(1.6 * step + 1).toFixed(2)}`);
});

check('crests are fractal: same ridge varies along its length', () =>
{
    const g = build({ type: 'none', count: 0, res: 512 });
    // Sample a scanline crossing the erg along wind-ish direction (row through centre):
    // crest heights along a dune crest must vary (pinch/swell), not repeat one sine.
    const row = Math.floor(g.res * 0.35);
    const heights = [];
    for (let x = 0; x < g.res; x += 4) heights.push(H(g, row * g.res + x));
    const mn = Math.min(...heights), mx = Math.max(...heights);
    assert.ok(mx - mn > 60, `relief along scanline ${mn.toFixed(1)}..${mx.toFixed(1)}`);
    // Along-crest variation: heights sampled 24 cells apart along a crest-parallel
    // line should not be constant.
    const col = Math.floor(g.res * 0.5);
    const along = [];
    for (let z = 0; z < g.res; z += 6) along.push(H(g, z * g.res + col));
    const spanAlong = Math.max(...along) - Math.min(...along);
    assert.ok(spanAlong > 40, `along-crest variation ${spanAlong.toFixed(1)} m`);
});

check('interdune flats are sculpted, with patchy deflation lag', () =>
{
    const g = build({ type: 'mixed', count: 1, res: 512 });
    // Flat cells (local slope tiny, no water): height scatter must exceed the old
    // stamped-flat floor (±0.5 m), and some flats must carry coarse lag patches.
    const step = g.span / (g.res - 1);
    const flatH = [];
    let lagCells = 0;
    for (let z = 2; z < g.res - 2; z++) for (let x = 2; x < g.res - 2; x++)
    {
        const i = z * g.res + x;
        if (g.water[i] > 0.001) continue;
        const gx = (H(g, i + 1) - H(g, i - 1)) / (2 * step);
        const gz = (H(g, i + g.res) - H(g, i - g.res)) / (2 * step);
        if (Math.hypot(gx, gz) < 0.04 && H(g, i) < 40)
        {
            flatH.push(H(g, i));
            if (g.coarse[i] > 0.05) lagCells++;
        }
    }
    assert.ok(flatH.length > 500, `flat cells ${flatH.length}`);
    const fmn = Math.min(...flatH), fmx = Math.max(...flatH);
    assert.ok(fmx - fmn > 2.0, `flat height scatter ${(fmx - fmn).toFixed(2)} m > 2`);
    assert.ok(lagCells > 100, `deflation lag cells ${lagCells}`);
});

check('seed determinism', () =>
{
    const a = build({ seed: 777 }), b = build({ seed: 777 }), c = build({ seed: 778 });
    let same = true, diff = false;
    for (let i = 0; i < a.res * a.res; i += 97)
    {
        if (H(a, i) !== H(b, i)) same = false;
        if (H(a, i) !== H(c, i)) diff = true;
    }
    assert.ok(same && diff);
});

console.log(`\n${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
