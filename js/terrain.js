import * as THREE from 'three';
import { makeNoise } from './rng.js';
import { getMaterials } from './materials.js';

export const WORLD = { size: 420, playable: 185 };

export function distToSegment(px, pz, s) {
  const dx = s.x2 - s.x1, dz = s.z2 - s.z1;
  const len2 = dx * dx + dz * dz || 1;
  let t = ((px - s.x1) * dx + (pz - s.z1) * dz) / len2;
  t = Math.max(0, Math.min(1, t));
  const cx = s.x1 + t * dx, cz = s.z1 + t * dz;
  return Math.hypot(px - cx, pz - cz);
}

export function createHeightFn(seed, roads, opts = {}) {
  const fbm = makeNoise(seed);
  const rough = opts.roughness ?? 1;
  return function height(x, z) {
    const dCenter = Math.hypot(x, z);
    // base dunes
    let h = fbm(x * 0.012, z * 0.012, 4) * 7 * rough + fbm(x * 0.05, z * 0.05, 3) * 1.2 * rough;
    // distant mesas / mountain ring
    const rim = Math.max(0, dCenter - 150) / 60;
    h += rim * rim * 14 + fbm(x * 0.008 + 100, z * 0.008, 3) * rim * 10;
    // flatten scrapyard core
    const flatCore = THREE.MathUtils.smoothstep(dCenter, 30, 75); // 0 inside, 1 outside
    h = h * flatCore + 0.4 * (1 - flatCore);
    // flatten near roads
    let roadFlat = 1;
    for (const s of roads.segments) {
      const d = distToSegment(x, z, s);
      const f = THREE.MathUtils.smoothstep(d, (s.width || 7) * 0.5, (s.width || 7) * 1.6);
      roadFlat = Math.min(roadFlat, f);
    }
    if (roads.ring) {
      const d = Math.abs(dCenter - roads.ring.r);
      const f = THREE.MathUtils.smoothstep(d, roads.ring.width * 0.5, roads.ring.width * 1.6);
      roadFlat = Math.min(roadFlat, f);
    }
    h = h * roadFlat + 0.4 * (1 - roadFlat);
    return h;
  };
}

export function buildTerrain(heightFn) {
  const mats = getMaterials();
  const size = WORLD.size, seg = 160;
  const geo = new THREE.PlaneGeometry(size, size, seg, seg);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const cSand = new THREE.Color(0xc9a06c), cDark = new THREE.Color(0xa87f4f),
        cRock = new THREE.Color(0x8a7a68), cLight = new THREE.Color(0xe0c090);
  const tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const h = heightFn(x, z);
    pos.setY(i, h);
    const n = Math.abs(Math.sin(x * 0.7) * Math.cos(z * 0.6)) * 0.15;
    tmp.copy(cSand).lerp(cDark, Math.min(1, Math.max(0, h * 0.08 + n)));
    if (h > 6) tmp.lerp(cRock, Math.min(0.7, (h - 6) * 0.08));
    if (h < -1) tmp.lerp(cLight, 0.3);
    colors[i * 3] = tmp.r; colors[i * 3 + 1] = tmp.g; colors[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ map: mats.sand.map, vertexColors: true, roughness: 1, metalness: 0 });
  const terrain = new THREE.Mesh(geo, mat);
  terrain.receiveShadow = true;
  return terrain;
}

export function buildRoads(heightFn, roads) {
  const group = new THREE.Group();
  const mats = getMaterials();
  const roadMat = new THREE.MeshStandardMaterial({ color: 0x9a7a52, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1 });
  const roadMatDark = new THREE.MeshStandardMaterial({ color: 0x7a5e3a, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1 });

  for (const s of roads.segments) {
    const len = Math.hypot(s.x2 - s.x1, s.z2 - s.z1);
    const w = s.width || 7;
    const geo = new THREE.PlaneGeometry(w, len, 1, Math.max(2, Math.floor(len / 6)));
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const lx = pos.getX(i), lz = pos.getZ(i);
      // local -> world: plane length along Z, rotate by segment angle
      const ang = Math.atan2(s.x2 - s.x1, s.z2 - s.z1);
      const wx = (s.x1 + s.x2) / 2 + lx * Math.cos(ang) + lz * Math.sin(ang);
      const wz = (s.z1 + s.z2) / 2 - lx * Math.sin(ang) + lz * Math.cos(ang);
      pos.setY(i, heightFn(wx, wz) + 0.07);
    }
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, s.dark ? roadMatDark : roadMat);
    m.rotation.y = Math.atan2(s.x2 - s.x1, s.z2 - s.z1);
    m.position.set((s.x1 + s.x2) / 2, 0, (s.z1 + s.z2) / 2);
    m.receiveShadow = true;
    group.add(m);
  }
  // ring road
  if (roads.ring) {
    const { r, width } = roads.ring;
    const segN = 72;
    const geo = new THREE.RingGeometry(r - width / 2, r + width / 2, segN, 1);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      pos.setY(i, heightFn(x, z) + 0.07);
    }
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, roadMat);
    m.receiveShadow = true;
    group.add(m);
  }
  return group;
}

export function generateRoads(rng) {
  const segments = [];
  // scrapyard internal cross
  segments.push({ x1: -55, z1: 0, x2: 55, z2: 0, width: 8, dark: true });
  segments.push({ x1: 0, z1: -55, x2: 0, z2: 55, width: 8, dark: true });
  // spokes to village / wreck zones
  const spokes = 7;
  for (let i = 0; i < spokes; i++) {
    const a = (i / spokes) * Math.PI * 2 + rng.range(-0.25, 0.25);
    const len = rng.range(95, 150);
    const x2 = Math.cos(a) * len, z2 = Math.sin(a) * len;
    segments.push({ x1: Math.cos(a) * 58, z1: Math.sin(a) * 58, x2, z2, width: 6.5 });
    // short branch
    if (rng.chance(0.6)) {
      const mx = (Math.cos(a) * 58 + x2) / 2, mz = (Math.sin(a) * 58 + z2) / 2;
      const ba = a + rng.range(0.6, 1.1) * rng.sign();
      segments.push({ x1: mx, z1: mz, x2: mx + Math.cos(ba) * rng.range(25, 45), z2: mz + Math.sin(ba) * rng.range(25, 45), width: 4.5 });
    }
  }
  return { segments, ring: { r: 62, width: 8 } };
}
