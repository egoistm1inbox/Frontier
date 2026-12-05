# ToolDeck Workspace & Level Switcher Native Parity Plan

> **Status**: Implemented & validated (`2026-12-04`) — 1:1 native C++20 / `PixelSpace` port of `Experimental/ProjectZeroEditor/Prototypes/ToolDeck/` (`ToolDeck.jsx`, `ToolDeck.css`, `Preview.jsx` `LevelSwitcher`, `Preview.css` `.pv-scene` / `.pv-construct` / `.pv-heading`, `Decks.js`, `TyrePlugin.js`).

## 1. Scope & Locked Decisions

| Gate | Decision | Rationale / Invariant |
| :--- | :--- | :--- |
| **A1 — Shared ownership** | Four shared controls in `Engine/Components/Overlays/`: `ToolDeckRepository`, `ToolCluster`, `ToolShelf`, `LevelSelector`. Consumed by `ViewportPanel` (Scene), `FractureViewportHost` (docked & standalone Fracture), and `DesktopWorkspaceLaunch` (standalone dock hosts). | One canonical fold planner, picker, hover hint, keycap and Lucide symbol stroker across every host; zero duplicated selectors. |
| **B1 — Deferred switching** | UI callbacks only enqueue `PendingToolDeckHostSwitch` / `PendingToolDeckLevelSwitch`; execution runs before `SwapchainPresenter.PrepareImGuiFrame()` / `ImGui::NewFrame()` beside `PendingBrowserLaunchDirective`. | Never tear down world scenes, Vulkan descriptors or ImGui texture registrations inside an active draw-list build. |
| **C1 — Exact Lucide geometry** | 175 Lucide 24×24 symbols embedded at compile time in `ToolDeckRepository.cpp`, stroked via `VectorIconRepository::StrokeSvgPath` / `PixelSpace` at `1.7` (deck/flyout) and `1.6` (picker/levels) viewBox stroke width. | Zero runtime file I/O, exact icon contours, `QuestionMark` fallback for unknown symbol names. |
| **D1 — Honest capability gating** | Wire only real native hosts and real host commands. Unhosted workspaces and unwired tools stay visible at `0.40` opacity with `UnavailableReason` / `"Unavailable in this host"`; command rings only fire for supported directives. | Never fake a solver host, toggle, or command pulse. |

## 2. Exact Chrome & Deck Metrics (CSS → `PixelSpace`)

