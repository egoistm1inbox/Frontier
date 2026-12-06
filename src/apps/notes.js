// Notes: two-pane notes app — search, pin, colour labels, checklists, autosave, delete with undo, and setup snapshots.
import { OS } from '../os/system.js';
import { App, appBar, useCss } from '../os/app.js';
import { h, icon, clear, button, iconButton, timeAgo } from '../os/ui.js';

const COLORS = ['none', '#3e91ff', '#ff2d46', '#3cf5a6', '#3fa9ff', '#a46bff', '#ffd84a'];
const uid = () => 'n' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const SEED = [
  { id: 'n_seed1', title: 'Metro Circuit — race plan', body: 'T1: brake at the 100 board, late apex\nT4: early brake, rotate on throttle\nChicane: short-shift into 3rd\n\nTyres: start on sport, switch to semi if track temp > 35°C', color: '#3e91ff', pinned: true, ts: Date.now() - 3600e3 * 5 },
  { id: 'n_seed2', title: 'Squad night checklist', body: '[x] Update car setup\n[x] Charge to 90%\n[ ] Test radio PTT\n[ ] Pick lobby map\n[ ] Snacks', color: '#3cf5a6', pinned: false, ts: Date.now() - 3600e3 * 26 },
  { id: 'n_seed3', title: 'Paint ideas', body: 'Pearl white + orange calipers (classic)\nMatte grey + red stripe\nLime body, black roof — "Toxic"', color: 'none', pinned: false, ts: Date.now() - 3600e3 * 72 },
];

