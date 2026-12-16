import * as T from "three";
const V = T.Vector3,
  tau = Math.PI * 2;
// Follow a continuous trail through the clear spaces between precincts. Sample
// by distance, not time, so the animal keeps its length around bends.
export function serpent(scene, ground) {
  const points = [];
  const route = [
    [22, 506],
    [198, 506],
    [198, 242],
    [66, 242],
    [66, -66],
    [-66, -66],
    [-66, 154],
    [-198, 154],
    [-198, 374],
    [-66, 374],
    [-66, 506],
  ];
  // Round each right angle with a tangent quadratic arc.
  for (let i = 0; i < route.length; i++) {
    const at = (k) => new V(route[k][0], 0, route[k][1]);
    const p = at(i),
      a = p.clone(),
      b = p.clone();
    a.addScaledVector(
      at((i + route.length - 1) % route.length)
        .sub(p)
        .normalize(),
      6,
    );
    b.addScaledVector(
      at((i + 1) % route.length)
        .sub(p)
        .normalize(),
      6,
    );
    points.push(...new T.QuadraticBezierCurve3(a, p, b).getPoints(9));
  }
  const spine = new T.CatmullRomCurve3(points, true);
  spine.arcLengthDivisions = 9000;
  const trail = [],
    dist = [0],
    n = Math.ceil(spine.getLength() * 5),
    cycles = Math.round(spine.getLength() / 19);
  for (let j = 0; j <= n; j++) {
    const u = j / n,
      p = spine.getPointAt(u),
      d = spine.getTangentAt(u),
      sway =
        2.25 * Math.sin(tau * u * cycles) +
        0.38 * Math.sin(tau * u * cycles * 2);
    p.x += d.z * sway;
    p.z -= d.x * sway;
    p.y = ground(p.x, p.z);
    trail.push(p);
    if (j) dist.push(dist[j - 1] + p.distanceTo(trail[j - 1]));
  }
  const total = dist[n];
  function sample(s) {
    s = ((s % total) + total) % total;
    let a = 0,
      b = n;
    while (b - a > 1) {
      const mid = (a + b) >> 1;
      if (dist[mid] <= s) a = mid;
      else b = mid;
    }
    return trail[a].clone().lerp(trail[b], (s - dist[a]) / (dist[b] - dist[a]));
  }
  const rows = 288,
    cols = 80,
    length = 43,
    geo = new T.BufferGeometry(),
    pos = new T.BufferAttribute(new Float32Array((rows + 1) * cols * 3), 3),
    colors = [],
    indices = [],
    radii = [];
  // Staggered, raised scale ridges with irregular dark saddles and a pale belly.
  for (let i = 0; i <= rows; i++) {
    const f = i / rows,
      r =
        (0.54 + 0.74 * (1 - Math.exp(-f * 13))) * (1 - 0.99 * Math.pow(f, 3.4));
    radii.push(r);
    for (let j = 0; j < cols; j++) {
      const a = (tau * j) / cols,
        k = i * cols + j,
        side = Math.cos(a),
        up = Math.sin(a),
        band = Math.sin(
          i * 0.265 +
            Math.sin(i * 0.067) +
            0.94 * Math.sin(5 * a) +
            0.34 * Math.cos(9 * a),
        );
      const c = new T.Color(
        up < -0.53
          ? 0xc7a36b
          : band > 0.28
            ? 0x35291c
            : band > 0.04
              ? 0xd6a458
              : up > 0.4
                ? 0x62602f
                : 0x93713a,
      );
      c.multiplyScalar(
        (0.83 + 0.14 * Math.sin(k * 137.1)) *
          (i % 3 === 0 || (j + (Math.floor(i / 3) % 2) * 2) % 4 === 0
            ? 0.68
            : 1.16),
      );
      colors.push(...c.toArray());
      if (i < rows) {
        const m = i * cols + ((j + 1) % cols);
        indices.push(k, k + cols, m, m, k + cols, m + cols);
      }
    }
  }
  geo.setAttribute("position", pos);
  geo.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  const skin = new T.Mesh(
    geo,
    new T.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.46,
      side: T.DoubleSide,
    }),
  );
  skin.frustumCulled = false;
  skin.receiveShadow = true;
  scene.add(skin);
  const head = new T.Group();
  scene.add(head);
  // Sculpt the skull from transverse contours: nape, expanded cheek, brow, snout.
  const profile = [
    [-1, 0.43, 0.36],
    [-0.5, 0.68, 0.55],
    [0, 1.07, 0.73],
    [0.45, 1.09, 0.71],
    [0.94, 0.94, 0.64],
    [1.5, 0.76, 0.51],
    [1.93, 0.61, 0.38],
    [2.14, 0.43, 0.26],
    [2.23, 0.03, 0.03],
  ];
  const skull = new T.BufferGeometry(),
    verts = [],
    faces = [],
    tints = [];
  profile.forEach(([z, w, h], i) => {
    for (let j = 0; j < 48; j++) {
      const a = (j * tau) / 48,
        x = Math.cos(a),
        y = Math.sin(a),
        k = i * 48 + j,
        m = i * 48 + ((j + 1) % 48);
      verts.push(w * x, h * y - 0.08 * z, z);
      const c = new T.Color(
        y < -0.39
          ? 0xd6b67d
          : y < -0.23
            ? 0x241c16
            : Math.abs(x) > 0.9 && i < 5
              ? 0x392819
              : 0x807139,
      );
      tints.push(
        ...c.multiplyScalar(0.88 + 0.12 * Math.sin(12 * a + i)).toArray(),
      );
      if (i) faces.push(k, k - 48, m, m, k - 48, m - 48);
    }
  });
  skull.setIndex(faces);
  skull.setAttribute("position", new T.Float32BufferAttribute(verts, 3));
  skull.setAttribute("color", new T.Float32BufferAttribute(tints, 3));
  skull.computeVertexNormals();
  head.add(new T.Mesh(skull, skin.material));
  const sphere = new T.SphereGeometry(1, 20, 14);
  function detail(x, y, z, w, h, d, color, parent = head) {
    const mesh = new T.Mesh(
      sphere,
      new T.MeshStandardMaterial({ color, roughness: 0.29 }),
    );
    mesh.position.set(x, y, z);
    mesh.scale.set(w, h, d);
    parent.add(mesh);
    return mesh;
  }
  const tongue = new T.Group();
  tongue.position.set(0, -0.29, 2.11);
  head.add(tongue);
  detail(0, 0, 0.5, 0.044, 0.034, 0.63, 0x862937, tongue);
  for (const t of [-1, 1]) {
    detail(t * 0.85, 0.21, 0.98, 0.19, 0.18, 0.215, 0x2b1c0e);
    detail(t * 0.96, 0.23, 1.04, 0.113, 0.15, 0.159, 0xf7a423);
    detail(t * 1.05, 0.24, 1.09, 0.038, 0.132, 0.037, 0x100e0c);
    detail(t * 1.064, 0.31, 1.11, 0.022, 0.022, 0.022, 0xffffff);
    detail(t * 0.74, 0.4, 0.93, 0.16, 0.09, 0.52, 0x716637).rotation.y =
      -t * 0.31;
    detail(t * 0.41, 0.079, 1.96, 0.071, 0.05, 0.1, 0x241c16);
    detail(t * 0.139, 0, 1.37, 0.028, 0.021, 0.4, 0x862937, tongue).rotation.y =
      t * 0.38;
  }
  // A low, soft-edged contact strip under the belly keeps it grounded without
  // recalculating the whole city's shadow atlas each frame.
  const shadeGeo = new T.BufferGeometry(),
    shadePos = new T.BufferAttribute(new Float32Array((rows + 1) * 9), 3),
    shadeIndices = [];
  for (let j = 0; j < rows; j++) {
    const k = j * 3;
    shadeIndices.push(
      k,
      k + 1,
      k + 3,
      k + 1,
      k + 4,
      k + 3,
      k + 1,
      k + 2,
      k + 4,
      k + 2,
      k + 5,
      k + 4,
    );
  }
  shadeGeo.setAttribute("position", shadePos);
  shadeGeo.setIndex(shadeIndices);
  const shadow = new T.Mesh(
    shadeGeo,
    new T.MeshBasicMaterial({
      color: 0x201805,
      transparent: true,
      opacity: 0.41,
      side: T.DoubleSide,
      depthWrite: false,
    }),
  );
  shadow.frustumCulled = false;
  scene.add(shadow);
  let s = total - 24,
    time = 0;
  const focus = new V();
  function update(dt, viewer, follow) {
    time += dt;
    s += dt * (4.3 + 0.73 * Math.sin(time * 0.69));
    focus.copy(sample(s - 4));
    focus.y += 1;
    const visible = follow || viewer.distanceToSquared(focus) < 145 ** 2;
    head.visible = skin.visible = shadow.visible = visible;
    if (!visible) return false;
    const centers = radii.map((r, i) => {
      const p = sample(s - (i * length) / rows);
      p.y +=
        r * 0.74 +
        (0.56 + 0.13 * Math.sin(time * 1.75)) * Math.exp((-i * i) / 640);
      return p;
    });
    head.position.copy(centers[0]);
    head.lookAt(centers[0].clone().multiplyScalar(2).sub(centers[5]));
    tongue.scale.z =
      Math.max(0.001, Math.sin(time * 3.8) ** 9) *
      (0.84 + 0.14 * Math.sin(time * 34));
    tongue.rotation.x = 0.14 * Math.sin(time * 32);
    for (let i = 0; i <= rows; i++) {
      const p = centers[i],
        dir = centers[Math.max(0, i - 1)]
          .clone()
          .sub(centers[Math.min(rows, i + 1)])
          .normalize(),
        right = new V(dir.z, 0, -dir.x).normalize(),
        up = dir.clone().cross(right),
        r = radii[i];
      for (let j = 0; j < cols; j++) {
        const a = (j * tau) / cols,
          bump = i % 3 && (j + (Math.floor(i / 3) % 2) * 2) % 4 ? 1.024 : 1,
          x = r * Math.cos(a) * bump,
          y = r * Math.max(-0.74, Math.sin(a) * 0.91) * bump;
        pos.setXYZ(
          i * cols + j,
          p.x + right.x * x + up.x * y,
          p.y + up.y * y,
          p.z + right.z * x + up.z * y,
        );
      }
      for (let j = -1; j <= 1; j++) {
        const x = p.x + right.x * j * r * 1.18,
          z = p.z + right.z * j * r * 1.18;
        shadePos.setXYZ(i * 3 + j + 1, x, ground(x, z) + 0.035, z);
      }
    }
    pos.needsUpdate = shadePos.needsUpdate = true;
    geo.computeVertexNormals();
    return true;
  }
  return { update, focus };
}
