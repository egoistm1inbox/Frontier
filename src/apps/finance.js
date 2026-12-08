// Wallet (Frontier Pay) — the real-money side of the game, separate from Exchange:
//   · the membership card standing straight on a lit pedestal, one card per player
//   · Funds in USD: Add funds → Xsolla Pay Station (simulated until the SDK is configured)
//   · Convert funds → Credits / Epiccoin / Pigment / Voltcoin, with the card's bonus
//   · Cards: Carbon (free) · Titanium · Aurum · Iridium — bought once, upgraded by paying the difference
//   · History of top-ups, card purchases and conversions
// C++ port: FinanceActivity — CardStage + FundsPanel + Tabs(Cards, History).
import { OS } from '../os/system.js';
import { App, appBar, useCss } from '../os/app.js';
import { h, icon, clear, segmented, timeAgo } from '../os/ui.js';
import { TIERS, TIER, UNLOCKS, PACKS, CR_PER_USD, usd } from '../services/finance.js';
import { COIN, coinSvg, fmtSmart } from '../services/wallet.js';
import { memberCard, MARK } from './shared/memberCard.js';

const TABS = [{ value: 'cards', label: 'Cards' }, { value: 'activity', label: 'History' }];
const CONVERT_TO = ['CR', 'EPC', 'PGM', 'VLT'];
const btn = (label, cls, onClick, ic) => h('button', { class: `fn-btn ${cls || ''}`, onClick }, ic ? icon(ic, 22) : null, h('span', null, label));
const holderName = () => OS.services.account?.session?.displayName || OS.settings.get('driverName') || 'Driver';
const money = (c) => { const s = usd(c), i = s.lastIndexOf('.'); return h('span', { class: 'fn-money' }, s.slice(0, i), h('em', null, s.slice(i))); };

export default class FinanceApp extends App {
  onCreate(intent) {
    useCss('finance');
    this.F = OS.services.finance; this.X = OS.services.xsolla; this.W = OS.services.wallet;
    this.tab = TABS.some((t) => t.value === intent?.tab) ? intent.tab : 'cards';
    this.preview = null;

    this.xs = h('button', { class: 'fn-xs', onClick: () => this.xsollaInfo() });
    this.bar = appBar({ title: 'Wallet', subtitle: 'Frontier Pay · funds and card', onBack: () => OS.wm.back(), actions: [this.xs] });

    // ---- card stage
    this.stage = h('div', { class: 'fn-stage' });
    this.card = memberCard(this.F.card, { width: 560, holder: holderName(), last4: this.F.last4, since: this.F.cardSince, tilt: false });
    this.stageTag = h('div', { class: 'fn-stag' });
    this.stage.append(h('i', { class: 'fn-rings' }), h('i', { class: 'fn-glow' }), this.stageTag,
      h('div', { class: 'fn-float' }, this.card),
      h('div', { class: 'fn-ped' }, h('i', { class: 'fn-ped-body' }), h('i', { class: 'fn-ped-top' }), h('i', { class: 'fn-ped-light' })));
    this.cinfo = h('div', { class: 'fn-cinfo' });
    const left = h('section', { class: 'fn-left' }, this.stage, this.cinfo);

    // ---- funds + tabs
    this.funds = h('section', { class: 'fn-funds' });
    this.tabs = segmented(TABS, this.tab, (v) => { this.tab = v; this.renderPane(); }, 'fn-tabs');
    this.pane = h('div', { class: 'fn-pane' });
    const right = h('aside', { class: 'fn-right' }, this.funds, this.tabs, this.pane);

    this.root.append(this.bar, h('div', { class: 'fn-body' }, left, right));
    this.listen('finance:changed', () => this.render());
    this.listen('wallet:changed', () => this.renderFunds());
    this.listen('market:changed', () => this.renderFunds());
    this.listen('xsolla:config', () => this.renderXs());
    this.listen('settings:driverName', () => this.card.setHolder(holderName()));
    this.render();
    this.onIntent(intent);
  }
  onIntent(it) {
    if (!it) return;
    if (it.tab && TABS.some((t) => t.value === it.tab)) { this.tab = it.tab; this.tabs.set(it.tab); this.renderPane(); }
    if (it.upgrade && TIER[it.upgrade]) { this.setPreview(it.upgrade); setTimeout(() => this.upgrade(it.upgrade), 250); }
    if (it.action === 'funds') setTimeout(() => this.addFunds(), 250);
  }
  onBack() { if (this.preview) { this.setPreview(null); return true; } return false; }

