// Team Radio: player-to-player voice comms. Channels, push-to-talk / voice activation / open mic,
// per-member volume & mute, quick callouts and a full transmission log with transcripts.
import { OS } from '../os/system.js';
import { App, appBar, useCss } from '../os/app.js';
import { h, icon, clear, button, iconButton, segmented, slider, toggle, avatar, timeAgo, chips } from '../os/ui.js';
import { CHANNELS } from '../services/comms.js';

const CALLOUTS = [
  ['Car left', 'Car on your left!'], ['Car right', 'Car on your right!'], ['Clear', 'You’re clear.'], ['Box box', 'Box this lap.'],
  ['Push', 'Push now, push!'], ['Hold', 'Hold position.'], ['Thanks', 'Thanks!'], ['Sorry', 'Sorry, my bad.'],
  ['Ready', 'I’m ready.'], ['Regroup', 'Regroup at my position.'], ['Need help', 'I need help over here.'], ['GG', 'Good game everyone!'],
];

function waveBars(seed, n = 26, live = false) {
  let s = Math.floor(seed * 1e6) || 1;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  return h('div', { class: `rd-wave ${live ? 'live' : ''}` }, ...Array.from({ length: n }, (_, i) => h('i', { style: { height: 18 + r() * 82 + '%', animationDelay: (i % 7) * 0.07 + 's' } })));
}

export default class RadioApp extends App {
  onCreate() {
    useCss('radio');
    this.C = OS.services.comms;
    this.filter = 'channel';
    this.bar = appBar({ title: 'Team Radio', subtitle: 'Voice comms', onBack: () => OS.wm.back(), actions: [
      iconButton('settings', () => this._settings(), { title: 'Radio settings' }),
    ] });
    this.bar.showBack(true);
    this.chList = h('div', { class: 'rd-channels' });
    this.lcd = h('div', { class: 'rd-lcd' });
    this.roster = h('div', { class: 'rd-roster' });
    this.ring = h('div', { class: 'rd-ring' });
    this.ptt = h('button', { class: 'rd-ptt' }, this.ring, h('div', { class: 'rd-ptt-in' }, icon('mic', 54), h('b', null, 'HOLD TO TALK'), h('span', null, 'or hold Space')));
    const down = (e) => { e.preventDefault(); this.ptt.setPointerCapture?.(e.pointerId); this.C.startTransmit('ptt'); };
    const up = () => { if (this.C.transmitting === 'ptt') this.C.stopTransmit(); };
    this.ptt.addEventListener('pointerdown', down); this.ptt.addEventListener('pointerup', up); this.ptt.addEventListener('pointercancel', up);
    this.modeSeg = segmented([{ value: 'ptt', label: 'Push-to-talk' }, { value: 'vox', label: 'Voice' }, { value: 'open', label: 'Open mic' }], this.C.settings.mode, (v) => this.C.setSetting('mode', v));
    this.muteBtn = h('button', { class: 'rd-tbtn', onClick: () => this.C.setSelfMute(!this.C.selfMuted) });
    this.deafBtn = h('button', { class: 'rd-tbtn', onClick: () => this.C.setDeafen(!this.C.deafened) });
    this.speakEl = h('div', { class: 'rd-speaking' });
    const center = h('div', { class: 'rd-center' }, this.lcd, this.speakEl, this.roster,
      h('div', { class: 'rd-console' }, h('div', { class: 'rd-console-side' }, this.muteBtn, this.deafBtn), this.ptt, h('div', { class: 'rd-console-side right' }, this.modeSeg, h('div', { class: 'rd-micmeter' }, h('span', null, 'MIC'), h('div', { class: 'rd-mm' }, this.mmFill = h('i')), this.voxMark = h('em')))));
    this.logFilter = segmented([{ value: 'channel', label: 'This channel' }, { value: 'all', label: 'All' }], 'channel', (v) => { this.filter = v; this._log(); });
    this.logEl = h('div', { class: 'rd-log' });
    this.callEl = h('div', { class: 'rd-calls' }, ...CALLOUTS.map(([l, t]) => h('button', { class: 'rd-call', onClick: () => { this.C.quickCall(t); } }, l)));
    const right = h('div', { class: 'rd-right' }, h('div', { class: 'rd-rhead' }, h('h3', null, 'Transmissions'), this.logFilter), this.logEl, h('div', { class: 'rd-k' }, 'Quick callouts'), this.callEl);
    this.root.append(this.bar, h('div', { class: 'rd-body' }, this.chList, center, right));
    this.listen('comms:update', () => this._render());
    this.every(15000, () => this._log());
    this.loop(() => this._meter());
    this._render();
  }
  onResume() { this.C.unread[this.C.channelId] = 0; this._channels(); }
  onPause() { if (this.C.transmitting === 'ptt') this.C.stopTransmit(); }

