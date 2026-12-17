import * as THREE from 'three';
import { GeoBuilder } from '../core/builder';
import { createCityMaterials, applyBuildBehaviour, makeUniforms, type BuildUniforms } from '../core/materials';
import { Rng, clamp, lerp } from '../core/rng';
import { makeCity, type CityPlan, type BlockPlan } from './spec';
import { createBuilding, type BuildingInstance } from './building';

export class City {
  readonly plan: CityPlan;
  readonly group = new THREE.Group();
  readonly buildings: BuildingInstance[] = [];
  readonly ruinUniforms: BuildUniforms = makeUniforms();
  readonly cityUniforms: BuildUniforms = makeUniforms();
  readonly cityMats: Record<string, THREE.Material>;
  readonly stats = { verts: 0, tris: 0, meshes: 0 };
  private lamps: THREE.MeshStandardMaterial;

  constructor(seed: number) {
    this.plan = makeCity(seed);
    this.cityMats = createCityMaterials();

    const streets = new GeoBuilder();
    const rng = new Rng(seed ^ 0x9e3779b9);
    streets.rnd = () => rng.next();
    this.buildGround(streets, rng);
    this.buildStreets(streets, rng);
    this.buildStreetFurniture(streets, rng);
    this.buildBlocks(streets, rng);
    this.buildDistant(streets, rng);

    for (const [bucket, geo] of streets.build()) {
      const mat = this.cityMats[bucket];
      if (!mat) continue;
      const mesh = new THREE.Mesh(geo, mat);
      mesh.receiveShadow = bucket !== 'vege';
      mesh.castShadow = bucket === 'vege' || bucket === 'car';
      mesh.name = `city-${bucket}`;
      this.group.add(mesh);
      this.stats.verts += geo.getAttribute('position').count;
      this.stats.tris += geo.getAttribute('position').count / 3;
      this.stats.meshes++;
    }

    // ruined streets: craters, wrecks and ash
    const ruinB = new GeoBuilder();
    ruinB.rnd = () => rng.next();
    this.buildCityRuin(ruinB, rng);
    const ruinGeos = ruinB.build();
    const ruinMat = new THREE.MeshStandardMaterial({
      color: 0x8a8681,
      roughness: 1,
      metalness: 0.03,
      vertexColors: true,
    });
    applyBuildBehaviour(ruinMat, 'RUBBLE', this.ruinUniforms, { soot: true });
    for (const [, geo] of ruinGeos) {
      const mesh = new THREE.Mesh(geo, ruinMat);
      mesh.receiveShadow = true;
      mesh.castShadow = true;
      mesh.name = 'city-rubble';
      mesh.userData.uniforms = this.ruinUniforms;
      this.group.add(mesh);
      this.stats.verts += geo.getAttribute('position').count;
      this.stats.tris += geo.getAttribute('position').count / 3;
      this.stats.meshes++;
    }

    // every city surface answers to the dust grade too
    const cityU = makeUniforms();
    for (const mat of Object.values(this.cityMats)) {
      if (mat === this.cityMats.lamp) continue;
      applyBuildBehaviour(mat, 'NONE', cityU);
    }
    this.cityUniforms = cityU;

    // lamps get switched at night
    this.lamps = this.cityMats.lamp as THREE.MeshStandardMaterial;

    for (const spec of this.plan.buildings) {
      const inst = createBuilding(spec);
      this.buildings.push(inst);
      this.group.add(inst.group);
      this.stats.verts += inst.vertCount;
      this.stats.tris += inst.tris;
      this.stats.meshes += inst.group.children.length;
    }
  }

  private buildGround(b: GeoBuilder, rng: Rng) {
    // large enough that the edge sits beyond the fog
    b.box('ground', 0, -0.4, 0, 3600, 0.6, 3600, 0, { color: 0x7c7d75, seed: rng.next() });
  }

