// Calculator: expression calculator (safe recursive-descent parser, no eval) with history, memory and keyboard input,
// plus a Gear tool that turns your car's real ratios into speed-at-rpm.
import { OS } from '../os/system.js';
import { App, appBar, useCss } from '../os/app.js';
import { h, icon, clear, segmented, slider, iconButton } from '../os/ui.js';

/** Parse & evaluate + − × ÷ ^ % ( ) √ with precedence. Throws on bad input. */
export function evaluate(src) {
  const s = src.replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-').replace(/π/g, `(${Math.PI})`).replace(/\s+/g, '');
  let i = 0;
  const peek = () => s[i], eat = (c) => { if (s[i] === c) { i++; return true; } return false; };
  const num = () => { const m = /^\d*\.?\d+(e[+-]?\d+)?/i.exec(s.slice(i)); if (!m) throw new Error('Syntax'); i += m[0].length; return parseFloat(m[0]); };
  const atom = () => {
    if (eat('(')) { const v = expr(); if (!eat(')') && i < s.length) throw new Error('Paren'); return v; }
    if (eat('√')) return Math.sqrt(unary());
    if (eat('-')) return -unary();
    if (eat('+')) return unary();
    return num();
  };
  const postfix = () => { let v = atom(); while (peek() === '%') { i++; v /= 100; } return v; };
  const unary = () => { const b = postfix(); if (eat('^')) return Math.pow(b, unary()); return b; };
  const term = () => { let v = unary(); for (;;) { if (eat('*')) v *= unary(); else if (eat('/')) { const d = unary(); if (d === 0) throw new Error('Divide by zero'); v /= d; } else if (peek() === '(' || peek() === '√') v *= unary(); else return v; } };
  const expr = () => { let v = term(); for (;;) { if (eat('+')) v += term(); else if (eat('-')) v -= term(); else return v; } };
  if (!s) return 0;
  const v = expr(); if (i < s.length) throw new Error('Syntax');
  if (!isFinite(v)) throw new Error('Overflow');
  return v;
}
const fmt = (v) => { if (Math.abs(v) >= 1e12 || (Math.abs(v) < 1e-6 && v !== 0)) return v.toExponential(6).replace(/\.?0+e/, 'e'); return String(+v.toPrecision(12)).replace('-', '−'); };

