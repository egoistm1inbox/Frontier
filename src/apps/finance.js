// Wallet (Frontier Pay) — the real-money side of the game, separate from Exchange. Three pages (Funds · Card · History)
// plus a full-screen Convert page opened from Funds:
//   · Funds: balance, Add funds, Convert, quick top-ups, in-game currency tiles, a small card summary, recent activity
//   · Card: the membership card standing straight on a lit pedestal + the card list, one card per player
//   · Funds in USD: Add funds → Xsolla Pay Station (simulated until the SDK is configured)
//   · Convert funds → Credits / Epiccoin / Pigment / Voltcoin, with the card's bonus
//   · Cards: Carbon (free) · Titanium · Aurum · Iridium — bought once, upgraded by paying the difference
//   · History of top-ups, card purchases and conversions
// C++ port: FinanceActivity — Nav(Funds, Card, History) → FundsPage | ConvertPage | CardPage(CardStage + CardList) | HistoryPage.
import { OS } from '../os/system.js';
import { App, appBar, useCss } from '../os/app.js';
import { h, icon, clear, segmented, timeAgo } from '../os/ui.js';
import { TIERS, TIER, UNLOCKS, PACKS, CR_PER_USD, usd } from '../services/finance.js';
import { COIN, coinSvg, fmtSmart } from '../services/wallet.js';
import { memberCard, MARK } from './shared/memberCard.js';

const VIEWS = [{ value: 'funds', label: 'Funds', icon: 'wallet' }, { value: 'card', label: 'Card', icon: 'starFill' }, { value: 'history', label: 'History', icon: 'list' }];
const LEGACY = { cards: 'card', activity: 'history' };
const FILTERS = [{ value: 'all', label: 'All' }, { value: 'topup', label: 'Top-ups' }, { value: 'convert', label: 'Conversions' }, { value: 'card', label: 'Cards' }];
const CONVERT_TO = ['CR', 'EPC', 'PGM', 'VLT'];
const ACT_IC = { topup: 'plus', card: 'starFill', convert: 'swapH', reward: 'sparkle' };
const btn = (label, cls, onClick, ic) => h('button', { class: `fn-btn ${cls || ''}`, onClick }, ic ? icon(ic, 22) : null, h('span', null, label));
const holderName = () => OS.services.account?.session?.displayName || OS.settings.get('driverName') || 'Driver';
const money = (c, cls = '') => { const s = usd(c), i = s.lastIndexOf('.'); return h('span', { class: `fn-money ${cls}` }, s.slice(0, i), h('em', null, s.slice(i))); };
const perUsd = (coin, bonus) => (CR_PER_USD * (1 + bonus)) / OS.services.wallet.price(coin);

export default class FinanceApp extends App {
  onCreate(intent) {
    useCss('finance');
    this.F = OS.services.finance; this.X = OS.services.xsolla; this.W = OS.services.wallet;
    this.view = 'funds'; this.preview = null; this.filter = 'all';
    this.cv = { amt: 500, coin: 'CR' };                       // convert screen state (cents, coin)

    this.xs = h('button', { class: 'fn-xs', onClick: () => this.xsollaInfo() });
    this.bar = appBar({ title: 'Wallet', subtitle: 'Frontier Pay · funds and card', onBack: () => this.back(), actions: [this.xs] });
    this.nav = segmented(VIEWS, this.view, (v) => this.go(v), 'fn-nav');
    this.navRow = h('div', { class: 'fn-navrow' }, this.nav);

    // the card page keeps one persistent card element so purchases can play the flip animation on it
    this.card = memberCard(this.F.card, { width: 560, holder: holderName(), last4: this.F.last4, since: this.F.cardSince, tilt: false });
    this.page = h('div', { class: 'fn-page' });

    this.root.append(this.bar, this.navRow, this.page);
    this.listen('finance:changed', () => this.render());
    this.listen('wallet:changed', () => this.render());
    this.listen('market:changed', () => this.render());
    this.listen('xsolla:config', () => this.renderXs());
    this.listen('settings:driverName', () => this.card.setHolder(holderName()));
    this.render();
    this.onIntent(intent);
  }
  onIntent(it) {
    if (!it) return;
    const v = LEGACY[it.tab] || it.tab || it.view;
    if (v === 'convert') this.openConvert(it.coin);
    else if (VIEWS.some((x) => x.value === v)) this.go(v);
    if (it.upgrade && TIER[it.upgrade]) { this.go('card'); this.setPreview(it.upgrade); setTimeout(() => this.upgrade(it.upgrade), 250); }
    if (it.action === 'funds') setTimeout(() => this.addFunds(), 250);
    if (it.action === 'convert') this.openConvert(it.coin);
  }
  back() { if (!this.onBack()) OS.wm.back(); }
  onBack() {
    if (this.view === 'convert') { this.go('funds'); return true; }
    if (this.preview) { this.setPreview(null); return true; }
    return false;
  }
  go(v) {
    if (v !== 'card') this.preview = null;
    this.view = v; if (v !== 'convert') this.nav.set(v);
    this.render(true);
  }

