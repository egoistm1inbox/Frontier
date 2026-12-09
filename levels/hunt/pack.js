// Pack behaviour. Each hyena is a kinematic agent (heading + speed, turn-rate limited) driven by a pack-level state
// machine: ROAM (leader wanders, others hold formation slots, idle sniffs/laughs) → STALK (crouch, spread into an
// arc, bark the signal) → CHASE (roles: pursue / flank left / flank right / cut-off; bite when in reach) → KILL
// (giggle fit) → FEED (ring the carcass, tear parts off, squabble) → back to ROAM.
import { HyenaRig, ACTIONS } from './hyena.js';
import { V, wrapA } from './xf.js';
import { ARENA } from './world.js';

const EVT = { bite: 0.42, bark: 0.06, laugh: 0.04, eat: 0.5, snarl: 0.08 };
const SLOW = { laugh: 0.4, eat: 0, sniff: 0.25, snarl: 0.35 };
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const rnd = (a, b) => a + Math.random() * (b - a);

export class Hyena {
  constructor(i, x, z, h, scale) {
    this.i = i; this.scale = scale; this.rig = new HyenaRig(scale, i);
    this.p = [x, 0, z]; this.h = h; this.v = 0; this.turn = 0; this.push = [0, 0];
    this.dest = null; this.vWant = 0; this.hWant = h; this.face = null;
    this.act = null; this.cool = { bite: 0, bark: rnd(2, 5), idle: rnd(2, 6), eat: rnd(0, 1.5) };
    this.crouch = 0; this.hackles = 0; this.headLow = 0; this.look = null; this.tailMood = -0.4; this.t = Math.random() * 10;
    this.eye = 0.7; this.maw = 0; this.role = 'pack'; this.seed = i * 1.37 + 0.2;
    const g = 0.94 + Math.random() * 0.08; this.tint = [g * (1 + Math.random() * 0.04), g, g * (0.97 - Math.random() * 0.04)];
    this.queued = []; // [delay, action]
  }
  get vel() { return [Math.sin(this.h) * this.v, 0, Math.cos(this.h) * this.v]; }
  get fwd() { return [Math.sin(this.h), 0, Math.cos(this.h)]; }
  get right() { return [Math.cos(this.h), 0, -Math.sin(this.h)]; }
  busy() { return !!this.act && this.act.type !== 'sniff'; }
  doAct(type, force = false) { if (this.act && !force && this.act.type !== 'sniff') return false; this.act = { type, t: 0 }; return true; }
  later(delay, type) { this.queued.push([delay, type]); }
  goto(dest, speed) { this.dest = dest; this.vWant = speed; this.face = null; }
  hold(faceP) { this.dest = null; this.vWant = 0; this.face = faceP; }

  update(dt, ground, events) {
    this.t += dt;
    for (const q of this.queued) q[0] -= dt;
    const due = this.queued.findIndex((q) => q[0] <= 0);
    if (due >= 0 && this.doAct(this.queued[due][1])) this.queued.splice(due, 1);
    if (this.act) {
      const prev = this.act.t; this.act.t += dt;
      const te = EVT[this.act.type]; if (te !== undefined && prev < te && this.act.t >= te) events.push({ type: this.act.type, h: this });
      if (this.act.t >= ACTIONS[this.act.type]) this.act = null;
    }
    let vW = this.vWant;
    if (this.act && SLOW[this.act.type] !== undefined) vW *= SLOW[this.act.type];
    if (this.dest) { const dx = this.dest[0] - this.p[0], dz = this.dest[2] - this.p[2]; if (dx * dx + dz * dz > 0.25) this.hWant = Math.atan2(dx, dz); }
    else if (this.face) { const dx = this.face[0] - this.p[0], dz = this.face[2] - this.p[2]; if (dx * dx + dz * dz > 1) this.hWant = Math.atan2(dx, dz); }
    const dh = wrapA(this.hWant - this.h), maxT = 1.5 - 0.75 * clamp(this.v / 26, 0, 1);
    const tr = clamp(dh * 2.4, -maxT, maxT);
    this.turn += (tr - this.turn) * Math.min(1, dt * 6);
    this.h = wrapA(this.h + this.turn * dt);
    if (this.v > 6) vW *= 1 - 0.45 * Math.min(1, Math.abs(dh) / 1.5);
    this.v += clamp(vW - this.v, -15 * dt, 8.5 * dt);
    this.p[0] += (Math.sin(this.h) * this.v + this.push[0]) * dt; this.p[2] += (Math.cos(this.h) * this.v + this.push[1]) * dt;
    this.push = [0, 0];
    // glow: eyes flare in the hunt, maw glows when the jaw is open
    const hunting = this.hackles > 0.5;
    this.eye += ((hunting ? 1.5 : 0.75) - this.eye) * Math.min(1, dt * 2);
    this.rig.update({ p: this.p, h: this.h, v: Math.max(this.v, Math.abs(this.turn) * 2.2), turn: this.turn, crouch: this.crouch, hackles: this.hackles, headLow: this.headLow, look: this.look, act: this.act, t: this.t, tailMood: this.tailMood }, dt, ground);
    this.maw = this.act && /bite|bark|laugh|eat|snarl/.test(this.act.type) ? 1 : 0.25;
    for (const e of this.rig.events) events.push({ type: 'step', h: this, leg: e.leg, foot: this.rig.feet[e.leg].world });
  }
}

