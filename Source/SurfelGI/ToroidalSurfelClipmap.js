/*====================================================================================================================================
                                                       TOROIDALSURFELCLIPMAP.JS
====================================================================================================================================*/
// Adaptive (Nanite-style) Surfel Residency over a camera-centred Toroidal Clipmap.
//
//  ┌──────────────── Clipmap level 5 : 32^3 cells x 12.8 m  (409.6 m cube) ────────────────┐
//  │        ┌──────── level 4 : 32^3 x 6.4 m ────────┐                                     │
//  │        │     ┌── level 3 ──┐                    │   Ring L = cube_L minus cube_(L-1)   │
//  │        │     │  ┌ L2 ┐     │      camera ●      │   Ring L allows surfel error         │
//  │        │     │  │L1L0│     │                    │        s_L = 0.24 m * 2^L / detail   │
//  │        │     │  └────┘     │                    │                                      │
//  │        │     └─────────────┘                    │                                      │
//  │        └────────────────────────────────────────┘                                     │
//  └────────────────────────────────────────────────────────────────────────────────────────┘
//
//  1. Clipmap: every level is a 32^3 grid of cells of size 0.40 m * 2^L whose centre follows the camera (snapped to
//     its own cell size with 1-cell hysteresis). Cells are addressed TOROIDALLY: physical cell = worldCell & 31, so a
//     scroll never moves data that stays inside the window; only levels whose window / inner hole scrolled, or whose
//     resident surfels changed, are re-registered (per-level CSR segments, partial GPU uploads).
//  2. LOD cut: each object's surfel tree (SurfelLodHierarchy.js) is walked top-down; a node is made resident when its
//     monotonic geometric error is below the error allowed by the ring its centre lies in. Walking top-down always
//     yields a valid cut (exactly one resident node on every root->leaf path) so coverage is never lost.
//  3. Persistent surfel pool: resident nodes own a slot in a fixed-capacity GPU pool. Surfels that stay resident keep
//     their slot AND their converged multi-bounce SH1 radiance while the camera moves. Newly split children inherit
//     their parent's radiance; newly merged parents inherit the area-weighted average of their children (transfer
//     records consumed by SurfelLodTransfer.wgsl), so refinement never flashes black or pops.
//  4. Budget: if a cut would exceed the pool, the whole cut is re-selected with a coarser auto LOD scale.

export const ClipmapLevels = 6;
export const ClipmapRes = 32;
export const ClipmapResMask = ClipmapRes - 1;
export const ClipmapCellsPerLevel = ClipmapRes * ClipmapRes * ClipmapRes; // 32,768
export const ClipmapTotalCells = ClipmapCellsPerLevel * ClipmapLevels;    // 196,608
export const ClipmapBaseCellSize = 0.40;   // level-0 cell size in metres (level L = 0.40 * 2^L)
export const BaseRingSurfelSpacing = 0.24; // allowed surfel error in ring 0 at LOD detail 1.0 (ring L = 0.24 * 2^L)
export const SurfelPoolCapacity = 65536;
export const TransferRecordWords = 20;     // [dst, count, sampleCap(f32), kind, src x8, weight(f32) x8]
export const TransferMaxSources = 8;

const HeaderWordCount = ClipmapTotalCells * 2;
const RegistrationInflate = 1.12;          // >= gather-side radius inflate (1.10) so no kernel tail is ever clipped
const RecenterHysteresisCells = 1.0;
const LodErrorTolerance = 1.04;          // absorbs float noise so a flat cluster exactly at the ring error is accepted
const RefineSampleCap = 6.0;               // split children: inherit parent SH1 but re-converge quickly to local detail
const MergeSampleCap = 20.0;               // merged parents: average of children is already a converged estimate
const KindRefine = 1;
const KindMerge = 2;

const _u32 = new Uint32Array(1);
const _f32 = new Float32Array(_u32.buffer);
function f32Bits(v) { _f32[0] = v; return _u32[0]; }
function packMetaF32(matSlot, lodLevel, instanceIdx) {
  _u32[0] = ((matSlot & 0x0fff) | ((lodLevel & 0xf) << 12) | ((instanceIdx & 0xffff) << 16)) >>> 0;
  return _f32[0];
}

