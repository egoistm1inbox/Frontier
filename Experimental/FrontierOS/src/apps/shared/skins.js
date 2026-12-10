// Skin library for Paint: factory skins plus a side-profile thumbnail drawn from any paint object
// (body, roof, aero, rims, calipers, glass tint, livery and finish), so every skin card shows the real look.

export const FACTORY_SKINS = [
  { name: 'Mirage', paint: { body: { color: '#f2efe8', finish: 'pearl' }, roof: { color: '#111111', finish: 'gloss' }, accent: { color: '#16181b', finish: 'carbon' }, rims: { color: '#c8a46b', finish: 'metallic' }, calipers: { color: '#ff6a13', finish: 'gloss' }, livery: { type: 'twin', color: '#ff6a13', width: 0.14, offset: 0 } } },
  { name: 'Midnight', paint: { body: { color: '#0d1430', finish: 'metallic' }, roof: { color: '#0d1430', finish: 'metallic' }, accent: { color: '#16181b', finish: 'carbon' }, rims: { color: '#111111', finish: 'satin' }, calipers: { color: '#3fc8ff', finish: 'gloss' }, livery: { type: 'none', color: '#3fc8ff', width: 0.2, offset: 0 } } },
  { name: 'Toxic', paint: { body: { color: '#c6f432', finish: 'gloss' }, roof: { color: '#0a0b0d', finish: 'gloss' }, accent: { color: '#0a0b0d', finish: 'matte' }, rims: { color: '#0a0b0d', finish: 'matte' }, calipers: { color: '#c6f432', finish: 'gloss' }, livery: { type: 'side', color: '#0a0b0d', width: 0.2, offset: 0 } } },
  { name: 'Stealth', paint: { body: { color: '#2a2d32', finish: 'matte' }, roof: { color: '#2a2d32', finish: 'matte' }, accent: { color: '#16181b', finish: 'carbon' }, rims: { color: '#16181b', finish: 'satin' }, calipers: { color: '#ff2d46', finish: 'gloss' }, livery: { type: 'none', color: '#ffffff', width: 0.2, offset: 0 } } },
  { name: 'Heritage', paint: { body: { color: '#1a7dff', finish: 'gloss' }, roof: { color: '#1a7dff', finish: 'gloss' }, accent: { color: '#f4f5f7', finish: 'gloss' }, rims: { color: '#c9ced6', finish: 'chrome' }, calipers: { color: '#ffe14a', finish: 'gloss' }, livery: { type: 'twin', color: '#f4f5f7', width: 0.12, offset: 0 } } },
  { name: 'Sunburst', paint: { body: { color: '#ff6a13', finish: 'pearl' }, roof: { color: '#111111', finish: 'gloss' }, accent: { color: '#111111', finish: 'carbon' }, rims: { color: '#111111', finish: 'gloss' }, calipers: { color: '#111111', finish: 'gloss' }, livery: { type: 'fade', color: '#ff2d46', width: 0.3, offset: 0 } } },
  { name: 'Glacier', paint: { body: { color: '#dfe9f2', finish: 'pearl' }, roof: { color: '#dfe9f2', finish: 'pearl' }, accent: { color: '#16181b', finish: 'carbon' }, rims: { color: '#c9ced6', finish: 'chrome' }, calipers: { color: '#3fc8ff', finish: 'gloss' }, livery: { type: 'center', color: '#3fc8ff', width: 0.1, offset: 0 } } },
  { name: 'Rosso', paint: { body: { color: '#b0121f', finish: 'gloss' }, roof: { color: '#b0121f', finish: 'gloss' }, accent: { color: '#08090b', finish: 'gloss' }, rims: { color: '#c8a46b', finish: 'metallic' }, calipers: { color: '#ffe14a', finish: 'gloss' }, livery: { type: 'none', color: '#ffffff', width: 0.2, offset: 0 } } },
  { name: 'Petrol', paint: { body: { color: '#7ec8e3', finish: 'gloss' }, roof: { color: '#7ec8e3', finish: 'gloss' }, accent: { color: '#ff6a13', finish: 'gloss' }, rims: { color: '#f4f5f7', finish: 'gloss' }, calipers: { color: '#ff6a13', finish: 'gloss' }, livery: { type: 'center', color: '#ff6a13', width: 0.22, offset: 0 } } },
  { name: 'Racing Green', paint: { body: { color: '#123f2e', finish: 'gloss' }, roof: { color: '#123f2e', finish: 'gloss' }, accent: { color: '#16181b', finish: 'carbon' }, rims: { color: '#c8a46b', finish: 'metallic' }, calipers: { color: '#ffe14a', finish: 'gloss' }, livery: { type: 'twin', color: '#f4f5f7', width: 0.1, offset: 0 } } },
  { name: 'Neon Grid', paint: { body: { color: '#0b0c10', finish: 'gloss' }, roof: { color: '#0b0c10', finish: 'gloss' }, accent: { color: '#ff5fc8', finish: 'gloss' }, rims: { color: '#0b0c10', finish: 'satin' }, calipers: { color: '#ff5fc8', finish: 'gloss' }, livery: { type: 'side', color: '#3fc8ff', width: 0.1, offset: 0 } } },
  { name: 'Bronze', paint: { body: { color: '#6b3b1f', finish: 'metallic' }, roof: { color: '#08090b', finish: 'gloss' }, accent: { color: '#16181b', finish: 'carbon' }, rims: { color: '#c8a46b', finish: 'metallic' }, calipers: { color: '#08090b', finish: 'gloss' }, livery: { type: 'none', color: '#ffffff', width: 0.2, offset: 0 } } },
  { name: 'Violet Haze', paint: { body: { color: '#a46bff', finish: 'pearl' }, roof: { color: '#1b2a6b', finish: 'metallic' }, accent: { color: '#16181b', finish: 'carbon' }, rims: { color: '#0b0c10', finish: 'satin' }, calipers: { color: '#ffe14a', finish: 'gloss' }, livery: { type: 'fade', color: '#1b2a6b', width: 0.3, offset: 0 } } },
  { name: 'Chrome Ghost', paint: { body: { color: '#c9ced6', finish: 'chrome' }, roof: { color: '#08090b', finish: 'gloss' }, accent: { color: '#16181b', finish: 'carbon' }, rims: { color: '#08090b', finish: 'satin' }, calipers: { color: '#ff2d46', finish: 'gloss' }, livery: { type: 'none', color: '#ffffff', width: 0.2, offset: 0 } } },
];

