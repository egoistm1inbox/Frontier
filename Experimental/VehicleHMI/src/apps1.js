// apps1.js — vehicle apps: Configurator, Paint, Audio (engine sound), Radio (comms).
import { S, emit, vehicleSpecs } from './store.js';
import { createCarView } from './carview.js';

function seg(options, current, onPick) {
  const wrap = document.createElement('div');
  wrap.className = 'seg';
  for (const o of options) {
    const b = document.createElement('button');
    b.textContent = o;
    if (o === current) b.className = 'on';
    b.onclick = () => { onPick(o); };
    wrap.appendChild(b);
  }
  return wrap;
}
function labeled(label, control) {
  const d = document.createElement('div');
  d.style.margin = '12px 0';
  d.innerHTML = `<div class="small dim" style="margin-bottom:6px; letter-spacing:.08em">${label}</div>`;
  d.appendChild(control);
  return d;
}
function slider(min, max, val, fmt, onInput) {
  const wrap = document.createElement('div');
  const r = document.createElement('input');
  r.type = 'range'; r.min = min; r.max = max; r.value = val;
  const out = document.createElement('div');
  out.className = 'small'; out.style.marginTop = '4px';
  out.textContent = fmt(val);
  r.oninput = () => { out.textContent = fmt(+r.value); onInput(+r.value); };
  wrap.append(r, out);
  return wrap;
}
function carCanvas() {
  const c = document.createElement('canvas');
  c.className = 'view3d';
  return c;
}
function syncView(view) {
  view.set({ paint: S.paint.color, roof: S.paint.roof, finish: S.paint.finish, suspensionMm: S.config.suspensionHeight });
}

