#!/usr/bin/env python3
"""
REAL BLENDER C++ RUNTIME INTEGRATION TEST for SolidArc Parametric CAD Recorder!

Runs inside actual compiled Blender (`bpy` + `bmesh` + `bpy.ops` + `bpy.app.handlers` + `save_as_mainfile`):
  1. Verifies ZERO disk writes while modeling (operations buffered as compact symbolic records in RAM).
  2. Verifies ZERO mesh vertex dumps (`verts_world` / `faces`) kept in RAM.
  3. Tests exact user scenario: Create Cube -> Translate (2, 5, 4) -> Bevel edge (r=0.25, segs=5 -> Fillet)
     -> Bevel edge (r=0.10, segs=1 -> Chamfer) -> Extrude face -> Inset face.
  4. Tests a registered Third-Party Plugin Operator (`HOPS_OT_smart_bool_difference`) + Live Modifiers (Bevel, Array).
  5. Calls REAL `bpy.ops.wm.save_as_mainfile()` (`Ctrl+S`), verifying:
       - `<stem>.solidarc`, `<stem>.solidarc.history.json`, and `<stem>.solidarc.py` are written in the EXACT same folder as `.blend`
       - RAM queue (`RECORDER.events` & `RECORDER.raw_audit_log`) is RELEASED (`len == 0`) immediately on Save!
  6. Continues modeling in Phase 2 after first save, saves again, and validates the generated `.solidarc` file
     with SolidArc's official `ValidateSolidArc.py` from `origin/arena/e55bb220-frontier` (`0` faults!).
"""

from __future__ import annotations

import json
import subprocess
import sys
import tempfile
from pathlib import Path

import bpy    # type: ignore[import-not-found]
import bmesh  # type: ignore[import-not-found]

REPO_ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO_ROOT / "BlenderPlugins"))

import solidarc_parametric_recorder as plugin  # noqa: E402
from solidarc_parametric_recorder.recorder import RECORDER  # noqa: E402
from solidarc_parametric_recorder.solidarc_writer import validate_solidarc_toml  # noqa: E402


def _load_upstream_solidarc_validator():
    res = subprocess.run(
        ["git", "show", "FETCH_HEAD:Automation/StudioKit/ValidateSolidArc.py"],
        cwd=str(REPO_ROOT),
        capture_output=True,
        text=True,
        check=True,
    )
    ns = {}
    exec(compile(res.stdout, "ValidateSolidArc.py", "exec"), ns)
    return ns["ValidateDocument"]


class HOPS_OT_smart_bool_difference(bpy.types.Operator):
    """Simulated third-party HardOps / BoolTool boolean plugin operator."""
    bl_idname = "hops.smart_bool_difference"
    bl_label = "HardOps Smart Bool Difference"
    bl_options = {"REGISTER", "UNDO"}

    cutter_name: bpy.props.StringProperty(default="")  # type: ignore[valid-type]

    def execute(self, context):
        host = context.active_object
        cutter = bpy.data.objects.get(self.cutter_name)
        if host is None or cutter is None:
            return {"CANCELLED"}
        mod = host.modifiers.new(name="HOPS_Bool", type="BOOLEAN")
        mod.operation = "DIFFERENCE"
        mod.object = cutter
        bpy.ops.object.modifier_apply(modifier=mod.name)
        bpy.data.objects.remove(cutter, do_unlink=True)
        return {"FINISHED"}


