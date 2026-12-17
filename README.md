# Frontier — Procedural Apocalypse Train Assets

Procedurally generated, flat-color rolling stock and scatter scenes for an
apocalypse game set across **city**, **desert**, and **overgrown forest**
environments. Everything is built by code with headless Blender (`bpy`),
exported as glTF `.glb` with LODs, and previewed with Cycles studio renders.

![locomotive](docs/preview_locomotive.png)

## Contents

```
assets/trains/          14 base GLBs + 42 LOD GLBs (3 levels each) + manifest.json
assets/scenes/          city.glb, desert.glb, forest.glb + manifest.json
docs/preview_*.png      studio beauty/top shots for all 7 car types + 3 scene shots
tools/train_gen/        the generator package (models, materials, track, scenes)
tools/generate_fleet.py CLI: build every car type × 2 variants + LODs
tools/scatter_scenes.py CLI: build the three biome scenes + track + props
tools/render_previews.py CLI: render studio previews of all car types
tools/setup_bpy_headless.py  one-time stub-lib builder for headless bpy
```

## Car types

| type        | length | notes |
|-------------|--------|-------|
| locomotive  | 19.6 m | switcher: long hood, cab, radiators, handrails |
| boxcar      | 15.6 m | sliding doors, ladders, roof walk |
| tankcar     | 13.8 m | 2.68 m tank, saddle supports, top walkway, dome |
| flatcar     | 15.4 m | stake pockets; seeded cargo: pipes / crates / empty |
| hopper      | 14.6 m | 14° sides, 36° ends, load heaped over the rim |
| passenger   | 16.9 m | 9 windows/side, clerestory roof, underbody gear |
| caboose     | 12.0 m | cupola, end platforms, marker lamps |

Each builder produces **two seeded paint variants** (rusted, faded, charred,
derelict) — 14 assets total. Every car carries GLB `extras`:

```json
{ "car_type": "boxcar", "seed": 203, "coupler_snap_m": 8.762, "variant": "boxcar_v2" }
```

## Scene compositions

- **city** — 150 m straight through a blockade: charred locomotive, blue
  boxcar, red tankcar, a hopper knocked off the rails, grey boxcar; asphalt
  ground, concrete/rubble props.
- **desert** — 173.7 m S-curve run with dunes: yellow loco, pipe flatcar,
  blue/green boxcars, a tankcar rolled onto its side, a white tank listing
  off the rail, charred boxcar, orange caboose; rocks, cacti, dry bushes.
- **forest** — 117.3 m overgrown reclaim: charred loco, orange boxcar, crate
  flatcar, pink boxcar, yellow caboose; mossy displaced ground, ~60 trees
  (some dead), leaning/fallen trunks, weeds along the ballast.

Each scene ships its **path** (quasi-arc centerline with length), per-car
`type/seed/coupler_snap_m`, and camera/sun settings in `manifest.json`.

## Asset conventions

- **Units**: meters, Y-up on export (Blender Z-up is converted by the glTF
  exporter). Forward = **+Y**, right = +X.
- **Railhead at z = 0**, wheel tread radius 0.44 m, standard gauge 1.435 m.
- **Hierarchy**: `car_root` → `body` + `truck_F` / `truck_R` (bogie empties)
  → frame/axles; `coupler_F` / `coupler_R` empties at the knuckle faces.
- **Coupling**: distance two cars so their couplers meet is
  `snap_A + snap_B`; each car's snap is in `meta.coupler_snap_m`
  (and in the scene manifests). `tools/train_gen/scenes.make_consist`
  implements this (gap = 0.9 m).
- **Color**: materials are flat colors multiplied by a white or baked
  `Col` vertex-color attribute (glTF `COLOR_0`); weathering = hemisphere
  AO bake + grime/dust/moss tint. No textures — fully procedural.
- **LODs**: `lod1` ≈ 0.55×, `lod2` ≈ 0.18× base triangles via Decimate.

## Regenerating

```bash
# one-time: build headless bpy stub libs
.venv/bin/python tools/setup_bpy_headless.py

# build everything
env -u DISPLAY .venv/bin/python tools/generate_fleet.py     # ~10 s
env -u DISPLAY .venv/bin/python tools/scatter_scenes.py     # ~2 min
env -u DISPLAY .venv/bin/python tools/render_previews.py    # ~3 min (7 shots)

# individual car preview
env -u DISPLAY .venv/bin/python -c "
import sys; sys.path.insert(0,'tools')
from train_gen.render import beauty_shot, top_shot
beauty_shot('docs/preview_tankcar.png', yaw_deg=62, pitch_deg=18, lens=45)
top_shot('docs/preview_tankcar_top.png')"
```

Requires Python 3.11 + `bpy==5.0.1` (Blender 5.0 as a Python module),
`numpy`, `pillow`. Renders use Cycles CPU — no GPU/GL context needed, so it
runs fully headless. On a 2-core box a 1280×720 frame at 44–64 samples takes
~30–40 s.

## Using the assets in-game

- Drop any `assets/trains/*.glb` into your engine's import pipeline; pivot
  sits at railhead center, +Y forward. Use the `lod1`/`lod2` files for
  distance LODs.
- To assemble a consist: read each car's `coupler_snap_m`, place them
  nose-to-tail with `snap_A + snap_B` spacing along your track spline
  (see `make_consist` for a reference implementation).
- The scene GLBs include ground/track/props with `extras.biome` and are
  meant as composition references or direct scatter sources; spawn
  individual cars from `assets/trains/` for dynamic gameplay.
