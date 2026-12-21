# Patch application

This source patch is based on the fetched `SultanAladin/Frontier` branch `arena/e6fa901f-frontier` at commit `f79f31327f33e8f9e93056116634d329aabc0dfe`, not on the active Arena work branch. Confirm the target revision before applying:

```sh
git rev-parse HEAD
# expected: f79f31327f33e8f9e93056116634d329aabc0dfe
git apply --check Code/AutoSpace_Level_Loading_Optimization.patch
git apply Code/AutoSpace_Level_Loading_Optimization.patch
```

The patch modifies the AutoSpace loader source/header and project CMake file, adds the loading-validation and vehicle-export sources, and restores the three FCT1 ControlVehicle archives at the decoder's expected EngineContent path. It does not contain unrelated project changes. `Code/AutoSpace_Level_Loading_Optimization.diff` is the same unified diff in `.diff` form. To verify an extracted patch without changing your checkout, use a disposable clean worktree at the baseline commit.

Build and run instructions are in `README.md`. The full source files are included under `Code/Projects/` and `Code/Exhibits/` so that they can also be inspected/copied without applying a patch. No PNG screenshots of the editor were taken; the packaged PNG is only the chart rendered from the included raw measurements.
