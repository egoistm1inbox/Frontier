# GPU Texture Paint, Bake Resolution Cap Lift & HTML UI / Dynamic Material Restore Plan

> **Status**: ⏸️ **Approved Subject to Phase 0 Prerequisite (`2026-12-04`) — all 4 decisions confirmed by user (§7), but user directed that `UnifiedViewportWorkspaceLayerPlan.md` (`U1..U6`: ONE shared 3D viewport, Sketcher/UV on shared scene geometry in MatCap with PBR toggle, Outliner Workspace Layers + revision-safe Surfel GI) ships BEFORE C1. Zero code changes made in planning.**
>
> **Phase 0 Re-Scope Override**: (1) **Track A** no longer builds `PaintSpecimenShadeCompute.slang` — the **unified world render sequence** (`OpenPbrDirect` / `SurfelGi` / `MatCap`) is the 3D preview, and `GpuPaintLayerRasterizer` + `PaintDabSplatCompute` attach per **scene entity in the active Paint layer** (never a standalone teapot scene); (2) **Track B** bakes low/high surfaces from **active Bake layer entities** (`GeometryEntitySlot` / linked high-detail B-rep layer); (3) **Track C** edits live entity materials in the **active Material layer** inside the single shared viewport, C4's GI/Path-Tracer toggles switch the shared `WorldRenderEngine`, and basic SceneWorld dynamic attachment lands earlier in **U4**.
> **Base Branch**: `arena/5d16e540-frontier` @ `e214411` (Shared Viewport Shell & ToolDeck plan **M1–M8 complete**: `ToolDeckDirectiveValidation` **329 tools = 296 Verified + 33 honest Gated + 0 Noop**, exit 0).
> **HTML Reference Pin**: `unassignedinbox/Frontier` @ `1828eae92c`, `Experimental/TextureStudio/` (`Engine/{GpuPaintEngine,TexturePaintEngine,WebGpuCompute,GpuBakeEngine}.js`, `Engine/Materials/{animatedVfxCatalog,animatedVfxKernels,FieldSpecification,FieldProjection}.js`, `Workspaces/{TexturePaintWorkspace,BakingWorkspace,MaterialWorkspace}.js`, `TextureStudioValidation.mjs`). Secondary editor chrome reference: `eosclient0001-rgb/Frontier` `arena/d929ef36-frontier` @ `2fd4c624` (`Experimental/ProjectZeroEditor/`, see `ExperimentalEditorUiPortPlan.md`).
> **Vocabulary Compliance**: Every **new** proposed identifier, file, and directory below obeys `Documentation/BannedWordsVocabulary.md` (`map`, `cache`, `config`, `mesh`, `menu`, `frame`, `state`, `value`, `flag`, `stage`, `pass`, `pipeline`, `studio`, `recipe`, `snapshot`, `data`, `node`, `card`, `badge`, `bridge`, `commit`, `compose`/`composite`, `kernel`, `graph`, `and` inside filenames/identifiers, and `Is*`/`Has*`/`Can*` prefixes are never used in new names). Existing repo identifiers are quoted verbatim only to cite exact audit locations.

---

## 1. Truthful Audit: What the UI Claims vs. What C++ Actually Executes

**Crucial lesson from M8**: the 329-directive census proves that every ToolDeck directive mutates *CPU session state* deterministically and honestly gates unavailable commands. It does **not** prove that the GPU renders different pixels. All three tracks below contain places where CPU state or UI labels move while GPU pixels stay unchanged or low-resolution. Every milestone in this plan therefore requires **pixel-level (PNG / GPU readback) assertions**, not state-hash assertions alone.

