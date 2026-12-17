# FRONTIER — Procedural City Generator

A seeded 3D city generator with **complete building systems** — structure, rebar,
MEP piping, modern facades, lobbies and roof plant — built for two workflows:

1. **Construction-sequence simulation** — scrub a stage slider (or press ▶ Simulate)
   and watch each building rise: excavation → footings & rebar mats → column cages →
   concrete frame → core → MEP rough-in → curtain-wall glazing → lobby fit-out →
   roof plant → commissioning. Buildings stagger across the grid so the city
   constructs in a wave.
2. **Post-nuclear apocalypse city** — a destruction slider blows the city apart
   from one or more blast epicentres outward: facade panels shed first (exposing
   slab-edge rebar), then concrete spalls (columns become stubs with bent rebar
   poking out), slabs cave in, rubble accumulates, craters open, mushroom clouds
   and ash fall appear, and the whole palette sootens. X-ray mode makes concrete
   translucent so **every rebar cage, mat and strip is visible** at any time.

## Run

```bash
npm install
npm run dev      # open the printed URL (port 5173)
npm run build    # production build → dist/
npm run smoke    # headless verification of generation & simulation logic
```

## Controls

| Control | What it does |
| --- | --- |
| **Stage slider / ▶ Simulate** | Construction progress 0→8 (per-building staggered) |
| **Destruction slider** | 0→100 % post-nuclear damage, epicentres first |
| **New seed / Rebuild / Blocks** | Regenerate the city |
| **System toggles** | Show/hide facade · structure · rebar · MEP · lobbies · roof plant |
| **◫ X-ray rebar** | Concrete turns translucent — all reinforcement visible |
| **Camera presets** | Aerial · Street · Ground zero |
| **Hover a building** | Floors, style, construction status, local damage |
| **Space** | Play/pause the construction simulation |

## Building systems modelled

- **Site**: excavation pits, soil berms, spoil piles, pads, street grid with
  lane markings, crosswalks, sidewalks, parks, plazas, street trees
- **Foundations**: footings, grade beams, footing rebar mats, grade-beam cages
- **Structure**: columns, perimeter beams, flat slabs, shear core, floor finishes
- **Rebar** (all exposed on demand or by damage): column cages with hoop ties,
  slab rebar mats, slab-edge strips, bent rods on destroyed members
- **MEP**: plumbing / fire / electrical risers, branch runs, HVAC ducts, gas
  service + meter (ground floor), vent stacks
- **Facade** (3 modern styles): curtain-wall glass with per-building tints,
  spandrel bands, mullions & transoms, vertical fins (style 1), wider band
  facade (style 2), louvered mechanical floor, double-height lobby storefront,
  glazed entrance doors with transom, entrance canopy
- **Lobby**: polished floor, reception desk, accent back wall, ceiling with
  light coves, entrance mat, lounge seating, elevator doors on every floor
- **Roof**: parapet, stair/lift overrun, AC plant with fans, vent stacks,
  antenna on towers ≥ 15 floors
- **Damage reveals**: spalled column stubs, bent rebar, broken slabs with caved
  corners, rubble fields, blast craters, rubble rings, mushroom clouds, ash fall

## Architecture

```
index.html          UI panel & layout
src/rng.js          seeded RNG + math helpers
src/layout.js       city plan: blocks, lots, heights, blasts, stage curve
src/geometry.js     procedural geometries (cages, stubs, louver, cloud…)
src/materials.js    material library + damage tinting
src/pool.js         instanced pools with per-item build/reveal/rebar logic
src/building.js     emits every element of one building
src/city.js         plan → pools + static streets + craters/clouds
src/ui.js           control panel wiring
src/main.js         renderer, scene, simulation loop, camera, tooltips
scripts/smoke.mjs   headless test: generation, stage & damage sweeps
```

Everything repeated is an `InstancedMesh` instance (~24 pools, ~140k instances
for a 5×5 city), so the whole city is a few dozen draw calls. Each instance
carries a construction window (`appear…until`) and damage thresholds
(`kill` / `show`), which is what makes the two simulations cheap: moving a
slider just re-evaluates visibility and swaps matrices.

### Extending

- **New building element**: add a geometry (or reuse `UNIT_BOX`), register a
  pool in `city.js`, and `put(...)` it from `building.js` with `sys`, `appear`,
  `until`, `kill`, `show`.
- **New construction stage**: extend `ANCHORS`/`STAGES` in `layout.js` and give
  elements new `appear` values on the 0–1 progress scale.
- **New damage effect**: emit a `mode: 'reveal'` item with a `show` threshold.

## Verification

`npm run smoke` builds cities across seeds/sizes, sweeps all nine stages and
five damage levels, and asserts: rebar hidden after pour / visible during
construction / exposed by X-ray and at 100 % damage, facade destruction is
monotonic, epicentres fall before the outskirts, vertex budget stays sane, and
world build/update/dispose all run clean.
