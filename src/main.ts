import { createScene } from './render/scene';

const buildEl = document.getElementById('build') as HTMLInputElement;
const ruinEl = document.getElementById('ruin') as HTMLInputElement;
const nightEl = document.getElementById('night') as HTMLInputElement;
const playBtn = document.getElementById('play') as HTMLButtonElement;
const stateBtn = document.getElementById('state') as HTMLButtonElement;
const stats = document.getElementById('stats') as HTMLElement;

const sc = createScene(document.getElementById('app') as HTMLElement);

let tris = 0;
for (const [, geo] of sc.geos) tris += geo.getAttribute('position').count / 3;

let playing = true;
let t = 0;
let ruined = false;

function setPlaying(v: boolean) {
  playing = v;
  playBtn.textContent = v ? 'Pause' : 'Play';
  playBtn.classList.toggle('on', v);
}

function sync() {
  const build = Number(buildEl.value);
  const ruin = Number(ruinEl.value);
  const night = Number(nightEl.value);
  sc.apply({ progress: build, ruin, night });
  stats.textContent = `build ${build.toFixed(3)}  ·  ruin ${ruin.toFixed(2)}  ·  ${Math.round(tris).toLocaleString()} tris`;
}

playBtn.addEventListener('click', () => setPlaying(!playing));

stateBtn.addEventListener('click', () => {
  ruined = !ruined;
  stateBtn.textContent = ruined ? 'Construction' : 'Apocalypse';
  stateBtn.classList.toggle('on', ruined);
  setPlaying(false);
  buildEl.value = '1';
  ruinEl.value = ruined ? '1' : '0';
  sync();
});

for (const el of [buildEl, ruinEl, nightEl]) {
  el.addEventListener('input', () => {
    if (el !== nightEl) setPlaying(false);
    if (el === ruinEl) {
      ruined = Number(ruinEl.value) > 0.5;
      stateBtn.textContent = ruined ? 'Construction' : 'Apocalypse';
      stateBtn.classList.toggle('on', ruined);
    }
    sync();
  });
}

const VIEWS: Record<string, [[number, number, number], [number, number, number]]> = {
  overview: [[162, 84, 154], [0, 66, 0]],
  scaffold: [[46, 17, 40], [0, 15, 13]],
  facade: [[20, 42, 22], [0, 40, 13]],
  crane: [[44, 150, 66], [-14, 149, 12]],
  ground: [[42, 8, 46], [0, 5, 10]],
  corner: [[30, 33, 28], [14, 30, 12]],
  pipe: [[36, 22, 36], [16.4, 14, 14.4]],
  pour: [[46, 152, 42], [0, 128, 2]],
};

document.querySelectorAll<HTMLButtonElement>('#hud button[data-view]').forEach((b) => {
  b.addEventListener('click', () => {
    document.querySelectorAll('#hud button[data-view]').forEach((x) => x.classList.remove('on'));
    b.classList.add('on');
    const v = VIEWS[b.dataset.view ?? 'overview'];
    sc.flyTo(v[0], v[1]);
  });
});

// auto-play the construction once on load
function loop() {
  if (playing) {
    t = Math.min(1, t + 0.0038);
    buildEl.value = String(t);
    if (t >= 1) setPlaying(false);
    sync();
  }
  requestAnimationFrame(loop);
}

buildEl.value = '0';
sync();
requestAnimationFrame(loop);