export class AdaptiveSurfelField {
  /**
   * @param {object} p
   * @param {object} p.staticForest        Static scene SurfelLodForest (world space)
   * @param {Float32Array} p.staticObjScale Per-objIdx 1/sqrt(effective density) multiplier on the allowed error
   * @param {object|null} p.vehicleForest  Shared ControlVehicle SurfelLodForest (vehicle local space)
   * @param {number} p.vehicleObjScale
   * @param {Array} p.vehicles             Lobby vehicle instances (translation, yawRad, scale, bodyPaintSlot, caliperSlot)
   * @param {Array} p.materialsList
   * @param {Array} p.objectBreakdown
   */
  constructor({ staticForest, staticObjScale, vehicleForest, vehicleObjScale, vehicles, materialsList, objectBreakdown,
                capacity = SurfelPoolCapacity, vehicleSentinels = [62, 63] }) {
    this.capacity = capacity;
    this.materialsList = materialsList;
    this.objectBreakdown = objectBreakdown;
    this.vehicleSentinels = vehicleSentinels;

    this.geometryF32 = new Float32Array(capacity * 12);
    this.slotForest = new Int16Array(capacity).fill(-1);
    this.slotNode = new Int32Array(capacity);
    this.slotRing = new Int8Array(capacity).fill(-1);   // finest clipmap window containing the surfel centre
    this.slotLvMin = new Int8Array(capacity).fill(-1);  // exact range of clipmap levels whose ring the support touches
    this.slotLvMax = new Int8Array(capacity).fill(-2);
    this.highWater = 0;
    this.freeList = [];
    this.pendingFree = [];
    this.residentCount = 0;

    this.forests = [];
    this.forests.push(this._makeForestState(staticForest, staticObjScale, 0, null));
    if (vehicleForest) {
      const scaleArr = Float32Array.of(vehicleObjScale);
      vehicles.forEach((veh, vIdx) => {
        this.forests.push(this._makeForestState(vehicleForest, scaleArr, 1 + vIdx, veh));
      });
    }

    // Clipmap state
    this.cellSize = new Float64Array(ClipmapLevels);
    this.invCellSize = new Float64Array(ClipmapLevels);
    this.ringSpacing = new Float64Array(ClipmapLevels);
    for (let L = 0; L < ClipmapLevels; L++) {
      this.cellSize[L] = ClipmapBaseCellSize * Math.pow(2, L);
      this.invCellSize[L] = 1.0 / this.cellSize[L];
      this.ringSpacing[L] = BaseRingSurfelSpacing * Math.pow(2, L);
    }
    this.centers = new Int32Array(ClipmapLevels * 3);
    this.origins = new Int32Array(ClipmapLevels * 3);
    this.centersValid = false;

    // Per-level toroidal CSR segments
    this.levelCounts = Array.from({ length: ClipmapLevels }, () => new Uint32Array(ClipmapCellsPerLevel));
    this.levelHeaders = Array.from({ length: ClipmapLevels }, () => new Uint32Array(ClipmapCellsPerLevel * 2));
    this.levelIndices = Array.from({ length: ClipmapLevels }, () => new Uint32Array(4096));
    this.levelEntryCount = new Uint32Array(ClipmapLevels);
    this.levelCapacity = new Uint32Array(ClipmapLevels);
    this.levelPoolOffset = new Uint32Array(ClipmapLevels);
    this.packedGridWords = null;
    this.headerWordCount = HeaderWordCount;
    this._writeHead = new Uint32Array(ClipmapCellsPerLevel);

    this.epoch = 1;
    this.lastLodDetail = -1;
    this.autoLodScale = 1.0;
    this._stack = [];
    this._geomDirtyMin = Infinity;
    this._geomDirtyMax = -1;

    this.stats = {
      resident: 0, capacity, added: 0, removed: 0, refined: 0, merged: 0, updateMs: 0, updates: 0,
      autoLodScale: 1.0, levelHistogram: new Uint32Array(8), ringHistogram: new Uint32Array(ClipmapLevels + 1),
      dirtyLevelMask: 0, gridEntries: 0, totalNodes: staticForest.nodeCount, leafCount: staticForest.leafCount,
    };
  }

  _makeForestState(forest, objScale, instanceIdx, vehicle) {
    return {
      forest,
      objScale,
      instanceIdx,
      vehicle,
      slotOf: new Int32Array(forest.nodeCount).fill(-1),
      selEpoch: new Uint32Array(forest.nodeCount),
      resident: [],
      lastPose: vehicle ? [vehicle.translation[0], vehicle.translation[1], vehicle.translation[2], vehicle.yawRad, vehicle.scale] : null,
    };
  }

  /*----------------------------------------------------------------------------------------------------------------------------------
    CLIPMAP
  ----------------------------------------------------------------------------------------------------------------------------------*/
  _updateCenters(cam, force) {
    let shiftedMask = 0;
    for (let L = 0; L < ClipmapLevels; L++) {
      const inv = this.invCellSize[L];
      let moved = false;
      for (let a = 0; a < 3; a++) {
        const u = cam[a] * inv;
        const idx = L * 3 + a;
        if (force || !this.centersValid || Math.abs(u - (this.centers[idx] + 0.5)) > RecenterHysteresisCells) {
          const nc = Math.floor(u);
          if (nc !== this.centers[idx] || !this.centersValid) {
            this.centers[idx] = nc;
            moved = true;
          }
        }
      }
      if (moved) {
        shiftedMask |= 1 << L;
        for (let a = 0; a < 3; a++) this.origins[L * 3 + a] = this.centers[L * 3 + a] - (ClipmapRes >> 1);
      }
    }
    this.centersValid = true;
    return shiftedMask;
  }

