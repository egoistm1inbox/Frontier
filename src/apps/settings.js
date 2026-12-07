// Settings: system preferences (display, style, fonts, sound, notifications, apps, units, accessibility, system, developer).
import { OS } from '../os/system.js';
import { App, appBar, useCss } from '../os/app.js';
import { h, icon, appIcon, clear, toggle, segmented, slider, row, section, ViewStack, button, avatar, live, liveSetting } from '../os/ui.js';
import { ACCENTS, FONTS, THEMES, WALLPAPERS, ICON_SHAPES } from '../os/settings.js';
import { gpuInfo } from '../gfx/gpu.js';
import { glyph } from '../os/glyphs.js';
import { COINS, coinSvg } from '../services/wallet.js';

const VEHICLE_PREVIEW = new URL('../../assets/wallpaper/vehicle.jpg', import.meta.url).href;

const PAGES = [
  { id: 'network', title: 'Network & connections', icon: 'wifi', sub: 'Wi-Fi, Bluetooth, location' },
  { id: 'display', title: 'Display', icon: 'sun', sub: 'Theme, brightness, night light' },
  { id: 'style', title: 'Wallpaper & style', icon: 'palette', sub: 'Accent colour, wallpaper, icons' },
  { id: 'fonts', title: 'Fonts & text', icon: 'text', sub: 'Typeface, size, weight' },
  { id: 'sound', title: 'Sound', icon: 'volume', sub: 'Volume, mix, system sounds' },
  { id: 'notifications', title: 'Notifications', icon: 'bell', sub: 'Heads-up, do not disturb' },
  { id: 'apps', title: 'Apps', icon: 'apps', sub: 'Installed apps, permissions, storage' },
  { id: 'units', title: 'Units & region', icon: 'globe', sub: 'Speed, temperature, pressure, clock' },
  { id: 'access', title: 'Accessibility', icon: 'accessibility', sub: 'Contrast, touch targets, motion' },
  { id: 'profile', title: 'Driver profile', icon: 'person', sub: 'Name, lock screen' },
  { id: 'system', title: 'System', icon: 'info', sub: 'About, renderer, reset' },
];

export default class SettingsApp extends App {
  onCreate(intent) {
    useCss('settings');
    this.page = 'display';
    this.rail = h('nav', { class: 'rail' });
    this.bar = appBar({ title: 'Settings', onBack: () => this.onBack() });
    this.stackRoot = h('div', { class: 'set-main' });
    this.stack = new ViewStack(this.stackRoot);
    this.search = h('input', { class: 'field set-search', placeholder: 'Search settings', oninput: () => this._renderRail() });
    this.root.append(this.bar, h('div', { class: 'split' }, h('div', { class: 'set-railwrap' }, h('div', { class: 'set-searchwrap' }, this.search), this.rail), this.stackRoot));
    this.listen('settings', () => this._refresh());
    this.listen('packages:changed', () => this._refresh());
    this.onIntent(intent);
    if (!this.stack.depth) this.go(this.page);
  }
  onIntent(intent) {
    if (intent?.page === 'appinfo' && intent.app) { this.go('apps'); this.appInfo(intent.app); }
    else if (intent?.page) this.go(intent.page);
  }
  onBack() {
    if (this.stack.depth > 1) { this.stack.pop(); this._syncBar(); return true; }
    return false;
  }
  _syncBar() { const top = this.stack.top; this.bar.setTitle(top?.meta.title || 'Settings', top?.meta.sub || ''); this.bar.showBack(this.stack.depth > 1); }
  _renderRail() {
    const q = this.search.value.trim().toLowerCase();
    clear(this.rail).append(...PAGES.filter((p) => !q || (p.title + ' ' + p.sub).toLowerCase().includes(q)).map((p) =>
      h('button', { class: `rail-item ${p.id === this.page ? 'on' : ''}`, onClick: () => this.go(p.id) }, icon(p.icon, 26), p.title)),
    OS.settings.get('developer') ? h('button', { class: `rail-item ${this.page === 'dev' ? 'on' : ''}`, onClick: () => this.go('dev') }, icon('code', 26), 'Developer options') : null);
  }
  go(id) {
    this.page = id;
    this._renderRail();
    const meta = PAGES.find((p) => p.id === id) || { title: 'Developer options' };
    this.stack.reset(this._build(id), { title: meta.title, id });
    this._syncBar();
  }
  _refresh() {
    // rebuild current root page in place to reflect external changes (keeps sub-pages)
    if (this._busy) return;
    const top = this.stack.stack[0]; if (!top || this.stack.depth > 1) return;
    const el = this._build(top.meta.id); const sc = top.el.scrollTop;
    top.el.replaceChildren(el); top.el.scrollTop = sc;
  }
  set(k, v) { this._busy = true; OS.settings.set(k, v); this._busy = false; }
  sw(title, key, subtitle, ic) { return row({ icon: ic, title, subtitle, trailing: liveSetting(toggle(OS.settings.get(key), (v) => this.set(key, v)), key), onClick: (e) => e.currentTarget.querySelector('.switch')?.click() }); }
  page_(...kids) { return h('div', { class: 'set-page' }, ...kids); }

