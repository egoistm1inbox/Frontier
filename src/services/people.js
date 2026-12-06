// Shared simulated player roster (would come from the backend in production).
export const PLAYERS = [
  { id: 'p1', name: 'Vex_Kowalski', level: 48, car: 'Raptor RS', squad: true, country: 'PL' },
  { id: 'p2', name: 'Mara_V', level: 61, car: 'Stratos E', squad: true, country: 'SE' },
  { id: 'p3', name: 'NightOwl', level: 33, car: 'Hakone GT', squad: true, country: 'JP' },
  { id: 'p4', name: 'Jonas Weber', level: 27, car: 'Mamba V12', squad: true, country: 'CH' },
  { id: 'p5', name: 'Lena Brandt', level: 55, car: 'Falke 911', squad: false, country: 'DE' },
  { id: 'p6', name: 'Rook', level: 72, car: 'Atlas Rally', squad: false, country: 'US' },
  { id: 'p7', name: 'Mateo_R', level: 19, car: 'Corsa Lite', squad: false, country: 'AR' },
  { id: 'p8', name: 'Aiko Tanaka', level: 44, car: 'Shinden R', squad: false, country: 'JP' },
  { id: 'p9', name: 'Luca Moretti', level: 38, car: 'Dune Runner', squad: false, country: 'IT' },
  { id: 'p10', name: 'Grim_Apex', level: 66, car: 'Banshee X', squad: false, country: 'UK' },
  { id: 'p11', name: 'Priya S', level: 23, car: 'Volt Arrow', squad: false, country: 'IN' },
  { id: 'p12', name: 'Duke Nakamura', level: 80, car: 'Zero GT1', squad: false, country: 'JP' },
  { id: 'p13', name: 'Marlowe', level: 31, car: 'Stingray C8', squad: false, country: 'US' },
  { id: 'p14', name: 'Ines Duarte', level: 52, car: 'Lusitano', squad: false, country: 'PT' },
  { id: 'p15', name: 'BoxBoxBox', level: 41, car: 'Pit Viper', squad: false, country: 'AU' },
];
export const ME = { id: 'me', name: 'You', level: 42, car: 'Controlled Integrator' };
export const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
export const shuffle = (arr) => { const a = [...arr]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
