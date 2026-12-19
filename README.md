# Frontier — Library Atlas

**Procedural 3D libraries.** Every seed grows a different building — modern
architecture outside, a fully furnished library inside, and a section cutaway
that shows both at once. Nothing is modelled by hand: massing, façade, shelves,
furniture and every single book are derived deterministically from the seed.

```
npm install
npm run dev     # http://localhost:5173
npm test        # builds 12 seeds headlessly and checks the geometry
```

## What you get from a seed

| | |
|---|---|
| **Three architectural types** | a stacked glass atrium, a terraced pavilion, a glass rotunda |
| **Six material palettes** | chalk plaster & oak, ash & brass, walnut & teal, birch & ink, smoked oak & terracotta, micro-cement & ochre |
| **Seeded massing** | floor counts, plate shifts, atrium size, fin rhythm, bay spacing, sun angle |
| **Real interiors** | perimeter stacks, free-standing islands, reading tables with chairs and pendants, sofas, rugs, plants, ceiling downlights, a sculptural stair through the atrium |
| **12,000–22,000 books** | instanced boxes with per-volume colour, width, height, lean and a generated title, author, year and call number — hover any spine to read one |

## Views

- **Exterior** — orbit the building and its plaza.
- **Interior** — the camera walks in through the doors and stands in the reading
  room; the glazing becomes clearer so you can look back out.
- **Cutaway** — the near envelope is peeled away and the building is sectioned
  through the middle, like an architectural model.

Keyboard: `E` exterior · `I` interior · `C` cutaway · `R` reseed · `Space`
auto-rotate. The seed lives in the URL hash, so any library can be linked and
revisited exactly.

## How it works

```
src/
  core/rng.js        deterministic PRNG + seeded child generators
  core/spec.js       seed → architectural brief (type, palette, dims, name)
  build/
    materials.js     per-library materials, signage texture, refit rules
    batches.js       instanced-mesh batcher (thousands of books, few draw calls)
    builder.js       structural helpers: slabs, stairs, railings, envelope routing
    shelves.js       shelving runs + book generation
    furniture.js     tables, chairs, sofas, plants, lighting fixtures
    architecture.js  the three building types and their interiors
    site.js          plaza, path, pool, trees, benches, lamps
    lighting.js      sky, sun, time-of-day presets, interior lights
    world.js         assembles one complete library (renderer-free)
  ui/hud.js          seed input, view switch, time slider, book tooltip
  main.js            renderer, camera moves, mode handling, hover picking
```

Everything is instanced: a whole library is roughly 50–70 draw calls including
20,000 books, one 2048² shadow map that is only re-rendered when the light or
geometry changes, and a single PMREM environment for reflections.

### Determinism

`Rng` is a mulberry32 PRNG seeded by a hash of the seed string. Sub-systems ask
for a child generator (`rng.fork('books')`), so the same seed always produces
the same building and the same books, down to the title on a spine — even though
different systems draw in different orders.

## Development tools

`test/render.mjs` is a tiny software rasterizer used while building the
generator — it renders the actual scene graph to a PNG without a GPU, which was
the only way to check interiors in this environment:

```
node test/render.mjs amber-atrium-118 cutaway out.png 900 620
node test/render.mjs linen-volumes-888 interior out.png
```

## Built with

Three.js (WebGL2/PBR, instancing, PMREM, clipping planes) and Vite. No external
assets — every texture is drawn into a canvas at build time, every material and
every book is generated in the browser.
