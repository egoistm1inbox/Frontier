import { Rng, clamp } from '../core/rng';

export type FacadeStyle = 'curtain' | 'fins' | 'baguette' | 'band' | 'grid' | 'stone' | 'screen' | 'louvre';
export type RoofType = 'mech' | 'terrace' | 'crown';
export type Program = 'office' | 'residential' | 'mixed' | 'retail';

export interface FacadeSpec {
  style: FacadeStyle;
  glass: number;
  mullion: number;
  panel: number;
  accent: number;
  finDepth: number;
  bayW: number;
  balcony: boolean;
}

/** A vertical stack of volumes — this is how setbacks / podiums are modelled. */
export interface VolumeSpec {
  floors: number;
  w: number;
  d: number;
  facade: FacadeSpec;
}

export interface BuildingSpec {
  id: number;
  name: string;
  program: Program;
  /** world position of the building centre */
  x: number;
  z: number;
  /** Y rotation, radians */
  rot: number;
  volumes: VolumeSpec[];
  floorH: number;
  lobbyH: number;
  core: { w: number; d: number; ox: number; oz: number };
  roof: { type: RoofType; height: number; terrace: boolean; helipad: boolean };
  schedule: { start: number; duration: number };
  ruinBias: number;
  seed: number;
  lot: { w: number; d: number; ox: number; oz: number };
}

export interface BlockPlan {
  i: number;
  j: number;
  x: number;
  z: number;
  size: number;
  kind: 'building' | 'park' | 'plaza' | 'laydown';
  building?: BuildingSpec;
}

export interface CityPlan {
  seed: number;
  blocks: BlockPlan[];
  buildings: BuildingSpec[];
  pitch: number;
  blockSize: number;
  roadW: number;
  totalDays: number;
  bounds: number;
}

const GLASS = [0x9dc0c9, 0x86aebf, 0xa9c9bb, 0x93aecb, 0xc2d0d9, 0x74909f, 0xb0c3cc, 0x6f8b96, 0xa8b8a8];
const MULLION = [0xb8bec4, 0x4c535c, 0x2f3539, 0xd6d8d6, 0x8f9aa2, 0x6f7a83];
const PANEL = [0xc6cbce, 0x8f989e, 0x6f787e, 0x9ea6ab, 0x7d878d, 0x9aa1a4, 0x848d93, 0xb4b9bb, 0x77807f, 0xa8adaf];
const ACCENT = [0xc9a05a, 0x8e9aa4, 0xb2503c, 0x2f5d6b, 0xd8d3c8, 0x6c7f6a, 0xc4623a, 0xa85a37, 0xd08a5c];

const NAMES = [
  'Meridian',
  'Halcyon',
  'Northgate',
  'Vantage',
  'Solstice',
  'Atlas',
  'Beacon',
  'Corvus',
  'Lumen',
  'Ardent',
  'Pinnacle',
  'Kestrel',
  'Obsidian',
  'Tessera',
  'Cinder',
  'Aperture',
  'Verdant',
  'Monolith',
  'Fathom',
  'Aurora',
  'Basalt',
  'Nexus',
  'Orbit',
  'Prism',
];

function makeFacade(rng: Rng, style: FacadeStyle, heightClass: number): FacadeSpec {
  const glass = rng.pick(GLASS);
  const mullion = rng.pick(MULLION);
  const panel = rng.pick(PANEL);
  return {
    style,
    glass,
    mullion,
    panel,
    accent: style === 'screen' || style === 'louvre' ? rng.pick([0xc4623a, 0xa85a37, 0xd08a5c, 0xb2503c]) : rng.pick(ACCENT),
    finDepth: style === 'screen' ? rng.range(0.45, 0.62) : rng.range(0.28, 0.55),
    bayW: heightClass > 24 ? rng.range(2.9, 3.5) : rng.range(3.2, 3.9),
    balcony: style === 'band' && rng.chance(0.45),
  };
}

function pickStyle(rng: Rng, floors: number, program: Program): FacadeStyle {
  if (floors >= 34) return rng.chance(0.65) ? 'fins' : 'curtain';
  if (floors >= 18) return rng.pick(['curtain', 'band', 'fins', 'grid', 'screen'] as const);
  if (floors >= 8) return rng.pick(['grid', 'baguette', 'band', 'curtain', 'screen'] as const);
  if (program === 'residential') return rng.pick(['band', 'grid', 'screen'] as const);
  return rng.pick(['stone', 'grid', 'baguette', 'louvre'] as const);
}

interface MakeOpts {
  floors: number;
  w: number;
  d: number;
  program: Program;
  landmark?: boolean;
}

