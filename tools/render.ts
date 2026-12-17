/**
 * QA harness: builds the real City with the real geometry code, then rasterises
 * it on the CPU (including the construction / ruin vertex rules) so the
 * composition can be checked without a browser.
 *
 * usage: node /tmp/render.mjs <seed> <mode> <progress> <ruin> <out.png> [cam]
 */
import * as THREE from 'three';
import { deflateSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';
import { City } from '../src/city/city';

const [seedArg, modeArg, progressArg, ruinArg, outArg, camArg] = process.argv.slice(2);
const seed = Number(seedArg || 12345);
const mode = modeArg || 'build';
const progress = Number(progressArg ?? 0.3);
const ruin = Number(ruinArg ?? 0);
const out = outArg || '/tmp/out.png';
const camName = camArg || 'aerial';

const ruinMode = mode === 'ruined';
const shakeAsh = Math.min(0.6, ruin * 0.6);

const W = 1400;
const H = 860;

const city = new City(seed);
city.group.updateMatrixWorld(true);
city.setProgress(mode === 'complete' || mode === 'ruined' || mode === 'xray' ? 1 : progress);
city.setRuin(mode === 'ruined' ? ruin : 0);

const cams: Record<string, [number, number, number, number, number, number]> = {
  aerial: [230, 175, 300, 0, 24, 0],
  low: [120, 12, 190, 0, 34, 0],
  street: [42, 6, 110, 0, 24, 0],
  focus: [80, 60, 110, 0, 55, 0],
  west: [-260, 120, 40, 0, 40, 0],
};
let [cx, cy, cz, tx, ty, tz] = cams[camName] || cams.aerial;
// bldN frames building N's street front for close inspection
const bm = /^bld(\d+)/.exec(camName);
if (bm) {
  const inst = city.buildings[Number(bm[1])];
  if (inst) {
    const sp = inst.spec as unknown as { x: number; z: number; lot: { w: number; d: number } };
    const half = sp.lot.w * 0.5;
    cx = sp.x + half + 13;
    cz = sp.z + half + 11;
    cy = camName.endsWith('eye') ? 1.7 : 3.2;
    tx = sp.x + half * 0.25;
    ty = camName.endsWith('eye') ? 2.4 : 4.6;
    tz = sp.z + half * 0.3;
  }
}

const cam = new THREE.PerspectiveCamera(48, W / H, 0.6, 4000);
cam.position.set(cx, cy, cz);
cam.lookAt(tx, ty, tz);
cam.updateMatrixWorld(true);

const viewProj = new THREE.Matrix4().multiplyMatrices(
  cam.projectionMatrix,
  cam.matrixWorldInverse,
);

// ---- element visibility emulation (mirrors materials.ts) ----
type Rule = 'SHEAR' | 'SHATTER' | 'RUBBLE' | 'SITE' | 'CRANE' | 'LIGHT' | 'PLATE' | 'REBAR' | 'NONE';
const RULE: Record<string, Rule> = {
  concrete: 'SHEAR',
  metal: 'SHEAR',
  glass: 'SHATTER',
  clad: 'SHATTER',
  mullion: 'SHATTER',
  interior: 'SHATTER',
  rebar: 'REBAR',
  pipe: 'NONE',
  rubble: 'RUBBLE',
  site: 'SITE',
  plate: 'PLATE',
  mast: 'CRANE',
  jib: 'CRANE',
  rubble: 'RUBBLE',
  'city-rubble': 'RUBBLE',
  light: 'LIGHT',
};
const TRANSPARENT = new Set(['glass']);
const LIGHT_BUCKETS = new Set(['light']);

const camPos = new THREE.Vector3(cx, cy, cz);

interface Tri {
  a: THREE.Vector3;
  b: THREE.Vector3;
  c: THREE.Vector3;
  col: [number, number, number];
  alpha: number;
  depth: number;
  bucket: string;
}

const tris: Tri[] = [];
let skipped = 0;
let total = 0;

function visible(bucket: string, uniforms: any, at: THREE.Vector3, seedV: number, cut: number, fall: number) {
  const rule = RULE[bucket] ?? 'NONE';
  const p = uniforms.uProgress.value;
  const r = uniforms.uRuin.value;
  const shearY = uniforms.uShearY.value;
  const topY = uniforms.uTopY.value;
  const anim = uniforms.uAnim.value;
  const night = 0.0;
  const hFrac = Math.min(Math.max(at.y / Math.max(topY, 1), 0), 1.7);
  let vCut = smoothstep(cut, cut + anim, p);
  if ((rule === 'SHEAR' || rule === 'SHATTER' || rule === 'NONE' || rule === 'LIGHT') && r > 0.012) {
    const shearLocal = shearY + at.x * 0.17 + at.z * 0.1 + (seedV - 0.5) * 6.5;
    if (at.y > shearLocal) vCut = 0;
    if (rule === 'SHEAR') {
      const bite = r * smoothstep(0.18, 1.0, hFrac) * 0.3;
      if (frac(seedV * 7.31) < bite * 0.55) vCut = 0;
    }
  }
  if (rule === 'SHATTER') {
    const breakP = r * (0.34 + 0.46 * hFrac);
    if (seedV < breakP) vCut = 0;
  }
  if (rule === 'RUBBLE') vCut = smoothstep(fall, fall + 0.16, r);
  if (rule === 'PLATE') vCut = Math.max(p >= fall ? 1 : 0, p <= 0.002 ? 1 : 0);
  if (rule === 'REBAR') {
    const atFront = cut <= p + 0.1 && p < 0.999 ? 1 : 0;
    const tornOpen = r > 0.012 ? 1 : 0;
    if (!atFront && !tornOpen) vCut = 0;
    if (r > 0.012) {
      const over = at.y - shearY;
      if (over > 4 + seedV * 9) vCut = 0;
      if (seedV < r * 0.32) vCut = 0;
    }
  }
  if (rule === 'SITE' && (p > fall || p < 0.002 || r > 0.02)) vCut = 0;
  if (rule === 'CRANE' && (p > fall || r > 0.02)) vCut = 0;
  if (rule === 'LIGHT') {
    const n = Math.max(0, (night - (fall - 0.1)) / 0.2);
    vCut = Math.min(vCut, Math.min(1, n));
    if (seedV < r * 0.5) vCut = 0;
    if (vCut <= 0.01) return false;
  }
  return vCut > 0.02;
}

function frac(x: number) {
  return x - Math.floor(x);
}

function smoothstep(a: number, b: number, x: number) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a || 1e-5)));
  return t * t * (3 - 2 * t);
}

