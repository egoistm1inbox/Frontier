// Marketplace: the shop for cosmetics and entertainment — games, magazines, theme packs, live scenes and liveries —
// paid for with credits from the market service. Purchases are delivered for real: games download to the app
// grid, magazines open in the Magazines app, themes re-skin the OS, liveries unlock in Paint.
// Library holds everything you own plus app updates. No performance upgrades are sold here (that is Tune).
import { needCoins } from './shared/coins.js';
import { OS } from '../os/system.js';
import { App, appBar, useCss } from '../os/app.js';
import { h, icon, appIcon, clear, ViewStack, button, fmtNum, segmented, avatar, timeAgo } from '../os/ui.js';
import { CATALOG } from '../os/packages.js';
import { GAMES, THEMES, LIVERIES, CLUSTERS, SCENES } from '../services/market.js';
import { PLACES, sceneStill, sceneSpots, placeScene, removeScene } from '../services/scenes.js';
import { ISSUES, TITLES, titleOf } from '../services/magazines.js';
import { ICON_SHAPES, FONTS, WALLPAPERS, ACCENTS } from '../os/settings.js';
import { PLAYERS } from '../services/people.js';
import { magCover } from './shared/magcover.js';
import { memberCard } from './shared/memberCard.js';
import { usd } from '../services/finance.js';

const REVIEW_TEXT = ['Exactly what I wanted for the waits between races.', 'Love the latest update, much snappier.', 'Great value for the Epiccoin.', 'Could use more content but solid overall.', 'Best purchase I have made on the platform.', 'Clean, quick and does exactly what it says.'];
const WHATS_NEW = { radio: 'New Race Control channel, improved noise suppression and per-player volume.', telemetry: 'Tyre pressure brackets, heading tape and pitch/roll inclinometers.' };
const TABS = [{ value: 'discover', label: 'Discover' }, { value: 'games', label: 'Games' }, { value: 'magazines', label: 'Magazines' }, { value: 'themes', label: 'Themes' }, { value: 'scenes', label: 'Live scenes' }, { value: 'liveries', label: 'Liveries' }, { value: 'clusters', label: 'Clusters' }, { value: 'library', label: 'Library' }];
const LEGACY_TAB = { parts: 'discover', apps: 'library', updates: 'library', owned: 'library' };
const cr = (n) => `${Math.round(n).toLocaleString('en-US')} EPC`;
const clStill = (c) => new URL(`../../assets/clusters/c${c.index}.jpg`, import.meta.url).href;
const thumb = (photoId) => new URL(`../../assets/gallery/t${photoId.slice(1)}.jpg`, import.meta.url).href;

/** Flat side-view car in a livery's colours (no gradients). */
function carSide(p, w = 360) {
  const stripe = p.livery?.type === 'twin' ? `<rect x="40" y="70" width="282" height="${Math.max(4, p.livery.width * 60)}" fill="${p.livery.color}"/>`
    : p.livery?.type === 'side' ? `<rect x="58" y="${88 - (p.livery.offset || 0) * 40}" width="250" height="${Math.max(3, p.livery.width * 60)}" fill="${p.livery.color}"/>` : '';
  return `<svg viewBox="0 0 360 140" width="${w}" xmlns="http://www.w3.org/2000/svg">
    <path d="M22 98 Q20 80 40 74 L104 64 Q132 40 170 36 L226 36 Q256 38 282 62 L326 70 Q342 74 342 92 L340 104 L22 104 Z" fill="${p.body.color}"/>
    <path d="M118 64 Q142 44 172 42 L222 42 Q246 44 266 64 Z" fill="${p.roof.color}"/>
    <path d="M128 62 Q148 48 172 47 L196 47 L196 62 Z M202 47 L222 47 Q240 49 254 62 L202 62 Z" fill="#0d0e10" opacity=".85"/>
    ${stripe}
    <rect x="22" y="100" width="320" height="6" fill="${p.accent.color}"/>
    ${[88, 274].map((x) => `<circle cx="${x}" cy="104" r="25" fill="#0b0b0c"/><circle cx="${x}" cy="104" r="15" fill="${p.rims.color}"/><circle cx="${x}" cy="104" r="5" fill="#0b0b0c"/><rect x="${x - 12}" y="${92}" width="6" height="9" rx="2" fill="${p.calipers.color}"/>`).join('')}
  </svg>`;
}

/** Miniature home screen rendered with a theme pack's own settings. */
function themePreview(t, big) {
  const S = t.set, shape = ICON_SHAPES.find((x) => x.id === S.iconShape)?.radius || '50%', font = FONTS.find((f) => f.id === S.font)?.stack;
  const bg = S.wallpaperPhoto ? { backgroundImage: `url("${thumb(S.wallpaperPhoto)}")` } : { background: WALLPAPERS.find((w) => w.id === S.wallpaper)?.css || '#141517' };
  const day = S.theme === 'day';
  return h('div', { class: `th-prev ${big ? 'big' : ''} ${day ? 'day' : ''}`, style: { ...bg, '--th-accent': S.accent, '--th-font': font } },
    h('div', { class: 'th-sb' }, h('span', null, '12:45'), h('span', { class: 'th-sb-r' }, '82%')),
    h('div', { class: 'th-clock' }, h('b', null, '12:45'), h('span', null, 'Sunday 6 December')),
    h('div', { class: 'th-icons' }, ...['configurator', 'paint', 'telemetry', 'radio', 'gallery'].map((n) => { const a = appIcon(n, 0, 'th-ico'); a.style.borderRadius = shape; return a; })),
    h('div', { class: 'th-pill' }, h('i'), h('i', { class: 'on' }), h('i')));
}

