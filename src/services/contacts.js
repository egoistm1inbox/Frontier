// Contacts & Messages service: people directory, presence, conversations (DMs + groups), message requests,
// read receipts, typing indicators and simulated replies. In the C++ build this wraps the platform's social
// backend (friends list + chat channels); the browser build simulates the other drivers locally.
// Events on OS.bus: msg:change · msg:message {conv, msg} · msg:typing (convId) · msg:presence
import { OS } from '../os/system.js';

const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const rndi = (a, b) => Math.floor(a + Math.random() * (b - a + 1));

/* ------------------------------- directory ------------------------------- */
// Everyone known to the social backend: [name, handle, role, car]
const PEOPLE = [
  ['Madison Jones', 'madjones', 'Team Alpha · Driver', 'Kite EV'], ['Miguel Cohen', 'mcohen', 'Pit engineer', 'Strada V12'],
  ['Lea Nor', 'lea.nor', 'Drift crew', 'Vanta RS'], ['Jordan Smith', 'jsmith', 'Rookie', 'Brute 4x4'], ['Jared Ellis', 'jellis', 'Team Alpha · Lead', 'GT-R Phantom'],
  ['Lina Ashma', 'lina_a', 'Livery artist', 'Halo LM'], ['Tina Alvarez', 'tina.alv', 'Squad 2', 'Kite EV'], ['Jane Porter', 'janep', 'Spectator', 'Vanta RS'],
  ['Jenna Brooks', 'jbrooks', 'Streamer', 'Strada V12'], ['Kaida Reyes', 'Kaida_R', 'Team Alpha · Driver', 'Vanta RS'], ['Viktor Volkov', 'Vortex', 'Team Alpha · Lead', 'GT-R Phantom'],
  ['Nia Jarvis', 'Nightjar', 'Team Alpha · Driver', 'Halo LM'], ['Sofia Ferrante', 'Saffron', 'Squad 2', 'Strada V12'], ['Ravi Mehta', 'Rook', 'Squad 2', 'Brute 4x4'],
  ['Mira Gage', 'Mirage', 'Squad 2', 'Kite EV'], ['Ben Lister', 'Blitz', 'Squad 2', 'Vanta RS'], ['Hal Cyon', 'Halcyon', 'Engineer', 'Strada V12'],
  ['Elena Koh', 'Echo-7', 'Paddock regular', 'Kite EV'], ['Juno Park', 'Juno', 'Time attack', 'Halo LM'], ['Sam Pecter', 'Specter', 'Elimination main', 'GT-R Phantom'],
  ['Nova Lind', 'Nova', 'Drift battle', 'Vanta RS'], ['Ivan Clad', 'Ironclad', 'Endurance', 'Brute 4x4'], ['Zeph Moreau', 'Zephyr', 'Paddock regular', 'Kite EV'],
  ['Kes Trel', 'Kestrel', 'Rally', 'Brute 4x4'], ['Dario King', 'Drift_King', 'Drift battle', 'Strada V12'], ['Ava Hunter', 'Apex.Hunter', 'Ranked #12', 'GT-R Phantom'],
  ['Theo Twin', 'Torque_Twin', 'Tuner', 'Strada V12'], ['Grace Whitfield', 'gwhit', 'Race Control', 'Halo LM'], ['Omar Haddad', 'ohaddad', 'Hardware tester', 'Kite EV'],
  ['Priya Nair', 'pnair', 'Track designer', 'Halo LM'], ['Leo Martins', 'leom', 'Rookie', 'Vanta RS'], ['Chloe Dubois', 'chlo', 'Livery artist', 'Kite EV'],
];
const CONTACT_IDS = ['madjones', 'mcohen', 'lea.nor', 'jsmith', 'jellis', 'lina_a', 'tina.alv', 'Kaida_R', 'Vortex', 'Nightjar', 'Saffron', 'Rook', 'Mirage', 'Halcyon', 'Juno', 'gwhit', 'pnair', 'chlo', 'ohaddad'];