  /** Finest clipmap level whose window contains p, or -1 when outside the coarsest window. */
  ringOfPoint(x, y, z) {
    for (let L = 0; L < ClipmapLevels; L++) {
      const inv = this.invCellSize[L];
      const o = L * 3;
      const cx = Math.floor(x * inv) - this.origins[o];
      if (cx < 0 || cx >= ClipmapRes) continue;
      const cy = Math.floor(y * inv) - this.origins[o + 1];
      if (cy < 0 || cy >= ClipmapRes) continue;
      const cz = Math.floor(z * inv) - this.origins[o + 2];
      if (cz < 0 || cz >= ClipmapRes) continue;
      return L;
    }
    return -1;
  }

  _sphereTouchesOuterWindow(x, y, z, r) {
    const L = ClipmapLevels - 1;
    const cs = this.cellSize[L];
    for (let a = 0; a < 3; a++) {
      const lo = this.origins[L * 3 + a] * cs;
      const hi = lo + ClipmapRes * cs;
      const v = a === 0 ? x : (a === 1 ? y : z);
      if (v + r < lo || v - r > hi) return false;
    }
    return true;
  }

  /** Int32Array(ClipmapLevels * 4): xyz = window origin cell of each level, w = 0 (uniform `ClipmapOrigin[L]`). */
  getUniformOrigins(out) {
    for (let L = 0; L < ClipmapLevels; L++) {
      out[L * 4 + 0] = this.origins[L * 3 + 0];
      out[L * 4 + 1] = this.origins[L * 3 + 1];
      out[L * 4 + 2] = this.origins[L * 3 + 2];
      out[L * 4 + 3] = 0;
    }
    return out;
  }

  /*----------------------------------------------------------------------------------------------------------------------------------
    NODE TRANSFORMS & GEOMETRY RECORDS
  ----------------------------------------------------------------------------------------------------------------------------------*/
  _nodeWorld(fs, n, out) {
    const F = fs.forest;
    const veh = fs.vehicle;
    if (!veh) {
      out[0] = F.px[n]; out[1] = F.py[n]; out[2] = F.pz[n];
      out[3] = F.nx[n]; out[4] = F.ny[n]; out[5] = F.nz[n];
      out[6] = 1.0;
      return out;
    }
    const c = Math.cos(veh.yawRad);
    const s = Math.sin(veh.yawRad);
    const sc = veh.scale;
    const lx = F.px[n] * sc, ly = F.py[n] * sc, lz = F.pz[n] * sc;
    out[0] = veh.translation[0] + lx * c + lz * s;
    out[1] = veh.translation[1] + ly;
    out[2] = veh.translation[2] - lx * s + lz * c;
    out[3] = F.nx[n] * c + F.nz[n] * s;
    out[4] = F.ny[n];
    out[5] = -F.nx[n] * s + F.nz[n] * c;
    out[6] = sc;
    return out;
  }

  _writeSlotGeometry(slot, fs, n) {
    const F = fs.forest;
    const w = this._nodeWorld(fs, n, this._tmpW || (this._tmpW = new Float64Array(7)));
    let matSlot = F.slot[n];
    if (fs.vehicle) {
      if (matSlot === this.vehicleSentinels[0]) matSlot = fs.vehicle.bodyPaintSlot;
      else if (matSlot === this.vehicleSentinels[1]) matSlot = fs.vehicle.caliperSlot;
    }
    const mat = this.materialsList[matSlot] || this.materialsList[0];
    const diffScale = 1.0 - (mat.metalness || 0.0) * 0.92;
    const b = slot * 12;
    const g = this.geometryF32;
    g[b + 0] = w[0]; g[b + 1] = w[1]; g[b + 2] = w[2];
    g[b + 3] = F.radius[n] * w[6];
    g[b + 4] = w[3]; g[b + 5] = w[4]; g[b + 6] = w[5];
    g[b + 7] = mat.roughness;
    g[b + 8] = mat.albedo[0] * diffScale;
    g[b + 9] = mat.albedo[1] * diffScale;
    g[b + 10] = mat.albedo[2] * diffScale;
    g[b + 11] = packMetaF32(matSlot, F.level[n], fs.instanceIdx);
    this._markGeomDirty(slot);
  }

  _markGeomDirty(slot) {
    if (slot < this._geomDirtyMin) this._geomDirtyMin = slot;
    if (slot > this._geomDirtyMax) this._geomDirtyMax = slot;
  }

  /** Re-writes every resident record (e.g. after a material / hero paint change). */
  refreshAllGeometry() {
    for (const fs of this.forests) {
      for (const n of fs.resident) this._writeSlotGeometry(fs.slotOf[n], fs, n);
    }
  }

