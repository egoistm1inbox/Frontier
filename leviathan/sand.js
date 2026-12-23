import * as T from "three";
// Intersect each articulated spine with the original sand height field.
// Each crossing keeps a separate, slowly collapsing cavity on both the road and dunes.
export function excavation(scene, sand, road, height) {
  // World-space contact history shared by the road and dune shaders.
  const size = 768,
    scale = size / 240;
  const pixels = new Uint8Array(size * size);
  const tracks = new T.DataTexture(pixels, size, size, T.RedFormat);
  tracks.magFilter = tracks.minFilter = T.LinearFilter;
  let fade = 0;
  function stamp(p, r) {
    const x = p.x * scale + size / 2,
      z = p.z * scale + size / 2,
      w = r * scale;
    for (
      let j = Math.max(0, Math.floor(z - w));
      j <= Math.min(size - 1, z + w);
      j++
    ) {
      for (
        let i = Math.max(0, Math.floor(x - w));
        i <= Math.min(size - 1, x + w);
        i++
      ) {
        const d = ((i + 0.5 - x) ** 2 + (j + 0.5 - z) ** 2) / (w * w);
        if (d < 1) {
          const k = j * size + i;
          pixels[k] = Math.max(pixels[k], 255 * (1 - d));
        }
      }
    }
  }
  const pits = Array.from({ length: 20 }, () => new T.Vector4(0, 0, 0, 0));
  for (const material of [sand, road]) {
    const original = material.onBeforeCompile.bind(material);
    material.onBeforeCompile = (s, ...args) => {
      original(s, ...args);
      s.uniforms.tracks = { value: tracks };
      s.uniforms.pits = { value: pits };
      s.vertexShader =
        "uniform sampler2D tracks; varying vec2 trailUV; uniform vec4 pits[20]; varying float depthShade;\n" +
        s.vertexShader.replace(
          "#include <begin_vertex>",
          `#include <begin_vertex>
 float hollow=0.,lip=0.;
 for(int i=0;i<20;i++){
 vec4 pit=pits[i];float d=length(position.xz-pit.xy)/max(.01,pit.z);
 hollow=max(hollow,pit.w*(1.-smoothstep(.46,1.08,d)));
 lip=max(lip,pit.w*(1.-smoothstep(.0,.43,abs(d-1.19))));}
 trailUV=position.xz/240.+.5;
 float pressure=texture2D(tracks,trailUV).r;
 float bank=smoothstep(.01,.17,pressure)*(1.-smoothstep(.17,.42,pressure));
 transformed.y+=.33*bank-.67*smoothstep(.23,.92,pressure);
 transformed.y+=lip*.88-hollow*6.5;
 depthShade=1.-.98*smoothstep(0.,.82,hollow)+lip*.18;`,
        );
      s.fragmentShader =
        "uniform sampler2D tracks; varying vec2 trailUV; varying float depthShade;\n" +
        s.fragmentShader.replace(
          "#include <opaque_fragment>",
          `float mark=texture2D(tracks,trailUV).r;
 float ridge=smoothstep(.01,.15,mark)*(1.-smoothstep(.16,.34,mark));
 outgoingLight*=depthShade*(1.+.3*ridge-.47*smoothstep(.21,.83,mark));
 #include <opaque_fragment>`,
        );
    };
  }
  const chips = new T.InstancedMesh(
    new T.DodecahedronGeometry(1),
    new T.MeshStandardMaterial({ color: 0xd89558, flatShading: true }),
    500,
  );
  chips.frustumCulled = false;
  scene.add(chips);
  const dummy = new T.Object3D();
  let grains = [];
  function update(pack, dt) {
    fade += dt * 17;
    if (fade >= 1) {
      const n = Math.floor(fade);
      fade -= n;
      for (let k = 0; k < pixels.length; k++)
        if (pixels[k]) pixels[k] = Math.max(0, pixels[k] - n);
    }
    tracks.needsUpdate = true;
    for (const pit of pits) pit.w = Math.max(0, pit.w - dt * 0.39);
    for (const { path } of pack) {
      let prev = path[0].y - height(path[0].x, path[0].z);
      for (let i = 1; i < path.length; i++) {
        const p = path[i],
          h = p.y - height(p.x, p.z);
        const radius = 2.74 * (1 - 0.83 * (i / (path.length - 1)) ** 3);
        const slope =
          Math.abs(h - prev) / Math.max(0.01, p.distanceTo(path[i - 1]));
        // A grazing segment ploughs a tapered furrow, not a series of pits.
        if (Math.abs(h) < radius + 0.24 && slope < 0.65) {
          const contact = Math.sqrt(1 - (h / (radius + 0.24)) ** 2);
          stamp(p, Math.max(0.78, radius * (0.6 + 0.82 * contact)));
        }
        if (h < 0 !== prev < 0 && slope > 0.36) {
          const hit = path[i - 1].clone().lerp(p, prev / (prev - h));
          let pit = pits.find(
            (q) => q.w > 0 && Math.hypot(q.x - hit.x, q.y - hit.z) < 2.8,
          );
          if (!pit) {
            pit = pits.reduce((a, b) => (a.w < b.w ? a : b));
            pit.set(hit.x, hit.z, 4, 0.1);
          }
          pit.x = hit.x;
          pit.y = hit.z;
          pit.w = Math.min(1, pit.w + dt * 9);
          pit.z = Math.max(1.6, 4.15 * (1 - 0.75 * (i / path.length) ** 3));
          for (let j = 0; j < Math.floor(dt * 65 + Math.random()); j++) {
            const a = Math.random() * Math.PI * 2;
            grains.push({
              x: hit.x,
              z: hit.z,
              y: hit.y,
              dx: Math.cos(a),
              dz: Math.sin(a),
              r: pit.z * 0.88,
              v: 4 + Math.random() * (h < 0 ? 11 : 7),
              age: 0,
            });
          }
        }
        prev = h;
      }
    }
    grains = grains
      .filter((g) => {
        g.age += dt;
        return g.age < g.v / 13;
      })
      .slice(-500);
    chips.count = grains.length;
    grains.forEach((g, i) => {
      const u = g.age,
        d = g.r + u * 5;
      dummy.position.set(
        g.x + g.dx * d,
        g.y + u * (g.v - 13 * u),
        g.z + g.dz * d,
      );
      dummy.rotation.set(u * 7, g.v, u * 4);
      dummy.scale.setScalar(0.19 * (1 - (u * 13) / g.v));
      dummy.updateMatrix();
      chips.setMatrixAt(i, dummy.matrix);
    });
    chips.instanceMatrix.needsUpdate = true;
  }
  return {
    update,
    clear() {
      pixels.fill(0);
      fade = 0;
      tracks.needsUpdate = true;
      grains = [];
      for (const p of pits) p.w = 0;
    },
  };
}
