// apps2.js — Game Centre (with a real game), Play Store, Feed, Navigation,
// and the store's installable mini-apps (Weather, OBD, Dashcam, Cone Crusher).
import { S, emit } from './store.js';

// ── Playable game: Deadwood Drift (top-down checkpoint racer) ─────────────────
function startDriftGame(canvas, api, mode = 'drift') {
  const g = canvas.getContext('2d');
  const W = canvas.width = 860, H = canvas.height = 470;
  // checkpoint gates around a loop
  const gates = [];
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    gates.push({ x: W / 2 + Math.cos(a) * 300, y: H / 2 + Math.sin(a) * 150, hit: false });
  }
  const cones = [];
  for (let i = 0; i < 14; i++) cones.push({ x: 80 + Math.random() * (W - 160), y: 60 + Math.random() * (H - 120), hit: false });
  const car = { x: W / 2, y: H / 2 + 150, a: -Math.PI / 2, v: 0 };
  const keys = {};
  let gateIdx = 0, lap = 1, lapStart = performance.now(), lastLap = null, finished = false, score = 0, timeLeft = 60;
  let raf = 0, last = performance.now();
  const kd = (e) => { keys[e.code] = true; if (['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space'].includes(e.code)) e.preventDefault(); };
  const ku = (e) => { keys[e.code] = false; };
  window.addEventListener('keydown', kd); window.addEventListener('keyup', ku);

  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.033, (now - last) / 1000); last = now;
    if (!finished) {
      const up = keys.KeyW || keys.ArrowUp, down = keys.KeyS || keys.ArrowDown;
      const steer = ((keys.KeyD || keys.ArrowRight) ? 1 : 0) - ((keys.KeyA || keys.ArrowLeft) ? 1 : 0);
      car.v += (up ? 130 : 0) * dt - (down ? 160 : 0) * dt;
      car.v -= car.v * 0.55 * dt;
      car.v = Math.max(-60, Math.min(215, car.v));
      car.a += steer * dt * (car.v / 60) * 1.15 * (keys.Space ? 1.5 : 1);
      car.x += Math.cos(car.a) * car.v * dt;
      car.y += Math.sin(car.a) * car.v * dt;
      car.x = Math.max(24, Math.min(W - 24, car.x));
      car.y = Math.max(24, Math.min(H - 24, car.y));
      if (mode === 'drift') {
        const gt = gates[gateIdx];
        if (gt && Math.hypot(car.x - gt.x, car.y - gt.y) < 34) {
          gateIdx++;
          if (gateIdx >= gates.length) {
            gateIdx = 0;
            lastLap = now - lapStart; lapStart = now; lap++;
            if (lap > 3) {
              finished = true;
              if (!S.bestLapMs || lastLap < S.bestLapMs) { S.bestLapMs = lastLap; emit(); }
              api.toast(`Finished! Final lap ${(lastLap / 1000).toFixed(1)}s`);
            } else api.toast(`Lap ${lap - 1} done: ${(lastLap / 1000).toFixed(1)}s`);
          }
        }
      } else {
        timeLeft -= dt;
        for (const c of cones) if (!c.hit && Math.hypot(car.x - c.x, car.y - c.y) < 22) { c.hit = true; score += 100; }
        if (timeLeft <= 0) { finished = true; api.toast(`Time! Score ${score}`); }
      }
    }
    // draw
    g.fillStyle = '#20242c'; g.fillRect(0, 0, W, H);
    g.strokeStyle = '#31363f'; g.lineWidth = 54;
    g.beginPath(); g.ellipse(W / 2, H / 2, 300, 150, 0, 0, 7); g.stroke();
    g.strokeStyle = '#3d434f'; g.lineWidth = 2; g.setLineDash([10, 12]);
    g.beginPath(); g.ellipse(W / 2, H / 2, 300, 150, 0, 0, 7); g.stroke();
    g.setLineDash([]);
    if (mode === 'drift') {
      gates.forEach((gt, i) => {
        g.fillStyle = i === gateIdx ? '#ffb03a' : i < gateIdx ? '#43d17c' : '#5a6270';
        g.beginPath(); g.arc(gt.x, gt.y, i === gateIdx ? 13 : 9, 0, 7); g.fill();
      });
    } else {
      for (const c of cones) {
        if (c.hit) continue;
        g.fillStyle = '#ff6a1a';
        g.beginPath(); g.moveTo(c.x, c.y - 10); g.lineTo(c.x + 8, c.y + 8); g.lineTo(c.x - 8, c.y + 8); g.closePath(); g.fill();
      }
    }
    // car (triangle-ish wedge)
    g.save(); g.translate(car.x, car.y); g.rotate(car.a);
    g.fillStyle = S.paint.color;
    g.beginPath(); g.moveTo(16, 0); g.lineTo(-12, -8); g.lineTo(-8, 0); g.lineTo(-12, 8); g.closePath(); g.fill();
    g.fillStyle = S.paint.roof; g.fillRect(-6, -5, 9, 10);
    g.restore();
    g.fillStyle = '#eef1f6'; g.font = 'bold 17px system-ui';
    if (mode === 'drift') {
      g.fillText(`LAP ${Math.min(lap, 3)}/3 · GATE ${gateIdx + 1}/10 · ${((now - lapStart) / 1000).toFixed(1)}s`, 16, 28);
      if (S.bestLapMs) g.fillText(`BEST LAP ${(S.bestLapMs / 1000).toFixed(1)}s`, 16, 52);
    } else {
      g.fillText(`SCORE ${score} · TIME ${Math.max(0, timeLeft).toFixed(0)}s`, 16, 28);
    }
    if (finished) {
      g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(0, 0, W, H);
      g.fillStyle = '#fff'; g.font = 'bold 34px system-ui'; g.textAlign = 'center';
      g.fillText(mode === 'drift' ? '🏁 FINISHED' : `TIME UP — ${score} PTS`, W / 2, H / 2);
      g.font = '16px system-ui'; g.fillText('Press R to play again', W / 2, H / 2 + 30);
      g.textAlign = 'left';
      if (keys.KeyR) { cancelAnimationFrame(raf); cleanup(); handle.again && handle.again(); }
    }
  }
  raf = requestAnimationFrame(frame);
  const cleanup = () => { cancelAnimationFrame(raf); window.removeEventListener('keydown', kd); window.removeEventListener('keyup', ku); };
  const handle = { cleanup, again: null };
  return handle;
}