  _build(id) {
    const S = OS.settings, fn = this['p_' + id];
    return fn ? fn.call(this, S) : this.page_(h('div', { class: 'empty' }, 'Not found'));
  }
  p_network(S) {
    const nets = [['Frontier-Pit-5G', 4, true], ['Arena Guest', 3, false], ['Garage_IoT', 2, true], ['Paddock-Media', 1, true]];
    return this.page_(
      section('Wireless', this.sw('Wi-Fi', 'wifi', S.get('wifi') ? 'Connected to Frontier-Pit-5G' : 'Off', 'wifi'),
        S.get('wifi') ? h('div', { class: 'set-nets' }, ...nets.map(([n, bars, lock], i) => row({ icon: 'wifi', title: n, subtitle: i === 0 ? 'Connected · 866 Mbps' : lock ? 'Secured' : 'Open', trailing: i === 0 ? icon('check', 22) : lock ? icon('lock', 20) : null, onClick: i ? async () => { const pw = lock ? await OS.ui.prompt(`Connect to ${n}`, '', 'Password') : ''; if (pw !== null) OS.ui.toast(`Connecting to ${n}…`); } : null }))) : null),
      section('Bluetooth', this.sw('Bluetooth', 'bluetooth', S.get('bluetooth') ? 'Visible as “Controlled Integrator”' : 'Off', 'bluetooth'),
        S.get('bluetooth') ? row({ icon: 'headset', title: 'Team headset', subtitle: 'Connected · Comms audio', trailing: h('span', { class: 'set-batt' }, '86%') }) : null,
        S.get('bluetooth') ? row({ icon: 'phone', title: 'Driver phone', subtitle: 'Paired' }) : null),
      section('Location', this.sw('Use location', 'location', 'Navigation, proximity comms and nearby lobbies', 'location')),
      section('Mobile data', row({ icon: 'signal', title: 'Frontier Connect', subtitle: '5G · 18.2 GB used this month' })));
  }
  p_display(S) {
    const themes = h('div', { class: 'theme-grid' }, ...THEMES.map((t) => h('button', { class: `theme-card t-${t.id} ${S.get('theme') === t.id ? 'on' : ''}`, onClick: () => { this.set('theme', t.id); this._refresh(); } },
      h('div', { class: 'tc-prev' }, h('i'), h('i'), h('i')), h('span', null, t.name))));
    return this.page_(
      section('Theme', h('div', { class: 'set-pad' }, themes)),
      section('Brightness', h('div', { class: 'set-pad' }, liveSetting(slider({ label: 'Screen brightness', min: 0.3, max: 1, step: 0.01, value: S.get('brightness'), fmt: (v) => Math.round(v * 100) + '%', onInput: (v) => this.set('brightness', v) }), 'brightness')),
        this.sw('Night light', 'nightLight', 'Tint the screen amber to reduce glare at night', 'moon'),
        this.sw('Eco mode', 'ecoMode', 'Reduce animation and power usage', 'leaf')),
      section('Home screen',
        h('div', { class: 'set-pad' }, liveSetting(slider({ label: 'Wallpaper brightness', min: 0.3, max: 1.4, step: 0.01, value: S.get('wallpaperDim'), fmt: (v) => Math.round(v * 100) + '%', onInput: (v) => this.set('wallpaperDim', v) }), 'wallpaperDim'))));
  }
  p_style(S) {
    const sw = h('div', { class: 'accent-grid' }, ...ACCENTS.map((a) => h('button', { class: `accent-sw ${S.get('accentId') === a.id ? 'on' : ''}`, title: a.name, onClick: () => { this.set({ accentId: a.id, accent: a.accent, accent2: a.accent2 }); this._refresh(); } },
      h('span', { class: 'as-dot', style: { background: a.accent } }), h('span', null, a.name))));
    const custom = h('input', { type: 'color', class: 'color-in', value: S.get('accent'), onchange: (e) => this.set({ accentId: 'custom', accent: e.target.value }) });
    const photo = S.get('wallpaperPhoto'), G = OS.services.gallery;
    const walls = h('div', { class: 'wall-grid' }, ...WALLPAPERS.map((w) => h('button', { class: `wall-card w-${w.id} ${!photo && S.get('wallpaper') === w.id ? 'on' : ''}`, onClick: () => { this.set({ wallpaper: w.id, wallpaperPhoto: '', homeWall: 'image' }); this._refresh(); } }, h('div', { class: 'wc-prev', style: w.css ? { background: w.css } : null }), h('span', null, w.name))));
    // photo wallpapers from the Gallery (current photo first, then the built-in set)
    const ids = [...new Set([photo, ...G.list('wallpapers').map((p) => p.id)].filter(Boolean))].slice(0, 8);
    const photos = h('div', { class: 'wall-grid wall-photos' }, ...ids.map((id) => {
      const p = G.get(id); if (!p) return null;
      const prev = h('div', { class: 'wc-prev' }); G.url(id, true).then((u) => { if (u) prev.style.backgroundImage = `url("${u}")`; });
      return h('button', { class: `wall-card ${photo === id ? 'on' : ''}`, onClick: () => { this.set({ wallpaperPhoto: id, homeWall: 'image' }); this._refresh(); } }, prev, h('span', null, p.title));
    }));
    const lock = S.get('lockPhoto');
    const shapes = h('div', { class: 'shape-grid' }, ...ICON_SHAPES.map((s) => h('button', { class: `shape-card ${S.get('iconShape') === s.id ? 'on' : ''}`, onClick: () => { this.set('iconShape', s.id); this._refresh(); } }, (() => { const ic = appIcon('gallery', 72, 'sc-ico'); ic.style.borderRadius = s.radius; return ic; })(), h('span', null, s.name))));
    return this.page_(
      section('Accent colour', h('div', { class: 'set-pad' }, sw), row({ icon: 'brush', title: 'Custom accent', subtitle: 'Pick any colour', trailing: custom })),
      this._wallSection(S, photos, walls, photo, lock),
      section('Icon shape', h('div', { class: 'set-pad' }, shapes)),
      section('Icons', h('div', { class: 'set-pad' }, liveSetting(slider({ label: 'Icon size', min: 80, max: 132, step: 4, value: S.get('iconSize'), unit: 'px', onInput: (v) => this.set('iconSize', v) }), 'iconSize')),
        this.sw('Show app labels', 'iconLabels', null, 'text')));
  }
  /** Wallpaper sources: home = Vehicle (3D car) or Image; lock = Same as home, Vehicle or Image. */
  _wallSection(S, photos, walls, photo, lock) {
    const G = OS.services.gallery, home = S.get('homeWall') === 'vehicle' ? 'vehicle' : 'image', lw = S.get('lockWall') || 'home';
    const src = (on, title, sub, prev, onClick) => h('button', { class: `wsrc ${on ? 'on' : ''}`, onClick }, prev, h('div', { class: 'wsrc-t' }, h('b', null, title), h('span', null, sub)), h('i', { class: 'wsrc-dot' }));
    const carPrev = () => h('div', { class: 'wsrc-prev car', style: { backgroundImage: `url("${VEHICLE_PREVIEW}")` } }, h('em', null, '3D'));
    const imgPrev = (id, fallback) => { const d = h('div', { class: 'wsrc-prev' }); if (id) G.url(id, true).then((u) => { if (u) d.style.backgroundImage = `url("${u}")`; }); else d.style.background = fallback; return d; };
    const solid = (WALLPAPERS.find((w) => w.id === S.get('wallpaper')) || WALLPAPERS[0]).css || '#141517';
    const homeSrc = h('div', { class: 'wsrc-row' },
      src(home === 'vehicle', 'Vehicle', 'Your car in 3D, with your paint', carPrev(), () => this.set('homeWall', 'vehicle')),
      src(home === 'image', 'Image', photo ? G.get(photo)?.title || 'Photo' : 'Solid colour', imgPrev(photo, solid), () => this.set('homeWall', 'image')));
    const lockSrc = h('div', { class: 'wsrc-row three' },
      src(lw === 'home', 'Same as home', home === 'vehicle' ? 'Vehicle' : 'Home image', home === 'vehicle' ? carPrev() : imgPrev(photo, solid), () => this.set('lockWall', 'home')),
      src(lw === 'vehicle', 'Vehicle', 'Your car in 3D', carPrev(), () => this.set('lockWall', 'vehicle')),
      src(lw === 'image', 'Image', lock ? G.get(lock)?.title || 'Photo' : 'Pick a photo', imgPrev(lock, 'var(--surface2)'), () => { if (!lock) OS.launch('gallery', { pick: 'wallpaper' }); else this.set('lockWall', 'image'); }));
    const cam = h('div', { class: 'set-pad' }, h('div', { class: 'sl-head' }, h('span', null, 'Vehicle camera')),
      liveSetting(segmented([{ value: 'cinematic', label: 'Cinematic shots', icon: 'camera' }, { value: 'turntable', label: 'Turntable', icon: 'refresh' }], S.get('vehicleCam'), (v) => this.set('vehicleCam', v)), 'vehicleCam'));
    const usesVehicle = home === 'vehicle' || lw === 'vehicle';
    return h('div', null,
      section('Home screen wallpaper', h('div', { class: 'set-pad' }, homeSrc),
        home === 'image' ? h('div', { class: 'set-pad' }, h('div', { class: 'set-sub' }, 'Photos'), photos, h('div', { class: 'set-sub' }, 'Solid colours'), walls) : null,
        home === 'image' ? row({ icon: 'image', title: 'Choose from Gallery', subtitle: photo ? `Home: ${G.get(photo)?.title || 'Photo'}` : 'Use any photo, imported picture or vehicle render', trailing: icon('forward', 22), onClick: () => OS.launch('gallery', { pick: 'wallpaper' }) }) : null),
      section('Lock screen wallpaper', h('div', { class: 'set-pad' }, lockSrc),
        lw === 'image' ? row({ icon: 'image', title: 'Change lock screen photo', subtitle: lock ? G.get(lock)?.title || 'Photo' : 'Pick a photo', trailing: icon('forward', 22), onClick: () => OS.launch('gallery', { pick: 'wallpaper' }) }) : null,
        row({ icon: 'lock', title: 'Preview lock screen', subtitle: 'Lock now — swipe up or tap to unlock', trailing: icon('forward', 22), onClick: () => OS.lock?.() })),
      usesVehicle ? section('Vehicle wallpaper', cam,
        row({ icon: 'palette', title: 'Paint', subtitle: 'The wallpaper always shows your current paint and livery', trailing: icon('forward', 22), onClick: () => OS.launch('paint') })) : null);
  }
  p_fonts(S) {
    const prev = h('div', { class: 'font-preview' }, h('div', { class: 'fp-big' }, '128 km/h'), h('div', null, 'The quick brown fox jumps over the lazy dog. 0123456789'));
    return this.page_(
      section('Preview', h('div', { class: 'set-pad' }, prev)),
      section('Typeface', ...FONTS.map((f) => row({ title: h('span', { style: { fontFamily: f.stack, fontSize: '23px' } }, f.name), subtitle: h('span', { style: { fontFamily: f.stack } }, 'Aa Bb Cc 123'), trailing: S.get('font') === f.id ? icon('check', 24) : null, onClick: () => { this.set('font', f.id); this._refresh(); } }))),
      section('Size & weight', h('div', { class: 'set-pad' }, liveSetting(slider({ label: 'Font size', min: 0.85, max: 1.3, step: 0.05, value: S.get('fontScale'), fmt: (v) => Math.round(v * 100) + '%', onChange: (v) => this.set('fontScale', v) }), 'fontScale')),
        h('div', { class: 'set-pad' }, h('div', { class: 'sl-head' }, h('span', null, 'Font weight')), liveSetting(segmented([{ value: 300, label: 'Light' }, { value: 400, label: 'Regular' }, { value: 500, label: 'Medium' }], S.get('fontWeight'), (v) => this.set('fontWeight', v)), 'fontWeight')),
        this.sw('Bold text', 'boldText', null, 'text')));
  }
  p_sound(S) {
    const A = OS.audio;
    const mix = (k, label, ic) => h('div', { class: 'set-pad set-mix' }, icon(ic, 24), live(slider({ label, min: 0, max: 1, step: 0.01, value: A.mix[k], fmt: (v) => Math.round(v * 100) + '%', onInput: (v) => A.setMix(k, v) }), 'audio:mix', () => A.mix[k]));
    return this.page_(
      section('Volume', h('div', { class: 'set-pad set-mix' }, icon('volume', 24), live(slider({ label: 'Master volume', min: 0, max: 1, step: 0.01, value: A.master, fmt: (v) => Math.round(v * 100) + '%', onInput: (v) => A.setMaster(v) }), 'audio:master', () => A.master)),
        mix('engine', 'Engine & exhaust', 'engine'), mix('comms', 'Team comms', 'headset'), mix('alerts', 'Alerts & notifications', 'bell'), mix('ui', 'System sounds', 'apps')),
      section('System sounds', this.sw('Touch sounds', 'uiSounds', 'Play a click on taps', 'wave'),
        row({ icon: 'bell', title: 'Test notification sound', onClick: () => A.uiSound('notify') }),
        row({ icon: 'flag', title: 'Test match alert', onClick: () => A.uiSound('match') })));
  }
  p_notifications(S) {
    return this.page_(
      section('General', this.sw('Heads-up notifications', 'headsUp', 'Show banners on top of apps', 'bell'), this.sw('Do not disturb', 'dnd', 'Silence notifications and banners', 'bellOff')),
      section('Per app', ...OS.packages.list().map((p) => row({ appIconName: p.icon, title: p.name, subtitle: OS.notifications.muted.has(p.id) ? 'Muted' : 'Allowed', trailing: toggle(!OS.notifications.muted.has(p.id), (v) => { OS.notifications.setMuted(p.id, !v); this._refresh(); }) }))),
      section('History', row({ icon: 'trash', title: 'Clear all notifications', subtitle: `${OS.notifications.list.length} in shade`, onClick: () => { OS.notifications.clearAll(); OS.ui.toast('Notifications cleared'); this._refresh(); } })));
  }
  p_apps(S) {
    const list = OS.packages.list();
    return this.page_(
      h('div', { class: 'set-apps-head' }, h('div', null, h('b', null, list.length), ' apps installed'), button('Get more apps', { variant: 'tonal', icon: 'store', onClick: () => OS.launch('store') })),
      section('', ...list.map((p) => row({ appIconName: p.icon, title: p.name, subtitle: `v${OS.packages.version(p.id)} · ${p.size} MB${OS.wm.isRunning(p.id) ? ' · Running' : ''}`, trailing: icon('forward', 22), onClick: () => this.appInfo(p.id) }))));
  }
  appInfo(id) {
    const p = OS.packages.get(id); if (!p) return;
    const perms = ['mic', 'location', 'camera'].map((k) => [k, OS.storage.get(`perm.${id}.${k}`, null)]).filter(([, v]) => v !== null);
    const build = () => h('div', { class: 'set-page' },
      h('div', { class: 'appinfo-head' }, appIcon(p.icon, 120), h('div', null, h('h2', null, p.name), h('div', { class: 'muted' }, `${p.dev} · v${OS.packages.version(id)}`), h('div', { class: 'dim' }, p.category))),
      h('div', { class: 'appinfo-actions' },
        button('Open', { icon: 'forward', variant: 'tonal', onClick: () => OS.launch(id) }),
        button('Force stop', { icon: 'close', variant: 'tonal', disabled: !OS.wm.isRunning(id), onClick: () => { OS.wm.close(id); OS.ui.toast(`${p.name} stopped`); rebuild(); } }),
        p.system ? null : button('Uninstall', { icon: 'trash', variant: 'danger', onClick: async () => { if (await OS.ui.confirm(`Uninstall ${p.name}?`, 'The app and its data will be removed.', 'Uninstall', true)) { OS.packages.uninstall(id); this.stack.pop(); this._syncBar(); } } })),
      section('Storage', row({ icon: 'storage', title: 'App size', trailing: `${p.size} MB` }), row({ icon: 'folder', title: 'User data', trailing: `${(JSON.stringify(Object.keys(localStorage).filter((k) => k.includes('app.' + id)).map((k) => localStorage[k])).length / 1024).toFixed(1)} KB` }),
        row({ icon: 'trash', title: 'Clear storage', subtitle: 'Delete all app data and settings', onClick: async () => { if (await OS.ui.confirm(`Clear ${p.name} data?`, 'All saved data for this app will be deleted.', 'Clear', true)) { OS.wm.close(id); OS.storage.clearPrefix('app.' + id); OS.ui.toast('Storage cleared'); rebuild(); } } })),
      section('Notifications', row({ icon: 'bell', title: 'Allow notifications', trailing: toggle(!OS.notifications.muted.has(id), (v) => OS.notifications.setMuted(id, !v)) })),
      section('Permissions', ...(perms.length ? perms.map(([k, v]) => row({ icon: { mic: 'mic', location: 'location', camera: 'camera' }[k], title: { mic: 'Microphone', location: 'Location', camera: 'Camera' }[k], subtitle: v ? 'Allowed while in use' : 'Not allowed', trailing: button('Reset', { variant: 'text', small: true, onClick: () => { OS.storage.remove(`perm.${id}.${k}`); rebuild(); } }) })) : [h('div', { class: 'set-none' }, 'No permissions requested')])),
      section('About', row({ icon: 'info', title: 'Version', trailing: OS.packages.version(id) }), row({ icon: 'download', title: 'Installed', trailing: OS.packages.installedAt?.[id] ? new Date(OS.packages.installedAt[id]).toLocaleDateString() : 'Factory' })));
    let page;
    const rebuild = () => page.replaceChildren(build());
    page = this.stack.push(build(), { title: 'App info', sub: p.name });
    this._syncBar();
  }
  p_units(S) {
    const seg = (label, key, opts, ic) => row({ icon: ic, title: label, trailing: liveSetting(segmented(opts, S.get(key), (v) => this.set(key, v)), key) });
    return this.page_(section('Units',
      seg('Speed', 'speedUnit', [{ value: 'kmh', label: 'km/h' }, { value: 'mph', label: 'mph' }], 'gauge'),
      seg('Distance', 'distUnit', [{ value: 'km', label: 'km' }, { value: 'mi', label: 'miles' }], 'route'),
      seg('Temperature', 'tempUnit', [{ value: 'c', label: '°C' }, { value: 'f', label: '°F' }], 'sun'),
      seg('Tyre pressure', 'pressureUnit', [{ value: 'psi', label: 'psi' }, { value: 'bar', label: 'bar' }, { value: 'kpa', label: 'kPa' }], 'tire')),
    section('Time & region', seg('Clock', 'clock24', [{ value: true, label: '24-hour' }, { value: false, label: '12-hour' }], 'clock'),
      seg('Region', 'language', [{ value: 'en-GB', label: 'UK' }, { value: 'en-US', label: 'US' }, { value: 'de-DE', label: 'DE' }], 'globe'),
      row({ icon: 'clock', title: 'Current time', trailing: `${S.time(new Date(), true)} · ${S.date()}` })));
  }
  p_access(S) {
    return this.page_(
      section('Vision', this.sw('High contrast text', 'highContrast', null, 'eye'), this.sw('Reduce transparency', 'reduceTransparency', 'Solid panels instead of blur', 'layers')),
      section('Interaction', this.sw('Large touch targets', 'largeTouch', 'Easier tapping while driving', 'target')),
      section('Motion', row({ icon: 'refresh', title: 'Animations', trailing: liveSetting(segmented([{ value: 'full', label: 'Full' }, { value: 'reduced', label: 'Reduced' }, { value: 'off', label: 'Off' }], S.get('animations'), (v) => this.set('animations', v)), 'animations') })));
  }
  p_profile(S) {
    return this.page_(
      h('div', { class: 'profile-card' }, avatar(S.get('driverName'), 110, 'var(--accent)'), h('div', null, h('h2', null, S.get('driverName')), h('div', { class: 'muted' }, `Level 42 · SR ${OS.services.match.state.rating}`), h('div', { class: 'dim' }, OS.services.vehicle.config.name))),
      section('Profile', row({ icon: 'edit', title: 'Driver name', subtitle: S.get('driverName'), trailing: icon('forward', 22), onClick: async () => { const n = await OS.ui.prompt('Driver name', S.get('driverName')); if (n && n.trim()) this.set('driverName', n.trim().slice(0, 20)); this._refresh(); } })),
      section('Security', this.sw('Lock screen on start', 'lockScreen', 'Show the lock screen when the vehicle starts', 'lock')));
  }
  p_system(S) {
    let taps = 0;
    return this.page_(
      h('div', { class: 'about-card' }, h('div', { class: 'about-logo' }, 'FRONTIER'), h('div', { class: 'muted' }, `${OS.name} ${OS.version}`)),
      section('About', row({ icon: 'info', title: 'OS version', trailing: OS.version }),
        row({ icon: 'code', title: 'Build number', subtitle: OS.build, onClick: () => { if (S.get('developer')) { OS.ui.toast('You are already a developer'); return; } taps++; if (taps >= 7) { this.set('developer', true); OS.ui.toast('You are now a developer!'); this._renderRail(); } else if (taps >= 3) OS.ui.toast(`${7 - taps} steps away from being a developer`); } }),
        row({ icon: 'chip', title: 'Graphics', trailing: `${gpuInfo.backend}${gpuInfo.vendor ? ' · ' + gpuInfo.vendor : ''}` }),
        row({ icon: 'storage', title: 'Storage used', trailing: `${(JSON.stringify(localStorage).length / 1024).toFixed(0)} KB` }),
        row({ icon: 'car', title: 'Vehicle', trailing: OS.services.vehicle.config.name })),
      section('Updates', row({ icon: 'update', title: 'System update', subtitle: 'Your system is up to date', onClick: () => OS.ui.toast('Checking for updates… System is up to date') }),
        row({ icon: 'store', title: 'App updates', subtitle: `${OS.packages.updates().length} available`, trailing: icon('forward', 22), onClick: () => OS.launch('store', { tab: 'updates' }) })),
      section('Reset', row({ icon: 'refresh', title: 'Reset settings', subtitle: 'Restore display, sound and style defaults', onClick: async () => { if (await OS.ui.confirm('Reset all settings?', 'Theme, fonts, units and other preferences will return to defaults.', 'Reset', true)) { OS.settings.reset(); this._refresh(); } } }),
        row({ icon: 'trash', title: 'Factory reset', subtitle: 'Erase all data, apps and layouts', cls: 'danger-row', onClick: async () => { if (await OS.ui.confirm('Factory reset?', 'Everything will be erased and the system will restart.', 'Erase everything', true)) { OS.storage.wipe(); location.reload(); } } })));
  }
  /** Fixed exchange rates (value of one coin in Credits) — editable here only. */
  _rateRows() {
    const W = OS.services.wallet;
    return COINS.filter((c) => c.id !== 'CR').map((c) => row({ title: `${c.name} (${c.id})`, subtitle: `${W.isDefault(c.id) ? 'Default' : 'Edited'} · ${c.use}`,
      trailing: h('span', { style: { display: 'flex', alignItems: 'center', gap: '12px' } }, h('b', { style: { fontWeight: 500, fontVariantNumeric: 'tabular-nums' } }, `${W.price(c.id)} CR`), h('span', { html: coinSvg(c.id, 32), style: { display: 'flex' } })),
      onClick: async () => {
        const v = await OS.ui.prompt(`1 ${c.id} = ? CR`, String(W.price(c.id)), String(c.price));
        if (v == null) return;
        const n = parseFloat(String(v).replace(',', '.'));
        if (!(n > 0)) { OS.ui.toast('Enter a number above 0'); return; }
        W.setPrice(c.id, n); OS.ui.toast(`${c.name} set to ${n} CR`); this.go('dev');
      } }));
  }
  p_dev(S) {
    return this.page_(
      section('Developer options', this.sw('Developer mode', 'developer', null, 'code')),
      section('Rendering', row({ icon: 'chip', title: 'Renderer', subtitle: 'Takes effect after restart', trailing: liveSetting(segmented([{ value: 'auto', label: 'Auto' }, { value: 'canvas', label: 'Canvas2D' }], S.get('renderer'), (v) => this.set('renderer', v)), 'renderer') }),
        this.sw('Show FPS counter', 'showFps', null, 'gauge'), this.sw('Show layout bounds', 'layoutBounds', null, 'grid'), this.sw('Show touches', 'showTouches', null, 'target')),
      section('Animation', h('div', { class: 'set-pad' }, liveSetting(slider({ label: 'Animation scale', min: 0.5, max: 3, step: 0.5, value: S.get('animScale'), fmt: (v) => v + '×', onChange: (v) => this.set('animScale', v) }), 'animScale'))),
      section('Exchange rates', ...this._rateRows(),
        row({ icon: 'refresh', title: 'Restore default rates', subtitle: 'Back to the values built into the Exchange', onClick: () => { OS.services.wallet.resetPrices(); OS.ui.toast('Exchange rates restored'); this.go('dev'); } })),
      section('Simulation', row({ icon: 'flag', title: 'Trigger matchmaking', subtitle: 'Start a ranked search', onClick: () => OS.services.match.find('ranked') }),
        row({ icon: 'bell', title: 'Post test notification', onClick: () => OS.notifications.post({ app: 'settings', title: 'Test notification', text: 'This is a test from developer options', action: { app: 'settings', intent: { page: 'dev' } } }) }),
        row({ icon: 'refresh', title: 'Restart system UI', onClick: () => location.reload() })));
  }
}
