# 🌫️ Toroidal Tyre Smoke Lattice Plan (Third Attempt)

> **TL;DR**: Rebuild the tyre-smoke volume on the existing `FluidVulkanGpuExecutor` and its `.slang` kernels.
> The rebuild copies the VehicleHmiPrototype `PlumeSpace` lattice idea: one fixed-size toroidal window that follows the car,
> a recentre that only relabels cells, an in-place clear of the cells that newly enter the window, a per-cell extinction floor,
> a quiet-timeout shutdown and depth-tested marching with a depth-aware upsample.
> VRAM is allocated once at initialisation and never grows.

**Date**: `2026-12-05` · **Branch**: `arena/239ee02c-frontier` · **Base**: `arena/65bd1caf-frontier@0bdc943` (imported as `fee8b68`)

---

## 🎯 1. Prior-Attempt Failures and the Guardrail for Each

| # | Prior failure | Guardrail in this plan | Measured by |
| :--- | :--- | :--- | :--- |
| 1 | An unbounded world grid allocated volumes until VRAM ran out and the PC crashed | One fixed `GridCells` window. Images, buffers and descriptor sets are allocated **only** in `InitializeGpuResources`. Driving does not allocate | Exhibit compares `QueryResidentDeviceBytes()` before and after a 300 m drive: the bytes must be equal |
| 2 | Smoke drew over geometry that was closer to the camera | The half-res march already clips each ray at the G-Buffer depth. The composite now upsamples with **depth weights**, so a half-res texel behind a thin foreground edge cannot bleed onto it | The existing `NativeFluidDepthOcclusion` check stays bit-exact. A new thin-occluder check requires zero foreground-edge bleed |
| 3 | Finished regions were never freed, so resource use kept growing | Cells that leave the window are cleared in place. Cells below the extinction floor are written as exact zero. After the quiet timeout the lattice becomes non-resident and runs no dispatches | Exhibit checks: the occupied-cell count falls back to 0. Idle ticks dispatch nothing |
| 4 | Dead smoke was simulated again, so no new smoke appeared | Recentre relabels storage (`texel = worldCell mod N`), so old smoke behind the car is dropped at the window edge. Recycled cells start from zero and fresh source injection fills them | Exhibit check: after a 300 m drive, cells next to the source still gain density on every step. Smoke behind the car beyond the window is zero |

---

## 🧭 2. HMI Reference Mechanisms Being Replicated

| HMI `PlumeSpace` mechanism | Frontier equivalent |
| :--- | :--- |
| Fixed lattice, texel = `c mod N`, recentre only relabels | `FluidVolumeUniformBlock.CellOriginSparse.w == 2` (**toroidal dense window**). `xyz` holds the world cell index of logical cell `(0,0,0)` |
| `PriorOrigin` classification of stale texels | The `ShiftComputeEntry` kernel is rewritten for toroidal mode. It zeroes **in place** only the cells whose world index was outside the prior window. There is no copy |
| `RestartOrigin = 1 << 24` clean restart | Resident clear = a prior window shifted by the full width, so every cell is classified as new |
| `QuietSeconds ≥ FadeCeiling (12 s)` → non-resident | The existing `IdleGraceSeconds_` timer. In addition, an early stop is taken when the occupancy readback reports zero occupied cells for 1 s with no emitting source |
| Recentre when the focus leaves the middle half | `RelocateWorldGrid` recentres only when the target moves more than ¼ of the window from the centre. The recentre then leads the car by its velocity, so most of the window lies behind the car as trail |
| Source weight `exp(-1.7 d²/r²)` with an exponential push | The existing `FluidInjectCompute.slang` is kept as-is (already ported) |

---

## 🛠️ 3. Implementation Milestones

Each milestone ends with a build, the exhibit run, a `.png` proof where visual, a commit and a push.

### M1 — Toroidal Addressing (`FluidVolumeAccess.slang` + every fluid kernel)

1. Add `kToroidalDenseWindow = 2`. `WorldFromCell` and `CellFromWorld` treat only `w == 1` as sparse.
2. Add `TexelOfCell(vol, cell)`. It returns `cell` unchanged in classic dense mode and `(cell + origin) mod N` in toroidal mode.
3. `FetchCellDense` clamps the logical cell, then loads `TexelOfCell`.
4. `SampleVolumeDense` uses one hardware trilinear sample when its 2×2×2 footprint does not cross the storage seam. At the seam it falls back to 8 wrapped `Load`s. Logical clamping keeps the closed-boundary behaviour.
5. Every kernel writes to `gOutput[TexelOfCell(vol, cell)]` (Inject, Advect, MacCormack, Thermodynamics, Forces, Curl, Vorticity, Divergence, Pressure, Gradient).
6. `ShiftComputeEntry` in toroidal mode is an in-place exposed-cell clear. The executor binds the **same** image for source and destination, and ping-pong indices are unchanged.
7. C++ mirror: `FluidVolumeUniformBlock` documentation, `ToroidalTexelOfCell()` for readback in the exhibits, and `CellFromWorld`/`WorldFromCell` in the CPU `w == 1` checks.
8. The executor sets `CellOriginSparse = { WorldCellOrigin_, 2 }` and keeps `CentreMeters_ = (WorldCellOrigin_ + N/2) · h`. The render feed and `SimulationViewportOverlayPass` forward the toroidal origin, so the march reads the same storage.