export const gamesApp = {
  title: 'Game Centre', sub: 'Play while the lobby fills',
  render(body, api) {
    const hasCone = S.installed.includes('conecrusher');
    body.innerHTML = `
      <div class="grid2">
        <div class="card">
          <h3>DEADWOOD DRIFT</h3>
          <div class="small dim">Top-down checkpoint racer. Clear all 10 gates, 3 laps. Your car wears your current Paint.</div>
          <div class="row" style="margin-top:10px"><button class="btn" id="playDrift">Play</button>
          ${S.bestLapMs ? `<span class="chip green">BEST ${(S.bestLapMs / 1000).toFixed(1)}s</span>` : '<span class="chip grey">NO TIME SET</span>'}</div>
        </div>
        <div class="card">
          <h3>🎯 CONE CRUSHER ${hasCone ? '' : '· STORE'}</h3>
          <div class="small dim">${hasCone ? 'Smash as many cones as you can in 60 seconds.' : 'Get it free from the Play Store to unlock this mode.'}</div>
          <div class="row" style="margin-top:10px"><button class="btn" id="playCone" ${hasCone ? '' : 'disabled'}>Play</button>
          ${hasCone ? '' : '<button class="btn ghost" id="gotoStore">Open Store</button>'}</div>
        </div>
      </div>
      <div class="card hidden" id="gameCard">
        <div class="row between"><h3 id="gameTitle">DEADWOOD DRIFT</h3><span class="small dim"><span class="kbd">W</span><span class="kbd">A</span><span class="kbd">S</span><span class="kbd">D</span> drive · <span class="kbd">Space</span> drift boost · <span class="kbd">R</span> restart</span></div>
        <canvas id="gameCv" style="width:100%;border-radius:12px;background:#20242c"></canvas>
      </div>
      <div class="card">
        <h3>⏳ MATCHMAKING — LOBBY 4/6</h3>
        <div id="mmList"></div>
        <div class="row" style="margin-top:10px"><button class="btn" id="readyBtn">Ready up</button><span class="small dim" id="mmState">Waiting for players… games are here for exactly this.</span></div>
      </div>`;
    let game = null;
    const launch = (mode) => {
      const card = body.querySelector('#gameCard');
      card.classList.remove('hidden');
      body.querySelector('#gameTitle').textContent = mode === 'drift' ? 'DEADWOOD DRIFT' : 'CONE CRUSHER';
      if (game) game.cleanup();
      game = startDriftGame(body.querySelector('#gameCv'), api, mode);
      game.again = () => { game = startDriftGame(body.querySelector('#gameCv'), api, mode); game.again = game.again; };
      card.scrollIntoView({ behavior: 'smooth' });
    };
    body.querySelector('#playDrift').onclick = () => launch('drift');
    const pc = body.querySelector('#playCone');
    if (pc && hasCone) pc.onclick = () => launch('cones');
    const gs = body.querySelector('#gotoStore');
    if (gs) gs.onclick = () => api.open('store');
    // matchmaking simulation
    const mm = body.querySelector('#mmList');
    const players = [['NovaRacer', true], ['TurboT', true], ['DriftQueen', false], ['ApexHunter', true], ['You', false]];
    const renderMm = () => {
      mm.innerHTML = players.map(([n, r]) => `<div class="listrow"><div class="avatar" style="background:#3a4152">${n.slice(0, 2).toUpperCase()}</div><div style="flex:1"><b>${n}</b></div><span class="chip ${r ? 'green' : 'grey'}">${r ? 'READY' : 'IN GAME CENTRE'}</span></div>`).join('');
    };
    renderMm();
    let mmTimer = setInterval(() => {
      const p = players.find((x) => !x[1] && x[0] !== 'You');
      if (p) { p[1] = true; renderMm(); }
    }, 9000);
    body.querySelector('#readyBtn').onclick = (e) => {
      const you = players.find((x) => x[0] === 'You');
      you[1] = !you[1];
      if (you[1]) setTimeout(() => { players.forEach((p) => (p[1] = true)); renderMm(); }, 2500);
      e.target.textContent = you[1] ? 'Unready' : 'Ready up';
      body.querySelector('#mmState').textContent = you[1] ? 'Searching for match…' : 'Waiting for players…';
      renderMm();
    };
    return () => { if (game) game.cleanup(); clearInterval(mmTimer); };
  },
};

