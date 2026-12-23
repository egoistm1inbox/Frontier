import { rotateFans } from "./vehicle.js";
import { badlands, stones } from "./badlands.js";
import * as T from "three";
const { sin, cos, PI } = Math,
  V = T.Vector3,
  step = PI / 3;
export function convoy(scene, ship, height, pack, rock, fire) {
  const group = new T.Group();
  scene.add(group);
  group.visible = false;
  const regenerateRocks = badlands(group);
  const cars = Array.from({ length: 7 }, (_, i) => {
    const model = ship.clone();
    model.visible = true;
    group.add(model);
    const burst = new T.Mesh(rock, fire);
    group.add(burst);
    return { model, burst, i };
  });
  const cliffs = [],
    stone = new T.MeshStandardMaterial({ color: 0x974e31, flatShading: true });
  const road = new T.Mesh(
    new T.BufferGeometry(),
    new T.MeshStandardMaterial({ color: 0xb87545, side: T.DoubleSide }),
  );
  group.add(road);
  let wave, bend;
  function at(a, lane = 0) {
    let r = 58 + 8 * sin(3 * a + wave) + 5 * cos(5 * a + bend) + lane,
      x = r * sin(a),
      z = r * cos(a);
    return new V(x, height(x, z), z);
  }
  let jumpTime, impact, laneHit;
  function reset() {
    regenerateRocks();
    jumpTime = -1 - Math.random() * 2;
    impact = null;
    wave = Math.random() * PI * 2;
    bend = Math.random() * PI * 2;
    cliffs.forEach((c) => group.remove(c));
    cliffs.length = 0;
    const vertices = [],
      indices = [];
    for (let i = 0; i <= 600; i++) {
      for (let lane = -8; lane <= 8; lane++) {
        let p = at((i * PI) / 300, lane);
        vertices.push(p.x, p.y + 0.055, p.z);
        let k = vertices.length / 3 - 1;
        if (i && lane > -8)
          indices.push(k, k - 1, k - 17, k - 1, k - 18, k - 17);
      }
    }
    road.geometry.dispose();
    road.geometry = new T.BufferGeometry();
    road.geometry.setAttribute(
      "position",
      new T.Float32BufferAttribute(vertices, 3),
    );
    road.geometry.setIndex(indices);
    road.geometry.computeVertexNormals();
    for (let i = 0; i < 6; i++)
      for (let side of [-1, 1])
        for (let j = -1; j <= 1; j++) {
          let c = new T.Mesh(
            stones[Math.floor(Math.random() * stones.length)],
            stone,
          );
          c.position.copy(
            at(i * step + j * 0.105, side * (15 + Math.random() * 3)),
          );
          c.scale.set(5, 8 + Math.random() * 12, 5);
          c.position.y += c.scale.y * 0.35;
          c.rotation.y = Math.random() * PI;
          group.add(c);
          cliffs.push(c);
        }
    for (const h of pack) {
      const start = [-1.22, -0.35, 0, -1.6, 0][h.id],
        lane = [0, -24, 25, 23, 0][h.id];
      h.path.forEach((p, i) => {
        p.copy(at(start - i * 0.015, lane));
        p.y +=
          h.id === 4 ? -28 : h.id === 2 ? -6 : 1 + Math.sin(i * 0.14) * 1.4;
      });
      h.dir.copy(h.path[0]).sub(h.path[1]).normalize();
    }
    for (let car of cars) {
      car.a = -0.45 - car.i * 0.1;
      car.lane = ((car.i % 3) - 1) * 3;
      car.dead = 0;
      car.model.scale.setScalar(1);
      car.eaten = false;
      car.burst.visible = false;
      car.model.visible = true;
    }
  }
  let lead, gate, side;
  // Travel backwards along the road over a crest, with the tail following the same arc.
  function breach(dt) {
    const h = pack[4];
    jumpTime += dt;
    if (jumpTime < 0) return;
    if (impact === null) {
      const live = cars.filter((c) => c.dead <= 0).sort((a, b) => b.a - a.a);
      if (!live.length) return;
      const victim = live[Math.floor(Math.random() * Math.min(3, live.length))];
      impact = victim.a + 0.37;
      laneHit = victim.lane;
      jumpTime = 0;
    }
    h.path.forEach((p, i) => {
      const u = jumpTime - i * 0.036;
      p.copy(at(impact + 0.29 * (1.6 - u), laneHit));
      p.y +=
        u < 0
          ? -22 + u * 12
          : u > 2
            ? -22 - (u - 2) * 12
            : -22 + 38 * sin((PI * u) / 2);
    });
    if (jumpTime > 5.3) {
      impact = null;
      jumpTime = -Math.random() * 3;
    }
  }
  function update(dt) {
    breach(dt);
    for (const h of pack) h.bite = Math.max(0, (h.bite || 0) - dt);
    lead = Math.max(...cars.map((c) => c.a));
    gate = Math.ceil((lead - 0.16) / step) * step;
    side = Math.round(gate / step) % 2 ? 1 : -1;
    for (let c of cars) {
      let { model, burst, i } = c;
      rotateFans(model, dt, 215);
      if (c.dead > 0) {
        c.dead -= dt;
        if (c.eaten) {
          model.visible = c.dead > 1.78;
          model.position.lerp(c.eaten.path[0], Math.min(1, dt * 17));
          model.scale.setScalar(Math.max(0, (c.dead - 1.78) / 0.22));
        }
        burst.visible = !c.eaten && c.dead > 1.45;
        burst.scale.setScalar(1 + (2 - c.dead) * 6);
        burst.position.y += dt * 5;
        if (c.dead > 0) continue;
        c.a = lead - 0.8;
        model.scale.setScalar(1);
        model.visible = true;
      }
      const squeeze = T.MathUtils.smoothstep(lead - gate, -0.65, -0.08);
      c.lane +=
        dt *
        3 *
        (((i % 3) - 1) * 3 * (1 - 0.65 * squeeze) +
          side * 4 * squeeze -
          c.lane);
      const blocked = pack.some(
        (h) => h.path[0].distanceTo(at(c.a + 0.12, c.lane)) < 6,
      );
      c.a += dt * (blocked ? 0.1 : 0.245 + i * 0.002);
      let p = at(c.a, c.lane);
      p.y += 1.15;
      model.position.copy(p);
      model.lookAt(at(c.a - 0.05, c.lane).setY(p.y));
      const attacker = pack.find((h) => h.path[0].distanceTo(p) < 5);
      if (
        attacker ||
        pack.some((h) => h.path.slice(1, 12).some((q) => q.distanceTo(p) < 3.5))
      ) {
        c.eaten = attacker;
        if (attacker) attacker.bite = 0.32;
        model.visible = false;
        c.dead = 2;
        burst.position.copy(p);
        burst.visible = !c.eaten;
      }
    }
  }
  function hunt(h, t) {
    const role = (h.id + Math.round(gate / step)) % 3,
      gap = gate - lead;
    let goal,
      speed = 21;
    if (h.id === 3) {
      goal = at(lead - 0.68, side * 9 + 5 * sin(t * 3));
      goal.y += 1;
      speed = 18;
    } else if (role === 0) {
      // trail the convoy in a lateral wave
      goal = at(lead - 0.2, 7 * sin(t * 3.4));
      goal.y += 0.45;
      speed = 17;
    } else if (role === 1) {
      goal = at(lead + 0.25, -side * (4 + 4 * sin(t * 2)));
      goal.y += gap < 0.36 ? 2 : -0.6;
    } else if (gap > 0.32) {
      goal = at(gate, side * 25);
      goal.y = gap > 0.55 ? -8 : 1;
      speed = Math.min(32, h.path[0].distanceTo(goal) * 3);
    } else {
      goal = at(gate, side * 4);
      goal.y += gap > 0.17 ? 11 : 1;
      speed = 29;
    }
    return { goal, speed };
  }
  function avoid(aim, ahead) {
    for (let c of cliffs) {
      if (ahead.y < -4 || ahead.y > c.scale.y + 3) continue;
      let delta = ahead.clone().sub(c.position).setY(0),
        d = delta.length();
      if (d < 10) aim.addScaledVector(delta.normalize(), (10 - d) * 0.4);
    }
  }
  const distance = (p) =>
    Math.min(
      ...cars.map((c) =>
        c.dead > 0 ? Infinity : c.model.position.distanceTo(p),
      ),
    );
  const nearest = (p) =>
    cars
      .filter((c) => c.dead <= 0)
      .sort(
        (a, b) =>
          a.model.position.distanceToSquared(p) -
          b.model.position.distanceToSquared(p),
      )[0]?.model.position;
  return { road, cars, group, reset, update, hunt, avoid, at, distance, nearest };
}
