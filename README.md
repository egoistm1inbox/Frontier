# FRONTIER

A procedural city generator where every building is a real assembly — footing, frame, slabs, facade, services, fit-out, roof — so the same geometry can be replayed as a **construction sequence** or torn apart into a **post-nuclear ruin**.

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # type-check + production bundle
```

## What's in a building

Each lot generates a building from a seeded spec: one to three stacked volumes (podium / shaft / crown), a structural grid, a circulation core, and a facade style drawn from a modern palette (glass ribbon with capped spandrels and extruded sills, vertical fins, terracotta baguettes, recessed bands with balconies, or punched stone).

Buckets, one merged mesh each:

| bucket     | contents |
|------------|----------|
| `concrete` | footings, piles, columns, shear walls, core, slab edges, parapets, stairs |
| `rebar`    | column and slab reinforcement, tied into the structural frame |
| `clad`     | spandrel bands, sills, fins, baguettes, stone piers, parapet capping |
| `glass`    | one panel per bay per storey, so panes shatter individually |
| `mullion`  | vertical mullions, transoms, entrance framing |
| `interior` | floor plates, suspended ceilings, partitions, desks, lift lobbies |
| `pipe`     | risers, sprinkler mains and branches, plumbing, incoming utilities |
| `metal`    | ducts, lift cars and rails, plant, canopies, street hardware |
| `rubble`   | debris fields, collapse mounds, torn reinforcement |
| `site`     | hoarding, spoil heaps, materials, tower crane |
| `light`    | ceiling light troughs, lobby and street lighting |

Ground floors are modelled as real shopfront/lobby systems: stone plinth, concrete piers, a mullioned storefront with transom and kick plate, a spandrel band with shadow reveals above, entrance portal with doors, handles, canopy and soffit lights, entry steps, bollards and signage. Inside there is a raised stone floor, reception with back wall and lit logo, lounge pods, planters, turnstiles, lift bank and ceiling coves; the back faces are solid service walls with slot windows so the podium never reads as a fish tank. Top floors get their own treatment (roof plant, parapet, terraces, antenna mast).

## Construction kit

- **Tower crane** — braced lattice mast that climbs with the structure, slewing unit, A-frame with stepped pendant tie bars, counter-jib with ballast and winch, lattice jib, trolley, hook block, glazed cab, aviation light.
- **Scaffolding** — standards, ledgers, transoms, guardrails, toe boards and board decks, one lift per storey, climbing with the build front. Four screen treatments (open, netting, louvred panels, printed wrap) plus full-height wrapped scaffolds on the refurbishment lots.
- **Construction hoist** — twin-mast rack-and-pinion with landing gates and a cage riding the build.
- **Site plant** — concrete pump truck with folded boom and outriggers, excavator, site cabins, rebar bundles, block pallets, lighting tower, portable toilet, hoarding with gate signage and posters.

## Two ways to look at the same geometry

Nothing is rebuilt at runtime. Every vertex carries its own `aCut` (when it is built), `aFall` (when it is destroyed) and `aSeed` (how it breaks); the vertex shader collapses hidden elements to a point, and the fragment shader carves holes into surfaces that survive.

**Build mode** scrubs a timeline: excavation → footings → frame → slabs → facade → services → fit-out → roof → crane strike. Steel shows at the construction front and is buried as the concrete follows.

**Ruined mode** scrubs devastation. Each building collapses to its own shear line (taller buildings lose more), the break line is slanted and torn, and above it nothing survives. Below it, concrete spalls away in patches to expose rebar, glass panes and cladding panels blow out individually, ceilings tear open to expose ducts, pipes and sprinkler runs, and debris fields grow outward from the footprint.

## Controls

- **Mode** — Build / Complete / Ruined / X-Ray
- **Timeline** — scrub or play the construction sequence (0.5×–4×)
- **Devastation** — 0–100% ruin; combines with the timeline state
- **Layers** — toggle facade, interior, MEP, rebar, site plant, shadows
- **Time of day** — sun arc, sky, night lighting; lamps switch on after dusk
- **Section cut** — click a building, then slice it to see floors, core and services
- **New city** / **Export JSON** — reseed, or dump the generated plan and schedule

## Development tools

Both run in Node, no browser needed:

```bash
# software rasteriser used to QA renders (no WebGL in the sandbox)
npx esbuild tools/render.ts --bundle --platform=node --format=esm --outfile=/tmp/render.mjs \
  && node /tmp/render.mjs 12345 ruined 1 0.9 shots/ruin.png aerial

# parse the generated vertex shaders and every injected fragment snippet
npm run check:glsl
```

`tools/render.ts` reads the same geometry and material rules as the app, so geometry and decay-logic regressions show up as pictures.
