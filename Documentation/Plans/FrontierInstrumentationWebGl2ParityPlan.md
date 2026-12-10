# Frontier Instrumentation WebGL2 Parity Plan (Phase 4)

> **Goal**: bring `Workbench/Units/CenterConsoleHmiEncoder.js` to 1:1 parity with
> `Engine/Components/Instrumentation/CenterConsoleHmiEncoder.cpp` (4,583 lines, validated),
> then screenshot both surfaces for Phase 5 parity evidence.
>
> **Authority**: the C++ encoder + `Exhibits/VehicleInstrumentationValidation.cpp` are the
> source of truth. The JS mirrors them for the WebGL2 demo (`index.html`).

---

## Status

| Step | State |
| :--- | :--- |
| C++ Phase 3 rewrite + validation harness green | ✅ `f7ad0b8`, `8224eaf` |
| SPIR-V compile (`slangc`, both shaders, vertex+fragment) | ✅ 4/4 targets |
| Outfit font wired into all 39 HMI render call sites | ✅ `8224eaf` |
| `Projects/AutoSpace/Source/*` delta assessment | ✅ none needed (additive changes only) |
| `HmiCommand`/`HmiPageId` enum sync + headless validation | ✅ `05a9552` |
| Toolkit function ports (missing JS widgets) | ⬜ |
| Page encoder ports (17 pages + 2 overlays) | ⬜ |
| `applyTouchResult` cases for commands 148..255 | ⬜ |
| Phase 5: WebGL2 screenshots + C++/JS parity | ⬜ |

---

## Page map (id → C++ encoder → current JS encoder)

| Id | C++ encoder (authority) | Current JS encoder | Delta |
| :-- | :--- | :--- | :--- |
| 0 RouteNavigation | `EncodeConnectPortalPage` | `encodeRouteNavigationPage` | replace (content → Connect) |
| 1 VehicleDynamics | `EncodeTuneBenchPage` | `encodeVehicleDynamicsPage` | replace |
| 2 CabinClimate | `EncodeLightingBenchPage` | `encodeCabinClimatePage` | replace |
| 3 CameraTelemetry | `EncodeTelemetryDashboardPage` | `encodeCameraTelemetryPage` | replace |
| 4 MediaAcoustics | `EncodeTeamRadioPage` | falls back to home | new encoder |
| 5 AppLauncherHome | `EncodeHomeLauncherPage` | `encodeAndroidHomeLauncher` | replace (favorites + dock + banner) |
| 6 VehicleCustomizerApp | `EncodePaintBenchPage` | `encodeVehicleCustomizerPage` | replace |
| 7 EditorialFeedApp | `EncodeExchangeConverterPage` | `encodeEditorialFeedPage` | replace |
| 8 ApplicationMarketApp | `EncodeMarketplacePage` | `encodeApplicationMarketPage` | replace (6-slot grid) |
| 9 ArcadeRacerApp | `EncodeArcadeRacerPage` | `encodeArcadeRacerPage` | replace (5-game suite) |
| 10 AppearanceThemeApp | `EncodeSettingsPreferencesPage` | `encodeAppearanceThemePage` | replace (theme + ambient) |
| 11 TelemetryStorageApp | `EncodeGalleryViewerPage` | `encodeTelemetryStoragePage` | replace |
| 12 RecentAppsOverview | `EncodeRecentOverviewPage` | `encodeRecentAppsOverviewPage` | replace (4-card contract) |
| 13 MessagingChatApp | `EncodeMessagesThreadPage` | `encodeMessagingChatPage` | replace (3-column rail) |
| 14 CockpitClusterApp | `EncodeCockpitClusterPage` | falls back to home | new encoder |
| 15 EnergyPowertrainApp | `EncodeEnergyPowertrainPage` | falls back to home | new encoder |
| 16 WalletFinanceApp | `EncodeWalletFinancePage` | falls back to home | new encoder |
| overlays | `EncodeControlShadeOverlay`, `EncodeLockScreenOverlay` | none | new |

