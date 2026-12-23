import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
const { PI, sin, cos } = Math;
const armor = new T.MeshStandardMaterial({
  vertexColors: true,
  flatShading: true,
  roughness: 0.48,
  metalness: 0.24,
  side: T.DoubleSide,
});
const ember = new T.MeshBasicMaterial({ color: 0xff5c12 });
// Bake rigid pieces together; only the knuckles and the crusher rings articulate.
function assembly(build) {
  const pieces = [];
  function add(g, color, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    if (g.index) g = g.toNonIndexed();
    g.deleteAttribute("uv");
    g.rotateX(rx).rotateY(ry).rotateZ(rz).translate(x, y, z);
    const c = new T.Color(color),
      rgb = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < rgb.length; i += 3) c.toArray(rgb, i);
    g.setAttribute("color", new T.BufferAttribute(rgb, 3));
    pieces.push(g);
  }
  build(add);
  return mergeGeometries(pieces);
}
// Cross sections run from the heavy root to the hooked cutting edge.
function blade(rows) {
  const vertices = [],
    indices = [];
  rows.forEach(([z, y, w, h], i) => {
    for (const [x, d] of [
      [-1, 0],
      [-0.55, 1],
      [0.55, 1],
      [1, 0],
      [0, -1],
    ])
      vertices.push(x * w, y + d * h, z);
    if (i)
      for (let j = 0; j < 5; j++) {
        const a = (i - 1) * 5 + j,
          b = (i - 1) * 5 + ((j + 1) % 5);
        indices.push(a, b, a + 5, b, b + 5, a + 5);
      }
  });
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}
const iron = 0x222329,
  bronze = 0x423e40,
  bone = 0x69605b;
const arm = assembly((add) => {
  add(
    blade([
      [-0.55, 0, 0.62, 0.32],
      [0.32, 0.1, 1.03, 0.57],
      [1.45, 0.04, 0.74, 0.42],
      [1.93, 0, 0.42, 0.24],
    ]),
    iron,
  );
  add(
    blade([
      [0, 0.38, 0.77, 0.12],
      [0.5, 0.62, 0.73, 0.18],
      [1.65, 0.35, 0.38, 0.09],
    ]),
    bronze,
  );
  for (const s of [-1, 1]) {
    add(
      new T.CylinderGeometry(0.13, 0.13, 1.52, 8),
      0x625950,
      s * 0.57,
      0.36,
      0.81,
      PI / 2,
    );
    add(
      new T.CylinderGeometry(0.28, 0.28, 0.18, 10),
      bronze,
      s * 0.53,
      0,
      1.78,
      0,
      0,
      PI / 2,
    );
  }
  for (let i = 0; i < 11; i++)
    add(
      new T.BoxGeometry(1.35 - i * 0.046, 0.11, 0.095),
      i % 3 ? 0x27262a : 0x514943,
      0,
      0.78 - i * 0.04,
      0.16 + i * 0.137,
    );
  for (let j = 0; j < 4; j++)
    add(
      new T.BoxGeometry(0.85 - j * 0.09, 0.1, 0.095),
      0x201718,
      0,
      0.8 - j * 0.055,
      0.51 + j * 0.22,
    );
});
const claw = assembly((add) => {
  add(
    new T.CylinderGeometry(0.38, 0.38, 1.05, 12),
    iron,
    0,
    0,
    0,
    0,
    0,
    PI / 2,
  );
  add(
    blade([
      [-0.18, 0, 0.55, 0.28],
      [0.56, 0, 0.58, 0.42],
      [1.28, -0.3, 0.38, 0.25],
      [1.72, -0.7, 0.18, 0.11],
    ]),
    bronze,
  );
  add(
    blade([
      [0.46, -0.22, 0.41, 0.26],
      [1.18, -0.42, 0.36, 0.29],
      [1.69, -0.79, 0.22, 0.18],
      [2, -1.26, 0.11, 0.11],
      [2.1, -1.78, 0.002, 0.002],
    ]),
    bone,
  );
  for (let i = 0; i < 3; i++)
    for (const s of [-1, 1])
      add(
        new T.ConeGeometry(0.14, 0.59, 6),
        bone,
        s * 0.33,
        -0.45 - i * 0.13,
        0.24 + i * 0.34,
        2.83,
      );
});
const rotor = assembly((add) => {
  add(new T.TorusGeometry(1.86, 0.17, 6, 32), iron);
  for (let i = 0; i < 20; i++) {
    const a = (i * PI) / 10;
    add(
      new T.ConeGeometry(0.23, 0.85, 5),
      i % 2 ? bronze : bone,
      -sin(a) * 1.58,
      cos(a) * 1.58,
      0,
      2.84,
      0,
      a + 0.13,
    );
  }
});
const liner = new T.CylinderGeometry(2.23, 1.05, 2.55, 32, 1, true).rotateX(
    PI / 2,
  ),
  black = new T.MeshBasicMaterial({ color: 0x090407, side: T.DoubleSide });
