// Finance — the player's real-money wallet and membership card (the Wallet app). Separate from Exchange:
//   · Funds   — a USD balance, topped up through Xsolla Pay Station (services/xsolla.js).
//   · Convert — funds are exchanged one way into in-game currency (Credits, Epiccoin, Pigment…). Card
//               holders get bonus currency on every conversion.
//   · Card    — one membership card per player, bought once (lifetime, no subscription):
//                 Carbon (free) → Titanium → Aurum → Iridium
//               Upgrading costs only the difference to what was already paid (Aurum $1 → Iridium $5 = $4).
//               Cards never downgrade. Each card unlocks content (magazines from Aurum, sneak peeks from
//               Iridium), exclusive cars and levels, bigger daily rewards and conversion bonuses.
//   · Daily   — everyone, including free Carbon members, claims a daily reward; a 7-day streak grows it.
// Money is stored in cents. Events on OS.bus: finance:changed {what}
import { OS } from '../os/system.js';

const img = (n) => new URL(`../../assets/gallery/${n}.jpg`, import.meta.url).href;

/** USD → Credits before bonuses. */
export const CR_PER_USD = 1000;

/**
 * The four cards. `price` is the lifetime price in cents (edit freely; upgrades always charge the difference).
 * `rank` orders them. `mult` scales daily rewards, `bonus` is extra currency on conversions.
 */
export const TIERS = [
  { id: 'carbon', rank: 0, name: 'Carbon', kicker: 'Free', price: 0, sku: null, mult: 1, bonus: 0,
    color: '#8b9099', glow: '#5d6470', blurb: 'Every driver starts here. Daily rewards and free currency, no purchase needed.',
    perks: ['Daily rewards with a 7-day streak', 'Free currency every day', 'Convert funds to in-game currency', 'Standard cars and levels'] },
  { id: 'titanium', rank: 1, name: 'Titanium', kicker: 'Standard', price: 50, sku: 'card_titanium', mult: 1.5, bonus: 0.05,
    color: '#a9b4c2', glow: '#6f86a6', blurb: 'Brushed titanium. Your first exclusive car and level, 1.5× daily rewards.',
    perks: ['1.5× daily rewards', '+5% bonus currency on conversions', 'Member-only lobbies'] },
  { id: 'aurum', rank: 2, name: 'Aurum', kicker: 'Gold', price: 100, sku: 'card_aurum', mult: 2, bonus: 0.10,
    color: '#e7b84a', glow: '#d08a1c', blurb: 'Solid gold finish. Unlocks Magazines in Marketplace, 2× daily rewards.',
    perks: ['Magazines in Marketplace', '2× daily rewards', '+10% bonus currency on conversions'] },
  { id: 'iridium', rank: 3, name: 'Iridium', kicker: 'Platinum', price: 500, sku: 'card_iridium', mult: 3, bonus: 0.20,
    color: '#b9a8ff', glow: '#6d7dff', blurb: 'Rarer than platinum. Sneak peeks, early access and 3× daily rewards.',
    perks: ['Sneak peeks of upcoming content', 'Early access to new levels', '3× daily rewards', '+20% bonus currency on conversions', 'Priority matchmaking'] },
];
export const TIER = Object.fromEntries(TIERS.map((t) => [t.id, t]));

/** Content gates: feature → lowest card that allows it. */
export const GATES = { magazines: 'aurum', sneakpeeks: 'iridium', earlyAccess: 'iridium', memberLobbies: 'titanium', priorityQueue: 'iridium' };

/** Exclusive cars and levels each card unlocks (cumulative — higher cards keep the lower cards' unlocks). */
export const UNLOCKS = [
  { id: 'car-vanta-ti', tier: 'titanium', kind: 'Car', name: 'Vanta GT·Ti', desc: 'Lightweight coupé with a bare brushed-titanium body and blue-anodised wheels.', art: img('01') },
  { id: 'lvl-granite-pass', tier: 'titanium', kind: 'Level', name: 'Granite Pass', desc: 'Alpine hill climb: 14 hairpins up a granite face at blue hour.', art: img('t01') },
  { id: 'car-sovereign', tier: 'aurum', kind: 'Car', name: 'Sovereign V12 Aurum', desc: 'Grand tourer with a gold-leaf livery and a V12 soundtrack. Aurum members only.', art: img('03') },
  { id: 'lvl-gilded-canyon', tier: 'aurum', kind: 'Level', name: 'Gilded Canyon', desc: 'Sunset run through a slot canyon with the walls lit gold.', art: img('t03') },
  { id: 'car-hyperion', tier: 'iridium', kind: 'Car', name: 'Hyperion IR', desc: 'Hypercar with iridescent paint that shifts from violet to teal.', art: img('05') },
  { id: 'lvl-aurora-ring', tier: 'iridium', kind: 'Level', name: 'Aurora Ring', desc: 'Night circuit on a frozen lake under the northern lights.', art: img('06') },
  { id: 'lvl-inverted-reef', tier: 'iridium', kind: 'Early access', name: 'Inverted Reef', desc: 'The undersea level, playable before public release.', art: img('t06') },
];