const LINES = {
  any: ['On my way to the paddock 🏁', 'Did you see the new livery drop?', 'GG last night, that final sector was insane', 'Running Canyon Circuit later, you in?', 'My tyres were cooked after 6 laps 😅',
    'Send me your diff settings?', 'Grid is filling up, join whenever', 'Who is hosting tonight?', 'That drift on the hairpin 🔥', 'Picked up the Monza livery, looks unreal', 'brb grabbing food', 'haha yes', 'Copy that 👍',
    'Need one more for Team Pursuit', 'New personal best on Lane Rush!', 'Can you check the pit strategy doc?', 'Have you read the new Apex Weekly issue?'],
  reply: ['Sounds good!', 'haha 😂', 'Bet, see you there', 'On it', 'Wait really?', 'Love that', 'Give me 5 min', 'Sending the setup now', 'Let’s goooo', 'Nice 👌', 'I can’t tonight, tomorrow?', 'Agreed', 'Ok I’m on the grid'],
  question: ['Yeah! What time works for you?', 'Which track?', 'Soft or medium compound?', 'Same team as last time?'],
};
const GROUPS = [
  { name: 'Garage 7', members: ['tina.alv', 'madjones'], color: '#3e91ff', emoji: '👍', seed: [
    ['tina.alv', 'Hey, can we book the simulator today?', -86], ['tina.alv', 'Dropping the cars off at the garage before my night shift. I can’t do the late stint again, wanna swap with me? Could you come by?', -84],
    ['me', 'Picking up the new livery with half the credits I have', -78], ['me', 'Been ready for the endurance all night. I’ll buzz you in, just let me know when you’re outside the garage', -77],
    ['madjones', 'Too many cones on that track, too many corners in the green sector. Pit crew ain’t around enough 😤', -40],
    ['me', 'It’s good times, the wash bay at the paddock is so good we’ll both be shining 😄', -31], ['tina.alv', 'Up for dinner tonight after quali?', -20]] },
  { name: 'Pit Crew', members: ['jsmith', 'ohaddad'], color: '#3ddc84', emoji: '🔧', seed: [['ohaddad', 'New brake ducts are on the test rig', -300], ['jsmith', 'Check this shot from quali 📸', -20]] },
  { name: 'Sunday Brunch', members: ['jbrooks', 'janep', 'lina_a'], color: '#ffd23f', emoji: '🥞', seed: [['lina_a', 'Brunch at the paddock café?', -120], ['jbrooks', 'So excited to see everyone!', -20]] },
  { name: 'Team Alpha', members: ['Vortex', 'Kaida_R', 'Nightjar'], color: '#ff3b4e', emoji: '🏁', seed: [['Vortex', 'Strategy meeting before the Canyon race', -400], ['Nightjar', 'I’ll take the inside line at T1', -90], ['Kaida_R', 'Copy. Box on lap 12', -50]] },
];
const DMS = [
  ['madjones', [['madjones', 'What time was our meeting with Race Control?', -20]]],
  ['mcohen', [['mcohen', 'Hey! Was great seeing the new brake setup', -20], ['me', 'Thanks! The pads are holding up great', -18]]],
  ['lea.nor', [['lea.nor', 'Did Sarah ever reach out about the drift event?', -20]]],
  ['jsmith', [['jsmith', 'Sent you my ghost lap, try to beat it', -20]]],
  ['jellis', [['jellis', 'First to do it 🏆', -20]]],
  ['lina_a', [['lina_a', 'What time does your livery stream start?', -20]]],
  ['Saffron', [['Saffron', 'Anyone running soft compound?', -260]]],
  ['pnair', [['pnair', 'New track layout draft is ready 👀', -600]]],
];
const REQUESTS = [['janep', 'Hi! Loved your run on Apex Ring, can I add you?'], ['jbrooks', 'Want to join my stream tonight?']];
const ME = { id: 'me', name: 'You', handle: 'you' };
export const PHOTOS = ['b01', 'b02', 'b03', 'b04', 'b05', 'b06', 'b07', 'b08'];
const STATE_V = 4;

