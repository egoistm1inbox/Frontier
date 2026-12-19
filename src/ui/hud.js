const $ = (id) => document.getElementById(id);

const fmt = (n) => (n >= 10000 ? `${(n / 1000).toFixed(1)}k` : n.toLocaleString('en-US'));

export function createHUD(handlers) {
  const els = {
    name: $('library-name'),
    eyebrow: $('eyebrow'),
    pill: $('archetype-pill'),
    seedChip: $('seed-chip'),
    seedInput: $('seed-input'),
    grow: $('grow-btn'),
    random: $('random-btn'),
    rotate: $('rotate-btn'),
    share: $('share-btn'),
    seg: $('view-seg'),
    time: $('time-input'),
    timeLabel: $('time-label'),
    stats: {
      books: $('stat-books'),
      shelves: $('stat-shelves'),
      area: $('stat-area'),
      floors: $('stat-floors'),
      height: $('stat-height'),
    },
    tooltip: $('tooltip'),
    ttTitle: $('tt-title'),
    ttMeta: $('tt-meta'),
    loader: $('loader'),
  };

  let rotateOn = false;
  let currentTime = 0;
  let shareTimer = 0;

  const submit = () => {
    const value = els.seedInput.value.trim();
    if (value) handlers.onGenerate(value);
  };

  els.grow.addEventListener('click', submit);
  els.seedInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      submit();
    }
  });
  els.random.addEventListener('click', () => handlers.onRandom());

  els.seg.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-view]');
    if (!btn) return;
    handlers.onView(btn.dataset.view);
  });

  els.rotate.addEventListener('click', () => {
    rotateOn = !rotateOn;
    els.rotate.classList.toggle('active', rotateOn);
    els.rotate.setAttribute('aria-pressed', String(rotateOn));
    handlers.onRotate(rotateOn);
  });

  els.time.addEventListener('input', () => {
    currentTime = Number(els.time.value) / 100;
    els.timeLabel.textContent = timeName(currentTime);
    handlers.onTime(currentTime);
  });

  els.share.addEventListener('click', async () => {
    const url = window.location.href;
    try {
      await navigator.clipboard.writeText(url);
      flashShare('Link copied');
    } catch {
      flashShare('Copy failed');
    }
  });

  function flashShare(text) {
    const original = els.share.querySelector('span').textContent;
    els.share.querySelector('span').textContent = text;
    clearTimeout(shareTimer);
    shareTimer = window.setTimeout(() => {
      els.share.querySelector('span').textContent = original;
    }, 1600);
  }

  window.addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLElement && /input|textarea/i.test(e.target.tagName)) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    switch (e.key.toLowerCase()) {
      case 'e':
        handlers.onView('exterior');
        break;
      case 'i':
        handlers.onView('interior');
        break;
      case 'c':
        handlers.onView('cutaway');
        break;
      case 'r':
        handlers.onRandom();
        break;
      case ' ':
        e.preventDefault();
        els.rotate.click();
        break;
      default:
        break;
    }
  });

  function setMode(mode) {
    for (const btn of els.seg.querySelectorAll('button')) {
      btn.classList.toggle('active', btn.dataset.view === mode);
    }
  }

  function update(built) {
    const { spec, stats } = built;
    els.name.textContent = spec.name;
    els.pill.textContent = spec.archetypeLabel;
    els.eyebrow.textContent = `Procedural library · No. ${String(spec.seedHash % 900 + 100).padStart(3, '0')} · ${spec.palette.label}`;
    els.seedChip.textContent = spec.seed;
    if (document.activeElement !== els.seedInput) els.seedInput.value = spec.seed;
    els.stats.books.textContent = fmt(stats.books);
    els.stats.shelves.textContent = String(stats.shelves);
    els.stats.area.textContent = stats.floorArea.toLocaleString('en-US');
    els.stats.floors.textContent = String(stats.floors);
    els.stats.height.textContent = stats.height.toFixed(1);
    document.title = `${spec.name} — Frontier Library Atlas`;
  }

  function setTime(t) {
    currentTime = t;
    els.time.value = String(Math.round(t * 100));
    els.timeLabel.textContent = timeName(t);
  }

  function showTooltip(html, x, y) {
    els.ttTitle.innerHTML = html.title;
    els.ttMeta.textContent = html.meta;
    els.tooltip.classList.add('visible');
    const pad = 16;
    const rect = els.tooltip.getBoundingClientRect();
    let left = x + pad;
    let top = y + pad;
    if (left + rect.width > window.innerWidth - 12) left = x - rect.width - pad;
    if (top + rect.height > window.innerHeight - 12) top = y - rect.height - pad;
    els.tooltip.style.transform = `translate3d(${Math.max(8, left)}px, ${Math.max(8, top)}px, 0)`;
  }

  function hideTooltip() {
    els.tooltip.classList.remove('visible');
    els.tooltip.style.transform = 'translate3d(-999px, -999px, 0)';
  }

  function setLoading(on, text = 'Growing library') {
    if (text) $('loader-text').textContent = text;
    els.loader.classList.toggle('visible', on);
  }

  function setRotate(on) {
    rotateOn = on;
    els.rotate.classList.toggle('active', on);
    els.rotate.setAttribute('aria-pressed', String(on));
  }

  return {
    update,
    setMode,
    setTime,
    setLoading,
    setRotate,
    showTooltip,
    hideTooltip,
    get time() {
      return currentTime;
    },
  };
}

function timeName(t) {
  if (t < 0.3) return 'Daylight';
  if (t < 0.62) return 'Golden hour';
  if (t < 0.86) return 'Dusk';
  return 'Night';
}