  /** Returns { minSlot, maxSlot } of geometry records modified since the last call (or null). */
  takeGeometryDirtyRange() {
    if (this._geomDirtyMax < 0) return null;
    const r = { minSlot: this._geomDirtyMin, maxSlot: this._geomDirtyMax };
    this._geomDirtyMin = Infinity;
    this._geomDirtyMax = -1;
    return r;
  }

  /*----------------------------------------------------------------------------------------------------------------------------------
    LOD CUT SELECTION
  ----------------------------------------------------------------------------------------------------------------------------------*/
  _selectForest(fs, epoch, lodDetail) {
    const F = fs.forest;
    const sel = [];
    const stack = this._stack;
    stack.length = 0;
    for (let i = F.roots.length - 1; i >= 0; i--) stack.push(F.roots[i]);
    const w = this._tmpSel || (this._tmpSel = new Float64Array(7));
    const invDetail = LodErrorTolerance / lodDetail;

    while (stack.length) {
      const n = stack.pop();
      this._nodeWorld(fs, n, w);
      let ring = this.ringOfPoint(w[0], w[1], w[2]);
      if (ring < 0) {
        if (!this._sphereTouchesOuterWindow(w[0], w[1], w[2], F.bound[n] * w[6])) continue;  // whole subtree culled
        ring = ClipmapLevels - 1;
      }
      const allowed = this.ringSpacing[ring] * invDetail * fs.objScale[fs.vehicle ? 0 : F.objIdx[n]];
      const cc = F.childCount[n];
      if (cc === 0 || F.error[n] * w[6] <= allowed) {
        sel.push(n);
        fs.selEpoch[n] = epoch;
      } else {
        const fc = F.firstChild[n];
        for (let c = fc + cc - 1; c >= fc; c--) stack.push(c);
      }
    }
    return sel;
  }

  _findTransferSources(fs, n, out) {
    const F = fs.forest;
    // 1. Refinement: nearest previously-resident ancestor (its SH1 seeds every newly split descendant)
    let a = F.parent[n];
    while (a >= 0) {
      const s = fs.slotOf[a];
      if (s >= 0) {
        out.kind = KindRefine;
        out.count = 1;
        out.src[0] = s;
        out.w[0] = 1.0;
        return out;
      }
      a = F.parent[a];
    }
    // 2. Coarsening: area-weighted average of previously-resident descendants
    const found = this._foundScratch || (this._foundScratch = []);
    found.length = 0;
    const queue = this._queueScratch || (this._queueScratch = []);
    queue.length = 0;
    let head = 0;
    const fc0 = F.firstChild[n];
    for (let c = 0; c < F.childCount[n]; c++) queue.push(fc0 + c);
    while (head < queue.length && head < 1024) {
      const c = queue[head++];
      const s = fs.slotOf[c];
      if (s >= 0) {
        found.push(c);
      } else {
        const fc = F.firstChild[c];
        for (let k = 0; k < F.childCount[c]; k++) queue.push(fc + k);
      }
    }
    if (!found.length) {
      out.kind = 0;
      out.count = 0;
      return out;
    }
    const step = found.length / Math.min(TransferMaxSources, found.length);
    let wSum = 0;
    let cnt = 0;
    for (let k = 0; k < TransferMaxSources && cnt < found.length; k++) {
      const c = found[Math.min(found.length - 1, Math.floor(k * step))];
      out.src[cnt] = fs.slotOf[c];
      out.w[cnt] = F.area[c];
      wSum += F.area[c];
      cnt++;
      if (cnt >= found.length) break;
    }
    for (let k = 0; k < cnt; k++) out.w[k] /= Math.max(1e-12, wSum);
    out.kind = KindMerge;
    out.count = cnt;
    return out;
  }

  _allocSlot() {
    if (this.freeList.length) return this.freeList.pop();
    if (this.highWater < this.capacity) return this.highWater++;
    return -1;
  }

