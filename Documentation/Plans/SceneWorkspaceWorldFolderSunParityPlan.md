# Scene Workspace — World Folder & Sun Inspector 1:1 HTML-to-C++ Parity Plan

## 1. Authoritative Reference & Zero-Shortcut Mandate

- **Authoritative HTML Reference**: `https://github.com/eosclient0005-crypto/Frontier-/commit/07302227e8eca10e4f962ea4bd7de2b388ee88c7` (`Experimental/ProjectZeroEditor/` + `Experimental/FrontierEditor/`).
- **Target C++ Repository & Branch**: `egoistm1inbox/Frontier` on branch `arena/f847032b-frontier`.
- **Execution Order**: Scene Workspace first → **World Folder** items (`Sun`, `Atmosphere`, `Moons`, `Stars`, `Wind`, `Height Fog`, `Atmospheric Fog`, `Local Fog`, `Clouds`, `Local Cloud`, `Precipitation`, `Rainbow`, `God Rays`), **starting specifically with the `Sun` inspector card (`SolarInspector`)**.
- **Non-Negotiable Acceptance Gates**:
  1. **Zero Invention / Zero Hallucination**: Every card order, DOM hierarchy, hex colour, corner radius, typography weight/size, SVG glyph, curve equation, field range/unit/precision, and caption is ported verbatim from commit `07302227e8eca10e4f962ea4bd7de2b388ee88c7`.
  2. **Smooth Sliding Carousel (`PageCarousel.jsx` / `PageCarousel.css`)**: Multi-page inspector cards must slide horizontally with smooth easing (`0.32s` incoming `cubic-bezier(0.22, 0.8, 0.24, 1)` from `±42%` + `opacity: 0 → 1` over outgoing `cubic-bezier(0.4, 0, 0.6, 1)` to `∓42%` + `opacity: 1 → 0`, clipped horizontally inside `.pc-pages.pc-turning`, plus smooth pill-rail centering scroll).
  3. **Simultaneous Shared-Variable Interactivity**: Every interactive control (`SunGizmo`, `SunGraph` curves, sliders, split numeric readouts, dropdowns, quick-presence tiles, colour swatches, tags, notes, and 3-face bake cards) reads and mutates the live C++ scene state (`SolarCelestialConfiguration`, `OutlinerRecordEntry`, `SolarInstanceData`), so any two controls bound to the same variable or coupled physical state update **simultaneously on the exact same frame**.
  4. **Mandatory Dual-Render Visual Proof (`CLAUDE.md §2.1`)**: Both the HTML UI (Headless Chromium 158 + SwiftShader WebGL2) and the C++ UI (`PixelSpace` + `ImGui` + `SoftwareRasterCanvas` `.png` captures) are rendered and inspected side-by-side via `read_file`. Any visual divergence counts as a defect and must be eliminated prior to completion.

---

## 2. Step 0 HTML Baseline Audit (`07302227e8eca10e4f962ea4bd7de2b388ee88c7`)

All authoritative HTML screenshots have been rendered directly from `07302227e8eca10e4f962ea4bd7de2b388ee88c7` via Chromium 158 + SwiftShader WebGL2 (`Serve.py` on `:8092`) into `/tmp/html_ref_captures/` and visually inspected:

