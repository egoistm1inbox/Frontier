// Design spec: turns a seed string into a unique library identity —
// name, form, façade system, interior layout, palette, book colours, etc.

import { makeRng } from './rng.js';

export const PALETTES = [
  {
    id: 'nordic', name: 'Nordic Chalk',
    concrete: '#dcd8d0', accent: '#c4643a', metal: '#33373b', wood: '#b98b56',
    floor: '#c9ab80', floorUpper: '#c2a67c', glass: '#a7c6d6', fabric: '#4e7686',
    grass: '#7d9f58', paving: '#b7b2a8', roof: '#9a968e', sky: '#7fb2e8',
  },
  {
    id: 'graphite', name: 'Graphite & Oak',
    concrete: '#9a978f', accent: '#e0a13f', metal: '#26292d', wood: '#a9743f',
    floor: '#8f6b41', floorUpper: '#8a6740', glass: '#93b4c8', fabric: '#7a6a58',
    grass: '#6f9350', paving: '#a6a29a', roof: '#6f6c66', sky: '#7fb2e8',
  },
  {
    id: 'porcelain', name: 'Porcelain White',
    concrete: '#eeeae2', accent: '#3f7fb0', metal: '#4a4f55', wood: '#cfa877',
    floor: '#d8c6a8', floorUpper: '#d3c0a0', glass: '#a9c9dc', fabric: '#5f7f96',
    grass: '#82a45c', paving: '#c4bfb6', roof: '#b0aca4', sky: '#82b4ea',
  },
  {
    id: 'terracotta', name: 'Terracotta Court',
    concrete: '#e6d9c8', accent: '#b8512f', metal: '#3a3630', wood: '#a9703f',
    floor: '#c69a6b', floorUpper: '#c0946a', glass: '#aec9d2', fabric: '#6d7f6a',
    grass: '#7f9a4e', paving: '#c3b6a2', roof: '#a89a86', sky: '#86b3e6',
  },
  {
    id: 'brutal', name: 'Raw Brutalist',
    concrete: '#a8a49c', accent: '#c2452f', metal: '#2f3134', wood: '#8a6a45',
    floor: '#9b9186', floorUpper: '#968d82', glass: '#9dbcc9', fabric: '#5c6470',
    grass: '#74924f', paving: '#9e9a92', roof: '#84817a', sky: '#7fb2e8',
  },
  {
    id: 'slate', name: 'Slate & Teal',
    concrete: '#b6bcbc', accent: '#2f8f83', metal: '#2c3134', wood: '#b58a5c',
    floor: '#a58f74', floorUpper: '#a08a70', glass: '#9cc4cc', fabric: '#37706b',
    grass: '#79a055', paving: '#aeb4b2', roof: '#8b918f', sky: '#7fb2e8',
  },
];

export const FACADES = [
  { id: 'curtain', name: 'Glass Curtain Wall' },
  { id: 'fins', name: 'Vertical Fin Screens' },
  { id: 'bands', name: 'Ribbon Bands' },
  { id: 'punched', name: 'Punched Frames' },
  { id: 'slats', name: 'Timber Slat Screen' },
];

export const LAYOUTS = [
  { id: 'rows', name: 'Linear Stacks' },
  { id: 'perimeter', name: 'Perimeter & Islands' },
  { id: 'gallery', name: 'Central Gallery' },
];

export const FORMS = [
  { id: 'bar', name: 'Sculptural Bar' },
  { id: 'lshape', name: 'L-Wing' },
  { id: 'court', name: 'Courtyard Ring' },
  { id: 'stepped', name: 'Stepped Terraces' },
  { id: 'podium', name: 'Podium & Tower' },
];

const PREFIX = [
  'Solstice', 'Meridian', 'Aurora', 'Halcyon', 'Zenith', 'Lumen', 'Verdant',
  'Cascade', 'Ember', 'Onyx', 'Sable', 'Ivory', 'Cobalt', 'Amber', 'Drift',
  'Quarry', 'Lattice', 'Sonora', 'Kestrel', 'Marlin', 'Folio', 'Cirrus',
];

const SUFFIX = [
  'Athenaeum', 'Reading Room', 'Library', 'Bibliotheca', 'Archive',
  'Foliate Hall', 'Bookworks', 'Public Library', 'Study', 'Stacks',
];

const SPINES = [
  '#8c2f39', '#b84a3f', '#c96f3f', '#d9a441', '#7c6a3f',
  '#2f4f6f', '#3a6ea5', '#4f7f8f', '#2f5d53', '#4a7c59',
  '#5b4a6f', '#7a4f6a', '#a34f6a',
  '#e8e0d0', '#d9cfba', '#c9bda8', '#f0ead8',
  '#2b2b2f', '#4a4a52', '#6a6a72',
  '#a8683a', '#8a5a3a', '#6f4a2f',
  '#37504f',
];

const LEAVES = ['#4f7a3a', '#5f8f45', '#3f6b35', '#6f9a4f', '#7aa05a', '#456e3f'];
const RUGS = ['#c96f3f', '#4e7686', '#7a6a9f', '#b8a06a', '#5f8f6a', '#a34f6a'];
const CLOTHES = [
  '#3f5468', '#8c5a4f', '#5a6e4f', '#7a6f9f', '#b0b4bb', '#4f6e7a',
  '#9f7a5a', '#5c5c66', '#a34f5f', '#6a8fa3',
];

/**
 * Build the full design spec for a seed.
 * `overrides` lets tests force specific forms/facades/layouts.
 */
export function createDesign(seed, overrides = {}) {
  const rng = makeRng(seed + ' design');

  const palette = overrides.palette || rng.pick(PALETTES);
  const facade = overrides.facade || rng.pick(FACADES);
  const form = overrides.form || rng.pick(FORMS);
  const layout = overrides.layout || rng.pick(LAYOUTS);

  const bookColors = rng.sample(SPINES, rng.int(9, 13));
  const leafColors = rng.sample(LEAVES, 3);
  const personColors = rng.sample(CLOTHES, 6);

  return {
    seed: String(seed),
    name: `${rng.pick(PREFIX)} ${rng.pick(SUFFIX)}`,
    palette,
    facade,
    form,
    layout,
    bookColors,
    personColors,

    // architectural flavour bits
    spandrelMat: rng.chance(0.5) ? 'accent' : 'concrete',
    finMat: rng.chance(0.55) ? 'wood' : 'metal',
    parapet: rng.chance(0.55) ? 'solid' : 'glass',
    canopyStyle: rng.pick(['slab', 'slats', 'beam']),
    pavingSpacing: rng.range(3.2, 5.2),
    doorOffset: rng.range(-0.16, 0.16),
    floorIsWood: rng.chance(0.7),

    // site / life bits
    treeStyles: rng.shuffle(['round', 'columnar', 'pine']).slice(0, 2),
    hasKids: rng.chance(0.45),
    hasSculpture: rng.chance(0.5),
    leaf1: leafColors[0],
    leaf2: leafColors[1],
    leaf3: leafColors[2],
    rugColor: rng.pick(RUGS),
    bookDepthBias: rng.range(0.9, 1.1),
    aisleWidth: rng.range(1.6, 2.05),
  };
}
