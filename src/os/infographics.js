// Infographic kit: fine-line SVG instruments shared by apps (tick tapes, heading tape, arc gauge,
// inclinometer, G-plot, dot plot, segmented bar). Each builder returns { el, set(...) } and only
// mutates attributes on update, so they are cheap to drive at 60 fps. Pure vector geometry so the
// same shapes map 1:1 onto a C++ vector renderer later.
const NS = 'http://www.w3.org/2000/svg';
export function s(tag, attrs = {}, ...kids) {
  const e = document.createElementNS(NS, tag);
  for (const k in attrs) if (attrs[k] != null) e.setAttribute(k, attrs[k]);
  for (const k of kids) if (k != null) e.append(k);
  return e;
}
const rad = (d) => (d * Math.PI) / 180;
const pol = (cx, cy, r, a) => [cx + r * Math.cos(rad(a)), cy + r * Math.sin(rad(a))];
/** Path of radial tick marks between angles a0..a1 (degrees, 0 = +x, clockwise). */
export function arcTicks(cx, cy, r, a0, a1, n, len) {
  let d = '';
  for (let i = 0; i <= n; i++) { const a = a0 + ((a1 - a0) * i) / n, [x0, y0] = pol(cx, cy, r, a), [x1, y1] = pol(cx, cy, r - len, a); d += `M${x0.toFixed(1)} ${y0.toFixed(1)}L${x1.toFixed(1)} ${y1.toFixed(1)}`; }
  return d;
}
export function arcPath(cx, cy, r, a0, a1) {
  const [x0, y0] = pol(cx, cy, r, a0), [x1, y1] = pol(cx, cy, r, a1), large = Math.abs(a1 - a0) > 180 ? 1 : 0, sw = a1 > a0 ? 1 : 0;
  return `M${x0.toFixed(1)} ${y0.toFixed(1)}A${r} ${r} 0 ${large} ${sw} ${x1.toFixed(1)} ${y1.toFixed(1)}`;
}

/**
 * Linear tick tape (Audi cluster style): ticks + labels with a row of blocks beneath that fill up to
 * the value. dir = -1 puts the minimum on the right. redFrom colours blocks at/after that value red.
 */
export function linearTape({ w = 420, h = 64, min = 0, max = 100, minor = 5, major = 25, label = (v) => v, dir = 1, redFrom = null, hiLabel = null }) {
  const pad = 10, base = h - 18, n = Math.round((max - min) / minor);
  const X = (v) => (dir > 0 ? pad + ((v - min) / (max - min)) * (w - pad * 2) : w - pad - ((v - min) / (max - min)) * (w - pad * 2));
  let ticks = '', majors = '';
  const lbl = s('g');
  for (let i = 0; i <= n; i++) {
    const v = min + i * minor, x = X(v).toFixed(1), isMaj = Math.abs((v - min) % major) < 1e-6;
    if (isMaj) { majors += `M${x} ${base}V${base - 22}`; lbl.append(s('text', { x, y: base - 30, 'text-anchor': 'middle', class: 'ig-lbl' }, String(label(v)))); }
    else ticks += `M${x} ${base}V${base - 10}`;
  }
  const blocks = s('g');
  const bw = Math.abs(X(min + minor) - X(min)) * 0.62;
  const bl = [];
  for (let i = 0; i < n; i++) {
    const v = min + (i + 0.5) * minor, r = s('rect', { x: (X(v) - bw / 2).toFixed(1), y: base + 4, width: bw.toFixed(1), height: 12, rx: 1.5, fill: 'var(--tick2)' });
    r._v = v; r._red = redFrom != null && v >= redFrom; bl.push(r); blocks.append(r);
  }
  const el = s('svg', { class: 'ig ig-tape', viewBox: `0 0 ${w} ${h}`, width: w, height: h, preserveAspectRatio: 'xMidYMid meet' },
    s('path', { d: ticks, class: 'ig-tick2', 'stroke-width': 1.5 }), s('path', { d: majors, class: 'ig-tick', 'stroke-width': 2 }), lbl, blocks);
  let last = -1;
  return {
    el,
    set(v) {
      const k = Math.max(0, Math.min(n, Math.round((v - min) / minor)));
      if (k === last) return; last = k;
      bl.forEach((r, i) => r.setAttribute('fill', i < k ? (r._red ? 'var(--bad)' : (hiLabel || 'var(--accent)')) : r._red ? 'rgba(255,59,78,.22)' : 'var(--tick2)'));
    },
  };
}