### M2 — Extinction, Recycling and Shutdown

1. `FluidThermodynamicsCompute.slang` writes an exact zero when density, fuel and excess temperature are all below the floor (`1e-3`, `1e-3`, `2e-3`). Without this, residual values keep the occupied bounds non-empty forever.
2. The dense executor stops scheduling the unused `WorldTileBank_` sparse bookkeeping. That bookkeeping allocated a `std::vector` on every step and reported misleading resident-tile telemetry.
3. Early quiet stop: no emitting source and zero occupied cells read back for `QuietEmptySeconds` (1 s) → `ResidentClearPending_` and no further dispatches.
4. Telemetry: `ExposedCellClears`, `ToroidalRecentres`, `QueryResidentDeviceBytes()`.

### M3 — Window Placement for a Long Trail

`VehicleTyreFluidCoupling` passes the chassis velocity. The executor recentres with hysteresis. The new centre leads the car by `clamp(v · 0.6 s, ±¼ window)` on X/Z, and Y stays pinned to the ground band. Smoke behind the car therefore survives for up to ¾ of the window length before being recycled.

### M4 — Depth-Aware Upsample (`FluidVolumeCompositeCompute.slang`)

The march stores the opaque depth it used in the alpha-free channel of a companion half-res `r16f` image. Alternatively it re-derives the depth from the full-res G-Buffer. The composite then weights the four bilinear taps by `exp(-|zTap − zPixel| / (0.02 · zPixel))`. Full-res pixels with an opaque surface nearer than every tap receive no in-scatter.

### M5 — Validation (`Exhibits/VehicleTyreSmokeValidation.cpp`, Test 7 "Toroidal Lattice Budget")

The test runs the solver natively on SwiftShader with a 40×16×40 window at 0.25 m. A source moves at 20 m/s for 300 m, then stops emitting.
- Resident device bytes are identical at start, mid-drive and end.
- Every relocation reports zero copy dispatches; only clear dispatches are issued.
- Density near the moving source is above 0.5 at the end of the drive (new smoke keeps appearing).
- The state readback, unwrapped through `ToroidalTexelOfCell`, has zero density beyond the trailing window edge.
- After the source stops, the occupied-cell count reaches 0 and the solver becomes non-resident. Later ticks report zero dispatches.
- A restart produces smoke again within 3 steps.
- `.png` proofs are written under `Exhibits/Images/VehicleTyreFluid/` (toroidal trail mid-drive, depth-aware upsample).

---

## 📈 3a. Progress (2026-12-05)

| Milestone | Status | Evidence |
| :--- | :--- | :--- |
| M1 Toroidal addressing | ✅ Done | `TexelOfCell` in all 8 kernels; 49 recentres over 60 m, 0 copy-shift dispatches |
| M2 Recycling + quiet retire | ✅ Done | Retired after 1.73 s quiet (< 12 s ceiling); 0 dispatches while retired; clean restart |
| M3 Trailing window | ✅ Done | Window trails by `min(speed·0.5 s, 0.2·window)`; trail peak 1.12 behind the car |
| M4 Depth-aware upsample | 🟡 Shader done | Composite re-weights bilinear taps by 2×2 min-depth match; the `!drawDeform && !drawParticles` gate is still open |
| M5 Test 7 + PNG proofs | ✅ Done | `VehicleTyreSmokeValidation --gpu`: 146/146; `ToroidalLatticeLogical.png`, `ToroidalLatticeStorage.png` |

📝 Readback fix: the occupancy ring no longer re-targets an in-flight slot. Before, a solver running ahead of the device kept pushing every readback ticket forward, so no readback ever completed.

## 🚫 4. Out of Scope

- Sparse atlas mode (`CellOriginSparse.w == 1`) stays as it is; this plan does not activate it.
- CPU mirror `StepFluidSimulationCpu` keeps classic dense copy-shift relocation (headless reference).
- No GitHub Actions runs without explicit user approval.
