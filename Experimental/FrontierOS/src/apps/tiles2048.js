// 2048 Tiles: standalone app wrapper around the shared Tiles2048 game (also playable inside Game Center).
import { OS } from '../os/system.js';
import { App, appBar, useCss } from '../os/app.js';
import { h, icon, button } from '../os/ui.js';
import { GameHost } from './games/host.js';
import { Tiles2048 } from './games/arcade.js';

export default class Tiles2048App extends App {
  onCreate() {
    useCss('gamecenter'); useCss('tiles2048');
    this.bestEl = h('span', { class: 't2-best' });
    this.bar = appBar({ title: '2048 Tiles', subtitle: 'Pocket Arcade', onBack: () => OS.wm.back(), actions: [
      this.bestEl,
      button('Game Center', { variant: 'tonal', icon: 'controller', onClick: () => OS.launch('gamecenter', { game: 'tiles2048' }) }),
      h('button', { class: 'icon-btn', title: 'Pause', onClick: () => this.host?.togglePause() }, icon('pause', 26)),
    ] });
    this.bar.showBack(true);
    this.stage = h('div', { class: 't2-stage' });
    this.root.append(this.bar, this.stage);
    this.listen('games:score', (e) => { if (e.id === 'tiles2048') this._best(); });
    this._new();
  }
  _new() {
    this.host?.destroy();
    this.host = new GameHost(Tiles2048, { id: 'tiles2048', onExit: () => OS.wm.back() });
    this.stage.append(this.host.el);
    requestAnimationFrame(() => this.host?.start());
    this._best();
  }
  _best() { const b = OS.storage.get('games.best.tiles2048', null); this.bestEl.textContent = b == null ? 'No best yet' : `Best ${b}`; }
  onPause() { this.host?.pause('Paused'); }
  onDestroy() { this.host?.destroy(); }
}
