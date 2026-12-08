// Lobby — the full lobby + chat app (lobby/index.html: browse lobbies, filters, create, join, room with
// roster, lobby chat, voice/push-to-talk, ready-up and countdown) hosted inside Frontier OS.
// The page runs in an iframe in embed mode: no tablet frame, the canvas follows the window aspect,
// the signed-in driver name and the system accent colour are passed in. When a session goes live the page
// posts {src:'frontier-lobby', type:'session'} and we hand it to the game as `online:session`.
import { OS } from '../os/system.js';
import { App } from '../os/app.js';
import { h } from '../os/ui.js';

const src = () => {
  const S = OS.settings, acc = OS.services.account;
  const name = acc?.session?.displayName || S.get('driverName') || 'Driver';
  const q = new URLSearchParams({ embed: '1', name, accent: S.get('accent') || '#3e91ff', car: OS.services.vehicle?.config?.short || 'GT-X' });
  return `lobby/index.html?${q}`;
};

export default class LobbyApp extends App {
  onCreate() {
    this.root.style.cssText = 'display:flex;background:#0a0a0a';
    this.frame = h('iframe', { src: src(), title: 'Lobby', allow: 'microphone; autoplay', style: { flex: '1', border: '0', width: '100%', height: '100%', display: 'block', background: '#0a0a0a' } });
    this.root.append(this.frame);
    this._onMsg = (e) => {
      if (e.source !== this.frame.contentWindow || e.data?.src !== 'frontier-lobby') return;
      if (e.data.type === 'session') {
        const d = e.data;
        OS.bus.emit('online:session', { backend: 'eos', lobby: d.lobby, level: d.track, mode: d.mode, sessionId: 'lb-' + Date.now().toString(36), server: d.region, players: d.players });
        OS.notifications?.post?.({ app: 'lobby', icon: 'online', title: 'Session live', text: `${d.lobby} · ${d.track}`, silent: true });
      }
    };
    window.addEventListener('message', this._onMsg);
    // keep the page on the system accent without reloading it
    this.listen('settings:accent', () => this._accent());
  }
  _accent() {
    try {
      const a = OS.settings.get('accent'), r = this.frame.contentDocument.documentElement.style;
      r.setProperty('--blue', a); r.setProperty('--blue-soft', `color-mix(in srgb, ${a} 72%, #fff)`); r.setProperty('--blue-deep', `color-mix(in srgb, ${a} 85%, #000)`);
    } catch {}
  }
  onDestroy() { window.removeEventListener('message', this._onMsg); }
}
