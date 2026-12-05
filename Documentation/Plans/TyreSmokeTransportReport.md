# Tyre smoke: momentum transport, loft and smooth disappearance

**Latest grid-edge correction:** [Active trailing-grid fade report and native before/after animations](TyreSmokeGridExitReport.md).
The former 0.85 m band was still too abrupt in the supplied driving screenshots. The newer speed-sized horizontal
fade and transparent discard strip run while the solver is active; **207 smoke checks / 33 shared-fluid checks pass**.
This supersedes the edge-band description below, not the transport/lift changes or unresolved gameplay acceptance.

**2026-12-05 · Source correction pushed as `5d44d40`; 195 combined CPU/native Vulkan checks and 24 codec checks pass. Visual acceptance remains open.**

The seven supplied screenshots reject the previous appearance. Those images show narrow, uniform trails;
passing earlier tests did not establish convincing rolling smoke. This correction fixes missing momentum
transport and presentation discontinuities without another grid increase. The isolated native plume now rises
and expands, but this is **not yet proof of the requested gameplay appearance or smooth real-time motion**.

[Open the animated GIF preview with inline images](TyreSmokeGifPreview.md).

## Corrections

| Observed problem | Mechanism corrected | Evidence / limit |
| :--- | :--- | :--- |
| Momentum looks stamped into stationary cells | Vulkan now self-advects velocity before scalar transport, matching the CPU route; previously the GPU skipped this step | Native centre-velocity readback matches the expected damped value within 0.005 m/s |
| Disconnected tyre stamps at road speed | Non-burning contact/arch releases sweep one solve's travel as a capsule; half-segment capped at 0.75 m; radius/mass normalization retained | CPU continuity test plus native production-source execution; no teleport-pose streak construction |
| Smoke settles into a thin ribbon | Less density-weighted downward acceleration, more thermal lift and initial tyre lift, longer momentum retention, stronger local rotation/curl | Native released-plume height/size readings below; still a modest plume, not accepted gameplay footage |
| Thirty-hertz stepping looks choppy at higher render rates | March backtracks through the current velocity for the remaining fraction of a solve, bounded to two cells | Native pixels change without another fluid solve; no display-FPS or temporal-stability claim |
| Last cells cut off at the finite window | Speed-sized horizontal fade plus transparent discard strip; short top taper; bottom excluded at ground | [Active exit comparison](TyreSmokeGridExitReport.md); no grid/lifetime expansion |
| Whole residual volume disappears at idle timeout | Smooth residual opacity during the last 1.5 s of the four-second grace period; smoke, shadow and fire bounce fade together | Monotonic fade test; zero-opacity native output is bit-exact with the world image |
| Capsules silently reload as spheres | Fluid source codec and preset parser recognize the new shape; codec now preserves orientation/half-segment | 24 codec checks pass, including capsule and flame-pair round trips |

`ImgCurl_` temporarily holds transported velocity before its later curl use. Existing scratch images are reused;
there is **no additional 3D texture allocation**. Default MacCormack transport adds three full-grid dispatches per
solve; the one-pass route adds one. Grid, pressure iteration count and screen resolution are not proxies for
measured runtime cost.

## Tuning and preserved requirements

| Setting | Previous baseline | Current |
| :--- | :--- | :--- |
| Gas grid / pitch | 96×32×96 / 16.67 cm | Unchanged |
| Solve rate / pressure sweeps | 30 Hz / 12 | Unchanged |
| Scalar retention per solve | 0.965 | 0.985 |
| Velocity retention per solve | 0.94, skipped on Vulkan transport route | 0.985, applied on Vulkan |
| Buoyancy / density-weighted gravity | 0.85 / 0.14 | 3.20 / 0.018 |
| Tyre density release gain | 4.50 | 3.25 |
| Air relaxation / coarse turbulence / rear rotation | 0.90 / 0.08 / 0.75 | 0.25 / 0.90 / 2.00 |

Ordinary smoke still requires drifting, not stationary or straight wheelspin. Existing residual smoke and true
combustion soot remain separate cases. No vehicle flight/flip restriction, fixed world-Z ceiling, default wind,
global exposure reduction, extra pressure sweeps or larger grid was introduced. Delayed ignition, finite fuel
and extinction regressions remain in the passing suite. This remains the **live fluid implementation**, not a
new particle-runtime integration.