  private buildStreets(b: GeoBuilder, rng: Rng) {
    const P = this.plan.pitch;
    const B = this.plan.blockSize;
    const R = this.plan.roadW;
    const ext = 2 * P + B / 2 + R;

    const roads: { x: number; z: number }[] = [];
    for (let k = -2; k <= 1; k++) {
      roads.push({ x: k * P + P / 2, z: 0 });
      roads.push({ x: 0, z: k * P + P / 2 });
    }
    roads.push({ x: -ext + R / 2, z: 0 });
    roads.push({ x: ext - R / 2, z: 0 });
    roads.push({ x: 0, z: -ext + R / 2 });
    roads.push({ x: 0, z: ext - R / 2 });

    const L = ext * 2;
    for (const r of roads) {
      if (r.x !== 0) {
        b.box('road', r.x, 0, 0, R, 0.16, L, 0, { color: 0x45474b, seed: rng.next() });
        // centre line dashes
        for (let t = -ext + 6; t < ext; t += 10) {
          b.box('road', r.x, 0.09, t, 0.22, 0.02, 4.6, 0, { color: 0xd9d5c4, seed: rng.next() });
        }
      } else {
        b.box('road', 0, 0, r.z, L, 0.16, R, 0, { color: 0x45474b, seed: rng.next() });
        for (let t = -ext + 6; t < ext; t += 10) {
          b.box('road', t, 0.09, r.z, 4.6, 0.02, 0.22, 0, { color: 0xd9d5c4, seed: rng.next() });
        }
      }
    }

    // sidewalks around each block
    for (const block of this.plan.blocks) {
      const half = B / 2;
      const sw = 4;
      const y = 0.16;
      const sides: [number, number, number, number][] = [
        [block.x, block.z - half + sw / 2, B, sw],
        [block.x, block.z + half - sw / 2, B, sw],
        [block.x - half + sw / 2, block.z, sw, B - sw * 2],
        [block.x + half - sw / 2, block.z, sw, B - sw * 2],
      ];
      for (const [x, z, sx, sz] of sides) {
        b.box('ground', x, y / 2, z, sx, y, sz, 0, {
          color: 0xb0aca3,
          seed: rng.next(),
        });
      }
      // curb line
      b.box('ground', block.x, 0.17, block.z - half + 0.12, B, 0.05, 0.16, 0, {
        color: 0x8f8b83,
        seed: rng.next(),
      });

      // crosswalks on the approaches
      const dirs: [number, number, number, number][] = [
        [0, -half - R / 2, 1, 0],
        [0, half + R / 2, 1, 0],
        [-half - R / 2, 0, 0, 1],
        [half + R / 2, 0, 0, 1],
      ];
      for (const [dx, dz, ax] of dirs) {
        for (let s = -4; s <= 4; s++) {
          if (ax === 1) {
            b.box('road', block.x + dx, 0.1, block.z + dz + s * 1.1, R - 3, 0.02, 0.55, 0, {
              color: 0xd7d3c2,
              seed: rng.next(),
            });
          } else {
            b.box('road', block.x + dx + s * 1.1, 0.1, block.z + dz, 0.55, 0.02, R - 3, 0, {
              color: 0xd7d3c2,
              seed: rng.next(),
            });
          }
        }
      }
    }
  }

