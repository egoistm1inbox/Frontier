# Mech Hyena: modelling spec & hand-off contract

You model it, I animate it. This spec explains how to build the hyena so it drops straight into the animation pipeline (WebGL viewer now, custom C++/OpenGL later) with no re-rigging.

**Workflow**
1. Open the schematic at `http://localhost:5173/models/hyena/`. Orbit it, use the Front/Right/Top/Back views, try **Range test**, and click parts to see their pivots.
2. In Blender, use **File → Import → glTF 2.0** to import `hyena_blockout.glb`. This is the real 3D schematic: correct proportions, every moving part as its own object, and every pivot in place.
3. Model each part over its blockout piece. You can use the concept art for the style.
   - Keep the hierarchy, the object names and the origins exactly as they are.
   - Delete the blockout mesh once your mesh replaces it.
4. Export with the settings in §6, then send me the `.glb`. Either drop it in `models/hyena/incoming/` or upload it in chat. Any texture folders go with it.
5. I write the animations (§8) against the joint names.

Optional: §7 covers the scale-exact reference images if you prefer modelling on image planes.

---

## 1. Units, axes, scale

| | Blender | glTF / engine |
|---|---|---|
| Units | metres (Unit Scale 1.0) | metres |
| Up | +Z | +Y |
| Hyena faces | **−Y** (toward you in Front view, Numpad 1) | +Z |
| Hyena's LEFT side | **+X** | +X |

- **Size:** overall length 3.23 m nose to tail tip. Height is 1.62 m at the withers, 1.44 m at the hip and 2.04 m at the fin tips. Width is 0.71 m. You can change the size, but keep the proportions and scale it uniformly.
- **Modelling pose:** model in the neutral standing pose of the blockout: legs straight under the body, head forward, mouth closed and tail relaxed.
  - Do not model the crouch from the concept art. The schematic's **Concept crouch** button shows that pose being reached by rotating joints.
- **Side naming:** `_L` is the hyena's own left (+X). `_R` is its right (−X).

## 2. Hierarchy & pivots (the important part)

This is a hard-surface robot, so there is no skin weighting. Every moving part is a rigid object that rides its joint.

- **Joint objects:** keep the joint objects exactly as named. They come in as empties, for example `head`, `front_fore_L`, `tail_03`.
  - Each empty is the pivot. Its location must stay where the blockout puts it, and its **rotation must be 0,0,0 and scale 1,1,1**.
- **Mesh objects:** parent your meshes under the joint they move with.
  - Use as many objects per joint as you like, named `M_<anything>`.
  - Parent with plain Object parenting (`Ctrl+P → Object`). Apply scale on the meshes before parenting.
- **No negative scale:** mirrored parts must have their mirror applied, so no object has negative scale.
- **Joint clearance:** joints need clearance for their rotation range (see the table in §9 and the **Range test** button).
  - Use ball/socket or clevis shapes that hide the gap at every angle.
  - Nothing should intersect a neighbour anywhere across the range.
- **Fixed parts:** they go under the nearest joint. For example, the hip drums are fixed to `pelvis`, while the thigh swings inside them.
- **Adding sub-parts:** you may add extra mechanical sub-parts (pistons, cables, small flaps) as children of an existing joint.
  - If you want something to move on its own, such as an extra ear flap or a second fin row, add a new empty child and tell me its name and intended motion. I'll animate it too.

**Armature alternative:** if you prefer an armature, that's fine.
- The bones must use exactly the joint names below, with heads at the same pivot positions.
- Each mesh must be parented to a single bone (`Ctrl+P → Bone`) or weighted 100 % to one bone.
- Don't mix the two methods in one file.

## 3. Design guide (from the concept sheet)

- **Face (scooter tail-light motif):** the design is lifted from the scooter rear in the corner of the sheet.
  - A **red V band** across the forehead and brow is the tail light (`glow_red`).
  - The **cyan eye lenses** are the clear turn indicators (`glow_cyan`).
  - Add a brown brow mask with a V visor, cheek guards, a long snout, a dark nose and a separate `jaw` with steel teeth top and bottom.
  - Tall pointed **ears** sit on their own joints.
