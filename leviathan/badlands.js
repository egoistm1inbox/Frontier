import * as T from "three";

import { ConvexGeometry } from "three/addons/geometries/ConvexGeometry.js";
// Fractured sandstone: broad talus foot, offset shoulders and a chipped crown.
function outcrop(taper) {
  const points = [],
    lean = Math.random() * 0.6 - 0.3;
  for (const [height, size] of [
    [-0.56, 1],
    [0.18, 0.91],
    [0.5, taper],
  ]) {
    for (const [x, z] of [
      [-1, -0.4],
      [-0.62, -1],
      [0.65, -0.87],
      [1, -0.25],
      [0.8, 0.73],
      [0.1, 1],
      [-0.85, 0.66],
    ]) {
      const r = size * (0.8 + Math.random() * 0.25);
      points.push(
        new T.Vector3(
          x * r + height * lean,
          height + Math.random() * 0.095,
          z * r,
        ),
      );
    }
  }
  return new ConvexGeometry(points);
}
export const stones = Array.from({ length: 7 }, (_, i) =>
  outcrop(0.31 + i * 0.093),
);
// Reuse the same rock batches when the circuit is regenerated.
export function badlands(group) {
  const material = new T.MeshStandardMaterial({
    flatShading: true,
    roughness: 1,
  });
  function batch(geometry, count, mat = material) {
    const mesh = new T.InstancedMesh(geometry, mat, count);
    group.add(mesh);
    return mesh;
  }
  const faces = stones.map((g) => batch(g, 600)),
    layers = faces[6],
    scree = batch(new T.DodecahedronGeometry(), 1200),
    shade = batch(
      new T.CircleGeometry(1, 32),
      24,
      new T.MeshBasicMaterial({
        transparent: true,
        opacity: 0.32,
        color: 0x261008,
        depthWrite: false,
      }),
    );
  const batches = [...faces, scree, shade],
    obj = new T.Object3D();
  const rand = Math.random,
    colors = [0x91472c, 0xab5934, 0xc77543, 0x87412a, 0xd78c53];
  return function regenerate() {
    for (const b of batches) b.count = 0;
    function site(angle, radius) {
      const s = Math.sin(angle),
        c = Math.cos(angle);
      return (b, x, y, z, w, h, d, color, turn = 0) => {
        obj.position.set((radius + z) * s + x * c, y, (radius + z) * c - x * s);
        obj.rotation.set(
          b === shade ? -Math.PI / 2 : 0,
          angle + turn,
          0,
          "YXZ",
        );
        obj.scale.set(w, h, d);
        obj.updateMatrix();
        if (color) b.setColorAt(b.count, new T.Color(color));
        b.setMatrixAt(b.count++, obj.matrix);
      };
    }
    function stack(place, x, z, width, top) {
      const spin = rand() * Math.PI;
      const pick = () => faces[Math.floor(rand() * faces.length)];
      // A central bluff broken into fins and slumped blocks, not stacked discs.
      place(
        pick(),
        x,
        top * 0.47 - 1,
        z,
        width,
        top,
        width * 0.79,
        colors[1],
        spin,
      );
      for (let i = 0; i < 8; i++) {
        const a = i * 2.4,
          rad = width * (0.55 + rand() * 0.55),
          h = top * (0.19 + rand() * 0.69);
        place(
          pick(),
          x + rad * Math.cos(a),
          h * 0.46 - 1,
          z + rad * Math.sin(a),
          width * (0.27 + rand() * 0.39),
          h,
          width * 0.42,
          colors[i % 4],
          spin + rand() * 0.48,
        );
      }
      for (let i = 0; i < 18; i++) {
        const a = rand() * 6.28,
          k = width * (1 + rand() * 0.65),
          w = 0.35 + rand() * 1.65;
        place(
          scree,
          x + k * Math.sin(a),
          -0.12,
          z + k * Math.cos(a),
          w,
          w * 0.85,
          w * 1.3,
          colors[i % 4],
          a,
        );
      }
    }
    const offset = rand() * 0.6;
    group.userData.caveAngle = offset;
    for (let i = 0; i < 8; i++) {
      const place = site(offset + (i * Math.PI) / 4, 111);
      if (i % 2) {
        for (let j = -2; j <= 2; j++)
          stack(place, j * 7, rand() * 5, 5 + rand() * 3, 10 + rand() * 23);
        continue;
      }
      // A walk-through slot cave with two open ends, corbelled walls and a stone roof.
      for (let j = -2; j <= 2; j++) {
        const x = j * 6;
        for (const side of [-1, 1]) {
          place(
            faces[5],
            x,
            6,
            side * 10,
            6,
            16,
            5.7,
            j === 0 ? 0x582818 : colors[(j + 3) % 3],
            rand() * 0.25,
          );
          place(faces[4], x, 12, side * 8, 6, 6, 5.4, 0x92482a, rand() * 0.25);
          for (let k = 0; k < 8; k++)
            place(
              scree,
              x + rand() * 5,
              0,
              side * (4 + rand()),
              1,
              rand() * 2,
              1,
              0x71351f,
              rand(),
            );
        }
        for (let k = 0; k < 2; k++)
          place(
            layers,
            x,
            15 + k * 3,
            0,
            7,
            5 + rand() * 2,
            11 - k * 0.9,
            k === 0 ? 0x482319 : colors[k + 1],
            rand() * 0.25,
          );
      }
      for (let i = 0; i < 4; i++)
        place(shade, 0, 0.85 + i * 0.01, 0, 20 - i * 2, 8 - i * 0.7, 1);
      stack(place, -7, 9, 6, 23 + rand() * 8);
      stack(place, 9, 10, 5, 24 + rand() * 9);
    }
    for (let i = 0; i < 9; i++)
      stack(
        site((i - 4) * 0.34, 16 + rand() * 6),
        0,
        0,
        3 + rand() * 3,
        6 + rand() * 14,
      );
    for (const b of batches) {
      b.instanceMatrix.needsUpdate = true;
      if (b.instanceColor) b.instanceColor.needsUpdate = true;
      b.computeBoundingSphere();
    }
  };
}
