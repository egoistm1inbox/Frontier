# New tyre smoke — animated native preview

**Two camera views of the current fluid smoke, captured directly from C++ / Vulkan.**
Each loop covers **6 simulated seconds**: one second of prescribed tyre drift, then release, rise and fade.
These are isolated smoke tests with a fixed chassis pose—not car-driving footage or a particle-system replacement.

## Front-quarter view

![Native tyre smoke growing, lofting and fading over six seconds — front-quarter camera](../../Exhibits/Images/VehicleTyreFluid/Transport/NativeSmokeQuarter.gif)

[Open GIF at full size](../../Exhibits/Images/VehicleTyreFluid/Transport/NativeSmokeQuarter.gif).

## Side view

![The same native smoke simulation growing, lofting and fading — side camera](../../Exhibits/Images/VehicleTyreFluid/Transport/NativeSmokeSide.gif)

[Open GIF at full size](../../Exhibits/Images/VehicleTyreFluid/Transport/NativeSmokeSide.gif).

## Still images — shown inline

### 1 second — end of tyre input

![Front-quarter native smoke at one second](../../Exhibits/Images/VehicleTyreFluid/Transport/PreviewQuarter-30.png)

### 2 seconds — released smoke

![Front-quarter native smoke at two seconds](../../Exhibits/Images/VehicleTyreFluid/Transport/PreviewQuarter-60.png)

### 3 seconds — expanded residual plume

![Front-quarter native smoke at three seconds](../../Exhibits/Images/VehicleTyreFluid/Transport/PreviewQuarter-90.png)

## What this does and does not show

| Detail | Capture |
| :--- | :--- |
| Simulation / renderer | Actual production tyre-fluid coupling, Vulkan solve and Slang volume rendering |
| Window | 48×32×48 diagnostic window, production 16.67 cm voxel pitch and tuning |
| Timing | 90 native image samples per view, 15 samples per simulated second; normal-speed GIF playback |
| Camera / image size | Two fixed cameras, 642×362 native pixels; click either GIF for its full image |
| Processing | GIF palette encoding only; no painted smoke, crossfades, motion interpolation or generated images |
| Test input | One prescribed slipping wheel; the normal release ramp remains after inputs are removed at 1 second |
| Not established | Final in-car appearance, sustained gameplay capture stability or hardware FPS |

The browser now displays embedded PNGs and animated GIFs directly, rather than treating image syntax as links.
The separate final-build car-capture crash is still open; no older car animation is presented as this capture.

[Implementation and measured limits](TyreSmokeTransportReport.md).

## Capture and browser verification

The optional native capture runs the full regression suite and records both cameras from the same simulated
state. Its latest complete run passed **197 checks, zero failures**. Browser verification checks five decoded
inline images, changing GIF pixels, correct image MIME types and blocked image-path traversal. Nine additional
Markdown image/path/escaping checks pass via `node Automation/ValidateMarkdownImageRendering.cjs`.

Reproduce the capture and GIF encoding from the repository root:

```text
VK_ICD_FILENAMES=ExternalPackages/VulkanCompute/SwiftShader/vk_swiftshader_icd.json Build/VehicleTyreSmokeValidation --gpu Build/CompiledShaders Build/SmokeGifFinal
.venv/bin/python Automation/EncodeNativeSmokeGif.py --source Build/SmokeGifFinal
python3 Automation/ServeMarkdownStudio.py --host 0.0.0.0 --port 8080 --document Documentation/Plans/TyreSmokeGifPreview.md
```

The encoder requires Pillow. GIFs retain six-second playback timing; the encoder may combine consecutive
identical empty images without altering their duration. Individual raw PNGs remain in the ignored build folder;
[readback hashes and GIF timing](../../Exhibits/Images/VehicleTyreFluid/Transport/AnimationOrigin.json) identify
the delivered sequence. No executable or full raw-image batch is added to Git.

[Native capture results](../../Exhibits/Images/VehicleTyreFluid/Transport/AnimationValidation.txt) ·
[Browser check results](../../Exhibits/Images/VehicleTyreFluid/Transport/BrowserChecks.json).