/** Zones a skin sets (number plates and window tint stay as the driver had them unless the skin says otherwise). */
export const SKIN_ZONES = ['body', 'roof', 'accent', 'rims', 'calipers', 'livery'];
export const sameSkin = (a, b) => SKIN_ZONES.every((z) => JSON.stringify(a?.[z]) === JSON.stringify(b?.[z]));

let uidN = 0;
// how much specular sheen each finish shows on the thumbnail
const SHEEN = { gloss: 0.42, metallic: 0.34, pearl: 0.46, satin: 0.16, matte: 0.04, chrome: 0.7, carbon: 0.22 };
const BODY = 'M6 41 Q6 37 11 36 L56 29.5 Q67 18.5 82 17 L104 17 Q116 17.6 125 26 L147 29.4 Q153 30.4 154 35 L155 45 Q155 49 150 49 L136.5 49 A13.5 13.5 0 0 0 109.5 49 L52.5 49 A13.5 13.5 0 0 0 25.5 49 L10 49 Q6 49 6 45 Z';
const ROOF = 'M58 29.6 Q68 19 82 17.6 L104 17.6 Q115 18.2 123.6 26.4 Z';
const TOPLINE = 'M6 39.5 L56.5 30.2 Q67.4 19.2 82 17.8 L104 17.8 Q115.6 18.4 124.4 26.6 L154 31';

