// Wallet & exchange service: the digital currencies used across Frontier OS, their live exchange rates,
// balances, swaps, transfers to other drivers and an activity ledger.
//
//   CR   Credits    — base unit every rate is quoted in (race earnings, buying other coins)
//   EPC  Epiccoin   — Marketplace currency (games, magazines, themes, liveries, clusters)
//   PXC  Pixelcoin  — earned by playing arcade games
//   PGM  Pigment    — pays for resprays in Paint
//   GRD  Gridcoin   — race purse, earned by driving
//   VLT  Voltcoin   — charging & pit services
//
// The Epiccoin balance *is* the Marketplace balance (market.credits), so the store keeps working unchanged.
// Rates are FIXED: each coin's value in Credits is `price` in COINS below. They only change when we decide to —
// edit the table, or call setPrice(id, value) (Settings → Developer options → Exchange rates), which is persisted.
// Events on OS.bus: wallet:changed · wallet:rates (a rate was edited)
import { OS } from '../os/system.js';

export const COINS = [
  { id: 'CR', name: 'Credits', color: '#d5d9e0', ink: '#16181c', price: 1, dec: 2, use: 'Base currency · buy other coins', app: null },
  { id: 'EPC', name: 'Epiccoin', color: '#8b7cff', ink: '#fff', price: 1.25, dec: 2, use: 'Marketplace purchases', app: 'store', appLabel: 'Marketplace' },
  { id: 'PGM', name: 'Pigment', color: '#ff5ca8', ink: '#fff', price: 3.4, dec: 2, use: 'Resprays in Paint', app: 'paint', appLabel: 'Paint' },
  { id: 'PXC', name: 'Pixelcoin', color: '#4fc9ff', ink: '#0b1a24', price: 0.082, dec: 0, use: 'Earned in arcade games', app: null },
  { id: 'GRD', name: 'Gridcoin', color: '#ffd23f', ink: '#1d1803', price: 18.5, dec: 4, use: 'Race purse · earned by driving', app: null },
  { id: 'VLT', name: 'Voltcoin', color: '#34d3a6', ink: '#06231a', price: 0.62, dec: 2, use: 'Fuel, charging & pit services', app: 'energy', appLabel: 'Energy' },
];
export const COIN = Object.fromEntries(COINS.map((c) => [c.id, c]));

/** Network speeds: fee in CR value, simulated confirmation time. */
export const SPEEDS = [
  { id: 'eco', label: 'Eco', fee: 0.4, eta: '~ 2 min', ms: 2600 },
  { id: 'normal', label: 'Normal', fee: 1.2, eta: '~ 45 s', ms: 1700 },
  { id: 'fast', label: 'Fast', fee: 3.5, eta: '~ 10 s', ms: 900 },
];
export const SPREAD = { swap: 0.005, buy: 0.01, send: 0 };
const START = { CR: 12500, PGM: 1250, PXC: 18400, GRD: 42, VLT: 860 };
const GRD_PER_KM = 0.25;

/** Format an amount: fixed decimals for the coin (or `dec`), thousands separators. */
export function fmt(n, dec = 2) {
  if (!isFinite(n)) n = 0;
  return n.toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec });
}
export const fmtCoin = (n, id, dec) => `${fmt(n, dec ?? COIN[id].dec)} ${id}`;
export const fmtCR = (n) => `${fmt(n, 2)} CR`;
/** Amount with the coin's own precision but trailing zeros trimmed (for headlines). */
export function fmtSmart(n, id) {
  const d = COIN[id].dec, s = fmt(n, d);
  return d ? s.replace(/\.?0+$/, '') || '0' : s;
}


export class WalletService {
  constructor() {
    const st = OS.storage.get('wallet', null);
    this.bal = { ...START, ...(st?.bal || {}) };
    this.activity = st?.activity || [];
    this.speed = st?.speed || 'normal';
    this.odo = st?.odo ?? null;
    this.rates = st?.rates || {};          // edited prices (CR per coin); missing → COINS default
    setInterval(() => this._drive(), 5000);
    // keep the ledger in sync with Marketplace purchases
    OS.bus.on('market:changed', (e) => {
      if (e?.action === 'bought') { const M = OS.services.market, it = M.item(e.id); if (it?.price) this._log({ type: 'spend', coin: 'EPC', amount: -it.price, title: M.nameOf(e.id), sub: 'Marketplace' }); }
      OS.bus.emit('wallet:changed', { coin: 'EPC' });
    });
    OS.bus.on('games:score', (e) => this._gameReward(e));
  }

