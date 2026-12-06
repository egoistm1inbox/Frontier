// Marketplace: vehicle parts (buy → fit/remove, live effect on the car's stats), liveries (unlock in
// Paint Shop) and apps (install / update / uninstall). Credits wallet lives in the market service.
import { OS } from '../os/system.js';
import { App, appBar, useCss } from '../os/app.js';
import { h, icon, appIcon, clear, ViewStack, button, fmtNum, segmented, avatar, timeAgo, numHtml } from '../os/ui.js';
import { CATALOG } from '../os/packages.js';
import { PARTS, LIVERIES, SLOTS, CATEGORIES } from '../services/market.js';
import { computeStats, setPartMods } from '../services/vehicle.js';
import { PLAYERS } from '../services/people.js';

const REVIEW_TEXT = ['Essential on every drive. Smooth and fast.', 'Love the latest update, much snappier.', 'Works great with the squad, no complaints.', 'Could use more customisation but solid overall.', 'Best app on the platform honestly.', 'Clean, quick and does exactly what it says.'];
const WHATS_NEW = { radio: 'New Race Control channel, improved noise suppression and per-player volume.', telemetry: 'Tyre pressure brackets, heading tape and pitch/roll inclinometers.' };
const MOD_LABEL = { power: ['power', (v) => `${v > 0 ? '+' : '−'}${Math.round(Math.abs(v) * 100)}%`], weight: ['kg', (v) => `${v > 0 ? '+' : '−'}${Math.abs(v)}`], grip: ['grip', (v) => `+${Math.round(v * 100)}%`], brake: ['braking', (v) => `+${Math.round(v * 100)}%`], downforce: ['downforce', (v) => `+${Math.round(v * 100)}`] };
const cr = (n) => `${Math.round(n).toLocaleString('en-US')} CR`;
const slotOf = (id) => SLOTS.find((s) => s.id === id);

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