  render() { this.renderXs(); this.renderStage(); this.renderFunds(); this.renderPane(); }
  renderXs() {
    const m = this.X.mode;
    this.xs.className = `fn-xs ${m}`;
    clear(this.xs).append(h('i'), h('span', null, m === 'simulated' ? 'Xsolla · not configured' : m === 'sandbox' ? 'Xsolla · sandbox' : 'Xsolla · live'));
  }

  /* ---------------------------------------------------------------- stage */
  setPreview(id) { this.preview = id && id !== this.F.card ? id : null; this.renderStage(); if (this.tab === 'cards') this.renderPane(); }
  renderStage() {
    const F = this.F, id = this.preview || F.card, t = TIER[id], mine = id === F.card;
    this.card.setTier(id);
    this.root.style.setProperty('--tg', t.glow); this.root.style.setProperty('--tc', t.color);
    clear(this.stageTag).append(h('span', { class: 'fn-chip' }, h('i'), mine ? 'My card' : 'Preview'), h('span', { class: 'fn-chip dim' }, `${t.kicker} tier`));
    const cost = F.upgradeCost(id);
    const actions = mine
      ? [F.tier.rank < 3 ? btn(`Upgrade to ${TIERS[F.tier.rank + 1].name} · ${usd(F.upgradeCost(TIERS[F.tier.rank + 1].id))}`, 'white', () => this.upgrade(TIERS[F.tier.rank + 1].id), 'arrowUpRight') : h('span', { class: 'fn-top' }, icon('starFill', 20), 'Highest card'),
        btn('History', 'soft', () => { this.tab = 'activity'; this.tabs.set('activity'); this.renderPane(); }, 'list')]
      : [cost != null ? btn(`${F.tier.rank ? 'Upgrade' : 'Get'} ${t.name} · ${usd(cost)}`, 'white', () => this.upgrade(id), 'arrowUpRight') : h('span', { class: 'fn-top' }, icon('check', 20), `Your ${F.tier.name} card already includes this`),
        btn('Back to my card', 'soft', () => this.setPreview(null), 'back')];
    clear(this.cinfo).append(
      h('div', { class: 'fn-ci-t' },
        h('div', null, h('small', null, mine ? (F.tier.rank ? `Lifetime card · bought ${new Date(F.cardSince).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}` : 'Free card · every driver has one') : `Lifetime card · ${t.price ? usd(t.price) : 'Free'}`),
          h('h2', null, `${t.name}`, h('em', null, t.kicker)), h('p', null, t.blurb)),
        h('div', { class: 'fn-ci-a' }, ...actions)));
  }

  /* ---------------------------------------------------------------- funds */
  renderFunds() {
    const F = this.F, W = this.W, t = F.tier;
    const crRate = CR_PER_USD * (1 + t.bonus);
    clear(this.funds).append(
      h('div', { class: 'fn-f-head' }, h('div', null, h('b', null, 'Funds'), h('span', null, 'USD · paid through Xsolla')), h('span', { class: 'fn-f-mark', html: MARK })),
      h('div', { class: 'fn-f-big' }, money(F.funds)),
      h('div', { class: 'fn-f-sub' }, `$1 = ${crRate.toLocaleString('en-US')} CR on your ${t.name} card${t.bonus ? ` (+${Math.round(t.bonus * 100)}% bonus)` : ''}`),
      h('div', { class: 'fn-f-act' }, btn('Add funds', 'white', () => this.addFunds(), 'plus'), btn('Convert', 'soft', () => this.convert(), 'swapH')),
      h('div', { class: 'fn-coins' }, ...CONVERT_TO.map((c) => h('button', { class: 'fn-coin', onClick: () => OS.launch('exchange', { coin: c }) },
        h('span', { html: coinSvg(c, 30) }), h('div', null, h('b', null, fmtSmart(W.balance(c), c)), h('small', null, COIN[c].name))))));
  }

