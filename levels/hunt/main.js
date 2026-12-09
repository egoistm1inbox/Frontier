// Iron Pack — Level 02. Giant mechanical hyenas hunt cars across a canyon basin at dusk.
// Pipeline: sun shadow map → HDR scene (sky, terrain, props, cars, pack, particles) → bloom → ACES grade.
// Raw WebGL2 + plain ES modules; geometry, animation, AI and sound are all procedural.
import { program, mesh, target } from '../undersea/gl.js';
import { m4, v3, clamp } from '../undersea/math.js';
import { heightAt, buildTerrain, buildProps, roadPt, roadDist, ARENA } from './world.js';
import { buildHyena, NB, K } from './hyena.js';
import { buildCar, Car, NCB } from './cars.js';
import { Pack, Hyena } from './pack.js';
import { Particles } from './fx.js';
import { Sound } from './audio.js';
import { I4, pos } from './xf.js';
import * as S from './shaders.js';

const Q = new URLSearchParams(location.search);
const QUALITY = { low: { scale: 0.6, dpr: 1, shadow: 1024, grid: 200 }, med: { scale: 0.85, dpr: 1.25, shadow: 2048, grid: 260 }, high: { scale: 1, dpr: 1.5, shadow: 2048, grid: 300 } }[Q.get('q') || 'high'] || { scale: 1, dpr: 1.5, shadow: 2048, grid: 300 };
const $ = (id) => document.getElementById(id);
const canvas = $('view');
const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
const ui = { load: $('loading') };
if (!gl) { ui.load.querySelector('span').textContent = 'This level needs WebGL2.'; throw new Error('no webgl2'); }
const hdr = !!gl.getExtension('EXT_color_buffer_float');
gl.getExtension('OES_texture_float_linear');
const step = (msg) => new Promise((r) => { ui.load.querySelector('span').textContent = msg; setTimeout(r, 30); });
const ortho = (l, r, b, t, n, f) => { const m = new Float32Array(16); m[0] = 2 / (r - l); m[5] = 2 / (t - b); m[10] = -2 / (f - n); m[12] = -(r + l) / (r - l); m[13] = -(t + b) / (t - b); m[14] = -(f + n) / (f - n); m[15] = 1; return m; };
const rnd = (a, b) => a + Math.random() * (b - a);