/** Scrolling compass tape (±span° window), centre marker. */
export function headingTape({ w = 460, h = 64, span = 60 }) {
  const base = h - 18, ticks = s('path', { class: 'ig-tick', 'stroke-width': 1.6 }), labels = s('g');
  const pool = Array.from({ length: 6 }, () => { const t = s('text', { y: base - 30, 'text-anchor': 'middle', class: 'ig-lbl' }); labels.append(t); return t; });
  const mark = s('rect', { x: w / 2 - 7, y: base + 4, width: 14, height: 12, rx: 2, fill: 'var(--accent)' });
  const el = s('svg', { class: 'ig ig-tape', viewBox: `0 0 ${w} ${h}`, width: w, height: h }, ticks, labels, mark,
    s('path', { d: `M${w / 2} ${base + 2}V${base - 26}`, stroke: 'var(--accent)', 'stroke-width': 2 }));
  let last = null;
  return {
    el,
    set(deg) {
      deg = ((deg % 360) + 360) % 360; const r = Math.round(deg * 2) / 2; if (r === last) return; last = r;
      const px = (w - 20) / (span * 2); let d = '', li = 0;
      const start = Math.ceil((deg - span) / 5) * 5;
      for (let a = start; a <= deg + span; a += 5) {
        const x = (w / 2 + (a - deg) * px).toFixed(1), maj = ((a % 30) + 30) % 30 === 0;
        d += `M${x} ${base}V${base - (maj ? 20 : 9)}`;
        if (maj && li < pool.length) { const t = pool[li++]; t.setAttribute('x', x); t.textContent = String(((a % 360) + 360) % 360); }
      }
      for (; li < pool.length; li++) pool[li].textContent = '';
      ticks.setAttribute('d', d);
    },
  };
}

/**
 * Thin arc gauge (minimal speedo style): fine tick ring, outside labels, value arc, optional red zone,
 * needle. size is the viewBox; a0/a1 sweep in degrees.
 */
export function arcGauge({ size = 520, min = 0, max = 8, majors = 8, minors = 5, a0 = 135, a1 = 405, redFrom = null, label = (v) => v, needle = true }) {
  const c = size / 2, R = size * 0.42, sweep = a1 - a0;
  const A = (v) => a0 + ((Math.max(min, Math.min(max, v)) - min) / (max - min)) * sweep;
  const lbls = s('g');
  for (let i = 0; i <= majors; i++) {
    const v = min + ((max - min) * i) / majors, [x, y] = pol(c, c, R - 46, A(v));
    lbls.append(s('text', { x: x.toFixed(1), y: (y + 6).toFixed(1), 'text-anchor': 'middle', class: `ig-lbl ${redFrom != null && v >= redFrom ? 'red' : ''}`, style: `font-size:${size * 0.04}px${redFrom != null && v >= redFrom ? ';fill:var(--bad)' : ''}` }, String(label(v))));
  }
  const prog = s('path', { d: arcPath(c, c, R + 10, a0, a0 + 0.01), fill: 'none', stroke: 'var(--accent)', 'stroke-width': 6, 'stroke-linecap': 'round' });
  const nd = s('g', {}, s('path', { d: `M${c} ${c}L${c + R - 18} ${c}`, stroke: 'var(--text)', 'stroke-width': 3, 'stroke-linecap': 'round' }), s('circle', { cx: c, cy: c, r: 14, fill: 'var(--bg-bottom, #111)', stroke: 'var(--accent)', 'stroke-width': 3 }));
  const el = s('svg', { class: 'ig ig-arc', viewBox: `0 0 ${size} ${size}` },
    s('path', { d: arcPath(c, c, R + 10, a0, a1), fill: 'none', stroke: 'var(--tick2)', 'stroke-width': 6, 'stroke-linecap': 'round' }),
    redFrom != null ? s('path', { d: arcPath(c, c, R + 10, A(redFrom), a1), fill: 'none', stroke: 'rgba(255,59,78,.55)', 'stroke-width': 6 }) : null,
    s('path', { d: arcTicks(c, c, R - 4, a0, a1, majors * minors, 10), class: 'ig-tick2', 'stroke-width': 1.5 }),
    s('path', { d: arcTicks(c, c, R - 4, a0, a1, majors, 22), class: 'ig-tick', 'stroke-width': 2.5 }),
    lbls, prog, needle ? nd : null);
  return {
    el,
    set(v) {
      const a = A(v);
      prog.setAttribute('d', arcPath(c, c, R + 10, a0, Math.max(a0 + 0.01, a)));
      prog.setAttribute('stroke', redFrom != null && v >= redFrom ? 'var(--bad)' : 'var(--accent)');
      if (needle) nd.setAttribute('transform', `rotate(${a.toFixed(2)} ${c} ${c})`);
    },
  };
}