  /* ---------------------------------------------------------------- panes */
  renderPane() {
    const sc = this.pane.scrollTop;
    clear(this.pane).append(this.tab === 'activity' ? this.paneActivity() : this.paneCards());
    this.pane.scrollTop = sc;
  }
  paneCards() {
    const F = this.F;
    return h('div', { class: 'fn-stack' },
      h('div', { class: 'fn-note' }, icon('info', 22), h('span', null, 'One card per player, bought once — no subscription. Upgrading only costs the difference to what you already paid, and you keep every unlock from the cards below it.')),
      ...TIERS.map((t) => {
        const mine = t.id === F.card, cost = F.upgradeCost(t.id), lower = t.rank < F.tier.rank, sel = this.preview === t.id;
        const mini = memberCard(t.id, { width: 196, holder: holderName(), last4: F.last4, since: F.cardSince, cls: 'mini' });
        const act = mine ? h('span', { class: 'fn-state cur' }, icon('check', 18), 'Your card')
          : lower ? h('span', { class: 'fn-state' }, 'Included')
          : btn(`${F.tier.rank ? 'Upgrade' : 'Get'} · ${usd(cost)}`, 'accent sm', (e) => { e.stopPropagation(); this.upgrade(t.id); });
        const ul = UNLOCKS.filter((u) => u.tier === t.id);
        return h('div', { class: `fn-tier ${mine ? 'mine' : ''} ${sel ? 'sel' : ''}`, onClick: () => this.setPreview(t.id) },
          mini,
          h('div', { class: 'fn-tier-t' },
            h('div', { class: 'fn-tier-h' }, h('b', null, t.name), h('em', null, t.kicker), h('span', null, t.price ? `${usd(t.price)} once` : 'Free')),
            h('ul', null, ...t.perks.map((p) => h('li', null, p)), ...ul.map((u) => h('li', { class: 'ex' }, `${u.kind}: ${u.name}`)))),
          act);
      }));
  }

  paneActivity() {
    const A = this.F.activity;
    if (!A.length) return h('div', { class: 'fn-empty' }, icon('wallet', 48), h('b', null, 'No activity yet'), h('span', null, 'Funds you add, cards you buy and conversions show up here.'));
    const ic = { topup: 'plus', card: 'starFill', convert: 'swapH', reward: 'sparkle' };
    return h('div', { class: 'fn-acts' }, ...A.map((a) => h('div', { class: `fn-act ${a.type}` },
      h('span', { class: 'fn-act-ic' }, icon(ic[a.type] || 'wallet', 22)),
      h('div', null, h('b', null, a.title), h('span', null, `${a.sub || a.via || ''}${a.sub || a.via ? ' · ' : ''}${timeAgo(a.ts)}`)),
      a.amount ? h('em', { class: a.amount > 0 ? 'pos' : '' }, `${a.amount > 0 ? '+' : '−'}${usd(Math.abs(a.amount))}`) : h('em', null, 'Free'))));
  }

  /* ---------------------------------------------------------------- flows */
  /** A dialog we fully control (live body, enable/disable buttons). build(close) → element. */
  modal(build, cls = '') {
    return new Promise((res) => {
      let done = false;
      const { scrim, close } = OS.ui._scrim((v) => { if (!done) { done = true; res(v); } });
      const box = build(close); box.classList.add('dialog', 'fn-dlg'); if (cls) box.classList.add(cls);
      scrim.append(box);
    });
  }

