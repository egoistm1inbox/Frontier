# FRONTIER — Meridian Tower

A procedural, single-building game level for **two paired states of the same geometry**:

* **Construction** — a 128 m, 32-storey office tower rising out of a working site: RC frame,
  shear core, unitised curtain wall going on behind the scaffold, and a hammerhead tower crane.
* **Apocalypse** — the same tower after the event: temporary works struck, facade gone,
  the top half collapsed into a heap around the base.

Nothing is rebuilt between states. One merged `BufferGeometry` per material bucket is built once,
and every element carries its own construction/ruin thresholds as vertex attributes, so the whole
level is animated from four uniforms (`uProgress`, `uRuin`, `uShearY`, `uNight`).

## Run

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # type-check + production bundle
npm run check      # GLSL snippet parse + three shader injection check
```

HUD: **Build** scrubs the construction timeline, **Ruin** switches to the apocalypse state,
**Night** relights the scene, the camera buttons jump to inspection views.

## Architecture

```
src/core/geo.ts    geometry accumulator: box / beam / plate / plate3 / cyl / panel
src/core/glsl.ts   the GLSL grafted into three's standard material (checked by tools/glslcheck.ts)
src/core/mat.ts    materials + uniform set + onBeforeCompile injection
src/hero.ts        the tower: massing, core, frame, slabs, curtain wall, roof plant
src/city/scaffold.ts  independent tied scaffold, stepped with the massing; reference facade screens
src/city/crane.ts  hammerhead tower crane (mast lacing, jib, counter-jib, pendants, trolley, hook)
src/city/site.ts   hoarding, site offices, plant, materials laydown, hardstanding, rubble field
src/render/scene.ts   renderer, sky, sun + shadow map, env map, dust, camera rig
src/main.ts        HUD wiring
tools/render.ts    offline CPU rasteriser used for the stills in shots/
```

### Vertex contract

Every triangle is emitted with 15 floats: `position(3) normal(3) color(3) aCenter(3) aCut aFall aSeed`.
`aCenter` is the element's growth origin, which is what makes a column grow upward while a facade
panel swings out from its own centre.

### Rules

| rule | behaviour |
| --- | --- |
| `BUILD` | element scales out of `aCenter` as `uProgress` passes `aCut`; above `uShearY` it collapses when ruined |
| `DAMAGE` | as `BUILD`, plus the element is deleted when `uRuin` passes its per-element `aFall` |
| `SITE` | temporary works: appear at `aCut`, **always struck** once `uRuin > 0` |
| `RUBBLE` | appears as `uRuin` passes `aFall` |
| `NONE` | static (ground, asphalt) |

Buckets: `concrete steel glass clad timber net crane ground asphalt site rubble light`.

### The building

Three-step massing (30×26 → 26×22 → 22×18 m) on a double-height lobby, 4 m storeys,
12×9 m shear core poured storey by storey, perimeter and interior columns on a 7.4 m grid,
unitised curtain wall (spandrel band, dark interior backing, glazing, mullions, transoms, fins,
corner blades) and a plant roof with parapet, cooling units, lift overrun and mast.

### The scaffold

Two-row independent tied scaffold, 2.45 m bays, 2.0 m lifts, wrapped in two stepped bands
(0–40 m and 40–102 m) to follow the setbacks: standards, ledgers, transoms on every standard,
guard rails and toe boards, deck boards in courses with joints and the odd lifted board,
face bracing, wall ties into the slab edge, access ladders, base jacks on sole boards and a
debris-net scrim. The reference facade treatments — orange GRC portals, terracotta baguette screen,
white render with terracotta reveals, fluted terracotta fins, timber battens — are hung on the
+Z elevation behind it.

## QA stills

No GPU in this sandbox, so `tools/render.ts` reproduces the vertex rules, the sun shadow map and
the tone mapping on the CPU at 2× supersampling:

```bash
npx esbuild tools/render.ts --bundle --platform=node --format=esm --outfile=/tmp/render.mjs
node /tmp/render.mjs complete corner shots/corner.png 1 0 0   # state, preset, out, progress, ruin, night
node /tmp/render.mjs ruined  ruin   shots/ruin.png   1 1 0
node /tmp/render.mjs build   corner  shots/build.png  0.46 0 0
```

Presets: `overview corner scaffold facade ground crane top wide ruin underside`.
