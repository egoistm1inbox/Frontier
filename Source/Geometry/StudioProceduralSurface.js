/*====================================================================================================================================
                                                      STUDIOPROCEDURALSURFACE.JS
====================================================================================================================================*/
// Exact 1:1 procedural geometry port of AutoSpace/Source/Geometry/StudioProceduralSurface.cpp in Right-Handed Studio Y-Up.

import { StudioMaterialCode } from "../Levels/StudioMaterialPalette.js";

const DEG2RAD = Math.PI / 180.0;
const RAD2DEG = 180.0 / Math.PI;
const TAU = Math.PI * 2.0;

export function computeHtmlAimAngles(fromPt, targetPt) {
  const dx = targetPt[0] - fromPt[0];
  const dy = targetPt[1] - fromPt[1];
  const dz = targetPt[2] - fromPt[2];
  const horiz = Math.max(1e-5, Math.hypot(dx, dz));
  const yawDeg = Math.atan2(dx, dz) * RAD2DEG;
  const pitchDeg = Math.atan2(-dy, horiz) * RAD2DEG;
  return { yawDeg, pitchDeg };
}

export function computeTripodMountHeight(params) {
  return (
    (params.standHeight ?? 1.55) +
    (params.columnLift ?? 0.28) +
    (params.casters ? 0.08 : 0.0) +
    (params.floorMat ? 0.032 : 0.0)
  );
}

function rotateYUp(pt, pitchRad, yawRad, rollRad) {
  let x = pt[0], y = pt[1], z = pt[2];
  if (Math.abs(rollRad) > 1e-6) {
    const cr = Math.cos(rollRad), sr = Math.sin(rollRad);
    const nx = x * cr - y * sr;
    const ny = x * sr + y * cr;
    x = nx; y = ny;
  }
  if (Math.abs(pitchRad) > 1e-6) {
    const cp = Math.cos(pitchRad), sp = Math.sin(pitchRad);
    const ny = y * cp - z * sp;
    const nz = y * sp + z * cp;
    y = ny; z = nz;
  }
  if (Math.abs(yawRad) > 1e-6) {
    const cy = Math.cos(yawRad), sy = Math.sin(yawRad);
    const nx = x * cy + z * sy;
    const nz = -x * sy + z * cy;
    x = nx; z = nz;
  }
  return [x, y, z];
}

function normalize3(v, fallback = [0, 1, 0]) {
  const len = Math.hypot(v[0], v[1], v[2]);
  return len > 1e-8 ? [v[0] / len, v[1] / len, v[2] / len] : fallback;
}