export default class StoreApp extends App {
  onCreate(intent) {
    useCss('store');
    this.M = OS.services.market;
    this.tab = 'discover';
    this.creditsEl = h('div', { class: 'mk-credits', title: 'Top up Epiccoin in Exchange', style: { cursor: 'pointer' }, onClick: () => OS.launch('exchange', { tab: 'buy', coin: 'EPC' }) });
    this.bar = appBar({ title: 'Marketplace', onBack: () => this.onBack(), actions: [this.creditsEl] });
    this.searchIn = h('input', { class: 'st-search', placeholder: 'Search games, magazines, themes, scenes, clusters', oninput: () => this._search(), onfocus: () => this._search() });
    this.tabs = segmented(TABS, this.tab, (v) => this.setTab(v), 'st-tabs');
    this.bar.querySelector('.appbar-titles').after(h('div', { class: 'st-searchbox' }, icon('search', 22), this.searchIn), this.tabs);
    this.stackRoot = h('div', { class: 'st-main' });
    this.stack = new ViewStack(this.stackRoot);
    this.root.append(this.bar, this.stackRoot);
    this.reviews = this.storageGet('reviews', {});
    this.listen('packages:progress', (p) => this._progress(p));
    this.listen('packages:changed', () => this._rerender());
    this.listen('finance:changed', (e) => { if (e.what === 'card' || e.what === 'reset') this._rerender(); });
    this.listen('market:changed', () => { this._credits(); this._rerender(); });
    this.listen('cockpit:changed', (e) => { if (e.key === 'theme') this._rerender(); });
    this.listen('settings', (k) => { if (this.tab === 'themes' || this.stack.top?.meta.item?.startsWith('th-') || (k && ('homeWall' in k || 'lockWall' in k || 'homeScene' in k || 'lockScene' in k))) this._rerender(); });
    this._credits();
    if (this.M.refund) { const r = this.M.refund; this.M.refund = 0; setTimeout(() => OS.ui.toast(`Performance parts are no longer sold here — ${cr(r)} refunded`), 600); }
    this.onIntent(intent);
    if (!this.stack.depth) this.setTab(this.tab);
  }
  onIntent(intent) {
    if (intent?.tab) { const t = LEGACY_TAB[intent.tab] || intent.tab; this.tabs.set(t); this.setTab(t); }
    if (intent?.app) this.detail(intent.app);
    if (intent?.item) this.itemDetail(intent.item);
  }
  onBack() {
    if (this.searchIn.value) { this.searchIn.value = ''; this.searchIn.blur(); this.setTab(this.tab); return true; }
    if (this.stack.depth > 1) { this.stack.pop(); this._sync(); return true; }
    if (this.tab !== 'discover') { this.tabs.set('discover'); this.setTab('discover'); return true; }
    return false;
  }
  _credits() { clear(this.creditsEl).append(h('span', { class: 'kv-k' }, 'Balance'), h('b', null, cr(this.M.credits))); }
  _sync() { this.bar.showBack(this.stack.depth > 1); }
  setTab(t) { if (!TABS.some((x) => x.value === t)) t = 'discover'; this.tab = t; this.tabs.set(t); this.stack.reset(this._tabView(t), { tab: t }); this._sync(); }
  _viewFor(meta) { return meta.app ? this._appDetail(meta.app) : meta.item ? this._itemView(meta.item) : meta.search != null ? this._searchView(meta.search) : this._tabView(meta.tab); }
  _rerender() {
    for (const s of this.stack.stack) { const sc = s.el.scrollTop; s.el.replaceChildren(this._viewFor(s.meta)); s.el.scrollTop = sc; }
  }
  _tabView(t) {
    return { games: () => this._gamesView(), magazines: () => this._magsView(), themes: () => this._themesView(), scenes: () => this._scenesView(), liveries: () => this._liveriesView(), clusters: () => this._clustersView(), library: () => this._libraryView() }[t]?.() || this._discoverView();
  }