// ── Play Store ────────────────────────────────────────────────────────────────
export const STORE_CATALOG = [
  { id: 'weather', name: 'Track Weather', icon: '🌦️', color: 'linear-gradient(140deg,#2563eb,#06b6d4)', desc: 'Live weather at every circuit on the calendar.', size: '18 MB' },
  { id: 'obd', name: 'OBD Diagnostics', icon: '🔧', color: 'linear-gradient(140deg,#374151,#111827)', desc: 'Live gauges: temps, pressures, voltage, fault codes.', size: '9 MB' },
  { id: 'dashcam', name: 'Dashcam', icon: '📷', color: 'linear-gradient(140deg,#7c2d12,#ea580c)', desc: 'Forward recorder with lap-stamped footage view.', size: '31 MB' },
  { id: 'conecrusher', name: 'Cone Crusher', icon: '🎯', color: 'linear-gradient(140deg,#be185d,#f59e0b)', desc: 'Bonus Game Centre mode: 60-second cone smash.', size: '44 MB' },
];
export const storeApp = {
  title: 'Play Store', sub: 'Apps & games for your HMI',
  render(body, api) {
    const grid = document.createElement('div');
    grid.className = 'grid2';
    function render() {
      grid.innerHTML = '';
      for (const item of STORE_CATALOG) {
        const owned = S.storeOwned.includes(item.id);
        const card = document.createElement('div');
        card.className = 'card';
        card.innerHTML = `
          <div class="row"><div class="tile" style="width:54px;height:54px;border-radius:14px;background:${item.color};display:flex;align-items:center;justify-content:center;font-size:26px">${item.icon}</div>
          <div style="flex:1"><b>${item.name}</b><div class="dim small">${item.size} · Free</div></div></div>
          <div class="small" style="margin:10px 0">${item.desc}</div>
          <div class="prog hidden"><progress max="100" value="0"></progress></div>
          <div class="row">
            ${owned
              ? `<button class="btn" data-open="${item.id}">Open</button><button class="btn ghost" data-un="${item.id}">Uninstall</button>`
              : `<button class="btn" data-in="${item.id}">Install</button>`}
          </div>`;
        grid.appendChild(card);
      }
      grid.querySelectorAll('[data-in]').forEach((b) => (b.onclick = () => {
        const card = b.closest('.card');
        const prog = card.querySelector('.prog'); prog.classList.remove('hidden');
        const bar = prog.querySelector('progress');
        b.disabled = true; b.textContent = 'Installing…';
        let v = 0;
        const iv = setInterval(() => {
          v += 8 + Math.random() * 14; bar.value = Math.min(100, v);
          if (v >= 100) {
            clearInterval(iv);
            const id = b.dataset.in;
            S.storeOwned.push(id); S.installed.push(id); emit();
            api.toast(`Installed — find it on the Home screen`);
            render();
          }
        }, 110);
      }));
      grid.querySelectorAll('[data-un]').forEach((b) => (b.onclick = () => {
        const id = b.dataset.un;
        S.storeOwned = S.storeOwned.filter((x) => x !== id);
        S.installed = S.installed.filter((x) => x !== id);
        emit(); render(); api.toast('Uninstalled');
      }));
      grid.querySelectorAll('[data-open]').forEach((b) => (b.onclick = () => api.open(b.dataset.open)));
    }
    render();
    body.appendChild(grid);
    return null;
  },
};

