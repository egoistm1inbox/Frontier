/*==========================================================================================================================================
                                     SAND DUNES & OASIS GENERATOR — PRESET #13 (TERRAIN STUDIO v2)
   Procedural, deterministic generator for a vast desert erg with monumental, smooth-sweeping asymmetric sand dunes (no fake procedural
   sand ripples — pure sculpted 34° lee slipfaces, sweeping convex stoss flanks, star dunes, and linear seif ridges) paired with 0, 1, or
   many (up to 6) geologically authentic desert oases and a 12-desert + arbitrary custom hex sand palette library.
   Dunes carry fractal crest sinuosity/height pinches, grain-flow slipface tongues, compound secondary barchans, a wind-streaked
   sand sheet, and patchy deflation lag; a final CPU aeolian conditioning pass (anisotropic wind diffusion + saturation-length
   curvature deflation/deposition + fine-only repose relaxation, shoreline-aware) pre-erodes the erg so it arrives weathered.
   Outputs directly into GpuErosionEngine5079's [bedrock, coarse, fine, water] + RGBA erosion guide buffers.
==========================================================================================================================================*/

import { createRng } from '../Simulation/Prng.js';
import { SampleCatmullRomPolyline, Smoothstep, Clamp, Mix } from '../TerrainLayerStack.js';

const DEG2RAD = Math.PI / 180;

export const srgbToLin = (r, g, b) => [
    Math.pow(Clamp(r, 0, 255) / 255, 2.2),
    Math.pow(Clamp(g, 0, 255) / 255, 2.2),
    Math.pow(Clamp(b, 0, 255) / 255, 2.2)
];