/** Side-profile SVG of a car wearing `paint`. Pure string, safe to drop into innerHTML. */
export function skinArt(paint, { glass = '#0d1218' } = {}) {
  const id = 'sk' + (++uidN), P = paint;
  const fin = (z) => P[z]?.finish || 'gloss', col = (z, d = '#888') => P[z]?.color || d;
  const L = P.livery || { type: 'none' };
  const lw = Math.max(0.04, Math.min(0.5, L.width || 0.2));
  const sheen = (f) => SHEEN[f] ?? 0.3;
  let liv = '';
  if (L.type === 'twin') liv = `<path d="${TOPLINE}" fill="none" stroke="${L.color}" stroke-width="${2 + lw * 10}" transform="translate(0 2.2)"/><path d="${TOPLINE}" fill="none" stroke="${col('body')}" stroke-width="${0.6 + lw * 4}" transform="translate(0 2.2)"/>`;
  else if (L.type === 'center') liv = `<path d="${TOPLINE}" fill="none" stroke="${L.color}" stroke-width="${2 + lw * 16}" transform="translate(0 1.4)"/>`;
  else if (L.type === 'side') liv = `<rect x="0" y="${40 - lw * 9}" width="160" height="${2 + lw * 18}" fill="${L.color}"/>`;
  else if (L.type === 'twotone') liv = `<rect x="0" y="${39 - lw * 8}" width="160" height="40" fill="${L.color}"/>`;
  else if (L.type === 'fade') liv = `<rect x="0" y="14" width="160" height="40" fill="url(#${id}f)"/>`;
  const chrome = fin('body') === 'chrome';
  const bodyFill = chrome ? `url(#${id}c)` : col('body');
  const accentFill = fin('accent') === 'carbon' ? `url(#${id}k)` : col('accent');
  const rimFill = fin('rims') === 'chrome' ? `url(#${id}c)` : col('rims');
  const wheel = (cx) => `<g transform="translate(${cx} 49)"><circle r="12" fill="#07080a"/><circle r="11" fill="none" stroke="#1d2026" stroke-width="1.4"/>`
    + `<circle r="7.8" fill="${rimFill}"/><g stroke="rgba(0,0,0,.45)" stroke-width="1.5">${[0, 72, 144, 216, 288].map((a) => `<line x1="0" y1="0" x2="${(7.4 * Math.cos(a * Math.PI / 180)).toFixed(2)}" y2="${(7.4 * Math.sin(a * Math.PI / 180)).toFixed(2)}"/>`).join('')}</g>`
    + `<path d="M-5.4 -2.6 A6 6 0 0 1 2.2 -5.6" fill="none" stroke="${col('calipers')}" stroke-width="2.6" stroke-linecap="round"/><circle r="1.8" fill="#0b0c0e"/>`
    + `<circle r="7.8" fill="url(#${id}r)" opacity="${sheen(fin('rims'))}"/></g>`;
  return `<svg viewBox="0 0 160 66" xmlns="http://www.w3.org/2000/svg"><defs>`
    + `<clipPath id="${id}b"><path d="${BODY}"/></clipPath>`
    + `<linearGradient id="${id}s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".95"/><stop offset=".42" stop-color="#fff" stop-opacity=".12"/><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".45"/></linearGradient>`
    + `<linearGradient id="${id}r" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/></linearGradient>`
    + `<linearGradient id="${id}c" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f4f6f8"/><stop offset=".45" stop-color="#8a9099"/><stop offset=".55" stop-color="#3a3f46"/><stop offset="1" stop-color="#d9dde2"/></linearGradient>`
    + `<linearGradient id="${id}f" x1="0" y1="0" x2="0" y2="1"><stop offset="${(0.75 - lw).toFixed(2)}" stop-color="${L.color}" stop-opacity="0"/><stop offset="1" stop-color="${L.color}"/></linearGradient>`
    + `<pattern id="${id}k" width="3" height="3" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="3" height="3" fill="#15171a"/><rect width="1.5" height="1.5" fill="#24272c"/><rect x="1.5" y="1.5" width="1.5" height="1.5" fill="#24272c"/></pattern>`
    + `</defs>`
    + `<ellipse cx="80" cy="61" rx="74" ry="4" fill="#000" opacity=".35"/>`
    // rear wing (behind the body)
    + `<path d="M135 27 L137.5 15 M143 28 L145 15" stroke="${accentFill}" stroke-width="2.2"/><path d="M127 13.5 L157 12 L157 16 L128 17.2 Z" fill="${accentFill}"/>`
    + `<g clip-path="url(#${id}b)"><path d="${BODY}" fill="${bodyFill}"/>`
    + `<path d="${ROOF}" fill="${col('roof', col('body'))}"/>${liv}`
    + `<path d="M64 28.6 Q72 20.4 84 19.4 L93 19.4 L93 28.4 Z" fill="${glass}"/><path d="M96 19.4 L104 19.4 Q113 20 119.6 27.6 L96 28.3 Z" fill="${glass}"/>`
    + `<path d="M66 27.5 L74 21.5 L78 21.2 L70 27.6Z M99 21 L104 20.8 L100 27.6 L96.5 27.7Z" fill="#fff" opacity=".12"/>`
    + `<rect x="0" y="0" width="160" height="66" fill="url(#${id}s)" opacity="${sheen(fin('body'))}"/>`
    + `<path d="M30 40.5 L54 37.8 M112 37 L140 37.8" stroke="rgba(0,0,0,.35)" stroke-width="1"/>`
    + `</g>`
    + `<path d="M3 46 L30 45.2 L30 47.6 L4 48.4Z" fill="${accentFill}"/><path d="M53 46.6 L109 46.2 L109 48.8 L53 49Z" fill="${accentFill}"/>`
    + `<path d="M150 33 L155 33.6 L155 36.6 L150.6 36.2Z" fill="#ff2d46" opacity=".9"/><path d="M8 37.6 L18 36.4 L18.5 38.4 L8.2 39.4Z" fill="#f4f8ff" opacity=".85"/>`
    + wheel(39) + wheel(123)
    + `</svg>`;
}
