// Store: browse, search, install/update/uninstall apps; detail pages with screenshots and reviews.
import { OS } from '../os/system.js';
import { App, appBar, useCss } from '../os/app.js';
import { h, icon, appIcon, clear, ViewStack, button, fmtNum, segmented, avatar, timeAgo } from '../os/ui.js';
import { CATALOG } from '../os/packages.js';
import { PLAYERS, pick } from '../services/people.js';

const REVIEW_TEXT = ['Essential on every drive. Smooth and fast.', 'Love the latest update, much snappier.', 'Works great with the squad, no complaints.', 'Could use more customisation but solid overall.', 'Best app on the platform honestly.', 'Crashed once after an update, fixed now.', 'Clean UI, easy to use with gloves on.', 'Exactly what I needed for race nights.'];
const WHATS_NEW = { feed: 'Build cards now show performance stats. Faster image loading.', radio: 'New Race Control channel, improved noise suppression and per-player volume.', telemetry: 'New G-G diagram trail and tyre temperature heatmap.' };

export default class StoreApp extends App {
  onCreate(intent) {
    useCss('store');
    this.tab = 'home';
    this.bar = appBar({ title: 'Store', onBack: () => this.onBack(), actions: [] });
    this.searchIn = h('input', { class: 'st-search', placeholder: 'Search apps & games', oninput: () => this._search() , onfocus: () => this._search() });
    this.tabs = segmented([{ value: 'home', label: 'For you' }, { value: 'games', label: 'Games' }, { value: 'apps', label: 'Apps' }, { value: 'updates', label: 'Updates' }, { value: 'library', label: 'Library' }], this.tab, (v) => this.setTab(v), 'st-tabs');
    this.bar.querySelector('.appbar-titles').after(h('div', { class: 'st-searchbox' }, icon('search', 24), this.searchIn), this.tabs);
    this.stackRoot = h('div', { class: 'st-main' });
    this.stack = new ViewStack(this.stackRoot);
    this.root.append(this.bar, this.stackRoot);
    this.reviews = this.storageGet('reviews', {});
    this.listen('packages:progress', (p) => this._progress(p));
    this.listen('packages:changed', () => this._rerender());
    this.onIntent(intent);
    if (!this.stack.depth) this.setTab('home');
  }
  onIntent(intent) {
    if (intent?.tab) { this.tabs.set(intent.tab); this.setTab(intent.tab); }
    if (intent?.app) this.detail(intent.app);
  }
  onBack() {
    if (this.searchIn.value) { this.searchIn.value = ''; this.searchIn.blur(); this.setTab(this.tab); return true; }
    if (this.stack.depth > 1) { this.stack.pop(); this._sync(); return true; }
    if (this.tab !== 'home') { this.tabs.set('home'); this.setTab('home'); return true; }
    return false;
  }
  _sync() { this.bar.showBack(this.stack.depth > 1); }
  setTab(t) { this.tab = t; this.stack.reset(this._tabView(t), { tab: t }); this._sync(); }
  _rerender() {
    // refresh every visible page (buttons/state changed)
    for (const s of this.stack.stack) {
      const v = s.meta.app ? this._detailView(s.meta.app) : s.meta.search != null ? this._searchView(s.meta.search) : this._tabView(s.meta.tab);
      const sc = s.el.scrollTop; s.el.replaceChildren(v); s.el.scrollTop = sc;
    }
  }
  _search() {
    const q = this.searchIn.value.trim();
    if (!q) { if (this.stack.top?.meta.search != null) this.setTab(this.tab); return; }
    if (this.stack.top?.meta.search != null) { this.stack.top.meta.search = q; this.stack.top.el.replaceChildren(this._searchView(q)); }
    else { this.stack.push(this._searchView(q), { search: q }); this._sync(); }
  }
  _searchView(q) {
    const res = CATALOG.filter((p) => (p.name + p.category + p.tagline + p.dev).toLowerCase().includes(q.toLowerCase()));
    return h('div', { class: 'st-page' }, h('h2', { class: 'st-h' }, `Results for “${q}”`),
      res.length ? h('div', { class: 'st-list' }, ...res.map((p) => this._row(p))) : h('div', { class: 'empty' }, icon('search', 56), `No apps match “${q}”`));
  }