const SLOTS = [[0, 0], [-11, -13], [12, -15], [-5, -27], [15, -31], [-17, -30]];
const FEED_A = [0.55, -0.6, 1.55, -1.6, 2.55, -2.6];

export class Pack {
  constructor(n = 6, at = [0, 0], h = 0) {
    this.hyenas = [];
    for (let i = 0; i < n; i++) {
      const s = SLOTS[i % SLOTS.length], c = Math.cos(h), si = Math.sin(h);
      this.hyenas.push(new Hyena(i, at[0] + s[0] * c + s[1] * si, at[1] - s[0] * si + s[1] * c, h, i === 0 ? 1.08 : 0.9 + Math.random() * 0.08));
    }
    this.leader = this.hyenas[0]; this.leader.role = 'leader';
    this.state = 'roam'; this.t = 0; this.target = null; this.wp = null; this.pause = 2; this.log = 'Roaming';
    this.kills = 0; this.enabled = true;
  }
  centroid() { const c = [0, 0, 0]; for (const h of this.hyenas) { c[0] += h.p[0]; c[1] += h.p[1]; c[2] += h.p[2]; } return V.sc(c, 1 / this.hyenas.length); }
  set(state) { this.state = state; this.t = 0; }

  update(dt, cars, ground, events) {
    const H = this.hyenas, L = this.leader;
    this.t += dt;
    for (const h of H) for (const k in h.cool) h.cool[k] -= dt;
    if (this.enabled) this[this.state](dt, cars);
    // separation between giants + keep out of car bodies
    for (let i = 0; i < H.length; i++) for (let j = i + 1; j < H.length; j++) {
      const a = H[i], b = H[j], dx = b.p[0] - a.p[0], dz = b.p[2] - a.p[2], d = Math.hypot(dx, dz), R = 8.5 * (a.scale + b.scale) / 2;
      if (d < R && d > 1e-3) { const f = (R - d) / R * 9; a.push[0] -= dx / d * f; a.push[1] -= dz / d * f; b.push[0] += dx / d * f; b.push[1] += dz / d * f; }
    }
    for (const h of H) for (const c of cars) {
      if (c.state === 'gone') continue;
      const dx = h.p[0] - c.p[0], dz = h.p[2] - c.p[2], d = Math.hypot(dx, dz), R = 5.2;
      if (d < R && d > 1e-3) { h.p[0] = c.p[0] + dx / d * R; h.p[2] = c.p[2] + dz / d * R; }
    }
    for (const h of H) h.update(dt, ground, events);
  }

  // ---- states ----------------------------------------------------------------------------------------------
  roam(dt, cars) {
    const H = this.hyenas, L = this.leader;
    this.log = 'Roaming';
    for (const h of H) { h.crouch = 0; h.hackles = Math.max(0, h.hackles - dt * 0.5); h.headLow = 0.2; h.tailMood = -0.5; h.look = null; }
    // leader wanders between waypoints with pauses
    if (!this.wp) this.wp = this.pickWaypoint();
    const dw = Math.hypot(this.wp[0] - L.p[0], this.wp[2] - L.p[2]);
    if (this.pause > 0) { this.pause -= dt; L.hold(null); if (this.pause <= 0) this.wp = this.pickWaypoint(); }
    else if (dw < 14) { this.pause = rnd(3, 6); if (Math.random() < 0.6) L.doAct('sniff'); }
    else L.goto(this.wp, 3.6);
    // followers keep loose slots in the leader's frame
    const f = L.fwd, r = L.right;
    H.forEach((h, i) => {
      if (h === L) return;
      const s = SLOTS[i % SLOTS.length], wob = Math.sin(h.t * 0.3 + i) * 2.5;
      const slot = [L.p[0] + r[0] * (s[0] + wob) + f[0] * s[1], 0, L.p[2] + r[2] * (s[0] + wob) + f[2] * s[1]];
      const d = Math.hypot(slot[0] - h.p[0], slot[2] - h.p[2]);
      if (d < 3.5 && L.v < 0.5) h.hold([h.p[0] + f[0] * 20, 0, h.p[2] + f[2] * 20]);
      else h.goto(slot, clamp(L.v + (d - 3) * 0.55, 0, 12));
    });
    // idle chatter
    for (const h of H) if (h.cool.idle <= 0) {
      h.cool.idle = rnd(5, 11);
      const r = Math.random();
      if (r < 0.35) h.doAct('sniff'); else if (r < 0.55) { h.doAct('laugh'); this.echo(h, 'laugh', 0.5); }
      else if (r < 0.68) { h.doAct('snarl'); const n = this.nearest(h); if (n) n.later(0.4, 'snarl'); }
      else if (r < 0.78) h.doAct('bark');
    }
    // detect prey
    const prey = this.spot(cars, 190);
    if (prey) {
      this.target = prey; this.set('stalk'); this.stalkT = rnd(3.5, 5.5);
      L.doAct('bark', true); H.forEach((h, i) => { if (h !== L) h.later(0.45 + i * 0.3 + Math.random() * 0.3, 'bark'); });
    }
  }

