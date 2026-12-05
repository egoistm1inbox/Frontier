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
- That first moving capture showed overly faint smoke; the final source radius / gain were adjusted conservatively
  without changing the cold gate or adding wind. Final regression rerun and onset / stopped-car captures pending.
- Existing shadow regression was corrected to project the *occupied smoke* along the sun ray to tarmac. The earlier
  contact-point ray missed the smaller advected plume; the optical-depth assertion was retained, not weakened.
- The default gas cell **count** is unchanged. Cell size changed, so world extent is smaller rather than memory
  increasing. The optical march remains half-resolution; close-up pixel softness / aliasing is not claimed eliminated.
