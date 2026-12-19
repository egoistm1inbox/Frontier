// A tiny CPU rasterizer used to preview generated libraries without a browser.
// Not part of the app: it exists so the generator can be eyeballed in CI.
import * as THREE from 'three';
import zlib from 'node:zlib';
import fs from 'node:fs';
import { Library } from '../src/library/library.js';
import { faceFrame } from '../src/library/exterior.js';

const crcTable = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();

function crc32(buf) {
  let c = -1;
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

function encodePNG(width, height, rgb) {
  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 3 + 1)] = 0;
    rgb.copy(raw, y * (width * 3 + 1) + 1, y * width * 3, (y + 1) * width * 3);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const linearToSRGB = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);

export function renderLibrary(seed, opts = {}) {
  const W = opts.width || 1100;
  const H = opts.height || 720;
  const lib = new Library(seed);
  const spec = lib.spec;

  const scene = new THREE.Scene();
  scene.add(lib.group);
  lib.group.updateMatrixWorld(true);

  const camera = new THREE.PerspectiveCamera(opts.fov || 45, W / H, 0.2, 3000);
  const preset = opts.camera;
  camera.position.copy(preset.pos);
  camera.lookAt(preset.target);
  camera.updateMatrixWorld(true);
  camera.updateProjectionMatrix();

  const view = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  const hidden = new Set(opts.hidden || []);
  const skipMaterials = new Set(opts.skipMaterials || []);
  const skipGlass = opts.skipGlass !== false;

  const depth = new Float32Array(W * H).fill(Infinity);
  const color = new Float32Array(W * H * 3);
  // sky gradient background
  for (let y = 0; y < H; y++) {
    const t = y / H;
    const top = opts.bgTop || [0.05, 0.07, 0.11];
    const bot = opts.bgBottom || [0.16, 0.19, 0.24];
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 3;
      color[i] = top[0] + (bot[0] - top[0]) * t;
      color[i + 1] = top[1] + (bot[1] - top[1]) * t;
      color[i + 2] = top[2] + (bot[2] - top[2]) * t;
    }
  }

  const lightDir = new THREE.Vector3(0.45, 0.82, 0.36).normalize();
  const v = new THREE.Vector3();
  const n = new THREE.Vector3();
  const m = new THREE.Matrix4();
  const tmp = new THREE.Matrix4();

  const groups = [];
  lib.group.traverse((o) => {
    if (o.isMesh) groups.push(o);
  });

  const tri = new THREE.Color();
  const camPos = camera.position;

  function drawMesh(mesh, transparentPass) {
    if (hidden.has(mesh.name)) return 0;
    let p = mesh.parent;
    while (p) {
      if (hidden.has(p.name)) return 0;
      p = p.parent;
    }
    const mat = mesh.material;
    if (!mat) return 0;
    if (skipMaterials.has(mesh.name)) return 0;
    const isTransparent = !!mat.transparent;
    if (isTransparent !== transparentPass) return 0;
    if (!transparentPass && skipGlass === 'only') return 0;

    const base = mat.emissive && mat.emissiveIntensity > 0.5 && mat.emissive.getHex() !== 0
      ? mat.emissive.clone().multiplyScalar(Math.min(2, mat.emissiveIntensity))
      : mat.color.clone();

    const geo = mesh.geometry;
    const pos = geo.attributes.position;
    const hasColor = !!mesh.instanceColor;
    const instances = mesh.isInstancedMesh ? Math.max(1, mesh.count) : 1;
    const step = mesh.isInstancedMesh ? Math.max(1, opts.bookStep || 1) : 1;
    let count = 0;

    for (let inst = 0; inst < instances; inst += step) {
      if (mesh.isInstancedMesh) {
        mesh.getMatrixAt(inst, tmp);
        m.multiplyMatrices(mesh.matrixWorld, tmp);
        if (hasColor) mesh.getColorAt(inst, tri);
        else tri.setRGB(1, 1, 1);
      } else {
        m.copy(mesh.matrixWorld);
        tri.setRGB(1, 1, 1);
      }
      const br = base.r * tri.r;
      const bg = base.g * tri.g;
      const bb = base.b * tri.b;

      for (let i = 0; i < pos.count; i += 3) {
        const pts = [];
        for (let k = 0; k < 3; k++) {
          v.fromBufferAttribute(pos, i + k).applyMatrix4(m);
          const wx = v.x, wy = v.y, wz = v.z;
          const pp = new THREE.Vector4(wx, wy, wz, 1).applyMatrix4(view);
          if (pp.w <= 0.0001) {
            pts.length = 0;
            break;
          }
          pts.push([(pp.x / pp.w * 0.5 + 0.5) * W, (1 - (pp.y / pp.w * 0.5 + 0.5)) * H, pp.z / pp.w, wx, wy, wz]);
        }
        if (pts.length !== 3) continue;

        const [a, b, c] = pts;
        const ux = b[3] - a[3], uy = b[4] - a[4], uz = b[5] - a[5];
        const vx = c[3] - a[3], vy = c[4] - a[4], vz = c[5] - a[5];
        n.set(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx).normalize();
        const lambert = Math.abs(n.dot(lightDir));
        const sky = 0.5 + 0.5 * n.y;
        const k2 = 0.34 + 0.5 * lambert + 0.22 * sky;
        const cr = Math.min(1, br * k2);
        const cg = Math.min(1, bg * k2);
        const cb = Math.min(1, bb * k2);

        rasterize(a, b, c, cr, cg, cb, transparentPass ? Math.min(0.55, (mat.opacity || 0.3) * 1.9) : 1);
        count++;
      }
    }
    return count;
  }

  let tris = 0;
  for (const mesh of groups) tris += drawMesh(mesh, false);

  // transparent pass, roughly back to front
  const transparent = groups.filter((o) => o.material && o.material.transparent);
  transparent.sort((a, b) => {
    const da = a.geometry.boundingSphere ? camPos.distanceTo(a.geometry.boundingSphere.center) : 0;
    const db = b.geometry.boundingSphere ? camPos.distanceTo(b.geometry.boundingSphere.center) : 0;
    return db - da;
  });
  for (const mesh of transparent) drawMesh(mesh, true);

  function rasterize(a, b, c, cr, cg, cb, alpha = 1) {
    const minX = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0])));
    const maxX = Math.min(W - 1, Math.ceil(Math.max(a[0], b[0], c[0])));
    const minY = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1])));
    const maxY = Math.min(H - 1, Math.ceil(Math.max(a[1], b[1], c[1])));
    if (maxX < minX || maxY < minY) return;
    const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    if (Math.abs(area) < 1e-7) return;
    const inv = 1 / area;
    for (let y = minY; y <= maxY; y++) {
      const py = y + 0.5;
      for (let x = minX; x <= maxX; x++) {
        const px = x + 0.5;
        let w0 = ((b[0] - px) * (c[1] - py) - (b[1] - py) * (c[0] - px)) * inv;
        let w1 = ((c[0] - px) * (a[1] - py) - (c[1] - py) * (a[0] - px)) * inv;
        let w2 = 1 - w0 - w1;
        if (w0 < -0.0005 || w1 < -0.0005 || w2 < -0.0005) continue;
        const z = w0 * a[2] + w1 * b[2] + w2 * c[2];
        const idx = y * W + x;
        if (alpha >= 1) {
          if (z < depth[idx]) {
            depth[idx] = z;
            const i3 = idx * 3;
            color[i3] = cr;
            color[i3 + 1] = cg;
            color[i3 + 2] = cb;
          }
        } else if (z < depth[idx] + 1e-6) {
          const i3 = idx * 3;
          color[i3] += (cr - color[i3]) * alpha;
          color[i3 + 1] += (cg - color[i3 + 1]) * alpha;
          color[i3 + 2] += (cb - color[i3 + 2]) * alpha;
        }
      }
    }
  }

  const rgb = Buffer.alloc(W * H * 3);
  for (let i = 0; i < W * H * 3; i++) {
    rgb[i] = Math.max(0, Math.min(255, Math.round(linearToSRGB(Math.max(0, Math.min(1, color[i]))) * 255)));
  }
  return { png: encodePNG(W, H, rgb), tris, spec };
}

