import * as THREE from 'three';
import { Batch, UNIT_BOX, UNIT_CYL, UNIT_ICO } from './batches.js';
import { Rng } from '../core/rng.js';

/**
 * Builds one library. Everything that repeats (books, shelf boards, mullions,
 * steps) goes into an InstancedMesh so a whole library is a few dozen draw calls.
 *
 * Geometry is split into four groups so the cutaway view can peel the near
 * envelope off without touching the interior:
 *   interior  — slabs, shelves, books, furniture (always visible)
 *   envBack   — envelope behind the section plane
 *   envFront  — envelope in front of it (hidden in cutaway)
 *   roof      — roof slab (hidden in cutaway)
 */
export class Builder {
  constructor(spec, mats) {
    this.spec = spec;
    this.mats = mats;
    this.rng = new Rng(`frontier/build/${spec.seed}`);

    this.root = new THREE.Group();
    this.root.name = 'library';
    this.gInterior = new THREE.Group();
    this.gEnvBack = new THREE.Group();
    this.gEnvFront = new THREE.Group();
    this.gRoof = new THREE.Group();
    this.gInterior.name = 'interior';
    this.gEnvBack.name = 'envelope-back';
    this.gEnvFront.name = 'envelope-front';
    this.gRoof.name = 'roof';
    this.root.add(this.gInterior, this.gEnvBack, this.gEnvFront, this.gRoof);

    this.bookCount = 0;
    this.bookCap = 24000;
    this.shelfRuns = 0;
    this.shelfCount = 0;
    this.groundY = spec.groundBase;

    const mk = (key, mat, opts = {}) => new Batch(UNIT_BOX, mat, { name: key, ...opts });
    const cyl = (key, mat, opts = {}) => new Batch(UNIT_CYL, mat, { name: key, ...opts });
    const ico = (key, mat, opts = {}) => new Batch(UNIT_ICO, mat, { name: key, ...opts });

    this.b = {
      wood: mk('wood', mats.wood),
      woodDark: mk('wood-dark', mats.woodDark),
      concrete: mk('concrete', mats.concrete),
      concreteDark: mk('concrete-dark', mats.concreteDark),
      stone: mk('stone', mats.stone),
      metal: mk('metal', mats.metal),
      accent: mk('accent', mats.accent),
      glassIn: mk('glass-detail', mats.glassInner, { castShadow: false }),
      fabric: mk('fabric', mats.fabric),
      rug: mk('rug', mats.rug),
      ceramic: cyl('ceramic', mats.ceramic),
      emissive: cyl('emissive', mats.emissive, { castShadow: false, receiveShadow: false }),
      foliage: ico('foliage', mats.foliage),
      trunk: cyl('trunk', mats.trunk),
      paper: mk('paper', mats.paper, { castShadow: false }),
      books: mk('books', mats.paper, { castShadow: false, receiveShadow: false }),
    };

    const envMat = {
      concrete: mats.concrete,
      concreteDark: mats.concreteDark,
      metal: mats.metal,
      wood: mats.woodDark,
      glass: mats.glass,
    };
    this.env = { front: {}, back: {}, roof: {} };
    for (const [key, mat] of Object.entries(envMat)) {
      this.env.front[key] = mk(`env-front-${key}`, mat, { castShadow: key !== 'glass', receiveShadow: key !== 'glass' });
      this.env.back[key] = mk(`env-back-${key}`, mat, { castShadow: key !== 'glass', receiveShadow: key !== 'glass' });
      this.env.roof[key] = mk(`roof-${key}`, mat, {});
    }

    this._extra = { interior: [], front: [], back: [], roof: [] };
  }

  /** Local frame helper: +X runs along `ry`, +Z points into the room. */
  frame(x, z, ry = 0, y = 0) {
    const c = Math.cos(ry);
    const s = Math.sin(ry);
    return {
      x: (lx, lz = 0) => x + lx * c + lz * s,
      z: (lx, lz = 0) => z - lx * s + lz * c,
      y,
      ry,
    };
  }

  boxAt(key, f, lx, ly, lz, sx, sy, sz, ry = 0, color = null) {
    this.b[key].add(f.x(lx, lz), f.y + ly, f.z(lx, lz), sx, sy, sz, f.ry + ry, color);
  }