const SIDE = 'M-92 10 C-90 -2 -76 -6 -58 -8 L-34 -26 C-20 -33 22 -34 38 -27 L64 -10 C80 -8 90 -2 92 10 L92 16 L-92 16 Z';
const REAR = 'M-54 22 L-54 -2 L-44 -10 L-32 -34 C-22 -40 22 -40 32 -34 L44 -10 L54 -2 L54 22 Z';
/** Inclinometer (Audi style): side arcs with ticks + red limit marks, horizon, rotating car silhouette. */
export function inclinometer({ view = 'side', size = 300, limit = 30, image = null }) {
  const c = size / 2, R = size * 0.44;
  // The vehicle is either a rendered image of the real model (setImage) or the line-art fallback.
  const art = view === 'side'
    ? s('g', {}, s('path', { d: SIDE, fill: 'rgba(255,255,255,.04)', stroke: 'var(--text)', 'stroke-width': 2.4, 'stroke-linejoin': 'round' }),
      s('path', { d: 'M-30 -22 L30 -22 L46 -10 L-46 -10 Z', fill: 'rgba(255,255,255,.12)' }),
      s('circle', { cx: -56, cy: 16, r: 14, fill: '#0f1012', stroke: 'var(--text)', 'stroke-width': 2.4 }), s('circle', { cx: 56, cy: 16, r: 14, fill: '#0f1012', stroke: 'var(--text)', 'stroke-width': 2.4 }))
    : s('g', {}, s('path', { d: REAR, fill: 'rgba(255,255,255,.04)', stroke: 'var(--text)', 'stroke-width': 2.4, 'stroke-linejoin': 'round' }),
      s('path', { d: 'M-28 -30 L28 -30 L36 -12 L-36 -12 Z', fill: 'rgba(255,255,255,.12)' }),
      s('rect', { x: -60, y: 14, width: 18, height: 16, rx: 3, fill: 'var(--text)' }), s('rect', { x: 42, y: 14, width: 18, height: 16, rx: 3, fill: 'var(--text)' }));
  const img = s('image', { preserveAspectRatio: 'xMidYMax meet' });
  const mast = s('path', { d: view === 'side' ? 'M0 -34 L0 -70' : 'M0 -38 L0 -72', stroke: 'var(--text2)', 'stroke-width': 1.5 });
  const car = s('g', {}, art, img, mast);
  const setImage = (url, aspect = 0.4) => {
    if (!url) { art.style.display = ''; img.removeAttribute('href'); return; }
    const w = R * (view === 'side' ? 1.86 : 1.36), hh = w * aspect;
    img.setAttribute('href', url); img.setAttribute('x', -w / 2); img.setAttribute('y', 34 - hh); img.setAttribute('width', w); img.setAttribute('height', hh);
    mast.setAttribute('d', `M0 ${34 - hh - 2} L0 ${34 - hh - 34}`);
    art.style.display = 'none';
  };
  if (image) setImage(image.url, image.aspect);
  const tilt = s('g', { transform: `translate(${c} ${c + 18})` }, s('path', { d: `M${-R} 34 H${R}`, stroke: 'var(--bad)', 'stroke-width': 1.6 }), car);
  const sideArcs = s('g');
  for (const sgn of [-1, 1]) {
    const mid = sgn < 0 ? 180 : 0;
    sideArcs.append(s('path', { d: arcPath(c, c, R, mid - 40, mid + 40), fill: 'none', stroke: 'var(--tick2)', 'stroke-width': 10 }));
    sideArcs.append(s('path', { d: arcTicks(c, c, R + 5, mid - 40, mid + 40, 16, 10), class: 'ig-tick', 'stroke-width': 1.4 }));
    for (const lim of [-limit, limit]) { const [x0, y0] = pol(c, c, R + 8, mid + lim), [x1, y1] = pol(c, c, R - 14, mid + lim); sideArcs.append(s('path', { d: `M${x0} ${y0}L${x1} ${y1}`, stroke: 'var(--bad)', 'stroke-width': 3 })); }
  }
  const ind = s('g'); // live angle markers on both arcs
  const mk = (mid) => { const p = s('path', { stroke: 'var(--text)', 'stroke-width': 4, 'stroke-linecap': 'round' }); p._mid = mid; ind.append(p); return p; };
  const mL = mk(180), mR = mk(0);
  const el = s('svg', { class: 'ig ig-incl', viewBox: `0 0 ${size} ${size}` }, sideArcs, s('path', { d: `M${c - R + 20} ${c + 52}H${c + R - 20}`, stroke: 'var(--tick2)', 'stroke-dasharray': '4 6' }), tilt, ind);
  return {
    el, setImage,
    set(deg) {
      const a = Math.max(-40, Math.min(40, deg * 2.5));
      tilt.setAttribute('transform', `translate(${c} ${c + 18}) rotate(${(view === 'side' ? -a : a).toFixed(2)})`);
      for (const m of [mL, mR]) { const ang = m._mid + (m === mR ? a : -a) * (view === 'side' ? -1 : 1); const [x0, y0] = pol(c, c, R + 10, ang), [x1, y1] = pol(c, c, R - 12, ang); m.setAttribute('d', `M${x0.toFixed(1)} ${y0.toFixed(1)}L${x1.toFixed(1)} ${y1.toFixed(1)}`); }
    },
  };
}

