import * as T from "three";
// Local model units: the claws span 0.353 from heel to tip.
export function car(parent, color) {
  const root = new T.Group();
  parent.add(root);
  function part(geometry, paint, x, y, z) {
    const m = new T.Mesh(
      geometry,
      new T.MeshStandardMaterial({ color: paint, roughness: 0.48 }),
    );
    m.position.set(x, y, z);
    m.castShadow = true;
    root.add(m);
    return m;
  }
  function box(x, y, z, w, h, d, c) {
    return part(new T.BoxGeometry(w, h, d), c, x, y, z);
  }
  const glass = 0x153044;
  box(0, 0.045, 0, 0.346, 0.048, 0.145, color);
  box(0, 0.024, 0, 0.352, 0.014, 0.15, 0x212630);
  box(0.014, 0.087, 0, 0.184, 0.046, 0.13, glass);
  box(0.014, 0.112, 0, 0.166, 0.009, 0.135, color);
  for (const s of [-1, 1]) {
    box(0.018, 0.088, s * 0.066, 0.009, 0.042, 0.004, color);
    box(-0.174, 0.052, s * 0.049, 0.006, 0.018, 0.037, 0xfff8bb);
    box(0.174, 0.052, s * 0.049, 0.006, 0.018, 0.037, 0xf53722);
    for (const x of [-0.11, 0.11]) {
      part(
        new T.CylinderGeometry(0.033, 0.033, 0.024, 14),
        0x16171a,
        x,
        0.033,
        s * 0.072,
      ).rotation.x = Math.PI / 2;
      part(
        new T.CylinderGeometry(0.017, 0.017, 0.026, 8),
        0xabbac3,
        x,
        0.033,
        s * 0.072,
      ).rotation.x = Math.PI / 2;
    }
  }
  return root;
}
export function traffic(body) {
  const cars = [0xffb000, 0x16a6dd, 0xed4930].map((c) => car(body, c));
  const paint = cars[0].children.map((m) => m.material.color.clone());
  const heat = new T.PointLight(0xff5500, 0, 1.2);
  body.add(heat);
  return (mode, t, ease, lock, fire) => {
    const chase = mode === 9,
      phase = (t * Math.PI) / 3;
    // Follow the same road at two different points. Orient each vehicle
    // from its own velocity, then convert the lead point to hip space.
    const speed = 2.36,
      lateral = (u) => 0.76 * Math.sin((u * Math.PI) / 3);
    const heading = (u) =>
      Math.atan2(((0.76 * Math.PI) / 3) * Math.cos((u * Math.PI) / 3), speed);
    const turn = chase ? heading(t) : lock ? 0.19 * Math.sin(phase - 0.45) : 0;
    body.rotation.y = turn;
    body.position.set(
      -1.26 + 1.43 * 0.82 * (1 - Math.cos(turn)),
      0.014,
      1.43 * 0.82 * Math.sin(turn),
    );
    const target = cars[0];
    const damage = lock
      ? ease(mode === 8 ? 3.98 : 3.25, mode === 8 ? 4.92 : 4.49)
      : 0;
    target.children.forEach((m, i) =>
      m.material.color.copy(paint[i]).multiplyScalar(1 - 0.81 * damage),
    );
    heat.intensity = lock ? fire * 0.6 : 0;
    cars.forEach((car, i) => {
      car.visible = mode === 10 || (!i && (lock || mode === 11));
      if (!car.visible) return;
      car.rotation.set(0, 0, 0);
      car.scale.setScalar(1);
      if (lock) {
        let dx, dz, angle;
        if (chase) {
          const lead = 0.88 + 0.148 * Math.cos(phase);
          dx = -speed * lead;
          dz = lateral(t + lead) - lateral(t);
          angle = heading(t + lead);
        } else {
          dx = -2.09 + 0.23 * Math.cos(phase);
          dz = 1.02 * Math.sin(phase);
          angle = Math.atan2(1.02 * Math.cos(phase), 0.23 * Math.sin(phase));
        }
        car.position.set(
          0.82 + dx * Math.cos(turn) - dz * Math.sin(turn),
          -0.009,
          dx * Math.sin(turn) + dz * Math.cos(turn),
        );
        car.rotation.y = angle - turn;
        car.scale.y = 1 - 0.42 * damage;
        heat.position.copy(car.position);
        heat.position.y = 0.18;
      }
      if (mode === 10) {
        const a = (i - 1) * 0.34,
          r = 1.08;
        const dt = Math.max(0, t - [1.55, 1.63, 1.71][i]);
        car.position.set(
          1 + r * Math.cos(a) - dt * Math.sin(a) * 2.6,
          -0.009 + Math.abs(Math.sin(dt * 5)) * Math.max(0, 0.64 - dt * 0.56),
          r * Math.sin(a) + dt * 2.6,
        );
        car.rotation.set(dt * 7, -a + dt * 3, dt * 4);
      }
      if (mode === 11) {
        const hit = ease(1.55, 1.65);
        car.position.set(0.39, -0.009, 0.35);
        car.scale.set(1 + 0.08 * hit, 1 - 0.84 * hit, 1 + 0.14 * hit);
      }
    });
    return {
      target: target.position,
      roadX: speed * t * 1.43,
      roadZ: -lateral(t) * 1.43,
    };
  };
}
