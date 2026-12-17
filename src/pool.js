// Instanced pools: every repeated building element (glass panel, column,
// rebar cage, pipe…) is one instance in a pool keyed by geometry+material.
//
// Per instance we store:
//   mode   'build'   visible while constructing, destroyed by damage
//          'reveal'  hidden until damage passes `show` (rubble, stubs, craters…)
//          'rebar'   visible during its construction window, OR when forced
//                    (x-ray), OR when concrete has spalled away (damage)
//   appear / until   construction-progress window (0..1 per building)
//   kill / show      destruction thresholds on the damage slider (0..1+)

import * as THREE from 'three';

const HIDDEN = new THREE.Matrix4();

export function makeItem(m, x, y, z, meta) {
  return {
    m: m.clone(),
    x, y, z,
    sys: meta.sys || 'structure',
    mode: meta.mode || 'build',
    appear: meta.appear ?? 0,
    until: meta.until ?? Infinity,
    kill: meta.kill ?? Infinity,
    show: meta.show ?? Infinity,
    b: meta.b ?? -1,
    color: meta.color ?? null,
  };
}

export function itemVisible(it, st) {
  if (!st.sys[it.sys]) return false;
  const P = it.b >= 0 && st.progress ? st.progress[it.b] : 1;
  if (P < it.appear) return false;
  if (it.mode === 'build') {
    return P < it.until && st.damage < it.kill;
  }
  if (it.mode === 'reveal') {
    return st.damage >= it.show;
  }
  // rebar
  const inWindow = P < it.until;
  return (inWindow || st.forceRebar || st.damage >= it.show) && st.damage < it.kill;
}

export class Pool {
  constructor(name, geometry, material, opts = {}) {
    this.name = name;
    this.geometry = geometry;
    this.material = material;
    this.castShadow = opts.castShadow ?? false;
    this.receiveShadow = opts.receiveShadow ?? false;
    this.items = [];
    this.mesh = null;
    this.visibleCount = 0;
  }

  add(item) { this.items.push(item); return item; }

  finalize(group) {
    const n = this.items.length;
    if (n === 0) return null;
    const mesh = new THREE.InstancedMesh(this.geometry, this.material, n);
    mesh.name = `pool:${this.name}`;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.castShadow = this.castShadow;
    mesh.receiveShadow = this.receiveShadow;

    const needsColor = this.items.some((it) => it.color);
    const col = new THREE.Color();
    this.base = new Float32Array(n * 16);
    this.hidden = new Float32Array(n * 16);
    this.visible = new Uint8Array(n);

    for (let i = 0; i < n; i++) {
      const it = this.items[i];
      it.m.toArray(this.base, i * 16);
      HIDDEN.makeScale(0, 0, 0).setPosition(it.x, -10000, it.z).toArray(this.hidden, i * 16);
      if (needsColor) {
        col.set(it.color || '#ffffff');
        mesh.setColorAt(i, col);
      }
    }
    if (needsColor && mesh.instanceColor) mesh.instanceColor.needsUpdate = true;

    mesh.instanceMatrix.array.set(this.hidden);
    mesh.computeBoundingSphere();
    this.mesh = mesh;
    group.add(mesh);
    return mesh;
  }

  update(state) {
    if (!this.mesh) return;
    const arr = this.mesh.instanceMatrix.array;
    const { progress, damage, forceRebar, sys } = state;
    let vis = 0;
    for (let i = 0; i < this.items.length; i++) {
      const it = this.items[i];
      const P = it.b >= 0 && progress ? progress[it.b] : 1;
      const on =
        sys[it.sys] &&
        P >= it.appear &&
        (it.mode === 'build'
          ? P < it.until && damage < it.kill
          : it.mode === 'reveal'
            ? damage >= it.show
            : (P < it.until || forceRebar || damage >= it.show) && damage < it.kill);
      if (on) {
        if (!this.visible[i]) arr.set(this.base.subarray(i * 16, i * 16 + 16), i * 16);
        vis++;
      } else if (this.visible[i]) {
        arr.set(this.hidden.subarray(i * 16, i * 16 + 16), i * 16);
      }
      this.visible[i] = on ? 1 : 0;
    }
    this.visibleCount = vis;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

export class PoolSet {
  constructor() {
    this.pools = new Map();
  }

  pool(name, geometry, material, opts) {
    let p = this.pools.get(name);
    if (!p) {
      p = new Pool(name, geometry, material, opts);
      this.pools.set(name, p);
    }
    return p;
  }

  add(name, item) { return this.pool(name).add(item); }

  finalize(group) {
    for (const p of this.pools.values()) p.finalize(group);
  }

  update(state) {
    let total = 0, instances = 0;
    for (const p of this.pools.values()) {
      p.update(state);
      total += p.visibleCount;
      instances += p.items.length;
    }
    return { visible: total, instances };
  }

  stats() {
    let instances = 0, verts = 0;
    for (const p of this.pools.values()) {
      instances += p.items.length;
      const g = p.geometry;
      const v = (g.attributes.position ? g.attributes.position.count : 0);
      verts += v * p.items.length;
    }
    return { instances, verts, pools: this.pools.size };
  }
}
