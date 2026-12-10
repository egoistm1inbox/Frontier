// Frontier Card — the membership card artwork (Carbon · Titanium · Obsidian · Iridium), pure DOM + CSS.
// Layers: material (carbon weave / brushed titanium / volcanic black glass / gloss black with iridescence),
// grain, pointer-following sheen, bevelled edge, then the print: chevron mark, tier wordmark, EMV chip,
// contactless, holder, number tail and the Frontier Pay mark. Styles live in css/apps/finance.css (.fc-*).
// memberCard(tierId, {width, holder, last4, since, tilt}) → element; el.setTier(id) swaps the material.
import { h } from '../../os/ui.js';
import { useCss } from '../../os/app.js';
import { TIER } from '../../services/finance.js';

export const MARK = '<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M5 7h15l14 13-14 13H5l13-13z" fill="currentColor" opacity=".42"/><path d="M15 13h7l8 7-8 7h-7l8-7z" fill="currentColor"/></svg>';
const CHIP = '<svg viewBox="0 0 50 38" aria-hidden="true">' +
  '<path d="M0 13h15c3 0 4 2 4 5v2c0 3-1 5-4 5H0M50 13H35c-3 0-4 2-4 5v2c0 3 1 5 4 5h15M19 0v10c0 2 1 3 3 3h6c2 0 3-1 3-3V0M19 38V28c0-2 1-3 3-3h6c2 0 3 1 3 3v10M19 19h12" fill="none" stroke="rgba(0,0,0,.32)" stroke-width="1.2"/></svg>';
const NFC = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8.5 7.5a6.5 6.5 0 0 1 0 9M12 5a10 10 0 0 1 0 14M15.5 2.8a13 13 0 0 1 0 18.4" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>';

export function memberCard(tierId, { width = 560, holder = 'Driver', last4 = '0000', since = Date.now(), tilt = false, cls = '', extra = null } = {}) {
  useCss('finance');
  const name = h('b', { class: 'fc-tname' }), kick = h('small', { class: 'fc-tkick' });
  const face = h('div', { class: 'fc-face' },
    h('i', { class: 'fc-mat' }), h('i', { class: 'fc-grain' }), h('i', { class: 'fc-irid' }), h('i', { class: 'fc-sheen' }), h('i', { class: 'fc-edge' }),
    h('div', { class: 'fc-top' }, h('span', { class: 'fc-mark', html: MARK }), h('span', { class: 'fc-tier' }, name, kick)),
    h('div', { class: 'fc-mid' }, h('span', { class: 'fc-chip', html: CHIP }), h('span', { class: 'fc-nfc', html: NFC })),
    h('div', { class: 'fc-bot' },
      h('div', { class: 'fc-holder' }, h('b', null, holder.toUpperCase().slice(0, 22)), h('small', null, `Member since ${new Date(since).toLocaleDateString('en-GB', { month: '2-digit', year: '2-digit' })}`)),
      h('span', { class: 'fc-num' }, `•••• ${last4}`),
      h('span', { class: 'fc-pay' }, h('span', { class: 'fc-pmark', html: MARK }), h('span', null, 'FRONTIER', h('em', null, 'PAY')))));
  if (extra) face.append(extra);                         // e.g. the Wallet balance printed on the card
  // laid out at a fixed 600px and scaled, so small renders keep their proportions (no minimum-font clamping)
  const el = h('div', { class: `fc-card ${cls}`, style: { '--w': width + 'px', '--k': (width / 600).toFixed(4) } }, h('div', { class: 'fc-scale' }, face));
  el.setTier = (id) => {
    const t = TIER[id] || TIER.carbon;
    for (const k of Object.keys(TIER)) el.classList.toggle('t-' + k, k === t.id);
    name.textContent = t.name.toUpperCase(); kick.textContent = 'Frontier Card';
    el.dataset.tier = t.id;
  };
  el.setHolder = (n) => { el.querySelector('.fc-holder b').textContent = n.toUpperCase().slice(0, 22); };
  el.setTier(tierId);
  if (tilt) {
    // pointer tilt + sheen position (relative to the card's own box)
    let raf = 0;
    const move = (e) => {
      const r = el.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        el.style.setProperty('--rx', ((0.5 - y) * 16).toFixed(2) + 'deg'); el.style.setProperty('--ry', ((x - 0.5) * 22).toFixed(2) + 'deg');
        el.style.setProperty('--mx', (x * 100).toFixed(1) + '%'); el.style.setProperty('--my', (y * 100).toFixed(1) + '%');
      });
      el.classList.add('hot');
    };
    const leave = () => { el.classList.remove('hot'); ['--rx', '--ry', '--mx', '--my'].forEach((k) => el.style.removeProperty(k)); };
    (tilt === true ? el : tilt).addEventListener('pointermove', move);
    (tilt === true ? el : tilt).addEventListener('pointerleave', leave);
  }
  return el;
}
