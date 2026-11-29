/*====================================================================================================================================
                                                        PHOTOMETRICCATALOG.JS
====================================================================================================================================*/
// LM-63-2002 Type-C .ies parser + 128 x 32 resampled candela LUTs for Studio Fresnel, ECE Low-Beam, Strobe, Downlight & TailLamp.

export const IesThetaSamples = 128;
export const IesPhiSamples   = 32;
export const IesProfileTexels = IesThetaSamples * IesPhiSamples;
export const IesProfileCount = 5;

export const IesProfileId = Object.freeze({
  StudioFresnel:     0,
  LowBeamHeadlamp:   1,
  FocusedSunStrobe:  2,
  BatwingDownlight:  3,
  AutomotiveTail:    4,
});

function sample1DLinear(xs, ys, x) {
  const n = xs.length;
  if (n === 0) return 0.0;
  if (x <= xs[0]) return ys[0];
  if (x >= xs[n - 1]) return ys[n - 1];
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (xs[mid] <= x) lo = mid;
    else hi = mid;
  }
  const t = (x - xs[lo]) / Math.max(1e-6, xs[hi] - xs[lo]);
  return ys[lo] * (1.0 - t) + ys[hi] * t;
}

export function parseIesTo128x32(iesText) {
  const lines = iesText.split(/\r?\n/);
  let idx = 0;
  while (idx < lines.length && !lines[idx].trim().startsWith("TILT=")) idx++;
  if (idx < lines.length && lines[idx].trim().startsWith("TILT=INCLUDE")) {
    idx += 5;
  } else {
    idx++;
  }
  const tokens = lines.slice(idx).join(" ").trim().split(/\s+/).map(Number).filter((v) => Number.isFinite(v));
  if (tokens.length < 13) return null;

  const numVert = Math.max(1, tokens[3] | 0);
  const numHoriz = Math.max(1, tokens[4] | 0);
  let cursor = 13;
  const vertAngles = tokens.slice(cursor, cursor + numVert); cursor += numVert;
  const horizAngles = tokens.slice(cursor, cursor + numHoriz); cursor += numHoriz;
  const candelaCols = [];
  let peak = 1e-6;
  for (let h = 0; h < numHoriz; h++) {
    const col = tokens.slice(cursor, cursor + numVert);
    cursor += numVert;
    for (let v = 0; v < col.length; v++) {
      if (col[v] > peak) peak = col[v];
    }
    candelaCols.push(col);
  }

  const out = new Float32Array(IesProfileTexels);
  const maxH = horizAngles[horizAngles.length - 1] || 0.0;

  for (let t = 0; t < IesThetaSamples; t++) {
    const thetaDeg = (t / (IesThetaSamples - 1)) * 180.0;
    for (let p = 0; p < IesPhiSamples; p++) {
      let phiDeg = (p / IesPhiSamples) * 360.0;
      if (maxH <= 0.01) {
        phiDeg = 0.0;
      } else if (maxH <= 90.01) {
        if (phiDeg > 180.0) phiDeg = 360.0 - phiDeg;
        if (phiDeg > 90.0) phiDeg = 180.0 - phiDeg;
      } else if (maxH <= 180.01) {
        if (phiDeg > 180.0) phiDeg = 360.0 - phiDeg;
      }

      let hLo = 0, hHi = numHoriz - 1;
      if (numHoriz === 1 || phiDeg <= horizAngles[0]) {
        hLo = hHi = 0;
      } else if (phiDeg >= horizAngles[numHoriz - 1]) {
        hLo = hHi = numHoriz - 1;
      } else {
        while (hHi - hLo > 1) {
          const mid = (hLo + hHi) >> 1;
          if (horizAngles[mid] <= phiDeg) hLo = mid;
          else hHi = mid;
        }
      }
      const c0 = sample1DLinear(vertAngles, candelaCols[hLo], thetaDeg);
      const c1 = hLo === hHi ? c0 : sample1DLinear(vertAngles, candelaCols[hHi], thetaDeg);
      const ht = hLo === hHi ? 0.0 : (phiDeg - horizAngles[hLo]) / Math.max(1e-6, horizAngles[hHi] - horizAngles[hLo]);
      out[t * IesPhiSamples + p] = (c0 * (1.0 - ht) + c1 * ht) / peak;
    }
  }
  return out;
}

function buildParametricFresnel128x32(halfBeamDeg, barnDoorSquareness = 0.25) {
  const out = new Float32Array(IesProfileTexels);
  const halfRad = (halfBeamDeg * Math.PI) / 180.0;
  const cutoffRad = Math.min(Math.PI * 0.49, halfRad * 1.65);
  for (let t = 0; t < IesThetaSamples; t++) {
    const theta = (t / (IesThetaSamples - 1)) * Math.PI;
    for (let p = 0; p < IesPhiSamples; p++) {
      const phi = (p / IesPhiSamples) * Math.PI * 2.0;
      if (theta >= cutoffRad) {
        out[t * IesPhiSamples + p] = 0.0;
        continue;
      }
      // Subtle 4-leaf barn-door squareness modulation
      const leafMod = 1.0 - barnDoorSquareness * 0.18 * Math.pow(Math.sin(2.0 * phi), 2.0);
      const effCutoff = cutoffRad * leafMod;
      const u = Math.min(1.0, theta / Math.max(1e-4, effCutoff));
      const core = Math.exp(-Math.pow(theta / Math.max(1e-4, halfRad * 0.78), 2.2));
      const window = Math.pow(1.0 - u * u, 2.0);
      out[t * IesPhiSamples + p] = core * window;
    }
  }
  return out;
}

export async function buildPhotometricCatalog(assetRootUrl = null, rawIesTexts = null) {
  let lowBeamText = rawIesTexts?.lowBeam ?? null;
  let downlightText = rawIesTexts?.downlight ?? null;
  let tailText = rawIesTexts?.tail ?? null;

  if (!lowBeamText && assetRootUrl) {
    try {
      const [lb, dl, tl] = await Promise.all([
        fetch(new URL("Photometry/LowBeamHeadlamp.ies", assetRootUrl)).then((r) => (r.ok ? r.text() : null)),
        fetch(new URL("Photometry/CarParkDownlight.ies", assetRootUrl)).then((r) => (r.ok ? r.text() : null)),
        fetch(new URL("Photometry/TailLamp.ies", assetRootUrl)).then((r) => (r.ok ? r.text() : null)),
      ]);
      lowBeamText = lb;
      downlightText = dl;
      tailText = tl;
    } catch {
      // Parametric fallbacks used cleanly if offline
    }
  }

  const profiles = [
    buildParametricFresnel128x32(25.0, 0.35),
    (lowBeamText && parseIesTo128x32(lowBeamText)) || buildParametricFresnel128x32(28.0, 0.45),
    buildParametricFresnel128x32(22.0, 0.12),
    (downlightText && parseIesTo128x32(downlightText)) || buildParametricFresnel128x32(52.0, 0.0),
    (tailText && parseIesTo128x32(tailText)) || buildParametricFresnel128x32(62.0, 0.15),
  ];

  // Pack all 5 profiles into a single Float32Array (packed 4 floats per vec4f = 1024 vec4fs per profile)
  const packedFloats = new Float32Array(IesProfileCount * IesProfileTexels);
  for (let i = 0; i < IesProfileCount; i++) {
    packedFloats.set(profiles[i], i * IesProfileTexels);
  }
  return {
    profiles,
    packedFloats,
    profileCount: IesProfileCount,
  };
}
