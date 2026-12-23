import * as T from "three";
// Each scale has its own rim and raised keel, in fractional spine coordinates.
export function skin(parent, end, rows, profile) {
  const g = new T.BufferGeometry(),
    indices = [],
    colors = [],
    coords = [];
  function point(s, a, h, c) {
    const i = coords.length;
    coords.push([s, Math.sin(a) * h, Math.cos(a) * h]);
    colors.push(c.r, c.g, c.b);
    return i;
  }
  const pitch = end / rows,
    step = Math.PI / 12;
  for (let i = 0; i <= rows; i++)
    for (let j = 0; j < 24; j++) {
      const k = point(i * pitch, j * step, 1, new T.Color(0x193628)),
        l = i * 24 + ((j + 1) % 24);
      if (i) indices.push(k, l, k - 24, l, l - 24, k - 24);
    }
  for (let i = 0; i < rows; i++)
    for (let j = -10; j <= 10; j++) {
      const a = j * step,
        s = (i + 0.25 + 0.5 * (j & 1)) * pitch;
      const band = Math.cos(
        i * 0.335 + Math.abs(j) * 0.59 + 0.58 * Math.sin(i * 0.17),
      );
      const c = new T.Color(
        profile
          ? 0x668a38
          : band > 0.48
            ? 0x20543c
            : band > 0.12
              ? 0x548439
              : 0x95b747,
      );
      if (Math.abs(j) > 6)
        c.lerp(new T.Color(0xe6db94), (Math.abs(j) - 6) * 0.22);
      c.multiplyScalar(0.7 + Math.random() * 0.52);
      const k = point(s, a, 1.103, c.clone().multiplyScalar(1.24));
      for (const [u, v, h] of [
        [-0.7, 0, 1.01],
        [-0.33, -0.51, 1.012],
        [0.19, -0.56, 1.024],
        [0.58, -0.32, 1.06],
        [0.83, 0, 1.085],
        [0.58, 0.32, 1.06],
        [0.19, 0.56, 1.024],
        [-0.33, 0.51, 1.012],
      ])
        point(
          Math.min(end, Math.max(0, s + u * pitch)),
          a + step * v,
          h,
          c.clone().multiplyScalar(0.73),
        );
      for (let b = 0; b < 8; b++)
        indices.push(k, k + 1 + b, k + 1 + ((b + 1) % 8));
    }
  // Broad ventral shields, rather than another row of dorsal scales.
  for (let i = 0; i < rows; i++)
    for (let j = -3; j <= 3; j++) {
      const c = new T.Color(0xe2d28b),
        a = Math.PI + j * 0.173;
      const k = point((i + 0.03) * pitch, a, 1.016, c);
      point((i + 0.99) * pitch, a, 1.045, c);
      if (j > -3) indices.push(k, k - 1, k - 2, k, k + 1, k - 1);
    }
  const pos = new T.Float32BufferAttribute(
    new Float32Array(coords.length * 3),
    3,
  );
  g.setIndex(indices);
  g.setAttribute("position", pos);
  g.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  const mesh = new T.Mesh(
    g,
    new T.MeshStandardMaterial({
      vertexColors: true,
      side: T.DoubleSide,
      roughness: 0.49,
      flatShading: true,
    }),
  );
  mesh.castShadow = true;
  mesh.frustumCulled = false;
  parent.add(mesh);
  if (profile) {
    coords.forEach(([s, x, y], k) => {
      const i = Math.min(end - 1, Math.floor(s)),
        a = profile[i],
        b = profile[i + 1],
        v = (j) => a[j] + (b[j] - a[j]) * (s - i);
      pos.setXYZ(k, x * v(1), v(3) + y * v(2), v(0));
    });
    return;
  }
  const frames = Array.from({ length: end + 1 }, () => [
    new T.Vector3(),
    new T.Vector3(),
  ]);
  const tangent = new T.Vector3(),
    up = new T.Vector3(0, 1, 0);
  return (pts, radius) => {
    frames.forEach(([right, normal], i) => {
      tangent
        .subVectors(pts[Math.max(i - 1, 0)], pts[Math.min(i + 1, end)])
        .normalize();
      right.crossVectors(up, tangent).setLength(radius(i));
      normal.crossVectors(tangent, right).multiplyScalar(0.88);
    });
    coords.forEach(([s, x, y], k) => {
      const i = Math.min(end - 1, Math.floor(s)),
        f = s - i,
        [a, b] = frames[i],
        [c, d] = frames[i + 1],
        p = pts[i],
        q = pts[i + 1];
      pos.setXYZ(
        k,
        (p.x + a.x * x + b.x * y) * (1 - f) + (q.x + c.x * x + d.x * y) * f,
        (p.y + a.y * x + b.y * y) * (1 - f) + (q.y + c.y * x + d.y * y) * f,
        (p.z + a.z * x + b.z * y) * (1 - f) + (q.z + c.z * x + d.z * y) * f,
      );
    });
    pos.needsUpdate = true;
  };
}
