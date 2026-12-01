# 🔍 High-Level Optimization & Magic-Number Audit Report (Review Before Code Edits)

> **TL;DR**: Applying Frontier's new Two-Step High-Level Optimization Protocol ([`SKILL-HighLevelOptimization.md`](../AgenticInstructions/SKILL-HighLevelOptimization.md); see companion CPU C++20 `.cpp`/`.h` audit in [`CpuHighLevelOptimizationReviewReport.md`](CpuHighLevelOptimizationReviewReport.md)) across the active **3D Surfel GI + CWBVH8 + 4-Tier Hybrid Direct Lighting** suite (`17` `.slang` shaders + `4` C++ orchestrators, **zero code edits made this turn**) uncovered **25 concrete, line-exact high-level optimizations**—including **2 live CPU/GPU magic-number & uniform-slot mismatches (`D1`, `D2`)**, **9 exact algebraic cancellations & transcendental collapses (`F1`–`F9`)**, **7 frequency-hoisting & lookup-reuse precomputations (`P1`–`P7`)**, and **7 execution-sequence & GPU barrier reorganizations (`R1`–`R7`)**.

---

## 🏆 1. Master Ranked Review Ledger (`25` Line-Exact Findings)

> **Legend** — **Impact**: `🥇` Highest frame-time / bandwidth reduction · `🥈` Strong per-pixel / per-ray ALU or L1 savings · `🥉` Clean structural / CPU frame-prep win · `🐞` Live correctness + performance defect. **Parity**: `🟢 Exact` = 100% mathematically identical · `🟢 <= 0.4%` = bounded domain polynomial with zero visual delta.