  private buildStreetFurniture(b: GeoBuilder, rng: Rng) {
    const B = this.plan.blockSize;
    for (const block of this.plan.blocks) {
      const half = B / 2;
      const inset = 1.6;
      for (let side = 0; side < 4; side++) {
        const along = 4;
        for (let s = 0; s < along; s++) {
          const t = -half + 8 + (s * (B - 16)) / Math.max(1, along - 1);
          let x = 0;
          let z = 0;
          let ang = 0;
          if (side === 0) {
            x = block.x + t;
            z = block.z - half + inset;
            ang = 0;
          } else if (side === 1) {
            x = block.x + t;
            z = block.z + half - inset;
            ang = 0;
          } else if (side === 2) {
            x = block.x - half + inset;
            z = block.z + t;
            ang = Math.PI / 2;
          } else {
            x = block.x + half - inset;
            z = block.z + t;
            ang = Math.PI / 2;
          }
          if (rng.chance(0.55)) this.tree(b, rng, x, z);
          else if (rng.chance(0.5)) this.streetLight(b, rng, x, z, ang);
        }
      }
      // benches / bins on the sidewalk
      for (let k = 0; k < 2; k++) {
        const t = rng.range(-half + 10, half - 10);
        const z = block.z + (rng.chance(0.5) ? 1 : -1) * (half - 2.2);
        b.box('ground', block.x + t, 0.62, z, 2.0, 0.12, 0.55, 0, { color: 0x8a7050, seed: rng.next() });
        b.box('metal', block.x + t, 0.35, z, 1.9, 0.4, 0.1, 0, { color: 0x5d6469, seed: rng.next() });
      }
    }

    // parked cars along the kerbs
    for (let k = 0; k < 46; k++) {
      const block = rng.pick(this.plan.blocks);
      const half = this.plan.blockSize / 2;
      const dir = rng.chance(0.5);
      const x = dir ? block.x + rng.range(-half + 6, half - 6) : block.x + (rng.chance(0.5) ? 1 : -1) * (half + 4.4);
      const z = dir ? block.z + (rng.chance(0.5) ? 1 : -1) * (half + 4.4) : block.z + rng.range(-half + 6, half - 6);
      this.car(b, rng, x, z, dir ? Math.PI / 2 : 0);
    }
  }

  private tree(b: GeoBuilder, rng: Rng, x: number, z: number) {
    const h = rng.range(3.0, 5.6);
    const y = 0.16;
    b.cyl('vege', x, y, z, 0.17, 0.13, h * 0.55, 5, {
      color: 0x5e4a36,
      seed: rng.next(),
      pivot: 'bottom',
    });
    const green = rng.chance(0.5) ? 0x4d7a3c : 0x5c8746;
    for (let k = 0; k < 3; k++) {
      const r = (h * 0.32) * (1 - k * 0.22);
      b.cyl('vege', x + rng.range(-0.2, 0.2), y + h * 0.5 + k * r * 0.9, z + rng.range(-0.2, 0.2), r, r * 0.7, r * 1.2, 6, {
        color: green,
        seed: rng.next(),
        caps: true,
      });
    }
  }

  private streetLight(b: GeoBuilder, rng: Rng, x: number, z: number, ang: number) {
    const h = 7.2;
    b.box('metal', x, 0.16, z, 0.16, h, 0.16, 0, { color: 0x555c61, seed: rng.next(), pivot: 'bottom' });
    const ax = Math.sin(ang) * 1.4;
    const az = Math.cos(ang) * 1.4;
    b.box('metal', x + ax / 2, h - 0.2, z + az / 2, Math.abs(ax) + 0.14, 0.12, Math.abs(az) + 0.14, 0, {
      color: 0x555c61,
      seed: rng.next(),
    });
    b.box('lamp', x + ax, h - 0.34, z + az, 0.55, 0.16, 0.55, 0, { color: 0xffe9c0, seed: rng.next() });
  }

  private car(b: GeoBuilder, rng: Rng, x: number, z: number, ry: number) {
    const colors = [0xb8bcc0, 0x2f353a, 0x7f2f2c, 0x2c4457, 0xd6d2c8, 0x4d5a4a, 0x9a8f7a];
    const col = rng.pick(colors);
    b.box('car', x, 0.75, z, 1.85, 0.62, 4.3, ry, { color: col, seed: rng.next() });
    b.box('car', x, 1.22, z - 0.15, 1.7, 0.56, 2.3, ry, { color: 0x2a3036, seed: rng.next() });
    b.box('car', x, 1.28, z - 0.15, 1.62, 0.42, 2.2, ry, { color: 0x40505a, seed: rng.next() });
    for (const sx of [-0.86, 0.86]) {
      for (const sz of [-1.45, 1.45]) {
        const wx = x + (Math.cos(ry) * sx - Math.sin(ry) * sz);
        const wz = z - (Math.sin(ry) * sx + Math.cos(ry) * sz);
        b.cyl('car', wx, 0.36, wz, 0.36, 0.36, 0.24, 6, {
          color: 0x1e2327,
          seed: rng.next(),
          caps: true,
        });
      }
    }
  }

