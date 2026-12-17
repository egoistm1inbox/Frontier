import * as THREE from 'three';

/**
 * Material buckets. Each bucket becomes exactly one merged mesh per building,
 * so a 40 storey tower with thousands of parts still costs ~10 draw calls.
 */
export type Bucket =
  | 'concrete'
  | 'glass'
  | 'metal'
  | 'mullion'
  | 'clad'
  | 'rebar'
  | 'pipe'
  | 'interior'
  | 'rubble'
  | 'site'
  | 'plate'
  | 'light'
  | 'ground'
  | 'road'
  | 'vege'
  | 'car'
  | 'water'
  | 'lamp'
  | 'distant';

export interface ElemOpts {
  /** progress (0..1) at which the element is placed / installed */
  cut?: number;
  /** consumed by the material's ruin rule (see materials.ts) */
  fall?: number;
  /** 0..1 random key used for shattering / soot variation */
  seed?: number;
  /** rgb 0xffffff tint, multiplied with the bucket base colour */
  color?: number;
  /** scale-in pivot. 'bottom' grows upward (columns, walls), 'center' for slabs */
  pivot?: 'center' | 'bottom' | 'top';
}

const FLOATS_PER_VERT = 15; // pos3 nrm3 col3 ctr3 cut fall seed

class BucketData {
  pos: Float32Array;
  nrm: Float32Array;
  col: Float32Array;
  ctr: Float32Array;
  cut: Float32Array;
  fall: Float32Array;
  seed: Float32Array;
  n = 0;

  constructor(capacity = 4096) {
    this.pos = new Float32Array(capacity * 3);
    this.nrm = new Float32Array(capacity * 3);
    this.col = new Float32Array(capacity * 3);
    this.ctr = new Float32Array(capacity * 3);
    this.cut = new Float32Array(capacity);
    this.fall = new Float32Array(capacity);
    this.seed = new Float32Array(capacity);
  }

  ensure(extra: number) {
    const need = this.n + extra;
    if (need <= this.cut.length) return;
    let cap = this.cut.length || 4096;
    while (cap < need) cap *= 2;
    const g = (src: Float32Array, stride: number) => {
      const dst = new Float32Array(cap * stride);
      dst.set(src);
      return dst;
    };
    this.pos = g(this.pos, 3);
    this.nrm = g(this.nrm, 3);
    this.col = g(this.col, 3);
    this.ctr = g(this.ctr, 3);
    this.cut = g(this.cut, 1);
    this.fall = g(this.fall, 1);
    this.seed = g(this.seed, 1);
  }

  toGeometry(): THREE.BufferGeometry {
    const n = this.n;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos.slice(0, n * 3), 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(this.nrm.slice(0, n * 3), 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col.slice(0, n * 3), 3));
    geo.setAttribute('aCenter', new THREE.BufferAttribute(this.ctr.slice(0, n * 3), 3));
    geo.setAttribute('aCut', new THREE.BufferAttribute(this.cut.slice(0, n), 1));
    geo.setAttribute('aFall', new THREE.BufferAttribute(this.fall.slice(0, n), 1));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(this.seed.slice(0, n), 1));
    geo.computeBoundingSphere();
    geo.computeBoundingBox();
    return geo;
  }
}

const _c = new THREE.Color();

/**
 * Accumulates flat triangle soup with per-element construction / ruin metadata.
 * Everything is emitted as non-indexed triangles (24 verts per box) which keeps
 * the merge trivially fast and lets the shader collapse whole elements.
 */
export class GeoBuilder {
  private buckets = new Map<Bucket, BucketData>();
  /** optional global seed source for elements added without explicit seed */
  rnd: () => number = Math.random;

  /** diagnostics: boxes authored with a negative extent (they flip their normals) */
  static negativeDims = 0;
  static negativeTrace: string | null = null;
  static noteNegative(sx: number, sy: number, sz: number) {
    GeoBuilder.negativeDims++;
    if (!GeoBuilder.negativeTrace) {
      GeoBuilder.negativeTrace = `${sx.toFixed(2)},${sy.toFixed(2)},${sz.toFixed(2)}\n${new Error().stack ?? ''}`;
    }
  }

  reset() {
    this.buckets.clear();
  }