export default class StoreApp extends App {
  onCreate(intent) {
    useCss('store');
    this.M = OS.services.market; this.V = OS.services.vehicle;
    this.tab = 'parts'; this.cat = 'all';
    this.creditsEl = h('div', { class: 'mk-credits' });
    this.bar = appBar({ title: 'Marketplace', onBack: () => this.onBack(), actions: [this.creditsEl] });
    this.searchIn = h('input', { class: 'st-search', placeholder: 'Search parts, liveries and apps', oninput: () => this._search(), onfocus: () => this._search() });
    this.tabs = segmented([{ value: 'parts', label: 'Parts' }, { value: 'liveries', label: 'Liveries' }, { value: 'apps', label: 'Apps' }, { value: 'owned', label: 'Owned' }], this.tab, (v) => this.setTab(v), 'st-tabs');
    this.bar.querySelector('.appbar-titles').after(h('div', { class: 'st-searchbox' }, icon('search', 22), this.searchIn), this.tabs);
    this.stackRoot = h('div', { class: 'st-main' });
    this.stack = new ViewStack(this.stackRoot);
    this.root.append(this.bar, this.stackRoot);
    this.reviews = this.storageGet('reviews', {});
    this.listen('packages:progress', (p) => this._progress(p));
    this.listen('packages:changed', () => this._rerender());
    this.listen('market:changed', () => { this._credits(); this._rerender(); });
    this._credits();
    this.onIntent(intent);
    if (!this.stack.depth) this.setTab(this.tab);
  }
  onIntent(intent) {
    if (intent?.tab) { this.tabs.set(intent.tab); this.setTab(intent.tab); }
    if (intent?.app) this.detail(intent.app);
    if (intent?.item) this.itemDetail(intent.item);
  }
  onBack() {
    if (this.searchIn.value) { this.searchIn.value = ''; this.searchIn.blur(); this.setTab(this.tab); return true; }
    if (this.stack.depth > 1) { this.stack.pop(); this._sync(); return true; }
    if (this.tab !== 'parts') { this.tabs.set('parts'); this.setTab('parts'); return true; }
    return false;
  }
  _credits() { this.creditsEl.innerHTML = ''; this.creditsEl.append(h('span', { class: 'kv-k' }, 'Balance'), h('b', null, cr(this.M.credits))); }
  _sync() { this.bar.showBack(this.stack.depth > 1); }
  setTab(t) { this.tab = t; this.stack.reset(this._tabView(t), { tab: t }); this._sync(); }
  _viewFor(meta) { return meta.app ? this._detailView(meta.app) : meta.item ? this._itemView(meta.item) : meta.search != null ? this._searchView(meta.search) : this._tabView(meta.tab); }
  _rerender() {
    for (const s of this.stack.stack) { const sc = s.el.scrollTop; s.el.replaceChildren(this._viewFor(s.meta)); s.el.scrollTop = sc; }
  }
  _search() {
    const q = this.searchIn.value.trim();
    if (!q) { if (this.stack.top?.meta.search != null) this.setTab(this.tab); return; }
    if (this.stack.top?.meta.search != null) { this.stack.top.meta.search = q; this.stack.top.el.replaceChildren(this._searchView(q)); }
    else { this.stack.push(this._searchView(q), { search: q }); this._sync(); }
  }
  _searchView(q) {
    const t = q.toLowerCase();
    const parts = PARTS.filter((p) => (p.name + p.brand + slotOf(p.slot).name).toLowerCase().includes(t));
    const livs = LIVERIES.filter((l) => l.name.toLowerCase().includes(t));
    const apps = CATALOG.filter((p) => (p.name + p.category + p.tagline + p.dev).toLowerCase().includes(t));
    const none = !parts.length && !livs.length && !apps.length;
    return h('div', { class: 'st-page' }, h('h2', { class: 'st-h' }, `Results for “${q}”`),
      none ? h('div', { class: 'empty' }, icon('search', 56), `Nothing matches “${q}”`) : null,
      parts.length ? h('section', { class: 'st-shelf' }, h('div', { class: 'card-title plain' }, 'Parts'), h('div', { class: 'mk-grid' }, ...parts.map((p) => this._partCard(p)))) : null,
      livs.length ? h('section', { class: 'st-shelf' }, h('div', { class: 'card-title plain' }, 'Liveries'), h('div', { class: 'mk-lgrid' }, ...livs.map((l) => this._liveryCard(l)))) : null,
      apps.length ? h('section', { class: 'st-shelf' }, h('div', { class: 'card-title plain' }, 'Apps'), h('div', { class: 'st-list' }, ...apps.map((p) => this._row(p)))) : null);
  }