  private buildBlocks(b: GeoBuilder, rng: Rng) {
    for (const block of this.plan.blocks) {
      if (block.kind === 'building') {
        // interior paving is generated by the building itself
        continue;
      }
      if (block.kind === 'park') this.park(b, rng, block);
      else if (block.kind === 'plaza') this.plaza(b, rng, block);
      else this.laydown(b, rng, block);
    }
  }

  private park(b: GeoBuilder, rng: Rng, block: BlockPlan) {
    const s = this.plan.blockSize - 10;
    b.box('vege', block.x, 0.12, block.z, s, 0.18, s, 0, { color: 0x5c8347, seed: rng.next() });
    // paths
    b.box('ground', block.x, 0.24, block.z, s, 0.06, 4.2, 0, { color: 0xc3bcae, seed: rng.next() });
    b.box('ground', block.x, 0.24, block.z, 4.2, 0.06, s, 0, { color: 0xc3bcae, seed: rng.next() });
    // trees + shrubs
    for (let k = 0; k < 26; k++) {
      const x = block.x + rng.range(-s / 2 + 2, s / 2 - 2);
      const z = block.z + rng.range(-s / 2 + 2, s / 2 - 2);
      if (Math.abs(x - block.x) < 3.4 || Math.abs(z - block.z) < 3.4) continue;
      this.tree(b, rng, x, z);
    }
    // fountain
    b.disc('ground', block.x, 0.26, block.z, 6.2, 16, { color: 0xbdb5a6, seed: rng.next() });
    b.cyl('water', block.x, 0.3, block.z, 5.4, 5.4, 0.3, 16, {
      color: 0x2f6f7a,
      seed: rng.next(),
      caps: true,
    });
    b.cyl('ground', block.x, 0.5, block.z, 0.9, 0.5, 1.4, 8, { color: 0xbdb5a6, seed: rng.next(), pivot: 'bottom' });
    // benches
    for (let k = 0; k < 8; k++) {
      const ang = (k / 8) * Math.PI * 2;
      const bx = block.x + Math.cos(ang) * 9;
      const bz = block.z + Math.sin(ang) * 9;
      b.box('ground', bx, 0.62, bz, 1.8, 0.12, 0.5, -ang, { color: 0x8a7050, seed: rng.next() });
      b.box('metal', bx, 0.4, bz, 1.7, 0.4, 0.1, -ang, { color: 0x5d6469, seed: rng.next() });
    }
  }

  private plaza(b: GeoBuilder, rng: Rng, block: BlockPlan) {
    const s = this.plan.blockSize - 8;
    b.box('ground', block.x, 0.14, block.z, s, 0.22, s, 0, { color: 0xc8c2b6, seed: rng.next() });
    // paving bands
    for (let k = -3; k <= 3; k++) {
      b.box('ground', block.x + k * 6, 0.27, block.z, 2.6, 0.04, s, 0, { color: 0x9d968a, seed: rng.next() });
      b.box('ground', block.x, 0.27, block.z + k * 6, s, 0.04, 2.6, 0, { color: 0x9d968a, seed: rng.next() });
    }
    // planters with trees
    for (let k = 0; k < 8; k++) {
      const ang = (k / 8) * Math.PI * 2 + 0.3;
      const px = block.x + Math.cos(ang) * 16;
      const pz = block.z + Math.sin(ang) * 16;
      b.box('ground', px, 0.65, pz, 2.4, 0.9, 2.4, ang, { color: 0x8f887c, seed: rng.next() });
      this.tree(b, rng, px, pz + 0.0);
    }
    // sculpture
    b.box('metal', block.x, 0.3, block.z, 1.4, 7.5, 1.4, 0.4, { color: 0x9aa2a8, seed: rng.next() });
    b.box('metal', block.x, 7.4, block.z, 5.2, 0.7, 0.7, 0.15, { color: 0xb0b7bc, seed: rng.next() });
    b.disc('ground', block.x, 0.3, block.z, 4.2, 12, { color: 0xb3ab9e, seed: rng.next() });
  }

