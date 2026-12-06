// Gallery service: the photo library behind the Gallery app and the wallpaper system.
// Built-in photos ship in /assets/gallery. Imported photos (from a file picker) and saved vehicle renders are
// downscaled, JPEG-encoded and kept in IndexedDB; their metadata lives in storage. Every photo has a stable id,
// so settings refer to wallpapers by id (`wallpaperPhoto`, `lockPhoto`) rather than by URL.
import { OS } from '../os/system.js';

const asset = (f) => new URL(`../../assets/gallery/${f}`, import.meta.url).href;
const BUILTIN = [
  ['b01', 'Mountain pass', 'Alps · blue hour'],
  ['b02', 'Night circuit', 'Grandstand · long exposure'],
  ['b03', 'Salt flat', 'Desert · dusk'],
  ['b04', 'Coast road', 'Cliffs · sunrise'],
  ['b05', 'Neon city', 'Elevated motorway · rain'],
  ['b06', 'Aurora road', 'Pine forest · snow'],
  ['b07', 'Carbon', 'Macro · weave'],
  ['b08', 'Pit garage', 'Paddock · night'],
].map(([id, title, place], i) => ({ id, title, place, album: 'wallpapers', builtin: true, ts: Date.UTC(2026, 10, 2 + i * 3, 9 + i), w: 1920, h: 1080, src: asset(`${id.slice(1)}.jpg`), thumb: asset(`t${id.slice(1)}.jpg`) }));

export const ALBUMS = [
  { id: 'all', name: 'All photos', icon: 'image' },
  { id: 'favourites', name: 'Favourites', icon: 'heart' },
  { id: 'wallpapers', name: 'Wallpapers', icon: 'wallpaper' },
  { id: 'garage', name: 'Garage', icon: 'car' },
  { id: 'imported', name: 'Imported', icon: 'download' },
];

const DB = 'frontier-gallery', STORE = 'photos';
function idb() {
  return new Promise((res, rej) => {
    if (!('indexedDB' in globalThis)) { rej(new Error('no indexedDB')); return; }
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
}
const tx = (db, mode, fn) => new Promise((res, rej) => { const t = db.transaction(STORE, mode), s = t.objectStore(STORE), out = fn(s); t.oncomplete = () => res(out?.result ?? out); t.onerror = () => rej(t.error); });

/** Downscale an image source to fit max×max and encode as JPEG. */
async function encode(src, max, q = 0.82) {
  const w0 = src.width || src.naturalWidth, h0 = src.height || src.naturalHeight;
  const k = Math.min(1, max / Math.max(w0, h0)), w = Math.round(w0 * k), h = Math.round(h0 * k);
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  c.getContext('2d').drawImage(src, 0, 0, w, h);
  const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', q));
  return { blob, w, h };
}

export class GalleryService {
  constructor() {
    this.items = OS.storage.get('gallery.items', []);
    this.favs = new Set(OS.storage.get('gallery.favs', ['b06']));
    this.urls = new Map(); // id -> object URL (imported photos)
    this.ready = this._open();
  }
  async _open() {
    try { this.db = await idb(); } catch { this.db = null; }
    if (!this.db) { this.items = []; return; }
    // drop metadata whose blob went missing (e.g. the browser cleared site data)
    const keys = await tx(this.db, 'readonly', (s) => s.getAllKeys());
    const have = new Set(keys || []);
    const before = this.items.length;
    this.items = this.items.filter((it) => have.has(it.id));
    if (this.items.length !== before) this._save();
    OS.bus.emit('gallery:changed');
  }
  _save() { OS.storage.set('gallery.items', this.items); OS.storage.set('gallery.favs', [...this.favs]); }

  all() { return [...this.items, ...BUILTIN].sort((a, b) => b.ts - a.ts); }
  list(album = 'all') {
    const a = this.all();
    if (album === 'favourites') return a.filter((p) => this.favs.has(p.id));
    if (album === 'all') return a;
    return a.filter((p) => p.album === album);
  }
  get(id) { return BUILTIN.find((p) => p.id === id) || this.items.find((p) => p.id === id) || null; }
  count(album) { return this.list(album).length; }

  /** Resolve a photo URL (full or thumbnail). Imported photos come from IndexedDB as object URLs. */
  async url(id, thumb = false) {
    const p = this.get(id); if (!p) return null;
    if (p.builtin) return thumb ? p.thumb : p.src;
    const key = id + (thumb ? ':t' : '');
    if (this.urls.has(key)) return this.urls.get(key);
    await this.ready; if (!this.db) return null;
    const rec = await tx(this.db, 'readonly', (s) => s.get(id));
    if (!rec) return null;
    const u = URL.createObjectURL(thumb ? rec.thumb : rec.full);
    this.urls.set(key, u);
    return u;
  }

  async _add(img, meta) {
    await this.ready;
    if (!this.db) throw new Error('Photo storage is unavailable');
    const full = await encode(img, 1920), thumb = await encode(img, 480, 0.72);
    const id = 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    await tx(this.db, 'readwrite', (s) => s.put({ full: full.blob, thumb: thumb.blob }, id));
    const it = { id, ts: Date.now(), w: full.w, h: full.h, ...meta };
    this.items.unshift(it); this._save();
    OS.bus.emit('gallery:changed');
    return it;
  }
  /** Import user-picked image files. Returns the new items. */
  async importFiles(files) {
    const out = [];
    for (const f of files) {
      if (!f.type.startsWith('image/')) continue;
      const bmp = await createImageBitmap(f);
      out.push(await this._add(bmp, { title: f.name.replace(/\.[^.]+$/, '').slice(0, 40) || 'Photo', place: 'Imported', album: 'imported' }));
      bmp.close?.();
    }
    return out;
  }
  /** Save a rendered image (data URL or canvas) into the Garage album. */
  async saveRender(src, title) {
    let img = src;
    if (typeof src === 'string') { img = new Image(); img.src = src; await img.decode(); }
    return this._add(img, { title, place: 'Vehicle render', album: 'garage' });
  }
  async remove(id) {
    const p = this.get(id); if (!p || p.builtin) return false;
    await this.ready;
    if (this.db) await tx(this.db, 'readwrite', (s) => s.delete(id));
    for (const k of [id, id + ':t']) { const u = this.urls.get(k); if (u) { URL.revokeObjectURL(u); this.urls.delete(k); } }
    this.items = this.items.filter((x) => x.id !== id); this.favs.delete(id); this._save();
    const S = OS.settings;
    if (S.get('wallpaperPhoto') === id) S.set('wallpaperPhoto', '');
    if (S.get('lockPhoto') === id) S.set('lockPhoto', '');
    OS.bus.emit('gallery:changed');
    return true;
  }
  isFav(id) { return this.favs.has(id); }
  toggleFav(id) { if (this.favs.has(id)) this.favs.delete(id); else this.favs.add(id); this._save(); OS.bus.emit('gallery:changed'); return this.favs.has(id); }

  /** target: 'home' | 'lock' | 'both' */
  setWallpaper(id, target = 'home') {
    const v = {};
    if (target !== 'lock') { v.wallpaperPhoto = id; v.homeWall = 'image'; }
    if (target !== 'home') { v.lockPhoto = id; v.lockWall = 'image'; }
    OS.settings.set(v);
  }
  usage(id) {
    const S = OS.settings, home = S.get('homeWall') !== 'vehicle' && S.get('wallpaperPhoto') === id, lock = S.get('lockWall') !== 'vehicle' && S.get('lockPhoto') === id;
    return home && lock ? 'Home and lock screen' : home ? 'Home screen' : lock ? 'Lock screen' : '';
  }
}