  // ---- parts -------------------------------------------------------------------
  _statsWith(mods) {
    const cur = this.M.mods();
    setPartMods(mods); const s = computeStats(this.V.config); setPartMods(cur);
    return s;
  }
  _modsIf(part, on) {
    const m = { power: 0, weight: 0, grip: 0, brake: 0, downforce: 0 };
    const fitted = { ...this.M.fitted };
    if (on) fitted[part.slot] = part.id; else if (fitted[part.slot] === part.id) delete fitted[part.slot];
    for (const id of Object.values(fitted)) { const p = this.M.part(id); for (const k in p.mods) m[k] += p.mods[k]; }
    return m;
  }
  _modChips(p) {
    return h('div', { class: 'mk-mods' }, ...Object.entries(p.mods).map(([k, v]) => {
      const good = k === 'weight' ? v < 0 : v > 0;
      return h('span', { class: `delta ${good ? 'ok' : 'bad'}` }, `${MOD_LABEL[k][1](v)} ${MOD_LABEL[k][0]}`);
    }));
  }
  _partAction(p, big) {
    const M = this.M, stop = (fn) => (e) => { e.stopPropagation(); fn(); };
    if (!M.isOwned(p.id)) return button(big ? `Buy · ${cr(p.price)}` : 'Buy', { small: !big, disabled: !M.canAfford(p.id), onClick: stop(() => this._buy(p)) });
    if (M.isFitted(p.id)) return button(big ? 'Remove from car' : 'Fitted', { small: !big, variant: big ? 'outline' : 'tonal', icon: big ? null : 'check', onClick: stop(() => { M.remove(p.id); OS.ui.toast(`${p.name} removed`); }) });
    return button(big ? 'Fit to car' : 'Fit', { small: !big, variant: 'filled', onClick: stop(() => { M.fit(p.id); OS.ui.toast(`${p.name} fitted`); }) });
  }
  async _buy(it) {
    const M = this.M;
    if (!M.canAfford(it.id)) { OS.ui.toast('Not enough credits'); return; }
    const ok = await OS.ui.confirm(`Buy ${it.name}?`, `${cr(it.price)} will be taken from your balance of ${cr(M.credits)}.`, `Buy · ${cr(it.price)}`);
    if (!ok) return;
    if (M.buy(it.id)) OS.ui.toast(M.part(it.id) ? `${it.name} added to your garage` : `${it.name} is now in Paint Shop`);
  }
  _partCard(p) {
    const s = slotOf(p.slot), M = this.M;
    return h('div', { class: `mk-card rip ${M.isFitted(p.id) ? 'fitted' : ''}`, onClick: () => this.itemDetail(p.id) },
      h('div', { class: 'mk-card-top' }, h('span', { class: 'mk-ic' }, icon(s.glyph, 28)), h('span', { class: 'kv-k' }, s.name), M.isOwned(p.id) ? h('span', { class: 'mk-own' }, M.isFitted(p.id) ? 'Fitted' : 'Owned') : null),
      h('div', { class: 'mk-name' }, p.name), h('div', { class: 'mk-brand' }, p.brand),
      this._modChips(p),
      h('div', { class: 'mk-foot' }, h('span', { class: 'mk-price' }, M.isOwned(p.id) ? '' : cr(p.price)), this._partAction(p)));
  }
  _buildSummary() {
    const st = computeStats(this.V.config), n = Object.keys(this.M.fitted).length;
    const kv = (k, html) => h('div', { class: 'mk-sum-i' }, h('span', { class: 'kv-k' }, k), h('b', { class: 'big-num', html }));
    return h('div', { class: 'mk-sum card' },
      h('div', { class: 'card-title' }, `${this.V.config.name} · current build`),
      h('div', { class: 'mk-sum-row' },
        kv('Power', numHtml(Math.round(st.powerHp), 0, 'hp')), kv('Weight', numHtml(Math.round(st.weight), 0, 'kg')),
        kv('0–100', numHtml(st.accel, 2, 's')), kv('Top speed', numHtml(Math.round(st.topSpeed), 0, 'km/h')),
        kv('Parts fitted', numHtml(n, 0, `/${SLOTS.length}`))));
  }
  _partsView() {
    const cat = CATEGORIES.find((c) => c.id === this.cat) || CATEGORIES[0];
    const list = PARTS.filter((p) => !cat.slots || cat.slots.includes(p.slot));
    const chipRow = h('div', { class: 'chips' }, ...CATEGORIES.map((c) => h('button', { class: `chip ${c.id === this.cat ? 'on' : ''}`, onClick: () => { this.cat = c.id; this._rerender(); } }, c.label)));
    return h('div', { class: 'st-page' }, this._buildSummary(), chipRow, h('div', { class: 'mk-grid' }, ...list.map((p) => this._partCard(p))));
  }
  itemDetail(id) { if (!this.M.item(id)) return; this.stack.push(this._itemView(id), { item: id }); this._sync(); }
  _itemView(id) {
    const M = this.M, p = M.part(id);
    if (!p) return this._liveryView(M.livery(id));
    const s = slotOf(p.slot), cur = this._statsWith(M.mods()), nxt = this._statsWith(this._modsIf(p, !M.isFitted(p.id)));
    const fitted = M.isFitted(p.id), other = M.fitted[p.slot] && !fitted ? M.part(M.fitted[p.slot]) : null;
    const rows = [['Power', 'powerHp', 0, 'hp', 1], ['Weight', 'weight', 0, 'kg', -1], ['0–100 km/h', 'accel', 2, 's', -1], ['Top speed', 'topSpeed', 0, 'km/h', 1], ['Braking 100–0', 'braking', 1, 'm', -1], ['Handling', 'handling', 0, '', 1]];
    const [a, b] = fitted ? [nxt, cur] : [cur, nxt]; // always show "without → with"
    return h('div', { class: 'st-page mk-detail' },
      h('div', { class: 'mk-d-head' }, h('span', { class: 'mk-ic big' }, icon(s.glyph, 64)),
        h('div', { class: 'mk-d-info' }, h('span', { class: 'kv-k' }, `${s.name} · ${p.brand}`), h('h1', null, p.name), this._modChips(p),
          h('div', { class: 'st-d-actions' }, this._partAction(p, true), M.isOwned(p.id) ? h('span', { class: 'muted' }, fitted ? 'Fitted to your car' : 'In your garage') : h('span', { class: 'muted' }, `Balance ${cr(M.credits)}`)),
          other ? h('div', { class: 'mk-note' }, icon('info', 18), `Replaces ${other.name}, which stays in your garage`) : null)),
      h('div', { class: 'mk-d-cols' },
        h('div', { class: 'card' }, h('div', { class: 'card-title' }, 'About'), h('p', { class: 'st-desc' }, p.desc)),
        h('div', { class: 'card' }, h('div', { class: 'card-title' }, 'Effect on your car'),
          h('div', { class: 'mk-eff' }, h('span', { class: 'kv-k' }), h('span', { class: 'kv-k' }, 'Without'), h('span', { class: 'kv-k' }, 'With part'), h('span', { class: 'kv-k' }, 'Change'),
            ...rows.flatMap(([k, key, d, u, dir]) => {
              const dv = b[key] - a[key], good = dv * dir > 0, zero = Math.abs(dv) < Math.pow(10, -d) / 2;
              return [h('span', { class: 'mk-eff-k' }, k), h('span', { html: numHtml(a[key], d, u) }), h('span', { html: numHtml(b[key], d, u) }),
                h('span', { class: `delta ${zero ? 'flat' : good ? 'ok' : 'bad'}` }, zero ? '—' : `${dv > 0 ? '+' : '−'}${Math.abs(dv).toFixed(d)}`)];
            })))));
  }