  private laydown(b: GeoBuilder, rng: Rng, block: BlockPlan) {
    const s = this.plan.blockSize - 8;
    b.box('ground', block.x, 0.14, block.z, s, 0.2, s, 0, { color: 0x8f8b80, seed: rng.next() });
    // containers
    for (let k = 0; k < 4; k++) {
      b.box('metal', block.x - s / 3 + k * 3.2, 1.4, block.z - s / 3, 2.8, 2.6, 6.0, 0, {
        color: k % 2 ? 0x4f6f86 : 0x8a8f92,
        seed: rng.next(),
        pivot: 'bottom',
      });
    }
    // pipe stacks and rebar bundles
    for (let k = 0; k < 8; k++) {
      b.cyl('metal', block.x + s / 4 + (k % 4) * 0.5, 0.5, block.z + s / 4 + Math.floor(k / 4) * 0.5, 0.22, 0.22, 6.5, 6, {
        color: 0x9a9fa4,
        seed: rng.next(),
      });
    }
    // fence
    for (let k = -3; k <= 3; k++) {
      b.box('metal', block.x + (k * s) / 7, 1.2, block.z - s / 2 + 0.3, 0.1, 2.4, 0.1, 0, {
        color: 0x6f767c,
        seed: rng.next(),
        pivot: 'bottom',
      });
    }
    b.box('metal', block.x, 2.3, block.z - s / 2 + 0.3, s, 0.08, 0.08, 0, { color: 0x8d949b, seed: rng.next() });
  }

  /** Hazy outer skyline: a coarse grid of background blocks fading into fog. */
  private buildDistant(b: GeoBuilder, rng: Rng) {
    const tones = [0x8e949a, 0x7c838a, 0x9aa0a5, 0x6f767d, 0x868d94, 0x767d84];
    const step = 118;
    for (let gx = -1300; gx <= 1300; gx += step) {
      for (let gz = -1300; gz <= 1300; gz += step) {
        const dist = Math.hypot(gx, gz);
        if (dist < 360) continue;
        if (rng.chance(0.22)) continue;
        const x = gx + rng.range(-16, 16);
        const z = gz + rng.range(-16, 16);
        const w = rng.range(30, 72);
        const d = rng.range(30, 72);
        const near = clamp(1 - (dist - 360) / 1000, 0, 1);
        const h = rng.range(8, 26) * (0.7 + near * 1.9);
        const col = rng.pick(tones);
        b.box('distant', x, 0, z, w, h, d, 0, { color: col, seed: rng.next() });
        if (rng.chance(0.55)) {
          b.box('distant', x + rng.range(-6, 6), h, z + rng.range(-6, 6), w * rng.range(0.3, 0.6), rng.range(2, 8), d * rng.range(0.3, 0.6), 0, {
            color: col,
            seed: rng.next(),
          });
        }
        if (rng.chance(0.35)) {
          b.box('distant', x, h * 0.55, z, w + 0.6, Math.min(1.4, h * 0.05), d + 0.6, 0, {
            color: 0x616970,
            seed: rng.next(),
          });
        }
      }
    }
  }