| Track | UI / Repository Claim | Actual C++ Implementation Today | Exact Evidence |
| :--- | :--- | :--- | :--- |
| **A. Texture Paint** | `StatusBanner = "Vulkan GPU"`; 512 / 1024 / 2048 / 4096 px documents; 43 tools; 8-layer PBR stack | **No Vulkan device or shader is used anywhere in Paint.** Every frame with a camera/layer change re-evaluates every layer × every dab × every stamp × every gradient on the **CPU** into a hardcoded **`192×192`** UV atlas (`AtlasDim = 192u`), then software-rasterizes the study surface on CPU and re-uploads a full `TargetW×TargetH` RGBA buffer into an ImGui pixel texture. Resolution selector changes `ResolutionPx` in metadata only — viewport sharpness never exceeds 192 texels across the entire UV square. | `TexturePaintSession.cpp:789`, `:910–919`, `:1531–1580`, `:1764–1773`; `TexturePaintViewportPane.cpp:590–614` (`UploadViewportTexturePixels`), `:763`; `PaintLayerEntry::StrokeDabs` (`TexturePaintSession.h:385`) |
| **A. Texture Paint (Undo & Curves)** | 32-step Undo/Redo; interactive "Stroke Dynamics & Response Curves" editor | `PushUndoSnapshot()` deep-copies the entire `PaintDocumentSnapshot` (all layers + every historical `PaintStrokeDabSpec`, stamp, gradient point) up to 32× — O(total dabs) memory growth over long sessions. Response curves (`Tip Falloff`, `Size`, `Opacity`, `Hue Shift`) are **read-only**: polyline + circles drawn with zero pointer hit-testing or knot drag editing; only Size/Opacity Jitter sliders work. | `TexturePaintSession.h:474–480`; `TexturePaintSession.cpp:1003–1048`; `TexturePaintViewportPane.cpp:1735–1770` |
| **B. Baking** | Resolution options `256 / 512 / 1024 / 2048 px`; 18 target rows (17 surface slots + Volume SDF) | Real Vulkan GTX BVH4 / RTX RayQuery baker exists, but `BeginSurfaceBakeDispatch` clamps `ResPx` to **`2048u`**. Even at 2048², `EnsureSurfaceResources` allocates **8 full `RGBA32F` images + two 17-layer `RGBA8` arrays + readback = 268 B/texel (~1.12 GB @ 2K)**, plus `CachedSurfaceChannelsRgba8[17]` on CPU. `BakeChannelResolveCompute.slang:154` clears all 17 layers unconditionally, and `BakeDilationCompute.slang` runs up to **32 full 17-layer 3×3 push-dilation iterations** regardless of how many targets are checked. | `GpuTextureBaker.cpp:863`, `:729–786`; `GpuTextureBaker.h:62,217`; `BakingWorkspaceSession.cpp:417–423`; `BakeChannelResolveCompute.slang:154–156`; `BakeDilationCompute.slang:17–66` |
| **B. Pattern / Stamp 4K Export** | Document resolution offers `256 … 4096 px` (`Steps[5]`) | Session accepts 4096 (`PatternStampStackSession.cpp:1613,1620`), **but** PNG export silently clamps back to 2048 in **two** places: `ExportDocumentToPngFile` (`128..2048`) and `VectorCanvasRasterizer` offscreen surface (`64..2048`). Selecting 4096 px and exporting PNG produces a 2048×2048 file without warning. | `PatternStampWorkspaceHost.cpp:825`; `VectorCanvasRasterizer.cpp:1546–1547,1566–1567` |
| **C. Dynamic Materials — Inspector** | 28-channel OpenPBR inspector with live `Response 0.028 F0`, `Albedo 5 %`, `Signal 0 / 28` KPIs and `Value \| Field \| Ramp \| Image` source tabs | Sliders & swatches read/write **`Outliner->ChannelScalars[C]` / `Outliner->ChannelTints[C]`** (pane-local arrays) — **never** `Session->AccessActiveRecipe()`. Dragging Roughness or Albedo changes **no** rendered pixels. KPI tiles are **hardcoded string literals**. Source tabs only flip `Outliner->ChannelSourceTab[C]`; card body always shows the same constant editor. | `MaterialInspectorPane.cpp:143–165` (hardcoded KPIs), `:237–239`, `:290–302`, `:370–388`, `:395–426` |
| **C. Dynamic Materials — GPU Layer Stack** | Non-destructive `FinishLayer` / `ProceduralFieldLayer` / `MaskModifierLayer` / `SurfaceTransitionLayer` stack with add/remove/solo/visibility & 13 presets | `DynamicMaterialCompiler` compiles `MaterialInstructionSequence` IR on CPU, **but `DynamicMaterialResolve.slang` never reads it** — it branches on `if (Preset == 0u) … else if (Preset == 11u)`. Preset **12** (`AnodizedThinFilmIridescence`) has **no GPU branch** (static finish only). Consequently `+ Add procedural`, `+ Add transition`, layer **solo**, **visibility**, and reorder pass M8's CPU hash check while **GPU pixels do not change**. | `DynamicMaterialResolve.slang:57–100`, `:237–239`, `:276–458` (no Preset 12 branch); `DynamicMaterialCompiler.cpp`; `MaterialPreviewRenderer.cpp` (uploads `GpuDynamicParameterBlock` only, no instruction SSBO) |
| **C. Dynamic Materials — World & Lighting** | Material Studio dropdown offers `Direct OpenPBR (No GI)` · `Real-Time GI` · `Path Tracer`; `.fmaterial` presets in ContentBrowser; asset-agnostic dynamic materials | `Real-Time GI` and `Path Tracer` have **zero renderer wiring** (comment/dropdown only). `TransmissiveSurfaceRasterization.slang` is 41 lines and is not a Beer-Lambert refractive forward overlay. Specimen picker lacks `ControlVehicle` / imported geometry. **Nothing outside `MaterialSpace/Dynamic` + `Workspaces/Material` references `DynamicMaterialRecipe` or `DynamicParameterBlock`** — SceneWorld cannot attach or animate dynamic materials on `ControlVehicle`, props, or water. `Exhibits/DynamicMaterial{Recipe,Vulkan}Validation.cpp` exist on disk but are **not registered in CMake**. | `MaterialViewportHost.cpp:241`; `TransmissiveSurfaceRasterization.slang` (41 lines); `grep -rln DynamicMaterialRecipe Engine/`; `CMakeLists.txt:1842–1846` |
| **C. HTML Material UI Parity** | Match `TextureStudio/Workspaces/MaterialWorkspace.js` | HTML has **7** channel source modes (`Scalar`, `Procedural Field` [Noise/Camo/Checker/Cells/Rings], `Linear`, `Radial`, `Conic` gradients, `Custom Image Tile` upload, `Active Pattern`), live `DeclareCodedField` + `RasterChannelPreview` 28×28 swatches, live `NN / <CATEGORY> COLLECTION` hero kicker, and a single top-right `Fullscreen` / `Exit Fullscreen` stage toggle. C++ lacks all 7 functional source editors, live coded-field swatches, kicker updates, and Fullscreen toggle. | `MaterialWorkspace.js:140–150`, `:278–318`, `:744–908`; `TextureStudioValidation.mjs:2029,2544–2551`; `FieldSpecification.js`, `FieldProjection.js` |

---

## 2. Track A — True Vulkan GPU Texture Paint

### 2.1 Target Architecture (Port `GpuPaintEngine.js` to Vulkan 1.3 + Slang, Reusing Frontier Subsystems)

**Do not write a standalone renderer from scratch.** Reuse `VulkanInterchange`, `StudyGeometryBuilder::ConstructStudioStudy` (`PreparedStudyPair` already built in `EnsureStudyGeometryPrepared`), `GpuTextureBaker`'s UV G-buffer / cue baking machinery, `VectorCanvasRasterizer` for text/stamp tip rasterization, and the shared `ViewportTextureView` presentation path already proven in UV (`UVWorkspaceRasterizer`), Bake (`TextureBakerRasterizer`), and Material (`MaterialPreviewRenderer`).

**New files** (all vocabulary-compliant):