  /*----------------------------------------------------------------------------------------------------------------------------------
    UPDATE (call once per frame; cheap no-op unless the clipmap scrolled, LOD settings changed or a vehicle moved)
  ----------------------------------------------------------------------------------------------------------------------------------*/
  update({ cameraPos, lodDetail = 1.0, freezeLod = false, force = false }) {
    const t0 = performance.now();

    // Vehicle pose changes
    const movedVehicle = [];
    for (const fs of this.forests) {
      if (!fs.vehicle) continue;
      const v = fs.vehicle;
      const lp = fs.lastPose;
      const moved = lp[0] !== v.translation[0] || lp[1] !== v.translation[1] || lp[2] !== v.translation[2] ||
                    lp[3] !== v.yawRad || lp[4] !== v.scale;
      if (moved) {
        lp[0] = v.translation[0]; lp[1] = v.translation[1]; lp[2] = v.translation[2]; lp[3] = v.yawRad; lp[4] = v.scale;
        movedVehicle.push(fs);
      }
    }

    const shiftedMask = (freezeLod && !force && this.centersValid) ? 0 : this._updateCenters(cameraPos, false);
    const lodChanged = lodDetail !== this.lastLodDetail;
    const reselectAll = force || shiftedMask !== 0 || (lodChanged && !freezeLod);
    if (!reselectAll && movedVehicle.length === 0) {
      return null;
    }
    if (reselectAll) this.lastLodDetail = lodDetail;

    // Slots freed by the previous update become reusable now (their radiance was a transfer source last update)
    for (const s of this.pendingFree) this.freeList.push(s);
    this.pendingFree.length = 0;

    const needing = reselectAll ? this.forests : movedVehicle;
    const selections = new Map();

    // Budget-aware cut: coarsen uniformly until the cut fits in the pool
    let lodScale = reselectAll ? 1.0 : this.autoLodScale;
    for (let attempt = 0; attempt < 10; attempt++) {
      this.epoch++;
      let total = 0;
      for (const fs of this.forests) {
        if (needing.includes(fs)) {
          const sel = this._selectForest(fs, this.epoch, Math.max(0.05, this.lastLodDetail * lodScale));
          selections.set(fs, sel);
          total += sel.length;
        } else {
          total += fs.resident.length;
        }
      }
      if (total <= this.capacity) break;
      lodScale *= 0.8;
    }
    this.autoLodScale = lodScale;

    // Diff against the previous cut
    const added = [];
    const removed = [];
    for (const fs of needing) {
      const sel = selections.get(fs);
      for (const n of fs.resident) {
        if (fs.selEpoch[n] !== this.epoch) removed.push(fs, n);
      }
      for (const n of sel) {
        if (fs.slotOf[n] < 0) added.push(fs, n);
      }
    }

    // Allocate & seed new surfels (sources are resolved against the PREVIOUS cut, so do this before releasing)
    const transferWords = new Uint32Array((added.length >> 1) * TransferRecordWords);
    let transferCount = 0;
    let refined = 0;
    let merged = 0;
    const srcInfo = this._srcInfo || (this._srcInfo = { kind: 0, count: 0, src: new Int32Array(TransferMaxSources), w: new Float32Array(TransferMaxSources) });
    const pendingSlots = [];
    let dirtyMask = 0;
    const markSpanDirty = (slot) => {
      for (let L = Math.max(0, this.slotLvMin[slot]); L <= this.slotLvMax[slot]; L++) dirtyMask |= 1 << L;
    };
    for (let i = 0; i < added.length; i += 2) {
      const fs = added[i];
      const n = added[i + 1];
      this._findTransferSources(fs, n, srcInfo);
      const slot = this._allocSlot();
      if (slot < 0) continue;  // pool exhausted (cannot happen after the budget loop, kept as a hard guard)
      pendingSlots.push(fs, n, slot);

      const rec = transferCount * TransferRecordWords;
      transferWords[rec + 0] = slot;
      transferWords[rec + 1] = srcInfo.count;
      transferWords[rec + 2] = f32Bits(srcInfo.kind === KindRefine ? RefineSampleCap : MergeSampleCap);
      transferWords[rec + 3] = srcInfo.kind;
      for (let k = 0; k < TransferMaxSources; k++) {
        transferWords[rec + 4 + k] = k < srcInfo.count ? srcInfo.src[k] : 0;
        transferWords[rec + 12 + k] = f32Bits(k < srcInfo.count ? srcInfo.w[k] : 0.0);
      }
      transferCount++;
      if (srcInfo.kind === KindRefine) refined++;
      else if (srcInfo.kind === KindMerge) merged++;
    }

    // Release removed surfels (slot reuse is deferred one update; radius 0 = ignored by integrator & grid)
    for (let i = 0; i < removed.length; i += 2) {
      const fs = removed[i];
      const n = removed[i + 1];
      const slot = fs.slotOf[n];
      fs.slotOf[n] = -1;
      if (slot < 0) continue;
      markSpanDirty(slot);
      this.slotForest[slot] = -1;
      this.slotRing[slot] = -1;
      this.slotLvMin[slot] = -1;
      this.slotLvMax[slot] = -2;
      this.geometryF32[slot * 12 + 3] = 0.0;
      this._markGeomDirty(slot);
      this.pendingFree.push(slot);
    }

    // Commit new surfels
    const forestIndex = new Map(this.forests.map((fs, i) => [fs, i]));
    for (let i = 0; i < pendingSlots.length; i += 3) {
      const fs = pendingSlots[i];
      const n = pendingSlots[i + 1];
      const slot = pendingSlots[i + 2];
      fs.slotOf[n] = slot;
      this.slotForest[slot] = forestIndex.get(fs);
      this.slotNode[slot] = n;
      this._writeSlotGeometry(slot, fs, n);
    }
    for (const fs of needing) {
      fs.resident = selections.get(fs).filter((n) => fs.slotOf[n] >= 0);
    }

    // Moving vehicles: rewrite every resident record at its new world pose
    for (const fs of movedVehicle) {
      for (const n of fs.resident) {
        const slot = fs.slotOf[n];
        markSpanDirty(slot);  // old pose
        this._writeSlotGeometry(slot, fs, n);
      }
    }

    // Refresh clipmap level spans (every slot after a scroll, otherwise only the touched ones)
    for (let L = 0; L < ClipmapLevels; L++) {
      if (shiftedMask & (1 << L)) {
        dirtyMask |= 1 << L;                                   // window L moved -> ring L region changed
        if (L + 1 < ClipmapLevels) dirtyMask |= 1 << (L + 1); // ...and ring L+1's inner hole moved
      }
    }
    if (shiftedMask !== 0 || force) {
      for (let s = 0; s < this.highWater; s++) {
        if (this.slotForest[s] >= 0) this._computeSlotSpan(s);
      }
    }
    for (let i = 0; i < pendingSlots.length; i += 3) {
      const slot = pendingSlots[i + 2];
      if (!(shiftedMask !== 0 || force)) this._computeSlotSpan(slot);
      markSpanDirty(slot);
    }
    for (const fs of movedVehicle) {
      for (const n of fs.resident) {
        const slot = fs.slotOf[n];
        if (!(shiftedMask !== 0 || force)) this._computeSlotSpan(slot);
        markSpanDirty(slot);  // new pose
      }
    }
    if (force || !this.packedGridWords) dirtyMask = (1 << ClipmapLevels) - 1;

    let residentCount = 0;
    for (const fs of this.forests) residentCount += fs.resident.length;
    this.residentCount = residentCount;

    const gridUploads = this._rebuildDirtyLevels(dirtyMask);

    this.stats.resident = residentCount;
    this.stats.added = transferCount;
    this.stats.removed = removed.length >> 1;
    this.stats.refined = refined;
    this.stats.merged = merged;
    this.stats.autoLodScale = this.autoLodScale;
    this.stats.dirtyLevelMask = dirtyMask;
    this.stats.updates++;
    this.stats.updateMs = performance.now() - t0;

    return {
      transferWords: transferWords.subarray(0, transferCount * TransferRecordWords),
      transferCount,
      gridUploads,
      shiftedMask,
    };
  }