/** Sneak peeks (Iridium): upcoming content shown before release. */
export const SNEAKS = [
  { id: 'sp-drowned-sky', when: 'January 2027', kind: 'Level', name: 'Drowned Sky', desc: 'Storm-flooded skyway with broken bridges and lightning-lit jumps. First look at the layout and the rain tech.', art: img('05') },
  { id: 'sp-hyperion-mk2', when: 'Season 3', kind: 'Car', name: 'Hyperion Mk II', desc: 'Active aero, four motors and a new torque-vectoring setup page in Tune.', art: img('08') },
  { id: 'sp-endurance', when: 'February 2027', kind: 'Mode', name: '24-hour endurance', desc: 'Team endurance races with driver swaps, pit strategy and full day/night cycles.', art: img('02') },
  { id: 'sp-paddock', when: 'Season 3', kind: 'Feature', name: 'Paddock clubs', desc: 'Create a club, share setups and liveries, and race club championships with a shared leaderboard.', art: img('04') },
  { id: 'sp-salt', when: 'March 2027', kind: 'Level', name: 'Salt Flat Speed Week', desc: 'Top-speed runs on a 12 km salt flat, with a ghost of the world record.', art: img('03') },
  { id: 'sp-cluster', when: 'Next update', kind: 'Cockpit', name: 'Analog chrono cluster', desc: 'A new GPU instrument cluster with mechanical needles and a chronograph lap timer.', art: img('07') },
];

/** Funds packs for Add funds (cents). */
export const PACKS = [100, 200, 500, 1000, 2000, 5000].map((c) => ({ amount: c, sku: `funds_${c}` }));

/** Daily reward calendar: day of streak (1..7) → coins (before the card multiplier). */
export const DAILY = [
  { CR: 100 }, { CR: 150 }, { CR: 200, VLT: 10 }, { CR: 250 }, { CR: 300, PGM: 10 }, { CR: 400 }, { CR: 750, PGM: 25, VLT: 50 },
];

export const usd = (c, cents = true) => `$${(c / 100).toLocaleString('en-US', { minimumFractionDigits: cents ? 2 : 0, maximumFractionDigits: 2 })}`;
const dayKey = (t = Date.now()) => { const d = new Date(t); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };
const dayDiff = (a, b) => Math.round((new Date(b.replace(/-/g, '/')) - new Date(a.replace(/-/g, '/'))) / 864e5);

export class FinanceService {
  constructor() {
    const st = OS.storage.get('finance', null) || {};
    this.funds = st.funds ?? 0;                      // cents
    this.card = TIER[st.card] ? st.card : 'carbon';
    this.paid = st.paid ?? 0;                        // cents paid toward the current card
    this.since = st.since || Date.now();
    this.cardSince = st.cardSince || this.since;
    this.streak = st.streak || 0;                    // days in the current streak (after the last claim)
    this.lastClaim = st.lastClaim || null;           // dayKey
    this.activity = st.activity || [];
    this.seen = st.seen || [];                       // sneak peeks opened
  }
  _save() { OS.storage.set('finance', { funds: this.funds, card: this.card, paid: this.paid, since: this.since, cardSince: this.cardSince, streak: this.streak, lastClaim: this.lastClaim, activity: this.activity.slice(0, 80), seen: this.seen }); }
  _log(a) { this.activity.unshift({ id: Math.random().toString(36).slice(2, 9), ts: Date.now(), ...a }); this._save(); OS.bus.emit('finance:changed', { what: a.type }); }

  /* ---------- card ---------- */
  get tier() { return TIER[this.card]; }
  /** True when the player's card is at least `tierId`. */
  atLeast(tierId) { return this.tier.rank >= TIER[tierId].rank; }
  /** Can the player use a gated feature (see GATES)? */
  allows(feature) { const g = GATES[feature]; return !g || this.atLeast(g); }
  required(feature) { return TIER[GATES[feature]] || null; }
  /** Price to move to `tierId` from the current card (difference), or null if not an upgrade. */
  upgradeCost(tierId) { const t = TIER[tierId]; if (!t || t.rank <= this.tier.rank) return null; return Math.max(0, t.price - this.paid); }
  unlocked(u) { return this.atLeast(u.tier); }
  unlocks() { return UNLOCKS.filter((u) => this.unlocked(u)); }
  /** Entitlement ids the game reads (cars, levels, features). */
  entitlements() { return [...this.unlocks().map((u) => u.id), ...Object.keys(GATES).filter((f) => this.allows(f)).map((f) => 'feature:' + f), 'card:' + this.card]; }
  /** Card number tail, stable per driver. */
  get last4() { let x = 7; for (const c of (OS.settings.get('driverName') || 'Nomad') + this.since) x = (x * 31 + c.charCodeAt(0)) % 10000; return String(x).padStart(4, '0'); }