| Path | Responsibility |
| :--- | :--- |
| `Engine/GeometricRaster/Texturing/GpuPaintLayerRasterizer.{h,cpp}` | Owns per-layer device-local channel-group surfaces (ping-pong pair per active group), per-layer mask surface, stroke accumulator surface, study cue textures, final stacked PBR output textures, 3D specimen preview target & 2D UV canvas target exposed as `ViewportTextureView` |
| `Engine/GeometricRaster/Texturing/PaintSurfacePacking.{h,cpp}` | Maps the 22 `PaintSurfaceChannel`s across the 5 `PaintChannelGroup`s (`Primary`, `Surface`, `Coat`, `Optics`, `Radiance`) into RGBA8 / RGBA16F texel layouts matching HTML `EXT_GROUP_CHANNELS` + `EXT_GROUP_DEFAULTS`, with demand allocation only for groups active on a given layer |
| `Engine/GeometricRaster/Texturing/PaintDirtyRectLedger.{h,cpp}` | Tracks per-stroke dirty UV rectangles for incremental layer replay, GPU→CPU export readback windows, and compact stroke undo checkpoints |
| `Engine/Shaders/Paint/PaintStudyCueRasterization.slang` | Rasterizes `PreparedStudyPair` low surface into UV-space cue textures: world position, world normal + part ordinal, tangent frame, UV coverage mask; optional AO/curvature/thickness cues imported from `GpuTextureBaker` outputs when available (analytic fallback otherwise) |
| `Engine/Shaders/Paint/PaintDabSplatCompute.slang` | Scissored dirty-rect compute splat for 3D-projected dabs (world-space brush radius + normal falloff + backface rejection + part filter, matching `GpuPaintEngine.js:dabStroke`) and 2D UV dabs; implements Brush, Eraser, Smudge, Blur, Sharpen, Clone, Line, Curve3D, Mirror-U, Stencil/Stamp, Text stamp, 6 `BrushTipShape`s, `BrushResponseCurve` LUTs, colour/opacity jitter |
| `Engine/Shaders/Paint/PaintSmartMaskCompute.slang` | GPU generators for Curvature / Occlusion / Edge Wear / Top-Down Dust masks + invert + 2-step feather, sampling the study cue textures (replaces per-texel CPU `ApplySmartMaskToSelectedLayer`) |
| `Engine/Shaders/Paint/PaintLayerStackResolveCompute.slang` | Bottom-to-top layer × group stacking honoring per-channel `PaintBlendMethod` (10 methods + Inherit), `ChannelOpacities`, layer opacity, mask multiply, live uncommitted stroke accumulator preview, and `ViewChannelIndex` isolate (7 DEBUG views + Normal) |
| `Engine/Shaders/Paint/PaintHeightNormalSobelCompute.slang` | Height → tangent-space normal Sobel extraction modulated by `NormalStrength` (HTML `normalMat` parity) |
| `Engine/Shaders/Paint/PaintUvGutterDilationCompute.slang` | +2 px (configurable) UV gutter dilation on final stacked Albedo / ORMH / extended outputs so mipmapped 3D preview never bleeds background across UV seams |
| ~~`PaintSpecimenShadeCompute.slang`~~ **RETIRED BY PHASE 0** | **Not needed**: the unified world `VulkanWorldRenderSequence` / `TieredWorldRenderSequence` (`OpenPbrDirect`, `SurfelGi`, `MatCap`) already shades registered scene entities; its material resolve is extended to sample the active Paint layer entity's full-resolution stacked GPU textures with trilinear mips + wireframe overlay |

### 2.2 Channel Packing & Memory Budget (Demand-Allocated Per Layer)

HTML `GpuPaintEngine.js` allocates `albedoRT`, `ormhRT`, `covRT`, plus 5 extended `(valRT, alphaRT)` pairs per layer. In C++ we pack by the 5 native `PaintChannelGroup`s and allocate a group pair **only if at least one channel of that group is active on the layer**:

| Surface | Format | Purpose | Bytes / texel |
| :--- | :--- | :--- | :--- |
| `PrimaryColour` (Albedo.rgb + Opacity) | `R8G8B8A8_SRGB` *(storage-capable `UNORM` + explicit sRGB encode/decode if `SRGB` storage unsupported)* | Albedo + opacity + coverage alpha | 4 |
| `PrimaryScattering` (Occlusion, Roughness, Metalness, Height) | `R16G16B16A16_SFLOAT` (fallback `R8G8B8A8_UNORM` with Height remap if float16 storage absent) | ORMH — 16-bit Height avoids banding before Sobel | 8 *(or 4)* |
| `PrimaryNormalWeight` (NormalStrength, Anisotropy, Specular, SpecColour packed weight) | `R8G8B8A8_UNORM` | Remaining `Primary`/`Surface` scalars | 4 |
| Extended group pair (`Surface` tint, `Coat` [Cc, Cr, Sh, Sr], `Optics` [Ir, If, tint], `Radiance`) | 2 × `R8G8B8A8_UNORM` per active group (value + alpha) | Allocated **lazily** only when layer activates that group | 8 / active group |
| Layer mask | `R8_UNORM` | 1 channel mask per masked layer | 1 |
| Final stacked outputs + mips | ~5 × `RGBA8`/`RGBA16F` × 1.33 mip factor | Single shared final set for viewport, 2D canvas & export (not per layer) | ~53 shared |

- **Typical paint layer** (`Primary` only): **16–20 B/texel** → **268–335 MB @ 4096²**, **67–84 MB @ 2048²**.
- **Worst-case all-group layer**: **~49 B/texel** → **822 MB @ 4096²** — so at 4096² with >8 all-group layers, expose a live **GPU surface budget readout** in the Resolution sheet and cap layer group allocation with an explicit diagnostic before `VkDeviceMemory` exhaustion (never crash or silently drop resolution).
- **Dab cost**: scissored to the dab's UV bounding rect (e.g. 64×64 texels @ 2048² = 4,096 invocations instead of re-evaluating 192² × 8 layers × N dabs on CPU). One ping-pong surface copy is needed per touched group on stroke finalize (`beginStroke` accumulates all dabs of a drag into `PaintStrokeAccumulatorSurface`; finalize blends once into the layer surface — identical to HTML `beginStroke`/`dabStroke`/`commitStrokeToLayer`).

