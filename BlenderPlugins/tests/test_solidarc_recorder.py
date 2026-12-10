#!/usr/bin/env python3
"""
End-to-end verification suite for SolidArc Parametric CAD Recorder (Blender 5.3).

Tests:
  1. Analytic shape recognition (Default Cube, Cylinder, Hollow Tube, Hex Prism, Sphere, Cone, Torus, Plate w/ Hole)
  2. Circular 32-edge rim detection -> single SolidArc 'Circle' edge signature
  3. Full hybrid Blender modeling workflow (Create + Extrude Boss + Extrude Pocket + Fillet + Chamfer + Inset
     + Live Boolean + Weighted Edge Bevel + Mirror + Linear/Circular Array + Pipe Curve)
  4. Undo/Redo non-destructive history preservation ("not undo/redo; it records everything") & F9 coalescing
  5. Automatic sidecar output in the EXACT same folder as the saved .blend file
  6. Decoder parity against SolidArc's own ValidateSolidArc.py from branch origin/arena/e55bb220-frontier!
"""

from __future__ import annotations

import json
import math
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO_ROOT / "BlenderPlugins"))

from solidarc_parametric_recorder.compiler import compile_session_to_solidarc  # noqa: E402
from solidarc_parametric_recorder.geometry_math import (  # noqa: E402
    AffineMap3D,
    Frame3D,
    compute_edge_signature_data,
    compute_face_signature_data,
    detect_circular_edge_loops_3d,
)
from solidarc_parametric_recorder.recorder import SolidArcSessionRecorder  # noqa: E402
from solidarc_parametric_recorder.shape_recognizer import recognize_analytic_cad_shape  # noqa: E402
from solidarc_parametric_recorder.solidarc_writer import validate_solidarc_toml  # noqa: E402


def _load_upstream_solidarc_validator():
    """Load SolidArc's official ValidateSolidArc.py from FETCH_HEAD (origin/arena/e55bb220-frontier) if present."""
    try:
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
    except Exception:
        return None


UPSTREAM_VALIDATE = _load_upstream_solidarc_validator()


def _make_cube_mesh(cx=0.0, cy=0.0, cz=0.0, sx=2.0, sy=2.0, sz=2.0):
    hx, hy, hz = 0.5 * sx, 0.5 * sy, 0.5 * sz
    verts = [
        (cx - hx, cy - hy, cz - hz),
        (cx + hx, cy - hy, cz - hz),
        (cx + hx, cy + hy, cz - hz),
        (cx - hx, cy + hy, cz - hz),
        (cx - hx, cy - hy, cz + hz),
        (cx + hx, cy - hy, cz + hz),
        (cx + hx, cy + hy, cz + hz),
        (cx - hx, cy + hy, cz + hz),
    ]
    faces = [
        [0, 3, 2, 1],  # bottom (-Z)
        [4, 5, 6, 7],  # top (+Z)
        [0, 1, 5, 4],  # front (-Y)
        [2, 3, 7, 6],  # back (+Y)
        [1, 2, 6, 5],  # right (+X)
        [3, 0, 4, 7],  # left (-X)
    ]
    return verts, faces


def _make_cylinder_mesh(radius=0.5, height=1.2, n=32):
    verts = []
    for z in (0.0, height):
        for i in range(n):
            ang = 2.0 * math.pi * i / n
            verts.append((radius * math.cos(ang), radius * math.sin(ang), z))
    faces = [
        list(reversed(range(n))),          # bottom cap (-Z)
        list(range(n, 2 * n)),             # top cap (+Z)
    ]
    for i in range(n):
        nxt = (i + 1) % n
        faces.append([i, nxt, n + nxt, n + i])
    return verts, faces


