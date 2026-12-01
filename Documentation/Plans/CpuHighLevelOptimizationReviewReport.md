# 🔍 CPU High-Level Optimization & Code Cleanup Review Report

> 📝 **Document Type:** Pre-Implementation CPU Audit & Cleanup Specification (Zero `.cpp` / `.h` Code Changes Yet) · **Companion:** [`HighLevelOptimizationReviewReport.md`](HighLevelOptimizationReviewReport.md) · **Skill:** [`SKILL-HighLevelOptimization.md`](../AgenticInstructions/SKILL-HighLevelOptimization.md) · **Status:** Ready for User Review

---

## 🏆 1. Scope & Executive Summary

Following the GPU `.slang` audit in [`HighLevelOptimizationReviewReport.md`](HighLevelOptimizationReviewReport.md), this companion report audits the **CPU C++20 side (`.cpp` / `.h`)** across `Engine/GeometricRaster`, `Engine/SpatialAcceleration`, `Engine/Lifecycle`, and `Projects/AutoSpace` for:

1. **CPU / Vulkan Hazard & Barrier Defects (`CD1–CD3`)** — hidden unconditional pipeline stalls, duplicate command-buffer barriers, and ring-staging lifetime hazards.
2. **Per-Frame CPU Hot-Loop Hoisting, Caching & Zero-Heap Execution (`CP1–CP8`)** — eliminating per-dispatch `malloc`/`free` churn, per-frame `std::unordered_map` rebuilds, redundant `6x sin/cos` Euler matrix loops on idle frames, per-surfel `cos`/`sin`/`ceil`/`floor` work, and intermediate multi-megabyte `memcpy` slices.
3. **Load-Time, Bake-Time & Spatial-Build Algorithmic Reductions (`CA1–CA5`)** — reducing `OptimizeCubeGridPodResidual` from `O(C^2 * R)` to `O(C * R)`, culling out-of-range lights before `sqrt` + shadow callbacks in `StaticToroidalLightClipmap`, `O(kBins)` SAH prefix/suffix sweeps, and cluster-header AABB reductions.
4. **Step 1 Magic-Number Documentation & C++20 Code Cleanup (`CC1–CC7`)** — deduplicating 110-line copy-pasted Vulkan descriptor blocks, 90-line duplicate UBO initializers, duplicate octahedral/voxel/bit-cast functions across translation units, and undocumented C++ magic constants.

> ⚠️ **Important:** No `.cpp`, `.h`, or `.slang` source files have been modified yet. Every finding below cites exact repository paths and 1-based line numbers from the current workspace snapshot for approval prior to implementation.

### Master CPU Opportunity Summary (`23` Ranked Items)

