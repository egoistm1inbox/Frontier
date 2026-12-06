// Navigation service: procedural city map, POI search, A* routing, maneuvers and guidance simulation.
import { OS } from '../os/system.js';
import { rng } from '../gfx/math.js';

const ROW_NAMES = ['Kruger St', 'Voortrekker Rd', 'Elston Ave', 'Princes Ave', 'Woburn Ave', 'Tom Jones St', 'Harpur Ave', 'Bunyan St', 'Mowbray Ave', 'Ampthill Ave', 'Cranbourne Ave', 'Lakefield Ave', 'Rietfontein Rd', 'Pretoria Rd', 'Ridge Rd', 'Bedford Ave', 'Kemston Ave'];
const COL_NAMES = ['1st Ave', '2nd Ave', '3rd Ave', 'Ash St', 'Birch St', 'Cedar St', 'Delta Rd', 'Ember Ln', 'Fir St', 'Glen Rd', 'Hill St', 'Iris Ave', 'Jade St', 'Kloof Rd', 'Lark St', 'Maple Ave', 'North Rd', 'Oak St', 'Pine Ave', 'Quarry Rd', 'Reef Rd', 'Sable St', 'Tern Ave', 'Umber St'];
const POI_DEFS = [
  { cat: 'arena', icon: 'arena', names: ['Frontier Arena', 'Velocity Dome', 'Neon Docks Circuit'] },
  { cat: 'garage', icon: 'wrench', names: ['Apex Tuning', 'Torque Works', 'Redline Garage', 'Boost Lab', 'Camber & Co'] },
  { cat: 'fuel', icon: 'fuel', names: ['VoltCharge Hub', 'Shell Rietfontein', 'Engen Ridge', 'Supercharge North', 'Fuel Stop 24'] },
  { cat: 'food', icon: 'food', names: ['Pit Stop Diner', 'Bunny Chow Co.', 'The Grid Café', 'Braai Republic', 'Nitro Coffee', 'Lakeside Grill'] },
  { cat: 'parking', icon: 'parking', names: ['Arena Parking', 'Central Garage P', 'Mall Parking', 'Lakeside P'] },
  { cat: 'pit', icon: 'flag', names: ['Pit Lane East', 'Pit Lane West'] },
  { cat: 'shop', icon: 'star', names: ['Northmead Mall', 'Lakefield Centre', 'Parts & Performance', 'Racing Wear'] },
];
export const CATEGORIES = [
  { id: 'arena', label: 'Arenas', icon: 'arena' }, { id: 'garage', label: 'Garages', icon: 'wrench' }, { id: 'fuel', label: 'Charge & Fuel', icon: 'fuel' },
  { id: 'food', label: 'Food', icon: 'food' }, { id: 'parking', label: 'Parking', icon: 'parking' }, { id: 'shop', label: 'Shops', icon: 'star' },
];
const SPEED = { highway: 100, avenue: 60, street: 40 };

