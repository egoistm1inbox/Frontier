import * as T from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
function patina() {
  let seed = 512;
  const size = 512,
    data = new Uint8Array(size * size);
  const levels = [4, 8, 16, 32, 64, 128, 256, 512].map((n) => ({
    n,
    values: Float32Array.from(
      { length: n * n },
      () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296,
    ),
  }));
  for (let i = 0; i < data.length; i++) {
    let value = 0,
      weight = 0;
    for (const { n, values } of levels) {
      const x = ((i % size) * n) / size,
        y = (Math.floor(i / size) * n) / size,
        a = Math.floor(x),
        b = Math.floor(y),
        at = (u, v) => values[(v % n) * n + (u % n)],
        mix = T.MathUtils.lerp,
        w = n ** -0.26;
      value +=
        w *
        mix(
          mix(at(a, b), at(a + 1, b), x - a),
          mix(at(a, b + 1), at(a + 1, b + 1), x - a),
          y - b,
        );
      weight += w;
    }
    data[i] = T.MathUtils.clamp(128 + 450 * (value / weight - 0.5), 0, 255);
  }
  const texture = new T.DataTexture(data, size, size, T.RedFormat);
  texture.wrapS = texture.wrapT = T.RepeatWrapping;
  texture.generateMipmaps = true;
  texture.minFilter = T.LinearMipmapLinearFilter;
  texture.magFilter = T.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}
