import * as THREE from 'three';
import { GeoBuilder, type Bucket } from '../core/builder';
import { createBuildingMaterials, createDepthMaterial, type BucketMaterials, type BuildUniforms } from '../core/materials';
import { Rng, clamp } from '../core/rng';
import { BuildingPlan, PHASE } from './plan';
import type { BuildingSpec } from './spec';
import { buildStructure } from './parts/structure';
import { buildFacade } from './parts/facade';
import { buildLobby } from './parts/lobby';
import { buildRoof, buildRoofLights } from './parts/roof';
import { buildInterior } from './parts/interior';
import { buildMEP } from './parts/mep';
import { buildRebar } from './parts/rebar';
import { buildSite } from './parts/site';
import { buildScaffold, buildHoist, buildSitePlant } from './parts/equipment';
import { buildRubble } from './parts/rubble';
import { buildCrane } from './parts/crane';
import type { BuildCtx } from './parts/ctx';

const MAT_FOR: Record<string, keyof BucketMaterials> = {
  concrete: 'concrete',
  glass: 'glass',
  metal: 'metal',
  mullion: 'mullion',
  clad: 'clad',
  rebar: 'rebar',
  pipe: 'pipe',
  interior: 'interior',
  rubble: 'rubble',
  site: 'site',
  plate: 'plate',
  light: 'light',
};

export interface BuildingInstance {
  spec: BuildingSpec;
  plan: BuildingPlan;
  group: THREE.Group;
  uniforms: BuildUniforms;
  mats: BucketMaterials;
  pickBox: THREE.Box3;
  meshes: Map<Bucket, THREE.Mesh>;
  craneMast: THREE.Mesh;
  craneJib: THREE.Object3D | null;
  craneMastTop: number;
  progress: number;
  ruin: number;
  vertCount: number;
  tris: number;
  setProgress(p: number): void;
  setRuin(r: number): void;
  setNight(n: number): void;
  setVisible(visible: boolean): void;
  setCutaway(plane: THREE.Plane | null): void;
  updateCrane(time: number): void;
}

