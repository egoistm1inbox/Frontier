// System overlays: toasts, dialogs, context menus, bottom sheets, permission prompts, volume HUD.
import { OS } from './system.js';
import { h, icon, appIcon, clear } from './ui.js';

export class Overlay {
  constructor(root) {
    this.root = root;
    this.toastBox = h('div', { class: 'toast-box' });
    this.root.append(this.toastBox);
  }
  toast(msg, ms = 2400) {
    const t = h('div', { class: 'toast' }, msg);
    this.toastBox.append(t);
    requestAnimationFrame(() => t.classList.add('in'));
    setTimeout(() => { t.classList.remove('in'); setTimeout(() => t.remove(), 300); }, ms);
  }
  _scrim(onClose, cls = '') {
    const scrim = h('div', { class: `scrim ${cls}` });
    this.root.append(scrim);
    requestAnimationFrame(() => scrim.classList.add('in'));
    let removeBack;
    const close = (v) => { removeBack?.(); scrim.classList.remove('in'); setTimeout(() => scrim.remove(), 220); onClose?.(v); };
    removeBack = OS.wm.pushBackHandler(() => close(undefined));
    scrim.addEventListener('pointerdown', (e) => { if (e.target === scrim) { removeBack(); removeBack = null; close(undefined); } });
    return { scrim, close: (v) => { if (removeBack) { removeBack(); removeBack = null; } scrim.classList.remove('in'); setTimeout(() => scrim.remove(), 220); onClose?.(v); } };
  }
  /** AlertDialog. actions: [{label, value, variant}] → Promise<value> */
  dialog({ title, message, body, icon: ic, actions = [{ label: 'OK', value: true, variant: 'filled' }] }) {
    return new Promise((resolve) => {
      let done = false;
      const fin = (v) => { if (!done) { done = true; resolve(v); } };
      const { scrim, close } = this._scrim(fin);
      const box = h('div', { class: 'dialog' },
        ic ? h('div', { class: 'dlg-ic' }, icon(ic, 36)) : null,
        title ? h('h2', { class: 'dlg-title' }, title) : null,
        message ? h('p', { class: 'dlg-msg' }, message) : null,
        body || null,
        h('div', { class: 'dlg-actions' }, ...actions.map((a) => h('button', { class: `btn btn-${a.variant || 'text'}`, onClick: () => close(a.value) }, a.label))));
      scrim.append(box);
    });
  }
  confirm(title, message, okLabel = 'OK', danger = false) {
    return this.dialog({ title, message, actions: [{ label: 'Cancel', value: false, variant: 'text' }, { label: okLabel, value: true, variant: danger ? 'danger' : 'filled' }] });
  }
  prompt(title, value = '', placeholder = '') {
    const input = h('input', { class: 'field', value, placeholder });
    setTimeout(() => input.focus(), 50);
    return this.dialog({ title, body: input, actions: [{ label: 'Cancel', value: null }, { label: 'Save', value: '__ok', variant: 'filled' }] }).then((v) => (v === '__ok' ? input.value : null));
  }
  permission(appId, perm, desc) {
    const pkg = OS.packages.get(appId);
    const key = `perm.${appId}.${perm}`;
    const saved = OS.storage.get(key, null);
    if (saved != null) return Promise.resolve(saved);
    return new Promise((resolve) => {
      const { scrim, close } = this._scrim((v) => { if (v != null) OS.storage.set(key, v === 'always' || v === 'once'); resolve(v === 'always' || v === 'once'); });
      scrim.append(h('div', { class: 'dialog perm' },
        h('div', { class: 'dlg-ic' }, appIcon(pkg?.icon || 'default', 64)),
        h('h2', { class: 'dlg-title' }, `Allow ${pkg?.name || appId} to ${desc}?`),
        h('div', { class: 'perm-actions' },
          h('button', { class: 'btn btn-tonal', onClick: () => close('always') }, 'While using the app'),
          h('button', { class: 'btn btn-tonal', onClick: () => close('once') }, 'Only this time'),
          h('button', { class: 'btn btn-tonal', onClick: () => close('deny') }, "Don't allow"))));
    });
  }
  /** Context menu anchored to a stage point. items: [{label, icon, onClick, danger}] */
  menu(anchorEl, items, opts = {}) {
    const { scrim, close } = this._scrim(null, 'clear');
    const r = OS.stageRect(anchorEl);
    const m = h('div', { class: 'menu' }, ...items.map((it) => it === '-' ? h('div', { class: 'menu-sep' }) : h('button', { class: `menu-item ${it.danger ? 'danger' : ''}`, disabled: it.disabled, onClick: () => { close(); it.onClick?.(); } }, it.icon ? icon(it.icon, 22) : null, h('span', null, it.label))));
    scrim.append(m);
    const mw = 300, mh = items.length * 60;
    let x = r.left + (opts.alignRight ? r.width - mw : 0), y = r.top + r.height + 8;
    if (y + mh > 1080 - 110) y = r.top - mh - 8;
    x = Math.max(16, Math.min(1920 - mw - 16, x));
    m.style.left = x + 'px'; m.style.top = Math.max(70, y) + 'px';
    return close;
  }
  sheet(title, content) {
    const { scrim, close } = this._scrim(null, 'sheet-scrim');
    const s = h('div', { class: 'sheet' }, h('div', { class: 'sheet-handle' }), title ? h('h2', { class: 'sheet-title' }, title) : null, content);
    scrim.append(s);
    return close;
  }
  volumeHud(v, label = 'Media') {
    if (!this.vol) {
      this.volFill = h('div', { class: 'vol-fill' });
      this.volLabel = h('div', { class: 'vol-label' });
      this.vol = h('div', { class: 'vol-hud' }, icon('volume', 28), h('div', { class: 'vol-track' }, this.volFill), this.volLabel);
      this.root.append(this.vol);
    }
    this.volFill.style.height = Math.round(v * 100) + '%';
    this.volLabel.textContent = Math.round(v * 100);
    this.vol.classList.add('in');
    clearTimeout(this._volT); this._volT = setTimeout(() => this.vol.classList.remove('in'), 1600);
  }
}
