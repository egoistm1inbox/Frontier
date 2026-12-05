# Production equipment reference notes

The imported source is `eosclient0005-crypto/Frontier-`, branch `arena/5d16e540-frontier`, commit `761055907c2fbc655f31f5a79e45f15f813a9586`. Its existing SolidArc equipment authoring code and `.solidarc` documents already include a camera, fluid-head tripod, Fresnel, several lights, modifiers, and a wheeled stand. The browser scene now includes a separate tessellated preview exported from these documents as described below.

## Reference dimensions

| Reference | Published information | Use / limitation |
| --- | --- | --- |
| [Aputure Light Dome III](https://aputure.com/en-US/products/light-dome-iii) | Built diameter 890 mm, depth 600 mm, 32-sided face, 16 support rods; Bowens mount. | Envelope and rod count for the circular modifier. The public product page is not a fully dimensioned manufacturing drawing; internal details and straight rod shape are interpretations. |
| [Manfrotto 1004BAC](https://www.manfrotto.com/global-uk/photo-master-stand-air-cushioned-1004bac/) | 1240–3660 mm height, four column diameters 35/30/25/20 mm, 22 mm legs, 16 mm top stud. | Reference for a future lightweight stand; not dimensions of the imported wheeled junior stand. The page gives inconsistent footprint claims, so no footprint is assumed here. |
| [Sachtler flowtech 75 aktiv](https://www.sachtler.com/en/product/tripod-flowtech-75-aktiv-gs/) | 75 mm bowl, two stages, 410–1580 mm height with ground spreader. | Future tripod reference; the imported fluid-head tripod uses a different, 100 mm bowl. |
| [Aputure CF10](https://aputure.com/en-US/products/cf10-fresnel-and-barn-doors-kit) | Fresnel attachment Ø298 × 121 mm, eight-leaf barn doors, 15–40° beam. | Future modifier reference; not an exact drawing of the existing HMI Fresnel. |
| [Blackmagic Studio Camera 4K Plus G2](https://www.blackmagicdesign.com/products/blackmagicstudiocamera/techspecs) | 7-inch display, Micro Four Thirds lens mount, 1/4-inch and 3/8-inch mounting points. | Future broadcast camera reference; the page does not provide a complete dimensioned chassis schematic in the retrieved text. |

## Circular modifier authoring

`CircularSoftbox` is an in-progress native SolidArc feature-tree builder in `SolidArcProductionEquipment.cpp`. Its default 890 mm aperture and 600 mm depth are parameterized in metres; the separate canopy, speedring, diffuser and support rods share an origin at the rear mount plane with optical axis along −Y and Z up. The speedring is an approximate visual interface, **not** a certified Bowens bayonet. The builder accepts aperture diameters from 0.50 to 1.50 m and depths from 0.30 to 1.00 m. These bounds are authoring guards, not manufacturer specifications.

The manufacturer specifications do not define the rod curvature, cloth thickness, speedring interface geometry, or stitching. Those details cannot be represented as a faithful manufacturing model without further schematics or measurements. Photoreal materials, mechanical compatibility, strength, and real lighting behavior have not been validated by these references.

### Files and verification

- Open `Content/SolidArc/ProductionEquipment/CircularSoftbox.solidarc` in FrontierSketcher. The companion `.sketcher` is the text-only authoring document. Both contain the same 42-step feature tree; the `.solidarc` additionally contains compiled geometry and curves.
- Aperture and depth are inputs to `ConstructCircularSoftboxDocument`; the existing feature steps can be edited in Sketcher. They are not yet exposed as a single linked size control in the Sketcher UI.
- A focused CPU build regenerated the default document and a 720 × 480 mm variant, checked all four corners of the documented input range, and rejected a zero aperture. Each valid model reported sound B-rep bodies. The default serialized and replayed with 42 steps and 19 bodies; its compact container decoded with 1,488 vertices, 952 faces, 19 body slots and curves.
- The full native GPU equipment validation and distance-field audit were not run. The browser scene uses approximated PBR materials and visual lights, not measured photometric data or photographic-quality materials.

## Additional modular documents

The following new documents are stored in `Content/SolidArc/ProductionEquipment/` as both a `.solidarc` container and an editable `.sketcher` feature tree. These are original, simplified interpretations using published specifications; they are not manufacturer CAD or factory-certified copies.

| Document | Reference and geometry | Interface / limitation |
| --- | --- | --- |
| `LightTripodStand` | [Manfrotto 1004BAC](https://www.manfrotto.com/global-en/photo-master-stand-air-cushioned-1004bac/): four column diameters 35/30/25/20 mm, 22 mm legs and 16 mm stud. Three legs, braces, feet and knobs are separate bodies. The model is posed at 2.22 m overall; the chosen footprint and hardware details are approximations. | Floor at Z=0. The 16 mm stud runs from Z=2.18 to Z=2.22 m. This document is a fixed pose; independent telescoping controls are not yet wired in Sketcher. |
| `LedSpotHead` | [Aputure LS 600d Pro](https://help.aputure.com/en/ls600d-pro/photometrics-and-specifications): 308 mm head length and approximately 150 mm diameter. Model includes housing, slots, optic, yoke, knobs and stand socket. | Socket opening at local origin, optic along −Y, modifier datum at `(0, −0.154, 0.320)` m. Place its origin at the stand stud base `(0,0,2.18)` m. The interface is a visual 16 mm fit, not a validated physical connection. |
| `RectangularSoftbox` | [Aputure Light Box 60×90](https://help.aputure.com/en/modifiers/light-box-60x90): 900 × 600 mm opening, 530 mm depth and four support rods. | Rear speedring datum at origin, aperture facing −Y. Translate its origin to the LED head's modifier datum. The ring is an approximation, **not** a certified Bowens mount. |
| `BroadcastCamera` | [Blackmagic Studio Camera 4K Plus G2](https://www.blackmagicdesign.com/products/blackmagicstudiocamera/techspecs): 7-inch 16:10 display and 1/4- / 3/8-inch mounting points. Includes lens, side grips, hood, controls and plate. | Camera base at Z=0, lens faces −Y. Chassis, lens and mounting-plate dimensions are estimates because the retrieved source did not supply a complete dimensioned drawing; compatibility with the existing tripod is not mechanically verified. |

All new pieces have independent named bodies and editable CAD feature steps. Only the circular softbox's aperture and depth are exposed through a dimensioned C++ constructor; the other new pieces are currently fixed CAD poses, not fully rigged mechanisms or UI-linked configurations. `ProductionEquipmentCpuValidation` checks the five new feature trees, file replay, sound-body summaries, decoded runtime geometry, curves, and a resized circular modifier. The focused CPU run passed for all five. It does not prove physical fit, lighting output, material realism, or assembly collision clearance.


## MegaPlant preview

Open `MegaPlant.html` in a WebGL 2 browser. Choose **Equipment → Studio equipment**, or the `CAD-01` hotspot, then use the individual prop buttons for close views. Two cameras on tripods, two LED heads with rectangular and circular modifiers on stands, and an existing wheeled Fresnel rig are placed in the production hall. The control toggles the three visual spotlights. Components are independently positioned meshes, not an interactive CAD assembly or a mechanically validated fit. Tessellation and simplified materials are not photorealistic. Visual review revealed missing stretches of slender tubular faces in the stored CAD runtime mesh; the browser substitutes preview-only cylinders for the fluid tripod legs and light stand column/legs/braces using the authored sketch datums. The CAD source is unchanged. Further tessellator and geometry refinement is needed.

`ProductionEquipmentPreviewExport` reads nine `.solidarc` runtime meshes and body appearance assignments to generate `Experimental/MegaPlant/ProductionEquipmentData.js`. Build it with `cmake --build Build/Editor --target ProductionEquipmentPreviewExport`, run `Build/Editor/ProductionEquipmentPreviewExport` from any working directory to regenerate, or append `--check` to detect stale generated data. Then run `python3 Automation/BuildMegaPlant.py` to regenerate the fully offline HTML. The preview maps SolidArc matcap names to approximate Three.js physical materials and substitutes the documented slender tubes; it does not export the Sketcher material renderer, feature tree or constraints. Use the original files to edit the CAD.

`Automation/ValidateMegaPlant.mjs` passed 80 checks covering the visible meshes, five focus controls, lighting toggles and existing factory navigation in Chromium WebGL 2 (SwiftShader). The native `ProductionEquipmentCpuValidation` CTest passed, and the built exporter passed `--check`. A browser capture is at `Exhibits/Images/MegaPlant/StudioEquipment.png`. This is a browser rendering test, not a native GPU validation or a physical lighting simulation.
