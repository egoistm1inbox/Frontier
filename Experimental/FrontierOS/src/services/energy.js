// Energy service — the car's powertrain and energy store: fuel type (gas / diesel / hybrid / electric), tank and
// battery levels, consumption, range, refuelling and charging sessions, fuel flap / charge port, low-level warning
// and which digital energy gauges the instrument cluster shows. The vehicle service calls consume() every tick.
// Fuel and charging are paid in Voltcoin (VLT, "fuel, charging & pit services").
// C++ port: EnergyManager (PowertrainSpec table + EnergyState) fed by VehicleBus::Tick.
import { OS } from '../os/system.js';
import { clamp } from '../gfx/math.js';

/** Powertrains. Colours follow the selector art: gas cyan, diesel amber, hybrid green, electric magenta. */
export const POWERTRAINS = [
  { id: 'gas', name: 'Gas', long: 'Petrol engine', letter: 'G', color: '#19d6e8', tank: 72, battery: 0, lper100: 11.2, kwh100: 0, kw: 560, desc: '4.0 L twin-turbo V8 · 72 L tank' },
  { id: 'diesel', name: 'Diesel', long: 'Diesel engine', letter: 'D', color: '#ffb000', tank: 80, battery: 0, lper100: 8.1, kwh100: 0, kw: 430, desc: '3.0 L twin-turbo straight six · 80 L tank' },
  { id: 'hybrid', name: 'Hybrid', long: 'Plug-in hybrid', color: '#2fe38c', tank: 52, battery: 22, lper100: 6.4, kwh100: 19.5, kw: 600, desc: 'V8 + e-axle · 52 L tank · 22 kWh battery' },
  { id: 'electric', name: 'Electric', long: 'Battery electric', color: '#ff1f9b', tank: 0, battery: 98, lper100: 0, kwh100: 21.4, kw: 620, desc: 'Tri-motor · 98 kWh battery · 800 V' },
];
export const PT = Object.fromEntries(POWERTRAINS.map((p) => [p.id, p]));

export const GRADES = {
  gas: [{ id: 'u95', name: 'Unleaded 95', price: 2.35 }, { id: 'u98', name: 'Super 98', price: 2.6 }, { id: 'r100', name: 'Race 100', price: 3.1 }],
  diesel: [{ id: 'd50', name: 'Diesel 50 ppm', price: 2.25 }, { id: 'd10', name: 'Diesel 10 ppm', price: 2.4 }, { id: 'hvo', name: 'HVO renewable', price: 2.9 }],
  hybrid: [{ id: 'u95', name: 'Unleaded 95', price: 2.35 }, { id: 'u98', name: 'Super 98', price: 2.6 }],
};
export const CHARGERS = [
  { id: 'home', name: 'Home wall box', kw: 11, price: 0.32 },
  { id: 'ac', name: 'Public AC', kw: 22, price: 0.45 },
  { id: 'dc', name: 'DC fast', kw: 150, price: 0.62 },
  { id: 'hpc', name: 'Ultra-fast 800 V', kw: 350, price: 0.74 },
];
export const HYBRID_MODES = [
  { id: 'auto', label: 'Auto', desc: 'Blends engine and motor for the lowest consumption' },
  { id: 'ev', label: 'Pure EV', desc: 'Electric only until the battery reaches its reserve' },
  { id: 'hold', label: 'Hold', desc: 'Keeps the battery charge for later (city, zero-emission zones)' },
  { id: 'charge', label: 'Charge', desc: 'The engine recharges the battery while you drive' },
];
/** Digital energy gauges (round pods) the cluster and the Energy app can show. */
export const GAUGES = [
  { id: 'level', name: 'Level', desc: 'Fuel or charge level, with the reserve knob' },
  { id: 'range', name: 'Range', desc: 'Range left (orange) against the trip still to drive (grey)' },
  { id: 'eff', name: 'Consumption', desc: 'Live consumption; the knob marks your average' },
  { id: 'port', name: 'Fuel flap', desc: 'Fuel flap / charge port lock' },
  { id: 'warn', name: 'Low level', desc: 'Lights up at the reserve warning level' },
  { id: 'radar', name: 'Stations', desc: 'Nearby stations by distance; orange is the nearest' },
  { id: 'route', name: 'Route', desc: 'Compass with the route to the nearest station' },
];
export const STATIONS = [
  { name: 'Apex Fuel · Rivonia Rd', km: 2.4, bearing: 0.7, fuel: true, kw: 0 },
  { name: 'VoltHub · Sandton City', km: 3.8, bearing: 2.3, fuel: false, kw: 350 },
  { name: 'Frontier Pit · N1 North', km: 6.1, bearing: -0.9, fuel: true, kw: 150 },
  { name: 'GridPoint · Fourways', km: 9.6, bearing: -2.4, fuel: false, kw: 22 },
  { name: 'Shell Corner · Malibongwe', km: 11.2, bearing: 1.6, fuel: true, kw: 0 },
];

