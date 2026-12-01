/**
 * Fungi Species Parameters, Profiles & Curated Pigment Palettes.
 *
 * Covers 10 anatomically distinct macrofungi fruiting bodies:
 *
 *   A. GILLED & PORED BASIDIOMYCETES (4 Species):
 *      - `amanita_muscaria`      : Amanita muscaria · scarlet warty pileus, free ivory gills, skirt ring & volva
 *      - `boletus_edulis`        : Boletus edulis · caramel bun cap, sponge pore mouth & reticulated stipe
 *      - `coprinus_comatus`      : Coprinus comatus · shaggy elongated bell, deliquescing ink gills & ring
 *      - `cantharellus_cibarius` : Cantharellus cibarius · apricot funnel, forking false-gill ridges
 *
 *   B. ASCOMYCETES & CORAL FUNGI (3 Species):
 *      - `morchella_esculenta`   : Morchella esculenta · honeycomb-pitted conic cap & hollow stipe
 *      - `ramaria_rosea`         : Ramaria rosea · welded dichotomous rose spindle clubs (closed 2-manifold)
 *      - `lycoperdon_perlatum`   : Lycoperdon perlatum · gem-studded puffball with apical pore
 *
 *   C. BRACKET, SPINE & CLUSTER FUNGI (3 Species):
 *      - `trametes_versicolor`   : Trametes versicolor · zonate concentric turkey-tail shelf brackets
 *      - `hericium_erinaceus`    : Hericium erinaceus · pendant icicle spine cascades on nurse log
 *      - `mycena_chlorophos`     : Mycena chlorophos · bioluminescent ghost bonnet colony on deadwood
 *
 * Every species drives a 5-zone pigment set (pileus / flesh / hymenium / stipe & base / ornaments)
 * plus isometric SO(3) wind kinematics: rigid fleshy stipes & brackets stay stiff while
 * gills, spines, caps & delicate bonnets sway in breeze.
 */

export type FungiSpecies =
  | 'amanita_muscaria'
  | 'boletus_edulis'
  | 'coprinus_comatus'
  | 'cantharellus_cibarius'
  | 'morchella_esculenta'
  | 'ramaria_rosea'
  | 'lycoperdon_perlatum'
  | 'trametes_versicolor'
  | 'hericium_erinaceus'
  | 'mycena_chlorophos';

export const FUNGI_SPECIES_NAMES: Record<FungiSpecies, string> = {
  amanita_muscaria: 'Fly Agaric (Amanita muscaria)',
  boletus_edulis: 'King Bolete / Porcini (Boletus edulis)',
  coprinus_comatus: 'Shaggy Ink Cap (Coprinus comatus)',
  cantharellus_cibarius: 'Golden Chanterelle (Cantharellus cibarius)',
  morchella_esculenta: 'Golden Morel (Morchella esculenta)',
  ramaria_rosea: 'Rose Coral Fungus (Ramaria rosea)',
  lycoperdon_perlatum: 'Gem-Studded Puffball (Lycoperdon)',
  trametes_versicolor: 'Turkey Tail Bracket (Trametes versicolor)',
  hericium_erinaceus: "Lion's Mane (Hericium erinaceus)",
  mycena_chlorophos: 'Bioluminescent Ghost Mycena (M. chlorophos)',
};

export type FungiColorPalette =
  | 'fly_agaric_scarlet'
  | 'porcini_caramel'
  | 'inkcap_silver_shag'
  | 'chanterelle_apricot'
  | 'morel_honeycomb'
  | 'rose_coral_fungus'
  | 'puffball_pearl'
  | 'turkeytail_zonate'
  | 'lions_mane_snow'
  | 'biolum_ghost_mycena'
  | 'custom';