| Capture | Inspected Subject | Verified Dimensions & Ground Truth |
|---|---|---|
| `00-SceneWorkspace-Sun.png` | Full 3D Scene Workspace (`1440 × 1080`) | Left `Outliner` (`World` expanded, `Sun` selected), center 3D WebGL2 viewport, right `Sun` Inspector |
| `01-Sun-Page1-Overview.png` | `Sun` Page `1 / 5` (`Overview`, `344 × 2181`) | `.sun-ref-status` → `.sun-ref-card` (`Position` + `SunGizmo` + `Latitude`) → `.sun-ref-facts` (3×2) → `.direction-sliders` (`Azimuth`, `Elevation`) → `Sunlight intensity` (`22.0 ×` + `SunGraph gain` + `Intensity`) → `.world-quick-presence` (4 green-seat tiles) → `Tags` → `Notes` |
| `01b-Sun-CarouselSlideTransition.png` | Mid-transition carousel slide | Horizontal incoming/outgoing page translation inside clipped `.pc-pages` |
| `02-Sun-Page2-Temperature-RGB.png` | `Sun` Page `2 / 5` (`Temperature`, `RGB tint`) | `6500 K` metric, `Colour source` (`RGB tint`), `550 nm` / `Relative power 0.906` Planck `SunGraph`, `Colour Temperature` `6500 K` + `1000..40000 K` gradient slider, RGB hint, linear RGB note, active `#FFFFFF` `Sun Tint` |
| `02b-Sun-Page2-Temperature-Kelvin.png` | `Sun` Page `2 / 5` (`Temperature (Kelvin)`) | RGB hint hidden, `Sun Tint` swatch dimmed/disabled (`disabled={V("Colour source") === 1}`), stored RGB preserved |
| `03-Sun-Page3-SunDisc.png` | `Sun` Page `3 / 5` (`Sun disc`, `344 × 758`) | Split `0` + `.53°` metric, centered glowing `.solar-disc`, `Angular Diameter`, `Appearance` (`Muted disc` / `Radiant glare veil`), `Flare / glare` |
| `04-Sun-Page4-Dynamic.png` | `Sun` Page `4 / 5` (`Dynamic`, `344 × 2065`) | `Daylight cycle` (`15:30` + `SunGraph day` + `Local Hours`) → `Dynamic settings` (`Day duration`, `Speed`, `Direct`) → `Observer and date` (`277 day` + `SunGraph year` + `Latitude`, `Longitude`, `Day of Month`, `Month`, `Year`, `UTC offset`, `Declination`, `Equation of Time`, NOAA note) |
| `05-Sun-Page5-Baking-Unbaked.png` | `Sun` Page `5 / 5` (`Baking`, Face 1 Unbaked) | `BAKING` + `Browser bakes · the 3D viewport uses these`, `Sun lighting bake` (`Not baked · 256 × 64`), `Sun disk bake` (`Not baked · 192 × 192`) |
| `05b-Sun-Page5-Baking-Settings.png` | `Sun` Page `5 / 5` (`Baking`, Face 2 Settings) | Gold-accented resolution grid (`64×16..512×128` and `96×96..384×384`), `RESOLUTION / FORMAT / TEXELS / SIZE / X / Y` fact table, `Cancel` + gold `Bake` |
| `05c-Sun-Page5-Baking-Baked.png` | `Sun` Page `5 / 5` (`Baking`, Face 3 Baked) | Green `✓ Baked` badge (with hover details tooltip), `Rebake` & `Save` buttons, `Beam`/`Fill` `-12°..90°` LUT with `Now 34.4°` marker, `192 × 192` `-3°..3°` perspective solar disc map, `Point at the image to read it` |

---

## 3. Master World Folder Architecture (`CheckWorldInspectorLayout.mjs`)

Across all 13 World Folder descendants in Scene Workspace (`Sun`, `Atmosphere`, `Moons`, `Stars`, `Wind`, `Height Fog`, `Atmospheric Fog`, `Local Fog`, `Clouds`, `Local Cloud`, `Precipitation`, `Rainbow`, `God Rays`):

1. **Header**: Dynamic enclosing breadcrumb (`Inspector / Environment` or enclosing folder name), `29px` regular title (`#f0f0f0`), `11.5px` subtitle (`#919191`), with **no** header `Add notes` button because `NotesCard` sits at the bottom of Page 1 `Overview`.
2. **Sliding `PageCarousel` (`<InspectorTabs Look="arc">`)**:
   - `26×26` circular `<` / `>` step buttons (`#1c1c1f`, border `#ffffff12`, disabled opacity `0.35`).
   - `#141416` pill rail (`border-radius: 999px`, `1px solid #ffffff12`, smooth horizontal scroll + left/right `28px` edge fade masks) holding numbered `26px` pills (`18×18` circular number badge `#ececef` on `#141416` when active, `#2a2a2e` on `#c9ccd1` when inactive; active pill `#34343a`).
   - Right-aligned tabular page counter `1 / N` (`#8a8e95`).
   - `0.32s` horizontal page-turn animation (`±42%` translate + opacity fade) whenever switching tabs via pill click or `<` / `>`.
