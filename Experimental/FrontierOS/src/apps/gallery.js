// Gallery: browse photos by album, view them full screen (swipe / arrows), favourite, import from the device,
// capture renders of the vehicle, and set any photo as the home or lock screen wallpaper.
import { OS } from '../os/system.js';
import { App, appBar, useCss } from '../os/app.js';
import { h, icon, clear, button, iconButton } from '../os/ui.js';
import { ALBUMS } from '../services/gallery.js';
import { buildVehicle } from '../gfx/integratorMesh.js';
import { projectVehicle, renderLayer } from '../gfx/vehicleSnapshot.js';
import { PART } from '../gfx/carMesh.js';

const monthKey = (ts) => new Date(ts).toLocaleDateString(OS.settings.get('language'), { month: 'long', year: 'numeric' });

export default class GalleryApp extends App {
  onCreate(intent) {
    useCss('gallery');
    this.G = OS.services.gallery;
    this.album = 'all';
    this.file = h('input', { type: 'file', accept: 'image/*', multiple: true, style: { display: 'none' }, onchange: (e) => this._import(e.target.files) });
    this.bar = appBar({ title: 'Gallery', onBack: () => OS.wm.back(), actions: [
      button('Import', { variant: 'tonal', icon: 'download', onClick: () => this.file.click() }),
      iconButton('more', (e) => this._more(e.currentTarget), { title: 'More' }),
    ] });
    this.rail = h('nav', { class: 'gl-rail' });
    this.grid = h('div', { class: 'gl-main' });
    this.viewer = h('div', { class: 'gl-viewer' });
    this.root.append(this.bar, h('div', { class: 'gl-body' }, this.rail, this.grid), this.viewer, this.file);
    this.listen('gallery:changed', () => this._render());
    this.listen('settings:wallpaperPhoto', () => this._render());
    this.listen('settings:lockPhoto', () => this._render());
    this.onIntent(intent);
    this._render();
    this.G.ready.then(() => this._render());
  }
  onIntent(intent) {
    if (intent?.album) this.album = intent.album;
    if (intent?.pick === 'wallpaper') { this.album = 'wallpapers'; this.picking = true; }
    if (this.rail) this._render();
  }
  onBack() {
    if (this.preview) { this._closePreview(); return true; }
    if (this.open) { this._closeViewer(); return true; }
    return false;
  }