  // ---- purchase / action buttons -------------------------------------------------
  async _buy(id) {
    const M = this.M, it = M.item(id), name = M.nameOf(id), kind = M.kind(id);
    if (!M.cardAllows(id)) { this._needCard('magazines', name); return; }
    if (it.price > 0) {
      if (!M.canAfford(id)) { needCoins('EPC', it.price - M.credits, name); return; }
      const ok = await OS.ui.confirm(`Buy ${name}?`, `${cr(it.price)} will be taken from your balance of ${cr(M.credits)}.${kind === 'scene' ? ` It installs straight onto your ${PLACES[it.place].toLowerCase()}.` : ''}`, `Buy · ${cr(it.price)}`);
      if (!ok) return;
    }
    if (!M.buy(id)) return;
    OS.ui.toast({ game: `${name} is downloading to your apps`, magazine: `${name} added to Magazines`, theme: `${name} is ready — tap Apply`, livery: `${name} is now in Paint`, cluster: `${name} unlocked — choose it in Cockpit`, scene: `${name} is installing to your ${PLACES[it.place].toLowerCase()}` }[kind]);
  }
  /** Wallet card gate: explain which card is needed and offer to upgrade in Wallet. */
  async _needCard(feature, name) {
    const F = OS.services.finance, t = F.required(feature);
    const cost = F.upgradeCost(t.id);
    const body = h('div', { style: { display: 'flex', gap: '22px', alignItems: 'center' } }, memberCard(t.id, { width: 240, holder: OS.settings.get('driverName') || 'Driver', last4: F.last4, cls: 'mini' }),
      h('div', { style: { fontSize: '18px', color: 'var(--text2)', lineHeight: 1.45 } }, `Magazines are for ${t.name} card holders and above. You have the ${F.tier.name} card.`, h('br'), h('b', { style: { color: 'var(--text)' } }, `${F.tier.rank ? 'Upgrade' : 'Get'} ${t.name} for ${usd(cost)}`), ' — one-time, in Wallet.'));
    const v = await OS.ui.dialog({ title: `${t.name} card needed`, body, actions: [{ label: 'Not now', value: 0, variant: 'text' }, { label: `See ${t.name} in Wallet`, value: 1, variant: 'filled' }] });
    if (v) OS.launch('finance', { upgrade: t.id });
  }
  /** One action control for any item; wrapped so download progress can swap it in place. */
  _act(id, big) {
    const M = this.M, P = OS.packages, kind = M.kind(id), it = M.item(id);
    const wrap = h('div', { class: `st-act ${big ? 'big' : ''}`, dataset: { id } });
    const stop = (fn) => (e) => { e.stopPropagation(); fn(); };
    const opts = (o = {}) => ({ small: !big, ...o });
    if (!M.isOwned(id) && !M.cardAllows(id)) {
      const t = OS.services.finance.required('magazines');
      wrap.append(button(big ? `${t.name} card · ${cr(it.price)}` : t.name, opts({ variant: 'tonal', icon: 'lock', onClick: stop(() => this._needCard('magazines', M.nameOf(id))) })));
      return wrap;
    }
    if (!M.isOwned(id)) {
      const free = it.price === 0;
      wrap.append(button(free ? 'Get' : big ? `Buy · ${cr(it.price)}` : cr(it.price), opts({ variant: free ? 'tonal' : 'filled', onClick: stop(() => this._buy(id)) })));
      return wrap;
    }
    if (kind === 'game') {
      const job = P.jobs.get(id);
      if (job) wrap.append(this._progEl(job));
      else if (!P.isInstalled(id)) wrap.append(button(big ? `Install · ${it.size} MB` : 'Install', opts({ variant: 'tonal', icon: 'download', onClick: stop(() => P.install(id)) })));
      else wrap.append(button('Play', opts({ icon: 'play', onClick: stop(() => OS.launch(id)) })));
    } else if (kind === 'magazine') {
      const job = P.jobs.get('newsstand');
      if (job) wrap.append(this._progEl(job, 'Getting Magazines'));
      else wrap.append(button('Read', opts({ variant: 'tonal', icon: 'book', onClick: stop(() => (P.isInstalled('newsstand') ? OS.launch('newsstand', { issue: id }) : P.install('newsstand'))) })));
      wrap.dataset.id = 'newsstand'; wrap.dataset.item = id;
    } else if (kind === 'theme') {
      if (M.activeTheme() === id) wrap.append(button('Applied', opts({ variant: 'outline', icon: 'check', disabled: true })));
      else wrap.append(button('Apply', opts({ variant: 'tonal', icon: 'sparkle', onClick: stop(() => { M.applyTheme(id); OS.ui.toast(`${it.name} applied`); }) })));
    } else if (kind === 'livery') {
      wrap.append(button(big ? 'Apply in Paint' : 'Apply', opts({ variant: 'tonal', icon: big ? 'palette' : null, onClick: stop(() => OS.launch('paint', { look: id })) })));
    } else if (kind === 'scene') {
      const job = P.jobs.get(id), on = sceneSpots(id), want = it.place;
      const placed = want === 'both' ? on.home && on.lock : on[want];
      if (job) wrap.append(this._progEl(job));
      else if (placed) wrap.append(button(big ? `On your ${PLACES[want].toLowerCase()}` : 'Live', opts({ variant: 'outline', icon: 'check', disabled: true })));
      else wrap.append(button(big ? `Set on ${PLACES[want].toLowerCase()}` : 'Set', opts({ variant: 'tonal', icon: big ? 'wallpaper' : null, onClick: stop(() => { placeScene(id, want); OS.ui.toast(`${it.name} is on your ${PLACES[want].toLowerCase()}`); }) })));
    } else if (kind === 'cluster') {
      const CS = OS.services.clusters;
      if (CS.theme === it.index) wrap.append(button('In use', opts({ variant: 'outline', icon: 'check', disabled: true })));
      else wrap.append(button(big ? 'Use this cluster' : 'Use', opts({ variant: 'tonal', icon: big ? 'gauge' : null, onClick: stop(() => { CS.select(it.index); OS.ui.toast(`Cluster set to ${it.shortName}`); }) })));
    }
    return wrap;
  }
  _progEl(job, label) {
    const pc = Math.round(job.progress * 100);
    return h('div', { class: 'st-prog' }, h('i', { style: { width: pc + '%' } }), h('span', null, `${label || (job.kind === 'update' ? 'Updating' : 'Installing')} ${pc}%`));
  }
  _progress({ id }) {
    this.root.querySelectorAll(`.st-act[data-id="${id}"]`).forEach((el) => {
      const big = el.classList.contains('big');
      el.replaceWith(el.dataset.item ? this._act(el.dataset.item, big) : this.M.item(id) ? this._act(id, big) : this._appAction(OS.packages.get(id), big));
    });
  }
  _owned(id) { return this.M.isOwned(id) ? h('span', { class: 'mk-own' }, 'Owned') : null; }
  _stars(r, size = 18) { return h('span', { class: 'st-stars' }, ...[1, 2, 3, 4, 5].map((i) => icon(i <= Math.round(r) ? 'starFill' : 'star', size))); }
  _shelf(title, tab, ...kids) {
    return h('section', { class: 'st-shelf' }, h('div', { class: 'st-shelf-h' }, h('div', { class: 'card-title plain' }, title), tab ? h('button', { class: 'st-more', onClick: () => this.setTab(tab) }, 'See all', icon('forward', 18)) : null), ...kids);
  }
  itemDetail(id) { if (!this.M.item(id)) return; this.stack.push(this._itemView(id), { item: id }); this._sync(); }
  _itemView(id) {
    const k = this.M.kind(id);
    return k === 'game' ? this._gameView(id) : k === 'magazine' ? this._magView(id) : k === 'theme' ? this._themeView(id) : k === 'cluster' ? this._clusterView(id) : k === 'scene' ? this._sceneView(id) : this._liveryView(this.M.livery(id));
  }

