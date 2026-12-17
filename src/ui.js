// Wires the HTML control panel to the app state.

import { STAGES } from './layout.js';

export function initUI(state, cb) {
  const $ = (id) => document.getElementById(id);
  const els = {
    stage: $('stage'), stageName: $('stageName'),
    damage: $('damage'), damageVal: $('damageVal'),
    blocks: $('blocks'), blocksVal: $('blocksVal'),
    seedVal: $('seedVal'),
    btnSeed: $('btnSeed'), btnRegen: $('btnRegen'),
    btnPlay: $('btnPlay'), btnStart: $('btnStart'), btnFinish: $('btnFinish'),
    btnXray: $('btnXray'), btnShadow: $('btnShadow'),
    stats: $('stats'),
    sys: {
      facade: $('sysFacade'), structure: $('sysStructure'), rebar: $('sysRebar'),
      mep: $('sysMep'), interior: $('sysInterior'), roof: $('sysRoof'),
    },
    cam: { aerial: $('camAerial'), street: $('camStreet'), blast: $('camBlast') },
  };

  function syncStage() {
    els.stage.value = state.stage;
    const i = Math.max(0, Math.min(STAGES.length - 1, Math.round(state.stage)));
    els.stageName.textContent = STAGES[i];
  }
  function syncDamage() {
    els.damage.value = Math.round(state.damage * 100);
    els.damageVal.textContent = `${Math.round(state.damage * 100)} %`;
  }
  function syncPlay() {
    els.btnPlay.textContent = state.playing ? '⏸ Pause' : '▶ Simulate';
    els.btnPlay.classList.toggle('active', state.playing);
  }
  function syncSeed() {
    els.seedVal.textContent = String(state.seed);
    els.blocksVal.textContent = `${state.blocks} × ${state.blocks}`;
  }

  els.stage.addEventListener('input', () => {
    state.stage = +els.stage.value;
    state.playing = false; syncPlay();
    cb.dirty(); syncStage();
  });
  els.damage.addEventListener('input', () => {
    state.damage = +els.damage.value / 100;
    cb.dirty(); syncDamage();
  });
  els.blocks.addEventListener('input', () => {
    els.blocksVal.textContent = `${els.blocks.value} × ${els.blocks.value}`;
  });
  els.blocks.addEventListener('change', () => {
    state.blocks = +els.blocks.value;
    syncSeed(); cb.rebuild();
  });

  els.btnSeed.addEventListener('click', () => {
    state.seed = (Math.random() * 1e9) | 0;
    syncSeed(); cb.rebuild();
  });
  els.btnRegen.addEventListener('click', () => cb.rebuild());

  els.btnPlay.addEventListener('click', () => cb.playToggle());
  els.btnStart.addEventListener('click', () => {
    state.stage = 0; state.playing = false; syncPlay(); syncStage(); cb.dirty();
  });
  els.btnFinish.addEventListener('click', () => {
    state.stage = 8; state.playing = false; syncPlay(); syncStage(); cb.dirty();
  });

  els.btnXray.addEventListener('click', () => {
    state.forceRebar = !state.forceRebar;
    els.btnXray.classList.toggle('active', state.forceRebar);
    cb.dirty();
  });
  els.btnShadow.addEventListener('click', () => {
    state.shadows = !state.shadows;
    els.btnShadow.classList.toggle('active', state.shadows);
    cb.shadows();
  });

  for (const [key, el] of Object.entries(els.sys)) {
    el.addEventListener('change', () => {
      state.sys[key] = el.checked;
      cb.dirty();
    });
  }

  els.cam.aerial.addEventListener('click', () => cb.camera('aerial'));
  els.cam.street.addEventListener('click', () => cb.camera('street'));
  els.cam.blast.addEventListener('click', () => cb.camera('blast'));

  window.addEventListener('keydown', (e) => {
    if (e.code === 'Space' && e.target === document.body) {
      e.preventDefault();
      cb.playToggle();
    }
  });

  syncStage(); syncDamage(); syncPlay(); syncSeed();

  return {
    syncStage, syncPlay, syncSeed,
    setStats(html) { els.stats.innerHTML = html; },
  };
}