async function init() {
  await step('Carving the basin…');
  const terrain = buildTerrain(gl, QUALITY.grid), props = buildProps(gl);
  await step('Forging the pack…');
  const hyenaMesh = buildHyena(gl), carMesh = buildCar(gl);
  await step('Compiling shaders…');
  const P = {
    skin: program(gl, S.SKIN_VS, S.SKIN_FS, 'skin'), depth: program(gl, S.SKIN_VS, S.DEPTH_FS, 'depth'),
    terrain: program(gl, S.TERRAIN_VS, S.TERRAIN_FS, 'terrain'), sky: program(gl, S.FS_TRI, S.SKY_FS, 'sky'),
    part: program(gl, S.PART_VS, S.PART_FS, 'particles'),
    bright: program(gl, S.FS_TRI, S.BRIGHT_FS, 'bright'), blur: program(gl, S.FS_TRI, S.BLUR_FS, 'blur'), comp: program(gl, S.FS_TRI, S.COMPOSITE_FS, 'composite'),
  };
  const tri = mesh(gl, new Float32Array([-1, -1, 0, 0, 0, 0, 0, 0, 0, 3, -1, 0, 0, 0, 0, 0, 0, 0, -1, 3, 0, 0, 0, 0, 0, 0, 0]));
  const fx = new Particles(gl), snd = new Sound();
  const ID16 = I4();

  // ---- shadow map ----
  const SM = QUALITY.shadow, smTex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, smTex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SM, SM);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
  const smFb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, smFb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, smTex, 0);
  gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  const bindShadow = (prog) => { if (!prog.uni.uShadow) return; gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, smTex); gl.uniform1i(prog.uni.uShadow.loc, 7); };

  const sun = v3.norm([-0.62, 0.36, -0.5]);

  // ---- world state ----
  const ground = heightAt;
  const pack = new Pack(6, [-40, 30], 0.6);
  let cars = [], carSeed = 1, spawnT = 0;
  const spawnCar = (th = null) => {
    const c = pack.centroid(), pa = Math.atan2(c[2], c[0]);
    const a = th ?? pa + Math.PI + rnd(-0.9, 0.9);
    const car = new Car(carSeed++, a, Math.random() < 0.5 ? 1 : -1);
    car.update(0.001, [], ground); cars.push(car); return car;
  };
  spawnCar(); spawnCar();
  // showcase: one hyena on its own
  const show = { h: new Hyena(9, 0, 0, 0, 1), gait: 'walk', ang: 0, R: 45 };
  let mode = Q.get('mode') === 'show' ? 'show' : 'hunt';
  let timeScale = 1;

  // ---- camera ----
  const cam = { mode: 'director', p: [60, 20, 60], look: [0, 5, 0], yaw: 0.6, pitch: 0.25, dist: 45, vel: [0, 0, 0], focus: 'leader', shot: null, shotT: 0, shotI: 0, cut: true, shake: 0 };
  const SHOTS = { roam: ['side', 'low', 'front', 'high'], stalk: ['over', 'low', 'side'], chase: ['chase', 'carRear', 'side', 'heli', 'low'], kill: ['orbit'], feed: ['orbit', 'low', 'high'] };
  const up = (p, y) => [p[0], p[1] + y, p[2]];
  const gclamp = (p, m = 1.6) => { const g = ground(p[0], p[2]) + m; if (p[1] < g) p[1] = g; return p; };
  const shotFn = (name, time) => {
    const L = pack.leader, car = pack.target, c0 = pack.centroid(), c = up(c0, ground(c0[0], c0[2])), f = L.fwd, r = L.right, Lp = up(L.p, ground(L.p[0], L.p[2]));
    const mid = car ? v3.lerp(c, car.p, 0.4) : c;
    switch (name) {
      case 'side': return { p: v3.add(mid, [r[0] * 46 - f[0] * 10, 9, r[2] * 46 - f[2] * 10]), t: v3.add(mid, [f[0] * 8, 5, f[2] * 8]) };
      case 'front': return { p: v3.add(Lp, [f[0] * 48 + r[0] * 10, 5, f[2] * 48 + r[2] * 10]), t: up(Lp, 5) };
      case 'high': return { p: v3.add(mid, [-f[0] * 50 + r[0] * 40, 48, -f[2] * 50 + r[2] * 40]), t: up(mid, 2) };
      case 'over': return { p: v3.add(Lp, [-f[0] * 20 + r[0] * 8, 10, -f[2] * 20 + r[2] * 8]), t: car ? up(car.p, 1) : v3.add(Lp, [f[0] * 40, 2, f[2] * 40]) };
      case 'low': { const p = v3.add(Lp, [f[0] * 26 + r[0] * 16, 0, f[2] * 26 + r[2] * 16]); p[1] = ground(p[0], p[2]) + 1.4; return { p, t: L.rig.headP || up(Lp, 6) }; }
      case 'chase': { const v = L.v > 2 ? L.fwd : f; return { p: v3.add(Lp, [-v[0] * 32 + r[0] * 12, 11, -v[2] * 32 + r[2] * 12]), t: car ? v3.lerp(up(Lp, 3), up(car.p, 1), 0.6) : up(Lp, 4) }; }
      case 'carRear': { if (!car) return shotFn('chase', time); const cf = car.fwd, cr = car.right; return { p: v3.add(car.p, [-cf[0] * 7 + cr[0] * 2.2, 2.6, -cf[2] * 7 + cr[2] * 2.2]), t: up(c, 4) }; }
      case 'heli': return { p: v3.add(mid, [-f[0] * 30 + r[0] * 45, 55, -f[2] * 30 + r[2] * 45]), t: up(mid, 0) };
      case 'orbit': { const a = time * 0.12, ctr = car ? car.p : c; return { p: v3.add(ctr, [Math.cos(a) * 34, 11, Math.sin(a) * 34]), t: up(ctr, 2.5) }; }
    }
    return { p: v3.add(c, [40, 20, 40]), t: c };
  };
  const focusPoint = () => {
    if (mode === 'show') return up(show.h.p, ground(show.h.p[0], show.h.p[2]) + 4.5);
    if (cam.focus === 'car' && pack.target) return up(pack.target.p, 1.5);
    const h = pack.hyenas[typeof cam.focus === 'number' ? cam.focus : 0];
    const g = up(h.p, ground(h.p[0], h.p[2]) + 4);
    return h.rig.headP ? v3.lerp(g, h.rig.headP, 0.3) : g;
  };

  // ---- input ----
  const keys = new Set(); let drag = null;
  canvas.addEventListener('pointerdown', (e) => {
    drag = { x: e.clientX, y: e.clientY }; canvas.setPointerCapture(e.pointerId);
    if (cam.mode === 'director') { const f = focusPoint(), d = v3.sub(cam.p, f); cam.dist = clamp(v3.len(d), 14, 160); cam.yaw = Math.atan2(d[0], d[2]); cam.pitch = Math.asin(clamp(d[1] / v3.len(d), -0.2, 1.3)); setCam('orbit'); }
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag = { x: e.clientX, y: e.clientY };
    if (cam.mode === 'free') { cam.yaw -= dx * 0.0035; cam.pitch = clamp(cam.pitch - dy * 0.0035, -1.4, 1.4); }
    else { cam.yaw -= dx * 0.005; cam.pitch = clamp(cam.pitch + dy * 0.004, -0.1, 1.35); }
  });
  canvas.addEventListener('pointerup', () => { drag = null; });
  canvas.addEventListener('wheel', (e) => { cam.dist = clamp(cam.dist * Math.exp(e.deltaY * 0.001), 12, 220); e.preventDefault(); }, { passive: false });
  addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT') return;
    const k = e.code;
    if (k === 'KeyH') document.body.classList.toggle('clean');
    else if (k === 'KeyC') setCam(cam.mode === 'director' ? 'orbit' : cam.mode === 'orbit' ? 'free' : 'director');
    else if (k === 'KeyM') toggleSound();
    else if (k === 'KeyR' && mode === 'hunt') spawnCar();
    else if (k === 'Tab') { e.preventDefault(); setMode(mode === 'hunt' ? 'show' : 'hunt'); }
    else if (/^Digit[1-6]$/.test(k) && mode === 'hunt') { cam.focus = +k.slice(5) - 1; if (cam.mode === 'director') setCam('orbit'); }
    else if (k === 'Digit0' && mode === 'hunt') { cam.focus = 'car'; if (cam.mode === 'director') setCam('orbit'); }
    else if (mode === 'show') { const map = { KeyB: 'bite', KeyK: 'bark', KeyL: 'laugh', KeyE: 'eat', KeyN: 'sniff', KeyX: 'snarl' }; if (map[k]) showAct(map[k]); }
    keys.add(k);
  });
  addEventListener('keyup', (e) => keys.delete(e.code));

  // ---- HUD ----
  const setCam = (m) => { cam.mode = m; cam.cut = true; if (m === 'free') { const d = v3.norm(v3.sub(cam.look, cam.p)); cam.yaw = Math.atan2(d[0], d[2]); cam.pitch = Math.asin(clamp(d[1], -0.99, 0.99)); } syncUI(); };
  const setMode = (m) => {
    mode = m; cam.cut = true; cam.shot = null;
    if (m === 'show') { show.h.p = [show.R, 0, 0]; show.ang = 0; show.h.h = Math.PI; show.h.v = 0; setCam('director'); }
    syncUI();
  };
  const setGait = (g) => { show.gait = g; show.R = g === 'run' ? 70 : g === 'trot' ? 55 : 45; syncUI(); };
  const showAct = (a) => { show.h.doAct(a, true); if (a === 'eat') show.hold = ACT_LEN.eat; };
  const ACT_LEN = { eat: 1.9 };
  const toggleSound = () => { if (snd.on) snd.disable(); else snd.enable(); syncUI(); };
  document.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode)));
  document.querySelectorAll('[data-cam]').forEach((b) => b.addEventListener('click', () => setCam(b.dataset.cam)));
  document.querySelectorAll('[data-gait]').forEach((b) => b.addEventListener('click', () => setGait(b.dataset.gait)));
  document.querySelectorAll('[data-act]').forEach((b) => b.addEventListener('click', () => showAct(b.dataset.act)));
  $('btn-car').addEventListener('click', () => spawnCar());
  $('btn-snd').addEventListener('click', toggleSound);
  const syncUI = () => {
    document.body.dataset.mode = mode;
    document.querySelectorAll('[data-mode]').forEach((b) => b.classList.toggle('on', b.dataset.mode === mode));
    document.querySelectorAll('[data-cam]').forEach((b) => b.classList.toggle('on', b.dataset.cam === cam.mode));
    document.querySelectorAll('[data-gait]').forEach((b) => b.classList.toggle('on', b.dataset.gait === show.gait));
    $('btn-snd').classList.toggle('on', snd.on); $('btn-snd').textContent = snd.on ? 'Sound on' : 'Sound off';
  };
  syncUI();
  const roster = $('roster'), stateEl = $('state'), killsEl = $('kills'), fpsEl = $('fps');
  const ROLE = { leader: 'Matriarch', flankL: 'Flank L', flankR: 'Flank R', cutoff: 'Cut-off', pursue: 'Pursuer', pack: 'Pack' };
  const hudTick = () => {
    if (mode === 'hunt') {
      const T = pack.target, sec = Math.floor(pack.t);
      stateEl.innerHTML = `<i class="dot s-${pack.state}"></i>${pack.log}${pack.state === 'chase' && T ? ` · ${Math.round(T.v * 3.6)} km/h · ${Math.round(Math.max(0, T.hp) * 100)}%` : ''}${pack.state === 'chase' || pack.state === 'feed' ? ` · ${sec}s` : ''}`;
      killsEl.textContent = `${pack.kills} car${pack.kills === 1 ? '' : 's'} eaten`;
      roster.innerHTML = pack.hyenas.map((h, i) => `<div class="row${cam.focus === i ? ' sel' : ''}"><b>${i + 1}</b><span>${pack.state === 'chase' ? ROLE[h.role] || 'Pack' : i === 0 ? 'Matriarch' : 'Pack'}</span><em>${h.act ? h.act.type : h.v > 18 ? 'gallop' : h.v > 6 ? 'trot' : h.v > 0.6 ? 'walk' : 'idle'}</em><small>${Math.round(h.v * 3.6)} km/h</small></div>`).join('');
    } else {
      const h = show.h; stateEl.innerHTML = `<i class="dot s-show"></i>Showcase · ${h.act ? h.act.type : show.gait} · ${Math.round(h.v * 3.6)} km/h`;
    }
  };

  // ---- render targets ----
  let RT = null;
  const resize = () => {
    const dpr = Math.min(devicePixelRatio || 1, QUALITY.dpr);
    const w = Math.max(2, Math.round(innerWidth * dpr * QUALITY.scale)), h = Math.max(2, Math.round(innerHeight * dpr * QUALITY.scale));
    canvas.width = w; canvas.height = h;
    RT = { w, h, scene: target(gl, w, h, { float: hdr, depth: true }), b1: target(gl, w >> 2, h >> 2, { float: hdr }), b2: target(gl, w >> 2, h >> 2, { float: hdr }) };
  };
  resize(); addEventListener('resize', resize);

  // ---- simulation ----
  const events = [];
  let simTime = 0;
  function sim(dt) {
    simTime += dt; events.length = 0;
    if (mode === 'hunt') {
      pack.update(dt, cars, ground, events);
      for (const c of cars) {
        const wasFlee = c.state === 'flee';
        c.update(dt, pack.hyenas, ground);
        if (!wasFlee && c.state === 'flee') snd.horn(c.p);
        if (c.alive && c.v > 9 && Math.abs(roadDist(c.p[0], c.p[2])) > 8 && Math.random() < dt * 30) {
          const b = c.fwd; fx.dust([c.p[0] - b[0] * 2, c.p[1], c.p[2] - b[2] * 2], 1, 2, [0.66, 0.5, 0.36], 2.2, 1.2);
        }
        if (c.state === 'dead' && c.v > 2 && Math.random() < dt * 40) fx.dust(c.p, 1, 3, [0.6, 0.45, 0.3], 2.5, 1);
      }
      // keep prey supply; recycle old wrecks
      spawnT -= dt;
      if (cars.filter((c) => c.alive).length < 2 && spawnT <= 0) { spawnCar(); spawnT = 6; }
      const wrecks = cars.filter((c) => c.state === 'wreck');
      if (wrecks.length > 4) cars = cars.filter((c) => c !== wrecks[0]);
    } else {
      // showcase: lap a circle at the chosen gait, or stand still for actions
      const h = show.h, sp = { idle: 0, walk: 3.4, trot: 8.5, run: 25, stalk: 4 }[show.gait];
      show.hold = Math.max(0, (show.hold || 0) - dt);
      const ang = Math.atan2(h.p[2], h.p[0]) + (sp > 0 ? 0.25 : 0);
      const dest = [Math.cos(ang) * show.R, 0, Math.sin(ang) * show.R];
      if (sp > 0 && !show.hold) h.goto(dest, sp); else h.hold(null);
      h.crouch = show.gait === 'stalk' ? 0.8 : 0; h.hackles = show.gait === 'stalk' || show.gait === 'run' ? 1 : 0.2;
      h.headLow = show.gait === 'stalk' ? 1 : show.gait === 'run' ? 0.55 : 0.2; h.tailMood = show.gait === 'run' ? 0.35 : show.gait === 'stalk' ? -0.1 : -0.45;
      h.look = null;
      h.update(dt, ground, events);
    }
    // events → gameplay, particles, sound, camera shake
    const camd = (P) => v3.len(v3.sub(P, cam.p));
    for (const e of events) {
      const h = e.h, head = h.rig.headP || h.p;
      if (e.type === 'step') {
        const k = h.v / 25, F = e.foot;
        fx.dust(F, 2 + Math.round(k * 5), 3 + k * 8, undefined, 2.4 + k * 2.4, 1 + k * 2);
        snd.step(F, 0.4 + k * 0.6);
        const d = camd(F); if (d < 60) cam.shake = Math.max(cam.shake, (0.25 + k) * (1 - d / 60) * 0.5);
      } else if (e.type === 'bark') snd.bark(head, h.scale);
      else if (e.type === 'laugh') snd.laugh(head, h.scale);
      else if (e.type === 'snarl') snd.snarl(head);
      else if (e.type === 'bite' || e.type === 'eat') {
        const r = mode === 'hunt' ? pack.resolve(e) : null;
        if (r && r.hit) {
          fx.sparks(r.at, e.type === 'bite' ? 40 : 24, h.fwd); fx.dust(r.at, 4, 3, [0.4, 0.36, 0.33], 2, 1);
          snd.crunch(r.at, e.type === 'bite' ? 1 : 0.8);
          const d = camd(r.at); cam.shake = Math.max(cam.shake, clamp(1 - d / 90, 0, 1) * (e.type === 'bite' ? 1 : 0.5));
        } else snd.crunch(h.rig.mouth, 0.25);
      }
    }
    fx.update(dt, ground);
  }

  // ---- frame ----
  const t0 = performance.now() / 1000;
  let last = t0, frames = 0, fpsT = last, hudT = 0;
  ui.load.classList.add('done');

  function updateCamera(dt, time) {
    if (mode === 'show' && cam.mode === 'director') {
      const h = show.h, out = v3.norm([h.p[0], 0, h.p[2]]);
      const moving = h.v > 1;
      const a = time * 0.18;
      const p = moving ? v3.add(h.p, [out[0] * 30 - h.fwd[0] * 6, 6, out[2] * 30 - h.fwd[2] * 6]) : v3.add(h.p, [Math.cos(a) * 24 + h.fwd[0] * 10, 5.5, Math.sin(a) * 24 + h.fwd[2] * 10]);
      const t = moving ? v3.add(h.p, [h.fwd[0] * 4, 3.6, h.fwd[2] * 4]) : up(h.p, 3.8);
      return { p: up(p, ground(p[0], p[2]) - h.p[1]), t: up(t, ground(h.p[0], h.p[2])) };
    }
    if (cam.mode === 'director') {
      const list = SHOTS[pack.state] || SHOTS.roam;
      if (cam.lastState !== pack.state) { cam.lastState = pack.state; cam.shotI = 0; cam.shotT = 0; cam.cut = true; }
      cam.shotT += dt;
      if (cam.shotT > (pack.state === 'chase' ? 6 : 9)) { cam.shotT = 0; cam.shotI++; cam.cut = true; }
      return shotFn(Q.get('shot') || list[cam.shotI % list.length], time);
    }
    if (cam.mode === 'orbit') {
      const f = focusPoint(), cp = Math.cos(cam.pitch);
      return { p: v3.add(f, [Math.sin(cam.yaw) * cp * cam.dist, Math.sin(cam.pitch) * cam.dist, Math.cos(cam.yaw) * cp * cam.dist]), t: f };
    }
    // free fly
    const fw = [Math.sin(cam.yaw) * Math.cos(cam.pitch), Math.sin(cam.pitch), Math.cos(cam.yaw) * Math.cos(cam.pitch)], rt = v3.norm(v3.cross(fw, [0, 1, 0]));
    const sp = keys.has('ShiftLeft') || keys.has('ShiftRight') ? 90 : 28; let mv = [0, 0, 0];
    if (keys.has('KeyW')) mv = v3.add(mv, fw); if (keys.has('KeyS')) mv = v3.sub(mv, fw);
    if (keys.has('KeyD')) mv = v3.add(mv, rt); if (keys.has('KeyA')) mv = v3.sub(mv, rt);
    if (keys.has('Space') || keys.has('KeyE')) mv[1] += 1; if (keys.has('KeyQ')) mv[1] -= 1;
    cam.vel = v3.lerp(cam.vel, v3.scale(mv, sp), Math.min(1, dt * 4));
    const p = v3.add(cam.p, v3.scale(cam.vel, dt));
    return { p, t: v3.add(p, fw), raw: true };
  }

  const drawScene = (prog, U, withProps = true) => {
    const H = mode === 'hunt' ? pack.hyenas : [show.h];
    for (const h of H) { prog.set({ uB: h.rig.bones, uSeed: h.seed, uTint: h.tint, uEye: h.eye, uMaw: h.maw, uDamage: 0, uBlink: 0 }); hyenaMesh.draw(); }
    if (mode === 'hunt') for (const c of cars) {
      const lights = c.alive ? 1 : c.state === 'dead' ? 0.3 : 0, blink = c.state !== 'wreck' && !c.alive ? (Math.sin(U.uTime * 9) > 0 ? 1 : 0) : (c.state === 'flee' && Math.sin(U.uTime * 11) > 0.3 ? 1 : 0);
      prog.set({ uB: c.bones, uSeed: c.seed, uTint: c.tint, uEye: lights, uMaw: 0, uDamage: c.state === 'wreck' ? Math.max(c.damage, 0.8) : c.damage, uBlink: blink });
      carMesh.draw();
    }
    if (withProps) { prog.set({ uB: ID16, uSeed: 0, uTint: [1, 1, 1], uEye: 0, uMaw: 0, uDamage: 0, uBlink: 0 }); props.mesh.draw(); }
  };

  let simAcc = 0;
  function frame() {
    const now = performance.now() / 1000, rdt = Math.min(0.1, now - last); last = now;
    // fixed-step simulation (stable gaits regardless of frame rate)
    simAcc += rdt * timeScale; let n = 0;
    while (simAcc >= 1 / 60 && n < 6) { sim(1 / 60); simAcc -= 1 / 60; n++; }
    if (n === 6) simAcc = 0;
    const time = simTime, dt = rdt;

    // camera
    const c = updateCamera(dt, time);
    if (c.raw) { cam.p = c.p; cam.look = c.t; }
    else if (cam.cut) { cam.p = c.p.slice(); cam.look = c.t.slice(); cam.cut = false; }
    else { const k = Math.min(1, dt * (cam.mode === 'orbit' ? 10 : 3.5)); cam.p = v3.lerp(cam.p, c.p, k); cam.look = v3.lerp(cam.look, c.t, Math.min(1, dt * 6)); }
    // never let the lens end up inside a giant
    if (cam.mode !== 'free') for (const h of (mode === 'hunt' ? pack.hyenas : [show.h])) {
      const c = [h.p[0], ground(h.p[0], h.p[2]) + 3.2 * h.scale, h.p[2]], d = v3.sub(cam.p, c), R = 7.5 * h.scale, l = v3.len(d);
      if (l < R) { const n = l > 1e-3 ? v3.scale(d, 1 / l) : [0, 1, 0]; cam.p = v3.add(c, v3.scale(v3.norm([n[0], Math.max(n[1], 0.35), n[2]]), R)); }
    }
    gclamp(cam.p, cam.mode === 'free' ? 1.2 : 1.4);
    const rr = Math.hypot(cam.p[0], cam.p[2]); if (rr > 850) { cam.p[0] *= 850 / rr; cam.p[2] *= 850 / rr; }
    cam.shake = Math.max(0, cam.shake - dt * 2.2);
    const sk = cam.shake * cam.shake * 0.6, look = [cam.look[0] + Math.sin(time * 61) * sk, cam.look[1] + Math.sin(time * 77 + 1) * sk, cam.look[2] + Math.sin(time * 53 + 2) * sk];
    const fwdC = v3.norm(v3.sub(look, cam.p));
    snd.listener(cam.p, v3.norm(v3.cross(fwdC, [0, 1, 0])));

    const view = m4.lookAt(cam.p, look, [0, 1, 0]), proj = m4.perspective(0.95, RT.w / RT.h, 0.5, 3000);
    const VP = m4.multiply(proj, view);

    // ---- shadow pass: ortho box around the action, snapped to texels ----
    const fc = v3.add(cam.p, v3.scale(fwdC, 60)); const ext = 150, tex = (2 * ext) / SM;
    const lv0 = m4.lookAt([0, 0, 0], v3.scale(sun, -1), [0, 1, 0]);
    const lc = [lv0[0] * fc[0] + lv0[4] * fc[1] + lv0[8] * fc[2], lv0[1] * fc[0] + lv0[5] * fc[1] + lv0[9] * fc[2]];
    const sx = Math.round(lc[0] / tex) * tex, sy = Math.round(lc[1] / tex) * tex;
    const LVP = m4.multiply(ortho(sx - ext, sx + ext, sy - ext, sy + ext, -700, 700), lv0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, smFb); gl.viewport(0, 0, SM, SM);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.disable(gl.BLEND);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(2, 4);
    P.depth.use({ uVP: LVP }); drawScene(P.depth, { uTime: time });
    gl.disable(gl.POLYGON_OFFSET_FILL);

    // ---- scene ----
    const U = { uVP: VP, uCam: cam.p, uSun: sun, uTime: time, uShadowM: LVP, uShadowTexel: 1 / SM };
    gl.bindFramebuffer(gl.FRAMEBUFFER, RT.scene.fb); gl.viewport(0, 0, RT.w, RT.h);
    gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.DEPTH_TEST); gl.depthMask(false);
    P.sky.use({ ...U, uInvVP: m4.invert(VP) }); tri.draw();
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true);
    P.terrain.use(U); bindShadow(P.terrain); terrain.draw();
    P.skin.use(U); bindShadow(P.skin); drawScene(P.skin, U);
    // particles
    gl.enable(gl.BLEND); gl.depthMask(false);
    P.part.use({ ...U, uPx: RT.h * 0.5 * proj[5] });
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); fx.drawDust();
    gl.blendFunc(gl.ONE, gl.ONE); fx.drawSparks();
    gl.depthMask(true); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);

    // ---- bloom + grade ----
    gl.bindFramebuffer(gl.FRAMEBUFFER, RT.b1.fb); gl.viewport(0, 0, RT.b1.w, RT.b1.h);
    P.bright.use({ uTex: RT.scene.tex }); tri.draw();
    for (let k = 0; k < 3; k++) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, RT.b2.fb); P.blur.use({ uTex: RT.b1.tex, uDir: [(1.2 + k) / RT.b1.w, 0] }); tri.draw();
      gl.bindFramebuffer(gl.FRAMEBUFFER, RT.b1.fb); P.blur.use({ uTex: RT.b2.tex, uDir: [0, (1.2 + k) / RT.b1.h] }); tri.draw();
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, RT.w, RT.h);
    P.comp.use({ uScene: RT.scene.tex, uBloom: RT.b1.tex, uTime: time, uExposure: 1.0, uShake: Math.min(1, cam.shake) }); tri.draw();

    frames++; hudT -= rdt;
    if (hudT <= 0) { hudTick(); hudT = 0.2; }
    if (now - fpsT > 0.5) { fpsEl.textContent = `${Math.round(frames / (now - fpsT))} fps`; frames = 0; fpsT = now; }
    requestAnimationFrame(frame);
  }

  window.__level = {
    pack, show, cam, get cars() { return cars; }, heightAt, spawnCar, setMode, setGait, setCam, showAct,
    /** fast-forward the simulation (QA): seconds of sim time at 1/30 s steps */
    ff(sec) { for (let t = 0; t < sec; t += 1 / 30) sim(1 / 30); return { state: pack.state, t: pack.t, kills: pack.kills, cars: cars.map((c) => c.state) }; },
    until(state, max = 120) { for (let t = 0; t < max; t += 1 / 30) { sim(1 / 30); if (pack.state === state) return { ok: true, t }; } return { ok: false, state: pack.state }; },
    view(p, t) { cam.mode = 'fixed'; cam.fixed = { p, t }; },
    set timeScale(v) { timeScale = v; },
  };
  // fixed QA camera
  const _uc = updateCamera;
  updateCamera = (dt, time) => (cam.mode === 'fixed' ? { p: typeof cam.fixed.p === 'function' ? cam.fixed.p() : cam.fixed.p, t: typeof cam.fixed.t === 'function' ? cam.fixed.t() : cam.fixed.t, raw: true } : _uc(dt, time));
  if (mode === 'show') setMode('show');
  requestAnimationFrame(frame);
}

init().catch((e) => { console.error(e); ui.load.classList.remove('done'); ui.load.querySelector('span').textContent = 'Failed to start: ' + e.message; });