  // ---- liveries ----------------------------------------------------------------
  _liveryAction(l, big) {
    const M = this.M, stop = (fn) => (e) => { e.stopPropagation(); fn(); };
    if (!M.isOwned(l.id)) return button(big ? `Buy · ${cr(l.price)}` : 'Buy', { small: !big, disabled: !M.canAfford(l.id), onClick: stop(() => this._buy(l)) });
    return button(big ? 'Apply in Paint Shop' : 'Apply', { small: !big, variant: 'tonal', onClick: stop(() => OS.launch('paint', { look: l.id })) });
  }
  _liveryCard(l) {
    return h('div', { class: 'mk-lcard rip', onClick: () => this.itemDetail(l.id) },
      h('div', { class: 'mk-lart', html: carSide(l.paint, 300) }),
      h('div', { class: 'mk-lrow' }, h('div', null, h('div', { class: 'mk-name' }, l.name), h('div', { class: 'mk-brand' }, this.M.isOwned(l.id) ? 'Owned' : cr(l.price))), this._liveryAction(l)));
  }
  _liveryView(l) {
    const P = l.paint, sw = (k, z) => h('div', { class: 'mk-sw' }, h('i', { style: { background: z.color } }), h('span', { class: 'kv-k' }, k), h('b', null, `${z.color.toUpperCase()} · ${z.finish}`));
    return h('div', { class: 'st-page mk-detail' },
      h('div', { class: 'mk-lhero', html: carSide(P, 760) }),
      h('div', { class: 'mk-d-head' }, h('div', { class: 'mk-d-info' }, h('span', { class: 'kv-k' }, 'Livery'), h('h1', null, l.name),
        h('div', { class: 'st-d-actions' }, this._liveryAction(l, true), h('span', { class: 'muted' }, this.M.isOwned(l.id) ? 'Unlocked in Paint Shop' : `Balance ${cr(this.M.credits)}`)))),
      h('div', { class: 'card' }, h('div', { class: 'card-title' }, 'Colours'),
        h('div', { class: 'mk-sws' }, sw('Body', P.body), sw('Roof', P.roof), sw('Aero & trim', P.accent), sw('Rims', P.rims), sw('Calipers', P.calipers))));
  }
  _liveriesView() {
    return h('div', { class: 'st-page' }, h('div', { class: 'mk-lgrid' }, ...LIVERIES.map((l) => this._liveryCard(l))));
  }

