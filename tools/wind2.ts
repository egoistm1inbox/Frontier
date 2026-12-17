import * as THREE from 'three';
import { GeoBuilder } from '../src/core/builder';
import { City } from '../src/city/city';

const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
const ab = new THREE.Vector3(), ac = new THREE.Vector3(), cr = new THREE.Vector3();
function audit(name: string, geo: THREE.BufferGeometry) {
  const pos = geo.getAttribute('position');
  const nrm = geo.getAttribute('normal');
  let agree = 0, dis = 0, degen = 0;
  for (let i = 0; i < pos.count; i += 3) {
    a.fromBufferAttribute(pos, i); b.fromBufferAttribute(pos, i + 1); c.fromBufferAttribute(pos, i + 2);
    ab.subVectors(b, a); ac.subVectors(c, a); cr.crossVectors(ab, ac);
    if (cr.lengthSq() < 1e-12) { degen++; continue; }
    cr.normalize();
    const n = new THREE.Vector3().fromBufferAttribute(nrm, i);
    if (cr.dot(n) > 0.3) agree++; else if (cr.dot(n) < -0.3) dis++;
  }
  const total = agree + dis;
  console.log(name.padEnd(16), 'front', agree, 'back', dis, degen ? `degen ${degen}` : '', total ? `${((agree / total) * 100).toFixed(1)}% ok` : '');
}

audit('three Box', new THREE.BoxGeometry(2, 2, 2).toNonIndexed());
const gb = new GeoBuilder();
gb.box('concrete', 0, 0, 0, 2, 2, 2, 0.3, { color: 0xffffff, seed: 0.5 });
gb.cyl('metal', 0, 0, 0, 1, 1, 2, 6, { color: 0xffffff, seed: 0.5, caps: true });
gb.panelOne('glass', 0, 0, 0, 2, 2, 'pz', { color: 0xffffff, seed: 0.5 });
audit('builder box', gb.build().get('concrete')!);
const g2 = new GeoBuilder();
g2.cyl('metal', 0, 0, 0, 1, 1, 2, 6, { color: 0xffffff, seed: 0.5, caps: true });
audit('builder cyl', g2.build().get('metal')!);
const g3 = new GeoBuilder();
g3.panelOne('glass', 0, 0, 0, 2, 2, 'pz', { color: 0xffffff, seed: 0.5 });
audit('panelOne pz', g3.build().get('glass')!);
const g4 = new GeoBuilder();
g4.disc('rubble', 0, 0, 0, 2, 8, { color: 0xffffff, seed: 0.5 });
audit('disc', g4.build().get('rubble')!);
const g5 = new GeoBuilder();
g5.bar('rebar', 0, 0, 0, 0.2, 2, 0, { color: 0xffffff, seed: 0.5 });
audit('bar (2sided)', g5.build().get('rebar')!);

const city = new City(12345);
const inst = city.buildings[5];
for (const [k, m] of inst.meshes) audit(`bld:${String(k)}`, m.geometry);
