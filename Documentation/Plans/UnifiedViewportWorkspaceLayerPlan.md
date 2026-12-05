# Unified Scene Viewport & Outliner Workspace Layers Plan (Phase 0 — Mandatory Prerequisite)

> **Status**: 🚧 **In Execution (`2026-12-04`)** — ✅ **U1 COMPLETE** (`WorkspaceLayerRegister` + `GeometryRevisionRegister` + TOML codec + undo/redo + timeline-deferred retirement; `WorkspaceLayerValidation` **96/96 Passed, 0 Failed**, PNG sheet `Exhibits/Images/UnifiedViewport/00-WorkspaceLayerRegisterSheet.png`, Scene-vs-Sketcher mean abs pixel delta **31.00/255**). ⏭️ **Next: U2 (Outliner Workspace Layers UI & Multi-Select Drag)**. U3..U6 pending; Phase 1+ remains gated on U6.
> **Ordering Directive**: **This Phase 0 (`U1..U6`) MUST ship BEFORE `GpuPaintBakeResolutionMaterialRestorePlan.md` (`C1 → B1 → B2/B3 → C2/C3 → P1..P4 → C4..C6`).** Every later track is re-scoped to operate on **shared registered scene entities inside one viewport**, never on isolated per-workspace preview scenes.
> **Base Branch**: `arena/5d16e540-frontier` @ `1fefd93` (Shared Viewport Shell & ToolDeck M1–M8 complete; GPU Paint / Bake / Material plan approved subject to this prerequisite).
> **Vocabulary Compliance**: All proposed identifiers/filenames obey `Documentation/BannedWordsVocabulary.md` (no `map`, `cache`, `config`, `mesh`, `menu`, `frame`, `state`, `value`, `flag`, `mutation`, `tree`, `parent`/`child`, `node`, `data`, `card`, `badge`, `pill`, `bridge`, `pipeline`, `pass`, `stage`, `studio`, `recipe`, `snapshot`, `commit`, `compose`, `and` inside identifiers/filenames, or `Is*`/`Has*`/`Can*`). Existing repo symbols are quoted verbatim only as audit citations.

---

## 1. Direct Answer: "Are Surfels Added Automatically?"

**Short answer**: **Yes for newly placed geometry and rigid moves; NO (stale GI bug today) for in-place vertex/B-rep edits that keep the same `PyramidAsset*` address and triangle count; and surfels currently ignore painted UV albedo/emission.** MatCap and OpenPBR Direct render registered geometry immediately with zero surfel dependency. Phase 0 also adds a per-object **`SurfelGiEnabled`** boolean in the **Geometry Inspector** (default `true` on opaque geometry) so heavy WIP CAD/utility objects only bake/patch surfels when you want them to.

Exact mechanism in `SurfelGiRenderPass::RebuildSceneFieldIfNeeded` (`Engine/GeometricRaster/SurfelGi/SurfelGiRenderPass.cpp:1451–1535`):

| Edit on a Registered Scene Entity | Behaviour Today | Correct? | Phase 0 Fix (`U5`) |
| :--- | :--- | :---: | :--- |
| **New object placed in Scene** (`ClusterInstances.size()` grows, new `DynamicGeometryAssets` owner) | `TopoSig` changes → batch-resolves missing `SurfelLodForest` via LPT parallel bake (`SharedAccelerationBakeCache` → disk `.fslh`/`.FrontierBakePack`) → `8` warmup radiosity bounces | ✅ Automatic (brief first-bake hitch, cached thereafter) | Keep, gated by `SurfelGiEnabled`; add non-blocking async forest bake with progress indicator + immediate Direct PBR/GTAO fallback until ready |
| **Rigid gizmo move / rotate / scale** | Surfels live in **object-local space** per `PyramidAsset`; instance transform streams via `WorldSceneSyncBridge`; `AnyInstanceMoved` locks shadow sample `Xi` for 6 settle ticks then accumulates soft penumbra | ✅ Automatic, zero surfel rebake | Keep |
| **Sketcher B-rep / vertex reshape with same `PyramidAsset*` & same `Triangles.size()`** | `TopoSig` hashes **only** `(ClusterInstances.size(), BaseSpacingM, Inst.PyramidAsset* pointer, TransparentGlass, Triangles.size())` (`:1455–1465`), and `PyramidForestCache` is keyed by **raw `const ClusterPyramid*` pointer** (`:1513`) → **surfels stay at OLD vertex positions** | ❌ **Stale GI bug** | Add monotonic `GeometryContentRevision` per entity into `WorldSceneSpecification`; hash `(StableGeometryId, GeometryContentRevision)` instead of raw pointer; dirty-AABB surfel patch + forest rebake on release |
| **New `PyramidAsset` allocated at a recycled heap address with equal triangle count** | Same `TopoSig` & same pointer key → can false-hit old forest | ❌ **Aliasing hazard** | Generation-tagged `GeometryInstanceToken` + `GeometryContentRevision` key eliminates address reuse false-hits |
| **UV seam / unwrap / pack edit** | Positions & normals unchanged; surfels don't store UVs | ⚪ Positions stay valid | Store surfel UV set index + interpolated UV so surfel radiance can sample surface textures; UV-only edits refresh surfel material lookup without moving surfels |
| **Texture Paint albedo/emission or Dynamic Material edit** | `SurfelForestBakeRequest` takes only scalar **`DefaultMatSlot`** (`:1525`); painted UV albedo/emissive dissolve seams never tint surfel bounce | ❌ Missing texture GI | Surfels sample resolved entity albedo/emission at surfel UV (mip-biased texture read) during radiosity sweep; material/texture revision bumps irradiance refresh without re-seeding positions |
| **Transparent glass (`TransparentGlass`)** | Skipped from surfel forest (`:1505`) | ✅ By design | Keep (`SurfelGiEnabled` forced off for glass); handled by forward transmissive overlay |
| **Object with `SurfelGiEnabled = false`** *(new)* | N/A — all opaque geometry baked surfels unconditionally | 🆕 User control | Skip surfel seed/bake/patch & release surfel residency; object still renders Direct PBR + GTAO + CWBVH8/RT shadows & specular reflections and occludes in BVH |

