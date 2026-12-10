// Vector map renderer (Canvas2D) shared by Navigation app and the home-screen widget.
import { fitCanvas } from './gpu.js';

const POI_COL = { arena: '#8f7cff', garage: '#3fc8ff', fuel: '#3cf5a6', food: '#ff5c8a', parking: '#3fa9ff', pit: '#ff2d46', shop: '#a46bff', home: '#ffffff', saved: '#ffd84a', street: '#9aa0a8', pin: '#ff2d46' };
const STYLES = {
  dark: { bg: '#0a0a0b', block: '#151618', blockEdge: '#1c1d20', park: '#121314', water: '#060607', street: '#2a2b2f', avenue: '#3a3c41', highway: '#5a5d63', casing: '#08090a', label: 'rgba(170,176,186,0.75)', halo: 'rgba(8,9,10,0.9)' },
  day: { bg: '#e8eaee', block: '#d5d8de', blockEdge: '#c9ccd3', park: '#cfe6d2', water: '#bcd6ef', street: '#ffffff', avenue: '#ffffff', highway: '#ffd98f', casing: '#b9bdc6', label: 'rgba(40,44,52,0.85)', halo: 'rgba(255,255,255,0.9)' },
};

export class MapView {
  constructor(canvas, nav, opts = {}) {
    this.canvas = canvas; this.nav = nav; this.map = nav.map;
    this.opts = { interactive: true, labels: true, pois: true, maxDpr: 2, ...opts };
    const p = nav.state.pos;
    this.cam = { x: p.x, y: p.y, zoom: opts.zoom || 0.35, rot: 0 };
    this.follow = !!opts.follow;
    this.headingUp = false;
    this.style = 'dark';
    this.accent = '#3e91ff';
    this.preview = null; // route preview(s)
    this.selected = null; this.pin = null;
    this.handlers = {};
    this.dirty = true;
    if (this.opts.interactive) this._bind();
  }
  on(e, f) { this.handlers[e] = f; }
  setStyle(s, accent) { this.style = s; if (accent) this.accent = accent; this.dirty = true; }
  worldToScreen(x, y) {
    const { w, h } = this._wh(), c = this.cam, k = this._k();
    const dx = x - c.x, dy = y - c.y, cs = Math.cos(-c.rot), sn = Math.sin(-c.rot);
    return [w / 2 + (dx * cs - dy * sn) * c.zoom * k, h / 2 + (dx * sn + dy * cs) * c.zoom * k];
  }
  screenToWorld(sx, sy) {
    const { w, h } = this._wh(), c = this.cam, k = this._k();
    const dx = (sx - w / 2) / (c.zoom * k), dy = (sy - h / 2) / (c.zoom * k), cs = Math.cos(c.rot), sn = Math.sin(c.rot);
    return [c.x + dx * cs - dy * sn, c.y + dx * sn + dy * cs];
  }
  _wh() { return { w: this.canvas.width, h: this.canvas.height }; }
  _k() { return this.canvas.width / Math.max(1, this.canvas.offsetWidth); }
  clientToCanvas(cx, cy) { const r = this.canvas.getBoundingClientRect(); return [(cx - r.left) / r.width * this.canvas.width, (cy - r.top) / r.height * this.canvas.height]; }
  fitBounds(pts, pad = 120) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [x, y] of pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    const cw = this.canvas.offsetWidth - pad * 2 - (this.opts.leftInset || 0), ch = this.canvas.offsetHeight - pad * 2;
    this.cam.rot = 0;
    this.cam.zoom = Math.max(0.05, Math.min(2, Math.min(cw / Math.max(1, x1 - x0), ch / Math.max(1, y1 - y0))));
    const off = (this.opts.leftInset || 0) / 2 / this.cam.zoom;
    this.cam.x = (x0 + x1) / 2 - off; this.cam.y = (y0 + y1) / 2;
    this.follow = false; this.dirty = true;
  }
  draw() {
    fitCanvas(this.canvas, this.opts.maxDpr);
    const ctx = this.canvas.getContext('2d'), { w, h } = this._wh(), S = STYLES[this.style] || STYLES.dark, c = this.cam, k = this._k(), z = c.zoom * k;
    const st = this.nav.state;
    if (this.follow) {
      const look = this.opts.lookAhead ?? 0;
      c.x += (st.pos.x + Math.cos(st.heading) * look - c.x) * 0.25; c.y += (st.pos.y + Math.sin(st.heading) * look - c.y) * 0.25;
      if (this.headingUp) { let d = (st.heading + Math.PI / 2) - c.rot; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; c.rot += d * 0.15; }
    }
    if (!this.headingUp && !this.follow) c.rot *= 0.8;
    else if (!this.headingUp) c.rot *= 0.8;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = S.bg; ctx.fillRect(0, 0, w, h);
    ctx.setTransform(z * Math.cos(-c.rot), z * Math.sin(-c.rot), -z * Math.sin(-c.rot), z * Math.cos(-c.rot), 0, 0);
    // apply translation in screen space
    const m = ctx.getTransform(); m.e = w / 2 - (m.a * c.x + m.c * c.y); m.f = h / 2 - (m.b * c.x + m.d * c.y); ctx.setTransform(m);
    const M = this.map;
    const poly = (pts) => { ctx.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]); ctx.closePath(); };
    ctx.fillStyle = S.water; ctx.beginPath(); poly(M.lake); ctx.fill();
    ctx.strokeStyle = S.water; ctx.lineWidth = 150; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.beginPath(); M.river.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.stroke();
    ctx.fillStyle = S.park; ctx.beginPath(); M.parks.forEach(poly); ctx.fill();
    ctx.fillStyle = S.block; ctx.beginPath(); M.buildings.forEach(poly); ctx.fill();
    if (z > 0.6) { ctx.strokeStyle = S.blockEdge; ctx.lineWidth = 1 / z; ctx.stroke(); }
    // roads
    const px = (v) => Math.max(v / z, v * 0.55);
    const drawEdges = (cls, width, col, casing) => {
      ctx.beginPath();
      for (const e of M.edges) { if (e.cls !== cls) continue; const a = M.nodes[e.a], b = M.nodes[e.b]; ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); }
      if (casing) { ctx.strokeStyle = S.casing; ctx.lineWidth = width + px(3); ctx.stroke(); }
      ctx.strokeStyle = col; ctx.lineWidth = width; ctx.stroke();
    };
    drawEdges('street', Math.max(12, px(3)), S.street, false);
    drawEdges('avenue', Math.max(18, px(5)), S.avenue, true);
    drawEdges('highway', Math.max(26, px(7)), S.highway, true);
    // route previews / active route
    const drawRoute = (r, col, width, alpha = 1, fromS = 0) => {
      ctx.globalAlpha = alpha; ctx.beginPath();
      let started = false;
      for (let i = 0; i < r.pts.length; i++) {
        if (r.cum[i + 1] !== undefined && r.cum[i + 1] < fromS) continue;
        let [x, y] = r.pts[i];
        if (!started && fromS > r.cum[i] && i < r.pts.length - 1) { const t = (fromS - r.cum[i]) / (r.cum[i + 1] - r.cum[i]); x += (r.pts[i + 1][0] - x) * t; y += (r.pts[i + 1][1] - y) * t; }
        if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = S.casing; ctx.lineWidth = width + px(4); ctx.stroke();
      ctx.strokeStyle = col; ctx.lineWidth = width; ctx.stroke();
      ctx.globalAlpha = 1;
    };
    if (this.preview && !st.active) {
      this.preview.forEach((r, i) => { if (i !== this.previewSel) drawRoute(r, '#5b6370', Math.max(16, px(5)), 0.9); });
      const sel = this.preview[this.previewSel || 0]; if (sel) drawRoute(sel, this.accent, Math.max(22, px(7)));
    }
    if (st.active && st.route) drawRoute(st.route, this.accent, Math.max(22, px(7)), 1, st.s);
    // labels (screen space)
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const dpr = k;
    if (this.opts.labels && z > 0.28 * dpr) {
      ctx.font = `${Math.round(12.5 * dpr)}px ${getComputedStyle(document.documentElement).getPropertyValue('--font') || 'sans-serif'}`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const seen = new Set(); let count = 0;
      for (const e of M.edges) {
        if (count > 70) break;
        const a = M.nodes[e.a], b = M.nodes[e.b];
        const [ax, ay] = this.worldToScreen(a.x, a.y), [bx, by] = this.worldToScreen(b.x, b.y);
        const mx = (ax + bx) / 2, my = (ay + by) / 2;
        if (mx < 0 || my < 0 || mx > w || my > h) continue;
        const len = Math.hypot(bx - ax, by - ay);
        const key = e.name + Math.round(mx / (300 * dpr)) + ',' + Math.round(my / (300 * dpr));
        if (len < 150 * dpr || seen.has(key)) continue;
        seen.add(key); count++;
        let ang = Math.atan2(by - ay, bx - ax); if (ang > Math.PI / 2) ang -= Math.PI; if (ang < -Math.PI / 2) ang += Math.PI;
        ctx.save(); ctx.translate(mx, my); ctx.rotate(ang);
        ctx.lineWidth = 3 * dpr; ctx.strokeStyle = S.halo; ctx.strokeText(e.name, 0, 0); ctx.fillStyle = S.label; ctx.fillText(e.name, 0, 0);
        ctx.restore();
      }
    }
    // POIs
    if (this.opts.pois) {
      const all = [...M.pois, ...this.nav.saved];
      for (const p of all) {
        const [sx, sy] = this.worldToScreen(p.x, p.y);
        if (sx < -20 || sy < -20 || sx > w + 20 || sy > h + 20) continue;
        const sel = this.selected && this.selected.id === p.id;
        const r = (sel ? 11 : 7) * dpr;
        ctx.beginPath(); ctx.arc(sx, sy, r + 3 * dpr, 0, Math.PI * 2); ctx.fillStyle = S.casing; ctx.fill();
        ctx.beginPath(); ctx.arc(sx, sy, r, 0, Math.PI * 2); ctx.fillStyle = POI_COL[p.cat] || '#aaa'; ctx.fill();
        if (z > 0.45 * dpr || sel) {
          ctx.font = `${sel ? 600 : 500} ${Math.round(13 * dpr)}px sans-serif`; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
          ctx.lineWidth = 3 * dpr; ctx.strokeStyle = S.halo; ctx.strokeText(p.name, sx + r + 6 * dpr, sy); ctx.fillStyle = sel ? '#fff' : S.label; if (this.style === 'day' && sel) ctx.fillStyle = '#000'; ctx.fillText(p.name, sx + r + 6 * dpr, sy);
        }
      }
    }
    // destination pin
    const dest = st.active ? st.dest : (this.pin || null);
    if (dest) this._pin(ctx, ...this.worldToScreen(dest.x, dest.y), dpr);
    // vehicle
    const [vx, vy] = this.worldToScreen(st.pos.x, st.pos.y);
    ctx.save(); ctx.translate(vx, vy); ctx.rotate(st.heading - c.rot + Math.PI / 2);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 34 * dpr); g.addColorStop(0, hexA(this.accent, 0.45)); g.addColorStop(1, hexA(this.accent, 0));
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, 34 * dpr, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.moveTo(0, -16 * dpr); ctx.lineTo(11 * dpr, 12 * dpr); ctx.lineTo(0, 6 * dpr); ctx.lineTo(-11 * dpr, 12 * dpr); ctx.closePath();
    ctx.fillStyle = '#fff'; ctx.strokeStyle = this.accent; ctx.lineWidth = 3 * dpr; ctx.fill(); ctx.stroke();
    ctx.restore();
    this.dirty = false;
  }
  _pin(ctx, x, y, dpr) {
    ctx.save(); ctx.translate(x, y);
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.bezierCurveTo(-14 * dpr, -18 * dpr, -14 * dpr, -38 * dpr, 0, -38 * dpr); ctx.bezierCurveTo(14 * dpr, -38 * dpr, 14 * dpr, -18 * dpr, 0, 0);
    ctx.fillStyle = '#ff2d46'; ctx.fill(); ctx.lineWidth = 2 * dpr; ctx.strokeStyle = '#000'; ctx.stroke();
    ctx.beginPath(); ctx.arc(0, -26 * dpr, 5 * dpr, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill();
    ctx.restore();
  }
  hitPoi(cx, cy) {
    const [x, y] = this.clientToCanvas(cx, cy), dpr = this._k();
    let best = null, bd = 22 * dpr;
    for (const p of [...this.map.pois, ...this.nav.saved]) { const [sx, sy] = this.worldToScreen(p.x, p.y); const d = Math.hypot(sx - x, sy - y); if (d < bd) { bd = d; best = p; } }
    return best;
  }
  _bind() {
    const c = this.canvas, pts = new Map();
    let moved = 0, lpT = 0, pinch = null;
    c.style.touchAction = 'none';
    c.addEventListener('pointerdown', (e) => {
      c.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); moved = 0;
      clearTimeout(lpT);
      if (pts.size === 1) lpT = setTimeout(() => { if (moved < 10) { const [x, y] = this.clientToCanvas(e.clientX, e.clientY); this.handlers.longpress?.(this.screenToWorld(x, y)); moved = 999; } }, 600);
      if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), z: this.cam.zoom }; }
    });
    c.addEventListener('pointermove', (e) => {
      const p = pts.get(e.pointerId); if (!p) return;
      const dx = e.clientX - p[0], dy = e.clientY - p[1]; p[0] = e.clientX; p[1] = e.clientY;
      moved += Math.abs(dx) + Math.abs(dy);
      if (pts.size === 2 && pinch) { const [a, b] = [...pts.values()]; this.cam.zoom = Math.max(0.05, Math.min(3, pinch.z * Math.hypot(a[0] - b[0], a[1] - b[1]) / pinch.d)); this.dirty = true; return; }
      if (moved > 6) {
        this.follow = false; this.handlers.pan?.();
        const r = c.getBoundingClientRect(), sc = c.width / r.width, k = this._k(), z = this.cam.zoom * k;
        const wx = (dx * sc) / z, wy = (dy * sc) / z, cs = Math.cos(this.cam.rot), sn = Math.sin(this.cam.rot);
        this.cam.x -= wx * cs - wy * sn; this.cam.y -= wx * sn + wy * cs; this.dirty = true;
      }
    });
    const up = (e) => {
      clearTimeout(lpT); const had = pts.has(e.pointerId); pts.delete(e.pointerId); if (pts.size < 2) pinch = null;
      if (had && moved < 6) { const poi = this.hitPoi(e.clientX, e.clientY); this.handlers.tap?.(poi, e); }
    };
    c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
    c.addEventListener('wheel', (e) => {
      e.preventDefault();
      const [sx, sy] = this.clientToCanvas(e.clientX, e.clientY), before = this.screenToWorld(sx, sy);
      this.cam.zoom = Math.max(0.05, Math.min(3, this.cam.zoom * Math.exp(-e.deltaY * 0.0015)));
      const after = this.screenToWorld(sx, sy); this.cam.x += before[0] - after[0]; this.cam.y += before[1] - after[1];
      this.follow = false; this.dirty = true;
    }, { passive: false });
  }
}
function hexA(hex, a) { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16 & 255},${n >> 8 & 255},${n & 255},${a})`; }
