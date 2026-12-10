// Player-to-player voice comms (team radio). Channels, PTT/VOX, per-member volume, transmission log.
import { OS } from '../os/system.js';
import { PLAYERS, pick } from './people.js';

export const CHANNELS = [
  { id: 'squad', name: 'Squad Alpha', short: 'SQD', freq: '148.250', color: '#3cf5a6', desc: 'Your 4-player squad' },
  { id: 'team', name: 'Team Frontier', short: 'TEAM', freq: '151.625', color: '#3fa9ff', desc: 'Everyone on your team' },
  { id: 'prox', name: 'Proximity', short: 'PRX', freq: '156.800', color: '#e8a640', desc: 'Players within 300 m' },
  { id: 'lobby', name: 'Lobby', short: 'LBY', freq: '160.050', color: '#a46bff', desc: 'Current match lobby' },
  { id: 'rc', name: 'Race Control', short: 'RC', freq: '121.500', color: '#ff2d46', desc: 'Officials · listen only', listenOnly: true },
];

const PHRASES = {
  squad: ['Car on your left, stay tight.', 'Box this lap, box this lap.', "I'm pushing now, cover the inside.", 'Copy that, holding position.', 'Tyres are going off, rears are cooked.', 'Nice save back there!', 'Two cars closing fast behind.', "Let's run the tight line through the hairpin.", 'Fuel is fine, we can go flat out.', 'Ready when you are.'],
  team: ['Team, regroup at checkpoint three.', 'Objective B is contested.', 'Need a blocker on the long straight.', 'Good stint everyone.', 'Rotate to the north route.'],
  prox: ['Sorry about that tap.', 'Clean racing, thanks.', 'Coming through on the right.', 'GG, good battle.'],
  lobby: ['Anyone running AWD tonight?', 'GL everyone.', 'Which tune are you on?', 'Waiting on two more.', 'Ready up!'],
  rc: ['Yellow flag sector two.', 'Track is clear, green green green.', 'Car 14, track limits warning.', 'Safety car deployed.', 'Final lap.'],
};
const REPLIES = ['Copy.', 'Roger that.', 'Got it.', 'On it.', 'Understood.', 'Affirmative.'];

export class CommsService {
  constructor() {
    const st = OS.storage.get('comms', {});
    this.channelId = st.channel || 'squad';
    this.settings = { mode: 'ptt', vox: 0.18, micGain: 1, noiseSuppression: true, radioFx: true, readAloud: false, beeps: true, ...(st.settings || {}) };
    this.members = PLAYERS.map((p, i) => ({ ...p, online: i < 11, ping: 18 + Math.round(Math.random() * 80), volume: st.vol?.[p.id] ?? 1, muted: (st.muted || []).includes(p.id), channels: this._chanFor(p, i) }));
    this.log = [];
    this.speaking = null;
    this.transmitting = false;
    this.selfMuted = false;
    this.deafened = false;
    this.micLevel = 0;
    this.unread = {};
    this._schedule();
    this._seedLog();
  }
  _chanFor(p, i) { const c = ['team', 'lobby', 'prox']; if (p.squad) c.push('squad'); if (i % 4 === 0) c.push('rc'); return c; }
  get channel() { return CHANNELS.find((c) => c.id === this.channelId); }
  channelMembers(id = this.channelId) { return this.members.filter((m) => m.channels.includes(id) && m.online); }
  _save() { OS.storage.set('comms', { channel: this.channelId, settings: this.settings, vol: Object.fromEntries(this.members.map((m) => [m.id, m.volume])), muted: this.members.filter((m) => m.muted).map((m) => m.id) }); }
  _emit() { OS.bus.emit('comms:update', this); }
  _seedLog() {
    const now = Date.now();
    ['squad', 'squad', 'team', 'squad', 'rc'].forEach((ch, i) => {
      const m = pick(this.channelMembers(ch).length ? this.channelMembers(ch) : this.members);
      this.log.push({ id: Math.random(), from: m.name, fromId: m.id, channel: ch, text: pick(PHRASES[ch]), dur: 1.5 + Math.random() * 3, ts: now - (5 - i) * 95000 });
    });
  }
  setChannel(id) {
    if (!CHANNELS.find((c) => c.id === id)) return;
    this.channelId = id; this.unread[id] = 0; this._save();
    if (this.settings.beeps) OS.audio.uiSound('squelchOff');
    this._emit();
  }
  setSetting(k, v) { this.settings[k] = v; this._save(); if (k === 'mode') this._modeChanged(); this._emit(); }
  setMemberVolume(id, v) { const m = this.members.find((x) => x.id === id); if (m) { m.volume = v; this._save(); this._emit(); } }
  toggleMemberMute(id) { const m = this.members.find((x) => x.id === id); if (m) { m.muted = !m.muted; this._save(); this._emit(); } }
  setSelfMute(v) { this.selfMuted = v; if (v && this.transmitting) this.stopTransmit(); this._emit(); OS.bus.emit('settings', {}); }
  setDeafen(v) { this.deafened = v; this._emit(); }