---

## 2. Truthful Audit: Why Workspaces Currently Have Separate Viewports & Separate Scenes

| Subsystem | What Exists Today | Exact Evidence |
| :--- | :--- | :--- |
| **Integrated Editor (`EditorLifecycle`)** | Hosts **only `Scene` and `Fracture`** (`ActivateAuthoringWorkspace` rejects everything else). Fracture attaches **exactly one** selected scene object's `PolygonNetwork` (`"Select exactly one live scene geometry object"`), with no layer working set and no write-back of fractures to scene entities. | `EditorLifecycle.cpp:328–445`; `EditorLifecycle.h:76,521` |
| **Workspace Switching (`DesktopWorkspaceLaunch`)** | Clicking `UV`, `Material`, `Paint`, `Bake`, `Pattern`, `Stamp`, `Sketcher`, or `ComponentEditor` in ToolDeck **leaves the integrated editor** and constructs a **separate `HeadlessWorkspaceDockContainer` + separate `ContentBrowser` + separate `ControlCentrePanel` + separate Outliner/Inspector + separate scene & camera** per workspace. | `DesktopWorkspaceLaunch.cpp:676–710`, `:922–960` (UV), `:1186–1215` (Material), `:1489–1521` (surface switch) |
| **Per-Workspace Study Geometry** | UV loads `SampleAssetPreset::ControlledIntegrator` (its own car copy); Paint & Bake call `StudyGeometryBuilder::ConstructStudioStudy` (Utah Teapot etc.); Material renders its own analytic shaderball/cloth/box/plane; Sketcher owns an isolated `SketcherDocument`; Fracture standalone loads a torus. Edits in one workspace **never** appear in Scene or sibling workspaces without manual file export/import. | `UVWorkspaceSession.cpp:138,282`; `TexturePaintSession.cpp:995`; `BakingWorkspaceSession.cpp:218`; `MaterialPreviewRenderer.cpp`; `SketcherWorkspaceHost.cpp` |
| **MatCap in World Renderer** | **Already implemented & fast**: `WorldRenderEngine::MatCap` (`0.68 ms` GPU, `1,180–1,380 FPS` on RX 9060 XT), channels `0=Clay, 1=Ceramic, 2=Metallic, 3=Normal`, contact/soft shadows, cavity shading (`MatcapCavityEnabled`, `MatcapCavityStrength`). Already selectable in Scene's Row 2 Render selector. | `TieredWorldRenderSequence.h:44,120–123`; `TieredWorldRenderSequence.cpp:324,750–835`; `EditorLifecycle.cpp:2787,4530,4780`; `SurfelGiCompletionReport.md` |
| **Outliner** | Already has folders (`ConstructFolder`), Ctrl/Shift multi-select (`SelectedTokens`), `GroupSelectionIntoFolder`, `AttachToEnclosure`, `RepositionRelativeToTarget` (`Before`/`Inside`/`After`), per-entry `Locked`, `VisibilityEnabled`, `BoundClusterInstanceOrdinal`. **Gaps**: (1) drag at `OutlinerPanel.cpp:1864` moves only `PressedRowToken` (ignores multi-selection); (2) drag/re-enclosure has **no lifecycle edit sink**, so world hierarchy poses & undo don't observe Outliner drags; (3) no workspace-access mask or active-layer concept. | `OutlinerPanel.h:99–265`; `OutlinerPanel.cpp:527–700,1864`; `EditorLifecycle.cpp:1295` |
| **World Instance & Geometry Ownership** | `Engine/World/` has generation-tagged `InstanceToken`, SoA `WorldTransformStorage`, and `WorldSceneSyncBridge`. `ShowcaseWorldSceneBundle` owns `GeometryAssets[8]` + `DynamicGeometryAssets` (`unique_ptr<ShowcaseGeometryAsset>{PolygonNetwork Network; ClusterPyramid Pyramid;}`). `SynchronizeShowcaseGallerySceneLive` rebuilds changed primitives via `BuildShapeGeometryAsset` **but push_backs retired `unique_ptr`s forever** (`:3086`) to keep raw `PyramidAsset*` pointers alive — unbounded memory growth across edits. | `WorldInstanceRegister.h`; `WorldSceneSyncBridge.cpp`; `ShowcaseGalleryScene.h:48–52,115–130`; `ShowcaseGalleryScene.cpp:2818,3076–3092` |
| **Existing Converters to Reuse** | B-rep → surface: `TessellateBody(ModelPartition, BodyToken, TessellationSettings)` → `TessellationOutcome{PolygonNetworkStructure Complex, TriangleFaces, Edges}`. `PolygonNetwork` has `AppendFace`, `LinkOppositeEdges`, `RecomputeNormals`, `MarkDihedralSharpSeams`, `ExtractParameterizedUVStream()` / `ApplyParameterizedUVStream()`. Fracture already accepts `AttachPolygonNetwork`. | `BodyTessellation.h:72–89`; `StlExchange.cpp:127`; `PolygonNetwork.h:120–145`; `EditorLifecycle.cpp:431` |

---

## 3. Core Product Model

### 3.1 One World, One 3D Viewport, One Shell

**Every hosted workspace lives inside `EditorLifecycle`** sharing engine resources: **one** `VulkanInterchange` device & shader set, **one** live `ShowcaseWorldSceneBundle`, **one** `EditorCamera` (`PerspectiveCameraBasis`), **one** `OutlinerPanel`, **one** Inspector column, **one** `ContentBrowserDrawer`, **one** `ControlCentrePanel`, **one** dock container, **one** cross-workspace undo ledger, and **one** centre 3D viewport surface (`ViewportPanel` + shared 192 px `ToolDeckViewportFrame`). `DesktopWorkspaceLaunch` never spins up per-workspace docks/scenes on ToolDeck switch (`--standalone=<ws>` survives only as an explicit developer CLI diagnostic).