  // ---- owned -------------------------------------------------------------------
  _ownedView() {
    const M = this.M, parts = PARTS.filter((p) => M.isOwned(p.id)), livs = M.ownedLiveries();
    return h('div', { class: 'st-page' },
      this._buildSummary(),
      h('section', { class: 'st-shelf' }, h('div', { class: 'card-title plain' }, `Parts · ${parts.length}`),
        parts.length ? h('div', { class: 'mk-grid' }, ...parts.map((p) => this._partCard(p))) : h('div', { class: 'mk-empty' }, 'No parts yet. Upgrades you buy appear here and can be fitted or removed at any time.')),
      h('section', { class: 'st-shelf' }, h('div', { class: 'card-title plain' }, `Liveries · ${livs.length}`),
        livs.length ? h('div', { class: 'mk-lgrid' }, ...livs.map((l) => this._liveryCard(l))) : h('div', { class: 'mk-empty' }, 'No liveries yet. Bought liveries unlock as looks in Paint Shop.')),
      M.history.length ? h('section', { class: 'st-shelf' }, h('div', { class: 'card-title plain' }, 'Purchase history'),
        h('div', { class: 'mk-hist' }, ...M.history.map((x) => h('div', { class: 'mk-hist-r' }, h('span', null, x.name), h('span', { class: 'kv-k' }, timeAgo(x.ts)), h('b', null, `−${cr(x.price)}`))))) : null);
  }

