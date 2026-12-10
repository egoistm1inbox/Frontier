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
| JS enum sync (`VehicleInstrumentReading.js`, 277 commands / 17 pages) | ✅ `05a9552` |
| Encoder helpers + theme tables + `queryThemeScheme` | ✅ `47e9b99` |
| Toolkit methods (ribbon, header, switch, track, slider) | ✅ `4683c76` |
| Circular icons + heads-up banner + disc/ring helpers | ✅ `e8dd084` |
| Shell config fields + overlay touch vocabulary + shade/lock overlays | ✅ `f5781cd` |
| Home launcher page + drawer contracts | ✅ `ad5713f` |
| Connect + Team Radio (waveform parity) | ✅ `5d6aff3` |
| Tune + Lighting benches | ✅ `3aee6af` |
| Paint + Telemetry benches | ✅ `577d8f2` |
| Exchange + Marketplace | ✅ `75dba8b` |
| Settings + Gallery | ✅ `ee2f67a` |
| Recent + Wallet | ✅ `44436a8` |
| Energy + Cockpit | ✅ `4267bd8` |
| Messages thread (3-column chat) | ✅ `3211d07` |
| Arcade racer — all 19 C++ encoders ported | ✅ `4267bd8`…`3211d07` |
| `appendNavigationDock` + `encodeSurface` dispatch flip, 13 legacy encoders retired | ✅ `bb02dfd` |
| JS validation: 19 sections, full touch contracts | ✅ `node Exhibits/CenterConsoleHmiEncoderJsValidation.mjs` |
| Phase 5: WebGL2 screenshots + C++/JS parity — headless SwiftShader capture of 15 HMI states (`Exhibits/CenterConsoleHmiJsScreenshot.mjs`) + 10/10 paired luma-MAE PASS, range 1.23-26.90 against `Exhibits/Images/VehicleInstrumentation/*.png` (`Exhibits/CenterConsoleHmiParityCompare.mjs`) | ✅ `3ee8481` |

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