function cross3(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function sub3(a, b) {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function dot3(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

export function computeFlatNormal(a, b, c) {
  return normalize3(cross3(sub3(b, a), sub3(c, a)), [0, 1, 0]);
}

class StudioMeshBuilder {
  constructor(name, transform = {}, translation = [0, 0, 0]) {
    this.name = name;
    this.scale = transform.scale ?? 1.0;
    this.yawRad = (transform.yawDeg ?? 0.0) * DEG2RAD;
    this.pitchRad = (transform.pitchDeg ?? 0.0) * DEG2RAD;
    this.rollRad = (transform.rollDeg ?? 0.0) * DEG2RAD;
    this.translation = translation;
    this.positions = [];
    this.normals = [];
    this.materialSlots = [];
  }

  _xformPos(p) {
    const scaled = [p[0] * this.scale, p[1] * this.scale, p[2] * this.scale];
    const r = rotateYUp(scaled, this.pitchRad, this.yawRad, this.rollRad);
    return [r[0] + this.translation[0], r[1] + this.translation[1], r[2] + this.translation[2]];
  }

  _xformNorm(n) {
    return normalize3(rotateYUp(n, this.pitchRad, this.yawRad, this.rollRad), [0, 1, 0]);
  }

  pushTri(a, b, c, na, nb, nc, matSlot) {
    let wa = this._xformPos(a);
    let wb = this._xformPos(b);
    let wc = this._xformPos(c);
    const areaVec = cross3(sub3(wb, wa), sub3(wc, wa));
    const areaSq = dot3(areaVec, areaVec);
    if (areaSq <= 1e-14) return;

    let wna = this._xformNorm(na);
    let wnb = this._xformNorm(nb);
    let wnc = this._xformNorm(nc);

    const avgN = [wna[0] + wnb[0] + wnc[0], wna[1] + wnb[1] + wnc[1], wna[2] + wnb[2] + wnc[2]];
    if (dot3(areaVec, avgN) < 0.0) {
      const tmpP = wb; wb = wc; wc = tmpP;
      const tmpN = wnb; wnb = wnc; wnc = tmpN;
    }

    this.positions.push(wa[0], wa[1], wa[2], wb[0], wb[1], wb[2], wc[0], wc[1], wc[2]);
    this.normals.push(wna[0], wna[1], wna[2], wnb[0], wnb[1], wnb[2], wnc[0], wnc[1], wnc[2]);
    this.materialSlots.push(matSlot);
  }

  addQuadFlat(a, b, c, d, matSlot) {
    const n = computeFlatNormal(a, b, c);
    this.pushTri(a, b, c, n, n, n, matSlot);
    this.pushTri(a, c, d, n, n, n, matSlot);
  }

  addBox(center, halfExtents, matSlot, rx = 0.0, ry = 0.0, rz = 0.0) {
    const hx = halfExtents[0], hy = halfExtents[1], hz = halfExtents[2];
    const hasRot = Math.abs(rx) > 1e-6 || Math.abs(ry) > 1e-6 || Math.abs(rz) > 1e-6;
    const xform = (lx, ly, lz) => {
      const v = hasRot ? rotateYUp([lx, ly, lz], rx, ry, rz) : [lx, ly, lz];
      return [v[0] + center[0], v[1] + center[1], v[2] + center[2]];
    };
    const faces = [
      // +Z
      [[-hx, -hy,  hz], [ hx, -hy,  hz], [ hx,  hy,  hz], [-hx,  hy,  hz]],
      // -Z
      [[ hx, -hy, -hz], [-hx, -hy, -hz], [-hx,  hy, -hz], [ hx,  hy, -hz]],
      // +X
      [[ hx, -hy,  hz], [ hx, -hy, -hz], [ hx,  hy, -hz], [ hx,  hy,  hz]],
      // -X
      [[-hx, -hy, -hz], [-hx, -hy,  hz], [-hx,  hy,  hz], [-hx,  hy, -hz]],
      // +Y
      [[-hx,  hy,  hz], [ hx,  hy,  hz], [ hx,  hy, -hz], [-hx,  hy, -hz]],
      // -Y
      [[-hx, -hy, -hz], [ hx, -hy, -hz], [ hx, -hy,  hz], [-hx, -hy,  hz]],
    ];
    for (const f of faces) {
      this.addQuadFlat(
        xform(f[0][0], f[0][1], f[0][2]),
        xform(f[1][0], f[1][1], f[1][2]),
        xform(f[2][0], f[2][1], f[2][2]),
        xform(f[3][0], f[3][1], f[3][2]),
        matSlot
      );
    }
  }

  addTube(p0, p1, r0, r1, segs, matSlot, capEnds = true) {
    const axis = sub3(p1, p0);
    const len = Math.hypot(axis[0], axis[1], axis[2]);
    if (len <= 1e-5) return;
    const axisU = [axis[0] / len, axis[1] / len, axis[2] / len];
    const ref = Math.abs(axisU[1]) < 0.92 ? [0, 1, 0] : [1, 0, 0];
    const tAxis = normalize3(cross3(ref, axisU), [1, 0, 0]);
    const bAxis = normalize3(cross3(axisU, tAxis), [0, 0, 1]);
    const nSeg = Math.max(6, segs | 0);

    const ring0 = [];
    const ring1 = [];
    const radN = [];
    for (let i = 0; i < nSeg; i++) {
      const a = (i / nSeg) * TAU;
      const ca = Math.cos(a), sa = Math.sin(a);
      const dir = [tAxis[0] * ca + bAxis[0] * sa, tAxis[1] * ca + bAxis[1] * sa, tAxis[2] * ca + bAxis[2] * sa];
      radN.push(dir);
      ring0.push([p0[0] + dir[0] * r0, p0[1] + dir[1] * r0, p0[2] + dir[2] * r0]);
      ring1.push([p1[0] + dir[0] * r1, p1[1] + dir[1] * r1, p1[2] + dir[2] * r1]);
    }
    for (let i = 0; i < nSeg; i++) {
      const j = (i + 1) % nSeg;
      this.pushTri(ring0[i], ring0[j], ring1[j], radN[i], radN[j], radN[j], matSlot);
      this.pushTri(ring0[i], ring1[j], ring1[i], radN[i], radN[j], radN[i], matSlot);
    }
    if (capEnds) {
      if (r0 > 1e-5) {
        const n0 = [-axisU[0], -axisU[1], -axisU[2]];
        for (let i = 1; i + 1 < nSeg; i++) {
          this.pushTri(ring0[0], ring0[i + 1], ring0[i], n0, n0, n0, matSlot);
        }
      }
      if (r1 > 1e-5) {
        const n1 = axisU;
        for (let i = 1; i + 1 < nSeg; i++) {
          this.pushTri(ring1[0], ring1[i], ring1[i + 1], n1, n1, n1, matSlot);
        }
      }
    }
  }

  addSphere(center, radius, segs, rings, matSlot) {
    const nSeg = Math.max(8, segs | 0);
    const nRing = Math.max(4, rings | 0);
    for (let r = 0; r < nRing; r++) {
      const v0 = (r / nRing) * Math.PI;
      const v1 = ((r + 1) / nRing) * Math.PI;
      const y0 = Math.cos(v0), sr0 = Math.sin(v0);
      const y1 = Math.cos(v1), sr1 = Math.sin(v1);
      for (let s = 0; s < nSeg; s++) {
        const u0 = (s / nSeg) * TAU;
        const u1 = ((s + 1) / nSeg) * TAU;
        const n00 = [Math.cos(u0) * sr0, y0, Math.sin(u0) * sr0];
        const n10 = [Math.cos(u1) * sr0, y0, Math.sin(u1) * sr0];
        const n11 = [Math.cos(u1) * sr1, y1, Math.sin(u1) * sr1];
        const n01 = [Math.cos(u0) * sr1, y1, Math.sin(u0) * sr1];
        const p00 = [center[0] + n00[0] * radius, center[1] + n00[1] * radius, center[2] + n00[2] * radius];
        const p10 = [center[0] + n10[0] * radius, center[1] + n10[1] * radius, center[2] + n10[2] * radius];
        const p11 = [center[0] + n11[0] * radius, center[1] + n11[1] * radius, center[2] + n11[2] * radius];
        const p01 = [center[0] + n01[0] * radius, center[1] + n01[1] * radius, center[2] + n01[2] * radius];
        if (r > 0) this.pushTri(p00, p11, p10, n00, n11, n10, matSlot);
        if (r < nRing - 1) this.pushTri(p00, p01, p11, n00, n01, n11, matSlot);
      }
    }
  }

  finish() {
    return {
      name: this.name,
      triangleCount: this.materialSlots.length,
      positions: new Float32Array(this.positions),
      normals: new Float32Array(this.normals),
      materialSlots: new Uint16Array(this.materialSlots),
    };
  }
}

export function buildCycloramaSurface(params = {}, transform = {}, translation = [0, 0, 0]) {
  const C = StudioMaterialCode;
  const B = new StudioMeshBuilder("StudioCyclorama", transform, translation);
  const W = params.coveWidth ?? 18.0;
  const D = params.floorDepth ?? 13.5;
  const H = params.wallHeight ?? 7.0;
  const R = Math.min(params.coveRadius ?? 2.2, Math.min(D * 0.48, H * 0.48));
  const halfW = W * 0.5;
  const frontZ = D * 0.42;
  const backFlatZ = -D * 0.58 + R;
  const plinthY = 0.026;

  const profile = [{ z: frontZ, y: plinthY, nz: 0.0, ny: 1.0 }];
  const floorSteps = 6;
  for (let i = 1; i <= floorSteps; i++) {
    const t = i / floorSteps;
    profile.push({ z: frontZ + (backFlatZ - frontZ) * t, y: plinthY, nz: 0.0, ny: 1.0 });
  }
  const coveSegs = 26;
  for (let i = 1; i <= coveSegs; i++) {
    const angle = (i / coveSegs) * (Math.PI * 0.5);
    profile.push({
      z: backFlatZ - Math.sin(angle) * R,
      y: plinthY + R - Math.cos(angle) * R,
      nz: Math.sin(angle),
      ny: Math.cos(angle),
    });
  }
  const backZ = backFlatZ - R;
  profile.push({ z: backZ, y: H, nz: 1.0, ny: 0.0 });

  const xSegs = 12;
  for (let x = 0; x < xSegs; x++) {
    const x0 = -halfW + (x / xSegs) * W;
    const x1 = -halfW + ((x + 1) / xSegs) * W;
    for (let p = 0; p + 1 < profile.length; p++) {
      const p0 = profile[p], p1 = profile[p + 1];
      const na = [0, p0.ny, p0.nz], nb = [0, p1.ny, p1.nz];
      B.pushTri([x0, p0.y, p0.z], [x1, p0.y, p0.z], [x1, p1.y, p1.z], na, na, nb, C.Cyclorama);
      B.pushTri([x0, p0.y, p0.z], [x1, p1.y, p1.z], [x0, p1.y, p1.z], na, nb, nb, C.Cyclorama);
    }
  }

  B.addQuadFlat([-halfW, 0, frontZ], [ halfW, 0, frontZ], [ halfW, plinthY, frontZ], [-halfW, plinthY, frontZ], C.DarkMetal);
  B.addQuadFlat([-halfW, 0, backZ],  [-halfW, 0, frontZ], [-halfW, plinthY, frontZ], [-halfW, plinthY, backZ],  C.DarkMetal);
  B.addQuadFlat([ halfW, 0, frontZ], [ halfW, 0, backZ],  [ halfW, plinthY, backZ],  [ halfW, plinthY, frontZ], C.DarkMetal);

  if (params.sideWings ?? true) {
    const wingDepth = D * 0.72;
    const wingHeight = H * 0.94;
    const zBack = backZ;
    const zFront = backZ + wingDepth;
    for (const side of [-1.0, 1.0]) {
      const xWall = side * halfW;
      const wn = [-side, 0, 0];
      const wzSeg = 4, wySeg = 4;
      for (let iz = 0; iz < wzSeg; iz++) {
        const za = zBack + (iz / wzSeg) * (zFront - zBack);
        const zb = zBack + ((iz + 1) / wzSeg) * (zFront - zBack);
        for (let iy = 0; iy < wySeg; iy++) {
          const ya = plinthY + (iy / wySeg) * (wingHeight - plinthY);
          const yb = plinthY + ((iy + 1) / wySeg) * (wingHeight - plinthY);
          B.pushTri([xWall, ya, za], [xWall, ya, zb], [xWall, yb, zb], wn, wn, wn, C.Cyclorama);
          B.pushTri([xWall, ya, za], [xWall, yb, zb], [xWall, yb, za], wn, wn, wn, C.Cyclorama);
        }
      }
      const fillet = 0.85;
      const steps = 10;
      const fzBack = zBack + R * 0.7;
      for (let s = 0; s < steps; s++) {
        const a0 = (s / steps) * (Math.PI * 0.5);
        const a1 = ((s + 1) / steps) * (Math.PI * 0.5);
        const fx0 = xWall - side * (fillet - Math.sin(a0) * fillet);
        const fy0 = plinthY + fillet - Math.cos(a0) * fillet;
        const fx1 = xWall - side * (fillet - Math.sin(a1) * fillet);
        const fy1 = plinthY + fillet - Math.cos(a1) * fillet;
        const n0 = [-side * Math.sin(a0), Math.cos(a0), 0];
        const n1 = [-side * Math.sin(a1), Math.cos(a1), 0];
        B.pushTri([fx0, fy0, fzBack], [fx0, fy0, zFront], [fx1, fy1, zFront], n0, n0, n1, C.Cyclorama);
        B.pushTri([fx0, fy0, fzBack], [fx1, fy1, zFront], [fx1, fy1, fzBack], n0, n1, n1, C.Cyclorama);
      }
    }
  }
  return B.finish();
}

export function buildTiledFloorSurface(params = {}, transform = {}, translation = [0, 0, 0]) {
  const C = StudioMaterialCode;
  const B = new StudioMeshBuilder("StudioTiledFloor", transform, translation);
  const w = params.floorWidth ?? 48.0;
  const d = params.floorDepth ?? 40.0;
  const pitch = Math.max(0.8, params.tilePitch ?? 1.5);
  const checker = params.checkerTiles ?? true;
  const baseMat = params.baseMaterial ?? C.TiledFloor;
  const altMat  = params.altMaterial ?? C.TiledFloorAlt;

  const countX = Math.max(4, Math.round(w / pitch));
  const countZ = Math.max(4, Math.round(d / pitch));
  const dx = w / countX;
  const dz = d / countZ;
  const startX = -w * 0.5;
  const startZ = -d * 0.5;
  const upN = [0, 1, 0];

  for (let ix = 0; ix < countX; ix++) {
    const x0 = startX + ix * dx;
    const x1 = x0 + dx;
    for (let iz = 0; iz < countZ; iz++) {
      const z0 = startZ + iz * dz;
      const z1 = z0 + dz;
      const mat = checker && (((ix + iz) & 1) !== 0) ? altMat : baseMat;
      B.pushTri([x0, 0, z1], [x1, 0, z1], [x1, 0, z0], upN, upN, upN, mat);
      B.pushTri([x0, 0, z1], [x1, 0, z0], [x0, 0, z0], upN, upN, upN, mat);
    }
  }
  return B.finish();
}

export function buildCeilingTrussSurface(params = {}, transform = {}, translation = [0, 0, 0]) {
  const C = StudioMaterialCode;
  const B = new StudioMeshBuilder("StudioCeilingTruss", transform, translation);
  const W = params.spanWidth ?? 34.0;
  const D = params.spanDepth ?? 28.0;
  const H = params.ceilingHeight ?? 7.25;
  const ribs = Math.max(4, Math.min(24, params.ribCount ?? 16));

  B.addBox([0, H + 0.14, 0], [W * 0.5, 0.08, D * 0.5], C.CeilingRib);
  for (let i = 0; i < ribs; i++) {
    const z = -D * 0.45 + (i / (ribs - 1)) * (D * 0.9);
    B.addBox([0, H, z], [W * 0.48, 0.09, 0.07], C.CeilingRib);
  }
  if (params.trussGrid ?? true) {
    for (const tx of [-5.6, -2.8, 0.0, 2.8, 5.6]) {
      B.addBox([tx, H - 0.18, 0], [0.06, 0.06, D * 0.45], C.DarkMetal);
      B.addBox([tx, H - 0.44, 0], [0.05, 0.05, D * 0.45], C.DarkMetal);
      const bays = 12;
      for (let j = 0; j < bays; j++) {
        const z0 = -D * 0.42 + (j / bays) * D * 0.84;
        const z1 = -D * 0.42 + ((j + 1) / bays) * D * 0.84;
        B.addTube([tx, H - 0.18, z0], [tx, H - 0.44, z1], 0.02, 0.02, 6, C.DarkMetal, false);
        B.addTube([tx, H - 0.44, z0], [tx, H - 0.18, z1], 0.02, 0.02, 6, C.DarkMetal, false);
      }
    }
    for (const tz of [-4.6, -1.5, 1.5, 4.6]) {
      B.addBox([0, H - 0.30, tz], [W * 0.44, 0.055, 0.055], C.DarkMetal);
    }
  }
  return B.finish();
}

export function buildTripodSurface(params = {}, transform = {}, translation = [0, 0, 0]) {
  const C = StudioMaterialCode;
  const B = new StudioMeshBuilder("StudioTripod", transform, translation);
  const standH = params.standHeight ?? 1.55;
  const lift = params.columnLift ?? 0.28;
  const spreadRad = (params.legSpreadDeg ?? 26.0) * DEG2RAD;
  const tubeR = params.tubeRadius ?? 0.018;
  const legSegs = Math.max(2, Math.min(4, params.legSegments ?? 3));
  const headTilt = (params.headTiltDeg ?? 0.0) * DEG2RAD;
  const casters = params.casters ?? false;
  const floorMat = params.floorMat ?? false;
  const spreader = params.spreader ?? true;
  const powerCable = params.powerCable ?? true;

  const baseY = (floorMat ? 0.032 : 0.0) + (casters ? 0.08 : 0.0);
  const apexY = baseY + standH * 0.72;
  const legReach = Math.tan(spreadRad) * (apexY - baseY + 0.14);

  if (floorMat) {
    B.addBox([0, 0.016, 0], [0.58, 0.016, 0.44], C.RubberMat);
  }
  for (let l = 0; l < 3; l++) {
    const ang = (l / 3.0) * TAU + Math.PI / 6.0;
    const footX = Math.cos(ang) * legReach;
    const footZ = Math.sin(ang) * legReach;
    const topX = Math.cos(ang) * 0.05;
    const topZ = Math.sin(ang) * 0.05;

    for (let s = 0; s < legSegs; s++) {
      const t0 = s / legSegs;
      const t1 = (s + 1) / legSegs;
      const p0 = [topX + (footX - topX) * t0, apexY + (baseY - apexY) * t0, topZ + (footZ - topZ) * t0];
      const p1 = [topX + (footX - topX) * t1, apexY + (baseY - apexY) * t1, topZ + (footZ - topZ) * t1];
      const rad = tubeR * (1.0 - s * 0.18);
      const legMat = (s === legSegs - 1 && !floorMat) ? C.ChromeMetal : C.DarkMetal;
      B.addTube(p0, p1, rad, rad * 0.94, 10, legMat);
      if (s > 0) {
        B.addTube([p0[0], p0[1] + 0.025, p0[2]], [p0[0], p0[1] - 0.025, p0[2]], rad * 1.45, rad * 1.45, 10, C.RubberMat);
      }
    }
    if (casters) {
      B.addTube([footX, baseY, footZ], [footX, baseY - 0.04, footZ], 0.02, 0.02, 8, C.ChromeMetal);
      B.addTube(
        [footX - Math.sin(ang) * 0.022, 0.036, footZ + Math.cos(ang) * 0.022],
        [footX + Math.sin(ang) * 0.022, 0.036, footZ - Math.cos(ang) * 0.022],
        0.036, 0.036, 12, C.RubberMat
      );
    } else {
      B.addTube([footX, baseY + 0.03, footZ], [footX, baseY, footZ], tubeR * 1.35, tubeR * 1.65, 10, C.RubberMat);
    }
    if (spreader) {
      const midT = 0.56;
      const mx = topX + (footX - topX) * midT;
      const my = apexY + (baseY - apexY) * midT;
      const mz = topZ + (footZ - topZ) * midT;
      B.addTube([0, my - 0.03, 0], [mx, my, mz], tubeR * 0.58, tubeR * 0.58, 8, C.DarkMetal);
    }
  }

  const colTopY = baseY + standH + lift;
  B.addTube([0, apexY - 0.08, 0], [0, apexY + 0.07, 0], 0.056, 0.05, 14, C.DarkMetal);
  B.addTube([0, baseY + standH * 0.25, 0], [0, baseY + standH, 0], tubeR * 1.4, tubeR * 1.32, 12, C.DarkMetal);
  B.addTube([0, baseY + standH - 0.05, 0], [0, colTopY, 0], tubeR * 1.05, tubeR * 1.02, 12, C.ChromeMetal);
  B.addBox([0, colTopY + 0.035, 0], [0.068, 0.038, 0.068], C.DarkMetal, headTilt, 0, 0);
  B.addTube([0.05, colTopY + 0.03, -0.02], [0.07, colTopY - 0.09, -0.28], 0.008, 0.011, 8, C.DarkMetal);

  if (powerCable) {
    const cablePts = [
      [ 0.035, colTopY - 0.02, -0.04],
      [ 0.080, colTopY * 0.72, -0.14],
      [ 0.050, colTopY * 0.36, -0.12],
      [ 0.090, 0.060,          -0.28],
      [ 0.240, 0.014,          -0.58],
      [ 0.120, 0.014,          -0.95],
      [-0.220, 0.014,          -1.28],
    ];
    for (let i = 0; i + 1 < cablePts.length; i++) {
      B.addTube(cablePts[i], cablePts[i + 1], 0.01, 0.01, 6, C.RubberMat, false);
    }
    if (casters) {
      B.addBox([0.24, 0.055, -0.58], [0.11, 0.055, 0.075], C.PelicanCase, 0, 0.3, 0);
    }
  }
  return B.finish();
}

export function buildCinemaCameraSurface(params = {}, transform = {}, translation = [0, 0, 0]) {
  const C = StudioMaterialCode;
  const B = new StudioMeshBuilder("StudioCinemaCamera", transform, translation);
  const style = params.cameraStyle ?? "Cinema Matte Box";
  const lensLen = params.lensLength ?? 0.32;
  const reelR = params.reelRadius ?? 0.13;
  const tilt = (params.pitchDeg ?? 0.0) * DEG2RAD;
  const cosT = Math.cos(tilt), sinT = Math.sin(tilt);
  const pivotY = 0.12;
  const aimPt = (x, y, z) => {
    const dy = y - pivotY;
    return [x, pivotY + dy * cosT - z * sinT, dy * sinT + z * cosT];
  };

  B.addBox(aimPt(0, 0.03, 0), [0.08, 0.024, 0.12], C.DarkMetal, tilt, 0, 0);
  if (style === "Cinema Matte Box") {
    B.addBox(aimPt(0, 0.17, -0.02), [0.11, 0.115, 0.18], C.DarkMetal, tilt, 0, 0);
    for (const [rz, ry] of [[-0.12, 0.36], [0.10, 0.35]]) {
      B.addTube(aimPt(-0.055, ry, rz), aimPt(0.055, ry, rz), reelR, reelR, 20, C.DarkMetal);
      B.addTube(aimPt(-0.062, ry, rz), aimPt(0.062, ry, rz), reelR * 0.34, reelR * 0.34, 14, C.ChromeMetal);
    }
    B.addTube(aimPt(-0.115, 0.16, 0.04), aimPt(-0.155, 0.16, 0.04), 0.045, 0.045, 14, C.RubberMat);
    B.addTube(aimPt(-0.07, 0.21, -0.18), aimPt(-0.09, 0.22, -0.32), 0.026, 0.036, 12, C.RubberMat);
  } else {
    B.addBox(aimPt(0, 0.15, -0.01),  [0.095, 0.095, 0.11],  C.DarkMetal,    tilt, 0, 0);
    B.addBox(aimPt(0, 0.26, -0.04),  [0.065, 0.035, 0.075], C.DarkMetal,    tilt, 0, 0);
    B.addBox(aimPt(0, 0.15, -0.125), [0.065, 0.045, 0.008], C.TetherScreen, tilt, 0, 0);
  }

  const lensStartZ = 0.14;
  const lensEndZ = lensStartZ + lensLen;
  B.addTube(aimPt(0, 0.16, lensStartZ), aimPt(0, 0.16, lensEndZ), 0.058, 0.064, 18, C.DarkMetal);
  B.addTube(aimPt(0, 0.16, lensStartZ + lensLen * 0.35), aimPt(0, 0.16, lensStartZ + lensLen * 0.52), 0.069, 0.069, 18, C.RubberMat);
  B.addTube(aimPt(0, 0.16, lensEndZ - 0.012), aimPt(0, 0.16, lensEndZ + 0.008), 0.052, 0.052, 16, C.VehicleGlass);

  if (params.matteBox ?? true) {
    const mz = lensEndZ + 0.045;
    B.addBox(aimPt(0, 0.16, mz), [0.13, 0.095, 0.045], C.DarkMetal, tilt, 0, 0);
    B.addBox(aimPt(0, 0.265, mz + 0.055), [0.135, 0.006, 0.065], C.DarkMetal, tilt - 0.35, 0, 0);
  }
  if (params.topHandle ?? true) {
    B.addTube(aimPt(0, 0.29, -0.09), aimPt(0, 0.29, 0.10), 0.014, 0.014, 10, C.DarkMetal);
  }
  return B.finish();
}

export function buildLightFixtureSurface(params = {}, transform = {}, translation = [0, 0, 0]) {
  const C = StudioMaterialCode;
  const B = new StudioMeshBuilder("StudioLightFixture", transform, translation);
  const style = params.fixtureStyle ?? "Overhead Softbox";
  const aw = params.apertureWidth ?? 6.2;
  const ah = params.apertureHeight ?? 3.6;
  const depth = params.housingDepth ?? 0.28;
  const tilt = (params.yokeTiltDeg ?? 0.0) * DEG2RAD;

  if (style === "Overhead Softbox") {
    const hw = aw * 0.5, hh = ah * 0.5, hd = depth * 0.5;
    const rim = 0.13;
    B.addBox([0, hd, 0],                [hw + rim, 0.03, hh + rim], C.DarkMetal);
    B.addBox([0, 0,  hh + rim * 0.5],   [hw + rim, hd, rim * 0.5],  C.DarkMetal);
    B.addBox([0, 0, -(hh + rim * 0.5)], [hw + rim, hd, rim * 0.5],  C.DarkMetal);
    B.addBox([ hw + rim * 0.5, 0, 0],   [rim * 0.5, hd, hh],        C.DarkMetal);
    B.addBox([-(hw + rim * 0.5), 0, 0], [rim * 0.5, hd, hh],        C.DarkMetal);
    B.addBox([0, hd + 0.075, 0], [hw * 0.65, 0.055, hh * 0.22], C.DarkMetal);
    B.addBox([ hw * 0.34, hd + 0.11, -hh * 0.12], [0.22, 0.08, 0.16], C.PelicanCase);
    B.addBox([-hw * 0.34, hd + 0.11, -hh * 0.12], [0.18, 0.07, 0.14], C.PelicanCase);

    const diffY = -hd + 0.018;
    const dn = [0, -1, 0];
    const sxSeg = 4, szSeg = 2;
    for (let ix = 0; ix < sxSeg; ix++) {
      const x0 = -hw + (ix / sxSeg) * (2 * hw);
      const x1 = -hw + ((ix + 1) / sxSeg) * (2 * hw);
      for (let iz = 0; iz < szSeg; iz++) {
        const z0 = -hh + (iz / szSeg) * (2 * hh);
        const z1 = -hh + ((iz + 1) / szSeg) * (2 * hh);
        B.pushTri([x0, diffY, z0], [x1, diffY, z0], [x1, diffY, z1], dn, dn, dn, C.EmissiveDiffuser);
        B.pushTri([x0, diffY, z0], [x1, diffY, z1], [x0, diffY, z1], dn, dn, dn, C.EmissiveDiffuser);
      }
    }

    const drop = params.suspensionDrop ?? 2.88;
    if (drop > 0.1) {
      for (const bx of [-hw * 0.84, 0.0, hw * 0.84]) {
        for (const bz of [-hh * 0.78, hh * 0.78]) {
          B.addTube([bx, hd, bz], [bx, hd + 0.09, bz], 0.026, 0.02, 8, C.ChromeMetal);
          B.addTube([bx, hd + 0.08, bz], [bx, hd + drop, bz], 0.012, 0.012, 8, C.DarkMetal);
          B.addBox([bx, hd + drop - 0.05, bz], [0.055, 0.055, 0.055], C.DarkMetal);
        }
      }
      const umbX = hw * 0.34, umbZ = -hh * 0.12;
      let prevPt = [umbX, hd + drop, umbZ];
      const coilSteps = 22;
      for (let s = 1; s <= coilSteps; s++) {
        const t = s / coilSteps;
        const y = hd + drop * (1 - t) + 0.14 * t;
        const sr = 0.045 * Math.sin(t * Math.PI);
        const ang = t * Math.PI * 10.0;
        const nextPt = [umbX + Math.cos(ang) * sr, y, umbZ + Math.sin(ang) * sr];
        B.addTube(prevPt, nextPt, 0.013, 0.013, 6, C.RubberMat, false);
        prevPt = nextPt;
      }
    }
    return B.finish();
  }

  if (style === "Barn-Door Fresnel") {
    const radius = Math.max(0.14, aw * 0.45);
    const flare = (params.barnDoorFlare ?? 34.0) * DEG2RAD;
    B.addTube([0, 0, 0], [0, 0.10, 0], 0.018, 0.018, 8, C.DarkMetal);
    B.addBox([0, 0.09, 0], [radius + 0.06, 0.014, 0.02], C.DarkMetal);
    B.addBox([-(radius + 0.05), 0.24, 0], [0.014, 0.16, 0.022], C.DarkMetal);
    B.addBox([  radius + 0.05,  0.24, 0], [0.014, 0.16, 0.022], C.DarkMetal);

    const cy = 0.28;
    const cosT = Math.cos(tilt), sinT = Math.sin(tilt);
    const fwd = [0, -sinT, cosT];
    const up  = [0,  cosT, sinT];
    const backPt  = [0, cy - fwd[1] * depth * 0.55, -fwd[2] * depth * 0.55];
    const frontPt = [0, cy + fwd[1] * depth * 0.45,  fwd[2] * depth * 0.45];
    B.addTube(backPt, frontPt, radius * 0.88, radius, 18, C.DarkMetal);
    const lensPt = [0, frontPt[1] + fwd[1] * 0.018, frontPt[2] + fwd[2] * 0.018];
    B.addTube(frontPt, lensPt, radius * 0.82, radius * 0.82, 18, C.EmissiveDiffuser);

    const leafLen = radius * 1.15;
    for (const sy of [-1.0, 1.0]) {
      const center = [
        0,
        lensPt[1] + up[1] * sy * (radius + leafLen * 0.42 * Math.sin(flare)) + fwd[1] * leafLen * 0.48 * Math.cos(flare),
        lensPt[2] + up[2] * sy * (radius + leafLen * 0.42 * Math.sin(flare)) + fwd[2] * leafLen * 0.48 * Math.cos(flare),
      ];
      B.addBox(center, [radius * 0.96, 0.008, leafLen * 0.5], C.DarkMetal, tilt - sy * flare, 0, 0);
    }
    for (const sx of [-1.0, 1.0]) {
      const center = [
        sx * (radius + leafLen * 0.42 * Math.sin(flare)),
        lensPt[1] + fwd[1] * leafLen * 0.48 * Math.cos(flare),
        lensPt[2] + fwd[2] * leafLen * 0.48 * Math.cos(flare),
      ];
      B.addBox(center, [0.008, radius * 0.96, leafLen * 0.5], C.DarkMetal, tilt, sx * flare, 0);
    }
    return B.finish();
  }

  if (style === "Parabolic Umbrella") {
    const ribs = Math.max(8, Math.min(20, params.umbrellaRibs ?? 16));
    const R = Math.max(0.45, aw * 0.5);
    const bowlDepth = Math.max(0.28, depth);
    const cy = 0.24;
    const cosT = Math.cos(tilt), sinT = Math.sin(tilt);
    const fwd = [0, -sinT, cosT];
    const up  = [0,  cosT, sinT];

    B.addBox([0, 0.09, 0], [0.055, 0.09, 0.08], C.DarkMetal, tilt, 0, 0);
    const tip   = [0, cy - fwd[1] * (bowlDepth + 0.12), -fwd[2] * (bowlDepth + 0.12)];
    const mouth = [0, cy + fwd[1] * 0.14,                fwd[2] * 0.14];
    B.addTube(tip, mouth, 0.009, 0.009, 8, C.ChromeMetal);
    B.addSphere([0, cy + fwd[1] * 0.04, fwd[2] * 0.04], 0.065, 10, 12, C.EmissiveDiffuser);

    const rings = 5;
    const innerPts = [], outerPts = [];
    for (let ri = 0; ri <= rings; ri++) {
      const t = ri / rings;
      const rad = Math.max(0.018, R * Math.sin(t * Math.PI * 0.5));
      const zOff = -(1.0 - t * t) * bowlDepth;
      const inRow = [], outRow = [];
      for (let s = 0; s < ribs; s++) {
        const a = (s / ribs) * TAU;
        const cx = Math.cos(a) * rad, cyL = Math.sin(a) * rad;
        inRow.push([cx, cy + up[1] * cyL + fwd[1] * zOff, up[2] * cyL + fwd[2] * zOff]);
        const outRad = rad * 1.016, outZ = zOff - 0.016;
        outRow.push([Math.cos(a) * outRad, cy + up[1] * Math.sin(a) * outRad + fwd[1] * outZ, up[2] * Math.sin(a) * outRad + fwd[2] * outZ]);
      }
      innerPts.push(inRow);
      outerPts.push(outRow);
    }
    for (let ri = 0; ri < rings; ri++) {
      for (let s = 0; s < ribs; s++) {
        const s1 = (s + 1) % ribs;
        B.addQuadFlat(outerPts[ri][s], outerPts[ri][s1], outerPts[ri + 1][s1], outerPts[ri + 1][s], C.DarkMetal);
        B.addQuadFlat(innerPts[ri + 1][s], innerPts[ri + 1][s1], innerPts[ri][s1], innerPts[ri][s], C.UmbrellaSilver);
      }
    }
    for (let s = 0; s < ribs; s += 2) {
      B.addTube(tip, innerPts[rings][s], 0.005, 0.004, 6, C.ChromeMetal, false);
    }
    return B.finish();
  }

  if (style === "Studio LED Panel") {
    const hw = Math.max(0.25, aw * 0.5);
    const hh = Math.max(0.18, ah * 0.5);
    const cy = hh + 0.14;
    B.addTube([0, 0, 0], [0, 0.09, 0], 0.018, 0.018, 8, C.DarkMetal);
    B.addBox([0, 0.09, 0], [hw + 0.06, 0.014, 0.02], C.DarkMetal);
    B.addBox([-(hw + 0.05), cy * 0.58, 0], [0.015, cy * 0.45, 0.02], C.DarkMetal);
    B.addBox([  hw + 0.05,  cy * 0.58, 0], [0.015, cy * 0.45, 0.02], C.DarkMetal);
    B.addBox([0, cy, 0], [hw, hh, depth * 0.45], C.DarkMetal, tilt, 0, 0);
    const cosT = Math.cos(tilt), sinT = Math.sin(tilt);
    const faceOff = depth * 0.46;
    B.addBox([0, cy - sinT * faceOff, cosT * faceOff], [hw * 0.92, hh * 0.9, 0.008], C.EmissiveDiffuser, tilt, 0, 0);
    return B.finish();
  }

  // Octa Softbox
  const R = Math.max(0.32, aw * 0.5);
  const cy = 0.22;
  const cosT = Math.cos(tilt), sinT = Math.sin(tilt);
  const fwd = [0, -sinT, cosT];
  const up  = [0,  cosT, sinT];
  const back  = [0, cy - fwd[1] * depth * 0.65, -fwd[2] * depth * 0.65];
  const front = [0, cy + fwd[1] * depth * 0.35,  fwd[2] * depth * 0.35];
  B.addBox([0, 0.08, 0], [0.06, 0.08, 0.09], C.DarkMetal, tilt, 0, 0);

  const sides = 8;
  const backRing = [], frontRing = [];
  for (let s = 0; s < sides; s++) {
    const a = (s / sides) * TAU + Math.PI / 8.0;
    const ca = Math.cos(a), sa = Math.sin(a);
    backRing.push([ca * 0.1, back[1] + up[1] * sa * 0.1, back[2] + up[2] * sa * 0.1]);
    frontRing.push([ca * R,  front[1] + up[1] * sa * R,  front[2] + up[2] * sa * R]);
  }
  for (let s = 0; s < sides; s++) {
    const s1 = (s + 1) % sides;
    B.addQuadFlat(backRing[s], backRing[s1], frontRing[s1], frontRing[s], C.DarkMetal);
    B.pushTri(front, frontRing[s], frontRing[s1], fwd, fwd, fwd, C.EmissiveDiffuser);
  }
  return B.finish();
}

export function buildWorkstationSurface(params = {}, transform = {}, translation = [0, 0, 0]) {
  const C = StudioMaterialCode;
  const B = new StudioMeshBuilder("StudioWorkstation", transform, translation);
  const dw = params.deskWidth ?? 1.48;
  const dd = params.deskDepth ?? 0.72;
  const dh = params.deskHeight ?? 0.78;
  const hasDesk = params.hasDesk ?? true;

  if (hasDesk) {
    B.addBox([0, dh, 0], [dw * 0.5, 0.024, dd * 0.5], C.DarkMetal);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const tx = sx * (dw * 0.44), tz = sz * (dd * 0.40);
        const fx = sx * (dw * 0.49), fz = sz * (dd * 0.46);
        B.addTube([tx, dh - 0.02, tz], [fx, 0.01, fz], 0.0085, 0.0085, 8, C.DarkMetal);
        B.addTube([tx - sx * 0.04, dh - 0.02, tz], [fx, 0.01, fz], 0.008, 0.008, 8, C.DarkMetal);
      }
    }
    B.addBox([-0.12,  dh + 0.032,  0.02], [0.22, 0.009, 0.15],  C.DarkMetal,     0,    -0.18, 0);
    B.addBox([-0.14,  dh + 0.150, -0.13], [0.22, 0.135, 0.008], C.DarkMetal,    -0.22, -0.18, 0);
    B.addBox([-0.135, dh + 0.150, -0.12], [0.20, 0.118, 0.004], C.TetherScreen, -0.22, -0.18, 0);
    B.addBox([ 0.36,  dh + 0.045,  0.06], [0.11, 0.025, 0.08],  C.PelicanCase,   0,     0.22, 0);
  }
  if (params.flightCases ?? true) {
    const cx = hasDesk ? dw * 0.52 + 0.28 : 0.0;
    const cz = hasDesk ? -0.12 : 0.0;
    B.addBox([cx, 0.18, cz], [0.34, 0.18, 0.24], C.PelicanCase, 0, 0.15, 0);
    for (let r = -2; r <= 2; r++) {
      B.addBox([cx + r * 0.11, 0.368, cz], [0.018, 0.01, 0.22], C.DarkMetal, 0, 0.15, 0);
    }
    B.addBox([cx - 0.44, 0.26, cz - 0.22], [0.16, 0.26, 0.20], C.PelicanCase, 0, -0.24, 0);
    B.addTube([cx - 0.44, 0.53, cz - 0.28], [cx - 0.44, 0.53, cz - 0.16], 0.012, 0.012, 8, C.ChromeMetal);
  }
  if (params.coiledCables ?? true) {
    const loops = 22;
    const cx = hasDesk ? -dw * 0.48 : 0.42;
    const cz = hasDesk ? 0.38 : 0.28;
    for (let i = 0; i < loops; i++) {
      const a0 = (i / loops) * TAU, a1 = ((i + 1) / loops) * TAU;
      const r0 = 0.26 + 0.03 * Math.sin(a0 * 2.0);
      const r1 = 0.26 + 0.03 * Math.sin(a1 * 2.0);
      B.addTube([cx + Math.cos(a0) * r0, 0.014, cz + Math.sin(a0) * r0], [cx + Math.cos(a1) * r1, 0.014, cz + Math.sin(a1) * r1], 0.012, 0.012, 6, C.RubberMat, false);
    }
    B.addTube([cx - 0.26, 0.014, cz], [cx - 1.15, 0.014, cz - 0.65], 0.011, 0.011, 6, C.RubberMat);
  }
  return B.finish();
}

export function buildForestBackdropSurface(params = {}, transform = {}, translation = [0, 0, 0]) {
  const C = StudioMaterialCode;
  const B = new StudioMeshBuilder("StudioForestBackdrop", transform, translation);
  const screenW = params.screenWidth ?? 12.4;
  const screenH = params.screenHeight ?? 6.2;
  const frameW  = params.prosceniumWidth ?? 20.5;
  const frameH  = params.wallHeight ?? 7.25;
  const halfSw = screenW * 0.5, halfFw = frameW * 0.5;
  const bottomY = 0.08, topScreenY = bottomY + screenH;
  const fn = [0, 0, 1];

  const segX = 12, segY = 8;
  for (let iy = 0; iy < segY; iy++) {
    const y0 = bottomY + (iy / segY) * screenH;
    const y1 = bottomY + ((iy + 1) / segY) * screenH;
    for (let ix = 0; ix < segX; ix++) {
      const x0 = -halfSw + (ix / segX) * screenW;
      const x1 = -halfSw + ((ix + 1) / segX) * screenW;
      B.pushTri([x0, y0, 0.02], [x1, y0, 0.02], [x1, y1, 0.02], fn, fn, fn, C.ForestBackdrop);
      B.pushTri([x0, y0, 0.02], [x1, y1, 0.02], [x0, y1, 0.02], fn, fn, fn, C.ForestBackdrop);
    }
  }

  const sideW = Math.max(1.2, (frameW - screenW) * 0.5);
  const topBandH = Math.max(0.4, frameH - topScreenY);
  B.addBox([-(halfSw + sideW * 0.5), frameH * 0.5, -0.08], [sideW * 0.5, frameH * 0.5, 0.16], C.BlackFlag);
  B.addBox([  halfSw + sideW * 0.5,  frameH * 0.5, -0.08], [sideW * 0.5, frameH * 0.5, 0.16], C.BlackFlag);
  B.addBox([0, topScreenY + topBandH * 0.5, -0.08], [halfSw, topBandH * 0.5, 0.16], C.BlackFlag);
  B.addBox([0, frameH * 0.5, -0.26], [halfFw, frameH * 0.5, 0.06], C.DarkMetal);
  for (let ix = -3; ix <= 3; ix++) {
    B.addTube([ix * 2.6, 0, -0.34], [ix * 2.6, frameH, -0.34], 0.04, 0.04, 8, C.DarkMetal);
  }
  const wingDepth = 7.4;
  B.addBox([-halfFw + 0.12, frameH * 0.5, wingDepth * 0.5], [0.14, frameH * 0.5, wingDepth * 0.5], C.BlackFlag);
  B.addBox([ halfFw - 0.12, frameH * 0.5, wingDepth * 0.5], [0.14, frameH * 0.5, wingDepth * 0.5], C.BlackFlag);

  if (params.studioFlags ?? true) {
    for (const side of [-1, 1]) {
      const fx = side * (halfSw + 1.45), fz = 5.4, fy = 3.15;
      const flagYaw = side * -0.46;
      B.addBox([fx, fy, fz],         [0.03,  1.85,  1.55], C.BlackFlag,   0, flagYaw, 0);
      B.addBox([fx, fy + 1.86, fz],  [0.035, 0.028, 1.58], C.ChromeMetal, 0, flagYaw, 0);
      B.addBox([fx, fy - 1.86, fz],  [0.035, 0.028, 1.58], C.ChromeMetal, 0, flagYaw, 0);
      B.addTube([fx, 0.04, fz], [fx, fy - 1.82, fz], 0.026, 0.022, 8, C.ChromeMetal);
      for (let l = 0; l < 3; l++) {
        const la = (l / 3.0) * TAU + 0.4;
        B.addTube([fx, 0.34, fz], [fx + Math.cos(la) * 0.52, 0.02, fz + Math.sin(la) * 0.52], 0.015, 0.013, 6, C.DarkMetal);
      }
    }
  }
  return B.finish();
}

export function buildStudioFanSurface(params = {}, transform = {}, translation = [0, 0, 0]) {
  const C = StudioMaterialCode;
  const B = new StudioMeshBuilder("StudioWindFan", transform, translation);
  const hubY = params.standHeight ?? 1.28;
  const cageR = params.fanRadius ?? 0.52;
  const tilt = (params.tiltDeg ?? -4.0) * DEG2RAD;
  const cosT = Math.cos(tilt), sinT = Math.sin(tilt);

  B.addBox([0, 0.12, 0], [0.11, 0.045, 0.11], C.DarkMetal);
  for (let l = 0; l < 4; l++) {
    const a = (l / 4.0) * TAU + Math.PI * 0.25;
    const ex = Math.cos(a) * 0.44, ez = Math.sin(a) * 0.44;
    B.addTube([0, 0.12, 0], [ex, 0.075, ez], 0.022, 0.018, 8, C.DarkMetal);
    B.addTube([ex, 0.075, ez], [ex, 0.025, ez], 0.024, 0.024, 8, C.RubberMat);
  }
  B.addTube([0, 0.14, 0], [0, hubY - cageR - 0.1, 0], 0.028, 0.025, 10, C.ChromeMetal);
  B.addTube([0, hubY - cageR - 0.14, 0], [0, hubY - cageR - 0.05, 0], 0.036, 0.036, 10, C.DarkMetal);

  const yokeW = cageR + 0.09;
  B.addBox([0, hubY - cageR - 0.08, 0], [yokeW, 0.02, 0.028], C.FanHousing);
  B.addBox([-yokeW, hubY - (cageR + 0.08) * 0.5, 0], [0.022, (cageR + 0.08) * 0.52, 0.028], C.FanHousing);
  B.addBox([ yokeW, hubY - (cageR + 0.08) * 0.5, 0], [0.022, (cageR + 0.08) * 0.52, 0.028], C.FanHousing);
  B.addTube([-yokeW - 0.05, hubY, 0], [-yokeW + 0.02, hubY, 0], 0.042, 0.042, 10, C.DarkMetal);
  B.addTube([ yokeW - 0.02, hubY, 0], [ yokeW + 0.05, hubY, 0], 0.042, 0.042, 10, C.DarkMetal);

  const drumPt = (lx, ly, lz) => [lx, hubY + ly * cosT - lz * sinT, ly * sinT + lz * cosT];
  const segs = 24, halfD = 0.18;
  for (let s = 0; s < segs; s++) {
    const a0 = (s / segs) * TAU, a1 = ((s + 1) / segs) * TAU;
    const c0 = Math.cos(a0), s0 = Math.sin(a0);
    const c1 = Math.cos(a1), s1 = Math.sin(a1);
    B.addQuadFlat(drumPt(c0 * cageR, s0 * cageR, -halfD), drumPt(c1 * cageR, s1 * cageR, -halfD), drumPt(c1 * cageR, s1 * cageR, halfD), drumPt(c0 * cageR, s0 * cageR, halfD), C.FanHousing);
    for (const zf of [-halfD - 0.015, halfD + 0.025]) {
      for (const rs of [0.38, 0.68, 0.96]) {
        B.addTube(drumPt(c0 * cageR * rs, s0 * cageR * rs, zf), drumPt(c1 * cageR * rs, s1 * cageR * rs, zf), 0.005, 0.005, 5, C.ChromeMetal, false);
      }
    }
  }
  for (let r = 0; r < 8; r++) {
    const a = (r / 8.0) * TAU;
    B.addTube(drumPt(0, 0, halfD + 0.028), drumPt(Math.cos(a) * cageR, Math.sin(a) * cageR, halfD + 0.022), 0.0055, 0.0055, 5, C.ChromeMetal, false);
    B.addTube(drumPt(0, 0, -halfD - 0.018), drumPt(Math.cos(a) * cageR, Math.sin(a) * cageR, -halfD - 0.015), 0.0055, 0.0055, 5, C.ChromeMetal, false);
  }
  B.addTube(drumPt(0, 0, -halfD - 0.24), drumPt(0, 0, 0.04), 0.11, 0.10, 14, C.DarkMetal);
  B.addBox(drumPt(0, -0.15, -halfD - 0.14), [0.075, 0.06, 0.065], C.PelicanCase, tilt, 0, 0);

  for (let k = 0; k < 5; k++) {
    const baseAng = (k / 5) * TAU;
    const rIn = 0.07, rOut = cageR * 0.89, sweep = 0.44, pz = 0.055;
    const a0 = baseAng - sweep * 0.45, a1 = baseAng + sweep * 0.55;
    const p00 = drumPt(Math.cos(a0) * rIn, Math.sin(a0) * rIn, -pz * 0.4);
    const p10 = drumPt(Math.cos(a1) * rIn, Math.sin(a1) * rIn,  pz * 0.4);
    const p11 = drumPt(Math.cos(a1 + 0.14) * rOut, Math.sin(a1 + 0.14) * rOut,  pz);
    const p01 = drumPt(Math.cos(a0 + 0.08) * rOut, Math.sin(a0 + 0.08) * rOut, -pz);
    const n = computeFlatNormal(p00, p10, p11);
    B.pushTri(p00, p10, p11, n, n, n, C.FanBlade);
    B.pushTri(p00, p11, p01, n, n, n, C.FanBlade);
  }
  B.addTube(drumPt(0, 0, -0.02), drumPt(0, 0, 0.09), 0.068, 0.02, 12, C.ChromeMetal);
  return B.finish();
}

export function buildGarageShellSurface(params = {}, transform = {}, translation = [0, 0, 0]) {
  const C = StudioMaterialCode;
  const B = new StudioMeshBuilder("StudioGarageShell", transform, translation);
  const W = params.garageWidth ?? 22.0;
  const D = params.garageDepth ?? 18.0;
  const H = params.garageHeight ?? 7.15;
  const halfW = W * 0.5;
  const backZ = -6.2;

  B.addBox([-4.8, 0.008, backZ], [6.1, 0.008, 0.32], C.FanHousing);
  B.addTube([-10.2, 0, backZ + 0.55], [-10.2, 0.85, backZ + 0.55], 0.075, 0.075, 10, C.SafetyYellow);
  B.addTube([ 0.62, 0, backZ + 0.55], [ 0.62, 0.85, backZ + 0.55], 0.075, 0.075, 10, C.SafetyYellow);

  B.addBox([-halfW + 0.55, H * 0.5, backZ], [0.55, H * 0.5, 0.55], C.ConcreteGarage);
  B.addBox([ 1.15,         H * 0.5, backZ], [0.46, H * 0.5, 0.55], C.ConcreteGarage);
  B.addBox([ 6.20,         H * 0.5, backZ], [0.42, H * 0.5, 0.55], C.ConcreteGarage);
  B.addBox([ halfW - 0.55, H * 0.5, backZ], [0.55, H * 0.5, 0.55], C.ConcreteGarage);

  const archTop = 4.95;
  B.addBox([-4.9, archTop + (H - archTop) * 0.5, backZ], [6.2, (H - archTop) * 0.5, 0.42], C.ConcreteGarage);
  B.addTube([-10.2, archTop - 0.22, backZ + 0.28], [0.7, archTop - 0.22, backZ + 0.28], 0.22, 0.22, 12, C.FanHousing);
  B.addBox([-4.8, archTop + 0.36, backZ + 0.44], [0.42, 0.22, 0.03], C.CherryRedTool);

  const addSecurityCageBay = (xMin, xMax, zPos) => {
    const cx = (xMin + xMax) * 0.5, span = xMax - xMin;
    B.addBox([cx, 3.35, zPos], [span * 0.5, 0.26, 0.34], C.ConcreteGarage);
    B.addBox([cx, H - 0.32, zPos], [span * 0.5, 0.32, 0.34], C.ConcreteGarage);
    B.addBox([cx, H * 0.5, zPos - 1.35], [span * 0.52, H * 0.5, 0.12], C.BlackFlag);
    const barCount = Math.max(10, Math.round(span * 3.4));
    for (let i = 0; i <= barCount; i++) {
      const bx = xMin + 0.12 + (i / barCount) * (span - 0.24);
      B.addTube([bx, 0.08, zPos], [bx, 3.08, zPos], 0.015, 0.015, 6, C.ChromeMetal, false);
      B.addTube([bx, 3.62, zPos], [bx, H - 0.65, zPos], 0.015, 0.015, 6, C.ChromeMetal, false);
    }
    for (const ry of [1.05, 2.08, 4.60, 5.65]) {
      B.addBox([cx, ry, zPos], [span * 0.49, 0.035, 0.04], C.DarkMetal);
    }
  };
  addSecurityCageBay(1.62, 5.76, backZ);
  addSecurityCageBay(6.62, halfW - 1.1, backZ);

  for (const side of [-1, 1]) {
    const wx = side * halfW;
    B.addBox([wx, H * 0.5, 1.5], [0.22, H * 0.5, D * 0.5], C.ConcreteGarage);
    for (let z = backZ + 2.6; z <= backZ + D - 2.2; z += 4.2) {
      B.addBox([wx - side * 0.36, H * 0.5, z], [0.24, H * 0.5, 0.24], C.FanHousing);
    }
    B.addBox([wx - side * 0.24, 1.12, 1.5], [0.03, 0.08, D * 0.48], C.SafetyYellow);
  }

  if (params.showMezzanine ?? true) {
    for (const side of [-1, 1]) {
      const catX = side * (halfW - 1.45);
      const deckY = 3.35, backDz = -3.8, frontDz = 6.6;
      const deckMidZ = (backDz + frontDz) * 0.5;
      const deckHalfLen = (frontDz - backDz) * 0.5;
      const railX = catX - side * 1.2;

      B.addBox([catX, deckY, deckMidZ], [1.25, 0.1, deckHalfLen], C.FanHousing);
      B.addBox([catX - side * 1.24, deckY + 0.06, deckMidZ], [0.05, 0.14, deckHalfLen], C.SafetyYellow);
      B.addBox([catX, deckY + 0.04, frontDz], [1.25, 0.12, 0.06], C.SafetyYellow);

      for (const zp of [-3.4, 1.6, 6.45]) {
        B.addBox([catX - side * 1.15, deckY * 0.5, zp], [0.10, deckY * 0.5, 0.10], C.DarkMetal);
        B.addBox([catX - side * 1.15, 0.03, zp], [0.18, 0.03, 0.18], C.SafetyYellow);
      }
      B.addTube([railX, deckY + 1.02, backDz], [railX, deckY + 1.02, frontDz], 0.026, 0.026, 6, C.SafetyYellow);
      B.addTube([railX, deckY + 0.54, backDz], [railX, deckY + 0.54, frontDz], 0.018, 0.018, 6, C.SafetyYellow);
      for (let zp = backDz; zp <= frontDz + 0.01; zp += 1.73) {
        B.addTube([railX, deckY + 0.05, zp], [railX, deckY + 1.04, zp], 0.02, 0.02, 6, C.DarkMetal);
      }
      B.addTube([railX, deckY + 1.02, backDz], [catX + side * 1.18, deckY + 1.02, backDz], 0.024, 0.024, 6, C.SafetyYellow);
      B.addTube([railX, deckY + 0.54, backDz], [catX + side * 1.18, deckY + 0.54, backDz], 0.018, 0.018, 6, C.SafetyYellow);

      const stairFootZ = 10.55, stairRun = stairFootZ - frontDz;
      const stairCx = catX - side * 0.12, stairHalfW = 0.64;
      const slopeAng = Math.atan2(deckY, stairRun);
      const stringerLen = Math.hypot(deckY, stairRun);
      for (const sSide of [-1, 1]) {
        const sx = stairCx + sSide * (stairHalfW + 0.035);
        B.addBox([sx, deckY * 0.5, (frontDz + stairFootZ) * 0.5], [0.038, 0.13, stringerLen * 0.5], C.FanHousing, slopeAng, 0, 0);
        B.addBox([sx, 0.022, stairFootZ], [0.10, 0.022, 0.14], C.SafetyYellow);
        B.addTube([sx, 1.02, stairFootZ], [sx, deckY + 1.02, frontDz], 0.024, 0.024, 6, C.SafetyYellow);
        B.addTube([sx, 0.54, stairFootZ], [sx, deckY + 0.54, frontDz], 0.016, 0.016, 6, C.SafetyYellow);
      }
      for (let s = 1; s <= 12; s++) {
        const t = s / 13.0;
        const sy = t * deckY, sz = stairFootZ - t * stairRun;
        B.addBox([stairCx, sy, sz], [stairHalfW, 0.028, 0.165], C.DarkMetal);
        B.addBox([stairCx, sy + 0.024, sz + 0.152], [stairHalfW - 0.02, 0.010, 0.016], C.SafetyYellow);
      }
    }
  }

  B.addBox([0, H, 1.5], [halfW + 0.3, 0.12, D * 0.5 + 0.4], C.CeilingRib);
  for (let z = backZ + 0.4; z <= backZ + D - 0.5; z += 3.1) {
    B.addBox([0, H - 0.34, z], [halfW - 0.1, 0.09, 0.12], C.DarkMetal);
    B.addBox([0, H - 0.78, z], [halfW - 0.1, 0.07, 0.10], C.DarkMetal);
    for (let x = -halfW + 1.6; x <= halfW - 1.6; x += 2.2) {
      B.addTube([x, H - 0.34, z], [x + 1.1, H - 0.78, z], 0.022, 0.022, 5, C.FanHousing);
    }
  }
  B.addBox([-0.6, H - 0.92, 0.8], [0.16, 0.16, 13.5], C.SafetyYellow);
  B.addBox([-0.6, H - 1.24, -0.8], [0.34, 0.24, 0.48], C.FanHousing);
  B.addTube([-0.6, H - 1.48, -0.8], [-0.6, H - 2.35, -0.8], 0.018, 0.018, 6, C.ChromeMetal);

  if (params.showLinearLeds ?? true) {
    const ledY = H - 1.02;
    for (const lz of [-3.6, 0.4, 4.4]) {
      for (const lx of [-5.8, 0.0, 5.8]) {
        const barHalfLen = lx === 0.0 ? 2.15 : 1.55;
        B.addTube([lx - barHalfLen * 0.75, ledY + 0.06, lz], [lx - barHalfLen * 0.75, H - 0.1, lz], 0.008, 0.008, 5, C.ChromeMetal);
        B.addTube([lx + barHalfLen * 0.75, ledY + 0.06, lz], [lx + barHalfLen * 0.75, H - 0.1, lz], 0.008, 0.008, 5, C.ChromeMetal);
        B.addBox([lx, ledY + 0.04,  lz], [barHalfLen,        0.04,  0.11],  C.DarkMetal);
        B.addBox([lx, ledY - 0.012, lz], [barHalfLen * 0.96, 0.022, 0.085], C.EmissiveDiffuser);
      }
    }
  }
  return B.finish();
}

export function buildCarLiftSurface(params = {}, transform = {}, translation = [0, 0, 0]) {
  const C = StudioMaterialCode;
  const B = new StudioMeshBuilder("StudioCarLift", transform, translation);
  const liftH = Math.max(0.15, Math.min(2.6, params.liftHeight ?? 2.12));
  const postH = params.postHeight ?? 3.85;
  const deckLen = 4.75, deckW = 2.48;
  const postX = deckLen * 0.44, postZ = deckW * 0.54;

  B.addBox([0, 0.012, 0], [deckLen * 0.56, 0.012, deckW * 0.68], C.DarkMetal);
  B.addBox([0, 0.016,  (postZ + 0.18)], [deckLen * 0.56, 0.010, 0.08], C.SafetyYellow);
  B.addBox([0, 0.016, -(postZ + 0.18)], [deckLen * 0.56, 0.010, 0.08], C.SafetyYellow);

  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const px = sx * postX, pz = sz * postZ;
      B.addBox([px, 0.05, pz], [0.22, 0.05, 0.22], C.SafetyYellow);
      B.addBox([px, postH * 0.5, pz], [0.11, postH * 0.5, 0.12], C.FanHousing);
      B.addTube([px - sx * 0.11, 0.12, pz], [px - sx * 0.11, liftH + 0.12, pz], 0.036, 0.036, 10, C.ChromeMetal);
      B.addBox([px, liftH - 0.06, pz], [0.16, 0.22, 0.17], C.SafetyYellow);
    }
    B.addBox([sx * postX, postH - 0.10, 0], [0.10, 0.12, postZ + 0.12], C.FanHousing);
    B.addBox([sx * postX, liftH - 0.12, 0], [0.12, 0.11, postZ + 0.08], C.SafetyYellow);
  }
  B.addBox([postX + 0.22, 1.35, postZ], [0.14, 0.28, 0.14], C.CherryRedTool);
  B.addTube([postX + 0.22, 1.65, postZ], [postX + 0.22, 2.02, postZ], 0.08, 0.08, 10, C.DarkMetal);

  const trackZ = 0.78;
  for (const sz of [-1, 1]) {
    B.addBox([0, liftH - 0.05, sz * trackZ], [deckLen * 0.50, 0.050, 0.32], C.FanHousing);
    B.addBox([0, liftH + 0.025, sz * (trackZ + 0.31)], [deckLen * 0.49, 0.032, 0.025], C.SafetyYellow);
    B.addBox([-deckLen * 0.5 - 0.34, liftH - 0.18, sz * trackZ], [0.38, 0.035, 0.29], C.SafetyYellow, 0, 0, 0.38);
    B.addBox([ deckLen * 0.47, liftH + 0.06, sz * trackZ], [0.06, 0.060, 0.26], C.CherryRedTool);
  }
  B.addBox([0.35, liftH - 0.08, 0], [0.42, 0.04, trackZ - 0.28], C.CherryRedTool);
  return B.finish();
}

