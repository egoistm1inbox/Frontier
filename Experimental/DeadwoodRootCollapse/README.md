# Deadwood — Zone 1 "Root Collapse" (HTML mechanics prototype)

Fast-iteration HTML recreation of the Deadwood mechanics from the reference demo
(`streamlinkinbox/Frontier` branch `arena/2878f9b6-frontier`, `src/world/deadwoodSystem.ts`),
rebuilt as a **small modular component set** so it can be ported to C++ once the feel is right.

## The fantasy

You drive the ControlVehicle stand-in down a dirt corridor while root systems **erupt out of
the ground in realtime** and hunt you — the vehicle is the food source. Crowns wake in the soil
beside your predicted path and radiate thick, fluted roots along the ground (like exposed tree
roots: creeping, dipping under and re-emerging, forking again and again), their hunter strands
steering across your line; lone seekers creep in from further out aimed at you. Thin strands
**snap** when you hit them; thick primaries stop you dead and kick the car sideways. Keep your
speed up — crawl for too long and seekers start growing straight at the car. Get fully caged at
walking pace and **the roots have you** (press `R`). Spawning stops the moment you're caught.

## Controls

| Key | Action |
|---|---|
| `W A S D` / arrows | Drive / steer |
| `Space` | Handbrake slide |
| `R` | Reset to last checkpoint (every 150 m) |
| `C` | Collider debug overlay |
| `F` | Cinematic free-camera drift |

## What was wrong with the reference demo (and what changed here)

1. **Collision that wasn't felt** — the reference registered 3 obstacle *spheres* per branch,
   sampled at fixed fractions and silently parked 25 m underground when out of hull height.
   Here every strand segment below hull height (1.18 m) becomes a **capsule collider**, revealed
   progressively as the root grows, resolved with a two-circle car solver (push-out + tangential
   slide + impact events). Overhead arch spans don't collide; their pillars do.
2. **Fake root shapes** — formula tubes (sine arches/hooks) never look like roots. Neither do
   airborne arcs of any kind: real surface roots **hug the ground**. Here roots are **grown,
   not drawn**: from a crown at the soil line, tips creep along the surface as persistent
   random walks with sharp kinks, riding noise-undulated soil height, dipping below ground
   and re-emerging, **forking** into Murray-thinned daughters that fork again. Rendering:
   thick soil-line flare, strongly fluted (2–3-lobed) cross-sections with flattened
   undersides, fissure bark, lump noise, soil→dry-tip grading, pointed growing tips.
3. **Random spawning** — the `SpawnDirector` **predicts the player's path** (bicycle
   extrapolation of heading + steering) and wakes root systems *beside* it, whose hunter
   strands grow *toward* it — the vehicle is the food source. One deliberate event every
   ~2–3 s, gated by travelled distance so systems can never stack up around one car.
4. **No pressure** — dawdling sends seekers growing straight at the car until it is caged.

## Module map (the C++ port contract)

| File | Responsibility | Future C++ mirror |
|---|---|---|
| `src/RootGenerator.js` | Stochastic root growth: tip random-walk + biases, forking strands, taper/flare, resampled centerlines. Deterministic per seed. | `RootGenerator` (same inputs/outputs) |
| `src/RootField.js` | Live root systems: warning heave → tip-first growth reveal per strand, per-strand snapping, collider extraction, recycling. | `RootFieldComponent` |
| `src/SpawnDirector.js` | **Path-targeted triggering**: bicycle-model path prediction + spawn patterns on the line; slow-player pressure timer. No world scans. | Predictor fed by the vehicle rig reading |
| `src/Collision.js` | Capsule-vs-circle resolution, thin-root snap rule. | Physics query + solver |
| `src/Vehicle.js` | Arcade stand-in for the ControlVehicle rig. | Real `VehiclePhysicsRig` |
| `src/World.js` | Dirt corridor, snags, light/fog. | Level environment |
| `src/main.js` | Game glue: rules (checkpoints, stuck), camera, HUD. | GameMode logic |

Deliberately **not** in this pass (per brief): ground crack/fissure geometry and soil clod debris
(the warning heave mound is the placeholder), root-vs-root interaction, and attaching/grabbing
the player. Eruption data already carries the anchor points those systems will need.

## Run it

```bash
cd Experimental/DeadwoodRootCollapse
python3 -m http.server 8123 --bind 0.0.0.0
# open http://localhost:8123
```

Three.js r160 is vendored under `vendor/` (MIT, see `vendor/THREE-LICENSE.txt`) — no CDN needed.
