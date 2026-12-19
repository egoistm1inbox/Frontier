import * as THREE from 'three';

const cache = new Map();

function makeCanvasTexture(key, width, height, draw) {
  if (typeof document === 'undefined') return null;
  if (cache.has(key)) return cache.get(key);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  draw(ctx, width, height);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  cache.set(key, tex);
  return tex;
}

/** Subtle grain for timber. */
export function woodTexture(base) {
  return makeCanvasTexture(`wood:${base}`, 512, 512, (ctx, w, h) => {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 220; i++) {
      const y = Math.random() * h;
      const alpha = 0.02 + Math.random() * 0.07;
      const dark = Math.random() > 0.42;
      ctx.strokeStyle = dark ? `rgba(40,24,10,${alpha})` : `rgba(255,240,215,${alpha * 0.9})`;
      ctx.lineWidth = 0.6 + Math.random() * 2.4;
      ctx.beginPath();
      ctx.moveTo(0, y);
      for (let x = 0; x <= w; x += 32) {
        ctx.lineTo(x, y + Math.sin((x + i * 37) * 0.011) * (2 + Math.random() * 3));
      }
      ctx.stroke();
    }
    for (let i = 0; i < 26; i++) {
      const x = Math.random() * w;
      const y = Math.random() * h;
      const r = 2 + Math.random() * 9;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(60,36,14,0.10)');
      g.addColorStop(1, 'rgba(60,36,14,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  });
}

/** Blotchy cast plaster / concrete. */
export function concreteTexture(base) {
  return makeCanvasTexture(`concrete:${base}`, 512, 512, (ctx, w, h) => {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 90; i++) {
      const x = Math.random() * w;
      const y = Math.random() * h;
      const r = 10 + Math.random() * 70;
      const dark = Math.random() > 0.5;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, dark ? 'rgba(90,84,74,0.05)' : 'rgba(255,255,255,0.06)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    for (let i = 0; i < 2400; i++) {
      ctx.fillStyle = Math.random() > 0.5 ? 'rgba(70,64,56,0.05)' : 'rgba(255,255,255,0.06)';
      ctx.fillRect(Math.random() * w, Math.random() * h, 1.6, 1.6);
    }
  });
}

/** Entrance signage, drawn with the library's own name. */
export function signageTexture(name, seed, palette) {
  return makeCanvasTexture(`sign:${seed}`, 1024, 256, (ctx, w, h) => {
    ctx.fillStyle = '#171512';
    ctx.fillRect(0, 0, w, h);
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, 'rgba(255,255,255,0.05)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#f2ece1';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    let size = 92;
    ctx.font = `500 ${size}px Georgia, 'Times New Roman', serif`;
    while (ctx.measureText(name).width > w - 90 && size > 34) {
      size -= 4;
      ctx.font = `500 ${size}px Georgia, 'Times New Roman', serif`;
    }
    ctx.fillText(name, w / 2, h / 2 - 26);
    ctx.fillStyle = palette.accent;
    ctx.fillRect(w / 2 - 46, h / 2 + 30, 92, 3);
    ctx.fillStyle = 'rgba(242,236,225,0.72)';
    ctx.font = '400 26px Helvetica, Arial, sans-serif';
    ctx.letterSpacing = '8px';
    ctx.fillText('PUBLIC READING ROOMS', w / 2, h / 2 + 66);
  });
}
