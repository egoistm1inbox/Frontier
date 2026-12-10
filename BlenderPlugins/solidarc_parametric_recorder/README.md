# SolidArc Parametric CAD Recorder — Blender 5.3 Extension

Records **every confirmed modeling, modifier, and plugin operation** you perform in **Blender 5.3** into lightweight symbolic RAM records (`~300–600 B/op`, **not** an undo stack and **zero** per-frame or mesh-dump bloat) and automatically writes a native parametric **`.solidarc` CAD feature tree** in **the exact same folder as your `.blend` file** whenever you save (`Ctrl+S`), immediately releasing RAM afterwards.

---

## Install in Blender 5.3

1. Open **Blender 5.3**.
2. Go to **Edit → Preferences → Get Extensions** *(or **Add-ons**)* → click the top-right **`⌄` menu → Install from Disk…**
3. Select **`solidarc_parametric_recorder_v1.0.0_blender53.zip`** and enable **SolidArc Parametric CAD Recorder**.
4. Open the 3D Viewport sidebar (**`N` → `SolidArc CAD`**) to inspect queued RAM operations or saved status.

---

## Core Design Guarantees

1. **Target CAD = SolidArc (`egoistm1inbox/Frontier`, `Format = 'Sketcher'`, `FormatVersion = 1`)**:
   - Emits exact SolidArc `Parameters`, right-handed `Sketch` planes, `Extrude`, `Revolve`, `Loft`, `Pipe`, `Blend` (`Shape = 0` **Fillet** when `segments >= 2`; `Shape = 1` **Chamfer** when `segments == 1`), `FaceOperation` (`Inset`, `Offset`, `Extrude`, `Thicken`, `Hollow`, `Tweak`, `Rotate`, `Scale`), `Combine` (`Union`, `Difference`, `Intersection`), `Duplicate` / `Transform`, `EdgeGroups`, and live `Modifiers`.
2. **Confirmed Operations Only — Zero Per-Frame Overhead**:
   - Strictly gated against `window.modal_operators` and timeline playback (`is_animation_playing`), with **zero background polling timers**. Nothing runs while dragging `G` / `E` / `Ctrl+B` / Boxcutter; an entry is recorded **only once the operation is confirmed**.
3. **Stores Compact Symbolic Operations in RAM & Releases RAM on Save (`Ctrl+S`)**:
   - While modeling: **zero disk writes** and **zero vertex/face dumps** in RAM — only compact symbolic operations (e.g. `CREATE Cube`, `TRANSFORM delta=(2, 5, 4)`, `BEVEL edge0=(1, 5, 5) size=0.25 segments=5 -> SolidArc Fillet`).
   - On **`Ctrl+S` (`save_post`)**: merges with any previously saved `<blend_stem>.solidarc.history.json`, writes **`<blend_stem>.solidarc`**, **`<blend_stem>.solidarc.history.json`**, and **`<blend_stem>.solidarc.py`** in **the exact same folder as your `.blend` file**, and clears the RAM buffer (`gc.collect()`).
4. **Undo-Proof Persistent History**:
   - Pressing `Ctrl+Z` never erases actions from `.solidarc.history.json`; undone steps are flagged `active = false` for clean CAD compilation while remaining permanently logged.
5. **Captures Built-In Tools + Modifiers + Third-Party Plugins**:
   - Captures Edit/Object operators, live & applied `Modifiers` (`BOOLEAN`, `BEVEL` including `'bevel_weight_edge'`, `MIRROR`, linear & circular `ARRAY`, `SOLIDIFY`, `SCREW`, `CURVE`), and third-party modeling plugins (e.g. HardOps, Boxcutter, BoolTool, LoopTools, MeshMachine, procedural mesh add-ons).
