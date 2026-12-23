// Smooth the jaw paint only around the mouth corner. The original flood fill
// switches between fully upper and fully lower vertices at a sharp X cutoff,
// even when those vertices share a triangle. This causes extreme stretching
// as the mouth opens. Keep the separate lips and teeth outside the corner intact.
export function refineHippoJaw(rest, triangles, weights) {
  const count = rest.length / 7, values = new Float32Array(count), edges = Array.from({ length: count }, () => []), groups = new Map();
  const active = new Uint8Array(count);
  for (let j = 0; j < count; j++) {
    values[j] = weights[j * 10 + 2] / 255;
    const x = rest[j * 7], id = rest[j * 7 + 5];
    if ((id === 9 || id === 42) && x > -29.2 && x < -26.2) {
      active[j] = 1;
      const key = `${id}:${rest[j * 7].toFixed(5)},${rest[j * 7 + 1].toFixed(5)},${rest[j * 7 + 2].toFixed(5)}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(j);
    }
  }
  for (let j = 0; j < triangles.length; j += 3) {
    const a = triangles[j], b = triangles[j + 1], c = triangles[j + 2];
    for (const [x, y] of [[a, b], [b, c], [c, a]]) {
      if (rest[x * 7 + 5] !== rest[y * 7 + 5]) continue;
      if (active[x]) edges[x].push(y);
      if (active[y]) edges[y].push(x);
    }
  }
  let current = values;
  for (let pass = 0; pass < 36; pass++) {
    const next = current.slice();
    for (let j = 0; j < count; j++) if (active[j] && edges[j].length) {
      let sum = 0; for (const k of edges[j]) sum += current[k];
      next[j] = current[j] * 0.55 + (sum / edges[j].length) * 0.45;
    }
    for (const group of groups.values()) if (group.length > 1) {
      let sum = 0; for (const j of group) sum += next[j];
      for (const j of group) next[j] = sum / group.length;
    }
    current = next;
  }
  return current;
}

const smoothstep = (x, lo, hi) => {
  const t = Math.max(0, Math.min(1, (x - lo) / (hi - lo)));
  return t * t * (3 - 2 * t);
};

// The corrective moves the corner gently rather than dragging the lower cheek
// backwards over three model units, which compresses the throat triangles.
export function hippoLipKey(corner, chin, z) {
  return [corner * 1.2 + chin * 0.85, -chin * 1.06, corner * z * 0.085];
}

export function hippoMouthDrivers(open, biting) {
  const lift = (biting ? 0.25 : 0.25) * open;
  return {
    lift,
    gape: lift + (biting ? 0.80 : 0.80) * open,
    // Opening rotates the skull/jaw around the hinge, rather than dragging
    // the head through the neck and collapsing the underside of the cheek.
    hingeShift: 0,
    lip: smoothstep(open, 0.04, 1),
    tongue: smoothstep(open, 0.08, 0.94),
  };
}