Also port `ApplyTouchCommand` (C++ :3568) → `applyTouchResult` cases for `148..255`,
and keep `AdvanceApplicationTimeline` in sync (already carries market/messenger/arcade).

---

## Toolkit gaps (C++ has, JS lacks) — port into `Workbench/Runtime/GraphicalInterfaceWidgets.js`

| C++ (`GraphicalInterfaceWidgets.cpp`) | JS plan |
| :--- | :--- |
| `AppendSegmentedTrack` (:261) | `appendSegmentedTrack` |
| `AppendLabeledSlider` (:366) | `appendLabeledSlider` |
| `AppendMessengerAvatarDisc` | `appendMessengerAvatarDisc` |
| `AppendStatusRibbon` (:876) | `appendStatusRibbon` |
| `AppendHeadsUpBanner` (:1181) | `appendHeadsUpBanner` |
| `AppendCircularAppIcon` | `appendCircularAppIcon` |
| `AppendRingStroke` | `appendRingStroke` |
| `AppendLocalSettingRow` | `appendLocalSettingRow` |
| `QueryThemeScheme` (:73) | `queryThemeScheme` |
| `AppendWindowHeader` (:1139) | reuse existing `appendApplicationTopBar` (verify arg parity) |
| `AppendSwitchControl` | reuse existing `appendToggleSwitch` (verify arg parity) |

Direct 1:1 JS equivalents already present: `appendText` (for `AppendLocalText`),
`appendFilledDisc`, `appendOrientedBar`, `appendOscilloscopeStrip`, `appendCollimatedReticle`,
`appendRoundedPanel`, `appendStudioMeshViewport`, `registerInteractiveZone`,
`queryAmbientAccentTint`, `appendBottomNavigationDockBar` (for `AppendNavigationDock`),
`appendCommandCapsule` (for `AppendActionCapsule`), `appendSurfaceContainer` (for `AppendLocalPanel`).

---

## Translation idioms (established from existing JS)

- `AppendLocalText(OutBuffer, Typeface, x, y, s, str, color, align, spacing)`
  → `GaugeComponents.appendText(buf, typeface, str, x, y, s, color, align, spacing)`
- `RgbaColor{r,g,b,a}` → `[r, g, b, a]`
- `Configuration.Field` → `config.field` (decapitalize; `DriverCabinCelsius` → `driverCabinCelsius`)
- `Reading.Field` → `reading.field`
- `HmiTouchCommand::X` → `HmiCommand.X`
- `RegisterInteractiveZone(&HitRegions_, X, cx, cy, w, h)`
  → `GraphicalInterfaceWidgets.registerInteractiveZone(this.hitRegions, HmiCommand.X, cx, cy, w, h)`
- `AppendActionCapsule(B, &Regions, Typeface, Theme, Cmd, CapsuleButtonDescriptor{...})`
  → `GraphicalInterfaceWidgets.appendCommandCapsule(buf, this.hitRegions, typeface, HmiCommand.Cmd, { centerX, centerY, widthPx, heightPx, labelText, hoveredFocus, accentTint })`
- `AppendLocalPanel` / `AppendRoundedPanel` → `GraphicalInterfaceWidgets.appendSurfaceContainer(buf, { centerX, centerY, widthPx, heightPx, cornerRadiusPx, primaryTint, secondaryTint })`
- `std::snprintf` → template literals
- Hit regions: `this.hitRegions.length = 0` each `encodeSurface` (already done)

## Validation

- `node Exhibits/CenterConsoleHmiEncoderJsValidation.mjs` — enum parity + headless encode
  of all 17 pages (primitives + zones per page). Extend with per-page primitive floors
  once ports land (messenger ≥ 220 mirrors the C++ contract).
- C++ harness stays authoritative: `g++` recipe in session notes, output
  `/tmp/vehicle_instrumentation_validation`.

## Commit discipline

Commit + push at the end of every work turn (`git push origin arena/ad04969d-frontier`).
