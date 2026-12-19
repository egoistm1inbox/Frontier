// Library naming: seed-driven, deterministic, and always civic-sounding.

const FIRST = [
  'Alder', 'Amber', 'Arbor', 'Ash', 'Aster', 'Atlas', 'Aurora', 'Basalt',
  'Birch', 'Bramble', 'Brass', 'Cedar', 'Cinder', 'Clover', 'Cobalt', 'Copper',
  'Coral', 'Cypress', 'Dune', 'Elm', 'Ember', 'Fern', 'Flint', 'Garnet',
  'Glen', 'Granite', 'Harbor', 'Hazel', 'Heath', 'Holly', 'Indigo', 'Iris',
  'Iron', 'Ivy', 'Juniper', 'Kestrel', 'Larch', 'Linden', 'Lumen', 'Maple',
  'Marsh', 'Meadow', 'Mica', 'Moss', 'Myrtle', 'Nord', 'Oak', 'Olive', 'Onyx',
  'Orchard', 'Pearl', 'Pine', 'Quartz', 'Reed', 'Ridge', 'River', 'Rowan',
  'Rust', 'Sable', 'Saffron', 'Sage', 'Salt', 'Sand', 'Slate', 'Solar',
  'Spruce', 'Stone', 'Sycamore', 'Tarn', 'Thistle', 'Timber', 'Umber', 'Vale',
  'Velvet', 'Verdant', 'Vesper', 'Willow', 'Wren', 'Yarrow', 'Zephyr',
];

const SECOND = [
  'Athenaeum', 'Commons', 'Crossing', 'Exchange', 'Forum', 'Gate', 'Grove',
  'House', 'Landing', 'Loft', 'Orchard', 'Pavilion', 'Quarter', 'Reach',
  'Reading Room', 'Refuge', 'Repository', 'Rooms', 'Shelter', 'Square',
  'Terrace', 'Vault', 'Yard', 'Arcade', 'Library',
];

const TYPOLOGY = [
  'Civic Library',
  'Central Library',
  'Neighbourhood Library',
  'Public Library',
  'Community Library',
  'District Library',
  'City Library',
];

const FOCUS = [
  'Maps & Atlases',
  'Local History',
  'Poetry & Letters',
  'Children & Young Readers',
  'Science & Natural History',
  'Music & Sound',
  'Art & Architecture',
  'Civic Archive',
  'Languages & Translation',
  'Gardening & Landscape',
];

export function libraryName(rng) {
  const first = rng.pick(FIRST);
  const second = rng.pick(SECOND);
  return {
    name: `${first} ${second}`,
    typology: rng.pick(TYPOLOGY),
    focus: rng.pick(FOCUS),
  };
}

export function seedCode(seed) {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return `LIB-${h.toString(36).toUpperCase().slice(0, 5).padStart(5, '0')}`;
}

const ADJ = [
  'amber', 'basalt', 'birch', 'cobalt', 'cedar', 'coral', 'dune', 'ember',
  'fern', 'flint', 'garnet', 'harbor', 'indigo', 'juniper', 'kestrel', 'larch',
  'lumen', 'maple', 'mica', 'moss', 'olive', 'onyx', 'pearl', 'quartz',
  'ridge', 'river', 'saffron', 'sage', 'slate', 'solar', 'spruce', 'tarn',
  'umber', 'vale', 'willow', 'zephyr',
];
const NOUN = [
  'arcade', 'atrium', 'bower', 'cascade', 'circuit', 'courtyard', 'gallery',
  'garden', 'grove', 'hollow', 'lattice', 'mezzanine', 'orchard', 'parapet',
  'quad', 'reading', 'rotunda', 'stack', 'stair', 'terrace', 'vault', 'wing',
];

export function randomSeed() {
  const a = ADJ[Math.floor(Math.random() * ADJ.length)];
  const b = NOUN[Math.floor(Math.random() * NOUN.length)];
  const n = Math.floor(Math.random() * 9000 + 1000);
  return `${a}-${b}-${n}`;
}