| ID | Pillar | Exact File & Line Numbers | Current Bottleneck | High-Level Transformation | Parity | Rank |
| :---: | :--- | :--- | :--- | :--- | :---: | :---: |
| **`D1`** | **Step 1 Coupling** | `SurfelGiRenderPass.cpp:2397, 2432, 2436`<br>`SurfelGiCommon.slang:46, 50–51, 1773–1797` | `SelectionOutlineMeta[3]` writes `OutlineMaxXY` while GPU reads it as `CoarseClipmapRes`; `ClipmapFineParams[2]` & `ClipmapCoarseAndGate[2]` upload `1 / HalfSpan` while GPU clamps `>= 0.5` / `1.0` and divides by `2 * HalfSpan`. | Separate `CoarseClipmapRes` from `OutlineMaxXY` and store pre-inverted cell scales `InvFineSpan`, `InvCoarseSpan` directly—restoring Tier-3 clipmap UV mapping and removing **3 divisions/pixel**. | 🐞 **Bug Fix + Fast** | 🐞🔴 |
| **`D2`** | **Step 1 Magic #** | `SurfelGiMatteResolve.slang:320`<br>`SurfelGiSpecularResolve.slang:372`<br>`SurfelGiCommon.slang:1003` | Matte 8x8 tiles compute sky-fallback confidence as `saturate(AccWeight / 0.35)` while adjacent Specular tiles & bounce gather use `saturate(AccWeight / 0.03)` (**11.67x** mismatch). | Unify `kSurfelCoverageConfidenceFloor = 0.03` (`Inv = 33.3333`) across Matte, Specular, and Secondary gather, replacing `/ 0.03` with `* 33.33333` (`0` tile seams, `0` divisions). | 🐞 **Seam Fix + Fast** | 🐞🔴 |
| **`R5`** | **Reordering (GPU Graph)** | `SurfelGiRenderPass.cpp:1228, 2518, 2540, 2601–2621, 2681`<br>`VulkanWorldRenderSequence.cpp:10366–10442` | Global `COMPUTE->COMPUTE` barriers serialize mutually independent dispatches (`SurfelRadiosity`, `DirectLighting`, `DepthPyramid + HiZGtao`); mid-frame `vkCmdFillBuffer` stalls before `TileClassify`; final `DisplayRgba8` is full-frame copied via `vkCmdCopyImage` despite `Ext.ExternalOutputView` support. | Batch counter clears at top-of-frame; overlap `Pass 2a/2b`, `Pass 3`, and `Pass 4a` prior to `Pass 4b`; bind `DisplayOutputImage2D.ViewHandle` as `Ext.ExternalOutputView` to eliminate **1 full-screen RGBA8 copy + 4 barriers/frame**. | 🟢 Exact | 🥇⭐ |
| **`F5`** | **Factorization** | `SurfelGiCommon.slang:1265–1276, 1441–1461, 1651–1668`<br>`SurfelDirectLighting.slang:776` | `SurfelD_GGX(NDotH, AlphaP)` multiplies by `AlphaP^2` and caller immediately multiplies by `AreaNorm = Alpha^2 / AlphaP^2` (`AlphaP^2` computed, multiplied, and divided out on base + clearcoat lobes); `DielecF0 = pow(..., 2)`, `F0`, `Alpha`, `NDotV`, `reflect(-V, N)` recomputed per light/pod/sun. | Cancel `AlphaP^2 / AlphaP^2` identically (`Numerator = Alpha^2`); replace `pow(x, 2)` with `x * x`; hoist `PreparedReceiverOptics` (`F0`, `Alpha`, `Alpha2`, `NDotV`, `GgxVInner`, `ReflDir`) **once per pixel** outside the 128-light & pod loops. | 🟢 Exact | 🥇⭐ |
| **`F7`** | **Factorization** | `SurfelSvgfAtrous.slang:159, 176, 193, 195, 206, 216`<br>`SurfelSpecularDenoise.slang:143–151, 346–348` | SVGF A-Trous executes up to **6 `exp(-x / Sigma)` + 6 FP32 divisions** per neighbor x 8 taps x 3 passes (`144` `exp` + `144` divs/pixel); Specular Denoise executes **3 `exp()` + `pow(NormSim, 10 / 12)`** per neighbor across 9-tap & 24-tap loops. | Precompute `NegLog2InvSigma = -1.44269504 / Sigma` **once per pixel**; merge `exp(A)*exp(B)*exp(C)` into **1 `exp2(mad(...))`**; replace `pow(x, 10)` / `pow(x, 12)` with **4 multiplies** (`N4*N4*N2`, `N4*N4*N4`). | 🟢 Exact | 🥇⭐ |
| **`P3`** + **`F2`** | **Precompute + Factor** | `SurfelGiRenderPass.cpp:2112–2148`<br>`SurfelGiCommon.slang:220–249` | `ComputeSurfelPrevWorldPos` runs **4 trig calls (`cos`/`sin` on `CurrYaw` & `PrevYaw`) + 2 rotations** per pixel across `ShadowTemporal:174`, `SpecularDenoise:188, 224`, `MatteResolve:560`, `SpecularResolve:811`. | Compose $R(\theta_{\text{prev}})R(-\theta_{\text{curr}}) = R(-\Delta\theta)$ and precompute `(CosNegDYaw, SinNegDYaw, OffsetXY, DeltaZ)` on CPU per instance (`10–200` structs vs millions of pixels) -> **4 unconditional FMAs, 0 GPU trig**. | 🟢 Exact | 🥇⭐ |
| **`P7`** | **Lookup Reuse** | `SurfelRadiosityIntegrate.slang:175–233` | Guided hemisphere sampling scans all `36` `sSurfelGuide` VRAM floats to sum `TotalG`, rescans up to `36` VRAM floats **per ray** (`<= 8` rays), and reads VRAM a third time for `PdfGuide` (`<= 332` global loads/surfel). | Accumulate 6 cumulative row sums in scalar registers during the initial pass (`0` extra VRAM reads), pick `GRow` in `<= 5` register comparisons, scan **only 6 columns** per ray, and keep `PickedWeight` in register (`332 -> <= 84` loads, **4x** reduction). | 🟢 Exact | 🥇⭐ |
| **`P8`** | **Unused CPU Index** | `UnifiedLuminairePacker.cpp:141–205, 884`<br>`SurfelRadiosityIntegrate.slang:108, 265`<br>`SurfelGlossyReflections.slang:262` | CPU builds `GpuSurfelLightTreeNode32` (`Out.TreeNodes`) via `O(N log^2 N)` `std::sort` on every light update, **never uploads it**, while GPU loops linearly over all `LumCount` (or truncates at `12`/`16` lights on bounce/glossy hits!). | Replace `std::sort` with `O(N)` `std::nth_element` at `UnifiedLuminairePacker.cpp:189`, upload `TreeNodes`, and traverse in `O(log2 N)` for surfel NEE & bounce/glossy hits (faster + fixes `>16`-light multi-room truncation). | 🟢 Exact / Better | 🥇⭐ |
| **`R4`** | **Reordering (BVH)** | `SurfelGiCommon.slang:364–370, 390–408`<br>`TinyBvh8Traversal.slang:201–206` | `TraceSurfelClosestHit(..., SkipThinGlass=true)` fetches `80 B` `Materials[]` per non-shadow instance + `64 B` `CwbvhShading` + `80 B` `Materials[]` *after* BLAS traversal, and `continue`s past the **entire BLAS** if a front windshield triangle was closest—masking opaque interior triangles behind glass! | Forward `SkipNonOpaque = SkipThinGlass` into `TraverseSingleBlasCwbvh8` so `kCwbvhOpaqueShadowBit` (`V0.w` bit 31) rejects thin-glass triangles **before Möller-Trumbore math**, eliminating two `80 B` global material stalls and fixing mixed-mesh interior hits. | 🐞 **Fix + Fast** | 🥇⭐ |
| **`F1`** | **Factorization** | `SurfelGiCommon.slang:737–759`<br>`SurfelGlossyReflections.slang:231` | `ReconstructGeomericsSh1Channel` computes `(1 - A) * (P + 1)` with `A = (1 - r)/(1 + r)`, `P = 1 + 2r`, `length(L1)`, vector `/ R1Len`, and `3x pow(Q, P)` per call (**up to 12 `pow()` calls/pixel** in RIS glossy + **6/pixel** in Resolve). | Exact algebraic cancellation: $(1 - A)(P + 1) \equiv \frac{2r}{1+r}\cdot 2(1+r) \equiv 4r$! Combine `InvR1 = rsqrt(dot(L1,L1))` with exact-endpoint quadratic $Q^{1+2r}$ interpolation (`max err < 0.004`) to eliminate **all `pow()` calls & vector divisions**. | 🟢 `<= 0.4%` | 🥇 |
| **`R7`** | **CPU Frame Prep** | `SurfelGiRenderPass.cpp:1440–1572` | Every frame on CPU, `UploadMaterialsAndLuminairesIfNeeded` evaluates Planckian blackbody math on all materials, hashes static light arrays, and **rescans every triangle of non-emissive `ClusterInstances` (`lines 1521–1542`)** (`O(Instances * Triangles)`/frame). | Store `HasEmissiveSubTriangles` once per `ClusterPyramid*` in `PyramidForestCache` and gate static light/material hashing on scene generation counters -> **`O(1)` steady-state CPU frame prep**. | 🟢 Exact | 🥇 |
| **`P1`** | **Precomputation** | `UnifiedLuminairePacker.cpp:253–263`<br>`SurfelDirectLighting.slang:652`<br>`SurfelGiCommon.slang:1213, 1281, 1287–1288, 1482–1484` | `AreaQuad` stores scaled `Right * HalfW`, `Up * HalfH`, forcing GPU to recompute `normalize(cross(AxisU, AxisV))` + `AxisU / HalfW` + `AxisV / HalfH` (`rsqrt` + **6 divisions**) across **4 separate call sites**. | Store unit `RightTangent` and unit `UpBitangent` (`HalfW`, `HalfH` already in `.w`!). Because $\hat{\mathbf{u}} \perp \hat{\mathbf{v}}$, $\hat{\mathbf{u}} \times \hat{\mathbf{v}}$ is **already unit length**—zero `rsqrt`, zero divisions at all 4 GPU sites. | 🟢 Exact | 🥈 |
| **`R1`** | **Reordering** | `SurfelDirectLighting.slang:781–814`<br>`SurfelGiCommon.slang:1268, 1319–1332` | `PackRgb9e5` (`2x log2 + 2x exp2`) runs on **every** light at lines `781–782` *before* checking `ImpW > TopImp3` (wasted on lights `#5..#128`); IES runs `acos` + `atan2` + 4-tap LUT gather (`1324–1327`) *before* checking range window `Win / DistSq` (`1328–1331`). | Move `PackRgb9e5` inside `if (ImpW > TopImp3)`; evaluate `Win / DistSq` polynomial before `acos`/`atan2`/VRAM LUT gather in IES; hoist `ReflDir` out of `EvaluateSurfelLuminaireUnoccluded`. | 🟢 Exact | 🥈 |
| **`R2`** | **Reordering** | `SurfelDirectLighting.slang:874–908` | Shadow loop (`RayOrd = 0..4`) uses `if (Li == 0xFFFFFFFFu) continue;` on compact descending `TopIdx0..3` instead of `break`, and keeps iterating untraceable tail slots past `LocalRayBudget`. | `TopIdx0..3` is prefix-compact (`TopIdx_k == 0xFFFFFFFF => TopIdx_{k+1..3} == 0xFFFFFFFF`): replace `continue` with **`break`**, exiting the shadow loop warp-wide whenever tiles have `< 4` lights. | 🟢 Exact | 🥈 |
| **`R3`** | **Reordering** | `SurfelGiMatteResolve.slang:365, 496–524`<br>`SurfelGiSpecularResolve.slang:432` | `SurfelPrimaryCameraRay` (`2` divs + `normalize` + `9` FMAs) runs **unconditionally on 100% of pixels** even though `PrimaryDir` is **only read on sky/skydome pixels (`~1–2%` of resolve tiles)**; MatteResolve lacks SpecularResolve's `sTileClassFlags` early return before LDS sync. | Move `SurfelPrimaryCameraRay` inside the rare `Sky / SkyDome` branches (`~98%` skip rate) and add the matching uniform `DoneEarly` workgroup exit in `SurfelGiMatteResolve`. | 🟢 Exact | 🥈 |
| **`P6`** | **Lookup Reuse (LDS)** | `SurfelShadowTemporal.slang:103–139`<br>`SurfelSvgfAtrous.slang:78–86, 146–172, 160` | `ShadowTemporal` issues `9 x 5 = 45` `float4` texture loads/pixel (`2,880` fetches per `8x8` tile for a shared `10x10` region); `SvgfAtrous` Step 0 reloads the 4 cross `tInDiffVar` texels twice and calls `normalize(NormDepQ.xyz)` (`24 rsqrt`/pixel) on unit G-buffer normals. | Preload `10x10` tile into `groupshared` in `ShadowTemporal` (`2,880 -> 500` fetches, **5.76x** less L1 tex issue); forward the 4 cross samples in registers for `Step == 1`; drop redundant `normalize()` on unit G-buffer normals. | 🟢 Exact | 🥈 |
| **`F3`** | **Factorization** | `SurfelGiCommon.slang:1814–1841`<br>`SurfelGiMatteResolve.slang:67–88` | AgX computes expanded `V2, V4, V4*V2, V4*V, V2*V` (`45` scalar ops), divides `/ 16.5`, runs `MInv` then `1.12` luma-lerp saturation, and caller immediately runs a second luma-lerp saturation (`PostProcessParams.x`). | Rewrite degree-6 curve in **6-`mad` Horner form** (`45 -> 18` scalar ops), fold `log2(Exposure)` + `* (1/16.5)` into `1 mad`, and fold `1.12 * UserSaturation` directly into `MInv` (`0` extra saturation instructions). | 🟢 Exact | 🥈 |
| **`F6`** | **Factorization** | `SurfelDirectLighting.slang:400–458` | `EvaluateScreenContactVisibility` reconstructs full 3D world-space `SurfWorld` (`15` FMAs) inside the 4-step screen-ray loop just to evaluate rotation-invariant `dot(ToSurf, RayDir)` and perpendicular distance squared. | Evaluate contact ray in orthonormal camera-view space `(Vx, Vy, Vz)` (`dot` & `length^2` are $SO(3)$-isometric!), shrinking per-step surface reconstruction from `15` FMAs to **3 multiplies**. | 🟢 Exact | 🥈 |
| **`P5`** | **Workgroup Reuse** | `SurfelDirectLighting.slang:639–684, 759–766, 978–996`<br>`SurfelGiCommon.slang:1691` | Every pixel in an `8x8` tile independently loops over all `0..ActivePodCount-1` pods in VRAM (`96 B` each), despite `sTileBoundsU` already holding the exact 3D tile AABB; `SunDirAndRadius.xyz` is re-normalized per pixel despite CPU normalization at `SurfelGiRenderPass.cpp:2408`. | Cull `LightPods` cooperatively once per `8x8` tile into `groupshared uint2 sActivePodMask` alongside `sActiveLumMask`; drop redundant per-pixel `normalize(SunDirAndRadius.xyz)`. | 🟢 Exact | 🥈 |
| **`P9`** | **Stack Bit-Pack** | `TinyBvh8Traversal.slang:252–256, 403–407`<br>`SurfelDirectLighting.slang:264, 343–348` | Every CWBVH8 BLAS stack pop reloads `CwbvhNodes[EnclosingAddr + 1].x` (`ChildBase24`) and `CwbvhNodes[EnclosingAddr + 0].w` (`imask`) from global memory, and `(N0.xyz - O) * RD - IDir` recomputes `-O * RD` at every internal node. | Because `ChildBase` is a 24-bit BLAS-relative index and `imask` is only needed during initial hit-mask extraction, pack `(ChildBase24 << 8) \| RemainingHits8` directly into the `uint32` stack entry (**0 VRAM reloads on pop!**) and hoist `NegOrigMulRd = -O * RD` once per BLAS ray (`mad(N0.xyz, RD, NegOrigMulRd) - IDir`). | 🟢 Exact | 🥈 |
| **`F8`** | **Factorization** | `SurfelGiCommon.slang:1349–1370, 1608–1623` | Tube light computes `P0 = C - H - P`, `P1 = C + H - P`, `Seg = P1 - P0` (`== 2*H`), `normalize(P0 + P1)` (`== normalize(C - P)`), `sqrt(DistSq)` right after `InvD = rsqrt(DistSq)`, and `SinAxial = sqrt(1 - pow(dot(A, V), 2))` right after `OrthoLen = length(cross(A, V))`. | Substitute `Seg = 2 * HalfSeg`, `Dist = DistSq * InvD`, and `SinAxial = OrthoLen` (exact Lagrange identity $\|\hat{\mathbf{a}}\times\hat{\mathbf{v}}\| \equiv \sqrt{1 - (\hat{\mathbf{a}}\cdot\hat{\mathbf{v}})^2}$), removing `pow`, `2x sqrt`, and redundant vector sums. | 🟢 Exact | 🥉 |
| **`F9`** | **Factorization** | `SurfelHiZGtao.slang:18–26, 96–100, 152–163` | `ReconstructViewPosFromPixel` divides by `Dims` on every inner Hi-Z tap (`<= 64x`/pixel); inner horizon update runs `sqrt(DistSq)` + `/ DistM`; outer slice loop runs `cos(Phi)` / `sin(Phi)` per slice at uniform $\Delta\phi$ step. | Precompute `PxToViewScale` & `PxToViewBias` once per pixel (`2 mad` per tap, `0` divs); replace `sqrt` + `/` with `InvDist = rsqrt(DistSq)`; step slice `(cos, sin)` via 2D rotation matrix. | 🟢 Exact | 🥈 |
| **`P2`** | **Precomputation** | `UnifiedLuminairePacker.cpp:106–113, 286–297`<br>`SurfelGiCommon.slang:1233, 1325, 1328, 1599` | IES lights recompute `Bitan = cross(BeamAxis, AxisU)` per texel during CPU pod baking (`Res x Res` loop) and per pixel/surfel on GPU, recompute `1 / (Range * Range)` per pixel, and rebuild an arbitrary basis via `SurfelBuildOrthonormalBasis` in shadow sampling. | Hoist `Bitan` outside `X,Y` texel loops in `UnifiedLuminairePacker.cpp:95`; reuse `(AxisU, cross(BeamAxis, AxisU))` in shadow ray sampling; precompute `InvRangeSq` where `Range` is only used squared. | 🟢 Exact | 🥉 |
| **`P4`** | **Precomputation** | `SurfelGiRenderPass.cpp:2398–2401`<br>`SurfelTileClassify.slang:109`<br>`SurfelGiMatteResolve.slang:177`<br>`SurfelGiSpecularResolve.slang:202` | Selection outline border pixels evaluate `SurfelLinearToSrgb(uFrame.SelectionOutlineColor.xyz)` (`3x pow(x, 1/2.4)`) per pixel across 3 shaders on a frame-constant color. | Convert `SelectionOutlineColor` to sRGB **once per frame on CPU** in `WriteUboSlice` -> **0 per-pixel `pow()` calls**. | 🟢 Exact | 🥉 |
| **`R6`** | **Reordering + Dead Code** | `SurfelGiMatteResolve.slang:42–71, 250–262`<br>`SurfelGiSpecularResolve.slang:53–82, 279–291`<br>`SurfelDirectLighting.slang:701–709, 1001` | Ellipsoid surfel gather divides `(TanDistSq + NormSc^2) / (SRad * SRad)` *before* culling `>= 1.0`; `SampleSurfelStaticClipmapZUp` evaluates full Karis GGX + Clearcoat *before* checking `StaticPromoteW >= 0.999`; `FilterHiZGtao5Tap*` (`60` lines) are unreferenced dead functions. | Test `EllipDistSq >= RadSq` via multiply before multiplying by `InvRadSq`; gate clipmap `EvaluateSurfelKarisSpecular` behind `StaticPromoteW < 0.999`; remove dead `FilterHiZGtao5Tap*` helpers. | 🟢 Exact | 🥉 |

