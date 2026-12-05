# Tyre fire, drift-only smoke and resolution — diagnosis & plan

**2026-12-05 · Plan/report only · Source inspected: `86db219`. No engine, shader or tyre-setting changes this turn.**

The supplied images show excessive white/yellow flame columns, broad orange illumination and a flat spreading cap. I agree the effect is still too coarse and too intense. The previous 159 passing checks did **not** establish believable ignition, extinction, flame height or close-up image quality. This plan addresses those gaps in the existing live fluid system, not the unconnected particle implementation.

## 1. Findings: what is verified versus suspected

| Issue | Verified in current source | Diagnosis / confidence |
| :--- | :--- | :--- |
| Too much fire | Fuel gain **11**, temperature gain **18**; burning-source fuel can reach **18**, temperature injection **24.5** in solver units. Combustion additionally heats the gas. | Several reinforcing inputs, not just a large sprite. Reduce source energy and fuel together, then measure flame height. |
| Fire appears stuck near roof height | `InfiniteFloor` mode **bypasses the outflow sponge**. Advection clamps samples to the edge cells. The finite volume still ends about **4.7 m above the chassis reference** on level ground. | Strong boundary-retention / clipping risk despite the “infinite” name. A flat cap could be the volume limit, collider interaction or both; screenshot alone cannot identify its world height. |
| Bright hot gas persists after combustion | March shader derives visible flame from **temperature alone**, without requiring fuel or current reaction. | Fuel-free hot gas can keep glowing like flame. This can exaggerate the cap and flame lifetime. |
| Smoke without drifting | Current source checks hot loaded slip **≥0.65 m/s**, not vehicle sideslip. | Straight acceleration wheelspin and a stationary burnout can qualify. This is **not drift-only** and will change under your new requirement. |
| Tyres ignite too quickly | Physics uses `max(flash, tread)` against **613.15 K / 340°C**; flash thermal mass is **22 J/K**. Rendering waits only **2 s** once bulk tread is hot and physical fire exceeds 0.25. | A brief contact-patch spike can seed physical fire; delaying its picture does not fix ignition physics. |
| Fire does not go out | Physical fire feeds back up to **5,200 W**. Intensity above 0.25 decays only **0.025/s** at rest when not growing. Fuel output is not visibly limited by remaining tread in this calculation; tread wear is tracked separately. | Self-heating, slow decay and missing fuel-budget coupling can sustain the loop. The airborne-wheel path also needs the same lifecycle audit. |
| Fire too bright | Volume emission multiplier **4.2**, fire-light strength **2.4**, temperature-derived radiance; each tyre light reaches **18 m** and roughly **60 intensity units** before flicker. Overlay exposure is **1.05**. | Multiple additive lighting paths. Exposure may contribute, but lowering whole-scene exposure would darken the car/sky instead of fixing excess fire energy. |

**Roof diagnosis first:** record the cap's world height, volume maximum, collider top, temperature, fuel and reaction. Raise only the volume top in a diagnostic comparison: if the cap moves with it, it is a boundary artifact. Also inspect the chassis box against actual bodywork. Do not add a fake ceiling at the car roof or disable body collision to hide it.

## 2. Current resolution — yes, coarse at tyre distance

These are checked-in defaults; the exact executable/settings behind your screenshots are not known.

| Layer | Current setting | Consequence |
| :--- | :--- | :--- |
| Gas simulation | **80 × 24 × 80 = 153,600 cells**, **20 cm** pitch | **16 × 4.8 × 16 m** rolling volume. A roughly 30 cm tyre width spans only **1.5 cells**. |
| Simulation update | **30 Hz**, 12 pressure iterations | Independent of screen resolution. |
| Sun/fire-light volume | **40 × 12 × 40**, approximately **40 cm** spacing | Lighting can look broader/coarser than gas density. |
| Optical march | **Half viewport width and height** | A 1920×1080 viewport marches at **960×540**, then bilinearly enlarges. Full-size output does not mean full-size smoke rendering. |
| Ray integration | Requested **72** samples, adaptive up to **128**; target spacing **13 cm** | Long rays hitting the cap use larger spacing; not guaranteed 13 cm everywhere. |
| Reconstruction | Hardware trilinear gas sampling; bilinear screen enlargement | Not nearest-neighbour, but interpolation cannot restore missing fluid detail. |

Your images show both coarse structure and overbright blobs. Fixing emission will expose the real silhouette, but **brightness correction alone will not fix resolution**.

### Resolution decision

Stars rate expected close-up quality; work ratios are cell counts, **not measured GPU timings or total VRAM**.

| Option | Gas pitch / grid / world size | Cells versus current | Quality | Decision |
| :--- | :--- | :--- | :--- | :--- |
| Keep current, fix optics only | 20 cm / 80×24×80 / 16×4.8×16 m | 1× | ⭐ | Retain as low-cost comparison, not close-up target |
| Balanced quality | **12.5 cm / 128×48×128 / 16×6×16 m** | **5.12×** | ⭐⭐⭐ | **Recommended first quality target**, subject to timing/memory measurements |
| Higher quality | 10 cm / 160×64×160 / 16×6.4×16 m | 10.67× | ⭐⭐⭐⭐ | Optional only after profiling |