  render(fresh = false) {
    this.renderXs();
    this.navRow.classList.toggle('hide', this.view === 'convert');
    if (this.view === 'convert') this.bar.setTitle('Convert funds', 'Wallet · USD funds into in-game currency · one way'); else this.bar.setTitle('Wallet', 'Frontier Pay · funds and card');
    this.root.dataset.view = this.view;
    if (this.view === 'card') { this.renderCardPage(fresh); return; }
    const sc = fresh ? 0 : this.page.scrollTop;
    clear(this.page).append(this.view === 'convert' ? this.pageConvert() : this.view === 'history' ? this.pageHistory() : this.pageFunds());
    this.page.scrollTop = sc;
  }
  renderXs() {
    const m = this.X.mode;
    this.xs.className = `fn-xs ${m}`;
    clear(this.xs).append(h('i'), h('span', null, m === 'simulated' ? 'Xsolla · not configured' : m === 'sandbox' ? 'Xsolla · sandbox' : 'Xsolla · live'));
  }

  /* ================================================================ FUNDS */
  pageFunds() {
    const F = this.F, W = this.W, t = F.tier;
    const quick = PACKS.filter((p) => [500, 1000, 2000, 5000].includes(p.amount)).map((p) => h('button', { class: 'fn-qa', onClick: () => this.addFunds(p.amount) }, `+${usd(p.amount, false)}`));
    const hero = h('section', { class: 'fn-hero' },
      h('div', { class: 'fn-f-head' }, h('div', null, h('b', null, 'Funds'), h('span', null, 'USD · paid through Xsolla')), h('span', { class: 'fn-f-mark', html: MARK })),
      h('div', { class: 'fn-f-big' }, money(F.funds, 'xl')),
      h('div', { class: 'fn-f-sub' }, `$1 = ${(CR_PER_USD * (1 + t.bonus)).toLocaleString('en-US')} CR with your ${t.name} card${t.bonus ? ` (+${Math.round(t.bonus * 100)}% bonus)` : ''}`),
      h('div', { class: 'fn-f-act' }, btn('Add funds', 'white', () => this.addFunds(), 'plus'), btn('Convert', 'accent', () => this.openConvert(), 'swapH')),
      h('div', { class: 'fn-qrow' }, h('span', null, 'Quick add'), ...quick));
    const coins = h('section', { class: 'fn-coinsec' },
      h('div', { class: 'fn-sec-h' }, h('b', null, 'In-game currency'), h('span', null, 'Converted from funds · spend in Marketplace, Paint and Exchange')),
      h('div', { class: 'fn-ctiles' }, ...CONVERT_TO.map((c) => h('div', { class: 'fn-ctile', style: { '--cc': COIN[c].color } },
        h('div', { class: 'fn-ct-top' }, h('span', { html: coinSvg(c, 44) }), h('div', null, h('b', null, COIN[c].name), h('small', null, COIN[c].use))),
        h('div', { class: 'fn-ct-bal' }, fmtSmart(W.balance(c), c), h('em', null, ` ${c}`)),
        h('div', { class: 'fn-ct-rate' }, `$1 → ${fmtSmart(perUsd(c, t.bonus), c)} ${c}`),
        h('div', { class: 'fn-ct-act' }, btn('Convert', 'soft sm', () => this.openConvert(c), 'swapH'), h('button', { class: 'fn-ct-ex', title: 'Open in Exchange', onClick: () => OS.launch('exchange', { coin: c }) }, icon('arrowUpRight', 20)))))));
    // the card lives on its own page — here only a small summary that links to it
    const cardBox = h('button', { class: 'fn-mycard', onClick: () => this.go('card') },
      h('div', { class: 'fn-sec-h' }, h('b', null, 'Your card'), h('span', { class: 'fn-link' }, 'Open card', icon('chevRight', 18))),
      memberCard(F.card, { width: 420, holder: holderName(), last4: F.last4, since: F.cardSince, cls: 'mini' }),
      h('div', { class: 'fn-mc-t' }, h('b', null, t.name), h('span', null, t.bonus ? `+${Math.round(t.bonus * 100)}% bonus on every conversion` : 'No conversion bonus · Titanium adds +5%')));
    const recent = F.activity.slice(0, 4);
    const act = h('section', { class: 'fn-recent' },
      h('div', { class: 'fn-sec-h' }, h('b', null, 'Recent activity'), recent.length ? h('button', { class: 'fn-link', onClick: () => this.go('history') }, 'See all', icon('chevRight', 18)) : null),
      recent.length ? h('div', { class: 'fn-acts' }, ...recent.map((a) => this.actRow(a))) : h('div', { class: 'fn-empty sm' }, h('span', null, 'Funds you add and conversions show up here.')));
    return h('div', { class: 'fn-fgrid' }, h('div', { class: 'fn-col' }, hero, coins), h('div', { class: 'fn-col' }, cardBox, act));
  }

