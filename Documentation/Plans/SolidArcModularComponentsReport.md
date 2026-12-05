# SolidArc Modular Components & Procedural Prop Migration Report

**Scope**: Saved, parametric **modular components** in SolidArc (`.solidarc` with an embedded `[Component]` control schema), the reference **Stair** generator, and the migration of every procedural AutoSpace studio / garage prop from `StudioProceduralSurface` into SolidArc B-rep documents that the AutoSpace levels now load.

**Date**: 2026-12-05  
**Repository**: `egoistm1inbox/Frontier` (`arena/c1f689dd-frontier`), based on `eosclient0003-ctrl/Frontier` `arena/29fff9cb-frontier`  
**Authored containers**: `Content/SolidArc/Components/Stair.solidarc`, `Content/SolidArc/Props/*.solidarc` (11 files)

---

## 🧩 1. Architecture

| Layer | Files | Responsibility |
| :--- | :--- | :--- |
| **Component schema** | `Engine/Workspaces/ParametricSketcher/Document/SketcherComponentSchema.h` | `SketcherComponentControl` rows: `Length` / `Angle` / `Count` / `Toggle` / `Colour`, each with caption, group, range, description and an optional `Gate` (a toggle that must be on, chained). `SketcherControlOpenCondition` decides visibility. |
| **Document + codec** | `SketcherDocument.{h,cpp}`, `SketcherDocumentCodec.{h,cpp}` | `SketcherDocument::Component` is snapshotted in undo history, cloned and adopted with previews. It is saved as an optional `[Component]` table (`[[Component.Controls]]`), written only when a generator is set, so older documents are unchanged. |
| **Colour channels** | `SketcherMatcap.{h,cpp}`, `AssignSketcherComponentTint` | A colour control owns a synthetic custom matcap `tint:rrggbb:Finish` (Metal / Brushed / Plastic / Paint), named after its `Material`. `AssembleSketcherMatcaps` synthesises these layers instead of loading a file, and the codec skips path resolution for them. A retint is one appearance-only undo entry and does not rebuild the geometry. |
| **Generators** | `SolidArcModularComponents.{h,cpp}`, `SolidArcFeatureAuthoring.{h,cpp}` | A registry of 11 generators with presets. `ConstructSolidArcComponentDocument` clamps the schema and builds exact B-rep features through `EquipmentBuildRecorder`, then audits each body. `AssignSketcherComponentControl` / `ReplaceSketcherComponent` are single undoable rebuilds (via `AdoptSketcherPreview`). `PreviewSketcherComponentControl` feeds the drag preview. |
| **Inspector** | `Interface/SketcherInterface.{h,cpp}` → `DrawComponentInspector` | Generator picker plus Reset, then controls listed by group. Only controls whose gates are open are shown. Scalars drag with a live rebuild preview and land as one undo step when released. Toggles rebuild immediately. Colour channels use a swatch plus a finish selector. Saving works through the normal `.solidarc` save path. |
| **AutoSpace runtime** | `Projects/AutoSpace/Source/Geometry/StudioProceduralSurface.{h,cpp}`, `Levels/Lobby{1,2,3}*.cpp` | `LocateSolidArcEquipmentPath` accepts `Props/…` / `Components/…` paths. Channel names map 1:1 to `StudioMaterialCode`. `ConstructSolidArcPropSurface` loads the container and falls back to the original procedural builder if the container fails to decode. All 13 prop call sites in the lobbies now use it. |
| **Validation** | `Exhibits/ParametricSketcher/SolidArcModularComponentsValidation.cpp` (CMake exhibit) | Runs a stair control sweep (gate, undo, clamp, retint, retint undo). For each preset it then checks build soundness, TOML parity including `[Component]`, GPU hero render, container encode/decode with one slot per body, and a reload that keeps the schema and tint paths. |

## 🪜 2. Stair — reference modular component

| Group | Controls | Gated by |
| :--- | :--- | :--- |
| Steps | `StepCount` 2–32, `StepWidth`, `StepLength` (going), `StepRise`, `StepThickness`, `Nosing`, `Risers`, `RiserThickness` | `RiserThickness` → `Risers` |
| Structure | `Stringers`, `StringerThickness`, `StringerDepth` | → `Stringers` |
| Railing | `Railing`, `RailingSides` 1–2, `RailingHeight`, `HandrailRadius`, `BalustersPerStep` 0–3, `BalusterRadius`, `RailingInset`, `NewelPosts`, `NewelSize` | all → `Railing`; `NewelSize` → `NewelPosts` → `Railing` |
| Colours | `TreadColour`, `RiserColour`, `StringerColour`, `RailingColour`, `NewelColour` | each colour follows its part's toggle |