- **Dorsal fins:** these are the brown scythe blades along the neck and back. They are small at the head, biggest over the shoulders and small again at the rump.
  - The concept stacks them in overlapping left/right layers and cuts triangular holes in the big ones. Model that freely, as long as each `fin_0N` group keeps its pivot at the blade root.
  - The fins rotate to "raise hackles" on bark and snarl.
- **Chest & shoulders:** the off-white armour shell carries brown spots.
  - Cyan flank lights: two small lights plus a curved strip.
  - A big round **shoulder hub** with a red-orange lens covers each shoulder joint (it lives on `front_upper_*`).
- **Waist:** an exposed cream/tan **ribcage** of 5–6 bars, with a dark spine beam over it and a white back plate on top.
- **Hindquarters:** a white pelvis shell and large round **hip drums** with a cyan ring light and panel lines (on `pelvis`). The thigh pivots at the drum centre.
- **Legs:** digitigrade, like a dog.
  - Dark forearms and shins, with brown guards on the front of the forearms.
  - Steel joints and pistons.
  - White paws, each with **4 steel claws**.
  - The front legs are longer than the hind legs, which gives the hyena slope.
- **Tail:** a real chain of six links (`tail_01…06`) ending in a brown three-prong spike tip on `tail_06`.
- **Hidden side:** in the art the far legs are drawn black. They are the same legs, just in shadow. Model both sides identically.

## 4. Materials

Use exactly these slot names; I map them to shaders. You can author full PBR textures inside them (Base Color, Metallic/Roughness, Normal, Emission). Do the brown spots in the `armor_white` base-colour texture or as decals.

<!-- MATERIALS -->
| Material slot (exact name) | Base colour | Notes |
|---|---|---|
| `armor_white` | #e6e0d6 | Off-white painted armour with brown hyena spots (texture or decals), satin |
| `armor_brown` | #8c5c40 | Brown painted armour: dorsal fins, ears, brow mask, forearm guards |
| `frame_dark` | #3d302b | Dark brown/graphite structural frame: limbs, jaw, spine |
| `rib_tan` | #e3c48c | Cream/tan exposed ribcage bars |
| `steel` | #9ea6b0 | Bare machined steel: joints, pistons, claws, teeth |
| `glow_cyan` | #5ef0ff | Emissive cyan: eye lenses (scooter indicators), flank strips, hip-drum ring |
| `glow_red` | #ff3b33 | Emissive red: forehead V band (scooter tail-light), shoulder-hub lens |
<!-- /MATERIALS -->

Textures: 2K per atlas is plenty (4K max for the body). PNG or JPG, embedded in the `.glb` (or alongside as `.gltf` + textures). For emissive slots, set an Emission colour and strength so they glow.

## 5. Budget & topology

- Target is **60k–150k triangles** for the whole hyena. Hard-surface bevels are welcome; use weighted normals or a bevel modifier and apply it on export.
- Use real separate parts, not booleans that leave n-gons in the shading.
- Triangulation is done on export, so quads are fine.
- Everything must be UV-unwrapped, with no overlapping UVs except deliberate mirrored halves.
- Keep normals outward. Recalculate them (`Shift+N`) after mirroring.

## 6. Export (Blender → glTF 2.0)

**File → Export → glTF 2.0 (.glb)** with these settings:

- **Format:** glTF Binary (`.glb`).
- **Include:** the visible hyena objects only, including the joint empties. Select the whole hierarchy if you use *Selected Objects*.
- **Transform:** **+Y Up ✓**. Leave the joints' transforms as they are; scale must already be applied on the meshes.
- **Data → Mesh:** Apply Modifiers ✓, UVs ✓, Normals ✓, Tangents ✓.
- **Data → Material:** Export. Images: Automatic.
- **Compression:** **off**. Do not use Draco or meshopt.
- **Animation:** off. I'll add the animations myself.

