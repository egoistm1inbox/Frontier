import * as THREE from 'three';

// ---- canvas textures (procedural, no external assets) ----
function canvasTex(w, h, draw, repeat = 1) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function corrugatedTex(base = '#7a4a33', rust = '#5a3320') {
  return canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 8) {
      const grad = g.createLinearGradient(x, 0, x + 8, 0);
      grad.addColorStop(0, 'rgba(0,0,0,0.35)'); grad.addColorStop(0.5, 'rgba(255,255,255,0.18)'); grad.addColorStop(1, 'rgba(0,0,0,0.35)');
      g.fillStyle = grad; g.fillRect(x, 0, 8, h);
    }
    g.fillStyle = rust;
    for (let i = 0; i < 40; i++) { g.globalAlpha = Math.random() * 0.25; g.fillRect(Math.random() * w, Math.random() * h, Math.random() * 14, Math.random() * 6); }
    g.globalAlpha = 1;
  }, 2);
}

export function rustTex(base = '#8a5a35') {
  return canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 220; i++) {
      g.fillStyle = Math.random() < 0.5 ? 'rgba(60,30,10,0.25)' : 'rgba(200,140,80,0.18)';
      g.beginPath(); g.arc(Math.random() * w, Math.random() * h, Math.random() * 9 + 1, 0, 7); g.fill();
    }
    for (let i = 0; i < 30; i++) { g.fillStyle = 'rgba(40,20,5,0.3)'; g.fillRect(Math.random() * w, Math.random() * h, 2, Math.random() * 30); }
  });
}

export function sandTex() {
  return canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#c9a06c'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2600; i++) {
      g.fillStyle = Math.random() < 0.5 ? 'rgba(120,85,45,0.20)' : 'rgba(240,210,160,0.20)';
      g.fillRect(Math.random() * w, Math.random() * h, 2, 2);
    }
    for (let i = 0; i < 40; i++) { g.strokeStyle = 'rgba(110,80,45,0.15)'; g.beginPath(); g.moveTo(Math.random() * w, Math.random() * h); g.lineTo(Math.random() * w, Math.random() * h); g.stroke(); }
  }, 24);
}

export function signTex(text, bg = '#3a4a3a', fg = '#e8d8a0') {
  return canvasTex(256, 128, (g, w, h) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    g.strokeStyle = fg; g.lineWidth = 6; g.strokeRect(6, 6, w - 12, h - 12);
    g.fillStyle = fg; g.font = 'bold 52px monospace'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text, w / 2, h / 2);
    for (let i = 0; i < 60; i++) { g.fillStyle = 'rgba(60,30,10,0.3)'; g.fillRect(Math.random() * w, Math.random() * h, 6, 3); }
  });
}

export function hazardTex() {
  return canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#c8a020'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#222';
    for (let i = -2; i < 8; i++) { g.save(); g.translate(i * 32, 0); g.rotate(0.6); g.fillRect(0, -40, 16, 220); g.restore(); }
  }, 3);
}

// ---- shared palette / materials ----
export const PALETTE = {
  sand: 0xc9a06c, sandDark: 0xa87f4f, dirt: 0x8a6a42, rock: 0x8a7a68,
  rust: 0x8a4a2b, rustDark: 0x5e3a22, rustLight: 0xa86a3a,
  metal: 0x6b6f72, metalDark: 0x3f4245, metalLight: 0x9aa0a3,
  whitePaint: 0xd8d2c4, fadedWhite: 0xb8b0a0,
  teal: 0x3a8a8a, tealDark: 0x2a6a6a,
  containerRed: 0x7a3b2e, containerBlue: 0x3f5a6a, containerGreen: 0x5a6b3a,
  containerMustard: 0x9a7a2e, containerGrey: 0x6a6f72,
  wood: 0x7a5a38, woodDark: 0x5a4028, cloth: 0xc8b8a0,
  tire: 0x222222, glass: 0x1a2a30, windowLit: 0xffc86a,
  green: 0x4a7a3a, cactus: 0x3a6a3a,
};

