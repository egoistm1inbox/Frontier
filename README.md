# ATLAS — Procedural Library Studio

A 3D library generator. Every seed grows a different modern library — massing,
facade, atrium, stair, interiors and thousands of individual books. Everything
is generated in the browser with Three.js; there are no models, textures or
external assets.

**Run it**

```bash
npm install
npm run dev        # http://localhost:5173
```

Then type a seed (or hit **Generate library** / press **R**) and orbit around.

---

## What a seed decides

A seed is a string. The same string always produces the same building; a
different string produces a different one. Each seed drives:

| Building | Interior | Site |
| --- | --- | --- |
| footprint & bay grid (6–9 × 4–6 bays) | floor plates, atrium void, double-height hall void | plaza size, paving module |
| storey count (2–4), ground-floor height | spiral stair (radius, direction, landings) | trees, lawns, reflecting pool |
| curtain-wall language: grid / ribbon / fins / mixed | shelving layout: perimeter runs, free-standing stacks, feature wall | benches, bollards, forecourt |
| glazing module, fins, clad-bay ratio | reading tables, chairs, lounges, reception desk, planting | distant city context |
| double-height glazed reading hall | book colour, height, thickness and gaps | material palette (8 families) |
| cantilevered reading box, corner tower | pendant + cove + ceiling lighting | library name, typology, collection focus |
| roofscape: lantern, pavilion, solar, green roof, fin crown | 13k–45k books as one instanced mesh | |
| entrance portal, canopy, steps, signage | lift core position | |

## Using the studio

- **Orbit / zoom** — drag, scroll. Touch works too.
- **Seed** — type anything, hit Enter. The dice picks a new word seed.
- **Examples** — six seeds in the bottom dock; each is a completely different building.
- **Views** — Exterior, Entrance, Atrium, Reading (double-height hall), Roof, Section.
  *Section* turns on the cutaway automatically.
- **Layers** — cutaway dissolves the shell so you can look straight into the
  floors; roofscape and landscape can be hidden independently.
- **Daylight** — one slider drives sun position, sky, fog, exposure, image-based
  lighting and the interior glow, from night through dawn to dusk and back.
- **Copy seed link** — the URL carries `?seed=…`, so a specific library can be shared.

## How it is built

```
src/
  core/      rng (seeded PRNG), palettes, naming, geometry accumulator, materials
  library/   spec (all seeded decisions) → exterior, interior, site → Library
  scene/     sky + daylight keyframes, Viewer (renderer, camera, presets, controls)
  ui/        (in main.js) panels, cards, loader, keyboard
  main.js    boot + wiring
test/
  smoke.mjs  headless build of 9 seeds + 60-seed stress run, determinism, geometry sanity
  render.mjs offline CPU rasterizer that renders any seed/view to PNG
```

A few implementation notes:

- **Merged geometry.** The building is authored as thousands of boxes and
  cylinders into a `Builder`, then merged per material. A library ends up as
  roughly 20–30 draw calls plus one integer for every book.
- **One instanced mesh for the collection.** 13k–45k books share a single
  `InstancedMesh` with per-instance colours, so the shelves read as individual
  spines rather than a texture.
- **Pure functions of the seed.** Separate RNG streams (`:spec`, `:exterior`,
  `:interior`, `:site`) mean a change in one system does not reshuffle another.
- **Cutaway** fades only the materials tagged as shell, so structure, books and
  furniture stay put while the envelope dissolves.

## Scripts

```bash
npm run dev      # dev server on 0.0.0.0:5173
npm run build    # production bundle in dist/
npm test         # headless geometry smoke tests
node test/render.mjs <seed> <view> <out.png>   # offline preview (views: hero, exterior, aerial, cutaway, atrium, reading, entrance, hall, hallInside)
```

The renderer in `test/render.mjs` is a small z-buffered software rasterizer used
only for development; it skips real lighting and shading, so treat its output as
a geometry check rather than a screenshot.