export function mouth(head) {
  const socket = new T.Mesh(liner, black);
  socket.position.z = 1.55;
  head.add(socket);
  const throat = new T.Mesh(new T.CircleGeometry(1.1, 32), black);
  throat.position.z = 0.32;
  head.add(throat);
  const teeth = [1, 0.77, 0.55].map((scale, i) => {
    const ring = new T.Mesh(rotor, armor);
    ring.scale.setScalar(scale);
    ring.position.z = 2.77 - i * 0.79;
    head.add(ring);
    const glow = new T.Mesh(new T.TorusGeometry(1.96, 0.062, 6, 32), ember);
    if (i === 2) ring.add(glow);
    return ring;
  });
  const jaws = Array.from({ length: 6 }, (_, i) => {
    const base = new T.Group(),
      joint = new T.Mesh(arm, armor),
      tip = new T.Mesh(claw, armor);
    base.rotation.z = ((i + 0.5) * PI) / 3;
    head.add(base);
    base.add(joint);
    joint.position.set(0, 2.28, 1.37);
    joint.scale.set(0.8, 0.82, 1.19);
    joint.add(tip);
    tip.position.z = 1.78;
    const pin = new T.Mesh(new T.CylinderGeometry(0.14, 0.14, 1.36, 10), ember);
    pin.rotation.z = PI / 2;
    tip.add(pin);
    return { joint, tip };
  });
  return (time, bite, proximity) => {
    const smooth = T.MathUtils.smoothstep;
    const clamp =
      bite > 0 ? (1 - smooth(0.19, 0.32, bite)) * smooth(0, 0.11, bite) : 0;
    const gape = Math.max(proximity, bite > 0 ? 1 : 0);
    jaws.forEach(({ joint, tip }, i) => {
      const wave = sin(time * 2.7 + (i * PI) / 3);
      joint.rotation.x = -0.37 + 0.09 * wave - 0.24 * gape + clamp * 0.99;
      tip.rotation.x =
        0.015 +
        0.13 * sin(time * 2.7 + (i * PI) / 3 - 0.85) -
        0.43 * gape +
        0.62 * clamp;
      tip.scale.z = i % 2 ? 1.07 : 1.32;
    });
    teeth.forEach((ring, i) => {
      ring.rotation.z = time * (i % 2 ? -1 : 1) * (1 + i * 0.4) + clamp * 0.6;
      ring.position.z = 2.77 - i * 0.79 - 0.3 * clamp;
    });
  };
}
// Recessed tracking eye retracts down the throat during a bite.
const housing = assembly((add) => {
  for (const [r, d, z, c] of [
    [0.83, 1.15, -0.2, 0x29282c],
    [0.745, 0.28, 0.39, 0x524843],
    [0.68, 0.26, 0.53, 0x17151a],
    [0.59, 0.09, 0.67, 0x61554b],
    [0.54, 0.06, 0.72, 0x120d0f],
  ])
    add(new T.CylinderGeometry(r, r * 1.04, d, 20), c, 0, 0, z, PI / 2);
  for (let i = 0; i < 16; i++) {
    const a = (i * PI) / 8;
    add(
      new T.BoxGeometry(0.13, 0.087, 0.65),
      0x39373a,
      0.82 * cos(a),
      0.82 * sin(a),
      -0.09,
      0,
      0,
      a,
    );
    add(
      new T.CylinderGeometry(0.033, 0.033, 0.07, 6),
      0xb69774,
      0.625 * cos(a),
      0.625 * sin(a),
      0.67,
      PI / 2,
    );
  }
  add(new T.TorusGeometry(0.364, 0.044, 6, 32), 0x582516, 0, 0, 0.756);
  add(
    new T.SphereGeometry(0.33, 20, 10).scale(1, 1, 0.21),
    0x110c10,
    0,
    0,
    0.735,
  );
});
const hot = new T.MeshBasicMaterial({ color: 0xffb623 });
const haloRing = new T.TorusGeometry(0.45, 0.064, 8, 48);
const innerRing = new T.TorusGeometry(0.442, 0.026, 8, 48);
const loom = assembly((add) => {
  for (const sign of [-1, 1]) {
    for (let j = -2; j <= 2; j++) {
      const curve = new T.CatmullRomCurve3([
        new T.Vector3(sign * 2.28, j * 0.25, -1),
        new T.Vector3(sign * 2.75, j * 0.29, 0.36),
        new T.Vector3(sign * 2.34, j * 0.26, 2.02),
        new T.Vector3(sign * 1.08, j * 0.19, 3.16),
      ]);
      add(
        new T.TubeGeometry(curve, 17, 0.109, 7, false),
        j === 0 ? 0xa12b10 : 0x211f22,
      );
      for (let k = 1; k < 10; k++) {
        const pos = curve.getPoint(k / 11),
          q = new T.Quaternion().setFromUnitVectors(
            new T.Vector3(0, 0, 1),
            curve.getTangent(k / 11),
          );
        add(
          new T.TorusGeometry(0.111, 0.021, 4, 8).applyQuaternion(q),
          0x574c42,
          ...pos.toArray(),
        );
      }
    }
    add(
      new T.CylinderGeometry(0.39, 0.51, 0.9, 10),
      0x332d2c,
      0,
      sign * 1.4,
      2.88,
      PI / 2,
    );
  }
});
export function optics(head, flare) {
  head.add(new T.Mesh(loom, armor));
  const eye = new T.Group();
  head.add(eye);
  eye.scale.setScalar(1.12);
  const pod = eye;
  pod.add(new T.Mesh(housing, armor));
  for (const [geo, mat, z] of [
    [haloRing, ember, 0.778],
    [innerRing, hot, 0.835],
  ]) {
    const ring = new T.Mesh(geo, mat);
    ring.position.z = z;
    pod.add(ring);
  }
  const glow = new T.Sprite(flare);
  glow.position.z = 0.86;
  pod.add(glow);
  const lens = new T.MeshBasicMaterial({ color: 0xfff6ce });
  const lamps = [-1, 1].map((sign) => {
    const pod = new T.Group();
    head.add(pod);
    const shell = new T.Mesh(
      new T.BoxGeometry(1.04, 0.57, 0.82),
      new T.MeshStandardMaterial({ color: 0x25252b, metalness: 0.45 }),
    );
    pod.add(shell);
    for (const x of [-0.29, 0, 0.29]) {
      const led = new T.Mesh(new T.BoxGeometry(0.23, 0.31, 0.075), lens);
      led.position.set(x, 0, 0.43);
      pod.add(led);
    }
    const glow = new T.Sprite(flare.clone());
    glow.material.color.set(0xffeccc);
    glow.position.z = 0.52;
    pod.add(glow);
    const beam = new T.SpotLight(0xffefc9, 0, 48, 0.245, 0.62);
    pod.add(beam, beam.target);
    beam.position.z = 0.56;
    beam.target.position.z = 15;
    return { pod, glow, beam, sign };
  });
  lamps.eye = eye;
  return lamps;
}
