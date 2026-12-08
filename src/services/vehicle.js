// Vehicle service: setup (configurator), paint, derived performance stats and live telemetry simulation.
import { OS } from '../os/system.js';
import { DEFAULT_PAINT } from '../gfx/carMesh.js';
import { clamp } from '../gfx/math.js';

export function makeRatios(gears, first = 3.36, top = 0.68) {
  const r = [];
  for (let i = 0; i < gears; i++) r.push(+(first * Math.pow(top / first, i / (gears - 1))).toFixed(3));
  return r;
}

export const DEFAULT_CONFIG = {
  name: 'Controlled Integrator',
  suspension: { rideFront: 0, rideRear: 5, springFront: 120, springRear: 110, bump: 6, rebound: 7, arbFront: 6, arbRear: 4, camberFront: -2.2, camberRear: -1.6, toeFront: 0.0, toeRear: 0.15 },
  drivetrain: { layout: 'AWD', split: 35, diff: 'lsd', preload: 60, accelLock: 45, decelLock: 25 },
  gearbox: { type: 'auto', gears: 7, ratios: makeRatios(7), finalDrive: 3.42, shiftMode: 'sport', launch: true, paddles: true },
  tires: { compound: 'sport', pressFront: 220, pressRear: 228, widthFront: 265, widthRear: 305 },
  brakes: { bias: 58, pressure: 90, discs: 'carbon' },
  aero: { front: 30, rear: 45, wing: true },
  engine: { map: 'sport', boost: 1.2, revLimit: 8200, tc: 4, abs: 3, esc: 'sport', profile: 'v8' },
};

export const PRESETS = [
  { name: 'Street', builtin: true, patch: { suspension: { rideFront: 25, rideRear: 25, springFront: 80, springRear: 75, bump: 4, rebound: 5, arbFront: 4, arbRear: 3, camberFront: -1, camberRear: -0.8 }, tires: { compound: 'street', pressFront: 235, pressRear: 235 }, aero: { front: 10, rear: 0, wing: false }, engine: { map: 'normal', tc: 6, abs: 5, esc: 'on' }, gearbox: { type: 'auto', shiftMode: 'comfort' } } },
  { name: 'Track', builtin: true, patch: { suspension: { rideFront: -20, rideRear: -12, springFront: 180, springRear: 165, bump: 8, rebound: 9, arbFront: 8, arbRear: 6, camberFront: -3.2, camberRear: -2.2 }, tires: { compound: 'slick', pressFront: 205, pressRear: 210 }, aero: { front: 70, rear: 85, wing: true }, engine: { map: 'race', tc: 2, abs: 1, esc: 'off' }, gearbox: { type: 'manual', shiftMode: 'race' } } },
  { name: 'Drift', builtin: true, patch: { drivetrain: { layout: 'RWD', split: 0, diff: 'locked', accelLock: 90, decelLock: 70 }, suspension: { camberFront: -4.5, camberRear: -0.5, arbFront: 9, arbRear: 2, springFront: 150, springRear: 120 }, tires: { compound: 'street', pressFront: 210, pressRear: 260 }, engine: { tc: 0, esc: 'off', map: 'race' }, gearbox: { type: 'manual' }, aero: { rear: 10 } } },
  { name: 'Rally', builtin: true, patch: { drivetrain: { layout: 'AWD', split: 45, diff: 'lsd', accelLock: 55 }, suspension: { rideFront: 55, rideRear: 55, springFront: 70, springRear: 70, bump: 3, rebound: 4, arbFront: 3, arbRear: 3, camberFront: -0.6, camberRear: -0.4 }, tires: { compound: 'offroad', pressFront: 190, pressRear: 190 }, aero: { front: 15, rear: 20 } } },
];

const COMPOUND = { street: 0.9, sport: 1.0, semi: 1.1, slick: 1.2, offroad: 0.82 };
const MAP = { eco: 0.72, normal: 0.88, sport: 1.0, race: 1.08 };