Quick self-check: re-import your `.glb` into an empty scene. The hyena should face −Y, stand on Z = 0, and every joint empty should show rotation 0 and its blockout location.

## 7. Reference images (optional)

`sheets/ref_front.png`, `ref_right.png`, `ref_top.png` and `ref_back.png` are 2048 × 2048 and scale-exact. Each image is **4.00 m wide**, with a 0.1 m grid and a ground line.

For each image, switch to its view, then use **Add → Image → Reference** (it aligns to the view) and set these properties:

| Image | View | Size | Location (X, Y, Z) |
|---|---|---|---|
| `ref_front.png` | Numpad 1 | 4.0 m | (0, 3, 1.0) |
| `ref_right.png` | Numpad 3 | 4.0 m | (−3, −0.2, 1.0) |
| `ref_top.png` | Numpad 7 | 4.0 m | (0, −0.2, −0.5) |
| `ref_back.png` | Ctrl + Numpad 1 | 4.0 m | (0, −3, 1.0) |

Image centres in Blender coordinates are: front/back X 0, Z 1.0; right Y −0.2, Z 1.0; top X 0, Y −0.2. With those locations, the images line up with the imported blockout.

The sheets `sheet_ortho.png`, `sheet_rig.png` and `sheet_parts.png` are the readable blueprints: dimensions, pivots and the exploded part groups.

## 8. What I'll animate once you send it

Rotation-only animation on the joints, in the WebGL viewer and exportable for the C++ engine:

- **Locomotion:** idle (breathing, ear flicks, tail sway), walk, trot, and the hyena's sloping lope/gallop.
- **Hunting:** stalk/crouch (the concept pose), sniff and turn-in-place.
- **Actions:**
  - Bite/snap (jaw and neck lunge).
  - Bark (fins raise, jaw).
  - Hyena "laugh" (head bob, jaw chatter, fin ripple).
  - Snarl and howl.
  - Idle look-around.
- **Secondary motion:** the tail chain follows the body, ears react, and fins ripple on bark.

## 9. Joint table (exact names)

Rotation ranges are about the joint's local axes in glTF space: X is pitch (+X tips the forward axis down, for example jaw open or a leg swinging back), Y is yaw and Z is roll. They are also stored in each node's `extras` in the blockout `.glb`.