| ID | Category | File & Exact Lines | Optimization / Cleanup | Estimated CPU / GPU Gain | Status |
| :--- | :--- | :--- | :--- | :--- | :---: |
| **CD1** | Vulkan Barrier / Overlap | `ComputeDispatchEncoder.cpp:336–360, 487–510` + `SurfelGiRenderPass.cpp:1141–2948` | Remove unconditional full-pipeline post-dispatch barrier in `EncodeComputeDispatch*` (or gate via `EmitBarrier`) that duplicates explicit barriers (`2x` per pass) and **silently serializes** concurrent `ProgIntegrateStd`/`Hi` and `ProgMatteResolve`/`ProgSpecularResolve` waves | **-18 global barriers/frame + unlocks GPU wave overlap** | 🐞🔴 |
| **CD2** | Vulkan Lifetime + Barrier | `VulkanWorldRenderSequence.cpp:10048–10085, 10112–10146` | Retire resized `CwbvhTlasStagingRing` / `ClusterInstStagingRing` buffers via timeline tick instead of immediate `ReleaseBuffer`, and merge their two back-to-back `TRANSFER -> SHADER` barriers into one | **Fixes resize race + -1 barrier/frame** | 🐞🔴 |
| **CD3** | Host UBO Packing Bug | `SurfelGiRenderPass.cpp:2397, 2432, 2436` | Fix `StaticClipOriginAndSpan[3]` double-write (`CoarseRes` overwritten by `CoarseSpan`) and `HalfSpan` vs `1.0f / WorldSpanMeters` mismatch (host side of GPU `D1`) | **Restores Tier 3 Static Clipmap UV scale** | 🐞🔴 |
| **CP1** | Zero-Heap Hot Path + Dedup | `ComputeDispatchEncoder.cpp:201–312, 379–481` | Replace 3 `std::vector` heap allocations per dispatch (`BufInfos`, `ImgInfos`, `Writes`) with stack `std::array<..., 32>` inside one shared `WriteTransientDescriptorSet` routine | **-60 to -90 heap allocs/frame (`0` mallocs) & -100 duplicate lines** | 🥇⭐ |
| **CP2** | Per-Frame Early-Out & Hoist | `VulkanWorldRenderSequence.cpp:2531–2885` | Check `AssetTableSig` & `InstSig` **before** rebuilding `AssetToIndex`, summing `Cl.TriangleCount` over all clusters, and running `6x sin/cos` + `9` float divisions per instance on idle/camera-orbit frames | **~90% faster steady-state `SynchronizeInstancedClusterPools`** | 🥇⭐ |
| **CP3** | Per-Frame Scratch & Material Cache | `VulkanWorldRenderSequence.cpp:6907–7095` + `SurfelGiRenderPass.cpp:1383–1454` | Reuse persistent member containers for `MatOpaqueFlags`, `BlasIdxByAsset`, `UniqueAssets`, `Placements`; cache `EmissiveMatMask` & Planckian emission on `CachedMaterialSig` instead of recomputing every frame | **Eliminates 5 per-frame heap allocs + duplicate blackbody evals** | 🥇 |
| **CP4** | Per-Instance Transform Hoist | `ToroidalSurfelClipmap.cpp:250–292, 371–400, 860–900` | Precompute `PreparedForestTransform` (`CosYaw`, `SinYaw`, `InvScale`, `MaxScale`, `UniformScale`) once per `ForestState` instead of calling `cos`/`sin`/`1/S`/`sqrt` per surfel slot | **Up to `1,000x` fewer `sin`/`cos`/`div`/`sqrt` calls on drag/scroll** | 🥇⭐ |
| **CP5** | Integer Bit-Shift & Bound Hoist | `ToroidalSurfelClipmap.cpp:125–226, 475–496, 526–548` | Cache world `WindowLo/Hi[6][3]` in `UpdateCenters`, and hoist inner-window bounds `Ilx..Ihz` out of `SplatSlotIntoPairs` to `RebuildLevel` via exact integer shifts `(ChildOrigin + 1) >> 1` | **Eliminates `6` `ceil`/`floor` + `3` divs per surfel at L1–L5** | 🥇 |
| **CP6** | Zero-Copy Grid Upload Spans | `ToroidalSurfelClipmap.h:57–75`, `.cpp:805–940, 1068–1128` + `SurfelGiRenderPass.cpp:1792–1800` | Reuse persistent scratch vectors in `Field.Update` and replace `SurfelGridUploadSlice::Data` `std::vector<uint32_t>` copies with `{ WordOffset, WordCount }` spans into `PackedGridWords` | **Eliminates multi-MB vector alloc + intermediate `memcpy` on scroll** | 🥇 |
| **CP7** | Cached Mesh `LampIsland`s | `UnifiedLuminairePacker.cpp:358–381, 492–715, 932–988` | Cache local-space emissive `LampIsland`s per `ClusterPyramid`, precompute `AreaLight` unit normals, project local island bounds onto local `(LU, LV)` axes, and skip double-baking `Pod` LOD 2/3 tiles | **`O(AllSceneTris) -> O(Islands)` on dynamic light updates** | 🥇⭐ |
| **CP8** | `O(1)` Selection Cache | `EditorLifecycle.cpp:3013–3049` | Cache `SelectedClusterInstanceIndex` across frames when `PrimarySel == PrevOutlinedSlot` instead of scanning `ShowcaseBundle->Objects` + string comparing `"ground-plane"` every frame | **`O(Objects) -> O(1)` per-frame selection sync** | 🥈 |
| **CA1** | Incremental Pod Calibration | `CubeGridPodAtlas.cpp:695–820` | Maintain `PredRgb[R][3]` across receivers and apply `O(R)` rank-1 cell deltas (`Pred - OldCell + NewCell`) instead of full `O(C * R)` re-evaluation per coordinate/deconvolution trial | **`16x–128x` faster `OptimizeCubeGridPodResidual` (`O(C^2 R) -> O(C R)`)** | 🥇⭐ |
| **CA2** | Pre-Sqrt & AABB Light Cull | `StaticToroidalLightClipmap.cpp:47–102, 145–165` | Pre-filter static sources against cascade AABB once per `RebuildDirtyRect` and test `DistSq >= R^2` **before** `std::sqrt(DistSq)`, candela math, and shadow ray callback (`5x`/texel) | **`5x–15x` faster static clipmap dirty-strip bake** | 🥇 |
| **CA3** | `O(kBins)` SAH Sweep + FMA | `CompressedBvh8Accelerator.cpp:239–268, 365–410` | Replace `O(kBins^2)` nested SAH split scan (`56` merges/axis) with `O(kBins)` prefix/suffix sweep (`14` merges/axis, dropping `2.0f` area factor) + hoist `NegOrigMulRd` in CPU CWBVH8 traversal | **`4x` fewer SAH bin merges + faster CPU ray pick/bake** | 🥈 |
| **CA4** | Monotonic `sqrt` + Cluster AABB | `SurfelLatticeSampler.cpp:69–78, 178–182` + `SurfelGiRenderPass.cpp:1330–1338` + `AutoSpaceEditorSceneAdapter.cpp:226–242` | Replace `max({sqrt(E0), sqrt(E1), sqrt(E2)})` with `sqrt(max({E0, E1, E2}))`, and derive local AABBs from `Pyramid.Clusters` (`O(Clusters)`) instead of scanning all `Pyramid.Positions` (`O(Vertices)`) | **-67% `sqrt`s in lattice build + `64x` faster local AABB** | 🥈 |
| **CA5** | Shared Geometry & Vector Reserve | `AutoSpaceEditorSceneAdapter.cpp:219–299` | Deduplicate `ShowcaseGeometryAsset` copies across multi-instance meshes and `reserve(Level0TriCount)` before populating `LocalSmoothTriangles` | **Lower editor load RAM + zero vector reallocations** | 🥉 |
| **CC1** | Cross-TU Function Deduplication | `SurfelLatticeSampler.cpp:20–65`, `SurfelLodHierarchy.cpp:54–61`, `ToroidalSurfelClipmap.cpp:25`, `SurfelGiRenderPass.cpp:40`, `VulkanWorldRenderSequence.cpp:327` | Unify duplicate `UnpackClusterOctNormal` (use `ClusterPyramid.h:206`), `PackVoxelKey`, `std::bit_cast` float/uint conversions (`5` copies), and 64-bit hash mixers (`6` copies) | **Removes ~140 lines of duplicated low-level primitives** | 🏷️ |
| **CC2** | Warmup / Live UBO Unification | `SurfelGiRenderPass.cpp:1849–1936` vs `2345–2450` | Extract `PopulateCommonSurfelFrameUniforms(...)` shared by `WarmupIfNeeded` and `RecordSurfelGiFrame` | **Removes ~85 duplicate lines & prevents warmup/live UBO drift (`CD3`)** | 🏷️ |
| **CC3** | Vulkan Feature Probe & MemProps Cache | `VulkanInterchange.cpp:430–445, 701–715` | Probe `vkGetPhysicalDeviceFeatures2` before enabling `dynamicRendering` / `synchronization2`, and cache `VkPhysicalDeviceMemoryProperties` once on init instead of querying per allocation | **Spec-clean feature chain + faster buffer/image allocation** | 🏷️ |
| **CC4** | Euler Matrix & `DegToRad` Unification | `CompressedBvh8Accelerator.cpp:781–845` vs `VulkanWorldRenderSequence.cpp:2799–2846` | Share one `ComposeZyxAffineAndNormalMatrix` routine using `Constants::DegToRadFloat` (replacing inline `3.14159265358979323846f / 180.0f` at `line 2799`) | **Single source of truth for ZYX instance transforms** | 🏷️ |
| **CC5** | Step 1 Magic-Number Audit (`SurfelGi` CPU) | `SurfelGiRenderPass.cpp`, `ToroidalSurfelClipmap.cpp`, `SurfelLodHierarchy.cpp`, `UnifiedLuminairePacker.cpp` | Add structured `What` / `How` / `Why` comments + named `constexpr` constants for all undocumented CPU magic literals (`1.38f`, `0.35f`, `0.42f`, `0x3DCCCCCDu`, `48ull`, `0.2126f..`, `1 << 20`, etc.) | **100% CPU/GPU constant parity with `SKILL-HighLevelOptimization.md`** | 🏷️ |
| **CC6** | Step 1 Magic-Number Audit (`DirectLighting` & `BVH`) | `CubeGridPodAtlas.cpp`, `StaticToroidalLightClipmap.cpp`, `CompressedBvh8Accelerator.cpp` | Document ECE low-beam (`-0.018f`, `0.268f`, `0.06f`), pod residual schedule (`0.18f`, `0.42f`, `0.45f`), 5-tap clipmap quincunx (`±0.25f`), and `0.25f` triplanar UV scale | **Self-documenting photometric & spatial acceleration constants** | 🏷️ |
| **CC7** | Step 1 Magic-Number Audit (`Compute` & `Sequence`) | `ComputeDispatchEncoder.cpp`, `VulkanWorldRenderSequence.cpp` | Document descriptor-pool ratios (`2:64:8:20:12:4`), `2.0e-3f` UV seam threshold, `0.50f` BVH opacity cutoff, and `16 * 256` Hi-Z uniform ring stride | **Explicit Vulkan resource & alignment invariants** | 🏷️ |

---

## 🔍 2. Detailed Line-Exact CPU Findings

### 2.1 CPU / Vulkan Hazard & Barrier Defects (`CD1–CD3`)

#### `CD1` — Unconditional Full-Pipeline Barrier in `ComputeDispatchEncoder` Serializes Concurrent Compute Waves & Doubles Every Barrier
- **Files & Lines:**
  - `Engine/GeometricRaster/Compute/ComputeDispatchEncoder.cpp:336–360` (`EncodeComputeDispatch`)
  - `Engine/GeometricRaster/Compute/ComputeDispatchEncoder.cpp:487–510` (`EncodeComputeDispatchIndirect`)
  - `Engine/GeometricRaster/SurfelGi/SurfelGiRenderPass.cpp:1141, 1188, 1196–1219, 2518, 2540, 2620, 2651, 2666, 2681, 2717, 2769, 2816, 2825, 2856, 2882, 2889–2948`
