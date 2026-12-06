// GameHost: canvas sizing, fixed-step loop, unified input (keys / pointer / swipes), pause and game-over overlays.
// Games implement: constructor(host), reset(), update(dt, input), draw(g, W, H), and set this.over = {...} when finished.
import { OS } from '../../os/system.js';
import { h, icon, button, clear } from '../../os/ui.js';

export class GameHost {
  constructor(GameClass, { onExit, onScore, id } = {}) {
    this.id = id; this.onExit = onExit; this.onScore = onScore;
    this.canvas = h('canvas', { class: 'gh-canvas' });
    this.overlay = h('div', { class: 'gh-overlay' });
    this.touch = h('div', { class: 'gh-touch' });
    this.el = h('div', { class: 'gh' }, this.canvas, this.touch, this.overlay);
    this.inp = { keys: new Set(), ptr: { x: 0, y: 0, down: false }, swipes: [], taps: [], held: new Set() };
    this.paused = false; this.running = false;
    this.game = new GameClass(this);
    this._bind();
    this.game.reset();
    if (this.game.controls) this._buildTouch(this.game.controls);
    this._showIntro();
  }
  get W() { return this.canvas.offsetWidth; }
  get H() { return this.canvas.offsetHeight; }
  best() { return OS.storage.get(`games.best.${this.id}`, null); }
  submit(score, lowerIsBetter = false) {
    const b = this.best();
    const better = b == null || (lowerIsBetter ? score < b : score > b);
    if (better) OS.storage.set(`games.best.${this.id}`, score);
    OS.storage.set('games.last', this.id);
    const plays = OS.storage.get(`games.plays.${this.id}`, 0) + 1; OS.storage.set(`games.plays.${this.id}`, plays);
    OS.bus.emit('games:score', { id: this.id, score, best: better });
    this.onScore?.(score, better);
    return better;
  }
  _bind() {
    const c = this.canvas;
    this._kd = (e) => {
      if (!this.el.isConnected || e.target.matches?.('input,textarea')) return;
      const k = e.key.toLowerCase();
      if (['arrowleft', 'arrowright', 'arrowup', 'arrowdown', ' ', 'a', 'd', 'w', 's'].includes(k)) { e.preventDefault(); e.stopPropagation(); }
      if (k === 'p' || k === 'escape') { if (k === 'p') this.togglePause(); return; }
      if (!this.inp.keys.has(k)) this.inp.taps.push({ key: k });
      this.inp.keys.add(k);
    };
    this._ku = (e) => this.inp.keys.delete(e.key.toLowerCase());
    window.addEventListener('keydown', this._kd, true); window.addEventListener('keyup', this._ku, true);
    let sx = 0, sy = 0, st = 0;
    const pos = (e) => { const r = c.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * c.offsetWidth, (e.clientY - r.top) / r.height * c.offsetHeight]; };
    c.addEventListener('pointerdown', (e) => { c.setPointerCapture(e.pointerId); const [x, y] = pos(e); Object.assign(this.inp.ptr, { x, y, down: true }); sx = x; sy = y; st = performance.now(); });
    c.addEventListener('pointermove', (e) => { const [x, y] = pos(e); this.inp.ptr.x = x; this.inp.ptr.y = y; });
    c.addEventListener('pointerup', (e) => {
      const [x, y] = pos(e); this.inp.ptr.down = false;
      const dx = x - sx, dy = y - sy, d = Math.hypot(dx, dy);
      if (d > 40 && performance.now() - st < 500) this.inp.swipes.push(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up'));
      else if (d < 14) this.inp.taps.push({ x, y });
    });
    c.addEventListener('pointercancel', () => { this.inp.ptr.down = false; });
    this._ro = new ResizeObserver(() => this._fit()); this._ro.observe(c);
  }
  _buildTouch(ctrls) {
    clear(this.touch);
    for (const cdef of ctrls) {
      const b = h('button', { class: `gh-btn ${cdef.cls || ''}` }, icon(cdef.icon, 40), cdef.label ? h('span', null, cdef.label) : null);
      const on = (e) => { e.preventDefault(); this.inp.held.add(cdef.id); b.classList.add('on'); };
      const off = () => { this.inp.held.delete(cdef.id); b.classList.remove('on'); };
      b.addEventListener('pointerdown', on); b.addEventListener('pointerup', off); b.addEventListener('pointerleave', off); b.addEventListener('pointercancel', off);
      this.touch.append(b);
    }
  }
  _fit() {
    const c = this.canvas, dpr = Math.min(2, window.devicePixelRatio || 1) * OS.scale;
    const w = Math.max(1, Math.round(c.offsetWidth * dpr)), hh = Math.max(1, Math.round(c.offsetHeight * dpr));
    if (c.width !== w || c.height !== hh) { c.width = w; c.height = hh; this.game.resize?.(c.offsetWidth, c.offsetHeight); }
    this.dpr = dpr;
    if (!this.running) this._draw();
  }
  _draw() { const g = this.canvas.getContext('2d'); g.setTransform(this.dpr || 1, 0, 0, this.dpr || 1, 0, 0); this.game.draw(g, this.W, this.H); }
  start() {
    if (this.running) return;
    this.running = true; this._fit();
    let last = performance.now(), acc = 0;
    const tick = (now) => {
      if (!this.running) return;
      acc += Math.min(0.1, (now - last) / 1000); last = now;
      const STEP = 1 / 120;
      while (acc >= STEP) {
        if (!this.paused && !this.game.over) this.game.update(STEP, this.inp);
        this.inp.swipes.length = 0; this.inp.taps.length = 0;
        acc -= STEP;
      }
      this._draw();
      if (this.game.over && !this._overShown) this._showOver();
      this._raf = requestAnimationFrame(tick);
    };
    this._raf = requestAnimationFrame(tick);
  }
  stop() { this.running = false; cancelAnimationFrame(this._raf); }
  pause(reason) { if (this.game.over || this.paused) return; this.paused = true; this._showPause(reason); }
  resume() { if (!this.paused) return; this.paused = false; this.overlay.classList.remove('show'); this.inp.keys.clear(); }
  togglePause() { this.paused ? this.resume() : this.pause(); }
  restart() { this.game.over = null; this._overShown = false; this.game.reset(); this.paused = false; this.overlay.classList.remove('show'); }
  _card(...kids) { clear(this.overlay).append(h('div', { class: 'gh-card' }, ...kids)); this.overlay.classList.add('show'); }
  _showIntro() {
    const m = this.game.constructor.meta;
    this.paused = true;
    this._card(h('div', { class: 'gh-title' }, m.name), h('div', { class: 'gh-sub' }, m.howto),
      h('div', { class: 'gh-keys' }, ...(m.keys || []).map(([k, v]) => h('div', null, h('kbd', null, k), h('span', null, v)))),
      this.best() != null ? h('div', { class: 'gh-best' }, 'Personal best: ', h('b', null, m.fmt ? m.fmt(this.best()) : this.best())) : null,
      h('div', { class: 'gh-actions' }, button('Play', { icon: 'play', onClick: () => this.resume() }), button('Back', { variant: 'tonal', onClick: () => this.onExit?.() })));
  }
  _showPause(reason) {
    this._card(h('div', { class: 'gh-title' }, reason || 'Paused'), h('div', { class: 'gh-actions' }, button('Resume', { icon: 'play', onClick: () => this.resume() }), button('Restart', { variant: 'tonal', icon: 'refresh', onClick: () => this.restart() }), button('Quit', { variant: 'tonal', onClick: () => this.onExit?.() })));
  }
  _showOver() {
    this._overShown = true;
    const o = this.game.over, m = this.game.constructor.meta;
    const newBest = this.submit(o.score, !!m.lowerIsBetter);
    this._card(h('div', { class: 'gh-title' }, o.title || 'Game over'),
      h('div', { class: 'gh-score' }, m.fmt ? m.fmt(o.score) : o.score),
      newBest ? h('div', { class: 'gh-newbest' }, icon('trophy', 24), 'New personal best!') : h('div', { class: 'gh-best' }, 'Best: ', h('b', null, m.fmt ? m.fmt(this.best()) : this.best())),
      o.detail ? h('div', { class: 'gh-sub' }, o.detail) : null,
      h('div', { class: 'gh-actions' }, button('Play again', { icon: 'refresh', onClick: () => this.restart() }), button('Share', { variant: 'tonal', icon: 'share', onClick: () => { OS.services.feed.publish({ type: 'text', text: `New ${m.name} score: ${m.fmt ? m.fmt(o.score) : o.score} 🎮 Played in the Game Center waiting room.` }); OS.ui.toast('Shared to Feed'); } }), button('Back', { variant: 'tonal', onClick: () => this.onExit?.() })));
  }
  destroy() { this.stop(); window.removeEventListener('keydown', this._kd, true); window.removeEventListener('keyup', this._ku, true); this._ro.disconnect(); this.el.remove(); }
}

export function glow(g, color, blur) { g.shadowColor = color; g.shadowBlur = blur; }
export function roundRect(g, x, y, w, h, r) { g.beginPath(); g.roundRect ? g.roundRect(x, y, w, h, r) : g.rect(x, y, w, h); }