  box(key, x, y, z, sx, sy, sz, ry = 0, color = null) {
    this.b[key].add(x, y, z, sx, sy, sz, ry, color);
  }

  cyl(key, x, y, z, d, h, color = null) {
    this.b[key].add(x, y, z, d, h, d, 0, color);
  }

  sphere(key, x, y, z, d, sy = 1, color = null) {
    this.b[key].add(x, y, z, d, d * sy, d, 0, color);
  }

  /** Envelope pieces are routed to the front or back group by their centre. */
  envBox(key, x, y, z, sx, sy, sz, ry = 0) {
    const side = z > 0.001 ? 'front' : 'back';
    this.env[side][key]?.add(x, y, z, sx, sy, sz, ry);
  }

  roofBox(key, x, y, z, sx, sy, sz, ry = 0) {
    this.env.roof[key]?.add(x, y, z, sx, sy, sz, ry);
  }

  addMesh(mesh, group = 'interior') {
    this._extra[group].push(mesh);
  }

  /* --------------------------------------------------------------- */
  /*  Structural helpers                                              */
  /* --------------------------------------------------------------- */

  /** Slab from rect {x0,x1,z0,z1}; yTop is the walking surface. */
  slab(rect, yTop, thickness, key = 'concrete', color = null) {
    const w = rect.x1 - rect.x0;
    const d = rect.z1 - rect.z0;
    if (w < 0.02 || d < 0.02) return;
    this.box(key, (rect.x0 + rect.x1) / 2, yTop - thickness / 2, (rect.z0 + rect.z1) / 2, w, thickness, d, 0, color);
  }

  /** Slab with a rectangular void punched through it. */
  slabRing(rect, hole, yTop, thickness, key = 'concrete', color = null) {
    if (!hole) {
      this.slab(rect, yTop, thickness, key, color);
      return;
    }
    const { x0, x1, z0, z1 } = rect;
    const h = hole;
    if (h.z0 > z0) this.slab({ x0, x1, z0, z1: h.z0 }, yTop, thickness, key, color);
    if (z1 > h.z1) this.slab({ x0, x1, z0: h.z1, z1 }, yTop, thickness, key, color);
    if (h.x0 > x0) this.slab({ x0, x1: h.x0, z0: Math.max(z0, h.z0), z1: Math.min(z1, h.z1) }, yTop, thickness, key, color);
    if (x1 > h.x1) this.slab({ x0: h.x1, x1, z0: Math.max(z0, h.z0), z1: Math.min(z1, h.z1) }, yTop, thickness, key, color);
  }

