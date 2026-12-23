// Phase poses derived from side-view silhouettes. Angles in degrees, clearance
// measured from the lowest part of the sole, not the ankle joint.
// phase, hock inclination from vertical, claw pitch, clearance, swing progress
const walk = [
  [0, 40, 0, 0, 0],
  [0.09, 34, 0, 0, 0],
  [0.3, 25, 0, 0, 0],
  [0.46, 14, 0, 0, 0],
  [0.53, 9, 6, 0, 0],
  [0.59, 7, 21, 0, 0],
  [0.64, 8, 34, 0.019, 0.018],
  [0.705, 16, 49, 0.048, 0.124],
  [0.77, 29, 42, 0.072, 0.37],
  [0.835, 43, 21, 0.069, 0.68],
  [0.9, 49, 3, 0.049, 0.91],
  [0.957, 45, -4, 0.017, 0.986],
  [1, 40, 0, 0, 1],
];
const sprint = [
  [0.0, 46.0, 0.0, 0.0, 0.0],
  [0.08, 36.0, 0.0, 0.0, 0.0],
  [0.17, 22.0, 0.0, 0.0, 0.0],
  [0.26, 5.0, 6.21, 0.0, 0.0],
  [0.34, -12.0, 22.77, 0.0, 0.0],
  [0.415, -20.0, 36.57, 0.029, 0.012],
  [0.49, -16.0, 46.23, 0.0524, 0.062],
  [0.56, -1.0, 53.13, 0.0626, 0.165],
  [0.65, 24.0, 49.68, 0.0672, 0.376],
  [0.74, 46.0, 33.12, 0.069, 0.64],
  [0.83, 60.0, 13.11, 0.0566, 0.854],
  [0.905, 57.0, -1.38, 0.034, 0.973],
  [0.96, 51.0, -4.14, 0.0106, 0.998],
  [1.0, 46.0, 0.0, 0.0, 1.0],
];
// time, haunch height offset, fore/aft, chest pitch, head pitch, yaw, jaw
// Last channel: neck rotation relative to the torso.
const call = [
  [0, 0, 0, 0, 0, 0, -15, 0],
  [0.61, -0.044, 0.047, 4, 10, 3, -16, 6],
  [1.02, -0.058, 0.068, 5, 4, 4, -10, 5],
  [1.33, -0.024, -0.012, -1, -5, 2, 12, -5],
  [1.68, 0.012, -0.046, -5, -14, -2, 24, -12],
  [2.26, 0.019, -0.041, -6, -18, -5, 21, -13],
  [2.96, 0.003, -0.065, -4, -12, -4, 23, -9],
  [3.58, -0.016, -0.094, 0, -4, 1, 18, -4],
  [4.04, -0.024, -0.075, 2, 2, 3, 6, 1],
  [4.39, -0.019, -0.033, 2, 6, 3, -12, 3],
  [4.95, 0.002, 0.012, -1, -3, 1, -16, -1],
  [6, 0, 0, 0, 0, 0, -15, 0],
];
const bite = [
  [0, 0, 0, 0, 0, 0, -15, 0],
  [0.64, -0.018, 0.03, 1, 4, -4, -21, 1],
  [1.08, -0.052, 0.088, -3, -7, -2, -9, -7],
  [1.35, -0.046, 0.064, -4, -14, 0, 16, -8],
  [1.56, -0.058, -0.112, 4, -5, 0, 22, 6],
  [1.69, -0.072, -0.151, 7, 10, 0, -21, 9],
  [1.77, -0.063, -0.136, 6, 8, 0, -20, 8],
  [2.19, -0.061, -0.133, 6, 9, 0, -21, 8],
  [2.74, -0.033, 0.036, -2, -6, 6, -21, -5],
  [3.2, -0.015, 0.047, -3, -8, 7, -15, -6],
  [3.65, -0.029, -0.024, 3, 6, 2, 3, 4],
  [4.18, -0.021, -0.012, 2, 4, -2, -13, 2],
  [5, 0.006, 0.009, -1, -2, -1, -21, -1],
  [6, 0, 0, 0, 0, 0, -15, 0],
];
// Cubic Hermite interpolation with monotone tangents prevents undershoot
// below the ground at the start/end of stance.
function pose(keys, time) {
  let i = 0;
  while (i < keys.length - 2 && time > keys[i + 1][0]) i++;
  const a = keys[i],
    b = keys[i + 1],
    dt = b[0] - a[0],
    u = (time - a[0]) / dt;
  return a.slice(1).map((val, j) => {
    const k = j + 1;
    function tangent(i) {
      if (i === 0 || i === keys.length - 1) return 0;
      const p = keys[i - 1],
        q = keys[i],
        r = keys[i + 1];
      const l = (q[k] - p[k]) / (q[0] - p[0]),
        h = (r[k] - q[k]) / (r[0] - q[0]);
      return l * h <= 0 ? 0 : (2 * l * h) / (l + h);
    }
    return (
      val +
      (b[k] - val) * u * u * (3 - 2 * u) +
      dt * u * (1 - u) * ((1 - u) * tangent(i) - u * tangent(i + 1))
    );
  });
}
const rad = Math.PI / 180;
export function footPose(q, fast) {
  const [hock, toe, clearance, progress] = pose(fast ? sprint : walk, q);
  return { ankleAngle: hock * rad, toe: toe * rad, clearance, progress };
}
export function actionPose(time, biting) {
  const [bob, heave, chest, pitch, yaw, gape, neck] = pose(
    biting ? bite : call,
    time,
  );
  return {
    bob,
    heave,
    neck: neck * rad,
    chest: chest * rad,
    pitch: pitch * rad,
    yaw: yaw * rad,
    gape: gape * rad,
  };
}
