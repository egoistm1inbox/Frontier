import { Rng, hashString } from './rng.js';

/* ------------------------------------------------------------------ *
 *  Palettes — six curated material stories for the buildings.
 * ------------------------------------------------------------------ */
export const PALETTES = [
  {
    id: 'chalk-oak',
    label: 'Chalk plaster / white oak',
    wood: '#c79a63',
    woodDark: '#9c6d3f',
    concrete: '#e8e2d7',
    concreteDark: '#d3cabb',
    stone: '#cbc3b3',
    metal: '#3b3936',
    accent: '#b1563a',
    fabric: '#43514a',
    greenery: '#5f7d4a',
    ground: '#b9b2a2',
    plaza: '#d8d1c1',
    glass: '#d3e4e6',
    book: ['#8a2f26', '#c7a75d', '#2f4b52', '#e6dcc9', '#4e6040', '#a65a2c', '#3b3a4f', '#8d7c63', '#b8b0a0', '#6d3f3a'],
  },
  {
    id: 'ash-brass',
    label: 'Pale ash / blackened brass',
    wood: '#d3b489',
    woodDark: '#a98459',
    concrete: '#dcd8d0',
    concreteDark: '#b9b4aa',
    stone: '#b0aca2',
    metal: '#2b2b2b',
    accent: '#a8823d',
    fabric: '#3d4245',
    greenery: '#54714a',
    ground: '#a8a396',
    plaza: '#c6c1b4',
    glass: '#c8d9dc',
    book: ['#253238', '#b99a55', '#7d3b30', '#e9e3d6', '#4c5a63', '#8b6b46', '#5d6b4f', '#9c9485', '#c9c2b2', '#3f4a52'],
  },
  {
    id: 'walnut-teal',
    label: 'Walnut / plaster & teal',
    wood: '#8a5a35',
    woodDark: '#5e3a21',
    concrete: '#e3d9c8',
    concreteDark: '#c7bca8',
    stone: '#b9ab94',
    metal: '#33322f',
    accent: '#1f6f6b',
    fabric: '#2c4a4a',
    greenery: '#43663f',
    ground: '#9c9483',
    plaza: '#c9bfa9',
    glass: '#c2d8d6',
    book: ['#1f4f4c', '#c39a52', '#7a2f2a', '#efe6d3', '#3b5a48', '#9a6a35', '#404252', '#8b8069', '#d8cbb4', '#5c4a3a'],
  },
  {
    id: 'birch-ink',
    label: 'Birch ply / ink blue',
    wood: '#ddc39a',
    woodDark: '#b59468',
    concrete: '#efebe3',
    concreteDark: '#cfc9bd',
    stone: '#c2bcae',
    metal: '#2f3540',
    accent: '#274b73',
    fabric: '#3a4552',
    greenery: '#5b7a52',
    ground: '#b4ad9c',
    plaza: '#d7d1c2',
    glass: '#d6e5ea',
    book: ['#2a4a6b', '#c9b47e', '#8e4030', '#f0e9db', '#4a5d47', '#a5793f', '#3a3f4a', '#8e8778', '#c4b9a4', '#5b6d7a'],
  },
  {
    id: 'stain-terracotta',
    label: 'Smoked oak / terracotta',
    wood: '#9a6a44',
    woodDark: '#6b4526',
    concrete: '#ded4c4',
    concreteDark: '#bfb2a0',
    stone: '#ad9f8a',
    metal: '#37322c',
    accent: '#b4562f',
    fabric: '#5a3a32',
    greenery: '#5a7040',
    ground: '#a3947d',
    plaza: '#c8b79f',
    glass: '#cfdedd',
    book: ['#a0472b', '#d3b170', '#3d5145', '#efe3cd', '#6d3f34', '#2f464f', '#7f7358', '#b9a98d', '#8a5d3b', '#4b3e35'],
  },
  {
    id: 'micro-cement',
    label: 'Grey micro-cement / ochre',
    wood: '#c2a374',
    woodDark: '#94764c',
    concrete: '#cfcdc7',
    concreteDark: '#a9a7a1',
    stone: '#9d9b95',
    metal: '#25272a',
    accent: '#c08a2e',
    fabric: '#3c3f3c',
    greenery: '#4f6b47',
    ground: '#8f8c83',
    plaza: '#b5b2a9',
    glass: '#cbdadd',
    book: ['#b3862f', '#3a4a4a', '#7d3a2c', '#e5ded0', '#4d5a4b', '#2f3a44', '#8a7f6b', '#bdb2a0', '#6a4a38', '#9aa3a0'],
  },
];