let _mats = null;
export function getMaterials() {
  if (_mats) return _mats;
  const std = (color, opts = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.9, metalness: 0.15, ...opts });
  _mats = {
    sand: new THREE.MeshStandardMaterial({ map: sandTex(), roughness: 1, metalness: 0 }),
    dirt: std(0x8a6a42, { roughness: 1 }),
    dirtDark: std(0x6e5232, { roughness: 1 }),
    rock: std(PALETTE.rock, { roughness: 1 }),
    rust: new THREE.MeshStandardMaterial({ map: rustTex('#8a5a35'), roughness: 0.95, metalness: 0.25 }),
    rustDark: std(PALETTE.rustDark, { roughness: 0.95, metalness: 0.2 }),
    rustLight: std(PALETTE.rustLight, { roughness: 0.9, metalness: 0.2 }),
    metal: std(PALETTE.metal, { roughness: 0.6, metalness: 0.6 }),
    metalDark: std(PALETTE.metalDark, { roughness: 0.7, metalness: 0.5 }),
    metalLight: std(PALETTE.metalLight, { roughness: 0.5, metalness: 0.6 }),
    whitePaint: std(PALETTE.whitePaint, { roughness: 0.7, metalness: 0.2 }),
    fadedWhite: std(PALETTE.fadedWhite, { roughness: 0.85, metalness: 0.15 }),
    teal: new THREE.MeshStandardMaterial({ map: corrugatedTex('#3a8a8a', '#1f4a4a'), roughness: 0.8, metalness: 0.3 }),
    tealDark: std(PALETTE.tealDark, { roughness: 0.85, metalness: 0.3 }),
    corrugatedRust: new THREE.MeshStandardMaterial({ map: corrugatedTex('#7a4a33', '#4a2a18'), roughness: 0.9, metalness: 0.3 }),
    corrugatedGrey: new THREE.MeshStandardMaterial({ map: corrugatedTex('#7a7f82', '#4a4d4f'), roughness: 0.85, metalness: 0.35 }),
    corrugatedGreen: new THREE.MeshStandardMaterial({ map: corrugatedTex('#5a6b3a', '#3a4a22'), roughness: 0.9, metalness: 0.25 }),
    containerRed: new THREE.MeshStandardMaterial({ map: corrugatedTex('#7a3b2e', '#4a2018'), roughness: 0.85, metalness: 0.3 }),
    containerBlue: new THREE.MeshStandardMaterial({ map: corrugatedTex('#3f5a6a', '#243a48'), roughness: 0.85, metalness: 0.3 }),
    containerGreen: new THREE.MeshStandardMaterial({ map: corrugatedTex('#5a6b3a', '#3a4a22'), roughness: 0.85, metalness: 0.3 }),
    containerMustard: new THREE.MeshStandardMaterial({ map: corrugatedTex('#9a7a2e', '#6a5218'), roughness: 0.85, metalness: 0.3 }),
    containerGrey: new THREE.MeshStandardMaterial({ map: corrugatedTex('#6a6f72', '#3f4245'), roughness: 0.85, metalness: 0.3 }),
    wood: std(PALETTE.wood, { roughness: 1 }),
    woodDark: std(PALETTE.woodDark, { roughness: 1 }),
    cloth: std(PALETTE.cloth, { roughness: 1, side: THREE.DoubleSide }),
    tire: std(PALETTE.tire, { roughness: 1 }),
    glass: std(PALETTE.glass, { roughness: 0.2, metalness: 0.4 }),
    windowLit: new THREE.MeshStandardMaterial({ color: PALETTE.windowLit, emissive: 0xffa030, emissiveIntensity: 1.2, roughness: 0.4 }),
    dark: std(0x1a1512, { roughness: 1 }),
    cactus: std(PALETTE.cactus, { roughness: 0.9 }),
    bush: std(0x8a7a3a, { roughness: 1 }),
    hazard: new THREE.MeshStandardMaterial({ map: hazardTex(), roughness: 0.8 }),
    redPaint: std(0x9a3a2a, { roughness: 0.7, metalness: 0.2 }),
    orangePaint: std(0xc86a2a, { roughness: 0.7, metalness: 0.2 }),
  };
  _mats.containerMats = [_mats.containerRed, _mats.containerBlue, _mats.containerGreen, _mats.containerMustard, _mats.containerGrey];
  _mats.rustMats = [_mats.rust, _mats.rustDark, _mats.rustLight, _mats.corrugatedRust];
  return _mats;
}

// ---- geometry cache (reuse by rounded size) ----
const geoCache = new Map();
export function box(w, h, d) {
  const k = `b${w.toFixed(2)},${h.toFixed(2)},${d.toFixed(2)}`;
  if (!geoCache.has(k)) geoCache.set(k, new THREE.BoxGeometry(w, h, d));
  return geoCache.get(k);
}
export function cyl(rt, rb, h, seg = 10) {
  const k = `c${rt.toFixed(2)},${rb.toFixed(2)},${h.toFixed(2)},${seg}`;
  if (!geoCache.has(k)) geoCache.set(k, new THREE.CylinderGeometry(rt, rb, h, seg));
  return geoCache.get(k);
}
export function mesh(geo, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}
export function boxMesh(w, h, d, mat, x = 0, y = 0, z = 0) { return mesh(box(w, h, d), mat, x, y, z); }
export function cylMesh(rt, rb, h, mat, x = 0, y = 0, z = 0, seg = 10) { return mesh(cyl(rt, rb, h, seg), mat, x, y, z); }
