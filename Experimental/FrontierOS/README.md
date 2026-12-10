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
- **Control centre:** dragging down from the status bar pulls a full-screen panel down with your finger (or tap the status bar). It holds quick-setting tiles, brightness and volume sliders, a vehicle summary (battery, range, cabin, tyres) and the notification list. Drag it up, press Back or press Home to close it. **Settings in the control centre:** a labelled Settings button in the header, a Settings card with shortcuts straight to Connection, Account, Display, Wallpaper, Sound, Alerts, Units, Accessibility and System, and twelve tiles (adds Car wallpaper, System sounds, Banners and Lock screen). Long-press any tile to open its Settings page.
- **Notifications:** heads-up banners, notifications with tap and button actions, and do-not-disturb. Notifications from apps that aren't on the vehicle are dropped.
- **Packages:** install, update and uninstall through the Marketplace, per-app permissions (mic / location / camera), and an app-info page.
- **Settings service:** themes (Graphite / Black / Light), accent colours, fonts and text size, units, language and accessibility, all applied live through CSS variables.
- **Wallpapers:** flat solid colours only (Graphite, Carbon, Black, Slate, Ash, Navy, Olive, Oxblood).
- **Vehicle wallpaper:** in Settings → Wallpaper & style, the home screen can show either an **image** (solid colour or photo) or your **vehicle** rendered live in 3D with its current paint (cinematic or turntable camera). The lock screen can follow the home screen, show the vehicle, or show its own image.

## Apps

Back (or an app closing itself) returns to the **App grid**; the Home button returns to the home screen.

Ten apps are registered by default: Tune, Energy, Paint, Connect, Wallet, Telemetry, Team Radio, Gallery, Marketplace and Settings. Games and the Magazines reader are added when you buy them in Marketplace.

| App | What it does |
|---|---|
| **Tune** | The vehicle setup bench (formerly "Configurator"). Suspension, drivetrain, auto/manual gearbox with editable ratios, tyres, brakes, aero, engine. Live see-through 3D view: the body, glass and wheels turn semi-transparent and only the selected system is coloured (drivetrain green, tyres blue, suspension violet, gearbox yellow, brakes cyan, engine red); everything else is neutral metal. Read-only 3D callouts are pinned to the selected components (per corner for suspension, tyres and brakes) and follow the camera; the top view hides the tap-to-tune hint. A new **Overview** tab holds the performance dashboard: a dyno power curve with the power band, off-boost stretch and torque line, spec pills, and status cards with thin numerals. Every other section opens with a summary card of its key figures and the two scores it affects most. Presets |
| **Paint** | Per-zone colour (body, roof, trim, rims, calipers, tint), finishes, liveries, **race numbers** (keypad entry, five typefaces, roundel/panel/no background, doors/bonnet/roof, size, number and background colours), undo/redo, a garage of saved designs, studio and night lighting. **Skin library** in its own column on the left: 14 factory skins plus your Marketplace liveries and garage looks, listed with a small painted side-profile image, the name, finish and livery, colour swatches for body / roof / trim / rims / calipers and where it came from (Factory, Owned, or when it was saved to the Garage). Search by name; **drag a skin onto the car** (it previews live while you hover and applies on drop) or tap it. Tabs: All / Factory / Owned / Garage; close the library (or use **Skins** in the viewer) to give the car the full width. **Turntable** (0.5× / 1× / 2×) and **Full screen** viewing (Back exits full screen) · Applying a respray costs **Pigment** per changed zone (premium finishes 1.5×; zones matching a livery you bought are included) |
| **Telemetry** | Top-view render of the real vehicle with temperature-tinted tyres and bracketed tyre pressures, speed numeral with a throttle/brake arc, speed, heading and RPM tapes, G-G plot, pitch and roll, test-drive mode |
| **Gallery** | Albums (All, Favourites, Wallpapers, Garage, Imported), full-screen viewer with swipe and arrows, favourites, details, import from the device, vehicle renders, and **Set as wallpaper** with a live preview (home, lock or both) |
| **Team Radio** | Voice comms between players: channels, roster, PTT/voice/open-mic, per-member volume and mute, quick callouts, mic test |
| **Marketplace** | A shop for **cosmetics and entertainment** paid for with **Epiccoin** (no performance upgrades; tuning lives in Tune). **Games:** Neon Drift, Lane Rush, Brick Breaker and 2048 Tiles. Buying one downloads it to the app grid as its own playable app; you can uninstall and reinstall it for free. **Magazines:** six issues from four titles (APEX, Torque, GRID, Atlas Drives), each with full articles, read in the **Magazines** app with text size and saved reading position. **Themes:** eight theme packs that bundle mode, accent, home and lock wallpapers, icon shape and font; previews are rendered live and Apply re-skins the whole OS. **Liveries:** paint schemes that unlock in Paint. **Library:** everything you own, app updates and purchase history. **Clusters:** the five Cockpit instrument clusters. Parts bought before v3.4 are refunded automatically. |
| **Cockpit** | Instrument-cluster studio for the driver display. All five RPM clusters (Sport Chrono & G-Meter, Apex Hockey Ribbon, Luxury Filigree Medallion, Cobalt Dual-Dial, GT 10K Quad-Wing) render live in WebGL2 from the vehicle bus. Live / Sweep / Idle modes, start-up animation replay, follow-Tune drive mode (Comfort/Sport/Track/Drift), boot animation toggle and brightness. Locked clusters can be previewed and bought with Epiccoin; they are also sold in Marketplace → Clusters |
| **Messages** | Driver messaging: DMs and group chats, message requests, contacts with favourites and presence, find drivers, photos from Gallery, location, livery and credit transfers, reactions, quick emoji, read receipts and typing indicators, simulated voice/video calls, per-chat colour, mute and block, global search, and notifications that open the chat |
| **Exchange** | Calculator and exchange for the OS's digital currencies: **Epiccoin** (EPC, the Marketplace currency), **Pigment** (PGM, pays for resprays in Paint), **Pixelcoin** (PXC, earned by playing arcade games), **Gridcoin** (GRD, earned by driving), **Voltcoin** (VLT, charging and pit services) and **Credits** (CR, the base unit). One card: **Swap**, **Send** (to a contact, arrives as a message in Messages), **Buy** (with Credits) and **Convert** (one amount shown in every currency) on the left, and the keypad on the right. Every transaction goes through a review sheet with rate, spread, network fee and speed (Eco/Normal/Fast). **Rates are fixed** (EPC 1.25 · PGM 3.40 · PXC 0.082 · GRD 18.50 · VLT 0.62 CR); change them in `src/services/wallet.js` or in Settings → Developer options → Exchange rates. When you can't afford something in Marketplace, Cockpit or Paint, a "Get …" prompt opens Exchange pre-filled with the shortfall |
| **Lighting** | Configurator for every light on the car, with a live night preview. **Exterior** uses the real Controlled Integrator mesh: the light glows come from its actual headlight and tail-light geometry, and the road under the car shows beams, cornering light, fog pools, underglow, puddle-logo projections and indicator wash. The car itself hides any ground light underneath or behind it. Zones: headlights (auto/low/high, colour temperature, levelling, auto high beam, cornering), daytime signature (solid/sweep/pulse), tail & brake (hold to test), sequential indicators with left/right/hazard tests, fog, underglow (colour + solid/breathe/chase/drive-mode) and puddle & welcome (logo, welcome sequence, follow-me-home, Play welcome). **Interior** shows the same vehicle with the roof and glass cut away. Inside is a modelled cabin (`gfx/cabinMesh.js`): bucket seats, dashboard with cluster hood and centre screen, steering wheel, console, door cards and rear bulkhead. The ambient LED strips, footwell lamps and screens are emissive parts of the mesh, with bloom and light pools from the footwell, dome and reading lights on top. Ambient effects are static, breathe, wave, speed-reactive and drive-mode colour. Every zone has a brightness knob with a glowing arc and a power button. Scenes: Night drive, Track, Lounge, Show, Stealth. There is also an automatic From/To schedule. State lives in `services/lighting.js`; the light layer is in `gfx/lightFX.js`. |
| **Settings** | Connection, display, style, fonts, sound, notifications, apps, units, accessibility, account & profile, stats & rank, system, and developer options |