  has(bucket: Bucket): boolean {
    const b = this.buckets.get(bucket);
    return !!b && b.n > 0;
  }

  usedBuckets(): Bucket[] {
    return [...this.buckets.entries()].filter(([, b]) => b.n > 0).map(([k]) => k);
  }

  get(bucket: Bucket): BucketData {
    let b = this.buckets.get(bucket);
    if (!b) {
      b = new BucketData();
      this.buckets.set(bucket, b);
    }
    return b;
  }

  /** vertex count so far (for budgeting / debug) */
  get vertCount(): number {
    let n = 0;
    for (const b of this.buckets.values()) n += b.n;
    return n;
  }

  build(): Map<Bucket, THREE.BufferGeometry> {
    const out = new Map<Bucket, THREE.BufferGeometry>();
    for (const [key, data] of this.buckets) {
      if (data.n === 0) continue;
      out.set(key, data.toGeometry());
    }
    this.buckets.clear();
    return out;
  }

  private head(bucket: Bucket, count: number, o: ElemOpts, cx: number, cy: number, cz: number) {
    const b = this.get(bucket);
    b.ensure(count);
    _c.setHex(o.color ?? 0xffffff);
    const seed = o.seed ?? this.rnd();
    const cut = o.cut ?? 0;
    const fall = o.fall ?? 2;
    return { b, r: _c.r, g: _c.g, bl: _c.b, seed, cut, fall, cx, cy, cz };
  }

  private vert(
    h: ReturnType<GeoBuilder['head']>,
    x: number,
    y: number,
    z: number,
    nx: number,
    ny: number,
    nz: number,
  ) {
    const b = h.b;
    const i = b.n;
    b.pos[i * 3] = x;
    b.pos[i * 3 + 1] = y;
    b.pos[i * 3 + 2] = z;
    b.nrm[i * 3] = nx;
    b.nrm[i * 3 + 1] = ny;
    b.nrm[i * 3 + 2] = nz;
    b.col[i * 3] = h.r;
    b.col[i * 3 + 1] = h.g;
    b.col[i * 3 + 2] = h.bl;
    b.ctr[i * 3] = h.cx;
    b.ctr[i * 3 + 1] = h.cy;
    b.ctr[i * 3 + 2] = h.cz;
    b.cut[i] = h.cut;
    b.fall[i] = h.fall;
    b.seed[i] = h.seed;
    b.n++;
  }

  private tri(
    h: ReturnType<GeoBuilder['head']>,
    a: number[],
    b: number[],
    c: number[],
    n: number[],
  ) {
    // wind counter-clockwise when seen from outside, matching three's own
    // primitives (winding normal == stored normal == outward)
    this.vert(h, a[0], a[1], a[2], n[0], n[1], n[2]);
    this.vert(h, c[0], c[1], c[2], n[0], n[1], n[2]);
    this.vert(h, b[0], b[1], b[2], n[0], n[1], n[2]);
  }

  private quad(
    h: ReturnType<GeoBuilder['head']>,
    a: number[],
    b: number[],
    c: number[],
    d: number[],
    n: number[],
  ) {
    this.tri(h, a, b, c, n);
    this.tri(h, a, c, d, n);
  }

  /**
   * Axis aligned (optionally Y-rotated) box.
   * x,y,z is the centre unless pivot is 'bottom'/'top' (then y is that edge).
   */
  box(
    bucket: Bucket,
    x: number,
    y: number,
    z: number,
    sx: number,
    sy: number,
    sz: number,
    ry = 0,
    o: ElemOpts = {},
  ) {
    // negative extents would flip the winding and face the normals inwards
    if (sx < 0 || sy < 0 || sz < 0) GeoBuilder.noteNegative(sx, sy, sz);
    const ax = Math.abs(sx);
    const ay = Math.abs(sy);
    const az = Math.abs(sz);
    const hy = ay / 2;
    const cy = o.pivot === 'bottom' ? y + hy : o.pivot === 'top' ? y - hy : y;
    const h = this.head(bucket, 36, o, x, cy, z);
    const c = Math.cos(ry);
    const s = Math.sin(ry);
    const hx = ax / 2;
    const hz = az / 2;
    // local corners
    const P = [
      [-hx, -hy, -hz],
      [hx, -hy, -hz],
      [hx, hy, -hz],
      [-hx, hy, -hz],
      [-hx, -hy, hz],
      [hx, -hy, hz],
      [hx, hy, hz],
      [-hx, hy, hz],
    ];
    const N = [
      [0, 0, -1],
      [0, 0, 1],
      [-1, 0, 0],
      [1, 0, 0],
      [0, 1, 0],
      [0, -1, 0],
    ];
    const rot = (p: number[]) => [x + p[0] * c + p[2] * s, cy + p[1], z - p[0] * s + p[2] * c];
    const rn = (n: number[]) => [n[0] * c + n[2] * s, n[1], -n[0] * s + n[2] * c];
    const faces = [
      [0, 1, 2, 3, 0],
      [5, 4, 7, 6, 1],
      [4, 0, 3, 7, 2],
      [1, 5, 6, 2, 3],
      [3, 2, 6, 7, 4],
      [4, 5, 1, 0, 5],
    ];
    for (const f of faces) {
      const nn = rn(N[f[4]]);
      this.quad(h, rot(P[f[0]]), rot(P[f[1]]), rot(P[f[2]]), rot(P[f[3]]), nn);
    }
  }