  // ---- discover --------------------------------------------------------------------
  _discoverView() {
    const g = GAMES[0];
    return h('div', { class: 'st-page' },
      h('div', { class: 'mk-hero rip', onClick: () => this.itemDetail(g.id) },
        h('img', { src: g.art, alt: '' }),
        h('div', { class: 'mk-hero-txt' }, h('span', { class: 'mk-hero-k' }, 'Featured game'), h('h1', null, g.name), h('p', null, g.tagline),
          h('div', { class: 'mk-hero-act' }, this._act(g.id, true), h('span', null, `${g.studio} · ${g.genre}`)))),
      this._shelf('New issues', 'magazines', h('div', { class: 'mk-row' }, ...ISSUES.map((i) => this._magCard(i)))),
      this._shelf('Theme packs', 'themes', h('div', { class: 'mk-tgrid' }, ...THEMES.slice(1, 5).map((t) => this._themeCard(t)))),
      this._shelf('Live scenes', 'scenes', h('div', { class: 'mk-sgrid' }, ...SCENES.slice(0, 4).map((s) => this._sceneCard(s)))),
      this._shelf('More games', 'games', h('div', { class: 'mk-ggrid four' }, ...GAMES.slice(1).concat(GAMES[0]).map((x) => this._gameCard(x, true)))),
      this._shelf('Liveries', 'liveries', h('div', { class: 'mk-lgrid' }, ...LIVERIES.slice(0, 4).map((l) => this._liveryCard(l)))),
      this._shelf('Instrument clusters', 'clusters', h('div', { class: 'mk-cgrid' }, ...CLUSTERS.slice(1).map((c) => this._clusterCard(c)))));
  }

  // ---- games -----------------------------------------------------------------------
  _gameCard(g, compact) {
    return h('div', { class: `mk-gcard rip ${compact ? 'compact' : ''}`, onClick: () => this.itemDetail(g.id) },
      h('div', { class: 'mk-gart' }, h('img', { src: g.art, alt: '', loading: 'lazy' }), this._owned(g.id)),
      h('div', { class: 'mk-grow' }, appIcon(g.id, compact ? 52 : 64),
        h('div', { class: 'mk-gmain' }, h('div', { class: 'mk-name' }, g.name), h('div', { class: 'mk-brand' }, `${g.genre} · ${g.rating.toFixed(1)} ★`)),
        this._act(g.id)));
  }
  _gamesView() {
    return h('div', { class: 'st-page' }, h('div', { class: 'mk-ggrid' }, ...GAMES.map((g) => this._gameCard(g))));
  }
  _gameView(id) {
    const g = this.M.game(id), owned = this.M.isOwned(id), inst = OS.packages.isInstalled(id);
    return h('div', { class: 'st-page mk-detail' },
      h('div', { class: 'mk-ghero' }, h('img', { src: g.art, alt: '' })),
      h('div', { class: 'st-d-head' }, appIcon(g.id, 120),
        h('div', { class: 'st-d-info' }, h('h1', null, g.name), h('div', { class: 'st-d-dev' }, g.studio), h('div', { class: 'st-d-tag' }, g.tagline),
          h('div', { class: 'st-d-actions' }, this._act(id, true),
            owned && inst ? button('Uninstall', { variant: 'outline', onClick: () => { OS.packages.uninstall(id); OS.ui.toast(`${g.name} uninstalled · you still own it`); } }) : null,
            h('span', { class: 'muted' }, owned ? (inst ? 'In your apps' : 'Owned · free to reinstall') : `Balance ${cr(this.M.credits)}`)))),
      h('div', { class: 'st-d-stats' },
        h('div', null, h('b', null, g.rating.toFixed(1), icon('starFill', 18)), h('span', null, `${fmtNum(OS.packages.get(id).reviews)} reviews`)),
        h('div', null, h('b', null, g.genre), h('span', null, 'Genre')),
        h('div', null, h('b', null, g.players), h('span', null, 'Players')),
        h('div', null, h('b', null, `${g.size} MB`), h('span', null, 'Size')),
        h('div', null, h('b', null, owned ? 'Owned' : cr(g.price)), h('span', null, 'Price'))),
      h('section', { class: 'st-sec' }, h('div', { class: 'card-title plain' }, 'About this game'), h('p', { class: 'st-desc' }, g.desc)),
      this._reviewsSec(id, owned));
  }

  // ---- magazines -------------------------------------------------------------------
  _magCard(i) {
    const M = this.M;
    return h('div', { class: 'mk-mcard rip', onClick: () => this.itemDetail(i.id) },
      magCover(i),
      h('div', { class: 'mk-mrow' }, h('div', null, h('div', { class: 'mk-mname' }, titleOf(i).name), h('div', { class: 'mk-brand' }, i.issue)),
        h('span', { class: 'mk-mprice' }, M.isOwned(i.id) ? 'Owned' : i.price ? cr(i.price) : 'Free')));
  }
  _magsView() {
    const F = OS.services.finance, gate = F && !F.allows('magazines') ? F.required('magazines') : null;
    const ban = gate ? h('button', { class: 'st-cardgate', onClick: () => OS.launch('finance', { upgrade: gate.id }) },
      memberCard(gate.id, { width: 150, holder: OS.settings.get('driverName') || 'Driver', last4: F.last4, cls: 'mini' }),
      h('div', null, h('b', null, `Magazines are for ${gate.name} card holders`), h('span', null, `You have the ${F.tier.name} card. ${F.tier.rank ? 'Upgrade' : 'Get'} ${gate.name} once for ${usd(F.upgradeCost(gate.id))} in Wallet.`)),
      icon('forward', 26)) : null;
    return h('div', { class: 'st-page' }, ban, ...TITLES.map((t) => {
      const list = ISSUES.filter((i) => i.title === t.id);
      return h('section', { class: 'st-shelf' }, h('div', { class: 'mk-mag-h' }, h('b', { style: { color: t.mast, fontFamily: FONTS.find((f) => f.id === t.font)?.stack } }, t.name), h('span', null, t.about)),
        h('div', { class: 'mk-row' }, ...list.map((i) => this._magCard(i))));
    }));
  }
  _magView(id) {
    const i = this.M.magazine(id), t = titleOf(i);
    return h('div', { class: 'st-page mk-detail' },
      h('div', { class: 'mk-mhead' }, magCover(i, { size: 'l' }),
        h('div', { class: 'mk-d-info' }, h('span', { class: 'kv-k' }, `${t.name} · ${t.about}`), h('h1', null, i.coverLine), h('div', { class: 'st-d-tag' }, `${i.issue} · ${i.articles.length} stories`),
          h('div', { class: 'st-d-actions' }, this._act(id, true), h('span', { class: 'muted' }, this.M.isOwned(id) ? 'In your library' : i.price ? `Balance ${cr(this.M.credits)}` : 'Free issue')),
          h('div', { class: 'card-title plain mk-inis' }, 'In this issue'),
          h('div', { class: 'mk-toc' }, ...i.articles.map((a, n) => h('div', { class: 'mk-toc-i' }, h('span', { class: 'mk-toc-n', style: { color: t.mast } }, String(n + 1).padStart(2, '0')), h('div', null, h('b', null, a.title), h('p', null, a.stand), h('small', null, a.by))))),
          h('div', { class: 'card-title plain mk-inis' }, 'Preview'),
          h('p', { class: 'st-desc mk-sample' }, i.articles[0].body[0]))));
  }

