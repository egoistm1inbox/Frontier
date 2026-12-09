// Wallet (Frontier Pay) — the real-money side of the game, separate from Exchange. Three pages (Funds · Card · History)
// plus a full-screen Convert page opened from Funds:
//   · Funds: balance, Add funds, Convert, quick top-ups, in-game currency tiles, a small card summary, recent activity
//   · Card: the membership card standing straight on a lit pedestal + the card list, one card per player
//   · Funds in USD: Add funds → Xsolla Pay Station (simulated until the SDK is configured)
//   · Convert funds → Credits / Epiccoin / Pigment / Voltcoin, with the card's bonus
//   · Cards: Carbon (free) · Titanium · Bullion · Iridium — bought once, upgraded by paying the difference
//   · History of top-ups, card purchases and conversions
// C++ port: FinanceActivity — Nav(Funds, Card, History) → FundsPage | ConvertPage | CardPage(CardStage + CardList) | HistoryPage.
import { OS } from '../os/system.js';
import { App, appBar, useCss } from '../os/app.js';
import { h, icon, clear, segmented, timeAgo } from '../os/ui.js';
import { TIERS, TIER, UNLOCKS, PACKS, CR_PER_USD, usd } from '../services/finance.js';
import { COIN, coinSvg, fmtSmart } from '../services/wallet.js';
import { memberCard, MARK } from './shared/memberCard.js';