  // ---- library ----
  _render() {
    const G = this.G;
    clear(this.rail).append(...ALBUMS.map((a) => h('button', { class: `gl-album ${a.id === this.album ? 'on' : ''}`, onClick: () => { this.album = a.id; this._render(); } },
      icon(a.icon, 26), h('span', null, a.name), h('b', null, G.count(a.id)))));
    const list = G.list(this.album), sc = this.grid.scrollTop;
    clear(this.grid);
    const A = ALBUMS.find((a) => a.id === this.album);
    this.grid.append(h('div', { class: 'gl-head' }, h('h2', null, A.name), h('span', { class: 'dim' }, `${list.length} photo${list.length === 1 ? '' : 's'}`),
      this.picking ? h('span', { class: 'gl-pickhint' }, icon('wallpaper', 20), 'Choose a photo for your wallpaper') : null));
    if (!list.length) { this.grid.append(this._empty()); return; }
    let month = null, sect = null;
    for (const p of list) {
      const m = monthKey(p.ts);
      if (m !== month) { month = m; this.grid.append(h('div', { class: 'gl-month' }, m)); sect = h('div', { class: 'gl-grid' }); this.grid.append(sect); }
      sect.append(this._thumb(p, list));
    }
    this.grid.scrollTop = sc;
  }
  _empty() {
    if (this.album === 'garage') return h('div', { class: 'gl-empty' }, icon('car', 56), h('b', null, 'No vehicle photos yet'), h('span', { class: 'dim' }, 'Capture a render of your car to use it as a wallpaper'), button('Capture vehicle', { icon: 'camera', onClick: () => this._capture() }));
    if (this.album === 'favourites') return h('div', { class: 'gl-empty' }, icon('heart', 56), h('b', null, 'No favourites'), h('span', { class: 'dim' }, 'Tap the heart on a photo to keep it here'));
    return h('div', { class: 'gl-empty' }, icon('image', 56), h('b', null, 'No photos'), h('span', { class: 'dim' }, 'Import photos from this device'), button('Import photos', { icon: 'download', onClick: () => this.file.click() }));
  }
  _thumb(p, list) {
    const img = h('img', { alt: p.title, loading: 'lazy', draggable: false });
    this.G.url(p.id, true).then((u) => { if (u) img.src = u; });
    const use = this.G.usage(p.id);
    const el = h('button', { class: 'gl-thumb', dataset: { id: p.id } }, img,
      this.G.isFav(p.id) ? h('span', { class: 'gl-fav' }, icon('heartFill', 20)) : null,
      use ? h('span', { class: 'gl-use' }, icon('wallpaper', 18), use) : null);
    let timer = null, long = false;
    el.addEventListener('pointerdown', () => { long = false; timer = setTimeout(() => { long = true; this._thumbMenu(el, p); }, 520); });
    const cancel = () => clearTimeout(timer);
    el.addEventListener('pointerup', cancel); el.addEventListener('pointerleave', cancel); el.addEventListener('pointercancel', cancel);
    el.addEventListener('click', () => { if (!long) this._openViewer(p.id, list); });
    return el;
  }
  _thumbMenu(anchor, p) {
    OS.ui.menu(anchor, [
      { label: 'Open', icon: 'expand', onClick: () => this._openViewer(p.id, this.G.list(this.album)) },
      { label: 'Set as wallpaper', icon: 'wallpaper', onClick: () => this._previewWallpaper(p.id) },
      { label: this.G.isFav(p.id) ? 'Remove from favourites' : 'Add to favourites', icon: 'heart', onClick: () => this.G.toggleFav(p.id) },
      p.builtin ? null : '-',
      p.builtin ? null : { label: 'Delete', icon: 'trash', onClick: () => this._delete(p) },
    ].filter(Boolean));
  }
  _more(anchor) {
    OS.ui.menu(anchor, [
      { label: 'Import photos', icon: 'download', onClick: () => this.file.click() },
      { label: 'Capture vehicle', icon: 'camera', onClick: () => this._capture() },
      '-',
      { label: 'Wallpaper settings', icon: 'settings', onClick: () => OS.launch('settings', { page: 'style' }) },
    ], { alignRight: true });
  }
  async _import(files) {
    if (!files?.length) return;
    try {
      const out = await this.G.importFiles([...files]);
      this.file.value = '';
      if (out.length) { this.album = 'imported'; this._render(); this.toast(`${out.length} photo${out.length > 1 ? 's' : ''} imported`); }
      else this.toast('No images were selected');
    } catch (e) { this.toast('Could not import: ' + (e.message || e)); }
  }
  /** Software-render the vehicle (current setup and paint) into a 1920×1080 photo in the Garage album. */
  async _capture() {
    const V = OS.services.vehicle, W = 1920, H = 1080;
    const mesh = buildVehicle(V.geo(), V.paint);
    const proj = projectVehicle(mesh, 'side', W, H, { pad: 0.14, dpr: 1 });
    const cv = document.createElement('canvas'); cv.width = proj.W; cv.height = proj.H;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#121418'; ctx.fillRect(0, 0, cv.width, cv.height);
    const floor = proj.toPx(0, 0)[1];
    ctx.fillStyle = '#0b0c0f'; ctx.fillRect(0, floor, cv.width, cv.height - floor);
    ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.beginPath(); ctx.ellipse(cv.width / 2, floor + 4, proj.W * 0.36, 26, 0, 0, Math.PI * 2); ctx.fill();
    ctx.drawImage(renderLayer(proj, (p) => p !== PART.GROUND), 0, 0);
    const n = this.G.count('garage') + 1;
    try {
      const it = await this.G.saveRender(cv, `${V.config.name} · ${n}`);
      this.album = 'garage'; this._render(); this.toast('Vehicle photo saved');
      this._openViewer(it.id, this.G.list('garage'));
    } catch (e) { this.toast('Could not save: ' + (e.message || e)); }
  }
  async _delete(p) {
    if (!(await OS.ui.confirm(`Delete “${p.title}”?`, 'The photo will be removed from this vehicle.', 'Delete', true))) return;
    await this.G.remove(p.id);
    if (this.open) this._closeViewer();
    this.toast('Photo deleted');
  }

