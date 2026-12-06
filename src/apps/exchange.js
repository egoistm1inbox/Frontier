// Exchange — wallet, calculator and exchange for the OS's digital currencies (Epiccoin for the Marketplace,
// Pigment for Paint, Pixelcoin from games, Gridcoin from driving, Voltcoin for charging, Credits as base).
//   left   · portfolio: total value, assets with live prices, activity ledger
//   centre · Swap / Send / Buy / Convert panels
//   right  · live price chart of the coin in focus + an on-screen keypad that drives every amount field
// Every transaction goes through a review sheet (rate, spread, network fee + speed, quote countdown) and a
// confirmation step. Data and rules live in services/wallet.js.
// C++ port: ExchangeActivity — PortfolioView + ExchangePanel(Swap|Send|Buy|Convert) + Keypad + ReviewSheet.
import { OS } from '../os/system.js';
import { App, appBar, useCss } from '../os/app.js';
import { h, icon, clear, button, segmented, avatar, timeAgo } from '../os/ui.js';
import { COINS, COIN, SPEEDS, SPREAD, fmt, fmtCoin, fmtCR, fmtSmart, coinSvg } from '../services/wallet.js';

const TABS = [{ value: 'swap', label: 'Swap' }, { value: 'send', label: 'Send' }, { value: 'buy', label: 'Buy' }, { value: 'convert', label: 'Convert' }];
const NOTES = ['Entry fee', 'Thanks!', 'Split the bill', 'Race bet', 'Crew tip'];
const QUOTE_S = 20;

const token = (id, size = 40, cls = '') => h('span', { class: `ex-tok ${cls}`, html: coinSvg(id, size) });
const pct = (x) => `${x >= 0 ? '+' : '−'}${fmt(Math.abs(x) * 100, 2)}%`;
const num = (buf) => parseFloat(buf) || 0;
/** Keypad editing of a decimal string buffer, limited to `dec` decimals. */
function press(buf, k, dec) {
  if (k === 'back') return buf.slice(0, -1);
  if (k === 'clear') return '';
  if (k === '.') return !dec || buf.includes('.') ? buf : (buf || '0') + '.';
  if (buf === '0') buf = '';
  const [i, f] = (buf + k).split('.');
  if (f !== undefined && f.length > dec) return buf;
  if (i.length > 9) return buf;
  return buf + k;
}
/** Show a buffer with thousands separators, keeping a trailing "." / zeros the user typed. */
function show(buf) {
  if (!buf) return '0';
  const [i, f] = buf.split('.');
  return Number(i || 0).toLocaleString('en-US') + (f !== undefined ? '.' + f : '');
}
const toBuf = (n, dec) => { if (!(n > 0)) return ''; const s = n.toFixed(dec); return dec ? s.replace(/\.?0+$/, '') : s; };