The code for the retired apps (Feed, Navigation, Game Center, Vehicle Audio, Lap Timer, Calculator, Notes, 2048) is still in `src/apps/`. To bring one back, re-add its entry to `CATALOG` in `src/os/packages.js`.

## Online account (Epic Online Services)

`src/services/account.js` holds the player's Frontier Online account; `src/apps/shared/epicLogin.js` draws the sign-in screens.

- **Connection replaces Wi-Fi.** The status bar icon, the control-centre tile and Settings → Connection show *Not signed in*, *Online · ping* or *Offline mode*. You are online when you're signed in **and** Online services is on. The Connection page also has Appear offline, Crossplay, the race server region (Automatic picks the lowest ping) and location.
- **Cloud save replaces Bluetooth.** It has a tile and a status-bar cloud icon (shown dimmed when offline), plus Sync now on the Connection page.
- **Settings → Account & profile.** When signed out, it lists the EOS sign-in methods:
  - **Epic Games account (web)**: `EOS_LCT_AccountPortal`.
  - **Sign in with your phone**: `EOS_LCT_DeviceCode`, with a QR code and a 10-minute code.
  - **Epic Games Launcher**: `EOS_LCT_ExchangeCode`, read from `-AUTH_PASSWORD` or `?exchange_code=`.
  - **Remembered sign-in**: `EOS_LCT_PersistentAuth`.
  - **Platform account only**: `EOS_Connect_Login` with Steam, PSN, Xbox, Nintendo or a device ID.
  - **DevAuthTool**, shown in developer mode only.
- **Signed-in details.** The page shows the display name, Epic Account ID, Product User ID, masked email, country, linked accounts, login method, token expiry (tokens refresh automatically) and permissions. It also has *Remember this device*, *Switch account*, *Sign out*, and *Sign out and forget this device*.
- **Demo vs live mode.** Sign-in runs locally (demo) until you fill in Settings → Developer options → **EOS configuration**. Live mode needs a client ID and a token endpoint. With those set, *Epic Games account (web)* opens the real Epic authorize page. `auth/epic-callback.html` passes the code back to the OS, and the OS POSTs it to your backend, which holds the client secret.
- **Settings → Stats & rank.** A dark card dashboard. It has:
  - a profile card with a coloured strip of your last races (yellow win, orange 2nd–3rd, green 4th–5th, cyan points, grey finished, red DNF);
  - a *Last race / Last sessions* card;
  - a results legend;
  - three stat cards (Wins, Podiums, Safety rating), each with this week's change, a percentage and a mini bar chart. Tapping a card highlights it and filters the sessions list;
  - a big rank card: the large layered emblem (drag to rotate), the rank name, a large XP meter with XP in this rank, and a strip of all eight emblems to preview;
  - Career and vehicle cards.
  Rank comes from XP across 8 tiers: Beginner, Rookie, Amateur, Club Racer, Semi-Pro, Pro, Elite, Master.
  When signed in, an *Online / Offline* switch flips the whole dashboard between your online career and the races driven offline on this vehicle.
