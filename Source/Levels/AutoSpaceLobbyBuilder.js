/*====================================================================================================================================
                                                        AUTOSPACELOBBYBUILDER.JS
====================================================================================================================================*/
// Exact 1:1 WebGPU scene assembly for the 3 AutoSpace Studio Demonstration Lobbies from Frontier- (arena/1552dd30-frontier):
//   0: "Lobby 1: Cyclorama Studio"
//   1: "Lobby 2: Forest Soundstage"
//   2: "Lobby 3: Racing Pit Garage"

import {
  StudioMaterialRegister,
  BlackbodyKelvinToLinearRgb,
  SrgbHexToLinearRgb,
} from "./StudioMaterialPalette.js";
import {
  computeHtmlAimAngles,
  computeTripodMountHeight,
  buildCycloramaSurface,
  buildTiledFloorSurface,
  buildCeilingTrussSurface,
  buildTripodSurface,
  buildCinemaCameraSurface,
  buildLightFixtureSurface,
  buildWorkstationSurface,
  buildForestBackdropSurface,
  buildStudioFanSurface,
  buildGarageShellSurface,
  buildCarLiftSurface,
  buildGaragePropsSurface,
  buildGarageCablesSurface,
  buildRaceTrackSurface,
} from "../Geometry/StudioProceduralSurface.js";
import {
  makeAimedAreaQuadLight,
  makeAimedPhotometricLight,
  makeLinearTubeLight,
} from "../Lighting/EmissiveLightHierarchy.js";
import { IesProfileId } from "../Lighting/PhotometricCatalog.js";

const DegToRad = Math.PI / 180.0;

function scaleRgb(c, s) {
  return [c[0] * s, c[1] * s, c[2] * s];
}