The flight climbs +Y from the first riser line. The stringers are YZ profile plates whose top edge sits on the nosing line. The handrail is offset `RailingHeight` above that line, and the newels are filleted blocks at the foot and the head.

## 🏗️ 3. Migrated props

| Container | Replaces | Bodies | Main controls |
| :--- | :--- | ---: | :--- |
| `Props/Workstation.solidarc` | `BuildWorkstationSurface` | 23 | desk size, laptop, flight cases, lid ribs, cable coil radius |
| `Props/WorkstationGripCases.solidarc` | same, desk off (Lobby 1 / 2 grip cases) | 10 | preset `Desk = 0` |
| `Props/WindFan.solidarc` | `BuildStudioFanSurface` | 52 | hub height, radius, tilt, blades, cage rings / spokes, power cable |
| `Props/CarLift.solidarc` | `BuildCarLiftSurface` | 34 | lift / post height, deck size, power unit, ramps, wheel stops, jack |
| `Props/GarageToolCart.solidarc` | `BuildGaragePropsSurface("tool-cart")` | 24 | size, top chest drawers, side box, tyre stack, bucket |
| `Props/GarageTyreRack.solidarc` | `"tire-rack"` | 34 | width, height, tiers, tyres per tier, floor kit, jack stands |
| `Props/GarageToolChest.solidarc` | `"tool-chest"` | 38 | size, drawer rows, top box, top drawers, socket tray |
| `Props/GarageWorkbench.solidarc` | `"workbench"` | 36 | size, lower shelf, pegboard, wrenches, screwdrivers, light, drum |
| `Props/GarageAirCompressor.solidarc` | `"air-compressor"` | 22 | tank height / radius, hose loops, gas cylinders |
| `Props/GarageDiagnosticCabinet.solidarc` | `"diag-cabinet"` | 10 | size, drawers, screen |
| `Props/GarageCables.solidarc` | `BuildGarageCablesSurface` | 5 | span, power radius, signal cable, air hose, cable ramp |

Every part is its own body. Props are assemblies of touching parts, so no Boolean ever meets a coincident face (see `SolidArcCommercialEquipmentReport.md`). The parts use exact analytic primitives:
- oriented filleted blocks (the procedural `AddBox` with the same roll→pitch→yaw rotation)
- cylinders, or revolved frusta and cones
- exact tori for coils and guard rings
- hollow sleeves
- spheres
- G1 swept floor cables

Coordinates are converted from Y-up to Z-up as `(x, −z, y)`, exactly as the procedural builders did. Colour channels reuse the AutoSpace palette albedo.

## 🔍 4. Results

| Check | Result |
| :--- | :--- |
| All 12 presets build sound (per-body audit) | ✔️ |
| TOML roundtrip keeps steps plus `[Component]` | ✔️ |
| Container encode → decode, one SurfaceSlot per body | ✔️ |
| `LoadSketcherDocumentFile` reload keeps the schema and `tint:` paths | ✔️ |
| AutoSpace `ConstructSolidArcPropSurface` loads all 13 paths (no fallback) | ✔️ |
| Stair sweep: railing gate, undo, clamp, retint without rebuild, retint undo | ✔️ |
| Build cost | Stair 166 ms (41 bodies), WindFan about 0.5 s, the others well under 0.5 s |

Proofs are in `Exhibits/Images/SolidArcModularComponents/` (`<Preset>_Hero.png` and `ModularComponentsSheet.png`).

## ⚠️ 5. Known limits & follow-ups

| Item | Rating | Note |
| :--- | :---: | :--- |
| Proof PNGs come from a CPU matcap raster | 🚩 | The authoring sandbox has no Vulkan ICD. Running `SolidArcModularComponentsValidation` on a GPU host regenerates them with `SketcherRasterization`. |
| AutoSpace ignores custom tints at runtime | 🚩 | Channels resolve by name to their `StudioMaterialCode`, so default colours match the palette. Per-instance tint materials need a palette registration step. |
| Fan blades are flat plates | ✔️ | The procedural blades were flat quads too. A twisted loft is a possible upgrade. |
| Non-garage environment builders (backdrop, garage shell, race track, sky) remain procedural | 🚩 | These are level architecture rather than props. They can be moved onto the same generator registry if wanted. |
| The full CMake build is not run in the sandbox (no cmake) | 🚩 | Every changed TU was compiled with g++ 12 `-std=c++20`; the probes, the AutoSpace loader test and the stair sweep were linked and run. |
