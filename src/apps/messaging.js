// Messages — contacts & chat with the drivers you race with (ported from the Frontier-1 Messaging+ app and
// restyled for Graphite: flat surfaces, solid accent bubbles, initials avatars — no gradients).
//   left   : search · Chats / Contacts · message requests · conversation list · new-message button
//   middle : chat header, bubbles (surface in / accent out), day breaks, receipts, typing, reactions, composer
//   right  : conversation info — avatar, presence, call / video, colour, quick reaction, mute, photos, members
// Data + simulation: services/contacts.js. Photos come from the Gallery; credits from the Marketplace wallet.
import { OS } from '../os/system.js';
import { App, appBar, useCss } from '../os/app.js';
import { h, icon, clear, button, segmented, avatar, iconButton } from '../os/ui.js';
import { ago, clock } from '../services/contacts.js';

const COLORS = ['#3e91ff', '#3ddc84', '#ff3b4e', '#ffd23f', '#a78bfa', '#2dd4bf', '#f472b6', '#c9ced6'];
const QUICK = ['👍', '❤️', '😂', '🔥', '🏁', '🏆', '⚡', '👏'];
const REACT = ['❤️', '😂', '😮', '😢', '👍', '🔥'];
const PICKER = ['😀', '😂', '😅', '😍', '😎', '🤔', '😮', '😢', '😡', '👍', '👎', '👏', '🙌', '🔥', '💯', '🏁', '🏆', '🚗', '🏎️', '⚡', '🛞', '🔧', '🎮', '❤️', '💙', '💚', '⭐', '🎉', '👀', '🙏', '💪', '☕'];
const FILES = [['Canyon_quali_setup.fset', 'Suspension & gearbox setup · 4 KB'], ['Apex_Ring_hotlap.ghost', 'Ghost lap 1:28.442 · 220 KB'], ['Telemetry_lap12.csv', 'Telemetry export · 1.2 MB']];
const cr = (n) => `${Math.round(n).toLocaleString('en-US')} CR`;

export default class MessagingApp extends App {
  onCreate(intent) {
    useCss('messaging');
    this.C = OS.services.contacts; this.G = OS.services.gallery;
    this.cur = null; this.tab = 'chats'; this.query = ''; this.info = true;
    this.photoUrls = new Map();

    this.searchIn = h('input', { class: 'mx-search-in', placeholder: 'Search contacts, groups and messages', oninput: () => { this.query = this.searchIn.value; this.renderLeft(); } });
    this.bar = appBar({ title: 'Messages', onBack: () => OS.wm.back(), actions: [
      h('div', { class: 'mx-search' }, icon('search', 22), this.searchIn),
      iconButton('plus', () => this.newMessage(), { title: 'New message', cls: 'mx-new-btn' }),
    ] });
    this.tabs = segmented([{ value: 'chats', label: 'Chats' }, { value: 'contacts', label: 'Contacts' }], this.tab, (v) => { this.tab = v; this.renderLeft(); }, 'mx-tabs');
    this.list = h('div', { class: 'mx-list' });
    this.mid = h('main', { class: 'mx-mid' });
    this.right = h('aside', { class: 'mx-right' });
    this.root.append(this.bar, h('div', { class: 'mx-cols' }, h('aside', { class: 'mx-left' }, this.tabs, this.list), this.mid, this.right));

    this.listen('msg:message', ({ conv }) => { if (conv.id === this.cur && this.resumed) { this.C.markRead(this.cur); this.renderMsgs(); } });
    this.listen('msg:change', () => { if (!this.resumed) return; this.renderLeft(); this.renderMsgs(); });
    this.listen('msg:typing', (id) => { if (!this.resumed) return; if (id === this.cur) this.renderMsgs(); this.renderLeft(); });
    this.listen('msg:presence', () => this.resumed && this.renderLeft());

    const first = this.C.inbox[0];
    this.cur = first?.id || null;
    if (this.cur) this.C.markRead(this.cur);
    this.renderAll();
    this.onIntent(intent);
  }
  onResume() { if (this.cur) this.C.markRead(this.cur); this.renderAll(); }
  onIntent(i) {
    if (!i) return;
    if (i.conv && this.C.conv(i.conv)) this.open(i.conv);
    else if (i.person) this.open(this.C.dmWith(i.person).id);
    if (i.search) { this.searchIn.value = i.search; this.query = i.search; this.renderLeft(); }
  }
  onBack() {
    const o = this.root.querySelector('.mx-viewer, .mx-call');
    if (o) { o._close ? o._close() : o.remove(); return true; }
    if (this.query) { this.searchIn.value = ''; this.query = ''; this.renderLeft(); return true; }
    return false;
  }
  renderAll() { this.renderLeft(); this.renderChat(); this.renderRight(); }

