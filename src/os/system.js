// Frontier OS kernel singleton: event bus, persistent storage and service registry.
// In the C++ port this maps to a `System` object owning the EventBus/Storage/Services.

class EventBus {
  constructor() { this.map = new Map(); }
  on(evt, fn) {
    if (!this.map.has(evt)) this.map.set(evt, new Set());
    this.map.get(evt).add(fn);
    return () => this.map.get(evt)?.delete(fn);
  }
  once(evt, fn) { const off = this.on(evt, (d) => { off(); fn(d); }); return off; }
  emit(evt, data) {
    const set = this.map.get(evt);
    if (set) for (const fn of [...set]) { try { fn(data); } catch (e) { console.error(`[bus] ${evt}`, e); } }
  }
}

const PREFIX = 'frontier.os.';
export const storage = {
  get(key, def) {
    try { const v = localStorage.getItem(PREFIX + key); return v == null ? def : JSON.parse(v); } catch { return def; }
  },
  set(key, val) { try { localStorage.setItem(PREFIX + key, JSON.stringify(val)); } catch { /* quota */ } },
  remove(key) { localStorage.removeItem(PREFIX + key); },
  clearPrefix(p) { Object.keys(localStorage).filter((k) => k.startsWith(PREFIX + p)).forEach((k) => localStorage.removeItem(k)); },
  wipe() { Object.keys(localStorage).filter((k) => k.startsWith(PREFIX)).forEach((k) => localStorage.removeItem(k)); },
};

export const OS = {
  name: 'Frontier OS',
  version: '3.7.0 · Graphite',
  build: 'FRT31.261206.graphite',
  bus: new EventBus(),
  storage,
  // assigned during boot (main.js)
  settings: null, packages: null, wm: null, launcher: null, notifications: null, ui: null,
  audio: null, services: {}, stage: null, scale: 1,
  stageRect(el) {
    const s = OS.stage.getBoundingClientRect(), r = el.getBoundingClientRect(), k = OS.scale;
    return { left: (r.left - s.left) / k, top: (r.top - s.top) / k, width: r.width / k, height: r.height / k };
  },
  launch(appId, intent, originEl) { return OS.wm.open(appId, intent || {}, originEl); },
};
window.FrontierOS = OS; // handy for debugging in devtools
