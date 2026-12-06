// RootField.js — live root systems: eruption, growth reveal, snapping, colliders.
// A "root" here is the whole branched system RootGenerator grew (primary + forked
// daughters). Each strand gets its own tube mesh with an irregular lobed cross-section
// (real roots are never round: 2–4 longitudinal lobes, ribbed, tapering to a point),
// revealed tip-first in growth order — daughters only appear once growth reaches
// their fork. SpawnDirector decides *when/where*; this module decides *how it looks
// and collides*. Future C++ mirror: RootFieldComponent.

import * as THREE from 'three';
import { generateRootSpec, computeFrames, makeRng, noise1 } from './RootGenerator.js';

const SIDES = 12;              // radial segments (13 verts with wrap) — enough for lobes
const HULL_HEIGHT = 1.18;      // [m] segments whose top stays below this can hit the car body
export const SNAP_RADIUS = 0.135; // [m] strands thinner than this snap instead of blocking

let barkMaterial = null;
export function getBarkMaterial() {
  if (barkMaterial) return barkMaterial;
  const c = document.createElement('canvas'); c.width = 256; c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#7d5c39'; g.fillRect(0, 0, 256, 256);
  // deep longitudinal fissures (wobbly dark cracks running along the root)
  for (let i = 0; i < 46; i++) {
    let x = Math.random() * 256; const dark = Math.random() > 0.35;
    g.strokeStyle = dark ? 'rgba(38,22,11,0.55)' : 'rgba(150,112,72,0.35)';
    g.lineWidth = dark ? 1.5 + Math.random() * 2.5 : 1 + Math.random() * 1.5;
    g.beginPath(); g.moveTo(x, -10);
    for (let y = 0; y <= 266; y += 22) { x += (Math.random() - 0.5) * 7; g.lineTo(x, y); }
    g.stroke();
  }
  for (let i = 0; i < 2400; i++) { // speckle / lichen-ish dry flecks
    g.fillStyle = Math.random() > 0.5 ? 'rgba(160,128,84,0.28)' : 'rgba(30,18,9,0.30)';
    g.fillRect(Math.random() * 256, Math.random() * 256, 1 + Math.random() * 2.5, 1 + Math.random() * 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  barkMaterial = new THREE.MeshStandardMaterial({
    // NOTE: bumpScale stays tiny — a large value scrambles the derived normals and
    // the roots shade almost black (seen in playtest screenshots).
    map: tex, bumpMap: tex, bumpScale: 0.04, vertexColors: true, roughness: 0.94, metalness: 0.0,
  });
  return barkMaterial;
}

const moundGeo = new THREE.SphereGeometry(1, 11, 7);
{ // make the heave mound lumpy, not a sphere
  const p = moundGeo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const k = 1 + (noise1(i * 0.37) - 0.5) * 0.55;
    p.setXYZ(i, p.getX(i) * k, p.getY(i) * (1 + (noise1(i * 0.91) - 0.5) * 0.4), p.getZ(i) * k);
  }
  moundGeo.computeVertexNormals();
}
const moundMat = new THREE.MeshStandardMaterial({ color: 0x4a3421, roughness: 1.0 });
const burlGeo = new THREE.IcosahedronGeometry(1, 1);
const burlMat = new THREE.MeshStandardMaterial({ color: 0x5d3f27, roughness: 0.95 });
const clodGeo = new THREE.IcosahedronGeometry(0.09, 0);
const clodMat = new THREE.MeshStandardMaterial({ color: 0x3d2a18, roughness: 1.0 });

// One renderable strand: pre-allocated tube, rebuilt in place while it grows.
class StrandMesh {
  constructor(parentGroup, strand, worldOrigin, yawRot, material, seed, collidable = false) {
    this.strand = strand;
    this.frames = computeFrames(strand.pts);
    this.seed = seed;
    this.reveal = 0;               // [m] grown length so far
    this.snapped = false;
    this.snapAnim = 0;
    this.lobeA = 1.5 + Math.floor(seed % 3);        // 2–3 longitudinal lobes
    this.lobePhase = seed * 1.7;
    this.lobePhase2 = seed * 4.3;

    const rings = strand.pts.length;
    const verts = rings * (SIDES + 1);
    this.positions = new Float32Array(verts * 3);
    this.colors = new Float32Array(verts * 3);
    const uvs = new Float32Array(verts * 2);
    const idx = [];
    for (let i = 0; i < rings - 1; i++) for (let j = 0; j < SIDES; j++) {
      const a = i * (SIDES + 1) + j, b = a + SIDES + 1;
      // Winding matters: (a, a+1, b) makes computeVertexNormals point OUTWARD.
      // The previous order pointed them into the tube — roots shaded inside-out.
      idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
    for (let i = 0; i < rings; i++)
      for (let j = 0; j <= SIDES; j++) { uvs[(i * (SIDES + 1) + j) * 2] = j / SIDES; uvs[(i * (SIDES + 1) + j) * 2 + 1] = strand.cum[i] * 0.5; }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(idx);
    geo.setDrawRange(0, 0);
    this.geo = geo;
    this.mesh = new THREE.Mesh(geo, material);
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    parentGroup.add(this.mesh);

    // Colliders for this strand in world space (built once; revealed by `d`).
    this.worldPts = strand.pts.map((p) => p.clone().applyMatrix4(yawRot).add(worldOrigin));
    this.colliders = [];
    for (let i = 0; i < strand.pts.length - 1; i++) {
      const r = (strand.radii[i] + strand.radii[i + 1]) * 0.5;
      const yTop = Math.max(this.worldPts[i].y, this.worldPts[i + 1].y) + r;
      // Collision policy (playtest-driven): only ARCH PILLARS block the car.
      // Ground roots are driven OVER — thick ones never push, thin ones are
      // trampled (snap, no force). Buried segments never collide either.
      if (yTop < HULL_HEIGHT && yTop > 0.03 && r > 0.045) {
        if (collidable) {
          this.colliders.push({
            x1: this.worldPts[i].x, z1: this.worldPts[i].z,
            x2: this.worldPts[i + 1].x, z2: this.worldPts[i + 1].z,
            r, thin: r < SNAP_RADIUS, d: strand.cum[i + 1], strand: this,
          });
        } else if (r < SNAP_RADIUS) {
          this.colliders.push({
            x1: this.worldPts[i].x, z1: this.worldPts[i].z,
            x2: this.worldPts[i + 1].x, z2: this.worldPts[i + 1].z,
            r, thin: true, trample: true, d: strand.cum[i + 1], strand: this,
          });
        }
      }
    }
  }

  // Rebuild tube vertices up to `reveal` metres of arc length.
  rebuild(reveal, thicken) {
    this.reveal = reveal;
    const s = this.strand, frames = this.frames;
    let rings = 0;
    while (rings < s.pts.length && s.cum[rings] <= reveal) rings++;
    rings = Math.max(2, rings);
    // fractional tip: extend the last ring part-way to the next sample, pinched to a point
    const tipT = rings < s.pts.length
      ? Math.min(1, Math.max(0, (reveal - s.cum[rings - 1]) / Math.max(1e-5, s.cum[rings] - s.cum[rings - 1]))) : 1;
    for (let i = 0; i < rings; i++) {
      const isTip = i === rings - 1 && rings < s.pts.length;
      const d = s.cum[i];
      const r0 = s.radii[i] * thicken;
      const ringNoise = 1 + (noise1(d * 2.9 + this.seed * 3.1) - 0.5) * 0.16;   // lumpy along length
      const rib = 1 + 0.05 * Math.sin(d * 21.0 + this.seed) + 0.03 * Math.sin(d * 47.0 + this.seed * 2.0);
      let cx = s.pts[i].x, cy = s.pts[i].y, cz = s.pts[i].z;
      let N = frames.normals[i], B = frames.binormals[i];
      if (isTip) { // pinch toward the next point: a growing pointed tip, not a flat cut
        cx += (s.pts[i + 1].x - cx) * tipT; cy += (s.pts[i + 1].y - cy) * tipT; cz += (s.pts[i + 1].z - cz) * tipT;
      }
      const tipPinch = isTip ? (1 - tipT * 0.75) : 1;
      const ground = Math.max(0, Math.min(1, (cy + 0.2) / 0.6));
      const soilShade = 0.60 + 0.40 * ground;                                    // moist soil tint near ground
      const dryShade = 0.88 + 0.24 * (d / Math.max(1, s.totalLen));              // drier/paler toward tip
      const shade = soilShade * dryShade;
      for (let j = 0; j <= SIDES; j++) {
        const a = (j / SIDES) * Math.PI * 2;
        // strongly fluted cross-section (real surface roots are ridged, never round)
        const lobe = 1
          + 0.20 * Math.sin(a * this.lobeA + this.lobePhase + d * 1.35)
          + 0.10 * Math.sin(a * (this.lobeA + 2) + this.lobePhase2 - d * 2.6)
          + 0.06 * Math.sin(a * 5 + d * 6.0 + this.seed);
        const rr = r0 * lobe * ringNoise * rib * tipPinch;
        const vi = (i * (SIDES + 1) + j) * 3;
        let py = cy + (N.y * Math.cos(a) + B.y * Math.sin(a)) * rr;
        if (py < cy) py = cy + (py - cy) * 0.76;                                 // flattened underside riding the soil
        this.positions[vi]     = cx + (N.x * Math.cos(a) + B.x * Math.sin(a)) * rr;
        this.positions[vi + 1] = py;
        this.positions[vi + 2] = cz + (N.z * Math.cos(a) + B.z * Math.sin(a)) * rr;
        this.colors[vi] = shade; this.colors[vi + 1] = shade * 0.90; this.colors[vi + 2] = shade * 0.78;
      }
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.color.needsUpdate = true;
    this.geo.setDrawRange(0, (rings - 1) * SIDES * 6);
    this.geo.computeVertexNormals();
    this.geo.computeBoundingSphere();
  }

  snap() {
    if (this.snapped) return;
    this.snapped = true;
    this.snapAnim = 0;
    this.colliders.length = 0;
  }

  dispose() { this.geo.dispose(); }
}

// How high the root surface is at a ground point (for lifting the vehicle).
// Only revealed, un-snapped, low (<=1 m) strand sections count — arch crests
// overhead must not levitate the car. Returns top-of-root height [m], 0 if none.
export function sampleRootHeight(roots, x, z) {
  let best = 0;
  for (const r of roots) {
    if (r.state === 'warning') continue;
    if (Math.abs(r.group.position.x - x) > 19 || Math.abs(r.group.position.z - z) > 19) continue;
    for (const sm of r.strands) {
      if (sm.snapped) continue;
      const pts = sm.worldPts, strand = sm.strand;
      for (let i = 0; i < pts.length - 1; i++) {
        if (strand.cum[i + 1] > sm.reveal) continue;      // not grown yet
        const ax = pts[i].x, az = pts[i].z, bx = pts[i + 1].x, bz = pts[i + 1].z;
        const dx = bx - ax, dz = bz - az;
        const len2 = dx * dx + dz * dz || 1e-6;
        let t = ((x - ax) * dx + (z - az) * dz) / len2;
        t = Math.max(0, Math.min(1, t));
        const px = ax + dx * t, pz = az + dz * t;
        const d2 = (x - px) * (x - px) + (z - pz) * (z - pz);
        if (d2 > 1.0) continue;                            // within ~1 m of the strand
        const y = pts[i].y + (pts[i + 1].y - pts[i].y) * t;
        if (y > 1.0) continue;                             // overhead arch: no lift
        const rad = strand.radii[i] + (strand.radii[i + 1] - strand.radii[i]) * t;
        const h = y + rad * 0.92;
        if (h > best) best = h;
      }
    }
  }
  return best;
}

export class RootInstance {
  constructor(scene, spec, origin, yaw, material, seed) {
    this.spec = spec;
    this.seed = seed;
    this.group = new THREE.Group();
    this.group.position.copy(origin);
    this.group.rotation.y = yaw;
    scene.add(this.group);

    const rot = new THREE.Matrix4().makeRotationY(yaw);
    // Only the arch primary's pillars are solid; every ground strand is drive-over.
    this.strands = spec.strands.map((s, i) =>
      new StrandMesh(this.group, s, origin, rot, material, seed + i * 13.7,
        i === 0 && spec.kind === 'arch'));
    this.broken = false;

    this.state = 'warning';            // warning -> growing -> mature
    this.age = 0;
    this.warningDur = 0.7;
    this.growDur = 0.9 + spec.totalLen * 0.13 + (seed % 5) * 0.1; // tips creep ~5-7 m/s
    this.growP = 0;                    // eased growth progress [0,1]

    this.burl = new THREE.Mesh(burlGeo, burlMat);
    this.burl.scale.setScalar(0.01);
    this.group.add(this.burl);
    this.mound = new THREE.Mesh(moundGeo, moundMat);
    this.mound.scale.set(0.01, 0.01, 0.01);
    this.mound.position.y = -0.05;
    this.group.add(this.mound);
    // dirt clods scattered by the eruption
    this.clods = [];
    const crng = makeRng(seed * 31 + 7);
    for (let i = 0; i < 6; i++) {
      const clod = new THREE.Mesh(clodGeo, clodMat);
      const a = crng() * Math.PI * 2, r = 0.35 + crng() * 0.85;
      clod.position.set(Math.cos(a) * r, 0.03, Math.sin(a) * r);
      clod.rotation.set(crng() * 3, crng() * 3, crng() * 3);
      clod.scale.setScalar(0.5 + crng() * 1.1);
      clod.visible = false;
      this.group.add(clod);
      this.clods.push(clod);
    }
  }

  update(dt) {
    this.age += dt;
    if (this.state === 'warning') {
      const k = Math.min(1, this.age / this.warningDur);
      const s = 0.55 + 0.5 * Math.sin(k * Math.PI * 3) * (1 - k);   // soil heave tremble
      this.mound.scale.set(1.25 * s + 0.35, 0.36 * s + 0.05, 1.25 * s + 0.35);
      if (k > 0.45) for (const c of this.clods) c.visible = true;   // clods breached the surface
      if (k >= 1) { this.state = 'growing'; this.age = 0; }
      return;
    }
    if (this.state === 'growing') {
      const raw = Math.min(1, this.age / this.growDur);
      this.growP = 1 - Math.pow(1 - raw, 2.0);                     // fast burst, settling tips
      const thicken = 0.55 + 0.45 * Math.min(1, raw * 1.5);        // strands thicken as they mature
      const mainLen = this.spec.totalLen;
      for (const sm of this.strands) {
        const startP = sm.strand.attachT * 0.82;                   // daughters fork off in growth order
        const localP = Math.max(0, Math.min(1, (this.growP - startP) / Math.max(0.05, 1 - startP)));
        if (localP > 0) sm.rebuild(localP * sm.strand.totalLen, thicken);
      }
      const br = this.spec.baseRadius * (0.45 + 0.55 * raw) * 1.25;
      this.burl.scale.set(br, br * 0.65, br);
      this.mound.scale.multiplyScalar(Math.max(0.90, 1 - dt * 0.7)); // mound settles back
      if (raw >= 1) this.state = 'mature';
    }
    // snapped strands slump (each strand independently)
    for (const sm of this.strands) {
      if (sm.snapped && sm.snapAnim < 1) {
        sm.snapAnim = Math.min(1, sm.snapAnim + dt / 0.5);
        // rotate the strand mesh around its base is wrong for forks; sink+tilt slightly instead
        sm.mesh.position.y = -0.13 * sm.snapAnim;
        sm.mesh.rotation.x = 0.22 * sm.snapAnim;
      }
    }
  }

  // A thin strand was hit hard: it snaps (called from Collision via the segment).
  snapStrand(sm) { sm.snap(); }

  get alive() { return true; } // roots are recycled by distance, not by snap state
  dispose(scene) {
    scene.remove(this.group);
    for (const sm of this.strands) sm.dispose();
  }
}

export class RootField {
  constructor(scene) {
    this.scene = scene;
    this.material = getBarkMaterial();
    this.roots = [];
    this.seedCounter = 1234567;
  }

  // seekWorld: the "food" the roots grow toward (vehicle path point), world XZ.
  spawn(kind, x, z, yaw, seekWorld = null) {
    const rng = makeRng(this.seedCounter += 7919);
    let seekLocal = null;
    if (seekWorld) {
      const dx = seekWorld.x - x, dz = seekWorld.z - z;
      seekLocal = { x: dx * Math.cos(yaw) - dz * Math.sin(yaw), z: dx * Math.sin(yaw) + dz * Math.cos(yaw) };
    }
    const spec = generateRootSpec(rng, kind, seekLocal);
    const root = new RootInstance(this.scene, spec, new THREE.Vector3(x, 0, z), yaw, this.material, this.seedCounter % 97);
    this.roots.push(root);
    return root;
  }

  update(dt, carZ) {
    for (let i = this.roots.length - 1; i >= 0; i--) {
      const r = this.roots[i];
      r.update(dt);
      if (r.group.position.z > carZ + 42) {  // behind the car: recycle
        r.dispose(this.scene);
        this.roots.splice(i, 1);
      }
    }
  }

  // Root-surface height under a point — a root growing beneath the vehicle
  // picks it up (the car rides onto the root) instead of clipping through.
  surfaceHeightAt(x, z) { return sampleRootHeight(this.roots, x, z); }

  collectColliders(out) {
    out.length = 0;
    for (const r of this.roots) {
      if (r.state === 'warning') continue;
      for (const sm of r.strands) {
        if (sm.snapped) continue;
        const revealed = r.state === 'mature' ? Infinity : sm.reveal;
        for (const c of sm.colliders) if (c.d <= revealed) { c.root = r; out.push(c); }
      }
    }
    return out;
  }

  clearRadius(x, z, radius) {
    for (let i = this.roots.length - 1; i >= 0; i--) {
      const r = this.roots[i];
      if (Math.hypot(r.group.position.x - x, r.group.position.z - z) < radius) {
        r.dispose(this.scene);
        this.roots.splice(i, 1);
      }
    }
  }

  countWithin(x, z, radius, matureOnly = false) {
    let n = 0;
    for (const r of this.roots) {
      if (matureOnly && r.state !== 'mature') continue;
      if (Math.hypot(r.group.position.x - x, r.group.position.z - z) < radius) n++;
    }
    return n;
  }

  get count() { return this.roots.length; }
}