// ── Configurator ──────────────────────────────────────────────────────────────
export const configuratorApp = {
  title: 'Car Configurator', sub: 'Vehicle setup · drivetrain · suspension · gearbox',
  render(body, api) {
    const canvas = carCanvas();
    const view = createCarView(canvas);
    syncView(view); view.start();

    const specsEl = document.createElement('div');
    const paintSummary = document.createElement('div');
    function refreshSpecs() {
      const sp = vehicleSpecs();
      specsEl.innerHTML = `
        <div class="grid3">
          <div><div class="dim small">POWER</div><div style="font-size:1.5em;font-weight:700">${sp.power} hp</div></div>
          <div><div class="dim small">0–100 KM/H</div><div style="font-size:1.5em;font-weight:700">${sp.zeroToHundred.toFixed(1)} s</div></div>
          <div><div class="dim small">TOP SPEED</div><div style="font-size:1.5em;font-weight:700">${sp.topSpeed} km/h</div></div>
        </div>
        <div style="margin-top:12px">
          <div class="row between small dim"><span>Weight distribution F/R</span><span>${sp.distribution[0]} / ${sp.distribution[1]}</span></div>
          <div class="specbar"><i style="width:${sp.distribution[0]}%"></i></div>
          <div class="row between small dim" style="margin-top:8px"><span>Ground clearance</span><span>${sp.groundClearance} mm</span></div>
          <div class="row between small dim"><span>Mass</span><span>${sp.weight} kg</span></div>
        </div>`;
      paintSummary.innerHTML = `<span class="swatch" style="display:inline-block;width:20px;height:20px;border-radius:6px;background:${S.paint.color};vertical-align:-4px"></span>
        ${S.paint.finish} · roof ${S.paint.roof} <span class="dim">— change in Paint</span>`;
    }

    const left = document.createElement('div');
    left.appendChild(canvas);
    const specCard = document.createElement('div');
    specCard.className = 'card'; specCard.style.marginTop = '14px';
    specCard.innerHTML = '<h3>LIVE SPECIFICATION</h3>';
    specCard.append(specsEl);
    const paintCard = document.createElement('div');
    paintCard.className = 'card';
    paintCard.innerHTML = '<h3>PAINT</h3>';
    paintCard.append(paintSummary);
    const paintBtn = document.createElement('button');
    paintBtn.className = 'btn ghost'; paintBtn.textContent = 'Open Paint';
    paintBtn.style.marginTop = '8px';
    paintBtn.onclick = () => api.open('paint');
    paintCard.append(paintBtn);
    left.append(specCard, paintCard);

    const right = document.createElement('div');
    const card = document.createElement('div');
    card.className = 'card';
    card.innerHTML = '<h3>SETUP</h3>';
    const rerender = () => { emit(); refreshSpecs(); syncView(view); build(); };
    function build() {
      card.querySelectorAll('.ctl').forEach((e) => e.remove());
      const add = (el) => { el.classList.add('ctl'); card.appendChild(el); };
      add(labeled('DRIVETRAIN', seg(['FWD', 'RWD', 'AWD'], S.config.drivetrain, (v) => { S.config.drivetrain = v; rerender(); })));
      add(labeled('GEARBOX', seg(['Automatic', 'Manual'], S.config.transmission, (v) => { S.config.transmission = v; rerender(); })));
      add(labeled('GEARS', seg(['6', '7', '8', '9', '10'], String(S.config.gears), (v) => { S.config.gears = +v; rerender(); })));
      add(labeled('RIDE MODE', seg(['Comfort', 'Sport', 'Track', 'Offroad'], S.config.rideMode, (v) => { S.config.rideMode = v; rerender(); })));
      add(labeled('SUSPENSION HEIGHT', slider(-30, 40, S.config.suspensionHeight, (v) => `${v > 0 ? '+' : ''}${v} mm`, (v) => { S.config.suspensionHeight = v; emit(); syncView(view); refreshSpecs(); })));
      add(labeled('SUSPENSION STIFFNESS', slider(0, 100, S.config.suspensionStiffness, (v) => `${v}%`, (v) => { S.config.suspensionStiffness = v; emit(); })));
      const diffRow = document.createElement('div');
      diffRow.className = 'row between ctl';
      diffRow.innerHTML = `<span>Diff lock <span class="dim small">(off-road traction)</span></span>`;
      const sw = document.createElement('label');
      sw.className = 'switch';
      sw.innerHTML = `<input type="checkbox" ${S.config.diffLock ? 'checked' : ''}><i></i>`;
      sw.querySelector('input').onchange = (e) => { S.config.diffLock = e.target.checked; emit(); api.toast(e.target.checked ? 'Differential locked' : 'Differential open'); };
      diffRow.appendChild(sw);
      add(diffRow);
      const presets = document.createElement('div');
      presets.className = 'row ctl'; presets.style.marginTop = '14px'; presets.style.flexWrap = 'wrap';
      for (const [name, cfg] of Object.entries({
        'Street': { drivetrain: 'FWD', transmission: 'Automatic', gears: 7, suspensionHeight: -10, suspensionStiffness: 40, rideMode: 'Comfort' },
        'Offroad': { drivetrain: 'AWD', transmission: 'Automatic', gears: 8, suspensionHeight: 35, suspensionStiffness: 35, rideMode: 'Offroad' },
        'Drift': { drivetrain: 'RWD', transmission: 'Manual', gears: 6, suspensionHeight: -25, suspensionStiffness: 85, rideMode: 'Track' },
      })) {
        const b = document.createElement('button');
        b.className = 'btn ghost'; b.textContent = name + ' preset';
        b.onclick = () => { Object.assign(S.config, cfg); rerender(); api.toast(`${name} preset applied`); };
        presets.appendChild(b);
      }
      add(presets);
    }
    build(); refreshSpecs();
    right.appendChild(card);

    const grid = document.createElement('div');
    grid.className = 'grid2';
    grid.append(left, right);
    body.appendChild(grid);
    return () => view.stop();
  },
};

// ── Paint (vehicle paint) ─────────────────────────────────────────────────────
const PAINTS = ['#c2410c', '#b91c1c', '#1d4ed8', '#0e7490', '#15803d', '#a16207', '#e5e7eb', '#17181c', '#7c3aed', '#db2777', '#f59e0b', '#475569'];
const ROOFS = ['#17181c', '#e5e7eb', '#0a0a0a', '#7f1d1d', '#1e3a5f'];
export const paintApp = {
  title: 'Paint', sub: 'Vehicle paint studio',
  render(body, api) {
    const canvas = carCanvas();
    const view = createCarView(canvas);
    syncView(view); view.start();

    const wrap = document.createElement('div');
    const mk = (title, colors, key) => {
      const card = document.createElement('div');
      card.className = 'card';
      card.innerHTML = `<h3>${title}</h3>`;
      const rowEl = document.createElement('div');
      rowEl.className = 'row'; rowEl.style.flexWrap = 'wrap';
      for (const col of colors) {
        const sw = document.createElement('button');
        sw.className = 'swatch' + (S.paint[key] === col ? ' on' : '');
        sw.style.background = col;
        sw.onclick = () => { S.paint[key] = col; emit(); syncView(view); renderAll(); };
        rowEl.appendChild(sw);
      }
      const custom = document.createElement('input');
      custom.type = 'color'; custom.value = S.paint[key];
      custom.style.cssText = 'width:52px;height:44px;padding:2px;cursor:pointer';
      custom.oninput = () => { S.paint[key] = custom.value; emit(); syncView(view); renderAll(false); };
      rowEl.appendChild(custom);
      card.appendChild(rowEl);
      wrap.appendChild(card);
      return card;
    };
    let cards = [];
    function renderAll(rebuild = true) {
      if (!rebuild) return;
      wrap.innerHTML = ''; cards = [];
      cards.push(mk('BODY COLOUR', PAINTS, 'color'));
      cards.push(mk('ROOF / TWO-TONE', ROOFS, 'roof'));
      const fin = document.createElement('div');
      fin.className = 'card';
      fin.innerHTML = '<h3>FINISH</h3>';
      fin.appendChild(seg(['Gloss', 'Satin', 'Matte', 'Metallic'], S.paint.finish, (v) => { S.paint.finish = v; emit(); syncView(view); renderAll(); }));
      const note = document.createElement('div');
      note.className = 'small dim'; note.style.marginTop = '8px';
      note.textContent = 'Finish changes clearcoat specular response in the realtime preview.';
      fin.appendChild(note);
      wrap.appendChild(fin);
    }
    renderAll();
    const grid = document.createElement('div');
    grid.className = 'grid2';
    const left = document.createElement('div');
    left.appendChild(canvas);
    grid.append(left, wrap);
    body.appendChild(grid);
    return () => view.stop();
  },
};