### 2.3 Non-Destructive Document & Undo Strategy (No File-Format Break)

- Keep `PaintLayerEntry` (`ChannelScalars`, `ChannelTints`, `StrokeDabs`, `Stamps`, `GradientPoints`, `Mask`) as the **canonical serialized document**. Existing `.fpaint`/session tests and CPU `EvaluateLayerStackAtSurfacePoint` remain intact as the **reference oracle**.
- **Interactive stroke**: append `PaintStrokeDabSpec` to the active stroke list *and* splat into `PaintStrokeAccumulatorSurface` on GPU; on pointer release, finalize into layer surfaces and push one `PaintStrokeCheckpoint` (layer id, first new dab index, scissored pre-stroke tile readback of touched groups) into `PaintDirtyRectLedger`.
- **Undo/Redo**: restore scissored tile pixels from checkpoint in O(dirty rect) instead of copying every dab of all 8 layers; full parametric replay from `StrokeDabs` is used on document load, preset switch, resolution change, or structural layer reorder/delete. Cap checkpoint byte budget (default 256 MB ring, falling back to parametric replay beyond the ring).
- **CPU ↔ GPU parity oracle**: `TexturePaintSession::RenderUvCanvasRgba8` stays as a debug/reference entry so `GpuTexturePaintValidation` can diff GPU readback against the CPU evaluator at 512² (`max |Δ| ≤ 2/255` per RGBA8 channel on deterministic non-smudge tools; documented epsilon for Smudge/Blur neighbourhood order).

### 2.4 Milestones (commit + push after each)

1. **P1 — Study cue textures + full-res stacked GPU surfaces (no interactive splat yet)**: build `GpuPaintLayerRasterizer`, `PaintStudyCueRasterization`, `PaintLayerStackResolveCompute`, `PaintHeightNormalSobelCompute`, `PaintUvGutterDilationCompute`. Replay existing parametric `StrokeDabs`/`Stamps`/`GradientPoints` on GPU at true `ResolutionPx` (512–4096). Replace `TexturePaintViewportPane`'s `192×192` CPU path with `ViewportTextureView` 3D OpenPBR specimen + 2D UV canvas; retain `--paint-cpu-reference` fallback switch. **Truthful banner**: `Vulkan GPU · <AdapterName>` only when `QueryVulkanReady()`, else `CPU Reference` (never hardcode `"Vulkan GPU"`).
2. **P2 — Interactive GPU dabs, stroke accumulator & dirty-rect undo**: `PaintDabSplatCompute` + accumulator finalize + `PaintDirtyRectLedger` checkpoints; Shift straight-line, Mirror-U, Eraser, Smudge/Blur/Sharpen/Clone, 6 tip shapes, brush dynamics LUTs (`sampleCurveLut` 17/64-entry `R16_SFLOAT` LUT updated on curve edit). Flood fill (part / UV island / whole surface) & 3D point-gradient compute (`applyFloodFill` / `applyPointGradient3DToLayer` parity).
3. **P3 — GPU smart masks, stamps/text & Pattern/Stamp/Bake interop**: `PaintSmartMaskCompute`; `VectorCanvasRasterizer` offscreen stamp/text tip upload into `PaintDabSplatCompute`; **GPU-to-GPU `send-to-paint`** from `GpuTextureBaker` enabled slots and **Pattern/Stamp `send-paint` / `use-stamp`** without CPU round-trip when both hosts share a `VulkanInterchange` device (explicit staging copy across devices).
4. **P4 — Interactive Brush response-curve editor + validation & PNG proofs**: draggable knots, double-click add knot, right-click/Delete remove interior knot, clamped X ordering, preset curve reset in `TexturePaintViewportPane.cpp:1751–1765` (replaces read-only polyline); interactive pressure/speed dynamics preview strip matching `TexturePaintWorkspace.js`. New `Exhibits/GpuTexturePaintValidation.cpp` (CPU↔GPU parity @ 512² across all 43 tools, 1024²/2048²/4096² sharpness gradient proving >192 texel detail, undo/redo byte-exact GPU readback, memory-budget refusal honesty, PNG proofs `Exhibits/Images/Paint/GpuPaint_{2KSurface,BrushCurves,SmartMasks}.png`); extend `TexturePaintWorkspaceUIValidation` + M8 census with GPU pixel-hash delta assertions.

---

## 3. Track B — Lift Bake 2048 Cap (4096 Standard, 8192 Banded Opt-In) + Pattern/Stamp 4K Export

### 3.1 Why Simply Editing `std::clamp(..., 2048u)` Would Crash

Current working set in `GpuTextureBaker::EnsureSurfaceResources` (`GpuTextureBaker.cpp:729–786`):

| Resolution | 8 × `RGBA32F` (128 B/px) | 2 × 17-layer `RGBA8` (136 B/px) | Readback (4 B/px) | GPU Total | CPU `CachedSurfaceChannelsRgba8[17]` (68 B/px) | Combined |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: |
| 2048² | 537 MB | 570 MB | 16.8 MB | **1.12 GB** | 285 MB | **1.41 GB** |
| 4096² | 2.15 GB | 2.28 GB | 67.1 MB | **4.50 GB** | 1.14 GB | **5.64 GB** |
| 8192² | 8.59 GB | 9.12 GB | 268 MB | **18.0 GB** | 4.58 GB | **22.6 GB** |

At 4096² monolithic allocation already exceeds this sandbox's 3.9 GiB RAM under SwiftShader. Compute scaling is equally blocking: `BakeDilationCompute.slang` performs up to 32 iterations × 17 layers × 16.78 Mpx = **9.1 billion texel iterations (~73 billion 3×3 loads)** at 4096² even if the user checked only **one** target.

### 3.2 Every Clamp / Hardcoded Choice Site to Update