  // ---- install button with live progress ------------------------------------
  _actionBtn(p, big) {
    const P = OS.packages, job = P.jobs.get(p.id);
    const wrap = h('div', { class: `st-act ${big ? 'big' : ''}`, dataset: { app: p.id } });
    if (job) {
      wrap.append(h('div', { class: 'st-prog' }, h('i', { style: { width: Math.round(job.progress * 100) + '%' } }), h('span', null, `${job.kind === 'update' ? 'Updating' : 'Installing'} ${Math.round(job.progress * 100)}%`)));
      return wrap;
    }
    const stop = (fn) => (e) => { e.stopPropagation(); fn(); };
    if (!P.isInstalled(p.id)) wrap.append(button(big ? `Install · ${p.size} MB` : 'Install', { small: !big, onClick: stop(() => P.install(p.id)) }));
    else if (P.hasUpdate(p.id)) wrap.append(button('Update', { small: !big, onClick: stop(() => P.update(p.id)) }));
    else wrap.append(button('Open', { small: !big, variant: 'tonal', onClick: stop(() => OS.launch(p.id)) }));
    return wrap;
  }
  _progress({ id }) {
    this.root.querySelectorAll(`.st-act[data-app="${id}"]`).forEach((el) => { const big = el.classList.contains('big'); el.replaceWith(this._actionBtn(OS.packages.get(id), big)); });
  }
  _stars(r, size = 18) { return h('span', { class: 'st-stars' }, ...[1, 2, 3, 4, 5].map((i) => icon(i <= Math.round(r) ? 'starFill' : 'star', size))); }
  _row(p) {
    return h('div', { class: 'st-row rip', onClick: () => this.detail(p.id) },
      appIcon(p.icon, 84),
      h('div', { class: 'st-row-main' }, h('div', { class: 'st-row-title' }, p.name), h('div', { class: 'st-row-sub' }, `${p.category} · ${p.dev}`), h('div', { class: 'st-row-meta' }, h('span', null, p.rating.toFixed(1), icon('starFill', 14)), h('span', null, `${p.size} MB`), h('span', null, p.downloads))),
      this._actionBtn(p));
  }
  _card(p) {
    return h('div', { class: 'st-card rip', onClick: () => this.detail(p.id) }, appIcon(p.icon, 128), h('div', { class: 'st-card-title' }, p.name), h('div', { class: 'st-card-sub' }, h('span', null, p.rating.toFixed(1)), icon('starFill', 14), h('span', null, `· ${p.size} MB`)));
  }
  _shelf(title, items, more) {
    return h('section', { class: 'st-shelf' }, h('div', { class: 'st-shelf-head' }, h('h2', { class: 'st-h' }, title), more ? button('See all', { variant: 'text', small: true, onClick: more }) : null), h('div', { class: 'st-cards' }, ...items.map((p) => this._card(p))));
  }
  _tabView(t) {
    const P = OS.packages;
    if (t === 'home') {
      const featured = [CATALOG.find((p) => p.id === 'telemetry'), CATALOG.find((p) => p.id === 'tiles2048'), CATALOG.find((p) => p.id === 'configurator')];
      const hero = h('div', { class: 'st-hero-track' });
      featured.forEach((p, i) => hero.append(h('div', { class: `st-hero hero-${i}`, style: { '--c': p.color }, onClick: () => this.detail(p.id) },
        h('div', { class: 'st-hero-art', html: this._art(p, i) }),
        h('div', { class: 'st-hero-txt' }, h('div', { class: 'st-hero-kicker' }, ['Editor’s choice', 'New game', 'Top rated'][i]), h('div', { class: 'st-hero-title' }, p.name), h('div', { class: 'st-hero-sub' }, p.tagline), h('div', { class: 'st-hero-row' }, appIcon(p.icon, 64), this._actionBtn(p))))));
      return h('div', { class: 'st-page' }, hero,
        this._shelf('Recommended for your vehicle', CATALOG.filter((p) => p.category === 'Vehicle' || p.id === 'laptimer'), () => { this.tabs.set('apps'); this.setTab('apps'); }),
        this._shelf('Play in the waiting room', CATALOG.filter((p) => p.type === 'game' || p.id === 'gamecenter'), () => { this.tabs.set('games'); this.setTab('games'); }),
        this._shelf('Essentials', CATALOG.filter((p) => ['calculator', 'notes', 'radio', 'navigation', 'feed'].includes(p.id))),
        h('section', { class: 'st-shelf' }, h('h2', { class: 'st-h' }, 'Top charts'), h('div', { class: 'st-chart' }, ...[...CATALOG].sort((a, b) => b.reviews - a.reviews).slice(0, 8).map((p, i) => h('div', { class: 'st-chart-item' }, h('span', { class: 'st-rank' }, i + 1), this._row(p))))));
    }
    if (t === 'games') {
      const games = CATALOG.filter((p) => p.type === 'game' || p.category === 'Games');
      return h('div', { class: 'st-page' }, h('div', { class: 'st-banner games' }, h('div', null, h('div', { class: 'st-hero-kicker' }, 'Game Center'), h('div', { class: 'st-hero-title' }, 'Never wait bored again'), h('div', { class: 'st-hero-sub' }, 'Games installed here appear inside the matchmaking lobby.')), icon('controller', 120)), h('div', { class: 'st-list' }, ...games.map((p) => this._row(p))));
    }
    if (t === 'apps') {
      const cats = [...new Set(CATALOG.filter((p) => p.type !== 'game').map((p) => p.category))];
      return h('div', { class: 'st-page' }, ...cats.map((c) => h('section', { class: 'st-shelf' }, h('h2', { class: 'st-h' }, c), h('div', { class: 'st-list' }, ...CATALOG.filter((p) => p.category === c && p.type !== 'game').map((p) => this._row(p))))));
    }
    if (t === 'updates') {
      const ups = P.updates();
      return h('div', { class: 'st-page' },
        h('div', { class: 'st-upd-head' }, h('div', null, h('h2', { class: 'st-h' }, ups.length ? `${ups.length} updates available` : 'All apps up to date'), h('div', { class: 'muted' }, ups.length ? `${ups.reduce((a, p) => a + Math.round(p.size * 0.4), 0)} MB total` : 'Last checked just now')),
          ups.length ? button('Update all', { icon: 'download', onClick: () => ups.forEach((p) => P.update(p.id)) }) : button('Check for updates', { variant: 'tonal', icon: 'refresh', onClick: () => OS.ui.toast('All apps are up to date') })),
        ups.length ? h('div', { class: 'st-list' }, ...ups.map((p) => h('div', { class: 'st-upd' }, this._row(p), h('div', { class: 'st-upd-notes' }, h('b', null, `What’s new · v${P.updatesAvailable[p.id]}`), h('div', null, WHATS_NEW[p.id] || 'Bug fixes and performance improvements.'))))) : h('div', { class: 'empty' }, icon('check', 64), 'Everything is up to date'));
    }
    if (t === 'library') {
      const inst = P.list(), not = CATALOG.filter((p) => !P.isInstalled(p.id));
      return h('div', { class: 'st-page' },
        h('h2', { class: 'st-h' }, `Installed · ${inst.length}`), h('div', { class: 'st-list' }, ...inst.map((p) => this._row(p))),
        not.length ? h('h2', { class: 'st-h', style: { marginTop: '30px' } }, 'Not installed') : null, h('div', { class: 'st-list' }, ...not.map((p) => this._row(p))));
    }
  }
  _art(p, seed) {
    // procedural "screenshot" art per app (SVG)
    const c = p.color, a = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#ff7a1a';
    const lines = Array.from({ length: 8 }, (_, i) => `<path d="M0 ${60 + i * 34} C 200 ${20 + i * 40 + seed * 10}, 400 ${120 + i * 26}, 800 ${40 + i * 38}" stroke="rgba(255,255,255,${0.05 + i * 0.012})" fill="none" stroke-width="2"/>`).join('');
    return `<svg viewBox="0 0 800 360" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="g${p.id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c}"/><stop offset="1" stop-color="#05070a"/></linearGradient></defs><rect width="800" height="360" fill="url(#g${p.id})"/>${lines}<circle cx="640" cy="120" r="140" fill="${a}" opacity=".14"/></svg>`;
  }
  _shots(p) {
    const items = [0, 1, 2, 3].map((i) => {
      const k = (p.id.length * 7 + i * 13) % 5;
      const bars = Array.from({ length: 10 }, (_, j) => `<rect x="${40 + j * 52}" y="${300 - (40 + ((j * 37 + k * 11) % 160))}" width="34" height="${40 + ((j * 37 + k * 11) % 160)}" rx="6" fill="${j % 3 ? 'rgba(255,255,255,.18)' : p.color}"/>`).join('');
      const ui = i % 2 ? bars : `<circle cx="300" cy="180" r="${90 + k * 8}" fill="none" stroke="${p.color}" stroke-width="16" stroke-dasharray="${300 + k * 60} 900" transform="rotate(-90 300 180)"/><text x="300" y="196" fill="#fff" font-size="54" font-family="sans-serif" text-anchor="middle" font-weight="700">${[128, 7200, 'P1', '4.2'][i]}</text>`;
      return `<svg viewBox="0 0 600 340"><rect width="600" height="340" rx="22" fill="#0d1015"/><rect x="0" y="0" width="600" height="46" fill="rgba(255,255,255,.04)"/><circle cx="26" cy="23" r="9" fill="${p.color}"/><rect x="48" y="16" width="${120 + k * 20}" height="14" rx="7" fill="rgba(255,255,255,.25)"/>${ui}<rect x="440" y="80" width="130" height="16" rx="8" fill="rgba(255,255,255,.12)"/><rect x="440" y="110" width="90" height="16" rx="8" fill="rgba(255,255,255,.08)"/></svg>`;
    });
    return h('div', { class: 'st-shots' }, ...items.map((svg) => h('div', { class: 'st-shot', html: svg })));
  }
  detail(id) {
    const p = CATALOG.find((x) => x.id === id); if (!p) return;
    this.stack.push(this._detailView(id), { app: id }); this._sync();
  }
  _detailView(id) {
    const p = CATALOG.find((x) => x.id === id), P = OS.packages;
    const my = this.reviews[id];
    const reviews = [];
    for (let i = 0; i < 4; i++) { const u = PLAYERS[(id.length * 3 + i * 5) % PLAYERS.length]; reviews.push({ name: u.name, rating: [5, 4, 5, 3][i], text: REVIEW_TEXT[(id.length + i * 3) % REVIEW_TEXT.length], ts: Date.now() - (i + 1) * 86400000 * (2 + i) }); }
    const dist = [0.68, 0.18, 0.07, 0.03, 0.04];
    const rateRow = h('div', { class: 'st-rate' }, ...[1, 2, 3, 4, 5].map((n) => h('button', { class: `st-rate-star ${my && n <= my.rating ? 'on' : ''}`, onClick: () => this._writeReview(id, n), html: '' }, icon(my && n <= my.rating ? 'starFill' : 'star', 40))));
    return h('div', { class: 'st-page st-detail' },
      h('div', { class: 'st-d-head' }, appIcon(p.icon, 160),
        h('div', { class: 'st-d-info' }, h('h1', null, p.name), h('div', { class: 'st-d-dev' }, p.dev), h('div', { class: 'st-d-tag' }, p.tagline),
          h('div', { class: 'st-d-actions' }, this._actionBtn(p, true), P.isInstalled(id) && !p.system ? button('Uninstall', { variant: 'outline', onClick: async () => { if (await OS.ui.confirm(`Uninstall ${p.name}?`, 'The app and its data will be removed.', 'Uninstall', true)) P.uninstall(id); } }) : null))),
      h('div', { class: 'st-d-stats' },
        h('div', null, h('b', null, p.rating.toFixed(1), icon('starFill', 18)), h('span', null, `${fmtNum(p.reviews)} reviews`)),
        h('div', null, h('b', null, p.downloads), h('span', null, 'Downloads')),
        h('div', null, h('b', null, `${p.size} MB`), h('span', null, 'Size')),
        h('div', null, h('b', null, P.isInstalled(id) ? P.version(id) : (P.updatesAvailable[id] || p.version)), h('span', null, 'Version')),
        h('div', null, h('b', null, p.category), h('span', null, 'Category'))),
      this._shots(p),
      h('section', { class: 'st-sec' }, h('h2', { class: 'st-h' }, 'About this app'), h('p', { class: 'st-desc' }, p.desc)),
      P.hasUpdate(id) ? h('section', { class: 'st-sec' }, h('h2', { class: 'st-h' }, 'What’s new'), h('p', { class: 'st-desc' }, WHATS_NEW[id] || 'Bug fixes and performance improvements.')) : null,
      h('section', { class: 'st-sec' }, h('h2', { class: 'st-h' }, 'Ratings and reviews'),
        h('div', { class: 'st-ratings' }, h('div', { class: 'st-big-rating' }, h('b', null, p.rating.toFixed(1)), this._stars(p.rating, 22), h('span', null, fmtNum(p.reviews))),
          h('div', { class: 'st-dist' }, ...dist.map((d, i) => h('div', { class: 'st-dist-row' }, h('span', null, 5 - i), h('div', { class: 'st-dist-bar' }, h('i', { style: { width: d * 100 + '%' } })))))),
        P.isInstalled(id) ? h('div', { class: 'st-myrate' }, h('div', null, h('b', null, my ? 'Your review' : 'Rate this app'), h('div', { class: 'muted' }, my ? my.text || 'No comment' : 'Tell others what you think')), rateRow) : null,
        h('div', { class: 'st-reviews' }, ...reviews.map((r) => h('div', { class: 'st-review' }, h('div', { class: 'st-rv-head' }, avatar(r.name, 44), h('b', null, r.name), this._stars(r.rating, 16), h('span', { class: 'dim' }, timeAgo(r.ts))), h('p', null, r.text))))),
      h('section', { class: 'st-sec' }, h('h2', { class: 'st-h' }, 'App info'),
        h('div', { class: 'st-info-grid' }, ...[['Developer', p.dev], ['Permissions', { radio: 'Microphone', navigation: 'Location', feed: 'Network' }[id] || 'None'], ['Requires', 'Frontier OS 1.0+'], ['Content rating', 'Everyone']].map(([k, v]) => h('div', null, h('span', null, k), h('b', null, v))))));
  }
  async _writeReview(id, rating) {
    const text = await OS.ui.prompt(`Rate ${rating} star${rating > 1 ? 's' : ''}`, this.reviews[id]?.text || '', 'Write a short review (optional)');
    if (text === null) return;
    this.reviews[id] = { rating, text, ts: Date.now() }; this.storageSet('reviews', this.reviews);
    OS.ui.toast('Thanks for your review!');
    this._rerender();
  }
}