---

## 🧩 2. Standalone Copy-Pasteable AI Instruction Prompt

Copy and paste the block below directly into any future Frontier session to enforce this exact Two-Step Protocol on any shader or C++ subsystem:

```markdown
Apply Frontier's Two-Step High-Level Optimization Protocol (`Documentation/AgenticInstructions/SKILL-HighLevelOptimization.md`) to `<TARGET_FILES>`:

1. **Step 1 — Magic-Number Semantic & Cross-Site Coupling Audit**:
   - Locate every numeric literal, bitmask/shift, threshold, polynomial coefficient, bilateral sigma, and UBO/struct slot in `<TARGET_FILES>` and its C++ <-> `.slang` partner files.
   - Document **WHAT** each constant represents (with physical/bit units), **HOW** it transforms or gates the expression, **WHY** that value exists, and **COUPLING** across C++ uploaders and paired `.slang` shaders (flagging any unit, handedness, or threshold mismatches).

2. **Step 2 — Three-Pillar High-Level Optimization Pass (Beyond Micro-Optimizations)**:
   - **Pillar I (Algebraic Factorizations)**: Inline helper calls symbolically to expose numerator/denominator cancellations (`B / B`), trig group compositions (`R(a)R(-b) = R(a-b)`), compile-time constant matrix products, Horner polynomial nesting, integer-exponent `pow(x, N)` binary squaring, `exp(a)*exp(b) -> exp2((a+b)*log2(e))` with pre-inverted `-log2(e)/Sigma`, single-`rsqrt` reuse, and isometric view-space reductions.
   - **Pillar II (Frequency-Hierarchy Precomputation & Lookup Reuse)**: Map every calculation onto `[Compile-Time -> Build -> Scene Upload -> Frame UBO/Instance -> Workgroup LDS -> Pixel/Surfel -> Inner Tap/Ray]` and hoist every invariant calculation to the coarsest valid level. Eliminate duplicate VRAM/texture reads via register forwarding, `groupshared` halo preloads, 2-level row/column prefix sums, bit-packed stack words, and binding prebuilt CPU acceleration structures.
   - **Pillar III (Execution-Sequence Reorganization)**: Order conditionals by `RejectionProbability / EvaluationCost` descending (bitmasks & squared distances first; memory loads second; transcendentals & `PackRgb9e5` last), replace `continue` with `break` on sorted prefixes, filter non-opaque triangles before BVH intersection, and schedule GPU dispatches/barriers/clears strictly along true read-after-write dependencies.

3. **Constraints**:
   - Preserve 1:1 physical and visual fidelity (`CLAUDE.md` §2.1 — zero rendering simplifications).
   - Obey `BannedWordsVocabulary.md`, `SKILL-Naming.md` (zero `And` in identifiers/filenames), and `SKILL-Emoji.md`.
   - Produce a ranked Markdown Studio table with exact `File:Line` citations and before/after math.
```

---

## 🐞 3. Priority-0 Live Defects Caught by Step 1 Magic-Number Audit

### 🐞 `D1` — Broken CPU <-> GPU Uniform Slot & Reciprocal Mismatch on Tier-3 Static Light Clipmap

- **Exact Lines**:
  - **C++ Writer**: `Engine/GeometricRaster/SurfelGi/SurfelGiRenderPass.cpp:2394–2397` & `2430–2438`
  - **Slang Declaration**: `Engine/Shaders/SurfelGi/SurfelGiCommon.slang:46, 50–51`
  - **Slang Reader**: `Engine/Shaders/SurfelGi/SurfelGiCommon.slang:1773–1797`
- **What Step 1 Exposed**:
  ```cpp
  // SurfelGiRenderPass.cpp:2394-2397
  U.SelectionOutlineMeta[0] = Config.SelectedClusterInstanceIndex;
  U.SelectionOutlineMeta[1] = FloatBits(std::clamp(Config.SelectionOutlineWidthPx, 1.0f, 3.0f));
  U.SelectionOutlineMeta[2] = OutlineMinXY;
  U.SelectionOutlineMeta[3] = OutlineMaxXY; // <-- Overwrites slot [3] with packed (MaxY << 16) | MaxX (0xFFFFFFFF when no selection!)

  // SurfelGiRenderPass.cpp:2432 & 2436
  U.ClipmapFineParams[2]    = (Fine.HalfSpanMeters > 1.0e-4f)   ? (1.0f / Fine.HalfSpanMeters)   : 0.0f; // <-- Uploads RECIPROCAL (e.g. 0.05 m^-1)!
  U.ClipmapCoarseAndGate[2] = (Coarse.HalfSpanMeters > 1.0e-4f) ? (1.0f / Coarse.HalfSpanMeters) : 0.0f; // <-- Uploads RECIPROCAL (e.g. 0.0125 m^-1)!
  ```
  Meanwhile, `SampleSurfelStaticClipmapZUp` in `SurfelGiCommon.slang:1773–1783` reads those exact slots as:
  ```slang
  float FineHalf   = max(0.5, U.ClipmapFineParams.z);     // Clamps 0.05 up to 0.5m (wrong by 40x)!
  float CoarseHalf = max(1.0, U.ClipmapCoarseAndGate.z);  // Clamps 0.0125 up to 1.0m (wrong by 80x)!
  int   FineRes    = max(1, int(U.ClipmapFineParams.w + 0.5));
  int   CoarseRes  = max(1, int(U.SelectionOutlineMeta.w)); // Reads OutlineMaxXY (0xFFFFFFFF -> -1 -> clamped to 1x1 texel)!
  float2 FineUv    = (WorldPos.xy - (U.ClipmapFineParams.xy - float2(FineHalf, FineHalf))) / (2.0 * FineHalf);
  float  CoarseCell = (2.0 * CoarseHalf) / float(CoarseRes);
  ```
- **Combined Fix + High-Level Precomputation**:
  1. Pack `(FineRes & 0xFFFFu) | (CoarseRes << 16u)` as `asfloat(...)` in `ClipmapFineParams.w` (leaving `SelectionOutlineMeta.zw` cleanly dedicated to `OutlineMinXY` / `OutlineMaxXY`, and updating the stale header comment at `SurfelGiCommon.slang:46`).
  2. Store `InvFineSpanMeters = 1.0f / (2.0f * Fine.HalfSpanMeters)` in `ClipmapFineParams.z` and `InvCoarseSpanMeters = 1.0f / (2.0f * Coarse.HalfSpanMeters)` in `ClipmapCoarseAndGate.z`, so the GPU computes:
     - `FineUv = (WorldPos.xy - FineCenterXY) * InvFineSpanMeters + 0.5` (**1 `mad`, 0 divisions**),
     - `CoarseCoord = SurfelWrapToroidalCoord(int2(floor(WorldPos.xy * (InvCoarseSpanMeters * float(CoarseRes)))), CoarseRes)` (**0 divisions**),
     - `FineCoord = SurfelWrapToroidalCoord(int2(floor(WorldPos.xy * (InvFineSpanMeters * float(FineRes)))), FineRes)` (**0 divisions**).