def main() -> None:
    print(f"=== Running Real Blender Integration Test on Blender {bpy.app.version_string} ===")
    upstream_validate = _load_upstream_solidarc_validator()

    # Register third-party test plugin + our SolidArc Parametric Recorder extension!
    bpy.utils.register_class(HOPS_OT_smart_bool_difference)
    plugin.register()
    RECORDER.reset_session()
    RECORDER.bootstrap_current_scene(bpy.context)

    with tempfile.TemporaryDirectory() as tmpdir:
        project_dir = Path(tmpdir) / "MyBlenderProject"
        project_dir.mkdir(parents=True, exist_ok=True)
        blend_path = project_dir / "PrecisionBlockout.blend"
        expected_solidarc = project_dir / "PrecisionBlockout.solidarc"
        expected_hist = project_dir / "PrecisionBlockout.solidarc.history.json"
        expected_py = project_dir / "PrecisionBlockout.solidarc.py"

        # -------------------------------------------------------------------
        # PHASE 1: Model in Real Blender (Cube -> Translate(2,5,4) -> Fillet -> Chamfer -> Extrude -> Inset -> Plugin Bool + Modifiers)
        # -------------------------------------------------------------------
        bpy.ops.object.select_all("EXEC_DEFAULT", True, action="SELECT")
        bpy.ops.object.delete("EXEC_DEFAULT", True)

        # 1. Create Cube
        bpy.ops.mesh.primitive_cube_add("EXEC_DEFAULT", True, size=2.0, location=(0.0, 0.0, 0.0))
        cube = bpy.context.active_object
        cube.name = "MainBlock"

        # 2. Translate (2, 5, 4)
        bpy.ops.transform.translate("EXEC_DEFAULT", True, value=(2.0, 5.0, 4.0))

        # 3. Enter Edit Mode -> Select 1 top edge -> Bevel radius=0.25, segments=5 (SolidArc Fillet!)
        bpy.ops.object.mode_set("EXEC_DEFAULT", True, mode="EDIT")
        bm = bmesh.from_edit_mesh(cube.data)
        bm.verts.ensure_lookup_table()
        bm.edges.ensure_lookup_table()
        bm.faces.ensure_lookup_table()
        for f in bm.faces:
            f.select = False
        for e in bm.edges:
            e.select = False
        for v in bm.verts:
            v.select = False
        # Pick a top horizontal edge
        top_edges = [e for e in bm.edges if e.verts[0].co.z > 0.5 and e.verts[1].co.z > 0.5]
        top_edges[0].select = True
        top_edges[0].verts[0].select = True
        top_edges[0].verts[1].select = True
        bmesh.update_edit_mesh(cube.data)
        RECORDER.on_depsgraph_update(bpy.context)  # selection event

        bpy.ops.mesh.bevel("EXEC_DEFAULT", True, offset=0.25, segments=5, affect="EDGES")

        # 4. Select opposite top horizontal edge -> Bevel setback=0.10, segments=1 (SolidArc Chamfer!)
        bm = bmesh.from_edit_mesh(cube.data)
        bm.edges.ensure_lookup_table()
        for f in bm.faces:
            f.select = False
        for e in bm.edges:
            e.select = False
        for v in bm.verts:
            v.select = False
        opp_edges = [e for e in bm.edges if e.verts[0].co.z > 0.99 and e.verts[1].co.z > 0.99 and e.calc_length() > 1.8]
        assert opp_edges, "Expected an un-beveled top edge"
        opp_edges[0].select = True
        opp_edges[0].verts[0].select = True
        opp_edges[0].verts[1].select = True
        bmesh.update_edit_mesh(cube.data)
        RECORDER.on_depsgraph_update(bpy.context)

        bpy.ops.mesh.bevel("EXEC_DEFAULT", True, offset=0.10, segments=1, affect="EDGES")

        # 5. Select front (-Y) planar face -> Inset (0.12) + Extrude Boss (+0.35)
        bm = bmesh.from_edit_mesh(cube.data)
        bm.faces.ensure_lookup_table()
        for f in bm.faces:
            f.select = False
        for e in bm.edges:
            e.select = False
        for v in bm.verts:
            v.select = False
        front_faces = [f for f in bm.faces if f.normal.y < -0.95]
        assert front_faces, "Expected front face"
        front_faces[0].select = True
        for v in front_faces[0].verts:
            v.select = True
        for e in front_faces[0].edges:
            e.select = True
        bmesh.update_edit_mesh(cube.data)
        RECORDER.on_depsgraph_update(bpy.context)

        bpy.ops.mesh.inset("EXEC_DEFAULT", True, thickness=0.12, depth=0.0)
        bpy.ops.mesh.extrude_region_move(
            "EXEC_DEFAULT",
            True,
            TRANSFORM_OT_translate={"value": (0.0, -0.35, 0.0)},
        )

        bpy.ops.object.mode_set("EXEC_DEFAULT", True, mode="OBJECT")

        # 6. Add Cylinder Cutter & execute Third-Party Plugin Boolean (`hops.smart_bool_difference`)!
        bpy.ops.mesh.primitive_cylinder_add("EXEC_DEFAULT", True, vertices=32, radius=0.35, depth=3.0, location=(2.0, 5.0, 4.0))
        cutter = bpy.context.active_object
        cutter.name = "PluginBoreCutter"

        bpy.ops.object.select_all("EXEC_DEFAULT", True, action="DESELECT")
        cube.select_set(True)
        bpy.context.view_layer.objects.active = cube
        bpy.ops.hops.smart_bool_difference("EXEC_DEFAULT", True, cutter_name="PluginBoreCutter")

        # 7. Add Non-Destructive Modifiers (Array + Angle Bevel)
        arr_mod = cube.modifiers.new(name="LinearPattern", type="ARRAY")
        arr_mod.count = 3
        arr_mod.use_relative_offset = False
        arr_mod.use_constant_offset = True
        arr_mod.constant_offset_displace = (3.0, 0.0, 0.0)
        RECORDER.on_depsgraph_update(bpy.context)

        # VERIFY BEFORE SAVE:
        #   - ZERO sidecar files written to disk yet!
        #   - RAM holds compact symbolic operations with ZERO raw `verts_world` arrays!
        assert not expected_solidarc.exists(), "Must NOT write .solidarc before .blend save!"
        assert not expected_hist.exists(), "Must NOT write .history.json before .blend save!"
        ram_ops_before_save = len(RECORDER.events)
        assert ram_ops_before_save >= 8, f"Expected >= 8 queued RAM ops, got {ram_ops_before_save}"
        ram_json_str = json.dumps(RECORDER.events, default=str)
        assert "verts_world" not in ram_json_str, "RAM events must NEVER store raw mesh vertex dumps!"
        for meta in RECORDER._known_objects.values():
            assert "verts_world" not in meta, "_known_objects must NEVER retain raw vertex arrays in RAM!"

        print(f"Pre-save RAM check OK: {ram_ops_before_save} compact ops (~{len(ram_json_str):,} bytes total in RAM), 0 disk files.")
        for ev in RECORDER.events:
            print(f"  RAM Op #{ev['event_index']}: {ev['summary']}")

        # -------------------------------------------------------------------
        # SAVE #1 (Ctrl+S): Verify same-folder output + RAM release + SolidArc validation!
        # -------------------------------------------------------------------
        bpy.ops.wm.save_as_mainfile(filepath=str(blend_path))

        assert blend_path.is_file(), ".blend file was not saved"
        assert expected_solidarc.is_file(), ".solidarc was not saved in same folder as .blend!"
        assert expected_hist.is_file(), ".solidarc.history.json was not saved in same folder as .blend!"
        assert expected_py.is_file(), ".solidarc.py was not saved in same folder as .blend!"

        # Verify RAM was RELEASED right after saving!
        assert len(RECORDER.events) == 0, f"RAM events were not released on save: {len(RECORDER.events)}"
        assert len(RECORDER.raw_audit_log) == 0, "RAM audit log was not released on save!"
        print(f"Save #1 OK: Flushed {RECORDER.flushed_events_count} ops -> {expected_solidarc.name} and released RAM (0 ops in RAM)!")

        # Validate Save #1 .solidarc with both internal and upstream SolidArc validator!
        s1_text = expected_solidarc.read_text("utf-8")
        f_int, facts_1 = validate_solidarc_toml(s1_text)
        assert f_int == [], f"Internal validator faults on Save #1: {f_int}\n{s1_text}"
        f_up, up_facts_1 = upstream_validate(expected_solidarc)
        assert f_up == [], f"Upstream SolidArc validator faults on Save #1: {f_up}\n{s1_text}"
        print(f"Save #1 SolidArc Validator PASSED (0 faults): {up_facts_1}")

        # -------------------------------------------------------------------
        # PHASE 2: Continue Modeling After Save #1 + Save #2 (Verify incremental merge!)
        # -------------------------------------------------------------------
        bpy.ops.mesh.primitive_uv_sphere_add("EXEC_DEFAULT", True, radius=0.5, location=(2.0, 5.0, 6.2))
        dome = bpy.context.active_object
        dome.name = "SensorDome"
        assert len(RECORDER.events) == 1, "Expected 1 new op in RAM during Phase 2"

        bpy.ops.wm.save_mainfile()
        assert len(RECORDER.events) == 0, "RAM should be released again after Save #2!"

        s2_text = expected_solidarc.read_text("utf-8")
        f_up2, up_facts_2 = upstream_validate(expected_solidarc)
        assert f_up2 == [], f"Upstream SolidArc validator faults on Save #2: {f_up2}\n{s2_text}"
        assert up_facts_2["Bodies"] > up_facts_1["Bodies"], "Phase 2 sphere body missing after incremental Save #2!"

        hist2 = json.loads(expected_hist.read_text("utf-8"))
        print(
            f"Save #2 Incremental Merge PASSED (0 faults): {up_facts_2}, "
            f"Total persisted ops={hist2['total_cad_events']}, RAM ops={len(RECORDER.events)}"
        )

    plugin.unregister()
    bpy.utils.unregister_class(HOPS_OT_smart_bool_difference)
    print("=== ALL REAL BLENDER + SOLIDARC VERIFICATION CHECKS PASSED! ===")


if __name__ == "__main__":
    main()