  /*----------------------------------------------------------------------------------------------------------------------------------
    PER-LEVEL TOROIDAL CSR GRID
  ----------------------------------------------------------------------------------------------------------------------------------*/
  _sphereBoxDist2(x, y, z, L) {
    const cs = this.cellSize[L];
    const o = L * 3;
    let d2 = 0;
    for (let a = 0; a < 3; a++) {
      const lo = this.origins[o + a] * cs;
      const hi = lo + ClipmapRes * cs;
      const v = a === 0 ? x : (a === 1 ? y : z);
      const d = v < lo ? lo - v : (v > hi ? v - hi : 0);
      d2 += d * d;
    }
    return d2;
  }

  _sphereInsideWindow(x, y, z, r, L) {
    const cs = this.cellSize[L];
    const o = L * 3;
    for (let a = 0; a < 3; a++) {
      const lo = this.origins[o + a] * cs;
      const hi = lo + ClipmapRes * cs;
      const v = a === 0 ? x : (a === 1 ? y : z);
      if (v - r < lo || v + r > hi) return false;
    }
    return true;
  }

  /**
   * Exact range of clipmap levels whose RING region (window_L minus window_(L-1)) the surfel's support sphere touches.
   * Ring regions are nested shells, so the touched set is always a contiguous range [lvMin, lvMax].
   */
  _computeSlotSpan(slot) {
    const g = this.geometryF32;
    const b = slot * 12;
    const x = g[b], y = g[b + 1], z = g[b + 2];
    const r = g[b + 3] * RegistrationInflate;
    const ring = this.ringOfPoint(x, y, z);
    this.slotRing[slot] = ring;
    if (ring < 0) {
      const outer = ClipmapLevels - 1;
      const touches = this._sphereBoxDist2(x, y, z, outer) <= r * r;
      this.slotLvMin[slot] = touches ? outer : -1;
      this.slotLvMax[slot] = touches ? outer : -2;
      return;
    }
    let lvMin = ring;
    while (lvMin > 0 && this._sphereBoxDist2(x, y, z, lvMin - 1) <= r * r) lvMin--;
    let lvMax = ring;
    while (lvMax + 1 < ClipmapLevels && !this._sphereInsideWindow(x, y, z, r, lvMax)) lvMax++;
    this.slotLvMin[slot] = lvMin;
    this.slotLvMax[slot] = lvMax;
  }