const DEFAULTS = { type: 'electric', fuel: 0.64, battery: 0.82, grade: { gas: 'u98', diesel: 'd10', hybrid: 'u95' }, hybridMode: 'auto', chargeLimit: 90, reserve: 15,
  portLocked: true, sessions: [], pods: ['level', 'range'], podsOn: true, trip: 46, avg: null, regen: 2, preheat: true, schedule: { on: false, at: '01:00' } };

export class EnergyService {
  constructor() {
    const st = OS.storage.get('energy', {});
    this.s = { ...DEFAULTS, ...st, grade: { ...DEFAULTS.grade, ...(st.grade || {}) } };
    if (!this.s.sessions.length) this.s.sessions = this._seedSessions();
    this.live = { lper100: 0, kwh100: 0, kw: 0, ev: false };
    this.hist = [];           // consumption samples (last ~2 min) for sparklines
    this._warned = false; this._saveT = 0; this._sample = 0; this.job = null;
    this._sync();
  }
  get type() { return this.s.type; }
  get spec() { return PT[this.s.type]; }
  get hasTank() { return this.spec.tank > 0; }
  get hasBattery() { return this.spec.battery > 0; }
  get grade() { const g = GRADES[this.s.type]; return g ? g.find((x) => x.id === this.s.grade[this.s.type]) || g[0] : null; }
  get(k) { return this.s[k]; }
  set(k, v) { if (this.s[k] === v) return; this.s[k] = v; this._save(); this._emit(k); }
  _save() { OS.storage.set('energy', this.s); }
  _emit(key) { this._sync(); OS.bus.emit('energy:changed', { key }); }

  /** Primary level 0..1 (fuel for combustion and hybrid, battery for electric). */
  get level() { return this.hasTank ? this.s.fuel : this.s.battery; }
  get litres() { return this.s.fuel * this.spec.tank; }
  get kwh() { return this.s.battery * this.spec.battery; }
  /** Range in km: fuel range plus electric range (hybrid adds both). */
  range() {
    const p = this.spec, avg = this.avg();
    const fuelKm = p.tank ? this.litres / (avg.l || p.lper100) * 100 : 0;
    const evKm = p.battery ? this.kwh / (avg.k || p.kwh100) * 100 : 0;
    return { total: fuelKm + evKm, fuel: fuelKm, ev: evKm };
  }
  avg() { return this.s.avg?.[this.s.type] || { l: this.spec.lper100, k: this.spec.kwh100 }; }
  low() { return this.level * 100 <= this.s.reserve; }
  setType(id) {
    if (!PT[id] || id === this.s.type) return;
    this.s.type = id; this._warned = false; this._save();
    OS.bus.emit('energy:changed', { key: 'type' }); this._sync();
    OS.bus.emit('vehicle:config', OS.services.vehicle.config); // Tune's power / weight figures follow the powertrain
    OS.notifications?.post({ app: 'energy', title: `Powertrain: ${PT[id].long}`, text: PT[id].desc, silent: true });
  }
  setGrade(id) { this.s.grade[this.s.type] = id; this._save(); this._emit('grade'); }
  togglePort(v = !this.s.portLocked) { this.s.portLocked = v; this._save(); this._emit('portLocked'); }
  setPods(pods) { this.s.pods = pods.slice(0, 2); this._save(); this._emit('pods'); }

