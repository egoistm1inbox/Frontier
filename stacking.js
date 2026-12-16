// Fit a rigid, rotated storey inside its allocated bay. The bounding prism
// includes the eaves, AC, balcony rail, and rooftop fixtures.
export function fitStorey(w, roll, yaw, dx, dz) {
  const half = Math.max(w / 2 + 0.39, !roll && w < 5.3 ? w / 2 + 0.86 : 0);
  const slide = -5.6 * Math.sin(roll);
  const span = half * Math.cos(roll) + Math.abs(slide) / 2;
  const clamp = (v, b) => Math.min(b, Math.max(-b, v));
  for (let n = 0; n < 24; n++, yaw *= 0.8) {
    const c = Math.cos(yaw),
      s = Math.sin(yaw);
    const rx = span * c + 3.68 * Math.abs(s),
      rz = span * Math.abs(s) + 3.68 * c;
    if (rx > 3.565 || rz > 3.92) continue;
    const mx = (slide * c) / 2 + 0.68 * s,
      mz = 0.68 * c - (slide * s) / 2;
    return {
      yaw,
      x: clamp(dx + mx, 3.565 - rx) - mx,
      z: 0.68 + clamp(dz + mz - 0.68, 3.92 - rz) - mz,
    };
  }
  throw Error("Storey exceeds reserved bay");
}