| File:Line | Current | Planned |
| :--- | :--- | :--- |
| `PatternStampWorkspaceHost.cpp:825` | `ExportRes = clamp(ResolutionPx, 128u, 2048u)` | `clamp(..., 128u, 4096u)` (matches `PatternStampStackSession.cpp:1613,1620` & UI `4096 x 4096 px` row) |
| `VectorCanvasRasterizer.cpp:1546–1547` | Offscreen surface `SafeW/H = clamp(..., 64u, 2048u)` | Offscreen export surface up to `4096u` against `limits.maxImageDimension2D` & `maxFramebufferWidth/Height`; keep **interactive** thumbnail clamp `≤ 512u` (`:1566–1567` thumbnail clamp `2048` → `512`) |
| `BakingWorkspaceSession.cpp:419` | `NextResPx ∈ {256, 512, 1024, 2048}` | `{256, 512, 1024, 2048, 4096}` + `8192` when `QueryBandedBakeAvailable()` |
| `BakingWorkspaceHost.cpp:299,664` | `Steps[4]`, `Labels[7]` | Add `Resolution 4096 px` (+ `8192 px (banded)` when supported), live estimated working-set MB tooltip |
| `BakingViewportPane.cpp:871` | `ResChoices[4]` | Extend to 5–6 entries synced with session support query |
| `GpuTextureBaker.cpp:863` | `clamp(Spec.ResolutionPx, 64u, 2048u)` | `clamp(..., 64u, QueriedMaxBakeResolutionPx())` — **never** silently return 2048 when 4096 was requested; fail with explicit budget diagnostic if unsupported |
| `TextureBakerRasterizer.cpp:419–420` | Preview / PNG export `clamp(W/H, 64u, 2048u)` | Preview textures stay `≤ 1024u` (screen-space); **PNG export** path lifted to `4096u`/`8192u` streamed per band |
| `GpuTextureBaker.h:62,217` & `BakeChannelResolveCompute.slang:154` | Fixed `SurfaceTargetCount = 17u` clear/resolve/CPU retention | `BakeEnabledSlotLayout`: compact enabled `BakerTargetId`s → dense slots `0..SelectedCount-1`; clear/resolve/dilate/retain only selected slots |
| `BakeDilationCompute.slang` | Full 17-layer × 32-step 3×3 ping-pong | Enabled-slot-only **Jump Flood** gutter fill (`BakeGutterJumpFloodCompute.slang`, `⌈log2(R)⌉ = 5` seed steps for R=32 + 1 resolve) or frontier-list indirect dilate; **zero `[unroll]`** |

### 3.3 Memory & Compute Design

**Phase B1 — Sparse slots + narrowed G-buffer + Jump-Flood dilation (unlocks 4096 on desktop GPUs & small-target 4096 on SwiftShader)**
1. **`BakeEnabledSlotLayout`**: if user selects `k` targets (e.g. `Tangent Normal + AO + Curvature`, `k=3`), allocate `ChannelArrayA/B` with `k` layers instead of 17 → array bytes drop from `136 B/px` to `8k B/px` (`24 B/px` at `k=3`, saving **1.87 GB** at 4096²). `BakeChannelResolveCompute.slang` loops `Slot < SelectedCount` reading a `uint EnabledTargetIds[17]` uniform array (no `[unroll]`). CPU `CachedSurfaceChannelsRgba8` retains only baked slots + generates `≤512²` inspection previews; full-res pixels are streamed directly to PNG encoder row-chunks on export instead of held for all 17 channels simultaneously.
2. **Format narrowing with runtime `VkFormatProperties` query**: keep `LowPosMaskImage` & `HighPosHeightImage` `RGBA32F` (world-space cage ray origins require fp32). Narrow `LowNormPart`, `LowTangIsland`, `LowBitanWire`, `HighNormPart`, `OcclusionStats`, `BentNormalWorld` to `RGBA16F` **only** where `VK_FORMAT_FEATURE_COLOR_ATTACHMENT_BIT` / `STORAGE_IMAGE_BIT` report support (octahedral normal packing into `RG16F`/`RGBA16F` keeps `1e-3` normal precision, sufficient for tangent-space maps). Best case: `8 × 16 B = 128 B/px` → `2×16 + 6×8 = 80 B/px` (**–48 B/px**, another **805 MB** saved at 4096²). If fp16 storage is unsupported, keep fp32 and rely on Phase B2 banding.
   - At `k=4` targets & fp16 intermediates: 4096² drops from **4.50 GB → ~2.26 GB**; with fp32 intermediates → **~2.68 GB**.
3. **Jump-Flood gutter dilation**: seed pass records nearest covered texel coordinate for empty texels within `R ≤ 32` (early-out beyond `R` using a coarse covered-tile bitmask built in shared memory / 16×16 tile atomic mask buffer); `⌈log2(32)⌉ = 5` JFA steps on `R32G32_UINT` seed surface + 1 final gather into enabled `RGBA8` slots. Reduces dilation from **32 full 17-layer passes to 7 passes over 1 seed surface + k-slot gather** (>25× less memory traffic at 4096²), with exact 3×3 push-dilation retained for `EdgePaddingPx ≤ 2` bit-parity checks.

**Phase B2 — Horizontal band-sliced bake (unlocks 8192² & low-VRAM 4096²)**
- Add `BakeBandRect` slicing (default band height `512` rows + `EdgePaddingPx` halo):
  - **Stage 1 (per band)**: UV G-buffer rasterization with scissor `{0, y0, ResPx, bandH}` and viewport Y offset into a `ResPx × bandH` strip (`UvGbufferRenderSequence` vertex shader unchanged; scissor rejects out-of-band triangles). Allocate the 4 low + 4 high intermediate surfaces at strip height, **not** full `ResPx²`.
  - **Stage 2 (per band)**: GTX BVH4 / RTX RayQuery transfer + `BakeChannelResolveCompute` into the full-res `ChannelArrayA` slice `[0, y0, ResPx, bandH]` (only `ChannelArrayA` at full `ResPx² × k` layers; `ChannelArrayB` eliminated by Jump Flood into seed buffer + in-place resolve).
  - **Timeline checkpoint per band**: reuse `Begin*` / `Complete*` / `Finalize*` timeline-semaphore slicing in `BakingWorkspaceSession::AdvanceBakeFrame` so cooperative `stop` cancels within one band (<100 ms on discrete GPU) and progress bar reports `band / totalBands`.
  - **Stage 3 (after all bands)**: global Jump-Flood gutter dilation across full-res `ChannelArrayA` using the banded seed buffer (halo overlap guarantees seam-free borders across band boundaries).
  - **Working set at 8192², `k=4`, `bandH=512`, fp16 strip**: full-res `ChannelArrayA` (`8192²×4×4 B` = 1.07 GB) + JFA seed (`8192²×8 B` = 537 MB) + strip intermediates (`8192×544×80 B` = 356 MB) ≈ **2.0 GB** instead of **18.0 GB**; at 4096² same config ≈ **600 MB** (fits SwiftShader host RAM for `k ≤ 4`).

