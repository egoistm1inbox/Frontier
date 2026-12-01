/**
 * Procedural 3D Fungi Mesher (`FungiMesher`).
 *
 * Synthesizes 10 anatomically distinct macrofungi fruiting bodies:
 *   1. `amanita_muscaria`      — Volva + bulb, fibrous stipe with skirt annulus, scarlet warty
 *                                convex pileus & free ivory gill lamellae
 *   2. `boletus_edulis`        — Reticulated club stipe, caramel bun pileus & olive sponge pore mouth
 *   3. `coprinus_comatus`      — Tall hollow stipe + ring, shaggy elongated bell with upturned
 *                                scales & deliquescing charcoal ink gills
 *   4. `cantharellus_cibarius` — Solid tapering stipe, apricot trumpet funnel & forking
 *                                decurrent false-gill ridges
 *   5. `morchella_esculenta`   — Waxy hollow stipe & honeycomb-pitted conic cap with dark pits
 *   6. `ramaria_rosea`         — Watertight closed 2-manifold welded dichotomous rose spindle clubs
 *   7. `lycoperdon_perlatum`   — Sterile pedestal, gem-studded puffball body & apical pore crater
 *   8. `trametes_versicolor`   — Decaying wood stub + stacked zonate concentric fan shelf brackets
 *   9. `hericium_erinaceus`    — Woody anchor, snowy cushion mass & pendant icicle spine cascades
 *  10. `mycena_chlorophos`     — Debris mound, wiry curved stipes, striate ghost bonnets &
 *                                bioluminescent glowing gill plates
 *
 * All species drive isometric SO(3) Rodrigues wind kinematics around a unified substrate
 * `groundOrigin` with `flutter = 0` at every organ attachment (`0.000 mm` seam separation).
 * Rigid fleshy stipes, puffballs & leathery brackets stay stiff while gills, spines,
 * caps & delicate bonnets sway in the breeze.
 */

import {
  CurveLine,
  DEG2RAD,
  GOLDEN_ANGLE,
  RGB,
  TAU,
  UP,
  V3,
  add,
  addScaled,
  anyPerpendicular,
  clamp,
  clone,
  cross,
  growCurve,
  hexToLinearRgb,
  lengthSq,
  lerp as lerpV3,
  lerp1,
  mixRgb,
  normalize,
  projectOnPlane,
  saturate,
  scale,
  smoothstep,
  sub,
  v3,
} from '../core/math';
import { PartMesh } from '../core/mesh';
import { fbm3 } from '../core/noise';
import { Random } from '../core/random';
import {
  WeldedMeshConfig,
  WeldedMesher,
  WeldedNode,
  WeldedStem,
  sampleWeldedStem,
  validateWeldedManifold,
} from '../core/weldedManifold';
import { HostSubstrate } from '../substrates/substrate';
import { FungiParams } from './fungiParams';

export interface FungiStats {
  stipesOrTrunks: number;
  capsOrShelves: number;
  gillsOrSpines: number;
  ornaments: number;
  weldedJunctions: number;
  closedManifold: boolean;
}

export interface BuiltFungi {
  parts: PartMesh[];
  stats: FungiStats;
}

type WindVec = [number, number, number, number];

export class FungiMesher {
  private readonly p: FungiParams;
  private readonly rng: Random;
  private readonly substrate: HostSubstrate;
  private readonly colonyPhase: number;
  private groundOrigin: V3 = v3(0, 0, 0);
  private nextStemId = 1;
  private stats: FungiStats = {
    stipesOrTrunks: 0,
    capsOrShelves: 0,
    gillsOrSpines: 0,
    ornaments: 0,
    weldedJunctions: 0,
    closedManifold: true,
  };

  constructor(params: FungiParams, seed: number, substrate: HostSubstrate) {
    this.p = params;
    this.rng = new Random((seed ^ 0x51f3d2a7) >>> 0);
    this.substrate = substrate;
    this.colonyPhase = this.rng.range(0.05, 0.12);
  }

  build(layerId: string): BuiltFungi {
    const p = this.p;
    const tier = clamp(Math.round(p.detailTier), 1, 4);

    const isAmanita = p.species === 'amanita_muscaria';
    const isBolete = p.species === 'boletus_edulis';
    const isInkCap = p.species === 'coprinus_comatus';
    const isChanterelle = p.species === 'cantharellus_cibarius';
    const isMorel = p.species === 'morchella_esculenta';
    const isRamaria = p.species === 'ramaria_rosea';
    const isPuffball = p.species === 'lycoperdon_perlatum';
    const isTurkeyTail = p.species === 'trametes_versicolor';
    const isLionsMane = p.species === 'hericium_erinaceus';
    const isMycena = p.species === 'mycena_chlorophos';

    const holdfastName = isAmanita
      ? 'Sacred Volva & Mycelial Threads'
      : isBolete
        ? 'Basal Mycelium Bulb'
        : isInkCap
          ? 'Bulbous Mycelial Base'
          : isChanterelle
            ? 'White Mycelium Felt'
            : isMorel
              ? 'Hypogeous Mycelial Node'
              : isRamaria
                ? 'Welded Dichotomous Rose Spindle Clubs'
                : isPuffball
                  ? 'Rhizomorphic Mycelial Cords'
                  : isTurkeyTail
                    ? 'Decaying Wood Stub & Mycelium'
                    : isLionsMane
                      ? 'Rotting Log Anchor & Mycelium'
                      : 'Woody Debris & Ghost Mycelium';

    const stipeName = isAmanita
      ? 'Fibrous White Stipe & Skirt Ring'
      : isBolete
        ? 'Reticulated Club Stipe'
        : isInkCap
          ? 'Hollow Fluted Stipe & Ring'
          : isChanterelle
            ? 'Solid Tapering Apricot Stipe'
            : isMorel
              ? 'Furrowed Cream Hollow Stipe'
              : isRamaria
                ? 'Fleshy Rose Trunco-Base'
                : isPuffball
                  ? 'Short Sterile Pearl Base'
                  : isTurkeyTail
                    ? 'Woody Sessile Attachment Pads'
                    : isLionsMane
                      ? 'Snowy Cushion Core Mass'
                      : 'Wiry Curved Ghost Stipes';

    const capsName = isAmanita
      ? 'Scarlet Warty Convex Pileus'
      : isBolete
        ? 'Caramel Bun Pileus'
        : isInkCap
          ? 'Shaggy Elongated Silver Bell'
          : isChanterelle
            ? 'Apricot Trumpet Funnel'
            : isMorel
              ? 'Honeycomb Pitted Conic Cap'
              : isRamaria
                ? 'Fertile Rose Club Tips'
                : isPuffball
                  ? 'Pearl Gem-Studded Puffball Body'
                  : isTurkeyTail
                    ? 'Zonate Turkey-Tail Fan Shelves'
                    : isLionsMane
                      ? 'Snowy Sponge Cushion Lobes'
                      : 'Striate Ghost Bonnet Pilei';

    const hymeniumName = isAmanita
      ? 'Free Ivory Gill Lamellae'
      : isBolete
        ? 'Olive Sponge Pore Mouth'
        : isInkCap
          ? 'Deliquescing Charcoal Ink Gills'
          : isChanterelle
            ? 'Forking Decurrent False-Gill Ridges'
            : isMorel
              ? 'Dark Hollow Inner Chamber'
              : isRamaria
                ? 'Rose Hymenial Spore Bloom'
                : isPuffball
                  ? 'Gem Spines & Apical Pore'
                  : isTurkeyTail
                    ? 'White Pore Undersides'
                    : isLionsMane
                      ? 'Pendant Icicle Spine Cascades'
                      : 'Bioluminescent Gill Plates';

    const holdfastMesh = new PartMesh(
      `${layerId}:holdfast`,
      holdfastName,
      'botanical',
      layerId,
      'roots',
      p.hueHoldfast,
    );
    const stipeMesh = new PartMesh(
      `${layerId}:stipe`,
      stipeName,
      'botanical',
      layerId,
      'tussock',
      p.hueHoldfast,
    );
    const capsMesh = new PartMesh(
      `${layerId}:caps`,
      capsName,
      'botanical',
      layerId,
      'leaf',
      p.huePrimary,
    );
    const hymeniumMesh = new PartMesh(
      `${layerId}:hymenium`,
      hymeniumName,
      'botanical',
      layerId,
      'sparkles',
      p.hueAccent,
    );

    const groundSample = this.substrate.sampleSurface(0.5, 0.5);
    this.groundOrigin = clone(groundSample.pos);

    switch (p.species) {
      case 'amanita_muscaria':
        this.buildAmanitaMuscaria(tier, holdfastMesh, stipeMesh, capsMesh, hymeniumMesh);
        break;
      case 'boletus_edulis':
        this.buildBoletusEdulis(tier, holdfastMesh, stipeMesh, capsMesh, hymeniumMesh);
        break;
      case 'coprinus_comatus':
        this.buildCoprinusComatus(tier, holdfastMesh, stipeMesh, capsMesh, hymeniumMesh);
        break;
      case 'cantharellus_cibarius':
        this.buildCantharellusCibarius(tier, holdfastMesh, stipeMesh, capsMesh, hymeniumMesh);
        break;
      case 'morchella_esculenta':
        this.buildMorchellaEsculenta(tier, holdfastMesh, stipeMesh, capsMesh, hymeniumMesh);
        break;
      case 'ramaria_rosea':
        this.buildRamariaRosea(tier, holdfastMesh, stipeMesh, capsMesh, hymeniumMesh);
        break;
      case 'lycoperdon_perlatum':
        this.buildLycoperdonPerlatum(tier, holdfastMesh, stipeMesh, capsMesh, hymeniumMesh);
        break;
      case 'trametes_versicolor':
        this.buildTrametesVersicolor(tier, holdfastMesh, stipeMesh, capsMesh, hymeniumMesh);
        break;
      case 'hericium_erinaceus':
        this.buildHericiumErinaceus(tier, holdfastMesh, stipeMesh, capsMesh, hymeniumMesh);
        break;
      case 'mycena_chlorophos':
        this.buildMycenaChlorophos(tier, holdfastMesh, stipeMesh, capsMesh, hymeniumMesh);
        break;
    }

    holdfastMesh.metaLabel = isRamaria
      ? `${this.stats.weldedJunctions} welded collars`
      : 'anchored mycelium';
    stipeMesh.metaLabel = `${this.stats.stipesOrTrunks} stipes`;
    capsMesh.metaLabel = `${this.stats.capsOrShelves} caps`;
    hymeniumMesh.metaLabel = `${this.stats.gillsOrSpines.toLocaleString('en-US')} organs`;

    return {
      parts: [holdfastMesh, stipeMesh, capsMesh, hymeniumMesh],
      stats: this.stats,
    };
  }

  // ===========================================================================
  // Colony Layout Helper — golden-angle trove scattered across host substrate
  // ===========================================================================

  private layoutColony(reach: number, siteCount?: number): { pos: V3; yaw: number; scale: number; idx: number }[] {
    const p = this.p;
    const count = Math.max(1, Math.round(siteCount ?? p.colonyCount));
    const S = Math.max(0.3, this.substrate.params.size);
    const sites: { pos: V3; yaw: number; scale: number; idx: number }[] = [];
    for (let i = 0; i < count; i++) {
      const sRng = this.rng.fork(0x5f10 + i * 71);
      const az = i * GOLDEN_ANGLE + sRng.range(-0.28, 0.28);
      const rr = count === 1 ? 0 : reach * Math.sqrt((i + 0.5) / count) * sRng.vary(1.0, 0.2);
      const dx = Math.cos(az) * rr;
      const dz = Math.sin(az) * rr;
      const u = clamp(0.5 + dx / (2.3 * S), 0.04, 0.96);
      const v = clamp(0.5 + dz / (2.3 * S), 0.04, 0.96);
      const gp = this.substrate.sampleSurface(u, v).pos;
      sites.push({
        pos: v3(gp.x, gp.y + 0.002, gp.z),
        yaw: sRng.range(0, TAU),
        scale: count === 1 ? 1.0 : sRng.vary(1.0, 0.22),
        idx: i,
      });
    }
    return sites;
  }

  /** Height-factored wind flex: 0 at ground anchor → tipGain at organ apex. */
  private evalFlex(pos: V3, H: number, tipGain: number): number {
    const h01 = saturate((pos.y - this.groundOrigin.y) / Math.max(0.04, H));
    return smoothstep(0.03, 0.18, h01) * Math.pow(h01, 1.45) * tipGain;
  }

  /** Colony scatter reach multiplier from host substrate footprint. */
  private siteScale(): number {
    return clamp(Math.sqrt(Math.max(0.3, this.substrate.params.size)) * 0.8, 0.7, 1.5);
  }