const matWorld = new THREE.Matrix4();
const pA = new THREE.Vector3();
const pB = new THREE.Vector3();
const pC = new THREE.Vector3();
const cen = new THREE.Vector3();
const ab = new THREE.Vector3();
const ac = new THREE.Vector3();
const nrm = new THREE.Vector3();
const lightDir = new THREE.Vector3(0.5, 0.82, 0.32).normalize();

city.group.traverse((obj) => {
  const mesh = obj as THREE.Mesh;
  if (!(mesh as any).isMesh || !mesh.geometry) return;
  const geo = mesh.geometry as THREE.BufferGeometry;
  const pos = geo.getAttribute('position');
  if (!pos) return;
  const col = geo.getAttribute('color');
  const cutA = geo.getAttribute('aCut');
  const fallA = geo.getAttribute('aFall');
  const seedA = geo.getAttribute('aSeed');
  const ctrA = geo.getAttribute('aCenter');
  if (!cutA) return; // city-level static geometry: handled separately

  const mat = mesh.material as THREE.MeshStandardMaterial;
  const bucket = mesh.name.split('-').pop()!;
  const uniforms = (mesh as any).userData.uniforms ?? null;
  const isBuilding = !!uniforms;
  const mcol = mat.color ? [mat.color.r, mat.color.g, mat.color.b] : [1, 1, 1];

  for (let i = 0; i < pos.count; i += 3) {
    total++;
    if (isBuilding) {
      if (!ctrA) continue;
      cen.fromBufferAttribute(ctrA, i);
      if (!visible(bucket, uniforms, cen, seedA.getX(i), cutA.getX(i), fallA.getX(i))) {
        skipped++;
        continue;
      }
    }
    pA.fromBufferAttribute(pos, i);
    pB.fromBufferAttribute(pos, i + 1);
    pC.fromBufferAttribute(pos, i + 2);
    pA.applyMatrix4(mesh.matrixWorld);
    pB.applyMatrix4(mesh.matrixWorld);
    pC.applyMatrix4(mesh.matrixWorld);
    ab.subVectors(pB, pA);
    ac.subVectors(pC, pA);
    nrm.crossVectors(ab, ac).normalize();
    const shade = 0.34 + 0.66 * Math.abs(nrm.dot(lightDir));
    const cr = col ? col.getX(i) : 1;
    const cg = col ? col.getY(i) : 1;
    const cb = col ? col.getZ(i) : 1;
    const alpha = TRANSPARENT.has(bucket) ? 0.74 : 1;
    const litUp = LIGHT_BUCKETS.has(bucket) ? 0.0 : 1;
    tris.push({
      a: pA.clone(),
      b: pB.clone(),
      c: pC.clone(),
      col: [
        cr * mcol[0] * shade * (litUp ? 1 : 0.4),
        cg * mcol[1] * shade * (litUp ? 1 : 0.4),
        cb * mcol[2] * shade * (litUp ? 1 : 0.4),
      ],
      alpha,
      depth: 0,
      bucket,
    });
  }
});