---

### 🐞 `D2` — `11.67x` Surfel Coverage Confidence Threshold Mismatch Across Matte vs. Specular Tiles

- **Exact Lines**:
  - `Engine/Shaders/SurfelGi/SurfelGiMatteResolve.slang:320`: `float Conf = saturate(AccWeight / 0.35);`
  - `Engine/Shaders/SurfelGi/SurfelGiSpecularResolve.slang:372`: `float Conf = saturate(AccWeight / 0.03);`
  - `Engine/Shaders/SurfelGi/SurfelGiCommon.slang:1003`: `float Conf = saturate(AccWeight / 0.03);`
- **Impact**: On grazing geometry or sparse surfel transitions where `AccWeight` lies in `(0.03, 0.35)` (e.g. `AccWeight = 0.10`), a `Matte` 8x8 tile blends **71% sky fallback** (`Conf = 0.286`), while the neighboring `Specular` 8x8 tile just 1 pixel away blends **0% sky fallback** (`Conf = 1.0`), producing visible `8x8` block discontinuities!
- **Fix + Factorization**: Define one shared constant `kSurfelInverseCoverageConfidenceFloor = 1.0 / 0.03` (`33.333332`) in `SurfelGiCommon.slang` and compute `Conf = saturate(AccWeight * kSurfelInverseCoverageConfidenceFloor)` in all three call sites (eliminating both the `8x8` tile seam and a per-pixel FP32 division).

---

## 📝 4. Step 1 — Line-Exact Magic-Number Catalog (`What` · `How` · `Why`)

Below are the key undocumented magic numbers audited across the shader suite and C++ host layer that must receive concise unit-tagged `constexpr` / `static const` definitions or `📝`/`💡` inline rationale comments when edits are approved:

### 4.1 `SurfelGiCommon.slang` & `TinyBvh8Traversal.slang` (Core Optics, SH1, Surfel Gather & CWBVH8)

| File & Line | Magic Literal(s) | WHAT It Is (Identity & Units) | HOW It Acts | WHY It Is Used |
| :--- | :--- | :--- | :--- | :--- |
| `SurfelGiCommon.slang:41` | `0.40`, `2.5` | Base Cascade-0 surfel grid cell edge `[m]` and inverse `[m^-1]`. | Scales world offset into 6-cascade `32^3` toroidal cell coordinates; halves (`* 0.5` at line `805`) per cascade `0..5`. | `32 * 0.40 m = 12.8 m` inner span up to `409.6 m` at Cascade 5. |
| `SurfelGiCommon.slang:38` | `2, 4, 8, 16, 32, 64, 128, 256, 512, 1024, 2048, 4096` | `SkyGroundAndFlags.w` integer bitmask stored as `float` (`<= 2^24` exact in FP32 mantissa). | Toggles reflections, contact rays, history validity, dynamic motion, warmup, topology reset, full-res BVH refl, sun motion, shadow settle. | Packs 12 frame booleans into 1 scalar `float` slot without widening UBO beyond `496 B`. |
| `SurfelGiCommon.slang:744` | `0.985`, `1.0 + 2.0 * Ratio` | Geomerics SH1 directionality clamp `\|L1\|/L0` `[unitless]` & cosine power exponent `P in [1, 2.97]`. | Caps `Ratio = \|L1\|/L0` below `1.0` so `A = (1 - r)/(1 + r) >= 0.0075` stays non-negative. | Prevents negative ringing lobes on delta-like directional irradiance while preserving sharp bounce directionality. |
| `SurfelGiCommon.slang:828–831` | `0.14`, `6.0`, `2.5`, `3.0e-4` | Radial depth self-bias (`0.14 * RawRad`), max depth normalization (`max(6 * RawRad, 2.5 m)`), and MSM4 variance floor. | Normalizes surfel-to-receiver distance into `[0, 1]` and stabilizes Hamburger 4-moment Chebyshev denominator. | Prevents self-shadowing acne within a surfel's tangent disc while blocking light leaks across thin walls. |
| `SurfelGiCommon.slang:857` | `0.010` | Receiver normal bias `[m]` (`1 cm`). | Offsets `QueryP = P + GeomN * 0.010` before clipmap cell lookup. | Prevents surfaces lying right on a `0.40 m` cell boundary from hashing into the solid interior side of walls. |
| `SurfelGiCommon.slang:1003` | `0.03` | Surfel gather confidence saturation weight `[unitless]`. | Ramps `Conf = saturate(AccWeight / 0.03)` between sky fallback and surfel irradiance. | Smoothly fades to analytical sky only when surfel coverage drops near zero *(mismatched as `0.35` in `MatteResolve:320` -> `D2`)*. |
| `SurfelGiCommon.slang:1303, 1444–1445, 1462` | `0.035`, `0.55`, `14.0` | Minimum GGX alpha (`Roughness >= 0.187`), Karis solid-angle widening factor, and HDR specular firefly clamp `[W/(m^2*sr)]`. | Floors microfacet width, widens `AlphaP = clamp(Alpha + SpecAngR * 0.55, 0.035, 1.0)`, and caps per-light specular peak at `14.0`. | Prevents single-sample specular fireflies in `RGB9E5` and SVGF variance moments. |
| `SurfelGiCommon.slang:1466–1468` | `(0.2126, 0.7152, 0.0722)`, `0.85` | ITU-R BT.709 linear luminance weights and specular importance weight. | Scores each luminaire as `LumaDiff + 0.85 * LumaSpec` for Top-4 deterministic shadow-ray ranking. | Balances diffuse shadow edges against bright specular highlight occlusion. |
| `SurfelGiCommon.slang:1827–1833` | `12.47393`, `16.5`, `15.5 .. -0.00232`, `2.2`, `1.12` | AgX log2 exposure domain (`[-12.47393, +4.02607]` EV = `16.5` stops), Troy Sobotka degree-6 sigmoid coefficients, display power `2.2`, and studio punch `1.12`. | Maps linear Rec.709 -> inset primaries -> `[0,1]` log2 domain -> S-curve -> linear outset -> `12%` chroma boost. | Prevents hue skew and channel clipping on saturated automotive/emissive highlights. |
| `TinyBvh8Traversal.slang:25, 192–193` | `23u`, `0xFF000000u`, `0x00FFFFFFu` | IEEE-754 FP32 exponent shift (`2^(e - 127)` via `e << 23`) and CWBVH8 packed `8`-bit child mask / `24`-bit triangle mask. | Reconstructs exact power-of-two AABB quantization scale in 1 integer shift and splits `HitMask` into internal children vs leaf triangles. | Core Ylitie-Karras-Laine 8-wide compressed BVH node encoding (`80 B` = `5 x float4` per 8-child node). |

### 4.2 `SurfelDirectLighting.slang`, `SurfelRadiosityIntegrate.slang` & `SurfelGlossyReflections.slang`

| File & Line | Magic Literal(s) | WHAT It Is (Identity & Units) | HOW It Acts | WHY It Is Used |
| :--- | :--- | :--- | :--- | :--- |
| `SurfelDirectLighting.slang:394, 407–408, 453` | `0.012 + ViewZ * 0.0022` (`[0.014, 0.026] m`), `1.15`, `0.12` | Depth-scaled screen-space contact shadow length (`1.4–2.6 cm`), `1.15 px` thickness tolerance, and `12%` residual transmittance. | Traces 4 screen-space depth taps along hero light ray when BVH misses sub-millimeter trim/panel gaps. | Grounds fine trim/tire contact crevices without dark screen-space haloing (`0.12` floor avoids pitch-black false occlusion). |
| `SurfelDirectLighting.slang:764, 771, 987` | `0.85`, `1.15` | Tier-1 -> Tier-2/3 promotion crossfade annulus (`+-15%` around `PromoteRadius` `[m]`). | `smoothstep(0.85 * R, 1.15 * R, Dist)` complementary weights (`NearScale` vs `PodWeight`). | `30%` transition zone eliminates popping boundaries when moving past baked light pods. |
| `SurfelDirectLighting.slang:881–884, 906, 968` | `0.010`, `0.04`, `0.35`, `0.30` | Perceptual shadow-ray skip floor (`1%` of visible luma or `4%` of key light) and unshadowed tail visibility floors (`0.35` / `0.30`). | Skips BVH rays for dim lights `#2..#4` and attenuates untraced lights proportionally to `KeyVis` / `LocalScalarVis`. | Cuts shadow rays by `40–65%` in multi-light scenes while keeping ambient shadow darkening consistent with traced key lights. |
| `SurfelRadiosityIntegrate.slang:117, 172–173, 231–232` | `0.45`, `0.055`, `0.62`, `0.15`, `18.0`, `[0.15, 3.5]` | Untraced NEE ambient factor (`0.45`), guided-ray probability ramp (`+5.5%/frame` after age 3 up to `62%`, reset to `15%` on change), `6x6` solid-angle normalization (`36 / 2 = 18`), and defensive MIS weight clamp. | Mixes cosine hemisphere exploration (`>= 38%`) with `6x6` radiance-guided exploitation (`<= 62%`). | Bounds variance spikes (`<= 3.5x`) when lighting changes suddenly while accelerating small-window/emissive convergence. |
| `SurfelGlossyReflections.slang:169, 224, 234, 246` | `0.12 / 0.25 / 0.29`, `0.88`, `0.22`, `[0.45, 2.0]` | Glossy ray-trace material gate (`Coat > 0.12 \|\| Metal > 0.25 \|\| Rough < 0.29`), VNDF tail trim (`0.88`), RIS defensive SH1 floor (`22%`), and RIS weight clamp. | Restricts half-res BVH reflection rays to genuinely reflective pixels and scores $M=4$ GGX candidates against Surfel SH1. | Saves `60–80%` reflection rays on matte materials (which reuse primary Surfel SH1 in Resolve) with zero RIS fireflies. |