  // ===========================================================================
  // 1. FLY AGARIC (Amanita muscaria)
  // ===========================================================================
  private buildAmanitaMuscaria(
    tier: number,
    holdfastMesh: PartMesh,
    stipeMesh: PartMesh,
    capsMesh: PartMesh,
    hymeniumMesh: PartMesh,
  ): void {
    const p = this.p;
    const colVolva = hexToLinearRgb(p.hueHoldfast);
    const colStipe = mixRgb(colVolva, hexToLinearRgb(p.hueSecondary), 0.55);
    const colCap = hexToLinearRgb(p.huePrimary);
    const colCapMargin = mixRgb(colCap, hexToLinearRgb(p.hueSecondary), 0.42);
    const colGill = hexToLinearRgb(p.hueSecondary);
    const colWart = hexToLinearRgb(p.hueAccent);
    const colRing = mixRgb(colStipe, colWart, 0.4);

    const H = Math.max(0.1, p.colonyHeight);
    const swayGain = 0.5 * p.windSway;
    const sites = this.layoutColony(0.30 * p.canopySpread * this.siteScale());

    for (const site of sites) {
      const g = site.idx;
      const cRng = this.rng.fork(0xa100 + g * 53);
      const h = H * site.scale * cRng.vary(1.0, 0.12);
      const lean = (p.windLeanDeg * DEG2RAD * 0.5) + cRng.range(-0.06, 0.06);
      const leanDir = normalize(v3(Math.cos(site.yaw + 1.2), 0, Math.sin(site.yaw + 1.2)));
      const stipeR = h * 0.075 * cRng.vary(1.0, 0.1);
      const capR = h * 0.46 * p.canopySpread * cRng.vary(1.0, 0.08);

      const stipeInit = normalize(add(scale(UP, Math.cos(lean)), scale(leanDir, Math.sin(lean))));
      const stipeCurve = growCurve(
        add(site.pos, v3(0, -0.006, 0)),
        stipeInit,
        anyPerpendicular(stipeInit),
        h,
        tier >= 3 ? 16 : 11,
        (t0, t1) => ({
          pitch: (lean * 0.3 + Math.sin(t1 * Math.PI * 1.1) * 0.05) * (t1 - t0),
          yaw: 0.1 * Math.cos(t1 * Math.PI) * (t1 - t0),
        }),
      );

      // Sacred basal volva cup + mycelial threads
      this.emitClosedOvoid(
        holdfastMesh,
        add(site.pos, v3(0, -0.004, 0)),
        UP,
        h * 0.16,
        stipeR * 2.3,
        tier >= 3 ? 12 : 9,
        5,
        mixRgb(colVolva, hexToLinearRgb('#2a2118'), 0.3),
        colVolva,
        0.7,
        0.16,
        [0, 0, this.colonyPhase, 0],
      );
      const nThreads = tier >= 3 ? 7 : 4;
      for (let t = 0; t < nThreads; t++) {
        const tRng = cRng.fork(0x31 + t * 17);
        const az = t * GOLDEN_ANGLE;
        const start = add(site.pos, v3(Math.cos(az) * stipeR * 1.6, 0.004, Math.sin(az) * stipeR * 1.6));
        const end = add(site.pos, v3(Math.cos(az) * stipeR * 5.5, 0.001, Math.sin(az) * stipeR * 5.5));
        const mid = lerpV3(start, end, 0.5);
        const threadCurve = this.curveFromPoints([
          start,
          add(mid, v3(tRng.range(-0.01, 0.01), 0.004, tRng.range(-0.01, 0.01))),
          end,
        ]);
        this.emitClosedTube(
          holdfastMesh,
          threadCurve,
          (u) => Math.max(0.0012, stipeR * 0.16 * (1 - 0.7 * u)),
          4,
          () => mixRgb(colVolva, hexToLinearRgb('#f2ead8'), 0.35),
          0,
          0,
          this.colonyPhase,
          0.8,
          0.2,
        );
      }
      this.stats.stipesOrTrunks++;

      // Fibrous tapering stipe
      this.emitClosedTube(
        stipeMesh,
        stipeCurve,
        (t) => stipeR * (1.35 - 0.62 * Math.pow(t, 1.3)) * (1 + 0.06 * Math.sin(t * 18)),
        tier >= 3 ? 14 : 10,
        (t) => mixRgb(colStipe, mixRgb(colStipe, colRing, 0.35), smoothstep(0.4, 0.9, t)),
        0,
        swayGain * 0.8,
        this.colonyPhase,
        0.55,
        0.5,
      );

      // Flared skirt annulus (ring) hanging below the cap
      const ringT = 0.74;
      const ringFr = stipeCurve.atT(ringT);
      const ringR = stipeR * 2.6;
      const nRing = tier >= 3 ? 18 : 13;
      const ringRows: number[][] = [];
      for (let r = 0; r <= 2; r++) {
        const rf = r / 2;
        const row: number[] = [];
        for (let j = 0; j < nRing; j++) {
          const th = (j / nRing) * TAU;
          const wavy = 1 + 0.1 * Math.sin(th * 5 + 0.6);
          const rr = lerp1(stipeR * 1.15, ringR * wavy, Math.pow(rf, 0.7));
          const yy = ringFr.pos.y + lerp1(0.012 * h, -0.02 * h, rf);
          const pt = v3(
            ringFr.pos.x + Math.cos(th) * rr,
            yy,
            ringFr.pos.z + Math.sin(th) * rr,
          );
          const flex = this.evalFlex(pt, h, swayGain * 0.9);
          row.push(
            stipeMesh.addVertex({
              x: pt.x, y: pt.y, z: pt.z,
              nx: Math.cos(th), ny: -0.4, nz: Math.sin(th),
              tx: -Math.sin(th), ty: 0, tz: Math.cos(th),
              u: j / nRing, v: rf,
              color: mixRgb(colRing, colWart, rf * 0.4),
              wind: [ringT + rf * 0.1, flex, this.colonyPhase, 0],
              pivot: this.groundOrigin,
              roughness: 0.5,
              translucency: 0.55,
              detailMetric: 0.7,
              anatomyLevel: 3,
            }),
          );
        }
        ringRows.push(row);
      }
      for (let r = 0; r < 2; r++) {
        for (let j = 0; j < nRing; j++) {
          const j1 = (j + 1) % nRing;
          stipeMesh.addQuad(ringRows[r][j], ringRows[r][j1], ringRows[r + 1][j1], ringRows[r + 1][j]);
        }
      }
      this.stats.ornaments++;

      // Convex scarlet pileus with margin striation & roll-under
      const capAttach = stipeCurve.atT(0.985);
      const capH = capR * 0.72;
      const cols = tier >= 3 ? 56 : 36;
      const rows = tier >= 3 ? 14 : 9;
      const capFlex = this.evalFlex(add(capAttach.pos, v3(0, capH, 0)), h, swayGain);
      const posGrid: V3[][] = [];
      const colGrid: RGB[][] = [];
      const windGrid: WindVec[][] = [];
      for (let r = 0; r <= rows; r++) {
        const t = r / rows; // 0 = apex → 1 = margin
        const pRow: V3[] = [];
        const cRow: RGB[] = [];
        const wRow: WindVec[] = [];
        // Convex hemisphere profile rolling under at the margin
        const yProf = capH * Math.sqrt(Math.max(0, 1 - t * t)) - capH * 0.16 * Math.pow(t, 3.0);
        const rProf = capR * Math.pow(t, 0.92);
        for (let c = 0; c <= cols; c++) {
          const th = (c / cols) * TAU;
          const striate = 1 + 0.02 * Math.cos(th * 26) * smoothstep(0.7, 1.0, t);
          const rr = rProf * striate;
          const pt = add(capAttach.pos, v3(Math.cos(th) * rr, yProf, Math.sin(th) * rr));
          const band = smoothstep(0.55, 1.0, t) * 0.5 + 0.5 * Math.pow(0.5 + 0.5 * Math.cos(th * 9 + 1.4), 3.0) * smoothstep(0.2, 0.75, t);
          let col = mixRgb(colCap, colCapMargin, band * 0.55);
          col = mixRgb(col, colWart, smoothstep(0.86, 1.0, t) * 0.25);
          pRow.push(pt);
          cRow.push(col);
          wRow.push([0.95, capFlex, this.colonyPhase, 0]);
        }
        posGrid.push(pRow);
        colGrid.push(cRow);
        windGrid.push(wRow);
      }
      this.emitSurfaceGrid(capsMesh, posGrid, colGrid, windGrid, 0.42, Math.max(0.4, p.translucency));
      this.stats.capsOrShelves++;

      // White warty universal-veil patches scattered over the pileus
      const nWarts = Math.round((tier >= 3 ? 26 : 15) * p.vesicleAbundance);
      for (let w = 0; w < nWarts; w++) {
        const wRng = cRng.fork(0x77 + w * 29);
        const wt = Math.sqrt(wRng.range(0.03, 0.88));
        const th = w * GOLDEN_ANGLE + wRng.range(-0.2, 0.2);
        const yProf = capH * Math.sqrt(Math.max(0, 1 - wt * wt)) - capH * 0.16 * Math.pow(wt, 3.0);
        const rr = capR * Math.pow(wt, 0.92);
        const base = add(capAttach.pos, v3(Math.cos(th) * rr, yProf, Math.sin(th) * rr));
        const nrm = normalize(v3(Math.cos(th) * 0.7, 0.72, Math.sin(th) * 0.7));
        const wLen = capR * 0.09 * wRng.vary(1.0, 0.3);
        this.emitClosedOvoid(
          capsMesh,
          addScaled(base, nrm, -wLen * 0.2),
          nrm,
          wLen,
          wLen * 0.62,
          5,
          4,
          mixRgb(colWart, colCap, 0.15),
          colWart,
          0.62,
          0.5,
          [0.95, capFlex, this.colonyPhase, 0],
        );
        this.stats.ornaments++;
      }

      // Free ivory gill lamellae radiating beneath the pileus
      const nGills = Math.round((tier >= 3 ? 74 : 46) * p.organDensity);
      const gillDepth = capR * clamp(p.organLength * 6.0, 0.1, 0.42);
      const innerR = stipeR * 1.5;
      for (let gi = 0; gi < nGills; gi++) {
        const th = (gi / nGills) * TAU + (gi % 2) * (Math.PI / nGills) * 0.5;
        const isShort = gi % 3 === 1;
        const rIn = isShort ? lerp1(innerR, capR * 0.55, cRng.next()) : innerR;
        const nSegs = tier >= 3 ? 7 : 5;
        const topRow: number[] = [];
        const botRow: number[] = [];
        for (let s = 0; s <= nSegs; s++) {
          const sf = s / nSegs;
          const rr = lerp1(rIn, capR * 0.97, sf);
          const yTop =
            capAttach.pos.y +
            capH * Math.sqrt(Math.max(0, 1 - Math.pow(rr / capR, 2))) -
            capH * 0.16 * Math.pow(rr / capR, 3.0) -
            0.001;
          const depth = gillDepth * Math.sin(Math.PI * clamp(0.2 + 0.8 * sf, 0, 1)) * 0.9 + gillDepth * 0.25;
          const wob = 0.004 * Math.sin(sf * 7 + gi);
          const topPt = v3(
            capAttach.pos.x + Math.cos(th) * rr,
            yTop,
            capAttach.pos.z + Math.sin(th) * rr,
          );
          const botPt = v3(topPt.x + wob, topPt.y - depth, topPt.z + wob);
          const flexTop = this.evalFlex(topPt, h, swayGain);
          const flexBot = this.evalFlex(botPt, h, swayGain * 1.25);
          const gCol = mixRgb(colGill, colWart, smoothstep(0.7, 1.0, sf) * 0.3);
          topRow.push(
            hymeniumMesh.addVertex({
              x: topPt.x, y: topPt.y, z: topPt.z,
              tx: -Math.sin(th), ty: 0, tz: Math.cos(th),
              u: sf, v: 0,
              color: gCol,
              wind: [0.9, flexTop, this.colonyPhase, 0],
              pivot: this.groundOrigin,
              roughness: 0.45,
              translucency: Math.max(0.45, p.translucency),
              detailMetric: 0.8,
              anatomyLevel: 3,
            }),
          );
          botRow.push(
            hymeniumMesh.addVertex({
              x: botPt.x, y: botPt.y, z: botPt.z,
              tx: -Math.sin(th), ty: 0, tz: Math.cos(th),
              u: sf, v: 1,
              color: mixRgb(gCol, colWart, 0.2),
              wind: [0.95, flexBot, this.colonyPhase, 0.04],
              pivot: this.groundOrigin,
              roughness: 0.45,
              translucency: Math.max(0.5, p.translucency),
              detailMetric: 0.95,
              anatomyLevel: 3,
            }),
          );
        }
        for (let s = 0; s < nSegs; s++) {
          hymeniumMesh.addQuad(topRow[s], topRow[s + 1], botRow[s + 1], botRow[s]);
        }
        this.stats.gillsOrSpines++;
      }
    }
  }

  // ===========================================================================
  // 2. KING BOLETE (Boletus edulis)
  // ===========================================================================
  private buildBoletusEdulis(
    tier: number,
    holdfastMesh: PartMesh,
    stipeMesh: PartMesh,
    capsMesh: PartMesh,
    hymeniumMesh: PartMesh,
  ): void {
    const p = this.p;
    const colBase = hexToLinearRgb(p.hueHoldfast);
    const colStipe = mixRgb(colBase, hexToLinearRgb('#f5ecd7'), 0.5);
    const colRetic = mixRgb(colStipe, hexToLinearRgb(p.huePolyp), 0.75);
    const colCap = hexToLinearRgb(p.huePrimary);
    const colCapHi = mixRgb(colCap, hexToLinearRgb('#d9a441'), 0.4);
    const colPore = hexToLinearRgb(p.hueSecondary);
    const colPoreDeep = mixRgb(colPore, hexToLinearRgb(p.huePolyp), 0.55);

    const H = Math.max(0.08, p.colonyHeight);
    const swayGain = 0.16 * p.windSway;
    const sites = this.layoutColony(0.26 * p.canopySpread * this.siteScale());

    for (const site of sites) {
      const g = site.idx;
      const cRng = this.rng.fork(0xb200 + g * 61);
      const h = H * site.scale * cRng.vary(1.0, 0.14);
      const stipeR = h * 0.24 * cRng.vary(1.0, 0.1);
      const capR = h * 0.62 * p.canopySpread * cRng.vary(1.0, 0.08);
      const lean = p.windLeanDeg * DEG2RAD * 0.25;
      const leanDir = v3(Math.cos(site.yaw), 0, Math.sin(site.yaw));
      const stipeInit = normalize(add(scale(UP, Math.cos(lean)), scale(leanDir, Math.sin(lean))));

      // Basal white mycelium felt
      this.emitClosedOvoid(
        holdfastMesh,
        add(site.pos, v3(0, -0.004, 0)),
        UP,
        h * 0.1,
        stipeR * 1.7,
        tier >= 3 ? 11 : 8,
        4,
        mixRgb(colBase, hexToLinearRgb('#1d160e'), 0.35),
        mixRgb(colBase, hexToLinearRgb('#f5ecd7'), 0.4),
        0.8,
        0.12,
        [0, 0, this.colonyPhase, 0],
      );
      this.stats.stipesOrTrunks++;

      const stipeCurve = growCurve(
        add(site.pos, v3(0, -0.004, 0)),
        stipeInit,
        anyPerpendicular(stipeInit),
        h * 0.82,
        tier >= 3 ? 12 : 8,
        (t0, t1) => ({ pitch: lean * 0.4 * (t1 - t0), yaw: 0.06 * (t1 - t0) }),
      );

      // Swollen club stipe with fine reticulation net
      this.emitClosedTube(
        stipeMesh,
        stipeCurve,
        (t) => stipeR * (1.28 - 0.5 * Math.pow(t, 1.6) + 0.18 * Math.sin(t * Math.PI)),
        tier >= 3 ? 18 : 13,
        (t) => {
          return colStipe;
        },
        0,
        swayGain,
        this.colonyPhase,
        0.6,
        0.34,
      );
      // Reticulated dark net ridges over upper stipe
      const nRetic = tier >= 3 ? 34 : 18;
      for (let k = 0; k < nRetic; k++) {
        const kRng = cRng.fork(0x21 + k * 13);
        const t0 = kRng.range(0.18, 0.94);
        const th0 = kRng.range(0, TAU);
        const segLen = kRng.range(0.1, 0.22);
        const rPts: V3[] = [];
        for (let s = 0; s <= 3; s++) {
          const tt = clamp(t0 + segLen * (s / 3), 0.02, 0.98);
          const fr = stipeCurve.atT(tt);
          const th = th0 + s * 0.55 + Math.sin(s * 1.7) * 0.35;
          const rr = stipeR * (1.28 - 0.5 * Math.pow(tt, 1.6) + 0.18 * Math.sin(tt * Math.PI)) * 1.01;
          rPts.push(add(fr.pos, add(scale(fr.right, Math.cos(th) * rr), scale(fr.up, Math.sin(th) * rr))));
        }
        const rCurve = this.curveFromPoints(rPts);
        this.emitClosedTube(
          stipeMesh,
          rCurve,
          () => Math.max(0.0012, stipeR * 0.075),
          4,
          () => colRetic,
          this.evalFlex(rPts[0], h, swayGain),
          0,
          this.colonyPhase,
          0.55,
          0.3,
        );
      }
      this.stats.ornaments += nRetic;

      // Caramel bun pileus — flattened convex with margin rolling under
      const capAttach = stipeCurve.atT(1.0);
      const capH = capR * 0.5;
      const cols = tier >= 3 ? 56 : 36;
      const rows = tier >= 3 ? 13 : 9;
      const capFlex = this.evalFlex(add(capAttach.pos, v3(0, capH, 0)), h, swayGain);
      const posGrid: V3[][] = [];
      const colGrid: RGB[][] = [];
      const windGrid: WindVec[][] = [];
      for (let r = 0; r <= rows; r++) {
        const t = r / rows;
        const pRow: V3[] = [];
        const cRow: RGB[] = [];
        const wRow: WindVec[] = [];
        const yProf = capH * Math.pow(Math.max(0, 1 - t * t), 0.62) - capH * 0.3 * Math.pow(t, 4.0);
        const rProf = capR * Math.pow(t, 0.8);
        for (let c = 0; c <= cols; c++) {
          const th = (c / cols) * TAU;
          const wrinkle = 1 + 0.018 * Math.sin(th * 13 + t * 5) * p.ruffleWave;
          const rr = rProf * wrinkle;
          const pt = add(capAttach.pos, v3(Math.cos(th) * rr, yProf, Math.sin(th) * rr));
          const mottle = 0.5 + 0.5 * fbm3(Math.cos(th) * 3.4, t * 5.2, Math.sin(th) * 3.4, 0xb21 + g, 3);
          let col = mixRgb(colCap, colCapHi, mottle * 0.55);
          col = mixRgb(col, colPoreDeep, smoothstep(0.9, 1.0, t) * 0.4);
          pRow.push(pt);
          cRow.push(col);
          wRow.push([0.9, capFlex, this.colonyPhase, 0]);
        }
        posGrid.push(pRow);
        colGrid.push(cRow);
        windGrid.push(wRow);
      }
      this.emitSurfaceGrid(capsMesh, posGrid, colGrid, windGrid, 0.5, Math.max(0.2, p.translucency));
      this.stats.capsOrShelves++;

      // Olive sponge pore mouth beneath the cap
      const poreRows = tier >= 3 ? 10 : 7;
      const poreCols = tier >= 3 ? 44 : 30;
      const pPos: V3[][] = [];
      const pCol: RGB[][] = [];
      const pWind: WindVec[][] = [];
      for (let r = 0; r <= poreRows; r++) {
        const t = r / poreRows; // 0 = center → 1 = margin
        const pRow: V3[] = [];
        const cRow: RGB[] = [];
        const wRow: WindVec[] = [];
        const rr = capR * 0.965 * t;
        const yBase =
          capAttach.pos.y +
          capH * Math.pow(Math.max(0, 1 - t * t), 0.62) -
          capH * 0.3 * Math.pow(t, 4.0) -
          capR * 0.075;
        for (let c = 0; c <= poreCols; c++) {
          const th = (c / poreCols) * TAU;
          const pore = Math.pow(0.5 + 0.5 * Math.cos(th * 24 + t * 40), 4.0);
          const pt = v3(
            capAttach.pos.x + Math.cos(th) * rr,
            yBase - pore * capR * 0.02,
            capAttach.pos.z + Math.sin(th) * rr,
          );
          pRow.push(pt);
          cRow.push(mixRgb(colPore, colPoreDeep, pore * 0.7 + t * 0.15));
          wRow.push([0.9, capFlex * 1.05, this.colonyPhase, 0]);
        }
        pPos.push(pRow);
        pCol.push(cRow);
        pWind.push(wRow);
      }
      this.emitSurfaceGrid(hymeniumMesh, pPos, pCol, pWind, 0.6, 0.3);
      this.stats.gillsOrSpines++;
    }
  }