/** Friction-circle G plot (Hummer drift widget): rings, crosshair ticks, trail, glowing dot. */
export function gPlot({ size = 360, maxG = 1.5 }) {
  const c = size / 2, R = size * 0.44, k = R / maxG;
  const rings = s('g');
  for (const g of [0.5, 1, 1.5]) if (g <= maxG) rings.append(s('circle', { cx: c, cy: c, r: g * k, fill: 'none', stroke: g === 1 ? 'var(--tick)' : 'var(--tick2)', 'stroke-width': g === 1 ? 1.6 : 1.2, 'stroke-dasharray': g === 1 ? null : '3 6' }));
  const cross = s('path', { d: `M${c - R} ${c}H${c + R}M${c} ${c - R}V${c + R}` + arcTicks(c, c, R + 12, 0, 360, 72, 6), class: 'ig-tick2', 'stroke-width': 1.2 });
  const trail = s('polyline', { fill: 'none', stroke: 'var(--accent)', 'stroke-width': 2, 'stroke-opacity': .45, 'stroke-linejoin': 'round' });
  const halo = s('circle', { r: 22, fill: 'var(--accent)', opacity: .18 }), dot = s('circle', { r: 9, fill: 'var(--accent)' });
  const el = s('svg', { class: 'ig ig-gplot', viewBox: `0 0 ${size} ${size}` }, rings, cross,
    s('text', { x: c + 0.5 * k + 6, y: c - 6, class: 'ig-lbl', style: 'font-size:13px' }, '0.5'), s('text', { x: c + k + 6, y: c - 6, class: 'ig-lbl', style: 'font-size:13px' }, '1.0'),
    trail, halo, dot);
  return {
    el,
    set(lat, lon, pts) {
      const cl = (v) => Math.max(-maxG, Math.min(maxG, v));
      const x = c + cl(lat) * k, y = c - cl(lon) * k;
      dot.setAttribute('cx', x.toFixed(1)); dot.setAttribute('cy', y.toFixed(1)); halo.setAttribute('cx', x.toFixed(1)); halo.setAttribute('cy', y.toFixed(1));
      if (pts) trail.setAttribute('points', pts.map(([a, b]) => `${(c + cl(a) * k).toFixed(1)},${(c - cl(b) * k).toFixed(1)}`).join(' '));
    },
  };
}