function weather(source, noise) {
  const mat = source.clone();
  mat.side = T.DoubleSide;
  mat.roughness = 0.79;
  mat.metalness = 0.23;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.corrosion = { value: noise };
    const vary = "varying vec3 localP, localN;\n";
    shader.vertexShader =
      vary +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nlocalP=position;localN=normal;",
      );
    shader.fragmentShader =
      vary +
      "uniform sampler2D corrosion;\n" +
      shader.fragmentShader.replace(
        "#include <color_fragment>",
        `#include <color_fragment>
 vec3 p=localP;vec3 weights=pow(abs(normalize(localN)),vec3(5.));weights/=max(.0001,dot(weights,vec3(1.)));
 float rust=dot(weights,vec3(texture2D(corrosion,p.zy*.14).r,texture2D(corrosion,p.xz*.14).r,texture2D(corrosion,p.xy*.14).r));
 float grain=texture2D(corrosion,(p.xz+p.y*.73)*2.7).r;
 float seams=1.-smoothstep(.002,.014,abs(fract(p.z*.64)-.5));
 float age=rust*.8+grain*.2+.07*seams;
 vec3 paint=diffuseColor.rgb*vec3(.83,.77,.66);
 vec3 oxide=mix(vec3(.32,.112,.035),vec3(.082,.038,.018),smoothstep(.62,.85,age));
 float exposed=smoothstep(.565,.635,age)*smoothstep(.015,.13,max(paint.r,paint.g));
 diffuseColor.rgb=mix(paint,oxide,exposed)*(.67+.48*grain)*(1.-seams*.32);
 diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.27,.171,.085),.44*(1.-smoothstep(-1.6,.27,p.y)));`,
      );
  };
  return mat;
}
// Aircraft stations are measured in metres along the longitudinal Z axis.
// Build once per airframe type and batch rigid details by finish.
function airframe(noise, variant) {
  const pi = Math.PI,
    V = T.Vector3,
    paint = 0xd6d0ba,
    mill = 0x817b70,
    glass = 0x10191e,
    inside = 0x302d29,
    trim = [0x226164, 0x943727, 0x394963][variant];
  const plane = new T.Group(),
    groups = new Map();
  function put(g, c, x = 0, y = 0, z = 0, a = 0, b = 0, f = 0) {
    if (!groups.has(c)) groups.set(c, []);
    g.applyMatrix4(
      new T.Matrix4()
        .makeRotationFromEuler(new T.Euler(a, b, f))
        .setPosition(x, y, z),
    );
    g.deleteAttribute("uv");
    groups.get(c).push(g.index ? g.toNonIndexed() : g);
  }
  function box(x, y, z, w, h, d, c, a = 0, b = 0, f = 0) {
    put(new T.BoxGeometry(w, h, d), c, x, y, z, a, b, f);
  }
  function hoop(x, y, z, r, d, c) {
    put(new T.TorusGeometry(r, d, 6, 64), c, x, y, z);
  }
  function surface(stations, material, start = 0, end = 2 * pi) {
    const pts = [],
      faces = [],
      N = 64;
    stations.forEach(([z, r, y = 0], j) => {
      for (let i = 0; i <= N; i++) {
        const a = start + ((end - start) * i) / N,
          k = pts.length / 3;
        pts.push(Math.sin(a) * r, y + Math.cos(a) * r, z);
        if (i && j) faces.push(k - N - 2, k - N - 1, k, k - N - 2, k, k - 1);
      }
    });
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(pts, 3));
    g.setIndex(faces);
    g.computeVertexNormals();
    put(g, material);
  }
  const nose = [
    [-20, 0.02, -0.54],
    [-19.92, 0.4, -0.53],
    [-19.65, 0.79, -0.48],
    [-19.14, 1.12, -0.4],
    [-18.55, 1.33, -0.31],
    [-17.9, 1.46, -0.2],
    [-16.85, 1.77, 0.03],
    [-15.8, 1.91, 0.03],
    [-14, 2],
    [-11, 2],
    [7, 2],
  ];
  surface(nose, paint);
  // Curved cockpit windscreen panels follow the changing nose sections.
  for (const t of [-1, 1]) {
    const top = [
        [-16.89, 1.44],
        [-16.82, 1.34],
        [-16.45, 1.23],
        [-15.76, 1.12],
        [-15.13, 0.96],
      ],
      bottom = [
        [-18.14, 0.75],
        [-17.97, 0.64],
        [-17.32, 0.55],
        [-16.12, 0.49],
        [-15.18, 0.5],
      ];
    function point([z, y], j) {
      const [z1, r1, h1 = 0] = nose.find((s) => s[0] >= z),
        [z0, r0, h0 = 0] = nose[nose.findIndex((s) => s[0] >= z) - 1],
        u = (z - z0) / (z1 - z0);
      return new V(
        t *
          (j === 0
            ? 0.025
            : Math.sqrt(
                (r0 + (r1 - r0) * u) ** 2 - (y - h0 - (h1 - h0) * u) ** 2,
              ) + 0.095),
        y,
        z - (j === 0 ? 0.58 : 0.18),
      );
    }
    for (let j = 0; j < 4; j++) {
      const p = point(top[j], j),
        q = point(top[j + 1], j + 1),
        a = point(bottom[j], j),
        b = point(bottom[j + 1], j + 1);
      const g = new T.BufferGeometry().setFromPoints([p, q, b, p, b, a]);
      g.computeVertexNormals();
      put(g, glass);
      put(new T.TubeGeometry(new T.LineCurve3(p, a), 1, 0.041, 5), mill);
    }
    for (const [z, r] of [
      [-13.95, 1.97],
      [-12, 2],
      [7, 2],
    ])
      hoop(0, 0, z, r, 0.026, mill);
    const pane = (z, w, h, c, x) => {
      const shape = new T.Shape();
      const r = 0.09;
      shape.moveTo(-w / 2 + r, -h / 2);
      shape.lineTo(w / 2 - r, -h / 2);
      shape.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r);
      shape.lineTo(w / 2, h / 2 - r);
      shape.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2);
      shape.lineTo(-w / 2 + r, h / 2);
      shape.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r);
      shape.lineTo(-w / 2, -h / 2 + r);
      shape.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2);
      put(
        new T.ShapeGeometry(shape, 4),
        c,
        t * x,
        0.36,
        z,
        0,
        (t * pi) / 2,
        -t * 0.18,
      );
    };
    for (let j = 0; j < 31; j++) {
      const z = -12.68 + j * 0.63;
      if (Math.abs(z + 1) < 0.74) continue;
      pane(z, 0.39, 0.56, mill, 1.984);
      pane(z, 0.302, 0.451, glass, 1.997);
    }
    for (const z of [-13.7, -1, 6.16]) {
      pane(z, 0.96, 1.9, inside, 1.985);
      pane(z, 0.89, 1.82, paint, 1.998);
      pane(z, 0.27, 0.37, glass, 2.018);
      box(t * 2.04, -0.08, z, 0.06, 0.05, 0.29, mill);
    }
    surface(
      [
        [-14, 2.006],
        [7, 2.006],
      ],
      trim,
      t * 1.75,
      t * 1.98,
    );
  }
  // Exposed ring frames, longitudinal stringers and torn cladding at the break.
  surface(
    [
      [3, 1.92],
      [7, 1.92],
    ],
    inside,
  );
  for (let j = 0; j < 4; j++) hoop(0, 0, 6.96 + j * 0.51, 1.95, 0.052, mill);
  for (let j = 0; j < 40; j++) {
    const a = (j * pi) / 20,
      l = 0.32 + 1.9 * (0.5 + 0.5 * Math.sin(j * 18.3));
    box(
      1.93 * Math.sin(a),
      1.93 * Math.cos(a),
      7 + l / 2,
      0.065,
      0.076,
      l,
      mill,
      0.045 * Math.sin(j),
      0,
      -a,
    );
    if (j % 3)
      surface(
        [
          [7, 2],
          [7 + l * 0.79, 2.04],
        ],
        paint,
        a,
        a + 0.15,
      );
  }
  box(0, -0.61, 6.25, 3.75, 0.09, 4, inside);
  if (variant !== 2) {
    surface(
      [
        [10, 2],
        [12, 1.99],
        [14, 1.85, 0.12],
        [17, 1.31, 0.61],
        [19, 0.79, 0.95],
        [21, 0.25, 1.31],
      ],
      paint,
    );
    hoop(0, 0, 10, 1.96, 0.06, mill);
    const fin = new T.Shape([
      new T.Vector2(11, 1.55),
      new T.Vector2(14, 2.53),
      new T.Vector2(18.85, 8.1),
      new T.Vector2(20.68, 8.1),
      new T.Vector2(19.18, 1.33),
    ]);
    put(
      new T.ExtrudeGeometry(fin, {
        depth: 0.24,
        bevelSize: 0.05,
        bevelThickness: 0.04,
        bevelSegments: 2,
      }),
      trim,
      0.12,
      0,
      0,
      0,
      -pi / 2,
    );
  }
  // Loft the upper and lower airfoil skins, narrowing toward each swept tip.
  function foil(t, span, root, depth, sweep, h) {
    const verts = [],
      idx = [];
    for (let i = 0; i <= 12; i++)
      for (let j = 0; j <= 32; j++) {
        const u = i / 12,
          a = (j * pi) / 16,
          v = (1 - Math.cos(a)) * 0.5,
          k = verts.length / 3;
        verts.push(
          t * (1 + span * u),
          h +
            u * span * 0.075 +
            Math.sin(a) * depth * 0.056 * (1 - u * 0.82) * (1.25 - v),
          root + sweep * u + v * depth * (1 - 0.78 * u),
        );
        if (i && j) idx.push(k - 34, k - 33, k, k - 34, k, k - 1);
      }
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(verts, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    put(g, paint);
  }
  for (const t of [-1, 1]) {
    if (variant !== 2) foil(t, 6, 15, 4, 3, 1.27);
    foil(t, variant === 1 && t < 0 ? 5 : 16, -4, 8, 9, -0.56);
    if (variant === 1 && t < 0) continue;
    const x = t * 6,
      y = -1.32;
    box(x, -0.64, -2.3, 0.39, 1.64, 2.93, mill, 0.16);
    const engine = lathe([
      [0.81, -4.36],
      [1.04, -4.6],
      [1.19, -4.44],
      [1.25, -3.86],
      [1.18, -2.28],
      [0.89, -1.22],
      [0.72, -1.21],
    ]);
    put(engine, paint, x, y, 0, pi / 2);
    hoop(x, y, -4.5, 1, 0.102, mill);
    put(new T.CircleGeometry(0.99, 48), glass, x, y, -4.17);
    for (let j = 0; j < 26; j++) {
      const a = (j * pi) / 13;
      box(
        x + 0.55 * Math.cos(a),
        y + 0.55 * Math.sin(a),
        -4.23,
        0.71,
        0.056,
        0.11,
        mill,
        0,
        0.14,
        a + 0.28,
      );
    }
    put(new T.SphereGeometry(0.25), inside, x, y, -4.34);
  }
  for (const [c, list] of groups) {
    const g = mergeGeometries(list);
    const mat = new T.MeshStandardMaterial({
      color: c,
      side: T.DoubleSide,
      roughness: 0.52,
      metalness: 0.21,
    });
    const mesh = new T.Mesh(
      g,
      c === glass || c === inside ? mat : weather(mat, noise),
    );
    mesh.castShadow = mesh.receiveShadow = true;
    plane.add(mesh);
  }
  return plane;
}
function lathe(points) {
  return new T.LatheGeometry(
    points.map((p) => new T.Vector2(...p)),
    48,
  );
}
export function aircraft(scene, renderer) {
  const noise = patina();
  const models = [0, 1, 2].map((i) => airframe(noise, i));
  for (const [type, x, y, z, yaw, bank] of [
    [0, 77, 2.08, 160, 0.62, -0.052],
    [1, 16, 1.45, 115, -0.3, 0.21],
    [2, 53, 1.24, 101, 2.5, -0.16],
    [0, 103, 1, -134, 1.9, 0.29],
    [2, 37, 1.65, -114, 0.22, -0.18],
    [1, 65, 1.42, -52, 2.85, 0.11],
    [2, 46, 1.25, 35, 1.4, -0.23],
  ]) {
    const plane = models[type].clone();
    plane.position.set(x, y, z);
    plane.rotation.set(0.015, yaw, bank, "YXZ");
    scene.add(plane);
  }
  renderer.shadowMap.needsUpdate = true;
}
