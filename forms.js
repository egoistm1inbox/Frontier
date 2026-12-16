import * as T from "three";
// Folded metal with real ridges and a returned underside.
export function sheet() {
  const points = [];
  for (let i = 0; i < 5; i++)
    for (const [u, y] of [
      [0, 0],
      [0.3, 0],
      [0.46, 0.039],
      [0.72, 0.039],
      [0.88, 0],
    ])
      points.push(new T.Vector2((i + u) / 5 - 0.5, y));
  points.push(new T.Vector2(0.5, 0));
  const section = new T.Shape([
    ...points,
    ...points
      .slice()
      .reverse()
      .map((p) => new T.Vector2(p.x, p.y - 0.013)),
  ]);
  return new T.ExtrudeGeometry(section, {
    depth: 1,
    bevelEnabled: false,
  }).translate(0, 0, -0.5);
}
export function foil(points) {
  const section = new T.Shape(points.map(([x, y]) => new T.Vector2(x, y)));
  return new T.ExtrudeGeometry(section, {
    depth: 0.08,
    bevelSegments: 2,
    bevelSize: 0.04,
    bevelThickness: 0.04,
  }).translate(0, 0, -0.04);
}
export function landscape(scene) {
  const sky = new T.Mesh(
    new T.SphereGeometry(510, 48, 24),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      vertexShader: `varying vec3 ray;void main(){ray=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec3 ray;
 void main(){vec3 d=normalize(ray);float a=max(0.,dot(d,normalize(vec3(-.85,.43,.51))));vec3 col=mix(vec3(1.,.76,.53),vec3(.085,.26,.47),smoothstep(-.08,.65,d.y));col+=vec3(1.,.77,.45)*(.7*pow(a,14.)+3.*pow(a,500.)+8.*pow(a,18000.));gl_FragColor=vec4(col,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 }`,
    }),
  );
  scene.add(sky);
  const sand = new T.PlaneGeometry(520, 520, 360, 360).rotateX(-Math.PI / 2),
    p = sand.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      z = p.getZ(i),
      swell =
        Math.sin(x * 0.28 + Math.cos(z * 0.17)) * Math.cos(z * 0.36) +
        0.45 * Math.sin(z * 1.7 + x * 0.84);
    const edge = T.MathUtils.smoothstep(
      Math.max(Math.abs(x), Math.abs(z)),
      158,
      232,
    );
    const lane = Math.exp(-((Math.abs(x) - 2) ** 2) / 0.65);
    p.setY(
      i,
      0.04 * swell -
        0.08 * lane +
        edge * (6 + 3 * swell + 4 * Math.cos(z * 0.07)),
    );
  }
  sand.computeVertexNormals();
  const ground = new T.Mesh(
    sand,
    new T.MeshStandardMaterial({ color: 0xc19469, roughness: 1 }),
  );
  ground.receiveShadow = true;
  scene.add(ground);
  return sky;
}
