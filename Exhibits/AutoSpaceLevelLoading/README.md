# AutoSpace disk-backed level loading investigation

## Scope and implementation

This work targets only the existing AutoSpace disk-backed lobby-loading path in `AutoSpaceSpaceResourceRepository::LoadLobbyFromDisk`. It does not change lobby construction, procedural content, rendering, or unrelated systems. The loader first builds a first-seen, unique list of geometry paths from world placements. When there are at least 24 unique files, it decodes those independent files on up to four `std::jthread` workers (bounded by hardware concurrency); below the threshold it uses the original serial path. Worker results and diagnostics are stored by stable index. After all workers join, failures are checked in deterministic path order; decoded assets are retained in first-seen order and placements, scene instances, and object entries are assembled serially in world-file order. This preserves placement ordering and avoids sharing mutable scene state among workers.

The loader exposes phase durations for geometry decode and ordered geometry/placement assembly separately, in addition to its existing decode, spatial-acceleration, camera, and total timings. Parallelism is deliberately capped; the 24-file threshold and four-worker ceiling are initial tuning values, not universal optima. No cache was added, so these measurements continue to exercise disk decode on each load.

`LevelLoadingValidation.cpp` is an opt-in Release/Editor validation executable. It writes one JSON object per line for each measured load and a summary record. It checks the returned success flag, loaded-from-disk state, geometry and placement counts, nonempty stable IDs, placement-to-cluster indices, and non-null geometry references. `--switching-sequence` interleaves four lobby loads per repetition; the default repeats each lobby contiguously. The executable measures repository loader calls, not editor UI-level lobby switching or rendering.

## Reproduction

Use the source repository at baseline commit `f79f31327f33e8f9e93056116634d329aabc0dfe` (branch `arena/e6fa901f-frontier`) and apply `Code/AutoSpace_Level_Loading_Optimization.patch` from the extracted package root. Configure an Editor profile and enable the validation-only target:

```sh
cmake -S . -B build-editor \
  -DFRONTIER_PROFILE=Editor \
  -DAutoSpaceBuildLevelLoadingValidation=ON \
  -DBUILD_TESTING=OFF
cmake --build build-editor --target AutoSpaceLevelLoadingValidation -j2
build-editor/Projects/AutoSpace/AutoSpaceLevelLoadingValidation "$PWD/Projects/AutoSpace" 5
build-editor/Projects/AutoSpace/AutoSpaceLevelLoadingValidation "$PWD/Projects/AutoSpace" 5 --switching-sequence
```

The validation target exists only when the option is enabled and the Editor profile is selected. The benchmark source is also registered as a CTest when `BUILD_TESTING` is enabled, but root CMake test configuration in the investigated checkout is blocked by absent unrelated exhibit sources; for the recorded build, `BUILD_TESTING=OFF` was used. In this environment CMake was available at `/tmp/cmake-local/cmake/data/bin/cmake`; a normal `cmake` executable may be used elsewhere.

The four JSONL files under `Results/` are the complete recorded per-load datasets (20 measured records per file plus header and summary). Baseline and optimized same-lobby runs each contain 20 successful loads and zero failures. Baseline and optimized interleaved runs each contain 20 successful loads and zero failures. Measurements were run in Release/Editor configuration on a two-CPU environment. The baseline implementation is the original serial loader at the fetched revision above, augmented with the same measurement-only phase instrumentation before baseline capture; it is not a byte-for-byte unmodified build of the baseline tree. The optimized implementation includes the loader changes in this package. The baseline has one combined geometry-duration bucket that includes both file decoding and the serial geometry/placement loop; that full bucket is recorded under the historical `geometry_assembly` key. For the phase comparison, this is compared with optimized geometry decode plus ordered assembly. The baseline source commit hashes below are the original, uninstrumented checkout.

## Results (milliseconds)

Numbers are medians of five runs per lobby. The total is the benchmark's wall-clock duration around `LoadLobbyFromDisk`, not a frame-time or complete editor-switch measurement. Lower is faster.

| Lobby | Same-lobby baseline → optimized | Change | Interleaved baseline → optimized | Change |
|---|---:|---:|---:|---:|
| Lobby 1 · Cyclorama | 60.21 → 49.51 | 17.8% faster | 57.52 → 43.05 | 25.2% faster |
| Lobby 2 · Forest Stage | 44.42 → 37.19 | 16.3% faster | 44.00 → 45.56 | 3.5% slower |
| Lobby 3 · Racing Garage | 50.78 → 36.62 | 27.9% faster | 51.04 → 40.73 | 20.2% faster |
| Lobby 4 · Training Ground | 18.13 → 13.60 | 25.0% faster | 17.70 → 20.34 | 14.9% slower |

Combined geometry decode plus assembly medians for same-lobby baseline → optimized, in lobby order: 35.35 → 23.30 ms; 23.21 → 19.08 ms; 30.66 → 18.38 ms; 8.66 → 6.23 ms. For the interleaved sequence: 33.35 → 21.75 ms; 21.53 → 24.23 ms; 30.47 → 18.86 ms; 8.31 → 9.66 ms. These phase aggregates do not explain all total-load variation; spatial acceleration and other loader phases remain material.

