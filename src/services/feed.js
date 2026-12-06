// Feed service: posts, likes, comments, follows. New posts stream in over time.
import { OS } from '../os/system.js';
import { PLAYERS, pick } from './people.js';
import { DEFAULT_CONFIG, deepMerge, PRESETS } from './vehicle.js';

const TEXTS = [
  'Finally broke 1:02 on Metro Circuit. The trick is braking way earlier into T4 and rotating on the throttle.',
  'Anyone else running semi-slicks on Highland Pass? Night and day difference over street tyres.',
  'Squad night tonight 20:00 SAST. Bring your best AWD builds 🏁',
  'Hot take: manual gearbox is worth +0.3s per lap once you learn the short-shift into the chicane.',
  'New paint just dropped. Pearl white with orange calipers, the classic.',
  'Desert Run sunset hits different. Took the long way home.',
  'GG to everyone in that last lobby, cleanest race I have had in weeks.',
  'PSA: drop rear ARB two clicks if you are getting snap oversteer on corner exit.',
  'Rally setup with 55mm ride height is criminally underrated on Coastal Sprint.',
  'Who wants to run Team Battle? Need two more.',
];
const COMMENTS = ['This is the way.', 'Saving this setup!', 'Clean 🔥', 'What tyre pressures?', 'Need a tutorial on this', 'GG!', 'Insane lap', 'That colour though', 'Running this tonight', 'Lol same', 'Respect.', 'Teach me your ways'];
const PALETTES = [['#3e91ff', '#8f7cff'], ['#3fc8ff', '#34c77b'], ['#a46bff', '#ff5c8a'], ['#1fbfb8', '#3e91ff'], ['#3fa9ff', '#1a2b6b'], ['#c6f432', '#3cf5a6']];
let pid = Date.now() % 1e9;