export class ContactsService {
  constructor() {
    this.people = new Map(PEOPLE.map(([name, handle, bio, car]) => [handle, { id: handle, name, handle, bio, car, level: 8 + (handle.length * 7) % 60, online: Math.random() < 0.55, lastSeen: Date.now() - rndi(2, 600) * 60000 }]));
    const st = OS.storage.get('msg.state', null);
    if (st && st.v === STATE_V) Object.assign(this, { contacts: st.contacts, convs: st.convs, blocked: st.blocked || [], favorites: st.favorites || [] });
    else this._seed();
    this.typing = {};                 // convId -> personId
    this._next = Date.now() + rndi(60, 120) * 1000;
    setInterval(() => this._ambient(), 1000);
    setInterval(() => { for (const p of this.people.values()) if (Math.random() < 0.04) { p.online = !p.online; if (!p.online) p.lastSeen = Date.now(); } OS.bus.emit('msg:presence'); }, 15000);
  }
  _emit() { OS.bus.emit('msg:change'); }
  _seed() {
    const now = Date.now(), m = (from, text, mins, extra = {}) => ({ id: uid(), from, text, kind: 'text', time: now + mins * 60000, ...extra });
    this.contacts = [...CONTACT_IDS]; this.blocked = []; this.favorites = ['Vortex', 'madjones'];
    this.convs = [];
    for (const g of GROUPS) {
      const msgs = g.seed.map(([f, t, mins]) => m(f, t, mins));
      if (g.name === 'Garage 7') for (let i = 0; i < 8; i++) msgs.push(m(i % 2 ? 'tina.alv' : i % 3 ? 'madjones' : 'me', 'Photo', -1500 + i * 3, { kind: 'photo', photo: PHOTOS[i % PHOTOS.length] }));
      if (g.name === 'Pit Crew') msgs.push(m('jsmith', 'Photo', -19, { kind: 'photo', photo: 'b06' }));
      msgs.sort((a, b) => a.time - b.time);
      this.convs.push({ id: uid(), type: 'group', name: g.name, members: g.members, color: g.color, emoji: g.emoji, msgs, readAt: g.name === 'Pit Crew' ? now - 60 * 60000 : now, seenBy: now - 25 * 60000, muted: false });
    }
    for (const [pid, seed] of DMS) this.convs.push({ id: uid(), type: 'dm', members: [pid], color: '#3e91ff', emoji: '👍', msgs: seed.map(([f, t, mins]) => m(f, t, mins)), readAt: pid === 'jellis' || pid === 'lina_a' ? now - 3600000 : now, seenBy: now - 10 * 60000, muted: false });
    for (const [pid, text] of REQUESTS) this.convs.push({ id: uid(), type: 'dm', request: true, members: [pid], color: '#3e91ff', emoji: '👍', msgs: [m(pid, text, -rndi(30, 300))], readAt: 0, seenBy: 0 });
    this.save();
  }
  save() {
    for (const c of this.convs) if (c.msgs.length > 250) c.msgs = c.msgs.slice(-250);
    OS.storage.set('msg.state', { v: STATE_V, contacts: this.contacts, convs: this.convs, blocked: this.blocked, favorites: this.favorites });
  }

  /* ---- people ---- */
  person(id) { return id === 'me' ? ME : this.people.get(id) || { id, name: id, handle: id, bio: '', online: false, lastSeen: 0 }; }
  isContact(id) { return this.contacts.includes(id); }
  get contactList() { return this.contacts.map((id) => this.person(id)).sort((a, b) => a.name.localeCompare(b.name)); }
  get directory() { return [...this.people.values()]; }
  addContact(id) { if (!this.contacts.includes(id)) { this.contacts.push(id); this.save(); this._emit(); } }
  removeContact(id) { this.contacts = this.contacts.filter((x) => x !== id); this.favorites = this.favorites.filter((x) => x !== id); this.save(); this._emit(); }
  toggleFavorite(id) { this.favorites = this.favorites.includes(id) ? this.favorites.filter((x) => x !== id) : [...this.favorites, id]; this.save(); this._emit(); }
  block(id, v = true) { this.blocked = v ? [...new Set([...this.blocked, id])] : this.blocked.filter((x) => x !== id); this.save(); this._emit(); }
  presence(id) { const p = this.person(id); return p.online ? 'Active now' : `Active ${ago(p.lastSeen)} ago`; }