  /**
   * Registers one surfel into every level-L cell its gather support can reach. The cell tests are the exact
   * sphere-vs-AABB and slab-vs-AABB bounds of the shader kernel (tangent radius r, normal half-thickness r / 2.55),
   * so registration is conservative but ~2x tighter than a bounding-sphere splat.
   */
  _splatSlotIntoLevel(slot, L) {
    const g = this.geometryF32;
    const b = slot * 12;
    const px = g[b], py = g[b + 1], pz = g[b + 2];
    const r = g[b + 3] * RegistrationInflate;
    if (r <= 0) return;
    const nx = g[b + 4], ny = g[b + 5], nz = g[b + 6];
    const cs = this.cellSize[L];
    const inv = this.invCellSize[L];
    const o = L * 3;
    const ox = this.origins[o], oy = this.origins[o + 1], oz = this.origins[o + 2];

    const x0 = Math.max(ox, Math.floor((px - r) * inv));
    const x1 = Math.min(ox + ClipmapResMask, Math.floor((px + r) * inv));
    const y0 = Math.max(oy, Math.floor((py - r) * inv));
    const y1 = Math.min(oy + ClipmapResMask, Math.floor((py + r) * inv));
    const z0 = Math.max(oz, Math.floor((pz - r) * inv));
    const z1 = Math.min(oz + ClipmapResMask, Math.floor((pz + r) * inv));
    if (x0 > x1 || y0 > y1 || z0 > z1) return;

    // Cells of level L fully inside level L-1's window are never queried (the finer level answers there)
    let ilx = 1, ihx = 0, ily = 1, ihy = 0, ilz = 1, ihz = 0;
    if (L > 0) {
      const io = (L - 1) * 3;
      ilx = Math.ceil(this.origins[io] / 2);     ihx = Math.floor((this.origins[io] + ClipmapRes) / 2);
      ily = Math.ceil(this.origins[io + 1] / 2); ihy = Math.floor((this.origins[io + 1] + ClipmapRes) / 2);
      ilz = Math.ceil(this.origins[io + 2] / 2); ihz = Math.floor((this.origins[io + 2] + ClipmapRes) / 2);
    }

    const hc = 0.5 * cs;
    const rSq = r * r;
    const slabHalf = r * (1.0 / 2.55) + hc * (Math.abs(nx) + Math.abs(ny) + Math.abs(nz)) + 0.02;

    let pairCell = this._pairCell;
    let pairSlot = this._pairSlot;
    let n = this._pairCount;

    for (let z = z0; z <= z1; z++) {
      const dz = (z + 0.5) * cs - pz;
      const ez = Math.max(0, Math.abs(dz) - hc);
      const insideZ = z >= ilz && z < ihz;
      const pzIdx = (z & ClipmapResMask) * ClipmapRes;
      for (let y = y0; y <= y1; y++) {
        const dy = (y + 0.5) * cs - py;
        const ey = Math.max(0, Math.abs(dy) - hc);
        const eyzSq = ey * ey + ez * ez;
        if (eyzSq > rSq) continue;
        const insideYZ = insideZ && y >= ily && y < ihy;
        const pyzIdx = (pzIdx + (y & ClipmapResMask)) * ClipmapRes;
        const planeYZ = dy * ny + dz * nz;
        for (let x = x0; x <= x1; x++) {
          if (insideYZ && x >= ilx && x < ihx) continue;
          const dx = (x + 0.5) * cs - px;
          const ex = Math.max(0, Math.abs(dx) - hc);
          if (ex * ex + eyzSq > rSq) continue;
          if (Math.abs(dx * nx + planeYZ) > slabHalf) continue;
          if (n >= pairCell.length) {
            const nc = new Uint32Array(pairCell.length * 2); nc.set(pairCell); pairCell = this._pairCell = nc;
            const ns = new Uint32Array(pairSlot.length * 2); ns.set(pairSlot); pairSlot = this._pairSlot = ns;
          }
          pairCell[n] = pyzIdx + (x & ClipmapResMask);
          pairSlot[n] = slot;
          n++;
        }
      }
    }
    this._pairCount = n;
  }