These are preliminary, small-sample results, not a controlled performance claim. Five repetitions per lobby and run-to-run spread are substantial (for example, optimized same-lobby lobby 2 ranged from 35.56 to 52.72 ms). Interleaved switching results are mixed, especially for lobbies 2 and 4. CPU concurrency was limited to two CPUs, while the optimization caps the worker pool at four; disk/cache state, scheduler noise, and run order can influence results. Repeat more runs on representative hardware and measure the editor UI path before adopting broader conclusions or tuning the threshold.

## Controlled Vehicle asset restoration

The fetched branch already contains the ControlVehicle FCT1 source archives in `Experimental/SurfelGiStudio/Assets` with the `.facet` extension, and AutoSpace Lobby 3 already calls `AppendSplitControlVehicleToLobby` for its `vehicle-hero` plus four articulated wheel entities. The runtime decoder searches only for `ControlVehicleBody.face`, `ControlVehicleRim.face`, and `ControlVehicleTyre.face` under `EngineContent/EnvironmentArchives/ControlVehicle` (or its other listed `.face` roots). Because those three required files were absent at the expected path, normal lobby initialization stopped before the existing vehicle/level build path could run.

The original FCT1 bytes were restored at the decoder's canonical `EngineContent/EnvironmentArchives/ControlVehicle/*.face` path; the three files are byte-identical to the branch's `.facet` archives. No new vehicle geometry or unrelated procedural system was introduced. The Editor-only `AutoSpaceVehicleLookExport` target uses the production `ControlVehicleSurfaceDecoder::DecodeAssembledVehicle` and verifies the rebuilt assembly is 25,068 triangles (2,924 body, 6,272 rims, 15,872 tyres). `VehicleLookComparison.html` is a self-contained interactive HTML comparison rendering those actual decoded triangle positions in the browser, contrasting the neutral source slots with Lobby 3 hero paint/scale/orientation. It is HTML/canvas, not a screenshot or PNG.

Build and run the exporter with:

```sh
cmake -S . -B build-editor \\
  -DFRONTIER_PROFILE=Editor \\
  -DAutoSpaceBuildVehicleLookComparison=ON \\
  -DBUILD_TESTING=OFF
cmake --build build-editor --target AutoSpaceVehicleLookExport -j2
build-editor/Projects/AutoSpace/AutoSpaceVehicleLookExport "$PWD" /tmp/controlvehicle-geometry.json
```

The full AutoSpace executable also built, but an attempted headless Lobby 3 startup proceeds beyond vehicle decoding and then stops because the checkout lacks the canonical `LowBeamHeadlamp.ies` photometry profile. Therefore the actual engine-rendered level appearance could not be confirmed in an interactive runtime here; the HTML view uses the production decoder geometry and the level's authored paint/transform metadata, with a lightweight preview shader.

## Validation and limitations

- Release/Editor `AutoSpaceLevelLoadingValidation` build succeeded after the final source edits.
- Final optimized same-lobby and interleaved runs each completed 20 loads with zero reported failures, including structural scene-reference checks.
- The archived baseline and optimized JSONL datasets each record 20 successful loads and zero failures per scenario. Baseline functionality is the exact source commit identified in `BASELINE.txt`, plus measurement-only phase instrumentation for elapsed-time capture; do not interpret its `geometry_assembly` bucket as assembly-only work.
- After restoring the FCT1 assets, the standalone decoder/exporter rebuilt the complete 25,068-triangle vehicle successfully. A headless Lobby 3 application start proceeds past vehicle decoding but is then blocked by the missing canonical `LowBeamHeadlamp.ies` profile; no interactive render was captured.
- Development-profile validation linking was unsuccessful; Release/Editor is the successful validation configuration.
- `perf stat` hardware counters were unavailable. No editor UI automation or pixel/screenshot verification was performed.
- The build emitted pre-existing unused-parameter warnings in ThorVG dependency headers; the validation target still linked.

## Package map

- `Report.html`: standalone local loading report. Styling, data, chart rendering, source excerpt, and interactions are embedded; no remote assets are required.
- `VehicleLookComparison.html`: standalone, interactive HTML/canvas comparison of the actual decoded FCT1 source mesh and the Lobby 3 hero look. Mesh JSON and viewer code are embedded; no image or remote renderer is used.
- `EngineContent/EnvironmentArchives/ControlVehicle/*.face`: restored FCT1 source archives at the production decoder's expected lookup location.
- `Code/VehicleLookExport.cpp`: production-decoder rebuild/count validation and optional mesh JSON exporter.
- `Results/*.jsonl`: complete raw measurement records.
- `Results/Median_Comparison.png`: PNG chart generated from the archived JSONL medians (not a UI screenshot).
- `Code/AutoSpace_Level_Loading_Optimization.patch` and `.diff`: complete source patch against `BASELINE.txt`.
- `Code/Projects/...` and `Code/Exhibits/...`: actual modified/added C++/header/CMake files.
- `BASELINE.txt`: fetched source commit and baseline-file SHA-256 hashes.
- `PATCH_INSTRUCTIONS.md`: patch and verification steps.
