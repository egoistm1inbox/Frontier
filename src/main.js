import './style.css';
import { Viewer } from './scene/viewer.js';
import { randomSeed } from './core/naming.js';

const $ = (id) => document.getElementById(id);

const EXAMPLES = [
  'lumen-atrium-2048',
  'basalt-reading-7315',
  'cedar-lattice-1180',
  'coral-stair-9264',
  'umber-vault-3306',
  'quartz-terrace-5541',
];

const CLOCKS = [
  [0, 0],
  [0.15, 6.2],
  [0.32, 9.4],
  [0.5, 12.8],
  [0.68, 17.6],
  [0.82, 19.6],
  [0.9, 21.3],
  [1, 24],
];

function clockLabel(t) {
  const q = Math.min(0.9999, Math.max(0, t));
  let i = 0;
  while (i < CLOCKS.length - 2 && q > CLOCKS[i + 1][0]) i++;
  const [t0, c0] = CLOCKS[i];
  const [t1, c1] = CLOCKS[i + 1];
  const hour = c0 + ((c1 - c0) * (q - t0)) / (t1 - t0);
  const h = Math.floor(hour) % 24;
  const m = Math.floor((hour - Math.floor(hour)) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function fmt(n) {
  return typeof n === 'number' ? n.toLocaleString('en-US') : '—';
}

function initialSeed() {
  const params = new URLSearchParams(location.search);
  const s = params.get('seed');
  return s && s.trim() ? s.trim() : randomSeed();
}

function boot() {
  const canvas = $('scene');
  let viewer;
  try {
    viewer = new Viewer(canvas);
  } catch (err) {
    console.error(err);
    const box = document.createElement('div');
    box.className = 'webgl-error';
    box.innerHTML =
      '<div><b>WebGL is unavailable</b>This browser could not start a 3D context. Try a recent Chrome, Safari, Firefox or Edge with hardware acceleration enabled.</div>';
    document.body.appendChild(box);
    return;
  }

  // ---------------------------------------------------------------- loading
  let loaderTimer = null;
  let loaderShownAt = 0;
  function showLoader(seed) {
    $('loaderSeed').textContent = seed;
    $('loader').classList.remove('is-hidden');
    $('loader').setAttribute('aria-hidden', 'false');
    loaderShownAt = performance.now();
    clearTimeout(loaderTimer);
  }
  function hideLoader() {
    // keep the loader up long enough to read, even on fast machines
    const wait = Math.max(0, 420 - (performance.now() - loaderShownAt));
    clearTimeout(loaderTimer);
    loaderTimer = setTimeout(() => {
      $('loader').classList.add('is-hidden');
      $('loader').setAttribute('aria-hidden', 'true');
    }, wait);
  }

  let toastTimer = null;
  function toast(msg) {
    const el = $('toast');
    el.textContent = msg;
    el.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('is-visible'), 2200);
  }

  // ---------------------------------------------------------------- stats UI
  function renderStats(s) {
    $('cardCode').textContent = s.code;
    $('cardSeed').textContent = s.seed;
    $('cardName').textContent = s.name;
    $('cardType').textContent = `${s.typology} · ${s.focus}`;
    $('statFloors').textContent = s.floors;
    $('statGfa').textContent = `${fmt(s.gfa)} m²`;
    $('statVolumes').textContent = fmt(s.volumes);
    $('statShelf').textContent = `${fmt(s.shelfMetres)} m`;
    $('statAtrium').textContent = `${fmt(s.atriumArea)} m²`;
    $('statBays').textContent = `${s.width} × ${s.depth} m`;
    $('metaFacade').textContent = `${s.facade} · ${s.bays} bays`;
    $('metaRoof').textContent = s.roof;
    $('metaStair').textContent = `${s.stair} spiral · ${s.atriumBays} void`;
    $('triCount').textContent = `${(s.triangles / 1000).toFixed(0)}k tris`;
    document.title = `${s.name} — ATLAS`;

    const palette = s.palette;
    const row = $('paletteRow');
    row.innerHTML = '';
    for (const c of [palette.concrete, palette.wood, palette.accent, palette.metal, palette.foliage, palette.glass]) {
      const sw = document.createElement('span');
      sw.style.background = c;
      sw.title = c;
      row.appendChild(sw);
    }
  }

  function setActiveView(name) {
    for (const btn of $('views').querySelectorAll('button')) {
      btn.classList.toggle('is-active', btn.dataset.view === name);
    }
  }

  function syncChips(seed) {
    for (const chip of $('chips').querySelectorAll('.chip')) {
      chip.classList.toggle('is-active', chip.dataset.seed === seed);
    }
  }

  // ---------------------------------------------------------------- generate
  let generating = false;

  function generate(rawSeed, opts = {}) {
    if (generating) return;
    const seed = (rawSeed || '').trim() || randomSeed();
    $('seedInput').value = seed;
    generating = true;
    showLoader(seed);

    // let the browser paint the loader before we block on geometry
    requestAnimationFrame(() => {
      setTimeout(() => {
        try {
          viewer.load(seed);
          const stats = viewer.library.stats();
          renderStats(stats);
          setActiveView('exterior');
          setCutaway(false);
          syncChips(seed);
          if (opts.url !== false) {
            const url = `${location.pathname}?seed=${encodeURIComponent(seed)}`;
            history.replaceState(null, '', url);
          }
        } catch (err) {
          console.error('[atlas] generation failed', err);
          toast('That seed broke the site survey — try another.');
        } finally {
          generating = false;
          hideLoader();
        }
      }, 40);
    });
  }

  // ---------------------------------------------------------------- controls
  const seedInput = $('seedInput');
  seedInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') generate(seedInput.value);
  });

  $('generateBtn').addEventListener('click', () => generate(seedInput.value));
  $('diceBtn').addEventListener('click', () => {
    seedInput.value = randomSeed();
    generate(seedInput.value);
  });

  for (const btn of $('views').querySelectorAll('button')) {
    btn.addEventListener('click', () => {
      const view = btn.dataset.view;
      setActiveView(view);
      if (view === 'section') {
        setCutaway(true);
      } else if (view === 'exterior' || view === 'entrance' || view === 'roof') {
        setCutaway(false);
      }
      viewer.setView(view);
    });
  }

  function setCutaway(on) {
    viewer.setCutaway(on);
    $('cutawayToggle').checked = on;
  }

  $('cutawayToggle').addEventListener('change', (e) => viewer.setCutaway(e.target.checked));
  $('roofToggle').addEventListener('change', (e) => viewer.setRoof(e.target.checked));
  $('siteToggle').addEventListener('change', (e) => viewer.setSite(e.target.checked));
  $('orbitToggle').addEventListener('change', (e) => viewer.setAutoRotate(e.target.checked));

  const range = $('timeRange');
  const applyTime = (bake) => {
    const t = Number(range.value) / 1000;
    viewer.setTime(t, { bake });
    $('clockOut').textContent = clockLabel(t);
  };
  range.addEventListener('input', () => applyTime(false));
  range.addEventListener('change', () => applyTime(true));

  // chips
  for (const seed of EXAMPLES) {
    const chip = document.createElement('button');
    chip.className = 'chip';
    chip.dataset.seed = seed;
    chip.textContent = seed;
    chip.addEventListener('click', () => {
      seedInput.value = seed;
      generate(seed);
    });
    $('chips').appendChild(chip);
  }

  // copy link
  $('copyBtn').addEventListener('click', async () => {
    const url = `${location.origin}${location.pathname}?seed=${encodeURIComponent(viewer.library?.spec.seed || seedInput.value)}`;
    try {
      await navigator.clipboard.writeText(url);
      toast('Seed link copied');
    } catch {
      seedInput.select();
      toast('Press ⌘/Ctrl + C to copy the seed');
    }
  });

  // keyboard
  window.addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLInputElement) return;
    if (e.key === 'r' || e.key === 'R') {
      seedInput.value = randomSeed();
      generate(seedInput.value);
    }
  });

  // mobile panels
  $('panelToggle').addEventListener('click', () => {
    const open = $('panel').classList.toggle('is-open');
    $('panelToggle').setAttribute('aria-expanded', String(open));
    $('card').classList.remove('is-open');
  });
  $('infoToggle').addEventListener('click', () => {
    const open = $('card').classList.toggle('is-open');
    $('infoToggle').setAttribute('aria-expanded', String(open));
    $('panel').classList.remove('is-open');
  });

  viewer.onStats = (fps) => {
    viewer.fpsValue = fps;
  };

  // ---------------------------------------------------------------- go
  viewer.setTime(Number(range.value) / 1000);
  $('clockOut').textContent = clockLabel(Number(range.value) / 1000);
  generate(initialSeed(), { url: false });

  window.__atlas = { viewer };
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot);
} else {
  boot();
}
