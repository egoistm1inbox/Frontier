// Cockpit — configure the car's instrument cluster. Five GPU-rendered RPM cluster designs (the vendored
// cluster engine via gfx/cluster/clusterGL.js) previewed live from vehicle telemetry, a demo sweep or idle;
// switching designs plays the hex-seam transition material, "Use" plays the design's own start-up
// calibration sweep. Display settings (drive-mode accent, start-up animation, brightness) are stored by the
// clusters service. Designs are bought with Epiccoin (the Marketplace currency) (design 01 is included).
// C++ port: CockpitActivity — ClusterRenderer slots + ClusterCatalogue + CockpitConfig.
import { OS } from '../os/system.js';
import { App, appBar, useCss } from '../os/app.js';
import { h, icon, clear, button, segmented, toggle, slider } from '../os/ui.js';
import { CLUSTERS, PROFILES } from '../services/clusters.js';
import { needCoins } from './shared/coins.js';
import { ClusterGL, clusterReading } from '../gfx/cluster/clusterGL.js';
import { pod, gaugeState } from './shared/energyGauges.js';
import { GAUGES } from '../services/energy.js';

const TRANSITION_S = 1.15;
const cr = (n) => `${Math.round(n).toLocaleString('en-US')} EPC`;
const still = (i) => new URL(`../../assets/clusters/c${i}.jpg`, import.meta.url).href;
const rpmLabel = (c) => `0–${c.rpm / 1000}K rpm`;

export default class CockpitApp extends App {
  onCreate(intent) {
    useCss('cockpit');
    this.C = OS.services.clusters; this.M = OS.services.market;
    this.view = this.C.theme;           // design being previewed
    this.mode = 'sweep';                // live | sweep | idle
    this.panel = 'design';              // design | display
    this.t = 0; this.trans = null; this.slots = null; this.slow = 0; this.acc = 0;

    this.credits = h('div', { class: 'ck-credits', onClick: () => OS.launch('store', { tab: 'clusters' }) });
    this.bar = appBar({ title: 'Cockpit', subtitle: `Instrument cluster · ${OS.services.vehicle.config.name || 'Controlled Integrator'}`, onBack: () => OS.wm.back(), actions: [this.credits] });

    // preview stage
    this.hero = h('canvas', { class: 'ck-canvas', width: 1280, height: 480 });
    this.still = h('img', { class: 'ck-still', alt: '' });
    this.status = h('div', { class: 'ck-status' });
    this.kicker = h('div', { class: 'ck-kicker' });
    this.modeSeg = segmented([{ value: 'live', label: 'Live', icon: 'car' }, { value: 'sweep', label: 'Sweep', icon: 'gauge' }, { value: 'idle', label: 'Idle', icon: 'pause' }], this.mode, (v) => { this.mode = v; }, 'ck-mode');
    this.replay = button('Start-up', { variant: 'tonal', small: true, icon: 'refresh', onClick: () => this.slots?.a.boot() });
    const stage = h('div', { class: 'ck-stage' },
      h('div', { class: 'ck-stagebar' }, this.kicker, h('div', { class: 'ck-grow' }), this.modeSeg, this.replay),
      this.binnacle = h('div', { class: 'ck-binnacle' }, this.hero, this.still, this.status));
    this._pods();

    // design strip (static stills keep the GPU on the hero)
    this.cards = CLUSTERS.map((c, i) => h('button', { class: 'ck-card', style: { '--ca': c.accent }, onClick: () => this.show(i) },
      h('div', { class: 'ck-thumb' }, h('img', { src: still(i), alt: '', loading: 'lazy' })),
      h('div', { class: 'ck-cmeta' }, h('div', { class: 'ck-crow' }, h('span', { class: 'ck-code' }, c.code), h('span', { class: 'ck-cstate' })), h('b', null, c.shortName), h('small', null, c.vibe))));
    const strip = h('div', { class: 'ck-strip' }, ...this.cards);

    // side panel
    this.tabs = segmented([{ value: 'design', label: 'Design' }, { value: 'display', label: 'Display' }], this.panel, (v) => { this.panel = v; this.renderPanel(); }, 'ck-tabs');
    this.panelBody = h('div', { class: 'ck-panel-body' });
    const side = h('aside', { class: 'ck-side card' }, this.tabs, this.panelBody);

    this.root.append(this.bar, h('div', { class: 'ck-body' }, h('div', { class: 'ck-main' }, stage, strip), side));

    this.listen('market:changed', () => this.render());
    this.listen('energy:changed', (e) => { if (e.key === 'pods' || e.key === 'podsOn' || e.key === 'type') { this._pods(); if (this.panel === 'display') this.renderPanel(); } });
    this.every(500, () => this._podTick());
    this.listen('cockpit:changed', (e) => { if (e.key === 'brightness') this._bright(); else this.render(); });
    this.render(); this._bright();
    this.loop((dt) => this.frame(dt));
    // defer the typeface bake + shader compile until the window has animated in
    setTimeout(() => this.boot(), 120);
    if (intent?.theme != null || intent?.panel) this.onIntent(intent);
  }
  onIntent(it) { if (Number.isInteger(it?.theme)) this.show(it.theme); if (it?.panel) { this.panel = it.panel; this.tabs.set(it.panel); this.renderPanel(); } }
  onDestroy() { if (this.slots) { ClusterGL.release(this.slots.a); ClusterGL.release(this.slots.b); } }

