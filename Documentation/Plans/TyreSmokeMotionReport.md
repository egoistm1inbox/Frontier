# Tyre Smoke Motion Improvement

## Scope — 2026-12-05

Improve the **existing live volumetric smoke** used by AutoSpace. This does not integrate or visually validate
the separate bounded particle implementation. No replacement renderer or illustrated smoke proof.

| Mechanism | Choice | Reason |
| :--- | :--- | :--- |
| Vehicle wake | Two finite, opposite-sign `Orbit` force descriptors plus localized `DirectedStream` | Reuses CPU / Slang force equations; no infinite rotating column dragging the trail |
| Lingering trail | World-coordinate coarse/fine `CurlNoiseTurbulence`, independent of chassis pose | Continuous spatial eddies rather than per-puff random shaking |
| Ambient transport | World-coordinate `DirectedStream` with constant falloff | Relaxes velocity toward wind instead of accelerating smoke forever |
| Thermal rise | Existing temperature-driven buoyancy / cooling | Already native on CPU / Vulkan; cooling naturally reduces lift |
| Ownership | Vehicle-relative descriptors only near the chassis; ambient descriptors stationary | Old smoke stays in world coordinates |
| Control | Runtime motion toggle | Force-on / force-off comparisons using identical physics; not a rollback of release fixes |

Validation will cover finite wake reach, rotation / translation, opposite circulation, fixed ambient descriptors,
zero-density force injection, idle sleep, CPU / GPU execution, plus native image readbacks if the build succeeds.
Completion and visual findings will be recorded below, with limitations explicit.

## User-reported defects supersede the initial motion tuning

The supplied screenshots show isolated smoke spots across the ground, strong orange tyre illumination,
excessive startup release, stationary release, plus visible sampling resolution. They are user evidence,
not captures from this working tree; exact executable identity is unknown.

| Inspected cause | Correction |
| :--- | :--- |
| Cold 200 W slip could directly create smoke | Heat corroboration, loaded contact for power-based release, 4 kW engage / 2.4 kW release hysteresis |
| Fast 50 ms onset, high injection gain | 250 ms onset; rate cap; gain 10.5 → 4.5 |
| Ballistic tread fling / arch outwash | 2 m/s fling cap; reduced lift, smaller release radii and arch share |
| Persistent density / momentum | Stronger density and velocity decay; short four-second residual window |
| Proposed default ambient wind | Removed: default wind is exactly zero; ambient force relaxes velocity toward still air |
| Warm rubber created orange GI lighting above 585 K | Removed the non-burning ember point-light shortcut |
| Brief hot surface flash rendered tyre fire immediately | Visible flame / associated lighting require two seconds of sustained bulk rubber above 613 K; physical tyre readings are not overwritten |
| 32 cm gas cells / fixed 40 ray samples | 20 cm cells in the same fixed cell allocation; adaptive sub-cell optical spacing, capped at 128 samples |
| New per-tick force descriptors shared by in-flight solves | Separate descriptor buffer per retired solve slot |

These changes improve the existing fluid renderer only. No particle integration claim, no forced reattachment
of old smoke to the car, no hard visual clipping sphere around the chassis. A short residual trail remains intentional.
Thermal thresholds and visible-fire confirmation are effect tuning, not a calibrated thermochemical validation.


## Verification checkpoint

- Whole `AutoSpace` target and `VehicleTyreSmokeValidation` built successfully, including Slang optical compilation.
- First revised CPU suite: **114 passed, 0 failed**. Native suite: **157 passed, 0 failed**, including actual
  force-on / force-off GPU velocity readbacks across retired descriptor slots.
- Native `512×288` idle capture after ten simulated seconds: **zero smoke sources, zero solves, zero smoke
  rendered, zero burning wheels**. Rear flash/tread readings remain 328.15 K.
- That first moving capture showed overly faint smoke; source radius / gain were adjusted conservatively
  without changing the cold gate or adding wind. Native final optical/source settings were then read back at 512×288;
  the later stopped-fire correction and failed final onset/stop attempts are detailed below.
- Existing shadow regression was corrected to project the *occupied smoke* along the sun ray to tarmac. The earlier
  contact-point ray missed the smaller advected plume; the optical-depth assertion was retained, not weakened.
- The default gas cell **count** is unchanged. Cell size changed, so world extent is smaller rather than memory
  increasing. The optical march remains half-resolution; close-up pixel softness / aliasing is not claimed eliminated.


## Stopped-car finding and second correction

A genuine post-burnout native run reached **0.000102 km/h**, rear tread **442.919 K**, flash **523.149 K**,
and only **0.422429 m/s** numerical slip, yet retained **0.621423 smoke flux / three smoking wheels**.
The physics smoke channel includes residual physical tyre-fire state; heat corroboration alone did not block it.
The live source now requires **loaded sliding contact at ≥0.65 m/s**, or **confirmed sustained bulk-rubber fire**,
before that channel can feed smoke. Power release uses the same contact/slip gate. Genuine stationary wheelspin
remains valid. A regression replays those exact stopped-car readings and requires zero smoke, solves and lights.
The physics heat/fire simulation is not silently overwritten to hide the input state.

