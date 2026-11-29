/*====================================================================================================================================
                                                      STUDIOMATERIALPALETTE.JS
====================================================================================================================================*/
// Physical PBR + Clearcoat + Thin-Glass + Emissive material register matching AutoSpace StudioProceduralSurface.cpp 1:1.

export const StudioMaterialCode = Object.freeze({
  DefaultClay:           0,
  Cyclorama:             1,
  TiledFloor:            2,
  TiledFloorAlt:         3,
  CeilingRib:            4,
  DarkMetal:             5,
  ChromeMetal:           6,
  RubberMat:             7,
  EmissiveDiffuser:      8,
  UmbrellaSilver:        9,
  TetherScreen:          10,
  PelicanCase:           11,
  ForestBackdrop:        12,
  BlackFlag:             13,
  FanHousing:            14,
  FanBlade:              15,
  CherryRedTool:         16,
  SafetyYellow:          17,
  ConcreteGarage:        18,
  TrackAsphalt:          19,
  TrackPaintWhite:       20,
  TrackGrass:            21,
  StadiumSkyBlue:        22,
  StadiumSkyDome:        23,
  TimberBench:           24,
  VehicleRimAlloy:       25,
  VehicleGlossCanopy:    26,
  VehicleGlass:          27,
  VehicleIntakePolymer:  28,
  VehicleTireRubber:     29,
  VehicleTrimMetal:      30,
  VehicleHeadlightOptic: 31,
  VehicleTaillightOptic: 32,
  VehicleBrakeCaliper:   33,
  BaseCount:             34,
});

export const MaterialFlag = Object.freeze({
  None:           0,
  ThinDielectric: 1 << 0,
  EmissiveSurface: 1 << 1,
  SkyDome:        1 << 2,
});

export function SrgbChannelToLinear(c) {
  const v = Math.max(0.0, Math.min(1.0, c));
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}

export function SrgbHexToLinearRgb(hex) {
  const r = ((hex >> 16) & 0xff) / 255.0;
  const g = ((hex >> 8) & 0xff) / 255.0;
  const b = (hex & 0xff) / 255.0;
  return [SrgbChannelToLinear(r), SrgbChannelToLinear(g), SrgbChannelToLinear(b)];
}

export function BlackbodyKelvinToLinearRgb(kelvin) {
  const temp = Math.max(1000.0, Math.min(40000.0, kelvin)) / 100.0;
  let r, g, b;
  if (temp <= 66.0) {
    r = 1.0;
    g = Math.max(0.0, Math.min(1.0, (99.4708025861 * Math.log(temp) - 161.1195681661) / 255.0));
    b = temp <= 19.0
      ? 0.0
      : Math.max(0.0, Math.min(1.0, (138.5177312231 * Math.log(temp - 10.0) - 305.0447927307) / 255.0));
  } else {
    r = Math.max(0.0, Math.min(1.0, (329.698727446 * Math.pow(temp - 60.0, -0.1332047592)) / 255.0));
    g = Math.max(0.0, Math.min(1.0, (288.1221695283 * Math.pow(temp - 60.0, -0.0755148492)) / 255.0));
    b = 1.0;
  }
  return [SrgbChannelToLinear(r), SrgbChannelToLinear(g), SrgbChannelToLinear(b)];
}

export class StudioMaterialRegister {
  constructor() {
    this.materials = [];
    this._registerBasePalette();
  }

  _addMaterial(slotExpected, spec) {
    const entry = {
      name: spec.name || `Material_${this.materials.length}`,
      albedo: spec.albedo || [0.5, 0.5, 0.5],
      roughness: spec.roughness ?? 0.5,
      metalness: spec.metalness ?? 0.0,
      specularWeight: spec.specularWeight ?? 0.5,
      ior: spec.ior ?? 1.5,
      coatWeight: spec.coatWeight ?? 0.0,
      coatRoughness: spec.coatRoughness ?? 0.06,
      transmission: spec.transmission ?? 0.0,
      emission: spec.emission || [0.0, 0.0, 0.0],
      flags: spec.flags ?? 0,
    };
    const slot = this.materials.length;
    if (slotExpected !== null && slot !== slotExpected) {
      throw new Error(`Material slot mismatch for ${entry.name}: expected ${slotExpected}, got ${slot}`);
    }
    this.materials.push(entry);
    return slot;
  }