// ── Feed ──────────────────────────────────────────────────────────────────────
const FEED_POSTS = [
  { who: 'DriftQueen', color: '#9b59d0', time: '12m', text: 'New PB at Deadwood sector 2. The roots are evolving, I swear. 🌲', grad: 'linear-gradient(130deg,#3b2d4d,#7c3aed)', likes: 24, comments: ['TurboT: Saw it live, filthy line through the arches.'] },
  { who: 'ApexHunter', color: '#3d9be8', time: '48m', text: 'PSA: the Stump tree by the main straight breaks LOW. Caught my splitter. 5 variants out there, learn them.', grad: 'linear-gradient(130deg,#123043,#0e7490)', likes: 41, comments: [] },
  { who: 'NovaRacer', color: '#e05252', time: '2h', text: 'Lobby nights hit different. Who is running comms later?', grad: 'linear-gradient(130deg,#3d1520,#b91c1c)', likes: 9, comments: ['GhostLine: Team channel, 21:00.'] },
];
export const feedApp = {
  title: 'Feed', sub: 'Community · lobby · paddock',
  render(body, api) {
    const stories = document.createElement('div');
    stories.className = 'row'; stories.style.overflowX = 'auto'; stories.style.paddingBottom = '6px';
    stories.innerHTML = FEED_POSTS.map((p) => `<div style="text-align:center"><div class="story"><i style="background:${p.color}">${p.who.slice(0, 2).toUpperCase()}</i></div><div class="small dim">${p.who.split(/(?=[A-Z])/).join(' ')}</div></div>`).join('');
    body.appendChild(stories);
    const composer = document.createElement('div');
    composer.className = 'card';
    composer.innerHTML = `<div class="row"><input type="text" id="feedText" placeholder="Share with the paddock…"><button class="btn" id="postBtn">Post</button></div>`;
    body.appendChild(composer);
    const list = document.createElement('div');
    body.appendChild(list);
    const posts = structuredClone(FEED_POSTS);
    function render() {
      list.innerHTML = '';
      posts.forEach((p, idx) => {
        const card = document.createElement('div');
        card.className = 'card';
        card.innerHTML = `
          <div class="row"><div class="avatar" style="background:${p.color}">${p.who.slice(0, 2).toUpperCase()}</div>
            <div style="flex:1"><b>${p.who}</b><div class="dim small">${p.time} ago</div></div></div>
          <div style="margin-top:8px">${p.text}</div>
          <div class="feed-img" style="background:${p.grad}"></div>
          <div class="row">
            <button class="btn ghost" data-like="${idx}">❤️ ${p.likes + (p.liked ? 1 : 0)}</button>
            <button class="btn ghost" data-cmt="${idx}">💬 ${p.comments.length}</button>
          </div>
          <div class="cmts ${p.open ? '' : 'hidden'}" style="margin-top:10px">
            ${p.comments.map((c) => `<div class="small" style="padding:4px 0;border-top:1px solid var(--line)">${c}</div>`).join('')}
            <div class="row" style="margin-top:8px"><input type="text" placeholder="Add a comment…" data-cin="${idx}"><button class="btn" data-csend="${idx}">Reply</button></div>
          </div>`;
        list.appendChild(card);
      });
      list.querySelectorAll('[data-like]').forEach((b) => (b.onclick = () => { const p = posts[+b.dataset.like]; p.liked = !p.liked; render(); }));
      list.querySelectorAll('[data-cmt]').forEach((b) => (b.onclick = () => { const p = posts[+b.dataset.cmt]; p.open = !p.open; render(); }));
      list.querySelectorAll('[data-csend]').forEach((b) => (b.onclick = () => {
        const inp = list.querySelector(`[data-cin="${b.dataset.csend}"]`);
        if (inp.value.trim()) { posts[+b.dataset.csend].comments.push(`You: ${inp.value.trim()}`); render(); }
      }));
    }
    composer.querySelector('#postBtn').onclick = () => {
      const inp = composer.querySelector('#feedText');
      if (!inp.value.trim()) return;
      posts.unshift({ who: 'You', color: '#ff6a1a', time: 'now', text: inp.value.trim(), grad: 'linear-gradient(130deg,#40260f,#c2410c)', likes: 0, comments: [] });
      inp.value = ''; render();
      setTimeout(() => { posts[0].likes = 3; render(); }, 2500);
    };
    render();
    return null;
  },
};

