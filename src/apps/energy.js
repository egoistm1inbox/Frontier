// Energy — manage the car's powertrain and energy: pick gas / diesel / hybrid / electric on the tilted type
// selector, watch the digital energy gauges (round pods, also shown in the instrument cluster), fill up or charge
// (paid in Voltcoin), and set the reserve warning, charge limit, regen, hybrid mode and fuel-flap lock.
// C++ port: EnergyActivity — PowertrainSelector + PodRow(EnergyPodRenderer) + FillPanel / SettingsPanel / History.
import { OS } from '../os/system.js';
import { App, appBar, useCss } from '../os/app.js';
import { h, icon, clear, button, segmented, toggle, slider, timeAgo } from '../os/ui.js';
import { POWERTRAINS, PT, GRADES, CHARGERS, HYBRID_MODES, GAUGES } from '../services/energy.js';
import { pod, gaugeState, ptIcon } from './shared/energyGauges.js';
import { needCoins } from './shared/coins.js';
import { fmtCoin, coinSvg } from '../services/wallet.js';

export default class EnergyApp extends App {
  onCreate(intent) {
    useCss('energy');
    this.E = OS.services.energy;
    this.tab = intent?.tab || 'fill';
    this.fillKind = this.E.hasTank ? 'fuel' : 'charge';
    this.charger = 'dc';
    this.target = null;

    this.bal = h('button', { class: 'en-bal', onClick: () => OS.launch('exchange', { tab: 'buy', coin: 'VLT' }) });
    this.bar = appBar({ title: 'Energy', subtitle: '', onBack: () => OS.wm.back(), actions: [this.bal] });

    // powertrain selector (tilted, like a dashboard decal)
    this.types = POWERTRAINS.map((p) => h('button', { class: 'en-type', style: { '--tc': p.color }, onClick: () => this.pickType(p.id) },
      h('span', { class: 'en-ti', html: ptIcon(p.id) }), h('span', { class: 'en-tl' }, p.name), h('i', { class: 'en-tu' })));
    this.heroInfo = h('div', { class: 'en-hero-info' });
    const hero = h('section', { class: 'en-hero card' },
      h('div', { class: 'en-types-wrap' }, h('div', { class: 'en-types' }, ...this.types)), this.heroInfo);

    // gauge pods
    this.pods = GAUGES.map((g) => pod(g.id, { onClick: () => this.toggleClusterPod(g.id) }));
    this.podsHead = h('div', { class: 'en-sec-h' });
    const pods = h('section', { class: 'en-pods card' }, this.podsHead, h('div', { class: 'en-podrow' }, ...this.pods));

    this.tabs = segmented([{ value: 'fill', label: 'Fill up' }, { value: 'settings', label: 'Settings' }, { value: 'history', label: 'History' }], this.tab, (v) => { this.tab = v; this.renderSide(); }, 'en-tabs');
    this.side = h('div', { class: 'en-side-body' });
    this.root.append(this.bar, h('div', { class: 'en-body' }, h('div', { class: 'en-main' }, hero, pods), h('aside', { class: 'en-side card' }, this.tabs, this.side)));

    this.listen('energy:changed', (e) => { if (e.key === 'job') this.tickJob(); else this.render(); });
    this.listen('wallet:changed', () => this.renderBal());
    this.every(500, () => this.tick());
    this.render();
  }
  onIntent(it) { if (it?.tab) { this.tab = it.tab; this.tabs.set(it.tab); this.renderSide(); } }

  pickType(id) {
    if (id === this.E.type) return;
    OS.audio?.uiSound?.('tap');
    this.E.setType(id);
    this.fillKind = this.E.hasTank ? 'fuel' : 'charge'; this.target = null;
  }
  toggleClusterPod(id) {
    let p = [...this.E.get('pods')];
    if (p.includes(id)) p = p.filter((x) => x !== id); else { p.push(id); if (p.length > 2) p.shift(); }
    this.E.setPods(p);
    OS.ui.toast(p.includes(id) ? `${GAUGES.find((g) => g.id === id).name} shown in the cluster` : 'Removed from the cluster');
  }

