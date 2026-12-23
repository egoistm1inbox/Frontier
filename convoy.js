import { car } from "./rexCars.js?v=34";
import * as T from "three";
const clamp = T.MathUtils.clamp,
  rand = T.MathUtils.randFloat;
const speed = 15.2 / (6 * 1.43),
  stride = (speed * 6) / 7;
export function convoy(body, parts) {
  const colors = [
    0xffaf00, 0x17acee, 0xf44b35, 0xececef, 0x8f66ff, 0x23cf89, 0xff7812,
    0x1974ec,
  ];
  const fleet = colors.map((color) => ({ color, mesh: car(body, color) }));
  const agents = [0, 1].map((i) => {
    const group = new T.Group();
    body.add(group);
    const rig = parts.map((part) => {
      const mesh = i ? part.mesh.clone() : part.mesh;
      if (i) mesh.geometry = part.mesh.geometry.clone();
      group.add(mesh);
      return { ...part, mesh };
    });
    return { group, rig, head: new T.Group(), lane: i ? -0.98 : 0.18 };
  });
  const cubes = new T.InstancedMesh(
    new T.BoxGeometry(1, 1, 1),
    new T.MeshStandardMaterial(),
    320,
  );
  cubes.frustumCulled = false;
  body.add(cubes);
  const dummy = new T.Object3D();
  let debris = [],
    previous = 0,
    active = [];
  function spawn(c, x) {
    Object.assign(c, {
      x,
      wreck: false,
      z: rand(active.length === 2 ? -1.35 : -0.28, 0.67),
      v: rand(0.79, 1.62),
      yaw: 0,
      spin: 0,
      kick: 0,
      dead: 0,
      phase: rand(0, 6.28),
    });
  }
  function burst(c) {
    for (let j = 0; j < 54; j++)
      debris.push({
        x: c.x + rand(-0.16, 0.16),
        z: c.z + rand(-0.07, 0.07),
        y: rand(0.03, 0.13),
        vx: rand(-0.53, 0.87),
        vz: rand(-0.83, 0.83),
        vy: rand(0.28, 1.32),
        life: rand(0.55, 1.32),
        color: j % 4 ? c.color : 0x24303b,
      });
    c.dead = 1.2;
  }
  function update(dt, time) {
    for (const c of fleet) {
      if (c.dead) {
        c.dead -= dt;
        if (c.dead <= 0) spawn(c, rand(-3.8, -2));
        continue;
      }
      const side = c.wreck ? 0 : 0.12 * Math.sin(time * 1.7 + c.phase) + c.kick;
      c.x += (speed - c.v) * dt;
      c.z += side * dt;
      if (Math.abs(c.spin) > 0.1) {
        c.yaw += c.spin * dt;
        c.spin *= Math.exp(-1.45 * dt);
        c.kick *= Math.exp(-1.55 * dt);
      } else c.yaw = Math.atan2(side, c.v);
      if (c.x > 2.45 || Math.abs(c.z) > 2.45) spawn(c, rand(-4, -2.4));
    }
    for (const a of active) {
      a.age += dt;
      if (a.action && a.age > 1.26) {
        a.action = "";
        a.target = null;
      }
      if (!a.action) {
        const cost = (c) =>
          Math.max(0.05, a.x - c.x) / (speed - c.v) + 2 * Math.abs(c.z - a.z);
        const valid = (c) =>
          !c.dead &&
          !c.wreck &&
          Math.abs(c.spin) < 0.1 &&
          c.x < a.x + (c.v > 1.32 ? 0.47 : 0.18) &&
          Math.abs(c.z - a.lane) < 0.76 &&
          !active.some((b) => b !== a && b.target === c);
        if (!a.target || !valid(a.target))
          a.target = fleet.filter(valid).sort((l, r) => cost(l) - cost(r))[0];
      }
      const c = a.target;
      const desired = c
        ? clamp(c.z - 0.09, a.lane - 0.36, a.lane + 0.36)
        : a.lane;
      const dz = clamp((desired - a.z) * 2, -0.58, 0.58);
      a.z += dz * dt;
      const vx = clamp(
        (a.home - a.x) * 0.7 + (c && c.v > 1.4 ? -0.24 : 0),
        -0.27,
        0.24,
      );
      a.x += vx * dt;
      a.cycle += (Math.hypot(speed - vx, dz) * dt) / stride;
      if (!c) continue;
      const dx = c.x - a.x,
        side = c.z - a.z;
      if (!a.action) {
        const closing = speed - c.v - vx;
        if (
          dx < (c.v > 1.32 ? 0.46 : 0.12) &&
          dx + closing * 0.46 >=
            (c.v > 1.32 && Math.abs(side) <= 0.245 ? 0.39 : -0.025) &&
          Math.abs(side) < 0.53
        ) {
          a.action =
            Math.abs(side) > 0.245 ? "spin" : c.v > 1.32 ? "stomp" : "bite";
          a.age = 0;
          a.done = false;
          a.sign = side < 0 ? -1 : 1;
        }
      } else if (!a.done && a.age >= 0.46) {
        a.done = true;
        if (
          a.action === "stomp" &&
          Math.abs(dx - 0.38) < 0.19 &&
          Math.abs(side - 0.16) < 0.43
        ) {
          c.v = 0;
          c.wreck = true;
        } else if (
          a.action === "bite" &&
          Math.abs(dx) < 0.25 &&
          Math.abs(side) < 0.31
        )
          burst(c);
        else if (
          a.action === "spin" &&
          Math.abs(dx) < 0.35 &&
          Math.abs(side) < 0.64
        ) {
          c.spin = a.sign * 15;
          c.kick = 1.8 * a.sign;
          c.v *= 0.37;
        }
      }
    }
    debris = debris.filter((p) => {
      p.life -= dt;
      p.x += (speed + p.vx) * dt;
      p.z += p.vz * dt;
      p.vy -= 3.6 * dt;
      p.y += p.vy * dt;
      if (p.y < 0.015) {
        p.y = 0.015;
        p.vy = Math.abs(p.vy) * 0.35;
      }
      return p.life > 0;
    });
  }
  return (mode, t, skull, pose) => {
    const live = mode >= 12;
    agents[1].group.visible = mode === 13;
    cubes.visible = live;
    fleet.forEach((c) => (c.mesh.visible = live));
    if (!live) {
      agents[0].group.position.set(0, 0, 0);
      previous = 0;
      active = [];
      return "";
    }
    if (t < previous || active.length !== mode - 11) {
      previous = 0;
      debris = [];
      active = agents.slice(0, mode - 11);
      active.forEach((a, i) =>
        Object.assign(a, {
          home: -i * 0.98,
          x: -i * 0.98,
          z: a.lane - i * 0.84,
          cycle: Math.random(),
          target: null,
          age: 0,
          action: "",
        }),
      );
      fleet.forEach((c, i) => spawn(c, -0.67 - i * 0.39));
    }
    while (previous < t) {
      const dt = Math.min(t - previous, 1 / 90);
      previous += dt;
      update(dt, previous);
    }
    for (const a of active) {
      a.group.position.set(a.x, 0, a.z);
      a.rig.forEach((p, i) => (p.mesh.visible = parts[i].mesh.visible));
      const goal = a.target
        ? new T.Vector3(a.target.x - a.x, 0, a.target.z - a.z)
        : new T.Vector3(-1, 0, 0);
      pose(
        a.rig,
        a === agents[0] ? skull : a.head,
        a.action === "stomp" ? 13 : 12,
        goal,
        a,
      );
    }
    for (const c of fleet) {
      c.mesh.visible = !c.dead;
      c.mesh.position.set(c.x, -0.009, c.z);
      c.mesh.rotation.y = c.yaw;
      c.mesh.scale.y = c.wreck ? 0.18 : 1;
    }
    cubes.count = Math.min(320, debris.length);
    for (let i = 0; i < cubes.count; i++) {
      const p = debris[i];
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(p.life * 8, p.vz * 7, p.life * 4);
      dummy.scale.setScalar(0.041 * Math.min(1, p.life * 3));
      dummy.updateMatrix();
      cubes.setMatrixAt(i, dummy.matrix);
      cubes.setColorAt(i, new T.Color(p.color));
    }
    cubes.instanceMatrix.needsUpdate = true;
    if (cubes.instanceColor) cubes.instanceColor.needsUpdate = true;
    return active
      .map((a) => a.action || (a.target ? "pursue" : "scan"))
      .join(" + ")
      .toUpperCase();
  };
}
