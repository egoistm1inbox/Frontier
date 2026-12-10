// Shared WebGPU device acquisition. Returns null when WebGPU is unavailable or disabled,
// in which case renderers fall back to Canvas2D.
let pending = null;
let forced = 'auto';
export const gpuInfo = { backend: 'pending', vendor: '', architecture: '', description: '' };

export function setRendererPreference(pref) { forced = pref; }

export function getGPU() {
  if (forced === 'canvas') { gpuInfo.backend = 'canvas2d'; return Promise.resolve(null); }
  if (pending) return pending;
  pending = (async () => {
    try {
      if (!('gpu' in navigator)) throw new Error('navigator.gpu missing');
      const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
      if (!adapter) throw new Error('no adapter');
      const device = await adapter.requestDevice();
      device.lost.then((info) => { console.warn('[gpu] device lost', info.message); gpuInfo.backend = 'lost'; pending = null; });
      device.addEventListener?.('uncapturederror', (e) => console.error('[gpu]', e.error?.message));
      const info = adapter.info || {};
      Object.assign(gpuInfo, { backend: 'webgpu', vendor: info.vendor || 'unknown', architecture: info.architecture || '', description: info.description || '' });
      return { device, adapter, format: navigator.gpu.getPreferredCanvasFormat() };
    } catch (e) {
      console.info('[gpu] WebGPU unavailable, using Canvas2D fallback:', e.message);
      gpuInfo.backend = 'canvas2d';
      return null;
    }
  })();
  return pending;
}

/** Size a canvas' backing store to its on-screen size (accounts for stage scaling + DPR). */
export function fitCanvas(canvas, maxDpr = 2, scale = 1) {
  const r = canvas.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, maxDpr) * scale;
  const w = Math.max(1, Math.round(r.width * dpr)), h = Math.max(1, Math.round(r.height * dpr));
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; return true; }
  return false;
}