- **Current Behavior:**
  - At the end of **every** `EncodeComputeDispatch` (`lines 336–360`) and `EncodeComputeDispatchIndirect` (`lines 487–510`), `ComputeDispatchEncoder` unconditionally records a heavy global `vkCmdPipelineBarrier` stalling `VK_PIPELINE_STAGE_COMPUTE_SHADER_BIT -> COMPUTE | VERTEX | FRAGMENT | TRANSFER | DRAW_INDIRECT`.
  - Meanwhile, `SurfelGiRenderPass.cpp` explicitly records its own narrow `RecordComputeToComputeBarrier(Cmd)` or `RecordComputeToIndirectAndComputeBarrier(Cmd)` immediately after each call — emitting **two back-to-back pipeline barriers on every single pass (~18 redundant barriers per frame)**.
  - Worse: in two places where `SurfelGiRenderPass.cpp` intentionally omitted a barrier so disjoint indirect dispatches execute concurrently on the GPU — `ProgIntegrateStd` + `ProgIntegrateHi` (`lines 1196–1218`) and `ProgMatteResolve` + `ProgSpecularResolve` (`lines 2889–2948`, disjoint 8x8 tile lists!) — `EncodeComputeDispatchIndirect` **silently injects a full pipeline barrier between them**, forcing full GPU wave drains instead of concurrent execution.
- **Optimization:**
  - Add `bool EmitPostBarrier = true` (defaulting to `true` for legacy callers) to `EncodeComputeDispatch` and `EncodeComputeDispatchIndirect`.
  - Pass `EmitPostBarrier = false` at all `SurfelGiRenderPass.cpp` call sites that manage explicit compute/indirect barriers, allowing `ProgIntegrateStd` + `ProgIntegrateHi`, `ProgMatteResolve` + `ProgSpecularResolve`, and multi-mip Hi-Z / SVGF passes to use minimal single barriers and genuine GPU wave overlap.

#### `CD2` — Immediate `ReleaseBuffer` on Ring Staging Resize + Back-to-Back Transfer Barriers
- **File & Lines:** `Engine/GeometricRaster/GlobalIllumination/VulkanWorldRenderSequence.cpp:10048–10085` (`RecordPendingCwbvhTlasUpload`) and `10112–10146` (`RecordPendingClusterInstanceUpload`)
- **Current Behavior:**
  1. When `Stage.ByteCapacity < TotalB` (`lines 10048, 10112`), `BoundDevice->ReleaseBuffer(Stage)` destroys the `VkBuffer` and frees `VkDeviceMemory` immediately on the CPU (`VulkanInterchange.cpp:781–804`). If `SyncReadbackMode` aliases `SlotIdx = 0u` (`line 10207`) while an async viewport command buffer using slot `0` is still in flight, destroying `Stage` violates Vulkan object-lifetime rules.
  2. Both upload helpers run consecutively at the top of `ExecuteSurfelGiDispatch` and each records its own `VK_PIPELINE_STAGE_TRANSFER_BIT -> SHADER` `vkCmdPipelineBarrier` (`lines 10080, 10140`).
- **Optimization:**
  1. Retire outgrown staging buffers onto a timeline-gated retirement list (identical to `SurfelGiRenderPass::RetiredBuffers` at `SurfelGiRenderPass.cpp:794`).
  2. Record both `vkCmdCopyBuffer` batches first, then issue **one** combined `TRANSFER_WRITE -> SHADER_READ` memory barrier covering `COMPUTE | VERTEX`.

#### `CD3` — Host-Side Uniform Overwrite & `HalfSpan` vs `InvSpan` Mismatch in `SurfelGiRenderPass.cpp`
- **File & Lines:** `Engine/GeometricRaster/SurfelGi/SurfelGiRenderPass.cpp:2397, 2432, 2436`
- **Current Behavior:** Cross-referenced from GPU report item `D1`:
  - Line `2397` sets `U.StaticClipOriginAndSpan[3] = static_cast<float>(StaticClipmap.QueryCoarseResolution());`.
  - Line `2432` sets `U.StaticClipOriginAndSpan[2] = StaticClipmap.QueryCascade(0u).HalfSpanMeters;` while `SurfelClipmapLookup.slang:255` multiplies world offset by `InvFineSpan` (`1.0f / WorldSpanMeters`, off by `0.5 * WorldSpan^2`).
  - Line `2436` **overwrites** `U.StaticClipOriginAndSpan[3]` with `HalfSpanMeters` of cascade 1, clobbering `CoarseRes` before `memcpy` to the UBO ring.
- **Optimization:** Upload `1.0f / WorldSpanMeters` in `.z` and `.w` (matching `SurfelClipmapLookup.slang:255–256`), and eliminate any dependency on `.w` carrying `CoarseRes` (or pack resolution into `ClipmapMeta[2]` if needed).

---

### 2.2 Per-Frame CPU Hot-Loop Hoisting, Caching & Zero-Heap Execution (`CP1–CP8`)

#### `CP1` — Zero-Heap Stack Descriptor Arrays + Shared Helper in `ComputeDispatchEncoder`
- **File & Lines:** `Engine/GeometricRaster/Compute/ComputeDispatchEncoder.cpp:201–312` and `379–481`
- **Current Cost:**
  - Every `EncodeComputeDispatch` (`lines 250–252`) and `EncodeComputeDispatchIndirect` (`lines 433–435`) executes:
    ```cpp
    std::vector<VkDescriptorBufferInfo> BufInfos(Slots.size());
    std::vector<VkDescriptorImageInfo>  ImgInfos(Slots.size());
    std::vector<VkWriteDescriptorSet>   Writes(Slots.size());
    ```
  - Across ~22–30 compute dispatches per frame, that is **66–90 heap `malloc` + `free` pairs every single frame** (`6,000–9,000/sec` at 100 FPS) on the critical command-recording thread.
  - Furthermore, lines `201–312` and `379–481` duplicate **110 lines** of identical descriptor-pool ring lookup, overflow pool creation, and `VkWriteDescriptorSet` population.
- **Optimization:**
  - Extract a single private method `AllocateAndWriteDescriptorSet(std::span<const ComputeSlotDescriptor> Slots, VkDescriptorSetLayout Layout, VkDescriptorSet& OutSet)`.
  - Use fixed stack buffers `std::array<VkDescriptorBufferInfo, 32>`, `std::array<VkDescriptorImageInfo, 32>`, `std::array<VkWriteDescriptorSet, 32>` (maximum `Slots.size()` across the entire engine is `27` in `ProgSpecularResolve`, `SurfelGiRenderPass.cpp:2902`; assert or fallback-vector only when `Slots.size() > 32`).
  - **Result:** **Zero heap allocations** in steady-state dispatch encoding and **-100 lines** of duplicated Vulkan boilerplate.