// ── Navigation ────────────────────────────────────────────────────────────────
export const navApp = {
  title: 'Navigation', sub: 'Turn-by-turn',
  render(body, api) {
    const places = [
      { name: 'Deadwood Circuit — Main Gate', km: 12.4, turn: 'Head north on Forest Rd, then left at the snags' },
      { name: 'Paddock & Service Park', km: 3.1, turn: 'Right at the crown roots junction' },
      { name: 'Riverside Fuel Station', km: 6.8, turn: 'Straight over the arch bridge, fuel on the left' },
      { name: 'Home Base', km: 21.9, turn: 'South on Valley Pass' },
    ];
    let dest = places[0], progress = 0, navTimer = null, navigating = false;
    body.innerHTML = `
      <div class="grid2">
        <div class="card"><canvas id="mapCv" style="width:100%;border-radius:12px"></canvas></div>
        <div>
          <div class="card"><h3>DESTINATION</h3><div id="destList"></div></div>
          <div class="card">
            <div class="row between"><span class="dim">REMAINING</span><b id="remKm" style="font-size:1.3em">${dest.km.toFixed(1)} km</b></div>
            <div class="row between"><span class="dim">ETA</span><b id="eta">—</b></div>
            <div class="specbar" style="margin:10px 0"><i id="navProg" style="width:0%"></i></div>
            <div id="instr" class="small" style="min-height:34px">Pick a destination, then start.</div>
            <div class="row" style="margin-top:10px"><button class="btn" id="startNav">Start navigation</button><button class="btn ghost" id="stopNav" disabled>End</button></div>
          </div>
        </div>
      </div>`;
    const cv = body.querySelector('#mapCv');
    const g = cv.getContext('2d');
    const W = cv.width = 520, H = cv.height = 400;
    // route polyline
    let route = [];
    function makeRoute() {
      route = [{ x: 60, y: 340 }];
      let x = 60, y = 340;
      for (let i = 0; i < 5; i++) {
        x += 62 + Math.random() * 30;
        y -= 34 + Math.random() * 44;
        route.push({ x, y: Math.max(46, y) });
      }
    }
    makeRoute();
    function draw() {
      g.fillStyle = '#12151b'; g.fillRect(0, 0, W, H);
      g.strokeStyle = '#232833'; g.lineWidth = 10;
      for (let i = 0; i < 9; i++) { g.beginPath(); g.moveTo(0, i * 52 + 10); g.lineTo(W, i * 52 + 4); g.stroke(); }
      for (let i = 0; i < 8; i++) { g.beginPath(); g.moveTo(i * 74 + 8, 0); g.lineTo(i * 74 + 20, H); g.stroke(); }
      g.strokeStyle = '#2e6b46'; g.lineWidth = 16;
      g.beginPath(); g.moveTo(0, 90); g.bezierCurveTo(160, 140, 300, 40, W, 120); g.stroke();
      // route
      g.strokeStyle = getComputedStyle(document.documentElement).getPropertyValue('--accent') || '#ff6a1a';
      g.lineWidth = 5; g.beginPath();
      route.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
      g.stroke();
      const totalSeg = route.length - 1;
      const ft = progress * totalSeg, si = Math.min(totalSeg - 1, Math.floor(ft)), fr = ft - si;
      const a = route[si], b = route[si + 1] || a;
      const cxp = a.x + (b.x - a.x) * fr, cyp = a.y + (b.y - a.y) * fr;
      g.fillStyle = '#fff'; g.beginPath(); g.arc(cxp, cyp, 9, 0, 7); g.fill();
      g.fillStyle = '#ff6a1a'; g.beginPath(); g.arc(cxp, cyp, 5.5, 0, 7); g.fill();
      const end = route[route.length - 1];
      g.fillStyle = '#ff4545'; g.beginPath(); g.arc(end.x, end.y, 8, 0, 7); g.fill();
      g.fillStyle = '#fff'; g.font = 'bold 11px system-ui'; g.fillText('⚑', end.x - 3, end.y + 4);
    }
    draw();
    const list = body.querySelector('#destList');
    function renderDest() {
      list.innerHTML = '';
      for (const p of places) {
        const r = document.createElement('div');
        r.className = 'listrow';
        r.innerHTML = `<div style="flex:1"><b>${p.name}</b><div class="dim small">${p.km} km away</div></div>${p === dest ? '<span class="chip">ROUTE</span>' : ''}`;
        r.style.cursor = 'pointer';
        r.onclick = () => { dest = p; progress = 0; makeRoute(); draw(); stop(); renderDest(); body.querySelector('#remKm').textContent = `${p.km.toFixed(1)} km`; body.querySelector('#instr').textContent = p.turn; };
        list.appendChild(r);
      }
    }
    function stop() {
      navigating = false;
      clearInterval(navTimer);
      body.querySelector('#startNav').disabled = false;
      body.querySelector('#stopNav').disabled = true;
    }
    renderDest();
    body.querySelector('#instr').textContent = dest.turn;
    body.querySelector('#startNav').onclick = () => {
      if (navigating) return;
      navigating = true;
      body.querySelector('#startNav').disabled = true;
      body.querySelector('#stopNav').disabled = false;
      let mins = Math.round(dest.km * 1.35);
      body.querySelector('#eta').textContent = `${mins} min`;
      navTimer = setInterval(() => {
        progress = Math.min(1, progress + 0.012);
        const rem = dest.km * (1 - progress);
        body.querySelector('#remKm').textContent = `${rem.toFixed(1)} km`;
        body.querySelector('#navProg').style.width = `${progress * 100}%`;
        body.querySelector('#eta').textContent = `${Math.max(0, Math.round(mins * (1 - progress)))} min`;
        body.querySelector('#instr').textContent = progress < 0.45 ? dest.turn : progress < 1 ? `Continue ${(rem).toFixed(1)} km — destination ahead` : 'You have arrived 🏁';
        draw();
        if (progress >= 1) { stop(); api.toast('Navigation: arrived'); }
      }, 120);
    };
    body.querySelector('#stopNav').onclick = stop;
    return () => stop();
  },
};

