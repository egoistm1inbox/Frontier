import * as THREE from 'three';

/**
 * Geometry accumulator. Everything is flat triangle soup with per-vertex
 * construction metadata so a whole tower, its scaffold and its crane can be
 * animated from a handful of uniforms.
 */
export type Bucket =
  | 'concrete'
  | 'steel'
  | 'glass'
  | 'clad'
  | 'timber'
  | 'net'
  | 'crane'
  | 'ground'
  | 'asphalt'
  | 'site'
  | 'rubble'
  | 'light';

export interface ElemOpts {
  /** progress at which the element appears (0..1) */
  cut?: number;
  /** ruin threshold (unused by the simple rules, kept for debris) */
  fall?: number;
  seed?: number;
  color?: number;
  /** 'bottom' grows the element upward from y */
  pivot?: 'center' | 'bottom';
}

type Vec3 = [number, number, number];

const STRIDE = 15;

class BucketData {
  pos: Float32Array;
  nrm: Float32Array;
  col: Float32Array;
  uvs: Float32Array;
  ctr: Float32Array;
  cut: Float32Array;
  fall: Float32Array;
  seed: Float32Array;
  n = 0;
  constructor(cap = 8192) {
    this.pos = new Float32Array(cap * 3);
    this.nrm = new Float32Array(cap * 3);
    this.col = new Float32Array(cap * 3);
    this.uvs = new Float32Array(cap * 2);
    this.ctr = new Float32Array(cap * 3);
    this.cut = new Float32Array(cap);
    this.fall = new Float32Array(cap);
    this.seed = new Float32Array(cap);
  }
  ensure(extra: number) {
    const need = this.n + extra;
    if (need <= this.cut.length) return;
    let cap = this.cut.length || 8192;
    while (cap < need) cap *= 2;
    const grow = (src: Float32Array, stride: number) => {
      const dst = new Float32Array(cap * stride);
      dst.set(src);
      return dst;
    };
    this.pos = grow(this.pos, 3);
    this.nrm = grow(this.nrm, 3);
    this.col = grow(this.col, 3);
    this.uvs = grow(this.uvs, 2);
    this.ctr = grow(this.ctr, 3);
    this.cut = grow(this.cut, 1);
    this.fall = grow(this.fall, 1);
    this.seed = grow(this.seed, 1);
  }
  geometry(): THREE.BufferGeometry {
    const n = this.n;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos.slice(0, n * 3), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(this.nrm.slice(0, n * 3), 3));
    g.setAttribute('color', new THREE.BufferAttribute(this.col.slice(0, n * 3), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(this.uvs.slice(0, n * 2), 2));
    g.setAttribute('aCenter', new THREE.BufferAttribute(this.ctr.slice(0, n * 3), 3));
    g.setAttribute('aCut', new THREE.BufferAttribute(this.cut.slice(0, n), 1));
    g.setAttribute('aFall', new THREE.BufferAttribute(this.fall.slice(0, n), 1));
    g.setAttribute('aSeed', new THREE.BufferAttribute(this.seed.slice(0, n), 1));
    g.computeBoundingSphere();
    return g;
  }
}

const tmpColor = new THREE.Color();

export class Geo {
  private buckets = new Map<Bucket, BucketData>();
  rnd: () => number = Math.random;

  private get(bucket: Bucket) {
    let b = this.buckets.get(bucket);
    if (!b) {
      b = new BucketData();
      this.buckets.set(bucket, b);
    }
    return b;
  }

  get vertCount() {
    let n = 0;
    for (const b of this.buckets.values()) n += b.n;
    return n;
  }

  build(): Map<Bucket, THREE.BufferGeometry> {
    const out = new Map<Bucket, THREE.BufferGeometry>();
    for (const [k, d] of this.buckets) if (d.n) out.set(k, d.geometry());
    return out;
  }

  private head(bucket: Bucket, count: number, o: ElemOpts, c: Vec3) {
    const b = this.get(bucket);
    b.ensure(count);
    tmpColor.setHex(o.color ?? 0xffffff);
    return {
      b,
      r: tmpColor.r,
      g: tmpColor.g,
      bl: tmpColor.b,
      cut: o.cut ?? 0,
      fall: o.fall ?? 2,
      seed: o.seed ?? this.rnd(),
      cx: c[0],
      cy: c[1],
      cz: c[2],
    };
  }