Switching workspaces (via ToolDeck Row 3 workspace selector or ControlCentre tabs) **only** swaps:
1. **Active `WorkspaceCanvasAdapter`** — routes canvas pointer/wheel/key input into Select/Sketch/UV/Paint/Material-impact/Bake-inspect/Fracture-impact/Component gizmos on the **same** world surface.
2. **`ToolShelf` host** (`Scene` · `Sketcher` · `UV` · `Paint` · `Material` · `Bake` · `Fracture` · `Component` · `Pattern` · `Stamp`) — all 329 M8 directives preserved verbatim.
3. **Viewport shading policy** — default render engine + MatCap channel + overlay kit (§4), overridable by the user at any time via Row 2 Render selector.
4. **Workspace overlay & optional 2D projection sheet** — B-rep edges/handles, UV wireframe/stretch heat, brush cursor, cage, fracture energy legend, etc., projected from the **same `EditorCamera`** onto the **same** depth buffer.

**Camera & selection continuity rule**: orbit/pan/zoom/selection are shared. Opening Sketcher or UV never resets camera or jumps to a different specimen. Auto-framing happens **only** on explicit `F` (`focus-selection` / `fit`) or double-clicking a layer folder.

### 3.2 Two Distinct Layer Levels (No Naming Collision)

| Level | Name | Scope | Examples | Stored In |
| :--- | :--- | :--- | :--- | :--- |
| **Level 1 — Scene Organization** | **Workspace Layer Folder** | Groups **world entities** (whole objects / assemblies) and grants **which workspaces may access them**; each authoring workspace renders & edits **only its active layer(s)** — all other objects are hidden. **Scene is the sole unfiltered workspace** (shows all objects; primary home for layer assignment) | `Car Exterior + Wheels` (CAD+Scene+UV+Paint+Material+Bake), `Car Interior` (Scene+UV+Paint), `Environment` (Scene only) | `Engine/World/WorkspaceLayerRegister.{h,cpp}` (serialized in `.projectspace` / level document) |
| **Level 2 — Intra-Document Stack** | **Authoring Stack Layers** | Layers **inside** an entity's material/paint/vector document, or UV importance-space groups inside one `PolygonNetwork` | Material `FinishLayer`/`ProceduralFieldLayer`; Paint `Material Layer 8`; Pattern `Noise-Scaled Dots`; UV `Body Coat Hero 55%` allocation group | Existing `MaterialWorkspaceSession`, `TexturePaintSession`, `PatternStampStackSession`, `UVWorkspaceSession` — unchanged semantics, now keyed by **selected scene entity** |

They compose: **Outliner Workspace Layer** selects *which entities* the workspace edits (e.g. `Car Exterior + Wheels`) → **selection within active layer** picks the target entity (`ControlVehicle Body`) → **Intra-Document Stack** picks which paint/material/UV layer on that entity is being edited.

### 3.3 Workspace Layer Data Model (`Engine/World/WorkspaceLayerRegister.{h,cpp}`)

```text
WorkspaceLayerToken        : { uint32_t SlotIndex; uint32_t Generation; }   // 0 = Invalid/Unassigned
WorkspaceAccessMask        : uint32_t bitmask over WorkspaceAccessBit
  SceneBit=1<<0, SketcherBit=1<<1, UvBit=1<<2, PaintBit=1<<3, MaterialBit=1<<4,
  BakeBit=1<<5, FractureBit=1<<6, ComponentBit=1<<7  (SceneBit always implied for rendered world entities)

WorkspaceLayerFolderEntry  : { Token, EnclosingLayerToken, Title, Tint,
                               AccessMask, VisibilityEnabled, Locked,
                               OrderedMemberEntities: vector<InstanceToken / OutlinerSlotToken> }

InstanceLayerAssignment      : { PrimaryLayerToken, AdditionalLayerTokens (optional multi-layer membership),
                               WorkspaceOverrideMask (0 = inherit from enclosing layer folders) }

WorkspaceLayerReading      : per ToolDeckHostSurface {
                               OrderedActiveLayers,         // active layer(s) ONLY; [0] = primary target (single by default;
                                                            // Ctrl-click layer radio adds secondary active layers)
                               WorkspaceVisibilityFiltered  // false for Scene (unfiltered); true for all authoring workspaces
                             }

InstanceLayerAssignment (SurfelGiRequested + GlassSurface)         : per geometry entity {
                               SurfelGiEnabled = true       // Geometry Inspector boolean (forced false for TransparentGlass)
                             }
```

**Access & visibility rules (Confirmed by User)**:
- **Effective workspace access**: an entity can be made active in workspace `W` iff `(EffectiveWorkspaceMask(Entity) & Bit(W)) != 0`. Effective mask = union of enclosing layer `AccessMask`s ∪ entity `WorkspaceOverrideMask` (with explicit `RestrictToEnclosingLayer` option per entity). Unassigned entities carry `SceneBit` until assigned in Scene.
- **Scene workspace = UNFILTERED**: Scene renders every world entity (subject only to normal world eye visibility / M7 isolate), regardless of layer membership or workspace mask. Unassigned entities appear under an `Unassigned` Outliner group so the user can multi-select and drag them into layers. Scene is the primary layer-assignment home.
- **Authoring workspaces (`Sketcher`, `UV`, `Paint`, `Material`, `Bake`, `Fracture`, `Component`) = ACTIVE LAYER(S) ONLY**:
  - Only entities belonging to `OrderedActiveLayers` **and** visible in world are rendered, pickable, and passed to solvers/overlays.
  - **All other objects are hidden** in that workspace — no ghost geometry, no background clutter (e.g. in Sketcher on `Car Exterior + Wheels`, `Car Interior` and `Environment` are completely hidden).
  - This workspace-local filter is applied in `WorldSceneSyncBridge` / visibility upload **without mutating authored `VisibilityEnabled`**: returning to **Scene** restores the full world exactly as authored.
  - Clicking a layer's radio sets it as the sole active layer; `Ctrl`-click adds/removes secondary active layers (`OrderedActiveLayers[0]` remains the default target for single-entity tools like Material inspect or UV 1001 focus; multi-active supports UV pack across `Exterior + Wheels`, multi-object Paint, multi-object Fracture).
  - Empty-state honesty: if no assigned active layer exists on entering workspace `W`, auto-activate the first compatible layer containing the current Scene selection; if none exists, show an empty viewport with a centre hint `No layer assigned to <Workspace> — select objects in Scene → Assign to Layer → enable <Workspace>` (all geometry-dependent deck tools honestly gated).