3. **Overview Page Invariant (`CheckWorldInspectorLayout.mjs`)**:
   - Domain reference / hero cards **always precede** `.world-quick-presence`.
   - Every World descendant renders `.world-quick-presence` (`QUICK CONTROLS · TAP A CELL TO TOGGLE`, `9px` `#777`, 4-column grid `gap: 6px`, `min-height: 68px`, `border-radius: 15px`, `#1b1c1d`, `1px solid #ffffff1d`, `25×25` circular green `.quick-icon-seat` `#29bd5d` with dark `✓` when `ON` and `#165c32` with `#24ce69` `–` when `OFF`, `#eee` `10px` label, `#52ca7d` `8px` `ON`/`OFF` status).
   - Page 1 `Overview` concludes with `Tags` (`#24303f` / `#bcd8ff` removable chips + dashed `Add tag` input) and `Notes` (`note-collection` with `1 note` + `+ Add note` pill button + inner dark `Note` card with `Write a note...`).

### World Folder Phased Queue
- **Phase 1 (Current Turn — Complete End-to-End Implementation & Proof)**:
  - Shared `InspectorPageCarousel` (`0.32s` dual-curve horizontal slide + smooth rail scroll) in `InspectorSectionPrimitives.{h,cpp}`.
  - Shared `ConstructWorldQuickPresenceSection` (`.world-quick-presence`) + interactive `Tags` & `Notes` cards in `InspectorSectionPrimitives.{h,cpp}`.
  - Complete 1:1 `Sun` Inspector (`SolarInspector.{h,cpp}` + `InspectorInstanceRegister.h` + `CelestialEphemerisSolver`) across all 5 pages and all interactive/bake states.
- **Phase 2 (Next World Celestial Items)**: `Atmosphere` (`AtmosphereReferenceCards`, `AtmosphereLab`, 6 pages), `Moons` (`MoonReferenceCards`, `MoonGlobe`, multi-moon slots), `Stars` (`CelestialRotation`, `TwinkleSignal`, `StarMap` bake).
- **Phase 3 (Next World Weather & Fog Items)**: `Clouds`, `Local Cloud`, `Wind`, `Height Fog`, `Atmospheric Fog`, `Local Fog`, `Precipitation`, `Rainbow`, `God Rays`.

---

## 4. Phase 1 Detailed Specification — Sun Inspector (`SolarInspector`) & Shared Primitives

### 4.1 Exact Design & Layout Tokens (`Editor.css`, `SunReferenceCards.css`, `PageCarousel.css`, `BakedMapCards.css`)