// ── Audio (vehicle sound — engine synth, NOT music) ───────────────────────────
class EngineSynth {
  constructor() { this.ctx = null; }
  ensure() {
    if (this.ctx) return;
    const ctx = this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    this.gain = ctx.createGain(); this.gain.gain.value = 0;
    this.filter = ctx.createBiquadFilter(); this.filter.type = 'lowpass'; this.filter.frequency.value = 700; this.filter.Q.value = 2;
    this.osc1 = ctx.createOscillator(); this.osc1.type = 'sawtooth';
    this.osc2 = ctx.createOscillator(); this.osc2.type = 'square';
    const g2 = ctx.createGain(); g2.gain.value = 0.4;
    // exhaust noise
    const len = ctx.sampleRate * 1;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1;
    this.noise = ctx.createBufferSource(); this.noise.buffer = buf; this.noise.loop = true;
    this.noiseGain = ctx.createGain(); this.noiseGain.gain.value = 0.05;
    this.osc1.connect(this.filter); this.osc2.connect(g2); g2.connect(this.filter);
    this.noise.connect(this.noiseGain); this.noiseGain.connect(this.filter);
    this.filter.connect(this.gain); this.gain.connect(ctx.destination);
    this.osc1.start(); this.osc2.start(); this.noise.start();
  }
  set(rpm, exhaust, volume, running) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const f = 42 + (rpm / 7200) * 305;
    this.osc1.frequency.setTargetAtTime(f, t, 0.03);
    this.osc2.frequency.setTargetAtTime(f * 0.5 + 1.5, t, 0.03);
    this.filter.frequency.setTargetAtTime(exhaust === 'Track' ? 900 + rpm * 0.55 : exhaust === 'Sport' ? 650 + rpm * 0.38 : 420 + rpm * 0.22, t, 0.05);
    this.noiseGain.gain.setTargetAtTime(exhaust === 'Stock' ? 0.015 : 0.05 + rpm / 7200 * 0.05, t, 0.05);
    this.gain.gain.setTargetAtTime(running ? (volume / 100) * 0.22 : 0, t, 0.06);
  }
}
export const audioApp = {
  title: 'Audio', sub: 'Vehicle sound · engine & exhaust (not music)',
  render(body, api) {
    const synth = new EngineSynth();
    let running = false, rpm = 900, revAnim = 0;
    body.innerHTML = `
      <div class="card" style="text-align:center">
        <div class="dim small" style="letter-spacing:.15em">ENGINE SPEED</div>
        <div id="rpmBig" style="font-size:4em;font-weight:800;line-height:1">900</div>
        <div class="dim">rpm · redline 7,200</div>
        <div class="specbar" style="margin-top:10px"><i id="rpmBar" style="width:12%"></i></div>
      </div>
      <div class="card">
        <div class="row" style="flex-wrap:wrap">
          <button class="btn" id="engBtn">▶ Start engine</button>
          <button class="btn ghost" id="revBtn">Rev it</button>
        </div>
        <div id="rpmCtl"></div>
        <div id="exCtl"></div>
        <div id="volCtl"></div>
        <div class="small dim">Sound is synthesized live (WebAudio): two detuned oscillators + exhaust noise through a low-pass whose cutoff follows RPM and exhaust mode. In the C++ port this maps to the vehicle audio synth fed by the solver's engine speed.</div>
      </div>`;
    const rpmBig = body.querySelector('#rpmBig'), rpmBar = body.querySelector('#rpmBar');
    const apply = () => { synth.set(rpm, S.audio.exhaust, S.audio.volume, running); rpmBig.textContent = Math.round(rpm); rpmBar.style.width = `${rpm / 72}%`; rpmBig.style.color = rpm > 6400 ? '#ff4545' : ''; };
    body.querySelector('#rpmCtl').appendChild(labeled('THROTTLE (RPM)', slider(800, 7200, rpm, (v) => `${Math.round(v)} rpm`, (v) => { rpm = v; apply(); })));
    body.querySelector('#exCtl').appendChild(labeled('EXHAUST', seg(['Stock', 'Sport', 'Track'], S.audio.exhaust, (v) => { S.audio.exhaust = v; emit(); apply(); api.renderApp('audio'); })));
    body.querySelector('#volCtl').appendChild(labeled('VOLUME', slider(0, 100, S.audio.volume, (v) => `${v}%`, (v) => { S.audio.volume = v; emit(); apply(); })));
    body.querySelector('#engBtn').onclick = (e) => {
      synth.ensure(); synth.ctx.resume();
      running = !running;
      e.target.textContent = running ? '■ Stop engine' : '▶ Start engine';
      if (running && rpm < 850) rpm = 900;
      apply();
      api.toast(running ? 'Engine started' : 'Engine off');
    };
    body.querySelector('#revBtn').onclick = () => {
      if (!running) { api.toast('Start the engine first'); return; }
      cancelAnimationFrame(revAnim);
      const t0 = performance.now();
      const step = () => {
        const t = (performance.now() - t0) / 1000;
        rpm = t < 0.7 ? 900 + (6600 - 900) * (t / 0.7) : Math.max(900, 6600 - (t - 0.7) * 5200);
        apply();
        if (t < 2.0) revAnim = requestAnimationFrame(step);
      };
      step();
    };
    apply();
    return () => { cancelAnimationFrame(revAnim); if (synth.ctx) synth.set(0, 'Stock', 0, false); };
  },
};