  // ---- themes ----------------------------------------------------------------------
  _themeCard(t) {
    const M = this.M, active = M.activeTheme() === t.id;
    return h('div', { class: `mk-tcard rip ${active ? 'active' : ''}`, onClick: () => this.itemDetail(t.id) },
      themePreview(t),
      h('div', { class: 'mk-lrow' }, h('div', null, h('div', { class: 'mk-name' }, t.name), h('div', { class: 'mk-brand' }, active ? 'Applied' : M.isOwned(t.id) ? 'Owned' : t.by)), this._act(t.id)));
  }
  _themesView() {
    return h('div', { class: 'st-page' }, h('div', { class: 'mk-tgrid' }, ...THEMES.map((t) => this._themeCard(t))));
  }
  _themeView(id) {
    const t = this.M.theme(id), S = t.set, a = ACCENTS.find((x) => x.id === S.accentId);
    const kv = (k, v, sw) => h('div', { class: 'mk-sw' }, sw || h('i', { class: 'none' }), h('span', { class: 'kv-k' }, k), h('b', null, v));
    const shape = ICON_SHAPES.find((x) => x.id === S.iconShape);
    return h('div', { class: 'st-page mk-detail' },
      h('div', { class: 'mk-thero' }, themePreview(t, true)),
      h('div', { class: 'mk-d-head' }, h('div', { class: 'mk-d-info' }, h('span', { class: 'kv-k' }, `Theme pack · ${t.by}`), h('h1', null, t.name), h('div', { class: 'st-d-tag' }, t.desc),
        h('div', { class: 'st-d-actions' }, this._act(id, true), h('span', { class: 'muted' }, this.M.activeTheme() === id ? 'This is your current look' : this.M.isOwned(id) ? 'Owned · switch any time' : `Balance ${cr(this.M.credits)}`)))),
      h('div', { class: 'card' }, h('div', { class: 'card-title' }, 'What’s included'),
        h('div', { class: 'mk-sws' },
          kv('Accent', a?.name || S.accent, h('i', { style: { background: S.accent } })),
          kv('Mode', { midnight: 'Graphite', graphite: 'Black', day: 'Light' }[S.theme], h('i', { style: { background: S.theme === 'day' ? '#e9ecf1' : S.theme === 'graphite' ? '#000' : '#17181b' } })),
          kv('Wallpaper', S.wallpaperPhoto ? 'Photo · home & lock' : 'Solid colour', h('i', { style: S.wallpaperPhoto ? { backgroundImage: `url("${thumb(S.wallpaperPhoto)}")`, backgroundSize: 'cover' } : { background: '#141517' } })),
          kv('Icons', shape?.name || S.iconShape, h('i', { class: 'mk-shape' }, h('em', { style: { borderRadius: shape?.radius, background: S.accent } }))),
          kv('Font', FONTS.find((f) => f.id === S.font)?.name || S.font, h('i', { class: 'mk-font', style: { fontFamily: FONTS.find((f) => f.id === S.font)?.stack } }, 'Aa')))));
  }

  // ---- live scenes -------------------------------------------------------------------
  /** Where a scene is live right now, as a short label ('' when it is on neither screen). */
  _sceneWhere(id) { const on = sceneSpots(id); return on.home && on.lock ? 'Home & lock' : on.home ? 'Home screen' : on.lock ? 'Lock screen' : ''; }
  _sceneCard(s) {
    const where = this._sceneWhere(s.id), own = this.M.isOwned(s.id);
    return h('div', { class: `mk-scard rip ${where ? 'active' : ''}`, style: { '--sa': s.tone }, onClick: () => this.itemDetail(s.id) },
      h('div', { class: 'mk-sart', style: { backgroundImage: `url("${sceneStill(s)}")` } },
        h('span', { class: 'mk-splace' }, icon(s.place === 'lock' ? 'lock' : s.place === 'home' ? 'home' : 'wallpaper', 16), PLACES[s.place]), h('em', null, 'LIVE')),
      h('div', { class: 'mk-lrow' }, h('div', null, h('div', { class: 'mk-name' }, s.name), h('div', { class: 'mk-brand' }, where ? `Live · ${where}` : own ? 'Owned' : s.by)), this._act(s.id)));
  }
  _scenesView() {
    return h('div', { class: 'st-page' },
      h('div', { class: 'mk-cnote' }, icon('wallpaper', 22), h('span', null, 'Live particle wallpapers. Each one installs to the screen shown on its card — the home screen behind the clock, the lock screen, or both — and you can move it any time.'), button('Wallpaper settings', { variant: 'tonal', small: true, onClick: () => OS.launch('settings', { page: 'style' }) })),
      h('div', { class: 'mk-sgrid' }, ...SCENES.map((s) => this._sceneCard(s))));
  }
  _sceneView(id) {
    const s = this.M.scene(id), own = this.M.isOwned(id), on = sceneSpots(id), busy = OS.packages.jobs.has(id);
    const put = (where) => { placeScene(id, where); OS.ui.toast(`${s.name} is on your ${PLACES[where].toLowerCase()}`); };
    const spot = (key, label, ic) => h('div', { class: `mk-sspot ${on[key] ? 'on' : ''}` }, icon(ic, 26), h('div', null, h('b', null, label), h('span', null, on[key] ? 'Showing this scene' : 'Not showing it')),
      own && !busy ? (on[key] ? button('Remove', { small: true, variant: 'text', onClick: () => { removeScene(id); OS.ui.toast(`${s.name} removed`); } }) : button('Set here', { small: true, variant: 'tonal', onClick: () => put(key) })) : null);
    return h('div', { class: 'st-page mk-detail' },
      h('div', { class: 'mk-shero', style: { backgroundImage: `url("${sceneStill(s)}")`, '--sa': s.tone } },
        h('button', { class: 'mk-splay', onClick: () => OS.screensaver?.show(String(s.scene)) }, icon('play', 30), 'Preview live')),
      h('div', { class: 'mk-d-head' }, h('div', { class: 'mk-d-info' }, h('span', { class: 'kv-k' }, `Live scene · ${s.by}`), h('h1', null, s.name), h('div', { class: 'st-d-tag' }, s.tagline),
        h('div', { class: 'st-d-actions' }, this._act(id, true), h('span', { class: 'muted' }, own ? (busy ? 'Installing…' : 'Owned · move it any time') : `Installs to your ${PLACES[s.place].toLowerCase()} · ${s.size} MB`)))),
      h('div', { class: 'card' }, h('div', { class: 'card-title' }, 'About this scene'), h('p', { class: 'st-desc' }, s.desc)),
      h('div', { class: 'card' }, h('div', { class: 'card-title' }, own ? 'Where it shows' : `Goes on your ${PLACES[s.place].toLowerCase()}`),
        h('div', { class: 'mk-sspots' }, spot('home', 'Home screen', 'home'), spot('lock', 'Lock screen', 'lock'))));
  }

