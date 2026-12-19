# SEED · LIBRARY — Procedural 3D Modern Library

A seeded generator for **modern libraries, inside and out**. Every seed produces a
unique building: unique massing, façade system, palette, interior layout, book
collection, landscape and people — all real 3D geometry rendered with Three.js.

## Run

```bash
npm install
npm run dev      # live preview on http://localhost:5173
npm test         # headless build test: every form × façade × layout
npm run build    # production bundle in dist/
```

## What's seeded

| Layer | Variations per seed |
| --- | --- |
| **Form** | Sculptural Bar · L-Wing · Courtyard Ring · Stepped Terraces · Podium & Tower |
| **Façade** | Glass Curtain Wall · Vertical Fin Screens · Ribbon Bands · Punched Frames · Timber Slat Screen |
| **Palette** | 6 curated palettes (Nordic Chalk, Graphite & Oak, Terracotta Court, …) |
| **Interior** | Linear Stacks · Perimeter & Islands · Central Gallery — with mezzanine, stair, service desk, lounge, kids' corner |
| **Books** | 1.5k–15k individually placed spines (instanced), 9–14 hue collection per library, leaning + lying stacks |
| **Site** | Plinth & paving pattern, canopy style, trees, benches, lamps, sculpture, courtyard garden, visitors |

## Views

- **Exterior** — orbit the plaza, façade and skyline (slow auto-rotate)
- **Interior** — eye-level inside the reading hall
- **Cutaway** — dollhouse view: roof, upper masses and entrance wall removed

## Time of day

**Day / Dusk / Night** — sun, sky gradient, fog, interior lamps, glowing glass
and monitor screens all re-light per time.

## Controls

`1` `2` `3` switch views · `R` random seed · `Enter` build · seeds are also
stored in the URL hash (`#seed=…`), so every library is shareable.

## Architecture

```
src/
  rng.js        seeded RNG (xmur3 + mulberry32)
  design.js     seed → design spec (form, façade, palette, layout…)
  materials.js  palette → material set
  geo.js        matrix helpers + bucketed geometry builder (merges to ~45 draw calls)
  exterior.js   massing, 5 façade wall systems, roofs, site, people
  interior.js   shelves, instanced books, furniture, stair/mezz, lights
  builder.js    orchestrates a full library + InstancedMesh books
  main.js       renderer, sky shader, camera views, time-of-day, UI
```

All geometry is deterministic: same seed ⇒ byte-identical build (verified in
`scripts/test-build.mjs`).
