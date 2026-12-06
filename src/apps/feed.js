// Feed: social timeline — posts, builds you can apply, match results, events, comments, profiles, composer.
import { OS } from '../os/system.js';
import { App, appBar, useCss } from '../os/app.js';
import { h, icon, clear, button, avatar, timeAgo, fmtNum, ViewStack } from '../os/ui.js';
import { PLAYERS } from '../services/people.js';
import { computeStats } from '../services/vehicle.js';

const TRENDS = [['#DesertRun', '4.2K posts'], ['#DriftSpec', '2.8K posts'], ['#WeekendCup', '1.9K posts'], ['#PaintShop', '1.1K posts'], ['#AWDgang', '860 posts']];

function carSilhouette(x, y, s, body, accent) {
  return `<g transform="translate(${x} ${y}) scale(${s})"><path d="M-170 10 C-160 -20 -120 -28 -80 -32 L-40 -62 C-10 -76 60 -76 90 -58 L130 -30 C160 -26 175 -12 178 10 L178 24 L-170 24 Z" fill="${body}"/><path d="M-30 -56 L80 -56 L112 -30 L-58 -30 Z" fill="rgba(0,0,0,.55)"/><rect x="-170" y="4" width="348" height="6" fill="${accent}" opacity=".9"/><circle cx="-100" cy="24" r="30" fill="#0b0c0e"/><circle cx="-100" cy="24" r="16" fill="#555"/><circle cx="110" cy="24" r="30" fill="#0b0c0e"/><circle cx="110" cy="24" r="16" fill="#555"/><path d="M168 -6 L182 -2 L180 6 L166 4 Z" fill="#fff"/><path d="M-168 -4 L-160 -6 L-160 4 L-168 4 Z" fill="#ff2d46"/></g>`;
}
export function postArt(art, paint) {
  const [a, b] = art.palette, k = art.seed || 1;
  const body = paint?.body?.color || ['#e8e8e8', '#3e91ff', '#1a1d22', '#8f7cff', '#ff4b55'][k % 5];
  if (art.kind === 'sunset') return `<svg viewBox="0 0 800 450" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="sk${k}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1a1030"/><stop offset=".55" stop-color="${b}"/><stop offset=".7" stop-color="${a}"/></linearGradient></defs><rect width="800" height="450" fill="url(#sk${k})"/><circle cx="${300 + (k % 5) * 50}" cy="300" r="90" fill="#ffd9a0" opacity=".9"/><path d="M0 300 L120 250 L240 290 L380 230 L520 285 L660 240 L800 280 L800 450 L0 450Z" fill="#2a1420"/><rect y="330" width="800" height="120" fill="#120a10"/><path d="M0 390 L800 370" stroke="${a}" stroke-width="2" opacity=".5"/>${carSilhouette(420, 352, 0.9, body, a)}</svg>`;
  if (art.kind === 'neon') return `<svg viewBox="0 0 800 450" preserveAspectRatio="xMidYMid slice"><rect width="800" height="450" fill="#07060f"/>${Array.from({ length: 12 }, (_, i) => `<rect x="${i * 70 - 10}" y="${80 + ((i * 53 + k * 17) % 120)}" width="${50 + (i % 3) * 10}" height="400" fill="#0f0d1c"/><rect x="${i * 70}" y="${100 + ((i * 53 + k * 17) % 120)}" width="8" height="8" fill="${i % 2 ? a : b}" opacity=".8"/>`).join('')}<rect y="340" width="800" height="110" fill="#050409"/><path d="M0 345 H800" stroke="${a}" stroke-width="4"/><path d="M0 345 H800" stroke="${a}" stroke-width="16" opacity=".2"/>${carSilhouette(400, 360, 1, body, b)}<rect y="390" width="800" height="60" fill="${a}" opacity=".06"/></svg>`;
  return `<svg viewBox="0 0 800 450" preserveAspectRatio="xMidYMid slice"><defs><radialGradient id="gl${k}" cx=".5" cy=".3" r=".7"><stop offset="0" stop-color="#2a2f38"/><stop offset="1" stop-color="#0a0b0e"/></radialGradient></defs><rect width="800" height="450" fill="url(#gl${k})"/>${Array.from({ length: 6 }, (_, i) => `<rect x="${100 + i * 110}" y="40" width="70" height="8" rx="4" fill="#fff" opacity=".7"/>`).join('')}<path d="M0 330 L800 330 L800 450 L0 450Z" fill="#14161a"/>${Array.from({ length: 9 }, (_, i) => `<path d="M${i * 100} 330 L${i * 100 - 60} 450" stroke="#1f2227" stroke-width="3"/>`).join('')}<ellipse cx="400" cy="378" rx="230" ry="16" fill="#000" opacity=".6"/>${carSilhouette(400, 350, 1.05, body, a)}<rect x="0" y="0" width="800" height="450" fill="${b}" opacity=".05"/></svg>`;
}