// ── Radio (player comms — NOT broadcast radio) ────────────────────────────────
const PLAYERS = [
  { name: 'NovaRacer', color: '#e05252', status: 'In lobby' },
  { name: 'TurboT', color: '#e8a33d', status: 'In lobby' },
  { name: 'DriftQueen', color: '#9b59d0', status: 'Ready' },
  { name: 'ApexHunter', color: '#3d9be8', status: 'Ready' },
  { name: 'GhostLine', color: '#43d17c', status: 'Away' },
  { name: 'You', color: '#ff6a1a', status: 'Ready', you: true },
];
const COMMS_LINES = [
  'Copy that, holding position at the gate.',
  'Two minutes to match start, check your setups.',
  'DriftQueen, your rear tyres look cooked from here.',
  'Proximity check — who is near sector 2?',
  'GG last run. Same lobby again?',
  'Comms check, one two.',
  'Watch the Deadwood roots mid-sector, they are nasty today.',
];
export const radioApp = {
  title: 'Radio', sub: 'Player comms · push-to-talk',
  render(body, api) {
    let channel = 'Lobby';
    let voice = false;
    body.innerHTML = `
      <div class="grid2">
        <div>
          <div class="card"><h3>CHANNEL</h3><div id="chSeg"></div>
            <div style="text-align:center;margin:26px 0 8px">
              <button class="ptt" id="pttBtn" aria-label="Push to talk"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="2.8" width="6" height="11" rx="3"/><path d="M5.5 11.3a6.5 6.5 0 0 0 13 0M12 17.8V21M8.5 21h7"/></svg></button>
              <div class="small dim" style="margin-top:8px">Hold to talk (or hold <span class="kbd">T</span>)</div>
              <div id="pttState" class="small" style="height:18px"></div>
            </div>
            <div class="row"><input type="text" id="commsText" placeholder="Type a transmission…"><button class="btn" id="sendBtn">Send</button></div>
            <label class="row small" style="margin-top:10px"><span class="switch"><input type="checkbox" id="voiceTgl"><i></i></span> Speak incoming messages (voice)</label>
          </div>
          <div class="card"><h3>PLAYERS</h3><div id="plist"></div></div>
        </div>
        <div class="card"><h3>TRANSCRIPT · <span id="chName">LOBBY</span></h3><div id="log" style="min-height:340px"></div></div>
      </div>`;
    const log = body.querySelector('#log');
    const addMsg = (who, text, you = false) => {
      const p = PLAYERS.find((x) => x.name === who) || PLAYERS[0];
      const d = document.createElement('div');
      d.className = 'listrow';
      d.innerHTML = `<div class="avatar" style="background:${p.color}">${who.slice(0, 2).toUpperCase()}</div>
        <div style="flex:1"><b>${who}</b> <span class="dim small">${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
        <div>${text}</div></div>`;
      if (you) d.style.background = 'var(--accent-soft)';
      d.style.borderRadius = '10px';
      log.prepend(d);
      if (voice && !you && 'speechSynthesis' in window) {
        const u = new SpeechSynthesisUtterance(`${who} says: ${text}`);
        u.rate = 1.05; speechSynthesis.speak(u);
      }
    };
    const plist = body.querySelector('#plist');
    const renderPlayers = (speaking = '') => {
      plist.innerHTML = '';
      for (const p of PLAYERS) {
        const r = document.createElement('div');
        r.className = 'listrow';
        r.innerHTML = `<div class="avatar" style="background:${p.color}">${p.name.slice(0, 2).toUpperCase()}</div>
          <div style="flex:1"><b>${p.name}</b>${p.you ? ' <span class="chip">YOU</span>' : ''}<div class="dim small">${p.status}</div></div>
          ${speaking === p.name ? '<span class="rec">● LIVE</span>' : `<span class="dot" style="background:${p.status === 'Away' ? '#666' : '#43d17c'}"></span>`}`;
        plist.appendChild(r);
      }
    };
    renderPlayers();
    body.querySelector('#chSeg').appendChild(seg(['Lobby', 'Team', 'Proximity'], channel, (v) => {
      channel = v; body.querySelector('#chName').textContent = v.toUpperCase();
      addMsg('System', `Switched to ${v} channel.`);
    }));
    const pttState = body.querySelector('#pttState');
    const send = () => {
      const inp = body.querySelector('#commsText');
      const text = inp.value.trim();
      if (!text) return;
      addMsg('You', text, true);
      inp.value = '';
      setTimeout(() => {
        const others = PLAYERS.filter((p) => !p.you && p.status !== 'Away');
        const p = others[Math.floor(Math.random() * others.length)];
        addMsg(p.name, ['Copy.', 'Roger that.', 'Solid copy, see you at the start.', 'On it.'][Math.floor(Math.random() * 4)]);
      }, 900 + Math.random() * 800);
    };
    body.querySelector('#sendBtn').onclick = send;
    body.querySelector('#commsText').onkeydown = (e) => { if (e.key === 'Enter') send(); };
    const pttBtn = body.querySelector('#pttBtn');
    const pttOn = () => { pttBtn.classList.add('live'); pttState.innerHTML = '<span class="rec">● TRANSMITTING</span>'; renderPlayers('You'); };
    const pttOff = () => {
      if (!pttBtn.classList.contains('live')) return;
      pttBtn.classList.remove('live'); pttState.textContent = '';
      renderPlayers();
      addMsg('You', '(push-to-talk) Checking in — ready when you are.', true);
    };
    pttBtn.onmousedown = pttOn; pttBtn.onmouseup = pttOff; pttBtn.onmouseleave = pttOff;
    pttBtn.ontouchstart = (e) => { e.preventDefault(); pttOn(); };
    pttBtn.ontouchend = pttOff;
    const keyH = (e) => { if (e.code === 'KeyT') (e.type === 'keydown' ? pttOn : pttOff)(); };
    window.addEventListener('keydown', keyH); window.addEventListener('keyup', keyH);
    body.querySelector('#voiceTgl').onchange = (e) => { voice = e.target.checked; if (!voice && 'speechSynthesis' in window) speechSynthesis.cancel(); };
    addMsg('System', 'Connected to Lobby channel. 6 players online.');
    const incoming = setInterval(() => {
      const others = PLAYERS.filter((p) => !p.you && p.status !== 'Away');
      const p = others[Math.floor(Math.random() * others.length)];
      renderPlayers(p.name);
      addMsg(p.name, COMMS_LINES[Math.floor(Math.random() * COMMS_LINES.length)]);
      setTimeout(() => renderPlayers(), 2200);
    }, 14000);
    return () => { clearInterval(incoming); window.removeEventListener('keydown', keyH); window.removeEventListener('keyup', keyH); if ('speechSynthesis' in window) speechSynthesis.cancel(); };
  },
};

export const apps1 = { configurator: configuratorApp, paint: paintApp, audio: audioApp, radio: radioApp };