| Element | CSS / Visual Specification |
|---|---|
| Inspector background | `#121212` (`rgb(18,18,18)`), left border `1px solid #ffffff0e` |
| Standard `.property-card` | Fill `#191a1c` (`#181818`–`#1a1b1d`), `border: 1px solid #ffffff10`, `border-radius: 20px`, inner padding `18px` |
| `.sun-ref-status > div`, `.sun-ref-card`, `.sun-ref-facts` | Fill `#18191a`, `border: 1px solid #ffffff12`, `border-radius: 16px` |
| `.sun-ref-status` (2-col) | `grid-template-columns: 1fr 1fr; gap: 7px; padding: 12px`; caption `10px #858585`, reading `26px` weight `400` `#eaeaea`, compass suffix `11px #888` |
| `.sun-ref-card` (`Position`) | `padding: 15px`; header `☼ Position` (`12px` medium `#e4e4e4`) + right badge `2 PROPS` (`9px #777`, `border: 1px solid #ffffff15`, `border-radius: 12px`, `padding: 3px 7px`) |
| `SunGizmo` (`360 × 280` viewBox) | `cx=180, cy=143, r=103, ry=49`; horizon fill `#151515` (`0.6`), 3 inner ellipses (`0.25, 0.5, 0.75`) + 12 spokes `#ffffff12`, outer ellipse `#707070` (`0.65`), nocturnal dashed arc `#77736b` (`0.5`), diurnal golden arc `#e2ac5b` (`1.8px`), dashed plumb/horizon line `#b8aa8e`, ground shadow ellipse `#c5c0b6`, horizon crossing ring (`r=5.5`, `#181818` fill, `#f1efe7` `1.7px` stroke), radial sun glow `#ffda87`, sun core `r=8` `#f4cd75` / `#fff4c7` (`#9b805c` at night), labels `12h`, `24h`, `N`, `S`, `W`, `E` |
| `.sun-ref-facts` (3×2) | `grid-template-columns: repeat(3, 1fr)`, `padding: 12px`, cell dividers `1px solid #ffffff0b`, uppercase `9px #858585` labels (`SUNRISE`, `SUNSET`, `DAYLIGHT`, `NOON ALT.`, `PHASE`, `AIR MASS`), `16px #e4e4e4` values |
| `.direction-sliders` | Unboxed (`padding: 0 4px`), `Azimuth` (`0..360 deg`, 1 decimal) and `Elevation` (`-90..90 deg`, 1 decimal) with `92×26` split black/dark-grey capsule + `26px` pill slider |
| `SunGraph` (`LiveGraph.jsx`) | Top readout row: `{XValue} {XUnit}` (`20px` `#efefef` + `11px #888`) on left, `{SeriesName} {YValue} {YUnit}` (`11px #d9c6a1`) on right; 5 horizontal dashed grid lines + Y-axis labels, X-axis min/mid/max labels, vertical dashed probe line, smooth curve stroke (`#d9c6a1` gain, `#d2bead` Planck, `#deccaa` day, `#bbc6ac` year) with soft vertical gradient under-fill and glowing sample dot; interactive pointer drag across plot domain |
| `.world-quick-presence` | Caption `QUICK CONTROLS · TAP A CELL TO TOGGLE` (`9px #777`), 4-col `gap: 6px`, tile `#1b1c1d`, `border: 1px solid #ffffff1d`, `border-radius: 15px`, `min-height: 68px`, `25×25` circular `.quick-icon-seat` (`#29bd5d` / `#122e1b` `✓` when ON; `#165c32` / `#24ce69` `–` when OFF), label `10px #eee`, status `8px #52ca7d` (`ON` / `OFF`) |
| `SunTemperatureControl` | Top row: `Colour Temperature` (`11px #9a9a9a`) left + `{Temperature} K` (`18px` `#f0f0f0` + `11px #888`) right; `14px` rounded spectrum bar (`linear-gradient(90deg, #ff7700 0%, #ffd6ac 20%, #f9f3e8 43%, #b7cbff 75%, #9ebaff 100%)`) with `22px` `#f4f4f6` circular thumb (`1000..40000 K`, step `50`); bottom scale `1000 warm` / `5800 sun` / `40000 cool` (`9.5px #7d7d7d`) |
| Dropdown (`select`) | Full-width `34px` dark pill (`border-radius: 17px`, `#08090a`, `1px solid #ffffff16`, `#ececec` label + right chevron; clicking opens clean inline option list / cycles options) |
| `BakedMap` 3-face cards | Face 1 `Unbaked`: `Use baked image / UNAVAILABLE` square tile + `Bake` & disabled `Load image` buttons + `Not baked · W × H`; Face 2 `Bake settings`: gold-accented resolution radio cards + `RESOLUTION / FORMAT / TEXELS / SIZE / X / Y` fact box + `Cancel` / gold `Bake`; Face 3 `Baked`: green `✓ Baked` pill (with hover tooltip), `W × H`, `↺` Rebake (resets to Unbaked), `↓` Save PNG, axis-labelled LUT / perspective disc map (`Now {El}°` amber marker on lighting LUT), live cursor texel readout |