// ── Store mini-apps ───────────────────────────────────────────────────────────
export const weatherApp = {
  title: 'Track Weather', sub: 'Live circuit conditions',
  render(body) {
    const tracks = {
      'Deadwood Circuit': { now: 17, cond: 'Overcast, root dust', wind: 14 },
      'Riverside GP': { now: 23, cond: 'Sunny', wind: 6 },
      'Valley Pass Rally': { now: 9, cond: 'Light rain', wind: 22 },
    };
    body.innerHTML = `<div class="card"><h3>CIRCUIT</h3><div id="wSeg"></div></div><div id="wOut"></div>`;
    const render = (name) => {
      const t = tracks[name];
      const days = ['Today', 'Sat', 'Sun', 'Mon'].map((d, i) => {
        const temp = t.now + [0, 2, -1, 3][i];
        return `<div class="card" style="text-align:center"><div class="dim small">${d}</div><div style="font-size:1.7em">${i === 2 && name.includes('Valley') ? '🌧️' : i === 1 ? '⛅' : '☀️'}</div><b>${temp}°C</b><div class="dim small">${i === 2 ? 'rain pm' : 'dry'}</div></div>`;
      }).join('');
      body.querySelector('#wOut').innerHTML = `
        <div class="card"><div class="row between"><div><div style="font-size:2.6em;font-weight:800">${t.now}°C</div><div class="dim">${t.cond}</div></div>
        <div style="text-align:right"><div class="dim small">WIND</div><b>${t.wind} km/h</b><div class="dim small" style="margin-top:6px">GRIP INDEX</div><b>${name.includes('Valley') ? '0.82 (wet)' : '1.04'}</b></div></div></div>
        <div class="grid3" style="grid-template-columns:repeat(4,1fr)">${days}</div>
        <div class="small dim">Grip index feeds the Configurator's Offroad preset suggestion. (Simulated data in this prototype.)</div>`;
    };
    const segWrap = body.querySelector('#wSeg');
    const mk = (names, cur) => {
      segWrap.innerHTML = '';
      const seg = document.createElement('div'); seg.className = 'seg';
      for (const n of names) {
        const b = document.createElement('button');
        b.textContent = n.split(' ')[0];
        if (n === cur) b.className = 'on';
        b.onclick = () => { render(n); mk(names, n); };
        seg.appendChild(b);
      }
      segWrap.appendChild(seg);
    };
    mk(Object.keys(tracks), 'Deadwood Circuit');
    render('Deadwood Circuit');
    return null;
  },
};

