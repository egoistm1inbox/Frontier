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
src/city/facade.ts  facade families (brick-and-teal, copper fins, faceted piers) + corner piers
src/city/scaffold.ts  independent tied scaffold, stepped with the massing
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
a plant roof with parapet, cooling units, lift overrun and mast.

### The elevations

Each volume carries one of the facade designs from the reference set, generated from
`src/city/facade.ts`, so the tower reads as three buildings stacked rather than one
curtain wall repeated:

| volume | reference | built as |
| --- | --- | --- |
| podium | charcoal brick, turquoise reveals | dark brick field, two-pane windows with a centre mullion, a turquoise jamb reveal on one side and a pale-blue one on the other (alternating bay to bay), black projecting brow above and shelf below every opening, brick course shadow at each floor line |
| middle | rose-copper ribbed panels | charcoal frame, wide two-pane windows with a transom, a copper panel on the left of every cell with seven horizontal ribs and returns on all four edges, dark band and head transom running the full elevation |
| top | white faceted piers | diamonds: each pier is two raked facets meeting proud at mid-storey, flanked by side returns; narrow window strip between perforated dark reveals with two dark slab bands read through the glass, dark band at every floor line |
| base | stone shopfront + mural | stone piers on a 6.2 m module, glazing behind a stone plinth, mullions, dark head band, recessed entrance bay and the painted mural panel from the reference |

**Corners.** Every elevation's field stops exactly on the inner face of a solid corner
pier (`FIELD = 0.5 m`), and that pier is a single box sitting proud of both facade
planes, painted in the volume's material (charcoal, copper, white). The two elevations therefore mitre into one solid member: no notch, no coplanar
overlap, nothing interpenetrating, and no hole at the corner or where a facade meets a
setback — the setback itself is closed by a coping band that caps the volume below.

Everything on an elevation is a flat quad (`panel`/`plate3`) except the corner piers, so
the three families cost about 25 k triangles in total.

### The scaffold

Six families, each on a different part of the tower, so the elevations read as a real
site where several subcontractors are working rather than one repeated cage. All of them come out of one generator driven by
`ScaffoldStyle` (spacing, member colour, deck type, bracing interval, netting):

| family | where | reads as |
| --- | --- | --- |
| tube and fitting, galvanised, timber boards, netted | podium +Z | the classic wrapped elevation |
| cuplok system, painted blue, steel decks, node collars | podium +X | blue frames, dark platforms |
| frame scaffold, green, X-braced every bay | podium −Z | dense zig-zag bracing |
| galvanised SGB cuplok, **red** steel decks, collars | podium −X | silver standards with red boards |
| cuplok system, yellow, steel decks, netted | upper setback band | the taller band over the step |
| tube and fitting under a deep **orange** debris screen | top volume, lower floors | the orange-sheeted elevation |

Open slab edges on the working top carry temporary edge protection: orange posts every
2.1 m, two rails and an orange plastics mesh panel wrapped round the deck, so the pour
levels read the way they do on site.

Plus, for scale and story: a birdcage scaffold holding the lobby slab, a cantilever
(needle) scaffold lashed over the roof edge, an aluminium mobile tower at the entrance,
a climbing work platform on its guide masts, and a materials hoist tower.

Every member is a square-section `beam` and every deck board/toe board a thin `plate3`
slab — 42 mm boards, 48 mm tube — so nothing reads as a chunky block.

### Corners

Each volume gets a solid clad corner post at all four corners, lapped 0.36 m past both
facade planes, with a shadow reveal either side. The two elevations mitre into it instead
of leaving an open notch, and the spandrel band wraps behind it.

### Piping and the pour

A real concrete line runs from the trailer pump to the pour, so the elevation has a pipe
you can follow all the way up:

* **trailer pump** on the ground — chassis, wheels, outriggers with pads, red pump body,
  hopper and agitator, control panel, delivery hose dropping to the ground line;
* **ground delivery line** — cradled steel pipe with joint collars, elbows, a red gate
  valve, timber sleepers and a stack of spare pipe on trestles;
* **corner riser** — the line is clamped up the outside of the +X/+Z scaffold corner with
  a coupling and a bracket every 2.4 m, jogs in at the setback and finishes in a roof run;
* **placing boom** — slewing column, luffing ram and three box sections with the pipeline
  strapped alongside, ending in the rubber end hose hanging over the deck;
* **services riser** — a three-pipe bundle (grey water main, white riser, blue conduit)
  bracketed to the bare upper elevation with a branch stub per floor and a foot manifold.

On the top deck: rebar cages on the columns (four bars, stirrups every 240 mm), a
two-layer edge-strip mat, bar bundles on the timber, blue water tanks and the boom
pedestal.

### The crane

Hammerhead tower crane with: pad footing with holding-down bolts, mast chords with splice
plates and a caged access ladder, slew ring, machinery deck with winch drums and railing,
glazed cab with door and grab rail, A-frame head with anemometer and aviation light,
doubled pendant bars, tapered lattice jib with walkway grating and yellow handrail, jib tip
sheave and end stop, counter-jib with counterweight slabs and retaining rails, trolley on
four wheels, twin falls, sheave block and safety hook.

The structure colour is a parameter (`frame`, `frameDark`, `accent`, `cab`), so the site
carries three cranes in different liveries: the yellow hammerhead on the tower, a red
124 m crane over the east side and a blue 92 m crane on the laydown — mast, jib and
counter-jib painted, pendants and walkway rails in contrasting light grey.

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
