# Frontier — Procedural Scrapyard Level

A procedurally generated **scrapyard + messy wasteland village** level, built with Three.js.
Same seed = same level, every time.

## What's in the level

- **Scrapyard core** — fenced yard with a giant crane + claw, instanced scrap piles
  (rusted boxes, pipes, tires, gears), trampled dirt ground.
- **Messy village** — procedurally generated buildings clustered around the yard:
  shacks on stilts, stacked container homes, watchtowers, workshops with chimneys,
  ruined houses, silos. Every building gets random roofs, awnings, antennas,
  signs, barrels, tanks, walkways and clutter. No two villages are alike.
- **Broken wrecks** — inside the yard and in dedicated boneyards:
  - ✈️ **Planes** (airliners / prop planes, split fuselages, detached wings)
  - 🛩️ **Jets** (swept-wing fighters, snapped noses)
  - 🚀 **Rockets** (upright half-buried + fallen, red fins & nose cones)
  - 🚢 **Ships** (beached hulls in the sand, broken in half, funnels & masts)
  - 🚗 Wrecked cars scattered on the roads
- **Wasteland** — dune terrain with a mountain rim, dirt roads + ring road,
  rocks, dead bushes, cacti, ribcage bones, drifting dust, hazy desert sky.

## Layout

```
        Rocket crash site (N)
   Ship graveyard (SW)  [SCRAPYARD + CRANE]  Plane boneyard (SE)
        └─ messy village clusters ring the yard, sprawling along dirt roads ─┘
```

## Run it

```bash
python3 -m http.server 8000
# open http://localhost:8000
```

Or just open the live preview. Three.js is loaded from CDN — no build step.

## Controls

| Mode | How |
|---|---|
| **Orbit** | drag to rotate, scroll to zoom |
| **Walk** | click scene to lock mouse, `WASD` move, `Shift` sprint |
| **Fly** | click scene, `WASD` + `Space`/`C` up/down, `Shift` fast |

## Customise

- **Seed** — type any number/word, hit Regenerate. 🎲 for a random one.
- **Sliders** — village density, scrap amount, wreck count, building height,
  terrain roughness, sun angle.
- **📸 Save screenshot** — downloads a PNG of the current view.

## Code map

| File | What |
|---|---|
| `js/rng.js` | seeded RNG + value noise |
| `js/terrain.js` | heightfield, roads, ground mesh |
| `js/buildings.js` | procedural building types + fence |
| `js/wrecks.js` | planes, jets, rockets, ships, cars |
| `js/scrap.js` | crane, instanced scrap, wasteland props, dust |
| `js/world.js` | layout: village clusters, boneyards, colliders, minimap data |
| `js/main.js` | renderer, camera modes, UI, minimap |
| `js/materials.js` | palette + procedural canvas textures (corrugated metal, rust, signs…) |