export function deepMerge(a, b) {
  const o = Array.isArray(a) ? [...a] : { ...a };
  for (const k in b) o[k] = b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) && a[k] ? deepMerge(a[k], b[k]) : b[k];
  return o;
}

// Additive stat modifiers on top of the tunable setup. Marketplace no longer sells performance parts, so these stay zero (hook kept for future use).
let PART_MODS = { power: 0, weight: 0, grip: 0, brake: 0, downforce: 0 };
export function setPartMods(m) { PART_MODS = { power: 0, weight: 0, grip: 0, brake: 0, downforce: 0, ...m }; }

export function computeStats(c) {
  const s = c.suspension, d = c.drivetrain, g = c.gearbox, t = c.tires, b = c.brakes, a = c.aero, e = c.engine, P = PART_MODS;
  const pt = OS.services?.energy?.spec; // powertrain from the Energy app: power and battery/tank mass
  const powerKw = (pt?.kw || 560) * MAP[e.map] * (1 + (e.boost - 1.2) * 0.4) * (e.revLimit / 8200) ** 0.3 * (1 + P.power);
  const weight = 1460 + ({ diesel: 40, hybrid: 150, electric: 230 }[pt?.id] || 0) + (a.wing ? 9 : 0) + (d.layout === 'AWD' ? 35 : 0) + (g.type === 'manual' ? -12 : 0) + P.weight;
  const avgW = (t.widthFront + t.widthRear) / 2;
  const pressF = (p) => 1 - Math.abs(p - 215) / 520;
  const downforce = (a.front * 0.6 + (a.wing ? a.rear : 0) * 0.9) / 100 + P.downforce; // 0..1.5
  let grip = COMPOUND[t.compound] * ((pressF(t.pressFront) + pressF(t.pressRear)) / 2) * (1 + (avgW - 285) / 900) * (1 + P.grip);
  const camberOpt = 1 - (Math.abs(s.camberFront + 2.6) + Math.abs(s.camberRear + 1.8)) / 14;
  grip *= camberOpt;
  const cda = 0.6 + downforce * 0.22;
  const vPower = Math.cbrt((powerKw * 1000 * 0.92) / (0.5 * 1.2 * cda)) * 3.6;
  const top = g.ratios[g.ratios.length - 1] * g.finalDrive;
  const vGear = (e.revLimit / (top * 60)) * 2 * Math.PI * 0.345 * 3.6;
  const topSpeed = Math.min(vPower, vGear);
  const traction = { AWD: 1.0, RWD: 0.86, FWD: 0.78 }[d.layout] * (d.diff === 'open' ? 0.92 : d.diff === 'locked' ? 0.98 : 1) * grip;
  const shiftLoss = g.type === 'manual' ? 0.12 : g.shiftMode === 'race' ? 0.05 : g.shiftMode === 'comfort' ? 0.25 : 0.1;
  const accel = Math.max(2.1, (0.5 * weight * 27.78 ** 2) / (powerKw * 1000 * 0.62 * Math.min(1, traction)) + shiftLoss * (g.gears > 6 ? 1 : 1.4) + (g.launch ? 0 : 0.25) + (e.tc === 0 ? 0.3 : 0));
  const mu = grip * (1 + downforce * 0.18);
  const biasPen = 1 - Math.abs(b.bias - 58) / 80;
  const braking = (27.78 ** 2) / (2 * mu * 9.81 * 1.05 * biasPen * (b.discs === 'carbon' ? 1.04 : 1) * (0.85 + b.pressure / 600) * (1 + P.brake));
  const stiff = (s.springFront + s.springRear) / 2;
  const low = 1 - (s.rideFront + s.rideRear) / 2 / 120;
  const balance = 1 - Math.abs((s.arbFront - s.arbRear) - 1.5) / 12;
  const handling = clamp(30 + grip * 32 + (stiff - 60) / 190 * 12 + low * 10 + balance * 8 + downforce * 10 + (d.diff === 'lsd' ? 4 : 0) + (d.layout === 'AWD' ? 2 : 0), 0, 100);
  const stability = clamp(40 + (a.wing ? a.rear : 0) * 0.25 - a.front * 0.08 + (s.arbFront - s.arbRear) * 3 + d.decelLock * 0.12 + e.tc * 2 + (e.esc === 'on' ? 8 : e.esc === 'sport' ? 4 : 0) + (d.layout === 'AWD' ? 6 : 0) - Math.abs(s.toeRear - 0.2) * 20, 0, 100);
  const comfort = clamp(100 - (stiff - 60) / 1.9 - (8 - s.bump) * -2 - (s.rideFront < 0 ? 15 : 0) + (s.rideFront + s.rideRear) / 4, 0, 100);
  return { powerKw, powerHp: powerKw * 1.341, weight, topSpeed, accel, braking, handling, stability, comfort, grip, downforce, pw: powerKw / weight * 1000 };
}