  // ---- liveries --------------------------------------------------------------------
  _liveryCard(l) {
    return h('div', { class: 'mk-lcard rip', onClick: () => this.itemDetail(l.id) },
      h('div', { class: 'mk-lart', html: carSide(l.paint, 300) }),
      h('div', { class: 'mk-lrow' }, h('div', null, h('div', { class: 'mk-name' }, l.name), h('div', { class: 'mk-brand' }, this.M.isOwned(l.id) ? 'Owned' : 'Livery')), this._act(l.id)));
  }
  _liveryView(l) {
    const P = l.paint, sw = (k, z) => h('div', { class: 'mk-sw' }, h('i', { style: { background: z.color } }), h('span', { class: 'kv-k' }, k), h('b', null, `${z.color.toUpperCase()} · ${z.finish}`));
    return h('div', { class: 'st-page mk-detail' },
      h('div', { class: 'mk-lhero', html: carSide(P, 760) }),
      h('div', { class: 'mk-d-head' }, h('div', { class: 'mk-d-info' }, h('span', { class: 'kv-k' }, 'Livery'), h('h1', null, l.name),
        h('div', { class: 'st-d-actions' }, this._act(l.id, true), h('span', { class: 'muted' }, this.M.isOwned(l.id) ? 'Unlocked in Paint' : `Balance ${cr(this.M.credits)}`)))),
      h('div', { class: 'card' }, h('div', { class: 'card-title' }, 'Colours'),
        h('div', { class: 'mk-sws' }, sw('Body', P.body), sw('Roof', P.roof), sw('Aero & trim', P.accent), sw('Rims', P.rims), sw('Calipers', P.calipers))));
  }
  _liveriesView() {
    return h('div', { class: 'st-page' }, h('div', { class: 'mk-lgrid' }, ...LIVERIES.map((l) => this._liveryCard(l))));
  }

  // ---- instrument clusters ------------------------------------------------------------
  _clusterCard(c) {
    const use = OS.services.clusters.theme === c.index;
    return h('div', { class: `mk-ccard rip ${use ? 'active' : ''}`, style: { '--ca': c.accent }, onClick: () => this.itemDetail(c.id) },
      h('div', { class: 'mk-cart' }, h('img', { src: clStill(c), alt: '', loading: 'lazy' })),
      h('div', { class: 'mk-lrow' }, h('div', null, h('div', { class: 'mk-name' }, c.shortName), h('div', { class: 'mk-brand' }, use ? 'In use' : this.M.isOwned(c.id) ? 'Owned' : c.vibe)), this._act(c.id)));
  }
  _clustersView() {
    return h('div', { class: 'st-page' },
      h('div', { class: 'mk-cnote' }, icon('gauge', 22), h('span', null, 'RPM instrument clusters for your car. Preview them live and set display options in Cockpit.'), button('Open Cockpit', { variant: 'tonal', small: true, onClick: () => OS.launch('cockpit') })),
      h('div', { class: 'mk-cgrid' }, ...CLUSTERS.map((c) => this._clusterCard(c))));
  }
  _clusterView(id) {
    const c = this.M.cluster(id), own = this.M.isOwned(id);
    return h('div', { class: 'st-page mk-detail' },
      h('div', { class: 'mk-chero', style: { '--ca': c.accent } }, h('img', { src: clStill(c), alt: '' })),
      h('div', { class: 'mk-d-head' }, h('div', { class: 'mk-d-info' }, h('span', { class: 'kv-k' }, `Instrument cluster ${c.code} · ${c.vibe}`), h('h1', null, c.title), h('div', { class: 'st-d-tag' }, c.subtitle),
        h('div', { class: 'st-d-actions' }, this._act(id, true), button('Preview in Cockpit', { variant: 'outline', icon: 'eye', onClick: () => OS.launch('cockpit', { theme: c.index }) }),
          h('span', { class: 'muted' }, own ? (c.price ? 'Owned' : 'Included with your car') : `Balance ${cr(this.M.credits)}`)))),
      h('div', { class: 'card' }, h('div', { class: 'card-title' }, 'About this design'), h('p', { class: 'st-desc' }, c.description),
        h('div', { class: 'mk-ctags' }, ...c.tags.map((t) => h('span', null, t)), h('span', null, `0–${c.rpm / 1000}K rpm`))));
  }

