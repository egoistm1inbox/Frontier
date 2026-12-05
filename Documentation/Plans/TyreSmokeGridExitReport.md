# Smoke at the trailing grid edge — smoother discard

**The grid edge now fades smoke before its cells are removed, even while the fluid keeps simulating.**
This fixes the spatial cutoff identified in the two latest car screenshots; it does not extend the idle timer
or make the finite fluid window larger. Native regression and comparison results are recorded below.

## Native comparison — 3× slow playback

Both animations use **the same actual GPU smoke state at every sample**. A fixed world-space puff is left behind
by a rolling window travelling at 12 m/s. The solver stays active and residual/idle opacity stays at 1 throughout.
This is an isolated edge test, **not car-driving footage or a recreation of the supplied screenshots**.

### Narrow 0.85 m band — reference control

![Native rolling smoke with the narrow optical edge band, shown at three-times slow playback](../../Exhibits/Images/VehicleTyreFluid/WindowExit/NativeNarrowBand.gif)

### Speed-sized fade plus transparent discard strip — new

![The same native rolling smoke fading before its trailing grid cells are discarded, three-times slow playback](../../Exhibits/Images/VehicleTyreFluid/WindowExit/NativeSmoothExit.gif)

Each GIF contains 25 native readbacks covering 0.8 simulated seconds, played 3× slower for inspection.
The final blank image is held for 0.6 seconds; the loop then restarts with the original puff.
No crossfades, painted smoke, generated imagery or synthetic intermediate pictures are used. The narrow control
uses the current shared edge kernel with a 0.85 m band and no discard strip; it is not a capture of the old executable.

## What changed

| Problem / constraint | Correction |
| :--- | :--- |
| The old band sweeps past too quickly at road speed | Horizontal fade targets 0.30 s of vehicle travel, constrained by the existing window |
| A whole slice can be discarded while still visible | Fully transparent outer strip covers one nominal solve's movement plus one cell before removal |
| Optically thick white smoke can remain bright despite reduced density | The exit envelope also fades premultiplied ray radiance and opacity, not density alone |
| Braking could make the fade band shrink and brighten old smoke again | Peak travel speed is retained for the current active tail, reset once that tail sleeps |
| The fade must not hide the tyres or erase ground contact | A three-metre central region stays untouched on the production grid; lower ground face excluded |
| Preserve lift, flight and simulation behaviour | No buoyancy, combustion, wind, vehicle constraints or transport tuning changed in this correction |
| Preserve budget | Earlier optical fade instead of a larger grid or longer simulation lifetime |

At **12 m/s**, the production window uses a **3.60 m horizontal fade band** followed by a **0.567 m transparent strip**.
The top retains its shorter 0.85 m taper; the broad road-speed fade is horizontal only. Tiny diagnostic windows
use a proportionally smaller allowance. The band is capped to preserve near-car smoke; it cannot retain a fixed
0.30 s fade at arbitrarily high speeds without more world extent. Teleports can still evict a whole old window.

## Verification

| Check | Result |
| :--- | :--- |
| Release build, C++ / Slang | `AutoSpace`, tyre-smoke validation and shared-fluid validation build successfully |
| Combined CPU / native Vulkan | **207 pass / 0 fail**, SwiftShader Vulkan, no CPU substitute |
| Largest one-solve image-signal drop | **47.17% → 30.52%** of initial signal (35.3% reduction) |
| Last nonzero image before disappearance | **10.44% → 0.231%** of initial signal |
| Shared fluid / fallback packing | **33 / 33 pass**, including 54 preset imports and 416-byte fallback uniforms |
| Discard strip | CPU checks cover all four horizontal faces at 3, 12, 25 and 40 m/s |
| Near-car / ground contact | Remain at full opacity inside the protected region |
| Active-solver proof | Native window shifts 24 times while solver activity and residual opacity stay on |
| Final visible-image signal | Must be below 1% of initial signal before it becomes fully transparent |
| Braking | CPU check verifies the current tail's exit width does not shrink when speed becomes zero |
| Browser playback | Both GIFs decode at 321×181; changing native content verified over a full loop; zero page errors |

The native comparison uses **96×16×96** cells: the same 16×16 m horizontal size and 16.67 cm pitch, but a shorter
diagnostic height. It does not establish full car-scene quality or hardware frame timing.

## Budget and limits

| Resource | Change |
| :--- | :--- |
| Production gas allocation | **Unchanged: 96×32×96** |
| Fluid updates / pressure sweeps | **Unchanged: 30 Hz / 12** |
| Simulation lifetime / idle grace | **Unchanged: 4 s** |
| Added 3D textures / sampled textures / compute dispatches | **None** |
| Main march/composite uniforms | Same 384-byte allocation; two existing words carry the fade band and strip |
| Fallback raster uniforms | 400 → 416 bytes; 16 extra bytes per uniform slot |
| Optical arithmetic | Extra fade/weight arithmetic inside existing ray samples; no additional ray steps |
| Hardware profiling | Not measured; no FPS or zero-cost claim |

The intended trade-off is a slightly earlier, gradual thinning of distant smoke—not simulating smoke beyond the
finite window. Sustained final-build car footage and the previously reported car-capture instability remain open.

[Native validation](../../Exhibits/Images/VehicleTyreFluid/WindowExit/Validation.txt) ·
[Shared-fluid validation](../../Exhibits/Images/VehicleTyreFluid/WindowExit/FluidValidation.txt) ·
[Capture identity, native readback hashes and GIF timing](../../Exhibits/Images/VehicleTyreFluid/WindowExit/CaptureOrigin.json).