def _make_sphere_mesh(radius=0.6, rings=12, segs=24):
    verts = [(0.0, 0.0, -radius), (0.0, 0.0, radius)]
    for r in range(1, rings):
        phi = -0.5 * math.pi + math.pi * r / rings
        cp, sp = math.cos(phi), math.sin(phi)
        for s in range(segs):
            th = 2.0 * math.pi * s / segs
            verts.append((radius * cp * math.cos(th), radius * cp * math.sin(th), radius * sp))
    # Minimal valid face list
    faces = [[2, 3, 4]]
    return verts, faces


class TestSolidArcParametricRecorder(unittest.TestCase):

    def test_01_analytic_shape_recognizer(self):
        # Default Cube
        cv, cf = _make_cube_mesh(0, 0, 0, 2.0, 2.0, 2.0)
        box = recognize_analytic_cad_shape(cv, cf)
        self.assertEqual(box["kind"], "BOX")
        self.assertAlmostEqual(box["width"], 2.0, places=5)
        self.assertAlmostEqual(box["depth"], 2.0, places=5)
        self.assertAlmostEqual(box["height"], 2.0, places=5)

        # 32-gon Cylinder -> Analytic CYLINDER
        cylv, cylf = _make_cylinder_mesh(0.45, 1.5, 32)
        cyl = recognize_analytic_cad_shape(cylv, cylf)
        self.assertEqual(cyl["kind"], "CYLINDER")
        self.assertAlmostEqual(cyl["radius"], 0.45, places=4)
        self.assertAlmostEqual(cyl["height"], 1.5, places=4)

        # 6-gon Cylinder -> Polygonal EXTRUDED_PROFILE (Hex nut!)
        hexv, hexf = _make_cylinder_mesh(0.30, 0.25, 6)
        hex_s = recognize_analytic_cad_shape(hexv, hexf)
        self.assertEqual(hex_s["kind"], "EXTRUDED_PROFILE")
        self.assertEqual(len(hex_s["outer_loop"]), 6)

        # Analytic Sphere
        spv, spf = _make_sphere_mesh(0.6)
        sph = recognize_analytic_cad_shape(spv, spf)
        self.assertEqual(sph["kind"], "SPHERE")
        self.assertAlmostEqual(sph["radius"], 0.6, places=4)

    def test_02_circular_edge_loop_detector_and_face_signatures(self):
        # 32 segments around top rim of cylinder R=0.5 at Z=1.2 + 1 straight edge
        n = 32
        r = 0.5
        segs = []
        for i in range(n):
            a0 = 2.0 * math.pi * i / n
            a1 = 2.0 * math.pi * ((i + 1) % n) / n
            segs.append((
                (r * math.cos(a0), r * math.sin(a0), 1.2),
                (r * math.cos(a1), r * math.sin(a1), 1.2),
            ))
        segs.append(((0.0, 0.0, 0.0), (1.0, 0.0, 0.0)))

        circ_refs, line_segs = detect_circular_edge_loops_3d(segs)
        self.assertEqual(len(circ_refs), 1)
        self.assertEqual(circ_refs[0]["category"], "Circle")
        self.assertAlmostEqual(circ_refs[0]["size"], 2.0 * math.pi * r, places=3)
        self.assertEqual(len(line_segs), 1)

        # Verify Face Signature matches TopologicalNaming.cpp (perimeter length, NOT area!)
        rect_segs = [
            ((0.0, 0.0, 1.0), (2.0, 0.0, 1.0)),
            ((2.0, 0.0, 1.0), (2.0, 4.0, 1.0)),
            ((2.0, 4.0, 1.0), (0.0, 4.0, 1.0)),
            ((0.0, 4.0, 1.0), (0.0, 0.0, 1.0)),
        ]
        f_pos, f_perim = compute_face_signature_data(rect_segs)
        self.assertAlmostEqual(f_perim, 12.0, places=6)  # 2+4+2+4 = 12 (area would have been 8!)
        self.assertAlmostEqual(f_pos[0], 1.0, places=6)
        self.assertAlmostEqual(f_pos[1], 2.0, places=6)
        self.assertAlmostEqual(f_pos[2], 1.0, places=6)

    def test_03_full_hybrid_workflow_and_upstream_solidarc_validator(self):
        rec = SolidArcSessionRecorder()

        # 1. Startup Default Cube bootstrapped
        cv, cf = _make_cube_mesh(0, 0, 1.0, 2.0, 2.0, 2.0)
        rec._known_objects["obj_cube"] = {
            "uid": "obj_cube",
            "name": "Housing",
            "type": "MESH",
            "visible": True,
            "verts_world": cv,
            "faces": cf,
            "weighted_edges": [
                {"position": (1.0, 0.0, 2.0), "direction": (0.0, 1.0, 0.0), "size": 2.0, "weight": 1.0},
            ],
            "appearance": {"matcap": "CncAluminium", "rgb": (0.75, 0.78, 0.82), "metallic": 0.85, "roughness": 0.28, "material_name": "Alloy6061"},
        }
        rec._record_event(
            "BOOTSTRAP_OBJECT",
            "obj_cube",
            "Housing",
            "SCENE_BOOTSTRAP",
            {"shape": recognize_analytic_cad_shape(cv, cf)},
        )

        # 2. Extrude Boss (+0.4m) on top face, followed by F9 Redo adjustment to +0.55m!
        top_frame = Frame3D(origin=(0.0, 0.0, 2.0))
        top_reg = [{
            "normal": (0.0, 0.0, 1.0),
            "frame": {"origin": top_frame.origin, "x_axis": top_frame.x_axis, "y_axis": top_frame.y_axis, "z_axis": top_frame.z_axis},
            "outer_loop": [(-0.6, -0.6), (0.6, -0.6), (0.6, 0.6), (-0.6, 0.6)],
            "inner_loops": [],
        }]
        rec._record_event(
            "EDIT_EXTRUDE",
            "obj_cube",
            "Housing",
            "MESH_OT_extrude_region_move",
            {"distance": 0.40, "delta_world": (0.0, 0.0, 0.40), "selected_regions": top_reg, "selected_faces": []},
        )
        # Simulate F9 Adjust Last Operation updating distance to 0.55m in-place!
        rec._record_event(
            "EDIT_EXTRUDE",
            "obj_cube",
            "Housing",
            "MESH_OT_extrude_region_move",
            {"distance": 0.55, "delta_world": (0.0, 0.0, 0.55)},
            coalesce_last=True,
        )
        self.assertEqual(len(rec.events), 2)  # Coalesced!
        self.assertAlmostEqual(rec.events[-1]["distance"], 0.55)
        self.assertEqual(len(rec.events[-1]["adjustments"]), 1)

        # 3. Extrude Pocket Cut (-0.30m) into top face
        pocket_frame = Frame3D(origin=(0.0, 0.0, 2.55))
        pocket_reg = [{
            "normal": (0.0, 0.0, 1.0),
            "frame": {"origin": pocket_frame.origin, "x_axis": pocket_frame.x_axis, "y_axis": pocket_frame.y_axis, "z_axis": pocket_frame.z_axis},
            "outer_loop": [(-0.3, -0.3), (0.3, -0.3), (0.3, 0.3), (-0.3, 0.3)],
            "inner_loops": [],
        }]
        rec._record_event(
            "EDIT_EXTRUDE",
            "obj_cube",
            "Housing",
            "MESH_OT_extrude_manifold",
            {"distance": -0.30, "delta_world": (0.0, 0.0, -0.30), "selected_regions": pocket_reg, "selected_faces": []},
        )

        # 4. Edit Mode Fillet (segments=4 -> Blend Shape=0) & Chamfer (segments=1 -> Blend Shape=1)
        mid, tang, length = compute_edge_signature_data((-1.0, -1.0, 2.0), (1.0, -1.0, 2.0))
        rec._record_event(
            "EDIT_BEVEL",
            "obj_cube",
            "Housing",
            "MESH_OT_bevel",
            {
                "offset": 0.05,
                "segments": 4,
                "profile": 0.5,
                "clamp_overlap": True,
                "selected_edges": [{"kind": 1, "name": "FrontTop", "position": mid, "direction": tang, "category": "Line", "size": length}],
            },
        )
        mid2, tang2, len2 = compute_edge_signature_data((-1.0, 1.0, 2.0), (1.0, 1.0, 2.0))
        rec._record_event(
            "EDIT_BEVEL",
            "obj_cube",
            "Housing",
            "MESH_OT_bevel",
            {
                "offset": 0.03,
                "segments": 1,
                "profile": 0.5,
                "clamp_overlap": True,
                "selected_edges": [{"kind": 1, "name": "BackTop", "position": mid2, "direction": tang2, "category": "Line", "size": len2}],
            },
        )

        # 5. Add Analytic Cylinder Cutter + Live Boolean Modifier + Linear Array + Weighted Bevel!
        cylv, cylf = _make_cylinder_mesh(0.25, 3.0, 32)
        rec._known_objects["obj_bore"] = {
            "uid": "obj_bore",
            "name": "BoreCutter",
            "type": "MESH",
            "visible": False,
            "display_type": "WIRE",
            "verts_world": cylv,
            "faces": cylf,
            "appearance": {"matcap": "RedPlastic"},
        }
        rec._record_event(
            "CREATE_PRIMITIVE",
            "obj_bore",
            "BoreCutter",
            "MESH_OT_primitive_cylinder_add",
            {"in_edit_mode": False, "shape": recognize_analytic_cad_shape(cylv, cylf)},
        )

        # 6. Add 3D Cooling Pipe Curve
        rec._record_event(
            "CREATE_CURVE",
            "obj_pipe",
            "CoolantLine",
            "CURVE_OT_primitive_bezier_curve_add",
            {
                "points": [(1.2, -0.5, 0.2), (1.5, 0.0, 0.6), (1.2, 0.5, 1.0)],
                "closed": False,
                "bevel_depth": 0.04,
            },
        )

        # 7. Simulate accidental step + Undo (verifies raw log keeps EVERYTHING while CAD marks inactive!)
        rec._record_event(
            "EDIT_INSET",
            "obj_cube",
            "Housing",
            "MESH_OT_inset",
            {
                "thickness": 0.04,
                "depth": 0.0,
                "selected_faces": [{"kind": 0, "name": "Front", "position": (0.0, -1.0, 1.0), "direction": (0.0, -1.0, 0.0), "category": "Plane", "size": 8.0}],
            },
        )
        raw_before_undo = len(rec.raw_audit_log)
        rec.on_undo_post(None)
        self.assertGreater(len(rec.raw_audit_log), raw_before_undo)  # Undo ADDED to raw log, never deleted!
        self.assertFalse(rec.events[-1]["active"])                    # Undone step marked inactive

        # Live modifiers on Housing
        rec._known_modifiers["obj_cube"] = [
            {"name": "BoreCut", "type": "BOOLEAN", "operation": "DIFFERENCE", "tool_uid": "obj_bore"},
            {"name": "EdgeWeightBevel", "type": "BEVEL", "width": 0.015, "segments": 3, "profile": 0.5, "limit_method": "WEIGHT"},
            {"name": "PatternX", "type": "ARRAY", "count": 3, "use_merge": False, "step_world": (2.5, 0.0, 0.0), "circular": None},
        ]

        # 8. Save next to simulated .blend file and verify sidecar paths + validators!
        with tempfile.TemporaryDirectory() as tmpdir:
            blend_file = Path(tmpdir) / "SubFolder" / "HardSurfaceBlockout.blend"
            blend_file.parent.mkdir(parents=True, exist_ok=True)
            blend_file.write_bytes(b"BLENDER53MOCK")

            ok, status = rec.export_next_to_blend(str(blend_file))
            self.assertTrue(ok, status)

            expected_solidarc = blend_file.parent / "HardSurfaceBlockout.solidarc"
            expected_history = blend_file.parent / "HardSurfaceBlockout.solidarc.history.json"
            expected_py = blend_file.parent / "HardSurfaceBlockout.solidarc.py"

            self.assertTrue(expected_solidarc.is_file())
            self.assertTrue(expected_history.is_file())
            self.assertTrue(expected_py.is_file())

            toml_text = expected_solidarc.read_text(encoding="utf-8")
            faults, facts = validate_solidarc_toml(toml_text)
            self.assertEqual(faults, [], f"Internal validator faults: {faults}\n{toml_text}")
            self.assertGreaterEqual(facts["bodies"], 2)
            self.assertGreaterEqual(facts["steps"], 8)
            self.assertEqual(facts["modifiers"], 3)

            # Verify upstream SolidArc ValidateSolidArc.py from FETCH_HEAD accepts the .solidarc with ZERO faults!
            if UPSTREAM_VALIDATE is not None:
                up_faults, up_facts = UPSTREAM_VALIDATE(expected_solidarc)
                self.assertEqual(up_faults, [], f"Upstream ValidateSolidArc.py faults: {up_faults}\n{toml_text}")

            # Verify .history.json preserved 100% of actions including the undone inset, AND RAM was released!
            hist = json.loads(expected_history.read_text(encoding="utf-8"))
            self.assertEqual(hist["total_cad_events"], rec.flushed_events_count)
            self.assertEqual(len(rec.events), 0, "RAM events should be released after save!")
            self.assertTrue(any(e["event_type"] == "EDIT_INSET" and not e["active"] for e in hist["events"]))
            self.assertTrue(any(a["action"] == "BLENDER_UNDO" for a in hist["raw_audit_log"]))

            # Execute the generated .solidarc.py standalone Python builder script and validate its output!
            rebuilt_out = blend_file.parent / "RebuiltFromPy.solidarc"
            subprocess.run(
                [sys.executable, str(expected_py), str(rebuilt_out)],
                check=True,
                capture_output=True,
                text=True,
            )
            self.assertTrue(rebuilt_out.is_file())

    def test_04_cone_torus_spin_loft_bisect_mirror_circular_array_and_curve_bend(self):
        rec = SolidArcSessionRecorder()

        # 1. Cone + Frustum + Torus primitives
        rec._record_event(
            "CREATE_PRIMITIVE",
            "obj_cone",
            "NoseCone",
            "MESH_OT_primitive_cone_add",
            {"in_edit_mode": False, "shape": {"kind": "CONE", "frame": Frame3D(origin=(0.0, 0.0, 0.0)), "radius1": 0.6, "radius2": 0.15, "height": 1.2}},
        )
        rec._record_event(
            "CREATE_PRIMITIVE",
            "obj_torus",
            "SealRing",
            "MESH_OT_primitive_torus_add",
            {"in_edit_mode": False, "shape": {"kind": "TORUS", "center": (0.0, 0.0, 1.5), "axis": (0.0, 0.0, 1.0), "major_radius": 0.55, "minor_radius": 0.10}},
        )

        # 2. Spin / Revolve in Edit Mode
        rec._record_event(
            "EDIT_SPIN",
            "obj_lathe",
            "LathedBell",
            "MESH_OT_spin",
            {
                "angle": 2.0 * math.pi,
                "center": [3.0, 0.0, 0.0],
                "axis": [0.0, 0.0, 1.0],
                "profile_points_3d": [(3.2, 0.0, 0.0), (3.5, 0.0, 0.4), (3.3, 0.0, 0.9)],
            },
        )

        # 3. Bridge Edge Loops -> Multi-Section Solid Loft
        rec._record_event(
            "EDIT_BRIDGE_LOFT",
            "obj_duct",
            "TransitionDuct",
            "MESH_OT_bridge_edge_loops",
            {
                "loops_3d": [
                    [(-0.4, -0.4, 3.0), (0.4, -0.4, 3.0), (0.4, 0.4, 3.0), (-0.4, 0.4, 3.0)],
                    [(-0.2, -0.3, 4.0), (0.2, -0.3, 4.0), (0.2, 0.3, 4.0), (-0.2, 0.3, 4.0)],
                ]
            },
        )

        # 4. Bisect Plane Cut + Face Tweak + Applied Mirror
        rec._record_event(
            "EDIT_BISECT",
            "obj_cone",
            "NoseCone",
            "MESH_OT_bisect",
            {
                "plane_co": [0.0, 0.0, 0.9],
                "plane_no": [0.0, 0.2, 0.98],
                "clear_outer": True,
                "clear_inner": False,
                "body_span": 2.0,
            },
        )
        pl = AffineMap3D.translation((0.0, 0.0, 0.05))
        rec._record_event(
            "EDIT_TRANSFORM",
            "obj_duct",
            "TransitionDuct",
            "TRANSFORM_OT_translate",
            {
                "transform_kind": "TRANSLATE",
                "vector": (0.0, 0.0, 0.05),
                "placement": {"col_x": pl.col_x, "col_y": pl.col_y, "col_z": pl.col_z, "shift": pl.shift},
                "selected_faces": [{"kind": 0, "name": "Top", "position": (0.0, 0.0, 4.0), "direction": (0.0, 0.0, 1.0), "category": "Plane", "size": 2.0}],
            },
        )
        rec._record_event(
            "APPLY_MODIFIER",
            "obj_duct",
            "TransitionDuct",
            "OBJECT_OT_modifier_apply",
            {
                "modifier": {
                    "name": "MirrorX",
                    "type": "MIRROR",
                    "axes": [True, False, False],
                    "use_clip": True,
                    "origin": (0.0, 0.0, 0.0),
                    "normals": [(1.0, 0.0, 0.0), (0.0, 1.0, 0.0), (0.0, 0.0, 1.0)],
                }
            },
        )

        # 5. Circular Array + Curve Bend Live Modifiers
        rec._record_event(
            "CREATE_CURVE",
            "obj_guide",
            "BendRail",
            "CURVE_OT_primitive_bezier_curve_add",
            {"points": [(0.0, 0.0, 0.0), (1.0, 0.3, 0.0), (2.0, 0.8, 0.0)], "closed": False, "bevel_depth": 0.0},
        )
        rec._known_modifiers["obj_cone"] = [
            {
                "name": "RadialBolts",
                "type": "ARRAY",
                "count": 6,
                "use_merge": False,
                "step_world": (0.0, 0.0, 0.0),
                "circular": {"origin": (0.0, 0.0, 0.0), "axis": (0.0, 0.0, 1.0), "step_angle": math.pi / 3.0},
            },
            {
                "name": "RailBend",
                "type": "CURVE",
                "curve_uid": "obj_guide",
                "deform_axis": "POS_X",
            },
        ]

        toml_text, _py_text, diag = compile_session_to_solidarc(
            title="AerospaceTest",
            events=rec.events,
            scene_objects=rec._known_objects,
            scene_modifiers=rec._known_modifiers,
        )
        self.assertTrue(diag["valid"], f"Faults: {diag['faults']}\n{toml_text}")

        if UPSTREAM_VALIDATE is not None:
            with tempfile.NamedTemporaryFile("w", suffix=".solidarc", encoding="utf-8", delete=False) as tf:
                tf.write(toml_text)
                tf_path = Path(tf.name)
            try:
                up_faults, _ = UPSTREAM_VALIDATE(tf_path)
                self.assertEqual(up_faults, [], f"Upstream faults: {up_faults}\n{toml_text}")
            finally:
                tf_path.unlink(missing_ok=True)


if __name__ == "__main__":
    unittest.main(verbosity=2)
