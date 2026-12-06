// World.js — the small Deadwood section: dirt corridor, dead snags, light and fog.
// Ground is one big textured plane that scrolls with the car (endless section illusion);
// snags are a recycled pool. Future C++ mirror: the level's static environment chunk.

import * as THREE from 'three';

export function createWorld(scene) {
  scene.background = new THREE.Color(0x2e2a24);
  scene.fog = new THREE.Fog(0x2e2a24, 30, 105);

  const hemi = new THREE.HemisphereLight(0xbfb49a, 0x3a2d1e, 0.85);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffe3b3, 1.6);
  sun.position.set(18, 30, 10);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -38; sun.shadow.camera.right = 38;
  sun.shadow.camera.top = 38; sun.shadow.camera.bottom = -38;
  sun.shadow.camera.far = 90;
  sun.shadow.bias = -0.0006;
  scene.add(sun);
  scene.add(sun.target);

  // Dirt ground with a procedural soil texture (geometry cracks arrive with the C++ pass;
  // the texture only carries colour speckle so the roots stay the focus here).
  const c = document.createElement('canvas'); c.width = c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#4c3a26'; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 5200; i++) {
    const s = Math.random();
    g.fillStyle = s > 0.6 ? 'rgba(122,95,60,0.5)' : 'rgba(30,20,12,0.5)';
    g.fillRect(Math.random() * 512, Math.random() * 512, 1 + Math.random() * 3, 1 + Math.random() * 3);
  }
  for (let i = 0; i < 260; i++) { // scattered pebbles / bark chips
    g.fillStyle = 'rgba(140,118,84,0.55)';
    g.beginPath(); g.arc(Math.random() * 512, Math.random() * 512, 1 + Math.random() * 2.4, 0, 7); g.fill();
  }
  const dirtTex = new THREE.CanvasTexture(c);
  dirtTex.wrapS = dirtTex.wrapT = THREE.RepeatWrapping;
  dirtTex.repeat.set(10, 60);
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(90, 320),
    new THREE.MeshStandardMaterial({ map: dirtTex, roughness: 1.0 }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  // Dead snag pool (bare trunks flanking the corridor).
  const snagMat = new THREE.MeshStandardMaterial({ color: 0x8a7a63, roughness: 0.95 });
  const snags = [];
  for (let i = 0; i < 26; i++) {
    const snag = new THREE.Group();
    const h = 6 + Math.random() * 8;
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.34, h, 6), snagMat);
    trunk.position.y = h / 2; trunk.castShadow = true;
    snag.add(trunk);
    for (let b = 0; b < 3; b++) {
      const bl = 1.6 + Math.random() * 2.4;
      const branch = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.09, bl, 5), snagMat);
      branch.position.set((Math.random() - 0.5) * 1.4, h * (0.45 + Math.random() * 0.4), (Math.random() - 0.5) * 1.4);
      branch.rotation.set((Math.random() - 0.5) * 1.6, 0, 0.7 + Math.random() * 0.7);
      snag.add(branch);
    }
    snag.position.set((Math.random() > 0.5 ? 1 : -1) * (19 + Math.random() * 22), 0, -Math.random() * 300);
    scene.add(snag);
    snags.push(snag);
  }

  return {
    update(car) {
      // Scroll the world past the car: ground plane + texture, snags recycle ahead.
      ground.position.z = car.z - 120;
      dirtTex.offset.y = -car.z / (320 / 60);
      sun.position.set(car.x + 18, 30, car.z + 10);
      sun.target.position.set(car.x, 0, car.z - 8);
      for (const s of snags) {
        if (s.position.z > car.z + 25) {
          s.position.z = car.z - 260 - Math.random() * 60;
          s.position.x = (Math.random() > 0.5 ? 1 : -1) * (19 + Math.random() * 22);
        }
      }
    },
  };
}