  async addFunds(preset) {
    let amt = preset || 500;
    const r = await this.modal((close) => {
      const custom = h('input', { class: 'fn-in', type: 'number', min: '1', max: '500', step: '1', placeholder: 'Other amount', oninput: () => { const v = Math.round(parseFloat(custom.value) * 100); if (v > 0) { amt = Math.min(50000, v); sync(); } } });
      const packs = PACKS.map((p) => h('button', { class: 'fn-pack', onClick: () => { amt = p.amount; custom.value = ''; sync(); } }, h('b', null, usd(p.amount, false)), h('small', null, `≈ ${(p.amount / 100 * CR_PER_USD * (1 + this.F.tier.bonus)).toLocaleString('en-US')} CR`)));
      const total = h('b'), go = h('button', { class: 'btn btn-filled', onClick: () => close(amt) });
      const sync = () => { packs.forEach((b, i) => b.classList.toggle('on', PACKS[i].amount === amt)); total.textContent = usd(amt); go.textContent = `Continue to Xsolla · ${usd(amt)}`; };
      sync();
      return h('div', null,
        h('h2', { class: 'dlg-title' }, 'Add funds'),
        h('p', { class: 'dlg-msg' }, 'Funds are kept in USD in your Frontier Pay wallet. Spend them on cards or convert them into in-game currency.'),
        h('div', { class: 'fn-packs' }, ...packs), custom,
        h('div', { class: 'fn-sum' }, h('span', null, 'You pay'), total),
        h('div', { class: 'fn-secure' }, icon('shield', 18), this.X.configured ? 'Payment is handled by Xsolla Pay Station.' : 'Xsolla SDK not configured — this runs a simulated sandbox payment. No money is charged.'),
        h('div', { class: 'dlg-actions' }, h('button', { class: 'btn btn-text', onClick: () => close(null) }, 'Cancel'), go));
    });
    if (!r) return;
    const pack = PACKS.find((p) => p.amount === r);
    const res = await this.X.checkout({ sku: pack?.sku || 'funds_custom', amount: r, title: 'Frontier Pay funds', sub: `${usd(r)} wallet top-up` }, (o, x) => this.payStation(o, x));
    if (!res.ok) { if (res.reason !== 'canceled') OS.ui.toast(`Payment failed · ${res.reason}`); return; }
    this.F.addFunds(r, res.orderId, res.simulated ? 'Xsolla (simulated)' : 'Xsolla');
    OS.audio?.uiSound?.('unlock'); OS.ui.toast(`${usd(r)} added to your funds`);
  }

  async convert() {
    const F = this.F;
    if (F.funds <= 0) { const v = await OS.ui.dialog({ title: 'No funds yet', message: 'Add funds first, then convert them into Credits, Epiccoin and other in-game currency.', actions: [{ label: 'Cancel', value: 0 }, { label: 'Add funds', value: 1, variant: 'filled' }] }); if (v) this.addFunds(); return; }
    let amt = Math.min(F.funds, 500), coin = 'CR';
    const r = await this.modal((close) => {
      const inp = h('input', { class: 'fn-in', type: 'number', min: '0.01', step: '0.01', value: (amt / 100).toFixed(2), oninput: () => { amt = Math.max(0, Math.min(F.funds, Math.round(parseFloat(inp.value || '0') * 100))); sync(false); } });
      const fr = [0.25, 0.5, 1].map((f) => h('button', { class: 'fn-pill', onClick: () => { amt = Math.max(1, Math.floor(F.funds * f)); inp.value = (amt / 100).toFixed(2); sync(); } }, f === 1 ? 'Max' : `${f * 100}%`));
      const coins = CONVERT_TO.map((c) => h('button', { class: 'fn-cpick', onClick: () => { coin = c; sync(); } }, h('span', { html: coinSvg(c, 34) }), h('b', null, COIN[c].name), h('small', null, COIN[c].use)));
      const out = h('div', { class: 'fn-quote' }), go = h('button', { class: 'btn btn-filled', onClick: () => close({ amt, coin }) }, 'Convert');
      const sync = () => {
        coins.forEach((b, i) => b.classList.toggle('on', CONVERT_TO[i] === coin));
        const q = F.quote(amt, coin); go.disabled = !q.ok || !(q.receive > 0);
        clear(out).append(h('span', { html: coinSvg(coin, 44) }), h('div', null, h('small', null, 'You receive'), h('b', null, `${fmtSmart(q.receive, coin)} ${coin}`),
          h('span', null, q.bonusCoin ? `includes ${fmtSmart(q.bonusCoin, coin)} ${coin} ${F.tier.name} bonus (+${Math.round(F.tier.bonus * 100)}%)` : 'Titanium and higher cards add bonus currency')));
      };
      sync();
      return h('div', null,
        h('h2', { class: 'dlg-title' }, 'Convert funds'),
        h('p', { class: 'dlg-msg' }, `Available ${usd(F.funds)} · conversions are one way, funds become in-game currency.`),
        h('div', { class: 'fn-crow' }, h('span', { class: 'fn-cur' }, '$'), inp, ...fr),
        h('div', { class: 'fn-cpicks' }, ...coins), out,
        h('div', { class: 'dlg-actions' }, h('button', { class: 'btn btn-text', onClick: () => close(null) }, 'Cancel'), go));
    });
    if (!r) return;
    const q = F.convert(r.amt, r.coin);
    if (q) { OS.audio?.uiSound?.('unlock'); OS.ui.toast(`+${fmtSmart(q.receive, r.coin)} ${r.coin} added · ${usd(r.amt)} converted`); }
  }