  // ---- full-screen viewer ----
  _openViewer(id, list) {
    this.open = { list: list.map((p) => p.id), i: Math.max(0, list.findIndex((p) => p.id === id)) };
    this.viewer.classList.add('show');
    this._showPhoto();
  }
  _closeViewer() { this.open = null; this.viewer.classList.remove('show'); clear(this.viewer); this._render(); }
  _step(d) {
    const o = this.open; if (!o) return;
    const i = o.i + d; if (i < 0 || i >= o.list.length) return;
    o.i = i; this._showPhoto(d);
  }
  async _showPhoto(dir = 0) {
    const o = this.open, id = o.list[o.i], p = this.G.get(id);
    if (!p) { this._closeViewer(); return; }
    const img = h('img', { class: 'gl-photo', alt: p.title, draggable: false });
    if (dir) img.style.transform = `translateX(${dir * 60}px)`, img.style.opacity = '0';
    const use = this.G.usage(id), fav = this.G.isFav(id);
    const stage = h('div', { class: 'gl-stage' }, img);
    clear(this.viewer).append(stage,
      h('div', { class: 'gl-vtop' }, iconButton('back', () => this._closeViewer(), { title: 'Back', size: 28 }),
        h('div', { class: 'gl-vtitle' }, h('b', null, p.title), h('span', null, `${p.place || ''} · ${new Date(p.ts).toLocaleDateString(OS.settings.get('language'), { day: 'numeric', month: 'short', year: 'numeric' })}`)),
        h('span', { class: 'gl-vcount' }, `${o.i + 1} / ${o.list.length}`)),
      o.i > 0 ? h('button', { class: 'gl-nav prev', onClick: () => this._step(-1), html: '<svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M15 5l-7 7 7 7"/></svg>' }) : null,
      o.i < o.list.length - 1 ? h('button', { class: 'gl-nav next', onClick: () => this._step(1), html: '<svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M9 5l7 7-7 7"/></svg>' }) : null,
      h('div', { class: 'gl-vbar' },
        h('button', { class: `gl-act ${fav ? 'on' : ''}`, onClick: () => { this.G.toggleFav(id); this._showPhoto(); } }, icon(fav ? 'heartFill' : 'heart', 26), h('span', null, fav ? 'Favourite' : 'Favourite')),
        h('button', { class: 'gl-act primary', onClick: () => this._previewWallpaper(id) }, icon('wallpaper', 26), h('span', null, use ? `Wallpaper · ${use}` : 'Set as wallpaper')),
        h('button', { class: 'gl-act', onClick: () => this._info(p) }, icon('info', 26), h('span', null, 'Details')),
        p.builtin ? null : h('button', { class: 'gl-act', onClick: () => this._delete(p) }, icon('trash', 26), h('span', null, 'Delete'))));
    const u = await this.G.url(id);
    if (u) img.src = u;
    if (dir) requestAnimationFrame(() => { img.style.transform = ''; img.style.opacity = ''; });
    // swipe between photos
    let x0 = null, dx = 0;
    stage.addEventListener('pointerdown', (e) => { x0 = e.clientX; dx = 0; img.style.transition = 'none'; });
    stage.addEventListener('pointermove', (e) => { if (x0 == null) return; dx = (e.clientX - x0) / OS.scale; img.style.transform = `translateX(${dx}px)`; });
    const end = () => { if (x0 == null) return; x0 = null; img.style.transition = ''; img.style.transform = ''; if (dx < -120) this._step(1); else if (dx > 120) this._step(-1); };
    stage.addEventListener('pointerup', end); stage.addEventListener('pointercancel', end);
  }
  _info(p) {
    const kv = (k, v) => h('div', { class: 'gl-kv' }, h('span', null, k), h('b', null, v));
    OS.ui.sheet('Details', h('div', { class: 'gl-info' },
      kv('Title', p.title), kv('Album', ALBUMS.find((a) => a.id === p.album)?.name || '—'), kv('Taken', new Date(p.ts).toLocaleString(OS.settings.get('language'))),
      kv('Resolution', `${p.w} × ${p.h}`), kv('Source', p.builtin ? 'Frontier wallpapers' : p.place || 'Imported'),
      kv('Used as', this.G.usage(p.id) || 'Not in use')));
  }

  // ---- wallpaper preview (Android-style: see it with the clock, then pick home / lock / both) ----
  async _previewWallpaper(id) {
    const S = OS.settings, u = await this.G.url(id);
    if (!u) return;
    const now = new Date();
    const pv = h('div', { class: 'gl-preview' },
      h('img', { src: u, alt: '', class: 'gl-pv-img', style: { opacity: Math.min(1, S.get('wallpaperDim')) } }),
      h('div', { class: 'gl-pv-clock' }, h('div', { class: 'gl-pv-time' }, S.time(now).replace(/ (AM|PM)/, '')), h('div', { class: 'gl-pv-date' }, S.date(now, { weekday: 'short', day: 'numeric', month: 'long' }))),
      h('div', { class: 'gl-pv-bar' },
        h('div', { class: 'gl-pv-t' }, 'Set wallpaper'),
        button('Home screen', { variant: 'tonal', icon: 'home', onClick: () => this._apply(id, 'home') }),
        button('Lock screen', { variant: 'tonal', icon: 'lock', onClick: () => this._apply(id, 'lock') }),
        button('Home and lock', { icon: 'check', onClick: () => this._apply(id, 'both') }),
        button('Cancel', { variant: 'text', onClick: () => this._closePreview() })));
    this.preview = pv;
    this.root.append(pv);
    requestAnimationFrame(() => pv.classList.add('show'));
  }
  _closePreview() { const pv = this.preview; this.preview = null; if (!pv) return; pv.classList.remove('show'); setTimeout(() => pv.remove(), 250); }
  _apply(id, target) {
    this.G.setWallpaper(id, target);
    this._closePreview();
    this.toast(target === 'both' ? 'Wallpaper set for home and lock screen' : target === 'home' ? 'Home screen wallpaper set' : 'Lock screen wallpaper set');
    if (this.open) this._showPhoto();
    if (this.picking && target !== 'lock') { this.picking = false; this._render(); }
  }
}