  // ===========================================================================
  // 3. SHAGGY INK CAP (Coprinus comatus)
  // ===========================================================================
  private buildCoprinusComatus(
    tier: number,
    holdfastMesh: PartMesh,
    stipeMesh: PartMesh,
    capsMesh: PartMesh,
    hymeniumMesh: PartMesh,
  ): void {
    const p = this.p;
    const colBase = hexToLinearRgb(p.hueHoldfast);
    const colStipe = mixRgb(colBase, hexToLinearRgb('#f7f3ea'), 0.6);
    const colCap = hexToLinearRgb(p.huePrimary);
    const colScale = mixRgb(colCap, hexToLinearRgb(p.huePolyp), 0.5);
    const colGill = hexToLinearRgb(p.hueSecondary);
    const colInk = mixRgb(colGill, hexToLinearRgb('#0d0b0a'), 0.68);
    const colRing = mixRgb(colStipe, colScale, 0.3);

    const H = Math.max(0.12, p.colonyHeight);
    const swayGain = 0.62 * p.windSway;
    const sites = this.layoutColony(0.24 * p.canopySpread * this.siteScale());

    for (const site of sites) {
      const g = site.idx;
      const cRng = this.rng.fork(0xc300 + g * 67);
      const h = H * site.scale * cRng.vary(1.0, 0.16);
      const stipeR = h * 0.042 * cRng.vary(1.0, 0.12);
      const capR = h * 0.16 * p.canopySpread * cRng.vary(1.0, 0.1);
      const capH = h * 0.5;
      const lean = p.windLeanDeg * DEG2RAD * 0.6 + cRng.range(-0.05, 0.05);
      const leanDir = v3(Math.cos(site.yaw + 2.1), 0, Math.sin(site.yaw + 2.1));
      const stipeInit = normalize(add(scale(UP, Math.cos(lean)), scale(leanDir, Math.sin(lean))));

      // Bulbous mycelial base
      this.emitClosedOvoid(
        holdfastMesh,
        add(site.pos, v3(0, -0.004, 0)),
        UP,
        h * 0.1,
        stipeR * 2.6,
        tier >= 3 ? 10 : 7,
        4,
        mixRgb(colBase, hexToLinearRgb('#241c12'), 0.3),
        colBase,
        0.75,
        0.14,
        [0, 0, this.colonyPhase, 0],
      );
      this.stats.stipesOrTrunks++;

      const stipeCurve = growCurve(
        add(site.pos, v3(0, -0.005, 0)),
        stipeInit,
        anyPerpendicular(stipeInit),
        h * 0.96,
        tier >= 3 ? 18 : 12,
        (t0, t1) => ({
          pitch: (lean * 0.5 + Math.sin(t1 * Math.PI * 1.3) * 0.1) * (t1 - t0),
          yaw: 0.14 * Math.cos(t1 * Math.PI * 0.8) * (t1 - t0),
        }),
      );

      // Hollow fluted white stipe
      this.emitClosedTube(
        stipeMesh,
        stipeCurve,
        (t) => stipeR * (1.5 - 0.55 * Math.pow(t, 1.2)) * (1 + 0.1 * Math.sin(t * 26)),
        tier >= 3 ? 14 : 10,
        (t) => mixRgb(colStipe, mixRgb(colStipe, colRing, 0.5), smoothstep(0.5, 0.95, t)),
        0,
        swayGain * 0.85,
        this.colonyPhase,
        0.5,
        0.55,
      );

      // Collared veil ring mid-stipe
      const ringT = 0.62;
      const ringFr = stipeCurve.atT(ringT);
      const nRing = tier >= 3 ? 14 : 10;
      const ringR = stipeR * 2.2;
      const rr0: number[] = [];
      const rr1: number[] = [];
      for (let j = 0; j < nRing; j++) {
        const th = (j / nRing) * TAU;
        const wavy = 1 + 0.14 * Math.sin(th * 4);
        const flex = this.evalFlex(ringFr.pos, h, swayGain * 0.9);
        rr0.push(
          stipeMesh.addVertex({
            x: ringFr.pos.x + Math.cos(th) * stipeR * 1.15,
            y: ringFr.pos.y + 0.006,
            z: ringFr.pos.z + Math.sin(th) * stipeR * 1.15,
            tx: -Math.sin(th), ty: 0, tz: Math.cos(th),
            u: j / nRing, v: 0,
            color: colRing,
            wind: [ringT, flex, this.colonyPhase, 0],
            pivot: this.groundOrigin,
            roughness: 0.55,
            translucency: 0.5,
            detailMetric: 0.6,
            anatomyLevel: 3,
          }),
        );
        rr1.push(
          stipeMesh.addVertex({
            x: ringFr.pos.x + Math.cos(th) * ringR * wavy,
            y: ringFr.pos.y - 0.014 * h,
            z: ringFr.pos.z + Math.sin(th) * ringR * wavy,
            tx: -Math.sin(th), ty: -0.3, tz: Math.cos(th),
            u: j / nRing, v: 1,
            color: mixRgb(colRing, colScale, 0.4),
            wind: [ringT + 0.06, flex, this.colonyPhase, 0.02],
            pivot: this.groundOrigin,
            roughness: 0.55,
            translucency: 0.5,
            detailMetric: 0.8,
            anatomyLevel: 3,
          }),
        );
      }
      for (let j = 0; j < nRing; j++) {
        const j1 = (j + 1) % nRing;
        stipeMesh.addQuad(rr0[j], rr0[j1], rr1[j1], rr1[j]);
      }
      this.stats.ornaments++;

      // Elongated cylinder-bell pileus with upturned shaggy scales
      const capAttach = stipeCurve.atT(1.0);
      const cols = tier >= 3 ? 48 : 32;
      const rows = tier >= 3 ? 16 : 11;
      const capFlex = this.evalFlex(add(capAttach.pos, v3(0, capH, 0)), h, swayGain);
      const posGrid: V3[][] = [];
      const colGrid: RGB[][] = [];
      const windGrid: WindVec[][] = [];
      for (let r = 0; r <= rows; r++) {
        const t = r / rows; // 0 = rounded apex → 1 = flared margin
        const pRow: V3[] = [];
        const cRow: RGB[] = [];
        const wRow: WindVec[] = [];
        // Cylinder-bell: radius opens gradually then near-vertical wall
        const rr = capR * Math.pow(Math.sin(t * Math.PI * 0.5), 0.55) * (1 + 0.06 * Math.pow(t, 3));
        const yProf = capH * (1 - Math.pow(t, 1.55));
        for (let c = 0; c <= cols; c++) {
          const th = (c / cols) * TAU;
          // Upturned shaggy scale flaps
          const scaleBand = Math.pow(0.5 + 0.5 * Math.cos(th * 7 + t * 21), 2.4) * smoothstep(0.1, 0.85, t);
          const flap = scaleBand * capR * 0.1 * p.vesicleAbundance;
          const wr = rr + flap * 0.5;
          const pt = add(capAttach.pos, v3(Math.cos(th) * wr, yProf + flap * 0.35, Math.sin(th) * wr));
          let col = mixRgb(colCap, colScale, scaleBand * 0.75);
          col = mixRgb(col, colInk, smoothstep(0.82, 1.0, t) * 0.75);
          col = mixRgb(col, colScale, smoothstep(0.0, 0.2, t) * 0.4 * (0.5 + 0.5 * Math.cos(th * 5)));
          pRow.push(pt);
          cRow.push(col);
          wRow.push([lerp1(0.3, 0.95, t), capFlex, this.colonyPhase, t > 0.85 ? 0.03 : 0]);
        }
        posGrid.push(pRow);
        colGrid.push(cRow);
        windGrid.push(wRow);
      }
      this.emitSurfaceGrid(capsMesh, posGrid, colGrid, windGrid, 0.62, Math.max(0.4, p.translucency));
      this.stats.capsOrShelves++;

      // Deliquescing charcoal gills inside the bell mouth
      const nGills = Math.round((tier >= 3 ? 40 : 26) * p.organDensity);
      const gillDepth = capH * 0.42;
      for (let gi = 0; gi < nGills; gi++) {
        const th = (gi / nGills) * TAU;
        const nSegs = tier >= 3 ? 5 : 4;
        const topRow: number[] = [];
        const botRow: number[] = [];
        for (let s = 0; s <= nSegs; s++) {
          const sf = s / nSegs;
          const tt = lerp1(0.18, 0.92, sf);
          const rr = capR * Math.pow(Math.sin(tt * Math.PI * 0.5), 0.55) * 0.9;
          const yTop = capAttach.pos.y + capH * (1 - Math.pow(tt, 1.55)) + 0.002;
          const depth = gillDepth * (0.4 + 0.6 * sf);
          const topPt = v3(capAttach.pos.x + Math.cos(th) * rr, yTop, capAttach.pos.z + Math.sin(th) * rr);
          const botPt = v3(topPt.x, topPt.y - depth, topPt.z);
          const gCol = mixRgb(colGill, colInk, smoothstep(0.35, 1.0, sf) * 0.85);
          topRow.push(
            hymeniumMesh.addVertex({
              x: topPt.x, y: topPt.y, z: topPt.z,
              tx: -Math.sin(th), ty: 0, tz: Math.cos(th),
              u: sf, v: 0,
              color: gCol,
              wind: [0.7, this.evalFlex(topPt, h, swayGain * 1.1), this.colonyPhase, 0],
              pivot: this.groundOrigin,
              roughness: 0.4,
              translucency: 0.55,
              detailMetric: 0.75,
              anatomyLevel: 3,
            }),
          );
          botRow.push(
            hymeniumMesh.addVertex({
              x: botPt.x, y: botPt.y, z: botPt.z,
              tx: -Math.sin(th), ty: 0, tz: Math.cos(th),
              u: sf, v: 1,
              color: mixRgb(gCol, colInk, 0.4),
              wind: [0.9, this.evalFlex(botPt, h, swayGain * 1.3), this.colonyPhase, 0.05],
              pivot: this.groundOrigin,
              roughness: 0.35,
              translucency: 0.5,
              detailMetric: 0.95,
              anatomyLevel: 3,
            }),
          );
        }
        for (let s = 0; s < nSegs; s++) {
          hymeniumMesh.addQuad(topRow[s], topRow[s + 1], botRow[s + 1], botRow[s]);
        }
        this.stats.gillsOrSpines++;
      }
    }
  }

