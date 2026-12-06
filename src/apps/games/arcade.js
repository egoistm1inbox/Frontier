// Arcade games for the Game Center waiting room: Lane Rush, Brick Breaker and 2048.
import { OS } from '../../os/system.js';
import { glow, roundRect } from './host.js';

// ---------------------------------------------------------------- Lane Rush
export class LaneRush {
  static meta = { id: 'lanerush', name: 'Lane Rush', howto: 'Endless highway at rush hour. Switch lanes to dodge traffic, grab the boost cells and survive as long as you can — it gets faster.', keys: [['← →', 'Change lane'], ['Tap sides / swipe', 'Change lane'], ['P', 'Pause']], fmt: (v) => `${v} m` };
  constructor(host) { this.host = host; this.controls = [{ id: 'left', icon: 'back', cls: 'l1' }, { id: 'right', icon: 'forward', cls: 'r1' }]; }
  reset() { this.lane = 1; this.x = 1; this.speed = 520; this.dist = 0; this.cells = 0; this.cars = []; this.items = []; this.spawn = 0; this.off = 0; this.shake = 0; this.prevHeld = new Set(); this.boost = 0; }
  update(dt, inp) {
    const go = (d) => { const n = Math.max(0, Math.min(2, this.lane + d)); if (n !== this.lane) { this.lane = n; OS.audio.uiSound('tap'); } };
    for (const t of inp.taps) { if (t.key === 'arrowleft' || t.key === 'a') go(-1); else if (t.key === 'arrowright' || t.key === 'd') go(1); else if (t.x != null) go(t.x < this.host.W / 2 ? -1 : 1); }
    for (const s of inp.swipes) { if (s === 'left') go(-1); if (s === 'right') go(1); }
    for (const id of ['left', 'right']) { if (inp.held.has(id) && !this.prevHeld.has(id)) go(id === 'left' ? -1 : 1); }
    this.prevHeld = new Set(inp.held);
    this.x += (this.lane - this.x) * Math.min(1, dt * 14);
    this.speed = Math.min(1500, this.speed + dt * 9) ;
    const v = this.speed * (this.boost > 0 ? 1.5 : 1);
    if (this.boost > 0) this.boost -= dt;
    this.dist += v * dt / 10; this.off = (this.off + v * dt) % 120;
    this.spawn -= dt * v;
    if (this.spawn <= 0) {
      this.spawn = 380 + Math.random() * 300 - Math.min(150, this.speed / 12);
      const lanes = [0, 1, 2].sort(() => Math.random() - 0.5), n = Math.random() < 0.35 ? 2 : 1;
      for (let i = 0; i < n; i++) this.cars.push({ lane: lanes[i], y: -200, v: 120 + Math.random() * 160, col: ['#3fa9ff', '#a46bff', '#e8e8e8', '#ffb020', '#3cf5a6'][Math.floor(Math.random() * 5)], len: Math.random() < 0.2 ? 200 : 120 });
      if (Math.random() < 0.4) this.items.push({ lane: lanes[2] ?? lanes[n], y: -120 });
    }
    const H = this.host.H, py = H - 170;
    for (const c of this.cars) { c.y += (v - c.v) * dt; }
    for (const it of this.items) it.y += v * dt;
    this.cars = this.cars.filter((c) => c.y < H + 300); this.items = this.items.filter((i) => i.y < H + 100 && !i.got);
    for (const c of this.cars) if (Math.abs(c.lane - this.x) < 0.55 && c.y + c.len / 2 > py - 60 && c.y - c.len / 2 < py + 60) {
      if (this.boost > 0) { c.y = H + 400; this.shake = 0.3; OS.audio.uiSound('toggle'); continue; }
      this.over = { title: 'Crashed!', score: Math.round(this.dist), detail: `${this.cells} boost cells · top speed ${Math.round(v * 0.25)} km/h` }; OS.audio.uiSound('error'); this.shake = 0.5;
    }
    for (const it of this.items) if (Math.abs(it.lane - this.x) < 0.6 && Math.abs(it.y - py) < 70) { it.got = true; this.cells++; this.dist += 50; if (this.cells % 5 === 0) this.boost = 3; OS.audio.uiSound('notify'); }
    if (this.shake > 0) this.shake -= dt;
  }
  draw(g, W, H) {
    g.fillStyle = '#07080c'; g.fillRect(0, 0, W, H);
    const rw = Math.min(W * 0.62, 760), rx = (W - rw) / 2, lw = rw / 3;
    if (this.shake > 0) g.translate((Math.random() - 0.5) * 16, (Math.random() - 0.5) * 16);
    // city silhouettes
    for (let side = 0; side < 2; side++) for (let i = -1; i < H / 120 + 1; i++) {
      const y = i * 120 + (this.off % 120), hgt = 40 + ((i * 7919 + side * 31) % 5) * 26 + 20;
      g.fillStyle = `rgba(${side ? '164,107,255' : '63,169,255'},0.08)`;
      const x = side ? rx + rw + 30 : rx - 30 - hgt; g.fillRect(x, y, hgt, 100);
    }
    g.fillStyle = '#101219'; g.fillRect(rx, 0, rw, H);
    glow(g, '#ff2d6f', 18); g.fillStyle = '#ff2d6f'; g.fillRect(rx - 6, 0, 6, H); g.fillStyle = '#3fc8ff'; glow(g, '#3fc8ff', 18); g.fillRect(rx + rw, 0, 6, H); glow(g, 'transparent', 0);
    g.fillStyle = 'rgba(255,255,255,0.35)';
    for (let l = 1; l < 3; l++) for (let y = -120 + this.off; y < H; y += 120) g.fillRect(rx + l * lw - 3, y, 6, 60);
    const cx = (lane) => rx + lw * lane + lw / 2;
    for (const it of this.items) { g.save(); g.translate(cx(it.lane), it.y); g.rotate(performance.now() / 300); glow(g, '#3cf5a6', 20); g.fillStyle = '#3cf5a6'; g.fillRect(-16, -16, 32, 32); g.restore(); glow(g, 'transparent', 0); }
    for (const c of this.cars) this._car(g, cx(c.lane), c.y, lw * 0.56, c.len, c.col, false);
    const py = H - 170;
    if (this.boost > 0) { g.fillStyle = 'rgba(60,245,166,0.15)'; g.beginPath(); g.arc(cx(0) + (cx(1) - cx(0)) * this.x, py, 110, 0, 7); g.fill(); }
    this._car(g, cx(0) + (cx(1) - cx(0)) * this.x, py, lw * 0.58, 130, '#ff7a1a', true);
    g.setTransform(this.host.dpr, 0, 0, this.host.dpr, 0, 0);
    g.fillStyle = '#fff'; g.font = '800 46px system-ui'; g.textAlign = 'left'; g.textBaseline = 'top'; g.fillText(`${Math.round(this.dist)} m`, 30, 24);
    g.font = '600 18px system-ui'; g.fillStyle = 'rgba(255,255,255,0.6)'; g.fillText(`${Math.round(this.speed * (this.boost > 0 ? 1.5 : 1) * 0.25)} km/h  ·  ⚡ ${this.cells}`, 32, 80);
    if (this.boost > 0) { g.fillStyle = '#3cf5a6'; g.font = '900 30px system-ui'; g.textAlign = 'center'; g.fillText('BOOST — SMASH THROUGH', W / 2, 30); }
    g.textBaseline = 'alphabetic';
  }
  _car(g, x, y, w, len, col, me) {
    g.save(); g.translate(x, y);
    glow(g, col, me ? 30 : 12); g.fillStyle = col; roundRect(g, -w / 2, -len / 2, w, len, 14); g.fill(); glow(g, 'transparent', 0);
    g.fillStyle = 'rgba(0,0,0,0.5)'; roundRect(g, -w / 2 + 8, -len / 2 + len * 0.22, w - 16, len * 0.22, 6); g.fill(); roundRect(g, -w / 2 + 8, len * 0.12, w - 16, len * 0.16, 6); g.fill();
    g.fillStyle = me ? '#fff' : '#ff2d46'; if (me) { g.fillRect(-w / 2 + 6, -len / 2, 14, 6); g.fillRect(w / 2 - 20, -len / 2, 14, 6); } else { g.fillRect(-w / 2 + 6, len / 2 - 6, 14, 6); g.fillRect(w / 2 - 20, len / 2 - 6, 14, 6); }
    g.restore();
  }
}