- **Reorder**: dragging entities/layers reorders evaluation priority (e.g. Paint stencil order across entities sharing a UDIM atlas, Bake low-poly priority, Outliner display order) without duplicating geometry.
- **Deletion safety**: deleting a **Workspace Layer Folder** defaults to *Ungroup entities* (move members to enclosing layer / `Unassigned`); *Delete layer + members* requires explicit confirmation and is one undo step.

### 3.4 Outliner UX (`OutlinerPanel.{h,cpp}` + `EditorLifecycle`)

1. **Header**: `Outliner` KPI capsules (`Visible`, `Hidden`) + **`+ Layer`** capsule alongside `+` construct; filter strip gains **Layer / Workspace** filter chips (`All` · `Active Layer` · `CAD` · `UV` · `Paint` …).
2. **Layer rows**: folder icon tinted by `Tint`, title, subtitle `8 entries · CAD UV Paint`, right-aligned controls:
   - **Active-layer radio dot** (in authoring workspaces: click = sole active layer, `Ctrl`-click = toggle secondary active layer; double-click = set sole active + frame `F`. Shown as assignment indicator in Scene).
   - **Workspace chip strip / `…` popover** (`Assign Workspaces`): checklist with each workspace's Lucide icon + tri-state (checked / mixed when nested members differ / unchecked).
   - **Eye** (world visibility in Scene; in authoring workspaces non-active layers are always hidden regardless of eye, and active-layer eye reflects authored world visibility) + **Lock**.
3. **Multi-select drag-and-drop**:
   - `Ctrl`-click toggles membership, `Shift`-click selects range; dragging **any selected row** drags **all selected rows** (fixes single-row drag at `OutlinerPanel.cpp:1864`) with drag ghost `5 entries → Car Exterior + Wheels`.
   - Drop **onto folder body** (`InsideTarget`) assigns `PrimaryLayerToken` (or adds membership with `Alt` held for multi-layer membership); drop **on top/bottom edge** (`Before`/`After`) reorders inside target layer; drop onto **workspace chip / ToolDeck workspace icon** toggles that workspace's access bit.
   - Right-click sheet: `New Layer from Selection`, `Assign to Layer ▸`, `Assign Workspaces ▸` (`Scene`, `CAD / Sketcher`, `UV`, `Texture Paint`, `Material`, `Bake`, `Fracture`, `Component`, `All`), `Set Active Layer`, `Isolate Layer`, `Lock / Unlock`.
4. **Authoritative edit sink**: new `OutlinerPanel::ConfigureHierarchyEditSink(std::function<bool(const OutlinerHierarchyEditDirective&)>)` fired on every `AttachToEnclosure` / `RepositionRelativeToTarget` / `GroupSelectionIntoFolder` / layer assignment so `EditorLifecycle` updates `WorkspaceLayerRegister`, `ShowcaseWorldAssetEntry::ParentStableIdentifier`, world-space-preserving local transforms (`HierarchyPoseSnapshots`), and the **shared editor undo stack** atomically (one drag = one undo entry).
5. **Geometry Inspector (`SurfelGiEnabled`)**: selecting one or more geometry entities (or a layer folder) exposes **`Enable Surfel GI` (`SurfelGiEnabled`, default on for opaque surfaces, forced off for glass)** + `Apply to Entire Layer`, alongside live surfel count / bake status. Multi-selection uses tri-state checkbox semantics.

### 3.5 User's Car Walkthrough (Acceptance Scenario)

1. In **Scene** Outliner, select `ControlVehicle Body` + `WheelFL` + `WheelFR` + `WheelRL` + `WheelRR` → drag onto **`Car Exterior + Wheels`** → `Assign Workspaces`: **Scene + CAD + UV + Paint** (+ Material/Bake as needed).
2. Select seats/dash → **`Car Interior`** → **Scene + UV + Paint**. Ground/city → **`Environment`** → **Scene**.
3. Click **Sketcher** in ToolDeck: same camera & car position; render switches to **MatCap Clay + B-rep edges**; `Car Exterior + Wheels` is the **only** visible layer; `Car Interior` and `Environment` are **completely hidden**. Extrude a new spoiler → live world entity updates immediately (surfels deferred if `SurfelGiEnabled` is off on WIP CAD, or patched on release if on).
4. Click **UV**: same camera & car; **MatCap Ceramic + UV wireframe/checker** on `Car Exterior + Wheels`; press `Tab`/`UV Sheet` to open the 2D UV canvas for the active layer's UDIM set; edits write directly to the same entities' `PolygonNetwork` UVs.
5. Click **Paint**: same camera; **OpenPBR Direct** (instant PBR on registered geometry); brush paints directly on `Car Exterior + Wheels` body/wheels; `Car Interior` unchecked/hidden; wheels + body are the only visible objects — one manageable layer.
6. Click **Scene**: **unfiltered world** in **Surfel GI PBR** — `Exterior + Interior + Environment` all reappear with identical camera pose, painted albedo, UVs, and new CAD spoiler — surfels patched per §5 for every entity with `SurfelGiEnabled`.

---

## 4. Per-Workspace Viewport, Shading & Geometry Round-Trip Contract