  /** Finish a card purchase that was paid `paidNow` cents (from funds or Xsolla). */
  _grantCard(tierId, paidNow, via) {
    const from = this.tier;
    this.card = tierId; this.paid += paidNow; this.cardSince = Date.now();
    this._log({ type: 'card', title: from.rank ? `Upgraded ${from.name} → ${TIER[tierId].name}` : `${TIER[tierId].name} card`, amount: -paidNow, via });
    OS.bus.emit('finance:card', { card: tierId, from: from.id, entitlements: this.entitlements() });
    OS.notifications?.post?.({ app: 'finance', icon: 'wallet', title: `${TIER[tierId].name} card activated`, text: `${UNLOCKS.filter((u) => u.tier === tierId).map((u) => u.name).join(' · ')} unlocked`, silent: true });
  }
  /** Buy/upgrade using the funds balance. */
  buyCardWithFunds(tierId) {
    const cost = this.upgradeCost(tierId);
    if (cost == null || this.funds < cost) return false;
    this.funds -= cost; this._grantCard(tierId, cost, 'Funds'); return true;
  }
  /** Buy/upgrade after an external (Xsolla) payment of the difference. */
  buyCardPaid(tierId, orderId) {
    const cost = this.upgradeCost(tierId); if (cost == null) return false;
    this._grantCard(tierId, cost, `Xsolla · ${orderId}`); return true;
  }

  /* ---------- funds ---------- */
  addFunds(cents, orderId, method) {
    cents = Math.round(cents); if (!(cents > 0)) return false;
    this.funds += cents;
    this._log({ type: 'topup', title: 'Funds added', sub: `${method || 'Xsolla'} · ${orderId}`, amount: cents });
    return true;
  }
  /** Quote a conversion of `cents` funds into `coin`. */
  quote(cents, coin = 'CR') {
    const W = OS.services.wallet, base = (cents / 100) * CR_PER_USD, bonus = base * this.tier.bonus;
    const per = W.price(coin);                              // CR per coin
    return { cents, coin, baseCR: base, bonusCR: bonus, receive: W.round((base + bonus) / per, coin), bonusCoin: W.round(bonus / per, coin), ok: cents > 0 && cents <= this.funds };
  }
  convert(cents, coin = 'CR') {
    const q = this.quote(Math.round(cents), coin); if (!q.ok || !(q.receive > 0)) return null;
    const W = OS.services.wallet;
    this.funds -= q.cents;
    W.earn(coin, q.receive, `Wallet funds · ${usd(q.cents)}`, q.bonusCoin ? `${this.tier.name} bonus +${Math.round(this.tier.bonus * 100)}%` : 'Converted from funds');
    this._log({ type: 'convert', title: `Converted to ${coin}`, sub: `+${q.receive.toLocaleString('en-US')} ${coin}${q.bonusCoin ? ` incl. ${q.bonusCoin.toLocaleString('en-US')} card bonus` : ''}`, amount: -q.cents, coin });
    return q;
  }

  /* ---------- daily rewards ---------- */
  /** State of today's reward. */
  daily() {
    const today = dayKey(), gap = this.lastClaim ? dayDiff(this.lastClaim, today) : 99;
    const claimed = gap === 0, cont = gap === 1;
    const streakNow = claimed ? this.streak : cont ? this.streak : 0;     // streak before today's claim
    const day = claimed ? ((this.streak - 1) % 7) + 1 : (streakNow % 7) + 1;
    return { claimed, day, streak: claimed ? this.streak : streakNow, broke: !claimed && !cont && this.streak > 0, reward: this.rewardFor(day) };
  }
  rewardFor(day) {
    const r = DAILY[(day - 1) % 7], m = this.tier.mult;
    return Object.fromEntries(Object.entries(r).map(([k, v]) => [k, Math.round(v * m)]));
  }
  claimDaily() {
    const d = this.daily(); if (d.claimed) return null;
    const W = OS.services.wallet;
    for (const [coin, n] of Object.entries(d.reward)) W.earn(coin, n, `Daily reward · day ${d.day}`, `${this.tier.name} card · ×${this.tier.mult}`);
    this.streak = d.streak + 1; this.lastClaim = dayKey();
    this._log({ type: 'reward', title: `Daily reward · day ${d.day}`, sub: Object.entries(d.reward).map(([k, v]) => `+${v} ${k}`).join(' · '), amount: 0 });
    return d.reward;
  }

  markSeen(id) { if (!this.seen.includes(id)) { this.seen.push(id); this._save(); } }
  /** Developer: reset everything (Settings → Developer options could call this). */
  reset() { OS.storage.set('finance', null); Object.assign(this, new FinanceService()); OS.bus.emit('finance:changed', { what: 'reset' }); }
}
