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
- **Launcher:** a plain solid-colour wallpaper with a large centred clock, the date and temperature/range, and one labelled dock that holds the vehicle's six apps. There is no icon grid and no widgets. Long-press an icon to drag-reorder the dock. Swipe up for the app drawer. The layout is stored under `launcher.v3`.
- **Status bar and nav bar:** time on the left; notification dots, Bluetooth, Wi-Fi, signal and battery on the right. The nav bar has Recents · Home · Back in the centre, with PTT and volume on the right.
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
| **Telemetry** | Wire-frame chassis with bracketed tyre pressures, speed numeral with a throttle/brake arc, speed, heading and RPM tapes, G-G plot, pitch and roll, test-drive mode |
| **Team Radio** | Voice comms between players: channels, roster, PTT/voice/open-mic, per-member volume and mute, quick callouts, mic test |
| **Marketplace** | **Parts:** 12 upgrades across 8 slots, bought with credits. Fit or remove them at any time; one part per slot. The part page shows the exact effect on power, weight, 0–100, top speed, braking and handling. **Liveries:** 8 paint schemes that unlock in Paint Shop. **Apps:** install, update or uninstall. **Owned:** current build, owned items and purchase history |
| **Settings** | Network, display, style, fonts, sound, notifications, apps, units, accessibility, profile, system, and developer options |

The code for the retired apps (Feed, Navigation, Game Center, Vehicle Audio, Lap Timer, Calculator, Notes, 2048) is still in `src/apps/`. To bring one back, re-add its entry to `CATALOG` in `src/os/packages.js`.

## Design — v3.1 "Graphite"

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
  - Wire-frame top-view chassis with bracketed tyre PSI values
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
  gfx/       WebGPU car renderer, procedural car mesh, shaders, wallpaper, 2D map renderer
  css/       os.css + apps/<id>.css (loaded on demand)
```