  // ===========================================================================
  // 4. GOLDEN CHANTERELLE (Cantharellus cibarius)
  // ===========================================================================
  private buildCantharellusCibarius(
    tier: number,
    holdfastMesh: PartMesh,
    stipeMesh: PartMesh,
    capsMesh: PartMesh,
    hymeniumMesh: PartMesh,
  ): void {
    const p = this.p;
    const colBase = hexToLinearRgb(p.hueHoldfast);
    const colFlesh = hexToLinearRgb(p.huePrimary);
    const colRidge = hexToLinearRgb(p.hueSecondary);
    const colHi = hexToLinearRgb(p.hueAccent);
    const colDeep = mixRgb(colFlesh, hexToLinearRgb(p.huePolyp), 0.4);

    const H = Math.max(0.05, p.colonyHeight);
    const swayGain = 0.4 * p.windSway;
    const sites = this.layoutColony(0.3 * p.canopySpread * this.siteScale());

    for (const site of sites) {
      const g = site.idx;
      const cRng = this.rng.fork(0xd400 + g * 73);
      const h = H * site.scale * cRng.vary(1.0, 0.18);
      const stipeR = h * 0.16 * cRng.vary(1.0, 0.12);
      const capR = h * 0.62 * p.canopySpread * cRng.vary(1.0, 0.1);
      const lean = p.windLeanDeg * DEG2RAD * 0.4 + cRng.range(-0.08, 0.08);
      const leanDir = v3(Math.cos(site.yaw + 0.7), 0, Math.sin(site.yaw + 0.7));
      const stipeInit = normalize(add(scale(UP, Math.cos(lean)), scale(leanDir, Math.sin(lean))));

      // White mycelium felt
      this.emitClosedOvoid(
        holdfastMesh,
        add(site.pos, v3(0, -0.003, 0)),
        UP,
        h * 0.12,
        stipeR * 1.9,
        tier >= 3 ? 10 : 7,
        4,
        mixRgb(colBase, hexToLinearRgb('#241d14'), 0.3),
        mixRgb(colBase, hexToLinearRgb('#f5ecd7'), 0.45),
        0.8,
        0.12,
        [0, 0, this.colonyPhase, 0],
      );
      this.stats.stipesOrTrunks++;

      // Solid tapering apricot stipe that runs up into the funnel
      const stipeCurve = growCurve(
        add(site.pos, v3(0, -0.004, 0)),
        stipeInit,
        anyPerpendicular(stipeInit),
        h * 0.72,
        tier >= 3 ? 12 : 8,
        (t0, t1) => ({ pitch: lean * 0.5 * (t1 - t0), yaw: 0.08 * (t1 - t0) }),
      );
      this.emitClosedTube(
        stipeMesh,
        stipeCurve,
        (t) => stipeR * (1.15 - 0.35 * t) * (1 + 0.05 * Math.sin(t * 12)),
        tier >= 3 ? 14 : 10,
        (t) => mixRgb(colFlesh, colHi, t * 0.3),
        0,
        swayGain * 0.75,
        this.colonyPhase,
        0.55,
        0.6,
      );

      // Apricot trumpet funnel — depressed center, wavy upturned margin
      const capAttach = stipeCurve.atT(1.0);
      const funnelDepth = capR * 0.55;
      const cols = tier >= 3 ? 52 : 34;
      const rows = tier >= 3 ? 13 : 9;
      const capFlex = this.evalFlex(add(capAttach.pos, v3(0, capR * 0.4, 0)), h, swayGain);
      const posGrid: V3[][] = [];
      const colGrid: RGB[][] = [];
      const windGrid: WindVec[][] = [];
      for (let r = 0; r <= rows; r++) {
        const t = r / rows; // 0 = throat bottom → 1 = margin crest
        const pRow: V3[] = [];
        const cRow: RGB[] = [];
        const wRow: WindVec[] = [];
        // Funnel: rises from depressed throat out to an upturned wavy crest
        const yProf = -funnelDepth * Math.pow(1 - t, 1.6) + capR * 0.5 * Math.pow(t, 2.4);
        const rProf = capR * Math.pow(t, 0.72);
        for (let c = 0; c <= cols; c++) {
          const th = (c / cols) * TAU;
          const wave = 1 + 0.13 * Math.sin(th * 5 + g) * p.ruffleWave * Math.pow(t, 2.0);
          const rr = rProf * wave;
          const pt = add(
            capAttach.pos,
            v3(Math.cos(th) * rr, yProf + capR * 0.06 * Math.sin(th * 5 + g) * Math.pow(t, 2.4), Math.sin(th) * rr),
          );
          let col = mixRgb(colFlesh, colHi, smoothstep(0.25, 1.0, t) * 0.5);
          col = mixRgb(col, colDeep, smoothstep(0.2, 0.0, t) * 0.55);
          pRow.push(pt);
          cRow.push(col);
          wRow.push([lerp1(0.4, 0.95, t), capFlex, this.colonyPhase, 0]);
        }
        posGrid.push(pRow);
        colGrid.push(cRow);
        windGrid.push(wRow);
      }
      this.emitSurfaceGrid(capsMesh, posGrid, colGrid, windGrid, 0.5, Math.max(0.5, p.translucency));
      this.stats.capsOrShelves++;

      // Forking decurrent false-gill ridges running down onto the stipe
      const nRidges = Math.round((tier >= 3 ? 34 : 22) * p.organDensity);
      for (let gi = 0; gi < nRidges; gi++) {
        const th = (gi / nRidges) * TAU;
        const forks = gi % 2 === 0 ? 2 : 1;
        for (let fk = 0; fk < forks; fk++) {
          const thF = th + (fk === 0 ? 0 : (Math.PI / nRidges) * 0.9);
          const nSegs = tier >= 3 ? 7 : 5;
          const startSf = fk === 0 ? 0.02 : 0.34;
          const topRow: number[] = [];
          const botRow: number[] = [];
          for (let s = 0; s <= nSegs; s++) {
            const sf = lerp1(startSf, 1.0, s / nSegs);
            // Ridge path: from upper stipe (decurrent) out along underside to margin
            const path = Math.pow(sf, 0.85);
            const rr = lerp1(stipeR * 0.7, capR * 0.985, path);
            const yUnder =
              capAttach.pos.y -
              funnelDepth * Math.pow(1 - clamp((rr / capR), 0, 1), 1.6) * 0.72 +
              capR * 0.5 * Math.pow(clamp(rr / capR, 0, 1), 2.4) * 0.6 -
              capR * 0.03 +
              (sf < 0.3 ? -h * 0.4 * (0.3 - sf) / 0.3 : 0);
            const ridgeH = capR * 0.05 * (0.55 + 0.45 * Math.sin(sf * Math.PI)) * p.organWidth * 2.0;
            const basePt = v3(
              capAttach.pos.x + Math.cos(thF) * rr,
              yUnder,
              capAttach.pos.z + Math.sin(thF) * rr,
            );
            const topPt = v3(basePt.x, basePt.y + ridgeH, basePt.z);
            const rCol = mixRgb(colRidge, colHi, smoothstep(0.5, 1.0, sf) * 0.4);
            topRow.push(
              hymeniumMesh.addVertex({
                x: topPt.x, y: topPt.y, z: topPt.z,
                tx: -Math.sin(thF), ty: 0, tz: Math.cos(thF),
                u: sf, v: 0,
                color: rCol,
                wind: [lerp1(0.3, 0.9, sf), this.evalFlex(topPt, h, swayGain), this.colonyPhase, 0],
                pivot: this.groundOrigin,
                roughness: 0.5,
                translucency: Math.max(0.5, p.translucency),
                detailMetric: 0.7,
                anatomyLevel: 3,
              }),
            );
            botRow.push(
              hymeniumMesh.addVertex({
                x: basePt.x, y: basePt.y, z: basePt.z,
                tx: -Math.sin(thF), ty: 0, tz: Math.cos(thF),
                u: sf, v: 1,
                color: mixRgb(rCol, colDeep, 0.4),
                wind: [lerp1(0.3, 0.9, sf), this.evalFlex(basePt, h, swayGain), this.colonyPhase, 0],
                pivot: this.groundOrigin,
                roughness: 0.5,
                translucency: Math.max(0.5, p.translucency),
                detailMetric: 0.8,
                anatomyLevel: 3,
              }),
            );
          }
          for (let s = 0; s < nSegs; s++) {
            hymeniumMesh.addQuad(topRow[s], topRow[s + 1], botRow[s + 1], botRow[s]);
          }
          this.stats.gillsOrSpines++;
        }
      }
    }
  }

  // ===========================================================================
  // 5. GOLDEN MOREL (Morchella esculenta)
  // ===========================================================================
  private buildMorchellaEsculenta(
    tier: number,
    holdfastMesh: PartMesh,
    stipeMesh: PartMesh,
    capsMesh: PartMesh,
    hymeniumMesh: PartMesh,
  ): void {
    const p = this.p;
    const colBase = hexToLinearRgb(p.hueHoldfast);
    const colStipe = mixRgb(colBase, hexToLinearRgb('#f2e9d2'), 0.62);
    const colCap = hexToLinearRgb(p.huePrimary);
    const colPit = hexToLinearRgb(p.hueSecondary);
    const colRidge = hexToLinearRgb(p.hueAccent);
    const colInner = mixRgb(colPit, hexToLinearRgb('#171006'), 0.5);

    const H = Math.max(0.08, p.colonyHeight);
    const swayGain = 0.24 * p.windSway;
    const sites = this.layoutColony(0.26 * p.canopySpread * this.siteScale());

    for (const site of sites) {
      const g = site.idx;
      const cRng = this.rng.fork(0xe500 + g * 79);
      const h = H * site.scale * cRng.vary(1.0, 0.16);
      const stipeR = h * 0.13 * cRng.vary(1.0, 0.1);
      const capR = h * 0.34 * p.canopySpread * cRng.vary(1.0, 0.1);
      const capH = h * 0.6;
      const lean = p.windLeanDeg * DEG2RAD * 0.4 + cRng.range(-0.07, 0.07);
      const leanDir = v3(Math.cos(site.yaw + 3.0), 0, Math.sin(site.yaw + 3.0));
      const stipeInit = normalize(add(scale(UP, Math.cos(lean)), scale(leanDir, Math.sin(lean))));

      // Pale mycelial node
      this.emitClosedOvoid(
        holdfastMesh,
        add(site.pos, v3(0, -0.004, 0)),
        UP,
        h * 0.1,
        stipeR * 2.0,
        tier >= 3 ? 10 : 7,
        4,
        mixRgb(colBase, hexToLinearRgb('#2b2317'), 0.3),
        colBase,
        0.8,
        0.12,
        [0, 0, this.colonyPhase, 0],
      );
      this.stats.stipesOrTrunks++;

      const stipeCurve = growCurve(
        add(site.pos, v3(0, -0.005, 0)),
        stipeInit,
        anyPerpendicular(stipeInit),
        h * 0.52,
        tier >= 3 ? 12 : 8,
        (t0, t1) => ({ pitch: lean * 0.5 * (t1 - t0), yaw: 0.07 * (t1 - t0) }),
      );

      // Furrowed cream waxy stipe with longitudinal wrinkles
      this.emitClosedTube(
        stipeMesh,
        stipeCurve,
        (t) => stipeR * (1.1 - 0.25 * t) * (1 + 0.09 * Math.sin(t * 9)),
        tier >= 3 ? 16 : 11,
        (t) => mixRgb(colStipe, colRidge, t * 0.18),
        0,
        swayGain,
        this.colonyPhase,
        0.58,
        0.42,
      );

      // Honeycomb-pitted conic cap — deep irregular alveolate ridges
      const capAttach = stipeCurve.atT(1.0);
      const cols = tier >= 3 ? 72 : 44;
      const rows = tier >= 3 ? 22 : 14;
      const capFlex = this.evalFlex(add(capAttach.pos, v3(0, capH, 0)), h, swayGain);
      const seedBase = 0xe51 + g * 13;
      const posGrid: V3[][] = [];
      const colGrid: RGB[][] = [];
      const windGrid: WindVec[][] = [];
      for (let r = 0; r <= rows; r++) {
        const t = r / rows; // 0 = blunt apex → 1 = cap base
        const pRow: V3[] = [];
        const cRow: RGB[] = [];
        const wRow: WindVec[] = [];
        // Conic profile slightly pinched at the waist
        const rProf = capR * Math.pow(Math.sin(clamp(t * 0.92 + 0.08, 0, 1) * Math.PI * 0.62), 0.8) * (0.4 + 0.6 * Math.pow(t, 0.5));
        const yProf = capH * (1 - Math.pow(t, 1.25));
        for (let c = 0; c <= cols; c++) {
          const th = (c / cols) * TAU;
          // Domain-warped honeycomb alveoli: dark pits between pale ridges
          const warp = fbm3(Math.cos(th) * 2.6, t * 6.4, Math.sin(th) * 2.6, seedBase, 2);
          const cells =
            Math.abs(Math.sin((t * 8.5 + warp * 2.6) * Math.PI)) *
            Math.abs(Math.sin((th * 5.5 / TAU * TAU * 0.5 + warp * 2.0) * Math.PI));
          const pit = Math.pow(clamp(1 - cells * 1.6, 0, 1), 1.35); // 1 = pit floor, 0 = ridge crest
          const ridgeH = capR * 0.16 * (1 - pit);
          const rr = (rProf + ridgeH * 0.5) * (1 + 0.04 * warp);
          const pt = add(capAttach.pos, v3(Math.cos(th) * rr, yProf + ridgeH * 0.35, Math.sin(th) * rr));
          let col = mixRgb(colRidge, colPit, pit);
          col = mixRgb(col, colCap, smoothstep(0.25, 0.0, t) * 0.4 * (1 - pit));
          pRow.push(pt);
          cRow.push(col);
          wRow.push([lerp1(0.5, 0.95, t), capFlex, this.colonyPhase, 0]);
        }
        posGrid.push(pRow);
        colGrid.push(cRow);
        windGrid.push(wRow);
      }
      this.emitSurfaceGrid(capsMesh, posGrid, colGrid, windGrid, 0.66, Math.max(0.3, p.translucency));
      this.stats.capsOrShelves++;

      // Dark hollow inner chamber visible through the open cap mouth
      const innerRows = tier >= 3 ? 7 : 5;
      const innerCols = tier >= 3 ? 26 : 18;
      const iPos: V3[][] = [];
      const iCol: RGB[][] = [];
      const iWind: WindVec[][] = [];
      for (let r = 0; r <= innerRows; r++) {
        const t = r / innerRows;
        const pRow: V3[] = [];
        const cRow: RGB[] = [];
        const wRow: WindVec[] = [];
        const rr = capR * lerp1(0.86, 0.3, t);
        const yProf = capAttach.pos.y - capH * 0.12 + capH * 0.75 * t;
        for (let c = 0; c <= innerCols; c++) {
          const th = (c / innerCols) * TAU;
          pRow.push(v3(capAttach.pos.x + Math.cos(th) * rr, yProf, capAttach.pos.z + Math.sin(th) * rr));
          cRow.push(mixRgb(colInner, colPit, t * 0.35));
          wRow.push([0.6, capFlex * 0.7, this.colonyPhase, 0]);
        }
        iPos.push(pRow);
        iCol.push(cRow);
        iWind.push(wRow);
      }
      this.emitSurfaceGrid(hymeniumMesh, iPos, iCol, iWind, 0.7, 0.35);
      this.stats.gillsOrSpines++;
    }
  }

