import type { GeoBuilder } from '../../core/builder';
import type { Rng } from '../../core/rng';
import type { BuildingPlan } from '../plan';
import type { BuildingSpec } from '../spec';

export interface BuildCtx {
  b: GeoBuilder;
  plan: BuildingPlan;
  spec: BuildingSpec;
  rng: Rng;
}

/** Concrete / metal tones used across every building part. */
export const C = {
  slab: 0xcbc6bd,
  slabEdge: 0xbdb7ad,
  soffit: 0xb8b2a8,
  col: 0xd4cec4,
  core: 0xc6c1b8,
  wall: 0xcfcabf,
  beam: 0xc0bab0,
  stair: 0xc9c4bb,
  found: 0xa8a39a,
  pit: 0x4a4339,
  steel: 0x8d949b,
  darkSteel: 0x3c4348,
  alu: 0xc3c9ce,
  rail: 0x7d858c,
  rebar: 0x9a5b3c,
  rust: 0x7d4b30,
  pipeWater: 0x3f78b0,
  pipeDrain: 0x8e9498,
  pipeGas: 0xd0a132,
  pipeSprinkler: 0xb8453a,
  pipeConduit: 0xd07a2c,
  pipeHVAC: 0xa7adb3,
  wood: 0x8d6c4f,
  fabric: 0x6b6f74,
  green: 0x4f7a40,
  glassRoof: 0xb9d0d6,
  asphalt: 0x3d3f43,
  siteLine: 0xd0b03a,
  cone: 0xd9612f,
};

/** Multiply a hex colour's brightness. */
export function shade(hex: number, k: number): number {
  const r = Math.min(255, Math.round(((hex >> 16) & 255) * k));
  const g = Math.min(255, Math.round(((hex >> 8) & 255) * k));
  const b = Math.min(255, Math.round((hex & 255) * k));
  return (r << 16) | (g << 8) | b;
}

export function jitter(hex: number, rng: Rng, amt = 0.045): number {
  const r = (hex >> 16) & 255;
  const g = (hex >> 8) & 255;
  const b = hex & 255;
  const f = 1 + rng.range(-amt, amt);
  const cl = (v: number) => Math.max(0, Math.min(255, Math.round(v * f)));
  return (cl(r) << 16) | (cl(g) << 8) | cl(b);
}

/** A single facade plane: s runs along the face, +out points away from the building. */
export class Face {
  axis: 'x' | 'z';
  sign: 1 | -1;
  len: number;
  w: number;
  d: number;

  constructor(axis: 'x' | 'z', sign: 1 | -1, w: number, d: number) {
    this.axis = axis;
    this.sign = sign;
    this.w = w;
    this.d = d;
    this.len = axis === 'z' ? w : d;
  }

  pt(s: number, y: number, out: number): [number, number, number] {
    if (this.axis === 'z') return [s, y, this.sign * (this.d / 2 + out)];
    return [this.sign * (this.w / 2 + out), y, s];
  }

  facing(): 'px' | 'nx' | 'pz' | 'nz' {
    if (this.axis === 'z') return this.sign > 0 ? 'pz' : 'nz';
    return this.sign > 0 ? 'px' : 'nx';
  }

  panel(
    b: GeoBuilder,
    bucket: Parameters<GeoBuilder['panel']>[0],
    s: number,
    y: number,
    width: number,
    height: number,
    out: number,
    o: Parameters<GeoBuilder['panel']>[7],
  ) {
    const [x, yy, z] = this.pt(s, y, out);
    b.panel(bucket, x, yy, z, width, height, this.facing(), o);
  }

  panelOne(
    b: GeoBuilder,
    bucket: Parameters<GeoBuilder['panelOne']>[0],
    s: number,
    y: number,
    width: number,
    height: number,
    out: number,
    o: Parameters<GeoBuilder['panelOne']>[7],
  ) {
    const [x, yy, z] = this.pt(s, y, out);
    b.panelOne(bucket, x, yy, z, width, height, this.facing(), o);
  }

  /** box aligned with the face. wAlong = size along the facade, depth = out of facade */
  boxAt(
    b: GeoBuilder,
    bucket: Parameters<GeoBuilder['box']>[0],
    s: number,
    y: number,
    wAlong: number,
    h: number,
    depth: number,
    out: number,
    o: Parameters<GeoBuilder['box']>[8],
  ) {
    const [x, yy, z] = this.pt(s, y, out);
    if (this.axis === 'z') b.box(bucket, x, yy, z, wAlong, h, depth, 0, o);
    else b.box(bucket, x, yy, z, depth, h, wAlong, 0, o);
  }
}
