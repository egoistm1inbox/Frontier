// Magazines: the reader for issues bought in Marketplace.
// Library (owned covers with reading progress) → issue reader (contents rail + article column).
// Reading position (article + scroll) and text size are remembered per issue.
import { OS } from '../os/system.js';
import { App, appBar, useCss } from '../os/app.js';
import { h, icon, clear, button } from '../os/ui.js';
import { FONTS } from '../os/settings.js';
import { ISSUES, issue, titleOf } from '../services/magazines.js';
import { magCover } from './shared/magcover.js';

const SIZES = [18, 20, 22, 25, 28];

export default class NewsstandApp extends App {
  onCreate(intent) {
    useCss('newsstand');
    this.M = OS.services.market;
    this.progress = this.storageGet('progress', {}); // issueId -> { a: articleIndex, f: scroll fraction, done }
    this.size = this.storageGet('size', 2);
    this.cur = null;
    this.sizeCtl = h('div', { class: 'ns-size' },
      h('button', { class: 'icon-btn', title: 'Smaller text', onClick: () => this._setSize(this.size - 1) }, h('span', { class: 'ns-a sm' }, 'A')),
      h('button', { class: 'icon-btn', title: 'Larger text', onClick: () => this._setSize(this.size + 1) }, h('span', { class: 'ns-a lg' }, 'A')));
    this.bar = appBar({ title: 'Magazines', subtitle: '', onBack: () => this.onBack(), actions: [this.sizeCtl,
      button('Marketplace', { variant: 'tonal', icon: 'store', onClick: () => OS.launch('store', { tab: 'magazines' }) })] });
    this.main = h('div', { class: 'ns-main' });
    this.root.append(this.bar, this.main);
    this.listen('market:changed', () => { if (!this.cur) this._library(); });
    this.onIntent(intent);
    if (!this.cur) this._library();
  }
  onIntent(intent) { if (intent?.issue && this.M.isOwned(intent.issue)) this.open(intent.issue); }
  onBack() { if (this.cur) { this._library(); return true; } return false; }
  onPause() { this._saveScroll(); }

  _owned() { return ISSUES.filter((i) => this.M.isOwned(i.id)); }
  _library() {
    this._saveScroll();
    this.cur = null; this.bar.showBack(false); this.bar.setTitle?.('Magazines'); this.sizeCtl.hidden = true;
    const own = this._owned();
    const last = own.find((i) => i.id === this.storageGet('last', null));
    clear(this.main).append(h('div', { class: 'ns-lib' },
      last ? h('section', { class: 'ns-continue rip', onClick: () => this.open(last.id) },
        magCover(last, { size: 's' }),
        h('div', null, h('span', { class: 'kv-k' }, 'Continue reading'), h('h2', null, last.articles[this.progress[last.id]?.a || 0].title),
          h('div', { class: 'muted' }, `${titleOf(last).name} · ${last.issue}`), this._bar(last))) : null,
      h('div', { class: 'card-title plain' }, `Your library · ${own.length}`),
      own.length ? h('div', { class: 'ns-grid' }, ...own.map((i) => h('button', { class: 'ns-item', onClick: () => this.open(i.id) },
        magCover(i), h('div', { class: 'ns-item-t' }, titleOf(i).name), h('div', { class: 'ns-item-s' }, i.issue), this._bar(i))))
        : h('div', { class: 'empty ns-empty' }, icon('book', 56), h('b', null, 'No magazines yet'), h('span', null, 'Issues you buy in Marketplace appear here.'),
          button('Browse magazines', { icon: 'store', onClick: () => OS.launch('store', { tab: 'magazines' }) }))));
  }
  _bar(iss) {
    const p = this.progress[iss.id], n = iss.articles.length;
    const frac = !p ? 0 : p.done ? 1 : Math.min(1, (p.a + (p.f || 0)) / n);
    return h('div', { class: 'ns-prog' }, h('em', null, h('i', { style: { width: `${Math.round(frac * 100)}%` } })), h('span', null, !p ? 'New' : p.done ? 'Finished' : `${Math.round(frac * 100)}%`));
  }

