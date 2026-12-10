// Cabin interior of the Controlled Integrator, built as real geometry inside the body shell (scene frame:
// +x = vehicle left, y = up, z = forward; floor ≈ 0.36 m, belt line ≈ 0.86 m, windscreen base ≈ z 1.0).
// Two bucket seats, dashboard with cluster hood and centre screen, steering wheel, centre console, door cards and
// rear bulkhead, plus the ambient LED strips, footwell lamps and display panels as emissive parts that follow the
// Lighting service. Used by the Lighting app's Interior view, where the roof and glass are cut away.
// C++ port: CabinMeshBuilder (same primitives: rounded boxes, torus, emissive strips).
import { PART, T, RX, RY, mul } from './carMesh.js';
import { mat4, vec3, hexToRgb } from './math.js';

/** Light geometry shared with the light layer (gfx/lightFX.js). Strips are polylines in scene space. */
export const CABIN3D = {
  opening: { x: 0.8, y: 0.87, z0: -0.98, z1: 1.06 },
  strips: {
    dash: [[[0.7, 0.735, 0.655], [0.16, 0.735, 0.655]], [[-0.16, 0.735, 0.655], [-0.7, 0.735, 0.655]]],
    doors: [[[0.662, 0.835, -0.72], [0.662, 0.835, 0.74]], [[-0.662, 0.835, -0.72], [-0.662, 0.835, 0.74]]],
    console: [[[0.133, 0.585, -0.46], [0.133, 0.585, 0.66]], [[-0.133, 0.585, -0.46], [-0.133, 0.585, 0.66]]],
    rear: [[[0.7, 0.875, -0.86], [-0.7, 0.875, -0.86]]],
  },
  footwell: [[0.37, 0.39, 0.5], [-0.37, 0.39, 0.5]],
  footLamp: [[0.37, 0.565, 0.67], [-0.37, 0.565, 0.67]],
  seats: [[0.37, 0.53, -0.25], [-0.37, 0.53, -0.25]],
  screens: [[0, 0.8, 0.655], [0.37, 0.866, 0.69]],
};

/** Rounded box: cube grid pushed onto a box with radius r (smooth normals). */
function rbox(b, c, size, r, col, mat, part, rot = mat4.identity(), N = 4) {
  const saved = b.m; b.setMatrix(mul(saved, T(c[0], c[1], c[2]), rot));
  const h = size.map((s) => s / 2), hi = h.map((v) => Math.max(0, v - r));
  const faces = [[0, 1, 2, 1], [0, 1, 2, -1], [1, 2, 0, 1], [1, 2, 0, -1], [2, 0, 1, 1], [2, 0, 1, -1]];
  for (const [ax, u, v, sg] of faces) {
    const grid = [];
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
      const p = [0, 0, 0]; p[ax] = sg * h[ax]; p[u] = (-1 + (2 * i) / N) * h[u]; p[v] = (-1 + (2 * j) / N) * h[v];
      const inner = p.map((x, k) => Math.max(-hi[k], Math.min(hi[k], x)));
      let n = vec3.sub(p, inner); const l = Math.hypot(n[0], n[1], n[2]);
      n = l > 1e-6 ? vec3.scale(n, 1 / l) : (() => { const z = [0, 0, 0]; z[ax] = sg; return z; })();
      grid.push(b.vert(vec3.add(inner, vec3.scale(n, r)), n, col, mat, part));
    }
    const W = N + 1;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const a = grid[j * W + i], bb = grid[j * W + i + 1], cc = grid[(j + 1) * W + i + 1], d = grid[(j + 1) * W + i];
      // keep outward winding: u × v = +ax for sg > 0
      if (sg > 0) b.quad(a, bb, cc, d); else b.quad(a, d, cc, bb);
    }
  }
  b.setMatrix(saved);
}
/** Torus around local Z (ring in the XY plane). */
function torus(b, local, R, r, seg, side, col, mat, part) {
  const saved = b.m; b.setMatrix(mul(saved, local));
  const g = [];
  for (let i = 0; i <= seg; i++) for (let j = 0; j <= side; j++) {
    const a = (i / seg) * Math.PI * 2, t = (j / side) * Math.PI * 2;
    const n = [Math.cos(a) * Math.cos(t), Math.sin(a) * Math.cos(t), Math.sin(t)];
    g.push(b.vert([Math.cos(a) * (R + r * Math.cos(t)), Math.sin(a) * (R + r * Math.cos(t)), r * Math.sin(t)], n, col, mat, part));
  }
  const W = side + 1;
  for (let i = 0; i < seg; i++) for (let j = 0; j < side; j++) b.quad(g[i * W + j], g[(i + 1) * W + j], g[(i + 1) * W + j + 1], g[i * W + j + 1]);
  b.setMatrix(saved);
}
/** Thin rounded bar from p0 to p1 (for LED strips). */
function bar(b, p0, p1, w, col, mat, part) {
  const d = vec3.sub(p1, p0), len = Math.hypot(d[0], d[1], d[2]), c = vec3.scale(vec3.add(p0, p1), 0.5);
  const yaw = Math.atan2(d[0], d[2]), pitch = -Math.asin(d[1] / (len || 1));
  rbox(b, c, [w, w, len], w * 0.45, col, mat, part, mul(RY(yaw), RX(pitch)), 2);
}

