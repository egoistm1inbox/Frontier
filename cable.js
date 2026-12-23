import * as T from "three";
// Pinned Verlet chain. Optional guides provide bending memory for hydraulic hoses.
export function cable(scene, radius, color) {
  const n = 20,
    points = Array.from({ length: n + 1 }, () => new T.Vector3()),
    old = points.map((p) => p.clone()),
    delta = new T.Vector3();
  const mesh = new T.Mesh(
    new T.BufferGeometry(),
    new T.MeshStandardMaterial({ color, roughness: 0.57 }),
  );
  scene.add(mesh);
  mesh.castShadow = true;
  let initialized = false;
  return (a, b, length, dt, guides, reset, visible = true) => {
    mesh.visible = visible;
    if (!visible) return;
    if (
      initialized &&
      !reset &&
      dt === 0 &&
      points[0].equals(a) &&
      points[n].equals(b)
    )
      return;
    const steps = Math.max(1, Math.ceil(dt * 120)),
      h = dt / steps;
    if (!initialized || reset) {
      points.forEach((p, i) => {
        if (guides) p.copy(guides[i]);
        else p.lerpVectors(a, b, i / n);
        old[i].copy(p);
      });
      initialized = true;
    }
    for (let step = 0; step < steps; step++) {
      for (let i = 1; i < n; i++) {
        const p = points[i];
        delta
          .subVectors(p, old[i])
          .multiplyScalar(Math.exp(-h * (guides ? 15 : 4)));
        old[i].copy(p);
        p.add(delta);
        p.y -= 9.81 * h * h;
        if (guides) p.lerp(guides[i], Math.min(1, 690 * h * h));
      }
      for (let pass = 0; pass < 24; pass++) {
        points[0].copy(a);
        points[n].copy(b);
        for (let j = 0; j < n; j++) {
          const i = pass % 2 ? n - j - 1 : j,
            p = points[i],
            q = points[i + 1];
          delta.subVectors(q, p);
          const rest = guides
            ? guides[i].distanceTo(guides[i + 1])
            : length / n;
          delta.multiplyScalar(
            (1 - rest / Math.max(0.00001, delta.length())) *
              (i === 0 || i === n - 1 ? 1 : 0.5),
          );
          if (i) p.add(delta);
          if (i < n - 1) q.sub(delta);
          if (!guides) q.y = Math.max(radius, q.y);
        }
      }
    }
    mesh.geometry.dispose();
    mesh.geometry = new T.TubeGeometry(
      new T.CatmullRomCurve3(points),
      36,
      radius,
      7,
      false,
    );
  };
}