| Workspace | Default Shading on Shared 3D Viewport | PBR Available? | Overlay / 2D Projection | Live Geometry Round-Trip (`U3`/`U4`) |
| :--- | :--- | :---: | :--- | :--- |
| **Scene** *(unfiltered — no layer hiding)* | **Surfel GI PBR** (user-selectable OpenPBR Direct / MatCap / PT); shows **all** world objects & `Unassigned` group | ✅ Full GI (per-object `SurfelGiEnabled`) | Gizmos, ruler/angle/area, marquee/lasso; layer assignment drag/drop | Authoritative owner (`ShowcaseWorldSceneBundle`); primary layer-assignment home |
| **Sketcher (CAD)** | **MatCap Clay + contact shadow + cavity + B-rep feature edges** | ✅ Toggle (`OpenPbr Direct` zero-GI; `Surfel GI` once patched) | B-rep edge/handle/dimension/section overlays projected via shared `EditorCamera`; construction planes; **active layer(s) only — all other objects hidden** | Entity holds optional `BRepAuthoringLink` (`ModelPartition` + `BodyToken` ↔ entity slot). During drag: `TessellateBody` at interactive sag → updates `GeometryInstanceToken` `PolygonNetwork` + `ClusterPyramid`; on release: exact sag + `MarkDihedralSharpSeams` + `GeometryContentRevision++`. Non-B-rep entities stay selectable as boolean/section references |
| **UV** | **MatCap Ceramic (or Clay) + UV wireframe**; Checker / Stretch / Texel density debug channels | ✅ Toggle (`OpenPbr Direct`) | UV island/seam/pin overlay on active-layer 3D surfaces only (all other objects hidden); **2D UV canvas** opens on demand as centre-column `UV Sheet` tab or left-half split of the **same** active layer (never a second 3D scene; single shared selection) | Reads/writes each active-layer entity's `ShowcaseGeometryAsset::Network` via `ExtractParameterizedUVStream` / `ApplyParameterizedUVStream`; multi-entity layer packs entities into UDIM tiles (1001 = active/selected entity by default, or shared 1001 atlas opt-in with texel-budget allocation); world PBR preview immediately shows checker/material with new UVs |
| **Texture Paint** | **OpenPBR Direct** (instant full PBR on registered geometry) + brush ring | ✅ Default; `Surfel GI` optional | 3D world-space brush cursor, mirror plane, stencil preview, part/isolate HUD | Ray-pick against `ClusterInstances` restricted to active Paint layer → `(InstanceToken, local UV, world normal)` → dab into **that entity's** `PaintLayerEntry` GPU surface set (`U4` CPU parametric first, `P1..P4` GPU surfaces); world `OpenPbrDirect` material resolve samples entity stacked textures; **no teapot substitution** |
| **Material** | **OpenPBR Direct (No GI)** default for 120 Hz slider response | ✅ Default; `Surfel GI` / `PT` toggles | Active-channel isolate, impact ripple at picked surface point, UV checker | Edits the assigned `SurfaceMaterial` / `DynamicMaterialSpecification` slot of selected entities in active Material layer; shaderball/cloth remain available only as **spawnable primitive entities** in a `Material Swatches` layer if user wants swatches, never a separate viewport |
| **Bake** | **MatCap Clay / OpenPBR Direct** + `Result / Low / High / Cage / Errors-heat` debug overlays | ✅ Toggle | Ray cage wireframe, texel coverage & error heat on the actual scene entity; 2D baked-channel inspector sheet on demand | Low surface = selected entity(s) in active Bake layer; High surface = linked high-detail entity layer (e.g. B-rep / sculpt reference layer assigned to Bake) or built-in study pair fallback only when scene has no pair; output writes to entity texture slots |
| **Fracture** | **MatCap / OpenPBR Direct** + energy heat legend | ✅ Toggle | Impact target gizmo, fracture piece outlines, timeline scrub | Generalize `AttachSelectedSceneGeometryToFracture` (`EditorLifecycle.cpp:328`) from exactly-one token to **active Fracture layer entities** (multi-object wall/assembly); baked fragments write back as nested world entities under a `Fractured` layer |
| **ComponentEditor** | **OpenPBR Direct / Lit** + 7 inspection channels | ✅ Default | Component pivot/constraint/spring/collider helpers on live world placement | Edits `ComponentSpace` class bound to selected world placement in active Component layer; instance transform overrides stay sparse in `ComponentWorldPlacement` (existing M6 behavior) |
| **Pattern / Stamp (2D)** | 2D vector canvas document tab **inside the same centre column** (no separate window/dock/browser); optional `Preview on Selection` renders tile/relief live onto selected 3D entity in shared 3D viewport | ✅ Via `Preview on Selection` | 2D tile grid / alpha checker in centre tab | Exports `.VectorSpace` / SVG / PNG and feeds Material `ActivePattern` & Paint stamp tips via ContentBrowser; 4K export fix `B1` unchanged |

---

## 5. Architecture & New Files (All Vocabulary-Compliant)

