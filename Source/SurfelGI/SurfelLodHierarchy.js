/*====================================================================================================================================
                                                        SURFELLODHIERARCHY.JS
====================================================================================================================================*/
// Nanite-style Surfel Level-Of-Detail Hierarchy (a forest of surfel cluster trees).
//
// Every semantic object (cyclorama cove, floor, tripod, vehicle, ...) is first tiled into its FINEST surfel lattice
// (spacing h0). Coarser levels are then built bottom-up by clustering: level k+1 merges the level-k surfels that fall
// into the same (2*h_k voxel, signed-axis normal bucket), area-weighting position / normal / albedo slot.
//
//   Level 0 (leaves) : spacing h0          (closest to the camera, most detail)
//   Level 1          : spacing 2 * h0
//   Level k          : spacing 2^k * h0    (far away, few large surfels)
//
// Each node carries a monotonic world-space geometric ERROR (spacing inflated by normal-cone curvature, max'ed with
// its children exactly like Nanite's cluster group error) plus a bounding sphere over its whole subtree, so the
// runtime can pick a crack-free CUT through the forest: a node is drawn when its error is below the error allowed by
// the toroidal clipmap ring it sits in, otherwise its children are visited. Children of every node are stored
// contiguously so the cut can be walked top-down without pointer chasing.

import { normalBucket6 } from "./SurfelLatticeSampler.js";

export const MaxLodLevels = 8;
const CurvatureErrorGain = 2.0;  // error = h * (1 + gain * (1 - |mean child normal|))

/**
 * Clusters one level of nodes into its parent level.
 * Input/Output nodes are plain objects { x, y, z, nx, ny, nz, area, slot, slotArea, err, bound } (arrays are built later).
 */
function clusterLevel(nodes, parentSpacing, maxPerVoxel) {
  const invH = 1.0 / parentSpacing;
  const voxelMap = new Map();
  const parents = [];
  const parentOf = new Int32Array(nodes.length);

  for (let i = 0; i < nodes.length; i++) {
    const c = nodes[i];
    const vx = Math.floor(c.x * invH) + 16384;
    const vy = Math.floor(c.y * invH) + 16384;
    const vz = Math.floor(c.z * invH) + 16384;
    const key = (vx * 32768 + vy) * 32768 + vz;
    const nb = normalBucket6(c.nx, c.ny, c.nz);

    let list = voxelMap.get(key);
    if (!list) {
      list = [];
      voxelMap.set(key, list);
    }
    let match = -1;
    for (let k = 0; k < list.length; k++) {
      if (parents[list[k]].nb === nb) { match = list[k]; break; }
    }
    if (match < 0 && list.length < maxPerVoxel) {
      match = parents.length;
      parents.push({
        nb, wSum: 0, x: 0, y: 0, z: 0, nx: 0, ny: 0, nz: 0,
        slot: c.slot, slotArea: -1, childErr: 0, children: [],
      });
      list.push(match);
    } else if (match < 0) {
      // Voxel already holds `maxPerVoxel` orientations: merge into the best-aligned one (thin tubes never pile up)
      let bestDot = -2.0;
      match = list[0];
      for (let k = 0; k < list.length; k++) {
        const p = parents[list[k]];
        const d = p.nx * c.nx + p.ny * c.ny + p.nz * c.nz;
        if (d > bestDot) { bestDot = d; match = list[k]; }
      }
    }

    const p = parents[match];
    const w = c.area;
    p.wSum += w;
    p.x += c.x * w; p.y += c.y * w; p.z += c.z * w;
    p.nx += c.nx * w; p.ny += c.ny * w; p.nz += c.nz * w;
    if (w > p.slotArea) { p.slotArea = w; p.slot = c.slot; }
    if (c.err > p.childErr) p.childErr = c.err;
    p.children.push(i);
    parentOf[i] = match;
  }
  return { parents, parentOf };
}

/**
 * Builds the LOD trees for one object's finest lattice surfels.
 * Returns per-level node arrays (level 0 = leaves) with parent links.
 */
function buildObjectLevels(leaves, finestSpacing, radiusRatio, maxPerVoxel, maxSpacing) {
  const levels = [];
  let current = leaves.map((s) => ({
    x: s.lx, y: s.ly, z: s.lz,
    nx: s.lnx, ny: s.lny, nz: s.lnz,
    area: Math.max(1e-6, s.area),
    slot: s.rawSlot,
    spacing: finestSpacing,
    radius: finestSpacing * radiusRatio,
    err: finestSpacing,
    bound: finestSpacing * radiusRatio,
    parent: -1,
    children: null,
  }));
  levels.push(current);

  let spacing = finestSpacing;
  while (levels.length < MaxLodLevels && current.length > 1 && spacing * 2.0 <= maxSpacing) {
    const parentSpacing = spacing * 2.0;
    const { parents, parentOf } = clusterLevel(current, parentSpacing, maxPerVoxel);
    // No reduction at all -> further levels would only inflate radii of isolated surfels
    if (parents.length >= current.length) break;

    const next = parents.map((p) => {
      const invW = 1.0 / Math.max(1e-12, p.wSum);
      const nLen = Math.hypot(p.nx, p.ny, p.nz);
      const coneAlign = Math.min(1.0, nLen * invW);        // |area-weighted mean normal| in [0, 1]
      const nl = nLen > 1e-9 ? nLen : 1.0;
      // Sparse clusters (thin tubes / tiny props) get a proportionally smaller disc so far LODs never smear onto neighbours
      const fill = Math.min(1.0, Math.max(0.5, Math.sqrt(p.wSum) / parentSpacing));
      const ownErr = parentSpacing * (1.0 + CurvatureErrorGain * (1.0 - coneAlign));
      return {
        x: p.x * invW, y: p.y * invW, z: p.z * invW,
        nx: p.nx / nl, ny: p.ny / nl, nz: p.nz / nl,
        area: p.wSum,
        slot: p.slot,
        spacing: parentSpacing,
        radius: parentSpacing * radiusRatio * fill,
        err: Math.max(ownErr, p.childErr * 1.0001),         // monotonic: parent error is always >= child error
        bound: 0,
        parent: -1,
        children: p.children,
      };
    });
    for (let i = 0; i < current.length; i++) current[i].parent = parentOf[i];
    // Subtree bounding sphere (used to cull whole subtrees outside the coarsest clipmap level)
    for (const n of next) {
      let b = n.radius;
      for (const ci of n.children) {
        const c = current[ci];
        b = Math.max(b, Math.hypot(c.x - n.x, c.y - n.y, c.z - n.z) + c.bound);
      }
      n.bound = b;
    }
    levels.push(next);
    current = next;
    spacing = parentSpacing;
  }
  return levels;
}

