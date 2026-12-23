import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import * as T from "three";
export function vehicle() {
  const dark = 0x241f20,
    steel = 0x57473f,
    fire = new T.MeshBasicMaterial({ color: 0xff5806 }),
    gold = new T.MeshBasicMaterial({ color: 0xffed82 }),
    rock = new T.DodecahedronGeometry(1),
    box = new T.BoxGeometry();
  function part(parent, color, x, y, z, w, h, d, geometry = box) {
    const m = new T.Mesh(
      geometry,
      color.isMaterial
        ? color
        : new T.MeshStandardMaterial({ color, flatShading: true }),
    );
    m.position.set(x, y, z);
    m.scale.set(w, h, d);
    parent.add(m);
    return m;
  }
  const ship = new T.Group();

  part(ship, dark, 0, 0, 0, 1, 0.54, 2, rock);
  part(ship, 0xf69a21, 0, 0.25, -0.15, 0.72, 0.42, 1.7, rock);
  part(ship, 0x191b20, 0, 0.52, 0, 0.46, 0.23, 0.75, rock);
  for (let s of [-1, 1]) {
    part(ship, steel, s, 0, -0.41, 0.68, 0.68, 2.18, rock);
    part(ship, 0xe89026, s, 0.24, -0.45, 0.57, 0.27, 1.65);
    // Twin counter-rotating axial fans with pitched vanes, shrouds and tip rings.
    part(
      ship,
      0x17191e,
      s,
      0,
      1.55,
      1,
      1,
      1,
      new T.CylinderGeometry(0.65, 0.59, 0.68, 24).rotateX(Math.PI / 2),
    );
    part(
      ship,
      0xd97f19,
      s,
      0,
      1.92,
      1,
      1,
      1,
      new T.TorusGeometry(0.59, 0.089, 24, 32),
    );
    part(
      ship,
      fire,
      s,
      0,
      1.94,
      1,
      1,
      1,
      new T.TorusGeometry(0.525, 0.018, 6, 32),
    );
    const blades = [];
    for (let j = 0; j < 9; j++)
      blades.push(
        new T.BoxGeometry(0.119, 0.37, 0.045)
          .rotateY(s * 0.58)
          .translate(0, 0.319, 0)
          .rotateZ((j * Math.PI * 2) / 9),
      );
    const rotor = part(
      ship,
      0xaebcc2,
      s,
      0,
      1.975,
      1,
      1,
      1,
      mergeGeometries(blades),
    );
    rotor.name = "impeller";
    rotor.userData.direction = s;
    part(ship, steel, s, 0, 1.992, 0.168, 0.168, 0.135, rock);
    part(ship, gold, s, 0, 2.09, 0.082, 0.082, 0.051, rock);
    part(ship, dark, s, 0.44, 0.72, 0.13, 0.8, 0.8).rotation.z = -s * 0.35;
  }
  return ship;
}

export function rotateFans(model, dt, rpm) {
  for (const part of model.children)
    if (part.name === "impeller")
      part.rotation.z += (part.userData.direction * dt * rpm * Math.PI) / 30;
}