export const FUNGI_PALETTE_NAMES: Record<FungiColorPalette, string> = {
  fly_agaric_scarlet: 'Fly Agaric Scarlet & Ivory',
  porcini_caramel: 'Porcini Caramel & Cream Pores',
  inkcap_silver_shag: 'Ink Cap Silver Shag & Charcoal',
  chanterelle_apricot: 'Chanterelle Apricot & Cream',
  morel_honeycomb: 'Morel Honeycomb Ochre',
  rose_coral_fungus: 'Rose Coral Fungus Pink',
  puffball_pearl: 'Puffball Pearl & Olive Spore',
  turkeytail_zonate: 'Turkey Tail Zonate Blues',
  lions_mane_snow: "Lion's Mane Snow & Amber",
  biolum_ghost_mycena: 'Ghost Mycena Biolum Cyan-Green',
  custom: 'Custom 5-Zone Fungal Pigments',
};

export interface FungiPaletteSwatch {
  huePrimary: string;
  hueSecondary: string;
  hueAccent: string;
  hueHoldfast: string;
  huePolyp: string;
}

export const FUNGI_PALETTES: Record<Exclude<FungiColorPalette, 'custom'>, FungiPaletteSwatch> = {
  fly_agaric_scarlet: {
    huePrimary: '#d02c1e',
    hueSecondary: '#f7ecd8',
    hueAccent: '#fdf6e6',
    hueHoldfast: '#e8dcc4',
    huePolyp: '#c23a1f',
  },
  porcini_caramel: {
    huePrimary: '#8a5a2b',
    hueSecondary: '#e8d48b',
    hueAccent: '#f1e3b2',
    hueHoldfast: '#d9b98a',
    huePolyp: '#6e4318',
  },
  inkcap_silver_shag: {
    huePrimary: '#d8d3c9',
    hueSecondary: '#2e2b28',
    hueAccent: '#8f8a82',
    hueHoldfast: '#c9c2b4',
    huePolyp: '#57534e',
  },
  chanterelle_apricot: {
    huePrimary: '#e8963e',
    hueSecondary: '#f7c873',
    hueAccent: '#ffdf9e',
    hueHoldfast: '#d97f2e',
    huePolyp: '#b5651d',
  },
  morel_honeycomb: {
    huePrimary: '#b07d2b',
    hueSecondary: '#4a3413',
    hueAccent: '#d9a441',
    hueHoldfast: '#e6dcc2',
    huePolyp: '#7a551c',
  },
  rose_coral_fungus: {
    huePrimary: '#e8758f',
    hueSecondary: '#f5c6ce',
    hueAccent: '#ffd9df',
    hueHoldfast: '#e6d8c4',
    huePolyp: '#c94f6a',
  },
  puffball_pearl: {
    huePrimary: '#ece5d4',
    hueSecondary: '#d9cfb8',
    hueAccent: '#f7f2e6',
    hueHoldfast: '#c9bfa8',
    huePolyp: '#9aa04a',
  },
  turkeytail_zonate: {
    huePrimary: '#5a7a8c',
    hueSecondary: '#f0ead8',
    hueAccent: '#3a5a6c',
    hueHoldfast: '#8a6a4a',
    huePolyp: '#c9b48a',
  },
  lions_mane_snow: {
    huePrimary: '#f5f2ea',
    hueSecondary: '#efe8d8',
    hueAccent: '#e8c87a',
    hueHoldfast: '#8a7a5f',
    huePolyp: '#d9c9a4',
  },
  biolum_ghost_mycena: {
    huePrimary: '#cfe8e0',
    hueSecondary: '#90c8b8',
    hueAccent: '#6effc8',
    hueHoldfast: '#b8aF98',
    huePolyp: '#e8fff4',
  },
};

export interface FungiParams {
  species: FungiSpecies;
  /** Poly budget / density tier: 1 = Light, 2 = Standard, 3 = High-Poly, 4 = Cinema Macro. */
  detailTier: number;

  // Colony Architecture
  /** Overall fruiting-body stature in metres (stipe height / bracket reach). */
  colonyHeight: number;
  /** Number of fruiting bodies in the troop / cluster. */
  colonyCount: number;
  /** Cap / crown spread multiplier. */
  canopySpread: number;
  /** Hymenium organ length: gill depth, spine length or ridge reach. */
  organLength: number;
  /** Cap wall / gill plate width factor. */
  organWidth: number;
  /** Gill / pore / spine density multiplier. */
  organDensity: number;
  /** Cap margin undulation & ruffle factor. */
  ruffleWave: number;
  /** Warts / scales / spines / spore ornament abundance. */
  vesicleAbundance: number;
  /** Branch order for coral fungi / clumped stipes. */
  branchOrder: number;