  boot() {
    if (!this.root.isConnected) return;
    if (!ClusterGL.init()) { this.root.classList.add('ck-nogl'); this.status.textContent = `Live preview unavailable — ${ClusterGL.failed || 'WebGL2 required'}. Showing a still.`; return; }
    this.slots = { a: ClusterGL.slot(this.view), b: ClusterGL.slot(this.view) };
    this.root.classList.add('ck-ready');
  }
  reading(theme, dt) { return clusterReading(this.mode, this.t, dt, OS.services.vehicle.telemetry, theme, this.C.profile()); }
  frame(dt) {
    const S = this.slots; if (!S) return;
    // weak / software GPUs: drop to a few frames a second instead of stalling the UI
    this.acc += dt; this.t += dt;
    if (this.slow && this.acc < (this.trans ? 0.25 : 0.8)) return;
    const step = this.acc; this.acc = 0;
    const t0 = performance.now();
    S.a.draw(this.reading(S.a.theme, step));
    if (this.trans) {
      this.trans.p += step / TRANSITION_S;
      S.b.draw(this.reading(S.b.theme, step));
      if (this.trans.p >= 1) { const x = S.a; S.a = S.b; S.b = x; this.trans = null; }
    }
    if (this.trans) ClusterGL.present(S.a, S.b, Math.min(1, this.trans.p), CLUSTERS[S.b.theme].seam);
    else ClusterGL.present(S.a);
    ClusterGL.blit(this.hero);
    const ms = performance.now() - t0;
    this.slow = ms > 120 ? Math.min(5, this.slow + 1) : Math.max(0, this.slow - 0.05);
  }

  /** Preview design i, sweeping the transition material across from the current one. */
  show(i, opts = {}) {
    if (!CLUSTERS[i] || (i === this.view && !opts.force)) return;
    OS.audio?.uiSound?.('tap');
    this.view = i; this.render();
    const S = this.slots; if (!S) return;
    if (this.trans) { const x = S.a; S.a = S.b; S.b = x; this.trans = null; }
    S.b.setTheme(i, !!opts.boot);
    if (!opts.boot) for (let k = 0; k < 3; k++) S.b.encoder.encodeSurface(S.b.buf, ClusterGL.typeface, this.reading(i, 1 / 30), { clusterTheme: i, driveProfile: this.C.profile(), stabilityControlEnabled: true, hudPitchOffsetDeg: 0, hudBrightness: 1, activeHmiPage: 0 });
    this.trans = { p: 0 };
  }