  _rebuildLevel(L, candidatesVehicle, candidatesStatic) {
    if (!this._pairCell) {
      this._pairCell = new Uint32Array(1 << 18);
      this._pairSlot = new Uint32Array(1 << 18);
    }
    // Single splat pass into (cell, slot) pairs, then a stable counting sort (vehicles first in every cell)
    this._pairCount = 0;
    for (const s of candidatesVehicle) this._splatSlotIntoLevel(s, L);
    for (const s of candidatesStatic) this._splatSlotIntoLevel(s, L);
    const n = this._pairCount;
    const pairCell = this._pairCell;
    const pairSlot = this._pairSlot;

    const counts = this.levelCounts[L];
    counts.fill(0);
    for (let i = 0; i < n; i++) counts[pairCell[i]]++;
    const headers = this.levelHeaders[L];
    const head = this._writeHead;
    let running = 0;
    for (let c = 0; c < ClipmapCellsPerLevel; c++) {
      headers[c * 2] = running;
      headers[c * 2 + 1] = counts[c];
      head[c] = running;
      running += counts[c];
    }
    if (running > this.levelIndices[L].length) {
      this.levelIndices[L] = new Uint32Array(Math.ceil(running * 1.3) + 1024);
    }
    const indices = this.levelIndices[L];
    for (let i = 0; i < n; i++) indices[head[pairCell[i]]++] = pairSlot[i];
    this.levelEntryCount[L] = running;
  }

  _rebuildDirtyLevels(dirtyMask) {
    const ringHist = this.stats.ringHistogram;
    ringHist.fill(0);
    for (let s = 0; s < this.highWater; s++) {
      if (this.slotForest[s] >= 0) ringHist[this.slotRing[s] < 0 ? ClipmapLevels : this.slotRing[s]]++;
    }
    if (dirtyMask === 0) return [];

    const candV = Array.from({ length: ClipmapLevels }, () => []);
    const candS = Array.from({ length: ClipmapLevels }, () => []);
    for (let s = 0; s < this.highWater; s++) {
      const f = this.slotForest[s];
      if (f < 0) continue;
      const hi = this.slotLvMax[s];
      for (let L = Math.max(0, this.slotLvMin[s]); L <= hi; L++) {
        if (dirtyMask & (1 << L)) (f > 0 ? candV : candS)[L].push(s);
      }
    }
    for (let L = 0; L < ClipmapLevels; L++) {
      if (dirtyMask & (1 << L)) this._rebuildLevel(L, candV[L], candS[L]);
    }

    // Pack into [headers (all levels) | per-level index segments]; relayout only when a segment overflows
    let relayout = !this.packedGridWords;
    for (let L = 0; L < ClipmapLevels; L++) {
      if (this.levelEntryCount[L] > this.levelCapacity[L]) relayout = true;
    }
    const uploads = [];
    if (relayout) {
      let off = 0;
      for (let L = 0; L < ClipmapLevels; L++) {
        this.levelCapacity[L] = Math.ceil(this.levelEntryCount[L] * 1.5) + 4096;
        this.levelPoolOffset[L] = off;
        off += this.levelCapacity[L];
      }
      this.packedGridWords = new Uint32Array(HeaderWordCount + off);
      for (let L = 0; L < ClipmapLevels; L++) this._packLevel(L);
      uploads.push({ wordOffset: 0, data: this.packedGridWords, full: true });
    } else {
      for (let L = 0; L < ClipmapLevels; L++) {
        if (!(dirtyMask & (1 << L))) continue;
        this._packLevel(L);
        const hOff = L * ClipmapCellsPerLevel * 2;
        uploads.push({ wordOffset: hOff, data: this.packedGridWords.subarray(hOff, hOff + ClipmapCellsPerLevel * 2) });
        const iOff = HeaderWordCount + this.levelPoolOffset[L];
        if (this.levelEntryCount[L] > 0) {
          uploads.push({ wordOffset: iOff, data: this.packedGridWords.subarray(iOff, iOff + this.levelEntryCount[L]) });
        }
      }
    }
    let entries = 0;
    for (let L = 0; L < ClipmapLevels; L++) entries += this.levelEntryCount[L];
    this.stats.gridEntries = entries;
    return uploads;
  }

  _packLevel(L) {
    const headers = this.levelHeaders[L];
    const dst = this.packedGridWords;
    const hOff = L * ClipmapCellsPerLevel * 2;
    const base = this.levelPoolOffset[L];
    for (let c = 0; c < ClipmapCellsPerLevel; c++) {
      dst[hOff + c * 2] = base + headers[c * 2];
      dst[hOff + c * 2 + 1] = headers[c * 2 + 1];
    }
    dst.set(this.levelIndices[L].subarray(0, this.levelEntryCount[L]), HeaderWordCount + base);
  }

  /*----------------------------------------------------------------------------------------------------------------------------------
    TELEMETRY
  ----------------------------------------------------------------------------------------------------------------------------------*/
  computeResidentBreakdown() {
    const perObject = new Map();
    const levelHist = this.stats.levelHistogram;
    levelHist.fill(0);
    for (const fs of this.forests) {
      const F = fs.forest;
      for (const n of fs.resident) {
        levelHist[Math.min(7, F.level[n])]++;
        const key = fs.vehicle ? -1 : F.objIdx[n];
        perObject.set(key, (perObject.get(key) || 0) + 1);
      }
    }
    return perObject;
  }
}
