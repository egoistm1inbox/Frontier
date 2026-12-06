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
- **Launcher (One UI style):** a plain wallpaper with a large clock, date, temperature/range and a search pill on the first page; no widgets. Icon pages (4×2 beside the clock, then 6×2), a label-free 5-icon dock, long-press drag-to-rearrange between grid and dock (drag past the last page to add one), and an app drawer with search. The layout is stored under `launcher.v2`.
- **Status bar and nav bar:** time on the left; notification dots, Bluetooth, Wi-Fi, signal and battery on the right. The nav bar uses the One UI order (Recents · Home · Back), with the app drawer on the left and PTT and volume on the right.
- **Notifications:** pull-down shade with quick settings, heads-up banners, notifications with tap and button actions, and do-not-disturb.
- **Packages:** install, update and uninstall through the Store, per-app permissions (mic / location / camera), and an app-info page.
- **Settings service:** themes (Dark / Dim / Light), accent colours (One Blue by default), fonts and text size, units, language and accessibility, all applied live through CSS variables.
- **Wallpapers:** static CSS gradients (Nebula, Black, Dusk, Ocean, Moss, Slate) that use no GPU, and two live WebGPU wallpapers (Aurora, Deep space).

## Apps

| App | What it does |
|---|---|
| **Feed** | Social feed: posts, likes, comments, profiles, follow, compose, sharing builds and match results |
| **Navigation** | Vector city map, search and categories, A* routing with three alternatives, turn-by-turn guidance with a heading-up follow camera, speed limits, simulated driving, saved and recent places, dropped pins |
| **Game Center** | Matchmaking lobby (modes, queue, ready check, squad) with playable games while you wait: Neon Drift, Lane Rush, Brick Breaker, 2048. Also leaderboards and history |
| **Store** | Browse, search, details, reviews, install/update with progress, and a library |
| **Configurator** | Suspension, drivetrain, auto/manual gearbox with editable ratios, tyres, brakes, aero, engine. Live X-ray 3D view, computed performance stats, presets |
| **Paint Shop** | Per-zone colour (body, roof, trim, rims, calipers, tint), seven finishes, liveries, undo/redo, garage of saved designs, studio and night lighting |
| **Vehicle Audio** | Synthesised engine and exhaust sound (V8, V12, flat-6, I4 turbo, rotary, EV) with free rev, a drive-cycle pass-by, exhaust/turbo/intake options, cabin vs exterior, and a mixer |
| **Team Radio** | Voice comms between players: channels, roster, PTT/voice/open-mic, per-member volume and mute, transmission log, six quick callouts, mic test |
| **Telemetry** | Speed/RPM cluster with a status line, tyre pressures and temperatures, G-G diagram, pitch and roll, test-drive mode |
| **Lap Timer** | Laps, delta to best, consistency, saved sessions |
| **Calculator** | Expression parser (no eval), history, memory, and a gear-speed tool that uses the car's real ratios |
| **Notes** | Pinned and colour-labelled notes, checklists, search, autosave, delete with undo, setup snapshots |
| **Settings** | Network, display, style, fonts, sound, notifications, apps, units, accessibility, profile, system, and developer options |

## Design

The UI follows Samsung One UI: true-black dark theme, soft tonal surfaces without hairline borders, large rounded cards, sentence-case headings, a single blue accent, and colourful squircle app icons. Controls are sized for touch at arm's length (stage is 1920×1080).

## Layout

```
src/
  os/        system core: wm, launcher, bars, notifications, overlay, ui kit, glyphs, packages, settings
  services/  audio engine, vehicle sim, nav/routing, comms, match, feed, people
  apps/      one module per app (+ games/)
  gfx/       WebGPU car renderer, procedural car mesh, shaders, wallpaper, 2D map renderer
  css/       os.css + apps/<id>.css (loaded on demand)
```