  /** Called by the vehicle service each tick. dist in metres, T = telemetry. */
  consume(dist, dt, T) {
    const p = this.spec, s = this.s, km = dist / 1000;
    const load = clamp(0.35 + T.throttle * 1.4 + (T.speed / 220) ** 2 * 0.9 - T.brake * 0.6, 0.05, 2.6);
    const eco = OS.settings.get('ecoMode') ? 0.86 : 1;
    let l = 0, k = 0, ev = false;
    if (p.id === 'electric') k = p.kwh100 * load * eco;
    else if (p.id === 'hybrid') {
      const m = s.hybridMode, reserveOk = s.battery > 0.08;
      ev = (m === 'ev' && reserveOk) || (m === 'auto' && reserveOk && T.speed < 70 && T.throttle < 0.55);
      if (ev) k = p.kwh100 * load * eco;
      else { l = p.lper100 * load * eco * (m === 'charge' ? 1.18 : 1); if (m === 'charge' && s.battery < s.chargeLimit / 100) k = -4.5 * load; }
    } else l = p.lper100 * load * eco;
    // regenerative braking puts charge back
    if (p.battery && T.brake > 0.05) k -= 9 * T.brake * (0.5 + s.regen * 0.25);
    if (km > 0) {
      if (p.tank) s.fuel = clamp(s.fuel - (l * km / 100) / p.tank, 0, 1);
      if (p.battery) s.battery = clamp(s.battery - (k * km / 100) / p.battery, 0, 1);
    }
    const idle = T.speed < 1;
    this.live = { lper100: idle ? 0 : l, kwh100: idle ? 0 : Math.max(0, k), kw: (T.throttle * p.kw * 0.9) - (T.brake * 80), ev, lph: idle && p.tank && !ev ? 0.9 : l * T.speed / 100 };
    // running average (per powertrain)
    if (!idle) {
      const a = this.s.avg?.[p.id] || { l: p.lper100, k: p.kwh100 };
      const w = Math.min(1, dt * 0.01);
      a.l = p.tank ? a.l + ((l || a.l * 0.98) - a.l) * w : 0; a.k = p.battery ? a.k + ((Math.max(0, k) || a.k * 0.98) - a.k) * w : 0;
      this.s.avg = { ...(this.s.avg || {}), [p.id]: a };
      this.s.trip = Math.max(0, (this.s.trip || 0) - km);
    }
    this._sample += dt; if (!(this._sample < 2)) { this._sample = 0; this.hist.push(p.tank && !ev ? this.live.lper100 : this.live.kwh100); if (this.hist.length > 60) this.hist.shift(); }
    if (this.low() && !this._warned) {
      this._warned = true;
      OS.notifications?.post({ app: 'energy', title: this.hasTank ? 'Fuel low' : 'Battery low', text: `${Math.round(this.level * 100)}% · ${Math.round(this.range().total)} km left. Nearest: ${this.stations()[0].name}`, action: { app: 'energy' } });
    } else if (!this.low()) this._warned = false;
    this._sync(T);
    if ((this._saveT += dt) > 5) { this._saveT = 0; this._save(); }
  }
  /** Mirror into vehicle telemetry for the status bar, home clock, control centre and clusters. */
  _sync(T = OS.services.vehicle?.telemetry) {
    if (!T) return;
    T.charge = this.level * 100; T.fuel = this.hasTank ? this.s.fuel * 100 : null; T.battery = this.hasBattery ? this.s.battery * 100 : null;
    T.range = this.range().total; T.energyType = this.s.type;
  }
  stations() { const ev = this.s.type === 'electric', fuel = this.hasTank; return STATIONS.filter((x) => (ev ? x.kw > 0 : fuel ? x.fuel || (this.hasBattery && x.kw) : true)); }