  /* ================================================================ CONVERT (full screen) */
  openConvert(coin) {
    const F = this.F;
    if (coin && CONVERT_TO.includes(coin)) this.cv.coin = coin;
    this.cv.amt = Math.max(0, Math.min(F.funds, this.cv.amt || 500)) || Math.min(F.funds, 500);
    this.go('convert');
  }
  pageConvert() {
    const F = this.F, W = this.W, t = F.tier, cv = this.cv, none = F.funds <= 0;
    const fixAmt = () => { cv.amt = Math.max(0, Math.min(F.funds, Math.round(cv.amt))); };
    fixAmt();
    // ---- refs updated live while typing (no full re-render so the input keeps focus)
    const inp = h('input', { class: 'fn-cv-in', type: 'number', min: '0', step: '0.01', disabled: none, value: (cv.amt / 100).toFixed(2),
      oninput: () => { cv.amt = Math.round(parseFloat(inp.value || '0') * 100); fixAmt(); sync(); },
      onblur: () => { inp.value = (cv.amt / 100).toFixed(2); } });
    const pills = [0.1, 0.25, 0.5, 1].map((f) => h('button', { class: 'fn-pill', disabled: none, onClick: () => { cv.amt = f === 1 ? F.funds : Math.max(1, Math.floor(F.funds * f)); inp.value = (cv.amt / 100).toFixed(2); sync(); } }, f === 1 ? 'Max' : `${f * 100}%`));
    const bar = h('i'), meter = h('div', { class: 'fn-cv-meter' }, bar);
    const recvIc = h('span', { class: 'fn-cv-ric' }), recv = h('b', { class: 'fn-cv-recv' }), recvSub = h('small'), toName = h('span');
    const rows = h('div', { class: 'fn-cv-rows' }), go = h('button', { class: 'fn-btn white fn-cv-go', onClick: () => this.doConvert() });
    const picks = CONVERT_TO.map((c) => h('button', { class: 'fn-cv-pick', style: { '--cc': COIN[c].color }, onClick: () => { cv.coin = c; sync(); } },
      h('span', { html: coinSvg(c, 46) }),
      h('div', null, h('b', null, COIN[c].name), h('small', null, COIN[c].use)),
      h('div', { class: 'fn-cv-pr' }, h('b', null, `${fmtSmart(perUsd(c, t.bonus), c)}`), h('small', null, `${c} per $1`)),
      h('i', { class: 'fn-cv-tick' }, icon('check', 18))));
    const sync = () => {
      const q = F.quote(cv.amt, cv.coin), c = cv.coin, ok = q.ok && q.receive > 0;
      picks.forEach((b, i) => b.classList.toggle('on', CONVERT_TO[i] === c));
      bar.style.width = `${F.funds ? Math.min(100, cv.amt / F.funds * 100) : 0}%`;
      recvIc.innerHTML = coinSvg(c, 56); toName.textContent = COIN[c].name;
      recv.textContent = `${fmtSmart(ok ? q.receive : 0, c)}`; recv.dataset.c = c;
      recvSub.textContent = `Balance ${fmtSmart(W.balance(c), c)} → ${fmtSmart(W.balance(c) + (ok ? q.receive : 0), c)} ${c}`;
      const row = (k, v, cls = '') => h('div', { class: cls }, h('span', null, k), h('b', null, v));
      clear(rows).append(
        row('Rate', `$1 = ${fmtSmart(CR_PER_USD / W.price(c), c)} ${c}`),
        row(`${t.name} card bonus`, t.bonus ? `+${Math.round(t.bonus * 100)}% · +${fmtSmart(ok ? q.bonusCoin : 0, c)} ${c}` : 'None', t.bonus ? 'bonus' : 'dim'),
        row('Funds after', usd(F.funds - (ok ? cv.amt : 0))),
        row('You receive', `${fmtSmart(ok ? q.receive : 0, c)} ${c}`, 'tot'));
      go.disabled = !ok;
      clear(go).append(icon('swapH', 22), h('span', null, ok ? `Convert ${usd(cv.amt)} to ${fmtSmart(q.receive, c)} ${c}` : none ? 'Add funds to convert' : 'Enter an amount'));
    };
    sync();

    const from = h('div', { class: 'fn-cv-box' },
      h('div', { class: 'fn-cv-lbl' }, h('span', null, 'From · Funds (USD)'), h('span', null, `Available ${usd(F.funds)}`)),
      none ? h('div', { class: 'fn-cv-none' }, h('b', null, 'No funds yet'), h('span', null, 'Add funds through Xsolla first, then convert them here.'), btn('Add funds', 'white sm', () => this.addFunds(), 'plus'))
        : h('div', { class: 'fn-cv-amt' }, h('span', { class: 'fn-cv-cur' }, '$'), inp),
      none ? null : meter, none ? null : h('div', { class: 'fn-cv-pills' }, ...pills));
    const to = h('div', { class: 'fn-cv-box to' },
      h('div', { class: 'fn-cv-lbl' }, h('span', null, 'To · ', toName), h('span', null, 'In-game wallet')),
      h('div', { class: 'fn-cv-out' }, recvIc, recv), recvSub);
    const swap = h('div', { class: 'fn-cv-swap' }, h('span', null, icon('swapV', 26)));
    // the card is shown on its own beside the converter: it decides the bonus
    const nxt = TIERS[t.rank + 1];
    const cardSide = h('div', { class: 'fn-cv-card' },
      memberCard(F.card, { width: 230, holder: holderName(), last4: F.last4, since: F.cardSince, cls: 'mini' }),
      h('div', null, h('small', null, 'Applied card'), h('b', null, `${t.name} card`), h('span', null, t.bonus ? `+${Math.round(t.bonus * 100)}% bonus currency on every conversion` : 'No bonus on conversions'),
        nxt ? h('button', { class: 'fn-link', onClick: () => { this.go('card'); this.setPreview(nxt.id); } }, `${nxt.name} gives +${Math.round(nxt.bonus * 100)}%`, icon('chevRight', 18)) : null));
    return h('div', { class: 'fn-cv' },
      h('div', { class: 'fn-cv-grid' },
        h('section', { class: 'fn-cv-main' }, from, swap, to, rows, go),
        h('aside', { class: 'fn-cv-side' }, h('div', { class: 'fn-sec-h' }, h('b', null, 'Convert to'), h('span', null, 'Rates include your card bonus')), h('div', { class: 'fn-cv-picks' }, ...picks), cardSide)));
  }
  doConvert() {
    const F = this.F, { amt, coin } = this.cv;
    const q = F.convert(amt, coin);
    if (!q) return;
    OS.audio?.uiSound?.('unlock'); OS.ui.toast(`+${fmtSmart(q.receive, coin)} ${coin} added · ${usd(amt)} converted`);
    this.cv.amt = Math.min(F.funds, amt);
    this.render();
    this.page.querySelector('.fn-cv-out')?.classList.add('flash');
  }

