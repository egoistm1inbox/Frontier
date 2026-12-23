import * as THREE from 'three';

function createBrushedHullTexture(baseHex, streakHex, grain = 0.08) {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);

  let seed = 4219;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  ctx.globalAlpha = grain;
  for (let i = 0; i < 420; i++) {
    ctx.fillStyle = rnd() > 0.5 ? streakHex : '#000000';
    const x = rnd() * size;
    const y = rnd() * size;
    const w = 18 + rnd() * 64;
    ctx.fillRect(x, y, w, 1 + rnd() * 1.5);
  }
  ctx.globalAlpha = 0.12;
  ctx.strokeStyle = '#0b0e12';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(12, 12, size - 24, size - 24);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createReefRockTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#1b303d';
  ctx.fillRect(0, 0, size, size);

  let seed = 7331;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  // Layered sedimentary reef striations + coral lichen patches
  for (let y = 0; y < size; y += 3) {
    const shade = 22 + Math.floor(14 * Math.sin(y * 0.12) + rnd() * 10);
    ctx.fillStyle = `rgb(${shade}, ${shade + 16}, ${shade + 24})`;
    ctx.fillRect(0, y, size, 3);
  }
  for (let i = 0; i < 240; i++) {
    const x = rnd() * size, y = rnd() * size, r = 4 + rnd() * 14;
    ctx.fillStyle = rnd() > 0.72 ? 'rgba(34, 118, 122, 0.22)' : 'rgba(10, 20, 28, 0.28)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createSharkMaterials() {
  const hullTex = createBrushedHullTexture('#87785c', '#b5a685', 0.10);
  const bellyTex = createBrushedHullTexture('#dce3ec', '#ffffff', 0.07);
  const gunTex = createBrushedHullTexture('#4c5662', '#828e9e', 0.10);

  return {
    hullTan: new THREE.MeshStandardMaterial({
      map: hullTex,
      color: 0xffffff,
      roughness: 0.34,
      metalness: 0.36,
    }),
    bellyLight: new THREE.MeshStandardMaterial({
      map: bellyTex,
      color: 0xf4f8fc,
      roughness: 0.28,
      metalness: 0.24,
    }),
    darkVent: new THREE.MeshStandardMaterial({
      color: 0x131820,
      roughness: 0.46,
      metalness: 0.54,
    }),
    gunmetal: new THREE.MeshStandardMaterial({
      map: gunTex,
      color: 0xc6cfd9,
      roughness: 0.30,
      metalness: 0.72,
    }),
  };
}