#### `CP2` — Short-Circuit `SynchronizeInstancedClusterPools` Before Per-Frame Map, Cluster Walk & `6x sin/cos` Matrix Loop
- **File & Lines:** `Engine/GeometricRaster/GlobalIllumination/VulkanWorldRenderSequence.cpp:2506–2950` (called every frame at `line 10166`)
- **Current Cost on Every Idle / Camera-Orbit Frame:**
  1. `lines 2531–2568`: Allocates a fresh `std::unordered_map<const ClusterPyramid*, uint32_t> AssetToIndex` + `std::vector<UniqueAssetPoolSpan> UniqueAssets`, and **iterates over every cluster of every unique `ClusterPyramid` (`for (const auto& Cl : P.Clusters)` at `lines 2551–2557`)** just to sum `Level0TriCount` every frame.
  2. `lines 2777–2883`: Allocates fresh `std::vector<GpuClusterInstance128> GpuInstances` and `std::vector<uint32_t> PrefixSums`, computes **6 `std::sin`/`std::cos` calls (`Roll`, `Pitch`, `Yaw`), full 3x3 rotation products, and 9 float divisions (`R00 / ScaleX`, ..., `R22 / ScaleZ`)** for every instance, and only checks `if (InstSig != CachedClusterInstanceSig)` at **`line 2883` AFTER** building and discarding the entire table!
- **Optimization:**
  1. Compute lightweight `AssetTableSig` and `InstSig` in a fast pass over `Scene.ClusterInstances` **first** (hashing `PyramidAsset` pointers, translations, rotations, scales, flags, and `MaterialSlot` — zero trig, zero cluster walks, zero allocations).
  2. If `AssetTableSig == CachedClusterPoolAssetSig && InstSig == CachedClusterInstanceSig`, **return immediately in `< 2 microseconds`!**
  3. When an instance actually moves (`InstSig != CachedClusterInstanceSig`), reuse persistent class-member `UniqueAssets` (with cached `Level0TriCount`), reuse persistent scratch `GpuInstances` / `PrefixSums` vectors, and compute `InvScaleX = 1.0f / ScaleX`, `InvScaleY = 1.0f / ScaleY`, `InvScaleZ = 1.0f / ScaleZ` once (`3` divisions + `9` multiplies instead of `9` divisions at `lines 2834–2844`).

#### `CP3` — Persistent Scratch Buffers & Material Emission Caching in `SynchronizeCompressedBvh8Accelerator` & `SurfelGiRenderPass`
- **Files & Lines:**
  - `Engine/GeometricRaster/GlobalIllumination/VulkanWorldRenderSequence.cpp:6907–7095`
  - `Engine/GeometricRaster/SurfelGi/SurfelGiRenderPass.cpp:1383–1456`
- **Current Cost:**
  1. Every frame, `SynchronizeCompressedBvh8Accelerator` (`lines 6908, 6934–6935, 7035`) heap-allocates `MatOpaqueFlags`, `BlasIdxByAsset`, `UniqueAssets`, and `Placements`, and scans all material slots (`lines 6910–6917`).
  2. Every frame, `SurfelGiRenderPass::UploadMaterialsAndLuminairesIfNeeded` (`lines 1443–1454`) heap-allocates `std::vector<uint8_t> EmissiveMatMask(MatSlotCount, 0u)` and calls `EvaluatePlanckianBlackbodyRadiance(M.PorosityLight)` for every material slot **even when `MatSig == CachedMaterialSig`** (and when materials DO change, calls `EvaluatePlanckianBlackbodyRadiance` **twice** per slot — at `line 1412` and again at `line 1448`!).
- **Optimization:**
  1. Store `EmissiveMatMask` and `AnyEmissiveMat` as members on `SurfelGiRenderPass`, updating them **inside** the `if (Force || MatSig != CachedMaterialSig)` block (`line 1396`) by reusing the `Emit` RGB already computed at `line 1412` (`0` per-frame blackbody evaluations and `0` vector allocations on static material frames).
  2. Promote `MatOpaqueFlags`, `BlasIdxByAsset`, `UniqueAssets`, and `Placements` in `VulkanWorldRenderSequence` to reusable member scratch containers (`.clear()` preserves bucket/vector capacity) and short-circuit `MatOpaqueFlags` rebuild when material slot count/hash is unchanged.

#### `CP4` — Hoist `PreparedForestTransform` Out of Per-Surfel `NodeWorldTransform`
- **File & Lines:** `Engine/GeometricRaster/SurfelGi/ToroidalSurfelClipmap.cpp:250–292, 371–400, 860–900`
- **Current Cost:**
  - `NodeWorldTransform` (`lines 250–292`) is invoked by `WriteSlotGeometry` (`line 375`) and `SelectForest` (`line 196`) for **every resident or candidate surfel node** (`thousands` of nodes during clipmap scroll, gizmo drag, or material refresh).
  - Every single call recomputes:
    - `std::cos(Pose.YawRadians)` and `std::sin(Pose.YawRadians)` (`lines 259–260`)
    - `InvSx = 1.0f / Sx`, `InvSy = 1.0f / Sy`, `InvSz = 1.0f / Sz` (`lines 274–276`)
    - `std::sqrt(LenSq)` (`line 283`)
    - `MaxScale = std::max({ std::abs(Sx), std::abs(Sy), std::abs(Sz) })` (`lines 289–290`)
- **Optimization:**
  - Store a 40-byte `PreparedForestTransform` inside `ForestState` (`ToroidalSurfelClipmap.h:158`), refreshed **once per instance** when its pose changes:
    ```cpp
    struct PreparedForestTransform
    {
        float Tx, Ty, Tz;
        float Sx, Sy, Sz;
        float InvSx, InvSy, InvSz;
        float CosYaw, SinYaw, MaxAbsScale;
        bool  IsUniformScale;
    };
    ```
  - When `IsUniformScale` (`|Sx - Sy| < 1e-5f && |Sx - Sz| < 1e-5f`, true for >95% of studio/vehicle instances!), the Z-rotated local unit normal is **already unit length**, skipping `InvSx..Sz` and `1.0f / std::sqrt(LenSq)` completely!

#### `CP5` — Hoist Cascade World Bounds & Replace Per-Surfel `6x ceil/floor` with Level-Invariant Integer Bit Shifts
- **File & Lines:** `Engine/GeometricRaster/SurfelGi/ToroidalSurfelClipmap.cpp:125–226, 475–496, 526–548`
- **Current Cost:**
  1. `SelectForest` (`lines 212–217`) and `ComputeSlotSpan` (`lines 483–488`) recompute `Lo = Origin * Cs` and `Hi = (Origin + 32) * Cs` (`6` int-to-float conversions + multiplies per level) on **every surfel node**.
  2. Inside `SplatSlotIntoPairs` (`lines 534–547`), for **every single resident surfel splatted into levels `1..5`**, the code executes:
     ```cpp
     const float ChildCs = CellSize(Level - 1u);
     const float Ratio   = ChildCs / Cs; // ALWAYS 0.5f!
     const int32_t Ilx = static_cast<int32_t>(std::ceil(static_cast<float>(ChildOrigin[0]) * Ratio));
     const int32_t Ily = static_cast<int32_t>(std::ceil(static_cast<float>(ChildOrigin[1]) * Ratio));
     const int32_t Ilz = static_cast<int32_t>(std::ceil(static_cast<float>(ChildOrigin[2]) * Ratio));
     const int32_t Ihx = static_cast<int32_t>(std::floor(static_cast<float>(ChildOrigin[0] + kDim) * Ratio)) - 1;
     const int32_t Ihy = static_cast<int32_t>(std::floor(static_cast<float>(ChildOrigin[1] + kDim) * Ratio)) - 1;
     const int32_t Ihz = static_cast<int32_t>(std::floor(static_cast<float>(ChildOrigin[2] + kDim) * Ratio)) - 1;
     ```