export function buildGaragePropsSurface(params = {}, transform = {}, translation = [0, 0, 0]) {
  const C = StudioMaterialCode;
  const v = params.propVariant ?? "tool-cart";
  const B = new StudioMeshBuilder(`StudioGarageProp_${v}`, transform, translation);

  if (v === "tool-cart") {
    const W = 1.55, D = 0.72, H = 0.94;
    B.addBox([0, 0.20, 0], [W * 0.5, 0.025, D * 0.5], C.ChromeMetal);
    B.addBox([0, H, 0],    [W * 0.5, 0.028, D * 0.5], C.ChromeMetal);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const cx = sx * (W * 0.47), cz = sz * (D * 0.45);
        B.addTube([cx, 0.12, cz], [cx, H, cz],    0.022, 0.022, 8,  C.ChromeMetal);
        B.addTube([cx, 0.12, cz], [cx, 0.03, cz], 0.048, 0.048, 10, C.RubberMat);
      }
    }
    B.addTube([W * 0.54, H + 0.08, -D * 0.38], [W * 0.54, H + 0.08, D * 0.38], 0.018, 0.018, 8, C.ChromeMetal);
    B.addBox([0.22, H + 0.28, 0], [0.48, 0.26, 0.31], C.CherryRedTool);
    for (let dr = 0; dr < 4; dr++) {
      B.addBox([0.22, H + 0.10 + dr * 0.115, 0.322], [0.42, 0.014, 0.014], C.ChromeMetal);
    }
    B.addBox([-0.48, H + 0.16, 0.02],  [0.24, 0.14, 0.26],   C.CherryRedTool);
    B.addBox([-0.48, H + 0.16, 0.288], [0.19, 0.014, 0.014], C.ChromeMetal);
    for (let tr = 0; tr < 2; tr++) {
      const tOff = tr * 0.22;
      B.addTube([-0.24, 0.23 + tOff, 0], [-0.24, 0.43 + tOff, 0], 0.31, 0.31, 16, C.VehicleTireRubber);
      B.addTube([-0.24, 0.26 + tOff, 0], [-0.24, 0.41 + tOff, 0], 0.17, 0.17, 14, C.VehicleRimAlloy);
    }
    return B.finish();
  }

  if (v === "tire-rack") {
    const rw = 2.4, rh = 1.95;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        B.addTube([sx * rw * 0.5, 0, sz * 0.34], [sx * rw * 0.5, rh, sz * 0.34], 0.026, 0.026, 8, C.FanHousing);
      }
    }
    for (const ry of [0.55, 1.38]) {
      B.addBox([0, ry, -0.28], [rw * 0.5, 0.035, 0.035], C.SafetyYellow);
      B.addBox([0, ry,  0.28], [rw * 0.5, 0.035, 0.035], C.SafetyYellow);
      for (let t = -2; t <= 2; t++) {
        const tx = t * 0.44;
        B.addTube([tx - 0.16, ry + 0.34, 0], [tx + 0.16, ry + 0.34, 0], 0.34, 0.34, 16, C.VehicleTireRubber);
        B.addTube([tx - 0.17, ry + 0.34, 0], [tx + 0.17, ry + 0.34, 0], 0.18, 0.18, 12, C.VehicleRimAlloy);
      }
    }
    B.addBox([-0.45, 0.08, 0.92], [0.36, 0.06, 0.18], C.CherryRedTool, 0, 0.32, 0);
    B.addTube([-0.75, 0.12, 1.02], [-1.35, 0.95, 1.25], 0.018, 0.016, 8, C.ChromeMetal);
    for (const jx of [0.42, 0.86]) {
      B.addTube([jx, 0.02, 0.88], [jx, 0.36, 0.88], 0.14, 0.045, 4, C.SafetyYellow);
      B.addBox([jx, 0.38, 0.88], [0.06, 0.025, 0.04], C.DarkMetal);
    }
    return B.finish();
  }

  if (v === "tool-chest") {
    const W = 1.86, D = 0.68, baseH = 0.96;
    B.addBox([0, 0.14 + (baseH - 0.14) * 0.5, 0], [W * 0.5, (baseH - 0.14) * 0.5, D * 0.5], C.CherryRedTool);
    B.addBox([0, baseH + 0.015, 0], [W * 0.49, 0.015, D * 0.48], C.RubberMat);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const cx = sx * (W * 0.43), cz = sz * (D * 0.38);
        B.addTube([cx, 0.14, cz], [cx, 0.025, cz], 0.062, 0.062, 10, C.RubberMat);
      }
    }
    for (const colX of [-0.45, 0.45]) {
      for (let dr = 0; dr < 5; dr++) {
        B.addBox([colX, 0.24 + dr * 0.145, D * 0.5 + 0.014], [0.39, 0.014, 0.014], C.ChromeMetal);
      }
    }
    B.addBox([-0.42, baseH + 0.27, -0.02], [0.46, 0.25, 0.29], C.CherryRedTool);
    for (let dr = 0; dr < 3; dr++) {
      B.addBox([-0.42, baseH + 0.11 + dr * 0.11, 0.278], [0.39, 0.012, 0.012], C.ChromeMetal);
    }
    B.addBox([-0.42, baseH + 0.56, -0.08], [0.465, 0.025, 0.28], C.CherryRedTool, -0.35, 0, 0);
    return B.finish();
  }

  if (v === "workbench") {
    const W = 2.25, D = 0.82, H = 0.94;
    B.addBox([0, H, 0],    [W * 0.50, 0.036, D * 0.50], C.TimberBench);
    B.addBox([0, 0.24, 0], [W * 0.48, 0.022, D * 0.45], C.FanHousing);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        B.addBox([sx * (W * 0.47), H * 0.5, sz * (D * 0.44)], [0.032, H * 0.5, 0.032], C.DarkMetal);
      }
      B.addBox([sx * (W * 0.47), H + 0.55, -D * 0.44], [0.026, 0.55, 0.026], C.DarkMetal);
    }
    B.addBox([0, H + 0.54, -D * 0.43], [W * 0.47, 0.46,  0.018], C.FanHousing);
    B.addBox([0, H + 1.06, -D * 0.22], [W * 0.46, 0.035, 0.14],  C.DarkMetal);
    B.addBox([0, H + 1.02, -D * 0.22], [W * 0.42, 0.012, 0.07],  C.EmissiveDiffuser);
    B.addBox([0.52, H + 0.16, 0.05], [0.28, 0.13, 0.16], C.CherryRedTool, 0, -0.18, 0);
    B.addTube([-W * 0.5 - 0.42, 0, -0.05], [-W * 0.5 - 0.42, 0.88, -0.05], 0.29, 0.29, 16, C.CherryRedTool);
    B.addTube([-W * 0.5 - 0.42, 0.28, -0.05], [-W * 0.5 - 0.42, 0.31, -0.05], 0.305, 0.305, 16, C.SafetyYellow);
    B.addTube([-W * 0.5 - 0.42, 0.58, -0.05], [-W * 0.5 - 0.42, 0.61, -0.05], 0.305, 0.305, 16, C.SafetyYellow);
    return B.finish();
  }

  if (v === "air-compressor") {
    B.addTube([-0.35, 0.14, 0], [-0.35, 1.48, 0], 0.28, 0.28, 18, C.CherryRedTool);
    B.addSphere([-0.35, 1.48, 0], 0.278, 14, 7, C.CherryRedTool);
    B.addBox([-0.35, 0.07, 0], [0.34, 0.07, 0.34], C.DarkMetal);
    B.addBox([0.52, 0.04, 0], [0.32, 0.025, 0.24], C.DarkMetal);
    B.addTube([0.38, 0.06, 0.02], [0.38, 1.44, 0.02], 0.115, 0.115, 14, C.StadiumSkyBlue);
    B.addSphere([0.38, 1.44, 0.02], 0.114, 12, 6, C.StadiumSkyBlue);
    B.addTube([0.66, 0.06, 0.02], [0.66, 1.36, 0.02], 0.110, 0.110, 14, C.SafetyYellow);
    B.addSphere([0.66, 1.36, 0.02], 0.109, 12, 6, C.SafetyYellow);
    return B.finish();
  }

  // diag-cabinet
  B.addBox([0, 0.88, 0],     [0.58, 0.82, 0.42], C.CherryRedTool);
  B.addBox([0, 1.32, 0.425], [0.48, 0.28, 0.02], C.TetherScreen);
  for (let dr = 0; dr < 4; dr++) {
    B.addBox([0, 0.24 + dr * 0.19, 0.43], [0.48, 0.016, 0.016], C.ChromeMetal);
  }
  for (const sx of [-0.46, 0.46]) {
    for (const sz of [-0.32, 0.32]) {
      B.addTube([sx, 0.09, sz], [sx, 0.02, sz], 0.045, 0.045, 8, C.RubberMat);
    }
  }
  return B.finish();
}

