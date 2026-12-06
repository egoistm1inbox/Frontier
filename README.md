# Frontier OS

An Android-style operating system for a vehicle head unit, written in plain HTML/CSS/ES modules with a WebGPU 3D renderer and a Canvas 2D fallback. There is no build step and there are no dependencies. The code is split into layers (OS core → services → apps → gfx) so it can be ported to C++ later.

## Run

```bash
python3 tools/serve.py        # http.server with caching disabled (port 8080)
# open http://localhost:8080
```

URL flags: `?reset` (factory reset), `?gpu=0` (Canvas renderer instead of WebGPU), `?nolock` (skip the lock screen).

Keyboard: `Esc`/`Backspace` back · `Home` or `Alt+H` home · `F3` or `Alt+R` recents · `F2` notification shade · `Space` push-to-talk on the home screen · `←/→` launcher pages.

## System

- **Window manager:** app lifecycle (create / resume / pause / destroy), back stack, and a recents overview of live app cards with swipe-up-to-close and Clear all.
- **Launcher:** the home screen is a plain solid-colour wallpaper with a large centred clock, the date and temperature/range. It has no dock, icons or widgets. Apps open from the **App grid**: press the grid button in the nav bar or swipe up on home. The grid is full screen and has search. Long-press an icon for its menu (Open, App info, Uninstall) or to drag-reorder. Close the grid with ×, Back, Home or a swipe down. The layout is stored under `launcher.v4`.
- **Status bar and nav bar:** time on the left; notification dots, Bluetooth, Wi-Fi, signal and battery on the right. The nav bar has App grid · Recents · Home · Back in the centre, with PTT and volume on the right.
- **Control centre:** dragging down from the status bar pulls a full-screen panel down with your finger (or tap the status bar). It holds quick-setting tiles, brightness and volume sliders, a vehicle summary (battery, range, cabin, tyres) and the notification list. Drag it up, press Back or press Home to close it.
- **Notifications:** heads-up banners, notifications with tap and button actions, and do-not-disturb. Notifications from apps that aren't on the vehicle are dropped.
- **Packages:** install, update and uninstall through the Marketplace, per-app permissions (mic / location / camera), and an app-info page.
- **Settings service:** themes (Graphite / Black / Light), accent colours, fonts and text size, units, language and accessibility, all applied live through CSS variables.
- **Wallpapers:** flat solid colours only (Graphite, Carbon, Black, Slate, Ash, Navy, Olive, Oxblood).

## Apps

Only six apps are registered for now: Forge, Paint Shop, Telemetry, Team Radio, Marketplace and Settings.

| App | What it does |
|---|---|
| **Forge** | The vehicle setup bench (formerly "Configurator"). Suspension, drivetrain, auto/manual gearbox with editable ratios, tyres, brakes, aero, engine. Live X-ray 3D view, computed performance stats, presets |
| **Paint Shop** | Per-zone colour (body, roof, trim, rims, calipers, tint), finishes, liveries, undo/redo, a garage of saved designs, studio and night lighting. Liveries bought in the Marketplace appear as looks |
| **Telemetry** | Top-view render of the real vehicle with temperature-tinted tyres and bracketed tyre pressures, speed numeral with a throttle/brake arc, speed, heading and RPM tapes, G-G plot, pitch and roll, test-drive mode |
| **Team Radio** | Voice comms between players: channels, roster, PTT/voice/open-mic, per-member volume and mute, quick callouts, mic test |
| **Marketplace** | **Parts:** 12 upgrades across 8 slots, bought with credits. Fit or remove them at any time; one part per slot. The part page shows the exact effect on power, weight, 0–100, top speed, braking and handling. **Liveries:** 8 paint schemes that unlock in Paint Shop. **Apps:** install, update or uninstall. **Owned:** current build, owned items and purchase history |
| **Settings** | Network, display, style, fonts, sound, notifications, apps, units, accessibility, profile, system, and developer options |

The code for the retired apps (Feed, Navigation, Game Center, Vehicle Audio, Lap Timer, Calculator, Notes, 2048) is still in `src/apps/`. To bring one back, re-add its entry to `CATALOG` in `src/os/packages.js`.

## Vehicle — Controlled Integrator