export default class CalculatorApp extends App {
  onCreate() {
    useCss('calculator');
    this.exp = ''; this.justEval = false; this.mem = this.storageGet('mem', 0);
    this.hist = this.storageGet('history', []);
    this.tab = 'calc';
    this.bar = appBar({ title: 'Calculator', onBack: () => OS.wm.back(), actions: [segmented([{ value: 'calc', label: 'Calculator', icon: 'calc' }, { value: 'gear', label: 'Gear tool', icon: 'gear' }], 'calc', (v) => { this.tab = v; this.render(); })] });
    this.bar.showBack(true);
    this.body = h('div', { class: 'ca-body' });
    this.root.append(this.bar, this.body);
    this._key = (e) => {
      if (!this.resumed || this.tab !== 'calc' || e.target.matches('input,textarea')) return;
      const map = { '*': '×', '/': '÷', '-': '−', Enter: '=', '=': '=', Backspace: '⌫', Escape: 'C', Delete: 'C' };
      const k = map[e.key] || e.key;
      if (/^[0-9.+×÷−()%^]$/.test(k) || ['=', '⌫', 'C'].includes(k)) { e.preventDefault(); e.stopPropagation(); this.press(k); }
    };
    window.addEventListener('keydown', this._key, true);
    this.render();
  }
  onDestroy() { window.removeEventListener('keydown', this._key, true); }
  onBack() { if (this.tab === 'gear') { this.tab = 'calc'; this.render(); this.bar.querySelector('.seg').set('calc'); return true; } return false; }
  render() { clear(this.body); if (this.tab === 'gear') this._gear(); else this._calc(); }
  _calc() {
    this.expEl = h('div', { class: 'ca-exp' }); this.resEl = h('div', { class: 'ca-res' });
    this.memEl = h('div', { class: 'ca-mem' });
    const K = (l, cls = '', v = l) => h('button', { class: `ca-k ${cls}`, onClick: () => this.press(v) }, l);
    const pad = h('div', { class: 'ca-pad' },
      K('MC', 'fn sm'), K('MR', 'fn sm'), K('M+', 'fn sm'), K('M−', 'fn sm'), K('√', 'fn sm'),
      K('C', 'fn'), K('(', 'fn'), K(')', 'fn'), K('%', 'fn'), K('÷', 'op'),
      K('7'), K('8'), K('9'), K('^', 'fn', '^'), K('×', 'op'),
      K('4'), K('5'), K('6'), K('π', 'fn'), K('−', 'op'),
      K('1'), K('2'), K('3'), h('button', { class: 'ca-k fn', onClick: () => this.press('⌫') }, icon('backspace', 30)), K('+', 'op'),
      K('±', 'fn'), K('0'), K('.'), K('=', 'ca-eq'));
    this.histEl = h('div', { class: 'ca-hist' });
    this.body.append(h('div', { class: 'ca-main' }, h('div', { class: 'ca-display' }, this.memEl, this.expEl, this.resEl), pad),
      h('div', { class: 'ca-side' }, h('div', { class: 'ca-side-h' }, h('h3', null, 'History'), iconButton('trash', () => { this.hist = []; this.storageSet('history', []); this._hist(); }, { title: 'Clear history' })), this.histEl));
    this._disp(); this._hist();
  }
  press(k) {
    const ops = '+−×÷^';
    if (k === 'C') { this.exp = ''; this.err = null; }
    else if (k === '⌫') { this.exp = this.justEval ? '' : this.exp.slice(0, -1); }
    else if (k === '=') {
      try { const v = evaluate(this.exp); if (this.exp && this.exp !== fmt(v)) { this.hist.unshift({ e: this.exp, r: fmt(v), ts: Date.now() }); this.hist = this.hist.slice(0, 50); this.storageSet('history', this.hist); this._hist(); } this.exp = fmt(v); this.justEval = true; this.err = null; this._disp(true); return; }
      catch (e) { this.err = e.message === 'Divide by zero' ? 'Can’t divide by zero' : 'Invalid expression'; this.resEl?.classList.add('shake'); setTimeout(() => this.resEl?.classList.remove('shake'), 400); }
    }
    else if (k === '±') { this.exp = this.exp.startsWith('−') ? this.exp.slice(1) : '−' + this.exp; }
    else if (k === 'MC') { this.mem = 0; this.storageSet('mem', 0); }
    else if (k === 'MR') { if (this.justEval) this.exp = ''; this.exp += fmt(this.mem); }
    else if (k === 'M+' || k === 'M−') { try { const v = evaluate(this.exp || '0'); this.mem += k === 'M+' ? v : -v; this.storageSet('mem', this.mem); OS.ui.toast(`Memory ${fmt(this.mem)}`); } catch { /* */ } }
    else {
      if (this.justEval && !ops.includes(k) && k !== '%') this.exp = '';
      if (ops.includes(k) && ops.includes(this.exp.slice(-1))) this.exp = this.exp.slice(0, -1);
      if (k === '.') { const last = this.exp.split(/[+−×÷^()]/).pop(); if (last.includes('.')) return; }
      this.exp += k; this.err = null;
    }
    this.justEval = false;
    this._disp();
  }
  _disp(final) {
    if (!this.expEl) return;
    this.expEl.textContent = this.exp || '0'; this.expEl.scrollLeft = 1e6;
    this.expEl.style.fontSize = this.exp.length > 16 ? '44px' : this.exp.length > 11 ? '60px' : '';
    let preview = '';
    if (this.err) preview = this.err; else if (!final && this.exp) { try { const v = evaluate(this.exp); preview = fmt(v) !== this.exp ? '= ' + fmt(v) : ''; } catch { preview = ''; } }
    this.resEl.textContent = preview; this.resEl.classList.toggle('err', !!this.err);
    this.memEl.textContent = this.mem ? `M = ${fmt(this.mem)}` : '';
  }
  _hist() {
    if (!this.histEl) return;
    clear(this.histEl).append(...this.hist.map((x) => h('button', { class: 'ca-hrow', onClick: () => { this.exp = x.r; this.justEval = true; this._disp(true); } }, h('span', null, x.e), h('b', null, '= ' + x.r))));
    if (!this.hist.length) this.histEl.append(h('div', { class: 'dim ca-hempty' }, 'Calculations appear here'));
  }
  _gear() {
    const c = OS.services.vehicle.config, g = c.gearbox;
    let rpm = c.engine.revLimit, tyre = 0.345;
    const out = h('div', { class: 'ca-gears' });
    const calc = () => {
      const sp = (r) => (rpm / (r * g.finalDrive * 60)) * 2 * Math.PI * tyre * 3.6;
      const max = sp(g.ratios[g.ratios.length - 1]);
      clear(out).append(...g.ratios.map((r, i) => { const v = sp(r); return h('div', { class: 'ca-gear' }, h('b', null, i + 1), h('span', { class: 'mono' }, r.toFixed(2)), h('div', { class: 'ca-gbar' }, h('i', { style: { width: (v / max * 100) + '%' } })), h('strong', null, OS.settings.speed(v))); }));
    };
    this.body.append(h('div', { class: 'ca-geartool' },
      h('div', { class: 'card' }, h('div', { class: 'card-title' }, `${c.name} · ${g.gears}-speed ${g.type === 'manual' ? 'manual' : 'automatic'} · final drive ${g.finalDrive.toFixed(2)}`),
        slider({ label: 'Engine speed', min: 1000, max: 9500, step: 100, value: rpm, fmt: (v) => `${v} rpm`, onInput: (v) => { rpm = v; calc(); } }),
        slider({ label: 'Tyre rolling radius', min: 300, max: 400, step: 1, value: tyre * 1000, fmt: (v) => `${v} mm`, onInput: (v) => { tyre = v / 1000; calc(); } }),
        out,
        h('div', { class: 'cf-note' }, 'speed = rpm ÷ (gear × final drive) × 2π × radius. Edit ratios in the Configurator → Gearbox.'))));
    calc();
  }
}
