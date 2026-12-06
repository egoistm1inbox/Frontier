// Magazine cover: the issue photo with masthead, issue line and cover story — used by Marketplace and Magazines.
import { h } from '../../os/ui.js';
import { FONTS } from '../../os/settings.js';
import { titleOf } from '../../services/magazines.js';

export function magCover(iss, { size = 'm' } = {}) {
  const t = titleOf(iss), font = FONTS.find((f) => f.id === t.font)?.stack;
  return h('div', { class: `mag-cover mag-${size}`, style: { '--mast': t.mast, '--mag-font': font } },
    h('img', { src: iss.cover, alt: '', loading: 'lazy', draggable: false }),
    h('div', { class: 'mag-top' }, h('div', { class: 'mag-mast' }, t.name), h('div', { class: 'mag-issue' }, iss.issue)),
    h('div', { class: 'mag-line' }, h('b', null, iss.coverLine), h('span', null, iss.coverSub)));
}
