import { clamp } from '../core/rng';
import type { BuildingSpec, FacadeSpec } from './spec';

export interface VolumeInfo {
  index: number;
  startFloor: number;
  endFloor: number;
  baseY: number;
  topY: number;
  w: number;
  d: number;
  facade: FacadeSpec;
}

/**
 * Derived geometry + construction schedule of one building.
 *
 * Progress bands (all normalised to the building's own 0..1 build progress):
 *   0.00-0.09  excavation, piling, raft
 *   0.09-0.65  structure floor by floor (core leads, facade trails)
 *   0.20-0.82  facade install
 *   0.26-0.90  interior fit-out / MEP
 *   0.80-0.94  roof plant, parapet, crown
 */
export const PHASE = {
  structStart: 0.09,
  structEnd: 0.65,
  facadeStart: 0.2,
  facadeEnd: 0.82,
  fitoutStart: 0.27,
  fitoutEnd: 0.9,
  roofStart: 0.8,
  done: 0.94,
} as const;

export class BuildingPlan {
  readonly spec: BuildingSpec;
  readonly levels: number[] = [];
  readonly floors: number;
  readonly topY: number;
  readonly volumes: VolumeInfo[] = [];
  readonly volumeAt: number[] = [];
  readonly core: { x0: number; x1: number; z0: number; z1: number; ox: number; oz: number };
  readonly slab: number;

  constructor(spec: BuildingSpec) {
    this.spec = spec;
    this.slab = clamp(spec.floorH * 0.09, 0.28, 0.42);
    this.levels.push(0);
    this.floors = spec.volumes.reduce((s, v) => s + v.floors, 0);
    for (let i = 0; i < this.floors; i++) {
      const h = i === 0 ? spec.lobbyH : spec.floorH;
      this.levels.push(this.levels[i] + h);
    }
    this.topY = this.levels[this.floors];

    let f = 0;
    for (let vi = 0; vi < spec.volumes.length; vi++) {
      const v = spec.volumes[vi];
      this.volumes.push({
        index: vi,
        startFloor: f,
        endFloor: f + v.floors,
        baseY: this.levels[f],
        topY: this.levels[f + v.floors],
        w: v.w,
        d: v.d,
        facade: v.facade,
      });
      for (let k = 0; k < v.floors; k++) this.volumeAt[f + k] = vi;
      f += v.floors;
    }

    const c = spec.core;
    this.core = {
      x0: c.ox - c.w / 2,
      x1: c.ox + c.w / 2,
      z0: c.oz - c.d / 2,
      z1: c.oz + c.d / 2,
      ox: c.ox,
      oz: c.oz,
    };
  }

  vol(floor: number): VolumeInfo {
    return this.volumes[this.volumeAt[Math.min(floor, this.floors - 1)]];
  }

  widthAt(floor: number): number {
    return this.vol(floor).w;
  }

  depthAt(floor: number): number {
    return this.vol(floor).d;
  }

  /** height of the floor's floor-to-floor */
  floorHeight(floor: number): number {
    return this.levels[floor + 1] - this.levels[floor];
  }

  /** structure cut for the *top slab* of a floor */
  struct(floor: number): number {
    return PHASE.structStart + ((floor + 1) / this.floors) * (PHASE.structEnd - PHASE.structStart);
  }

  facade(floor: number): number {
    return PHASE.facadeStart + ((floor + 1) / this.floors) * (PHASE.facadeEnd - PHASE.facadeStart);
  }

  fitout(floor: number): number {
    return PHASE.fitoutStart + ((floor + 1) / this.floors) * (PHASE.fitoutEnd - PHASE.fitoutStart);
  }

  /** progress -> height of completed structure (metres) */
  builtHeight(progress: number): number {
    const t = clamp((progress - PHASE.structStart) / (PHASE.structEnd - PHASE.structStart), 0, 1);
    return t * this.topY;
  }

  /** column line positions for a given volume */
  columnGrid(vol: VolumeInfo): { xs: number[]; zs: number[] } {
    const baysX = Math.max(2, Math.round(vol.w / 8.8));
    const baysZ = Math.max(2, Math.round(vol.d / 8.8));
    const inset = 0.85;
    const xs: number[] = [];
    const zs: number[] = [];
    for (let i = 0; i <= baysX; i++) xs.push(-vol.w / 2 + inset + (i / baysX) * (vol.w - inset * 2));
    for (let i = 0; i <= baysZ; i++) zs.push(-vol.d / 2 + inset + (i / baysZ) * (vol.d - inset * 2));
    return { xs, zs };
  }

  isInsideCore(x: number, z: number, margin = 0.3): boolean {
    return (
      x > this.core.x0 - margin &&
      x < this.core.x1 + margin &&
      z > this.core.z0 - margin &&
      z < this.core.z1 + margin
    );
  }

  get floorArea(): number {
    let a = 0;
    for (let i = 0; i < this.floors; i++) a += this.widthAt(i) * this.depthAt(i);
    return a;
  }
}