## Measured native release

Actual Vulkan scalar image readbacks; production coupling/settings at the same 16.67 cm pitch on a smaller
**48×32×48** diagnostic window. The chassis pose is fixed and one wheel receives prescribed drift readings for
one second, then source readings and chassis velocity are zeroed. The normal source falling ramp remains.
This fixture is **not a physically driven car, full-size-grid benchmark, ramp jump or screenshot recreation**.

| Simulated time | Density sum, grid units | Density-weighted height | 3D RMS radius |
| :--- | ---: | ---: | ---: |
| 1 s, source just switched off | 22.7298 | 0.256316 m | 0.381914 m |
| 2 s | 15.4546 | 0.435826 m | 0.474899 m |
| 3 s | 9.83362 | 0.510097 m | 0.548560 m |

After source-off: **+25.4 cm height**, **+43.6% RMS radius**, **43.3% density retained** after two seconds.
The first correction measured only +16.0 cm and retained 13.0%; that result led to the final retention/lift tuning.
These are isolated plume measurements, not a baseline-versus-final gameplay quality comparison. Shape variation
and velocity change are not, by themselves, proof of the desired visible turbulent rolling motion.

Native PNGs over the diagnostic background, with no CPU-painted smoke:
![Native release at one second](../../Exhibits/Images/VehicleTyreFluid/Transport/NativeReleased-30.png)

![Native release at two seconds](../../Exhibits/Images/VehicleTyreFluid/Transport/NativeReleased-60.png)

![Native release at three seconds](../../Exhibits/Images/VehicleTyreFluid/Transport/NativeReleased-90.png)
They show a small fading plume, not a large cinematic smoke cloud.

## Verification and capture limits

| Check | Result |
| :--- | :--- |
| Release C++ / affected Slang build | Passed for `VehicleTyreSmokeValidation`, `SimulationCodecValidation` and `AutoSpace` |
| CPU checks, included in combined run | 139 passed |
| Combined CPU + actual Vulkan suite | **195 passed / 0 failed**, SwiftShader; no CPU substitute volume in native tests |
| Simulation codecs | **24 passed / 0 failed**, including all 54 fluid preset round trips |
| Intermediate training-ground car capture | Eight 512×288 presentations, exit 0; diagnostic signal tracer preloaded; actual car moves/turns, zero fire wheels |
| Final-tuning studio car capture | Requested twelve 512×288 presentations; **exit 132 / SIGILL**, no PNG; no signal tracer |
| Physical GPU timing / VRAM / sustained display motion | Not measured |

The eight-frame training capture predates the final buoyancy/retention tuning, is heavily obscured by pillars,
and spans only about 0.13 s of presentation. It is **not final visual acceptance** and does not resolve the
previous moving-capture exit 139. The new studio failure also leaves capture stability open; its cause has not
been localized to the fluid code or the software driver. SwiftShader reports unsupported-capability warnings.
No synthetic animation or old particle demonstration is substituted for missing evidence.

[Current validation log](../../Exhibits/Images/VehicleTyreFluid/Transport/Validation.txt) ·
[Codec results](../../Exhibits/Images/VehicleTyreFluid/Transport/CodecValidation.txt) ·
[Initial lift measurement](../../Exhibits/Images/VehicleTyreFluid/Transport/InitialLiftMeasurement.txt) ·
[Failed studio log](../../Exhibits/Images/VehicleTyreFluid/Transport/FailedStudioCapture.txt) ·
[Intermediate car log](../../Exhibits/Images/VehicleTyreFluid/Transport/IntermediateTrainingCapture.txt) ·
[Intermediate car PNG](../../Exhibits/Images/VehicleTyreFluid/Transport/IntermediateTraining.png) ·
[Source/binary/image hashes](../../Exhibits/Images/VehicleTyreFluid/Transport/BuildOrigin.json).

**Remaining acceptance work:** localize the native capture failure, obtain an unobstructed sustained drift →
release → stop sequence from the final build, inspect actual rolling/lofting and every-cell disappearance,
and profile on a physical GPU. Do not mark the user's visual complaint resolved solely from these checks.