Every car view uses the **Controlled Integrator** model taken from the Frontier repo (`Experimental/UVEditor/Assets`). The meshes are stored in `assets/vehicle/` as `ControlVehicleBody.facet`, `ControlVehicleRim.facet` and `ControlVehicleTyre.facet`.

- **Loading:** `src/gfx/integratorMesh.js` decodes the FCT1 facet files at boot. Header: `'FCT1'`, vertex/facet counts, flags and bounds, followed by positions, facets, per-facet families and optional corner normals.
- **Mapping:** it converts the authored frame (+X forward, +Y left, +Z up) to the scene frame. Facet families become paint zones: body, roof, glass, accent/trim, head and tail lights, chassis.
- **Setup:** ride height and rake, track, camber and tyre width from the Forge setup are applied to the model. The rear wing is added when the setup has one.
- **Fallback:** `buildVehicle()` has the same contract as the old procedural `buildCar()` and falls back to it if the assets are missing. Data that does not depend on setup or paint is computed once, so a rebuild takes about 40 ms.
- **Snapshot renderer:** `src/gfx/vehicleSnapshot.js` is a small software rasteriser on Canvas 2D. It draws flat-shaded, depth-sorted triangles in top/side/rear/front views and can re-render one layer at a time (for example, only the tyres) with a per-part tint. It produces:
  - the Telemetry top view (tyres tinted cold, ok, warm or hot);
  - the pitch and roll inclinometer images;
  - the Forge ride-height profile (ride heights exaggerated ×3).
- **3D views:** Forge and Paint Shop show the same model in the WebGPU/Canvas 3D view (`src/gfx/carView.js`).

## Design — v3.2 "Graphite"

The v3 restyle is based on modern instrument-cluster and dashboard references (Audi/Hummer centre stacks and glass data cards):

- **Surfaces:** flat solid colours only: no gradient backgrounds, no gradient avatars or icons, and no glows. Solid charcoal cards have a 1px edge and large radii (14 / 20 / 30 / 38 px). There are three themes: Graphite (default), Black (OLED) and Light. App icons are flat graphite tiles with white symbols.
- **Type:** [Outfit](https://github.com/Outfitio/Outfit-Fonts), bundled in `src/fonts/` under the SIL Open Font License (see `src/fonts/OFL-Outfit.txt`). Large values use thin numerals with a dimmed decimal and unit (`ui.bigNum`, `ui.numHtml`).
- **Colour:** a monochrome base with a single blue accent (`#3e91ff`) used sparingly. White CTA pills mark primary actions, active chips and switches. Red is kept for limits and warnings.
- **Cards:** each title has a short coloured bar. Card bodies hold delta chips, key/value lists and segmented tick bars.
- **Sliders:** field style. A value box (editable when the scale is linear) and a unit box sit next to a pill track with a lighter fill and a round white thumb. Colours come from the theme (`--sl-track`, `--sl-fill`, `--sl-thumb`, `--sl-box`, `--sl-unit`). Unlabelled sliders, as in the control centre, show the track only.
- **Infographics kit** (`src/os/infographics.js`): reusable SVG instruments. Each returns `{el, set}`, so the same calls can map onto a C++ widget layer later.
  - Linear tick tapes with a red zone
  - Compass/heading tape
  - Arc gauge
  - Pitch/roll inclinometers
  - G-force plot with trail
  - Dot plots with a reference line
  - Segmented bars
- **Telemetry** uses the full kit:
  - Top-view vehicle render with bracketed tyre PSI values
  - Ticked throttle/brake arc around a big speed numeral
  - Speed, heading and RPM tapes
  - G-plot and inclinometers
- **Touch:** controls are sized for touch at arm's length. The stage is 1920×1080.

## Layout

```
src/
  os/        system core: wm, launcher, bars, notifications, overlay, ui kit, glyphs, packages, settings
  services/  audio engine, vehicle sim, nav/routing, comms, match, feed, people
  apps/      one module per app (+ games/)
  gfx/       WebGPU car renderer, Integrator mesh loader, snapshot rasteriser, procedural car mesh, shaders, wallpaper, 2D map renderer
assets/
  vehicle/   Controlled Integrator facet meshes (body, rim, tyre)
  css/       os.css + apps/<id>.css (loaded on demand)
```