- **Offline vs online profile.** Signed out, *Account & profile* shows an **Offline profile** card (driver name, offline races and XP, offline rank — nothing leaves the vehicle) above the sign-in methods. Signed in, it shows the **Online profile** (Epic IDs, session, linked accounts) plus a *Frontier Online* section with the game server you're connected to and your offline record kept separately. Offline races are stored by `account.recordOffline({ position, of, map, mode, bestLap })`; `account.stats({ scope: 'online' | 'offline' })` returns either career.
- **Rank emblems (`src/gfx/rankEmblem.js`).** Each rank has its own emblem built like an After Effects comp: flat layers (rings, brackets, chips, panels, grids, particles) stacked at different depths, so tilting gives real parallax. Far layers get depth-of-field blur, some get chromatic aberration, and everything glows more as you rank up. Changing rank plays a staggered layer fly-in. Badges sit **flat (2D, face-on) by default**; drag to tilt, and they ease back to flat (double-click resets).
  **Symbols accumulate with XP:** an insignia ring around every badge keeps the symbols of all lower ranks and adds one per rank (Rookie: cardinal arrows, Amateur: outer ring, Club Racer: side brackets, Semi-Pro: base diamonds, Pro: glyph code, Elite: wings, Master: flame crown), Rookie through Master are also redrawn slightly smaller than before, which leaves more space around each one.
  **Level inside the rank (0–100).** The XP earned inside the current rank (`progress` 0..1) is shown three ways:
  - the centre number is the level (for example *Beginner 20* or *Pro 100*). With no progress known it falls back to the rank number;
  - a symmetrical progress ring fills both sides from the bottom up and closes at the top at level 100. Each rank draws it differently: a smooth arc, dashed segments, a twin-rail ladder, a tapered blade, chevrons, an LED bus, thick segments, or a gradient with rising embers;
  - the badge colour shifts from near-white at level 0 to the full rank colour at 100.
  - **elements are added as you level.** Every 20 levels the badge gains parts (they grow in over the five levels before), so level 0 is a bare frame and number. Level 100 adds a gold crest to every rank: by default a ring of light with three orbiting gold stars and a faceted jewel in the rank colour at the bottom (`RankEmblem.crest = 'halo+gem'`). Six different parts (crown, halo with orbiting stars, ribbon, gem, LEVEL 100 nameplate, riveted bezel) and combinations of them are compared in `tools/crests.html`. The badges use no slanted strokes: accents are rings, arcs and dots. For example, Pro starts as a bevelled diamond with a red core, then gains a yellow inner diamond with LED corners (20), a stepped gold frame with traces (40), side blades (60), top/bottom blades and diagonal spurs (80) and the crest (100). In code, a layer with `{ lv: k }` appears at level 20·k.

  Preview all eight at `tools/emblems.html?p=0.4`. Use `?anim=1` to loop levels 0 to 100, or `?tier=5` to see one rank at levels 0, 20, 40, 60, 80 and 100. On the Stats page, *Simulate level-up* plays the rank shown from 0 to 100.

**App icon picker** — `tools/icons.html` shows every app with its current icon and three new designs (**Carbon**: graphite tile with a neon symbol · **Vivid**: gradient tile with a white symbol · **Object**: small dimensional illustration), at launcher, dock and small sizes, in every icon shape and in dark or day theme. The chosen set is the default (`DEFAULT_PICKS`): Tune Vivid · Paint Carbon · Lighting Vivid · Telemetry Noir · Team Radio Object · Gallery Vivid · Marketplace Noir · Settings Vivid · Cockpit Object · Messages Vivid · Exchange New 2 · Energy Noir · Connect Object · Wallet Vivid · Magazines Object. *Noir* is a black + metal set (black tile, copper or chrome on real metal parts): Energy (orange fuel nozzle crossed with a green EV charging plug), Marketplace (white bag with the smile) and Exchange (gold and blue coins swapping) are rendered images in `assets/icons/*.webp` (320 px); Lighting (bulb), Telemetry (copper-bezel gauge), Cockpit (twin copper dials) and Connect (line globe with a copper ring) are vector icons. Seven apps also have extra vector designs (*New 1–3*). Tap a design to change it (only changes from the defaults are saved, in `localStorage['frontier.iconPicks.v5']`, applied immediately even in an open OS tab); *Reset to defaults* and *Copy picks* are in the bottom bar. The designs live in `src/os/iconSets.js`.
  | Rank | Emblem |
  |---|---|
  | Beginner | *Ignition*: thin steel ring, hex core, amber 0 |
  | Rookie | *Chevron*: teal bracket arcs, dashed halo, stacked chevrons |
  | Amateur | *Grid*: green perspective grid, translucent band, wired tags, aberrated arcs |
  | Club Racer | *Vector*: diamond frame with corner nodes, white diagonal strokes, numbered side rails, a glowing arrow bar |
  | Semi-Pro | *Rotor*: lime racing brake disc; drilled holes (20), lug nuts (40), a glowing caliper over the top (60), an outer tab ring (80) |
  | Pro | *Circuit*: nested bevelled green diamonds round a red diamond core, yellow LED corners, gold stepped frame, circuit traces, four-point star blades |
  | Elite | *Glyph*: segmented white arcs, inward triangle ring, glyph code on the axes, a large winged violet crest |
  | Master | *Phoenix*: a simplified flat flame crest in a gold chevron shield, rising embers, light rays |
- **XP meter (`src/gfx/rankBadge.js`, exported as `XpMeter`).** The holographic rev counter now shows XP, not rank: the needle is your XP inside the current rank (redline = about to rank up) and the gear box shows the rank number.

## Screensavers — particle prototypes (`screensavers/index.html`)

This is a standalone page with eight animated particle screensavers in the style of X-Particles renders. It uses raw WebGL2 with no libraries or assets: every particle is generated in the vertex shader from `gl_VertexID`. Open it at `/screensavers/`.

**In Frontier OS** (`src/os/screensaver.js`): after a set time with no touch or key (Settings › Display › Screensaver: Off, 1, 2, 5 or 10 min; default 5) the OS fades a scene in full screen over everything, in an iframe created on demand and removed on wake. Pick one of the eight scenes or *Cycle* (a random start, then a new scene every 40 s), and turn the clock on or off; *Preview screensaver* starts it straight away. Any touch or key wakes the OS. The home wallpaper and 3D car pause while it runs, and Eco mode runs it at low quality. The page takes `?ui=clock` for this: no overlay, clock only.

