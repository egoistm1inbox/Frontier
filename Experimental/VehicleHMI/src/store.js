// store.js — HMI OS state (single source of truth, persisted to localStorage).
// Every app reads/writes here; the C++ port mirrors this as the OS state service.
export const DEFAULTS = {
  // vehicle configuration (Configurator)
  config: {
    drivetrain: 'AWD',           // FWD | RWD | AWD
    transmission: 'Automatic',   // Automatic | Manual
    gears: 8,
    suspensionHeight: 0,         // -30..+40 mm relative
    suspensionStiffness: 55,     // 0..100
    rideMode: 'Sport',           // Comfort | Sport | Track | Offroad
    diffLock: false,
  },
  // paint (Paint app = vehicle paint, not drawing)
  paint: { color: '#c2410c', roof: '#17181c', finish: 'Gloss' }, // Gloss|Matte|Satin|Metallic
  // engine audio (Audio app = vehicle sound)
  audio: { exhaust: 'Sport', volume: 60 },
  // OS settings
  settings: { accent: '#ff6a1a', fontScale: 1.0, brightness: 100, wallpaper: 'carbon', motion: true },
  // store
  installed: ['configurator', 'paint', 'audio', 'radio', 'games', 'store', 'feed', 'nav', 'settings'],
  storeOwned: [],
  // misc persisted fun
  bestLapMs: null,
  locked: true,
};

const KEY = 'frontier-hmi-v1';
function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return structuredClone(DEFAULTS);
    const parsed = JSON.parse(raw);
    const out = structuredClone(DEFAULTS);
    for (const k of Object.keys(out)) Object.assign(out[k], parsed[k] || {});
    out.installed = parsed.installed || out.installed;
    out.storeOwned = parsed.storeOwned || [];
    out.bestLapMs = parsed.bestLapMs ?? null;
    out.locked = parsed.locked ?? true;
    return out;
  } catch { return structuredClone(DEFAULTS); }
}

export const S = load();
const listeners = new Set();
export function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} }
export function emit() { save(); for (const fn of listeners) fn(S); }
export function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
export function resetAll() {
  const fresh = structuredClone(DEFAULTS);
  for (const k of Object.keys(S)) delete S[k];
  Object.assign(S, fresh);
  emit();
}

// Derived vehicle specs from the configuration (shown across apps).
export function vehicleSpecs() {
  const c = S.config;
  let power = 340, zeroToHundred = 5.4, topSpeed = 238, weight = 1680;
  if (c.drivetrain === 'AWD') { power += 26; zeroToHundred -= 0.5; weight += 68; }
  if (c.drivetrain === 'FWD') { zeroToHundred += 0.4; weight -= 40; topSpeed -= 6; }
  if (c.transmission === 'Manual') { zeroToHundred += 0.25; weight -= 18; }
  zeroToHundred -= (c.gears - 6) * 0.05;
  if (c.rideMode === 'Track') { zeroToHundred -= 0.2; topSpeed += 6; }
  if (c.rideMode === 'Offroad') { zeroToHundred += 0.5; topSpeed -= 14; }
  return {
    power, zeroToHundred: Math.max(3.4, zeroToHundred), topSpeed, weight,
    distribution: c.drivetrain === 'FWD' ? [62, 38] : c.drivetrain === 'RWD' ? [44, 56] : [50, 50],
    groundClearance: 142 + c.suspensionHeight,
  };
}