const VIEWS = [{ value: 'funds', label: 'Wallet', icon: 'wallet' }, { value: 'card', label: 'Cards', icon: 'starFill' }, { value: 'history', label: 'History', icon: 'list' }];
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

    this.page = h('div', { class: 'fn-page' });

    this.root.append(this.bar, this.navRow, this.page);
    this.listen('finance:changed', () => this.render());
    this.listen('wallet:changed', () => this.render());
    this.listen('market:changed', () => this.render());
    this.listen('xsolla:config', () => this.renderXs());
    this.listen('settings:driverName', () => this.render(true));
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
    if (this.view === 'card' && this.iso) { this.isolate(false); return true; }
    return false;
  }
  go(v) {
    this.iso = false;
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
    const F = this.F, t = F.tier, name = holderName();
    // just you, your card and the balance printed on it; actions sit underneath the card
    const bal = h('div', { class: 'fc-bal' }, money(F.funds), h('small', null, 'Total balance'));
    const card = memberCard(F.card, { width: 820, holder: name, last4: F.last4, since: F.cardSince, tilt: true, extra: bal });
    if (this._flip === F.card) { card.classList.add('fn-new-card'); this._flip = null; }
    return h('div', { class: 'fn-home', style: { '--tc': t.color, '--tg': t.glow } },
      h('i', { class: 'fn-home-glow' }),
      h('div', { class: 'fn-home-col' },
        h('div', { class: 'fn-home-h' }, h('b', null, name), h('span', null, `${t.name} card · ending ${F.last4}`)),
        card,
        h('div', { class: 'fn-home-a' },
          h('button', { class: 'fn-bigbtn', onClick: () => this.addFunds() }, icon('plus', 24), h('span', null, 'Add funds')),
          h('button', { class: 'fn-bigbtn', onClick: () => this.openConvert() }, icon('swapH', 24), h('span', null, 'Convert')))));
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

  /* ================================================================ CARDS (carousel) */
  // All four cards stand on a pedestal; the selected one is in front, the rest stack behind it to the sides.
  // Swipe, the arrows, the dots or tapping a card behind brings it forward (CSS transitions do the motion).
  renderCardPage(fresh) {
    const F = this.F;
    if (this.sel == null || fresh && !this.preview) this.sel = F.tier.rank;
    if (this.preview) { this.sel = TIER[this.preview].rank; this.preview = null; }
    if (fresh || !this.carPage?.isConnected) {
      this.carItems = TIERS.map((t, i) => {
        const c = memberCard(t.id, { width: 520, holder: holderName(), last4: F.last4, since: t.id === F.card ? F.cardSince : Date.now() });
        return h('div', { class: 'fn-car-it', onClick: (e) => { e.stopPropagation(); if (this._dragged) return; if (this.iso) { if (i !== this.sel) this.isolate(false); return; } if (i !== this.sel) this.select(i); else this.isolate(true); } }, h('div', { class: 'fn-car-float' }, c), h('i', { class: 'fn-car-refl' }));
      });
      const ring = h('div', { class: 'fn-car-ring' }, ...this.carItems);
      this.carDots = h('div', { class: 'fn-car-dots' }, ...TIERS.map((t, i) => h('button', { onClick: () => this.select(i), title: t.name })));
      const stage = h('div', { class: 'fn-car' },
        h('i', { class: 'fn-car-glow' }),
        h('div', { class: 'fn-car-ped' }, h('i', { class: 'b' }), h('i', { class: 't' }), h('i', { class: 's' }), h('i', { class: 'l' })),
        ring,
        h('button', { class: 'fn-car-nav l', onClick: () => this.select(this.sel - 1) }, icon('back', 28)),
        h('button', { class: 'fn-car-nav r', onClick: () => this.select(this.sel + 1) }, icon('forward', 28)),
        this.carDots,
        this.carHint = h('div', { class: 'fn-car-hint' }),
        this.carDet = h('aside', { class: 'fn-car-det', onClick: (e) => e.stopPropagation() }));
      stage.addEventListener('click', () => { if (this.iso) this.isolate(false); });
      this.carStage = stage;
      // swipe
      let x0 = null;
      stage.addEventListener('pointerdown', (e) => { x0 = e.clientX; this._dragged = false; });
      stage.addEventListener('pointermove', (e) => { if (x0 != null && !this.iso && Math.abs(e.clientX - x0) > 60) { this._dragged = true; this.select(this.sel + (e.clientX < x0 ? 1 : -1)); x0 = null; } });
      const end = () => { x0 = null; setTimeout(() => { this._dragged = false; }, 0); };
      stage.addEventListener('pointerup', end); stage.addEventListener('pointercancel', end);
      this.carPage = h('div', { class: 'fn-cards' }, stage);
      clear(this.page).append(this.carPage);
    }
    this.layoutCarousel();
  }
  isolate(on) { this.iso = !!on; this.layoutCarousel(); }
  select(i) { const n = Math.max(0, Math.min(TIERS.length - 1, i)); if (n === this.sel) return; this.iso = false; this.sel = n; this.layoutCarousel(); OS.audio?.uiSound?.('tick'); }
  setPreview(id) { if (id && TIER[id]) { if (this.view === 'card') this.select(TIER[id].rank); else this.preview = id; } }
  layoutCarousel() {
    const F = this.F, s = this.sel, t = TIERS[s], iso = !!this.iso;
    this.carItems.forEach((el, i) => {
      const d = i - s, a = Math.abs(d), sg = Math.sign(d);
      // isolated: the chosen card moves left and grows, the others slide out of view
      el.style.transform = iso
        ? (d === 0 ? 'translateX(-330px) translateZ(60px) rotateY(10deg)' : `translateX(${-330 + sg * (900 + a * 120)}px) translateZ(-400px) rotateY(${-sg * 30}deg)`)
        : `translateX(${d * 230 + sg * (a > 1 ? 20 * (a - 1) : 0)}px) translateZ(${-a * 170}px) rotateY(${-sg * 16}deg)`;
      el.style.zIndex = String(10 - a);
      el.style.opacity = iso && d !== 0 ? '0' : '1';
      el.style.setProperty('--dim', a ? String(Math.max(0.18, 0.5 - (a - 1) * 0.16)) : '1');
      el.classList.toggle('front', d === 0);
      el.classList.toggle('mine', TIERS[i].id === F.card);
    });
    this.carStage.classList.toggle('iso', iso);
    [...this.carDots.children].forEach((b, i) => b.classList.toggle('on', i === s));
    this.carPage.style.setProperty('--tg', t.glow); this.carPage.style.setProperty('--tc', t.color);
    if (this._flip) { const it = this.carItems[TIER[this._flip].rank]?.querySelector('.fc-card'); if (it) { it.classList.remove('fn-new-card'); void it.offsetWidth; it.classList.add('fn-new-card'); } this._flip = null; }
    const mine = t.id === F.card, lower = t.rank < F.tier.rank, cost = F.upgradeCost(t.id);
    clear(this.carHint).append(h('b', null, t.name), h('span', null, mine ? 'Your card · tap for details' : 'Tap the card for details'));
    if (!iso) return;
    const ul = UNLOCKS.filter((u) => u.tier === t.id);
    const act = mine ? h('span', { class: 'fn-state cur big' }, icon('check', 20), 'This is your card')
      : lower ? h('span', { class: 'fn-state big' }, `Included with your ${F.tier.name} card`)
      : btn(`${F.tier.rank ? 'Upgrade to' : 'Get'} ${t.name} · ${usd(cost)}`, 'white', () => this.upgrade(t.id), 'arrowUpRight');
    clear(this.carDet).append(
      h('button', { class: 'fn-det-x', title: 'Close', onClick: () => this.isolate(false) }, icon('close', 24)),
      h('small', { class: 'fn-det-k' }, mine ? 'Your card' : t.price ? 'Lifetime card' : 'Starter card'),
      h('h2', null, t.name),
      h('p', null, t.blurb),
      h('div', { class: 'fn-det-stats' },
        h('div', null, h('b', null, t.price ? usd(t.price) : 'Free'), h('small', null, t.price ? 'once · no subscription' : 'every driver has one')),
        h('div', null, h('b', null, t.bonus ? `+${Math.round(t.bonus * 100)}%` : '—'), h('small', null, 'conversion bonus'))),
      h('ul', { class: 'fn-det-list' }, ...t.perks.map((p) => h('li', null, icon('check', 18), h('span', null, p))),
        ...ul.map((u) => h('li', { class: 'ex' }, icon('starFill', 18), h('span', null, h('em', null, u.kind), ` ${u.name}`)))),
      h('div', { class: 'fn-det-a' }, act, !mine && !lower && F.paid ? h('small', null, `You pay only the difference: ${usd(t.price)} − ${usd(F.paid)} already paid`) : h('small', null, 'One card per player · you keep every lower card\'s unlocks')));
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
    this._flip = id; this.render();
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