export default class ExchangeApp extends App {
  onCreate(intent) {
    useCss('exchange');
    this.W = OS.services.wallet;
    this.tab = 'swap'; this.range = 'D'; this.left = 'assets'; this.focus = 'PGM';
    this.sw = { from: 'EPC', to: 'PGM', buf: '', side: 'from' };
    this.sd = { coin: 'EPC', buf: '', unit: 'coin', to: null, note: '' };
    this.by = { coin: 'PGM', buf: '', unit: 'cr' };
    this.cv = { coin: 'EPC', buf: '100' };
    this.review = null;

    this.bar = appBar({ title: 'Exchange', subtitle: 'Digital currencies · live rates', onBack: () => OS.wm.back() });
    this.netBtn = button('', { variant: 'tonal', small: true, icon: 'bolt', cls: 'ex-net', onClick: () => this._cycleSpeed() });
    this.bar.querySelector('.appbar-actions').append(this.netBtn);

    // left · portfolio
    this.totalEl = h('div', { class: 'ex-total' });
    this.leftSeg = segmented([{ value: 'assets', label: 'Assets' }, { value: 'activity', label: 'Activity' }], this.left, (v) => { this.left = v; this._renderList(); }, 'ex-lseg');
    this.listEl = h('div', { class: 'ex-list' });
    const leftCol = h('aside', { class: 'ex-left' }, this.totalEl, this.leftSeg, this.listEl);

    // centre · panels
    this.tabSeg = segmented(TABS, this.tab, (v) => this.setTab(v), 'ex-tabs');
    this.panel = h('div', { class: 'ex-panel' });
    const mid = h('section', { class: 'ex-mid' }, this.tabSeg, this.panel);

    // right · chart + keypad
    this.chartHead = h('div', { class: 'ex-chead' });
    this.chartSvg = h('div', { class: 'ex-chart' });
    this.rangeSeg = segmented([{ value: 'H', label: '1H' }, { value: 'D', label: '1D' }, { value: 'W', label: '1W' }], this.range, (v) => { this.range = v; this._renderChart(); }, 'ex-range');
    this.chartFoot = h('div', { class: 'ex-cfoot' });
    const chart = h('div', { class: 'ex-card ex-chartcard' }, this.chartHead, this.chartSvg, h('div', { class: 'ex-crow' }, this.chartFoot, this.rangeSeg));
    this.quick = h('div', { class: 'ex-quick' });
    const keys = h('div', { class: 'ex-keys' }, ...['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'back'].map((k) =>
      h('button', { class: `ex-key ${k === 'back' ? 'k-back' : ''}`, onClick: () => this.key(k), onContextmenu: (e) => { e.preventDefault(); if (k === 'back') this.key('clear'); } }, k === 'back' ? icon('backspace', 34) : k === '.' ? h('span', { class: 'k-dot' }) : k)));
    const pad = h('div', { class: 'ex-card ex-pad' }, this.quick, keys);
    const right = h('aside', { class: 'ex-right' }, chart, pad);

    this.body = h('div', { class: 'ex-body' }, leftCol, mid, right);
    this.root.append(this.bar, this.body);

    this.listen('wallet:rates', () => { this._renderTotal(); if (this.left === 'assets') this._renderList(); this._renderChart(); if (!this.review) this._renderPanel(true); });
    this.listen('wallet:changed', () => { this._renderTotal(); this._renderList(); if (!this.review) this._renderPanel(true); });
    this.every(1000, () => this._quoteTick());
    this._onKey = (e) => {
      if (!this.resumed || /INPUT|TEXTAREA/.test(e.target?.tagName)) return;
      if (/^[0-9]$/.test(e.key)) this.key(e.key);
      else if (e.key === '.' || e.key === ',') this.key('.');
      else if (e.key === 'Backspace') this.key('back');
      else if (e.key === 'Escape' && this.review) this.closeReview();
      else if (e.key === 'Enter') (this.review ? this.reviewCta : this.cta)?.click();
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', this._onKey);

    this._renderNet(); this._renderTotal(); this._renderList();
    this.setTab(this.tab);
    if (intent) this.onIntent(intent);
  }
  onDestroy() { window.removeEventListener('keydown', this._onKey); }
  onBack() { if (this.review) { this.closeReview(); return true; } return false; }

  /** Intents: {tab, coin, amount, to, from} */
  onIntent(it = {}) {
    const dec = (c) => COIN[c]?.dec ?? 2, up = (n, c) => toBuf(Math.ceil(n * 10 ** dec(c)) / 10 ** dec(c), dec(c));
    if (it.tab === 'buy') { if (COIN[it.coin] && it.coin !== 'CR') this.by.coin = it.coin; if (it.amount) { this.by.unit = 'coin'; this.by.buf = up(it.amount, this.by.coin); } }
    if (it.tab === 'send') { if (it.to) this.sd.to = it.to; if (COIN[it.coin]) this.sd.coin = it.coin; if (it.amount) { this.sd.unit = 'coin'; this.sd.buf = up(it.amount, this.sd.coin); } }
    if (it.tab === 'swap') { if (COIN[it.from]) this.sw.from = it.from; if (COIN[it.coin] && it.coin !== this.sw.from) this.sw.to = it.coin; if (it.amount) { this.sw.side = 'to'; this.sw.buf = up(it.amount, this.sw.to); } }
    if (it.tab === 'convert' && COIN[it.coin]) this.cv.coin = it.coin;
    if (this.review) this.closeReview();
    this.setTab(it.tab && TABS.some((t) => t.value === it.tab) ? it.tab : this.tab);
  }

  setTab(t) {
    this.tab = t; this.tabSeg.set(t);
    this.focus = this._panelCoin();
    this._renderPanel(); this._renderChart(); this._renderQuick();
  }
  _panelCoin() { return { swap: this.sw.to, send: this.sd.coin, buy: this.by.coin, convert: this.cv.coin }[this.tab]; }

  /* ------------------------------- keypad ------------------------------- */
  /** The buffer the keypad currently edits: {get, set, dec} */
  _target() {
    const s = this;
    switch (this.tab) {
      case 'swap': return { st: s.sw, dec: COIN[s.sw.side === 'from' ? s.sw.from : s.sw.to].dec };
      case 'send': return { st: s.sd, dec: s.sd.unit === 'cr' ? 2 : COIN[s.sd.coin].dec };
      case 'buy': return { st: s.by, dec: s.by.unit === 'cr' ? 2 : COIN[s.by.coin].dec };
      default: return { st: s.cv, dec: COIN[s.cv.coin].dec };
    }
  }
  key(k) {
    if (this.review) return;
    const t = this._target();
    const nb = press(t.st.buf, k, t.dec);
    if (nb === t.st.buf) { if (k !== 'back' || t.st.buf) OS.audio?.uiSound('error'); return; }
    t.st.buf = nb; OS.audio?.uiSound('tap');
    this._renderPanel(true);
  }
  _renderQuick() {
    const fr = this.tab === 'convert' ? [] : [[0.25, '25%'], [0.5, '50%'], [0.75, '75%'], [1, 'Max']];
    clear(this.quick).append(...fr.map(([f, l]) => h('button', { class: 'ex-qchip', onClick: () => this._fraction(f) }, l)),
      this.tab === 'convert' ? h('div', { class: 'ex-qnote' }, icon('calc', 20), 'Calculator — type any amount') : null,
      h('button', { class: 'ex-qchip ex-qclr', onClick: () => this.key('clear') }, 'Clear'));
  }
  _fraction(f) {
    const W = this.W;
    if (this.tab === 'swap') { const m = W.max(this.sw.from) * f; this.sw.side = 'from'; this.sw.buf = toBuf(W.round(m, this.sw.from), COIN[this.sw.from].dec); }
    if (this.tab === 'send') { const m = W.round(W.max(this.sd.coin) * f, this.sd.coin); this.sd.buf = this.sd.unit === 'cr' ? toBuf(Math.floor(W.value(this.sd.coin, m) * 100) / 100, 2) : toBuf(m, COIN[this.sd.coin].dec); }
    if (this.tab === 'buy') { const m = Math.floor(W.max('CR') * f * 100) / 100; this.by.buf = this.by.unit === 'cr' ? toBuf(m, 2) : toBuf(W.round(m * W.rate('CR', this.by.coin) * (1 - SPREAD.buy), this.by.coin), COIN[this.by.coin].dec); }
    OS.audio?.uiSound('tap'); this._renderPanel(true);
  }

  /* ------------------------------ portfolio ----------------------------- */
  _renderTotal() {
    const W = this.W, ch = W.totalChange();
    clear(this.totalEl).append(
      h('div', { class: 'ex-tl' }, icon('wallet', 22), 'Portfolio', h('span', { class: 'ex-grow' }), h('span', { class: 'ex-owner' }, OS.settings.get('driverName') || 'Driver')),
      h('div', { class: 'ex-tv' }, fmt(W.total(), 2), h('small', null, 'CR')),
      h('div', { class: `ex-tc ${ch >= 0 ? 'up' : 'down'}` }, icon(ch >= 0 ? 'arrowUpRight' : 'arrowDownLeft', 18), `${pct(ch)} today`));
  }
  _renderList() {
    const W = this.W;
    if (this.left === 'assets') {
      clear(this.listEl).append(...COINS.map((c) => {
        const ch = W.change(c.id);
        return h('button', { class: `ex-asset ${this.focus === c.id ? 'on' : ''}`, onClick: () => this._focusCoin(c.id) },
          token(c.id, 46),
          h('div', { class: 'ex-an' }, h('b', null, c.name), h('small', null, c.use)),
          h('div', { class: 'ex-av' }, h('b', null, fmtCoin(W.balance(c.id), c.id)),
            h('small', null, c.id === 'CR' ? 'Base currency' : fmtCR(W.value(c.id)), c.vol ? h('i', { class: ch >= 0 ? 'up' : 'down' }, pct(ch)) : null)));
      }));
    } else {
      const A = W.activity;
      if (!A.length) { clear(this.listEl).append(h('div', { class: 'ex-empty' }, icon('clock', 40), 'No activity yet', h('small', null, 'Swaps, transfers, rewards and in-app spending show up here.'))); return; }
      const ic = { swap: 'swapV', buy: 'plus', send: 'arrowUpRight', spend: 'store', earn: 'arrowDownLeft' };
      clear(this.listEl).append(...A.map((a) => h('div', { class: `ex-act t-${a.type}` },
        h('span', { class: 'ex-actic' }, icon(ic[a.type] || 'coins', 22), h('span', { class: 'ex-actcoin', html: coinSvg(a.coin, 18) })),
        h('div', { class: 'ex-an' }, h('b', null, a.title), h('small', null, `${a.sub ? a.sub + ' · ' : ''}${timeAgo(a.ts)}`)),
        h('b', { class: `ex-amt ${a.amount >= 0 ? 'up' : ''}` }, `${a.amount >= 0 ? '+' : '−'}${fmtCoin(Math.abs(a.amount), a.coin)}`))));
    }
  }
  _focusCoin(id) {
    this.focus = id;
    // also point the active panel at it where that makes sense
    if (this.tab === 'swap' && id !== this.sw.from) this.sw.to = id;
    if (this.tab === 'send') this.sd.coin = id;
    if (this.tab === 'buy' && id !== 'CR') this.by.coin = id;
    if (this.tab === 'convert') { this.cv.coin = id; }
    this._renderList(); this._renderPanel(); this._renderChart();
  }

  /* -------------------------------- chart -------------------------------- */
  _renderChart() {
    const W = this.W, id = this.focus, c = COIN[id];
    const s = id === 'CR' ? this._crSeries() : W.history(id, this.range);
    const ch = id === 'CR' ? 0 : W.change(id, this.range);
    const quote = id === 'CR' ? 'EPC' : 'CR';
    clear(this.chartHead).append(token(id, 48),
      h('div', { class: 'ex-an' }, h('b', null, c.name), h('small', null, `${id} · ${c.use}`)),
      h('div', { class: 'ex-av' }, h('b', null, `${fmt(id === 'CR' ? W.rate('CR', 'EPC') : W.price(id), id === 'PXC' || id === 'CR' ? 4 : 2)} ${quote}`), h('i', { class: ch >= 0 ? 'up' : 'down' }, pct(ch))));
    const Wd = 420, Ht = 150, lo = Math.min(...s), hi = Math.max(...s), span = hi - lo || hi * 0.01 || 1;
    const pts = s.map((v, i) => [(i / (s.length - 1)) * Wd, 8 + (1 - (v - lo) / span) * (Ht - 16)]);
    const line = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join('');
    const [lx, ly] = pts[pts.length - 1];
    this.chartSvg.innerHTML = `<svg viewBox="0 0 ${Wd} ${Ht}" preserveAspectRatio="none" width="100%" height="100%">
      <path d="${line}L${Wd} ${Ht}L0 ${Ht}Z" fill="${c.color}" opacity=".08"/>
      <path d="${line}" fill="none" stroke="${c.color}" stroke-width="2.2" vector-effect="non-scaling-stroke" stroke-linejoin="round"/>
      <line x1="0" x2="${Wd}" y1="${ly.toFixed(1)}" y2="${ly.toFixed(1)}" stroke="${c.color}" stroke-dasharray="3 5" opacity=".35" vector-effect="non-scaling-stroke"/></svg>
      <span class="ex-cdot" style="left:${(lx / Wd) * 100}%;top:${(ly / Ht) * 100}%;background:${c.color}"></span>`;
    const dp = id === 'PXC' || id === 'CR' ? 4 : 2;
    clear(this.chartFoot).append(h('span', null, 'High ', h('b', null, fmt(hi, dp))), h('span', null, 'Low ', h('b', null, fmt(lo, dp))));
  }
  _crSeries() { const s = this.W.history('EPC', this.range); return s.map((v) => 1 / v); }

  /* -------------------------------- panels ------------------------------- */
  _renderPanel(soft) {
    const fn = { swap: this._swap, send: this._send, buy: this._buy, convert: this._convert }[this.tab];
    const scroll = this.panel.scrollTop;
    clear(this.panel).append(fn.call(this));
    if (soft) this.panel.scrollTop = scroll;
    const f = this._panelCoin(); if (f !== this.focus && !soft) { this.focus = f; }
    if (!soft) this._renderList();
  }
  _chip(id, onClick, cls = '') { return h('button', { class: `ex-chip ${cls}`, onClick }, token(id, 34), h('b', null, id), icon('chevDown', 20)); }
  _amount(text, unit, active, cls = '') { return h('div', { class: `ex-amount ${active ? 'on' : ''} ${cls}` }, h('span', null, text), unit ? h('small', null, unit) : null, active ? h('i', { class: 'ex-caret' }) : null); }
  _ctaBtn(label, ok, onClick, ic) { this.cta = button(label, { cls: 'ex-cta', icon: ic, disabled: !ok, onClick }); return this.cta; }

  // --- Swap: sell box / flip / buy box (reference: Swap card) ---
  _swapQuote() {
    const W = this.W, S = this.sw;
    let amt = num(S.buf);
    if (S.side === 'to') amt = amt ? W.round(amt / (W.rate(S.from, S.to) * (1 - SPREAD.swap)) + 10 ** -COIN[S.from].dec, S.from) : 0;
    return W.quote(S.from, S.to, amt, 'swap');
  }
  _swap() {
    const W = this.W, S = this.sw, q = this._swapQuote();
    const sell = h('div', { class: `ex-box ${S.side === 'from' ? 'on' : ''}`, onClick: () => { if (S.side !== 'from') { S.side = 'from'; S.buf = toBuf(q.amount, COIN[S.from].dec); this._renderPanel(true); } } },
      h('div', { class: 'ex-bl' }, 'Sell'),
      h('div', { class: 'ex-brow' }, this._amount(S.side === 'from' ? show(S.buf) : fmtSmart(q.amount, S.from), '', S.side === 'from'), this._chip(S.from, (e) => { e.stopPropagation(); this._pick('from'); })),
      h('div', { class: 'ex-bf' }, h('span', null, `≈ ${fmtCR(q.valueCR)}`), h('span', { class: 'ex-grow' }),
        h('span', null, `${fmtSmart(W.balance(S.from), S.from)} ${S.from}`), h('button', { class: 'ex-max', onClick: (e) => { e.stopPropagation(); this._fraction(1); } }, 'Max')));
    const buy = h('div', { class: `ex-box ${S.side === 'to' ? 'on' : ''}`, onClick: () => { if (S.side !== 'to') { S.side = 'to'; S.buf = toBuf(q.receive, COIN[S.to].dec); this._renderPanel(true); } } },
      h('div', { class: 'ex-bl' }, 'Buy'),
      h('div', { class: 'ex-brow' }, this._amount(S.side === 'to' ? show(S.buf) : fmtSmart(q.receive, S.to), '', S.side === 'to'), this._chip(S.to, (e) => { e.stopPropagation(); this._pick('to'); })),
      h('div', { class: 'ex-bf' }, h('span', null, `≈ ${fmtCR(W.value(S.to, q.receive))}`), q.amount ? h('span', { class: 'ex-dim' }, ` (−${fmt(SPREAD.swap * 100, 1)}% spread)`) : null, h('span', { class: 'ex-grow' }),
        h('span', null, `${fmtSmart(W.balance(S.to), S.to)} ${S.to}`)));
    const flip = h('button', { class: 'ex-flip', title: 'Switch', onClick: () => { const amt = S.side === 'from' ? q.receive : q.amount; [S.from, S.to] = [S.to, S.from]; S.side = 'from'; S.buf = toBuf(W.round(amt, S.from), COIN[S.from].dec); flip.classList.add('spin'); OS.audio?.uiSound('toggle'); setTimeout(() => this.setTab('swap'), 160); } }, icon('swapV', 26));
    const st = !q.amount ? ['Enter an amount', false] : !q.ok ? [`Insufficient ${COIN[S.from].name}`, false] : ['Review swap', true];
    return h('div', { class: 'ex-swap' },
      h('div', { class: 'ex-stack' }, sell, flip, buy),
      this._ctaBtn(st[0], st[1], () => this.openReview(q)),
      h('div', { class: 'ex-rate' }, h('span', null, `1 ${S.to} = ${fmt(W.rate(S.to, S.from), 4)} ${S.from}`), h('span', { class: 'ex-dim' }, ` (${fmtCR(W.price(S.to))})`),
        h('i', { class: 'ex-sep' }), h('button', { class: 'ex-feebtn', onClick: () => this._cycleSpeed() }, icon('bolt', 16), `${fmtCR(W.speedOf().fee)} · ${W.speedOf().label}`, icon('chevDown', 16))),
      this._useNote(S.to));
  }
  _useNote(id) {
    const c = COIN[id]; if (!c.app) return h('div', { class: 'ex-use' }, icon('info', 18), `${c.name}: ${c.use.toLowerCase()}.`);
    return h('div', { class: 'ex-use' }, icon('info', 18), `${c.name} is spent in ${c.appLabel}.`, h('button', { onClick: () => OS.launch(c.app) }, `Open ${c.appLabel}`, icon('chevRight', 16)));
  }

  // --- Send: recipient, big amount, asset row, note chips (reference: Send) ---
  _sendQuote() {
    const W = this.W, S = this.sd;
    let amt = num(S.buf);
    if (S.unit === 'cr') amt = W.round(amt / W.price(S.coin), S.coin);
    return W.quote(S.coin, S.coin, amt, 'send');
  }
  _send() {
    const W = this.W, S = this.sd, C = OS.services.contacts, q = this._sendQuote();
    const p = S.to ? C.person(S.to) : null;
    const to = h('button', { class: 'ex-to', onClick: () => this._pickPerson() }, h('span', { class: 'ex-tol' }, 'To'),
      p ? h('span', { class: 'ex-tochip' }, avatar(p.name, 32), p.name, p.online ? h('i', { class: 'ex-on' }) : null) : h('span', { class: 'ex-dim' }, 'Choose a driver'),
      h('span', { class: 'ex-grow' }), icon('chevRight', 22));
    const big = S.unit === 'cr' ? [show(S.buf), 'CR'] : [show(S.buf), S.coin];
    const sub = S.unit === 'cr' ? `${fmtSmart(q.amount, S.coin)} ${S.coin}` : fmtCR(q.valueCR);
    const asset = h('div', { class: 'ex-assetrow', onClick: () => this._pick('send') }, token(S.coin, 48),
      h('div', { class: 'ex-an' }, h('b', null, COIN[S.coin].name), h('small', null, `${fmtCoin(W.balance(S.coin), S.coin)} available`)),
      h('button', { class: 'ex-pill', onClick: (e) => { e.stopPropagation(); this._fraction(1); } }, 'Use max'), icon('chevDown', 20));
    const notes = h('div', { class: 'ex-notes' }, ...NOTES.map((n) => h('button', { class: `ex-note ${S.note === n ? 'on' : ''}`, onClick: () => { S.note = S.note === n ? '' : n; this._renderPanel(true); } }, n)));
    const st = !p ? ['Choose a recipient', false] : !q.amount ? ['Enter an amount', false] : !q.ok ? [`Insufficient ${COIN[S.coin].name}`, false] : ['Continue', true];
    return h('div', { class: 'ex-send' }, to,
      h('div', { class: 'ex-hero' }, this._amount(big[0], big[1], true, 'xl'),
        h('button', { class: 'ex-unit', onClick: () => { S.buf = S.unit === 'cr' ? toBuf(q.amount, COIN[S.coin].dec) : toBuf(Math.round(q.valueCR * 100) / 100, 2); S.unit = S.unit === 'cr' ? 'coin' : 'cr'; this._renderPanel(true); } }, h('span', { html: coinSvg(S.coin, 18) }), sub, icon('swapV', 18))),
      asset, h('div', { class: 'ex-sub' }, 'Note'), notes,
      this._ctaBtn(st[0], st[1], () => this.openReview(q, { to: S.to, toName: p.name, note: S.note })),
      h('div', { class: 'ex-rate' }, h('span', { class: 'ex-dim' }, 'Transfers arrive as a message in Messages · network fee '), h('button', { class: 'ex-feebtn', onClick: () => this._cycleSpeed() }, `${fmtCR(W.speedOf().fee)} · ${W.speedOf().label}`, icon('chevDown', 16))));
  }

  // --- Buy: big CR amount, MAX / unit pills, asset row (reference: amount + keypad) ---
  _buyQuote() {
    const W = this.W, S = this.by;
    let cr = num(S.buf);
    if (S.unit === 'coin') cr = cr ? Math.ceil((cr * W.rate(S.coin, 'CR') / (1 - SPREAD.buy)) * 100) / 100 : 0;
    return W.quote('CR', S.coin, cr, 'buy');
  }
  _buy() {
    const W = this.W, S = this.by, q = this._buyQuote(), c = COIN[S.coin], ch = W.change(S.coin);
    const big = S.unit === 'cr' ? [show(S.buf), 'CR'] : [show(S.buf), S.coin];
    const sub = S.unit === 'cr' ? `${fmtSmart(q.receive, S.coin)} ${S.coin}` : `${fmtCR(q.amount)}`;
    const pills = h('div', { class: 'ex-pills' },
      h('button', { class: 'ex-pill', onClick: () => this._fraction(1) }, 'MAX'),
      h('button', { class: 'ex-pill', onClick: () => { S.buf = S.unit === 'cr' ? toBuf(q.receive, c.dec) : toBuf(q.amount, 2); S.unit = S.unit === 'cr' ? 'coin' : 'cr'; this._renderPanel(true); } }, S.unit === 'cr' ? 'CR' : S.coin, icon('swapH', 20)));
    const asset = h('div', { class: 'ex-assetrow', onClick: () => this._pick('buy') }, token(S.coin, 48),
      h('div', { class: 'ex-an' }, h('b', null, c.name), h('small', null, S.coin)),
      h('div', { class: 'ex-av' }, h('b', null, `${fmt(W.price(S.coin), S.coin === 'PXC' ? 4 : 2)} CR`), h('i', { class: ch >= 0 ? 'up' : 'down' }, pct(ch))), icon('chevDown', 20));
    const st = !q.amount ? ['Enter an amount', false] : !q.ok ? ['Not enough Credits', false] : ['Continue', true];
    return h('div', { class: 'ex-buy' },
      h('div', { class: 'ex-hero' }, this._amount(big[0], big[1], true, 'xl'), h('div', { class: 'ex-herosub' }, `≈ ${sub}`)),
      pills, asset,
      h('div', { class: 'ex-pay' }, icon('wallet', 22), h('span', null, 'Pay with ', h('b', null, 'Credits')), h('span', { class: 'ex-grow' }), h('span', { class: 'ex-dim' }, `${fmtCR(W.balance('CR'))} available`)),
      this._ctaBtn(st[0], st[1], () => this.openReview(q)),
      this._useNote(S.coin));
  }

  // --- Convert: calculator — one amount, every currency ---
  _convert() {
    const W = this.W, S = this.cv, a = num(S.buf), src = COIN[S.coin];
    const head = h('div', { class: 'ex-box on ex-cvbox' }, h('div', { class: 'ex-bl' }, 'Amount'),
      h('div', { class: 'ex-brow' }, this._amount(show(S.buf), '', true), this._chip(S.coin, () => this._pick('convert'))),
      h('div', { class: 'ex-bf' }, h('span', null, `≈ ${fmtCR(W.value(S.coin, a))}`), h('span', { class: 'ex-grow' }), h('span', { class: 'ex-dim' }, 'Mid-market rates · live')));
    const rows = COINS.filter((c) => c.id !== S.coin).map((c) => {
      const v = a * W.rate(S.coin, c.id);
      return h('div', { class: 'ex-cvrow' }, token(c.id, 44),
        h('div', { class: 'ex-an' }, h('b', null, c.name), h('small', null, `1 ${src.id} = ${fmt(W.rate(S.coin, c.id), 4)} ${c.id}`)),
        h('b', { class: 'ex-cvv' }, fmt(v, Math.max(c.dec, v && v < 1 ? 4 : c.dec)), h('small', null, c.id)),
        h('button', { class: 'ex-pill sm', title: 'Use as amount', onClick: () => { S.coin = c.id; S.buf = toBuf(W.round(v, c.id), c.dec); this.focus = c.id; this._renderPanel(); this._renderChart(); } }, icon('swapV', 18)),
        h('button', { class: 'ex-pill sm', onClick: () => { this.sw.from = S.coin; this.sw.to = c.id; this.sw.side = 'from'; this.sw.buf = toBuf(Math.min(a, W.max(S.coin)), src.dec); this.setTab('swap'); } }, 'Swap'));
    });
    return h('div', { class: 'ex-convert' }, head, h('div', { class: 'ex-cvlist' }, ...rows),
      h('div', { class: 'ex-rate' }, h('span', { class: 'ex-dim' }, `Swaps include a ${fmt(SPREAD.swap * 100, 1)}% spread · buying with Credits ${fmt(SPREAD.buy * 100, 0)}%`)));
  }

  /* ------------------------------- pickers ------------------------------- */
  _pick(which) {
    const W = this.W;
    const cur = { from: this.sw.from, to: this.sw.to, send: this.sd.coin, buy: this.by.coin, convert: this.cv.coin }[which];
    const list = COINS.filter((c) => !(which === 'buy' && c.id === 'CR'));
    let close;
    const body = h('div', { class: 'ex-picklist' }, ...list.map((c) => h('button', { class: `ex-pickrow ${c.id === cur ? 'on' : ''}`, onClick: () => { close?.(); this._setCoin(which, c.id); } },
      token(c.id, 48), h('div', { class: 'ex-an' }, h('b', null, `${c.name}`), h('small', null, `${c.id} · ${c.use}`)),
      h('div', { class: 'ex-av' }, h('b', null, fmtCoin(W.balance(c.id), c.id)), h('small', null, c.id === 'CR' ? '1.00 CR' : `${fmt(W.price(c.id), c.id === 'PXC' ? 4 : 2)} CR`)),
      c.id === cur ? icon('check', 24) : null)));
    close = OS.ui.sheet('Choose a currency', body);
  }
  _setCoin(which, id) {
    const S = this.sw;
    if (which === 'from') { if (id === S.to) S.to = S.from; S.from = id; if (S.side === 'from') S.buf = ''; }
    if (which === 'to') { if (id === S.from) S.from = S.to; S.to = id; if (S.side === 'to') S.buf = ''; }
    if (which === 'send') { this.sd.coin = id; this.sd.buf = ''; }
    if (which === 'buy') { this.by.coin = id; if (this.by.unit === 'coin') this.by.buf = ''; }
    if (which === 'convert') this.cv.coin = id;
    OS.audio?.uiSound('tap');
    this.setTab(this.tab);
  }
  _pickPerson() {
    const C = OS.services.contacts;
    const ids = [...new Set([...C.favorites, ...C.contacts])].filter((id) => !C.blocked.includes(id));
    let close;
    const row = (id) => { const p = C.person(id); return h('button', { class: `ex-pickrow ${this.sd.to === id ? 'on' : ''}`, onClick: () => { close?.(); this.sd.to = id; this._renderPanel(true); } },
      h('span', { class: 'ex-av-wrap' }, avatar(p.name, 46), p.online ? h('i', { class: 'ex-on' }) : null),
      h('div', { class: 'ex-an' }, h('b', null, p.name), h('small', null, `@${p.handle}${p.bio ? ' · ' + p.bio : ''}`)),
      C.favorites.includes(id) ? icon('starFill', 20) : null, this.sd.to === id ? icon('check', 24) : null); };
    const list = h('div', { class: 'ex-picklist' });
    const search = h('input', { class: 'field ex-search', placeholder: 'Search drivers', onInput: () => fill(search.value) });
    const fill = (q = '') => { q = q.toLowerCase(); clear(list).append(...ids.filter((id) => { const p = C.person(id); return !q || p.name.toLowerCase().includes(q) || p.handle.toLowerCase().includes(q); }).map(row)); };
    fill();
    close = OS.ui.sheet('Send to', h('div', { class: 'ex-pickwrap' }, search, list));
  }
  _cycleSpeed() {
    const i = SPEEDS.findIndex((s) => s.id === this.W.speed);
    this.W.setSpeed(SPEEDS[(i + 1) % SPEEDS.length].id);
    OS.audio?.uiSound('toggle');
    this._renderNet(); this._renderPanel(true);
    if (this.review) this._renderReview();
  }
  _renderNet() { const s = this.W.speedOf(); this.netBtn.querySelector('span:last-child')?.remove(); this.netBtn.append(h('span', null, `Network · ${s.label}`)); }

  /* ------------------------------- review -------------------------------- */
  openReview(q, extra = {}) {
    this.review = { q, extra, left: QUOTE_S, state: 'review' };
    this.scrim = h('div', { class: 'ex-scrim', onClick: (e) => { if (e.target === this.scrim && this.review?.state !== 'busy') this.closeReview(); } });
    this.root.append(this.scrim);
    this._renderReview();
    requestAnimationFrame(() => this.scrim.classList.add('show'));
  }
  closeReview() {
    const s = this.scrim; this.review = null; this.reviewCta = null;
    if (s) { s.classList.remove('show'); setTimeout(() => s.remove(), 220); }
    this._renderPanel(true);
  }
  _quoteTick() {
    const R = this.review; if (!R || R.state !== 'review') return;
    R.left--;
    if (R.left <= 0) { const q = R.q; R.q = this.W.quote(q.from, q.to, q.amount, q.kind, this.W.speed); R.left = QUOTE_S; R.refreshed = true; this._renderReview(); }
    else { const el = this.scrim?.querySelector('.ex-qt'); if (el) el.textContent = `Quote refreshes in ${R.left} s`; }
  }
  _renderReview() {
    const R = this.review; if (!R || !this.scrim) return;
    const W = this.W;
    if (R.state === 'review' && R.q.speed !== W.speed) R.q = W.quote(R.q.from, R.q.to, R.q.amount, R.q.kind, W.speed);
    const q = R.q, x = R.extra, from = COIN[q.from], to = COIN[q.to];
    const card = h('div', { class: 'ex-review' });
    if (R.state === 'done') {
      const e = R.entry, send = q.kind === 'send';
      const app = !send && to.app;
      card.classList.add('done');
      card.append(h('div', { class: 'ex-okc' }, icon('check', 54)),
        h('div', { class: 'ex-rt' }, send ? `Sent to ${x.toName}` : q.kind === 'buy' ? 'Purchase complete' : 'Swap complete'),
        h('div', { class: 'ex-rbig' }, send ? `${fmtSmart(q.amount, q.from)} ${q.from}` : `+${fmtSmart(e.amount, q.to)} ${q.to}`),
        h('div', { class: 'ex-rsmall' }, send ? `${fmtCR(q.valueCR)} · delivered as a message` : `New balance ${fmtCoin(W.balance(q.to), q.to)}`),
        h('div', { class: 'ex-ractions' },
          send ? button('Open chat', { variant: 'tonal', icon: 'comment', onClick: () => { const c = OS.services.contacts.dmWith(x.to); this.closeReview(); OS.launch('messaging', { conv: c.id }); } })
            : app ? button(`Open ${to.appLabel}`, { variant: 'tonal', icon: to.app === 'paint' ? 'brush' : 'store', onClick: () => { this.closeReview(); OS.launch(to.app); } }) : null,
          this.reviewCta = button('Done', { cls: 'ex-cta', onClick: () => this.closeReview() })));
      clear(this.scrim).append(card); return;
    }
    const busy = R.state === 'busy', sp = W.speedOf();
    const rows = [];
    const rowEl = (k, v, cls = '') => h('div', { class: `ex-rr ${cls}` }, h('span', null, k), h('b', null, v));
    let title, big, bigLabel, head;
    if (q.kind === 'send') {
      const p = OS.services.contacts.person(x.to);
      head = h('span', { class: 'ex-rav' }, avatar(p.name, 64));
      title = `Confirm transfer to ${p.name}`;
      rows.push(rowEl('Total value', fmtCR(q.valueCR)), rowEl(`Send ${q.from}`, h('span', { class: 'ex-rcoin' }, h('span', { html: coinSvg(q.from, 20) }), fmtSmart(q.amount, q.from))),
        rowEl('From', h('span', { class: 'ex-rcoin' }, avatar(OS.settings.get('driverName') || 'Driver', 24), `${OS.settings.get('driverName') || 'Driver'} · Wallet`)));
      if (x.note) rows.push(rowEl('Note', x.note));
    } else {
      title = q.kind === 'buy' ? 'Review purchase' : 'Review swap';
      bigLabel = 'Estimated amount to receive';
      big = `${fmtSmart(q.receive, q.to)} ${q.to}`;
      rows.push(rowEl('Rate', `1 ${q.to} = ${fmt(1 / q.rate, 4)} ${q.from}`), rowEl('Spread', `${fmt(q.spread * 100, 1)}%`), rowEl('You pay', fmtCoin(q.amount, q.from)), rowEl('Total value', fmtCR(q.valueCR)));
    }
    rows.push(rowEl('Network fee', `${fmt(q.fee, Math.max(2, from.dec))} ${q.from} · ${fmtCR(q.feeCR)}`));
    const pair = q.kind === 'send' ? null : h('div', { class: 'ex-pair' },
      h('div', null, token(q.from, 40), h('div', { class: 'ex-an' }, h('b', null, from.name), h('small', null, q.from))),
      h('span', { class: 'ex-pairarrow' }, icon('chevRight', 22)),
      h('div', { class: 'r' }, h('div', { class: 'ex-an' }, h('b', null, to.name), h('small', null, q.to)), token(q.to, 40)));
    const speeds = h('div', { class: 'ex-speeds' }, ...SPEEDS.map((s) => h('button', { class: `ex-speed ${s.id === sp.id ? 'on' : ''}`, disabled: busy, onClick: () => { W.setSpeed(s.id); this._renderNet(); this._renderReview(); } },
      h('b', null, s.label), h('small', null, `${fmtCR(s.fee)} · ${s.eta}`))));
    const ok = q.ok;
    this.reviewCta = button(busy ? 'Confirming…' : ok ? 'Confirm' : `Insufficient ${from.name}`, { cls: 'ex-cta', icon: busy ? null : 'fingerprint', disabled: busy || !ok, onClick: () => this._confirm() });
    card.append(
      h('div', { class: 'ex-rhead' }, h('button', { class: 'ex-rback', disabled: busy, onClick: () => this.closeReview() }, icon('back', 24)), h('b', null, q.kind === 'send' ? 'Send' : title), h('button', { class: 'ex-rcancel', disabled: busy, onClick: () => this.closeReview() }, 'Cancel')),
      head || null,
      q.kind === 'send' ? h('div', { class: 'ex-rt' }, title) : h('div', { class: 'ex-rlabel' }, bigLabel),
      big ? h('div', { class: 'ex-rbig' }, big) : null,
      h('div', { class: 'ex-rrows' }, ...rows),
      pair, h('div', { class: 'ex-rsub' }, 'Network speed'), speeds,
      h('div', { class: 'ex-disc' }, R.refreshed ? 'Rates moved — the quote was refreshed. ' : '', 'Review the above before confirming. Once made, a transaction can’t be reversed.'),
      busy ? h('div', { class: 'ex-prog' }, h('i', { style: { animationDuration: sp.ms + 'ms' } })) : h('div', { class: 'ex-qt' }, `Quote refreshes in ${R.left} s`),
      this.reviewCta);
    clear(this.scrim).append(card);
  }
  _confirm() {
    const R = this.review; if (!R || R.state !== 'review') return;
    R.state = 'busy'; this._renderReview();
    setTimeout(() => {
      if (this.review !== R) return;
      const e = this.W.execute(R.q, R.extra);
      if (!e) { R.state = 'review'; this._renderReview(); OS.ui.toast('Transaction failed — balance changed'); OS.audio?.uiSound('error'); return; }
      if (R.q.kind === 'send') {
        const C = OS.services.contacts, c = C.dmWith(R.extra.to);
        C.send(c.id, `${fmtSmart(R.q.amount, R.q.from)} ${R.q.from}${R.extra.note ? ' · ' + R.extra.note : ''}`, 'credits', { coin: R.q.from, amount: R.q.amount });
      }
      R.entry = e; R.state = 'done'; this._renderReview();
      // reset the panel amount
      ({ swap: this.sw, send: this.sd, buy: this.by }[R.q.kind === 'buy' ? 'buy' : R.q.kind]).buf = '';
    }, this.W.speedOf().ms);
  }
}
