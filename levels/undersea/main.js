// Inverted Reef — Level 01. The ocean hangs overhead; below it, in clear air, the seabed and its life carry on.
// Pipeline: scene (HDR) -> volumetric god rays (half res) -> bloom -> ACES grade. Raw WebGL2 + GLSL ES 3.0.
import { program, mesh, target, STRIDE } from './gl.js';
import { m4, v3, clamp, smooth } from './math.js';
import { rng } from './noise.js';
import { bake, heightAt, CEIL, kelpAt, inBasin, trenchZ } from './world.js';
import { buildTerrain, buildCeiling } from './terrain.js';
import { buildFlora } from './flora.js';
import { Fauna } from './fauna.js';
import * as S from './shaders.js';

const Q = new URLSearchParams(location.search);
const QUALITY = { low: { scale: 0.6, dpr: 1, fish: 0.5, terrain: 2 }, med: { scale: 0.8, dpr: 1.25, fish: 0.8, terrain: 1 }, high: { scale: 1, dpr: 1.5, fish: 1, terrain: 1 } }[Q.get('q') || 'high'] || { scale: 1, dpr: 1.5, fish: 1, terrain: 1 };
const canvas = document.getElementById('view');
const ui = { load: document.getElementById('loading'), fps: document.getElementById('fps'), mode: document.getElementById('mode'), hint: document.getElementById('hint') };
const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
if (!gl) { ui.load.textContent = 'This level needs WebGL2.'; throw new Error('no webgl2'); }
const hdr = !!gl.getExtension('EXT_color_buffer_float');
gl.getExtension('OES_texture_float_linear');

const step = (msg) => new Promise((r) => { ui.load.querySelector('span').textContent = msg; setTimeout(r, 30); });