  /** Flat quad from four explicit corners (double sided normals are caller's job). */
  quadRaw(bucket: Bucket, pts: number[][], normal: number[], o: ElemOpts = {}) {
    const cx = (pts[0][0] + pts[1][0] + pts[2][0] + pts[3][0]) / 4;
    const cy = (pts[0][1] + pts[1][1] + pts[2][1] + pts[3][1]) / 4;
    const cz = (pts[0][2] + pts[1][2] + pts[2][2] + pts[3][2]) / 4;
    const h = this.head(bucket, 6, o, cx, cy, cz);
    this.quad(h, pts[0], pts[1], pts[2], pts[3], normal);
    // back face so thin panels are visible from inside the building
    this.quad(h, pts[3], pts[2], pts[1], pts[0], [-normal[0], -normal[1], -normal[2]]);
  }

  /** Vertical panel centred at x,y,z facing +X/-X/+Z/-Z. */
  panel(
    bucket: Bucket,
    x: number,
    y: number,
    z: number,
    width: number,
    height: number,
    facing: 'px' | 'nx' | 'pz' | 'nz',
    o: ElemOpts = {},
  ) {
    const hw = width / 2;
    const hh = height / 2;
    const y0 = y - hh;
    const y1 = y + hh;
    let pts: number[][];
    let n: number[];
    if (facing === 'pz') {
      pts = [
        [x - hw, y0, z],
        [x + hw, y0, z],
        [x + hw, y1, z],
        [x - hw, y1, z],
      ];
      n = [0, 0, 1];
    } else if (facing === 'nz') {
      pts = [
        [x + hw, y0, z],
        [x - hw, y0, z],
        [x - hw, y1, z],
        [x + hw, y1, z],
      ];
      n = [0, 0, -1];
    } else if (facing === 'px') {
      pts = [
        [x, y0, z + hw],
        [x, y0, z - hw],
        [x, y1, z - hw],
        [x, y1, z + hw],
      ];
      n = [1, 0, 0];
    } else {
      pts = [
        [x, y0, z - hw],
        [x, y0, z + hw],
        [x, y1, z + hw],
        [x, y1, z - hw],
      ];
      n = [-1, 0, 0];
    }
    this.quadRaw(bucket, pts, n, o);
  }

  /** Single sided vertical panel (cheaper glass, viewed from outside). */
  panelOne(
    bucket: Bucket,
    x: number,
    y: number,
    z: number,
    width: number,
    height: number,
    facing: 'px' | 'nx' | 'pz' | 'nz',
    o: ElemOpts = {},
  ) {
    const hw = width / 2;
    const hh = height / 2;
    const y0 = y - hh;
    const y1 = y + hh;
    let pts: number[][];
    let n: number[];
    if (facing === 'pz') {
      pts = [[x - hw, y0, z], [x + hw, y0, z], [x + hw, y1, z], [x - hw, y1, z]];
      n = [0, 0, 1];
    } else if (facing === 'nz') {
      pts = [[x + hw, y0, z], [x - hw, y0, z], [x - hw, y1, z], [x + hw, y1, z]];
      n = [0, 0, -1];
    } else if (facing === 'px') {
      pts = [[x, y0, z + hw], [x, y0, z - hw], [x, y1, z - hw], [x, y1, z + hw]];
      n = [1, 0, 0];
    } else {
      pts = [[x, y0, z - hw], [x, y0, z + hw], [x, y1, z + hw], [x, y1, z - hw]];
      n = [-1, 0, 0];
    }
    const h = this.head(bucket, 6, o, x, y, z);
    // reverse the winding: three's front faces are clockwise seen from outside
    this.quad(h, pts[3], pts[2], pts[1], pts[0], n);
  }