// city-level static meshes (no aCut): add them too
city.group.traverse((obj) => {
  const mesh = obj as THREE.Mesh;
  if (!(mesh as any).isMesh || !mesh.geometry) return;
  const geo = mesh.geometry as THREE.BufferGeometry;
  const pos = geo.getAttribute('position');
  const col = geo.getAttribute('color');
  if (!pos || geo.getAttribute('aCut')) return;
  const mat = mesh.material as THREE.MeshStandardMaterial & { isMeshBasicMaterial?: boolean };
  const bucket = mesh.name.split('-').pop()!;
  const isGlass = bucket === 'glass' || bucket === 'water';
  const mcol = mat.color ? [mat.color.r, mat.color.g, mat.color.b] : [1, 1, 1];
  for (let i = 0; i < pos.count; i += 3) {
    pA.fromBufferAttribute(pos, i);
    pB.fromBufferAttribute(pos, i + 1);
    pC.fromBufferAttribute(pos, i + 2);
    pA.applyMatrix4(mesh.matrixWorld);
    pB.applyMatrix4(mesh.matrixWorld);
    pC.applyMatrix4(mesh.matrixWorld);
    ab.subVectors(pB, pA);
    ac.subVectors(pC, pA);
    nrm.crossVectors(ab, ac).normalize();
    const shade = 0.34 + 0.66 * Math.abs(nrm.dot(lightDir));
    const cr = col ? col.getX(i) : 1;
    const cg = col ? col.getY(i) : 1;
    const cb = col ? col.getZ(i) : 1;
    tris.push({
      a: pA.clone(),
      b: pB.clone(),
      c: pC.clone(),
      col: [cr * mcol[0] * shade, cg * mcol[1] * shade, cb * mcol[2] * shade],
      alpha: isGlass ? 0.85 : 1,
      depth: 0,
      bucket,
    });
  }
});