export function createBuilding(spec: BuildingSpec): BuildingInstance {
  const plan = new BuildingPlan(spec);
  const rng = new Rng(spec.seed);
  const b = new GeoBuilder();
  b.rnd = () => rng.next();
  const ctx: BuildCtx = { b, plan, spec, rng };

  buildStructure(ctx);
  buildFacade(ctx);
  buildLobby(ctx);
  buildRoof(ctx);
  buildRoofLights(ctx);
  buildInterior(ctx);
  buildMEP(ctx);
  buildRebar(ctx);
  buildSite(ctx);
  buildScaffold(ctx);
  buildHoist(ctx);
  buildSitePlant(ctx);
  buildRubble(ctx);

  const geometries = b.build();
  const { mats, uniforms } = createBuildingMaterials();
  const depthFor: Record<string, THREE.MeshDepthMaterial> = {
    concrete: createDepthMaterial('SHEAR', uniforms),
    metal: createDepthMaterial('SHEAR', uniforms),
    mullion: createDepthMaterial('SHATTER', uniforms),
    glass: createDepthMaterial('SHATTER', uniforms),
    clad: createDepthMaterial('SHATTER', uniforms),
    rebar: createDepthMaterial('REBAR', uniforms),
    pipe: createDepthMaterial('NONE', uniforms),
    interior: createDepthMaterial('SHATTER', uniforms),
    rubble: createDepthMaterial('RUBBLE', uniforms),
    site: createDepthMaterial('SITE', uniforms),
    plate: createDepthMaterial('PLATE', uniforms),
    light: createDepthMaterial('LIGHT', uniforms),
    crane: createDepthMaterial('CRANE', uniforms),
  };
  uniforms.uFloorH.value = spec.floorH;
  uniforms.uBayW.value = spec.volumes[0].facade.bayW;
  uniforms.uTopY.value = plan.topY;
  uniforms.uAnim.value = clamp(2.5 / plan.floors, 0.006, 0.02);
  uniforms.uSeed.value = (spec.seed % 1000) / 100;
  uniforms.uProgress.value = 0;

  const group = new THREE.Group();
  group.position.set(spec.x, 0, spec.z);
  group.rotation.y = spec.rot;
  group.name = `building-${spec.id}-${spec.name}`;

  let vertCount = 0;
  let tris = 0;
  const meshes = new Map<Bucket, THREE.Mesh>();
  for (const [bucket, geo] of geometries) {
    const key = MAT_FOR[bucket as Bucket];
    const mat = key ? mats[key] : undefined;
    if (!mat) continue;
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = bucket !== 'glass' && bucket !== 'light';
    mesh.receiveShadow = bucket !== 'light';
    mesh.customDepthMaterial = depthFor[bucket] ?? depthFor.concrete;
    mesh.name = `${spec.name}-${bucket}`;
    mesh.userData.uniforms = uniforms;
    group.add(mesh);
    meshes.set(bucket as Bucket, mesh);
    vertCount += geo.getAttribute('position').count;
    tris += geo.getAttribute('position').count / 3;
  }

  // tower crane
  const crane = buildCrane(plan, rng);
  const mast = new THREE.Mesh(crane.mast, mats.crane!);
  mast.name = 'crane-mast';
  mast.userData.uniforms = uniforms;
  mast.customDepthMaterial = depthFor.crane;
  mast.castShadow = true;
  mast.receiveShadow = true;
  group.add(mast);
  const jibGroup = new THREE.Group();
  const jib = new THREE.Mesh(crane.jib, mats.crane!);
  jib.name = 'crane-jib';
  jib.userData.uniforms = uniforms;
  jib.customDepthMaterial = depthFor.crane;
  jib.castShadow = true;
  jibGroup.add(jib);
  jibGroup.position.set(crane.offsetX, crane.mastTop, 0);
  jibGroup.rotation.y = rng.range(0, Math.PI * 2);
  group.add(jibGroup);

  const pickBox = new THREE.Box3(
    new THREE.Vector3(spec.x - spec.lot.w / 2, 0, spec.z - spec.lot.d / 2),
    new THREE.Vector3(spec.x + spec.lot.w / 2, plan.topY + 4, spec.z + spec.lot.d / 2),
  );

  const inst: BuildingInstance = {
    spec,
    plan,
    group,
    uniforms,
    mats,
    pickBox,
    meshes,
    craneMast: mast,
    craneJib: jibGroup,
    craneMastTop: crane.mastTop,
    progress: 0,
    ruin: 0,
    vertCount,
    tris,
    setProgress(p: number) {
      inst.progress = p;
      uniforms.uProgress.value = p;
    },
    setRuin(r: number) {
      inst.ruin = r;
      uniforms.uRuin.value = r;
      const survive = 1 - r * (0.46 + 0.5 * spec.ruinBias);
      uniforms.uShearY.value = r < 0.005 ? plan.topY + 500 : plan.topY * clamp(survive, 0.02, 1);
    },
    setNight(n: number) {
      uniforms.uNight.value = n;
    },
    setVisible(visible: boolean) {
      group.visible = visible;
    },
    setCutaway(plane: THREE.Plane | null) {
      for (const m of Object.values(mats)) {
        if (!m) continue;
        m.clippingPlanes = plane ? [plane] : [];
        m.needsUpdate = true;
      }
    },
    updateCrane(time: number) {
      if (!jibGroup) return;
      const p = inst.progress;
      const built = plan.builtHeight(p);
      const active = p > 0.015 && p < 0.9 && inst.ruin < 0.02;
      jibGroup.visible = active;
      if (!active) return;
      jibGroup.position.y = clamp(built + 14.5, 16, crane.mastTop);
      jibGroup.rotation.y = time * 0.09 + spec.id * 1.7;
    },
  };
  inst.setProgress(0);
  return inst;
}

/** Short human readable schedule used by the inspector panel. */
export function buildingFacts(inst: BuildingInstance) {
  const { spec, plan } = inst;
  const f = plan.floors;
  return {
    name: spec.name,
    floors: f,
    height: Math.round(plan.topY),
    gfa: Math.round(plan.floorArea),
    program: spec.program,
    structure: 'RC flat-slab frame + shear-wall core, bored piles',
    facade: spec.volumes[0].facade.style,
    core: `${spec.core.w.toFixed(1)} × ${spec.core.d.toFixed(1)} m`,
    floorsBuilt: Math.round(clamp((inst.progress - PHASE.structStart) / (PHASE.structEnd - PHASE.structStart), 0, 1) * f),
    ruin: inst.ruin,
  };
}