  // Terrestrial Wind Biomechanics (isometric SO(3) Rodrigues kernel)
  /** Prevailing breeze lean of the colony in degrees. */
  windLeanDeg: number;
  /** Breeze sway compliance — stiff brackets vs. dancing bonnets. */
  windSway: number;
  /** Subsurface flesh translucency [0.05..0.95]. */
  translucency: number;

  // 5-Zone Fungal Pigments
  colorPalette: FungiColorPalette;
  /** Pileus / bracket upper surface. */
  huePrimary: string;
  /** Flesh / hymenium underside. */
  hueSecondary: string;
  /** Gills / pores / spines / spore ornaments. */
  hueAccent: string;
  /** Stipe, volva, mycelium & substrate anchor. */
  hueHoldfast: string;
  /** Ring, scales, warts & apical pore details. */
  huePolyp: string;
}

export const DEFAULT_FUNGI_PARAMS: FungiParams = {
  species: 'amanita_muscaria',
  detailTier: 3,

  colonyHeight: 0.26,
  colonyCount: 3,
  canopySpread: 1.0,
  organLength: 0.028,
  organWidth: 0.34,
  organDensity: 1.1,
  ruffleWave: 0.55,
  vesicleAbundance: 1.0,
  branchOrder: 2,

  windLeanDeg: 6,
  windSway: 1.0,
  translucency: 0.45,

  colorPalette: 'fly_agaric_scarlet',
  huePrimary: '#d02c1e',
  hueSecondary: '#f7ecd8',
  hueAccent: '#fdf6e6',
  hueHoldfast: '#e8dcc4',
  huePolyp: '#c23a1f',
};