  _registerBasePalette() {
    const C = StudioMaterialCode;
    this._addMaterial(C.DefaultClay, {
      name: "DefaultClay",
      albedo: [0.46, 0.47, 0.49],
      roughness: 0.55,
    });
    this._addMaterial(C.Cyclorama, {
      name: "StudioCyclorama",
      albedo: SrgbHexToLinearRgb(0xaab0ba),
      roughness: 0.48,
      ior: 1.44,
      specularWeight: 0.36,
    });
    this._addMaterial(C.TiledFloor, {
      name: "StudioTiledFloor",
      albedo: SrgbHexToLinearRgb(0x1b1f26),
      roughness: 0.14,
      ior: 1.54,
      specularWeight: 0.72,
      coatWeight: 0.45,
      coatRoughness: 0.08,
    });
    this._addMaterial(C.TiledFloorAlt, {
      name: "StudioTiledFloorAlt",
      albedo: SrgbHexToLinearRgb(0x171b21),
      roughness: 0.17,
      ior: 1.54,
      specularWeight: 0.72,
      coatWeight: 0.45,
      coatRoughness: 0.08,
    });
    this._addMaterial(C.CeilingRib, {
      name: "StudioCeilingRib",
      albedo: SrgbHexToLinearRgb(0x181b20),
      roughness: 0.62,
      metalness: 0.28,
      ior: 1.45,
    });
    this._addMaterial(C.DarkMetal, {
      name: "StudioDarkMetal",
      albedo: SrgbHexToLinearRgb(0x21252b),
      roughness: 0.34,
      metalness: 0.78,
    });
    this._addMaterial(C.ChromeMetal, {
      name: "StudioChromeMetal",
      albedo: SrgbHexToLinearRgb(0xd8dde5),
      roughness: 0.16,
      metalness: 0.96,
    });
    this._addMaterial(C.RubberMat, {
      name: "StudioRubberMat",
      albedo: SrgbHexToLinearRgb(0x121417),
      roughness: 0.82,
      ior: 1.42,
      specularWeight: 0.25,
    });

    const diffBb = BlackbodyKelvinToLinearRgb(5600.0);
    this._addMaterial(C.EmissiveDiffuser, {
      name: "StudioEmissiveDiffuser",
      albedo: [0.95, 0.96, 0.99],
      roughness: 0.55,
      emission: [diffBb[0] * 3.4, diffBb[1] * 3.4, diffBb[2] * 3.4],
      flags: MaterialFlag.EmissiveSurface,
    });
    this._addMaterial(C.UmbrellaSilver, {
      name: "StudioUmbrellaSilver",
      albedo: SrgbHexToLinearRgb(0xcdd4de),
      roughness: 0.18,
      metalness: 0.92,
    });

    const screenCol = SrgbHexToLinearRgb(0x224c78);
    this._addMaterial(C.TetherScreen, {
      name: "StudioTetherScreen",
      albedo: screenCol,
      roughness: 0.12,
      emission: [screenCol[0] * 3.2 + 0.12, screenCol[1] * 3.4 + 0.22, screenCol[2] * 3.8 + 0.42],
      flags: MaterialFlag.EmissiveSurface,
    });
    this._addMaterial(C.PelicanCase, {
      name: "StudioPelicanCase",
      albedo: SrgbHexToLinearRgb(0x272b33),
      roughness: 0.56,
      ior: 1.48,
    });

    const forestCol = SrgbHexToLinearRgb(0x2d4c36);
    this._addMaterial(C.ForestBackdrop, {
      name: "StudioForestBackdrop",
      albedo: forestCol,
      roughness: 0.35,
      emission: [forestCol[0] * 4.2, forestCol[1] * 4.6, forestCol[2] * 3.8],
      flags: MaterialFlag.EmissiveSurface,
    });
    this._addMaterial(C.BlackFlag, {
      name: "StudioBlackFlag",
      albedo: SrgbHexToLinearRgb(0x0c0d10),
      roughness: 0.92,
      specularWeight: 0.08,
    });
    this._addMaterial(C.FanHousing, {
      name: "StudioFanHousing",
      albedo: SrgbHexToLinearRgb(0x3a404a),
      roughness: 0.42,
      metalness: 0.72,
    });
    this._addMaterial(C.FanBlade, {
      name: "StudioFanBlade",
      albedo: SrgbHexToLinearRgb(0xaab3bf),
      roughness: 0.24,
      metalness: 0.90,
    });
    this._addMaterial(C.CherryRedTool, {
      name: "StudioCherryRedTool",
      albedo: SrgbHexToLinearRgb(0xc81e24),
      roughness: 0.22,
      coatWeight: 0.68,
      coatRoughness: 0.08,
    });
    this._addMaterial(C.SafetyYellow, {
      name: "StudioSafetyYellow",
      albedo: SrgbHexToLinearRgb(0xe6a814),
      roughness: 0.32,
      coatWeight: 0.45,
    });
    this._addMaterial(C.ConcreteGarage, {
      name: "StudioConcreteGarage",
      albedo: SrgbHexToLinearRgb(0x3c4149),
      roughness: 0.19,
      specularWeight: 0.68,
      coatWeight: 0.38,
      coatRoughness: 0.10,
    });
    this._addMaterial(C.TrackAsphalt, {
      name: "StudioTrackAsphalt",
      albedo: SrgbHexToLinearRgb(0x23262b),
      roughness: 0.72,
      specularWeight: 0.32,
    });
    this._addMaterial(C.TrackPaintWhite, {
      name: "StudioTrackPaintWhite",
      albedo: SrgbHexToLinearRgb(0xe8ecf0),
      roughness: 0.52,
    });
    this._addMaterial(C.TrackGrass, {
      name: "StudioTrackGrass",
      albedo: SrgbHexToLinearRgb(0x3a642e),
      roughness: 0.84,
      specularWeight: 0.18,
    });
    this._addMaterial(C.StadiumSkyBlue, {
      name: "StudioStadiumSkyBlue",
      albedo: SrgbHexToLinearRgb(0x25578f),
      roughness: 0.34,
      metalness: 0.42,
    });

    const skyDomeCol = SrgbHexToLinearRgb(0x4b74a8);
    this._addMaterial(C.StadiumSkyDome, {
      name: "StudioStadiumSkyDome",
      albedo: skyDomeCol,
      roughness: 0.95,
      emission: [skyDomeCol[0] * 0.42, skyDomeCol[1] * 0.46, skyDomeCol[2] * 0.54],
      flags: MaterialFlag.SkyDome,
    });
    this._addMaterial(C.TimberBench, {
      name: "StudioTimberBench",
      albedo: SrgbHexToLinearRgb(0x6e4a2b),
      roughness: 0.56,
      specularWeight: 0.36,
    });

    // Shared automotive materials
    this._addMaterial(C.VehicleRimAlloy, {
      name: "VehicleRimAlloy",
      albedo: SrgbHexToLinearRgb(0xbec6d1),
      roughness: 0.18,
      metalness: 0.95,
    });
    this._addMaterial(C.VehicleGlossCanopy, {
      name: "VehicleGlossCanopy",
      albedo: SrgbHexToLinearRgb(0x0b0d10),
      roughness: 0.08,
      coatWeight: 0.92,
      coatRoughness: 0.04,
    });
    this._addMaterial(C.VehicleGlass, {
      name: "VehicleGlass",
      albedo: SrgbHexToLinearRgb(0x364a5e),
      roughness: 0.04,
      ior: 1.52,
      specularWeight: 0.95,
      coatWeight: 1.0,
      coatRoughness: 0.02,
      transmission: 0.48,
      flags: MaterialFlag.ThinDielectric,
    });
    this._addMaterial(C.VehicleIntakePolymer, {
      name: "VehicleIntakePolymer",
      albedo: SrgbHexToLinearRgb(0x16181c),
      roughness: 0.58,
    });
    this._addMaterial(C.VehicleTireRubber, {
      name: "VehicleTireRubber",
      albedo: SrgbHexToLinearRgb(0x101114),
      roughness: 0.84,
      specularWeight: 0.22,
    });
    this._addMaterial(C.VehicleTrimMetal, {
      name: "VehicleTrimMetal",
      albedo: SrgbHexToLinearRgb(0x7c838d),
      roughness: 0.22,
      metalness: 0.90,
    });
    this._addMaterial(C.VehicleHeadlightOptic, {
      name: "VehicleHeadlightOptic",
      albedo: [0.85, 0.90, 0.98],
      roughness: 0.05,
      ior: 1.54,
      specularWeight: 0.96,
      coatWeight: 1.0,
      coatRoughness: 0.02,
      emission: [2.8, 3.0, 3.5],
      flags: MaterialFlag.EmissiveSurface,
    });
    this._addMaterial(C.VehicleTaillightOptic, {
      name: "VehicleTaillightOptic",
      albedo: SrgbHexToLinearRgb(0xa81012),
      roughness: 0.08,
      coatWeight: 0.9,
      coatRoughness: 0.03,
      emission: [4.8, 0.22, 0.14],
      flags: MaterialFlag.EmissiveSurface,
    });
    this._addMaterial(C.VehicleBrakeCaliper, {
      name: "VehicleBrakeCaliper",
      albedo: SrgbHexToLinearRgb(0xc42026),
      roughness: 0.20,
      metalness: 0.35,
      coatWeight: 0.85,
    });
  }