| Region | Height / Extent | Exact styling & responsive rules |
| :--- | :--- | :--- |
| Row 1 `.pv-scene` | `50 px` | `LevelSelector` 40 px button (`margin-left: -5px` inside 12 px pad → `x + 7`, r = 12, hover/open `#1a1a1a`), 30×30 cube tile (r = 9, `#1b1b1b`), 13 px title + 9 px `#6a6a6a` summary (`N constructed · M visible`), rotating 12 px chevron (`#666` → `#3b82f6`), right `ExecutionModeStrip` (Edit / Sim / Play + transport reserve). |
| Row 2 `.pv-construct` | `44 px` | 32 px controls at `y + 6`, gap 8: cream Construct capsule (132×32, r = 16, 16×12 blob r = `6 6 6 2`, `Construct` + `Ctrl+A`), 32×32 Fit square (`LayoutGrid`), Perspective capsule (clamped 96..190 px, r = 10, `Video` + `ChevronDown`), right 32 px circular Split (`Columns2`), Diagnostics (`ChartColumn`, `F3`), Render (`SlidersHorizontal` / settings). |
| Heading `.pv-heading` | `46 px` | `padding: 6px 14px 0`, gap 3: 8 px tracked (`1.2 px`) uppercase category (`#6e6e6e`, `NOTHING SELECTED` when empty) + 19 px title (selected Outliner entry title `#e8e8e8`, else active level title `#6a6a6a`). |
| Row 3 `.td-deck` (WorldEditor / Fracture) | `52 px` | `padding: 4px 12px 0 10px`, gap 12; 1 px accent sweep on workspace change (0.70 s). Workspace capsule 36 px, r = 11, max-w 168 px (`#1a1a1a`, hover `#202020`, open `#3b82f6` stroke), label hidden `≤ 700 px` (44 px capsule). Divider 1×28 px (`#ffffff10`). |
| Standalone `.td-deck` header | `52 px` reserved top inset | UV, Material, Baking, Pattern, Stamp, Sketcher, Texture Paint and Component Editor standalone hosts reserve `52 px * HostUiScale` above the dock region (`HeadlessWorkspaceDockContainer::PresentWindowImGuiPanes(..., TopInsetPx)` / `TexturePaintWorkspaceHost::PresentDockedLayout` / `ComponentWorkspaceHost::RenderWorkspace` offset), rendering a full-width `ToolShelf` + 1 px rule + `Projects` return capsule (84×30 px). `ControlCentre` host bounds shift below the bar so its pull-tab never overlaps deck groups. Standalone Fracture keeps its embedded 52 px viewport deck and places an 82×22 px `Projects` capsule in its Viewport dock tab bar. |
| Capsules & tools | 36 px capsule / 30 px button | `GroupWidth(N) = 6 + 30N + 2(N-1)`, r = 11 capsule `#161616` (`#ffffff0a` inset), r = 8 tool `#a9a9a9` (hover `#242424` / `#f0f0f0`), exclusive lit `#3b82f6` fill, toggle lit 16% accent fill + 45% stroke + 4 px corner dot, command ring 0.45 s scale `0.9 → 1.35`. |
| Captions | 10 px line box | 7.5 px uppercase, tracking 1.1 px, `#575757` (`#d6d6d6` when group holds active tool); folded stack captions span 48 px into adjacent gaps. |
| Readout `.td-readout` | 196 px | Hidden `≤ 1040 px`; 1 px left rule `#ffffff0d`, 6 px accent dot + 12 px active tool + keycap, 9.5 px `#727272` hint. |
| DEBUG `.td-view` | 134×36 px | r = 11 `#161616`, 11 px `#d8d8d8` current debug view + 12 px chevron; opens native `DropdownSelector` option sheet. |
| Picker `.td-picker` | 330 px wide, ≤ 620 px | r = 16 `#151515f7`, 34 px `#1d1d1d` search (r = 10, accent focus ring, count `20`), PINNED (Scene, UV, Material default) + shelf sections, tool-label search (`Has <Tool>`), pin toggle (min 1 pinned), footer keycaps `↑ ↓` / `Enter` / `Ctrl [ ]` / `Esc`. |
| Flyout `.td-flyout` | 250 px wide | r = 14 `#171717f5`, 8 px group header + count, 32 px rows (15 px icon, 11.5 px label, 9 px hint, 24×14 toggle switch or keycap); toggles keep flyout open. |
| Hint `.td-hint` | 230 px wide | After 420 ms hover, `Anchor.Bottom + 9` (flips above near pane bottom), r = 12 `#1a1a1af2`, 12 px title + keycap, 10.5 px hint, stack / mode / unavailable note. |
| Level sheet `.pv-levels` | 270 px at `(x + 8, y + 48)` | r = 14 `#171717f7`, `LEVELS` 8 px header, 36 px rows (14 px `Box`, 12 px title, 9.5 px summary, 13 px accent `Check` on active), separated disabled `New level` row at 0.45 opacity. |

## 3. Fold Planner Parity (`PlanFolds`)

1. Consider multi-tool groups ordered by descending `Rank`, then descending group index.
2. Fold in that order until total width `≤ RoomPx`.
3. Re-open in reverse order, keeping any re-open that still fits `≤ RoomPx` (exact `ToolDeck.jsx` sequence).
4. If still too wide, reduce `Shown` while `Shown > 1 && Width(All) > Room && Width(Shown) + 12 + GroupWidth(1) > Room`; trailing groups collapse into one `+N` `Ellipsis` overflow capsule.
5. Folded stacks open via corner 12×12 notch, secondary click, or 320 ms press-and-hold (release after hold suppresses face invocation).

## 4. Twenty-Workspace Host Reconciliation

