// Clusters service — the five RPM instrument-cluster designs (rendered by the vendored cluster
// engine through gfx/cluster/clusterGL.js), plus the cockpit configuration the car's cluster uses:
// selected design, drive-mode accent, start-up animation, units shown and brightness.
// Ownership lives in the Marketplace (market service, item ids "cl-<slug>"); design 01 is included.
// C++ port: ClusterCatalogue + CockpitConfig fed to InstrumentClusterEncoder::EncodeSurface.
import { OS } from '../os/system.js';
import { ClusterPageCatalogue } from '../gfx/cluster/vendor/ClusterLayerAnalyzer.js';

// Commercial data layered over the engine catalogue (titles / descriptions come from the engine).
const META = [
  { price: 0, accent: '#ff5236', seam: [1.0, 0.42, 0.26], tags: ['Sport dial', 'G-meter', 'Flank bars'], rpm: 8500, vibe: 'Track day' },
  { price: 540, accent: '#ff2840', seam: [1.0, 0.2, 0.28], tags: ['Hockey-stick ramp', 'Octagon gear', 'Shift box'], rpm: 8500, vibe: 'Time attack' },
  { price: 1600, accent: '#e8c27a', seam: [1.0, 0.82, 0.5], tags: ['Guilloché', 'Watch case', 'Ivory numerals'], rpm: 8500, vibe: 'Grand luxe' },
  { price: 420, accent: '#3d8bff', seam: [0.26, 0.6, 1.0], tags: ['Dual dial', 'Radar fans', 'ISO telltales'], rpm: 9000, vibe: 'Daily' },
  { price: 2200, accent: '#9fe3ff', seam: [0.62, 0.9, 1.0], tags: ['10K tach', 'Quad wings', 'Trip stack'], rpm: 10000, vibe: 'Grand tourer' },
];

export const CLUSTERS = ClusterPageCatalogue.map((p, i) => ({ ...p, ...META[i], index: i, id: 'cl-' + p.slug, name: p.shortName, by: 'Frontier Motorsport' }));
export const FREE_CLUSTERS = CLUSTERS.filter((c) => !c.price).map((c) => c.id);

/** Drive-mode accents understood by the encoder (driveProfile). */
export const PROFILES = [
  { id: 0, label: 'Comfort' }, { id: 1, label: 'Sport' }, { id: 2, label: 'Track' }, { id: 3, label: 'Drift' },
];

const DEFAULTS = { theme: 0, profile: 1, bootAnim: true, brightness: 100, follow: true };

export class ClusterService {
  constructor() {
    this.cfg = { ...DEFAULTS, ...OS.storage.get('cockpit', {}) };
  }
  _save() { OS.storage.set('cockpit', this.cfg); }
  get theme() { const t = this.cfg.theme; return CLUSTERS[t] && this.owns(t) ? t : 0; }
  get current() { return CLUSTERS[this.theme]; }
  owns(t) { const c = CLUSTERS[t]; return !!c && (!c.price || !!OS.services.market?.isOwned(c.id)); }
  /** Buys design t through the Marketplace wallet. True when owned afterwards. */
  buy(t) { const c = CLUSTERS[t]; if (!c) return false; if (this.owns(t)) return true; return !!OS.services.market?.buy(c.id); }
  select(t) {
    if (!this.owns(t)) return false;
    if (t === this.cfg.theme) return true;
    this.cfg.theme = t; this._save();
    OS.bus.emit('cockpit:changed', { key: 'theme', value: t });
    return true;
  }
  get(k) { return this.cfg[k]; }
  set(k, v) { if (this.cfg[k] === v) return; this.cfg[k] = v; this._save(); OS.bus.emit('cockpit:changed', { key: k, value: v }); }
  /** Drive profile the cluster shows: follows Tune's shift mode when `follow` is on. */
  profile() {
    if (!this.cfg.follow) return this.cfg.profile;
    const m = OS.services.vehicle?.config?.gearbox?.shiftMode;
    return m === 'comfort' || m === 'eco' ? 0 : m === 'track' || m === 'race' ? 2 : 1;
  }
}