**Phase B3 — Honest budget query & UX**
- New `BakeSurfaceMemoryBudget` query on `GpuTextureBaker`: reads `VkPhysicalDeviceLimits` (`maxImageDimension2D`, `maxFramebufferWidth/Height`, `maxComputeWorkGroupCount`) + `VkPhysicalDeviceMemoryProperties` device-local heap budget (`VK_EXT_memory_budget` when present; 65% conservative heap cap otherwise) + enabled target count + format support, returning `MaxAdvisedResolutionPx`, estimated MB, and a human-readable refusal reason.
- Output & cage inspector shows `Estimated GPU working set: 612 MB` next to the resolution selector; unsupported 8192 on non-banded/small-heap devices shows the reason inline instead of silently baking 2048.

### 3.4 Milestones (commit + push after each)

1. **B1 — Pattern/Stamp true 4096 PNG export (fast, isolated win)**: lift `ExportDocumentToPngFile:825` & `VectorCanvasRasterizer` offscreen export clamp to 4096 (verify `VulkanVectorRenderMethod` 4096 surface reuse + `PrintedDye` 4-channel resolve memory); assert exported PNG IHDR == `4096×4096` and tile-seam continuity in `PatternStampWorkspaceUIValidation`; proof `Exhibits/Images/Texturing/Pattern4KExportProof.png` (downscaled contact view + 1:1 crop).
2. **B2 — Sparse enabled slots + Jump-Flood dilation + fp16 query**: `BakeEnabledSlotLayout` in `GpuTextureBaker` + `BakeChannelResolveCompute.slang` + `BakeGutterJumpFloodCompute.slang`; verify identical 2048² output hash vs current baker (within 1 LSB on dilated gutter texels) across all 17 surface targets individually and in combination; measure dilation time improvement in `BakingGPUValidation`.
3. **B3 — Banded 4096/8192 bake + UI resolution/budget wiring**: `BakeBandRect` strip G-buffer + banded timeline slices + `BakeSurfaceMemoryBudget` + session/host/pane/PNG-export clamp updates; new `Exhibits/BakeResolution4KValidation.cpp` asserts 4096×4096 PNG IHDR, **banded vs unbanded 1024²/2048² bit-equality across band seams**, cooperative cancel mid-4096 bake, `send-to-paint` 4096 channel dimensions, and an honest budget refusal when requested working set exceeds heap cap (8192² banded single-target smoke runs only when heap budget passes; otherwise asserts honest gating, never OOM).

---

## 4. Track C — HTML UI & Dynamic Material Restore

### 4.1 Guiding Principle

Restore **functional** parity, not cosmetic parity: every control that exists in the HTML Material/Paint workspaces must mutate the canonical C++ document (`DynamicMaterialSpecification` — incrementally renaming new/extended surfaces away from banned `Recipe` while keeping serialized `.fmaterial` backward compatibility) **and** produce a measurable GPU pixel difference verified by readback.

### 4.2 Workstreams & Milestones (commit + push after each)

1. **C1 — Register missing validators + wire Material Inspector to the real document + Preset 12 GPU branch** *(highest bug-impact / lowest risk)*:
   - Register `DynamicMaterialRecipeValidation` and `DynamicMaterialVulkanValidation` in `CMakeLists.txt` alongside the 5 existing texturing exhibits.
   - Replace `Outliner->ChannelScalars` / `Outliner->ChannelTints` writes in `MaterialInspectorPane.cpp` with undo-integrated `MaterialWorkspaceSession::AssignFinishChannelScalar(Paint/OpenPBR channel, scalar)` / `AssignFinishChannelTint(...)` mutators on the active tab's selected `FinishLayer` (`SurfaceMaterial`), syncing UI ← document on preset/tab/layer switch.
   - Compute the 3 KPI tiles live from the resolved `SurfaceMaterial` + `EnergyCompensation` / directional albedo integrals instead of `MaterialInspectorPane.cpp:157` literals: **Response** = normal-incidence dielectric F0 / conductor reflectance average, **Albedo** = directional-hemispherical white furnace albedo % (must be ≤ 100% + tolerance), **Signal** = count of channels driven by non-constant sources (`N / 28`).
   - Implement GPU Preset **12** (`AnodizedThinFilmIridescence`) in `DynamicMaterialResolve.slang`: organic film-thickness drift (`ThinFilmThicknessDrift`, nm) feeding `ThinFilmInterference.slang` over brushed gunmetal anisotropy, verified against `animatedVfxKernels.js`.
   - **New pixel gate**: extend `MaterialWorkspaceUIValidation` + `DynamicMaterialVulkanValidation` to assert that editing Roughness, Albedo tint, Metallic, layer **visibility**, and layer **solo** each changes the 256² GPU readback hash AND matches CPU `DynamicSurfaceResolver` reference within tolerance.