  /** Vertical cylinder (no top/bottom caps by default). y is the centre. */
  cyl(
    bucket: Bucket,
    x: number,
    y: number,
    z: number,
    rBottom: number,
    rTop: number,
    height: number,
    sides = 6,
    o: ElemOpts & { caps?: boolean } = {},
  ) {
    const hy = height / 2;
    const cy = o.pivot === 'bottom' ? y + hy : o.pivot === 'top' ? y - hy : y;
    const h = this.head(bucket, sides * 6 + (o.caps ? sides * 6 : 0), o, x, cy, z);
    for (let i = 0; i < sides; i++) {
      const a0 = (i / sides) * Math.PI * 2;
      const a1 = ((i + 1) / sides) * Math.PI * 2;
      const c0 = Math.cos(a0);
      const s0 = Math.sin(a0);
      const c1 = Math.cos(a1);
      const s1 = Math.sin(a1);
      const p0 = [x + c0 * rBottom, cy - hy, z + s0 * rBottom];
      const p1 = [x + c1 * rBottom, cy - hy, z + s1 * rBottom];
      const p2 = [x + c1 * rTop, cy + hy, z + s1 * rTop];
      const p3 = [x + c0 * rTop, cy + hy, z + s0 * rTop];
      const nx = c0 + c1;
      const nz = s0 + s1;
      const nl = Math.hypot(nx, nz) || 1;
      this.quad(h, p0, p1, p2, p3, [nx / nl, 0, nz / nl]);
      if (o.caps) {
        this.tri(h, [x, cy - hy, z], p1, p0, [0, -1, 0]);
        this.tri(h, [x, cy + hy, z], p3, p2, [0, 1, 0]);
      }
    }
  }

  /**
   * Vertical reinforcement bar as two crossed double sided quads (24 verts).
   * Cheap enough to cage every column, visible from any direction.
   */
  bar(
    bucket: Bucket,
    x: number,
    yBottom: number,
    z: number,
    width: number,
    height: number,
    angle: number,
    o: ElemOpts = {},
  ) {
    const h = this.head(bucket, 24, o, x, yBottom + height / 2, z);
    for (const a of [angle, angle + Math.PI / 2]) {
      const c = Math.cos(a);
      const s = Math.sin(a);
      const dx = (c * width) / 2;
      const dz = (s * width) / 2;
      const nx = -s;
      const nz = c;
      const p0 = [x - dx, yBottom, z - dz];
      const p1 = [x + dx, yBottom, z + dz];
      const p2 = [x + dx, yBottom + height, z + dz];
      const p3 = [x - dx, yBottom + height, z - dz];
      this.quad(h, p0, p1, p2, p3, [nx, 0, nz]);
      this.quad(h, p3, p2, p1, p0, [-nx, 0, -nz]);
    }
  }

  /** Horizontal disc (street lights, fans, helipads). */
  disc(
    bucket: Bucket,
    x: number,
    y: number,
    z: number,
    radius: number,
    sides = 8,
    o: ElemOpts = {},
    facingUp = true,
  ) {
    const h = this.head(bucket, sides * 3, o, x, y, z);
    for (let i = 0; i < sides; i++) {
      const a0 = (i / sides) * Math.PI * 2;
      const a1 = ((i + 1) / sides) * Math.PI * 2;
      const p0 = [x + Math.cos(a0) * radius, y, z + Math.sin(a0) * radius];
      const p1 = [x + Math.cos(a1) * radius, y, z + Math.sin(a1) * radius];
      const n = [0, facingUp ? 1 : -1, 0];
      if (facingUp) this.tri(h, [x, y, z], p0, p1, n);
      else this.tri(h, [x, y, z], p1, p0, n);
    }
  }
}
