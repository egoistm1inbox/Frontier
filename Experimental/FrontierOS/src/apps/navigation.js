// Navigation: full-screen vector map with search, categories, place cards, dropped pins, route options
// (fastest / shortest / avoid highways), and turn-by-turn guidance with a heading-up follow camera.
import { OS } from '../os/system.js';
import { App, useCss } from '../os/app.js';
import { h, icon, clear, button, iconButton, chips, segmented } from '../os/ui.js';
import { MapView } from '../gfx/mapView.js';
import { CATEGORIES } from '../services/nav.js';

const MODE_LABEL = { fastest: 'Fastest', shortest: 'Shortest', nohighway: 'Avoid highways' };
const CAT_LABEL = { arena: 'Arena', garage: 'Tuning garage', fuel: 'Charging & fuel', food: 'Food & drink', parking: 'Parking', pit: 'Pit lane', shop: 'Shopping', home: 'Home', saved: 'Saved place', street: 'Street', pin: 'Dropped pin' };
const fmtMin = (s) => { const m = Math.max(1, Math.round(s / 60)); return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`; };

export default class NavigationApp extends App {
  onCreate(intent) {
    useCss('navigation');
    this.N = OS.services.nav;
    this.view = 'browse'; this.place = null; this.routes = null; this.sel = 0; this.cat = null; this.q = '';
    this.canvas = h('canvas', { class: 'nv-map' });
    this.map = new MapView(this.canvas, this.N, { zoom: 0.32, leftInset: 640, maxDpr: 1.5, lookAhead: 0 });
    this.map.on('tap', (poi) => { if (this.N.state.active) return; if (poi) this.openPlace(poi); else if (this.view === 'place' && this.place?.cat === 'pin') { this.map.pin = null; this.back(); } });
    this.map.on('longpress', ([x, y]) => { if (this.N.state.active) return; const n = this.N.nearestNode(x, y); const p = { id: 'pin' + Date.now(), name: 'Dropped pin', cat: 'pin', icon: 'pin', x, y, node: n.id, street: this.N.streetAt(x, y) }; this.map.pin = p; this.openPlace(p); OS.audio.uiSound('tap'); });
    this.map.on('pan', () => this._followBtn());

    this.panel = h('div', { class: 'nv-panel' });
    this.banner = h('div', { class: 'nv-banner' });
    this.guideBar = h('div', { class: 'nv-guide' });
    this.speedEl = h('div', { class: 'nv-speed' });
    this.followB = iconButton('target', () => this.recenter(), { title: 'Re-centre' });
    this.compassB = h('button', { class: 'icon-btn nv-compass', title: 'Heading up / North up', onClick: () => { this.map.headingUp = !this.map.headingUp; if (!this.map.headingUp) this.map.cam.rot = 0; this.map.dirty = true; this._followBtn(); } }, icon('navArrow', 26));
    this.styleB = iconButton('layers', (e) => this._layers(e.currentTarget), { title: 'Map style' });
    const ctrls = h('div', { class: 'nv-ctrls' }, this.compassB, iconButton('zoomIn', () => this.zoom(1.35), { title: 'Zoom in' }), iconButton('zoomOut', () => this.zoom(1 / 1.35), { title: 'Zoom out' }), this.styleB, this.followB);
    this.scale = h('div', { class: 'nv-scale' });
    this.root.append(h('div', { class: 'nv-stage' }, this.canvas, this.panel, this.banner, this.guideBar, this.speedEl, ctrls, this.scale));

    this.listen('nav:update', () => this._navState());
    this.listen('nav:tick', () => this._guideTick());
    this.listen('settings', () => this._style());
    this.loop(() => { if (this.map.dirty || this.map.follow || this.N.state.active) this.map.draw(); this._scaleBar(); this.compassB.querySelector('.ic').style.transform = `rotate(${-this.map.cam.rot}rad)`; });
    this._style();
    if (this.N.state.active) this._enterGuidance(); else this.render();
    this.onIntent(intent);
  }
  onIntent(intent) {
    if (!intent) return;
    if (intent.navigateTo) { const p = intent.navigateTo === 'home' ? this.N.poi('home') : this.N.poi(intent.navigateTo); if (p) { this.openPlace(p); this.directions(); } }
    if (intent.focusSearch) { this.view = 'browse'; this.render(); setTimeout(() => this.input?.focus(), 200); }
  }
  onBack() {
    if (this.N.state.active) { this._confirmEnd(); return true; }
    if (this.view !== 'browse' || this.q || this.cat) { this.back(); return true; }
    return false;
  }
  back() {
    if (this.view === 'routes') { this.view = 'place'; this.routes = null; this.map.preview = null; this.map.dirty = true; }
    else if (this.view === 'place') { this.view = 'browse'; this.place = null; this.map.selected = null; this.map.pin = null; this.map.dirty = true; }
    else { this.q = ''; this.cat = null; }
    this.render();
  }
  _style() {
    const s = OS.settings, st = s.get('mapStyle') || 'auto';
    const day = st === 'day' || (st === 'auto' && s.get('theme') === 'day');
    this.map.setStyle(day ? 'day' : 'dark', s.get('accent'));
    this.root.classList.toggle('nv-day', day);
  }
  zoom(f) { this.map.cam.zoom = Math.max(0.05, Math.min(3, this.map.cam.zoom * f)); this.map.dirty = true; }
  recenter() { const p = this.N.state.pos; this.map.cam.x = p.x; this.map.cam.y = p.y; this.map.follow = true; if (!this.N.state.active) this.map.cam.zoom = 0.45; this.map.dirty = true; this._followBtn(); }
  _followBtn() { this.followB.classList.toggle('on', this.map.follow); this.compassB.classList.toggle('on', this.map.headingUp); }
  _scaleBar() {
    const z = this.map.cam.zoom; const target = 140 / z; const steps = [50, 100, 200, 500, 1000, 2000, 5000]; const m = steps.find((s) => s >= target * 0.6) || 5000;
    const px = m * z; if (this._sc === m + ':' + Math.round(px)) return; this._sc = m + ':' + Math.round(px);
    this.scale.style.width = px + 'px'; this.scale.textContent = OS.settings.dist(m);
  }
  _layers(anchor) {
    const cur = OS.settings.get('mapStyle') || 'auto';
    OS.ui.menu(anchor, [
      { label: `${cur === 'auto' ? '✓ ' : ''}Automatic (follow theme)`, icon: 'refresh', onClick: () => OS.settings.set('mapStyle', 'auto') },
      { label: `${cur === 'dark' ? '✓ ' : ''}Night map`, icon: 'moon', onClick: () => OS.settings.set('mapStyle', 'dark') },
      { label: `${cur === 'day' ? '✓ ' : ''}Day map`, icon: 'sun', onClick: () => OS.settings.set('mapStyle', 'day') },
      '-',
      { label: `Simulation speed · ${this.N.simSpeed}×`, icon: 'gauge', onClick: () => { const v = [1, 2, 4, 8, 16]; this.N.setSimSpeed(v[(v.indexOf(this.N.simSpeed) + 1) % v.length]); OS.ui.toast(`Drive simulation ${this.N.simSpeed}×`); } },
    ], { alignRight: true });
  }

  // ---- panel rendering ----
  render() {
    this.root.classList.toggle('nv-guiding', false);
    clear(this.panel);
    this.panel.classList.remove('hidden');
    if (this.view === 'place') return this._placeView();
    if (this.view === 'routes') return this._routesView();
    this._browseView();
  }
  _searchBox() {
    this.input = h('input', { class: 'nv-input', placeholder: 'Search places, streets, garages…', value: this.q, oninput: (e) => { this.q = e.target.value; this._results(); } });
    return h('div', { class: 'nv-search' }, icon('search', 26), this.input, this.q || this.cat ? iconButton('close', () => { this.q = ''; this.cat = null; this.render(); }) : iconButton('mic', () => { this.input.focus(); OS.ui.toast('Voice search: say a place name'); }, { title: 'Voice' }));
  }
  _browseView() {
    this.resEl = h('div', { class: 'nv-list' });
    this.panel.append(this._searchBox(),
      chips(CATEGORIES.map((c) => ({ value: c.id, label: c.label, icon: c.icon })), this.cat, (v) => { this.cat = this.cat === v ? null : v; this.render(); }),
      this.resEl);
    this._results();
  }
  _results() {
    const el = this.resEl; if (!el) return; clear(el);
    if (this.q || this.cat) {
      const res = this.N.search(this.q, this.cat).slice(0, 30);
      if (!res.length) { el.append(h('div', { class: 'empty nv-empty' }, icon('search', 48), `No results for “${this.q}”`)); return; }
      el.append(...res.map((p) => this._row(p)));
      if (this.cat) { this.map.fitBounds([[this.N.state.pos.x, this.N.state.pos.y], ...res.slice(0, 8).map((p) => [p.x, p.y])], 140); }
      return;
    }
    const home = this.N.poi('home');
    el.append(h('div', { class: 'nv-quick' },
      h('button', { class: 'nv-qb', onClick: () => { this.openPlace(home); this.directions(); } }, h('i', null, icon('home2', 28)), h('b', null, 'Home'), h('span', null, this._eta(home))),
      ...this.N.map.pois.filter((p) => p.cat === 'arena').slice(0, 2).map((p) => h('button', { class: 'nv-qb', onClick: () => { this.openPlace(p); this.directions(); } }, h('i', { class: 'arena' }, icon('arena', 28)), h('b', null, p.name), h('span', null, this._eta(p))))));
    if (this.N.saved.length) el.append(h('div', { class: 'nv-k' }, 'Saved'), ...this.N.saved.map((p) => this._row(p)));
    if (this.N.recents.length) el.append(h('div', { class: 'nv-k' }, 'Recent', h('button', { class: 'nv-clear', onClick: () => { this.N.recents = []; this.N._save(); this._results(); } }, 'Clear')), ...this.N.recents.map((p) => this._row({ ...p, recent: true })));
    else el.append(h('div', { class: 'nv-k' }, 'Nearby'), ...this.N.search('', null).filter((p) => p.cat !== 'home').slice(0, 6).map((p) => this._row(p)));
    el.append(h('div', { class: 'nv-tip' }, icon('info', 18), 'Long-press anywhere on the map to drop a pin'));
  }
  _eta(p) { const d = Math.hypot(p.x - this.N.state.pos.x, p.y - this.N.state.pos.y); return `${fmtMin(d / 11)} · ${OS.settings.dist(d * 1.3)}`; }
  _row(p) {
    const d = Math.hypot(p.x - this.N.state.pos.x, p.y - this.N.state.pos.y);
    return h('button', { class: 'nv-row', onClick: () => this.openPlace(p) },
      h('i', { class: `nv-cat c-${p.cat}` }, icon(p.recent ? 'clock' : p.icon || 'pin', 22)),
      h('div', { class: 'nv-row-t' }, h('b', null, p.name), h('span', null, `${CAT_LABEL[p.cat] || p.cat}${p.rating ? ` · ★ ${p.rating}` : ''}${p.open === false ? ' · Closed' : ''}`)),
      h('span', { class: 'nv-row-d' }, OS.settings.dist(d)));
  }
  openPlace(p) {
    this.place = p; this.view = 'place'; this.map.selected = p; this.routes = null; this.map.preview = null;
    this.map.follow = false;
    this.map.cam.x = p.x - (640 / 2) / this.map.cam.zoom * 0; this.map.cam.y = p.y;
    if (this.map.cam.zoom < 0.4) this.map.cam.zoom = 0.5;
    this.map.cam.x = p.x - 320 / this.map.cam.zoom; this.map.dirty = true;
    this._followBtn();
    this.render();
  }
  _placeView() {
    const p = this.place, saved = this.N.saved.some((s) => s.id === p.id || s.id === 'fav_' + p.id);
    const d = Math.hypot(p.x - this.N.state.pos.x, p.y - this.N.state.pos.y);
    this.panel.append(
      h('div', { class: 'nv-phead' }, iconButton('back', () => this.back(), { title: 'Back' }), h('div', { class: 'nv-ptitle' }, h('h2', null, p.name), h('span', null, `${CAT_LABEL[p.cat] || p.cat}${p.street ? ' · ' + p.street : ''}`))),
      h('div', { class: 'nv-pmeta' },
        p.rating ? h('span', null, icon('starFill', 18), p.rating) : null,
        p.open != null && p.cat !== 'pin' ? h('span', { class: p.open ? 'ok' : 'bad' }, p.open ? 'Open now' : 'Closed') : null,
        h('span', null, icon('navArrow', 18), OS.settings.dist(d)),
        h('span', null, icon('clock', 18), fmtMin(d * 1.3 / 11))),
      h('div', { class: 'nv-pacts' },
        button('Directions', { icon: 'route', onClick: () => this.directions() }),
        button(saved ? 'Saved' : 'Save', { variant: 'tonal', icon: saved ? 'starFill' : 'star', onClick: () => { if (saved) this.N.unsave(this.N.saved.find((s) => s.id === p.id || s.id === 'fav_' + p.id).id); else { this.N.saveDest(p); OS.ui.toast('Saved to your places'); } this.render(); } }),
        button('Share', { variant: 'tonal', icon: 'share', onClick: () => { OS.services.comms.quickCall(`Meet me at ${p.name}`); OS.ui.toast('Location sent to squad'); } })),
      p.cat === 'arena' ? h('div', { class: 'nv-pcard' }, icon('controller', 26), h('div', null, h('b', null, 'Live event venue'), h('span', null, 'Matches hosted here appear in Game Center')), button('Open', { small: true, variant: 'outline', onClick: () => OS.launch('gamecenter') })) : null,
      p.cat === 'garage' ? h('div', { class: 'nv-pcard' }, icon('wrench', 26), h('div', null, h('b', null, 'Tuning partner'), h('span', null, 'Dyno, alignment and paint services')), button('Configurator', { small: true, variant: 'outline', onClick: () => OS.launch('configurator') })) : null,
      p.cat === 'fuel' ? h('div', { class: 'nv-pcard' }, icon('bolt', 26), h('div', null, h('b', null, `${2 + (p.name.length % 6)} of 8 chargers free`), h('span', null, 'Up to 350 kW · CCS2')), null) : null);
  }
  directions() {
    const p = this.place; if (!p) return;
    const rs = this.N.plan(p);
    if (!rs.length) { OS.ui.toast('No route found'); return; }
    this.routes = rs; this.sel = 0; this.view = 'routes';
    this.map.preview = rs.map((x) => x.r); this.map.previewSel = 0;
    this.map.fitBounds(rs[0].r.pts.concat([[this.N.state.pos.x, this.N.state.pos.y]]), 130);
    this.render();
  }
  _routesView() {
    const p = this.place, rs = this.routes;
    const best = Math.min(...rs.map((x) => x.r.time));
    this.panel.append(
      h('div', { class: 'nv-phead' }, iconButton('back', () => this.back(), { title: 'Back' }), h('div', { class: 'nv-ptitle' }, h('h2', null, p.name), h('span', null, `From your location · ${rs.length} route${rs.length > 1 ? 's' : ''}`))),
      h('div', { class: 'nv-routes' }, ...rs.map((x, i) => {
        const via = this._via(x.r);
        const hw = x.r.edges.some((e) => this.N.map.edges[e].cls === 'highway');
        return h('button', { class: `nv-route ${i === this.sel ? 'on' : ''}`, onClick: () => { this.sel = i; this.map.previewSel = i; this.map.dirty = true; this.render(); } },
          h('div', { class: 'nv-r-t' }, h('b', { class: x.r.time === best ? 'best' : '' }, fmtMin(x.r.time)), h('span', null, OS.settings.dist(x.r.length))),
          h('div', { class: 'nv-r-s' }, h('span', null, MODE_LABEL[x.mode]), h('span', { class: 'dim' }, `via ${via}`)),
          h('div', { class: 'nv-r-tags' }, x.r.time === best ? h('em', { class: 'ok' }, 'Fastest') : h('em', null, `+${fmtMin(x.r.time - best)}`), hw ? h('em', null, 'Highway') : h('em', null, 'City roads'), h('em', null, `${x.r.maneuvers.length - 1} turns`)));
      })),
      h('div', { class: 'nv-start' }, h('div', null, h('span', { class: 'dim' }, 'Arrive at'), h('b', null, OS.settings.time(new Date(Date.now() + rs[this.sel].r.time * 1000 / this.N.simSpeed)))), button('Start', { icon: 'navArrow', cls: 'nv-go', onClick: () => this.start() })),
      h('div', { class: 'nv-steps-k' }, 'Steps'),
      h('div', { class: 'nv-steps' }, ...rs[this.sel].r.maneuvers.map((m) => h('div', { class: 'nv-step' }, icon(m.icon, 26), h('div', null, h('b', null, m.text), h('span', null, OS.settings.dist(m.at)))))));
  }
  _via(r) { const c = {}; r.edges.forEach((e) => { const ed = this.N.map.edges[e]; c[ed.name] = (c[ed.name] || 0) + ed.len; }); return Object.entries(c).sort((a, b) => b[1] - a[1])[0]?.[0] || ''; }

  // ---- guidance ----
  start() {
    const x = this.routes[this.sel];
    this.N.start(this.place, x.r);
    OS.audio.uiSound('unlock');
    this._enterGuidance();
  }
  _enterGuidance() {
    this.view = 'guide'; this.map.preview = null; this.map.selected = null; this.map.pin = null;
    this.map.follow = true; this.map.headingUp = true; this.map.cam.zoom = 0.75; this.map.opts.lookAhead = 140; this.map.opts.leftInset = 0;
    this.panel.classList.add('hidden');
    this.root.classList.add('nv-guiding');
    this._followBtn();
    this._navState();
  }
  _navState() {
    const st = this.N.state;
    if (this.view === 'guide' && !st.active) {
      this.root.classList.remove('nv-guiding');
      this.map.headingUp = false; this.map.opts.lookAhead = 0; this.map.opts.leftInset = 640; this.map.cam.zoom = 0.45;
      const dest = st.dest;
      this.view = 'place'; this.place = dest; this.render();
      if (dest && Math.hypot(dest.x - st.pos.x, dest.y - st.pos.y) < 120) {
        clear(this.panel).append(h('div', { class: 'nv-arrived' }, h('div', { class: 'nv-arr-ic' }, icon('arrive', 48)), h('h2', null, 'You have arrived'), h('div', { class: 'muted' }, dest.name), h('div', { class: 'nv-pacts' }, button('Done', { onClick: () => { this.view = 'browse'; this.place = null; this.render(); } }), dest.cat === 'arena' ? button('Find a match', { variant: 'tonal', icon: 'controller', onClick: () => OS.launch('gamecenter', { join: true }) }) : null)));
        OS.audio.uiSound('match');
      }
      this._followBtn();
      return;
    }
    this._guideTick();
  }
  _guideTick() {
    const st = this.N.state; if (!st.active || this.view !== 'guide') return;
    const n = st.next, a = st.after;
    const dist = n ? n.dist : 0;
    const key = `${n?.k}|${Math.round(dist / 10)}|${a?.k}`;
    if (key !== this._bk) {
      this._bk = key;
      clear(this.banner).append(
        h('div', { class: 'nv-b-main' }, h('div', { class: 'nv-b-ic' }, icon(n?.icon || 'straight', 64)), h('div', null, h('div', { class: 'nv-b-d' }, OS.settings.dist(dist)), h('div', { class: 'nv-b-s' }, n?.text || ''))),
        a && a.dist - dist < 400 ? h('div', { class: 'nv-b-then' }, 'Then', icon(a.icon, 26), h('span', null, a.street)) : null);
      if (n && dist < 60 && this._spoken !== n.k && OS.settings.get('navVoice') !== false) { this._spoken = n.k; OS.audio.uiSound('notify'); }
    }
    const T = OS.services.vehicle.telemetry;
    const over = T.speed > st.speedLimit + 5;
    this.speedEl.innerHTML = `<div class="nv-sl"><span>${OS.settings.speed(st.speedLimit, false)}</span></div><div class="nv-cur ${over ? 'over' : ''}"><b>${OS.settings.speed(T.speed, false)}</b><span>${OS.settings.speedUnit()}</span></div>`;
    const gkey = Math.round(st.remaining / 50) + '|' + Math.round(st.remainingTime / 30);
    if (gkey !== this._gk) {
      this._gk = gkey;
      clear(this.guideBar).append(
        h('div', { class: 'nv-g-eta' }, h('b', null, OS.settings.time(new Date(Date.now() + st.remainingTime * 1000 / this.N.simSpeed))), h('span', null, 'arrival')),
        h('div', { class: 'nv-g-sep' }),
        h('div', { class: 'nv-g-x' }, h('b', null, fmtMin(st.remainingTime / this.N.simSpeed)), h('span', null, OS.settings.dist(st.remaining))),
        h('div', { class: 'nv-g-street' }, icon('route', 20), h('span', null, st.street), h('em', null, st.dest?.name)),
        iconButton('list', () => this._stepsSheet(), { title: 'Steps' }),
        iconButton('volume', () => { const v = OS.settings.get('navVoice') !== false; OS.settings.set('navVoice', !v); OS.ui.toast(v ? 'Guidance prompts muted' : 'Guidance prompts on'); }, { title: 'Voice' }),
        button('End', { variant: 'danger', icon: 'close', onClick: () => this._confirmEnd() }));
    }
  }
  _stepsSheet() {
    const st = this.N.state, r = st.route; if (!r) return;
    OS.ui.sheet(`Route to ${st.dest.name}`, h('div', { class: 'nv-steps sheet' }, ...r.maneuvers.filter((m) => m.at > st.s).map((m) => h('div', { class: 'nv-step' }, icon(m.icon, 26), h('div', null, h('b', null, m.text), h('span', null, OS.settings.dist(m.at - st.s)))))));
  }
  async _confirmEnd() {
    if (await OS.ui.confirm('End navigation?', `You’re ${OS.settings.dist(this.N.state.remaining)} from ${this.N.state.dest?.name}.`, 'End route', true)) this.N.stop(false);
  }
}