  // ===========================================================================
  // 6. ROSE CORAL FUNGUS (Ramaria rosea) — watertight closed 2-manifold
  // ===========================================================================
  private buildRamariaRosea(
    tier: number,
    holdfastMesh: PartMesh,
    stipeMesh: PartMesh,
    capsMesh: PartMesh,
    hymeniumMesh: PartMesh,
  ): void {
    const p = this.p;
    const colBase = hexToLinearRgb(p.hueHoldfast);
    const colFlesh = hexToLinearRgb(p.huePrimary);
    const colHi = hexToLinearRgb(p.hueAccent);
    const colDeep = mixRgb(colFlesh, hexToLinearRgb(p.huePolyp), 0.55);
    const colBloom = mixRgb(colHi, hexToLinearRgb('#fffdf8'), 0.5);

    const H = Math.max(0.06, p.colonyHeight);
    const swayGain = 0.3 * p.windSway;
    const tierF = tier >= 3;

    const cfg: WeldedMeshConfig = {
      trunkRadialSegments: tierF ? 14 : 10,
      minRadialSegments: tierF ? 8 : 6,
      collarScale: 1.22,
      collarLength: 1.05,
      collarRings: tierF ? 2 : 1,
      collarFillet: 0.75,
      collarMitre: 0.5,
      minRadius: 0.0035,
      capTips: true,
    };

    const evalClubFlex = (pos: V3): number => {
      return this.evalFlex(pos, H, swayGain);
    };

    const buildClubNodes = (origin: V3, dir0: V3, len: number, curveUp: number, seedOff: number): WeldedNode[] => {
      const steps = Math.max(5, Math.round(len / Math.max(0.016, H * 0.055)));
      const nRng = this.rng.fork(seedOff);
      const nodes: WeldedNode[] = [];
      let pos = clone(origin);
      let dir = normalize(dir0);
      let right = anyPerpendicular(dir);
      let sAcc = 0;
      const ds = len / steps;
      for (let i = 0; i <= steps; i++) {
        nodes.push({ pos: clone(pos), dir: clone(dir), right: clone(right), s: sAcc });
        if (i < steps) {
          pos = addScaled(pos, dir, ds);
          sAcc += ds;
          const nextDir = normalize(
            add(dir, add(scale(UP, curveUp * (1 / steps)), scale(right, nRng.range(-0.1, 0.1)))),
          );
          right = projectOnPlane(right, nextDir);
          right = lengthSq(right) > 1e-9 ? normalize(right) : anyPerpendicular(nextDir);
          dir = nextDir;
        }
      }
      return nodes;
    };

    const allClubs: WeldedStem[] = [];
    const makeClub = (
      origin: V3,
      dir0: V3,
      len: number,
      r0: number,
      r1: number,
      level: number,
      parent: WeldedStem | null,
      attach: WeldedStem['attach'],
      attachS: number,
      isTerminal: boolean,
      seedOff: number,
    ): WeldedStem => {
      const nodes = buildClubNodes(origin, dir0, len, level === 0 ? 0.1 : 0.34, seedOff);
      const realLen = nodes[nodes.length - 1].s;
      const stem: WeldedStem = {
        id: this.nextStemId++,
        level,
        role: 'shoot',
        parent,
        attach,
        attachS,
        attachDir: clone(nodes[0].dir),
        nodes,
        length: realLen,
        children: [],
        forks: [],
        dropped: false,
        radiusDrop: 1,
        windowCols: 2,
        minRing: level === 0 ? cfg.trunkRadialSegments : tierF ? 10 : 8,
        ringSpacing: clamp(r0 * 0.5, 0.012, 0.035),
        baseRadiusAt: (sVal: number) => {
          const z = clamp(sVal / Math.max(1e-5, realLen), 0, 1);
          const tipRound = isTerminal && z > 0.82 ? Math.cos(((z - 0.82) / 0.18) * 0.8) : 1.0;
          return Math.max(cfg.minRadius, lerp1(r0, r1, Math.pow(z, 0.8)) * tipRound);
        },
        profileFactor: (sVal: number, th: number) => {
          const z = clamp(sVal / Math.max(1e-5, realLen), 0, 1);
          const rug = fbm3(Math.cos(th) * 2.2, z * realLen * 10.0, Math.sin(th) * 2.2, seedOff & 0xffff, 2);
          const flute = 0.5 + 0.5 * Math.cos(th * 5 + z * 6.0);
          return 1 + 0.05 * rug + 0.05 * p.ruffleWave * flute;
        },
        styleAt: (sVal: number, _th: number, pos: V3, _dir: V3, isJunc: boolean) => {
          const z = clamp(sVal / Math.max(1e-5, realLen), 0, 1);
          const h01 = saturate((pos.y - this.groundOrigin.y) / H);
          let col = mixRgb(colBase, colFlesh, smoothstep(0.0, 0.2, h01));
          col = mixRgb(col, colDeep, smoothstep(0.3, 0.8, z) * 0.35);
          if (isTerminal) col = mixRgb(col, colHi, smoothstep(0.7, 0.97, z));
          return {
            color: col,
            roughness: 0.52,
            translucency: isTerminal && z > 0.7 ? Math.max(0.5, p.translucency) : p.translucency * 0.7,
            detailMetric: isJunc ? 0.95 : isTerminal && z > 0.75 ? 0.9 : 0.4,
            anatomyLevel: level + 1,
            wind: [h01, evalClubFlex(pos), this.colonyPhase, 0],
            pivot: this.groundOrigin,
          };
        },
        regrow: (newOrigin: V3, newDir: V3) => {
          const rebuilt = buildClubNodes(newOrigin, newDir, len, level === 0 ? 0.1 : 0.34, seedOff);
          stem.nodes = rebuilt;
          stem.length = rebuilt[rebuilt.length - 1].s;
        },
      };
      allClubs.push(stem);
      return stem;
    };

    // Fleshy rose trunco-base rising from the litter
    const nPrimary = clamp(Math.round(p.colonyCount), 2, 6);
    const trunkR = Math.max(0.014, H * 0.13 * clamp(p.organWidth / 0.24, 0.7, 1.5));
    const subDepth = trunkR * 1.6;
    const leanRad = p.windLeanDeg * DEG2RAD * 0.3;
    const leanDir = normalize(v3(Math.sin(leanRad), Math.cos(leanRad), 0));
    const trunkStart = add(this.groundOrigin, v3(0, -subDepth, 0));
    const trunk = makeClub(
      trunkStart,
      leanDir,
      H * 0.34 + subDepth,
      trunkR * 1.3,
      trunkR * 0.95,
      0,
      null,
      'root',
      0,
      false,
      0xf100,
    );

    // Fleshy basal bulb in the stipe part (separate from manifold mesh)
    this.emitClosedOvoid(
      stipeMesh,
      add(this.groundOrigin, v3(0, -0.004, 0)),
      UP,
      H * 0.24,
      trunkR * 2.2,
      tierF ? 13 : 9,
      5,
      mixRgb(colBase, hexToLinearRgb('#241a12'), 0.32),
      mixRgb(colFlesh, colBase, 0.4),
      0.7,
      0.2,
      [0, 0, this.colonyPhase, 0],
    );
    this.stats.stipesOrTrunks = 1;

    // Mycelial threads at the base
    const nThreads = tierF ? 8 : 5;
    for (let t = 0; t < nThreads; t++) {
      const tRng = this.rng.fork(0xf180 + t * 23);
      const az = t * GOLDEN_ANGLE;
      const start = add(this.groundOrigin, v3(Math.cos(az) * trunkR * 1.8, 0.004, Math.sin(az) * trunkR * 1.8));
      const end = add(this.groundOrigin, v3(Math.cos(az) * trunkR * 6.5, 0.001, Math.sin(az) * trunkR * 6.5));
      const mid = lerpV3(start, end, 0.5);
      const threadCurve = this.curveFromPoints([
        start,
        add(mid, v3(tRng.range(-0.012, 0.012), 0.005, tRng.range(-0.012, 0.012))),
        end,
      ]);
      this.emitClosedTube(
        stipeMesh,
        threadCurve,
        (u) => Math.max(0.0012, trunkR * 0.14 * (1 - 0.7 * u)),
        4,
        () => mixRgb(colBase, hexToLinearRgb('#f2ead8'), 0.3),
        0,
        0,
        this.colonyPhase,
        0.82,
        0.16,
      );
    }

    const topNode = trunk.nodes[trunk.nodes.length - 1];
    const maxOrder = clamp(Math.round(p.branchOrder), 1, 3);

    // Primary rose clubs fanning up from the trunco-base
    for (let b = 0; b < nPrimary; b++) {
      const bAz = (b / nPrimary) * TAU + 0.42;
      const bOut = v3(Math.cos(bAz), 0, Math.sin(bAz));
      const bDir = normalize(add(scale(UP, 0.82), scale(bOut, 0.44 * p.canopySpread)));
      const bLen = H * 0.5 * this.rng.vary(1.0, 0.1);
      const rB0 = trunkR * 0.62;
      const bough = makeClub(
        topNode.pos,
        bDir,
        bLen,
        rB0,
        rB0 * 0.66,
        1,
        trunk,
        'fork',
        trunk.length,
        maxOrder === 1,
        0xf200 + b * 97,
      );
      trunk.forks.push(bough);

      if (maxOrder >= 2) {
        // Dichotomous 2-way fork atop each primary club
        const bEnd = bough.nodes[bough.nodes.length - 1];
        const perp = v3(-bOut.z, 0, bOut.x);
        for (const fSign of [-1, 1]) {
          const fDir = normalize(
            add(scale(bEnd.dir, 0.8), add(scale(perp, fSign * 0.42 * p.canopySpread), scale(bOut, 0.18))),
          );
          const fLen = H * 0.4 * this.rng.vary(1.0, 0.1);
          const forkClub = makeClub(
            bEnd.pos,
            fDir,
            fLen,
            rB0 * 0.62,
            rB0 * 0.4,
            2,
            bough,
            'fork',
            bough.length,
            maxOrder < 3,
            0xf300 + b * 71 + (fSign > 0 ? 11 : 3),
          );
          bough.forks.push(forkClub);

          if (maxOrder >= 3) {
            // Terminal 2-way tips
            const fEnd = forkClub.nodes[forkClub.nodes.length - 1];
            for (const gSign of [-1, 1]) {
              const gDir = normalize(add(scale(fEnd.dir, 0.82), scale(perp, gSign * 0.34)));
              const tipClub = makeClub(
                fEnd.pos,
                gDir,
                H * 0.3 * this.rng.vary(1.0, 0.09),
                rB0 * 0.42,
                rB0 * 0.28,
                3,
                forkClub,
                'fork',
                forkClub.length,
                true,
                0xf400 + b * 41 + (fSign > 0 ? 7 : 2) + (gSign > 0 ? 5 : 1),
              );
              forkClub.forks.push(tipClub);
            }
          }
        }
      }
    }

    const wStats = new WeldedMesher(holdfastMesh, [trunk], cfg).build();
    const topo = validateWeldedManifold(holdfastMesh);
    this.stats.weldedJunctions = wStats.junctions + wStats.forks;
    this.stats.closedManifold = topo.closed && topo.manifold && topo.components === 1;
    this.stats.capsOrShelves = allClubs.filter((s) => s.level >= 2).length;

    // Fertile pale tip blushes on terminal clubs
    if (p.vesicleAbundance > 0.05) {
      for (const st of allClubs) {
        if (st.dropped || st.level < 2) continue;
        const end = st.nodes[st.nodes.length - 1];
        const rEnd = st.baseRadiusAt(st.length);
        const tipFlex = evalClubFlex(end.pos);
        this.emitClosedOvoid(
          capsMesh,
          addScaled(end.pos, end.dir, -rEnd * 0.3),
          end.dir,
          rEnd * 2.2,
          rEnd * 1.25,
          7,
          5,
          colFlesh,
          colHi,
          0.45,
          Math.max(0.5, p.translucency),
          [saturate((end.pos.y - this.groundOrigin.y) / H), tipFlex, this.colonyPhase, 0],
        );
        this.stats.ornaments++;
      }
    }

    // Sparse rose hymenial spore bloom dusting the upper clubs
    const nSpores = tierF ? 60 : 30;
    for (let i = 0; i < nSpores; i++) {
      const sRng = this.rng.fork(0xf500 + i * 31);
      const st = allClubs[3 + (i % Math.max(1, allClubs.length - 3))];
      if (!st || st.dropped) continue;
      const sf = sRng.range(0.35, 0.95);
      const smp = sampleWeldedStem(st, st.length * sf);
      const az = i * GOLDEN_ANGLE;
      const rHere = st.baseRadiusAt(st.length * sf);
      const up = cross(smp.dir, smp.right);
      const radial = normalize(add(scale(smp.right, Math.cos(az)), scale(up, Math.sin(az))));
      const base = addScaled(smp.pos, radial, rHere * 1.02);
      const grain = rHere * 0.2 * sRng.vary(1.0, 0.4);
      this.emitClosedOvoid(
        hymeniumMesh,
        base,
        radial,
        grain,
        grain * 0.6,
        4,
        3,
        colBloom,
        colHi,
        0.4,
        0.6,
        [saturate((base.y - this.groundOrigin.y) / H), evalClubFlex(base), this.colonyPhase, 0],
      );
      this.stats.gillsOrSpines++;
    }
  }