// ---- raster ----
const zbuf = new Float32Array(W * H).fill(0);
const color = new Float32Array(W * H * 3);
const dist = new Float32Array(W * H);
for (let y = 0; y < H; y++) {
  const t = y / H;
  for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 3;
    const sky = 0.55 + 0.4 * (1 - t);
    if (ruinMode) {
      color[i] = 0.30 * sky + 0.16;
      color[i + 1] = 0.26 * sky + 0.14;
      color[i + 2] = 0.22 * sky + 0.12;
    } else {
      color[i] = 0.52 * sky + 0.08;
      color[i + 1] = 0.63 * sky + 0.09;
      color[i + 2] = 0.74 * sky + 0.1;
    }
  }
}

// ---- view transform, near-plane clipping, perspective-correct raster ----
const viewInv = cam.matrixWorldInverse;
const proj = cam.projectionMatrix;
const NEAR = 0.6;

const vA = new THREE.Vector3();
const vB = new THREE.Vector3();
const vC = new THREE.Vector3();
const clipPoly: THREE.Vector3[] = [];
const tmp = new THREE.Vector3();
const ndcV = new THREE.Vector3();

function toView(p: THREE.Vector3, out: THREE.Vector3) {
  return out.copy(p).applyMatrix4(viewInv);
}

/** clip a view-space triangle against z <= -NEAR, return polygon (max 4) */
function clipNear(tri: THREE.Vector3[]): THREE.Vector3[] {
  const out: THREE.Vector3[] = [];
  for (let i = 0; i < tri.length; i++) {
    const cur = tri[i];
    const nxt = tri[(i + 1) % tri.length];
    const curIn = cur.z <= -NEAR;
    const nxtIn = nxt.z <= -NEAR;
    if (curIn) out.push(cur.clone());
    if (curIn !== nxtIn) {
      const t = (-NEAR - cur.z) / (nxt.z - cur.z);
      out.push(new THREE.Vector3().lerpVectors(cur, nxt, t));
    }
  }
  return out;
}

function projectView(v: THREE.Vector3): { x: number; y: number; invW: number } {
  const depth = -v.z;
  ndcV.copy(v).applyMatrix4(proj);
  return { x: ndcV.x, y: ndcV.y, invW: 1 / Math.max(0.01, depth) };
}

let rasterCount = 0;
for (const tri of tris) {
  toView(tri.a, vA);
  toView(tri.b, vB);
  toView(tri.c, vC);
  if (vA.z > -NEAR && vB.z > -NEAR && vC.z > -NEAR) continue;
  const poly = clipNear([vA, vB, vC]);
  if (poly.length < 3) continue;

  const pts = poly.map(projectView);
  for (let k = 1; k < pts.length - 1; k++) {
    const p0 = pts[0];
    const p1 = pts[k];
    const p2 = pts[k + 1];
    rasterTriangle(
      (p0.x * 0.5 + 0.5) * W,
      (-p0.y * 0.5 + 0.5) * H,
      p0.invW,
      (p1.x * 0.5 + 0.5) * W,
      (-p1.y * 0.5 + 0.5) * H,
      p1.invW,
      (p2.x * 0.5 + 0.5) * W,
      (-p2.y * 0.5 + 0.5) * H,
      p2.invW,
      tri,
    );
  }
  rasterCount++;
}