  _render() { this._channels(); this._lcd(); this._roster(); this._console(); this._log(); }
  _channels() {
    const C = this.C;
    clear(this.chList).append(h('div', { class: 'rd-k' }, 'Channels'), ...CHANNELS.map((ch) => {
      const on = ch.id === C.channelId, n = C.channelMembers(ch.id).length, un = C.unread[ch.id] || 0;
      const live = C.speaking && C.speaking.channel === ch.id;
      return h('button', { class: `rd-ch ${on ? 'on' : ''} ${live ? 'live' : ''}`, style: { '--cc': ch.color }, onClick: () => C.setChannel(ch.id) },
        h('div', { class: 'rd-ch-badge' }, ch.short),
        h('div', { class: 'rd-ch-t' }, h('b', null, ch.name), h('span', null, `${ch.freq} · ${n} online`), h('span', { class: 'dim' }, ch.desc)),
        ch.listenOnly ? icon('lock', 20, 'rd-ch-lock') : null,
        un && !on ? h('i', { class: 'rd-unread' }, un) : null);
    }), h('div', { class: 'rd-chfoot' }, icon('shield', 20), 'Comms are end-to-end encrypted within your squad'));
  }
  _lcd() {
    const ch = this.C.channel;
    clear(this.lcd).append(
      h('div', { class: 'rd-lcd-l' }, h('span', { class: 'rd-lcd-k' }, 'CH'), h('b', { style: { color: ch.color } }, ch.short)),
      h('div', { class: 'rd-lcd-f' }, h('b', null, ch.freq), h('span', null, 'MHz')),
      h('div', { class: 'rd-lcd-r' }, h('div', null, h('i', { class: `rd-led ${this.C.transmitting ? 'tx' : this.C.speaking ? 'rx' : ''}` }), this.C.transmitting ? 'TX' : this.C.speaking ? 'RX' : 'STBY'), h('div', null, icon('signal', 18), `${ch.name}`)));
  }
  _roster() {
    const C = this.C, ms = C.channelMembers();
    const me = h('div', { class: `rd-mem me ${C.transmitting ? 'speaking' : ''} ${C.selfMuted ? 'muted' : ''}` }, h('div', { class: 'rd-av' }, avatar(OS.settings.get('driverName'), 84, 'linear-gradient(135deg,var(--accent),var(--accent2))'), C.selfMuted ? h('i', { class: 'rd-mute-ic' }, icon('micOff', 18)) : null), h('b', null, 'You'), h('span', null, C.settings.mode === 'ptt' ? 'Push-to-talk' : C.settings.mode === 'vox' ? 'Voice activated' : 'Open mic'));
    clear(this.roster).append(me, ...ms.map((m) => {
      const sp = C.speaking?.id === m.id;
      return h('button', { class: `rd-mem ${sp ? 'speaking' : ''} ${m.muted ? 'muted' : ''}`, onClick: () => this._member(m) },
        h('div', { class: 'rd-av' }, avatar(m.name, 84), m.muted ? h('i', { class: 'rd-mute-ic' }, icon('volumeOff', 18)) : null, m.squad ? h('i', { class: 'rd-sq' }, 'SQ') : null),
        h('b', null, m.name), h('span', null, h('i', { class: `rd-ping ${m.ping > 80 ? 'bad' : m.ping > 50 ? 'mid' : ''}` }), `${m.ping} ms${m.volume !== 1 ? ` · ${Math.round(m.volume * 100)}%` : ''}`));
    }));
    if (!ms.length) this.roster.append(h('div', { class: 'dim' }, 'Nobody else on this channel right now.'));
  }
  _console() {
    const C = this.C, ch = C.channel;
    this.ptt.classList.toggle('tx', !!C.transmitting);
    this.ptt.classList.toggle('disabled', !!ch.listenOnly || C.selfMuted);
    this.ptt.querySelector('b').textContent = ch.listenOnly ? 'LISTEN ONLY' : C.selfMuted ? 'MIC MUTED' : C.transmitting ? 'TRANSMITTING' : C.settings.mode === 'ptt' ? 'HOLD TO TALK' : C.settings.mode === 'vox' ? 'VOICE ACTIVATED' : 'OPEN MIC';
    this.modeSeg.set(C.settings.mode);
    clear(this.muteBtn).append(icon(C.selfMuted ? 'micOff' : 'mic', 28), h('span', null, C.selfMuted ? 'Unmute' : 'Mute'));
    this.muteBtn.classList.toggle('on', C.selfMuted);
    clear(this.deafBtn).append(icon(C.deafened ? 'headsetOff' : 'headset', 28), h('span', null, C.deafened ? 'Undeafen' : 'Deafen'));
    this.deafBtn.classList.toggle('on', C.deafened);
    this.voxMark.style.left = C.settings.vox * 100 + '%'; this.voxMark.style.display = C.settings.mode === 'vox' ? '' : 'none';
    const sp = C.speaking;
    clear(this.speakEl);
    if (sp) this.speakEl.append(sp.self ? avatar(OS.settings.get('driverName'), 40, 'var(--accent)') : avatar(sp.name, 40), h('b', null, sp.self ? 'You are transmitting' : `${sp.name}`), waveBars(Math.random(), 18, true));
    this.speakEl.classList.toggle('show', !!sp);
  }
  _meter() {
    const C = this.C;
    const lvl = C.transmitting ? Math.max(C.micLevel, C.stream ? 0 : 0.25 + Math.random() * 0.35) : C.micLevel;
    this.mmFill.style.width = Math.round(lvl * 100) + '%';
    this.ring.style.transform = `scale(${1 + (C.transmitting ? lvl * 0.18 : 0)})`;
  }
  _log() {
    const C = this.C;
    const items = C.log.filter((e) => this.filter === 'all' || e.channel === C.channelId).slice(-40).reverse();
    clear(this.logEl).append(...items.map((e) => {
      const ch = CHANNELS.find((c) => c.id === e.channel);
      return h('div', { class: `rd-entry ${e.self ? 'self' : ''}` },
        e.self ? avatar(OS.settings.get('driverName'), 44, 'var(--accent)') : avatar(e.from, 44),
        h('div', { class: 'rd-e-main' },
          h('div', { class: 'rd-e-h' }, h('b', null, e.from), this.filter === 'all' ? h('span', { class: 'rd-e-ch', style: { color: ch?.color } }, ch?.short) : null, h('span', { class: 'dim' }, timeAgo(e.ts))),
          h('div', { class: 'rd-e-b' }, waveBars(e.id, 22), h('span', { class: 'rd-e-d' }, `${e.dur.toFixed(1)}s`), e.text ? iconButton('play', () => this._replay(e), { title: 'Replay', size: 20 }) : null),
          e.text ? h('div', { class: 'rd-e-t' }, e.quick ? icon('bolt', 14) : null, `“${e.text}”`) : h('div', { class: 'rd-e-t dim' }, 'Voice message · no transcript')));
    }));
    if (!items.length) this.logEl.append(h('div', { class: 'empty' }, icon('radio', 50), 'No transmissions yet'));
  }
  _replay(e) {
    if (!('speechSynthesis' in window)) { OS.ui.toast('Playback unavailable'); return; }
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(e.text); u.rate = 1.1; u.volume = Math.min(1, OS.audio.mix.comms * OS.audio.master);
    OS.audio.uiSound('squelchOn'); speechSynthesis.speak(u); u.onend = () => OS.audio.uiSound('squelchOff');
  }
  _member(m) {
    const body = h('div', { class: 'rd-msheet' },
      h('div', { class: 'rd-mhead' }, avatar(m.name, 90), h('div', null, h('h2', null, m.name), h('div', { class: 'muted' }, `Level ${m.level} · ${m.car} · ${m.country}`), h('div', { class: 'dim' }, `${m.ping} ms · on ${m.channels.length} channels`))),
      slider({ label: 'Voice volume', min: 0, max: 200, value: Math.round(m.volume * 100), fmt: (v) => v + '%', onChange: (v) => this.C.setMemberVolume(m.id, v / 100) }),
      h('div', { class: 'rd-macts' },
        button(m.muted ? 'Unmute' : 'Mute for me', { variant: m.muted ? 'filled' : 'tonal', icon: m.muted ? 'volume' : 'volumeOff', onClick: () => { this.C.toggleMemberMute(m.id); close(); } }),
        button('View profile', { variant: 'tonal', icon: 'person', onClick: () => { close(); OS.launch('feed'); setTimeout(() => OS.wm.foreground?.profile?.(m.id), 400); } }),
        button('Invite to lobby', { variant: 'outline', icon: 'controller', onClick: () => { close(); OS.ui.toast(`Invite sent to ${m.name}`); } })));
    const close = OS.ui.sheet(null, body);
  }
  _settings() {
    const C = this.C, s = C.settings;
    const meter = h('div', { class: 'rd-mm big' }, h('i'), h('em', { style: { left: s.vox * 100 + '%' } }));
    const tick = () => { if (!meter.isConnected) return; meter.firstChild.style.width = Math.round(C.micLevel * 100) + '%'; requestAnimationFrame(tick); };
    const line = (t, sub, ctrl) => h('div', { class: 'cf-line rd-sline' }, h('div', null, h('div', { class: 'cf-line-t' }, t), sub ? h('div', { class: 'cf-line-s' }, sub) : null), ctrl);
    const body = h('div', { class: 'rd-settings' },
      h('div', { class: 'rd-sgrid' },
        h('div', { class: 'card' }, h('div', { class: 'card-title' }, 'Microphone'),
          line('Input mode', null, segmented([{ value: 'ptt', label: 'PTT' }, { value: 'vox', label: 'Voice' }, { value: 'open', label: 'Open' }], s.mode, (v) => C.setSetting('mode', v))),
          h('div', { class: 'rd-sline' }, h('div', { class: 'cf-line-t' }, 'Input level'), meter, C.stream ? null : button('Test microphone', { small: true, variant: 'tonal', icon: 'mic', onClick: async () => { if (await C.enableMic()) OS.ui.toast('Microphone active'); else OS.ui.toast(C.micError ? 'No microphone found' : 'Permission denied'); } })),
          slider({ label: 'Voice activation threshold', min: 2, max: 60, value: Math.round(s.vox * 100), fmt: (v) => v + '%', onInput: (v) => { C.setSetting('vox', v / 100); meter.lastChild.style.left = v + '%'; } }),
          slider({ label: 'Mic gain', min: 50, max: 200, value: Math.round(s.micGain * 100), fmt: (v) => v + '%', onChange: (v) => C.setSetting('micGain', v / 100) })),
        h('div', { class: 'card' }, h('div', { class: 'card-title' }, 'Processing & playback'),
          line('Noise suppression', 'Filters road and engine noise', toggle(s.noiseSuppression, (v) => C.setSetting('noiseSuppression', v))),
          line('Radio effect', 'Band-limited static bed on incoming voice', toggle(s.radioFx, (v) => C.setSetting('radioFx', v))),
          line('Squelch beeps', 'Roger beep at start and end of transmissions', toggle(s.beeps, (v) => C.setSetting('beeps', v))),
          line('Read transcripts aloud', 'Speak incoming messages with text-to-speech', toggle(s.readAloud, (v) => C.setSetting('readAloud', v))),
          slider({ label: 'Comms volume', min: 0, max: 100, value: Math.round(OS.audio.mix.comms * 100), fmt: (v) => v + '%', onInput: (v) => OS.audio.setMix('comms', v / 100) }))));
    OS.ui.sheet('Radio settings', body);
    tick();
  }
}
