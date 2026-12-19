import * as THREE from 'three';
import { createSpec } from './spec.js';
import { createMaterials } from '../core/materials.js';
import { Builder } from '../core/builder.js';
import { RNG } from '../core/rng.js';
import { buildExterior } from './exterior.js';
import { buildInterior, createBookMesh } from './interior.js';
import { buildSite } from './site.js';

const MAX_LIGHTS = 8;

/**
 * One library = one seed. Builds four merged groups (site, shell, interior,
 * roof) plus a single instanced mesh holding every book.
 */
export class Library {
  constructor(seed) {
    this.spec = createSpec(seed);
    this.materials = createMaterials(this.spec.palette);
    this.group = new THREE.Group();
    this.group.name = `library:${this.spec.seed}`;
    this.pointLights = [];
    this.build();
  }

  build() {
    const spec = this.spec;
    const mats = this.materials;

    const siteB = new Builder();
    const shellB = new Builder();
    const roofB = new Builder();
    const intB = new Builder();

    buildSite({ spec, b: siteB, rng: new RNG(`${spec.seed}:site`), mats });
    buildExterior({ spec, b: shellB, roofB, rng: new RNG(`${spec.seed}:exterior`), mats });
    const interior = buildInterior({ spec, b: intB, rng: new RNG(`${spec.seed}:interior`), mats });

    this.site = siteB.build(mats, {
      name: 'site',
      noCast: ['ground', 'water', 'paving', 'pavingDark', 'glowWarm', 'glowCool', 'foliageB'],
    });
    this.shell = shellB.build(mats, { name: 'shell' });
    this.roof = roofB.build(mats, { name: 'roof' });
    this.interior = intB.build(mats, { name: 'interior' });

    this.books = createBookMesh(interior.books);
    this.interior.add(this.books);

    this.group.add(this.site, this.shell, this.interior, this.roof);

    // interior lighting (capped: each point light costs shader work)
    const raw = interior.lights;
    const step = Math.max(1, Math.ceil(raw.length / MAX_LIGHTS));
    for (let i = 0; i < raw.length; i += step) {
      const l = raw[i];
      const light = new THREE.PointLight(new THREE.Color(l.color), l.intensity, 26, 2);
      light.position.set(l.x, l.y, l.z);
      light.castShadow = false;
      light.userData.baseIntensity = l.intensity;
      this.pointLights.push(light);
      this.group.add(light);
    }

    spec.volumes = interior.books.length;
    spec.shelfMetres = interior.shelfMetres;

    this.triangles = 0;
    this.group.traverse((o) => {
      if (o.isMesh && o.geometry) {
        const g = o.geometry;
        const count = g.index ? g.index.count : g.attributes.position.count;
        this.triangles += (count / 3) * (o.isInstancedMesh ? Math.max(1, o.count) : 1);
      }
    });
    this.triangles = Math.round(this.triangles);
  }

  stats() {
    const s = this.spec;
    return {
      seed: s.seed,
      name: s.meta.name,
      typology: s.meta.typology,
      focus: s.meta.focus,
      code: s.meta.code,
      palette: s.palette,
      floors: s.floors,
      floorArea: Math.round(s.W * s.D),
      gfa: Math.round(s.gfa),
      width: Math.round(s.W),
      depth: Math.round(s.D),
      height: Math.round(s.baseY + s.height),
      atriumArea: Math.round(s.atrium.area),
      atriumBays: `${s.atrium.baysX}×${s.atrium.baysZ}`,
      volumes: s.volumes,
      shelfMetres: s.shelfMetres,
      bays: `${s.cols}×${s.rows}`,
      triangles: this.triangles,
      facade: s.facade.style,
      stair: s.stair.clockwise ? 'clockwise' : 'anticlockwise',
      roof: [
        s.roof.lantern ? 'glass lantern' : 'flat skylight',
        s.roof.pavilion ? 'roof pavilion' : null,
        s.roof.green ? 'green roof' : null,
        s.roof.solar ? 'solar array' : null,
      ].filter(Boolean).join(' · '),
    };
  }

  dispose() {
    this.group.traverse((obj) => {
      if (obj.isMesh || obj.isInstancedMesh) {
        if (obj.geometry) obj.geometry.dispose();
        if (obj.dispose) obj.dispose?.();
      }
    });
    for (const key of Object.keys(this.materials)) {
      if (key.startsWith('_')) continue;
      const m = this.materials[key];
      if (m && m.dispose) m.dispose();
    }
    for (const light of this.pointLights) light.dispose?.();
    this.group.clear();
  }
}