  /** Annulus (ring) slab, used by the rotunda. */
  annulus(outerR, innerR, yTop, thickness, key = 'concrete', segments = 72, group = 'interior') {
    const shape = new THREE.Shape();
    shape.absarc(0, 0, outerR, 0, Math.PI * 2, false);
    const hole = new THREE.Path();
    hole.absarc(0, 0, Math.max(0.01, innerR), 0, Math.PI * 2, true);
    shape.holes.push(hole);
    const geo = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false, curveSegments: segments });
    geo.rotateX(-Math.PI / 2);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, this.mats[this.batchMaterialKey(key)]);
    mesh.position.y = yTop - thickness;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.addMesh(mesh, group);
    return mesh;
  }

  batchMaterialKey(key) {
    if (key === 'concreteDark') return 'concreteDark';
    if (key === 'wood') return 'wood';
    if (key === 'metal') return 'metal';
    if (key === 'stone') return 'stone';
    return 'concrete';
  }

  /** Cylindrical shell segment (glass or spandrel band). */
  cylinderShell(radius, height, yCenter, thetaStart, thetaLength, matKey, group, segments = 96) {
    const geo = new THREE.CylinderGeometry(radius, radius, height, segments, 1, true, thetaStart, thetaLength);
    const mesh = new THREE.Mesh(geo, this.mats[matKey]);
    mesh.position.y = yCenter;
    mesh.castShadow = matKey !== 'glass';
    mesh.receiveShadow = matKey !== 'glass';
    this.addMesh(mesh, group);
    return mesh;
  }

  /** Solid disc. */
  disc(radius, thickness, yCenter, matKey, group, segments = 72) {
    const geo = new THREE.CylinderGeometry(radius, radius, thickness, segments);
    const mesh = new THREE.Mesh(geo, this.mats[matKey]);
    mesh.position.y = yCenter;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.addMesh(mesh, group);
    return mesh;
  }

  /* --------------------------------------------------------------- */
  /*  Details                                                         */
  /* --------------------------------------------------------------- */

  /** Glass balustrade along a straight line. */
  railing(x0, z0, x1, z1, y, opts = {}) {
    const height = opts.height ?? 1.05;
    const panelKey = opts.panelKey ?? 'glassIn';
    const len = Math.hypot(x1 - x0, z1 - z0);
    if (len < 0.1) return;
    // angle so that local +X follows the line: local X -> (cos a, -sin a)
    const dx = (x1 - x0) / len;
    const dz = (z1 - z0) / len;
    const angle = Math.atan2(-dz, dx);
    const cx = (x0 + x1) / 2;
    const cz = (z0 + z1) / 2;
    this.box(panelKey, cx, y + height / 2, cz, len, height - 0.08, 0.03, angle);
    this.box('metal', cx, y + height, cz, len, 0.05, 0.09, angle);
    this.box('metal', cx, y + 0.04, cz, len, 0.06, 0.09, angle);
    const posts = Math.max(2, Math.round(len / 1.6));
    for (let i = 0; i <= posts; i++) {
      const t = i / posts;
      this.box('metal', x0 + (x1 - x0) * t, y + height / 2, z0 + (z1 - z0) * t, 0.035, height, 0.035, angle);
    }
  }

  /** Single straight stair flight, rising along local +X. */
  stairFlight(x, z, ry, y0, rise, run, width) {
    const f = this.frame(x, z, ry, y0);
    const steps = Math.max(8, Math.round(rise / 0.172));
    const tread = run / steps;
    const stepRise = rise / steps;
    for (let i = 0; i < steps; i++) {
      const lx = (i + 0.5) * tread;
      const ly = (i + 1) * stepRise;
      this.boxAt('wood', f, lx, ly - 0.03, width / 2, tread + 0.012, 0.06, width);
    }
    const ang = Math.atan2(rise, run);
    const diag = Math.hypot(rise, run);
    const midX = run / 2;
    // Slim steel stringers and a continuous glass balustrade on both sides.
    for (const lz of [0.05, width - 0.05]) {
      this.b.metal.add(f.x(midX, lz), y0 + rise / 2 - 0.12, f.z(midX, lz), diag, 0.1, 0.04, ry, null, 0, -ang);
      this.b.glassIn.add(f.x(midX, lz), y0 + rise / 2 + 0.55, f.z(midX, lz), diag, 0.96, 0.016, ry, null, 0, -ang);
      this.b.metal.add(f.x(midX, lz), y0 + rise / 2 + 1.06, f.z(midX, lz), diag, 0.035, 0.045, ry, null, 0, -ang);
    }
  }

  /** Entrance steps in front of the doors. */
  entrySteps(cx, zFront, width, fromY, toY) {
    const n = Math.max(2, Math.round((toY - fromY) / 0.16));
    const rh = (toY - fromY) / n;
    const depth = 0.44;
    for (let i = 1; i < n; i++) {
      const top = toY - i * rh;
      this.box('stone', cx, (fromY + top) / 2, zFront + 0.6 + (i - 1) * depth, width + i * 0.25, top - fromY, depth + 0.02);
    }
  }

  build() {
    let built = 0;
    for (const batch of Object.values(this.b)) {
      const mesh = batch.build();
      if (mesh) {
        this.gInterior.add(mesh);
        built++;
      }
    }
    for (const group of ['front', 'back', 'roof']) {
      for (const batch of Object.values(this.env[group])) {
        const mesh = batch.build();
        if (mesh) {
          const target = group === 'front' ? this.gEnvFront : group === 'back' ? this.gEnvBack : this.gRoof;
          target.add(mesh);
          built++;
        }
      }
    }
    for (const mesh of this._extra.interior) this.gInterior.add(mesh);
    for (const mesh of this._extra.front) this.gEnvFront.add(mesh);
    for (const mesh of this._extra.back) this.gEnvBack.add(mesh);
    for (const mesh of this._extra.roof) this.gRoof.add(mesh);
    return built;
  }
}