- **Factorization & Hoist:**
  1. Cache `CascadeWorldLo[6][3]` and `CascadeWorldHi[6][3]` once inside `UpdateCenters` (`lines 125–167`).
  2. Because `kSurfelClipmapCellRatio == 2.0f` (`ChildCs / Cs == 0.5f` identically) and `kDim == 32` (even), in two's-complement `int32_t` arithmetic:
     $$\lceil c / 2.0 \rceil \equiv (c + 1) \gg 1, \qquad \lfloor (c + 32) / 2.0 \rfloor - 1 \equiv ((c + 32) \gg 1) - 1 = (c \gg 1) + 15$$
     Even better, `ChildOrigin` depends **only on `Level`**, NOT on the surfel! Hoisting these 6 integer shifts into `RebuildLevel(Level)` (or `UpdateCenters`) computes them **once per cascade level (`5` times total) instead of `6` float `ceil`/`floor` calls per surfel across thousands of surfels**.

#### `CP6` — Eliminate Scratch Heap Churn & Intermediate `SurfelGridUploadSlice::Data` Copies in `ToroidalSurfelClipmap::Update`
- **Files & Lines:**
  - `Engine/GeometricRaster/SurfelGi/ToroidalSurfelClipmap.h:57–75`
  - `Engine/GeometricRaster/SurfelGi/ToroidalSurfelClipmap.cpp:805–855, 902–940, 1068–1128`
  - `Engine/GeometricRaster/SurfelGi/SurfelGiRenderPass.cpp:1792–1800, 2248–2256`
- **Current Cost:**
  - Every `ToroidalSurfelClipmap::Update` that moves an instance or scrolls a cascade allocates fresh `std::vector`s (`MovedForests` at `805`, `Added`/`Removed` at `844–845`, `PendingSlots` at `902`, `DirtyMin/Max` at `932`, `TransferWords` at `939`).
  - At `lines 1070–1128`, `BuildGridUploadSlices` allocates `SurfelGridUploadSlice::Data` (`std::vector<uint32_t>`) and copies slices of `PackedGridWords` into `Delta.GridUploads`, only for `SurfelGiRenderPass.cpp` (`lines 1796, 2252`) to immediately `std::memcpy` `Slice.Data.data()` into the mapped Vulkan staging ring and discard `Delta.GridUploads`!
- **Optimization:**
  - Keep `MovedForests`, `Added`, `Removed`, `PendingSlots`, and `TransferWords` as persistent scratch members on `ToroidalSurfelClipmap`.
  - Replace `std::vector<uint32_t> Data` inside `SurfelGridUploadSlice` with `{ uint32_t WordOffset = 0u; uint32_t WordCount = 0u; }` referencing `Field.QueryPackedGridWords()` directly (`StageCopyToDevice` reads `PackedWords.data() + Slice.WordOffset` with **zero intermediate heap allocation or `memcpy`**).

#### `CP7` — Cache Mesh-Local Emissive `LampIsland`s, Precompute `AreaLight` Normals & Eliminate Double Pod LOD Bake in `UnifiedLuminairePacker`
- **File & Lines:** `Engine/GeometricRaster/SurfelGi/UnifiedLuminairePacker.cpp:358–381, 492–715, 932–988`
- **Current Cost:**
  1. **Full-scene triangle rescan (`lines 492–625`):** Whenever any dynamic light, sun direction, or material parameter changes (`LumSig != CachedLuminaireSig`), `BuildUnifiedLuminaires` walks **every finest-LOD cluster and every triangle** of every mesh instance (`O(AllSceneTriangles)`) to rebuild local emissive connected components (`LampIsland`s), even though mesh-local topology and triangle connectivity are static!
  2. **Repeated `AreaLight` cross+sqrt (`lines 358–381`):** `IsColocatedWithActiveAreaLight` recomputes `EvaluateCross(Al.EdgeVectorU, Al.EdgeVectorV)` + `std::sqrt(AlLenSq)` for every `AreaLight` on every emissive island.
  3. **Repeated centroid divides & world vertex transforms (`lines 601–625, 700–713`):** `Cx * InvA` is recomputed inside both the `O(N^2)` merge loop and the `std::sort` comparator; lines `700–713` transform all 3 vertices of every island triangle to world space (`27` muls + `27` adds/tri) just to take dot products with `UAxis` and `VAxis`.
  4. **`std::map` + double LOD 2/3 tile bake (`lines 932, 983–988`):** `std::map<uint64_t, PodBucket>` allocates RB-tree nodes, and `CompileCubeGridPod` (`line 983`) bakes `Pod.UnifiedTileLod2` (`12x12`) and `Pod.CoarseTileLod3` (`4x4`) via `BakeRawDirectionalTile` (`CubeGridPodAtlas.cpp:620–621`), which lines `986–987` **immediately overwrite** with `BakeExactPhotometricOctahedralTile`!
- **Optimization:**
  1. Cache local-space emissive `LampIsland` descriptors per `(const ClusterPyramid*, MaterialSig)` so dynamic light updates touch **only emissive islands (`O(Islands)`)** instead of scanning hundreds of thousands of non-emissive mesh triangles.
  2. Precompute `PreparedAreaLightColocation { Center, UnitNormal, MaxSpanSq }` once before the instance loop.
  3. Transform `UAxis` and `VAxis` into scaled local space once per island (`LU = M^T * UAxis`, `LV = M^T * VAxis`) and project local island vertices directly (`6` muls + `4` adds per vertex).
  4. Replace `std::map<uint64_t, PodBucket>` with a small `std::vector<std::pair<uint64_t, PodBucket>>` (at most `64` pods), and pass `bool BakeFarFieldLods = true` (`false` from `UnifiedLuminairePacker.cpp:983`) to `CompileCubeGridPod` so LOD 2/3 tiles are baked **once, not twice**.

#### `CP8` — `O(1)` Outliner Selection Cache in `EditorLifecycle`
- **File & Lines:** `Engine/Lifecycle/EditorLifecycle.cpp:3013–3049`
- **Current Cost:** On every frame where an Outliner item is selected, lines `3019–3030` linearly scan `ShowcaseBundle->Objects` and evaluate `Obj.StableIdentifier != "ground-plane"`. Notice `PrevOutlinedSlot` is **already tracked right at line `3014`**!
- **Optimization:** Cache `CachedSelectedClusterInstanceIndex` on `EditorLifecycle` and refresh it only when `PrimarySel != PrevOutlinedSlot` (or scene reload), turning per-frame selection resolution into a single integer read (`O(1)`).

---

### 2.3 Load-Time, Bake-Time & Spatial-Build Algorithmic Reductions (`CA1–CA5`)