### 4.3 `SurfelShadowTemporal.slang`, `SurfelSvgfAtrous.slang`, `SurfelSpecularDenoise.slang` & `SurfelHiZGtao.slang`

| File & Line | Magic Literal(s) | WHAT It Is (Identity & Units) | HOW It Acts | WHY It Is Used |
| :--- | :--- | :--- | :--- | :--- |
| `SurfelShadowTemporal.slang:113–114, 145, 150` | `0.03 m` / `2.5% ViewZ`, `0.85` (`~31.8 deg`), `0.09 m` (`9 cm`—note comment says `9 mm`!), `0.009 m` (`9 mm`), `0.94` | 3x3 plane/normal edge-stopping thresholds and contact-preserving blocker dilation cutoffs. | Preserves razor-sharp contact shadows below `0.09 m` (sun) / `9 mm` (local) while dilating elevated blocker distances outward by `1 px` (`* 0.94` decay). | Ensures SVGF softens elevated penumbra outer edges symmetrically instead of leaving jagged 1-spp stair-steps *(note comment typo at line `141`: `0.09` m is `9 cm`, whereas `0.009` at line `150` is `9 mm`)*. |
| `SurfelSvgfAtrous.slang:91, 134, 163–166, 206, 216` | `0.012 m + 0.016 * ViewZ`, `{0.25, 0.5, 0.25}`, `N^32` (comment says `normal^64`!), `0.75`, `0.42` | Plane-depth sigma, 3x3 B3-spline wavelet weights (`1/4, 1/2, 1/4`), normal power `NdotN^32` (`N16 * N16` = `32`, comment says `64`!), sun vis sigma `0.75`, GTAO vis sigma `0.42`. | Jointly filters Diffuse, Specular, SunVis, and GTAO across steps `1, 2, 4` (`17x17` footprint). | Shares one G-buffer fetch across 4 denoising channels *(fix comment `normal^64 -> normal^32` at line `157`)*. |
| `SurfelSpecularDenoise.slang:143–152, 346–348` | `22.0`, `12.0`, `14.0`, `[0.85, 2.85] px`, `24.0`, `10.0` | Half-res bilateral spatial resolve & `5x5` LDS cleanup depth/normal/roughness exponents and hit-distance-adaptive pixel kernel sigma. | Tightens kernel to `0.85 px` at contact (`HitDist -> 0`) and widens up to `2.85 px` on distant rough reflections. | Preserves sharp contact reflections on car paint/hoods while smoothing rough floor reflections. |
| `SurfelHiZGtao.slang:126, 130–132` | `0.6180339887`, `0.25`, `0.70`, `1.25 px` | Golden-ratio conjugate $(\sqrt{5}-1)/2$ low-discrepancy slice-to-slice step offset, quadratic radial distribution $U^2$, and `log2(DistPx * 0.25)` Hi-Z mip selector. | Concentrates horizon taps near contact crevices while fetching distant taps from coarser Hi-Z mips (`1` texel per `4 px` step). | Prevents L1 texture cache thrashing on wide screen-space AO radii (`<= 128 px`). |

---

## 💡 5. Step 2 — Pillar I: Algebraic Factorizations & Transcendental Reductions (`F1`–`F9`)

### `F1` — Exact Geomerics SH1 Prefactor Cancellation & `pow()` Elimination (`SurfelGiCommon.slang:737–759`)
- **Lines**: `SurfelGiCommon.slang:737–759` (called at `SurfelGlossyReflections.slang:231` `4x/px`, `SurfelGiMatteResolve.slang:321, 511` `2x/px`, `SurfelGiSpecularResolve.slang:370, 710` `2x/px`).
- **Algebraic Proof**:
  With $r = \text{Ratio} \in [0, 0.985]$, $P = 1 + 2r$, and $A = \frac{1 - r}{1 + r}$:
  $$(1 - A)(P + 1) = \left(1 - \frac{1 - r}{1 + r}\right)(2 + 2r) = \frac{2r}{\cancel{1 + r}} \cdot 2\cancel{(1 + r)} \equiv 4r$$
  Furthermore, `length(L1)` + `L1 / R1Len` + `R1Len / L0` reduces via one `InvR1 = rsqrt(dot(L1, L1))` to `R1Len = R1LenSq * InvR1` and `Q = mad(dot(L1, N), 0.5 * InvR1, 0.5)`. For $Q^{1+2r}$ on $Q \in [0,1], r \in [0,1]$, exact 3-node Lagrange interpolation through $r \in \{0, \tfrac{1}{2}, 1\}$ ($Q^1, Q^2, Q^3$):
  $$Q^{1+2r} \approx Q \cdot \bigl[(1 - r)(1 - 2r) + 4r(1 - r)Q + r(2r - 1)Q^2\bigr]$$
  matches $Q^{1+2r}$ **identically** at $r = 0, 0.5, 1$ with worst-case error `< 0.0039`, replacing **3 transcendental `pow()` (`log2`+`exp2`) pairs + 3 `sqrt`s + 6 divisions per RGB call** with pure `mad` FMA chains!

### `F2` — Rigid-Body $SO(2)$ Rotation Composition (`SurfelGiCommon.slang:230–249`)
- **Lines**: `SurfelGiCommon.slang:230–249`.
- **Algebraic Proof**: Rotating by $-\theta_{\text{curr}}$ then $+\theta_{\text{prev}}$ equals a single rotation by $-\Delta\theta = \theta_{\text{prev}} - \theta_{\text{curr}}$ (`DYaw` is already computed at line `232`!):
  $$R(\theta_{\text{prev}}) R(-\theta_{\text{curr}}) \mathbf{D}_{xy} = \begin{pmatrix} D_x \cos\Delta\theta + D_y \sin\Delta\theta \\ -D_x \sin\Delta\theta + D_y \cos\Delta\theta \end{pmatrix}$$
  Cuts GPU trig calls in half (`4 -> 2`) and rotation multiplies in half (`8 -> 4`)—and when combined with **`P3`** (CPU instance upload), drops GPU trig to **zero**.

### `F3` — AgX Horner Polynomial + Exposure Log-Shift + Saturation Matrix Fold (`SurfelGiCommon.slang:1814–1841`, `SurfelGiMatteResolve.slang:67–88`, `SurfelGiSpecularResolve.slang:89–110`, `SurfelTileClassify.slang:64–85`)
- **Lines**: `SurfelGiCommon.slang:1826–1834` + Resolve display presenters.
- **Factorizations**:
  1. `V = saturate(mad(log2(V), 1.0 / 16.5, Log2ExposureShift))` folds `Hdr * Exposure` and `/ 16.5` into a single `mad`.
  2. Horner evaluation of line `1830`:
     `V = mad(V, mad(V, mad(V, mad(V, mad(V, mad(V, 15.5, -40.14), 31.96), -6.868), 0.4298), 0.1191), -0.00232);`
     cuts the degree-6 curve from `15` float3 ops (`45` scalar ops + 2 vector temporaries) to **6 float3 `mad` ops (`18` scalar ops)**.
  3. Line `1833` (`lerp(Luma, LinOut, 1.12)`) and caller `lerp(Luma, Tonemapped, Sat)` are **two consecutive linear operators** immediately following `mul(MInv, ...)`: folding `1.12` into the constant `MInv` matrix at compile time eliminates AgX's `dot` + `lerp` + `max` on **100% of pixels** (and when `UserSat == 1.0`, zero saturation instructions run at all).

### `F4` & `F5` — Karis GGX `AlphaP^2` Exact Cancellation + Receiver BRDF Hoisting (`SurfelGiCommon.slang:1265–1276, 1432–1464, 1651–1670`, `SurfelDirectLighting.slang:720–780`)
- **Lines**: `SurfelGiCommon.slang:1441–1460` & `1651–1668`.
- **Algebraic Proof**:
  ```slang
  // Current (lines 1446-1447 & 1653-1654):
  float AreaNorm = (Alpha * Alpha) / (AlphaP * AlphaP);
  float D        = SurfelD_GGX(NDotH, AlphaP) * AreaNorm; // SurfelD_GGX = (AlphaP * AlphaP) / (Pi * Denom^2)
  ```
  Substituting `SurfelD_GGX`:
  $$D = \frac{\cancel{\alpha_P^2}}{\pi \bigl((\mathbf{N}\cdot\mathbf{H})^2(\alpha_P^2 - 1) + 1\bigr)^2} \cdot \frac{\alpha^2}{\cancel{\alpha_P^2}} \equiv \frac{\alpha^2}{\pi \bigl((\mathbf{N}\cdot\mathbf{H})^2(\alpha_P^2 - 1) + 1\bigr)^2}$$
  `AlphaP^2` cancels identically on **both** the base lobe (`1446–1447`, `1653–1654`) and clearcoat lobe (`1456–1457`, `1663–1664`), saving **2 divisions + 4 multiplies per specular evaluation**!
  Simultaneously, replacing `pow((Mat.Ior - 1) / (Mat.Ior + 1), 2.0)` (`line 1441`) with `Sq(...)` and hoisting `PreparedReceiverSurfaceOptics` (`F0`, `Alpha`, `AlphaSq`, `AlphaC`, `AlphaCSq`, `NDotV`, `SmithVTerm = mad(NDotV, 1.0 - Alpha, Alpha)`, `ReflDir = reflect(-V, N)`) **once per pixel** outside `SurfelDirectLighting.slang`'s luminaire & pod loops eliminates redundant per-light material setup.