  async enableMic() {
    if (this.stream) return true;
    const ok = await OS.ui.permission('radio', 'mic', 'record audio for team comms');
    if (!ok) return false;
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: { noiseSuppression: this.settings.noiseSuppression, echoCancellation: true } });
      const ctx = OS.audio.ensure();
      const src = ctx.createMediaStreamSource(this.stream);
      this.micAnalyser = ctx.createAnalyser(); this.micAnalyser.fftSize = 1024;
      src.connect(this.micAnalyser);
      this._micBuf = new Float32Array(this.micAnalyser.fftSize);
      this._micLoop();
      return true;
    } catch (e) { console.info('[comms] mic unavailable', e.message); this.micError = e.message; return false; }
  }
  _micLoop() {
    if (!this.micAnalyser) return;
    this.micAnalyser.getFloatTimeDomainData(this._micBuf);
    let s = 0; for (const v of this._micBuf) s += v * v;
    this.micLevel = Math.min(1, Math.sqrt(s / this._micBuf.length) * 6 * this.settings.micGain);
    if (this.settings.mode === 'vox' && !this.selfMuted) {
      if (this.micLevel > this.settings.vox && !this.transmitting) this.startTransmit('vox');
      if (this.transmitting === 'vox') { if (this.micLevel > this.settings.vox) this._voxHold = performance.now(); else if (performance.now() - this._voxHold > 700) this.stopTransmit(); }
    }
    requestAnimationFrame(() => this._micLoop());
  }
  _modeChanged() { if (this.settings.mode !== 'ptt') this.enableMic(); if (this.settings.mode === 'open' && !this.selfMuted) this.startTransmit('open'); else if (this.transmitting === 'open') this.stopTransmit(); }

  startTransmit(kind = 'ptt') {
    if (this.transmitting || this.selfMuted) { if (this.selfMuted) OS.ui.toast('Your mic is muted'); return; }
    if (this.channel.listenOnly) { OS.ui.toast(`${this.channel.name} is listen-only`); return; }
    this.transmitting = kind; this._txStart = performance.now();
    if (this.settings.beeps) OS.audio.uiSound('squelchOn');
    if (!this.stream && kind === 'ptt') this.enableMic();
    this.speaking = { id: 'me', name: 'You', self: true };
    this._emit();
  }
  stopTransmit() {
    if (!this.transmitting) return;
    const dur = (performance.now() - this._txStart) / 1000;
    this.transmitting = false; this.speaking = null;
    if (this.settings.beeps) OS.audio.uiSound('squelchOff');
    if (dur > 0.3) this.log.push({ id: Math.random(), from: 'You', fromId: 'me', self: true, channel: this.channelId, text: null, dur, ts: Date.now() });
    this._emit();
    if (dur > 0.6 && Math.random() < 0.6) this._reply(1500);
  }
  quickCall(text) {
    if (this.channel.listenOnly) { OS.ui.toast(`${this.channel.name} is listen-only`); return; }
    if (this.settings.beeps) { OS.audio.uiSound('squelchOn'); setTimeout(() => OS.audio.uiSound('squelchOff'), 600); }
    this.log.push({ id: Math.random(), from: 'You', fromId: 'me', self: true, channel: this.channelId, text, dur: 1.2, ts: Date.now(), quick: true });
    this._emit();
    if (Math.random() < 0.75) this._reply(1800);
  }
  _reply(delay) { setTimeout(() => { const m = pick(this.channelMembers().filter((x) => !x.muted)); if (m) this._incoming(m, this.channelId, pick(REPLIES)); }, delay + Math.random() * 1500); }
  _schedule() { clearTimeout(this._t); this._t = setTimeout(() => { this._randomChatter(); this._schedule(); }, 9000 + Math.random() * 14000); }
  _randomChatter() {
    if (this.speaking) return;
    const ch = Math.random() < 0.7 ? this.channelId : pick(CHANNELS).id;
    const ms = this.channelMembers(ch);
    if (!ms.length) return;
    this._incoming(pick(ms), ch, pick(PHRASES[ch]));
  }
  _incoming(m, ch, text) {
    if (this.speaking) return;
    const dur = 1.2 + text.length * 0.045;
    const entry = { id: Math.random(), from: m.name, fromId: m.id, channel: ch, text, dur, ts: Date.now() };
    this.log.push(entry); if (this.log.length > 200) this.log.shift();
    if (ch !== this.channelId) { this.unread[ch] = (this.unread[ch] || 0) + 1; this._emit(); return; }
    if (m.muted || this.deafened) { this._emit(); return; }
    this.speaking = { id: m.id, name: m.name, channel: ch };
    if (this.settings.beeps) OS.audio.uiSound('squelchOn');
    const bed = this._staticBed(m.volume);
    if (this.settings.readAloud && 'speechSynthesis' in window) {
      const u = new SpeechSynthesisUtterance(text); u.rate = 1.12; u.pitch = 0.8 + (m.level % 7) / 10; u.volume = Math.min(1, m.volume * OS.audio.mix.comms * OS.audio.master);
      speechSynthesis.speak(u);
    }
    this._emit();
    setTimeout(() => { bed?.(); this.speaking = null; if (this.settings.beeps) OS.audio.uiSound('squelchOff'); this._emit(); }, dur * 1000);
  }
  _staticBed(vol) {
    const ctx = OS.audio.ensure(); if (!ctx || ctx.state !== 'running' || !this.settings.radioFx) return null;
    const n = OS.audio.noise(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    f.type = 'bandpass'; f.frequency.value = 1800; f.Q.value = 0.6; g.gain.value = 0.012 * vol;
    n.connect(f); f.connect(g); g.connect(OS.audio.bus.comms); n.start();
    return () => { try { n.stop(); n.disconnect(); } catch { /* */ } };
  }
}