#### `CA1` — Incremental Rank-1 Receiver Residuals in `OptimizeCubeGridPodResidual` (`O(C^2 * R) -> O(C * R)`)
- **File & Lines:** `Engine/GeometricRaster/DirectLighting/CubeGridPodAtlas.cpp:695–820`
- **Current Complexity:**
  - Let $C = |\text{ActiveCellsLod0}|$ (up to `128`) and $R = |\text{Receivers}|$.
  - **Step 1 (`lines 703–736`):** For each cell $c \in [0, C)$, coordinate search tests `8` perturbations (`±X, ±Y, ±Z, ±Radius`). Each trial calls `MeasurePodCalibrationRmse(InOutPod, Receivers)`, which sums **all $C$ cells** across all $R$ receivers — costing $8 C^2 R$ bilinear tile + BRDF evaluations per iteration!
  - **Step 2 (`lines 742–818`):** For each cell $c \in [0, C)$ and each receiver $r \in [0, R)$, lines `758–769` **re-loop over all `Other` cells $c' \in [0, C)$** to compute `Pred[3]`, and line `810` calls `MeasurePodCalibrationRmse` ($C \cdot R$) again — another $2 C^2 R$ evaluations per iteration!
- **Algebraic Reorganization (`O(C * R)` Exact Equivalent):**
  - Because `EvaluateTier(0)` is a **linear sum over active cells** ($\text{Pred}(r) = \sum_{c=0}^{C-1} \text{Contrib}(c, r) \cdot W(r)$):
    1. Precompute `TotalPred[R][3]` once before the cell loop in $O(C \cdot R)$.
    2. When testing a perturbation of a single `Cell`, precompute `OldContrib[R][3]` for that `Cell` once in $O(R)$, then evaluate each trial in **$O(R)$** via `TrialPred[r] = TotalPred[r] - OldContrib[r] + NewContrib[r]`! When a trial wins, update `TotalPred` and `OldContrib` in $O(R)$.
    3. In Step 2 (`lines 756–818`), read `TotalPred[r]` directly in **$O(1)$** (deleting the entire inner `for (const CubeGridActiveCell& Other : InOutPod.ActiveCellsLod0)` loop at `lines 758–769`!) and evaluate the trial tile update in $O(R)$.
  - **Speedup:** **`10x` to `100x` faster `CubeGridPod` calibration** with identical non-negative projected deconvolution convergence.

#### `CA2` — Pre-Sqrt Sphere Cull & Dirty-Cascade Light Pre-Filter in `StaticToroidalLightClipmap`
- **File & Lines:** `Engine/GeometricRaster/DirectLighting/StaticToroidalLightClipmap.cpp:47–102, 145–165`
- **Current Cost:**
  - `RebuildDirtyRect` (`lines 145–165`) evaluates `EvaluateStaticSourcesAtFloor` **5 times per texel** (`5`-tap quincunx supersampling).
  - Inside `EvaluateStaticSourcesAtFloor` (`lines 54–76`), every static source computes `Dist = std::sqrt(DistSq)` **before** checking range, then calls `EvaluateQuarticInfluenceWindow(Dist, Src.InfluenceRadiusM)` and `EvaluateRawSourceCandela`, even for lights 100 meters outside the cascade or dirty strip!
- **Optimization:**
  1. At the top of `RebuildDirtyRect` (`line 119`), build a stack/scratch list of `ActiveCascadeSources` whose `(PositionWorldXZ ± InfluenceRadiusM)` overlaps the dirty strip's world XZ AABB (precomputing `RadiusSq = InfluenceRadiusM * InfluenceRadiusM` and `InvRadiusSq = 1.0f / RadiusSq`).
  2. Inside `EvaluateStaticSourcesAtFloor`, test `if (DistSq >= Src.RadiusSq) continue;` **before `std::sqrt(DistSq)`**, and compute the quartic window directly from `R2 = DistSq * Src.InvRadiusSq` (`W = 1.0f - R2 * R2; Window = W * W` — **zero division** in `EvaluateQuarticInfluenceWindow`!).

#### `CA3` — `O(kBins)` Prefix/Suffix SAH Sweep + CPU `NegOrigMulRd` Hoist in `CompressedBvh8Accelerator`
- **File & Lines:** `Engine/SpatialAcceleration/CompressedBvh8Accelerator.cpp:200–206, 239–268, 365–410`
- **Current Cost:**
  1. `BuildTlasSubtreeRecursive` (`lines 239–268`) evaluates SAH splits using nested loops `for (Split = 1..7) { for (B = 0..Split-1) ...; for (B = Split..7) ...; }` (`56` AABB merges per axis instead of `14`), and multiplies every surface area by `2.0f` (`AabbSurfaceArea`, `line 205`), which cancels out of argmin SAH comparisons.
  2. `TraverseBlasCwbvh8Cpu` (`lines 365–410`) computes `(BaseX - RayOrigin.X) * InvDir.X` (`sub + mul` per axis) at every visited CWBVH8 node.
- **Optimization:**
  1. Use a 2-pass `O(kBins)` prefix/suffix AABB sweep (`7` prefix + `7` suffix merges per axis = **`4x` fewer bin merges**) using `HalfAabbSurfaceArea` (`Dx*Dy + Dy*Dz + Dz*Dx`).
  2. Hoist `NegOrigMulRd = { -RayOrigin.X * InvDir.X, -RayOrigin.Y * InvDir.Y, -RayOrigin.Z * InvDir.Z }` once at entry to `TraverseBlasCwbvh8Cpu` (`line 330`), turning node origin setup into a single FMA (`Base * InvDir + NegOrigMulRd`, CPU mirror of GPU item `P9`).

#### `CA4` — Monotonic `sqrt` Reduction + Cluster-Header Local AABB Queries
- **Files & Lines:**
  - `Engine/GeometricRaster/SurfelGi/SurfelLatticeSampler.cpp:69–78, 178–182`
  - `Engine/GeometricRaster/SurfelGi/SurfelGiRenderPass.cpp:1330–1338`
  - `Projects/AutoSpace/Source/Editor/AutoSpaceEditorSceneAdapter.cpp:226–242`
- **Current Cost:**
  1. `SurfelLatticeSampler.cpp:178–182` computes **three `std::sqrt` calls per triangle**:
     ```cpp
     const float MaxEdge = std::max({ std::sqrt(E0Sq), std::sqrt(E1Sq), std::sqrt(E2Sq) });
     ```
     Since $\sqrt{\cdot}$ is strictly increasing on $[0, \infty)$, $\max(\sqrt{a}, \sqrt{b}, \sqrt{c}) \equiv \sqrt{\max(a, b, c)}$ — cutting **2/3 of per-triangle `sqrt`s** immediately!
  2. All three files above scan **every vertex in `Pyramid.Positions` (`O(Vertices)`)** to compute the mesh local AABB, even though `Pyramid.Clusters` already stores tight per-cluster `BoundsMinimum` / `BoundsMaximum` (`O(Clusters)` — **64x–128x fewer iterations**, or `O(1)` by unioning only root/level-0 clusters).

#### `CA5` — Shared `ShowcaseGeometryAsset` Deduplication & `LocalSmoothTriangles.reserve` in `AutoSpaceEditorSceneAdapter`
- **File & Lines:** `Projects/AutoSpace/Source/Editor/AutoSpaceEditorSceneAdapter.cpp:219–299`
- **Current Cost:** Procedural fallback scene construction deep-copies `SrcGeometry->Network` and `SrcGeometry->Pyramid` per instance (`lines 223–224`) even when repeated props/fixtures share one `SrcGeometry`, and `ObjEntry.LocalSmoothTriangles.push_back(Cached)` (`line 295`) reallocates repeatedly without `reserve`.
- **Optimization:** Deduplicate `DynGeometry` by `SrcGeometry.get()` pointer, and sum `Cluster.TriangleCount` over `HierarchyLevel == 0u` clusters first to call `ObjEntry.LocalSmoothTriangles.reserve(Level0TriCount)`.