  /* ------------------------------ queries ------------------------------ */
  coin(id) { return COIN[id]; }
  price(id) { return id === 'CR' ? 1 : (this.rates[id] ?? COIN[id]?.price ?? 1); }
  isDefault(id) { return this.rates[id] == null; }
  /** Change a coin's fixed value in Credits (persisted). Pass null to restore the default. */
  setPrice(id, v) {
    if (!COIN[id] || id === 'CR') return false;
    if (v == null || !(v > 0)) delete this.rates[id]; else this.rates[id] = +v;
    this._save(); OS.bus.emit('wallet:rates', { id });
    return true;
  }
  resetPrices() { this.rates = {}; this._save(); OS.bus.emit('wallet:rates', {}); }
  /** units of `b` per one `a` */
  rate(a, b) { return this.price(a) / this.price(b); }
  balance(id) { return id === 'EPC' ? (OS.services.market?.credits ?? 0) : (this.bal[id] ?? 0); }
  value(id, amount = this.balance(id)) { return amount * this.price(id); }
  total() { return COINS.reduce((s, c) => s + this.value(c.id), 0); }
  speedOf(id = this.speed) { return SPEEDS.find((s) => s.id === id) || SPEEDS[1]; }
  setSpeed(id) { this.speed = id; this._save(); }
  /** Network fee in units of `coin` (always paid on top, from the source balance). */
  fee(coin, speed = this.speed) { return this.speedOf(speed).fee / this.price(coin); }
  round(n, id) { const f = 10 ** COIN[id].dec; return Math.floor(n * f + 1e-7) / f; }
  /** Most of a coin that can be spent after its network fee. */
  max(coin, speed = this.speed) { return Math.max(0, this.round(this.balance(coin) - this.fee(coin, speed), coin)); }

  /** Price a conversion. kind: swap | buy | send. Amount is in `from` units. */
  quote(from, to, amount, kind = 'swap', speed = this.speed) {
    const spread = SPREAD[kind] ?? 0;
    const fee = this.fee(from, speed);
    const receive = kind === 'send' ? amount : this.round(amount * this.rate(from, to) * (1 - spread), to);
    const total = amount + fee;
    return { from, to, amount, kind, speed, spread, fee, feeCR: this.speedOf(speed).fee, receive, total, rate: this.rate(from, to), valueCR: this.value(from, amount), ok: amount > 0 && total <= this.balance(from) + 1e-9 };
  }

  /* ----------------------------- mutations ----------------------------- */
  _set(id, v) {
    v = Math.max(0, Math.round(v * 1e6) / 1e6);
    if (id === 'EPC') { const M = OS.services.market; M.credits = Math.round(v * 100) / 100; M._save(); OS.bus.emit('market:changed', { action: 'balance' }); }
    else this.bal[id] = v;
  }
  _add(id, d, label) {
    this._set(id, this.balance(id) + d);
    if (id === 'EPC' && label) { const M = OS.services.market; M.history.unshift({ id: 'exchange', name: label, price: -d, ts: Date.now() }); M._save(); }
  }
  _log(a) { this.activity.unshift({ id: Math.random().toString(36).slice(2, 9), ts: Date.now(), ...a }); this.activity = this.activity.slice(0, 80); this._save(); OS.bus.emit('wallet:changed', a); }
  _save() { OS.storage.set('wallet', { bal: this.bal, activity: this.activity, speed: this.speed, odo: this.odo, rates: this.rates }); }