  render() {
    const E = this.E, sp = E.spec;
    this.root.style.setProperty('--tc', sp.color);
    this.bar.setTitle('Energy', `${sp.long} · ${OS.services.vehicle.config.name || 'Controlled Integrator'}`);
    this.types.forEach((b, i) => b.classList.toggle('on', POWERTRAINS[i].id === sp.id));
    const p = E.get('pods');
    this.pods.forEach((el) => {
      const slot = p.indexOf(el.kind);
      el.classList.toggle('in-cluster', slot >= 0);
      el.dataset.slot = slot === 0 ? 'Left' : slot === 1 ? 'Right' : '';
    });
    clear(this.podsHead).append(h('div', null, h('b', null, 'Digital gauges'), h('span', null, 'Tap a gauge to show it in the instrument cluster · two slots')),
      h('button', { class: 'en-link', onClick: () => OS.launch('cockpit', { panel: 'display' }) }, 'Open Cockpit', icon('forward', 18)));
    this.renderBal(); this.tick(); this.renderSide();
  }
  renderBal() { clear(this.bal).append(h('span', { html: coinSvg('VLT', 26), class: 'en-coin' }), h('b', null, fmtCoin(OS.services.wallet.balance('VLT'), 'VLT'))); }

  /** Live values: pods + hero numbers. */
  tick() {
    const st = gaugeState(), E = this.E, sp = E.spec, r = E.range(), S = OS.settings;
    this.pods.forEach((el) => el.update(st));
    const bar = (label, v, col, sub) => h('div', { class: 'en-lv' }, h('div', { class: 'en-lv-t' }, h('span', null, label), h('b', null, `${Math.round(v * 100)}%`), h('em', null, sub)),
      h('div', { class: 'en-lv-bar' }, h('i', { style: { width: `${v * 100}%`, background: col } }), h('u', { style: { left: `${E.get('reserve')}%` } })));
    clear(this.heroInfo).append(
      h('div', { class: 'en-kicker' }, 'Powertrain'),
      h('h2', null, sp.long), h('div', { class: 'en-desc' }, sp.desc),
      h('div', { class: 'en-range' }, h('b', null, S.dist(r.total * 1000).split(' ')[0]), h('span', null, `${S.dist(r.total * 1000).split(' ')[1]} range`),
        sp.id === 'hybrid' ? h('em', null, `${S.dist(r.ev * 1000)} electric`) : null),
      E.hasTank ? bar('Fuel', E.get('fuel'), sp.id === 'hybrid' ? PT.gas.color : sp.color, `${E.litres.toFixed(1)} / ${sp.tank} L`) : null,
      E.hasBattery ? bar('Battery', E.get('battery'), sp.id === 'hybrid' ? PT.hybrid.color : sp.color, `${E.kwh.toFixed(1)} / ${sp.battery} kWh`) : null,
      sp.id === 'hybrid' ? h('div', { class: `en-mode ${E.live.ev ? 'ev' : ''}` }, icon(E.live.ev ? 'bolt' : 'engine', 18), E.live.ev ? 'Driving on electric' : 'Engine running', ' · ', HYBRID_MODES.find((m) => m.id === E.get('hybridMode')).label) : null);
  }