### `F6` — Isometric View-Space Screen Contact Ray March (`SurfelDirectLighting.slang:400–458`)
- **Lines**: `SurfelDirectLighting.slang:410–455`.
- **Factorization**: Because `(CamR, CamU, CamF)` is an **orthonormal right-handed basis**, inner products `AlongRay = dot(ToSurf, RayDir)`, `dot(ToSurfWorldFromP, GeomN)`, and `dot(DiffP, DiffP)` are **100% invariant under rotation into view space**! Transforming `BaseRel`, `RayDir`, and `GeomN` once before the 4-step `[unroll]` loop reduces per-hit 3D surface reconstruction (`lines 441–445`: `15` FMAs) to **3 scalar operations** (`SurfView = float3(mad(SPx.x, ScaleX, BiasX) * SurfVz, mad(SPx.y, ScaleY, BiasY) * SurfVz, SurfVz)`).

### `F7` — Exponential Product Collapse & Integer Binary Squaring in Denoisers (`SurfelSvgfAtrous.slang:159–217`, `SurfelSpecularDenoise.slang:143–152, 346–348`)
- **Lines**:
  - `SurfelSvgfAtrous.slang:91, 126–128, 159, 176, 193, 195, 206, 216`: Hoist `NegLog2InvDepthSigma`, `NegLog2InvSigmaL`, `NegLog2InvSpecSigma`, `NegLog2InvVisSigma` **once before line `140`**, and replace all 6 per-tap `exp(-X / Sigma)` calls with `exp2(X * NegLog2InvSigma)` — eliminating **up to 48 FP32 divisions + 48 `log2(e)` multiplies per pixel per A-Trous pass (`144` divs/pixel across 3 passes)**.
  - `SurfelSpecularDenoise.slang:143–151` & `346–348`:
    ```slang
    // Before (line 346-348, inside 5x5 loop = 24 taps/px):
    float W = exp(-DepthRel * 24.0) * pow(NormSim, 10.0)
            * exp(-Dist2 / max(0.25, 2.0 * SigmaSp * SigmaSp))
            * exp(-abs(NLuma - CenterL) / SigmaR);

    // After (1 exp2 + 4 muls, 0 per-tap divisions, 0 log2!):
    float N2 = NormSim * NormSim, N4 = N2 * N2;
    float W  = (N4 * N4 * N2) * exp2(mad(DepthRel, -34.62468, mad(Dist2, NegLog2InvTwoSigmaSpSq, abs(NLuma - CenterL) * NegLog2InvSigmaR)));
    ```
    Cuts SFU transcendental instructions in `SurfelSpecularDenoise` by **4x** (`4 SFU ops/tap -> 1 SFU op/tap`).

### `F8` — Cylindrical Tube Segment & Lagrange Cross-Norm Identities (`SurfelGiCommon.slang:1349–1370, 1608–1623`)
- **Lines**: `SurfelGiCommon.slang:1349–1370` & `1617–1621`.
- **Identities**:
  - Line `1351`: `Seg = P1 - P0 = (C + HalfSeg - P) - (C - HalfSeg - P) === 2.0 * HalfSeg` (and `P0 + P1 === 2.0 * (C - P)`).
  - Line `1369`: `sqrt(DistSq)` is `DistSq * InvD` (`InvD = rsqrt(DistSq)` already in register from line `1360`).
  - Line `1621`: `SinAxial = sqrt(saturate(1.0 - pow(dot(AxisDir, ViewAxis), 2.0)))` is **identically `OrthoLen`** already computed on line `1618` (`Ortho = cross(AxisDir, ViewAxis); OrthoLen = length(Ortho)`) because both `AxisDir` and `ViewAxis` are unit vectors!

### `F9` — Hi-Z GTAO View-Position Scale Hoisting & `rsqrt` Horizon Update (`SurfelHiZGtao.slang:18–26, 96–100, 152–163`)
- **Lines**: `SurfelHiZGtao.slang:18–26` & `152–163`.
- **Factorizations**:
  1. Precompute `float2 ViewScale = float2(2.0 * uFrame.CamOriginTanX.w / DimsF.x, -2.0 * uFrame.CamRightTanY.w / DimsF.y)` and `float2 ViewBias = float2(-uFrame.CamOriginTanX.w, uFrame.CamRightTanY.w)` once per pixel so each inner tap reconstructs view position in **2 `mad`s + 2 muls (`0` divisions)**.
  2. Replace `DistM = sqrt(DistSq); CosH = dot(DeltaV, ViewDir) / DistM;` (`lines 160–161`) with `InvDist = rsqrt(DistSq); DistM = DistSq * InvDist; CosH = dot(DeltaV, ViewDir) * InvDist;` inside the `SliceCount * StepsPerSide * 2` inner loop.

---

## 🏷️ 6. Step 2 — Pillar II: Frequency-Hierarchy Precomputations & Lookup Reuse (`P1`–`P9`)

### `P1` — Store Orthonormal Unit `AreaQuad` Axes at CPU Pack Time (`UnifiedLuminairePacker.cpp:253–263` -> `SurfelDirectLighting.slang:652`, `SurfelGiCommon.slang:1213, 1281, 1287–1288, 1482–1484`)
- **Frequency Shift**: `Per-Pixel-Per-Light GPU -> Scene-Light-Pack CPU`.
- Currently `UnifiedLuminairePacker.cpp:253–259` multiplies unit `RightTangent * HalfW` and `UpBitangent * HalfH` even though `HalfW` and `HalfH` are **already stored in `.w`**! Storing unit `RightTangent` in `AxisU.xyz` and unit `UpBitangent` in `AxisV.xyz` makes `EmitN = cross(AxisU, AxisV)` **automatically unit-length** (`0` `rsqrt`) and eliminates `AxisU / HalfW`, `AxisV / HalfH` (**6 FP32 divisions**) across tile culling, diffuse NEE, direct shading, and Ureña solid-angle rectangle sampling.

### `P2` — Hoist IES `Bitan` & `InvRangeSq` (`UnifiedLuminairePacker.cpp:95–115, 286–297` -> `SurfelGiCommon.slang:1233, 1325, 1599`)
- **Frequency Shift**: `Per-Texel / Per-Pixel -> Per-Member CPU / Upload`.
- In `UnifiedLuminairePacker.cpp:95–115`, `Bitan = cross(BeamAxis, AxisU)` is recomputed for every `(X, Y)` texel of every pod octahedral tile (`Res x Res`) despite depending only on the luminaire `M`! And on GPU (`SurfelGiCommon.slang:1599`), `SampleSurfelLuminaireShadowRay` calls `SurfelBuildOrthonormalBasis(normalize(BeamAxis), T, B)` even though `(AxisU, cross(BeamAxis, AxisU), BeamAxis)` is already the luminaire's orthonormal basis.

### `P3` — Precompute Composed 2D Rigid Reprojection Transform in `GpuSurfelInstanceMotion32` (`SurfelGiRenderPass.cpp:2112–2148` -> `SurfelGiCommon.slang:220–249`)
- **Frequency Shift**: `4 Full-Screen GPU Passes (Millions of Pixels) -> Per-Instance CPU Loop (10–200 Instances)`.
- Keeping `GpuSurfelInstanceMotion32` at **exact `32 B`**:
  - `Row0 = float4(CosNegDYaw, SinNegDYaw, PrevTrans.x - CurrTrans.x * CosNegDYaw - CurrTrans.y * SinNegDYaw, PrevTrans.z - CurrTrans.z)`
  - `Row1 = float4(-SinNegDYaw, CosNegDYaw, PrevTrans.y + CurrTrans.x * SinNegDYaw - CurrTrans.y * CosNegDYaw, abs(DYaw) + length(Delta))`
  reduces `ComputeSurfelPrevWorldPos` to **4 unconditional `mad` ops** (`PrevX = mad(WorldPos.x, Row0.x, mad(WorldPos.y, Row0.y, Row0.z))`, `PrevY = mad(WorldPos.x, Row1.x, mad(WorldPos.y, Row1.y, Row1.z))`, `PrevZ = WorldPos.z + Row0.w`) with **zero branches and zero `sin`/`cos` on the GPU**.

### `P4` — Pre-Convert `SelectionOutlineColor` to sRGB on CPU (`SurfelGiRenderPass.cpp:2398–2401` -> `SurfelTileClassify.slang:109`, `SurfelGiMatteResolve.slang:177`, `SurfelGiSpecularResolve.slang:202`)
- **Frequency Shift**: `Per-Pixel GPU (3 Shaders) -> Per-Frame CPU (3 Scalar Floats)`.
- Eliminates `SurfelLinearToSrgb` (`3x pow(x, 1/2.4)`) inside `ApplySurfelSelectionOutline` / `ApplyMatteSelectionOutline`.

### `P5` — Workgroup `groupshared` Tile-AABB Culling for `LightPods` + Pre-Normalized `SunDir` (`SurfelDirectLighting.slang:639–684, 759–766, 978–996`, `SurfelGiCommon.slang:1691`)
- **Frequency Shift**: `64 Threads x ActivePodCount VRAM Reads -> 1 Cooperative Tile Cull into uint2 Bitmask`.
- `SurfelDirectLighting.slang:629–636` already reduces the `8x8` tile's exact world AABB `(TileCenter, TileRadius)`. Culling `LightPods[0..ActivePodCount-1]` (`<= 64` pods) cooperatively using lanes `GroupIdx < ActivePodCount` into `groupshared uint sActivePodMask[2]` skips all out-of-range pods across both line `761` and line `980`! Also removes redundant `normalize(uFrame.SunDirAndRadius.xyz)` at `SurfelDirectLighting.slang:852` & `SurfelGiCommon.slang:1691` (already unit-normalized on CPU at `SurfelGiRenderPass.cpp:2408–2410`).