  /** Execute a quote from quote(). Returns the activity entry or null. */
  execute(q, extra = {}) {
    const fresh = this.quote(q.from, q.to, q.amount, q.kind, q.speed);
    if (!fresh.ok) return null;
    const receive = fresh.receive;
    if (q.kind === 'send') {
      this._add(q.from, -fresh.total, `Sent to ${extra.toName || 'driver'}`);
      return this._entry({ type: 'send', coin: q.from, amount: -q.amount, fee: fresh.fee, title: `Sent to ${extra.toName}`, sub: extra.note || 'Transfer', to: extra.to });
    }
    const toName = COIN[q.to].name, fromName = COIN[q.from].name;
    this._add(q.from, -fresh.total, `Exchange · to ${toName}`);
    this._add(q.to, receive, `Exchange · from ${fromName}`);
    return this._entry({ type: q.kind, coin: q.to, amount: receive, from: q.from, paid: q.amount, fee: fresh.fee, title: q.kind === 'buy' ? `Bought ${toName}` : `Swapped ${q.from} → ${q.to}`, sub: `${fmtCoin(q.amount, q.from)} · rate ${fmt(fresh.rate, 4)}` });
  }
  _entry(a) { this._log(a); OS.audio?.uiSound('unlock'); return this.activity[0]; }

  /** Spend a coin inside an app (Paint resprays…). */
  spend(id, amount, title, sub) {
    amount = this.round(amount, id); if (!(amount > 0) || this.balance(id) < amount) return false;
    this._add(id, -amount, title); this._log({ type: 'spend', coin: id, amount: -amount, title, sub });
    return true;
  }
  earn(id, amount, title, sub) {
    amount = this.round(amount, id); if (!(amount > 0)) return false;
    this._add(id, amount, title); this._log({ type: 'earn', coin: id, amount, title, sub });
    return true;
  }

  /* ------------------------------- rewards ------------------------------ */
  _drive() {
    const odo = OS.services.vehicle?.telemetry?.odometer; if (odo == null) return;
    if (this.odo == null || odo < this.odo) { this.odo = odo; this._save(); return; }
    const km = odo - this.odo;
    if (km >= 1) { this.odo = odo; this.earn('GRD', km * GRD_PER_KM, 'Driving reward', `${fmt(km, 1)} km driven`); }
  }
  _gameReward(e) {
    const name = OS.services.market?.game(e.id)?.name || 'Arcade';
    const base = 30 + Math.min(150, Math.floor(Math.log10(Math.abs(e.score || 0) + 1) * 30)) + (e.best ? 60 : 0);
    this.earn('PXC', base, `${name} reward`, e.best ? 'New personal best' : 'Game played');
    OS.ui?.toast(`+${base} Pixelcoin${e.best ? ' · personal best' : ''}`);
  }
}

/* ------------------------------ coin token ------------------------------ */
// Flat coin badges (24x24 marks on a solid disc) — reused by Exchange, Paint and Marketplace.
const MARK = {
  CR: '<path d="M15.6 8.6A4.6 4.6 0 1 0 15.6 15.4" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round"/>',
  EPC: '<path d="M12 4.5l5.2 7.2L12 19.5l-5.2-7.8z" fill="currentColor" opacity=".55"/><path d="M12 4.5l5.2 7.2L12 14.4 6.8 11.7z" fill="currentColor"/>',
  PGM: '<path d="M12 4.6c2.6 3.4 4.6 6.2 4.6 8.8a4.6 4.6 0 0 1-9.2 0c0-2.6 2-5.4 4.6-8.8z" fill="currentColor"/>',
  PXC: '<g fill="currentColor"><rect x="6.5" y="6.5" width="4" height="4" rx=".6"/><rect x="13.5" y="6.5" width="4" height="4" rx=".6" opacity=".55"/><rect x="6.5" y="13.5" width="4" height="4" rx=".6" opacity=".55"/><rect x="13.5" y="13.5" width="4" height="4" rx=".6"/></g>',
  GRD: '<g fill="currentColor"><rect x="7" y="6" width="1.8" height="13" rx=".9"/><path d="M8.8 6.5h3v3h-3zM14.8 6.5h3v3h-3zM11.8 9.5h3v3h-3zM8.8 12.5h3v3h-3zM14.8 12.5h3v3h-3z"/></g>',
  VLT: '<path d="M13.2 4.5L7.4 13h4.2l-.8 6.5 5.8-8.5h-4.2z" fill="currentColor"/>',
};
export function coinSvg(id, size = 40) {
  const c = COIN[id] || COINS[0];
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" style="color:${c.ink}"><circle cx="12" cy="12" r="12" fill="${c.color}"/>${MARK[c.id] || ''}</svg>`;
}