  // ===========================================================================
  // 7. GEM-STUDDED PUFFBALL (Lycoperdon perlatum)
  // ===========================================================================
  private buildLycoperdonPerlatum(
    tier: number,
    holdfastMesh: PartMesh,
    stipeMesh: PartMesh,
    capsMesh: PartMesh,
    hymeniumMesh: PartMesh,
  ): void {
    const p = this.p;
    const colBase = hexToLinearRgb(p.hueHoldfast);
    const colBody = hexToLinearRgb(p.huePrimary);
    const colBodyDeep = mixRgb(colBody, hexToLinearRgb(p.hueSecondary), 0.5);
    const colSpine = hexToLinearRgb(p.hueAccent);
    const colPore = hexToLinearRgb(p.huePolyp);
    const colSterile = mixRgb(colBase, colBody, 0.55);

    const H = Math.max(0.04, p.colonyHeight);
    const swayGain = 0.14 * p.windSway;
    const sites = this.layoutColony(0.28 * p.canopySpread * this.siteScale());

    for (const site of sites) {
      const g = site.idx;
      const cRng = this.rng.fork(0x1600 + g * 83);
      const h = H * site.scale * cRng.vary(1.0, 0.2);
      const bodyR = h * 0.68 * p.canopySpread * cRng.vary(1.0, 0.1);
      const bodyH = h * 1.15;
      const lean = p.windLeanDeg * DEG2RAD * 0.2;
      const leanDir = v3(Math.cos(site.yaw + 4.0), 0, Math.sin(site.yaw + 4.0));

      // Rhizomorphic mycelial cords at the sterile base
      const nCords = tier >= 3 ? 7 : 4;
      for (let t = 0; t < nCords; t++) {
        const tRng = cRng.fork(0x61 + t * 19);
        const az = t * GOLDEN_ANGLE;
        const start = add(site.pos, v3(Math.cos(az) * bodyR * 0.3, 0.003, Math.sin(az) * bodyR * 0.3));
        const end = add(site.pos, v3(Math.cos(az) * bodyR * 2.6, 0.001, Math.sin(az) * bodyR * 2.6));
        const mid = lerpV3(start, end, 0.5);
        const cordCurve = this.curveFromPoints([
          start,
          add(mid, v3(tRng.range(-0.01, 0.01), 0.004, tRng.range(-0.01, 0.01))),
          end,
        ]);
        this.emitClosedTube(
          holdfastMesh,
          cordCurve,
          (u) => Math.max(0.0012, bodyR * 0.1 * (1 - 0.72 * u)),
          4,
          () => mixRgb(colBase, hexToLinearRgb('#f7f2e6'), 0.4),
          0,
          0,
          this.colonyPhase,
          0.82,
          0.18,
        );
      }
      this.stats.stipesOrTrunks++;

      // Short sterile pedestal
      const pedCurve = growCurve(
        add(site.pos, v3(0, -0.003, 0)),
        normalize(add(scale(UP, Math.cos(lean)), scale(leanDir, Math.sin(lean)))),
        v3(1, 0, 0),
        h * 0.3,
        6,
        (t0, t1) => ({ pitch: lean * 0.4 * (t1 - t0) }),
      );
      this.emitClosedTube(
        stipeMesh,
        pedCurve,
        (t) => bodyR * (0.42 - 0.14 * t),
        tier >= 3 ? 12 : 9,
        () => colSterile,
        0,
        swayGain,
        this.colonyPhase,
        0.7,
        0.3,
      );

      // Round gem-studded puffball body — pyriform sphere
      const bodyBase = pedCurve.atT(1.0);
      const cols = tier >= 3 ? 48 : 32;
      const rows = tier >= 3 ? 22 : 14;
      const bodyFlex = this.evalFlex(add(bodyBase.pos, v3(0, bodyH * 0.7, 0)), h, swayGain);
      const posGrid: V3[][] = [];
      const colGrid: RGB[][] = [];
      const windGrid: WindVec[][] = [];
      for (let r = 0; r <= rows; r++) {
        const t = r / rows; // 0 = sterile base → 1 = apex pore
        const pRow: V3[] = [];
        const cRow: RGB[] = [];
        const wRow: WindVec[] = [];
        // Pear-shaped: fuller toward the top, slight apex flattening
        const sinP = Math.sin(clamp(t * 0.94 + 0.05, 0, 1) * Math.PI);
        const rr = bodyR * Math.pow(sinP, 0.62) * (0.72 + 0.42 * t);
        const yProf = bodyH * t;
        for (let c = 0; c <= cols; c++) {
          const th = (c / cols) * TAU;
          const bump = 1 + 0.02 * Math.sin(th * 17 + t * 13);
          const pt = add(
            bodyBase.pos,
            v3(Math.cos(th) * rr * bump + leanDir.x * bodyH * 0.12 * t * t,
              yProf,
              Math.sin(th) * rr * bump + leanDir.z * bodyH * 0.12 * t * t),
          );
          const mottle = 0.5 + 0.5 * fbm3(Math.cos(th) * 3.0, t * 6.0, Math.sin(th) * 3.0, 0x161 + g, 3);
          let col = mixRgb(colBody, colBodyDeep, mottle * 0.5);
          col = mixRgb(col, colPore, smoothstep(0.9, 1.0, t) * 0.55);
          pRow.push(pt);
          cRow.push(col);
          wRow.push([lerp1(0.2, 0.95, t), bodyFlex, this.colonyPhase, 0]);
        }
        posGrid.push(pRow);
        colGrid.push(cRow);
        windGrid.push(wRow);
      }
      this.emitSurfaceGrid(capsMesh, posGrid, colGrid, windGrid, 0.6, Math.max(0.35, p.translucency));
      this.stats.capsOrShelves++;

      // Conical gem spines covering the upper body + apical pore crater
      const nSpines = Math.round((tier >= 3 ? 320 : 160) * p.vesicleAbundance * (p.organDensity * 0.7 + 0.3));
      for (let i = 0; i < nSpines; i++) {
        const iRng = cRng.fork(0x91 + i * 37);
        const t = lerp1(0.16, 0.93, Math.sqrt(iRng.next()));
        const th = i * GOLDEN_ANGLE + iRng.range(-0.15, 0.15);
        const sinP = Math.sin(clamp(t * 0.94 + 0.05, 0, 1) * Math.PI);
        const rr = bodyR * Math.pow(sinP, 0.62) * (0.72 + 0.42 * t);
        const yProf = bodyH * t;
        const center = add(
          bodyBase.pos,
          v3(Math.cos(th) * rr + leanDir.x * bodyH * 0.12 * t * t,
            yProf,
            Math.sin(th) * rr + leanDir.z * bodyH * 0.12 * t * t),
        );
        const radial = normalize(
          v3(Math.cos(th) * (0.75 + 0.4 * t), 0.5 + 0.45 * t, Math.sin(th) * (0.75 + 0.4 * t)),
        );
        const sLen = bodyR * 0.16 * iRng.vary(1.0, 0.35) * clamp(p.organLength * 20, 0.5, 1.6);
        this.emitClosedOvoid(
          hymeniumMesh,
          addScaled(center, radial, -sLen * 0.15),
          radial,
          sLen,
          sLen * 0.3,
          4,
          3,
          mixRgb(colSpine, colBody, 0.3),
          mixRgb(colSpine, hexToLinearRgb('#fffdf5'), 0.45),
          0.5,
          0.5,
          [lerp1(0.2, 0.95, t), bodyFlex, this.colonyPhase, 0],
        );
        this.stats.gillsOrSpines++;
      }

      // Apical pore crater ring
      const apex = add(bodyBase.pos, v3(leanDir.x * bodyH * 0.12, bodyH, leanDir.z * bodyH * 0.12));
      const nCrate = tier >= 3 ? 14 : 10;
      const craterR = bodyR * 0.16;
      const cTop: number[] = [];
      const cBot: number[] = [];
      for (let j = 0; j < nCrate; j++) {
        const th = (j / nCrate) * TAU;
        cTop.push(
          hymeniumMesh.addVertex({
            x: apex.x + Math.cos(th) * craterR * 1.5,
            y: apex.y - bodyR * 0.04,
            z: apex.z + Math.sin(th) * craterR * 1.5,
            tx: -Math.sin(th), ty: 0, tz: Math.cos(th),
            u: j / nCrate, v: 0,
            color: mixRgb(colBody, colSpine, 0.4),
            wind: [0.95, bodyFlex, this.colonyPhase, 0],
            pivot: this.groundOrigin,
            roughness: 0.55,
            translucency: 0.4,
            detailMetric: 0.7,
            anatomyLevel: 3,
          }),
        );
        cBot.push(
          hymeniumMesh.addVertex({
            x: apex.x + Math.cos(th) * craterR * 0.55,
            y: apex.y - bodyR * 0.13,
            z: apex.z + Math.sin(th) * craterR * 0.55,
            tx: -Math.sin(th), ty: 0, tz: Math.cos(th),
            u: j / nCrate, v: 1,
            color: mixRgb(colPore, hexToLinearRgb('#241f10'), 0.55),
            wind: [0.95, bodyFlex, this.colonyPhase, 0],
            pivot: this.groundOrigin,
            roughness: 0.5,
            translucency: 0.35,
            detailMetric: 0.9,
            anatomyLevel: 3,
          }),
        );
      }
      for (let j = 0; j < nCrate; j++) {
        const j1 = (j + 1) % nCrate;
        hymeniumMesh.addQuad(cTop[j], cTop[j1], cBot[j1], cBot[j]);
      }
      this.stats.gillsOrSpines++;
    }
  }

  // ===========================================================================
  // 8. TURKEY TAIL BRACKET (Trametes versicolor)
  // ===========================================================================
  private buildTrametesVersicolor(
    tier: number,
    holdfastMesh: PartMesh,
    stipeMesh: PartMesh,
    capsMesh: PartMesh,
    hymeniumMesh: PartMesh,
  ): void {
    const p = this.p;
    const colWood = hexToLinearRgb(p.hueHoldfast);
    const colWoodDark = mixRgb(colWood, hexToLinearRgb('#17110a'), 0.45);
    const colZoneA = hexToLinearRgb(p.huePrimary);
    const colZoneB = hexToLinearRgb(p.hueAccent);
    const colZoneC = mixRgb(colZoneA, hexToLinearRgb('#c9b48a'), 0.6);
    const colFuzz = hexToLinearRgb(p.hueSecondary);
    const colPore = mixRgb(colFuzz, hexToLinearRgb('#efe8d0'), 0.5);

    const H = Math.max(0.1, p.colonyHeight);
    const swayGain = 0.1 * p.windSway;
    const site = this.layoutColony(0, 1)[0]; // single wood stub anchor
    const g = 0;
    const cRng = this.rng.fork(0x1700 + g * 89);

    // Decaying nurse-log wood stub lying on the substrate
    const stubLen = H * 1.15;
    const stubR = H * 0.16;
    const stubAz = cRng.range(0, TAU);
    const stubDir = v3(Math.cos(stubAz), 0, Math.sin(stubAz));
    const stubStart = add(site.pos, scale(stubDir, -stubLen * 0.5));
    const stubEnd = add(site.pos, scale(stubDir, stubLen * 0.5));
    const stubCurve = this.curveFromPoints([
      stubStart,
      add(site.pos, v3(0, stubR * 0.35, 0)),
      stubEnd,
    ]);
    this.emitClosedTube(
      holdfastMesh,
      stubCurve,
      (t) => stubR * (1.15 - 0.3 * Math.abs(t - 0.5) * 1.4) * (1 + 0.1 * Math.sin(t * 14 + 1.2)),
      tier >= 3 ? 16 : 11,
      (t) => mixRgb(colWood, colWoodDark, 0.35 + 0.4 * Math.abs(Math.sin(t * 21))),
      0,
      0,
      this.colonyPhase,
      0.85,
      0.1,
    );
    this.stats.stipesOrTrunks = 1;

    // Mycelial fans creeping from the wood onto the litter
    const nFans = tier >= 3 ? 6 : 4;
    for (let t = 0; t < nFans; t++) {
      const fRng = cRng.fork(0x41 + t * 29);
      const az = t * GOLDEN_ANGLE;
      const start = add(site.pos, v3(Math.cos(az) * stubR * 1.4, 0.004, Math.sin(az) * stubR * 1.4));
      const end = add(site.pos, v3(Math.cos(az) * stubR * 4.2, 0.001, Math.sin(az) * stubR * 4.2));
      const fanCurve = this.curveFromPoints([
        start,
        lerpV3(start, end, 0.5),
        end,
      ]);
      this.emitClosedTube(
        holdfastMesh,
        fanCurve,
        (u) => Math.max(0.0012, stubR * 0.14 * (1 - 0.7 * u)),
        4,
        () => mixRgb(colWood, colFuzz, 0.5),
        0,
        0,
        this.colonyPhase,
        0.8,
        0.14,
      );
    }

    // Stacked zonate fan brackets shelf-stacked along the wood
    const nBrackets = Math.max(3, Math.round(p.colonyCount));
    for (let b = 0; b < nBrackets; b++) {
      const bRng = cRng.fork(0x1710 + b * 47);
      const uFrac = lerp1(0.14, 0.86, nBrackets === 1 ? 0.5 : b / (nBrackets - 1));
      const attachFr = stubCurve.atT(uFrac);
      const bAz = b * 2.4 + 0.7 + bRng.range(-0.3, 0.3);
      const bDir = v3(Math.cos(bAz), 0, Math.sin(bAz));
      const bracketR = H * lerp1(0.34, 0.5, bRng.next()) * p.canopySpread;
      const tilt = bRng.range(0.1, 0.34); // shelves angle slightly upward
      const up = v3(0, 1, 0);

      // Thickened sessile attachment pad
      const padPt = addScaled(attachFr.pos, normalize(add(scale(bDir, 0.8), v3(0, 0.35, 0))), stubR * 0.75);
      this.emitClosedOvoid(
        stipeMesh,
        addScaled(padPt, bDir, -bracketR * 0.06),
        normalize(add(scale(bDir, 0.7), v3(0, 0.5, 0))),
        bracketR * 0.16,
        stubR * 0.42,
        6,
        4,
        colWoodDark,
        mixRgb(colWood, colZoneC, 0.4),
        0.8,
        0.12,
        [0.3, swayGain, this.colonyPhase, 0],
      );
      this.stats.ornaments++;

      // Fan shelf: half-disc surface with concentric zonation bands
      const cols = tier >= 3 ? 40 : 26; // radial
      const rowsArc = tier >= 3 ? 26 : 17; // angular fan
      const fanHalf = TAU * 0.36; // ~130° fan
      const posGrid: V3[][] = [];
      const colGrid: RGB[][] = [];
      const windGrid: WindVec[][] = [];
      const bFlex = swayGain;
      for (let r = 0; r <= rowsArc; r++) {
        const af = r / rowsArc; // 0..1 across the fan
        const th = (af - 0.5) * fanHalf;
        const pRow: V3[] = [];
        const cRow: RGB[] = [];
        const wRow: WindVec[] = [];
        for (let c = 0; c <= cols; c++) {
          const t = c / cols; // 0 = attachment → 1 = outer margin
          // Wavy fan margin
          const marginWave =
            1 +
            0.1 * Math.sin(af * 9.4 + b * 2.1) * p.ruffleWave * Math.pow(t, 2.5) +
            0.05 * Math.sin(af * 21 + b) * Math.pow(t, 3.0);
          const rr = bracketR * Math.pow(t, 0.92) * marginWave;
          // Local fan frame: bDir outward, up tilted
          const side = v3(-bDir.z, 0, bDir.x);
          const outDir = normalize(add(scale(bDir, Math.cos(th)), scale(side, Math.sin(th))));
          const shelfRise = Math.sin(tilt) * rr * 0.55 + Math.sin(t * Math.PI) * bracketR * 0.1;
          const droop = -Math.pow(t, 2.2) * bracketR * 0.14 * (1 - Math.abs(af - 0.5) * 0.8);
          const pt = add(
            padPt,
            add(scale(outDir, rr * Math.cos(th) * 0.4 + rr * 0.75), v3(0, shelfRise + droop, 0)),
          );
          // Concentric zonation: blue-grey / tan / cream bands
          const zonePhase =
            t * 7.2 +
            0.6 * Math.sin(af * 4.4 + b) +
            0.35 * fbm3(af * 3.2, t * 4.4, b * 1.7, 0x172 + b, 2);
          const z = 0.5 + 0.5 * Math.sin(zonePhase * Math.PI);
          const z2 = 0.5 + 0.5 * Math.sin(zonePhase * Math.PI * 0.5 + 1.1);
          let col = mixRgb(colZoneA, colZoneB, z * 0.7);
          col = mixRgb(col, colZoneC, z2 * 0.45);
          col = mixRgb(col, colFuzz, smoothstep(0.86, 1.0, t) * 0.7);
          col = mixRgb(col, colWoodDark, smoothstep(0.12, 0.0, t) * 0.5);
          pRow.push(pt);
          cRow.push(col);
          wRow.push([lerp1(0.3, 0.9, t), bFlex, this.colonyPhase + b * 0.03, 0]);
        }
        posGrid.push(pRow);
        colGrid.push(cRow);
        windGrid.push(wRow);
      }
      this.emitSurfaceGrid(capsMesh, posGrid, colGrid, windGrid, 0.72, Math.max(0.12, p.translucency * 0.5));
      this.stats.capsOrShelves++;

      // White pore underside offset just below the shelf
      const uRows = tier >= 3 ? 7 : 5;
      const uPos: V3[][] = [];
      const uCol: RGB[][] = [];
      const uWind: WindVec[][] = [];
      for (let r = 0; r <= uRows; r++) {
        const af = r / uRows;
        const th = (af - 0.5) * fanHalf * 0.97;
        const pRow: V3[] = [];
        const cRow: RGB[] = [];
        const wRow: WindVec[] = [];
        for (let c = 0; c <= cols; c++) {
          const t = c / cols;
          const marginWave =
            1 + 0.1 * Math.sin(af * 9.4 + b * 2.1) * p.ruffleWave * Math.pow(t, 2.5);
          const rr = bracketR * Math.pow(t, 0.92) * marginWave * 0.985;
          const side = v3(-bDir.z, 0, bDir.x);
          const outDir = normalize(add(scale(bDir, Math.cos(th)), scale(side, Math.sin(th))));
          const shelfRise = Math.sin(tilt) * rr * 0.55 + Math.sin(t * Math.PI) * bracketR * 0.1;
          const droop = -Math.pow(t, 2.2) * bracketR * 0.14 * (1 - Math.abs(af - 0.5) * 0.8);
          const pt = add(
            padPt,
            add(
              scale(outDir, rr * Math.cos(th) * 0.4 + rr * 0.75),
              v3(0, shelfRise + droop - bracketR * 0.035, 0),
            ),
          );
          pRow.push(pt);
          const pore = 0.5 + 0.5 * Math.sin(t * 60 + af * 40);
          cRow.push(mixRgb(colPore, colZoneC, pore * 0.22 + t * 0.12));
          wRow.push([lerp1(0.3, 0.9, t), bFlex, this.colonyPhase + b * 0.03, 0]);
        }
        uPos.push(pRow);
        uCol.push(cRow);
        uWind.push(wRow);
      }
      this.emitSurfaceGrid(hymeniumMesh, uPos, uCol, uWind, 0.68, 0.22);
      this.stats.gillsOrSpines++;
    }
  }

