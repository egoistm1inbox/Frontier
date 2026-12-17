import * as T from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { worldSeed } from "./world-seed.js";
import "@fontsource/barlow-condensed/700.css";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
new GLTFLoader().load("/canvas.glb", ({ scene: loft }) => {
  const wind = { value: 0 };
  const linen = new T.MeshStandardMaterial({
    vertexColors: true,
    side: T.DoubleSide,
    roughness: 1,
  });
  linen.onBeforeCompile = (shader) => {
    shader.uniforms.wind = wind;
    shader.vertexShader =
      "uniform float wind;attribute vec3 flutter;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
 float phase=wind+flutter.z+position.y*.91;
 float wave=sin(phase+flutter.x*5.)*.42+sin(phase*2.2+flutter.x*13.)*.16+sin(phase*3.6+flutter.x*29.)*.07;
 transformed.z+=flutter.y*wave;
 transformed.x+=flutter.y*.32*sin(phase+flutter.x*4.);
 transformed.y+=flutter.y*.16*cos(phase*2.+flutter.x*9.);`,
      );
  };
  function sail(kind, place) {
    const wear = kind === "navy" ? 0 : kind === "dutchman" ? 2 : 1;
    const g = loft
      .getObjectByName("Canvas" + (wear * 3 + Math.floor(r() * 3)))
      .geometry.clone();
    const p = g.attributes.position,
      colors = [],
      motion = [],
      phase = r() * 6;
    const dye = new T.Color(
      kind === "revenge"
        ? 0x893b2d
        : kind === "dutchman"
          ? 0x678577
          : kind === "navy"
            ? bone
            : 0xcab18a,
    );
    for (let i = 0; i < p.count; i++) {
      const u = p.getX(i) / 6,
        v = -p.getY(i) / 6,
        d = p.getZ(i);
      p.setXYZ(i, ...place(u, v, d));
      const seam = Math.abs(Math.sin((10 * pi * u) / (1 + 0.12 * v))) < 0.19;
      colors.push(
        ...dye
          .clone()
          .multiplyScalar(
            (seam ? 0.65 : 1) * (0.98 - 0.31 * v + 0.08 * Math.sin(32 * u)),
          )
          .toArray(),
      );
      motion.push(u, v * v, phase);
    }
    g.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
    g.setAttribute("flutter", new T.Float32BufferAttribute(motion, 3));
    g.computeVertexNormals();
    const cloth = new T.Mesh(g, linen);
    cloth.castShadow = cloth.receiveShadow = true;
    root.add(cloth);
  }
  const seed = worldSeed(1624);
  let state = seed;
  const r = () =>
      (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296,
    pick = (a) => a[Math.floor(r() * a.length)],
    V = T.Vector3,
    pi = Math.PI;
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(52, 1, 0.22, 960),
    renderer = new T.WebGLRenderer({ antialias: true });
  document.body.append(renderer.domElement);
  renderer.toneMapping = T.ACESFilmicToneMapping;
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.maxPolarAngle = 1.56;
  controls.maxDistance = 340;
  controls.minDistance = 2;
  const sun = new T.DirectionalLight(),
    sky = new T.HemisphereLight();
  scene.add(sun, sky);
  sun.position.set(-114, 128, -62);
  sun.castShadow = true;
  Object.assign(sun.shadow.camera, {
    left: -100,
    right: 100,
    top: 100,
    bottom: -100,
    far: 390,
  });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.normalBias = 0.036;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  const wood = 0x633821,
    oak = 0x976340,
    coal = 0x241e1c,
    brass = 0xb48143,
    rust = 0x943a22,
    iron = 0x3a4344,
    bone = 0xddd1ae,
    glass = 0x182d33;
  const shapes = [
    new T.BoxGeometry(),
    new T.CylinderGeometry(0.44, 0.5, 1, 12),
    new T.DodecahedronGeometry(0.5),
    new T.TorusGeometry(0.425, 0.075, 6, 20),
    new T.ConeGeometry(0.5, 1, 6),
    new T.SphereGeometry(0.5, 12, 6),
  ];
  // Double wrap with crossing turns. Reuse the same tube at every ratline hitch.
  const turns = [];
  for (let i = 0; i <= 32; i++) {
    const a = (i * pi) / 8;
    turns.push(
      new V(0.048 * Math.cos(a), 0.006 * i - 0.096, 0.048 * Math.sin(a)),
    );
  }
  turns.push(
    new V(0.061, -0.065, 0.02),
    new V(0.03, -0.026, 0.065),
    new V(0, 0, 0.08),
  );
  shapes.push(
    new T.TubeGeometry(new T.CatmullRomCurve3(turns), 32, 0.014, 5, false),
  );
  const mat = new T.MeshStandardMaterial({
    vertexColors: true,
    side: T.DoubleSide,
    roughness: 0.87,
  });
  // Geometry-space grain and salt weathering, independent of UV layout.
  mat.onBeforeCompile = (s) => {
    s.vertexShader =
      "varying vec3 wp, timber;\n" +
      s.vertexShader.replace(
        "#include <project_vertex>",
        `vec4 coord=vec4(transformed,1.);
#ifdef USE_INSTANCING
coord=instanceMatrix*coord;
#endif
timber=coord.xyz;
wp=(modelMatrix*coord).xyz;
#include <project_vertex>`,
      );
    s.fragmentShader =
      `varying vec3 wp, timber;
float hash(vec3 p){p=fract(p*.1031);p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);}
float noise3(vec3 p){vec3 i=floor(p),u=fract(p);u=u*u*(3.-2.*u);vec3 a=vec3(1,0,0),b=a.yxz,c=a.yzx;return mix(mix(mix(hash(i),hash(i+a),u.x),mix(hash(i+b),hash(i+a+b),u.x),u.y),mix(mix(hash(i+c),hash(i+a+c),u.x),mix(hash(i+b+c),hash(i+a+b+c),u.x),u.y),u.z);}
` +
      s.fragmentShader.replace(
        "#include <color_fragment>",
        `#include <color_fragment>
float patina=noise3(wp*vec3(2.,.4,2.))*.58+noise3(wp*6.)*.28+noise3(wp*29.)*.14;
float warmth=smoothstep(.025,.16,diffuseColor.r-diffuseColor.b);
vec3 grainAxis=timber*vec3(41.,32.,1.7);
float grain=noise3(grainAxis+2.*noise3(timber*2.));
float nearFade=1.-smoothstep(5.,24.,distance(cameraPosition,wp));
diffuseColor.rgb*=mix(1.,.62+.76*grain,nearFade*warmth);
diffuseColor.rgb*=.57+.75*patina;diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.12,.045,.016),smoothstep(.65,.79,patina)*.66);`,
      );
  };
  let batches, patches, root;
  function begin(x, y, z, yaw, heel = 0, pitch = 0, scale = 1) {
    root = new T.Group();
    root.position.set(x, y, z);
    root.rotation.set(pitch, yaw, heel, "YXZ");
    root.scale.setScalar(scale);
    batches = shapes.map(() => []);
    patches = [];
    scene.add(root);
  }
  function put(k, m, c) {
    batches[k].push([m, new T.Color(c).multiplyScalar(0.73 + r() * 0.45)]);
  }
  function part(x, y, z, w, h, d, c, k = 0, a = 0, b = 0, f = 0) {
    put(
      k,
      new T.Matrix4()
        .makeRotationFromEuler(new T.Euler(a, b, f))
        .scale(new V(w, h, d))
        .setPosition(x, y, z),
      c,
    );
  }
  function beam(a, b, w, c, k = 0) {
    const p = new V(...a),
      v = new V(...b).sub(p);
    put(
      k,
      new T.Matrix4().compose(
        p.addScaledVector(v, 0.5),
        new T.Quaternion().setFromUnitVectors(
          new V(0, 1, 0),
          v.clone().normalize(),
        ),
        new V(w, v.length(), w),
      ),
      c,
    );
  }
  function line(a, b, sag, w = 0.042) {
    let p = a;
    for (let j = 1; j <= 12; j++) {
      const t = j / 12,
        q = a.map(
          (v, i) => v + (b[i] - v) * t - (i === 1 ? 4 * t * (1 - t) * sag : 0),
        );
      beam(p, q, w, coal, 1);
      p = q;
    }
  }
  function patch(fn, n, m, c) {
    const xyz = [],
      rgb = [],
      idx = [];
    for (let j = 0; j <= m; j++)
      for (let i = 0; i <= n; i++) {
        const k = xyz.length / 3;
        xyz.push(...fn(i / n, j / m));
        rgb.push(...new T.Color(c).toArray());
        if (i * j) idx.push(k - n - 2, k - n - 1, k, k - n - 2, k, k - 1);
      }
    const g = new T.BufferGeometry();
    g.setIndex(idx);
    g.setAttribute("position", new T.Float32BufferAttribute(xyz, 3));
    g.setAttribute("color", new T.Float32BufferAttribute(rgb, 3));
    g.computeVertexNormals();
    patches.push(g);
  }
  function end() {
    batches.forEach((list, k) => {
      if (!list.length) return;
      const geo = shapes[k];
      if (!geo.hasAttribute("color"))
        geo.setAttribute(
          "color",
          new T.Float32BufferAttribute(
            new Float32Array(geo.attributes.position.count * 3).fill(1),
            3,
          ),
        );
      const mesh = new T.InstancedMesh(geo, mat, list.length);
      list.forEach(([m, c], j) => {
        mesh.setMatrixAt(j, m);
        mesh.setColorAt(j, c);
      });
      root.add(mesh);
    });
    if (patches.length) root.add(new T.Mesh(mergeGeometries(patches), mat));
    root.children.forEach((o) => (o.castShadow = o.receiveShadow = true));
  }
  function hull(old, cut, kind) {
    const L = old ? 25 : 57,
      W = old ? 6.6 : 10,
      H = old ? 9 : 15;
    function point(u, v, t) {
      const bow = Math.max(0, u),
        stern = Math.max(0, -u),
        angle = v * 1.83;
      const width =
        W *
        Math.pow(Math.max(0.0001, 1 - bow ** (old ? 2 : 4)), 0.74) *
        (1 - stern ** 4 * 0.38);
      return [
        t *
          width *
          (old ? Math.sin(angle) : Math.pow(Math.sin(v * 1.59), 0.45)),
        v * H + v * (bow ** 4 * 3 + stern ** 5 * (old ? 4 : 1.2)),
        u * L - (1 - v) * bow ** 5 * 4,
      ];
    }
    const rows = old ? 20 : 10;
    for (const t of [-1, 1]) {
      for (let j = 0; j < rows; j++) {
        const end = cut ? 0.19 + r() * 0.14 : 1;
        // Split each strake at a torn edge, keeping a continuous void through both sides.
        const v = (j + 0.5) / rows;
        const gap = Math.sqrt(Math.max(0, 1 - ((v - 0.59) / 0.36) ** 2));
        const left = -0.1 - gap * (0.23 + r() * 0.09),
          right = -0.1 + gap * (0.2 + r() * 0.08);
        if (gap)
          for (const edge of [left, right]) {
            const tip = point(edge + (edge < -0.1 ? 1 : -1) * r() * 0.06, v, t);
            tip[0] += t * r() * (old ? 0.55 : 1.6);
            patch(
              (a, b) =>
                point(edge, (j + b) / rows, t).map(
                  (x, k) => x + a * (tip[k] - x),
                ),
              1,
              1,
              old ? oak : rust,
            );
          }
        for (const [lo, hi] of gap
          ? [
              [-1, left],
              [right, end],
            ]
          : [[-1, end]])
          for (let u = lo; u < hi; u += 0.2) {
            const span = Math.min(0.2, hi - u);
            if (span < 0.001) continue;
            const color = old
              ? kind === "navy"
                ? [12, 13, 16, 17].includes(j)
                  ? 0xe2ae59
                  : 0x192230
                : kind === "revenge"
                  ? [14, 18].includes(j)
                    ? 0x8a2b21
                    : 0x33201b
                  : kind === "dutchman"
                    ? pick([0x233c36, 0x36483b, 0x526350])
                    : pick([wood, oak, wood, 0x70432e])
              : j < 4
                ? rust
                : j === 9
                  ? bone
                  : pick([iron, 0x345154, 0x475857]);
            patch(
              (a, b) => point(u + a * span, (j + b) / rows, t),
              8,
              2,
              color,
            );
          }
      }
      for (let j = 0; j <= (old ? 32 : 42); j++) {
        const u = -1 + (j * (cut ? 1.34 : 2)) / (old ? 32 : 42);
        let last = point(u, 0, t);
        for (let i = 1; i <= 12; i++) {
          const p = point(u, i / 12, t);
          if (Math.abs(u + 0.1) < 0.155 && i >= 4 && i <= 9 + (j % 3)) {
            last = p;
            continue;
          }
          p[0] *= 0.994;
          beam(last, p, old ? 0.25 : 0.42, old ? coal : 0x633e30);
          last = p;
        }
        if (cut && u > 0.18) {
          beam(point(u, 1, t), point(u, 1, -t), 0.4, rust);
          continue;
        }
        const [x, y, z] = point(u, 1, t);
        if (u < -0.79) continue;
        part(x, y + 0.61, z, 0.105, 1.24, 0.105, old ? wood : iron);
        if (j && !(u < -0.79)) {
          const [px, py, pz] = point(
            u - (cut ? 1.34 : 2) / (old ? 32 : 42),
            1,
            t,
          );
          for (const h of [0.57, 1.18])
            beam(
              [px, py + h, pz],
              [x, y + h, z],
              old ? 0.11 : 0.069,
              old ? oak : iron,
            );
        }
        if (Math.abs(u + 0.1) > 0.36 && old && j % 2 === 0 && u < 0.8) {
          const [x, y, z] = point(u, 0.8, t);
          part(x, y, z, 0.26, 0.93, 1.02, coal);
          part(x, y + 0.51, z, 0.44, 0.13, 1.24, oak);
        }
      }
      for (const v of old ? [0.42, 0.68, 0.91, 1] : [0.39, 0.97])
        for (let j = 0; j < (cut ? 38 : 60); j++) {
          const a = point(j / 30 - 1, v, t),
            b = point((j + 1) / 30 - 1, v, t);
          if (v < 0.9 && Math.abs(j / 30 - 0.9) < 0.24) continue;
          beam(a, b, 0.19, old ? (v === 0.91 ? brass : coal) : rust);
        }
    }
    // Longitudinal planks follow the sheer. A continuous darker subdeck fills the caulking gaps.
    patch(
      (a, b) => {
        const p = point(2 * a - 1, 1, 2 * b - 1);
        p[1] -= 0.055;
        return p;
      },
      80,
      1,
      coal,
    );
    // Parallel strakes clipped at the waterway rather than converging at the bow.
    for (let i = -30; i < 30; i++) {
      const x = i * 0.216,
        offset = ((i + 32) % 4) * 1.54;
      for (let start = -25 - offset; start < 25; start += 6.16) {
        const lo = Math.max(-25, start),
          hi = Math.min(25, start + 6.15);
        if (hi <= lo) continue;
        patch(
          (a, b) => {
            const z = lo + (hi - lo) * a,
              [width, y] = point(z / 25, 1, 1);
            return [
              T.MathUtils.clamp(x + 0.004 + b * 0.208, -width, width),
              y,
              z,
            ];
          },
          10,
          1,
          pick([0x886044, 0x986e4a, 0x805839, 0xa37851]),
        );
        if (lo > -25 && Math.abs(x) + 0.25 < point(lo / 25, 1, 1)[0])
          for (const h of [-0.048, 0.048]) {
            const z = lo + 0.071;
            part(
              x + 0.108 + h,
              point(z / 25, 1, 1)[1],
              z,
              0.032,
              0.009,
              0.032,
              coal,
              1,
            );
          }
      }
    }
    for (const z of [-10, 5]) {
      const y = point(z / 25, 1, 0)[1];
      part(0, y + 0.08, z, 3.32, 0.26, 4, coal);
      for (const t of [-1, 1]) {
        part(1.56 * t, y + 0.35, z, 0.2, 0.28, 4, oak);
        part(0, y + 0.35, z + t * 1.9, 2.92, 0.28, 0.2, oak);
      }
      for (let i = -6; i <= 6; i++)
        part(i * 0.225, y + 0.27, z, 0.09, 0.12, 3.6, wood);
      for (let i = -8; i <= 8; i++)
        part(0, y + 0.38, z + i * 0.215, 2.92, 0.1, 0.085, oak);
    }
    for (const t of [-1, 1]) {
      for (let i = -9; i <= 9; i++) {
        const u = i * 0.09;
        for (const v of [0.91, 0.99]) {
          const [x, y, z] = point(u, v, t);
          part(x, y, z, 0.16, 0.13, 0.13, brass, 5);
        }
        if (i % 3 === 0) {
          const [x, y, z] = point(u, 1, t);
          part(x * 0.91, y + 0.24, z, 0.32, 0.68, 0.36, wood);
          part(x * 0.91, y + 0.62, z, 0.53, 0.18, 0.52, oak);
        }
      }
      for (let i = 0; i < 6; i++)
        part(
          3 * t,
          9.045,
          1,
          1.65 - i * 0.22,
          0.59,
          1.65 - i * 0.22,
          0xb68b54,
          3,
          pi / 2,
        );
    }
    // Fluted capstan with a banded drum and removable bars.
    part(0, 9.62, 1, 0.94, 1.48, 0.94, wood, 1);
    for (const y of [9.16, 10.17, 10.42])
      part(0, y, 1, 1.4, 0.18, 1.4, iron, 1);
    for (let i = 0; i < 12; i++) {
      const a = (i * pi) / 6,
        x = Math.sin(a),
        z = Math.cos(a);
      beam(
        [x * 0.6, 9.1, 1 + z * 0.6],
        [x * 0.45, 10.25, 1 + z * 0.45],
        0.15,
        oak,
      );
      if (i % 3 === 0)
        beam([0, 10.31, 1], [x * 1.9, 10.31, 1 + z * 1.9], 0.12, oak);
    }
    patch((a, b) => point(-1, a, 2 * b - 1), 12, 1, old ? wood : rust);
    return point;
  }
  // Tiered stern galleries with curved transoms and individually framed lights.
  function gallery(kind, point) {
    const ghost = kind === "dutchman",
      navy = kind === "navy",
      trim = ghost ? 0x648e78 : navy ? 0xdaaa56 : 0xc4863d,
      paint = ghost ? 0x223f39 : navy ? 0x172539 : 0x651e17;
    const tiers = navy ? 2 : 1;
    // Close the wedge between the sloping quarterdeck and the flat gallery sill.
    for (const side of [-1, 1])
      patch(
        (a, b) => {
          const p = point(-1 + a * 0.164, 1, side);
          return [side * 4, p[1] + (13 - p[1]) * b, p[2]];
        },
        12,
        1,
        paint,
      );
    patch((a, b) => [8 * a - 4, 10.65 + 2.35 * b, -20.9], 1, 1, paint);
    for (let j = 0; j < tiers; j++) {
      const y = 13 + j * 1.65,
        w = 4.04 + j * 0.12;
      part(0, y + 0.825, -23, w * 2, 1.41, 4.2, paint);
      part(0, y, -23, w * 2 + 0.6, 0.24, 5, trim);
      for (let i = -5; i <= 5; i++) {
        const x = (i * w) / 6;
        part(x, y + 0.8, -25.13, w / 7, 1.1, 0.12, ghost ? 0x69aaa0 : glass);
        for (const t of [-1, 1])
          part(x + (t * w) / 14, y + 0.8, -25.22, 0.08, 1.29, 0.13, trim);
        part(x, y + 0.83, -25.23, w / 7, 0.065, 0.13, trim);
      }
      for (const t of [-1, 1]) {
        for (let k = 0; k < 4; k++)
          part(t * w, y + 0.78, -24.45 + k, 0.14, 1, 0.72, glass);
        beam(
          [t * (w + 0.22), y, -25.25],
          [t * (w - 0.45), y - 1.7, -24],
          0.24,
          trim,
        );
      }
    }
    const top = 13 + tiers * 1.65;
    for (let i = -12; i < 12; i++) {
      const crown = (k) => [
        k * 0.35,
        top + 1.75 * Math.cos((k * pi) / 24),
        -25.16,
      ];
      beam(crown(i), crown(i + 1), 0.24, trim);
      beam([i * 0.35, top - 0.12, -25], crown(i), 0.34, paint);
    }
    for (const t of [-1, 1]) {
      beam([t * 4, top - 0.35, -24], [t * 4, top + 1.6, -24], 0.16, trim);
      part(
        t * 4,
        top + 1.4,
        -24,
        0.75,
        1,
        0.75,
        ghost ? 0x77c3ac : 0xe9ac51,
        1,
      );
      part(t * 4, top + 2, -24, 0.92, 0.26, 0.92, coal, 1);
      for (let j = 0; j < 14; j++) {
        const u = 0.32 + j * 0.047,
          p = point(u, 1, t);
        if (ghost) {
          const q = [p[0] * 1.2, p[1] + 1 + r() * 3, p[2] + 1];
          beam(p, q, 0.32, 0x46594a);
          beam(q, [q[0] * 0.87, q[1] + 0.65, q[2] + 1], 0.16, 0x718674);
        }
      }
      if (ghost)
        for (let j = 0; j < 44; j++) {
          const p = point(r() * 1.85 - 0.94, 1, t);
          let last = p;
          for (let k = 1; k <= 5; k++) {
            const q = [
              p[0] + t * Math.sin(k * 0.56) * 0.9,
              p[1] - k * 0.83,
              p[2] + 0.28 * Math.sin(k + j),
            ];
            beam(last, q, 0.26 - k * 0.035, 0x375749);
            last = q;
          }
        }
    }
    if (!navy) line([0, top, -24], [-1, 26, -15.2], 0.52, 0.09);
    if (navy)
      for (const [z, h] of [
        [-2, 37],
        [12, 31],
      ]) {
        const foot = [-1, h, z + 0.8];
        beam(foot, [-1, h + 4, z + 0.8], 0.24, wood, 1);
        beam([-1, h + 3, z + 0.8], [-1, h + 3, z + 1.85], 0.18, oak);
        beam([-5, h + 3, z + 1.85], [3, h + 3, z + 1.85], 0.19, oak, 1);
        sail("navy", (u, v, d) => [
          u * 4 - 1,
          h + 3 - v * 2.8,
          z + 1.85 + d * 0.55 + v * 0.65,
        ]);
      }
  }
  // Wheel, drum and tiller falls on the quarterdeck. All offsets are local to the axle.
  const quarterHeight = 11.85;
  function quarters(point, kind) {
    const y = quarterHeight,
      paint =
        kind === "navy" ? 0x243448 : kind === "dutchman" ? 0x28473e : 0x562b1d;
    // Raised planked deck on transverse beams and stanchions.
    for (let i = -20; i < 20; i++)
      part(
        (i + 0.5) * 0.22,
        y - 0.07,
        -16.45,
        0.214,
        0.14,
        8.9,
        i % 3 ? oak : wood,
      );
    for (let z = -20; z <= -12; z += 2) {
      part(0, y - 0.25, z, 8.8, 0.22, 0.22, wood);
      for (const s of [-1, 1]) {
        beam(
          [s * 4, point(z / 25, 1, s)[1], z],
          [s * 4, y - 0.36, z],
          0.24,
          wood,
        );
        beam([s * 4, y - 1, z], [s * 3.25, y - 0.36, z], 0.17, oak);
        if (z >= -18) part(s * 4.29, y + 0.49, z, 0.13, 1.1, 0.13, wood);
      }
    }
    for (const s of [-1, 1]) {
      for (const h of [0.51, 1])
        part(s * 4.29, y + h, -15, 0.13, 0.12, 6.05, oak);
      for (let i = 0; i < 10; i++)
        part(
          s * 3,
          y - 0.18 - i * 0.275,
          -11.86 + i * 0.27,
          1.14,
          0.09,
          0.27,
          oak,
        );
      for (const t of [-1, 1]) {
        const x = s * 3 + t * 0.51;
        beam([x, y - 0.1, -12], [x, 9, -9.35], 0.14, wood);
        beam([x, y + 0.92, -12], [x, 10, -9.35], 0.09, oak);
        for (let j = 0; j < 3; j++)
          part(
            x,
            y + 0.41 - 1.4 * j,
            -12 + 1.325 * j,
            0.075,
            1.04,
            0.075,
            wood,
          );
      }
      // Side panelling and forward bulkhead with glazed lights.
      for (let i = 0; i < 12; i++)
        part(s * 4.12, y + 1.36, -20.78 + i * 0.24, 0.16, 2.72, 0.237, paint);
      for (let i = 0; i < 17; i++)
        if (i < 7 || i > 10)
          part(
            s * (0.123 + i * 0.246),
            y + 1.36,
            -18.03,
            0.243,
            2.72,
            0.16,
            paint,
          );
      for (const x of [0.59, 3.39]) {
        part(s * x, y + 1.5, -17.93, 0.8, 1.1, 0.05, glass);
        for (const j of [-1, 0, 1]) {
          part(s * x + j * 0.4, y + 1.5, -17.89, 0.046, 1.16, 0.05, brass);
          part(s * x, y + 1.5 + j * 0.55, -17.89, 0.83, 0.045, 0.05, brass);
        }
      }
      for (let i = 0; i < 4; i++)
        part(s * (1.845 + i * 0.246), y + 1.07, -18, 0.242, 2.14, 0.12, oak);
      part(s * 1.88, y + 1, -17.9, 0.105, 0.105, 0.105, brass, 5);
      for (const h of [0.32, 1.8])
        part(s * 2.45, y + h, -17.92, 0.43, 0.08, 0.04, iron);
    }
    for (const s of [-1, 1])
      part(s * 2.214, y + 2.43, -18, 0.984, 0.58, 0.16, paint);
    part(0, y + 2.8, -19.43, 8.9, 0.16, 3.1, oak);
    part(0, y + 2.66, -17.91, 8.75, 0.1, 0.15, brass);
    for (let i = -9; i <= 9; i++)
      part(i * 0.47, y + 3.29, -18, 0.075, 0.82, 0.075, wood);
    part(0, y + 3.72, -18, 8.7, 0.1, 0.13, oak);
    helm();
  }
  function bow(point) {
    const spar = (z) => [0, 9 + (8 * (z - 15)) / 22, z];
    beam(spar(15), spar(37), 0.55, oak, 1);
    // Stem follows the actual forward hull profile into the knee of the head.
    for (let i = 0; i < 16; i++)
      beam(point(1, i / 16, 0), point(1, (i + 1) / 16, 0), 0.36, wood);
    for (let i = 0; i < 15; i++) {
      const q = i / 14,
        z = 24 + q * 5;
      beam([0, 8.75 + q * 4.64, z], [0, 11.7 + q * 1.95, z], 0.36, wood);
    }
    for (const s of [-1, 1]) {
      const rail = (i, h) => {
        const f = i / 20;
        return [
          s * (2.64 - 2.34 * f),
          10.62 + f * 2.9 - 0.84 * Math.sin(f * pi) + h * (1 - f),
          22 + 7 * f,
        ];
      };
      for (let i = 0; i < 20; i++) {
        for (const h of [0, 1.12])
          beam(rail(i, h), rail(i + 1, h), 0.145, h ? brass : oak);
        if (i % 3 === 0) {
          beam(rail(i, 0), rail(i, 1.12), 0.105, wood);
          beam(rail(i, 0), [0, rail(i, 0)[1], rail(i, 0)[2]], 0.12, wood);
        }
      }
      const eye = point(0.8, 0.94, s);
      part(...eye, 0.29, 0.29, 0.29, iron, 3, 0, pi / 2);
      line(eye, spar(35), 0.38, 0.064);
    }
    for (const z of [17, 21]) beam(point(z / 25, 1, 0), spar(z), 0.44, wood);
    for (const start of [25.4, 27.15])
      for (let j = 0; j < 8; j++) {
        const z = start + j * 0.08,
          h = spar(z)[1],
          low = 8.75 + (z - 24) * 0.928;
        const loop = (a) => [0.315 * Math.cos(a), h + 0.315 * Math.sin(a), z];
        for (let k = 0; k < 8; k++)
          beam(loop((k * pi) / 8), loop(((k + 1) * pi) / 8), 0.063, coal, 1);
        for (const s of [-1, 1])
          beam(loop(s < 0 ? pi : 0), [s * 0.19, low, z], 0.063, coal, 1);
        beam([-0.19, low, z], [0.19, low, z], 0.063, coal, 1);
      }
    line([0, 9, 24], spar(34), 0.16, 0.09);
    line(spar(35), [-1, 31, 12.8], 0.49, 0.075);
  }
  function helm() {
    const z = -13.72,
      y = quarterHeight + 1.16;
    for (const s of [-1, 1]) {
      const q = z + 0.53 + s * 0.37;
      part(0, y - 0.62, q, 0.19, 1.49, 0.17, wood);
      for (const t of [-1, 1])
        beam([t * 0.54, quarterHeight, q], [0, y - 0.21, q], 0.113, oak);
      part(0, y, q, 0.29, 0.28, 0.21, brass, 1, pi / 2);
    }
    beam([0, y, z - 0.16], [0, y, z + 1.07], 0.135, iron, 1);
    beam([0, y, z + 0.25], [0, y, z + 0.81], 0.36, wood, 1);
    for (let i = 0; i < 13; i++)
      part(0, y, z + 0.29 + i * 0.04, 0.43, 0.43, 0.26, 0xb08b5f, 3);
    for (const t of [-1, 1]) {
      const q = z + (t < 0 ? 0.29 : 0.77);
      line([t * 0.19, y, q], [t * 0.46, quarterHeight, q], 0.04, 0.039);
    }
    for (let i = 0; i < 10; i++) {
      const angle = (i * pi) / 5,
        rad = (d, a = angle) => [d * Math.cos(a), y + d * Math.sin(a), z];
      beam(rad(0.09), rad(0.92), 0.054, oak, 1);
      for (const [d, w, c] of [
        [0.21, 0.09, wood],
        [0.54, 0.083, wood],
        [0.74, 0.081, brass],
        [0.82, 0.093, oak],
        [0.91, 0.085, oak],
      ])
        beam(rad(d - 0.028), rad(d + 0.028), w, c, 1);
      for (let k = 0; k < 6; k++) {
        const a = angle + (k * pi) / 30;
        beam(rad(0.65, a), rad(0.65, a + pi / 30), 0.108, wood);
        beam(rad(0.711, a), rad(0.711, a + pi / 30), 0.021, brass, 1);
      }
      const [x, h] = rad(0.65);
      part(x, h, z + 0.059, 0.035, 0.035, 0.025, brass, 5);
    }
    part(0, y, z, 0.33, 0.23, 0.33, wood, 1, pi / 2);
    part(0, y, z - 0.123, 0.21, 0.052, 0.21, brass, 1, pi / 2);
  }
  function rig(z, H, point) {
    const axis = (y) => {
      const f = (y - 8) / (H - 8);
      return [-f, y, z + 0.8 * f];
    };
    const top = H * 0.71;
    const deck = z === -16 ? quarterHeight : point(z / 25, 1, 0)[1];
    for (const [h, w, c] of [
      [0, 1.34, wood],
      [0.12, 1.16, iron],
      [0.24, 1.02, oak],
    ])
      beam(axis(deck + h), axis(deck + h + 0.12), w, c, 1);
    // Fife rail and turned belaying pins aft of the mast.
    for (const side of [-1, 1])
      part(side * 0.95, deck + 0.47, z - 0.85, 0.17, 1.14, 0.17, wood);
    part(0, deck + 0.91, z - 0.85, 2.28, 0.13, 0.22, oak);
    for (let i = -4; i <= 4; i++) {
      const x = i * 0.19;
      part(x, deck + 0.9, z - 0.85, 0.044, 0.44, 0.044, wood, 1);
      part(x, deck + 1.09, z - 0.85, 0.076, 0.165, 0.076, oak, 5);
    }
    // Separate spars and iron hoops, sized to the taper of each section.
    for (const [lo, hi, d] of [
      [8, top, 0.76],
      [top, H - 3, 0.48],
      [H - 3, H, 0.29],
    ]) {
      beam(axis(lo), axis(hi), d, oak, 1);
      for (let y = lo + 0.27; y < hi; y += 1.48) {
        const width = d * (1 - (0.12 * (y - lo)) / (hi - lo));
        beam(axis(y), axis(y + 0.095), width + 0.055, iron, 1);
        if (y < top)
          for (let i = 0; i < 4; i++)
            beam(
              axis(y + 0.11 + i * 0.034),
              axis(y + 0.142 + i * 0.034),
              width + 0.032,
              wood,
              1,
            );
      }
    }
    const [cx, , cz] = axis(top);
    // Running tackle leading from the trestletrees to the outer belaying pins.
    for (const side of [-1, 1]) {
      const x = 0.76 * side,
        q = z - 0.85,
        high = top - 0.73;
      line(
        [cx + side * 0.92, top - 0.14, cz - 0.6],
        [x, high + 0.18, q],
        0.03,
        0.052,
      );
      part(x, high, q, 0.28, 0.45, 0.185, wood, 5);
      part(x, high, q, 0.31, 0.49, 0.14, coal, 3);
      for (const t of [-1, 1])
        line(
          [x + t * 0.089, high, q],
          [x + t * 0.07, deck + 1, q],
          0.025,
          0.029,
        );
      for (let i = 0; i < 5; i++)
        part(
          x,
          deck + 0.69,
          q - 0.12 - i * 0.039,
          0.32,
          0.76,
          0.25,
          0xb58a55,
          3,
        );
      beam([x, deck + 1, q], [x, deck + 1, q - 0.29], 0.043, oak, 1);
    }
    for (let i = -5; i <= 5; i++)
      part(cx + i * 0.23, top, cz, 0.221, 0.13, 2.03 - 0.025 * i * i, oak);
    for (const side of [-1, 1]) {
      beam(
        [cx - 1.23, top - 0.14, cz + side * 0.6],
        [cx + 1.23, top - 0.14, cz + side * 0.6],
        0.16,
        wood,
      );
      beam(
        axis(top - 1.55),
        [cx + side, top - 0.14, cz + side * 0.6],
        0.16,
        wood,
      );
      const ropes = [];
      for (let j = 0; j < 5; j++) {
        const u = (z - 3.6 + j * 1.02) / 25,
          [x, y, q] = point(u, 1, side),
          foot = x + side * 0.46;
        beam([x, y - 0.2, q], [foot, y - 0.2, q], 0.18, wood);
        beam(point(u, 0.81, side), [foot, y - 0.2, q], 0.072, iron);
        // Paired deadeyes and three passes of lighter lanyard.
        for (const h of [0.04, 0.73]) {
          part(foot, y + h, q, 0.36, 0.19, 0.36, wood, 1, 0, 0, pi / 2);
          part(foot, y + h, q, 0.395, 0.09, 0.395, coal, 1, 0, 0, pi / 2);
        }
        for (const offset of [-0.087, 0, 0.087])
          beam(
            [foot, y + 0.1, q + offset],
            [foot, y + 0.68, q + offset],
            0.034,
            0xc69d69,
            1,
          );
        const a = [foot, y + 0.85, q],
          b = [cx + side * 1.05, top, cz + (j - 2) * 0.29];
        beam(a, b, 0.072, coal, 1);
        ropes.push({ a, b });
        if (j % 2 === 0) beam(b, axis(H - 1), 0.044, coal, 1);
      }
      for (let y = 11.85; y < top - 0.44; y += 0.41) {
        const knots = ropes.map(({ a, b }) =>
          a.map((v, i) => v + ((b[i] - v) * (y - a[1])) / (top - a[1])),
        );
        for (const knot of knots)
          part(...knot, 1, 0.72, 1, 0x986d41, 6, 0, 0, side * 0.36);
        for (let i = 1; i < 5; i++) {
          const a = knots[i - 1],
            b = knots[i],
            mid = a.map((v, k) => (v + b[k]) / 2);
          mid[1] -= 0.079 * (b[2] - a[2]);
          beam(a, mid, 0.026, 0x735236, 1);
          beam(mid, b, 0.026, 0x735236, 1);
        }
      }
    }
  }
  function galleon(kind) {
    const point = hull(true, false, kind);
    gallery(kind, point);
    quarters(point, kind);
    bow(point);
    for (const [z, H, w] of [
      [-16, 26, 6],
      [-2, 37, 11],
      [12, 31, 8],
    ]) {
      const tip = [-1, H, z + 0.8];
      rig(z, H, point);
      const yardZ = z + 1.85,
        step = (H - 14) / 3,
        rake = (r() - 0.5) * 0.075;
      for (let j = 0; j < 3; j++) {
        const y = H - 2 - j * step,
          span = w * (0.55 + j * 0.225),
          f = (y - 8) / (H - 8);
        beam([-f, y, z + 0.8 * f], [-1, y, yardZ], 0.23, oak);
        beam(
          [-1 - span, y - span * rake, yardZ],
          [-1 + span, y + span * rake, yardZ],
          0.22,
          wood,
          1,
        );
        for (const t of [-1, 1])
          line([t * span - 1, y + t * span * rake, yardZ], tip, 0.18);
        sail(kind, (u, v, d) => [
          u * span - 1,
          y + u * span * rake - v * (step - 0.8),
          yardZ + d * span * 0.14 + v * 0.65,
        ]);
      }
    }

    line([-1, 37, -1.2], [-1, 31, 12.8], 2);
    line([-1, 37, -1.2], [-1, 26, -15.2], 1.4);
  }
  function schooner() {
    const point = hull(true, false, "schooner");
    quarters(point, "schooner");
    gallery("schooner", point);
    for (const z of [-9, 9]) {
      const head = [0, z < 0 ? 34 : 28, z];
      beam([0, 8, z], head, 0.56, oak, 1);
      const peak = [0, head[1] - 3, z - 12];
      beam([0, head[1] - 7, z], peak, 0.32, wood, 1);
      const boom = z < 0 ? 16.6 : 13;
      beam([0, boom, z], [0, boom, z - 12], 0.34, wood, 1);
      line(head, peak, 0.35);
      for (const t of [-1, 1])
        for (const dz of [-3, 0, 3]) line(head, [t * 4, 9, z + dz], 0.35, 0.07);
      sail("schooner", (u, v, d) => {
        const f = (u / (1 + 0.12 * v) + 1) / 2,
          top = head[1] - 7 + 4 * f;
        return [d, top - (top - boom) * v, z - 12 * f];
      });
    }
    line([0, 34, -9], [0, 28, 9], 0.65);
    line([0, 28, 9], [0, 12, 25], 0.4);
  }
  const wet = new T.Group();
  scene.add(wet);
  function build(ocean) {
    state = seed;
    const start = scene.children.length;
    // Sand banks follow the local keel, with a sheltered drift and a scoured flank.
    const banks = [];
    function bank(x, z, yaw, length, width, height) {
      banks.push({
        x,
        z,
        c: Math.cos(yaw),
        s: Math.sin(yaw),
        length,
        width,
        height,
      });
    }
    function bed(x, z) {
      let h =
        0.78 * Math.sin(x * 0.13 + z * 0.092 + Math.sin(x * 0.09)) +
        0.32 * Math.sin(z * 0.31 + x * 0.09) +
        0.075 * Math.sin(z * 2.5 + x * 0.46);
      for (const b of banks) {
        const dx = x - b.x,
          dz = z - b.z,
          u = (dx * b.s + dz * b.c) / b.length;
        if (Math.abs(u) > 1.65) continue;
        const side = (dx * b.c - dz * b.s) / b.width;
        const ridge = side + 0.82 + 0.19 * Math.sin(6 * u);
        h +=
          (ocean ? 0.48 : 1) *
          b.height *
          Math.exp(-(u ** 4) / 1.4) *
          (Math.exp(-ridge * ridge * 0.56) *
            (0.73 + 0.26 * Math.sin(4 * u + 0.5)) +
            0.78 * Math.exp(-((u - 0.81) ** 2) * 9 - side * side * 0.42));
      }
      return h;
    }
    for (const [x, z, yaw, heel, pitch, s, kind] of [
      [0, 0, 0.53, -0.22, 0.046, 1],
      [-67, -48, -0.77, 0.57, -0.11, 0.89, "schooner"],
      [94, 86, 2, 0.83, 0.06, 0.77],
      [76, -55, -0.16, 0.21, -0.044, 1.28, "navy"],
      [-57, 43, 1.27, -0.23, 0.09, 1.14, "revenge"],
      [4, -95, 1.54, -0.24, 0.04, 1.16, "dutchman"],
      [-94, 3, 0.14, 0.72, -0.16, 0.95],
      [9, 83, 1.78, -0.48, 0.14, 1.1],
      [103, 12, 0.9, 0.38, -0.1, 0.86, "navy"],
    ]) {
      begin(
        x,
        (ocean ? -2 : -3.6) * s,
        z,
        yaw,
        heel + (ocean ? 0.11 : 0),
        pitch,
        s,
      );
      bank(x, z, yaw, 25 * s, 7 * s, kind ? 3 : 4);
      if (kind === "schooner") schooner();
      else galleon(kind);
      end();
    }
    begin(0, 0, 0, 0);
    for (let i = 0; i < 2500; i++) {
      const x = r() * 260 - 130,
        z = r() * 260 - 130,
        size = r() ** 4 * 2 + 0.09;
      part(
        x,
        bed(x, z) - 0.06,
        z,
        size,
        size * 0.71,
        size * 0.82,
        pick([0x977155, 0x59493e, 0xa89677]),
        2,
        r(),
        r(),
        r(),
      );
    }
    for (let i = 0; i < 72; i++) {
      const a = r() * pi * 2;
      part(
        160 * Math.cos(a),
        0,
        160 * Math.sin(a),
        32 + r() * 52,
        20 + r() * 58,
        43,
        0x725648,
        2,
        r(),
        r(),
        r(),
      );
    }
    for (let i = 0; i < 130; i++) {
      const x = r() * 90 - 45,
        z = r() * 90 - 45;
      const half = 0.5 + r() * 3,
        angle = r() * pi,
        dx = half * Math.sin(angle),
        dz = half * Math.cos(angle);
      beam(
        [x - dx, bed(x - dx, z - dz) - 0.04, z - dz],
        [x + dx, bed(x + dx, z + dz) - 0.04, z + dz],
        0.36,
        wood,
      );
    }
    if (ocean)
      for (let i = 0; i < 840; i++) {
        const x = r() * 160 - 80,
          z = r() * 170 - 85;
        for (let k = 0; k < 7; k++)
          part(
            x + r(),
            bed(x, z) + 0.32,
            z + r(),
            0.18,
            1 + r() * 3,
            0.09,
            pick([0x1d7862, 0x6b904a]),
            4,
            r() - 0.5,
            r(),
            r() - 0.5,
          );
        if (i % 3 === 0) {
          const c = pick([0xdc6352, 0xe5933d, 0x96374c]);
          for (let j = 0; j < 7; j++) {
            const u = x + r() * 2,
              h = bed(x, z) + 1 + r() * 1.5;
            beam([x, bed(x, z), z], [u, h, z + 0.45], 0.14, c, 1);
            beam([u, h, z + 0.45], [u + 0.4, h + 0.55, z + 0.54], 0.09, c, 1);
          }
        }
      }
    end();
    const sand = new T.PlaneGeometry(440, 440, 480, 480).rotateX(-pi / 2),
      p = sand.attributes.position,
      col = [];
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i),
        z = p.getZ(i),
        h = bed(x, z);
      p.setY(i, h);
      col.push(
        ...new T.Color(ocean ? 0x839a88 : 0xe2ae72)
          .multiplyScalar(0.83 + r() * 0.19 + h * 0.025)
          .toArray(),
      );
    }
    sand.setAttribute("color", new T.Float32BufferAttribute(col, 3));
    sand.computeVertexNormals();
    const terrain = new T.Mesh(
      sand,
      new T.MeshStandardMaterial({ vertexColors: true }),
    );
    terrain.receiveShadow = true;
    scene.add(terrain);
    return scene.children.slice(start);
  }
  const worlds = [build(false), build(true)];
  const particles = [];
  for (let i = 0; i < 3300; i++)
    particles.push(r() * 180 - 90, r() * 52, r() * 180 - 90);
  const motes = new T.Points(
    new T.BufferGeometry().setAttribute(
      "position",
      new T.Float32BufferAttribute(particles, 3),
    ),
    new T.PointsMaterial({
      size: 0.078,
      transparent: true,
      opacity: 0.49,
      color: 0xbfffff,
    }),
  );
  wet.add(motes);
  const water = new T.Mesh(
    new T.PlaneGeometry(500, 500),
    new T.ShaderMaterial({
      side: T.DoubleSide,
      uniforms: { time: { value: 0 } },
      vertexShader: `varying vec2 p;void main(){p=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec2 p;uniform float time;void main(){float w=sin(p.x*.62+time+sin(p.y))*.16+sin(p.y*1.6+sin(p.x)+time)*.1;gl_FragColor=vec4(mix(vec3(.014,.15,.21),vec3(.31,.93,.97),(.58+w)*exp(-length(p)*.013)),1.);}`,
    }),
  );
  water.rotation.x = pi / 2;
  water.position.y = 49;
  wet.add(water);
  const views = [
    [49, 15, 17, 0, 13, 0],
    [126, 17, -87, 76, 15, -55],
    [23, 4, -11, 1, 2, -3],
    [-32, 12, -25, -67, 9, -48],
    [-88, 16, 84, -57, 12, 43],
    [-39, 15, -52, 4, 15, -95],
    [8, 8, -2, 0, 7, -2],
    [1, 11, -9, -5, 9, -12.7],
    [30, 11, 20, 16, 8, 21],
    [6, 13, -17, -6, 9, -15],
    [119, 128, 140, 0, 0, -12],
  ];
  let ocean = false,
    selected = 0;
  const buttons = [...document.querySelectorAll("footer button")],
    modes = [...document.querySelectorAll("nav button")];
  function view(i) {
    selected = i;
    camera.position.fromArray(views[i]);
    controls.target.fromArray(views[i], 3);
    buttons.forEach((o, j) => o.classList.toggle("on", i === j));
    controls.update();
  }
  function switchWorld(i) {
    ocean = !!i;
    wet.visible = ocean;
    worlds.forEach((list, j) => list.forEach((o) => (o.visible = i === j)));
    modes.forEach((o, j) => o.classList.toggle("on", i === j));
    const haze = ocean ? 0x09526a : 0xffdeb2;
    scene.fog = new T.FogExp2(haze, ocean ? 0.014 : 0.006);
    scene.background = new T.Color(haze);
    sky.color.set(ocean ? 0x7fefff : 0xcce3ff);
    sky.groundColor.set(ocean ? 0x126886 : 0xca845b);
    sky.intensity = ocean ? 1.8 : 1.22;
    sun.color.set(ocean ? 0x73faff : 0xffd2a2);
    sun.intensity = ocean ? 3.6 : 3.15;
    document.body.style.setProperty("--accent", ocean ? "#77f4e6" : "#ffc06f");
    document.querySelector("#location").textContent = ocean
      ? "02 / SUBMERGED · 49 M"
      : "01 / STRANDED · DRY BASIN";
    renderer.shadowMap.needsUpdate = true;
    view(selected);
  }
  buttons.forEach((o, j) => (o.onclick = () => view(j)));
  modes.forEach((o, j) => (o.onclick = () => switchWorld(j)));
  switchWorld(0);
  const keys = new Set();
  onkeydown = (e) => keys.add(e.code);
  onkeyup = (e) => keys.delete(e.code);
  onblur = () => keys.clear();
  onresize = () => {
    renderer.setSize(innerWidth, innerHeight);
    renderer.setPixelRatio(Math.min(1.5, devicePixelRatio));
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
  };
  onresize();
  let last = 0;
  renderer.setAnimationLoop((t) => {
    const dt = Math.min(0.07, (t - last) * 0.001);
    last = t;
    const delta = new V(
      keys.has("KeyD") - keys.has("KeyA"),
      0,
      keys.has("KeyS") - keys.has("KeyW"),
    )
      .applyAxisAngle(new V(0, 1, 0), controls.getAzimuthalAngle())
      .multiplyScalar(dt * 19);
    controls.target.add(delta);
    camera.position.add(delta);
    controls.update();
    if (ocean) {
      camera.position.y = Math.min(46, camera.position.y);
      water.material.uniforms.time.value = t * 0.0006;
      motes.position.y = 2 * Math.sin(t * 0.0005);
    }
    scene.fog.density =
      (ocean ? 0.014 : 0.006) *
      Math.min(1, 70 / camera.position.distanceTo(controls.target));
    wind.value += dt * (ocean ? 0.72 : 2.4);
    {
      renderer.render(scene, camera);
    }
  });
});