export class FeedService {
  constructor() {
    const st = OS.storage.get('feed', null);
    this.posts = st?.posts || this._seed();
    this.following = new Set(st?.following || PLAYERS.filter((p) => p.squad).map((p) => p.id));
    this.pending = [];
    this.profile = st?.profile || { bio: 'Weekend racer. AWD everything.', wins: 14, podiums: 41, races: 212 };
    this._schedule();
    OS.bus.on('match:results', (r) => this._resultPost(r));
  }
  _save() { OS.storage.set('feed', { posts: this.posts.slice(0, 120), following: [...this.following], profile: this.profile }); }
  _seed() {
    const now = Date.now(), posts = [];
    const mk = (i, data) => posts.push({ id: 'p' + (pid++), ts: now - i * 1000 * 60 * (17 + i * 9), likes: 12 + Math.floor(Math.random() * 900), liked: false, saved: false, comments: this._fakeComments(Math.floor(Math.random() * 4)), ...data });
    mk(0, { type: 'event', author: 'Frontier', official: true, title: 'Weekend Cup · Desert Run', text: 'Top 10 ranked finishers on Desert Run this weekend win the exclusive "Mirage" livery.', when: 'Sat 18:00', palette: PALETTES[0] });
    mk(1, { type: 'image', author: PLAYERS[1].name, authorId: PLAYERS[1].id, text: TEXTS[5], art: { seed: 7, palette: PALETTES[3], kind: 'sunset' } });
    mk(2, { type: 'build', author: PLAYERS[0].name, authorId: PLAYERS[0].id, text: 'My Track build for Metro Circuit. Stiff, low, lots of wing.', build: deepMerge(DEFAULT_CONFIG, PRESETS[1].patch), buildName: 'Metro Attack' });
    mk(3, { type: 'text', author: PLAYERS[9].name, authorId: PLAYERS[9].id, text: TEXTS[7] });
    mk(4, { type: 'result', author: PLAYERS[2].name, authorId: PLAYERS[2].id, text: 'P1 in Ranked! 🏆', result: { position: 1, of: 12, map: 'Neon Docks', mode: 'Ranked Race', standings: [{ name: PLAYERS[2].name, pos: 1, time: 91.8 }, { name: PLAYERS[4].name, pos: 2, time: 92.4 }, { name: PLAYERS[11].name, pos: 3, time: 93.9 }] } });
    mk(5, { type: 'image', author: PLAYERS[7].name, authorId: PLAYERS[7].id, text: TEXTS[4], art: { seed: 3, palette: PALETTES[1], kind: 'garage' } });
    mk(6, { type: 'patch', author: 'Frontier', official: true, title: 'Frontier OS 1.0 — Patch notes', text: '• New Configurator X-ray view\n• Paint Shop liveries\n• Team Radio voice activation\n• Game Center: play while you wait for your match' });
    mk(7, { type: 'text', author: PLAYERS[5].name, authorId: PLAYERS[5].id, text: TEXTS[8] });
    mk(8, { type: 'build', author: PLAYERS[6].name, authorId: PLAYERS[6].id, text: 'Drift spec. Locked diff, -4.5 front camber, all the angle.', build: deepMerge(DEFAULT_CONFIG, PRESETS[2].patch), buildName: 'Sideways Sunday' });
    return posts;
  }
  _fakeComments(n) { const out = []; for (let i = 0; i < n; i++) { const p = pick(PLAYERS); out.push({ id: Math.random(), author: p.name, authorId: p.id, text: pick(COMMENTS), ts: Date.now() - Math.random() * 3e6 }); } return out; }
  _schedule() { setTimeout(() => { this._arrive(); this._schedule(); }, 22000 + Math.random() * 25000); }
  _arrive() {
    const p = pick(PLAYERS), r = Math.random();
    let post;
    if (r < 0.45) post = { type: 'text', text: pick(TEXTS) };
    else if (r < 0.75) post = { type: 'image', text: pick(['New look 👀', 'Golden hour run', 'Fresh out of the paint shop', 'Garage vibes']), art: { seed: Math.floor(Math.random() * 99), palette: pick(PALETTES), kind: pick(['sunset', 'garage', 'neon']) } };
    else post = { type: 'build', text: pick(['Try this one, thank me later.', 'Balanced all-rounder.', 'Grip for days.']), build: deepMerge(DEFAULT_CONFIG, pick(PRESETS).patch), buildName: pick(['Grip Spec', 'Night Runner', 'Apex Hunter', 'Comfort GT']) };
    this.pending.unshift({ id: 'p' + (pid++), ts: Date.now(), author: p.name, authorId: p.id, likes: Math.floor(Math.random() * 30), liked: false, saved: false, comments: [], ...post });
    OS.bus.emit('feed:pending', this.pending.length);
    if (this.following.has(p.id) && Math.random() < 0.5) OS.notifications.post({ app: 'feed', title: `${p.name} posted`, text: post.text.slice(0, 80), action: { app: 'feed' } });
  }
  flushPending() { this.posts.unshift(...this.pending); this.pending = []; this._save(); OS.bus.emit('feed:changed'); OS.bus.emit('feed:pending', 0); }
  get(id) { return this.posts.find((p) => p.id === id); }
  like(id) { const p = this.get(id); if (!p) return; p.liked = !p.liked; p.likes += p.liked ? 1 : -1; this._save(); OS.bus.emit('feed:post', p); }
  save(id) { const p = this.get(id); if (!p) return; p.saved = !p.saved; this._save(); OS.bus.emit('feed:post', p); }
  comment(id, text) {
    const p = this.get(id); if (!p || !text.trim()) return;
    p.comments.push({ id: Math.random(), author: OS.settings.get('driverName'), authorId: 'me', text: text.trim(), ts: Date.now(), mine: true });
    this._save(); OS.bus.emit('feed:post', p);
    if (p.authorId && Math.random() < 0.7) setTimeout(() => { p.comments.push({ id: Math.random(), author: p.author, authorId: p.authorId, text: pick(['Thanks!', 'Appreciate it 🙏', 'See you on track', 'Haha yes', 'Run it with me later?']), ts: Date.now() }); this._save(); OS.bus.emit('feed:post', p); OS.notifications.post({ app: 'feed', title: `${p.author} replied`, text: 'to your comment', action: { app: 'feed', intent: { post: p.id } } }); }, 4000 + Math.random() * 5000);
  }
  publish(data) {
    const post = { id: 'p' + (pid++), ts: Date.now(), author: OS.settings.get('driverName'), authorId: 'me', mine: true, likes: 0, liked: false, saved: false, comments: [], ...data };
    this.posts.unshift(post); this._save(); OS.bus.emit('feed:changed');
    setTimeout(() => { post.likes += 3 + Math.floor(Math.random() * 12); this._save(); OS.bus.emit('feed:post', post); OS.notifications.post({ app: 'feed', title: 'Your post is getting likes', text: `${post.likes} people liked your post`, action: { app: 'feed', intent: { post: post.id } } }); }, 9000);
    return post;
  }
  remove(id) { this.posts = this.posts.filter((p) => p.id !== id); this._save(); OS.bus.emit('feed:changed'); }
  follow(id) { if (this.following.has(id)) this.following.delete(id); else this.following.add(id); this._save(); OS.bus.emit('feed:changed'); }
  _resultPost(r) {
    this.publish({ type: 'result', text: r.position === 1 ? 'Took the win! 🏆' : r.position <= 3 ? `Podium! P${r.position} 🍾` : `Finished P${r.position}. Next one.`, result: r, auto: true });
    if (r.position === 1) this.profile.wins++;
    if (r.position <= 3) this.profile.podiums++;
    this.profile.races++; this._save();
  }
}
