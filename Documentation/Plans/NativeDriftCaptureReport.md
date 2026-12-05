# Native AutoSpace Drifting Capture — 2026-12-05

**Actual native C++/Vulkan images, not an illustration.**
[Play the GIF](../../Exhibits/Images/VehicleTyreFluid/AutoSpaceDrift.gif).

**Critical scope correction:** this capture uses AutoSpace's existing `VehicleTyreFluidCoupling` /
`FluidVulkanGpuExecutor` smoke. The new `TyreSmokeParticleSystem` is not connected to the AutoSpace vehicle
or its viewport. The earlier 33-check validation does **not** prove that bounded particles render around the
live car. Its byte-count query is an estimated particle-record footprint, not measured native VRAM usage.

| Evidence | Result |
| :--- | :--- |
| Native executable | `Build/Projects/AutoSpace/AutoSpace`, source revision `e093885` |
| Capture | 240 presentation ticks; 60 distinct PNG readbacks, one per four ticks |
| GIF | 320 × 180; 60 images; 4,000 ms playback; 665,273 bytes |
| Driving | Full throttle; steer + handbrake at tick 84; countersteer at tick 150 |
| Motion | Peak sampled speed 49.1446 km/h; final yaw −179.718° |
| Smoke | All 60 captured samples report `SmokeWheels=4`, `FluidRendered=1`, `DepthSource=2` |
| Final solver telemetry | 119 solves; six sources; four smoking wheels; four burning wheels; GPU-resident fluid |
| Execution device | SwiftShader software Vulkan, **not** physical-GPU performance evidence |
| Image encoding | Direct PNG-to-GIF encoding; shared 256-colour quantization; no drawn car, smoke, or telemetry |
| Limitations visible in capture | Native training-ground portal transit near tick 104; portal geometry briefly obstructs the camera; tyre fire appears later |

## Evidence files

- [GIF](../../Exhibits/Images/VehicleTyreFluid/AutoSpaceDrift.gif)
- [Per-image SHA-256 manifest](../../Exhibits/Images/VehicleTyreFluid/AutoSpaceDrift.json)
- [Full successful native run output](../../Exhibits/Images/VehicleTyreFluid/AutoSpaceDriftTelemetry.txt)

Raw PNG readbacks remain under ignored `Build/NativeDrift320/`; they are not added as a large duplicate image set.
GIF playback rate reflects the simulation clock, **not** measured rendering throughput.

## Reproduction

Prepare the repository's pinned dependencies / Slang / SwiftShader, configure CMake, then build `AutoSpace`.

```bash
VK_ICD_FILENAMES="$PWD/ExternalPackages/VulkanCompute/SwiftShader/vk_swiftshader_icd.json" \
  ./Build/Projects/AutoSpace/AutoSpace \
  --headless --frames=240 --width=320 --height=180 --lobby=4 --camera-preset=4 \
  --drive-test=drift-sequence --capture-sequence=Build/NativeDrift320 \
  --capture-png=Build/NativeDrift320/Final.png

# Requires Pillow; encoding only, no recreated simulation or rasterization.
python3 Automation/EncodeNativeCapture.py Build/NativeDrift320 \
  Exhibits/Images/VehicleTyreFluid/AutoSpaceDrift.gif
```

`--capture-sequence` reads the actual final presented/offscreen GPU image through the existing native readback
function. It reports vehicle position, yaw, speed, rear slip, smoke-wheel count, fluid solve count, rendering
status, and depth source for each saved image. Readback failure returns a nonzero exit status after teardown.
The encoder rejects identical-only PNG sequences and writes a manifest containing source image hashes.

An earlier `480×270 --verify` recording crashed inside SwiftShader before the first saved image; its cause is
not isolated. The successful `320×180` recording omitted `--verify` and used a temporary signal-backtrace
preload solely for crash diagnosis. That shim draws nothing. Native output still contains unsupported-capability
warnings; this is not a validation-layer cleanliness claim.

## Remaining bounded-particle work

Connect real vehicle readings to the bounded simulator, connect its records to an actual Vulkan upload / dispatch /
draw path, verify depth in that path, then record a separate native car GIF. Until then, do not present this fluid
GIF or the synthetic depth PNG as proof that the bounded particle implementation is integrated.