  render() {
    const c = CLUSTERS[this.view], C = this.C;
    this.root.style.setProperty('--ca', c.accent);
    clear(this.credits).append(h('span', { class: 'kv-k' }, 'Balance'), h('b', null, cr(this.M.credits)));
    const inUse = C.theme === this.view;
    clear(this.kicker).append(h('span', { class: 'ck-num' }, c.code), h('span', { class: 'ck-of' }, `/ 0${CLUSTERS.length}`), h('b', null, c.title),
      h('span', { class: `ck-badge ${inUse ? 'use' : ''}` }, icon(inUse ? 'check' : 'eye', 18), inUse ? 'In use' : 'Preview'));
    this.still.src = still(this.view);
    this.cards.forEach((card, i) => {
      card.classList.toggle('on', i === this.view);
      const st = card.querySelector('.ck-cstate'), own = C.owns(i), use = C.theme === i;
      st.className = `ck-cstate ${use ? 'use' : own ? 'own' : ''}`;
      st.textContent = use ? 'In use' : own ? 'Owned' : cr(CLUSTERS[i].price);
    });
    this.renderPanel();
  }
  renderPanel() {
    const body = clear(this.panelBody);
    body.append(this.panel === 'display' ? this._displayPanel() : this._designPanel());
  }
  _designPanel() {
    const c = CLUSTERS[this.view], C = this.C, own = C.owns(this.view), inUse = C.theme === this.view;
    const cta = inUse ? button('Your cluster', { variant: 'outline', icon: 'check', disabled: true, cls: 'btn-block' })
      : own ? button('Use this cluster', { icon: 'gauge', cls: 'btn-block', onClick: () => this.use(this.view) })
        : button(`Buy · ${cr(c.price)}`, { icon: 'store', cls: 'btn-block', onClick: () => this.buy(this.view) });
    const spec = (k, v, cls = '') => h('div', { class: 'ck-spec' }, h('span', { class: 'kv-k' }, k), h('b', { class: cls }, v));
    const n = CLUSTERS.filter((_, i) => C.owns(i)).length;
    return h('div', { class: 'ck-about' },
      h('div', { class: 'ck-sub' }, c.subtitle),
      h('p', { class: 'ck-desc' }, c.description),
      h('div', { class: 'ck-tags' }, ...c.tags.map((t) => h('span', null, t))),
      h('div', { class: 'ck-specs' }, spec('Tach', rpmLabel(c)), spec('Mood', c.vibe), spec('Price', own ? (c.price ? 'Owned' : 'Included') : cr(c.price), own ? 'ok' : '')),
      h('div', { class: 'ck-grow' }),
      !own && !this.M.canAfford(c.id) ? h('div', { class: 'ck-warn' }, icon('info', 20), 'Not enough Epiccoin') : null,
      cta,
      h('div', { class: 'ck-own' }, h('div', { class: 'ck-own-t' }, h('span', null, 'Collection'), h('b', null, `${n} / ${CLUSTERS.length}`)), h('div', { class: 'ck-own-bar' }, h('i', { style: { width: `${(n / CLUSTERS.length) * 100}%` } }))));
  }
  _displayPanel() {
    const C = this.C, follow = C.get('follow');
    const prof = segmented(PROFILES.map((p) => ({ value: p.id, label: p.label })), C.profile(), (v) => C.set('profile', +v), `ck-prof ${follow ? 'off' : ''}`);
    const line = (t, s, ctl) => h('div', { class: 'ck-line' }, h('div', null, h('div', { class: 'cf-line-t' }, t), s ? h('div', { class: 'cf-line-s' }, s) : null), ctl);
    return h('div', { class: 'ck-display' },
      h('div', { class: 'ck-h' }, 'Drive mode'),
      line('Follow Tune', 'Use the gearbox shift mode set in Tune', toggle(follow, (v) => C.set('follow', v))),
      prof,
      h('div', { class: 'ck-h' }, 'Start-up'),
      line('Start-up animation', 'Play the design’s calibration sweep at ignition', toggle(C.get('bootAnim'), (v) => C.set('bootAnim', v))),
      button('Replay start-up', { variant: 'tonal', icon: 'refresh', small: true, onClick: () => this.slots?.a.boot() }),
      h('div', { class: 'ck-h' }, 'Brightness'),
      slider({ label: 'Cluster brightness', min: 30, max: 100, step: 1, value: C.get('brightness'), unit: '%', onInput: (v) => C.set('brightness', v) }),
      ...this._energyPanel(),
      h('div', { class: 'ck-grow' }),
      h('div', { class: 'cf-note' }, 'Units follow Settings · Units & region. Telemetry comes from the vehicle bus in Live mode.'));
  }
  /** Digital energy pods (Energy app gauges) at the binnacle's lower corners. */
  _pods() {
    const E = OS.services.energy; if (!this.binnacle || !E) return;
    this.binnacle.querySelectorAll('.ck-epod').forEach((e) => e.remove());
    this.epods = [];
    if (!E.get('podsOn')) return;
    E.get('pods').slice(0, 2).forEach((k, i) => { const p = pod(k, { label: false, cls: `ck-epod ${i ? 'r' : 'l'}` }); this.epods.push(p); this.binnacle.append(p); });
    this._podTick();
  }
  _podTick() { if (!this.epods?.length) return; const st = gaugeState(); this.epods.forEach((p) => p.update(st)); }
  _energyPanel() {
    const E = OS.services.energy, pods = E.get('pods');
    const sel = (slot) => h('select', { class: 'field ck-select', onchange: (e) => { const p = [...E.get('pods')]; p[slot] = e.target.value; E.setPods(p.filter(Boolean)); } },
      h('option', { value: '' }, 'None'), ...GAUGES.map((g) => h('option', { value: g.id, selected: pods[slot] === g.id }, g.name)));
    const line = (t, s, ctl) => h('div', { class: 'ck-line' }, h('div', null, h('div', { class: 'cf-line-t' }, t), s ? h('div', { class: 'cf-line-s' }, s) : null), ctl);
    return [h('div', { class: 'ck-h' }, 'Energy gauges'),
      line('Show energy pods', `${E.spec.long} · digital pods in the cluster corners`, toggle(E.get('podsOn'), (v) => E.set('podsOn', v))),
      line('Left pod', null, sel(0)), line('Right pod', null, sel(1)),
      button('Manage fuel & charge', { variant: 'tonal', icon: 'bolt', small: true, onClick: () => OS.launch('energy') })];
  }
  _bright() { const b = this.C.get('brightness') / 100; this.hero.style.filter = this.still.style.filter = b < 1 ? `brightness(${b})` : ''; }

  async buy(i) {
    const c = CLUSTERS[i];
    if (!this.M.canAfford(c.id)) { needCoins('EPC', c.price - this.M.credits, c.title); return; }
    const ok = await OS.ui.confirm(`Buy ${c.title}?`, `${cr(c.price)} will be taken from your balance of ${cr(this.M.credits)}.`, `Buy · ${cr(c.price)}`);
    if (!ok || !this.C.buy(i)) return;
    const use = await OS.ui.confirm(`${c.shortName} unlocked`, `Switch your instrument cluster to ${c.title} now?`, 'Use now');
    if (use) this.use(i);
  }
  use(i) {
    if (!this.C.select(i)) return;
    OS.ui.toast(`Cluster set to ${CLUSTERS[i].shortName}`);
    this.show(i, { force: true, boot: this.C.get('bootAnim') });
  }
}