/* ------------------------------------------------------------------ *
 *  Names
 * ------------------------------------------------------------------ */
const NAME_A = [
  'Northlight', 'Meridian', 'Cobalt', 'Lumen', 'Cedar', 'Ashen', 'Solstice', 'Quarry',
  'Halcyon', 'Vellum', 'Aurora', 'Cinder', 'Juniper', 'Basalt', 'Umbra', 'Fable',
  'Tidal', 'Nimbus', 'Orchard', 'Silica', 'Rowan', 'Moss', 'Ferrous', 'Lantern',
];
const NAME_B = [
  'Reading Room', 'Library', 'Archive', 'Athenaeum', 'Collection', 'Bibliotheca',
  'Study', 'Commons', 'Reading House', 'House of Books',
];
const NAME_C = ['Fern', 'Marsh', 'Rook', 'Bramble', 'Hollow', 'Vale', 'Stone', 'Reed', 'Wren', 'Fen'];

function libraryName(rng) {
  const a = rng.pick(NAME_A);
  const b = rng.pick(NAME_B);
  return rng.chance(0.22) ? `${a} & ${rng.pick(NAME_C)} ${b}` : `${a} ${b}`;
}

/* ------------------------------------------------------------------ *
 *  Seeds
 * ------------------------------------------------------------------ */
const SEED_HEAD = [
  'amber', 'north', 'quiet', 'solar', 'iron', 'lunar', 'opal', 'cedar', 'cobalt', 'vela',
  'spun', 'silent', 'gilded', 'hollow', 'tidal', 'ash', 'brass', 'fern', 'frost', 'mica',
  'paper', 'stone', 'willow', 'copper', 'slate', 'violet', 'ochre', 'salt', 'umber', 'linen',
];
const SEED_TAIL = [
  'atrium', 'gallery', 'reading', 'stacks', 'columns', 'lanterns', 'terrace', 'shelves',
  'index', 'ledger', 'archive', 'mezzanine', 'courtyard', 'spines', 'volumes', 'folios',
];

export function randomSeed() {
  const r = Math.random;
  const head = SEED_HEAD[Math.floor(r() * SEED_HEAD.length)];
  const tail = SEED_TAIL[Math.floor(r() * SEED_TAIL.length)];
  return `${head}-${tail}-${Math.floor(r() * 900 + 100)}`;
}

export function normalizeSeed(input) {
  const cleaned = String(input ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9\-_]/g, '')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 42);
  return cleaned || randomSeed();
}

/* ------------------------------------------------------------------ *
 *  Spec
 * ------------------------------------------------------------------ */
export const ARCHETYPE_LABEL = {
  stack: 'Stacked Atrium',
  terrace: 'Terraced Pavilion',
  rotunda: 'Glass Rotunda',
};

/**
 * Turn a seed string into a complete architectural brief.
 */
