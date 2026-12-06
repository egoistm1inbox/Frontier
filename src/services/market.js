// Marketplace service: credits wallet, vehicle parts (fit/remove per slot) and liveries.
// Fitted parts feed additive modifiers into the vehicle stats model (computeStats), so they stack
// on top of whatever setup is tuned in Forge. Owned liveries appear as looks in Paint Shop.
import { OS } from '../os/system.js';
import { setPartMods } from './vehicle.js';

export const SLOTS = [
  { id: 'ecu', name: 'Engine management', glyph: 'chip' },
  { id: 'intake', name: 'Induction', glyph: 'engine' },
  { id: 'exhaust', name: 'Exhaust', glyph: 'fire' },
  { id: 'brakes', name: 'Brakes', glyph: 'target' },
  { id: 'tyres', name: 'Tyres', glyph: 'tire' },
  { id: 'aero', name: 'Aero', glyph: 'wing' },
  { id: 'wheels', name: 'Wheels', glyph: 'gear' },
  { id: 'chassis', name: 'Chassis', glyph: 'car' },
];
export const CATEGORIES = [
  { id: 'all', label: 'All' },
  { id: 'power', label: 'Power', slots: ['ecu', 'intake', 'exhaust'] },
  { id: 'brakes', label: 'Brakes', slots: ['brakes'] },
  { id: 'grip', label: 'Tyres & wheels', slots: ['tyres', 'wheels'] },
  { id: 'aero', label: 'Aero', slots: ['aero'] },
  { id: 'weight', label: 'Weight', slots: ['chassis'] },
];

// mods: power = fraction of engine output, weight = kg, grip/brake = fraction, downforce = coefficient
export const PARTS = [
  { id: 'ecu-s1', slot: 'ecu', name: 'Stage 1 ECU map', brand: 'Kestrel Tuning', price: 3800, mods: { power: 0.06 }, desc: 'Remapped ignition and boost targets on the stock hardware. Safe on pump fuel, keeps factory reliability margins.' },
  { id: 'ecu-s2', slot: 'ecu', name: 'Stage 2 ECU + downpipe', brand: 'Kestrel Tuning', price: 8900, mods: { power: 0.12, weight: -3 }, desc: 'Aggressive map paired with a high-flow downpipe. Sharper throttle response and a stronger top end.' },
  { id: 'intake-cf', slot: 'intake', name: 'Carbon intake plenum', brand: 'Vortec Works', price: 2600, mods: { power: 0.03, weight: -2 }, desc: 'Sealed carbon airbox with a smoother runner path. Cooler intake air under sustained load.' },
  { id: 'exh-ti', slot: 'exhaust', name: 'Titanium exhaust', brand: 'Arrowline', price: 5400, mods: { power: 0.04, weight: -11 }, desc: 'Full titanium cat-back system with valved rear silencers. Lighter and freer flowing than the stock steel unit.' },
  { id: 'brk-6p', slot: 'brakes', name: '6-piston caliper kit', brand: 'Halden', price: 4200, mods: { brake: 0.06 }, desc: 'Forged monobloc calipers with larger pads for more consistent bite lap after lap.' },
  { id: 'brk-ccb', slot: 'brakes', name: 'Carbon-ceramic discs', brand: 'Halden', price: 11500, mods: { brake: 0.1, weight: -18 }, desc: 'Fade-resistant carbon-ceramic rotors that cut unsprung mass dramatically.' },
  { id: 'tyre-cup', slot: 'tyres', name: 'Cup 2R tyres', brand: 'Meridian', price: 3200, mods: { grip: 0.05 }, desc: 'Road-legal track tyre with a stiff sidewall. Needs a warm-up lap to reach full grip.' },
  { id: 'tyre-slick', slot: 'tyres', name: 'Race slicks', brand: 'Meridian', price: 5900, mods: { grip: 0.1 }, desc: 'Full slick compound for circuit use only. Maximum dry grip, poor in the wet.' },
  { id: 'whl-forged', slot: 'wheels', name: 'Forged monoblock wheels', brand: 'Strata', price: 7800, mods: { weight: -16, grip: 0.01 }, desc: 'One-piece forged wheels, 2.1 kg lighter per corner than the cast originals.' },
  { id: 'aero-split', slot: 'aero', name: 'Carbon front splitter', brand: 'Aerolab', price: 2900, mods: { downforce: 0.06, weight: -1 }, desc: 'Extended splitter with sealed edges to balance a larger rear wing.' },
  { id: 'aero-swan', slot: 'aero', name: 'Swan-neck rear wing', brand: 'Aerolab', price: 6700, mods: { downforce: 0.14, weight: 4 }, desc: 'Top-mounted wing that keeps the underside clean for a big gain in rear downforce.' },
  { id: 'chs-lite', slot: 'chassis', name: 'Lightweight package', brand: 'Frontier Motorsport', price: 9500, mods: { weight: -42 }, desc: 'Carbon bonnet, polycarbonate rear glass, bucket seats and a lithium starter battery.' },
];