  /** Fill-up / charge quote. target 0..1 for the store being filled. */
  quote(kind, target, chargerId = 'dc') {
    const p = this.spec, W = OS.services.wallet;
    if (kind === 'fuel') {
      const g = this.grade, add = Math.max(0, target - this.s.fuel) * p.tank;
      const cr = add * g.price; return { kind, add, unit: 'L', grade: g.name, cr, vlt: cr / W.price('VLT'), mins: add / 40 };
    }
    const c = CHARGERS.find((x) => x.id === chargerId) || CHARGERS[2], add = Math.max(0, target - this.s.battery) * p.battery;
    const kw = Math.min(c.kw, p.id === 'hybrid' ? 7.4 : c.kw);
    const cr = add * c.price; return { kind, add, unit: 'kWh', charger: c.name, kw, cr, vlt: cr / W.price('VLT'), mins: add / kw * 60 * (target > 0.8 ? 1.35 : 1) };
  }
  /** Runs a (time-compressed) fill-up or charging session. Returns false when it couldn't start. */
  start(kind, target, chargerId) {
    if (this.job) return false;
    const q = this.quote(kind, target, chargerId), W = OS.services.wallet;
    if (q.add < 0.05) return false;
    if (W.balance('VLT') < q.vlt) return { short: q.vlt - W.balance('VLT') };
    if (!W.spend('VLT', q.vlt, kind === 'fuel' ? `${q.grade} · ${q.add.toFixed(1)} L` : `Charging · ${q.add.toFixed(1)} kWh`, kind === 'fuel' ? 'Fuel' : q.charger)) return false;
    const key = kind === 'fuel' ? 'fuel' : 'battery', from = this.s[key], dur = clamp(q.mins * 0.25, 3, 14) * 1000, t0 = performance.now();
    this.s.portLocked = false;
    this.job = { kind, from, target, q, p: 0 };
    const step = () => {
      const p = Math.min(1, (performance.now() - t0) / dur);
      this.s[key] = from + (target - from) * (1 - (1 - p) ** 1.6); this.job.p = p;
      this._emit('job');
      if (p < 1) { this.job.raf = setTimeout(step, 100); return; }
      this.s.sessions.unshift({ kind, add: +q.add.toFixed(1), unit: q.unit, vlt: +q.vlt.toFixed(2), where: kind === 'fuel' ? `${this.stations()[0]?.name || 'Station'} · ${q.grade}` : q.charger, ts: Date.now(), type: this.s.type });
      this.s.sessions = this.s.sessions.slice(0, 24);
      this.job = null; this.s.portLocked = true; this._save(); this._emit('done');
      OS.notifications?.post({ app: 'energy', title: kind === 'fuel' ? 'Fill-up complete' : 'Charging complete', text: `${q.add.toFixed(1)} ${q.unit} · ${Math.round(target * 100)}% · ${Math.round(this.range().total)} km range`, silent: false });
    };
    step(); return true;
  }
  stop() { if (!this.job) return; clearTimeout(this.job.raf); this.job = null; this.s.portLocked = true; this._save(); this._emit('done'); }
  _seedSessions() {
    const d = 86400000, now = Date.now();
    return [
      { kind: 'charge', add: 41.2, unit: 'kWh', vlt: 41.1, where: 'Ultra-fast 800 V', ts: now - d * 1.2, type: 'electric' },
      { kind: 'fuel', add: 48.6, unit: 'L', vlt: 203.8, where: 'Apex Fuel · Super 98', ts: now - d * 3.4, type: 'gas' },
      { kind: 'charge', add: 62.0, unit: 'kWh', vlt: 32.0, where: 'Home wall box', ts: now - d * 5.1, type: 'electric' },
      { kind: 'fuel', add: 55.1, unit: 'L', vlt: 213.3, where: 'Frontier Pit · Diesel 10 ppm', ts: now - d * 8.8, type: 'diesel' },
    ];
  }
}
