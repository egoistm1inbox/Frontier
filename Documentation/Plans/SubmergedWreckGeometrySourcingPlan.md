# Level 1 — Submerged Wreck Geometry Sourcing Plan

> **TL;DR**: The most realistic wrecks available are **real photogrammetry scans of actual shipwrecks**. Divers or ROVs captured them, and they are published on Sketchfab. A few allow commercial use with credit (`CC BY`); many allow non-commercial use only (`NC`). For modern steel ships, combine one free `CC BY` drone scan with paid game-ready wrecks from TurboSquid, CGTrader, or Fab. Dress the seabed with Quixel Megascans. Megascans became free on Fab on `2026-11-05`.
> **Blocker**: This sandbox can reach only GitHub, npm, and PyPI. Sketchfab, Fab, TurboSquid, and CGTrader downloads are blocked. GitHub release files are blocked too. **You download the files; I process and import them.**

---

## 1. Decision Table — Pick by License First

| ⭐ | Need | Best Source | License | Commercial Game? |
| :---: | :--- | :--- | :--- | :---: |
| ⭐ | Ultra-real **old steamer / freighter wreck** (hero piece) | 3DShipwrecks — *Clifton* scan | `CC BY` | 🟢 credit required |
| ⭐ | Ultra-real **modern rusted cargo ship** | Metazeon — *Stranded cargo ship* drone scan | `CC BY` | 🟢 credit required |
| | Old **wooden** wrecks (sailing era) | Finnish Maritime Archaeological Society, Indiana University, BOEM scans | `BY-SA` / `BY-NC*` | 🔴 mostly NC |
| | Clean **game-ready** modern wreck (UVs, PBR, LOD-friendly) | TurboSquid / CGTrader / Fab paid listings | Royalty-free standard | 🟢 no redistribution |
| ⭐ | **Seabed dressing** (rocks, seaweed, shells, sand) | Quixel Megascans on Fab (now free) | Fab Standard | 🟢 no redistribution |

🔴 **Public repository warning**: `egoistm1inbox/Frontier` is **public**. Paid files, Fab files, `NC` files, and `ND` files must never be committed. Raw downloads go in the git-ignored `Content/ExternalLicensed/` folder (see §5).

---

## 2. Old Ships — Real Photogrammetry Wrecks (Sketchfab)

