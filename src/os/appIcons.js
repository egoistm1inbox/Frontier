// Full-colour launcher icons (100x100). Background fills the whole square; the icon *shape*
// (squircle / circle / rounded / teardrop) is applied by the launcher via CSS clipping.
let uid = 0;
const id = (p) => `${p}${++uid}`;

const ICONS = {
  feed() {
    const g = id('fd');
    return `<defs><linearGradient id="${g}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#8b5cff"/><stop offset="1" stop-color="#ff4fa3"/></linearGradient></defs>
    <rect width="100" height="100" fill="url(#${g})"/>
    <rect x="22" y="24" width="56" height="36" rx="8" fill="#fff" opacity=".95"/>
    <circle cx="33" cy="35" r="5" fill="#ff4fa3"/><rect x="42" y="31" width="26" height="4" rx="2" fill="#c9b5ff"/><rect x="42" y="38" width="18" height="4" rx="2" fill="#e5dbff"/>
    <rect x="29" y="47" width="42" height="7" rx="3.5" fill="#8b5cff" opacity=".35"/>
    <rect x="22" y="66" width="56" height="10" rx="5" fill="#fff" opacity=".55"/>`;
  },
  navigation() {
    const g = id('nv');
    return `<defs><linearGradient id="${g}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#34b6ff"/><stop offset="1" stop-color="#0a5bff"/></linearGradient></defs>
    <rect width="100" height="100" fill="url(#${g})"/>
    <path d="M-5 70 L40 45 L60 60 L105 30" stroke="#fff" stroke-opacity=".25" stroke-width="7" fill="none"/>
    <path d="M20 -5 L35 105" stroke="#fff" stroke-opacity=".18" stroke-width="5"/>
    <path d="M50 20 L70 76 L50 66 L30 76 Z" fill="#fff"/><path d="M50 20 L50 66 L30 76 Z" fill="#dbeaff"/>`;
  },
  gamecenter() {
    return `<rect width="100" height="100" fill="#f4f6fa"/><rect y="62" width="100" height="38" fill="#e6e9ef"/>
    <path d="M38 22h24v16h16v24H62v16H38V62H22V38h16z" fill="#2c3340"/>
    <path d="M50 26l5 7h-10z" fill="#ffb627"/><path d="M50 74l5-7h-10z" fill="#ff4057"/>
    <path d="M26 50l7-5v10z" fill="#2ee6a0"/><path d="M74 50l-7-5v10z" fill="#3fa9ff"/>
    <circle cx="50" cy="50" r="4" fill="#495467"/>`;
  },
  store() {
    const g = id('st');
    return `<defs><linearGradient id="${g}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ff5a4e"/><stop offset="1" stop-color="#e3142d"/></linearGradient></defs>
    <rect width="100" height="100" fill="url(#${g})"/><rect width="100" height="22" fill="#fff" opacity=".9"/>
    <path d="M30 36 q20 22 40 0" stroke="#8b0010" stroke-width="5" fill="none" stroke-linecap="round"/>
    <path d="M38 62h24l-12 18z" fill="#fff" opacity=".95"/><rect x="46" y="48" width="8" height="16" rx="2" fill="#fff"/>`;
  },
  configurator() {
    return `<rect width="100" height="100" fill="#0a0f14"/>
    <circle cx="50" cy="50" r="40" fill="#0f2a30" opacity=".6"/>
    <path d="M37 18 Q50 12 63 18 L66 40 Q68 60 64 82 Q50 88 36 82 Q32 60 34 40 Z" fill="none" stroke="#3fc8ff" stroke-width="2"/>
    <path d="M40 34 Q50 30 60 34 L61 48 Q50 46 39 48 Z" fill="none" stroke="#3fc8ff" stroke-width="1.5" opacity=".7"/>
    <path d="M50 26 V74" stroke="#3cf5a6" stroke-width="2.5"/><rect x="42" y="56" width="16" height="16" rx="3" fill="#3cf5a6" opacity=".85"/>
    <rect x="25" y="25" width="7" height="15" rx="2.5" fill="#ff7a1a"/><rect x="68" y="25" width="7" height="15" rx="2.5" fill="#ff7a1a"/>
    <rect x="25" y="62" width="7" height="15" rx="2.5" fill="#ff7a1a"/><rect x="68" y="62" width="7" height="15" rx="2.5" fill="#ff7a1a"/>
    <path d="M32 32h36M32 69h36" stroke="#3cf5a6" stroke-width="2"/>`;
  },
  paint() {
    return `<rect width="100" height="100" fill="#f7f8fb"/><rect y="66" width="100" height="34" fill="#eceef3"/>
    <rect x="25" y="30" width="13" height="44" rx="3" fill="#ff4a2e"/><path d="M25 30l6.5-14 6.5 14z" fill="#f2c79a"/><path d="M29.5 20.5l2-4.5 2 4.5z" fill="#333"/>
    <rect x="43.5" y="24" width="13" height="50" rx="3" fill="#2d7dff"/><path d="M43.5 24l6.5-14 6.5 14z" fill="#f2c79a"/><path d="M48 14.5l2-4.5 2 4.5z" fill="#333"/>
    <rect x="62" y="30" width="13" height="44" rx="3" fill="#8d4dff"/><path d="M62 30l6.5-14 6.5 14z" fill="#f2c79a"/><path d="M66.5 20.5l2-4.5 2 4.5z" fill="#333"/>
    <rect x="18" y="66" width="64" height="16" fill="#fff" opacity=".7"/>`;
  },
  audio() {
    const g = id('au');
    return `<defs><linearGradient id="${g}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ff9a4a"/><stop offset="1" stop-color="#ff3d2e"/></linearGradient></defs>
    <rect width="100" height="100" fill="url(#${g})"/>
    <circle cx="44" cy="54" r="20" fill="none" stroke="#fff" stroke-width="7"/><circle cx="44" cy="54" r="6" fill="#fff"/>
    <path d="M44 34 V18 a10 10 0 0 1 18 6" stroke="#fff" stroke-width="7" fill="none" stroke-linecap="round"/>
    <path d="M72 44 q6 10 0 20M79 38 q11 16 0 32" stroke="#fff" stroke-width="4" fill="none" stroke-linecap="round" opacity=".85"/>`;
  },
  radio() {
    return `<rect width="100" height="100" fill="#eef0f5"/><rect y="0" width="100" height="40" fill="#e3e6ed"/>
    <rect x="16" y="16" width="68" height="22" rx="5" fill="#2b2f36"/>
    <path d="M22 27h56" stroke="#5b616c" stroke-width="1"/>${[26, 32, 38, 44, 50, 56, 62, 68, 74].map((x, i) => `<path d="M${x} ${i % 2 ? 24 : 22}v${i % 2 ? 6 : 10}" stroke="#7d8490" stroke-width="1.2"/>`).join('')}
    <path d="M58 19v16" stroke="#ff4057" stroke-width="2.2"/>
    ${[0, 1, 2, 3, 4, 5].map((i) => `<rect x="${22 + i * 6}" y="${60 - [6, 12, 18, 12, 8, 4][i]}" width="3" height="${[12, 24, 36, 24, 16, 8][i]}" rx="1.5" fill="#5866a0"/>`).join('')}
    <circle cx="68" cy="62" r="14" fill="#fff" stroke="#d6dae2" stroke-width="2"/><circle cx="68" cy="62" r="9" fill="#f1f2f6"/>`;
  },
  settings() {
    const g = id('se');
    return `<defs><radialGradient id="${g}" cx=".4" cy=".35" r=".8"><stop offset="0" stop-color="#a7aab3"/><stop offset="1" stop-color="#6e717b"/></radialGradient></defs>
    <rect width="100" height="100" fill="url(#${g})"/>
    ${Array.from({ length: 11 }, (_, i) => { const a = (-210 + i * 24) * Math.PI / 180; return `<circle cx="${50 + Math.cos(a) * 36}" cy="${52 + Math.sin(a) * 36}" r="2.2" fill="${i < 7 ? '#5dff6b' : '#2b2d33'}"/>`; }).join('')}
    <circle cx="50" cy="52" r="22" fill="#e9eaee"/><circle cx="50" cy="52" r="22" fill="none" stroke="#fff" stroke-width="1.5" opacity=".7"/>
    <path d="M50 52 L38 36" stroke="#c9cbd2" stroke-width="9" stroke-linecap="round"/><circle cx="50" cy="52" r="8" fill="#fff"/>`;
  },
  telemetry() {
    return `<rect width="100" height="100" fill="#111317"/>
    <path d="M22 68 A30 30 0 1 1 78 68" fill="none" stroke="#2a2e35" stroke-width="7" stroke-linecap="round"/>
    <path d="M22 68 A30 30 0 0 1 66 26" fill="none" stroke="#ff7a1a" stroke-width="7" stroke-linecap="round"/>
    <path d="M50 58 L66 36" stroke="#fff" stroke-width="3.5" stroke-linecap="round"/><circle cx="50" cy="58" r="5" fill="#fff"/>
    <text x="50" y="84" text-anchor="middle" font-size="12" font-family="sans-serif" font-weight="700" fill="#fff">RPM</text>`;
  },
  laptimer() {
    const g = id('lt');
    return `<defs><linearGradient id="${g}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe14d"/><stop offset="1" stop-color="#ffb000"/></linearGradient></defs>
    <rect width="100" height="100" fill="url(#${g})"/><rect x="44" y="14" width="12" height="8" rx="2" fill="#3a2a00"/>
    <circle cx="50" cy="55" r="27" fill="#fff"/><circle cx="50" cy="55" r="27" fill="none" stroke="#3a2a00" stroke-width="4"/>
    <path d="M50 55 L50 36" stroke="#3a2a00" stroke-width="4" stroke-linecap="round"/><path d="M50 55 L63 62" stroke="#ff4057" stroke-width="3" stroke-linecap="round"/><circle cx="50" cy="55" r="3.5" fill="#3a2a00"/>`;
  },
  calculator() {
    return `<rect width="100" height="100" fill="#3b3f46"/><rect x="50" y="0" width="50" height="50" fill="#33363c"/>
    <path d="M25 30h14M32 23v14" stroke="#fff" stroke-width="4.5" stroke-linecap="round"/><path d="M61 30h14" stroke="#fff" stroke-width="4.5" stroke-linecap="round"/>
    <path d="M26 64l12 12M38 64L26 76" stroke="#fff" stroke-width="4.5" stroke-linecap="round"/>
    <rect x="50" y="50" width="50" height="50" fill="#ff8a00"/><path d="M61 66h14M61 75h14" stroke="#fff" stroke-width="4.5" stroke-linecap="round"/>`;
  },
  notes() {
    return `<rect width="100" height="100" fill="#fff5c2"/><rect width="100" height="22" fill="#ffd84a"/>
    ${[38, 50, 62, 74].map((y) => `<path d="M18 ${y}h64" stroke="#e8cf73" stroke-width="2"/>`).join('')}
    <path d="M28 22v78" stroke="#ff9b9b" stroke-width="1.5"/><path d="M34 46 h30" stroke="#6b5a20" stroke-width="3" stroke-linecap="round"/>`;
  },
  tiles2048() {
    const c = ['#eee4da', '#f2b179', '#f59563', '#edc22e'];
    return `<rect width="100" height="100" fill="#bbada0"/>${[0, 1].map((r) => [0, 1].map((k) => `<rect x="${14 + k * 38}" y="${14 + r * 38}" width="34" height="34" rx="5" fill="${c[r * 2 + k]}"/>`).join('')).join('')}
    <text x="50" y="58" text-anchor="middle" font-size="20" font-weight="800" font-family="sans-serif" fill="#fff" stroke="#776e65" stroke-width=".5">2048</text>`;
  },
  default() { return `<rect width="100" height="100" fill="#444"/>`; },
};

export function appIconSVG(name) {
  const f = ICONS[name] || ICONS.default;
  return `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="xMidYMid slice">${f()}</svg>`;
}