| New / Modified Path | Responsibility |
| :--- | :--- |
| `Engine/World/WorkspaceLayerRegister.{h,cpp}` *(new)* | SoA storage for `WorkspaceLayerFolderEntry`, `InstanceLayerAssignment`, `InstanceLayerAssignment (SurfelGiRequested + GlassSurface)` (`SurfelGiEnabled`), per-workspace `WorkspaceLayerReading` (`OrderedActiveLayers`; Scene unfiltered); effective access/active-layer visibility/lock queries; undoable edit commands (`AssignInstancesToLayer`, `AssignLayerWorkspaces`, `ReorderLayerMembers`, `AssignActiveLayer`, `ConstructLayerFromSelection`); serialization codec into `.projectspace` / level TOML |
| `Engine/World/GeometryRevisionRegister.{h,cpp}` *(new)* | Generation-tagged `GeometryInstanceToken` table owning `ShowcaseGeometryAsset` (`PolygonNetwork` + `ClusterPyramid`), monotonic `GeometryContentRevision`, `UvRevision`, `SurfaceTextureRevision`, optional `BRepAuthoringLink`, optional `PaintStackDocumentLink`; **timeline-deferred retirement** of replaced GPU/pyramid payloads once `VulkanInterchange` timeline tick passes (eliminates raw-pointer aliasing AND the `DynamicGeometryAssets.push_back` retirement leak at `ShowcaseGalleryScene.cpp:3086`) |
| `Engine/World/WorldSceneSyncBridge.{h,cpp}` *(extend)* | Publish `GeometryContentRevision`, `SurfaceTextureRevision`, `SurfelGiEnabled`, and workspace visibility filtering (Scene = all authored-visible entities; authoring workspaces = active-layer members only, never mutating authored `VisibilityEnabled`) into `WorldSceneSpecification` / `RigidClusterInstance` |
| `Engine/Lifecycle/UnifiedWorkspaceViewportHost.{h,cpp}` *(new)* | Lives **inside `EditorLifecycle`**; owns the single centre `ViewportPanel` surface + `ToolDeckViewportFrame`; holds `WorkspaceCanvasAdapter*` registry; applies per-workspace default `WorldRenderEngine` policy **only on workspace entry** (user override respected until next explicit switch); forwards M7 navigation/picking when canvas adapter doesn't consume input |
| `Engine/Workspaces/Shared/WorkspaceCanvasAdapter.h` *(new)* | Interface: `ActivateReading(const WorkspaceLayerReading&)`, `PresentOverlay(PixelSpace&, const PerspectiveCameraBasis&)`, `HandleCanvasPointer(...)`, `HandleCanvasKey(...)`, `SynchronizeFromWorld(...)`, `FlushToWorld(...)`; implemented by thin adapters over existing sessions (`SketchCanvasAdapter`, `UvCanvasAdapter`, `PaintCanvasAdapter`, `MaterialCanvasAdapter`, `BakeCanvasAdapter`, `FractureCanvasAdapter`, `ComponentCanvasAdapter`) |
| `Engine/Components/Panes/OutlinerPanel.{h,cpp}` *(extend)* | Layer rows + `Unassigned` group in Scene, active-layer radio (Ctrl multi-active), workspace assignment popover, multi-selection drag, `ConfigureHierarchyEditSink` |
| `Engine/Editor/Inspectors/` geometry entity inspector *(extend)* | `Enable Surfel GI` (`SurfelGiEnabled`) boolean + `Apply to Entire Layer` + surfel residency/status readout (single & multi-entity / layer selection) |
| `Engine/Lifecycle/EditorLifecycle.{h,cpp}` *(extend)* | Expand `EditorAuthoringWorkspace` to all hosted workspaces; mount all workspace panes as tabs/sheets on the **one** dock; own shared undo ledger across Scene + Layer + Sketch + UV + Paint + Material edits |
| `Engine/Lifecycle/DesktopWorkspaceLaunch.cpp` *(modify)* | Route ToolDeck workspace switches into `EditorLoopPtr->ActivateAuthoringWorkspace(...)` instead of spinning up isolated docks; retain `--standalone=<ws>` as an explicit developer/validator diagnostic mode only |
| `Engine/GeometricRaster/SurfelGi/SurfelGiRenderPass.{h,cpp}` + surfel `.slang` *(extend, `U5`)* | Key `TopoSig` & `SurfelForestRepository` (renamed from pointer-keyed `PyramidForestCache`) by `(StableGeometryId, GeometryContentRevision, QuantSpacing)`; skip & release entities with `SurfelGiEnabled == false`; dirty world-AABB surfel patch list; surfel UV attributes + mip-biased albedo/emission sampling from entity surface textures during radiosity sweep |

---

## 6. Surfel GI Update Policy for Live Authoring (`U5`)

**Principles (Confirmed by User)**: editing must **never** block on GI; surfel work is **opt-out per object** via the Geometry Inspector's **`SurfelGiEnabled`** boolean (default `true` on opaque geometry, forced `false` on glass, bulk-assignable per layer). MatCap (`0.68 ms`) and OpenPBR Direct render edited registered geometry on the very next tick.

1. **`SurfelGiEnabled == false`** (user unchecked in Geometry Inspector, or glass): zero surfel seeding, baking, caching, or patching for that entity; any resident forest for its slot is released. The entity still renders **Direct PBR + GTAO + CWBVH8/RT shadows & specular reflections** and still occludes rays in BVH. Ideal while sculpting/WIP CAD-editing a heavy object or layer.
2. **Toggling `SurfelGiEnabled` ON** (object or whole layer): seeds/patches that entity asynchronously via LPT forest bake / local patch with an honest `Patching surfels` Inspector/Outliner status while Direct PBR + GTAO shades immediately; cached `(StableGeometryId, GeometryContentRevision)` forest hits are instant.
3. **While in MatCap or OpenPBR Direct** (Sketcher / UV defaults, Paint / Material defaults): zero surfel recompute runs during edits even when `SurfelGiEnabled == true`; only `GeometryContentRevision` / `SurfaceTextureRevision` advance, so switching back to Scene GI patches exactly once from the latest revision.
4. **While Surfel GI is active and `SurfelGiEnabled == true`** (Scene default, or PBR+GI toggled in Sketch/UV):
   - **During drag / slider scrub**: render with **Direct PBR + GTAO** immediately on edited entities (old surfel contribution inside the dirty AABB is masked out so stale bounce never lingers); enqueue dirty local AABB.
   - **On release / ≤150 ms idle**: budgeted **local surfel patch** re-seeds surfels inside the dirty local-space voxel set (cap e.g. `≤ 256` surfels/tick, time-sliced) + runs `8` local warmup bounces restricted to affected cascade tiles, blending irradiance over `4–6` ticks to avoid popping.
   - **Large topology rebuild** (>25% of triangles changed or whole new B-rep body): async LPT forest bake via existing `SharedAccelerationBakeCache` (persisted to `.fslh` keyed by content hash, so re-opening or undoing to a prior revision is instant); small `Pending GI · patching <object>` indicator shows honest status while Direct PBR + GTAO covers the gap.
   - **Paint / Dynamic Material albedo or emission edit**: `SurfaceTextureRevision++` invalidates **only surfel radiance lookup** (surfel positions/normals unchanged) → irradiance re-converges in `2–4` ticks with zero re-seeding. Painted red car door or emissive dissolve seam now actually bounces red/cyan light onto the ground.