| Wreck | Era / Type | Mesh | License | Link |
| :--- | :--- | ---: | :--- | :--- |
| ***Clifton*** — whaleback steamer, Lake Huron, 165 ft | Built 1892, sank 1924 | 10 M tris | 🟢 `CC BY` | [sketchfab.com/3d-models/clifton-7b88…](https://sketchfab.com/3d-models/clifton-7b881173e06140b48992e4e59f1150b9) |
| **3DShipwrecks library** (~313 Great Lakes wrecks) | 1800s–1900s schooners, steamers, freighters | varies | Mostly `CC BY-ND` — **check each model** | [Lake Michigan collection](https://sketchfab.com/kenmerryman/collections/lake-michigan-shipwrecks-ba1f1caf5f7344aeaa4a792ac1c8d169) · [license terms](https://3dshipwrecks.org/using-our-models/) |
| **Uunihylky – Varmbådan** (Finland) | Wooden wreck | 10 M tris | 🟢 `CC BY-SA` (share-alike) | [link](https://sketchfab.com/3d-models/shipwreck-uunihylky-varmbadan-kirkkonummi-9e3320db5a2c45faa24f414b68799421) |
| **Aarholma** (Hamina, Finland) | Wooden wreck | 8.2 M tris | 🔴 `CC BY-NC-SA` | [link](https://sketchfab.com/3d-models/shipwreck-aarholma-hamina-e90ce83ed07b483696336b60082458d9) |
| ***Quedagh Merchant*** (Captain Kidd) | 1699 merchant ship, coral reef | 2 M tris | 🔴 `CC BY-NC` | [link](https://sketchfab.com/3d-models/quedagh-merchant-shipwreck-may-2017-59ccb09967d645678f0c4a52804cae5f) |
| ***City of Washington*** (Florida Keys) | 1887 steamer, sank 1917 | 2 M tris | 🔴 `CC BY-NC` | [link](https://sketchfab.com/3d-models/city-of-washington-shipwreck-586770e41f8d48a9895ba7f966933dc8) |
| **BOEM 19th-Century Wreck "15377"** (deep sea, ROV) | 1800s cargo vessel | 8.6 M tris | 🔴 `CC BY-NC-ND` | [link](https://sketchfab.com/3d-models/19th-century-shipwreck-15377-high-resolution-350fcfdfbcf54773bd216b99c0f60e91) |
| ***SS Thistlegorm*** (Red Sea, WWII) | 1941 freighter | 3.2 M tris | 🔴 All rights reserved — **view only** | [link](https://sketchfab.com/3d-models/ss-thistlegorm-wreck-d4e49cce7d53470b8afead0b94313817) |

`ND` (No Derivatives) risk: a game needs decimated, retextured versions of each scan. That likely counts as a derivative. For anything `ND`, email the owner first; 3DShipwrecks lists `info@glsps.org` for license requests.

---

## 3. Modern Ships — Steel Wrecks

| Source | What You Get | License / Price | Link |
| :--- | :--- | :--- | :--- |
| ⭐ **Metazeon — Stranded cargo ship** | Real drone photogrammetry of a giant rusty cargo ship, 949 k tris (`2026-04`) | 🟢 `CC BY`, free | [link](https://sketchfab.com/3d-models/stranded-cargo-ship-giant-vessel-rusty-ship-a5d1ee2ffadf4803b62e32b1e7096390) |
| **TurboSquid — Shipwreck** (3d_molier) | Rusted metal wreck, 69.9 k polys, `8192²` PBR textures, OBJ/FBX/Blender | `$139` standard license | [link](https://www.turbosquid.com/3d-models/3d-shipwreck-ship-wreck-model-1407020) |
| **TurboSquid — Rusty Ship Wreck** (3d_molier) | Sunken metal ship, same polycount, `8192²` PBR | Price not checked | [link](https://www.turbosquid.com/3d-models/3d-rusty-ship-wreck-1408352) |
| **CGTrader — Old Ship Wreck** (xantier) | Rusted sunken ship with moss; 4K PBR; **glTF included** (52.8 MB) | Royalty-free; price not checked | [link](https://www.cgtrader.com/3d-models/vehicle/other/old-ship-wreck) |
| **CGTrader — Underwater Sunken Ship Environment** (Leartes) | 200 meshes, LODs, collision, 4K textures | Unity package (3.54 GB): extract the FBX files | [link](https://www.cgtrader.com/3d-models/exterior/other/underwater-sunken-ship-environment-8130cb40-c562-43f1-8963-1db532c16e9c) |
| **Fab — Ships Graveyard** | Several rusted ships, boats, and a small seaside area | Fab license | [link](https://www.fab.com/listings/a83c2a61-9552-423f-a630-d9844775d677) |

Note: the Metazeon ship is **stranded on a beach, not underwater**. To make it a sunken wreck, it needs a submerged pass: sediment burial, biofouling and rust material layers, hull breaches using `FractureWorkspace`, and a tilted resting pose.

---

## 4. Seabed Environment Dressing

| Source | Use | Note |
| :--- | :--- | :--- |
| **Quixel Megascans on Fab** | Ocean collection: seaweed, eelgrass, shells, rocks, sand surfaces | The full library became free on `2026-11-05` ([Quixel news](https://quixel.com/news/update-megascans-are-going-free-again)). Fab Standard License: commercial use allowed, **no standalone redistribution**, so never commit the files. |
| Poly Haven / ambientCG | CC0 rock and sand surfaces | Redistributable; safe to commit |

Rejected for hero use: `Aruvaro-Chulvi/OfflinedSea3DModels` on GitHub. It offers `CC BY 4.0` glTF wrecks, but each ship is only `0.4–3 MB`, so they are blockout quality at most. Its release files are also unreachable from this sandbox.

---

## 5. Pipeline Once Files Are Downloaded

| Step | Action | Owner |
| :---: | :--- | :--- |
| 1 | Download **glTF / `.glb`** (preferred) or **`.obj`**. On Sketchfab, choose *Download → glTF* | You |
| 2 | Put the files in `Content/ExternalLicensed/<WreckName>/` (git-ignored), or upload them to this chat | You |
| 3 | Inspect triangle count, texture sizes, and scale; record each license in `Content/ExternalLicensed/LICENSES.md` (also git-ignored) | Agent |
| 4 | Decimate the 2–10 M tri scans to game budgets with LODs; bake normal maps from the full-detail scan | Agent |
| 5 | Import through `GeometryInterchange::ImportGltf2BinaryBytes` / `ImportWavefrontObjText` | Agent |
| 6 | Build the Level 1 layout: seabed terrain, wreck placement, underwater fog and caustics, light falloff with depth | Agent |
| 7 | Add only `CC BY` / `CC BY-SA` / CC0 derivatives to git, with credits | Agent |

Photogrammetry caveat: diver-strobe lighting is **baked into the scan textures**. Sketchfab uploads are often texture-reduced ("Model and texture resolution reduced for upload"). For maximum quality, ask the scan owners for full-resolution source files.

---

## 6. Open Questions

| # | Question | Why It Matters |
| :---: | :--- | :--- |
| 1 | Is the game **commercial**? | If yes, every `NC` scan is excluded |
| 2 | Is there a budget for paid wrecks (`~$50–$150` each)? | Clean game-ready topology vs. free scans that need cleanup |
| 3 | Which ship types? (e.g. 1700s galleon, 1900s steamer, WWII freighter, modern container ship, warship) | Narrows the search |