  renderSide() {
    const b = clear(this.side);
    b.append(this.tab === 'settings' ? this._settings() : this.tab === 'history' ? this._history() : this._fill());
  }
  _fill() {
    const E = this.E, sp = E.spec;
    if (E.job) return this._job();
    const kinds = [E.hasTank && 'fuel', E.hasBattery && 'charge'].filter(Boolean);
    if (!kinds.includes(this.fillKind)) this.fillKind = kinds[0];
    const fuel = this.fillKind === 'fuel', cur = fuel ? E.get('fuel') : E.get('battery');
    const max = fuel ? 1 : E.get('chargeLimit') / 100;
    if (this.target == null || this.target <= cur) this.target = Math.max(cur, max);
    const quoteBox = h('div', { class: 'en-quote' });
    const startBtn = h('div');
    const update = () => {
      const q = E.quote(this.fillKind, this.target, this.charger);
      clear(quoteBox).append(
        this._kv('Adds', `${q.add.toFixed(1)} ${q.unit}`),
        fuel ? this._kv('Fuel', `${q.grade} · ${(q.cr / Math.max(q.add, 1e-6)).toFixed(2)} CR/L`) : this._kv('Charger', `${q.charger} · ${Math.round(q.kw)} kW`),
        this._kv('Time', q.mins < 1 ? 'under a minute' : `${Math.round(q.mins)} min`),
        this._kv('Range after', OS.settings.dist(this._rangeAt(this.target) * 1000)),
        h('div', { class: 'en-total' }, h('span', null, 'Total'), h('b', null, fmtCoin(q.vlt, 'VLT')), h('em', null, `≈ ${q.cr.toFixed(2)} CR`)));
      clear(startBtn).append(button(q.add < 0.05 ? (fuel ? 'Tank is full' : 'At charge limit') : `${fuel ? 'Start fill-up' : 'Start charging'} · ${fmtCoin(q.vlt, 'VLT')}`,
        { icon: fuel ? 'fuel' : 'bolt', cls: 'btn-block en-go', disabled: q.add < 0.05, onClick: () => this.start() }));
    };
    const tgt = slider({ label: fuel ? 'Fill to' : 'Charge to', min: Math.ceil(cur * 100), max: 100, step: 1, value: Math.round(this.target * 100), unit: '%', onInput: (v) => { this.target = v / 100; update(); } });
    update();
    return h('div', { class: 'en-fill' },
      kinds.length > 1 ? segmented([{ value: 'fuel', label: 'Fuel', icon: 'fuel' }, { value: 'charge', label: 'Charge', icon: 'bolt' }], this.fillKind, (v) => { this.fillKind = v; this.target = null; this.renderSide(); }, 'en-kind') : null,
      h('div', { class: 'en-h' }, fuel ? 'Fuel grade' : 'Charger'),
      fuel ? segmented(GRADES[sp.id].map((g) => ({ value: g.id, label: g.name })), E.grade.id, (v) => { E.setGrade(v); }, 'en-grade')
        : h('div', { class: 'en-chargers' }, ...CHARGERS.map((c) => h('button', { class: `en-ch ${c.id === this.charger ? 'on' : ''}`, onClick: () => { this.charger = c.id; this.renderSide(); } },
          icon(c.kw > 50 ? 'bolt' : 'plug', 22), h('b', null, c.name), h('span', null, `${sp.id === 'hybrid' ? Math.min(c.kw, 7.4) : c.kw} kW · ${c.price.toFixed(2)} CR/kWh`)))),
      h('div', { class: 'en-h' }, 'Amount'), tgt, quoteBox, h('div', { class: 'en-grow' }), startBtn,
      h('div', { class: 'en-note' }, `Paid in Voltcoin · balance ${fmtCoin(OS.services.wallet.balance('VLT'), 'VLT')}`));
  }
  _rangeAt(t) { const E = this.E, sp = E.spec, a = E.avg(), r = E.range(); return this.fillKind === 'fuel' ? t * sp.tank / (a.l || sp.lper100) * 100 + r.ev : t * sp.battery / (a.k || sp.kwh100) * 100 + r.fuel; }
  _kv(k, v) { return h('div', { class: 'en-kv' }, h('span', null, k), h('b', null, v)); }
  async start() {
    const r = this.E.start(this.fillKind, this.target, this.charger);
    if (r && r.short) { needCoins('VLT', Math.ceil(r.short * 100) / 100, this.fillKind === 'fuel' ? 'this fill-up' : 'this charge'); return; }
    if (r) { OS.audio?.uiSound?.('unlock'); this.renderSide(); }
  }
  _job() {
    const j = this.E.job, fuel = j.kind === 'fuel';
    this.jobEls = { pct: h('b'), bar: h('i'), sub: h('span') };
    const el = h('div', { class: 'en-job' },
      h('div', { class: 'en-job-ic' }, icon(fuel ? 'fuel' : 'bolt', 44)),
      h('div', { class: 'en-job-t' }, fuel ? 'Filling up…' : 'Charging…'), this.jobEls.pct,
      h('div', { class: 'en-job-bar' }, this.jobEls.bar), this.jobEls.sub,
      button('Stop', { variant: 'tonal', icon: 'close', onClick: () => this.E.stop() }));
    this._updJob(); return el;
  }
  tickJob() {
    const j = this.E.job;
    if (!j) { this.renderSide(); return; }
    if (!this.jobEls || !this.jobEls.pct.isConnected) { if (this.tab === 'fill') this.renderSide(); return; }
    this._updJob();
  }
  _updJob() {
    const j = this.E.job; if (!j) return;
    const lvl = j.kind === 'fuel' ? this.E.get('fuel') : this.E.get('battery');
    this.jobEls.pct.textContent = `${Math.round(lvl * 100)}%`;
    this.jobEls.bar.style.width = `${lvl * 100}%`;
    this.jobEls.sub.textContent = j.kind === 'fuel' ? `${(lvl * this.E.spec.tank).toFixed(1)} L · ${j.q.grade}` : `${(lvl * this.E.spec.battery).toFixed(1)} kWh · ${Math.round(j.q.kw)} kW`;
  }
  _settings() {
    const E = this.E, sp = E.spec;
    const line = (t, s, ctl) => h('div', { class: 'en-line' }, h('div', null, h('b', null, t), s ? h('span', null, s) : null), ctl);
    const podSel = (slot) => h('select', { class: 'field en-select', onchange: (e) => { const p = [...E.get('pods')]; p[slot] = e.target.value; E.setPods(p.filter(Boolean)); } },
      h('option', { value: '' }, 'None'), ...GAUGES.map((g) => h('option', { value: g.id, selected: E.get('pods')[slot] === g.id }, g.name)));
    return h('div', { class: 'en-settings' },
      sp.id === 'hybrid' ? h('div', null, h('div', { class: 'en-h' }, 'Hybrid mode'),
        segmented(HYBRID_MODES.map((m) => ({ value: m.id, label: m.label })), E.get('hybridMode'), (v) => E.set('hybridMode', v), 'en-hmode'),
        h('div', { class: 'en-note' }, HYBRID_MODES.find((m) => m.id === E.get('hybridMode')).desc)) : null,
      h('div', { class: 'en-h' }, 'Warnings'),
      slider({ label: 'Low-level warning', min: 5, max: 30, step: 1, value: E.get('reserve'), unit: '%', onChange: (v) => E.set('reserve', v) }),
      E.hasBattery ? h('div', null, h('div', { class: 'en-h' }, 'Battery'),
        slider({ label: 'Charge limit', min: 50, max: 100, step: 5, value: E.get('chargeLimit'), unit: '%', onChange: (v) => E.set('chargeLimit', v) }),
        line('Regenerative braking', 'How strongly lifting off recharges the battery', segmented([0, 1, 2, 3].map((n) => ({ value: n, label: ['Off', 'Low', 'Std', 'Max'][n] })), E.get('regen'), (v) => E.set('regen', +v), 'en-regen')),
        line('Precondition battery', 'Warm the battery on the way to a fast charger', toggle(E.get('preheat'), (v) => E.set('preheat', v)))) : null,
      h('div', { class: 'en-h' }, E.hasTank && !E.hasBattery ? 'Fuel flap' : E.hasTank ? 'Fuel flap & charge port' : 'Charge port'),
      line(E.get('portLocked') ? 'Locked' : 'Unlocked', 'Unlocks automatically while filling or charging', toggle(!E.get('portLocked'), (v) => E.togglePort(!v))),
      h('div', { class: 'en-h' }, 'Trip'),
      slider({ label: 'Distance still to drive', min: 0, max: 600, step: 1, value: Math.round(E.get('trip')), unit: 'km', onChange: (v) => E.set('trip', v) }),
      h('div', { class: 'en-h' }, 'Instrument cluster'),
      line('Left pod', null, podSel(0)), line('Right pod', null, podSel(1)));
  }
  _history() {
    const S = this.E.get('sessions'), W = OS.services.wallet;
    const month = S.filter((s) => Date.now() - s.ts < 30 * 86400000);
    const sum = (k) => month.filter((s) => s.kind === k).reduce((a, s) => a + s.add, 0);
    const spent = month.reduce((a, s) => a + s.vlt, 0);
    return h('div', { class: 'en-hist' },
      h('div', { class: 'en-sum' },
        h('div', null, h('b', null, `${sum('fuel').toFixed(0)} L`), h('span', null, 'Fuel · 30 days')),
        h('div', null, h('b', null, `${sum('charge').toFixed(0)} kWh`), h('span', null, 'Charged · 30 days')),
        h('div', null, h('b', null, spent.toFixed(0)), h('span', null, `VLT spent · ≈ ${(spent * W.price('VLT')).toFixed(0)} CR`))),
      h('div', { class: 'en-list' }, ...S.map((s) => h('div', { class: 'en-row' },
        h('span', { class: `en-row-ic ${s.kind}`, style: { '--tc': PT[s.type]?.color || '#888' } }, icon(s.kind === 'fuel' ? 'fuel' : 'bolt', 22)),
        h('div', { class: 'en-row-t' }, h('b', null, s.where), h('span', null, `${PT[s.type]?.name || ''} · ${timeAgo(s.ts)}`)),
        h('div', { class: 'en-row-v' }, h('b', null, `${s.add} ${s.unit}`), h('span', null, fmtCoin(s.vlt, 'VLT')))))));
  }
}