export default class NotesApp extends App {
  onCreate() {
    useCss('notes');
    this.notes = this.storageGet('notes', null) || SEED;
    this.q = ''; this.cur = null;
    this.bar = appBar({ title: 'Notes', onBack: () => OS.wm.back(), actions: [] });
    this.bar.showBack(true);
    this.search = h('input', { class: 'field no-search', placeholder: 'Search notes', oninput: (e) => { this.q = e.target.value.toLowerCase(); this._list(); } });
    this.listEl = h('div', { class: 'no-list' });
    this.editor = h('div', { class: 'no-editor' });
    this.root.append(this.bar, h('div', { class: 'no-body' }, h('div', { class: 'no-left' }, h('div', { class: 'no-top' }, this.search, button('New', { icon: 'plus', onClick: () => this.create() })), this.listEl), this.editor));
    this._list();
    const first = this._sorted()[0]; if (first) this.open(first.id); else this._empty();
  }
  onPause() { this._flush(); }
  onDestroy() { this._flush(); }
  onBack() { return false; }
  _save() { this.storageSet('notes', this.notes); }
  _flush() { if (this._dirty) { this._dirty = false; this._save(); } }
  _sorted() { return [...this.notes].sort((a, b) => (b.pinned - a.pinned) || b.ts - a.ts); }
  _list() {
    const items = this._sorted().filter((n) => !this.q || (n.title + ' ' + n.body).toLowerCase().includes(this.q));
    const pinned = items.filter((n) => n.pinned), rest = items.filter((n) => !n.pinned);
    const card = (n) => {
      const checks = (n.body.match(/^\[( |x)\]/gim) || []).length, done = (n.body.match(/^\[x\]/gim) || []).length;
      return h('button', { class: `no-card ${this.cur === n.id ? 'on' : ''}`, style: { '--nc': n.color === 'none' ? 'transparent' : n.color }, onClick: () => this.open(n.id) },
        h('div', { class: 'no-card-h' }, h('b', null, n.title || 'Untitled'), n.pinned ? icon('pin', 16) : null),
        h('p', null, n.body.replace(/^\[( |x)\] /gim, '').slice(0, 120) || 'No text'),
        h('div', { class: 'no-card-f' }, h('span', null, timeAgo(n.ts)), checks ? h('span', { class: 'no-chk' }, icon('check', 14), `${done}/${checks}`) : null));
    };
    clear(this.listEl);
    if (pinned.length) this.listEl.append(h('div', { class: 'no-k' }, 'Pinned'), ...pinned.map(card));
    if (rest.length) this.listEl.append(pinned.length ? h('div', { class: 'no-k' }, 'Others') : null, ...rest.map(card));
    if (!items.length) this.listEl.append(h('div', { class: 'empty' }, icon('note', 48), this.q ? 'No matching notes' : 'No notes yet'));
  }
  create(data = {}) {
    const n = { id: uid(), title: '', body: '', color: 'none', pinned: false, ts: Date.now(), ...data };
    this.notes.unshift(n); this._save(); this._list(); this.open(n.id);
    setTimeout(() => this.titleIn?.focus(), 50);
  }
  open(id) {
    this._flush();
    const n = this.notes.find((x) => x.id === id); if (!n) return;
    this.cur = id;
    this.listEl.querySelectorAll('.no-card').forEach((el) => el.classList.remove('on'));
    this._list();
    const touch = () => { n.ts = Date.now(); this._dirty = true; clearTimeout(this._st); this._st = setTimeout(() => { this._flush(); this._list(); this.savedEl.textContent = 'Saved'; }, 500); this.savedEl.textContent = 'Editing…'; };
    this.titleIn = h('input', { class: 'no-title', placeholder: 'Title', value: n.title, oninput: (e) => { n.title = e.target.value; touch(); } });
    const ta = h('textarea', { class: 'no-text', placeholder: 'Start typing… use [ ] at the start of a line for a checklist', oninput: (e) => { n.body = e.target.value; touch(); this._checks(n); } });
    ta.value = n.body;
    this.savedEl = h('span', { class: 'no-saved' }, `Edited ${timeAgo(n.ts)}`);
    this.checkEl = h('div', { class: 'no-checks' });
    const colors = h('div', { class: 'no-colors' }, ...COLORS.map((c) => h('button', { class: `no-color ${n.color === c ? 'on' : ''} ${c === 'none' ? 'none' : ''}`, style: { background: c === 'none' ? 'transparent' : c }, title: c, onClick: () => { n.color = c; touch(); this.open(id); } })));
    clear(this.editor).append(
      h('div', { class: 'no-tools' }, colors, h('div', { style: { flex: 1 } }), this.savedEl,
        iconButton('list', () => { const pos = ta.selectionStart; const ls = ta.value.lastIndexOf('\n', pos - 1) + 1; ta.value = ta.value.slice(0, ls) + '[ ] ' + ta.value.slice(ls); n.body = ta.value; touch(); this._checks(n); ta.focus(); }, { title: 'Checklist item' }),
        iconButton('drivetrain', () => { const c = OS.services.vehicle.config, s = OS.services.vehicle.stats(); const snip = `\n— Setup snapshot · ${new Date().toLocaleDateString()} —\n${c.name}: ${c.drivetrain.layout}, ${c.gearbox.type} ${c.gearbox.gears}-spd, FD ${c.gearbox.finalDrive}\nRide F/R ${c.suspension.rideFront}/${c.suspension.rideRear} mm · Springs ${c.suspension.springFront}/${c.suspension.springRear}\nCamber ${c.suspension.camberFront}/${c.suspension.camberRear}° · ARB ${c.suspension.arbFront}/${c.suspension.arbRear}\nTyres ${c.tires.compound} ${OS.settings.pressure(c.tires.pressFront)}/${OS.settings.pressure(c.tires.pressRear)} · Aero ${c.aero.front}/${c.aero.rear}\n${Math.round(s.powerHp)} hp · 0–100 ${s.accel.toFixed(2)} s\n`; ta.value += snip; n.body = ta.value; touch(); OS.ui.toast('Setup snapshot inserted'); }, { title: 'Insert car setup' }),
        iconButton('pin', () => { n.pinned = !n.pinned; touch(); this._list(); OS.ui.toast(n.pinned ? 'Pinned' : 'Unpinned'); }, { title: 'Pin', cls: n.pinned ? 'on' : '' }),
        iconButton('trash', () => this.remove(n.id), { title: 'Delete' })),
      this.titleIn, this.checkEl, ta);
    this._checks(n);
  }
  _checks(n) {
    const lines = n.body.split('\n'), items = lines.map((l, i) => [l, i]).filter(([l]) => /^\[( |x)\]/i.test(l));
    clear(this.checkEl);
    if (!items.length) return;
    const done = items.filter(([l]) => /^\[x\]/i.test(l)).length;
    this.checkEl.append(h('div', { class: 'no-prog' }, h('span', null, `${done} of ${items.length} done`), h('div', { class: 'no-bar' }, h('i', { style: { width: done / items.length * 100 + '%' } }))),
      ...items.map(([l, i]) => { const on = /^\[x\]/i.test(l); return h('button', { class: `no-item ${on ? 'on' : ''}`, onClick: () => { lines[i] = (on ? '[ ] ' : '[x] ') + l.replace(/^\[( |x)\]\s?/i, ''); n.body = lines.join('\n'); n.ts = Date.now(); this._save(); this.editor.querySelector('textarea').value = n.body; this._checks(n); this._list(); } }, h('i', null, on ? icon('check', 18) : null), h('span', null, l.replace(/^\[( |x)\]\s?/i, ''))); }));
  }
  remove(id) {
    const idx = this.notes.findIndex((x) => x.id === id), n = this.notes[idx]; if (!n) return;
    this.notes.splice(idx, 1); this._save(); this._list();
    const next = this._sorted()[0]; if (next) this.open(next.id); else { this.cur = null; this._empty(); }
    this._snack(`Deleted “${n.title || 'Untitled'}”`, () => { this.notes.splice(idx, 0, n); this._save(); this._list(); this.open(n.id); });
  }
  _snack(text, undo) {
    this.root.querySelector('.no-snack')?.remove();
    const s = h('div', { class: 'no-snack' }, h('span', null, text), h('button', { onClick: () => { s.remove(); undo(); } }, 'Undo'));
    this.root.append(s); setTimeout(() => s.classList.add('in'), 10); setTimeout(() => { s.classList.remove('in'); setTimeout(() => s.remove(), 300); }, 5000);
  }
  _empty() { clear(this.editor).append(h('div', { class: 'empty' }, icon('note', 64), 'Select a note or create a new one', button('New note', { icon: 'plus', onClick: () => this.create() }))); }
}