export function carGeo(c) {
  return {
    rideFront: c.suspension.rideFront, rideRear: c.suspension.rideRear,
    camberFront: c.suspension.camberFront, camberRear: c.suspension.camberRear,
    tireWidthF: c.tires.widthFront, tireWidthR: c.tires.widthRear,
    wing: c.aero.rear / 100, wingEnabled: c.aero.wing, drivetrain: c.drivetrain.layout,
    springVisual: 0.7 + (c.suspension.springFront - 60) / 380,
  };
}

export class VehicleService {
  constructor() {
    this.config = deepMerge(DEFAULT_CONFIG, OS.storage.get('vehicle.config', {}));
    if (this.config.name === 'Frontier GT-R') this.config.name = DEFAULT_CONFIG.name; // the vehicle is now the Controlled Integrator model
    this.paint = deepMerge(DEFAULT_PAINT, OS.storage.get('vehicle.paint', {}));
    this.presets = OS.storage.get('vehicle.presets', []);
    this.garage = OS.storage.get('vehicle.garage', []);
    this.telemetry = {
      speed: 0, rpm: 820, gear: 0, throttle: 0, brake: 0, gLat: 0, gLong: 0, pitch: 0, roll: 0, heading: 0,
      charge: 82, range: 412, outsideTemp: 24, cabinTemp: 21.5, coolant: 88, odometer: OS.storage.get('vehicle.odo', 12873.4),
      tires: [0, 1, 2, 3].map((i) => ({ temp: 26, pressure: i < 2 ? this.config.tires.pressFront : this.config.tires.pressRear })),
    };
    this.drive = { target: 0, source: null, turnRate: 0 };
    this._last = performance.now();
    setInterval(() => this._tick(), 100);
  }
  setConfig(c, silent) {
    this.config = c; OS.storage.set('vehicle.config', c);
    if (!silent) OS.bus.emit('vehicle:config', c);
  }
  patchConfig(patch) { this.setConfig(deepMerge(this.config, patch)); }
  setPaint(p) { this.paint = p; OS.storage.set('vehicle.paint', p); OS.bus.emit('vehicle:paint', p); }
  stats(c = this.config) { return computeStats(c); }
  geo(c = this.config) { return carGeo(c); }
  savePreset(name, c = this.config) {
    this.presets = this.presets.filter((p) => p.name !== name);
    this.presets.unshift({ name, config: JSON.parse(JSON.stringify(c)), ts: Date.now() });
    OS.storage.set('vehicle.presets', this.presets); OS.bus.emit('vehicle:presets', this.presets);
  }
  deletePreset(name) { this.presets = this.presets.filter((p) => p.name !== name); OS.storage.set('vehicle.presets', this.presets); OS.bus.emit('vehicle:presets', this.presets); }
  saveGarage(name, p = this.paint, thumb = null) {
    this.garage.unshift({ name, paint: JSON.parse(JSON.stringify(p)), thumb, ts: Date.now() });
    this.garage = this.garage.slice(0, 16);
    OS.storage.set('vehicle.garage', this.garage); OS.bus.emit('vehicle:garage', this.garage);
  }
  deleteGarage(i) { this.garage.splice(i, 1); OS.storage.set('vehicle.garage', this.garage); OS.bus.emit('vehicle:garage', this.garage); }