export function buildGarageCablesSurface(params = {}, transform = {}, translation = [0, 0, 0]) {
  const C = StudioMaterialCode;
  const B = new StudioMeshBuilder("StudioGarageCables", transform, translation);
  const scale = (params.cableSpan ?? 11.5) / 11.5;
  const addSnake = (pts, rad, mat) => {
    for (let i = 0; i + 1 < pts.length; i++) {
      B.addTube(pts[i], pts[i + 1], rad, rad, 6, mat, false);
    }
  };
  addSnake([
    [-5.6 * scale, 0.022, -1.20], [-4.2 * scale, 0.022, 0.60],
    [-2.8 * scale, 0.022,  1.85], [-1.1 * scale, 0.022, 2.55],
    [ 0.6 * scale, 0.022,  3.25], [ 2.1 * scale, 0.022, 4.15],
    [ 3.6 * scale, 0.022,  4.95], [ 5.1 * scale, 0.022, 5.45],
  ], 0.024, C.RubberMat);
  addSnake([
    [-5.3 * scale, 0.020, -0.80], [-3.8 * scale, 0.020, 0.90],
    [-2.3 * scale, 0.020,  2.10], [-0.7 * scale, 0.020, 2.75],
    [ 0.85 * scale,0.020,  3.40], [ 2.5 * scale, 0.020, 4.05],
    [ 4.2 * scale, 0.020,  4.65],
  ], 0.019, C.RubberMat);
  addSnake([
    [1.2 * scale, 0.018, -3.40], [2.4 * scale, 0.018, -1.60],
    [3.3 * scale, 0.018,  0.45], [4.6 * scale, 0.018,  2.15],
    [5.8 * scale, 0.018,  3.45],
  ], 0.018, C.SafetyYellow);
  B.addBox([2.35 * scale, 0.032, 4.25], [0.95, 0.032, 0.26], C.RubberMat,    0, -0.45, 0);
  B.addBox([2.35 * scale, 0.066, 4.25], [0.88, 0.010, 0.14], C.SafetyYellow, 0, -0.45, 0);
  return B.finish();
}