// ---------------------------------------------------------------- Brick Breaker
const LEVELS = [
  ['RRRRRRRRRR', 'OOOOOOOOOO', 'YYYYYYYYYY', 'GGGGGGGGGG', 'BBBBBBBBBB'],
  ['..SSSSSS..', '.RRRRRRRR.', 'OO.OOOO.OO', 'YYYYYYYYYY', '.GG.GG.GG.', 'BBBBBBBBBB'],
  ['S.S.S.S.S.', '.R.R.R.R.R', 'OOOOOOOOOO', 'Y.YYYYYY.Y', 'GGGSSSSGGG', 'BBBBBBBBBB', 'PPPPPPPPPP'],
];
const BCOL = { R: '#ff2d46', O: '#ff7a1a', Y: '#ffd84a', G: '#3cf5a6', B: '#3fa9ff', P: '#a46bff', S: '#c9ced8' };
export class BrickBreaker {
  static meta = { id: 'breaker', name: 'Brick Breaker', howto: 'Clear every brick. Silver bricks take two hits. Catch falling power-ups: W = wide paddle, M = multiball, S = slow ball.', keys: [['← → / drag', 'Move paddle'], ['Space / tap', 'Launch'], ['P', 'Pause']] };
  constructor(host) { this.host = host; }
  reset() { this.level = 0; this.score = 0; this.lives = 3; this._load(); }
  _load() {
    const L = LEVELS[this.level % LEVELS.length]; this.bricks = [];
    L.forEach((row, r) => [...row].forEach((ch, c) => { if (ch !== '.') this.bricks.push({ r, c, col: BCOL[ch], hp: ch === 'S' ? 2 : 1, ch }); }));
    this.pw = 150; this.px = null; this.balls = [{ x: 0, y: 0, vx: 0, vy: 0, stuck: true }]; this.drops = []; this.wide = 0; this.slow = 0; this.parts = [];
  }
  _layout(W, H) { const bw = Math.min(W - 80, 1100), cols = 10; return { bx: (W - bw) / 2, by: 90, cw: bw / cols, ch: 34, bw, py: H - 60 }; }
  update(dt, inp) {
    const W = this.host.W, H = this.host.H, Lo = this._layout(W, H);
    if (this.px == null) this.px = W / 2;
    const pw = this.pw * (this.wide > 0 ? 1.6 : 1);
    if (inp.keys.has('arrowleft') || inp.keys.has('a')) this.px -= 900 * dt;
    if (inp.keys.has('arrowright') || inp.keys.has('d')) this.px += 900 * dt;
    if (inp.ptr.down) this.px += (inp.ptr.x - this.px) * Math.min(1, dt * 20);
    this.px = Math.max(Lo.bx + pw / 2, Math.min(Lo.bx + Lo.bw - pw / 2, this.px));
    const launch = inp.taps.length || inp.keys.has(' ');
    this.wide -= dt; this.slow -= dt;
    const spd = (560 + this.level * 60) * (this.slow > 0 ? 0.65 : 1);
    for (const b of this.balls) {
      if (b.stuck) { b.x = this.px; b.y = Lo.py - 16; if (launch) { b.stuck = false; const a = -Math.PI / 2 + (Math.random() - 0.5) * 0.6; b.vx = Math.cos(a); b.vy = Math.sin(a); } continue; }
      const n = Math.hypot(b.vx, b.vy); b.vx /= n; b.vy /= n;
      b.x += b.vx * spd * dt; b.y += b.vy * spd * dt;
      if (b.x < Lo.bx + 10) { b.x = Lo.bx + 10; b.vx = Math.abs(b.vx); } if (b.x > Lo.bx + Lo.bw - 10) { b.x = Lo.bx + Lo.bw - 10; b.vx = -Math.abs(b.vx); } if (b.y < 60) { b.y = 60; b.vy = Math.abs(b.vy); }
      if (b.vy > 0 && b.y > Lo.py - 12 && b.y < Lo.py + 10 && Math.abs(b.x - this.px) < pw / 2 + 10) { const t = (b.x - this.px) / (pw / 2); b.vx = t * 0.9; b.vy = -1; OS.audio.uiSound('tap'); }
      for (const br of this.bricks) {
        const x = Lo.bx + br.c * Lo.cw, y = Lo.by + br.r * Lo.ch;
        if (b.x > x - 9 && b.x < x + Lo.cw + 9 && b.y > y - 9 && b.y < y + Lo.ch + 9) {
          const ox = Math.min(b.x - (x - 9), x + Lo.cw + 9 - b.x), oy = Math.min(b.y - (y - 9), y + Lo.ch + 9 - b.y);
          if (ox < oy) b.vx = -b.vx; else b.vy = -b.vy;
          br.hp--; this.score += 10;
          if (br.hp <= 0) { br.dead = true; this.score += 40; for (let i = 0; i < 8; i++) this.parts.push({ x: x + Lo.cw / 2, y: y + Lo.ch / 2, vx: (Math.random() - 0.5) * 400, vy: (Math.random() - 0.5) * 400, t: 0.6, col: br.col }); if (Math.random() < 0.14) this.drops.push({ x: x + Lo.cw / 2, y, k: ['W', 'M', 'S'][Math.floor(Math.random() * 3)] }); }
          OS.audio.uiSound('toggle');
          break;
        }
      }
    }
    this.bricks = this.bricks.filter((b) => !b.dead);
    this.balls = this.balls.filter((b) => b.y < H + 20);
    if (!this.balls.length) {
      this.lives--; OS.audio.uiSound('error');
      if (this.lives <= 0) { this.over = { title: 'Game over', score: this.score, detail: `Reached level ${this.level + 1}` }; return; }
      this.balls = [{ x: 0, y: 0, vx: 0, vy: 0, stuck: true }];
    }
    for (const d of this.drops) { d.y += 220 * dt; if (d.y > Lo.py - 14 && d.y < Lo.py + 14 && Math.abs(d.x - this.px) < pw / 2) { d.got = true; OS.audio.uiSound('notify'); if (d.k === 'W') this.wide = 12; else if (d.k === 'S') this.slow = 10; else { const b0 = this.balls.find((b) => !b.stuck) || this.balls[0]; for (const a of [-0.5, 0.5]) this.balls.push({ x: b0.x, y: b0.y, vx: Math.sin(a), vy: -Math.cos(a), stuck: false }); } } }
    this.drops = this.drops.filter((d) => !d.got && d.y < H);
    for (const p of this.parts) { p.x += p.vx * dt; p.y += p.vy * dt; p.t -= dt; }
    this.parts = this.parts.filter((p) => p.t > 0);
    if (!this.bricks.length) { this.level++; this.score += 500; OS.audio.uiSound('unlock'); this._load(); }
  }
  draw(g, W, H) {
    const Lo = this._layout(W, H);
    g.fillStyle = '#06070b'; g.fillRect(0, 0, W, H);
    g.strokeStyle = 'rgba(63,169,255,0.25)'; g.lineWidth = 2; g.strokeRect(Lo.bx, 56, Lo.bw, H);
    for (const br of this.bricks) {
      const x = Lo.bx + br.c * Lo.cw, y = Lo.by + br.r * Lo.ch;
      glow(g, br.col, 12); g.fillStyle = br.col; g.globalAlpha = br.ch === 'S' && br.hp === 1 ? 0.5 : 1; roundRect(g, x + 3, y + 3, Lo.cw - 6, Lo.ch - 6, 6); g.fill(); g.globalAlpha = 1;
    }
    glow(g, 'transparent', 0);
    for (const p of this.parts) { g.globalAlpha = p.t / 0.6; g.fillStyle = p.col; g.fillRect(p.x - 3, p.y - 3, 6, 6); } g.globalAlpha = 1;
    for (const d of this.drops) { g.fillStyle = { W: '#3fa9ff', M: '#ff7a1a', S: '#3cf5a6' }[d.k]; roundRect(g, d.x - 20, d.y - 12, 40, 24, 12); g.fill(); g.fillStyle = '#000'; g.font = '800 16px system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(d.k, d.x, d.y + 1); }
    const pw = this.pw * (this.wide > 0 ? 1.6 : 1), px = this.px ?? W / 2;
    glow(g, '#ff7a1a', 24); g.fillStyle = '#ff7a1a'; roundRect(g, px - pw / 2, Lo.py, pw, 16, 8); g.fill();
    glow(g, '#fff', 18); g.fillStyle = '#fff'; for (const b of this.balls) { g.beginPath(); g.arc(b.x, b.y, 9, 0, 7); g.fill(); }
    glow(g, 'transparent', 0);
    g.textBaseline = 'top'; g.textAlign = 'left'; g.fillStyle = '#fff'; g.font = '800 30px system-ui'; g.fillText(this.score, Lo.bx, 14);
    g.textAlign = 'right'; g.font = '600 20px system-ui'; g.fillStyle = 'rgba(255,255,255,0.7)'; g.fillText(`Level ${this.level + 1}   ${'♥'.repeat(Math.max(0, this.lives))}`, Lo.bx + Lo.bw, 20);
    if (this.balls.some((b) => b.stuck)) { g.textAlign = 'center'; g.fillStyle = 'rgba(255,255,255,0.6)'; g.font = '600 22px system-ui'; g.fillText('Tap or press Space to launch', W / 2, H * 0.62); }
    g.textBaseline = 'alphabetic';
  }
}

// ---------------------------------------------------------------- 2048
const TCOL = { 2: ['#eee4da', '#776e65'], 4: ['#ede0c8', '#776e65'], 8: ['#f2b179', '#fff'], 16: ['#f59563', '#fff'], 32: ['#f67c5f', '#fff'], 64: ['#f65e3b', '#fff'], 128: ['#edcf72', '#fff'], 256: ['#edcc61', '#fff'], 512: ['#edc850', '#fff'], 1024: ['#edc53f', '#fff'], 2048: ['#edc22e', '#fff'] };
export class Tiles2048 {
  static meta = { id: 'tiles2048', name: '2048 Tiles', howto: 'Slide the tiles. Equal numbers merge. Reach the 2048 tile — then keep going for a high score.', keys: [['Arrows / WASD', 'Slide'], ['Swipe', 'Slide'], ['U', 'Undo (once)']] };
  constructor(host) { this.host = host; }
  reset() {
    this.tiles = []; this.score = 0; this.idc = 1; this.won = false; this.undo = null;
    this._add(); this._add();
  }
  _grid() { const g = Array.from({ length: 4 }, () => Array(4).fill(null)); for (const t of this.tiles) if (!t.dead) g[t.r][t.c] = t; return g; }
  _add() { const g = this._grid(), free = []; for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) if (!g[r][c]) free.push([r, c]); if (!free.length) return; const [r, c] = free[Math.floor(Math.random() * free.length)]; this.tiles.push({ id: this.idc++, r, c, v: Math.random() < 0.9 ? 2 : 4, x: c, y: r, born: 0 }); }
  move(dir) {
    const snap = { tiles: this.tiles.filter((t) => !t.dead).map((t) => ({ ...t })), score: this.score };
    this.tiles = this.tiles.filter((t) => !t.dead);
    const g = this._grid(); let moved = false, gained = 0;
    const vec = { left: [0, -1], right: [0, 1], up: [-1, 0], down: [1, 0] }[dir];
    const order = [0, 1, 2, 3]; const rows = vec[0] === 1 ? [...order].reverse() : order, cols = vec[1] === 1 ? [...order].reverse() : order;
    const merged = new Set();
    for (const r of rows) for (const c of cols) {
      const t = g[r][c]; if (!t) continue;
      let nr = r, nc = c;
      while (true) {
        const rr = nr + vec[0], cc = nc + vec[1];
        if (rr < 0 || rr > 3 || cc < 0 || cc > 3) break;
        const o = g[rr][cc];
        if (!o) { nr = rr; nc = cc; continue; }
        if (o.v === t.v && !merged.has(o.id)) { g[r][c] = null; t.r = rr; t.c = cc; t.dead = true; o.v *= 2; o.pop = 0; merged.add(o.id); gained += o.v; moved = true; if (o.v === 2048 && !this.won) { this.won = true; this.msg = { t: 2.5, text: 'You made 2048!' }; } nr = null; }
        break;
      }
      if (nr !== null && (nr !== r || nc !== c)) { g[r][c] = null; g[nr][nc] = t; t.r = nr; t.c = nc; moved = true; }
    }
    if (moved) { this.undo = snap; this.score += gained; this._add(); OS.audio.uiSound(gained ? 'toggle' : 'tap'); if (!this._canMove()) setTimeout(() => { this.over = { title: 'No moves left', score: this.score, detail: `Biggest tile: ${Math.max(...this.tiles.filter((t) => !t.dead).map((t) => t.v))}` }; }, 350); }
    return moved;
  }
  _canMove() { const g = this._grid(); for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) { const t = g[r][c]; if (!t) return true; if (c < 3 && g[r][c + 1]?.v === t.v) return true; if (r < 3 && g[r + 1][c]?.v === t.v) return true; } return false; }
  doUndo() { if (!this.undo) return; this.tiles = this.undo.tiles.map((t) => ({ ...t, x: t.c, y: t.r })); this.score = this.undo.score; this.undo = null; }
  update(dt, inp) {
    const map = { arrowleft: 'left', a: 'left', arrowright: 'right', d: 'right', arrowup: 'up', w: 'up', arrowdown: 'down', s: 'down' };
    for (const t of inp.taps) { if (map[t.key]) this.move(map[t.key]); if (t.key === 'u') this.doUndo(); if (t.x != null && this.undoRect && t.x > this.undoRect[0] && t.x < this.undoRect[0] + this.undoRect[2] && t.y > this.undoRect[1] && t.y < this.undoRect[1] + this.undoRect[3]) this.doUndo(); }
    for (const s of inp.swipes) this.move(s);
    for (const t of this.tiles) { t.x += (t.c - t.x) * Math.min(1, dt * 18); t.y += (t.r - t.y) * Math.min(1, dt * 18); t.born = Math.min(1, t.born + dt * 6); if (t.pop != null) { t.pop += dt * 6; if (t.pop >= 1) t.pop = null; } }
    this.tiles = this.tiles.filter((t) => !t.dead || Math.abs(t.x - t.c) + Math.abs(t.y - t.r) > 0.05);
    if (this.msg) { this.msg.t -= dt; if (this.msg.t <= 0) this.msg = null; }
  }
  draw(g, W, H) {
    g.fillStyle = '#0d0f13'; g.fillRect(0, 0, W, H);
    const S = Math.min(W - 80, H - 170, 640), x0 = (W - S) / 2, y0 = (H - S) / 2 + 50, gap = S * 0.025, cs = (S - gap * 5) / 4;
    g.fillStyle = '#bbada0'; roundRect(g, x0, y0, S, S, 16); g.fill();
    for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) { g.fillStyle = 'rgba(238,228,218,0.35)'; roundRect(g, x0 + gap + c * (cs + gap), y0 + gap + r * (cs + gap), cs, cs, 10); g.fill(); }
    for (const t of [...this.tiles].sort((a, b) => (a.dead ? 0 : 1) - (b.dead ? 0 : 1))) {
      const [bg, fg] = TCOL[t.v] || ['#3c3a32', '#fff'];
      const sc = t.born < 1 ? t.born : t.pop != null ? 1 + Math.sin(t.pop * Math.PI) * 0.12 : 1;
      const cx = x0 + gap + t.x * (cs + gap) + cs / 2, cy = y0 + gap + t.y * (cs + gap) + cs / 2, s = cs * sc;
      g.fillStyle = bg; roundRect(g, cx - s / 2, cy - s / 2, s, s, 10); g.fill();
      g.fillStyle = fg; g.font = `800 ${cs * (t.v < 100 ? 0.45 : t.v < 1000 ? 0.36 : 0.28)}px system-ui`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t.v, cx, cy + 2);
    }
    g.textBaseline = 'middle';
    const box = (x, label, val) => { g.fillStyle = '#bbada0'; roundRect(g, x, y0 - 90, 150, 70, 10); g.fill(); g.fillStyle = '#eee4da'; g.font = '700 14px system-ui'; g.textAlign = 'center'; g.fillText(label, x + 75, y0 - 70); g.fillStyle = '#fff'; g.font = '800 26px system-ui'; g.fillText(val, x + 75, y0 - 42); };
    g.textAlign = 'left'; g.fillStyle = '#edc22e'; g.font = '900 56px system-ui'; g.fillText('2048', x0, y0 - 55);
    box(x0 + S - 310, 'SCORE', this.score); box(x0 + S - 150, 'BEST', Math.max(this.score, this.host.best() || 0));
    this.undoRect = [x0 + S - 470, y0 - 90, 140, 70];
    g.fillStyle = this.undo ? '#8f7a66' : 'rgba(143,122,102,0.35)'; roundRect(g, ...this.undoRect, 10); g.fill(); g.fillStyle = '#fff'; g.font = '700 20px system-ui'; g.textAlign = 'center'; g.fillText('↶ Undo', this.undoRect[0] + 70, y0 - 55);
    if (this.msg) { g.fillStyle = 'rgba(237,194,46,0.9)'; roundRect(g, W / 2 - 220, y0 + S / 2 - 50, 440, 100, 20); g.fill(); g.fillStyle = '#fff'; g.font = '900 38px system-ui'; g.fillText(this.msg.text, W / 2, y0 + S / 2); }
    g.textBaseline = 'alphabetic';
  }
}