function add3(a, b) {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

function normalize3(v, fb = [0, -1, 0]) {
  const l = Math.hypot(v[0], v[1], v[2]);
  return l > 1e-7 ? [v[0] / l, v[1] / l, v[2] / l] : fb;
}

function rotateYaw3(localPt, scale, yawRad) {
  const c = Math.cos(yawRad), s = Math.sin(yawRad);
  const x = localPt[0] * scale;
  const y = localPt[1] * scale;
  const z = localPt[2] * scale;
  return [x * c + z * s, y, -x * s + z * c];
}

/**
 * Appends automotive emissive lamps (ECE Low-Beam headlamps + Linear DRL strips + Ruby Tail linear bars)
 * transformed from vehicle local lampSockets (`headLeft, headRight, tailLeft, tailRight`) into world space.
 */
export function buildVehicleOpticLuminaires(vehicleSpec, vehicleIdx, lampSockets) {
  const out = [];
  if (!vehicleSpec.lampsActive) return out;

  const { translation: T, yawRad, scale } = vehicleSpec;
  const fwd = rotateYaw3([1, 0, 0], 1.0, yawRad);
  const right = rotateYaw3([0, 0, 1], 1.0, yawRad);
  const worldPt = (lp) => add3(T, rotateYaw3(lp, scale, yawRad));

  const hlLeft  = worldPt(lampSockets.headLeft);
  const hlRight = worldPt(lampSockets.headRight);
  const tlLeft  = worldPt(lampSockets.tailLeft);
  const tlRight = worldPt(lampSockets.tailRight);

  const aimDist = 8.5;
  const dropY = -0.34;
  const hlColor = scaleRgb(BlackbodyKelvinToLinearRgb(6000.0), 32.0);

  out.push(
    makeAimedPhotometricLight({
      id: `veh_${vehicleIdx}_hl_l`,
      name: `${vehicleSpec.name} · Left ECE Headlamp`,
      group: "vehicle",
      position: add3(hlLeft, scaleRgb(fwd, 0.08)),
      aimTarget: [hlLeft[0] + fwd[0] * aimDist, hlLeft[1] + dropY, hlLeft[2] + fwd[2] * aimDist],
      intensityRgb: hlColor,
      range: 20.0,
      lensRadius: 0.075,
      profileId: IesProfileId.LowBeamHeadlamp,
    }),
    makeAimedPhotometricLight({
      id: `veh_${vehicleIdx}_hl_r`,
      name: `${vehicleSpec.name} · Right ECE Headlamp`,
      group: "vehicle",
      position: add3(hlRight, scaleRgb(fwd, 0.08)),
      aimTarget: [hlRight[0] + fwd[0] * aimDist, hlRight[1] + dropY, hlRight[2] + fwd[2] * aimDist],
      intensityRgb: hlColor,
      range: 20.0,
      lensRadius: 0.075,
      profileId: IesProfileId.LowBeamHeadlamp,
    })
  );

  // Crisp LED DRL linear signature bars
  const drlHalf = scaleRgb(right, 0.13);
  const drlRad = scaleRgb(BlackbodyKelvinToLinearRgb(6400.0), 16.0);
  out.push(
    makeLinearTubeLight({
      id: `veh_${vehicleIdx}_drl_l`,
      name: `${vehicleSpec.name} · Left DRL Bar`,
      group: "vehicle",
      pointA: add3(add3(hlLeft, scaleRgb(fwd, 0.07)), scaleRgb(drlHalf, -1.0)),
      pointB: add3(add3(hlLeft, scaleRgb(fwd, 0.07)), drlHalf),
      emitNormal: fwd,
      tubeRadius: 0.022,
      range: 8.5,
      radiance: drlRad,
    }),
    makeLinearTubeLight({
      id: `veh_${vehicleIdx}_drl_r`,
      name: `${vehicleSpec.name} · Right DRL Bar`,
      group: "vehicle",
      pointA: add3(add3(hlRight, scaleRgb(fwd, 0.07)), scaleRgb(drlHalf, -1.0)),
      pointB: add3(add3(hlRight, scaleRgb(fwd, 0.07)), drlHalf),
      emitNormal: fwd,
      tubeRadius: 0.022,
      range: 8.5,
      radiance: drlRad,
    })
  );

  // Ruby LED rear light bars casting deep crimson emissive floor & wall GI + shadows
  const bwd = [-fwd[0], -fwd[1], -fwd[2]];
  const tailHalf = scaleRgb(right, 0.21);
  const rubyRadiance = [30.0, 1.10, 0.52];
  out.push(
    makeLinearTubeLight({
      id: `veh_${vehicleIdx}_tail_l`,
      name: `${vehicleSpec.name} · Left Ruby Tail Bar`,
      group: "vehicle",
      pointA: add3(add3(tlLeft, scaleRgb(bwd, 0.07)), scaleRgb(tailHalf, -1.0)),
      pointB: add3(add3(tlLeft, scaleRgb(bwd, 0.07)), tailHalf),
      emitNormal: bwd,
      tubeRadius: 0.028,
      range: 9.5,
      radiance: rubyRadiance,
    }),
    makeLinearTubeLight({
      id: `veh_${vehicleIdx}_tail_r`,
      name: `${vehicleSpec.name} · Right Ruby Tail Bar`,
      group: "vehicle",
      pointA: add3(add3(tlRight, scaleRgb(bwd, 0.07)), scaleRgb(tailHalf, -1.0)),
      pointB: add3(add3(tlRight, scaleRgb(bwd, 0.07)), tailHalf),
      emitNormal: bwd,
      tubeRadius: 0.028,
      range: 9.5,
      radiance: rubyRadiance,
    })
  );

  return out;
}

/**
 * Merges individual StudioMeshBuilder outputs while recording per-triangle shadow flags and semantic object ranges
 * so WorldSurfelCompiler enforces minimum surfel quotas on every thin object!
 */
function createTaggedSceneBuilder() {
  const chunks = [];
  const objectRanges = [];
  let runningTriCount = 0;

  const addMesh = (name, category, castShadows, mesh) => {
    if (!mesh || mesh.triangleCount <= 0) return;
    const startTri = runningTriCount;
    const triCount = mesh.triangleCount;
    runningTriCount += triCount;
    chunks.push({ mesh, castShadows: castShadows ? 1 : 0 });
    objectRanges.push({
      name,
      category,
      castShadows: !!castShadows,
      startTri,
      triCount,
    });
  };

  const finalize = () => {
    const positions = new Float32Array(runningTriCount * 9);
    const normals = new Float32Array(runningTriCount * 9);
    const materialSlots = new Uint16Array(runningTriCount);
    const castShadowsFlags = new Uint8Array(runningTriCount);

    let cursor = 0;
    for (const { mesh, castShadows } of chunks) {
      const tc = mesh.triangleCount;
      positions.set(mesh.positions, cursor * 9);
      normals.set(mesh.normals, cursor * 9);
      materialSlots.set(mesh.materialSlots, cursor);
      castShadowsFlags.fill(castShadows, cursor, cursor + tc);
      cursor += tc;
    }

    return {
      staticMesh: {
        triangleCount: runningTriCount,
        positions,
        normals,
        materialSlots,
      },
      staticCastShadows: castShadowsFlags,
      objectRanges,
    };
  };

  return { addMesh, finalize };
}

/*------------------------------------------------------------------------------------------------------------------------------------
  LOBBY 1: CYCLORAMA STUDIO (Exact 1:1 port of Lobby1CycloramaLevel.cpp)
------------------------------------------------------------------------------------------------------------------------------------*/
export function buildLobby1Cyclorama(lampSockets) {
  const materials = new StudioMaterialRegister();
  const builder = createTaggedSceneBuilder();
  const heroAim = [0.0, 0.88, -0.15];

  // 1. Studio Architecture
  builder.addMesh(
    "Cyclorama Infinity Cove",
    "architecture",
    true,
    buildCycloramaSurface({ coveWidth: 18.0, floorDepth: 13.5, wallHeight: 7.0, coveRadius: 2.2 }, {}, [0.0, 0.0, -0.8])
  );
  builder.addMesh(
    "Glossy Tiled Studio Floor",
    "architecture",
    false,
    buildTiledFloorSurface({ floorWidth: 48.0, floorDepth: 40.0, tilePitch: 1.5, checkerTiles: true }, {}, [0.0, 0.0, 0.0])
  );
  builder.addMesh(
    "Ribbed Ceiling & Truss",
    "rigging",
    true,
    buildCeilingTrussSurface({ spanWidth: 34.0, spanDepth: 28.0, ceilingHeight: 7.25, ribCount: 16, trussGrid: true }, {}, [0.0, 0.0, -0.5])
  );

  // 2. Hierarchical Lighting Rigs (5 physical rigs + luminaires)
  const luminaires = [];

  // Overhead Softbox Bank (7.2 x 4.0 m)
  builder.addMesh(
    "Overhead Softbox Bank",
    "luminaire_shell",
    false,
    buildLightFixtureSurface({ fixtureStyle: "Overhead Softbox", apertureWidth: 7.2, apertureHeight: 4.0, housingDepth: 0.30 }, {}, [0.0, 4.22, -0.25])
  );
  luminaires.push(
    makeAimedAreaQuadLight({
      id: "l1_overhead_softbox",
      name: "Overhead Softbox Area Light (7.2x4.0m)",
      group: "studio",
      center: [0.0, 3.98, -0.25],
      aimTarget: [0.0, 0.40, -0.25],
      width: 7.2,
      height: 4.0,
      radiance: [3.25, 3.42, 3.70],
    })
  );

  // Key Fresnel Tripod + Barn-Door Fresnel + Key Fresnel IES Light
  {
    const base = [-3.65, 0.0, 1.55];
    const tp = { standHeight: 1.58, columnLift: 0.34, legSpreadDeg: 27.0, tubeRadius: 0.017, legSegments: 3, spreader: true, casters: true, floorMat: false, powerCable: true };
    const mountH = computeTripodMountHeight(tp);
    const aim = computeHtmlAimAngles([base[0], mountH, base[2]], heroAim);
    tp.headTiltDeg = aim.pitchDeg;
    builder.addMesh("Key Fresnel Tripod", "thin_prop", true, buildTripodSurface(tp, { yawDeg: aim.yawDeg }, base));
    const fixPos = [base[0], mountH, base[2]];
    builder.addMesh(
      "Barn-Door Fresnel Fixture",
      "luminaire_shell",
      false,
      buildLightFixtureSurface({ fixtureStyle: "Barn-Door Fresnel", apertureWidth: 0.48, apertureHeight: 0.48, housingDepth: 0.42, yokeTiltDeg: aim.pitchDeg }, { yawDeg: aim.yawDeg }, fixPos)
    );
    const aimDir = normalize3([heroAim[0] - fixPos[0], heroAim[1] - fixPos[1], heroAim[2] - fixPos[2]]);
    const lampPos = [fixPos[0] + aimDir[0] * 0.34, fixPos[1] + 0.28 + aimDir[1] * 0.34, fixPos[2] + aimDir[2] * 0.34];
    luminaires.push(
      makeAimedPhotometricLight({
        id: "l1_key_fresnel",
        name: "Key Fresnel IES Light (5400K)",
        group: "studio",
        position: lampPos,
        aimTarget: heroAim,
        intensityRgb: [64.0, 59.0, 52.0],
        range: 22.0,
        lensRadius: 0.16,
        profileId: IesProfileId.StudioFresnel,
      })
    );
  }

  // Umbrella Fill Tripod + Parabolic Umbrella + Umbrella Bounce Area Light
  {
    const base = [3.45, 0.0, 1.85];
    const tp = { standHeight: 1.56, columnLift: 0.32, legSpreadDeg: 28.0, tubeRadius: 0.016, legSegments: 3, spreader: true, casters: false, floorMat: false, powerCable: true };
    const mountH = computeTripodMountHeight(tp);
    const aim = computeHtmlAimAngles([base[0], mountH, base[2]], heroAim);
    tp.headTiltDeg = aim.pitchDeg;
    builder.addMesh("Umbrella Fill Tripod", "thin_prop", true, buildTripodSurface(tp, { yawDeg: aim.yawDeg }, base));
    const fixPos = [base[0], mountH, base[2]];
    builder.addMesh(
      "Parabolic Umbrella Modifier",
      "luminaire_shell",
      false,
      buildLightFixtureSurface({ fixtureStyle: "Parabolic Umbrella", apertureWidth: 1.48, apertureHeight: 1.48, housingDepth: 0.48, yokeTiltDeg: aim.pitchDeg }, { yawDeg: aim.yawDeg }, fixPos)
    );
    const aimDir = normalize3([heroAim[0] - fixPos[0], heroAim[1] - fixPos[1], heroAim[2] - fixPos[2]]);
    const lampPos = [fixPos[0] + aimDir[0] * 0.28, fixPos[1] + 0.24 + aimDir[1] * 0.28, fixPos[2] + aimDir[2] * 0.28];
    luminaires.push(
      makeAimedAreaQuadLight({
        id: "l1_umbrella_fill",
        name: "Umbrella Bounce Area Light (5800K)",
        group: "studio",
        center: lampPos,
        aimTarget: heroAim,
        width: 1.55,
        height: 1.55,
        radiance: [4.8, 5.15, 5.75],
      })
    );
  }

  // Back-Left Rim Tripod + Rim LED Panel + Rim LED Area Light
  {
    const base = [-4.35, 0.0, -2.65];
    const tp = { standHeight: 1.72, columnLift: 0.38, legSpreadDeg: 26.0, tubeRadius: 0.017, legSegments: 3, spreader: true, casters: true, floorMat: false, powerCable: true };
    const mountH = computeTripodMountHeight(tp);
    const aim = computeHtmlAimAngles([base[0], mountH, base[2]], heroAim);
    tp.headTiltDeg = aim.pitchDeg;
    builder.addMesh("Back-Left Rim Tripod", "thin_prop", true, buildTripodSurface(tp, { yawDeg: aim.yawDeg }, base));
    const fixPos = [base[0], mountH, base[2]];
    builder.addMesh(
      "Rim LED Panel Fixture",
      "luminaire_shell",
      false,
      buildLightFixtureSurface({ fixtureStyle: "Studio LED Panel", apertureWidth: 1.15, apertureHeight: 0.68, housingDepth: 0.14, yokeTiltDeg: aim.pitchDeg }, { yawDeg: aim.yawDeg }, fixPos)
    );
    const aimDir = normalize3([heroAim[0] - fixPos[0], heroAim[1] - fixPos[1], heroAim[2] - fixPos[2]]);
    const lampPos = [fixPos[0] + aimDir[0] * 0.22, fixPos[1] + 0.34 + aimDir[1] * 0.22, fixPos[2] + aimDir[2] * 0.22];
    luminaires.push(
      makeAimedAreaQuadLight({
        id: "l1_rim_led",
        name: "Rim LED Area Light (6300K)",
        group: "emissive",
        center: lampPos,
        aimTarget: heroAim,
        width: 1.15,
        height: 0.68,
        radiance: [8.2, 9.4, 11.4],
      })
    );
  }

  // Back-Right Accent Tripod + Octa Softbox Strobe + Accent Strobe IES Light
  {
    const base = [4.55, 0.0, -2.40];
    const tp = { standHeight: 1.66, columnLift: 0.36, legSpreadDeg: 26.0, tubeRadius: 0.016, legSegments: 3, spreader: true, casters: true, floorMat: false, powerCable: true };
    const mountH = computeTripodMountHeight(tp);
    const aim = computeHtmlAimAngles([base[0], mountH, base[2]], heroAim);
    tp.headTiltDeg = aim.pitchDeg;
    builder.addMesh("Back-Right Accent Tripod", "thin_prop", true, buildTripodSurface(tp, { yawDeg: aim.yawDeg }, base));
    const fixPos = [base[0], mountH, base[2]];
    builder.addMesh(
      "Octa Softbox Strobe",
      "luminaire_shell",
      false,
      buildLightFixtureSurface({ fixtureStyle: "Octa Softbox", apertureWidth: 0.96, apertureHeight: 0.96, housingDepth: 0.42, yokeTiltDeg: aim.pitchDeg }, { yawDeg: aim.yawDeg }, fixPos)
    );
    const aimDir = normalize3([heroAim[0] - fixPos[0], heroAim[1] - fixPos[1], heroAim[2] - fixPos[2]]);
    const lampPos = [fixPos[0] + aimDir[0] * 0.32, fixPos[1] + 0.22 + aimDir[1] * 0.32, fixPos[2] + aimDir[2] * 0.32];
    luminaires.push(
      makeAimedPhotometricLight({
        id: "l1_accent_strobe",
        name: "Accent Strobe IES Light (5600K)",
        group: "studio",
        position: lampPos,
        aimTarget: heroAim,
        intensityRgb: [48.0, 50.0, 56.0],
        range: 22.0,
        lensRadius: 0.18,
        profileId: IesProfileId.FocusedSunStrobe,
      })
    );
  }

  // Outer-bay studio downlights so Left/Right companion cars on outer glossy slate also cast crisp shadows + GI
  luminaires.push(
    makeAimedAreaQuadLight({
      id: "l1_left_bay_panel",
      name: "Outer Left Bay Overhead Diffuser",
      group: "emissive",
      center: [-12.0, 6.65, 4.6],
      aimTarget: [-12.2, 0.4, 4.8],
      width: 3.8,
      height: 2.2,
      radiance: [3.2, 3.4, 3.7],
    }),
    makeAimedAreaQuadLight({
      id: "l1_right_bay_panel",
      name: "Outer Right Bay Overhead Diffuser",
      group: "emissive",
      center: [12.0, 6.65, 4.6],
      aimTarget: [12.2, 0.4, 4.8],
      width: 3.8,
      height: 2.2,
      radiance: [3.2, 3.4, 3.7],
    })
  );

  // 3. Mounted Studio Camera Rigs
  {
    const camABase = [-3.25, 0.0, 5.75];
    const tpA = { standHeight: 1.38, columnLift: 0.20, legSpreadDeg: 24.0, tubeRadius: 0.020, legSegments: 3, spreader: true, casters: false, floorMat: true, powerCable: true };
    const mA = computeTripodMountHeight(tpA);
    const aimA = computeHtmlAimAngles([camABase[0], mA, camABase[2]], heroAim);
    tpA.headTiltDeg = aimA.pitchDeg;
    builder.addMesh("Cinema Tripod A", "thin_prop", true, buildTripodSurface(tpA, { yawDeg: aimA.yawDeg }, camABase));
    builder.addMesh("Cinema Camera A", "prop", true, buildCinemaCameraSurface({ cameraStyle: "Cinema Matte Box", lensLength: 0.34, reelRadius: 0.13, pitchDeg: aimA.pitchDeg }, { yawDeg: aimA.yawDeg }, [camABase[0], mA, camABase[2]]));

    const camBBase = [2.55, 0.0, 5.65];
    const tpB = { standHeight: 1.24, columnLift: 0.18, legSpreadDeg: 25.0, tubeRadius: 0.018, legSegments: 3, spreader: true, casters: false, floorMat: true, powerCable: true };
    const mB = computeTripodMountHeight(tpB);
    const aimB = computeHtmlAimAngles([camBBase[0], mB, camBBase[2]], heroAim);
    tpB.headTiltDeg = aimB.pitchDeg;
    builder.addMesh("Cinema Tripod B", "thin_prop", true, buildTripodSurface(tpB, { yawDeg: aimB.yawDeg }, camBBase));
    builder.addMesh("Medium Format Camera B", "prop", true, buildCinemaCameraSurface({ cameraStyle: "Medium Format Tether", lensLength: 0.24, reelRadius: 0.08, pitchDeg: aimB.pitchDeg }, { yawDeg: aimB.yawDeg }, [camBBase[0], mB, camBBase[2]]));
  }

  // 4. Studio Props & Crew + Emissive Tether Laptop Display
  builder.addMesh(
    "Tether Workstation & Desk",
    "prop",
    true,
    buildWorkstationSurface({ deskWidth: 1.48, deskDepth: 0.72, deskHeight: 0.78, hasDesk: true, flightCases: true, coiledCables: true }, { yawDeg: -28.0 }, [5.9, 0.0, 6.45])
  );
  builder.addMesh(
    "Grip Cases & Floor Mats",
    "prop",
    true,
    buildWorkstationSurface({ deskWidth: 1.0, deskDepth: 0.55, deskHeight: 0.65, hasDesk: false, flightCases: true, coiledCables: true }, { yawDeg: 24.0 }, [-6.2, 0.0, 6.1])
  );
  luminaires.push(
    makeAimedAreaQuadLight({
      id: "l1_tether_lcd",
      name: "Tether Laptop Emissive Screen",
      group: "emissive",
      center: [5.74, 0.94, 6.36],
      aimTarget: [5.10, 0.92, 7.15],
      width: 0.40,
      height: 0.24,
      radiance: [2.2, 3.8, 6.4],
    })
  );

  // 5. Vehicles (Exact 3 vehicles from Lobby1CycloramaLevel.cpp)
  const heroBrake = materials.registerCaliperPaint("HeroCrimsonCaliper", SrgbHexToLinearRgb(0xb81d24));
  const goldBrake = materials.registerCaliperPaint("GoldCaliper", SrgbHexToLinearRgb(0xd49b24));
  const vehicles = [
    {
      name: "Hero Coupe · Cyclorama (Obsidian Gloss)",
      isVehicle: true,
      translation: [0.0, 0.026, -0.15],
      yawRad: -16.0 * DegToRad,
      scale: 0.76,
      bodyPaintSlot: materials.registerVehiclePaint("ObsidianGloss", SrgbHexToLinearRgb(0x111319), 0.84, 0.13),
      caliperSlot: heroBrake,
      lampsActive: true,
      driveable: true,
    },
    {
      name: "Alpine GT · Outer Left Bay",
      isVehicle: true,
      translation: [-12.2, 0.0, 4.8],
      yawRad: -24.0 * DegToRad,
      scale: 0.74,
      bodyPaintSlot: materials.registerVehiclePaint("AlpineGT3White", SrgbHexToLinearRgb(0xeceff3), 0.18, 0.16),
      caliperSlot: heroBrake,
      lampsActive: true,
      driveable: false,
    },
    {
      name: "Liquid Tourer · Outer Right Bay",
      isVehicle: true,
      translation: [12.2, 0.0, 4.8],
      yawRad: -156.0 * DegToRad,
      scale: 0.74,
      bodyPaintSlot: materials.registerVehiclePaint("LiquidTitanium", SrgbHexToLinearRgb(0x9ca5b4), 0.92, 0.18),
      caliperSlot: goldBrake,
      lampsActive: true,
      driveable: false,
    },
  ];

  vehicles.forEach((v, idx) => {
    luminaires.push(...buildVehicleOpticLuminaires(v, idx, lampSockets));
  });

  const built = builder.finalize();
  return {
    id: 0,
    title: "Lobby 1: Cyclorama Studio",
    subtitle: "Seamless White Infinity Cove, 7.2x4.0m Silk Softbox, 5 Studio Lighting Rigs & 3 Clearcoat GT Cars",
    worldBounds: { min: [-24.0, -0.4, -18.0], max: [24.0, 7.6, 18.0] },
    skyAmbientTop: [0.045, 0.050, 0.060],
    skyAmbientGround: [0.018, 0.020, 0.024],
    dustMotes: false,
    exposureEv: 0.18,
    materials,
    ...built,
    vehicles,
    luminaires,
    cameraPresets: [
      { name: "Hero 3/4 · Cyclorama", position: [5.75, 1.62, 6.45], target: [0.0, 0.88, -0.15], fovDeg: 36 },
      { name: "Stand Legs & Emissive Softbox Shadows", position: [-4.85, 1.48, 5.35], target: [0.15, 0.78, -0.25], fovDeg: 40 },
      { name: "Wide Studio Cove, Truss & Crew", position: [8.85, 3.10, 10.60], target: [-0.25, 1.25, -0.35], fovDeg: 44 },
      { name: "Ruby Taillights & Rim Panel GI", position: [-4.15, 1.18, -4.35], target: [0.05, 0.72, -0.15], fovDeg: 40 },
    ],
  };
}

/*------------------------------------------------------------------------------------------------------------------------------------
  LOBBY 2: FOREST SOUNDSTAGE (Exact 1:1 port of Lobby2ForestStageLevel.cpp)
------------------------------------------------------------------------------------------------------------------------------------*/
export function buildLobby2ForestStage(lampSockets) {
  const materials = new StudioMaterialRegister();
  const builder = createTaggedSceneBuilder();
  const heroAim = [0.0, 1.10, -0.35];

  // 1. Forest Soundstage Set (Backlit LED Volume + V-Flags, Concrete Floor, Ceiling Truss)
  builder.addMesh(
    "Forest LED Backdrop & V-Flags",
    "emissive_architecture",
    true,
    buildForestBackdropSurface({ screenWidth: 12.4, screenHeight: 6.2, prosceniumWidth: 20.5, wallHeight: 7.25 }, {}, [0.0, 0.0, -5.65])
  );
  builder.addMesh(
    "Studio Concrete Floor",
    "architecture",
    false,
    buildTiledFloorSurface({ floorWidth: 46.0, floorDepth: 40.0, tilePitch: 1.8, checkerTiles: true }, {}, [0.0, 0.0, 1.5])
  );
  builder.addMesh(
    "Ribbed Ceiling & Truss",
    "rigging",
    true,
    buildCeilingTrussSurface({ spanWidth: 26.0, spanDepth: 22.0, ceilingHeight: 7.25, ribCount: 14, trussGrid: true }, {}, [0.0, 0.0, -0.8])
  );

  // 2. Studio Wind Fan (Blower)
  {
    const fanBase = [-5.25, 0.0, 1.65];
    const aimFan = computeHtmlAimAngles([fanBase[0], 1.28, fanBase[2]], heroAim);
    builder.addMesh(
      "Studio Wind Fan (Blower)",
      "prop",
      true,
      buildStudioFanSurface({ standHeight: 1.28, fanRadius: 0.52, tiltDeg: -4.0 }, { yawDeg: aimFan.yawDeg }, fanBase)
    );
  }

  // 3. Lighting Rigs + Emissive Forest LED Volume Panels
  const luminaires = [
    // Backlit 12.4m x 6.2m Forest LED Volume Screen at Z = -5.63m (3 contiguous emerald/canopy panels casting huge green emissive shadows!)
    makeAimedAreaQuadLight({
      id: "l2_forest_led_center",
      name: "Forest LED Volume · Center Glade",
      group: "emissive",
      center: [0.0, 3.18, -5.58],
      aimTarget: [0.0, 2.20, 2.0],
      width: 4.4,
      height: 6.0,
      radiance: [1.45, 4.95, 1.65],
    }),
    makeAimedAreaQuadLight({
      id: "l2_forest_led_left",
      name: "Forest LED Volume · Left Pine Canopy",
      group: "emissive",
      center: [-4.15, 3.18, -5.58],
      aimTarget: [-3.2, 2.10, 2.0],
      width: 3.9,
      height: 6.0,
      radiance: [0.72, 3.65, 1.20],
    }),
    makeAimedAreaQuadLight({
      id: "l2_forest_led_right",
      name: "Forest LED Volume · Right Moss Wall",
      group: "emissive",
      center: [4.15, 3.18, -5.58],
      aimTarget: [3.2, 2.10, 2.0],
      width: 3.9,
      height: 6.0,
      radiance: [0.92, 3.95, 1.30],
    }),
  ];

  // Overhead Softbox Bank (6.4 x 3.8 m)
  builder.addMesh(
    "Overhead Softbox Bank",
    "luminaire_shell",
    false,
    buildLightFixtureSurface({ fixtureStyle: "Overhead Softbox", apertureWidth: 6.4, apertureHeight: 3.8, housingDepth: 0.30 }, {}, [0.0, 4.42, -0.45])
  );
  luminaires.push(
    makeAimedAreaQuadLight({
      id: "l2_overhead_softbox",
      name: "Overhead Softbox Area Light (6.4x3.8m)",
      group: "studio",
      center: [0.0, 4.18, -0.45],
      aimTarget: heroAim,
      width: 6.4,
      height: 3.8,
      radiance: [3.10, 3.35, 3.55],
    }),
    makeAimedPhotometricLight({
      id: "l2_sun_fresnel",
      name: "Key Sun Fresnel IES Light (3450K)",
      group: "studio",
      position: [-4.75, 2.70, 1.45],
      aimTarget: heroAim,
      intensityRgb: [76.0, 56.0, 34.0],
      range: 24.0,
      lensRadius: 0.18,
      profileId: IesProfileId.StudioFresnel,
    }),
    makeAimedAreaQuadLight({
      id: "l2_umbrella_fill",
      name: "Umbrella Bounce Area Light",
      group: "studio",
      center: [4.85, 2.35, 2.15],
      aimTarget: heroAim,
      width: 1.55,
      height: 1.55,
      radiance: [4.2, 4.65, 4.95],
    }),
    makeAimedAreaQuadLight({
      id: "l2_rim_led",
      name: "Canopy Edge Rim LED Light",
      group: "emissive",
      center: [-4.95, 2.75, -2.55],
      aimTarget: heroAim,
      width: 1.05,
      height: 0.62,
      radiance: [6.8, 7.8, 9.2],
    }),
    makeAimedPhotometricLight({
      id: "l2_accent_strobe",
      name: "Warm Sun-Rim Backlight IES (3250K)",
      group: "studio",
      position: [5.05, 2.65, -2.25],
      aimTarget: heroAim,
      intensityRgb: [62.0, 44.0, 26.5],
      range: 22.0,
      lensRadius: 0.18,
      profileId: IesProfileId.FocusedSunStrobe,
    })
  );

  // Physical stands for the stage key & rim lights so thin legs cast woodland shadows
  {
    const keyBase = [-4.75, 0.0, 1.45];
    const tp = { standHeight: 2.10, columnLift: 0.42, legSpreadDeg: 27.0, tubeRadius: 0.017, legSegments: 3, spreader: true, casters: true, floorMat: false, powerCable: true };
    const aim = computeHtmlAimAngles([keyBase[0], 2.60, keyBase[2]], heroAim);
    tp.headTiltDeg = aim.pitchDeg;
    builder.addMesh("Sun Fresnel Stand", "thin_prop", true, buildTripodSurface(tp, { yawDeg: aim.yawDeg }, keyBase));
    builder.addMesh("Sun Fresnel Housing", "luminaire_shell", false, buildLightFixtureSurface({ fixtureStyle: "Barn-Door Fresnel", apertureWidth: 0.50, apertureHeight: 0.50, housingDepth: 0.42, yokeTiltDeg: aim.pitchDeg }, { yawDeg: aim.yawDeg }, [-4.75, 2.60, 1.45]));
  }

  // 4. Crew Props
  builder.addMesh(
    "Tether Workstation & Desk",
    "prop",
    true,
    buildWorkstationSurface({ deskWidth: 1.48, deskDepth: 0.72, deskHeight: 0.78, hasDesk: true, flightCases: true, coiledCables: true }, { yawDeg: -28.0 }, [6.4, 0.0, 6.85])
  );
  builder.addMesh(
    "Grip Cases & Cables",
    "prop",
    true,
    buildWorkstationSurface({ deskWidth: 1.0, deskDepth: 0.55, deskHeight: 0.65, hasDesk: false, flightCases: true, coiledCables: true }, { yawDeg: 22.0 }, [-6.8, 0.0, 6.55])
  );

  // 5. 4 Vehicles (Exact from Lobby2ForestStageLevel.cpp)
  const sageBrake = materials.registerCaliperPaint("SageCaliper", SrgbHexToLinearRgb(0x8c9c7a));
  const redBrake  = materials.registerCaliperPaint("CrimsonCaliper", SrgbHexToLinearRgb(0xb81d24));
  const vehicles = [
    {
      name: "Hero Vehicle · Forest Sage",
      isVehicle: true,
      translation: [0.0, 0.0, -0.35],
      yawRad: -22.0 * DegToRad,
      scale: 0.78,
      bodyPaintSlot: materials.registerVehiclePaint("ForestSage", SrgbHexToLinearRgb(0x7ea689), 0.42, 0.16),
      caliperSlot: sageBrake,
      lampsActive: true,
      driveable: true,
    },
    {
      name: "Obsidian Coupe · Left Stage",
      isVehicle: true,
      translation: [-11.8, 0.0, 4.2],
      yawRad: -24.0 * DegToRad,
      scale: 0.74,
      bodyPaintSlot: materials.registerVehiclePaint("ObsidianGloss", SrgbHexToLinearRgb(0x111319), 0.84, 0.14),
      caliperSlot: redBrake,
      lampsActive: true,
      driveable: false,
    },
    {
      name: "Alpine GT · Right Stage",
      isVehicle: true,
      translation: [11.8, 0.0, 4.2],
      yawRad: -156.0 * DegToRad,
      scale: 0.74,
      bodyPaintSlot: materials.registerVehiclePaint("AlpineWhite", SrgbHexToLinearRgb(0xeceff3), 0.18, 0.16),
      caliperSlot: redBrake,
      lampsActive: true,
      driveable: false,
    },
    {
      name: "Liquid Tourer · Reserve Bay",
      isVehicle: true,
      translation: [10.8, 0.0, 9.4],
      yawRad: -138.0 * DegToRad,
      scale: 0.74,
      bodyPaintSlot: materials.registerVehiclePaint("LiquidTitanium", SrgbHexToLinearRgb(0x9ca5b4), 0.92, 0.18),
      caliperSlot: redBrake,
      lampsActive: true,
      driveable: false,
    },
  ];

  vehicles.forEach((v, idx) => {
    luminaires.push(...buildVehicleOpticLuminaires(v, idx, lampSockets));
  });

  const built = builder.finalize();
  return {
    id: 1,
    title: "Lobby 2: Forest Soundstage",
    subtitle: "Backlit 12.4x6.2m Emissive Forest LED Volume, V-Flags, Wind Fan, Dust Motes & 4 Stage Vehicles",
    worldBounds: { min: [-23.0, -0.4, -18.5], max: [23.0, 7.8, 21.5] },
    skyAmbientTop: [0.018, 0.028, 0.022],
    skyAmbientGround: [0.008, 0.014, 0.010],
    dustMotes: true,
    exposureEv: 0.25,
    materials,
    ...built,
    vehicles,
    luminaires,
    cameraPresets: [
      { name: "Hero 3/4 · Forest Stage", position: [5.45, 2.05, 7.15], target: [0.0, 1.10, -0.35], fovDeg: 36 },
      { name: "Wind Fan & Forest LED Emissive Shadows", position: [-6.85, 1.72, 5.25], target: [-0.45, 1.15, -1.65], fovDeg: 40 },
      { name: "Wide Proscenium, V-Flags & 4 Cars", position: [9.45, 3.25, 11.80], target: [0.25, 1.35, -0.85], fovDeg: 45 },
      { name: "Low Stage Floor Emerald LED Bounce", position: [-3.15, 0.78, 4.45], target: [0.10, 1.15, -2.25], fovDeg: 38 },
    ],
  };
}

/*------------------------------------------------------------------------------------------------------------------------------------
  LOBBY 3: RACING PIT GARAGE (Exact 1:1 port of Lobby3RacingGarageLevel.cpp)
------------------------------------------------------------------------------------------------------------------------------------*/
export function buildLobby3RacingGarage(lampSockets) {
  const materials = new StudioMaterialRegister();
  const builder = createTaggedSceneBuilder();
  const heroAim = [0.35, 0.88, 0.35];

  // 1. 3D FIA Racing Track + Stadium + Pit Garage + Hydraulic 4-Post Lift + Concrete Pit Floor
  builder.addMesh(
    "3D Racing Track & Stadium",
    "exterior",
    true,
    buildRaceTrackSurface({ trackLength: 150.0, trackLanes: 3, showGrandstands: true, showSkyDome: true }, {}, [0.0, 0.0, 0.0])
  );
  builder.addMesh(
    "Pit Garage, Cages, Mezzanine & 9 Linear LEDs",
    "architecture",
    true,
    buildGarageShellSurface({ garageWidth: 22.0, garageDepth: 18.0, garageHeight: 7.15, showMezzanine: true, showLinearLeds: true }, {}, [0.0, 0.0, 0.0])
  );
  builder.addMesh(
    "Hydraulic 4-Post Car Lift (Y=2.12m)",
    "thin_prop",
    true,
    buildCarLiftSurface({ liftHeight: 2.12, postHeight: 3.85 }, { yawDeg: 90.0 }, [-5.55, 0.0, -1.55])
  );
  builder.addMesh(
    "Polished Concrete Pit Floor",
    "architecture",
    false,
    buildTiledFloorSurface({ floorWidth: 44.0, floorDepth: 24.8, tilePitch: 2.2, checkerTiles: true }, {}, [0.0, 0.0, 6.2])
  );

  // 2. Mechanics Equipment & Serpentine Hoses
  builder.addMesh("Double-Bank Cherry-Red Tool Chest", "prop", true, buildGaragePropsSurface({ propVariant: "tool-chest" }, { yawDeg: -85.0 }, [7.10, 0.0, -2.40]));
  builder.addMesh("Rolling Cherry-Red Tool Cart", "prop", true, buildGaragePropsSurface({ propVariant: "tool-cart" }, { yawDeg: -32.0 }, [5.35, 0.0, 2.20]));
  builder.addMesh("Mechanic's Workbench & Pegboard", "prop", true, buildGaragePropsSurface({ propVariant: "workbench" }, { yawDeg: -90.0 }, [9.75, 0.0, -0.35]));
  builder.addMesh("Air Compressor & Welding Cart", "prop", true, buildGaragePropsSurface({ propVariant: "air-compressor" }, { yawDeg: 90.0 }, [-9.65, 0.0, 3.85]));
  builder.addMesh("Racing Slick Tire Rack & Jack", "prop", true, buildGaragePropsSurface({ propVariant: "tire-rack" }, { yawDeg: 0.0 }, [4.05, 0.0, -4.55]));
  builder.addMesh("Diagnostic Telemetry Cabinet", "prop", true, buildGaragePropsSurface({ propVariant: "diag-cabinet" }, { yawDeg: 18.0 }, [-1.55, 0.0, -4.65]));
  builder.addMesh("Floor Air Hoses & Cable Ramp", "thin_prop", true, buildGarageCablesSurface({ cableSpan: 11.5 }, {}, [0.0, 0.0, 0.0]));

  // 3. Unified Emissive & Direct Luminaires
  const luminaires = [];

  // Exact 9 Ceiling Linear LED Tubes matching buildGarageShellSurface (`lx in [-5.8, 0, +5.8]`, `lz in [-3.6, 0.4, 4.4]`, diffuser bottom Y = 6.096 -> place emitter at Y = 6.070)
  const ledRadiance = scaleRgb(BlackbodyKelvinToLinearRgb(5850.0), 22.0);
  for (const lz of [-3.6, 0.4, 4.4]) {
    for (const lx of [-5.8, 0.0, 5.8]) {
      const halfLen = (lx === 0.0 ? 2.15 : 1.55) * 0.94;
      luminaires.push(
        makeLinearTubeLight({
          id: `l3_led_${lx}_${lz}`,
          name: `Garage Linear LED Bar (${lx.toFixed(1)}, ${lz.toFixed(1)})`,
          group: "emissive",
          pointA: [lx - halfLen, 6.065, lz],
          pointB: [lx + halfLen, 6.065, lz],
          emitNormal: [0.0, -1.0, 0.0],
          tubeRadius: 0.085,
          range: 18.0,
          radiance: ledRadiance,
        })
      );
    }
  }

  // Afternoon Stadium Sunlight + Open Pit Archway Sky Fill + Mechanic Bay Overhead Lamp + Exterior Track Daylight + Telemetry Screen
  luminaires.push(
    makeAimedPhotometricLight({
      id: "l3_stadium_sun",
      name: "Afternoon Stadium Sunlight (IES)",
      group: "studio",
      position: [-9.4, 8.2, -13.5],
      aimTarget: heroAim,
      intensityRgb: [135.0, 108.0, 72.0],
      range: 36.0,
      lensRadius: 0.30,
      profileId: IesProfileId.FocusedSunStrobe,
    }),
    makeAimedAreaQuadLight({
      id: "l3_pit_portal",
      name: "Open Pit Archway Sky Fill (7.5x3.6m)",
      group: "studio",
      center: [-4.2, 2.55, -6.28],
      aimTarget: heroAim,
      width: 7.5,
      height: 3.6,
      radiance: [3.25, 3.55, 4.10],
    }),
    makeAimedPhotometricLight({
      id: "l3_mechanic_bay",
      name: "Mechanic Bay Warm Worklamp (3400K)",
      group: "studio",
      position: [5.2, 5.4, 1.4],
      aimTarget: heroAim,
      intensityRgb: [68.0, 49.0, 31.0],
      range: 22.0,
      lensRadius: 0.16,
      profileId: IesProfileId.StudioFresnel,
    }),
    makeLinearTubeLight({
      id: "l3_workbench_strip",
      name: "Workbench Task Emissive Strip",
      group: "emissive",
      pointA: [9.35, 1.62, -1.35],
      pointB: [9.35, 1.62, 0.65],
      emitNormal: [-0.72, -0.69, 0.0],
      tubeRadius: 0.032,
      range: 7.5,
      radiance: scaleRgb(BlackbodyKelvinToLinearRgb(5000.0), 18.0),
    }),
    makeAimedAreaQuadLight({
      id: "l3_diag_screen",
      name: "Diagnostic Telemetry Cabinet Screen",
      group: "emissive",
      center: [-1.48, 1.28, -4.42],
      aimTarget: [-0.85, 1.20, -2.50],
      width: 0.48,
      height: 0.30,
      radiance: [1.8, 4.6, 7.8],
    }),
    makeAimedAreaQuadLight({
      id: "l3_outdoor_circuit_sky",
      name: "Outdoor FIA Circuit Daylight Sky",
      group: "studio",
      center: [0.0, 15.0, -22.0],
      aimTarget: [0.0, 0.0, -22.0],
      width: 28.0,
      height: 24.0,
      radiance: [2.8, 3.1, 3.6],
    })
  );

  // 4. 4 Vehicles (Exact from Lobby3RacingGarageLevel.cpp — including Elevated Track Coupe on Hydraulic Lift at Y = 2.12m!)
  const orangePaint  = materials.registerVehiclePaint("SignalOrange", SrgbHexToLinearRgb(0xe86512), 0.62, 0.14);
  const obsidianPaint = materials.registerVehiclePaint("ObsidianGloss", SrgbHexToLinearRgb(0x111319), 0.86, 0.14);
  const whitePaint   = materials.registerVehiclePaint("AlpineWhite", SrgbHexToLinearRgb(0xeceff3), 0.18, 0.15);
  const cobaltPaint  = materials.registerVehiclePaint("MidnightCobalt", SrgbHexToLinearRgb(0x13294b), 0.85, 0.16);
  const orangeBrake  = materials.registerCaliperPaint("OrangeCaliper", SrgbHexToLinearRgb(0xe86512));
  const redBrake     = materials.registerCaliperPaint("CrimsonCaliper", SrgbHexToLinearRgb(0xb81d24));

  const vehicles = [
    {
      name: "Hero GT · Signal Orange (Pit Bay Center)",
      isVehicle: true,
      translation: [0.35, 0.0, 0.25],
      yawRad: -146.0 * DegToRad,
      scale: 0.78,
      bodyPaintSlot: orangePaint,
      caliperSlot: orangeBrake,
      lampsActive: true,
      driveable: true,
    },
    {
      name: "Alpine GT · Right Pit Bay",
      isVehicle: true,
      translation: [5.45, 0.0, 8.65],
      yawRad: -142.0 * DegToRad,
      scale: 0.75,
      bodyPaintSlot: whitePaint,
      caliperSlot: redBrake,
      lampsActive: true,
      driveable: false,
    },
    {
      name: "Midnight Cobalt · Outer Paddock",
      isVehicle: true,
      translation: [-5.35, 0.0, 8.75],
      yawRad: -36.0 * DegToRad,
      scale: 0.75,
      bodyPaintSlot: cobaltPaint,
      caliperSlot: orangeBrake,
      lampsActive: true,
      driveable: false,
    },
    {
      name: "Track Coupe · Elevated on Hydraulic Lift (Y=2.12m)",
      isVehicle: true,
      translation: [-5.55, 2.12, -1.55],
      yawRad: 90.0 * DegToRad,
      scale: 0.74,
      bodyPaintSlot: obsidianPaint,
      caliperSlot: redBrake,
      lampsActive: true,
      driveable: false,
    },
  ];

  vehicles.forEach((v, idx) => {
    luminaires.push(...buildVehicleOpticLuminaires(v, idx, lampSockets));
  });

  const built = builder.finalize();
  return {
    id: 2,
    title: "Lobby 3: Racing Pit Garage",
    subtitle: "9 Emissive Linear LED Bars, Open Pit Archway to 150m FIA Circuit, Hydraulic Lift (Y=2.12m) & 4 Cars",
    worldBounds: { min: [-22.0, -0.4, -18.0], max: [22.0, 7.6, 19.5] },
    skyAmbientTop: [0.18, 0.24, 0.36],
    skyAmbientGround: [0.045, 0.050, 0.055],
    dustMotes: true,
    exposureEv: 0.15,
    materials,
    ...built,
    vehicles,
    luminaires,
    cameraPresets: [
      { name: "Hero 3/4 · Racing Garage", position: [4.95, 1.52, 5.85], target: [0.35, 0.88, 0.35], fovDeg: 36 },
      { name: "Hydraulic Lift Underside GI & Dual Shadows", position: [-1.25, 1.32, 3.85], target: [-5.45, 1.42, -1.55], fovDeg: 42 },
      { name: "Workbench Emissive Strip, Tool Chests & Cages", position: [3.25, 1.58, 3.45], target: [7.65, 1.15, -1.65], fovDeg: 43 },
      { name: "Open Pit Archway & 150m FIA Grandstands", position: [-2.85, 1.65, 1.85], target: [-4.45, 1.45, -18.50], fovDeg: 40 },
    ],
  };
}

export function buildLobbyByIndex(lobbyIndex, lampSockets) {
  switch (lobbyIndex) {
    case 0: return buildLobby1Cyclorama(lampSockets);
    case 1: return buildLobby2ForestStage(lampSockets);
    case 2:
    default: return buildLobby3RacingGarage(lampSockets);
  }
}