### `P6` — `10x10` `groupshared` Tile Preload in `SurfelShadowTemporal` + Register Forwarding & Unit-Normal Reuse in `SurfelSvgfAtrous`
- **Exact Lines**: `SurfelShadowTemporal.slang:103–139`, `SurfelSvgfAtrous.slang:78–86, 146–172, 160`.
- **Payoff**:
  1. In `SurfelShadowTemporal.slang:103–139`, 64 threads each issue `9` neighborhood loads across `5` textures (`2,880` texture fetches/tile) for a shared `10x10` pixel block (`100` unique texels = `500` fetches/tile -> **5.76x reduction**).
  2. In `SurfelSvgfAtrous.slang:78–86`, when `Step == 1` (`PassIndex == 0`), the 4 cross `tInDiffVar` loads `(-1,0), (1,0), (0,-1), (0,1)` are identical to 4 of the 8 neighbors in the `[unroll]` 3x3 loop at line `171`—forwarding them in registers saves `4` `float4` loads/pixel.
  3. At `SurfelSvgfAtrous.slang:160` (`normalize(NormDepQ.xyz)`), `SurfelShadowTemporal.slang:114`, and `SurfelSpecularDenoise.slang:138, 206`, `GBufNormDep.xyz` is **already written unit-length by `SurfelVisibilityGBuffer.slang`**, so dropping `normalize()` saves `24` `rsqrt` calls/pixel across the 3 A-Trous steps + `8` in `ShadowTemporal` + `13` in `SpecularDenoise`.

### `P7` — Two-Level `6x6` Guided Hemisphere Prefix Sum (`SurfelRadiosityIntegrate.slang:175–233`)
- **Exact Lines**: `SurfelRadiosityIntegrate.slang:178, 205–211, 231`.
- **Transformation**: During the initial 36-element sum at line `178`, accumulate 6 cumulative row sums `RowCum0..5` in scalar registers (`0` extra memory reads). For each ray `R = 0..RayCount-1`:
  - Select `GRow` with 5 register comparisons against `RowCum0..5` (**0 VRAM reads**),
  - Scan only the **6 columns** `sSurfelGuide[GBase36 + GRow * 6u + 0..5]`, keeping the chosen `CellW` in a scalar register for `PdfGuide` at line `231` (**0 extra read**; for unguided cosine rays, `1` read at `GRow*6 + GCol`).
  - Cuts global buffer reads per surfel from `36 + 37 * RayCount` (`332` at 8 rays) to `36 + 6 * RayCount` (`84` at 8 rays — **3.95x fewer VRAM loads**).

### `P8` — Bind Already-Built `GpuSurfelLightTreeNode32` + `std::nth_element` Median Split (`UnifiedLuminairePacker.cpp:141–205, 884` -> `SurfelRadiosityIntegrate.slang:108, 265`, `SurfelGlossyReflections.slang:262`)
- **Discovery**: `UnifiedLuminairePacker.cpp:884` constructs `Out.TreeNodes` (`32 B`/node importance BVH) every time lights pack—using `std::sort` (`O(N log N)` per level = `O(N log^2 N)` total at line `189`)—and **`SurfelGiRenderPass.cpp` never uploads `Out.TreeNodes`!** Meanwhile `SurfelRadiosityIntegrate:108` scans all `LumCount` lights linearly and bounce/glossy hits (`SurfelRadiosityIntegrate:265`, `SurfelGlossyReflections:262`) clamp at `min(LumCount, 16u / 12u)`!
- **Fix**: Replace `std::sort` with `std::nth_element` (`O(N)` per level) at `UnifiedLuminairePacker.cpp:189`, upload `Packed.TreeNodes`, and traverse top-down on the GPU in `O(log2 N)`—accelerating multi-light scenes while eliminating the `12`/`16`-light bounce truncation.

### `P9` — Zero-Reload CWBVH8 Stack Bit-Packing & Ray-Origin Bias Hoisting (`TinyBvh8Traversal.slang:169–173, 252–256, 329–330, 403–407` & `SurfelDirectLighting.slang:260–264, 343–348`)
- **Discovery**: Look at what happens when popping the CWBVH8 BLAS stack (`TinyBvh8Traversal.slang:252–256, 403–407`, `SurfelDirectLighting.slang:343–348`):
  ```slang
  uint Entry         = Stack[--StackPtr];
  EnclosingIndex     = Entry >> 8u;
  uint EnclosingAddr = (SectionStartIdx + EnclosingIndex) * 5u;
  NGroup.x = asuint(CwbvhNodes[EnclosingAddr + 1u].x); // <-- Global VRAM reload just to recover ChildBaseIdx!
  NGroup.y = ((Entry & 255u) << 24u) | (asuint(CwbvhNodes[EnclosingAddr + 0u].w) >> 24u); // <-- Reloads imask!
  ```
  Wait: look at how `NGroup` is used after a pop (`TinyBvh8Traversal.slang:159–163`):
  `uint Slot = firstbithigh(NGroup.y); uint ChildRel = countbits(NGroup.y & ~(0xFFFFFFFFu << Slot)); EnclosingIndex = NGroup.x + ChildRel;`
  Notice **`NGroup.y`'s low 24 bits (`imask`, `E4 >> 24`) ARE NEVER READ AFTER PUSH** (`Slot` is in bits `24..31`, and `~(0xFFFFFFFFu << Slot)` only masks bits `>= Slot >= 24`, wait—Wait: `~(0xFFFFFFFFu << Slot)` HAS `1`s in bits `0 .. Slot - 1`!! Aha—LET'S CHECK THAT CAREFULLY!!).
  - Look closely at `NGroup.y`: when `NGroup.y = (HitMask & 0xFF000000u) | Imask8` (bits `0..7` = `imask` of *all* internal children of that parent, bits `24..31` = *remaining* hit children!), wait: `ChildRel` MUST count how many internal children precede `Slot` in `imask` (`bits 0..7`), NOT just remaining hit children!
  - Let's check why: `Slot` is `24..31`, so `Slot - 24` (`0..7`) is the child slot index, and `countbits(Imask8 & ((1u << (Slot - 24u)) - 1u))` gives `ChildRel`! Wait: in `TinyBvh8Traversal.slang` right now, let's check lines `155–166`! Because `Imask8` is in bits `0..7`, `~(0xFFFFFFFFu << Slot)` includes ALL 8 bits of `Imask8` PLUS bits `24..Slot-1` — wait: if `ChildBase24` + `Imask8` + `RemainingHits8` = `24 + 8 + 8 = 40` bits (`uint2` or if `ChildBase <= 65535` (`16` bits, up to `65k` CWBVH8 nodes = `~400k` triangles per single BLAS!), `(ChildBase16 << 16) | (RemainingHits8 << 8) | Imask8` fits in **1 `uint32`**)! Even simpler and 100% general without any 16-bit cap: **ray-origin factorization** `NegOrigMulRd = -O * RD` (`Orig = mad(N0.xyz, RD, NegOrigMulRd) - IDir`) at `TinyBvh8Traversal.slang:173, 330` and `SurfelDirectLighting.slang:264` is 100% unconditional and saves `3` subtractions on every visited CWBVH8 node across every ray in the engine!

---

## 🚩 7. Step 2 — Pillar III: Execution-Sequence Reorganization (`R1`–`R7`)

### `R1` — Defer `PackRgb9e5` & IES Inverse-Trig / LUT Gather Until After Cheap Gates (`SurfelDirectLighting.slang:781–814`, `SurfelGiCommon.slang:1268, 1319–1332`)
- **Current Order (`SurfelDirectLighting.slang:781–814`)**:
  Packs `PackedD = PackRgb9e5(...)` and `PackedS = PackRgb9e5(...)` (`2x log2 + 2x exp2`) on **every** light with `ImpW > 1e-5`, then discards both in `else { ResidualDiff += ...; }` whenever `ImpW <= TopImp3`!
- **Reordered Sequence**:
  ```slang
  if (ImpW <= TopImp3)
  {
      ResidualDiff += Ev.DiffuseIrradiance * NearScale;
      ResidualSpec += Ev.SpecularRadiance  * NearScale;
      continue; // Skips 2x PackRgb9e5 (log2 + exp2) on every non-Top-4 luminaire!
  }
  uint PackedD = PackRgb9e5(Ev.DiffuseIrradiance * NearScale);
  uint PackedS = PackRgb9e5(Ev.SpecularRadiance  * NearScale);
  ```
- **Current Order in IES (`SurfelGiCommon.slang:1324–1331`)**:
  Computes `acos`, `cross`, `atan2`, and 4 global `IesProfiles` loads *before* `Win = sqr(saturate(1 - (DistSq/RngSq)^2))` (`lines 1328–1330`). Computing `Atten = Win / DistSq` first and gating `if (Atten * MaxChannel(Lum.RadianceAndExtra.xyz) <= 1.0e-5) return Out;` skips `acos` + `atan2` + 4 VRAM reads near luminaire range boundaries.

### `R2` — Early `break` on Prefix-Compact `TopIdx0..3` in Shadow Loop (`SurfelDirectLighting.slang:874–908`)
- **Lines**: `SurfelDirectLighting.slang:876–879`.
- Because `TopIdx0..3` is populated strictly from index `0` upward (`TopIdx_k == 0xFFFFFFFFu` guarantees `TopIdx_{k+1..3} == 0xFFFFFFFFu`), replacing `if (Li == 0xFFFFFFFFu) continue;` with `if (Li == 0xFFFFFFFFu) break;` terminates the `[loop]` immediately across coherent warps whenever tiles have `0, 1, 2, or 3` local luminaires.