  private buildCityRuin(b: GeoBuilder, rng: Rng) {
    const ext = 200;
    // craters
    for (let k = 0; k < 26; k++) {
      const x = rng.range(-ext, ext);
      const z = rng.range(-ext, ext);
      const r = rng.range(1.6, 5.5);
      b.disc('rubble', x, 0.03, z, r, 14, {
        fall: rng.range(0.04, 0.35),
        color: 0x35322f,
        seed: rng.next(),
      });
      for (let j = 0; j < 5; j++) {
        const a = rng.range(0, Math.PI * 2);
        b.box('rubble', x + Math.cos(a) * r * rng.range(0.8, 1.5), rng.range(0.1, 0.5), z + Math.sin(a) * r * rng.range(0.8, 1.5), rng.range(0.3, 1.1), 0.3, rng.range(0.3, 1.0), rng.range(0, 3), {
          fall: rng.range(0.05, 0.4),
          color: 0x6a665f,
          seed: rng.next(),
        });
      }
    }
    // ash drifts
    for (let k = 0; k < 40; k++) {
      b.disc('rubble', rng.range(-ext, ext), 0.03, rng.range(-ext, ext), rng.range(3, 12), 10, {
        fall: rng.range(0.15, 0.65),
        color: 0x4a4744,
        seed: rng.next(),
      });
    }
    // wrecked cars
    for (let k = 0; k < 18; k++) {
      const ang = rng.range(0, Math.PI * 2);
      const rad = rng.range(40, 200);
      const x = Math.cos(ang) * rad;
      const z = Math.sin(ang) * rad;
      const ry = rng.range(0, Math.PI);
      const fall = rng.range(0.2, 0.6);
      b.box('rubble', x, 0.6, z, 1.8, 0.7, 4.0, ry, { fall, color: 0x4d4a45, seed: rng.next() });
      b.box('rubble', x, 1.15, z, 1.6, 0.5, 2.1, ry, { fall, color: 0x2e2c2a, seed: rng.next() });
    }
    // fallen street lights
    for (let k = 0; k < 14; k++) {
      const x = rng.range(-190, 190);
      const z = rng.range(-190, 190);
      b.box('rubble', x, 0.2, z, 0.16, 0.16, 7.0, rng.range(0, 3), {
        fall: rng.range(0.1, 0.5),
        color: 0x5b6166,
        seed: rng.next(),
      });
    }
  }

  setProgress(global: number) {
    for (const b of this.buildings) {
      const s = b.spec.schedule;
      const p = clamp((global - s.start) / s.duration, 0, 1);
      b.setProgress(p);
    }
  }

  /** 0..1 dust grade shared by every surface in the scene */
  setAsh(v: number) {
    this.cityUniforms.uAsh.value = v;
    for (const b of this.buildings) b.uniforms.uAsh.value = v;
    this.ruinUniforms.uAsh.value = v;
  }

  setRuin(r: number) {
    for (const b of this.buildings) b.setRuin(r);
    this.ruinUniforms.uRuin.value = r;
    this.ruinUniforms.uShearY.value = 100000;
  }

  setNight(n: number) {
    for (const b of this.buildings) b.setNight(n);
    this.ruinUniforms.uNight.value = n;
    this.lamps.emissive = new THREE.Color(0xffd9a0);
    this.lamps.emissiveIntensity = lerp(0, 3.2, n);
  }

  setCutaway(inst: BuildingInstance | null, plane: THREE.Plane | null) {
    for (const b of this.buildings) {
      const on = b === inst && plane;
      b.setCutaway(on ? plane : null);
      if (on) {
        b.mats.glass!.transparent = false;
        b.mats.glass!.opacity = 1;
      } else {
        b.mats.glass!.transparent = true;
        b.mats.glass!.opacity = 0.84;
      }
      b.mats.glass!.needsUpdate = true;
    }
  }

  updateCranes(time: number) {
    for (const b of this.buildings) b.updateCrane(time);
  }

  pick(origin: THREE.Vector3, dir: THREE.Vector3): BuildingInstance | null {
    const ray = new THREE.Ray();
    ray.set(origin, dir.clone().normalize());
    let best: BuildingInstance | null = null;
    let bestT = Infinity;
    const hit = new THREE.Vector3();
    for (const b of this.buildings) {
      if (ray.intersectBox(b.pickBox, hit)) {
        const t = hit.distanceTo(origin);
        if (t < bestT) {
          bestT = t;
          best = b;
        }
      }
    }
    return best;
  }

  dispose() {
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) m.geometry?.dispose();
    });
    for (const b of this.buildings) {
      for (const mat of Object.values(b.mats)) mat?.dispose();
    }
    for (const mat of Object.values(this.cityMats)) mat.dispose();
  }
}