  /* ---- conversations ---- */
  conv(id) { return this.convs.find((c) => c.id === id); }
  title(c) { return c.name || c.members.map((id) => this.person(id).name).join(', '); }
  last(c) { return c.msgs[c.msgs.length - 1]; }
  unread(c) { return c.msgs.filter((m) => m.from !== 'me' && m.time > c.readAt).length; }
  online(c) { return c.members.some((id) => this.person(id).online); }
  get inbox() { return this.convs.filter((c) => !c.request && !c.members.every((id) => this.blocked.includes(id))).sort((a, b) => (this.last(b)?.time || 0) - (this.last(a)?.time || 0)); }
  get requests() { return this.convs.filter((c) => c.request); }
  get totalUnread() { return this.inbox.filter((c) => !c.muted).reduce((n, c) => n + this.unread(c), 0); }
  dmWith(pid, create = true) {
    let c = this.convs.find((x) => x.type === 'dm' && x.members.length === 1 && x.members[0] === pid);
    if (!c && create) { c = { id: uid(), type: 'dm', members: [pid], color: '#3e91ff', emoji: '👍', msgs: [], readAt: Date.now(), seenBy: 0 }; this.convs.push(c); this.save(); this._emit(); }
    return c;
  }
  createGroup(members, name) {
    if (members.length === 1) return this.dmWith(members[0]);
    const c = { id: uid(), type: 'group', name: name || '', members, color: '#3e91ff', emoji: '👍', msgs: [{ id: uid(), from: 'system', kind: 'system', text: 'You created the group', time: Date.now() }], readAt: Date.now(), seenBy: 0 };
    this.convs.push(c); this.save(); this._emit(); return c;
  }
  addMember(cid, pid) { const c = this.conv(cid); if (!c || c.members.includes(pid)) return; c.members.push(pid); c.msgs.push({ id: uid(), from: 'system', kind: 'system', text: `You added ${this.person(pid).name}`, time: Date.now() }); this.save(); this._emit(); }
  update(id, patch) { Object.assign(this.conv(id), patch); this.save(); this._emit(); }
  remove(id) { this.convs = this.convs.filter((c) => c.id !== id); this.save(); this._emit(); }
  removeMsg(cid, mid) { const c = this.conv(cid); if (!c) return; c.msgs = c.msgs.filter((m) => m.id !== mid); this.save(); this._emit(); }
  system(cid, text) { const c = this.conv(cid); if (!c) return; c.msgs.push({ id: uid(), from: 'system', kind: 'system', text, time: Date.now() }); this.save(); this._emit(); }
  acceptRequest(id) { const c = this.conv(id); c.request = false; c.members.forEach((p) => this.addContact(p)); this.save(); this._emit(); }
  markRead(id) { const c = this.conv(id); if (c && this.unread(c)) { c.readAt = Date.now(); this.save(); this._emit(); } }
  react(cid, mid, emoji) { const m = this.conv(cid)?.msgs.find((x) => x.id === mid); if (!m) return; m.react = m.react === emoji ? null : emoji; this.save(); this._emit(); }