  private v(
    h: ReturnType<Geo['head']>,
    p: Vec3,
    n: Vec3,
  ) {
    const b = h.b;
    const i = b.n++;
    b.pos[i * 3] = p[0];
    b.pos[i * 3 + 1] = p[1];
    b.pos[i * 3 + 2] = p[2];
    b.nrm[i * 3] = n[0];
    b.nrm[i * 3 + 1] = n[1];
    b.nrm[i * 3 + 2] = n[2];
    b.uvs[i * 2] = Math.abs(n[1]) > 0.7 ? p[0] : Math.abs(n[0]) > 0.7 ? p[2] : p[0];
    b.uvs[i * 2 + 1] = Math.abs(n[1]) > 0.7 ? p[2] : p[1];
    b.col[i * 3] = h.r;
    b.col[i * 3 + 1] = h.g;
    b.col[i * 3 + 2] = h.bl;
    b.ctr[i * 3] = h.cx;
    b.ctr[i * 3 + 1] = h.cy;
    b.ctr[i * 3 + 2] = h.cz;
    b.cut[i] = h.cut;
    b.fall[i] = h.fall;
    b.seed[i] = h.seed;
  }

  /** Quad with the winding forced to agree with the supplied outward normal. */
  quad(h: ReturnType<Geo['head']>, a: Vec3, b: Vec3, c: Vec3, d: Vec3, n: Vec3) {
    const ux = b[0] - a[0];
    const uy = b[1] - a[1];
    const uz = b[2] - a[2];
    const vx = c[0] - a[0];
    const vy = c[1] - a[1];
    const vz = c[2] - a[2];
    const cx = uy * vz - uz * vy;
    const cy = uz * vx - ux * vz;
    const cz = ux * vy - uy * vx;
    const flip = cx * n[0] + cy * n[1] + cz * n[2] < 0;
    if (flip) {
      this.v(h, a, n);
      this.v(h, d, n);
      this.v(h, c, n);
      this.v(h, a, n);
      this.v(h, c, n);
      this.v(h, b, n);
    } else {
      this.v(h, a, n);
      this.v(h, b, n);
      this.v(h, c, n);
      this.v(h, a, n);
      this.v(h, c, n);
      this.v(h, d, n);
    }
  }