/** Dot plot with a reference line; last point ringed (health-card style). */
export function dotPlot(values, { w = 300, h = 110, ref = null, invert = false, color = 'var(--accent)' } = {}) {
  const el = s('svg', { class: 'ig ig-dots', viewBox: `0 0 ${w} ${h}`, preserveAspectRatio: 'none' });
  if (!values.length) return el;
  const lo = Math.min(...values, ref ?? Infinity), hi = Math.max(...values, ref ?? -Infinity), span = hi - lo || 1;
  const Y = (v) => { const t = (v - lo) / span; return 14 + (invert ? t : 1 - t) * (h - 28); };
  const X = (i) => (values.length === 1 ? w / 2 : 12 + (i * (w - 24)) / (values.length - 1));
  el.append(s('rect', { x: 0, y: h * 0.5, width: w, height: h * 0.5, fill: 'rgba(255,255,255,.025)' }));
  if (ref != null) el.append(s('path', { d: `M0 ${Y(ref).toFixed(1)}H${w}`, stroke: 'var(--tick)', 'stroke-width': 1.2, 'vector-effect': 'non-scaling-stroke' }));
  values.forEach((v, i) => {
    const last = i === values.length - 1;
    if (last) el.append(s('circle', { cx: X(i), cy: Y(v), r: 9, fill: 'none', stroke: color, 'stroke-width': 1.6 }));
    el.append(s('circle', { cx: X(i), cy: Y(v), r: last ? 4 : 3.5, fill: last ? color : 'var(--text)' }));
  });
  return el;
}

/** Segmented bar with tick ruler beneath (damage/diagnostic style). value 0..1. */
export function segBar({ segments = 30, w = 300, h = 34, color = 'var(--accent)' } = {}) {
  const gap = 3, sw = (w - gap * (segments - 1)) / segments, segs = [];
  const g = s('g');
  for (let i = 0; i < segments; i++) { const r = s('rect', { x: (i * (sw + gap)).toFixed(1), y: 0, width: sw.toFixed(1), height: 12, rx: 1.5, fill: 'var(--tick2)' }); segs.push(r); g.append(r); }
  let ticks = '';
  for (let i = 0; i <= segments; i += 1) { const x = (i * (sw + gap) - gap / 2).toFixed(1); ticks += `M${x} 20V${i % 5 === 0 ? 30 : 25}`; }
  const el = s('svg', { class: 'ig ig-seg', viewBox: `0 0 ${w} ${h}`, preserveAspectRatio: 'none' }, g, s('path', { d: ticks, class: 'ig-tick2', 'stroke-width': 1.2, 'vector-effect': 'non-scaling-stroke' }));
  return { el, set(v, col = color) { const k = Math.round(Math.max(0, Math.min(1, v)) * segments); segs.forEach((r, i) => r.setAttribute('fill', i < k ? col : 'var(--tick2)')); } };
}
