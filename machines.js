import * as T from "three";
export const pads = [
  [14, 0],
  [51, 65],
  [48, -70],
  [89, 25],
];
export function machinery(scene) {
  const updates = [],
    box = new T.BoxGeometry(),
    round = new T.CylinderGeometry(0.5, 0.5, 1, 16),
    materials = new Map();
  const gold = 0xf89119,
    dark = 0x232731,
    steel = 0x798184,
    red = 0xaa3922;
  function add(parent, x, y, z, w, h, d, c, geo = box) {
    if (w && !materials.has(c))
      materials.set(c, new T.MeshStandardMaterial({ color: c }));
    const o = w ? new T.Mesh(geo, materials.get(c)) : new T.Group();
    o.position.set(x, y, z);
    if (w) o.scale.set(w, h, d);
    parent.add(o);
    return o;
  }
  const disk = (p, x, y, z, w, h, c) => add(p, x, y, z, w, h, w, c, round);
  const ease = (t) =>
    0.5 - 0.5 * Math.cos(Math.PI * T.MathUtils.clamp(t, 0, 1));
  const guard = new T.TorusGeometry(1.61, 0.076, 6, 36),
    finish = new T.MeshStandardMaterial({ roughness: 0.56, metalness: 0.32 });
  pads.forEach(([x, z], i) => {
    const base = add(scene, x, 0, z),
      arm = add(base, 0, 0, 0);
    disk(base, 0, 0.6, 0, 5, 1.2, dark);
    disk(base, 0, 4, 0, 1.25, 6, dark);
    disk(base, 0, 7, 0, 3.6, 0.8, dark);
    add(arm, 0, 12, 0, 2.6, 10, 2.6, gold);
    add(arm, 0, 13, 1, 2, 1.6, 12, gold);
    add(arm, 0, 13, 7, 1.4, 1, 5, dark);
    add(arm, 0, 13, 9, 2, 1.6, 1.5, gold);
    for (const t of [-1, 1]) {
      add(arm, t * 0.8, 14.9, 4.5, 0.07, 0.07, 9.7, dark).rotation.x = 0.39;
      add(arm, t * 0.87, 13, -4, 1.6, 3, 2, dark);
      for (let j = 0; j < 6; j++)
        add(
          base,
          t * 1.2,
          2 + j * 0.7,
          1.42,
          0.36,
          0.29,
          0.06,
          0xffffff,
        ).rotation.z = 0.5;
    }
    const line = disk(arm, 0, 8, 9, 0.13, 9, dark),
      mag = add(arm, 0, 0, 9);
    disk(mag, 0, 0, 0, 3.6, 1, gold);
    disk(mag, 0, -0.5, 0, 3.8, 0.24, dark);
    disk(mag, 0, 0.65, 0, 1.5, 0.5, steel);
    for (let j = 0; j < 12; j++) {
      const p = add(mag, 0, 0, 0);
      p.rotation.y = (j * Math.PI) / 6;
      add(p, 0, 0, 1.78, 0.34, 0.94, 0.09, dark).rotation.z = 0.3;
    }
    const truck = add(base, -9, 0, 0);
    add(truck, 0, 1.4, 1, 4, 0.6, 10, dark);
    add(truck, 0, 2.9, 4.7, 4, 3, 3, red);
    add(truck, 0, 3.5, 4.8, 4.1, 1.2, 3, dark);
    for (const t of [-1, 1]) {
      add(truck, t * 2, 2.3, -0.5, 0.2, 1.5, 7, gold);
      for (const a of [-2, 0, 5])
        disk(truck, t * 2, 1, a, 2, 0.7, dark).rotation.z = Math.PI / 2;
    }
    const load = add(base, 0, 0, 0);
    for (let j = 0; j < 52; j++) {
      const p = j < 10 ? load : base;
      add(
        p,
        Math.sin(j) * 1.2,
        p === load ? -0.9 : 1 + Math.sin(j * 3) * 0.7,
        p === load ? Math.cos(j) : 9 + Math.cos(j) * 1.8,
        1.9,
        0.52,
        0.85,
        [steel, red, dark][j % 3],
      ).rotation.set(j, 0.7 * j, j * 0.25);
    }
    const drone = add(base, 0, 0, 0),
      rotors = [],
      trash = [];
    add(drone, 0, 0, 0, 4, 1, 3, gold);
    add(drone, 0, -1, 0, 3.5, 1.3, 2.6, dark);
    for (const a of [-1, 1])
      for (const b of [-1, 1]) {
        add(drone, a * 2, 0, b * 1.6, 2, 0.4, 0.55, steel);
        disk(drone, a * 3, 0, b * 1.6, 1, 0.8, dark);
        rotors.push(add(drone, a * 3, 0.52, b * 1.6, 3.1, 0.08, 0.24, dark));
      }
    for (let j = 0; j < 16; j++)
      trash.push(
        add(
          base,
          0,
          0,
          0,
          0.5 + (j % 3) * 0.45,
          0.48,
          0.7,
          [red, steel, dark, gold][j % 4],
        ),
      );
    // Slewing bearing, open mast and maintenance platform.
    for (let j = 0; j < 16; j++) {
      const a = (j * Math.PI) / 8;
      disk(
        base,
        2.16 * Math.cos(a),
        1.27,
        2.16 * Math.sin(a),
        0.21,
        0.2,
        steel,
      );
    }
    for (const h of [1.5, 6.55, 7.46]) disk(base, 0, h, 0, 3.48, 0.17, steel);
    for (const t of [-1, 1]) {
      for (const u of [-1, 1]) {
        add(base, t * 1.18, 4, u * 1.18, 0.41, 5.6, 0.41, gold);
        add(base, 0, 4, u * 1.18, 0.2, 5.43, 0.18, gold).rotation.z = t * 0.45;
        add(base, t * 1.18, 4, 0, 0.18, 5.43, 0.2, gold).rotation.x = t * 0.45;
      }
      add(base, t * 0.39, 4, -1.59, 0.08, 6, 0.09, steel);
      add(arm, t * 1.04, 13, 3, 0.13, 0.62, 7, dark);
      add(arm, t * 1.13, 13, 3, 0.14, 0.21, 7, steel);
      for (let k = 0; k < 6; k++)
        add(arm, t * 1.71, 13.98 - k * 0.4, -4, 0.11, 0.12, 1.92, steel);
      disk(arm, t * 0.92, 12.92, 9, 1.23, 0.29, steel).rotation.z = Math.PI / 2;
      disk(arm, t * 1.08, 12.92, 9, 0.54, 0.37, dark).rotation.z = Math.PI / 2;
    }
    for (let j = 0; j < 16; j++)
      add(base, 0, 1.5 + j * 0.34, -1.59, 0.82, 0.06, 0.09, steel);
    add(arm, 2.36, 8.25, 0, 2.52, 0.21, 3.9, steel);
    add(arm, 2.28, 8.87, 0.3, 1.94, 1.04, 2.65, gold);
    add(arm, 2.28, 10, 0.3, 1.88, 1.42, 2.61, 0x263d47);
    add(arm, 2.28, 10.77, 0.3, 2.14, 0.17, 2.95, gold);
    for (const t of [-1, 1])
      for (const u of [-1, 1])
        add(arm, 2.28 + t * 0.93, 10, 0.3 + u * 1.29, 0.11, 1.5, 0.11, dark);
    for (let j = 0; j < 3; j++) {
      const a = (j * 2 * Math.PI) / 3;
      const brace = add(mag, 0, 0, 0);
      brace.rotation.y = a;
      add(brace, 0, 1, 0.82, 0.13, 1.99, 0.13, steel).rotation.x = -0.98;
    }
    disk(mag, 0, 1.52, 0, 0.55, 0.43, dark);
    // Cab-over flatbed, external exhausts, mirrors, grille and wheel hardware.
    add(truck, 0, 4.46, 4.75, 4.21, 0.21, 3.33, red);
    add(truck, 0, 3.55, 6.32, 0.1, 1.24, 0.12, steel);
    add(truck, 0, 1.11, 6.42, 4.36, 0.4, 0.39, steel);
    for (let j = 0; j < 7; j++)
      add(truck, 0, 1.64 + j * 0.155, 6.27, 2.36, 0.095, 0.21, dark);
    for (const t of [-1, 1]) {
      disk(truck, t * 1.78, 3.38, 2.92, 0.22, 4.14, steel);
      add(truck, t * 1.64, 1.89, 6.25, 0.62, 0.36, 0.18, 0xffe5ad);
      add(truck, t * 2.23, 3.95, 5.93, 0.64, 0.08, 0.09, steel);
      add(truck, t * 2.52, 3.65, 5.93, 0.21, 0.75, 0.36, dark);
      for (const z of [3.44, 6.17])
        add(truck, t * 2.04, 3.5, z, 0.12, 1.22, 0.16, red);
      for (let j = 0; j < 7; j++)
        add(truck, t * 2.14, 2.34, j - 3.54, 0.13, 1.58, 0.14, steel);
      for (const z of [-2, 0, 5]) {
        disk(truck, t * 2.36, 1, z, 1.26, 0.11, steel).rotation.z = Math.PI / 2;
        disk(truck, t * 2.45, 1, z, 0.62, 0.2, dark).rotation.z = Math.PI / 2;
        for (let j = 0; j < 8; j++)
          add(
            truck,
            t * 2.44,
            1 + 0.46 * Math.sin(j * 0.785),
            z + 0.46 * Math.cos(j * 0.785),
            0.09,
            0.11,
            0.11,
            dark,
          );
      }
    }
    const doors = [];
    for (const t of [-1, 1]) {
      const hinge = add(drone, t * 1.75, -1.64, 0);
      doors.push(hinge);
      add(hinge, -t * 0.87, 0, 0, 1.74, 0.11, 2.62, gold);
      for (let j = -2; j <= 2; j++)
        add(drone, t * 1.77, -1, j * 0.56, 0.11, 1.26, 0.11, steel);
      for (const u of [-1, 1]) {
        add(drone, t * 3, 0.52, u * 1.6, 1, 1, 1, dark, guard).rotation.x =
          Math.PI / 2;
        disk(drone, t * 3, 0.66, u * 1.6, 0.43, 0.23, gold);
      }
    }
    // Batch rigid detail per moving subassembly without baking animated joints.
    for (const root of [base, arm, truck, mag, drone]) {
      const groups = new Map();
      for (const obj of root.children) {
        if (
          !obj.isMesh ||
          obj === line ||
          rotors.includes(obj) ||
          trash.includes(obj)
        )
          continue;
        if (!groups.has(obj.geometry)) groups.set(obj.geometry, []);
        groups.get(obj.geometry).push(obj);
      }
      for (const [geo, list] of groups) {
        const mesh = new T.InstancedMesh(geo, finish, list.length);
        list.forEach((obj, j) => {
          obj.updateMatrix();
          mesh.setMatrixAt(j, obj.matrix);
          mesh.setColorAt(j, obj.material.color);
          root.remove(obj);
        });
        root.add(mesh);
      }
    }
    updates.push((time) => {
      const t = (time + i * 4) % 16;
      const angle = (arm.rotation.y =
        (-Math.PI / 2) * (ease((t - 4) / 4) - ease((t - 12) / 4)));
      const h = (mag.position.y =
        10 -
        7 * (ease(t / 2) - ease((t - 2) / 2)) -
        6 * (ease((t - 8) / 2) - ease((t - 10) / 2)));
      line.position.y = (13 + h) / 2;
      line.scale.y = 13 - h;
      load.position.set(
        9 * Math.sin(angle),
        t < 2 ? 3 : h,
        9 * Math.cos(angle),
      );
      if (t >= 10) load.position.set(-9, 4 - ease((t - 10) * 3) * 0.95, 0);
      const phase = (time + i * 2) % 10;
      doors.forEach(
        (door, j) =>
          (door.rotation.z =
            (j ? 1 : -1) *
            1.46 *
            (ease((phase - 2.45) * 2) - ease((phase - 4.6) * 2))),
      );
      drone.position.set(
        1 + 8 * Math.cos(phase * 0.628),
        11 + Math.sin(time),
        16 + 3 * Math.sin(phase * 0.628),
      );
      rotors.forEach((o) => (o.rotation.y = time * 31));
      trash.forEach((o, j) => {
        const age = phase - 3 - j * 0.095;
        o.visible = age >= 0 && age < 6;
        if (!o.visible) return;
        const a = (phase - age) * 0.628;
        o.position.set(
          1 + 8 * Math.cos(a) + Math.sin(j) * Math.min(age, 2),
          Math.max(0.4, 9.5 + Math.sin(time - age) - 5 * age * age),
          16 + 3 * Math.sin(a) + Math.cos(j) * Math.min(age, 2),
        );
        o.rotation.set(Math.min(age, 1.4) * j, j, 0);
        o.scale.y = 0.48 * (1 - ease(age - 5));
      });
    });
  });
  return (t) => updates.forEach((fn) => fn(t));
}