  // ---- apps --------------------------------------------------------------------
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
      appIcon(p.icon, 76),
      h('div', { class: 'st-row-main' }, h('div', { class: 'st-row-title' }, p.name), h('div', { class: 'st-row-sub' }, `${p.category} · ${p.dev}`), h('div', { class: 'st-row-meta' }, h('span', null, p.rating.toFixed(1), icon('starFill', 14)), h('span', null, `${p.size} MB`), OS.packages.hasUpdate(p.id) ? h('span', { class: 'st-upd-tag' }, 'Update') : null)),
      this._actionBtn(p));
  }
  _appsView() {
    const P = OS.packages, ups = P.updates();
    return h('div', { class: 'st-page' },
      h('div', { class: 'st-upd-head card' }, h('div', null, h('div', { class: 'card-title' }, ups.length ? `${ups.length} update${ups.length > 1 ? 's' : ''} available` : 'All apps up to date'), h('div', { class: 'muted' }, ups.length ? `${ups.reduce((a, p) => a + Math.round(p.size * 0.4), 0)} MB total` : 'Frontier OS checks for updates automatically')),
        ups.length ? button('Update all', { icon: 'download', onClick: () => ups.forEach((p) => P.update(p.id)) }) : button('Check now', { variant: 'tonal', icon: 'refresh', onClick: () => OS.ui.toast('All apps are up to date') })),
      h('div', { class: 'st-list' }, ...CATALOG.map((p) => this._row(p))));
  }
  _tabView(t) {
    if (t === 'liveries') return this._liveriesView();
    if (t === 'apps') return this._appsView();
    if (t === 'owned') return this._ownedView();
    return this._partsView();
  }
  detail(id) {
    const p = CATALOG.find((x) => x.id === id); if (!p) return;
    this.stack.push(this._detailView(id), { app: id }); this._sync();
  }
  _detailView(id) {
    const p = CATALOG.find((x) => x.id === id), P = OS.packages;
    const my = this.reviews[id];
    const reviews = [];
    for (let i = 0; i < 4; i++) { const u = PLAYERS[(id.length * 3 + i * 5) % PLAYERS.length]; reviews.push({ name: u.name, rating: [5, 4, 5, 3][i], text: REVIEW_TEXT[(id.length + i * 3) % REVIEW_TEXT.length], ts: Date.now() - (i + 1) * 86400000 * (i + 2) }); }
    const rateRow = h('div', { class: 'st-rate' }, ...[1, 2, 3, 4, 5].map((n) => h('button', { class: `st-rate-star ${my && n <= my.rating ? 'on' : ''}`, onClick: () => this._writeReview(id, n) }, icon(my && n <= my.rating ? 'starFill' : 'star', 30))));
    return h('div', { class: 'st-page st-detail' },
      h('div', { class: 'st-d-head' }, appIcon(p.icon, 140),
        h('div', { class: 'st-d-info' }, h('h1', null, p.name), h('div', { class: 'st-d-dev' }, p.dev), h('div', { class: 'st-d-tag' }, p.tagline),
          h('div', { class: 'st-d-actions' }, this._actionBtn(p, true), P.isInstalled(id) && !p.system ? button('Uninstall', { variant: 'outline', onClick: async () => { if (await OS.ui.confirm(`Uninstall ${p.name}?`, 'The app and its data will be removed.', 'Uninstall', true)) { P.uninstall(id); OS.ui.toast(`${p.name} uninstalled`); } } }) : null))),
      h('div', { class: 'st-d-stats' },
        h('div', null, h('b', null, p.rating.toFixed(1), icon('starFill', 18)), h('span', null, `${fmtNum(p.reviews)} reviews`)),
        h('div', null, h('b', null, p.downloads), h('span', null, 'Downloads')),
        h('div', null, h('b', null, `${p.size} MB`), h('span', null, 'Size')),
        h('div', null, h('b', null, P.isInstalled(id) ? P.version(id) : (P.updatesAvailable[id] || p.version)), h('span', null, 'Version')),
        h('div', null, h('b', null, p.category), h('span', null, 'Category'))),
      h('section', { class: 'st-sec' }, h('div', { class: 'card-title plain' }, 'About this app'), h('p', { class: 'st-desc' }, p.desc)),
      P.hasUpdate(id) ? h('section', { class: 'st-sec' }, h('div', { class: 'card-title plain' }, 'What’s new'), h('p', { class: 'st-desc' }, WHATS_NEW[id] || 'Bug fixes and performance improvements.')) : null,
      h('section', { class: 'st-sec' }, h('div', { class: 'card-title plain' }, 'Ratings and reviews'),
        P.isInstalled(id) ? h('div', { class: 'st-myrate' }, h('div', null, h('b', null, my ? 'Your review' : 'Rate this app'), h('div', { class: 'muted' }, my ? my.text || 'No comment' : 'Tell others what you think')), rateRow) : null,
        h('div', { class: 'st-reviews' }, ...reviews.map((r) => h('div', { class: 'st-review' }, h('div', { class: 'st-rv-head' }, avatar(r.name, 40), h('b', null, r.name), this._stars(r.rating, 16), h('span', { class: 'dim' }, timeAgo(r.ts))), h('p', null, r.text))))));
  }
  async _writeReview(id, rating) {
    const text = await OS.ui.prompt(`Rate ${rating} star${rating > 1 ? 's' : ''}`, this.reviews[id]?.text || '', 'Write a short review (optional)');
    if (text === null) return;
    this.reviews[id] = { rating, text, ts: Date.now() }; this.storageSet('reviews', this.reviews);
    OS.ui.toast('Thanks for your review!');
    this._rerender();
  }
}