export const FUNGI_SPECIES_PROFILES: Record<FungiSpecies, Partial<FungiParams>> = {
  amanita_muscaria: {
    colorPalette: 'fly_agaric_scarlet',
    colonyHeight: 0.24,
    colonyCount: 3,
    canopySpread: 1.0,
    organLength: 0.03,
    organWidth: 0.42,
    organDensity: 1.15,
    ruffleWave: 0.5,
    vesicleAbundance: 1.2,
    branchOrder: 1,
    windLeanDeg: 7,
    windSway: 1.05,
    translucency: 0.48,
    ...FUNGI_PALETTES.fly_agaric_scarlet,
  },
  boletus_edulis: {
    colorPalette: 'porcini_caramel',
    colonyHeight: 0.22,
    colonyCount: 2,
    canopySpread: 0.95,
    organLength: 0.035,
    organWidth: 0.46,
    organDensity: 1.3,
    ruffleWave: 0.28,
    vesicleAbundance: 0.8,
    branchOrder: 1,
    windLeanDeg: 4,
    windSway: 0.55,
    translucency: 0.3,
    ...FUNGI_PALETTES.porcini_caramel,
  },
  coprinus_comatus: {
    colorPalette: 'inkcap_silver_shag',
    colonyHeight: 0.3,
    colonyCount: 5,
    canopySpread: 0.7,
    organLength: 0.05,
    organWidth: 0.2,
    organDensity: 1.35,
    ruffleWave: 0.85,
    vesicleAbundance: 1.15,
    branchOrder: 1,
    windLeanDeg: 9,
    windSway: 1.25,
    translucency: 0.52,
    ...FUNGI_PALETTES.inkcap_silver_shag,
  },
  cantharellus_cibarius: {
    colorPalette: 'chanterelle_apricot',
    colonyHeight: 0.11,
    colonyCount: 6,
    canopySpread: 1.1,
    organLength: 0.045,
    organWidth: 0.36,
    organDensity: 1.0,
    ruffleWave: 0.62,
    vesicleAbundance: 0.7,
    branchOrder: 1,
    windLeanDeg: 6,
    windSway: 0.9,
    translucency: 0.6,
    ...FUNGI_PALETTES.chanterelle_apricot,
  },
  morchella_esculenta: {
    colorPalette: 'morel_honeycomb',
    colonyHeight: 0.2,
    colonyCount: 4,
    canopySpread: 0.8,
    organLength: 0.1,
    organWidth: 0.3,
    organDensity: 1.5,
    ruffleWave: 0.75,
    vesicleAbundance: 0.9,
    branchOrder: 1,
    windLeanDeg: 5,
    windSway: 0.7,
    translucency: 0.36,
    ...FUNGI_PALETTES.morel_honeycomb,
  },
  ramaria_rosea: {
    colorPalette: 'rose_coral_fungus',
    colonyHeight: 0.16,
    colonyCount: 3,
    canopySpread: 1.15,
    organLength: 0.5,
    organWidth: 0.24,
    organDensity: 1.25,
    ruffleWave: 0.4,
    vesicleAbundance: 0.85,
    branchOrder: 3,
    windLeanDeg: 5,
    windSway: 0.75,
    translucency: 0.55,
    ...FUNGI_PALETTES.rose_coral_fungus,
  },
  lycoperdon_perlatum: {
    colorPalette: 'puffball_pearl',
    colonyHeight: 0.09,
    colonyCount: 5,
    canopySpread: 1.0,
    organLength: 0.016,
    organWidth: 0.5,
    organDensity: 1.4,
    ruffleWave: 0.35,
    vesicleAbundance: 1.45,
    branchOrder: 1,
    windLeanDeg: 3,
    windSway: 0.45,
    translucency: 0.4,
    ...FUNGI_PALETTES.puffball_pearl,
  },
  trametes_versicolor: {
    colorPalette: 'turkeytail_zonate',
    colonyHeight: 0.34,
    colonyCount: 7,
    canopySpread: 1.2,
    organLength: 0.02,
    organWidth: 0.55,
    organDensity: 1.35,
    ruffleWave: 0.55,
    vesicleAbundance: 1.0,
    branchOrder: 1,
    windLeanDeg: 2,
    windSway: 0.3,
    translucency: 0.24,
    ...FUNGI_PALETTES.turkeytail_zonate,
  },
  hericium_erinaceus: {
    colorPalette: 'lions_mane_snow',
    colonyHeight: 0.3,
    colonyCount: 2,
    canopySpread: 1.05,
    organLength: 0.13,
    organWidth: 0.3,
    organDensity: 1.4,
    ruffleWave: 0.3,
    vesicleAbundance: 1.1,
    branchOrder: 2,
    windLeanDeg: 4,
    windSway: 1.1,
    translucency: 0.62,
    ...FUNGI_PALETTES.lions_mane_snow,
  },
  mycena_chlorophos: {
    colorPalette: 'biolum_ghost_mycena',
    colonyHeight: 0.075,
    colonyCount: 11,
    canopySpread: 1.25,
    organLength: 0.014,
    organWidth: 0.34,
    organDensity: 1.2,
    ruffleWave: 0.6,
    vesicleAbundance: 1.1,
    branchOrder: 1,
    windLeanDeg: 8,
    windSway: 1.35,
    translucency: 0.82,
    ...FUNGI_PALETTES.biolum_ghost_mycena,
  },
};

export function applyFungiPalette(target: FungiParams, palette: FungiColorPalette): void {
  target.colorPalette = palette;
  if (palette === 'custom') return;
  const sw = FUNGI_PALETTES[palette];
  target.huePrimary = sw.huePrimary;
  target.hueSecondary = sw.hueSecondary;
  target.hueAccent = sw.hueAccent;
  target.hueHoldfast = sw.hueHoldfast;
  target.huePolyp = sw.huePolyp;
}

export function applyFungiSpeciesDefaults(target: FungiParams, species: FungiSpecies): void {
  const prof = FUNGI_SPECIES_PROFILES[species];
  const keepTier = target.detailTier;
  Object.assign(target, prof, { species, detailTier: keepTier });
}
