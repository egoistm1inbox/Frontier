# Tyre smoke / fire: flight-safe corrective implementation

**2026-12-05 · Implementation in progress — validation pending.**

| User requirement | Implemented approach | Verification status |
| :--- | :--- | :--- |
| No fixed world-Z ceiling on ramps or flips | Rolling volume now centres near the chassis in flight, with space below it for rotated wheel seats; world-level floor retained near ground | CPU and native Vulkan 30–130 m full-pitch-flip regressions authored; not run yet |
| No roof-height fire sheet | Dense rolling `InfiniteFloor` now uses open-edge damping; open-boundary transport samples ambient outside instead of cloning edge gas | CPU outflow regression authored; no new native car capture yet |
| Drift-only ordinary smoke | Planar sideslip + lateral speed + loaded slipping contact; straight/stationary wheelspin excluded; released trail can dissipate | Regression authored |
| Slower ignition / finite extinction | Shared physical tyre combustion state: ten seconds of loaded bulk heat before ignition, finite non-replenishing fuel, heat-loss decay including airborne wheels | Isolated C++ helper assertions passed; full engine tests pending |
| Less flame / brightness | Reduced fuel, heat, lift, expansion, local light range/intensity and volume emission; flame/light require reaction, not hot fuel-free gas alone | Edited CPU/Slang paths; optical checks pending |
| Modestly finer without a huge grid | **96×32×96**, **16.67 cm**, **16×5.33×16 m**, 30 Hz; half-screen optics retained | **1.92× gas cells**, not 5.12×/10.67× high-quality proposal; timing/VRAM not measured |

The moving window is finite, not an infinitely allocated sky. Its top and bottom translate with the vehicle;
old smoke beyond the active window flows out rather than forming an invisible ceiling or following a flipped car.
The chassis's real collision shape still obstructs smoke. There is no new vehicle-motion or flight-height clamp.

The ten-second ignition and finite-fuel decay are effect/gameplay tuning, not calibrated rubber chemistry.
True combustion soot is distinct from ordinary drift smoke. No promise of negligible GPU cost before profiling.

Source changes and final validation results will be appended after the build completes. Previous native
first-activation crashes on SwiftShader are still an open verification item, not assumed fixed by source inspection.


## Resolution choice

Stars rate expected detail; cell counts are not measured total frame time.

| Choice | Gas cells | Relative cells | Detail | Decision |
| :--- | :--- | :--- | :--- | :--- |
| Previous | 80×24×80 at 20 cm | 1× | ⭐ | Baseline |
| Moderate | **96×32×96 at 16.67 cm** | **1.92×** | ⭐⭐ | **Selected for this request** |
| Earlier quality proposal | 128×48×128 at 12.5 cm | 5.12× | ⭐⭐⭐ | Deferred to avoid a large unmeasured cost increase |

Horizontal world coverage remains 16 m; height grows from 4.8 m to 5.33 m. The window is near ground level
while grounded, then moves up with the car while preserving below-chassis space when flying/rotating.
Gas remains at 30 Hz with 12 pressure sweeps. Half-screen march and existing 128-sample cap remain;
no full-screen optical pass, expensive reconstruction or global increase in pressure iterations was added.

## Early checks

- Standalone production combustion helper compiled as C++20 and passed delayed-ignition, stop/extinguish and fuel-depletion assertions.
- All changed C++ translation units passed syntax checks using the actual generated compile commands.
- Seven affected Slang entry points compiled, plus direct advection compilation (which exercises modified open-volume sampling).
- Full executable build and CPU/native runtime suites remain pending. No new car screenshot, physical-GPU timing or final visual acceptance claimed yet.