export function generateMap(seed = 2026) {
  const R = rng(seed);
  const cols = 24, rows = 16, sx = 270, sy = 260;
  const W = cols * sx, H = rows * sy;
  const nodes = [], edges = [], grid = [];
  for (let j = 0; j < rows; j++) {
    grid.push([]);
    for (let i = 0; i < cols; i++) {
      let x = i * sx + (R() - 0.5) * 70, y = j * sy + (R() - 0.5) * 70;
      x += Math.sin(y / 800) * 90; y += Math.sin(x / 1100) * 70;
      const n = { id: nodes.length, x, y, e: [], i, j };
      nodes.push(n); grid[j].push(n);
    }
  }
  const riverX = (y) => W * 0.62 + Math.sin(y / 700) * 260 + Math.sin(y / 230) * 60;
  const addEdge = (a, b, cls, name) => {
    const len = Math.hypot(a.x - b.x, a.y - b.y);
    const e = { id: edges.length, a: a.id, b: b.id, len, cls, speed: SPEED[cls], name };
    edges.push(e); a.e.push(e.id); b.e.push(e.id); return e;
  };
  const ringR = [1, rows - 2], ringC = [1, cols - 2];
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols - 1; i++) {
    const a = grid[j][i], b = grid[j][i + 1];
    const ring = ringR.includes(j) && i >= 1 && i < cols - 2;
    const avenue = j % 4 === 2;
    const crossesRiver = (a.x - riverX(a.y)) * (b.x - riverX(b.y)) < 0;
    if (crossesRiver && !ring && !avenue && j % 3 !== 0) continue;
    if (!ring && !avenue && R() < 0.1) continue;
    addEdge(a, b, ring ? 'highway' : avenue ? 'avenue' : 'street', ring ? 'N12 Ring Rd' : ROW_NAMES[j % ROW_NAMES.length]);
  }
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows - 1; j++) {
    const a = grid[j][i], b = grid[j + 1][i];
    const ring = ringC.includes(i) && j >= 1 && j < rows - 2;
    const avenue = i % 5 === 3;
    if (!ring && !avenue && R() < 0.1) continue;
    addEdge(a, b, ring ? 'highway' : avenue ? 'avenue' : 'street', ring ? 'N12 Ring Rd' : COL_NAMES[i % COL_NAMES.length]);
  }
  // diagonal expressway
  for (let k = 0; k < 11; k++) { const a = grid[rows - 3 - k]?.[3 + k * 2], b = grid[rows - 4 - k]?.[5 + k * 2]; if (a && b) addEdge(a, b, 'highway', 'R21 Expressway'); }
  // blocks: parks, water, buildings
  const parks = [], buildings = [], lake = [];
  const lakeC = { x: W * 0.28, y: H * 0.7, rx: 420, ry: 260 };
  for (let a = 0; a < 40; a++) { const t = (a / 40) * Math.PI * 2; lake.push([lakeC.x + Math.cos(t) * lakeC.rx * (1 + Math.sin(t * 3) * 0.08), lakeC.y + Math.sin(t) * lakeC.ry * (1 + Math.cos(t * 2) * 0.1)]); }
  const inLake = (x, y) => ((x - lakeC.x) / (lakeC.rx + 120)) ** 2 + ((y - lakeC.y) / (lakeC.ry + 120)) ** 2 < 1;
  for (let j = 0; j < rows - 1; j++) for (let i = 0; i < cols - 1; i++) {
    const q = [grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]];
    const cx = (q[0].x + q[2].x) / 2, cy = (q[0].y + q[2].y) / 2;
    if (Math.abs(cx - riverX(cy)) < 200 || inLake(cx, cy)) continue;
    const bil = (u, v) => { const ax = q[0].x + (q[1].x - q[0].x) * u, ay = q[0].y + (q[1].y - q[0].y) * u, bx = q[3].x + (q[2].x - q[3].x) * u, by = q[3].y + (q[2].y - q[3].y) * u; return [ax + (bx - ax) * v, ay + (by - ay) * v]; };
    if (R() < 0.08) { parks.push([bil(0.1, 0.1), bil(0.9, 0.1), bil(0.9, 0.9), bil(0.1, 0.9)]); continue; }
    const nu = 2 + Math.floor(R() * 3), nv = 2 + Math.floor(R() * 2);
    for (let a = 0; a < nu; a++) for (let b = 0; b < nv; b++) {
      if (R() < 0.12) continue;
      const u0 = 0.1 + (a / nu) * 0.8, u1 = 0.1 + ((a + 1) / nu) * 0.8 - 0.03, v0 = 0.1 + (b / nv) * 0.8, v1 = 0.1 + ((b + 1) / nv) * 0.8 - 0.03;
      const s = (R() - 0.5) * 0.04;
      buildings.push([bil(u0 + s, v0), bil(u1, v0 + s), bil(u1 - s, v1), bil(u0, v1 - s)]);
    }
  }
  const river = [];
  for (let y = -200; y <= H + 200; y += 60) river.push([riverX(y), y]);
  // POIs
  const pois = [];
  const used = new Set();
  for (const def of POI_DEFS) for (const name of def.names) {
    let n, guard = 0;
    do { n = nodes[Math.floor(R() * nodes.length)]; guard++; } while ((used.has(n.id) || n.e.length < 2 || n.i < 2 || n.j < 2 || n.i > cols - 3 || n.j > rows - 3) && guard < 200);
    used.add(n.id);
    pois.push({ id: 'poi' + pois.length, name, cat: def.cat, icon: def.icon, x: n.x + 30, y: n.y + 30, node: n.id, rating: (3.8 + R() * 1.2).toFixed(1), open: R() > 0.15 });
  }
  const home = grid[rows - 4][4];
  pois.push({ id: 'home', name: 'Home', cat: 'home', icon: 'home2', x: home.x + 25, y: home.y + 25, node: home.id, rating: '', open: true });
  return { nodes, edges, buildings, parks, lake, river, pois, W, H, homeNode: home.id };
}