  open(id, a) {
    const iss = issue(id); if (!iss) return;
    this._saveScroll();
    const p = this.progress[id] || { a: 0, f: 0 };
    this.cur = iss; this.art = a ?? p.a ?? 0;
    this.storageSet('last', id);
    this.bar.showBack(true); this.sizeCtl.hidden = false;
    const t = titleOf(iss), font = FONTS.find((f) => f.id === t.font)?.stack;
    this.toc = h('nav', { class: 'ns-toc' }, ...iss.articles.map((ar, i) => h('button', { class: 'ns-toc-i', dataset: { i }, onClick: () => this._go(i) }, h('span', { class: 'ns-toc-n' }, String(i + 1).padStart(2, '0')), h('span', null, h('b', null, ar.title), h('small', null, ar.by)))));
    this.page = h('article', { class: 'ns-page', onscroll: () => this._onScroll() });
    clear(this.main).append(h('div', { class: 'ns-reader', style: { '--mast': t.mast, '--mag-font': font } },
      h('aside', { class: 'ns-rail' }, magCover(iss, { size: 's' }), h('div', { class: 'ns-rail-t' }, t.name), h('div', { class: 'muted' }, iss.issue), h('div', { class: 'card-title plain' }, 'In this issue'), this.toc),
      this.page));
    this._render(a == null ? p.f || 0 : 0);
  }
  _go(i) { this._saveScroll(); this.art = i; this._render(0); }
  _render(f) {
    const iss = this.cur, ar = iss.articles[this.art], n = iss.articles.length;
    this.toc.querySelectorAll('.ns-toc-i').forEach((b) => b.classList.toggle('on', +b.dataset.i === this.art));
    this.page.style.setProperty('--ns-size', SIZES[this.size] + 'px');
    clear(this.page).append(h('div', { class: 'ns-col' },
      h('div', { class: 'ns-kicker' }, `${titleOf(iss).name} · ${this.art + 1} of ${n}`),
      h('h1', null, ar.title), h('p', { class: 'ns-stand' }, ar.stand), h('div', { class: 'ns-by' }, `Words by ${ar.by}`),
      this.art === 0 ? h('img', { class: 'ns-hero', src: iss.cover, alt: '' }) : null,
      ...ar.body.map((t, i) => h('p', { class: i === 0 ? 'ns-p first' : 'ns-p' }, t)),
      h('div', { class: 'ns-end' }, '◼'),
      h('div', { class: 'ns-nav' },
        this.art > 0 ? button(iss.articles[this.art - 1].title, { variant: 'tonal', icon: 'back', onClick: () => this._go(this.art - 1) }) : h('span'),
        this.art < n - 1 ? button(`Next: ${iss.articles[this.art + 1].title}`, { icon: 'forward', onClick: () => this._go(this.art + 1) })
          : button('Back to library', { variant: 'tonal', onClick: () => { this._mark(true); this._library(); } }))));
    requestAnimationFrame(() => { const m = this.page.scrollHeight - this.page.clientHeight; this.page.scrollTop = Math.max(0, f * m); });
    this._mark();
  }
  _frac() { const m = this.page.scrollHeight - this.page.clientHeight; return m > 0 ? this.page.scrollTop / m : 1; }
  _onScroll() {
    clearTimeout(this._st); this._st = setTimeout(() => this._saveScroll(), 250);
  }
  _mark(done) {
    const id = this.cur.id, prev = this.progress[id] || {};
    this.progress[id] = { a: this.art, f: 0, done: done || prev.done || false };
    this.storageSet('progress', this.progress);
  }
  _saveScroll() {
    if (!this.cur || !this.page?.isConnected) return;
    const f = this._frac(), id = this.cur.id, prev = this.progress[id] || {};
    const done = prev.done || (this.art === this.cur.articles.length - 1 && f > 0.95);
    this.progress[id] = { a: this.art, f, done };
    this.storageSet('progress', this.progress);
  }
  _setSize(s) {
    this.size = Math.max(0, Math.min(SIZES.length - 1, s)); this.storageSet('size', this.size);
    if (this.cur) { const f = this._frac(); this.page.style.setProperty('--ns-size', SIZES[this.size] + 'px'); requestAnimationFrame(() => { this.page.scrollTop = f * (this.page.scrollHeight - this.page.clientHeight); }); }
  }
}
