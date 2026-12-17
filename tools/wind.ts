import * as THREE from 'three';
import { GeoBuilder } from '../src/core/builder';

function report(name: string, geo: THREE.BufferGeometry) {
  const pos = geo.getAttribute('position');
  const nrm = geo.getAttribute('normal');
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const ab = new THREE.Vector3(), ac = new THREE.Vector3(), cross = new THREE.Vector3();
  let agree = 0, dis = 0;
  for (let i = 0; i < Math.min(pos.count, 36); i += 3) {
    a.fromBufferAttribute(pos, i); b.fromBufferAttribute(pos, i + 1); c.fromBufferAttribute(pos, i + 2);
    ab.subVectors(b, a); ac.subVectors(c, a); cross.crossVectors(ab, ac).normalize();
    const n = new THREE.Vector3().fromBufferAttribute(nrm, i);
    const d = cross.dot(n);
    if (d > 0.5) agree++; else if (d < -0.5) dis++;
  }
  console.log(name.padEnd(14), 'winding==normal:', agree, ' opposite:', dis);
}

report('three Box', new THREE.BoxGeometry(2, 2, 2).toNonIndexed());
const gb = new GeoBuilder();
gb.box('concrete', 0, 0, 0, 2, 2, 2, 0, { color: 0xffffff, seed: 0.5 });
report('builder box', gb.build().get('concrete')!);
const gb2 = new GeoBuilder();
gb2.panelOne('glass', 0, 0, 0, 2, 2, 'pz', { color: 0xffffff, seed: 0.5 });
report('panelOne pz', gb2.build().get('glass')!);
