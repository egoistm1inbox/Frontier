# AutoSpace · World-Complete 3D Surfel Global Illumination & Emissive Shadows (WebGPU)

Real-time **World-Complete 3D Surfel Global Illumination** and **BVH4 Area/Emissive Shadow** rendering engine built from scratch in vanilla ES Modules and WebGPU WGSL 1.0, running across all three 1:1 AutoSpace studio and racing environments.

> **Pure 3D Surfel GI Architecture** — All multi-bounce global illumination is solved directly in 3D world space using an R2-stratified 3D Surfel manifold (`SH1` directional irradiance + pre-integrated outgoing radiosity) streamed through a **Nanite-style adaptive surfel LOD hierarchy** and indexed by a **camera-centred toroidal clipmap** of Compressed Sparse Row (`CSR`) cells and a 64-byte quantized 4-wide two-level bounding volume hierarchy (`TLAS4 + BLAS4`). Zero Radiance Cascades, zero SDFGI, and zero screen-space-only GI fallbacks.

---

## Adaptive Surfels · Nanite-Style LOD over a Toroidal Clipmap

Surfels refine as the camera approaches a surface and merge back as it leaves. Each scene object (plus the shared vehicle) is sampled at its finest density, then clustered bottom-up into a **surfel LOD forest**. Every residency update selects a cut through that forest using a **6-level toroidal clipmap** centred on the camera.

| Piece | File | What it does |
| :--- | :--- | :--- |
| Leaf sampler | `Source/SurfelGI/SurfelLatticeSampler.js` | Per-triangle R2 lattice leaves at each object's finest spacing (`globalDensity × objectDensity`). |
| LOD forest | `Source/SurfelGI/SurfelLodHierarchy.js` | Bottom-up clustering. Spacing doubles per level. Each node stores an area-weighted position/normal/albedo, a bounding sphere and a monotonic geometric error, and its children are contiguous. |
| Toroidal clipmap + cut | `Source/SurfelGI/ToroidalSurfelClipmap.js` | 6 levels × `32³` cells, with cell size `0.40 m · 2^L` (windows of 12.8 m to 410 m). A node splits while its error exceeds its ring's tolerance (`0.24 m · 2^L / LOD Detail`). The cut is selected top-down per forest (static scene and each vehicle instance), and a budget scale keeps it within the 65,536-slot pool. |
| Toroidal CSR | same | Windows scroll with the camera in whole cells. Physical cell = `worldCell & 31`, so a shift rebuilds only the affected levels. Each surfel is registered into every level its kernel support overlaps (exact sphere/slab tests), so neighbouring LODs blend without seams at ring borders. |
| Residency worker | `SurfelResidencyCore.js` · `SurfelResidencyWorker.js` · `SurfelResidencyHost.js` | Forest build and per-frame cut updates run in a module Web Worker, with a main-thread fallback. Each update ships a delta: a dirty geometry slot range, partial CSR uploads, window origins and radiance-transfer records. The GPU applies deltas strictly in order. |
| Radiance inheritance | `Source/Shaders/SurfelLodTransfer.wgsl` | New children copy their parent's SH1 and radiosity, and new parents take the area-weighted average of their children. The sample count is capped (6 for refines, 20 for merges) so inherited light converges quickly with no flashes. Fresh surfels skip the 1/4 update stagger until they settle. |

- **Free slots** have radius `0`, so they are skipped by the integrator and the gather. Slot reuse is deferred by one update so that transfer sources stay valid.
- **The gather** (`EvaluateWorldSurfelGi`) finds the finest clipmap window that contains the receiver and evaluates one CSR cell. The Wendland C2 kernel and SH1 evaluation are unchanged.
- **Where refinement stops:** the LOD level is per object (the finest surfels are L0). Error-driven selection splits curved or detailed geometry first. Smooth panels inside the finest ring can stay at L1 because their clustering error already meets the tolerance. Raise **LOD Detail** to force finer surfels.
- **Measured** (Lobby 1, hero view): `11.5k` resident surfels at 26 m, rising to `38.7k` at 2.2 m (`35.4k` splits; L0 count goes from `4.2k` to `29.5k`). Moving back merges them again. Coverage stays at `100%` with `0` NaNs. Updates run off the main thread in about `25–150 ms` on the worker; the render loop never waits for them.

---

## 6-Pass Real-Time WebGPU Pipeline

1. **Pass 1 — Hardware Raster Visibility G-Buffer (`VisibilityGBuffer.wgsl`)**
   - Exact `32 B/pixel` MRT budget (`PosAndMat: rgba32float` + `NormAndDepth: rgba16float` + `GeomNormRough: rgba16float` + `depth32float`) compatible with baseline WebGPU limits.
2. **Pass 2 — 3D World Surfel Multi-Bounce Radiosity (`SurfelLodTransfer.wgsl` + `SurfelRadiosityIntegrate.wgsl`)**
   - LOD radiance-inheritance pre-pass for newly streamed surfels, then a `@workgroup_size(64)` world-space persistent `SH1` solver over the `65,536`-slot adaptive surfel pool (`1/4` staggered steady-state `1/N` progressive convergence + multi-bounce warmup/HQ baking + optional **`0.0 ms` Freeze Baked Surfels** static GI lock).
   - Cleanly separates **Multi-Bounce Hemisphere Indirect `SH1`** (`row0..3.xyz`) from **Pre-Integrated Outgoing Total Radiosity** (`row1..3.w`) so primary pixels never double-count direct light while secondary bounce and glossy reflection rays evaluate lit multi-bounce radiance in `O(1)`.
