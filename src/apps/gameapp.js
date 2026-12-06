// Game app: one module runs every game bought in Marketplace. The package id picks the game
// (neondrift, lanerush, breaker, tiles2048); GameHost supplies the loop, input and pause / game-over cards.
import { OS } from '../os/system.js';
import { App, appBar, useCss } from '../os/app.js';
import { h, icon } from '../os/ui.js';
import { GameHost } from './games/host.js';
import { NeonDrift } from './games/neondrift.js';
import { LaneRush, BrickBreaker, Tiles2048 } from './games/arcade.js';

const GAMES = { neondrift: NeonDrift, lanerush: LaneRush, breaker: BrickBreaker, tiles2048: Tiles2048 };

export default class GameApp extends App {
  onCreate() {
    useCss('gamecenter'); useCss('gameapp');
    this.Game = GAMES[this.id];
    const m = this.Game.meta;
    this.bestEl = h('span', { class: 'ga-best' });
    this.bar = appBar({ title: this.pkg.name, subtitle: this.pkg.dev, onBack: () => OS.wm.back(), actions: [
      this.bestEl,
      h('button', { class: 'icon-btn', title: 'Restart', onClick: () => this.host?.restart() }, icon('refresh', 26)),
      h('button', { class: 'icon-btn', title: 'Pause', onClick: () => this.host?.togglePause() }, icon('pause', 26)),
    ] });
    this.bar.showBack(true);
    this.stage = h('div', { class: 'ga-stage' });
    this.root.append(this.bar, this.stage);
    this.listen('games:score', (e) => { if (e.id === m.id) this._best(); });
    this.host = new GameHost(this.Game, { id: m.id, onExit: () => OS.wm.back() });
    this.stage.append(this.host.el);
    requestAnimationFrame(() => this.host?.start());
    this._best();
  }
  _best() {
    const b = OS.storage.get(`games.best.${this.Game.meta.id}`, null), f = this.Game.meta.fmt;
    this.bestEl.textContent = b == null ? 'No best yet' : `Best ${f ? f(b) : b}`;
  }
  onPause() { this.host?.pause('Paused'); }
  onDestroy() { this.host?.destroy(); }
}
