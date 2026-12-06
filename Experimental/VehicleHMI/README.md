# Frontier HMI — Android-style Vehicle OS (HTML/WebGPU prototype)

A working vehicle HMI operating system demo, built for fast iteration before the
C++ port. Not a picture: every app is functional and stateful, sharing one OS
state store (`src/store.js`, persisted to localStorage).

## Run

```bash
cd Experimental/VehicleHMI
python3 serve.py        # port 8125, caching disabled
```

## Design system

`src/hmi.css` is the single design token layer: layered-glass panels with
accent-glow ambient light, tabular-numeral stat blocks, and micro-interactions
(hover lift, press scale, staggered tile entrance) that respect the OS
"reduce motion" setting. All app icons are a hand-drawn single-weight stroke
SVG family (white on coloured gradient tiles) — no emoji. The Home vehicle
widget is a top-down SVG car in the owner's paint/roof colours with
parking-sensor arcs and corner tyre-pressure chips, mirroring the cluster
reference imagery. Settings accent/wallpaper/font/brightness re-tokenise the
whole OS live via CSS variables.

## The OS

- **Launcher** modelled on the reference car-theme icon packs: status bar
  (vehicle link, lobby, 5G, battery, clock), three live widgets (vehicle status
  with tyre readouts + lock, navigation, lobby/Game Centre), rounded icon grid
  and a dock. Accent theme, wallpaper, font size and brightness come from
  Settings and apply OS-wide (CSS variables — the C++ port keeps the same tokens).
- **App window contract**: each app is a module `{ title, sub, render(body, api) -> cleanup }`.
  The port to C++ keeps this exact shell/app split.

## Apps (all functional)

| App | What actually works |
|---|---|
| **Configurator** | Realtime WebGPU car (custom WGSL renderer in `src/carview.js`, Canvas2D fallback). Drivetrain FWD/RWD/AWD, gearbox auto/manual, 6–10 gears, ride mode, suspension height/stiffness sliders (the 3D body physically rides on the suspension value), diff lock, presets. Live derived specs (power, 0–100, top speed, weight split, clearance). |
| **Paint** | Vehicle paint studio: body + roof two-tone swatches/custom colour, finish (Gloss/Satin/Matte/Metallic changes specular response in the preview). Shared with Configurator and the game car. |
| **Audio** | *Vehicle sound*, not music: WebAudio engine synth (detuned oscillators + exhaust noise), start/stop, rev, RPM control, Stock/Sport/Track exhaust, volume. |
| **Radio** | *Player comms*, not broadcast: Lobby/Team/Proximity channels, hold-to-talk PTT (button or `T`), typed transmissions with replies, live player list, optional spoken incoming messages. |
| **Game Centre** | For waiting on matchmaking: lobby ready-up simulation + **a real playable game** (Deadwood Drift checkpoint racer in your paint scheme, best lap persisted) and Cone Crusher mode (via Play Store). |
| **Play Store** | Catalogue with install progress; installed apps (Track Weather, OBD Diagnostics, Dashcam, Cone Crusher) appear on the Home screen and fully open; uninstall works. |
| **Feed** | Paddock social feed: stories, post composer, like toggles, expandable comments with replies. |
| **Navigation** | Canvas map with generated route, destination picker, start/ETA/progress/instructions simulation. |
| **Settings** | Accent themes, wallpapers, font scale, brightness veil, reduce motion, factory reset. |

## WebGPU note

`src/carview.js` is a small hand-written WebGPU renderer (WGSL lambert +
specular, per-part uniforms, turntable). If `navigator.gpu` is absent it falls
back to a Canvas2D profile view, so the demo runs anywhere. The scene graph
(parts, colour roles, suspension transform) is shaped for the future C++ port.