  // ---- library ---------------------------------------------------------------------
  _libraryView() {
    const M = this.M, games = M.ownedOf('game'), mags = ISSUES.filter((i) => M.isOwned(i.id)), themes = THEMES.filter((t) => M.isOwned(t.id)), livs = M.ownedLiveries();
    const empty = (txt, tab, label) => h('div', { class: 'mk-empty' }, h('span', null, txt), button(label, { variant: 'tonal', small: true, onClick: () => this.setTab(tab) }));
    const P = OS.packages, ups = P.updates(), apps = CATALOG.filter((p) => !p.paid);
    return h('div', { class: 'st-page' },
      this._shelf(`Games · ${games.length}`, null, games.length ? h('div', { class: 'mk-ggrid four' }, ...games.map((g) => this._gameCard(g, true))) : empty('Games you buy download straight to your apps.', 'games', 'Browse games')),
      this._shelf(`Magazines · ${mags.length}`, null, mags.length ? h('div', { class: 'mk-row' }, ...mags.map((i) => this._magCard(i))) : empty('Issues you buy are read in the Magazines app.', 'magazines', 'Browse magazines')),
      this._shelf(`Themes · ${themes.length}`, null, h('div', { class: 'mk-tgrid' }, ...themes.map((t) => this._themeCard(t)))),
      this._shelf(`Live scenes · ${SCENES.filter((s) => M.isOwned(s.id)).length}`, null, SCENES.some((s) => M.isOwned(s.id)) ? h('div', { class: 'mk-sgrid' }, ...SCENES.filter((s) => M.isOwned(s.id)).map((s) => this._sceneCard(s))) : empty('Live scenes install straight onto your home or lock screen.', 'scenes', 'Browse live scenes')),
      this._shelf(`Clusters · ${CLUSTERS.filter((c) => M.isOwned(c.id)).length}`, null, h('div', { class: 'mk-cgrid' }, ...CLUSTERS.filter((c) => M.isOwned(c.id)).map((c) => this._clusterCard(c)))),
      this._shelf(`Liveries · ${livs.length}`, null, livs.length ? h('div', { class: 'mk-lgrid' }, ...livs.map((l) => this._liveryCard(l))) : empty('Bought liveries unlock as looks in Paint.', 'liveries', 'Browse liveries')),
      this._shelf('Apps & updates', null,
        h('div', { class: 'st-upd-head card' }, h('div', null, h('div', { class: 'card-title' }, ups.length ? `${ups.length} update${ups.length > 1 ? 's' : ''} available` : 'All apps up to date'), h('div', { class: 'muted' }, ups.length ? `${ups.reduce((a, p) => a + Math.round(p.size * 0.4), 0)} MB total` : 'Frontier OS checks for updates automatically')),
          ups.length ? button('Update all', { icon: 'download', onClick: () => ups.forEach((p) => P.update(p.id)) }) : button('Check now', { variant: 'tonal', icon: 'refresh', onClick: () => OS.ui.toast('All apps are up to date') })),
        h('div', { class: 'st-list' }, ...apps.map((p) => this._row(p)))),
      M.history.length ? this._shelf('Purchase history', null,
        h('div', { class: 'mk-hist' }, ...M.history.map((x) => h('div', { class: 'mk-hist-r' }, h('span', null, x.name), h('span', { class: 'kv-k' }, timeAgo(x.ts)), h('b', null, x.price < 0 ? `+${cr(-x.price)}` : x.price ? `−${cr(x.price)}` : 'Free'))))) : null);
  }

  // ---- search ----------------------------------------------------------------------
  _search() {
    const q = this.searchIn.value.trim();
    if (!q) { if (this.stack.top?.meta.search != null) this.setTab(this.tab); return; }
    if (this.stack.top?.meta.search != null) { this.stack.top.meta.search = q; this.stack.top.el.replaceChildren(this._searchView(q)); }
    else { this.stack.push(this._searchView(q), { search: q }); this._sync(); }
  }
  _searchView(q) {
    const t = q.toLowerCase(), has = (...s) => s.join(' ').toLowerCase().includes(t);
    const games = GAMES.filter((g) => has(g.name, g.studio, g.genre, g.tagline));
    const mags = ISSUES.filter((i) => has(titleOf(i).name, titleOf(i).about, i.coverLine, i.issue, ...i.articles.map((a) => a.title)));
    const themes = THEMES.filter((x) => has(x.name, x.by, x.desc));
    const livs = LIVERIES.filter((l) => has(l.name));
    const scenes = SCENES.filter((s) => has(s.name, s.by, s.tagline, s.desc, 'live scene wallpaper particle', PLACES[s.place]));
    const cls = CLUSTERS.filter((c) => has(c.title, c.subtitle, c.vibe, 'cluster rpm cockpit', ...c.tags));
    const apps = CATALOG.filter((p) => !p.paid && has(p.name, p.category, p.tagline, p.dev));
    const none = !games.length && !mags.length && !themes.length && !scenes.length && !livs.length && !cls.length && !apps.length;
    return h('div', { class: 'st-page' }, h('h2', { class: 'st-h' }, `Results for “${q}”`),
      none ? h('div', { class: 'empty' }, icon('search', 56), `Nothing matches “${q}”`) : null,
      games.length ? this._shelf('Games', null, h('div', { class: 'mk-ggrid four' }, ...games.map((g) => this._gameCard(g, true)))) : null,
      mags.length ? this._shelf('Magazines', null, h('div', { class: 'mk-row' }, ...mags.map((i) => this._magCard(i)))) : null,
      themes.length ? this._shelf('Themes', null, h('div', { class: 'mk-tgrid' }, ...themes.map((x) => this._themeCard(x)))) : null,
      scenes.length ? this._shelf('Live scenes', null, h('div', { class: 'mk-sgrid' }, ...scenes.map((s) => this._sceneCard(s)))) : null,
      livs.length ? this._shelf('Liveries', null, h('div', { class: 'mk-lgrid' }, ...livs.map((l) => this._liveryCard(l)))) : null,
      cls.length ? this._shelf('Instrument clusters', null, h('div', { class: 'mk-cgrid' }, ...cls.map((c) => this._clusterCard(c)))) : null,
      apps.length ? this._shelf('Apps', null, h('div', { class: 'st-list' }, ...apps.map((p) => this._row(p)))) : null);
  }