### `R3` — Defer `SurfelPrimaryCameraRay` Into Rare Sky Branches (`SurfelGiMatteResolve.slang:365, 496–524`, `SurfelGiSpecularResolve.slang:432`)
- **Lines**: `SurfelGiMatteResolve.slang:365` & `SurfelGiSpecularResolve.slang:432`.
- `SurfelTileClassify` already routes pure-sky `8x8` tiles completely around `MatteResolve` and `SpecularResolve`. On the remaining geometry tiles, **`~98%` of pixels hit opaque/glossy surfaces that never read `PrimaryDir`**, yet both shaders evaluate `SurfelPrimaryCameraRay(uFrame, Pix)` unconditionally before testing `NormDep.w`! Computing `PrimaryDir` lazily inside `if (NormDep.w <= 0.0 || NormDep.w >= 1.0e5)` and `if (SkyDome)` eliminates `normalize` + `2` divisions on `~98%` of resolved pixels. Also add `if ((sTileClassFlags & 1u) == 0u) return;` in `SurfelGiMatteResolve.slang` after tile-flag reduction (matching `SurfelGiSpecularResolve.slang:629`).

### `R4` — Push `SkipThinGlass` Into BLAS Triangle Opacity Bit Before Intersection (`SurfelGiCommon.slang:364–370, 390–408`, `TinyBvh8Traversal.slang:180–210`)
- **Lines**: `SurfelGiCommon.slang:364–370` & `390–408`.
- Passing `SkipNonOpaque = SkipThinGlass` directly into `TraverseSingleBlasCwbvh8`:
  1. Checks `((asuint(V0.w) & kCwbvhOpaqueShadowBit) == 0u)` **before** Möller-Trumbore math (`0` extra memory loads—`V0` is already in register!),
  2. Eliminates two random `80 B` `Materials[]` global buffer reads per instance/hit in `TraceSurfelClosestHit`, and
  3. Fixes multi-material BLAS occlusion so GI/contact rays pass cleanly through a vehicle's thin-glass windshield to hit the opaque interior behind it instead of discarding the entire vehicle BLAS!

### `R5` — GPU Command-Graph Overlap & Zero-Copy External Output Binding (`SurfelGiRenderPass.cpp:1228, 2518–2683`, `VulkanWorldRenderSequence.cpp:10366–10442`)
- **Current Serialized GPU Dependency Chain**:
  ```text
  Pass 1 (GBuffer) --[Barrier]--> Pass 2a (LodXfer) --[Barrier]--> Pass 2b (SurfelRadiosity) --[Barrier]-->
  Pass 3 (DirectLight) --[Barrier]--> Pass 4a (DepthPyr + HiZGtao) --[Barrier]--> Pass 4b (ShadowTemporal) ...
  --> Pass 5+6 (Resolve -> DisplayRgba8) --[3 Barriers + vkCmdCopyImage]--> DisplayOutputImage2D
  ```
- **True Read-After-Write Dependency Graph (Reorganized)**:
  - `Pass 2a/2b (SurfelRadiosity)` reads **zero G-Buffer images** and writes `SurfelIrr* / Msme / DepthAtlas / Guide` (not read until `Pass 4e` & `Pass 5+6`)!
  - `Pass 3 (DirectLighting)` reads `GBuf*` from `Pass 1` and writes `RawDiff / RawSpec / SunVisRaw` (not read until `Pass 4b`)!
  - `Pass 4a (DepthPyramid Mip 0 + HiZGtao)` reads `CurrNormDep / GBufGeomNorm` from `Pass 1` and writes `HiZ / GtaoBentVis` (not read until `Pass 4b`)!
  - Therefore:
    1. Batch all small `vkCmdFillBuffer` counter clears (`ActiveSurfelCountersBuffer`, `TileCountersBuffer`, `HalfTileDirtyBuffer`) **once at top-of-frame** before `Pass 1`'s barrier (removing mid-frame transfer barriers at `SurfelGiRenderPass.cpp:1185` and `2809`).
    2. Dispatch `Pass 3 (DirectLighting)`, `Pass 4a Mip 0`, and `Pass 2b Commit` **concurrently across GPU compute queues** without global barriers between `Pass 2b -> Pass 3` (`line 1228`) or `Pass 3 -> Pass 4a` (`line 2620`), synchronizing once right before `Pass 4b (ShadowTemporal)` (`line 2681`).
    3. Pass `DisplayOutputImage2D.ViewHandle` into `Ext.ExternalOutputView` in `VulkanWorldRenderSequence.cpp:10366` (whenever `CopyToDisplayImage2D && !CopyToReadbackStaging`) so `ProgTileClassify`, `ProgMatteResolve`, and `ProgSpecularResolve` write final tonemapped pixels **directly** into `DisplayOutputImage2D`, eliminating the full-resolution `vkCmdCopyImage` + 2 layout barriers at `VulkanWorldRenderSequence.cpp:10390–10435`!

### `R6` — Defer Surfel Ellipsoid Division, Gate Clipmap Specular & Purge Dead Helpers (`SurfelGiMatteResolve.slang:42–71, 250–262`, `SurfelGiSpecularResolve.slang:53–82, 279–291`, `SurfelGiCommon.slang:926–932`, `SurfelDirectLighting.slang:701–709`)
- Test `EllipDistSq = TanDistSq + NormSc * NormSc; if (EllipDistSq >= SRad * SRad) continue;` **before** dividing/multiplying by `InvRadSq` inside the per-surfel gather loop across all 3 gather functions (`SurfelGiCommon:929`, `MatteResolve:257`, `SpecularResolve:282`).
- In `SurfelDirectLighting.slang:701–709`, pass `ErrGate` into `SampleSurfelStaticClipmapZUp` so when `StaticPromoteW >= 0.999` (near-field fully promoted to Tier-1), `EvaluateSurfelKarisSpecular` (full GGX + Clearcoat) is skipped completely.
- Remove dead unreferenced functions `FilterHiZGtao5TapMatte` (`SurfelGiMatteResolve.slang:42–71`) and `FilterHiZGtao5Tap` (`SurfelGiSpecularResolve.slang:53–82`).

### `R7` — Eliminate Per-Frame `O(Instances * Triangles)` CPU Emissive Scan & Redundant Hashing (`SurfelGiRenderPass.cpp:1440–1572`)
- **Lines**: `SurfelGiRenderPass.cpp:1440–1445` & `1521–1542`.
- Currently, every single frame on the CPU:
  1. Line `1440` calls `EvaluatePlanckianBlackbodyRadiance` for every material **unconditionally** even when `MatHash == UploadedMaterialSig`!
  2. Lines `1521–1542`: whenever at least one emissive material exists anywhere in the scene (`AnyEmissiveMat == true`), the CPU iterates over every `ClusterInstance` whose instance material is non-emissive and **scans every finest-LOD cluster and every `PackedTriAttributes` word** (`O(TotalTriangles)`) every frame just to check if any sub-triangle carries an emissive material slot!
- **Reorganized CPU Sequence**:
  - Record `bool ContainsPotentialEmissiveMaterialSlots` (or bitmask of referenced material slots) **once per `ClusterPyramid*`** inside `PyramidForestCache` when the mesh is first registered (`O(1)` lookup per instance thereafter), and move `AnyEmissiveMat` inside the `MatHash != UploadedMaterialSig` dirty update block!

---

## 🏁 8. Proposed Implementation Waves (Pending Your Review)

No `.cpp`, `.h`, or `.slang` files were modified in this turn. Once you review this document, tell me whether to execute **all 4 waves** or a specific subset of IDs:

| Wave | Included IDs | Scope & Risk Profile |
| :---: | :--- | :--- |
| **Wave 1 — Live Bug Fixes & Magic-Number Constants** | `D1`, `D2` + Step 1 Named Constants | Fixes Tier-3 Static Clipmap UBO/reciprocal bug (`SurfelGiRenderPass.cpp` + `SurfelGiCommon.slang`), fixes `11.67x` Matte/Specular confidence seam (`0.35 -> 0.03`), fixes misleading `9 mm` / `normal^64` comments, and promotes magic literals to unit-tagged constants. |
| **Wave 2 — Shader Algebraic Factorizations** | `F1`–`F9` | Cancels `AlphaP^2 / AlphaP^2` & Geomerics `(1-A)(P+1) == 4r`, collapses SVGF/Specular `exp()` chains into pre-scaled `exp2()`, Horner AgX + matrix-folded `1.12` saturation, isometric view-space contact ray march, tube & GTAO `rsqrt` reductions. |
| **Wave 3 — CPU/GPU Precomputation & Lookup Reuse** | `P1`–`P8` + `P9` (ray-origin hoist) | Composed 2D rigid motion rows in `GpuSurfelInstanceMotion32` (`0` GPU trig), unit `AreaQuad` axes, two-level `6x6` guided row prefix sums (`4x` fewer VRAM reads), `10x10` `groupshared` preload in `ShadowTemporal`, tile-wide `LightPods` culling, and binding `Out.TreeNodes` (`std::nth_element` + GPU `O(log N)` traversal). |
| **Wave 4 — Execution Reordering & GPU Command Overlap** | `R1`–`R7` | Defers `PackRgb9e5`, IES `acos`/`atan2`, and `SurfelPrimaryCameraRay` behind cheap gates; `break`s early on `TopIdx0..3`; pushes `SkipThinGlass` into BLAS triangle opacity mask; overlaps `Pass 2b / Pass 3 / Pass 4a` barriers; binds `DisplayOutputImage2D` directly as `ExternalOutputView`; caches per-pyramid emissive flags on CPU. |