  // ===========================================================================
  // 9. LION'S MANE (Hericium erinaceus)
  // ===========================================================================
  private buildHericiumErinaceus(
    tier: number,
    holdfastMesh: PartMesh,
    stipeMesh: PartMesh,
    capsMesh: PartMesh,
    hymeniumMesh: PartMesh,
  ): void {
    const p = this.p;
    const colWood = hexToLinearRgb(p.hueHoldfast);
    const colWoodDark = mixRgb(colWood, hexToLinearRgb('#1a130c'), 0.45);
    const colMass = hexToLinearRgb(p.huePrimary);
    const colMassDeep = mixRgb(colMass, hexToLinearRgb(p.hueSecondary), 0.45);
    const colSpine = hexToLinearRgb(p.hueSecondary);
    const colSpineTip = hexToLinearRgb(p.hueAccent);

    const H = Math.max(0.1, p.colonyHeight);
    const swayGain = 0.5 * p.windSway;
    const site = this.layoutColony(0, 1)[0];
    const cRng = this.rng.fork(0x1900);

    // Rotting wood anchor chunk
    const stubR = H * 0.2;
    const stubAz = cRng.range(0, TAU);
    const stubDir = v3(Math.cos(stubAz), 0, Math.sin(stubAz));
    const stubCurve = this.curveFromPoints([
      add(site.pos, scale(stubDir, -stubR * 2.4)),
      add(site.pos, v3(0, stubR * 0.5, 0)),
      add(site.pos, scale(stubDir, stubR * 2.4)),
    ]);
    this.emitClosedTube(
      holdfastMesh,
      stubCurve,
      (t) => stubR * (1.2 - 0.35 * Math.abs(t - 0.5) * 1.5) * (1 + 0.12 * Math.sin(t * 11)),
      tier >= 3 ? 14 : 10,
      (t) => mixRgb(colWood, colWoodDark, 0.3 + 0.45 * Math.abs(Math.sin(t * 17 + 0.8))),
      0,
      0,
      this.colonyPhase,
      0.85,
      0.1,
    );
    this.stats.stipesOrTrunks = 1;

    // Mycelial anchor cords
    const nCords = tier >= 3 ? 6 : 4;
    for (let t = 0; t < nCords; t++) {
      const tRng = cRng.fork(0x51 + t * 23);
      const az = t * GOLDEN_ANGLE;
      const start = add(site.pos, v3(Math.cos(az) * stubR * 1.6, 0.004, Math.sin(az) * stubR * 1.6));
      const end = add(site.pos, v3(Math.cos(az) * stubR * 4.6, 0.001, Math.sin(az) * stubR * 4.6));
      const cordCurve = this.curveFromPoints([start, lerpV3(start, end, 0.5), end]);
      this.emitClosedTube(
        holdfastMesh,
        cordCurve,
        (u) => Math.max(0.0012, stubR * 0.13 * (1 - 0.7 * u)),
        4,
        () => mixRgb(colWood, colMass, 0.4),
        0,
        0,
        this.colonyPhase,
        0.8,
        0.15,
      );
    }

    // Lateral snowy attachment trunk carrying the cushion off the log
    const trunkStart = add(stubCurve.atT(0.5).pos, v3(0, stubR * 0.4, 0));
    const trunkDir = normalize(v3(cRng.range(-0.2, 0.2), 1.0, cRng.range(-0.2, 0.2)));
    const trunkLen = H * 0.34;
    const trunkCurve = growCurve(
      trunkStart,
      trunkDir,
      anyPerpendicular(trunkDir),
      trunkLen,
      7,
      (t0, t1) => ({ pitch: 0.18 * (t1 - t0), yaw: 0.1 * (t1 - t0) }),
    );
    this.emitClosedTube(
      stipeMesh,
      trunkCurve,
      (t) => H * 0.14 * (1.1 - 0.4 * t),
      tier >= 3 ? 13 : 9,
      (t) => mixRgb(colMass, colWood, 0.35 + 0.3 * t),
      0,
      swayGain * 0.5,
      this.colonyPhase,
      0.55,
      Math.max(0.4, p.translucency),
    );
    this.stats.stipesOrTrunks++;

    // Snowy cushion core mass hung off the upper flank of the log
    const nBlobs = Math.max(1, Math.round(p.colonyCount));
    for (let bl = 0; bl < nBlobs; bl++) {
      const bRng = cRng.fork(0x1910 + bl * 53);
      const uFrac = nBlobs === 1 ? 0.5 : lerp1(0.25, 0.75, bl / (nBlobs - 1));
      const attachFr = stubCurve.atT(uFrac);
      const blobDir = normalize(v3(bRng.range(-0.3, 0.3), 1.0, bRng.range(-0.3, 0.3)));
      const blobR = H * 0.36 * p.canopySpread * bRng.vary(1.0, 0.1);
      const blobCenter = addScaled(attachFr.pos, blobDir, blobR * 0.72);
      const blobFlex = this.evalFlex(blobCenter, H, swayGain);

      // Irregular lobed cushion via ovoid + noise displacement
      this.emitClosedOvoid(
        capsMesh,
        addScaled(blobCenter, blobDir, -blobR * 0.9),
        blobDir,
        blobR * 1.75,
        blobR,
        tier >= 3 ? 18 : 13,
        tier >= 3 ? 11 : 8,
        colMassDeep,
        colMass,
        0.55,
        Math.max(0.5, p.translucency),
        [0.6, blobFlex, this.colonyPhase, 0],
      );
      this.stats.capsOrShelves++;

      // Pendant icicle spine cascades dripping from the cushion underside
      const nSpines = Math.round((tier >= 3 ? 150 : 80) * p.organDensity);
      for (let i = 0; i < nSpines; i++) {
        const sRng = bRng.fork(0x61 + i * 41);
        // Sample directions on the lower hemisphere of the cushion
        const az = i * GOLDEN_ANGLE + sRng.range(-0.2, 0.2);
        const elev = lerp1(-1.15, 0.45, Math.sqrt(sRng.next())); // mostly hanging below
        const dir = normalize(
          v3(Math.cos(az) * Math.cos(elev), Math.sin(elev), Math.sin(az) * Math.cos(elev)),
        );
        const surf = addScaled(blobCenter, dir, blobR * 0.92);
        const hangLen =
          H * clamp(p.organLength * 3.2, 0.18, 0.62) * sRng.vary(1.0, 0.3) * lerp1(0.55, 1.15, clamp(-elev, 0, 1));
        const hangDir = normalize(add(scale(dir, 0.42), v3(0, -1, 0)));
        const spineCurve = growCurve(
          surf,
          hangDir,
          anyPerpendicular(hangDir),
          hangLen,
          5,
          (t0, t1) => ({ pitch: 0.3 * (t1 - t0), yaw: sRng.range(-0.1, 0.1) * (t1 - t0) }),
        );
        const spineR = blobR * 0.05 * sRng.vary(1.0, 0.3) * clamp(p.organWidth * 3.3, 0.6, 1.5);
        this.emitCappedTentacleTube(
          hymeniumMesh,
          spineCurve,
          tier >= 3 ? 6 : 5,
          (u) => Math.max(0.0012, spineR * (1 - 0.72 * Math.pow(u, 1.3))),
          (u) => mixRgb(colSpine, colSpineTip, smoothstep(0.55, 1.0, u) * 0.75),
          blobFlex,
          swayGain * 0.5,
          0.05 * p.windSway,
          this.colonyPhase + i * 0.011,
          0.42,
          Math.max(0.55, p.translucency),
        );
        this.stats.gillsOrSpines++;
      }
    }
  }

  // ===========================================================================
  // 10. BIOLUMINESCENT GHOST MYCENA (Mycena chlorophos)
  // ===========================================================================
  private buildMycenaChlorophos(
    tier: number,
    holdfastMesh: PartMesh,
    stipeMesh: PartMesh,
    capsMesh: PartMesh,
    hymeniumMesh: PartMesh,
  ): void {
    const p = this.p;
    const colDebris = hexToLinearRgb(p.hueHoldfast);
    const colDebrisDark = mixRgb(colDebris, hexToLinearRgb('#151009'), 0.5);
    const colStipe = mixRgb(colDebris, hexToLinearRgb(p.huePrimary), 0.55);
    const colCap = hexToLinearRgb(p.huePrimary);
    const colCapDeep = mixRgb(colCap, hexToLinearRgb(p.hueSecondary), 0.5);
    const colGlow = hexToLinearRgb(p.hueAccent);
    const colGlowSoft = mixRgb(colGlow, hexToLinearRgb(p.huePolyp), 0.45);

    const H = Math.max(0.03, p.colonyHeight);
    const swayGain = 0.7 * p.windSway;
    const totalStalks = Math.max(2, Math.round(p.colonyCount));
    const sites = this.layoutColony(0.22 * p.canopySpread * this.siteScale(), Math.max(1, Math.ceil(totalStalks / 3)));

    for (const site of sites) {
      const g = site.idx;
      const cRng = this.rng.fork(0x1a00 + g * 97);

      // Decaying woody debris mound
      this.emitClosedOvoid(
        holdfastMesh,
        add(site.pos, v3(0, -0.006, 0)),
        UP,
        H * 0.34,
        H * 0.62 * p.canopySpread,
        tier >= 3 ? 14 : 10,
        6,
        colDebrisDark,
        colDebris,
        0.88,
        0.08,
        [0, 0, this.colonyPhase, 0],
      );
      const nChips = tier >= 3 ? 8 : 5;
      for (let t = 0; t < nChips; t++) {
        const tRng = cRng.fork(0x71 + t * 17);
        const az = t * GOLDEN_ANGLE;
        const rr = H * 0.5 * tRng.range(0.4, 1.1);
        const chipPos = add(site.pos, v3(Math.cos(az) * rr, H * 0.1 * tRng.next(), Math.sin(az) * rr));
        this.emitClosedOvoid(
          holdfastMesh,
          chipPos,
          normalize(v3(tRng.range(-1, 1), 0.6, tRng.range(-1, 1))),
          H * 0.2 * tRng.vary(1.0, 0.4),
          H * 0.09 * tRng.vary(1.0, 0.4),
          5,
          4,
          colDebrisDark,
          mixRgb(colDebris, colStipe, 0.4),
          0.85,
          0.1,
          [0, 0, this.colonyPhase, 0],
        );
      }
      this.stats.stipesOrTrunks++;

      // Cluster of ghost bonnets (colonyCount distributed across sites)
      const perSite = Math.ceil(totalStalks / sites.length);
      const nStalks = Math.min(perSite, totalStalks - g * perSite);
      if (nStalks <= 0) continue;
      for (let s = 0; s < nStalks; s++) {
        const sRng = cRng.fork(0x1a10 + s * 43);
        const az = s * GOLDEN_ANGLE + sRng.range(-0.3, 0.3);
        const rr = H * 0.55 * p.canopySpread * Math.sqrt((s + 0.5) / nStalks) * sRng.vary(1.0, 0.25);
        const basePos = add(site.pos, v3(Math.cos(az) * rr, H * 0.18, Math.sin(az) * rr));
        const h = H * sRng.vary(1.0, 0.2);
        const stipeR = h * 0.05;
        const capR = h * 0.42 * p.canopySpread;
        const capH = h * 0.36;
        const lean = p.windLeanDeg * DEG2RAD * 0.7 + sRng.range(-0.14, 0.14);
        const leanAz = az + sRng.range(-0.6, 0.6);
        const leanDir = v3(Math.cos(leanAz), 0, Math.sin(leanAz));
        const stipeInit = normalize(add(scale(UP, Math.cos(lean)), scale(leanDir, Math.sin(lean))));

        const stipeCurve = growCurve(
          basePos,
          stipeInit,
          anyPerpendicular(stipeInit),
          h * 0.92,
          tier >= 3 ? 14 : 10,
          (t0, t1) => ({
            pitch: (lean * 0.6 + Math.sin(t1 * Math.PI * 1.4) * 0.12) * (t1 - t0),
            yaw: 0.2 * Math.cos(t1 * Math.PI * 0.9) * (t1 - t0),
          }),
        );

        // Wiry translucent curved stipe
        this.emitClosedTube(
          stipeMesh,
          stipeCurve,
          (t) => stipeR * (1.25 - 0.5 * t) * (1 + 0.05 * Math.sin(t * 20)),
          tier >= 3 ? 8 : 6,
          (t) => mixRgb(colStipe, colCapDeep, t * 0.4),
          0,
          swayGain * 0.85,
          this.colonyPhase + s * 0.05,
          0.4,
          Math.max(0.6, p.translucency),
        );

        // Striate campanulate ghost bonnet pileus
        const capAttach = stipeCurve.atT(1.0);
        const cols = tier >= 3 ? 40 : 26;
        const rows = tier >= 3 ? 11 : 7;
        const capFlex = this.evalFlex(add(capAttach.pos, v3(0, capH, 0)), h, swayGain);
        const posGrid: V3[][] = [];
        const colGrid: RGB[][] = [];
        const windGrid: WindVec[][] = [];
        for (let r = 0; r <= rows; r++) {
          const t = r / rows; // 0 = apex → 1 = striate margin
          const pRow: V3[] = [];
          const cRow: RGB[] = [];
          const wRow: WindVec[] = [];
          // Campanulate: rounded apex, walls flaring to a striate margin
          const rr = capR * Math.pow(Math.sin(clamp(t * 0.8 + 0.2, 0, 1) * Math.PI * 0.55), 0.75) * (0.55 + 0.45 * t);
          const yProf = capH * (1 - Math.pow(t, 1.7)) - capH * 0.1 * Math.pow(t, 3.0);
          for (let c = 0; c <= cols; c++) {
            const th = (c / cols) * TAU;
            // Radial striations fluting the margin
            const striate = 1 + 0.055 * Math.cos(th * 16) * smoothstep(0.35, 1.0, t);
            const wr = rr * striate;
            const pt = add(capAttach.pos, v3(Math.cos(th) * wr, yProf, Math.sin(th) * wr));
            const stria = 0.5 + 0.5 * Math.cos(th * 16);
            let col = mixRgb(colCap, colCapDeep, stria * 0.5 * smoothstep(0.3, 1.0, t));
            // Bioluminescent glow strongest at the margin & between gill lines
            col = mixRgb(col, colGlowSoft, smoothstep(0.55, 1.0, t) * (0.35 + 0.4 * (1 - stria)));
            pRow.push(pt);
            cRow.push(col);
            wRow.push([lerp1(0.55, 0.95, t), capFlex, this.colonyPhase + s * 0.05, t > 0.8 ? 0.04 : 0]);
          }
          posGrid.push(pRow);
          colGrid.push(cRow);
          windGrid.push(wRow);
        }
        this.emitSurfaceGrid(capsMesh, posGrid, colGrid, windGrid, 0.34, Math.max(0.7, p.translucency));
        this.stats.capsOrShelves++;

        // Bioluminescent gill plates beneath the bonnet
        const nGills = Math.round((tier >= 3 ? 18 : 12) * p.organDensity);
        for (let gi = 0; gi < nGills; gi++) {
          const th = (gi / nGills) * TAU;
          const nSegs = tier >= 3 ? 5 : 4;
          const topRow: number[] = [];
          const botRow: number[] = [];
          for (let seg = 0; seg <= nSegs; seg++) {
            const sf = seg / nSegs;
            const tt = lerp1(0.3, 0.97, sf);
            const rr = capR * Math.pow(Math.sin(clamp(tt * 0.8 + 0.2, 0, 1) * Math.PI * 0.55), 0.75) * (0.55 + 0.45 * tt) * 0.94;
            const yTop = capAttach.pos.y + capH * (1 - Math.pow(tt, 1.7)) - capH * 0.1 * Math.pow(tt, 3.0) + 0.001;
            const depth = capH * 0.4 * (0.35 + 0.65 * sf);
            const topPt = v3(capAttach.pos.x + Math.cos(th) * rr, yTop, capAttach.pos.z + Math.sin(th) * rr);
            const botPt = v3(topPt.x, topPt.y - depth, topPt.z);
            const glowCol = mixRgb(colGlow, colGlowSoft, sf * 0.6);
            topRow.push(
              hymeniumMesh.addVertex({
                x: topPt.x, y: topPt.y, z: topPt.z,
                tx: -Math.sin(th), ty: 0, tz: Math.cos(th),
                u: sf, v: 0,
                color: glowCol,
                wind: [0.8, this.evalFlex(topPt, h, swayGain * 1.1), this.colonyPhase + s * 0.05, 0],
                pivot: this.groundOrigin,
                roughness: 0.28,
                translucency: Math.max(0.75, p.translucency),
                detailMetric: 0.8,
                anatomyLevel: 3,
              }),
            );
            botRow.push(
              hymeniumMesh.addVertex({
                x: botPt.x, y: botPt.y, z: botPt.z,
                tx: -Math.sin(th), ty: 0, tz: Math.cos(th),
                u: sf, v: 1,
                color: mixRgb(glowCol, colGlow, 0.4),
                wind: [0.9, this.evalFlex(botPt, h, swayGain * 1.3), this.colonyPhase + s * 0.05, 0.05],
                pivot: this.groundOrigin,
                roughness: 0.25,
                translucency: Math.max(0.8, p.translucency),
                detailMetric: 0.95,
                anatomyLevel: 3,
              }),
            );
          }
          for (let seg = 0; seg < nSegs; seg++) {
            hymeniumMesh.addQuad(topRow[seg], topRow[seg + 1], botRow[seg + 1], botRow[seg]);
          }
          this.stats.gillsOrSpines++;
        }
      }
    }
  }