class Heap {
  constructor() { this.a = []; }
  push(x, p) { const a = this.a; a.push([p, x]); let i = a.length - 1; while (i > 0) { const j = (i - 1) >> 1; if (a[j][0] <= a[i][0]) break; [a[i], a[j]] = [a[j], a[i]]; i = j; } }
  pop() { const a = this.a, top = a[0], last = a.pop(); if (a.length) { a[0] = last; let i = 0; for (;;) { const l = i * 2 + 1, r = l + 1; let m = i; if (l < a.length && a[l][0] < a[m][0]) m = l; if (r < a.length && a[r][0] < a[m][0]) m = r; if (m === i) break; [a[i], a[m]] = [a[m], a[i]]; i = m; } } return top[1]; }
  get size() { return this.a.length; }
}

export function route(map, from, to, mode = 'fastest') {
  const { nodes, edges } = map;
  const tgt = nodes[to];
  const h = (n) => { const d = Math.hypot(n.x - tgt.x, n.y - tgt.y); return mode === 'shortest' ? d : d / (100 / 3.6); };
  const g = new Map([[from, 0]]), prev = new Map(), open = new Heap(), closed = new Set();
  open.push(from, h(nodes[from]));
  while (open.size) {
    const cur = open.pop();
    if (cur === to) break;
    if (closed.has(cur)) continue;
    closed.add(cur);
    for (const eid of nodes[cur].e) {
      const e = edges[eid];
      if (mode === 'nohighway' && e.cls === 'highway') continue;
      const nb = e.a === cur ? e.b : e.a;
      const cost = mode === 'shortest' ? e.len : e.len / (e.speed / 3.6) + 4; // +4 s per intersection
      const ng = g.get(cur) + cost;
      if (ng < (g.get(nb) ?? Infinity)) { g.set(nb, ng); prev.set(nb, { node: cur, edge: eid }); open.push(nb, ng + h(nodes[nb])); }
    }
  }
  if (!prev.has(to) && from !== to) return null;
  const path = [to], pe = [];
  let c = to;
  while (c !== from) { const p = prev.get(c); pe.unshift(p.edge); c = p.node; path.unshift(c); }
  const pts = path.map((id) => [nodes[id].x, nodes[id].y]);
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  let time = 0; pe.forEach((eid) => { time += edges[eid].len / (edges[eid].speed / 3.6) + 3; });
  const r = { nodes: path, edges: pe, pts, cum, length: cum[cum.length - 1], time, mode };
  r.maneuvers = maneuvers(map, r);
  return r;
}

function maneuvers(map, r) {
  const { edges } = map, out = [];
  for (let k = 1; k < r.pts.length - 1; k++) {
    const [x0, y0] = r.pts[k - 1], [x1, y1] = r.pts[k], [x2, y2] = r.pts[k + 1];
    const a1 = Math.atan2(y1 - y0, x1 - x0), a2 = Math.atan2(y2 - y1, x2 - x1);
    let d = a2 - a1; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2;
    const deg = (d * 180) / Math.PI, inName = edges[r.edges[k - 1]].name, outName = edges[r.edges[k]].name;
    const ad = Math.abs(deg);
    if (ad < 28 && inName === outName) continue;
    const right = deg > 0;
    let type, icon, verb;
    if (ad < 28) { type = 'continue'; icon = 'straight'; verb = 'Continue onto'; }
    else if (ad < 60) { type = right ? 'slightRight' : 'slightLeft'; icon = type; verb = right ? 'Bear right onto' : 'Bear left onto'; }
    else if (ad < 150) { type = right ? 'right' : 'left'; icon = right ? 'turnRight' : 'turnLeft'; verb = right ? 'Turn right onto' : 'Turn left onto'; }
    else { type = 'uturn'; icon = 'uturn'; verb = 'Make a U-turn onto'; }
    if (edges[r.edges[k]].cls === 'highway' && edges[r.edges[k - 1]].cls !== 'highway') verb = right ? 'Take the ramp right onto' : 'Take the ramp left onto';
    out.push({ at: r.cum[k], k, type, icon, street: outName, text: `${verb} ${outName}` });
  }
  out.push({ at: r.length, k: r.pts.length - 1, type: 'arrive', icon: 'arrive', street: 'Destination', text: 'Arrive at destination' });
  return out;
}