  registerVehiclePaint(name, linearRgb, metalness, roughness, clearcoatWeight = 0.98) {
    return this._addMaterial(null, {
      name,
      albedo: linearRgb,
      metalness,
      roughness,
      ior: 1.50,
      specularWeight: 0.65,
      coatWeight: clearcoatWeight,
      coatRoughness: 0.045,
    });
  }

  registerCaliperPaint(name, linearRgb) {
    return this._addMaterial(null, {
      name,
      albedo: linearRgb,
      metalness: 0.38,
      roughness: 0.20,
      ior: 1.50,
      specularWeight: 0.65,
      coatWeight: 0.85,
      coatRoughness: 0.06,
    });
  }

  /**
   * Packs materials into 4 x vec4f (16 floats = 64 bytes) per material slot.
   */
  packFloat32(maxSlots = 64) {
    const count = Math.min(maxSlots, this.materials.length);
    const out = new Float32Array(maxSlots * 16);
    for (let i = 0; i < count; i++) {
      const m = this.materials[i];
      const base = i * 16;
      out[base + 0] = m.albedo[0];
      out[base + 1] = m.albedo[1];
      out[base + 2] = m.albedo[2];
      out[base + 3] = m.roughness;

      out[base + 4] = m.emission[0];
      out[base + 5] = m.emission[1];
      out[base + 6] = m.emission[2];
      out[base + 7] = m.metalness;

      out[base + 8] = m.coatWeight;
      out[base + 9] = m.coatRoughness;
      out[base + 10] = m.specularWeight;
      out[base + 11] = m.ior;

      out[base + 12] = m.transmission;
      out[base + 13] = m.flags;
      out[base + 14] = 0.0;
      out[base + 15] = 0.0;
    }
    return out;
  }
}