/**
 * Append the cabin to `b`. `L` = lighting state snapshot:
 * { ambient: {on, level, color, zones}, display: {on, level}, foot: bool }
 */
export function buildCabin(b, L, base = mat4.identity()) {
  const leather = [0.19, 0.195, 0.21], leatherM = { metallic: 0, rough: 0.55 };
  const seatHi = [0.3, 0.3, 0.31];
  const trim = [0.13, 0.135, 0.15], trimM = { metallic: 0.1, rough: 0.5 };
  const carpet = [0.08, 0.082, 0.09], carpetM = { metallic: 0, rough: 0.95 };
  const alu = [0.42, 0.43, 0.46], aluM = { metallic: 0.9, rough: 0.3 };
  const P = PART.INTERIOR;
  const A = L.ambient, amb = hexToRgb(A.color), ambOn = A.on && A.level > 0;
  const led = (on) => (on ? [amb, { metallic: 0, rough: 0.3, emissive: 0.5 + 1.7 * (A.level / 100) }] : [[0.16, 0.165, 0.18], { metallic: 0, rough: 0.4, emissive: 0 }]);
  const disp = L.display.on ? [[0.3, 0.55, 0.95], { metallic: 0, rough: 0.2, emissive: 0.25 + 1.0 * (L.display.level / 100) }] : [[0.02, 0.025, 0.03], { metallic: 0.2, rough: 0.1, emissive: 0 }];
  b.setMatrix(base);

  // tub, tunnel, console
  rbox(b, [0, 0.37, 0.04], [1.5, 0.06, 1.96], 0.025, carpet, carpetM, P);
  rbox(b, [0, 0.49, 0.12], [0.25, 0.2, 1.2], 0.05, trim, trimM, P);
  rbox(b, [0, 0.605, -0.24], [0.21, 0.05, 0.46], 0.022, leather, leatherM, P);          // armrest
  rbox(b, [0, 0.6, 0.3], [0.17, 0.02, 0.16], 0.008, [0.02, 0.02, 0.024], { metallic: 0.4, rough: 0.2 }, P);   // control pad
  rbox(b, [0.04, 0.625, 0.18], [0.03, 0.06, 0.03], 0.012, alu, aluM, P);                // selector
  // dashboard, top, cluster hood, screens
  rbox(b, [0, 0.69, 0.85], [1.48, 0.27, 0.38], 0.07, trim, trimM, P);
  rbox(b, [0, 0.835, 0.88], [1.46, 0.05, 0.3], 0.024, leather, leatherM, P);
  rbox(b, [0.37, 0.885, 0.78], [0.34, 0.07, 0.17], 0.03, leather, leatherM, P);
  rbox(b, [0.37, 0.866, 0.69], [0.28, 0.06, 0.012], 0.005, disp[0], disp[1], P, RX(0.25));     // cluster
  rbox(b, [0, 0.8, 0.655], [0.27, 0.15, 0.018], 0.008, disp[0], disp[1], P, RX(0.3));         // centre screen
  rbox(b, [0, 0.8, 0.665], [0.29, 0.17, 0.02], 0.01, [0.02, 0.02, 0.024], { metallic: 0.3, rough: 0.2 }, P, RX(0.3));
  for (const sx of [1, -1]) rbox(b, [sx * 0.62, 0.79, 0.655], [0.1, 0.05, 0.02], 0.012, alu, aluM, P);   // vents
  // doors + rear bulkhead
  for (const sx of [1, -1]) {
    rbox(b, [sx * 0.715, 0.6, 0.02], [0.07, 0.48, 1.62], 0.03, trim, trimM, P);
    rbox(b, [sx * 0.665, 0.66, -0.02], [0.07, 0.04, 0.55], 0.018, leather, leatherM, P);
    rbox(b, [sx * 0.677, 0.73, 0.38], [0.02, 0.025, 0.1], 0.01, alu, aluM, P);         // handle
  }
  rbox(b, [0, 0.62, -0.9], [1.46, 0.5, 0.06], 0.03, trim, trimM, P);
  // seats
  const back = RX(-0.3);
  for (const x of [0.37, -0.37]) {
    rbox(b, [x, 0.47, -0.22], [0.42, 0.1, 0.5], 0.045, leather, leatherM, P, mat4.identity(), 4);
    rbox(b, [x, 0.495, -0.21], [0.24, 0.06, 0.42], 0.03, seatHi, leatherM, P);
    for (const s of [1, -1]) rbox(b, [x + s * 0.2, 0.525, -0.22], [0.09, 0.12, 0.5], 0.044, leather, leatherM, P);
    rbox(b, [x, 0.77, -0.53], [0.42, 0.6, 0.11], 0.05, leather, leatherM, P, back, 4);
    rbox(b, [x, 0.75, -0.475], [0.22, 0.46, 0.04], 0.02, seatHi, leatherM, P, back);
    for (const s of [1, -1]) rbox(b, [x + s * 0.2, 0.75, -0.5], [0.09, 0.52, 0.15], 0.044, leather, leatherM, P, back);
    rbox(b, [x, 1.11, -0.64], [0.26, 0.15, 0.1], 0.045, leather, leatherM, P, back);
  }
  // steering wheel (driver = vehicle left = +x)
  const wheel = mul(T(0.37, 0.77, 0.47), RX(-0.38));   // ring faces the driver
  torus(b, wheel, 0.165, 0.022, 32, 8, [0.04, 0.042, 0.046], { metallic: 0, rough: 0.6 }, P);
  b.setMatrix(mul(base, wheel));
  rbox(b, [0, 0, 0.0], [0.11, 0.09, 0.05], 0.03, trim, trimM, P);
  rbox(b, [0.08, -0.02, 0], [0.16, 0.035, 0.02], 0.012, alu, aluM, P);
  rbox(b, [-0.08, -0.02, 0], [0.16, 0.035, 0.02], 0.012, alu, aluM, P);
  rbox(b, [0, -0.09, 0], [0.035, 0.14, 0.02], 0.012, alu, aluM, P);
  rbox(b, [0, 0, 0.13], [0.06, 0.06, 0.22], 0.025, trim, trimM, P);                        // column
  b.setMatrix(base);

  // ambient LED strips + footwell lamps (emissive; colour + level follow the Lighting service)
  for (const [zone, paths] of Object.entries(CABIN3D.strips)) {
    const [col, mat] = led(ambOn && A.zones[zone]);
    for (const pts of paths) for (let i = 0; i < pts.length - 1; i++) bar(b, pts[i], pts[i + 1], 0.014, col, mat, P);
  }
  const [fc, fm] = led(ambOn && A.zones.footwell);
  for (const p of CABIN3D.footLamp) rbox(b, p, [0.08, 0.012, 0.03], 0.005, fc, fm, P);
}