  /** Send a message. kind: text | photo | like | location | livery | credits | file */
  send(cid, text, kind = 'text', extra = {}) {
    const c = this.conv(cid); if (!c) return null;
    const msg = { id: uid(), from: 'me', text, kind, time: Date.now(), ...extra };
    c.msgs.push(msg); c.readAt = Date.now(); this.save();
    OS.bus.emit('msg:message', { conv: c, msg }); this._emit();
    // simulated read + reply
    const who = pick(c.members.filter((id) => !this.blocked.includes(id)));
    if (!who || c.request) return msg;
    const p = this.person(who);
    const seenIn = p.online ? rndi(1500, 4000) : rndi(6000, 15000);
    setTimeout(() => { c.seenBy = Date.now(); this.save(); this._emit(); }, seenIn);
    if (Math.random() < 0.85) {
      setTimeout(() => { this.typing[cid] = who; OS.bus.emit('msg:typing', cid); }, seenIn + 600);
      setTimeout(() => { delete this.typing[cid]; this.receive(c, who, kind === 'credits' ? pick(['Thank you!! 🙏', 'You’re a legend', 'Got it, cheers']) : /\?$/.test(text) ? pick(LINES.question) : pick(LINES.reply)); }, seenIn + rndi(2200, 4200));
    }
    return msg;
  }
  receive(c, from, text, kind = 'text', extra = {}) {
    const msg = { id: uid(), from, text, kind, time: Date.now(), ...extra };
    c.msgs.push(msg); this.save();
    OS.bus.emit('msg:message', { conv: c, msg }); OS.bus.emit('msg:typing', c.id); this._emit();
    // notify unless the chat is on screen or muted
    const fg = OS.wm?.fg === 'messaging' && OS.wm.running?.get('messaging')?.app?.cur === c.id;
    if (!fg && !c.muted && !this.blocked.includes(from)) {
      const who = this.person(from).name;
      OS.notifications?.post({ app: 'messaging', title: c.type === 'group' ? `${who} · ${this.title(c)}` : who, text: kind === 'photo' ? 'Sent a photo' : text, action: { app: 'messaging', intent: { conv: c.id } } });
    }
    return msg;
  }
  _ambient() {
    if (Date.now() < this._next) return;
    this._next = Date.now() + rndi(120, 240) * 1000;
    const pool = this.inbox.filter((c) => !c.members.every((id) => this.blocked.includes(id)));
    const c = pick(pool); if (!c) return;
    const who = pick(c.members);
    this.typing[c.id] = who; OS.bus.emit('msg:typing', c.id);
    setTimeout(() => { delete this.typing[c.id]; if (Math.random() < 0.12) this.receive(c, who, 'Photo', 'photo', { photo: pick(PHOTOS) }); else this.receive(c, who, pick(LINES.any)); }, rndi(1800, 3500));
  }

  /** Unified search over contacts, directory, group titles and message text. */
  search(q) {
    q = q.trim().toLowerCase(); if (!q) return { contacts: [], people: [], convs: [], messages: [] };
    const hit = (s) => (s || '').toLowerCase().includes(q);
    const contacts = this.contactList.filter((p) => hit(p.name) || hit(p.handle) || hit(p.bio) || hit(p.car));
    const people = this.directory.filter((p) => !this.isContact(p.id) && (hit(p.name) || hit(p.handle)));
    const convs = this.inbox.filter((c) => c.type === 'group' && hit(this.title(c)));
    const messages = [];
    for (const c of this.inbox) for (const m of c.msgs) if (m.kind === 'text' && hit(m.text)) messages.push({ c, m });
    messages.sort((a, b) => b.m.time - a.m.time);
    return { contacts, people, convs, messages: messages.slice(0, 30) };
  }
}
export function ago(t) { const s = Math.max(1, (Date.now() - t) / 1000); return s < 60 ? `${Math.round(s)}s` : s < 3600 ? `${Math.round(s / 60)}m` : s < 86400 ? `${Math.round(s / 3600)}h` : `${Math.round(s / 86400)}d`; }
export function clock(t) { const d = new Date(t); return OS.settings?.get('clock24') !== false ? `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` : `${d.getHours() % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')}${d.getHours() >= 12 ? 'pm' : 'am'}`; }