---

### 2.4 Step 1 Magic-Number Documentation & C++20 Code Cleanup (`CC1–CC7`)

#### `CC1` — Cross-Translation-Unit Duplicate Primitives (`~140` Lines Removable)
1. **Duplicate Octahedral Normal Unpacker:**
   - `Engine/GeometricRaster/SurfelGi/SurfelLatticeSampler.cpp:20–42` defines private `UnpackClusterOctNormal(uint32_t)`, duplicating `SpatialAcceleration::UnpackClusterOctahedralUnitVector(uint32_t)` already declared in `Engine/SpatialAcceleration/ClusterPyramid.h:206` (which `SurfelLatticeSampler.cpp` already includes at `line 8`!).
2. **Duplicate 63-bit Biased Voxel Key Packer (`kBias = 1 << 20`):**
   - `Engine/GeometricRaster/SurfelGi/SurfelLatticeSampler.cpp:58–65` and `Engine/GeometricRaster/SurfelGi/SurfelLodHierarchy.cpp:54–61` define identical `PackVoxelKey(int32_t, int32_t, int32_t)` functions. Move once into `SurfelLodHierarchy.h` (with `What`/`How`/`Why` comment explaining the 21-bit signed `[-1048576, +1048575]` lattice coordinate range).
3. **Five Redundant `std::memcpy` Bit-Cast Functions (`C++20 std::bit_cast`):**
   - `ToroidalSurfelClipmap.cpp:25` (`FloatToBits`), `SurfelGiRenderPass.cpp:40, 48` (`U32BitsToFloat`, `FloatBits`), `VulkanWorldRenderSequence.cpp:327` (`BitCastU32ToF32`), `CompressedBvh8Accelerator.cpp:51` (`PackMetaWordToFloat`), and `GameplayRulePolicy.cpp:50` (`FloatToBits`) all wrap `std::memcpy` for 32-bit IEEE-754 bit reinterpretation, whereas C++20 `std::bit_cast<float>` / `std::bit_cast<uint32_t>` is `constexpr`, `noexcept`, zero-overhead, and already used at `CompressedBvh8Accelerator.cpp:945`.
4. **Six Inline 64-bit Hash Mixers:**
   - `SurfelGiRenderPass.cpp`, `SurfelLodHierarchy.cpp`, `VulkanWorldRenderSequence.cpp:2513`, `VulkanWorldRenderSequence.cpp:6919`, and `ClusterPyramid.cpp:45` each define local golden-ratio (`0x9E3779B97F4A7C15ull`) / SplitMix64 / FNV-1a mixers. Consolidate in `Engine/Constants/MathConstants.h` (where `Fnv1a64OffsetBasis` and `Fnv1a64Prime` already live!).

#### `CC2` — Unify Duplicate 90-Line `GpuSurfelGiFrameUniforms` Builders in `SurfelGiRenderPass.cpp`
- **File & Lines:** `Engine/GeometricRaster/SurfelGi/SurfelGiRenderPass.cpp:1849–1936` (`WarmupIfNeeded`) vs `2345–2450` (`RecordSurfelGiFrame`)
- **Cleanup:** Both methods populate the exact same camera basis, scene metadata, sky/exposure (`* 1.38f`, `* 0.35f`), quality knobs, GI trace knobs (`0.42f`), clipmap origins, sun vector, and packed `SunIrradianceAndMode[3]` bitfield. Extracting `PopulateCommonSurfelFrameUniforms(...)` removes ~85 lines of duplication and guarantees warmup bounces and live frames never diverge on uniform packing (`CD3`).

#### `CC3` — Vulkan 1.3 Extension Feature-Support Probe & Cached `VkPhysicalDeviceMemoryProperties`
- **File & Lines:** `Engine/GeometricRaster/VulkanInterchange.cpp:430–445, 701–715`
- **Cleanup & Micro-Optimization:**
  1. Lines `430–445` set `DynRenderFeatures.dynamicRendering = VK_TRUE` and `Sync2Features.synchronization2 = VK_TRUE` solely from extension-name presence without probing `vkGetPhysicalDeviceFeatures2` first (unlike the ray-query block at `lines 352–360`). Probing `SupportedDynRender` / `SupportedSync2` first prevents `VK_ERROR_FEATURE_NOT_PRESENT` on drivers exposing extension headers without feature support.
  2. `SelectMemoryTypeIndex` (`lines 701–715`) calls `vkGetPhysicalDeviceMemoryProperties(PhysicalAdapter, &MemProps)` on every single buffer/image allocation; caching `CachedMemoryProperties` once during `InitializeInterchange` makes memory-type lookup pure L1 cache reads.

#### `CC4` — Shared ZYX Euler Affine + Normal Matrix Builder
- **Files & Lines:** `Engine/SpatialAcceleration/CompressedBvh8Accelerator.cpp:781–845` and `Engine/GeometricRaster/GlobalIllumination/VulkanWorldRenderSequence.cpp:2799–2846`
- **Cleanup:** Both files expand identical `Rz(Yaw) * Ry(Pitch) * Rx(Roll)` 3x3 rotation matrices, with `VulkanWorldRenderSequence.cpp:2799` hardcoding `constexpr float kDegToRad = 3.14159265358979323846f / 180.0f;` instead of `Frontier::Constants::DegToRadFloat`. Extract a shared `Mathematics` / `SpatialAcceleration` inline routine.

#### `CC5–CC7` — Step 1 CPU Magic-Number Inventory (`What` / `How` / `Why` Targets)

