# Tyre smoke / fire: flight-safe corrective implementation

**2026-12-05 · Corrective implementation and regression verification complete; native capture stability / hardware profiling remain open.**

| User requirement | Implemented approach | Verification status |
| :--- | :--- | :--- |
| No fixed world-Z ceiling on ramps or flips | Rolling volume now centres near the chassis in flight, with space below it for rotated wheel seats; world-level floor retained near ground | CPU and native Vulkan 30–130 m full-pitch-flip regressions passed |
| No roof-height fire sheet | Dense rolling `InfiniteFloor` now uses open-edge damping; open-boundary transport samples ambient outside instead of cloning edge gas | CPU open-top damping / ambient backtrace regressions passed; single-frame native car readback completed at 320×180 |
| Drift-only ordinary smoke | Planar sideslip + lateral speed + loaded slipping contact; straight/stationary wheelspin excluded; released trail can dissipate | CPU stationary/straight-wheelspin, lateral drift and airborne-contact-loss tests passed |
| Slower ignition / finite extinction | Shared physical tyre combustion state: ten seconds of loaded bulk heat before ignition, finite non-replenishing fuel, heat-loss decay including airborne wheels | Production helper and full validation suite passed |
| Less flame / brightness | Reduced fuel, heat, lift, expansion, local light range/intensity and volume emission; flame/light require reaction, not hot fuel-free gas alone | CPU/Slang compilation and native optical/depth checks passed |
| Modestly finer without a huge grid | **96×32×96**, **16.67 cm**, **16×5.33×16 m**, 30 Hz; half-screen optics retained | **1.92× gas cells**, not 5.12×/10.67× high-quality proposal; timing/VRAM not measured |

The moving window is finite, not an infinitely allocated sky. Its top and bottom translate with the vehicle;
old smoke beyond the active window flows out rather than forming an invisible ceiling or following a flipped car.
The chassis's real collision shape still obstructs smoke. There is no new vehicle-motion or flight-height clamp.

The ten-second ignition and finite-fuel decay are effect/gameplay tuning, not calibrated rubber chemistry.
True combustion soot is distinct from ordinary drift smoke. No promise of negligible GPU cost before profiling.

Results and remaining limits are recorded below. Previous native
first-activation crashes on SwiftShader are still an open verification item, not assumed fixed by source inspection.


## Latest visual rejection

The later seven screenshots reject the ribbon-like appearance despite the regression results below.
Follow-up momentum transport / loft / disappearance corrections and new measured evidence are recorded in
[TyreSmokeTransportReport.md](TyreSmokeTransportReport.md). The 131 / 177 results in this document are historical,
not acceptance of that later visual complaint. Sustained final-build gameplay evidence remains open.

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


## Runtime validation

- **131 CPU checks passed, 0 failed.**
- **177 combined CPU/native Vulkan checks passed, 0 failed**, using SwiftShader and actual image readbacks.
- Native airborne tests exercise the production coupling/executor at **30, 55, 80, 105 and 130 m altitude**,
  changing pitch through 0°, 90°, 180°, 270° and 360°. Density was read back from the real GPU image at every pose;
  no CPU substitute volume was allocated. CPU checks also verify source seats and light positions follow the car.
- These are **pose-driven coupling tests**, not a recorded Jolt-driven ramp jump. They verify there is no fixed
  absolute-Z ceiling in this fluid/source path; full vehicle gameplay flight footage is not claimed.
- The earlier flame fixture demanded a flame after just 0.2 s of reduced heat injection. It now settles for 1.5 s
  after its moving segment. Original density, combustion-temperature, radiance and shadow assertions remain.
  The old “intensity >20 / range >10 m” assertion was replaced by a **positive, bounded ≤5 / ≤3.5 m** local-light check,
  because reducing excessive fire lighting is an explicit requirement.
- Native tests still report SwiftShader unsupported-capability warnings; no hidden fallback was accepted.

[Full combined validation output](../../Exhibits/Images/VehicleTyreFluid/FlightSmoke/Validation.txt).
The refreshed `NativeFluidDepthOcclusion.png` / `NativeFluidUnoccluded.png` images are isolated native optics
diagnostics, not car gameplay evidence; `ChassisObstruction.png` remains an explicitly CPU-rendered collider diagnostic.


## Fresh native car images and remaining limits

| Actual run | Outcome | Evidence / interpretation |
| :--- | :--- | :--- |
| Cold stationary idle, ten simulated seconds, 512×288 / 4 presentations | **Exit 0**; zero source flux, zero fluid solves, zero fire, no smoke rendered | [PNG](../../Exhibits/Images/VehicleTyreFluid/FlightSmoke/NativeIdle.png) · [telemetry](../../Exhibits/Images/VehicleTyreFluid/FlightSmoke/NativeIdleTelemetry.txt) |
| Warm-start moving/drifting car, 320×180 / 1 presentation | **Exit 0**; GPU-resident fluid, 33 solves including warmup, depth source 2, no burning tyres | [PNG](../../Exhibits/Images/VehicleTyreFluid/FlightSmoke/NativeMoving.png) · [telemetry](../../Exhibits/Images/VehicleTyreFluid/FlightSmoke/NativeMovingTelemetry.txt). Smoke is tyre-local but foreground pillar obscures part of car. Not a motion/quality comparison. |
| Moving/drifting car, 512×288 / 4 requested presentations | **Exit 139**, before PNG readback | [Failure telemetry](../../Exhibits/Images/VehicleTyreFluid/FlightSmoke/Failed512CaptureTelemetry.txt). The existing native capture instability is **not fixed** or hidden. |

The successful 320×180 diagnostic run had a temporary signal backtrace tracer preloaded; no signal occurred and it
made no image additions. [Capture manifest / hashes](../../Exhibits/Images/VehicleTyreFluid/FlightSmoke/CaptureManifest.json).
Both successful car PNGs were opened and visually inspected. No final high-resolution fire comparison or gameplay
ramp-jump/flip movie has been produced. Full-frame stability, sustained visual fire/extinction review, and
physical-GPU frame-time / allocation measurements remain outstanding. The 1.92× figure describes gas **cell count**,
not a promise of unchanged performance or a measured memory multiplier for the whole app.

**Delivered:** flight-following finite open window, no fixed absolute-Z ceiling in the fluid path, drift-only normal
release, physically integrated delayed/finite fire with airborne decay, reduced flame energy/lighting and moderate
resolution. The unresolved software-Vulkan capture failure prevents a claim of complete visual acceptance.
