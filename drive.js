import * as T from "three";
export function driver(
  scene,
  camera,
  controls,
  keys,
  batches,
  gateX,
  north,
  south,
  roadHeight,
) {
  const car = new T.Group();
  scene.add(car);
  function piece(x, y, z, w, h, d, color, wheel = false) {
    const mesh = new T.Mesh(
      wheel
        ? new T.CylinderGeometry(0.4, 0.4, 0.35, 16)
        : new T.BoxGeometry(w, h, d),
      new T.MeshStandardMaterial({ color }),
    );
    mesh.position.set(x, y, z);
    if (wheel) mesh.rotation.z = Math.PI / 2;
    car.add(mesh);
    return mesh;
  }
  piece(0, 0.54, 0, 1.53, 0.47, 3.04, 0xa33a17);
  piece(0, 0.96, 0.22, 1.35, 0.5, 1.65, 0x20272b);
  piece(0, 1.25, 0.22, 1.44, 0.13, 1.76, 0xd36a21);
  piece(0, 0.4, 1.57, 1.71, 0.17, 0.16, 0x252522);
  for (const t of [-1, 1]) {
    for (const z of [-1, 1]) piece(t * 0.78, 0.4, z, 0, 0, 0, 0x141819, true);
    piece(t * 0.52, 0.64, 1.53, 0.31, 0.15, 0.07, 0xff3414);
    piece(t * 0.63, 0.97, 0.99, 0.07, 0.5, 0.08, 0xa33a17);
  }
  const obstacles = new Map();
  const cell = (x, z) => Math.floor(x / 12) + "," + Math.floor(z / 12);
  for (const [geo, list] of batches) {
    geo.computeBoundingBox();
    for (const [m] of list) {
      const box = geo.boundingBox.clone().applyMatrix4(m);
      if (box.max.y < 0.32 || box.min.y > 11.5 || box.max.x - box.min.x < 0.22)
        continue;
      for (let x = box.min.x - 1; x <= box.max.x + 13; x += 12)
        for (let z = box.min.z - 1; z <= box.max.z + 13; z += 12) {
          const key = cell(x, z);
          if (!obstacles.has(key)) obstacles.set(key, []);
          obstacles.get(key).push(box);
        }
    }
  }
  const button = document.querySelector("#drive"),
    status = document.querySelector("#status");
  let active = false,
    speed = 0,
    yaw = 0,
    time = 0,
    finished = false;
  const reset = () => {
    car.position.set(0, 0.04, south - 12);
    yaw = speed = time = 0;
    finished = false;
  };
  reset();
  function toggle() {
    active = !active;
    car.visible = active;
    controls.enabled = !active;
    button.textContent = active ? "EXPLORE" : "DRIVE";
    status.textContent = active
      ? "WASD · Drive   R · Reset"
      : "WASD · Move   Drag · Orbit";
    if (active) reset();
  }
  button.onclick = toggle;
  car.visible = false;
  document.addEventListener("keydown", (e) => {
    if (active && e.code === "KeyR") reset();
  });
  // Resolve the two axles separately so the vehicle can slide along masonry.
  function clear(x, z) {
    for (const t of [-0.69, 0.69]) {
      const cx = x + t * Math.sin(yaw),
        cz = z + t * Math.cos(yaw);
      const ground = Math.max(0, roadHeight(cx, cz));
      for (const { min, max } of obstacles.get(cell(cx, cz)) || []) {
        if (
          max.y < ground + 0.47 ||
          min.y > ground + 1.35 ||
          cx < min.x - 0.89 ||
          cx > max.x + 0.89 ||
          cz < min.z - 0.89 ||
          cz > max.z + 0.89
        )
          continue;
        return false;
      }
    }
    return true;
  }
  return {
    get position() {
      return active && !finished ? car.position : null;
    },
    stop() {
      if (active) toggle();
    },
    update(dt) {
      if (!active) return false;
      if (!finished) {
        const gas = keys.has("KeyW") - keys.has("KeyS");
        if (time || gas) time += dt;
        speed =
          T.MathUtils.clamp(speed + gas * dt * 14, -9, 26) *
          Math.exp(-dt * (gas ? 0.24 : 1.85));
        yaw +=
          (keys.has("KeyA") - keys.has("KeyD")) *
          dt *
          2.1 *
          Math.tanh(speed * 0.45);
        const p = car.position,
          n = Math.ceil((Math.abs(speed) * dt) / 0.27) || 1;
        for (let i = 0; i < n; i++) {
          const dx = (-Math.sin(yaw) * speed * dt) / n,
            dz = (-Math.cos(yaw) * speed * dt) / n;
          if (clear(p.x + dx, p.z)) p.x += dx;
          else speed *= 0.62;
          if (clear(p.x, p.z + dz)) p.z += dz;
          else speed *= 0.62;
        }
        const sn = Math.sin(yaw),
          cs = Math.cos(yaw);
        const sample = (x, z) =>
          Math.max(0, roadHeight(p.x + cs * x + sn * z, p.z - sn * x + cs * z));
        const back = sample(0, 1),
          front = sample(0, -1),
          left = sample(-0.78, 0),
          right = sample(0.78, 0);
        p.y = 0.04 + (back + front + left + right) / 4;
        car.rotation.set(
          Math.atan2(front - back, 2),
          yaw,
          Math.atan2(right - left, 1.56),
          "YXZ",
        );
        finished = p.z < north - 3.6 && Math.abs(p.x - gateX) < 4.65;
        status.textContent = finished
          ? `EXIT REACHED · ${time.toFixed(2)} s · R to restart`
          : `${Math.round(Math.abs(speed) * 3.6)} km/h · ${time.toFixed(1)} s · Gate ${Math.round(Math.hypot(p.x - gateX, p.z - north))} m · ${bearing(gateX - p.x, p.z - north, yaw)} · R reset`;
      }
      const target = car.position.clone().add(new T.Vector3(0, 1, 0));
      controls.target.copy(target);
      camera.position
        .copy(target)
        .add(new T.Vector3(Math.sin(yaw) * 5, 2.15, Math.cos(yaw) * 5));
      camera.position.y = Math.max(
        camera.position.y,
        roadHeight(camera.position.x, camera.position.z) + 1.3,
      );
      camera.lookAt(target);
      return true;
    },
  };
}

function bearing(dx, dz, yaw) {
  const angle = Math.atan2(dx, dz) + yaw;
  const deg = Math.round(
    (Math.atan2(Math.sin(angle), Math.cos(angle)) * 180) / Math.PI,
  );
  return Math.abs(deg) < 4
    ? "Ahead"
    : `${Math.abs(deg)}° ${deg < 0 ? "left" : "right"}`;
}