  async upgrade(id) {
    const F = this.F, t = TIER[id], cost = F.upgradeCost(id);
    if (cost == null) { OS.ui.toast(`Your ${F.tier.name} card already includes ${t.name}`); return; }
    this.setPreview(id);
    const r = await this.modal((close) => {
      const enough = F.funds >= cost;
      const rows = [h('div', null, h('span', null, `${t.name} card · lifetime`), h('b', null, usd(t.price)))];
      if (F.paid) rows.push(h('div', { class: 'cr' }, h('span', null, `Already paid for ${F.tier.name}`), h('b', null, `−${usd(F.paid)}`)));
      rows.push(h('div', { class: 'tot' }, h('span', null, 'To pay now'), h('b', null, usd(cost))));
      return h('div', null,
        h('div', { class: 'fn-up-top' }, memberCard(id, { width: 300, holder: holderName(), last4: F.last4, since: Date.now(), cls: 'mini' }),
          h('div', null, h('small', null, F.tier.rank ? `Upgrade from ${F.tier.name}` : 'One-time purchase'), h('h2', { class: 'dlg-title' }, `${t.name} card`),
            h('ul', { class: 'fn-up-perks' }, ...t.perks.slice(0, 3).map((p) => h('li', null, p)), ...UNLOCKS.filter((u) => u.tier === id).map((u) => h('li', { class: 'ex' }, `${u.kind}: ${u.name}`))))),
        h('div', { class: 'fn-bill' }, ...rows),
        h('p', { class: 'fn-fine' }, 'Your current card is replaced — you hold one card at a time and keep everything it unlocked. Cards are lifetime and cannot be downgraded.'),
        h('div', { class: 'fn-pay2' },
          h('button', { class: 'fn-paym', disabled: !enough, onClick: () => close('funds') }, icon('wallet', 26), h('div', null, h('b', null, `Pay ${usd(cost)} from funds`), h('small', null, enough ? `Balance ${usd(F.funds)} → ${usd(F.funds - cost)}` : `Balance ${usd(F.funds)} · not enough`))),
          h('button', { class: 'fn-paym x', onClick: () => close('xsolla') }, h('span', { class: 'fn-xlogo' }, 'X'), h('div', null, h('b', null, `Pay ${usd(cost)} with Xsolla`), h('small', null, this.X.configured ? 'Card, PayPal, wallets · Pay Station' : 'Simulated · SDK not configured')))),
        h('div', { class: 'dlg-actions' }, h('button', { class: 'btn btn-text', onClick: () => close(null) }, 'Cancel')));
    });
    if (!r) return;
    let ok = false;
    if (r === 'funds') ok = F.buyCardWithFunds(id);
    else {
      const res = await this.X.checkout({ sku: t.sku, amount: cost, title: `${t.name} card`, sub: F.tier.rank ? `Upgrade from ${F.tier.name}` : 'Lifetime membership card' }, (o, x) => this.payStation(o, x));
      if (!res.ok) { if (res.reason !== 'canceled') OS.ui.toast(`Payment failed · ${res.reason}`); return; }
      ok = F.buyCardPaid(id, res.orderId);
    }
    if (!ok) return;
    this.preview = null;
    this.card.classList.remove('fn-new-card'); void this.card.offsetWidth; this.card.classList.add('fn-new-card');
    OS.audio?.uiSound?.('unlock');
    OS.ui.toast(`${t.name} card activated · ${UNLOCKS.filter((u) => u.tier === id).map((u) => u.name).join(', ') || 'perks'} unlocked`);
  }