## 7. Execution Milestones (commit + push after each)

1. ✅ **U1 — Layer & Geometry-Revision Foundations (`Engine/World/`) — COMPLETE**:
   - **Shipped**: `Engine/World/WorkspaceLayerRegister.{h,cpp}` (`WorkspaceLayerToken{SlotIndex,Generation}`, `InstanceLayerAssignment` with `QuerySurfelGiEnabled() = SurfelGiRequested && !GlassSurface`, `WorkspaceLayerReading::OrderedActiveLayers`, Scene-unfiltered vs authoring active-only queries, enclosing-mask inheritance + per-instance override/restrict, `AddSecondaryLayer` Alt links, `Before`/`Inside`/`After` ordering, lock/visibility inheritance, ungroup vs `DeleteOwnedInstances` subtree teardown, 64-checkpoint exact-order undo/redo, strong-guarantee `<toml++/toml.hpp>` codec) and `Engine/World/GeometryRevisionRegister.{h,cpp}` (`GeometryInstanceToken{SlotIndex,Generation}`, monotonic `StableGeometryId` + `GeometryContentRevision` / `UvRevision` / `SurfaceTextureRevision`, pointer-free `SurfelForestLookupKey`, `ComputeSurfelPositionSignature` / `ComputeSurfelRadianceSignature`, timeline-deferred `AdvanceTimeline` release callbacks). Both registered in `CMakeLists.txt` + `frontier_register_exhibit(WorkspaceLayerValidation ...)`.
   - **Validator result (`2026-12-04`)**: `Exhibits/WorkspaceLayerValidation.cpp` → **Passed=96 Failed=0**, zero compiler warnings. Covers car 3-layer study (11 instances: `Exterior+Wheels` 5, `Interior` 3 incl. glass, `Environment` 2, `Unassigned` Prop 1), Scene unfiltered=11 vs Sketcher active-only=5 vs UV Ctrl multi-active=8 vs Fracture gated=0, mask inheritance/override/restrict, Alt links without duplicate visibility, cycle refusal, lock/visibility gating, glass-forced Surfel OFF + bulk layer toggle, ungroup vs subtree delete with secondary-link purge, TOML byte-identical round-trip + corrupt-input strong guarantee, 20-step undo/redo exact document hash match, 100× same-size vertex rebuild (`GeometryContentRevision=102`, peak in-flight retired **128 KiB** ≤ 2-tick bound, post-drain **0 KiB**, 101/101 retired payloads released once), recycled slot gets new generation AND new `StableGeometryId`.
   - **Pixel readback sheet**: `Exhibits/Images/UnifiedViewport/00-WorkspaceLayerRegisterSheet.png` — Scene-vs-Sketcher viewport mean abs delta **31.00/255**; Seats footprint gold in Scene (`R>150,G>110`) vs Body red in Sketcher (`G<80`, zero ghost interior); bounded vs unbounded retired-byte plot.
2. **U2 — Outliner Workspace Layers UI & Multi-Select Drag**:
   - `+ Layer`, layer rows (radio active dot, eye, lock, workspace chips/popover), tri-state workspace checklist, multi-select drag (`Inside`/`Before`/`After` + Alt multi-membership), right-click sheets, `ConfigureHierarchyEditSink` wired into world hierarchy poses + shared undo.
   - **Validator**: `Exhibits/OutlinerWorkspaceLayerValidation.cpp` — headless ImGui mouse drag of 5 selected car parts from `Unassigned` in Scene into `Car Exterior + Wheels`, workspace bitmask toggle via popover, active-layer radio (single + Ctrl multi-active), reorder, ungroup vs delete-members protection, world local-transform preservation on re-enclosure, Geometry Inspector `SurfelGiEnabled` single/multi/layer toggle; PNG proofs `Exhibits/Images/UnifiedViewport/01-OutlinerLayerAssign.png`, `02-OutlinerMultiDrag.png`.
3. **U3 — Single Unified Viewport for Scene + Sketcher (MatCap) + UV (MatCap)**:
   - `UnifiedWorkspaceViewportHost` + `WorkspaceCanvasAdapter` inside `EditorLifecycle` (all workspace resources owned by `EditorLifecycle`, one `VulkanInterchange`); `DesktopWorkspaceLaunch` ToolDeck switching stays inside `EditorLoopPtr`; authoring workspaces hide all non-active-layer objects while Scene renders unfiltered; `SketchCanvasAdapter` (`TessellateBody` → `GeometryInstanceToken`) & `UvCanvasAdapter` (`PolygonNetwork` UV stream round-trip + on-demand 2D UV sheet tab/split); MatCap Clay/Ceramic defaults + PBR toggle; shared camera/gizmo/selection.
   - **Validator**: `Exhibits/UnifiedViewportSwitchValidation.cpp` — switch `Scene → Sketcher → UV → Paint → Material → Scene` 10×: **same `ShowcaseBundle*` address, same `EditorCamera` pose (≤1e-5), same selected `InstanceToken`s, one dock, one ContentBrowser, zero heap growth beyond budget**; Sketcher extrude changes live world triangle count & UV face count in the same tick; PNG proofs `03-SketcherSharedMatCap.png`, `04-UvSharedMatCap.png`, `05-UvSharedPbrToggle.png`.