function rasterTriangle(
  ax: number, ay: number, ia: number,
  bx: number, by: number, ib: number,
  cxp: number, cyp: number, ic: number,
  tri: Tri,
) {
  const minX = Math.max(0, Math.floor(Math.min(ax, bx, cxp)));
  const maxX = Math.min(W - 1, Math.ceil(Math.max(ax, bx, cxp)));
  const minY = Math.max(0, Math.floor(Math.min(ay, by, cyp)));
  const maxY = Math.min(H - 1, Math.ceil(Math.max(ay, by, cyp)));
  if (maxX < minX || maxY < minY) return;
  const area = (bx - ax) * (cyp - ay) - (cxp - ax) * (by - ay);
  if (Math.abs(area) < 1e-9) return;
  const alpha = tri.alpha;
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const px = x + 0.5;
      const py = y + 0.5;
      const w0 = ((bx - px) * (cyp - py) - (cxp - px) * (by - py)) / area;
      const w1 = ((cxp - px) * (ay - py) - (ax - px) * (cyp - py)) / area;
      const w2 = 1 - w0 - w1;
      if (w0 < 0 || w1 < 0 || w2 < 0) continue;
      const invW = w0 * ia + w1 * ib + w2 * ic;
      const idx = y * W + x;
      if (invW <= zbuf[idx]) continue;
      const di = idx * 3;
      if (alpha >= 1) {
        zbuf[idx] = invW;
        dist[idx] = 1 / invW;
        color[di] = tri.col[0];
        color[di + 1] = tri.col[1];
        color[di + 2] = tri.col[2];
      } else {
        color[di] = color[di] * (1 - alpha) + tri.col[0] * alpha;
        color[di + 1] = color[di + 1] * (1 - alpha) + tri.col[1] * alpha;
        color[di + 2] = color[di + 2] * (1 - alpha) + tri.col[2] * alpha;
      }
    }
  }
}

// ---- atmosphere: fog + ash grade on geometry only ----
const fogFar = ruinMode ? 1500 : 2600;
const fogNear = ruinMode ? 210 : 620;
const fogCol = ruinMode ? [0.62, 0.53, 0.43] : [0.74, 0.78, 0.82];
for (let idx = 0; idx < W * H; idx++) {
  if (dist[idx] <= 0) continue;
  const f = Math.min(1, Math.max(0, (dist[idx] - fogNear) / (fogFar - fogNear)));
  const di = idx * 3;
  let r = color[di];
  let g = color[di + 1];
  let b = color[di + 2];
  if (ruinMode) {
    const lum = 0.3 * r + 0.52 * g + 0.18 * b;
    const k = shakeAsh;
    r = r * (1 - k) + (lum * 0.9 + 0.03) * k;
    g = g * (1 - k) + (lum * 0.86 + 0.03) * k;
    b = b * (1 - k) + (lum * 0.76 + 0.03) * k;
  }
  color[di] = r * (1 - f) + fogCol[0] * f;
  color[di + 1] = g * (1 - f) + fogCol[1] * f;
  color[di + 2] = b * (1 - f) + fogCol[2] * f;
}

// tone map + png
const rgb = Buffer.alloc(W * H * 3);
for (let i = 0; i < W * H * 3; i++) {
  const v = Math.max(0, Math.min(1, color[i]));
  rgb[i] = Math.round(Math.pow(v, 1 / 2.2) * 255);
}
writePNG(out, rgb, W, H);

let verts = 0;
for (const b of city.buildings) verts += b.vertCount;
console.log(
  JSON.stringify({
    out,
    buildings: city.buildings.length,
    verts,
    trisTotal: tris.length,
    hidden: skipped,
    rasterCount,
    avgTris: Math.round(verts / 3),
  }),
);

function writePNG(path: string, rgb: Buffer, w: number, h: number) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 3 + 1)] = 0;
    rgb.copy(raw, y * (w * 3 + 1) + 1, y * w * 3, (y + 1) * w * 3);
  }
  const idat = deflateSync(raw, { level: 6 });
  const chunks: Buffer[] = [];
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  chunks.push(sig);
  const mk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const t = Buffer.from(type, 'ascii');
    const crcBuf = Buffer.concat([t, data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(crcBuf) >>> 0);
    return Buffer.concat([len, t, data, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  chunks.push(mk('IHDR', ihdr));
  chunks.push(mk('IDAT', idat));
  chunks.push(mk('IEND', Buffer.alloc(0)));
  writeFileSync(path, Buffer.concat(chunks));
}

function crc32(buf: Buffer) {
  let c = ~0;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c;
}
