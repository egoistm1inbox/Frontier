import * as T from "three";
const V = T.Vector3,
  tau = Math.PI * 2;
// Follow a continuous trail through the clear spaces between precincts. Sample
// by distance, not time, so the animal keeps its length around bends.
// Local +Z points toward the curtain wall. Each animal has its own citadel.
export const lairs = [308, 88, -132, -352].flatMap((z) =>
  [1, -1].map((side) => ({ side, z })),
);
export function reserved(x, z) {
  return lairs.some(
    (l) => x * l.side >= 308 && z >= l.z - 132 && z <= l.z + 66,
  );
}
function serpent(scene, ground, { side, z }, id) {
  const points = [],
    add = (x, y, d) => points.push(new V(side * (396 + d), y, z + x));
  // Two helical turns, then cross the buttresses and descend the inner wall.
  for (let j = 0; j <= 96; j++) {
    const a = (j * tau) / 48;
    add(26 * Math.cos(a), (j * 58) / 96, 26 * Math.sin(a));
  }
  for (const p of [
    [29, 56, 22],
    [31, 34, 46],
    [21, 9, 65],
    [20, 0, 81],
    [27, 0, 98],
    [30, 6, 112],
    [24, 20, 126],
    [10, 24, 132],
    [-23, 24, 132],
    [-47, 23, 131],
    [-65, 8, 116],
    [-80, 0, 103],
    [-99, 0, 82],
    [-85, 0, 51],
    [-101, 0, 17],
    [-80, 0, -13],
    [-94, 0, -44],
    [-70, 0, -63],
    [-36, 0, -51],
    [-4, 0, -62],
    [21, 0, -46],
    [26, 0, -21],
  ])
    add(...p);
  const spine = new T.CatmullRomCurve3(points, true);
  spine.arcLengthDivisions = 5000;
  const trail = [],
    dist = [0],
    n = Math.ceil(spine.getLength() * 2);
  for (let j = 0; j <= n; j++) {
    const p = spine.getPointAt(j / n);
    p.y = Math.max(0, p.y) + ground(p.x, p.z);
    trail.push(p);
    if (j) dist.push(dist[j - 1] + p.distanceTo(trail[j - 1]));
  }
  const total = dist[n];
  function patrol(s) {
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
  const rows = 576,
    cols = 80,
    length = 860,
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
    radii.push(r * 10);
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
      c.multiplyScalar(0.78 + 0.12 * Math.sin(k * 137.1));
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
  head.scale.setScalar(10);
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
    lower = [],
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
      if (i)
        (j >= 26 && j < 46 ? lower : faces).push(
          k,
          k - 48,
          m,
          m,
          k - 48,
          m - 48,
        );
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
  const jaw = new T.Group();
  jaw.position.set(0, -0.17, -0.42);
  head.add(jaw);
  const mandible = skull.clone();
  mandible.setIndex(lower);
  mandible.computeVertexNormals();
  const chin = new T.Mesh(mandible, skin.material);
  chin.position.copy(jaw.position).negate();
  jaw.add(chin);
  detail(0, -0.19, 0.84, 0.84, 0.095, 1.33, 0x451324);
  detail(0, -0.09, 1.24, 0.86, 0.12, 1.34, 0x892f39, jaw);
  const teeth = new T.Group();
  head.add(teeth);
  for (const side of [-1, 1]) {
    const fang = new T.Mesh(
      new T.ConeGeometry(0.089, 0.62, 16),
      new T.MeshStandardMaterial({ color: 0xf0dfb6 }),
    );
    fang.position.set(side * 0.45, -0.49, 1.6);
    fang.rotation.x = Math.PI + 0.19;
    teeth.add(fang);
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
  // A convex shield with a raised central keel and a tapered trailing tip.
  const plate = new T.BufferGeometry();
  plate.setAttribute(
    "position",
    new T.Float32BufferAttribute(
      [
        0, 0, 0.64, -0.47, 0, 0.29, -0.54, 0.01, -0.1, -0.33, 0.06, -0.42, 0,
        0.1, -0.65, 0.33, 0.06, -0.42, 0.54, 0.01, -0.1, 0.47, 0, 0.29, 0, 0.15,
        -0.14, 0, 0.13, 0.28,
      ],
      3,
    ),
  );
  plate.setIndex([
    0, 9, 1, 1, 9, 2, 2, 9, 8, 2, 8, 3, 3, 8, 4, 4, 8, 5, 5, 8, 6, 6, 8, 9, 6,
    9, 7, 7, 9, 0,
  ]);
  plate.computeVertexNormals();
  const count = 32,
    scales = new T.InstancedMesh(
      plate,
      new T.MeshStandardMaterial({ side: T.DoubleSide, roughness: 0.37 }),
      count * rows,
    );
  scales.frustumCulled = false;
  scales.instanceMatrix.setUsage(T.DynamicDrawUsage);
  scene.add(scales);
  const matrix = new T.Matrix4(),
    radial = new V(),
    cross = new V(),
    center = new V();
  for (let i = 0; i < rows; i++)
    for (let j = 0; j < count; j++) {
      const c = new T.Color().fromBufferAttribute(
        geo.attributes.color,
        i * cols + Math.floor((j * cols) / count),
      );
      scales.setColorAt(
        i * count + j,
        c
          .multiplyScalar(1.25 + 0.22 * Math.sin(j * 39 + i))
          .offsetHSL((id % 4) * 0.018, 0, 0),
      );
    }
  let s = 276 + (id * total) / 8,
    time = 0;
  // Store the actual head trail by travelled distance. Pursuit bends propagate
  // all the way to the tail, even after the animal resumes its tower patrol.
  let routeDistance = s,
    velocity = 30,
    cooldown = 0,
    hunt = 0;
  const nose = patrol(s),
    heading = patrol(s + 1)
      .sub(nose)
      .normalize();
  const history = Array.from({ length: 921 }, (_, i) => patrol(s - 920 + i));
  const origin = s;
  let last = 0;
  function sample(distance) {
    const offset = distance - origin,
      k = Math.floor(offset);
    const at = (i) => history[(i + 920) % 921];
    if (k >= last)
      return at(last)
        .clone()
        .lerp(nose, (offset - last) / Math.max(1e-6, s - origin - last));
    return at(k)
      .clone()
      .lerp(at(k + 1), offset - k);
  }
  // A moving bronze scarab in each hunting ground.
  const scarab = new T.Group();
  scene.add(scarab);
  const shell = new T.Mesh(
    sphere,
    new T.MeshStandardMaterial({
      color: 0xbf7c19,
      metalness: 0.5,
      roughness: 0.24,
    }),
  );
  shell.scale.set(2.3, 1.6, 3);
  scarab.add(shell);
  for (const t of [-1, 1]) {
    const wing = new T.Mesh(
      sphere,
      new T.MeshBasicMaterial({ color: 0xffce50 }),
    );
    wing.scale.set(2.7, 0.18, 1.45);
    wing.position.set(t * 2.7, 0.55, 0);
    scarab.add(wing);
  }
  function advance(dt, player, motion) {
    const a = time * 0.31 + id;
    const q = scarab.position;
    q.set(side * (414 + 63 * Math.sin(a)), 0, z - 77 + 31 * Math.sin(a * 2));
    q.y = ground(q.x, q.z) + 7 + 2 * Math.cos(a * 5);
    scarab.rotation.y = Math.atan2(side * Math.cos(a), Math.cos(a * 2));
    scarab.children[1].rotation.z = 0.7 * Math.sin(time * 17);
    scarab.children[2].rotation.z = -scarab.children[1].rotation.z;
    cooldown -= dt;
    const target = player && nose.distanceTo(player) < 150 ? player : q;
    const gap = nose.distanceTo(target);
    if (
      !hunt &&
      cooldown <= 0 &&
      phase < 0 &&
      gap < 155 &&
      nose.y - ground(nose.x, nose.z) < 14
    ) {
      hunt = 1;
      phase = -30;
    }
    if (hunt) {
      hunt += dt;
      const aim = target.clone().sub(nose);
      aim.y = 0;
      aim.normalize();
      const yaw = Math.atan2(heading.x, heading.z),
        delta = Math.atan2(aim.x, aim.z) - yaw;
      const turn =
        yaw +
        T.MathUtils.clamp(
          Math.atan2(Math.sin(delta), Math.cos(delta)),
          -dt * 1.55,
          dt * 1.55,
        );
      heading.set(Math.sin(turn), 0, Math.cos(turn));
      if (gap < 38 && aim.dot(heading) > 0.76) strike();
      if (phase >= 0 || hunt > 10 || gap > 195) {
        hunt = 0;
        cooldown = 13;
        let best = Infinity;
        for (let i = 0; i < n; i += 6) {
          const score = trail[i].distanceToSquared(nose);
          if (score < best) {
            best = score;
            routeDistance = dist[i];
          }
        }
      }
    }
    velocity = T.MathUtils.damp(velocity, hunt ? 52 : 30 + id * 0.95, 3, dt);
    const step = velocity * dt * motion;
    if (step < 0.00001) return;
    const old = nose.clone();
    if (hunt) {
      nose.addScaledVector(heading, step);
      nose.y = ground(nose.x, nose.z);
    } else {
      const waypoint = patrol(routeDistance + step);
      if (waypoint.distanceTo(nose) <= step * 1.05) {
        nose.copy(waypoint);
        routeDistance += step;
      } else nose.addScaledVector(waypoint.sub(nose).normalize(), step);
      heading.copy(nose).sub(old).normalize();
    }
    const moved = nose.distanceTo(old);
    if (moved < 1e-6) return;
    while (origin + last + 1 <= s + moved) {
      last++;
      history[(last + 920) % 921].lerpVectors(
        old,
        nose,
        (origin + last - s) / moved,
      );
    }
    s += moved;
  }
  const focus = new V(),
    size = new V();
  let phase = -5 - id * 2.4;
  const smooth = (t) => T.MathUtils.smoothstep(t, 0, 1);
  function strike() {
    phase = 0;
  }
  function update(dt, viewer, follow, player) {
    time += dt;
    phase += dt;
    if (phase > 6.6) phase = -12 - id * 1.4;
    // Rise, hold a loaded S curve, thrust and recoil, then uncoil into locomotion.
    const ready = smooth(phase / 2.3),
      thrust = smooth((phase - 3.7) / 0.48),
      recoil = smooth((phase - 4.22) / 0.95),
      settle = smooth((phase - 5.17) / 1.43);
    const lift = ready - 0.86 * thrust + 0.52 * recoil - 0.66 * settle;
    const extension = thrust - recoil;
    const gape = smooth((phase - 3.02) / 0.75) - smooth((phase - 4.06) / 0.22);
    jaw.rotation.x = gape * 0.74;
    teeth.scale.y = Math.max(0.001, gape);
    teeth.position.y = -0.2 * (1 - gape);
    teeth.visible = gape > 0.04;
    tongue.visible = gape < 0.1;
    advance(dt, player, 1 - ready + settle);
    focus.copy(sample(s - 8));
    focus.y += 10 + lift * 27;
    const visible =
      follow || Math.hypot(viewer.x - side * 396, viewer.z - z) < 280;
    scales.visible =
      visible && (follow || viewer.distanceToSquared(focus) < 170 ** 2);
    scarab.visible = visible;
    head.visible = skin.visible = shadow.visible = visible;
    if (!visible) return false;
    const axis = sample(s).sub(sample(s - 8));
    axis.y = 0;
    axis.normalize();
    const centers = radii.map((r, i) => {
      const distance = (i * length) / rows;
      const weight = 1 - smooth(distance / 110);
      const p = sample(s - distance - 32 * lift * weight);
      if (weight > 0 && phase >= 0) {
        p.addScaledVector(
          axis,
          weight * (18 * extension + lift * 9 * Math.sin(distance * 0.099)),
        );
        const lateral =
          weight *
          lift *
          (8 * Math.sin(distance * 0.078) + 2 * Math.sin(time * 3));
        p.x += axis.z * lateral;
        p.z -= axis.x * lateral;
        p.y +=
          lift * 46 * (1 - smooth((distance - 10) / 88)) +
          extension * 9 * Math.sin(distance * 0.056) * weight;
      }
      p.y +=
        r * 0.74 +
        (5.6 + 1.3 * Math.sin(time * 1.75)) * Math.exp((-i * i) / 640);
      return p;
    });
    head.position.copy(centers[0]);
    head.lookAt(centers[0].clone().multiplyScalar(2).sub(centers[5]));
    head.rotateX(lift * 0.34 + extension * 0.18);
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
          bump = 1,
          x = r * Math.cos(a) * bump,
          y = r * Math.max(-0.74, Math.sin(a) * 0.91) * bump;
        pos.setXYZ(
          i * cols + j,
          p.x + right.x * x + up.x * y,
          p.y + up.y * y,
          p.z + right.z * x + up.z * y,
        );
      }
      if (i < rows && scales.visible)
        for (let j = 0; j < count; j++) {
          const a = (tau * (j + 0.5 * (i % 2))) / count,
            cos = Math.cos(a),
            sin = Math.sin(a);
          radial
            .copy(right)
            .multiplyScalar(cos)
            .addScaledVector(up, sin / 0.91)
            .normalize();
          cross.crossVectors(radial, dir).normalize();
          center
            .copy(p)
            .addScaledVector(right, cos * r)
            .addScaledVector(up, Math.max(-0.74, sin * 0.91) * r)
            .addScaledVector(radial, 0.016);
          matrix
            .makeBasis(cross, radial, dir)
            .scale(
              size.set(
                ((tau * r) / count) * 1.15,
                Math.min(2, r * 0.19),
                (length / rows) * 1.24,
              ),
            )
            .setPosition(center);
          scales.setMatrixAt(i * count + j, matrix);
        }
      for (let j = -1; j <= 1; j++) {
        const x = p.x + right.x * j * r * 1.18,
          z = p.z + right.z * j * r * 1.18;
        shadePos.setXYZ(i * 3 + j + 1, x, ground(x, z) + 0.035, z);
      }
    }
    if (scales.visible) scales.instanceMatrix.needsUpdate = true;
    pos.needsUpdate = shadePos.needsUpdate = true;
    geo.computeVertexNormals();
    return true;
  }
  return { update, focus, strike };
}

export function serpents(scene, ground) {
  const animals = lairs.map((l, i) => serpent(scene, ground, l, i));
  let selected = 0;
  return {
    strike() {
      animals[selected].strike();
    },
    next() {
      selected = (selected + 1) % animals.length;
    },
    get number() {
      return selected + 1;
    },
    get focus() {
      return animals[selected].focus;
    },
    update(dt, viewer, follow, player) {
      let changed = false;
      animals.forEach((a, i) => {
        if (a.update(dt, viewer, follow && i === selected, player))
          changed = true;
      });
      return changed;
    },
  };
}