3. **Pass 3 — Emissive & Photometric Area Shadow Raytracer (`EmissiveDirectShadow.wgsl`)**
   - Per-pixel importance selection across `AreaQuad`, `LinearTube`, and LM-63 Type-C `PhotometricIes` emitters (including studio softboxes, octabanks, Fresnel barn-door spots, green forest LED stages, linear pit-garage LEDs, ECE low-beam headlamps, DRLs, and ruby taillight bars).
   - Traces deterministic key-emitter + control-variate ratio-estimated secondary `BVH4` shadow rays across physical emitter apertures with Karis representative-point area GGX normalization and PCSS world-space penumbra estimation.
4. **Pass 4 — Coplanar Blocker-Aware Penumbra Filter (`BlockerPenumbraFilter.wgsl`)**
   - Rigid-body 3D motion-reprojected temporal accumulation + world-space tangent-plane bilateral filter that preserves razor-sharp contact shadows (`0.000` minimum visibility at tyre/tripod contact) while widening smoothly into physical area penumbrae.
5. **Pass 5 — 3D Surfel GI, Sub-Surfel Crevice Contact & BVH4 Glossy/Glass Resolve (`SurfelGiSpecularResolve.wgsl`)**
   - Evaluates continuous `C2` Wendland + normal/coplanarity-weighted Geomerics non-linear `SH1` irradiance across the toroidal-clipmap CSR surfel grid, blended with `< 0.62 m` sub-surfel `BVH4` contact rays, `BVH4` 3D clearcoat/metallic/wet-epoxy reflections, and see-through thin automotive glass transmission.
6. **Pass 6 — Studio AgX Tonemapper & Volumetric Stage Overlay (`DisplayPresentOverlay.wgsl`)**
   - AgX neutral studio tonemapping, depth-occluded 3D stage dust motes, and interactive Mode 8 split-screen A/B wipe.

---

## Three 1:1 Demonstration Lobbies

| Lobby | Static / Total Tris | Active Luminaires | 3D Surfels | Opaque 3D Surfel Coverage | Multi-Bounce GI Gain | NaN / Inf Pixels |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **1 · Cyclorama Studio** | `14,574` / `89,778` | `26` | `30,059` resident (adaptive) | `100.00%` (`0` missed px) | `+95.8%` | `0` |
| **2 · Forest Soundstage** | `9,354` / `109,626` | `32` | `28,227` resident (adaptive) | `100.00%` (`0` missed px) | `+16.2%` (`G > R > B` LED bounce) | `0` |
| **3 · Racing Pit Garage & Circuit** | `16,288` / `116,560` | `39` | `55,520` resident (adaptive) | `100.00%` (`0` missed px) | `+38.1%` | `0` |

Resident counts are for each lobby's hero camera preset. They change as the camera moves.

---

## Running & Controls

```bash
python3 Serve.py --host 0.0.0.0 --port 8080
```

- **Orbit / Pan / Zoom**: Left-drag orbit · Right-drag or `Shift + Drag` pan · Scroll wheel zoom
- **Drive Hero Vehicle (Real-Time Dynamic `TLAS4` + Dynamic Vehicle Surfels + Headlamps/Taillights)**: `W / A / S / D`
- **Diagnostic & Comparison Modes (`Keys 1–9`)**:
  - `1` Full 3D Surfel GI + Emissive Shadows + BVH4 Reflections
  - `2` Pure 3D Surfel Multi-Bounce GI (Neutral Clay)
  - `3` Emissive & Area Shadows Only (Clay)
  - `4` Direct + Emissive Only (3D Surfel GI Off — A/B Baseline)
  - `5` 3D Oriented Surfel Cloud Discs & Live Radiosity
  - `6` Hybrid BVH4 3D Glossy & Clearcoat Reflections
  - `7` Zero-Miss 3D Surfel Coverage Audit Heatmap
  - `8` Interactive Split-Screen Wipe (`3D Surfel GI` vs `GI Off`)
  - `9` Adaptive Surfel LOD Levels: discs tinted by LOD level (red = finest L0, then orange, yellow, green and blue as surfels coarsen) over a checker of the active clipmap level's cells. Dolly in to watch surfels split.
- **Adaptive Surfel LOD**:
  - **LOD Detail (`0.50x – 2.00x`)** scales the error tolerance at runtime with no recompile.
  - **Freeze LOD Cut & Clipmap** locks the current cut so you can fly away and inspect it.
  - Live telemetry shows resident/pool count, the last stream (splits / merges / retirements), update time, worker or main-thread mode, and per-LOD-level and per-ring histograms. The per-object outliner shows `resident / finest` surfel counts.
- **3D Surfel Density, Per-Object Density & Multi-Bounce Baking**:
  - **Global Surfel Density (`0.40x – 2.20x`)** + **Per-Object Surfel Density Outliner (`0.25x – 2.50x`)**: independently boost surfel resolution on hero vehicles, studio cameras, Fresnel fixtures, or pit props while scaling lattice spacing and disc radius together by `1 / sqrt(D)` to preserve the exact `~2.55x` overlap invariant (`100.00%` zero-miss coverage across densities).
  - **Bake HQ Surfels (`16` hemisphere rays/surfel × `2–24` bounces)** + **Freeze Baked Surfels (`0.0 ms` Static GI)**: bake ultra-smooth multi-bounce SH1 irradiance into both ping-pong buffers and optionally lock Pass 2 for zero runtime GI compute overhead.
- **GI Ray Trace & Solver Settings**:
  - Live hemisphere rays/surfel (`1–16`), GI bounce max trace distance (`4–120 m`), sub-surfel contact ray range (`0.00–2.00 m`), 3D coplanar surfel diffusion (`0.00–0.85`), and `BVH4` glossy reflection trace distance (`5–150 m`).