  // ---- apps (free system / installable apps) -----------------------------------------
  _appAction(p, big) {
    const P = OS.packages, job = P.jobs.get(p.id);
    const wrap = h('div', { class: `st-act ${big ? 'big' : ''}`, dataset: { id: p.id } });
    if (job) { wrap.append(this._progEl(job)); return wrap; }
    const stop = (fn) => (e) => { e.stopPropagation(); fn(); };
    if (!P.isInstalled(p.id)) wrap.append(button(big ? `Install · ${p.size} MB` : 'Install', { small: !big, onClick: stop(() => P.install(p.id)) }));
    else if (P.hasUpdate(p.id)) wrap.append(button('Update', { small: !big, onClick: stop(() => P.update(p.id)) }));
    else wrap.append(button('Open', { small: !big, variant: 'tonal', onClick: stop(() => OS.launch(p.id)) }));
    return wrap;
  }
  _row(p) {
    return h('div', { class: 'st-row rip', onClick: () => this.detail(p.id) },
      appIcon(p.icon, 76),
      h('div', { class: 'st-row-main' }, h('div', { class: 'st-row-title' }, p.name), h('div', { class: 'st-row-sub' }, `${p.category} · ${p.dev}`), h('div', { class: 'st-row-meta' }, h('span', null, p.rating.toFixed(1), icon('starFill', 14)), h('span', null, `${p.size} MB`), OS.packages.hasUpdate(p.id) ? h('span', { class: 'st-upd-tag' }, 'Update') : null)),
      this._appAction(p));
  }
  detail(id) {
    const p = CATALOG.find((x) => x.id === id); if (!p) return;
    if (p.paid) { this.itemDetail(id); return; }
    this.stack.push(this._appDetail(id), { app: id }); this._sync();
  }
  _appDetail(id) {
    const p = CATALOG.find((x) => x.id === id), P = OS.packages;
    return h('div', { class: 'st-page st-detail' },
      h('div', { class: 'st-d-head' }, appIcon(p.icon, 140),
        h('div', { class: 'st-d-info' }, h('h1', null, p.name), h('div', { class: 'st-d-dev' }, p.dev), h('div', { class: 'st-d-tag' }, p.tagline),
          h('div', { class: 'st-d-actions' }, this._appAction(p, true), P.isInstalled(id) && !p.system ? button('Uninstall', { variant: 'outline', onClick: async () => { if (await OS.ui.confirm(`Uninstall ${p.name}?`, 'The app and its data will be removed.', 'Uninstall', true)) { P.uninstall(id); OS.ui.toast(`${p.name} uninstalled`); } } }) : null))),
      h('div', { class: 'st-d-stats' },
        h('div', null, h('b', null, p.rating.toFixed(1), icon('starFill', 18)), h('span', null, `${fmtNum(p.reviews)} reviews`)),
        h('div', null, h('b', null, p.downloads), h('span', null, 'Downloads')),
        h('div', null, h('b', null, `${p.size} MB`), h('span', null, 'Size')),
        h('div', null, h('b', null, P.isInstalled(id) ? P.version(id) : (P.updatesAvailable[id] || p.version)), h('span', null, 'Version')),
        h('div', null, h('b', null, p.category), h('span', null, 'Category'))),
      h('section', { class: 'st-sec' }, h('div', { class: 'card-title plain' }, 'About this app'), h('p', { class: 'st-desc' }, p.desc)),
      P.hasUpdate(id) ? h('section', { class: 'st-sec' }, h('div', { class: 'card-title plain' }, 'What’s new'), h('p', { class: 'st-desc' }, WHATS_NEW[id] || 'Bug fixes and performance improvements.')) : null,
      this._reviewsSec(id, P.isInstalled(id)));
  }
  _reviewsSec(id, canRate) {
    const my = this.reviews[id], reviews = [];
    for (let i = 0; i < 4; i++) { const u = PLAYERS[(id.length * 3 + i * 5) % PLAYERS.length]; reviews.push({ name: u.name, rating: [5, 4, 5, 3][i], text: REVIEW_TEXT[(id.length + i * 3) % REVIEW_TEXT.length], ts: Date.now() - (i + 1) * 86400000 * (i + 2) }); }
    const rateRow = h('div', { class: 'st-rate' }, ...[1, 2, 3, 4, 5].map((n) => h('button', { class: `st-rate-star ${my && n <= my.rating ? 'on' : ''}`, onClick: () => this._writeReview(id, n) }, icon(my && n <= my.rating ? 'starFill' : 'star', 30))));
    return h('section', { class: 'st-sec' }, h('div', { class: 'card-title plain' }, 'Ratings and reviews'),
      canRate ? h('div', { class: 'st-myrate' }, h('div', null, h('b', null, my ? 'Your review' : 'Rate this'), h('div', { class: 'muted' }, my ? my.text || 'No comment' : 'Tell others what you think')), rateRow) : null,
      h('div', { class: 'st-reviews' }, ...reviews.map((r) => h('div', { class: 'st-review' }, h('div', { class: 'st-rv-head' }, avatar(r.name, 40), h('b', null, r.name), this._stars(r.rating, 16), h('span', { class: 'dim' }, timeAgo(r.ts))), h('p', null, r.text)))));
  }
  async _writeReview(id, rating) {
    const text = await OS.ui.prompt(`Rate ${rating} star${rating > 1 ? 's' : ''}`, this.reviews[id]?.text || '', 'Write a short review (optional)');
    if (text === null) return;
    this.reviews[id] = { rating, text, ts: Date.now() }; this.storageSet('reviews', this.reviews);
    OS.ui.toast('Thanks for your review!');
    this._rerender();
  }
}
