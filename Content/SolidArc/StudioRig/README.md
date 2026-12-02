# 🎬 StudioRig — camera, tripod, dolly, track (SolidArc authored)

Four lobby-scene props authored as **parametric SolidArc feature trees** and compiled to
**game-ready baked `.solidarc` containers** with the engine's own
`SolidArcContainerEncoder` (Tier 2: PolygonNetwork + BVH4 + exact B-rep SDF + fp16 volume).
No imported meshes, no crude intersecting primitives — every joint is designed.

| Asset | Authoring | Baked container | Steps | Bodies | STL watertight | SDF sign agreement |
|---|---|---|---|---|---|---|
| `CinemaCamera` | `CinemaCamera.sketcher` | `CinemaCamera.solidarc` (3.7 MB) | 57 | 2 | 6,464 tris ✓ | 100.00 %, mean 6.7e-08 m |
| `CameraTripod` | `CameraTripod.sketcher` | `CameraTripod.solidarc` (5.5 MB) | 72 | 2 | 13,434 tris ✓ | 100.00 %, mean 1.1e-08 m |
| `CameraDolly` | `CameraDolly.sketcher` | `CameraDolly.solidarc` (4.3 MB) | 82 | 1 | 9,426 tris ✓ | 100.00 %, mean 9.2e-09 m |
| `DollyTrack`  | `DollyTrack.sketcher`  | `DollyTrack.solidarc` (4.8 MB) | 42 | 1 | 11,348 tris ✓ | 100.00 %, mean 7.6e-09 m |

Verified end-to-end with a kernel-only validation build (real `RegenerateFeatureTree` replay,
per-step reports, `WriteStl` + `MeasureStlSoundness`, `SolidArcContainerEncoder` audit):
**0 refused steps, 0 open / non-manifold / misoriented sides** on all four.

## Units & placement

* 1 model unit = 1 m (every document, and every baked container's `UnitScaleToMeters = 1.0`).
* Floor plane **z = 0**; camera optical axis along **+X**, up **+Z**.

| Asset | Origin | Placement notes |
|---|---|---|
| `CinemaCamera` | lens mount face x = 0, body toward −X | baseplate bottom z = −0.012 m; sits directly on the tripod camera plate (z = 1.393 m) or the dolly camera boss |
| `CameraTripod` | floor centre between the feet | feet pads on z = 0; head plate top at z = 1.393 m; head ball rests in the bowl recess (bearing contact) |
| `CameraDolly` | platform centre | wheel bottoms on the z = 0 **datum — drop onto the track rails** (rail tops 0.070 m, wheel r 0.060 m on 0.011 m axles) |
| `DollyTrack`  | track centre | ties on the floor; gauge 0.5 m (rail centres y = ±0.25); end plates at x = ±1.5 with two ⌀14 mm pin holes each so segments butt-join |

## Joinery discipline (why nothing "just intersects")

* **Welded joints** use a deliberate 2–5 mm designed overlap (a real weld line):
  shell slabs into the baseplate, legs into the foot pads, rails 5 mm into the ties,
  rear block 2 mm into the shell, kingpins 3 mm into both bogie plates.
* **Pinned joints** end on the mating part's axis with a knuckle that contains it:
  flip-lock collars extruded *along* the leg axis; spreader arms land on the leg axis
  with ball knuckles.
* **Bearing contacts** are exact-touch and are never booleaned — they stay separate
  bodies so they can animate: head ball in the bowl recess, lens glass seated in the
  bored front barrel (r 0.0205 in a r 0.022 bore), bogie wheels above the rail datum.
* **Fillets** respect the kernel's spine rule (corner R − fillet r > fillet r):
  every rounded-rect rim uses r < R/2.
* The kernel refused every early attempt that violated these (non-manifold pave blocks,
  spine-radius refusals, tessellation crossings) — each refusal was fixed by redesigning
  the joint, not by loosening a tolerance.

## Part inventory

* **CinemaCamera** — rounded two-slab shell, baseplate + dovetail v-rail, PL-mount flange
  + ring, rear I/O block + BNC port, side rosettes (both faces), record/menu buttons,
  top handle (posts, crossbar, grip), viewfinder tube + eyecup, lens (rear barrel,
  focus ring, iris ring, bored front barrel + bezel), round matte box with through-bore,
  separate lens glass element.
* **CameraTripod** — three splayed legs (r 15.5 mm tubes) with foot balls on pads,
  flip-lock collars, mid spreader (hub + three arms + knuckles), apex hub, 75 mm bowl
  casting + recess + clamp knob; separate fluid-head body: ball, stem, head body with
  top fillet, camera plate (two ⌀8 mm register pins + screw boss), tilt drag knob,
  pan arm with grip, bubble level.
* **CameraDolly** — filleted 0.92 × 0.64 m platform, four bogies (wheels r 60 mm on
  axles, fork plates, kingpins, hub caps), steering column + collar + T-handle with
  grips, camera post + plate + boss + two knob clamps, operator seat (riser, cushion,
  backrest, all filleted).
* **DollyTrack** — 13 filleted ties at 0.24 m pitch, two r 17 mm rails 3 m long welded
  5 mm into the ties, end plates overlapping the outer ties, drilled pin holes.

## Exhibits

`Exhibits/Images/StudioRig/` — software-rasterized STL proofs of the exact baked bodies:
`StudioRig_Camera_Iso/Front`, `StudioRig_Tripod_Iso`, `StudioRig_Dolly_Iso`,
`StudioRig_Track_Iso/Side`.