2. **C2 — GPU execution of the compiled layer stack (replace `if (Preset == N)` hardcoding)**:
   - Upload `DynamicMaterialCompiler`'s `MaterialInstructionSequence` + layer parameter array into a device-local SSBO (`MaterialInstructionBuffer`) bound to a new `Engine/Shaders/MaterialSpace/MaterialLayerStackResolveCompute.slang` module imported by `DynamicMaterialResolve.slang`.
   - Interpret `FinishLayer`, `ProceduralFieldLayer` (all 13 `ProceduralFieldPattern`s), `MaskModifierLayer` (all 8 `MaskModifierMode`s), and `SurfaceTransitionLayer` bottom-to-top honoring `Visible`, `Solo`, `Opacity`, blend weight, and `ParameterDriverMode`.
   - **Zero-regression A/B gate**: all 13 built-in presets rendered through the generic instruction interpreter must match the existing preset-branch GPU renders within `≤ 2/255` mean channel error (except Preset 12, which gains its missing animation); then delete the preset-number special cases so **user-added layers, solo, visibility, and reorder genuinely change pixels**.
   - Generalize `SurfaceDissolveSolver` coupling (`ParticleLatticeLink`) onto a generic showcase surface (`ControlVehicle` + imported props) using normalized local bounding coordinates, not hardcoded vehicle vertices.

3. **C3 — Restore all 7 HTML channel source modes + live coded-field swatches + Material stage UI**:
   - Add `MaterialChannelSourceDefinition` per OpenPBR channel (`Scalar`, `ProceduralField` [Noise, Camo, Checker, Voronoi Cells, Rings with scale/rotation/octaves/seed from `FieldSpecification.js`], `LinearRamp`, `RadialRamp`, `ConicRamp` [multi-stop gradient editor reusing Pattern/Stamp stop UI primitives], `ImageTile` [ContentBrowser texture slot + PNG/JPG import], `ActivePattern` [live sampling of an applied Pattern/Stamp document via `VectorCanvasRasterizer` / Track A stacked output]).
   - Replace cosmetic `Value | Field | Ramp | Image` tabs (`MaterialInspectorPane.cpp:370`) with the 7-mode source selector + contextual editor body, and render real **28×28 live channel swatches** from the compiled field/ramp/image source (`FieldProjection.js` parity, refreshed on edit, throttled to dirty swatches).
   - Restore Material stage UI parity from `MaterialWorkspace.js:278–318` & `TextureStudioValidation.mjs:2029,2544–2551`: live `NN / <CATEGORY> COLLECTION` kicker + prev/next collection stepping, single top-right `Fullscreen` / `Exit Fullscreen` viewport-stage toggle (collapses left/right docks while keeping shared shell exit affordance), bottom-centre zoom capsule + `Reset view`.
   - Add **`ControlVehicle` + imported geometry (`.obj` / `.stl` / `.solidarc` / `.ComponentSpace`)** as preview specimens via `StudyGeometryBuilder::ImportPolygonNetworkFromFile` / Component specimen extraction (already used by Bake & ComponentEditor).