export default class FeedApp extends App {
  onCreate(intent) {
    useCss('feed');
    this.view = 'home';
    this.F = OS.services.feed;
    this.bar = appBar({ title: 'Feed', onBack: () => this.onBack() });
    this.rail = h('nav', { class: 'rail fd-rail' });
    this.stackRoot = h('div', { class: 'fd-main' });
    this.stack = new ViewStack(this.stackRoot);
    this.side = h('aside', { class: 'fd-side' });
    this.root.append(this.bar, h('div', { class: 'split' }, this.rail, this.stackRoot, this.side));
    this.listen('feed:changed', () => this._refreshAll());
    this.listen('feed:post', (p) => this._refreshPost(p));
    this.listen('feed:pending', (n) => this._pending(n));
    this._rail(); this._side();
    this.show('home');
    this.onIntent(intent);
  }
  onIntent(intent) { if (intent?.post) this.openPost(intent.post); }
  onBack() { if (this.stack.depth > 1) { this.stack.pop(); this._sync(); return true; } if (this.view !== 'home') { this.show('home'); return true; } return false; }
  _sync() { const t = this.stack.top; this.bar.setTitle(t?.meta.title || 'Feed', t?.meta.sub || ''); this.bar.showBack(this.stack.depth > 1); }
  _rail() {
    const items = [['home', 'Home', 'home2'], ['following', 'Following', 'users'], ['saved', 'Saved', 'bookmark'], ['me', 'My profile', 'person']];
    clear(this.rail).append(...items.map(([id, label, ic]) => h('button', { class: `rail-item ${this.view === id ? 'on' : ''}`, onClick: () => this.show(id) }, icon(ic, 26), label)),
      h('div', { class: 'fd-rail-sp' }),
      button('New post', { icon: 'edit', cls: 'fd-newpost', onClick: () => this.compose() }));
  }
  _side() {
    const sug = PLAYERS.filter((p) => !this.F.following.has(p.id)).slice(0, 4);
    const ev = h('div', { class: 'card fd-event' }, h('div', { class: 'card-title' }, 'Upcoming'), h('div', { class: 'fd-ev-row' }, h('div', { class: 'fd-ev-date' }, h('b', null, 'SAT'), h('span', null, '18:00')), h('div', null, h('b', null, 'Weekend Cup'), h('div', { class: 'muted' }, 'Desert Run · Ranked'))), h('div', { class: 'fd-ev-row' }, h('div', { class: 'fd-ev-date' }, h('b', null, 'SUN'), h('span', null, '20:00')), h('div', null, h('b', null, 'Squad Night'), h('div', { class: 'muted' }, 'Team Battle · Squad Alpha'))));
    clear(this.side).append(
      h('div', { class: 'card' }, h('div', { class: 'card-title' }, 'Who to follow'), ...sug.map((p) => h('div', { class: 'fd-sug' }, avatar(p.name, 46), h('div', { class: 'fd-sug-txt', onClick: () => this.profile(p.id) }, h('b', null, p.name), h('span', null, `Lv ${p.level} · ${p.car}`)), button('Follow', { small: true, variant: 'tonal', onClick: () => { this.F.follow(p.id); OS.ui.toast(`Following ${p.name}`); this._side(); } })))),
      h('div', { class: 'card' }, h('div', { class: 'card-title' }, 'Trending'), ...TRENDS.map(([t, n]) => h('div', { class: 'fd-trend' }, h('b', null, t), h('span', null, n)))),
      ev);
  }
  show(view) {
    this.view = view; this._rail();
    const title = { home: 'Feed', following: 'Following', saved: 'Saved', me: 'My profile' }[view];
    this.stack.reset(view === 'me' ? this._profileView('me') : this._timeline(view), { title, view });
    this._sync();
  }
  _list(view) {
    const P = this.F.posts;
    if (view === 'following') return P.filter((p) => this.F.following.has(p.authorId) || p.mine);
    if (view === 'saved') return P.filter((p) => p.saved);
    return P;
  }
  _timeline(view) {
    const list = this._list(view);
    this.pendingPill = h('button', { class: 'fd-pending', onClick: () => { this.F.flushPending(); this.stack.top.el.scrollTo({ top: 0, behavior: 'smooth' }); } });
    const col = h('div', { class: 'fd-col' },
      view === 'home' ? this._composerInline() : null,
      ...list.map((p) => this._post(p)),
      list.length ? h('div', { class: 'fd-end' }, 'You’re all caught up') : h('div', { class: 'empty' }, icon(view === 'saved' ? 'bookmark' : 'users', 60), view === 'saved' ? 'Saved posts appear here' : 'Follow drivers to see their posts'));
    const wrap = h('div', { class: 'fd-scroll' }, this.pendingPill, col);
    this._pending(this.F.pending.length);
    return wrap;
  }
  _pending(n) { if (!this.pendingPill) return; this.pendingPill.classList.toggle('show', n > 0); clear(this.pendingPill).append(icon('collapse', 20), `${n} new post${n === 1 ? '' : 's'}`); }
  _refreshAll() {
    for (const s of this.stack.stack) {
      const m = s.meta, sc = s.el.scrollTop;
      const v = m.post ? this._detailView(m.post) : m.profile ? this._profileView(m.profile) : m.view === 'me' ? this._profileView('me') : this._timeline(m.view);
      s.el.replaceChildren(v); s.el.scrollTop = sc;
    }
    this._side();
  }
  _refreshPost(p) {
    this.root.querySelectorAll(`.fd-post[data-id="${p.id}"]`).forEach((el) => el.replaceWith(this._post(p, el.classList.contains('detail'))));
    const top = this.stack.top; if (top?.meta.post === p.id) { this._renderComments(p); }
  }
  _composerInline() {
    return h('div', { class: 'fd-composer', onClick: () => this.compose() }, avatar(OS.settings.get('driverName'), 52, 'linear-gradient(135deg,var(--accent),var(--accent2))'), h('div', { class: 'fd-comp-ph' }, 'Share a build, a result or a thought…'), h('div', { class: 'fd-comp-acts' }, icon('drivetrain', 24), icon('palette', 24), icon('image', 24)));
  }
  _post(p, detail = false) {
    const head = h('div', { class: 'fd-head' },
      p.official ? h('span', { class: 'fd-official' }, 'F') : avatar(p.author, 52, p.mine ? 'linear-gradient(135deg,var(--accent),var(--accent2))' : null),
      h('div', { class: 'fd-head-txt', onClick: (e) => { e.stopPropagation(); if (p.authorId) this.profile(p.authorId); } }, h('b', null, p.author, p.official ? h('span', { class: 'fd-verified' }, icon('check', 14)) : null), h('span', null, `${timeAgo(p.ts)} · ${{ text: 'Post', image: 'Photo', build: 'Build', result: 'Match result', event: 'Event', patch: 'Update' }[p.type]}`)),
      h('button', { class: 'icon-btn', onClick: (e) => { e.stopPropagation(); this._postMenu(e.currentTarget, p); } }, icon('more', 24)));
    const body = h('div', { class: 'fd-body' });
    if (p.title) body.append(h('div', { class: 'fd-title' }, p.title));
    if (p.text) body.append(h('div', { class: 'fd-text' }, p.text));
    if (p.type === 'image' && p.art) body.append(h('div', { class: 'fd-img', html: postArt(p.art, p.paint), onDblclick: () => { if (!p.liked) this.F.like(p.id); } }));
    if (p.type === 'build' && p.build) body.append(this._buildCard(p));
    if (p.type === 'result' && p.result) body.append(this._resultCard(p.result));
    if (p.type === 'event') body.append(h('div', { class: 'fd-eventcard', style: { background: `linear-gradient(120deg, ${p.palette[0]}, ${p.palette[1]})` } }, h('div', null, h('div', { class: 'fd-ev-k' }, 'EVENT'), h('div', { class: 'fd-ev-t' }, p.title), h('div', null, p.when)), button(this._reminded(p.id) ? 'Reminder set ✓' : 'Remind me', { variant: 'filled', cls: 'fd-ev-btn', onClick: (e) => { e.stopPropagation(); this._remind(p); } })));
    const acts = h('div', { class: 'fd-acts' },
      h('button', { class: `fd-act like ${p.liked ? 'on' : ''}`, onClick: (e) => { e.stopPropagation(); this.F.like(p.id); OS.audio.uiSound('tap'); } }, icon(p.liked ? 'heartFill' : 'heart', 26), h('span', null, fmtNum(p.likes))),
      h('button', { class: 'fd-act', onClick: (e) => { e.stopPropagation(); this.openPost(p.id); } }, icon('comment', 26), h('span', null, p.comments.length)),
      h('button', { class: 'fd-act', onClick: (e) => { e.stopPropagation(); this._share(e.currentTarget, p); } }, icon('share', 26)),
      h('div', { style: { flex: 1 } }),
      h('button', { class: `fd-act ${p.saved ? 'on' : ''}`, onClick: (e) => { e.stopPropagation(); this.F.save(p.id); OS.ui.toast(p.saved ? 'Removed from saved' : 'Saved'); } }, icon(p.saved ? 'bookmark' : 'bookmark', 26)));
    const preview = !detail && p.comments.length ? h('div', { class: 'fd-cprev' }, ...p.comments.slice(-2).map((c) => h('div', null, h('b', null, c.author), ' ', c.text))) : null;
    const el = h('article', { class: `fd-post ${detail ? 'detail' : ''}`, dataset: { id: p.id }, onClick: () => { if (!detail) this.openPost(p.id); } }, head, body, acts, preview);
    return el;
  }
  _buildCard(p) {
    const st = computeStats(p.build), c = p.build;
    const bar = (label, v) => h('div', { class: 'fd-bstat' }, h('span', null, label), h('div', { class: 'fd-bbar' }, h('i', { style: { width: Math.round(v) + '%' } })), h('b', null, Math.round(v)));
    return h('div', { class: 'fd-build' },
      h('div', { class: 'fd-build-head' }, icon('drivetrain', 30), h('div', null, h('b', null, p.buildName || 'Custom build'), h('span', null, `${c.drivetrain.layout} · ${c.gearbox.type === 'manual' ? 'Manual' : 'Auto'} ${c.gearbox.gears}-spd · ${c.tires.compound} tyres`))),
      h('div', { class: 'fd-build-nums' }, h('div', null, h('b', null, Math.round(st.powerHp)), h('span', null, 'hp')), h('div', null, h('b', null, st.accel.toFixed(1) + 's'), h('span', null, '0–100')), h('div', null, h('b', null, OS.settings.speed(st.topSpeed, false)), h('span', null, OS.settings.speedUnit())), h('div', null, h('b', null, `${c.suspension.rideFront}/${c.suspension.rideRear}`), h('span', null, 'ride mm'))),
      bar('Handling', st.handling), bar('Stability', st.stability), bar('Comfort', st.comfort),
      h('div', { class: 'fd-build-acts' },
        button('Apply to my car', { icon: 'download', onClick: async (e) => { e.stopPropagation(); if (await OS.ui.confirm(`Apply “${p.buildName}”?`, 'Your current setup will be replaced. It is saved as “Before ' + (p.buildName || 'build') + '” so you can go back.', 'Apply')) { OS.services.vehicle.savePreset('Before ' + (p.buildName || 'build')); OS.services.vehicle.setConfig(JSON.parse(JSON.stringify({ ...p.build, name: OS.services.vehicle.config.name }))); OS.ui.toast('Build applied'); } } }),
        button('Open in Configurator', { variant: 'tonal', onClick: (e) => { e.stopPropagation(); OS.launch('configurator', { preview: p.build, name: p.buildName }); } })));
  }
  _resultCard(r) {
    return h('div', { class: 'fd-result' },
      h('div', { class: 'fd-res-pos' }, h('span', null, 'P'), h('b', null, r.position), h('span', { class: 'dim' }, `/${r.of}`)),
      h('div', { class: 'fd-res-main' }, h('b', null, r.map), h('span', { class: 'muted' }, r.mode), r.delta != null && r.mode === 'Ranked Race' ? h('span', { class: `gc-d ${r.delta >= 0 ? 'up' : 'down'}` }, `${r.delta >= 0 ? '+' : ''}${r.delta} SR`) : null),
      h('div', { class: 'fd-res-st' }, ...(r.standings || []).slice(0, 3).map((s) => h('div', null, h('b', null, s.pos), h('span', null, s.name)))));
  }
  _reminded(id) { return (this.storageGet('reminders', [])).includes(id); }
  _remind(p) {
    const r = this.storageGet('reminders', []);
    if (r.includes(p.id)) return;
    r.push(p.id); this.storageSet('reminders', r);
    OS.ui.toast(`We’ll remind you before ${p.title}`);
    setTimeout(() => OS.notifications.post({ app: 'feed', title: `${p.title} starts soon`, text: 'Queue up in Game Center', action: { app: 'gamecenter' } }), 15000);
    this._refreshPost(p);
  }
  _postMenu(anchor, p) {
    const items = [{ label: p.saved ? 'Unsave' : 'Save', icon: 'bookmark', onClick: () => this.F.save(p.id) }];
    if (p.authorId && !p.mine) items.push({ label: this.F.following.has(p.authorId) ? `Unfollow ${p.author}` : `Follow ${p.author}`, icon: 'users', onClick: () => this.F.follow(p.authorId) }, { label: 'Message on Team Radio', icon: 'radio', onClick: () => OS.launch('radio') });
    if (p.mine) items.push('-', { label: 'Delete post', icon: 'trash', danger: true, onClick: async () => { if (await OS.ui.confirm('Delete post?', 'This can’t be undone.', 'Delete', true)) { this.F.remove(p.id); if (this.stack.top?.meta.post === p.id) { this.stack.pop(); this._sync(); } } } });
    else items.push('-', { label: 'Report', icon: 'flag', onClick: () => OS.ui.toast('Thanks — we’ll review this post') });
    OS.ui.menu(anchor, items, { alignRight: true });
  }
  _share(anchor, p) {
    OS.ui.menu(anchor, [
      { label: 'Share to squad channel', icon: 'radio', onClick: () => { OS.services.comms.log.push({ id: Math.random(), from: OS.settings.get('driverName'), fromId: 'me', channel: 'squad', text: `Shared a post by ${p.author}`, dur: 0, ts: Date.now() }); OS.bus.emit('comms:update', OS.services.comms); OS.ui.toast('Shared to Squad Alpha'); } },
      { label: 'Copy link', icon: 'copy', onClick: () => { navigator.clipboard?.writeText(`frontier://feed/${p.id}`).catch(() => {}); OS.ui.toast('Link copied'); } },
    ]);
  }
  openPost(id) {
    const p = this.F.get(id); if (!p) return;
    this.stack.push(this._detailView(id), { post: id, title: 'Post', sub: p.author }); this._sync();
  }
  _detailView(id) {
    const p = this.F.get(id); if (!p) return h('div', { class: 'empty' }, 'Post deleted');
    this.cList = h('div', { class: 'fd-comments' });
    const input = h('input', { class: 'field', placeholder: 'Add a comment…', onkeydown: (e) => { if (e.key === 'Enter') send(); } });
    const send = () => { if (!input.value.trim()) return; this.F.comment(id, input.value); input.value = ''; };
    const wrap = h('div', { class: 'fd-scroll' }, h('div', { class: 'fd-col' }, this._post(p, true), h('h3', { class: 'fd-ch' }, `Comments · ${p.comments.length}`), this.cList, h('div', { class: 'fd-cin' }, avatar(OS.settings.get('driverName'), 44, 'var(--accent)'), input, button('Post', { onClick: send }))));
    this._renderComments(p);
    return wrap;
  }
  _renderComments(p) {
    if (!this.cList) return;
    clear(this.cList).append(...p.comments.map((c) => h('div', { class: `fd-c ${c.mine ? 'mine' : ''}` }, avatar(c.author, 42, c.mine ? 'var(--accent)' : null), h('div', { class: 'fd-c-b' }, h('div', null, h('b', null, c.author), h('span', { class: 'dim' }, ' · ' + timeAgo(c.ts))), h('div', null, c.text)))));
    if (!p.comments.length) this.cList.append(h('div', { class: 'dim fd-noc' }, 'No comments yet — be the first.'));
    const hdr = this.cList.previousSibling; if (hdr) hdr.textContent = `Comments · ${p.comments.length}`;
  }
  profile(id) {
    if (id === 'me') { this.show('me'); return; }
    const pl = PLAYERS.find((x) => x.id === id); if (!pl) return;
    this.stack.push(this._profileView(id), { profile: id, title: pl.name, sub: `Level ${pl.level}` }); this._sync();
  }
  _profileView(id) {
    const me = id === 'me', pl = me ? { name: OS.settings.get('driverName'), level: 42, car: OS.services.vehicle.config.name, country: 'ZA' } : PLAYERS.find((x) => x.id === id);
    const posts = this.F.posts.filter((p) => (me ? p.mine : p.authorId === id));
    const pr = this.F.profile, stats = me ? [[pr.races, 'Races'], [pr.wins, 'Wins'], [pr.podiums, 'Podiums'], [OS.services.match.state.rating, 'SR']] : [[100 + pl.level * 5, 'Races'], [Math.round(pl.level / 2), 'Wins'], [pl.level, 'Podiums'], [1200 + pl.level * 11, 'SR']];
    const following = !me && this.F.following.has(id);
    return h('div', { class: 'fd-scroll' }, h('div', { class: 'fd-col' },
      h('div', { class: 'fd-prof' }, h('div', { class: 'fd-prof-cover' }), h('div', { class: 'fd-prof-row' }, avatar(pl.name, 130, me ? 'linear-gradient(135deg,var(--accent),var(--accent2))' : null),
        h('div', { class: 'fd-prof-txt' }, h('h2', null, pl.name), h('div', { class: 'muted' }, `Level ${pl.level} · ${pl.car} · ${pl.country}`), me ? h('div', null, pr.bio) : null),
        me ? button('Edit bio', { variant: 'tonal', icon: 'edit', onClick: async () => { const b = await OS.ui.prompt('Bio', pr.bio); if (b != null) { pr.bio = b.slice(0, 120); this.F._save(); this._refreshAll(); } } }) : button(following ? 'Following' : 'Follow', { variant: following ? 'tonal' : 'filled', icon: following ? 'check' : 'plus', onClick: () => this.F.follow(id) })),
      h('div', { class: 'fd-prof-stats' }, ...stats.map(([v, l]) => h('div', null, h('b', null, v), h('span', null, l))))),
      ...posts.map((p) => this._post(p)),
      posts.length ? null : h('div', { class: 'empty' }, icon('edit', 56), me ? 'You haven’t posted yet' : 'No posts yet', me ? button('Create a post', { onClick: () => this.compose() }) : null)));
  }
  compose() {
    let attach = null;
    const ta = h('textarea', { class: 'field', rows: 4, placeholder: 'What’s happening on track?' });
    const att = h('div', { class: 'fd-attach' });
    const renderAtt = () => {
      clear(att);
      if (attach?.type === 'build') att.append(h('div', { class: 'fd-att-chip' }, icon('drivetrain', 22), `Build: ${OS.services.vehicle.config.name}`, h('button', { class: 'icon-btn', onClick: () => { attach = null; renderAtt(); } }, icon('close', 18))));
      if (attach?.type === 'image') att.append(h('div', { class: 'fd-att-img', html: postArt(attach.art, OS.services.vehicle.paint) }), h('button', { class: 'icon-btn fd-att-x', onClick: () => { attach = null; renderAtt(); } }, icon('close', 18)));
    };
    const body = h('div', { class: 'fd-compose' }, ta, att,
      h('div', { class: 'fd-comp-tools' },
        button('Attach my build', { variant: 'tonal', icon: 'drivetrain', small: true, onClick: () => { attach = { type: 'build' }; renderAtt(); } }),
        button('Photo of my car', { variant: 'tonal', icon: 'image', small: true, onClick: () => { attach = { type: 'image', art: { seed: Math.floor(Math.random() * 99), palette: [OS.settings.get('accent'), OS.settings.get('accent2')], kind: ['garage', 'sunset', 'neon'][Math.floor(Math.random() * 3)] } }; renderAtt(); } })));
    setTimeout(() => ta.focus(), 80);
    OS.ui.dialog({ title: 'New post', body, actions: [{ label: 'Cancel', value: false }, { label: 'Post', value: true, variant: 'filled' }] }).then((ok) => {
      if (!ok) return;
      const text = ta.value.trim();
      if (!text && !attach) { OS.ui.toast('Write something first'); return; }
      const V = OS.services.vehicle;
      if (attach?.type === 'build') this.F.publish({ type: 'build', text, build: JSON.parse(JSON.stringify(V.config)), buildName: V.config.name });
      else if (attach?.type === 'image') this.F.publish({ type: 'image', text, art: attach.art, paint: JSON.parse(JSON.stringify(V.paint)) });
      else this.F.publish({ type: 'text', text });
      OS.ui.toast('Posted');
      if (this.view !== 'home') this.show('home');
    });
  }
}
