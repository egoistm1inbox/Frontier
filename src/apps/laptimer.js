// Lap Timer: precision stopwatch with laps, sector splits, delta to best, best/worst highlighting and saved sessions.
import { OS } from '../os/system.js';
import { App, appBar, useCss } from '../os/app.js';
import { h, icon, clear, button, iconButton, timeAgo } from '../os/ui.js';
import { dotPlot } from '../os/infographics.js';
const dimFrac = (t) => { const k = t.lastIndexOf('.'); return k < 0 ? t : `${t.slice(0, k)}<i>${t.slice(k)}</i>`; };

const fmt = (ms, plus) => { const neg = ms < 0; ms = Math.abs(ms); const m = Math.floor(ms / 60000), s = Math.floor(ms / 1000) % 60, c = Math.floor(ms / 10) % 100; return `${plus ? (neg ? '−' : '+') : neg ? '−' : ''}${m ? m + ':' + String(s).padStart(2, '0') : s}.${String(c).padStart(2, '0')}`; };

export default class LapTimerApp extends App {
  onCreate() {
    useCss('laptimer');
    const st = this.storageGet('live', null);
    this.running = st?.running || false; this.t0 = st?.t0 || 0; this.acc = st?.acc || 0; this.laps = st?.laps || []; this.lapStart = st?.lapStart || 0;
    this.sessions = this.storageGet('sessions', []);
    this.bar = appBar({ title: 'Lap Timer', onBack: () => OS.wm.back(), actions: [button('Sessions', { variant: 'tonal', icon: 'clock', onClick: () => this._sessions() })] });
    this.bar.showBack(true);
    this.timeEl = h('div', { class: 'lt-time big-num' }); this.lapEl = h('div', { class: 'lt-lap' }); this.deltaEl = h('div', { class: 'lt-delta' });
    this.ring = h('div', { class: 'lt-ring' });
    this.startBtn = h('button', { class: 'lt-btn start', onClick: () => this.toggle() });
    this.lapBtn = h('button', { class: 'lt-btn lap', onClick: () => (this.running ? this.lap() : this.reset()) });
    this.list = h('div', { class: 'lt-list' }); this.stats = h('div', { class: 'lt-stats' }); this.trend = h('div', { class: 'lt-trend' });
    this.root.append(this.bar, h('div', { class: 'lt-body' },
      h('div', { class: 'lt-main' }, h('div', { class: 'lt-dial' }, this.ring, h('div', { class: 'lt-face' }, this.lapEl, this.timeEl, this.deltaEl)), h('div', { class: 'lt-ctrls' }, this.lapBtn, this.startBtn), h('div', { class: 'lt-hint dim' }, 'Space: start/stop · L: lap · R: reset')),
      h('div', { class: 'lt-side' }, this.stats, this.trend, h('div', { class: 'lt-list-h' }, h('span', null, 'Lap'), h('span', null, 'Time'), h('span', null, 'Δ best'), h('span', null, 'Total')), this.list)));
    this._key = (e) => {
      if (!this.resumed || e.target.matches('input,textarea')) return;
      const k = e.key.toLowerCase();
      if (k === ' ') { e.preventDefault(); e.stopImmediatePropagation(); this.toggle(); }
      else if (k === 'l') this.running && this.lap(); else if (k === 'r' && !this.running) this.reset();
    };
    window.addEventListener('keydown', this._key, true);
    this.loop(() => this._tick());
    this._ui(); this._laps();
  }
  onDestroy() { window.removeEventListener('keydown', this._key, true); }
  _persist() { this.storageSet('live', { running: this.running, t0: this.t0, acc: this.acc, laps: this.laps, lapStart: this.lapStart }); }
  now() { return this.acc + (this.running ? Date.now() - this.t0 : 0); }
  toggle() {
    if (this.running) { this.acc += Date.now() - this.t0; this.running = false; }
    else { this.t0 = Date.now(); this.running = true; }
    OS.audio.uiSound('toggle'); this._persist(); this._ui();
  }
  lap() {
    const t = this.now(), lt = t - this.lapStart;
    if (lt < 300) return;
    this.laps.push(lt); this.lapStart = t; this._persist(); this._laps();
    const best = Math.min(...this.laps);
    OS.audio.uiSound(lt === best && this.laps.length > 1 ? 'match' : 'tap');
    this.ring.classList.remove('flash'); void this.ring.offsetWidth; this.ring.classList.add('flash');
  }
  reset() {
    if (this.laps.length || this.now() > 1000) {
      const total = this.now(), laps = [...this.laps]; if (total - this.lapStart > 1000) laps.push(total - this.lapStart);
      this.sessions.unshift({ ts: Date.now(), laps, total, car: OS.services.vehicle.config.name }); this.sessions = this.sessions.slice(0, 30); this.storageSet('sessions', this.sessions);
      OS.ui.toast(`Session saved · ${laps.length} laps`);
    }
    this.running = false; this.acc = 0; this.laps = []; this.lapStart = 0; this._persist(); this._ui(); this._laps();
  }
  _ui() {
    clear(this.startBtn).append(icon(this.running ? 'pause' : 'play', 40), h('span', null, this.running ? 'Stop' : this.now() ? 'Resume' : 'Start'));
    this.startBtn.classList.toggle('running', this.running);
    clear(this.lapBtn).append(icon(this.running ? 'flag' : 'refresh', 34), h('span', null, this.running ? 'Lap' : 'Reset'));
    this.lapBtn.disabled = !this.running && !this.now();
  }
  _tick() {
    const t = this.now(), cur = t - this.lapStart;
    const ft = fmt(cur); if (ft !== this._ft) { this._ft = ft; this.timeEl.innerHTML = dimFrac(ft); }
    this.lapEl.textContent = `Lap ${this.laps.length + 1} · Total ${fmt(t)}`;
    const best = this.laps.length ? Math.min(...this.laps) : null;
    if (best != null && this.running) { const d = cur - best; this.deltaEl.textContent = fmt(d, true); this.deltaEl.className = `lt-delta ${d > 0 ? 'down' : 'up'}`; }
    else { this.deltaEl.textContent = best != null ? `Best ${fmt(best)}` : ''; this.deltaEl.className = 'lt-delta'; }
    const p = best ? Math.min(1, cur / best) : (cur % 60000) / 60000;
    this.ring.style.background = `conic-gradient(${best && cur > best ? 'var(--bad)' : 'var(--accent)'} ${p * 360}deg, rgba(255,255,255,.08) 0)`;
  }
  _laps() {
    const L = this.laps, best = L.length ? Math.min(...L) : 0, worst = L.length > 1 ? Math.max(...L) : -1;
    let tot = 0;
    const rows = L.map((t, i) => { tot += t; return { i, t, tot }; }).reverse();
    clear(this.list).append(...rows.map((r) => h('div', { class: `lt-row ${r.t === best ? 'best' : ''} ${r.t === worst ? 'worst' : ''}` }, h('b', null, r.i + 1), h('span', { class: 'mono' }, fmt(r.t)), h('span', { class: `mono ${r.t === best ? '' : 'down'}` }, r.t === best ? (L.length > 1 ? 'BEST' : '—') : fmt(r.t - best, true)), h('span', { class: 'mono dim' }, fmt(r.tot)))));
    if (!L.length) this.list.append(h('div', { class: 'empty lt-empty' }, icon('timer', 50), 'Press Lap each time you cross the line'));
    const avg = L.length ? L.reduce((a, b) => a + b, 0) / L.length : 0;
    clear(this.trend).append(h('div', { class: 'card-title' }, 'Lap trend'), L.length > 1 ? dotPlot(L.slice(-14).map((x) => x / 1000), { w: 560, h: 110, ref: avg / 1000, invert: true }) : h('div', { class: 'lt-trend-e' }, 'Complete two laps to see the trend'));
    const cons = L.length > 1 ? Math.sqrt(L.reduce((a, b) => a + (b - avg) ** 2, 0) / L.length) : 0;
    clear(this.stats).append(...[['Best', best ? fmt(best) : '—', 'ok'], ['Average', avg ? fmt(avg) : '—', ''], ['Consistency', L.length > 1 ? '±' + fmt(cons) : '—', ''], ['Laps', String(L.length), '']].map(([k, v, c]) => h('div', { class: `lt-stat ${c}` }, h('span', null, k), h('b', null, v))));
  }
  _sessions() {
    const wrap = h('div', { class: 'lt-sessions' });
    const render = () => {
      clear(wrap).append(...(this.sessions.length ? this.sessions.map((s, i) => { const best = s.laps.length ? Math.min(...s.laps) : 0; return h('div', { class: 'lt-sess' }, h('div', { class: 'lt-sess-ic' }, icon('flag', 24)), h('div', { class: 'lt-sess-t' }, h('b', null, `${s.laps.length} laps · best ${best ? fmt(best) : '—'}`), h('span', null, `${s.car} · total ${fmt(s.total)} · ${timeAgo(s.ts)}`)), h('div', { class: 'lt-spark' }, ...s.laps.slice(0, 30).map((l) => h('i', { class: l === best ? 'best' : '', style: { height: Math.max(12, 100 - ((l - best) / (best || 1)) * 400) + '%' } }))), iconButton('trash', () => { this.sessions.splice(i, 1); this.storageSet('sessions', this.sessions); render(); })); }) : [h('div', { class: 'empty' }, icon('clock', 50), 'Finished sessions are saved here when you reset')]));
    };
    render();
    OS.ui.sheet('Sessions', wrap);
  }
}