4. **C4 — Preview lighting modes & true forward transmissive overlay**:
   - **`Direct OpenPBR (No GI)`** (default, existing compute path, now fed by C2's instruction SSBO).
   - **`Real-Time GI`**: reuse `VulkanWorldRenderSequence` on a minimal specimen room (floor + softboxes + study surface) so incandescent magma / dissolve leading edges bounce light onto surroundings — zero duplicated material shaders (imports the same `MaterialLayerStackResolveCompute.slang`).
   - **`Path Tracer`**: reuse Frontier's deterministic `PathTracer` on the same specimen TLAS + dynamic material instruction SSBO; progressive accumulation resets on recipe/camera/driver edit and converges while `PlaybackRunning == false`.
   - **Transmissive overlay**: flesh out `TransmissiveSurfaceRasterization.slang` (currently 41 lines) into depth-sorted forward refraction with Beer-Lambert absorption + IOR Fresnel + screen-color refraction offset for `PhysicalOceanWater`, `HexagonalEnergyBarrier`, `HolographicTelemetryScan`, and `RainStreakedSmokedGlass`, shared by Material preview and SceneWorld.

5. **C5 — SceneWorld dynamic material attachment & multi-surface showcase**:
   - Introduce `Engine/MaterialSpace/Dynamic/DynamicMaterialWorldAttachment.{h,cpp}`: per-world-entity dynamic material slot (`SpecificationId` + optional per-instance `DynamicParameterBlock` overrides) serialized in level/project documents, Inspector section on selected Outliner entities, and **ContentBrowser `.fmaterial` drag-drop onto Scene viewport / Outliner rows**.
   - Extend `VisibilityMaterialResolve` in SceneWorld to consume `MaterialInstructionBuffer` + per-instance driver SSBO fed by: world clock (`PlaybackRunning`), global weather (`WeatherRainIntensity`, wind vector, snow depth), physics/user `TriggerImpactPulse` (4-slot `ImpactOriginsAge`), and `SurfaceDissolveSolver` progress.
   - Ship a showcase scene + `Exhibits/MaterialWorldIntegrationValidation.cpp` with PNG proofs: `ControlVehicle` running `LatticeVoxelDissolve` + `SurfaceMaterialTransition`, a prop with `VolcanicPahoehoeMagma` illuminating nearby geometry under RT GI, a dome with `HexagonalEnergyBarrier` impact ripple, and a ground plane with `PhysicalOceanWater` / `WetAsphaltRainPuddles` driven by the World Atmosphere rain slider.

6. **C6 — Pixel-aware ToolDeck census & remaining HTML editor panel parity**:
   - Add an **opt-in GPU pixel-delta tier** to `Exhibits/ToolDeckDirectiveValidation.cpp`: for Vulkan-backed hosts (Material, Paint, Bake, Sketcher, ComponentEditor, Fracture, Scene), capture a downsampled 128² viewport readback before/after visual directives (debug views, channel isolates, layer solo/visibility, xray, section, cage overlay) so *"CPU state changed but pixels identical"* can never pass silently again.
   - Reconcile remaining unported `ProjectZeroEditor` panels against `ExperimentalEditorUiPortPlan.md` §1–§2 coverage matrix (Construct sheets, Environment/Atmosphere/Wind/Cloud inspectors, Render settings, ContentBrowser drawers), prioritizing panels that feed dynamic-material weather/impact drivers.

---

## 5. Recommended Execution Order & Dependencies (Phase 0 First)

| Order | Milestone | Why First / Dependency |
| :---: | :--- | :--- |
| **0** | **`UnifiedViewportWorkspaceLayerPlan.md` U1 → U6** | **Mandatory prerequisite**: one shared 3D viewport/camera/dock, Outliner Workspace Layers + workspace access masks, Sketcher/UV MatCap (PBR toggle) on live registered geometry, all workspace adapters bound to active scene layers, revision-keyed Surfel GI patching |
| 1 | **C1** — Register dynamic validators + live Material Inspector/KPIs + Preset 12 | Small, surgical; immediately fixes the most misleading "UI moves, pixels don't" defect and installs pixel-delta test scaffolding reused by C2–C6 |
| 2 | **B1** — Pattern/Stamp true 4096 PNG export | Isolated 2-clamp fix + offscreen surface size; immediate user-visible correctness win with minimal risk |
| 3 | **B2 → B3** — Sparse bake slots + Jump-Flood dilation → banded 4096/8192 | Self-contained in `GpuTextureBaker`; its UV G-buffer cue rasterization & banded readback are then **reused** by Track A (`PaintStudyCueRasterization`, GPU `send-to-paint`) |
| 4 | **C2 → C3** — GPU layer-stack interpreter → 7 HTML channel source modes + stage UI | C2 makes `+ Layer`/solo/visibility real; C3 builds on that interpreter so Field/Ramp/Image/Pattern sources compile into the same SSBO |
| 5 | **P1 → P4** — GPU Texture Paint (stacked surfaces → dabs/undo → smart masks/interop → curve editor) | Largest new subsystem; benefits from B2/B3 study cue textures & C3's OpenPBR preview modules; P3 consumes B3 GPU `send-to-paint` |
| 6 | **C4 → C5 → C6** — GI/PT/transmissive preview → SceneWorld dynamic materials → pixel-aware M8 census | Requires C2's instruction SSBO; C6 upgrades the M8 census last so every new GPU path is covered by pixel assertions |

*(If GPU paint responsiveness on real assets is the user's top priority, P1 can run right after B2 in parallel scope with C2/C3 — see §7 question 3.)*

---

## 6. Cross-Cutting Engineering & Sandbox Guardrails (Apply to Every Milestone)

1. **Slang / SwiftShader rules**: never emit `[unroll]` in `.slang` (crashes SwiftShader's bundled SPIRV-Tools `LoopUnroller` → `MergeWithSuccessor`); after editing any imported `.slang` module, `touch` the importing entry `.slang` because `CMakeLists.txt:1125–1129` `DEPENDS` does not track module imports; query `VkFormatProperties` before using `RGBA16F` storage/color attachments.
2. **Build discipline**: `export PATH=/tmp/fenv/bin:$PATH`; `ninja -C Build/Editor -j 2 <explicit targets>` only (3.9 GiB RAM, 2 cores); never run full default target (`UnifiedSimulationCouplingValidation.cpp:327–330` unrelated failure) or concurrent ninjas; brace every `if` body in `else if` chains (`-Wdangling-else` caught the PatternStamp `mask` bug in M8).
3. **Memory honesty**: never silently downscale a requested bake/export resolution; either produce the exact requested dimensions or refuse with an explicit byte-budget diagnostic. Keep 8K SwiftShader runs banded with `k ≤ 2` targets (or honestly gated by heap query) so validators stay well under 3.9 GiB.
4. **Headless ImGui capture**: call `Io.Fonts->GetTexDataAsRGBA32(...)` after `EditorLifecycle::Initialize` (and `Io.FontDefault = nullptr` if rebuilt); feed `Io.AddMousePosEvent` after `NewFrame()`; for Sketcher/ComponentEditor/Pattern/Stamp captures ensure Vulkan submit hooks (`BeginFrame`/`EndFrame` or attached rasterizer) run before `RasterizeImGuiBatches`.
5. **Artifact & Git hygiene**: losslessly recompress generated PNGs with Pillow (`optimize=True, compress_level=9`, verify identical pixels — reduced 62.7 MB → ~3.4 MB in M8); remove untracked validator scratch image dirs unless intentionally committed; restore any touched tracked `Exhibits/Images/Lifecycle/*.png`; **commit + push every sub-milestone immediately** so sandbox recycles cannot wipe uncommitted work.
6. **Documentation**: update this plan's milestone ledger with commit hashes and validator exit codes after each milestone, then run `python3 Automation/BuildMarkdownViewer.py` to regenerate `Documentation/Plans/MarkdownStudioViewer.html`.

---

## 7. Decisions (Confirmed by User — `2026-12-04`)

1. **Bake ceiling** ✅ **4096 px standard max + 8192 px banded opt-in**: `BakeEnabledSlotLayout` + `BakeGutterJumpFloodCompute.slang` + 512-row `BakeBandRect` strip UV G-buffer (~600 MB working set @ 4K, ~2.0 GB @ 8K with 4 targets instead of 18 GB monolithic); honest heap-budget refusal, never silent downscale.
2. **Paint surface precision** ✅ **`RGBA8` colour/scalars + `RGBA16F` ORMH (16-bit Height)** with demand-allocated channel groups (~20 B/texel typical layer), runtime `VkFormatProperties` query, and documented fallback where fp16 storage is unavailable.
3. **Execution order** ✅ **C1 → B1 → B2/B3 → C2/C3 → P1..P4 → C4..C6**: fix disconnected Material Inspector/KPIs/Preset 12 + register unregistered dynamic-material validators first; then Pattern/Stamp true 4K PNG export and sparse/banded Bake (whose UV cue rasterization Track A reuses); then GPU layer-stack interpreter + 7 channel sources; then GPU Texture Paint; finally GI/Path-Tracer/transmissive preview, SceneWorld dynamic attachment, and the pixel-aware M8 census tier.
4. **Material authoring UI** ✅ **Layer-stack-first + all 7 HTML channel source modes** compiled into one `MaterialInstructionBuffer` SSBO; visual node/graph overlay remains deferred (`DynamicMaterialSystemPlan.md` M6).