<!-- JOINTS -->
| Joint (exact name) | Parent | Pivot, Blender (X, Y, Z) | Pivot, glTF (X, Y, Z) | Rotation range | Notes |
|---|---|---|---|---|---|
| `root` | — | (0.000, 0.000, 0.000) | (0.000, 0.000, 0.000) | — | Ground origin between the four paws. No geometry. |
| `body` | `root` | (0.000, 0.000, 1.180) | (0.000, 1.180, 0.000) | X -12…12°, Y -10…10°, Z -10…10° | Centre of gravity. Ribcage, spine beam, back plate. |
| `pelvis` | `body` | (0.000, 0.450, 1.170) | (0.000, 1.170, -0.450) | X -20…15°, Y -15…15°, Z -10…10° | Hindquarters: pelvis shell, hip drums. |
| `chest` | `body` | (0.000, -0.280, 1.240) | (0.000, 1.240, 0.280) | X -15…20°, Y -15…15°, Z -10…10° | Shoulder mass: chest shell, brisket, flank lights. |
| `neck_01` | `chest` | (0.000, -0.740, 1.400) | (0.000, 1.400, 0.740) | X -25…30°, Y -25…25°, Z -10…10° |  |
| `neck_02` | `neck_01` | (0.000, -0.940, 1.420) | (0.000, 1.420, 0.940) | X -25…30°, Y -25…25°, Z -10…10° |  |
| `head` | `neck_02` | (0.000, -1.120, 1.420) | (0.000, 1.420, 1.120) | X -35…35°, Y -35…35°, Z -20…20° | Skull pivot (occipital). Helmet, snout, eyes, V band, upper teeth. |
| `jaw` | `head` | (0.000, -1.220, 1.310) | (0.000, 1.310, 1.220) | X 0…42° | Hinge axis = X. +X rotation opens the mouth. |
| `ear_L` | `head` | (0.110, -1.200, 1.580) | (0.110, 1.580, 1.200) | X -40…15°, Z -25…25° | Swivel at the ear root. |
| `ear_R` | `head` | (-0.110, -1.200, 1.580) | (-0.110, 1.580, 1.200) | X -40…15°, Z -25…25° | Swivel at the ear root. |
| `scapula_L` | `chest` | (0.240, -0.500, 1.500) | (0.240, 1.500, 0.500) | X -25…25°, Z -8…8° | Top of the shoulder blade; the blade swings fore/aft. |
| `front_upper_L` | `scapula_L` | (0.270, -0.620, 1.120) | (0.270, 1.120, 0.620) | X -60…50°, Z -15…25° | Shoulder joint (under the round shoulder hub). |
| `front_fore_L` | `front_upper_L` | (0.260, -0.440, 0.800) | (0.260, 0.800, 0.440) | X -10…110° | Elbow. |
| `front_meta_L` | `front_fore_L` | (0.250, -0.540, 0.270) | (0.250, 0.270, 0.540) | X -90…20° | Wrist (carpus). |
| `front_paw_L` | `front_meta_L` | (0.250, -0.640, 0.080) | (0.250, 0.080, 0.640) | X -40…60° | Toe joint; paw + claws. |
| `hind_thigh_L` | `pelvis` | (0.220, 0.720, 1.070) | (0.220, 1.070, -0.720) | X -60…45°, Z -12…20° | Hip joint (centre of the hip drum). |
| `hind_shin_L` | `hind_thigh_L` | (0.230, 0.500, 0.680) | (0.230, 0.680, -0.500) | X -110…10° | Knee (stifle). |
| `hind_meta_L` | `hind_shin_L` | (0.220, 0.860, 0.350) | (0.220, 0.350, -0.860) | X -10…110° | Hock. |
| `hind_paw_L` | `hind_meta_L` | (0.220, 0.800, 0.080) | (0.220, 0.080, -0.800) | X -40…60° | Toe joint; paw + claws. |
| `scapula_R` | `chest` | (-0.240, -0.500, 1.500) | (-0.240, 1.500, 0.500) | X -25…25°, Z -8…8° | Top of the shoulder blade; the blade swings fore/aft. |
| `front_upper_R` | `scapula_R` | (-0.270, -0.620, 1.120) | (-0.270, 1.120, 0.620) | X -60…50°, Z -15…25° | Shoulder joint (under the round shoulder hub). |
| `front_fore_R` | `front_upper_R` | (-0.260, -0.440, 0.800) | (-0.260, 0.800, 0.440) | X -10…110° | Elbow. |
| `front_meta_R` | `front_fore_R` | (-0.250, -0.540, 0.270) | (-0.250, 0.270, 0.540) | X -90…20° | Wrist (carpus). |
| `front_paw_R` | `front_meta_R` | (-0.250, -0.640, 0.080) | (-0.250, 0.080, 0.640) | X -40…60° | Toe joint; paw + claws. |
| `hind_thigh_R` | `pelvis` | (-0.220, 0.720, 1.070) | (-0.220, 1.070, -0.720) | X -60…45°, Z -12…20° | Hip joint (centre of the hip drum). |
| `hind_shin_R` | `hind_thigh_R` | (-0.230, 0.500, 0.680) | (-0.230, 0.680, -0.500) | X -110…10° | Knee (stifle). |
| `hind_meta_R` | `hind_shin_R` | (-0.220, 0.860, 0.350) | (-0.220, 0.350, -0.860) | X -10…110° | Hock. |
| `hind_paw_R` | `hind_meta_R` | (-0.220, 0.800, 0.080) | (-0.220, 0.080, -0.800) | X -40…60° | Toe joint; paw + claws. |
| `tail_01` | `pelvis` | (0.000, 1.020, 1.120) | (0.000, 1.120, -1.020) | X -35…35°, Y -35…35° | Tail root on the pelvis. Links are a real chain. |
| `tail_02` | `tail_01` | (0.000, 1.096, 1.047) | (0.000, 1.047, -1.096) | X -35…35°, Y -35…35° |  |
| `tail_03` | `tail_02` | (0.000, 1.163, 0.967) | (0.000, 0.967, -1.163) | X -35…35°, Y -35…35° |  |
| `tail_04` | `tail_03` | (0.000, 1.222, 0.880) | (0.000, 0.880, -1.222) | X -35…35°, Y -35…35° |  |
| `tail_05` | `tail_04` | (0.000, 1.271, 0.787) | (0.000, 0.787, -1.271) | X -35…35°, Y -35…35° |  |
| `tail_06` | `tail_05` | (0.000, 1.310, 0.690) | (0.000, 0.690, -1.310) | X -35…35°, Y -35…35° | Last link + 3-prong spike tip. |
| `fin_01` | `neck_02` | (0.000, -1.040, 1.531) | (0.000, 1.531, 1.040) | X -15…35° | Dorsal blade. +X rotation = hackles raise (fins tip forward/up). |
| `fin_02` | `neck_01` | (0.000, -0.860, 1.546) | (0.000, 1.546, 0.860) | X -15…35° |  |
| `fin_03` | `chest` | (0.000, -0.640, 1.579) | (0.000, 1.579, 0.640) | X -15…35° |  |
| `fin_04` | `chest` | (0.000, -0.420, 1.582) | (0.000, 1.582, 0.420) | X -15…35° |  |
| `fin_05` | `chest` | (0.000, -0.180, 1.530) | (0.000, 1.530, 0.180) | X -15…35° |  |
| `fin_06` | `body` | (0.000, 0.080, 1.478) | (0.000, 1.478, -0.080) | X -15…35° |  |
| `fin_07` | `pelvis` | (0.000, 0.360, 1.434) | (0.000, 1.434, -0.360) | X -15…35° |  |
| `fin_08` | `pelvis` | (0.000, 0.620, 1.396) | (0.000, 1.396, -0.620) | X -15…35° |  |
<!-- /JOINTS -->