export const obdApp = {
  title: 'OBD Diagnostics', sub: 'Live vehicle telemetry',
  render(body) {
    body.innerHTML = `
      <div class="grid3" id="gauges"></div>
      <div class="card"><h3>FAULT CODES</h3><div id="faults"><span class="chip green">✓ NO ACTIVE FAULTS</span></div>
      <div class="row" style="margin-top:12px"><button class="btn ghost" id="scanBtn">Run scan</button></div></div>`;
    const gauges = body.querySelector('#gauges');
    const defs = [
      ['RPM', () => Math.round(880 + Math.sin(Date.now() / 900) * 120 + Math.random() * 40), 'rpm'],
      ['COOLANT', () => (91 + Math.sin(Date.now() / 5000) * 3).toFixed(0), '°C'],
      ['OIL PRESS.', () => (3.9 + Math.sin(Date.now() / 3000) * 0.3).toFixed(1), 'bar'],
      ['BOOST', () => (0.8 + Math.abs(Math.sin(Date.now() / 1400)) * 0.7).toFixed(2), 'bar'],
      ['VOLTAGE', () => (14.1 + Math.sin(Date.now() / 4000) * 0.15).toFixed(1), 'V'],
      ['THROTTLE', () => Math.round(12 + Math.abs(Math.sin(Date.now() / 1100)) * 30), '%'],
    ];
    const draw = () => {
      gauges.innerHTML = defs.map(([n, f, u]) => `<div class="card" style="text-align:center"><div class="dim small">${n}</div><div style="font-size:1.6em;font-weight:700">${f()}<span class="small dim"> ${u}</span></div></div>`).join('');
    };
    draw();
    const iv = setInterval(draw, 450);
    body.querySelector('#scanBtn').onclick = (e) => {
      e.target.disabled = true; e.target.textContent = 'Scanning…';
      setTimeout(() => {
        body.querySelector('#faults').innerHTML = '<span class="chip green">✓ SCAN COMPLETE — NO ACTIVE FAULTS</span><div class="small dim" style="margin-top:6px">Stored history: P0420 (cleared 3 weeks ago)</div>';
        e.target.disabled = false; e.target.textContent = 'Run scan';
      }, 1400);
    };
    return () => clearInterval(iv);
  },
};