async function init() {
  await step('Shaping the seabed…');
  bake();
  const terrain = buildTerrain(gl, QUALITY.terrain), ceiling = buildCeiling(gl);
  await step('Growing the reef…');
  const flora = buildFlora(gl);
  await step('Releasing the fish…');
  const fauna = new Fauna(gl, { fishScale: QUALITY.fish });
  await step('Lighting the water…');
  const P = {
    terrain: program(gl, S.TERRAIN_VS, S.TERRAIN_FS, 'terrain'), ceil: program(gl, S.CEIL_VS, S.CEIL_FS, 'ceiling'),
    flora: program(gl, S.FLORA_VS, S.FLORA_FS, 'flora'), fauna: program(gl, S.FAUNA_VS, S.FAUNA_FS, 'fauna'),
    eel: program(gl, S.EEL_VS, S.EEL_FS, 'eel'), jelly: program(gl, S.JELLY_VS, S.JELLY_FS, 'jelly'),
    bolt: program(gl, S.BOLT_VS, S.BOLT_FS, 'bolt'), mote: program(gl, S.MOTE_VS, S.MOTE_FS, 'motes'),
    rays: program(gl, S.FS_TRI, S.RAYS_FS, 'rays'), bright: program(gl, S.FS_TRI, S.BRIGHT_FS, 'bright'),
    blur: program(gl, S.FS_TRI, S.BLUR_FS, 'blur'), comp: program(gl, S.FS_TRI, S.COMPOSITE_FS, 'composite'),
  };
  const tri = mesh(gl, new Float32Array([-1, -1, 0, 0, 0, 0, 0, 0, 0, 3, -1, 0, 0, 0, 0, 0, 0, 0, -1, 3, 0, 0, 0, 0, 0, 0, 0]));
  const R = rng(5), MOTES = 6000, md = new Float32Array(MOTES * STRIDE);
  for (let i = 0; i < MOTES; i++) { md[i * STRIDE] = R(); md[i * STRIDE + 1] = R(); md[i * STRIDE + 2] = R(); }
  const motes = mesh(gl, md);

  // ---- camera --------------------------------------------------------------------------------------------
  let kelpC = [0, 0], best = -1;
  for (let i = 0; i < 4000; i++) { const x = (R() * 2 - 1) * 180, z = (R() * 2 - 1) * 180; const k = kelpAt(x, z); if (inBasin(x, z, 30) && k > best && heightAt(x, z) < 15) { best = k; kelpC = [x, z]; } }
  const reef = [40, heightAt(40, -110), -110], eel = fauna.eels[1].home, gy = (x, z) => heightAt(x, z);
  const W0 = fauna.whales[0];
  const keys = [
    { p: () => [reef[0] - 34, reef[1] + 9, reef[2] + 30], t: () => [reef[0] + 6, reef[1] + 5, reef[2] - 6] },
    { p: () => [kelpC[0] - 18, gy(kelpC[0] - 18, kelpC[1] + 6) + 5, kelpC[1] + 6], t: () => [kelpC[0] + 18, gy(kelpC[0], kelpC[1]) + 46, kelpC[1] - 8] },
    { p: () => { const c = fauna.fish[0].home; return [c[0] + 30, c[1] + 2, c[2] + 26]; }, t: () => centroid(fauna.fish.filter((f, i) => f.s === 0 && i % 3 === 0)) },
    { p: () => [eel[0] + 9, gy(eel[0] + 9, eel[1] + 8) + 3.5, eel[1] + 8], t: () => [fauna.eels[1].p[0], fauna.eels[1].p[1] + 0.5, fauna.eels[1].p[2]] },
    { p: () => { const w = W0.p; return [w[0] * 0.8, gy(w[0] * 0.8, w[2] * 0.8) + 10, w[2] * 0.8]; }, t: () => W0.p },
    { p: () => [-20, 74, 140], t: () => [10, 20, -20] },
  ];
  const centroid = (list) => { const c = [0, 0, 0]; for (const f of list) { c[0] += f.p[0]; c[1] += f.p[1]; c[2] += f.p[2]; } return v3.scale(c, 1 / list.length); };
  const SEG = 16;  // seconds per shot
  const cam = { mode: Q.has('free') ? 'free' : 'cine', p: [0, 30, 120], yaw: Math.PI, pitch: 0.1, vel: [0, 0, 0], look: [0, 0, 0] };
  let freezeCam = Q.has('cam') ? +Q.get('cam') : null;
  const cine = (time) => {
    const tt = freezeCam !== null ? freezeCam * SEG + SEG * 0.5 : time;
    const k = Math.floor(tt / SEG) % keys.length, f = (tt % SEG) / SEG, e = f * f * (3 - 2 * f);
    const a = keys[k], b = keys[(k + 1) % keys.length];
    // hold on each shot, then glide to the next during the last quarter
    const g = smooth(0.72, 1.0, f);
    const drift = v3.scale(v3.norm(v3.sub(a.t(), a.p())), (e - 0.5) * 6);
    const p = v3.lerp(v3.add(a.p(), drift), b.p(), g), t = v3.lerp(a.t(), b.t(), g);
    return { p, t };
  };

  // input
  const keysDown = new Set();
  let drag = null;
  const toFree = () => { if (cam.mode !== 'free') { cam.mode = 'free'; const d = v3.norm(v3.sub(cam.look, cam.p)); cam.yaw = Math.atan2(d[0], d[2]); cam.pitch = Math.asin(clamp(d[1], -0.99, 0.99)); } updateUI(); };
  canvas.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY }; canvas.setPointerCapture(e.pointerId); toFree(); });
  canvas.addEventListener('pointermove', (e) => { if (!drag) return; cam.yaw -= (e.clientX - drag.x) * 0.0035; cam.pitch = clamp(cam.pitch - (e.clientY - drag.y) * 0.0035, -1.45, 1.45); drag = { x: e.clientX, y: e.clientY }; });
  canvas.addEventListener('pointerup', () => { drag = null; });
  addEventListener('keydown', (e) => {
    if (e.code === 'KeyC') { cam.mode = cam.mode === 'cine' ? 'free' : 'cine'; if (cam.mode === 'free') { cam.mode = 'cine'; toFree(); } updateUI(); return; }
    if (e.code === 'KeyH') { document.body.classList.toggle('clean'); return; }
    keysDown.add(e.code); if (/Key[WASDQE]|Space|Shift/.test(e.code)) toFree();
  });
  addEventListener('keyup', (e) => keysDown.delete(e.code));
  const updateUI = () => { ui.mode.textContent = cam.mode === 'cine' ? 'Cinematic' : 'Free swim'; };
  updateUI();

  // ---- render targets ------------------------------------------------------------------------------------
  let RT = null;
  const resize = () => {
    const dpr = Math.min(devicePixelRatio || 1, QUALITY.dpr);
    const w = Math.max(2, Math.round(innerWidth * dpr * QUALITY.scale)), h = Math.max(2, Math.round(innerHeight * dpr * QUALITY.scale));
    canvas.width = w; canvas.height = h;
    RT = { w, h, scene: target(gl, w, h, { float: hdr, depth: true }), rays: target(gl, w >> 1, h >> 1), b1: target(gl, w >> 2, h >> 2, { float: hdr }), b2: target(gl, w >> 2, h >> 2, { float: hdr }) };
  };
  resize(); addEventListener('resize', resize);

  const sun = v3.norm([0.28, 1, 0.16]);
  const t0 = performance.now() / 1000 - (+Q.get('t') || 0);
  let last = performance.now() / 1000, frames = 0, fpsT = last;
  ui.load.classList.add('done');

  function frame() {
    const now = performance.now() / 1000, dt = Math.min(0.05, now - last); last = now;
    const time = now - t0;
    // camera
    if (cam.mode === 'cine') { const c = cine(time); cam.p = c.p; cam.look = c.t; }
    else {
      const f = [Math.sin(cam.yaw) * Math.cos(cam.pitch), Math.sin(cam.pitch), Math.cos(cam.yaw) * Math.cos(cam.pitch)], r = v3.norm(v3.cross(f, [0, 1, 0]));
      const sp = keysDown.has('ShiftLeft') || keysDown.has('ShiftRight') ? 40 : 12; let mv = [0, 0, 0];
      if (keysDown.has('KeyW')) mv = v3.add(mv, f); if (keysDown.has('KeyS')) mv = v3.sub(mv, f);
      if (keysDown.has('KeyD')) mv = v3.add(mv, r); if (keysDown.has('KeyA')) mv = v3.sub(mv, r);
      if (keysDown.has('Space') || keysDown.has('KeyE')) mv[1] += 1; if (keysDown.has('KeyQ')) mv[1] -= 1;
      cam.vel = v3.lerp(cam.vel, v3.scale(mv, sp), Math.min(1, dt * 4));
      cam.p = v3.add(cam.p, v3.scale(cam.vel, dt));
      cam.p[1] = clamp(cam.p[1], heightAt(cam.p[0], cam.p[2]) + 1.5, CEIL - 2.5);
      const rr = Math.hypot(cam.p[0], cam.p[2]); if (rr > 300) cam.p = [cam.p[0] * 300 / rr, cam.p[1], cam.p[2] * 300 / rr];
      cam.look = v3.add(cam.p, f);
    }
    if (cam.p[1] < heightAt(cam.p[0], cam.p[2]) + 1.2) cam.p[1] = heightAt(cam.p[0], cam.p[2]) + 1.2;
    fauna.update(dt, time, cam.p);
    fauna.upload();

    const view = m4.lookAt(cam.p, cam.look, [0, 1, 0]), proj = m4.perspective(1.0, RT.w / RT.h, 0.3, 2400);
    const VP = m4.multiply(proj, view);
    const occ = fauna.occluders(cam.p), eels = fauna.eelLights();
    const U = { uVP: VP, uCam: cam.p, uTime: time, uSun: sun, uCeil: CEIL, uFog: 0.0036, uOcc: occ.occ.length ? occ.occ : new Float32Array(4), uOccD: occ.dir.length ? occ.dir : new Float32Array(4), uOccN: occ.n, uEel: eels.a, uEelN: eels.n };

    // ---- scene ----
    gl.bindFramebuffer(gl.FRAMEBUFFER, RT.scene.fb); gl.viewport(0, 0, RT.w, RT.h);
    gl.clearColor(0.03, 0.1, 0.13, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
    P.terrain.use(U); terrain.draw();
    P.flora.use(U);
    for (const g of flora) { P.flora.set({ uKind: g.kind, uSwayAmp: g.sway, uSwayFreq: g.freq }); g.mesh.draw(); }
    P.fauna.use(U);
    P.fauna.set({ uBend: 0 }); fauna.fishMesh.draw(); fauna.sharkMesh.draw();
    P.fauna.set({ uBend: 1 }); fauna.whaleMesh.draw();
    P.fauna.set({ uBend: 2 }); fauna.mantaMesh.draw();
    P.eel.use(U);
    for (const e of fauna.eels) { P.eel.set({ uSpine: e.spine, uThick: 0.42, uCharge: e.charge }); fauna.eelMesh.draw(); }
    P.ceil.use({ ...U, uOrigin: [Math.round(cam.p[0] / 20) * 20, Math.round(cam.p[2] / 20) * 20] }); ceiling.draw();
    // additive layers
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false);
    P.jelly.use(U); fauna.jellyMesh.draw();
    if (fauna.boltCount) { P.bolt.use(U); gl.bindVertexArray(fauna.boltVao); gl.drawArrays(gl.TRIANGLES, 0, fauna.boltCount); }
    P.mote.use({ ...U, uBox: 60 }); motes.draw(gl.POINTS);
    gl.depthMask(true); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);

    // ---- god rays ----
    gl.bindFramebuffer(gl.FRAMEBUFFER, RT.rays.fb); gl.viewport(0, 0, RT.rays.w, RT.rays.h);
    P.rays.use({ ...U, uDepth: RT.scene.dtex, uInvVP: m4.invert(VP) }); tri.draw();
    // ---- bloom ----
    gl.bindFramebuffer(gl.FRAMEBUFFER, RT.b1.fb); gl.viewport(0, 0, RT.b1.w, RT.b1.h);
    P.bright.use({ uTex: RT.scene.tex }); tri.draw();
    for (let k = 0; k < 2; k++) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, RT.b2.fb); P.blur.use({ uTex: RT.b1.tex, uDir: [1.5 / RT.b1.w, 0] }); tri.draw();
      gl.bindFramebuffer(gl.FRAMEBUFFER, RT.b1.fb); P.blur.use({ uTex: RT.b2.tex, uDir: [0, 1.5 / RT.b1.h] }); tri.draw();
    }
    // ---- grade to screen ----
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, RT.w, RT.h);
    P.comp.use({ uScene: RT.scene.tex, uRays: RT.rays.tex, uBloom: RT.b1.tex, uTime: time, uExposure: 1.05 }); tri.draw();

    frames++;
    if (now - fpsT > 0.5) { ui.fps.textContent = `${Math.round(frames / (now - fpsT))} fps`; frames = 0; fpsT = now; }
    requestAnimationFrame(frame);
  }
  window.__level = { cam, fauna, shot: (k) => { freezeCam = k; cam.mode = 'cine'; if (k === 3) fauna.eels.forEach((e) => { e.timer = 0; }); }, time: () => performance.now() / 1000 - t0 };
  requestAnimationFrame(frame);
}

init().catch((e) => { console.error(e); ui.load.classList.remove('done'); ui.load.querySelector('span').textContent = 'Failed to start: ' + e.message; });