## 10. Blockout parts per joint

These are the names of the placeholder meshes in `hyena_blockout.glb`. Your own mesh names under each joint are free, as long as they start with `M_`.

<!-- PARTS -->
| Joint | Parts (blockout names) | Material slots |
|---|---|---|
| `body` | `M_spine_beam`, `M_back_plate`, `M_belly_frame`, `M_ribcage` | `frame_dark`, `armor_white`, `rib_tan` |
| `pelvis` | `M_pelvis_shell`, `M_hip_drums`, `M_hip_drum_rings`, `M_tail_mount` | `armor_white`, `glow_cyan`, `frame_dark` |
| `chest` | `M_chest_shell`, `M_brisket`, `M_flank_lights` | `armor_white`, `glow_cyan` |
| `neck_01` | `M_neck_plate_01`, `M_neck_collar_01` | `armor_white`, `frame_dark` |
| `neck_02` | `M_neck_plate_02` | `armor_white` |
| `head` | `M_helmet`, `M_snout`, `M_nose`, `M_brow_mask`, `M_cheek_guards`, `M_eyes`, `M_v_band`, `M_teeth_upper` | `armor_white`, `frame_dark`, `armor_brown`, `glow_cyan`, `glow_red`, `steel` |
| `jaw` | `M_jaw`, `M_teeth_lower` | `frame_dark`, `steel` |
| `ear_L` | `M_ear_L`, `M_ear_inner_L` | `armor_brown`, `armor_white` |
| `ear_R` | `M_ear_R`, `M_ear_inner_R` | `armor_brown`, `armor_white` |
| `scapula_L` | `M_scapula_plate_L` | `armor_white` |
| `front_upper_L` | `M_shoulder_hub_L`, `M_shoulder_lens_L`, `M_upper_arm_L` | `armor_white`, `glow_red`, `frame_dark` |
| `front_fore_L` | `M_elbow_L`, `M_forearm_L`, `M_forearm_guard_L` | `steel`, `frame_dark`, `armor_brown` |
| `front_meta_L` | `M_wrist_L`, `M_front_meta_L` | `steel`, `frame_dark` |
| `front_paw_L` | `M_front_paw_L`, `M_front_claws_L` | `armor_white`, `steel` |
| `hind_thigh_L` | `M_thigh_L` | `armor_white` |
| `hind_shin_L` | `M_knee_L`, `M_shin_L`, `M_shin_piston_L` | `steel`, `frame_dark` |
| `hind_meta_L` | `M_hock_L`, `M_hind_meta_L` | `steel`, `frame_dark` |
| `hind_paw_L` | `M_hind_paw_L`, `M_hind_claws_L` | `armor_white`, `steel` |
| `scapula_R` | `M_scapula_plate_R` | `armor_white` |
| `front_upper_R` | `M_shoulder_hub_R`, `M_shoulder_lens_R`, `M_upper_arm_R` | `armor_white`, `glow_red`, `frame_dark` |
| `front_fore_R` | `M_elbow_R`, `M_forearm_R`, `M_forearm_guard_R` | `steel`, `frame_dark`, `armor_brown` |
| `front_meta_R` | `M_wrist_R`, `M_front_meta_R` | `steel`, `frame_dark` |
| `front_paw_R` | `M_front_paw_R`, `M_front_claws_R` | `armor_white`, `steel` |
| `hind_thigh_R` | `M_thigh_R` | `armor_white` |
| `hind_shin_R` | `M_knee_R`, `M_shin_R`, `M_shin_piston_R` | `steel`, `frame_dark` |
| `hind_meta_R` | `M_hock_R`, `M_hind_meta_R` | `steel`, `frame_dark` |
| `hind_paw_R` | `M_hind_paw_R`, `M_hind_claws_R` | `armor_white`, `steel` |
| `tail_01` | `M_tail_01_link` | `steel` |
| `tail_02` | `M_tail_02_link` | `steel` |
| `tail_03` | `M_tail_03_link` | `steel` |
| `tail_04` | `M_tail_04_link` | `steel` |
| `tail_05` | `M_tail_05_link` | `steel` |
| `tail_06` | `M_tail_06_link`, `M_tail_spikes` | `steel`, `armor_brown` |
| `fin_01` | `M_fin_01` | `armor_brown` |
| `fin_02` | `M_fin_02` | `armor_brown` |
| `fin_03` | `M_fin_03` | `armor_brown` |
| `fin_04` | `M_fin_04` | `armor_brown` |
| `fin_05` | `M_fin_05` | `armor_brown` |
| `fin_06` | `M_fin_06` | `armor_brown` |
| `fin_07` | `M_fin_07` | `armor_brown` |
| `fin_08` | `M_fin_08` | `armor_brown` |
<!-- /PARTS -->

## 11. Return checklist

- [ ] All joint empties are present with their exact names, locations unchanged, rotation 0 and scale 1.
- [ ] Every mesh is parented under the correct joint, with scale applied and no negative scale.
- [ ] Nothing intersects across the rotation ranges (check against the schematic's **Range test**).
- [ ] Only the 7 material slot names are used. Textures are embedded, and emissive slots glow.
- [ ] Exported as `.glb` with +Y Up, modifiers applied, no compression and no animation.
- [ ] The model re-imports facing −Y and standing on Z = 0.
- [ ] Any extra movable parts are listed with their joint names and the intended motion.

*Generated with `node models/hyena/export.mjs`, which rebuilds `hyena_blockout.glb` and the tables above from `rig.js`.*