/**
 * Flattens all objects' levels into one struct-of-arrays forest with contiguous children.
 * @param {Array<{objIdx:number, leaves:Array, finestSpacing:number, radiusRatio:number, maxPerVoxel:number}>} objects
 */
export function buildSurfelLodForest(objects, { maxSpacing = 12.0 } = {}) {
  const perObject = [];
  let total = 0;
  for (const obj of objects) {
    if (!obj.leaves.length) {
      perObject.push(null);
      continue;
    }
    const levels = buildObjectLevels(obj.leaves, obj.finestSpacing, obj.radiusRatio, obj.maxPerVoxel, maxSpacing);
    let count = 0;
    for (const l of levels) count += l.length;
    perObject.push(levels);
    total += count;
  }

  const forest = {
    nodeCount: total,
    px: new Float32Array(total), py: new Float32Array(total), pz: new Float32Array(total),
    nx: new Float32Array(total), ny: new Float32Array(total), nz: new Float32Array(total),
    radius: new Float32Array(total),
    error: new Float32Array(total),
    bound: new Float32Array(total),
    area: new Float32Array(total),
    slot: new Uint16Array(total),
    level: new Uint8Array(total),
    objIdx: new Uint16Array(total),
    parent: new Int32Array(total),
    firstChild: new Int32Array(total),
    childCount: new Uint16Array(total),
    roots: [],
    leafCount: 0,
    levelHistogram: new Uint32Array(MaxLodLevels),
  };

  let cursor = 0;
  for (let o = 0; o < objects.length; o++) {
    const levels = perObject[o];
    if (!levels) continue;
    const objIdx = objects[o].objIdx;
    const top = levels.length - 1;

    // Top-down ordering: roots keep their order, each lower level is counting-sorted by its parent's final index
    let parentFinal = null;  // final global index of every node in the level above
    const finalIdx = new Array(levels.length);
    for (let lv = top; lv >= 0; lv--) {
      const nodes = levels[lv];
      const order = new Int32Array(nodes.length);
      if (lv === top) {
        for (let i = 0; i < nodes.length; i++) order[i] = i;
      } else {
        // Stable counting sort by parent index (parents of level lv live in level lv+1)
        const parentsLen = levels[lv + 1].length;
        const counts = new Uint32Array(parentsLen + 1);
        for (let i = 0; i < nodes.length; i++) counts[nodes[i].parent + 1]++;
        for (let i = 1; i <= parentsLen; i++) counts[i] += counts[i - 1];
        for (let i = 0; i < nodes.length; i++) order[counts[nodes[i].parent]++] = i;
      }
      const fin = new Int32Array(nodes.length);
      const base = cursor;
      for (let r = 0; r < order.length; r++) {
        const i = order[r];
        const n = nodes[i];
        const g = base + r;
        fin[i] = g;
        forest.px[g] = n.x; forest.py[g] = n.y; forest.pz[g] = n.z;
        forest.nx[g] = n.nx; forest.ny[g] = n.ny; forest.nz[g] = n.nz;
        forest.radius[g] = n.radius;
        forest.error[g] = n.err;
        forest.bound[g] = n.bound;
        forest.area[g] = n.area;
        forest.slot[g] = n.slot;
        forest.level[g] = lv;
        forest.objIdx[g] = objIdx;
        forest.parent[g] = lv === top ? -1 : parentFinal[n.parent];
        forest.firstChild[g] = -1;
        forest.childCount[g] = 0;
        if (lv === top) forest.roots.push(g);
        forest.levelHistogram[lv]++;
      }
      cursor += order.length;
      finalIdx[lv] = fin;
      parentFinal = fin;
    }
    // Children ranges (children are contiguous thanks to the counting sort)
    for (let lv = 0; lv < top; lv++) {
      const fin = finalIdx[lv];
      for (let i = 0; i < fin.length; i++) {
        const g = fin[i];
        const p = forest.parent[g];
        if (forest.firstChild[p] < 0 || g < forest.firstChild[p]) forest.firstChild[p] = g;
        forest.childCount[p]++;
      }
    }
    forest.leafCount += levels[0].length;
  }
  forest.roots = Int32Array.from(forest.roots);
  return forest;
}