  stalk(dt) {
    const H = this.hyenas, L = this.leader, car = this.target;
    if (!car || !car.alive) { this.set('roam'); return; }
    this.log = 'Stalking';
    const c = this.centroid(), away = V.nrm([c[0] - car.p[0], 0, c[2] - car.p[2]]);
    H.forEach((h, i) => {
      h.crouch = 0.75; h.hackles = 0.9; h.headLow = 1; h.tailMood = -0.1; h.look = [car.p[0], car.p[1] + 1, car.p[2]];
      const a = (i === 0 ? 0 : (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.32), ca = Math.cos(a), sa = Math.sin(a);
      const dir = [away[0] * ca + away[2] * sa, 0, -away[0] * sa + away[2] * ca];
      const dest = [car.p[0] + dir[0] * 60, 0, car.p[2] + dir[2] * 60];
      const d = Math.hypot(dest[0] - h.p[0], dest[2] - h.p[2]);
      h.goto(dest, clamp(d * 0.3, 0, 7));
    });
    const dl = Math.hypot(car.p[0] - L.p[0], car.p[2] - L.p[2]);
    if (this.t > this.stalkT || dl < 70 || (car.state === 'flee' && this.t > 1.5)) this.startChase();
  }

  startChase() {
    const H = this.hyenas, L = this.leader, car = this.target;
    this.set('chase'); L.doAct('bark', true);
    // roles by side relative to the prey's heading
    const others = H.filter((h) => h !== L).map((h) => [h, V.dot(V.sub(h.p, car.p), car.right)]).sort((a, b) => a[1] - b[1]);
    others.forEach(([h], k) => { h.role = k === 0 ? 'flankR' : k === others.length - 1 ? 'flankL' : k === 1 ? 'cutoff' : 'pursue'; });
    L.role = 'leader';
    this.chaseLog = [];
  }

  chase(dt) {
    const H = this.hyenas, L = this.leader, car = this.target;
    if (!car) { this.set('roam'); return; }
    if (car.state === 'dead') { this.set('kill'); this.kills++; H.forEach((h, i) => h.later(0.2 + i * 0.25 + Math.random() * 0.3, 'laugh')); return; }
    this.log = 'Chasing';
    const cf = car.fwd, cr = car.right, cv = car.vel;
    for (const h of H) {
      h.crouch = 0.05; h.hackles = 1; h.headLow = 0.55; h.tailMood = 0.35; h.look = [car.p[0], car.p[1] + 1.2, car.p[2]];
      const d = Math.hypot(car.p[0] - h.p[0], car.p[2] - h.p[2]);
      const side = V.dot(V.sub(h.p, car.p), cr) >= 0 ? 1 : -1;
      const top = 26.5 * Math.pow(h.scale, 0.3) + (h.role === 'cutoff' || h.role.startsWith('flank') ? 2.2 : 0);
      let dest;
      if (d < 24) dest = V.add(car.p, V.add(V.sc(cr, side * 3.8), V.sc(cv, 0.28)));                          // close in on the flank
      else if (h.role === 'flankL' || h.role === 'flankR') dest = V.add(car.p, V.add(V.sc(cr, (h.role === 'flankL' ? 1 : -1) * 16), V.sc(cf, 8 + Math.min(14, d * 0.15))));
      else if (h.role === 'cutoff') dest = V.add(car.p, V.add(V.sc(cf, 32), V.sc(cr, side * 6)));
      else dest = V.add(car.p, V.sc(cv, clamp(d / 28, 0, 1.6)));                                             // pursuit with lead
      h.goto(dest, d > 26 ? top : clamp(car.v + (d - 7) * 0.8, 6, top));
      if (h.cool.bite <= 0 && !h.busy() && car.distTo(h.rig.mouth) < 6.5) { h.doAct('bite'); h.cool.bite = rnd(1.2, 2.2); }
      if (h.cool.bark <= 0 && !h.busy() && d > 20) { h.doAct('bark'); h.cool.bark = rnd(3, 7); }
    }
    const dl = Math.hypot(car.p[0] - L.p[0], car.p[2] - L.p[2]);
    if (this.t > 60 || dl > 330) { this.giveUp(); }
  }

  kill(dt) {
    this.log = 'Kill';
    const car = this.target;
    for (const h of this.hyenas) { h.hold([car.p[0], 0, car.p[2]]); h.look = [car.p[0], 1, car.p[2]]; h.hackles = 0.6; h.tailMood = 0.5; }
    if (this.t > 2.2) { this.set('feed'); this.hyenas.forEach((h) => { h.cool.eat = rnd(0, 1.2); }); }
  }

  feed(dt) {
    const H = this.hyenas, car = this.target;
    this.log = 'Feeding';
    const cf = car.fwd, cr = car.right;
    H.forEach((h, i) => {
      const a = FEED_A[i % FEED_A.length], ca = Math.cos(a), sa = Math.sin(a);
      const dir = [cf[0] * ca + cr[0] * sa, 0, cf[2] * ca + cr[2] * sa];
      const rad = 7.6 + 1.2 * Math.abs(ca);
      const slot = [car.p[0] + dir[0] * rad, 0, car.p[2] + dir[2] * rad];
      const d = Math.hypot(slot[0] - h.p[0], slot[2] - h.p[2]);
      h.crouch = 0.25; h.hackles = 0.5; h.headLow = 0.6; h.tailMood = 0.1; h.look = [car.p[0], 0.8, car.p[2]];
      if (d > 2.2) h.goto(slot, clamp(d * 0.6, 2, 9));
      else {
        h.hold([car.p[0], 0, car.p[2]]);
        if (h.cool.eat <= 0 && !h.busy()) {
          const r = Math.random();
          if (r < 0.68) h.doAct('eat');
          else if (r < 0.86) { h.doAct('laugh'); this.echo(h, 'laugh', 0.4); }
          else { h.doAct('snarl'); const n = this.nearest(h); if (n) n.later(0.35, 'snarl'); }
          h.cool.eat = rnd(2.2, 4.2);
        }
      }
    });
    const left = car.attachedParts().length;
    if (this.t > 30 || (left === 0 && this.t > 10)) {
      car.state = 'wreck'; this.target = null; this.set('roam'); this.wp = this.pickWaypoint(true); this.pause = 0;
      H.forEach((h, i) => h.later(0.3 + i * 0.3, i % 2 ? 'laugh' : 'bark'));
    }
  }

  giveUp() {
    this.target = null; this.set('roam'); this.wp = null; this.pause = 2;
    this.hyenas.forEach((h, i) => h.later(0.2 + i * 0.3, i % 3 ? 'laugh' : 'bark'));
  }

  // ---- helpers ---------------------------------------------------------------------------------------------
  spot(cars, R) {
    const L = this.leader; let best = null, bd = R;
    for (const c of cars) { if (!c.alive) continue; const d = Math.hypot(c.p[0] - L.p[0], c.p[2] - L.p[2]); if (d < bd) { bd = d; best = c; } }
    return best;
  }
  nearest(h) { let b = null, bd = 40; for (const o of this.hyenas) { if (o === h) continue; const d = Math.hypot(o.p[0] - h.p[0], o.p[2] - h.p[2]); if (d < bd) { bd = d; b = o; } } return b; }
  echo(h, type, p) { for (const o of this.hyenas) if (o !== h && Math.random() < p) o.later(rnd(0.2, 0.9), type); }
  pickWaypoint(far = false) {
    const L = this.leader;
    for (let k = 0; k < 30; k++) {
      const a = Math.random() * Math.PI * 2, d = far ? rnd(140, 220) : rnd(70, 150);
      const x = L.p[0] + Math.cos(a) * d, z = L.p[2] + Math.sin(a) * d;
      if (Math.hypot(x, z) < ARENA * 0.82) return [x, 0, z];
    }
    return [0, 0, 0];
  }
  /** pack-level event handling that changes the world (bites land, parts tear) — returns fx hints */
  resolve(e) {
    const car = this.target;
    if (e.type === 'bite' && car && car.alive) {
      if (car.distTo(e.h.rig.mouth) < 4.2) {
        car.hit(rnd(0.16, 0.24), e.h.p);
        if (Math.random() < 0.3) car.tear(e.h);
        if (Math.random() < 0.5) this.echo(e.h, 'laugh', 0.35);
        return { hit: true, car, at: e.h.rig.mouth };
      }
    }
    if (e.type === 'eat' && car && this.state === 'feed') {
      const b = car.tear(e.h);
      if (b < 0) { car.crush = Math.min(1, car.crush + 0.04); car.damage = Math.min(1, car.damage + 0.05); }
      return { hit: true, car, at: e.h.rig.mouth, tore: b };
    }
    return null;
  }
}
