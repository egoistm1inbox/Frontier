import * as THREE from 'three';

function createWingMembraneTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');

  // Translucent smoky iridescent insect-mech membrane gradient
  const grad = ctx.createLinearGradient(0, 0, 512, 512);
  grad.addColorStop(0.0, 'rgba(34, 44, 58, 0.72)');
  grad.addColorStop(0.35, 'rgba(130, 175, 205, 0.36)');
  grad.addColorStop(0.7, 'rgba(215, 165, 110, 0.32)');
  grad.addColorStop(1.0, 'rgba(95, 140, 175, 0.22)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  // Dark carbon chitin primary & secondary aerodynamic veins
  ctx.strokeStyle = 'rgba(18, 22, 28, 0.85)';
  ctx.lineCap = 'round';
  for (let i = 0; i < 9; i++) {
    ctx.lineWidth = i < 3 ? 5.5 : 2.6;
    ctx.beginPath();
    ctx.moveTo(20, 60 + i * 24);
    ctx.bezierCurveTo(180, 30 + i * 48, 340, 80 + i * 44, 498, 25 + i * 56);
    ctx.stroke();
  }

  // Fine cross-vein cellular honeycomb mesh
  ctx.strokeStyle = 'rgba(28, 34, 42, 0.36)';
  ctx.lineWidth = 1.25;
  for (let x = 40; x < 490; x += 38) {
    ctx.beginPath();
    ctx.moveTo(x, 12);
    ctx.lineTo(x + 28, 498);
    ctx.stroke();
  }
  for (let y = 30; y < 490; y += 44) {
    ctx.beginPath();
    ctx.moveTo(15, y);
    ctx.lineTo(498, y + 16);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createCarbonPanelBumpTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 256, 256);

  // Subtle brushed stealth titanium micro-grain + seam lines
  for (let y = 0; y < 256; y += 2) {
    const v = 120 + Math.floor((Math.sin(y * 0.7) * 0.5 + 0.5) * 16);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(0, y, 256, 1);
  }
  ctx.strokeStyle = '#525252';
  ctx.lineWidth = 2;
  ctx.strokeRect(12, 12, 232, 232);
  ctx.beginPath();
  ctx.moveTo(12, 128);
  ctx.lineTo(244, 128);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  return tex;
}

export function createMosquitoMaterials() {
  const bumpTex = (typeof document !== 'undefined') ? createCarbonPanelBumpTexture() : null;
  const wingTex = (typeof document !== 'undefined') ? createWingMembraneTexture() : null;

  return {
    dark: new THREE.MeshStandardMaterial({
      color: 0x1b2029,
      roughness: 0.34,
      metalness: 0.74,
      bumpMap: bumpTex,
      bumpScale: 0.008,
    }),
    amber: new THREE.MeshStandardMaterial({
      color: 0xff8c1a,
      emissive: 0x6b2c00,
      emissiveIntensity: 0.35,
      roughness: 0.24,
      metalness: 0.52,
    }),
    crimson: new THREE.MeshStandardMaterial({
      color: 0xbe1e1a,
      emissive: 0x260404,
      emissiveIntensity: 0.25,
      roughness: 0.36,
      metalness: 0.56,
    }),
    chrome: new THREE.MeshStandardMaterial({
      color: 0xe6eef7,
      roughness: 0.14,
      metalness: 0.96,
    }),
    eye: new THREE.MeshStandardMaterial({
      color: 0x22070c,
      emissive: 0xc81828,
      emissiveIntensity: 0.55,
      roughness: 0.12,
      metalness: 0.45,
    }),
    wing: new THREE.MeshStandardMaterial({
      color: 0xd8eaf6,
      map: wingTex,
      emissive: 0x233848,
      emissiveIntensity: 0.18,
      roughness: 0.16,
      metalness: 0.22,
      transparent: true,
      opacity: 0.64,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
    wingBlur: new THREE.MeshBasicMaterial({
      color: 0xcbe8ff,
      transparent: true,
      opacity: 0.0,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  };
}