  /** Simulated Xsolla Pay Station (used until the SDK is configured). Resolves {method} or null. */
  payStation(order) {
    const methods = [{ id: 'card', name: 'Credit / debit card', ic: 'wallet' }, { id: 'paypal', name: 'PayPal', ic: 'globe' }, { id: 'gpay', name: 'Google Pay', ic: 'phone' }, { id: 'apay', name: 'Apple Pay', ic: 'phone' }, { id: 'eft', name: 'Instant EFT', ic: 'bolt' }];
    let m = 'card';
    return this.modal((close) => {
      const list = methods.map((x) => h('button', { class: 'ps-m', onClick: () => { m = x.id; sync(); } }, h('i'), icon(x.ic, 22), h('span', null, x.name)));
      const form = h('div', { class: 'ps-form' },
        h('label', null, h('small', null, 'Card number'), h('input', { value: '4111 1111 1111 1111', readOnly: true })),
        h('div', { class: 'ps-2' }, h('label', null, h('small', null, 'Expiry'), h('input', { value: '12/30', readOnly: true })), h('label', null, h('small', null, 'CVV'), h('input', { value: '123', readOnly: true }))),
        h('label', null, h('small', null, 'Cardholder'), h('input', { value: holderName(), readOnly: true })));
      const alt = h('div', { class: 'ps-alt' });
      const pay = h('button', { class: 'ps-pay', onClick: () => {
        pay.disabled = true; pay.classList.add('busy'); pay.textContent = 'Processing…';
        setTimeout(() => { pay.classList.remove('busy'); pay.classList.add('ok'); pay.textContent = 'Payment successful'; setTimeout(() => close({ method: m }), 700); }, 1300);
      } }, `Pay ${usd(order.amount)}`);
      const sync = () => { list.forEach((b, i) => b.classList.toggle('on', methods[i].id === m)); form.style.display = m === 'card' ? '' : 'none'; alt.style.display = m === 'card' ? 'none' : ''; alt.textContent = `You would be sent to ${methods.find((x) => x.id === m).name} to approve ${usd(order.amount)}.`; };
      sync();
      return h('div', null,
        h('div', { class: 'ps-head' }, h('b', null, 'xsolla'), h('span', null, 'Pay Station'), h('em', null, 'Sandbox simulation · SDK not configured'), h('button', { class: 'ps-x', onClick: () => close(null) }, icon('close', 22))),
        h('div', { class: 'ps-body' },
          h('div', { class: 'ps-order' }, h('small', null, 'Frontier · order'), h('b', null, order.title), h('span', null, order.sub), h('div', { class: 'ps-amt' }, h('span', null, 'Total'), h('b', null, usd(order.amount))), h('small', { class: 'ps-sku' }, `SKU ${order.sku}`)),
          h('div', { class: 'ps-main' }, h('div', { class: 'ps-ms' }, ...list), form, alt, pay, h('small', { class: 'ps-fine' }, 'Test card · nothing is charged. Configure Xsolla (services/xsolla.js) to use real Pay Station.'))));
    }, 'ps');
  }

  xsollaInfo() {
    const X = this.X;
    OS.ui.dialog({ title: 'Xsolla payments', icon: 'shield',
      body: h('div', { class: 'fn-xinfo' },
        h('p', null, X.configured ? `Connected to project ${X.cfg.projectId} (${X.mode}). Purchases open Xsolla Pay Station and are confirmed by your backend.` : 'The Xsolla SDK is not configured yet. Purchases run as a simulated sandbox payment so the flow can be tested; no money is charged.'),
        h('ol', null, h('li', null, 'Create the project in Xsolla Publisher Account and add the SKUs: funds_100 … funds_5000, card_titanium, card_aurum, card_iridium.'),
          h('li', null, 'Run a backend that creates Pay Station tokens and records paid orders from the webhook (keep the API key there).'),
          h('li', null, 'Call OS.services.xsolla.configure({ projectId, merchantId, tokenUrl, statusUrl, sandbox }).'))),
      actions: [{ label: 'OK', value: 1, variant: 'filled' }] });
  }
}