function makeBuilding(rng: Rng, id: number, x: number, z: number, o: MakeOpts): BuildingSpec {
  const floorH = o.program === 'residential' ? rng.range(3.0, 3.3) : rng.range(3.7, 4.3);
  const lobbyH = rng.range(6.2, 8.0);
  const totalFloors = o.floors;

  // ---- vertical massing -------------------------------------------------
  const volumes: VolumeSpec[] = [];
  const style = pickStyle(rng, totalFloors, o.program);

  if (o.landmark || (totalFloors > 24 && rng.chance(0.55))) {
    // podium + tower + crown setback
    const podiumF = rng.int(2, 3);
    const podScale = rng.range(1.05, 1.16);
    const pw = clamp(o.w * podScale, 20, 58);
    const pd = clamp(o.d * podScale, 20, 54);
    volumes.push({
      floors: podiumF,
      w: pw,
      d: pd,
      facade: makeFacade(rng, 'curtain', totalFloors),
    });
    const towerF = Math.max(4, totalFloors - podiumF - 2);
    volumes.push({
      floors: towerF,
      w: o.w,
      d: o.d,
      facade: makeFacade(rng, style, totalFloors),
    });
    // slim crown volume
    volumes.push({
      floors: 2,
      w: o.w * rng.range(0.72, 0.86),
      d: o.d * rng.range(0.72, 0.86),
      facade: makeFacade(rng, rng.chance(0.5) ? 'fins' : 'curtain', totalFloors),
    });
  } else if (totalFloors > 12) {
    volumes.push({ floors: totalFloors, w: o.w, d: o.d, facade: makeFacade(rng, style, totalFloors) });
    if (rng.chance(0.3)) {
      volumes.push({
        floors: 2,
        w: o.w * 0.82,
        d: o.d * 0.82,
        facade: makeFacade(rng, style, totalFloors),
      });
    }
  } else {
    volumes.push({ floors: totalFloors, w: o.w, d: o.d, facade: makeFacade(rng, style, totalFloors) });
  }

  const coreW = clamp(o.w * rng.range(0.26, 0.34), 5.5, 13);
  const coreD = clamp(o.d * rng.range(0.24, 0.34), 5.5, 13);
  const core = {
    w: coreW,
    d: coreD,
    ox: rng.range(-0.08, 0.08) * o.w,
    oz: rng.range(-0.12, 0.06) * o.d,
  };

  const roofType: RoofType = o.landmark
    ? 'crown'
    : rng.pick(['mech', 'terrace', 'mech'] as const);

  return {
    id,
    name: rng.pick(NAMES) + (rng.chance(0.5) ? ' Tower' : rng.chance(0.5) ? ' Building' : ' House'),
    program: o.program,
    x,
    z,
    rot: 0,
    volumes,
    floorH,
    lobbyH,
    core,
    roof: {
      type: roofType,
      height: rng.range(3.4, 5.2),
      terrace: rng.chance(0.5),
      helipad: !!o.landmark,
    },
    schedule: { start: 0, duration: 1 },
    ruinBias: rng.next(),
    seed: rng.int(1, 1e9),
    lot: { w: o.w + 8, d: o.d + 8, ox: 0, oz: 0 },
  };
}

const PITCH = 78;
const BLOCK = 56;
const ROAD = PITCH - BLOCK;

/**
 * Composes the district: a dense downtown core, towers around it, mid-rise
 * shoulders, low-rise edges, plus a park, a plaza and a construction laydown.
 */
export function makeCity(seed: number): CityPlan {
  const rng = new Rng(seed);
  const blocks: BlockPlan[] = [];
  const buildings: BuildingSpec[] = [];
  let id = 0;

  const special: Record<string, BlockPlan['kind']> = {
    '-2,1': 'park',
    '2,-2': 'plaza',
    '1,-2': 'laydown',
    '-2,-1': 'park',
  };

  for (let i = -2; i <= 2; i++) {
    for (let j = -2; j <= 2; j++) {
      const x = i * PITCH;
      const z = j * PITCH;
      const dist = Math.abs(i) + Math.abs(j);
      const key = `${i},${j}`;
      let kind = special[key] ?? 'building';
      if (kind === 'building' && (i === 0 && j === 0)) kind = 'building';

      const block: BlockPlan = { i, j, x, z, size: BLOCK, kind };
      blocks.push(block);
      if (kind !== 'building') continue;

      const margin = 7;
      const maxW = BLOCK - margin * 2;
      let floors: number;
      let w: number;
      let d: number;
      let program: Program = rng.pick(['office', 'office', 'mixed', 'residential'] as const);
      let landmark = false;

      if (dist === 0) {
        landmark = true;
        floors = rng.int(42, 50);
        w = rng.range(38, 44);
        d = rng.range(34, 40);
        program = 'mixed';
      } else if (dist === 1) {
        floors = rng.int(26, 34);
        w = rng.range(28, 36);
        d = rng.range(26, 34);
      } else if (dist === 2) {
        floors = rng.int(12, 22);
        w = rng.range(26, 38);
        d = rng.range(24, 34);
      } else if (dist === 3) {
        floors = rng.int(6, 12);
        w = rng.range(24, 36);
        d = rng.range(22, 32);
      } else {
        floors = rng.int(4, 7);
        w = rng.range(20, 30);
        d = rng.range(18, 28);
        program = rng.chance(0.5) ? 'residential' : 'retail';
      }

      w = Math.min(w, maxW);
      d = Math.min(d, maxW);
      // keep a little breathing room and jitter so it does not feel like a spreadsheet
      const ox = rng.range(-2.5, 2.5);
      const oz = rng.range(-2.5, 2.5);

      const spec = makeBuilding(rng, id++, x + ox, z + oz, { floors, w, d, program, landmark });
      // paving plate = the block interior, expressed in the building's local frame
      spec.lot = {
        w: BLOCK - 9,
        d: BLOCK - 9,
        ox: x - spec.x,
        oz: z - spec.z,
      };
      block.building = spec;
      buildings.push(spec);
    }
  }

  // ---- schedule: staggered starts, taller buildings take longer ---------
  const totalDays = 1500;
  for (const b of buildings) {
    const f = b.volumes.reduce((s, v) => s + v.floors, 0);
    const start = rng.range(0, 0.24);
    const dur = clamp(0.16 + f * 0.0125 + rng.range(0, 0.1), 0.2, 0.62);
    b.schedule = { start, duration: dur };
  }

  return {
    seed,
    blocks,
    buildings,
    pitch: PITCH,
    blockSize: BLOCK,
    roadW: ROAD,
    totalDays,
    bounds: PITCH * 2 + BLOCK / 2 + ROAD,
  };
}