  // ---- helpers -------------------------------------------------------------------------------
  ava(pid, size = 48, dot) {
    const p = this.C.person(pid), online = dot ?? (pid !== 'me' && p.online);
    return h('span', { class: 'mx-ava', style: { '--s': size + 'px' } }, avatar(p.name === 'You' ? OS.settings.get('driverName') || 'You' : p.name, size), online ? h('i', { class: 'mx-dot' }) : null);
  }
  convAva(c, size = 48) {
    if (c.type === 'dm') return this.ava(c.members[0], size);
    const [a, b] = c.members, s = Math.round(size * 0.68);
    return h('span', { class: 'mx-ava duo', style: { '--s': size + 'px' } }, avatar(this.C.person(a).name, s), avatar(this.C.person(b || a).name, s), this.C.online(c) ? h('i', { class: 'mx-dot' }) : null);
  }
  preview(c) {
    const m = this.C.last(c); if (!m) return 'No messages yet';
    const who = m.from === 'me' ? 'You: ' : c.type === 'group' && m.from !== 'system' ? this.C.person(m.from).name.split(' ')[0] + ': ' : '';
    const body = { photo: 'sent a photo', location: 'shared a location', livery: 'shared a livery', credits: 'sent credits', file: 'sent a file' }[m.kind] || m.text;
    return who + body;
  }
  hl(text, q) {
    const s = h('span'); if (!q) { s.textContent = text; return s; }
    const i = text.toLowerCase().indexOf(q.toLowerCase()); if (i < 0) { s.textContent = text; return s; }
    s.append(text.slice(0, i), h('mark', null, text.slice(i, i + q.length)), text.slice(i + q.length)); return s;
  }
  photo(id, thumb = true) {
    const img = h('img', { alt: '' }), key = id + (thumb ? ':t' : '');
    if (this.photoUrls.has(key)) img.src = this.photoUrls.get(key);
    else this.G.url(id, thumb).then((u) => { if (u) { this.photoUrls.set(key, u); img.src = u; } });
    return img;
  }