---

### 4.2 Complete Shared-Variable Coupling Matrix (Zero Desynchronization)

Every control below reads and writes a single authoritative source of truth on `SolarInstanceData` / `SolarCelestialConfiguration` / `OutlinerRecordEntry`:

1. **`Steer(Azimuth, Elevation)` Coupling (`SunGizmo` ↔ `Azimuth` slider ↔ `Elevation` slider ↔ `Manual direction` quick switch)**:
   - Dragging `SunGizmo` (`ΔAz = Δx * 0.65`, `ΔEl = -Δy * 0.60`), dragging `Azimuth` (`0..360 deg`), or dragging `Elevation` (`-90..90 deg`) sets:
     - `Solar.ManualDirectionOverride = true`
     - `Instance.RealTime = false`
     - `Solar.CycleAnimationEnabled = false`
     - `Solar.ManualAzimuthDegrees = Wrap360(Azimuth)`
     - `Solar.ManualElevationDegrees = Clamp(Elevation, -90, 90)`
   - Immediately updates on the **same frame**: both `.sun-ref-status` cards (`Above/Below horizon`, `{El}°`, `{Phase}`, `{Az}° {Compass}`), `.sun-ref-position` (`EL / AZ`, `{Az}°`), `SunGizmo` sun/shadow/plumb position, both `.direction-sliders`, `.sun-ref-facts` (`PHASE`, `AIR MASS`), `.world-quick-presence` (`Manual direction = ON`, `Real time = OFF`, `Day cycle = OFF`), and Page 5 `Now {El}°` marker.
2. **`Latitude` Dual-Page Coupling (Page 1 `Position → Latitude` ↔ Page 4 `Observer and date → Latitude`)**:
   - Both controls bind directly to `Solar.SiteLatitudeDegrees` (`-90..90 deg`).
   - Moving either updates the other slider, `-26.2°` / `26.2° S`, NOAA `Sunrise` / `Sunset` / `Daylight` / `Noon alt.`, `SunGraph Mode="day"`, `SunGraph Mode="year"`, and (when `ManualDirectionOverride == false`) the live solar `Elevation` & `Azimuth` across Page 1 and Page 5.
3. **`Intensity` & `Direct` Gain Coupling (Page 1 `Sunlight intensity` ↔ `SunGraph Mode="gain"` ↔ Page 4 `Direct`)**:
   - `Sunlight intensity` metric (`{Intensity.toFixed(1)} ×`), `SunGraph Mode="gain"` (`{Intensity} × intensity`, `Combined gain {Intensity * Direct} ×`), and `Intensity` slider (`0..60 ×`) all bind directly to `Solar.SolarIntensityMultiplier`.
   - Dragging either the `SunGraph` plot or the `Intensity` slider updates both plus the `22.0 ×` hero readout simultaneously; changing `Direct` (`0..5 ×`) on Page 4 updates the `Combined gain` slope on Page 1.
4. **`.world-quick-presence` Mutual Exclusion (`Enabled`, `Real time`, `Day cycle`, `Manual direction`)**:
   - `Enabled`: toggles `Entry.VisibilityEnabled` and `Solar.SolarEnabled` together.
   - `Real time`: when toggled ON, sets `CycleAnimationEnabled = false` and `ManualDirectionOverride = false`, and populates `LocalHours`, `DayOfMonth`, `Month`, `Year`, `UtcOffsetHours` from the system clock.
   - `Day cycle`: when toggled ON, sets `RealTime = false` and `ManualDirectionOverride = false`, and updates Page 4 `Daylight cycle` caption (`Day cycle running · Quick controls on the Overview pause it`).
   - `Manual direction`: when toggled ON, captures current solved `(Azimuth, Elevation)` into `(ManualAzimuthDegrees, ManualElevationDegrees)` and disables `RealTime` and `CycleAnimationEnabled`.