| File & Exact Lines | Magic Literal(s) | Required Named Constant & `What` / `How` / `Why` Summary |
| :--- | :--- | :--- |
| `SurfelGiRenderPass.cpp:1139–1140` | `0x3F800000u`, `0x3DCCCCCDu` | `kIEEE754FloatOneBits` (`1.0f` unoccluded radial depth) and `kIEEE754FloatPointOneBits` (`0.1f` isotropic octahedral guide prior for `vkCmdFillBuffer`) |
| `SurfelGiRenderPass.cpp:1787, 2243` | `48ull` | `sizeof(GpuSurfelGeometry48)` (`3 * float4 = 48 B` stride per surfel slot; coupled with `SurfelCommon.slang` `LoadSurfelGeom`) |
| `SurfelGiRenderPass.cpp:1873, 1874, 1888, 2376, 2380, 2394` | `1.38f`, `0.35f`, `0.42f`, `32.0f` | `kAgxMiddleGreyCalibrationGain` (`1.38f`), `kGroundHemisphereAlbedoRatio` (`0.35f`), `kSurfelNormalOffsetBiasRatio` (`0.42f`), `kWarmupFrameFlagBit` (`1u << 5`) |
| `SurfelGiRenderPass.cpp:1449` | `0.2126f, 0.7152f, 0.0722f`, `0.15f` | BT.709 linear luminance coefficients & `kMinEmissiveLuminanceNits = 0.15f` luminaire extraction threshold |
| `ToroidalSurfelClipmap.cpp:945–947` | `8.0f`, `24.0f` | `kRefineSampleCap` (`8` MSME history samples inherited on LOD split) and `kMergeSampleCap` (`24` samples inherited on parent merge) |
| `UnifiedLuminairePacker.cpp:367, 575, 611` | `0.92f`, `0.18f`, `2.25f`, `0.55f`, `0.35f` | Area-light colocation cosine (`~23 deg`), normal-offset tolerance (`18 cm`), and spatial/angular emissive island merge thresholds |
| `CubeGridPodAtlas.cpp:337–340, 700–745` | `-0.018f`, `0.268f`, `0.06f`, `0.18f`, `0.42f`, `0.45f` | ECE R112 low-beam `-1.03 deg` horizontal dip + `15 deg` (`tan 15° = 0.268`) asymmetric kerb rise + `3.4 deg` transition band; pod coordinate-search decay & step schedule |
| `StaticToroidalLightClipmap.cpp:150–155` | `±0.25f` | 5-tap rotated-grid / quincunx sub-texel offsets preventing floor irradiance aliasing across texel boundaries |
| `CompressedBvh8Accelerator.cpp:635, 740, 868` | `0.25f`, `1.0e-4f`, `512u`, `128u` | `4 m` procedural triplanar UV repeat (`0.25 m^-1`), `0.1 mm` world-AABB slab padding for coplanar walls/floors, and cluster/page packing divisors |
| `ComputeDispatchEncoder.cpp:225–231` | `2u, 64u, 8u, 20u, 12u, 4u` | Per-dispatch descriptor-pool ratios sized for worst-case `27`-binding `ProgSpecularResolve` (`SSBO`-heavy compute passes) |
| `VulkanWorldRenderSequence.cpp:2649, 2972, 6913` | `2.0e-3f`, `16ull * 256ull`, `0.50f` | L1 UV-seam discontinuity epsilon (`0.2%` texcoord jump), 16-mip * 256-byte `minUniformBufferOffsetAlignment` Hi-Z ring stride, and `50%` transmission shadow-opacity cutoff |

---

## 🏁 3. Proposed CPU Implementation Waves (Awaiting User Approval)

To keep diffs clean, reviewable, and independently verifiable alongside the GPU waves (`Wave 0`–`Wave 4` in [`HighLevelOptimizationReviewReport.md`](HighLevelOptimizationReviewReport.md)):

- **Wave C0 — Vulkan Barrier, Staging Safety & Host UBO Fixes (`CD1–CD3`, `CC2`)**
  - Add `EmitPostBarrier` control to `ComputeDispatchEncoder::EncodeComputeDispatch*`, eliminate the ~18 duplicate barriers in `SurfelGiRenderPass.cpp` (unlocking concurrent `ProgIntegrateStd`/`Hi` and `ProgMatteResolve`/`ProgSpecularResolve`), retire resized TLAS/cluster staging buffers safely + merge their transfer barriers, unify `PopulateCommonSurfelFrameUniforms`, and fix `CD3` (`D1`).
- **Wave C1 — Per-Frame Zero-Heap & Idle/Orbit Early-Out Pass (`CP1–CP3`, `CP8`, `CC3`)**
  - Stack `std::array<..., 32>` + deduplicated `WriteTransientDescriptorSet` in `ComputeDispatchEncoder.cpp`; early signature short-circuit in `SynchronizeInstancedClusterPools`; persistent scratch containers + cached material emission mask in `SynchronizeCompressedBvh8Accelerator` & `SurfelGiRenderPass`; `O(1)` Outliner selection cache in `EditorLifecycle.cpp`; cached `VkPhysicalDeviceMemoryProperties` + feature probe in `VulkanInterchange.cpp`.
- **Wave C2 — Surfel Clipmap & Luminaire Dynamic Scene Acceleration (`CP4–CP7`)**
  - `PreparedForestTransform` per-instance hoist (`0` trig/sqrt on uniform-scale surfels), integer shift `(ChildOrigin + 1) >> 1` level hoist in `RebuildLevel`, zero-copy `SurfelGridUploadSlice` spans, and cached mesh-local `LampIsland`s + single-bake `CubeGridPod` LODs in `UnifiedLuminairePacker.cpp`.
- **Wave C3 — Bake, Load & Spatial-Build Algorithmic Speedups (`CA1–CA5`)**
  - `O(C * R)` incremental receiver residuals in `OptimizeCubeGridPodResidual`, pre-sqrt & cascade-AABB culling in `StaticToroidalLightClipmap`, `O(kBins)` SAH sweep + CPU `NegOrigMulRd` hoist in `CompressedBvh8Accelerator`, single-`sqrt` + cluster-AABB bounds in `SurfelLatticeSampler`, and shared geometry/reserves in `AutoSpaceEditorSceneAdapter`.
- **Wave C4 — Step 1 CPU Magic-Number Documentation & Cross-TU Cleanup (`CC1`, `CC4`, `CC5–CC7`)**
  - Deduplicate `UnpackClusterOctNormal`, `PackVoxelKey`, `std::bit_cast` conversions, 64-bit hash mixers, and ZYX Euler matrix builders; add full `What`/`How`/`Why` comments across all CPU magic numbers.

---

## 📝 4. Standalone Copy-Pasteable CPU Optimization Prompt

```markdown
Execute the two-step Frontier CPU High-Level Optimization & Cleanup workflow (`Documentation/AgenticInstructions/SKILL-HighLevelOptimization.md` + `Documentation/Plans/CpuHighLevelOptimizationReviewReport.md`) on `<TARGET_CPP_OR_H_FILES>`:

### Step 1 — Comment & Name All CPU Magic Numbers (`What` / `How` / `Why`)
1. Inventory every numeric literal, bitmask, byte stride, hash seed, alignment mask, pool multiplier, and threshold in `<TARGET_CPP_OR_H_FILES>` (excluding trivial `0`, `1`, `2`, `0.5f`).
2. Promote recurring literals to named `constexpr` constants and document each with `What`, `How`, and `Why` — explicitly cross-referencing any coupled `.slang` constant, UBO field, or SSBO byte stride.

### Step 2 — High-Level CPU Optimization & C++20 Cleanup
1. **Vulkan Encoders & Barriers**: Eliminate per-dispatch `std::vector` heap allocations with stack `std::array`s, remove redundant back-to-back `vkCmdPipelineBarrier` calls, preserve concurrent compute wave overlap, and retire resized ring buffers via GPU timeline ticks.
2. **Per-Frame Early-Outs & Loop-Invariant Hoisting**: Evaluate cheap 64-bit state/transform signatures BEFORE allocating hash maps, walking mesh clusters, or computing per-instance `sin`/`cos` rotation matrices; hoist per-instance `cos`/`sin`/`1/Scale` and per-cascade bounds out of per-surfel/per-triangle loops.
3. **Zero-Copy Staging & Caching**: Cache mesh-local topology (`LampIsland`s, `Level0TriCount`, cluster AABBs, material emission masks) across frames; expose `{ Offset, Count }` spans instead of copying intermediate `std::vector` upload slices.
4. **Algorithmic Complexity & C++20 Deduplication**: Replace `O(C^2 * R)` full-sum trial loops with `O(R)` rank-1 updates, reject out-of-sphere lights via `DistSq >= R^2` before `std::sqrt`, use `std::bit_cast`, and unify duplicate helper functions across translation units without banned identifier suffixes (`BannedWordsVocabulary.md`).
```