  // ---- left column ---------------------------------------------------------------------------
  renderLeft() {
    const L = clear(this.list), q = this.query.trim();
    const unread = this.C.totalUnread;
    this.tabs.querySelector('[data-v="chats"] span').textContent = unread ? `Chats · ${unread}` : 'Chats';
    if (q) return this.renderSearch(q);
    if (this.tab === 'contacts') return this.renderContacts();
    const reqs = this.C.requests;
    if (reqs.length) {
      const names = reqs.map((c) => this.C.person(c.members[0]).name.split(' ')[0]);
      L.append(h('button', { class: 'mx-row req', onClick: () => this.open(reqs[0].id) },
        h('span', { class: 'mx-ava req', style: { '--s': '52px' } }, icon('user', 24), h('b', null, String(reqs.length))),
        h('div', { class: 'mx-rt' }, h('b', null, 'Message requests'), h('small', null, `From ${names.join(' and ')}`))));
    }
    for (const c of this.C.inbox) L.append(this.convRow(c));
  }
  convRow(c, q) {
    const m = this.C.last(c), un = this.C.unread(c), typing = this.C.typing[c.id];
    const r = h('button', { class: `mx-row ${this.cur === c.id ? 'on' : ''} ${un ? 'unread' : ''}`, onClick: () => this.open(c.id) },
      this.convAva(c, 52),
      h('div', { class: 'mx-rt' }, h('b', null, this.hl(this.C.title(c), q)),
        h('small', null, typing ? h('em', null, 'typing…') : h('span', { class: 'mx-ell' }, this.preview(c)), m ? h('span', { class: 'mx-when' }, ` · ${ago(m.time)}`) : null)),
      un ? h('i', { class: 'mx-un' }, String(un)) : c.muted ? icon('bellOff', 20, 'mx-muted') : null);
    r.addEventListener('contextmenu', (e) => { e.preventDefault(); this.convMenu(c, r); });
    return r;
  }
  renderContacts() {
    const L = this.list, C = this.C;
    const favs = C.favorites.filter((id) => C.isContact(id));
    L.append(h('div', { class: 'mx-chead' }, h('div', null, h('b', null, `${C.contacts.length} contacts`), h('small', null, `${C.contactList.filter((p) => p.online).length} online`)),
      button('Find drivers', { variant: 'tonal', small: true, icon: 'plus', onClick: () => this.findPeople() })));
    if (favs.length) L.append(h('div', { class: 'mx-sec' }, 'Favourites'), h('div', { class: 'mx-favs' }, ...favs.map((id) => h('button', { class: 'mx-fav', onClick: () => this.open(C.dmWith(id).id) }, this.ava(id, 64), h('small', null, C.person(id).name.split(' ')[0])))));
    let letter = '';
    for (const p of C.contactList) {
      const Lt = p.name[0].toUpperCase(); if (Lt !== letter) { letter = Lt; L.append(h('div', { class: 'mx-sec' }, Lt)); }
      L.append(this.contactRow(p));
    }
  }
  contactRow(p, q, isContact = true) {
    const r = h('button', { class: 'mx-row', onClick: () => this.open(this.C.dmWith(p.id).id) }, this.ava(p.id, 48),
      h('div', { class: 'mx-rt' }, h('b', null, this.hl(p.name, q)), h('small', null, `@${p.handle} · ${p.bio || ''}`)));
    if (isContact) r.addEventListener('contextmenu', (e) => { e.preventDefault(); this.contactMenu(p, r); });
    else if (!this.C.isContact(p.id)) r.append(button('Add', { variant: 'tonal', small: true, onClick: (e) => { e.stopPropagation(); this.C.addContact(p.id); this.toast(`${p.name} added to contacts`); this.renderLeft(); } }));
    else r.append(h('small', { class: 'mx-dim' }, 'In contacts'));
    return r;
  }
  renderSearch(q) {
    const L = this.list, R = this.C.search(q);
    const sec = (t, n) => L.append(h('div', { class: 'mx-sec' }, t, h('span', null, ` ${n}`)));
    if (!R.contacts.length && !R.people.length && !R.convs.length && !R.messages.length) { L.append(h('div', { class: 'mx-empty' }, icon('search', 40), h('b', null, `No results for “${q}”`), h('small', null, 'Try a name, @handle, car or a word from a message.'))); return; }
    if (R.contacts.length) { sec('Contacts', R.contacts.length); R.contacts.forEach((p) => L.append(this.contactRow(p, q))); }
    if (R.convs.length) { sec('Groups', R.convs.length); R.convs.forEach((c) => L.append(this.convRow(c, q))); }
    if (R.messages.length) {
      sec('Messages', R.messages.length);
      for (const { c, m } of R.messages) L.append(h('button', { class: 'mx-row', onClick: () => { this.open(c.id); requestAnimationFrame(() => this.flash(m.id)); } },
        m.from === 'me' ? this.convAva(c, 44) : this.ava(m.from, 44),
        h('div', { class: 'mx-rt' }, h('b', null, this.C.title(c)), h('small', { class: 'mx-ell' }, m.from === 'me' ? 'You: ' : '', this.hl(m.text, q))), h('small', { class: 'mx-when' }, ago(m.time))));
    }
    if (R.people.length) { sec('More drivers', R.people.length); R.people.forEach((p) => L.append(this.contactRow(p, q, false))); }
  }