**Live scenes in Marketplace** (`src/services/scenes.js`): the same eight scenes are sold in Marketplace › *Live scenes* as live wallpapers (Filament is free). Each listing declares where it installs with `place`: `'home'` (behind the home clock), `'lock'` (the lock screen) or `'both'`. Buying one runs a short download, then sets `homeWall:'scene'` + `homeScene` and/or `lockWall:'scene'` + `lockScene`, and posts an "installed" notification. Owners can move a scene between screens from its Marketplace page or from Settings › Wallpaper & style, which gains a *Live scene* source with a picker of owned scenes. The scene runs in a `pointer-events:none` iframe (`?scene=N&ui=0&clock=0&cycle=0`, low quality in Eco mode). The home iframe sleeps through `__ss.sleep()` while an app, the lock screen or the screensaver covers it, and the lock iframe is removed on unlock. Store stills are in `assets/scenes/sN.jpg`.

| # | Scene | What moves |
|---|---|---|
| 1 | **Filament** | Nested teal strands in a slowly warping noise field, with soft beads of light gliding along them and bokeh glints that fade in and out |
| 2 | **Abyss** | A deep-blue liquid front creeping outward: brush-stroke fibre bundles that fan out and slowly morph, particles streaming along them, a rolling white-core rim, cyan lace outside it, violet marbling cells inside it, and a marbled background. Nothing pulses. |
| 3 | **Bloom** | A particle flower that slowly opens and closes (petals lag one another), sways and flutters at the tips. A ring of light pulses out from the hex-cell dome every 4.5 s, through the node rings and along the petal veins and spores. Particles stream from the core to the petal tips along the veins like X-Particles emitters, each with a fading tail and a bright head, and the pulse speeds them up. More particles peel off the petal rims and drift upward on curl noise. There is also a fibre-optic strand and drifting spores. |
| 4 | **Silk** | A smooth, satin-like iridescent ribbon (thin-film hue from the view angle, central-difference normals, no texture) that twists and folds and sheds dust from its edges |
| 5 | **Rose** | Three roses (open, half-open, bud) grown from flowing particles. Thirty petals per rose sit on a golden-angle spiral, cupped and curling back at the tips, and slowly unfurl. Dense particle streams run over every petal, particles race round the curled rims, sap climbs the fibre stems and trails run along the leaf veins. |
| 6 | **Tulips** | A row of five tulips (red, orange, pink, yellow, violet). Each has two whorls of three cupped petals that close in at the top and breathe open a little, plus stamens, long arching strap leaves and swaying stems. |
| 7 | **Lilies** | Stargazer lilies with six long pointed petals that open and recurve, wavy edges, long stamens with rust anthers, a pistil, and narrow leaves up the stems. The third lily is still a bud. |
| 8 | **Cherry blossom** | A swaying branch with twigs and 28 five-petal blossoms (notched petals, stamens). Petals let go and tumble down on the wind. |

**Rendering:**
- Each particle is one instanced 4-vertex quad drawn as a screen-space capsule. Strands are drawn as chains of cap-less segments, shaded at each end so brightness and colour interpolate smoothly along them (no stepping); dust is drawn as dots.
- Without `?q`, the page starts at high quality and steps down if the median frame time goes over about 24 ms.
- **Flower builder (`flowerVS`):** scenes 5–8 share one particle builder. Each scene supplies only its petal, stem, leaf and stamen geometry plus colours. The builder adds these layers: faint guide lines, trails flowing along the petals, dense particle streams over the petal surfaces, curled rim outlines with particles racing round them, stamens, fibre stems with sap trails, leaf vein trails, shed particles and motes. `flowerTotal` keeps the instance count in step with the layers.
- **Windows / ANGLE (D3D11) safety:** the shader compiler there inlines every function call, so each scene works out which surface point it needs first and then evaluates the geometry in one place (`seg0` → `seg`/`geomP`). If the GPU still resets (lost context), the page skips that scene for the session and restarts on the next one.
- **Trails (`trailAt`):** each particle is born at the start of a path, travels along it and dies at the end. It is drawn as a chain of segments that is brightest and whitest at the head and fades towards the tail. The static guide lines underneath are kept faint, so the motion carries the shape.
- Thin-lens depth of field widens out-of-focus particles into bokeh while keeping their energy constant.
- Particles are drawn additively into a half-float buffer, followed by a thresholded two-level bloom, ACES tonemapping, vignette, slight chromatic aberration and grain.
- Scenes cross-fade on an auto cycle (30 s by default), and a clock is shown bottom-right.

**Controls:**
- Keys: `1`–`8` or `←`/`→` switch scene, `Space` pauses, `C` toggles the clock, `H` hides the overlay, `F` or a double-click toggles fullscreen.
- URL parameters: `?scene=1..8`, `?q=low|med|high`, `?cycle=<s>` (`0` turns the cycle off), `?clock=0`, `?ui=0`, `?t=<s>`.
- Test hook: `window.__ss.set(scene, t)` and `__ss.pause()`.

## Connect — servers, lobbies, leaderboard, sessions (`src/apps/online.js`, `src/services/online.js`)

A browser-style social app (tab, back/forward/reload, address bar).