Preserve horizontal world coverage when shrinking cells. First compare half-res optics against **full-res diagnostic optics**, with depth-aware reconstruction as the production candidate. Full-res march has four times the pixels of half-res, not necessarily four times total frame cost. Revisit the ray-step cap for finer cells rather than assuming 128 remains sufficient. Extra noise or blur is not a substitute for spatial resolution.

## 3. Ordered correction plan

| Order | Planned change | Acceptance gate |
| :--- | :--- | :--- |
| **0 — Reproducibility** | Resolve/reproduce the previously reported SwiftShader first-activation crash; capture build/settings, real elapsed simulation time and per-wheel state. | Complete cold-start → drift → stop recordings without treating a crash as a pass. |
| **1 — Drift-only release** | Add a vehicle drift state using planar speed, chassis sideslip/lateral velocity, loaded contact, tyre slip power and heat. Use per-wheel eligibility plus hysteresis; steering/yaw alone must not count. | Cold idle, normal turning, straight acceleration/braking and stationary wheelspin emit **no ordinary tyre smoke**. Heated sustained drifting does. |
| **2 — Physical ignition** | Replace flash-peak ignition with sustained bulk-rubber heat and accumulated thermal exposure. Prevent early fire self-heating from bypassing the threshold. Keep physical and visible fire states consistent. | Brief flashes and ordinary short drifts never ignite; only prolonged severe abuse reaches ignition. |
| **3 — Extinction** | Couple fire to a finite available-rubber/fuel budget, heat loss and burn rate. Use separate ignition/extinction thresholds, no forced reignition from stale intensity. Stop fuel delivery when extinguished; let existing gas burn/cool away. | Mild fire decays after heat input stops; depleted fuel cannot burn forever; no automatic restart on a cooling tyre. |
| **4 — Compact flame** | Reduce fuel/heat delivery, thermal lift and expansion together. Audit open-boundary sampling, outflow and moving-window relocation on CPU/GPU; gate flame radiance on reaction/fuel as appropriate, not temperature alone. | No uniform roof-height sheet or box-top accumulation; wheel-local flame base; finite detached flame life. |
| **5 — Brightness** | Hold scene exposure fixed. Tune volumetric emission, smoke self-lighting, ground bounce and tyre point lights independently, using linear-HDR readbacks. Check colour-space/compositing consistency. | Visible orange/yellow structure rather than broad featureless white columns; car/sky stay correctly exposed. |
| **6 — Quality** | Compare current and balanced grids with identical physics/camera/exposure; test half/full optical resolution separately. Measure GPU time and allocations on a physical GPU. | Better silhouettes and bodywork edges without enlarging the simulated source or concealing artifacts with blur. |

**Starting tuning candidates, not claimed physical constants:** drift engage around **15 km/h**, **8° sideslip** and **1.5 m/s lateral speed**, with lower release thresholds and short confirmation; ignition exposure around **8–12 s above the chosen bulk threshold**, to be calibrated from thermal recordings. A mild-fire **2–5 s visible fade** after net heat/fuel loss is a test target, not a promise that every fully developed rubber fire instantly extinguishes when the car stops.

“Smoke only while drifting” applies to **new ordinary tyre-smoke release**: an already released trail still dissipates naturally after drifting ends. A genuine burning tyre's combustion soot is a separate fire product, not a bypass that keeps ordinary drift smoke enabled. Stationary wheelspin is intentionally excluded from ordinary smoke under your new rule.

## 4. Proof required before declaring fixed

- Record cold idle, normal cornering, straight wheelspin, a short drift, prolonged abusive drifting, then braking/cooling. Include airborne wheels, reverse motion and fuel depletion.
- Log actual drift state, sideslip, slip power, flash/bulk temperatures, ignition exposure, fuel remaining, fire intensity, source rates and gas reaction.
- Test an isolated rising plume with sources switched off: gas must leave through the top without a luminous sheet; test collider routing and volume relocation separately.
- Compare matched camera/exposure captures, low and elevated views, with flame-light contributions individually disabled for diagnosis.
- Add ignition/no-ignition, decay/depletion/no-reignite, strict drift-only emission and outflow/reaction regressions on CPU and Vulkan. Preserve existing depth/descriptor/idle checks.

**This turn's result:** source inspection and this plan only; no fixes implemented, no fresh runtime tests or performance results claimed. Historical evidence and the unresolved native-capture failures remain in [TyreSmokeMotionReport.md](TyreSmokeMotionReport.md).

### Source map

- `Engine/SimulationSpace/PhysicsSpace/VehicleDynamicsSolver.cpp`: thermal/fire feedback, ignition, decay, fuel and tread wear (around lines 3170–3265; also airborne path around 2908).
- `Engine/SimulationSpace/Fluid/VehicleTyreFluidCoupling.{h,cpp}`: grid, release gates, fire confirmation, source energy, chassis box, tyre lights.
- `Engine/Shaders/Fluid/FluidVolumeAccess.slang`, `FluidThermodynamicsCompute.slang`: edge-clamped sampling and bypassed `InfiniteFloor` sponge.
- `Engine/Shaders/Fluid/FluidVolumeMarchCompute.slang`: temperature-only flame mask, radiance and integration steps.
- `Engine/SimulationSpace/SimulationViewportOverlayPass.cpp`, `Projects/AutoSpace/Source/AutoSpaceLaunch.cpp`: half-resolution optical targets, emission/light multipliers and exposure.