  // ---- middle: chat ---------------------------------------------------------------------------
  open(id) { this.cur = id; this.C.markRead(id); this.renderAll(); }
  renderChat() {
    const c = this.C.conv(this.cur), M = clear(this.mid);
    if (!c) { M.append(h('div', { class: 'mx-blank' }, icon('comment', 56), h('b', null, 'Select a conversation'), h('small', null, 'Or start a new one with the + button.'))); this.msgs = null; return; }
    this.root.style.setProperty('--mx-acc', c.color);
    const sub = c.type === 'dm' ? this.C.presence(c.members[0]) : `${c.members.length + 1} members${this.C.online(c) ? ' · active now' : ''}`;
    M.append(h('div', { class: 'mx-chathead' },
      this.convAva(c, 48),
      h('div', { class: 'mx-ct' }, h('b', null, this.C.title(c)), h('small', null, sub)),
      h('div', { class: 'mx-grow' }),
      iconButton('phone', () => this.call(c, false), { title: 'Call' }),
      iconButton('camera', () => this.call(c, true), { title: 'Video call' }),
      iconButton('plus', () => this.addPeople(c), { title: 'Add people' }),
      iconButton('info', () => { this.info = !this.info; this.root.classList.toggle('mx-noinfo', !this.info); }, { title: 'Conversation info', cls: this.info ? 'on' : '' })));
    if (c.request) {
      const p = this.C.person(c.members[0]);
      M.append(h('div', { class: 'mx-reqbar' }, h('div', null, h('b', null, `${p.name} wants to message you`), h('small', null, 'They won’t know you’ve seen it until you accept.')),
        h('div', { class: 'mx-reqact' },
          button('Accept', { small: true, onClick: () => { this.C.acceptRequest(c.id); this.toast(`${p.name} added to contacts`); this.open(c.id); } }),
          button('Delete', { variant: 'tonal', small: true, onClick: () => { this.C.remove(c.id); this.cur = this.C.inbox[0]?.id || null; this.renderAll(); } }),
          button('Block', { variant: 'tonal', small: true, onClick: () => { this.C.block(p.id); this.C.remove(c.id); this.cur = this.C.inbox[0]?.id || null; this.renderAll(); this.toast(`${p.name} blocked`); } }))));
    }
    this.msgs = h('div', { class: 'mx-msgs' });
    M.append(this.msgs, this.composer(c));
    this.renderMsgs(true);
  }
  renderMsgs(stick) {
    const c = this.C.conv(this.cur), box = this.msgs; if (!c || !box) return;
    const atBottom = stick || box.scrollHeight - box.scrollTop - box.clientHeight < 80;
    clear(box);
    const all = c.msgs, lastMine = [...all].reverse().find((m) => m.from === 'me');
    let prevT = 0;
    for (let i = 0; i < all.length; i++) {
      const m = all[i], next = all[i + 1], prev = all[i - 1];
      if (m.time - prevT > 3600000) box.append(h('div', { class: 'mx-day' }, dayLabel(m.time)));
      prevT = m.time;
      if (m.kind === 'system') { box.append(h('div', { class: 'mx-sys' }, m.text)); continue; }
      const mine = m.from === 'me';
      const first = !prev || prev.from !== m.from || m.time - prev.time > 300000 || prev.kind === 'system';
      const last = !next || next.from !== m.from || next.time - m.time > 300000 || next.kind === 'system';
      const row = h('div', { class: `mx-m ${mine ? 'out' : 'in'} ${first ? 'first' : ''} ${last ? 'last' : ''}`, dataset: { id: m.id } });
      if (!mine && c.type === 'group' && first) row.append(h('div', { class: 'mx-name' }, this.C.person(m.from).name.split(' ')[0]));
      const b = this.bubble(m, c);
      const av = h('div', { class: 'mx-mava' }, !mine && last ? this.ava(m.from, 36, false) : null);
      row.append(h('div', { class: 'mx-line' }, ...(mine ? [b] : [av, b])));
      if (m.react) row.append(h('div', { class: 'mx-react' }, m.react));
      if (last) {
        const lbl = mine ? (m === lastMine ? (c.seenBy >= m.time ? `Seen ${clock(c.seenBy)}` : `Sent ${clock(m.time)}`) : clock(m.time)) : clock(m.time);
        row.append(h('div', { class: 'mx-meta' }, lbl));
      }
      b.addEventListener('contextmenu', (e) => { e.preventDefault(); this.msgMenu(c, m, b); });
      let lp; b.addEventListener('pointerdown', () => { lp = setTimeout(() => this.msgMenu(c, m, b), 550); });
      b.addEventListener('pointerup', () => clearTimeout(lp)); b.addEventListener('pointerleave', () => clearTimeout(lp));
      b.addEventListener('dblclick', () => this.C.react(c.id, m.id, '❤️'));
      box.append(row);
    }
    const tp = this.C.typing[this.cur];
    if (tp) box.append(h('div', { class: 'mx-m in first last' }, h('div', { class: 'mx-line' }, h('div', { class: 'mx-mava' }, this.ava(tp, 36, false)), h('div', { class: 'mx-b typing' }, h('i'), h('i'), h('i')))));
    if (atBottom) requestAnimationFrame(() => (box.scrollTop = box.scrollHeight));
  }
  bubble(m) {
    const mine = m.from === 'me';
    const card = (ic, title, sub, cls = '') => h('div', { class: `mx-b card ${cls}` }, h('div', { class: 'mx-card-ic' }, icon(ic, 26)), h('div', { class: 'mx-card-body' }, h('b', null, title), h('small', null, sub)));
    switch (m.kind) {
      case 'photo': { const b = h('div', { class: 'mx-b photo' }, this.photo(m.photo)); b.addEventListener('click', () => this.viewPhoto(m)); return b; }
      case 'like': return h('div', { class: 'mx-b like' }, m.text);
      case 'location': return card('location', m.text, 'Shared location');
      case 'livery': { const b = card('palette', m.text, 'Livery · tap to open Paint', 'livery'); b.querySelector('.mx-card-ic').style.background = m.color || '#3a3d42'; b.addEventListener('click', () => OS.launch('paint')); return b; }
      case 'credits': return card('store', m.text, mine ? 'Sent from your balance' : 'Added to your balance', 'credits');
      case 'file': return card('folder', m.text, m.sub || 'File');
      default: return h('div', { class: 'mx-b' }, m.text);
    }
  }
  composer(c) {
    const inp = h('input', { class: 'mx-input', placeholder: c.request ? 'Accept the request to reply' : 'Message', disabled: !!c.request });
    const quickBtn = h('button', { class: 'mx-tool quick', title: `Send ${c.emoji}` });
    const upd = () => { clear(quickBtn); if (inp.value.trim()) quickBtn.append(icon('send', 24)); else quickBtn.append(h('span', { class: 'mx-emo' }, c.emoji)); quickBtn.classList.toggle('send', !!inp.value.trim()); };
    const send = () => { const v = inp.value.trim(); if (!v) return; this.C.send(c.id, v); inp.value = ''; upd(); };
    inp.addEventListener('input', upd);
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') send(); });
    quickBtn.addEventListener('click', () => { if (inp.value.trim()) return send(); if (!c.request) this.C.send(c.id, c.emoji, 'like'); });
    const emo = iconButton('heart', null, { title: 'Emoji', cls: 'mx-tool' });
    emo.addEventListener('click', () => {
      const pop = h('div', { class: 'mx-emoji' }, ...PICKER.map((e) => h('button', { onClick: () => { inp.value += e; upd(); inp.focus(); } }, e)));
      this.sheetClose = OS.ui.sheet('Emoji', pop);
    });
    upd();
    const dis = c.request ? { disabled: true } : {};
    return h('div', { class: 'mx-compose' },
      h('button', { class: 'mx-tool', title: 'Photo', ...dis, onClick: () => this.galleryPick(c) }, icon('image', 24)),
      h('button', { class: 'mx-tool', title: 'More', ...dis, onClick: (e) => this.moreMenu(c, e.currentTarget) }, icon('plus', 24)),
      h('div', { class: 'mx-field' }, inp, emo), quickBtn);
  }
  flash(id) { const el = this.msgs?.querySelector(`[data-id="${id}"] .mx-b`); if (el) { el.scrollIntoView({ block: 'center' }); el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 1600); } }

  // ---- right: info ----------------------------------------------------------------------------
  renderRight() {
    const c = this.C.conv(this.cur), R = clear(this.right), C = this.C;
    if (!c) return;
    const isDm = c.type === 'dm', p = isDm && C.person(c.members[0]);
    R.append(h('div', { class: 'mx-info-top' }, this.convAva(c, 104),
      h('b', null, C.title(c)), h('small', null, isDm ? C.presence(p.id) : C.online(c) ? 'Active now' : `${c.members.length + 1} members`),
      isDm ? h('small', { class: 'mx-dim' }, `@${p.handle} · ${p.bio || ''}${p.car ? ' · ' + p.car : ''}`) : null));
    R.append(h('div', { class: 'mx-btns' }, button(isDm ? 'Call' : 'Call group', { variant: 'tonal', icon: 'phone', small: true, onClick: () => this.call(c, false) }), button('Video', { variant: 'tonal', icon: 'camera', small: true, onClick: () => this.call(c, true) })));
    const opt = (label, trailing, onClick) => h('button', { class: 'mx-opt', onClick }, h('span', null, label), trailing);
    const opts = h('div', { class: 'mx-opts' },
      opt('Chat colour', h('div', { class: 'mx-swatches' }, ...COLORS.map((col) => h('i', { class: col === c.color ? 'on' : '', style: { background: col }, onClick: (e) => { e.stopPropagation(); C.update(c.id, { color: col }); this.renderChat(); this.renderRight(); } }))), null),
      opt('Quick reaction', h('div', { class: 'mx-quicks' }, ...QUICK.map((e) => h('i', { class: e === c.emoji ? 'on' : '', onClick: (ev) => { ev.stopPropagation(); C.update(c.id, { emoji: e }); this.renderChat(); this.renderRight(); } }, e))), null),
      opt(c.muted ? 'Unmute notifications' : 'Mute notifications', icon(c.muted ? 'bell' : 'bellOff', 22), () => { C.update(c.id, { muted: !c.muted }); this.renderRight(); this.toast(c.muted ? 'Notifications muted' : 'Notifications on'); }),
      isDm ? opt(C.isContact(p.id) ? (C.favorites.includes(p.id) ? 'Remove from favourites' : 'Add to favourites') : 'Add to contacts', icon(C.isContact(p.id) ? (C.favorites.includes(p.id) ? 'starFill' : 'star') : 'plus', 22), () => { C.isContact(p.id) ? C.toggleFavorite(p.id) : C.addContact(p.id); this.renderRight(); this.renderLeft(); }) : null);
    R.append(opts);
    const photos = c.msgs.filter((m) => m.kind === 'photo');
    R.append(h('div', { class: 'mx-sh' }, icon('image', 20), `Shared photos · ${photos.length}`),
      photos.length ? h('div', { class: 'mx-photos' }, ...photos.slice(-9).reverse().map((m) => h('button', { class: 'mx-ph', onClick: () => this.viewPhoto(m) }, this.photo(m.photo)))) : h('small', { class: 'mx-dim mx-pad' }, 'No photos yet — share one with the photo button.'));
    if (!isDm) R.append(h('div', { class: 'mx-sh' }, icon('users', 20), `Members · ${c.members.length + 1}`),
      h('div', { class: 'mx-members' }, ...c.members.map((id) => { const q = C.person(id); return h('button', { class: 'mx-mem', onClick: () => this.open(C.dmWith(id).id) }, this.ava(id, 36), h('span', null, q.name), h('small', null, q.online ? 'Active' : ago(q.lastSeen))); }),
        h('div', { class: 'mx-mem' }, this.ava('me', 36, false), h('span', null, 'You'), h('small', null, 'Admin'))));
    R.append(h('div', { class: 'mx-grow' }), h('div', { class: 'mx-danger' },
      isDm ? button(C.blocked.includes(p.id) ? `Unblock ${p.name.split(' ')[0]}` : `Block ${p.name.split(' ')[0]}`, { variant: 'text', small: true, onClick: () => { C.block(p.id, !C.blocked.includes(p.id)); this.toast(C.blocked.includes(p.id) ? `${p.name} blocked` : `${p.name} unblocked`); this.renderAll(); } })
        : button('Leave group', { variant: 'text', small: true, onClick: async () => { if (await OS.ui.confirm('Leave this group?', 'You will stop getting its messages.', 'Leave', true)) { C.remove(c.id); this.cur = C.inbox[0]?.id || null; this.renderAll(); } } }),
      button('Delete chat', { variant: 'text', small: true, onClick: () => this.deleteConv(c) })));
  }

  // ---- menus & sheets -------------------------------------------------------------------------
  msgMenu(c, m, b) {
    const list = [{ label: 'React', icon: 'heart', onClick: () => this.reactSheet(c, m) }];
    if (m.kind === 'text') list.push({ label: 'Copy', icon: 'copy', onClick: () => { navigator.clipboard?.writeText(m.text).catch(() => {}); this.toast('Copied'); } });
    if (m.from === 'me') list.push({ label: 'Unsend', icon: 'trash', danger: true, onClick: () => this.C.removeMsg(c.id, m.id) });
    OS.ui.menu(b, list);
  }
  reactSheet(c, m) {
    let close;
    const row = h('div', { class: 'mx-reacts' }, ...REACT.map((e) => h('button', { class: m.react === e ? 'on' : '', onClick: () => { this.C.react(c.id, m.id, e); close?.(); } }, e)));
    close = OS.ui.sheet('React', row);
  }
  convMenu(c, anchor) {
    OS.ui.menu(anchor, [
      { label: c.muted ? 'Unmute' : 'Mute', icon: c.muted ? 'bell' : 'bellOff', onClick: () => this.C.update(c.id, { muted: !c.muted }) },
      { label: 'Mark as read', icon: 'check', onClick: () => this.C.markRead(c.id) },
      { label: 'Delete conversation', icon: 'trash', danger: true, onClick: () => this.deleteConv(c) },
    ]);
  }
  contactMenu(p, anchor) {
    OS.ui.menu(anchor, [
      { label: 'Message', icon: 'comment', onClick: () => this.open(this.C.dmWith(p.id).id) },
      { label: 'Call', icon: 'phone', onClick: () => this.call(this.C.dmWith(p.id), false) },
      { label: this.C.favorites.includes(p.id) ? 'Remove from favourites' : 'Add to favourites', icon: 'star', onClick: () => { this.C.toggleFavorite(p.id); this.renderLeft(); } },
      { label: 'Remove contact', icon: 'trash', danger: true, onClick: () => { this.C.removeContact(p.id); this.renderLeft(); this.toast(`${p.name} removed`); } },
    ]);
  }
  async deleteConv(c) {
    if (!(await OS.ui.confirm('Delete conversation?', 'This removes the chat history from this vehicle.', 'Delete', true))) return;
    this.C.remove(c.id); if (this.cur === c.id) this.cur = this.C.inbox[0]?.id || null; this.renderAll();
  }
  moreMenu(c, anchor) {
    OS.ui.menu(anchor, [
      { label: 'Share location', icon: 'location', onClick: () => this.C.send(c.id, 'Paddock · Gate 3, Canyon Circuit', 'location') },
      { label: 'Share my livery', icon: 'palette', onClick: () => { const pt = OS.services.vehicle.paint; this.C.send(c.id, `My livery · ${pt.body?.color?.toUpperCase() || ''} ${pt.body?.finish || ''}`.trim(), 'livery', { color: pt.body?.color }); } },
      { label: 'Send credits', icon: 'store', onClick: () => this.sendCredits(c) },
      { label: 'Attach a file', icon: 'folder', onClick: () => this.attach(c) },
    ]);
  }
  attach(c) {
    let close;
    const body = h('div', { class: 'mx-sheetlist' }, ...FILES.map(([n, sub]) => h('button', { onClick: () => { close?.(); this.C.send(c.id, n, 'file', { sub }); } }, icon('folder', 24), h('div', null, h('b', null, n), h('small', null, sub)))));
    close = OS.ui.sheet('Attach a file', body);
  }
  galleryPick(c) {
    let close;
    const items = this.G.list('all').slice(0, 18);
    const body = h('div', { class: 'mx-gallery' }, ...items.map((p) => h('button', { class: 'mx-ph', onClick: () => { close?.(); this.C.send(c.id, 'Photo', 'photo', { photo: p.id }); } }, this.photo(p.id))));
    close = OS.ui.sheet('Choose a photo', body);
  }
  viewPhoto(m) {
    const o = h('div', { class: 'mx-viewer' }, this.photo(m.photo, false),
      h('div', { class: 'mx-vmeta' }, this.ava(m.from, 40, false), h('b', null, this.C.person(m.from).name), h('small', null, clock(m.time))),
      iconButton('close', () => o.remove(), { cls: 'mx-vclose' }));
    o.addEventListener('click', (e) => { if (e.target === o) o.remove(); });
    this.root.append(o);
  }
  async sendCredits(c) {
    const M = OS.services.market;
    const amt = h('input', { class: 'field', type: 'number', value: 100, min: 1 });
    const v = await OS.ui.dialog({ title: `Send credits to ${this.C.title(c)}`, body: h('div', { class: 'mx-credits' }, h('small', null, `Balance ${cr(M.credits)}`), amt),
      actions: [{ label: 'Cancel', value: null }, { label: 'Send', value: 'ok', variant: 'filled' }] });
    if (v !== 'ok') return;
    const n = Math.max(1, Math.round(+amt.value || 0));
    if (!M.transfer?.(n, `Sent to ${this.C.title(c)}`)) { this.toast('Not enough credits'); return; }
    this.C.send(c.id, cr(n), 'credits');
  }
  newMessage() {
    const sel = new Set();
    let close;
    const q = h('input', { class: 'field', placeholder: 'Search contacts' });
    const name = h('input', { class: 'field', placeholder: 'Group name (optional)' });
    const chips = h('div', { class: 'mx-chips' }), res = h('div', { class: 'mx-newlist' });
    const go = button('Start chat', { onClick: () => { if (!sel.size) return; const c = this.C.createGroup([...sel], name.value.trim()); close?.(); this.tab = 'chats'; this.tabs.set('chats'); this.open(c.id); } });
    const draw = () => {
      clear(chips).append(...[...sel].map((id) => h('button', { class: 'mx-chip', onClick: () => { sel.delete(id); draw(); } }, this.C.person(id).name, icon('close', 16))));
      clear(res);
      const s = q.value.trim().toLowerCase();
      for (const p of this.C.contactList.filter((p) => !s || p.name.toLowerCase().includes(s) || p.handle.toLowerCase().includes(s))) {
        res.append(h('button', { class: `mx-row ${sel.has(p.id) ? 'on' : ''}`, onClick: () => { sel.has(p.id) ? sel.delete(p.id) : sel.add(p.id); draw(); } }, this.ava(p.id, 44),
          h('div', { class: 'mx-rt' }, h('b', null, p.name), h('small', null, `@${p.handle}`)), h('i', { class: 'mx-check' }, sel.has(p.id) ? icon('check', 20) : null)));
      }
      name.style.display = sel.size > 1 ? '' : 'none';
      go.disabled = !sel.size; go.querySelector('span').textContent = sel.size > 1 ? `Create group (${sel.size + 1})` : 'Start chat';
    };
    q.addEventListener('input', draw);
    close = OS.ui.sheet('New message', h('div', { class: 'mx-new' }, q, chips, name, res, go));
    draw();
  }
  addPeople(c) {
    let close;
    const res = h('div', { class: 'mx-newlist' }, ...this.C.contactList.filter((p) => !c.members.includes(p.id)).map((p) => h('button', { class: 'mx-row', onClick: () => {
      close?.();
      if (c.type === 'dm') this.open(this.C.createGroup([...c.members, p.id], '').id);
      else { this.C.addMember(c.id, p.id); this.open(c.id); }
    } }, this.ava(p.id, 44), h('div', { class: 'mx-rt' }, h('b', null, p.name), h('small', null, `@${p.handle}`)))));
    close = OS.ui.sheet('Add people', h('div', { class: 'mx-new' }, res));
  }
  findPeople() {
    const q = h('input', { class: 'field', placeholder: 'Search all drivers by name or @handle' }), res = h('div', { class: 'mx-newlist' });
    const draw = () => { clear(res); const s = q.value.trim().toLowerCase(); for (const p of this.C.directory.filter((p) => !s || p.name.toLowerCase().includes(s) || p.handle.toLowerCase().includes(s))) res.append(this.contactRow(p, s, false)); };
    q.addEventListener('input', draw); draw();
    OS.ui.sheet('Find drivers', h('div', { class: 'mx-new' }, q, res));
  }
  /** Simulated voice / video call overlay. */
  call(c, video) {
    const ppl = c.members.slice(0, 4), t0 = Date.now();
    let connected = false, muted = false, cam = video, start = 0;
    const status = h('small', null, 'Calling…');
    const stage = h('div', { class: 'mx-call-stage' });
    const draw = () => {
      clear(stage);
      if (connected) {
        for (const id of ppl) stage.append(h('div', { class: 'mx-tile' }, avatar(this.C.person(id).name, 120), h('span', null, this.C.person(id).name)));
        stage.append(h('div', { class: 'mx-tile self' }, avatar(OS.settings.get('driverName') || 'You', 120), h('span', null, cam ? 'You' : 'You · camera off')));
      } else stage.append(h('div', { class: 'mx-ring' }, ...ppl.map((id) => avatar(this.C.person(id).name, 120))));
    };
    const bm = h('button', { class: 'mx-cbtn', onClick: () => { muted = !muted; clear(bm).append(icon(muted ? 'micOff' : 'mic', 30)); bm.classList.toggle('on', muted); } }, icon('mic', 30));
    const bv = h('button', { class: `mx-cbtn ${cam ? '' : 'on'}`, onClick: () => { cam = !cam; bv.classList.toggle('on', !cam); draw(); } }, icon('camera', 30));
    const be = h('button', { class: 'mx-cbtn end', onClick: () => end() }, icon('phone', 30));
    const o = h('div', { class: 'mx-call' }, h('div', { class: 'mx-call-head' }, h('b', null, this.C.title(c)), status), stage, h('div', { class: 'mx-call-ctl' }, bm, bv, be));
    const iv = setInterval(() => {
      if (!connected && Date.now() - t0 > 2600) { connected = true; start = Date.now(); draw(); }
      if (connected) { const s = Math.round((Date.now() - start) / 1000); status.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} · ${ppl.length + 1} in call`; stage.querySelectorAll('.mx-tile:not(.self)').forEach((t, i) => t.classList.toggle('talk', Math.sin(Date.now() / 700 + i * 2) > 0.6)); }
    }, 250);
    const end = () => {
      clearInterval(iv); o.classList.add('out'); setTimeout(() => o.remove(), 250);
      if (connected) { const s = Math.round((Date.now() - start) / 1000); this.C.system(c.id, `${video ? 'Video call' : 'Call'} ended · ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`); }
    };
    o._close = end;
    draw(); this.root.append(o);
  }
}
const dayLabel = (t) => { const d = new Date(t), n = new Date(); return d.toDateString() === n.toDateString() ? `Today ${clock(t)}` : `${d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })} ${clock(t)}`; };