  /** Axis aligned box centred on (x,y,z); `ry` rotates about Y. */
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
    const hx = Math.abs(sx) / 2;
    const hy = Math.abs(sy) / 2;
    const hz = Math.abs(sz) / 2;
    const bottom = o.pivot === 'bottom';
    const cy = bottom ? y + hy : y;
    const h = this.head(bucket, 36, o, [x, bottom ? y : cy, z]);
    const cs = Math.cos(ry);
    const sn = Math.sin(ry);
    const P = (px: number, py: number, pz: number): Vec3 => [
      x + px * cs + pz * sn,
      cy + py,
      z - px * sn + pz * cs,
    ];
    const N = (nx: number, ny: number, nz: number): Vec3 => [nx * cs + nz * sn, ny, -nx * sn + nz * cs];
    // +Z, -Z, +X, -X, +Y, -Y
    this.quad(h, P(-hx, -hy, hz), P(hx, -hy, hz), P(hx, hy, hz), P(-hx, hy, hz), N(0, 0, 1));
    this.quad(h, P(hx, -hy, -hz), P(-hx, -hy, -hz), P(-hx, hy, -hz), P(hx, hy, -hz), N(0, 0, -1));
    this.quad(h, P(hx, -hy, hz), P(hx, -hy, -hz), P(hx, hy, -hz), P(hx, hy, hz), N(1, 0, 0));
    this.quad(h, P(-hx, -hy, -hz), P(-hx, -hy, hz), P(-hx, hy, hz), P(-hx, hy, -hz), N(-1, 0, 0));
    this.quad(h, P(-hx, hy, hz), P(hx, hy, hz), P(hx, hy, -hz), P(-hx, hy, -hz), N(0, 1, 0));
    this.quad(h, P(-hx, -hy, -hz), P(hx, -hy, -hz), P(hx, -hy, hz), P(-hx, -hy, hz), N(0, -1, 0));
  }

  /**
   * Free-oriented slab: centre point plus half-extent vectors `u` and `v`.
   * Used for sheared floor plates, fallen facade panels and rubble.
   */
  plate3(bucket: Bucket, c: Vec3, u: Vec3, v: Vec3, thick: number, o: ElemOpts = {}) {
    const nRaw: Vec3 = [
      u[1] * v[2] - u[2] * v[1],
      u[2] * v[0] - u[0] * v[2],
      u[0] * v[1] - u[1] * v[0],
    ];
    const nl = Math.hypot(nRaw[0], nRaw[1], nRaw[2]) || 1;
    const n: Vec3 = [nRaw[0] / nl, nRaw[1] / nl, nRaw[2] / nl];
    const t = Math.abs(thick) / 2;
    const h = this.head(bucket, 36, o, [c[0], c[1], c[2]]);
    const P = (a: number, b: number, s: number): Vec3 => [
      c[0] + u[0] * a + v[0] * b + n[0] * s,
      c[1] + u[1] * a + v[1] * b + n[1] * s,
      c[2] + u[2] * a + v[2] * b + n[2] * s,
    ];
    this.quad(h, P(-1, -1, t), P(1, -1, t), P(1, 1, t), P(-1, 1, t), n);
    this.quad(h, P(1, -1, -t), P(-1, -1, -t), P(-1, 1, -t), P(1, 1, -t), [-n[0], -n[1], -n[2]]);
    const sides: [Vec3, Vec3, Vec3, Vec3, Vec3][] = [
      [P(1, -1, t), P(1, 1, t), P(1, 1, -t), P(1, -1, -t), [u[0], u[1], u[2]]],
      [P(-1, 1, t), P(-1, -1, t), P(-1, -1, -t), P(-1, 1, -t), [-u[0], -u[1], -u[2]]],
      [P(1, 1, t), P(-1, 1, t), P(-1, 1, -t), P(1, 1, -t), [v[0], v[1], v[2]]],
      [P(-1, -1, t), P(1, -1, t), P(1, -1, -t), P(-1, -1, -t), [-v[0], -v[1], -v[2]]],
    ];
    for (const [p0, p1, p2, p3, nrm] of sides) {
      this.quad(h, p0, p1, p2, p3, nrm);
    }
  }

  /**
   * Square-section member between two arbitrary points — scaffold tubes,
   * crane lattice, bracing. This is what makes the frames read as real steel
   * instead of stacked boxes.
   */
  beam(bucket: Bucket, a: Vec3, b: Vec3, size: number, o: ElemOpts = {}) {
    const ux = b[0] - a[0];
    const uy = b[1] - a[1];
    const uz = b[2] - a[2];
    const len = Math.hypot(ux, uy, uz);
    if (len < 1e-5) return;
    const u: Vec3 = [ux / len, uy / len, uz / len];
    const helper: Vec3 = Math.abs(u[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    let v: Vec3 = [
      u[1] * helper[2] - u[2] * helper[1],
      u[2] * helper[0] - u[0] * helper[2],
      u[0] * helper[1] - u[1] * helper[0],
    ];
    const vl = Math.hypot(v[0], v[1], v[2]) || 1;
    v = [v[0] / vl, v[1] / vl, v[2] / vl];
    const w: Vec3 = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const r = Math.abs(size) / 2;
    const base: Vec3 = o.pivot === 'bottom' ? a : [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
    const h = this.head(bucket, 36, o, base);
    const corner = (p: Vec3, sv: number, sw: number): Vec3 => [
      p[0] + (v[0] * sv + w[0] * sw) * r,
      p[1] + (v[1] * sv + w[1] * sw) * r,
      p[2] + (v[2] * sv + w[2] * sw) * r,
    ];
    // four side faces, each spanning one edge and 90 degrees around
    for (const [sv, sw, nsv, nsw] of [
      [1, 1, -1, 1],
      [-1, 1, -1, -1],
      [-1, -1, 1, -1],
      [1, -1, 1, 1],
    ] as const) {
      const n: Vec3 = [
        v[0] * sv + w[0] * sw,
        v[1] * sv + w[1] * sw,
        v[2] * sv + w[2] * sw,
      ];
      const nl = Math.hypot(n[0], n[1], n[2]) || 1;
      const nn: Vec3 = [n[0] / nl, n[1] / nl, n[2] / nl];
      this.quad(h, corner(a, sv, sw), corner(b, sv, sw), corner(b, nsv, nsw), corner(a, nsv, nsw), nn);
    }
    // end caps
    this.quad(
      h,
      corner(a, 1, 1),
      corner(a, -1, 1),
      corner(a, -1, -1),
      corner(a, 1, -1),
      [-u[0], -u[1], -u[2]],
    );
    this.quad(h, corner(b, 1, 1), corner(b, -1, 1), corner(b, -1, -1), corner(b, 1, -1), u);
  }

  /** Single-sided vertical panel facing a cardinal direction. */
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
    const h = this.head(bucket, 6, o, [x, y, z]);
    if (facing === 'pz') this.quad(h, [x - hw, y0, z], [x + hw, y0, z], [x + hw, y1, z], [x - hw, y1, z], [0, 0, 1]);
    else if (facing === 'nz') this.quad(h, [x + hw, y0, z], [x - hw, y0, z], [x - hw, y1, z], [x + hw, y1, z], [0, 0, -1]);
    else if (facing === 'px') this.quad(h, [x, y0, z + hw], [x, y0, z - hw], [x, y1, z - hw], [x, y1, z + hw], [1, 0, 0]);
    else this.quad(h, [x, y0, z - hw], [x, y0, z + hw], [x, y1, z + hw], [x, y1, z - hw], [-1, 0, 0]);
  }

  /** Horizontal quad (decks, plates, ground). */
  plate(bucket: Bucket, x: number, y: number, z: number, sx: number, sz: number, o: ElemOpts = {}, up = true) {
    const hx = sx / 2;
    const hz = sz / 2;
    const h = this.head(bucket, 6, o, [x, y, z]);
    const n: Vec3 = up ? [0, 1, 0] : [0, -1, 0];
    this.quad(h, [x - hx, y, z - hz], [x + hx, y, z - hz], [x + hx, y, z + hz], [x - hx, y, z + hz], n);
  }

  /** Vertical cylinder (pipes, columns, drums). */
  cyl(
    bucket: Bucket,
    x: number,
    y: number,
    z: number,
    r: number,
    height: number,
    sides = 8,
    o: ElemOpts & { rTop?: number; caps?: boolean } = {},
  ) {
    const rr = o.rTop ?? r;
    const hh = height / 2;
    const bottom = o.pivot === 'bottom';
    const cy = bottom ? y + hh : y;
    const h = this.head(bucket, sides * 6, o, [x, bottom ? y : cy, z]);
    for (let i = 0; i < sides; i++) {
      const a0 = (i / sides) * Math.PI * 2;
      const a1 = ((i + 1) / sides) * Math.PI * 2;
      const c0: Vec3 = [x + Math.cos(a0) * r, cy - hh, z + Math.sin(a0) * r];
      const c1: Vec3 = [x + Math.cos(a1) * r, cy - hh, z + Math.sin(a1) * r];
      const c2: Vec3 = [x + Math.cos(a1) * rr, cy + hh, z + Math.sin(a1) * rr];
      const c3: Vec3 = [x + Math.cos(a0) * rr, cy + hh, z + Math.sin(a0) * rr];
      const mid = (a0 + a1) / 2;
      this.quad(h, c0, c1, c2, c3, [Math.cos(mid), 0, Math.sin(mid)]);
    }
    if (o.caps) {
      for (let i = 0; i < sides; i++) {
        const a0 = (i / sides) * Math.PI * 2;
        const a1 = ((i + 1) / sides) * Math.PI * 2;
        this.quad(
          h,
          [x, cy - hh, z],
          [x + Math.cos(a0) * r, cy - hh, z + Math.sin(a0) * r],
          [x + Math.cos(a1) * r, cy - hh, z + Math.sin(a1) * r],
          [x, cy - hh, z],
          [0, -1, 0],
        );
        this.quad(
          h,
          [x, cy + hh, z],
          [x + Math.cos(a0) * rr, cy + hh, z + Math.sin(a0) * rr],
          [x + Math.cos(a1) * rr, cy + hh, z + Math.sin(a1) * rr],
          [x, cy + hh, z],
          [0, 1, 0],
        );
      }
    }
  }
}

export const STRIDE_FLOATS = STRIDE;