export function buildSpec(seedInput) {
  const seed = normalizeSeed(seedInput);
  const rng = new Rng(`frontier/library/${seed}`);
  const archetype = rng.weighted([
    ['stack', 0.40],
    ['terrace', 0.32],
    ['rotunda', 0.28],
  ]);
  const palette = rng.pick(PALETTES);
  const name = libraryName(rng.fork('name'));

  const spec = {
    seed,
    name,
    archetype,
    archetypeLabel: ARCHETYPE_LABEL[archetype],
    palette,
    paletteId: palette.id,
    groundBase: 0.45,
    floors: 3,
    floorHeights: [],
    density: rng.float(0.72, 1.0),
    bookScale: rng.float(0.9, 1.06),
    shelfHeight: rng.float(2.25, 2.65),
    shelfDepth: rng.float(0.36, 0.46),
    sunAzimuth: rng.float(0, Math.PI * 2),
    sunElevation: rng.float(0.75, 1.15),
    treeCount: rng.int(9, 17),
    plazaRadius: rng.float(46, 62),
    entranceSide: 'S',
    fins: { sides: [], spacing: rng.float(0.85, 1.35), depth: rng.float(0.22, 0.38) },
    mullionSpacing: rng.float(1.9, 2.9),
    seedHash: hashString(seed),
  };

  if (archetype === 'stack') {
    spec.floors = rng.int(3, 4);
    spec.w = rng.float(19, 25);
    spec.d = rng.float(14.5, 19);
    spec.groundHeight = 5.0;
    spec.floorHeight = rng.float(4.0, 4.5);
    spec.stepX = rng.float(0.7, 1.4) * rng.sign();
    spec.stepZ = rng.float(0.2, 0.9) * rng.sign();
    spec.stepShrinkW = rng.float(1.1, 1.9);
    spec.stepShrinkD = rng.float(0.9, 1.6);
    spec.voidW = spec.w * rng.float(0.28, 0.34);
    spec.voidD = spec.d * rng.float(0.3, 0.36);
    const pair = rng.pick([['N', 'S'], ['E', 'W'], ['N', 'E'], ['S', 'W']]);
    spec.fins.sides = rng.chance(0.35) ? ['N', 'S', 'E', 'W'] : pair;
  } else if (archetype === 'terrace') {
    spec.floors = 3;
    spec.w = rng.float(29, 35);
    spec.d = rng.float(17, 21);
    spec.groundHeight = 4.8;
    spec.floorHeight = rng.float(4.1, 4.5);
    spec.terraceStep = rng.float(3.2, 4.4);
    spec.terraceSide = rng.sign();
    spec.fins.sides = ['S', 'N'];
    spec.voidW = rng.float(4.6, 5.4);
    spec.voidD = rng.float(4.0, 4.8);
    spec.voidX = spec.w * 0.2 * rng.sign();
  } else {
    spec.floors = 3;
    spec.radius = rng.float(9.8, 12.4);
    spec.groundHeight = 5.0;
    spec.floorHeight = rng.float(4.2, 4.6);
    spec.fins.sides = ['ring'];
    spec.finCount = rng.int(40, 60);
    spec.voidR = rng.float(2.9, 3.6);
    spec.oculusR = rng.float(2.2, 3.0);
    spec.w = spec.radius * 2;
    spec.d = spec.radius * 2;
    spec.entranceAngle = rng.float(-0.5, 0.5);
  }

  // Total height, used for camera framing.
  let h = 0;
  for (let i = 0; i < spec.floors; i++) {
    h += i === 0 ? spec.groundHeight : spec.floorHeight;
  }
  spec.totalHeight = h;
  spec.maxDim = Math.max(spec.w, spec.d, h);
  return spec;
}

/* ------------------------------------------------------------------ *
 *  Book metadata — generated lazily, deterministically, per volume.
 * ------------------------------------------------------------------ */
const TITLE_ADJ = ['Silent', 'Patient', 'Northern', 'Borrowed', 'Slow', 'Bright', 'Hidden', 'Open',
  'Quiet', 'Unfinished', 'Second', 'Small', 'Wild', 'Careful', 'Late', 'Golden', 'Dry', 'Blue'];
const TITLE_NOUN = ['Orchard', 'Geometry', 'Weather', 'Archive', 'River', 'Window', 'Machine',
  'Garden', 'Atlas', 'Hour', 'Signal', 'Carpentry', 'Ocean', 'Commons', 'Ledger', 'Fever',
  'Bridge', 'Interval', 'Harvest', 'Lantern', 'Grammar', 'Tide'];
const TITLE_TAIL = ['of Salt', 'of Small Hours', 'in Winter', 'for Beginners', '& Other Stories',
  'at the Edge', 'Revisited', 'in Three Parts', 'of the North', 'after Rain'];
const AUTH_FIRST = ['Mira', 'Ansel', 'Noor', 'Tomas', 'Ingrid', 'Elias', 'Saoirse', 'Kenji',
  'Priya', 'Halde', 'Rosa', 'Yusuf', 'Vera', 'Aksel', 'Nadia', 'Emil'];
const AUTH_LAST = ['Voss', 'Kestrel', 'Almeida', 'Brandt', 'Okonkwo', 'Lindqvist', 'Marchetti',
  'Haddad', 'Nakamura', 'Ferreira', 'Sørensen', 'Pike', 'Achebe', 'Rudenko', 'Calder'];

export function bookInfo(seed, index) {
  const rng = new Rng(`frontier/book/${seed}/${index}`);
  const form = rng.int(0, 3);
  let title;
  if (form === 0) title = `The ${rng.pick(TITLE_ADJ)} ${rng.pick(TITLE_NOUN)}`;
  else if (form === 1) title = `${rng.pick(TITLE_NOUN)} ${rng.pick(TITLE_TAIL)}`;
  else if (form === 2) title = `${rng.pick(TITLE_ADJ)} ${rng.pick(TITLE_NOUN)}`;
  else title = `Notes on the ${rng.pick(TITLE_NOUN)}`;
  const author = `${rng.pick(AUTH_FIRST)} ${rng.pick(AUTH_LAST)}`;
  const year = rng.int(1918, 2025);
  const call = `${String.fromCharCode(65 + rng.int(0, 25))}${rng.int(100, 999)}.${rng.int(1, 9)}`;
  return { title, author, year, call };
}