1. **Pick a server** on the start page (`frontier://connect`): **Epic Online Services**, **Photon Cloud**, **Amazon GameLift** or a **dedicated server**.
2. **Sign in on that provider's login page.** Each one looks like its real page: Epic (email/password, or Steam/PlayStation/Xbox/Nintendo/Google/Apple), Photon (email/password, App ID, region), AWS Cognito hosted UI (federated buttons, username/password, fleet region) or a server address + token. If you are already signed in on the vehicle, *Continue as …* reuses that account. The page lists the calls being made (e.g. `EOS_Connect_Login`, `ConnectUsingSettings`, `Cognito InitiateAuth`).
3. **The site** (`connect.frontier.gg`) has a hero header in the theme accent colour: a white CONNECT logo, pill navigation (Home, Lobby, Leaderboard, Friends, Create, Your lobby), the server/ping chip and your name, a huge page title, a description and action buttons, and a filter bar. Below it sit dark tables.
   - **Lobby**: tables grouped by mode with #, name/host, track, spots, access (Public / Friends only / Private), status (Open / Full / In race), ping and *Join* / *Join race* / *Open* + *Leave*. Search, mode/track/access/status filters and *Join code* sit in the header.
   - **Leaderboard**: List / Friends / Around me tabs, search, Global / region / Friends, season and mode filters, and sortable columns (races, wins, podiums, poles, fastest laps, best lap, win %, SR, XP) in pill chips; your row is highlighted.
   - Also a home feed (friends' stories, posts, records, rank-ups, hosted races with *Join*), *Create* (name, mode, track incl. Inverted Reef, players, privacy/password, ranked, crossplay, voice, join-in-progress — with the matching native call shown: `EOS_Lobby_CreateLobby`, `OpCreateRoom`, `CreateGameSession` or `POST /lobbies`), friends and an online profile with the emblem.
4. **Lobby room**: driver slots with rank and ping, ready-up, host start (kick, invite), chat, invite friends, share code / link, and the backend's ID (LobbyId, room name or GameSessionId). Words follow the backend: lobby (EOS), room (Photon), game session (GameLift), server.
5. **Session hand-off**: when the host starts, a countdown runs and the service emits `OS.bus 'online:session'` with `{ backend, lobby, level, mode, sessionId, server: { ip, port, region }, players }` (also `OS.services.online.onSession(fn)`). The game / level code takes over there; `online.endSession()` returns everyone to the lobby.

The backend is simulated (players, lobbies, chat) until wired to real SDKs.

## Connect → Home — race hub

Connect's **Home** page is a race hub rather than a social feed:

- **Hero (accent colour):** your rank emblem, large and drag-to-spin; a greeting and your name; your rank, XP and SR; an XP bar to the next rank; tiles for season races, wins, podiums and win rate; and *Find a lobby* / *Create lobby* buttons.
- **Jump in:** three open lobbies, with lobbies your friends are in shown first. Each card shows the track art, mode, access, how full the grid is, which friends are there, and *Join*.
- **Activity:** a one-line composer and a compact list of hosting, personal-best, rank-up and text posts, with likes and *Join* on hosting posts.
- **Right column:** your lobby (if you're in one), friends online with *Join* / *Invite*, and regional standings (top 5 plus your row).

## Connect → Lobby — lobbies + chat (`lobby/index.html`, shown by `src/apps/online.js`)

Connect's **Lobby** section is the full lobby + chat page. It came from the lobby reference page (`Frontier/Projects/Project-Networking/Reference/Lobby.html` on branch `arena/c72075b5-frontier`), which is a copy of `app/lobby.html` from streamlinkinbox/Frontier.

- **Full screen.** There is no tablet frame. The page fills the browser view, and the canvas widens to the HMI's aspect ratio. Opened directly at `/lobby/`, it is also full screen.
- **Features.**
  - Browse: series, type, region, entry and access filters, plus a status filter.
  - Create lobby (Connect's *Create* and `/lobbies/new` open its create dialog).
  - Room: driver roster, lobby chat, voice with open mic or push-to-talk (hold `V`), session card, pit boxes, ready-up and countdown.
- **In Connect** (`?host=connect`):
  - It shows the CONNECT logo and the tabs Home · Lobby · Leaderboard · Friends. Those tabs navigate Connect.
  - It gets the driver name, the car and the system accent colour; the accent updates live.
  - Friends' *Join* / *Open* buttons go to the Lobby section.
  - When a session goes live, Connect emits `online:session`.
- **Connect icon.** It is an open "C" with a live node and a signal arc on blue. The same mark is used for the in-app logo and the tab icon.

## Wallet — funds, membership card, daily rewards (`src/apps/finance.js`, `src/services/finance.js`, `src/services/xsolla.js`)

The real-money wallet, kept separate from Exchange (Exchange only trades in-game coins).

- **Funds (USD).** Tap *Add funds* and choose a pack ($1–$50) or another amount. Payment goes through **Xsolla Pay Station**. The SDK is not configured yet, so checkout opens a simulated sandbox Pay Station (test card, PayPal, Google/Apple Pay, EFT); nothing is charged. To go live, see the header of `src/services/xsolla.js`: a backend creates the tokens and confirms orders, then call `OS.services.xsolla.configure({...})`.
- **Convert.** Funds go one way into Credits, Epiccoin, Pigment or Voltcoin. The rate is $1 = 1,000 CR, plus the card bonus.
- **One membership card per player.** Each card is a one-time lifetime purchase. Upgrading charges only the difference (Obsidian $1 → Iridium $5 = **$4**). Cards never downgrade, and you keep every lower card's unlocks.

| Card | Price | Conversion bonus | Unlocks |
|---|---|---|---|
| **Carbon** (carbon-fibre weave) | $0 | — | Funds, conversions, standard cars and levels |
| **Titanium** (brushed titanium) | $0.50 | +5% | Car *Vanta GT·Ti*, level *Granite Pass*, member-only lobbies |
| **Obsidian** (volcanic black glass; id `aurum`) | $1.00 | +10% | **Magazines in Marketplace**, car *Sovereign V12 Obsidian*, level *Gilded Canyon* |
| **Iridium** (gloss black, iridescent) | $5.00 | +20% | Early access (*Inverted Reef*), car *Hyperion IR*, level *Aurora Ring*, priority matchmaking |

- **Prices and gates.** Edit them in `TIERS` and `GATES`.
- **Content locks.** Marketplace locks magazines below Obsidian, showing a banner and a "card needed" dialog that opens Wallet. `market.buy` enforces it as well.
- **Entitlements.** The game reads them from `finance.entitlements()`, or the `finance:card` event (car, level and feature IDs).
- **The app.** Three pages on a black background, switched at the top: **Wallet**, **Cards** and **History**.
  - **Wallet:** just your current card drawn large (your name is on the card). The **total balance** and two frosted-glass buttons, **Add funds** and **Convert**, are printed on the card face; they are tinted in the card's ink colour and show a light sweep on hover. Everything goes in through `memberCard(..., { extra })`. There is no frame around the card, only a soft glow in its colour.
  - **Convert:** opens as its own full-screen page (Back returns to Funds), with its own controls rather than a dialog:
    - *From* (USD amount, with 10% / 25% / 50% / Max and a usage bar), a swap marker, and *To* (the coin you receive, with your balance before → after);
    - a breakdown of rate, card bonus, funds after and total;
    - a coin picker with per-$1 rates;
    - the applied card shown on its own, with a link to the next card's bonus.

    Intents: `OS.launch('finance', { view: 'convert', coin: 'EPC' })`.
  - **Cards:** an animated carousel. All four cards stand on a dark pedestal; the selected card is in front, gently hovering, with a light sweep, and the others stack behind to the sides, dimmed. Swipe, use the arrows or dots, or tap a card behind to bring it forward. Only the card's name shows under the carousel.
    - **Tap the front card to isolate it:** the other cards slide away, the card and pedestal move left and grow, and a details panel slides in on the right. It shows the name, blurb, price, conversion bonus, perks, unlocked car/level/features and *Get / Upgrade · $x* (or *This is your card* / *Included*). Close it with ×, Back, or by tapping outside.
  - **History:** totals (added, converted, spent on cards), filters (All, Top-ups, Conversions, Cards) and the full list.

  Daily rewards and sneak peeks are still in `services/finance.js`, but the app doesn't show them.

## Energy — fuel type, fuel & charge (`src/apps/energy.js`, `src/services/energy.js`)

- **Powertrain selector.** A tilted Gas / Diesel / Hybrid / Electric selector drawn with line icons. The selected type is large and white with a coloured underline. Switching type changes:
  - tank and battery size, consumption and range;
  - the figures in Tune (gas 560 kW, diesel 430 kW, hybrid 600 kW, electric 620 kW, plus the battery's weight);
  - the status-bar icon (a fuel pump or a battery);
  - the home clock and the control-centre summary.
- **Digital gauges (`src/apps/shared/energyGauges.js`).** Round dark SVG pods with an orange accent:
  - **Level**: ring with a reserve knob.
  - **Range**: range left against the trip still to drive, next to a top-down car.
  - **Consumption**: live reading; the knob marks your average.
  - **Fuel flap**: lock and car.
  - **Low level**: warning triangle that lights up at reserve.
  - **Stations**: radar of nearby stations.
  - **Route**: compass with the route to the nearest station.
- **Gauges in the instrument cluster.** Tap any two gauges to show them in the cluster. Cockpit draws them as pods in the lower corners of the binnacle, configured in Cockpit → Display → Energy gauges. The clusters' own fuel bars follow the energy level.
- **Fill up / Charge.** Pick a fuel grade or a charger (home 11 kW up to 800 V 350 kW) and a target %. The quote shows amount, time, range after, and the cost in Voltcoin (VLT). The session plays back in compressed time, then is logged under History.
- **Settings.** Low-level warning (raises a notification), charge limit, regen level, battery preconditioning, hybrid mode (Auto / Pure EV / Hold / Charge), fuel-flap and charge-port lock, trip distance, and which gauges go in the cluster pods.

## Vehicle — Controlled Integrator

Every car view uses the **Controlled Integrator** model taken from the Frontier repo (`Experimental/UVEditor/Assets`). The meshes are stored in `assets/vehicle/` as `ControlVehicleBody.facet`, `ControlVehicleRim.facet` and `ControlVehicleTyre.facet`.

- **Loading:** `src/gfx/integratorMesh.js` decodes the FCT1 facet files at boot. Header: `'FCT1'`, vertex/facet counts, flags and bounds, followed by positions, facets, per-facet families and optional corner normals.
- **Mapping:** it converts the authored frame (+X forward, +Y left, +Z up) to the scene frame. Facet families become paint zones: body, roof, glass, accent/trim, head and tail lights, chassis.
- **Setup:** ride height and rake, track, camber and tyre width from the Tune setup are applied to the model. The rear wing is added when the setup has one.
- **Fallback:** `buildVehicle()` has the same contract as the old procedural `buildCar()` and falls back to it if the assets are missing. Data that does not depend on setup or paint is computed once, so a rebuild takes about 40 ms.
- **Snapshot renderer:** `src/gfx/vehicleSnapshot.js` is a small software rasteriser on Canvas 2D. It draws flat-shaded, depth-sorted triangles in top/side/rear/front views and can re-render one layer at a time (for example, only the tyres) with a per-part tint. It produces:
  - the Telemetry top view (tyres tinted cold, ok, warm or hot);
  - the pitch and roll inclinometer images;
  - the Tune ride-height profile (ride heights exaggerated ×3);
  - Gallery vehicle renders (1920×1080).
- **Race numbers** (`src/gfx/decals.js`): numbers are real geometry. The digits are rasterised in the chosen font and merged into rectangles. Every vertex is dropped onto the body through a height grid ray-cast against the facet mesh, so the decal follows the door crease and the bonnet. They appear in every view: 3D, Canvas fallback, Telemetry and Gallery renders.
- **3D views:** Tune and Paint show the same model in the WebGPU/Canvas 3D view (`src/gfx/carView.js`).

## Wallpapers and the Gallery

`src/services/gallery.js` owns the photo library. Built-in photos are in `assets/gallery/` (1920×1080 plus 480×270 thumbnails). Imported photos and vehicle renders are downscaled, JPEG-encoded and stored in IndexedDB. Settings refer to wallpapers by photo id (`wallpaperPhoto`, `lockPhoto`), so Settings → Wallpaper & style and the Gallery always agree. Choosing a solid colour clears the photo, and deleting a photo that is in use falls back to the colour.

## Levels — Inverted Reef (`levels/undersea/`)

A standalone level page, separate from the OS: open `http://localhost:5173/levels/undersea/`. The ocean hangs overhead and the seabed lies below in open air, yet marine life swims through that air as though it were water.

- **Look:** aims at a photoreal reef. Pale sand with soft caustics (only a faint colour fringe), deep-blue water whose per-channel extinction takes the reds out first, natural coral tones and warm god rays.
- **Landscape:**
  - Terraced rock mesas: stacked ledges with violet strata and ochre bands, plus weathered overhanging shelves that cast shade.
  - A great rock arch on open sand, climbed by glowing pink tiered table corals.
  - A coral garden of bommies with sand channels between them, a winding trench, and banded rim cliffs that rise into the water.
- **Reef:**
  - The garden is built from lumpy framework mounds (bommies) cut by pale sand channels. Half-buried coral heads give the mounds their lumpy outline, and the terraced rock is kept away from the garden.
  - Bare mound surface is dead coral rock with soft encrusting patches, coralline crust, algal turf and sand caught in the crevices.
  - Wavy-lobed plate corals with pale growing rims, alone or stacked into shelves. Branching salmon fans and knobbly staghorn thickets, domes of club-tipped finger coral, brain and lobed boulder corals, dark forking gorgonian fans, sponges and anemones.
  - Corals cluster thickest around the reef garden. Some of each kind also settle on rock shelves and the arch legs. Kelp is limited to the outer ring.
- **Life:**
  - About 1,330 boids in five species: sardine bait balls, banded butterflyfish, blue tangs, clownfish and grunts. They flee from sharks and swim around the arch.
  - Sharks patrol above the mesa, the arch and the reef.
  - Humpback whales, manta rays and pulsing jellyfish.
  - Electric eels whose discharges arc to the seabed and between eels, lighting the sand around them.
- **Light:**
  - The rippling underside of the water surface uses refraction, Fresnel reflection and the sun's glint.
  - Chromatic caustics fall on everything below, with moving shadows from the whales and sharks, and analytic shadows from the arch and shelves.
  - Coloured volumetric god rays pass through the arch, followed by bloom and an ACES grade.
  - Flora is culled each frame by distance and view cone.
- **Detail:**
  - **Rock:** boulders are dense icospheres cleaved by random fracture planes, so they have flat broken faces and sharp edges, and they come in two levels of detail. Talus blocks pile up at the foot of the cliffs and sit on ledge lips, and the vertices of the cliff walls are pushed sideways so the walls have irregular profiles. One shared rock shader covers cliffs, boulders, shelves and the arch. It adds domain-warped fractures (only some cell edges crack), warped bedding, mid-scale knobs, triplanar mineral grain and speckle, crisp coralline crust patches, sediment on ledges and algal turf. Fine detail goes into colour and occlusion, and the bump uses only smooth low-frequency terms, which fade out with distance so nothing aliases or streaks. Caustics and sand ripples stay off vertical walls.
  - **Plants and corals:** staghorn and soft-coral branches are smooth tubes along curved paths (with parallel-transported frames), and staghorn has rounded pale growing tips. Finger corals have knobbly fingers on a domed base. Branching corals carry fine corallite cups. Seagrass is a tuft of arching, twisting strap leaves with rounded, weathered tips. Kelp blades have ruffled margins, a blistered surface and pale, translucent edges. Sponges have fine cell pores and a lighter lip.
  - **Fish:** schooling fish (sardines, grunts) use a streamlined body with a forked tail. Reef fish (butterflyfish, tangs, clownfish) use a deep, flattened disc with long dorsal and anal fins; clownfish and tangs get blunt, rounded heads. Fins are subdivided membranes with rays that bend with the swimming wave and ripple at the edge. The bodies have a superellipse cross-section, scale rows, gill covers, eyes with an iris, pupil and highlight, and species patterns (butterflyfish pin-stripes, eye band, white forehead and eyespot; curved clownfish bands with black margins; tang palette marking). Sharks have a falcate dorsal fin, a heterocercal tail, gill slits and countershading with a wavy boundary.
- **Controls:** a cinematic tour runs by default. Drag to look, use WASD to swim, Space/Q to move up and down, Shift to go faster, C to return to the cinematic tour and H to hide the HUD. Add `?q=low|med|high` for quality, `?free` to start in free-swim mode and `?cam=0..6` to hold one shot (reef garden, arch, mesa, bait ball, eels, whales, overview).
- **Portability:** raw WebGL2 and GLSL ES 3.0, written as plain ES modules (math, noise, gl, world, terrain, flora, fauna, shaders and main), so it maps directly onto C++ with OpenGL and glm.

## Model viewer — Leviathan (`levels/serpent/`)

A standalone viewer for the giant mechanical serpent, separate from the OS: open `http://localhost:5173/levels/serpent/` (`?q=low` for weaker GPUs). It is fully procedural, with no external assets, and written in raw WebGL2 / GLSL ES 3.0 so it ports directly to a custom C++/OpenGL 3.3+ renderer. The mat4 helpers in `xf.js` map 1:1 to glm.

- **Model** (`model.js`, `kit.js`), about 0.25 M triangles:
  - **Body armour:** about 1,900 faceted shard plates, ridge-keeled and chamfered, with flat-shaded facets. They overlap like shingles, point toward the tail, and are drawn as one instanced mesh.
  - **Core:** a molten core tube glows through the gaps between plates.
  - **Head:** a twin ring-eye cluster plus a top eye and two lower eyes, a layered carapace and crest, five ribbed hoses arching over the collar, and cheek cables.
  - **Head detail:** hot vents, a two-ring collar of blade plates, hinged mandibles, and about 200 surface greebles (bolts, panels and vents).
  - **Arms:** six jointed claw arms. Each segment has twin rods, an armour blade, a hydraulic piston and a cable.
- **Rig** (`serpent.js`):
  - **Spine:** a pilot point steers through the sky, and the body is its trail resampled by arc length, so it moves follow-the-leader like a real snake. A lateral wave is layered on top.
  - **Frames:** the spine uses 200 parallel-transported frames, uploaded each frame as an `NS × 3` RGBA32F texture. The scale and core vertex shaders wrap around it.
  - **Head:** rigid-skinned with 21 bone matrices (head, two mandibles, six arms × three segments).
- **Animations:**
  - **Fly:** banking figure-eight loops (keys 1 and 2 switch between Fly and Coil).
  - **Coil:** the pilot follows a tight rising helix, so the body winds into loops.
  - **Strike** (S): a neck Bézier override pulls the head back into an S, then lunges. The arms cock and snap shut, the mandibles flare and clamp, and the eyes flash.
  - **Roar** (R): the head rears, the arms splay and tremble, and the mandibles gape. A wave of plate flare and core glow runs down the body.
- **Rendering** (`shaders.js`):
  - **Materials:** GGX/Smith/Schlick metal with sky-reflection IBL, and 3×3 PCF sun shadows from a shadow map fitted to the camera focus.
  - **Plate surfaces:** a coated gunmetal shader with edge chips, scratches, rivets and per-plate oxidation. Plate roots are occluded, and the plate undersides catch the core glow.
  - **Backdrop:** a procedural sunset sky with a dark cloud deck above and a sea of clouds below.
  - **Post:** 4× MSAA HDR, a dual-filter bloom chain and an ACES composite.
- **Camera:** drag to orbit and use the wheel to zoom. **Head**, **Body** and **Full** focus are available (C cycles them). The head view orbits relative to the heading so the face stays in shot. The camera has an anti-clip guard around the body.
- **Other controls:** T toggles slow motion, Space pauses and H hides the HUD.
- **QA hook:** `window.__level` (`set`, `advance`).

## Modelling schematic — Mech Hyena (`models/hyena/`)

A hand-off kit for modelling the mech hyena from the concept sheet. You model it in Blender (or similar), and it comes back for animation. Open `http://localhost:5173/models/hyena/`.

- **`index.html` + `viewer.js`:** the interactive 3D schematic.
  - Views: 3D, Front, Right, Top and Back orthographic, matching Blender's numpad views, with dimensions and a 0.1 m grid.
  - Joint pivots with parent links, an exploded view and the concept crouch pose.
  - **Range test** moves every joint through its rotation limits.
  - Click a part to see its pivot in Blender and glTF coordinates.
- **`hyena_blockout.glb`:** the importable 3D schematic, validated with Khronos glTF-Validator (0 errors, 0 warnings).
  - 42 joint nodes, each a pure translation with zero rest rotation.
  - 81 named placeholder meshes in joint-local space and 7 named material slots.
  - Rotation limits and notes are stored in node `extras`.
- **`SPEC.md`:** the contract.
  - Axes and scale, hierarchy and pivot rules, a part-by-part design guide (the face uses the scooter tail-light motif), material slots and polygon budget.
  - Blender export settings, reference-image placement and the return checklist.
  - Generated joint, part and material tables.
- **`sheets/`:** blueprint sheets (orthographic, rig, exploded parts) and scale-exact `ref_front|right|top|back.png` reference images (4.00 m wide, 2048²).
- **`rig.js`:** the single source of truth for joints and parts. `node models/hyena/export.mjs` rebuilds the `.glb` and the SPEC tables from it.
- **`incoming/`:** drop the finished model here.

## Controls stay in sync

Every duplicated control reflects the shared state, wherever it was changed. `ui.live(ctrl, events, get)` re-reads the value on a bus event and skips the control while a finger is on it; `ui.liveSetting(ctrl, key)` binds to a settings key. Listeners drop themselves when the page is rebuilt. Examples:
- Theme: the Day theme tile in the control centre and the theme cards in Settings. The status and nav bars follow over apps and the app grid.
- Brightness, Connection (online services), Cloud save, Do not disturb, Night light, Eco mode, Location and units: the control centre and Settings.
- Master volume: the nav bar ±, the control centre and Settings → Sound. Comms volume: Team Radio and Settings. Input mode: both Team Radio controls.

## Design — v3.7.2 "Graphite"

The v3 restyle is based on modern instrument-cluster and dashboard references (Audi/Hummer centre stacks and glass data cards):

- **Surfaces:** flat solid colours only: no gradient backgrounds, no gradient avatars or icons, and no glows. Solid charcoal cards have a 1px edge and large radii (14 / 20 / 30 / 38 px). There are three themes: Graphite (default), Black (OLED) and Light. App icons are colourful and object-like (a setup dial, a paint brush, a gauge, a headset, petals, a bag, a gear). They are built from flat layered shapes with no gradients and are round by default (Settings → Icon shape).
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
levels/
  undersea/  Inverted Reef: standalone WebGL2 underwater level
  serpent/   Leviathan: mechanical serpent model viewer (WebGL2)
models/
  hyena/     Mech Hyena modelling schematic: blockout .glb, SPEC, sheets, interactive 3D viewer
assets/
  vehicle/   Controlled Integrator facet meshes (body, rim, tyre)
  css/       os.css + apps/<id>.css (loaded on demand)
```