function hexToRgb255(hex)
{
    const clean = String(hex || '#e4b062').replace(/[^0-9a-f]/gi, '');
    if (clean.length === 3)
    {
        return [
            parseInt(clean[0] + clean[0], 16),
            parseInt(clean[1] + clean[1], 16),
            parseInt(clean[2] + clean[2], 16)
        ];
    }
    const n = parseInt(clean.padEnd(6, '0').slice(0, 6), 16) || 0xe4b062;
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function scaleLin(c, kr, kg = kr, kb = kr)
{
    return [Clamp(c[0] * kr, 0.004, 1.0), Clamp(c[1] * kg, 0.004, 1.0), Clamp(c[2] * kb, 0.004, 1.0)];
}

function makeSandPalette({ id, name, region, swatchHex, fineRgb, rockARgb, rockBRgb, coarseRgb, plainRgb, boulderARgb, boulderBRgb, waterStyle = 2.0 })
{
    const fine = srgbToLin(...fineRgb);
    const rockA = rockARgb ? srgbToLin(...rockARgb) : scaleLin(fine, 0.24, 0.19, 0.16);
    const rockB = rockBRgb ? srgbToLin(...rockBRgb) : scaleLin(fine, 0.72, 0.65, 0.58);
    const coarse = coarseRgb ? srgbToLin(...coarseRgb) : scaleLin(fine, 0.78, 0.74, 0.69);
    const plainAlbedo = plainRgb ? srgbToLin(...plainRgb) : scaleLin(fine, 0.90, 0.87, 0.83);
    const boulderA = boulderARgb ? srgbToLin(...boulderARgb) : scaleLin(fine, 0.22, 0.16, 0.12);
    const boulderB = boulderBRgb ? srgbToLin(...boulderBRgb) : scaleLin(fine, 0.56, 0.42, 0.30);
    return Object.freeze({
        id,
        name,
        region,
        swatchHex,
        rockA,
        rockB,
        coarse,
        fine,
        plainAlbedo,
        boulderA,
        boulderB,
        waterStyle,
        oasisMode: 2.0 // Enables crisp dark wet-sand shoreline rim & palette-matched shadow bounce (zero fake ripples)
    });
}

/** 12 real-world global desert sand palettes (plus `buildCustomSandPalette` for any arbitrary RGB hex). */
export const SAND_PALETTES = Object.freeze([
    makeSandPalette({
        id: 'sahara-gold',
        name: 'Sahara Golden',
        region: 'Libya / Algeria Erg',
        swatchHex: '#e4b062',
        fineRgb: [228, 176, 98],
        rockARgb: [92, 54, 30],
        rockBRgb: [176, 118, 66],
        coarseRgb: [198, 148, 86],
        plainRgb: [226, 174, 96],
        boulderARgb: [86, 44, 24],
        boulderBRgb: [164, 92, 48],
        waterStyle: 2.0
    }),
    makeSandPalette({
        id: 'arabian-apricot',
        name: 'Arabian Apricot',
        region: 'Rub\' al Khali / Erg Chebbi',
        swatchHex: '#e09454',
        fineRgb: [224, 148, 84],
        rockARgb: [98, 48, 28],
        rockBRgb: [182, 102, 58],
        coarseRgb: [196, 128, 74],
        plainRgb: [222, 146, 82],
        boulderARgb: [88, 38, 22],
        boulderBRgb: [168, 84, 46],
        waterStyle: 2.0
    }),
    makeSandPalette({
        id: 'namib-red',
        name: 'Namib Red',
        region: 'Sossusvlei, Namibia',
        swatchHex: '#c85e36',
        fineRgb: [202, 94, 54],
        rockARgb: [76, 30, 18],
        rockBRgb: [152, 64, 36],
        coarseRgb: [172, 82, 48],
        plainRgb: [198, 92, 52],
        boulderARgb: [68, 26, 16],
        boulderBRgb: [138, 56, 32],
        waterStyle: 2.0
    }),
    makeSandPalette({
        id: 'wadi-crimson',
        name: 'Wadi Rum Rust',
        region: 'Southern Jordan',
        swatchHex: '#ae462c',
        fineRgb: [176, 70, 44],
        rockARgb: [64, 24, 18],
        rockBRgb: [136, 52, 34],
        coarseRgb: [150, 62, 40],
        plainRgb: [172, 68, 42],
        boulderARgb: [58, 22, 16],
        boulderBRgb: [122, 46, 30],
        waterStyle: 2.0
    }),
    makeSandPalette({
        id: 'white-gypsum',
        name: 'White Sands Gypsum',
        region: 'New Mexico / Lençóis',
        swatchHex: '#ebe7de',
        fineRgb: [232, 228, 220],
        rockARgb: [132, 130, 126],
        rockBRgb: [194, 190, 182],
        coarseRgb: [208, 204, 196],
        plainRgb: [230, 226, 218],
        boulderARgb: [126, 120, 112],
        boulderBRgb: [184, 176, 164],
        waterStyle: 1.0
    }),
    makeSandPalette({
        id: 'gobi-champagne',
        name: 'Gobi Pale Buff',
        region: 'Mongolia / Taklamakan',
        swatchHex: '#dacca8',
        fineRgb: [218, 204, 168],
        rockARgb: [96, 86, 68],
        rockBRgb: [168, 152, 122],
        coarseRgb: [188, 174, 142],
        plainRgb: [216, 202, 166],
        boulderARgb: [86, 76, 60],
        boulderBRgb: [150, 136, 108],
        waterStyle: 2.0
    }),
    makeSandPalette({
        id: 'rose-coral',
        name: 'Coral Pink Sand',
        region: 'Utah / Kalahari',
        swatchHex: '#dc9486',
        fineRgb: [220, 148, 134],
        rockARgb: [96, 52, 48],
        rockBRgb: [176, 106, 94],
        coarseRgb: [194, 128, 116],
        plainRgb: [218, 146, 132],
        boulderARgb: [88, 46, 42],
        boulderBRgb: [160, 92, 82],
        waterStyle: 1.0
    }),
    makeSandPalette({
        id: 'wahiba-ochre',
        name: 'Wahiba Ochre',
        region: 'Sharqiya Sands, Oman',
        swatchHex: '#ce9442',
        fineRgb: [208, 148, 66],
        rockARgb: [82, 50, 22],
        rockBRgb: [156, 104, 46],
        coarseRgb: [178, 124, 56],
        plainRgb: [206, 146, 64],
        boulderARgb: [74, 44, 20],
        boulderBRgb: [142, 90, 40],
        waterStyle: 2.0
    }),
    makeSandPalette({
        id: 'atacama-copper',
        name: 'Atacama Copper',
        region: 'Valle de la Luna, Chile',
        swatchHex: '#a87656',
        fineRgb: [172, 122, 88],
        rockARgb: [68, 46, 36],
        rockBRgb: [134, 92, 68],
        coarseRgb: [150, 106, 78],
        plainRgb: [170, 120, 86],
        boulderARgb: [62, 42, 34],
        boulderBRgb: [122, 84, 62],
        waterStyle: 2.0
    }),
    makeSandPalette({
        id: 'mojave-tan',
        name: 'Mojave Warm Tan',
        region: 'Kelso / Mesquite Flats',
        swatchHex: '#cab086',
        fineRgb: [204, 178, 136],
        rockARgb: [86, 72, 56],
        rockBRgb: [156, 132, 100],
        coarseRgb: [178, 154, 118],
        plainRgb: [202, 176, 134],
        boulderARgb: [78, 64, 50],
        boulderBRgb: [142, 118, 88],
        waterStyle: 2.0
    }),
    makeSandPalette({
        id: 'tassili-sienna',
        name: 'Tassili Sienna',
        region: 'Tadrart Rouge, Algeria',
        swatchHex: '#ba6c40',
        fineRgb: [188, 108, 64],
        rockARgb: [54, 28, 20],
        rockBRgb: [128, 66, 40],
        coarseRgb: [158, 90, 54],
        plainRgb: [186, 106, 62],
        boulderARgb: [48, 24, 18],
        boulderBRgb: [112, 58, 36],
        waterStyle: 2.0
    }),
    makeSandPalette({
        id: 'volcanic-black',
        name: 'Volcanic Basalt',
        region: 'Iceland / Tenerife',
        swatchHex: '#2f3238',
        fineRgb: [54, 57, 63],
        rockARgb: [20, 22, 26],
        rockBRgb: [46, 49, 55],
        coarseRgb: [44, 46, 52],
        plainRgb: [52, 55, 61],
        boulderARgb: [18, 20, 24],
        boulderBRgb: [58, 62, 70],
        waterStyle: 1.0
    })
]);

export const SAND_PALETTE_MAP = Object.freeze(
    Object.fromEntries(SAND_PALETTES.map(p => [p.id, p]))
);

/** Synthesizes a harmonious desert sand, bedrock, talus & boulder palette from ANY custom sRGB hex color. */
export function buildCustomSandPalette(hex = '#e4b062')
{
    const rgb = hexToRgb255(hex);
    const fine = srgbToLin(rgb[0], rgb[1], rgb[2]);
    const lum = 0.2126 * fine[0] + 0.7152 * fine[1] + 0.0722 * fine[2];
    const cleanHex = '#' + rgb.map(v => v.toString(16).padStart(2, '0')).join('');
    const darkK = lum > 0.45 ? 0.34 : (lum < 0.05 ? 0.42 : 0.26);
    const midK = lum > 0.45 ? 0.72 : (lum < 0.05 ? 0.85 : 0.68);
    return Object.freeze({
        id: 'custom',
        name: 'Custom Sand',
        region: cleanHex.toUpperCase(),
        swatchHex: cleanHex,
        rockA: scaleLin(fine, darkK, darkK * 0.90, darkK * 0.84),
        rockB: scaleLin(fine, midK, midK * 0.94, midK * 0.88),
        coarse: scaleLin(fine, 0.82, 0.79, 0.75),
        fine,
        plainAlbedo: scaleLin(fine, 0.98, 0.97, 0.96),
        boulderA: scaleLin(fine, darkK * 0.92, darkK * 0.78, darkK * 0.68),
        boulderB: scaleLin(fine, midK * 0.86, midK * 0.76, midK * 0.66),
        waterStyle: (lum > 0.58 || lum < 0.045) ? 1.0 : 2.0,
        oasisMode: 2.0
    });
}

export function resolveSandPalette(paletteId, customHex = '#e4b062')
{
    if (paletteId === 'custom') return buildCustomSandPalette(customHex);
    return SAND_PALETTE_MAP[paletteId] || SAND_PALETTES[0];
}

export const OASIS_TYPES = Object.freeze([
    { id: 'braided-channel',   name: 'Braided Wadi Oasis',        desc: 'Multi-channel stream wrapping around emergent sandbar islands with palms & reeds' },
    { id: 'mixed',             name: 'Mixed / Assorted Oases',    desc: 'Combines braided wadis, lagoon chains, crescent springs & guelta pools across the erg' },
    { id: 'interdune-lagoons', name: 'Interdune Lagoon Chain',    desc: 'Ubari / Lençóis style curved lagoons nestled in parallel dune swales' },
    { id: 'wadi-ribbon',       name: 'Meandering Wadi Ribbon',    desc: 'Tafilalt / Wadi Bani Khalid winding perennial stream opening into twin pools' },
    { id: 'crescent-spring',   name: 'Artesian Crescent & Islet', desc: 'Siwa / Huacachina crescent lagoon with central palm islet & satellite pool' },
    { id: 'guelta-pools',      name: 'Terraced Guelta Pools',     desc: 'Chebika / Ennedi stepped rock-rimmed desert pools linked by spillover channels' },
    { id: 'none',              name: 'Pure Sand Sea (No Oasis)',  desc: 'Uninterrupted vast desert of monumental sand dunes' }
]);

const SINGLE_OASIS_KINDS = ['braided-channel', 'crescent-spring', 'interdune-lagoons', 'wadi-ribbon', 'guelta-pools'];

export const DUNE_STYLES = Object.freeze([
    { id: 'transverse-erg', name: 'Monumental Barchanoid' },
    { id: 'star-dunes',     name: 'Giant Star Dunes (Ghourds)' },
    { id: 'linear-seif',    name: 'Linear Seif Mega-Ridges' },
    { id: 'rolling-sheets', name: 'Broad Rolling Sand Sea' }
]);

/*------------------------------------------------------------------------------------------------------------------------------------------
  Fast deterministic 2D noise, smooth-min & AABB-culled polyline SDF helpers (zero GC pressure inside R×R loop)
------------------------------------------------------------------------------------------------------------------------------------------*/
function hash2(ix, iz, seed)
{
    let n = Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + Math.imul(seed, 1442695041);
    n = (n ^ (n >>> 13)) | 0;
    n = Math.imul(n, 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) * (1 / 4294967296);
}

function vnoise2(x, z, seed)
{
    const ix = Math.floor(x), iz = Math.floor(z);
    const fx = x - ix, fz = z - iz;
    const ux = fx * fx * (3 - 2 * fx);
    const uz = fz * fz * (3 - 2 * fz);
    const a = hash2(ix, iz, seed);
    const b = hash2(ix + 1, iz, seed);
    const c = hash2(ix, iz + 1, seed);
    const d = hash2(ix + 1, iz + 1, seed);
    return a + (b - a) * ux + ((c - a) + (a - b - c + d) * ux) * uz;
}

function fbm2Fast(x, z, seed)
{
    return (
        vnoise2(x, z, seed) * 0.58 +
        vnoise2(x * 2.03 + 17.3, z * 2.01 - 9.1, seed + 131) * 0.28 +
        vnoise2(x * 4.09 - 6.7, z * 4.07 + 13.8, seed + 277) * 0.14
    );
}

/** Fractal 1-D noise along a dune crest (t in metres): octaves at ~625 m / 208 m / 71 m
 *  wavelengths, so crest sinuosity, height pinches and swell vary at every scale a real
 *  erg shows — never one analytic sine repeated on every ridge. Returns ~0..1. */
function crestFbm1D(t, seed)
{
    return (
        vnoise2(t * 0.0016 + seed * 0.37, seed * 1.71, seed + 401) * 0.50 +
        vnoise2(t * 0.0048 + seed * 0.19, seed * 2.29, seed + 431) * 0.30 +
        vnoise2(t * 0.0140 + seed * 0.53, seed * 0.83, seed + 461) * 0.20
    );
}

function smin(a, b, k)
{
    const h = Math.max(k - Math.abs(a - b), 0.0) / k;
    return Math.min(a, b) - h * h * k * 0.25;
}

function smax(a, b, k)
{
    const h = Math.max(k - Math.abs(a - b), 0.0) / k;
    return Math.max(a, b) + h * h * k * 0.25;
}

/** Compiles a variable-width Catmull-Rom ribbon transformed by (cx, cz, cosR, sinR, scale) with a tight AABB. */
function compileChannelXform(pts, halfWidths, xf, padExtra = 32, samplesPerSeg = 5)
{
    const { cx, cz, ca, sa, sc } = xf;
    const worldPts = pts.map(([lx, lz]) => [
        cx + (lx * ca - lz * sa) * sc,
        cz + (lx * sa + lz * ca) * sc
    ]);
    const sampled = SampleCatmullRomPolyline(worldPts, samplesPerSeg);
    const n = sampled.length;
    const xs = new Float32Array(n);
    const zs = new Float32Array(n);
    const ws = new Float32Array(n);
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, maxW = 0;
    for (let i = 0; i < n; i++)
    {
        const t = n > 1 ? i / (n - 1) : 0;
        const wf = t * (halfWidths.length - 1);
        const wi = Math.min(halfWidths.length - 2, Math.floor(wf));
        const hw = Mix(halfWidths[wi], halfWidths[wi + 1], wf - wi) * sc;
        const x = sampled[i][0], z = sampled[i][1];
        xs[i] = x; zs[i] = z; ws[i] = hw;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (z < minZ) minZ = z;
        if (z > maxZ) maxZ = z;
        if (hw > maxW) maxW = hw;
    }
    const pad = maxW + padExtra;
    return { xs, zs, ws, n, minX: minX - pad, maxX: maxX + pad, minZ: minZ - pad, maxZ: maxZ + pad };
}

function evalChannelSdf(ch, px, pz)
{
    const { xs, zs, ws, n } = ch;
    let dMin = 9999.0;
    for (let i = 0; i < n - 1; i++)
    {
        const ax = xs[i], az = zs[i];
        const abx = xs[i + 1] - ax, abz = zs[i + 1] - az;
        const len2 = abx * abx + abz * abz;
        let t = len2 > 1e-6 ? ((px - ax) * abx + (pz - az) * abz) / len2 : 0.0;
        if (t < 0.0) t = 0.0;
        else if (t > 1.0) t = 1.0;
        const dx = px - (ax + abx * t);
        const dz = pz - (az + abz * t);
        const d = Math.sqrt(dx * dx + dz * dz) - (ws[i] + (ws[i + 1] - ws[i]) * t);
        if (d < dMin) dMin = d;
    }
    return dMin;
}

function evalPoolSdf(pool, px, pz)
{
    const dx = px - pool.cx;
    const dz = pz - pool.cz;
    const lx = dx * pool.ca + dz * pool.sa;
    const lz = -dx * pool.sa + dz * pool.ca + (pool.bend || 0) * (lx * lx) * pool.invRx2;
    const nx = lx * pool.invRx;
    const nz = lz * pool.invRz;
    return (Math.sqrt(nx * nx + nz * nz) - 1.0) * pool.minR;
}

function makePoolXform({ lx, lz, rx, rz, ang = 0, bend = 0, level = 14.0, depth = 3.2, isIsland = false, boost = 0.85 }, xf, padExtra = 36)
{
    const { cx, cz, ca, sa, sc } = xf;
    const wcx = cx + (lx * ca - lz * sa) * sc;
    const wcz = cz + (lx * sa + lz * ca) * sc;
    const wrx = rx * sc;
    const wrz = rz * sc;
    const wang = ang - xf.rot;
    const maxR = Math.max(wrx, wrz) * (1.0 + Math.abs(bend) * 0.45) + padExtra;
    return {
        cx: wcx, cz: wcz, rx: wrx, rz: wrz,
        invRx: 1.0 / Math.max(1e-3, wrx),
        invRz: 1.0 / Math.max(1e-3, wrz),
        invRx2: 1.0 / Math.max(400.0, wrx * wrx),
        minR: Math.min(wrx, wrz),
        ca: Math.cos(wang), sa: Math.sin(wang), bend,
        level, depth, isIsland, boost,
        minX: wcx - maxR, maxX: wcx + maxR, minZ: wcz - maxR, maxZ: wcz + maxR
    };
}

/*------------------------------------------------------------------------------------------------------------------------------------------
  Single Oasis Site Builder (compiled in world coordinates with a tight site AABB for fast multi-oasis evaluation!)
------------------------------------------------------------------------------------------------------------------------------------------*/
function buildOasisSite({ type, cx, cz, rot, sc, rng, isHeroDefault, palmAnchors, boulderZones, rockBenches, spanRatio = 2.2 })
{
    const ca = Math.cos(rot), sa = Math.sin(rot);
    const xf = { cx, cz, ca, sa, rot, sc };
    const toWorld = (lx, lz) => [cx + (lx * ca - lz * sa) * sc, cz + (lx * sa + lz * ca) * sc];
    const jA = isHeroDefault ? 0 : 12;
    const pt = (x, z, a = jA) => a > 0 ? [x + rng.signed() * a, z + rng.signed() * a] : [x, z];
    const addPalm = (lx, lz, rad, cnt) => { const [wx, wz] = toWorld(lx, lz); palmAnchors.push([wx, wz, rad * Math.max(0.85, sc), cnt]); };
    const addBld = (lx, lz, rad, cnt) => { const [wx, wz] = toWorld(lx, lz); boulderZones.push([wx, wz, rad * Math.max(0.85, sc), cnt]); };

    const channels = [];
    const waterPools = [];
    const islandBoosts = [];
    const corridors = [];
    // Shape AABBs MUST extend beyond the full dune-damp radius (watBlendHi/corrBlendHi scale with spanRatio) plus the
    // ±42 m domain warp — otherwise the AABB cull slices a live smoothstep transition (axis-aligned rectangle seams).
    const warpPad = 165.0 * Math.max(0.65, spanRatio * 0.60) + 54.0;  // ≥ watBlendHi + warp margin
    const corrPad = 265.0 * Math.max(0.65, spanRatio * 0.60) + 54.0;  // ≥ corrBlendHi + warp margin
    const waterLevelBase = 14.0;

    if (type === 'braided-channel')
    {
        // Multi-channel braided desert oasis stream with pinch-and-swell bends & emergent sandbar islands
        channels.push(compileChannelXform(
            [pt(36, 305, jA * 0.4), pt(12, 248), pt(18, 204), pt(-6, 162)],
            [11, 22, 16, 28], xf, warpPad, 5
        ));
        channels.push(compileChannelXform(
            [pt(-6, 162), pt(-58, 146), pt(-102, 98), pt(-122, 32), pt(-94, -24), pt(-110, -72), pt(-62, -116), pt(-22, -140)],
            [24, 14, 21, 13, 22, 15, 19, 23], xf, warpPad, 5
        ));
        channels.push(compileChannelXform(
            [pt(-4, 162), pt(22, 114), pt(2, 64), pt(24, 14), pt(-8, -36), pt(-4, -82), pt(-32, -124), pt(-22, -140)],
            [22, 13, 18, 12, 20, 14, 18, 22], xf, warpPad, 5
        ));
        channels.push(compileChannelXform(
            [pt(14, 142), pt(82, 118), pt(130, 58), pt(116, 4), pt(138, -50), pt(86, -100), pt(26, -114), pt(-14, -134)],
            [13, 20, 15, 24, 17, 13, 19, 20], xf, warpPad, 5
        ));
        channels.push(compileChannelXform(
            [pt(118, -14), pt(164, -36), pt(150, -82), pt(94, -100)],
            [9, 13, 9, 8], xf, warpPad, 4
        ));
        channels.push(compileChannelXform(
            [pt(-106, 18), pt(-142, 36), pt(-134, 60)],
            [11, 12, 6], xf, warpPad, 4
        ));
        channels.push(compileChannelXform(
            [pt(-22, -140), pt(-48, -192), pt(-90, -234), pt(-100, -278), pt(-124, -300, jA * 0.4)],
            [22, 14, 18, 11, 7], xf, warpPad, 5
        ));
        channels.push(compileChannelXform(
            [pt(-26, -154), pt(4, -202), pt(-34, -254), pt(-80, -268)],
            [11, 8, 12, 8], xf, warpPad, 4
        ));
        waterPools.push(makePoolXform({ lx: -120, lz: -286, rx: 32, rz: 15, ang: 0.28, bend: 0.26, level: waterLevelBase, depth: 2.3 }, xf, warpPad));
        islandBoosts.push(
            makePoolXform({ lx: -52, lz: 32, rx: 46, rz: 94, ang: 0.08, isIsland: true, boost: 0.90 }, xf, warpPad),
            makePoolXform({ lx: 60, lz: 4, rx: 48, rz: 86, ang: -0.26, isIsland: true, boost: 0.84 }, xf, warpPad)
        );
        corridors.push(compileChannelXform(
            [pt(24, 345, 0), pt(8, 190, jA * 0.3), pt(8, 20, jA * 0.3), pt(-22, -140, jA * 0.3), pt(-82, -268, jA * 0.3), pt(-132, -340, 0)],
            [132, 178, 232, 196, 138, 102], xf, corrPad, 4
        ));
        addPalm(66, 180, 38, 9);
        addPalm(-78, 196, 38, 8);
        addPalm(-158, 76, 36, 7);
        addPalm(-144, -52, 38, 7);
        addPalm(184, -18, 46, 12);
        addPalm(76, 62, 28, 5);
        addPalm(18, -148, 36, 7);
        addPalm(-68, -168, 36, 8);
        addPalm(-124, -246, 40, 9);
        addPalm(-44, 114, 24, 4);
        addBld(-152, 148, 56, 12);
        addBld(-148, -88, 52, 10);
        addBld(144, 118, 56, 12);
        addBld(182, -92, 56, 12);
        addBld(6, 255, 76, 8);
    }
    else if (type === 'interdune-lagoons')
    {
        const defs = [
            { lx: -112, lz: 138, rx: 94, rz: 36, ang: 0.42, bend: 0.28, d: 3.1 },
            { lx: 50,   lz: 74,  rx: 112, rz: 42, ang: 0.36, bend: -0.24, d: 3.4 },
            { lx: -82,  lz: -46, rx: 118, rz: 40, ang: 0.38, bend: 0.30, d: 3.2 },
            { lx: 116,  lz: -114, rx: 88, rz: 34, ang: 0.32, bend: -0.22, d: 2.8 },
            { lx: -18,  lz: -210, rx: 96, rz: 36, ang: 0.44, bend: 0.25, d: 2.9 }
        ];
        for (const df of defs)
        {
            const [jx, jz] = pt(df.lx, df.lz, 16);
            const ang = df.ang + rng.signed() * 0.14;
            waterPools.push(makePoolXform({ lx: jx, lz: jz, rx: df.rx, rz: df.rz, ang, bend: df.bend, level: waterLevelBase, depth: df.d }, xf, warpPad));
            corridors.push(compileChannelXform(
                [[jx - Math.cos(ang) * df.rx * 0.85, jz - Math.sin(ang) * df.rx * 0.85], [jx, jz], [jx + Math.cos(ang) * df.rx * 0.85, jz + Math.sin(ang) * df.rx * 0.85]],
                [df.rz * 1.55, df.rz * 1.90, df.rz * 1.55], xf, corrPad, 3
            ));
            addPalm(jx - Math.sin(ang) * df.rz * 1.45, jz + Math.cos(ang) * df.rz * 1.45, 42, 10);
            addBld(jx + Math.cos(ang) * df.rx * 1.05, jz + Math.sin(ang) * df.rx * 1.05, 52, 8);
        }
        channels.push(
            compileChannelXform([[-44, 118], [-4, 100], [28, 88]], [9, 8, 10], xf, warpPad, 4),
            compileChannelXform([[22, 40], [-22, 4], [-56, -26]], [8, 7, 9], xf, warpPad, 4)
        );
        islandBoosts.push(makePoolXform({ lx: 54, lz: 74, rx: 28, rz: 14, ang: 0.36, isIsland: true, boost: 1.0, carveOut: true }, xf, warpPad));
    }
    else if (type === 'wadi-ribbon')
    {
        const mainPts = [
            pt(-136, 295, 14), pt(-46, 214, 18), pt(84, 128, 20), pt(114, 22, 20),
            pt(16, -74, 20), pt(-100, -152, 18), pt(-60, -242, 16), pt(40, -295, 14)
        ];
        channels.push(compileChannelXform(mainPts, [16, 24, 34, 20, 22, 36, 22, 12], xf, warpPad, 5));
        islandBoosts.push(makePoolXform({ lx: 72, lz: 110, rx: 20, rz: 44, ang: 0.55, isIsland: true, boost: 0.95, carveOut: true }, xf, warpPad));
        corridors.push(compileChannelXform(mainPts, [96, 118, 142, 114, 112, 142, 110, 92], xf, corrPad, 4));
        for (let i = 1; i < mainPts.length - 1; i++)
        {
            const side = i % 2 === 0 ? 1 : -1;
            addPalm(mainPts[i][0] + side * 56, mainPts[i][1], 44, 10);
            addBld(mainPts[i][0] - side * 72, mainPts[i][1], 56, 10);
        }
        for (const rb of [
            { lx: 152, lz: 68, rx: 48, rz: 28, h: 9.5, ang: -0.4 },
            { lx: -152, lz: -146, rx: 52, rz: 30, h: 10.5, ang: 0.5 }
        ])
        {
            const [wx, wz] = toWorld(rb.lx, rb.lz);
            const wa = rb.ang - rot;
            rockBenches.push({ cx: wx, cz: wz, rx: rb.rx * sc, rz: rb.rz * sc, h: rb.h * Math.max(0.85, sc), ca: Math.cos(wa), sa: Math.sin(wa) });
        }
    }
    else if (type === 'crescent-spring')
    {
        const ang = 0.18 + rng.signed() * 0.25;
        waterPools.push(
            makePoolXform({ lx: -12, lz: 18, rx: 142, rz: 72, ang, bend: 0.58, level: waterLevelBase, depth: 3.8 }, xf, warpPad),
            makePoolXform({ lx: 148, lz: -108, rx: 64, rz: 40, ang: -0.48, bend: -0.25, level: waterLevelBase, depth: 2.7 }, xf, warpPad)
        );
        islandBoosts.push(
            makePoolXform({ lx: -18, lz: 32, rx: 42, rz: 21, ang: ang + 0.15, isIsland: true, boost: 1.25, carveOut: true }, xf, warpPad),
            makePoolXform({ lx: 56, lz: -2, rx: 24, rz: 30, ang: ang - 0.30, isIsland: true, boost: 1.05, carveOut: true }, xf, warpPad)
        );
        channels.push(compileChannelXform([[76, -26], [106, -60], [130, -88]], [13, 10, 12], xf, warpPad, 4));
        corridors.push(compileChannelXform([[-162, 22], [-18, 28], [84, -24], [172, -122]], [125, 208, 148, 132], xf, corrPad, 4));
        for (let k = 0; k < 8; k++)
        {
            const a = (k / 8) * Math.PI * 2;
            addPalm(-12 + Math.cos(a) * 165, 20 + Math.sin(a) * 112, 42, 9);
        }
        addPalm(-18, 32, 20, 5);
        addPalm(156, -112, 52, 9);
        addBld(-152, -74, 58, 14);
        addBld(148, 92, 58, 12);
    }
    else if (type === 'guelta-pools')
    {
        const pDefs = [
            { lx: -112, lz: -184, rx: 66, rz: 46, ang: 0.35, level: 18.0, depth: 3.1 },
            { lx: -8,   lz: -34,  rx: 88, rz: 56, ang: -0.22, level: 15.6, depth: 3.3 },
            { lx: 56,   lz: 160,  rx: 118, rz: 64, ang: 0.14, level: 13.4, depth: 3.4 }
        ];
        for (const df of pDefs)
        {
            waterPools.push(makePoolXform({ lx: df.lx, lz: df.lz, rx: df.rx, rz: df.rz, ang: df.ang, bend: 0.18, level: df.level, depth: df.depth }, xf, warpPad));
            for (const side of [-1, 1])
            {
                const [wx, wz] = toWorld(df.lx + side * df.rx * 1.02, df.lz - df.rz * 0.28);
                const wa = df.ang - rot + side * -0.35;
                rockBenches.push({ cx: wx, cz: wz, rx: 48 * sc, rz: 32 * sc, h: (side < 0 ? 7.5 : 6.0) * Math.max(0.85, sc), ca: Math.cos(wa), sa: Math.sin(wa) });
            }
            addPalm(df.lx + 24, df.lz + df.rz * 1.18, 44, 10);
            addPalm(df.lx - 42, df.lz + df.rz * 0.96, 40, 8);
            addBld(df.lx, df.lz, df.rx * 1.38, 14);
        }
        islandBoosts.push(makePoolXform({ lx: 50, lz: 164, rx: 30, rz: 19, ang: 0.28, isIsland: true, boost: 1.35, carveOut: true }, xf, warpPad));
        channels.push(
            compileChannelXform([[-88, -146], [-56, -104], [-30, -70]], [11, 9, 12], xf, warpPad, 4),
            compileChannelXform([[14, 14], [32, 66], [44, 114]], [13, 10, 14], xf, warpPad, 4)
        );
        corridors.push(compileChannelXform([[-132, -208], [-12, -36], [60, 174]], [142, 168, 192], xf, corrPad, 4));
    }

    // Tag carveOut explicitly for braided-channel islands (false) vs pool-carved islands (true)
    const carveIslands = type !== 'braided-channel';

    // Compute union AABB across corridors + water + warp pad for ultra-fast pixel culling
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    const expand = (b) =>
    {
        if (b.minX < minX) minX = b.minX;
        if (b.maxX > maxX) maxX = b.maxX;
        if (b.minZ < minZ) minZ = b.minZ;
        if (b.maxZ > maxZ) maxZ = b.maxZ;
    };
    channels.forEach(expand);
    waterPools.forEach(expand);
    islandBoosts.forEach(expand);
    corridors.forEach(expand);
    for (const b of rockBenches)
    {
        const pad = Math.hypot(b.rx, b.rz) * 1.30;
        expand({ minX: b.cx - pad, maxX: b.cx + pad, minZ: b.cz - pad, maxZ: b.cz + pad });
    }

    // Final pad MUST cover the full interdune dune-damp radius (corrBlendHi/watBlendHi scale with spanRatio) plus the
    // ±42 m warp zone, so every mask fades to exactly 1.0 strictly INSIDE the AABB — the cull then never cuts a live
    // transition short (zero axis-aligned rectangle seams in the heightfield).
    const blendPad = 265.0 * Math.max(0.65, spanRatio * 0.60) + 84.0;
    return {
        type, cx, cz, ca, sa, sc, carveIslands,
        minX: minX - blendPad, maxX: maxX + blendPad, minZ: minZ - blendPad, maxZ: maxZ + blendPad,
        channels, waterPools, islandBoosts, corridors
    };
}

/*------------------------------------------------------------------------------------------------------------------------------------------
  Monumental Smooth Asymmetric Dune Cross-Sections (ZERO fake procedural ripples!)
------------------------------------------------------------------------------------------------------------------------------------------*/
function evalAsymDune(u, v, uCenter, ampFrac, wStoss, ph, reliefM, spanM, steepness = 0.58)
{
    const vm = v * 0.5 * spanM; // metres along the crest
    const bendSeed = ph * 13.7;
    // Fractal crest wander (large sweep + medium scallops) — each ridge gets its own
    // sinuosity instead of sharing one sine formula. RMS bend is ~55 m, extremes ~240 m.
    const sBend = (crestFbm1D(vm, bendSeed) - 0.5) * 0.34
        + (vnoise2(vm * 0.0011 + 31.7, bendSeed * 0.31, 733) - 0.5) * 0.10;
    const uBrink = uCenter + sBend;
    // Segment-wise crest height: pinches and swells at 70-600 m scales along the ridge.
    const peakMod = Clamp(0.52 + 0.72 * crestFbm1D(vm + 917.0, bendSeed + 7.3), 0.36, 1.14);
    const hCrest = ampFrac * peakMod * reliefM;
    if (hCrest <= 0.1) return 0.0;
    // Slipface angle varies along the crest (31-34deg, never past grain-flow repose),
    // as does the stoss profile shape and length.
    const steep = Math.min(0.67, steepness * Clamp(0.86 + 0.30 * (crestFbm1D(vm + 401.0, bendSeed + 3.1) - 0.5) * 2.0, 0.82, 1.16));
    const shapeC = 1.22 + 0.68 * crestFbm1D(vm + 611.0, bendSeed + 11.7);
    const dM = (u - uBrink) * 0.5 * spanM;
    if (dM >= 0.0)
    {
        // Grain-flow tongues: lobate chutes (~25 m and ~125 m wide) groove the slipface
        // and fade down-slope, so the lee face is fluted, never a perfect plane.
        const groove = (vnoise2(vm * 0.038 + bendSeed * 0.61, bendSeed * 1.37, 751) - 0.5)
            + (vnoise2(vm * 0.0080 + bendSeed * 0.23, bendSeed * 0.97, 761) - 0.5) * 0.8;
        const dd = dM + groove * 0.085 * hCrest * Math.exp(-dM / Math.max(14.0, 0.42 * hCrest));
        const rawLee = hCrest - dd * steep;
        if (rawLee <= -10.0) return 0.0;
        const k = 12.0;
        const h = Clamp(0.5 + 0.5 * rawLee / k, 0, 1);
        return Math.max(0, rawLee * h + k * h * (1 - h));
    }
    const stossM = Math.max(1.0, wStoss * 0.5 * spanM * (0.84 + 0.34 * crestFbm1D(vm + 271.0, bendSeed + 5.9)));
    const t = Clamp(-dM / stossM, 0, 1);
    return hCrest * (1 - t) * (1 - t) * (1 + shapeC * t);
}

function evalStarArm(u, v, ox, oz, armAng, armLen, ampFrac, reliefM, spanM)
{
    const dx = u - ox, dz = v - oz;
    const ax = Math.cos(armAng), az = Math.sin(armAng);
    const px = -az, pz = ax;
    const along = dx * ax + dz * az;
    if (along < -0.10 || along > armLen) return 0.0;
    const alongM = along * 0.5 * spanM;
    const armSeed = armAng * 91.7 + ox * 37.0 - oz * 53.0;
    const env = Smoothstep(-0.10, 0.08, along) * (1 - Smoothstep(armLen * 0.34, armLen, along))
        * Clamp(0.62 + 0.62 * crestFbm1D(alongM, armSeed), 0.45, 1.22);
    const curveOff = 0.045 * Math.sin(along * 5.6) + (crestFbm1D(alongM + 233.0, armSeed + 4.7) - 0.5) * 0.09;
    const acrossM = ((dx * px + dz * pz) - curveOff) * 0.5 * spanM;
    const hCrest = ampFrac * env * reliefM;
    if (hCrest <= 0.1) return 0.0;
    const armSteep = Math.min(0.67, 0.60 * (0.90 + 0.20 * crestFbm1D(alongM + 557.0, armSeed + 9.1)));
    if (acrossM >= 0.0) return Math.max(0, hCrest - acrossM * armSteep);
    const wM = Math.max(1.0, (0.36 * env + 0.10) * 0.5 * spanM);
    const t = Clamp(-acrossM / wM, 0, 1);
    return hCrest * (1 - t) * (1 - t) * (1 + 1.24 * t);
}

/** Sculpted sweeping curved barchan mega-dome (smooth Gaussian ridge envelope, zero clipping seams). */
function evalHeroDuneMound(wx, wz, cx, cz, rx, rz, angRad, heightM, slipDirX, slipDirZ)
{
    const dx = wx - cx, dz = wz - cz;
    const ca = Math.cos(angRad), sa = Math.sin(angRad);
    const lx = dx * ca + dz * sa;
    const along = lx / rx;
    if (Math.abs(along) >= 2.2) return 0.0;
    const ridgeEnv = Math.exp(-along * along * 1.55);
    // Fractal crest swell/pinch along the mound axis (lx is already in metres).
    const hPeak = heightM * ridgeEnv
        * Clamp(0.68 + 0.58 * crestFbm1D(lx + cx * 0.31, angRad * 97.0 + cz * 0.017), 0.52, 1.22);
    if (hPeak <= 0.15) return 0.0;
    const crestShift = 0.36 * (along * along) * rz
        + (crestFbm1D(lx + 811.0, angRad * 57.0 - cx * 0.011) - 0.5) * 0.22 * rz;
    const dSlipRaw = dx * slipDirX + dz * slipDirZ - crestShift * 0.55;
    const dSlip = dSlipRaw >= 0
        ? dSlipRaw + (vnoise2(lx * 0.036 + angRad * 31.0, cz * 0.013, 769) - 0.5)
            * 0.07 * hPeak * Math.exp(-dSlipRaw / Math.max(14.0, 0.42 * hPeak))
        : dSlipRaw;
    if (dSlipRaw >= 0)
    {
        const heroSteep = Math.min(0.67, 0.56 * (0.90 + 0.22 * crestFbm1D(lx + 389.0, angRad * 71.0 + 3.3)));
        const raw = hPeak - dSlip * heroSteep;
        if (raw <= -12.0) return 0.0;
        const k = 16.0;
        const h = Clamp(0.5 + 0.5 * raw / k, 0, 1);
        return Math.max(0, raw * h + k * h * (1 - h));
    }
    const t = Clamp(-dSlip / (rz * 2.05), 0, 1);
    return hPeak * (1 - t) * (1 - t) * (1 + 1.50 * t);
}

/*------------------------------------------------------------------------------------------------------------------------------------------
  Main Generator
------------------------------------------------------------------------------------------------------------------------------------------*/
export function generateSandDunesOasisTerrain({
    res,
    worldSpan = 2200,
    seed = 13042,
    oasisType = 'braided-channel',
    oasisCount = 1,
    duneStyle = 'transverse-erg',
    relief = 225,
    oasisScale = 1.0,
    windAzimuth = 164,
    bed,
    coarse,
    fine,
    water,
    guideBytes
})
{
    const R = res;
    const half = worldSpan * 0.5;
    const step = worldSpan / (R - 1);
    const spanRatio = worldSpan / 1000.0;
    const rng = createRng(seed ^ 0x5d13a);
    const oScale = Clamp(oasisScale ?? 1.0, 0.58, 1.42);
    const requestedCount = oasisType === 'none' ? 0 : Clamp(Math.round(oasisCount ?? 1), 0, 6);
    const seedPh = rng.float() * Math.PI * 2;

    const wRad = windAzimuth * DEG2RAD;
    const wDirX = Math.cos(wRad);
    const wDirZ = Math.sin(wRad);
    const cDirX = -wDirZ;
    const cDirZ = wDirX;

    const waterLevelBase = 14.0;
    const rMaxWater = half * 0.74; // Strictly inside falloff.inner = 0.78 so every oasis water table stays 100% flat!
    const palmAnchors = [];
    const boulderZones = [];
    const rockBenches = [];
    const sites = [];

    // Place 0, 1, or up to 6 organically spaced oases nestled in distinct interdune valleys across the vast desert
    if (requestedCount > 0)
    {
        // Choose morphology sequence (identical or assorted across the 5 authentic desert oasis types)
        const pickKind = (idx) =>
        {
            if (oasisType !== 'mixed') return oasisType;
            if (idx === 0) return 'braided-channel';
            const pool = SINGLE_OASIS_KINDS.filter(k => k !== 'braided-channel');
            return pool[(idx - 1 + Math.abs(seed % pool.length)) % pool.length];
        };

        // Scale per-site oasis proportionally to worldSpan so single oasis is grand and 4–6 oases fit with towering dunes between them
        const baseFit = requestedCount === 1
            ? Math.min(1.32, spanRatio * 0.60)
            : requestedCount === 2
                ? Math.min(1.06, spanRatio * 0.48)
                : requestedCount === 3
                    ? Math.min(0.92, spanRatio * 0.42)
                    : Math.min(0.76, spanRatio * 0.35);

        const placements = [];
        // Site #1: iconic hero oasis near center (slightly shifted forward/left when paired with multiple oases so all read cleanly!)
        const isHeroDefault = (requestedCount === 1 && oasisType === 'braided-channel' && seed === 13042);
        const s0Sc = Math.min(baseFit * oScale, (rMaxWater * 0.86) / 315.0);
        const s0X = isHeroDefault ? 0 : (requestedCount === 1 ? rng.signed() * 45 : -half * 0.08 + rng.signed() * 65);
        const s0Z = isHeroDefault ? 0 : (requestedCount === 1 ? rng.signed() * 45 : half * 0.14 + rng.signed() * 55);
        const s0Rot = isHeroDefault ? 0 : rng.signed() * 0.32;
        placements.push({ cx: s0X, cz: s0Z, rot: s0Rot, sc: s0Sc, kind: pickKind(0), isHeroDefault });

        // Sites #2..#N: stratified angular ring placement with Poisson-disc separation so dunes rise between every oasis
        const extraN = requestedCount - 1;
        const baseAng = rng.float() * Math.PI * 2;
        const minSepBase = requestedCount <= 2 ? 540 * (spanRatio / 2.2)
            : requestedCount <= 3 ? 490 * (spanRatio / 2.2)
                : 410 * (spanRatio / 2.2);

        for (let k = 0; k < extraN; k++)
        {
            const sc = Math.min(baseFit * oScale * rng.range(0.78, 1.02), (rMaxWater * 0.62) / 315.0);
            const siteRad = 290 * sc;
            const maxCenterR = Math.max(80, rMaxWater - siteRad * 0.78);
            const minCenterR = Math.min(maxCenterR * 0.85, Math.max(minSepBase * 0.72, 260 * (spanRatio / 2.2)));
            let chosen = null;
            for (let attempt = 0; attempt < 80; attempt++)
            {
                const ang = baseAng + ((k + 0.5) / extraN) * Math.PI * 2 + rng.signed() * (0.48 + attempt * 0.015);
                const rad = Mix(minCenterR, maxCenterR, Math.sqrt(rng.float()));
                const px = Math.cos(ang) * rad;
                const pz = Math.sin(ang) * rad;
                const sep = minSepBase * (attempt > 40 ? 0.82 : 1.0);
                let ok = true;
                for (let j = 0; j < placements.length; j++)
                {
                    const d = Math.hypot(px - placements[j].cx, pz - placements[j].cz);
                    const need = Math.max(sep, (placements[j].sc + sc) * 285);
                    if (d < need) { ok = false; break; }
                }
                if (ok)
                {
                    chosen = { cx: px, cz: pz, rot: rng.signed() * Math.PI * 0.85, sc, kind: pickKind(k + 1), isHeroDefault: false };
                    break;
                }
            }
            if (!chosen)
            {
                const ang = baseAng + ((k + 0.5) / extraN) * Math.PI * 2;
                const rad = maxCenterR * 0.88;
                chosen = { cx: Math.cos(ang) * rad, cz: Math.sin(ang) * rad, rot: rng.signed() * 1.6, sc: sc * 0.88, kind: pickKind(k + 1), isHeroDefault: false };
            }
            placements.push(chosen);
        }

        for (const pl of placements)
        {
            sites.push(buildOasisSite({
                type: pl.kind,
                cx: pl.cx,
                cz: pl.cz,
                rot: pl.rot,
                sc: pl.sc,
                rng,
                isHeroDefault: pl.isHeroDefault,
                palmAnchors,
                boulderZones,
                rockBenches,
                spanRatio
            }));
        }
    }

    const hasOasis = sites.length > 0;
    const nSites = sites.length;
    const nBenches = rockBenches.length;

    // Monumental dune parameters (scaled cleanly to worldSpan so 2200 m feels truly vast!)
    const warpFreqM = 0.0024;
    const warpFreqD = 0.0115;
    const warpFreqF = 0.042;
    const corrBlendHi = 265.0 * Math.max(0.65, spanRatio * 0.60); // widened: gentler valley-mask gradient (no warp-fold scarps)
    const watBlendHi = 165.0 * Math.max(0.65, spanRatio * 0.60);
    const sMaxK = 22.0 * Math.max(0.6, spanRatio * 0.50);

    // Post-conditioning working set (aeolian bake below): total surface, per-cell water
    // level / channel mask / distance-to-water for the shoreline-aware relaxation passes.
    const groundH = new Float32Array(R * R);
    const levelArr = new Float32Array(R * R).fill(waterLevelBase);
    const dWaterArr = new Float32Array(R * R).fill(9999.0);
    const chanArr = new Uint8Array(R * R);

    // Evaluate heightfield across R × R (zero fake sand ripples!)
    for (let z = 0; z < R; z++)
    {
        const wz = -half + z * step;
        const pz = wz / half;
        const row = z * R;
        for (let x = 0; x < R; x++)
        {
            const wx = -half + x * step;
            const px = wx / half;
            const i = row + x;

            // Smooth macro domain warp for sweeping curved mega-dunes
            const nMacro = fbm2Fast(wx * warpFreqM + 3.1, wz * warpFreqM - 2.7, seed + 19);
            const nMacroB = fbm2Fast(wx * warpFreqM - 11.8, wz * warpFreqM + 8.3, seed + 41);
            const nMid = fbm2Fast(wx * warpFreqD - 7.4, wz * warpFreqD + 5.2, seed + 73);
            const nFine = vnoise2(wx * warpFreqF + 11.2, wz * warpFreqF - 8.6, seed + 197);
            // Wind-streaked sand sheet: lanes elongated downwind (180 m x 26 m) over a
            // broad 140 m undulation — interdune floors are sculpted, never stamped flat.
            const alongW = wx * wDirX + wz * wDirZ;
            const acrossW = wx * cDirX + wz * cDirZ;
            const sheetMacro = fbm2Fast(wx * 0.0045 + 5.3, wz * 0.0045 - 2.9, seed + 331);
            const sheetStreak = vnoise2(alongW * 0.0055 + 9.2, acrossW * 0.038 - 4.1, seed + 347);
            const sheetFineN = vnoise2(wx * 0.030 - 7.7, wz * 0.029 + 6.3, seed + 359);

            // 1. Evaluate 0..6 AABB-culled oasis sites
            let dWater = 9999.0;
            let localDepth = 3.1;
            let dCorridor = 9999.0;
            let islandLift = 0.0;
            let isInterduneSite = false;
            let qx = wx, qz = wz;
            // Distance-weighted accumulators → water level/depth vary 100% continuously (zero per-pool pops at AABB edges)
            let levelAcc = 0.0, levelWt = 0.0, depthAcc = 0.0, depthWt = 0.0;

            if (hasOasis)
            {
                let inAnySite = false;
                for (let s = 0; s < nSites; s++)
                {
                    const st = sites[s];
                    if (wx >= st.minX && wx <= st.maxX && wz >= st.minZ && wz <= st.maxZ) { inAnySite = true; break; }
                }
                if (inAnySite)
                {
                    const nMidB = fbm2Fast(wx * warpFreqD + 14.2, wz * warpFreqD - 9.6, seed + 109);
                    const warpX = (nMacro - 0.5) * 42.0 + (nMid - 0.5) * 18.0 + (nFine - 0.5) * 4.5
                        + (vnoise2(wx * 0.030 + 3.3, wz * 0.030 - 8.8, seed + 613) - 0.5) * 3.0;
                    const warpZ = (nMacroB - 0.5) * 42.0 + (nMidB - 0.5) * 18.0 + (nFine - 0.5) * 4.5
                        + (vnoise2(wx * 0.029 - 6.1, wz * 0.029 + 4.4, seed + 619) - 0.5) * 3.0;
                    qx = wx + warpX;
                    qz = wz + warpZ;
                    const cwx = wx + warpX * 0.50;
                    const cwz = wz + warpZ * 0.50;

                    for (let s = 0; s < nSites; s++)
                    {
                        const st = sites[s];
                        if (wx < st.minX || wx > st.maxX || wz < st.minZ || wz > st.maxZ) continue;

                        let sCorr = 9999.0;
                        const corrArr = st.corridors;
                        for (let c = 0; c < corrArr.length; c++)
                        {
                            const ch = corrArr[c];
                            if (cwx < ch.minX || cwx > ch.maxX || cwz < ch.minZ || cwz > ch.maxZ) continue;
                            const dc = evalChannelSdf(ch, cwx, cwz);
                            if (dc < sCorr) sCorr = dc;
                        }
                        if (sCorr < dCorridor)
                        {
                            dCorridor = sCorr;
                            isInterduneSite = (st.type === 'interdune-lagoons');
                        }

                        let sWat = 9999.0;
                        const chArr = st.channels;
                        for (let c = 0; c < chArr.length; c++)
                        {
                            const ch = chArr[c];
                            if (qx < ch.minX || qx > ch.maxX || qz < ch.minZ || qz > ch.maxZ) continue;
                            const dc = evalChannelSdf(ch, qx, qz);
                            sWat = smin(sWat, dc, 11.0);
                        }
                        const plArr = st.waterPools;
                        for (let p = 0; p < plArr.length; p++)
                        {
                            const pl = plArr[p];
                            if (qx < pl.minX || qx > pl.maxX || qz < pl.minZ || qz > pl.maxZ) continue;
                            const dp = evalPoolSdf(pl, qx, qz);
                            if (dp < sWat + 18.0)
                            {
                                sWat = smin(sWat, dp, 12.0);
                                // Exponential weights → perfectly continuous level selection (no per-pool pop at AABB edges)
                                const w = Math.exp(-Math.max(0.0, dp) * 0.10);
                                levelAcc += (pl.level ?? waterLevelBase) * w;
                                levelWt += w;
                                depthAcc += (pl.depth ?? 3.1) * w;
                                depthWt += w;
                            }
                        }
                        if (st.type === 'guelta-pools')
                        {
                            // Terraced water level blended continuously along this site's rotated local Z axis
                            const locZ = (-(wx - st.cx) * st.sa + (wz - st.cz) * st.ca) / Math.max(0.2, st.sc);
                            const terrace = Mix(18.0, 13.4, Smoothstep(-200, 160, locZ));
                            const gw = Math.exp(-Math.max(0.0, sWat) * 0.05) * 2.0;  // ~1 at the waterline, gone by ~60 m
                            levelAcc += terrace * gw;
                            levelWt += gw;
                        }
                        const islArr = st.islandBoosts;
                        for (let k = 0; k < islArr.length; k++)
                        {
                            const isl = islArr[k];
                            if (qx < isl.minX || qx > isl.maxX || qz < isl.minZ || qz > isl.maxZ) continue;
                            const di = evalPoolSdf(isl, qx, qz);
                            if (st.carveIslands) sWat = smax(sWat, -di, 6.0);
                            const inside = 1.0 - Smoothstep(-14.0, 8.0, di);
                            if (inside * isl.boost > islandLift) islandLift = inside * isl.boost;
                        }
                        if (sWat < dWater)
                        {
                            dWater = sWat;
                        }
                    }

                    const rRad = Math.sqrt(wx * wx + wz * wz);
                    if (rRad > rMaxWater - 36.0)
                    {
                        dWater += Smoothstep(rMaxWater - 36.0, rMaxWater + 12.0, rRad) * 65.0;
                    }
                }
            }
            const localLevel = levelWt > 1e-4 ? levelAcc / levelWt : waterLevelBase;
            if (depthWt > 1e-4) localDepth = depthAcc / depthWt;

            // 2. Monumental sweeping smooth sand dunes across the vast erg (ZERO fake ripples!)
            const wpx = px + (nMacro - 0.5) * 0.24;
            const wpz = pz + (nMacroB - 0.5) * 0.24;
            const u = wpx * wDirX + wpz * wDirZ;
            const v = wpx * cDirX + wpz * cDirZ;
            const relM = relief;
            let duneH = 0.0;

            if (duneStyle === 'star-dunes')
            {
                const a1 = evalStarArm(u, v, -0.46, -0.22, 0.25 + seedPh * 0.2, 0.88, 0.88, relM, worldSpan);
                const a2 = evalStarArm(u, v, -0.46, -0.22, 1.85 + seedPh * 0.2, 0.82, 0.80, relM, worldSpan);
                const a3 = evalStarArm(u, v, -0.46, -0.22, -1.32 + seedPh * 0.2, 0.80, 0.76, relM, worldSpan);
                const b1 = evalStarArm(u, v, 0.44, 0.16, 0.55 - seedPh * 0.2, 0.86, 0.84, relM, worldSpan);
                const b2 = evalStarArm(u, v, 0.44, 0.16, 2.25 - seedPh * 0.2, 0.80, 0.76, relM, worldSpan);
                const b3 = evalStarArm(u, v, 0.44, 0.16, -1.05 - seedPh * 0.2, 0.78, 0.72, relM, worldSpan);
                const c1 = evalAsymDune(u, v, -0.78, 0.62, 0.52, seedPh + 1.1, relM, worldSpan, 0.62);
                const c2 = evalAsymDune(u, v, 0.78, 0.60, 0.52, seedPh + 3.4, relM, worldSpan, 0.62);
                const cs1 = evalAsymDune(u, v, -0.30, 0.18, 0.30, seedPh + 13.1, relM, worldSpan, 0.62);
                const cs2 = evalAsymDune(u, v, 0.34, 0.15, 0.28, seedPh + 19.3, relM, worldSpan, 0.62);
                duneH = smax(smax(Math.max(a1, a2, a3), Math.max(b1, b2, b3), sMaxK * 0.7), smax(smax(c1, c2, sMaxK), smax(cs1, cs2, sMaxK * 0.7), sMaxK * 0.7), sMaxK);
            }
            else if (duneStyle === 'linear-seif')
            {
                const s1 = evalAsymDune(u, v, -0.72, 0.74, 0.40, seedPh + 0.4, relM, worldSpan, 0.64);
                const s2 = evalAsymDune(u, v, -0.24, 0.82, 0.42, seedPh + 2.1, relM, worldSpan, 0.64);
                const s3 = evalAsymDune(u, v, 0.26, 0.78, 0.40, seedPh + 3.9, relM, worldSpan, 0.64);
                const s4 = evalAsymDune(u, v, 0.74, 0.70, 0.38, seedPh + 5.2, relM, worldSpan, 0.64);
                const ss1 = evalAsymDune(u, v, -0.48, 0.17, 0.20, seedPh + 15.7, relM, worldSpan, 0.62);
                const ss2 = evalAsymDune(u, v, 0.50, 0.15, 0.20, seedPh + 21.9, relM, worldSpan, 0.62);
                duneH = smax(smax(smax(s1, s2, sMaxK * 0.65), smax(s3, s4, sMaxK * 0.65), sMaxK * 0.65), smax(ss1, ss2, sMaxK * 0.6), sMaxK * 0.6);
            }
            else if (duneStyle === 'rolling-sheets')
            {
                const r1 = evalAsymDune(u, v, -0.62, 0.64, 0.74, seedPh + 0.7, relM, worldSpan, 0.32);
                const r2 = evalAsymDune(u, v, 0.02, 0.72, 0.78, seedPh + 2.5, relM, worldSpan, 0.32);
                const r3 = evalAsymDune(u, v, 0.62, 0.62, 0.74, seedPh + 4.3, relM, worldSpan, 0.32);
                const rs1 = evalAsymDune(u, v, -0.30, 0.14, 0.42, seedPh + 12.9, relM, worldSpan, 0.44);
                const rs2 = evalAsymDune(u, v, 0.32, 0.12, 0.40, seedPh + 18.1, relM, worldSpan, 0.44);
                duneH = smax(smax(smax(r1, r2, sMaxK * 1.2), r3, sMaxK * 1.2), smax(rs1, rs2, sMaxK), sMaxK) + (nMacro - 0.5) * 26.0;
            }
            else
            {
                // Default: towering sweeping monumental barchanoid mega-dunes!
                const d1 = evalAsymDune(u, v, -0.66, 0.72, 0.62, seedPh + 0.6, relM, worldSpan, 0.58);
                const d2 = evalAsymDune(u, v, -0.08, 0.80, 0.66, seedPh + 2.3, relM, worldSpan, 0.58);
                const d3 = evalAsymDune(u, v, 0.48, 0.76, 0.62, seedPh + 4.1, relM, worldSpan, 0.58);
                const d4 = evalAsymDune(u, v, 0.94, 0.62, 0.54, seedPh + 5.6, relM, worldSpan, 0.56);
                const bg = evalAsymDune(wpz, wpx, -0.74, 0.68, 0.64, seedPh + 1.4, relM, worldSpan, 0.42);
                // Compound secondary barchans riding the stoss flanks & troughs of the mega-dunes
                const sd1 = evalAsymDune(u, v, -0.38, 0.20, 0.34, seedPh + 11.3, relM, worldSpan, 0.60);
                const sd2 = evalAsymDune(u, v, 0.24, 0.16, 0.30, seedPh + 17.7, relM, worldSpan, 0.60);
                const sd3 = evalAsymDune(u, v, 0.72, 0.13, 0.26, seedPh + 23.9, relM, worldSpan, 0.60);
                duneH = smax(smax(smax(d1, d2, sMaxK), smax(d3, d4, sMaxK), sMaxK), smax(bg, smax(smax(sd1, sd2, sMaxK * 0.8), sd3, sMaxK * 0.8), sMaxK * 0.8), sMaxK * 1.15);
            }

            // Sculpt grand flanking barchan mega-domes framing the default single oasis (smooth-max blended, zero creases!)
            if (requestedCount === 1 && duneStyle === 'transverse-erg')
            {
                const kS = spanRatio * 0.52;
                const heroR = evalHeroDuneMound(wx, wz, 520 * kS, -95 * kS, 340 * kS, 265 * kS, 0.28, relM * 0.90, -0.90, 0.42);
                const heroL = evalHeroDuneMound(wx, wz, -560 * kS, 45 * kS, 370 * kS, 285 * kS, -0.26, relM * 0.78, -0.88, 0.34);
                const heroBgL = evalHeroDuneMound(wx, wz, -480 * kS, -610 * kS, 430 * kS, 280 * kS, 0.16, relM * 0.74, -0.78, 0.48);
                const heroBgR = evalHeroDuneMound(wx, wz, 340 * kS, -650 * kS, 450 * kS, 290 * kS, -0.20, relM * 0.82, -0.82, 0.50);
                const fgR = evalHeroDuneMound(wx, wz, 610 * kS, 460 * kS, 360 * kS, 300 * kS, 0.38, relM * 0.62, -0.86, 0.36);
                const fgL = evalHeroDuneMound(wx, wz, -590 * kS, 475 * kS, 350 * kS, 290 * kS, -0.34, relM * 0.58, -0.86, 0.34);
                const hk = sMaxK * 1.15;
                const heroMax = smax(smax(smax(heroR, heroL, hk), smax(heroBgL, heroBgR, hk), hk), smax(fgR, fgL, hk), hk);
                duneH = smax(duneH * 0.72, heroMax, hk);
            }

            // Smoothly carve dunes back outside every oasis interdune valley so mega-dunes tower grandly around & between oases
            let duneMask = 1.0;
            if (hasOasis && (dCorridor < 900.0 || dWater < 900.0))
            {
                const corrMask = Smoothstep(-24.0, corrBlendHi, dCorridor);
                const watMask = Smoothstep(14.0, watBlendHi, dWater);
                duneMask = isInterduneSite
                    ? (Smoothstep(8.0, watBlendHi * 0.72, dWater) * Mix(0.45, 1.0, Smoothstep(-10.0, corrBlendHi * 0.65, dCorridor)))
                    : (corrMask * watMask);
            }
            const duneSand = Math.max(0.0, duneH * duneMask);

            // Optional weathered low sandstone bench outcrops (guelta-pools / wadi-ribbon)
            let rockBenchH = 0.0;
            if (nBenches > 0 && dWater < 280.0)
            {
                for (let r = 0; r < nBenches; r++)
                {
                    const rb = rockBenches[r];
                    const dx = qx - rb.cx, dz = qz - rb.cz;
                    const lx = dx * rb.ca + dz * rb.sa;
                    const lz = -dx * rb.sa + dz * rb.ca;
                    const d = Math.sqrt((lx / rb.rx) * (lx / rb.rx) + (lz / rb.rz) * (lz / rb.rz));
                    if (d < 1.25)
                    {
                        const m = (1.0 - Smoothstep(0.35, 1.15, d)) * Smoothstep(3.0, 20.0, dWater);
                        const rh = rb.h * m * (0.72 + 0.35 * nMid) * (0.72 + 0.55 * sheetFineN);
                        if (rh > rockBenchH) rockBenchH = rh;
                    }
                }
            }

            // 3. Sculpted interdune sand sheet + irregular oasis banks + undulating pool beds + flat hydrostatic water.
            // Sheet undulation fades out at the shoreline (shoreCalm) so beaches stay beach-like, not dry hollows.
            const shoreCalm = Smoothstep(4.0, 60.0, dWater);
            // Sheet undulation belongs to the flats: on dune flanks only a whisper of the
            // broad swell remains (full-amplitude lanes would stripe the stoss faces).
            const flatMask = 1.0 - Smoothstep(1.5, 14.0, duneSand);
            const floorBase = localLevel + 1.90
                + shoreCalm * ((sheetMacro - 0.5) * 4.4 * (0.35 + 0.65 * flatMask)
                    + (sheetStreak - 0.5) * 1.3 * flatMask + (sheetFineN - 0.5) * 1.1 * (0.30 + 0.70 * flatMask))
                + (nMacro - 0.5) * 0.72 + (nMid - 0.5) * 0.34 + islandLift * (0.72 + 0.55 * sheetFineN);
            let groundY = floorBase;
            let wDepth = 0.0;
            let inChannel = 0.0;
            let onBankOrIsland = 0.0;

            if (hasOasis && dWater < 40.0)
            {
                // Bank slope width varies around every pool (scalloped beach, no stamped ring at one elevation)
                const bankVar = (sheetFineN - 0.5) * 2.0;
                const bankT = Smoothstep(-5.5 - bankVar * 4.5, 4.8 + bankVar * 5.0, dWater);
                const bedTarget = localLevel - localDepth * (0.86 + 0.20 * (1.0 - Smoothstep(-22.0, -2.0, dWater)))
                    + ((sheetMacro - 0.5) * 0.38 + (sheetFineN - 0.5) * 0.55) * localDepth * (1.0 - bankT);
                groundY = Mix(bedTarget, floorBase, bankT);
                inChannel = 1.0 - Smoothstep(-1.5, 2.5, dWater);
                onBankOrIsland = (1.0 - Smoothstep(-1.0, 18.0, dWater)) * (1.0 - inChannel)
                    + (dCorridor < 28.0 && dWater > 2.0 ? 0.55 : 0.0);
                if (dWater < 4.5 && (wx * wx + wz * wz) < rMaxWater * rMaxWater)
                {
                    wDepth = Math.max(0.0, localLevel - groundY);
                }
            }

            // Pure smooth sand elevation — zero fake sine-wave ripples!
            const totalGround = Math.max(1.0, groundY + duneSand + rockBenchH);
            let bedFrac = rockBenchH > 1.5
                ? totalGround - Math.max(0.12, 0.45 * (1.0 - Smoothstep(2.0, 7.0, rockBenchH)))
                : Math.max(0.5, totalGround - Math.max(2.8, duneSand + 3.0));
            // Deflation lag / desert pavement: patchy coarse veneer on the open flats
            // (never on dune flanks, benches or anywhere near standing water).
            let coarseLag = 0.0;
            if (rockBenchH <= 1.5 && duneSand < 6.0 && dWater > 55.0 && islandLift < 0.05)
            {
                const lagPatch = fbm2Fast(wx * 0.0062 - 13.1, wz * 0.0062 + 7.9, seed + 701);
                const lagMask = Smoothstep(0.56, 0.76, lagPatch) * (1.0 - Smoothstep(0.5, 6.0, duneSand));
                coarseLag = lagMask * (0.15 + 0.55 * sheetFineN);
            }
            bedFrac = Math.min(bedFrac, Math.max(0.5, totalGround - coarseLag));
            bed[i] = bedFrac;
            fine[i] = Math.max(0.0, totalGround - bedFrac - coarseLag);
            coarse[i] = coarseLag;
            water[i] = wDepth;
            groundH[i] = totalGround;
            levelArr[i] = localLevel;
            dWaterArr[i] = dWater;
            chanArr[i] = (wDepth > 0.001 || (hasOasis && dWater < 2.0)) ? 1 : 0;

            // Erosion guide RGBA (B kept <= 199 so it stays completely below the red lock-overlay threshold 219!)
            const gi = i * 4;
            if (inChannel > 0.04)
            {
                guideBytes[gi + 0] = Math.round(Clamp(inChannel, 0, 1) * 175);
                const deepCenter = (wx * wx + wz * wz) < (rMaxWater - 14.0) * (rMaxWater - 14.0)
                    ? (1.0 - Smoothstep(-8.0, -1.0, dWater))
                    : 0.0;
                guideBytes[gi + 1] = deepCenter > 0.05 ? Math.round(Clamp(deepCenter, 0, 1) * 185) : 0;
            }
            const prot = Clamp(Math.max(inChannel * 0.55, onBankOrIsland * 0.78), 0, 0.78);
            guideBytes[gi + 2] = Math.round(prot * 255);
            guideBytes[gi + 3] = Math.round(Clamp(duneMask, 0, 1) * 255);
        }
    }

    /*------------------------------------------------------------------------------------------------------------------------------
      Baked aeolian conditioning (deterministic CPU pre-erosion, shoreline & bedrock aware):
      1) anisotropic diffusion — stronger along the wind than across it, so scour tails
         streak downwind of islands/benches and across-wind noise is kept (never smeared
         into one glassy slope);
      2) saturation-length (~14 m) wind-curvature deflation/deposition — convex windward
         crests lose sand, concave lee hollows gain it (the same Exner balance the GPU
         saltation pass runs live, pre-baked so the load-time erg is already eroded);
      3) dry-sand repose relaxation on the fine layer only (bedrock/coarse never move).
      Channel cells are never raised/lowered across the waterline: water depth is
      recomputed from the conditioned bed, so pools stay hydrostatic with sandbars.
    ------------------------------------------------------------------------------------------------------------------------------*/
    {
        const satCells = Math.max(2, Math.min(14, Math.round(14.0 / Math.max(step, 0.1))));
        const sxW = Math.round(wDirX * satCells), szW = Math.round(wDirZ * satCells);
        const axX = Math.round(wDirX), axZ = Math.round(wDirZ);       // 1-cell along-wind offset
        const apX = Math.round(cDirX), apZ = Math.round(cDirZ);       // 1-cell across-wind offset
        const margin = satCells + 2;
        let src = groundH, dst = new Float32Array(groundH);
        for (let iter = 0; iter < 2; iter++)
        {
            dst.set(src); // borders & channel cells pass through unchanged
            for (let z = margin; z < R - margin; z++)
            {
                const row = z * R;
                for (let x = margin; x < R - margin; x++)
                {
                    const i = row + x;
                    if (chanArr[i]) { dst[i] = src[i]; continue; }
                    const h = src[i];
                    const hWA = src[i + axZ * R + axX], hWB = src[i - axZ * R - axX];
                    const hPA = src[i + apZ * R + apX], hPB = src[i - apZ * R - apX];
                    const gx1 = (src[i + 1] - src[i - 1]) / (2.0 * step);
                    const gz1 = (src[i + R] - src[i - R]) / (2.0 * step);
                    const slopeTan = Math.sqrt(gx1 * gx1 + gz1 * gz1);
                    // Keep slipfaces crisp: diffusion/deposition mostly switches off on steep sand.
                    let gate = 0.15 + 0.85 * (1.0 - Smoothstep(0.40, 0.72, slopeTan));
                    const dW = dWaterArr[i];
                    if (dW < 25.0) gate *= 0.35; // gentle near shorelines
                    const diffAlong = hWA + hWB - 2.0 * h;
                    const diffAcross = hPA + hPB - 2.0 * h;
                    const curvW = src[i + szW * R + sxW] + src[i - szW * R - sxW] - 2.0 * h;
                    const curvDelta = Clamp(curvW * 0.20, -0.6, 0.6) * gate;
                    dst[i] = h + gate * (0.16 * diffAlong + 0.05 * diffAcross) + curvDelta;
                }
            }
            const tmp = src; src = dst; dst = tmp;
        }
        if (src !== groundH) groundH.set(src);

        // Repose relaxation (fine sand only; bedrock and coarse lag are immobile here).
        // Six sweeps: this is also what heals the warp-fold scarps that appear where the
        // oasis valley mask gradient steepens (pre-existing 20 m+ single-cell cliffs).
        const tanRepDry = 0.68, tanRepWet = 0.55;
        for (let iter = 0; iter < 6; iter++)
        {
            for (let z = 1; z < R - 1; z++)
            {
                const row = z * R;
                for (let x = 1; x < R - 1; x++)
                {
                    const i = row + x;
                    if (chanArr[i]) continue;
                    const tanRep = dWaterArr[i] < 25.0 ? tanRepWet : tanRepDry;
                    const maxDiff = tanRep * step;
                    const nbIdx = [i + 1, i - 1, i + R, i - R];
                    for (let k = 0; k < 4; k++)
                    {
                        const j = nbIdx[k];
                        if (chanArr[j]) continue;
                        const diff = groundH[i] - groundH[j];
                        if (diff <= maxDiff) continue;
                        const avail = groundH[i] - bed[i] - coarse[i];
                        if (avail <= 0.001) continue;
                        const move = Math.min((diff - maxDiff) * 0.40, avail, diff * 0.40);
                        if (move <= 0) continue;
                        groundH[i] -= move;
                        groundH[j] += move;
                    }
                }
            }
        }

        // Re-split layers against the immobile bedrock/lag and recompute hydrostatic depth.
        for (let i = 0; i < R * R; i++)
        {
            const h = groundH[i];
            const c = coarse[i];
            let b = bed[i];
            let f = h - b - c;
            if (f < 0.0) { b = Math.max(0.5, h - c); f = Math.max(0.0, h - b - c); }
            bed[i] = b;
            fine[i] = f;
            if (chanArr[i]) water[i] = Math.max(0.0, levelArr[i] - h);
            else if (water[i] > 0.0 && groundH[i] >= levelArr[i]) water[i] = 0.0;
        }
    }

    return {
        waterLevel: waterLevelBase,
        oasisType,
        oasisCount: sites.length,
        duneStyle,
        palmAnchors,
        boulderZones,
        sites: sites.map(s => ({ type: s.type, cx: s.cx, cz: s.cz, sc: s.sc })),
        hasOasis
    };
}