5. **`Temperature` ↔ `Colour source` ↔ `Sun Tint` Coupling (Page 2 `Temperature`)**:
   - `6500 K` hero metric, `SunGraph Mode="temperature"` Planck curve, `Colour Temperature` numeric readout, and the `1000..40000 K` spectrum slider all bind directly to `Solar.ColorTemperatureKelvin`.
   - Adjusting the `Colour Temperature` slider automatically sets `Solar.TintSource = SolarTintSource::KelvinTemperature` while leaving `Solar.ManualRgbTint` untouched (`CheckSunTemperatureControls.mjs` invariant!).
   - Switching `Colour source` between `RGB tint` (`0`) and `Temperature (Kelvin)` (`1`) toggles the `"Adjust temperature to use the Kelvin colour source."` hint and enables/disables the `Sun Tint` swatch without overwriting `ManualRgbTint` or `ColorTemperatureKelvin`.
   - Dragging horizontally on `SunGraph Mode="temperature"` updates `Instance.SpectrumWavelengthNm` (`380..780 nm`) and the live `Relative power` readout.
6. **`Sun disc` Coupling (Page 3 `Sun disc`)**:
   - `Angular Diameter` (`0.1..5.0 deg`), `Appearance` (`Muted disc` / `Radiant glare veil`), and `Flare / glare` (`0..2 ×`) update the `0.53°` split metric and `.solar-disc` radius (`min(120, 20 + d * 30)` px) + radiant corona halo simultaneously.
7. **`Local Hours`, `Speed` ↔ `Day duration`, and `Day of Year` ↔ `Month`/`Day` Coupling (Page 4 `Dynamic` ↔ Page 1 `Overview`)**:
   - `SunGraph Mode="day"` and `Local Hours` slider (`0..24 h`) both bind directly to `Solar.LocalHours`, updating `15:30` hero time, `15.50 h` on Page 1, and NOAA `Azimuth`/`Elevation` (when not in `Manual direction`).
   - Selecting `Speed` (`x1`, `x8`, `x30`, `x100`) sets `Solar.DayDurationHours = 24.0f / {1, 8, 30, 100}[Idx]`; dragging `Day duration` (`0.01..168 h`) sets `Solar.CycleSpeedPreset = DayCycleSpeedPreset::Custom`.
   - Dragging `SunGraph Mode="year"` (`1..365 day`) converts day-of-year (2026 calendar) into `Solar.Month` (`1..12`) and `Solar.DayOfMonth` (`1..31`) simultaneously; dragging `Month` or `Day of Month` moves the `SunGraph Mode="year"` marker and updates `Declination`, `Equation of Time`, and Page 1 `Sunrise`/`Sunset`/`Daylight`/`Noon alt.`.
8. **3-Face `Baking` Coupling (Page 5 `Baking` ↔ `ActiveMedium` + `Solar`)**:
   - Both `Sun lighting bake` and `Sun disk bake` start in `Unbaked` state (`0` texture uploads until `Bake` is clicked, preventing frame stalls).
   - Once baked, mutating `Solar` (`ColorTemperatureKelvin`, `ManualRgbTint`, `TintSource`, `Elevation`, `Azimuth`) or `ActiveMedium` automatically updates the baked LUT signature and re-bakes cleanly, while clicking `Rebake` (`↺`) forgets the bake and returns to `Unbaked` (`BakedMapCards.jsx` exact behavior).

---

## 5. File-by-File Implementation Plan (Phase 1)