export function buildRaceTrackSurface(params = {}, transform = {}, translation = [0, 0, 0]) {
  const C = StudioMaterialCode;
  const B = new StudioMeshBuilder("StudioRaceTrack", transform, translation);
  const trackLen = Math.max(80, Math.min(220, params.trackLength ?? 150.0));
  const laneCount = Math.max(2, Math.min(4, params.trackLanes ?? 3));
  const halfLen = trackLen * 0.5;
  const pitFrontZ = -6.22, pitWallZ = -13.65, trackNearZ = -14.35;
  const trackWidth = 5.4 * laneCount;
  const trackFarZ = trackNearZ - trackWidth;
  const trackMidZ = (trackNearZ + trackFarZ) * 0.5;

  const pitMidZ = (pitFrontZ + pitWallZ) * 0.5;
  const pitDepth = Math.abs(pitWallZ - pitFrontZ);
  B.addBox([0, -0.03, pitMidZ], [halfLen, 0.03, pitDepth * 0.5], C.ConcreteGarage);
  B.addBox([0, 0.008, -10.15], [halfLen, 0.008, 0.14], C.TrackPaintWhite);
  B.addBox([0, 0.008, -12.95], [halfLen, 0.008, 0.12], C.TrackPaintWhite);
  B.addBox([0, 0.009, -10.42], [halfLen, 0.008, 0.08], C.CherryRedTool);
  for (let px = -44; px <= 44; px += 11) {
    B.addBox([px, 0.009, -8.35], [0.11, 0.008, 1.75], C.TrackPaintWhite);
    B.addBox([px + 5.5, 0.009, -9.80], [3.60, 0.008, 0.09], C.SafetyYellow);
  }

  B.addBox([0, 0.56, pitWallZ], [halfLen, 0.56, 0.28], C.ConcreteGarage);
  const segW = 4.0;
  for (let x = -halfLen + segW * 0.5; x < halfLen; x += segW) {
    const isRed = (Math.floor((x + halfLen) / segW) % 2) === 0;
    B.addBox([x, 1.15, pitWallZ], [segW * 0.5, 0.06, 0.30], isRed ? C.CherryRedTool : C.TrackPaintWhite);
  }
  for (let fx = -64; fx <= 64; fx += 4) {
    B.addTube([fx, 1.18, pitWallZ], [fx, 3.25, pitWallZ], 0.032, 0.028, 6, C.FanHousing);
    B.addTube([fx, 3.25, pitWallZ], [fx, 3.55, pitWallZ - 0.32], 0.026, 0.024, 6, C.FanHousing);
  }
  for (const cy of [1.65, 2.25, 2.85, 3.35]) {
    B.addTube([-64, cy, pitWallZ], [64, cy, pitWallZ], 0.014, 0.014, 6, C.ChromeMetal, false);
  }

  B.addBox([0, -0.025, trackMidZ], [halfLen, 0.025, trackWidth * 0.5 + 0.65], C.TrackAsphalt);
  B.addBox([0, 0.012, trackNearZ - 0.42], [halfLen, 0.01, 0.16], C.TrackPaintWhite);
  B.addBox([0, 0.012, trackFarZ + 0.42],  [halfLen, 0.01, 0.16], C.TrackPaintWhite);

  const laneW = (trackWidth - 0.84) / laneCount;
  for (let l = 1; l < laneCount; l++) {
    const laneZ = trackNearZ - 0.42 - l * laneW;
    for (let dx = -halfLen + 4; dx < halfLen - 4; dx += 7.5) {
      B.addBox([dx, 0.012, laneZ], [1.95, 0.01, 0.11], C.TrackPaintWhite);
    }
  }

  const sfX = -14.0;
  B.addBox([sfX, 0.014, trackMidZ], [0.42, 0.01, trackWidth * 0.48], C.TrackPaintWhite);
  const kerbLen = 1.65;
  for (let kx = -halfLen + kerbLen * 0.5; kx < halfLen; kx += kerbLen) {
    const isRed = (Math.floor((kx + halfLen) / kerbLen) % 2) === 0;
    const kMat = isRed ? C.CherryRedTool : C.TrackPaintWhite;
    B.addBox([kx, 0.045, trackNearZ + 0.18], [kerbLen * 0.495, 0.055, 0.42], kMat,  0.11, 0, 0);
    B.addBox([kx, 0.045, trackFarZ - 0.18],  [kerbLen * 0.495, 0.055, 0.42], kMat, -0.11, 0, 0);
  }

  if (params.showGantry ?? true) {
    const gh = 7.4;
    B.addBox([sfX, gh * 0.5, pitWallZ - 0.35],  [0.55, gh * 0.5, 0.55], C.FanHousing);
    B.addBox([sfX, gh * 0.5, trackFarZ - 1.55], [0.55, gh * 0.5, 0.55], C.FanHousing);
    const gSpan = Math.abs((trackFarZ - 1.55) - (pitWallZ - 0.35));
    const gMidZ = ((pitWallZ - 0.35) + (trackFarZ - 1.55)) * 0.5;
    B.addBox([sfX,        gh - 0.55, gMidZ], [0.52, 0.85, gSpan * 0.5 + 0.4], C.DarkMetal);
    B.addBox([sfX + 0.55, gh - 0.55, gMidZ], [0.06, 0.56, gSpan * 0.46],      C.CherryRedTool);
    B.addBox([sfX + 0.58, gh - 0.12, gMidZ], [0.06, 0.12, gSpan * 0.46],      C.TrackPaintWhite);
    for (let pod = -2; pod <= 2; pod++) {
      const pz = trackMidZ + pod * 2.25;
      B.addBox([sfX + 0.15, gh - 1.75, pz], [0.22, 0.34, 0.24], C.DarkMetal);
      B.addSphere([sfX + 0.38, gh - 1.75, pz], 0.11, 8, 6, C.CherryRedTool);
    }
  }

  const grassFarZ = trackFarZ - 8.5;
  B.addBox([0, -0.05, (trackFarZ + grassFarZ) * 0.5], [halfLen + 25, 0.04, 4.4], C.TrackGrass);
  const barrierZ = trackFarZ - 5.6;
  B.addBox([0, 0.72, barrierZ], [halfLen + 10, 0.72, 0.34], C.ConcreteGarage);
  for (let bx = -halfLen; bx < halfLen; bx += 6) {
    const redBand = (Math.floor((bx + halfLen) / 6) % 2) === 0;
    B.addBox([bx + 3.0, 1.32, barrierZ + 0.12], [2.95, 0.16, 0.26], redBand ? C.CherryRedTool : C.SafetyYellow);
  }

  if (params.showGrandstands ?? true) {
    const standW = 112.0;
    const standFrontZ = barrierZ - 2.4;
    const tierCount = 14, tierRise = 0.76, tierRun = 1.05, baseLift = 1.65;
    B.addBox([0, baseLift * 0.5, standFrontZ], [standW * 0.5, baseLift * 0.5, 0.55], C.ConcreteGarage);
    for (let t = 0; t < tierCount; t++) {
      const ty = baseLift + t * tierRise;
      const tz = standFrontZ - t * tierRun - 0.5;
      B.addBox([0, ty + tierRise * 0.3, tz], [standW * 0.5, tierRise * 0.52, tierRun * 0.54], C.ConcreteGarage);
      const seatBlocks = 7, blockW = standW / seatBlocks;
      for (let bl = 0; bl < seatBlocks; bl++) {
        const bcx = -standW * 0.5 + (bl + 0.5) * blockW;
        const useYellow = (t >= 4 && t <= 8 && (bl % 2) === 1) || (t >= 10 && (bl % 2) === 0);
        B.addBox([bcx, ty + tierRise * 0.68, tz + 0.14], [blockW * 0.44, 0.24, 0.22], useYellow ? C.SafetyYellow : C.CherryRedTool);
      }
    }
    const standTopY = baseLift + tierCount * tierRise;
    const standBackZ = standFrontZ - tierCount * tierRun;
    const roofRearY = standTopY + 4.8, roofFrontY = standTopY + 7.2, roofFrontZ = standFrontZ - 2.2;
    const roofMidZ = (standBackZ + roofFrontZ) * 0.5, roofSpanZ = Math.abs(standBackZ - roofFrontZ);
    B.addBox([0, (roofRearY + roofFrontY) * 0.5, roofMidZ], [standW * 0.51, 0.34, roofSpanZ * 0.54], C.StadiumSkyBlue, -0.14, 0, 0);
    B.addBox([0, roofFrontY - 0.15, roofFrontZ], [standW * 0.51, 0.48, 0.22], C.TrackPaintWhite);
    for (const tx of [-42, -14, 14, 42]) {
      const towerZ = standBackZ - 2.2;
      B.addTube([tx, 0, towerZ], [tx, roofFrontY + 8.5, towerZ + 1.8], 0.45, 0.24, 8, C.FanHousing);
      B.addBox([tx, roofFrontY + 8.6, towerZ + 2.10], [2.4, 1.35, 0.35], C.DarkMetal, 0.28, 0, 0);
      B.addBox([tx, roofFrontY + 8.5, towerZ + 2.48], [2.1, 1.10, 0.12], C.EmissiveDiffuser, 0.28, 0, 0);
    }
  }
  return B.finish();
}