export class NavService {
  constructor() {
    this.map = generateMap();
    const saved = OS.storage.get('nav', {});
    this.recents = saved.recents || [];
    this.saved = saved.saved || [];
    this.simSpeed = saved.simSpeed || 4;
    const start = this.map.nodes[saved.node ?? this.map.homeNode];
    this.state = { active: false, pos: { x: start.x, y: start.y }, node: start.id, heading: -Math.PI / 2, dest: null, route: null, s: 0, v: 0, next: null, after: null, remaining: 0, eta: null, speedLimit: 0, street: this.streetAt(start.x, start.y) };
    setInterval(() => this._tick(0.1), 100);
    this._slow = 0;
  }
  _save() { OS.storage.set('nav', { recents: this.recents, saved: this.saved, simSpeed: this.simSpeed, node: this.state.node }); }
  poi(id) { return this.map.pois.find((p) => p.id === id) || this.saved.find((p) => p.id === id); }
  search(q, cat) {
    q = (q || '').trim().toLowerCase();
    const here = this.state.pos;
    let res = [...this.map.pois, ...this.saved];
    if (cat) res = res.filter((p) => p.cat === cat);
    if (q) {
      res = res.filter((p) => p.name.toLowerCase().includes(q) || p.cat.includes(q));
      const streets = new Map();
      for (const e of this.map.edges) if (e.name.toLowerCase().includes(q) && !streets.has(e.name)) { const a = this.map.nodes[e.a]; streets.set(e.name, { id: 'st_' + e.id, name: e.name, cat: 'street', icon: 'route', x: a.x, y: a.y, node: a.id }); }
      res = res.concat([...streets.values()].slice(0, 6));
    }
    return res.map((p) => ({ ...p, dist: Math.hypot(p.x - here.x, p.y - here.y) })).sort((a, b) => a.dist - b.dist);
  }
  nearestNode(x, y) { let best = null, bd = Infinity; for (const n of this.map.nodes) { if (!n.e.length) continue; const d = (n.x - x) ** 2 + (n.y - y) ** 2; if (d < bd) { bd = d; best = n; } } return best; }
  streetAt(x, y) {
    let best = null, bd = Infinity;
    for (const e of this.map.edges) {
      const a = this.map.nodes[e.a], b = this.map.nodes[e.b];
      const dx = b.x - a.x, dy = b.y - a.y, t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy)));
      const d = (a.x + dx * t - x) ** 2 + (a.y + dy * t - y) ** 2;
      if (d < bd) { bd = d; best = e; }
    }
    return best?.name || '';
  }
  plan(dest) {
    const from = this.state.active ? this._currentNode() : this.state.node;
    const to = dest.node ?? this.nearestNode(dest.x, dest.y).id;
    const routes = ['fastest', 'shortest', 'nohighway'].map((m) => ({ mode: m, r: route(this.map, from, to, m) })).filter((x) => x.r);
    // drop duplicates
    const uniq = []; for (const x of routes) if (!uniq.find((u) => u.r.nodes.join() === x.r.nodes.join())) uniq.push(x);
    return uniq;
  }
  _currentNode() { const r = this.state.route; if (!r) return this.state.node; let k = 0; while (k < r.cum.length - 1 && r.cum[k + 1] <= this.state.s) k++; return r.nodes[Math.min(r.nodes.length - 1, k + 1)]; }
  start(dest, r) {
    this.state.active = true; this.state.dest = dest; this.state.route = r; this.state.s = 0; this.state.v = 0;
    this.recents = [dest, ...this.recents.filter((x) => x.id !== dest.id)].slice(0, 8);
    this._save();
    this._update();
    OS.bus.emit('nav:update', this.state);
    OS.notifications.post({ app: 'navigation', title: `Navigating to ${dest.name}`, text: `${OS.settings.dist(r.length)} · ${Math.round(r.time / 60)} min`, silent: true, ongoing: true, action: { app: 'navigation' } });
  }
  stop(arrived = false) {
    const st = this.state;
    if (!st.active) return;
    st.active = false;
    const r = st.route;
    if (r) { const n = arrived ? r.nodes[r.nodes.length - 1] : this._currentNode(); st.node = n; }
    st.route = null; st.next = null; st.v = 0;
    OS.services.vehicle.releaseDrive('nav');
    OS.notifications.list.filter((n) => n.app === 'navigation' && n.ongoing).forEach((n) => OS.notifications.dismiss(n.id));
    if (arrived) OS.notifications.post({ app: 'navigation', title: `You have arrived`, text: st.dest?.name, action: { app: 'navigation' } });
    this._save();
    OS.bus.emit('nav:update', st);
  }
  saveDest(p) { if (!this.saved.find((s) => s.id === p.id)) { this.saved.unshift({ ...p, id: p.id.startsWith('pin') ? p.id : 'fav_' + p.id, cat: p.cat === 'pin' ? 'saved' : p.cat }); this._save(); } }
  unsave(id) { this.saved = this.saved.filter((s) => s.id !== id); this._save(); }
  setSimSpeed(v) { this.simSpeed = v; this._save(); }
  _tick(dt) {
    const st = this.state;
    if (!st.active || !st.route) return;
    const r = st.route;
    let k = 0; while (k < r.cum.length - 2 && r.cum[k + 1] <= st.s) k++;
    const edge = this.map.edges[r.edges[k]];
    st.speedLimit = edge.speed; st.street = edge.name;
    let target = edge.speed / 3.6 * 0.95;
    const nx = r.maneuvers.find((m) => m.at > st.s + 0.5);
    if (nx) {
      const d = nx.at - st.s;
      const slow = nx.type === 'arrive' ? 0 : nx.type === 'continue' ? target : nx.type.startsWith('slight') ? 12 : 7;
      if (d < 140) target = Math.min(target, slow + d * 0.12);
    }
    const a = target > st.v ? 3.2 : -5.5;
    st.v = Math.max(0, st.v + Math.sign(target - st.v) * Math.min(Math.abs(target - st.v), Math.abs(a) * dt * this.simSpeed));
    if (st.v < 1.5 && nx?.type === 'arrive') st.v = 1.5;
    st.s += st.v * dt * this.simSpeed;
    if (st.s >= r.length - 0.5) { st.s = r.length; this._update(); this.stop(true); return; }
    this._update();
    if (++this._slow % 5 === 0) OS.bus.emit('nav:update', st);
    OS.bus.emit('nav:tick', st);
  }
  _update() {
    const st = this.state, r = st.route;
    let k = 0; while (k < r.cum.length - 2 && r.cum[k + 1] <= st.s) k++;
    const seg = r.cum[k + 1] - r.cum[k] || 1, t = (st.s - r.cum[k]) / seg;
    const [x0, y0] = r.pts[k], [x1, y1] = r.pts[k + 1];
    st.pos = { x: x0 + (x1 - x0) * t, y: y0 + (y1 - y0) * t };
    const hd = Math.atan2(y1 - y0, x1 - x0);
    let dh = hd - st.heading; while (dh > Math.PI) dh -= Math.PI * 2; while (dh < -Math.PI) dh += Math.PI * 2;
    st.heading += dh * 0.35;
    const idx = r.maneuvers.findIndex((m) => m.at > st.s + 0.5);
    const m = r.maneuvers[idx], m2 = r.maneuvers[idx + 1];
    st.next = m ? { ...m, dist: m.at - st.s } : null;
    st.after = m2 ? { ...m2, dist: m2.at - st.s } : null;
    st.remaining = r.length - st.s;
    st.remainingTime = (st.remaining / r.length) * r.time / 1;
    st.eta = new Date(Date.now() + (st.remainingTime * 1000));
    OS.services.vehicle.setDrive('nav', st.v * 3.6 * Math.min(1, 1 + (this.simSpeed - 1) * 0), dh * 2, st.heading);
  }
}