4. **U4 — Paint, Material, Bake, Fracture & Component on Shared Scene Layers**:
   - Bind all remaining adapters to active-layer scene entities (retiring hardcoded teapot/shaderball/torus defaults whenever a scene layer/selection exists); generalize Fracture attach beyond single-selection; Bake low/high from scene layers; Material & Paint edit live entity surface slots visible in Scene immediately.
   - **Validator**: `Exhibits/SharedLayerRoundTripValidation.cpp` — one round-trip on `Car Exterior + Wheels`: CAD adds spoiler → UV auto-marks sharp seams & unwraps → Paint stamps red stripe → Material adjusts clearcoat → Bake bakes normal/AO from B-rep high to live low → Scene shows every change without file export/import; PNG proofs `06-PaintSharedCarLayer.png`, `07-MaterialSharedCarLayer.png`, `08-BakeSharedCarLayer.png`.
5. **U5 — Surfel GI Revision Invalidation, Dirty-AABB Patching & Textured Bounce**:
   - `(StableGeometryId, GeometryContentRevision)` forest keys; Direct PBR + GTAO during drag with stale-AABB mask; budgeted local surfel patch on release/idle; surfel UV albedo/emission sampling on `SurfaceTextureRevision`.
   - **Validator**: `Exhibits/SurfelLayerInvalidationValidation.cpp` — (a) move vertices **keeping identical triangle count & slot index** with `SurfelGiEnabled = true` → surfel GI readback changes (fails on pre-U5 code); (a2) toggle `SurfelGiEnabled = false` → zero forest allocation/patch work & immediate Direct PBR + GTAO fallback; toggle back on → patch resumes; (b) recycled slot generation → zero stale forest hit; (c) paint white wall → saturated red → indirect irradiance on adjacent floor shifts red within budgeted settle ticks; (d) async forest pending → honest indicator + zero frame stall > budget. PNG proofs `09-SurfelBrepEditBeforeAfter.png`, `10-SurfelPaintedBounce.png`.
6. **U6 — End-to-End Unified Workspace Census & Shell Reconciliation**:
   - `Exhibits/UnifiedWorkspaceLayerEndToEndValidation.cpp` + extend M8 `ToolDeckDirectiveValidation` with a **shared-scene tier**: all 329 directives still pass (`Noop=0`), Outliner layer assignment gates tools honestly when active layer has 0 compatible entities (e.g. `Environment` in Sketcher → solid/edit tools gated with visible reason `Assign a geometry layer to Sketcher`), keyboard single-fire preserved under unified adapter routing; final showcase PNG set `Exhibits/Images/UnifiedViewport/`.

---

## 8. Revised Master Execution Order (Phase 0 Gates Everything)

```text
PHASE 0 (THIS PLAN — PREREQUISITE)
  U1 Layer & Geometry-Revision Registers
  → U2 Outliner Layer UI + Multi-Select Drag + Hierarchy Edit Sink
  → U3 Unified 3D Viewport: Scene + Sketcher (MatCap/PBR) + UV (MatCap/PBR + 2D Sheet)
  → U4 Paint + Material + Bake + Fracture + Component bound to Shared Scene Layers
  → U5 Surfel GI Revision Keys + Dirty-AABB Patching + Textured Surfel Bounce
  → U6 End-to-End Unified Layer Validation + M8 Shared-Scene Census Tier

PHASE 1+ (GpuPaintBakeResolutionMaterialRestorePlan.md — RE-SCOPED ONTO UNIFIED SCENE)
  → C1 Material Inspector bound to live entity SurfaceMaterial + KPIs + Preset 12 + register validators
  → B1 Pattern/Stamp true 4096 PNG export
  → B2/B3 Sparse enabled slots + Jump-Flood dilation + banded 4096/8192 bake on active Bake layer entities
  → C2/C3 GPU layer-stack instruction SSBO + all 7 HTML channel sources applied to active Material layer entities
  → P1..P4 Vulkan GPU Paint surfaces & dabs directly on active Paint layer entities in the shared world viewport
     (no separate Paint preview renderer needed beyond texture splat/stack compute + world OpenPbrDirect sampling)
  → C4..C6 GI/PT/transmissive world modes + multi-entity dynamic showcase + pixel-aware M8 census
```

**Scope simplification gained from unification**: Track A no longer builds `PaintSpecimenShadeCompute.slang` (the unified world `VulkanWorldRenderSequence` / `TieredWorldRenderSequence` *is* the 3D PBR preview, saving an entire duplicate renderer); Track C4's `Real-Time GI` & `Path Tracer` toggles simply switch the shared viewport's `WorldRenderEngine` instead of embedding a second scene inside Material Studio.

---

## 9. Policy Decisions (Confirmed by User — `2026-12-04`)

1. **Layer visibility in authoring workspaces** ✅ **Active layer(s) ONLY — all other objects hidden**: Sketcher, UV, Paint, Material, Bake, Fracture, and Component render strictly `OrderedActiveLayers` (single active layer by default, Ctrl-click for multi-active). **Scene is the ONLY workspace that does not filter by layers** — it shows all world objects (plus `Unassigned`) and is where objects are organized and assigned into layers/workspaces. No ghost reference rendering.
2. **Camera behaviour** ✅ **One continuous camera**: shared `EditorCamera` pose across all 3D workspaces; auto-frame only on `F` / `fit` / layer double-click.
3. **2D canvases** ✅ **On-demand centre sheets in the same shell**: single 3D viewport by default; UV 2D editor opens as a centre `UV Sheet` tab or left-half split sharing selection; Pattern/Stamp open as 2D document tabs in the same centre column with optional `Preview on Selection` on the 3D entity.
4. **Shared lifecycle & Surfel control** ✅ **All workspaces live inside `EditorLifecycle`** sharing device, scene, camera, dock, browser, and undo resources; **Geometry Inspector gains per-object `SurfelGiEnabled` boolean** (default on for opaque geometry, forced off for glass, bulk-applicable per layer). When enabled in GI mode: instant Direct PBR + GTAO during drag (stale AABB masked) + budgeted local surfel patch on release / 150 ms idle; when disabled: zero surfel cost.