// ---------------------------------------------------------------------------
if (process.argv[1] && process.argv[1].endsWith('render.mjs')) {
  const seed = process.argv[2] || 'lumen-atrium-2048';
  const kind = process.argv[3] || 'exterior';
  const out = process.argv[4] || `/tmp/${seed}-${kind}.png`;
  const lib = new Library(seed);
  const s = lib.spec;
  lib.dispose();

  const f = (face) => {
    switch (face) {
      case 0: return { n: [0, 0, 1], center: [0, 0, s.D / 2] };
      case 1: return { n: [1, 0, 0], center: [s.W / 2, 0, 0] };
      case 2: return { n: [0, 0, -1], center: [0, 0, -s.D / 2] };
      default: return { n: [-1, 0, 0], center: [-s.W / 2, 0, 0] };
    }
  };

  const defs = {
    exterior: () => {
      const fr = f(s.entrance.face);
      const az = Math.atan2(fr.n[0], fr.n[2]) + 0.75;
      const d = Math.max(s.W, s.D, s.height) * 1.55 + 8;
      return {
        camera: {
          pos: new THREE.Vector3(Math.sin(az) * d, s.baseY + s.height * 0.62 + 8, Math.cos(az) * d),
          target: new THREE.Vector3(0, s.baseY + s.height * 0.4, 0),
        },
      };
    },
    aerial: () => ({
      camera: {
        pos: new THREE.Vector3(s.W * 0.8, s.baseY + s.height + 26, s.D * 1.05 + 14),
        target: new THREE.Vector3(0, s.baseY + s.height * 0.35, 0),
      },
      hidden: ['roof'],
      skipMaterials: s._shell,
    }),
    cutaway: () => ({
      camera: {
        pos: new THREE.Vector3(s.W * 0.95, s.baseY + s.height * 1.5 + 12, s.D * 1.15 + 10),
        target: new THREE.Vector3(0, s.baseY + s.height * 0.45, 0),
      },
      hidden: ['roof'],
      skipMaterials: ['concreteShell', 'woodShell', 'metalShell', 'accent', 'solar', 'glass', 'glassDeep', 'skylightGlass'],
    }),
    atrium: () => {
      const upper = s.levels.length > 1 ? s.levels[1] : s.levels[0];
      return {
        fov: 62,
        camera: {
          pos: new THREE.Vector3(s.atrium.x0 + 1.6, s.baseY + upper.y0 + 1.7, s.atrium.z1 - 1.6),
          target: new THREE.Vector3(s.atrium.x1 - 1.2, s.baseY + s.levels[0].height * 0.5, s.atrium.z0 + 0.9),
        },
      };
    },
    reading: () => {
      if (s.hall.enabled) {
        const f = faceFrame(s, s.hall.face);
        const span = s.hall.u1 - s.hall.u0;
        const p = f.center.clone().addScaledVector(f.u, s.hall.u0 + span * 0.18).addScaledVector(f.n, -(s.hall.bayLen + 2.0));
        p.y = s.baseY + 1.72;
        const t = f.center.clone().addScaledVector(f.u, s.hall.u0 + span * 0.62).addScaledVector(f.n, 0.5);
        t.y = s.baseY + 2.9;
        return { fov: 62, camera: { pos: p, target: t } };
      }
      const idx = Math.min(1, s.levels.length - 1);
      const lvlY = s.baseY + s.levels[idx].y0;
      const i = Math.min(2, s.cols - 2);
      const j = Math.max(1, s.rows - 2);
      const px = -s.W / 2 + (i + 0.5) * s.bx;
      const pz = -s.D / 2 + (j + 0.5) * s.bz;
      return {
        fov: 60,
        camera: {
          pos: new THREE.Vector3(px, lvlY + 1.62, pz),
          target: new THREE.Vector3(s.W / 2 - 2.6, lvlY + 1.25, pz - s.bz * 1.4),
        },
      };
    },
    hero: () => {
      const face = s.entrance.face;
      let az = Math.atan2(f(face).n[0], f(face).n[2]);
      if (s.hall.enabled) {
        const hn = f(s.hall.face).n;
        let d = Math.atan2(hn[0], hn[2]) - az;
        while (d > Math.PI) d -= Math.PI * 2;
        while (d < -Math.PI) d += Math.PI * 2;
        az += d * 0.46;
      }
      az += s.cameraSpin * 0.5;
      const el = 0.2;
      const dist = Math.max(s.W, s.D, s.height * 1.3) * 1.62 + 9;
      return {
        fov: 42,
        camera: {
          pos: new THREE.Vector3(
            Math.sin(az) * Math.cos(el) * dist,
            s.baseY + s.height * 0.5 + Math.sin(el) * dist,
            Math.cos(az) * Math.cos(el) * dist,
          ),
          target: new THREE.Vector3(0, s.baseY + s.height * 0.44, 0),
        },
      };
    },
    hall: () => {
      const face = s.hall.face;
      const fr = f(face);
      const along = face % 2 === 0 ? s.bx : s.bz;
      const cx = (s.hall.start + s.hall.bays / 2) * along - (face % 2 === 0 ? s.W : s.D) / 2;
      const px = fr.center[0] + fr.n[0] * 22 + (face % 2 === 0 ? cx : 0);
      const pz = fr.center[2] + fr.n[2] * 22 + (face % 2 === 0 ? 0 : -cx);
      return {
        camera: {
          pos: new THREE.Vector3(px, s.baseY + 3.6, pz),
          target: new THREE.Vector3(px - fr.n[0] * 10, s.baseY + 3.2, pz - fr.n[2] * 10),
        },
      };
    },
    hallInside: () => {
      const face = s.hall.face;
      const r = s.hall.rect;
      const cx = (r.x0 + r.x1) / 2;
      const cz = (r.z0 + r.z1) / 2;
      const y = s.baseY + s.levels[0].y0 + 1.6;
      const border = 0.35;
      const px = r.x0 + (r.x1 - r.x0) * border;
      const pz = r.z0 + (r.z1 - r.z0) * border;
      return {
        camera: {
          pos: new THREE.Vector3(face === 0 || face === 2 ? cx : px, y, face === 0 || face === 2 ? pz : cz),
          target: new THREE.Vector3(face === 0 ? cx : face === 2 ? cx : px + (face === 1 ? -12 : 12), s.baseY + 3.4, face === 0 ? cz - 12 : face === 2 ? cz + 12 : cz),
        },
      };
    },
    entrance: () => {
      const fr = f(s.entrance.face);
      const cx = (s.entrance.start + s.entrance.bays / 2) * (s.entrance.face % 2 === 0 ? s.bx : s.bz) - (s.entrance.face % 2 === 0 ? s.W : s.D) / 2;
      return {
        camera: {
          pos: new THREE.Vector3(fr.center[0] + fr.n[0] * 15 + (s.entrance.face % 2 === 0 ? cx : 0), s.baseY + 3.2, fr.center[2] + fr.n[2] * 15 + (s.entrance.face % 2 === 0 ? 0 : cx)),
          target: new THREE.Vector3(fr.center[0] + (s.entrance.face % 2 === 0 ? cx : 0), s.baseY + 3.4, fr.center[2] + (s.entrance.face % 2 === 0 ? 0 : cx)),
        },
      };
    },
  };

  const def = (defs[kind] || defs.exterior)();
  const hideEnv = (process.env.HIDE || '').split(',').filter(Boolean);
  if (hideEnv.length) def.hidden = [...(def.hidden || []), ...hideEnv];
  const res = renderLibrary(seed, { ...def, fov: def.fov, width: 1100, height: 720, bgTop: [0.04, 0.06, 0.1], bgBottom: [0.3, 0.33, 0.36] });
  fs.writeFileSync(out, res.png);
  console.log(`${out}  seed=${seed} view=${kind} tris=${res.tris}`);
  console.log(JSON.stringify({ name: res.spec.meta.name, palette: res.spec.palette.name }, null, 0));
}