const L = (body, roof, accent, rims, calipers, livery) => ({ body, roof, accent, rims, calipers, livery });
export const LIVERIES = [
  { id: 'lv-glacier', name: 'Glacier', price: 1800, paint: L({ color: '#e9ecef', finish: 'gloss' }, { color: '#111214', finish: 'gloss' }, { color: '#16181b', finish: 'carbon' }, { color: '#1c1d20', finish: 'satin' }, { color: '#3e91ff', finish: 'gloss' }, { type: 'twin', color: '#3e91ff', width: 0.08, offset: 0 }) },
  { id: 'lv-racing-green', name: 'Racing Green', price: 2400, paint: L({ color: '#0f3b2a', finish: 'metallic' }, { color: '#0f3b2a', finish: 'metallic' }, { color: '#16181b', finish: 'carbon' }, { color: '#c9ced6', finish: 'metallic' }, { color: '#e9c46a', finish: 'gloss' }, { type: 'none', color: '#e9c46a', width: 0.1, offset: 0 }) },
  { id: 'lv-carmine', name: 'Carmine', price: 2200, paint: L({ color: '#9b111e', finish: 'pearl' }, { color: '#111', finish: 'gloss' }, { color: '#111', finish: 'carbon' }, { color: '#111', finish: 'gloss' }, { color: '#f4f5f7', finish: 'gloss' }, { type: 'side', color: '#f4f5f7', width: 0.06, offset: 0.1 }) },
  { id: 'lv-sable', name: 'Sable', price: 2600, paint: L({ color: '#1b1c1f', finish: 'satin' }, { color: '#1b1c1f', finish: 'satin' }, { color: '#0c0c0d', finish: 'carbon' }, { color: '#2a2b2f', finish: 'satin' }, { color: '#ff3b4e', finish: 'gloss' }, { type: 'side', color: '#ff3b4e', width: 0.03, offset: 0.12 }) },
  { id: 'lv-arctic', name: 'Arctic Blue', price: 2000, paint: L({ color: '#7fb2d9', finish: 'metallic' }, { color: '#f4f5f7', finish: 'gloss' }, { color: '#16181b', finish: 'carbon' }, { color: '#f4f5f7', finish: 'gloss' }, { color: '#111', finish: 'gloss' }, { type: 'twin', color: '#f4f5f7', width: 0.1, offset: 0 }) },
  { id: 'lv-monza', name: 'Monza', price: 3100, paint: L({ color: '#c8102e', finish: 'gloss' }, { color: '#c8102e', finish: 'gloss' }, { color: '#f4f5f7', finish: 'gloss' }, { color: '#d9d9d9', finish: 'chrome' }, { color: '#f4f5f7', finish: 'gloss' }, { type: 'twin', color: '#f4f5f7', width: 0.12, offset: 0 }) },
  { id: 'lv-graphite', name: 'Graphite', price: 1600, paint: L({ color: '#3a3d42', finish: 'matte' }, { color: '#3a3d42', finish: 'matte' }, { color: '#16181b', finish: 'carbon' }, { color: '#16181b', finish: 'satin' }, { color: '#e9ecef', finish: 'gloss' }, { type: 'none', color: '#e9ecef', width: 0.1, offset: 0 }) },
  { id: 'lv-sunrise', name: 'Sunrise', price: 2800, paint: L({ color: '#f2c14e', finish: 'gloss' }, { color: '#111214', finish: 'gloss' }, { color: '#111214', finish: 'carbon' }, { color: '#111214', finish: 'gloss' }, { color: '#111214', finish: 'gloss' }, { type: 'side', color: '#111214', width: 0.05, offset: 0.1 }) },
];

const START_CREDITS = 40000;

export class MarketService {
  constructor() {
    const st = OS.storage.get('market', null);
    this.credits = st?.credits ?? START_CREDITS;
    this.owned = new Set(st?.owned || []);
    this.fitted = st?.fitted || {}; // slot -> part id
    this.history = st?.history || [];
    this._applyMods(true);
  }
  _save() { OS.storage.set('market', { credits: this.credits, owned: [...this.owned], fitted: this.fitted, history: this.history.slice(0, 40) }); }
  part(id) { return PARTS.find((p) => p.id === id); }
  livery(id) { return LIVERIES.find((l) => l.id === id); }
  item(id) { return this.part(id) || this.livery(id); }
  isOwned(id) { return this.owned.has(id); }
  isFitted(id) { const p = this.part(id); return !!p && this.fitted[p.slot] === id; }
  canAfford(id) { const it = this.item(id); return !!it && this.credits >= it.price; }
  mods() {
    const m = { power: 0, weight: 0, grip: 0, brake: 0, downforce: 0 };
    for (const id of Object.values(this.fitted)) { const p = this.part(id); if (p) for (const k in p.mods) m[k] += p.mods[k]; }
    return m;
  }
  ownedLiveries() { return LIVERIES.filter((l) => this.owned.has(l.id)); }

  buy(id) {
    const it = this.item(id);
    if (!it || this.owned.has(id)) return false;
    if (this.credits < it.price) return false;
    this.credits -= it.price; this.owned.add(id);
    this.history.unshift({ id, name: it.name, price: it.price, ts: Date.now() });
    this._save();
    OS.bus.emit('market:changed', { id, action: 'bought' });
    OS.audio?.uiSound('unlock');
    return true;
  }
  fit(id) {
    const p = this.part(id); if (!p || !this.owned.has(id)) return false;
    this.fitted[p.slot] = id; this._save(); this._applyMods();
    OS.bus.emit('market:changed', { id, action: 'fitted' });
    return true;
  }
  remove(id) {
    const p = this.part(id); if (!p || this.fitted[p.slot] !== id) return false;
    delete this.fitted[p.slot]; this._save(); this._applyMods();
    OS.bus.emit('market:changed', { id, action: 'removed' });
    return true;
  }
  _applyMods(silent) {
    setPartMods(this.mods());
    // re-emit the config so stats consumers (Forge, Telemetry) recompute
    const V = OS.services.vehicle;
    if (!silent && V) OS.bus.emit('vehicle:config', V.config);
  }
}