  /* ================================================================ CARD (own page) */
  renderCardPage(fresh) {
    if (fresh || !this.cardPage?.isConnected) {
      this.stage = h('div', { class: 'fn-stage' });
      this.stageTag = h('div', { class: 'fn-stag' });
      this.stage.append(h('i', { class: 'fn-rings' }), h('i', { class: 'fn-glow' }), this.stageTag,
        h('div', { class: 'fn-float' }, this.card),
        h('div', { class: 'fn-ped' }, h('i', { class: 'fn-ped-body' }), h('i', { class: 'fn-ped-top' }), h('i', { class: 'fn-ped-light' })));
      this.cinfo = h('div', { class: 'fn-cinfo' });
      this.pane = h('div', { class: 'fn-pane' });
      this.cardPage = h('div', { class: 'fn-body' }, h('section', { class: 'fn-left' }, this.stage, this.cinfo), h('aside', { class: 'fn-right' }, this.pane));
      clear(this.page).append(this.cardPage);
    }
    this.renderStage(); this.renderPane();
  }
  setPreview(id) { this.preview = id && id !== this.F.card ? id : null; if (this.view === 'card') { this.renderStage(); this.renderPane(); } }
  renderStage() {
    const F = this.F, id = this.preview || F.card, t = TIER[id], mine = id === F.card;
    this.card.setTier(id);
    this.root.style.setProperty('--tg', t.glow); this.root.style.setProperty('--tc', t.color);
    clear(this.stageTag).append(h('span', { class: 'fn-chip' }, h('i'), mine ? 'My card' : 'Preview'), t.bonus ? h('span', { class: 'fn-chip dim' }, `+${Math.round(t.bonus * 100)}% conversion bonus`) : null);
    const cost = F.upgradeCost(id);
    const actions = mine
      ? [F.tier.rank < 3 ? btn(`Upgrade to ${TIERS[F.tier.rank + 1].name} · ${usd(F.upgradeCost(TIERS[F.tier.rank + 1].id))}`, 'white', () => this.upgrade(TIERS[F.tier.rank + 1].id), 'arrowUpRight') : h('span', { class: 'fn-top' }, icon('starFill', 20), 'Highest card'),
        btn('Card history', 'soft', () => { this.filter = 'card'; this.go('history'); }, 'list')]
      : [cost != null ? btn(`${F.tier.rank ? 'Upgrade' : 'Get'} ${t.name} · ${usd(cost)}`, 'white', () => this.upgrade(id), 'arrowUpRight') : h('span', { class: 'fn-top' }, icon('check', 20), `Your ${F.tier.name} card already includes this`),
        btn('Back to my card', 'soft', () => this.setPreview(null), 'back')];
    clear(this.cinfo).append(
      h('div', { class: 'fn-ci-t' },
        h('div', null, h('small', null, mine ? (F.tier.rank ? `Lifetime card · bought ${new Date(F.cardSince).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}` : 'Starter card · every driver has one') : `Lifetime card · ${t.price ? usd(t.price) : 'Free'}`),
          h('h2', null, `${t.name}`), h('p', null, t.blurb)),
        h('div', { class: 'fn-ci-a' }, ...actions)));
  }
  renderPane() {
    const sc = this.pane.scrollTop;
    clear(this.pane).append(this.paneCards());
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
            h('div', { class: 'fn-tier-h' }, h('b', null, t.name), h('span', null, t.price ? `${usd(t.price)} once` : 'Included')),
            h('ul', null, ...t.perks.map((p) => h('li', null, p)), ...ul.map((u) => h('li', { class: 'ex' }, `${u.kind}: ${u.name}`)))),
          act);
      }));
  }

  /* ================================================================ HISTORY */
  actRow(a) {
    return h('div', { class: `fn-act ${a.type}` },
      h('span', { class: 'fn-act-ic' }, icon(ACT_IC[a.type] || 'wallet', 22)),
      h('div', null, h('b', null, a.title), h('span', null, `${a.sub || a.via || ''}${a.sub || a.via ? ' · ' : ''}${timeAgo(a.ts)}`)),
      a.amount ? h('em', { class: a.amount > 0 ? 'pos' : '' }, `${a.amount > 0 ? '+' : '−'}${usd(Math.abs(a.amount))}`) : h('em', null, 'Free'));
  }
  pageHistory() {
    const A = this.F.activity, list = A.filter((a) => this.filter === 'all' || a.type === this.filter);
    const sum = (ty) => A.filter((a) => a.type === ty).reduce((s, a) => s + Math.abs(a.amount || 0), 0);
    const stats = h('div', { class: 'fn-hstats' },
      ...[['Added', sum('topup'), 'plus'], ['Converted', sum('convert'), 'swapH'], ['Spent on cards', sum('card'), 'starFill']].map(([k, v, ic]) => h('div', null, icon(ic, 22), h('small', null, k), h('b', null, usd(v)))));
    const seg = segmented(FILTERS, this.filter, (v) => { this.filter = v; this.render(); }, 'fn-hfilter');
    return h('div', { class: 'fn-hist' }, stats, seg,
      list.length ? h('div', { class: 'fn-acts' }, ...list.map((a) => this.actRow(a)))
        : h('div', { class: 'fn-empty' }, icon('wallet', 48), h('b', null, 'Nothing here yet'), h('span', null, 'Funds you add, cards you buy and conversions show up here.')));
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

  convert(coin) { this.openConvert(coin); }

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