1. **`Engine/Components/Controls/InspectorSectionPrimitives.{h,cpp}`**:
   - Add `InspectorPageCarouselState` + `InspectorPrimitives::ConstructPageCarousel(...)`:
     - Wraps `ConstructPageStrip` (with smooth `RailScrollX` interpolation and `26px` exact `PageCarousel.css` step/pill styling) + `0.32s` dual-bezier horizontal page-turn transition using `PixelSpace::BeginGroup` / `EndGroup` (`±42%` translateX + vertex alpha fade) inside a horizontal clip rect, exposing `QueryAnimating()` so `InspectorRegistry` ticks frames smoothly at 60+ FPS during every slide.
   - Add `InspectorPrimitives::ConstructWorldQuickPresenceSection(...)`:
     - Exact 1:1 port of `<QuickControls Variant="world-presence">` (`QUICK CONTROLS · TAP A CELL TO TOGGLE`, 4-col `#1b1c1d` `15px`-radius tiles, `25×25` circular `#29bd5d` / `#165c32` seats with crisp vector `✓` / `–`, `#eee` label, `#52ca7d` `ON`/`OFF` status), reusable across all 13 World Folder inspectors.
   - Add `InspectorPrimitives::ConstructDropdownFieldRow(...)`:
     - Exact 1:1 port of `.field select` (`34px` `#08090a` full-pill selector with popup/inline option list).
   - Add interactive `ConstructEditableTagsSection(...)` and `ConstructNoteCardsSection(...)` matching `TagsCard` (`environment ×`, `sky ×`, `light ×`, `+ Add tag`) and `NotesCard` (`1 note`, `+ Add note`, inner `Note` card with target/remove buttons and `Write a note...`).
2. **`Engine/Editor/Inspectors/InspectorInstanceRegister.h`**:
   - Extend `SolarInstanceData` with non-intrusive UI state fields required for 1:1 `07302227` parity: `SpectrumWavelengthNm = 550.0f`, `TagList` (`{"environment", "sky", "light"}`), `NoteCards`, and per-map 3-face bake state (`LightingBakeState`, `LightingBakeSizeIdx`, `DiskBakeState`, `DiskBakeSizeIdx`), plus align default `Solar` seed values (`Month = 10`, `DayOfMonth = 4`, `AppearanceMode = Muted`, `SunGlareStrength = 1.0f`, `AngularDiameterDegrees = 0.53f`) with `07302227`.
3. **`Engine/Editor/Inspectors/SolarInspector.{h,cpp}`**:
   - Replace the legacy `Sun now` implementation with the exact 5-page `07302227` Sun Inspector (`Overview`, `Temperature`, `Sun disc`, `Dynamic`, `Baking`), powered by `InspectorPageCarouselState`, `CelestialEphemerisSolver::SolveSolarEphemeris`, exact NOAA `DaySummary` (`Sunrise`, `Sunset`, `Daylight`, `Noon alt.`, `Phase`, Kasten-Young `Air mass`), pure-vector `SunGizmo`, interactive 4-mode `SunGraph`, `SunTemperatureControl` spectrum ramp, `.solar-disc`, and 3-face `Sun lighting bake` (`256×64` beam-over-fill LUT + `Now {El}°` marker) & `Sun disk bake` (`192×192` perspective solar sky/disc).
4. **`Engine/Editor/Inspectors/InspectorRegistry.{h,cpp}`**:
   - Include `Solar.QueryCarouselAnimating()` in `InspectorRegistry::QueryActiveSignature()` / animation liveness so RetainedCanvasCache replays smoothly after the `0.32s` carousel animation settles and updates at full FPS while sliding.
5. **Verification & Visual Parity Harness (`Exhibits/StandaloneInspectorsValidation.cpp` + Sun Full-Page Parity Captures)**:
   - Fix the zero-upload assertions in `StandaloneInspectorsValidation.cpp` if needed and add full-height (`344 × H`) C++ `.png` captures of all 5 Sun pages (`Overview`, `Temperature` RGB & Kelvin, `Sun disc`, `Dynamic`, `Baking` Unbaked / Settings / Baked, plus mid-slide carousel transition) alongside automated C++ unit assertions for every shared-variable coupling!
   - Inspect every HTML `.png` vs C++ `.png` pair via `read_file` and refine layout/spacing/colours until 1:1 visual parity is achieved.