| Shelf | Workspace | Native host surface | Wired native tools |
| :--- | :--- | :--- | :--- |
| Essentials | `Scene` | `WorldEditor` (`EditorAuthoringWorkspace::Scene`) | `select/select`; `transform/{move,rotate,scale,universal}` → `TransformGizmo::ConfigureHandleFilter`; `snap/{grid-snap,world-space}` → sticky snap + `GizmoCoordinateSpace`; `create/{primitive,light,camera,volume}` → Construct sheet rail; `navigate/focus-selection` → `FitView`; `edit/{delete,duplicate,group,isolate,hide}` → protection-checked Outliner + `WorldEnvironmentRegistry`. |
| Essentials | `UV` | `UvWorkspaceSurface` | Host switch wired; UV tools gated until bound to `UVWorkspaceHost`. |
| Essentials | `Material` | `MaterialWorkspaceSurface` | Host switch wired. |
| Surface | `Paint` | `TexturePaintWorkspaceSurface` | Host switch wired. |
| Surface | `Pattern` | `PatternWorkspaceSurface` | Host switch wired. |
| Surface | `Stamp` | `StampWorkspaceSurface` | Host switch wired. |
| Surface | `Bake` | `BakingWorkspaceSurface` | Host switch wired. |
| Simulation | `Fracture` | `EditorAuthoringWorkspace::Fracture` (docked when editor stack ready) / `FractureWorkspaceSurface` | `select/select`, `partition/{baked,realtime,run-partition}`, `inspect/{explode,seams}`, `navigate/reset-view`; DEBUG `OpenPBR / Energy / Cells / Normals` → `FractureRenderViewMode`. |
| Simulation | `Physics`, `Audio`, `Forces`, `Fluid` | `None` (0.40 opacity, honest reason) | Jolt & AudioSpace run inside Scene; ForceField / Fluid redo queued under `BKL-013`. |
| World | `Foliage`, `Hair`, `Landscape`, `Spline` | `None` (0.40 opacity, honest reason) | Unhosted scatter / groom / sculpt / road-spline surfaces. |
| World | `Sketcher` | `SketcherWorkspaceSurface` | Host switch wired. |
| Optimise | `LOD` | `None` (0.40 opacity) | Nanite `ClusterPyramid` LOD runs in Scene Render settings & debug channels 17..22. |
| Optimise | `ComponentEditor` | `ComponentEditorWorkspaceSurface` | Host switch wired. |
| Plugins | `Tyre` | `None` (plugin, 0.40 opacity) | HTML `Register()` example; native Tyre host not yet registered. |

## 5. Level Sources (`LevelSelector`)

| Source | Entries | Execution path |
| :--- | :--- | :--- |
| Project adapter | `ProjectEditorSceneRegistry::FindMatchingAdapter` → `QueryBrowserDescriptor().ViewTitles` (e.g. AutoSpace 4 lobbies) | `OpenProjectSpaceSession(Path, 640, 384, VariantIndex)` |
| Built-in | `Showcase Gallery` | `PopulateShowcaseGallerySession(640, 384)` |
| Built-in | `Blank Plane Sky` | `PopulateBlankPlaneSkySession(640, 384)` |
| Built-in | `Apocalyptic City` | `PopulateApocalypticCitySession(1280, 720)` |
| Footer | `New level` (disabled, 0.45) | Non-interactive; keyboard Enter refused |

## 6. Keyboard Ownership

| Chord | Behaviour |
| :--- | :--- |
| `` ` `` (unmodified) | Toggle workspace picker (swallowed from search text) |
| `↑` / `↓`, `Enter`, `Esc` | Steer & open picker rows / level rows; Escape closes top sheet |
| `Ctrl+1..9` | Activate pinned workspace slot |
| `Ctrl+[` / `Ctrl+]` | Cycle pinned workspaces (plus active workspace when unpinned) |
| Tool shortcuts (`Q/W/E/R/U`, `Space`, `F`, …) | Dispatched through `ToolShelf` when pane focused & no text editor active; `ToolShelfResult::ShortcutConsumed` prevents duplicate gizmo handling in `EditorLifecycle` |

## 7. Validation Gate

`Exhibits/LifecycleValidation` exercises: full 4-row chrome render, picker open via capsule click, 20-row picker census, live `"frac"` search filtering + Enter commit, unhosted-workspace refusal, narrow-width fold planner (`FoldedGroupCount > 0`), deferred host switch into Fracture, level sheet open + ArrowDown/Enter + disabled `New level` refusal + deferred level switch, and unthrottled fresh-tick footer FPS telemetry (`500 fps` → `125 fps`).

## 8. Verification Record

- `Build/Editor/LifecycleValidation` — all `LifecycleSequence`, `RuntimeLifecycle`, `WorkspaceLifecycle` and `EditorLifecycle` checks pass; regenerates `Exhibits/Images/Lifecycle/{01-EditorLifecycleWorkspace,02-ToolDeckWorkspacePicker,03-FractureWorkspaceActive,04-LevelSelectorSheet}.png`.
- `Build/Editor/WorkspacePanesValidation` — Outliner / LayerStack, Inspector and Viewport checks pass.
- `Build/Editor/Frontier` (SwiftShader, `SDL_VIDEODRIVER=offscreen`, `--frames=6 --capture-png=...`): `--world`, `--standalone-fracture`, `--standalone-uv` and `--standalone-pattern` launch and render cleanly with zero chrome collisions.