  // ===========================================================================
  // Reusable Sculptural Primitives
  // ===========================================================================

  private curveFromPoints(pts: V3[]): CurveLine {
    const c = new CurveLine();
    let right = v3(1, 0, 0);
    for (let i = 0; i < pts.length; i++) {
      const p0 = pts[Math.max(0, i - 1)];
      const p1 = pts[Math.min(pts.length - 1, i + 1)];
      const dRaw = sub(p1, p0);
      const dir = lengthSq(dRaw) > 1e-12 ? normalize(dRaw) : UP;
      let rProj = projectOnPlane(right, dir);
      rProj = lengthSq(rProj) > 1e-9 ? normalize(rProj) : anyPerpendicular(dir);
      right = rProj;
      c.push(pts[i], dir, right);
    }
    return c;
  }

  private emitSurfaceGrid(
    mesh: PartMesh,
    posGrid: V3[][],
    colGrid: RGB[][],
    windGrid: WindVec[][],
    roughness: number,
    translucency: number,
  ): void {
    const rows = posGrid.length - 1;
    const cols = posGrid[0].length - 1;
    const idxGrid: number[][] = [];

    for (let r = 0; r <= rows; r++) {
      const rowIds: number[] = [];
      for (let c = 0; c <= cols; c++) {
        const pU0 = posGrid[Math.max(0, r - 1)][c];
        const pU1 = posGrid[Math.min(rows, r + 1)][c];
        const pV0 = posGrid[r][Math.max(0, c - 1)];
        const pV1 = posGrid[r][Math.min(cols, c + 1)];
        let nrm = cross(sub(pU1, pU0), sub(pV1, pV0));
        nrm = lengthSq(nrm) > 1e-12 ? normalize(nrm) : UP;
        const tang = lengthSq(sub(pV1, pV0)) > 1e-12 ? normalize(sub(pV1, pV0)) : v3(1, 0, 0);
        const pt = posGrid[r][c];

        rowIds.push(
          mesh.addVertex({
            x: pt.x, y: pt.y, z: pt.z,
            nx: nrm.x, ny: nrm.y, nz: nrm.z,
            tx: tang.x, ty: tang.y, tz: tang.z,
            u: c / cols, v: r / rows,
            color: colGrid[r][c],
            wind: windGrid[r][c],
            pivot: this.groundOrigin,
            roughness,
            translucency,
            detailMetric: r / rows,
            anatomyLevel: 1,
          }),
        );
      }
      idxGrid.push(rowIds);
    }
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        mesh.addQuad(idxGrid[r][c], idxGrid[r + 1][c], idxGrid[r + 1][c + 1], idxGrid[r][c + 1]);
      }
    }
  }

  private emitClosedTube(
    mesh: PartMesh,
    curve: CurveLine,
    radiusAt: (t: number) => number,
    sides: number,
    colorAt: (t: number) => RGB,
    baseFlex: number,
    extraFlex: number,
    phase: number,
    roughness: number,
    translucency: number,
  ): void {
    const rings: number[][] = [];
    for (let i = 0; i < curve.count; i++) {
      const fr = curve.frameAtIndex(i);
      const t = fr.t;
      const r = Math.max(0.0008, radiusAt(t));
      const col = colorAt(t);
      const flex = baseFlex + Math.pow(t, 1.45) * extraFlex;
      const row: number[] = [];
      for (let j = 0; j < sides; j++) {
        const th = (j / sides) * TAU;
        const pt = add(fr.pos, add(scale(fr.right, Math.cos(th) * r), scale(fr.up, Math.sin(th) * r)));
        row.push(
          mesh.addVertex({
            x: pt.x, y: pt.y, z: pt.z,
            tx: fr.dir.x, ty: fr.dir.y, tz: fr.dir.z,
            u: j / sides, v: t,
            color: col,
            wind: [t, flex, phase, 0],
            pivot: this.groundOrigin,
            roughness,
            translucency,
            detailMetric: 0.5,
            anatomyLevel: 2,
          }),
        );
      }
      rings.push(row);
    }

    const f0 = curve.frameAtIndex(0);
    const cap0 = mesh.addVertex({
      x: f0.pos.x, y: f0.pos.y, z: f0.pos.z,
      tx: f0.dir.x, ty: f0.dir.y, tz: f0.dir.z,
      u: 0.5, v: 0, color: colorAt(0), wind: [0, baseFlex, phase, 0], pivot: this.groundOrigin,
      roughness, translucency, detailMetric: 0.4, anatomyLevel: 2,
    });
    for (let j = 0; j < sides; j++) {
      mesh.addTri(cap0, rings[0][(j + 1) % sides], rings[0][j]);
    }
    for (let i = 0; i < rings.length - 1; i++) {
      for (let j = 0; j < sides; j++) {
        const j1 = (j + 1) % sides;
        mesh.addQuad(rings[i][j], rings[i][j1], rings[i + 1][j1], rings[i + 1][j]);
      }
    }
    const f1 = curve.atT(1.0);
    const cap1 = mesh.addVertex({
      x: f1.pos.x, y: f1.pos.y, z: f1.pos.z,
      tx: f1.dir.x, ty: f1.dir.y, tz: f1.dir.z,
      u: 0.5, v: 1, color: colorAt(1), wind: [1, baseFlex + extraFlex, phase, 0], pivot: this.groundOrigin,
      roughness, translucency, detailMetric: 0.8, anatomyLevel: 2,
    });
    const last = rings[rings.length - 1];
    for (let j = 0; j < sides; j++) {
      mesh.addTri(last[j], last[(j + 1) % sides], cap1);
    }
  }

  private emitClosedOvoid(
    mesh: PartMesh,
    basePos: V3,
    axisDir: V3,
    len: number,
    maxRad: number,
    uSegs: number,
    vRings: number,
    colBase: RGB,
    colApex: RGB,
    roughness: number,
    translucency: number,
    rigidWind: WindVec,
  ): void {
    const ax = normalize(axisDir);
    const right = anyPerpendicular(ax);
    const up = normalize(cross(ax, right));

    const vStart = mesh.addVertex({
      x: basePos.x, y: basePos.y, z: basePos.z,
      tx: ax.x, ty: ax.y, tz: ax.z,
      u: 0.5, v: 0,
      color: colBase,
      wind: rigidWind,
      pivot: this.groundOrigin,
      roughness,
      translucency,
      detailMetric: 0.5,
      anatomyLevel: 3,
    });

    const rings: number[][] = [];
    for (let r = 1; r < vRings; r++) {
      const t = r / vRings;
      const sinP = Math.sin(t * Math.PI) * (0.88 + 0.22 * t);
      const rad = maxRad * sinP;
      const center = addScaled(basePos, ax, len * t);
      const col = mixRgb(colBase, colApex, smoothstep(0.15, 0.9, t));
      const row: number[] = [];
      for (let j = 0; j < uSegs; j++) {
        const th = (j / uSegs) * TAU;
        const pt = add(center, add(scale(right, Math.cos(th) * rad), scale(up, Math.sin(th) * rad)));
        row.push(
          mesh.addVertex({
            x: pt.x, y: pt.y, z: pt.z,
            tx: ax.x, ty: ax.y, tz: ax.z,
            u: j / uSegs, v: t,
            color: col,
            wind: rigidWind,
            pivot: this.groundOrigin,
            roughness,
            translucency,
            detailMetric: 0.78,
            anatomyLevel: 3,
          }),
        );
      }
      rings.push(row);
    }

    const apexPt = addScaled(basePos, ax, len);
    const vEnd = mesh.addVertex({
      x: apexPt.x, y: apexPt.y, z: apexPt.z,
      tx: ax.x, ty: ax.y, tz: ax.z,
      u: 0.5, v: 1,
      color: colApex,
      wind: rigidWind,
      pivot: this.groundOrigin,
      roughness,
      translucency,
      detailMetric: 0.95,
      anatomyLevel: 3,
    });

    for (let j = 0; j < uSegs; j++) {
      mesh.addTri(vStart, rings[0][(j + 1) % uSegs], rings[0][j]);
    }
    for (let r = 0; r < rings.length - 1; r++) {
      for (let j = 0; j < uSegs; j++) {
        const j1 = (j + 1) % uSegs;
        mesh.addQuad(rings[r][j], rings[r][j1], rings[r + 1][j1], rings[r + 1][j]);
      }
    }
    const last = rings[rings.length - 1];
    for (let j = 0; j < uSegs; j++) {
      mesh.addTri(last[j], last[(j + 1) % uSegs], vEnd);
    }
  }

  private emitCappedTentacleTube(
    mesh: PartMesh,
    curve: CurveLine,
    sides: number,
    radiusAt: (u: number) => number,
    colorAt: (u: number) => RGB,
    attachFlex: number,
    extraFlex: number,
    maxFlutter: number,
    phase: number,
    roughness: number,
    translucency: number,
  ): void {
    const rings: number[][] = [];
    for (let i = 0; i < curve.count; i++) {
      const fr = curve.frameAtIndex(i);
      const u = fr.t;
      const r = radiusAt(u);
      const col = colorAt(u);
      const flex = attachFlex + Math.pow(u, 1.45) * extraFlex;
      const flut = maxFlutter * u * u;
      const wVec: WindVec = [u, flex, phase, flut];

      const row: number[] = [];
      for (let j = 0; j < sides; j++) {
        const th = (j / sides) * TAU;
        const rad = add(scale(fr.right, Math.cos(th)), scale(fr.up, Math.sin(th)));
        const pt = addScaled(fr.pos, rad, r);
        const nrm = normalize(add(rad, scale(fr.dir, u > 0.85 ? 0.38 : 0.06)));
        row.push(
          mesh.addVertex({
            x: pt.x, y: pt.y, z: pt.z,
            nx: nrm.x, ny: nrm.y, nz: nrm.z,
            tx: fr.dir.x, ty: fr.dir.y, tz: fr.dir.z,
            u: j / sides, v: u,
            color: col,
            wind: wVec,
            pivot: this.groundOrigin,
            roughness,
            translucency,
            detailMetric: smoothstep(0.6, 1.0, u),
            anatomyLevel: 3,
          }),
        );
      }
      rings.push(row);
    }

    for (let i = 0; i < rings.length - 1; i++) {
      for (let j = 0; j < sides; j++) {
        const j1 = (j + 1) % sides;
        mesh.addQuad(rings[i][j], rings[i][j1], rings[i + 1][j1], rings[i + 1][j]);
      }
    }

    const fEnd = curve.atT(1.0);
    const rEnd = radiusAt(1.0);
    const tipPt = addScaled(fEnd.pos, fEnd.dir, rEnd * 0.65);
    const vCap = mesh.addVertex({
      x: tipPt.x, y: tipPt.y, z: tipPt.z,
      nx: fEnd.dir.x, ny: fEnd.dir.y, nz: fEnd.dir.z,
      tx: fEnd.right.x, ty: fEnd.right.y, tz: fEnd.right.z,
      u: 0.5, v: 1.0,
      color: colorAt(1.0),
      wind: [1.0, attachFlex + extraFlex, phase, maxFlutter],
      pivot: this.groundOrigin,
      roughness,
      translucency,
      detailMetric: 1.0,
      anatomyLevel: 3,
    });
    const last = rings[rings.length - 1];
    for (let j = 0; j < sides; j++) {
      mesh.addTri(last[j], last[(j + 1) % sides], vCap);
    }
  }
}

/** Colony scatter reach scaled by substrate footprint (matches buildScene marine mapping). */