The final cold-to-onset capture at 384×216 failed with process exit **139** immediately after tick 32;
last telemetry still showed zero fluid solves and a rising, small smoke rate. This is an unresolved native
first-activation stability problem on SwiftShader, not a successful startup-to-drift verification.
A previous warm-start 512×288 moving capture completed 48 presentations with actual depth-occluded fluid,
zero burning wheels, restrained/faint smoke near the wheels. It is not final-settings evidence.


## Native evidence and limits

| Evidence | Result | Scope |
| :--- | :--- | :--- |
| [Ten-second idle](../../Exhibits/Images/VehicleTyreFluid/SmokeMotion/IdleAfterTenSeconds.png) / [telemetry](../../Exhibits/Images/VehicleTyreFluid/SmokeMotion/IdleTelemetry.txt) | Clean car, zero release / solves / rendered fluid | Source threshold 418.15 K, before last stopped-fire gate (which only further restricts release) |
| [Warm-start moving car](../../Exhibits/Images/VehicleTyreFluid/SmokeMotion/MovingWarmStart.png) / [telemetry](../../Exhibits/Images/VehicleTyreFluid/SmokeMotion/MovingTelemetry.txt) | Native 512×288, subtle tyre-local smoke, no orange flame; foreground pillar obstructs part of car | Gain 4.5, final small-source radius and optical march; before stopped-fire gate |
| [Stopped defect telemetry](../../Exhibits/Images/VehicleTyreFluid/SmokeMotion/StoppedDefectTelemetry.txt) | Exposed unwanted release after braking | Deliberately retained as a failure, not called a pass |
| [Onset crash telemetry](../../Exhibits/Images/VehicleTyreFluid/SmokeMotion/OnsetCrashTelemetry.txt) | Exit 139 after 32 of requested 144 presentations | Not a completed sequence / no animation fabricated |
| Corrected stopped-car capture | Exit 139 before first readback at 320×180 | No corrected stopped-car image claimed |

The image evidence is **not** a full validation of trail locality or elimination of blockiness. Native software-Vulkan
stability blocks the final sustained onset/stop sequence. The moving image is subtle, not a dense-cloud demonstration.
All images above are unpainted native engine PNG readbacks. This report does not claim hardware-GPU performance.

### Reproduction

```sh
cmake --build Build --target VehicleTyreSmokeValidation AutoSpace -j2
VK_ICD_FILENAMES="$PWD/ExternalPackages/VulkanCompute/SwiftShader/vk_swiftshader_icd.json" \
  ./Build/VehicleTyreSmokeValidation --gpu Build/CompiledShaders
VK_ICD_FILENAMES="$PWD/ExternalPackages/VulkanCompute/SwiftShader/vk_swiftshader_icd.json" \
  ./Build/Projects/AutoSpace/AutoSpace --headless --frames=4 --width=512 --height=288 \
  --lobby=4 --camera-preset=4 --drive-test=idle --capture-png=Build/Idle.png
```

Additional scenarios: `smoke-onset` (cold start then steer), `settled-stop` (warm burnout then seven-second brake),
`smoke-stop` (drive sequence then brake at presentation 120). `--smoke-motion=off` disables new force descriptors,
**not** the thermal/source/render corrections, so it must not be labelled the old buggy build.


## Final regression result — 159 passed, 0 failed

The rebuilt corrected source passed **159 CPU + native Vulkan checks, zero failures**, including the exact hot,
stationary readings that previously restarted smoke. [Full output](../../Exhibits/Images/VehicleTyreFluid/SmokeMotion/Validation.txt).
Legacy source-budget / timestep / force fixtures were changed to provide genuine loaded sliding contact instead of
claiming smoke from zero-slip or unloaded warm tyres. Assertions were preserved. Confirmed sustained stationary
fire still has its own test and can emit; a stopped non-burning tyre cannot use residual physical fire as a bypass.
SwiftShader still reports unsupported-capability warnings; native small-grid solver/optics tests passed despite them.

**Status: corrective implementation saved; not visual completion.** Before proceeding with further realism work,
resolve the native first-activation crash and repeat sustained startup, drifting, stationary wheelspin, release/stop,
and matched force-on/off car captures. Physical-GPU performance and close-up optical quality remain unverified.


## Follow-up: remaining fire / resolution defects

The user's next screenshots still show oversized white flames and a roof-height spreading cap.
The previous passing checks are not visual or fire-lifecycle acceptance. See
[TyreFireDriftSmokeCorrectionPlan.md](TyreFireDriftSmokeCorrectionPlan.md) for verified source findings,
current resolution and the new strict drift-only release / ignition / extinction / optical-quality plan.
This follow-up is documentation only, with no additional runtime fixes claimed.