export const dashcamApp = {
  title: 'Dashcam', sub: 'Forward recorder',
  render(body) {
    body.innerHTML = `
      <div class="card"><canvas id="dcCv" style="width:100%;border-radius:12px;background:#181a20"></canvas>
      <div class="row between" style="margin-top:10px"><span id="dcState" class="small dim">● STANDBY</span><span class="small dim" id="dcClock"></span></div>
      <div class="row" style="margin-top:8px"><button class="btn" id="recBtn">● Start recording</button><button class="btn ghost" id="snapBtn">Snapshot</button></div></div>
      <div class="card"><h3>CLIPS</h3><div id="clips"><span class="dim small">No clips yet this session.</span></div></div>`;
    const cv = body.querySelector('#dcCv');
    const g = cv.getContext('2d');
    const W = cv.width = 640, H = cv.height = 300;
    let rec = false, recStart = 0, raf = 0, t0 = performance.now();
    const clips = [];
    function frame(now) {
      raf = requestAnimationFrame(frame);
      const t = (now - t0) / 1000;
      g.fillStyle = '#181a20'; g.fillRect(0, 0, W, H);
      g.fillStyle = '#232830'; g.fillRect(0, 0, W, H * 0.45);
      // road perspective
      const off = (t * 130) % 60;
      g.fillStyle = '#2e333d';
      g.beginPath(); g.moveTo(W * 0.42, H * 0.45); g.lineTo(W * 0.58, H * 0.45); g.lineTo(W * 0.95, H); g.lineTo(W * 0.05, H); g.closePath(); g.fill();
      g.strokeStyle = '#c8ccd4'; g.lineWidth = 4; g.setLineDash([26, 34]); g.lineDashOffset = -off;
      g.beginPath(); g.moveTo(W / 2, H * 0.46); g.lineTo(W / 2, H); g.stroke(); g.setLineDash([]);
      // passing dead trees
      for (let i = 0; i < 4; i++) {
        const p = ((t * 0.22 + i * 0.27) % 1);
        const x = W / 2 + (i % 2 ? 1 : -1) * (30 + p * 300);
        const y = H * 0.45 + p * H * 0.5, s = 8 + p * 60;
        g.strokeStyle = '#4a4238'; g.lineWidth = 3 + p * 5;
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + 4, y - s); g.moveTo(x + 2, y - s * 0.6); g.lineTo(x - s * 0.3, y - s * 0.9); g.stroke();
      }
      g.fillStyle = '#fff'; g.font = '13px monospace';
      g.fillText(new Date().toLocaleTimeString(), 14, 24);
      if (rec) {
        g.fillStyle = '#ff4545'; g.beginPath(); g.arc(W - 60, 22, 6, 0, 7); g.fill();
        g.fillText(`REC ${((now - recStart) / 1000).toFixed(0)}s`, W - 105, 38);
      }
    }
    raf = requestAnimationFrame(frame);
    body.querySelector('#recBtn').onclick = (e) => {
      rec = !rec;
      if (rec) { recStart = performance.now(); e.target.textContent = '■ Stop & save'; body.querySelector('#dcState').innerHTML = '<span class="rec">● RECORDING</span>'; }
      else {
        e.target.textContent = '● Start recording';
        body.querySelector('#dcState').textContent = '● STANDBY';
        clips.unshift(`Clip ${clips.length + 1} — ${new Date().toLocaleTimeString()} — Deadwood sector`);
        body.querySelector('#clips').innerHTML = clips.map((c) => `<div class="listrow">🎞️ <span>${c}</span></div>`).join('');
      }
    };
    body.querySelector('#snapBtn').onclick = () => {
      clips.unshift(`Snapshot — ${new Date().toLocaleTimeString()}`);
      body.querySelector('#clips').innerHTML = clips.map((c) => `<div class="listrow">🖼️ <span>${c}</span></div>`).join('');
    };
    return () => cancelAnimationFrame(raf);
  },
};

export const apps2 = { games: gamesApp, store: storeApp, feed: feedApp, nav: navApp };
export const storeApps = { weather: weatherApp, obd: obdApp, dashcam: dashcamApp, conecrusher: gamesApp };
