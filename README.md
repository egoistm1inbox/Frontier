# Frontier / Motion Lab

A browser-based creature and robot animation viewer built with Three.js.

## Run

```sh
npm install
npm start
```

Open `http://localhost:4173/` for the launcher, or `http://localhost:4173/?bison` for the American bison. The server binds to `0.0.0.0`; set `PORT` to change the default port. Run `npm test` for the motion and rig tests.

## Hippopotamus

Open `/?hippo` and choose **Drive hippo**. W/S or ↑/↓ move forward/backward; A/D or ←/→ steer or turn in place; hold Shift while moving forward to charge. Press **M** or toggle **Mouth** to open or close the mouth during Drive or the Charge demonstration. The camera remains under manual control during Drive. Planted feet are held in world space during Drive, and the bite approaches the target using whole-body movement and stepping, instead of stretching the neck. Mouth opening uses a locally blended jaw-corner weight map and a reduced cheek corrective to limit underside compression. The existing **Drive rover** mode remains separate.

The walk and charge use diagonal, near-trotting footfalls, with a short airborne phase at fast speed, following Hutchinson and Pringle's [2024 study of hippo locomotion](https://peerj.com/articles/17675/) and the [Royal Veterinary College summary](https://www.rvc.ac.uk/research/research-centres-and-facilities/structure-and-motion/news/rvc-research-discovers-hippos-ability-to-become-airborne). The study does not provide calibrated speeds or a rig-specific animation, so the procedural cycle is reference-informed rather than a measured reconstruction. The bite approach is also informed by a [documented hippo charge at a vehicle](https://petapixel.com/2023/10/05/terrifying-moment-hippo-charges-at-two-wildlife-photographers/); it is not a frame-tracked reconstruction.

## American bison

- **Idle, Walk, Trot, Gallop, Graze, Charge:** reference-informed procedural gait, weight transfer, head/ear/tail motion and hoof contact.
- **Drive:** W / ↑ forward, S / ↓ reverse, A / ← and D / → turn in place when stationary or steer while moving, Shift to gallop. Gait changes, including returning to idle, phase-align the new footfalls and cross-fade from the continuing previous motion. When Drive stops, raised hooves lower and settle before idle; turn-in-place eases in and out. The tail shells are weighted separately from the rump.
- **Viewer:** Side, Perspective, Front and Rear cameras; drag to orbit, scroll to zoom, Space to pause, and use the timeline or 0.25× / 0.5× / 1× speed control to inspect motion. The camera stays where you put it during Drive; use a view button to recenter. The Reference button opens the local Muybridge plate.

The bison geometry and its packed color, normal and ORM textures were extracted from the Google Drive Blender file [`Bison.blend`](https://drive.google.com/file/d/1rm05Up4_ktdzG1S5lxP85nwM50xwoC4-/view?usp=drivesdk). The file contained no armature or animation; a custom 28-bone rig and hand-painted anatomical skin weights are maintained locally. The front hooves, elbows and rear hocks are aligned to the mesh, and a small rest-pose correction removes the source mesh’s outward hind-leg flare. IK runs in parent space so hoof contact survives body movement. The hind pair and fore pair are staggered in a transverse gallop with two suspension windows; Drive locks planted hooves in world space and steers the head, chest and pelvis along an arc. Eight relative shoulder, haunch, hock and spine shape keys are driven by leg flex and stance loading, with matching normal deltas to avoid faceted shading. The Weights button displays the baked influence map. The browser uses a 65,000-triangle optimized mesh and does not require Drive access at runtime. The alternate Drive `Bison.zip` is COLLADA XML, with no UVs, textures, controllers or animations; it is not used. The editable paint brushes live in `bisonPaint.js`; `npm run weights:bison` bakes them to `bison.weights` for the browser.

To regenerate the browser mesh from the original Blender file (Python dependencies: `blender-asset-tracer`, `numpy`, `zstandard`; Node dependencies are installed above):

```sh
python tools/bison_asset.py /path/to/Bison.blend .arena/bison
npm run asset:bison
npm run weights:bison
# The extractor also writes color.jpg, normalgl.jpg and orm.jpg to .arena/bison.
```

Trot and fast gaits use continuous hoof velocity through contact transitions and restrained, counter-rotated head motion. The procedural animation is informed by the references below, not a frame-tracked reconstruction; the plate alone does not provide timing or calibrated joint measurements.

Animation references: [Muybridge, *Animal Locomotion*, Plate 700 (1887), Boston Public Library / Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Muybridge_Buffalo_galloping.gif) (public domain); [The Nature Institute: American Bison](https://www.natureinstitute.org/in-context-45/craig-holdrege/american-bison); [Texas Tech: *Bos bison*](https://www.depts.ttu.edu/nsrl/mammals-of-texas-online-edition/Accounts_Artiodactyla/Bos_bison.php). The embedded plate is stored as `bison-reference.jpg`.