  /** External drivers (navigation sim, telemetry test drive) request a target speed (km/h) + turn rate (rad/s). */
  setDrive(source, targetKmh, turnRate = 0, heading) {
    this.drive = { source, target: targetKmh, turnRate };
    if (heading != null) this.telemetry.heading = heading;
  }
  releaseDrive(source) { if (this.drive.source === source) this.drive = { target: 0, source: null, turnRate: 0 }; }

  _tick() {
    const now = performance.now(), dt = Math.min(0.3, (now - this._last) / 1000); this._last = now;
    const T = this.telemetry, c = this.config, d = this.drive;
    const v = T.speed / 3.6, vt = d.target / 3.6;
    const acc = clamp((vt - v) * 0.9, -8.5, 5.5);
    const nv = Math.max(0, v + acc * dt);
    T.speed = nv * 3.6;
    T.throttle = clamp(acc > 0.2 ? acc / 5.5 + 0.15 : 0, 0, 1);
    T.brake = clamp(acc < -0.3 ? -acc / 8.5 : 0, 0, 1);
    T.gLong += (acc / 9.81 - T.gLong) * 0.4;
    T.gLat += ((d.turnRate * nv) / 9.81 - T.gLat) * 0.4;
    T.heading = (T.heading + d.turnRate * dt) % (Math.PI * 2);
    // gearbox
    const g = c.gearbox, wheelRpm = (nv / (2 * Math.PI * 0.345)) * 60;
    if (nv < 0.5) { T.gear = 0; T.rpm += (820 + T.throttle * 600 - T.rpm) * 0.3; }
    else {
      if (T.gear < 1) T.gear = 1;
      let rpm = wheelRpm * g.ratios[T.gear - 1] * g.finalDrive;
      const up = { comfort: 0.55, sport: 0.78, race: 0.93 }[g.shiftMode] * c.engine.revLimit;
      if (rpm > up && T.gear < g.gears) T.gear++;
      else if (rpm < 1700 && T.gear > 1) T.gear--;
      rpm = wheelRpm * g.ratios[T.gear - 1] * g.finalDrive;
      T.rpm = clamp(Math.max(900, rpm), 800, c.engine.revLimit);
    }
    // body motion
    const stiff = (c.suspension.springFront + c.suspension.springRear) / 2;
    T.pitch += (-T.gLong * 2.6 * (120 / stiff) - T.pitch) * 0.3;
    T.roll += (T.gLat * 3.4 * (120 / stiff) * (10 / (c.suspension.arbFront + c.suspension.arbRear + 2)) - T.roll) * 0.3;
    // tyres
    T.tires.forEach((ty, i) => {
      const front = i < 2, base = front ? c.tires.pressFront : c.tires.pressRear;
      const target = 24 + T.speed * 0.22 + Math.abs(T.gLat) * 26 + (front ? T.brake * 18 : T.throttle * 12) + (c.tires.compound === 'slick' ? 6 : 0);
      ty.temp += (target - ty.temp) * 0.02;
      ty.pressure = base * (1 + (ty.temp - 24) * 0.0022);
    });
    T.coolant += ((88 + T.throttle * 8) - T.coolant) * 0.01;
    T.odometer += (nv * dt) / 1000;
    if (OS.services.energy) OS.services.energy.consume(nv * dt, dt, T); // fuel / battery, range (energy service)
    else { T.charge = Math.max(5, T.charge - nv * dt * 0.00009); T.range = T.charge * 5.1; }
    T.outsideTemp = 24 + Math.sin(now / 600000) * 1.5;
    if (Math.random() < 0.01) OS.storage.set('vehicle.odo', T.odometer);
    OS.bus.emit('vehicle:telemetry', T);
  }
}
